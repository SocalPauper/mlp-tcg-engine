import React, { useState, useEffect } from 'react';
import './SiteTourModal.css';

interface SiteTourModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab?: (tab: string) => void;
  isGuest?: boolean;
}

interface TourStep {
  badge: string;
  title: string;
  description: string;
  accountBenefit: string;
  targetTab?: string;
  targetLabel?: string;
  renderPreview: () => React.ReactNode;
}

const TOUR_STEPS: TourStep[] = [
  {
    badge: 'Step 1 of 6 • Platform Overview',
    title: '🦄 Welcome to Equestria Clash!',
    description:
      'Equestria Clash is your browser hub for playing, deckbuilding, and collecting the Kayou My Little Pony TCG. Guests can jump straight into Starter Deck matches with zero setup—or sign up for a free account to unlock custom decks, collection tracking, Pony Points, and Ranked play.',
    accountBenefit:
      '📜 Looking for card-by-card combat & phase rules? Click the Rules tab in the top navigation bar anytime!',
    targetTab: 'hub',
    targetLabel: 'Explore Main Hub',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-topbar">
          <span className="tour-mock-pill highlight">🏠 Main Hub</span>
          <span className="tour-mock-pill">🐴 The Stable</span>
          <span className="tour-mock-pill">📒 Binder</span>
          <span className="tour-mock-pill">🛍️ Pony Shop</span>
          <span className="tour-mock-pill">📊 Current Meta</span>
          <span className="tour-mock-pill">🏆 Standings</span>
          <span className="tour-mock-pill">📜 Rules</span>
        </div>
        <div className="tour-mock-grid">
          <div className="tour-mock-box">
            <span className="tour-mock-label">Guest Mode</span>
            <span className="tour-mock-value">Instant Starter Duels</span>
            <span className="tour-mock-sub">
              Play any of the 6 Mane 6 starter decks immediately in Quick Play or Open Lobbies.
            </span>
          </div>
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">Free Account Perks</span>
            <span className="tour-mock-value">Custom Decks + Rewards</span>
            <span className="tour-mock-sub">
              Save custom builds, track owned chase cards, earn Pony Points, and climb Ranked!
            </span>
          </div>
        </div>
      </div>
    ),
  },
  {
    badge: 'Step 2 of 6 • Main Hub',
    title: '⚔️ Starting & Joining Games',
    description:
      'Everything starts on the Main Hub. Use ⚡ Quick Play for instant Mane 6 starter duels, queue into Casual or Ranked matchmaking, join any open room in Live Matches & Lobbies, or host your own public or password-protected lobby for friends.',
    accountBenefit:
      '💬 Verified accounts over age 13 also unlock live Equestrian Community Chat right beside the lobby panel!',
    targetTab: 'hub',
    targetLabel: 'Go to Main Hub',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-grid">
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">⚡ Quick Play &amp; Queues</span>
            <span className="tour-mock-value">1-Click Matchmaking</span>
            <span className="tour-mock-sub">
              Pick a Mane 6 starter or your active custom deck and get paired automatically.
            </span>
          </div>
          <div className="tour-mock-box">
            <span className="tour-mock-label">🔐 Custom &amp; Private Lobbies</span>
            <span className="tour-mock-value">Room Code + Password Support</span>
            <span className="tour-mock-sub">
              Share your 6-letter Room Code (e.g. AB12CD), set a password, or allow spectators.
            </span>
          </div>
        </div>
      </div>
    ),
  },
  {
    badge: 'Step 3 of 6 • The Stable',
    title: '🐴 Custom Deck Building in The Stable',
    description:
      'Head to The Stable to inspect the 6 official Mane 6 Starter Decks or brew your own custom strategies. Select your Mane Character leader, Story Deck, Scene Deck, and Main Deck with live card filtering and deck validation.',
    accountBenefit:
      '✨ Signing up lets you save multiple custom decks to your profile and switch between them before any duel.',
    targetTab: 'stable',
    targetLabel: 'Open The Stable',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-topbar" style={{ justifyContent: 'center' }}>
          <span className="tour-mock-pill highlight">✨ Magic</span>
          <span className="tour-mock-pill">⚡ Loyalty</span>
          <span className="tour-mock-pill">🍎 Honesty</span>
          <span className="tour-mock-pill">💎 Generosity</span>
          <span className="tour-mock-pill">🦋 Kindness</span>
          <span className="tour-mock-pill">🎈 Laughter</span>
        </div>
        <div className="tour-mock-grid">
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">6 Official Starter Decks</span>
            <span className="tour-mock-value">Ready Out of the Box</span>
            <span className="tour-mock-sub">
              View every card inside the Mane 6 starters or clone them as a base for your own brew.
            </span>
          </div>
          <div className="tour-mock-box">
            <span className="tour-mock-label">Custom Deck Builder</span>
            <span className="tour-mock-value">Leader • Stories • Scenes • Main</span>
            <span className="tour-mock-sub">
              Filter by element, cost, or card type with automatic legality checks before saving.
            </span>
          </div>
        </div>
      </div>
    ),
  },
  {
    badge: 'Step 4 of 6 • Collection Binder',
    title: '📒 Your Digital Collection Binder',
    description:
      'Browse the complete Kayou MLP TCG card pool organized by set, element, and rarity. All standard Commons, Uncommons, Rares, and SPRs are free to build with right away, while special chase cards and alt-arts track your unlocked copies.',
    accountBenefit:
      '🔒 Sign in to sync your collection counts, spot missing chase cards, and mark wishlist targets!',
    targetTab: 'collection',
    targetLabel: 'Open Binder',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-grid">
          <div className="tour-mock-box">
            <span className="tour-mock-label">Free Core Pool</span>
            <span className="tour-mock-value">C / U / R / SPR Unlocked</span>
            <span className="tour-mock-sub">
              Every standard card is immediately available for deckbuilding so new duelists are never locked out.
            </span>
          </div>
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">Chase &amp; Wishlist Tracking</span>
            <span className="tour-mock-value">Owned Copy Counters</span>
            <span className="tour-mock-sub">
              Signed-in collectors see exact owned quantities for special variants and secret rares.
            </span>
          </div>
        </div>
      </div>
    ),
  },
  {
    badge: 'Step 5 of 6 • Pony Shop & Rewards',
    title: '🛍️ Earning & Spending Pony Points',
    description:
      'Every completed public match (Quick Play, Casual, or Ranked) awards Pony Points—with extra bonuses for your First Win of the Day and consecutive win streaks! Visit the Pony Shop to spend your earned points on chase and wishlist cards.',
    accountBenefit:
      '🎁 Create an account so your match rewards and unlocked Pony Shop cards save permanently to your profile.',
    targetTab: 'shop',
    targetLabel: 'Visit Pony Shop',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-grid">
          <div className="tour-mock-box">
            <span className="tour-mock-label">Match Payouts</span>
            <span className="tour-mock-value">+25 to +65 Pts / Win</span>
            <span className="tour-mock-sub">
              Earn points in Quick Play, Casual, and Ranked—plus daily First-Win and streak bonuses!
            </span>
          </div>
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">🛍️ Pony Shop Catalog</span>
            <span className="tour-mock-value">Unlock Chase Cards</span>
            <span className="tour-mock-sub">
              Redeem your Pony Points directly for high-rarity cards to slot into your Stable decks.
            </span>
          </div>
        </div>
      </div>
    ),
  },
  {
    badge: 'Step 6 of 6 • Meta, Ladder & Community',
    title: '🏆 Ranked Standings, Current Meta & Fan Page',
    description:
      'Check Current Meta to copy community-shared decks into your Stable, complete 5 Ranked placement matches to earn your Equestrian Tier on Standings, and visit the Fan Page for community spotlights and updates.',
    accountBenefit:
      '🚀 Ready to duel? Jump into the Main Hub or sign up in the top-right corner to start earning rewards!',
    targetTab: 'standings',
    targetLabel: 'View Standings',
    renderPreview: () => (
      <div className="site-tour-preview-stage">
        <div className="tour-mock-grid">
          <div className="tour-mock-box callout">
            <span className="tour-mock-label">🏆 Season 1 Ranked</span>
            <span className="tour-mock-value">5 Placement Matches</span>
            <span className="tour-mock-sub">
              Calibrate your rating and climb the live Equestrian leaderboard on Standings.
            </span>
          </div>
          <div className="tour-mock-box">
            <span className="tour-mock-label">📊 Current Meta &amp; Fan Page</span>
            <span className="tour-mock-value">Deck Copying &amp; News</span>
            <span className="tour-mock-sub">
              Inspect community builds in Current Meta or browse showcases on the Fan Page anytime.
            </span>
          </div>
        </div>
      </div>
    ),
  },
];

