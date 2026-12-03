import React, { useState } from 'react';
import { useAuth } from '../App';
import { API_BASE_URL } from '../config';
import './Navbar.css';

export type PonyThemeId =
  | 'royal'
  | 'twilight'
  | 'rainbow'
  | 'applejack'
  | 'rarity'
  | 'fluttershy'
  | 'pinkie';

export type ContrastModeId = 'standard' | 'uniform' | 'light' | 'dark';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onOpenAuth: () => void;
  onOpenTutorial: () => void;
  ponyTheme: PonyThemeId;
  setPonyTheme: (theme: PonyThemeId) => void;
  contrastMode: ContrastModeId;
  setContrastMode: (mode: ContrastModeId) => void;
}

const PONY_THEME_OPTIONS: { id: PonyThemeId; label: string }[] = [
  { id: 'royal', label: '👑 Royal Equestria' },
  { id: 'twilight', label: '🔮 Twilight Sparkle' },
  { id: 'rainbow', label: '🌈 Rainbow Dash' },
  { id: 'applejack', label: '🍎 Applejack' },
  { id: 'rarity', label: '💎 Rarity' },
  { id: 'fluttershy', label: '🦋 Fluttershy' },
  { id: 'pinkie', label: '🎈 Pinkie Pie' },
];

const CONTRAST_MODE_OPTIONS: { id: ContrastModeId; label: string }[] = [
  { id: 'standard', label: '✨ Standard' },
  { id: 'uniform', label: '🫧 Uniform / Low-Glare' },
  { id: 'light', label: '☀️ Light' },
  { id: 'dark', label: '🌙 Dark' },
];

