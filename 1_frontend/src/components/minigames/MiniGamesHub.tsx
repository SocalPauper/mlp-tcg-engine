import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../App';
import { getApiBaseUrl } from '../../config';
import { MemoryMatchGame } from './MemoryMatchGame';
import { SilhouetteGuessGame } from './SilhouetteGuessGame';
import { CardQuizGame } from './CardQuizGame';
import { CloudsdaleDashGame } from './CloudsdaleDashGame';
import { SweetAppleCatchGame } from './SweetAppleCatchGame';
import { SpikeBubblePopGame } from './SpikeBubblePopGame';
import { MiniGameCard, MiniGameId, MiniGameResult } from './types';
import './MiniGames.css';

import djPon3Img from './assets/dj-pon3.webp';
import cabinetMemoryImg from './assets/cabinet-memory.webp';
import cabinetSilhouetteImg from './assets/cabinet-silhouette.webp';
import cabinetQuizImg from './assets/cabinet-quiz.webp';
import cabinetCloudsdaleImg from './assets/cabinet-cloudsdale.webp';
import cabinetAppleHarvestImg from './assets/cabinet-sweet-apple-catch.webp';
import spikeBubbleCabinet from './assets/cabinet-spike-bubble.webp';

interface MiniGameDef {
  id: MiniGameId;
  title: string;
  description: string;
  rewardLabel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Mixed';
  genre: string;
  cover: string;
  accent: string;
  cabinetClass: string;
}

interface LeaderEntry {
  gameId: string;
  score: number;
  username: string;
  playedAt?: string;
}

