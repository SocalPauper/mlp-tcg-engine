class SweetAppleAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private loopTimer: number | null = null;
  private step = 0;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

    // 32-step (4-bar) upbeat country reel with rests & phrase variation (0 = rest)
    const phraseA: number[] = [
      523.25, 0, 659.25, 783.99, 0, 659.25, 587.33, 0,
      523.25, 659.25, 0, 880.0, 783.99, 0, 659.25, 0,
    ];
    const phraseB: number[] = [
      698.46, 0, 783.99, 880.0, 0, 783.99, 659.25, 587.33,
      523.25, 0, 587.33, 659.25, 783.99, 0, 0, 0,
    ];
    const barChords: [number, number][] = [
      [130.81, 196.0], // C + G
      [146.83, 220.0], // Dm/G feel
      [174.61, 261.63], // F + C
      [130.81, 196.0], // C + G
    ];

    const tempoMs = Math.max(155, 215 - (wave - 1) * 9);
    this.step = 0;

    this.loopTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const bar = Math.floor(this.step / 16) % 4;
      const beatInBar = this.step % 16;
      const note = bar % 2 === 0 ? phraseA[beatInBar] : phraseB[beatInBar];

      if (note > 0) {
        const leadOsc = this.ctx.createOscillator();
        const leadGain = this.ctx.createGain();
        leadOsc.type = 'sine';
        leadOsc.frequency.setValueAtTime(note, now);
        leadGain.gain.setValueAtTime(0.001, now);
        leadGain.gain.linearRampToValueAtTime(0.032, now + 0.02);
        leadGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        leadOsc.connect(leadGain).connect(this.ctx.destination);
        leadOsc.start(now);
        leadOsc.stop(now + 0.25);
      }

      // Warm low pulse on beat 1 and beat 3 of each bar
      if (beatInBar === 0 || beatInBar === 8) {
        const [root, fifth] = barChords[bar];
        const freq = beatInBar === 0 ? root : fifth;
        const bassOsc = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bassOsc.type = 'triangle';
        bassOsc.frequency.setValueAtTime(freq, now);
        bassGain.gain.setValueAtTime(0.024, now);
        bassGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
        bassOsc.connect(bassGain).connect(this.ctx.destination);
        bassOsc.start(now);
        bassOsc.stop(now + 0.44);
      }

      this.step = (this.step + 1) % 64;
    }, tempoMs);
  }

  public stopMusic() {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.09,
    slideTo?: number
  ) {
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
    const pitchBoost = Math.min(1.3, 1 + (combo % 8) * 0.03);
    this.tone(540 * pitchBoost, 0.08, 'sine', 0.09, 760 * pitchBoost);
  }

  public sfxGolden() {
    this.tone(784, 0.08, 'sine', 0.1, 1046);
    window.setTimeout(() => this.tone(1174, 0.13, 'sine', 0.09, 1568), 65);
  }

  public sfxMuffin() {
    this.tone(440, 0.08, 'triangle', 0.085, 660);
    window.setTimeout(() => this.tone(660, 0.1, 'triangle', 0.08, 880), 55);
  }

  public sfxHazard() {
    this.tone(180, 0.19, 'sawtooth', 0.08, 80);
  }

  public sfxAbility() {
    this.tone(392, 0.09, 'triangle', 0.075, 784);
    window.setTimeout(() => this.tone(587, 0.14, 'sine', 0.085, 1174), 70);
  }

  public sfxWaveUp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.12, 'sine', 0.075), i * 80);
    });
  }
}

export const sweetAppleAudio = new SweetAppleAudio();