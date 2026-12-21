// Concrete, grass, flags and the drummer.
import { PITCH, DEPTH, RISE, TIER, WALL, rowAt, halfWidth } from './seating.js';
import { mulberry } from './machine.js';

const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const COLOUR = {
  grass: hex(0x2f8a4a), stripe: hex(0x3f9d55), line: hex(0xfff6ea), track: hex(0x1d5148), lane: hex(0x4b8272),
  concrete: hex(0x77778a), riser: hex(0x55556a), stair: hex(0xa3a3b2), wall: hex(0x9c9aa9), trim: hex(0xe6e2e6),
  plaza: hex(0x3d3a56), night: hex(0x15103f), step: hex(0x2c2566), ink: hex(0x1c1552), yellow: hex(0xffc91f), steel: hex(0xc9c1cf), lamp: [5, 4.4, 3.4],
};
const FLAGS = [0xffc91f, 0xff8d70, 0x9ed4ff, 0xff9dcd, 0x84e6c0, 0xc6b0ff].map(hex);

export class Solid {
  constructor() { this.data = []; }
  quad(a, b, c, d, col) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    if (!v.some(Boolean) || a.every((x, k) => x === b[k])) u.splice(0, 3, ...c.map((x, k) => x - (v.some(Boolean) ? d : b)[k])); // a corner can be folded shut
    if (!v.some(Boolean)) v.splice(0, 3, ...c.map((x, k) => x - a[k]));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c, a, c, d]) this.data.push(...p, n[0] / l, n[1] / l, n[2] / l, ...col);
  }
  fan(pts, y, col) { for (let i = 1; i + 1 < pts.length; i++) this.quad([pts[0][0], y, pts[0][1]], [pts[i + 1][0], y, pts[i + 1][1]], [pts[i][0], y, pts[i][1]], [pts[i][0], y, pts[i][1]], col); }
  ring(cx, cz, r, w, y, col, n = 64) {
    for (let i = 0; i < n; i++) {
      const p = (k, q) => [cx + Math.cos(k / n * 6.28319) * q, y, cz + Math.sin(k / n * 6.28319) * q];
      this.quad(p(i, r), p(i + 1, r), p(i + 1, r + w), p(i, r + w), col);
    }
  }
  flat(x0, z0, x1, z1, y, col) { this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col); }
  box(x0, y0, z0, x1, y1, z1, col) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    this.flat(x0, z0, x1, z1, y1, col);
  }
}

export const RIM = 1.2;
export function backOf(f) { const { back, y } = rowAt(f, f.rows - 1); return { back: back + 1.1, y: y + RIM }; }