export default function SiteTourModal({
  isOpen,
  onClose,
  onNavigateTab,
  isGuest = true,
}: SiteTourModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStepIdx(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const step = TOUR_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  const handleGoToTab = () => {
    if (step.targetTab && onNavigateTab) {
      onNavigateTab(step.targetTab);
    }
    onClose();
  };

  return (
    <div className="site-tour-backdrop" onClick={onClose}>
      <div className="site-tour-card" onClick={(e) => e.stopPropagation()}>
        <div className="site-tour-top">
          <span className="site-tour-badge">{step.badge}</span>
          <button type="button" className="site-tour-close" onClick={onClose}>
            ✕ Skip Tour
          </button>
        </div>

        <h2 className="site-tour-title">{step.title}</h2>

        {step.renderPreview()}

        <p className="site-tour-body">{step.description}</p>

        <div className="site-tour-tip">
          {step.accountBenefit}
          {isGuest && stepIdx === 0
            ? ' (Click Login / Sign Up in the header to create a free account!)'
            : ''}
        </div>

        <div className="site-tour-footer">
          <div className="site-tour-dots" role="tablist" aria-label="Tour steps">
            {TOUR_STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                className={`site-tour-dot ${i === stepIdx ? 'active' : ''}`}
                onClick={() => setStepIdx(i)}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>

          <div className="site-tour-actions">
            {!isFirst && (
              <button
                type="button"
                className="site-tour-btn secondary"
                onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
              >
                ← Back
              </button>
            )}

            {step.targetTab && onNavigateTab && (
              <button
                type="button"
                className="site-tour-btn goto"
                onClick={handleGoToTab}
              >
                {step.targetLabel || 'Go There'}
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                className="site-tour-btn primary"
                onClick={() => setStepIdx((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1))}
              >
                Next →
              </button>
            ) : (
              <button type="button" className="site-tour-btn primary" onClick={onClose}>
                ✨ Finish Tour
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}