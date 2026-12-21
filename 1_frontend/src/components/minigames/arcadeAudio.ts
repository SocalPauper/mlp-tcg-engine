type ArcadeTrack = 'quiz' | 'silhouette' | 'memory';

interface TrackDef {
  stepMs: number;
  leadWave: OscillatorType;
  arpWave: OscillatorType;
  bassWave: OscillatorType;
  lead: number[];
  arp: number[];
  bass: number[];
  kick: number[];
  hat: number[];
}

// Note frequencies (Hz)
const _ = 0;
const C3 = 130.81, D3 = 146.83, E3 = 164.81, F3 = 174.61, G3 = 196.0, A3 = 220.0, B3 = 246.94;
const C4 = 261.63, D4 = 293.66, E4 = 329.63, F4 = 349.23, G4 = 392.0, A4 = 440.0, B4 = 493.88;
const C5 = 523.25, D5 = 587.33, E5 = 659.25, F5 = 698.46, G5 = 783.99, A5 = 880.0;

const TRACKS: Record<ArcadeTrack, TrackDef> = {
  // Upbeat, driving game-show synth pop
  quiz: {
    stepMs: 118,
    leadWave: 'square',
    arpWave: 'triangle',
    bassWave: 'sawtooth',
    lead: [
      E5, _, E5, D5, C5, _, G4, _, A4, _, C5, _, D5, _, B4, _,
      E5, _, G5, _, F5, _, E5, D5, C5, _, A4, _, G4, _, _, _,
    ],
    arp: [
      C5, G4, E4, G4, C5, G4, E4, G4, A4, F4, C4, F4, B4, G4, D4, G4,
      C5, G4, E4, G4, D5, A4, F4, A4, C5, G4, E4, G4, G4, D4, B3, D4,
    ],
    bass: [
      C3, _, C3, _, C3, _, C3, _, F3, _, F3, _, G3, _, G3, _,
      C3, _, C3, _, D3, _, D3, _, A3, _, A3, _, G3, _, B3, _,
    ],
    kick: [
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0,
    ],
    hat: [
      0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1,
      0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1,
    ],
  },

  // Bouncy, playful mystery groove
  silhouette: {
    stepMs: 134,
    leadWave: 'triangle',
    arpWave: 'sine',
    bassWave: 'triangle',
    lead: [
      A4, _, C5, _, B4, _, E4, _, A4, _, D5, _, C5, _, B4, _,
      G4, _, B4, _, A4, _, E4, _, F4, _, A4, _, G4, _, E4, _,
    ],
    arp: [
      E4, A4, C5, A4, E4, G4, B4, G4, E4, A4, C5, A4, D4, G4, B4, G4,
      E4, G4, B4, G4, C4, E4, A4, E4, C4, F4, A4, F4, E4, G4, B4, _,
    ],
    bass: [
      A3, _, _, A3, G3, _, _, G3, F3, _, _, F3, E3, _, _, E3,
      G3, _, _, G3, A3, _, _, A3, F3, _, _, F3, E3, _, B3, _,
    ],
    kick: [
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0,
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0,
    ],
    hat: [
      0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1,
      0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0,
    ],
  },

  // Warm, dreamy starlight concentration loop
  memory: {
    stepMs: 148,
    leadWave: 'sine',
    arpWave: 'triangle',
    bassWave: 'sine',
    lead: [
      G4, _, B4, _, D5, _, _, B4, C5, _, E5, _, D5, _, _, _,
      A4, _, C5, _, E5, _, _, D5, B4, _, A4, _, G4, _, _, _,
    ],
    arp: [
      G4, D4, B3, D4, G4, D4, B3, D4, C5, G4, E4, G4, D5, A4, F4, A4,
      A4, E4, C4, E4, A4, E4, C4, E4, G4, D4, B3, D4, G4, D4, B3, _,
    ],
    bass: [
      G3, _, _, _, G3, _, _, _, C3, _, _, _, D3, _, _, _,
      A3, _, _, _, A3, _, _, _, D3, _, _, _, G3, _, _, _,
    ],
    kick: [
      1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0,
      1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0,
    ],
    hat: [
      0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0,
    ],
  },
};

class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.24;
      this.masterGain.connect(this.ctx.destination);

      // Pre-build a short white-noise buffer for crisp hi-hats
      const bufSize = Math.floor(this.ctx.sampleRate * 0.08);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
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
        this.muted ? 0 : 0.24,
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
    volume: number,
    cutoffHz?: number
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
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    if (cutoffHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoffHz, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playKick() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playHat() {
    if (this.muted || !this.noiseBuffer) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.05);
  }

  startMusic(track: ArcadeTrack) {
    this.stopMusic();
    this.unlock();
    this.activeTrack = track;
    this.step = 0;
    const def = TRACKS[track];

    this.timer = window.setInterval(() => {
      if (this.muted || !this.activeTrack) return;
      const i = this.step % def.lead.length;
      const stepSec = def.stepMs / 1000;

      if (def.lead[i] > 0) {
        this.playTone(def.lead[i], stepSec * 1.6, def.leadWave, 0.2, 2400);
      }
      if (def.arp[i] > 0) {
        this.playTone(def.arp[i], stepSec * 0.9, def.arpWave, 0.1, 2000);
      }
      if (def.bass[i] > 0) {
        this.playTone(def.bass[i], stepSec * 1.5, def.bassWave, 0.18, 900);
      }
      if (def.kick[i]) this.playKick();
      if (def.hat[i]) this.playHat();

      this.step++;
    }, def.stepMs);
  }

  stopMusic() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.activeTrack = null;
  }

  sfxCorrect() {
    this.playTone(587.33, 0.09, 'triangle', 0.36);
    window.setTimeout(() => this.playTone(880, 0.16, 'triangle', 0.38), 65);
  }

  sfxWrong() {
    this.playTone(220, 0.12, 'sawtooth', 0.24, 1200);
    window.setTimeout(() => this.playTone(164.81, 0.2, 'sawtooth', 0.26, 900), 85);
  }

  sfxFlip() {
    this.playTone(540, 0.055, 'sine', 0.24);
  }

  sfxMatch() {
    this.playTone(523.25, 0.08, 'triangle', 0.32);
    window.setTimeout(() => this.playTone(659.25, 0.08, 'triangle', 0.32), 55);
    window.setTimeout(() => this.playTone(783.99, 0.16, 'triangle', 0.36), 110);
  }

  sfxGameOver() {
    this.playTone(392, 0.15, 'triangle', 0.32);
    window.setTimeout(() => this.playTone(329.63, 0.15, 'triangle', 0.32), 115);
    window.setTimeout(() => this.playTone(261.63, 0.3, 'triangle', 0.36), 230);
  }
}

export const arcadeAudio = new ArcadeAudio();