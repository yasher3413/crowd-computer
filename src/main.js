import { SECTIONS } from './computer.js';
import { EXTERNALS, EXTERNAL_NAMES, NET, watchers } from './netlist.js';
import { OPS } from './isa.js';
import { seatPlan, seatName } from './seating.js';
import { Renderer } from './renderer.js';
import { Sound } from './sound.js';
import { mulberry } from './machine.js';
import { clamp, mix, ease, add, dot, cross, unit } from './math.js';

const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const say = (n) => Math.round(n).toLocaleString('en-GB');
// ?seed=7 makes a visit repeatable. Without it every power on is different.
const seed = +options.get('seed') || 0, random = seed ? mulberry(seed + 1) : Math.random;
const FULL_IPS = 6000;      // "full speed": Snake takes about eight steps a second
const SLOWEST = 2;          // reactions a second at the bottom of the slider
const REVEAL = 9;

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const sound = new Sound();
const canvas = $('view');
let net, plan, view, watch, period, program;
let target, cards, away;                       // per gate: latest average, latest upload buffer, gone since
let shown;                                     // per drawing slot, eased card height
let spare = null, owed = 0, waiting = false;
let mode = 'intro', clock = 0, tps = 0, slider = 1;
let latest = null, hit = false, drum = 0, lastBeats = 0;
let focus = null, picked = -1, playing = false, missing = 0;
let rates = { time: 0, ran: 0, instructions: 0, flips: 0, frames: 0 }, measured = { ips: 0, flips: 0, fps: 0, tps: 0 };

function fail(message) { $('fail').hidden = false; $('fail').textContent = message; }
worker.onerror = (e) => fail(`The crowd did not turn up. ${e.message ?? ''}`);

// ---------------------------------------------------------------- camera
const cam = { at: [0, 0, 0], yaw: 0, pitch: 0.5, dist: 100, fov: 0.6, eye: [0, 0, 0] };
let flight = null;

const headOf = (gate, up = 1.25) => { const s = plan.seats[plan.seatOf[gate]]; return [s.x, s.y + up, s.z]; };
const facing = (gate) => { const f = plan.facets[plan.seats[plan.seatOf[gate]].f]; return Math.atan2(-f.nx, -f.nz); };
function homeView() {
  const aspect = innerWidth / innerHeight;
  // Wide screens see the whole bowl. Tall ones fill the width with the screen stand.
  const tall = clamp((1.25 - aspect) / 0.7, 0, 1), fov = mix(0.6, 0.86, tall);
  const across = (width) => width / 2 / (Math.tan(fov / 2) * aspect);
  return {
    at: [0, mix(9, 7, tall), mix(-20, -42, tall)], yaw: 0, pitch: mix(0.33, 0.42, tall), fov,
    dist: mix(Math.max(148, across(150)), across(47), tall),
  };
}
function openingView() {
  const tall = innerWidth < innerHeight;
  return { at: headOf(plan.star, tall ? 1.15 : 1.2), yaw: facing(plan.star) - 0.1, pitch: 0.1, dist: tall ? 5.2 : 3.7, fov: 0.56 };
}
const snapshot = () => ({ at: [...cam.at], yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, fov: cam.fov });
function flyTo(to, seconds = 1.6) {
  if (calm.matches) seconds = 0;
  const from = snapshot();
  while (to.yaw - from.yaw > Math.PI) from.yaw += 2 * Math.PI;
  while (to.yaw - from.yaw < -Math.PI) from.yaw -= 2 * Math.PI;
  flight = { from, to, seconds, t: 0 };
}
function moveCamera(dt) {
  if (mode === 'intro') {
    const a = openingView(), b = homeView();
    // Hold on one face, then pull back at a steady rate of zoom.
    const t = ease(clamp((clock - 1.5) / (REVEAL - 1.7), 0, 1)) * 0.985 + 0.015 * clamp(clock / REVEAL, 0, 1);
    cam.dist = Math.exp(mix(Math.log(a.dist), Math.log(b.dist), t));
    const out = (cam.dist - a.dist) / (b.dist - a.dist);
    cam.at = a.at.map((p, i) => mix(p, b.at[i], out));
    cam.yaw = mix(a.yaw, b.yaw, ease(clamp((t - 0.35) / 0.65, 0, 1)));
    cam.pitch = mix(a.pitch, b.pitch, ease(clamp((t - 0.15) / 0.7, 0, 1)));
    cam.fov = mix(a.fov, b.fov, t);
  } else if (flight) {
    const { from, to, seconds } = flight;
    flight.t += dt;
    const t = seconds ? ease(flight.t / seconds) : 1;
    cam.dist = Math.exp(mix(Math.log(from.dist), Math.log(to.dist), t));
    cam.at = from.at.map((p, i) => mix(p, to.at[i], t));
    cam.yaw = mix(from.yaw, to.yaw, t); cam.pitch = mix(from.pitch, to.pitch, t); cam.fov = mix(from.fov, to.fov, t);
    // Rise a little on long flights so that we do not pass through a stand.
    const far = Math.hypot(...add(from.at, to.at, -1));
    cam.pitch += Math.sin(t * Math.PI) * clamp(far / 160, 0, 0.35);
    if (t >= 1) flight = null;
  }
  const { yaw, pitch, dist } = cam;
  cam.eye = add(cam.at, [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], dist);
}

