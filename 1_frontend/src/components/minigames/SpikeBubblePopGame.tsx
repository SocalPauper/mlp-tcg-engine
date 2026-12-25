import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { arcadeAudio } from './arcadeAudio';
import { spikeBubblePopMusic } from './SpikeBubblePopGameMusic';

import spikeLauncherSprite from './assets/spikebubble/spike-launcher.webp';
import bubbleCannonSprite from './assets/spikebubble/bubble-cannon.webp';

// Glossy 3D glass-sphere bubble sprites
import twilightOrbSprite from './assets/spikebubble/twilight-sparkle.webp';
import applejackOrbSprite from './assets/spikebubble/apple-jack.webp';
import rainbowOrbSprite from './assets/spikebubble/rainbow-dash.webp';
import pinkieOrbSprite from './assets/spikebubble/pinkie.webp';
import fluttershyOrbSprite from './assets/spikebubble/fluttershy.webp';
import rarityOrbSprite from './assets/spikebubble/rarity.webp';
import derpyOrbSprite from './assets/spikebubble/derpy.webp';
import bombOrbSprite from './assets/spikebubble/bomb.webp';
import wildOrbSprite from './assets/spikebubble/wild-harmony.webp';

// Stage backdrops
import canterlotNightBg from './assets/spikebubble/canterlot_night.webp';
import sweetAppleDuskBg from './assets/spikebubble/sweet_apple_dusk.webp';
import cloudsdaleSkyBg from './assets/spikebubble/cloudsdale_sky.webp';
import crystalEmpireBg from './assets/spikebubble/crystal_empire.webp';
import everfreeGlowBg from './assets/spikebubble/everfree_glow.webp';

type BubbleColor =
  | 'twilight'
  | 'applejack'
  | 'rainbow'
  | 'pinkie'
  | 'fluttershy'
  | 'rarity';

type SpecialType = 'wild' | 'bomb' | 'freeze' | null;

type CeilingStyle = 'canterlot' | 'orchard' | 'clouds' | 'crystal' | 'everfree';

type SpikeMood = 'idle' | 'frustrated' | 'panicked' | 'happy';

interface BubbleCell {
  color: BubbleColor;
  special?: SpecialType;
}

interface ActiveShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bubble: BubbleCell;
}

interface FallingBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bubble: BubbleCell;
  life: number;
  isPop: boolean;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface StageTheme {
  name: string;
  bgKey: AssetKey;
  ceilingStyle: CeilingStyle;
  bgTop: string;
  bgMid: string;
  bgBot: string;
  scrim: string;
  rail: string;
  ceilingFill: string;
  ceilingStroke: string;
  accent: string;
}

type AssetKey =
  | 'spike'
  | 'cannon'
  | 'orb_twilight'
  | 'orb_applejack'
  | 'orb_rainbow'
  | 'orb_pinkie'
  | 'orb_fluttershy'
  | 'orb_rarity'
  | 'orb_derpy'
  | 'orb_bomb'
  | 'orb_wild'
  | 'bg_canterlot'
  | 'bg_sweetapple'
  | 'bg_cloudsdale'
  | 'bg_crystal'
  | 'bg_everfree';

const ASSET_PATHS: Record<AssetKey, string> = {
  spike: spikeLauncherSprite,
  cannon: bubbleCannonSprite,
  orb_twilight: twilightOrbSprite,
  orb_applejack: applejackOrbSprite,
  orb_rainbow: rainbowOrbSprite,
  orb_pinkie: pinkieOrbSprite,
  orb_fluttershy: fluttershyOrbSprite,
  orb_rarity: rarityOrbSprite,
  orb_derpy: derpyOrbSprite,
  orb_bomb: bombOrbSprite,
  orb_wild: wildOrbSprite,
  bg_canterlot: canterlotNightBg,
  bg_sweetapple: sweetAppleDuskBg,
  bg_cloudsdale: cloudsdaleSkyBg,
  bg_crystal: crystalEmpireBg,
  bg_everfree: everfreeGlowBg,
};

const CANVAS_W = 360;
const CANVAS_H = 540;
const COLS = 8;
const MAX_ROWS = 12;
const R = 21;
const DIAM = R * 2;
const ROW_H = Math.round(R * Math.sqrt(3));
const GRID_LEFT = Math.round((CANVAS_W - COLS * DIAM) / 2);
const GRID_TOP_BASE = 24;

const LAUNCHER_X = CANVAS_W / 2;
const LAUNCHER_Y = CANVAS_H - 54;
const DANGER_Y = LAUNCHER_Y - 58;
const SHOT_SPEED = 680;
const INITIAL_CREDITS = 3;

const MIN_ANGLE = -Math.PI + 0.2;
const MAX_ANGLE = -0.2;

const SPIKE_SHEET_COLS = 4;
const SPIKE_SHEET_ROWS = 4;

const STAGE_THEMES: StageTheme[] = [
  {
    name: 'Canterlot Night',
    bgKey: 'bg_canterlot',
    ceilingStyle: 'canterlot',
    bgTop: '#1e1b4b',
    bgMid: '#31105c',
    bgBot: '#090d1e',
    scrim: 'rgba(12, 10, 32, 0.22)',
    rail: 'rgba(251, 191, 36, 0.16)',
    ceilingFill: 'rgba(88, 28, 135, 0.94)',
    ceilingStroke: '#fde047',
    accent: '#fde047',
  },
  {
    name: 'Sweet Apple Dusk',
    bgKey: 'bg_sweetapple',
    ceilingStyle: 'orchard',
    bgTop: '#451a03',
    bgMid: '#7c2d12',
    bgBot: '#1c1917',
    scrim: 'rgba(28, 12, 4, 0.2)',
    rail: 'rgba(251, 146, 60, 0.18)',
    ceilingFill: 'rgba(101, 44, 15, 0.94)',
    ceilingStroke: '#fdba74',
    accent: '#fb923c',
  },
  {
    name: 'Cloudsdale Sky',
    bgKey: 'bg_cloudsdale',
    ceilingStyle: 'clouds',
    bgTop: '#0c4a6e',
    bgMid: '#0369a1',
    bgBot: '#0f172a',
    scrim: 'rgba(8, 24, 52, 0.28)',
    rail: 'rgba(125, 211, 252, 0.18)',
    ceilingFill: 'rgba(224, 242, 254, 0.92)',
    ceilingStroke: '#7dd3fc',
    accent: '#7dd3fc',
  },
  {
    name: 'Crystal Empire',
    bgKey: 'bg_crystal',
    ceilingStyle: 'crystal',
    bgTop: '#4c0519',
    bgMid: '#831843',
    bgBot: '#18181b',
    scrim: 'rgba(26, 8, 36, 0.22)',
    rail: 'rgba(244, 114, 182, 0.18)',
    ceilingFill: 'rgba(112, 26, 117, 0.92)',
    ceilingStroke: '#f5d0fe',
    accent: '#f472b6',
  },
  {
    name: 'Everfree Glow',
    bgKey: 'bg_everfree',
    ceilingStyle: 'everfree',
    bgTop: '#052e16',
    bgMid: '#14532d',
    bgBot: '#09090b',
    scrim: 'rgba(5, 22, 14, 0.2)',
    rail: 'rgba(74, 222, 128, 0.18)',
    ceilingFill: 'rgba(20, 83, 45, 0.95)',
    ceilingStroke: '#86efac',
    accent: '#4ade80',
  },
];

