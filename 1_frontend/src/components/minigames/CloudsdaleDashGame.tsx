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
  starAlpha: number;
  accent: string;
}

interface Entity {
  id: number;
  lane: 0 | 1 | 2;
  y: number;
  kind: EntityKind;
  phase: number;
}

interface BgCloud {
  x: number;
  y: number;
  scale: number;
  layer: 0 | 1;
  speedFactor: number;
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

const CANVAS_W = 360;
const CANVAS_H = 520;
const LANE_CENTERS = [65, 180, 295];
const PLAYER_Y = 440;
const PLAYER_R = 22;
const MAX_LIVES = 3;

const ZONES: ZoneDef[] = [
  {
    id: 'cloudsdale',
    name: 'Cloudsdale',
    minDist: 0,
    skyTop: '#0284c7',
    skyMid: '#38bdf8',
    skyBottom: '#1e3a8a',
    starAlpha: 0,
    accent: '#bae6fd',
  },
  {
    id: 'sweet_apple_acres',
    name: 'Sweet Apple Acres',
    minDist: 250,
    skyTop: '#166534',
    skyMid: '#22c55e',
    skyBottom: '#84cc16',
    starAlpha: 0,
    accent: '#fef08a',
  },
  {
    id: 'ponyville',
    name: 'Ponyville',
    minDist: 500,
    skyTop: '#2563eb',
    skyMid: '#60a5fa',
    skyBottom: '#f9a8d4',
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
    starAlpha: 0.45,
    accent: '#6ee7b7',
  },
  {
    id: 'canterlot',
    name: 'Canterlot',
    minDist: 1000,
    skyTop: '#312e81',
    skyMid: '#c026d3',
    skyBottom: '#fbbf24',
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
  ctx.translate(cx, cy);
  if (rotationRad !== 0) ctx.rotate(rotationRad);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return true;
}

function makeBgClouds(): BgCloud[] {
  const clouds: BgCloud[] = [];
  for (let i = 0; i < 16; i++) {
    const layer: 0 | 1 = i < 10 ? 0 : 1;
    clouds.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      scale: layer === 0 ? 0.45 + Math.random() * 0.4 : 0.7 + Math.random() * 0.45,
      layer,
      speedFactor: layer === 0 ? 0.2 + Math.random() * 0.1 : 0.46 + Math.random() * 0.18,
    });
  }
  return clouds;
}

function makeSceneryProps(): SceneryProp[] {
  const props: SceneryProp[] = [];
  for (let i = 0; i < 18; i++) {
    props.push({
      x: 24 + Math.random() * (CANVAS_W - 48),
      y: Math.random() * CANVAS_H,
      size: 16 + Math.random() * 14,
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
      len: 18 + Math.random() * 32,
      speedFactor: 1.1 + Math.random() * 0.7,
      alpha: 0.1 + Math.random() * 0.18,
    });
  }
  return streaks;
}

