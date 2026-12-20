import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../App';
import { getApiBaseUrl } from '../../config';
import { MemoryMatchGame } from './MemoryMatchGame';
import { SilhouetteGuessGame } from './SilhouetteGuessGame';
import { CardQuizGame } from './CardQuizGame';
import { MiniGameCard, MiniGameId, MiniGameResult } from './types';
import './MiniGames.css';

interface MiniGameDef {
  id: MiniGameId;
  title: string;
  icon: string;
  description: string;
  rewardLabel: string;
  estTime: string;
  difficulty: 'Easy' | 'Medium' | 'Mixed';
}

const MINI_GAMES: MiniGameDef[] = [
  {
    id: 'memory_match',
    title: 'Cutie Mark Match',
    icon: '🃏',
    description:
      'Flip and pair matching card art from the Equestria Clash catalog. Fewer moves earn a bigger Pony Points bonus.',
    rewardLabel: 'Up to 15 pts',
    estTime: '~2 min',
    difficulty: 'Easy',
  },
  {
    id: 'silhouette_guess',
    title: "Who's That Pony?",
    icon: '🦄',
    description:
      'Identify a Mane Character or Friend from their silhouette or cropped card art. Build a streak to multiply your score.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Medium',
  },
  {
    id: 'card_quiz',
    title: 'Rules & Lore Quiz',
    icon: '📚',
    description:
      'Answer 5 rapid-fire multiple-choice questions generated live from card Elements, Power, Cost, Rarity, and Sets.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~2 min',
    difficulty: 'Mixed',
  },
];

const DAILY_CAP = 100;

