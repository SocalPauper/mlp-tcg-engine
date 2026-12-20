// 4-Channel Procedural 8-bit/16-bit Web Audio Engine
// Inspired by Mega Man X, Super Mario, and MLP: FiM upbeat harmonic phrasing.
// Zero external audio files, 100% copyright-free.

type MusicMood = 'sky' | 'mystic' | 'finale' | 'boss' | 'none';

const NOTE: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
  Eb3: 155.56, Bb2: 116.54, Bb3: 233.08, Bb4: 466.16,
  Ab3: 207.65, Ab4: 415.3,
  Fs3: 185.0, Fs4: 369.99, Fs5: 739.99,
  Gs3: 207.65, Gs4: 415.3, Gs5: 830.61,
  Cs5: 554.37,
};

interface TrackDef {
  tempoMs: number;
  leadType: OscillatorType;
  lead: (string | null)[];
  arp: (string | null)[];
  bass: (string | null)[];
  // K = kick, S = snare, H = hi-hat, B = kick+hat, X = snare+hat
  drums: (string | null)[];
}

// 64 steps = 4 full bars of 16th notes per track
const TRACKS: Record<Exclude<MusicMood, 'none'>, TrackDef> = {
  // Stages 1–2: Upbeat Mario / MLP heroic bounce (C Major: C -> G -> Am -> F)
  sky: {
    tempoMs: 122,
    leadType: 'square',
    lead: [
      'E5', null, 'G5', 'A5', 'G5', null, 'E5', 'C5', 'D5', null, 'E5', 'G5', 'E5', null, null, null,
      'D5', null, 'G5', 'B5', 'A5', null, 'G5', 'D5', 'E5', null, 'F5', 'G5', 'D5', null, null, null,
      'C5', null, 'E5', 'A5', 'G5', null, 'E5', 'C5', 'F5', null, 'A5', 'C6', 'B5', 'A5', 'G5', null,
      'A5', 'G5', 'F5', 'E5', 'D5', null, 'G5', 'B5', 'C6', null, 'G5', 'E5', 'C5', null, null, null,
    ],
    arp: [
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5',
      'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4',
      'A3', 'C4', 'E4', 'A4', 'A3', 'C4', 'E4', 'A4', 'F3', 'A3', 'C4', 'F4', 'F3', 'A3', 'C4', 'F4',
      'F3', 'A3', 'C4', 'F4', 'G3', 'B3', 'D4', 'G4', 'C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'C4', null,
    ],
    bass: [
      'C3', null, 'C2', 'C3', null, 'C3', 'G2', null, 'C3', null, 'C2', 'C3', null, 'G2', 'B2', null,
      'G2', null, 'G3', 'G2', null, 'G2', 'D3', null, 'G2', null, 'G3', 'G2', null, 'A2', 'B2', null,
      'A2', null, 'A3', 'A2', null, 'A2', 'E3', null, 'F2', null, 'F3', 'F2', null, 'F2', 'C3', null,
      'F2', null, 'C3', 'F2', 'G2', null, 'D3', 'G2', 'C3', null, 'G2', 'E2', 'C2', null, null, null,
    ],
    drums: [
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'H', 'H', 'S', 'H', 'H', 'H',
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'H', 'H', 'S', 'H', 'K', 'S',
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'H', 'H', 'S', 'H', 'H', 'H',
      'K', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'B', null, 'S', 'H', 'K', null, 'S', 'S',
    ],
  },

  // Stages 3–4: Mega Man X driving action synth (A Minor: Am -> F -> C -> G -> Am -> Dm -> E)
  mystic: {
    tempoMs: 112,
    leadType: 'sawtooth',
    lead: [
      'A4', 'C5', 'E5', null, 'A5', null, 'G5', 'E5', 'D5', null, 'E5', 'C5', 'A4', null, null, null,
      'F4', 'A4', 'C5', null, 'F5', null, 'E5', 'C5', 'D5', null, 'C5', 'D5', 'E5', null, null, null,
      'C5', 'E5', 'G5', null, 'C6', null, 'B5', 'G5', 'A5', null, 'G5', 'F5', 'E5', null, null, null,
      'D5', 'F5', 'A5', null, 'Gs5', 'E5', 'B4', 'E5', 'A5', null, 'E5', 'C5', 'A4', null, null, null,
    ],
    arp: [
      'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4', 'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4',
      'F3', 'A3', 'C4', 'F4', 'C4', 'A3', 'F3', 'C4', 'G3', 'B3', 'D4', 'G4', 'D4', 'B3', 'G3', 'D4',
      'C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'C4', 'G4', 'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4',
      'D4', 'F4', 'A4', 'D5', 'E4', 'Gs4', 'B4', 'E5', 'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', null,
    ],
    bass: [
      'A2', 'A2', null, 'A2', 'A3', null, 'A2', 'A2', 'A2', 'A2', null, 'A2', 'G2', null, 'A2', null,
      'F2', 'F2', null, 'F2', 'F3', null, 'F2', 'F2', 'G2', 'G2', null, 'G2', 'G3', null, 'G2', null,
      'C3', 'C3', null, 'C3', 'C2', null, 'C3', 'B2', 'A2', 'A2', null, 'A2', 'A3', null, 'G2', null,
      'D3', 'D3', null, 'D3', 'E2', 'E2', 'E3', 'E2', 'A2', null, 'E2', 'C2', 'A2', null, null, null,
    ],
    drums: [
      'K', 'H', 'B', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'B', 'H', 'S', 'H', 'K', 'H',
      'K', 'H', 'B', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'B', 'H', 'S', 'S', 'K', 'H',
      'K', 'H', 'B', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'B', 'H', 'S', 'H', 'K', 'H',
      'K', 'K', 'B', 'H', 'S', 'H', 'X', 'H', 'K', 'H', 'S', 'S', 'B', null, 'S', 'K',
    ],
  },

  // Stages 5–6: High-energy Crystal Empire anthem (D Minor)
  finale: {
    tempoMs: 104,
    leadType: 'sawtooth',
    lead: [
      'D5', null, 'F5', 'A5', 'D6', null, 'C6', 'A5', 'Bb4', null, 'D5', 'F5', 'A5', null, 'G5', 'F5',
      'G5', null, 'Bb4', 'D5', 'G5', null, 'F5', 'E5', 'A5', null, 'E5', 'Cs5', 'A4', null, null, null,
      'D5', null, 'F5', 'A5', 'D6', 'C6', 'Bb4', 'A5', 'C5', null, 'E5', 'G5', 'C6', null, 'Bb4', 'A5',
      'Bb4', 'A5', 'G5', 'F5', 'E5', 'F5', 'G5', 'A5', 'D6', null, 'A5', 'F5', 'D5', null, null, null,
    ],
    arp: [
      'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'Bb3', 'D4', 'F4', 'Bb4', 'Bb3', 'D4', 'F4', 'Bb4',
      'G3', 'Bb3', 'D4', 'G4', 'G3', 'Bb3', 'D4', 'G4', 'A3', 'Cs5', 'E4', 'A4', 'A3', 'E4', 'A4', 'E4',
      'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5',
      'Bb3', 'D4', 'F4', 'Bb4', 'A3', 'E4', 'A4', 'Cs5', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', null,
    ],
    bass: [
      'D3', 'D2', 'D3', 'D2', 'D3', 'D2', 'D3', 'C3', 'Bb2', 'Bb2', 'F3', 'Bb2', 'Bb2', 'F2', 'Bb2', 'C3',
      'G2', 'G2', 'D3', 'G2', 'G2', 'D2', 'G2', 'F2', 'A2', 'A2', 'E3', 'A2', 'A2', 'A2', 'E2', 'G2',
      'D3', 'D2', 'D3', 'D2', 'D3', 'D2', 'D3', 'C3', 'C3', 'C2', 'G2', 'C3', 'C3', 'C2', 'G2', 'Bb2',
      'Bb2', 'Bb2', 'F2', 'Bb2', 'A2', 'A2', 'E2', 'A2', 'D3', null, 'A2', 'F2', 'D2', null, null, null,
    ],
    drums: [
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'K', 'S', 'S', 'X', 'H', 'K', 'H',
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'B', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Intense Mega Man X-style Boss Battle (E Minor)
  boss: {
    tempoMs: 98,
    leadType: 'sawtooth',
    lead: [
      'E5', 'E5', null, 'F5', 'E5', null, 'D5', 'C5', 'B4', 'C5', 'D5', 'E5', 'Fs5', null, 'E5', null,
      'G5', 'G5', null, 'A5', 'G5', null, 'Fs5', 'E5', 'D5', null, 'E5', 'Fs5', 'G5', null, null, null,
      'E5', 'E5', null, 'G5', 'E5', null, 'B5', 'A5', 'G5', null, 'Fs5', 'E5', 'D5', 'C5', 'B4', null,
      'C5', 'B4', 'A4', 'B4', 'C5', 'D5', 'E5', 'Fs5', 'G5', null, 'Fs5', 'E5', 'E5', null, null, null,
    ],
    arp: [
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'Fs4', 'B4', 'Fs4',
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'C4', 'E4', 'G4', 'C5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
    ],
    bass: [
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'D2', 'D2', 'D2', 'D3', 'D2', 'D2', 'D2', 'D3', 'C2',
      'C2', 'C2', 'C3', 'C2', 'C2', 'C2', 'C3', 'B2', 'B2', 'B2', 'B3', 'B2', 'B2', 'B2', 'E2', 'Fs2',
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'E2', 'C2', 'C2', 'C3', 'C2', 'D2', 'D2', 'D3', 'D2',
      'C2', 'C2', 'C3', 'C2', 'B2', 'B2', 'B3', 'B2', 'E2', 'E2', 'B2', 'E2', 'E2', null, null, null,
    ],
    drums: [
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'S', 'S', 'X', 'S', 'X', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'B', 'K', 'X', 'X', 'B', null, 'X', null,
    ],
  },
};

class CloudsdaleAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private mood: MusicMood = 'none';
  private step = 0;
  private timerId: number | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopMusic();
    } else if (this.mood !== 'none') {
      this.startLoop();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.createNoiseBuffer();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setMusicMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    this.step = 0;
    this.stopMusic();
    if (!this.muted && mood !== 'none') {
      this.startLoop();
    }
  }

  public stopMusic(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private startLoop(): void {
    this.stopMusic();
    if (this.mood === 'none') return;
    const track = TRACKS[this.mood];

    this.timerId = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const idx = this.step % track.lead.length;
      const sec = track.tempoMs / 1000;

      // 1. Lead melody (with subtle filter warmth)
      const leadNote = track.lead[idx];
      if (leadNote && NOTE[leadNote]) {
        this.playFilteredTone(NOTE[leadNote], track.leadType, sec * 1.15, 0.036, 2200);
      }

      // 2. Fast SNES-style harmony arpeggio
      const arpNote = track.arp[idx];
      if (arpNote && NOTE[arpNote]) {
        this.playFilteredTone(NOTE[arpNote], 'square', sec * 0.72, 0.016, 1500);
      }

      // 3. Driving bassline
      const bassNote = track.bass[idx];
      if (bassNote && NOTE[bassNote]) {
        this.playFilteredTone(NOTE[bassNote], 'triangle', sec * 0.95, 0.075, 800);
      }

      // 4. Drum kit (Kick / Snare / Hi-hat)
      const drum = track.drums[idx];
      if (drum) {
        if (drum === 'K' || drum === 'B') this.playKick();
        if (drum === 'S' || drum === 'X') this.playSnare();
        if (drum === 'H' || drum === 'B' || drum === 'X') this.playHiHat();
      }

      this.step += 1;
    }, track.tempoMs);
  }

  private playFilteredTone(
    freq: number,
    type: OscillatorType,
    durationSec: number,
    gainPeak: number,
    cutoffHz: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playKick(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private playSnare(): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.09);
  }

  private playHiHat(): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7000, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.025, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.04);
  }

  private playSfxTone(
    freq: number,
    type: OscillatorType,
    durationSec: number,
    gainPeak: number,
    endFreq?: number
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  // --- Retro Sound Effects ---
  public sfxCutieMark(): void {
    this.playSfxTone(659.25, 'square', 0.075, 0.055, 987.77);
  }

  public sfxHeart(): void {
    this.playSfxTone(523.25, 'triangle', 0.09, 0.09);
    window.setTimeout(() => this.playSfxTone(783.99, 'triangle', 0.16, 0.09), 65);
  }

  public sfxZap(): void {
    this.playSfxTone(920, 'sawtooth', 0.11, 0.055, 220);
  }

  public sfxPartyCannon(): void {
    this.playKick();
    this.playSnare();
    this.playSfxTone(220, 'sawtooth', 0.2, 0.08, 60);
    window.setTimeout(() => this.playSfxTone(523.25, 'square', 0.14, 0.055, 1046.5), 60);
  }

  public sfxRainboom(): void {
    this.playSfxTone(329.63, 'square', 0.34, 0.065, 1318.5);
    window.setTimeout(() => this.playSfxTone(440, 'triangle', 0.34, 0.065, 1567.98), 75);
  }

  public sfxBossHit(): void {
    this.playKick();
    this.playSfxTone(180, 'sawtooth', 0.13, 0.075, 65);
  }

  public sfxDamage(): void {
    this.playSnare();
    this.playSfxTone(165, 'square', 0.2, 0.085, 55);
  }

  public sfxShieldSave(): void {
    this.playSfxTone(740, 'triangle', 0.12, 0.08, 1174.66);
  }

  public sfxStageClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.playSfxTone(n, 'square', 0.16, 0.06), i * 95);
    });
  }

  public sfxVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.playSfxTone(n, 'square', 0.2, 0.065), i * 115);
    });
  }
}

export const gameAudio = new CloudsdaleAudioEngine();