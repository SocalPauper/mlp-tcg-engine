import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../App';
import { getApiBaseUrl } from '../../config';
import { MemoryMatchGame } from './MemoryMatchGame';
import { SilhouetteGuessGame } from './SilhouetteGuessGame';
import { CardQuizGame } from './CardQuizGame';
import { CloudsdaleDashGame } from './CloudsdaleDashGame';
import { MiniGameCard, MiniGameId, MiniGameResult } from './types';
import './MiniGames.css';

interface MiniGameDef {
  id: MiniGameId;
  title: string;
  description: string;
  rewardLabel: string;
  estTime: string;
  difficulty: 'Easy' | 'Medium' | 'Mixed';
  silhouetteCover?: boolean;
}

const MINI_GAMES: MiniGameDef[] = [
  {
    id: 'memory_match',
    title: 'Cutie Mark Match',
    description:
      'Flip and pair matching card art from the catalog. Fewer moves earn a bigger Pony Points bonus.',
    rewardLabel: 'Up to 15 pts',
    estTime: '~2 min',
    difficulty: 'Easy',
  },
  {
    id: 'silhouette_guess',
    title: "Who's That Pony?",
    description:
      'Identify a Mane Character or Friend from a zoomed, blurred art clue before the reveal. Build a streak to boost your score.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Medium',
    silhouetteCover: true,
  },
  {
    id: 'card_quiz',
    title: 'Rules & Lore Quiz',
    description:
      'Five rapid-fire G4 lore and fandom trivia questions on a 12-second countdown timer.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Mixed',
  },
  {
    id: 'cloudsdale_dash',
    title: 'Cloudsdale Dash',
    description:
      'Dodge storm clouds and Changelings across 3 sky lanes while grabbing gold rings for bonus points.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Medium',
  },
];

const DAILY_CAP = 100;

function getCardImage(card?: MiniGameCard): string {
  return card?.image_url || card?.imageUrl || '';
}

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
      // Backend route may not be deployed yet
    }
  }, [user]);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Pick a stable slice of cards with images for the header fan and tile covers
  const showcaseArt = useMemo(() => {
    const withArt = cards.filter((c) => Boolean(getCardImage(c)));
    if (withArt.length === 0) return [];
    const step = Math.max(1, Math.floor(withArt.length / 7));
    return [0, 1, 2, 3, 4, 5, 6].map((i) =>
      getCardImage(withArt[(i * step) % withArt.length])
    );
  }, [cards]);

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
            `Earned +${data.pointsAwarded} Pony Points! (${data.dailyEarned} / ${data.dailyCap} today)`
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
        <div className="mg-header-content">
          <span className="mg-eyebrow">Equestria Clash</span>
          <h1>Arcade</h1>
          <p>
            Play quick rounds powered by your live card catalog while waiting in
            queue and earn Pony Points for the shop.
          </p>
        </div>

        {showcaseArt.length >= 3 && (
          <div className="mg-hero-fan" aria-hidden="true">
            <img className="mg-hero-card" src={showcaseArt[0]} alt="" />
            <img className="mg-hero-card" src={showcaseArt[1]} alt="" />
            <img className="mg-hero-card" src={showcaseArt[2]} alt="" />
          </div>
        )}

        <div className="mg-points-panel" aria-live="polite">
          <div className="mg-points-row">
            <span>Daily Cap</span>
            <strong>
              {dailyEarned} / {dailyCap} pts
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
          Playing in <strong>guest mode</strong>. Sign in to save your progress
          and collect <strong>Pony Points</strong>.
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
          {MINI_GAMES.map((game, idx) => {
            const cover = showcaseArt[(idx + 3) % Math.max(1, showcaseArt.length)];
            return (
              <article key={game.id} className="mg-card">
                <div className="mg-card-art-wrap">
                  {cover && (
                    <img
                      src={cover}
                      alt=""
                      className={`mg-card-art ${
                        game.silhouetteCover ? 'mg-card-art-silhouette' : ''
                      }`}
                    />
                  )}
                  <div className="mg-card-art-fade" />
                  <span className="mg-badge">{game.rewardLabel}</span>
                </div>

                <div className="mg-card-body">
                  <div>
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
                      disabled={loadingCards && game.id !== 'card_quiz' && game.id !== 'cloudsdale_dash'}
                      onClick={() => {
                        setRewardBanner(null);
                        setActiveGame(game.id);
                      }}
                    >
                      {loadingCards && game.id !== 'card_quiz' && game.id !== 'cloudsdale_dash'
                        ? 'Loading cards...'
                        : 'Play Now'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mg-active-shell">
          <div className="mg-active-bar">
            <h2 style={{ margin: 0 }}>{selectedDef.title}</h2>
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
          {activeGame === 'cloudsdale_dash' && (
            <CloudsdaleDashGame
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