// The rules of the game, checked on the reference so that long games are quick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../src/asm.js';
import { Emulator } from './emulator.js';
import { snake } from './lockstep.js';
import { chooseDirection, look } from '../src/autopilot.js';

const program = assemble(snake(1)), at = program.names, L = program.labels;
const border = (p) => (p & 15) === 0 || (p & 15) === 15 || p < 16 || p >= 240;
const length = (e) => ((e.ram[at.HI] - e.ram[at.TI]) & 255) + 1;
const until = (e, pc, input = 1, max = 60000) => {
  do { e.step(input); if (!max--) assert.fail(`never reached ${pc}`); } while (e.pc !== pc);
};
function boot(rand = 1) {
  const e = new Emulator(program.words);
  e.ram.fill(170); e.pix.fill(1); e.ram[at.RAND] = rand;
  until(e, L.step);
  return e;
}
function check(e) {
  const body = look((k) => e.ram[k], (k) => e.pix[k], at).body;
  const lit = new Set(body);
  assert.equal(lit.size, body.length, 'the snake never overlaps itself');
  assert.ok(!lit.has(e.ram[at.FOOD]), 'food is not on the snake');
  assert.ok(!border(e.ram[at.FOOD]), 'food is not in a wall');
  for (let p = 0; p < 256; p++) assert.equal(e.pix[p], border(p) || lit.has(p) || p === e.ram[at.FOOD] ? 1 : 0, `pixel ${p}`);
}
// Put a snake on the board by hand, tail first.
function place(body, food, dir) {
  const e = boot();
  for (let p = 0; p < 256; p++) e.pix[p] = border(p) ? 1 : 0;
  body.forEach((p, i) => { e.ram[at.RING + i] = p; e.pix[p] = 1; });
  e.ram[at.TI] = 0; e.ram[at.HI] = body.length - 1;
  e.ram[at.HEAD] = body[body.length - 1]; e.ram[at.FOOD] = food; e.pix[food] = 1; e.ram[at.DIR] = dir;
  return e;
}

test('boot draws the border, three squares of snake and one food, from any random seed', () => {
  for (let r = 0; r < 256; r++) { const e = boot(r); check(e); assert.equal(length(e), 3); }
});

test('turning straight back is ignored', () => {
  const e = place([0x84, 0x85, 0x86], 0x22, 1);
  until(e, L.step, 3);
  assert.equal(e.ram[at.HEAD], 0x87);
  until(e, L.step, 0);
  assert.equal(e.ram[at.HEAD], 0x77);
});

test('moving onto the square the tail is leaving is allowed', () => {
  const e = place([0x56, 0x55, 0x45, 0x46], 0x22, 1); // head above tail
  for (const d of [2, 3, 0, 1, 2, 3, 0, 1]) { until(e, L.step, d); check(e); assert.equal(length(e), 4); }
});

test('moving onto any other part of the body is death, then a restart', () => {
  const e = place([0x57, 0x56, 0x55, 0x45, 0x46], 0x22, 1);
  until(e, L.dead, 2);
  until(e, L.step, 1);
  check(e); assert.equal(length(e), 3);
});

test('walls are death', () => {
  const e = place([0x8c, 0x8d, 0x8e], 0x22, 1);
  until(e, L.dead, 1);
});

test('eating grows by one, and at 64 squares the snake stays 64 long', () => {
  let e = place([0x84, 0x85, 0x86], 0x87, 1);
  until(e, L.step, 1); assert.equal(length(e), 4); check(e);
  const path = []; // back and forth, 64 squares
  for (let y = 1; path.length < 64; y++) for (let k = 1; k <= 14 && path.length < 64; k++) path.push(y * 16 + (y & 1 ? k : 15 - k));
  const head = path[63], next = head + 1; // row 5 runs right
  e = place(path, next, 1);
  until(e, L.step, 1);
  assert.equal(length(e), 64); assert.equal(e.ram[at.HEAD], next); assert.equal(e.pix[path[0]], 0);
  assert.notEqual(e.ram[at.FOOD], next); check(e);
});

test('the autopilot plays long games by pressing directions only', (t) => {
  const lengths = [];
  for (let seed = 1; seed <= 4; seed++) {
    const e = boot(seed * 37);
    let steps = 0, longest = 0;
    for (; steps < 3000; steps++) {
      const d = chooseDirection(look((k) => e.ram[k], (k) => e.pix[k], at));
      let n = 0;
      do { e.step(d); } while (e.pc !== L.step && e.pc !== L.dead && ++n < 60000);
      if (e.pc === L.dead) break;
      if (steps % 10 === 0) check(e);
      longest = Math.max(longest, length(e));
    }
    lengths.push(`${longest} in ${steps} steps`);
  }
  t.diagnostic(lengths.join(', '));
});

test('the assembler rejects mistakes', () => {
  for (const bad of ['FOO 1', 'LDI', 'TAX 3', 'JMP nowhere', 'LDI 256', 'a: a: TAX', 'TAX\n'.repeat(257)]) assert.throws(() => assemble(bad));
  assert.deepEqual([...assemble('N = 3\nl: LDI N+1 ; hi\nJMP l\nADI -1').words.slice(0, 4)], [0x004, 0xa00, 0x5ff, 0xa00]);
});

test('the autopilot always answers, even when memory and screen are garbage', () => {
  let s = 1; const r = () => (s = Math.imul(s, 48271) % 2147483647, Math.abs(s));
  for (let k = 0; k < 4000; k++) {
    const ram = Uint8Array.from({ length: 128 }, r), density = r() % 100;
    const d = chooseDirection(look((i) => ram[i & 127], () => (r() % 100 < density ? 1 : 0), at));
    assert.ok(Number.isInteger(d) && d >= 0 && d < 4, `answered ${d}`);
  }
});
