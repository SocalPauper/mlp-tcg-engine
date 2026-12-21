type ArcadeTrack = 'quiz' | 'silhouette' | 'memory';

interface TrackDef {
  tempoMs: number;
  melody: number[];
  bass: number[];
  wave: OscillatorType;
}

const TRACKS: Record<ArcadeTrack, TrackDef> = {
  // Upbeat, curious game-show pulse
  quiz: {
    tempoMs: 260,
    wave: 'triangle',
    melody: [523.25, 0, 659.25, 587.33, 523.25, 0, 783.99, 659.25],
    bass: [130.81, 130.81, 164.81, 146.83, 130.81, 130.81, 196.0, 164.81],
  },
  // Mysterious, bouncy guessing-game groove
  silhouette: {
    tempoMs: 300,
    wave: 'sine',
    melody: [440.0, 523.25, 0, 493.88, 392.0, 0, 440.0, 329.63],
    bass: [110.0, 110.0, 130.81, 123.47, 98.0, 98.0, 110.0, 82.41],
  },
  // Relaxed, bright concentration chime loop
  memory: {
    tempoMs: 340,
    wave: 'triangle',
    melody: [587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0],
    bass: [146.83, 164.81, 196.0, 146.83, 164.81, 146.83, 130.81, 196.0],
  },
};

class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private muted = false;
  private activeTrack: ArcadeTrack | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem('ec_arcade_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.22;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('ec_arcade_muted', this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.22,
        this.ctx.currentTime,
        0.02
      );
    }
    return this.muted;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ) {
    if (this.muted || freq <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  startMusic(track: ArcadeTrack) {
    this.stopMusic();
    this.unlock();
    this.activeTrack = track;
    this.step = 0;
    const def = TRACKS[track];

    this.timer = window.setInterval(() => {
      if (this.muted || !this.activeTrack) return;
      const idx = this.step % def.melody.length;
      const mFreq = def.melody[idx];
      const bFreq = def.bass[idx];
      if (mFreq > 0) this.playTone(mFreq, (def.tempoMs / 1000) * 0.85, def.wave, 0.26);
      if (bFreq > 0) this.playTone(bFreq, (def.tempoMs / 1000) * 0.75, 'triangle', 0.16);
      this.step++;
    }, def.tempoMs);
  }

  stopMusic() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.activeTrack = null;
  }

  sfxCorrect() {
    this.playTone(587.33, 0.1, 'triangle', 0.4);
    window.setTimeout(() => this.playTone(880, 0.18, 'triangle', 0.42), 70);
  }

  sfxWrong() {
    this.playTone(220, 0.14, 'sawtooth', 0.28);
    window.setTimeout(() => this.playTone(164.81, 0.22, 'sawtooth', 0.3), 90);
  }

  sfxFlip() {
    this.playTone(520, 0.06, 'sine', 0.25);
  }

  sfxMatch() {
    this.playTone(523.25, 0.09, 'triangle', 0.35);
    window.setTimeout(() => this.playTone(659.25, 0.09, 'triangle', 0.35), 60);
    window.setTimeout(() => this.playTone(783.99, 0.16, 'triangle', 0.38), 120);
  }

  sfxGameOver() {
    this.playTone(392, 0.16, 'triangle', 0.36);
    window.setTimeout(() => this.playTone(329.63, 0.16, 'triangle', 0.36), 120);
    window.setTimeout(() => this.playTone(261.63, 0.32, 'triangle', 0.38), 240);
  }
}

export const arcadeAudio = new ArcadeAudio();