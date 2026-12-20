import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { getApiBaseUrl, getWsBaseUrl, isDevMode, setDevMode } from './config';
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
import MiniGamesHub from './components/minigames/MiniGamesHub';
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
  isAlphaTester?: boolean;
  is_alpha_tester?: boolean;
  mustChangePassword?: boolean;
  reward_points?: number;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (credentials: { username: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  register: (formData: any) => Promise<any>;
  updateUserPoints: (newPoints: number) => void;
  refreshUserSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_ME_TAB_CACHE_KEY = 'auth:me';
const PONY_THEME_STORAGE_KEY = 'mlp_pony_theme';
const CONTRAST_MODE_STORAGE_KEY = 'mlp_contrast_mode';

export type FontScaleId = 'normal' | 'large' | 'xlarge';
export type FontFamilyId = 'default' | 'readable';

const FONT_SCALE_STORAGE_KEY = 'mlp_font_scale';
const FONT_FAMILY_STORAGE_KEY = 'mlp_font_family';
const REDUCE_MOTION_STORAGE_KEY = 'mlp_reduce_motion';

const VALID_FONT_SCALES = new Set<FontScaleId>(['normal', 'large', 'xlarge']);
const VALID_FONT_FAMILIES = new Set<FontFamilyId>(['default', 'readable']);

function readSavedFontScale(): FontScaleId {
  const saved = localStorage.getItem(FONT_SCALE_STORAGE_KEY) as FontScaleId | null;
  return saved && VALID_FONT_SCALES.has(saved) ? saved : 'normal';
}

function readSavedFontFamily(): FontFamilyId {
  const saved = localStorage.getItem(FONT_FAMILY_STORAGE_KEY) as FontFamilyId | null;
  return saved && VALID_FONT_FAMILIES.has(saved) ? saved : 'default';
}

function readSavedReduceMotion(): boolean {
  return localStorage.getItem(REDUCE_MOTION_STORAGE_KEY) === 'true';
}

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

  const verifyLiveSession = async (skipCache = false) => {
    const token = localStorage.getItem('token');
    const apiBase = getApiBaseUrl();
    if (skipCache) {
      invalidateTabCache(AUTH_ME_TAB_CACHE_KEY);
    }
    try {
      const data = await fetchWithSWR<{ user?: User }>(
        `${AUTH_ME_TAB_CACHE_KEY}:${apiBase}:${token || 'guest'}`,
        async () => {
          const res = await axios.get(`${apiBase}/api/auth/me`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          return res.data;
        },
        {
          maxAgeMs: skipCache ? 0 : 10_000,
          onBackgroundUpdate: (freshData) => {
            if (freshData?.user) {
              setUser(freshData.user);
            }
          },
        }
      );
      if (data?.user) {
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    verifyLiveSession();
  }, []);

  const login = async (credentials: { username: string; password: string }) => {
    const { data } = await axios.post(`${getApiBaseUrl()}/api/auth/login`, credentials);
    if (data.token) {
      localStorage.setItem('token', data.token);
    }
    invalidateTabCache(AUTH_ME_TAB_CACHE_KEY);
    setUser(data.user || data);
  };

  const register = async (formData: any) => {
    const { data } = await axios.post(`${getApiBaseUrl()}/api/auth/register`, formData);
    if (data.token) {
      localStorage.setItem('token', data.token);
    }
    invalidateTabCache(AUTH_ME_TAB_CACHE_KEY);
    setUser(data.user || data);
    return data;
  };

  const logout = async () => {
    try {
      await axios.post(`${getApiBaseUrl()}/api/auth/logout`);
    } finally {
      localStorage.removeItem('token');
      clearTabCache();
      setUser(null);
    }
  };

  const updateUserPoints = (newPoints: number) => {
    setUser((prev) => (prev ? { ...prev, reward_points: newPoints } : prev));
  };

  const refreshUserSession = async () => {
    await verifyLiveSession(true);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        loading,
        login,
        logout,
        register,
        updateUserPoints,
        refreshUserSession,
      }}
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
  'arcade',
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
  if (rawHash === 'minigames') return 'arcade';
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

    fetch(`${getApiBaseUrl()}/api/auth/verify?token=${token}`)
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

function isSeriesFinished(state: any): boolean {
  const series = state?.seriesState;
  if (!series) return state?.phase === 'GAME_OVER';
  const w0 = Number(series.wins?.['0'] || 0);
  const w1 = Number(series.wins?.['1'] || 0);
  return state?.phase === 'GAME_OVER' && (w0 >= 2 || w1 >= 2);
}

function AppContent() {
  const [currentTab, setCurrentTab] = useState<string>(() => readInitialTabFromHash());
  const [ponyTheme, setPonyTheme] = useState<PonyThemeId>(() => readSavedPonyTheme());
  const [contrastMode, setContrastMode] = useState<ContrastModeId>(() => readSavedContrastMode());
  const [fontScale, setFontScale] = useState<FontScaleId>(() => readSavedFontScale());
  const [fontFamily, setFontFamily] = useState<FontFamilyId>(() => readSavedFontFamily());
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => readSavedReduceMotion());
  const [devModeEnabled, setDevModeEnabled] = useState<boolean>(() => isDevMode());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const { user, loading, updateUserPoints } = useAuth();

  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);

  useEffect(() => {
    if (loading) return;
    if (!isAdmin && devModeEnabled) {
      setDevMode(false);
      setDevModeEnabled(false);
    }
  }, [loading, isAdmin, devModeEnabled]);

  useEffect(() => {
    document.documentElement.dataset.ponyTheme = ponyTheme;
    localStorage.setItem(PONY_THEME_STORAGE_KEY, ponyTheme);
  }, [ponyTheme]);

  useEffect(() => {
    document.documentElement.dataset.contrast = contrastMode;
    localStorage.setItem(CONTRAST_MODE_STORAGE_KEY, contrastMode);
  }, [contrastMode]);

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
    localStorage.setItem(FONT_SCALE_STORAGE_KEY, fontScale);
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.dataset.fontFamily = fontFamily;
    localStorage.setItem(FONT_FAMILY_STORAGE_KEY, fontFamily);
  }, [fontFamily]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, String(reduceMotion));
  }, [reduceMotion]);

  const [builderConfig, setBuilderConfig] = useState<{ id: string | null; mode: BuilderMode } | null>(
    null
  );
  const [isBuilderDirty, setIsBuilderDirty] = useState<boolean>(false);
  const [pendingNavTab, setPendingNavTab] = useState<string | null>(null);
  const builderSaveAndLeaveRef = useRef<(() => Promise<boolean>) | null>(null);

  const [activeMatch, setActiveMatch] = useState<{
    ws: WebSocket;
    state: LiveGameState;
    lobby?: LobbySnapshot;
    seat: '0' | '1' | 'spectator';
    isReconnecting?: boolean;
  } | null>(null);

  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalLeaveRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, []);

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

  useEffect(() => {
    if (loading) return;
    if ((window.location.hash || '').startsWith('#reset-password')) {
      setShowAuthModal(true);
      return;
    }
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
          if (isSeriesFinished(data.state)) {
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
            if (!saved?.roomCode || !saved?.sessionToken) {
              localStorage.removeItem(MATCH_SESSION_KEY);
              setActiveMatch(null);
              return;
            }
            const wsUrl = getWsBaseUrl();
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
        const wsUrl = getWsBaseUrl();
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

  const handleToggleDevMode = () => {
    if (!isAdmin) return;
    const nextDev = !devModeEnabled;
    setDevMode(nextDev);
    setDevModeEnabled(nextDev);
    if (activeMatch) {
      handleLeaveMatch();
    }
    clearTabCache();
    localStorage.removeItem(MATCH_SESSION_KEY);
    window.location.reload();
  };

  const executeTabChange = (tab: string) => {
    if (tab === 'admin' && !isAdmin) {
      return;
    }
    if (activeMatch) {
      handleLeaveMatch();
    }
    setIsBuilderDirty(false);
    setPendingNavTab(null);
    setCurrentTab(tab);
    window.location.hash = tab;
    if (tab !== 'stable') {
      setBuilderConfig(null);
    }
  };

  const handleTabChange = (tab: string) => {
    if (tab === 'admin' && !isAdmin) return;
    if (currentTab === 'stable' && builderConfig && isBuilderDirty && tab !== 'stable') {
      setPendingNavTab(tab);
      return;
    }
    executeTabChange(tab);
  };

  const openDeckInStable = (deckId: string, mode: BuilderMode) => {
    if (mode === 'COPY' && !user) {
      setShowAuthModal(true);
      return;
    }
    setIsBuilderDirty(false);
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
        matchFormat: (activeMatch.state as any).seriesState?.format || 'BO1',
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
          devMode={isAdmin && devModeEnabled}
          onToggleDevMode={handleToggleDevMode}
          fontScale={fontScale}
          setFontScale={setFontScale}
          fontFamily={fontFamily}
          setFontFamily={setFontFamily}
          reduceMotion={reduceMotion}
          setReduceMotion={setReduceMotion}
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
                        onDirtyChange={setIsBuilderDirty}
                        registerSaveHandler={(fn) => {
                          builderSaveAndLeaveRef.current = fn;
                        }}
                        onClose={() => {
                          setIsBuilderDirty(false);
                          setBuilderConfig(null);
                        }}
                      />
                    ) : (
                      <StableHub
                        currentUserId={user?.id?.toString() || ''}
                        onOpenBuilder={(id, mode) => {
                          setIsBuilderDirty(false);
                          setBuilderConfig({ id, mode });
                        }}
                      />
                    ))}
                  {currentTab === 'collection' && (
                    <CollectionBinder onBackToStable={() => handleTabChange('stable')} />
                  )}
                  {currentTab === 'shop' && <ShopView />}
                  {currentTab === 'arcade' && <MiniGamesHub />}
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

      {pendingNavTab && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto', zIndex: 12000 }}
          onClick={() => setPendingNavTab(null)}
        >
          <div className="crop-modal-container" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, color: '#fde047' }}>⚠️ Unsaved Deck Changes</h3>
            <p style={{ fontSize: '13.5px', lineHeight: 1.5, marginTop: 0 }}>
              You have unsaved changes in your deck editor. Would you like to save your deck before leaving?
            </p>
            <div className="deck-actions-bar">
              <button
                type="button"
                className="action-btn save-btn"
                onClick={async () => {
                  const target = pendingNavTab;
                  if (builderSaveAndLeaveRef.current) {
                    const ok = await builderSaveAndLeaveRef.current();
                    if (ok && target) executeTabChange(target);
                  } else if (target) {
                    executeTabChange(target);
                  }
                }}
              >
                💾 Save &amp; Leave
              </button>
              <button
                type="button"
                className="action-btn clear-btn"
                onClick={() => {
                  const target = pendingNavTab;
                  if (target) executeTabChange(target);
                }}
              >
                Discard Changes
              </button>
              <button
                type="button"
                className="action-btn import-btn"
                onClick={() => setPendingNavTab(null)}
              >
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      )}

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