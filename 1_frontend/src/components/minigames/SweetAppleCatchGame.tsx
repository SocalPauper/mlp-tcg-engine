import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { sweetAppleAudio } from './sweetAppleAudio';
import ponyCatchSheet from './assets/sweetapplecatch/pony-catch-sheet.webp';
import orchardBgImg from './assets/sweetapplecatch/background.webp';
import itemsSheetImg from './assets/sweetapplecatch/items.webp';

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

type ItemKind = 'red_apple' | 'golden_apple' | 'muffin' | 'rotten_apple' | 'branch' | 'rock';

const ITEM_CELLS: Record<ItemKind, { row: number; col: number }> = {
  red_apple: { row: 0, col: 0 },
  muffin: { row: 0, col: 2 },
  golden_apple: { row: 1, col: 0 },
  branch: { row: 2, col: 0 },
  rotten_apple: { row: 2, col: 1 },
  rock: { row: 2, col: 2 },
};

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

  // Dynamic gameplay pacing: periodic Apple Buck Frenzy bursts
  const frenzyTimerRef = useRef<number>(0);
  const nextFrenzyInRef = useRef<number>(16);
  const frenzyBannerRef = useRef<number>(0);

  const itemsRef = useRef<FallingItem[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const trailsRef = useRef<TrailGhost[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const keysRef = useRef<Record<string, boolean>>({});
  const nextIdRef = useRef<number>(1);
  const spawnTimerRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);

  const [hud, setHud] = useState({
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

  const addFloat = (x: number, y: number, text: string, color = '#fef08a') => {
    floatsRef.current.push({
      id: nextIdRef.current++,
      x,
      y: y - 10,
      text,
      color,
      life: 0.85,
    });
  };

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
      const dashDir =
        goingLeft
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
      for (let i = 0; i < 28; i++) {
        particlesRef.current.push({
          x: playerXRef.current + (Math.random() - 0.5) * 50,
          y: CANVAS_H - 74 + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 180,
          vy: (Math.random() - 0.5) * 70,
          size: 4 + Math.random() * 4,
          color: ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6'][i % 5],
          life: 0.55,
          maxLife: 0.55,
          alpha: 1,
        });
      }
    } else if (selectedPony.id === 'rarity') {
      itemsRef.current.forEach((item) => {
        if (item.kind === 'red_apple') {
          item.kind = 'golden_apple';
          addFloat(item.x, item.y, '✨ GOLD ✨', '#fbbf24');
        }
      });
    } else if (selectedPony.id === 'muffins') {
      for (let m = 0; m < 10; m++) {
        itemsRef.current.push({
          id: nextIdRef.current++,
          x: 40 + Math.random() * (CANVAS_W - 80),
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
  }, [selectedPony, phase]);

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

    itemsRef.current = [];
    particlesRef.current = [];
    trailsRef.current = [];
    floatsRef.current = [];
    nextIdRef.current = 1;
    spawnTimerRef.current = 0.45;
    shakeRef.current = 0;
    lastTimeRef.current = 0;

    setHud({
      score: 0,
      lives: MAX_LIVES,
      combo: 0,
      mult: 1,
      wave: 1,
      abilityCd: 0,
      abilityActive: false,
      frenzyActive: false,
      abilityName: pony.abilityName,
    });
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') {
      keysRef.current = {};
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', ' '].includes(k)) {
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

      // 1) Landscape orchard backdrop (custom webp cover-fit + fallback)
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

      // Frenzy tint pulse
      const isFrenzy = frenzyTimerRef.current > 0;
      if (isFrenzy) {
        ctx.fillStyle = `rgba(251, 191, 36, ${0.08 + Math.sin(t * 10) * 0.04})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Dash ghosts
      for (const tr of trailsRef.current) {
        ctx.save();
        ctx.globalAlpha = tr.alpha;
        ctx.fillStyle = tr.color;
        ctx.beginPath();
        ctx.ellipse(tr.x, tr.y, 26, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Ability aura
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

      // 2) Pony sprite & ground shadow (ALWAYS behind falling items)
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

      // 3) Foreground falling items (explicitly drawn ON TOP of the pony)
      const itemSheet = itemsKeyedRef.current;
      ctx.globalCompositeOperation = 'source-over';
      for (const item of itemsRef.current) {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);

        if (item.kind === 'golden_apple') {
          const pulseG = 15 + Math.sin(t * 14) * 3;
          const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, pulseG + 11);
          halo.addColorStop(0, 'rgba(255,255,255,0.95)');
          halo.addColorStop(0.5, 'rgba(251,191,36,0.55)');
          halo.addColorStop(1, 'rgba(251,191,36,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, pulseG + 11, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.telegraph) {
          // Hazard telegraph ring so players can read & dodge
          ctx.strokeStyle = `rgba(248, 113, 113, ${0.45 + Math.sin(t * 20) * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 21, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (itemSheet && itemSheet.width > 0 && itemSheet.height > 0) {
          const cell = ITEM_CELLS[item.kind];
          const cellW = itemSheet.width / 3;
          const cellH = itemSheet.height / 3;
          const padX = cellW * 0.06;
          const padY = cellH * 0.06;
          const drawSize = item.kind === 'branch' ? 46 : 38;

          ctx.imageSmoothingEnabled = false;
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

      // 4) Particles & floating popups in front
      for (const p of particlesRef.current) {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const f of floatsRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, f.life / 0.3);
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        ctx.fillText(f.text, f.x + 1.2, f.y + 1.2);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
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

      // Frenzy scheduling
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

        const goldenChance = selectedPony.id === 'rarity' ? 0.24 : 0.09 + waveRef.current * 0.02;
        const muffinChance = selectedPony.id === 'muffins' ? 0.22 : 0.07;
        const rottenChance = isFrenzy ? 0.04 : 0.08 + waveRef.current * 0.03;
        const hazardChance = isFrenzy ? 0.03 : waveRef.current >= 2 ? 0.07 + waveRef.current * 0.025 : 0;

        if (roll < goldenChance) kind = 'golden_apple';
        else if (roll < goldenChance + muffinChance) kind = 'muffin';
        else if (roll < goldenChance + muffinChance + rottenChance) kind = 'rotten_apple';
        else if (roll < goldenChance + muffinChance + rottenChance + hazardChance) {
          kind = Math.random() < 0.5 ? 'branch' : 'rock';
        }

        const xPos = 42 + Math.random() * (CANVAS_W - 84);
        const fallSpeed = (125 + waveRef.current * 18 + Math.random() * 45) * (isFrenzy ? 1.22 : 1);
        const isBreezeActive = selectedPony.id === 'fluttershy' && abilityActiveTimerRef.current > 0;
        const isHazard = kind === 'rotten_apple' || kind === 'branch' || kind === 'rock';

        itemsRef.current.push({
          id: nextIdRef.current++,
          x: xPos,
          y: -22,
          vy: isBreezeActive ? fallSpeed * 0.45 : fallSpeed,
          vx: waveRef.current >= 3 ? (Math.random() - 0.5) * (waveRef.current * 16) : 0,
          kind,
          size: kind === 'branch' ? 24 : 18,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 3.2,
          telegraph: isHazard,
        });

        const baseInterval = Math.max(0.34, 1.0 - waveRef.current * 0.1);
        spawnTimerRef.current = (isFrenzy ? baseInterval * 0.58 : baseInterval) + Math.random() * 0.35;
      }

      const activeItems: FallingItem[] = [];
      const bx = playerXRef.current + facingRef.current * 24;
      const by = CANVAS_H - BASKET_OFFSET_Y;

      const catchW =
        selectedPony.id === 'twilight_sparkle' && abilityActiveTimerRef.current > 0
          ? 135
          : selectedPony.id === 'applejack'
          ? 54
          : 44;
      const catchH = 32;

      for (const item of itemsRef.current) {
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
        if (item.x < 32 || item.x > CANVAS_W - 32) item.vx *= -1;
        item.rot += item.vRot * dt;

        if (Math.abs(item.x - bx) < catchW && Math.abs(item.y - by) < catchH && item.y < CANVAS_H - 32) {
          itemsCaughtRef.current++;
          const mult = getMultiplier(comboRef.current);

          if (item.kind === 'red_apple') {
            comboRef.current++;
            const pts = 1 * mult;
            scoreRef.current += pts;
            catchPoseTimerRef.current = 0.24;
            sweetAppleAudio.sfxCatch(comboRef.current);
            addFloat(item.x, item.y, `+${pts} (x${mult})`, '#fde047');
            for (let i = 0; i < 7; i++) {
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
          const isGood = item.kind === 'red_apple' || item.kind === 'golden_apple' || item.kind === 'muffin';
          if (isGood) {
            if (selectedPony.id === 'pinkie_pie' && pinkieSaveCdRef.current <= 0 && !item.bounced) {
              pinkieSaveCdRef.current = 12.0;
              item.bounced = true;
              item.vy = -210;
              item.vx = (Math.random() - 0.5) * 70;
              addFloat(item.x, CANVAS_H - 52, '🎉 BOUNCE SAVE!', '#ec4899');
              sweetAppleAudio.sfxAbility();
              activeItems.push(item);
              continue;
            }

            livesRef.current = Math.max(0, livesRef.current - 1);
            comboRef.current = 0;
            sweetAppleAudio.sfxHazard();
            addFloat(item.x, CANVAS_H - 44, 'MISSED! -1 ❤️', '#f87171');
            shakeRef.current = 0.16;

            if (livesRef.current <= 0) {
              sweetAppleAudio.stopMusic();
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
          }
          continue;
        }

        activeItems.push(item);
      }
      itemsRef.current = activeItems;

      trailsRef.current = trailsRef.current
        .map((tr) => ({ ...tr, alpha: tr.alpha - dt * 1.4 }))
        .filter((tr) => tr.alpha > 0);

      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          life: p.life - dt,
          alpha: Math.max(0, (p.life - dt) / p.maxLife),
        }))
        .filter((p) => p.life > 0);

      floatsRef.current = floatsRef.current
        .map((f) => ({ ...f, y: f.y - 34 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      if (itemsCaughtRef.current >= 90 && livesRef.current > 0) {
        sweetAppleAudio.stopMusic();
        sweetAppleAudio.sfxWaveUp();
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

      setHud({
        score: scoreRef.current,
        lives: livesRef.current,
        combo: comboRef.current,
        mult: getMultiplier(comboRef.current),
        wave: waveRef.current,
        abilityCd: Math.ceil(abilityCdTimerRef.current),
        abilityActive: abilityActiveTimerRef.current > 0,
        frenzyActive: frenzyTimerRef.current > 0,
        abilityName: selectedPony.abilityName,
      });

      drawFrame(ctx, now);
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [phase, selectedPony, drawFrame, onComplete]);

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
            background: 'rgba(15, 23, 42, 0.92)',
            borderRadius: '16px',
            padding: '1.25rem',
            color: '#fff',
            border: '2px solid #fbbf24',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}
        >
          <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.45rem', color: '#fde047' }}>
            🍎 Sweet Apple Harvest 🍎
          </h2>
          <p style={{ margin: '0 0 1rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
            Chain combos for up to 4× score, survive Apple Buck Frenzies, and dodge hazards.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '0.6rem',
              maxHeight: '340px',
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
                  gap: '0.7rem',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: `1.5px solid ${p.color}`,
                  borderRadius: '10px',
                  padding: '0.6rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: '#fff',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: p.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.3rem',
                    flexShrink: 0,
                  }}
                >
                  {p.emoji}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: p.color }}>{p.name}</strong>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        background: 'rgba(255,255,255,0.15)',
                        padding: '1px 5px',
                        borderRadius: '4px',
                      }}
                    >
                      {p.perkTitle}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#e2e8f0', marginTop: '2px' }}>
                    {p.perkDesc}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            className="mg-btn mg-btn-secondary"
            onClick={onBack}
            style={{ marginTop: '1rem', width: '100%' }}
          >
            ← Back to Arcade
          </button>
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
            <span>
              {hud.frenzyActive ? '🍎 FRENZY!' : `Pony: ${selectedPony.name}`}
            </span>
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