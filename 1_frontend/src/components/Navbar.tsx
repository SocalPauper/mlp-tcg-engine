import React, { useState } from 'react';
import { useAuth, FontScaleId, FontFamilyId } from '../App';
import { getApiBaseUrl } from '../config';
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
  fontScale: FontScaleId;
  setFontScale: (scale: FontScaleId) => void;
  fontFamily: FontFamilyId;
  setFontFamily: (family: FontFamilyId) => void;
  reduceMotion: boolean;
  setReduceMotion: (reduce: boolean) => void;
  devMode: boolean;
  onToggleDevMode: () => void;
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

const FONT_SCALE_OPTIONS: { id: FontScaleId; label: string }[] = [
  { id: 'normal', label: 'Aa 100% Text' },
  { id: 'large', label: 'Aa 115% Text' },
  { id: 'xlarge', label: 'Aa 130% Text' },
];

const FONT_FAMILY_OPTIONS: { id: FontFamilyId; label: string }[] = [
  { id: 'default', label: '🔤 Default Font' },
  { id: 'readable', label: '👓 Readable Font' },
];

const DISCORD_INVITE_URL = 'https://discord.gg/7r3ZnU9N39';

export default function Navbar({
  currentTab,
  setCurrentTab,
  onOpenAuth,
  onOpenTutorial,
  ponyTheme,
  setPonyTheme,
  contrastMode,
  setContrastMode,
  fontScale,
  setFontScale,
  fontFamily,
  setFontFamily,
  reduceMotion,
  setReduceMotion,
  devMode,
  onToggleDevMode,
}: NavbarProps) {
  const { user, logout } = useAuth();

  // Strictly require isAdmin / is_admin === true (never isVerified or isSafeMode === false)
  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);
  const displayPoints = user?.reward_points !== undefined ? user.reward_points : 500;

  const statusLabel = user?.isVerified ? 'Verified ✓' : user?.isSafeMode ? 'Safe Mode 🔒' : 'Member';
  const statusColor = user?.isVerified ? '#34d399' : user?.isSafeMode ? '#fbbf24' : '#c084fc';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showBugModal, setShowBugModal] = useState(false);
  const [bugCategory, setBugCategory] = useState('UI_UX');
  const [bugSummary, setBugSummary] = useState('');
  const [submittingBug, setSubmittingBug] = useState(false);

  const navItems = [
    { id: 'hub', label: '🏰 Main Hub' },
    { id: 'stable', label: '🐎 The Stable' },
    { id: 'collection', label: '📖 Binder' },
    { id: 'shop', label: '🛍️ Pony Shop' },
    { id: 'arcade', label: '🎮 Arcade' },
    { id: 'community', label: '🌍 Community Deck Builds' },
    { id: 'standings', label: '🏆 Standings' },
    { id: 'fanPage', label: '🎨 Fan Page' },
    { id: 'rules', label: '📜 Rules' },
  ];

  const handleSelectTab = (tabId: string) => {
    setCurrentTab(tabId);
    setMobileMenuOpen(false);
  };

  const handleSubmitGlobalBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugSummary.trim()) return;
    setSubmittingBug(true);
    const apiBase = getApiBaseUrl();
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

      let res = await fetch(`${apiBase}/api/bug-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        res = await fetch(`${apiBase}/api/admin/bug-reports`, {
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
      <nav className={`mlp-navbar ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="nav-top-row">
          <div className="nav-brand" onClick={() => handleSelectTab('hub')}>
            <span className="nav-brand-crest">🦄✨</span>
            <span className="nav-brand-title">Equestria Clash</span>
          </div>

          {/* Compact Mobile Quick Strip & Drawer Toggle */}
          <div className="nav-mobile-quick-actions">
            {user ? (
              <div className="points-badge mobile-compact-points" title="Pony Points">
                <span>🪙</span> {displayPoints}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth();
                }}
                className="auth-action-btn mobile-compact-login"
              >
                Login
              </button>
            )}

            <button
              type="button"
              className="nav-mobile-hamburger"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? '✕ Close' : '☰ Menu'}
            </button>
          </div>
        </div>

        <div className={`nav-collapsible-body ${mobileMenuOpen ? 'is-open' : ''}`}>
          <div className="nav-tabs-centered-beam">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-tab-btn ${currentTab === item.id ? 'active' : ''}`}
                onClick={() => handleSelectTab(item.id)}
              >
                {item.label}
              </button>
            ))}

            {isAdmin && (
              <button
                type="button"
                className={`nav-tab-btn tab-admin ${currentTab === 'admin' ? 'active' : ''}`}
                onClick={() => handleSelectTab('admin')}
              >
                🛡️ Admin
              </button>
            )}
          </div>

          <div className="nav-auth-container">
            <div className="nav-theme-select-group">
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

              <select
                aria-label="Global Text Size"
                className="nav-theme-select"
                value={fontScale}
                onChange={(e) => setFontScale(e.target.value as FontScaleId)}
                title="Adjust global text size for PC and mobile"
              >
                {FONT_SCALE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Font Family"
                className="nav-theme-select"
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value as FontFamilyId)}
                title="Switch to high-legibility font"
              >
                {FONT_FAMILY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="nav-utility-pill-row">
              <button
                type="button"
                className={`nav-bug-report-btn ${reduceMotion ? 'is-dev-active' : ''}`}
                onClick={() => setReduceMotion(!reduceMotion)}
                title="Disable animations, foil shimmer, and bounce effects"
              >
                {reduceMotion ? '🧊 Motion: OFF' : '✨ Motion: ON'}
              </button>

              {isAdmin && (
                <button
                  type="button"
                  className={`nav-bug-report-btn nav-dev-toggle-btn ${devMode ? 'is-dev-active' : ''}`}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onToggleDevMode();
                  }}
                  title="Switch between Production and Development backend/database"
                >
                  {devMode ? '🧪 DEV: ON' : '🧪 DEV: OFF'}
                </button>
              )}

              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-discord-btn"
                title="Join the Equestria Clash Discord Server"
                aria-label="Join Discord"
              >
                <svg
                  className="nav-discord-icon"
                  viewBox="0 0 127.14 96.36"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M107.7,8.07A105.15,105.15,0,0,0,77.26,0a77.19,77.19,0,0,0-3.3,6.83A96.67,96.67,0,0,0,53.22,6.83,77.19,77.19,0,0,0,49.88,0,105.15,105.15,0,0,0,19.44,8.07C3.66,31.58-1.86,54.65,1,77.53a105.17,105.17,0,0,0,32,16.09,79.35,79.35,0,0,0,6.77-11,68.29,68.29,0,0,1-10.65-5.11c.91-.66,1.8-1.34,2.65-2a75.58,75.58,0,0,0,51.52,0c.85.71,1.74,1.39,2.65,2a68.29,68.29,0,0,1-10.65,5.11,79.35,79.35,0,0,0,6.77,11,105.17,105.17,0,0,0,32-16.09C129.54,48.24,123.18,25.41,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53S36.18,40.36,42.45,40.36,53.9,46,53.77,53,48.72,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.24,60,73.24,53S78.41,40.36,84.69,40.36,96.14,46,96,53,91,65.69,84.69,65.69Z"
                  />
                </svg>
                <span>Discord</span>
              </a>

              <button
                type="button"
                className="nav-bug-report-btn nav-tutorial-btn"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenTutorial();
                }}
                title="New Player Guide & Rules Walkthrough"
              >
                📘 Tutorial
              </button>

              <button
                type="button"
                className="nav-bug-report-btn"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowBugModal(true);
                }}
                title="Report a bug or UI issue"
              >
                🐞 Report Bug
              </button>
            </div>

            {user ? (
              <div className="user-profile-group">
                <div className="points-badge desktop-only-points" title="Pony Points">
                  <span>🪙</span> {displayPoints} Pts
                </div>
                <div className="user-profile-widget">
                  <div className="user-profile-text">
                    <span className="user-welcome">Hi, {user.displayName || user.username}</span>
                    <span className="user-status-tag" style={{ color: statusColor }}>
                      {statusLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="auth-action-btn logout-btn"
                  >
                    Logout
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth();
                }}
                className="auth-action-btn login-cta"
              >
                Login / Register
              </button>
            )}
          </div>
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