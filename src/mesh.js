// People, at three levels of detail. Close up they are smooth, far away flat.
export const MAT = { SHIRT: 0, SKIN: 1, HAIR: 2, TROUSERS: 3, CARD: 4, CARD_BACK: 5, SEAT: 6, INK: 8, SCARF: 9, LIP: 10 };
export const PART = { BODY: 0, ARM: 1, CARD: 2, SEAT: 3, CAP: 5, LONG: 6 };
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
  lathe(rings, sides, mat, part, matOf, smooth = false) {
    const at = ([y, w, d, z], k) => {
      const a = (k + 0.5) / sides * Math.PI * 2;
      return [Math.sin(a) * w, y, z + Math.cos(a) * d];
    };
    const normal = (i, k) => {
      const a = (k + 0.5) / sides * Math.PI * 2, p = rings[Math.max(0, i - 1)], q = rings[Math.min(rings.length - 1, i + 1)], [, w, d] = rings[i];
      const slope = ((p[1] + p[2]) - (q[1] + q[2])) / 2 / (q[0] - p[0] || 1);
      const l = Math.hypot(Math.sin(a) / w, Math.cos(a) / d);
      return unit([Math.sin(a) / w / l, slope, Math.cos(a) / d / l]);
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const m = matOf ? matOf(i, (k + 1) / sides) : mat;
      if (m < 0) continue;
      const c = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]];
      if (!smooth) { this.quad(...c.map(([r, q]) => at(rings[r], q)), m, part); continue; }
      for (const v of [0, 1, 2, 0, 2, 3]) this.data.push(...at(rings[c[v][0]], c[v][1]), ...normal(...c[v]), m, part);
    }
  }
  // A round tube along z, for arms.
  tube(x0, x1, y, z0, z1, w0, w1, mat, part, sides = 7) {
    const at = (e, k) => { const a = k / sides * Math.PI * 2, w = e ? w1 : w0; return [(e ? x1 : x0) + Math.cos(a) * w, y + Math.sin(a) * w, e ? z1 : z0, Math.cos(a), Math.sin(a), 0]; };
    for (let k = 0; k < sides; k++) for (const [e, q] of [[0, k], [0, k + 1], [1, k + 1], [0, k], [1, k + 1], [1, k]]) this.data.push(...at(e, q), mat, part);
  }
  // A flat oval facing forward, for the face.
  oval(x, y, z, w, h, mat, part, tilt = 0) {
    const at = (k) => { const a = k / 10 * Math.PI * 2; return [x + Math.cos(a) * w, y + Math.sin(a) * h, z + tilt * Math.cos(a) * w]; };
    for (let k = 1; k < 9; k++) this.tri(at(0), at(k), at(k + 1), mat, part);
  }
}

