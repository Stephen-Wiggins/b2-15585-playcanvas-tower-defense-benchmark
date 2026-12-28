import type { TowerFamily } from '../types';

export class SynthAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  unlock(): void {
    if (this.muted || this.ctx) return;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      }
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainVal = 0.05, endFreq?: number): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Safe fallback in restricted headless audio contexts
    }
  }

  playBuild(): void {
    this.tone(360, 0.09, 'triangle', 0.06, 540);
  }

  playReject(): void {
    this.tone(170, 0.16, 'sawtooth', 0.07, 110);
  }

  playUpgrade(): void {
    this.tone(520, 0.12, 'sine', 0.06, 880);
  }

  playSell(): void {
    this.tone(440, 0.1, 'triangle', 0.05, 310);
  }

  playWaveStart(): void {
    this.tone(280, 0.22, 'sawtooth', 0.05, 420);
  }

  playShot(family: TowerFamily): void {
    if (family === 'rapid') this.tone(660, 0.04, 'square', 0.025, 420);
    else if (family === 'laser') this.tone(920, 0.08, 'sine', 0.03, 580);
    else if (family === 'frost') this.tone(740, 0.09, 'triangle', 0.03, 1080);
    else this.tone(160, 0.14, 'sawtooth', 0.045, 70);
  }

  playVictory(): void {
    this.tone(523, 0.15, 'triangle', 0.07, 784);
  }

  playDefeat(): void {
    this.tone(220, 0.28, 'sawtooth', 0.07, 90);
  }
}
