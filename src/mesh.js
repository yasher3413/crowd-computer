// Low-poly people and the stadium they sit in. Everything is flat shaded.
export const MAT = { SHIRT: 0, SKIN: 1, HAIR: 2, TROUSERS: 3, CARD: 4, CARD_BACK: 5, SEAT: 6, SHADOW: 7, INK: 8 };
export const PART = { BODY: 0, ARM: 1, CARD: 2, SEAT: 3, SHADOW: 4 };
export const SHOULDER = [0, 0.92, 0.04];
export const CARD_W = 0.56, CARD_H = 0.72;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Mesh {
  constructor() { this.data = []; }
  tri(a, b, c, mat, part) {
    const n = unit(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) this.data.push(...p, ...n, mat, part);
  }
  quad(a, b, c, d, mat, part) { this.tri(a, b, c, mat, part); this.tri(a, c, d, mat, part); }
  // Box between two rectangles: bottom (y0) and top (y1), each centre z, half width, half depth.
  taper(y0, w0, d0, z0, y1, w1, d1, z1, mat, part, x = 0, skip = '') {
    const p = (y, w, d, z, sx, sz) => [x + sx * w, y, z + sz * d];
    const b = (sx, sz) => p(y0, w0, d0, z0, sx, sz), t = (sx, sz) => p(y1, w1, d1, z1, sx, sz);
    this.quad(b(-1, 1), b(1, 1), t(1, 1), t(-1, 1), mat, part);
    this.quad(b(1, -1), b(-1, -1), t(-1, -1), t(1, -1), mat, part);
    if (!skip.includes('s')) {
      this.quad(b(1, 1), b(1, -1), t(1, -1), t(1, 1), mat, part);
      this.quad(b(-1, -1), b(-1, 1), t(-1, 1), t(-1, -1), mat, part);
    }
    if (!skip.includes('t')) this.quad(t(-1, 1), t(1, 1), t(1, -1), t(-1, -1), mat, part);
  }
  // Rings of points joined up: [y, half width, half depth, centre z].
  lathe(rings, sides, mat, part, matOf) {
    const at = ([y, w, d, z], k) => {
      const a = (k + 0.5) / sides * Math.PI * 2;
      return [Math.sin(a) * w, y, z + Math.cos(a) * d];
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const m = matOf ? matOf(i, (k + 1) / sides) : mat;
      this.quad(at(rings[i], k), at(rings[i], k + 1), at(rings[i + 1], k + 1), at(rings[i + 1], k), m, part);
    }
  }
}