function makeStars(): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < 36; i++) {
    stars.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      r: 1 + Math.random() * 1.6,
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
  ctx.save();
  ctx.translate(prop.x, prop.y);
  const s = prop.size;

  if (zoneId === 'cloudsdale') {
    // Cloudsdale marble pillar tops & golden trim peeking through clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.9, 0, Math.PI * 2);
    ctx.fill();
    if (prop.variant === 0) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (zoneId === 'sweet_apple_acres') {
    // Top-down apple orchard trees & occasional barn roof
    if (prop.variant === 2) {
      ctx.fillStyle = 'rgba(185, 28, 28, 0.35)';
      ctx.fillRect(-s * 0.7, -s * 0.5, s * 1.4, s);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.28)';
      ctx.fillRect(-s * 0.7, -s * 0.08, s * 1.4, s * 0.16);
    } else {
      ctx.fillStyle = 'rgba(21, 128, 61, 0.38)';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.beginPath();
      ctx.arc(-s * 0.2, -s * 0.1, 2.5, 0, Math.PI * 2);
      ctx.arc(s * 0.22, s * 0.15, 2.5, 0, Math.PI * 2);
      ctx.arc(0, s * 0.28, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'ponyville') {
    // Pastel cottage rooftops viewed from above
    const colors = [
      'rgba(244, 114, 182, 0.32)',
      'rgba(251, 191, 36, 0.3)',
      'rgba(167, 139, 250, 0.32)',
    ];
    ctx.fillStyle = colors[prop.variant];
    ctx.beginPath();
    ctx.roundRect(-s * 0.55, -s * 0.55, s * 1.1, s * 1.1, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (zoneId === 'everfree_forest') {
    // Dark gnarled canopies + subtle glowing firefly dots
    ctx.fillStyle = 'rgba(6, 78, 59, 0.48)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.arc(s * 0.25, -s * 0.2, s * 0.55, 0, Math.PI * 2);
    ctx.fill();
    if (prop.variant === 0) {
      const glow = 0.4 + 0.4 * Math.sin(t * 4 + prop.x);
      ctx.fillStyle = `rgba(110, 231, 183, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-s * 0.2, s * 0.15, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'canterlot') {
    // White/gold palace spires & domes from above
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Crystal Empire faceted crystal diamonds
    const shimmer = 0.28 + 0.18 * Math.sin(t * 5 + prop.x * 0.1);
    ctx.fillStyle = `rgba(103, 232, 249, ${shimmer.toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.8);
    ctx.lineTo(s * 0.55, 0);
    ctx.lineTo(0, s * 0.8);
    ctx.lineTo(-s * 0.55, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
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
  const bgCloudsRef = useRef<BgCloud[]>(makeBgClouds());
  const sceneryRef = useRef<SceneryProp[]>(makeSceneryProps());
  const windStreaksRef = useRef<WindStreak[]>(makeWindStreaks());
  const starsRef = useRef<Star[]>(makeStars());

  const playerLaneRef = useRef<0 | 1 | 2>(1);
  const playerXRef = useRef<number>(LANE_CENTERS[1]);
  const playerTiltRef = useRef<number>(0);
  const entitiesRef = useRef<Entity[]>([]);
  const speedRef = useRef<number>(210);
  const distanceRef = useRef<number>(0);
  const cutieMarksRef = useRef<number>(0);
  const livesRef = useRef<number>(MAX_LIVES);
  const invulnRef = useRef<number>(0);
  const currentZoneIdRef = useRef<ZoneId>('cloudsdale');
  const zoneBannerTimerRef = useRef<number>(0);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [hud, setHud] = useState({
    distance: 0,
    cutieMarks: 0,
    lives: MAX_LIVES,
    zoneName: ZONES[0].name,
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

  const startGame = useCallback(() => {
    playerLaneRef.current = 1;
    playerXRef.current = LANE_CENTERS[1];
    playerTiltRef.current = 0;
    entitiesRef.current = [];
    speedRef.current = 210;
    distanceRef.current = 0;
    cutieMarksRef.current = 0;
    livesRef.current = MAX_LIVES;
    invulnRef.current = 0;
    currentZoneIdRef.current = 'cloudsdale';
    zoneBannerTimerRef.current = 2.0;
    spawnTimerRef.current = 0.45;
    lastTimeRef.current = 0;
    completedRef.current = false;
    setHud({
      distance: 0,
      cutieMarks: 0,
      lives: MAX_LIVES,
      zoneName: ZONES[0].name,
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

    // 1. Dynamic sky / biome gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, zone.skyTop);
    sky.addColorStop(0.55, zone.skyMid);
    sky.addColorStop(1, zone.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Twinkling stars in darker zones
    if (zone.starAlpha > 0) {
      for (const s of starsRef.current) {
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2.5 + s.twinkleOffset);
        ctx.fillStyle = `rgba(255, 255, 255, ${(zone.starAlpha * twinkle).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Zone-specific scrolling landscape props far below Rainbow Dash
    for (const prop of sceneryRef.current) {
      drawSceneryProp(ctx, zone.id, prop, t);
    }

    // 4. Parallax clouds
    const drawCloudLayer = (layer: 0 | 1) => {
      const alpha = layer === 0 ? 0.14 : 0.22;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      for (const c of bgCloudsRef.current) {
        if (c.layer !== layer) continue;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(c.scale, c.scale);
        ctx.beginPath();
        ctx.arc(-18, 4, 16, 0, Math.PI * 2);
        ctx.arc(0, -6, 22, 0, Math.PI * 2);
        ctx.arc(20, 4, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };
    drawCloudLayer(0);

    // 5. Wind / speed streaks (open sky feel)
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    for (const w of windStreaksRef.current) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${w.alpha})`;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x, w.y + w.len);
      ctx.stroke();
    }

    drawCloudLayer(1);

    const sprites = assetsRef.current;

    // 6. Foreground entities
    for (const ent of entitiesRef.current) {
      const baseCx = LANE_CENTERS[ent.lane];
      const cy = ent.y;

      if (ent.kind === 'cutie_mark') {
        const pulse = 1 + 0.1 * Math.sin(t * 6 + ent.phase);
        const bobY = Math.sin(t * 5 + ent.phase) * 3;
        const size = 44 * pulse;

        const glow = ctx.createRadialGradient(
          baseCx,
          cy + bobY,
          4,
          baseCx,
          cy + bobY,
          28 * pulse
        );
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
        glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(baseCx, cy + bobY, 28 * pulse, 0, Math.PI * 2);
        ctx.fill();

        if (!drawSpriteTransformed(ctx, sprites.cutieMark, baseCx, cy + bobY, size, size)) {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.beginPath();
          ctx.arc(baseCx, cy + bobY, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
      } else if (ent.kind === 'cloud') {
        const rumbleX = Math.sin(t * 14 + ent.phase) * 1.4;
        const scale = 1 + 0.03 * Math.sin(t * 4 + ent.phase);
        if (!drawSpriteTransformed(ctx, sprites.cloud, baseCx + rumbleX, cy, 66 * scale, 66 * scale)) {
          ctx.save();
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.arc(baseCx - 16 + rumbleX, cy + 4, 16, 0, Math.PI * 2);
          ctx.arc(baseCx + rumbleX, cy - 6, 20, 0, Math.PI * 2);
          ctx.arc(baseCx + 16 + rumbleX, cy + 4, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        const swoopX = Math.sin(t * 5 + ent.phase) * 6;
        const flapW = 60 * (0.9 + 0.14 * Math.sin(t * 18 + ent.phase));
        const flapH = 60 * (0.96 + 0.05 * Math.cos(t * 18 + ent.phase));
        const tilt = Math.cos(t * 5 + ent.phase) * 0.08;

        if (
          !drawSpriteTransformed(
            ctx,
            sprites.changeling,
            baseCx + swoopX,
            cy,
            flapW,
            flapH,
            Math.PI + tilt
          )
        ) {
          ctx.save();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(baseCx + swoopX, cy, 16, 20, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 7. Rainbow Dash + animated rainbow trail
    const px = playerXRef.current;
    const bobY = Math.sin(t * 8) * 2.5;
    const blinking = invulnRef.current > 0 && Math.floor(now / 90) % 2 === 0;
    if (!blinking) {
      const trailColors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
      trailColors.forEach((color, idx) => {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.72;
        const xOff = (idx - 2.5) * 4.5 + Math.sin(t * 16 + idx * 0.6) * 1.5;
        const len = 38 + Math.sin(t * 12 + idx) * 6;
        ctx.fillRect(px + xOff - 2, PLAYER_Y + bobY + 14, 4.5, len);
      });
      ctx.globalAlpha = 1;

      if (
        !drawSpriteTransformed(
          ctx,
          sprites.player,
          px,
          PLAYER_Y + bobY,
          68,
          68,
          playerTiltRef.current
        )
      ) {
        ctx.save();
        ctx.translate(px, PLAYER_Y + bobY);
        ctx.rotate(playerTiltRef.current);
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -22);
        ctx.lineTo(-22, 16);
        ctx.lineTo(0, 8);
        ctx.lineTo(22, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Floating zone-entry banner
    if (zoneBannerTimerRef.current > 0) {
      const alpha = Math.min(1, zoneBannerTimerRef.current);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.roundRect(CANVAS_W / 2 - 115, 18, 230, 38, 19);
      ctx.fill();
      ctx.strokeStyle = zone.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`✦ ${zone.name.toUpperCase()} ✦`, CANVAS_W / 2, 37);
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      document.documentElement.dataset.reduceMotion === 'true';

    if (phase !== 'playing') {
      drawFrame(ctx, performance.now());
      return;
    }

    const loop = (now: number) => {
      if (lastTimeRef.current === 0) lastTimeRef.current = now;
      const dt = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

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

      speedRef.current = Math.min(480, speedRef.current + dt * 6);
      distanceRef.current += speedRef.current * dt * 0.08;

      const zone = getZoneForDistance(distanceRef.current);
      if (zone.id !== currentZoneIdRef.current) {
        currentZoneIdRef.current = zone.id;
        zoneBannerTimerRef.current = 2.4;
      }
      if (zoneBannerTimerRef.current > 0) {
        zoneBannerTimerRef.current = Math.max(0, zoneBannerTimerRef.current - dt);
      }

      // Scroll landscape props below Rainbow Dash
      for (const prop of sceneryRef.current) {
        prop.y += speedRef.current * 0.28 * dt;
        if (prop.y > CANVAS_H + 40) {
          prop.y = -40;
          prop.x = 24 + Math.random() * (CANVAS_W - 48);
        }
      }

      // Scroll parallax clouds
      for (const c of bgCloudsRef.current) {
        c.y += speedRef.current * c.speedFactor * dt;
        if (c.y > CANVAS_H + 60) {
          c.y = -60;
          c.x = Math.random() * CANVAS_W;
        }
      }

      // Scroll wind streaks
      for (const w of windStreaksRef.current) {
        w.y += speedRef.current * w.speedFactor * dt;
        if (w.y > CANVAS_H + 40) {
          w.y = -40;
          w.x = Math.random() * CANVAS_W;
        }
      }

      if (invulnRef.current > 0) {
        invulnRef.current = Math.max(0, invulnRef.current - dt);
      }

      // Spawn waves (always leave at least 1 lane safe)
      spawnTimerRef.current -= dt;
      if (spawnTimerRef.current <= 0) {
        const lanes: (0 | 1 | 2)[] = [0, 1, 2];
        for (let i = lanes.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
        }

        const spawnTwo = Math.random() < 0.45;
        const count = spawnTwo ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const roll = Math.random();
          const kind: EntityKind =
            roll < 0.3 ? 'cutie_mark' : roll < 0.68 ? 'cloud' : 'changeling';
          entitiesRef.current.push({
            id: nextIdRef.current++,
            lane: lanes[i],
            y: -36 - i * 24,
            kind,
            phase: Math.random() * Math.PI * 2,
          });
        }

        const minGap = Math.max(0.38, 0.85 - (speedRef.current - 210) / 520);
        spawnTimerRef.current = minGap;
      }

      const remaining: Entity[] = [];
      let hudDirty = false;
      for (const ent of entitiesRef.current) {
        ent.y += speedRef.current * dt;
        const dx = Math.abs(LANE_CENTERS[ent.lane] - playerXRef.current);
        const dy = Math.abs(ent.y - PLAYER_Y);

        if (dx < PLAYER_R + 12 && dy < PLAYER_R + 12) {
          if (ent.kind === 'cutie_mark') {
            cutieMarksRef.current += 1;
            hudDirty = true;
            continue;
          } else if (invulnRef.current <= 0) {
            livesRef.current -= 1;
            invulnRef.current = 1.1;
            hudDirty = true;
            if (livesRef.current <= 0) {
              const dist = Math.floor(distanceRef.current);
              const cutieMarks = cutieMarksRef.current;
              const score = Math.max(
                2,
                Math.min(20, Math.floor(dist / 25) + cutieMarks * 2)
              );
              setFinalStats({
                distance: dist,
                cutieMarks,
                score,
                zoneName: zone.name,
              });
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
    const relX = e.clientX - rect.left;
    moveLane(relX < rect.width / 2 ? -1 : 1);
  };

  return (
    <div style={{ maxWidth: '420px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.4rem',
        }}
      >
        <span>Dist: {hud.distance}m</span>
        <span>Cutie Marks: {hud.cutieMarks}</span>
        <span>{'❤️'.repeat(Math.max(0, hud.lives))}</span>
      </div>

      <div
        style={{
          fontSize: '0.78rem',
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          opacity: 0.85,
          marginBottom: '0.6rem',
        }}
      >
        Zone: {hud.zoneName}
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: `${CANVAS_W}px`,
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
          style={{ width: '100%', height: 'auto', display: 'block', cursor: 'pointer' }}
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
              Fly across Equestria, dodge storm clouds and Changelings, and collect
              Cutie Marks! Use <strong>← / →</strong> keys or tap left/right.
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