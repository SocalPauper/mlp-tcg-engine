// 4-Channel Procedural 16-bit Web Audio Engine
// Unique thematic track for every single stage + dedicated Boss & Rainboom (Star) themes.
// Zero external audio files, 100% copyright-free.

export type MusicMood =
  | 'cloudsdale'
  | 'sweet_apple_acres'
  | 'ponyville'
  | 'everfree_forest'
  | 'canterlot'
  | 'crystal_empire'
  | 'rainboom'
  | 'boss_early'
  | 'boss_chaos'
  | 'boss_final'
  | 'boss_sombra'
  | 'victory'
  | 'none';

const NOTE: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, F6: 1396.91, G6: 1567.98,
  Bb2: 116.54, Bb3: 233.08, Bb4: 466.16, Bb5: 932.33,
  Eb3: 155.56, Eb4: 311.13, Eb5: 622.25,
  Ab2: 103.83, Ab3: 207.65, Ab4: 415.3, Ab5: 830.61,
  Fs2: 92.5, Fs3: 185.0, Fs4: 369.99, Fs5: 739.99,
  Gs2: 103.83, Gs3: 207.65, Gs4: 415.3, Gs5: 830.61,
  Cs3: 138.59, Cs4: 277.18, Cs5: 554.37, Cs6: 1108.73,
};

interface TrackDef {
  tempoMs: number;
  leadType: OscillatorType;
  leadCutoff: number;
  arpGain: number;
  lead: (string | null)[];
  arp: (string | null)[];
  bass: (string | null)[];
  drums: (string | null)[];
}

