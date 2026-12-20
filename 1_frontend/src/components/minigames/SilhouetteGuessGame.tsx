import React, { useCallback, useMemo, useState } from 'react';
import { MiniGameCard, MiniGameProps } from './types';

const TOTAL_ROUNDS = 5;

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

interface RoundData {
  answer: MiniGameCard;
  options: string[];
}

function buildRounds(cards: MiniGameCard[]): RoundData[] {
  const withImages = cards.filter((c) => Boolean(getCardImage(c)) && Boolean(c.name));
  // Prefer Friend / Mane Character cards if card_type is populated
  const characterCards = withImages.filter((c) => {
    const t = (c.card_type || '').toLowerCase();
    return t.includes('friend') || t.includes('mane') || t.includes('character');
  });

  const poolSource = characterCards.length >= 8 ? characterCards : withImages;

  // Deduplicate by name so the player doesn't get duplicate-name distractors
  const uniqueByName = Array.from(
    new Map(poolSource.map((c) => [c.name.trim().toLowerCase(), c])).values()
  );

  if (uniqueByName.length < 4) return [];

  const pickedAnswers = shuffle(uniqueByName).slice(0, Math.min(TOTAL_ROUNDS, uniqueByName.length));

  return pickedAnswers.map((answer) => {
    const distractors = shuffle(
      uniqueByName.filter((c) => c.name.trim().toLowerCase() !== answer.name.trim().toLowerCase())
    )
      .slice(0, 3)
      .map((c) => c.name);

    return {
      answer,
      options: shuffle([answer.name, ...distractors]),
    };
  });
}

export const SilhouetteGuessGame: React.FC<MiniGameProps> = ({
  cards,
  onComplete,
  onBack,
}) => {
  const [rounds, setRounds] = useState<RoundData[]>(() => buildRounds(cards));
  const [roundIdx, setRoundIdx] = useState<number>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const current = useMemo(() => rounds[roundIdx] ?? null, [rounds, roundIdx]);

  const restart = useCallback(() => {
    setRounds(buildRounds(cards));
    setRoundIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setStreak(0);
    setBestStreak(0);
    setIsComplete(false);
  }, [cards]);

  const handleGuess = (choice: string) => {
    if (!current || selected !== null || isComplete) return;
    setSelected(choice);

    const isRight = choice === current.answer.name;
    if (isRight) {
      setCorrectCount((c) => c + 1);
      setStreak((s) => {
        const next = s + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
    }
  };

  const handleNext = () => {
    if (roundIdx + 1 >= rounds.length) {
      setIsComplete(true);
      // Up to 20 pts: 3 pts per correct + streak bonus (up to +5)
      const base = correctCount * 3;
      const bonus = bestStreak >= 3 ? Math.min(5, bestStreak) : 0;
      const computedScore = Math.max(2, Math.min(20, base + bonus));

      onComplete({
        gameId: 'silhouette_guess',
        score: computedScore,
        meta: {
          correctCount,
          total: rounds.length,
          bestStreak,
        },
      });
      return;
    }

    setRoundIdx((i) => i + 1);
    setSelected(null);
  };

  if (rounds.length === 0 || !current) {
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
      <div className="mg-placeholder">
        <h3 style={{ marginTop: 0, fontSize: '1.4rem' }}>
          Round Complete: {correctCount} / {rounds.length}
        </h3>
        <p style={{ marginBottom: '1.25rem' }}>
          Best streak: <strong>{bestStreak}</strong>
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="mg-btn" style={{ width: 'auto' }} onClick={restart}>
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

  return (
    <div style={{ maxWidth: '560px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '1rem',
        }}
      >
        <span>
          Round {roundIdx + 1} / {rounds.length}
        </span>
        <span>Score: {correctCount}</span>
        <span>Streak: {streak}🔥</span>
      </div>

      <div
        style={{
          width: '240px',
          aspectRatio: '3 / 4',
          margin: '0 auto 1.25rem',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '2px solid var(--border-color, rgba(255, 255, 255, 0.2))',
          background: 'var(--surface-elevated, #111827)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <img
          src={imgUrl}
          alt={revealed ? current.answer.name : 'Mystery pony silhouette'}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: revealed ? 'none' : 'brightness(0) contrast(1.2)',
            transform: revealed ? 'none' : 'scale(1.08)',
            transition: 'filter 0.25s ease, transform 0.25s ease',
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
          const isAnswer = opt === current.answer.name;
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
            {selected === current.answer.name
              ? `✅ Correct! It's ${current.answer.name}!`
              : `❌ That was ${current.answer.name}.`}
          </p>
          <button
            type="button"
            className="mg-btn"
            style={{ maxWidth: '220px' }}
            onClick={handleNext}
          >
            {roundIdx + 1 >= rounds.length ? 'Finish Round' : 'Next Pony →'}
          </button>
        </div>
      )}
    </div>
  );
};

export default SilhouetteGuessGame;