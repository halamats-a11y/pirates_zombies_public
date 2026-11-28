// Звук без файлов: мотор, эффекты и простая музыка на WebAudio.
import { Save } from './data.js';

export const Sound = {
  ctx: null,
  get on() { return !!Save.get('snd'); },
  get musOn() { return !!Save.get('mus'); },
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = new (window.AudioContext || window.webkitAudioContext)(); this.ctx = C;
      this.master = C.createGain(); this.master.gain.value = this.on ? 0.5 : 0; this.master.connect(C.destination);
      this.musG = C.createGain(); this.musG.gain.value = this.musOn ? 0.22 : 0; this.musG.connect(C.destination);
      const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(this.master);
      this.eg = C.createGain(); this.eg.gain.value = 0; this.eg.connect(lp);
      this.o1 = C.createOscillator(); this.o1.type = 'sawtooth'; this.o1.connect(this.eg); this.o1.start();
      this.o2 = C.createOscillator(); this.o2.type = 'square'; const g2 = C.createGain(); g2.gain.value = 0.35; this.o2.connect(g2); g2.connect(this.eg); this.o2.start();
      const buf = C.createBuffer(1, C.sampleRate, C.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.noise = C.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
      const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
      this.sg = C.createGain(); this.sg.gain.value = 0; this.noise.connect(bp); bp.connect(this.sg); this.sg.connect(this.master); this.noise.start();
      if (this.wantMusic) this.music(this.wantMusic);
    } catch (e) { this.ctx = null; }
  },
  engine(speed01, thr, skid) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, gear = (speed01 * 4.2) % 1, f = 55 + speed01 * 120 + gear * 55 + thr * 12;
    this.o1.frequency.setTargetAtTime(f, t, 0.05); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.eg.gain.setTargetAtTime(0.12 + thr * 0.1 + speed01 * 0.06, t, 0.08);
    this.sg.gain.setTargetAtTime(skid * 0.18, t, 0.05);
  },
  silence() { if (this.ctx) { const t = this.ctx.currentTime; this.eg.gain.setTargetAtTime(0, t, 0.1); this.sg.gain.setTargetAtTime(0, t, 0.05); } },
  blip(freq, dur = 0.12, type = 'square', vol = 0.25, when = 0) {
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime + when, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur);
  },
  click() { this.blip(1200, 0.05, 'square', 0.08); },
  thud() { this.blip(70, 0.18, 'sine', 0.5); },
  boost() { // вжух при включении нитро
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime, s = C.createBufferSource(); s.buffer = this.noiseBuf;
    const f = C.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.35);
    const g = C.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 0.4);
  },
  fanfare(win) {
    const n = win ? [523, 659, 784, 1047] : [440, 523, 659];
    n.forEach((f, i) => this.blip(f, i === n.length - 1 ? 0.5 : 0.16, 'square', 0.2, i * 0.13));
  },
  applyToggles() {
    if (!this.ctx) return;
    this.master.gain.value = this.on ? 0.5 : 0;
    this.musG.gain.value = this.musOn ? (this.mode === 'race' ? 0.13 : 0.22) : 0;
  },

  // ---- музыка: 4 аккорда, бас, арпеджио, бочка и хэт ----
  wantMusic: null, mode: null, timer: null, step: 0, nextT: 0,
  music(mode) {  // 'menu' | 'race' | null
    this.wantMusic = mode;
    if (!this.ctx) return;
    this.mode = mode; this.applyToggles();
    if (!mode) { clearInterval(this.timer); this.timer = null; return; }
    if (this.timer) return;
    this.step = 0; this.nextT = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.sched(), 40);
  },
  sched() {
    const C = this.ctx, bpm = this.mode === 'race' ? 138 : 112, sp = 60 / bpm / 4;
    // Am F C G
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const hz = n => 440 * Math.pow(2, (n - 69) / 12);
    while (this.nextT < C.currentTime + 0.15) {
      const s = this.step % 64, bar = Math.floor(s / 16), b = s % 16, ch = prog[bar], t = this.nextT;
      if (this.musOn) {
        const note = (f, d, type, v) => { const o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(this.musG); o.start(t); o.stop(t + d + 0.02); };
        if (b % 4 === 0) { // бочка
          const o = C.createOscillator(), g = C.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
          g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(this.musG); o.start(t); o.stop(t + 0.2);
        }
        if (b % 2 === 0) note(hz(ch[0] - 24 + (b % 8 === 6 ? 12 : 0)), sp * 1.8, 'triangle', 0.55);   // бас
        if (b % 4 === 2) { // хэт
          const s2 = C.createBufferSource(); s2.buffer = this.noiseBuf; const f = C.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
          const g = C.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s2.connect(f); f.connect(g); g.connect(this.musG); s2.start(t, Math.random()); s2.stop(t + 0.06);
        }
        const arp = [0, 1, 2, 1, 0, 2, 1, 2];
        if (this.mode === 'race' || b % 2 === 0) note(hz(ch[arp[b % 8]] + 12), sp * 0.9, 'square', 0.07);
      }
      this.nextT += sp; this.step++;
    }
  }
};