export function person(level) {
  const m = new Mesh(), { SHIRT, SKIN, HAIR, TROUSERS, CARD, CARD_BACK, SEAT, INK, SCARF, LIP } = MAT;
  const { BODY, ARM, CARD: C, SEAT: S, CAP, LONG } = PART;
  if (level === 0) {
    m.lathe([[0.42, 0.175, 0.125, -0.04], [0.52, 0.18, 0.135, -0.03], [0.66, 0.185, 0.13, -0.03], [0.8, 0.215, 0.125, -0.02], [0.88, 0.222, 0.118, -0.02], [0.935, 0.195, 0.1, -0.02], [0.97, 0.13, 0.08, -0.01], [0.99, 0.06, 0.055, 0]], 12, SHIRT, BODY, null, true);
    m.lathe([[0.96, 0.052, 0.052, 0], [1.05, 0.05, 0.05, 0.005]], 7, SKIN, BODY, null, true);
    // A striped scarf, with one end hanging down.
    m.lathe([[0.935, 0.1, 0.085, 0], [0.955, 0.125, 0.112, 0.004], [0.985, 0.122, 0.11, 0.006], [1.01, 0.085, 0.08, 0.004]], 12, SCARF, BODY, (i, u) => (Math.round(u * 12) & 1 ? SHIRT : SCARF), true);
    for (let k = 0; k < 5; k++) m.quad([0.03, 0.94 - k * 0.045, 0.122 - k * 0.0015], [0.095, 0.94 - k * 0.045, 0.118 - k * 0.0015], [0.095, 0.985 - k * 0.045, 0.118 - k * 0.001], [0.03, 0.985 - k * 0.045, 0.122 - k * 0.001], SCARF, BODY);
    // Head, with hair over the top and round the back.
    const head = [[1.015, 0.03, 0.035, 0.03], [1.03, 0.066, 0.075, 0.02], [1.065, 0.09, 0.103, 0.012], [1.11, 0.102, 0.117, 0.008], [1.16, 0.106, 0.121, 0.004], [1.205, 0.104, 0.12, 0]];
    m.lathe(head, 14, SKIN, BODY, null, true);
    m.lathe([[1.195, 0.107, 0.124, -0.001], [1.225, 0.111, 0.128, -0.003], [1.265, 0.099, 0.114, -0.006], [1.295, 0.07, 0.08, -0.01], [1.312, 0.03, 0.035, -0.012], [1.315, 0.001, 0.001, -0.012]], 14, HAIR, BODY, null, true);
    m.lathe(head.slice(2).map(([y, w, d, z]) => [y, w + 0.006, d + 0.007, z - 0.004]), 14, HAIR, BODY, (i, u) => (u > 0.29 - i * 0.012 && u < 0.76 + i * 0.012 ? HAIR : -1), true);
    m.lathe([[0.93, 0.13, 0.075, -0.075], [1.02, 0.128, 0.1, -0.045], [1.13, 0.122, 0.125, -0.02], [1.23, 0.114, 0.128, -0.006], [1.3, 0.07, 0.08, -0.01]], 14, HAIR, LONG, (i, u) => (u > 0.24 && u < 0.81 ? HAIR : -1), true);
    // A cap in the colour of the card, for some.
    m.lathe([[1.185, 0.112, 0.129, -0.002], [1.24, 0.116, 0.133, -0.004], [1.29, 0.098, 0.112, -0.008], [1.322, 0.055, 0.062, -0.01], [1.332, 0.001, 0.001, -0.01]], 14, SCARF, CAP, null, true);
    for (let k = 0; k < 8; k++) {
      const e = (q, out) => { const a = (q / 8 - 0.5) * 2.1; return [Math.sin(a) * (0.113 + out * 0.01), 1.192 - out * 0.012, Math.cos(a) * (0.128 + out * 0.085)]; };
      m.quad(e(k, 1), e(k + 1, 1), e(k + 1, 0), e(k, 0), SCARF, CAP);
    }
    m.taper(1.095, 0.014, 0.012, 0.128, 1.145, 0.007, 0.008, 0.124, SKIN, BODY, 0);
    // A small smile.
    for (let k = -3; k < 3; k++) {
      const e = (q, h) => [q * 0.0095, 1.062 + q * q * 0.0011 + h * (1 - Math.abs(q) / 4), 0.1165 - q * q * 0.0009];
      m.quad(e(k, 0), e(k + 1, 0), e(k + 1, 0.008), e(k, 0.008), LIP, BODY);
    }
    for (const s of [-1, 1]) {
      m.oval(0.039 * s, 1.143, 0.1205, 0.0088, 0.0125, INK, BODY, -0.35 * s);
      m.quad([0.024 * s, 1.17, 0.126], [0.056 * s, 1.168, 0.1155], [0.056 * s, 1.177, 0.1155], [0.024 * s, 1.18, 0.126], HAIR, BODY);
      m.taper(1.1, 0.008, 0.016, 0.003, 1.15, 0.012, 0.022, 0, SKIN, BODY, 0.108 * s);
      // legs
      m.tube(0.095 * s, 0.1 * s, 0.475, -0.02, 0.38, 0.082, 0.066, TROUSERS, BODY, 8);
      m.lathe([[0.05, 0.05, 0.052, 0.37], [0.3, 0.058, 0.06, 0.365], [0.47, 0.067, 0.066, 0.36], [0.525, 0.045, 0.045, 0.355], [0.54, 0.001, 0.001, 0.35]], 8, TROUSERS, BODY, null, true);
      for (let k = m.data.length - 8 * 4 * 6 * 8; k < m.data.length; k += 8) m.data[k] += 0.1 * s;
      m.taper(0, 0.052, 0.12, 0.41, 0.075, 0.042, 0.085, 0.385, INK, BODY, 0.1 * s);
      // arms point forward from the shoulder: sleeve, forearm, hand
      const x = 0.225 * s, y = SHOULDER[1] - 0.01, z = SHOULDER[2];
      m.tube(x - 0.012 * s, x + 0.012 * s, y, z - 0.06, z + 0.05, 0.05, 0.064, SHIRT, ARM);
      m.tube(x + 0.012 * s, x + 0.014 * s, y, z + 0.05, z + 0.24, 0.064, 0.053, SHIRT, ARM);
      m.tube(x + 0.014 * s, x + 0.01 * s, y, z + 0.22, z + 0.45, 0.041, 0.029, SKIN, ARM);
      m.tube(x + 0.01 * s, x, y, z + 0.45, z + 0.49, 0.029, 0.04, SKIN, ARM);
      m.tube(x, x - 0.004 * s, y, z + 0.49, z + 0.54, 0.04, 0.03, SKIN, ARM);
      m.tube(x - 0.004 * s, x - 0.004 * s, y, z + 0.54, z + 0.555, 0.03, 0.002, SKIN, ARM);
    }
  } else {
    m.taper(0.42, 0.16, 0.1, -0.03, 0.97, 0.21, 0.09, -0.02, SHIRT, BODY);
    if (level === 1) {
      m.lathe([[1.0, 0.07, 0.08, 0.01], [1.1, 0.105, 0.115, 0.005], [1.19, 0.105, 0.115, 0], [1.29, 0.05, 0.05, -0.01]], 6, SKIN, BODY, (i, u) => (i >= 2 || (i === 1 && u > 0.3 && u < 0.7) ? HAIR : SKIN));
      m.quad([-0.05, 1.29, 0.04], [0.05, 1.29, 0.04], [0.05, 1.29, -0.06], [-0.05, 1.29, -0.06], HAIR, BODY);
      for (const s of [-1, 1]) {
        m.taper(0.4, 0.075, 0.2, 0.2, 0.54, 0.07, 0.2, 0.19, TROUSERS, BODY, 0.1 * s);
        m.taper(0, 0.05, 0.06, 0.36, 0.42, 0.06, 0.06, 0.36, TROUSERS, BODY, 0.1 * s, 't');
      }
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
  if (level) {
    m.quad([-w, -h, t], [w, -h, t], [w, h, t], [-w, h, t], CARD, C);
    m.quad([w, -h, -t], [-w, -h, -t], [-w, h, -t], [w, h, -t], CARD_BACK, C);
  } else {
    // Close enough to see that the corners are round and the board has an edge.
    const pts = [], q = 0.045;
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 3; k++) {
      const a = (a0 + k / 3) * Math.PI / 2;
      pts.push([sx * (w - q) + Math.cos(a) * q, sy * (h - q) + Math.sin(a) * q]);
    }
    pts.forEach((a, k) => {
      const b = pts[(k + 1) % pts.length], e = 0.009;
      m.tri([0, 0, e], [...a, e], [...b, e], CARD, C); m.tri([0, 0, -e], [...b, -e], [...a, -e], CARD_BACK, C);
      m.quad([...a, e], [...a, -e], [...b, -e], [...b, e], CARD, C);
    });
  }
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