const STAGE_PATTERNS: string[][] = [
  ['01230123', '1230123', '.01230.', '..123..'],
  ['00.11.22', '00.11.2', '33.00.11', '33.00.1', '..2233..'],
  ['...00...', '..1212.', '.230032.', '1023201', '.230032.'],
  ['01234012', '01..341', '01..3412', '23..013', '23401234'],
  ['00112233', '.44550.', '22334455', '.00112.', '..3344..', '...55..'],
];

const COLOR_LIST: BubbleColor[] = [
  'twilight',
  'applejack',
  'rainbow',
  'pinkie',
  'fluttershy',
  'rarity',
];

const COLOR_SPARK: Record<BubbleColor, string> = {
  twilight: '#c084fc',
  applejack: '#fb923c',
  rainbow: '#38bdf8',
  pinkie: '#f472b6',
  fluttershy: '#fde047',
  rarity: '#e2e8f0',
};

function rowCols(row: number): number {
  return row % 2 === 0 ? COLS : COLS - 1;
}

function gridToXY(row: number, col: number, dropOffsetPx: number): { x: number; y: number } {
  const offset = row % 2 === 1 ? R : 0;
  return {
    x: GRID_LEFT + R + col * DIAM + offset,
    y: GRID_TOP_BASE + R + row * ROW_H + dropOffsetPx,
  };
}

function getNeighbors(row: number, col: number): Array<[number, number]> {
  const odd = row % 2 === 1;
  const deltas: Array<[number, number]> = odd
    ? [
        [0, -1],
        [0, 1],
        [-1, 0],
        [-1, 1],
        [1, 0],
        [1, 1],
      ]
    : [
        [0, -1],
        [0, 1],
        [-1, -1],
        [-1, 0],
        [1, -1],
        [1, 0],
      ];

  const out: Array<[number, number]> = [];
  for (const [dr, dc] of deltas) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < MAX_ROWS && nc >= 0 && nc < rowCols(nr)) {
      out.push([nr, nc]);
    }
  }
  return out;
}

function makeEmptyGrid(): Array<Array<BubbleCell | null>> {
  return Array.from({ length: MAX_ROWS }, (_, r) =>
    Array.from({ length: rowCols(r) }, () => null)
  );
}

function pickRandomColor(stage: number, grid?: Array<Array<BubbleCell | null>>): BubbleColor {
  if (grid) {
    const present = new Set<BubbleColor>();
    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < rowCols(r); c++) {
        const cell = grid[r][c];
        if (cell && !cell.special) present.add(cell.color);
      }
    }
    if (present.size > 0) {
      const arr = Array.from(present);
      return arr[Math.floor(Math.random() * arr.length)];
    }
  }
  const poolSize = Math.min(COLOR_LIST.length, 4 + Math.floor((stage - 1) / 1));
  return COLOR_LIST[Math.floor(Math.random() * Math.max(4, poolSize))];
}

function rollNextBubble(stage: number, grid: Array<Array<BubbleCell | null>>): BubbleCell {
  const roll = Math.random();
  if (roll < 0.06) return { color: 'rainbow', special: 'wild' };
  if (roll < 0.1) return { color: 'applejack', special: 'bomb' };
  if (roll < 0.14) return { color: 'rarity', special: 'freeze' };
  return { color: pickRandomColor(stage, grid) };
}

function buildStageGrid(stage: number): Array<Array<BubbleCell | null>> {
  const grid = makeEmptyGrid();
  const poolSize = Math.min(COLOR_LIST.length, 4 + Math.floor((stage - 1) / 1));
  const colors = COLOR_LIST.slice(0, poolSize);
  const pattern = STAGE_PATTERNS[(stage - 1) % STAGE_PATTERNS.length];

  for (let r = 0; r < pattern.length && r < MAX_ROWS; r++) {
    const rowStr = pattern[r];
    const maxC = rowCols(r);
    for (let c = 0; c < maxC && c < rowStr.length; c++) {
      const ch = rowStr[c];
      if (ch === '.' || ch === ' ') continue;
      const idx = (parseInt(ch, 10) + stage - 1) % colors.length;
      grid[r][c] = { color: colors[idx] };
    }
  }
  return grid;
}