export const MiniGamesHub: React.FC = () => {
  const { user, updateUserPoints } = useAuth();
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null);
  const [cards, setCards] = useState<MiniGameCard[]>([]);
  const [loadingCards, setLoadingCards] = useState<boolean>(true);
  const [cardsError, setCardsError] = useState<string | null>(null);

  const [dailyEarned, setDailyEarned] = useState<number>(0);
  const [dailyCap, setDailyCap] = useState<number>(DAILY_CAP);
  const [rewardBanner, setRewardBanner] = useState<string | null>(null);

  const fetchCards = useCallback(async () => {
    setLoadingCards(true);
    setCardsError(null);
    try {
      const apiBase = getApiBaseUrl();
      const res = await fetch(`${apiBase}/api/cards`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list: MiniGameCard[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.cards)
        ? data.cards
        : [];
      setCards(list);
    } catch {
      setCardsError('Could not load card catalog for mini-games.');
    } finally {
      setLoadingCards(false);
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    if (!user) return;
    try {
      const apiBase = getApiBaseUrl();
      const token = localStorage.getItem('token');
      const res = await fetch(`${apiBase}/api/minigames/status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.dailyEarned === 'number') setDailyEarned(data.dailyEarned);
      if (typeof data.dailyCap === 'number') setDailyCap(data.dailyCap);
    } catch {
      // Backend route may not be deployed yet — stay silent in dev
    }
  }, [user]);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleGameComplete = useCallback(
    async (result: MiniGameResult) => {
      if (!user) {
        setRewardBanner(
          `Great run! You scored ${result.score} pts. Sign in to save Pony Points!`
        );
        return;
      }

      try {
        const apiBase = getApiBaseUrl();
        const token = localStorage.getItem('token');
        const res = await fetch(`${apiBase}/api/minigames/claim`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(result),
        });

        if (!res.ok) {
          setRewardBanner(
            `Round complete (score: ${result.score})! Rewards endpoint is not live yet.`
          );
          return;
        }

        const data = await res.json();
        if (typeof data.dailyEarned === 'number') setDailyEarned(data.dailyEarned);
        if (typeof data.dailyCap === 'number') setDailyCap(data.dailyCap);
        if (typeof data.newBalance === 'number') {
          updateUserPoints(data.newBalance);
        }

        if (data.pointsAwarded > 0) {
          setRewardBanner(
            `🪙 Earned +${data.pointsAwarded} Pony Points! (${data.dailyEarned} / ${data.dailyCap} today)`
          );
        } else {
          setRewardBanner(
            data.message || 'Round complete! Daily mini-game cap reached.'
          );
        }
      } catch {
        setRewardBanner(
          `Round complete (score: ${result.score})! Could not reach rewards server.`
        );
      }
    },
    [user, updateUserPoints]
  );

  const pct = Math.min(100, Math.round((dailyEarned / Math.max(1, dailyCap)) * 100));
  const selectedDef = MINI_GAMES.find((g) => g.id === activeGame) ?? null;

  const handleBack = () => {
    setActiveGame(null);
    setRewardBanner(null);
  };

  return (
    <section className="mg-hub" aria-label="Equestria Clash Mini-Games Arcade">
      <header className="mg-header">
        <div className="mg-header-title">
          <h1>Equestria Arcade</h1>
          <p>
            Quick card-powered mini-games while waiting in queue — earn Pony
            Points for the Pony Shop.
          </p>
        </div>

        <div className="mg-points-panel" aria-live="polite">
          <div className="mg-points-row">
            <span>Daily Mini-Game Points</span>
            <strong>
              {dailyEarned} / {dailyCap}
            </strong>
          </div>
          <div
            className="mg-progress-track"
            role="progressbar"
            aria-valuenow={dailyEarned}
            aria-valuemin={0}
            aria-valuemax={dailyCap}
          >
            <div className="mg-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </header>

      {!user && (
        <div className="mg-auth-banner" role="status">
          You can play in <strong>guest mode</strong> right now. Sign in to save
          your daily progress and earn <strong>Pony Points</strong>!
        </div>
      )}

      {rewardBanner && (
        <div className="mg-auth-banner" role="status">
          {rewardBanner}
        </div>
      )}

      {cardsError && (
        <div className="mg-auth-banner" role="alert">
          {cardsError}{' '}
          <button
            type="button"
            className="mg-btn mg-btn-secondary"
            style={{ marginLeft: '0.5rem', padding: '0.25rem 0.65rem' }}
            onClick={fetchCards}
          >
            Retry
          </button>
        </div>
      )}

      {!selectedDef ? (
        <div className="mg-grid">
          {MINI_GAMES.map((game) => (
            <article key={game.id} className="mg-card">
              <div>
                <div className="mg-card-top">
                  <span className="mg-icon" aria-hidden="true">
                    {game.icon}
                  </span>
                  <span className="mg-badge">{game.rewardLabel}</span>
                </div>
                <h2>{game.title}</h2>
                <p>{game.description}</p>
              </div>

              <div>
                <div className="mg-card-meta">
                  <span>{game.estTime}</span>
                  <span>{game.difficulty}</span>
                </div>
                <button
                  type="button"
                  className="mg-btn"
                  disabled={loadingCards}
                  onClick={() => {
                    setRewardBanner(null);
                    setActiveGame(game.id);
                  }}
                >
                  {loadingCards ? 'Loading cards...' : `Play ${game.title}`}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mg-active-shell">
          <div className="mg-active-bar">
            <h2 style={{ margin: 0 }}>
              {selectedDef.icon} {selectedDef.title}
            </h2>
            <button
              type="button"
              className="mg-btn mg-btn-secondary"
              onClick={handleBack}
            >
              ← Back to Arcade
            </button>
          </div>

          {activeGame === 'memory_match' && (
            <MemoryMatchGame
              cards={cards}
              onComplete={handleGameComplete}
              onBack={handleBack}
            />
          )}
          {activeGame === 'silhouette_guess' && (
            <SilhouetteGuessGame
              cards={cards}
              onComplete={handleGameComplete}
              onBack={handleBack}
            />
          )}
          {activeGame === 'card_quiz' && (
            <CardQuizGame
              cards={cards}
              onComplete={handleGameComplete}
              onBack={handleBack}
            />
          )}
        </div>
      )}
    </section>
  );
};

export default MiniGamesHub;
