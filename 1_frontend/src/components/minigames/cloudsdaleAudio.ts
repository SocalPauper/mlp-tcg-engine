// 4-Channel Procedural 16-bit Web Audio Engine
// Dynamic 8-bar (128-step) tracks inspired by Mega Man X (Storm Eagle),
// classic SNES action-platformers, and upbeat heroic motifs.
// Zero external audio files, 100% copyright-free.

type MusicMood = 'sky' | 'mystic' | 'finale' | 'boss' | 'none';

const NOTE: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
  Bb2: 116.54, Bb3: 233.08, Bb4: 466.16,
  Eb3: 155.56, Eb4: 311.13, Eb5: 622.25,
  Ab3: 207.65, Ab4: 415.3,
  Fs2: 92.5, Fs3: 185.0, Fs4: 369.99, Fs5: 739.99,
  Gs2: 103.83, Gs3: 207.65, Gs4: 415.3, Gs5: 830.61,
  Cs4: 277.18, Cs5: 554.37,
};

interface TrackDef {
  tempoMs: number;
  leadType: OscillatorType;
  leadCutoff: number;
  lead: (string | null)[];
  arp: (string | null)[];
  bass: (string | null)[];
  // K = kick, S = snare, H = hi-hat, B = kick+hat, X = snare+hat, C = crash+kick
  drums: (string | null)[];
}

