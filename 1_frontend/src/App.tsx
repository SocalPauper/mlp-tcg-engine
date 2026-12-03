:root {
  --ui-nav-bg-start: #5c3317;
  --ui-nav-bg-mid: #3e200d;
  --ui-nav-bg-end: #291306;
  --ui-nav-border-top: #fde047;
  --ui-nav-border-bottom: #d97706;
  --ui-nav-glow: rgba(255, 215, 0, 0.35);
  --ui-panel-bg: #2d1b36;
  --ui-surface-bg: #1e1124;
  --ui-border: #9333ea;
  --ui-accent: #ec4899;
  --ui-accent-secondary: #a855f7;
  --ui-text: #fbcfe8;
  --ui-text-muted: #d8b4fe;
  --ui-highlight: #fde047;
  --ui-foil-opacity: 1;
}

/* Character Color Schemes (Mane 6 + Royal Default) */
:root[data-pony-theme='royal'] {
  --ui-nav-bg-start: #5c3317;
  --ui-nav-bg-mid: #3e200d;
  --ui-nav-bg-end: #291306;
  --ui-nav-border-top: #fde047;
  --ui-nav-border-bottom: #d97706;
  --ui-nav-glow: rgba(255, 215, 0, 0.35);
  --ui-panel-bg: #2d1b36;
  --ui-surface-bg: #1e1124;
  --ui-border: #9333ea;
  --ui-accent: #ec4899;
  --ui-accent-secondary: #a855f7;
  --ui-text: #fbcfe8;
  --ui-text-muted: #d8b4fe;
  --ui-highlight: #fde047;
}

:root[data-pony-theme='twilight'] {
  --ui-nav-bg-start: #312e81;
  --ui-nav-bg-mid: #1e1b4b;
  --ui-nav-bg-end: #0f172a;
  --ui-nav-border-top: #e879f9;
  --ui-nav-border-bottom: #7e22ce;
  --ui-nav-glow: rgba(192, 132, 252, 0.45);
  --ui-panel-bg: #241942;
  --ui-surface-bg: #160f2b;
  --ui-border: #a855f7;
  --ui-accent: #c026d3;
  --ui-accent-secondary: #6366f1;
  --ui-text: #f3e8ff;
  --ui-text-muted: #c4b5fd;
  --ui-highlight: #f0abfc;
}

:root[data-pony-theme='rainbow'] {
  --ui-nav-bg-start: #0369a1;
  --ui-nav-bg-mid: #075985;
  --ui-nav-bg-end: #0c4a6e;
  --ui-nav-border-top: #7dd3fc;
  --ui-nav-border-bottom: #0284c7;
  --ui-nav-glow: rgba(56, 189, 248, 0.45);
  --ui-panel-bg: #13294b;
  --ui-surface-bg: #0b192f;
  --ui-border: #38bdf8;
  --ui-accent: #ef4444;
  --ui-accent-secondary: #22d3ee;
  --ui-text: #e0f2fe;
  --ui-text-muted: #bae6fd;
  --ui-highlight: #fde047;
}

:root[data-pony-theme='applejack'] {
  --ui-nav-bg-start: #9a3412;
  --ui-nav-bg-mid: #7c2d12;
  --ui-nav-bg-end: #431407;
  --ui-nav-border-top: #fde047;
  --ui-nav-border-bottom: #c2410c;
  --ui-nav-glow: rgba(251, 146, 60, 0.45);
  --ui-panel-bg: #381d11;
  --ui-surface-bg: #221008;
  --ui-border: #f97316;
  --ui-accent: #f59e0b;
  --ui-accent-secondary: #4ade80;
  --ui-text: #ffedd5;
  --ui-text-muted: #fed7aa;
  --ui-highlight: #fde047;
}

:root[data-pony-theme='rarity'] {
  --ui-nav-bg-start: #4c1d95;
  --ui-nav-bg-mid: #3730a3;
  --ui-nav-bg-end: #1e1b4b;
  --ui-nav-border-top: #ddd6fe;
  --ui-nav-border-bottom: #6366f1;
  --ui-nav-glow: rgba(167, 139, 250, 0.45);
  --ui-panel-bg: #251d47;
  --ui-surface-bg: #15102c;
  --ui-border: #a78bfa;
  --ui-accent: #818cf8;
  --ui-accent-secondary: #e879f9;
  --ui-text: #ede9fe;
  --ui-text-muted: #c7d2fe;
  --ui-highlight: #fef08a;
}

