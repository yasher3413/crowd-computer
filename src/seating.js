// Who sits where. An eight-sided bowl, opened towards the camera (+z).
// The north stand is one unbroken block: 256 pixels of 4 seats by 3 rows.
import { EXTERNALS } from './netlist.js';
import { mulberry } from './machine.js';

export const PITCH = 0.6, DEPTH = 0.6, RISE = 0.56;
export const TIER = 16, WALK = 1.5, WALK_RISE = 1.1, WALL = 1.6;
export const SCREEN_COLS = 64, SCREEN_ROWS = 48;
const TURN = Math.tan(Math.PI / 8);

// name, inner width in metres, rows
const FACETS = [
  ['North', 43.2, 48], ['North east', 26.4, 34], ['East', 34, 36], ['South east', 26.4, 28],
  ['South', 43.2, 16], ['South west', 26.4, 28], ['West', 34, 36], ['North west', 26.4, 34],
];

function facets() {
  // Walk around the inner edge, turning 45 degrees each time.
  const out = [];
  let ang = 0, x = -FACETS[0][1] / 2, z = 0;
  for (const [name, width, rows] of FACETS) {
    const tx = Math.cos(ang), tz = Math.sin(ang); // along the stand, left to right facing it
    const nx = tz, nz = -tx;                      // away from the pitch
    out.push({ name, width, rows, tx, tz, nx, nz, cx: x + tx * width / 2, cz: z + tz * width / 2, flat: name === 'North' });
    x += tx * width; z += tz * width;
    ang += Math.PI / 4;
  }
  const mid = out[4].cz / 2;
  for (const f of out) f.cz -= mid;
  return out;
}

// Distance back from the front row, and height, of row r.
export function rowAt(f, r) {
  const up = !f.flat && r >= TIER;
  return { back: 0.7 + r * DEPTH + (up ? WALK : 0), y: WALL + r * RISE + (up ? WALK_RISE : 0) };
}
export const halfWidth = (f, back) => f.width / 2 + back * TURN;

