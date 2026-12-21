import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../App';
import { getApiBaseUrl } from '../../config';
import { MemoryMatchGame } from './MemoryMatchGame';
import { SilhouetteGuessGame } from './SilhouetteGuessGame';
import { CardQuizGame } from './CardQuizGame';
import { CloudsdaleDashGame } from './CloudsdaleDashGame';
import { MiniGameCard, MiniGameId, MiniGameResult } from './types';
import './MiniGames.css';

import djPon3Img from './assets/dj-pon3.webp';
import cabinetMemoryImg from './assets/cabinet-memory.webp';
import cabinetSilhouetteImg from './assets/cabinet-silhouette.webp';
import cabinetQuizImg from './assets/cabinet-quiz.webp';
import cabinetCloudsdaleImg from './assets/cabinet-cloudsdale.webp';

interface MiniGameDef {
  id: MiniGameId;
  title: string;
  description: string;
  rewardLabel: string;
  estTime: string;
  difficulty: 'Easy' | 'Medium' | 'Mixed';
  cover: string;
  accent: string;
  cabinetClass: string;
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
    cover: cabinetMemoryImg,
    accent: '#a855f7',
    cabinetClass: 'mg-cab-purple',
  },
  {
    id: 'silhouette_guess',
    title: "Who's That Pony?",
    description:
      'Identify a Mane Character or Friend from a zoomed, blurred art clue before the reveal. Build a streak to boost your score.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Medium',
    cover: cabinetSilhouetteImg,
    accent: '#ec4899',
    cabinetClass: 'mg-cab-magenta',
  },
  {
    id: 'card_quiz',
    title: 'Rules & Lore Quiz',
    description:
      'Five rapid-fire G4 lore and fandom trivia questions on a 12-second countdown timer.',
    rewardLabel: 'Up to 20 pts',
    estTime: '~1 min',
    difficulty: 'Mixed',
    cover: cabinetQuizImg,
    accent: '#f59e0b',
    cabinetClass: 'mg-cab-gold',
  },
  {
    id: 'cloudsdale_dash',
    title: 'Cloudsdale Dash',
    description:
      '6-stage sky campaign! Gather Cutie Marks for Sonic Rainbooms, rescue the Mane 6 for perks, and battle bosses.',
    rewardLabel: 'Up to 30 pts',
    estTime: '~3 min',
    difficulty: 'Medium',
    cover: cabinetCloudsdaleImg,
    accent: '#38bdf8',
    cabinetClass: 'mg-cab-cyan',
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
      // Backend route may not be deployed yet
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
          <span className="mg-eyebrow">Equestria Clash • Vinyl Scratch Room</span>
          <h1 className="mg-neon-title">DJ Pon-3 Arcade</h1>
          <p>
            Pick a cabinet, drop a coin, and earn Pony Points while waiting in
            queue.
          </p>
          <div className="mg-eq-bars" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="mg-dj-wrap" aria-hidden="true">
          <img
            src={djPon3Img}
            alt=""
            className="mg-dj-mascot"
          />
        </div>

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
        <div className="mg-cabinet-grid">
          {MINI_GAMES.map((game) => {
            const isLoadingThis =
              loadingCards &&
              game.id !== 'card_quiz' &&
              game.id !== 'cloudsdale_dash';

            return (
              <article
                key={game.id}
                className={`mg-cabinet ${game.cabinetClass}`}
                style={{ '--cab-accent': game.accent } as React.CSSProperties}
              >
                {/* Top Glowing Marquee */}
                <div className="mg-cab-marquee">
                  <span className="mg-cab-marquee-title">{game.title}</span>
                  <span className="mg-cab-badge">{game.rewardLabel}</span>
                </div>

                {/* Recessed CRT Screen Bezel */}
                <div className="mg-cab-bezel">
                  <div className="mg-cab-screen">
                    <img
                      src={game.cover}
                      alt={game.title}
                      className="mg-cab-screen-art"
                    />
                    <div className="mg-cab-scanlines" aria-hidden="true" />
                    <div className="mg-cab-glare" aria-hidden="true" />
                  </div>
                </div>

                {/* Info Plate */}
                <div className="mg-cab-info">
                  <p>{game.description}</p>
                  <div className="mg-cab-meta">
                    <span>{game.estTime}</span>
                    <span>{game.difficulty}</span>
                  </div>
                </div>

                {/* Tilted Control Deck */}
                <div className="mg-cab-deck">
                  <div className="mg-cab-controls" aria-hidden="true">
                    <div className="mg-joystick">
                      <span className="mg-joy-shaft" />
                      <span className="mg-joy-ball" />
                    </div>
                    <div className="mg-arc-btns">
                      <span className="mg-arc-btn" />
                      <span className="mg-arc-btn" />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mg-cab-play-btn"
                    disabled={isLoadingThis}
                    onClick={() => {
                      setRewardBanner(null);
                      setActiveGame(game.id);
                    }}
                  >
                    {isLoadingThis ? 'LOADING...' : 'PLAY NOW'}
                  </button>
                </div>

                {/* Coin Slot Footer */}
                <div className="mg-cab-footer" aria-hidden="true">
                  <span className="mg-coin-slot">
                    <span className="mg-coin-led" />
                    25¢
                  </span>
                  <span className="mg-coin-slot">
                    <span className="mg-coin-led" />
                    1P
                  </span>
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