// The crowd. Unit delay, event driven: on every tick each person reacts to
// what they saw one tick ago. Only people watching someone who changed look up.
import { EXTERNALS, NET, watchers } from './netlist.js';

export class Crowd {
  constructor(net) {
    this.net = net;
    this.n = net.n;
    this.a = net.a.slice();
    this.b = net.b.slice();
    const w = watchers(net);
    this.start = w.start;
    this.list = w.list;
    this.v = new Uint8Array(net.n);
    this.away = new Uint8Array(net.n);
    this.seen = new Int32Array(net.n).fill(-1);
    this.changed = new Int32Array(net.n);
    this.next = new Int32Array(net.n);
    this.look = new Int32Array(net.n);
    this.nChanged = 0;
    this.time = 0;
    this.flips = 0;
    this.looks = 0;
    // Sum of (time went down - time went up), for exact time-averaged cards.
    this.up = new Int32Array(net.n);
  }

  // Power on. Every storage pair starts in a random but opposite state.
  // Everyone else starts at whatever their two people imply.
  seat(random) {
    const { v, a, b, n } = this;
    v.fill(0);
    // The drum is loud and reset is held, so every write strobe is shut. If one
    // were open here it could close on a moving value and leave a storage pair
    // flapping forever, exactly as it would in silicon.
    v[NET.ONE] = v[NET.CLK] = v[NET.RESET] = 1;
    const fixed = new Uint8Array(n);
    for (const [q, qn] of this.net.latches) {
      v[q] = random() < 0.5 ? 1 : 0;
      v[qn] = v[q] ^ 1;
      fixed[q] = fixed[qn] = 1;
    }
    for (let pass = 0, dirty = true; dirty && pass < 200; pass++) {
      dirty = false;
      for (let g = EXTERNALS; g < n; g++) {
        if (fixed[g]) continue;
        const x = 1 ^ (v[a[g]] & v[b[g]]);
        if (x !== v[g]) { v[g] = x; dirty = true; }
      }
    }
    this.time = 0; this.flips = 0; this.looks = 0;
    this.seen.fill(-1);
    this.up.fill(0);
    // Have everyone look once on the first tick.
    this.nChanged = n;
    for (let i = 0; i < n; i++) this.changed[i] = i;
  }

  // Drive a line from outside the crowd. Seen by its watchers on the next tick.
  drive(line, value) {
    if (this.v[line] === value) return;
    this.v[line] = value;
    this.up[line] += value ? -this.time : this.time;
    this.changed[this.nChanged++] = line;
  }

  tick() {
    const { v, a, b, start, list, seen, changed, next, look, up } = this;
    const t = ++this.time;
    let nLook = 0, nNext = 0;
    for (let i = 0, m = this.nChanged; i < m; i++) {
      const c = changed[i];
      for (let j = start[c], e = start[c + 1]; j < e; j++) {
        const g = list[j];
        if (seen[g] !== t) { seen[g] = t; look[nLook++] = g; }
      }
    }
    for (let i = 0; i < nLook; i++) {
      const g = look[i];
      if ((v[a[g]] & v[b[g]]) === v[g]) next[nNext++] = g;
    }
    for (let i = 0; i < nNext; i++) {
      const g = next[i];
      v[g] ^= 1;
      up[g] += v[g] ? -t : t;
    }
    this.changed = next;
    this.next = changed;
    this.nChanged = nNext;
    this.flips += nNext;
    this.looks += nLook;
    return nNext;
  }

  // Someone goes for a hot dog. Their card stays exactly as they left it: a
  // stuck-at fault. Watching the constant lines pins the output with no
  // special case in the inner loop.
  leave(g) {
    if (g < EXTERNALS || this.away[g]) return false;
    this.away[g] = 1;
    this.a[g] = this.b[g] = this.v[g] ^ 1;
    return true;
  }
  allBack() {
    this.away.fill(0);
    this.a.set(this.net.a);
    this.b.set(this.net.b);
  }

  // Fraction of the last `span` ticks each card was up, 0..255. Resets the sum.
  duty(out, span) {
    const { v, up, n, time } = this;
    if (span <= 0) {
      for (let g = 0; g < n; g++) out[g] = v[g] * 255;
      return;
    }
    const k = 255 / span;
    for (let g = 0; g < n; g++) {
      out[g] = (up[g] + (v[g] ? time : 0)) * k + 0.5;
      up[g] = v[g] ? -time : 0;
    }
    // Restart the tick counter long before it can overflow 32 bits.
    if (time > 1e9) {
      this.time = 0;
      up.fill(0);
      this.seen.fill(-1);
    }
  }
}
