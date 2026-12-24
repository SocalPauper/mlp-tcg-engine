import { arcadeAudio } from './arcadeAudio';

export interface BubbleSynthStep {
  /** Lead melody frequency in Hz (0 = rest). */
  lead: number;
  /** Secondary bell harmony frequency in Hz (0 = rest). */
  harmony: number;
  /** Low marimba/kalimba bass frequency in Hz (0 = rest). */
  bass: number;
  /** Soft pad chord frequencies in Hz. */
  pad?: number[];
  /** Whether to trigger an airy hi-hat tick. */
  hat?: boolean;
  /** Relative beat length. */
  beats: number;
}

// Peaceful, bell-layered Puzzle-Bobble-inspired motif in a warm major/maj7 feel
export const BUBBLE_THEME_BARS: BubbleSynthStep[] = [
  // Bar 1: Gmaj7 / airy bell intro
  { lead: 783.99, harmony: 587.33, bass: 196.0, pad: [392.0, 493.88, 739.99], hat: true, beats: 1 },
  { lead: 880.0, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 987.77, harmony: 659.25, bass: 293.66, hat: true, beats: 1 },
  { lead: 783.99, harmony: 587.33, bass: 0, beats: 0.5 },
  { lead: 659.25, harmony: 493.88, bass: 196.0, hat: true, beats: 1 },

  // Bar 2: Cmaj9 shimmer
  { lead: 739.99, harmony: 587.33, bass: 164.81, pad: [329.63, 493.88, 659.25], hat: true, beats: 1 },
  { lead: 659.25, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 587.33, harmony: 440.0, bass: 220.0, hat: true, beats: 1 },
  { lead: 659.25, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 783.99, harmony: 587.33, bass: 146.83, hat: true, beats: 1 },

  // Bar 3: Playful turnaround
  { lead: 880.0, harmony: 659.25, bass: 196.0, pad: [392.0, 587.33, 783.99], hat: true, beats: 1 },
  { lead: 1046.5, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 987.77, harmony: 739.99, bass: 246.94, hat: true, beats: 1 },
  { lead: 880.0, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 739.99, harmony: 587.33, bass: 164.81, hat: true, beats: 1 },

  // Bar 4: Gentle resolve with breath
  { lead: 659.25, harmony: 493.88, bass: 220.0, pad: [293.66, 440.0, 659.25], hat: true, beats: 1.5 },
  { lead: 587.33, harmony: 0, bass: 146.83, beats: 1 },
  { lead: 0, harmony: 0, bass: 0, hat: true, beats: 1.5 },
];

export class BubbleSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private stepIdx = 0;
  private playing = false;
  private danger = false;

  private ensureAudio(): { ctx: AudioContext; bus: BiquadFilterNode } | null {
    if (arcadeAudio.isMuted() || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;

      const ctx = new AC();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2500;
      filter.Q.value = 0.7;

      const master = ctx.createGain();
      master.gain.value = 0.55;

      filter.connect(master);
      master.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      }

      this.ctx = ctx;
      this.musicFilter = filter;
      this.masterGain = master;
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return { ctx: this.ctx, bus: this.musicFilter! };
  }

  setDanger(isDanger: boolean) {
    this.danger = isDanger;
    if (this.musicFilter && this.ctx) {
      const targetHz = isDanger ? 4200 : 2500;
      this.musicFilter.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.15);
    }
  }

  private bellNote(
    freq: number,
    durationSec: number,
    peak: number,
    delay = 0,
    detuneCents = 0
  ) {
    const audio = this.ensureAudio();
    if (!audio || freq <= 0) return;
    const { ctx, bus } = audio;
    const t0 = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.detune.setValueAtTime(detuneCents, t0);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, t0);
    overGain.gain.setValueAtTime(0.0001, t0);
    overGain.gain.exponentialRampToValueAtTime(peak * 0.22, t0 + 0.01);
    overGain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.14, durationSec * 0.45));

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    osc.connect(gain);
    overtone.connect(overGain);
    gain.connect(bus);
    overGain.connect(bus);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + durationSec + 0.03);
    overtone.stop(t0 + durationSec + 0.03);
  }

  private padChord(freqs: number[], durationSec: number) {
    const audio = this.ensureAudio();
    if (!audio) return;
    const { ctx, bus } = audio;
    const t0 = ctx.currentTime;

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.022, t0 + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(t0);
      osc.stop(t0 + durationSec + 0.04);
    }
  }

  private softHat() {
    const audio = this.ensureAudio();
    if (!audio || !this.noiseBuffer) return;
    const { ctx, bus } = audio;
    const t0 = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.danger ? 0.035 : 0.018, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(bus);
    src.start(t0);
  }

  startLoop() {
    if (this.playing) return;
    this.playing = true;
    this.stepIdx = 0;

    const beatMsBase = 340;
    const scheduleNext = () => {
      if (!this.playing) return;
      const step = BUBBLE_THEME_BARS[this.stepIdx % BUBBLE_THEME_BARS.length];
      const tempoMult = this.danger ? 1.42 : 1.0;
      const durSec = (step.beats * beatMsBase) / 1000 / tempoMult;

      if (!arcadeAudio.isMuted()) {
        if (step.pad) this.padChord(step.pad, Math.min(1.6, durSec * 2.2));
        if (step.lead) {
          this.bellNote(
            step.lead,
            Math.max(0.28, durSec * 1.15),
            this.danger ? 0.11 : 0.09,
            0,
            -4
          );
          this.bellNote(step.lead, Math.max(0.28, durSec * 1.15), 0.04, 0.012, 5);
        }
        if (step.harmony) {
          this.bellNote(step.harmony, Math.max(0.25, durSec * 0.95), 0.045, 0.02);
        }
        if (step.bass) {
          this.bellNote(step.bass, Math.max(0.22, durSec * 0.8), 0.085);
        }
        if (step.hat) {
          this.softHat();
        }
      }

      this.stepIdx++;
      this.timer = window.setTimeout(scheduleNext, (step.beats * beatMsBase) / tempoMult);
    };

    scheduleNext();
  }

  stopLoop() {
    this.playing = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  playPop(combo = 1) {
    const root = 523.25 + Math.min(combo, 6) * 55;
    this.bellNote(root, 0.16, 0.14, 0);
    this.bellNote(root * 1.5, 0.2, 0.09, 0.055);
  }

  playBounce() {
    this.bellNote(392.0, 0.09, 0.07, 0);
  }

  playStageFanfare() {
    const notes = [587.33, 739.99, 880.0, 1174.66, 987.77, 1174.66];
    const delays = [0, 0.09, 0.18, 0.28, 0.44, 0.56];
    notes.forEach((freq, i) => {
      this.bellNote(freq, i === notes.length - 1 ? 0.55 : 0.22, 0.13, delays[i]);
    });
  }

  playCreditLost() {
    this.bellNote(440, 0.22, 0.09, 0);
    this.bellNote(329.63, 0.38, 0.08, 0.16);
  }
}

export const spikeBubblePopMusic = new BubbleSynth();