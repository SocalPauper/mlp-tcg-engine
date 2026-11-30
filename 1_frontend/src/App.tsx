import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from './config';
import Navbar from './components/Navbar';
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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const verifyLiveSession = async () => {
      const token = localStorage.getItem('token');
      try {
        const { data } = await axios.get(`${API_BASE_URL}/api/auth/me`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (data.user) setUser(data.user);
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
    setUser(data.user || data);
  };

  const register = async (formData: any) => {
    const { data } = await axios.post(`${API_BASE_URL}/api/auth/register`, formData);
    if (data.token) {
      localStorage.setItem('token', data.token);
    }
    setUser(data.user || data);
  };

  const logout = async () => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/logout`);
    } finally {
      localStorage.removeItem('token');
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

const TUTORIAL_STEPS = [
  {
    title: '1. Your Mane Character & Story Stages',
    body: 'Each duel centers on your Mane Character and 4 sequential Story Stages. Advance through all 4 Story Stages by winning unblocked lanes during Contact to win the game!',
  },
  {
    title: '2. Force of Harmony (Scenes)',
    body: 'At the start of your turn, you draw 1 card and flip 1 Scene face-up in your Scene Area. Tap face-up Scenes to pay the Force of Harmony cost for Characters, Events, and Items.',
  },
  {
    title: '3. Adventure Area Lanes (Left, Center, Right)',
    body: 'Deploy Characters into Left, Center, or Right lanes during your Main Phase. Characters can trigger Appear abilities when played, Adventure abilities on the field, or Farewell abilities when retired.',
  },
  {
    title: '4. Contact Phase & Inspiration Boosts',
    body: 'Enter Contact to resolve lanes from Left to Right. Both players may tap Scenes for Inspo Boosts (+1 Inspiration). Higher Inspiration wins the clash and retires the rival Character—or breaks through an open lane to advance your Story!',
  },
];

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

function AppContent() {
  const [currentTab, setCurrentTab] = useState<string>('hub');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const { user, loading, updateUserPoints } = useAuth();

  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);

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

  // Prompt new unauthenticated visitors once per browser session
  useEffect(() => {
    if (loading) return;
    if (!user && !sessionStorage.getItem('mlp_guest_acknowledged')) {
      setShowAuthModal(true);
    }
  }, [loading, user]);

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
          onOpenTutorial={() => {
            setTutorialStep(0);
            setShowTutorialModal(true);
          }}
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
          onOpenTutorial={() => {
            setTutorialStep(0);
            setShowTutorialModal(true);
          }}
        />
      )}

      {showTutorialModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(12, 4, 24, 0.88)',
            backdropFilter: 'blur(6px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setShowTutorialModal(false)}
        >
          <div
            style={{
              background: 'radial-gradient(circle at top, #3b0764 0%, #1a0b2e 100%)',
              border: '3px solid #ffd700',
              borderRadius: '28px',
              padding: '26px 30px',
              maxWidth: '540px',
              width: '100%',
              color: '#fce7f3',
              fontFamily: "'Nunito', sans-serif",
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.9)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '12px', color: '#ff9ebb', fontWeight: 900 }}>
              📘 NEW DUELIST TUTORIAL • STEP {tutorialStep + 1} OF {TUTORIAL_STEPS.length}
            </div>
            <h3 style={{ margin: '6px 0 10px', color: '#ffd700', fontSize: '1.35rem' }}>
              {TUTORIAL_STEPS[tutorialStep].title}
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '14px', color: '#f3e8ff', lineHeight: 1.55 }}>
              {TUTORIAL_STEPS[tutorialStep].body}
            </p>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={() => setShowTutorialModal(false)}
                style={{
                  background: 'transparent',
                  border: '1.5px solid #c084fc',
                  color: '#e9d5ff',
                  borderRadius: '999px',
                  padding: '8px 16px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Close Guide
              </button>

              <div style={{ display: 'flex', gap: '8px' }}>
                {tutorialStep > 0 && (
                  <button
                    type="button"
                    onClick={() => setTutorialStep((s) => s - 1)}
                    style={{
                      background: 'rgba(147, 51, 234, 0.35)',
                      border: '1.5px solid #c084fc',
                      color: '#fff',
                      borderRadius: '999px',
                      padding: '8px 16px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ← Back
                  </button>
                )}

                {tutorialStep < TUTORIAL_STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setTutorialStep((s) => s + 1)}
                    style={{
                      background: 'linear-gradient(135deg, #ff4d94, #a21caf)',
                      border: '2px solid #ffd700',
                      color: '#fff',
                      borderRadius: '999px',
                      padding: '8px 20px',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowTutorialModal(false);
                      setCurrentTab('rules');
                    }}
                    style={{
                      background: 'linear-gradient(135deg, #059669, #10b981)',
                      border: '2px solid #ffd700',
                      color: '#fff',
                      borderRadius: '999px',
                      padding: '8px 20px',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    Open Full Rules Glossary 📜
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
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