:root[data-pony-theme='fluttershy'] {
  --ui-nav-bg-start: #854d0e;
  --ui-nav-bg-mid: #713f12;
  --ui-nav-bg-end: #422006;
  --ui-nav-border-top: #fef08a;
  --ui-nav-border-bottom: #eab308;
  --ui-nav-glow: rgba(250, 204, 21, 0.4);
  --ui-panel-bg: #2b2919;
  --ui-surface-bg: #19180f;
  --ui-border: #facc15;
  --ui-accent: #f472b6;
  --ui-accent-secondary: #86efac;
  --ui-text: #fefce8;
  --ui-text-muted: #fef08a;
  --ui-highlight: #fde047;
}

:root[data-pony-theme='pinkie'] {
  --ui-nav-bg-start: #9d174d;
  --ui-nav-bg-mid: #831843;
  --ui-nav-bg-end: #500724;
  --ui-nav-border-top: #fbcfe8;
  --ui-nav-border-bottom: #db2777;
  --ui-nav-glow: rgba(244, 114, 182, 0.48);
  --ui-panel-bg: #3b142c;
  --ui-surface-bg: #220918;
  --ui-border: #f472b6;
  --ui-accent: #ec4899;
  --ui-accent-secondary: #38bdf8;
  --ui-text: #fdf2f8;
  --ui-text-muted: #fbcfe8;
  --ui-highlight: #fde047;
}

/* Accessibility & Contrast Modes */
:root[data-contrast='light'] {
  --ui-panel-bg: #faf5ff;
  --ui-surface-bg: #f3e8ff;
  --ui-text: #1e1b4b;
  --ui-text-muted: #4338ca;
  --ui-highlight: #b45309;
  --ui-nav-glow: rgba(99, 102, 241, 0.2);
}

:root[data-contrast='dark'] {
  --ui-panel-bg: #141418;
  --ui-surface-bg: #0c0c0f;
  --ui-text: #f3f4f6;
  --ui-text-muted: #9ca3af;
  --ui-nav-glow: rgba(255, 255, 255, 0.12);
}

:root[data-contrast='uniform'] {
  --ui-nav-glow: none;
  --ui-foil-opacity: 0.25;
}

:root[data-contrast='uniform'] .foil-sr::after,
:root[data-contrast='uniform'] .foil-ur::after,
:root[data-contrast='uniform'] .foil-shining::before,
:root[data-contrast='uniform'] .foil-shining::after {
  opacity: var(--ui-foil-opacity) !important;
  animation: none !important;
}

:root[data-contrast='uniform'] .foil-shining,
:root[data-contrast='uniform'] .foil-diamond-gold {
  animation: none !important;
  box-shadow: 0 0 6px rgba(255, 215, 0, 0.25) !important;
}

/* Auth Modal Styles */
.auth-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.auth-modal {
  background: var(--ui-panel-bg);
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  padding: 30px;
  width: 100%;
  max-width: 400px;
  box-shadow: 0 4px 25px rgba(147, 51, 234, 0.3);
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--ui-text);
}

.auth-modal h2 {
  margin-top: 0;
  color: var(--ui-text);
  text-align: center;
}

.auth-modal form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auth-modal input {
  padding: 12px;
  background: var(--ui-surface-bg);
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-text);
  font-size: 14px;
}

.toggle-auth-mode {
  text-align: center;
  font-size: 13px;
  color: var(--ui-text-muted);
  cursor: pointer;
  margin-top: 8px;
}

.toggle-auth-mode:hover {
  text-decoration: underline;
}
```[cite: 22, 23]

### 2. Updated `1_frontend/src/App.tsx`

```tsx
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from './config';
import { fetchWithSWR, invalidateTabCache, clearTabCache } from './utils/tabCache';
import Navbar, { PonyThemeId, ContrastModeId } from './components/Navbar';
import MainHub from './components/MainHub';
import MatchLobbyView, { LobbySnapshot } from './components/MatchLobbyView';
import GameBoard, { LiveGameState } from './components/GameBoard';
import StableHub from './components/StableHub';
import DeckBuilder from './components/DeckBuilder';
import CollectionBinder from './components/CollectionBinder';
import ShopView from './components/ShopView';
import RulesGlossaryTab from './components/RulesGlossaryTab';
import AdminPanel from './components/AdminPanel';
import FanPageHub from './components/FanPageHub';
import StandingsHub from './components/StandingsHub';
import CommunityDecksHub from './components/CommunityDecksHub';
import AuthModal from './components/AuthModal';
import SiteTourModal from './components/SiteTourModal';
import './index.css';
import './styles/CardFoil.css';

axios.defaults.withCredentials = true;

