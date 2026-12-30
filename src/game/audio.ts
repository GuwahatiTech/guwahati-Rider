import type { VehicleCategory, WeatherMode } from './types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private hornActive = false;
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.35;
      this.masterGain.connect(this.ctx.destination);

      // Engine harmonic synth
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineFilter.Q.value = 2.0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
      this.engineOsc1.frequency.value = 60;
      this.engineOsc2.frequency.value = 120;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Rain white-noise loop
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 950;
      rainFilter.Q.value = 0.6;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      this.unlocked = true;
    } catch {
      // Ignore if AudioContext blocked
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.05);
    }
  }

  public update(
    playing: boolean,
    category: VehicleCategory,
    rpmRatio: number,
    speedKmh: number,
    weather: WeatherMode,
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    if (!playing || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const baseFreq = category === 'motorcycle' ? 88 + rpmRatio * 195 : 52 + rpmRatio * 112;
    const vol = Math.min(0.24, 0.065 + rpmRatio * 0.12 + Math.min(0.05, speedKmh * 0.0005));
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * (category === 'motorcycle' ? 1.5 : 2.02), now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(category === 'motorcycle' ? 760 + rpmRatio * 900 : 320 + rpmRatio * 560, now, 0.06);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.06);

    if (this.rainGain) {
      const rTarget = weather === 'monsoon' ? 0.18 : weather === 'rain' ? 0.09 : 0;
      this.rainGain.gain.setTargetAtTime(rTarget, now, 0.25);
    }
  }

  public setHorn(active: boolean, category: VehicleCategory): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (active && !this.hornActive) {
      this.hornActive = true;
      const now = this.ctx.currentTime;
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.setValueAtTime(0.001, now);
      this.hornGain.gain.linearRampToValueAtTime(0.2, now + 0.02);
      this.hornOscA = this.ctx.createOscillator();
      this.hornOscB = this.ctx.createOscillator();
      this.hornOscA.type = 'sawtooth';
      this.hornOscB.type = 'sawtooth';
      // Authentic dual-tone Indian car horn vs sharp bike horn
      if (category === 'motorcycle') {
        this.hornOscA.frequency.value = 460;
        this.hornOscB.frequency.value = 510;
      } else {
        this.hornOscA.frequency.value = 392;
        this.hornOscB.frequency.value = 494;
      }
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      this.hornOscA.connect(filter);
      this.hornOscB.connect(filter);
      filter.connect(this.hornGain);
      this.hornGain.connect(this.masterGain);
      this.hornOscA.start(now);
      this.hornOscB.start(now);
    } else if (!active && this.hornActive) {
      this.hornActive = false;
      const now = this.ctx.currentTime;
      if (this.hornGain) {
        this.hornGain.gain.setTargetAtTime(0.0001, now, 0.02);
      }
      const oA = this.hornOscA;
      const oB = this.hornOscB;
      window.setTimeout(() => {
        try {
          oA?.stop();
          oB?.stop();
        } catch {
          // ignore
        }
      }, 90);
      this.hornOscA = null;
      this.hornOscB = null;
    }
  }

  public playImpact(strength = 0.5): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    gain.gain.setValueAtTime(Math.min(0.45, 0.15 + strength * 0.25), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playIndicatorTick(on: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = on ? 920 : 680;
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  public dispose(): void {
    this.setHorn(false, 'car');
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
