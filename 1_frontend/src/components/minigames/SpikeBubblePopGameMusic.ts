import { arcadeAudio } from './arcadeAudio';

export interface BubbleSynthStep {
  lead: number;
  harmony: number;
  bass: number;
  pad?: number[];
  hat?: boolean;
  beats: number;
}

// 12-bar A / B / C phrase structure so it doesn't loop a tiny 4-bar hook
const BUBBLE_THEME_PHRASE: BubbleSynthStep[] = [
  // A1 (Gmaj7)
  { lead: 783.99, harmony: 587.33, bass: 196.0, pad: [392.0, 493.88, 739.99], hat: true, beats: 1 },
  { lead: 987.77, harmony: 0, bass: 0, beats: 0.75 },
  { lead: 880.0, harmony: 659.25, bass: 293.66, hat: true, beats: 0.75 },
  { lead: 783.99, harmony: 587.33, bass: 196.0, beats: 1.5 },

  // A2 (Em9 -> D6)
  { lead: 659.25, harmony: 493.88, bass: 164.81, pad: [329.63, 493.88, 739.99], hat: true, beats: 1 },
  { lead: 739.99, harmony: 0, bass: 246.94, beats: 1 },
  { lead: 587.33, harmony: 440.0, bass: 146.83, hat: true, beats: 1 },
  { lead: 0, harmony: 0, bass: 0, beats: 1 },

  // B1 (Cmaj7 lift)
  { lead: 1046.5, harmony: 659.25, bass: 261.63, pad: [261.63, 392.0, 659.25], hat: true, beats: 1 },
  { lead: 987.77, harmony: 0, bass: 0, beats: 0.5 },
  { lead: 880.0, harmony: 587.33, bass: 220.0, hat: true, beats: 1 },
  { lead: 783.99, harmony: 659.25, bass: 164.81, beats: 1.5 },

  // B2 (Am7 -> B7 resolve)
  { lead: 880.0, harmony: 523.25, bass: 220.0, pad: [220.0, 329.63, 523.25], hat: true, beats: 0.75 },
  { lead: 783.99, harmony: 0, bass: 0, beats: 0.75 },
  { lead: 739.99, harmony: 493.88, bass: 246.94, hat: true, beats: 1 },
  { lead: 659.25, harmony: 587.33, bass: 185.0, beats: 1.5 },

  // C (Playful turnaround)
  { lead: 587.33, harmony: 440.0, bass: 146.83, pad: [293.66, 440.0, 587.33], hat: true, beats: 0.75 },
  { lead: 659.25, harmony: 0, bass: 196.0, beats: 0.75 },
  { lead: 783.99, harmony: 587.33, bass: 293.66, hat: true, beats: 1 },
  { lead: 987.77, harmony: 783.99, bass: 196.0, beats: 1.5 },
];

export class BubbleSynth {
  private ctx: AudioContext | null = null;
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
      filter.frequency.value = 2400;
      filter.Q.value = 0.65;

      const master = ctx.createGain();
      master.gain.value = 0.5;

      filter.connect(master);
      master.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.06);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
      }

      this.ctx = ctx;
      this.musicFilter = filter;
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
      this.musicFilter.frequency.setTargetAtTime(
        isDanger ? 4400 : 2400,
        this.ctx.currentTime,
        0.14
      );
    }
  }

  private bellNote(freq: number, durationSec: number, peak: number, delay = 0, detuneCents = 0) {
    const audio = this.ensureAudio();
    if (!audio || freq <= 0) return;
    const { ctx, bus } = audio;
    const t0 = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.detune.setValueAtTime(detuneCents, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.03);
  }

  private padChord(freqs: number[], durationSec: number) {
    const audio = this.ensureAudio();
    if (!audio) return;
    const { ctx, bus } = audio;
    const t0 = ctx.currentTime;

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.014, t0 + 0.25);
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
    hp.frequency.value = 7000;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.danger ? 0.03 : 0.014, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(bus);
    src.start(t0);
  }

  startLoop() {
    if (this.playing) return;
    this.playing = true;
    this.stepIdx = 0;

    const beatMsBase = 320;
    const scheduleNext = () => {
      if (!this.playing) return;
      const step = BUBBLE_THEME_PHRASE[this.stepIdx % BUBBLE_THEME_PHRASE.length];
      const transpose = this.danger ? 1.059463 : 1.0; // +1 semitone tension in danger
      const tempoMult = this.danger ? 1.38 : 1.0;
      const durSec = (step.beats * beatMsBase) / 1000 / tempoMult;

      if (!arcadeAudio.isMuted()) {
        if (step.pad) {
          this.padChord(
            step.pad.map((f) => f * transpose),
            Math.min(1.8, durSec * 2.4)
          );
        }
        if (step.lead) {
          const f = step.lead * transpose;
          this.bellNote(f, Math.max(0.24, durSec * 1.05), this.danger ? 0.1 : 0.08, 0, -3);
          this.bellNote(f * 2, Math.max(0.12, durSec * 0.45), 0.016, 0.015, 4);
        }
        if (step.harmony) {
          this.bellNote(step.harmony * transpose, Math.max(0.2, durSec * 0.9), 0.035, 0.025);
        }
        if (step.bass) {
          this.bellNote(step.bass * transpose, Math.max(0.18, durSec * 0.75), 0.07);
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
    this.bellNote(root, 0.15, 0.12, 0);
    this.bellNote(root * 1.5, 0.18, 0.07, 0.05);
  }

  playBounce() {
    this.bellNote(392.0, 0.08, 0.06, 0);
  }

  playStageFanfare() {
    const notes = [587.33, 739.99, 880.0, 1174.66, 987.77, 1174.66];
    const delays = [0, 0.09, 0.18, 0.28, 0.44, 0.56];
    notes.forEach((freq, i) => {
      this.bellNote(freq, i === notes.length - 1 ? 0.5 : 0.2, 0.11, delays[i]);
    });
  }

  playCreditLost() {
    this.bellNote(440, 0.2, 0.08, 0);
    this.bellNote(329.63, 0.34, 0.07, 0.16);
  }
}

export const spikeBubblePopMusic = new BubbleSynth();