import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MiniGameProps } from './types';
import { QUIZ_BANK, CuratedQuestion } from './quizBank';

const TOTAL_QUESTIONS = 5;
const SECONDS_PER_QUESTION = 12;

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface RoundQuestion extends CuratedQuestion {
  shuffledOptions: string[];
}

function buildRound(): RoundQuestion[] {
  return shuffle(QUIZ_BANK)
    .slice(0, Math.min(TOTAL_QUESTIONS, QUIZ_BANK.length))
    .map((q) => ({
      ...q,
      shuffledOptions: shuffle([...q.options]),
    }));
}

export const CardQuizGame: React.FC<MiniGameProps> = ({ onComplete, onBack }) => {
  const [questions, setQuestions] = useState<RoundQuestion[]>(() => buildRound());
  const [qIdx, setQIdx] = useState<number>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(SECONDS_PER_QUESTION);
  const [timedOut, setTimedOut] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const current = useMemo(() => questions[qIdx] ?? null, [questions, qIdx]);

  useEffect(() => {
    if (selected !== null || isComplete || !current) return;

    if (timeLeft <= 0) {
      setTimedOut(true);
      setSelected('__TIMEOUT__');
      return;
    }

    const timer = window.setTimeout(() => {
      setTimeLeft((t) => t - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [timeLeft, selected, isComplete, current]);

  const restart = useCallback(() => {
    setQuestions(buildRound());
    setQIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setTimeLeft(SECONDS_PER_QUESTION);
    setTimedOut(false);
    setIsComplete(false);
  }, []);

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
    setTimeLeft(SECONDS_PER_QUESTION);
    setTimedOut(false);
  };

  if (questions.length === 0 || !current) {
    return (
      <div className="mg-placeholder">
        <p style={{ marginBottom: '0.75rem' }}>No lore questions available right now.</p>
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
  const pct = Math.max(0, Math.round((timeLeft / SECONDS_PER_QUESTION) * 100));

  return (
    <div style={{ maxWidth: '580px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.75rem',
        }}
      >
        <span>
          Question {qIdx + 1} / {questions.length}
        </span>
        <span>Score: {correctCount}</span>
      </div>

      {/* Countdown Timer Bar */}
      <div style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.85rem',
            fontWeight: 700,
            color:
              timedOut || timeLeft <= 4
                ? '#f87171'
                : 'var(--text-secondary, #cbd5e1)',
            marginBottom: '0.25rem',
          }}
        >
          <span>{timedOut ? "Time's up!" : `Time left: ${timeLeft}s`}</span>
        </div>
        <div className="mg-progress-track">
          <div
            className="mg-progress-fill"
            style={{
              width: `${pct}%`,
              background: timedOut || timeLeft <= 4 ? '#ef4444' : undefined,
              transition: 'width 0.9s linear',
            }}
          />
        </div>
      </div>

      <h3 style={{ margin: '0 0 1.25rem', fontSize: '1.25rem' }}>{current.prompt}</h3>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        {current.shuffledOptions.map((opt) => {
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
          <p style={{ marginBottom: '0.5rem', fontWeight: 700 }}>
            {timedOut
              ? `Out of time! The answer was ${current.answer}.`
              : selected === current.answer
              ? 'Spot on!'
              : `The correct answer was ${current.answer}.`}
          </p>
          {current.explanation && (
            <p
              style={{
                marginTop: 0,
                marginBottom: '0.85rem',
                fontSize: '0.9rem',
                color: 'var(--text-secondary, #cbd5e1)',
              }}
            >
              {current.explanation}
            </p>
          )}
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