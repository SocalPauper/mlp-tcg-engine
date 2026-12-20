import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';

import rainbowDashSprite from './assets/cloudsdale/rainbow-dash.webp';
import stormCloudSprite from './assets/cloudsdale/storm-cloud.webp';
import changelingSprite from './assets/cloudsdale/changeling.webp';
import cutieMarkSprite from './assets/cloudsdale/cutie-mark.webp';
import paraspriteSprite from './assets/cloudsdale/parasprite.webp';
import tornadoSprite from './assets/cloudsdale/tornado.webp';
import bugbearSprite from './assets/cloudsdale/bugbear.webp';
import chrysalisSprite from './assets/cloudsdale/chrysalis.webp';

type EntityKind =
  | 'cloud'
  | 'changeling'
  | 'cutie_mark'
  | 'parasprite'
  | 'tornado'
  | 'boss_projectile'
  | 'zap_bolt'
  | 'player_missile';

type ZoneId =
  | 'cloudsdale'
  | 'sweet_apple_acres'
  | 'ponyville'
  | 'everfree_forest'
  | 'canterlot'
  | 'crystal_empire';

interface ZoneDef {
  id: ZoneId;
  name: string;
  minDist: number;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  edgeColor: string;
  starAlpha: number;
  accent: string;
}

interface BossState {
  id: 'bugbear' | 'chrysalis' | null;
  hp: number;
  maxHp: number;
  x: number;
  targetX: number;
  attackTimer: number;
  active: boolean;
  bugbearDefeated: boolean;
  chrysalisDefeated: boolean;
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

// Crisp 360x520 buffer so pixel sprites & Boss HP bar text are razor-sharp
const CANVAS_W = 360;
const CANVAS_H = 520;
const LANE_CENTERS = [72, 180, 288];
const PLAYER_Y = 432;
const PLAYER_R = 22;
const MAX_LIVES = 3;
const BOOST_THRESHOLD = 8;
const BOOST_DURATION = 3.5;

const RAINBOW = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];

