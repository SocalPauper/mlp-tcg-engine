import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { arcadeAudio } from './arcadeAudio';
import { spikeBubblePopMusic } from './SpikeBubblePopGameMusic';

import spikeLauncherSprite from './assets/spikebubble/spike-launcher.webp';
import bubbleCannonSprite from './assets/spikebubble/bubble-cannon.webp';
import twilightMarkSprite from './assets/spikebubble/twilight-sparkle.webp';
import applejackMarkSprite from './assets/spikebubble/apple-jack.webp';
import derpyMarkSprite from './assets/spikebubble/derpy.webp';
import fluttershyMarkSprite from './assets/spikebubble/fluttershy.webp';
import pinkieMarkSprite from './assets/spikebubble/pinkie.webp';
import rainbowMarkSprite from './assets/spikebubble/rainbow-dash.webp';
import rarityMarkSprite from './assets/spikebubble/rarity.webp';

type BubbleColor =
  | 'twilight'
  | 'applejack'
  | 'rainbow'
  | 'pinkie'
  | 'fluttershy'
  | 'rarity';

type SpecialType = 'wild' | 'bomb' | 'freeze' | null;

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
  bgTop: string;
  bgMid: string;
  bgBot: string;
  rail: string;
  ceilingFill: string;
  ceilingStroke: string;
  accent: string;
}

type AssetKey =
  | 'spike'
  | 'cannon'
  | 'mark_twilight'
  | 'mark_applejack'
  | 'mark_rainbow'
  | 'mark_pinkie'
  | 'mark_fluttershy'
  | 'mark_rarity'
  | 'mark_derpy';

