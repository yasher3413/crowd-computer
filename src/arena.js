// Concrete, grass, flags and the drummer.
import { PITCH, DEPTH, RISE, TIER, WALL, rowAt, halfWidth } from './seating.js';

const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const COLOUR = {
  sky: hex(0xbfe0ea), grass: hex(0x6fae5c), stripe: hex(0x7ab866), line: hex(0xf4f1e4),
  track: hex(0xe3d3b4), concrete: hex(0xcfcabd), riser: hex(0xbab5a8), stair: hex(0xe4e0d4), wall: hex(0xdad5c7),
  plaza: hex(0xd3dcc0), ground: hex(0xa9cf9b), navy: hex(0x14284b), cream: hex(0xf6f0dd), vermilion: hex(0xf0431f),
};
const PASTEL = [0xf2b8a0, 0xf4d58a, 0xa9cfe6, 0xc3dba0, 0xe9c3d0, 0xf7f0dc].map(hex);

export class Solid {
  constructor() { this.data = []; }
  quad(a, b, c, d, col) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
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
  s.ring(0, 0, 0, 900, -0.12, C.ground, 48);
  s.ring(0, 0, 0, 96, -0.08, C.plaza, 64);
  s.fan(inner, 0, C.track);
  // Pitch
  const W = 32, H = 21;
  for (let i = 0; i < 10; i++) s.flat(-W - 2 + i * (2 * W + 4) / 10, -H - 2, -W - 2 + (i + 1) * (2 * W + 4) / 10, H + 2, 0.03, i & 1 ? C.stripe : C.grass);
  const t = 0.16, y = 0.05, L = C.line;
  const frame = (x0, z0, x1, z1) => { s.flat(x0, z0, x1, z0 + t, y, L); s.flat(x0, z1 - t, x1, z1, y, L); s.flat(x0, z0, x0 + t, z1, y, L); s.flat(x1 - t, z0, x1, z1, y, L); };
  frame(-W, -H, W, H);
  s.flat(-t / 2, -H, t / 2, H, y, L);
  s.ring(0, 0, 6, t, y, L);
  for (const q of [-1, 1]) { const a = Math.min(q * W, q * (W - 9)), b = Math.max(q * W, q * (W - 9)); frame(a, -11, b, 11); frame(q > 0 ? W - 3.4 : -W, -5, q > 0 ? W : -W + 3.4, 5); }

