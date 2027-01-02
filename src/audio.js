import { clamp, rand } from './utils.js';

/**
 * VOIDLINE audio engine. Everything is synthesized with WebAudio at runtime:
 * sound effects, spatial panning, and a 4-bar industrial combat loop.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.8;
    this.muted = false;
    this.musicOn = false;
    this.musicIntensity = 1;
    this.paused = false;
    this.nextNoteTime = 0;
    this.step16 = 0;
    this.bar = 0;
    this._warned = false;
  }

  init() {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;

      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0.0001 : this.volume;
      this.compressor = c.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 22;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.22;
      this.master.connect(this.compressor);
      this.compressor.connect(c.destination);

      this.sfxBus = c.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      this.musicBus = c.createGain();
      this.musicBus.gain.value = 0.0001;
      this.musicBus.connect(this.master);

      // white noise buffer
      const len = c.sampleRate * 2;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // gentle waveshaper curve for growls / boss sounds
      const n = 1024;
      this.shaperCurve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        this.shaperCurve[i] = Math.tanh(x * 3.2);
      }

      this.ready = true;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (err) {
      this.ready = false;
    }
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // -------------------------------------------------------------------------
  // Low-level synth helpers
  // -------------------------------------------------------------------------
  _tone(bus, t, o) {
    const c = this.ctx;
    const {
      freq = 440, freqEnd = null, dur = 0.15, type = 'sine', gain = 0.15, attack = 0.004,
      pan = 0, detune = 0, filter = null, filterEnd = null, q = 0.8, sustain = 0, drive = 0,
      when = 0,
    } = o;
    const start = t + when;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(18, freq), start);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(18, freqEnd), start + dur);
    if (detune) osc.detune.value = detune;
    let node = osc;
    if (drive > 0) {
      const ws = c.createWaveShaper();
      ws.curve = this.shaperCurve;
      node.connect(ws);
      node = ws;
    }
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(Math.max(40, filter), start);
      if (filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), start + dur);
      f.Q.value = q;
      node.connect(f);
      node = f;
    }
    const g = c.createGain();
    const peak = Math.max(0.0003, gain);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + Math.min(attack, dur * 0.5));
    if (sustain > 0) {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * sustain), start + dur * 0.55);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    node.connect(g);
    let out = g;
    if (pan) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      out = p;
    }
    out.connect(bus);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  _noise(bus, t, o) {
    const c = this.ctx;
    const {
      dur = 0.15, gain = 0.2, type = 'bandpass', freq = 1200, freqEnd = null, q = 0.8,
      attack = 0.002, pan = 0, when = 0,
    } = o;
    const start = t + when;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(Math.max(30, freq), start);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + dur);
    f.Q.value = q;
    const g = c.createGain();
    const peak = Math.max(0.0003, gain);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    let out = g;
    if (pan) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      out = p;
    }
    out.connect(bus);
    src.start(start, Math.random() * 1.3);
    src.stop(start + dur + 0.05);
  }

  _click(t, freq = 1700, gain = 0.08, dur = 0.022, pan = 0, when = 0) {
    this._tone(this.sfxBus, t, { freq, freqEnd: freq * 0.55, dur, type: 'square', gain, attack: 0.001, pan, when });
    this._noise(this.sfxBus, t, { dur: dur * 1.8, gain: gain * 0.9, type: 'highpass', freq: 2500, attack: 0.001, pan, when });
  }

  /** Play a sound positioned in the arena, panned relative to the listener. `opts.att` scales its volume. */
  playAt(name, x, z, listener, opts = {}) {
    if (!this.ctx) return;
    const dx = x - listener.x;
    const dz = z - listener.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 48) return;
    const rightX = Math.cos(listener.yaw);
    const rightZ = -Math.sin(listener.yaw);
    const pan = clamp((dx * rightX + dz * rightZ) / Math.max(2, dist), -1, 1) * 0.75;
    const att = (opts.att ?? 1) / (1 + dist * 0.075);
    this.play(name, { ...opts, pan, att });
  }

  // -------------------------------------------------------------------------
  // Game sound effects
  // -------------------------------------------------------------------------
  play(name, o = {}) {
    if (!this.ctx || !this.ready) return;
    const c = this.ctx;
    const t = c.currentTime + 0.004;
    const att = o.att ?? 1;
    const pan = o.pan ?? 0;
    const when = o.when ?? 0;
    try {
      switch (name) {
        case 'rifle': {
          const v = rand(0.94, 1.06);
          this._noise(this.sfxBus, t, { dur: 0.10, gain: 0.26, type: 'highpass', freq: 1300 * v, q: 0.7, pan, when });
          this._noise(this.sfxBus, t, { dur: 0.15, gain: 0.24, type: 'bandpass', freq: 2100 * v, freqEnd: 900, q: 0.7, pan, when });
          this._tone(this.sfxBus, t, { freq: 168 * v, freqEnd: 52, dur: 0.12, type: 'triangle', gain: 0.36, attack: 0.002, pan, when });
          this._tone(this.sfxBus, t, { freq: 2400 * v, freqEnd: 900, dur: 0.028, type: 'square', gain: 0.045, attack: 0.001, pan, when });
          break;
        }
        case 'shotgun': {
          const v = rand(0.95, 1.05);
          this._noise(this.sfxBus, t, { dur: 0.34, gain: 0.55, type: 'lowpass', freq: 2800 * v, freqEnd: 420, q: 0.6, pan, when, attack: 0.002 });
          this._noise(this.sfxBus, t, { dur: 0.14, gain: 0.4, type: 'bandpass', freq: 950 * v, q: 0.7, pan, when, attack: 0.001 });
          this._tone(this.sfxBus, t, { freq: 128 * v, freqEnd: 34, dur: 0.33, type: 'sine', gain: 0.62, attack: 0.003, pan, when });
          this._tone(this.sfxBus, t, { freq: 86 * v, freqEnd: 30, dur: 0.42, type: 'triangle', gain: 0.3, attack: 0.004, pan, when, drive: 1 });
          // pump rack
          this._click(t, 900, 0.07, 0.03, pan, when + 0.30);
          this._noise(this.sfxBus, t, { dur: 0.08, gain: 0.11, type: 'bandpass', freq: 1400, q: 1.2, pan, when: when + 0.30 });
          this._click(t, 1150, 0.075, 0.03, pan, when + 0.43);
          break;
        }
        case 'dry':
        case 'ui': {
          this._click(t, name === 'ui' ? 1500 : 1100, 0.055, 0.022, pan, when);
          break;
        }
        case 'reload': {
          const kind = o.kind || 'rifle';
          if (kind === 'rifle') {
            this._click(t, 950, 0.065, 0.03, pan, when + 0.10);
            this._noise(this.sfxBus, t, { dur: 0.10, gain: 0.07, type: 'bandpass', freq: 800, freqEnd: 420, q: 0.8, pan, when: when + 0.12 });
            this._click(t, 760, 0.075, 0.035, pan, when + 0.82);
            this._click(t, 1250, 0.06, 0.025, pan, when + 1.16);
            this._noise(this.sfxBus, t, { dur: 0.06, gain: 0.08, type: 'highpass', freq: 2200, pan, when: when + 1.18 });
          } else {
            for (let i = 0; i < 4; i++) {
              this._click(t, 720 + i * 90, 0.065, 0.03, pan, when + 0.14 + i * 0.36);
              this._noise(this.sfxBus, t, { dur: 0.07, gain: 0.06, type: 'bandpass', freq: 600, q: 0.9, pan, when: when + 0.15 + i * 0.36 });
            }
            this._click(t, 900, 0.075, 0.03, pan, when + 1.72);
            this._click(t, 1180, 0.075, 0.03, pan, when + 1.84);
          }
          break;
        }
        case 'switch': {
          this._click(t, 700, 0.06, 0.03, pan, when);
          this._click(t, 1100, 0.055, 0.025, pan, when + 0.12);
          this._noise(this.sfxBus, t, { dur: 0.14, gain: 0.06, type: 'bandpass', freq: 600, freqEnd: 1200, q: 0.7, pan, when: when + 0.02 });
          break;
        }
        case 'hit': {
          const crit = !!o.crit;
          const kill = !!o.kill;
          if (kill) {
            this._tone(this.sfxBus, t, { freq: 1200, dur: 0.06, type: 'triangle', gain: 0.16 });
            this._tone(this.sfxBus, t, { freq: 1760, dur: 0.11, type: 'triangle', gain: 0.15, when: 0.055 });
            this._noise(this.sfxBus, t, { dur: 0.06, gain: 0.09, type: 'highpass', freq: 3600 });
          } else if (crit) {
            this._tone(this.sfxBus, t, { freq: 1800, freqEnd: 1500, dur: 0.055, type: 'square', gain: 0.085, attack: 0.001 });
            this._tone(this.sfxBus, t, { freq: 2400, dur: 0.04, type: 'sine', gain: 0.08, when: 0.01 });
          } else {
            this._tone(this.sfxBus, t, { freq: 1050, freqEnd: 900, dur: 0.045, type: 'sine', gain: 0.11, attack: 0.001 });
            this._noise(this.sfxBus, t, { dur: 0.035, gain: 0.06, type: 'bandpass', freq: 1700, q: 1.2 });
          }
          break;
        }
        case 'hurt': {
          this._tone(this.sfxBus, t, { freq: 105, freqEnd: 42, dur: 0.24, type: 'sine', gain: 0.5, attack: 0.003 });
          this._noise(this.sfxBus, t, { dur: 0.2, gain: 0.26, type: 'lowpass', freq: 1100, freqEnd: 300, q: 0.6 });
          this._tone(this.sfxBus, t, { freq: 220, freqEnd: 90, dur: 0.13, type: 'sawtooth', gain: 0.12, attack: 0.002 });
          break;
        }
        case 'shieldBreak': {
          this._noise(this.sfxBus, t, { dur: 0.32, gain: 0.22, type: 'bandpass', freq: 2800, freqEnd: 900, q: 1.4 });
          this._tone(this.sfxBus, t, { freq: 760, freqEnd: 140, dur: 0.4, type: 'sawtooth', gain: 0.13, attack: 0.002 });
          break;
        }
        case 'shieldRecharge': {
          this._tone(this.sfxBus, t, { freq: 260, freqEnd: 720, dur: 0.55, type: 'sine', gain: 0.075, attack: 0.12 });
          this._tone(this.sfxBus, t, { freq: 520, freqEnd: 1440, dur: 0.5, type: 'triangle', gain: 0.035, attack: 0.15, when: 0.08 });
          break;
        }
        case 'spitterShot': {
          const g = 0.8 * att;
          this._tone(this.sfxBus, t, { freq: rand(640, 760), freqEnd: 170, dur: 0.27, type: 'sawtooth', gain: 0.16 * g, attack: 0.003, pan, when });
          this._tone(this.sfxBus, t, { freq: 980, freqEnd: 260, dur: 0.18, type: 'square', gain: 0.06 * g, attack: 0.003, pan, when });
          this._noise(this.sfxBus, t, { dur: 0.16, gain: 0.1 * g, type: 'bandpass', freq: 1800, freqEnd: 600, q: 1.1, pan, when });
          break;
        }
        case 'bossShot': {
          const g = 0.9 * att;
          this._tone(this.sfxBus, t, { freq: 240, freqEnd: 55, dur: 0.42, type: 'sawtooth', gain: 0.22 * g, attack: 0.004, pan, when, drive: 1, filter: 1200, filterEnd: 300 });
          this._noise(this.sfxBus, t, { dur: 0.24, gain: 0.2 * g, type: 'lowpass', freq: 1500, freqEnd: 260, q: 0.6, pan, when });
          this._tone(this.sfxBus, t, { freq: 90, freqEnd: 38, dur: 0.35, type: 'sine', gain: 0.24 * g, attack: 0.003, pan, when });
          break;
        }
        case 'explosion': {
          const size = o.size ?? 1;
          const g = att * (o.gain ?? 1);
          this._noise(this.sfxBus, t, { dur: 0.34 * size + 0.12, gain: 0.42 * g, type: 'lowpass', freq: 2100, freqEnd: 170, q: 0.6, pan, attack: 0.003 });
          this._tone(this.sfxBus, t, { freq: 96 / Math.sqrt(size), freqEnd: 28, dur: 0.38 * size + 0.05, type: 'sine', gain: 0.5 * g, attack: 0.004, pan });
          this._noise(this.sfxBus, t, { dur: 0.09, gain: 0.16 * g, type: 'bandpass', freq: 3200, freqEnd: 1400, q: 1.2, pan, when: 0.015 });
          if (size > 1.4) {
            this._tone(this.sfxBus, t, { freq: 62, freqEnd: 24, dur: 0.85, type: 'triangle', gain: 0.35 * g, attack: 0.01, pan, drive: 1 });
          }
          break;
        }
        case 'bossSlam': {
          const g = att;
          this._noise(this.sfxBus, t, { dur: 0.7, gain: 0.6 * g, type: 'lowpass', freq: 1800, freqEnd: 110, q: 0.6, attack: 0.004, pan });
          this._tone(this.sfxBus, t, { freq: 74, freqEnd: 24, dur: 0.72, type: 'sine', gain: 0.62 * g, attack: 0.005, pan });
          this._tone(this.sfxBus, t, { freq: 180, freqEnd: 48, dur: 0.5, type: 'sawtooth', gain: 0.16 * g, attack: 0.004, drive: 1, pan });
          this._noise(this.sfxBus, t, { dur: 0.16, gain: 0.2 * g, type: 'bandpass', freq: 2600, q: 1.5, when: 0.02, pan });
          break;
        }
        case 'bossRoar': {
          const g = att;
          this._tone(this.sfxBus, t, { freq: 82, freqEnd: 48, dur: 1.4, type: 'sawtooth', gain: 0.32 * g, attack: 0.12, sustain: 0.7, drive: 1, filter: 900, filterEnd: 420, detune: -18 });
          this._tone(this.sfxBus, t, { freq: 123, freqEnd: 68, dur: 1.35, type: 'square', gain: 0.12 * g, attack: 0.1, sustain: 0.6, drive: 1, filter: 720, filterEnd: 300, detune: 14, when: 0.03 });
          this._noise(this.sfxBus, t, { dur: 1.25, gain: 0.24 * g, type: 'bandpass', freq: 380, freqEnd: 130, q: 1.2, attack: 0.15, when: 0.05 });
          break;
        }
        case 'bossDeath': {
          this._tone(this.sfxBus, t, { freq: 130, freqEnd: 32, dur: 1.7, type: 'sawtooth', gain: 0.3, attack: 0.04, drive: 1, filter: 1400, filterEnd: 200 });
          this._noise(this.sfxBus, t, { dur: 1.4, gain: 0.3, type: 'lowpass', freq: 2400, freqEnd: 140, q: 0.8, attack: 0.05 });
          break;
        }
        case 'spawn': {
          const g = 0.85 * att;
          this._noise(this.sfxBus, t, { dur: 0.85, gain: 0.15 * g, type: 'bandpass', freq: 180, freqEnd: 1300, q: 1.2, attack: 0.2, pan, when });
          this._tone(this.sfxBus, t, { freq: 52, freqEnd: 118, dur: 0.8, type: 'sawtooth', gain: 0.1 * g, attack: 0.25, pan, when, filter: 420 });
          this._tone(this.sfxBus, t, { freq: 780, freqEnd: 1500, dur: 0.28, type: 'sine', gain: 0.05 * g, attack: 0.04, pan, when: when + 0.62 });
          break;
        }
        case 'pickup': {
          if (o.kind === 'health') {
            this._tone(this.sfxBus, t, { freq: 660, dur: 0.11, type: 'triangle', gain: 0.12, attack: 0.004 });
            this._tone(this.sfxBus, t, { freq: 880, dur: 0.12, type: 'triangle', gain: 0.11, when: 0.08 });
            this._tone(this.sfxBus, t, { freq: 1320, dur: 0.2, type: 'sine', gain: 0.09, when: 0.16 });
          } else {
            this._tone(this.sfxBus, t, { freq: 440, dur: 0.09, type: 'square', gain: 0.055, filter: 2200 });
            this._tone(this.sfxBus, t, { freq: 660, dur: 0.1, type: 'triangle', gain: 0.11, when: 0.07 });
            this._tone(this.sfxBus, t, { freq: 990, dur: 0.16, type: 'triangle', gain: 0.09, when: 0.14 });
          }
          break;
        }
        case 'waveStart': {
          const boss = !!o.boss;
          const base = boss ? 55 : 73.42;
          this._tone(this.sfxBus, t, { freq: base, dur: 2.1, type: 'sawtooth', gain: 0.14, attack: 0.3, sustain: 0.65, filter: 520, filterEnd: 1100, when });
          this._tone(this.sfxBus, t, { freq: base * 1.5, dur: 2.0, type: 'sawtooth', gain: 0.09, attack: 0.35, sustain: 0.6, filter: 720, filterEnd: 1400, when, detune: 8 });
          this._tone(this.sfxBus, t, { freq: base * 2, dur: 1.9, type: 'triangle', gain: 0.07, attack: 0.25, sustain: 0.6, when });
          this._noise(this.sfxBus, t, { dur: 1.7, gain: 0.1, type: 'bandpass', freq: 300, freqEnd: 2600, q: 1.3, attack: 0.5, when });
          if (boss) {
            this._tone(this.sfxBus, t, { freq: 46, dur: 2.4, type: 'square', gain: 0.1, attack: 0.4, sustain: 0.6, drive: 1, filter: 320, when: 0.05 });
            this._noise(this.sfxBus, t, { dur: 0.7, gain: 0.2, type: 'lowpass', freq: 700, freqEnd: 120, q: 0.7, when: 0.15 });
          }
          break;
        }
        case 'waveClear': {
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((f, i) => {
            this._tone(this.sfxBus, t, { freq: f, dur: 0.34, type: 'triangle', gain: 0.085, attack: 0.01, when: when + i * 0.085 });
            this._tone(this.sfxBus, t, { freq: f * 2, dur: 0.2, type: 'sine', gain: 0.03, attack: 0.01, when: when + i * 0.085 });
          });
          break;
        }
        case 'victory': {
          const chord = [146.83, 220.0, 293.66, 440.0];
          chord.forEach((f, i) => this._tone(this.sfxBus, t, { freq: f, dur: 2.8, type: 'sawtooth', gain: 0.075, attack: 0.12, sustain: 0.7, filter: 1400, when: when + i * 0.12 }));
          [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
            this._tone(this.sfxBus, t, { freq: f, dur: 0.4, type: 'triangle', gain: 0.08, when: when + 0.6 + i * 0.16 });
          });
          break;
        }
        case 'defeat': {
          [220.0, 174.61, 146.83, 110.0].forEach((f, i) => {
            this._tone(this.sfxBus, t, { freq: f, dur: 1.2, type: 'sawtooth', gain: 0.085, attack: 0.08, sustain: 0.6, filter: 700, filterEnd: 240, when: when + i * 0.32 });
          });
          this._tone(this.sfxBus, t, { freq: 55, dur: 2.2, type: 'sine', gain: 0.22, attack: 0.1, when: when + 0.9 });
          break;
        }
        case 'step': {
          const g = (o.sprint ? 0.075 : 0.05) * att;
          this._noise(this.sfxBus, t, { dur: 0.075, gain: g, type: 'lowpass', freq: rand(240, 330), freqEnd: 110, q: 0.7, attack: 0.004 });
          this._noise(this.sfxBus, t, { dur: 0.035, gain: g * 0.45, type: 'bandpass', freq: rand(1100, 1600), q: 1.2, when: 0.018 });
          break;
        }
        case 'jump': {
          this._noise(this.sfxBus, t, { dur: 0.13, gain: 0.055, type: 'bandpass', freq: 520, freqEnd: 1200, q: 0.7, attack: 0.01 });
          break;
        }
        case 'land': {
          this._noise(this.sfxBus, t, { dur: 0.11, gain: 0.13, type: 'lowpass', freq: 300, freqEnd: 100, q: 0.7 });
          this._tone(this.sfxBus, t, { freq: 85, freqEnd: 40, dur: 0.1, type: 'sine', gain: 0.16 });
          break;
        }
        default:
          break;
      }
    } catch (err) {
      if (!this._warned) {
        this._warned = true;
        console.warn('[audio] playback error', err);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Music: 4-bar industrial loop, 96 BPM, D minor -> Bb -> Gm -> A
  // -------------------------------------------------------------------------
  startMusic() {
    if (!this.ctx) return;
    this.musicOn = true;
    this.nextNoteTime = this.ctx.currentTime + 0.12;
    this.step16 = 0;
    this.bar = 0;
    this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicBus.gain.setTargetAtTime(this.paused ? 0.2 : 0.62, this.ctx.currentTime, 0.25);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.ctx) {
      this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
    }
  }

  setPaused(p) {
    this.paused = !!p;
    if (this.ctx && this.musicOn) {
      this.musicBus.gain.setTargetAtTime(this.paused ? 0.18 : 0.62, this.ctx.currentTime, 0.15);
    }
  }

  setMusicIntensity(level) {
    this.musicIntensity = clamp(level, 0, 2);
  }

  update() {
    if (!this.ctx || !this.ready || !this.musicOn) return;
    const now = this.ctx.currentTime;
    const stepDur = 60 / 96 / 4; // 16th note at 96 BPM
    if (this.nextNoteTime < now - 0.4) this.nextNoteTime = now + 0.05;
    let guard = 0;
    while (this.nextNoteTime < now + 0.22 && guard++ < 12) {
      try {
        this._scheduleStep(this.step16, this.bar, this.nextNoteTime);
      } catch (err) {
        // keep the loop alive even if one layer fails
      }
      this.nextNoteTime += stepDur;
      this.step16++;
      if (this.step16 >= 16) {
        this.step16 = 0;
        this.bar = (this.bar + 1) % 4;
      }
    }
  }

  _kick(t, gain = 0.5) {
    this._tone(this.musicBus, t, { freq: 138, freqEnd: 42, dur: 0.24, type: 'sine', gain, attack: 0.002 });
    this._noise(this.musicBus, t, { dur: 0.025, gain: gain * 0.18, type: 'lowpass', freq: 900, when: 0 });
  }

  _scheduleStep(step, bar, t) {
    const m = this.musicIntensity;
    const roots = [73.42, 58.27, 49.0, 55.0]; // D2, Bb1, G1, A1
    const isMinor = [true, false, true, false][bar];
    const root = roots[bar];
    const third = isMinor ? 3 : 4;
    const seventh = 10; // minor 7th works as a dark passing tone over all four chords
    const minorPattern = [0, 0, 12, 0, 7, 0, 12, 0, 0, seventh, 12, 0, 7, 0, 12, 7];
    const majorPattern = [0, 0, 12, 0, 7, 0, 12, 0, 0, 11, 12, 0, 7, 0, 12, 7];
    const semi = (isMinor ? minorPattern : majorPattern)[step];

    // ----- bass arpeggio -----
    const bassFreq = root * 2 * Math.pow(2, semi / 12);
    const accent = step % 4 === 0 ? 1 : 0.62;
    this._tone(this.musicBus, t, {
      freq: bassFreq, dur: 0.125, type: 'sawtooth', gain: 0.082 * accent, attack: 0.005,
      filter: 380 + 620 * accent, filterEnd: 220, q: 2.2,
    });
    this._tone(this.musicBus, t, {
      freq: bassFreq * 0.5, dur: 0.13, type: 'square', gain: 0.026 * accent, attack: 0.005,
      filter: 420, q: 1.0,
    });
    if (step % 4 === 0) {
      this._tone(this.musicBus, t, { freq: root, dur: 0.28, type: 'sine', gain: 0.11, attack: 0.006 });
    }

    // ----- drums -----
    if (m >= 1) {
      if (step % 4 === 0) this._kick(t, 0.5);
      if (m >= 2 && step === 14 && bar % 2 === 1) this._kick(t, 0.34);
      if (step === 4 || step === 12) {
        this._noise(this.musicBus, t, { dur: 0.16, gain: 0.15, type: 'bandpass', freq: 1900, q: 0.7, attack: 0.002 });
        this._tone(this.musicBus, t, { freq: 190, freqEnd: 118, dur: 0.09, type: 'triangle', gain: 0.09, attack: 0.002 });
      }
      const hatSteps = m >= 2 ? [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15] : [2, 6, 10, 14];
      if (hatSteps.includes(step)) {
        const hg = (step % 2 === 0 ? 0.038 : 0.02) * (m >= 2 ? 1.15 : 1);
        this._noise(this.musicBus, t, { dur: 0.035, gain: hg, type: 'highpass', freq: 7600, q: 0.8, attack: 0.001 });
      }
    }

    // ----- pad -----
    if (step === 0) {
      const chord = [
        root * 2, // root octave up
        root * 2 * Math.pow(2, third / 12),
        root * 2 * Math.pow(2, 7 / 12),
        root * 4, // octave
      ];
      for (let i = 0; i < chord.length; i++) {
        const f = chord[i] * 2; // sit in the low-mid register
        this._tone(this.musicBus, t, {
          freq: f, dur: 2.55, type: 'sawtooth', gain: 0.018, attack: 0.65, sustain: 0.8,
          filter: 520, filterEnd: 1100, q: 1.1, detune: -9, when: 0,
        });
        this._tone(this.musicBus, t, {
          freq: f, dur: 2.55, type: 'triangle', gain: 0.022, attack: 0.75, sustain: 0.8,
          filter: 900, q: 0.7, detune: 8, when: 0.02,
        });
      }
      // soft cymbal wash on bar 0
      if (m >= 1 && bar === 0) {
        this._noise(this.musicBus, t, { dur: 1.6, gain: 0.035, type: 'highpass', freq: 5200, q: 0.5, attack: 0.25 });
      }
    }

    // ----- lead / arp -----
    if (m >= 1) {
      const leadSteps = { 2: 0, 6: 2, 10: 1, 13: 3 };
      const arpSemi = [0, third, 7, 12]; // chord tones
      if (step in leadSteps) {
        const idx = leadSteps[step];
        const f = root * 4 * Math.pow(2, (arpSemi[idx] + (idx === 0 ? 12 : 0)) / 12);
        this._tone(this.musicBus, t, {
          freq: f, dur: 0.24, type: 'sawtooth', gain: 0.036, attack: 0.006, filter: 2300, filterEnd: 900, q: 2.0,
        });
        this._tone(this.musicBus, t, { freq: f * 2, dur: 0.15, type: 'triangle', gain: 0.02, attack: 0.004 });
        this._tone(this.musicBus, t, {
          freq: f, dur: 0.22, type: 'sawtooth', gain: 0.013, attack: 0.01, filter: 1500, when: 0.195,
        });
      }
      if (m >= 2) {
        if ([1, 5, 9, 11, 15].includes(step)) {
          const f = root * 4 * Math.pow(2, ([7, 12, third + 12, 7, 12][step % 5]) / 12);
          this._tone(this.musicBus, t, {
            freq: f, dur: 0.09, type: 'square', gain: 0.013, attack: 0.004, filter: 2600, q: 1.5,
          });
        }
      }
    }
  }
}