// ---------------------------------------------------------------- frame
const rateOf = (v) => SLOWEST * (FULL_IPS * period / SLOWEST) ** v;
function advance(dt, draw = true) {
  clock += dt;
  if (mode === 'intro') {
    // Slow enough to see one card, then faster and faster.
    const t = clamp((clock - 1.8) / 6.2, 0, 1);
    tps = 90 * (FULL_IPS * period / 90) ** t;
    if (clock >= REVEAL) endIntro();
    else $('caption').classList.toggle('on', clock > 0.3 && clock < 5.2);
  } else tps = rateOf(slider);

  // Keep the crowd's time in step with ours. If it cannot keep up it runs
  // slower, and the speed label says so.
  owed = Math.min(owed + dt * tps, Math.max(1, tps * 0.06));
  if (!waiting && spare && owed >= 1) {
    const ticks = Math.floor(owed);
    owed -= ticks; waiting = true;
    worker.postMessage({ type: 'frame', ticks, budget: capture ? 1e9 : 30, buffer: spare }, [spare]);
    spare = null;
  }

  // Arms take a moment to move. At speed each card shows how busy it is.
  const k = calm.matches ? 1 : 1 - Math.exp(-dt / 0.07), { gateOf, now, gone } = view;
  for (let i = 0; i < shown.length; i++) {
    const g = gateOf[i];
    if (g >= 0) { shown[i] += (target[g] - shown[i]) * k; now[2 * i] = shown[i] + 0.5; }
    // While someone is picked, everyone they have nothing to do with fades.
    const fade = focus && !focus.has(g) ? 255 : 0, was = now[2 * i + 1];
    if (was !== fade) now[2 * i + 1] = calm.matches ? fade : was < fade ? Math.min(fade, was + 14) : Math.max(fade, was - 14);
  }
  for (const [g, since] of away) {
    const i = view.slotOf[plan.seatOf[g]], v = calm.matches ? 255 : clamp((clock - since) / 1.8 * 255, 1, 255) | 0;
    if (gone[i] !== v) { gone[i] = v; view.goneDirty = true; }
  }
  const beat = latest ? (tps > 25 * period ? 0.5 + 0.5 * Math.sin(clock * 30) : latest.drum) : 0;
  drum += (beat - drum) * (1 - Math.exp(-dt / 0.04));
  moveCamera(dt);
  if (draw) view.draw(cam, drum);

  rates.time += dt; rates.frames++;
  if (rates.time >= 0.5) {
    const s = rates.time;
    measured = { ips: rates.instructions / s, flips: rates.flips / s, fps: rates.frames / s, tps: rates.ran / s };
    rates = { time: 0, ran: 0, instructions: 0, flips: 0, frames: 0 };
    showStats();
    if (!pinned) adapt();
  }
  sound.update(measured.flips, net ? 1 - missing / (net.n - EXTERNALS) : 1, hit); hit = false;
  showMind();
  if (picked >= 0) showLive();
}

