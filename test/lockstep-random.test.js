import test from 'node:test';
import { pair } from './lockstep.js';
import { mulberry } from '../src/machine.js';

test('lockstep: 30 random programs using every instruction, 45,000 instructions', (t) => {
  let total = 0;
  const seen = new Set();
  for (let k = 0; k < 30; k++) {
    const r = mulberry(900 + k);
    const words = Uint16Array.from({ length: 256 }, () => r() * 4096 | 0);
    const p = pair(words, k);
    for (let i = 0; i < 1500; i++) { seen.add(words[p.e.pc] >> 8); p.step(r() < 0.1 ? r() * 4 | 0 : undefined); }
    total += p.count;
  }
  if (seen.size !== 16) throw new Error(`only ${seen.size} opcodes ran`);
  t.diagnostic(`${total} instructions compared, all 16 opcodes used`);
});
