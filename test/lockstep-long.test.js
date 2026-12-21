import test from 'node:test';
import assert from 'node:assert/strict';
import { pair, snake } from './lockstep.js';
import { chooseDirection, look } from '../src/autopilot.js';

test('lockstep: Snake without the delay, played to a long snake, 80,000 instructions', (t) => {
  const p = pair(snake(1), 3), at = p.program.names;
  let longest = 0, deaths = 0;
  for (let i = 0; i < 80000; i++) {
    let d;
    if (p.e.pc === p.program.labels.step - 1) d = chooseDirection(look((k) => p.e.ram[k], (k) => p.e.pix[k], at));
    if (p.e.pc === p.program.labels.dead) deaths++;
    p.step(d);
    longest = Math.max(longest, i > 2000 ? ((p.e.ram[at.HI] - p.e.ram[at.TI]) & 255) + 1 : 0);
  }
  assert.ok(longest >= 40, `only reached ${longest}`);
  t.diagnostic(`${p.count} instructions compared, longest snake ${longest}, ${deaths} deaths`);
});