// Draw less, not slower, when the graphics cannot keep up.
let ratio = Math.min(devicePixelRatio || 1, 2), slow = 0;
const pinned = options.has('pin');
if (pinned && +options.get('pin') > 0) ratio = +options.get('pin');
function adapt() {
  slow = measured.fps < 50 && document.visibilityState === 'visible' ? slow + 1 : 0;
  if (slow < 3) return;
  slow = 0;
  if (ratio > 1) ratio = Math.max(1, ratio - 0.5);
  else if (!view.lite) view.lite = true;
  else if (ratio > 0.6) ratio -= 0.2;
  resize();
}
function resize() {
  const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
addEventListener('resize', () => {
  resize();
  if (view && mode === 'free' && atHome) Object.assign(cam, homeView());
});

let before = 0, running = false;
const capture = options.has('capture');
function loop(now) {
  if (!running) return;
  const dt = clamp((now - before) / 1000, 0.001, 0.1);
  before = now;
  advance(dt);
  requestAnimationFrame(loop);
}
function start() { if (!running && !capture && view) { running = true; before = performance.now(); requestAnimationFrame(loop); } }
document.addEventListener('visibilitychange', () => {
  // The crowd only moves when asked to, so a hidden tab costs nothing.
  if (document.hidden) { running = false; sound.ctx?.suspend(); }
  else { start(); if (sound.on) sound.ctx?.resume(); }
});
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; });
canvas.addEventListener('webglcontextrestored', () => { view.init(); start(); });

// ---------------------------------------------------------------- the crowd
let answered = null;
worker.onmessage = ({ data }) => {
  if (data.type === 'ready') setUp(data);
  else if (data.type === 'cards') {
    waiting = false; spare = data.buffer;
    if (data.ran) target.set(new Uint8Array(data.buffer));
    rates.instructions += data.instructions; rates.flips += data.flips; rates.ran += data.ran;
    if (data.beats !== lastBeats) { hit = tps < 12 * period; lastBeats = data.beats; }
    latest = data;
    answered?.();
  } else if (data.type === 'gone') {
    for (const g of data.people) away.set(g, clock);
    missing = away.size; showCount(); if (picked >= 0) showPerson();
  } else if (data.type === 'back') {
    away.clear(); view.gone.fill(0); view.goneDirty = true;
    missing = 0; showCount(); if (picked >= 0) showPerson();
  }
};

async function setUp(data) {
  ({ net, program, period } = data);
  watch = watchers(net);
  plan = seatPlan(net, SECTIONS);
  const counts = Object.fromEntries(SECTIONS.map((s) => [s, 0]));
  for (let g = EXTERNALS; g < net.n; g++) counts[net.section[g]]++;
  target = new Uint8Array(net.n); away = new Map(); spare = new ArrayBuffer(net.n);
  // The lettering in the stadium uses the same face as the page.
  await document.fonts.load('800 40px Anybody', 'SCREEN 0').catch(() => {});
  try { view = new Renderer(canvas, plan, net, counts); } catch (e) { fail(e.message); return; }
  shown = new Float32Array(plan.seats.length);
  for (const id of ['bitsPc', 'bitsA', 'bitsX']) $(id).innerHTML = '<i></i>'.repeat(8);
  $('caption').textContent = 'Each person watches two others: if both have their cards up, theirs goes down, otherwise it goes up.';
  resize(); showCount(); showWho();
  if (calm.matches || options.has('skip')) endIntro();
  start();
  document.body.dataset.ready = '1';
}

let atHome = true;
function endIntro() {
  if (mode !== 'intro') return;
  const early = clock < REVEAL;
  mode = 'free';
  document.body.classList.remove('intro');
  $('caption').classList.remove('on');
  if (early && clock > 0) flyTo(homeView(), 1.2); else Object.assign(cam, homeView());
  if (innerWidth <= 760 || innerHeight <= 500) shutMind(true);
  showSpeed();
}

