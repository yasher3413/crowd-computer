// The 8-bit computer, described one person at a time.
import { Builder, NET } from './netlist.js';
import { OP } from './isa.js';

export const SECTIONS = ['screen', 'crew', 'memory', 'registers', 'arithmetic', 'program', 'control'];
export const PIXEL_PEOPLE = 12;

// The registers hear the drum through a short chain of people. That delay is
// what keeps addresses and data still until every write strobe has closed.
export const CLOCK_CHAIN = 6;

export function buildComputer(rom, symbols = {}) {
  const b = new Builder();
  const { CLK, RESET, IN0, IN1 } = NET;
  const bits = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const variable = Object.fromEntries(Object.entries(symbols).map(([k, v]) => [v, k]));

  // Clock and reset
  let regClock = CLK;
  b.scope('control', 'passes the drum beat along to the registers', () => {
    for (let i = 0; i < CLOCK_CHAIN; i++) regClock = b.raw(regClock, regClock);
  });
  const run = b.scope('control', 'says whether the computer is allowed to run', () => b.not(RESET));

  // Registers
  const register = (label) => bits(8, (i) => b.scope('registers', null, () => b.flipflop(regClock, `bit ${i} of ${label}`)));
  const A = register('the accumulator'), X = register('register X'), PC = register('the program counter');
  const q = (r) => r.map((f) => f.q);
  const a = q(A), x = q(X), pc = q(PC);

  // Program
  const word = bits(12, (i) => 0);
  b.scope('program', 'looks up part of the program', () => {
    b.table(pc, rom, 12).forEach((net, i) => { word[i] = net; });
  });
  word.forEach((net, i) => {
    if (net > NET.IN1) b.job[net] = i < 8 ? `bit ${i} of the current instruction's number` : `bit ${i - 8} of the current instruction's name`;
  });
  const arg = word.slice(0, 8), opcode = word.slice(8);

  // Decoder
  const is = {};
  b.scope('control', null, () => {
    for (const [name, code] of Object.entries(OP)) {
      is[name] = b.scope(null, `spots the ${name} instruction`, () => {
        const m = opcode.map((o, i) => ((code >> i) & 1 ? o : b.not(o)));
        return b.and(b.and(m[3], m[2]), b.and(m[1], m[0]));
      });
    }
  });
  const any = (job, ...names) => b.scope('control', job, () => b.orAll(names.map((k) => is[k])));
  const loadA = any('decides if the accumulator changes', 'LDI', 'LDA', 'LDAX', 'ADD', 'SUB', 'ADI', 'ANI', 'PIX', 'INP');
  const useArg = any('picks the number in the instruction over memory', 'LDI', 'ADI', 'ANI');
  const takeSum = any('picks the adder result', 'ADD', 'SUB', 'ADI');
  const takeB = any('picks a plain load', 'LDI', 'LDA', 'LDAX');
  const indexed = any('adds X to the memory address', 'LDAX', 'STAX');
  const writeRam = any('decides if memory is written', 'STA', 'STAX');

  const strobe = (what, enable) => b.scope('control', `opens ${what} for writing while the drum is quiet`, () => b.and(b.not(CLK), enable));
  const ramStrobe = strobe('memory', writeRam);
  const pixStrobe = strobe('the screen', is.PSET);

  // One person per row says "your row". Reading and writing both listen to it,
  // so rows that are not chosen stay still.
  const decoder = (section, addr, lowBits, name) => {
    const half = (nets) => bits(1 << nets.length, (k) =>
      b.scope(section, `narrows down which ${name} is meant`, () => b.andAll(nets.map((n, i) => ((k >> i) & 1 ? n : b.not(n))))));
    const lo = half(addr.slice(0, lowBits)), hi = half(addr.slice(lowBits));
    return (i, label) => b.scope(section, `chooses ${label}`, () => b.and(hi[i >> lowBits], lo[i & ((1 << lowBits) - 1)]));
  };
  // Read: everyone outside the chosen row keeps quiet, then the rows are merged.
  const choose = (rows, nets) => {
    let up = nets.map((n, i) => b.nand(n, rows[i]));
    up = bits(up.length / 2, (i) => b.nand(up[2 * i], up[2 * i + 1]));
    return b.orAll(up);
  };

  // Memory: 128 bytes
  const ramAddr = b.scope('memory', 'works out the memory address', () => bits(7, (i) => b.or(arg[i], b.and(x[i], indexed))));
  const ramRow = decoder('memory', ramAddr, 3, 'byte');
  const byteName = (i) => `byte ${i}${variable[i] ? ` (${variable[i]})` : ''}`;
  const ram = [], ramRows = [];
  for (let i = 0; i < 128; i++) {
    const row = ramRow(i, `memory ${byteName(i)}`);
    ramRows.push(row);
    const en = b.scope('memory', `opens memory ${byteName(i)} for writing`, () => b.and(row, ramStrobe));
    ram.push(bits(8, (k) => b.scope('memory', null, () => b.latch(a[k], en, `bit ${k} of memory ${byteName(i)}`))));
  }
  const mem = bits(8, (k) => b.scope('memory', `finds bit ${k} of the memory byte being read`, () => choose(ramRows, ram.map((r) => r[k].q))));

  // Screen: 256 pixels. The holder and its mirrors sit together in the big stand.
  const pixRow = decoder('crew', x, 4, 'pixel');
  const pixels = [], pixRows = [];
  for (let i = 0; i < 256; i++) {
    const at = `the pixel at column ${i & 15}, row ${i >> 4}`;
    const row = pixRow(i, at);
    pixRows.push(row);
    const en = b.scope('crew', `opens ${at} for writing`, () => b.and(row, pixStrobe));
    const l = b.scope('crew', null, () => b.latch(arg[0], en, at, { q: 'screen' }));
    const mirrors = bits(PIXEL_PEOPLE - 1, () => b.scope('screen', `shows ${at}`, () => b.raw(l.qn, l.qn)));
    pixels.push({ ...l, mirrors });
  }
  const pix = b.scope('crew', 'finds the pixel being checked', () => choose(pixRows, pixels.map((p) => p.q)));

  // Arithmetic
  const operand = bits(8, (i) => b.scope('arithmetic', `picks bit ${i} of the second number`, () => b.mux(useArg, arg[i], mem[i])));
  const sums = [];
  let carry = is.SUB;
  for (let i = 0; i < 8; i++) {
    b.scope('arithmetic', `adds bit ${i}`, () => {
      const y = b.scope(null, `flips bit ${i} when subtracting`, () => b.xor(operand[i], is.SUB));
      const s = b.fullAdder(a[i], y, carry);
      sums.push(s.sum); carry = s.carry;
    });
  }
  const zero = b.scope('arithmetic', 'checks if the accumulator is zero', () => b.andAll(A.map((f) => f.qn)));

  // What each register becomes on the next beat
  const input = [IN0, IN1], next = [];
  const connect = (flop, d) => { flop.connect(d); next.push(d); };
  for (let i = 0; i < 8; i++) {
    const result = b.scope('arithmetic', `gathers bit ${i} of the result`, () => b.orAll([
      b.and(sums[i], takeSum),
      b.and(b.and(a[i], operand[i]), is.ANI),
      b.and(operand[i], takeB),
      i === 0 ? b.and(pix, is.PIX) : 0,
      i < 2 ? b.and(input[i], is.INP) : 0,
    ].filter((n) => n !== 0)));
    connect(A[i], b.scope('registers', `chooses the next bit ${i} of the accumulator`, () => b.mux(loadA, result, a[i])));
    connect(X[i], b.scope('registers', `chooses the next bit ${i} of register X`, () => b.mux(is.TAX, a[i], x[i])));
  }
  const jump = b.scope('control', 'decides whether to jump', () => b.orAll([is.JMP, b.and(is.JZ, zero), b.and(is.JNZ, b.not(zero))]));
  const doJump = b.scope('control', 'decides whether to jump', () => b.and(jump, run));
  const doNext = b.scope('control', 'decides whether to carry on', () => b.and(b.not(jump), run));
  let c = 1;
  for (let i = 0; i < 8; i++) {
    const inc = b.scope('registers', `counts up bit ${i} of the program counter`, () => {
      const s = b.xor(pc[i], c);
      c = i < 7 ? b.and(pc[i], c) : 0;
      return s;
    });
    connect(PC[i], b.scope('registers', `chooses the next bit ${i} of the program counter`, () =>
      b.nand(b.nand(arg[i], doJump), b.nand(inc, doNext))));
  }

  const qs = (r) => r.map((f) => f.q);
  const roots = pixels.flatMap((p) => [...p.mirrors, p.q]);
  return b.finish(roots, {
    a, x, pc, word, sums, zero, loadA, ramAddr, ramRows, pixRows, ramStrobe, pixStrobe, regClock, inp: is.INP, next,
    ram: ram.map(qs),
    ramLatches: ram.map((r) => r.map(({ s, en }) => [s, en])),
    pixels: pixels.map((p) => p.q),
    pixelLatches: pixels.map(({ s, en }) => [s, en]),
    pixelPeople: pixels.map((p) => [p.q, ...p.mirrors]),
  });
}
