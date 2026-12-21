import test from 'node:test';
import { pair, snake } from './lockstep.js';
import { mulberry } from '../src/machine.js';

test('lockstep: the shipped Snake with scripted key presses, 60,000 instructions', (t) => {
  const p = pair(snake(), 11), r = mulberry(5);
  let deaths = 0;
  for (let i = 0; i < 60000; i++) {
    p.step(r() < 0.004 ? r() * 4 | 0 : undefined);
    if (p.e.pc === p.program.labels.dead) deaths++;
  }
  t.diagnostic(`${p.count} instructions compared, ${deaths} deaths and restarts`);
});