// ---------------------------------------------------------------- words
function showCount() {
  const n = net.n - EXTERNALS;
  $('headcount').textContent = missing ? `${say(missing)} of ${say(n)} people` : `${say(n)} people`;
  $('headnote').textContent = missing ? `${missing === 1 ? 'is' : 'are'} getting hot dogs` : 'Each one is a NAND gate';
}
function showWho() {
  $('whoText').textContent = playing ? 'You are playing' : matchMedia('(pointer: coarse)').matches ? 'Autopilot. Swipe to take over' : 'Autopilot. Press an arrow key to play';
  $('auto').hidden = !playing;
}
function showSpeed() {
  const ips = tps / period, behind = measured.tps && measured.tps < tps * 0.8 && slider > 0.8 && mode === 'free';
  $('speedText').textContent = behind ? `${say(measured.ips)} instructions a second` : ips < 1 ? (tps < 2.5 ? 'One reaction at a time' : `${say(tps)} reactions a second`) : ips < 1.5 ? '1 instruction a second' : `${say(ips)} instructions a second`;
}
function showStats() {
  $('stats').textContent = `${measured.ips < 2 ? `${say(measured.tps)} reactions` : `${say(measured.ips)} instructions`} a second\n${measured.flips > 2e6 ? `${(measured.flips / 1e6).toFixed(1)} million` : say(measured.flips)} card flips a second\n${say(measured.fps)} frames a second`;
  if (mode === 'free') showSpeed();
}
function explain(op, n) {
  const name = Object.keys(program.variables).find((k) => program.variables[k] === n), byte = `byte ${n & 127}${name ? ` (${name})` : ''}`;
  return {
    LDI: `Put ${n} in A`, LDA: `Copy ${byte} into A`, STA: `Copy A into ${byte}`, ADD: `Add ${byte} to A`, SUB: `Take ${byte} from A`,
    ADI: n > 127 ? `Take ${256 - n} from A` : `Add ${n} to A`, ANI: `Keep only the bits of ${n} in A`, TAX: 'Copy A into X', LDAX: 'Copy the byte X points at into A', STAX: 'Copy A into the byte X points at',
    JMP: `Go to ${n}`, JZ: `Go to ${n} if A is 0`, JNZ: `Go to ${n} if A is not 0`, PIX: 'Look at pixel X', PSET: n & 1 ? 'Light pixel X' : 'Darken pixel X', INP: 'Read the direction',
  }[op];
}
let mindAt = -1;
function showMind() {
  // Faster than eight times a second is only a blur.
  if (!latest || $('mind').classList.contains('shut') || (tps > 8 * period && clock - mindAt < 0.125)) return;
  mindAt = clock;
  const op = OPS[latest.word >> 8], n = latest.word & 255;
  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  put('insName', `${op} ${['TAX', 'PIX', 'INP'].includes(op) ? '' : n}`); put('insSay', explain(op, n));
  for (const [k, v] of [['Pc', latest.pc], ['A', latest.a], ['X', latest.x]]) {
    put(`num${k}`, String(v));
    const row = $(`bits${k}`).children;
    for (let i = 0; i < 8; i++) row[i].className = v >> (7 - i) & 1 ? 'on' : '';
  }
}

