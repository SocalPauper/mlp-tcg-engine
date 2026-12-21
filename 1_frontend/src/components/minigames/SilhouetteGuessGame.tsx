import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MiniGameCard, MiniGameProps } from './types';
import { arcadeAudio } from './arcadeAudio';

const MAX_WRONG = 3;

function getCardImage(card: MiniGameCard): string {
  return card.image_url || card.imageUrl || '';
}

function cleanBaseName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, '').trim();
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface RoundData {
  answer: MiniGameCard;
  answerLabel: string;
  options: string[];
}

function buildDeck(cards: MiniGameCard[]): RoundData[] {
  const withImages = cards.filter((c) => Boolean(getCardImage(c)) && Boolean(c.name));
  const characterCards = withImages.filter((c) => {
    const t = (c.card_type || '').toLowerCase();
    return t.includes('friend') || t.includes('mane') || t.includes('character');
  });

  const poolSource = characterCards.length >= 8 ? characterCards : withImages;

  // Deduplicate by cleaned base name so promo variants don't collide
  const uniqueByBaseName = Array.from(
    new Map(
      poolSource.map((c) => [cleanBaseName(c.name).toLowerCase(), c])
    ).values()
  );

  if (uniqueByBaseName.length < 4) return [];

  const pickedAnswers = shuffle(uniqueByBaseName);

  return pickedAnswers.map((answer) => {
    const answerLabel = cleanBaseName(answer.name);
    const distractors = shuffle(
      uniqueByBaseName.filter(
        (c) => cleanBaseName(c.name).toLowerCase() !== answerLabel.toLowerCase()
      )
    )
      .slice(0, 3)
      .map((c) => cleanBaseName(c.name));

    return {
      answer,
      answerLabel,
      options: shuffle([answerLabel, ...distractors]),
    };
  });
}

