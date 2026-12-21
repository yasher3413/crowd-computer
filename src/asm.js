// A small two-pass assembler.
//
//   name = value          constant (use it for RAM addresses too)
//   label:                current address
//   OP arg                arg is a number, name, label or a sum like RING+1, -1
//   ; comment
//
// Names used by STA, LDA, ADD or SUB are remembered as variables.
import { OP, TAKES_ARG, ROM_SIZE } from './isa.js';

export function assemble(source) {
  const names = new Map(), labels = {}, lines = [], variables = {};
  const fail = (n, msg) => { throw new Error(`line ${n}: ${msg}`); };
  source.split('\n').forEach((raw, i) => {
    let text = raw.replace(/;.*/, '').trim();
    const n = i + 1;
    let m;
    if ((m = text.match(/^(\w+)\s*=\s*(.+)$/))) {
      if (names.has(m[1])) fail(n, `${m[1]} is defined twice`);
      names.set(m[1], value(m[2], n));
      return;
    }
    while ((m = text.match(/^(\w+):\s*/))) {
      if (names.has(m[1])) fail(n, `${m[1]} is defined twice`);
      names.set(m[1], lines.length);
      labels[m[1]] = lines.length;
      text = text.slice(m[0].length);
    }
    if (!text) return;
    const [op, ...rest] = text.split(/\s+/);
    if (!(op in OP)) fail(n, `unknown instruction ${op}`);
    const arg = rest.join('');
    if (TAKES_ARG.has(op) !== (arg !== '')) fail(n, `${op} ${arg ? 'takes no' : 'needs an'} argument`);
    lines.push({ op, arg, n });
  });

  function value(expr, n) {
    const parts = expr.replace(/\s+/g, '').match(/[+-]?[^+-]+/g);
    if (!parts) fail(n, `cannot read ${expr}`);
    let sum = 0;
    for (const p of parts) {
      const sign = p[0] === '-' ? -1 : 1, t = p.replace(/^[+-]/, '');
      const v = /^(0x[0-9a-f]+|0b[01]+|\d+)$/i.test(t) ? Number(t) : names.get(t);
      if (v === undefined) fail(n, `unknown name ${t}`);
      sum += sign * v;
    }
    if (sum < -128 || sum > 255) fail(n, `${expr} does not fit in 8 bits`);
    return sum & 255;
  }

  if (lines.length > ROM_SIZE) throw new Error(`program is ${lines.length} instructions, the limit is ${ROM_SIZE}`);
  // Unused addresses jump to 0, so a lost program counter reboots.
  const words = new Uint16Array(ROM_SIZE).fill(OP.JMP << 8);
  lines.forEach(({ op, arg, n }, i) => {
    words[i] = (OP[op] << 8) | (arg ? value(arg, n) : 0);
    if (['LDA', 'STA', 'ADD', 'SUB'].includes(op) && names.has(arg)) variables[arg] = words[i] & 255;
  });
  return { words, length: lines.length, labels, names: Object.fromEntries(names), variables, listing: lines.map(({ op, arg }) => `${op} ${arg}`.trim()) };
}
