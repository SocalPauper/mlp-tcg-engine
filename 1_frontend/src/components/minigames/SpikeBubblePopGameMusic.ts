import { arcadeAudio } from './arcadeAudio';

interface EighthStep {
  lead?: number;
  harmony?: number;
  bass?: number;
  chord?: number[];
  hat?: boolean;
}

// 16-bar bouncy arcade groove in G major with a bright A/B section feel
const GROOVE_STEPS: EighthStep[] = [
  // --- A Section: G - D - Em - C ---
  // Bar 1: G
  { lead: 783.99, harmony: 587.33, bass: 196.0, chord: [392.0, 493.88, 587.33], hat: true },
  { bass: 293.66 },
  { lead: 987.77, bass: 196.0, hat: true },
  { lead: 880.0, bass: 293.66 },
  { lead: 783.99, harmony: 659.25, bass: 196.0, hat: true },
  { bass: 293.66 },
  { lead: 659.25, bass: 196.0, hat: true },
  { lead: 783.99, bass: 293.66 },

  // Bar 2: D
  { lead: 880.0, harmony: 659.25, bass: 146.83, chord: [293.66, 369.99, 587.33], hat: true },
  { bass: 220.0 },
  { lead: 783.99, bass: 146.83, hat: true },
  { lead: 659.25, bass: 220.0 },
  { lead: 587.33, harmony: 493.88, bass: 146.83, hat: true },
  { bass: 220.0 },
  { lead: 659.25, bass: 146.83, hat: true },
  { lead: 739.99, bass: 220.0 },

  // Bar 3: Em
  { lead: 659.25, harmony: 493.88, bass: 164.81, chord: [329.63, 392.0, 493.88], hat: true },
  { bass: 246.94 },
  { lead: 783.99, bass: 164.81, hat: true },
  { lead: 880.0, bass: 246.94 },
  { lead: 987.77, harmony: 783.99, bass: 164.81, hat: true },
  { bass: 246.94 },
  { lead: 880.0, bass: 164.81, hat: true },
  { lead: 783.99, bass: 246.94 },

  // Bar 4: C -> D
  { lead: 1046.5, harmony: 783.99, bass: 130.81, chord: [261.63, 329.63, 392.0], hat: true },
  { bass: 196.0 },
  { lead: 987.77, bass: 130.81, hat: true },
  { lead: 880.0, bass: 196.0 },
  { lead: 783.99, harmony: 587.33, bass: 146.83, chord: [293.66, 369.99, 587.33], hat: true },
  { bass: 220.0 },
  { lead: 659.25, bass: 146.83, hat: true },
  { lead: 739.99, bass: 220.0 },

  // --- B Section: Lift (C - D - Bm - Em - C - D) ---
  // Bar 5: Cmaj7 feel
  { lead: 987.77, harmony: 659.25, bass: 130.81, chord: [261.63, 329.63, 493.88], hat: true },
  { bass: 196.0 },
  { lead: 1046.5, bass: 130.81, hat: true },
  { lead: 987.77, bass: 196.0 },
  { lead: 783.99, harmony: 523.25, bass: 130.81, hat: true },
  { bass: 196.0 },
  { lead: 880.0, bass: 130.81, hat: true },
  { bass: 196.0 },

  // Bar 6: D
  { lead: 1174.66, harmony: 880.0, bass: 146.83, chord: [293.66, 369.99, 587.33], hat: true },
  { bass: 220.0 },
  { lead: 1046.5, bass: 146.83, hat: true },
  { lead: 987.77, bass: 220.0 },
  { lead: 880.0, harmony: 659.25, bass: 146.83, hat: true },
  { bass: 220.0 },
  { lead: 739.99, bass: 146.83, hat: true },
  { lead: 880.0, bass: 220.0 },

  // Bar 7: Bm -> Em
  { lead: 987.77, harmony: 739.99, bass: 123.47, chord: [246.94, 293.66, 369.99], hat: true },
  { bass: 185.0 },
  { lead: 880.0, bass: 123.47, hat: true },
  { lead: 783.99, bass: 185.0 },
  { lead: 659.25, harmony: 493.88, bass: 164.81, chord: [329.63, 392.0, 493.88], hat: true },
  { bass: 246.94 },
  { lead: 783.99, bass: 164.81, hat: true },
  { lead: 880.0, bass: 246.94 },

  // Bar 8: C -> D turnaround
  { lead: 1046.5, harmony: 783.99, bass: 130.81, chord: [261.63, 329.63, 392.0], hat: true },
  { bass: 196.0 },
  { lead: 987.77, bass: 130.81, hat: true },
  { lead: 880.0, bass: 196.0 },
  { lead: 1174.66, harmony: 739.99, bass: 146.83, chord: [293.66, 369.99, 587.33], hat: true },
  { bass: 220.0 },
  { lead: 880.0, bass: 146.83, hat: true },
  { lead: 739.99, bass: 220.0 },
];

