// Run the crowd and the reference side by side and compare everything.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Machine, mulberry } from '../src/machine.js';
import { assemble } from '../src/asm.js';
import { buildComputer } from '../src/computer.js';
import { Emulator } from './emulator.js';

export const beat = JSON.parse(readFileSync(new URL('../src/beat.json', import.meta.url)));
export const snake = (pace) => {
  const text = readFileSync(new URL('../programs/snake.asm', import.meta.url), 'utf8');
  return pace ? text.replace(/^PACE\s*=\s*\d+/m, `PACE = ${pace}`) : text;
};

export function pair(source, seed) {
  const program = typeof source === 'string' ? assemble(source) : { words: source, variables: {}, names: {}, labels: {} };
  const net = buildComputer(program.words, program.variables);
  const m = new Machine(net, beat);
  m.powerOn(mulberry(seed));
  // Look at the crowd once the first instruction is showing but not yet done.
  m.run(beat.high + beat.low - m.phase);
  const { nets } = net, { v } = m.crowd;
  const e = new Emulator(program.words);
  // The first beat completes instruction 0. Before that, copy what the crowd
  // powered up with, since memory starts random.
  nets.ram.forEach((r, i) => { e.ram[i] = m.read(r); });
  nets.pixels.forEach((p, i) => { e.pix[i] = v[p]; });
  e.a = m.read(nets.a); e.x = m.read(nets.x); e.pc = m.read(nets.pc);
  assert.equal(e.pc, 0, 'starts at address 0');
  let count = 0;
  const step = (direction) => {
    // phase is at the end of a beat here, input for this instruction was driven
    // when the drum last went quiet.
    m.finishInstruction();
    e.step(lastInput);
    lastInput = direction ?? lastInput;
    m.setDirection(lastInput);
    count++;
    compare();
  };
  let lastInput = m.direction;
  const compare = () => {
    if (m.read(nets.a) !== e.a || m.read(nets.x) !== e.x || m.read(nets.pc) !== e.pc) {
      assert.fail(`registers differ after ${count}: crowd ${[m.read(nets.a), m.read(nets.x), m.read(nets.pc)]} reference ${[e.a, e.x, e.pc]}`);
    }
    for (let i = 0; i < 128; i++) if (m.read(nets.ram[i]) !== e.ram[i]) assert.fail(`ram ${i} differs after ${count}`);
    for (let i = 0; i < 256; i++) for (const g of nets.pixelPeople[i]) if (v[g] !== e.pix[i]) assert.fail(`pixel ${i} differs after ${count}`);
  };
  return { m, e, net, program, step, get count() { return count; } };
}