interface User {
  id: number | string;
  username: string;
  email: string;
  displayName: string;
  isSafeMode: boolean;
  isVerified: boolean;
  isAdmin?: boolean;
  is_admin?: boolean;
  reward_points?: number;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (credentials: { username: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  register: (formData: any) => Promise<void>;
  updateUserPoints: (newPoints: number) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_ME_TAB_CACHE_KEY = 'auth:me';
const PONY_THEME_STORAGE_KEY = 'mlp_pony_theme';
const CONTRAST_MODE_STORAGE_KEY = 'mlp_contrast_mode';

const VALID_PONY_THEMES = new Set<PonyThemeId>([
  'royal',
  'twilight',
  'rainbow',
  'applejack',
  'rarity',
  'fluttershy',
  'pinkie',
]);

const VALID_CONTRAST_MODES = new Set<ContrastModeId>([
  'standard',
  'uniform',
  'light',
  'dark',
]);

function readSavedPonyTheme(): PonyThemeId {
  const saved = localStorage.getItem(PONY_THEME_STORAGE_KEY) as PonyThemeId | null;
  return saved && VALID_PONY_THEMES.has(saved) ? saved : 'royal';
}

function readSavedContrastMode(): ContrastModeId {
  const saved = localStorage.getItem(CONTRAST_MODE_STORAGE_KEY) as ContrastModeId | null;
  return saved && VALID_CONTRAST_MODES.has(saved) ? saved : 'standard';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const verifyLiveSession = async () => {
      const token = localStorage.getItem('token');
      try {
        const data = await fetchWithSWR<{ user?: User }>(
          `${AUTH_ME_TAB_CACHE_KEY}:${token || 'guest'}`,
          async () => {
            const res = await axios.get(`${API_BASE_URL}/api/auth/me`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            return res.data;
          },
          {
            maxAgeMs: 10_000,
            onBackgroundUpdate: (freshData) => {
              if (freshData?.user) {
                setUser(freshData.user);
              }
            },
          }
        );
        if (data?.user) setUser(data.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    verifyLiveSession();
  }, []);

  const login = async (credentials: { username: string; password: string }) => {
    const { data } = await axios.post(`${API_BASE_URL}/api/auth/login`, credentials);
    if (data.token) {
      localStorage.setItem('token', data.token);
    }
    invalidateTabCache(AUTH_ME_TAB_CACHE_KEY);
    setUser(data.user || data);
  };

  const register = async (formData: any) => {
    const { data } = await axios.post(`${API_BASE_URL}/api/auth/register`, formData);
    if (data.token) {
      localStorage.setItem('token', data.token);
    }
    invalidateTabCache(AUTH_ME_TAB_CACHE_KEY);
    setUser(data.user || data);
  };

  const logout = async () => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/logout`);
    } finally {
      localStorage.removeItem('token');
      clearTabCache();
      setUser(null);
    }
  };

  const updateUserPoints = (newPoints: number) => {
    setUser((prev) => (prev ? { ...prev, reward_points: newPoints } : prev));
  };

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated: !!user, loading, login, logout, register, updateUserPoints }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

type BuilderMode = 'CREATE' | 'EDIT' | 'VIEW' | 'COPY';

const VALID_TABS = new Set([
  'hub',
  'stable',
  'collection',
  'shop',
  'community',
  'standings',
  'fanPage',
  'rules',
  'admin',
]);

function readInitialTabFromHash(): string {
  const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
  if (rawHash === 'binder') return 'collection';
  if (rawHash === 'meta') return 'community';
  if (rawHash === 'fanpage') return 'fanPage';
  return VALID_TABS.has(rawHash) ? rawHash : 'hub';
}

function VerifyEmailRoute() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [statusMessage, setStatusMessage] = useState('Verifying your email...');
  const [isSuccess, setIsSuccess] = useState(false);
  const { user, login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) {
      setStatusMessage('Missing verification token.');
      return;
    }

    fetch(`${API_BASE_URL}/api/auth/verify?token=${token}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Verification failed.');

        setIsSuccess(true);
        setStatusMessage(data.message || 'Email verified successfully!');
        window.alert('Success! Your email has been verified and Safe Mode has been lifted.');

        if (user) {
          const updatedUser = { ...user, isSafeMode: false, isVerified: true };
          login(updatedUser as any);
        }

        setTimeout(() => navigate('/'), 2000);
      })
      .catch((err) => {
        setIsSuccess(false);
        setStatusMessage(err.message || 'An error occurred during verification.');
      });
  }, [token, navigate, user, login]);

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
      <div
        style={{
          background: '#1f2937',
          padding: '32px',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '450px',
          color: '#fff',
          textAlign: 'center',
          border: '1px solid #374151',
        }}
      >
        <h2 style={{ marginBottom: '16px', color: isSuccess ? '#34d399' : '#f472b6' }}>
          Email Verification
        </h2>
        <p style={{ fontSize: '0.95rem', color: '#d1d5db' }}>{statusMessage}</p>
      </div>
    </div>
  );
}