const ZONES: ZoneDef[] = [
  {
    id: 'cloudsdale',
    name: 'Cloudsdale',
    minDist: 0,
    skyTop: '#0284c7',
    skyMid: '#38bdf8',
    skyBottom: '#1d4ed8',
    edgeColor: 'rgba(255,255,255,0.28)',
    starAlpha: 0,
    accent: '#bae6fd',
  },
  {
    id: 'sweet_apple_acres',
    name: 'Sweet Apple Acres',
    minDist: 300,
    skyTop: '#166534',
    skyMid: '#22c55e',
    skyBottom: '#4d7c0f',
    edgeColor: 'rgba(20,83,45,0.55)',
    starAlpha: 0,
    accent: '#fef08a',
  },
  {
    id: 'ponyville',
    name: 'Ponyville',
    minDist: 650,
    skyTop: '#1d4ed8',
    skyMid: '#60a5fa',
    skyBottom: '#f472b6',
    edgeColor: 'rgba(244,114,182,0.32)',
    starAlpha: 0,
    accent: '#fde68a',
  },
  {
    id: 'everfree_forest',
    name: 'Everfree Forest',
    minDist: 950,
    skyTop: '#022c22',
    skyMid: '#064e3b',
    skyBottom: '#1e1b4b',
    edgeColor: 'rgba(2,44,34,0.85)',
    starAlpha: 0.45,
    accent: '#6ee7b7',
  },
  {
    id: 'canterlot',
    name: 'Canterlot',
    minDist: 1250,
    skyTop: '#312e81',
    skyMid: '#9333ea',
    skyBottom: '#f59e0b',
    edgeColor: 'rgba(251,191,36,0.36)',
    starAlpha: 0.55,
    accent: '#fef3c7',
  },
  {
    id: 'crystal_empire',
    name: 'Crystal Empire',
    minDist: 1550,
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
  const livesRef = useRef<number>(MAX_LIVES);
  const invulnRef = useRef<number>(0);
  const currentZoneIdRef = useRef<ZoneId>('cloudsdale');
  const zoneBannerTimerRef = useRef<number>(0);
  const patternNoteRef = useRef<string>('');
  const shakeRef = useRef<number>(0);

  // Stage transition breathing-room refs
  const stageTransitionTimerRef = useRef<number>(0);
  const nextMissionTextRef = useRef<string>('');
  const nextMissionSubRef = useRef<string>('');

  const bossRef = useRef<BossState>({
    id: null,
    hp: 0,
    maxHp: 0,
    x: LANE_CENTERS[1],
    targetX: LANE_CENTERS[1],
    attackTimer: 0,
    active: false,
    bugbearDefeated: false,
    chrysalisDefeated: false,
    hitFlash: 0,
  });

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [hud, setHud] = useState({
    distance: 0,
    cutieMarks: 0,
    lives: MAX_LIVES,
    zoneName: ZONES[0].name,
    boost: 0,
    boosting: false,
    shielded: false,
    stageLabel: 'STAGE 1: THE BUGBEAR',
  });
  const [finalStats, setFinalStats] = useState({
    distance: 0,
    cutieMarks: 0,
    score: 0,
    zoneName: ZONES[0].name,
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

  const moveLane = useCallback((dir: -1 | 1) => {
    const next = Math.max(0, Math.min(2, playerLaneRef.current + dir)) as 0 | 1 | 2;
    playerLaneRef.current = next;
  }, []);

  const addFloat = (x: number, y: number, text: string, color: string) => {
    floatsRef.current.push({ x, y, text, color, life: 0.8 });
  };

  const startGame = useCallback(() => {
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
    livesRef.current = MAX_LIVES;
    invulnRef.current = 0;
    currentZoneIdRef.current = 'cloudsdale';
    zoneBannerTimerRef.current = 2.4;
    patternNoteRef.current = 'STAGE 1: DEFEAT THE BUGBEAR';
    shakeRef.current = 0;
    stageTransitionTimerRef.current = 0;
    nextMissionTextRef.current = '';
    nextMissionSubRef.current = '';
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
      bugbearDefeated: false,
      chrysalisDefeated: false,
      hitFlash: 0,
    };

    setHud({
      distance: 0,
      cutieMarks: 0,
      lives: MAX_LIVES,
      zoneName: ZONES[0].name,
      boost: 0,
      boosting: false,
      shielded: false,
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, moveLane]);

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

    // 1. Dynamic sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, zone.skyTop);
    sky.addColorStop(0.55, zone.skyMid);
    sky.addColorStop(1, zone.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Twinkling stars
    if (zone.starAlpha > 0) {
      for (const s of starsRef.current) {
        const twinkle = 0.5 + 0.5 * Math.sin(t * 2.5 + s.twinkleOffset);
        ctx.fillStyle = `rgba(255,255,255,${(zone.starAlpha * twinkle).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Unique full-width biome backdrop
    drawZoneBackdrop(ctx, zone.id, scrollYRef.current, t);

    // 4. Side banks & rounded scenery props
    ctx.fillStyle = zone.edgeColor;
    ctx.fillRect(0, 0, 14, CANVAS_H);
    ctx.fillRect(CANVAS_W - 14, 0, 14, CANVAS_H);

    for (const prop of sceneryRef.current) {
      drawSceneryProp(ctx, zone.id, prop, t);
    }

    // 5. Wind / speed streaks
    for (const w of windStreaksRef.current) {
      ctx.fillStyle = `rgba(255,255,255,${
        boostTimerRef.current > 0 ? Math.min(0.55, w.alpha * 2.2) : w.alpha
      })`;
      ctx.fillRect(Math.round(w.x), Math.round(w.y), 2, Math.round(w.len));
    }

    // 6. Dissolving rainbow glow trail particles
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

    // 7. Boss Render (real .webp sprites + crisp HP bar)
    const boss = bossRef.current;
    if (boss.active && boss.id) {
      const bx = Math.round(boss.x);
      const by = Math.round(92 + Math.sin(t * 4.5) * 5);
      const bossImg = boss.id === 'bugbear' ? sprites.bugbear : sprites.chrysalis;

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
      const bW = boss.id === 'bugbear' ? 112 : 104;
      const bH = boss.id === 'bugbear' ? 112 : 104;
      const sway = Math.cos(t * 3.5) * 0.06;
      if (!drawSpriteTransformed(ctx, bossImg, bx, by, bW, bH, sway)) {
        ctx.fillStyle = boss.id === 'bugbear' ? '#451a03' : '#0f172a';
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
        `${boss.id === 'bugbear' ? 'BUGBEAR' : 'QUEEN CHRYSALIS'}  •  ${boss.hp}/${boss.maxHp} HP`,
        CANVAS_W / 2,
        barY + barH / 2 + 0.5
      );
    }

    // 8. Foreground entities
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
      } else if (ent.kind === 'cloud') {
        const rumbleX = Math.sin(t * 14 + ent.phase) * 1.5;
        if (!drawSpriteTransformed(ctx, sprites.cloud, ex + rumbleX, ey, 74, 74)) {
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.arc(ex, ey, 24, 0, Math.PI * 2);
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
      } else if (ent.kind === 'parasprite') {
        const bob = Math.sin(t * 12 + ent.phase) * 3;
        if (!drawSpriteTransformed(ctx, sprites.parasprite, ex, ey + bob, 60, 60)) {
          for (let i = 0; i < 3; i++) {
            const ox = Math.round(Math.sin(t * 12 + ent.phase + i * 2.1) * 12);
            const oy = Math.round(Math.cos(t * 10 + ent.phase + i * 1.7) * 8);
            ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#facc15';
            ctx.beginPath();
            ctx.arc(ex + ox, ey + oy, 6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (ent.kind === 'tornado') {
        const wobble = Math.sin(t * 16 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.tornado, ex, ey, 68, 68, wobble)) {
          ctx.fillStyle = 'rgba(226,232,240,0.85)';
          ctx.fillRect(ex - 16, ey - 16, 32, 32);
        }
      } else if (ent.kind === 'boss_projectile') {
        const color = boss.id === 'bugbear' ? '#f59e0b' : '#14b8a6';
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 14);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.45, color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, ey, 14, 0, Math.PI * 2);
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
      }
    }

    // 9. Rainbow Dash + Sonic Rainboom aura shield + mini timer bar
    const px = playerXRef.current;
    const bobY = Math.sin(t * 8) * 2.5;
    const isBoosting = boostTimerRef.current > 0;
    const hasIframes = invulnRef.current > 0;
    const blinking = hasIframes && !isBoosting && Math.floor(now / 90) % 2 === 0;

    if (!blinking) {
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

        // Mini Rainboom duration bar beneath Rainbow Dash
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
    }

    // 10. Crisp floating feedback text
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of floatsRef.current) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / 0.8);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(f.text, Math.round(f.x) + 1.5, Math.round(f.y) + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
      ctx.restore();
    }

    // 11. Crisp Zone / Stage Banner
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

    // 12. Stage Clear / Next Mission breathing-room card
    if (stageTransitionTimerRef.current > 0) {
      const fade = Math.min(1, stageTransitionTimerRef.current * 1.4);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.beginPath();
      ctx.roundRect(30, 175, CANVAS_W - 60, 96, 16);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(nextMissionTextRef.current, CANVAS_W / 2, 214);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(nextMissionSubRef.current, CANVAS_W / 2, 244);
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

      const baseSpeed = Math.min(460, speedRef.current + dt * 5);
      speedRef.current = baseSpeed;
      const effectiveSpeed = boosting ? baseSpeed * 1.45 : baseSpeed;
      scrollYRef.current += effectiveSpeed * dt * 0.55;

      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        distanceRef.current += effectiveSpeed * dt * 0.085;
      }

      // Boss triggers
      const dist = distanceRef.current;
      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        if (!boss.bugbearDefeated && dist >= 600) {
          bossRef.current = {
            ...boss,
            id: 'bugbear',
            hp: 8,
            maxHp: 8,
            x: LANE_CENTERS[1],
            targetX: LANE_CENTERS[1],
            attackTimer: 1.4,
            active: true,
            hitFlash: 0,
          };
          patternNoteRef.current = 'WARNING: THE BUGBEAR!';
          zoneBannerTimerRef.current = 2.4;
        } else if (boss.bugbearDefeated && !boss.chrysalisDefeated && dist >= 1200) {
          bossRef.current = {
            ...boss,
            id: 'chrysalis',
            hp: 12,
            maxHp: 12,
            x: LANE_CENTERS[1],
            targetX: LANE_CENTERS[1],
            attackTimer: 1.3,
            active: true,
            hitFlash: 0,
          };
          patternNoteRef.current = 'WARNING: QUEEN CHRYSALIS!';
          zoneBannerTimerRef.current = 2.4;
        }
      }

      const zone = getZoneForDistance(dist);
      if (zone.id !== currentZoneIdRef.current) {
        currentZoneIdRef.current = zone.id;
        patternNoteRef.current = `ENTERING: ${zone.name.toUpperCase()}`;
        zoneBannerTimerRef.current = 2.2;
      }
      if (zoneBannerTimerRef.current > 0) {
        zoneBannerTimerRef.current = Math.max(0, zoneBannerTimerRef.current - dt);
      }

      // Dissolving rainbow ribbon particles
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

      // Boss attacks & Zap Bolt drops
      if (boss.active && boss.id) {
        boss.x += (boss.targetX - boss.x) * Math.min(1, dt * 4.5);
        if (Math.random() < dt * 0.65) {
          boss.targetX = LANE_CENTERS[Math.floor(Math.random() * 3)];
        }

        boss.attackTimer -= dt;
        if (boss.attackTimer <= 0) {
          boss.attackTimer = boss.id === 'bugbear' ? 1.5 : 1.2;
          const bossLane = (
            Math.abs(boss.targetX - LANE_CENTERS[0]) < 20
              ? 0
              : Math.abs(boss.targetX - LANE_CENTERS[1]) < 20
              ? 1
              : 2
          ) as 0 | 1 | 2;

          if (boss.id === 'bugbear') {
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
          } else {
            const lanesToFire = [0, 1, 2].filter(() => Math.random() < 0.62);
            if (lanesToFire.length === 3) lanesToFire.pop();
            for (const l of lanesToFire) {
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: l as 0 | 1 | 2,
                targetLane: l as 0 | 1 | 2,
                x: LANE_CENTERS[l],
                y: 120,
                kind: 'boss_projectile',
                phase: Math.random() * Math.PI,
                shifted: false,
                telegraph: 0,
              });
            }
          }

          if (Math.random() < 0.65) {
            const dropLane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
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

      // Normal obstacle wave spawning pauses during boss fights AND stage transitions
      if (!boss.active && stageTransitionTimerRef.current <= 0) {
        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          const lanes: (0 | 1 | 2)[] = [0, 1, 2];
          for (let i = lanes.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
          }
          const count = Math.random() < 0.48 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const roll = Math.random();
            let kind: EntityKind;
            if (roll < 0.32) kind = 'cutie_mark';
            else if (roll < 0.56) kind = 'cloud';
            else if (roll < 0.76) kind = 'changeling';
            else if (roll < 0.89) kind = 'parasprite';
            else kind = 'tornado';

            const lane = lanes[i];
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
          const minGap = Math.max(0.38, 0.84 - (baseSpeed - 215) / 520);
          spawnTimerRef.current = boosting ? minGap * 0.72 : minGap;
        }
      }

      const remaining: Entity[] = [];
      let hudDirty = false;
      for (const ent of entitiesRef.current) {
        const fallSpeed = ent.kind === 'player_missile' ? -360 : effectiveSpeed;
        ent.y += fallSpeed * dt;

        // Player missile with gentle homing + real 2D boss hitbox
        if (ent.kind === 'player_missile') {
          if (boss.active && boss.id) {
            ent.x += (boss.x - ent.x) * Math.min(1, dt * 3.5);
            const bossY = 92;
            const hitX = Math.abs(ent.x - boss.x) < 52;
            const hitY = Math.abs(ent.y - bossY) < 48;

            if (hitX && hitY) {
              boss.hp = Math.max(0, boss.hp - 1);
              boss.hitFlash = 0.18;
              addFloat(boss.x, 70, '-1 HP', '#ef4444');
              shakeRef.current = 0.2;
              hudDirty = true;

              if (boss.hp <= 0) {
                boss.active = false;
                if (boss.id === 'bugbear') {
                  boss.bugbearDefeated = true;
                  nextMissionTextRef.current = 'STAGE 1 CLEAR!';
                  nextMissionSubRef.current = 'NEXT: DEFEAT QUEEN CHRYSALIS';
                } else {
                  boss.chrysalisDefeated = true;
                  nextMissionTextRef.current = 'STAGE 2 CLEAR!';
                  nextMissionSubRef.current = 'ENTERING ENDLESS FLIGHT';
                }
                stageTransitionTimerRef.current = 3.2;
                distanceRef.current += 60;
                addFloat(CANVAS_W / 2, 120, '+60m BONUS!', '#22c55e');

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
              }
              continue;
            }
          }
          if (ent.y < -24) continue;
          remaining.push(ent);
          continue;
        }

        // Clear enemy projectiles during transition card
        if (stageTransitionTimerRef.current > 0 && ent.kind === 'boss_projectile') {
          continue;
        }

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

        const entTargetX = LANE_CENTERS[ent.targetLane];
        if (ent.kind === 'parasprite') {
          ent.x = entTargetX + Math.sin(now * 0.006 + ent.phase) * 24;
        } else {
          ent.x += (entTargetX - ent.x) * Math.min(1, dt * 4.5);
        }

        const dx = Math.abs(ent.x - playerXRef.current);
        const dy = Math.abs(ent.y - PLAYER_Y);

        if (dx < PLAYER_R + 12 && dy < PLAYER_R + 12) {
          if (ent.kind === 'cutie_mark') {
            cutieMarksRef.current += 1;
            boostChargeRef.current += 1;
            addFloat(ent.x, ent.y - 16, '+1', '#fde047');
            if (boostChargeRef.current >= BOOST_THRESHOLD) {
              boostChargeRef.current = 0;
              boostTimerRef.current = BOOST_DURATION;
              invulnRef.current = BOOST_DURATION;
              patternNoteRef.current = 'SONIC RAINBOOM!';
              zoneBannerTimerRef.current = 1.6;
              shakeRef.current = 0.25;

              if (boss.active) {
                boss.hp = Math.max(0, boss.hp - 3);
                boss.hitFlash = 0.25;
                addFloat(boss.x, 76, '-3 HP RAINBOOM!', '#ec4899');
                if (boss.hp <= 0) {
                  boss.active = false;
                  if (boss.id === 'bugbear') {
                    boss.bugbearDefeated = true;
                    nextMissionTextRef.current = 'STAGE 1 CLEAR!';
                    nextMissionSubRef.current = 'NEXT: DEFEAT QUEEN CHRYSALIS';
                  } else {
                    boss.chrysalisDefeated = true;
                    nextMissionTextRef.current = 'STAGE 2 CLEAR!';
                    nextMissionSubRef.current = 'ENTERING ENDLESS FLIGHT';
                  }
                  stageTransitionTimerRef.current = 3.2;
                  distanceRef.current += 60;
                }
              }
            }
            hudDirty = true;
            continue;
          } else if (ent.kind === 'zap_bolt') {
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
          } else if (
            ent.kind === 'cloud' ||
            ent.kind === 'changeling' ||
            ent.kind === 'parasprite' ||
            ent.kind === 'tornado' ||
            ent.kind === 'boss_projectile'
          ) {
            if (boosting) {
              distanceRef.current += 10;
              addFloat(ent.x, ent.y, '+10m', '#67e8f9');
              shakeRef.current = 0.12;
              continue;
            } else if (invulnRef.current > 0) {
              remaining.push(ent);
              continue;
            } else {
              livesRef.current -= 1;
              invulnRef.current = 1.5;
              shakeRef.current = 0.3;
              hudDirty = true;
              if (livesRef.current <= 0) {
                const finalDist = Math.floor(distanceRef.current);
                const score = Math.max(2, Math.min(20, Math.floor(finalDist / 25) + cutieMarksRef.current * 2));
                setFinalStats({ distance: finalDist, cutieMarks: cutieMarksRef.current, score, zoneName: zone.name });
                setPhase('gameover');
                if (!completedRef.current) {
                  completedRef.current = true;
                  onComplete({
                    gameId: 'cloudsdale_dash',
                    score,
                    meta: { distance: finalDist, cutieMarks: cutieMarksRef.current, zone: zone.name },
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
          zoneName: zone.name,
          boost: boostChargeRef.current,
          boosting,
          shielded: invulnRef.current > 0,
          stageLabel: dist >= 1200 ? 'STAGE 2: QUEEN CHRYSALIS' : 'STAGE 1: THE BUGBEAR',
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
        <span>{'❤️'.repeat(Math.max(0, hud.lives))}</span>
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
              background: 'rgba(15, 23, 42, 0.72)',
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
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1' }}>
              Fly through Equestria! Grab <strong>Cutie Marks</strong> for a Sonic Rainboom
              and collect <strong>Zap Bolts</strong> to defeat the <strong>Bugbear</strong> and <strong>Queen Chrysalis</strong>!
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

        {phase === 'gameover' && (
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
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
        <button
          type="button"
          className="mg-btn mg-btn-secondary"
          style={{ minWidth: '110px' }}
          disabled={phase !== 'playing'}
          onClick={() => moveLane(-1)}
        >
          ← Left
        </button>
        <button
          type="button"
          className="mg-btn mg-btn-secondary"
          style={{ minWidth: '110px' }}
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