export default function Navbar({
  currentTab,
  setCurrentTab,
  onOpenAuth,
  onOpenTutorial,
  ponyTheme,
  setPonyTheme,
  contrastMode,
  setContrastMode,
}: NavbarProps) {
  const { user, logout } = useAuth();

  // Strictly require isAdmin / is_admin === true (never isVerified or isSafeMode === false)
  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);
  const displayPoints = user?.reward_points !== undefined ? user.reward_points : 500;

  const statusLabel = user?.isVerified ? 'Verified ✓' : user?.isSafeMode ? 'Safe Mode 🔒' : 'Member';
  const statusColor = user?.isVerified ? '#34d399' : user?.isSafeMode ? '#fbbf24' : '#c084fc';

  const [showBugModal, setShowBugModal] = useState(false);
  const [bugCategory, setBugCategory] = useState('UI_UX');
  const [bugSummary, setBugSummary] = useState('');
  const [submittingBug, setSubmittingBug] = useState(false);

  const navItems = [
    { id: 'hub', label: '🏰 Main Hub' },
    { id: 'stable', label: '🐎 The Stable' },
    { id: 'collection', label: '📖 Binder' },
    { id: 'shop', label: '🛍️ Pony Shop' },
    { id: 'community', label: '🌟 Current Meta' },
    { id: 'standings', label: '🏆 Standings' },
    { id: 'fanPage', label: '🎨 Fan Page' },
    { id: 'rules', label: '📜 Rules' },
  ];

  const handleSubmitGlobalBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugSummary.trim()) return;
    setSubmittingBug(true);
    try {
      const token = localStorage.getItem('token');
      const payload = {
        reporterName: user?.displayName || user?.username || 'Guest',
        category: bugCategory,
        summary: `[Tab: ${currentTab}] ${bugSummary.trim()}`,
        roomCode: null,
        seat: null,
        diagnosticClues: {
          capturedAt: new Date().toISOString(),
          activeTab: currentTab,
          url: window.location.href,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          userAgent: navigator.userAgent,
        },
      };

      let res = await fetch(`${API_BASE_URL}/api/bug-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        res = await fetch(`${API_BASE_URL}/api/admin/bug-reports`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      }

      if (res.ok) {
        alert('🐞 Thank you! Your bug report has been logged for review.');
        setBugSummary('');
        setShowBugModal(false);
      } else {
        alert('Unable to submit bug report right now. Please try again.');
      }
    } catch {
      alert('Network error submitting bug report.');
    } finally {
      setSubmittingBug(false);
    }
  };

  return (
    <>
      <nav className="mlp-navbar">
        <div className="nav-brand" onClick={() => setCurrentTab('hub')}>
          <span className="nav-brand-crest">🦄✨</span>
          <span className="nav-brand-title">Equestria Clash</span>
        </div>

        <div className="nav-tabs-centered-beam">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-tab-btn ${currentTab === item.id ? 'active' : ''}`}
              onClick={() => setCurrentTab(item.id)}
            >
              {item.label}
            </button>
          ))}

          {isAdmin && (
            <button
              type="button"
              className={`nav-tab-btn tab-admin ${currentTab === 'admin' ? 'active' : ''}`}
              onClick={() => setCurrentTab('admin')}
            >
              🛡️ Admin
            </button>
          )}
        </div>

        <div className="nav-auth-container">
          <select
            aria-label="Favorite Character Color Scheme"
            className="nav-theme-select"
            value={ponyTheme}
            onChange={(e) => setPonyTheme(e.target.value as PonyThemeId)}
            title="Choose your favorite character color scheme"
          >
            {PONY_THEME_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Accessibility and Contrast Mode"
            className="nav-theme-select"
            value={contrastMode}
            onChange={(e) => setContrastMode(e.target.value as ContrastModeId)}
            title="Choose accessibility and contrast mode"
          >
            {CONTRAST_MODE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="nav-bug-report-btn"
            style={{
              background: 'rgba(147, 51, 234, 0.28)',
              borderColor: '#c084fc',
              color: '#f3e8ff',
            }}
            onClick={onOpenTutorial}
            title="New Player Guide & Rules Walkthrough"
          >
            📘 Tutorial
          </button>

          <button
            type="button"
            className="nav-bug-report-btn"
            onClick={() => setShowBugModal(true)}
            title="Report a bug or UI issue"
          >
            🐞 Report Bug
          </button>

          {user ? (
            <div className="user-profile-group">
              <div className="points-badge" title="Pony Points">
                <span>🪙</span> {displayPoints} Pts
              </div>
              <div className="user-profile-widget">
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <span className="user-welcome">Hi, {user.displayName || user.username}</span>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      color: statusColor,
                      marginTop: '1px',
                    }}
                  >
                    {statusLabel}
                  </span>
                </div>
                <button type="button" onClick={logout} className="auth-action-btn logout-btn">
                  Logout
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={onOpenAuth} className="auth-action-btn login-cta">
              Login / Register
            </button>
          )}
        </div>
      </nav>

      {showBugModal && (
        <div className="nav-bug-backdrop" onClick={() => setShowBugModal(false)}>
          <div className="nav-bug-modal" onClick={(e) => e.stopPropagation()}>
            <h3>🐞 Report a Bug</h3>
            <p>
              Spot a visual glitch, deck builder issue, shop bug, or card text typo? Send it straight to the dev queue!
            </p>
            <form onSubmit={handleSubmitGlobalBug} className="nav-bug-form">
              <label>
                Category:
                <select value={bugCategory} onChange={(e) => setBugCategory(e.target.value)}>
                  <option value="UI_UX">UI / Navigation / Display</option>
                  <option value="DECK_BUILDER">The Stable / Deck Builder</option>
                  <option value="SHOP_COLLECTION">Pony Shop / Binder</option>
                  <option value="DATABASE_CARDS">Card Text / Rarity / Art</option>
                  <option value="OTHER">Other Issue</option>
                </select>
              </label>

              <label>
                What happened?
                <textarea
                  rows={4}
                  required
                  placeholder="Describe the issue and what tab/card you were viewing..."
                  value={bugSummary}
                  onChange={(e) => setBugSummary(e.target.value)}
                />
              </label>

              <div className="nav-bug-actions">
                <button
                  type="button"
                  className="nav-bug-cancel-btn"
                  onClick={() => setShowBugModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="auth-action-btn" disabled={submittingBug}>
                  {submittingBug ? 'Sending...' : 'Submit Bug Report 🐞'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}