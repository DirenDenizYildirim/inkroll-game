// All sound is synthesised with WebAudio: no samples.  The palette is wooden, to go with
// the prints: carving scratches for ink, knocks and thunks for contact, a marimba for
// seeds and the score, a soft bowed drone underneath.
//
// Browsers only allow audio after a user gesture, so nothing is created until unlock().

const PENTA = [0, 2, 4, 7, 9]; // major pentatonic degrees
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// One mood per room: root note, tempo, chord roots (scale degrees) over 4-bar phrases.
const MOODS = {
  title: { root: 62, bpm: 76, chords: [0, 9, 5, 7], seed: 3 },
  w1: { root: 62, bpm: 86, chords: [0, 9, 5, 7], seed: 11 }, // D: bright, Arles sun
  w2: { root: 57, bpm: 72, chords: [0, 8, 3, 7], seed: 23, scale: [0, 2, 3, 7, 8] }, // A hirajoshi: Edo mountains and sea
  w3: { root: 60, bpm: 92, chords: [0, 7, 2, 9], seed: 37, scale: [0, 2, 4, 6, 9] }, // C with a raised fourth, roots climbing in fifths: Provence, built up
  w4: { root: 55, bpm: 104, chords: [0, 5, 0, 10], seed: 53, scale: [0, 2, 3, 7, 9] }, // G dorian, i-IV-i-bVII over the drone: a Flemish village dance
  w5: { root: 52, bpm: 96, chords: [0, 10, 8, 10], seed: 71, scale: [0, 3, 5, 7, 10] }, // E aeolian, i-bVII-bVI-bVII: a squall on the Channel
  w6: { root: 58, bpm: 78, chords: [0, 4, 5, 7], seed: 89, scale: [0, 2, 4, 5, 9] }, // B-flat, I-iii-IV-V without a seventh: a quiet room in Delft, a hymn through the wall
  prints: { root: 50, bpm: 70, chords: [0, 3, 10, 7], seed: 97, scale: [0, 2, 3, 5, 7, 10] }, // D minor, slow, with a raised turn: the print room, burin and press
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.vol = { sfx: 0.8, music: 0.5 };
    this.carveLevel = 0;
    this.music = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createDynamicsCompressor();
    this.master.threshold.value = -14;
    this.master.ratio.value = 4;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.mus = ctx.createGain();
    this.sfx.connect(this.master);
    this.mus.connect(this.master);
    this.setVolumes(this.vol);
    // white noise, shared by every noisy sound
    const n = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, n, n);
    const d = this.noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < n; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      d[i] = (s / 4294967296) * 2 - 1;
    }
    // the continuous carving voice, faded in while ink is being laid
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.carveBand = ctx.createBiquadFilter();
    this.carveBand.type = 'bandpass';
    this.carveBand.frequency.value = 2600;
    this.carveBand.Q.value = 1.4;
    this.carveGain = ctx.createGain();
    this.carveGain.gain.value = 0;
    src.connect(this.carveBand).connect(this.carveGain).connect(this.sfx);
    src.start();
    if (this.wantMusic) this.playMusic(this.wantMusic);
  }

  setVolumes({ sfx, music }) {
    this.vol = { sfx, music };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(sfx * sfx, t, 0.05);
    this.mus.gain.setTargetAtTime(music * music * 0.8, t, 0.05);
  }

  get t() {
    return this.ctx.currentTime;
  }

  // ---- voices ------------------------------------------------------------------------

  env(gainNode, t, a, peak, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    g.exponentialRampToValueAtTime(0.0001, t + a + decay);
  }

  tone(freq, { t = this.t, type = 'sine', a = 0.004, peak = 0.3, decay = 0.4, out = this.sfx, glide = null }) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + a + decay);
    this.env(g, t, a, peak, decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + a + decay + 0.05);
  }

  hiss({ t = this.t, f = 2000, q = 1, a = 0.005, peak = 0.3, decay = 0.2, type = 'bandpass', sweep = null, out = this.sfx }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, t);
    if (sweep) flt.frequency.exponentialRampToValueAtTime(sweep, t + a + decay);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t, a, peak, decay);
    src.connect(flt).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + a + decay + 0.05);
  }

  // a marimba bar: fundamental plus the 4th partial, quickly damped
  marimba(midi, { t = this.t, peak = 0.22, out = this.sfx, decay = 0.7 } = {}) {
    const f = mtof(midi);
    this.tone(f, { t, peak, decay, out });
    this.tone(f * 4, { t, peak: peak * 0.25, decay: decay * 0.18, out });
    this.tone(f * 10.0, { t, peak: peak * 0.05, decay: 0.03, out });
  }

  woodblock(freq, { t = this.t, peak = 0.25 } = {}) {
    this.tone(freq, { t, peak, decay: 0.07, glide: freq * 0.9 });
    this.hiss({ t, f: freq * 2.5, q: 6, peak: peak * 0.6, decay: 0.04 });
  }

  // ---- game events -------------------------------------------------------------------

  event(ev) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    switch (ev.type) {
      case 'ink':
        this.carveLevel = Math.min(1, this.carveLevel + 0.35);
        break;
      case 'dash':
        this.hiss({ f: 500, sweep: 2400, q: 0.8, a: 0.02, peak: 0.35, decay: 0.28 });
        this.tone(90, { peak: 0.25, decay: 0.18, glide: 55 });
        break;
      case 'impact': {
        const k = Math.min(1, (ev.speed - 1) / 5);
        if (k <= 0) break;
        this.tone(120 + 40 * k, { peak: 0.12 + 0.3 * k, decay: 0.12, glide: 70 });
        this.hiss({ f: 900, q: 1.5, peak: 0.12 * k, decay: 0.05 });
        break;
      }
      case 'pickup': {
        const deg = PENTA[(ev.n - 1) % 5] + 12 * Math.floor((ev.n - 1) / 5);
        this.marimba(74 + deg, { peak: 0.26 });
        this.marimba(81 + deg, { t: this.t + 0.07, peak: 0.16 });
        break;
      }
      case 'checkpoint':
        this.woodblock(880);
        this.woodblock(1320, { t: this.t + 0.09, peak: 0.2 });
        break;
      case 'death':
        this.hiss({ f: 1400, sweep: 300, q: 2, peak: 0.3, decay: 0.35 });
        this.tone(220, { type: 'triangle', peak: 0.2, decay: 0.4, glide: 80 });
        break;
      case 'respawn':
        this.tone(330, { peak: 0.12, decay: 0.12, glide: 520 });
        break;
      case 'goal': {
        const base = 62;
        [0, 4, 7, 12, 16].forEach((d, i) => this.marimba(base + d, { t: this.t + i * 0.085, peak: 0.24, decay: 1.1 }));
        break;
      }
      case 'dry':
        this.woodblock(300, { peak: 0.15 });
        break;
      case 'reject':
        if (ev.reason === 'dash') this.tone(160, { type: 'square', peak: 0.05, decay: 0.05 });
        break;
      case 'faller-drop':
        this.tone(500, { type: 'triangle', peak: 0.1, decay: 0.3, glide: 200 });
        break;
      case 'faller-land':
        this.tone(90, { peak: 0.25, decay: 0.15, glide: 60 });
        break;
      case 'switch':
        // a latch: a bright click on, a softer one off
        if (ev.on) {
          this.woodblock(1500, { peak: 0.14 });
          this.tone(2600, { type: 'triangle', peak: 0.04, decay: 0.05 });
        } else this.woodblock(1050, { peak: 0.08 });
        break;
      case 'door':
        // a shutter: open slides, shut lands
        if (ev.open) {
          this.hiss({ f: 300, sweep: 750, q: 1.2, a: 0.02, peak: 0.18, decay: 0.22 });
          this.tone(110, { peak: 0.12, decay: 0.2, glide: 165 });
        } else {
          this.tone(85, { peak: 0.3, decay: 0.15, glide: 55 });
          this.hiss({ f: 700, q: 1.5, peak: 0.12, decay: 0.05 });
        }
        break;
      case 'gust': {
        // a breath of noise swelling and falling, quieter the further off the gust is
        const k = Math.max(0, 1 - ev.d / 14);
        if (k > 0) this.hiss({ f: 380, sweep: 900, q: 0.6, a: 0.25, peak: 0.14 * k, decay: 0.7 });
        break;
      }
    }
  }

  ui(kind) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (kind === 'click') this.woodblock(1200, { peak: 0.12 });
    if (kind === 'back') this.woodblock(800, { peak: 0.1 });
    if (kind === 'seal') {
      this.tone(70, { peak: 0.4, decay: 0.2, glide: 45 });
      this.hiss({ f: 600, q: 0.7, peak: 0.2, decay: 0.08 });
    }
    if (kind === 'best') this.marimba(86, { peak: 0.15 });
  }

  // called once per drawn frame: the carving voice follows how much ink was just laid
  update(dt) {
    if (!this.ctx) return;
    const t = this.t;
    this.carveGain.gain.setTargetAtTime(this.carveLevel * 0.22, t, 0.03);
    this.carveBand.frequency.setTargetAtTime(2200 + Math.random() * 1400, t, 0.05);
    this.carveLevel *= Math.exp(-dt * 14);
  }

  // ---- music --------------------------------------------------------------------------

  playMusic(key) {
    this.wantMusic = key;
    if (!this.ctx) return;
    if (this.music && this.music.key === key) return;
    this.stopMusic();
    const mood = MOODS[key] || MOODS.title;
    const bus = this.ctx.createGain();
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(1, this.t + 1.5);
    bus.connect(this.mus);
    const m = (this.music = { key, mood, bus, next: this.t + 0.1, step: 0, rng: mood.seed, timer: 0 });
    const tick = () => this.schedule(m);
    m.timer = setInterval(tick, 90);
    tick();
  }

  stopMusic() {
    const m = this.music;
    this.music = null;
    if (!m) return;
    clearInterval(m.timer);
    m.bus.gain.cancelScheduledValues(this.t);
    m.bus.gain.setTargetAtTime(0, this.t, 0.3);
    setTimeout(() => m.bus.disconnect(), 2000);
  }

  schedule(m) {
    const { mood } = m;
    const eighth = 60 / mood.bpm / 2;
    const rand = () => {
      m.rng = (m.rng * 1664525 + 1013904223) >>> 0;
      return m.rng / 4294967296;
    };
    while (m.next < this.t + 0.35) {
      const t = m.next;
      const s = m.step;
      const bar = Math.floor(s / 8);
      const chord = mood.chords[Math.floor(bar / 2) % mood.chords.length];
      const root = mood.root + chord;
      // bass on the bar's first beat, and softly on the third
      if (s % 8 === 0) this.tone(mtof(root - 24), { t, type: 'triangle', peak: 0.16, decay: eighth * 6, out: m.bus });
      if (s % 8 === 4) this.tone(mtof(root - 17), { t, type: 'triangle', peak: 0.08, decay: eighth * 3, out: m.bus });
      // a bowed fifth under each chord change
      if (s % 16 === 0) {
        for (const iv of [0, 7]) this.tone(mtof(root - 12 + iv), { t, type: 'sine', a: 0.6, peak: 0.035, decay: eighth * 15, out: m.bus });
      }
      // marimba: a wandering pentatonic line with rests, denser on the beat
      if (rand() < (s % 2 === 0 ? 0.62 : 0.3)) {
        const scale = mood.scale || PENTA;
        const deg = scale[Math.floor(rand() * scale.length)] + (rand() < 0.3 ? 12 : 0);
        this.marimba(mood.root + deg, { t, peak: 0.09 + rand() * 0.04, out: m.bus, decay: 0.6 });
      }
      // a brushed shaker on the off-beats
      if (s % 2 === 1) this.hiss({ t, f: 7000, type: 'highpass', q: 0.7, peak: 0.018, decay: 0.05, out: m.bus });
      m.next += eighth * (s % 2 === 0 ? 1.08 : 0.92); // a little swing
      m.step++;
    }
  }
}
