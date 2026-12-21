import test from 'node:test';
import assert from 'node:assert/strict';
import { Builder, NET, EXTERNALS } from '../src/netlist.js';
import { Crowd } from '../src/crowd.js';
import { Machine, mulberry } from '../src/machine.js';
import { analyse } from '../src/timing.js';
import { load } from '../tools/load.js';
import { measure } from '../tools/settle.js';
import { pair, beat } from './lockstep.js';

// Small test rigs feed values through latches we set by hand.
function rig(n, build) {
  const b = new Builder();
  const pins = Array.from({ length: n }, () => { const q = b.raw(), qn = b.raw(q, q); b.wire(q, qn, qn); return q; });
  const out = build(b, pins);
  const net = b.finish([...pins, ...Object.values(out).flat()], { pins, out });
  const c = new Crowd(net);
  c.seat(mulberry(1));
  const quiet = (max = 500) => { let t = 0; while (c.nChanged) { c.tick(); if (++t > max) assert.fail('never settled'); } return t; };
  quiet();
  const { nets } = net;
  const set = (i, v) => {
    const q = nets.pins[i];
    if (c.v[q] === v) return;
    for (const g of [q, net.a[q]]) { c.v[g] ^= 1; c.changed[c.nChanged++] = g; }
  };
  const read = (xs) => xs.reduce((s, g, i) => s | (c.v[g] << i), 0);
  return { c, net, nets, set, quiet, read };
}

test('every person watches exactly two people, or one person twice', () => {
  const { net } = load();
  assert.equal(net.a.length, net.n);
  for (let g = EXTERNALS; g < net.n; g++) {
    for (const x of [net.a[g], net.b[g]]) assert.ok(Number.isInteger(x) && x >= 0 && x < net.n && x !== g, `gate ${g}`);
    assert.ok(net.job[g] && net.section[g], `gate ${g} has a seat and a job`);
  }
});

test('adder: all 131,072 sums', () => {
  const r = rig(17, (b, p) => {
    const sum = []; let c = p[16];
    for (let i = 0; i < 8; i++) { const s = b.fullAdder(p[i], p[8 + i], c); sum.push(s.sum); c = s.carry; }
    return { sum: [...sum, c] };
  });
  for (let k = 0; k < 1 << 17; k++) {
    const g = k ^ (k >> 1); // one pin at a time
    for (let i = 0; i < 17; i++) r.set(i, (g >> i) & 1);
    r.quiet();
    assert.equal(r.read(r.nets.out.sum), (g & 255) + ((g >> 8) & 255) + (g >> 16));
  }
});

test('flip-flop: six people, copies on the rising edge only, holds otherwise', () => {
  let gates;
  const r = rig(2, (b, p) => { const n = b.a.length; const f = b.flipflop(p[1], 'q'); f.connect(p[0]); gates = b.a.length - n; return { q: [f.q], qn: [f.qn] }; });
  assert.equal(gates, 6);
  const rnd = mulberry(4), q = () => r.c.v[r.nets.out.q[0]], qn = () => r.c.v[r.nets.out.qn[0]];
  r.set(1, 0); r.quiet();
  let held;
  for (let i = 0; i < 5000; i++) {
    for (let k = 0; k < 6; k++) { // noise while the drum is quiet
      r.set(0, rnd() * 2 | 0); r.c.tick();
      if (held !== undefined) assert.equal(q(), held);
    }
    const d = rnd() * 2 | 0;
    r.set(0, d); r.quiet();
    r.set(1, 1); r.c.tick(); r.c.tick(); r.c.tick(); // hold time: three ticks
    for (let k = 0; k < 6; k++) { r.set(0, rnd() * 2 | 0); r.c.tick(); }
    r.quiet();
    assert.equal(q(), d); assert.equal(qn(), d ^ 1);
    held = d;
    r.set(1, 0); r.c.tick();
  }
});

test('latch: four people, follows while open, holds while shut', () => {
  let gates;
  const r = rig(2, (b, p) => { const n = b.a.length; const l = b.latch(p[0], p[1], 'q'); gates = b.a.length - n; return { q: [l.q], qn: [l.qn] }; });
  assert.equal(gates, 4);
  const rnd = mulberry(6);
  for (let i = 0; i < 5000; i++) {
    const d = rnd() * 2 | 0;
    r.set(0, d); r.quiet(); r.set(1, 1); r.quiet();
    assert.equal(r.read(r.nets.out.q), d);
    r.set(1, 0); r.quiet(); r.set(0, rnd() * 2 | 0); r.quiet();
    assert.equal(r.read(r.nets.out.q), d);
    assert.equal(r.read(r.nets.out.qn), d ^ 1);
  }
});

test('program lookup: every bit of every address, for Snake and for noise', () => {
  const rnd = mulberry(8);
  for (const words of [load().program.words, Uint16Array.from({ length: 256 }, () => rnd() * 4096 | 0)]) {
    const r = rig(8, (b, p) => ({ word: b.table(p, words, 12) }));
    for (let a = 0; a < 256; a++) {
      for (let i = 0; i < 8; i++) r.set(i, (a >> i) & 1);
      r.quiet();
      assert.equal(r.read(r.nets.out.word), words[a]);
    }
  }
});