// 128 steps = 8 full bars (A section + B section) for real arcade song structure
const TRACKS: Record<Exclude<MusicMood, 'none'>, TrackDef> = {
  // Stages 1–2: Storm Eagle–inspired soaring sky-rock anthem (E Minor -> G Major lift)
  sky: {
    tempoMs: 108,
    leadType: 'sawtooth',
    leadCutoff: 2400,
    lead: [
      // Bar 1–4 (A Section: Heroic gallop)
      'E5', null, 'B4', 'E5', 'Fs5', null, 'G5', null, 'Fs5', 'E5', 'D5', null, 'B4', null, null, null,
      'C5', null, 'G4', 'C5', 'D5', null, 'E5', null, 'D5', 'C5', 'B4', null, 'A4', null, null, null,
      'E5', null, 'B4', 'E5', 'G5', null, 'A5', null, 'B5', 'A5', 'G5', 'Fs5', 'E5', null, null, null,
      'D5', null, 'Fs5', 'A5', 'G5', 'Fs5', 'E5', 'D5', 'E5', null, 'B4', null, null, null, null, null,
      // Bar 5–8 (B Section: High-altitude soar + turnaround)
      'G5', null, 'B5', 'G5', 'Fs5', null, 'A5', 'Fs5', 'E5', null, 'G5', 'E5', 'D5', null, 'B4', null,
      'C5', null, 'E5', 'G5', 'A5', null, 'G5', 'E5', 'Fs5', null, 'D5', 'A4', 'Fs5', null, null, null,
      'G5', null, 'B5', 'D6', 'C6', 'B5', 'A5', 'G5', 'Fs5', null, 'A5', 'C6', 'B5', 'A5', 'G5', 'Fs5',
      'E5', null, 'Fs5', 'G5', 'A5', null, 'B5', 'A5', 'G5', 'Fs5', 'E5', 'B4', 'E5', null, null, null,
    ],
    arp: [
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'A3', 'C4', 'E4', 'A4', 'A3', 'C4', 'E4', 'A4',
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'G3', 'B3', 'D4', 'G4', 'G3', 'B3', 'D4', 'G4',
      'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
      // B Section shimmer
      'G3', 'B3', 'D4', 'G4', 'D4', 'Fs4', 'A4', 'D5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'A3', 'C4', 'E4', 'A4', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'G3', 'B3', 'D4', 'G4', 'C4', 'E4', 'G4', 'C5', 'D4', 'Fs4', 'A4', 'D5', 'B3', 'Fs4', 'B4', 'D5',
      'E4', 'G4', 'B4', 'E5', 'A3', 'C4', 'E4', 'A4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
    ],
    bass: [
      'E2', 'E2', 'E3', 'E2', null, 'E2', 'G2', 'A2', 'D2', 'D2', 'D3', 'D2', null, 'D2', 'Fs2', 'G2',
      'C2', 'C2', 'C3', 'C2', null, 'C2', 'E2', 'G2', 'A2', 'A2', 'A3', 'A2', null, 'A2', 'B2', 'D3',
      'E2', 'E2', 'E3', 'E2', null, 'E2', 'G2', 'A2', 'G2', 'G2', 'G3', 'G2', null, 'G2', 'B2', 'C3',
      'D2', 'D2', 'D3', 'D2', null, 'D2', 'A2', 'Fs2', 'E2', null, 'B2', 'E2', 'E2', null, 'D2', 'C2',
      // B Section gallop
      'G2', 'G2', 'G3', 'G2', 'Fs2', 'Fs2', 'D3', 'Fs2', 'E2', 'E2', 'E3', 'E2', 'D2', 'D2', 'A2', 'D2',
      'C2', 'C2', 'C3', 'C2', 'A2', 'A2', 'E3', 'A2', 'D2', 'D2', 'D3', 'D2', 'Fs2', 'Fs2', 'A2', 'D3',
      'G2', 'G2', 'G3', 'G2', 'C2', 'C2', 'C3', 'C2', 'D2', 'D2', 'D3', 'D2', 'B2', 'B2', 'Fs3', 'B2',
      'E2', 'E2', 'E3', 'E2', 'A2', 'A2', 'E3', 'A2', 'E2', null, 'B2', 'G2', 'E2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H',
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S', 'B', 'K', 'X', 'S', 'K', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'S', 'S', 'X', 'H', 'K', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'S', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Stages 3–4: Driving action-synth pulse (A Minor -> chromatic tension)
  mystic: {
    tempoMs: 106,
    leadType: 'sawtooth',
    leadCutoff: 2100,
    lead: [
      'A4', null, 'C5', 'E5', 'A5', null, 'G5', 'E5', 'F5', null, 'E5', 'D5', 'C5', 'B4', 'A4', null,
      'D5', null, 'F5', 'A5', 'G5', null, 'F5', 'E5', 'E5', null, 'Gs5', 'E5', 'B4', null, null, null,
      'A4', null, 'C5', 'E5', 'A5', 'G5', 'F5', 'E5', 'G5', null, 'F5', 'E5', 'D5', 'C5', 'B4', null,
      'C5', null, 'E5', 'G5', 'F5', 'E5', 'D5', 'C5', 'B4', null, 'Gs4', 'B4', 'E5', null, null, null,
      // B Section: Urgent climb
      'E5', null, 'F5', 'E5', 'D5', null, 'E5', 'D5', 'C5', null, 'D5', 'C5', 'B4', null, 'A4', null,
      'F5', null, 'G5', 'F5', 'E5', null, 'F5', 'E5', 'D5', null, 'E5', 'Fs5', 'Gs5', null, null, null,
      'A5', null, 'G5', 'F5', 'E5', null, 'D5', 'C5', 'D5', null, 'F5', 'A5', 'Gs5', null, 'E5', null,
      'A5', 'G5', 'F5', 'E5', 'D5', 'C5', 'B4', 'Gs4', 'A4', null, 'E5', 'C5', 'A4', null, null, null,
    ],
    arp: [
      'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4', 'F3', 'A3', 'C4', 'F4', 'C4', 'A3', 'F3', 'C4',
      'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', 'A4', 'E4', 'Gs4', 'B4', 'E5', 'B4', 'Gs4', 'E4', 'B4',
      'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4', 'G3', 'B3', 'D4', 'G4', 'D4', 'B3', 'G3', 'D4',
      'C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'C4', 'G4', 'E4', 'Gs4', 'B4', 'E5', 'B4', 'Gs4', 'E4', null,
      'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', 'E4', 'F3', 'A3', 'C4', 'F4', 'C4', 'A3', 'F3', 'C4',
      'D4', 'F4', 'A4', 'D5', 'E4', 'Gs4', 'B4', 'E5', 'F3', 'A3', 'C4', 'F4', 'E4', 'Gs4', 'B4', 'E5',
      'A3', 'C4', 'E4', 'A4', 'G3', 'B3', 'D4', 'G4', 'D4', 'F4', 'A4', 'D5', 'E4', 'Gs4', 'B4', 'E5',
      'A3', 'C4', 'E4', 'A4', 'E4', 'Gs4', 'B4', 'E5', 'A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'A3', null,
    ],
    bass: [
      'A2', 'A2', 'A3', 'A2', null, 'A2', 'G2', 'A2', 'F2', 'F2', 'F3', 'F2', null, 'F2', 'E2', 'F2',
      'D2', 'D2', 'D3', 'D2', null, 'D2', 'F2', 'D2', 'E2', 'E2', 'E3', 'E2', null, 'E2', 'Gs2', 'B2',
      'A2', 'A2', 'A3', 'A2', null, 'A2', 'G2', 'A2', 'G2', 'G2', 'G3', 'G2', null, 'G2', 'D3', 'G2',
      'C2', 'C2', 'C3', 'C2', null, 'C2', 'G2', 'C2', 'E2', 'E2', 'E3', 'E2', 'Gs2', null, 'B2', 'E2',
      'A2', 'A2', 'E3', 'A2', 'A2', 'A2', 'G2', 'A2', 'F2', 'F2', 'C3', 'F2', 'F2', 'F2', 'E2', 'F2',
      'D2', 'D2', 'A2', 'D2', 'E2', 'E2', 'B2', 'E2', 'F2', 'F2', 'C3', 'F2', 'E2', 'E2', 'Gs2', 'B2',
      'A2', 'A2', 'A3', 'A2', 'G2', 'G2', 'G3', 'G2', 'D2', 'D2', 'D3', 'D2', 'E2', 'E2', 'Gs2', 'B2',
      'A2', 'A2', 'G2', 'F2', 'E2', 'E2', 'B2', 'E2', 'A2', null, 'E2', 'C2', 'A2', null, null, null,
    ],
    drums: [
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'K', 'S', 'S', 'X', 'H', 'K', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'H',
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S', 'B', 'K', 'X', 'S', 'B', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'S', 'S', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'S', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Stages 5–6: High-energy Crystal Empire anthem (D Minor)
  finale: {
    tempoMs: 98,
    leadType: 'sawtooth',
    leadCutoff: 2550,
    lead: [
      'D5', null, 'F5', 'A5', 'D6', null, 'C6', 'A5', 'Bb4', null, 'D5', 'F5', 'A5', null, 'G5', 'F5',
      'G5', null, 'Bb4', 'D5', 'G5', null, 'F5', 'E5', 'A5', null, 'E5', 'Cs5', 'A4', null, null, null,
      'D5', null, 'F5', 'A5', 'D6', 'C6', 'Bb4', 'A5', 'C5', null, 'E5', 'G5', 'C6', null, 'Bb4', 'A5',
      'Bb4', 'A5', 'G5', 'F5', 'E5', 'F5', 'G5', 'A5', 'D6', null, 'A5', 'F5', 'D5', null, null, null,
      // B Section: Soaring finale push
      'A5', null, 'D6', 'A5', 'G5', null, 'C6', 'G5', 'F5', null, 'Bb4', 'F5', 'E5', null, 'A5', 'G5',
      'F5', null, 'A5', 'C6', 'Bb4', null, 'D5', 'F5', 'G5', null, 'Bb4', 'D5', 'A5', null, null, null,
      'D6', 'C6', 'Bb4', 'A5', 'G5', 'F5', 'E5', 'D5', 'F5', null, 'A5', 'D6', 'C6', null, 'A5', 'G5',
      'A5', null, 'G5', 'F5', 'E5', 'F5', 'G5', 'A5', 'D6', null, 'A5', 'F5', 'D5', null, null, null,
    ],
    arp: [
      'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'Bb3', 'D4', 'F4', 'Bb4', 'Bb3', 'D4', 'F4', 'Bb4',
      'G3', 'Bb3', 'D4', 'G4', 'G3', 'Bb3', 'D4', 'G4', 'A3', 'Cs4', 'E4', 'A4', 'A3', 'E4', 'A4', 'E4',
      'D4', 'F4', 'A4', 'D5', 'D4', 'F4', 'A4', 'D5', 'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5',
      'Bb3', 'D4', 'F4', 'Bb4', 'A3', 'Cs4', 'E4', 'A4', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', null,
      'D4', 'F4', 'A4', 'D5', 'C4', 'E4', 'G4', 'C5', 'Bb3', 'D4', 'F4', 'Bb4', 'A3', 'Cs4', 'E4', 'A4',
      'F3', 'A3', 'C4', 'F4', 'Bb3', 'D4', 'F4', 'Bb4', 'G3', 'Bb3', 'D4', 'G4', 'A3', 'Cs4', 'E4', 'A4',
      'D4', 'F4', 'A4', 'D5', 'Bb3', 'D4', 'F4', 'Bb4', 'C4', 'E4', 'G4', 'C5', 'A3', 'Cs4', 'E4', 'A4',
      'D4', 'F4', 'A4', 'D5', 'A3', 'Cs4', 'E4', 'A4', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', null,
    ],
    bass: [
      'D3', 'D2', 'D3', 'D2', 'D3', 'D2', 'D3', 'C3', 'Bb2', 'Bb2', 'F3', 'Bb2', 'Bb2', 'F2', 'Bb2', 'C3',
      'G2', 'G2', 'D3', 'G2', 'G2', 'D2', 'G2', 'F2', 'A2', 'A2', 'E3', 'A2', 'A2', 'A2', 'E2', 'G2',
      'D3', 'D2', 'D3', 'D2', 'D3', 'D2', 'D3', 'C3', 'C3', 'C2', 'G2', 'C3', 'C3', 'C2', 'G2', 'Bb2',
      'Bb2', 'Bb2', 'F2', 'Bb2', 'A2', 'A2', 'E2', 'A2', 'D3', null, 'A2', 'F2', 'D2', null, null, null,
      'D3', 'D2', 'D3', 'D2', 'C3', 'C2', 'C3', 'C2', 'Bb2', 'Bb2', 'F3', 'Bb2', 'A2', 'A2', 'E3', 'A2',
      'F2', 'F2', 'C3', 'F2', 'Bb2', 'Bb2', 'F3', 'Bb2', 'G2', 'G2', 'D3', 'G2', 'A2', 'A2', 'E3', 'A2',
      'D3', 'D2', 'D3', 'D2', 'Bb2', 'Bb2', 'F3', 'Bb2', 'C3', 'C2', 'G2', 'C3', 'A2', 'A2', 'E3', 'A2',
      'Bb2', 'Bb2', 'F2', 'Bb2', 'A2', 'A2', 'E2', 'A2', 'D3', null, 'A2', 'F2', 'D2', null, null, null,
    ],
    drums: [
      'C', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'K', 'S', 'S', 'X', 'H', 'K', 'H',
      'C', 'H', 'K', 'H', 'X', 'H', 'K', 'H', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'S', 'S', 'X', 'H', 'S', 'S',
      'C', 'H', 'B', 'H', 'X', 'H', 'B', 'H', 'B', 'H', 'B', 'H', 'X', 'H', 'S', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', null, 'S', 'S', 'K', null, 'X', null,
    ],
  },

  // Relentless Boss Battle (E Minor: fast double-kick + chromatic tension)
  boss: {
    tempoMs: 92,
    leadType: 'sawtooth',
    leadCutoff: 2700,
    lead: [
      'E5', 'E5', null, 'F5', 'E5', null, 'D5', 'C5', 'B4', 'C5', 'D5', 'E5', 'Fs5', null, 'E5', null,
      'G5', 'G5', null, 'A5', 'G5', null, 'Fs5', 'E5', 'D5', null, 'E5', 'Fs5', 'G5', null, null, null,
      'E5', 'E5', null, 'G5', 'E5', null, 'B5', 'A5', 'G5', null, 'Fs5', 'E5', 'D5', 'C5', 'B4', null,
      'C5', 'B4', 'A4', 'B4', 'C5', 'D5', 'E5', 'Fs5', 'G5', null, 'Fs5', 'E5', 'E5', null, null, null,
      // B Section: Boss rage phase
      'B5', null, 'G5', 'E5', 'B5', null, 'A5', 'G5', 'Fs5', null, 'D5', 'B4', 'Fs5', null, 'E5', 'D5',
      'C5', null, 'E5', 'G5', 'B5', null, 'A5', 'G5', 'Fs5', 'G5', 'A5', 'B5', 'B5', null, null, null,
      'E5', 'Fs5', 'G5', 'A5', 'B5', 'A5', 'G5', 'Fs5', 'E5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4', null,
      'B4', 'C5', 'D5', 'E5', 'Fs5', 'G5', 'A5', 'B5', 'E5', null, 'B4', 'E5', 'E5', null, null, null,
    ],
    arp: [
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'Fs4', 'B4', 'Fs4',
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'C4', 'E4', 'G4', 'C5', 'D4', 'Fs4', 'A4', 'D5',
      'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
      'E4', 'G4', 'B4', 'E5', 'E4', 'G4', 'B4', 'E5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'D4', 'Fs4', 'B4',
      'C4', 'E4', 'G4', 'C5', 'C4', 'E4', 'G4', 'C5', 'B3', 'D4', 'Fs4', 'B4', 'B3', 'D4', 'Fs4', 'B4',
      'E4', 'G4', 'B4', 'E5', 'D4', 'Fs4', 'A4', 'D5', 'C4', 'E4', 'G4', 'C5', 'A3', 'C4', 'E4', 'A4',
      'B3', 'D4', 'Fs4', 'B4', 'B3', 'D4', 'Fs4', 'B4', 'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', null,
    ],
    bass: [
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'D2', 'D2', 'D2', 'D3', 'D2', 'D2', 'D2', 'D3', 'C2',
      'C2', 'C2', 'C3', 'C2', 'C2', 'C2', 'C3', 'B2', 'B2', 'B2', 'B3', 'B2', 'B2', 'B2', 'E2', 'Fs2',
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'E2', 'C2', 'C2', 'C3', 'C2', 'D2', 'D2', 'D3', 'D2',
      'C2', 'C2', 'C3', 'C2', 'B2', 'B2', 'B3', 'B2', 'E2', 'E2', 'B2', 'E2', 'E2', null, null, null,
      'E2', 'E2', 'E3', 'E2', 'E2', 'E2', 'E3', 'E2', 'B2', 'B2', 'B3', 'B2', 'B2', 'B2', 'B3', 'B2',
      'C2', 'C2', 'C3', 'C2', 'C2', 'C2', 'C3', 'C2', 'B2', 'B2', 'Fs3', 'B2', 'B2', 'B2', 'Fs2', 'A2',
      'E2', 'E2', 'E3', 'E2', 'D2', 'D2', 'D3', 'D2', 'C2', 'C2', 'C3', 'C2', 'A2', 'A2', 'E3', 'A2',
      'B2', 'B2', 'Fs3', 'B2', 'B2', 'B2', 'Fs2', 'A2', 'E2', 'E2', 'B2', 'E2', 'E2', null, null, null,
    ],
    drums: [
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'S', 'S', 'X', 'S', 'X', 'S',
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'H', 'K', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'X', 'B', null, 'X', null,
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'S', 'S', 'X', 'S', 'X', 'S',
      'C', 'K', 'B', 'H', 'X', 'H', 'B', 'K', 'B', 'K', 'B', 'H', 'X', 'H', 'K', 'S',
      'B', 'K', 'B', 'K', 'X', 'S', 'X', 'S', 'C', 'K', 'X', 'X', 'B', null, 'X', null,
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

      // 1. Lead melody with subtle vibrato & punchy filter
      const leadNote = track.lead[idx];
      if (leadNote && NOTE[leadNote]) {
        const sustain = track.lead[(idx + 1) % track.lead.length] === null ? sec * 1.9 : sec * 1.1;
        this.playLeadTone(NOTE[leadNote], track.leadType, sustain, 0.036, track.leadCutoff);
      }

      // 2. Subtle SNES harmony shimmer (kept low so it never muddies the lead)
      const arpNote = track.arp[idx];
      if (arpNote && NOTE[arpNote]) {
        this.playFilteredTone(NOTE[arpNote], 'square', sec * 0.65, 0.011, 1150);
      }

      // 3. Driving syncopated bassline
      const bassNote = track.bass[idx];
      if (bassNote && NOTE[bassNote]) {
        this.playFilteredTone(NOTE[bassNote], 'triangle', sec * 0.92, 0.078, 820);
      }

      // 4. Drum kit (Kick / Snare / Hi-hat / Crash)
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

    // Subtle pitch vibrato on sustained notes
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