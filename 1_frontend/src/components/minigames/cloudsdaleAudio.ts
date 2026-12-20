// 100% procedural, copyright-free Web Audio 8-bit synth & SFX engine

type MusicMood = 'sky' | 'mystic' | 'finale' | 'boss' | 'none';

const NOTE_FREQS: Record<string, number> = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5,
};

const TRACKS: Record<Exclude<MusicMood, 'none'>, { tempoMs: number; lead: (string | null)[]; bass: (string | null)[] }> = {
  // Bright heroic 8-bit sky theme (Stages 1–2)
  sky: {
    tempoMs: 145,
    lead: ['C5', 'E5', 'G5', 'C6', 'B5', 'G5', 'E5', 'G5', 'F5', 'A5', 'G5', 'F5', 'E5', 'C5', 'D5', null],
    bass: ['C3', null, 'C3', null, 'G3', null, 'G3', null, 'F3', null, 'F3', null, 'G3', null, 'G3', null],
  },
  // Faster, tense adventure theme (Stages 3–4)
  mystic: {
    tempoMs: 135,
    lead: ['A4', 'C5', 'E5', 'A5', 'G5', 'E5', 'D5', 'E5', 'F5', 'D5', 'C5', 'A4', 'B4', 'D5', 'E5', null],
    bass: ['A3', null, 'A3', null, 'E3', null, 'E3', null, 'F3', null, 'D3', null, 'E3', null, 'E3', null],
  },
  // Driving high-energy finale (Stages 5–6)
  finale: {
    tempoMs: 120,
    lead: ['D5', 'F5', 'A5', 'D5', 'A5', 'G5', 'F5', 'E5', 'F5', 'A5', 'C6', 'A5', 'G5', 'E5', 'D5', null],
    bass: ['D3', 'D3', null, 'D3', 'A3', null, 'A3', null, 'F3', 'F3', null, 'F3', 'G3', null, 'A3', null],
  },
  // Intense boss fight loop
  boss: {
    tempoMs: 112,
    lead: ['E5', null, 'E5', 'F5', 'E5', 'D5', 'C5', null, 'G5', null, 'F5', 'E5', 'D5', 'E5', 'B4', null],
    bass: ['E3', 'E3', 'E3', null, 'E3', 'E3', 'D3', null, 'C3', 'C3', 'C3', null, 'B3', null, 'E3', null],
  },
};

class CloudsdaleAudioEngine {
  private ctx: AudioContext | null = null;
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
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
      const leadNote = track.lead[idx];
      const bassNote = track.bass[idx];
      if (leadNote && NOTE_FREQS[leadNote]) {
        this.playTone(NOTE_FREQS[leadNote], 'square', track.tempoMs / 1000 * 0.8, 0.035);
      }
      if (bassNote && NOTE_FREQS[bassNote]) {
        this.playTone(NOTE_FREQS[bassNote], 'triangle', track.tempoMs / 1000 * 0.9, 0.055);
      }
      this.step += 1;
    }, track.tempoMs);
  }

  private playTone(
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

  // --- 8-bit Sound Effects ---
  public sfxCutieMark(): void {
    this.playTone(659.25, 'square', 0.08, 0.06, 987.77);
  }

  public sfxHeart(): void {
    this.playTone(523.25, 'triangle', 0.1, 0.09);
    window.setTimeout(() => this.playTone(783.99, 'triangle', 0.16, 0.09), 70);
  }

  public sfxZap(): void {
    this.playTone(880, 'sawtooth', 0.12, 0.06, 220);
  }

  public sfxPartyCannon(): void {
    this.playTone(220, 'sawtooth', 0.22, 0.09, 60);
    window.setTimeout(() => this.playTone(523.25, 'square', 0.14, 0.06, 1046.5), 60);
  }

  public sfxRainboom(): void {
    this.playTone(329.63, 'square', 0.35, 0.07, 1318.5);
    window.setTimeout(() => this.playTone(440, 'triangle', 0.35, 0.07, 1567.98), 80);
  }

  public sfxBossHit(): void {
    this.playTone(180, 'sawtooth', 0.14, 0.08, 65);
  }

  public sfxDamage(): void {
    this.playTone(160, 'square', 0.22, 0.09, 55);
  }

  public sfxShieldSave(): void {
    this.playTone(740, 'triangle', 0.12, 0.08, 1174.66);
  }

  public sfxStageClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.playTone(n, 'square', 0.16, 0.065), i * 95);
    });
  }

  public sfxVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.playTone(n, 'square', 0.2, 0.07), i * 120);
    });
  }
}

export const gameAudio = new CloudsdaleAudioEngine();