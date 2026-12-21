// Raw WebGL2. People are drawn in blocks, each block at its own level of detail.
import { person, SHOULDER, CARD_H } from './mesh.js';
import { buildArena, buildDrummer, backOf, COLOUR } from './arena.js';
import { rowAt, WALL } from './seating.js';
import { mulberry } from './machine.js';
import { perspective, lookAt, multiply, clamp, add } from './math.js';

const SUN = [-0.36, 0.72, 0.6];
const hex = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255];
const SHIRTS = {
  screen: [0x14284b, 0x162c52, 0x122544], crew: [0x8fb9d9, 0x9cc4e0, 0x83aed0], memory: [0xf3cf8a, 0xf6daa2, 0xeec274],
  registers: [0xf0a891, 0xeb9a82, 0xf4b8a4], arithmetic: [0xb7d59a, 0xa8ca89, 0xc6dfac], program: [0xe3b6cb, 0xdaa6be, 0xebc6d7], control: [0xc7b8de, 0xb9a8d4, 0xd4c8e7],
};
const CARDS = { screen: 0xf0431f, crew: 0xf7fbff, memory: 0xfffaea, registers: 0xfff3ec, arithmetic: 0xf6fbea, program: 0xfff2f7, control: 0xf8f3ff };
const SKINS = [0xf3cdb0, 0xe8b793, 0xd39b74, 0xb97b52, 0x8f5a3a, 0x683f2a];
const HAIRS = [0x2a211d, 0x40302a, 0x6b4a30, 0x9a6b3c, 0xc99a56, 0x8a3f24, 0xb9b2a8, 0x1d1b20];

const LIGHT = `
uniform vec3 uSun; uniform vec3 uSky; uniform vec3 uEye;
vec3 poster(vec3 c, vec3 n, vec3 world) {
  float d = dot(normalize(n), uSun);
  // Three flat tones, like three passes through the press.
  c *= d > 0.42 ? vec3(1.0) : d > 0.02 ? vec3(0.93, 0.94, 0.96) : vec3(0.83, 0.85, 0.91);
  float far = clamp((distance(world, uEye) - 60.0) / 900.0, 0.0, 0.75);
  return mix(c, uSky, far);
}`;

const PEOPLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aKind;
layout(location=3) in vec4 iPos; layout(location=4) in vec4 iShirt; layout(location=5) in vec4 iSkin;
layout(location=6) in vec4 iHair; layout(location=7) in vec4 iCard; layout(location=8) in vec2 iNow; layout(location=9) in float iGone;
uniform mat4 uView; uniform vec3 uSunFlat;
out vec3 vCol; out vec3 vNor; out vec3 vWorld;
${LIGHT}
const vec3 SHOULDER = vec3(${SHOULDER.map((x) => x.toFixed(3))});
vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void main() {
  float iUp = iNow.x;
  int mat = int(aKind.x), part = int(aKind.y);
  vec3 p = aPos, n = aNor;
  float tall = 0.94 + iShirt.a * 0.12;
  bool empty = iCard.a < 0.5, gone = iGone > 0.0;
  bool hide = part == 3 ? !gone && !empty : part == 2 ? empty : empty || iGone > 0.99;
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
  if (part != 3 && part != 4) { p.y *= tall; }
  if (gone && part < 2) {
    // Up the steps and away.
    float t = iGone;
    p *= 1.0 - smoothstep(0.75, 1.0, t);
    p.y += t * 3.4 + abs(sin(t * 24.0)) * 0.12; p.z -= t * 3.4;
  }
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 w = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  if (part == 4) w = vec3(c * p.x, p.y, -s * p.x) + uSunFlat * p.z * 0.62;
  w += iPos.xyz;
  vNor = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  if (part == 4) vNor = vec3(0.0, 1.0, 0.0);
  vWorld = w;
  vCol = mat == 0 ? iShirt.rgb : mat == 1 ? (part == 1 && iSkin.a < 0.5 ? iShirt.rgb : iSkin.rgb) : mat == 2 ? iHair.rgb : mat == 3 ? mix(iShirt.rgb, vec3(0.16, 0.2, 0.33), 0.72)
    : mat == 4 ? iCard.rgb : mat == 5 ? iShirt.rgb * 0.94 : mat == 6 ? vec3(0.62, 0.68, 0.7) : mat == 7 ? vec3(0.6, 0.6, 0.62) : vec3(0.11, 0.1, 0.13);
  vCol = mix(vCol, vec3(0.86, 0.88, 0.86), iNow.y * 0.72);
  gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : uView * vec4(w, 1.0);
}`;
const FLAT_FS = `#version 300 es
precision highp float;
in vec3 vCol; in vec3 vNor; in vec3 vWorld; out vec4 o;
${LIGHT}
void main() { o = vec4(poster(vCol, gl_FrontFacing ? vNor : -vNor, vWorld), 1.0); }`;
const FLAT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;
uniform mat4 uView; uniform vec4 uPivot;
out vec3 vCol; out vec3 vNor; out vec3 vWorld;
void main() {
  vec3 p = aPos, n = aNor; float c = cos(uPivot.w), s = sin(uPivot.w);
  p.yz = vec2(c * p.y + s * p.z, -s * p.y + c * p.z); n.yz = vec2(c * n.y + s * n.z, -s * n.y + c * n.z);
  p += uPivot.xyz; vCol = aCol; vNor = n; vWorld = p; gl_Position = uView * vec4(p, 1.0);
}`;
const SIGN_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; uniform mat4 uView; out vec2 vUv;
void main() { vUv = aUv; gl_Position = uView * vec4(aPos, 1.0); }`;
const SIGN_FS = `#version 300 es
precision mediump float; in vec2 vUv; uniform sampler2D uTex; out vec4 o; void main() { o = texture(uTex, vUv); }`;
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

const BLOCK = 8; // seats per side of a culling block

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
        // The screen crowd wears navy caps and long sleeves so that dark pixels read as dark.
        u.set([...hex(screen ? 0x10213f : pick(HAIRS)), 255], k * 32 + 24);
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
    this.pPeople = program(PEOPLE_VS, FLAT_FS); this.pFlat = program(FLAT_VS, FLAT_FS);
    this.pSign = program(SIGN_VS, SIGN_FS); this.pLine = program(LINE_VS, LINE_FS);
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
  }

  // Lettering is painted once on a 2D canvas and hung on the stands.
  initSigns(buffer) {
    const { gl, plan, counts } = this;
    const say = (n) => n.toLocaleString('en-GB');
    const rim = (label, f, size, u = 0) => ({ label, f, size, u, where: 'rim' });
    const wall = (label, f, u, size = 1.3) => ({ label, f, size, u, where: 'wall' });
    const signs = [
      rim(`SCREEN  ${say(counts.screen)}`, 0, 3.6),
      rim(`SCREEN CREW  ${say(counts.crew)}`, 1, 2.6), rim(`SCREEN CREW  ${say(counts.crew)}`, 7, 2.6),
      rim(`MEMORY  ${say(counts.memory)}`, 2, 3), rim(`MEMORY  ${say(counts.memory)}`, 6, 3),
      wall(`PROGRAM  ${counts.program}`, 1, 0), wall(`ARITHMETIC  ${counts.arithmetic}`, 7, -8.6), wall(`REGISTERS  ${counts.registers}`, 7, 0), wall(`CONTROL  ${counts.control}`, 7, 8.8),
      wall('MEMORY', 2, 0), wall('MEMORY', 6, 0), wall('SCREEN', 0, 0),
    ];
    const H = 64, cv = document.createElement('canvas'), g = cv.getContext('2d');
    const font = `700 ${H * 0.66}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    g.font = font;
    const pad = 26;
    signs.forEach((s) => { s.w = Math.ceil(g.measureText(s.label).width + pad * 2); });
    cv.width = 1024; cv.height = 1024;
    g.fillStyle = '#f6f0dd'; g.fillRect(0, 0, 1024, 1024);
    g.font = font; g.textBaseline = 'middle';
    let x = 0, y = 0;
    const verts = [];
    for (const s of signs) {
      if (x + s.w > 1024) { x = 0; y += H; }
      g.fillStyle = s.where === 'rim' ? '#14284b' : '#f6f0dd'; g.fillRect(x, y, s.w, H);
      g.fillStyle = s.where === 'rim' ? '#f6f0dd' : '#14284b'; g.fillText(s.label, x + pad, y + H / 2 + 3);
      const f = plan.facets[s.f], hw = s.size * s.w / H / 2;
      const top = backOf(f), back = s.where === 'rim' ? top.back + 0.2 : -0.06, y0 = s.where === 'rim' ? top.y + 0.5 : (WALL + 0.5 - s.size) / 2;
      const p = (u, h) => [f.cx + f.tx * (s.u + u) + f.nx * back, y0 + h, f.cz + f.tz * (s.u + u) + f.nz * back];
      const e = 0.5, u0 = (x + e) / 1024, u1 = (x + s.w - e) / 1024, v0 = (y + e) / 1024, v1 = (y + H - e) / 1024;
      const face = (q, r) => { const c = [[...q(-hw, 0), u0, v1], [...q(hw, 0), u1, v1], [...q(hw, s.size), u1, v0], [...q(-hw, s.size), u0, v0]]; verts.push(...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]); };
      face(p);
      if (s.where === 'rim') face((u, h) => { const q = p(-u, h); return [q[0] + f.nx * 0.25, q[1], q[2] + f.nz * 0.25]; });
      x += s.w;
    }
    this.signVao = gl.createVertexArray(); gl.bindVertexArray(this.signVao); buffer(new Float32Array(verts));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    this.signCount = verts.length / 5;
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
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
    gl.clearColor(...COLOUR.sky, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const l = Math.hypot(...SUN), sun = SUN.map((x) => x / l), flat = Math.hypot(SUN[0], SUN[2]);
    const use = (p) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uView, false, view); gl.uniform3fv(p.u.uSun, sun); gl.uniform3fv(p.u.uSky, COLOUR.sky); gl.uniform3fv(p.u.uEye, cam.eye); };

    // People
    const P = this.pPeople;
    use(P);
    gl.uniform3f(P.u.uSunFlat, -SUN[0] / flat, 0, -SUN[2] / flat);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bUp); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.now);
    if (this.goneDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, this.bGone); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gone); this.goneDirty = false; }
    // Six planes from the view matrix.
    const planes = [];
    for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {
      const q = [0, 1, 2, 3].map((c) => view[c * 4 + 3] + s * view[c * 4 + r]), m = Math.hypot(q[0], q[1], q[2]);
      planes.push(q.map((x) => x / m));
    }
    const detail = (h / 900) / (cam.fov / 0.6) * (this.lite ? 0.55 : 1);
    const near0 = 15 * detail, near1 = 62 * detail;
    let bound = -1; this.triangles = 0;
    const draws = [[], [], []];
    for (const b of this.blocks) {
      if (planes.some((q) => q[0] * b.c[0] + q[1] * b.c[1] + q[2] * b.c[2] + q[3] < -b.r)) continue;
      const d = Math.hypot(...add(b.c, cam.eye, -1)) - b.r;
      draws[d < near0 ? 0 : d < near1 ? 1 : 2].push(b);
    }
    draws.forEach((list, level) => {
      const L = this.levels[level];
      // Neighbouring blocks that are next to each other in memory go together.
      for (let i = 0; i < list.length;) {
        const first = list[i].first; let count = 0;
        while (i < list.length && list[i].first === first + count) count += list[i++].count;
        if (bound !== level) { gl.bindVertexArray(L.vao); bound = level; }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bFixed);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32);
        for (let k = 0; k < 4; k++) gl.vertexAttribPointer(4 + k, 4, gl.UNSIGNED_BYTE, true, 32, first * 32 + 16 + k * 4);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bUp); gl.vertexAttribPointer(8, 2, gl.UNSIGNED_BYTE, true, 2, first * 2);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bGone); gl.vertexAttribPointer(9, 1, gl.UNSIGNED_BYTE, true, 1, first);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, L.n, count);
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
    use(this.pSign);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindVertexArray(this.signVao); gl.drawArrays(gl.TRIANGLES, 0, this.signCount);
    if (this.lineCount) {
      gl.disable(gl.DEPTH_TEST);
      use(this.pLine);
      gl.uniform2f(this.pLine.u.uSize, w, h);
      gl.bindVertexArray(this.lineVao); gl.drawArrays(gl.TRIANGLES, 0, this.lineCount);
      gl.enable(gl.DEPTH_TEST);
    }
  }
}
