// Drives the real page in Chromium. Needs Playwright, which is not a
// dependency of this project: npm i --no-save playwright
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { serve } from './serve.js';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('Playwright is not installed. Skipping.'); process.exit(2); }

const server = await serve(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const state = (p) => p.evaluate(() => crowd.state);
async function open(query, options = {}) {
  const context = await browser.newContext({ viewport: { width: 800, height: 500 }, ...options });
  const p = await context.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(base + query);
  await p.waitForSelector('body[data-ready]', { timeout: 20000 });
  return p;
}
const until = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 15000 });
const direction = (d) => [(k) => crowd.state.latest?.direction === k, d];

const checks = {
  async 'any key skips the reveal, arrow keys take over from the autopilot'() {
    const p = await open('?pin=0.5');
    assert.equal((await state(p)).mode, 'intro');
    await p.keyboard.press('Space');
    await until(p, () => crowd.state.mode === 'free' && crowd.state.latest.length >= 3 && crowd.state.latest.length < 60);
    assert.equal((await state(p)).playing, false);
    await p.keyboard.press('ArrowUp');
    await until(p, ...direction(0));
    assert.equal((await state(p)).playing, true);
    await p.keyboard.press('a'); await until(p, ...direction(3));
    await p.click('#auto');
    assert.equal((await state(p)).playing, false);
    return p;
  },
  async 'the reveal finishes by itself'() {
    const p = await open('?pin=0.5');
    await until(p, () => crowd.state.mode === 'free');
    const s = await state(p);
    assert.ok(s.clock > 8.9 && s.clock < 10);
    return p;
  },
  async 'click, inspect, hot dog, send 100, everyone back'() {
    const p = await open('?skip&pin=0.5');
    await p.waitForTimeout(800);
    await p.mouse.click(400, 200);
    await until(p, () => crowd.state.picked >= 0);
    await p.waitForSelector('#person:not([hidden])');
    assert.match(await p.textContent('#seat'), /stand, row \d+, seat \d+/);
    await p.click('#hotdog'); await until(p, () => crowd.state.missing === 1);
    assert.match(await p.textContent('#state'), /stuck (up|down)/);
    await p.keyboard.press('Escape');
    await p.click('#send100'); await until(p, () => crowd.state.missing === 101);
    await p.waitForTimeout(1500);
    await p.click('#back'); await until(p, () => crowd.state.missing === 0);
    await until(p, () => crowd.state.latest.length >= 3 && crowd.state.latest.length < 30 && crowd.state.latest.pc >= 40);
    return p;
  },
  async 'drag orbits, wheel zooms, slider slows to single reactions, resize fits'() {
    const p = await open('?skip&pin=0.5');
    const before = await p.evaluate(() => ({ yaw: crowd.cam.yaw, dist: crowd.cam.dist }));
    await p.mouse.move(400, 300); await p.mouse.down(); await p.mouse.move(520, 320, { steps: 4 }); await p.mouse.up();
    await p.mouse.wheel(0, -300);
    const after = await p.evaluate(() => ({ yaw: crowd.cam.yaw, dist: crowd.cam.dist }));
    assert.notEqual(before.yaw, after.yaw); assert.ok(after.dist < before.dist);
    await p.evaluate(() => { const s = document.getElementById('speed'); s.value = 0; s.oninput(); });
    assert.equal(await p.textContent('#speedText'), 'One reaction at a time');
    const beats = (await state(p)).latest.beats;
    await p.waitForTimeout(1200);
    assert.ok((await state(p)).latest.beats - beats <= 1, 'the crowd is crawling');
    await p.setViewportSize({ width: 700, height: 900 });
    await until(p, () => document.getElementById('view').height === 450);
    return p;
  },
  async 'survives losing the graphics context'() {
    const p = await open('?skip&pin=0.5');
    await p.evaluate(() => { const gl = document.getElementById('view').getContext('webgl2'); window.lose = gl.getExtension('WEBGL_lose_context'); lose.loseContext(); });
    await p.waitForTimeout(300);
    const stopped = (await state(p)).clock;
    await p.waitForTimeout(300);
    assert.equal((await state(p)).clock, stopped, 'paused while the context is gone');
    await p.evaluate(() => lose.restoreContext());
    await until(p, (t) => crowd.state.clock > t + 0.3, stopped);
    const lit = await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => {
      crowd.step(0.01); const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.drawImage(document.getElementById('view'), 0, 0, 64, 64);
      ok(new Set(g.getImageData(0, 0, 64, 64).data).size);
    })));
    assert.ok(lit > 40, 'the picture came back');
    return p;
  },
  async 'a hidden tab stops the crowd'() {
    const p = await open('?skip&pin=0.5');
    await p.waitForTimeout(500);
    const hide = (v) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true); await p.waitForTimeout(200);
    const t = (await state(p)).latest.beats; await p.waitForTimeout(500);
    assert.equal((await state(p)).latest.beats, t);
    await hide(false); await until(p, (k) => crowd.state.latest.beats > k, t);
    return p;
  },
  async 'reduced motion skips the reveal'() {
    const p = await open('?pin=0.5', { reducedMotion: 'reduce' });
    assert.equal((await state(p)).mode, 'free');
    return p;
  },
  async 'phone: d-pad and swipe steer, a slow drag orbits'() {
    const p = await open('?skip&pin=0.5', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await until(p, () => crowd.state.latest?.pc >= 40);
    await p.tap('#pad [data-d="0"]'); await until(p, ...direction(0));
    const cdp = await p.context().newCDPSession(p);
    // Explicit times, because a busy test machine would turn a flick into a drag.
    let at = Date.now() / 1000;
    const touch = (type, x, y, after = 0.03) => cdp.send('Input.dispatchTouchEvent', { type, timestamp: at += after, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const yaw = await p.evaluate(() => crowd.cam.yaw);
    await touch('touchStart', 250, 300); await touch('touchMove', 200, 302); await touch('touchMove', 150, 303); await touch('touchEnd');
    await until(p, ...direction(3));
    await p.waitForTimeout(700);
    assert.ok(Math.abs(await p.evaluate(() => crowd.cam.yaw) - yaw) < 0.01, 'a swipe leaves the camera alone');
    await touch('touchStart', 250, 300); await touch('touchMove', 200, 300, 0.4); await touch('touchMove', 150, 300); await touch('touchEnd');
    assert.ok(Math.abs(await p.evaluate(() => crowd.cam.yaw) - yaw) > 0.1);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways');
    return p;
  },
};
let bad = 0;
const only = process.argv[2] ?? '';
const entries = Object.entries(checks).filter(([name]) => name.includes(only));
// Two at a time: software rendering is heavy.
await Promise.all([0, 1].map(async (lane) => {
  for (let i = lane; i < entries.length; i += 2) {
    const [name, run] = entries[i];
    try { const p = await run(); assert.deepEqual(p.errors, []); await p.context().close(); console.log(`ok    ${name}`); }
    catch (e) { bad++; console.log(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 4).join('\n      ')}`); }
  }
}));
await browser.close(); server.close();
process.exitCode = bad ? 1 : 0;
