import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { sweetAppleAudio } from './sweetAppleAudio';
import ponyCatchSheet from './assets/sweetapplecatch/pony-catch-sheet.webp';
import orchardBgImg from './assets/sweetapplecatch/background.webp';
import itemsSheetImg from './assets/sweetapplecatch/items.webp';
import applejackFront from './assets/sweetapplecatch/applejack-front.webp';
import rainbowDashFront from './assets/sweetapplecatch/rainbow-dash-front.webp';
import pinkieFront from './assets/sweetapplecatch/pinkie-front.webp';
import twilightFront from './assets/sweetapplecatch/twilight-front.webp';
import fluttershyFront from './assets/sweetapplecatch/fluttershy-front.webp';
import rarityFront from './assets/sweetapplecatch/rarity-front.webp';

type PonyId =
  | 'applejack'
  | 'rainbow_dash'
  | 'pinkie_pie'
  | 'twilight_sparkle'
  | 'fluttershy'
  | 'rarity'
  | 'muffins';

interface PonyDef {
  id: PonyId;
  row: number;
  name: string;
  perkTitle: string;
  perkDesc: string;
  abilityName: string;
  abilityCooldown: number;
  abilityDuration: number;
  color: string;
  accent: string;
  baseSpeed: number;
  emoji: string;
  portrait?: string;
}

const SHEET_COLS = 4;
const SHEET_ROWS = 7;

const PONIES: PonyDef[] = [
  {
    id: 'applejack',
    row: 0,
    name: 'Applejack',
    perkTitle: 'Harvest Magnet',
    perkDesc: 'Pulls nearby apples toward her basket; wide catch radius.',
    abilityName: 'MAGNETIC HARVEST',
    abilityCooldown: 12,
    abilityDuration: 5.0,
    color: '#f59e0b',
    accent: '#ef4444',
    baseSpeed: 360,
    emoji: '🍎',
    portrait: applejackFront,
  },
  {
    id: 'rainbow_dash',
    row: 1,
    name: 'Rainbow Dash',
    perkTitle: 'Sonic Dash',
    perkDesc: 'Fastest movement + rainboom dash across the orchard.',
    abilityName: 'SONIC RAIN-DASH',
    abilityCooldown: 7,
    abilityDuration: 0.35,
    color: '#0ea5e9',
    accent: '#f43f5e',
    baseSpeed: 460,
    emoji: '⚡',
    portrait: rainbowDashFront,
  },
  {
    id: 'pinkie_pie',
    row: 2,
    name: 'Pinkie Pie',
    perkTitle: 'Party Bounce',
    perkDesc: 'Bounces one missed good item back up every 12s.',
    abilityName: 'CONFETTI TRAMPOLINE',
    abilityCooldown: 12,
    abilityDuration: 1.0,
    color: '#ec4899',
    accent: '#fbbf24',
    baseSpeed: 380,
    emoji: '🎈',
    portrait: pinkieFront,
  },
  {
    id: 'twilight_sparkle',
    row: 3,
    name: 'Twilight Sparkle',
    perkTitle: 'Telekinesis Catch',
    perkDesc: 'Magic aura catches across a huge horizontal arc.',
    abilityName: 'MAGIC TRACTOR AURA',
    abilityCooldown: 14,
    abilityDuration: 4.5,
    color: '#8b5cf6',
    accent: '#c084fc',
    baseSpeed: 350,
    emoji: '⭐',
    portrait: twilightFront,
  },
  {
    id: 'fluttershy',
    row: 4,
    name: 'Fluttershy',
    perkTitle: 'Gentle Breeze',
    perkDesc: 'Slows gravity so combos are easier to chain.',
    abilityName: 'ORCHARD BREEZE',
    abilityCooldown: 14,
    abilityDuration: 5.0,
    color: '#eab308',
    accent: '#f472b6',
    baseSpeed: 340,
    emoji: '🦋',
    portrait: fluttershyFront,
  },
  {
    id: 'rarity',
    row: 5,
    name: 'Rarity',
    perkTitle: 'Golden Touch',
    perkDesc: 'Higher golden-apple rate; ability turns active apples to gold.',
    abilityName: 'GOLDEN HARVEST',
    abilityCooldown: 15,
    abilityDuration: 1.0,
    color: '#d8b4fe',
    accent: '#fbbf24',
    baseSpeed: 350,
    emoji: '💎',
    portrait: rarityFront,
  },
  {
    id: 'muffins',
    row: 6,
    name: 'Muffins (Derpy)',
    perkTitle: 'Muffin Rain!',
    perkDesc: 'Spawns a muffin shower + heals 1 heart if below max.',
    abilityName: 'MUFFIN SHOWER',
    abilityCooldown: 16,
    abilityDuration: 3.5,
    color: '#94a3b8',
    accent: '#fde047',
    baseSpeed: 385,
    emoji: '🧁',
  },
];

type ItemKind =
  | 'red_apple'
  | 'golden_apple'
  | 'muffin'
  | 'heart'
  | 'rotten_apple'
  | 'branch'
  | 'rock';

const ITEM_CELLS: Record<Exclude<ItemKind, 'heart'>, { row: number; col: number }> = {
  red_apple: { row: 0, col: 0 },
  muffin: { row: 0, col: 2 },
  golden_apple: { row: 1, col: 0 },
  branch: { row: 2, col: 0 },
  rotten_apple: { row: 2, col: 1 },
  rock: { row: 2, col: 2 },
};

const DASH_COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6'];

interface FallingItem {
  id: number;
  x: number;
  y: number;
  vy: number;
  vx: number;
  kind: ItemKind;
  size: number;
  rot: number;
  vRot: number;
  bounced?: boolean;
  telegraph?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  alpha: number;
}