const MATCH_SESSION_KEY = 'mlp_active_match_session';
const SITE_TOUR_SEEN_KEY = 'mlp_site_tour_seen';

function AppContent() {
  const [currentTab, setCurrentTab] = useState<string>(() => readInitialTabFromHash());
  const [ponyTheme, setPonyTheme] = useState<PonyThemeId>(() => readSavedPonyTheme());
  const [contrastMode, setContrastMode] = useState<ContrastModeId>(() => readSavedContrastMode());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const { user, loading, updateUserPoints } = useAuth();

  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);

  useEffect(() => {
    document.documentElement.dataset.ponyTheme = ponyTheme;
    localStorage.setItem(PONY_THEME_STORAGE_KEY, ponyTheme);
  }, [ponyTheme]);

  useEffect(() => {
    document.documentElement.dataset.contrast = contrastMode;
    localStorage.setItem(CONTRAST_MODE_STORAGE_KEY, contrastMode);
  }, [contrastMode]);

  const [builderConfig, setBuilderConfig] = useState<{ id: string | null; mode: BuilderMode } | null>(
    null
  );

  const [activeMatch, setActiveMatch] = useState<{
    ws: WebSocket;
    state: LiveGameState;
    lobby?: LobbySnapshot;
    seat: '0' | '1' | 'spectator';
    isReconnecting?: boolean;
  } | null>(null);

  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalLeaveRef = useRef<boolean>(false);

  // Sync URL hash with currentTab so page refreshes & browser Back/Forward preserve the active tab
  useEffect(() => {
    const onHashChange = () => {
      const next = readInitialTabFromHash();
      if (next === 'admin' && !isAdmin) return;
      setCurrentTab(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isAdmin]);

  useEffect(() => {
    if (!loading && currentTab === 'admin' && !isAdmin) {
      setCurrentTab('hub');
      window.location.hash = 'hub';
    }
  }, [loading, currentTab, isAdmin]);

  // Prompt new unauthenticated visitors once per browser session, and auto-launch Site Tour on first visit
  useEffect(() => {
    if (loading) return;
    if (!user && !sessionStorage.getItem('mlp_guest_acknowledged')) {
      setShowAuthModal(true);
      return;
    }
    if (!localStorage.getItem(SITE_TOUR_SEEN_KEY)) {
      localStorage.setItem(SITE_TOUR_SEEN_KEY, '1');
      setShowTutorialModal(true);
    }
  }, [loading, user]);

  const handleCloseTour = () => {
    localStorage.setItem(SITE_TOUR_SEEN_KEY, '1');
    setShowTutorialModal(false);
  };

  const attachMatchSocketHandlers = (
    ws: WebSocket,
    initialState: LiveGameState | null,
    seat: '0' | '1' | 'spectator',
    initialLobby?: LobbySnapshot
  ) => {
    intentionalLeaveRef.current = false;

    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'PING' }));
      }
    }, 15000);

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'STATE_UPDATE' && data.state) {
          if (data.state.phase === 'GAME_OVER') {
            localStorage.removeItem(MATCH_SESSION_KEY);
            const activeSeat = data.seat || seat;
            if (
              (activeSeat === '0' || activeSeat === '1') &&
              data.state.rewardSummary?.[activeSeat]?.newBalance !== undefined
            ) {
              updateUserPoints(data.state.rewardSummary[activeSeat].newBalance);
            }
          } else if (
            data.state.phase !== 'WAITING_FOR_PLAYERS' &&
            data.roomCode &&
            data.sessionToken &&
            (data.seat === '0' || data.seat === '1')
          ) {
            localStorage.setItem(
              MATCH_SESSION_KEY,
              JSON.stringify({
                roomCode: data.roomCode,
                seat: data.seat,
                sessionToken: data.sessionToken,
              })
            );
          }

          setActiveMatch((prev) => ({
            ws,
            state: data.state,
            lobby: data.lobby || prev?.lobby,
            seat: data.seat || prev?.seat || seat,
            isReconnecting: false,
          }));
        } else if (data.type === 'ROOM_CLOSED') {
          intentionalLeaveRef.current = true;
          localStorage.removeItem(MATCH_SESSION_KEY);
          setActiveMatch(null);
          if (data.reason) {
            alert(data.reason);
          }
        } else if (data.type === 'RECONNECT_FAILED') {
          localStorage.removeItem(MATCH_SESSION_KEY);
          setActiveMatch(null);
        } else if (data.type === 'ERROR') {
          alert(data.message || 'Room error');
        }
      } catch (err) {
        console.error('[MATCH WS ERROR]', err);
      }
    };

    ws.onclose = () => {
      clearInterval(pingInterval);
      if (intentionalLeaveRef.current) {
        localStorage.removeItem(MATCH_SESSION_KEY);
        setActiveMatch(null);
        return;
      }

      const savedRaw = localStorage.getItem(MATCH_SESSION_KEY);
      if (savedRaw) {
        setActiveMatch((prev) => (prev ? { ...prev, isReconnecting: true } : null));
        reconnectTimerRef.current = setTimeout(() => {
          try {
            const saved = JSON.parse(savedRaw);
            const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
            const newSocket = new WebSocket(wsUrl);
            newSocket.onopen = () => {
              newSocket.send(
                JSON.stringify({
                  type: 'RECONNECT_MATCH',
                  roomCode: saved.roomCode,
                  seat: saved.seat,
                  sessionToken: saved.sessionToken,
                })
              );
            };
            attachMatchSocketHandlers(newSocket, null, saved.seat);
          } catch {
            localStorage.removeItem(MATCH_SESSION_KEY);
            setActiveMatch(null);
          }
        }, 1200);
      } else {
        setActiveMatch(null);
      }
    };

    if (initialState) {
      setActiveMatch({
        ws,
        state: initialState,
        lobby: initialLobby,
        seat,
        isReconnecting: false,
      });
    }
  };

  useEffect(() => {
    const savedRaw = localStorage.getItem(MATCH_SESSION_KEY);
    if (!savedRaw) return;
    try {
      const saved = JSON.parse(savedRaw);
      if (saved?.roomCode && saved?.sessionToken) {
        const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
        const socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          socket.send(
            JSON.stringify({
              type: 'RECONNECT_MATCH',
              roomCode: saved.roomCode,
              seat: saved.seat,
              sessionToken: saved.sessionToken,
            })
          );
        };
        attachMatchSocketHandlers(socket, null, saved.seat);
      }
    } catch {
      localStorage.removeItem(MATCH_SESSION_KEY);
    }
  }, []);

  const handleMatchJoined = (
    ws: WebSocket,
    initialState: LiveGameState,
    seat: '0' | '1' | 'spectator',
    initialLobby?: LobbySnapshot
  ) => {
    if (
      initialState.phase !== 'WAITING_FOR_PLAYERS' &&
      initialState.roomId &&
      (seat === '0' || seat === '1')
    ) {
      const existing = localStorage.getItem(MATCH_SESSION_KEY);
      if (!existing) {
        localStorage.setItem(
          MATCH_SESSION_KEY,
          JSON.stringify({ roomCode: initialState.roomId, seat, sessionToken: '' })
        );
      }
    }
    attachMatchSocketHandlers(ws, initialState, seat, initialLobby);
  };

  const handleLeaveMatch = () => {
    intentionalLeaveRef.current = true;
    localStorage.removeItem(MATCH_SESSION_KEY);
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (activeMatch && activeMatch.ws.readyState === WebSocket.OPEN) {
      activeMatch.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
      activeMatch.ws.close();
    }
    setActiveMatch(null);
  };

  const handleTabChange = (tab: string) => {
    if (tab === 'admin' && !isAdmin) {
      return;
    }
    if (activeMatch) {
      handleLeaveMatch();
    }
    setCurrentTab(tab);
    window.location.hash = tab;
    if (tab !== 'stable') {
      setBuilderConfig(null);
    }
  };

  const openDeckInStable = (deckId: string, mode: BuilderMode) => {
    if (mode === 'COPY' && !user) {
      setShowAuthModal(true);
      return;
    }
    setCurrentTab('stable');
    window.location.hash = 'stable';
    setBuilderConfig({ id: deckId, mode });
  };

  const isInWaitingLobby =
    activeMatch !== null && activeMatch.state.phase === 'WAITING_FOR_PLAYERS';

  const resolvedLobby: LobbySnapshot | null = activeMatch
    ? activeMatch.lobby || {
        roomCode: activeMatch.state.roomId || 'LOBBY',
        roomName: `${activeMatch.state.players['0']?.displayName || 'Host'}'s Lobby`,
        mode: 'Casual',
        isPrivate: false,
        isRandomMatch: false,
        allowSpectators: true,
        createdAt: Date.now(),
        expiresAt: Date.now() + 15 * 60 * 1000,
        seats: {
          '0': activeMatch.state.players['0']?.displayName
            ? {
                displayName: activeMatch.state.players['0'].displayName,
                leader: activeMatch.state.players['0'].leader || null,
                ready: false,
                isConnected: true,
                isGuest: false,
              }
            : null,
          '1': activeMatch.state.players['1']?.displayName
            ? {
                displayName: activeMatch.state.players['1'].displayName,
                leader: activeMatch.state.players['1'].leader || null,
                ready: false,
                isConnected: true,
                isGuest: false,
              }
            : null,
        },
        spectatorCount: 0,
      }
    : null;

  return (
    <div className="app-container">
      {!activeMatch && (
        <Navbar
          currentTab={currentTab}
          setCurrentTab={handleTabChange}
          onOpenAuth={() => setShowAuthModal(true)}
          onOpenTutorial={() => setShowTutorialModal(true)}
          ponyTheme={ponyTheme}
          setPonyTheme={setPonyTheme}
          contrastMode={contrastMode}
          setContrastMode={setContrastMode}
        />
      )}

      <main className="main-content-area">
        <Routes>
          <Route path="/verify" element={<VerifyEmailRoute />} />
          <Route
            path="*"
            element={
              activeMatch ? (
                isInWaitingLobby && resolvedLobby ? (
                  <MatchLobbyView
                    ws={activeMatch.ws}
                    lobby={resolvedLobby}
                    seat={activeMatch.seat}
                    onLeaveLobby={handleLeaveMatch}
                  />
                ) : (
                  <GameBoard
                    ws={activeMatch.ws}
                    gameState={activeMatch.state}
                    seat={activeMatch.seat}
                    isReconnecting={activeMatch.isReconnecting}
                    onLeaveMatch={handleLeaveMatch}
                  />
                )
              ) : (
                <>
                  {currentTab === 'hub' && (
                    <MainHub
                      onMatchJoined={handleMatchJoined}
                      onNavigateTab={handleTabChange}
                    />
                  )}
                  {currentTab === 'stable' &&
                    (builderConfig ? (
                      <DeckBuilder
                        deckId={builderConfig.id}
                        mode={builderConfig.mode}
                        onClose={() => setBuilderConfig(null)}
                      />
                    ) : (
                      <StableHub
                        currentUserId={user?.id?.toString() || ''}
                        onOpenBuilder={(id, mode) => setBuilderConfig({ id, mode })}
                      />
                    ))}
                  {currentTab === 'collection' && (
                    <CollectionBinder onBackToStable={() => handleTabChange('stable')} />
                  )}
                  {currentTab === 'shop' && <ShopView />}
                  {currentTab === 'community' && (
                    <CommunityDecksHub
                      onViewDeckInBuilder={(id) => openDeckInStable(id, 'VIEW')}
                      onCopyDeckToStable={(id) => openDeckInStable(id, 'COPY')}
                    />
                  )}
                  {currentTab === 'standings' && (
                    <StandingsHub
                      currentUser={user}
                      onQueueRanked={() => handleTabChange('hub')}
                    />
                  )}
                  {currentTab === 'fanPage' && <FanPageHub currentUser={user} />}
                  {currentTab === 'rules' && <RulesGlossaryTab />}
                  {currentTab === 'admin' && (isAdmin ? <AdminPanel /> : null)}
                </>
              )
            }
          />
        </Routes>
      </main>

      {showAuthModal && (
        <AuthModal
          onClose={() => {
            sessionStorage.setItem('mlp_guest_acknowledged', '1');
            setShowAuthModal(false);
          }}
          onContinueAsGuest={() => {
            sessionStorage.setItem('mlp_guest_acknowledged', '1');
            setShowAuthModal(false);
          }}
          onOpenTutorial={() => setShowTutorialModal(true)}
        />
      )}

      <SiteTourModal
        isOpen={showTutorialModal}
        onClose={handleCloseTour}
        onNavigateTab={handleTabChange}
        isGuest={!user}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}
