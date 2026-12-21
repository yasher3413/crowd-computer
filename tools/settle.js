import { Machine, mulberry } from '../src/machine.js';
import { NET } from '../src/netlist.js';

export const MARGIN = 1.15;
export const beatFrom = ({ high, low }) => ({ high: Math.ceil(high * MARGIN), low: Math.ceil(low * MARGIN) });

// Run with a very slow drum and note the last tick on which anyone moved.
export function measure(net, { seed = 1, instructions = 5000 } = {}) {
  const random = mulberry(seed);
  const m = new Machine(net, { high: 400, low: 400 });
  m.powerOn(random);
  const { crowd } = m;
  m.run(800 - m.phase);
  const worst = { high: 0, low: 0 };
  const half = (level) => {
    crowd.drive(NET.CLK, level);
    if (!level) { const d = random() * 4 | 0; crowd.drive(NET.IN0, d & 1); crowd.drive(NET.IN1, d >> 1); }
    let t = 0;
    while (crowd.nChanged && t < 400) { crowd.tick(); t++; }
    if (t >= 400) throw new Error('the crowd never settled');
    return t;
  };
  for (let i = 0; i < instructions; i++) {
    worst.high = Math.max(worst.high, half(1));
    worst.low = Math.max(worst.low, half(0));
  }
  return worst;
}
