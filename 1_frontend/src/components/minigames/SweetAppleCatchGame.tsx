import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { sweetAppleAudio } from './sweetAppleAudio';
import ponyCatchSheet from './assets/sweetapplecatch/pony-catch-sheet.webp';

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
  row: number; // Row index (0-6) inside pony-catch-sheet.webp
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
    perkDesc: 'Pulls nearby apples towards her basket; wide catch radius.',
    abilityName: 'MAGNETIC HARVEST',
    abilityCooldown: 12,
    abilityDuration: 5.0,
    color: '#f59e0b',
    accent: '#ef4444',
    baseSpeed: 300,
    emoji: '🍎',
  },
  {
    id: 'rainbow_dash',
    row: 1,
    name: 'Rainbow Dash',
    perkTitle: 'Sonic Dash',
    perkDesc: 'Highest movement speed; dash instantly across the orchard!',
    abilityName: 'SONIC RAIN-DASH',
    abilityCooldown: 7,
    abilityDuration: 0.35,
    color: '#0ea5e9',
    accent: '#f43f5e',
    baseSpeed: 380,
    emoji: '⚡',
  },
  {
    id: 'pinkie_pie',
    row: 2,
    name: 'Pinkie Pie',
    perkTitle: 'Party Bounce',
    perkDesc: 'Automatically bounces dropped apples back up (once every 12s)!',
    abilityName: 'CONFETTI TRAMPOLINE',
    abilityCooldown: 12,
    abilityDuration: 1.0,
    color: '#ec4899',
    accent: '#fbbf24',
    baseSpeed: 310,
    emoji: '🎈',
  },
  {
    id: 'twilight_sparkle',
    row: 3,
    name: 'Twilight Sparkle',
    perkTitle: 'Telekinesis Catch',
    perkDesc: 'Magic aura catches apples across huge horizontal reach.',
    abilityName: 'MAGIC TRACTOR AURA',
    abilityCooldown: 14,
    abilityDuration: 4.5,
    color: '#8b5cf6',
    accent: '#c084fc',
    baseSpeed: 290,
    emoji: '⭐',
  },
  {
    id: 'fluttershy',
    row: 4,
    name: 'Fluttershy',
    perkTitle: 'Gentle Breeze',
    perkDesc: 'Slows down gravity so you can easily catch every faller.',
    abilityName: 'ORCHARD BREEZE',
    abilityCooldown: 14,
    abilityDuration: 5.0,
    color: '#eab308',
    accent: '#f472b6',
    baseSpeed: 280,
    emoji: '🦋',
  },
  {
    id: 'rarity',
    row: 5,
    name: 'Rarity',
    perkTitle: 'Golden Touch',
    perkDesc: 'More Golden Apples fall; ability turns all active apples to gold!',
    abilityName: 'GOLDEN HARVEST',
    abilityCooldown: 15,
    abilityDuration: 1.0,
    color: '#d8b4fe',
    accent: '#fbbf24',
    baseSpeed: 290,
    emoji: '💎',
  },
  {
    id: 'muffins',
    row: 6,
    name: 'Muffins (Derpy)',
    perkTitle: 'Muffin Rain!',
    perkDesc: 'Spawns a rain of delicious muffins! Heals 1 heart + score bonus.',
    abilityName: 'MUFFIN SHOWER',
    abilityCooldown: 16,
    abilityDuration: 3.5,
    color: '#94a3b8',
    accent: '#fde047',
    baseSpeed: 320,
    emoji: '🧁',
  },
];

type ItemKind = 'red_apple' | 'golden_apple' | 'muffin' | 'rotten_apple' | 'branch' | 'rock';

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

interface Leaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  vAng: number;
}

const CANVAS_W = 400;
const CANVAS_H = 500;
const BASKET_OFFSET_Y = 68;
const MAX_LIVES = 4;

function drawSheetSpriteAspectSafe(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  row: number,
  col: number,
  cols: number,
  rows: number,
  maxBoxW: number,
  maxBoxH: number,
  facing: 1 | -1
) {
  const frameW = sheet.naturalWidth / cols;
  const frameH = sheet.naturalHeight / rows;
  if (frameW <= 0 || frameH <= 0) return;

  const scale = Math.min(maxBoxW / frameW, maxBoxH / frameH);
  const drawW = frameW * scale;
  const drawH = frameH * scale;

  ctx.save();
  ctx.scale(facing, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    sheet,
    col * frameW,
    row * frameH,
    frameW,
    frameH,
    -drawW / 2,
    -drawH / 2,
    drawW,
    drawH
  );
  ctx.restore();
}