export function person(level) {
  const m = new Mesh(), { SHIRT, SKIN, HAIR, TROUSERS, CARD, CARD_BACK, SEAT, SHADOW, INK } = MAT;
  const { BODY, ARM, CARD: C, SEAT: S, SHADOW: SH } = PART;
  if (level === 0) {
    m.lathe([[0.42, 0.17, 0.12, -0.04], [0.6, 0.18, 0.12, -0.03], [0.86, 0.23, 0.12, -0.02], [0.96, 0.17, 0.09, -0.02], [0.985, 0.07, 0.06, 0]], 10, SHIRT, BODY);
    m.lathe([[0.96, 0.05, 0.05, 0], [1.03, 0.05, 0.05, 0.005]], 8, SKIN, BODY);
    // Head, with hair over the top and round the back.
    m.lathe([[1.0, 0.045, 0.05, 0.02], [1.03, 0.08, 0.09, 0.015], [1.1, 0.1, 0.115, 0.01], [1.18, 0.105, 0.12, 0.0], [1.25, 0.09, 0.105, -0.005], [1.295, 0.05, 0.06, -0.01], [1.305, 0.001, 0.001, -0.01]], 10, SKIN, BODY,
      (i, u) => (i >= 4 || (i === 3 && u > 0.15 && u < 0.85) || (i === 2 && u > 0.25 && u < 0.75) ? HAIR : SKIN));
    for (const s of [-1, 1]) {
      const e = 0.042 * s;
      m.quad([e - 0.012, 1.128, 0.127], [e + 0.012, 1.128, 0.127], [e + 0.012, 1.155, 0.126], [e - 0.012, 1.155, 0.126], INK, BODY);
      // legs
      m.taper(0.4, 0.075, 0.2, 0.2, 0.54, 0.07, 0.2, 0.19, TROUSERS, BODY, 0.1 * s);
      m.taper(0.06, 0.05, 0.055, 0.36, 0.44, 0.06, 0.06, 0.36, TROUSERS, BODY, 0.1 * s);
      m.taper(0, 0.055, 0.11, 0.4, 0.07, 0.05, 0.09, 0.39, INK, BODY, 0.1 * s);
      // arms point forward from the shoulder, sleeve then forearm then hand
      const x = 0.235 * s;
      const tube = (z0, w0, z1, w1, x0, x1, mat) => {
        const r = (z, w, xx, a) => [xx + Math.cos(a) * w, SHOULDER[1] + Math.sin(a) * w, SHOULDER[2] + z];
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * 6.2832, b = (k + 1) / 6 * 6.2832;
          m.quad(r(z0, w0, x0, a), r(z1, w1, x1, a), r(z1, w1, x1, b), r(z0, w0, x0, b), mat, ARM);
        }
        m.quad(r(z1, w1, x1, 0.5), r(z1, w1, x1, 2), r(z1, w1, x1, 3.6), r(z1, w1, x1, 5.2), mat, ARM);
      };
      tube(-0.04, 0.062, 0.2, 0.052, x, x + 0.012 * s, SHIRT);
      tube(0.2, 0.036, 0.46, 0.03, x + 0.012 * s, x + 0.01 * s, SKIN);
      tube(0.45, 0.038, 0.53, 0.032, x + 0.01 * s, x, SKIN);
    }
    m.quad([-0.21, 0.004, 0], [0.21, 0.004, 0], [0.17, 0.004, 1], [-0.17, 0.004, 1], SHADOW, SH);
  } else {
    m.taper(0.42, 0.16, 0.1, -0.03, 0.97, 0.21, 0.09, -0.02, SHIRT, BODY);
    if (level === 1) {
      m.lathe([[1.0, 0.07, 0.08, 0.01], [1.1, 0.105, 0.115, 0.005], [1.19, 0.105, 0.115, 0], [1.29, 0.05, 0.05, -0.01]], 6, SKIN, BODY, (i, u) => (i >= 2 || (i === 1 && u > 0.3 && u < 0.7) ? HAIR : SKIN));
      m.quad([-0.05, 1.29, 0.04], [0.05, 1.29, 0.04], [0.05, 1.29, -0.06], [-0.05, 1.29, -0.06], HAIR, BODY);
      for (const s of [-1, 1]) {
        m.taper(0.4, 0.075, 0.2, 0.2, 0.54, 0.07, 0.2, 0.19, TROUSERS, BODY, 0.1 * s);
        m.taper(0, 0.05, 0.06, 0.36, 0.42, 0.06, 0.06, 0.36, TROUSERS, BODY, 0.1 * s, 't');
      }
      m.quad([-0.21, 0.004, 0], [0.21, 0.004, 0], [0.17, 0.004, 1], [-0.17, 0.004, 1], SHADOW, SH);
    } else {
      m.taper(0.98, 0.085, 0.09, 0, 1.17, 0.105, 0.11, 0, SKIN, BODY, 0, 'ts');
      m.taper(1.17, 0.11, 0.115, 0, 1.29, 0.08, 0.085, -0.01, HAIR, BODY, 0, 's');
      m.quad([-0.17, 0.53, 0.38], [0.17, 0.53, 0.38], [0.17, 0.53, 0.05], [-0.17, 0.53, 0.05], TROUSERS, BODY);
      m.quad([-0.15, 0, 0.4], [0.15, 0, 0.4], [0.17, 0.53, 0.38], [-0.17, 0.53, 0.38], TROUSERS, BODY);
    }
    for (const s of [-1, 1]) {
      const x = 0.225 * s, y = SHOULDER[1], z = SHOULDER[2], w = 0.05;
      const strip = (z0, z1, mat) => {
        m.quad([x - w, y + 0.03, z + z1], [x + w, y + 0.03, z + z1], [x + w, y + 0.03, z + z0], [x - w, y + 0.03, z + z0], mat, ARM);
        if (level === 1) m.quad([x - w, y - 0.05, z + z0], [x + w, y - 0.05, z + z0], [x + w, y - 0.05, z + z1], [x - w, y - 0.05, z + z1], mat, ARM);
        if (level === 1) for (const q of [-1, 1]) m.quad([x + q * w, y - 0.05, z + z0], [x + q * w, y - 0.05, z + z1], [x + q * w, y + 0.03, z + z1], [x + q * w, y + 0.03, z + z0], mat, ARM);
      };
      strip(-0.03, 0.22, SHIRT); strip(0.22, 0.52, SKIN);
    }
  }
  // Card: around its own centre, front facing forward.
  const w = CARD_W / 2, h = CARD_H / 2, t = 0.006;
  m.quad([-w, -h, t], [w, -h, t], [w, h, t], [-w, h, t], CARD, C);
  m.quad([w, -h, -t], [-w, -h, -t], [-w, h, -t], [w, h, -t], CARD_BACK, C);
  // The seat, only drawn when nobody is in it.
  if (level) {
    m.quad([-0.21, 0.42, 0.3], [0.21, 0.42, 0.3], [0.21, 0.42, -0.1], [-0.21, 0.42, -0.1], SEAT, S);
    m.quad([-0.21, 0.42, -0.1], [0.21, 0.42, -0.1], [0.2, 0.82, -0.15], [-0.2, 0.82, -0.15], SEAT, S);
    return new Float32Array(m.data);
  }
  m.taper(0.4, 0.21, 0.02, 0.1, 0.44, 0.21, 0.19, 0.12, SEAT, S);
  m.taper(0.42, 0.21, 0.02, -0.12, 0.82, 0.2, 0.02, -0.17, SEAT, S);
  return new Float32Array(m.data);
}
