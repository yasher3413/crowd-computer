// The crowd lives here, away from the drawing thread.
import { assemble } from './asm.js';
import { buildComputer } from './computer.js';
import { Machine, mulberry } from './machine.js';
import { OP } from './isa.js';
import { chooseDirection, look } from './autopilot.js';

let random = Math.random;
let machine, nets, program, period;
let autopilot = true, plannedFor = -1;
let unread = false, queue = [];
let lastSeconds = performance.now();

// A press waits its turn, so two quick presses are two turns. The machine asks
// for the next one whenever the crowd carries out an INP.
function press(d) {
  if (!unread) { machine.setDirection(d); unread = true; }
  else if (queue.length < 2) queue.push(d);
  else queue[1] = d;
}
function onBeat(m) {
  if (!m.crowd.v[nets.inp]) return;
  unread = false;
  if (queue.length) { m.setDirection(queue.shift()); unread = true; }
}

function reboot() {
  machine.powerOn(random);
  queue = []; unread = false; plannedFor = -1;
  machine.setDirection(1);
}

// Plan once per step of the snake, while the crowd is in its delay loop.
function fly() {
  const pc = machine.read(nets.pc), { delay, step } = program.labels;
  if (pc < delay || pc >= step) return;
  const at = program.names, ram = (a) => machine.read(nets.ram[a & 127]);
  const now = ram(at.HI) * 65536 + ram(at.HEAD) * 256 + ram(at.FOOD);
  if (now === plannedFor) return;
  plannedFor = now;
  machine.setDirection(chooseDirection(look(ram, (p) => machine.crowd.v[nets.pixels[p]], at)));
}

function frame({ ticks, budget, buffer }) {
  const start = performance.now(), { crowd } = machine;
  const from = { i: machine.instructions, f: crowd.flips };
  let left = ticks, ran = 0;
  // At speed, stop at the settled moment of a beat so that what we read is final.
  const align = ticks > 3 * period;
  if (align) left = Math.round(ticks / period) * period + ((machine.beat.high - machine.phase + period) % period);
  while (left > 0) {
    const n = Math.min(left, align ? period * 4 : 64);
    machine.run(n);
    left -= n; ran += n;
    if (autopilot && machine.phase >= machine.beat.high - 1) fly();
    if (performance.now() - start > budget) break;
  }
  if (autopilot && !align && machine.phase < machine.beat.high && machine.phase > machine.beat.high - 8) fly();
  const cards = new Uint8Array(buffer);
  if (ran) crowd.duty(cards, ran);
  const at = program.names, ram = (a) => machine.read(nets.ram[a & 127]);
  postMessage({
    type: 'cards', buffer, ran, asked: ticks, busy: performance.now() - start,
    instructions: machine.instructions - from.i, flips: crowd.flips - from.f,
    drum: machine.phase < machine.beat.high ? 1 : 0, beats: machine.beats,
    pc: machine.read(nets.pc), a: machine.read(nets.a), x: machine.read(nets.x), word: machine.read(nets.word),
    length: ((ram(at.HI) - ram(at.TI)) & 255) + 1, direction: machine.direction,
  }, [buffer]);
}

onmessage = ({ data }) => {
  switch (data.type) {
    case 'start': {
      if (data.seed) random = mulberry(data.seed);
      program = assemble(data.source);
      const net = buildComputer(program.words, program.variables);
      machine = new Machine(net, data.beat);
      machine.onBeat = onBeat;
      nets = net.nets;
      period = data.beat.high + data.beat.low;
      reboot();
      postMessage({ type: 'ready', net, program, ops: OP, period });
      break;
    }
    case 'frame': frame(data); break;
    case 'press': autopilot = false; press(data.direction); break;
    case 'autopilot': autopilot = data.on; queue = []; unread = false; plannedFor = -1; break;
    case 'leave': {
      const gone = data.people.filter((g) => machine.crowd.leave(g));
      postMessage({ type: 'gone', people: gone, cards: gone.map((g) => machine.crowd.v[g]) });
      break;
    }
    case 'back': reboot(); postMessage({ type: 'back' }); break;
  }
};
