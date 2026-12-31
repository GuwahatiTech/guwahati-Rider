import type { FuelType, VehicleCategory, WeatherMode } from './types';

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
    fuelType: FuelType = 'petrol',
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    if (!playing || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    if (fuelType === 'electric') {
      // Quiet futuristic EV inverter hum scaling smoothly with speed
      const evFreq = 180 + speedKmh * 5.2;
      const evVol = speedKmh < 1 ? 0.0 : Math.min(0.11, 0.02 + speedKmh * 0.0009);
      this.engineOsc1.type = 'sine';
      this.engineOsc2.type = 'triangle';
      this.engineOsc1.frequency.setTargetAtTime(evFreq, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(evFreq * 2.0, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(900 + speedKmh * 18, now, 0.08);
      this.engineGain.gain.setTargetAtTime(evVol, now, 0.06);
    } else {
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
      const isDiesel = fuelType === 'diesel' || category === 'bus' || category === 'truck';
      const isAuto = category === 'auto';
      const baseFreq =
        isAuto
          ? 74 + rpmRatio * 140
          : category === 'motorcycle'
            ? 88 + rpmRatio * 195
            : category === 'bus'
              ? 34 + rpmRatio * 68
              : category === 'truck'
                ? 40 + rpmRatio * 78
                : isDiesel
                  ? 46 + rpmRatio * 92
                  : 52 + rpmRatio * 112;
      const vol = Math.min(
        isDiesel ? 0.27 : 0.24,
        (isDiesel ? 0.085 : isAuto ? 0.055 : 0.065) + rpmRatio * 0.12 + Math.min(0.05, speedKmh * 0.0005),
      );
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(
        baseFreq * (isAuto ? 1.25 : category === 'motorcycle' ? 1.5 : isDiesel ? 1.52 : 2.02),
        now,
        0.05,
      );
      this.engineFilter.frequency.setTargetAtTime(
        isAuto
          ? 640 + rpmRatio * 700
          : category === 'motorcycle'
            ? 760 + rpmRatio * 900
            : isDiesel
              ? 210 + rpmRatio * 340
              : 320 + rpmRatio * 560,
        now,
        0.06,
      );
      this.engineGain.gain.setTargetAtTime(vol, now, 0.06);
    }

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
      this.hornGain.gain.linearRampToValueAtTime(category === 'bus' || category === 'truck' ? 0.26 : 0.2, now + 0.02);
      this.hornOscA = this.ctx.createOscillator();
      this.hornOscB = this.ctx.createOscillator();
      this.hornOscA.type = 'sawtooth';
      this.hornOscB.type = 'sawtooth';
      // Authentic Indian horn tones: sharp bike/auto, dual-tone car, deep Assam air-horn for bus/truck
      if (category === 'motorcycle') {
        this.hornOscA.frequency.value = 460;
        this.hornOscB.frequency.value = 510;
      } else if (category === 'auto') {
        this.hornOscA.frequency.value = 520;
        this.hornOscB.frequency.value = 560;
      } else if (category === 'bus') {
        this.hornOscA.frequency.value = 233;
        this.hornOscB.frequency.value = 294;
      } else if (category === 'truck') {
        this.hornOscA.frequency.value = 262;
        this.hornOscB.frequency.value = 330;
      } else {
        this.hornOscA.frequency.value = 392;
        this.hornOscB.frequency.value = 494;
      }
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = category === 'bus' || category === 'truck' ? 1100 : 1600;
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
