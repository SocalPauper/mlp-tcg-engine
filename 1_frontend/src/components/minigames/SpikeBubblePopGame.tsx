import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { arcadeAudio } from './arcadeAudio';

import spikeLauncherSprite from './assets/spikebubble/spike-launcher.webp';
import bubbleCannonSprite from './assets/spikebubble/bubble-cannon.webp';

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

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

type AssetKey = 'spike' | 'cannon';

const ASSET_PATHS: Record<AssetKey, string> = {
  spike: spikeLauncherSprite,
  cannon: bubbleCannonSprite,
};

const CANVAS_W = 360;
const CANVAS_H = 540;
const COLS = 8; // Even rows have 8, odd rows have 7
const MAX_ROWS = 12;
const R = 21; // Bubble radius
const DIAM = R * 2;
const ROW_H = Math.round(R * Math.sqrt(3)); // ~36px vertical step for hex packing
const GRID_LEFT = Math.round((CANVAS_W - COLS * DIAM) / 2); // 12px side margin
const GRID_TOP_BASE = 24;

const LAUNCHER_X = CANVAS_W / 2;
const LAUNCHER_Y = CANVAS_H - 54;
const DANGER_Y = LAUNCHER_Y - 58;
const SHOT_SPEED = 640;

const MIN_ANGLE = -Math.PI + 0.2;
const MAX_ANGLE = -0.2;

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
  { fill: string; shade: string; rim: string; label: string }
> = {
  twilight: { fill: '#a855f7', shade: '#6b21a8', rim: '#e9d5ff', label: 'T' },
  applejack: { fill: '#ef4444', shade: '#991b1b', rim: '#fecaca', label: 'A' },
  rainbow: { fill: '#06b6d4', shade: '#155e75', rim: '#cffafe', label: 'R' },
  pinkie: { fill: '#ec4899', shade: '#9d174d', rim: '#fbcfe8', label: 'P' },
  fluttershy: { fill: '#facc15', shade: '#a16207', rim: '#fef9c3', label: 'F' },
  rarity: { fill: '#e2e8f0', shade: '#64748b', rim: '#ffffff', label: 'D' },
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
      if (stage >= 2 && r === rowsToFill - 1 && (c === 0 || c === count - 1) && Math.random() < 0.5) {
        continue;
      }
      const color = colors[(r * 2 + Math.floor(Math.random() * colors.length)) % colors.length];
      grid[r][c] = { color };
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
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  ctx.restore();
  return true;
}

function drawCutieMarkIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bubble: BubbleCell
) {
  ctx.save();
  ctx.translate(x, y);

  if (bubble.special === 'wild') {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.fillStyle = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#a855f7'][i];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.32) * 11, Math.sin(a - 0.32) * 11);
      ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
      ctx.lineTo(Math.cos(a + 0.32) * 11, Math.sin(a + 0.32) * 11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (bubble.special === 'bomb') {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.quadraticCurveTo(10, -2, 8, 7);
    ctx.quadraticCurveTo(0, 14, -8, 7);
    ctx.quadraticCurveTo(-10, -2, 0, -13);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (bubble.special === 'freeze') {
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * 10, -Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  switch (bubble.color) {
    case 'twilight': {
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6 - Math.PI / 2;
        const rad = i % 2 === 0 ? 11 : 4.2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'applejack': {
      const pts = [
        [0, -4.5],
        [-5, 3.5],
        [5, 3.5],
      ];
      ctx.fillStyle = '#fef08a';
      pts.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 'rainbow': {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-5, 1);
      ctx.lineTo(0, 1);
      ctx.lineTo(-2, 10);
      ctx.lineTo(6, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'pinkie': {
      const pts: Array<[number, number, string]> = [
        [-4.5, -2.5, '#38bdf8'],
        [4.5, -2.5, '#fde047'],
        [0, -5, '#bae6fd'],
      ];
      pts.forEach(([px, py, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0, 9);
      ctx.stroke();
      break;
    }
    case 'fluttershy': {
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.ellipse(-4.5, -1, 5, 3.5, -0.45, 0, Math.PI * 2);
      ctx.ellipse(4.5, -1, 5, 3.5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-1, -5, 2, 10);
      break;
    }
    case 'rarity': {
      ctx.fillStyle = '#38bdf8';
      const pts = [
        [0, -5],
        [-5, 3],
        [5, 3],
      ];
      pts.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.moveTo(px, py - 5);
        ctx.lineTo(px + 4, py);
        ctx.lineTo(px, py + 5);
        ctx.lineTo(px - 4, py);
        ctx.closePath();
        ctx.fill();
      });
      break;
    }
  }
  ctx.restore();
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bubble: BubbleCell,
  radius = R,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const meta = COLOR_META[bubble.color];

  const grad = ctx.createRadialGradient(
    x - radius * 0.3,
    y - radius * 0.3,
    radius * 0.15,
    x,
    y,
    radius
  );

  if (bubble.special === 'wild') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#c084fc');
    grad.addColorStop(1, '#1e1b4b');
  } else if (bubble.special === 'bomb') {
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(0.55, '#15803d');
    grad.addColorStop(1, '#052e16');
  } else if (bubble.special === 'freeze') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, '#38bdf8');
    grad.addColorStop(1, '#0c4a6e');
  } else {
    grad.addColorStop(0, meta.rim);
    grad.addColorStop(0.42, meta.fill);
    grad.addColorStop(1, meta.shade);
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius - 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawCutieMarkIcon(ctx, x, y, bubble);

  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  ctx.beginPath();
  ctx.ellipse(x - radius * 0.32, y - radius * 0.36, radius * 0.24, radius * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fill();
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

  // Rotating bubble-shooting machine (with recoil kick on fire)
  const cannonDrawn = drawSprite(
    ctx,
    sprites.cannon,
    LAUNCHER_X - Math.cos(angle) * recoilPx,
    LAUNCHER_Y - Math.sin(angle) * recoilPx,
    72,
    84,
    rot
  );

  if (!cannonDrawn) {
    ctx.save();
    ctx.translate(LAUNCHER_X, LAUNCHER_Y);
    ctx.rotate(rot);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-8, -46, 16, 40, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Spike sprite beside/behind the launcher
  const spikeDrawn = drawSprite(
    ctx,
    sprites.spike,
    LAUNCHER_X + 64,
    LAUNCHER_Y + 12,
    74,
    74
  );

  if (!spikeDrawn) {
    ctx.save();
    ctx.translate(LAUNCHER_X + 64, LAUNCHER_Y + 18);
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(0, -14, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Loaded current bubble
  drawBubble(ctx, LAUNCHER_X, LAUNCHER_Y, current, R);

  // Next bubble queue badge
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(LAUNCHER_X - 96, LAUNCHER_Y - 16, 48, 42, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', LAUNCHER_X - 72, LAUNCHER_Y + 21);
  ctx.restore();
  drawBubble(ctx, LAUNCHER_X - 72, LAUNCHER_Y + 1, next, 13);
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

    if (i % 3 === 0) {
      points.push({ x, y });
    }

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
  const floatsRef = useRef<FloatText[]>([]);

  const aimAngleRef = useRef<number>(-Math.PI / 2);
  const recoilRef = useRef<number>(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const stageRef = useRef<number>(1);
  const scoreRef = useRef<number>(0);
  const shotsUntilDropRef = useRef<number>(7);
  const dropOffsetPxRef = useRef<number>(0);
  const freezeShotsRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());
  const [hud, setHud] = useState({
    score: 0,
    stage: 1,
    shotsLeft: 7,
    frozen: 0,
  });

  useEffect(() => {
    (Object.keys(ASSET_PATHS) as AssetKey[]).forEach((key) => {
      const img = new Image();
      img.src = ASSET_PATHS[key];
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
      shotsLeft: shotsUntilDropRef.current,
      frozen: freezeShotsRef.current,
    });
  }, []);

  const addFloat = (x: number, y: number, text: string, color: string) => {
    floatsRef.current.push({ x, y, text, color, life: 0.9 });
  };

  const resetGame = useCallback(() => {
    const g = buildStageGrid(1);
    gridRef.current = g;
    stageRef.current = 1;
    scoreRef.current = 0;
    shotsUntilDropRef.current = 7;
    dropOffsetPxRef.current = 0;
    freezeShotsRef.current = 0;
    recoilRef.current = 0;
    shotRef.current = null;
    fallingRef.current = [];
    floatsRef.current = [];
    currentRef.current = { color: pickRandomColor(1, g) };
    nextRef.current = { color: pickRandomColor(1, g) };
    aimAngleRef.current = -Math.PI / 2;
    completedRef.current = false;
    syncHud();
    setPhase('playing');
    arcadeAudio.startMusic('memory');
  }, [syncHud]);

  useEffect(() => {
    return () => {
      arcadeAudio.stopMusic();
    };
  }, []);

  const toggleSound = useCallback(() => {
    arcadeAudio.unlock();
    setMuted(arcadeAudio.toggleMute());
  }, []);

  const swapBubbles = useCallback(() => {
    if (phase !== 'playing' || shotRef.current) return;
    arcadeAudio.unlock();
    arcadeAudio.sfxFlip();
    const tmp = currentRef.current;
    currentRef.current = nextRef.current;
    nextRef.current = tmp;
  }, [phase]);

  const fireShot = useCallback(() => {
    if (phase !== 'playing' || shotRef.current) return;
    arcadeAudio.unlock();
    arcadeAudio.sfxFlip();
    const ang = aimAngleRef.current;
    recoilRef.current = 9;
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

  const endGame = useCallback(() => {
    setPhase('gameover');
    arcadeAudio.stopMusic();
    arcadeAudio.sfxGameOver();
    if (!completedRef.current) {
      completedRef.current = true;
      onComplete({
        gameId: 'spike_bubble_pop',
        score: scoreRef.current,
        meta: { stage: stageRef.current },
      });
    }
  }, [onComplete]);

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
      dropOffsetPxRef.current = 0;
      shotsUntilDropRef.current = Math.max(5, 8 - Math.floor(stageRef.current / 2));
      const newGrid = buildStageGrid(stageRef.current);
      gridRef.current = newGrid;
      currentRef.current = { color: pickRandomColor(stageRef.current, newGrid) };
      nextRef.current = { color: pickRandomColor(stageRef.current, newGrid) };
      arcadeAudio.sfxCorrect();
      addFloat(CANVAS_W / 2, CANVAS_H / 2 - 40, `STAGE ${stageRef.current}! +${bonus}`, '#4ade80');
      syncHud();
      return;
    }

    if (crossedDanger) {
      endGame();
    }
  }, [endGame, syncHud]);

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
        arcadeAudio.sfxMatch();
        let cleared = 0;
        for (let r = 0; r < MAX_ROWS; r++) {
          for (let c = 0; c < rowCols(r); c++) {
            const cell = grid[r][c];
            if (!cell) continue;
            const pos = gridToXY(r, c, dropOffsetPxRef.current);
            if (Math.hypot(pos.x - landedPos.x, pos.y - landedPos.y) <= DIAM * 1.45) {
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
        arcadeAudio.sfxCorrect();
        addFloat(landedPos.x, landedPos.y, 'CEILING FROZEN!', '#38bdf8');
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
          arcadeAudio.sfxMatch();
          for (const [cr, cc] of bestCluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            fallingRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 100,
              vy: -100,
              bubble: grid[cr][cc]!,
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
          arcadeAudio.sfxMatch();
          for (const [cr, cc] of cluster) {
            const pos = gridToXY(cr, cc, dropOffsetPxRef.current);
            fallingRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 100,
              vy: -90,
              bubble: grid[cr][cc]!,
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
          } else if (shot.x >= CANVAS_W - GRID_LEFT - R) {
            shot.x = CANVAS_W - GRID_LEFT - R;
            shot.vx = -shot.vx;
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

      floatsRef.current = floatsRef.current
        .map((f) => ({ ...f, y: f.y - 42 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, '#1e1b4b');
      bg.addColorStop(0.55, '#31105c');
      bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.fillRect(0, 0, GRID_LEFT, CANVAS_H);
      ctx.fillRect(CANVAS_W - GRID_LEFT, 0, GRID_LEFT, CANVAS_H);

      ctx.fillStyle = freezeShotsRef.current > 0 ? '#38bdf8' : '#78350f';
      ctx.fillRect(GRID_LEFT, 0, CANVAS_W - GRID_LEFT * 2, GRID_TOP_BASE + dropOffsetPxRef.current);
      ctx.strokeStyle = freezeShotsRef.current > 0 ? '#e0f2fe' : '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, GRID_TOP_BASE + dropOffsetPxRef.current);
      ctx.lineTo(CANVAS_W - GRID_LEFT, GRID_TOP_BASE + dropOffsetPxRef.current);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, DANGER_Y);
      ctx.lineTo(CANVAS_W - GRID_LEFT, DANGER_Y);
      ctx.stroke();
      ctx.restore();

      if (phase === 'playing' && !shotRef.current) {
        const { points, hitPoint } = computeAimTrajectory(
          aimAngleRef.current,
          gridRef.current,
          dropOffsetPxRef.current
        );
        ctx.save();
        points.forEach((pt, idx) => {
          const a = Math.max(0.18, 0.85 - idx * 0.015);
          ctx.fillStyle = `rgba(253, 224, 71, ${a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        });
        if (hitPoint) {
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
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
          const pos = gridToXY(r, c, dropOffsetPxRef.current);
          drawBubble(ctx, pos.x, pos.y, cell, R);
        }
      }

      if (shotRef.current) {
        drawBubble(ctx, shotRef.current.x, shotRef.current.y, shotRef.current.bubble, R);
      }

      for (const b of fallingRef.current) {
        const alpha = Math.max(0, Math.min(1, b.life / (b.isPop ? 0.4 : 1.0)));
        const rad = b.isPop ? R * (0.4 + alpha * 0.6) : R;
        drawBubble(ctx, b.x, b.y, b.bubble, rad, alpha);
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
        ctx.globalAlpha = Math.max(0, f.life / 0.9);
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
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

  return (
    <div style={{ maxWidth: '420px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.5rem',
          fontSize: '0.9rem',
        }}
      >
        <span>Score: {hud.score}</span>
        <span>Stage: {hud.stage}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>
            {hud.frozen > 0 ? `❄️ ${hud.frozen}` : `Drop: ${hud.shotsLeft}`}
          </span>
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
          border: '2px solid rgba(251, 191, 36, 0.5)',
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
              background: 'rgba(15, 23, 42, 0.8)',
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
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              Match 3+ Cutie Marks to pop them and drop hanging clusters! Bounce shots off the walls, right-click or press <strong>C</strong> to swap bubbles.
            </p>
            <button type="button" className="mg-btn" style={{ width: 'auto' }} onClick={resetGame}>
              Start Popping
            </button>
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
              <button type="button" className="mg-btn" style={{ width: 'auto' }} onClick={resetGame}>
                ↻ Play Again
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
          Aim: Mouse / A-D • Shoot: Click / Space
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