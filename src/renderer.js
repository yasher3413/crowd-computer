// Raw WebGL2. People are drawn in blocks, each block at its own level of detail.
import { person, SHOULDER, CARD_H } from './mesh.js';
import { buildArena, buildDrummer, backOf } from './arena.js';
import { rowAt, WALL } from './seating.js';
import { mulberry } from './machine.js';
import { perspective, lookAt, ortho, multiply, clamp, add, unit, cross } from './math.js';

// Early evening. The sun is low behind the west stand and lights the screen.
const SUN = [-0.72, 0.36, 0.5];
const hex = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255];
// Each section is one colour: dark shirts, and the same colour bright on the card.
const SHIRTS = {
  screen: [0x1c1552, 0x201859, 0x19124a], crew: [0x1d4fa3, 0x2359b0, 0x194590], memory: [0xa8283a, 0xb83142, 0x972235],
  registers: [0xa62a78, 0xb53486, 0x94236b], arithmetic: [0x0e7560, 0x13836c, 0x0b6854], program: [0xb95f12, 0xc76c1b, 0xa9540d], control: [0x5634ac, 0x613fb9, 0x4b2c9b],
};
const CARDS = { screen: 0xffc21a, crew: 0x7cc4ff, memory: 0xff7d62, registers: 0xff9dcd, arithmetic: 0x84e6c0, program: 0xffc07a, control: 0xc6b0ff };
const SKINS = [0xf3cdb0, 0xe8b793, 0xd39b74, 0xb97b52, 0x8f5a3a, 0x683f2a];
const HAIRS = [0x2a211d, 0x40302a, 0x6b4a30, 0x9a6b3c, 0xc99a56, 0x8a3f24, 0xb9b2a8, 0x1d1b20];

// Worked out at the corners: linear colour, and how much air is in the way.
const AIR = `
uniform vec3 uEye;
vec3 lin(vec3 c) { return c * c * (c * 0.305 + 0.682) + c * 0.0125; }
// Haze: thin over the stadium, thick and violet over the town.
vec4 airAt(vec3 world) {
  float far = distance(world, uEye);
  return vec4(mix(vec3(0.2, 0.12, 0.24), vec3(0.72, 0.36, 0.3), smoothstep(150.0, 850.0, far)),
    1.0 - exp(-max(far - 60.0, 0.0) * 0.0004 - max(length(world.xz) - 90.0, 0.0) * 0.0022));
}`;
const FILM = `
vec3 curve(vec3 c) { return clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
vec3 film(vec3 c) {
  // Bend the brightness more than the colour, or yellow turns to lemon.
  float m = max(max(c.r, c.g), max(c.b, 0.0001)); vec3 k = c / m;
  return sqrt(mix(k * curve(vec3(m)), curve(c), 0.22));
}`;
const LIGHT = `
uniform vec3 uSun; uniform mat4 uLight; uniform highp sampler2DShadow uShade;
${FILM}
float sunAt(vec3 world, vec3 n) {
  vec3 p = (uLight * vec4(world + n * 0.09, 1.0)).xyz * 0.5 + 0.5;
  if (any(greaterThan(abs(p - 0.5), vec3(0.499)))) return 1.0;
  return texture(uShade, p - vec3(0.0, 0.0, 0.0006));
}
// Warm direct sun, cool light from the sky, a little bounce off the ground.
// known is how much sun is already known to arrive, or below zero to look it up.
vec3 lit(vec3 c, vec3 n, vec3 world, vec4 air, float open, float thin, float known) {
  n = normalize(n);
  float d = dot(n, uSun), sun = mix(max(d, 0.0), abs(d) * 0.75 + 0.25, thin);
  if (known >= 0.0) sun *= known; else if (sun > 0.0) sun *= sunAt(world, d < 0.0 ? -n : n);
  vec3 sky = mix(vec3(0.3, 0.2, 0.2), vec3(0.46, 0.5, 0.86), n.y * 0.5 + 0.5) + vec3(0.12, 0.06, 0.05) * max(n.z, 0.0);
  vec3 o = c * (sky * open * 0.92 + vec3(2.5, 1.62, 0.98) * sun * mix(open, 1.0, 0.6));
  return film(mix(o, air.rgb, air.a));
}`;

const PEOPLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aKind;
layout(location=3) in vec4 iPos; layout(location=4) in vec4 iShirt; layout(location=5) in vec4 iSkin;
layout(location=6) in vec4 iHair; layout(location=7) in vec4 iCard; layout(location=8) in vec2 iNow; layout(location=9) in float iGone;
uniform mat4 uView;
out vec3 vCol; out vec3 vNor; out vec3 vWorld; out vec3 vHow; out vec4 vAir; uniform float uKnown;
${AIR}
const vec3 SHOULDER = vec3(${SHOULDER.map((x) => x.toFixed(3))});
vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void main() {
  float iUp = iNow.x;
  int mat = int(aKind.x), part = int(aKind.y);
  vec3 p = aPos, n = aNor;
  float tall = 0.94 + iShirt.a * 0.12;
  // The top half of this byte means occupied, the rest is the sun on the seat.
  bool empty = iCard.a < 0.5, gone = iGone > 0.0;
  bool hide = part == 5 ? empty || iGone > 0.99 || iHair.a > 0.3 || iSkin.a < 0.5 : part == 6 ? empty || iGone > 0.99 || iHair.a < 0.6 : part == 3 ? !gone && !empty : part == 2 ? empty : empty || iGone > 0.99;
  if (part == 1) {
    // Arms swing from the lap to straight overhead.
    float a = mix(-0.85, 1.44, iUp);
    vec3 q = p - SHOULDER;
    q.yz = turn(q.zy, a).yx; n.yz = turn(n.zy, a).yx;
    p = SHOULDER + q;
  } else if (part == 2) {
    float a = mix(-0.85, 1.44, iUp), b = mix(1.86, -0.16, iUp), lift = mix(-0.1, ${(CARD_H / 2 - 0.04).toFixed(3)}, iUp);
    vec3 hand = SHOULDER + vec3(0.0, sin(a) * 0.5, cos(a) * 0.5);
    if (gone) {
      // Nobody is holding it, so it stays propped on the seat as it was left.
      hand = mix(vec3(0.0, 0.47, 0.3), vec3(0.0, 0.46, -0.02), iUp); b = mix(1.5, -0.2, iUp); lift = mix(0.0, 0.36, iUp);
    }
    p.y += lift;
    p.yz = turn(p.yz, b); n.yz = turn(n.yz, b);
    p += hand;
  }
  if (part != 3) { p.y *= tall; }
  if (gone && (part < 2 || part > 4)) {
    // Up the steps and away.
    float t = iGone;
    p *= 1.0 - smoothstep(0.75, 1.0, t);
    p.y += t * 3.4 + abs(sin(t * 24.0)) * 0.12; p.z -= t * 3.4;
  }
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 w = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  w += iPos.xyz;
  vNor = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  vWorld = w;
  vCol = mat == 0 ? iShirt.rgb : mat == 1 ? (part == 1 && iSkin.a < 0.5 ? iShirt.rgb : iSkin.rgb) : mat == 2 ? iHair.rgb : mat == 3 ? mix(iShirt.rgb, vec3(0.12, 0.12, 0.24), 0.78)
    : mat == 4 || mat == 9 ? iCard.rgb : mat == 5 ? iShirt.rgb : mat == 6 ? vec3(0.42, 0.4, 0.5) : mat == 10 ? iSkin.rgb * vec3(0.62, 0.4, 0.4) : vec3(0.09, 0.07, 0.12);
  // Down between the seats it is dark. Cards let some light through.
  vHow.z = uKnown > 0.0 ? clamp((iCard.a - (empty ? 0.0 : 0.502)) * 2.02, 0.0, 1.0) : -1.0;
  vHow.xy = part == 2 ? vec2(mix(0.55, 1.0, iUp), 0.55) : vec2(part == 1 ? mix(0.6, 1.0, iUp) : mix(0.2, 1.0, smoothstep(0.1, 1.15, aPos.y)), 0.0);
  vCol = mix(vCol, vec3(0.17, 0.14, 0.33), iNow.y * 0.86);
  vCol = lin(vCol); vAir = airAt(w);
  gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : uView * vec4(w, 1.0);
}`;
// Beyond a few metres people are flat, so each corner can be lit instead of
// each pixel.
const FAR_VS = PEOPLE_VS.replace('void main() {', `out vec3 vLit;\n${LIGHT}\nvoid main() {`).replace(/}$/, `
  vLit = lit(vCol, dot(vNor, uEye - w) < 0.0 ? -vNor : vNor, w, vAir, vHow.x, vHow.y, vHow.z);
}`);
const FAR_FS = `#version 300 es
precision mediump float; in vec3 vLit; out vec4 o; void main() { o = vec4(vLit, 1.0); }`;
const FLAT_FS = `#version 300 es
precision highp float;
in vec3 vCol; in vec3 vNor; in vec3 vWorld; in vec3 vHow; in vec4 vAir; out vec4 o;
${LIGHT}
// Colours above one are lamps.
void main() { o = vec4(vCol.r > 1.0 ? film(vCol) : lit(vCol, gl_FrontFacing ? vNor : -vNor, vWorld, vAir, vHow.x, vHow.y, vHow.z), 1.0); }`;
const FLAT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;
uniform mat4 uView; uniform vec4 uPivot;
out vec3 vCol; out vec3 vNor; out vec3 vWorld; out vec3 vHow; out vec4 vAir;
${AIR}
void main() {
  vec3 p = aPos, n = aNor; float c = cos(uPivot.w), s = sin(uPivot.w);
  p.yz = vec2(c * p.y + s * p.z, -s * p.y + c * p.z); n.yz = vec2(c * n.y + s * n.z, -s * n.y + c * n.z);
  p += uPivot.xyz; vCol = aCol.r > 1.0 ? aCol : lin(aCol); vAir = airAt(p); vNor = n; vWorld = p; vHow = vec3(1.0, 0.0, -1.0); gl_Position = uView * vec4(p, 1.0);
}`;
// Only depth, seen from the sun.
const SHADE_FS = `#version 300 es
precision mediump float; void main() {}`;
// One dot for each seat: does the sun get there?
const SEAT_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aSeat; uniform vec3 uSun; out vec3 vWorld;
void main() {
  vWorld = aSeat + vec3(0.0, 1.4, 0.0) + uSun * 0.3; gl_PointSize = 1.0;
  gl_Position = vec4((vec2(gl_VertexID % 256, gl_VertexID / 256) + 0.5) / 128.0 - 1.0, 0.0, 1.0);
}`;
const SEAT_FS = `#version 300 es
precision highp float; in vec3 vWorld; out vec4 o;
${LIGHT}
void main() { o = vec4(sunAt(vWorld, vec3(0.0))); }`;
const SKY_VS = `#version 300 es
precision highp float; out vec2 vAt;
void main() { vAt = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(vAt, 1.0, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vAt; out vec4 o; uniform vec3 uX; uniform vec3 uY; uniform vec3 uZ; uniform vec3 uSun;
${FILM}
vec3 skyAt(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(vec3(0.98, 0.56, 0.36), vec3(0.62, 0.47, 0.62), smoothstep(0.0, 0.14, h));
  c = mix(c, vec3(0.17, 0.27, 0.58), smoothstep(0.06, 0.5, h));
  return c + vec3(1.0, 0.5, 0.18) * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.8);
}
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1131)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 d = normalize(uZ + uX * vAt.x + uY * vAt.y), c = skyAt(d);
  if (d.y > 0.0) {
    // Long thin evening cloud, lit from underneath.
    vec2 p = d.xz / (d.y + 0.12) * vec2(0.7, 2.2); float f = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { f += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
    float k = smoothstep(0.5, 0.78, f) * smoothstep(0.0, 0.1, d.y);
    c = mix(c, vec3(1.15, 0.62, 0.5) + vec3(0.7, 0.3, 0.05) * pow(max(dot(d, uSun), 0.0), 3.0), k * 0.62);
  }
  o = vec4(film(c), 1.0);
}`;
const SIGN_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec3 aNor; layout(location=3) in vec3 aInk; layout(location=4) in vec4 aBoard;
uniform mat4 uView; out vec2 vUv; out vec3 vWorld; out vec3 vNor; out vec3 vInk; out vec4 vBoard; out vec4 vAir;
${AIR}
void main() { vUv = aUv; vWorld = aPos; vNor = aNor; vInk = lin(aInk); vBoard = vec4(lin(aBoard.rgb), aBoard.a); vAir = airAt(aPos); gl_Position = uView * vec4(aPos, 1.0); }`;
const SIGN_FS = `#version 300 es
precision highp float; in vec2 vUv; in vec3 vWorld; in vec3 vNor; in vec3 vInk; in vec4 vBoard; in vec4 vAir; uniform sampler2D uTex; out vec4 o;
${LIGHT}
void main() {
  float k = texture(uTex, vUv).r, a = mix(vBoard.a, 1.0, k);
  if (a < 0.02) discard;
  o = vec4(lit(vBoard.a > 0.0 ? mix(vBoard.rgb, vInk, k) : vInk, vNor, vWorld, vAir, 1.0, 0.35, -1.0), a);
}`;
const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aA; layout(location=1) in vec3 aB; layout(location=2) in vec3 aCol;
uniform mat4 uView; uniform vec2 uSize; out vec3 vCol;
void main() {
  vec4 a = uView * vec4(aA.xyz, 1.0), b = uView * vec4(aB, 1.0);
  vec2 d = (b.xy / max(b.w, 0.05) - a.xy / max(a.w, 0.05)) * uSize;
  d = length(d) > 0.0001 ? normalize(d) : vec2(1.0, 0.0);
  a.xy += vec2(-d.y, d.x) * aA.w / uSize * a.w; a.z -= 0.02 * a.w; vCol = aCol; gl_Position = a;
}`;
const LINE_FS = `#version 300 es
precision mediump float; in vec3 vCol; out vec4 o; void main() { o = vec4(vCol, 1.0); }`;

const BLOCK = 4; // seats per side of a culling block

export class Renderer {
  constructor(canvas, plan, net, counts) {
    Object.assign(this, { canvas, plan, net, counts });
    this.lite = false;
    this.lines = null;
    this.arrange();
    this.init();
  }

  // Order the seats into blocks and give everyone a face.
  arrange() {
    const { plan, net } = this, random = mulberry(76);
    const blocks = new Map();
    plan.seats.forEach((s, i) => {
      const key = `${s.f}|${s.r / BLOCK | 0}|${Math.floor(s.c / BLOCK)}`;
      if (!blocks.has(key)) blocks.set(key, []);
      blocks.get(key).push(i);
    });
    const n = plan.seats.length;
    this.order = new Int32Array(n);      // drawing slot -> seat
    this.slotOf = new Int32Array(n);     // seat -> drawing slot
    this.gateOf = new Int32Array(n);     // drawing slot -> gate, or -1
    this.fixed = new ArrayBuffer(n * 32);
    const f = new Float32Array(this.fixed), u = new Uint8Array(this.fixed);
    this.blocks = [];
    const pick = (a) => a[random() * a.length | 0];
    let k = 0;
    for (const list of blocks.values()) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], first = k;
      for (const i of list) {
        const s = plan.seats[i], face = plan.facets[s.f];
        this.order[k] = i; this.slotOf[i] = k; this.gateOf[k] = s.gate;
        [s.x, s.y, s.z].forEach((p, a) => { lo[a] = Math.min(lo[a], p); hi[a] = Math.max(hi[a], p); });
        f.set([s.x, s.y, s.z, Math.atan2(-face.nx, -face.nz)], k * 8);
        const sec = s.section, screen = sec === 'screen';
        u.set([...hex(pick(SHIRTS[sec])), random() * 255], k * 32 + 16);
        u.set([...hex(pick(SKINS)), screen ? 0 : 255], k * 32 + 20);
        // The screen crowd wears dark hair and long sleeves so that dark pixels read as dark.
        u.set([...hex(screen ? 0x140e3c : pick(HAIRS)), random() * 255], k * 32 + 24);
        u.set([...hex(CARDS[sec]), s.gate >= 0 ? 255 : 0], k * 32 + 28);
        k++;
      }
      const c = lo.map((p, a) => (p + hi[a]) / 2);
      this.blocks.push({ first, count: k - first, c: [c[0], c[1] + 0.8, c[2]], r: Math.hypot(...hi.map((p, a) => p - lo[a])) / 2 + 1.6 });
    }
    this.now = new Uint8Array(n * 2);     // card height, how faded
    this.gone = new Uint8Array(n);
  }

  init() {
    const gl = this.gl = this.canvas.getContext('webgl2', { antialias: !location.search.includes('noaa'), alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This page needs WebGL 2.');
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      return { p, u: new Proxy({}, { get: (c, k) => (c[k] ??= gl.getUniformLocation(p, k)) }) };
    };
    const buffer = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
    const solid = (data) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(data);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
      return { vao, n: data.length / 9 };
    };
    this.pPeople = program(PEOPLE_VS, FLAT_FS); this.pFar = program(FAR_VS, FAR_FS); this.pFlat = program(FLAT_VS, FLAT_FS);
    this.pSign = program(SIGN_VS, SIGN_FS); this.pSky = program(SKY_VS, SKY_FS);
    this.pShadePeople = program(PEOPLE_VS, SHADE_FS); this.pShadeFlat = program(FLAT_VS, SHADE_FS);
    this.pSeat = program(SEAT_VS, SEAT_FS);
    this.none = gl.createVertexArray(); this.pLine = program(LINE_VS, LINE_FS);
    this.arena = solid(buildArena(this.plan));
    const d = buildDrummer(); this.drummer = solid(d.body); this.stick = solid(d.stick);

    this.bFixed = buffer(new Uint8Array(this.fixed));
    this.bUp = buffer(this.now, gl.DYNAMIC_DRAW);
    this.bGone = buffer(this.gone, gl.DYNAMIC_DRAW);
    this.goneDirty = true;
    this.levels = [0, 1, 2].map((level) => {
      const mesh = person(level), vao = gl.createVertexArray();
      gl.bindVertexArray(vao); buffer(mesh);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, size, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, off); });
      for (let i = 3; i < 10; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
      return { vao, n: mesh.length / 8 };
    });
    this.initSigns(buffer);
    this.lineVao = gl.createVertexArray(); gl.bindVertexArray(this.lineVao);
    this.bLine = buffer(new Float32Array(0), gl.DYNAMIC_DRAW);
    [[0, 4, 0], [1, 3, 16], [2, 3, 28]].forEach(([i, size, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, off); });
    this.lineCount = 0;
    if (this.lines) this.setLines(this.lines);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    this.castShadows();
  }

  // Lettering is painted once on a 2D canvas, then stood on the roof, hung on
  // the front walls and marked out on the grass.
  initSigns(buffer) {
    const { gl, plan, counts } = this;
    const say = (n) => n.toLocaleString('en-GB'), rgb = (h) => hex(h).map((v) => v / 255);
    const rim = (label, f, size, section, ink = CARDS[section]) => ({ label, f, size, u: 0, where: 'rim', ink: rgb(ink) });
    const wall = (label, f, u, section) => ({ label, f, size: 1.45, u, where: 'wall', ink: rgb(CARDS[section]), board: rgb(SHIRTS[section][0]) });
    const grass = (label, z, deep) => ({ label, z, deep, where: 'grass', ink: rgb(0xfff6ea) });
    const signs = [
      grass('THE CROWD IS', -13.6, 10.5), grass('THE COMPUTER', 13.4, 10.5),
      rim(`SCREEN ${say(counts.screen)}`, 0, 4.4, 'screen', 0xfff6ea),
      rim(`SCREEN CREW ${say(counts.crew)}`, 1, 3.4, 'crew'), rim(`SCREEN CREW ${say(counts.crew)}`, 7, 3.4, 'crew'),
      rim(`MEMORY ${say(counts.memory)}`, 2, 4, 'memory'), rim(`MEMORY ${say(counts.memory)}`, 6, 4, 'memory'),
      wall(`PROGRAM ${counts.program}`, 7, 0, 'program'), wall(`ARITHMETIC ${counts.arithmetic}`, 1, -8.6, 'arithmetic'), wall(`REGISTERS ${counts.registers}`, 1, 0.2, 'registers'), wall(`CONTROL ${counts.control}`, 1, 8.8, 'control'),
      wall('MEMORY', 2, 0, 'memory'), wall('MEMORY', 6, 0, 'memory'), wall('SCREEN', 0, 0, 'screen'),
    ];
    const SIZE = 2048, cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = cv.height = SIZE;
    g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    let x = 0, y = 0, row = 0;
    const verts = [];
    for (const s of signs) {
      const big = s.where === 'grass', H = big ? 300 : 112, pad = big ? 8 : 26;
      g.font = `800 ${H}px Anybody, sans-serif`; g.fontStretch = big ? 'expanded' : s.where === 'rim' ? 'semi-expanded' : 'condensed';
      const m = g.measureText(s.label), cap = m.actualBoundingBoxAscent, k = big ? (SIZE - pad * 2) / m.width : 1;
      const w = Math.ceil(m.width * k + pad * 2), h = Math.ceil(big ? cap + 16 : cap + 44);
      if (x + w > SIZE) { x = 0; y += row + 4; row = 0; }
      row = Math.max(row, h);
      g.save(); g.translate(x + pad, y + (h + cap) / 2); g.scale(k, 1); g.fillText(s.label, 0, 0); g.restore();
      const e = 0.5, u0 = (x + e) / SIZE, u1 = (x + w - e) / SIZE, v0 = (y + e) / SIZE, v1 = (y + h - e) / SIZE;
      const face = (q, n) => {
        const c = [[...q(-1, 0), u0, v1], [...q(1, 0), u1, v1], [...q(1, 1), u1, v0], [...q(-1, 1), u0, v0]];
        for (const i of [0, 1, 2, 0, 2, 3]) verts.push(...c[i], ...n, ...s.ink, ...(s.board ? [...s.board, 1] : [0, 0, 0, 0]));
      };
      if (big) face((a, b) => [a * 29.5, 0.07, s.z + (0.5 - b) * s.deep], [0, 1, 0]);
      else {
        const f = plan.facets[s.f], hw = s.size * w / h / 2, top = backOf(f), roof = s.where === 'rim';
        const back = roof ? top.back + 0.2 : -0.06, y0 = roof ? top.y + 1.1 : (WALL + 0.5 - s.size) / 2;
        const p = (a, b, out = 0) => [f.cx + f.tx * (s.u + a * hw) + f.nx * (back + out), y0 + b * s.size, f.cz + f.tz * (s.u + a * hw) + f.nz * (back + out)];
        face(p, [-f.nx, 0, -f.nz]);
        if (roof) face((a, b) => p(-a, b, 0.25), [f.nx, 0, f.nz]);
      }
      x += w + 4;
    }
    this.signVao = gl.createVertexArray(); gl.bindVertexArray(this.signVao); buffer(new Float32Array(verts));
    [[0, 3, 0], [1, 2, 12], [2, 3, 20], [3, 3, 32], [4, 4, 44]].forEach(([i, size, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 60, off); });
    this.signCount = verts.length / 15;
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  // The sun does not move and nor do the seats, so the shadows are drawn once.
  castShadows() {
    const { gl } = this, size = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.sun = unit(SUN);
    this.light = multiply(ortho(176, 150, 1, 280), lookAt([0, 6, 0].map((c, i) => c + this.sun[i] * 130), [0, 6, 0]));
    this.shade = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shade);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shade, 0);
    gl.viewport(0, 0, size, size); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.pShadeFlat.p); gl.uniformMatrix4fv(this.pShadeFlat.u.uView, false, this.light);
    gl.uniform4f(this.pShadeFlat.u.uPivot, 0, 0, 0, 0);
    for (const m of [this.arena, this.drummer]) { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
    gl.useProgram(this.pShadePeople.p); gl.uniformMatrix4fv(this.pShadePeople.u.uView, false, this.light);
    this.people(2, 0, this.order.length);
    gl.deleteFramebuffer(frame);
    // Beyond a few metres nobody can tell the shadow on a person from the shadow on their
    // seat, so that is worked out here once and kept with the seat.
    const n = this.order.length, dots = gl.createFramebuffer(), image = gl.createRenderbuffer(), S = this.pSeat;
    if (n > 65536) throw new Error('Too many seats to light.');
    gl.bindRenderbuffer(gl.RENDERBUFFER, image); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 256, 256);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dots); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, image);
    gl.viewport(0, 0, 256, 256);
    gl.useProgram(S.p); gl.uniformMatrix4fv(S.u.uLight, false, this.light); gl.uniform3fv(S.u.uSun, this.sun); gl.uniform1i(S.u.uShade, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shade); gl.activeTexture(gl.TEXTURE0);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.bFixed);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.drawArrays(gl.POINTS, 0, n);
    const lit = new Uint8Array(256 * 256 * 4), u = new Uint8Array(this.fixed);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, lit);
    for (let k = 0; k < n; k++) u[k * 32 + 31] = (this.gateOf[k] >= 0 ? 128 : 0) + (lit[k * 4] >> 1);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, u);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(dots); gl.deleteRenderbuffer(image); gl.deleteVertexArray(vao);
  }

  people(level, first, count) {
    const { gl } = this, L = this.levels[level];
    gl.bindVertexArray(L.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bFixed);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32);
    for (let k = 0; k < 4; k++) gl.vertexAttribPointer(4 + k, 4, gl.UNSIGNED_BYTE, true, 32, first * 32 + 16 + k * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bUp); gl.vertexAttribPointer(8, 2, gl.UNSIGNED_BYTE, true, 2, first * 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bGone); gl.vertexAttribPointer(9, 1, gl.UNSIGNED_BYTE, true, 1, first);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, L.n, count);
  }

  // lines: [{ from, to, colour, width }], drawn as arcs.
  setLines(lines) {
    this.lines = lines;
    const { gl } = this, out = [];
    for (const { from, to, colour, width } of lines) {
      const d = Math.hypot(...add(to, from, -1)), rise = 0.35 + d * 0.22, n = d < 3 ? 10 : 22;
      const at = (t) => { const p = [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t); p[1] += Math.sin(t * Math.PI) * rise; return p; };
      for (let i = 0; i < n; i++) {
        const a = at(i / n), b = at((i + 1) / n);
        const v = (p, q, w) => out.push(...p, w, ...q, ...colour);
        // The far end points backwards, so its side is flipped.
        v(a, b, width); v(a, b, -width); v(b, a, width);
        v(a, b, width); v(b, a, width); v(b, a, -width);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bLine);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    this.lineCount = out.length / 10;
  }

  draw(cam, drum) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    const w = canvas.width, h = canvas.height;
    const near = clamp(cam.dist * 0.05, 0.1, 2);
    const view = multiply(perspective(cam.fov, w / h, near, 1500), lookAt(cam.eye, cam.at));
    this.view = view;
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const use = (p) => {
      gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uView, false, view); gl.uniform3fv(p.u.uSun, this.sun); gl.uniform3fv(p.u.uEye, cam.eye);
      gl.uniformMatrix4fv(p.u.uLight, false, this.light); gl.uniform1i(p.u.uShade, 1);
    };
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shade); gl.activeTexture(gl.TEXTURE0);

    // People
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bUp); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.now);
    if (this.goneDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, this.bGone); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gone); this.goneDirty = false; }
    // Six planes from the view matrix.
    const planes = [];
    for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {
      const q = [0, 1, 2, 3].map((c) => view[c * 4 + 3] + s * view[c * 4 + r]), m = Math.hypot(q[0], q[1], q[2]);
      planes.push(q.map((x) => x / m));
    }
    const detail = (h / 900) / (cam.fov / 0.6) * (this.lite ? 0.55 : 1);
    const near0 = 9 * detail, near1 = 62 * detail;
    this.triangles = 0;
    const draws = [[], [], []];
    for (const b of this.blocks) {
      if (planes.some((q) => q[0] * b.c[0] + q[1] * b.c[1] + q[2] * b.c[2] + q[3] < -b.r)) continue;
      const d = Math.hypot(...add(b.c, cam.eye, -1)) - b.r;
      b.d = d;
      draws[d < near0 ? 0 : d < near1 ? 1 : 2].push(b);
    }
    draws.forEach((list, level) => {
      const L = this.levels[level];
      const P = level ? this.pFar : this.pPeople;
      use(P); gl.uniform1f(P.u.uKnown, level ? 1 : 0);
      // Close up, the nearest go first so that nobody hidden is painted. Far
      // away, blocks that are next to each other in memory go together.
      if (level < 2) list.sort((p, q) => p.d - q.d);
      for (let i = 0; i < list.length;) {
        const first = list[i].first; let count = 0;
        while (i < list.length && list[i].first === first + count) count += list[i++].count;
        this.people(level, first, count);
        this.triangles += L.n / 3 * count;
      }
    });

    // Stadium and drummer
    const F = this.pFlat;
    use(F);
    const piece = (m, x, y, z, a) => { gl.uniform4f(F.u.uPivot, x, y, z, a); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); this.triangles += m.n / 3; };
    piece(this.drummer, 0, 0, 0, 0);
    piece(this.stick, 0.75, 2.45, -1.1, 0.75 - 1.12 * drum);
    piece(this.stick, -0.75, 2.45, -1.1, 0.75 - 1.12 * drum);
    piece(this.arena, 0, 0, 0, 0);
    // Sky, wherever nothing else was drawn
    const S = this.pSky, tan = Math.tan(cam.fov / 2), z = unit(add(cam.at, cam.eye, -1)), x = unit(cross(z, [0, 1, 0])), y = cross(x, z);
    use(S);
    gl.uniform3fv(S.u.uX, x.map((v) => v * tan * w / h)); gl.uniform3fv(S.u.uY, y.map((v) => v * tan)); gl.uniform3fv(S.u.uZ, z);
    gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    use(this.pSign);
    gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindVertexArray(this.signVao); gl.drawArrays(gl.TRIANGLES, 0, this.signCount);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    if (this.lineCount) {
      gl.disable(gl.DEPTH_TEST);
      use(this.pLine);
      gl.uniform2f(this.pLine.u.uSize, w, h);
      gl.bindVertexArray(this.lineVao); gl.drawArrays(gl.TRIANGLES, 0, this.lineCount);
      gl.enable(gl.DEPTH_TEST);
    }
  }
}