interface FloatText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface TrailGhost {
  x: number;
  y: number;
  alpha: number;
  color: string;
}

interface HudState {
  score: number;
  lives: number;
  combo: number;
  mult: number;
  wave: number;
  abilityCd: number;
  abilityActive: boolean;
  frenzyActive: boolean;
  abilityName: string;
}

const CANVAS_W = 640;
const CANVAS_H = 400;
const BASKET_OFFSET_Y = 66;
const MAX_LIVES = 4;

function stripWhiteToAlpha(img: HTMLImageElement, threshold = 240): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ictx = c.getContext('2d');
  if (!ictx) return c;
  ictx.drawImage(img, 0, 0);
  const imgData = ictx.getImageData(0, 0, c.width, c.height);
  const px = imgData.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] >= threshold && px[i + 1] >= threshold && px[i + 2] >= threshold) {
      px[i + 3] = 0;
    }
  }
  ictx.putImageData(imgData, 0, 0);
  return c;
}

function drawSheetSpriteZoomed(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  row: number,
  col: number,
  cols: number,
  rows: number,
  targetHeight: number,
  facing: 1 | -1
) {
  const cellW = sheet.naturalWidth / cols;
  const cellH = sheet.naturalHeight / rows;
  if (cellW <= 0 || cellH <= 0) return;

  const padX = cellW * 0.14;
  const padY = cellH * 0.06;
  const sx = col * cellW + padX;
  const sy = row * cellH + padY;
  const sWidth = cellW - padX * 2;
  const sHeight = cellH - padY * 2;

  const scale = targetHeight / sHeight;
  const drawW = sWidth * scale;
  const drawH = sHeight * scale;

  ctx.save();
  ctx.scale(facing, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sheet, sx, sy, sWidth, sHeight, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawHeartPickup(ctx: CanvasRenderingContext2D, pulse: number) {
  const s = 1 + pulse * 0.08;
  ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 22 + pulse * 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 228, 230, 0.55)';
  ctx.beginPath();
  ctx.arc(0, 0, 15 + pulse * 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = '#e11d48';
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.bezierCurveTo(-16, 2, -16, -12, -6, -12);
  ctx.bezierCurveTo(-1, -12, 0, -7, 0, -6);
  ctx.bezierCurveTo(0, -7, 1, -12, 6, -12);
  ctx.bezierCurveTo(16, -12, 16, 2, 0, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.beginPath();
  ctx.ellipse(-6, -6, 3.2, 1.8, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function getMultiplier(combo: number): number {
  if (combo >= 20) return 4;
  if (combo >= 12) return 3;
  if (combo >= 5) return 2;
  return 1;
}

export const SweetAppleCatchGame: React.FC<MiniGameProps> = ({
  onComplete,
  onBack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  const [phase, setPhase] = useState<'select' | 'playing' | 'gameover' | 'victory'>('select');
  const [selectedPony, setSelectedPony] = useState<PonyDef>(PONIES[0]);
  const [muted, setMuted] = useState<boolean>(() => sweetAppleAudio.isMuted());

  const sheetRef = useRef<HTMLImageElement | null>(null);
  const bgRef = useRef<HTMLImageElement | null>(null);
  const itemsKeyedRef = useRef<HTMLCanvasElement | null>(null);

  const playerXRef = useRef<number>(CANVAS_W / 2);
  const playerTargetXRef = useRef<number>(CANVAS_W / 2);
  const playerSpeedRef = useRef<number>(360);
  const facingRef = useRef<1 | -1>(1);
  const isMovingRef = useRef<boolean>(false);
  const catchPoseTimerRef = useRef<number>(0);
  const happyPoseTimerRef = useRef<number>(0);

  const scoreRef = useRef<number>(0);
  const livesRef = useRef<number>(MAX_LIVES);
  const comboRef = useRef<number>(0);
  const maxComboRef = useRef<number>(0);
  const waveRef = useRef<number>(1);
  const itemsCaughtRef = useRef<number>(0);
  const playTimeRef = useRef<number>(0);

  const abilityCdTimerRef = useRef<number>(0);
  const abilityActiveTimerRef = useRef<number>(0);
  const abilityReadyRef = useRef<boolean>(true);
  const pinkieSaveCdRef = useRef<number>(0);

  const frenzyTimerRef = useRef<number>(0);
  const nextFrenzyInRef = useRef<number>(16);
  const frenzyBannerRef = useRef<number>(0);
  const heartCooldownRef = useRef<number>(14);

  const lastSpawnXRef = useRef<number>(CANVAS_W / 2);
  const lastSpawnTimeRef = useRef<number>(0);

  const itemsRef = useRef<FallingItem[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const trailsRef = useRef<TrailGhost[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const keysRef = useRef<Record<string, boolean>>({});
  const nextIdRef = useRef<number>(1);
  const spawnTimerRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);

  const lastHudRef = useRef<HudState>({
    score: 0,
    lives: MAX_LIVES,
    combo: 0,
    mult: 1,
    wave: 1,
    abilityCd: 0,
    abilityActive: false,
    frenzyActive: false,
    abilityName: 'ABILITY READY',
  });

  const [hud, setHud] = useState<HudState>(lastHudRef.current);

  const [finalStats, setFinalStats] = useState({
    score: 0,
    wave: 1,
    caught: 0,
    maxCombo: 0,
    ponyName: 'Applejack',
  });

  useEffect(() => {
    const ponyImg = new Image();
    ponyImg.src = ponyCatchSheet;
    ponyImg.onload = () => {
      sheetRef.current = ponyImg;
    };

    const bgImg = new Image();
    bgImg.src = orchardBgImg;
    bgImg.onload = () => {
      bgRef.current = bgImg;
    };

    const itemsImg = new Image();
    itemsImg.src = itemsSheetImg;
    itemsImg.onload = () => {
      itemsKeyedRef.current = stripWhiteToAlpha(itemsImg);
    };

    return () => {
      sweetAppleAudio.stopMusic();
    };
  }, []);

  const toggleSound = useCallback(() => {
    sweetAppleAudio.unlock();
    const nextMuted = sweetAppleAudio.toggleMute();
    setMuted(nextMuted);
  }, []);

  const addFloat = useCallback((x: number, y: number, text: string, color = '#fef08a') => {
    floatsRef.current.push({
      id: nextIdRef.current++,
      x,
      y: y - 10,
      text,
      color,
      life: 0.85,
    });
  }, []);

  const triggerAbility = useCallback(() => {
    if (!abilityReadyRef.current || phase !== 'playing') return;
    abilityReadyRef.current = false;
    abilityActiveTimerRef.current = selectedPony.abilityDuration;
    abilityCdTimerRef.current = selectedPony.abilityCooldown;
    catchPoseTimerRef.current = 0.45;

    sweetAppleAudio.sfxAbility();
    shakeRef.current = 0.22;
    addFloat(playerXRef.current, CANVAS_H - 135, selectedPony.abilityName, selectedPony.color);

    if (selectedPony.id === 'rainbow_dash') {
      const goingLeft = keysRef.current['arrowleft'] || keysRef.current['a'];
      const dashDir: 1 | -1 = goingLeft
        ? -1
        : keysRef.current['arrowright'] || keysRef.current['d']
        ? 1
        : facingRef.current;
      facingRef.current = dashDir;
      for (let g = 0; g < 4; g++) {
        trailsRef.current.push({
          x: playerXRef.current + dashDir * g * 32,
          y: CANVAS_H - 74,
          alpha: 0.55 - g * 0.1,
          color: selectedPony.color,
        });
      }
      playerXRef.current = Math.max(46, Math.min(CANVAS_W - 46, playerXRef.current + dashDir * 175));
      playerTargetXRef.current = playerXRef.current;
      for (let i = 0; i < 24; i++) {
        particlesRef.current.push({
          x: playerXRef.current + (Math.random() - 0.5) * 50,
          y: CANVAS_H - 74 + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 180,
          vy: (Math.random() - 0.5) * 70,
          size: 4 + Math.random() * 4,
          color: DASH_COLORS[i % DASH_COLORS.length],
          life: 0.55,
          maxLife: 0.55,
          alpha: 1,
        });
      }
    } else if (selectedPony.id === 'rarity') {
      const items = itemsRef.current;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'red_apple') {
          item.kind = 'golden_apple';
          addFloat(item.x, item.y, '✨ GOLD ✨', '#fbbf24');
        }
      }
    } else if (selectedPony.id === 'muffins') {
      for (let m = 0; m < 10; m++) {
        itemsRef.current.push({
          id: nextIdRef.current++,
          x: 44 + Math.random() * (CANVAS_W - 88),
          y: -24 - m * 26,
          vy: 120 + Math.random() * 45,
          vx: (Math.random() - 0.5) * 35,
          kind: 'muffin',
          size: 20,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 3,
        });
      }
      if (livesRef.current < MAX_LIVES) {
        livesRef.current++;
        sweetAppleAudio.sfxMuffin();
        addFloat(playerXRef.current, CANVAS_H - 145, '+1 ❤️ MUFFIN HEAL!', '#fde047');
      }
    }
  }, [selectedPony, phase, addFloat]);

  const startGame = (pony: PonyDef) => {
    setSelectedPony(pony);
    sweetAppleAudio.unlock();
    sweetAppleAudio.startMusic(1);

    playerXRef.current = CANVAS_W / 2;
    playerTargetXRef.current = CANVAS_W / 2;
    playerSpeedRef.current = pony.baseSpeed;
    facingRef.current = 1;
    isMovingRef.current = false;
    catchPoseTimerRef.current = 0;
    happyPoseTimerRef.current = 0;

    scoreRef.current = 0;
    livesRef.current = MAX_LIVES;
    comboRef.current = 0;
    maxComboRef.current = 0;
    waveRef.current = 1;
    itemsCaughtRef.current = 0;
    playTimeRef.current = 0;

    abilityReadyRef.current = true;
    abilityCdTimerRef.current = 0;
    abilityActiveTimerRef.current = 0;
    pinkieSaveCdRef.current = 0;

    frenzyTimerRef.current = 0;
    nextFrenzyInRef.current = 15;
    frenzyBannerRef.current = 0;
    heartCooldownRef.current = 12;

    lastSpawnXRef.current = CANVAS_W / 2;
    lastSpawnTimeRef.current = 0;

    itemsRef.current = [];
    particlesRef.current = [];
    trailsRef.current = [];
    floatsRef.current = [];
    nextIdRef.current = 1;
    spawnTimerRef.current = 0.45;
    shakeRef.current = 0;
    lastTimeRef.current = 0;

    const initialHud: HudState = {
      score: 0,
      lives: MAX_LIVES,
      combo: 0,
      mult: 1,
      wave: 1,
      abilityCd: 0,
      abilityActive: false,
      frenzyActive: false,
      abilityName: pony.abilityName,
    };
    lastHudRef.current = initialHud;
    setHud(initialHud);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') {
      keysRef.current = {};
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'arrowright' || k === ' ') {
        e.preventDefault();
      }
      keysRef.current[k] = true;
      if (k === ' ') triggerAbility();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [phase, triggerAbility]);

  const handlePointer = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    playerTargetXRef.current = Math.max(44, Math.min(CANVAS_W - 44, x));
  };

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, now: number) => {
      const t = now * 0.001;

      ctx.save();
      if (shakeRef.current > 0) {
        ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      }

      const bg = bgRef.current;
      if (bg && bg.complete && bg.naturalWidth > 0) {
        const scale = Math.max(CANVAS_W / bg.naturalWidth, CANVAS_H / bg.naturalHeight);
        const drawW = bg.naturalWidth * scale;
        const drawH = bg.naturalHeight * scale;
        ctx.drawImage(bg, (CANVAS_W - drawW) / 2, (CANVAS_H - drawH) / 2, drawW, drawH);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        sky.addColorStop(0, '#38bdf8');
        sky.addColorStop(0.62, '#bae6fd');
        sky.addColorStop(0.76, '#4ade80');
        sky.addColorStop(1, '#14532d');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      if (frenzyTimerRef.current > 0) {
        ctx.fillStyle = `rgba(251, 191, 36, ${0.08 + Math.sin(t * 10) * 0.04})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      const trails = trailsRef.current;
      if (trails.length > 0) {
        for (let i = 0; i < trails.length; i++) {
          const tr = trails[i];
          ctx.globalAlpha = tr.alpha;
          ctx.fillStyle = tr.color;
          ctx.beginPath();
          ctx.ellipse(tr.x, tr.y, 26, 14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const isAbilityActive = abilityActiveTimerRef.current > 0;
      const px = Math.round(playerXRef.current);
      const runBob = isMovingRef.current ? Math.abs(Math.sin(t * 18)) * 4 : Math.sin(t * 4) * 1.2;
      const py = Math.round(CANVAS_H - 76 - runBob);

      if (isAbilityActive || selectedPony.id === 'applejack') {
        ctx.save();
        const radius =
          selectedPony.id === 'twilight_sparkle' && isAbilityActive
            ? 122
            : isAbilityActive
            ? 88
            : 72;
        const pulse = radius + Math.sin(t * 10) * 5;
        ctx.strokeStyle = isAbilityActive ? selectedPony.color : 'rgba(245, 158, 11, 0.35)';
        ctx.lineWidth = isAbilityActive ? 2.5 : 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(px, CANVAS_H - BASKET_OFFSET_Y, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.beginPath();
      ctx.ellipse(px, CANVAS_H - 22, 42, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      let frameCol = 0;
      if (catchPoseTimerRef.current > 0) frameCol = 2;
      else if (happyPoseTimerRef.current > 0 || phase === 'victory') frameCol = 3;
      else if (isMovingRef.current) frameCol = 1;

      ctx.save();
      ctx.translate(px, py);
      const sheet = sheetRef.current;
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        const targetHeight = isAbilityActive ? 148 : 132;
        drawSheetSpriteZoomed(
          ctx,
          sheet,
          selectedPony.row,
          frameCol,
          SHEET_COLS,
          SHEET_ROWS,
          targetHeight,
          facingRef.current
        );
      } else {
        ctx.scale(facingRef.current, 1);
        ctx.fillStyle = selectedPony.color;
        ctx.beginPath();
        ctx.roundRect(-22, -44, 44, 64, 10);
        ctx.fill();
      }
      ctx.restore();

      const itemSheet = itemsKeyedRef.current;
      const cellW = itemSheet ? itemSheet.width / 3 : 0;
      const cellH = itemSheet ? itemSheet.height / 3 : 0;
      const padX = cellW * 0.06;
      const padY = cellH * 0.06;
      const items = itemsRef.current;

      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = false;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        ctx.save();
        ctx.translate(item.x, item.y);
        if (item.rot !== 0) ctx.rotate(item.rot);

        if (item.kind === 'heart') {
          drawHeartPickup(ctx, Math.sin(t * 9));
          ctx.restore();
          continue;
        }

        if (item.kind === 'golden_apple') {
          const pulseG = 15 + Math.sin(t * 14) * 3;
          ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, pulseG + 8, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.telegraph) {
          ctx.strokeStyle = `rgba(248, 113, 113, ${0.45 + Math.sin(t * 20) * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 21, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (itemSheet && cellW > 0 && cellH > 0) {
          const cell = ITEM_CELLS[item.kind];
          const drawSize = item.kind === 'branch' ? 46 : 38;
          ctx.drawImage(
            itemSheet,
            cell.col * cellW + padX,
            cell.row * cellH + padY,
            cellW - padX * 2,
            cellH - padY * 2,
            -drawSize / 2,
            -drawSize / 2,
            drawSize,
            drawSize
          );
        } else {
          ctx.fillStyle = item.kind === 'golden_apple' ? '#fbbf24' : '#dc2626';
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const particles = particlesRef.current;
      if (particles.length > 0) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const floats = floatsRef.current;
      if (floats.length > 0) {
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        for (let i = 0; i < floats.length; i++) {
          const f = floats[i];
          ctx.globalAlpha = Math.min(1, f.life / 0.3);
          ctx.fillStyle = 'rgba(15,23,42,0.88)';
          ctx.fillText(f.text, f.x + 1.2, f.y + 1.2);
          ctx.fillStyle = f.color;
          ctx.fillText(f.text, f.x, f.y);
        }
        ctx.globalAlpha = 1;
      }

      if (frenzyBannerRef.current > 0) {
        ctx.fillStyle = 'rgba(15,23,42,0.82)';
        ctx.beginPath();
        ctx.roundRect(CANVAS_W / 2 - 120, 18, 240, 26, 13);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🍎 APPLE BUCK FRENZY! 2X DROPS!', CANVAS_W / 2, 31);
      }

      ctx.restore();
    },
    [selectedPony, phase]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (phase !== 'playing') {
      drawFrame(ctx, performance.now());
      return;
    }

    const loop = (now: number) => {
      if (lastTimeRef.current === 0) lastTimeRef.current = now;
      const dt = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      playTimeRef.current += dt;
      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt);
      if (catchPoseTimerRef.current > 0) catchPoseTimerRef.current = Math.max(0, catchPoseTimerRef.current - dt);
      if (happyPoseTimerRef.current > 0) happyPoseTimerRef.current = Math.max(0, happyPoseTimerRef.current - dt);
      if (frenzyBannerRef.current > 0) frenzyBannerRef.current = Math.max(0, frenzyBannerRef.current - dt);
      if (heartCooldownRef.current > 0) heartCooldownRef.current = Math.max(0, heartCooldownRef.current - dt);

      if (abilityActiveTimerRef.current > 0) {
        abilityActiveTimerRef.current = Math.max(0, abilityActiveTimerRef.current - dt);
      }
      if (abilityCdTimerRef.current > 0) {
        abilityCdTimerRef.current = Math.max(0, abilityCdTimerRef.current - dt);
        if (abilityCdTimerRef.current === 0 && abilityActiveTimerRef.current === 0) {
          abilityReadyRef.current = true;
          addFloat(playerXRef.current, CANVAS_H - 135, 'ABILITY READY! (SPACE)', selectedPony.color);
        }
      }
      if (pinkieSaveCdRef.current > 0) {
        pinkieSaveCdRef.current = Math.max(0, pinkieSaveCdRef.current - dt);
      }

      if (frenzyTimerRef.current > 0) {
        frenzyTimerRef.current = Math.max(0, frenzyTimerRef.current - dt);
      } else {
        nextFrenzyInRef.current -= dt;
        if (nextFrenzyInRef.current <= 0) {
          frenzyTimerRef.current = 5.5;
          frenzyBannerRef.current = 2.4;
          nextFrenzyInRef.current = 19;
          sweetAppleAudio.sfxFrenzy();
        }
      }

      const keys = keysRef.current;
      let moveDir = 0;
      if (keys['arrowleft'] || keys['a']) moveDir = -1;
      if (keys['arrowright'] || keys['d']) moveDir = 1;

      const prevX = playerXRef.current;
      if (moveDir !== 0) {
        playerXRef.current += moveDir * playerSpeedRef.current * dt;
        playerTargetXRef.current = playerXRef.current;
        facingRef.current = moveDir > 0 ? 1 : -1;
      } else {
        const dx = playerTargetXRef.current - playerXRef.current;
        if (Math.abs(dx) > 1.5) facingRef.current = dx > 0 ? 1 : -1;
        playerXRef.current += dx * Math.min(1, dt * 18);
      }
      playerXRef.current = Math.max(44, Math.min(CANVAS_W - 44, playerXRef.current));
      isMovingRef.current = Math.abs(playerXRef.current - prevX) > 0.6;

      const nextWave = Math.min(
        6,
        1 + Math.floor(itemsCaughtRef.current / 18) + Math.floor(playTimeRef.current / 24)
      );
      if (nextWave !== waveRef.current) {
        waveRef.current = nextWave;
        sweetAppleAudio.setWaveTempo(nextWave);
        sweetAppleAudio.sfxWaveUp();
        addFloat(CANVAS_W / 2, 110, `WAVE ${nextWave}: ORCHARD RUSH!`, '#fbbf24');
      }

      spawnTimerRef.current -= dt;
      if (spawnTimerRef.current <= 0) {
        const isFrenzy = frenzyTimerRef.current > 0;
        const roll = Math.random();
        let kind: ItemKind = 'red_apple';

        const canDropHeart = heartCooldownRef.current <= 0 && livesRef.current < MAX_LIVES;
        const heartChance = canDropHeart ? 0.14 : 0;
        const goldenChance = selectedPony.id === 'rarity' ? 0.22 : 0.09 + waveRef.current * 0.02;
        const muffinChance = selectedPony.id === 'muffins' ? 0.2 : 0.07;
        const rottenChance = isFrenzy ? 0.04 : 0.08 + waveRef.current * 0.03;
        const hazardChance = isFrenzy ? 0.03 : waveRef.current >= 2 ? 0.07 + waveRef.current * 0.025 : 0;

        if (roll < heartChance) {
          kind = 'heart';
          heartCooldownRef.current = 18;
        } else if (roll < heartChance + goldenChance) {
          kind = 'golden_apple';
        } else if (roll < heartChance + goldenChance + muffinChance) {
          kind = 'muffin';
        } else if (roll < heartChance + goldenChance + muffinChance + rottenChance) {
          kind = 'rotten_apple';
        } else if (roll < heartChance + goldenChance + muffinChance + rottenChance + hazardChance) {
          kind = Math.random() < 0.5 ? 'branch' : 'rock';
        }

        const minX = 48;
        const maxX = CANVAS_W - 48;
        const elapsedSinceLast = Math.max(0.15, playTimeRef.current - lastSpawnTimeRef.current);
        const maxReachDelta = Math.min(CANVAS_W - 96, selectedPony.baseSpeed * elapsedSinceLast * 0.72);
        const rawX = minX + Math.random() * (maxX - minX);
        const xPos = Math.max(
          minX,
          Math.min(
            maxX,
            Math.max(lastSpawnXRef.current - maxReachDelta, Math.min(lastSpawnXRef.current + maxReachDelta, rawX))
          )
        );
        lastSpawnXRef.current = xPos;
        lastSpawnTimeRef.current = playTimeRef.current;

        const fallSpeed = (120 + waveRef.current * 17 + Math.random() * 40) * (isFrenzy ? 1.18 : 1);
        const isBreezeActive = selectedPony.id === 'fluttershy' && abilityActiveTimerRef.current > 0;
        const isHazard = kind === 'rotten_apple' || kind === 'branch' || kind === 'rock';

        itemsRef.current.push({
          id: nextIdRef.current++,
          x: xPos,
          y: -22,
          vy: isBreezeActive ? fallSpeed * 0.45 : fallSpeed,
          vx: waveRef.current >= 3 ? (Math.random() - 0.5) * (waveRef.current * 14) : 0,
          kind,
          size: kind === 'branch' ? 24 : 18,
          rot: kind === 'heart' ? 0 : Math.random() * Math.PI,
          vRot: kind === 'heart' ? 0 : (Math.random() - 0.5) * 3.0,
          telegraph: isHazard,
        });

        const baseInterval = Math.max(0.42, 1.05 - waveRef.current * 0.09);
        spawnTimerRef.current = (isFrenzy ? baseInterval * 0.62 : baseInterval) + Math.random() * 0.35;
      }

      const items = itemsRef.current;
      let writeIdx = 0;
      const bx = playerXRef.current + facingRef.current * 24;
      const by = CANVAS_H - BASKET_OFFSET_Y;

      const catchW =
        selectedPony.id === 'twilight_sparkle' && abilityActiveTimerRef.current > 0
          ? 135
          : selectedPony.id === 'applejack'
          ? 54
          : 44;
      const catchH = 32;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (selectedPony.id === 'applejack') {
          const pullDist = abilityActiveTimerRef.current > 0 ? 130 : 72;
          const dxToBasket = bx - item.x;
          const dyToBasket = by - item.y;
          const distToBasket = Math.hypot(dxToBasket, dyToBasket);
          if (distToBasket < pullDist && dyToBasket > 0) {
            const pullStrength = abilityActiveTimerRef.current > 0 ? 210 : 95;
            item.x += (dxToBasket / distToBasket) * pullStrength * dt;
          }
        }

        item.y += item.vy * dt;
        item.x += item.vx * dt;
        if (item.x < 36 || item.x > CANVAS_W - 36) item.vx *= -1;
        item.rot += item.vRot * dt;

        if (Math.abs(item.x - bx) < catchW && Math.abs(item.y - by) < catchH && item.y < CANVAS_H - 32) {
          itemsCaughtRef.current++;
          const mult = getMultiplier(comboRef.current);

          if (item.kind === 'heart') {
            happyPoseTimerRef.current = 0.35;
            sweetAppleAudio.sfxMuffin();
            if (livesRef.current < MAX_LIVES) {
              livesRef.current++;
              addFloat(item.x, item.y, '+1 ❤️ HEALED!', '#fb7185');
            } else {
              scoreRef.current += 15;
              addFloat(item.x, item.y, '❤️ FULL +15!', '#fda4af');
            }
          } else if (item.kind === 'red_apple') {
            comboRef.current++;
            const pts = 1 * mult;
            scoreRef.current += pts;
            catchPoseTimerRef.current = 0.24;
            sweetAppleAudio.sfxCatch(comboRef.current);
            addFloat(item.x, item.y, `+${pts} (x${mult})`, '#fde047');
            for (let p = 0; p < 7; p++) {
              particlesRef.current.push({
                x: item.x,
                y: item.y,
                vx: (Math.random() - 0.5) * 90,
                vy: -30 - Math.random() * 60,
                size: 3 + Math.random() * 2,
                color: '#dc2626',
                life: 0.4,
                maxLife: 0.4,
                alpha: 1,
              });
            }
          } else if (item.kind === 'golden_apple') {
            comboRef.current++;
            const pts = 3 * mult;
            scoreRef.current += pts;
            happyPoseTimerRef.current = 0.35;
            sweetAppleAudio.sfxGolden();
            addFloat(item.x, item.y, `✨ GOLD +${pts} ✨`, '#fbbf24');
          } else if (item.kind === 'muffin') {
            comboRef.current++;
            const pts = 2 * mult;
            scoreRef.current += pts;
            happyPoseTimerRef.current = 0.32;
            sweetAppleAudio.sfxMuffin();
            addFloat(item.x, item.y, `🧁 +${pts} 🧁`, '#fef08a');
          } else {
            comboRef.current = 0;
            livesRef.current = Math.max(0, livesRef.current - 1);
            sweetAppleAudio.sfxHazard();
            shakeRef.current = 0.24;
            addFloat(item.x, item.y, '-1 ❤️ HAZARD!', '#ef4444');
          }

          maxComboRef.current = Math.max(maxComboRef.current, comboRef.current);
          continue;
        }

        if (item.y > CANVAS_H - 38) {
          const costsLifeOnMiss = item.kind === 'red_apple' || item.kind === 'golden_apple';
          if (costsLifeOnMiss) {
            if (selectedPony.id === 'pinkie_pie' && pinkieSaveCdRef.current <= 0 && !item.bounced) {
              pinkieSaveCdRef.current = 12.0;
              item.bounced = true;
              item.vy = -210;
              item.vx = (Math.random() - 0.5) * 70;
              addFloat(item.x, CANVAS_H - 52, '🎉 BOUNCE SAVE!', '#ec4899');
              sweetAppleAudio.sfxAbility();
              items[writeIdx++] = item;
              continue;
            }

            livesRef.current = Math.max(0, livesRef.current - 1);
            comboRef.current = 0;
            sweetAppleAudio.sfxHazard();
            addFloat(item.x, CANVAS_H - 44, 'MISSED! -1 ❤️', '#f87171');
            shakeRef.current = 0.16;

            if (livesRef.current <= 0) {
              sweetAppleAudio.stopMusic();
              floatsRef.current = [];
              particlesRef.current = [];
              trailsRef.current = [];
              setFinalStats({
                score: scoreRef.current,
                wave: waveRef.current,
                caught: itemsCaughtRef.current,
                maxCombo: maxComboRef.current,
                ponyName: selectedPony.name,
              });
              setPhase('gameover');
              onComplete({
                gameId: 'sweet_apple_catch',
                score: scoreRef.current,
                meta: {
                  wave: waveRef.current,
                  caught: itemsCaughtRef.current,
                  maxCombo: maxComboRef.current,
                  pony: selectedPony.id,
                },
              });
              drawFrame(ctx, now);
              return;
            }
          } else if (item.kind === 'muffin' || item.kind === 'heart') {
            comboRef.current = 0;
          }
          continue;
        }

        items[writeIdx++] = item;
      }
      items.length = writeIdx;

      // In-place compaction for trails, particles, and floating popups
      const trails = trailsRef.current;
      let trWrite = 0;
      for (let i = 0; i < trails.length; i++) {
        const tr = trails[i];
        tr.alpha -= dt * 1.4;
        if (tr.alpha > 0) trails[trWrite++] = tr;
      }
      trails.length = trWrite;

      const particles = particlesRef.current;
      let pWrite = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life > 0) {
          p.alpha = p.life / p.maxLife;
          particles[pWrite++] = p;
        }
      }
      particles.length = pWrite;

      const floats = floatsRef.current;
      let fWrite = 0;
      for (let i = 0; i < floats.length; i++) {
        const f = floats[i];
        f.y -= 34 * dt;
        f.life -= dt;
        if (f.life > 0) floats[fWrite++] = f;
      }
      floats.length = fWrite;

      if (itemsCaughtRef.current >= 90 && livesRef.current > 0) {
        sweetAppleAudio.stopMusic();
        sweetAppleAudio.sfxWaveUp();
        floatsRef.current = [];
        particlesRef.current = [];
        trailsRef.current = [];
        setFinalStats({
          score: scoreRef.current,
          wave: waveRef.current,
          caught: itemsCaughtRef.current,
          maxCombo: maxComboRef.current,
          ponyName: selectedPony.name,
        });
        setPhase('victory');
        onComplete({
          gameId: 'sweet_apple_catch',
          score: scoreRef.current + 30,
          meta: {
            wave: waveRef.current,
            caught: itemsCaughtRef.current,
            maxCombo: maxComboRef.current,
            cleared: true,
            pony: selectedPony.id,
          },
        });
        drawFrame(ctx, now);
        return;
      }

      // Only push a React state update when a visible HUD value changes
      const nextScore = scoreRef.current;
      const nextLives = livesRef.current;
      const nextCombo = comboRef.current;
      const nextMult = getMultiplier(nextCombo);
      const nextWaveVal = waveRef.current;
      const nextCd = Math.ceil(abilityCdTimerRef.current);
      const nextActive = abilityActiveTimerRef.current > 0;
      const nextFrenzy = frenzyTimerRef.current > 0;
      const prev = lastHudRef.current;

      if (
        prev.score !== nextScore ||
        prev.lives !== nextLives ||
        prev.combo !== nextCombo ||
        prev.mult !== nextMult ||
        prev.wave !== nextWaveVal ||
        prev.abilityCd !== nextCd ||
        prev.abilityActive !== nextActive ||
        prev.frenzyActive !== nextFrenzy
      ) {
        const nextHud: HudState = {
          score: nextScore,
          lives: nextLives,
          combo: nextCombo,
          mult: nextMult,
          wave: nextWaveVal,
          abilityCd: nextCd,
          abilityActive: nextActive,
          frenzyActive: nextFrenzy,
          abilityName: selectedPony.abilityName,
        };
        lastHudRef.current = nextHud;
        setHud(nextHud);
      }

      drawFrame(ctx, now);
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [phase, selectedPony, drawFrame, onComplete, addFloat]);

  const renderHearts = () =>
    Array.from({ length: MAX_LIVES }, (_, i) => (
      <span key={i} style={{ fontSize: '1.15rem', opacity: hud.lives > i ? 1 : 0.25 }}>
        ❤️
      </span>
    ));

  return (
    <div style={{ maxWidth: '680px', margin: '0 auto', paddingTop: '0.75rem', textAlign: 'center' }}>
      {phase === 'select' && (
        <div
          style={{
            background: 'linear-gradient(180deg, rgba(24, 16, 42, 0.88) 0%, rgba(15, 23, 42, 0.94) 100%)',
            backdropFilter: 'blur(8px)',
            borderRadius: '18px',
            padding: '1.25rem',
            color: '#f8fafc',
            border: '1.5px solid rgba(251, 191, 36, 0.65)',
            boxShadow: '0 14px 34px rgba(0, 0, 0, 0.55)',
          }}
        >
          <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.45rem', color: '#fde047' }}>
            🍎 Sweet Apple Harvest 🍎
          </h2>
          <p style={{ margin: '0 0 1rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
            Chain combos for up to 4× score, catch hearts to refill, and dodge hazards.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '0.65rem',
              maxHeight: '360px',
              overflowY: 'auto',
              paddingRight: '4px',
            }}
          >
            {PONIES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => startGame(p)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: `1.5px solid ${p.color}`,
                  borderRadius: '12px',
                  padding: '0.6rem 0.7rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: '#fff',
                }}
              >
                <div
                  style={{
                    width: '52px',
                    height: '52px',
                    borderRadius: '10px',
                    background: `radial-gradient(circle at 30% 25%, ${p.color}55, rgba(15, 23, 42, 0.9))`,
                    border: `1px solid ${p.color}88`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {p.portrait ? (
                    <img
                      src={p.portrait}
                      alt={p.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center 18%',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: '1.5rem' }}>{p.emoji}</span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.92rem', color: p.color }}>{p.name}</strong>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        background: 'rgba(255,255,255,0.14)',
                        padding: '2px 6px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.perkTitle}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#e2e8f0', marginTop: '3px', lineHeight: 1.3 }}>
                    {p.perkDesc}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1rem' }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#f8fafc',
                border: '1px solid rgba(253, 224, 71, 0.55)',
                borderRadius: '10px',
                padding: '0.55rem 1.25rem',
                fontWeight: 700,
                fontSize: '0.88rem',
                cursor: 'pointer',
              }}
            >
              ← Back to Arcade
            </button>
          </div>
        </div>
      )}

      {phase !== 'select' && (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontWeight: 700,
              fontSize: '0.92rem',
              marginBottom: '0.35rem',
            }}
          >
            <span>Score: {hud.score}</span>
            <span>
              Streak: {hud.combo} {hud.mult > 1 ? `🔥 ${hud.mult}x` : ''}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {renderHearts()}
              <button
                type="button"
                onClick={toggleSound}
                aria-label={muted ? 'Unmute' : 'Mute'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.95rem' }}
              >
                {muted ? '🔇' : '🔊'}
              </button>
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.78rem',
              fontWeight: 600,
              marginBottom: '0.45rem',
              color: '#cbd5e1',
            }}
          >
            <span>Wave: {hud.wave} / 6</span>
            <span>{hud.frenzyActive ? '🍎 FRENZY!' : `Pony: ${selectedPony.name}`}</span>
            <span>
              {hud.abilityActive
                ? '⭐ ACTIVE!'
                : hud.abilityCd > 0
                ? `CD: ${hud.abilityCd}s`
                : 'SPACE: READY!'}
            </span>
          </div>

          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '640px',
              margin: '0 auto 0.7rem',
              borderRadius: '14px',
              overflow: 'hidden',
              border: `2.5px solid ${selectedPony.color}`,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
              touchAction: 'none',
            }}
          >
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onMouseDown={(e) => {
                if (phase === 'playing') handlePointer(e.clientX);
              }}
              onMouseMove={(e) => {
                if (phase === 'playing' && e.buttons === 1) handlePointer(e.clientX);
              }}
              onTouchStart={(e) => {
                if (phase === 'playing' && e.touches[0]) handlePointer(e.touches[0].clientX);
              }}
              onTouchMove={(e) => {
                if (phase === 'playing' && e.touches[0]) handlePointer(e.touches[0].clientX);
              }}
              style={{ width: '100%', height: 'auto', display: 'block', cursor: 'ew-resize' }}
            />

            {phase === 'victory' && (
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
                  color: '#fff',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '1.6rem', color: '#fde047' }}>
                  🎉 HARVEST MASTER! 🎉
                </h3>
                <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1' }}>
                  {finalStats.ponyName} cleared Sweet Apple Acres!
                </p>
                <div
                  style={{
                    fontSize: '0.95rem',
                    background: 'rgba(255,255,255,0.08)',
                    padding: '0.6rem 1.2rem',
                    borderRadius: '8px',
                  }}
                >
                  <div>Final Score: <strong>{finalStats.score} pts</strong></div>
                  <div>Items Caught: <strong>{finalStats.caught}</strong></div>
                  <div>Max Streak: <strong>{finalStats.maxCombo}</strong></div>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.4rem' }}>
                  <button type="button" className="mg-btn" onClick={() => setPhase('select')}>
                    Play Again
                  </button>
                  <button type="button" className="mg-btn mg-btn-secondary" onClick={onBack}>
                    Arcade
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
                  color: '#fff',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '1.5rem', color: '#f87171' }}>
                  Basket Dropped!
                </h3>
                <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1' }}>
                  The rush overwhelmed {finalStats.ponyName}!
                </p>
                <div
                  style={{
                    fontSize: '0.9rem',
                    background: 'rgba(255,255,255,0.08)',
                    padding: '0.5rem 1rem',
                    borderRadius: '8px',
                  }}
                >
                  <div>Score: <strong>{finalStats.score} pts</strong></div>
                  <div>Items Caught: <strong>{finalStats.caught}</strong></div>
                  <div>Reached Wave: <strong>{finalStats.wave}</strong></div>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.4rem' }}>
                  <button type="button" className="mg-btn" onClick={() => startGame(selectedPony)}>
                    Try Again
                  </button>
                  <button type="button" className="mg-btn mg-btn-secondary" onClick={() => setPhase('select')}>
                    Change Pony
                  </button>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>
              Drag/Mouse • A/D or Arrows • Space / Tap for Perk
            </span>
            <button
              type="button"
              className="mg-btn"
              style={{
                background: hud.abilityActive
                  ? selectedPony.accent
                  : hud.abilityCd > 0
                  ? '#64748b'
                  : selectedPony.color,
                minWidth: '140px',
                width: 'auto',
                fontSize: '0.76rem',
                padding: '0.38rem 0.8rem',
              }}
              disabled={hud.abilityCd > 0 || hud.abilityActive}
              onClick={triggerAbility}
            >
              {hud.abilityActive
                ? '⚡ ACTIVE'
                : hud.abilityCd > 0
                ? `COOLDOWN (${hud.abilityCd}s)`
                : `⚡ ${selectedPony.abilityName}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default SweetAppleCatchGame;