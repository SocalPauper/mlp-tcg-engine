import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';

import rainbowDashSprite from './assets/cloudsdale/rainbow-dash.webp';
import stormCloudSprite from './assets/cloudsdale/storm-cloud.webp';
import changelingSprite from './assets/cloudsdale/changeling.webp';
import cutieMarkSprite from './assets/cloudsdale/cutie-mark.webp';

type EntityKind = 'cloud' | 'changeling' | 'cutie_mark';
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

// Low-res retro buffer upscaled cleanly with image-rendering: pixelated
const CANVAS_W = 180;
const CANVAS_H = 260;
const LANE_CENTERS = [36, 90, 144];
const PLAYER_Y = 216;
const PLAYER_R = 11;
const MAX_LIVES = 3;
const BOOST_THRESHOLD = 8;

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
    minDist: 250,
    skyTop: '#166534',
    skyMid: '#22c55e',
    skyBottom: '#65a30d',
    edgeColor: 'rgba(21,128,61,0.55)',
    starAlpha: 0,
    accent: '#fef08a',
  },
  {
    id: 'ponyville',
    name: 'Ponyville',
    minDist: 500,
    skyTop: '#2563eb',
    skyMid: '#60a5fa',
    skyBottom: '#f472b6',
    edgeColor: 'rgba(244,114,182,0.35)',
    starAlpha: 0,
    accent: '#fde68a',
  },
  {
    id: 'everfree_forest',
    name: 'Everfree Forest',
    minDist: 750,
    skyTop: '#064e3b',
    skyMid: '#1e1b4b',
    skyBottom: '#312e81',
    edgeColor: 'rgba(6,78,59,0.75)',
    starAlpha: 0.45,
    accent: '#6ee7b7',
  },
  {
    id: 'canterlot',
    name: 'Canterlot',
    minDist: 1000,
    skyTop: '#312e81',
    skyMid: '#a21caf',
    skyBottom: '#f59e0b',
    edgeColor: 'rgba(251,191,36,0.32)',
    starAlpha: 0.55,
    accent: '#fef3c7',
  },
  {
    id: 'crystal_empire',
    name: 'Crystal Empire',
    minDist: 1250,
    skyTop: '#020617',
    skyMid: '#0e7490',
    skyBottom: '#38bdf8',
    edgeColor: 'rgba(103,232,249,0.38)',
    starAlpha: 0.95,
    accent: '#67e8f9',
  },
];

const ASSET_PATHS = {
  player: rainbowDashSprite,
  cloud: stormCloudSprite,
  changeling: changelingSprite,
  cutieMark: cutieMarkSprite,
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
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  ctx.restore();
  return true;
}

function makeSceneryProps(): SceneryProp[] {
  const props: SceneryProp[] = [];
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? 0 : 1;
    props.push({
      x: side === 0 ? 4 + Math.random() * 24 : CANVAS_W - 28 + Math.random() * 24,
      y: Math.random() * CANVAS_H,
      size: 10 + Math.random() * 9,
      variant: i % 3,
    });
  }
  return props;
}

function makeWindStreaks(): WindStreak[] {
  const streaks: WindStreak[] = [];
  for (let i = 0; i < 14; i++) {
    streaks.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      len: 10 + Math.random() * 16,
      speedFactor: 1.1 + Math.random() * 0.7,
      alpha: 0.12 + Math.random() * 0.18,
    });
  }
  return streaks;
}