export function buildArena(plan) {
  const s = new Solid(), C = COLOUR;
  const at = (f, u, back, y) => [f.cx + f.tx * u + f.nx * back, y, f.cz + f.tz * u + f.nz * back];
  // Inner outline, for the pitch surround.
  const inner = plan.facets.map((f) => at(f, -f.width / 2, 0, 0)).map((p) => [p[0], p[2]]);
  s.ring(0, 0, 0, 900, -0.08, C.plaza, 64);
  s.fan(inner, 0, C.track);
  // Running lanes follow the walls.
  for (const f of plan.facets) for (let k = 1; k < 5; k++) {
    const b = -k * 1.05, w = halfWidth(f, b);
    s.quad(at(f, -w, b, 0.02), at(f, w, b, 0.02), at(f, w, b + 0.09, 0.02), at(f, -w, b + 0.09, 0.02), C.lane);
  }
  // Pitch
  const W = 32, H = 21;
  for (let i = 0; i < 10; i++) s.flat(-W - 2 + i * (2 * W + 4) / 10, -H - 2, -W - 2 + (i + 1) * (2 * W + 4) / 10, H + 2, 0.03, i & 1 ? C.stripe : C.grass);
  const t = 0.16, y = 0.05, L = C.line;
  const frame = (x0, z0, x1, z1) => { s.flat(x0, z0, x1, z0 + t, y, L); s.flat(x0, z1 - t, x1, z1, y, L); s.flat(x0, z0, x0 + t, z1, y, L); s.flat(x1 - t, z0, x1, z1, y, L); };
  // The title is painted on the grass by the renderer, so the markings are few.
  frame(-W, -H, W, H);
  s.ring(0, 0, 6, t, y, L);
  for (const q of [-1, 1]) s.flat(q > 0 ? 6 : -W, -t / 2, q > 0 ? W : -6, t / 2, y, L);

  for (const f of plan.facets) {
    // Behind the screen everything is painted dark, so that dark pixels stay dark.
    const [CONCRETE, RISER, STAIR] = f.flat ? [C.night, C.night, C.step] : [C.concrete, C.riser, C.stair];
    const w = (b) => halfWidth(f, b);
    const span = (b0, y0, b1, y1, col) => s.quad(at(f, -w(b0), b0, y0), at(f, w(b0), b0, y0), at(f, w(b1), b1, y1), at(f, -w(b1), b1, y1), col);
    span(0, 0, 0, WALL + 0.5, C.wall);          // front wall
    span(0, WALL + 0.5, 0.15, WALL + 0.5, C.trim);
    span(0.15, WALL + 0.5, 0.15, WALL, C.wall);
    let prevY = WALL, prevB = 0.15;
    const top = backOf(f);
    const side = (b0, b1, h) => { for (const q of [-1, 1]) { const p = [at(f, q * w(b0), b0, 0), at(f, q * w(b1), b1, 0), at(f, q * w(b1), b1, h), at(f, q * w(b0), b0, h)]; if (q < 0) p.reverse(); s.quad(...p, C.wall); } };
    for (let r = 0; r < f.rows; r++) {
      const { back, y } = rowAt(f, r), front = back - 0.2, end = back + DEPTH - 0.2;
      if (r && back - rowAt(f, r - 1).back > DEPTH + 0.01) {          // walkway between tiers
        span(prevB, prevY, front, prevY, STAIR);
        side(prevB, front, prevY);
      }
      if (y > prevY) span(front, prevY, front, y, RISER);
      span(front, y, r === f.rows - 1 ? top.back : end, y, CONCRETE);
      side(front, r === f.rows - 1 ? top.back : end, y);
      prevY = y; prevB = end;
    }
    // Stairways, two steps to a row.
    const stairs = plan.stairs[plan.facets.indexOf(f)];
    for (const [r, u] of stairs) {
      const { back, y } = rowAt(f, r), b = back - 0.2, h = PITCH * 0.95;
      const step = (b0, b1, y0, y1) => {
        s.quad(at(f, u - h, b0, y0), at(f, u + h, b0, y0), at(f, u + h, b0, y1), at(f, u - h, b0, y1), RISER);
        s.quad(at(f, u - h, b0, y1), at(f, u + h, b0, y1), at(f, u + h, b1, y1), at(f, u - h, b1, y1), STAIR);
      };
      step(b - 0.28, b, y - RISE, y - RISE / 2);
      s.quad(at(f, u - h, b - 0.01, y - RISE / 2), at(f, u + h, b - 0.01, y - RISE / 2), at(f, u + h, b - 0.01, y + 0.01), at(f, u - h, b - 0.01, y + 0.01), RISER);
      s.quad(at(f, u - h, b - 0.01, y + 0.01), at(f, u + h, b - 0.01, y + 0.01), at(f, u + h, b + DEPTH - 0.28, y + 0.01), at(f, u - h, b + DEPTH - 0.28, y + 0.01), STAIR);
    }
    // Back wall, outside and rim.
    const b = top.back, o = b + 0.5;
    span(b, prevY, b, top.y, C.wall);
    span(b, top.y, o, top.y, C.trim);
    s.quad(at(f, w(o), o, 0), at(f, -w(o), o, 0), at(f, -w(o), o, top.y), at(f, w(o), o, top.y), C.wall);
    side(b, o, top.y);
    // Buttresses on the outside, flags on the rim.
    const n = Math.max(2, Math.round(w(o) * 2 / 9));
    for (let i = 0; i <= n; i++) {
      const u = (i / n * 2 - 1) * (w(o) - 0.6);
      const p = (du, db, y) => at(f, u + du, o + db, y);
      s.quad(p(-0.4, 0, top.y - 2), p(-0.4, 3, 0), p(-0.4, 0, 0), p(-0.4, 0, 0), C.riser);
      s.quad(p(0.4, 0, top.y - 2), p(0.4, 0, 0), p(0.4, 3, 0), p(0.4, 3, 0), C.riser);
      s.quad(p(0.4, 3, 0), p(-0.4, 3, 0), p(-0.4, 0, top.y - 2), p(0.4, 0, top.y - 2), C.concrete);
      if (f.name === 'South' || Math.abs(u) < 10.5) continue; // leave room for the lettering
      const h = top.y + 4.6, k = 0.06;
      s.quad(p(-k, -0.2, top.y), p(k, -0.2, top.y), p(k, -0.2, h), p(-k, -0.2, h), C.trim);
      const col = FLAGS[(i + plan.facets.indexOf(f) * 2) % FLAGS.length];
      // Every flag blows the same way, down wind and down sun.
      const q = p(0, -0.2, h);
      s.quad([q[0], h - 1.5, q[2]], [q[0] + 2.1, h - 1.25, q[2] + 0.3], [q[0] + 2.1, h - 0.25, q[2] + 0.3], [q[0], h, q[2]], col);
    }
  }
  // The town outside, and some trees.
  const random = mulberry(1972), some = (a) => a[random() * a.length | 0];
  const HOUSE = [0x5b4d68, 0x4d4562, 0x6b5670, 0x453f5e, 0x64506a].map(hex), ROOF = [0x6a3a4c, 0x4a3d58, 0x74424c, 0x3f3a58].map(hex), TREE = [0x23423f, 0x2b4c44, 0x1f3a40].map(hex);
  for (let i = 0; i < 1500; i++) {
    const a = random() * 6.28319, d = 112 + random() ** 1.5 * 640, gx = Math.round(Math.cos(a) * d / 15) * 15, gz = Math.round(Math.sin(a) * d / 15) * 15;
    if (Math.hypot(gx, gz) < 108) continue;
    if (random() < 0.42) {
      const x = gx + random() * 12 - 6, z = gz + random() * 12 - 6, r = 2 + random() * 2.2, h = 5 + random() * 5, col = some(TREE);
      const ring = (k, q) => [x + Math.cos(k * 1.0472) * q, 0, z + Math.sin(k * 1.0472) * q];
      for (let k = 0; k < 6; k++) {
        const [p0, p1, q0, q1] = [ring(k, r * 0.6), ring(k + 1, r * 0.6), ring(k, r), ring(k + 1, r)], up = (p, y) => [p[0], y, p[2]];
        s.quad(up(p1, 0.5), up(p0, 0.5), up(q0, h * 0.45), up(q1, h * 0.45), col); s.quad(up(q1, h * 0.45), up(q0, h * 0.45), [x, h, z], [x, h, z], col);
      }
      continue;
    }
    const w = 4 + random() * 2.4, e = 4 + random() * 2.4, h = random() < 0.12 ? 14 + random() * 16 : 5 + random() * 5, col = some(HOUSE), top = some(ROOF);
    s.box(gx - w, 0, gz - e, gx + w, h, gz + e, col);
    if (h > 12) { s.flat(gx - w, gz - e, gx + w, gz + e, h + 0.05, C.plaza); continue; }
    s.quad([gx - w, h, gz + e], [gx + w, h, gz + e], [gx + w, h + 3, gz], [gx - w, h + 3, gz], top); s.quad([gx + w, h, gz - e], [gx - w, h, gz - e], [gx - w, h + 3, gz], [gx + w, h + 3, gz], top);
    s.quad([gx + w, h, gz + e], [gx + w, h, gz - e], [gx + w, h + 3, gz], [gx + w, h + 3, gz], col); s.quad([gx - w, h, gz - e], [gx - w, h, gz + e], [gx - w, h + 3, gz], [gx - w, h + 3, gz], col);
  }
  // Four lighting masts outside the corners, just switched on.
  for (const fi of [1, 3, 5, 7]) {
    const f = plan.facets[fi], top = backOf(f), b = top.back + 5, h = top.y + 17;
    const p = (u, d, y) => at(f, u, b + d, y);
    const post = (u0, u1, d0, d1, y0, y1, col, front = col) => {
      s.quad(p(u0, d0, y0), p(u1, d0, y0), p(u1, d0, y1), p(u0, d0, y1), front); s.quad(p(u1, d1, y0), p(u0, d1, y0), p(u0, d1, y1), p(u1, d1, y1), col);
      s.quad(p(u1, d0, y0), p(u1, d1, y0), p(u1, d1, y1), p(u1, d0, y1), col); s.quad(p(u0, d1, y0), p(u0, d0, y0), p(u0, d0, y1), p(u0, d1, y1), col);
      s.quad(p(u0, d0, y1), p(u1, d0, y1), p(u1, d1, y1), p(u0, d1, y1), col);
    };
    post(-0.9, -0.5, 0, 0.4, 0, h, C.steel); post(0.5, 0.9, 0, 0.4, 0, h, C.steel);
    for (let y = 2; y < h; y += 3) post(-0.5, 0.5, 0.1, 0.3, y, y + 0.25, C.steel);
    post(-4.4, 4.4, -0.3, 0.3, h - 0.6, h + 5.4, C.ink);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) {
      const u = -3.6 + i * 1.44, y = h + 0.25 + k * 1.42;
      post(u - 0.52, u + 0.52, -0.42, -0.3, y - 0.52, y + 0.52, C.steel, C.lamp);
    }
  }
  // Drummer's stage at midfield.
  s.box(-2.2, 0.05, -1.6, 2.2, 0.5, 1.6, C.trim);
  return new Float32Array(s.data);
}

