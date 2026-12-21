// Murmur and clatter, both driven by how many cards are really moving.
export class Sound {
  constructor() { this.on = false; }
  toggle() {
    this.on = !this.on;
    if (this.on && !this.ctx) this.build();
    if (this.ctx) this.on ? this.ctx.resume() : this.ctx.suspend();
    return this.on;
  }
  build() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < d.length; i++) { brown = brown * 0.97 + (Math.random() * 2 - 1) * 0.12; d[i] = brown; }
    const loop = (type, freq, q, rate) => {
      const s = c.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(f).connect(g).connect(this.out); s.start(0, Math.random() * 3);
      return g;
    };
    this.out = c.createGain(); this.out.gain.value = 0.7; this.out.connect(c.destination);
    this.murmur = [loop('bandpass', 260, 0.8, 0.8), loop('bandpass', 520, 1.4, 1.1), loop('bandpass', 900, 2, 1.3)];
    this.rustle = loop('highpass', 2600, 0.4, 2.4);
    const click = this.click = c.createBuffer(1, c.sampleRate * 0.05, c.sampleRate), k = click.getChannelData(0);
    for (let i = 0; i < k.length; i++) k[i] = (Math.random() * 2 - 1) * Math.exp(-i / k.length * 9);
  }
  // flips per second across the whole crowd, share of people still seated, drum hit this frame
  update(flips, seated, hit) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime, busy = Math.min(1, Math.log10(1 + flips) / 7.3);
    this.murmur.forEach((g, i) => g.gain.setTargetAtTime((0.25 + busy * 0.5) * seated * (0.8 + 0.2 * Math.sin(t * (0.5 + i * 0.37))) * [0.9, 0.5, 0.3][i], t, 0.2));
    this.rustle.gain.setTargetAtTime(busy ** 3 * 0.35, t, 0.1);
    const n = Math.min(6, flips / 60 / 8 + (Math.random() < flips / 60 ? 1 : 0)) | 0;
    for (let i = 0; i < n; i++) this.play(this.click, 0.6 + Math.random() * 1.2, 0.05 + Math.random() * 0.09, t + Math.random() / 60, 1800);
    if (hit) this.drum(t);
  }
  play(buffer, rate, gain, when, freq) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buffer; s.playbackRate.value = rate; f.type = 'bandpass'; f.frequency.value = freq * rate; g.gain.value = gain;
    s.connect(f).connect(g).connect(this.out); s.start(when);
  }
  drum(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.4);
  }
}
