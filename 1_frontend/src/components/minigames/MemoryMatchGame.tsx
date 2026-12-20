import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MiniGameCard, MiniGameProps } from './types';

interface DeckTile {
  uid: string;
  cardId: string;
  name: string;
  image: string;
  matched: boolean;
}

const TOTAL_PAIRS = 6; // 4x3 grid = 12 tiles

function getCardImage(card: MiniGameCard): string {
  return card.image_url || card.imageUrl || '';
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildBoard(cards: MiniGameCard[]): DeckTile[] {
  const eligible = cards.filter((c) => Boolean(getCardImage(c)));
  const uniqueById = Array.from(new Map(eligible.map((c) => [c.id, c])).values());
  const picked = shuffle(uniqueById).slice(0, TOTAL_PAIRS);

  const pairs: DeckTile[] = [];
  picked.forEach((card) => {
    const img = getCardImage(card);
    pairs.push({
      uid: `${card.id}-a`,
      cardId: card.id,
      name: card.name,
      image: img,
      matched: false,
    });
    pairs.push({
      uid: `${card.id}-b`,
      cardId: card.id,
      name: card.name,
      image: img,
      matched: false,
    });
  });

  return shuffle(pairs);
}

export const MemoryMatchGame: React.FC<MiniGameProps> = ({
  cards,
  onComplete,
  onBack,
}) => {
  const [tiles, setTiles] = useState<DeckTile[]>(() => buildBoard(cards));
  const [flippedUids, setFlippedUids] = useState<string[]>([]);
  const [moves, setMoves] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const matchedPairs = useMemo(
    () => tiles.filter((t) => t.matched).length / 2,
    [tiles]
  );

  // Timer stops once the board is cleared
  useEffect(() => {
    if (isComplete || tiles.length === 0) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isComplete, tiles.length]);

  const resetGame = useCallback(() => {
    setTiles(buildBoard(cards));
    setFlippedUids([]);
    setMoves(0);
    setElapsedSec(0);
    setIsLocked(false);
    setIsComplete(false);
  }, [cards]);

  const handleTileClick = (tile: DeckTile) => {
    if (isLocked || isComplete || tile.matched) return;
    if (flippedUids.includes(tile.uid)) return;

    const nextFlipped = [...flippedUids, tile.uid];
    setFlippedUids(nextFlipped);

    if (nextFlipped.length !== 2) return;

    setMoves((m) => m + 1);
    const [firstUid, secondUid] = nextFlipped;
    const first = tiles.find((t) => t.uid === firstUid);
    const second = tiles.find((t) => t.uid === secondUid);

    if (first && second && first.cardId === second.cardId) {
      const updated = tiles.map((t) =>
        t.cardId === first.cardId ? { ...t, matched: true } : t
      );
      setTiles(updated);
      setFlippedUids([]);

      const allDone = updated.every((t) => t.matched);
      if (allDone) {
        setIsComplete(true);
        const totalMoves = moves + 1;
        // Higher score for fewer moves (clamped 5..15)
        const computedScore = Math.max(5, Math.min(15, 21 - totalMoves));
        onComplete({
          gameId: 'memory_match',
          score: computedScore,
          meta: { moves: totalMoves, seconds: elapsedSec, pairs: TOTAL_PAIRS },
        });
      }
    } else {
      setIsLocked(true);
      window.setTimeout(() => {
        setFlippedUids([]);
        setIsLocked(false);
      }, 650);
    }
  };

  if (tiles.length < 4) {
    return (
      <div className="mg-placeholder">
        <p style={{ marginBottom: '0.75rem' }}>
          Not enough card images loaded to build a Cutie Mark Match board.
        </p>
        <button type="button" className="mg-btn mg-btn-secondary" onClick={onBack}>
          ← Back to Arcade
        </button>
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', gap: '1.25rem', fontWeight: 700 }}>
          <span>
            Pairs: {matchedPairs} / {TOTAL_PAIRS}
          </span>
          <span>Moves: {moves}</span>
          <span>Time: {elapsedSec}s</span>
        </div>

        <button
          type="button"
          className="mg-btn mg-btn-secondary"
          onClick={resetGame}
        >
          ↻ Shuffle New Board
        </button>
      </div>

      {isComplete && (
        <div className="mg-auth-banner" role="status">
          🎉 Board cleared in <strong>{moves} moves</strong> ({elapsedSec}s)!
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: '0.85rem',
          maxWidth: '640px',
          margin: '0 auto',
        }}
      >
        {tiles.map((tile) => {
          const isFaceUp = tile.matched || flippedUids.includes(tile.uid);
          return (
            <button
              key={tile.uid}
              type="button"
              onClick={() => handleTileClick(tile)}
              disabled={tile.matched}
              aria-label={isFaceUp ? tile.name : 'Facedown card'}
              style={{
                aspectRatio: '3 / 4',
                borderRadius: '12px',
                padding: 0,
                overflow: 'hidden',
                cursor: tile.matched ? 'default' : 'pointer',
                border: tile.matched
                  ? '2px solid var(--accent-secondary, #fbbf24)'
                  : '2px solid var(--border-color, rgba(255, 255, 255, 0.2))',
                background: isFaceUp
                  ? 'var(--surface-elevated, #1e1b4b)'
                  : 'linear-gradient(135deg, var(--accent-primary, #7e22ce), var(--surface-card, #1e1b4b))',
                opacity: tile.matched ? 0.85 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.8rem',
                color: '#fff',
              }}
            >
              {isFaceUp ? (
                <img
                  src={tile.image}
                  alt={tile.name}
                  loading="lazy"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              ) : (
                <span aria-hidden="true">✨</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default MemoryMatchGame;