class BubbleSynth {
  private ctx: AudioContext | null = null;
  private filter: BiquadFilterNode | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;
  private danger = false;

  private ensureAudio() {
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
      filter.Q.value = 0.6;

      const master = ctx.createGain();
      master.gain.value = 0.42;

      filter.connect(master);
      master.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.04);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.2));
      }

      this.ctx = ctx;
      this.filter = filter;
      this.master = master;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, bus: this.filter! };
  }

  setDanger(isDanger: boolean) {
    this.danger = isDanger;
    if (this.filter && this.ctx) {
      this.filter.frequency.setTargetAtTime(isDanger ? 4200 : 2400, this.ctx.currentTime, 0.12);
    }
  }

  private playNote(freq: number, dur: number, peak: number, type: OscillatorType, delay = 0) {
    const audio = this.ensureAudio();
    if (!audio || freq <= 0) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playChord(freqs: number[], dur: number) {
    const audio = this.ensureAudio();
    if (!audio) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.014, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  private playHat() {
    const audio = this.ensureAudio();
    if (!audio || !this.noise) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.danger ? 0.024 : 0.011, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(bus);
    src.start(t);
  }

  startLoop() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;

    const tick = () => {
      if (!this.playing) return;
      const idx = this.step % GROOVE_STEPS.length;
      const s = GROOVE_STEPS[idx];
      const baseMs = this.danger ? 126 : 172;
      // Slight arcade swing on off-beats
      const swingMs = idx % 2 === 0 ? baseMs * 1.06 : baseMs * 0.94;

      if (!arcadeAudio.isMuted()) {
        if (s.chord) this.playChord(s.chord, (baseMs / 1000) * 6.5);
        if (s.lead) this.playNote(s.lead, (baseMs / 1000) * 1.45, this.danger ? 0.095 : 0.072, 'triangle');
        if (s.harmony) this.playNote(s.harmony, (baseMs / 1000) * 1.8, 0.032, 'sine');
        if (s.bass) this.playNote(s.bass, (baseMs / 1000) * 1.25, 0.068, 'sine');
        if (s.hat) this.playHat();
      }

      this.step++;
      this.timer = window.setTimeout(tick, swingMs);
    };

    tick();
  }

  stopLoop() {
    this.playing = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  playPop(combo = 1) {
    const f = 523.25 + Math.min(combo, 6) * 55;
    this.playNote(f, 0.11, 0.11, 'sine');
    this.playNote(f * 1.5, 0.14, 0.07, 'triangle', 0.04);
    if (combo >= 4) {
      this.playNote(f * 2, 0.18, 0.06, 'sine', 0.075);
    }
  }

  playBounce() {
    this.playNote(392.0, 0.065, 0.055, 'sine');
  }

  playStageFanfare() {
    const notes = [587.33, 783.99, 987.77, 1174.66, 987.77, 1174.66];
    const times = [0, 0.09, 0.18, 0.28, 0.43, 0.55];
    notes.forEach((n, i) =>
      this.playNote(n, i === notes.length - 1 ? 0.45 : 0.18, 0.1, 'triangle', times[i])
    );
  }

  playCreditLost() {
    this.playNote(440, 0.18, 0.075, 'triangle');
    this.playNote(329.63, 0.32, 0.065, 'triangle', 0.15);
  }
}

export const spikeBubblePopMusic = new BubbleSynth();