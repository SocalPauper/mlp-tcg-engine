import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { fetchWithSWR } from '../utils/tabCache';
import './MatchLobbyView.css';

export interface LobbySeatInfo {
  displayName: string;
  deckId?: string;
  deckName?: string;
  leader?: {
    id: string;
    name: string;
    element?: string;
    imageUrl?: string;
  } | null;
  ready: boolean;
  isConnected: boolean;
  isGuest: boolean;
}

export interface LobbySnapshot {
  roomCode: string;
  roomName: string;
  mode: string;
  isPrivate: boolean;
  isRandomMatch: boolean;
  allowSpectators: boolean;
  createdAt: number;
  expiresAt: number;
  seats: {
    '0': LobbySeatInfo | null;
    '1': LobbySeatInfo | null;
  };
  spectatorCount: number;
}

interface SelectableDeck {
  id: string;
  name: string;
  element: string;
  is_starter: boolean;
}

interface MatchLobbyViewProps {
  ws: WebSocket;
  lobby: LobbySnapshot;
  seat: '0' | '1' | 'spectator';
  onLeaveLobby: () => void;
}

const CARD_BACK_URL = 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';

export default function MatchLobbyView({
  ws,
  lobby,
  seat,
  onLeaveLobby,
}: MatchLobbyViewProps) {
  const normalizedSeat = String(seat) as '0' | '1' | 'spectator';
  const [copiedCode, setCopiedCode] = useState(false);
  const [decks, setDecks] = useState<SelectableDeck[]>([]);
  const [pendingReady, setPendingReady] = useState<boolean | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((lobby.expiresAt - Date.now()) / 1000))
  );

  const mySeatInfo =
    normalizedSeat === '0' || normalizedSeat === '1' ? lobby.seats[normalizedSeat] : null;
  const bothSeated = Boolean(lobby.seats['0'] && lobby.seats['1']);

  useEffect(() => {
    setPendingReady(null);
  }, [lobby]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.floor((lobby.expiresAt - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [lobby.expiresAt]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const applyDeckRows = (rows: any) => {
      if (Array.isArray(rows) && rows.length > 0) {
        const filtered = token
          ? rows
          : rows.filter((d: any) => d.is_starter || String(d.id).startsWith('starter-'));
        setDecks(
          filtered.map((d: any) => ({
            id: d.id,
            name: d.name,
            element: d.element || 'Everyday',
            is_starter: Boolean(d.is_starter || String(d.id).startsWith('starter-')),
          }))
        );
      }
    };

    fetchWithSWR<any[]>(
      `decks:list:${token ? 'auth' : 'guest'}`,
      async () => {
        const res = await fetch(`${API_BASE_URL}/api/decks`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        return res.ok ? res.json() : [];
      },
      {
        maxAgeMs: 20_000,
        onBackgroundUpdate: applyDeckRows,
      }
    )
      .then(applyDeckRows)
      .catch(() => {});
  }, []);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(lobby.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleToggleReady = () => {
    if (!mySeatInfo) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      alert('Connection to lobby was interrupted. Please close and re-open the lobby.');
      return;
    }
    const currentEffectiveReady =
      pendingReady !== null ? pendingReady : Boolean(mySeatInfo.ready);
    const nextReady = !currentEffectiveReady;
    const token = localStorage.getItem('token') || undefined;
    setPendingReady(nextReady);
    ws.send(
      JSON.stringify({
        type: 'LOBBY_READY',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        ready: nextReady,
      })
    );
  };

  const handleDeckChange = (newDeckId: string) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const token = localStorage.getItem('token') || undefined;
    localStorage.setItem('mlp_last_deck_id', newDeckId);
    setPendingReady(false);
    ws.send(
      JSON.stringify({
        type: 'LOBBY_CHANGE_DECK',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        deckId: newDeckId,
      })
    );
  };

  const handleKickChallenger = () => {
    if (!ws || ws.readyState !== WebSocket.OPEN || normalizedSeat !== '0') return;
    const token = localStorage.getItem('token') || undefined;
    ws.send(
      JSON.stringify({
        type: 'LOBBY_KICK_GUEST',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
      })
    );
  };

  const handleLeave = () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    onLeaveLobby();
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const renderSeatCard = (slotKey: '0' | '1', label: string) => {
    const info = lobby.seats[slotKey];
    const isMe = normalizedSeat === slotKey;
    const effectiveReady =
      isMe && pendingReady !== null ? pendingReady : Boolean(info?.ready);

    return (
      <div
        className={`lobby-seat-card ${info ? 'occupied' : ''} ${
          effectiveReady ? 'is-ready' : ''
        }`}
      >
        <span className="lobby-seat-role">
          {label} {isMe ? '(You)' : ''}
        </span>

        {info ? (
          <>
            <div className="lobby-leader-frame">
              <img
                src={info.leader?.imageUrl || CARD_BACK_URL}
                alt={info.leader?.name || 'Main Character'}
              />
            </div>

            <div className="lobby-player-name">
              <span>{info.displayName}</span>
              {info.isGuest && <span className="lobby-guest-tag">Guest</span>}
            </div>

            <div className="lobby-deck-badge">
              🃏 {info.deckName || 'Starter Deck'}
            </div>

            {isMe && decks.length > 0 && (
              <select
                className="lobby-deck-select"
                value={info.deckId || 'starter-sd01'}
                onChange={(e) => handleDeckChange(e.target.value)}
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.element})
                  </option>
                ))}
              </select>
            )}

            <div className={`lobby-status-pill ${effectiveReady ? 'ready' : ''}`}>
              {effectiveReady ? '✓ Ready to Duel' : '⏳ Selecting / Not Ready'}
            </div>

            {normalizedSeat === '0' && slotKey === '1' && (
              <button
                type="button"
                className="lobby-kick-btn"
                onClick={handleKickChallenger}
              >
                ✖ Remove Player
              </button>
            )}
          </>
        ) : (
          <div className="lobby-empty-seat">
            <div className="lobby-waiting-orb">🦄</div>
            <strong style={{ color: '#fff', fontSize: '16px' }}>Waiting for Opponent...</strong>
            <span style={{ fontSize: '13px', maxWidth: '240px', lineHeight: 1.45 }}>
              Share room code <strong>{lobby.roomCode}</strong> or wait for a duelist to join from Live Lobbies.
            </span>
          </div>
        )}
      </div>
    );
  };

  const isCurrentlyReady =
    pendingReady !== null ? pendingReady : Boolean(mySeatInfo?.ready);

  return (
    <div className="lobby-viewport">
      <div className="lobby-cloud-card">
        <div className="lobby-header">
          <div>
            <div className="lobby-mode-kicker">
              {lobby.isPrivate ? '🔒 Private Match Lobby' : '🌐 Open Match Lobby'} • {lobby.mode}
            </div>
            <h2 className="lobby-title">{lobby.roomName}</h2>
          </div>

          <div className="lobby-header-pills">
            <button type="button" className="lobby-code-pill" onClick={handleCopyCode}>
              Room Code: {lobby.roomCode} {copiedCode ? '✓ Copied!' : '📋'}
            </button>
            <span
              className="lobby-ttl-pill"
              title="Inactive lobbies automatically close to prevent abandoned rooms"
            >
              ⏳ Auto-close in {mins}:{secs}
            </span>
          </div>
        </div>

        <div className="lobby-seats-stage">
          {renderSeatCard('0', 'Host (Seat 1)')}
          <div className="lobby-vs-divider" aria-hidden="true">
            <div className="lobby-vs-medallion">VS</div>
          </div>
          {renderSeatCard('1', 'Challenger (Seat 2)')}
        </div>

        <div className="lobby-footer-bar">
          <button
            type="button"
            className="lobby-leave-btn"
            style={{ position: 'relative', zIndex: 10 }}
            onClick={handleLeave}
          >
            {normalizedSeat === '0' ? '✖ Close Lobby' : '← Leave Lobby'}
          </button>

          <div className="lobby-hint-text" style={{ pointerEvents: 'none' }}>
            {!bothSeated
              ? '✨ Waiting for a challenger to join this room...'
              : '⚔️ Both players seated! Click Ready to launch the match.'}
          </div>

          {mySeatInfo && (
            <button
              type="button"
              className={`lobby-ready-btn ${isCurrentlyReady ? 'is-ready' : ''}`}
              style={{ position: 'relative', zIndex: 10, pointerEvents: 'auto' }}
              onClick={handleToggleReady}
            >
              {isCurrentlyReady ? '✓ Ready! (Click to Unready)' : '✨ Ready Up!'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}