```[cite: 18, 20]

### 3. Updated `1_frontend/src/components/Navbar.tsx` & `1_frontend/src/components/Navbar.css`

```tsx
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

const PONY_THEME_OPTIONS: { id: PonyThemeId; label: string }[] = [  { id: 'royal', label: '👑 Royal Equestria' },  { id: 'twilight', label: '🔮 Twilight Sparkle' },  { id: 'rainbow', label: '🌈 Rainbow Dash' },  { id: 'applejack', label: '🍎 Applejack' },  { id: 'rarity', label: '💎 Rarity' },  { id: 'fluttershy', label: '🦋 Fluttershy' },  { id: 'pinkie', label: '🎈 Pinkie Pie' },];

const CONTRAST_MODE_OPTIONS: { id: ContrastModeId; label: string }[] = [  { id: 'standard', label: '✨ Standard' },  { id: 'uniform', label: '🫧 Uniform / Low-Glare' },  { id: 'light', label: '☀️ Light' },  { id: 'dark', label: '🌙 Dark' },];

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

  const navItems = [    { id: 'hub', label: '🏰 Main Hub' },    { id: 'stable', label: '🐎 The Stable' },    { id: 'collection', label: '📖 Binder' },    { id: 'shop', label: '🛍️ Pony Shop' },    { id: 'community', label: '🌟 Current Meta' },    { id: 'standings', label: '🏆 Standings' },    { id: 'fanPage', label: '🎨 Fan Page' },    { id: 'rules', label: '📜 Rules' },  ];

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
```[cite: 18, 20]

```css
@import url('https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@700;900&family=Nunito:wght@700;800;900&display=swap');

