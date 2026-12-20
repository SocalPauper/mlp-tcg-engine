import React, { useCallback, useMemo, useState } from 'react';
import { MiniGameCard, MiniGameProps } from './types';

const TOTAL_QUESTIONS = 5;

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface QuizQuestion {
  prompt: string;
  answer: string;
  options: string[];
  cardName: string;
  cardImage?: string;
}

function buildQuestions(cards: MiniGameCard[]): QuizQuestion[] {
  const uniqueElements = Array.from(
    new Set(cards.map((c) => c.element?.trim()).filter(Boolean) as string[])
  );
  const uniqueRarities = Array.from(
    new Set(cards.map((c) => c.rarity?.trim()).filter(Boolean) as string[])
  );
  const uniqueSets = Array.from(
    new Set(cards.map((c) => c.set_code?.trim()).filter(Boolean) as string[])
  );
  const uniqueCosts = Array.from(
    new Set(
      cards
        .map((c) => c.cost)
        .filter((v): v is number => typeof v === 'number' && v > 0)
    )
  );
  const uniquePowers = Array.from(
    new Set(
      cards
        .map((c) => c.power)
        .filter((v): v is number => typeof v === 'number' && v > 0)
    )
  );

  const pool = shuffle(cards.filter((c) => Boolean(c.name) && Boolean(c.id)));
  const questions: QuizQuestion[] = [];

  for (const card of pool) {
    if (questions.length >= TOTAL_QUESTIONS) break;

    const cardLabel = `"${card.name}" (${card.id})`;
    const typeLower = (card.card_type || '').toLowerCase();
    const isNonCombatType =
      typeLower.includes('mane') ||
      typeLower.includes('story') ||
      typeLower.includes('scene') ||
      typeLower.includes('event') ||
      typeLower.includes('item');

    const builders: (() => QuizQuestion | null)[] = [
      () => {
        if (!card.element || uniqueElements.length < 4) return null;
        const distractors = shuffle(
          uniqueElements.filter((e) => e !== card.element)
        ).slice(0, 3);
        return {
          prompt: `Which Element is ${cardLabel}?`,
          answer: card.element,
          options: shuffle([card.element, ...distractors]),
          cardName: card.name,
          cardImage: card.image_url || card.imageUrl,
        };
      },
      () => {
        if (
          typeof card.cost !== 'number' ||
          card.cost <= 0 ||
          typeLower.includes('mane') ||
          typeLower.includes('story') ||
          uniqueCosts.length < 4
        ) {
          return null;
        }
        const answer = String(card.cost);
        const distractors = shuffle(uniqueCosts.filter((c) => c !== card.cost))
          .slice(0, 3)
          .map(String);
        return {
          prompt: `What is the Cost of ${cardLabel}?`,
          answer,
          options: shuffle([answer, ...distractors]),
          cardName: card.name,
          cardImage: card.image_url || card.imageUrl,
        };
      },
      () => {
        if (
          isNonCombatType ||
          typeof card.power !== 'number' ||
          card.power <= 0 ||
          uniquePowers.length < 4
        ) {
          return null;
        }
        const answer = String(card.power);
        const distractors = shuffle(uniquePowers.filter((p) => p !== card.power))
          .slice(0, 3)
          .map(String);
        return {
          prompt: `What is the Power of ${cardLabel}?`,
          answer,
          options: shuffle([answer, ...distractors]),
          cardName: card.name,
          cardImage: card.image_url || card.imageUrl,
        };
      },
      () => {
        if (!card.rarity || uniqueRarities.length < 4) return null;
        const distractors = shuffle(
          uniqueRarities.filter((r) => r !== card.rarity)
        ).slice(0, 3);
        return {
          prompt: `What Rarity is ${cardLabel}?`,
          answer: card.rarity,
          options: shuffle([card.rarity, ...distractors]),
          cardName: card.name,
          cardImage: card.image_url || card.imageUrl,
        };
      },
      () => {
        if (!card.set_code || uniqueSets.length < 4) return null;
        const distractors = shuffle(
          uniqueSets.filter((s) => s !== card.set_code)
        ).slice(0, 3);
        return {
          prompt: `Which Set does ${cardLabel} belong to?`,
          answer: card.set_code,
          options: shuffle([card.set_code, ...distractors]),
          cardName: card.name,
          cardImage: card.image_url || card.imageUrl,
        };
      },
    ];

    for (const makeQ of shuffle(builders)) {
      const q = makeQ();
      if (q) {
        questions.push(q);
        break;
      }
    }
  }

  return questions;
}

export const CardQuizGame: React.FC<MiniGameProps> = ({
  cards,
  onComplete,
  onBack,
}) => {
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    buildQuestions(cards)
  );
  const [qIdx, setQIdx] = useState<number>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const current = useMemo(() => questions[qIdx] ?? null, [questions, qIdx]);

  const restart = useCallback(() => {
    setQuestions(buildQuestions(cards));
    setQIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setIsComplete(false);
  }, [cards]);

  const handleAnswer = (choice: string) => {
    if (!current || selected !== null || isComplete) return;
    setSelected(choice);
    if (choice === current.answer) {
      setCorrectCount((c) => c + 1);
    }
  };

  const handleNext = () => {
    if (qIdx + 1 >= questions.length) {
      setIsComplete(true);
      const computedScore = Math.max(2, Math.min(20, correctCount * 4));
      onComplete({
        gameId: 'card_quiz',
        score: computedScore,
        meta: {
          correctCount,
          total: questions.length,
        },
      });
      return;
    }

    setQIdx((i) => i + 1);
    setSelected(null);
  };

  if (questions.length === 0 || !current) {
    return (
      <div className="mg-placeholder">
        <p style={{ marginBottom: '0.75rem' }}>
          Not enough card metadata loaded to generate a Rules &amp; Lore Quiz.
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
          Quiz Complete: {correctCount} / {questions.length}
        </h3>
        <div
          style={{
            display: 'flex',
            gap: '0.75rem',
            justifyContent: 'center',
            flexWrap: 'wrap',
            marginTop: '1rem',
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

  return (
    <div style={{ maxWidth: '580px', margin: '0 auto', textAlign: 'center' }}>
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
          Question {qIdx + 1} / {questions.length}
        </span>
        <span>Score: {correctCount}</span>
      </div>

      <h3 style={{ margin: '0 0 1rem', fontSize: '1.25rem' }}>{current.prompt}</h3>

      {revealed && current.cardImage && (
        <div
          style={{
            width: '180px',
            aspectRatio: '3 / 4',
            margin: '0 auto 1rem',
            borderRadius: '12px',
            overflow: 'hidden',
            border: '2px solid rgba(251, 191, 36, 0.45)',
          }}
        >
          <img
            src={current.cardImage}
            alt={current.cardName}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        {current.options.map((opt) => {
          const isAnswer = opt === current.answer;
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
              onClick={() => handleAnswer(opt)}
              disabled={revealed}
              className="mg-btn mg-btn-secondary"
              style={{ width: '100%', background: bg, border, padding: '0.75rem' }}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div>
          <p style={{ marginBottom: '0.75rem', fontWeight: 700 }}>
            {selected === current.answer
              ? 'Spot on!'
              : `The correct answer was ${current.answer}.`}
          </p>
          <button
            type="button"
            className="mg-btn"
            style={{ maxWidth: '220px' }}
            onClick={handleNext}
          >
            {qIdx + 1 >= questions.length ? 'Finish Quiz' : 'Next Question →'}
          </button>
        </div>
      )}
    </div>
  );
};

export default CardQuizGame;