import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config';
import { getCardFoilClass } from '../styles/cardFoil';

export interface PreviewableCard {
  id: string;
  name: string;
  card_type?: string;
  type?: string;
  element?: string | null;
  rarity?: string;
  cost?: number;
  power?: number;
  traits?: string;
  effect_text?: string;
  effectText?: string;
  image_url?: string;
  imageUrl?: string;
  artist?: string | null;
  illustrator?: string | null;
  artist_name?: string | null;
}

interface CardPreviewModalProps {
  card: PreviewableCard | null;
  ownedCount?: number;
  hideOwnership?: boolean;
  onClose: () => void;
}

const EVERYDAY_SCENE_IDS = new Set([
  'SD01-ER01', 'SD01-ER01-S',
  'SD01-ER02', 'SD01-ER02-S',
  'SD01-ER03', 'SD01-ER03-S',
  'SD01-ER04', 'SD01-ER04-S',
  'SD01-ER05', 'SD01-ER05-S',
  'SD01-ER06', 'SD01-ER06-S',
  'SD01-ER07', 'SD01-ER07-S',
  'SD01-ER08', 'SD01-ER08-S',
  'SD01-ER09', 'SD01-ER09-S',
  'SD01-ER10', 'SD01-ER10-S',
  'SD01-ER11', 'SD01-ER11-S',
  'SD01-ER12', 'SD01-ER12-S',
  'BP02-ER01', 'BP02-ER01-S',
  'BP02-ER02', 'BP02-ER02-S',
  'BP02-ER03', 'BP02-ER03-S',
  'BP02-ER04', 'BP02-ER04-S',
  'BP02-ER05', 'BP02-ER05-S',
  'BP02-ER06', 'BP02-ER06-S',
  'GR-EV01', 'GR-EV02', 'GR-EV03',
]);

function isEverydayPreviewCard(card: PreviewableCard): boolean {
  const id = String(card.id || '').trim().toUpperCase();
  const el = String(card.element || '').trim().toLowerCase();
  const traits = String(card.traits || '').trim().toLowerCase();
  return (
    EVERYDAY_SCENE_IDS.has(id) ||
    el === 'everyday' ||
    traits.includes('everyday') ||
    /everyday/i.test(card.name || '') ||
    /-EV/i.test(id)
  );
}

let cachedCollectionMap: Record<string, number> | null = null;

export function invalidatePreviewCollectionCache() {
  cachedCollectionMap = null;
}

export function resolveCardArtist(card: PreviewableCard): string {
  const raw =
    card.artist ||
    card.illustrator ||
    card.artist_name ||
    '';
  const trimmed = String(raw).trim();
  return trimmed || 'Official Kayou / Hasbro Illustration';
}