function drawCanopyCluster(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.arc(cx, cy + 8, 48, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#166534';
  ctx.beginPath();
  ctx.arc(cx - 24, cy - 6, 34, 0, Math.PI * 2);
  ctx.arc(cx + 24, cy - 4, 36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(cx, cy - 16, 31, 0, Math.PI * 2);
  ctx.fill();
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

  const playerXRef = useRef<number>(CANVAS_W / 2);
  const playerTargetXRef = useRef<number>(CANVAS_W / 2);
  const playerSpeedRef = useRef<number>(300);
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

  const itemsRef = useRef<FallingItem[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const leavesRef = useRef<Leaf[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const keysRef = useRef<Record<string, boolean>>({});
  const nextIdRef = useRef<number>(1);
  const spawnTimerRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);

  const [hud, setHud] = useState({
    score: 0,
    lives: MAX_LIVES,
    combo: 0,
    wave: 1,
    abilityCd: 0,
    abilityActive: false,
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
    const img = new Image();
    img.src = ponyCatchSheet;
    img.onload = () => {
      sheetRef.current = img;
    };

    const l: Leaf[] = [];
    for (let i = 0; i < 20; i++) {
      l.push({
        x: Math.random() * CANVAS_W,
        y: Math.random() * CANVAS_H,
        vx: -20 - Math.random() * 40,
        vy: 25 + Math.random() * 35,
        size: 4.5 + Math.random() * 5,
        angle: Math.random() * Math.PI,
        vAng: (Math.random() - 0.5) * 2,
      });
    }
    leavesRef.current = l;

    return () => {
      sweetAppleAudio.stopMusic();
    };
  }, []);

  const toggleSound = useCallback(() => {
    sweetAppleAudio.unlock();
    const nextMuted = sweetAppleAudio.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted && phase === 'playing') {
      sweetAppleAudio.startMusic(waveRef.current);
    }
  }, [phase]);

  const addFloat = (x: number, y: number, text: string, color = '#fef08a') => {
    floatsRef.current.push({
      id: nextIdRef.current++,
      x,
      y: y - 10,
      text,
      color,
      life: 0.8,
    });
  };

  const triggerAbility = useCallback(() => {
    if (!abilityReadyRef.current || phase !== 'playing') return;
    abilityReadyRef.current = false;
    abilityActiveTimerRef.current = selectedPony.abilityDuration;
    abilityCdTimerRef.current = selectedPony.abilityCooldown;
    catchPoseTimerRef.current = 0.45;

    sweetAppleAudio.sfxAbility();
    shakeRef.current = 0.25;
    addFloat(playerXRef.current, CANVAS_H - 110, selectedPony.abilityName, selectedPony.color);

    if (selectedPony.id === 'rainbow_dash') {
      const goingLeft = keysRef.current['arrowleft'] || keysRef.current['a'];
      const dashDir =
        goingLeft
          ? -1
          : keysRef.current['arrowright'] || keysRef.current['d']
          ? 1
          : facingRef.current;
      facingRef.current = dashDir;
      playerXRef.current = Math.max(34, Math.min(CANVAS_W - 34, playerXRef.current + dashDir * 140));
      playerTargetXRef.current = playerXRef.current;
      for (let i = 0; i < 26; i++) {
        particlesRef.current.push({
          x: playerXRef.current + (Math.random() - 0.5) * 40,
          y: CANVAS_H - 58 + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 150,
          vy: (Math.random() - 0.5) * 60,
          size: 4 + Math.random() * 5,
          color: ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6'][i % 5],
          life: 0.6,
          maxLife: 0.6,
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
      for (let m = 0; m < 8; m++) {
        itemsRef.current.push({
          id: nextIdRef.current++,
          x: 24 + Math.random() * (CANVAS_W - 48),
          y: -20 - m * 30,
          vy: 110 + Math.random() * 40,
          vx: (Math.random() - 0.5) * 30,
          kind: 'muffin',
          size: 20,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 3,
        });
      }
      if (livesRef.current < MAX_LIVES) {
        livesRef.current++;
        sweetAppleAudio.sfxMuffin();
        addFloat(playerXRef.current, CANVAS_H - 120, '+1 ❤️ MUFFIN HEAL!', '#fde047');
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

    itemsRef.current = [];
    particlesRef.current = [];
    floatsRef.current = [];
    nextIdRef.current = 1;
    spawnTimerRef.current = 0.5;
    shakeRef.current = 0;
    lastTimeRef.current = 0;

    setHud({
      score: 0,
      lives: MAX_LIVES,
      combo: 0,
      wave: 1,
      abilityCd: 0,
      abilityActive: false,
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
    playerTargetXRef.current = Math.max(28, Math.min(CANVAS_W - 28, x));
  };

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, now: number) => {
      const t = now * 0.001;

      ctx.save();
      if (shakeRef.current > 0) {
        ctx.translate((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
      }

      // Layered Sweet Apple Acres sky & distant horizon
      const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      sky.addColorStop(0, '#38bdf8');
      sky.addColorStop(0.52, '#bae6fd');
      sky.addColorStop(0.76, '#fef3c7');
      sky.addColorStop(1, '#4ade80');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Warm sun
      const sunGlow = ctx.createRadialGradient(325, 58, 6, 325, 58, 52);
      sunGlow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
      sunGlow.addColorStop(0.5, 'rgba(253, 224, 71, 0.35)');
      sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(325, 58, 52, 0, Math.PI * 2);
      ctx.fill();

      // Rolling hills
      ctx.fillStyle = '#4d7c0f';
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_H - 96);
      ctx.quadraticCurveTo(110, CANVAS_H - 148, 230, CANVAS_H - 102);
      ctx.quadraticCurveTo(325, CANVAS_H - 135, CANVAS_W, CANVAS_H - 98);
      ctx.lineTo(CANVAS_W, CANVAS_H);
      ctx.lineTo(0, CANVAS_H);
      ctx.closePath();
      ctx.fill();

      // Red barn silhouette on right horizon
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(CANVAS_W - 96, CANVAS_H - 138, 62, 46);
      ctx.beginPath();
      ctx.moveTo(CANVAS_W - 102, CANVAS_H - 138);
      ctx.lineTo(CANVAS_W - 65, CANVAS_H - 166);
      ctx.lineTo(CANVAS_W - 28, CANVAS_H - 138);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(CANVAS_W - 75, CANVAS_H - 122, 20, 30);

      // Framed side orchard canopies
      drawCanopyCluster(ctx, 24, 62);
      drawCanopyCluster(ctx, CANVAS_W - 24, 68);

      // Wooden fence & ground
      ctx.fillStyle = '#92400e';
      ctx.fillRect(0, CANVAS_H - 46, CANVAS_W, 6);
      ctx.fillStyle = '#78350f';
      for (let f = 14; f < CANVAS_W; f += 32) {
        ctx.fillRect(f, CANVAS_H - 52, 7, 16);
      }

      const grass = ctx.createLinearGradient(0, CANVAS_H - 38, 0, CANVAS_H);
      grass.addColorStop(0, '#22c55e');
      grass.addColorStop(1, '#14532d');
      ctx.fillStyle = grass;
      ctx.fillRect(0, CANVAS_H - 38, CANVAS_W, 38);

      // Drifting leaves
      for (const lf of leavesRef.current) {
        ctx.save();
        ctx.translate(lf.x, lf.y);
        ctx.rotate(lf.angle);
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.ellipse(0, 0, lf.size, lf.size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Active ability aura
      const isAbilityActive = abilityActiveTimerRef.current > 0;
      if (isAbilityActive) {
        ctx.save();
        const radius = selectedPony.id === 'twilight_sparkle' ? 96 : 70;
        const pulse = radius + Math.sin(t * 12) * 7;
        const auraGrad = ctx.createRadialGradient(
          playerXRef.current,
          CANVAS_H - 64,
          10,
          playerXRef.current,
          CANVAS_H - 64,
          pulse
        );
        auraGrad.addColorStop(0, `${selectedPony.color}66`);
        auraGrad.addColorStop(0.7, `${selectedPony.accent}24`);
        auraGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(playerXRef.current, CANVAS_H - 64, pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = selectedPony.color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(playerXRef.current, CANVAS_H - 64, pulse - 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (selectedPony.id === 'applejack') {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.arc(playerXRef.current, CANVAS_H - 64, 72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Shaded falling items
      for (const item of itemsRef.current) {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);

        if (item.kind === 'red_apple') {
          const grad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 12);
          grad.addColorStop(0, '#f87171');
          grad.addColorStop(0.6, '#dc2626');
          grad.addColorStop(1, '#7f1d1d');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(-2.5, 0, 9.5, 0, Math.PI * 2);
          ctx.arc(2.5, 0, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.beginPath();
          ctx.ellipse(-5, -4, 3, 1.8, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#78350f';
          ctx.fillRect(-1.5, -13, 3, 5);
          ctx.fillStyle = '#16a34a';
          ctx.beginPath();
          ctx.ellipse(3, -11, 4.5, 2.2, -0.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.kind === 'golden_apple') {
          const pulseG = 11 + Math.sin(t * 14) * 2.5;
          const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, pulseG + 8);
          halo.addColorStop(0, 'rgba(255,255,255,0.95)');
          halo.addColorStop(0.5, 'rgba(251,191,36,0.55)');
          halo.addColorStop(1, 'rgba(251,191,36,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, pulseG + 8, 0, Math.PI * 2);
          ctx.fill();

          const grad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 12);
          grad.addColorStop(0, '#fef9c3');
          grad.addColorStop(0.6, '#fbbf24');
          grad.addColorStop(1, '#b45309');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(-2.5, 0, 10, 0, Math.PI * 2);
          ctx.arc(2.5, 0, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#92400e';
          ctx.fillRect(-1.5, -13.5, 3, 5);
        } else if (item.kind === 'muffin') {
          ctx.fillStyle = '#fef08a';
          ctx.strokeStyle = '#ca8a04';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-10, 2);
          ctx.lineTo(-7, 11);
          ctx.lineTo(7, 11);
          ctx.lineTo(10, 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          const muffinGrad = ctx.createRadialGradient(-2, -4, 2, 0, 0, 12);
          muffinGrad.addColorStop(0, '#fbbf24');
          muffinGrad.addColorStop(1, '#b45309');
          ctx.fillStyle = muffinGrad;
          ctx.beginPath();
          ctx.arc(-5, 0, 7, 0, Math.PI * 2);
          ctx.arc(5, 0, 7, 0, Math.PI * 2);
          ctx.arc(0, -3.5, 9.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#451a03';
          ctx.fillRect(-4.5, -4.5, 3, 3);
          ctx.fillRect(3, -2.5, 3, 3);
          ctx.fillRect(-1, 2, 3, 3);
        } else if (item.kind === 'rotten_apple') {
          ctx.fillStyle = '#5c4033';
          ctx.beginPath();
          ctx.arc(-2.5, 0, 9.5, 0, Math.PI * 2);
          ctx.arc(2.5, 0, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#a3e635';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#84cc16';
          ctx.beginPath();
          ctx.roundRect(3, -3.5, 8, 3.5, 2);
          ctx.fill();
        } else if (item.kind === 'branch') {
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-13, -6);
          ctx.lineTo(13, 6);
          ctx.moveTo(-4, -2);
          ctx.lineTo(-9, 9);
          ctx.moveTo(4, 2);
          ctx.lineTo(9, -9);
          ctx.stroke();
          ctx.fillStyle = '#15803d';
          ctx.beginPath();
          ctx.arc(-9, 9, 4, 0, Math.PI * 2);
          ctx.arc(9, -9, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.kind === 'rock') {
          const rockGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 12);
          rockGrad.addColorStop(0, '#94a3b8');
          rockGrad.addColorStop(1, '#334155');
          ctx.fillStyle = rockGrad;
          ctx.beginPath();
          ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Particles
      for (const p of particlesRef.current) {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Ground contact shadow under pony
      const px = Math.round(playerXRef.current);
      const runBob = isMovingRef.current ? Math.abs(Math.sin(t * 18)) * 5 : Math.sin(t * 4) * 1.5;
      const py = Math.round(CANVAS_H - 68 - runBob);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.ellipse(px, CANVAS_H - 34, 30, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated 4-frame pony sprite (aspect-ratio preserved)
      let frameCol = 0;
      if (catchPoseTimerRef.current > 0) {
        frameCol = 2;
      } else if (happyPoseTimerRef.current > 0 || phase === 'victory') {
        frameCol = 3;
      } else if (isMovingRef.current) {
        frameCol = 1;
      }

      ctx.save();
      ctx.translate(px, py);
      const sheet = sheetRef.current;
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        const drawBox = isAbilityActive ? 136 : 124;
        drawSheetSpriteAspectSafe(
          ctx,
          sheet,
          selectedPony.row,
          frameCol,
          SHEET_COLS,
          SHEET_ROWS,
          drawBox,
          drawBox,
          facingRef.current
        );
      } else {
        ctx.scale(facingRef.current, 1);
        ctx.fillStyle = selectedPony.color;
        ctx.beginPath();
        ctx.roundRect(-18, -38, 36, 56, 8);
        ctx.fill();
        ctx.fillStyle = '#d97706';
        ctx.fillRect(6, -18, 26, 16);
      }
      ctx.restore();

      // Floating score popups
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const f of floatsRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, f.life / 0.3);
        ctx.fillStyle = 'rgba(15,23,42,0.85)';
        ctx.fillText(f.text, f.x + 1.2, f.y + 1.2);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }

      if (isAbilityActive) {
        ctx.fillStyle = 'rgba(15,23,42,0.78)';
        ctx.beginPath();
        ctx.roundRect(CANVAS_W / 2 - 104, 48, 208, 22, 11);
        ctx.fill();
        ctx.fillStyle = selectedPony.color;
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`⚡ ${selectedPony.abilityName} ACTIVE!`, CANVAS_W / 2, 59);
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

      if (abilityActiveTimerRef.current > 0) {
        abilityActiveTimerRef.current = Math.max(0, abilityActiveTimerRef.current - dt);
      }
      if (abilityCdTimerRef.current > 0) {
        abilityCdTimerRef.current = Math.max(0, abilityCdTimerRef.current - dt);
        if (abilityCdTimerRef.current === 0 && abilityActiveTimerRef.current === 0) {
          abilityReadyRef.current = true;
          sweetAppleAudio.sfxWaveUp();
          addFloat(playerXRef.current, CANVAS_H - 110, 'ABILITY READY! (SPACE)', selectedPony.color);
        }
      }
      if (pinkieSaveCdRef.current > 0) {
        pinkieSaveCdRef.current = Math.max(0, pinkieSaveCdRef.current - dt);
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
      playerXRef.current = Math.max(28, Math.min(CANVAS_W - 28, playerXRef.current));
      isMovingRef.current = Math.abs(playerXRef.current - prevX) > 0.6;

      const nextWave = Math.min(6, 1 + Math.floor(itemsCaughtRef.current / 15) + Math.floor(playTimeRef.current / 22));
      if (nextWave !== waveRef.current) {
        waveRef.current = nextWave;
        sweetAppleAudio.sfxWaveUp();
        sweetAppleAudio.startMusic(nextWave);
        addFloat(CANVAS_W / 2, 160, `WAVE ${nextWave}: HARVEST SPEED UP! 🍂`, '#fbbf24');
      }

      spawnTimerRef.current -= dt;
      if (spawnTimerRef.current <= 0) {
        const roll = Math.random();
        let kind: ItemKind = 'red_apple';

        const goldenChance = selectedPony.id === 'rarity' ? 0.24 : 0.08 + waveRef.current * 0.02;
        const rottenChance = 0.08 + waveRef.current * 0.04;
        const hazardChance = waveRef.current >= 2 ? 0.07 + waveRef.current * 0.03 : 0;
        const muffinChance = selectedPony.id === 'muffins' ? 0.22 : 0.06;

        if (roll < goldenChance) kind = 'golden_apple';
        else if (roll < goldenChance + muffinChance) kind = 'muffin';
        else if (roll < goldenChance + muffinChance + rottenChance) kind = 'rotten_apple';
        else if (roll < goldenChance + muffinChance + rottenChance + hazardChance) {
          kind = Math.random() < 0.5 ? 'branch' : 'rock';
        }

        const xPos = 24 + Math.random() * (CANVAS_W - 48);
        const fallSpeed = 120 + waveRef.current * 18 + Math.random() * 45;
        const isBreezeActive = selectedPony.id === 'fluttershy' && abilityActiveTimerRef.current > 0;

        itemsRef.current.push({
          id: nextIdRef.current++,
          x: xPos,
          y: -20,
          vy: isBreezeActive ? fallSpeed * 0.45 : fallSpeed,
          vx: waveRef.current >= 3 ? (Math.random() - 0.5) * (waveRef.current * 14) : 0,
          kind,
          size: kind === 'branch' ? 24 : 18,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 3,
        });

        spawnTimerRef.current = Math.max(0.45, 1.15 - waveRef.current * 0.12) + Math.random() * 0.5;
      }

      for (const lf of leavesRef.current) {
        lf.y += lf.vy * dt;
        lf.x += lf.vx * dt;
        lf.angle += lf.vAng * dt;
        if (lf.y > CANVAS_H + 10) {
          lf.y = -10;
          lf.x = Math.random() * CANVAS_W;
        }
      }

      const activeItems: FallingItem[] = [];
      const bx = playerXRef.current + facingRef.current * 18;
      const by = CANVAS_H - BASKET_OFFSET_Y;

      const catchW =
        selectedPony.id === 'twilight_sparkle' && abilityActiveTimerRef.current > 0
          ? 120
          : selectedPony.id === 'applejack'
          ? 44
          : 36;
      const catchH = 26;

      for (const item of itemsRef.current) {
        if (selectedPony.id === 'applejack') {
          const pullDist = abilityActiveTimerRef.current > 0 ? 120 : 64;
          const dxToBasket = bx - item.x;
          const dyToBasket = by - item.y;
          const distToBasket = Math.hypot(dxToBasket, dyToBasket);
          if (distToBasket < pullDist && dyToBasket > 0) {
            const pullStrength = abilityActiveTimerRef.current > 0 ? 190 : 85;
            item.x += (dxToBasket / distToBasket) * pullStrength * dt;
          }
        }

        item.y += item.vy * dt;
        item.x += item.vx * dt;
        item.rot += item.vRot * dt;

        if (Math.abs(item.x - bx) < catchW && Math.abs(item.y - by) < catchH && item.y < CANVAS_H - 36) {
          itemsCaughtRef.current++;
          if (item.kind === 'red_apple') {
            comboRef.current++;
            scoreRef.current += 1 + Math.floor(comboRef.current / 10);
            catchPoseTimerRef.current = 0.24;
            sweetAppleAudio.sfxCatch(comboRef.current);
            addFloat(item.x, item.y, `+1 (x${comboRef.current})`, '#fde047');
            for (let i = 0; i < 6; i++) {
              particlesRef.current.push({
                x: item.x,
                y: item.y,
                vx: (Math.random() - 0.5) * 80,
                vy: -30 - Math.random() * 50,
                size: 2.5 + Math.random() * 2,
                color: '#dc2626',
                life: 0.4,
                maxLife: 0.4,
                alpha: 1,
              });
            }
          } else if (item.kind === 'golden_apple') {
            comboRef.current++;
            scoreRef.current += 3 + Math.floor(comboRef.current / 10) * 2;
            happyPoseTimerRef.current = 0.35;
            sweetAppleAudio.sfxGolden();
            addFloat(item.x, item.y, '✨ GOLD +3 ✨', '#fbbf24');
            for (let i = 0; i < 12; i++) {
              particlesRef.current.push({
                x: item.x,
                y: item.y,
                vx: (Math.random() - 0.5) * 120,
                vy: -40 - Math.random() * 70,
                size: 3 + Math.random() * 3,
                color: '#fbbf24',
                life: 0.5,
                maxLife: 0.5,
                alpha: 1,
              });
            }
          } else if (item.kind === 'muffin') {
            comboRef.current++;
            scoreRef.current += 2;
            happyPoseTimerRef.current = 0.32;
            sweetAppleAudio.sfxMuffin();
            addFloat(item.x, item.y, '🧁 MUFFIN +2 🧁', '#fef08a');
          } else {
            comboRef.current = 0;
            livesRef.current = Math.max(0, livesRef.current - 1);
            sweetAppleAudio.sfxHazard();
            shakeRef.current = 0.22;
            addFloat(item.x, item.y, '-1 ❤️ HAZARD!', '#ef4444');
          }

          maxComboRef.current = Math.max(maxComboRef.current, comboRef.current);
          continue;
        }

        if (item.y > CANVAS_H - 44) {
          const isGood = item.kind === 'red_apple' || item.kind === 'golden_apple' || item.kind === 'muffin';
          if (isGood) {
            if (selectedPony.id === 'pinkie_pie' && pinkieSaveCdRef.current <= 0 && !item.bounced) {
              pinkieSaveCdRef.current = 12.0;
              item.bounced = true;
              item.vy = -180;
              item.vx = (Math.random() - 0.5) * 60;
              addFloat(item.x, CANVAS_H - 50, '🎉 PARTY BOUNCE SAVE! 🎉', '#ec4899');
              sweetAppleAudio.sfxAbility();
              activeItems.push(item);
              continue;
            }

            livesRef.current = Math.max(0, livesRef.current - 1);
            comboRef.current = 0;
            sweetAppleAudio.sfxHazard();
            addFloat(item.x, CANVAS_H - 44, 'MISSED! -1 ❤️', '#f87171');
            shakeRef.current = 0.15;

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
        .map((f) => ({ ...f, y: f.y - 32 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      if (itemsCaughtRef.current >= 80 && livesRef.current > 0) {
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
          score: scoreRef.current + 25,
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
        wave: waveRef.current,
        abilityCd: Math.ceil(abilityCdTimerRef.current),
        abilityActive: abilityActiveTimerRef.current > 0,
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
      <span key={i} style={{ fontSize: '1.2rem', opacity: hud.lives > i ? 1 : 0.25 }}>
        ❤️
      </span>
    ));

  return (
    <div style={{ maxWidth: '420px', margin: '0 auto', paddingTop: '1rem', textAlign: 'center' }}>
      {phase === 'select' && (
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.9)',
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
          <p style={{ margin: '0 0 1rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            Pick your favorite pony to catch falling apples & muffins! Dodge wormy apples & falling obstacles.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: '0.55rem',
              maxHeight: '330px',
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
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: p.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.4rem',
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
              fontSize: '0.9rem',
              marginBottom: '0.35rem',
            }}
          >
            <span>Score: {hud.score}</span>
            <span>Combo: {hud.combo > 1 ? `🔥 ${hud.combo}` : '—'}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              {renderHearts()}
              <button
                type="button"
                onClick={toggleSound}
                aria-label={muted ? 'Unmute' : 'Mute'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.9rem' }}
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
              fontSize: '0.76rem',
              fontWeight: 600,
              marginBottom: '0.45rem',
              color: '#cbd5e1',
            }}
          >
            <span>Wave: {hud.wave} / 6</span>
            <span>Pony: {selectedPony.name}</span>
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
              maxWidth: '400px',
              margin: '0 auto 0.75rem',
              borderRadius: '14px',
              overflow: 'hidden',
              border: `2.5px solid ${selectedPony.color}`,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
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
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#cbd5e1' }}>
                  {finalStats.ponyName} gathered the bounty for Sweet Apple Acres!
                </p>
                <div
                  style={{
                    fontSize: '0.95rem',
                    background: 'rgba(255,255,255,0.08)',
                    padding: '0.6rem 1.2rem',
                    borderRadius: '8px',
                  }}
                >
                  <div>
                    Final Score: <strong>{finalStats.score} pts</strong>
                  </div>
                  <div>
                    Apples Caught: <strong>{finalStats.caught}</strong>
                  </div>
                  <div>
                    Max Combo: <strong>{finalStats.maxCombo}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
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
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#cbd5e1' }}>
                  The harvest overwhelmed {finalStats.ponyName}!
                </p>
                <div
                  style={{
                    fontSize: '0.9rem',
                    background: 'rgba(255,255,255,0.08)',
                    padding: '0.5rem 1rem',
                    borderRadius: '8px',
                  }}
                >
                  <div>
                    Score: <strong>{finalStats.score} pts</strong>
                  </div>
                  <div>
                    Apples Caught: <strong>{finalStats.caught}</strong>
                  </div>
                  <div>
                    Reached Wave: <strong>{finalStats.wave}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
                  <button type="button" className="mg-btn" onClick={() => startGame(selectedPony)}>
                    Try Again
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn-secondary"
                    onClick={() => setPhase('select')}
                  >
                    Change Pony
                  </button>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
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
                minWidth: '130px',
                width: 'auto',
                fontSize: '0.75rem',
                padding: '0.35rem 0.75rem',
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