// Netlist builder. The only gate that exists is a two-input NAND.
//
// Nets 0..EXTERNALS-1 are lines that come from outside the crowd.
// Every other net is the output of exactly one gate, which is one person.
// Pure logic is hash-consed (two people never do the same job) and constant
// folded. Storage uses raw gates, because feedback must not be shared.

export const NET = { ZERO: 0, ONE: 1, CLK: 2, RESET: 3, IN0: 4, IN1: 5 };
export const EXTERNALS = 6;
export const EXTERNAL_NAMES = [
  'the constant 0 line', 'the constant 1 line', 'the drummer', 'the reset line',
  'direction line 0', 'direction line 1',
];

export class Builder {
  constructor() {
    this.a = new Array(EXTERNALS).fill(-1);
    this.b = new Array(EXTERNALS).fill(-1);
    this.section = new Array(EXTERNALS).fill('');
    this.job = new Array(EXTERNALS).fill('');
    this.cons = new Map();
    this.inverse = new Map([[0, 1], [1, 0]]);
    this.latches = []; // [q, qn] pairs, need opposite power-on states
    this.where = 'control';
    this.what = '';
  }

  // Everything created inside fn is seated in `section` and described by `job`.
  scope(section, job, fn) {
    const { where, what } = this;
    this.where = section ?? where;
    this.what = job ?? what;
    const out = fn();
    this.where = where;
    this.what = what;
    return out;
  }

  raw(x = -1, y = -1, job = this.what) {
    this.a.push(x); this.b.push(y);
    this.section.push(this.where); this.job.push(job);
    return this.a.length - 1;
  }
  wire(gate, x, y) { this.a[gate] = x; this.b[gate] = y; }

  nand(x, y) {
    if (x > y) [x, y] = [y, x];
    if (x === 0) return 1;
    if (x === 1) return this.not(y);
    if (x === y) return this.not(x);
    if (this.inverse.get(x) === y) return 1;
    const key = x * 0x100000 + y;
    let g = this.cons.get(key);
    if (g === undefined) this.cons.set(key, g = this.raw(x, y));
    return g;
  }
  not(x) {
    let g = this.inverse.get(x);
    if (g === undefined) {
      g = this.raw(x, x);
      this.inverse.set(x, g);
      this.inverse.set(g, x);
    }
    return g;
  }
  and(x, y) { return this.not(this.nand(x, y)); }
  or(x, y) { return this.nand(this.not(x), this.not(y)); }
  andAll(xs) { return this.tree(xs, (p, q) => this.and(p, q), 1); }
  orAll(xs) { return this.tree(xs, (p, q) => this.or(p, q), 0); }
  tree(xs, op, empty) {
    if (!xs.length) return empty;
    while (xs.length > 1) {
      const next = [];
      for (let i = 0; i < xs.length; i += 2) next.push(i + 1 < xs.length ? op(xs[i], xs[i + 1]) : xs[i]);
      xs = next;
    }
    return xs[0];
  }
  xor(x, y) {
    const m = this.nand(x, y);
    return this.nand(this.nand(x, m), this.nand(y, m));
  }
  // s ? x : y
  mux(s, x, y) {
    if (x === y) return x;
    return this.nand(this.nand(x, s), this.nand(y, this.not(s)));
  }
  // Nine-NAND full adder.
  fullAdder(x, y, c) {
    const m = this.nand(x, y);
    const p = this.nand(this.nand(x, m), this.nand(y, m));
    const n = this.nand(p, c);
    return { sum: this.nand(this.nand(p, n), this.nand(c, n)), carry: this.nand(m, n) };
  }

