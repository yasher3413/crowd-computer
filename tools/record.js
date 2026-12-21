// Records media/clip.mp4: the reveal, some Snake, then 100 people leaving.
// The page is stepped one frame at a time, so the clip is smooth on any
// computer. Nothing else is different from a live visit.
// Needs Playwright and ffmpeg. Usage: node tools/record.js [seed]
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const seed = process.argv[2] ?? 6, FPS = 30, FRAMES = 20 * FPS, LEAVE = 14.4 * FPS, LANES = 3;
const dir = mkdtempSync(join(tmpdir(), 'crowd-')), server = await serve(0);
let done = 0;
await Promise.all(Array.from({ length: LANES }, async (_, lane) => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(`http://localhost:${server.address().port}/?capture&noaa&pin=1.5&seed=${seed}`);
  await p.waitForSelector('body[data-ready]');
  const cdp = await p.context().newCDPSession(p);
  // Every lane runs the whole crowd and draws only its own frames.
  for (let i = 0; i < FRAMES; i++) {
    const mine = i % LANES === lane;
    if (i === LEAVE - 12) await p.hover('#send100');
    if (i === LEAVE) await p.click('#send100');
    if (i === LEAVE + 25) await p.mouse.move(900, 900);
    // Move in on the screen before everyone leaves.
    const t = Math.min(1, Math.max(0, (i / FPS - 11) / 2.6)), e = t * t * (3 - 2 * t);
    if (t > 0) await p.evaluate((k) => {
      const c = crowd.cam, from = (window.startCam ??= { at: [...c.at], dist: c.dist, pitch: c.pitch });
      c.at = from.at.map((x, j) => x + ([0, 12, -44][j] - x) * k); c.dist = from.dist * (76 / from.dist) ** k; c.pitch = from.pitch + (0.36 - from.pitch) * k;
    }, e);
    await p.evaluate(([dt, draw]) => crowd.step(dt, draw), [1 / FPS, mine]);
    if (!mine) continue;
    await p.evaluate(() => new Promise(requestAnimationFrame));
    await p.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
    if (++done % 60 === 0) console.log(`${done} of ${FRAMES}`);
  }
  await cdp.detach(); await browser.close();
}));
server.close();
mkdirSync(fileURLToPath(new URL('../media', import.meta.url)), { recursive: true });
const out = fileURLToPath(new URL('../media/clip.mp4', import.meta.url));
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', FPS, '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out].map(String), { stdio: 'inherit' });
if (r.status === 0) { rmSync(dir, { recursive: true }); console.log(out); } else process.exitCode = 1;