const MINI_GAMES: MiniGameDef[] = [
  {
    id: 'sweet_apple_catch',
    title: 'Sweet Apple Harvest',
    description:
      'Catch falling apples & muffins with the Mane 6 + Muffins! 7 playable ponies with unique perks.',
    rewardLabel: 'Up to 25 pts',
    difficulty: 'Medium',
    genre: 'Agility',
    cover: cabinetAppleHarvestImg,
    accent: '#f59e0b',
    cabinetClass: 'mg-cab-apple',
  },
  {
    id: 'cloudsdale_dash',
    title: 'Cloudsdale Dash',
    description:
      '6-stage sky campaign! Gather Cutie Marks for Sonic Rainbooms, rescue the Mane 6, and battle bosses.',
    rewardLabel: 'Up to 30 pts',
    difficulty: 'Hard',
    genre: 'Flight',
    cover: cabinetCloudsdaleImg,
    accent: '#38bdf8',
    cabinetClass: 'mg-cab-cyan',
  },
  {
    id: 'spike_bubble_pop',
    title: "Spike's Bubble Pop",
    description:
      'Aim Spike’s bubble cannon, bounce Cutie Marks off the walls, match 3+, and drop hanging clusters.',
    rewardLabel: 'Up to 20 pts',
    difficulty: 'Medium',
    genre: 'Puzzle',
    cover: spikeBubbleCabinet,
    accent: '#4ade80',
    cabinetClass: 'mg-cab-emerald',
  },
  {
    id: 'memory_match',
    title: 'Cutie Mark Match',
    description:
      'Flip and pair matching card art from the catalog. Fewer moves earn a bigger Pony Points bonus.',
    rewardLabel: 'Up to 15 pts',
    difficulty: 'Easy',
    genre: 'Memory',
    cover: cabinetMemoryImg,
    accent: '#a855f7',
    cabinetClass: 'mg-cab-purple',
  },
  {
    id: 'silhouette_guess',
    title: "Who's That Pony?",
    description:
      'Identify a Mane Character or Friend from a zoomed, blurred art clue before the reveal.',
    rewardLabel: 'Up to 20 pts',
    difficulty: 'Medium',
    genre: 'Trivia',
    cover: cabinetSilhouetteImg,
    accent: '#ec4899',
    cabinetClass: 'mg-cab-magenta',
  },
  {
    id: 'card_quiz',
    title: 'Rules & Lore Quiz',
    description:
      'Endless G4 lore and fandom trivia questions on a 12-second countdown timer. Three strikes and you are out!',
    rewardLabel: 'Up to 20 pts',
    difficulty: 'Mixed',
    genre: 'Knowledge',
    cover: cabinetQuizImg,
    accent: '#fbbf24',
    cabinetClass: 'mg-cab-gold',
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
  const [leaders, setLeaders] = useState<LeaderEntry[]>([]);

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

  const fetchLeaderboard = useCallback(async () => {
    try {
      const apiBase = getApiBaseUrl();
      const res = await fetch(`${apiBase}/api/minigames/leaderboard`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.leaders)) setLeaders(data.leaders);
    } catch {
      // Backend route may not be deployed yet
    }
  }, []);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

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
          let msg = `Round complete (score: ${result.score})! Could not claim reward.`;
          try {
            const errBody = await res.json();
            if (errBody?.message) msg = errBody.message;
          } catch {
            // ignore non-JSON error body
          }
          setRewardBanner(msg);
          return;
        }

        const data = await res.json();
        if (typeof data.dailyEarned === 'number') setDailyEarned(data.dailyEarned);
        if (typeof data.dailyCap === 'number') setDailyCap(data.dailyCap);
        if (typeof data.newBalance === 'number') {
          updateUserPoints(data.newBalance);
        }
        fetchLeaderboard();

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
    [user, updateUserPoints, fetchLeaderboard]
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
        <div className="mg-dj-wrap" aria-hidden="true">
          <img src={djPon3Img} alt="" className="mg-dj-mascot" />
        </div>

        <div className="mg-header-content">
          <span className="mg-eyebrow">Equestria Clash Arcade, Brought to you by DJ Pon-3</span>
          <h1 className="mg-neon-title">DJ Pon-3 Arcade</h1>
          <p>Free play • Pick a cabinet and earn Pony Points!</p>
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

        <div className="mg-leaderboard-panel" aria-label="Arcade High Scores">
          <div className="mg-lb-title">🏆 High Scores</div>
          <div className="mg-lb-list">
            {MINI_GAMES.map((g) => {
              const topFive = leaders
                .filter((l) => l.gameId === g.id)
                .sort((a, b) => b.score - a.score)
                .slice(0, 5);

              return (
                <div key={g.id} className="mg-lb-game-block">
                  <div className="mg-lb-game-title">{g.title}</div>
                  {topFive.length === 0 ? (
                    <div className="mg-lb-row">
                      <span className="mg-lb-empty">—</span>
                    </div>
                  ) : (
                    topFive.map((entry, idx) => (
                      <div key={`${g.id}-${entry.username}-${idx}`} className="mg-lb-row">
                        <span className="mg-lb-name">
                          #{idx + 1} {entry.username}
                        </span>
                        <strong className="mg-lb-score">{entry.score}</strong>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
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
        <div className="mg-cabinet-row">
          {MINI_GAMES.map((game) => {
            const isLoadingThis =
              loadingCards &&
              game.id !== 'card_quiz' &&
              game.id !== 'cloudsdale_dash' &&
              game.id !== 'sweet_apple_catch' &&
              game.id !== 'spike_bubble_pop';

            return (
              <div
                key={game.id}
                className={`mg-cab-slot ${game.cabinetClass}`}
                style={{ '--cab-accent': game.accent } as React.CSSProperties}
              >
                {/* Floating Reward Pill above cabinet */}
                <span className="mg-cab-pill">{game.rewardLabel}</span>

                {/* Upright Standing Arcade Cabinet */}
                <article className="mg-cab-unit">
                  {/* Illuminated Marquee */}
                  <div className="mg-cab-marquee">
                    <span className="mg-cab-marquee-title">{game.title}</span>
                  </div>

                  {/* Speaker Grilles */}
                  <div className="mg-cab-speakers" aria-hidden="true">
                    <span />
                    <span />
                  </div>

                  {/* Recessed CRT Screen */}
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

                  {/* 3D-Style Control Deck */}
                  <div className="mg-cab-deck" aria-hidden="true">
                    <div className="mg-joystick">
                      <span className="mg-joy-ball" />
                      <span className="mg-joy-shaft" />
                    </div>
                    <div className="mg-arc-btns">
                      <span className="mg-arc-btn" />
                      <span className="mg-arc-btn" />
                      <span className="mg-arc-btn" />
                      <span className="mg-arc-btn" />
                    </div>
                  </div>

                  {/* Lower Cabinet Body with Coin Door */}
                  <div className="mg-cab-body" aria-hidden="true">
                    <div className="mg-coin-door">
                      <div className="mg-coin-slots">
                        <span className="mg-coin-slot-led" />
                        <span className="mg-coin-slot-led" />
                      </div>
                      <div className="mg-coin-returns">
                        <span />
                        <span />
                      </div>
                    </div>
                  </div>
                </article>

                {/* Meta Strip + Play Button below cabinet */}
                <div className="mg-cab-meta-strip">
                  {game.difficulty} • {game.genre}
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
          {activeGame === 'sweet_apple_catch' && (
            <SweetAppleCatchGame
              cards={cards}
              onComplete={handleGameComplete}
              onBack={handleBack}
            />
          )}
          {activeGame === 'spike_bubble_pop' && (
            <SpikeBubblePopGame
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