  // Four-NAND gated latch. Follows d while en is up, holds while it is down.
  latch(d, en, name, sections = {}) {
    const at = (role, fn) => this.scope(sections[role], null, fn);
    const s = at('s', () => this.raw(d, en, `tells ${name} to go up`));
    const r = at('r', () => this.raw(s, en, `tells ${name} to go down`));
    const q = at('q', () => this.raw(-1, -1, `holds ${name}`));
    const qn = at('qn', () => this.raw(r, q, `holds the opposite of ${name}`));
    this.wire(q, s, qn);
    this.inverse.set(q, qn); this.inverse.set(qn, q);
    this.latches.push([q, qn]);
    return { q, qn, s, r, en };
  }

  // Six-NAND rising edge flip-flop using only two-input gates. The textbook
  // version has one three-input gate. An exhaustive search over every wiring
  // of four front gates and an output pair gave this one and no other.
  // d may be connected later with connect().
  flipflop(clk, name) {
    const set = this.raw(-1, -1, `on the drum beat, tells ${name} to go up`);
    const rst = this.raw(clk, set, `on the drum beat, tells ${name} to go down`);
    const nd = this.raw(-1, rst, `looks at the next value of ${name}`);
    const arm = this.raw(set, nd, `remembers the next value of ${name} until the beat`);
    this.wire(set, clk, arm);
    const q = this.raw(-1, -1, name);
    const qn = this.raw(rst, q, `opposite of ${name}`);
    this.wire(q, set, qn);
    this.inverse.set(q, qn); this.inverse.set(qn, q);
    this.latches.push([q, qn]);
    return { q, qn, connect: (d) => { this.a[nd] = d; } };
  }

  // A lookup table over address bits, built by splitting on one bit at a time.
  // Equal sub-tables collapse, so repeated patterns cost nobody.
  table(addr, words, width, order = addr.map((_, i) => addr.length - 1 - i)) {
    const out = [];
    for (let bit = 0; bit < width; bit++) {
      const build = (level, base) => {
        if (level === order.length) return (words[base] >> bit) & 1;
        const v = order[level];
        const lo = build(level + 1, base), hi = build(level + 1, base | (1 << v));
        if (lo === hi) return lo;
        return this.mux(addr[v], hi, lo);
      };
      out.push(build(0, 0));
    }
    return out;
  }

  // Drop everyone nobody ends up depending on, then renumber.
  finish(roots, named) {
    const live = new Uint8Array(this.a.length);
    const stack = [...roots];
    while (stack.length) {
      const g = stack.pop();
      if (g < EXTERNALS || live[g]) continue;
      live[g] = 1;
      stack.push(this.a[g], this.b[g]);
    }
    const map = new Int32Array(this.a.length).fill(-1);
    let n = 0;
    for (let g = 0; g < this.a.length; g++) if (g < EXTERNALS || live[g]) map[g] = n++;
    const a = new Int32Array(n).fill(-1), b = new Int32Array(n).fill(-1);
    const section = new Array(n), job = new Array(n);
    for (let g = 0; g < this.a.length; g++) {
      const m = map[g];
      if (m < 0) continue;
      section[m] = this.section[g]; job[m] = this.job[g];
      if (g >= EXTERNALS) { a[m] = map[this.a[g]]; b[m] = map[this.b[g]]; }
    }
    const remap = (v) => typeof v === 'number' ? map[v]
      : Array.isArray(v) ? v.map(remap)
      : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x)]));
    return {
      n, a, b, section, job,
      latches: this.latches.filter(([q]) => live[q]).map(remap),
      nets: remap(named),
    };
  }
}

// Who is watching each net, in compressed form.
export function watchers(net) {
  const start = new Int32Array(net.n + 1);
  for (let g = EXTERNALS; g < net.n; g++) {
    start[net.a[g] + 1]++;
    if (net.b[g] !== net.a[g]) start[net.b[g] + 1]++;
  }
  for (let i = 0; i < net.n; i++) start[i + 1] += start[i];
  const list = new Int32Array(start[net.n]);
  const fill = start.slice();
  for (let g = EXTERNALS; g < net.n; g++) {
    list[fill[net.a[g]]++] = g;
    if (net.b[g] !== net.a[g]) list[fill[net.b[g]]++] = g;
  }
  return { start, list };
}