const ASSET_PATHS: Record<AssetKey, string> = {
  spike: spikeLauncherSprite,
  cannon: bubbleCannonSprite,
  mark_twilight: twilightMarkSprite,
  mark_applejack: applejackMarkSprite,
  mark_rainbow: rainbowMarkSprite,
  mark_pinkie: pinkieMarkSprite,
  mark_fluttershy: fluttershyMarkSprite,
  mark_rarity: rarityMarkSprite,
  mark_derpy: derpyMarkSprite,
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
const SHOT_SPEED = 670;
const INITIAL_CREDITS = 3;

const MIN_ANGLE = -Math.PI + 0.2;
const MAX_ANGLE = -0.2;

const STAGE_THEMES: StageTheme[] = [
  {
    name: 'Canterlot Night',
    bgTop: '#1e1b4b',
    bgMid: '#31105c',
    bgBot: '#090d1e',
    rail: 'rgba(251, 191, 36, 0.22)',
    ceilingFill: '#581c87',
    ceilingStroke: '#fde047',
    accent: '#fde047',
  },
  {
    name: 'Sweet Apple Dusk',
    bgTop: '#451a03',
    bgMid: '#7c2d12',
    bgBot: '#1c1917',
    rail: 'rgba(251, 146, 60, 0.26)',
    ceilingFill: '#9a3412',
    ceilingStroke: '#fdba74',
    accent: '#fb923c',
  },
  {
    name: 'Cloudsdale Sky',
    bgTop: '#0c4a6e',
    bgMid: '#0369a1',
    bgBot: '#0f172a',
    rail: 'rgba(125, 211, 252, 0.26)',
    ceilingFill: '#075985',
    ceilingStroke: '#bae6fd',
    accent: '#7dd3fc',
  },
  {
    name: 'Crystal Empire',
    bgTop: '#4c0519',
    bgMid: '#831843',
    bgBot: '#18181b',
    rail: 'rgba(244, 114, 182, 0.26)',
    ceilingFill: '#9d174d',
    ceilingStroke: '#fbcfe8',
    accent: '#f472b6',
  },
  {
    name: 'Everfree Glow',
    bgTop: '#052e16',
    bgMid: '#14532d',
    bgBot: '#09090b',
    rail: 'rgba(74, 222, 128, 0.24)',
    ceilingFill: '#166534',
    ceilingStroke: '#bbf7d0',
    accent: '#4ade80',
  },
];

const COLOR_LIST: BubbleColor[] = [
  'twilight',
  'applejack',
  'rainbow',
  'pinkie',
  'fluttershy',
  'rarity',
];

const COLOR_META: Record<
  BubbleColor,
  { core: string; mid: string; edge: string; rim: string; plate: string; spark: string }
> = {
  twilight: {
    core: '#e9d5ff',
    mid: '#8b5cf6',
    edge: '#4c1d95',
    rim: '#f5f3ff',
    plate: 'rgba(255, 255, 255, 0.84)',
    spark: '#c084fc',
  },
  applejack: {
    core: '#fed7aa',
    mid: '#ea580c',
    edge: '#7c2d12',
    rim: '#ffedd5',
    plate: 'rgba(255, 251, 235, 0.88)',
    spark: '#fb923c',
  },
  rainbow: {
    core: '#bae6fd',
    mid: '#0284c7',
    edge: '#0c4a6e',
    rim: '#e0f2fe',
    plate: 'rgba(240, 249, 255, 0.86)',
    spark: '#38bdf8',
  },
  pinkie: {
    core: '#fbcfe8',
    mid: '#ec4899',
    edge: '#831843',
    rim: '#fdf2f8',
    plate: 'rgba(255, 255, 255, 0.86)',
    spark: '#f472b6',
  },
  fluttershy: {
    core: '#fef08a',
    mid: '#eab308',
    edge: '#854d0e',
    rim: '#fefce8',
    plate: 'rgba(255, 255, 240, 0.9)',
    spark: '#fde047',
  },
  rarity: {
    core: '#ffffff',
    mid: '#94a3b8',
    edge: '#334155',
    rim: '#f8fafc',
    plate: 'rgba(255, 255, 255, 0.94)',
    spark: '#e2e8f0',
  },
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
  if (roll < 0.13) return { color: 'rarity', special: 'freeze' };
  return { color: pickRandomColor(stage, grid) };
}

function buildStageGrid(stage: number): Array<Array<BubbleCell | null>> {
  const grid = makeEmptyGrid();
  const rowsToFill = Math.min(6, 4 + Math.floor((stage - 1) / 2));
  const poolSize = Math.min(COLOR_LIST.length, 4 + Math.floor((stage - 1) / 1));
  const colors = COLOR_LIST.slice(0, poolSize);

  for (let r = 0; r < rowsToFill; r++) {
    const count = rowCols(r);
    for (let c = 0; c < count; c++) {
      const patternIdx = (r + stage + (c % 2)) % colors.length;
      if (stage >= 2 && r === rowsToFill - 1 && (c + stage) % 4 === 0) continue;
      grid[r][c] = { color: colors[patternIdx] };
    }
  }
  return grid;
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

function drawContainedSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  maxBox: number
) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return;
  const scale = Math.min(maxBox / iw, maxBox / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
}

function drawSpecialBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  special: SpecialType,
  sprites: Partial<Record<AssetKey, HTMLImageElement>>
) {
  const s = radius / R;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  if (special === 'wild') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? 12.5 : 5.2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
  } else if (special === 'bomb') {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(0, -12.5);
    ctx.lineTo(4.5, -3.5);
    ctx.lineTo(12.5, 0);
    ctx.lineTo(4.5, 3.5);
    ctx.lineTo(0, 12.5);
    ctx.lineTo(-4.5, 3.5);
    ctx.lineTo(-12.5, 0);
    ctx.lineTo(-4.5, -3.5);
    ctx.closePath();
    ctx.fill();
  } else if (special === 'freeze') {
    const derpyImg = sprites.mark_derpy;
    if (derpyImg && derpyImg.complete && derpyImg.naturalWidth > 0) {
      drawContainedSprite(ctx, derpyImg, 0, 0, 26);
    } else {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -10.5, Math.sin(a) * -10.5);
        ctx.lineTo(Math.cos(a) * 10.5, Math.sin(a) * 10.5);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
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
  const meta = COLOR_META[bubble.color];

  // 1. Vibrant glass sphere base (keeps instant Puzzle Bobble color readability)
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
    sphereGrad.addColorStop(0, '#dcfce7');
    sphereGrad.addColorStop(0.48, '#16a34a');
    sphereGrad.addColorStop(1, '#052e16');
  } else if (bubble.special === 'freeze') {
    sphereGrad.addColorStop(0, '#e0f2fe');
    sphereGrad.addColorStop(0.48, '#0284c7');
    sphereGrad.addColorStop(1, '#082f49');
  } else {
    sphereGrad.addColorStop(0, meta.core);
    sphereGrad.addColorStop(0.48, meta.mid);
    sphereGrad.addColorStop(1, meta.edge);
  }

  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, radius - 0.8), 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();

  // Clip interior contents inside the sphere
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.5, radius - 2.0), 0, Math.PI * 2);
  ctx.clip();

  if (bubble.special === 'wild' || bubble.special === 'bomb' || bubble.special === 'freeze') {
    drawSpecialBadge(ctx, x, y, radius, bubble.special, sprites);
  } else {
    const markKey = `mark_${bubble.color}` as AssetKey;
    const markImg = sprites[markKey];

    // Compact frosted inner disc so the thick colored glass rim remains dominant
    const plateR = radius * 0.56;
    ctx.fillStyle = meta.plate;
    ctx.beginPath();
    ctx.arc(x, y, plateR, 0, Math.PI * 2);
    ctx.fill();

    if (markImg && markImg.complete && markImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, plateR - 0.6, 0, Math.PI * 2);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawContainedSprite(ctx, markImg, x, y, plateR * 1.9);
      ctx.restore();
    }

    // Subtle colored ring around the inner core to tie it into the glass
    ctx.strokeStyle = meta.edge;
    ctx.globalAlpha = alpha * 0.45;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(x, y, plateR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // Soft bottom bounce light inside the orb (adds spherical depth)
  const bounce = ctx.createRadialGradient(
    x + radius * 0.2,
    y + radius * 0.65,
    1,
    x,
    y + radius * 0.5,
    radius * 0.7
  );
  bounce.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  bounce.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = bounce;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

  // Classic Puzzle Bobble glossy crescent highlight (top-left)
  const gloss = ctx.createLinearGradient(
    x - radius * 0.65,
    y - radius * 0.85,
    x + radius * 0.1,
    y + radius * 0.05
  );
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
  gloss.addColorStop(0.55, 'rgba(255, 255, 255, 0.18)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gloss;
  ctx.beginPath();
  ctx.ellipse(
    x - radius * 0.3,
    y - radius * 0.4,
    radius * 0.42,
    radius * 0.22,
    -0.55,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Secondary pinpoint catchlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(x + radius * 0.36, y + radius * 0.36, Math.max(1, radius * 0.08), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Crisp outer rim
  ctx.strokeStyle = bubble.special ? 'rgba(255, 255, 255, 0.88)' : meta.rim;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, radius - 1), 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawSpikeLauncher(
  ctx: CanvasRenderingContext2D,
  angle: number,
  recoilPx: number,
  current: BubbleCell,
  next: BubbleCell,
  sprites: Partial<Record<AssetKey, HTMLImageElement>>
) {
  const rot = angle + Math.PI / 2;

  // Spike on the left
  const spikeDrawn = drawSprite(
    ctx,
    sprites.spike,
    LAUNCHER_X - 78,
    LAUNCHER_Y + 12,
    72,
    72
  );
  if (!spikeDrawn) {
    ctx.save();
    ctx.translate(LAUNCHER_X - 78, LAUNCHER_Y + 16);
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Cannon mount seated cleanly behind the active bubble
  const cannonX = LAUNCHER_X - Math.cos(angle) * recoilPx;
  const cannonY = LAUNCHER_Y + 14 - Math.sin(angle) * recoilPx;
  const cannonDrawn = drawSprite(ctx, sprites.cannon, cannonX, cannonY, 64, 76, rot);
  if (!cannonDrawn) {
    ctx.save();
    ctx.translate(cannonX, cannonY);
    ctx.rotate(rot);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-7, -36, 14, 30);
    ctx.restore();
  }

  // Active glass bubble
  drawBubble(ctx, LAUNCHER_X, LAUNCHER_Y, current, sprites, R);

  // NEXT bubble pod
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(LAUNCHER_X + 48, LAUNCHER_Y - 16, 48, 42, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', LAUNCHER_X + 72, LAUNCHER_Y + 21);
  ctx.restore();
  drawBubble(ctx, LAUNCHER_X + 72, LAUNCHER_Y + 1, next, sprites, 13);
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
    addFloat(CANVAS_W / 2, CANVAS_H / 2, 'CONTINUE! AIM GUIDE ON', '#fde047');
    syncHud();
    setPhase('playing');
    spikeBubblePopMusic.setDanger(false);
    spikeBubblePopMusic.startLoop();
  }, [syncHud]);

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
    recoilRef.current = 10;
    shotRef.current = {
      x: LAUNCHER_X,
      y: LAUNCHER_Y,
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

  const dropOrphans = useCallback((grid: Array<Array<BubbleCell | null>>) => {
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
      addFloat(CANVAS_W / 2, 180, `DROP x${dropped} +${bonus}!`, '#fde047');
    }
  }, []);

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
  }, [handleBoardOverflow, syncHud]);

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
        let cleared = 0;
        for (let r = 0; r < MAX_ROWS; r++) {
          for (let c = 0; c < rowCols(r); c++) {
            const cell = grid[r][c];
            if (!cell) continue;
            const pos = gridToXY(r, c, dropOffsetPxRef.current);
            if (Math.hypot(pos.x - landedPos.x, pos.y - landedPos.y) <= DIAM * 1.45) {
              spawnPopSparks(pos.x, pos.y, COLOR_META[cell.color].spark, 7);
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
          for (const [cr, cc] of bestCluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            const cell = grid[cr][cc]!;
            spawnPopSparks(pos.x, pos.y, COLOR_META[cell.color].spark, 6);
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
        }
      } else {
        grid[bestR][bestC] = { color: shot.bubble.color };
        const cluster = findCluster(grid, bestR, bestC, shot.bubble.color);
        if (cluster.length >= 3) {
          spikeBubblePopMusic.playPop(cluster.length);
          for (const [cr, cc] of cluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            const cell = grid[cr][cc]!;
            spawnPopSparks(pos.x, pos.y, COLOR_META[cell.color].spark, 6);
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
    [checkBoardState, dropOrphans, syncHud]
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

      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, theme.bgTop);
      bg.addColorStop(0.55, theme.bgMid);
      bg.addColorStop(1, theme.bgBot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.fillStyle = theme.rail;
      ctx.fillRect(0, 0, GRID_LEFT, CANVAS_H);
      ctx.fillRect(CANVAS_W - GRID_LEFT, 0, GRID_LEFT, CANVAS_H);

      // Subtle ceiling shake when drop is imminent
      const shakeY =
        phase === 'playing' && freezeShotsRef.current === 0 && shotsUntilDropRef.current <= 2
          ? Math.sin(now * 0.045) * 1.2
          : 0;

      ctx.fillStyle = freezeShotsRef.current > 0 ? '#0284c7' : theme.ceilingFill;
      ctx.fillRect(
        GRID_LEFT,
        0,
        CANVAS_W - GRID_LEFT * 2,
        GRID_TOP_BASE + dropOffsetPxRef.current + shakeY
      );
      ctx.strokeStyle = freezeShotsRef.current > 0 ? '#e0f2fe' : theme.ceilingStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, GRID_TOP_BASE + dropOffsetPxRef.current + shakeY);
      ctx.lineTo(CANVAS_W - GRID_LEFT, GRID_TOP_BASE + dropOffsetPxRef.current + shakeY);
      ctx.stroke();

      ctx.save();
      const dangerPulse = nearDanger ? 0.5 + 0.45 * Math.sin(now * 0.014) : 0.55;
      ctx.strokeStyle = nearDanger
        ? `rgba(248, 113, 113, ${dangerPulse.toFixed(2)})`
        : 'rgba(248, 113, 113, 0.55)';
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
          const a = Math.max(0.2, 0.9 - idx * 0.015);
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

      drawSpikeLauncher(
        ctx,
        aimAngleRef.current,
        recoilRef.current,
        currentRef.current,
        nextRef.current,
        assetsRef.current
      );

      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const f of floatsRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, f.life / 0.95);
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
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
              background: 'rgba(15, 23, 42, 0.84)',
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
              background: 'rgba(15, 23, 42, 0.9)',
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
              background: 'rgba(15, 23, 42, 0.88)',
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