// Procedural WebAudio sound engine for Vespera Nightwing v2 (zero external assets):
// twin-turbine drone, cabin airflow, ring chimes, cargo drop hiss, flaps servo,
// radio squawk, caution warnings, crash impact, and touchdown fanfare.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineSub = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.enabled = true;
    this.started = false;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.24;
        this.master.connect(this.ctx.destination);

        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 86;
        const engFilter = this.ctx.createBiquadFilter();
        engFilter.type = 'lowpass';
        engFilter.frequency.value = 340;

        this.engineSub = this.ctx.createOscillator();
        this.engineSub.type = 'triangle';
        this.engineSub.frequency.value = 44;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.0;

        this.engineOsc.connect(engFilter);
        this.engineSub.connect(engFilter);
        engFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);

        const len = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf;
        noise.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 420;
        this.windFilter.Q.value = 0.9;
        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.0;

        noise.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.master);

        this.engineOsc.start();
        this.engineSub.start();
        noise.start();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.started = true;
    } catch {
      // Ignore restricted headless audio context
    }
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(flag ? 0.24 : 0.0, this.ctx.currentTime, 0.05);
    }
  }

  updateFlight(throttle, speedKts, flying, ashExposure = 0) {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const active = flying ? 1 : 0.25;
    const baseFreq = 58 + throttle * 88 + speedKts * 0.22 - ashExposure * 8;
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.502, now, 0.08);
    this.engineGain.gain.setTargetAtTime((0.04 + throttle * 0.14) * active, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(240 + speedKts * 5.2 + ashExposure * 240, now, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.26, (speedKts / 210) * 0.16 + ashExposure * 0.08) * active, now, 0.1);
  }

  playRingChime(index) {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const root = notes[index % notes.length];
    [1, 1.25, 1.5].forEach((mult, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * mult, now + i * 0.055);
      g.gain.setValueAtTime(0.001, now + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.14, now + i * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.34);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.36);
    });
  }

  playCargoDrop() {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.24);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playRadioSquawk() {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [820, 610].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      g.gain.setValueAtTime(0.07, now + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.06);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.07);
    });
  }

  playWarningBeep(urgent = false) {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = urgent ? 980 : 640;
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (urgent ? 0.16 : 0.1));
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + (urgent ? 0.17 : 0.11));
  }

  playGearClick() {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playCrash() {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.85);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.32));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 360;
    const g = this.ctx.createGain();
    g.gain.value = 0.35;
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(now);
  }

  playLandingSuccess() {
    if (!this.started || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.001, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.16, now + i * 0.09 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.5);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.52);
    });
  }
}
