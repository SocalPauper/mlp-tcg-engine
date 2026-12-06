import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { fetchWithSWR } from '../utils/tabCache';
import './MatchLobbyView.css';

export interface LobbySeatInfo {
  displayName: string;
  deckId?: string;
  deckName?: string;
  deckboxIds?: string[];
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
  matchFormat?: 'BO1' | 'BO3';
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
const MAX_DECKBOX_SLOTS = 3;

export default function MatchLobbyView({
  ws,
  lobby,
  seat,
  onLeaveLobby,
}: MatchLobbyViewProps) {
  const normalizedSeat = String(seat) as '0' | '1' | 'spectator';
  const isBo3 = lobby.matchFormat === 'BO3';
  const [copiedCode, setCopiedCode] = useState(false);
  const [decks, setDecks] = useState<SelectableDeck[]>([]);
  const [deckboxSlots, setDeckboxSlots] = useState<string[]>(['starter-sd01']);
  const [pendingReady, setPendingReady] = useState<boolean | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((lobby.expiresAt - Date.now()) / 1000))
  );

  const mySeatInfo =
    normalizedSeat === '0' || normalizedSeat === '1' ? lobby.seats[normalizedSeat] : null;
  const bothSeated = Boolean(lobby.seats['0'] && lobby.seats['1']);

  useEffect(() => {
    setPendingReady(null);
    if (mySeatInfo) {
      const fromLobby =
        Array.isArray(mySeatInfo.deckboxIds) && mySeatInfo.deckboxIds.length > 0
          ? mySeatInfo.deckboxIds
          : [mySeatInfo.deckId || 'starter-sd01'];
      setDeckboxSlots(fromLobby.slice(0, MAX_DECKBOX_SLOTS));
    }
  }, [lobby, mySeatInfo?.deckId, mySeatInfo?.deckboxIds]);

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
    const activeDeckId = deckboxSlots[0] || mySeatInfo.deckId || 'starter-sd01';
    setPendingReady(nextReady);
    ws.send(
      JSON.stringify({
        type: 'LOBBY_READY',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        deckId: activeDeckId,
        deckboxIds: isBo3 ? deckboxSlots : [activeDeckId],
        ready: nextReady,
      })
    );
  };

  const syncDeckSelection = (nextSlots: string[]) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const primaryDeckId = nextSlots[0] || 'starter-sd01';
    const token = localStorage.getItem('token') || undefined;
    localStorage.setItem('mlp_last_deck_id', primaryDeckId);
    setDeckboxSlots(nextSlots);
    setPendingReady(false);
    ws.send(
      JSON.stringify({
        type: 'LOBBY_CHANGE_DECK',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        deckId: primaryDeckId,
        deckboxIds: isBo3 ? nextSlots : [primaryDeckId],
      })
    );
  };

  const handleDeckChange = (newDeckId: string) => {
    const updated = [newDeckId, ...deckboxSlots.slice(1)];
    syncDeckSelection(updated);
  };

  const handleDeckboxSlotChange = (slotIdx: number, newDeckId: string) => {
    const updated = [...deckboxSlots];
    updated[slotIdx] = newDeckId;
    syncDeckSelection(updated);
  };

  const handleAddDeckboxSlot = () => {
    if (deckboxSlots.length >= MAX_DECKBOX_SLOTS) return;
    const fallbackDeck =
      decks.find((d) => !deckboxSlots.includes(d.id))?.id ||
      decks[0]?.id ||
      'starter-sd01';
    syncDeckSelection([...deckboxSlots, fallbackDeck]);
  };

  const handleRemoveDeckboxSlot = (slotIdx: number) => {
    if (slotIdx === 0 || deckboxSlots.length <= 1) return;
    const updated = deckboxSlots.filter((_, idx) => idx !== slotIdx);
    syncDeckSelection(updated);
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
              {isBo3 && (
                <span>
                  {' '}
                  • Deckbox ({(isMe ? deckboxSlots.length : info.deckboxIds?.length) || 1}/
                  {MAX_DECKBOX_SLOTS})
                </span>
              )}
            </div>

            {isMe && decks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                <select
                  className="lobby-deck-select"
                  value={deckboxSlots[0] || info.deckId || 'starter-sd01'}
                  onChange={(e) => handleDeckChange(e.target.value)}
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isBo3 ? `Game 1 Deck: ${d.name} (${d.element})` : `${d.name} (${d.element})`}
                    </option>
                  ))}
                </select>

                {isBo3 &&
                  deckboxSlots.slice(1).map((extraDeckId, idx) => {
                    const slotNum = idx + 2;
                    return (
                      <div key={`box-slot-${slotNum}`} style={{ display: 'flex', gap: '4px' }}>
                        <select
                          className="lobby-deck-select"
                          value={extraDeckId}
                          onChange={(e) => handleDeckboxSlotChange(slotNum - 1, e.target.value)}
                        >
                          {decks.map((d) => (
                            <option key={d.id} value={d.id}>
                              Swap #{slotNum}: {d.name} ({d.element})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="lobby-kick-btn"
                          style={{ padding: '0 8px' }}
                          onClick={() => handleRemoveDeckboxSlot(slotNum - 1)}
                          title="Remove swap deck"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}

                {isBo3 && deckboxSlots.length < MAX_DECKBOX_SLOTS && (
                  <button
                    type="button"
                    className="lobby-kick-btn"
                    onClick={handleAddDeckboxSlot}
                  >
                    + Add Swap Deck ({deckboxSlots.length}/{MAX_DECKBOX_SLOTS})
                  </button>
                )}
              </div>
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
              {lobby.isPrivate ? '🔒 Private Match Lobby' : '🌐 Open Match Lobby'} • {lobby.mode} •{' '}
              {isBo3 ? '🏆 Best of 3 (Up to 3 Decks)' : '⚡ Best of 1'}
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
              : isBo3
              ? '🏆 Best-of-3 ready! Pack up to 3 decks in your Deckbox to swap between games.'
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