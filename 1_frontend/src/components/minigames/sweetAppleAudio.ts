class SweetAppleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private loopTimer: number | null = null;
  private step = 0;
  private activeWave = 1;
  private playing = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.65;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public isMuted() {
    return this.muted;
  }

  public toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.65, this.ctx.currentTime, 0.02);
    }
    if (this.muted) {
      this.stopMusic();
    } else if (this.playing) {
      this.startMusic(this.activeWave);
    }
    return this.muted;
  }

  public setWaveTempo(wave: number) {
    this.activeWave = wave;
  }

  public startMusic(wave = 1) {
    this.activeWave = wave;
    this.playing = true;
    this.stopMusic(false);
    if (this.muted) return;
    this.unlock();

    // 4-bar (64-step) country-arcade progression: Cmaj7 -> Am7 -> Fmaj7 -> G6
    // Uses soft filtered triangle chords + plucked acoustic-style arpeggio + walking bass
    const chords: number[][] = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 329.63], // G6
    ];

    const arpPattern: number[] = [
      0, 2, 1, 3, 2, 1, 0, 2,
      3, 1, 2, 0, 1, 3, 2, -1,
    ];

    const bassPattern: number[][] = [
      [130.81, 0, 164.81, 0, 196.0, 0, 164.81, 0], // C walk
      [110.0, 0, 130.81, 0, 164.81, 0, 196.0, 0],  // A walk
      [87.31, 0, 110.0, 0, 130.81, 0, 174.61, 0],  // F walk
      [98.0, 0, 123.47, 0, 146.83, 0, 196.0, 0],   // G walk
    ];

    const baseStepMs = 175;
    this.step = 0;

    const tick = () => {
      if (!this.playing || this.muted || !this.ctx || !this.masterGain) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const bar = Math.floor(this.step / 16) % 4;
      const beat = this.step % 16;

      // Soft warm pad on beat 0 of each bar
      if (beat === 0) {
        for (const freq of chords[bar]) {
          const pad = this.ctx.createOscillator();
          const padGain = this.ctx.createGain();
          const filter = this.ctx.createBiquadFilter();
          pad.type = 'triangle';
          pad.frequency.setValueAtTime(freq, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(950, now);
          padGain.gain.setValueAtTime(0.0001, now);
          padGain.gain.linearRampToValueAtTime(0.022, now + 0.14);
          padGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.55);
          pad.connect(filter).connect(padGain).connect(this.masterGain);
          pad.start(now);
          pad.stop(now + 2.6);
        }
      }

      // Plucked arpeggio note
      const arpIdx = arpPattern[beat];
      if (arpIdx >= 0) {
        const freq = chords[bar][arpIdx] * (bar === 3 && beat === 14 ? 1.5 : 1);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1800, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
        osc.connect(filter).connect(gain).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.3);
      }

      // Walking bass on eighth notes
      if (beat % 2 === 0) {
        const bFreq = bassPattern[bar][beat / 2];
        if (bFreq > 0) {
          const bass = this.ctx.createOscillator();
          const bassGain = this.ctx.createGain();
          bass.type = 'sine';
          bass.frequency.setValueAtTime(bFreq, now);
          bassGain.gain.setValueAtTime(0.0001, now);
          bassGain.gain.linearRampToValueAtTime(0.07, now + 0.02);
          bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
          bass.connect(bassGain).connect(this.masterGain);
          bass.start(now);
          bass.stop(now + 0.36);
        }
      }

      // Subtle brush tick on off-beats
      if (beat % 4 === 2) {
        const tickOsc = this.ctx.createOscillator();
        const tickGain = this.ctx.createGain();
        tickOsc.type = 'sine';
        tickOsc.frequency.setValueAtTime(1400, now);
        tickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
        tickGain.gain.setValueAtTime(0.014, now);
        tickGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.04);
        tickOsc.connect(tickGain).connect(this.masterGain);
        tickOsc.start(now);
        tickOsc.stop(now + 0.045);
      }

      this.step = (this.step + 1) % 64;
      const waveFactor = Math.max(0.76, 1 - (this.activeWave - 1) * 0.04);
      this.loopTimer = window.setTimeout(tick, Math.round(baseStepMs * waveFactor));
    };

    this.loopTimer = window.setTimeout(tick, 30);
  }

  public stopMusic(markStopped = true) {
    if (markStopped) this.playing = false;
    if (this.loopTimer !== null) {
      window.clearTimeout(this.loopTimer);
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
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public sfxCatch(combo = 1) {
    const semitone = Math.min(12, combo % 13);
    const mult = Math.pow(2, semitone / 12);
    this.tone(440 * mult, 0.085, 'sine', 0.09, 660 * mult);
  }

  public sfxGolden() {
    this.tone(783.99, 0.08, 'sine', 0.1, 1046.5);
    window.setTimeout(() => this.tone(1174.66, 0.14, 'sine', 0.09, 1567.98), 65);
  }

  public sfxMuffin() {
    this.tone(440, 0.08, 'triangle', 0.085, 659.25);
    window.setTimeout(() => this.tone(659.25, 0.11, 'triangle', 0.08, 880), 55);
  }

  public sfxHazard() {
    this.tone(175, 0.2, 'sawtooth', 0.07, 72);
  }

  public sfxAbility() {
    this.tone(392, 0.09, 'triangle', 0.08, 783.99);
    window.setTimeout(() => this.tone(587.33, 0.15, 'sine', 0.09, 1174.66), 70);
  }

  public sfxFrenzy() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.11, 'sine', 0.075), i * 65);
    });
  }

  public sfxWaveUp() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.12, 'triangle', 0.07), i * 85);
    });
  }
}

export const sweetAppleAudio = new SweetAppleAudio();