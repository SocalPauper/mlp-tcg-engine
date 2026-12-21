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
  | 'cupcake'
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
  active: boolean;
  hitFlash: number;
}

interface Entity {
  id: number;
  lane: 0 | 1 | 2;
  x: number;
  targetLane: 0 | 1 | 2;
  y: number;
  kind: EntityKind;
  phase: number;
  shifted: boolean;
  telegraph: number;
  vx?: number;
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
const LANE_CENTERS = [72, 180, 288];
const PLAYER_Y = 432;
const PLAYER_R = 22;
const BASE_MAX_LIVES = 3;
const BOOST_THRESHOLD = 8;
const BOOST_DURATION = 3.5;

const RAINBOW = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];

const ZONES: ZoneDef[] = [
  {
    id: 'cloudsdale',
    stageNum: 1,
    name: 'Cloudsdale',
    minDist: 0,
    bossTriggerDist: 550,
    bossId: 'bugbear',
    bossName: 'THE BUGBEAR',
    bossMaxHp: 8,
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
    minDist: 650,
    bossTriggerDist: 1200,
    bossId: 'tirek',
    bossName: 'LORD TIREK',
    bossMaxHp: 11,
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
    minDist: 1300,
    bossTriggerDist: 1850,
    bossId: 'discord',
    bossName: 'DISCORD',
    bossMaxHp: 13,
    allyName: 'Pinkie Pie',
    perkLabel: 'PERK: PARTY CANNON (SPACE / FIRE)',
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
    minDist: 1950,
    bossTriggerDist: 2500,
    bossId: 'nightmare',
    bossName: 'NIGHTMARE MOON',
    bossMaxHp: 14,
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
    minDist: 2600,
    bossTriggerDist: 3150,
    bossId: 'chrysalis',
    bossName: 'QUEEN CHRYSALIS',
    bossMaxHp: 16,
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
    minDist: 3250,
    bossTriggerDist: 3800,
    bossId: 'sombra',
    bossName: 'KING SOMBRA',
    bossMaxHp: 20,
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
      len: 20 + Math.random() * 34,
      speedFactor: 1.1 + Math.random() * 0.7,
      alpha: 0.1 + Math.random() * 0.16,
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
  const floatsRef = useRef<FloatingText[]>([]);

  const playerLaneRef = useRef<0 | 1 | 2>(1);
  const playerXRef = useRef<number>(LANE_CENTERS[1]);
  const playerTiltRef = useRef<number>(0);
  const entitiesRef = useRef<Entity[]>([]);
  const speedRef = useRef<number>(215);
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
  const birdShieldRef = useRef<boolean>(false); // Fluttershy: tanks 1 hit
  const cannonReadyRef = useRef<boolean>(false); // Pinkie Pie: 1-use projectile
  const hasBarrierRef = useRef<boolean>(false); // Twilight Sparkle: half damage
  const hasMagnetRef = useRef<boolean>(false); // Rarity: cutie mark magnet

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
    x: LANE_CENTERS[1],
    targetX: LANE_CENTERS[1],
    attackTimer: 0,
    active: false,
    hitFlash: 0,
  });

  const [muted, setMuted] = useState<boolean>(() => gameAudio.isMuted());
  const toggleSound = useCallback(() => {
    gameAudio.unlock();
    setMuted(gameAudio.toggleMute());
  }, []);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover' | 'victory'>('ready');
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

  const moveLane = useCallback((dir: -1 | 1) => {
    const next = Math.max(0, Math.min(2, playerLaneRef.current + dir)) as 0 | 1 | 2;
    playerLaneRef.current = next;
  }, []);

  const addFloat = (x: number, y: number, text: string, color: string) => {
    floatsRef.current.push({ x, y, text, color, life: 0.85 });
  };

  const firePartyCannon = useCallback(() => {
    if (!cannonReadyRef.current) return;
    cannonReadyRef.current = false;
    gameAudio.sfxPartyCannon();
    entitiesRef.current.push({
      id: nextIdRef.current++,
      lane: playerLaneRef.current,
      targetLane: playerLaneRef.current,
      x: playerXRef.current,
      y: PLAYER_Y - 26,
      kind: 'party_cannon',
      phase: 0,
      shifted: false,
      telegraph: 0,
    });
    shakeRef.current = 0.22;
    addFloat(playerXRef.current, PLAYER_Y - 30, 'PARTY CANNON!', '#f472b6');
  }, []);

  const startGame = useCallback(() => {
    gameAudio.unlock();
    gameAudio.setMusicMood('cloudsdale');

    playerLaneRef.current = 1;
    playerXRef.current = LANE_CENTERS[1];
    playerTiltRef.current = 0;
    entitiesRef.current = [];
    trailRef.current = [];
    floatsRef.current = [];
    speedRef.current = 215;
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
    spawnTimerRef.current = 0.45;
    lastTimeRef.current = 0;
    completedRef.current = false;

    bossRef.current = {
      id: null,
      hp: 0,
      maxHp: 0,
      x: LANE_CENTERS[1],
      targetX: LANE_CENTERS[1],
      attackTimer: 0,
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

  useEffect(() => {
    if (phase !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        moveLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        moveLane(1);
      } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        firePartyCannon();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, moveLane, firePartyCannon]);

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, now: number) => {
    const dist = distanceRef.current;
    const zone = getZoneForDistance(dist);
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
      if (boss.hitFlash > 0) {
        const flashGlow = ctx.createRadialGradient(bx, by, 8, bx, by, 60);
        flashGlow.addColorStop(0, 'rgba(255,255,255,0.85)');
        flashGlow.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = flashGlow;
        ctx.beginPath();
        ctx.arc(bx, by, 60, 0, Math.PI * 2);
        ctx.fill();
      }
      const bW = boss.id === 'tirek' ? 122 : boss.id === 'sombra' ? 104 : 112;
      const bH = boss.id === 'tirek' ? 122 : boss.id === 'sombra' ? 104 : 112;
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

      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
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
        glow.addColorStop(0, 'rgba(254,240,138,0.62)');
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
        const bobY = Math.sin(t * 6 + ent.phase) * 3;
        ctx.save();
        ctx.fillStyle = 'rgba(244,63,94,0.35)';
        ctx.beginPath();
        ctx.arc(ex, ey + bobY, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('❤️', ex, ey + bobY);
        ctx.restore();
      } else if (ent.kind === 'cloud') {
        const rumbleX = Math.sin(t * 14 + ent.phase) * 1.5;
        if (!drawSpriteTransformed(ctx, sprites.cloud, ex + rumbleX, ey, 74, 74)) {
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.arc(ex, ey, 24, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ent.kind === 'parasprite') {
        const bob = Math.sin(t * 12 + ent.phase) * 4;
        if (!drawSpriteTransformed(ctx, sprites.parasprite, ex, ey + bob, 84, 84)) {
          ctx.fillStyle = '#f472b6';
          ctx.beginPath();
          ctx.arc(ex, ey + bob, 22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ent.kind === 'changeling') {
        if (ent.telegraph > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(45,212,191,0.4)';
          ctx.beginPath();
          ctx.arc(ex, ey, 32, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const flapW = 68 * (0.9 + 0.14 * Math.sin(t * 18 + ent.phase));
        const flapH = 68 * (0.96 + 0.05 * Math.cos(t * 18 + ent.phase));
        const tilt = Math.cos(t * 5 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.changeling, ex, ey, flapW, flapH, Math.PI + tilt)) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(ex - 16, ey - 20, 32, 40);
        }
      } else if (ent.kind === 'tornado') {
        const wobble = Math.sin(t * 16 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.tornado, ex, ey, 68, 68, wobble)) {
          ctx.fillStyle = 'rgba(226,232,240,0.85)';
          ctx.fillRect(ex - 16, ey - 16, 32, 32);
        }
      } else if (ent.kind === 'barrel') {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(t * 4);
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.roundRect(-16, -20, 32, 40, 6);
        ctx.fill();
        ctx.fillStyle = '#b45309';
        ctx.fillRect(-12, -16, 24, 32);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-16, -10, 32, 3);
        ctx.fillRect(-16, 8, 32, 3);
        ctx.restore();
      } else if (ent.kind === 'bat') {
        const flap = Math.sin(t * 22) * 12;
        ctx.fillStyle = '#312e81';
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - 22, ey - flap);
        ctx.lineTo(ex - 6, ey + 4);
        ctx.lineTo(ex, ey + 12);
        ctx.lineTo(ex + 6, ey + 4);
        ctx.lineTo(ex + 22, ey - flap);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ec4899';
        ctx.beginPath();
        ctx.arc(ex - 2, ey, 2.5, 0, Math.PI * 2);
        ctx.arc(ex + 2, ey, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'cupcake') {
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.arc(ex, ey - 4, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.roundRect(ex - 12, ey + 2, 24, 14, 3);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ex, ey - 14, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'magic_orb') {
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
        glow.addColorStop(0, '#fff');
        glow.addColorStop(0.4, '#a855f7');
        glow.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey, 22, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'dark_crystal') {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 22);
        ctx.lineTo(ex + 12, ey + 4);
        ctx.lineTo(ex, ey + 22);
        ctx.lineTo(ex - 12, ey + 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (ent.kind === 'boss_projectile') {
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
            : '#a855f7';
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 16);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.45, color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey, 16, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'zap_bolt') {
        const bob = Math.sin(t * 12) * 3;
        ctx.save();
        ctx.fillStyle = 'rgba(250,204,21,0.35)';
        ctx.beginPath();
        ctx.arc(ex, ey + bob, 18, 0, Math.PI * 2);
        ctx.fill();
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

    const px = playerXRef.current;
    const bobY = Math.sin(t * 8) * 2.5;
    const isBoosting = boostTimerRef.current > 0;
    const hasIframes = invulnRef.current > 0;
    const blinking = hasIframes && !isBoosting && Math.floor(now / 90) % 2 === 0;

    if (!blinking) {
      if (hasMagnetRef.current) {
        const magR = 56 + Math.sin(t * 6) * 8;
        ctx.save();
        ctx.strokeStyle = 'rgba(192,132,252,0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y + bobY, magR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isBoosting) {
        const shieldR = 40 + Math.sin(t * 20) * 4;
        const aura = ctx.createRadialGradient(px, PLAYER_Y + bobY, 8, px, PLAYER_Y + bobY, shieldR + 10);
        aura.addColorStop(0, 'rgba(255,255,255,0.75)');
        aura.addColorStop(0.55, 'rgba(56,189,248,0.45)');
        aura.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y + bobY, shieldR + 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = RAINBOW[Math.floor(t * 14) % RAINBOW.length];
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y + bobY, shieldR, 0, Math.PI * 2);
        ctx.stroke();

        const barW = 48;
        const pct = Math.max(0, Math.min(1, boostTimerRef.current / BOOST_DURATION));
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        ctx.fillRect(px - barW / 2, PLAYER_Y + 42, barW, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - barW / 2, PLAYER_Y + 42, barW * pct, 5);
      } else if (hasIframes) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y + bobY, 36, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (!drawSpriteTransformed(ctx, sprites.player, px, PLAYER_Y + bobY, 72, 72, playerTiltRef.current)) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(px - 16), Math.round(PLAYER_Y - 20), 32, 40);
      }

      if (birdShieldRef.current) {
        for (let b = 0; b < 3; b++) {
          const ang = t * 4.5 + (b * Math.PI * 2) / 3;
          const bx = px + Math.cos(ang) * 34;
          const by = PLAYER_Y + bobY + Math.sin(ang) * 20;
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
        { x: -64, y: 18 },
        { x: 64, y: 18 },
        { x: -112, y: 38 },
        { x: 112, y: 38 },
        { x: 0, y: 58 },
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
        const allyX = Math.max(24, Math.min(CANVAS_W - 24, px + off.x));
        const allyY = PLAYER_Y + bobY + off.y + Math.sin(t * 6 + idx) * 3;
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.arc(allyX, allyY, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawSpriteTransformed(ctx, allyImg, allyX, allyY, 44, 44);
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
      gameAudio.stopMusic();
      gameAudio.sfxVictory();

      const finalDist = Math.floor(distanceRef.current);
      const score = Math.max(10, Math.min(30, Math.floor(finalDist / 22) + cutieMarksRef.current * 2));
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
      addFloat(CANVAS_W / 2, PLAYER_Y - 20, '❤️ FULL HEARTS! ❤️', '#ef4444');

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
        const l = (m % 3) as 0 | 1 | 2;
        entitiesRef.current.push({
          id: nextIdRef.current++,
          lane: l,
          targetLane: l,
          x: LANE_CENTERS[l],
          y: -20 - m * 42,
          kind: 'cutie_mark',
          phase: Math.random() * Math.PI,
          shifted: false,
          telegraph: 0,
        });
      }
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

      const targetX = LANE_CENTERS[playerLaneRef.current];
      const dxToTarget = targetX - playerXRef.current;
      if (reduceMotion) {
        playerXRef.current = targetX;
        playerTiltRef.current = 0;
      } else {
        playerXRef.current += dxToTarget * Math.min(1, dt * 16);
        const desiredTilt = Math.max(-0.28, Math.min(0.28, dxToTarget * 0.008));
        playerTiltRef.current += (desiredTilt - playerTiltRef.current) * Math.min(1, dt * 14);
      }

      const currentZonePre = getZoneForDistance(distanceRef.current);
      const baseSpeed = Math.min(520, 215 + currentZonePre.stageNum * 26 + distanceRef.current * 0.03);
      speedRef.current = baseSpeed;
      const effectiveSpeed = boosting ? baseSpeed * 1.45 : baseSpeed;
      scrollYRef.current += effectiveSpeed * dt * 0.55;

      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        distanceRef.current += effectiveSpeed * dt * 0.085;
      }

      const dist = distanceRef.current;
      const currentZone = getZoneForDistance(dist);

// Dynamic soundtrack switching: Rainboom > Tiered Boss > Unique Stage Theme
      if (boosting) {
        gameAudio.setMusicMood('rainboom');
      } else if (boss.active) {
        if (currentZone.stageNum >= 5) {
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
            x: LANE_CENTERS[1],
            targetX: LANE_CENTERS[1],
            attackTimer: 1.25,
            active: true,
            hitFlash: 0,
          };
          patternNoteRef.current = `BOSS: ${currentZone.bossName}!`;
          zoneBannerTimerRef.current = 2.4;
        }
      }

      if (currentZone.id !== currentZoneIdRef.current) {
        currentZoneIdRef.current = currentZone.id;
        patternNoteRef.current = `STAGE ${currentZone.stageNum}: ${currentZone.name.toUpperCase()}`;
        zoneBannerTimerRef.current = 2.2;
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
            y: PLAYER_Y + 18 + Math.random() * 8,
            vx: (Math.random() - 0.5) * 26,
            vy: effectiveSpeed * 0.55 + Math.random() * 32,
            life: boosting ? 0.52 : 0.36,
            maxLife: boosting ? 0.52 : 0.36,
            color,
            size: boosting ? 9 : 7,
          });
        }
      }

      trailRef.current = trailRef.current
        .map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt, life: p.life - dt }))
        .filter((p) => p.life > 0);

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

      if (boss.active && boss.id) {
        const moveRate =
          boss.id === 'tirek'
            ? 3.0
            : boss.id === 'discord'
            ? 9.2
            : boss.id === 'sombra' && boss.hp <= boss.maxHp / 2
            ? 7.5
            : 4.8;
        boss.x += (boss.targetX - boss.x) * Math.min(1, dt * moveRate);

        const shiftChance = boss.id === 'discord' ? 1.45 : boss.id === 'sombra' ? 1.15 : 0.7;
        if (Math.random() < dt * shiftChance) {
          boss.targetX = LANE_CENTERS[Math.floor(Math.random() * 3)];
        }

        boss.attackTimer -= dt;
        if (boss.attackTimer <= 0) {
          const bossLane = (
            Math.abs(boss.targetX - LANE_CENTERS[0]) < 20
              ? 0
              : Math.abs(boss.targetX - LANE_CENTERS[1]) < 20
              ? 1
              : 2
          ) as 0 | 1 | 2;

          const blockedLanes = new Set<number>();

          if (boss.id === 'bugbear') {
            boss.attackTimer = 1.35;
            blockedLanes.add(bossLane);
            entitiesRef.current.push({
              id: nextIdRef.current++,
              lane: bossLane,
              targetLane: bossLane,
              x: boss.x,
              y: 120,
              kind: 'boss_projectile',
              phase: Math.random() * Math.PI,
              shifted: false,
              telegraph: 0,
            });
          } else if (boss.id === 'tirek') {
            boss.attackTimer = 1.4;
            const secondLane = ((bossLane + (Math.random() < 0.5 ? 1 : 2)) % 3) as 0 | 1 | 2;
            [bossLane, secondLane].forEach((l) => {
              blockedLanes.add(l);
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: l,
                targetLane: l,
                x: LANE_CENTERS[l],
                y: 120,
                kind: 'boss_projectile',
                phase: Math.random() * Math.PI,
                shifted: false,
                telegraph: 0,
              });
            });
          } else if (boss.id === 'discord') {
            boss.attackTimer = 1.15;
            blockedLanes.add(bossLane);
            entitiesRef.current.push({
              id: nextIdRef.current++,
              lane: bossLane,
              targetLane: bossLane,
              x: boss.x,
              y: 120,
              kind: 'boss_projectile',
              phase: Math.random() * Math.PI,
              shifted: false,
              telegraph: 0,
              vx: Math.random() < 0.5 ? -95 : 95,
            });
          } else if (boss.id === 'nightmare') {
            boss.attackTimer = 0.8;
            blockedLanes.add(bossLane);
            entitiesRef.current.push({
              id: nextIdRef.current++,
              lane: bossLane,
              targetLane: bossLane,
              x: boss.x,
              y: 120,
              kind: 'boss_projectile',
              phase: Math.random() * Math.PI,
              shifted: false,
              telegraph: 0,
            });
          } else if (boss.id === 'chrysalis') {
            boss.attackTimer = 1.1;
            const safeLane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
            ([0, 1, 2] as (0 | 1 | 2)[]).forEach((l) => {
              if (l === safeLane) return;
              blockedLanes.add(l);
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: l,
                targetLane: l,
                x: LANE_CENTERS[l],
                y: 120,
                kind: Math.random() < 0.28 ? 'changeling' : 'boss_projectile',
                phase: Math.random() * Math.PI,
                shifted: false,
                telegraph: 0,
              });
            });
          } else {
            const enraged = boss.hp <= boss.maxHp / 2;
            boss.attackTimer = enraged ? 0.78 : 1.05;
            const safeLane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
            ([0, 1, 2] as (0 | 1 | 2)[]).forEach((l) => {
              if (l === safeLane) return;
              blockedLanes.add(l);
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: l,
                targetLane: l,
                x: LANE_CENTERS[l],
                y: 120,
                kind: 'boss_projectile',
                phase: Math.random() * Math.PI,
                shifted: false,
                telegraph: 0,
              });
            });
          }

          if (Math.random() < 0.72) {
            const openLanes = ([0, 1, 2] as (0 | 1 | 2)[]).filter((l) => !blockedLanes.has(l));
            const useOpen = openLanes.length > 0 && Math.random() < 0.8;
            const dropLane = useOpen
              ? openLanes[Math.floor(Math.random() * openLanes.length)]
              : (Math.floor(Math.random() * 3) as 0 | 1 | 2);

            const tooClose = entitiesRef.current.some(
              (e) =>
                e.kind === 'boss_projectile' &&
                Math.abs(e.x - LANE_CENTERS[dropLane]) < 30 &&
                Math.abs(e.y - 108) < 60
            );

            if (!tooClose) {
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: dropLane,
                targetLane: dropLane,
                x: LANE_CENTERS[dropLane],
                y: 108,
                kind: 'zap_bolt',
                phase: Math.random() * Math.PI,
                shifted: false,
                telegraph: 0,
              });
            }
          }
        }
      }

      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          const lanes: (0 | 1 | 2)[] = [0, 1, 2];
          for (let i = lanes.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
          }
          const count = Math.random() < (currentZone.stageNum >= 3 ? 0.56 : 0.45) ? 2 : 1;

          for (let i = 0; i < count; i++) {
            const lane = lanes[i];
            const roll = Math.random();
            let kind: EntityKind = 'cutie_mark';

            if (
              i === 0 &&
              currentZone.stageNum >= 2 &&
              livesRef.current < maxLivesRef.current &&
              Math.random() < 0.065
            ) {
              kind = 'heart';
            } else if (currentZone.id === 'cloudsdale') {
              if (roll < 0.32) kind = 'cutie_mark';
              else if (roll < 0.6) kind = 'cloud';
              else if (roll < 0.82) kind = 'parasprite';
              else kind = 'tornado';
            } else if (currentZone.id === 'sweet_apple_acres') {
              if (roll < 0.32) kind = 'cutie_mark';
              else if (roll < 0.58) kind = 'barrel';
              else if (roll < 0.78) kind = 'bat';
              else if (roll < 0.9) kind = 'parasprite';
              else kind = 'cloud';
            } else if (currentZone.id === 'ponyville') {
              if (roll < 0.32) kind = 'cutie_mark';
              else if (roll < 0.6) kind = 'cupcake';
              else if (roll < 0.8) kind = 'parasprite';
              else kind = 'tornado';
            } else if (currentZone.id === 'everfree_forest') {
              if (roll < 0.3) kind = 'cutie_mark';
              else if (roll < 0.58) kind = 'changeling';
              else if (roll < 0.78) kind = 'bat';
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
              lane,
              targetLane: lane,
              x: LANE_CENTERS[lane],
              y: -36 - i * 32,
              kind,
              phase: Math.random() * Math.PI * 2,
              shifted: false,
              telegraph: 0,
            });
          }
          const minGap = Math.max(0.35, 0.82 - (baseSpeed - 215) / 520);
          spawnTimerRef.current = boosting ? minGap * 0.72 : minGap;
        }
      }

      const remaining: Entity[] = [];
      let hudDirty = false;
      for (const ent of entitiesRef.current) {
        const isPlayerShot = ent.kind === 'player_missile' || ent.kind === 'party_cannon';
        const fallSpeed = isPlayerShot ? -380 : effectiveSpeed;
        ent.y += fallSpeed * dt;

        if (ent.kind === 'cutie_mark' && hasMagnetRef.current && ent.y > 140 && ent.y < PLAYER_Y + 20) {
          const distToPlayer = Math.abs(ent.x - playerXRef.current);
          if (distToPlayer < 170) {
            ent.x += Math.sign(playerXRef.current - ent.x) * 260 * dt;
          }
        }

        if (ent.vx) {
          ent.x += ent.vx * dt;
          if (ent.x < 36 || ent.x > CANVAS_W - 36) ent.vx = -ent.vx;
        }

        if (ent.kind === 'party_cannon') {
          if (boss.active && boss.id) {
            ent.x += (boss.x - ent.x) * Math.min(1, dt * 4);
            if (Math.abs(ent.x - boss.x) < 58 && Math.abs(ent.y - 92) < 54) {
              boss.hp = Math.max(0, boss.hp - 3);
              boss.hitFlash = 0.28;
              gameAudio.sfxBossHit();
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
            ent.x += (boss.x - ent.x) * Math.min(1, dt * 3.5);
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

        if (ent.kind === 'changeling' && !ent.shifted && ent.y > 90 && ent.y < 220) {
          ent.shifted = true;
          ent.telegraph = 0.35;
          const desiredDir = playerLaneRef.current > ent.lane ? 1 : -1;
          ent.targetLane = Math.max(0, Math.min(2, ent.lane + desiredDir)) as 0 | 1 | 2;
        }
        if (ent.telegraph > 0) ent.telegraph = Math.max(0, ent.telegraph - dt);

        if (ent.kind === 'tornado' && !boosting && ent.y > PLAYER_Y - 140 && ent.y < PLAYER_Y + 20) {
          const pullDir = Math.sign(ent.x - playerXRef.current);
          if (Math.abs(ent.x - playerXRef.current) < 120) {
            playerXRef.current += pullDir * 44 * dt;
          }
        }

        if (!ent.vx && !(ent.kind === 'cutie_mark' && hasMagnetRef.current)) {
          const entTargetX = LANE_CENTERS[ent.targetLane];
          if (ent.kind === 'parasprite') {
            ent.x = entTargetX + Math.sin(now * 0.006 + ent.phase) * 24;
          } else {
            ent.x += (entTargetX - ent.x) * Math.min(1, dt * 4.5);
          }
        }

        const dx = Math.abs(ent.x - playerXRef.current);
        const dy = Math.abs(ent.y - PLAYER_Y);

        if (dx < PLAYER_R + 12 && dy < PLAYER_R + 12) {
          if (ent.kind === 'heart') {
            const heal = hasBarrierRef.current ? 0.5 : 1;
            livesRef.current = Math.min(maxLivesRef.current, livesRef.current + heal);
            gameAudio.sfxHeart();
            addFloat(ent.x, ent.y - 16, `+${heal} ❤️`, '#fb7185');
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
              lane: playerLaneRef.current,
              targetLane: playerLaneRef.current,
              x: playerXRef.current,
              y: PLAYER_Y - 22,
              kind: 'player_missile',
              phase: 0,
              shifted: false,
              telegraph: 0,
            });
            addFloat(playerXRef.current, PLAYER_Y - 24, 'ZAP!', '#67e8f9');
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
              addFloat(playerXRef.current, PLAYER_Y - 24, 'SHIELD SAVED!', '#fde047');
              hudDirty = true;
              continue;
            } else {
              const dmg = hasBarrierRef.current ? 0.5 : 1;
              livesRef.current = Math.max(0, livesRef.current - dmg);
              invulnRef.current = 1.5;
              shakeRef.current = 0.3;
              gameAudio.sfxDamage();
              addFloat(playerXRef.current, PLAYER_Y - 24, hasBarrierRef.current ? '-0.5 ❤️' : '-1 ❤️', '#ef4444');
              hudDirty = true;
              if (livesRef.current <= 0) {
                gameAudio.stopMusic();
                const finalDist = Math.floor(distanceRef.current);
                const score = Math.max(2, Math.min(20, Math.floor(finalDist / 25) + cutieMarksRef.current * 2));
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

        if (ent.y < CANVAS_H + 50) {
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
  }, [phase, drawFrame, onComplete]);

  const handleCanvasTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing') return;
    const rect = e.currentTarget.getBoundingClientRect();
    moveLane(e.clientX - rect.left < rect.width / 2 ? -1 : 1);
  };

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
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onClick={handleCanvasTap}
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            cursor: 'pointer',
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
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#cbd5e1' }}>
              6-Stage Arcade Campaign! Rescue the Mane 6 to unlock shields, extra hearts, the Party Cannon, half-damage barrier, and Cutie Mark magnet!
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
              background: 'rgba(15, 23, 42, 0.88)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.25rem',
              gap: '0.65rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.5rem', color: '#fde047' }}>
              VICTORY!
            </h3>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#67e8f9', fontWeight: 'bold' }}>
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

      <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="mg-btn mg-btn-secondary"
          style={{ minWidth: '96px' }}
          disabled={phase !== 'playing'}
          onClick={() => moveLane(-1)}
        >
          ← Left
        </button>
        {hud.cannonReady && (
          <button
            type="button"
            className="mg-btn"
            style={{ minWidth: '96px', background: '#ec4899' }}
            disabled={phase !== 'playing'}
            onClick={firePartyCannon}
          >
            🎉 Fire!
          </button>
        )}
        <button
          type="button"
          className="mg-btn mg-btn-secondary"
          style={{ minWidth: '96px' }}
          disabled={phase !== 'playing'}
          onClick={() => moveLane(1)}
        >
          Right →
        </button>
      </div>
    </div>
  );
};

export default CloudsdaleDashGame;