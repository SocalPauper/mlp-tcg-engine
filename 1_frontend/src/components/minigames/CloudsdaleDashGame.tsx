import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';
import { gameAudio } from './cloudsdaleAudio';

import rainbowDashSprite from './assets/cloudsdale/rainbow-dash.webp';
import stormCloudSprite from './assets/cloudsdale/storm-cloud.webp';
import changelingSprite from './assets/cloudsdale/changeling.webp';
import cutieMarkSprite from './assets/cloudsdale/cutie-mark.webp';
import paraspriteSprite from './assets/cloudsdale/parasprite.webp';
import tornadoSprite from './assets/cloudsdale/tornado.webp';
import bugbearSprite from './assets/cloudsdale/bugbear.webp';
import chrysalisSprite from './assets/cloudsdale/chrysalis.webp';

import tirekSprite from './assets/cloudsdale/lord-tirek.webp';
import discordSprite from './assets/cloudsdale/discord.webp';
import nightmareMoonSprite from './assets/cloudsdale/nightmare-moon.webp';
import sombraSprite from './assets/cloudsdale/king-sombra.webp';

import fluttershyOverhead from './assets/cloudsdale/fluttershy-overhead.webp';
import applejackOverhead from './assets/cloudsdale/applejack-overhead.webp';
import pinkieOverhead from './assets/cloudsdale/pinkie-overhead.webp';
import twilightOverhead from './assets/cloudsdale/twilight-overhead.webp';
import rarityOverhead from './assets/cloudsdale/rarity-overhead.webp';

import rdFront from './assets/cloudsdale/rainbow-dash-front.webp';
import fluttershyFront from './assets/cloudsdale/fluttershy-front.webp';
import applejackFront from './assets/cloudsdale/applejack-front.webp';
import pinkieFront from './assets/cloudsdale/pinkie-front.webp';
import twilightFront from './assets/cloudsdale/twilight-front.webp';
import rarityFront from './assets/cloudsdale/rarity-front.webp';

type EntityKind =
  | 'cloud'
  | 'changeling'
  | 'cutie_mark'
  | 'parasprite'
  | 'tornado'
  | 'barrel'
  | 'bat'
  | 'chaos_bubble'
  | 'magic_orb'
  | 'dark_crystal'
  | 'heart'
  | 'boss_projectile'
  | 'zap_bolt'
  | 'player_missile'
  | 'party_cannon';

type ZoneId =
  | 'cloudsdale'
  | 'sweet_apple_acres'
  | 'ponyville'
  | 'everfree_forest'
  | 'canterlot'
  | 'crystal_empire';

interface ZoneDef {
  id: ZoneId;
  stageNum: number;
  name: string;
  minDist: number;
  bossTriggerDist: number;
  bossId: 'bugbear' | 'tirek' | 'discord' | 'nightmare' | 'chrysalis' | 'sombra';
  bossName: string;
  bossMaxHp: number;
  allyName: string;
  perkLabel: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  edgeColor: string;
  starAlpha: number;
  accent: string;
}

interface BossState {
  id: 'bugbear' | 'tirek' | 'discord' | 'nightmare' | 'chrysalis' | 'sombra' | null;
  hp: number;
  maxHp: number;
  x: number;
  targetX: number;
  attackTimer: number;
  patternStep: number;
  spiralAngle: number;
  active: boolean;
  hitFlash: number;
}

interface Entity {
  id: number;
  x: number;
  y: number;
  baseX: number;
  kind: EntityKind;
  phase: number;
  shifted: boolean;
  telegraph: number;
  vx?: number;
  vy?: number;
  radius?: number;
}

interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  maxLife: number;
  color: string;
  w: number;
  h: number;
}

interface SceneryProp {
  x: number;
  y: number;
  size: number;
  variant: number;
  side: 0 | 1;
}

interface WindStreak {
  x: number;
  y: number;
  len: number;
  speedFactor: number;
  alpha: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  twinkleOffset: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const CANVAS_W = 360;
const CANVAS_H = 520;
const PLAYER_MIN_X = 24;
const PLAYER_MAX_X = CANVAS_W - 24;
const PLAYER_MIN_Y = 165;
const PLAYER_MAX_Y = 476;
const PLAYER_START_X = CANVAS_W / 2;
const PLAYER_START_Y = 432;
const PLAYER_HITBOX_R = 8; // Touhou-style tiny core hitbox
const PLAYER_PICKUP_R = 26; // Generous pickup radius for Cutie Marks / Hearts / Zap
const PLAYER_SPEED = 245;
const PLAYER_FOCUS_SPEED = 115;

const SPAWN_COLUMNS = [44, 112, 180, 248, 316];
const BASE_MAX_LIVES = 3;
const BOOST_THRESHOLD = 8;
const BOOST_DURATION = 4.0;

const RAINBOW = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
const CONFETTI_COLORS = ['#f472b6', '#fde047', '#38bdf8', '#4ade80', '#c084fc', '#fb923c'];

const ZONES: ZoneDef[] = [
  {
    id: 'cloudsdale',
    stageNum: 1,
    name: 'Cloudsdale',
    minDist: 0,
    bossTriggerDist: 700,
    bossId: 'bugbear',
    bossName: 'THE BUGBEAR',
    bossMaxHp: 9,
    allyName: 'Fluttershy',
    perkLabel: 'PERK: BIRD SHIELD (TANKS 1 HIT)',
    skyTop: '#0284c7',
    skyMid: '#38bdf8',
    skyBottom: '#1d4ed8',
    edgeColor: 'rgba(255,255,255,0.28)',
    starAlpha: 0,
    accent: '#bae6fd',
  },
  {
    id: 'sweet_apple_acres',
    stageNum: 2,
    name: 'Sweet Apple Acres',
    minDist: 800,
    bossTriggerDist: 1500,
    bossId: 'tirek',
    bossName: 'LORD TIREK',
    bossMaxHp: 12,
    allyName: 'Applejack',
    perkLabel: 'PERK: +1 MAX HEART!',
    skyTop: '#166534',
    skyMid: '#22c55e',
    skyBottom: '#4d7c0f',
    edgeColor: 'rgba(20,83,45,0.55)',
    starAlpha: 0,
    accent: '#fef08a',
  },
  {
    id: 'ponyville',
    stageNum: 3,
    name: 'Ponyville',
    minDist: 1600,
    bossTriggerDist: 2300,
    bossId: 'discord',
    bossName: 'DISCORD',
    bossMaxHp: 14,
    allyName: 'Pinkie Pie',
    perkLabel: 'PERK: PARTY CANNON (SPACE)',
    skyTop: '#1d4ed8',
    skyMid: '#60a5fa',
    skyBottom: '#f472b6',
    edgeColor: 'rgba(244,114,182,0.32)',
    starAlpha: 0,
    accent: '#fde68a',
  },
  {
    id: 'everfree_forest',
    stageNum: 4,
    name: 'Everfree Forest',
    minDist: 2400,
    bossTriggerDist: 3100,
    bossId: 'nightmare',
    bossName: 'NIGHTMARE MOON',
    bossMaxHp: 16,
    allyName: 'Twilight Sparkle',
    perkLabel: 'PERK: HALF-DAMAGE BARRIER!',
    skyTop: '#022c22',
    skyMid: '#064e3b',
    skyBottom: '#1e1b4b',
    edgeColor: 'rgba(2,44,34,0.85)',
    starAlpha: 0.45,
    accent: '#6ee7b7',
  },
  {
    id: 'canterlot',
    stageNum: 5,
    name: 'Canterlot',
    minDist: 3200,
    bossTriggerDist: 3900,
    bossId: 'chrysalis',
    bossName: 'QUEEN CHRYSALIS',
    bossMaxHp: 18,
    allyName: 'Rarity',
    perkLabel: 'PERK: CUTIE MARK MAGNET!',
    skyTop: '#312e81',
    skyMid: '#9333ea',
    skyBottom: '#f59e0b',
    edgeColor: 'rgba(251,191,36,0.36)',
    starAlpha: 0.55,
    accent: '#fef3c7',
  },
  {
    id: 'crystal_empire',
    stageNum: 6,
    name: 'Crystal Empire',
    minDist: 4000,
    bossTriggerDist: 4700,
    bossId: 'sombra',
    bossName: 'KING SOMBRA',
    bossMaxHp: 22,
    allyName: 'The Mane 6',
    perkLabel: 'ALL 6 PONIES UNITED!',
    skyTop: '#020617',
    skyMid: '#0e7490',
    skyBottom: '#38bdf8',
    edgeColor: 'rgba(103,232,249,0.42)',
    starAlpha: 0.95,
    accent: '#67e8f9',
  },
];

const ASSET_PATHS = {
  player: rainbowDashSprite,
  cloud: stormCloudSprite,
  changeling: changelingSprite,
  cutieMark: cutieMarkSprite,
  parasprite: paraspriteSprite,
  tornado: tornadoSprite,
  bugbear: bugbearSprite,
  chrysalis: chrysalisSprite,
  tirek: tirekSprite,
  discord: discordSprite,
  nightmare: nightmareMoonSprite,
  sombra: sombraSprite,
  fluttershyOverhead,
  applejackOverhead,
  pinkieOverhead,
  twilightOverhead,
  rarityOverhead,
  rdFront,
  fluttershyFront,
  applejackFront,
  pinkieFront,
  twilightFront,
  rarityFront,
} as const;

type AssetKey = keyof typeof ASSET_PATHS;

function getZoneForDistance(dist: number): ZoneDef {
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (dist >= ZONES[i].minDist) return ZONES[i];
  }
  return ZONES[0];
}

function drawSpriteTransformed(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotationRad = 0
): boolean {
  if (!img || !img.complete || img.naturalWidth === 0) return false;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (rotationRad !== 0) ctx.rotate(rotationRad);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  ctx.restore();
  return true;
}