test('memory: march through all 128 bytes and all 256 pixels with four patterns', () => {
  for (const pattern of [0x00, 0xff, 0x55, 0xaa]) {
    for (let base = 0; base < 128; base += 16) {
      const src = ['LDI 0'];
      for (let i = 0; i < 16; i++) src.push(`LDI ${pattern ^ (i * 17)}`, `STA ${base + i}`);
      for (let i = 0; i < 16; i++) src.push(`LDA ${base + i}`, `LDI ${(base * 2 + i * 2) & 255}`, 'TAX', `PSET ${(pattern + i) & 1}`, 'PIX');
      const q = pair(src.join('\n'), base + pattern);
      for (let i = 0; i < 113; i++) q.step();
      for (let i = 0; i < 16; i++) {
        assert.equal(q.m.read(q.net.nets.ram[base + i]), pattern ^ (i * 17));
        assert.equal(q.m.crowd.v[q.net.nets.pixels[(base * 2 + i * 2) & 255]], (pattern + i) & 1);
      }
    }
  }
});

test('timing: write strobes shut before address or data can move, and the beat is long enough', (t) => {
  const { net } = load();
  const w = analyse(net);
  t.diagnostic(JSON.stringify(w));
  assert.ok(w.slack >= 1, `slack is ${w.slack}`);
  assert.ok(beat.high >= w.longestPath, 'the loud part covers the longest chain in the wiring');
  assert.ok(beat.low >= w.longestInputPath);
  const seen = measure(net, { seed: 77, instructions: 4000 });
  t.diagnostic(`settles in ${seen.high} ticks, then ${seen.low}. The beat allows ${beat.high} and ${beat.low}`);
  assert.ok(seen.high < beat.high && seen.low < beat.low);
});

test('timing: watched live, nothing moves at an open latch', () => {
  const { net } = load();
  const m = new Machine(net, beat);
  m.powerOn(mulberry(21));
  const { v } = m.crowd;
  const latches = [...net.nets.ramLatches.flat(), ...net.nets.pixelLatches]
    .map(([s, en]) => ({ en, d: net.a[s] === en ? net.b[s] : net.a[s] }));
  const enables = [...new Set(latches.map((l) => l.en))];
  const byEnable = new Map(enables.map((en) => [en, latches.filter((l) => l.en === en).map((l) => l.d)]));
  let opened = 0, was = new Map();
  for (let i = 0; i < 400000; i++) {
    m.run(1);
    const now = new Map();
    for (const en of enables) if (v[en]) now.set(en, byEnable.get(en).reduce((s, d, k) => s | v[d] << k, 0));
    assert.ok(now.size <= 1, 'never two rows open at once');
    for (const [en, d] of now) if (was.has(en)) assert.equal(d, was.get(en)); else opened++;
    was = now;
  }
  assert.ok(opened > 500);
});

test('power on: storage pairs start opposite and the crowd settles', () => {
  const { net } = load();
  for (let seed = 0; seed < 40; seed++) {
    const c = new Crowd(net);
    c.seat(mulberry(seed));
    for (const [q, qn] of net.latches) assert.notEqual(c.v[q], c.v[qn]);
    let t = 0;
    while (c.nChanged && t < 400) { c.tick(); t++; }
    assert.ok(t < 400, `seed ${seed} never settled`);
  }
  assert.equal(NET.CLK, 2);
});

test('hot dogs: an empty seat holds its last card, and everyone back restores the computer', () => {
  const { net } = load();
  const m = new Machine(net, beat);
  m.powerOn(mulberry(1));
  m.run(200000);
  const rnd = mulberry(2), gone = new Map();
  while (gone.size < 100) { const g = EXTERNALS + (rnd() * m.people | 0); if (m.crowd.leave(g)) gone.set(g, m.crowd.v[g]); }
  for (let i = 0; i < 200; i++) { m.run(997); for (const [g, v] of gone) assert.equal(m.crowd.v[g], v); }
  const fresh = new Machine(net, beat);
  m.powerOn(mulberry(9)); fresh.powerOn(mulberry(9));
  m.run(300000); fresh.run(300000);
  assert.deepEqual(m.crowd.v, fresh.crowd.v);
});

test('averaged cards match a tick by tick count', () => {
  const { net } = load();
  const m = new Machine(net, beat);
  m.powerOn(mulberry(1));
  const sum = new Float64Array(net.n), out = new Uint8Array(net.n);
  m.crowd.duty(out, 1);
  for (let i = 0; i < 1000; i++) { m.run(1); for (let g = 0; g < net.n; g++) sum[g] += m.crowd.v[g]; }
  // A flip on tick t counts from the next tick on, so allow one tick each way.
  m.crowd.duty(out, 1000);
  for (let g = EXTERNALS; g < net.n; g++) assert.ok(Math.abs(out[g] / 255 - sum[g] / 1000) < 0.09, net.job[g]);
});