const TRACKS: Record<Exclude<MusicMood, 'none'>, TrackDef> = {
  // Stage 1: Cloudsdale — Soaring, breezy sky-rock theme (E Minor / G Major)
  cloudsdale: {
    tempoMs: 108,
    leadType: 'sawtooth',
    leadCutoff: 2400,
    arpGain: 0.011,
    lead: [
      'E5', null, 'B4', 'E5', 'Fs5', null, 'G5', null, 'Fs5', 'E5', 'D5', null, 'B4', null, null, null,
      'C5', null, 'G4', 'C5', 'D5', null, 'E5', null, 'D5', 'C5', 'B4', null, 'A4', null, null, null,
      'G5', null, 'B5', 'G5', 'Fs5', null, 'A5', 'Fs5', 'E5', null, 'G5', 'E5', 'D5', null, 'B4', null,
      'C5', null, 'E5', 'G5', 'A5', null, 'B5', 'A5', 'G5', 'Fs5', 'E5', 'B4', 'E5', null, null, null,
    ],
    arp: [
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'A3', 'C4', 'E4', 'A4', 'A3', 'C4', 'E4', 'A4',
      'G3', 'B3', 'D4', 'G4', 'D4', 'Fs4', 'A4', 'D5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'A3', 'C4', 'E4', 'A4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
    ],
    bass: [
      'E2', 'E2', 'E3', 'E2', null, 'E2', 'G2', 'A2', 'D2', 'D2', 'D3', 'D2', null, 'D2', 'Fs2', 'G2',
      'C2', 'C2', 'C3', 'C2', null, 'C2', 'E2', 'G2', 'A2', 'A2', 'A3', 'A2', null, 'A2', 'B2', 'D3',
      'G2', 'G2', 'G3', 'G2', 'Fs2', 'Fs2', 'D3', 'Fs2', 'E2', 'E2', 'E3', 'E2', 'D2', 'D2', 'A2', 'D2',
      'C2', 'C2', 'C3', 'C2', 'A2', 'A2', 'E3', 'A2', 'E2', null, 'B2', 'G2', 'E2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Stage 2: Sweet Apple Acres — Upbeat country-arcade barn dance bounce (G Major)
  sweet_apple_acres: {
    tempoMs: 118,
    leadType: 'square',
    leadCutoff: 2000,
    arpGain: 0.009,
    lead: [
      'G5', 'D5', 'B4', 'D5', 'G5', null, 'A5', 'G5', 'E5', 'C5', 'G4', 'C5', 'E5', null, 'D5', null,
      'D5', 'Fs5', 'A5', 'G5', 'Fs5', null, 'E5', 'D5', 'G5', null, 'B5', 'A5', 'G5', null, null, null,
      'C5', 'E5', 'G5', 'E5', 'C5', null, 'D5', 'E5', 'G4', 'B4', 'D5', 'B4', 'G4', null, 'A4', 'B4',
      'A4', 'D5', 'Fs5', 'A5', 'G5', 'Fs5', 'E5', 'D5', 'G5', null, 'D5', 'B4', 'G4', null, null, null,
    ],
    arp: [
      'G3', null, 'B3', 'D4', 'G3', null, 'B3', 'D4', 'C4', null, 'E4', 'G4', 'C4', null, 'E4', 'G4',
      'D4', null, 'Fs4', 'A4', 'D4', null, 'Fs4', 'A4', 'G3', null, 'B3', 'D4', 'G3', null, 'B3', 'D4',
      'C4', null, 'E4', 'G4', 'C4', null, 'E4', 'G4', 'G3', null, 'B3', 'D4', 'G3', null, 'B3', 'D4',
      'D4', null, 'Fs4', 'A4', 'D4', null, 'Fs4', 'A4', 'G3', null, 'D4', 'B3', 'G3', null, null, null,
    ],
    bass: [
      'G2', null, 'D3', null, 'G2', null, 'D3', null, 'C3', null, 'G2', null, 'C3', null, 'G2', null,
      'D3', null, 'A2', null, 'D3', null, 'A2', null, 'G2', null, 'D3', 'B2', 'G2', null, 'A2', 'B2',
      'C3', null, 'G2', null, 'C3', null, 'G2', null, 'G2', null, 'D3', null, 'G2', null, 'B2', null,
      'D3', null, 'A2', null, 'D3', null, 'Fs2', 'A2', 'G2', null, 'D2', 'B2', 'G2', null, null, null,
    ],
    drums: [
      'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'S',
      'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'K', 'S', 'H',
      'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'S',
      'K', 'H', 'S', 'H', 'K', 'S', 'K', 'S', 'C', null, 'S', 'H', 'K', null, null, null,
    ],
  },

  // Stage 3: Ponyville — Cheerful, bouncy pop-platformer groove (F Major)
  ponyville: {
    tempoMs: 112,
    leadType: 'square',
    leadCutoff: 2600,
    arpGain: 0.012,
    lead: [
      'F5', null, 'A5', 'C6', 'Bb5', 'A5', 'G5', null, 'C5', null, 'E5', 'G5', 'A5', 'G5', 'F5', null,
      'D5', null, 'F5', 'Bb5', 'A5', 'G5', 'F5', 'E5', 'G5', null, 'C5', 'E5', 'G5', null, null, null,
      'A5', 'G5', 'F5', 'A5', 'C6', null, 'Bb5', 'A5', 'G5', 'F5', 'E5', 'G5', 'Bb5', null, 'A5', 'G5',
      'F5', 'G5', 'A5', 'Bb5', 'C6', 'Bb5', 'A5', 'G5', 'F5', null, 'C5', 'A4', 'F4', null, null, null,
    ],
    arp: [
      'F4', 'A4', 'C5', 'F4', 'F4', 'A4', 'C5', 'F4', 'C4', 'E4', 'G4', 'C4', 'C4', 'E4', 'G4', 'C4',
      'Bb3', 'D4', 'F4', 'Bb3', 'Bb3', 'D4', 'F4', 'Bb3', 'C4', 'E4', 'G4', 'C4', 'C4', 'E4', 'G4', 'C4',
      'F4', 'A4', 'C5', 'F4', 'F4', 'A4', 'C5', 'F4', 'C4', 'E4', 'G4', 'C4', 'C4', 'E4', 'G4', 'C4',
      'Bb3', 'D4', 'F4', 'Bb3', 'C4', 'E4', 'G4', 'C4', 'F4', 'A4', 'C5', 'A4', 'F4', null, null, null,
    ],
    bass: [
      'F2', 'F2', 'F3', null, 'F2', 'C3', 'F2', null, 'C2', 'C2', 'C3', null, 'C2', 'G2', 'C2', null,
      'Bb2', 'Bb2', 'F3', null, 'Bb2', 'F2', 'Bb2', null, 'C2', 'C2', 'G2', 'C2', 'E2', 'G2', 'C3', null,
      'F2', 'F2', 'C3', 'F2', 'F2', 'F3', 'C3', 'F2', 'C2', 'C2', 'G2', 'C2', 'C2', 'C3', 'G2', 'C2',
      'Bb2', 'Bb2', 'F2', 'Bb2', 'C2', 'C2', 'G2', 'C2', 'F2', null, 'C2', 'A2', 'F2', null, null, null,
    ],
    drums: [
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H',
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'S', 'S', 'K', 'H', 'S', 'S',
      'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H', 'K', 'H', 'H', 'H', 'S', 'H', 'K', 'H',
      'K', 'K', 'S', 'H', 'K', 'K', 'S', 'S', 'C', null, 'S', 'H', 'K', null, null, null,
    ],
  },

  // Stage 4: Everfree Forest — Spooky stalking harmonic-minor pulse (D Minor)
  everfree_forest: {
    tempoMs: 122,
    leadType: 'sawtooth',
    leadCutoff: 1450,
    arpGain: 0.013,
    lead: [
      'D5', null, 'F5', 'E5', 'D5', null, 'Cs5', 'D5', 'Bb4', null, 'A4', 'G4', 'A4', null, null, null,
      'D5', null, 'F5', 'G5', 'Ab4', null, 'G4', 'F4', 'E4', null, 'G4', 'Bb4', 'A4', null, null, null,
      'F5', null, 'E5', 'D5', 'Cs5', null, 'E5', 'A5', 'G5', null, 'F5', 'E5', 'D5', null, null, null,
      'Bb4', null, 'A4', 'G4', 'F4', 'E4', 'D4', 'Cs4', 'D4', null, 'A4', 'F4', 'D4', null, null, null,
    ],
    arp: [
      'D4', 'F4', 'A4', 'F4', 'D4', 'F4', 'A4', 'F4', 'Bb3', 'D4', 'F4', 'D4', 'A3', 'Cs4', 'E4', 'Cs4',
      'D4', 'F4', 'A4', 'F4', 'Ab3', 'C4', 'Eb4', 'C4', 'G3', 'Bb3', 'D4', 'Bb3', 'A3', 'Cs4', 'E4', 'Cs4',
      'D4', 'F4', 'A4', 'F4', 'A3', 'Cs4', 'E4', 'Cs4', 'G3', 'Bb3', 'D4', 'Bb3', 'D4', 'F4', 'A4', 'F4',
      'Bb3', 'D4', 'F4', 'D4', 'A3', 'Cs4', 'E4', 'Cs4', 'D4', 'F4', 'A4', 'F4', 'D4', null, null, null,
    ],
    bass: [
      'D2', null, 'D2', null, 'D2', 'F2', 'E2', null, 'Bb2', null, 'Bb2', null, 'A2', null, 'Cs3', null,
      'D2', null, 'D2', null, 'Ab2', null, 'G2', null, 'G2', null, 'G2', null, 'A2', null, 'A2', 'G2',
      'D2', null, 'D2', null, 'A2', null, 'A2', null, 'G2', null, 'G2', null, 'D2', null, 'F2', null,
      'Bb2', null, 'Bb2', null, 'A2', null, 'A2', 'Cs3', 'D2', null, 'A2', 'F2', 'D2', null, null, null,
    ],
    drums: [
      'K', null, 'H', null, 'S', null, 'H', 'K', 'K', null, 'H', null, 'S', null, 'H', null,
      'K', null, 'H', null, 'S', null, 'H', 'K', 'K', null, 'H', 'S', 'S', 'H', 'K', null,
      'K', null, 'H', null, 'S', null, 'H', 'K', 'K', null, 'H', null, 'S', null, 'H', null,
      'K', 'K', 'S', null, 'K', 'K', 'S', 'S', 'C', null, 'S', null, 'K', null, null, null,
    ],
  },

  // Stage 5: Canterlot — Regal brassy fanfare anthem (C Minor)
  canterlot: {
    tempoMs: 104,
    leadType: 'sawtooth',
    leadCutoff: 2300,
    arpGain: 0.012,
    lead: [
      'C5', 'C5', null, 'G5', 'Eb5', null, 'D5', 'C5', 'Ab4', null, 'C5', 'Eb5', 'G5', null, 'F5', 'Eb5',
      'D5', 'D5', null, 'G5', 'F5', 'Eb5', 'D5', 'C5', 'B4', null, 'D5', 'F5', 'G5', null, null, null,
      'C5', 'C5', null, 'Eb5', 'G5', null, 'C6', 'Bb5', 'Ab5', null, 'G5', 'F5', 'Eb5', 'D5', 'C5', null,
      'F5', 'Eb5', 'D5', 'C5', 'B4', 'C5', 'D5', 'G5', 'C6', null, 'G5', 'Eb5', 'C5', null, null, null,
    ],
    arp: [
      'C4', 'Eb4', 'G4', 'C5', 'C4', 'Eb4', 'G4', 'C5', 'Ab3', 'C4', 'Eb4', 'Ab4', 'Ab3', 'C4', 'Eb4', 'Ab4',
      'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4',
      'C4', 'Eb4', 'G4', 'C5', 'C4', 'Eb4', 'G4', 'C5', 'Ab3', 'C4', 'Eb4', 'Ab4', 'F3', 'Ab3', 'C4', 'F4',
      'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4', 'C4', 'Eb4', 'G4', 'C5', 'G4', 'Eb4', 'C4', null,
    ],
    bass: [
      'C3', 'C2', 'C3', 'C2', 'C3', 'C2', 'C3', 'Bb2', 'Ab2', 'Ab2', 'Eb3', 'Ab2', 'Ab2', 'Eb2', 'Ab2', 'Bb2',
      'G2', 'G2', 'D3', 'G2', 'G2', 'D2', 'G2', 'F2', 'G2', 'G2', 'D3', 'G2', 'G2', 'G2', 'B2', 'D3',
      'C3', 'C2', 'C3', 'C2', 'C3', 'C2', 'C3', 'Bb2', 'Ab2', 'Ab2', 'Eb3', 'Ab2', 'F2', 'F2', 'C3', 'F2',
      'G2', 'G2', 'D3', 'G2', 'G2', 'G2', 'B2', 'D3', 'C3', null, 'G2', 'Eb2', 'C2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'K', 'S', 'S', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Stage 6: Crystal Empire — Shimmering high-speed crystal finale (F# Minor / A Major)
  crystal_empire: {
    tempoMs: 98,
    leadType: 'sawtooth',
    leadCutoff: 2800,
    arpGain: 0.014,
    lead: [
      'Fs5', null, 'A5', 'Cs6', 'Fs6' in NOTE ? 'Fs6' : 'E6', null, 'Cs6', 'A5', 'D5', null, 'Fs5', 'A5', 'D6', null, 'Cs6', 'B5',
      'A5', null, 'Cs6', 'E6', 'D6', null, 'Cs6', 'B5', 'Cs6', null, 'A5', 'Fs5', 'Cs5', null, null, null,
      'Fs5', null, 'A5', 'Cs6', 'B5', 'A5', 'Gs5', 'Fs5', 'E5', null, 'Gs5', 'B5', 'E6', null, 'Cs6', 'B5',
      'D5', 'E5', 'Fs5', 'A5', 'Gs5', 'Fs5', 'E5', 'Cs5', 'Fs5', null, 'Cs5', 'A4', 'Fs4', null, null, null,
    ],
    arp: [
      'Fs4', 'A4', 'Cs5', 'Fs4', 'Fs4', 'A4', 'Cs5', 'Fs4', 'D4', 'Fs4', 'A4', 'D4', 'D4', 'Fs4', 'A4', 'D4',
      'A3', 'Cs4', 'E4', 'A3', 'A3', 'Cs4', 'E4', 'A3', 'Cs4', 'E4', 'Gs4', 'Cs4', 'Cs4', 'E4', 'Gs4', 'Cs4',
      'Fs4', 'A4', 'Cs5', 'Fs4', 'Fs4', 'A4', 'Cs5', 'Fs4', 'E4', 'Gs4', 'B4', 'E4', 'E4', 'Gs4', 'B4', 'E4',
      'D4', 'Fs4', 'A4', 'D4', 'Cs4', 'E4', 'Gs4', 'Cs4', 'Fs4', 'A4', 'Cs5', 'A4', 'Fs4', null, null, null,
    ],
    bass: [
      'Fs2', 'Fs2', 'Cs3', 'Fs2', 'Fs2', 'Fs2', 'Cs3', 'Fs2', 'D2', 'D2', 'A2', 'D2', 'D2', 'D2', 'A2', 'D2',
      'A2', 'A2', 'E3', 'A2', 'A2', 'A2', 'E3', 'A2', 'Cs3', 'Cs3', 'Gs2', 'Cs3', 'Cs3', 'Cs3', 'Gs2', 'E2',
      'Fs2', 'Fs2', 'Cs3', 'Fs2', 'Fs2', 'Fs2', 'Cs3', 'Fs2', 'E2', 'E2', 'B2', 'E2', 'E2', 'E2', 'B2', 'E2',
      'D2', 'D2', 'A2', 'D2', 'Cs3', 'Cs3', 'Gs2', 'Cs3', 'Fs2', null, 'Cs2', 'A2', 'Fs2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'K', 'S', 'S', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

// SONIC RAINBOOM: Fast, heroic MLP-inspired power-up riff (D Major -> G -> A -> D)
  rainboom: {
    tempoMs: 82,
    leadType: 'sawtooth',
    leadCutoff: 3100,
    arpGain: 0.014,
    lead: [
      // Phrase 1: Rising heroic fanfare hook
      'A5', 'D6', 'A5', 'Fs5', 'D5', null, 'E5', 'Fs5', 'G5', 'A5', 'B5', 'A5', 'G5', 'Fs5', 'E5', null,
      // Phrase 2: Bouncy triumphant climb
      'A5', 'B5', 'Cs6', 'D6', 'Cs6', 'B5', 'A5', null, 'B5', 'G5', 'D6', 'B5', 'A5', null, null, null,
      // Phrase 3: Octave-soaring chorus lift
      'D6', null, 'A5', 'Fs5', 'D5', null, 'A5', 'D6', 'E6', 'D6', 'Cs6', 'B5', 'A5', null, 'Fs5', 'A5',
      // Phrase 4: Snappy turnaround back to the top
      'B5', 'G5', 'D6', 'B5', 'Cs6', 'A5', 'E6', 'Cs6', 'D6', null, 'A5', 'Fs5', 'D5', null, 'A5', null,
    ],
    arp: [
      'D5', 'Fs5', 'A5', 'D6', 'D5', 'Fs5', 'A5', 'D6', 'G4', 'B4', 'D5', 'G5', 'A4', 'Cs5', 'E5', 'A5',
      'D5', 'Fs5', 'A5', 'D6', 'D5', 'Fs5', 'A5', 'D6', 'G4', 'B4', 'D5', 'G5', 'D5', 'Fs5', 'A5', 'D6',
      'D5', 'Fs5', 'A5', 'D6', 'D5', 'Fs5', 'A5', 'D6', 'A4', 'Cs5', 'E5', 'A5', 'A4', 'Cs5', 'E5', 'A5',
      'G4', 'B4', 'D5', 'G5', 'A4', 'Cs5', 'E5', 'A5', 'D5', 'Fs5', 'A5', 'D6', 'A5', 'Fs5', 'D5', null,
    ],
    bass: [
      'D3', 'D3', 'D4', 'D3', 'D3', 'D3', 'D4', 'D3', 'G2', 'G3', 'G2', 'G3', 'A2', 'A3', 'A2', 'A3',
      'D3', 'D3', 'D4', 'D3', 'Fs2', 'Fs3', 'Fs2', 'Fs3', 'G2', 'G3', 'G2', 'G3', 'D3', 'D3', 'A2', 'Cs3',
      'D3', 'D3', 'D4', 'D3', 'D3', 'D3', 'D4', 'D3', 'A2', 'A3', 'A2', 'A3', 'A2', 'A3', 'Cs3', 'E3',
      'G2', 'G3', 'G2', 'G3', 'A2', 'A3', 'A2', 'A3', 'D3', null, 'A2', 'Fs2', 'D2', null, 'A2', null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'B', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'S', 'B', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'B', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'S', 'B', null, 'S', 'S',
    ],
  },

// Stages 1–2 Bosses (Bugbear, Tirek): Scrappy E Minor action battle
  boss_early: {
    tempoMs: 94,
    leadType: 'sawtooth',
    leadCutoff: 2550,
    arpGain: 0.011,
    lead: [
      'E5', 'E5', null, 'F5', 'E5', null, 'D5', 'C5', 'B4', 'C5', 'D5', 'E5', 'Fs5', null, 'E5', null,
      'G5', 'G5', null, 'A5', 'G5', null, 'Fs5', 'E5', 'D5', null, 'E5', 'Fs5', 'G5', null, null, null,
      'B5', null, 'G5', 'E5', 'B5', null, 'A5', 'G5', 'Fs5', null, 'D5', 'B4', 'Fs5', null, 'E5', 'D5',
      'C5', 'B4', 'A4', 'B4', 'C5', 'D5', 'E5', 'Fs5', 'G5', null, 'Fs5', 'E5', 'E5', null, null, null,
    ],
    arp: [
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'Fs4', 'B4', 'Fs4',
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'D4', 'Fs4', 'B4',
      'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
    ],
    bass: [
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'D2', 'D2', 'D2', 'D3', 'D2', 'D2', 'D2', 'D3', 'C2',
      'C2', 'C2', 'C3', 'C2', 'C2', 'C2', 'C3', 'B2', 'B2', 'B2', 'B3', 'B2', 'B2', 'B2', 'E2', 'Fs2',
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'E2', 'B2', 'B2', 'B3', 'B2', 'B2', 'B2', 'B3', 'B2',
      'C2', 'C2', 'C3', 'C2', 'B2', 'B2', 'B3', 'B2', 'E2', 'E2', 'B2', 'E2', 'E2', null, null, null,
    ],
    drums: [
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'S', 'S', 'X', 'S', 'X', 'S',
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'X', 'B', null, 'X', null,
    ],
  },

  // Stages 3–4 Bosses (Discord, Nightmare Moon): Ominous A Harmonic Minor tension
  boss_chaos: {
    tempoMs: 98,
    leadType: 'sawtooth',
    leadCutoff: 1950,
    arpGain: 0.013,
    lead: [
      'A4', null, 'Gs4', 'A4', 'C5', null, 'Eb5', null, 'D5', 'C5', 'B4', null, 'Gs4', null, null, null,
      'E5', null, 'F5', 'E5', 'D5', 'C5', 'B4', 'Gs4', 'A4', null, 'E5', 'Gs5', 'A5', null, null, null,
      'C5', null, 'B4', 'C5', 'F5', null, 'E5', null, 'D5', 'C5', 'B4', 'Gs4', 'E4', null, null, null,
      'A5', 'Gs5', 'F5', 'E5', 'D5', 'C5', 'B4', 'Gs4', 'A4', null, 'E4', 'A4', 'E5', null, null, null,
    ],
    arp: [
      'A3', 'C4', 'E4', 'A4', 'Gs3', 'B3', 'D4', 'E4', 'A3', 'C4', 'Eb4', 'A4', 'E3', 'Gs3', 'B3', 'E4',
      'F3', 'A3', 'C4', 'F4', 'D3', 'F3', 'A3', 'D4', 'E3', 'Gs3', 'B3', 'E4', 'E3', 'Gs3', 'B3', 'E4',
      'A3', 'C4', 'E4', 'A4', 'F3', 'A3', 'C4', 'F4', 'D3', 'F3', 'A3', 'D4', 'E3', 'Gs3', 'B3', 'E4',
      'F3', 'A3', 'C4', 'F4', 'E3', 'Gs3', 'B3', 'E4', 'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', null,
    ],
    bass: [
      'A2', 'A2', 'E2', 'A2', 'Gs2', 'Gs2', 'E2', 'Gs2', 'A2', 'A2', 'Eb3', 'A2', 'E2', 'E2', 'Gs2', 'B2',
      'F2', 'F2', 'C3', 'F2', 'D2', 'D2', 'A2', 'D2', 'E2', 'E2', 'B2', 'E2', 'E2', 'Gs2', 'B2', 'E3',
      'A2', 'A2', 'E2', 'A2', 'F2', 'F2', 'C3', 'F2', 'D2', 'D2', 'A2', 'D2', 'E2', 'E2', 'B2', 'E2',
      'F2', 'F2', 'C3', 'F2', 'E2', 'E2', 'Gs2', 'B2', 'A2', null, 'E2', 'C2', 'A2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'K', 'X', 'H', 'S', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'K', 'X', 'H', 'S', 'S', 'X', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'K', 'X', 'H', 'S', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Stages 5–6 Bosses (Chrysalis, King Sombra): Castlevania-style gothic organ finale (D Harmonic Minor)
  boss_final: {
    tempoMs: 90,
    leadType: 'sawtooth',
    leadCutoff: 2900,
    arpGain: 0.015,
    lead: [
      // Neoclassical descending gothic hook
      'D5', null, 'F5', 'A5', 'Bb5', 'A5', 'Gs5', 'A5', 'D6', null, 'Cs6', 'D6', 'A5', null, 'F5', 'D5',
      'G5', null, 'Bb5', 'D6', 'Cs6', 'Bb5', 'A5', 'G5', 'A5', null, 'E5', 'Cs5', 'A4', null, null, null,
      // Dramatic organ climb
      'D5', 'E5', 'F5', 'G5', 'A5', 'Bb5', 'Cs6', 'D6', 'Bb5', null, 'G5', 'E5', 'Cs5', null, 'A4', null,
      'D6', 'Cs6', 'Bb5', 'A5', 'G5', 'F5', 'E5', 'Cs5', 'D5', null, 'A4', 'F4', 'D4', null, null, null,
    ],
    arp: [
      'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'A3', 'Cs4', 'E4', 'A4',
      'G3', 'Bb3', 'D4', 'G4', 'G3', 'Bb3', 'D4', 'G4', 'A3', 'Cs4', 'E4', 'A4', 'A3', 'Cs4', 'E4', 'A4',
      'D4', 'F4', 'A4', 'D5', 'Bb3', 'D4', 'F4', 'Bb4', 'G3', 'Bb3', 'D4', 'G4', 'A3', 'Cs4', 'E4', 'A4',
      'Bb3', 'D4', 'F4', 'Bb4', 'A3', 'Cs4', 'E4', 'A4', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', null,
    ],
    bass: [
      'D2', 'D2', 'D3', 'D2', 'D2', 'D2', 'D3', 'D2', 'D2', 'D2', 'D3', 'D2', 'A2', 'A2', 'E3', 'A2',
      'G2', 'G2', 'G3', 'G2', 'G2', 'G2', 'D3', 'G2', 'A2', 'A2', 'E3', 'A2', 'A2', 'Cs3', 'E3', 'A2',
      'D2', 'D2', 'A2', 'D2', 'Bb2', 'Bb2', 'F3', 'Bb2', 'G2', 'G2', 'D3', 'G2', 'A2', 'A2', 'E3', 'A2',
      'Bb2', 'Bb2', 'F3', 'Bb2', 'A2', 'A2', 'E3', 'A2', 'D2', 'D2', 'A2', 'F2', 'D2', null, null, null,
    ],
    drums: [
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'S', 'S', 'X', 'S', 'X', 'S',
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'X', 'B', null, 'X', null,
    ],
  },

  // Stage 6 Final Boss (King Sombra): Relentless dark-crystal cathedral boss theme (C# Minor / Phrygian)
  boss_sombra: {
    tempoMs: 84,
    leadType: 'sawtooth',
    leadCutoff: 3000,
    arpGain: 0.015,
    lead: [
      'Cs5', 'Cs5', null, 'D5', 'Cs5', null, 'B4', 'A4', 'Gs4', null, 'Cs5', 'E5', 'Gs5', null, 'Fs5', 'E5',
      'D5', 'D5', null, 'Cs5', 'B4', 'A4', 'Gs4', 'Fs4', 'Gs4', null, 'Cs5', 'E5', 'Gs5', null, null, null,
      'Cs6', null, 'B5', 'A5', 'Gs5', null, 'Fs5', 'E5', 'D5', null, 'Cs5', 'B4', 'Gs4', null, 'Cs5', 'E5',
      'Fs5', 'E5', 'D5', 'Cs5', 'B4', 'Cs5', 'D5', 'Gs5', 'Cs6', null, 'Gs5', 'E5', 'Cs5', null, null, null,
    ],
    arp: [
      'Cs4', 'E4', 'Gs4', 'Cs5', 'Cs4', 'E4', 'Gs4', 'Cs5', 'A3', 'Cs4', 'E4', 'A4', 'Gs3', 'B3', 'D4', 'Gs4',
      'D4', 'Fs4', 'A4', 'D5', 'Gs3', 'B3', 'D4', 'Gs4', 'Cs4', 'E4', 'Gs4', 'Cs5', 'Gs3', 'B3', 'D4', 'Gs4',
      'Cs4', 'E4', 'Gs4', 'Cs5', 'A3', 'Cs4', 'E4', 'A4', 'D4', 'Fs4', 'A4', 'D5', 'Gs3', 'B3', 'D4', 'Gs4',
      'D4', 'Fs4', 'A4', 'D5', 'Gs3', 'B3', 'D4', 'Gs4', 'Cs4', 'E4', 'Gs4', 'Cs5', 'Gs4', 'E4', 'Cs4', null,
    ],
    bass: [
      'Cs2', 'Cs2', 'Cs3', 'Cs2', 'Cs2', 'Cs2', 'Cs3', 'Cs2', 'A2', 'A2', 'E3', 'A2', 'Gs2', 'Gs2', 'D3', 'Gs2',
      'D2', 'D2', 'A2', 'D2', 'Gs2', 'Gs2', 'D3', 'Gs2', 'Cs2', 'Cs2', 'Gs2', 'Cs3', 'Gs2', 'Gs2', 'B2', 'D3',
      'Cs2', 'Cs2', 'Cs3', 'Cs2', 'A2', 'A2', 'E3', 'A2', 'D2', 'D2', 'A2', 'D2', 'Gs2', 'Gs2', 'D3', 'Gs2',
      'D2', 'D2', 'A2', 'D2', 'Gs2', 'Gs2', 'B2', 'D3', 'Cs2', 'Cs2', 'Gs2', 'E2', 'Cs2', null, null, null,
    ],
    drums: [
      'C', 'K', 'B', 'K', 'X', 'K', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'B', 'H', 'X', 'H', 'S', 'S',
      'C', 'K', 'B', 'K', 'X', 'K', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'X', 'B', null, 'X', null,
    ],
  },

  // Win Screen Cutscene: Bright, triumphant victory fanfare loop (G Major)
  victory: {
    tempoMs: 120,
    leadType: 'square',
    leadCutoff: 3200,
    arpGain: 0.013,
    lead: [
      'G5', null, 'G5', 'G5', 'B5', null, 'D6', null, 'C6', null, 'B5', 'A5', 'G5', null, null, null,
      'A5', null, 'D6', 'C6', 'B5', null, 'G5', 'D5', 'E5', null, 'Fs5', 'G5', 'A5', null, null, null,
      'B5', null, 'B5', 'C6', 'D6', null, 'G6', null, 'E6', null, 'D6', 'C6', 'B5', null, 'A5', null,
      'G5', 'A5', 'B5', 'C6', 'D6', null, 'A5', 'Fs5', 'G5', null, 'D5', 'B4', 'G4', null, null, null,
    ],
    arp: [
      'G4', 'B4', 'D5', 'G4', 'G4', 'B4', 'D5', 'G4', 'C4', 'E4', 'G4', 'C4', 'G4', 'B4', 'D5', 'G4',
      'D4', 'Fs4', 'A4', 'D4', 'G4', 'B4', 'D5', 'G4', 'C4', 'E4', 'G4', 'C4', 'D4', 'Fs4', 'A4', 'D4',
      'G4', 'B4', 'D5', 'G4', 'G4', 'B4', 'D5', 'G4', 'C4', 'E4', 'G4', 'C4', 'G4', 'B4', 'D5', 'G4',
      'C4', 'E4', 'G4', 'C4', 'D4', 'Fs4', 'A4', 'D4', 'G4', 'B4', 'D5', 'B4', 'G4', null, null, null,
    ],
    bass: [
      'G2', null, 'D3', null, 'G2', null, 'B2', null, 'C3', null, 'G2', null, 'G2', null, 'D3', null,
      'D3', null, 'A2', null, 'G2', null, 'D3', null, 'C3', null, 'G2', null, 'D3', null, 'Fs2', null,
      'G2', null, 'D3', null, 'G2', null, 'B2', null, 'C3', null, 'G2', null, 'G2', null, 'D3', null,
      'C3', null, 'G2', null, 'D3', null, 'A2', null, 'G2', null, 'D2', 'B2', 'G2', null, null, null,
    ],
    drums: [
      'C', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'S',
      'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'K', 'S', 'S',
      'C', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H', 'K', 'H', 'S', 'H',
      'K', 'H', 'S', 'H', 'K', 'K', 'S', 'S', 'C', null, 'S', 'H', 'K', null, null, null,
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
      if (!track) {
        console.warn(`[cloudsdaleAudio] Missing track for mood: "${this.mood}"`);
        return;
      }

    this.timerId = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const idx = this.step % track.lead.length;
      const sec = track.tempoMs / 1000;

      const leadNote = track.lead[idx];
      if (leadNote && NOTE[leadNote]) {
        const sustain = track.lead[(idx + 1) % track.lead.length] === null ? sec * 1.9 : sec * 1.1;
        this.playLeadTone(NOTE[leadNote], track.leadType, sustain, 0.036, track.leadCutoff);
      }

      const arpNote = track.arp[idx];
      if (arpNote && NOTE[arpNote]) {
        this.playFilteredTone(NOTE[arpNote], 'square', sec * 0.65, track.arpGain, 1200);
      }

      const bassNote = track.bass[idx];
      if (bassNote && NOTE[bassNote]) {
        this.playFilteredTone(NOTE[bassNote], 'triangle', sec * 0.92, 0.078, 820);
      }

      const drum = track.drums[idx];
      if (drum) {
        if (drum === 'K' || drum === 'B' || drum === 'C') this.playKick();
        if (drum === 'S' || drum === 'X') this.playSnare();
        if (drum === 'H' || drum === 'B' || drum === 'X') this.playHiHat();
        if (drum === 'C') this.playCrash();
      }

      this.step += 1;
    }, track.tempoMs);
  }

  private playLeadTone(
    freq: number,
    type: OscillatorType,
    durationSec: number,
    gainPeak: number,
    cutoffHz: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(6.5, now);
    lfoGain.gain.setValueAtTime(freq * 0.006, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + durationSec + 0.02);
    lfo.stop(now + durationSec + 0.02);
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
    osc.frequency.setValueAtTime(145, now);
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
    filter.frequency.setValueAtTime(1850, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.062, now);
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
    filter.frequency.setValueAtTime(7200, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.04);
  }

  private playCrash(): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(3600, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.3);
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
    this.sfxPartyBlower();
  }

  public sfxPartyBlower(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    [1.0, 1.018].forEach((detune) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(392 * detune, now);
      osc.frequency.linearRampToValueAtTime(523.25 * detune, now + 0.09);
      osc.frequency.setValueAtTime(493.88 * detune, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(783.99 * detune, now + 0.28);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.setValueAtTime(3.2, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
      gain.gain.setValueAtTime(0.075, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.34);
    });

    this.playKick();
    this.playSnare();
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