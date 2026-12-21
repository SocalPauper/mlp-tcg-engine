import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MiniGameProps } from './types';
import { QUIZ_BANK, CuratedQuestion } from './quizBank';
import { arcadeAudio } from './arcadeAudio';

const SECONDS_PER_QUESTION = 12;
const MAX_WRONG = 3;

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

function buildDeck(): RoundQuestion[] {
  return shuffle(QUIZ_BANK).map((q) => ({
    ...q,
    shuffledOptions: shuffle([...q.options]),
  }));
}

export const CardQuizGame: React.FC<MiniGameProps> = ({ onComplete, onBack }) => {
  const [deck, setDeck] = useState<RoundQuestion[]>(() => buildDeck());
  const [qIdx, setQIdx] = useState<number>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(SECONDS_PER_QUESTION);
  const [timedOut, setTimedOut] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());

  const current = useMemo(() => deck[qIdx] ?? null, [deck, qIdx]);

  useEffect(() => {
    arcadeAudio.startMusic('quiz');
    return () => {
      arcadeAudio.stopMusic();
    };
  }, []);

  const toggleSound = useCallback(() => {
    arcadeAudio.unlock();
    setMuted(arcadeAudio.toggleMute());
  }, []);

  useEffect(() => {
    if (selected !== null || isComplete || !current) return;

    if (timeLeft <= 0) {
      setTimedOut(true);
      setSelected('__TIMEOUT__');
      setWrongCount((w) => w + 1);
      setStreak(0);
      arcadeAudio.sfxWrong();
      return;
    }

    const timer = window.setTimeout(() => {
      setTimeLeft((t) => t - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [timeLeft, selected, isComplete, current]);

  const restart = useCallback(() => {
    setDeck(buildDeck());
    setQIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setWrongCount(0);
    setStreak(0);
    setBestStreak(0);
    setTimeLeft(SECONDS_PER_QUESTION);
    setTimedOut(false);
    setIsComplete(false);
    arcadeAudio.startMusic('quiz');
  }, []);

  const handleAnswer = (choice: string) => {
    if (!current || selected !== null || isComplete) return;
    arcadeAudio.unlock();
    setSelected(choice);

    if (choice === current.answer) {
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
        gameId: 'card_quiz',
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

    if (qIdx + 1 >= deck.length) {
      setDeck(buildDeck());
      setQIdx(0);
    } else {
      setQIdx((i) => i + 1);
    }
    setSelected(null);
    setTimeLeft(SECONDS_PER_QUESTION);
    setTimedOut(false);
  };

  if (deck.length === 0 || !current) {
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
      <div className="mg-placeholder" style={{ textAlign: 'center', padding: '1.5rem 1rem' }}>
        <h3 style={{ marginTop: 0, fontSize: '1.5rem', color: '#fde047' }}>
          Quiz Over! Score: {correctCount}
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
  const pct = Math.max(0, Math.round((timeLeft / SECONDS_PER_QUESTION) * 100));
  const livesLeft = Math.max(0, MAX_WRONG - wrongCount);

  return (
    <div style={{ maxWidth: '580px', margin: '0 auto', textAlign: 'center' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
          marginBottom: '0.75rem',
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
            {wrongCount >= MAX_WRONG ? 'Finish Quiz' : 'Next Question →'}
          </button>
        </div>
      )}
    </div>
  );
};

export default CardQuizGame;