function makeSceneryProps(): SceneryProp[] {
  const props: SceneryProp[] = [];
  for (let i = 0; i < 16; i++) {
    const side: 0 | 1 = i % 2 === 0 ? 0 : 1;
    props.push({
      x: side === 0 ? 22 + Math.random() * 26 : CANVAS_W - 48 + Math.random() * 26,
      y: Math.random() * CANVAS_H,
      size: 24 + Math.random() * 14,
      variant: i % 3,
      side,
    });
  }
  return props;
}

function makeWindStreaks(): WindStreak[] {
  const streaks: WindStreak[] = [];
  for (let i = 0; i < 16; i++) {
    streaks.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      len: 18 + Math.random() * 28,
      speedFactor: 0.9 + Math.random() * 0.6,
      alpha: 0.08 + Math.random() * 0.14,
    });
  }
  return streaks;
}

function makeStars(): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < 38; i++) {
    stars.push({
      x: Math.floor(Math.random() * CANVAS_W),
      y: Math.floor(Math.random() * CANVAS_H),
      r: Math.random() < 0.75 ? 1.5 : 2.5,
      twinkleOffset: Math.random() * Math.PI * 2,
    });
  }
  return stars;
}

function drawZoneBackdrop(
  ctx: CanvasRenderingContext2D,
  zoneId: ZoneId,
  scrollY: number,
  t: number
) {
  const off = Math.round(scrollY) % 80;

  if (zoneId === 'cloudsdale') {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    for (let y = -80 + off; y < CANVAS_H + 80; y += 80) {
      ctx.beginPath();
      ctx.arc(16, y, 28, 0, Math.PI * 2);
      ctx.arc(CANVAS_W - 16, y + 36, 30, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'sweet_apple_acres') {
    ctx.fillStyle = 'rgba(180,83,9,0.22)';
    ctx.fillRect(118, 0, 124, CANVAS_H);
    ctx.fillStyle = 'rgba(254,240,138,0.1)';
    for (let y = -80 + off; y < CANVAS_H + 80; y += 80) {
      ctx.fillRect(126, y, 108, 4);
    }
  } else if (zoneId === 'ponyville') {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(114, 0, 132, CANVAS_H);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let y = -80 + off; y < CANVAS_H + 80; y += 40) {
      ctx.beginPath();
      ctx.roundRect(124, y, 36, 16, 6);
      ctx.roundRect(198, y + 20, 36, 16, 6);
      ctx.fill();
    }
  } else if (zoneId === 'everfree_forest') {
    const mistA = 0.08 + 0.04 * Math.sin(t * 2);
    ctx.fillStyle = `rgba(110,231,183,${mistA.toFixed(2)})`;
    for (let y = -80 + off; y < CANVAS_H + 80; y += 80) {
      ctx.fillRect(0, y, CANVAS_W, 22);
    }
  } else if (zoneId === 'canterlot') {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(46, 0, 8, CANVAS_H);
    ctx.fillRect(CANVAS_W - 54, 0, 8, CANVAS_H);
    ctx.fillStyle = 'rgba(251,191,36,0.22)';
    for (let y = -80 + off; y < CANVAS_H + 80; y += 80) {
      ctx.fillRect(28, y, 18, 6);
      ctx.fillRect(CANVAS_W - 46, y, 18, 6);
    }
  } else {
    const shimmer = 0.08 + 0.06 * Math.sin(t * 3);
    ctx.fillStyle = `rgba(103,232,249,${shimmer.toFixed(2)})`;
    for (let y = -80 + off; y < CANVAS_H + 80; y += 80) {
      ctx.fillRect(0, y, CANVAS_W, 6);
    }
  }
}

function drawSceneryProp(
  ctx: CanvasRenderingContext2D,
  zoneId: ZoneId,
  prop: SceneryProp,
  t: number
) {
  const x = Math.round(prop.x);
  const y = Math.round(prop.y);
  const s = Math.round(prop.size);
  ctx.save();
  ctx.translate(x, y);

  if (zoneId === 'cloudsdale') {
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.arc(-s * 0.35, 2, s * 0.42, 0, Math.PI * 2);
    ctx.arc(0, -s * 0.2, s * 0.5, 0, Math.PI * 2);
    ctx.arc(s * 0.38, 2, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (zoneId === 'sweet_apple_acres') {
    if (prop.variant === 2) {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.roundRect(-s * 0.65, -s * 0.55, s * 1.3, s * 1.1, 6);
      ctx.fill();
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(-s * 0.6, -s * 0.5, s * 1.2, s * 0.45);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-s * 0.65, -2, s * 1.3, 4);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(3, 4, s * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(-s * 0.14, -s * 0.14, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-s * 0.18, -s * 0.1, 2.8, 0, Math.PI * 2);
      ctx.arc(s * 0.2, s * 0.14, 2.8, 0, Math.PI * 2);
      ctx.arc(-s * 0.05, s * 0.25, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'ponyville') {
    const roofs = ['#ec4899', '#eab308', '#8b5cf6'];
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.roundRect(-s * 0.5 + 3, -s * 0.5 + 4, s, s, 8);
    ctx.fill();
    ctx.fillStyle = roofs[prop.variant];
    ctx.beginPath();
    ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-s * 0.35, -s * 0.35, s * 0.7, 5);
  } else if (zoneId === 'everfree_forest') {
    ctx.fillStyle = '#064e3b';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#022c22';
    ctx.beginPath();
    ctx.arc(s * 0.15, -s * 0.12, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    if (prop.variant === 0 && Math.sin(t * 5 + prop.x) > 0.1) {
      ctx.fillStyle = '#6ee7b7';
      ctx.beginPath();
      ctx.arc(-s * 0.2, s * 0.15, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'canterlot') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const shimmer = 0.5 + 0.3 * Math.sin(t * 5 + prop.x * 0.1);
    ctx.fillStyle = `rgba(103,232,249,${shimmer.toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.65);
    ctx.lineTo(s * 0.45, 0);
    ctx.lineTo(0, s * 0.65);
    ctx.lineTo(-s * 0.45, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const CloudsdaleDashGame: React.FC<MiniGameProps> = ({
  onComplete,
  onBack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const spawnTimerRef = useRef<number>(0);
  const nextIdRef = useRef<number>(1);
  const completedRef = useRef<boolean>(false);

  const assetsRef = useRef<Partial<Record<AssetKey, HTMLImageElement>>>({});
  const sceneryRef = useRef<SceneryProp[]>(makeSceneryProps());
  const windStreaksRef = useRef<WindStreak[]>(makeWindStreaks());
  const starsRef = useRef<Star[]>(makeStars());
  const trailRef = useRef<TrailParticle[]>([]);
  const confettiRef = useRef<ConfettiParticle[]>([]);
  const floatsRef = useRef<FloatingText[]>([]);

  // Free 2D flight state
  const keysRef = useRef<Record<string, boolean>>({});
  const pointerTargetRef = useRef<{ x: number; y: number } | null>(null);
  const playerXRef = useRef<number>(PLAYER_START_X);
  const playerYRef = useRef<number>(PLAYER_START_Y);
  const playerTiltRef = useRef<number>(0);
  const focusingRef = useRef<boolean>(false);

  const entitiesRef = useRef<Entity[]>([]);
  const speedRef = useRef<number>(165);
  const scrollYRef = useRef<number>(0);
  const distanceRef = useRef<number>(0);
  const cutieMarksRef = useRef<number>(0);
  const boostChargeRef = useRef<number>(0);
  const boostTimerRef = useRef<number>(0);
  const livesRef = useRef<number>(BASE_MAX_LIVES);
  const maxLivesRef = useRef<number>(BASE_MAX_LIVES);
  const invulnRef = useRef<number>(0);
  const currentZoneIdRef = useRef<ZoneId>('cloudsdale');
  const zoneBannerTimerRef = useRef<number>(0);
  const patternNoteRef = useRef<string>('');
  const shakeRef = useRef<number>(0);

  // Mane 6 Rescue Perk states
  const birdShieldRef = useRef<boolean>(false);
  const cannonReadyRef = useRef<boolean>(false);
  const hasBarrierRef = useRef<boolean>(false);
  const hasMagnetRef = useRef<boolean>(false);

  const stageTransitionTimerRef = useRef<number>(0);
  const nextMissionTextRef = useRef<string>('');
  const nextMissionSubRef = useRef<string>('');
  const nextPerkTextRef = useRef<string>('');
  const rescuedAlliesRef = useRef<string[]>([]);
  const victoryPortraitRef = useRef<HTMLImageElement | undefined>(undefined);

  const bossRef = useRef<BossState>({
    id: null,
    hp: 0,
    maxHp: 0,
    x: PLAYER_START_X,
    targetX: PLAYER_START_X,
    attackTimer: 0,
    patternStep: 0,
    spiralAngle: 0,
    active: false,
    hitFlash: 0,
  });

  const [muted, setMuted] = useState<boolean>(() => gameAudio.isMuted());
  const toggleSound = useCallback(() => {
    gameAudio.unlock();
    setMuted(gameAudio.toggleMute());
  }, []);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover' | 'victory'>('ready');
  const [cutsceneStep, setCutsceneStep] = useState<number>(0);

  useEffect(() => {
    if (phase !== 'victory') {
      setCutsceneStep(0);
      return;
    }
    const t1 = window.setTimeout(() => setCutsceneStep(1), 1600);
    const t2 = window.setTimeout(() => setCutsceneStep(2), 3400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [phase]);

  const [hud, setHud] = useState({
    distance: 0,
    cutieMarks: 0,
    lives: BASE_MAX_LIVES,
    maxLives: BASE_MAX_LIVES,
    zoneName: ZONES[0].name,
    boost: 0,
    boosting: false,
    shielded: false,
    birdShield: false,
    cannonReady: false,
    hasBarrier: false,
    hasMagnet: false,
    stageLabel: 'STAGE 1: THE BUGBEAR',
  });
  const [finalStats, setFinalStats] = useState({
    distance: 0,
    cutieMarks: 0,
    score: 0,
    zoneName: ZONES[0].name,
    clearedAll: false,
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

    return () => {
      gameAudio.stopMusic();
    };
  }, []);

  const addFloat = (x: number, y: number, text: string, color: string) => {
    floatsRef.current.push({ x, y, text, color, life: 0.85 });
  };

  const spawnConfetti = useCallback((x: number, y: number, count = 24) => {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 90 + Math.random() * 190;
      confettiRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 60,
        vy: Math.sin(ang) * spd - 30,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        life: 0.85 + Math.random() * 0.5,
        maxLife: 1.35,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        w: 4 + Math.random() * 4,
        h: 3 + Math.random() * 3,
      });
    }
  }, []);

  const firePartyCannon = useCallback(() => {
    if (!cannonReadyRef.current) return;
    cannonReadyRef.current = false;
    gameAudio.sfxPartyBlower();
    spawnConfetti(playerXRef.current, playerYRef.current - 24, 28);
    entitiesRef.current.push({
      id: nextIdRef.current++,
      x: playerXRef.current,
      baseX: playerXRef.current,
      y: playerYRef.current - 26,
      kind: 'party_cannon',
      phase: 0,
      shifted: false,
      telegraph: 0,
    });
    shakeRef.current = 0.22;
    addFloat(playerXRef.current, playerYRef.current - 30, 'PARTY CANNON!', '#f472b6');
  }, [spawnConfetti]);

  const startGame = useCallback(() => {
    gameAudio.unlock();
    gameAudio.setMusicMood('cloudsdale');

    keysRef.current = {};
    pointerTargetRef.current = null;
    playerXRef.current = PLAYER_START_X;
    playerYRef.current = PLAYER_START_Y;
    playerTiltRef.current = 0;
    focusingRef.current = false;

    entitiesRef.current = [];
    trailRef.current = [];
    confettiRef.current = [];
    floatsRef.current = [];
    speedRef.current = 165;
    scrollYRef.current = 0;
    distanceRef.current = 0;
    cutieMarksRef.current = 0;
    boostChargeRef.current = 0;
    boostTimerRef.current = 0;
    maxLivesRef.current = BASE_MAX_LIVES;
    livesRef.current = BASE_MAX_LIVES;
    invulnRef.current = 0;
    birdShieldRef.current = false;
    cannonReadyRef.current = false;
    hasBarrierRef.current = false;
    hasMagnetRef.current = false;
    currentZoneIdRef.current = 'cloudsdale';
    zoneBannerTimerRef.current = 2.4;
    patternNoteRef.current = 'STAGE 1: THE BUGBEAR';
    shakeRef.current = 0;
    stageTransitionTimerRef.current = 0;
    nextMissionTextRef.current = '';
    nextMissionSubRef.current = '';
    nextPerkTextRef.current = '';
    rescuedAlliesRef.current = [];
    victoryPortraitRef.current = undefined;
    spawnTimerRef.current = 0.65;
    lastTimeRef.current = 0;
    completedRef.current = false;

    bossRef.current = {
      id: null,
      hp: 0,
      maxHp: 0,
      x: PLAYER_START_X,
      targetX: PLAYER_START_X,
      attackTimer: 0,
      patternStep: 0,
      spiralAngle: 0,
      active: false,
      hitFlash: 0,
    };

    setHud({
      distance: 0,
      cutieMarks: 0,
      lives: BASE_MAX_LIVES,
      maxLives: BASE_MAX_LIVES,
      zoneName: ZONES[0].name,
      boost: 0,
      boosting: false,
      shielded: false,
      birdShield: false,
      cannonReady: false,
      hasBarrier: false,
      hasMagnet: false,
      stageLabel: 'STAGE 1: THE BUGBEAR',
    });
    setPhase('playing');
  }, []);

  // Keyboard bindings for 8-way flight + Focus (Shift) + Party Cannon (Space)
  useEffect(() => {
    if (phase !== 'playing') {
      keysRef.current = {};
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) {
        e.preventDefault();
      }
      keysRef.current[k] = true;
      if (k === 'shift') focusingRef.current = true;
      if (k === ' ') firePartyCannon();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current[k] = false;
      if (k === 'shift') focusingRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [phase, firePartyCannon]);

  // Smooth touch / mouse drag on canvas
  const updatePointerTarget = (clientX: number, clientY: number, isTouch: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY - (isTouch ? 42 : 0);
    pointerTargetRef.current = {
      x: Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, x)),
      y: Math.max(PLAYER_MIN_Y, Math.min(PLAYER_MAX_Y, y)),
    };
  };

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, now: number) => {
    const dist = distanceRef.current;
    const zone = getZoneForDistance(dist);
    const isDarkBiome = zone.id === 'everfree_forest' || zone.id === 'crystal_empire';
    const t = now * 0.001;

    ctx.save();
    if (shakeRef.current > 0) {
      const sx = (Math.random() - 0.5) * 6;
      const sy = (Math.random() - 0.5) * 6;
      ctx.translate(sx, sy);
    }

    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, zone.skyTop);
    sky.addColorStop(0.55, zone.skyMid);
    sky.addColorStop(1, zone.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (zone.starAlpha > 0) {
      for (const s of starsRef.current) {
        const twinkle = 0.5 + 0.5 * Math.sin(t * 2.5 + s.twinkleOffset);
        ctx.fillStyle = `rgba(255,255,255,${(zone.starAlpha * twinkle).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawZoneBackdrop(ctx, zone.id, scrollYRef.current, t);

    ctx.fillStyle = zone.edgeColor;
    ctx.fillRect(0, 0, 14, CANVAS_H);
    ctx.fillRect(CANVAS_W - 14, 0, 14, CANVAS_H);

    for (const prop of sceneryRef.current) {
      drawSceneryProp(ctx, zone.id, prop, t);
    }

    for (const w of windStreaksRef.current) {
      ctx.fillStyle = `rgba(255,255,255,${
        boostTimerRef.current > 0 ? Math.min(0.55, w.alpha * 2.2) : w.alpha
      })`;
      ctx.fillRect(Math.round(w.x), Math.round(w.y), 2, Math.round(w.len));
    }

    for (const p of trailRef.current) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * (boostTimerRef.current > 0 ? 0.92 : 0.7);
      ctx.fillStyle = p.color;
      const sz = Math.max(2, Math.round(p.size * (0.5 + 0.5 * alpha)));
      ctx.beginPath();
      ctx.roundRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz, 2);
      ctx.fill();
      ctx.restore();
    }

    const sprites = assetsRef.current;

    const boss = bossRef.current;
    if (boss.active && boss.id) {
      const bx = Math.round(boss.x);
      const by = Math.round(92 + Math.sin(t * 4.5) * 5);
      let bossImg = sprites.bugbear;
      if (boss.id === 'tirek') bossImg = sprites.tirek;
      else if (boss.id === 'discord') bossImg = sprites.discord;
      else if (boss.id === 'nightmare') bossImg = sprites.nightmare;
      else if (boss.id === 'chrysalis') bossImg = sprites.chrysalis;
      else if (boss.id === 'sombra') bossImg = sprites.sombra;

      ctx.save();
      if (isDarkBiome) {
        const bgHalo = ctx.createRadialGradient(bx, by, 14, bx, by, 66);
        bgHalo.addColorStop(0, 'rgba(248, 250, 252, 0.25)');
        bgHalo.addColorStop(1, 'rgba(103, 232, 249, 0)');
        ctx.fillStyle = bgHalo;
        ctx.beginPath();
        ctx.arc(bx, by, 66, 0, Math.PI * 2);
        ctx.fill();
      }
      if (boss.hitFlash > 0) {
        const flashGlow = ctx.createRadialGradient(bx, by, 8, bx, by, 60);
        flashGlow.addColorStop(0, 'rgba(255,255,255,0.85)');
        flashGlow.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = flashGlow;
        ctx.beginPath();
        ctx.arc(bx, by, 60, 0, Math.PI * 2);
        ctx.fill();
      }
      const bW = boss.id === 'tirek' ? 122 : boss.id === 'sombra' ? 108 : 112;
      const bH = boss.id === 'tirek' ? 122 : boss.id === 'sombra' ? 108 : 112;
      const sway = Math.cos(t * 3.5) * 0.06;
      if (!drawSpriteTransformed(ctx, bossImg, bx, by, bW, bH, sway)) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.roundRect(bx - 36, by - 36, 72, 72, 12);
        ctx.fill();
      }
      ctx.restore();

      const barW = 240;
      const barH = 20;
      const barX = Math.round(CANVAS_W / 2 - barW / 2);
      const barY = 12;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(barX - 4, barY - 3, barW + 8, barH + 6, 8);
      ctx.fill();

      const fillW = Math.max(0, Math.round((boss.hp / boss.maxHp) * barW));
      const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      hpGrad.addColorStop(0, '#dc2626');
      hpGrad.addColorStop(1, '#f97316');
      ctx.fillStyle = hpGrad;
      ctx.beginPath();
      ctx.roundRect(barX, barY, fillW, barH, 5);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 5);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${zone.bossName}  •  ${boss.hp}/${boss.maxHp} HP`,
        CANVAS_W / 2,
        barY + barH / 2 + 0.5
      );
    }

    for (const ent of entitiesRef.current) {
      const ex = Math.round(ent.x);
      const ey = Math.round(ent.y);

      if (ent.kind === 'cutie_mark') {
        const pulse = 1 + 0.08 * Math.sin(t * 7 + ent.phase);
        const bobY = Math.sin(t * 5 + ent.phase) * 3;
        const size = 46 * pulse;
        const glow = ctx.createRadialGradient(ex, ey + bobY, 4, ex, ey + bobY, 28 * pulse);
        glow.addColorStop(0, 'rgba(254,240,138,0.68)');
        glow.addColorStop(1, 'rgba(254,240,138,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey + bobY, 28 * pulse, 0, Math.PI * 2);
        ctx.fill();
        if (!drawSpriteTransformed(ctx, sprites.cutieMark, ex, ey + bobY, size, size)) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(ex, ey + bobY, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ent.kind === 'heart') {
        const bobY = Math.sin(t * 6 + ent.phase) * 3.5;
        const pulse = 1 + 0.09 * Math.sin(t * 8 + ent.phase);
        ctx.save();
        ctx.translate(ex, ey + bobY);

        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 26 * pulse);
        glow.addColorStop(0, 'rgba(74, 222, 128, 0.55)');
        glow.addColorStop(0.55, 'rgba(244, 63, 94, 0.35)');
        glow.addColorStop(1, 'rgba(74, 222, 128, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-6, -1);
        ctx.quadraticCurveTo(-22, -12, -24, -2);
        ctx.quadraticCurveTo(-18, 4, -8, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(6, -1);
        ctx.quadraticCurveTo(22, -12, 24, -2);
        ctx.quadraticCurveTo(18, 4, 8, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f43f5e';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.bezierCurveTo(-14, 0, -14, -12, -6, -12);
        ctx.bezierCurveTo(-2, -12, 0, -8, 0, -6);
        ctx.bezierCurveTo(0, -8, 2, -12, 6, -12);
        ctx.bezierCurveTo(14, -12, 14, 0, 0, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#bbf7d0';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+', 10, -12 - Math.sin(t * 6) * 2);
        ctx.restore();
      } else if (ent.kind === 'cloud') {
        const rumbleX = Math.sin(t * 14 + ent.phase) * 1.5;
        if (!drawSpriteTransformed(ctx, sprites.cloud, ex + rumbleX, ey, 70, 70)) {
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.arc(ex, ey, 22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ent.kind === 'parasprite') {
        const bob = Math.sin(t * 12 + ent.phase) * 4;
        if (!drawSpriteTransformed(ctx, sprites.parasprite, ex, ey + bob, 78, 78)) {
          ctx.fillStyle = '#f472b6';
          ctx.beginPath();
          ctx.arc(ex, ey + bob, 20, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ent.kind === 'changeling') {
        if (isDarkBiome) {
          ctx.save();
          ctx.fillStyle = 'rgba(45, 212, 191, 0.22)';
          ctx.beginPath();
          ctx.arc(ex, ey, 32, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const flapW = 64 * (0.9 + 0.14 * Math.sin(t * 18 + ent.phase));
        const flapH = 64 * (0.96 + 0.05 * Math.cos(t * 18 + ent.phase));
        const tilt = Math.cos(t * 5 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.changeling, ex, ey, flapW, flapH, Math.PI + tilt)) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(ex - 16, ey - 20, 32, 40);
        }
      } else if (ent.kind === 'tornado') {
        const wobble = Math.sin(t * 16 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.tornado, ex, ey, 64, 64, wobble)) {
          ctx.fillStyle = 'rgba(226,232,240,0.85)';
          ctx.fillRect(ex - 16, ey - 16, 32, 32);
        }
      } else if (ent.kind === 'barrel') {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(t * 4);
        ctx.fillStyle = '#92400e';
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-16, -20, 32, 40, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b45309';
        ctx.fillRect(-12, -16, 24, 32);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-16, -10, 32, 3);
        ctx.fillRect(-16, 8, 32, 3);
        ctx.restore();
      } else if (ent.kind === 'bat') {
        const flap = Math.sin(t * 22 + ent.phase) * 8;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 28, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#312e81';
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(0, -2);
        ctx.quadraticCurveTo(-14, -18 - flap, -26, -4 - flap);
        ctx.quadraticCurveTo(-16, 4, -12, 11 - flap * 0.4);
        ctx.quadraticCurveTo(-6, 4, 0, 8);
        ctx.quadraticCurveTo(6, 4, 12, 11 - flap * 0.4);
        ctx.quadraticCurveTo(16, 4, 26, -4 - flap);
        ctx.quadraticCurveTo(14, -18 - flap, 0, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1e1b4b';
        ctx.beginPath();
        ctx.arc(0, 1, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(-3.5, -1, 2.5, 2.5);
        ctx.fillRect(1.5, -1, 2.5, 2.5);
        ctx.restore();
      } else if (ent.kind === 'chaos_bubble') {
        const pulse = 1 + 0.08 * Math.sin(t * 10 + ent.phase);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(t * 1.8);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#dc2626';
        for (let s = 0; s < 8; s++) {
          const ang = (s * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang - 0.22) * 13, Math.sin(ang - 0.22) * 13);
          ctx.lineTo(Math.cos(ang) * 21, Math.sin(ang) * 21);
          ctx.lineTo(Math.cos(ang + 0.22) * 13, Math.sin(ang + 0.22) * 13);
          ctx.closePath();
          ctx.fill();
        }
        const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, 15);
        g.addColorStop(0, '#f472b6');
        g.addColorStop(0.55, '#7e22ce');
        g.addColorStop(1, '#1e1b4b');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4, -4);
        ctx.lineTo(4, 4);
        ctx.moveTo(4, -4);
        ctx.lineTo(-4, 4);
        ctx.stroke();
        ctx.restore();
      } else if (ent.kind === 'magic_orb') {
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.45, '#c084fc');
        glow.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 11, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ent.kind === 'dark_crystal') {
        ctx.save();
        ctx.fillStyle = 'rgba(103, 232, 249, 0.25)';
        ctx.beginPath();
        ctx.arc(ex, ey, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ex, ey - 23);
        ctx.lineTo(ex + 13, ey + 3);
        ctx.lineTo(ex, ey + 22);
        ctx.lineTo(ex - 13, ey + 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 13);
        ctx.lineTo(ex + 6, ey + 2);
        ctx.lineTo(ex, ey + 13);
        ctx.lineTo(ex - 6, ey + 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (ent.kind === 'boss_projectile') {
        const r = ent.radius ?? 9;
        const color =
          boss.id === 'bugbear'
            ? '#f59e0b'
            : boss.id === 'tirek'
            ? '#ef4444'
            : boss.id === 'discord'
            ? '#facc15'
            : boss.id === 'nightmare'
            ? '#38bdf8'
            : boss.id === 'chrysalis'
            ? '#14b8a6'
            : '#c084fc';
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, r + 7);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.55, color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey, r + 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isDarkBiome ? '#f8fafc' : '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ent.kind === 'zap_bolt') {
        const bob = Math.sin(t * 12) * 3;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.arc(ex, ey + bob, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ex + 2, ey - 13 + bob);
        ctx.lineTo(ex - 8, ey + 1 + bob);
        ctx.lineTo(ex - 1, ey + 1 + bob);
        ctx.lineTo(ex - 4, ey + 13 + bob);
        ctx.lineTo(ex + 8, ey - 2 + bob);
        ctx.lineTo(ex + 1, ey - 2 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (ent.kind === 'player_missile') {
        ctx.fillStyle = RAINBOW[Math.floor(t * 20) % RAINBOW.length];
        ctx.beginPath();
        ctx.roundRect(ex - 6, ey - 12, 12, 24, 6);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex, ey - 4, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'party_cannon') {
        const g = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, '#f472b6');
        g.addColorStop(1, 'rgba(244,114,182,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ex, ey, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🎉', ex, ey);
      }
    }

    for (const c of confettiRef.current) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.max(0, c.life / c.maxLife);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    const px = playerXRef.current;
    const py = playerYRef.current;
    const bobY = Math.sin(t * 8) * 2;
    const isBoosting = boostTimerRef.current > 0;
    const hasIframes = invulnRef.current > 0;
    const blinking = hasIframes && !isBoosting && Math.floor(now / 90) % 2 === 0;

    if (!blinking) {
      if (hasMagnetRef.current) {
        const magR = 54 + Math.sin(t * 6) * 8;
        ctx.save();
        ctx.strokeStyle = 'rgba(192,132,252,0.42)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(px, py + bobY, magR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isBoosting) {
        const shieldR = 38 + Math.sin(t * 20) * 4;
        const aura = ctx.createRadialGradient(px, py + bobY, 8, px, py + bobY, shieldR + 10);
        aura.addColorStop(0, 'rgba(255,255,255,0.75)');
        aura.addColorStop(0.55, 'rgba(56,189,248,0.45)');
        aura.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(px, py + bobY, shieldR + 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = RAINBOW[Math.floor(t * 14) % RAINBOW.length];
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(px, py + bobY, shieldR, 0, Math.PI * 2);
        ctx.stroke();

        const barW = 48;
        const pct = Math.max(0, Math.min(1, boostTimerRef.current / BOOST_DURATION));
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        ctx.fillRect(px - barW / 2, py + 40, barW, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - barW / 2, py + 40, barW * pct, 5);
      } else if (hasIframes) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, py + bobY, 34, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (!drawSpriteTransformed(ctx, sprites.player, px, py + bobY, 68, 68, playerTiltRef.current)) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(px - 16), Math.round(py - 20), 32, 40);
      }

      // Touhou-style tiny glowing core hitbox (visible during boss fights or Shift focus)
      if (boss.active || focusingRef.current) {
        ctx.save();
        ctx.fillStyle = focusingRef.current ? '#ffffff' : 'rgba(255,255,255,0.85)';
        ctx.strokeStyle = focusingRef.current ? '#f43f5e' : '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(px, py, PLAYER_HITBOX_R - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (birdShieldRef.current) {
        for (let b = 0; b < 3; b++) {
          const ang = t * 4.5 + (b * Math.PI * 2) / 3;
          const bx = px + Math.cos(ang) * 34;
          const by = py + bobY + Math.sin(ang) * 20;
          ctx.save();
          ctx.font = 'bold 14px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🐦', bx, by);
          ctx.restore();
        }
      }
    }

    if (zone.stageNum === 6) {
      const formationOffsets = [
        { x: -58, y: 18 },
        { x: 58, y: 18 },
        { x: -96, y: 36 },
        { x: 96, y: 36 },
        { x: 0, y: 48 },
      ];
      const finaleSprites = [
        sprites.fluttershyOverhead,
        sprites.applejackOverhead,
        sprites.pinkieOverhead,
        sprites.twilightOverhead,
        sprites.rarityOverhead,
      ];
      finaleSprites.forEach((allyImg, idx) => {
        if (!allyImg) return;
        const off = formationOffsets[idx];
        const allyX = Math.max(22, Math.min(CANVAS_W - 22, px + off.x));
        const allyY = Math.max(PLAYER_MIN_Y, Math.min(CANVAS_H - 22, py + bobY + off.y + Math.sin(t * 6 + idx) * 3));
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc(allyX, allyY, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawSpriteTransformed(ctx, allyImg, allyX, allyY, 40, 40);
      });
    }

    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of floatsRef.current) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / 0.85);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(f.text, Math.round(f.x) + 1.5, Math.round(f.y) + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
      ctx.restore();
    }

    if (zoneBannerTimerRef.current > 0) {
      const alpha = Math.min(1, zoneBannerTimerRef.current);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.beginPath();
      ctx.roundRect(30, 46, CANVAS_W - 60, 36, 18);
      ctx.fill();
      ctx.strokeStyle = zone.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(patternNoteRef.current || `✦ ${zone.name.toUpperCase()} ✦`, CANVAS_W / 2, 64);
      ctx.restore();
    }

    if (stageTransitionTimerRef.current > 0) {
      const fade = Math.min(1, stageTransitionTimerRef.current * 1.4);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.beginPath();
      ctx.roundRect(24, 120, CANVAS_W - 48, 245, 20);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(nextMissionTextRef.current, CANVAS_W / 2, 160);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(nextMissionSubRef.current, CANVAS_W / 2, 188);

      if (victoryPortraitRef.current) {
        drawSpriteTransformed(ctx, victoryPortraitRef.current, CANVAS_W / 2, 248, 76, 76);
      }

      ctx.fillStyle = '#f472b6';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(nextPerkTextRef.current, CANVAS_W / 2, 308);

      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText('❤️ FULL HEARTS REFILLED ❤️', CANVAS_W / 2, 336);
      ctx.restore();
    }

    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = document.documentElement.dataset.reduceMotion === 'true';

    if (phase !== 'playing') {
      drawFrame(ctx, performance.now());
      return;
    }

    const triggerVictory = (currentZone: ZoneDef, now: number) => {
      gameAudio.sfxVictory();
      gameAudio.setMusicMood('victory');
      spawnConfetti(CANVAS_W / 2, CANVAS_H / 2, 38);

      const finalDist = Math.floor(distanceRef.current);
      const score = Math.max(10, Math.min(30, Math.floor(finalDist / 45) + cutieMarksRef.current * 2));
      setFinalStats({
        distance: finalDist,
        cutieMarks: cutieMarksRef.current,
        score,
        zoneName: currentZone.name,
        clearedAll: true,
      });
      setPhase('victory');
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete({
          gameId: 'cloudsdale_dash',
          score,
          meta: { distance: finalDist, cutieMarks: cutieMarksRef.current, clearedAll: true },
        });
      }
      drawFrame(ctx, now);
    };

    const handleStageClear = (currentZone: ZoneDef) => {
      gameAudio.sfxStageClear();
      spawnConfetti(CANVAS_W / 2, 160, 26);

      const rescued = currentZone.allyName;
      if (!rescuedAlliesRef.current.includes(rescued)) {
        rescuedAlliesRef.current.push(rescued);
      }

      if (rescued === 'Fluttershy') birdShieldRef.current = true;
      if (rescued === 'Applejack') maxLivesRef.current = Math.max(maxLivesRef.current, 4);
      if (rescued === 'Pinkie Pie') cannonReadyRef.current = true;
      if (rescued === 'Twilight Sparkle') hasBarrierRef.current = true;
      if (rescued === 'Rarity') hasMagnetRef.current = true;

      if (rescuedAlliesRef.current.includes('Fluttershy')) birdShieldRef.current = true;
      if (rescuedAlliesRef.current.includes('Pinkie Pie')) cannonReadyRef.current = true;

      const portraits: Record<string, HTMLImageElement | undefined> = {
        Fluttershy: assetsRef.current.fluttershyFront,
        Applejack: assetsRef.current.applejackFront,
        'Pinkie Pie': assetsRef.current.pinkieFront,
        'Twilight Sparkle': assetsRef.current.twilightFront,
        Rarity: assetsRef.current.rarityFront,
      };
      victoryPortraitRef.current = portraits[rescued];

      livesRef.current = maxLivesRef.current;
      addFloat(CANVAS_W / 2, playerYRef.current - 20, '❤️ FULL HEARTS! ❤️', '#ef4444');

      nextMissionTextRef.current = `STAGE ${currentZone.stageNum} CLEAR!`;
      const nextZone = ZONES[currentZone.stageNum];
      nextMissionSubRef.current = nextZone
        ? `RESCUED ${rescued.toUpperCase()}! NEXT: ${nextZone.name.toUpperCase()}`
        : `RESCUED ${rescued.toUpperCase()}!`;
      nextPerkTextRef.current = currentZone.perkLabel;

      stageTransitionTimerRef.current = 3.8;
      distanceRef.current += 100;
      addFloat(CANVAS_W / 2, 120, '+100m BONUS!', '#22c55e');

      entitiesRef.current = entitiesRef.current.filter(
        (e) => e.kind !== 'boss_projectile' && e.kind !== 'zap_bolt'
      );

      for (let m = 0; m < 4; m++) {
        const mx = SPAWN_COLUMNS[(m * 2) % SPAWN_COLUMNS.length];
        entitiesRef.current.push({
          id: nextIdRef.current++,
          x: mx,
          baseX: mx,
          y: -20 - m * 46,
          kind: 'cutie_mark',
          phase: Math.random() * Math.PI,
          shifted: false,
          telegraph: 0,
        });
      }
    };

    const spawnBullet = (x: number, y: number, vx: number, vy: number, radius = 9) => {
      entitiesRef.current.push({
        id: nextIdRef.current++,
        x,
        baseX: x,
        y,
        kind: 'boss_projectile',
        phase: Math.random() * Math.PI,
        shifted: false,
        telegraph: 0,
        vx,
        vy,
        radius,
      });
    };

    const loop = (now: number) => {
      if (lastTimeRef.current === 0) lastTimeRef.current = now;
      const dt = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      const wasBoosting = boostTimerRef.current > 0;
      if (wasBoosting) {
        boostTimerRef.current = Math.max(0, boostTimerRef.current - dt);
        if (boostTimerRef.current === 0) {
          invulnRef.current = Math.max(invulnRef.current, 1.5);
        }
      }
      const boosting = boostTimerRef.current > 0;

      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt);
      if (stageTransitionTimerRef.current > 0) {
        stageTransitionTimerRef.current = Math.max(0, stageTransitionTimerRef.current - dt);
      }

      const boss = bossRef.current;
      if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);

      // --- Free 2D Movement (Keyboard 8-way + Touch/Mouse Drag) ---
      const keys = keysRef.current;
      let moveX = 0;
      let moveY = 0;
      if (keys['arrowleft'] || keys['a']) moveX -= 1;
      if (keys['arrowright'] || keys['d']) moveX += 1;
      if (keys['arrowup'] || keys['w']) moveY -= 1;
      if (keys['arrowdown'] || keys['s']) moveY += 1;

      if (moveX !== 0 || moveY !== 0) {
        pointerTargetRef.current = null;
        const len = Math.hypot(moveX, moveY);
        const spd = focusingRef.current ? PLAYER_FOCUS_SPEED : PLAYER_SPEED;
        playerXRef.current += (moveX / len) * spd * dt;
        playerYRef.current += (moveY / len) * spd * dt;
      } else if (pointerTargetRef.current) {
        const dxp = pointerTargetRef.current.x - playerXRef.current;
        const dyp = pointerTargetRef.current.y - playerYRef.current;
        const distToTarget = Math.hypot(dxp, dyp);

        if (distToTarget > 1.5) {
          const maxSpd = focusingRef.current ? PLAYER_FOCUS_SPEED : PLAYER_SPEED;
          const step = Math.min(distToTarget, maxSpd * dt);
          playerXRef.current += (dxp / distToTarget) * step;
          playerYRef.current += (dyp / distToTarget) * step;
          moveX = Math.max(-1, Math.min(1, dxp / 24));
        }
      }

      playerXRef.current = Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, playerXRef.current));
      playerYRef.current = Math.max(PLAYER_MIN_Y, Math.min(PLAYER_MAX_Y, playerYRef.current));

      if (reduceMotion) {
        playerTiltRef.current = 0;
      } else {
        const desiredTilt = moveX * 0.28;
        playerTiltRef.current += (desiredTilt - playerTiltRef.current) * Math.min(1, dt * 14);
      }

      const currentZonePre = getZoneForDistance(distanceRef.current);
      const baseSpeed = Math.min(310, 165 + currentZonePre.stageNum * 16 + distanceRef.current * 0.012);
      speedRef.current = baseSpeed;
      const effectiveSpeed = boosting ? baseSpeed * 1.38 : baseSpeed;
      scrollYRef.current += effectiveSpeed * dt * 0.55;

      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        distanceRef.current += effectiveSpeed * dt * 0.095;
      }

      const dist = distanceRef.current;
      const currentZone = getZoneForDistance(dist);

      if (boosting) {
        gameAudio.setMusicMood('rainboom');
      } else if (boss.active) {
        if (boss.id === 'sombra') {
          gameAudio.setMusicMood('boss_sombra');
        } else if (currentZone.stageNum >= 5) {
          gameAudio.setMusicMood('boss_final');
        } else if (currentZone.stageNum >= 3) {
          gameAudio.setMusicMood('boss_chaos');
        } else {
          gameAudio.setMusicMood('boss_early');
        }
      } else {
        gameAudio.setMusicMood(currentZone.id);
      }

      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        if (dist >= currentZone.bossTriggerDist && boss.id !== currentZone.bossId) {
          bossRef.current = {
            id: currentZone.bossId,
            hp: currentZone.bossMaxHp,
            maxHp: currentZone.bossMaxHp,
            x: CANVAS_W / 2,
            targetX: CANVAS_W / 2,
            attackTimer: 1.4,
            patternStep: 0,
            spiralAngle: 0,
            active: true,
            hitFlash: 0,
          };
          patternNoteRef.current = `BOSS: ${currentZone.bossName}!`;
          zoneBannerTimerRef.current = 2.6;
        }
      }

      if (currentZone.id !== currentZoneIdRef.current) {
        currentZoneIdRef.current = currentZone.id;
        patternNoteRef.current = `STAGE ${currentZone.stageNum}: ${currentZone.name.toUpperCase()}`;
        zoneBannerTimerRef.current = 2.4;
      }
      if (zoneBannerTimerRef.current > 0) {
        zoneBannerTimerRef.current = Math.max(0, zoneBannerTimerRef.current - dt);
      }

      if (!reduceMotion) {
        const count = boosting ? 3 : 2;
        for (let i = 0; i < count; i++) {
          const color = RAINBOW[Math.floor(Math.random() * RAINBOW.length)];
          trailRef.current.push({
            x: playerXRef.current + (Math.random() - 0.5) * 18,
            y: playerYRef.current + 18 + Math.random() * 8,
            vx: (Math.random() - 0.5) * 24,
            vy: effectiveSpeed * 0.55 + Math.random() * 28,
            life: boosting ? 0.5 : 0.34,
            maxLife: boosting ? 0.5 : 0.34,
            color,
            size: boosting ? 9 : 7,
          });
        }
      }

      trailRef.current = trailRef.current
        .map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt, life: p.life - dt }))
        .filter((p) => p.life > 0);

      confettiRef.current = confettiRef.current
        .map((c) => ({
          ...c,
          x: c.x + c.vx * dt,
          y: c.y + c.vy * dt,
          vy: c.vy + 220 * dt,
          rot: c.rot + c.vr * dt,
          life: c.life - dt,
        }))
        .filter((c) => c.life > 0);

      floatsRef.current = floatsRef.current
        .map((f) => ({ ...f, y: f.y - 44 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      for (const prop of sceneryRef.current) {
        prop.y += effectiveSpeed * 0.45 * dt;
        if (prop.y > CANVAS_H + 40) {
          prop.y = -40;
          prop.x = prop.side === 0 ? 22 + Math.random() * 26 : CANVAS_W - 48 + Math.random() * 26;
        }
      }
      for (const w of windStreaksRef.current) {
        w.y += effectiveSpeed * w.speedFactor * dt;
        if (w.y > CANVAS_H + 40) {
          w.y = -40;
          w.x = Math.random() * CANVAS_W;
        }
      }

      if (invulnRef.current > 0) invulnRef.current = Math.max(0, invulnRef.current - dt);

      // Phase-Based & Escalated Bullet-Hell Boss Attacks
      if (boss.active && boss.id) {
        const moveRate =
          boss.id === 'tirek'
            ? 2.8
            : boss.id === 'discord'
            ? 8.5
            : boss.id === 'sombra' && boss.hp <= boss.maxHp / 2
            ? 6.8
            : 4.2;
        boss.x += (boss.targetX - boss.x) * Math.min(1, dt * moveRate);

        const shiftChance = boss.id === 'discord' ? 1.25 : boss.id === 'sombra' ? 0.95 : 0.6;
        if (Math.random() < dt * shiftChance) {
          boss.targetX = 56 + Math.random() * (CANVAS_W - 112);
        }

        boss.attackTimer -= dt;
        if (boss.attackTimer <= 0) {
          const step = boss.patternStep++;

          if (boss.id === 'bugbear') {
            if (step % 3 === 2) {
              boss.attackTimer = 1.55;
              [-65, 0, 65].forEach((vx) => spawnBullet(boss.x, 120, vx, 175, 10));
            } else {
              boss.attackTimer = 1.3;
              spawnBullet(boss.x, 120, 0, 195, 11);
            }
          } else if (boss.id === 'tirek') {
            if (step % 2 === 0) {
              boss.attackTimer = 1.4;
              spawnBullet(Math.max(48, boss.x - 68), 120, 0, 210, 11);
              spawnBullet(Math.min(CANVAS_W - 48, boss.x + 68), 120, 0, 210, 11);
            } else {
              boss.attackTimer = 1.45;
              [-95, -35, 35, 95].forEach((vx) => spawnBullet(boss.x, 118, vx, 190, 9));
            }
          } else if (boss.id === 'discord') {
            if (step % 3 === 0) {
              // Wider 4-orb chaos ricochet fan
              boss.attackTimer = 0.95;
              [-130, -55, 55, 130].forEach((vx) => spawnBullet(boss.x, 120, vx, 200, 9));
            } else {
              boss.attackTimer = 0.82;
              spawnBullet(boss.x, 120, Math.random() < 0.5 ? -115 : 115, 225, 10);
              spawnBullet(boss.x, 120, 0, 235, 9);
            }
          } else if (boss.id === 'nightmare') {
            if (step % 2 === 0) {
              // Tighter 12-orb Lunar Ring Burst
              boss.attackTimer = 1.15;
              const count = 12;
              for (let i = 0; i < count; i++) {
                const ang = (i / count) * Math.PI * 2 + boss.spiralAngle;
                if (Math.sin(ang) < -0.25) continue;
                spawnBullet(boss.x, 112, Math.cos(ang) * 130, Math.sin(ang) * 130 + 115, 8);
              }
              boss.spiralAngle += 0.28;
            } else {
              // 3-way aimed star darts
              boss.attackTimer = 0.72;
              const baseAng = Math.atan2(playerYRef.current - 112, playerXRef.current - boss.x);
              [-0.22, 0, 0.22].forEach((off) => {
                const a = baseAng + off;
                spawnBullet(boss.x, 112, Math.cos(a) * 235, Math.sin(a) * 235, 8);
              });
            }
          } else if (boss.id === 'chrysalis') {
            if (step % 4 === 3) {
              // Pair of diving Changelings
              boss.attackTimer = 1.05;
              [90, CANVAS_W - 90].forEach((dropX) => {
                entitiesRef.current.push({
                  id: nextIdRef.current++,
                  x: dropX + (Math.random() - 0.5) * 30,
                  baseX: dropX,
                  y: 112,
                  kind: 'changeling',
                  phase: Math.random() * Math.PI,
                  shifted: false,
                  telegraph: 0,
                });
              });
            } else {
              // Triple-helix Hive Spiral Stream
              boss.attackTimer = 0.44;
              for (let k = 0; k < 3; k++) {
                const ang = boss.spiralAngle + (k * Math.PI * 2) / 3;
                spawnBullet(boss.x, 112, Math.sin(ang) * 135, 180 + Math.cos(ang) * 40, 8);
              }
              boss.spiralAngle += 0.5;
            }
          } else {
            // King Sombra: Faster Shadow Curtains + Enraged Cross-Bursts
            const enraged = boss.hp <= boss.maxHp / 2;
            if (step % 3 === 0) {
              boss.attackTimer = enraged ? 0.85 : 1.1;
              const gapIdx = Math.floor(Math.random() * 7);
              for (let i = 0; i < 7; i++) {
                if (i === gapIdx) continue;
                spawnBullet(26 + i * 51, 115, 0, enraged ? 225 : 195, 8.5);
              }
            } else {
              boss.attackTimer = enraged ? 0.65 : 0.9;
              const petals = enraged ? 13 : 10;
              for (let i = 0; i < petals; i++) {
                const ang = (i / petals) * Math.PI * 2 + boss.spiralAngle;
                if (Math.sin(ang) < -0.15) continue;
                spawnBullet(boss.x, 112, Math.cos(ang) * 135, Math.sin(ang) * 130 + 120, 8);
              }
              boss.spiralAngle += 0.38;
            }
          }

          if (Math.random() < 0.7) {
            const dropX = 48 + Math.random() * (CANVAS_W - 96);
            entitiesRef.current.push({
              id: nextIdRef.current++,
              x: dropX,
              baseX: dropX,
              y: 108,
              kind: 'zap_bolt',
              phase: Math.random() * Math.PI,
              shifted: false,
              telegraph: 0,
            });
          }
        }
      }

      // 5-Column Normal Wave Spawning (denser waves for free 2D flight)
      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          const cols = [...SPAWN_COLUMNS].sort(() => Math.random() - 0.5);
          const stage = currentZone.stageNum;
          const count =
            stage >= 5
              ? Math.random() < 0.45 ? 4 : 3
              : stage >= 3
              ? Math.random() < 0.55 ? 3 : 2
              : Math.random() < 0.7 ? 2 : 1;

          for (let i = 0; i < count; i++) {
            const sx = cols[i] + (Math.random() - 0.5) * 22;
            const roll = Math.random();
            let kind: EntityKind = 'cutie_mark';

            if (
              i === 0 &&
              stage >= 2 &&
              livesRef.current < maxLivesRef.current &&
              Math.random() < 0.1
            ) {
              kind = 'heart';
            } else if (currentZone.id === 'cloudsdale') {
              if (roll < 0.34) kind = 'cutie_mark';
              else if (roll < 0.62) kind = 'cloud';
              else if (roll < 0.84) kind = 'parasprite';
              else kind = 'tornado';
            } else if (currentZone.id === 'sweet_apple_acres') {
              if (roll < 0.32) kind = 'cutie_mark';
              else if (roll < 0.58) kind = 'barrel';
              else if (roll < 0.8) kind = 'bat';
              else kind = 'parasprite';
            } else if (currentZone.id === 'ponyville') {
              if (roll < 0.32) kind = 'cutie_mark';
              else if (roll < 0.62) kind = 'chaos_bubble';
              else if (roll < 0.82) kind = 'parasprite';
              else kind = 'tornado';
            } else if (currentZone.id === 'everfree_forest') {
              if (roll < 0.3) kind = 'cutie_mark';
              else if (roll < 0.58) kind = 'changeling';
              else if (roll < 0.8) kind = 'bat';
              else kind = 'cloud';
            } else if (currentZone.id === 'canterlot') {
              if (roll < 0.3) kind = 'cutie_mark';
              else if (roll < 0.58) kind = 'magic_orb';
              else if (roll < 0.82) kind = 'changeling';
              else kind = 'tornado';
            } else {
              if (roll < 0.28) kind = 'cutie_mark';
              else if (roll < 0.56) kind = 'dark_crystal';
              else if (roll < 0.78) kind = 'changeling';
              else kind = 'magic_orb';
            }

            entitiesRef.current.push({
              id: nextIdRef.current++,
              x: sx,
              baseX: sx,
              y: -36 - i * 28,
              kind,
              phase: Math.random() * Math.PI * 2,
              shifted: false,
              telegraph: 0,
            });
          }
          const minGap = Math.max(0.42, 0.72 - (baseSpeed - 165) / 500);
          spawnTimerRef.current = boosting ? minGap * 0.75 : minGap;
        }
      }

      const remaining: Entity[] = [];
      let hudDirty = false;
      for (const ent of entitiesRef.current) {
        const isPlayerShot = ent.kind === 'player_missile' || ent.kind === 'party_cannon';
        const moveY = ent.vy !== undefined ? ent.vy : isPlayerShot ? -380 : effectiveSpeed;
        ent.y += moveY * dt;

        if (ent.kind === 'cutie_mark' && hasMagnetRef.current) {
          const d = Math.hypot(playerXRef.current - ent.x, playerYRef.current - ent.y);
          if (d < 175 && d > 1) {
            ent.x += ((playerXRef.current - ent.x) / d) * 260 * dt;
            ent.y += ((playerYRef.current - ent.y) / d) * 140 * dt;
          }
        }

        if (ent.vx) {
          ent.x += ent.vx * dt;
          if (ent.kind === 'boss_projectile' && boss.id === 'discord') {
            if (ent.x < 24 || ent.x > CANVAS_W - 24) ent.vx = -ent.vx;
          }
        }

        if (ent.kind === 'party_cannon') {
          if (boss.active && boss.id) {
            ent.x += (boss.x - ent.x) * Math.min(1, dt * 4.5);
            if (Math.abs(ent.x - boss.x) < 58 && Math.abs(ent.y - 92) < 54) {
              boss.hp = Math.max(0, boss.hp - 3);
              boss.hitFlash = 0.28;
              gameAudio.sfxBossHit();
              spawnConfetti(boss.x, 90, 32);
              addFloat(boss.x, 70, '-3 HP PARTY!', '#f472b6');
              shakeRef.current = 0.28;
              hudDirty = true;
              if (boss.hp <= 0) {
                boss.active = false;
                if (boss.id === 'sombra') {
                  triggerVictory(currentZone, now);
                  return;
                }
                handleStageClear(currentZone);
              }
              continue;
            }
          } else {
            const hitIdx = entitiesRef.current.findIndex(
              (other) =>
                other.id !== ent.id &&
                !['cutie_mark', 'heart', 'zap_bolt', 'player_missile', 'party_cannon'].includes(other.kind) &&
                Math.abs(other.x - ent.x) < 42 &&
                Math.abs(other.y - ent.y) < 38
            );
            if (hitIdx !== -1) {
              const target = entitiesRef.current[hitIdx];
              gameAudio.sfxBossHit();
              spawnConfetti(target.x, target.y, 24);
              addFloat(target.x, target.y, 'BOOM!', '#f472b6');
              entitiesRef.current.splice(hitIdx, 1);
              continue;
            }
          }
          if (ent.y < -30) continue;
          remaining.push(ent);
          continue;
        }

        if (ent.kind === 'player_missile') {
          if (boss.active && boss.id) {
            ent.x += (boss.x - ent.x) * Math.min(1, dt * 4);
            if (Math.abs(ent.x - boss.x) < 52 && Math.abs(ent.y - 92) < 48) {
              boss.hp = Math.max(0, boss.hp - 1);
              boss.hitFlash = 0.18;
              gameAudio.sfxBossHit();
              addFloat(boss.x, 70, '-1 HP', '#ef4444');
              shakeRef.current = 0.2;
              hudDirty = true;
              if (boss.hp <= 0) {
                boss.active = false;
                if (boss.id === 'sombra') {
                  triggerVictory(currentZone, now);
                  return;
                }
                handleStageClear(currentZone);
              }
              continue;
            }
          }
          if (ent.y < -24) continue;
          remaining.push(ent);
          continue;
        }

        if (stageTransitionTimerRef.current > 0 && ent.kind === 'boss_projectile') continue;

        if (ent.kind === 'changeling' && ent.y > 70 && ent.y < 320) {
          ent.x += Math.sign(playerXRef.current - ent.x) * 48 * dt;
        }

        if (ent.kind === 'parasprite' && ent.vx === undefined) {
          ent.x = ent.baseX + Math.sin(now * 0.006 + ent.phase) * 24;
        }

        if (ent.kind === 'tornado' && !boosting) {
          const td = Math.hypot(ent.x - playerXRef.current, ent.y - playerYRef.current);
          if (td < 130 && td > 1) {
            playerXRef.current += ((ent.x - playerXRef.current) / td) * 34 * dt;
          }
        }

        const isPickup = ent.kind === 'heart' || ent.kind === 'cutie_mark' || ent.kind === 'zap_bolt';
        const distToPlayer = Math.hypot(ent.x - playerXRef.current, ent.y - playerYRef.current);
        const hitR = isPickup
          ? PLAYER_PICKUP_R
          : ent.kind === 'boss_projectile'
          ? (ent.radius ?? 9) + PLAYER_HITBOX_R
          : 18 + PLAYER_HITBOX_R;

        if (distToPlayer < hitR) {
          if (ent.kind === 'heart') {
            const heal = hasBarrierRef.current ? 0.5 : 1;
            livesRef.current = Math.min(maxLivesRef.current, livesRef.current + heal);
            gameAudio.sfxHeart();
            addFloat(ent.x, ent.y - 16, `+${heal} ❤️`, '#4ade80');
            hudDirty = true;
            continue;
          } else if (ent.kind === 'cutie_mark') {
            cutieMarksRef.current += 1;
            boostChargeRef.current += 1;
            gameAudio.sfxCutieMark();
            addFloat(ent.x, ent.y - 16, '+1', '#fde047');
            if (boostChargeRef.current >= BOOST_THRESHOLD) {
              boostChargeRef.current = 0;
              boostTimerRef.current = BOOST_DURATION;
              invulnRef.current = BOOST_DURATION;
              gameAudio.sfxRainboom();
              patternNoteRef.current = 'SONIC RAINBOOM!';
              zoneBannerTimerRef.current = 1.6;
              shakeRef.current = 0.25;

              if (boss.active) {
                boss.hp = Math.max(0, boss.hp - 3);
                boss.hitFlash = 0.25;
                gameAudio.sfxBossHit();
                addFloat(boss.x, 76, '-3 HP RAINBOOM!', '#ec4899');
                if (boss.hp <= 0) {
                  boss.active = false;
                  if (boss.id === 'sombra') {
                    triggerVictory(currentZone, now);
                    return;
                  }
                  handleStageClear(currentZone);
                }
              }
            }
            hudDirty = true;
            continue;
          } else if (ent.kind === 'zap_bolt') {
            gameAudio.sfxZap();
            entitiesRef.current.push({
              id: nextIdRef.current++,
              x: playerXRef.current,
              baseX: playerXRef.current,
              y: playerYRef.current - 22,
              kind: 'player_missile',
              phase: 0,
              shifted: false,
              telegraph: 0,
            });
            addFloat(playerXRef.current, playerYRef.current - 24, 'ZAP!', '#67e8f9');
            continue;
          } else {
            if (boosting) {
              distanceRef.current += 10;
              addFloat(ent.x, ent.y, '+10m', '#67e8f9');
              shakeRef.current = 0.12;
              continue;
            } else if (invulnRef.current > 0) {
              remaining.push(ent);
              continue;
            } else if (birdShieldRef.current) {
              birdShieldRef.current = false;
              invulnRef.current = 1.25;
              shakeRef.current = 0.2;
              gameAudio.sfxShieldSave();
              addFloat(playerXRef.current, playerYRef.current - 24, 'SHIELD SAVED!', '#fde047');
              hudDirty = true;
              continue;
            } else {
              const dmg = hasBarrierRef.current ? 0.5 : 1;
              livesRef.current = Math.max(0, livesRef.current - dmg);
              invulnRef.current = 1.5;
              shakeRef.current = 0.3;
              gameAudio.sfxDamage();
              addFloat(
                playerXRef.current,
                playerYRef.current - 24,
                hasBarrierRef.current ? '-0.5 ❤️' : '-1 ❤️',
                '#ef4444'
              );
              hudDirty = true;
              if (livesRef.current <= 0) {
                gameAudio.stopMusic();
                const finalDist = Math.floor(distanceRef.current);
                const score = Math.max(2, Math.min(20, Math.floor(finalDist / 45) + cutieMarksRef.current * 2));
                setFinalStats({
                  distance: finalDist,
                  cutieMarks: cutieMarksRef.current,
                  score,
                  zoneName: currentZone.name,
                  clearedAll: false,
                });
                setPhase('gameover');
                if (!completedRef.current) {
                  completedRef.current = true;
                  onComplete({
                    gameId: 'cloudsdale_dash',
                    score,
                    meta: { distance: finalDist, cutieMarks: cutieMarksRef.current, zone: currentZone.name },
                  });
                }
                drawFrame(ctx, now);
                return;
              }
              continue;
            }
          }
        }

        if (ent.y < CANVAS_H + 60 && ent.x > -40 && ent.x < CANVAS_W + 40) {
          remaining.push(ent);
        }
      }
      entitiesRef.current = remaining;

      if (hudDirty || Math.floor(now / 120) !== Math.floor((now - dt * 1000) / 120)) {
        setHud({
          distance: Math.floor(distanceRef.current),
          cutieMarks: cutieMarksRef.current,
          lives: livesRef.current,
          maxLives: maxLivesRef.current,
          zoneName: currentZone.name,
          boost: boostChargeRef.current,
          boosting,
          shielded: invulnRef.current > 0,
          birdShield: birdShieldRef.current,
          cannonReady: cannonReadyRef.current,
          hasBarrier: hasBarrierRef.current,
          hasMagnet: hasMagnetRef.current,
          stageLabel: `STAGE ${currentZone.stageNum}: ${currentZone.bossName}`,
        });
      }

      drawFrame(ctx, now);
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [phase, drawFrame, onComplete, spawnConfetti]);

  const renderHearts = () => {
    const hearts = [];
    for (let i = 0; i < hud.maxLives; i++) {
      const filled = hud.lives >= i + 1;
      const half = !filled && hud.lives >= i + 0.5;
      hearts.push(
        <span
          key={i}
          style={{
            display: 'inline-block',
            marginLeft: '1px',
            borderRadius: '4px',
            padding: hud.hasBarrier ? '0 2px' : '0',
            border: hud.hasBarrier ? '1.5px solid #ffffff' : 'none',
            boxShadow: hud.hasBarrier ? '0 0 5px rgba(255,255,255,0.7)' : 'none',
            opacity: filled ? 1 : half ? 0.65 : 0.25,
          }}
        >
          {half ? '💔' : '❤️'}
        </span>
      );
    }
    return hearts;
  };

  return (
    <div style={{ maxWidth: '420px', margin: '0 auto', paddingTop: '1.25rem', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.35rem',
        }}
      >
        <span>Dist: {hud.distance}m</span>
        <span>Cutie Marks: {hud.cutieMarks}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span>{renderHearts()}</span>
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: '1rem',
              padding: '0 2px',
              lineHeight: 1,
            }}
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
          opacity: 0.9,
        }}
      >
        <span>{hud.stageLabel}</span>
        <span>
          {hud.boosting
            ? '⚡ RAINBOOM SHIELD!'
            : hud.birdShield
            ? '🐦 Bird Shield'
            : hud.shielded
            ? '🛡️ Shielded'
            : `Zone: ${hud.zoneName}`}
        </span>
      </div>

      <div
        style={{
          height: '8px',
          width: '100%',
          maxWidth: '360px',
          margin: '0 auto 0.65rem',
          background: 'rgba(255,255,255,0.14)',
          borderRadius: '999px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: hud.boosting
              ? '100%'
              : `${Math.min(100, (hud.boost / BOOST_THRESHOLD) * 100)}%`,
            background: 'linear-gradient(90deg, #ef4444, #facc15, #22c55e, #38bdf8, #a855f7)',
            transition: 'width 150ms linear',
          }}
        />
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '360px',
          margin: '0 auto 0.85rem',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '2px solid rgba(251, 191, 36, 0.5)',
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.4)',
          touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onMouseDown={(e) => {
            if (phase === 'playing') updatePointerTarget(e.clientX, e.clientY, false);
          }}
          onMouseMove={(e) => {
            if (phase === 'playing' && e.buttons === 1) updatePointerTarget(e.clientX, e.clientY, false);
          }}
          onTouchStart={(e) => {
            if (phase === 'playing' && e.touches[0]) {
              updatePointerTarget(e.touches[0].clientX, e.touches[0].clientY, true);
            }
          }}
          onTouchMove={(e) => {
            if (phase === 'playing' && e.touches[0]) {
              updatePointerTarget(e.touches[0].clientX, e.touches[0].clientY, true);
            }
          }}
          onTouchEnd={() => {
            pointerTargetRef.current = null;
          }}
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            cursor: 'crosshair',
          }}
        />

        {phase === 'ready' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.76)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.75rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#fff' }}>
              Cloudsdale Dash
            </h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              <strong>Free 2D Flight!</strong> Use <strong>WASD / Arrows</strong> (hold <strong>Shift</strong> to focus) or <strong>drag on screen</strong> to dodge bullet-hell bosses. Press <strong>Space</strong> to fire the Party Cannon!
            </p>
            <button
              type="button"
              className="mg-btn"
              style={{ maxWidth: '180px' }}
              onClick={startGame}
            >
              Start Flight
            </button>
          </div>
        )}

        {phase === 'victory' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                cutsceneStep === 0
                  ? 'linear-gradient(180deg, rgba(15,23,42,0.96), rgba(56,189,248,0.45))'
                  : 'rgba(15, 23, 42, 0.92)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.65rem',
              transition: 'background 400ms ease',
            }}
          >
            {cutsceneStep === 0 && (
              <>
                <h3 style={{ margin: 0, fontSize: '1.35rem', color: '#67e8f9' }}>
                  ✨ THE CRYSTAL HEART SHINES! ✨
                </h3>
                <p style={{ margin: 0, fontSize: '0.9rem', color: '#f8fafc' }}>
                  King Sombra shatters into shadows as light sweeps across the Crystal Empire...
                </p>
              </>
            )}

            {cutsceneStep === 1 && (
              <>
                <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#f472b6' }}>
                  🌈 MANE 6 REUNITED! 🌈
                </h3>
                <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', margin: '6px 0' }}>
                  {[rdFront, fluttershyFront, applejackFront, pinkieFront, twilightFront, rarityFront].map((imgSrc, i) => (
                    <img
                      key={i}
                      src={imgSrc}
                      alt="Mane 6"
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '6px',
                        border: '2px solid #fde047',
                        boxShadow: '0 0 10px rgba(253,224,71,0.55)',
                      }}
                    />
                  ))}
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#cbd5e1' }}>
                  &ldquo;Couldn&rsquo;t have cleared those skies without you!&rdquo;
                </p>
              </>
            )}

            {cutsceneStep >= 2 && (
              <>
                <h3 style={{ margin: 0, fontSize: '1.5rem', color: '#fde047' }}>
                  VICTORY!
                </h3>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#67e8f9', fontWeight: 'bold' }}>
                  EQUESTRIA SAVED — ALL 6 MANE PONIES UNITED!
                </p>
                <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', margin: '6px 0' }}>
                  {[rdFront, fluttershyFront, applejackFront, pinkieFront, twilightFront, rarityFront].map((imgSrc, i) => (
                    <img
                      key={i}
                      src={imgSrc}
                      alt="Mane 6"
                      style={{ width: '40px', height: '40px', borderRadius: '4px', border: '1px solid #fbbf24' }}
                    />
                  ))}
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#f8fafc' }}>
                  Reached <strong>{finalStats.zoneName}</strong> •{' '}
                  <strong>{finalStats.distance}m</strong> • Score:{' '}
                  <strong>{finalStats.score} pts</strong>
                </p>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '4px' }}>
                  <button
                    type="button"
                    className="mg-btn"
                    style={{ width: 'auto' }}
                    onClick={startGame}
                  >
                    ↻ Fly Again
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn-secondary"
                    onClick={onBack}
                  >
                    ← Arcade
                  </button>
                </div>
              </>
            )}

            {cutsceneStep < 2 && (
              <button
                type="button"
                className="mg-btn mg-btn-secondary"
                style={{ marginTop: '0.5rem', padding: '0.35rem 0.8rem', fontSize: '0.78rem' }}
                onClick={() => setCutsceneStep(2)}
              >
                Skip Cutscene →
              </button>
            )}
          </div>
        )}

        {phase === 'gameover' && (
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
            <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#fbbf24' }}>
              Flight Over!
            </h3>
            <p style={{ margin: 0, fontSize: '0.95rem', color: '#f8fafc' }}>
              Reached <strong>{finalStats.zoneName}</strong> •{' '}
              <strong>{finalStats.distance}m</strong> • Cutie Marks:{' '}
              <strong>{finalStats.cutieMarks}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="mg-btn"
                style={{ width: 'auto' }}
                onClick={startGame}
              >
                ↻ Try Again
              </button>
              <button
                type="button"
                className="mg-btn mg-btn-secondary"
                onClick={onBack}
              >
                ← Arcade
              </button>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
          WASD / Arrows • Shift = Focus • Drag to fly
        </span>
        {hud.cannonReady && (
          <button
            type="button"
            className="mg-btn"
            style={{ minWidth: '120px', width: 'auto', background: '#ec4899' }}
            disabled={phase !== 'playing'}
            onClick={firePartyCannon}
          >
            🎉 Fire! (Space)
          </button>
        )}
      </div>
    </div>
  );
};

export default CloudsdaleDashGame;