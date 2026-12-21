// Power, drum and input. Everything here is outside the crowd.
import { Crowd } from './crowd.js';
import { NET, EXTERNALS } from './netlist.js';

export function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Machine {
  // beat = { high, low }: how many ticks the drum is loud and quiet.
  constructor(net, beat) {
    this.net = net;
    this.beat = beat;
    this.crowd = new Crowd(net);
    this.direction = 1;
    this.onBeat = null; // called just before each rising edge
  }

  powerOn(random = Math.random) {
    const { crowd } = this;
    crowd.allBack();
    crowd.seat(random);
    this.phase = 0;      // ticks since the last rising edge
    this.beats = 0;
    this.instructions = 0;
    crowd.drive(NET.RESET, 1);
    crowd.drive(NET.CLK, 1);
    // Let everyone settle before the first real beat, then hold reset for two
    // beats so the program counter is 0, and let go.
    for (let i = 0; i < 2 * (this.beat.high + this.beat.low); i++) crowd.tick();
    this.phase = this.beat.high;
    crowd.drive(NET.CLK, 0);
    for (let i = 0; i < 2; i++) this.run(this.beat.high + this.beat.low);
    this.releasing = true;
    while (this.releasing) this.run(1);
    this.instructions = 0;
  }

  setDirection(d) { this.direction = d & 3; }

  // Advance by a number of ticks, drumming as we go.
  run(ticks) {
    const { crowd, beat } = this;
    const period = beat.high + beat.low;
    while (ticks > 0) {
      if (this.phase === beat.high) {
        crowd.drive(NET.CLK, 0);
        // Input and reset change as the drum goes quiet. The registers are not
        // listening then, and there is time to settle before they are. Changing
        // them on the loud beat would race the registers.
        crowd.drive(NET.IN0, this.direction & 1);
        crowd.drive(NET.IN1, this.direction >> 1);
        if (this.releasing) { crowd.drive(NET.RESET, 0); this.releasing = false; }
      }
      if (this.phase >= period) {
        this.phase = 0;
        this.onBeat?.(this);
        crowd.drive(NET.CLK, 1);
        this.beats++;
        this.instructions++;
      }
      const n = Math.min(ticks, (this.phase < beat.high ? beat.high : period) - this.phase);
      for (let i = 0; i < n; i++) crowd.tick();
      this.phase += n;
      ticks -= n;
    }
  }

  // Run to the moment just before the drum goes quiet: registers hold the
  // result of the last instruction and its writes are done.
  finishInstruction() {
    const period = this.beat.high + this.beat.low;
    this.run(((this.beat.high - this.phase + period) % period) || period);
  }

  read(nets) {
    const { v } = this.crowd;
    let x = 0;
    for (let i = 0; i < nets.length; i++) x |= v[nets[i]] << i;
    return x;
  }
  get people() { return this.net.n - EXTERNALS; }
}
