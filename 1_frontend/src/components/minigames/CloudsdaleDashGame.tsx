import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MiniGameProps } from './types';

import rainbowDashSprite from './assets/cloudsdale/rainbow-dash.webp';
import stormCloudSprite from './assets/cloudsdale/storm-cloud.webp';
import changelingSprite from './assets/cloudsdale/changeling.webp';
import cutieMarkSprite from './assets/cloudsdale/cutie-mark.webp';

type EntityKind = 'cloud' | 'changeling' | 'cutie_mark';

interface Entity {
  id: number;
  lane: 0 | 1 | 2;
  y: number;
  kind: EntityKind;
}

const CANVAS_W = 360;
const CANVAS_H = 520;
const LANE_CENTERS = [65, 180, 295];
const PLAYER_Y = 440;
const PLAYER_R = 22;
const MAX_LIVES = 3;

const ASSET_PATHS = {
  player: rainbowDashSprite,
  cloud: stormCloudSprite,
  changeling: changelingSprite,
  cutieMark: cutieMarkSprite,
} as const;

type AssetKey = keyof typeof ASSET_PATHS;

function drawSpriteCentered(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  size: number
): boolean {
  if (!img || !img.complete || img.naturalWidth === 0) return false;
  ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  return true;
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

  const playerLaneRef = useRef<0 | 1 | 2>(1);
  const playerXRef = useRef<number>(LANE_CENTERS[1]);
  const entitiesRef = useRef<Entity[]>([]);
  const speedRef = useRef<number>(210);
  const distanceRef = useRef<number>(0);
  const cutieMarksRef = useRef<number>(0);
  const livesRef = useRef<number>(MAX_LIVES);
  const invulnRef = useRef<number>(0);
  const stripeOffsetRef = useRef<number>(0);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [hud, setHud] = useState({ distance: 0, cutieMarks: 0, lives: MAX_LIVES });
  const [finalStats, setFinalStats] = useState({
    distance: 0,
    cutieMarks: 0,
    score: 0,
  });

  // Preload bundled sprite assets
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
    entitiesRef.current = [];
    speedRef.current = 210;
    distanceRef.current = 0;
    cutieMarksRef.current = 0;
    livesRef.current = MAX_LIVES;
    invulnRef.current = 0;
    spawnTimerRef.current = 0.6;
    lastTimeRef.current = 0;
    completedRef.current = false;
    setHud({ distance: 0, cutieMarks: 0, lives: MAX_LIVES });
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
    // Sky gradient background
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, '#0ea5e9');
    sky.addColorStop(0.55, '#38bdf8');
    sky.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Scrolling lane dividers
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 26]);
    ctx.lineDashOffset = -stripeOffsetRef.current;
    for (const x of [122, 238]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const sprites = assetsRef.current;

    // Draw entities
    for (const ent of entitiesRef.current) {
      const cx = LANE_CENTERS[ent.lane];
      const cy = ent.y;

      if (ent.kind === 'cutie_mark') {
        if (!drawSpriteCentered(ctx, sprites.cutieMark, cx, cy, 42)) {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.beginPath();
          ctx.arc(cx, cy, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(cx + 2, cy - 10);
          ctx.lineTo(cx - 6, cy + 1);
          ctx.lineTo(cx, cy + 1);
          ctx.lineTo(cx - 3, cy + 11);
          ctx.lineTo(cx + 7, cy - 1);
          ctx.lineTo(cx + 1, cy - 1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else if (ent.kind === 'cloud') {
        if (!drawSpriteCentered(ctx, sprites.cloud, cx, cy, 62)) {
          ctx.save();
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.arc(cx - 16, cy + 4, 16, 0, Math.PI * 2);
          ctx.arc(cx, cy - 6, 20, 0, Math.PI * 2);
          ctx.arc(cx + 16, cy + 4, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(cx + 2, cy + 8);
          ctx.lineTo(cx - 6, cy + 20);
          ctx.lineTo(cx + 1, cy + 20);
          ctx.lineTo(cx - 4, cy + 32);
          ctx.lineTo(cx + 9, cy + 16);
          ctx.lineTo(cx + 2, cy + 16);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        if (!drawSpriteCentered(ctx, sprites.changeling, cx, cy, 58)) {
          ctx.save();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(cx, cy, 16, 20, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(45, 212, 191, 0.55)';
          ctx.beginPath();
          ctx.ellipse(cx - 18, cy - 4, 12, 6, -0.4, 0, Math.PI * 2);
          ctx.ellipse(cx + 18, cy - 4, 12, 6, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#2dd4bf';
          ctx.beginPath();
          ctx.arc(cx - 6, cy + 6, 3.2, 0, Math.PI * 2);
          ctx.arc(cx + 6, cy + 6, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Draw Rainbow Dash trail + flyer
    const px = playerXRef.current;
    const blinking = invulnRef.current > 0 && Math.floor(now / 90) % 2 === 0;
    if (!blinking) {
      const trailColors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
      trailColors.forEach((color, idx) => {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.78;
        const xOff = (idx - 2.5) * 4.5;
        ctx.fillRect(px + xOff - 2, PLAYER_Y + 12, 4.5, 42);
      });
      ctx.globalAlpha = 1;

      if (!drawSpriteCentered(ctx, sprites.player, px, PLAYER_Y, 64)) {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px, PLAYER_Y - 22);
        ctx.lineTo(px - 22, PLAYER_Y + 16);
        ctx.lineTo(px, PLAYER_Y + 8);
        ctx.lineTo(px + 22, PLAYER_Y + 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(px, PLAYER_Y - 6, 5, 0, Math.PI * 2);
        ctx.fill();
      }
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
      if (reduceMotion) {
        playerXRef.current = targetX;
      } else {
        playerXRef.current += (targetX - playerXRef.current) * Math.min(1, dt * 16);
      }

      speedRef.current = Math.min(460, speedRef.current + dt * 6);
      distanceRef.current += speedRef.current * dt * 0.08;
      stripeOffsetRef.current =
        (stripeOffsetRef.current + speedRef.current * dt) % 48;

      if (invulnRef.current > 0) {
        invulnRef.current = Math.max(0, invulnRef.current - dt);
      }

      spawnTimerRef.current -= dt;
      if (spawnTimerRef.current <= 0) {
        const lane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
        const roll = Math.random();
        const kind: EntityKind =
          roll < 0.28 ? 'cutie_mark' : roll < 0.68 ? 'cloud' : 'changeling';
        entitiesRef.current.push({
          id: nextIdRef.current++,
          lane,
          y: -36,
          kind,
        });
        const minGap = Math.max(0.42, 0.95 - (speedRef.current - 210) / 500);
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
              setFinalStats({ distance: dist, cutieMarks, score });
              setPhase('gameover');
              if (!completedRef.current) {
                completedRef.current = true;
                onComplete({
                  gameId: 'cloudsdale_dash',
                  score,
                  meta: { distance: dist, cutieMarks },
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
          marginBottom: '0.75rem',
        }}
      >
        <span>Dist: {hud.distance}m</span>
        <span>Cutie Marks: {hud.cutieMarks}</span>
        <span>{'❤️'.repeat(Math.max(0, hud.lives))}</span>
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
              Dodge storm clouds and Changelings, collect Cutie Marks! Use{' '}
              <strong>← / →</strong> keys or tap left/right.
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
              Distance: <strong>{finalStats.distance}m</strong> • Cutie Marks:{' '}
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