export default function CardPreviewModal({
  card,
  ownedCount,
  hideOwnership = false,
  onClose,
}: CardPreviewModalProps) {
  const [fetchedQty, setFetchedQty] = useState<number | null>(null);

  useEffect(() => {
    if (!card || hideOwnership || ownedCount !== undefined) {
      setFetchedQty(null);
      return;
    }

    const computeQty = (map: Record<string, number>) => {
      if (map[card.id] !== undefined) return map[card.id];
      const id = String(card.id || '').toUpperCase();
      const rarity = String(card.rarity || 'C').toUpperCase();
      const cType = String(card.card_type || card.type || '').toLowerCase();
      const maxPlayset = cType.includes('mane') || cType.includes('main') ? 1 : 4;
      if (id.endsWith('-S')) return 0;
      if (/^SD/i.test(id) || ['C', 'U', 'R', 'SPR'].includes(rarity)) return maxPlayset;
      return 0;
    };

    if (cachedCollectionMap) {
      setFetchedQty(computeQty(cachedCollectionMap));
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      setFetchedQty(computeQty({}));
      return;
    }

    fetch(`${API_BASE_URL}/api/auth/me/collection`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        const map: Record<string, number> = {};
        if (Array.isArray(rows)) {
          for (const r of rows) {
            map[r.card_id] = Number(r.quantity) || 0;
          }
        }
        cachedCollectionMap = map;
        setFetchedQty(computeQty(map));
      })
      .catch(() => setFetchedQty(computeQty({})));
  }, [card, ownedCount, hideOwnership]);

  useEffect(() => {
    if (!card) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [card, onClose]);

  if (!card) return null;

  const imgSrc = card.image_url || card.imageUrl || '';
  const rulesText = card.effect_text || card.effectText || 'No special ability text.';
  const rawType = card.card_type || card.type || 'Card';
  const cardType = /^main\s*character$/i.test(rawType.trim()) ? 'Mane Character' : rawType;
  const traitParts = String(card.traits || '')
    .split(/\s*[•,|]\s*/)
    .map((t) => t.trim())
    .filter(Boolean);
  const everyday = isEverydayPreviewCard(card);
  const maxCopies =
    cardType.toLowerCase().includes('mane') || cardType.toLowerCase().includes('main') ? 1 : 4;
  const resolvedOwned = ownedCount !== undefined ? ownedCount : fetchedQty;
  const isAtCap = everyday ? false : resolvedOwned !== null && resolvedOwned >= maxCopies;
  const foilCls = getCardFoilClass(card);
  const artistCredit = resolveCardArtist(card);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 3, 20, 0.88)',
        zIndex: 10050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'radial-gradient(circle at top, #3b0764 0%, #1a0b2e 100%)',
          border: '3px solid #ffd700',
          borderRadius: '24px',
          padding: '24px',
          maxWidth: '660px',
          width: '100%',
          color: '#fff',
          display: 'flex',
          gap: '22px',
          flexWrap: 'wrap',
          alignItems: 'center',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.92)',
          fontFamily: "'Nunito', sans-serif",
          willChange: 'transform',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '8px',
            margin: '0 auto',
            flexShrink: 0,
          }}
        >
          <div
            className={foilCls}
            style={{
              width: '215px',
              borderRadius: '14px',
              overflow: 'hidden',
              border: '2px solid #ffd700',
            }}
          >
            <img
              src={imgSrc}
              alt={card.name}
              style={{ width: '100%', display: 'block', objectFit: 'cover' }}
            />
          </div>

          <div
            style={{
              background: 'rgba(15, 5, 28, 0.82)',
              border: '1px solid rgba(253, 224, 71, 0.45)',
              color: '#fde047',
              fontSize: '11.5px',
              fontWeight: 800,
              padding: '4px 12px',
              borderRadius: '999px',
              maxWidth: '225px',
              textAlign: 'center',
              lineHeight: 1.3,
            }}
          >
            🎨 Art: {artistCredit}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            minWidth: '240px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#e9d5ff' }}>
              {card.id}
            </span>

            {!hideOwnership && resolvedOwned !== null && (
              <span
                style={{
                  background:
                    isAtCap
                      ? 'rgba(16, 185, 129, 0.25)'
                      : resolvedOwned > 0
                      ? 'rgba(253, 224, 71, 0.2)'
                      : 'rgba(148, 163, 184, 0.2)',
                  border: `1.5px solid ${
                    isAtCap
                      ? '#34d399'
                      : resolvedOwned > 0
                      ? '#fde047'
                      : '#94a3b8'
                  }`,
                  color:
                    isAtCap
                      ? '#6ee7b7'
                      : resolvedOwned > 0
                      ? '#fde047'
                      : '#cbd5e1',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 900,
                }}
              >
                📖 Copies Owned: {resolvedOwned} / {everyday ? '∞' : maxCopies}
              </span>
            )}
          </div>

          <h3 style={{ margin: 0, color: '#ffd700', fontSize: '1.4rem' }}>{card.name}</h3>

          <div style={{ fontSize: '13px', color: '#fbcfe8', fontWeight: 800 }}>
            {cardType}
            {traitParts.length > 0 ? ` • ${traitParts.join(' • ')}` : ''}
            {' • '}
            {card.element || 'Everyday'} • Rarity: {card.rarity || 'C'}
            {card.cost !== undefined ? ` • Force of Harmony: ${card.cost}` : ''}
            {card.power ? ` • Inspiration: ${card.power}` : ''}
          </div>

          <div
            style={{
              background: 'rgba(15, 5, 28, 0.78)',
              border: '1.5px solid rgba(192, 132, 252, 0.5)',
              borderRadius: '14px',
              padding: '12px 14px',
              fontSize: '13.5px',
              lineHeight: 1.5,
              color: '#f3e8ff',
              whiteSpace: 'pre-wrap',
            }}
          >
            {rulesText}
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              marginTop: '6px',
              alignSelf: 'flex-end',
              background: 'linear-gradient(135deg, #ec4899, #9333ea)',
              color: '#fff',
              border: '2px solid #ffd700',
              borderRadius: '999px',
              padding: '8px 22px',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}