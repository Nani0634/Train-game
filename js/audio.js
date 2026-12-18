/* audio.js - every sound is synthesised with the Web Audio API (no files needed) */
(function (TS) {
  'use strict';
  const Sound = {
    ctx: null, enabled: true, volume: 0.7,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.connect(c.destination); this.apply();
      const len = c.sampleRate * 2;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      /* engine drone: two detuned oscillators through a low-pass filter */
      this.engFilter = c.createBiquadFilter(); this.engFilter.type = 'lowpass';
      this.engGain = c.createGain(); this.engGain.gain.value = 0;
      this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
      this.osc = [c.createOscillator(), c.createOscillator()];
      this.osc.forEach((o) => { o.type = 'sawtooth'; o.connect(this.engFilter); o.start(); });

      this.roll = this.loop('lowpass', 320);
      this.rain = this.loop('highpass', 2500);
      this.squeal = this.loop('bandpass', 3400, 18);
      this.wind = this.loop('bandpass', 600, 0.7);
    },
    loop(type, freq, q) {
      const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noiseBuf; src.loop = true; f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      return g;
    },
    apply() { if (this.master) this.master.gain.value = this.enabled ? this.volume : 0; },
    toggle() { this.enabled = !this.enabled; this.apply(); return this.enabled; },
    setVolume(v) { this.volume = v; this.apply(); },

    /* call every frame */
    update(p) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime, set = (param, v) => param.setTargetAtTime(v, t, 0.08);
      const active = p.active ? 1 : 0, r = Math.min(1, p.speed / p.max);
      const base = { electric: 62, highspeed: 95, metro: 120, diesel: 38, }[p.sound] || 60;
      const sweep = p.sound === 'metro' || p.sound === 'highspeed' ? 6 : 2.2;
      this.osc[0].type = this.osc[1].type = p.sound === 'metro' || p.sound === 'highspeed' ? 'triangle' : 'sawtooth';
      set(this.osc[0].frequency, base * (1 + r * sweep + p.throttle * 0.15));
      set(this.osc[1].frequency, base * 1.015 * (1 + r * sweep) * (p.sound === 'diesel' ? 0.5 : 1.5));
      set(this.engFilter.frequency, 220 + r * 900 + p.throttle * 500);
      set(this.engGain.gain, active * (0.05 + p.throttle * 0.07));
      set(this.roll.gain, active * r * 0.55);
      set(this.wind.gain, active * r * r * 0.25);
      set(this.rain.gain, active * p.rain * 0.12);
      set(this.squeal.gain, active * (p.braking > 0.5 && p.speed > 1 && p.speed < 14 ? 0.09 : p.emergency && p.speed > 1 ? 0.2 : 0));
    },
    silence() { this.update({ active: false, speed: 0, max: 1, throttle: 0, rain: 0, braking: 0, sound: 'electric' }); },

    tone(freq, dur, type, vol, delay, attack, filter) {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (attack || 0.02));
      g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      if (filter) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); f.connect(g); } else o.connect(g);
      g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    },
    horn(notes) { notes.forEach((n) => { this.tone(n, 1.3, 'sawtooth', 0.16, 0, 0.07, 1800); this.tone(n * 1.006, 1.3, 'square', 0.05, 0, 0.09, 1400); }); },
    clack(strength) {
      if (!this.ctx) return;
      const c = this.ctx;
      [0, 0.09].forEach((dl) => {
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + dl;
        src.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.4;
        g.gain.setValueAtTime(strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.08);
      });
    },
    chime() { [659, 523, 784].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.2, i * 0.3)); },
    beep() { this.tone(880, 0.15, 'square', 0.07); this.tone(880, 0.15, 'square', 0.07, 0.25); },
    click() { this.tone(520, 0.08, 'triangle', 0.12); },
    crash() { for (let i = 0; i < 8; i++) { this.clack(0.9 - i * 0.08); this.tone(60 + Math.random() * 90, 0.6, 'sawtooth', 0.2, i * 0.07); } },
    win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.18, i * 0.16)); }
  };
  TS.Sound = Sound;
})(window.TS = window.TS || {});
