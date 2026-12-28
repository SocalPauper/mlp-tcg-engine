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

  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);
  const displayPoints = user?.reward_points !== undefined ? user.reward_points : 500;

  const statusLabel = user?.isVerified ? 'Verified ✓' : user?.isSafeMode ? 'Safe Mode 🔒' : 'Member';
  const statusColor = user?.isVerified ? '#34d399' : user?.isSafeMode ? '#fbbf24' : '#c084fc';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showBugModal, setShowBugModal] = useState(false);
  const [bugCategory, setBugCategory] = useState('UI_UX');
  const [bugSummary, setBugSummary] = useState('');
  const [submittingBug, setSubmittingBug] = useState(false);

  const primaryNavItems = [
    { id: 'hub', label: '🏰 Hub' },
    { id: 'stable', label: '🐎 Decks' },
    { id: 'collection', label: '📖 Binder' },
    { id: 'shop', label: '🛍️ Shop' },
    { id: 'arcade', label: '🎮 Arcade' },
    { id: 'standings', label: '🏆 Standings' },
  ];

  const secondaryNavItems = [
    { id: 'community', label: '🌍 Community Decks' },
    { id: 'fanPage', label: '🎨 Fan Page' },
    { id: 'rules', label: '📜 Rules' },
  ];

  const handleSelectTab = (tabId: string) => {
    setCurrentTab(tabId);
    setMobileMenuOpen(false);
    setShowSettingsModal(false);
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
            <span className="nav-brand-crest">🦄</span>
            <span className="nav-brand-title">Equestria Clash</span>
          </div>

          <div className="nav-mobile-quick-actions">
            {user ? (
              <div className="points-badge mobile-compact-points" title="Pony Points">
                <span>🪙</span> {displayPoints.toLocaleString()}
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
              className="nav-icon-btn"
              aria-label="Settings and more"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowSettingsModal(true);
              }}
            >
              ⚙
            </button>

            <button
              type="button"
              className="nav-mobile-hamburger"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        <div className={`nav-collapsible-body ${mobileMenuOpen ? 'is-open' : ''}`}>
          <div className="nav-tabs-centered-beam">
            {primaryNavItems.map((item) => (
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

          <div className="nav-right-cluster">
            {user && (
              <div className="points-badge desktop-only-points" title="Pony Points">
                <span>🪙</span> {displayPoints.toLocaleString()} PP
              </div>
            )}

            <button
              type="button"
              className="nav-settings-trigger"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowSettingsModal(true);
              }}
              title="Settings, Themes, Community Links & Help"
              aria-label="Open Settings"
            >
              ⚙ <span className="nav-settings-label">Settings</span>
            </button>

            {user ? (
              <div className="user-profile-widget">
                <div className="user-profile-text">
                  <span className="user-welcome">{user.displayName || user.username}</span>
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

      {/* Consolidated Settings, Accessibility & Extra Links Modal */}
      {showSettingsModal && (
        <div className="nav-bug-backdrop" onClick={() => setShowSettingsModal(false)}>
          <div className="nav-settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="nav-settings-head">
              <h3>⚙ Settings &amp; Menu</h3>
              <button
                type="button"
                className="nav-modal-close"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close settings"
              >
                ✕
              </button>
            </div>

            <div className="nav-settings-section">
              <span className="nav-settings-section-title">Appearance &amp; Accessibility</span>
              <div className="nav-settings-grid">
                <label className="nav-settings-field">
                  <span>Color Theme</span>
                  <select
                    className="nav-theme-select"
                    value={ponyTheme}
                    onChange={(e) => setPonyTheme(e.target.value as PonyThemeId)}
                  >
                    {PONY_THEME_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="nav-settings-field">
                  <span>Contrast Mode</span>
                  <select
                    className="nav-theme-select"
                    value={contrastMode}
                    onChange={(e) => setContrastMode(e.target.value as ContrastModeId)}
                  >
                    {CONTRAST_MODE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="nav-settings-field">
                  <span>Text Size</span>
                  <select
                    className="nav-theme-select"
                    value={fontScale}
                    onChange={(e) => setFontScale(e.target.value as FontScaleId)}
                  >
                    {FONT_SCALE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="nav-settings-field">
                  <span>Font Style</span>
                  <select
                    className="nav-theme-select"
                    value={fontFamily}
                    onChange={(e) => setFontFamily(e.target.value as FontFamilyId)}
                  >
                    {FONT_FAMILY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="nav-settings-toggles">
                <button
                  type="button"
                  className={`nav-bug-report-btn ${reduceMotion ? 'is-dev-active' : ''}`}
                  onClick={() => setReduceMotion(!reduceMotion)}
                >
                  {reduceMotion ? '🧊 Motion: OFF' : '✨ Motion: ON'}
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    className={`nav-bug-report-btn nav-dev-toggle-btn ${devMode ? 'is-dev-active' : ''}`}
                    onClick={() => {
                      setShowSettingsModal(false);
                      onToggleDevMode();
                    }}
                  >
                    {devMode ? '🧪 DEV: ON' : '🧪 DEV: OFF'}
                  </button>
                )}
              </div>
            </div>

            <div className="nav-settings-section">
              <span className="nav-settings-section-title">More Pages</span>
              <div className="nav-settings-links">
                {secondaryNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-settings-link-btn ${currentTab === item.id ? 'active' : ''}`}
                    onClick={() => handleSelectTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nav-settings-section">
              <span className="nav-settings-section-title">Community &amp; Help</span>
              <div className="nav-settings-links">
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-discord-btn"
                >
                  Discord
                </a>

                <button
                  type="button"
                  className="nav-bug-report-btn nav-tutorial-btn"
                  onClick={() => {
                    setShowSettingsModal(false);
                    onOpenTutorial();
                  }}
                >
                  📘 Tutorial
                </button>

                <button
                  type="button"
                  className="nav-bug-report-btn"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowBugModal(true);
                  }}
                >
                  🐞 Report Bug
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Bug Report Modal */}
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