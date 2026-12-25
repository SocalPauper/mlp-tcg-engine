import { arcadeAudio } from './arcadeAudio';

interface Step16 {
  lead?: number;
  bass?: number;
  kick?: boolean;
  snare?: boolean;
  hat?: boolean;
  accent?: boolean;
}

// 128 BPM-inspired 16th-note groove (4 bars * 16 = 64 steps)
// Bouncy F major -> Dm -> Bb -> C arcade progression
const GROOVE: Step16[] = [
  // Bar 1: F major bounce
  { lead: 698.46, bass: 174.61, kick: true, hat: true, accent: true },
  { hat: true },
  { lead: 880.0, hat: true },
  { bass: 261.63 },
  { lead: 1046.5, snare: true, hat: true },
  { hat: true },
  { lead: 880.0, bass: 174.61, hat: true },
  { lead: 783.99 },
  { lead: 698.46, bass: 174.61, kick: true, hat: true },
  { hat: true },
  { lead: 523.25, hat: true },
  { bass: 261.63 },
  { lead: 587.33, snare: true, hat: true },
  { hat: true },
  { lead: 698.46, bass: 220.0, hat: true },
  { lead: 783.99 },

  // Bar 2: Dm7 sparkle
  { lead: 880.0, bass: 146.83, kick: true, hat: true, accent: true },
  { hat: true },
  { lead: 1046.5, hat: true },
  { bass: 220.0 },
  { lead: 1174.66, snare: true, hat: true },
  { hat: true },
  { lead: 1046.5, bass: 146.83, hat: true },
  { lead: 880.0 },
  { lead: 783.99, bass: 146.83, kick: true, hat: true },
  { hat: true },
  { lead: 698.46, hat: true },
  { bass: 220.0 },
  { lead: 587.33, snare: true, hat: true },
  { hat: true },
  { lead: 698.46, bass: 261.63, hat: true },
  { lead: 880.0 },

  // Bar 3: Bb major lift
  { lead: 932.33, bass: 116.54, kick: true, hat: true, accent: true },
  { hat: true },
  { lead: 1046.5, hat: true },
  { bass: 174.61 },
  { lead: 1174.66, snare: true, hat: true },
  { hat: true },
  { lead: 1396.91, bass: 116.54, hat: true },
  { lead: 1174.66 },
  { lead: 1046.5, bass: 116.54, kick: true, hat: true },
  { hat: true },
  { lead: 932.33, hat: true },
  { bass: 174.61 },
  { lead: 880.0, snare: true, hat: true },
  { hat: true },
  { lead: 932.33, bass: 233.08, hat: true },
  { lead: 1046.5 },

  // Bar 4: C7 turnaround
  { lead: 1046.5, bass: 130.81, kick: true, hat: true, accent: true },
  { hat: true },
  { lead: 1174.66, hat: true },
  { bass: 196.0 },
  { lead: 1318.51, snare: true, hat: true },
  { hat: true },
  { lead: 1046.5, bass: 130.81, hat: true },
  { lead: 932.33 },
  { lead: 880.0, bass: 130.81, kick: true, hat: true },
  { hat: true },
  { lead: 783.99, hat: true },
  { bass: 196.0 },
  { lead: 698.46, snare: true, hat: true },
  { hat: true },
  { lead: 783.99, bass: 261.63, hat: true },
  { lead: 987.77 },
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
      filter.frequency.value = 3200;
      filter.Q.value = 0.7;

      const master = ctx.createGain();
      master.gain.value = 0.36;

      filter.connect(master);
      master.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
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
      this.filter.frequency.setTargetAtTime(isDanger ? 5200 : 3200, this.ctx.currentTime, 0.12);
    }
  }

  private playPluck(freq: number, dur: number, peak: number, accent = false) {
    const audio = this.ensureAudio();
    if (!audio || freq <= 0) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;

    // Slight detune pair gives a classic arcade FM/marimba sparkle
    const detunes = accent ? [-6, 6] : [-3, 3];
    for (const det of detunes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.detune.value = det;

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak * (accent ? 1.15 : 1), t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private playBass(freq: number, dur: number) {
    const audio = this.ensureAudio();
    if (!audio || freq <= 0) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playKick() {
    const audio = this.ensureAudio();
    if (!audio) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);

    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  private playSnare() {
    const audio = this.ensureAudio();
    if (!audio || !this.noise) return;
    const { ctx, bus } = audio;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.danger ? 0.065 : 0.045, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(bus);
    src.start(t);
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
    hp.frequency.value = 7800;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.danger ? 0.022 : 0.012, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);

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
      const s = GROOVE[this.step % GROOVE.length];
      const stepMs = this.danger ? 94 : 117; // ~128 BPM 16ths normally, faster in danger

      if (!arcadeAudio.isMuted()) {
        if (s.lead) this.playPluck(s.lead, (stepMs / 1000) * 1.9, this.danger ? 0.058 : 0.048, s.accent);
        if (s.bass) this.playBass(s.bass, (stepMs / 1000) * 2.1);
        if (s.kick) this.playKick();
        if (s.snare) this.playSnare();
        if (s.hat) this.playHat();
      }

      this.step++;
      this.timer = window.setTimeout(tick, stepMs);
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
    const f = 587.33 + Math.min(combo, 6) * 65;
    this.playPluck(f, 0.11, 0.07, true);
    setTimeout(() => this.playPluck(f * 1.5, 0.13, 0.05), 38);
    if (combo >= 4) {
      setTimeout(() => this.playPluck(f * 2, 0.16, 0.045), 72);
    }
  }

  playBounce() {
    this.playPluck(440, 0.06, 0.035);
  }

  playStageFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 80, 160, 240, 380, 480];
    notes.forEach((n, i) =>
      setTimeout(() => this.playPluck(n, i === notes.length - 1 ? 0.42 : 0.16, 0.075, true), times[i])
    );
  }

  playCreditLost() {
    this.playPluck(440, 0.18, 0.055);
    setTimeout(() => this.playPluck(329.63, 0.34, 0.048), 140);
  }
}

export const spikeBubblePopMusic = new BubbleSynth();