  for (const f of plan.facets) {
    const w = (b) => halfWidth(f, b);
    const span = (b0, y0, b1, y1, col) => s.quad(at(f, -w(b0), b0, y0), at(f, w(b0), b0, y0), at(f, w(b1), b1, y1), at(f, -w(b1), b1, y1), col);
    span(0, 0, 0, WALL + 0.5, C.wall);          // front wall
    span(0, WALL + 0.5, 0.15, WALL + 0.5, C.cream);
    span(0.15, WALL + 0.5, 0.15, WALL, C.wall);
    let prevY = WALL, prevB = 0.15;
    const top = backOf(f);
    const side = (b0, b1, h) => { for (const q of [-1, 1]) { const p = [at(f, q * w(b0), b0, 0), at(f, q * w(b1), b1, 0), at(f, q * w(b1), b1, h), at(f, q * w(b0), b0, h)]; if (q < 0) p.reverse(); s.quad(...p, C.wall); } };
    for (let r = 0; r < f.rows; r++) {
      const { back, y } = rowAt(f, r), front = back - 0.2, end = back + DEPTH - 0.2;
      if (r && back - rowAt(f, r - 1).back > DEPTH + 0.01) {          // walkway between tiers
        span(prevB, prevY, front, prevY, C.stair);
        side(prevB, front, prevY);
      }
      if (y > prevY) span(front, prevY, front, y, C.riser);
      span(front, y, r === f.rows - 1 ? top.back : end, y, C.concrete);
      side(front, r === f.rows - 1 ? top.back : end, y);
      prevY = y; prevB = end;
    }
    // Stairways, two steps to a row.
    const stairs = plan.stairs[plan.facets.indexOf(f)];
    for (const [r, u] of stairs) {
      const { back, y } = rowAt(f, r), b = back - 0.2, h = PITCH * 0.95;
      const step = (b0, b1, y0, y1) => {
        s.quad(at(f, u - h, b0, y0), at(f, u + h, b0, y0), at(f, u + h, b0, y1), at(f, u - h, b0, y1), C.riser);
        s.quad(at(f, u - h, b0, y1), at(f, u + h, b0, y1), at(f, u + h, b1, y1), at(f, u - h, b1, y1), C.stair);
      };
      step(b - 0.28, b, y - RISE, y - RISE / 2);
      s.quad(at(f, u - h, b - 0.01, y - RISE / 2), at(f, u + h, b - 0.01, y - RISE / 2), at(f, u + h, b - 0.01, y + 0.01), at(f, u - h, b - 0.01, y + 0.01), C.riser);
      s.quad(at(f, u - h, b - 0.01, y + 0.01), at(f, u + h, b - 0.01, y + 0.01), at(f, u + h, b + DEPTH - 0.28, y + 0.01), at(f, u - h, b + DEPTH - 0.28, y + 0.01), C.stair);
    }
    // Back wall, outside and rim.
    const b = top.back, o = b + 0.5;
    span(b, prevY, b, top.y, C.wall);
    span(b, top.y, o, top.y, C.cream);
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
      if (f.name === 'South') continue;
      const h = top.y + 4.6, k = 0.06;
      s.quad(p(-k, -0.2, top.y), p(k, -0.2, top.y), p(k, -0.2, h), p(-k, -0.2, h), C.cream);
      const col = PASTEL[(i + plan.facets.indexOf(f) * 2) % PASTEL.length];
      // Every flag blows the same way, down wind and down sun.
      const q = p(0, -0.2, h);
      s.quad([q[0], h - 1.5, q[2]], [q[0] + 2.1, h - 1.25, q[2] + 0.3], [q[0] + 2.1, h - 0.25, q[2] + 0.3], [q[0], h, q[2]], col);
    }
  }
  // Drummer's stage at midfield, and flat shadows on the grass.
  const dark = [0.36, 0.58, 0.33];
  s.flat(-1.9, -2.6, 3.4, 1.0, 0.06, dark);
  s.box(-2.2, 0.05, -1.6, 2.2, 0.5, 1.6, C.cream);
  return new Float32Array(s.data);
}

// The drummer, drawn as three moving pieces.
export function buildDrummer() {
  const C = COLOUR, body = new Solid(), stick = new Solid(), n = 20;
  body.box(-0.5, 0.5, -1.35, -0.1, 1.5, -0.95, C.navy); body.box(0.1, 0.5, -1.35, 0.5, 1.5, -0.95, C.navy);
  body.box(-0.6, 1.5, -1.4, 0.6, 2.7, -0.9, hex(0xf4d58a));
  body.box(-0.27, 2.75, -1.42, 0.27, 3.3, -0.9, hex(0xd9a27a)); body.box(-0.32, 3.2, -1.46, 0.32, 3.45, -0.86, C.navy);
  const p = (k, r, y) => [Math.cos(k / n * 6.28319) * r, y, 0.45 + Math.sin(k / n * 6.28319) * r];
  for (let k = 0; k < n; k++) {
    body.quad(p(k + 1, 1.25, 0.5), p(k, 1.25, 0.5), p(k, 1.25, 1.6), p(k + 1, 1.25, 1.6), k % 4 < 2 ? C.navy : C.cream);
    body.quad(p(k + 1, 0, 1.6), p(k + 1, 1.25, 1.6), p(k, 1.25, 1.6), p(k, 0, 1.6), hex(0xfffaf0));
  }
  // One arm and beater, pivoting at the shoulder.
  stick.box(-0.12, -0.12, -0.05, 0.12, 0.12, 1.0, hex(0xf4d58a));
  stick.box(-0.05, -0.05, 1.0, 0.05, 0.05, 1.7, hex(0x7b5a3a));
  stick.box(-0.18, -0.18, 1.65, 0.18, 0.18, 2.0, C.cream);
  return { body: new Float32Array(body.data), stick: new Float32Array(stick.data) };
}
