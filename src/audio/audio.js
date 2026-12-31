// Everything you hear is synthesised with Web Audio: no sample files.
// Impacts are voiced per material and scaled by how hard things actually hit.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const SCALES = {
  tower: { root: 196.0, steps: [0, 2, 4, 7, 9], tempo: 96 },
  castle: { root: 174.6, steps: [0, 2, 4, 5, 7, 9], tempo: 104 },
  pirate: { root: 146.8, steps: [0, 2, 3, 7, 9], tempo: 112 },
  candy: { root: 220.0, steps: [0, 2, 4, 7, 9], tempo: 124 },
  temple: { root: 164.8, steps: [0, 1, 5, 7, 8], tempo: 84 },
  cosmic: { root: 185.0, steps: [0, 2, 5, 7, 10], tempo: 90 },
  menu: { root: 196.0, steps: [0, 2, 4, 7, 9], tempo: 100 },
};

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.sfxVolume = 0.8;
    this.musicVolume = 0.45;
    this.voices = 0;
    this.lastHit = {};
    this.musicTimer = null;
    this.theme = 'menu';
    this.combo = 0;
    try {
      const s = JSON.parse(localStorage.getItem('brickroll.audio') ?? '{}');
      if (typeof s.sfx === 'number') this.sfxVolume = s.sfx;
      if (typeof s.music === 'number') this.musicVolume = s.music;
    } catch { /* storage unavailable */ }
  }

  // Browsers only allow audio after a user gesture, so this is called from one.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch { return; }
    const c = this.ctx;
    this.master = c.createDynamicsCompressor();
    this.master.threshold.value = -14;
    this.master.ratio.value = 5;
    this.master.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.sfxVolume;
    this.sfx.connect(this.master);
    this.music = c.createGain();
    this.music.gain.value = this.musicVolume * 0.5;
    this.music.connect(this.master);
    // Shared reverb-ish tail from a short feedback delay.
    this.echo = c.createDelay(0.5);
    this.echo.delayTime.value = 0.19;
    const fb = c.createGain();
    fb.gain.value = 0.28;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    this.echo.connect(lp).connect(fb).connect(this.echo);
    lp.connect(this.master);
    this.echoSend = c.createGain();
    this.echoSend.gain.value = 0.25;
    this.echoSend.connect(this.echo);
    this.music.connect(this.echoSend);

    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._startRoll();
    this._startMusic();
  }

  setVolumes(sfx, music) {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    if (this.ctx) {
      this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
      this.music.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.05);
    }
    try {
      localStorage.setItem('brickroll.audio', JSON.stringify({ sfx, music }));
    } catch { /* storage unavailable */ }
  }

  setTheme(name) {
    this.theme = SCALES[name] ? name : 'menu';
  }

  // --- primitives ---------------------------------------------------------

  _tone(freq, dur, vol, type = 'sine', when = 0, slideTo = null, dest = null) {
    const c = this.ctx;
    if (!c || vol <= 0.001) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(dest ?? this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _noise(dur, vol, type, freq, q = 1, when = 0, slideTo = null) {
    const c = this.ctx;
    if (!c || vol <= 0.001) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  // --- impacts ------------------------------------------------------------

  // kind: material sound family. strength 0..1. size ~ object radius.
  impact(kind, strength, size = 0.4) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Keep a pile-up from turning into a wall of noise.
    const gap = kind === 'coin' ? 0.035 : 0.045;
    if (now - (this.lastHit[kind] ?? 0) < gap) return;
    this.lastHit[kind] = now;
    const v = clamp(strength, 0, 1);
    const vol = 0.06 + v * 0.5;
    const pitch = clamp(0.55 / Math.max(0.12, size), 0.6, 2.4) * (0.9 + Math.random() * 0.2);
    switch (kind) {
      case 'wood':
        this._tone(190 * pitch, 0.09 + v * 0.05, vol * 0.8, 'triangle', 0, 110 * pitch);
        this._noise(0.05, vol * 0.7, 'bandpass', 900 * pitch, 2.2);
        break;
      case 'stone':
        this._noise(0.12, vol * 0.9, 'lowpass', 420 * pitch, 0.8);
        this._tone(80 * pitch, 0.12, vol * 0.7, 'sine', 0, 50);
        break;
      case 'metal':
        for (const [m, d] of [[1, 0.5], [2.76, 0.35], [5.4, 0.22]]) this._tone(520 * pitch * m, d * (0.5 + v), vol * 0.32, 'sine');
        this._noise(0.03, vol * 0.4, 'highpass', 3000);
        break;
      case 'rubber':
        this._tone(260 * pitch, 0.16, vol * 0.9, 'sine', 0, 90 * pitch);
        this._tone(520 * pitch, 0.07, vol * 0.25, 'triangle', 0, 200 * pitch);
        break;
      case 'glass':
        for (const m of [1, 1.52, 2.31]) this._tone(1900 * pitch * m, 0.22, vol * 0.2, 'sine');
        break;
      case 'coin':
        this._tone(2500 * (0.9 + Math.random() * 0.3), 0.12, vol * 0.22, 'sine');
        this._tone(3900 * (0.9 + Math.random() * 0.3), 0.08, vol * 0.14, 'sine');
        break;
      case 'gem':
        this._tone(3100 * (0.9 + Math.random() * 0.3), 0.16, vol * 0.18, 'sine');
        this._tone(4650, 0.1, vol * 0.1, 'sine');
        break;
      case 'plastic':
        this._tone(420 * pitch, 0.06, vol * 0.6, 'square', 0, 240 * pitch);
        this._noise(0.03, vol * 0.4, 'bandpass', 1800, 1.5);
        break;
      case 'synth':
        this._tone(330 * pitch, 0.18, vol * 0.5, 'sawtooth', 0, 660 * pitch);
        break;
      default:
        this._noise(0.08, vol * 0.5, 'lowpass', 500);
    }
  }

  shatter() {
    if (!this.ctx) return;
    this._noise(0.35, 0.5, 'highpass', 2600, 0.7);
    for (let i = 0; i < 9; i++) this._tone(1800 + Math.random() * 3800, 0.12 + Math.random() * 0.2, 0.09, 'sine', Math.random() * 0.25);
  }

  // --- rolling ------------------------------------------------------------

  _startRoll() {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    this.rollFilter = c.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 200;
    this.rollFilter.Q.value = 0.9;
    this.rollGain = c.createGain();
    this.rollGain.gain.value = 0;
    s.connect(this.rollFilter).connect(this.rollGain).connect(this.sfx);
    s.start();
  }

  // Called every frame with the ball's ground speed (0 when airborne).
  roll(speed, heavy = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(clamp(speed / 16, 0, 1) * 0.3 * heavy, t, 0.05);
    this.rollFilter.frequency.setTargetAtTime(140 + speed * 28 / heavy, t, 0.05);
  }

  // --- game events --------------------------------------------------------

  launch(power, heavy = 1) {
    this._noise(0.28, 0.25 + power * 0.25, 'bandpass', 500, 0.8, 0, 2200 / heavy);
    this._tone(160 / heavy, 0.18, 0.3, 'sine', 0, 70 / heavy);
  }

  resetCombo() {
    this.combo = 0;
  }

  // Coin and gem pickups climb a scale as a shot's haul grows.
  collect(rarity) {
    if (!this.ctx) return;
    const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const n = steps[Math.min(this.combo, steps.length - 1)];
    this.combo++;
    const f = 880 * Math.pow(2, n / 12);
    if (rarity === 0) {
      this._tone(f, 0.16, 0.16, 'sine');
      this._tone(f * 1.5, 0.22, 0.1, 'sine', 0.05);
    } else if (rarity === 1) {
      [0, 4, 7, 12].forEach((s, i) => this._tone(f * Math.pow(2, s / 12), 0.25, 0.1, 'triangle', i * 0.05, null, null));
      this._tone(f * 4, 0.4, 0.04, 'sine', 0.1);
    } else {
      [0, 4, 7, 12, 16].forEach((s, i) => this._tone(660 * Math.pow(2, s / 12), 0.4, 0.14, 'triangle', i * 0.07));
      this._tone(2640, 0.7, 0.05, 'sine', 0.3);
    }
  }

  chestOpen(tier) {
    if (!this.ctx) return;
    this._tone(140, 0.35, 0.25, 'sawtooth', 0, 320);
    this._noise(0.3, 0.12, 'bandpass', 700, 3, 0, 1600);
    const chord = tier === 'wood' ? [0, 4, 7, 12] : [0, 4, 7, 11, 14, 19];
    chord.forEach((s, i) => this._tone(523.25 * Math.pow(2, s / 12), 0.7, 0.13, 'triangle', 0.25 + i * 0.07));
  }

  jackpot() {
    if (!this.ctx) return;
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => {
      this._tone(523.25 * Math.pow(2, s / 12), 0.6, 0.15, 'triangle', i * 0.08);
      this._tone(1046.5 * Math.pow(2, s / 12), 0.3, 0.06, 'sine', i * 0.08 + 0.04);
    });
  }

  fanfare(big = false) {
    if (!this.ctx) return;
    const seq = big ? [0, 4, 7, 12, 7, 12, 16] : [0, 7, 12];
    seq.forEach((s, i) => this._tone(392 * Math.pow(2, s / 12), 0.35, 0.16, 'triangle', i * 0.11));
  }

  whoosh(up = true) {
    this._noise(0.4, 0.22, 'bandpass', up ? 400 : 2400, 1.2, 0, up ? 2600 : 300);
  }

  boom() {
    this._tone(110, 0.5, 0.6, 'sine', 0, 36);
    this._noise(0.4, 0.35, 'lowpass', 900, 0.7, 0, 120);
  }

  freeze() {
    for (let i = 0; i < 7; i++) this._tone(2200 + i * 420, 0.25, 0.07, 'sine', i * 0.03);
    this._noise(0.4, 0.12, 'highpass', 5000);
  }

  spring() {
    this._tone(180, 0.3, 0.35, 'sine', 0, 760);
    this._tone(360, 0.2, 0.12, 'triangle', 0.02, 1300);
  }

  pop() {
    this._tone(700, 0.08, 0.3, 'sine', 0, 1500);
    this._noise(0.05, 0.2, 'highpass', 2000);
  }

  click() {
    this._tone(900, 0.04, 0.15, 'triangle', 0, 600);
  }

  buttonPress() {
    this._tone(300, 0.1, 0.3, 'square', 0, 180);
    this._tone(900, 0.25, 0.12, 'triangle', 0.08, 1300);
  }

  portal() {
    this._tone(300, 0.35, 0.2, 'sawtooth', 0, 1800);
    this._tone(1800, 0.3, 0.12, 'sine', 0.15, 500);
  }

  split() {
    [0, 1, 2].forEach((i) => this._tone(600 + i * 250, 0.1, 0.2, 'triangle', i * 0.03, 900 + i * 300));
  }

  ghost() {
    this._tone(500, 0.3, 0.16, 'sine', 0, 900);
    this._tone(750, 0.3, 0.1, 'sine', 0.03, 1350);
  }

  announce(tone) {
    if (!this.ctx) return;
    if (tone === 'big') this.fanfare(true);
    else if (tone === 'nice') this.fanfare(false);
    else this._tone(660, 0.18, 0.12, 'triangle', 0, 880);
  }

  turn() {
    this._tone(587, 0.12, 0.1, 'triangle');
    this._tone(784, 0.18, 0.1, 'triangle', 0.09);
  }

  // --- music --------------------------------------------------------------

  // A gentle generative kalimba line with a soft bass, different per arena.
  _startMusic() {
    let beat = 0;
    let degree = 0;
    const prog = [0, 3, 4, 2];
    const tick = () => {
      const c = this.ctx;
      if (!c || c.state !== 'running') {
        this.musicTimer = setTimeout(tick, 400);
        return;
      }
      const sc = SCALES[this.theme];
      const stepDur = 60 / sc.tempo / 2;
      const n = sc.steps.length;
      const note = (deg, oct = 0) => sc.root * Math.pow(2, (sc.steps[((deg % n) + n) % n] + 12 * (Math.floor(deg / n) + oct)) / 12);
      const bar = Math.floor(beat / 8) % prog.length;
      const base = prog[bar];
      if (beat % 8 === 0) {
        this._tone(note(base, -1), stepDur * 7, 0.2, 'sine', 0, null, this.music);
        this._tone(note(base + 2, 0), stepDur * 7, 0.06, 'triangle', 0, null, this.music);
      }
      const pattern = [1, 0, 1, 1, 0, 1, 0, 1];
      if (pattern[beat % 8] && Math.random() < 0.85) {
        degree += [-2, -1, 1, 1, 2, 0][Math.floor(Math.random() * 6)];
        degree = clamp(degree, -1, 7);
        const f = note(base + degree + 2, 1);
        this._tone(f, stepDur * 2.6, 0.13, 'sine', 0, null, this.music);
        this._tone(f * 3, stepDur * 0.5, 0.03, 'sine', 0, null, this.music);
      }
      if (beat % 16 === 12 && Math.random() < 0.6) {
        this._tone(note(base + 4, 2), stepDur * 4, 0.05, 'triangle', 0, null, this.music);
      }
      beat++;
      this.musicTimer = setTimeout(tick, stepDur * 1000);
    };
    tick();
  }
}