// The drummer, drawn as three moving pieces.
export function buildDrummer() {
  const C = COLOUR, body = new Solid(), stick = new Solid(), n = 20;
  body.box(-0.5, 0.5, -1.35, -0.1, 1.5, -0.95, C.ink); body.box(0.1, 0.5, -1.35, 0.5, 1.5, -0.95, C.ink);
  body.box(-0.6, 1.5, -1.4, 0.6, 2.7, -0.9, C.yellow);
  body.box(-0.27, 2.75, -1.42, 0.27, 3.3, -0.9, hex(0xd9a27a)); body.box(-0.32, 3.2, -1.46, 0.32, 3.45, -0.86, C.ink);
  const p = (k, r, y) => [Math.cos(k / n * 6.28319) * r, y, 0.45 + Math.sin(k / n * 6.28319) * r];
  for (let k = 0; k < n; k++) {
    body.quad(p(k + 1, 1.25, 0.5), p(k, 1.25, 0.5), p(k, 1.25, 1.6), p(k + 1, 1.25, 1.6), k % 4 < 2 ? C.ink : C.trim);
    body.quad(p(k + 1, 0, 1.6), p(k + 1, 1.25, 1.6), p(k, 1.25, 1.6), p(k, 0, 1.6), hex(0xfffaf0));
  }
  // One arm and beater, pivoting at the shoulder.
  stick.box(-0.12, -0.12, -0.05, 0.12, 0.12, 1.0, C.yellow);
  stick.box(-0.05, -0.05, 1.0, 0.05, 0.05, 1.7, hex(0x7b5a3a));
  stick.box(-0.18, -0.18, 1.65, 0.18, 0.18, 2.0, C.trim);
  return { body: new Float32Array(body.data), stick: new Float32Array(stick.data) };
}
