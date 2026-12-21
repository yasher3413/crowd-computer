// Flat-out simulator speed on this computer, no graphics.
import { readFileSync } from 'node:fs';
import { load } from './load.js';
import { Machine, mulberry } from '../src/machine.js';
const beat = JSON.parse(readFileSync(new URL('../src/beat.json', import.meta.url)));
const { net } = load();
const m = new Machine(net, beat);
m.powerOn(mulberry(1));
m.run(3000 * (beat.high + beat.low));
const { crowd } = m, i0 = m.instructions, f0 = crowd.flips, l0 = crowd.looks, t0 = performance.now();
m.run(12000 * (beat.high + beat.low));
const s = (performance.now() - t0) / 1000, n = m.instructions - i0;
console.log(`${Math.round(n / s)} instructions/s, ${Math.round((crowd.looks - l0) / n)} looks and ${Math.round((crowd.flips - f0) / n)} flips per instruction`);
