import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import './MiniGames.css';

export type MiniGameId = 'memory_match' | 'silhouette_guess' | 'card_quiz';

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
  const { user } = useAuth();
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null);

  // Local placeholder until GET /api/minigames/status is wired up
  const [dailyEarned] = useState<number>(0);

  const pct = Math.min(100, Math.round((dailyEarned / DAILY_CAP) * 100));
  const selectedDef = MINI_GAMES.find((g) => g.id === activeGame) ?? null;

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
              {dailyEarned} / {DAILY_CAP}
            </strong>
          </div>
          <div
            className="mg-progress-track"
            role="progressbar"
            aria-valuenow={dailyEarned}
            aria-valuemin={0}
            aria-valuemax={DAILY_CAP}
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
                  onClick={() => setActiveGame(game.id)}
                >
                  Play {game.title}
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
              onClick={() => setActiveGame(null)}
            >
              ← Back to Arcade
            </button>
          </div>

          <div className="mg-placeholder">
            <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>
              <strong>{selectedDef.title}</strong> shell is ready.
            </p>
            <p style={{ margin: 0 }}>
              Next step: plug in the live game component powered by{' '}
              <code>/api/cards</code> and <code>POST /api/minigames/claim</code>.
            </p>
          </div>
        </div>
      )}
    </section>
  );
};

export default MiniGamesHub;