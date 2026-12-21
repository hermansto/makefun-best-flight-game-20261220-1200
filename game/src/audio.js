// Pure offline procedural WebAudio synthesizer for FROSTHAUL.
// Generates polar turboprop drone, pneumatic de-ice boot cycle thumps,
// windshield heater hum, stall buffet horn, ice-shed crackles, and touchdown cues.

export class ArcticAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.propOsc = null;
    this.propGain = null;
    this.stallOsc = null;
    this.stallGain = null;
    this.heatOsc = null;
    this.heatGain = null;
    this.lastBootStep = 0;
  }

  init() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.22;
    this.master.connect(this.ctx.destination);

    // Twin/quad turboprop drone (sawtooth + lowpass filter)
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.connect(this.master);

    this.propOsc = this.ctx.createOscillator();
    this.propOsc.type = 'sawtooth';
    this.propOsc.frequency.value = 78;
    this.propGain = this.ctx.createGain();
    this.propGain.gain.value = 0.0;
    this.propOsc.connect(this.propGain);
    this.propGain.connect(lp);
    this.propOsc.start();

    // Windshield thermal blower fan hum
    this.heatOsc = this.ctx.createOscillator();
    this.heatOsc.type = 'triangle';
    this.heatOsc.frequency.value = 164;
    this.heatGain = this.ctx.createGain();
    this.heatGain.gain.value = 0.0;
    this.heatOsc.connect(this.heatGain);
    this.heatGain.connect(this.master);
    this.heatOsc.start();

    // Stall warning horn
    this.stallOsc = this.ctx.createOscillator();
    this.stallOsc.type = 'square';
    this.stallOsc.frequency.value = 520;
    this.stallGain = this.ctx.createGain();
    this.stallGain.gain.value = 0.0;
    this.stallOsc.connect(this.stallGain);
    this.stallGain.connect(this.master);
    this.stallOsc.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.22 : 0, this.ctx.currentTime, 0.04);
    }
    return this.enabled;
  }

  triggerBootThump() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  update(state, running) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    if (!this.enabled || !running) {
      this.propGain.gain.setTargetAtTime(0, now, 0.08);
      this.stallGain.gain.setTargetAtTime(0, now, 0.04);
      this.heatGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseHz = 54 + state.throttle * 68 - state.surfaces.cowl * 20;
    this.propOsc.frequency.setTargetAtTime(Math.max(32, baseHz), now, 0.06);
    this.propGain.gain.setTargetAtTime(0.24 + state.throttle * 0.14, now, 0.06);

    this.heatGain.gain.setTargetAtTime(state.windshieldHeatOn ? 0.05 : 0.0, now, 0.08);

    const hornPulse = state.stallWarning && Math.floor(now * 7) % 2 === 0 ? 0.16 : 0.0;
    this.stallGain.gain.setTargetAtTime(hornPulse, now, 0.02);

    // Rhythmic pneumatic de-ice boot expansion thump
    const stepIdx = Math.floor(state.bootCycleTimer * 2);
    if (state.deiceBootsOn && stepIdx !== this.lastBootStep) {
      this.lastBootStep = stepIdx;
      this.triggerBootThump();
    }
  }
}
