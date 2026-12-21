import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MiniGameCard, MiniGameProps } from './types';
import { arcadeAudio } from './arcadeAudio';

interface DeckTile {
  uid: string;
  cardId: string;
  name: string;
  image: string;
  matched: boolean;
}

const TOTAL_PAIRS = 10; // 5x4 grid = 20 tiles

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
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());

  const matchedPairs = useMemo(
    () => tiles.filter((t) => t.matched).length / 2,
    [tiles]
  );

  useEffect(() => {
    arcadeAudio.startMusic('memory');
    return () => {
      arcadeAudio.stopMusic();
    };
  }, []);

  useEffect(() => {
    if (isComplete || tiles.length === 0) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isComplete, tiles.length]);

  const toggleSound = useCallback(() => {
    arcadeAudio.unlock();
    setMuted(arcadeAudio.toggleMute());
  }, []);

  const resetGame = useCallback(() => {
    setTiles(buildBoard(cards));
    setFlippedUids([]);
    setMoves(0);
    setElapsedSec(0);
    setIsLocked(false);
    setIsComplete(false);
    arcadeAudio.startMusic('memory');
  }, [cards]);

  const handleTileClick = (tile: DeckTile) => {
    if (isLocked || isComplete || tile.matched) return;
    if (flippedUids.includes(tile.uid)) return;

    arcadeAudio.unlock();
    arcadeAudio.sfxFlip();

    const nextFlipped = [...flippedUids, tile.uid];
    setFlippedUids(nextFlipped);

    if (nextFlipped.length !== 2) return;

    setMoves((m) => m + 1);
    const [firstUid, secondUid] = nextFlipped;
    const first = tiles.find((t) => t.uid === firstUid);
    const second = tiles.find((t) => t.uid === secondUid);

    if (first && second && first.cardId === second.cardId) {
      arcadeAudio.sfxMatch();
      const updated = tiles.map((t) =>
        t.cardId === first.cardId ? { ...t, matched: true } : t
      );
      setTiles(updated);
      setFlippedUids([]);

      if (updated.every((t) => t.matched)) {
        setIsComplete(true);
        arcadeAudio.stopMusic();
        arcadeAudio.sfxCorrect();
        const totalMoves = moves + 1;
        const computedScore = Math.max(5, 35 - totalMoves);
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
        <div style={{ display: 'flex', gap: '1.25rem', fontWeight: 700, alignItems: 'center' }}>
          <span>
            Pairs: {matchedPairs} / {TOTAL_PAIRS}
          </span>
          <span>Moves: {moves}</span>
          <span>Time: {elapsedSec}s</span>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="mg-btn mg-btn-secondary"
            style={{ padding: '0.4rem 0.65rem' }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            className="mg-btn mg-btn-secondary"
            onClick={resetGame}
          >
            ↻ Shuffle New Board
          </button>
        </div>
      </div>

      {isComplete && (
        <div className="mg-auth-banner" role="status">
          Board cleared in <strong>{moves} moves</strong> ({elapsedSec}s)!
        </div>
      )}

      {/* Starlight Playmat Backdrop */}
      <div
        style={{
          maxWidth: '640px',
          margin: '0 auto',
          padding: '1.25rem',
          borderRadius: '20px',
          background:
            'radial-gradient(circle at 20% 20%, rgba(168, 85, 247, 0.28), transparent 48%),' +
            'radial-gradient(circle at 80% 75%, rgba(236, 72, 153, 0.22), transparent 52%),' +
            'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.12), transparent 65%),' +
            'linear-gradient(155deg, rgba(22, 12, 46, 0.96) 0%, rgba(11, 16, 36, 0.98) 100%)',
          border: '2px solid rgba(251, 191, 36, 0.45)',
          boxShadow:
            'inset 0 0 36px rgba(168, 85, 247, 0.2), 0 16px 34px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
            gap: '0.7rem',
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
                    ? '2px solid #34d399'
                    : isFaceUp
                    ? '2px solid #fde047'
                    : '2px solid rgba(251, 191, 36, 0.42)',
                  background: isFaceUp
                    ? 'var(--surface-elevated, #1e1b4b)'
                    : 'radial-gradient(circle at 30% 25%, rgba(251, 191, 36, 0.22), transparent 60%), linear-gradient(145deg, #3b1373, #111827)',
                  boxShadow: tile.matched
                    ? '0 0 12px rgba(52, 211, 153, 0.35)'
                    : '0 6px 14px rgba(0, 0, 0, 0.35)',
                  opacity: tile.matched ? 0.88 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.5rem',
                  color: 'rgba(251, 191, 36, 0.9)',
                  transition: 'transform 0.12s ease, border-color 0.2s ease, box-shadow 0.2s ease',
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
                  <span aria-hidden="true">✦</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MemoryMatchGame;