export const SilhouetteGuessGame: React.FC<MiniGameProps> = ({
  cards,
  onComplete,
  onBack,
}) => {
  const [deck, setDeck] = useState<RoundData[]>(() => buildDeck(cards));
  const [roundIdx, setRoundIdx] = useState<number>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());

  const current = useMemo(() => deck[roundIdx] ?? null, [deck, roundIdx]);

  useEffect(() => {
    arcadeAudio.startMusic('silhouette');
    return () => {
      arcadeAudio.stopMusic();
    };
  }, []);

  const toggleSound = useCallback(() => {
    arcadeAudio.unlock();
    setMuted(arcadeAudio.toggleMute());
  }, []);

  const restart = useCallback(() => {
    setDeck(buildDeck(cards));
    setRoundIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setWrongCount(0);
    setStreak(0);
    setBestStreak(0);
    setIsComplete(false);
    arcadeAudio.startMusic('silhouette');
  }, [cards]);

  const handleGuess = (choice: string) => {
    if (!current || selected !== null || isComplete) return;
    arcadeAudio.unlock();
    setSelected(choice);

    if (choice === current.answerLabel) {
      setCorrectCount((c) => c + 1);
      setStreak((s) => {
        const next = s + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
      arcadeAudio.sfxCorrect();
    } else {
      setWrongCount((w) => w + 1);
      setStreak(0);
      arcadeAudio.sfxWrong();
    }
  };

  const handleNext = () => {
    if (wrongCount >= MAX_WRONG) {
      setIsComplete(true);
      arcadeAudio.stopMusic();
      arcadeAudio.sfxGameOver();
      onComplete({
        gameId: 'silhouette_guess',
        score: correctCount,
        meta: {
          correctCount,
          wrongCount,
          bestStreak,
          mode: 'endless',
        },
      });
      return;
    }

    if (roundIdx + 1 >= deck.length) {
      setDeck(buildDeck(cards));
      setRoundIdx(0);
    } else {
      setRoundIdx((i) => i + 1);
    }
    setSelected(null);
  };

  if (deck.length === 0 || !current) {
    return (
      <div className="mg-placeholder">
        <p style={{ marginBottom: '0.75rem' }}>
          Not enough cards with images loaded for Who&apos;s That Pony?
        </p>
        <button type="button" className="mg-btn mg-btn-secondary" onClick={onBack}>
          ← Back to Arcade
        </button>
      </div>
    );
  }

  if (isComplete) {
    return (
      <div className="mg-placeholder" style={{ textAlign: 'center', padding: '1.5rem 1rem' }}>
        <h3 style={{ marginTop: 0, fontSize: '1.5rem', color: '#fde047' }}>
          Game Over! Score: {correctCount}
        </h3>
        <p style={{ marginBottom: '1.25rem', color: '#cbd5e1' }}>
          Best streak: <strong>{bestStreak}</strong> • Strikes: {wrongCount} / {MAX_WRONG}
        </p>
        <div
          style={{
            display: 'flex',
            gap: '0.75rem',
            justifyContent: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="mg-btn"
            style={{ width: 'auto' }}
            onClick={restart}
          >
            ↻ Play Again
          </button>
          <button type="button" className="mg-btn mg-btn-secondary" onClick={onBack}>
            ← Back to Arcade
          </button>
        </div>
      </div>
    );
  }

  const revealed = selected !== null;
  const imgUrl = getCardImage(current.answer);
  const livesLeft = Math.max(0, MAX_WRONG - wrongCount);

  return (
    <div style={{ maxWidth: '560px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '1rem',
          gap: '0.5rem',
        }}
      >
        <span>Score: {correctCount}</span>
        <span>Streak: {streak}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {Array.from({ length: MAX_WRONG }, (_, i) => (
            <span key={i} style={{ opacity: i < livesLeft ? 1 : 0.25 }}>
              ❤️
            </span>
          ))}
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute' : 'Mute'}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.95rem' }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </span>
      </div>

      <div
        style={{
          width: '240px',
          aspectRatio: '3 / 4',
          margin: '0 auto 1.25rem',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '2px solid rgba(251, 191, 36, 0.45)',
          background: 'var(--surface-elevated, #111827)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <img
          src={imgUrl}
          alt={revealed ? current.answer.name : 'Mystery pony clue'}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: revealed ? 'center center' : '50% 36%',
            filter: revealed
              ? 'none'
              : 'blur(7px) brightness(0.78) contrast(1.15) saturate(1.15)',
            transform: revealed ? 'scale(1)' : 'scale(2.15)',
            transition: 'filter 0.3s ease, transform 0.3s ease, object-position 0.3s ease',
          }}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        {current.options.map((opt) => {
          const isAnswer = opt === current.answerLabel;
          const isPicked = opt === selected;
          let bg = 'var(--surface-elevated, rgba(255, 255, 255, 0.08))';
          let border = '1px solid var(--border-color, rgba(255, 255, 255, 0.18))';

          if (revealed) {
            if (isAnswer) {
              bg = 'rgba(16, 185, 129, 0.28)';
              border = '1px solid #34d399';
            } else if (isPicked && !isAnswer) {
              bg = 'rgba(239, 68, 68, 0.28)';
              border = '1px solid #f87171';
            }
          }

          return (
            <button
              key={opt}
              type="button"
              onClick={() => handleGuess(opt)}
              disabled={revealed}
              className="mg-btn mg-btn-secondary"
              style={{
                width: '100%',
                background: bg,
                border,
                padding: '0.75rem',
              }}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div>
          <p style={{ marginBottom: '0.75rem', fontWeight: 700 }}>
            {selected === current.answerLabel
              ? `Correct! It's ${current.answerLabel}!`
              : `That was ${current.answerLabel}.`}
          </p>
          <button
            type="button"
            className="mg-btn"
            style={{ maxWidth: '220px' }}
            onClick={handleNext}
          >
            {wrongCount >= MAX_WRONG ? 'Finish Round' : 'Next Pony →'}
          </button>
        </div>
      )}
    </div>
  );
};

export default SilhouetteGuessGame;