function drawThemedCeiling(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  bottomY: number,
  isFrozen: boolean,
  now: number
) {
  const left = GRID_LEFT;
  const w = CANVAS_W - GRID_LEFT * 2;
  const h = Math.max(12, bottomY);

  ctx.save();
  ctx.fillStyle = isFrozen ? 'rgba(2, 132, 199, 0.9)' : theme.ceilingFill;
  ctx.fillRect(left, 0, w, h);

  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
  shade.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
  ctx.fillStyle = shade;
  ctx.fillRect(left, 0, w, h);

  if (isFrozen) {
    ctx.fillStyle = '#e0f2fe';
    for (let x = left + 8; x < left + w - 4; x += 22) {
      const len = 8 + ((x * 7) % 10);
      ctx.beginPath();
      ctx.moveTo(x - 6, bottomY);
      ctx.lineTo(x + 6, bottomY);
      ctx.lineTo(x, bottomY + len);
      ctx.closePath();
      ctx.fill();
    }
  } else if (theme.ceilingStyle === 'canterlot') {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.6)';
    ctx.lineWidth = 1.5;
    for (let x = left + 21; x < left + w; x += 42) {
      ctx.beginPath();
      ctx.arc(x, bottomY, 16, Math.PI, 0);
      ctx.stroke();
      const twinkle = 0.5 + 0.5 * Math.sin(now * 0.004 + x);
      ctx.fillStyle = `rgba(254, 240, 138, ${twinkle.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, bottomY - 9, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme.ceilingStyle === 'clouds') {
    ctx.fillStyle = '#f0f9ff';
    for (let x = left + 14; x < left + w + 10; x += 30) {
      const r = 13 + ((x * 3) % 5);
      ctx.beginPath();
      ctx.arc(x, bottomY - 2, r, Math.PI, 0);
      ctx.arc(x, bottomY, r * 0.65, 0, Math.PI);
      ctx.fill();
    }
  } else if (theme.ceilingStyle === 'crystal') {
    for (let x = left + 18; x < left + w - 8; x += 32) {
      const gemH = 10 + ((x * 5) % 8);
      const grad = ctx.createLinearGradient(x - 8, bottomY - 6, x + 8, bottomY + gemH);
      grad.addColorStop(0, '#fdf4ff');
      grad.addColorStop(0.5, '#e879f9');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, bottomY - 7);
      ctx.lineTo(x + 9, bottomY);
      ctx.lineTo(x, bottomY + gemH);
      ctx.lineTo(x - 9, bottomY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (theme.ceilingStyle === 'orchard') {
    ctx.fillStyle = '#15803d';
    for (let x = left + 12; x < left + w; x += 24) {
      ctx.beginPath();
      ctx.ellipse(x, bottomY + 2, 11, 6, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ef4444';
    for (let x = left + 32; x < left + w - 16; x += 64) {
      ctx.beginPath();
      ctx.arc(x, bottomY + 6, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#86efac';
      ctx.fillRect(x - 1, bottomY, 2, 3);
      ctx.fillStyle = '#ef4444';
    }
  } else if (theme.ceilingStyle === 'everfree') {
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    for (let x = left + 16; x < left + w - 8; x += 36) {
      const sway = Math.sin(now * 0.002 + x) * 2.5;
      const len = 10 + ((x * 3) % 9);
      ctx.beginPath();
      ctx.moveTo(x, bottomY - 2);
      ctx.quadraticCurveTo(x + sway, bottomY + len * 0.5, x - sway * 0.4, bottomY + len);
      ctx.stroke();
      ctx.fillStyle = '#a7f3d0';
      ctx.beginPath();
      ctx.arc(x - sway * 0.4, bottomY + len, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = isFrozen ? '#e0f2fe' : theme.ceilingStroke;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, bottomY);
  ctx.lineTo(left + w, bottomY);
  ctx.stroke();
  ctx.restore();
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  rotationRad = 0
): boolean {
  if (!img || !img.complete || img.naturalWidth === 0) return false;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (rotationRad !== 0) ctx.rotate(rotationRad);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  ctx.restore();
  return true;
}

function drawSpikeSheetFrame(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLImageElement | undefined,
  row: 0 | 1 | 2 | 3,
  col: 0 | 1 | 2 | 3,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!sheet || !sheet.complete || sheet.naturalWidth === 0) return false;
  const cellW = sheet.naturalWidth / SPIKE_SHEET_COLS;
  const cellH = sheet.naturalHeight / SPIKE_SHEET_ROWS;
  const sx = col * cellW;
  const sy = row * cellH;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sheet,
    sx,
    sy,
    cellW,
    cellH,
    Math.round(x - w / 2),
    Math.round(y - h / 2),
    Math.round(w),
    Math.round(h)
  );
  ctx.restore();
  return true;
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bubble: BubbleCell,
  sprites: Partial<Record<AssetKey, HTMLImageElement>>,
  radius = R,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;

  if (bubble.special === 'freeze' || bubble.special === 'bomb' || bubble.special === 'wild') {
    const key = (
      bubble.special === 'freeze' ? 'orb_derpy' : `orb_${bubble.special}`
    ) as AssetKey;
    const specialOrb = sprites[key];
    if (specialOrb && specialOrb.complete && specialOrb.naturalWidth > 0) {
      const size = radius * 2.08;
      ctx.drawImage(specialOrb, x - size / 2, y - size / 2, size, size);
      ctx.restore();
      return;
    }
  } else {
    const orbKey = `orb_${bubble.color}` as AssetKey;
    const orbImg = sprites[orbKey];
    if (orbImg && orbImg.complete && orbImg.naturalWidth > 0) {
      const size = radius * 2.08;
      ctx.drawImage(orbImg, x - size / 2, y - size / 2, size, size);
      ctx.restore();
      return;
    }
  }

  const sphereGrad = ctx.createRadialGradient(
    x - radius * 0.32,
    y - radius * 0.34,
    radius * 0.06,
    x,
    y,
    radius
  );

  if (bubble.special === 'wild') {
    sphereGrad.addColorStop(0, '#fdf4ff');
    sphereGrad.addColorStop(0.45, '#a855f7');
    sphereGrad.addColorStop(1, '#2e1065');
  } else if (bubble.special === 'bomb') {
    sphereGrad.addColorStop(0, '#fef9c3');
    sphereGrad.addColorStop(0.48, '#ef4444');
    sphereGrad.addColorStop(1, '#450a0a');
  } else {
    sphereGrad.addColorStop(0, '#e0f2fe');
    sphereGrad.addColorStop(0.48, COLOR_SPARK[bubble.color]);
    sphereGrad.addColorStop(1, '#0f172a');
  }

  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, radius - 0.8), 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}

function drawSpikeLauncher(
  ctx: CanvasRenderingContext2D,
  angle: number,
  recoilPx: number,
  moodRow: 0 | 1 | 2 | 3,
  moodCol: 0 | 1 | 2 | 3,
  current: BubbleCell,
  next: BubbleCell,
  sprites: Partial<Record<AssetKey, HTMLImageElement>>
) {
  const rot = angle + Math.PI / 2;

  // --- Spike contrast spotlight & ground shadow ---
  const spikeX = LAUNCHER_X - 88;
  const spikeY = LAUNCHER_Y + 12;

  ctx.save();
  const halo = ctx.createRadialGradient(spikeX, spikeY + 4, 8, spikeX, spikeY + 4, 50);
  halo.addColorStop(0, 'rgba(15, 23, 42, 0.88)');
  halo.addColorStop(0.65, 'rgba(15, 23, 42, 0.52)');
  halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(spikeX, spikeY + 4, 50, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(spikeX, LAUNCHER_Y + 44, 34, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Draw the current 4x4 sheet frame (wide aspect matches the cell nicely)
  const spikeDrawn = drawSpikeSheetFrame(
    ctx,
    sprites.spike,
    moodRow,
    moodCol,
    spikeX,
    spikeY,
    112,
    84
  );
  if (!spikeDrawn) {
    ctx.save();
    ctx.translate(spikeX, spikeY);
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- Turret base & larger, higher-contrast cannon ---
  ctx.save();
  const baseGlow = ctx.createRadialGradient(LAUNCHER_X, LAUNCHER_Y + 14, 8, LAUNCHER_X, LAUNCHER_Y + 14, 46);
  baseGlow.addColorStop(0, 'rgba(15, 23, 42, 0.9)');
  baseGlow.addColorStop(0.7, 'rgba(15, 23, 42, 0.45)');
  baseGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = baseGlow;
  ctx.beginPath();
  ctx.arc(LAUNCHER_X, LAUNCHER_Y + 14, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(LAUNCHER_X, LAUNCHER_Y + 34, 34, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const cannonX = LAUNCHER_X - Math.cos(angle) * recoilPx;
  const cannonY = LAUNCHER_Y + 12 - Math.sin(angle) * recoilPx;
  const cannonDrawn = drawSprite(ctx, sprites.cannon, cannonX, cannonY, 92, 106, rot);
  if (!cannonDrawn) {
    ctx.save();
    ctx.translate(cannonX, cannonY);
    ctx.rotate(rot);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-9, -44, 18, 38);
    ctx.restore();
  }

  // Active bubble seated slightly forward along the barrel muzzle
  const orbX = LAUNCHER_X + Math.cos(angle) * 6;
  const orbY = LAUNCHER_Y + Math.sin(angle) * 6;
  drawBubble(ctx, orbX, orbY, current, sprites, R);

  // NEXT bubble pod
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(LAUNCHER_X + 52, LAUNCHER_Y - 14, 50, 44, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', LAUNCHER_X + 77, LAUNCHER_Y + 25);
  ctx.restore();
  drawBubble(ctx, LAUNCHER_X + 77, LAUNCHER_Y + 3, next, sprites, 13);
}

function computeAimTrajectory(
  angle: number,
  grid: Array<Array<BubbleCell | null>>,
  dropOffsetPx: number
): { points: Array<{ x: number; y: number }>; hitPoint: { x: number; y: number } | null } {
  const points: Array<{ x: number; y: number }> = [];
  let x = LAUNCHER_X;
  let y = LAUNCHER_Y;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  const step = 6;
  const maxSteps = 220;
  let bounces = 0;

  for (let i = 0; i < maxSteps; i++) {
    x += dx * step;
    y += dy * step;

    if (x <= GRID_LEFT + R) {
      x = GRID_LEFT + R;
      dx = -dx;
      bounces++;
    } else if (x >= CANVAS_W - GRID_LEFT - R) {
      x = CANVAS_W - GRID_LEFT - R;
      dx = -dx;
      bounces++;
    }

    if (i % 3 === 0) points.push({ x, y });

    if (y <= GRID_TOP_BASE + R + dropOffsetPx) {
      return { points, hitPoint: { x, y: GRID_TOP_BASE + R + dropOffsetPx } };
    }

    let collided = false;
    for (let r = 0; r < MAX_ROWS && !collided; r++) {
      for (let c = 0; c < rowCols(r); c++) {
        if (!grid[r][c]) continue;
        const pos = gridToXY(r, c, dropOffsetPx);
        if (Math.hypot(x - pos.x, y - pos.y) <= DIAM - 3) {
          collided = true;
          break;
        }
      }
    }
    if (collided || bounces > 3) {
      return { points, hitPoint: { x, y } };
    }
  }

  return { points, hitPoint: { x, y } };
}

export const SpikeBubblePopGame: React.FC<MiniGameProps> = ({
  onComplete,
  onBack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const assetsRef = useRef<Partial<Record<AssetKey, HTMLImageElement>>>({});

  const gridRef = useRef<Array<Array<BubbleCell | null>>>(buildStageGrid(1));
  const currentRef = useRef<BubbleCell>({ color: 'twilight' });
  const nextRef = useRef<BubbleCell>({ color: 'applejack' });
  const shotRef = useRef<ActiveShot | null>(null);
  const fallingRef = useRef<FallingBubble[]>([]);
  const sparksRef = useRef<SparkParticle[]>([]);
  const floatsRef = useRef<FloatText[]>([]);

  const aimAngleRef = useRef<number>(-Math.PI / 2);
  const recoilRef = useRef<number>(0);
  const spikeMoodRef = useRef<SpikeMood>('idle');
  const spikeMoodTimerRef = useRef<number>(0);
  const spikeAnimTimeRef = useRef<number>(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const stageRef = useRef<number>(1);
  const scoreRef = useRef<number>(0);
  const creditsRef = useRef<number>(INITIAL_CREDITS);
  const showGuideRef = useRef<boolean>(true);
  const shotsUntilDropRef = useRef<number>(7);
  const dropOffsetPxRef = useRef<number>(0);
  const freezeShotsRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'continue' | 'gameover'>('ready');
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());
  const [hud, setHud] = useState({
    score: 0,
    stage: 1,
    credits: INITIAL_CREDITS,
    shotsLeft: 7,
    frozen: 0,
    guideOn: true,
  });

  useEffect(() => {
    (Object.keys(ASSET_PATHS) as AssetKey[]).forEach((key) => {
      const img = new Image();
      img.src = ASSET_PATHS[key];
      img.decode?.().catch(() => {});
      img.onload = () => {
        assetsRef.current[key] = img;
      };
      img.onerror = () => {
        delete assetsRef.current[key];
      };
    });
  }, []);

  const syncHud = useCallback(() => {
    setHud({
      score: scoreRef.current,
      stage: stageRef.current,
      credits: creditsRef.current,
      shotsLeft: shotsUntilDropRef.current,
      frozen: freezeShotsRef.current,
      guideOn: showGuideRef.current,
    });
  }, []);

  const triggerSpikeMood = useCallback((mood: SpikeMood, duration: number) => {
    spikeMoodRef.current = mood;
    spikeMoodTimerRef.current = duration;
    spikeAnimTimeRef.current = 0;
  }, []);

  const addFloat = (x: number, y: number, text: string, color: string) => {
    floatsRef.current.push({ x, y, text, color, life: 0.95 });
  };

  const spawnPopSparks = (x: number, y: number, color: string, count = 6) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 140;
      const life = 0.28 + Math.random() * 0.22;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        r: 2 + Math.random() * 2.5,
        color,
        life,
        maxLife: life,
      });
    }
  };

  const startNewRun = useCallback(() => {
    const g = buildStageGrid(1);
    gridRef.current = g;
    stageRef.current = 1;
    scoreRef.current = 0;
    creditsRef.current = INITIAL_CREDITS;
    showGuideRef.current = true;
    shotsUntilDropRef.current = 7;
    dropOffsetPxRef.current = 0;
    freezeShotsRef.current = 0;
    recoilRef.current = 0;
    spikeMoodRef.current = 'idle';
    spikeMoodTimerRef.current = 0;
    spikeAnimTimeRef.current = 0;
    shotRef.current = null;
    fallingRef.current = [];
    sparksRef.current = [];
    floatsRef.current = [];
    currentRef.current = { color: pickRandomColor(1, g) };
    nextRef.current = { color: pickRandomColor(1, g) };
    aimAngleRef.current = -Math.PI / 2;
    completedRef.current = false;
    syncHud();
    setPhase('playing');
    spikeBubblePopMusic.setTrack(1);
    spikeBubblePopMusic.setDanger(false);
    spikeBubblePopMusic.startLoop();
  }, [syncHud]);

  const insertQuarterContinue = useCallback(() => {
    if (creditsRef.current <= 0) return;
    creditsRef.current -= 1;
    showGuideRef.current = true;
    dropOffsetPxRef.current = 0;
    shotsUntilDropRef.current = Math.max(5, 8 - Math.floor(stageRef.current / 2));
    freezeShotsRef.current = 0;
    shotRef.current = null;
    const g = buildStageGrid(stageRef.current);
    gridRef.current = g;
    currentRef.current = { color: pickRandomColor(stageRef.current, g) };
    nextRef.current = { color: pickRandomColor(stageRef.current, g) };
    triggerSpikeMood('happy', 1.0);
    addFloat(CANVAS_W / 2, CANVAS_H / 2, 'CONTINUE! AIM GUIDE ON', '#fde047');
    syncHud();
    setPhase('playing');
    spikeBubblePopMusic.setTrack(stageRef.current);
    spikeBubblePopMusic.setDanger(false);
    spikeBubblePopMusic.startLoop();
  }, [syncHud, triggerSpikeMood]);

  useEffect(() => {
    return () => {
      spikeBubblePopMusic.setDanger(false);
      spikeBubblePopMusic.stopLoop();
    };
  }, []);

  const toggleSound = useCallback(() => {
    arcadeAudio.unlock();
    const nextMuted = arcadeAudio.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted && phase === 'playing') {
      spikeBubblePopMusic.startLoop();
    } else if (nextMuted) {
      spikeBubblePopMusic.stopLoop();
    }
  }, [phase]);

  const swapBubbles = useCallback(() => {
    if (phase !== 'playing' || shotRef.current) return;
    arcadeAudio.unlock();
    spikeBubblePopMusic.playBounce();
    const tmp = currentRef.current;
    currentRef.current = nextRef.current;
    nextRef.current = tmp;
  }, [phase]);

  const fireShot = useCallback(() => {
    if (phase !== 'playing' || shotRef.current) return;
    arcadeAudio.unlock();
    spikeBubblePopMusic.playBounce();
    const ang = aimAngleRef.current;
    recoilRef.current = 12;
    shotRef.current = {
      x: LAUNCHER_X + Math.cos(ang) * 6,
      y: LAUNCHER_Y + Math.sin(ang) * 6,
      vx: Math.cos(ang) * SHOT_SPEED,
      vy: Math.sin(ang) * SHOT_SPEED,
      bubble: currentRef.current,
    };
    currentRef.current = nextRef.current;
    nextRef.current = rollNextBubble(stageRef.current, gridRef.current);
  }, [phase]);

  const handleBoardOverflow = useCallback(() => {
    spikeBubblePopMusic.setDanger(false);
    spikeBubblePopMusic.stopLoop();
    spikeBubblePopMusic.playCreditLost();
    if (creditsRef.current > 0) {
      syncHud();
      setPhase('continue');
      return;
    }

    setPhase('gameover');
    if (!completedRef.current) {
      completedRef.current = true;
      onComplete({
        gameId: 'spike_bubble_pop',
        score: scoreRef.current,
        meta: { stage: stageRef.current },
      });
    }
  }, [onComplete, syncHud]);

  const findCluster = (
    grid: Array<Array<BubbleCell | null>>,
    startR: number,
    startC: number,
    color: BubbleColor
  ): Array<[number, number]> => {
    const visited = new Set<string>();
    const stack: Array<[number, number]> = [[startR, startC]];
    const cluster: Array<[number, number]> = [];
    while (stack.length > 0) {
      const [r, c] = stack.pop()!;
      const key = `${r},${c}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const cell = grid[r][c];
      if (!cell || cell.color !== color) continue;
      cluster.push([r, c]);
      for (const [nr, nc] of getNeighbors(r, c)) {
        if (!visited.has(`${nr},${nc}`)) stack.push([nr, nc]);
      }
    }
    return cluster;
  };

  const dropOrphans = useCallback(
    (grid: Array<Array<BubbleCell | null>>) => {
      const anchored = new Set<string>();
      const stack: Array<[number, number]> = [];

      for (let c = 0; c < rowCols(0); c++) {
        if (grid[0][c]) stack.push([0, c]);
      }

      while (stack.length > 0) {
        const [r, c] = stack.pop()!;
        const key = `${r},${c}`;
        if (anchored.has(key)) continue;
        anchored.add(key);
        for (const [nr, nc] of getNeighbors(r, c)) {
          if (grid[nr][nc] && !anchored.has(`${nr},${nc}`)) {
            stack.push([nr, nc]);
          }
        }
      }

      let dropped = 0;
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < rowCols(r); c++) {
          const cell = grid[r][c];
          if (cell && !anchored.has(`${r},${c}`)) {
            const pos = gridToXY(r, c, dropOffsetPxRef.current);
            fallingRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 90,
              vy: -90 - Math.random() * 80,
              bubble: cell,
              life: 1.2,
              isPop: false,
            });
            grid[r][c] = null;
            dropped++;
          }
        }
      }
      if (dropped > 0) {
        const bonus = dropped * 25;
        scoreRef.current += bonus;
        triggerSpikeMood('happy', 1.3);
        addFloat(CANVAS_W / 2, 180, `DROP x${dropped} +${bonus}!`, '#fde047');
      }
    },
    [triggerSpikeMood]
  );

  const checkBoardState = useCallback(() => {
    const grid = gridRef.current;
    let remaining = 0;
    let crossedDanger = false;

    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < rowCols(r); c++) {
        if (grid[r][c]) {
          remaining++;
          const pos = gridToXY(r, c, dropOffsetPxRef.current);
          if (pos.y + R >= DANGER_Y) crossedDanger = true;
        }
      }
    }

    if (remaining === 0) {
      const bonus = 100 * stageRef.current;
      scoreRef.current += bonus;
      stageRef.current += 1;
      showGuideRef.current = false;
      dropOffsetPxRef.current = 0;
      shotsUntilDropRef.current = Math.max(5, 8 - Math.floor(stageRef.current / 2));
      const newGrid = buildStageGrid(stageRef.current);
      gridRef.current = newGrid;
      currentRef.current = { color: pickRandomColor(stageRef.current, newGrid) };
      nextRef.current = { color: pickRandomColor(stageRef.current, newGrid) };
      triggerSpikeMood('happy', 1.8);
      spikeBubblePopMusic.setTrack(stageRef.current);
      spikeBubblePopMusic.setDanger(false);
      spikeBubblePopMusic.playStageFanfare();
      const theme = STAGE_THEMES[(stageRef.current - 1) % STAGE_THEMES.length];
      addFloat(
        CANVAS_W / 2,
        CANVAS_H / 2 - 36,
        `STAGE ${stageRef.current}: ${theme.name}! +${bonus}`,
        '#4ade80'
      );
      syncHud();
      return;
    }

    if (crossedDanger) {
      handleBoardOverflow();
    }
  }, [handleBoardOverflow, syncHud, triggerSpikeMood]);

  const snapAndResolve = useCallback(
    (shot: ActiveShot) => {
      const grid = gridRef.current;
      let bestR = 0;
      let bestC = 0;
      let bestDist = Infinity;

      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < rowCols(r); c++) {
          if (grid[r][c]) continue;
          const pos = gridToXY(r, c, dropOffsetPxRef.current);
          const d = Math.hypot(shot.x - pos.x, shot.y - pos.y);
          if (d < bestDist) {
            bestDist = d;
            bestR = r;
            bestC = c;
          }
        }
      }

      const landedPos = gridToXY(bestR, bestC, dropOffsetPxRef.current);

      if (shot.bubble.special === 'bomb') {
        spikeBubblePopMusic.playPop(4);
        triggerSpikeMood('happy', 1.2);
        let cleared = 0;
        for (let r = 0; r < MAX_ROWS; r++) {
          for (let c = 0; c < rowCols(r); c++) {
            const cell = grid[r][c];
            if (!cell) continue;
            const pos = gridToXY(r, c, dropOffsetPxRef.current);
            if (Math.hypot(pos.x - landedPos.x, pos.y - landedPos.y) <= DIAM * 1.45) {
              spawnPopSparks(pos.x, pos.y, COLOR_SPARK[cell.color], 7);
              fallingRef.current.push({
                x: pos.x,
                y: pos.y,
                vx: (pos.x - landedPos.x) * 2.5,
                vy: (pos.y - landedPos.y) * 2.5 - 60,
                bubble: cell,
                life: 0.45,
                isPop: true,
              });
              grid[r][c] = null;
              cleared++;
            }
          }
        }
        scoreRef.current += cleared * 15;
        addFloat(landedPos.x, landedPos.y, `BOOM! +${cleared * 15}`, '#4ade80');
        dropOrphans(grid);
      } else if (shot.bubble.special === 'freeze') {
        freezeShotsRef.current = 3;
        triggerSpikeMood('happy', 1.0);
        spawnPopSparks(landedPos.x, landedPos.y, '#7dd3fc', 12);
        spikeBubblePopMusic.playPop(2);
        addFloat(landedPos.x, landedPos.y, 'CEILING FROZEN!', '#7dd3fc');
      } else if (shot.bubble.special === 'wild') {
        const neighbors = getNeighbors(bestR, bestC);
        let bestCluster: Array<[number, number]> = [];
        for (const [nr, nc] of neighbors) {
          const nCell = grid[nr][nc];
          if (!nCell) continue;
          const cl = findCluster(grid, nr, nc, nCell.color);
          if (cl.length > bestCluster.length) bestCluster = cl;
        }
        if (bestCluster.length >= 2) {
          spikeBubblePopMusic.playPop(bestCluster.length);
          triggerSpikeMood('happy', 1.2);
          for (const [cr, cc] of bestCluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            const cell = grid[cr][cc]!;
            spawnPopSparks(pos.x, pos.y, COLOR_SPARK[cell.color], 6);
            fallingRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 100,
              vy: -100,
              bubble: cell,
              life: 0.4,
              isPop: true,
            });
            grid[cr][cc] = null;
          }
          const pts = (bestCluster.length + 1) * 15;
          scoreRef.current += pts;
          addFloat(landedPos.x, landedPos.y, `HARMONY! +${pts}`, '#fde047');
          dropOrphans(grid);
        } else {
          grid[bestR][bestC] = { color: pickRandomColor(stageRef.current, grid) };
          triggerSpikeMood('frustrated', 0.9);
        }
      } else {
        grid[bestR][bestC] = { color: shot.bubble.color };
        const cluster = findCluster(grid, bestR, bestC, shot.bubble.color);
        if (cluster.length >= 3) {
          spikeBubblePopMusic.playPop(cluster.length);
          triggerSpikeMood('happy', 1.1);
          for (const [cr, cc] of cluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            const cell = grid[cr][cc]!;
            spawnPopSparks(pos.x, pos.y, COLOR_SPARK[cell.color], 6);
            fallingRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 100,
              vy: -90,
              bubble: cell,
              life: 0.4,
              isPop: true,
            });
            grid[cr][cc] = null;
          }
          const pts = cluster.length * 10 + (cluster.length - 3) * 10;
          scoreRef.current += pts;
          addFloat(landedPos.x, landedPos.y, `+${pts}`, '#fde047');
          dropOrphans(grid);
        } else {
          triggerSpikeMood('frustrated', 0.9);
        }
      }

      if (freezeShotsRef.current > 0) {
        freezeShotsRef.current -= 1;
      } else {
        shotsUntilDropRef.current -= 1;
        if (shotsUntilDropRef.current <= 0) {
          dropOffsetPxRef.current += Math.round(ROW_H * 0.72);
          shotsUntilDropRef.current = Math.max(5, 8 - Math.floor(stageRef.current / 2));
          addFloat(CANVAS_W / 2, 70, 'CEILING DROP!', '#f87171');
        }
      }

      syncHud();
      checkBoardState();
    },
    [checkBoardState, dropOrphans, syncHud, triggerSpikeMood]
  );

  useEffect(() => {
    if (phase !== 'playing') {
      keysRef.current = {};
      return;
    }
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
      keysRef.current[k] = true;
      if (k === ' ' || k === 'arrowup' || k === 'w') fireShot();
      if (k === 'c' || k === 'shift') swapBubbles();
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [phase, fireShot, swapBubbles]);

  const updateAimFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (CANVAS_W / rect.width);
    const y = (clientY - rect.top) * (CANVAS_H / rect.height);
    if (y >= LAUNCHER_Y - 8) return;
    const ang = Math.atan2(y - LAUNCHER_Y, x - LAUNCHER_X);
    aimAngleRef.current = Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, ang));
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loop = (now: number) => {
      if (lastTimeRef.current === 0) lastTimeRef.current = now;
      const dt = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      if (recoilRef.current > 0) {
        recoilRef.current = Math.max(0, recoilRef.current - dt * 45);
      }

      if (spikeMoodTimerRef.current > 0) {
        spikeMoodTimerRef.current = Math.max(0, spikeMoodTimerRef.current - dt);
      }
      spikeAnimTimeRef.current += dt;

      if (phase === 'playing') {
        const keys = keysRef.current;
        if (keys['arrowleft'] || keys['a']) {
          aimAngleRef.current = Math.max(MIN_ANGLE, aimAngleRef.current - dt * 1.9);
        }
        if (keys['arrowright'] || keys['d']) {
          aimAngleRef.current = Math.min(MAX_ANGLE, aimAngleRef.current + dt * 1.9);
        }

        const shot = shotRef.current;
        if (shot) {
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;

          if (shot.x <= GRID_LEFT + R) {
            shot.x = GRID_LEFT + R;
            shot.vx = -shot.vx;
            spikeBubblePopMusic.playBounce();
          } else if (shot.x >= CANVAS_W - GRID_LEFT - R) {
            shot.x = CANVAS_W - GRID_LEFT - R;
            shot.vx = -shot.vx;
            spikeBubblePopMusic.playBounce();
          }

          let hit = shot.y <= GRID_TOP_BASE + R + dropOffsetPxRef.current;
          if (!hit) {
            for (let r = 0; r < MAX_ROWS && !hit; r++) {
              for (let c = 0; c < rowCols(r); c++) {
                if (!gridRef.current[r][c]) continue;
                const pos = gridToXY(r, c, dropOffsetPxRef.current);
                if (Math.hypot(shot.x - pos.x, shot.y - pos.y) <= DIAM - 3) {
                  hit = true;
                  break;
                }
              }
            }
          }

          if (hit) {
            shotRef.current = null;
            snapAndResolve(shot);
          }
        }
      }

      fallingRef.current = fallingRef.current
        .map((b) => ({
          ...b,
          x: b.x + b.vx * dt,
          y: b.y + b.vy * dt,
          vy: b.vy + (b.isPop ? 180 : 460) * dt,
          life: b.life - dt,
        }))
        .filter((b) => b.life > 0 && b.y < CANVAS_H + 40);

      sparksRef.current = sparksRef.current
        .map((s) => ({
          ...s,
          x: s.x + s.vx * dt,
          y: s.y + s.vy * dt,
          vy: s.vy + 220 * dt,
          life: s.life - dt,
        }))
        .filter((s) => s.life > 0);

      floatsRef.current = floatsRef.current
        .map((f) => ({ ...f, y: f.y - 42 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      let nearDanger = false;
      for (let r = 0; r < MAX_ROWS && !nearDanger; r++) {
        for (let c = 0; c < rowCols(r); c++) {
          if (!gridRef.current[r][c]) continue;
          const pos = gridToXY(r, c, dropOffsetPxRef.current);
          if (pos.y + R >= DANGER_Y - ROW_H * 1.35) {
            nearDanger = true;
            break;
          }
        }
      }
      spikeBubblePopMusic.setDanger(phase === 'playing' && nearDanger);

      const theme = STAGE_THEMES[(stageRef.current - 1) % STAGE_THEMES.length];

      const bgImg = assetsRef.current[theme.bgKey];
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.drawImage(bgImg, 0, 0, CANVAS_W, CANVAS_H);
        ctx.fillStyle = theme.scrim;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      } else {
        const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bg.addColorStop(0, theme.bgTop);
        bg.addColorStop(0.55, theme.bgMid);
        bg.addColorStop(1, theme.bgBot);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      ctx.fillStyle = theme.rail;
      ctx.fillRect(0, 0, GRID_LEFT, CANVAS_H);
      ctx.fillRect(CANVAS_W - GRID_LEFT, 0, GRID_LEFT, CANVAS_H);

      const shakeY =
        phase === 'playing' && freezeShotsRef.current === 0 && shotsUntilDropRef.current <= 2
          ? Math.sin(now * 0.045) * 1.2
          : 0;

      drawThemedCeiling(
        ctx,
        theme,
        GRID_TOP_BASE + dropOffsetPxRef.current + shakeY,
        freezeShotsRef.current > 0,
        now
      );

      ctx.save();
      const dangerPulse = nearDanger ? 0.5 + 0.45 * Math.sin(now * 0.014) : 0.6;
      ctx.strokeStyle = nearDanger
        ? `rgba(248, 113, 113, ${dangerPulse.toFixed(2)})`
        : 'rgba(248, 113, 113, 0.6)';
      ctx.lineWidth = nearDanger ? 2.6 : 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, DANGER_Y);
      ctx.lineTo(CANVAS_W - GRID_LEFT, DANGER_Y);
      ctx.stroke();
      ctx.restore();

      if (phase === 'playing' && !shotRef.current && showGuideRef.current) {
        const { points, hitPoint } = computeAimTrajectory(
          aimAngleRef.current,
          gridRef.current,
          dropOffsetPxRef.current
        );
        ctx.save();
        points.forEach((pt, idx) => {
          const a = Math.max(0.25, 0.95 - idx * 0.015);
          ctx.fillStyle = `rgba(253, 224, 71, ${a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        });
        if (hitPoint) {
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(hitPoint.x, hitPoint.y, R - 2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < rowCols(r); c++) {
          const cell = gridRef.current[r][c];
          if (!cell) continue;
          const pos = gridToXY(r, c, dropOffsetPxRef.current + shakeY);
          drawBubble(ctx, pos.x, pos.y, cell, assetsRef.current, R);
        }
      }

      if (shotRef.current) {
        drawBubble(
          ctx,
          shotRef.current.x,
          shotRef.current.y,
          shotRef.current.bubble,
          assetsRef.current,
          R
        );
      }

      for (const b of fallingRef.current) {
        const alpha = Math.max(0, Math.min(1, b.life / (b.isPop ? 0.4 : 1.0)));
        const rad = b.isPop ? R * (0.4 + alpha * 0.6) : R;
        drawBubble(ctx, b.x, b.y, b.bubble, assetsRef.current, rad, alpha);
      }

      for (const s of sparksRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Active Spike 4x4 animation row & frame
      const activeMood: SpikeMood =
        spikeMoodTimerRef.current > 0
          ? spikeMoodRef.current
          : nearDanger
          ? 'panicked'
          : 'idle';

      const moodRow: 0 | 1 | 2 | 3 =
        activeMood === 'frustrated'
          ? 1
          : activeMood === 'panicked'
          ? 2
          : activeMood === 'happy'
          ? 3
          : 0;

      const fps = activeMood === 'panicked' ? 10 : activeMood === 'happy' ? 8 : 5;
      const moodCol = (Math.floor(spikeAnimTimeRef.current * fps) % SPIKE_SHEET_COLS) as
        | 0
        | 1
        | 2
        | 3;

      drawSpikeLauncher(
        ctx,
        aimAngleRef.current,
        recoilRef.current,
        moodRow,
        moodCol,
        currentRef.current,
        nextRef.current,
        assetsRef.current
      );

      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const f of floatsRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, f.life / 0.95);
        ctx.fillStyle = 'rgba(0,0,0,0.78)';
        ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }

      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [phase, snapAndResolve]);

  const activeTheme = STAGE_THEMES[(hud.stage - 1) % STAGE_THEMES.length];

  return (
    <div style={{ maxWidth: '420px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.5rem',
          fontSize: '0.88rem',
          gap: '0.4rem',
        }}
      >
        <span>Score: {hud.score}</span>
        <span>
          Stg {hud.stage} · {activeTheme.name.split(' ')[0]}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span title="Remaining credits">🪙 {hud.credits}</span>
          <span>{hud.frozen > 0 ? `❄️ ${hud.frozen}` : `Drop: ${hud.shotsLeft}`}</span>
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute' : 'Mute'}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1rem' }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </span>
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '360px',
          margin: '0 auto 0.75rem',
          borderRadius: '14px',
          overflow: 'hidden',
          border: `2px solid ${activeTheme.accent}`,
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.45)',
          touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onMouseMove={(e) => {
            if (phase === 'playing') updateAimFromPointer(e.clientX, e.clientY);
          }}
          onMouseDown={(e) => {
            if (phase !== 'playing') return;
            if (e.button === 2) {
              swapBubbles();
              return;
            }
            updateAimFromPointer(e.clientX, e.clientY);
            fireShot();
          }}
          onContextMenu={(e) => e.preventDefault()}
          onTouchMove={(e) => {
            if (phase === 'playing' && e.touches[0]) {
              updateAimFromPointer(e.touches[0].clientX, e.touches[0].clientY);
            }
          }}
          onTouchEnd={() => {
            if (phase === 'playing') fireShot();
          }}
          style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
        />

        {phase === 'ready' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.82)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.75rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.45rem', color: '#fde047' }}>
              Spike&apos;s Bubble Pop
            </h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              You have <strong>3 credits</strong>. Stage 1 includes an aim guide—beat it to unlock
              guide-free stages (returns on Continue!).
            </p>
            <button type="button" className="mg-btn" style={{ width: 'auto' }} onClick={startNewRun}>
              Insert Credit &amp; Play
            </button>
          </div>
        )}

        {phase === 'continue' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.88)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.75rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.45rem', color: '#fde047' }}>
              Continue?
            </h3>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#f8fafc' }}>
              Score: <strong>{hud.score}</strong> · Credits left: <strong>{hud.credits}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="mg-btn"
                style={{ width: 'auto' }}
                onClick={insertQuarterContinue}
              >
                🪙 Use 1 Credit
              </button>
              <button
                type="button"
                className="mg-btn mg-btn-secondary"
                onClick={() => {
                  creditsRef.current = 0;
                  handleBoardOverflow();
                }}
              >
                End Run
              </button>
            </div>
          </div>
        )}

        {phase === 'gameover' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.86)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.75rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.45rem', color: '#fbbf24' }}>
              Game Over!
            </h3>
            <p style={{ margin: 0, fontSize: '0.95rem', color: '#f8fafc' }}>
              Reached <strong>Stage {hud.stage}</strong> • Score: <strong>{hud.score}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" className="mg-btn" style={{ width: 'auto' }} onClick={startNewRun}>
                ↻ Play Again (3 Credits)
              </button>
              <button type="button" className="mg-btn mg-btn-secondary" onClick={onBack}>
                ← Arcade
              </button>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>
          {hud.guideOn ? 'Guide ON' : 'Guide OFF'} · Aim: Mouse / A-D · Shoot: Click / Space
        </span>
        {phase === 'playing' && (
          <button
            type="button"
            className="mg-btn mg-btn-secondary"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
            onClick={swapBubbles}
          >
            ⇄ Swap (C)
          </button>
        )}
      </div>
    </div>
  );
};

export default SpikeBubblePopGame;