.mlp-navbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  background:
    repeating-linear-gradient(
      90deg,
      rgba(255, 255, 255, 0.03) 0px,
      rgba(255, 255, 255, 0.03) 2px,
      transparent 2px,
      transparent 16px
    ),
    linear-gradient(
      180deg,
      var(--ui-nav-bg-start) 0%,
      var(--ui-nav-bg-mid) 48%,
      var(--ui-nav-bg-end) 100%
    );
  padding: 8px 14px;
  border-top: 3px solid var(--ui-nav-border-top);
  border-bottom: 4px solid var(--ui-nav-border-bottom);
  box-shadow:
    0 8px 24px rgba(0, 0, 0, 0.55),
    inset 0 2px 6px rgba(253, 224, 71, 0.35),
    inset 0 -3px 8px rgba(0, 0, 0, 0.65);
  font-family: 'Nunito', sans-serif;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  z-index: 1000;
  position: sticky;
  top: 0;
  gap: 8px;
}

/* Stylized Golden Emblem Logo */
.nav-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 5px 11px;
  border-radius: 999px;
  background: radial-gradient(circle at 50% 0%, rgba(147, 51, 234, 0.45), rgba(30, 12, 46, 0.78));
  border: 2px solid var(--ui-nav-border-top);
  box-shadow:
    0 4px 14px rgba(0, 0, 0, 0.5),
    0 0 18px var(--ui-nav-glow),
    inset 0 1px 4px rgba(255, 255, 255, 0.4);
  transition: transform 0.22s ease, box-shadow 0.22s ease;
  white-space: nowrap;
  flex-shrink: 0;
}