// ---------------------------------------------------------------- one person
const big = (s) => s[0].toUpperCase() + s.slice(1);
const watchersOf = (g) => watch.list.subarray(watch.start[g], watch.start[g + 1]);
function pick(g) {
  picked = g;
  document.body.classList.toggle('picked', g >= 0);
  $('person').hidden = g < 0;
  if (g < 0) { focus = null; view.setLines([]); return; }
  focus = new Set([g, net.a[g], net.b[g], ...watchersOf(g)]);
  showPerson();
  $('person').scrollTop = 0;
  const lines = [], me = headOf(g, 1.05), near = (x) => (x < EXTERNALS ? [0, 2.6, -0.4] : headOf(x, 1.05));
  // Draw to everyone, up to a limit that still leaves the picture readable.
  const all = watchersOf(g), step = Math.max(1, all.length / 160);
  for (let i = 0; i < all.length; i += step) lines.push({ from: me, to: near(all[i | 0]), colour: [1, 0.79, 0.12], width: all.length > 40 ? 1.2 * ratio : 2.2 * ratio });
  for (const x of new Set([net.a[g], net.b[g]])) lines.push({ from: near(x), to: me, colour: [0.45, 0.86, 1], width: 3.2 * ratio });
  view.setLines(lines);
  atHome = false;
  const narrow = innerWidth <= 760, f = facing(g), at = headOf(g, narrow ? -0.35 : 1.15);
  // Leave room for the panel on the left.
  if (!narrow) { at[0] -= Math.cos(f) * 0.8; at[2] += Math.sin(f) * 0.8; }
  flyTo({ at, yaw: f + 0.32, pitch: 0.3, dist: narrow ? 9.5 : 6.4, fov: 0.6 }, 1.7);
}
function personButton(g) {
  if (g < EXTERNALS) { const p = document.createElement('p'); p.textContent = big(EXTERNAL_NAMES[g]); return p; }
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.g = g; b.textContent = big(net.job[g]);
  b.onclick = () => pick(g);
  return b;
}
function showPerson() {
  const g = picked;
  $('seat').textContent = seatName(plan, plan.seatOf[g]);
  $('job').textContent = big(net.job[g]);
  const [x, y] = [net.a[g], net.b[g]];
  $('watches').replaceChildren(...(x === y ? [x] : [x, y]).map(personButton));
  if (x === y) { const p = document.createElement('p'); p.textContent = 'Same person with both eyes, so this card is always the opposite.'; $('watches').append(p); }
  const w = watchersOf(g);
  $('watchedTitle').textContent = w.length ? `Watched by ${say(w.length)}` : 'Watched by nobody in the crowd, only by you';
  $('watched').replaceChildren(...[...w.subarray(0, 5)].map(personButton));
  if (w.length > 5) { const p = document.createElement('p'); p.textContent = `And ${say(w.length - 5)} more`; $('watched').append(p); }
  $('hotdog').disabled = away.has(g);
  $('hotdog').textContent = away.has(g) ? 'Gone for a hot dog' : 'Send for a hot dog';
  showLive();
}
function showLive() {
  const v = target[picked] / 255, fast = tps > 12 * period;
  const text = away.has(picked) ? `The seat is empty. The card is stuck ${v > 0.5 ? 'up' : 'down'}.`
    : v > 0.99 ? 'Card is up' : v < 0.01 ? 'Card is down' : fast ? `Card is up ${Math.round(v * 100)}% of the time` : v > 0.5 ? 'Card is up' : 'Card is down';
  if ($('state').textContent !== text) $('state').textContent = text;
  for (const b of $('person').querySelectorAll('button[data-g]')) b.classList.toggle('up', target[b.dataset.g] > 127);
}
function personAt(px, py) {
  // Ray from the eye through the pointer, nearest upright person wins.
  const z = unit(add(cam.at, cam.eye, -1)), x = unit(cross(z, [0, 1, 0])), y = cross(x, z), t = Math.tan(cam.fov / 2);
  const sx = (px / innerWidth * 2 - 1) * t * innerWidth / innerHeight, sy = (1 - py / innerHeight * 2) * t;
  const d = unit(add(add(z, x, sx), y, sy));
  let best = -1, bestScore = Infinity;
  for (const s of plan.seats) {
    if (s.gate < 0) continue;
    for (const [h, r] of [[0.65, 0.34], [1.15, 0.24], [0.2 + 1.5 * (target[s.gate] > 127 ? 1 : 0.4), 0.3]]) {
      const p = [s.x - cam.eye[0], s.y + h - cam.eye[1], s.z - cam.eye[2]], along = dot(p, d);
      if (along < 0) continue;
      const miss = Math.sqrt(Math.max(0, dot(p, p) - along * along));
      const reach = r + along * 0.004;
      if (miss < reach && along + miss * 2 < bestScore) { bestScore = along + miss * 2; best = s.gate; }
    }
  }
  return best;
}

// ---------------------------------------------------------------- hands
const press = (direction) => {
  if (!playing) { playing = true; showWho(); }
  worker.postMessage({ type: 'press', direction });
};
const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3 };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || !view) return;
  if (mode === 'intro') { if (e.key !== 'Tab') endIntro(); if (e.code in KEYS) e.preventDefault(); return; }
  if (e.key === 'Escape' && picked >= 0) { pick(-1); goHome(); return; }
  if (e.target === $('speed') && e.code.startsWith('Arrow')) return;
  if (e.code in KEYS) { e.preventDefault(); if (!e.repeat) press(KEYS[e.code]); }
});
const goHome = () => { atHome = true; flyTo(homeView()); };

