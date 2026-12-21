// Measure how long the crowd takes to settle, then set the drum to match.
// Each seed is independent, so they run side by side.
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { load } from './load.js';
import { measure, beatFrom } from './settle.js';
import { analyse } from '../src/timing.js';

if (!isMainThread) {
  const { net } = load();
  for (const seed of workerData) parentPort.postMessage({ seed, ...measure(net, { seed, instructions: 20000 }) });
} else {
  console.log('wiring', analyse(load().net));
  const seeds = [1, 2, 3, 4, 5, 6], lanes = Math.max(1, Math.min(3, availableParallelism() - 1));
  let high = 0, low = 0;
  await Promise.all(Array.from({ length: lanes }, (_, k) => new Promise((ok, bad) => {
    const w = new Worker(new URL(import.meta.url), { workerData: seeds.filter((_, i) => i % lanes === k) });
    w.on('message', (m) => {
      console.log(`seed ${m.seed}: settles in ${m.high} ticks after the beat, ${m.low} after it ends`);
      high = Math.max(high, m.high); low = Math.max(low, m.low);
    });
    w.on('error', bad); w.on('exit', ok);
  })));
  const beat = beatFrom({ high, low });
  console.log('beat', beat);
  writeFileSync(new URL('../src/beat.json', import.meta.url), JSON.stringify({ ...beat, measured: { high, low } }, null, 2) + '\n');
}