.nav-brand:hover {
  transform: scale(1.03);
  box-shadow:
    0 6px 18px rgba(0, 0, 0, 0.6),
    0 0 26px var(--ui-nav-glow);
}

.nav-brand-crest {
  font-size: 16px;
  filter: drop-shadow(0 2px 6px rgba(253, 224, 71, 0.8));
}

.nav-brand-title {
  font-family: 'Cinzel Decorative', serif;
  font-weight: 900;
  font-size: 14px;
  letter-spacing: 0.4px;
  background: linear-gradient(180deg, #fffbeb 0%, #fde047 45%, #f59e0b 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.85));
}

/* Centered Uniform Carved Scroll / Plaque Tabs */
.nav-tabs-centered-beam {
  display: flex;
  flex: 1 1 auto;
  justify-content: center;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}

.nav-tab-btn {
  width: auto;
  min-width: 0;
  height: 34px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: linear-gradient(180deg, #fffbeb 0%, #fef3c7 55%, #fde68a 100%);
  color: #451a03;
  border: 2px solid var(--ui-nav-border-bottom);
  border-radius: 10px;
  cursor: pointer;
  font-family: 'Nunito', sans-serif;
  font-weight: 900;
  font-size: 11.5px;
  white-space: nowrap;
  flex-shrink: 0;
  box-shadow:
    0 3px 8px rgba(0, 0, 0, 0.45),
    inset 0 1px 2px rgba(255, 255, 255, 0.85);
  transition: transform 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}

.nav-tab-btn:hover {
  transform: translateY(-2px);
  background: linear-gradient(180deg, #ffffff 0%, #fde047 100%);
  border-color: #fff;
  box-shadow: 0 6px 14px var(--ui-nav-glow);
}

.nav-tab-btn.active {
  background: linear-gradient(135deg, var(--ui-accent) 0%, var(--ui-accent-secondary) 70%, #3b0764 100%);
  color: #fffdf7;
  border: 2px solid var(--ui-nav-border-top);
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
  box-shadow:
    0 0 16px var(--ui-nav-glow),
    inset 0 2px 4px rgba(255, 255, 255, 0.35);
}

.nav-tab-btn.tab-admin {
  background: linear-gradient(180deg, #fee2e2 0%, #fecaca 100%);
  color: #7f1d1d;
  border-color: #f87171;
}

.nav-tab-btn.tab-admin.active {
  background: linear-gradient(135deg, #dc2626 0%, #991b1b 100%);
  color: #fff;
  border-color: #ffd700;
}

/* Right Theme, Auth, Report Bug & Live Pony Points Widget */
.nav-auth-container {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
  min-width: 0;
}

.nav-theme-select {
  background: var(--ui-surface-bg);
  color: var(--ui-text);
  border: 2px solid var(--ui-border);
  border-radius: 999px;
  padding: 5px 10px;
  font-family: 'Nunito', sans-serif;
  font-weight: 800;
  font-size: 11px;
  cursor: pointer;
  outline: none;
}

.nav-theme-select:focus {
  border-color: var(--ui-nav-border-top);
}

.nav-bug-report-btn {
  background: rgba(244, 63, 94, 0.22);
  color: #fecdd3;
  border: 2px solid #fb7185;
  padding: 5px 10px;
  border-radius: 999px;
  font-family: 'Nunito', sans-serif;
  font-weight: 900;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.18s ease, background 0.18s ease;
}

.nav-bug-report-btn:hover {
  transform: translateY(-1px);
  background: rgba(244, 63, 94, 0.42);
  color: #fff;
}

.user-profile-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.points-badge {
  background: linear-gradient(135deg, #fde047 0%, #f59e0b 100%);
  color: #451a03;
  border: 2px solid #fffbeb;
  padding: 5px 10px;
  border-radius: 999px;
  font-weight: 900;
  font-size: 11.5px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.user-profile-widget {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(24, 10, 38, 0.85);
  padding: 4px 9px;
  border-radius: 999px;
  border: 2px solid var(--ui-accent);
}

.user-welcome {
  font-weight: 800;
  font-size: 11px;
  color: var(--ui-text);
  white-space: nowrap;
}

.auth-action-btn {
  background: linear-gradient(135deg, var(--ui-accent), var(--ui-accent-secondary));
  color: #fff;
  border: 2px solid var(--ui-nav-border-top);
  padding: 5px 11px;
  border-radius: 999px;
  font-family: 'Nunito', sans-serif;
  font-weight: 900;
  font-size: 11.5px;
  cursor: pointer;
  transition: transform 0.18s ease, filter 0.18s ease;
  white-space: nowrap;
}

.auth-action-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
}

.logout-btn {
  background: #4b5563;
  border-color: #9ca3af;
  padding: 4px 8px;
  font-size: 10.5px;
}

/* Global Bug Report Modal */
.nav-bug-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(12, 4, 24, 0.85);
  backdrop-filter: blur(6px);
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.nav-bug-modal {
  background: radial-gradient(circle at top, var(--ui-panel-bg) 0%, var(--ui-surface-bg) 100%);
  border: 3px solid var(--ui-nav-border-top);
  border-radius: 24px;
  padding: 24px 28px;
  max-width: 480px;
  width: 100%;
  color: var(--ui-text);
  font-family: 'Nunito', sans-serif;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.9);
}

.nav-bug-modal h3 {
  margin: 0 0 6px;
  color: var(--ui-highlight);
  font-size: 1.35rem;
}

.nav-bug-modal p {
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--ui-text-muted);
}

.nav-bug-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.nav-bug-form label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ui-text);
}

.nav-bug-form select,
.nav-bug-form textarea {
  width: 100%;
  padding: 10px 12px;
  background: var(--ui-surface-bg);
  border: 2px solid var(--ui-border);
  border-radius: 12px;
  color: var(--ui-text);
  font-family: 'Nunito', sans-serif;
  font-size: 13.5px;
  box-sizing: border-box;
  outline: none;
}

.nav-bug-form select:focus,
.nav-bug-form textarea:focus {
  border-color: var(--ui-nav-border-top);
}

.nav-bug-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

.nav-bug-cancel-btn {
  background: transparent;
  border: 1.5px solid var(--ui-border);
  color: var(--ui-text-muted);
  border-radius: 999px;
  padding: 7px 14px;
  font-family: 'Nunito', sans-serif;
  font-weight: 800;
  font-size: 12px;
  cursor: pointer;
}

@media (max-width: 1520px) {
  .mlp-navbar {
    justify-content: space-between;
    padding: 8px 12px;
  }
  .nav-tabs-centered-beam {
    order: 3;
    flex-basis: 100%;
    justify-content: center;
    margin-top: 4px;
  }
  .nav-tab-btn {
    height: 32px;
    padding: 0 8px;
    font-size: 11px;
  }
}