const pointers = new Map();
let grab = null, pinch = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (!view) return;
  if (mode === 'intro') { endIntro(); return; }
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) grab = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0, view: flight ? { ...flight.to } : snapshot(), flying: !!flight, home: atHome };
  else { grab = null; const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  p[0] = e.clientX; p[1] = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    zoom(pinch / Math.max(d, 1)); pinch = d;
  } else if (grab) {
    grab.moved = Math.max(grab.moved, Math.hypot(e.clientX - grab.x, e.clientY - grab.y));
    if (grab.moved < 5) return;
    flight = null; atHome = false;
    cam.yaw -= dx * 0.005; cam.pitch = clamp(cam.pitch + dy * 0.004, 0.03, 1.5);
  }
});
const release = (e) => {
  if (!pointers.delete(e.pointerId) || !grab) return;
  const g = grab, dx = e.clientX - g.x, dy = e.clientY - g.y, took = e.timeStamp - g.t;
  grab = null;
  if (e.type === 'pointercancel') return;
  if (g.moved < 5) { const who = personAt(e.clientX, e.clientY); if (who >= 0) pick(who); else if (picked >= 0) pick(-1); return; }
  if (e.pointerType === 'touch' && took < 260 && Math.hypot(dx, dy) > 28) {
    // A quick flick steers. Put the camera back where it was.
    press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    flyTo(g.view, 0.25); atHome = g.home;
  }
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
function zoom(k) { flight = null; atHome = false; cam.dist = clamp(cam.dist * k, 2.2, 260); }
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!view) return;
  if (mode === 'intro') { endIntro(); return; }
  zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * 0.0016));
}, { passive: false });

$('skip').onclick = endIntro;
$('speed').oninput = () => { slider = $('speed').value / 1000; tps = rateOf(slider); measured.tps = 0; $('speedBox').style.setProperty('--at', slider); showSpeed(); };
$('speed').onpointerup = () => $('speed').blur();
$('auto').onclick = (e) => { playing = false; worker.postMessage({ type: 'autopilot', on: true }); showWho(); e.currentTarget.blur(); };
$('close').onclick = () => { pick(-1); goHome(); };
$('home').onclick = (e) => { if (picked >= 0) pick(-1); goHome(); e.currentTarget.blur(); };
$('hotdog').onclick = () => worker.postMessage({ type: 'leave', people: [picked] });
$('send100').onclick = (e) => {
  const here = [];
  for (let g = EXTERNALS; g < net.n; g++) if (!away.has(g)) here.push(g);
  const people = [];
  while (people.length < 100 && here.length) people.push(...here.splice(random() * here.length | 0, 1));
  worker.postMessage({ type: 'leave', people });
  e.currentTarget.blur();
};
$('back').onclick = (e) => { worker.postMessage({ type: 'back' }); e.currentTarget.blur(); };
$('sound').onclick = (e) => { const on = sound.toggle(); e.currentTarget.textContent = on ? 'Sound on' : 'Sound off'; e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.blur(); };
function shutMind(shut) { $('mind').classList.toggle('shut', shut); $('mindToggle').setAttribute('aria-expanded', !shut); }
$('mindToggle').onclick = (e) => { shutMind(!$('mind').classList.contains('shut')); e.currentTarget.blur(); };
for (const b of document.querySelectorAll('#pad button')) b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(+b.dataset.d); });

// ---------------------------------------------------------------- start
Promise.all(['../programs/snake.asm', './beat.json'].map((u) => fetch(new URL(u, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${u} is missing`); return r; })))
  .then(async ([asm, beat]) => worker.postMessage({ type: 'start', source: await asm.text(), beat: await beat.json(), seed }))
  .catch((e) => fail(`Could not load. ${e.message}`));

// For tools: step the page one frame at a time, and look around.
window.crowd = {
  get state() { return { mode, clock, measured, latest: latest && { ...latest, buffer: undefined }, missing, picked, tps, triangles: view?.triangles, ratio, lite: view?.lite, star: plan?.star, playing }; },
step: async (dt, draw) => { advance(dt, draw); if (waiting) await new Promise((ok) => { answered = ok; }); answered = null; },
  pick, press, find: (text) => net.job.findIndex((j) => j.includes(text)), net: () => net, card: (g) => target[g], cam, NET,
};