function makeStars(): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < 32; i++) {
    stars.push({
      x: Math.floor(Math.random() * CANVAS_W),
      y: Math.floor(Math.random() * CANVAS_H),
      r: Math.random() < 0.75 ? 1 : 2,
      twinkleOffset: Math.random() * Math.PI * 2,
    });
  }
  return stars;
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
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-s / 2, -s / 3, s, (s * 2) / 3);
    if (prop.variant === 0) {
      ctx.fillStyle = 'rgba(253,224,71,0.4)';
      ctx.fillRect(-s / 3, -s / 6, (s * 2) / 3, 2);
    }
  } else if (zoneId === 'sweet_apple_acres') {
    if (prop.variant === 2) {
      ctx.fillStyle = 'rgba(185,28,28,0.5)';
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.fillStyle = 'rgba(254,240,138,0.35)';
      ctx.fillRect(-s / 2, -1, s, 2);
    } else {
      ctx.fillStyle = 'rgba(21,128,61,0.58)';
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.fillStyle = 'rgba(239,68,68,0.75)';
      ctx.fillRect(-3, -2, 2, 2);
      ctx.fillRect(2, 2, 2, 2);
    }
  } else if (zoneId === 'ponyville') {
    const colors = ['rgba(244,114,182,0.42)', 'rgba(251,191,36,0.38)', 'rgba(167,139,250,0.42)'];
    ctx.fillStyle = colors[prop.variant];
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-s / 2, -s / 2, s, 2);
  } else if (zoneId === 'everfree_forest') {
    ctx.fillStyle = 'rgba(6,78,59,0.72)';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    if (prop.variant === 0 && Math.sin(t * 5 + prop.x) > 0.2) {
      ctx.fillStyle = '#6ee7b7';
      ctx.fillRect(-1, -1, 2, 2);
    }
  } else if (zoneId === 'canterlot') {
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = 'rgba(251,191,36,0.58)';
    ctx.fillRect(-s / 4, -s / 4, s / 2, s / 2);
  } else {
    const shimmer = 0.38 + 0.22 * Math.sin(t * 5 + prop.x * 0.1);
    ctx.fillStyle = `rgba(103,232,249,${shimmer.toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(0, -s / 2);
    ctx.lineTo(s / 2, 0);
    ctx.lineTo(0, s / 2);
    ctx.lineTo(-s / 2, 0);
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
  const speedRef = useRef<number>(112);
  const distanceRef = useRef<number>(0);
  const cutieMarksRef = useRef<number>(0);
  const boostChargeRef = useRef<number>(0);
  const boostTimerRef = useRef<number>(0);
  const livesRef = useRef<number>(MAX_LIVES);
  const invulnRef = useRef<number>(0);
  const currentZoneIdRef = useRef<ZoneId>('cloudsdale');
  const zoneBannerTimerRef = useRef<number>(0);
  const patternNoteRef = useRef<string>('');
  const patternTierRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [hud, setHud] = useState({
    distance: 0,
    cutieMarks: 0,
    lives: MAX_LIVES,
    zoneName: ZONES[0].name,
    boost: 0,
    boosting: false,
    patternLabel: 'Standard',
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
    floatsRef.current.push({ x, y, text, color, life: 0.75 });
  };

  const startGame = useCallback(() => {
    playerLaneRef.current = 1;
    playerXRef.current = LANE_CENTERS[1];
    playerTiltRef.current = 0;
    entitiesRef.current = [];
    trailRef.current = [];
    floatsRef.current = [];
    speedRef.current = 112;
    distanceRef.current = 0;
    cutieMarksRef.current = 0;
    boostChargeRef.current = 0;
    boostTimerRef.current = 0;
    livesRef.current = MAX_LIVES;
    invulnRef.current = 0;
    currentZoneIdRef.current = 'cloudsdale';
    zoneBannerTimerRef.current = 1.9;
    patternNoteRef.current = '';
    patternTierRef.current = 0;
    shakeRef.current = 0;
    spawnTimerRef.current = 0.45;
    lastTimeRef.current = 0;
    completedRef.current = false;
    setHud({
      distance: 0,
      cutieMarks: 0,
      lives: MAX_LIVES,
      zoneName: ZONES[0].name,
      boost: 0,
      boosting: false,
      patternLabel: 'Standard',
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
    ctx.imageSmoothingEnabled = false;
    const dist = distanceRef.current;
    const zone = getZoneForDistance(dist);
    const t = now * 0.001;

    ctx.save();
    if (shakeRef.current > 0) {
      const sx = (Math.random() - 0.5) * 4;
      const sy = (Math.random() - 0.5) * 4;
      ctx.translate(sx, sy);
    }

    // 1. Dynamic sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, zone.skyTop);
    sky.addColorStop(0.55, zone.skyMid);
    sky.addColorStop(1, zone.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Twinkling pixel stars
    if (zone.starAlpha > 0) {
      for (const s of starsRef.current) {
        const twinkle = 0.5 + 0.5 * Math.sin(t * 2.5 + s.twinkleOffset);
        ctx.fillStyle = `rgba(255,255,255,${(zone.starAlpha * twinkle).toFixed(2)})`;
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
    }

    // 3. Spy Hunter / Temple Run style side banks framing the open flight corridor
    ctx.fillStyle = zone.edgeColor;
    ctx.fillRect(0, 0, 12, CANVAS_H);
    ctx.fillRect(CANVAS_W - 12, 0, 12, CANVAS_H);

    // 4. Zone-specific scrolling landscape props along the sides
    for (const prop of sceneryRef.current) {
      drawSceneryProp(ctx, zone.id, prop, t);
    }

    // 5. Wind / speed streaks (no dashed lane dividers)
    for (const w of windStreaksRef.current) {
      ctx.fillStyle = `rgba(255,255,255,${boostTimerRef.current > 0 ? Math.min(0.5, w.alpha * 2) : w.alpha})`;
      ctx.fillRect(Math.round(w.x), Math.round(w.y), 1, Math.round(w.len));
    }

    // 6. Dissolving rainbow glow trail particles
    for (const p of trailRef.current) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * (boostTimerRef.current > 0 ? 0.95 : 0.72);
      ctx.fillStyle = p.color;
      const sz = Math.max(1, Math.round(p.size * (0.5 + 0.5 * alpha)));
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
      ctx.restore();
    }

    const sprites = assetsRef.current;

    // 7. Foreground entities
    for (const ent of entitiesRef.current) {
      if (ent.kind === 'cutie_mark') {
        const pulse = 1 + 0.1 * Math.sin(t * 7 + ent.phase);
        const bobY = Math.sin(t * 5 + ent.phase) * 1.5;
        const size = 22 * pulse;

        const glow = ctx.createRadialGradient(ent.x, ent.y + bobY, 2, ent.x, ent.y + bobY, 14 * pulse);
        glow.addColorStop(0, 'rgba(254,240,138,0.55)');
        glow.addColorStop(1, 'rgba(254,240,138,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ent.x, ent.y + bobY, 14 * pulse, 0, Math.PI * 2);
        ctx.fill();

        if (!drawSpriteTransformed(ctx, sprites.cutieMark, ent.x, ent.y + bobY, size, size)) {
          ctx.fillStyle = '#fde047';
          ctx.fillRect(Math.round(ent.x - 6), Math.round(ent.y - 6), 12, 12);
        }
      } else if (ent.kind === 'cloud') {
        const rumbleX = Math.sin(t * 14 + ent.phase) * 0.8;
        if (!drawSpriteTransformed(ctx, sprites.cloud, ent.x + rumbleX, ent.y, 34, 34)) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(Math.round(ent.x - 10), Math.round(ent.y - 6), 20, 12);
        }
      } else {
        // Telegraph flash right before a Changeling shifts lanes
        if (ent.telegraph > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(45,212,191,0.45)';
          ctx.beginPath();
          ctx.arc(ent.x, ent.y, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const flapW = 30 * (0.9 + 0.14 * Math.sin(t * 18 + ent.phase));
        const flapH = 30 * (0.96 + 0.05 * Math.cos(t * 18 + ent.phase));
        const tilt = Math.cos(t * 5 + ent.phase) * 0.08;
        if (!drawSpriteTransformed(ctx, sprites.changeling, ent.x, ent.y, flapW, flapH, Math.PI + tilt)) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(Math.round(ent.x - 8), Math.round(ent.y - 10), 16, 20);
        }
      }
    }

    // 8. Rainbow Dash
    const px = playerXRef.current;
    const bobY = Math.sin(t * 8) * 1.2;
    const blinking = invulnRef.current > 0 && Math.floor(now / 90) % 2 === 0;
    if (!blinking) {
      if (boostTimerRef.current > 0) {
        const aura = ctx.createRadialGradient(px, PLAYER_Y + bobY, 3, px, PLAYER_Y + bobY, 24);
        aura.addColorStop(0, 'rgba(255,255,255,0.8)');
        aura.addColorStop(0.5, 'rgba(56,189,248,0.45)');
        aura.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y + bobY, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!drawSpriteTransformed(ctx, sprites.player, px, PLAYER_Y + bobY, 34, 34, playerTiltRef.current)) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(px - 8), Math.round(PLAYER_Y - 10), 16, 20);
      }
    }

    // 9. Floating feedback text (Near miss / Rainboom / +1)
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    for (const f of floatsRef.current) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / 0.75);
      ctx.fillStyle = '#000';
      ctx.fillText(f.text, Math.round(f.x) + 1, Math.round(f.y) + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
      ctx.restore();
    }

    // 10. Zone / pattern banner
    if (zoneBannerTimerRef.current > 0) {
      const alpha = Math.min(1, zoneBannerTimerRef.current);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15,23,42,0.8)';
      ctx.fillRect(26, 8, CANVAS_W - 52, 20);
      ctx.strokeStyle = zone.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(26, 8, CANVAS_W - 52, 20);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        patternNoteRef.current || `* ${zone.name.toUpperCase()} *`,
        CANVAS_W / 2,
        18
      );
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

      const boosting = boostTimerRef.current > 0;
      if (boosting) boostTimerRef.current = Math.max(0, boostTimerRef.current - dt);
      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt);

      const targetX = LANE_CENTERS[playerLaneRef.current];
      const dxToTarget = targetX - playerXRef.current;
      if (reduceMotion) {
        playerXRef.current = targetX;
        playerTiltRef.current = 0;
      } else {
        playerXRef.current += dxToTarget * Math.min(1, dt * 16);
        const desiredTilt = Math.max(-0.28, Math.min(0.28, dxToTarget * 0.015));
        playerTiltRef.current += (desiredTilt - playerTiltRef.current) * Math.min(1, dt * 14);
      }

      const baseSpeed = Math.min(250, speedRef.current + dt * 3);
      speedRef.current = baseSpeed;
      const effectiveSpeed = boosting ? baseSpeed * 1.45 : baseSpeed;
      distanceRef.current += effectiveSpeed * dt * 0.16;

      // Zone progression trigger
      const zone = getZoneForDistance(distanceRef.current);
      if (zone.id !== currentZoneIdRef.current) {
        currentZoneIdRef.current = zone.id;
        patternNoteRef.current = '';
        zoneBannerTimerRef.current = 2.2;
      }
      if (zoneBannerTimerRef.current > 0) {
        zoneBannerTimerRef.current = Math.max(0, zoneBannerTimerRef.current - dt);
      }

      // Emit dissolving rainbow ribbon particles behind Rainbow Dash
      if (!reduceMotion) {
        const count = boosting ? 3 : 2;
        for (let i = 0; i < count; i++) {
          const color = RAINBOW[Math.floor(Math.random() * RAINBOW.length)];
          trailRef.current.push({
            x: playerXRef.current + (Math.random() - 0.5) * 10,
            y: PLAYER_Y + 8 + Math.random() * 4,
            vx: (Math.random() - 0.5) * 14,
            vy: effectiveSpeed * 0.55 + Math.random() * 20,
            life: boosting ? 0.5 : 0.36,
            maxLife: boosting ? 0.5 : 0.36,
            color,
            size: boosting ? 5 : 4,
          });
        }
      }

      // Update trail particles
      trailRef.current = trailRef.current
        .map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt, life: p.life - dt }))
        .filter((p) => p.life > 0);

      // Update floating texts
      floatsRef.current = floatsRef.current
        .map((f) => ({ ...f, y: f.y - 26 * dt, life: f.life - dt }))
        .filter((f) => f.life > 0);

      // Scroll scenery & wind
      for (const prop of sceneryRef.current) {
        prop.y += effectiveSpeed * 0.45 * dt;
        if (prop.y > CANVAS_H + 20) {
          prop.y = -20;
          const side = Math.random() < 0.5 ? 0 : 1;
          prop.x = side === 0 ? 4 + Math.random() * 24 : CANVAS_W - 28 + Math.random() * 24;
        }
      }
      for (const w of windStreaksRef.current) {
        w.y += effectiveSpeed * w.speedFactor * dt;
        if (w.y > CANVAS_H + 20) {
          w.y = -20;
          w.x = Math.random() * CANVAS_W;
        }
      }

      if (invulnRef.current > 0) invulnRef.current = Math.max(0, invulnRef.current - dt);

      // Spawn waves (always leave 1 lane open)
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
          const kind: EntityKind =
            roll < 0.32 ? 'cutie_mark' : roll < 0.66 ? 'cloud' : 'changeling';
          const lane = lanes[i];
          entitiesRef.current.push({
            id: nextIdRef.current++,
            lane,
            targetLane: lane,
            x: LANE_CENTERS[lane],
            y: -18 - i * 16,
            kind,
            phase: Math.random() * Math.PI * 2,
            shifted: false,
            telegraph: 0,
          });
        }
        const minGap = Math.max(0.36, 0.8 - (baseSpeed - 112) / 280);
        spawnTimerRef.current = boosting ? minGap * 0.72 : minGap;
      }

      // Enemy pattern tier based on Cutie Marks collected
      const marks = cutieMarksRef.current;
      const tier = marks >= 25 ? 2 : marks >= 10 ? 1 : 0;
      if (tier > patternTierRef.current) {
        patternTierRef.current = tier;
        patternNoteRef.current = tier === 1 ? 'CHANGELINGS WEAVING!' : 'SWOOP FORMATION!';
        zoneBannerTimerRef.current = 2.0;
      }

      const remaining: Entity[] = [];
      let hudDirty = false;
      for (const ent of entitiesRef.current) {
        ent.y += effectiveSpeed * dt;

        // Predictable lane-shift trigger for Changelings at higher Cutie Mark counts
        if (ent.kind === 'changeling' && tier >= 1 && !ent.shifted && ent.y > 50 && ent.y < 115) {
          ent.shifted = true;
          ent.telegraph = 0.35;
          const desiredDir = playerLaneRef.current > ent.lane ? 1 : playerLaneRef.current < ent.lane ? -1 : (Math.random() < 0.5 ? -1 : 1);
          ent.targetLane = Math.max(0, Math.min(2, ent.lane + desiredDir)) as 0 | 1 | 2;
        }
        if (ent.telegraph > 0) ent.telegraph = Math.max(0, ent.telegraph - dt);
        const entTargetX = LANE_CENTERS[ent.targetLane];
        ent.x += (entTargetX - ent.x) * Math.min(1, dt * (tier === 2 ? 7 : 4.5));

        const dx = Math.abs(ent.x - playerXRef.current);
        const dy = Math.abs(ent.y - PLAYER_Y);

        if (dx < PLAYER_R + 6 && dy < PLAYER_R + 6) {
          if (ent.kind === 'cutie_mark') {
            cutieMarksRef.current += 1;
            boostChargeRef.current += 1;
            addFloat(ent.x, ent.y - 8, '+1', '#fde047');
            if (boostChargeRef.current >= BOOST_THRESHOLD) {
              boostChargeRef.current = 0;
              boostTimerRef.current = 3.2;
              patternNoteRef.current = 'SONIC RAINBOOM!';
              zoneBannerTimerRef.current = 1.6;
              shakeRef.current = 0.25;
            }
            hudDirty = true;
            continue;
          } else if (boosting) {
            distanceRef.current += 10;
            addFloat(ent.x, ent.y, '+10m', '#67e8f9');
            shakeRef.current = 0.12;
            continue;
          } else if (invulnRef.current <= 0) {
            livesRef.current -= 1;
            invulnRef.current = 1.1;
            shakeRef.current = 0.3;
            hudDirty = true;
            if (livesRef.current <= 0) {
              const dist = Math.floor(distanceRef.current);
              const cutieMarks = cutieMarksRef.current;
              const score = Math.max(2, Math.min(20, Math.floor(dist / 25) + cutieMarks * 2));
              setFinalStats({ distance: dist, cutieMarks, score, zoneName: zone.name });
              setPhase('gameover');
              if (!completedRef.current) {
                completedRef.current = true;
                onComplete({
                  gameId: 'cloudsdale_dash',
                  score,
                  meta: { distance: dist, cutieMarks, zone: zone.name },
                });
              }
              drawFrame(ctx, now);
              return;
            }
            continue;
          }
        }

        if (ent.y < CANVAS_H + 24) {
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
          patternLabel: tier === 2 ? 'Swoop' : tier === 1 ? 'Weave' : 'Standard',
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
    <div style={{ maxWidth: '420px', margin: '0 auto', textAlign: 'center' }}>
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
        <span>Zone: {hud.zoneName}</span>
        <span>Pattern: {hud.patternLabel}</span>
      </div>

      {/* Rainbow Boost meter */}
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
            imageRendering: 'pixelated',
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
              Fly through 6 Equestria zones, collect <strong>8 Cutie Marks</strong> for
              a Sonic Rainboom boost, and watch Changelings weave as you score higher!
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