export function seatPlan(net, sections) {
  const F = facets(), random = mulberry(1972);
  const seats = []; // { f, r, c, x, y, z }
  const pools = new Map(sections.map((s) => [s, []]));
  const put = (pool, fi, r, u, c) => {
    const f = F[fi], { back, y } = rowAt(f, r);
    const s = { f: fi, r, c, x: f.cx + f.tx * u + f.nx * back, y, z: f.cz + f.tz * u + f.nz * back, gate: -1, section: pool };
    seats.push(s);
    pools.get(pool).push(s);
  };
  // Column by column, with a stairway every so often.
  const fill = (fi, r0, r1, from, to, pool, stair = 20) => {
    const f = F[fi], span = Math.floor(halfWidth(f, rowAt(f, r1 - 1).back) / PITCH) - 1;
    for (let c = -span; c <= span; c++) {
      const aisle = (c + 400) % stair;
      if (c < from || c > to) continue;
      if (aisle < 2) { if (!aisle) steps(fi, r0, r1, (c + 0.5) * PITCH); continue; }
      const p = typeof pool === 'function' ? pool(c) : pool;
      for (let r = r0; r < r1; r++) if ((Math.abs(c) + 1.2) * PITCH < halfWidth(f, rowAt(f, r).back)) put(p, fi, r, c * PITCH, c);
    }
  };
  const ALL = 1e9;
  const stairs = F.map(() => []); // [row, sideways]
  function steps(fi, r0, r1, u) {
    const f = F[fi];
    for (let r = r0; r < r1; r++) if (Math.abs(u) + 0.9 < halfWidth(f, rowAt(f, r).back)) stairs[fi].push([r, u]);
  }

  // The screen, seat by seat.
  const screenSeats = [];
  for (let r = 0; r < SCREEN_ROWS; r++) for (let c = 0; c < SCREEN_COLS; c++) {
    put('screen', 0, r, (c - (SCREEN_COLS - 1) / 2) * PITCH, c - 32);
    screenSeats.push(seats[seats.length - 1]);
  }
  pools.set('screen', []);
  net.nets.pixelPeople.forEach((people, p) => people.forEach((g, k) => {
    const row = SCREEN_ROWS - 1 - ((p >> 4) * 3 + (k / 4 | 0)), col = (p & 15) * 4 + (k & 3);
    screenSeats[row * SCREEN_COLS + col].gate = g;
  }));

  // The processor sits in the lower corners either side of the screen.
  // The registers are on the side the evening sun reaches, for the opening shot.
  fill(1, 0, TIER, -ALL, -11, 'arithmetic', 1000);
  fill(1, 0, TIER, -8, 9, 'registers', 1000);
  fill(1, 0, TIER, 12, ALL, 'control', 1000);
  steps(1, 0, TIER, -9.5 * PITCH); steps(1, 0, TIER, 10.5 * PITCH);
  steps(0, 0, SCREEN_ROWS, -19.95); steps(0, 0, SCREEN_ROWS, 19.95);
  fill(7, 0, TIER, -ALL, ALL, 'program', 1000);
  fill(0, 0, SCREEN_ROWS, -ALL, -35, 'crew');
  fill(0, 0, SCREEN_ROWS, 35, ALL, 'crew');
  fill(7, TIER, FACETS[7][2], -ALL, ALL, 'crew');
  fill(1, TIER, FACETS[1][2], -ALL, ALL, 'crew');
  for (const fi of [6, 5, 4, 3, 2]) {
    fill(fi, 0, Math.min(TIER, FACETS[fi][2]), -ALL, ALL, 'memory');
    if (FACETS[fi][2] > TIER) fill(fi, TIER, FACETS[fi][2], -ALL, ALL, 'memory');
  }

  const bySection = new Map(sections.map((s) => [s, []]));
  for (let g = EXTERNALS; g < net.n; g++) bySection.get(net.section[g]).push(g);
  for (const [name, pool] of pools) {
    if (name === 'screen') continue;
    const gates = bySection.get(name), spare = pool.length - gates.length;
    if (spare < 0) throw new Error(`${name} needs ${-spare} more seats`);
    // Leave the least popular seats empty: mostly high up, some anywhere.
    const top = Math.max(...pool.map((s) => s.r));
    const empty = new Set(pool.map((s, i) => [i, random() + 0.55 * (s.r / top) ** 2]).sort((p, q) => q[1] - p[1]).slice(0, spare).map((p) => p[0]));
    let k = 0;
    pool.forEach((s, i) => { if (!empty.has(i)) s.gate = gates[k++]; });
  }

  const seatOf = new Int32Array(net.n).fill(-1);
  seats.forEach((s, i) => { if (s.gate >= 0) seatOf[s.gate] = i; });

  // The opening shot. Bit 0 of the program counter flips on every instruction.
  // Give that person a front seat with the two people they watch beside them.
  const star = net.nets.pc[0];
  const front = pools.get('registers').filter((s) => s.r === 0).sort((p, q) => Math.abs(p.c) - Math.abs(q.c));
  const swap = (g, s) => {
    const old = seats[seatOf[g]], other = s.gate;
    old.gate = other; if (other >= 0) seatOf[other] = seatOf[g];
    s.gate = g; seatOf[g] = seats.indexOf(s);
  };
  const mid = front[0].c;
  swap(star, front.find((s) => s.c === mid));
  swap(net.a[star], front.find((s) => s.c === mid - 1));
  swap(net.b[star], front.find((s) => s.c === mid + 1));

  return { facets: F, stairs, seats, seatOf, star };
}

export function seatName(plan, i) {
  const s = plan.seats[i], f = plan.facets[s.f];
  const n = plan.first ??= new Map();
  const key = s.f * 1000 + s.r;
  if (!n.has(key)) n.set(key, Math.min(...plan.seats.filter((t) => t.f === s.f && t.r === s.r).map((t) => t.c)));
  return `${f.name} stand, row ${s.r + 1}, seat ${s.c - n.get(key) + 1}`;
}
