class SweetAppleAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private loopTimer: number | null = null;
  private step = 0;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public isMuted() {
    return this.muted;
  }

  public toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopMusic();
    return this.muted;
  }

  public startMusic(wave = 1) {
    this.stopMusic();
    if (this.muted) return;
    this.unlock();

    // Upbeat country-chiptune pentatonic reel (C major / G mixolydian feel)
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 880.0, 783.99];
    const bass = [130.81, 196.0, 146.83, 196.0, 164.81, 196.0, 146.83, 98.0];
    const tempoMs = Math.max(135, 225 - (wave - 1) * 14);

    this.loopTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this.step % melody.length;

      // Plucky lead
      const leadOsc = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      leadOsc.type = 'triangle';
      leadOsc.frequency.setValueAtTime(melody[idx], now);
      leadGain.gain.setValueAtTime(0.055, now);
      leadGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      leadOsc.connect(leadGain).connect(this.ctx.destination);
      leadOsc.start(now);
      leadOsc.stop(now + 0.17);

      // Walking bass every 2 steps
      if (this.step % 2 === 0) {
        const bassOsc = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bassOsc.type = 'square';
        bassOsc.frequency.setValueAtTime(bass[idx], now);
        bassGain.gain.setValueAtTime(0.025, now);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        bassOsc.connect(bassGain).connect(this.ctx.destination);
        bassOsc.start(now);
        bassOsc.stop(now + 0.25);
      }

      this.step += 1;
    }, tempoMs);
  }

  public stopMusic() {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'triangle', gainPeak = 0.11, slideTo?: number) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public sfxCatch(combo = 1) {
    const pitchBoost = Math.min(1.45, 1 + (combo % 10) * 0.04);
    this.tone(580 * pitchBoost, 0.09, 'triangle', 0.12, 860 * pitchBoost);
  }

  public sfxGolden() {
    this.tone(784, 0.08, 'sine', 0.13, 1046);
    window.setTimeout(() => this.tone(1174, 0.14, 'sine', 0.12, 1568), 65);
  }

  public sfxMuffin() {
    this.tone(440, 0.08, 'triangle', 0.11, 660);
    window.setTimeout(() => this.tone(660, 0.11, 'triangle', 0.1, 880), 55);
  }

  public sfxHazard() {
    this.tone(190, 0.22, 'sawtooth', 0.12, 75);
  }

  public sfxAbility() {
    this.tone(392, 0.1, 'square', 0.08, 784);
    window.setTimeout(() => this.tone(587, 0.16, 'triangle', 0.11, 1174), 70);
  }

  public sfxWaveUp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.13, 'triangle', 0.1), i * 75);
    });
  }
}

export const sweetAppleAudio = new SweetAppleAudio();