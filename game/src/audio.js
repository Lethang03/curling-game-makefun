// audio.js — every sound is synthesised with WebAudio: the low rumble of
// a sliding stone, granite clacks, brush swishes and small chimes. No
// audio files, no network. The context is created on the first user
// gesture (browser autoplay rules) and M mutes the master gain.

export class RinkAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.slideGain = null;
    this.sweepGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      // Two looping noise beds: stone rumble (low) and brush swish (bright).
      this.slideGain = this.noiseBed(220, 'lowpass');
      this.sweepGain = this.noiseBed(2600, 'bandpass');
    } catch { this.ctx = null; }
  }

  noiseBed(freq, type) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {           // pinkish noise, softer than white
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return gain;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // Continuous levels, called each frame: stone pace and brush effort.
  setLevels(slideSpeed, sweepLevel) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.slideGain.gain.setTargetAtTime(Math.min(0.16, slideSpeed * 0.011), t, 0.08);
    this.sweepGain.gain.setTargetAtTime(sweepLevel * 0.10, t, 0.05);
  }

  tone(freq, dur, gainValue, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  click() { this.tone(880, 0.06, 0.05, 'triangle'); }
  deliver() { this.tone(196, 0.18, 0.07, 'triangle'); this.tone(294, 0.22, 0.05, 'sine', 0.05); }
  clack(strength) {
    const v = Math.min(0.30, 0.05 + strength * 0.05);
    this.tone(1900 + Math.random() * 500, 0.07, v, 'square');
    this.tone(640, 0.10, v * 0.7, 'triangle');
  }
  hogged() { this.tone(220, 0.25, 0.08, 'sawtooth'); this.tone(185, 0.3, 0.08, 'sawtooth', 0.12); }
  score(points) {
    const notes = [523, 659, 784, 1047];
    for (let i = 0; i <= Math.min(3, points); i++) this.tone(notes[i], 0.35, 0.08, 'triangle', i * 0.11);
  }
  blank() { this.tone(392, 0.3, 0.06, 'sine'); this.tone(392, 0.3, 0.05, 'sine', 0.18); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.5, 0.09, 'triangle', i * 0.14)); }
  lose() { [392, 370, 349, 311].forEach((f, i) => this.tone(f, 0.45, 0.07, 'triangle', i * 0.16)); }
}
