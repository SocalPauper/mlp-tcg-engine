import { WebSocket, WebSocketServer } from 'ws';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../../4_data/db.js';
import { verifyJwtToken } from '../middleware/authMiddleware.js';
import { invalidateAdminStatsCache } from '../routes/admin.js';
import {
  KayouGameState,
  CardDefinition,
  HydratedDeckPayload,
  MatchRewardSummary,
} from '../../3_engine/types.js';
import {
  createWaitingMatch,
  startSeatedMatch,
  chooseFirstPlayer,
  acknowledgeVsIntro,
  resolveMulligan,
  playCardFromHand,
  resolveTargetSelection,
  cancelTargetSelection,
  resolveHandChoice,
  activateCharacterAdventureAbility,
  activateManeLeaderAbility,
  startContactPhase,
  inspireInContact,
  passInspireInContact,
  acknowledgeClashAnimation,
  resolveBreakthroughChoice,
  acknowledgePlanReveal,
  acknowledgeStoryReveal,
  endTurn,
  forfeitMatch,
} from '../../3_engine/gameRules.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const startermaps: any[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../routes/StartingDecks.json'), 'utf-8')
);

const TURN_DURATION_MS = 180_000;
const PREMATCH_PHASE_TIMEOUT_MS = 90_000;
const CHOOSE_FIRST_PLAYER_TIMEOUT_MS = 20_000;
const BETWEEN_GAMES_TIMEOUT_MS = 90_000;
const DISCONNECT_GRACE_MS = 180_000;
const RANKED_REMATCH_COOLDOWN_MS = 10 * 60 * 1000;
const WAITING_ROOM_TTL_MS = 10 * 60 * 1000;
const FINISHED_ROOM_TTL_MS = 2 * 60 * 1000;
const ABANDONED_ROOM_TTL_MS = 60 * 1000;
const MAX_DECKBOX_SIZE = 3;

const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const MAX_MESSAGES_PER_SECOND = 20;
const MAX_ACTIVE_ROOMS = 500;
const MAX_QUEUE_SIZE = 1_000;
const CARD_CACHE_TTL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 25_000;

interface SeriesState {
  format: 'BO1' | 'BO3';
  gameNumber: number;
  wins: Record<'0' | '1', number>;
  selectedDeckIndex: Record<'0' | '1', number>;
  nextGameReady: Record<'0' | '1', boolean>;
  deckboxSummaries: Record<'0' | '1', { deckId: string; deckName: string; leader: CardDefinition | null }[]>;
}

interface SeatConnection {
  ws: WebSocket | null;
  userId?: string;
  displayName: string;
  deckId?: string;
  deckName?: string;
  hydratedDeck?: HydratedDeckPayload;
  deckboxIds: string[];
  deckbox: { deckId: string; deckName: string; payload: HydratedDeckPayload }[];
  ready: boolean;
  sessionToken: string;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface GameRoom {
  roomCode: string;
  roomName: string;
  mode: string;
  matchFormat: 'BO1' | 'BO3';
  isRandomMatch: boolean;
  isRanked: boolean;
  isPrivate: boolean;
  allowSpectators: boolean;
  password?: string;
  createdAt: number;
  lastActivityAt: number;
  finishedAt?: number;
  state: KayouGameState & {
    seriesState?: SeriesState;
  };
  seats: Partial<Record<'0' | '1', SeatConnection>>;
  spectators: Set<WebSocket>;
  turnTimer?: ReturnType<typeof setTimeout>;
  forfeitedBySeat?: '0' | '1';
  rankedRecorded?: boolean;
  rewardsGranted?: boolean;
  matchArchived?: boolean;
  finalizingPromise?: Promise<void>;
}

interface QueuedPlayer {
  ws: WebSocket;
  userId?: string;
  displayName: string;
  deckId: string;
  deckboxIds?: string[];
  matchFormat: 'BO1' | 'BO3';
  mode: string;
  queuedAt: number;
}

const QUEUE_REWARD_CONFIG: Record<
  'QUICK_PLAY' | 'CASUAL' | 'RANKED',
  { win: number; loss: number; firstWin: number }
> = {
  QUICK_PLAY: { win: 25, loss: 10, firstWin: 25 },
  CASUAL: { win: 40, loss: 15, firstWin: 40 },
  RANKED: { win: 65, loss: 20, firstWin: 50 },
};

export class GameManager {
  private wss: WebSocketServer;
  private rooms: Map<string, GameRoom> = new Map();
  private quickPlayQueue: QueuedPlayer[] = [];
  private recentRankedOpponents: Map<string, { opponentId: string; timestamp: number }> = new Map();
  private socketActionTimestamps: WeakMap<WebSocket, number[]> = new WeakMap();
  private socketAliveMap: WeakMap<WebSocket, boolean> = new WeakMap();

  private cardCatalogCache: {
    expiresAt: number;
    byId: Map<string, CardDefinition>;
    typeByUpperId: Map<string, string>;
    metaByUpperId: Map<string, { rarity: string; element: string }>;
  } | null = null;

  private gcInterval?: ReturnType<typeof setInterval>;
  private heartbeatInterval?: ReturnType<typeof setInterval>;

  constructor(server: http.Server) {
    this.wss = new WebSocketServer({
      server,
      maxPayload: MAX_WS_PAYLOAD_BYTES,
    });
    this.setupListeners();
    this.startGarbageCollector();
    this.startHeartbeat();
  }

  private normalizeMatchFormat(raw: any): 'BO1' | 'BO3' {
    return String(raw || '').toUpperCase() === 'BO3' ? 'BO3' : 'BO1';
  }

  private normalizeDeckboxIds(primaryDeckId: string, rawDeckbox: any): string[] {
    const list: string[] = [];
    if (Array.isArray(rawDeckbox)) {
      for (const item of rawDeckbox) {
        const id = typeof item === 'string' ? item : item?.deckId || item?.id;
        if (id && !list.includes(String(id).trim())) {
          list.push(String(id).trim());
        }
        if (list.length >= MAX_DECKBOX_SIZE) break;
      }
    }
    const cleanPrimary = String(primaryDeckId || 'starter-sd01').trim();
    if (!list.includes(cleanPrimary)) {
      list.unshift(cleanPrimary);
    }
    return list.slice(0, MAX_DECKBOX_SIZE);
  }

  private syncSeriesState(room: GameRoom) {
    if (room.matchFormat !== 'BO3') {
      delete room.state.seriesState;
      return;
    }

    const prev = room.state.seriesState;
    const s0Box = room.seats['0']?.deckbox || [];
    const s1Box = room.seats['1']?.deckbox || [];

    room.state.seriesState = {
      format: 'BO3',
      gameNumber: prev?.gameNumber || 1,
      wins: prev?.wins ? { ...prev.wins } : { '0': 0, '1': 0 },
      selectedDeckIndex: prev?.selectedDeckIndex ? { ...prev.selectedDeckIndex } : { '0': 0, '1': 0 },
      nextGameReady: prev?.nextGameReady ? { ...prev.nextGameReady } : { '0': false, '1': false },
      deckboxSummaries: {
        '0': s0Box.map((d) => ({ deckId: d.deckId, deckName: d.deckName, leader: d.payload.leader })),
        '1': s1Box.map((d) => ({ deckId: d.deckId, deckName: d.deckName, leader: d.payload.leader })),
      },
    };
  }

  private recordGameCreatedMetric() {
    pool
      .query(
        `INSERT INTO game.site_metrics (metric_key, metric_value, updated_at)
         VALUES ('games_created', 1, NOW())
         ON CONFLICT (metric_key)
         DO UPDATE SET metric_value = game.site_metrics.metric_value + 1,
                       updated_at = NOW()`
      )
      .then(() => invalidateAdminStatsCache())
      .catch(() => {});
  }

  private async getCardCatalog() {
    const now = Date.now();
    if (this.cardCatalogCache && now < this.cardCatalogCache.expiresAt) {
      return this.cardCatalogCache;
    }

    const res = await pool.query(`SELECT * FROM game.cards;`);
    const byId = new Map<string, CardDefinition>();
    const typeByUpperId = new Map<string, string>();
    const metaByUpperId = new Map<string, { rarity: string; element: string }>();

    for (const row of res.rows) {
      const normalizedTraits = String(row.traits || '').trim();
      const def: CardDefinition = {
        id: row.id,
        cardNumber: row.id,
        name: row.name,
        type: row.card_type,
        element: row.element || 'Everyday',
        cost: Number(row.cost) || 0,
        power: Number(row.power) || 0,
        defense: Number(row.defense) || 0,
        traits: normalizedTraits,
        effectText: row.effect_text || '',
        imageUrl: row.image_url || '',
        rarity: row.rarity || 'C',
        setCode: row.set_code || 'BP01',
      };
      const lowerId = String(row.id).toLowerCase();
      const upperId = String(row.id).toUpperCase();
      byId.set(lowerId, def);
      typeByUpperId.set(upperId, String(row.card_type || '').toLowerCase());
      metaByUpperId.set(upperId, {
        rarity: String(row.rarity || 'C').toUpperCase(),
        element: String(row.element || 'Everyday'),
      });
    }

    this.cardCatalogCache = {
      expiresAt: now + CARD_CACHE_TTL_MS,
      byId,
      typeByUpperId,
      metaByUpperId,
    };
    return this.cardCatalogCache;
  }

  private startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      for (const client of this.wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;
        const isAlive = this.socketAliveMap.get(client);
        if (isAlive === false) {
          client.terminate();
          continue;
        }
        this.socketAliveMap.set(client, false);
        try {
          client.ping();
        } catch {
          client.terminate();
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private startGarbageCollector() {
    this.gcInterval = setInterval(() => {
      const now = Date.now();
      let roomsChanged = false;

      for (const [key, entry] of this.recentRankedOpponents.entries()) {
        if (now - entry.timestamp > RANKED_REMATCH_COOLDOWN_MS) {
          this.recentRankedOpponents.delete(key);
        }
      }

      this.quickPlayQueue = this.quickPlayQueue.filter(
        (q) => q.ws.readyState === WebSocket.OPEN && now - q.queuedAt < 10 * 60_000
      );

      for (const [code, room] of this.rooms.entries()) {
        for (const spec of Array.from(room.spectators)) {
          if (spec.readyState !== WebSocket.OPEN) {
            room.spectators.delete(spec);
          }
        }

        const seat0Open = room.seats['0']?.ws?.readyState === WebSocket.OPEN;
        const seat1Open = room.seats['1']?.ws?.readyState === WebSocket.OPEN;
        const noPlayersConnected = !seat0Open && !seat1Open;

        const isStaleWaiting =
          room.state.phase === 'WAITING_FOR_PLAYERS' &&
          (noPlayersConnected || now - room.lastActivityAt > WAITING_ROOM_TTL_MS);

        const isExpiredGameOver =
          room.state.phase === 'GAME_OVER' &&
          !room.state.seriesState &&
          (noPlayersConnected || now - (room.finishedAt || room.lastActivityAt) > FINISHED_ROOM_TTL_MS);

        const isAbandonedActive =
          noPlayersConnected && now - room.lastActivityAt > ABANDONED_ROOM_TTL_MS;

        if (isStaleWaiting || isExpiredGameOver || isAbandonedActive) {
          this.notifyRoomClosed(
            room,
            isStaleWaiting
              ? 'Room closed due to lobby inactivity.'
              : 'Match room expired and was cleaned up.'
          );
          this.clearRoomTimers(room);
          this.rooms.delete(code);
          roomsChanged = true;
        }
      }

      if (roomsChanged) {
        this.broadcastRoomList();
      }
    }, 15_000);
  }

  public shutdown() {
    if (this.gcInterval) clearInterval(this.gcInterval);
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    for (const room of this.rooms.values()) {
      this.notifyRoomClosed(room, 'Server restarting. Please reconnect shortly.');
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    this.quickPlayQueue = [];
    this.wss.close();
  }

  private purgeUserStaleWaitingRooms(userId: string | undefined, displayName: string) {
    let removed = false;
    for (const [code, room] of this.rooms.entries()) {
      if (room.state.phase !== 'WAITING_FOR_PLAYERS') continue;
      const hostSeat = room.seats['0'];
      if (!hostSeat) continue;
      const sameUser =
        (userId && hostSeat.userId === userId) ||
        hostSeat.displayName.toLowerCase() === displayName.toLowerCase();
      if (sameUser) {
        this.notifyRoomClosed(room, 'Replaced by a new lobby session.');
        this.clearRoomTimers(room);
        this.rooms.delete(code);
        removed = true;
      }
    }
    if (removed) this.broadcastRoomList();
  }

  private notifyRoomClosed(room: GameRoom, reason: string) {
    const payload = JSON.stringify({
      type: 'ROOM_CLOSED',
      roomCode: room.roomCode,
      reason,
    });
    for (const s of ['0', '1'] as const) {
      const ws = room.seats[s]?.ws;
      if (ws && ws.readyState === WebSocket.OPEN) {
        this.safeSend(ws, payload);
      }
    }
    for (const spec of room.spectators) {
      if (spec.readyState === WebSocket.OPEN) {
        this.safeSend(spec, payload);
      }
    }
  }

  private safeSend(ws: WebSocket, rawPayload: string) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 2 * 1024 * 1024) return;
    try {
      ws.send(rawPayload);
    } catch {
      // Socket closed concurrently
    }
  }

  private isSocketRateLimited(ws: WebSocket): boolean {
    const now = Date.now();
    const recent = (this.socketActionTimestamps.get(ws) || []).filter((t) => now - t < 1000);
    if (recent.length >= MAX_MESSAGES_PER_SECOND) return true;
    recent.push(now);
    this.socketActionTimestamps.set(ws, recent);
    return false;
  }

  private resolveVerifiedUserId(msg: any): string | undefined {
    if (msg?.token) {
      const decoded = verifyJwtToken(String(msg.token));
      if (decoded?.id) return String(decoded.id);
    }
    return undefined;
  }

  private async verifyAdminAccess(msg: any): Promise<boolean> {
    if (!msg?.token) return false;
    const decoded = verifyJwtToken(String(msg.token)) as any;
    if (!decoded?.id) return false;
    if (decoded.isAdmin === true || decoded.is_admin === true) return true;
    try {
      const { rows } = await pool.query(
        'SELECT is_admin FROM auth.users WHERE id = $1 LIMIT 1',
        [String(decoded.id)]
      );
      return Boolean(rows[0]?.is_admin === true);
    } catch {
      return false;
    }
  }

  private async isMaintenanceModeActive(): Promise<boolean> {
    try {
      const { rows } = await pool.query(
        `SELECT setting_value FROM auth.site_settings WHERE setting_key = 'maintenance_mode' LIMIT 1`
      );
      return rows[0]?.setting_value === 'true';
    } catch {
      return false;
    }
  }

  private setupListeners() {
    this.wss.on('connection', (ws: WebSocket) => {
      this.socketAliveMap.set(ws, true);

      ws.on('pong', () => {
        this.socketAliveMap.set(ws, true);
      });

      ws.on('message', async (rawData: WebSocket.RawData) => {
        try {
          if (this.isSocketRateLimited(ws)) return;
          const text = rawData.toString();
          if (Buffer.byteLength(text, 'utf8') > MAX_WS_PAYLOAD_BYTES) return;
          const message = JSON.parse(text);
          if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
            return;
          }
          await this.handleMessage(ws, message);
        } catch (err) {
          console.error('[WS MESSAGE ERROR]', err);
        }
      });

      ws.on('close', () => {
        this.handleDisconnect(ws);
      });

      ws.on('error', (err) => {
        console.error('[WS CLIENT ERROR]', err.message);
      });
    });
  }

  private getClientIp(ws: WebSocket): string {
    return String((ws as any)?._socket?.remoteAddress || 'unknown');
  }

  private resolveSeatedSocket(
    ws: WebSocket,
    msg: any
  ): { room: GameRoom; seat: '0' | '1' } | null {
    const direct = this.findRoomBySocket(ws);
    if (direct && (direct.seat === '0' || direct.seat === '1')) {
      return { room: direct.room, seat: direct.seat };
    }

    const fallbackCode = String(msg?.roomCode || '').trim().toUpperCase();
    const fallbackSeat = String(msg?.seat || '');
    if (fallbackCode && (fallbackSeat === '0' || fallbackSeat === '1')) {
      const room = this.rooms.get(fallbackCode);
      const seatConn = room?.seats[fallbackSeat];
      if (room && seatConn) {
        const verifiedUserId = this.resolveVerifiedUserId(msg);
        const tokenMatches =
          msg?.sessionToken && seatConn.sessionToken === String(msg.sessionToken);
        const userMatches =
          verifiedUserId && seatConn.userId && seatConn.userId === verifiedUserId;
        const socketClosedOrUnbound =
          !seatConn.ws || seatConn.ws.readyState !== WebSocket.OPEN || seatConn.ws === ws;

        if (tokenMatches || userMatches || socketClosedOrUnbound) {
          if (seatConn.disconnectTimer) {
            clearTimeout(seatConn.disconnectTimer);
            seatConn.disconnectTimer = undefined;
          }
          seatConn.ws = ws;
          room.state.players[fallbackSeat].isConnected = true;
          return { room, seat: fallbackSeat };
        }
      }
    }

    return null;
  }

  private async verifyDeckOwnership(
    userId: string | undefined,
    deckId: string
  ): Promise<{ valid: boolean; reason?: string }> {
    const cleanId = String(deckId || 'starter-sd01').trim();
    if (cleanId.startsWith('starter-')) return { valid: true };
    if (!userId) {
      return { valid: false, reason: 'Sign in to play custom decks in public matchmaking.' };
    }

    const deckRes = await pool.query('SELECT cards FROM auth.decks WHERE id = $1 LIMIT 1', [cleanId]);
    if (deckRes.rows.length === 0) {
      return { valid: false, reason: 'Selected custom deck was not found.' };
    }

    const parsedCards =
      typeof deckRes.rows[0].cards === 'string'
        ? JSON.parse(deckRes.rows[0].cards)
        : deckRes.rows[0].cards || {};

    const neededCounts = new Map<string, number>();
    for (const section of ['story_deck', 'scene_deck', 'main_deck']) {
      for (const entry of parsedCards[section] || []) {
        const cid = typeof entry === 'string' ? entry : entry?.card_id || entry?.id;
        if (!cid) continue;
        const up = String(cid).toUpperCase();
        if (up.startsWith('SD')) continue;
        neededCounts.set(up, (neededCounts.get(up) || 0) + 1);
      }
    }

    if (neededCounts.size === 0) return { valid: true };

    const catalog = await this.getCardCatalog();
    const ownedRes = await pool.query(
      `SELECT UPPER(card_id) AS cid, quantity FROM auth.user_cards WHERE user_id = $1`,
      [userId]
    );
    const ownedMap = new Map<string, number>(
      ownedRes.rows.map((r: any) => [String(r.cid), Number(r.quantity) || 0])
    );

    for (const [upId, needed] of neededCounts.entries()) {
      const meta = catalog.metaByUpperId.get(upId);
      const rar = meta?.rarity || 'C';
      const isFreePool =
        (['C', 'U', 'R', 'SPR'].includes(rar) && !upId.endsWith('-S')) ||
        (meta?.element.toLowerCase() === 'everyday' && !upId.endsWith('-S'));
      if (isFreePool) continue;

      const owned = ownedMap.get(upId) || 0;
      if (owned < needed) {
        return {
          valid: false,
          reason: `Deck contains unowned wishlist cards (${upId}). Unlock them in the Pony Shop or choose another deck!`,
        };
      }
    }

    return { valid: true };
  }

  private buildLobbySnapshot(room: GameRoom) {
    return {
      roomCode: room.roomCode,
      roomName: room.roomName,
      mode: room.mode,
      matchFormat: room.matchFormat,
      isPrivate: room.isPrivate,
      isRandomMatch: room.isRandomMatch,
      allowSpectators: room.allowSpectators,
      createdAt: room.createdAt,
      expiresAt: room.lastActivityAt + WAITING_ROOM_TTL_MS,
      seats: {
        '0': room.seats['0']
          ? {
              displayName: room.seats['0'].displayName,
              deckId: room.seats['0'].deckId,
              deckName: room.seats['0'].deckName || 'Starter Deck',
              deckboxIds: room.seats['0'].deckboxIds || [],
              leader: room.seats['0'].hydratedDeck?.leader || null,
              ready: room.seats['0'].ready,
              isConnected: room.seats['0'].ws?.readyState === WebSocket.OPEN,
              isGuest: !room.seats['0'].userId,
            }
          : null,
        '1': room.seats['1']
          ? {
              displayName: room.seats['1'].displayName,
              deckId: room.seats['1'].deckId,
              deckName: room.seats['1'].deckName || 'Starter Deck',
              deckboxIds: room.seats['1'].deckboxIds || [],
              leader: room.seats['1'].hydratedDeck?.leader || null,
              ready: room.seats['1'].ready,
              isConnected: room.seats['1'].ws?.readyState === WebSocket.OPEN,
              isGuest: !room.seats['1'].userId,
            }
          : null,
      },
      spectatorCount: room.spectators.size,
    };
  }

  private async handleMessage(ws: WebSocket, msg: any) {
    switch (msg.type) {
      case 'PING': {
        this.socketAliveMap.set(ws, true);
        this.safeSend(ws, JSON.stringify({ type: 'PONG' }));
        break;
      }

      case 'GET_ROOMS':
      case 'GET_OPEN_ROOMS': {
        this.sendOpenRooms(ws);
        break;
      }

      case 'ADMIN_DESTROY_ROOM': {
        const isAdmin = await this.verifyAdminAccess(msg);
        if (!isAdmin) {
          this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Admin privileges required.' }));
          return;
        }
        const roomCode = String(msg.roomCode || '').trim().toUpperCase();
        if (!roomCode) return;

        const room = this.rooms.get(roomCode);
        if (room) {
          this.notifyRoomClosed(room, 'This room was closed by an administrator.');
          this.clearRoomTimers(room);
          this.rooms.delete(roomCode);
        }
        this.broadcastRoomList();
        this.safeSend(ws, JSON.stringify({ type: 'ADMIN_ROOM_DESTROYED', roomCode }));
        break;
      }

      case 'QUICK_PLAY': {
        if (await this.isMaintenanceModeActive()) {
          this.safeSend(
            ws,
            JSON.stringify({
              type: 'ERROR',
              message: 'Patch rollout in progress! New matchmaking queues are temporarily paused.',
            })
          );
          return;
        }

        const mode = String(msg.mode || 'Casual').slice(0, 24);
        const matchFormat = this.normalizeMatchFormat(msg.matchFormat);
        const verifiedUserId = this.resolveVerifiedUserId(msg);
        const displayName = String(msg.username || msg.displayName || 'Guest Pony').slice(0, 40);
        const deckId = String(msg.deckId || 'starter-sd01').trim();
        const deckboxIds = this.normalizeDeckboxIds(deckId, msg.deckboxIds);
        const isRankedQueue = mode.toLowerCase() === 'ranked';

        if (isRankedQueue && !verifiedUserId) {
          this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'You must be signed in to play Ranked.' }));
          return;
        }

        for (const id of deckboxIds) {
          const ownershipCheck = await this.verifyDeckOwnership(verifiedUserId, id);
          if (!ownershipCheck.valid) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: ownershipCheck.reason }));
            return;
          }
        }

        this.purgeUserStaleWaitingRooms(verifiedUserId, displayName);

        const incomingKey = verifiedUserId || `${displayName.toLowerCase()}:${this.getClientIp(ws)}`;
        this.quickPlayQueue = this.quickPlayQueue.filter((q) => {
          if (q.ws === ws || q.ws.readyState !== WebSocket.OPEN) return false;
          const qKey = q.userId || `${q.displayName.toLowerCase()}:${this.getClientIp(q.ws)}`;
          return qKey !== incomingKey;
        });

        let matchIdx = -1;
        for (let i = 0; i < this.quickPlayQueue.length; i++) {
          const candidate = this.quickPlayQueue[i];
          if (candidate.mode !== mode || candidate.matchFormat !== matchFormat) continue;

          const candidateKey =
            candidate.userId || `${candidate.displayName.toLowerCase()}:${this.getClientIp(candidate.ws)}`;
          if (candidateKey === incomingKey) continue;

          if (isRankedQueue) {
            const lastForIncoming = this.recentRankedOpponents.get(incomingKey);
            const lastForCandidate = this.recentRankedOpponents.get(candidateKey);
            const now = Date.now();
            const isRecentRematch =
              (lastForIncoming &&
                lastForIncoming.opponentId === candidateKey &&
                now - lastForIncoming.timestamp < RANKED_REMATCH_COOLDOWN_MS) ||
              (lastForCandidate &&
                lastForCandidate.opponentId === incomingKey &&
                now - lastForCandidate.timestamp < RANKED_REMATCH_COOLDOWN_MS);

            if (isRecentRematch && now - candidate.queuedAt < 60_000) {
              continue;
            }
          }

          matchIdx = i;
          break;
        }

        if (matchIdx !== -1) {
          if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Server room capacity reached. Try again shortly.' }));
            return;
          }

          const opponent = this.quickPlayQueue.splice(matchIdx, 1)[0];
          const roomCode = this.generateRoomCode();

          if (isRankedQueue) {
            const oppKey =
              opponent.userId || `${opponent.displayName.toLowerCase()}:${this.getClientIp(opponent.ws)}`;
            const now = Date.now();
            this.recentRankedOpponents.set(incomingKey, { opponentId: oppKey, timestamp: now });
            this.recentRankedOpponents.set(oppKey, { opponentId: incomingKey, timestamp: now });
          }

          const now = Date.now();
          const room: GameRoom = {
            roomCode,
            roomName: `${mode} ${matchFormat} Match`,
            mode,
            matchFormat,
            isRandomMatch: true,
            isRanked: isRankedQueue,
            isPrivate: false,
            allowSpectators: true,
            createdAt: now,
            lastActivityAt: now,
            state: createWaitingMatch(),
            seats: {},
            spectators: new Set(),
          };
          room.state.phase = 'WAITING_FOR_PLAYERS';
          room.state.roomId = roomCode;
          this.rooms.set(roomCode, room);
          this.recordGameCreatedMetric();

          await this.seatPlayer(
            room,
            '0',
            opponent.ws,
            opponent.userId,
            opponent.displayName,
            opponent.deckId,
            opponent.deckboxIds || [opponent.deckId],
            true
          );
          await this.seatPlayer(
            room,
            '1',
            ws,
            verifiedUserId,
            displayName,
            deckId,
            deckboxIds,
            true
          );
          this.broadcastRoomList();
        } else {
          if (this.quickPlayQueue.length >= MAX_QUEUE_SIZE) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Matchmaking queue is full. Try again shortly.' }));
            return;
          }
          this.quickPlayQueue.push({
            ws,
            userId: verifiedUserId,
            displayName,
            deckId,
            deckboxIds,
            matchFormat,
            mode,
            queuedAt: Date.now(),
          });
          this.safeSend(
            ws,
            JSON.stringify({
              type: 'QUEUED',
              mode,
              matchFormat,
              queueSize: this.quickPlayQueue.length,
            })
          );
        }
        break;
      }

      case 'CANCEL_QUICK_PLAY': {
        this.quickPlayQueue = this.quickPlayQueue.filter((q) => q.ws !== ws);
        this.safeSend(ws, JSON.stringify({ type: 'QUEUE_CANCELLED' }));
        break;
      }

      case 'CREATE_ROOM': {
        if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
          this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Server room capacity reached. Try again shortly.' }));
          return;
        }

        const verifiedUserId = this.resolveVerifiedUserId(msg);
        const deckId = String(msg.deckId || 'starter-sd01').trim();
        const matchFormat = this.normalizeMatchFormat(msg.matchFormat);
        const deckboxIds = this.normalizeDeckboxIds(deckId, msg.deckboxIds);

        for (const id of deckboxIds) {
          const ownershipCheck = await this.verifyDeckOwnership(verifiedUserId, id);
          if (!ownershipCheck.valid) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: ownershipCheck.reason }));
            return;
          }
        }

        const displayName = String(msg.username || msg.displayName || 'Host Pony').slice(0, 40);
        this.quickPlayQueue = this.quickPlayQueue.filter((q) => q.ws !== ws);
        this.purgeUserStaleWaitingRooms(verifiedUserId, displayName);

        const roomCode = this.generateRoomCode();
        const password = msg.password ? String(msg.password).trim().slice(0, 64) : undefined;
        const isPrivate = Boolean(password || msg.isPrivate);
        const now = Date.now();
        const room: GameRoom = {
          roomCode,
          roomName: String(msg.roomName || `${displayName}'s Lobby`).slice(0, 60),
          mode: String(msg.mode || 'Casual').slice(0, 24),
          matchFormat,
          isRandomMatch: false,
          isRanked: false,
          isPrivate,
          allowSpectators: msg.allowSpectators !== false,
          password,
          createdAt: now,
          lastActivityAt: now,
          state: createWaitingMatch(),
          seats: {},
          spectators: new Set(),
        };
        room.state.phase = 'WAITING_FOR_PLAYERS';
        room.state.roomId = roomCode;
        this.rooms.set(roomCode, room);
        this.recordGameCreatedMetric();

        await this.seatPlayer(room, '0', ws, verifiedUserId, displayName, deckId, deckboxIds, false);
        this.broadcastRoomList();
        break;
      }

      case 'JOIN_ROOM':
      case 'SPECTATE_ROOM': {
        const roomCode = String(msg.roomCode || '').trim().toUpperCase();
        const room = this.rooms.get(roomCode);
        if (!room) {
          this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Room not found or already closed.' }));
          return;
        }

        const suppliedPassword = msg.password !== undefined ? String(msg.password).trim() : '';
        if (room.password && room.password !== suppliedPassword) {
          if (!suppliedPassword) {
            this.safeSend(
              ws,
              JSON.stringify({
                type: 'PASSWORD_REQUIRED',
                roomCode: room.roomCode,
                roomName: room.roomName,
                action: msg.type === 'SPECTATE_ROOM' ? 'SPECTATE' : 'JOIN',
              })
            );
          } else {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Incorrect room password.' }));
          }
          return;
        }

        const asSpectator = msg.type === 'SPECTATE_ROOM' || Boolean(msg.asSpectator);
        const verifiedUserId = this.resolveVerifiedUserId(msg);
        const displayName = String(msg.username || msg.displayName || 'Duelist').slice(0, 40);
        const deckId = String(msg.deckId || 'starter-sd01').trim();
        const deckboxIds = this.normalizeDeckboxIds(deckId, msg.deckboxIds);

        if (!asSpectator && room.seats['0']) {
          const host = room.seats['0'];
          const isSameAccount =
            (verifiedUserId && host.userId === verifiedUserId) ||
            host.displayName.toLowerCase() === displayName.toLowerCase();
          if (isSameAccount) {
            this.safeSend(
              ws,
              JSON.stringify({
                type: 'ERROR',
                message: 'You cannot join your own room as the opponent. Use Spectate or sign in with another account.',
              })
            );
            return;
          }
        }

        if (!asSpectator && room.state.phase === 'WAITING_FOR_PLAYERS' && (!room.seats['0'] || !room.seats['1'])) {
          for (const id of deckboxIds) {
            const ownershipCheck = await this.verifyDeckOwnership(verifiedUserId, id);
            if (!ownershipCheck.valid) {
              this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: ownershipCheck.reason }));
              return;
            }
          }
          const targetSeat: '0' | '1' = !room.seats['0'] ? '0' : '1';
          room.lastActivityAt = Date.now();
          await this.seatPlayer(
            room,
            targetSeat,
            ws,
            verifiedUserId,
            displayName,
            deckId,
            deckboxIds,
            false
          );
        } else {
          if (!room.allowSpectators) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Spectators are disabled in this room.' }));
            return;
          }
          room.spectators.add(ws);
          this.safeSend(
            ws,
            JSON.stringify({
              type: 'STATE_UPDATE',
              roomCode: room.roomCode,
              seat: 'spectator',
              lobby: this.buildLobbySnapshot(room),
              state: room.state,
            })
          );
        }
        this.broadcastRoomList();
        break;
      }

      case 'LOBBY_READY':
      case 'SET_LOBBY_READY': {
        const found = this.resolveSeatedSocket(ws, msg);
        if (!found) return;
        const { room, seat } = found;
        if (room.state.phase !== 'WAITING_FOR_PLAYERS') return;

        const seatConn = room.seats[seat];
        if (!seatConn) return;

        try {
          room.lastActivityAt = Date.now();
          seatConn.ready = msg.ready !== undefined ? Boolean(msg.ready) : !seatConn.ready;

          for (const s of ['0', '1'] as const) {
            const sc = room.seats[s];
            if (sc && (!sc.hydratedDeck || sc.deckbox.length === 0)) {
              await this.ensureSeatDeckboxHydrated(sc);
            }
          }

          if (
            room.seats['0']?.hydratedDeck &&
            room.seats['1']?.hydratedDeck &&
            room.seats['0'].ready &&
            room.seats['1'].ready
          ) {
            this.launchSeatedRoomMatch(room);
            this.broadcastState(room);
            this.broadcastRoomList();
          } else {
            this.broadcastState(room);
          }
        } catch (err: any) {
          console.error(`[LOBBY_READY ERROR ${room.roomCode}]`, err);
          this.safeSend(
            ws,
            JSON.stringify({
              type: 'ERROR',
              message: `Failed to start match: ${err?.message || 'Unknown error'}`,
            })
          );
        }
        break;
      }

      case 'LOBBY_CHANGE_DECK': {
        const found = this.resolveSeatedSocket(ws, msg);
        if (!found) return;
        const { room, seat } = found;
        if (room.state.phase !== 'WAITING_FOR_PLAYERS') return;

        const seatConn = room.seats[seat];
        if (!seatConn) return;

        const newDeckId = String(msg.deckId || 'starter-sd01').trim();
        const newDeckboxIds = msg.deckboxIds
          ? this.normalizeDeckboxIds(newDeckId, msg.deckboxIds)
          : this.normalizeDeckboxIds(newDeckId, seatConn.deckboxIds);

        for (const id of newDeckboxIds) {
          const ownershipCheck = await this.verifyDeckOwnership(seatConn.userId, id);
          if (!ownershipCheck.valid) {
            this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: ownershipCheck.reason }));
            return;
          }
        }

        seatConn.deckId = newDeckId;
        seatConn.deckboxIds = newDeckboxIds;
        await this.ensureSeatDeckboxHydrated(seatConn);
        seatConn.ready = false;
        room.lastActivityAt = Date.now();
        room.state.players[seat].leader = seatConn.hydratedDeck?.leader || null;
        this.broadcastState(room);
        break;
      }

      case 'SELECT_SERIES_DECK': {
        const found = this.resolveSeatedSocket(ws, msg);
        if (!found) return;
        const { room, seat } = found;
        const series = room.state.seriesState;
        if (!series || room.state.phase !== 'GAME_OVER' || series.nextGameReady[seat]) return;

        const seatConn = room.seats[seat];
        if (!seatConn || seatConn.deckbox.length === 0) return;

        const idx = Number(msg.deckIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= seatConn.deckbox.length) return;

        const chosen = seatConn.deckbox[idx];
        seatConn.deckId = chosen.deckId;
        seatConn.deckName = chosen.deckName;
        seatConn.hydratedDeck = chosen.payload;
        series.selectedDeckIndex[seat] = idx;
        room.lastActivityAt = Date.now();
        this.broadcastState(room);
        break;
      }

      case 'READY_NEXT_GAME': {
        const found = this.resolveSeatedSocket(ws, msg);
        if (!found) return;
        const { room, seat } = found;
        const series = room.state.seriesState;
        if (!series || room.state.phase !== 'GAME_OVER') return;

        series.nextGameReady[seat] = true;
        room.lastActivityAt = Date.now();

        if (series.nextGameReady['0'] && series.nextGameReady['1']) {
          this.startNextBo3Game(room);
        }
        this.broadcastState(room);
        break;
      }

      case 'LOBBY_KICK_GUEST': {
        const found = this.resolveSeatedSocket(ws, msg);
        if (!found || found.seat !== '0') return;
        const { room } = found;
        if (room.state.phase !== 'WAITING_FOR_PLAYERS' || !room.seats['1']) return;

        const kickedWs = room.seats['1'].ws;
        delete room.seats['1'];
        if (room.seats['0']) room.seats['0'].ready = false;
        room.lastActivityAt = Date.now();

        if (kickedWs && kickedWs.readyState === WebSocket.OPEN) {
          this.safeSend(
            kickedWs,
            JSON.stringify({
              type: 'ROOM_CLOSED',
              roomCode: room.roomCode,
              reason: 'You were removed from the lobby by the room host.',
            })
          );
        }
        this.broadcastState(room);
        this.broadcastRoomList();
        break;
      }

      case 'RECONNECT_MATCH': {
        const roomCode = String(msg.roomCode || '').trim().toUpperCase();
        const seat = msg.seat as '0' | '1';
        const sessionToken = String(msg.sessionToken || '');

        const room = this.rooms.get(roomCode);
        const existingSeat = room?.seats[seat];

        if (!room || !existingSeat || !sessionToken || existingSeat.sessionToken !== sessionToken) {
          this.safeSend(ws, JSON.stringify({ type: 'RECONNECT_FAILED' }));
          return;
        }

        if (existingSeat.disconnectTimer) {
          clearTimeout(existingSeat.disconnectTimer);
          existingSeat.disconnectTimer = undefined;
        }

        existingSeat.ws = ws;
        room.lastActivityAt = Date.now();
        room.state.players[seat].isConnected = true;
        this.broadcastState(room);
        this.broadcastRoomList();
        break;
      }

      case 'GAME_ACTION': {
        const found = this.findRoomBySocket(ws);
        if (!found || found.seat === 'spectator') return;
        const { room, seat } = found;
        if (room.state.phase === 'GAME_OVER') return;

        room.lastActivityAt = Date.now();
        const prevTurnPlayer = room.state.turnPlayerId;
        const prevPhase = room.state.phase;

        try {
          switch (msg.action) {
            case 'CHOOSE_FIRST_PLAYER':
              room.state = chooseFirstPlayer(room.state, seat, Boolean(msg.payload?.goFirst));
              break;
            case 'ACK_VS_INTRO':
              room.state = acknowledgeVsIntro(room.state);
              break;
            case 'MULLIGAN_DECISION':
              room.state = resolveMulligan(room.state, seat, Boolean(msg.payload?.doMulligan));
              break;
            case 'PLAY_CARD':
              room.state = playCardFromHand(
                room.state,
                seat,
                msg.payload?.cardId,
                msg.payload?.laneIndex
              );
              break;
            case 'SELECT_TARGET':
              room.state = resolveTargetSelection(
                room.state,
                seat,
                msg.payload?.targetOwner,
                msg.payload?.laneIndex
              );
              break;
            case 'CANCEL_TARGET':
              room.state = cancelTargetSelection(room.state, seat);
              break;
            case 'RESOLVE_HAND_CHOICE':
              room.state = resolveHandChoice(
                room.state,
                seat,
                Array.isArray(msg.payload?.selectedIndices) ? msg.payload.selectedIndices : []
              );
              break;
            case 'ACTIVATE_ADVENTURE':
              room.state = activateCharacterAdventureAbility(
                room.state,
                seat,
                msg.payload?.laneIndex
              );
              break;
            case 'ACTIVATE_MANE_ABILITY':
              room.state = activateManeLeaderAbility(room.state, seat);
              break;
            case 'START_CONTACT':
              room.state = startContactPhase(room.state, seat);
              break;
            case 'INSPIRE_SCENE':
              room.state = inspireInContact(room.state, seat, Number(msg.payload?.sceneIndex));
              break;
            case 'PASS_INSPIRE':
              room.state = passInspireInContact(room.state, seat);
              break;
            case 'ACK_CLASH_ANIMATION':
              room.state = acknowledgeClashAnimation(room.state, seat);
              break;
            case 'BREAKTHROUGH_CHOICE':
              room.state = resolveBreakthroughChoice(room.state, seat, msg.payload?.choice);
              break;
            case 'ACK_PLAN_REVEAL':
              room.state = acknowledgePlanReveal(room.state, seat);
              break;
            case 'ACK_STORY_REVEAL':
              room.state = acknowledgeStoryReveal(room.state, seat);
              break;
            case 'END_TURN':
              room.state = endTurn(room.state, seat);
              break;
            default:
              return;
          }
        } catch (err: any) {
          console.error(`[GAME_ACTION ERROR ${room.roomCode} ${msg.action}]`, err);
          this.safeSend(ws, JSON.stringify({ type: 'ERROR', message: 'Invalid game action for current state.' }));
          return;
        }

        if (prevPhase !== room.state.phase || prevTurnPlayer !== room.state.turnPlayerId) {
          this.resetTurnTimer(room);
        }

        await this.finalizeMatchOutcome(room);
        this.broadcastState(room);
        break;
      }

      case 'LEAVE_ROOM': {
        const found = this.findRoomBySocket(ws);
        if (!found) return;
        const { room, seat } = found;
        room.lastActivityAt = Date.now();

        if (seat === '0' || seat === '1') {
          this.clearRoomTimers(room);
          if (room.state.phase === 'WAITING_FOR_PLAYERS') {
            if (seat === '0') {
              this.notifyRoomClosed(room, 'The host closed the room.');
              this.rooms.delete(room.roomCode);
              this.broadcastRoomList();
              return;
            } else {
              delete room.seats['1'];
              if (room.seats['0']) room.seats['0'].ready = false;
              this.broadcastState(room);
              this.broadcastRoomList();
              return;
            }
          }

          if (room.state.phase !== 'GAME_OVER') {
            room.forfeitedBySeat = seat;
            if (room.state.seriesState) {
              const winnerSeat: '0' | '1' = seat === '0' ? '1' : '0';
              room.state.seriesState.wins[winnerSeat] = 2;
            }
            room.state = forfeitMatch(
              room.state,
              seat,
              `${room.state.players[seat].displayName} forfeited the match.`
            );
            await this.finalizeMatchOutcome(room);
            this.broadcastState(room);
          }
          delete room.seats[seat];
        } else {
          room.spectators.delete(ws);
        }

        if (!room.seats['0'] && !room.seats['1']) {
          this.rooms.delete(room.roomCode);
        }
        this.broadcastRoomList();
        break;
      }

      case 'REPORT_BUG': {
        const found = this.findRoomBySocket(ws);
        const roomCode = found?.room.roomCode || String(msg.roomCode || 'UNKNOWN').slice(0, 50);
        const seat = found?.seat || String(msg.seat || 'unknown').slice(0, 20);
        const summary = String(msg.summary || '').trim().slice(0, 2000);
        if (!summary) return;

        const reporterName =
          found && (found.seat === '0' || found.seat === '1')
            ? found.room.state.players[found.seat].displayName
            : String(msg.reporterName || 'Duelist').slice(0, 100);

        try {
          const snapshot = found ? found.room.state : msg.boardSnapshot || null;
          const { rows } = await pool.query(
            `INSERT INTO game.bug_reports (reporter_name, category, room_code, seat, summary, board_snapshot)
             VALUES ($1, 'IN_MATCH_GAMEPLAY', $2, $3, $4, $5::jsonb)
             RETURNING id`,
            [reporterName, roomCode, seat, summary, snapshot ? JSON.stringify(snapshot) : null]
          );
          this.safeSend(ws, JSON.stringify({ type: 'BUG_REPORT_SAVED', reportId: rows[0].id }));
        } catch (err: any) {
          console.error('[WS BUG REPORT ERROR]', err.message);
        }
        break;
      }
    }
  }

  private async ensureSeatDeckboxHydrated(seatConn: SeatConnection) {
    const ids = this.normalizeDeckboxIds(seatConn.deckId || 'starter-sd01', seatConn.deckboxIds);
    const hydratedList: { deckId: string; deckName: string; payload: HydratedDeckPayload }[] = [];
    for (const id of ids) {
      const { payload, deckName } = await this.hydrateDeckWithMeta(id);
      hydratedList.push({ deckId: id, deckName, payload });
    }
    seatConn.deckboxIds = ids;
    seatConn.deckbox = hydratedList;
    const primary = hydratedList[0];
    if (primary) {
      seatConn.deckId = primary.deckId;
      seatConn.deckName = primary.deckName;
      seatConn.hydratedDeck = primary.payload;
    }
  }

  private launchSeatedRoomMatch(room: GameRoom) {
    if (!room.seats['0']?.hydratedDeck || !room.seats['1']?.hydratedDeck) return;
    room.lastActivityAt = Date.now();
    room.rewardsGranted = false;
    room.rankedRecorded = false;
    room.matchArchived = false;
    room.forfeitedBySeat = undefined;
    room.finishedAt = undefined;

    room.state = startSeatedMatch(
      room.seats['0'].hydratedDeck,
      room.seats['1'].hydratedDeck,
      room.seats['0'].displayName,
      room.seats['1'].displayName
    );
    room.state.roomId = room.roomCode;
    this.syncSeriesState(room);
    this.resetTurnTimer(room);
  }

  private startNextBo3Game(room: GameRoom) {
    const series = room.state.seriesState;
    if (!series || !room.seats['0']?.hydratedDeck || !room.seats['1']?.hydratedDeck) return;
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    series.gameNumber += 1;
    series.nextGameReady = { '0': false, '1': false };

    const nextState = startSeatedMatch(
      room.seats['0'].hydratedDeck,
      room.seats['1'].hydratedDeck,
      room.seats['0'].displayName,
      room.seats['1'].displayName
    );

    room.state = {
      ...nextState,
      roomId: room.roomCode,
      seriesState: {
        ...series,
        wins: { ...series.wins },
        selectedDeckIndex: { ...series.selectedDeckIndex },
        nextGameReady: { '0': false, '1': false },
        deckboxSummaries: series.deckboxSummaries,
      },
    };
    room.lastActivityAt = Date.now();
    this.resetTurnTimer(room);
  }

  private async seatPlayer(
    room: GameRoom,
    seat: '0' | '1',
    ws: WebSocket,
    userId: string | undefined,
    displayName: string,
    deckId: string,
    deckboxIds: string[],
    autoReady: boolean
  ) {
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const seatConn: SeatConnection = {
      ws,
      userId,
      displayName,
      deckId,
      deckboxIds,
      deckbox: [],
      ready: autoReady,
      sessionToken,
    };
    await this.ensureSeatDeckboxHydrated(seatConn);
    room.seats[seat] = seatConn;

    room.lastActivityAt = Date.now();
    room.state.players[seat].displayName = displayName;
    room.state.players[seat].leader = seatConn.hydratedDeck?.leader || null;
    room.state.players[seat].isConnected = true;
    this.syncSeriesState(room);

    if (
      room.seats['0']?.hydratedDeck &&
      room.seats['1']?.hydratedDeck &&
      room.seats['0'].ready &&
      room.seats['1'].ready
    ) {
      this.launchSeatedRoomMatch(room);
    }

    this.broadcastState(room);
  }

  private resetTurnTimer(room: GameRoom) {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    if (room.state.phase === 'WAITING_FOR_PLAYERS') return;

    if (room.state.phase === 'GAME_OVER') {
      const series = room.state.seriesState;
      const seriesDecided = !series || series.wins['0'] >= 2 || series.wins['1'] >= 2;
      if (seriesDecided || !series) return;

      room.state.turnDeadlineMs = Date.now() + BETWEEN_GAMES_TIMEOUT_MS;
      room.turnTimer = setTimeout(async () => {
        if (room.state.phase !== 'GAME_OVER' || !room.state.seriesState) return;
        const s = room.state.seriesState;
        if (s.wins['0'] >= 2 || s.wins['1'] >= 2) return;

        if (!s.nextGameReady['0'] && s.nextGameReady['1']) {
          room.forfeitedBySeat = '0';
          s.wins['1'] = 2;
          room.state.winReason = `${room.state.players['0'].displayName} did not ready up for the next BO3 game in time.`;
          await this.runMatchFinalization(room);
          this.broadcastState(room);
        } else if (!s.nextGameReady['1'] && s.nextGameReady['0']) {
          room.forfeitedBySeat = '1';
          s.wins['0'] = 2;
          room.state.winReason = `${room.state.players['1'].displayName} did not ready up for the next BO3 game in time.`;
          await this.runMatchFinalization(room);
          this.broadcastState(room);
        } else {
          this.startNextBo3Game(room);
          this.broadcastState(room);
        }
      }, BETWEEN_GAMES_TIMEOUT_MS);
      return;
    }

    if (room.state.phase === 'VS_INTRO' && !room.state.firstPlayerChosen) {
      room.state.turnDeadlineMs = Date.now() + CHOOSE_FIRST_PLAYER_TIMEOUT_MS;
      room.turnTimer = setTimeout(() => {
        if (room.state.phase !== 'VS_INTRO' || room.state.firstPlayerChosen) return;
        const chooser: '0' | '1' = room.state.chooserId || room.state.firstPlayerId;
        room.state = chooseFirstPlayer(room.state, chooser, true);
        room.lastActivityAt = Date.now();
        this.resetTurnTimer(room);
        this.broadcastState(room);
      }, CHOOSE_FIRST_PLAYER_TIMEOUT_MS);
      return;
    }

    const isPreMatchPhase =
      room.state.phase === 'VS_INTRO' || room.state.phase === 'MULLIGAN';
    const durationMs = isPreMatchPhase ? PREMATCH_PHASE_TIMEOUT_MS : TURN_DURATION_MS;

    room.state.turnDeadlineMs = Date.now() + durationMs;
    room.turnTimer = setTimeout(async () => {
      if (room.state.phase === 'GAME_OVER' || room.state.phase === 'WAITING_FOR_PLAYERS') return;

      let idleSeat: '0' | '1' = room.state.turnPlayerId;
      if (room.state.phase === 'VS_INTRO' || room.state.phase === 'MULLIGAN') {
        if (!room.state.players['0'].isConnected) idleSeat = '0';
        else if (!room.state.players['1'].isConnected) idleSeat = '1';
      }

      room.forfeitedBySeat = idleSeat;
      if (room.state.seriesState) {
        const winnerSeat: '0' | '1' = idleSeat === '0' ? '1' : '0';
        room.state.seriesState.wins[winnerSeat] = 2;
      }
      room.state = forfeitMatch(
        room.state,
        idleSeat,
        isPreMatchPhase
          ? `${room.state.players[idleSeat].displayName} did not complete opening setup within 90 seconds.`
          : `${room.state.players[idleSeat].displayName} ran out of turn time (3 minutes of inactivity)!`
      );
      await this.finalizeMatchOutcome(room);
      this.broadcastState(room);
      this.broadcastRoomList();
    }, durationMs);
  }

  private clearRoomTimers(room: GameRoom) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    for (const s of ['0', '1'] as const) {
      if (room.seats[s]?.disconnectTimer) {
        clearTimeout(room.seats[s]!.disconnectTimer);
        room.seats[s]!.disconnectTimer = undefined;
      }
    }
  }

  private getQueueTier(room: GameRoom): 'QUICK_PLAY' | 'CASUAL' | 'RANKED' | 'PRIVATE' {
    if (!room.isRandomMatch || room.isPrivate) return 'PRIVATE';
    const m = String(room.mode || '').toLowerCase();
    if (room.isRanked || m === 'ranked') return 'RANKED';
    if (m.includes('quick')) return 'QUICK_PLAY';
    return 'CASUAL';
  }

  private async archiveCompletedMatchLog(room: GameRoom, queueTier: string) {
    if (room.matchArchived) return;
    room.matchArchived = true;
    try {
      const winnerName = room.state.winnerId
        ? room.state.players[room.state.winnerId]?.displayName || 'Unknown'
        : null;
      await pool.query(
        `INSERT INTO game.match_logs (room_code, queue_tier, player0_name, player1_name, winner_name, win_reason, total_turns, action_log, debug_trace)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
         ON CONFLICT (room_code) DO NOTHING`,
        [
          room.roomCode,
          queueTier,
          room.state.players['0'].displayName,
          room.state.players['1'].displayName,
          winnerName,
          room.state.winReason || '',
          room.state.turnNumber,
          JSON.stringify(room.state.actionLog || []),
          JSON.stringify(room.state.debugTrace || []),
        ]
      );
      invalidateAdminStatsCache();
    } catch (err) {
      console.error('[MATCH ARCHIVE ERROR]', err);
    }
  }

  private async finalizeMatchOutcome(room: GameRoom) {
    if (room.state.phase !== 'GAME_OVER' || !room.state.winnerId) return;
    if (room.finalizingPromise) {
      return room.finalizingPromise;
    }

    room.finalizingPromise = this.runMatchFinalization(room).finally(() => {
      room.finalizingPromise = undefined;
    });
    return room.finalizingPromise;
  }

  private async runMatchFinalization(room: GameRoom) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }

    const winnerSeat = room.state.winnerId!;
    const series = room.state.seriesState;

    if (series) {
      series.wins[winnerSeat] = (series.wins[winnerSeat] || 0) + 1;
      series.nextGameReady = { '0': false, '1': false };

      if (series.wins['0'] < 2 && series.wins['1'] < 2) {
        room.state.winReason = `${room.state.players[winnerSeat].displayName} won Game ${series.gameNumber}! Series: ${series.wins['0']}–${series.wins['1']}. Pick a Deckbox deck for Game ${series.gameNumber + 1}.`;
        this.resetTurnTimer(room);
        return;
      }

      room.state.winnerId = series.wins['0'] >= 2 ? '0' : '1';
      room.state.winReason = `${room.state.players[room.state.winnerId].displayName} won the Best-of-3 series (${series.wins['0']}–${series.wins['1']})!`;
    }

    if (!room.finishedAt) {
      room.finishedAt = Date.now();
    }
    this.clearRoomTimers(room);

    const queueTier = this.getQueueTier(room);
    await this.archiveCompletedMatchLog(room, queueTier);

    if (room.isRanked && !room.rankedRecorded) {
      room.rankedRecorded = true;
      const finalWinnerSeat = room.state.winnerId!;
      const loserSeat: '0' | '1' = finalWinnerSeat === '0' ? '1' : '0';
      const winnerUserId = room.seats[finalWinnerSeat]?.userId;
      const loserUserId = room.seats[loserSeat]?.userId;

      if (winnerUserId && loserUserId && winnerUserId !== loserUserId) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const wRes = await client.query(
            'SELECT ranked_elo, ranked_wins, ranked_losses FROM auth.users WHERE id = $1 FOR UPDATE',
            [winnerUserId]
          );
          const lRes = await client.query(
            'SELECT ranked_elo, ranked_wins, ranked_losses FROM auth.users WHERE id = $1 FOR UPDATE',
            [loserUserId]
          );
          if (wRes.rows.length > 0 && lRes.rows.length > 0) {
            const wElo = Number(wRes.rows[0].ranked_elo || 1200);
            const lElo = Number(lRes.rows[0].ranked_elo || 1200);
            const expectedW = 1 / (1 + Math.pow(10, (lElo - wElo) / 400));
            const delta = Math.max(8, Math.round(32 * (1 - expectedW)));
            const newWElo = wElo + delta;
            const newLElo = Math.max(100, lElo - delta);

            await client.query(
              'UPDATE auth.users SET ranked_elo = $1, ranked_wins = COALESCE(ranked_wins, 0) + 1 WHERE id = $2',
              [newWElo, winnerUserId]
            );
            await client.query(
              'UPDATE auth.users SET ranked_losses = COALESCE(ranked_losses, 0) + 1 WHERE id = $2',
              [newLElo, loserUserId]
            );
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          console.error('[RANKED ELO RECORD ERROR]', err);
        } finally {
          client.release();
        }
      }
    }

    if (room.rewardsGranted) return;
    room.rewardsGranted = true;

    const rewardSummary: Partial<Record<'0' | '1', MatchRewardSummary>> = {};

    if (queueTier === 'PRIVATE') {
      for (const s of ['0', '1'] as const) {
        rewardSummary[s] = {
          queueTier: 'PRIVATE',
          basePoints: 0,
          firstWinBonus: 0,
          streakBonus: 0,
          totalEarned: 0,
          newBalance: 0,
          note: 'Private / Custom Lobbies award 0 Pony Points.',
        };
      }
      room.state.rewardSummary = rewardSummary;
      return;
    }

    const tierRates = QUEUE_REWARD_CONFIG[queueTier];
    const finalWinnerSeat = room.state.winnerId!;
    const loserSeat: '0' | '1' = finalWinnerSeat === '0' ? '1' : '0';
    const reachedTurn4 = room.state.turnNumber >= 4 || Boolean(series);
    const isForfeitOrDisconnect =
      Boolean(room.forfeitedBySeat) ||
      /forfeit|disconnected|inactivity|setup/i.test(room.state.winReason || '');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const seat of [finalWinnerSeat, loserSeat] as ('0' | '1')[]) {
        const userId = room.seats[seat]?.userId;
        const isWinner = seat === finalWinnerSeat;
        const didThisSeatForfeit = room.forfeitedBySeat === seat;

        if (!userId) {
          rewardSummary[seat] = {
            queueTier,
            basePoints: 0,
            firstWinBonus: 0,
            streakBonus: 0,
            totalEarned: 0,
            newBalance: 0,
            note: 'Sign in to earn Pony Points from public matches!',
          };
          continue;
        }

        const uRes = await client.query(
          `SELECT reward_points, win_streak, (last_first_win_date = CURRENT_DATE) AS claimed_today
           FROM auth.users WHERE id = $1 FOR UPDATE`,
          [userId]
        );
        if (uRes.rows.length === 0) continue;

        const currentPoints = Number(uRes.rows[0].reward_points || 0);
        const currentStreak = Number(uRes.rows[0].win_streak || 0);
        const claimedToday = Boolean(uRes.rows[0].claimed_today);

        let basePoints = 0;
        let firstWinBonus = 0;
        let streakBonus = 0;
        let nextStreak = 0;
        let note = '';

        if (isWinner && !didThisSeatForfeit) {
          basePoints = tierRates.win;
          nextStreak = currentStreak + 1;
          if (!claimedToday) {
            firstWinBonus = tierRates.firstWin;
          }
          if (nextStreak >= 2 && (queueTier === 'CASUAL' || queueTier === 'RANKED')) {
            streakBonus = Math.min(30, (nextStreak - 1) * 10);
          }
          note = `Victory in ${queueTier.replace('_', ' ')}!`;
        } else {
          nextStreak = 0;
          if (!didThisSeatForfeit && reachedTurn4 && !isForfeitOrDisconnect) {
            basePoints = tierRates.loss;
            note = `Completed match (Turn ${room.state.turnNumber}) consolation reward.`;
          } else {
            note = didThisSeatForfeit
              ? 'Forfeited / timed-out players earn 0 Pony Points.'
              : 'Loss rewards require reaching Turn 4 without forfeiting/disconnecting.';
          }
        }

        const totalEarned = basePoints + firstWinBonus + streakBonus;
        let newBalance = currentPoints;

        if (totalEarned > 0) {
          const txRes = await client.query(
            `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, room_code) DO NOTHING
             RETURNING id`,
            [userId, room.roomCode, queueTier, totalEarned, note]
          );

          if (txRes.rows.length > 0) {
            const upd = await client.query(
              `UPDATE auth.users
               SET reward_points = reward_points + $1,
                   win_streak = $2,
                   last_first_win_date = CASE WHEN $3 > 0 THEN CURRENT_DATE ELSE last_first_win_date END
               WHERE id = $4
               RETURNING reward_points`,
              [totalEarned, nextStreak, firstWinBonus, userId]
            );
            newBalance = Number(upd.rows[0].reward_points || currentPoints + totalEarned);
          }
        } else {
          await client.query(`UPDATE auth.users SET win_streak = 0 WHERE id = $1`, [userId]);
        }

        rewardSummary[seat] = {
          queueTier,
          basePoints,
          firstWinBonus,
          streakBonus,
          totalEarned,
          newBalance,
          note,
        };
      }

      await client.query('COMMIT');
      room.state.rewardSummary = rewardSummary;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[PONY POINTS REWARD ERROR]', err);
    } finally {
      client.release();
    }
  }

  private async hydrateDeckWithMeta(
    deckId: string
  ): Promise<{ payload: HydratedDeckPayload; deckName: string }> {
    const cleanDeckId = String(deckId || 'starter-sd01').trim();
    const catalog = await this.getCardCatalog();
    const cardMap = catalog.byId;

    const resolveCard = (id: string): CardDefinition | null => {
      if (!id) return null;
      return cardMap.get(String(id).toLowerCase()) || null;
    };

    const resolveManeCharacter = (
      maneId: string | null,
      deckNameHint?: string
    ): CardDefinition | null => {
      if (maneId) {
        const direct = resolveCard(maneId);
        if (direct && direct.imageUrl) return direct;
      }

      const hint = String(deckNameHint || '').split('-')[0].trim().toLowerCase();
      if (hint) {
        for (const c of cardMap.values()) {
          const t = String(c.type || '').toLowerCase();
          const n = String(c.name || '').toLowerCase();
          if (
            (t === 'mane character' || t === 'maincharacter') &&
            n.includes(hint) &&
            !n.includes(' - ') &&
            !n.includes(' – ') &&
            !String(c.id).includes('-S')
          ) {
            return c;
          }
        }
      }

      return null;
    };

    let starter = startermaps.find(
      (s: any) => String(s.id).toLowerCase() === cleanDeckId.toLowerCase()
    );

    if (!starter && !cleanDeckId.startsWith('starter-')) {
      const dbDeckRes = await pool.query(
        'SELECT name, mane_character, cards FROM auth.decks WHERE id = $1 LIMIT 1;',
        [cleanDeckId]
      );
      if (dbDeckRes.rows.length > 0) {
        const row = dbDeckRes.rows[0];
        const parsedCards =
          typeof row.cards === 'string' ? JSON.parse(row.cards) : row.cards || {};

        let rawManeId: string | null = null;
        if (typeof row.mane_character === 'string') {
          if (row.mane_character.startsWith('{')) {
            try {
              const obj = JSON.parse(row.mane_character);
              rawManeId = obj.id || obj.card_id || null;
            } catch {
              rawManeId = row.mane_character;
            }
          } else {
            rawManeId = row.mane_character;
          }
        } else if (row.mane_character && typeof row.mane_character === 'object') {
          rawManeId = row.mane_character.id || row.mane_character.card_id || null;
        }

        const expandEntries = (list: any[]): string[] => {
          const out: string[] = [];
          for (const item of list || []) {
            if (typeof item === 'string') out.push(item);
            else if (item && typeof item === 'object') {
              const cid = item.card_id || item.id;
              const qty = Number(item.quantity) || 1;
              if (cid) {
                for (let i = 0; i < qty; i++) out.push(cid);
              }
            }
          }
          return out;
        };

        const leader =
          resolveManeCharacter(rawManeId, row.name) ||
          resolveManeCharacter('SD01-RR01', 'Twilight Sparkle')!;

        return {
          deckName: row.name || 'Custom Deck',
          payload: {
            leader,
            storyDeck: expandEntries(parsedCards.story_deck || parsedCards.stories)
              .map(resolveCard)
              .filter(Boolean) as CardDefinition[],
            sceneDeck: expandEntries(parsedCards.scene_deck || parsedCards.scenes)
              .map(resolveCard)
              .filter(Boolean) as CardDefinition[],
            mainDeck: expandEntries(parsedCards.main_deck || parsedCards.main)
              .map(resolveCard)
              .filter(Boolean) as CardDefinition[],
          },
        };
      }
    }

    if (!starter) {
      starter = startermaps[0];
    }

    const leader =
      resolveManeCharacter(starter.mane_character, starter.name) ||
      resolveManeCharacter('SD01-RR01', 'Twilight Sparkle')!;

    return {
      deckName: starter.name || 'Starter Deck',
      payload: {
        leader,
        storyDeck: (starter.story_deck || []).map(resolveCard).filter(Boolean) as CardDefinition[],
        sceneDeck: (starter.scene_deck || []).map(resolveCard).filter(Boolean) as CardDefinition[],
        mainDeck: (starter.main_deck || []).map(resolveCard).filter(Boolean) as CardDefinition[],
      },
    };
  }

  private broadcastState(room: GameRoom) {
    const lobby = this.buildLobbySnapshot(room);
    for (const seat of ['0', '1'] as const) {
      const conn = room.seats[seat];
      if (conn?.ws && conn.ws.readyState === WebSocket.OPEN) {
        this.safeSend(
          conn.ws,
          JSON.stringify({
            type: 'STATE_UPDATE',
            roomCode: room.roomCode,
            seat,
            sessionToken: conn.sessionToken,
            lobby,
            state: room.state,
          })
        );
      }
    }
    for (const specWs of room.spectators) {
      if (specWs.readyState === WebSocket.OPEN) {
        this.safeSend(
          specWs,
          JSON.stringify({
            type: 'STATE_UPDATE',
            roomCode: room.roomCode,
            seat: 'spectator',
            lobby,
            state: room.state,
          })
        );
      }
    }
  }

  private sendOpenRooms(ws: WebSocket) {
    const roomsList = Array.from(this.rooms.values())
      .filter((r) => {
        if (r.state.phase === 'GAME_OVER') return false;
        const s0Open = r.seats['0']?.ws?.readyState === WebSocket.OPEN;
        const s1Open = r.seats['1']?.ws?.readyState === WebSocket.OPEN;
        return s0Open || s1Open;
      })
      .map((r) => {
        const s0Connected = r.seats['0']?.ws?.readyState === WebSocket.OPEN;
        const s1Connected = r.seats['1']?.ws?.readyState === WebSocket.OPEN;
        const activeCount = (s0Connected ? 1 : 0) + (s1Connected ? 1 : 0);
        return {
          code: r.roomCode,
          roomCode: r.roomCode,
          name: r.roomName,
          host: r.seats['0']?.displayName || 'Host',
          mode: r.mode,
          matchFormat: r.matchFormat,
          hasPassword: Boolean(r.password),
          allowSpectators: r.allowSpectators,
          playerCount: activeCount,
          status:
            r.state.phase !== 'WAITING_FOR_PLAYERS'
              ? 'In-Progress'
              : activeCount >= 2
              ? 'Lobby Ready'
              : 'Waiting',
        };
      });
    this.safeSend(ws, JSON.stringify({ type: 'ROOMS_LIST', rooms: roomsList }));
  }

  private broadcastRoomList() {
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        this.sendOpenRooms(client);
      }
    }
  }

  private findRoomBySocket(ws: WebSocket): { room: GameRoom; seat: '0' | '1' | 'spectator' } | null {
    for (const room of this.rooms.values()) {
      if (room.seats['0']?.ws === ws) return { room, seat: '0' };
      if (room.seats['1']?.ws === ws) return { room, seat: '1' };
      if (room.spectators.has(ws)) return { room, seat: 'spectator' };
    }
    return null;
  }

  private handleDisconnect(ws: WebSocket) {
    this.quickPlayQueue = this.quickPlayQueue.filter((q) => q.ws !== ws);
    const found = this.findRoomBySocket(ws);
    if (!found) return;
    const { room, seat } = found;

    if (seat === 'spectator') {
      room.spectators.delete(ws);
      this.broadcastRoomList();
      return;
    }

    const seatConn = room.seats[seat];
    if (!seatConn) return;
    seatConn.ws = null;

    if (room.state.phase === 'WAITING_FOR_PLAYERS') {
      if (seat === '0') {
        this.notifyRoomClosed(room, 'Host disconnected from the lobby.');
        this.clearRoomTimers(room);
        this.rooms.delete(room.roomCode);
      } else {
        delete room.seats['1'];
        if (room.seats['0']) room.seats['0'].ready = false;
        room.lastActivityAt = Date.now();
        this.broadcastState(room);
      }
      this.broadcastRoomList();
      return;
    }

    if (room.state.phase === 'GAME_OVER' && !room.state.seriesState) {
      delete room.seats[seat];
      if (!room.seats['0'] && !room.seats['1']) {
        this.clearRoomTimers(room);
        this.rooms.delete(room.roomCode);
      }
      this.broadcastRoomList();
      return;
    }

    room.state.players[seat].isConnected = false;
    this.broadcastState(room);
    this.broadcastRoomList();

    if (seatConn.disconnectTimer) {
      clearTimeout(seatConn.disconnectTimer);
    }

    seatConn.disconnectTimer = setTimeout(async () => {
      if (room.state.phase !== 'GAME_OVER') {
        room.forfeitedBySeat = seat;
        if (room.state.seriesState) {
          const winnerSeat: '0' | '1' = seat === '0' ? '1' : '0';
          room.state.seriesState.wins[winnerSeat] = 2;
        }
        room.state = forfeitMatch(
          room.state,
          seat,
          `${room.state.players[seat].displayName} disconnected and did not return within 3 minutes.`
        );
        this.clearRoomTimers(room);
        await this.finalizeMatchOutcome(room);
        this.broadcastState(room);
        this.broadcastRoomList();
      }
    }, DISCONNECT_GRACE_MS);
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }
}
```[cite: 10, 14]

---

### Updated `1_frontend/src/components/MatchLobbyView.tsx` (Full File)

```tsx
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
  const [deckboxNotice, setDeckboxNotice] = useState<string | null>(null);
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
    if (isBo3 && decks.length > 0) {
      setDeckboxSlots((prev) => {
        if (prev.length >= MAX_DECKBOX_SLOTS) return prev;
        const next = [...prev];
        for (const d of decks) {
          if (next.length >= MAX_DECKBOX_SLOTS) break;
          if (!next.includes(d.id)) {
            next.push(d.id);
          }
        }
        while (next.length < MAX_DECKBOX_SLOTS && decks[0]) {
          next.push(decks[0].id);
        }
        return next;
      });
    }
  }, [isBo3, decks]);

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

    if (isBo3 && nextReady && deckboxSlots.length < MAX_DECKBOX_SLOTS) {
      setDeckboxNotice(
        `Best-of-3 matches use up to ${MAX_DECKBOX_SLOTS} decks in your Deckbox. Select your swap decks below before readying up.`
      );
      handleAddDeckboxSlot();
      return;
    }

    setDeckboxNotice(null);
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
    if (!isBo3 || nextSlots.length >= MAX_DECKBOX_SLOTS) {
      setDeckboxNotice(null);
    }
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
                {isBo3 && (deckboxNotice || deckboxSlots.length < MAX_DECKBOX_SLOTS) && (
                  <div
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 800,
                      color: '#fde047',
                      background: 'rgba(245, 158, 11, 0.16)',
                      border: '1px solid #f59e0b',
                      borderRadius: '8px',
                      padding: '6px 8px',
                      textAlign: 'left',
                    }}
                  >
                    {deckboxNotice ||
                      `BO3 Loadout: Select up to ${MAX_DECKBOX_SLOTS} decks below to swap between games.`}
                  </div>
                )}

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
                  Array.from({ length: MAX_DECKBOX_SLOTS - 1 }, (_, idx) => {
                    const slotIdx = idx + 1;
                    const slotNum = idx + 2;
                    const currentVal = deckboxSlots[slotIdx] || '';
                    return (
                      <div key={`box-slot-${slotNum}`} style={{ display: 'flex', gap: '4px' }}>
                        <select
                          className="lobby-deck-select"
                          value={currentVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            const updated = [...deckboxSlots];
                            updated[slotIdx] = val;
                            syncDeckSelection(updated);
                          }}
                        >
                          <option value="">
                            {`Select Swap Deck #${slotNum} (Optional / Up to 3)...`}
                          </option>
                          {decks.map((d) => (
                            <option key={d.id} value={d.id}>
                              Swap #{slotNum}: {d.name} ({d.element})
                            </option>
                          ))}
                        </select>
                        {currentVal && (
                          <button
                            type="button"
                            className="lobby-kick-btn"
                            style={{ padding: '0 8px' }}
                            onClick={() => handleRemoveDeckboxSlot(slotIdx)}
                            title="Remove swap deck"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    );
                  })}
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
```[cite: 8]

---

### Updated `1_frontend/src/components/MainHub.tsx` (Full File)

```tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../App';
import { API_BASE_URL } from '../config';
import { fetchWithSWR } from '../utils/tabCache';
import { LiveGameState } from './GameBoard';
import { LobbySnapshot } from './MatchLobbyView';
import './MainHub.css';

interface SelectableDeck {
  id: string;
  name: string;
  element: string;
  is_starter: boolean;
  mane_image_url?: string | null;
}

interface LobbyRoom {
  code: string;
  name: string;
  host: string;
  mode: 'Casual' | 'Ranked';
  matchFormat?: 'BO1' | 'BO3';
  hasPassword: boolean;
  status: 'Waiting' | 'Lobby Ready' | 'In-Progress';
  allowSpectators: boolean;
  playerCount: number;
}

interface HubChatEntry {
  id?: string | number;
  user: string;
  text: string;
  isCensored?: boolean;
}

export interface SiteUpdateEntry {
  id?: string | number;
  title: string;
  date: string;
  snippet: string;
}

interface MainHubProps {
  onMatchJoined: (
    ws: WebSocket,
    state: LiveGameState,
    seat: '0' | '1' | 'spectator',
    lobby?: LobbySnapshot
  ) => void;
  onNavigateTab?: (tab: string) => void;
}

const DEFAULT_STARTER_DECKS: SelectableDeck[] = [
  {
    id: 'starter-sd01',
    name: 'Twilight Sparkle - Magic Starter',
    element: 'Magic',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR01.webp',
  },
  {
    id: 'starter-sd02',
    name: 'Rainbow Dash - Loyalty Starter',
    element: 'Loyalty',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR05.webp',
  },
  {
    id: 'starter-sd03',
    name: 'Applejack - Honesty Starter',
    element: 'Honesty',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR04.webp',
  },
  {
    id: 'starter-sd04',
    name: 'Rarity - Generosity Starter',
    element: 'Generosity',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR06.webp',
  },
  {
    id: 'starter-sd05',
    name: 'Fluttershy - Kindness Starter',
    element: 'Kindness',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR02.webp',
  },
  {
    id: 'starter-sd06',
    name: 'Pinkie Pie - Laughter Starter',
    element: 'Laughter',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR03.webp',
  },
];

const DEFAULT_SITE_UPDATES: SiteUpdateEntry[] = [
  {
    id: 'default-1',
    title: 'Mobile Navigation & Hub Layout Overhaul',
    date: 'Dec 2026 • UI Update',
    snippet:
      'Added a collapsible mobile drawer menu, improved phone spacing across the Main Hub, and added a direct Discord community invite button in the top bar.',
  },
  {
    id: 'default-2',
    title: 'Mane 6 Color Schemes & Contrast Modes',
    date: 'Dec 2026 • Accessibility',
    snippet:
      'Customize your interface with 7 character color schemes (Royal, Twilight, Rainbow, Applejack, Rarity, Fluttershy, Pinkie) plus Standard, Uniform, Light, and Dark modes.',
  },
  {
    id: 'default-3',
    title: 'Official Equestria Clash Discord Server Live',
    date: 'Dec 2026 • Community',
    snippet:
      'Join our new Discord hub via the top navigation bar to find casual or ranked matches, share deck lists, and submit live feedback.',
  },
  {
    id: 'default-4',
    title: 'Season 1 Ranked Ladder & Placement Seeding',
    date: 'Alpha Season 1',
    snippet:
      'Queue in Ranked Mode to complete your 5 placement matches, earn Pony Points for booster packs, and climb the Equestrian standings.',
  },
];

function parseSiteUpdatesSetting(raw: unknown): SiteUpdateEntry[] {
  if (!raw) return DEFAULT_SITE_UPDATES;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return DEFAULT_SITE_UPDATES;
    const valid = parsed
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item, idx) => ({
        id: item.id ?? `update-${idx}`,
        title: String(item.title).trim(),
        date: String(item.date || 'Patch Note').trim(),
        snippet: String(item.snippet || '').trim(),
      }));
    return valid.length > 0 ? valid : DEFAULT_SITE_UPDATES;
  } catch {
    return DEFAULT_SITE_UPDATES;
  }
}

const WELCOME_CHAT_MSG: HubChatEntry = {
  id: 'welcome-celestia',
  user: 'Princess Celestia',
  text: 'Welcome, verified duelists of Equestria! Share your deck tech and good sportsmanship here. ✨',
};

const MAX_DECKBOX_SLOTS = 3;

export default function MainHub({ onMatchJoined, onNavigateTab }: MainHubProps) {
  const { user } = useAuth();
  const isGuest = !user;

  // Strictly require isAdmin / is_admin === true for admin room destruction
  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);

  const isSafeMode = user?.isSafeMode ?? true;
  const canChat = Boolean(user && !isSafeMode && (user.isVerified || isAdmin));

  const wsRef = useRef<WebSocket | null>(null);
  const handoffToMatchRef = useRef<boolean>(false);
  const destroyedRoomCodesRef = useRef<Set<string>>(new Set());

  const [starterDecks, setStarterDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [availableDecks, setAvailableDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [liveRooms, setLiveRooms] = useState<LobbyRoom[]>([]);

  const [matchMode, setMatchMode] = useState<'Casual' | 'Ranked'>('Casual');
  const [matchFormat, setMatchFormat] = useState<'BO1' | 'BO3'>('BO1');
  const [selectedDeck, setSelectedDeck] = useState<string>(() => {
    return localStorage.getItem('mlp_last_deck_id') || 'starter-sd01';
  });
  const [deckboxIds, setDeckboxIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('mlp_last_deck_id') || 'starter-sd01';
    return [saved];
  });
  const [deckboxPromptText, setDeckboxPromptText] = useState<string | null>(null);
  const [showDeckPickerModal, setShowDeckPickerModal] = useState(false);

  const [showQuickPlayStarterModal, setShowQuickPlayStarterModal] = useState(false);
  const [quickPlayStarterId, setQuickPlayStarterId] = useState<string>('starter-sd01');
  const [isSearchingQueue, setIsSearchingQueue] = useState(false);
  const [queueStatusText, setQueueStatusText] = useState('Searching for opponent...');

  const [privateRoomName, setPrivateRoomName] = useState('');
  const [privatePassword, setPrivatePassword] = useState('');
  const [allowSpectators, setAllowSpectators] = useState(true);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [passwordPromptRoom, setPasswordPromptRoom] = useState<{
    room: LobbyRoom;
    action: 'JOIN' | 'SPECTATE';
  } | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState('');

  const [siteAnnouncement, setSiteAnnouncement] = useState<string>('');
  const [siteUpdates, setSiteUpdates] = useState<SiteUpdateEntry[]>(DEFAULT_SITE_UPDATES);
  const [dbChatMessages, setDbChatMessages] = useState<HubChatEntry[]>([]);
  const [inputMsg, setInputMsg] = useState('');

  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [bgOpacity, setBgOpacity] = useState<number>(1);

  const [playerDisplayName] = useState<string>(
    () => user?.displayName || user?.username || `Pony_${Math.floor(100 + Math.random() * 900)}`
  );
  const activeDisplayName = user?.displayName || user?.username || playerDisplayName;

  useEffect(() => {
    if (sessionStorage.getItem('mlp_visit_recorded')) return;
    sessionStorage.setItem('mlp_visit_recorded', '1');
    fetch(`${API_BASE_URL}/api/admin/visit`, { method: 'POST' }).catch(() => {});
  }, []);

  const loadSettingsAndAnnouncement = useCallback(async (forceRefresh = false) => {
    try {
      const data = await fetchWithSWR<any>(
        'media:settings',
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/media/settings`);
          return res.ok ? res.json() : null;
        },
        { maxAgeMs: 25_000, forceRefresh }
      );
      if (data?.success && data.settings) {
        if (data.settings.bg_hub) setCustomBgUrl(data.settings.bg_hub);
        if (data.settings.bg_hub_opacity !== undefined) {
          setBgOpacity(parseFloat(data.settings.bg_hub_opacity));
        }
        setSiteAnnouncement(String(data.settings.site_announcement || '').trim());
        setSiteUpdates(parseSiteUpdatesSetting(data.settings.site_updates));
      }
    } catch (err) {
      console.error('Error loading global hub theme:', err);
    }
  }, []);

  useEffect(() => {
    loadSettingsAndAnnouncement();
    const timer = setInterval(() => {
      if (!document.hidden) {
        void loadSettingsAndAnnouncement(true);
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [loadSettingsAndAnnouncement]);

  const loadHubChat = useCallback(async () => {
    if (!canChat) return;
    const token = localStorage.getItem('token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      let res = await fetch(`${API_BASE_URL}/api/admin/chat/feed?channel=HUB`, { headers });
      if (!res.ok) {
        res = await fetch(`${API_BASE_URL}/api/admin/chat-messages?channel=HUB`, { headers });
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.messages)) {
        const mapped: HubChatEntry[] = [...data.messages].reverse().map((m: any) => ({
          id: m.id,
          user: m.authorName || 'Duelist',
          text: m.content,
          isCensored: Boolean(m.isCensored),
        }));
        setDbChatMessages(mapped);
      }
    } catch {
      // Preserve current messages on transient network errors
    }
  }, [canChat]);

  useEffect(() => {
    if (!canChat) return;
    loadHubChat();
    const poll = setInterval(() => {
      if (!document.hidden) {
        void loadHubChat();
      }
    }, 10_000);
    return () => clearInterval(poll);
  }, [canChat, loadHubChat]);

  const chatMessages: HubChatEntry[] = React.useMemo(() => {
    const list: HubChatEntry[] = [WELCOME_CHAT_MSG];
    if (siteAnnouncement) {
      list.push({
        id: 'royal-decree',
        user: 'Royal Decree',
        text: siteAnnouncement,
      });
    }
    return [...list, ...dbChatMessages];
  }, [siteAnnouncement, dbChatMessages]);

  useEffect(() => {
    localStorage.setItem('mlp_last_deck_id', selectedDeck);
    setDeckboxIds((prev) => {
      const rest = prev.filter((id) => id !== selectedDeck).slice(0, MAX_DECKBOX_SLOTS - 1);
      return [selectedDeck, ...rest];
    });
  }, [selectedDeck]);

  const toggleDeckInDeckbox = (deckId: string) => {
    if (deckId === selectedDeck) return;
    setDeckboxIds((prev) => {
      const base = prev.includes(selectedDeck) ? prev : [selectedDeck, ...prev];
      if (base.includes(deckId)) {
        return base.filter((id) => id !== deckId);
      }
      if (base.length >= MAX_DECKBOX_SLOTS) {
        return [...base.slice(0, MAX_DECKBOX_SLOTS - 1), deckId];
      }
      return [...base, deckId];
    });
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    Promise.all([
      fetchWithSWR<any[]>(
        `decks:list:${token ? 'auth' : 'guest'}`,
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/decks`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          return res.ok ? res.json() : [];
        },
        { maxAgeMs: 20_000 }
      ),
      fetchWithSWR<any[]>(
        'cards:all',
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/cards`);
          return res.ok ? res.json() : [];
        },
        { maxAgeMs: 300_000 }
      ),
    ])
      .then(([decksData, cardsData]: [any[], any[]]) => {
        const maneByElement = new Map<string, string>();
        if (Array.isArray(cardsData)) {
          for (const c of cardsData) {
            const type = String(c.card_type || c.type || '').toLowerCase();
            const el = String(c.element || '').toLowerCase();
            const img = c.image_url || c.imageUrl;
            if (type.includes('mane') && el && img && !maneByElement.has(el)) {
              maneByElement.set(el, img);
            }
          }
        }

        const hydratedStarters = DEFAULT_STARTER_DECKS.map((st) => {
          const fromApi = Array.isArray(decksData)
            ? decksData.find((d) => d.id === st.id)
            : null;
          const dbImg =
            fromApi?.mane_image_url ||
            maneByElement.get(st.element.toLowerCase()) ||
            st.mane_image_url;
          return {
            ...st,
            name: fromApi?.name || st.name,
            mane_image_url: dbImg,
          };
        });

        setStarterDecks(hydratedStarters);

        if (!Array.isArray(decksData) || decksData.length === 0) {
          setAvailableDecks(hydratedStarters);
          return;
        }

        const starterImgMap = new Map(hydratedStarters.map((s) => [s.id, s.mane_image_url]));
        const mapped: SelectableDeck[] = decksData.map((d) => ({
          id: d.id,
          name: d.name,
          element: d.element || 'Unaligned',
          is_starter: Boolean(d.is_starter || String(d.id).startsWith('starter-')),
          mane_image_url:
            d.mane_image_url ||
            starterImgMap.get(d.id) ||
            maneByElement.get(String(d.element || '').toLowerCase()) ||
            'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp',
        }));

        const filtered = isGuest ? mapped.filter((d) => d.is_starter) : mapped;
        if (filtered.length > 0) {
          setAvailableDecks(filtered);
          if (!filtered.some((d) => d.id === selectedDeck)) {
            setSelectedDeck(filtered[0].id);
          }
        }
      })
      .catch((err) => console.error('Error loading decks:', err));
  }, [isGuest]);

  const connectHubSocket = useCallback(() => {
    handoffToMatchRef.current = false;
    const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'GET_ROOMS' }));
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ROOMS_LIST' && Array.isArray(data.rooms)) {
          const blocked = destroyedRoomCodesRef.current;
          setLiveRooms(
            data.rooms.filter((r: LobbyRoom) => !blocked.has(String(r.code || '').toUpperCase()))
          );
        } else if (data.type === 'QUEUED') {
          setQueueStatusText(data.message || 'Waiting for opponent...');
        } else if (data.type === 'QUEUE_CANCELLED') {
          setIsSearchingQueue(false);
        } else if (data.type === 'PASSWORD_REQUIRED' && data.roomCode) {
          setJoinPasswordInput('');
          setPasswordPromptRoom({
            room: {
              code: String(data.roomCode).toUpperCase(),
              name: data.roomName || `Room ${data.roomCode}`,
              host: '',
              mode: 'Casual',
              matchFormat: 'BO1',
              hasPassword: true,
              status: 'Waiting',
              allowSpectators: true,
              playerCount: 1,
            },
            action: data.action === 'SPECTATE' ? 'SPECTATE' : 'JOIN',
          });
        } else if (data.type === 'ADMIN_ROOM_DESTROYED') {
          const destroyedCode = String(data.roomCode || '').toUpperCase();
          if (destroyedCode) {
            destroyedRoomCodesRef.current.add(destroyedCode);
            setLiveRooms((prev) => prev.filter((r) => r.code.toUpperCase() !== destroyedCode));
          }
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'GET_ROOMS' }));
          }
        } else if (data.type === 'STATE_UPDATE' && data.state) {
          handoffToMatchRef.current = true;
          setIsSearchingQueue(false);
          setShowQuickPlayStarterModal(false);
          onMatchJoined(socket, data.state, data.seat, data.lobby);
        } else if (data.type === 'ERROR') {
          setIsSearchingQueue(false);
          alert(data.message || 'Matchmaking error');
        }
      } catch (err) {
        console.error('[WS PARSE ERROR]', err);
      }
    };

    return socket;
  }, [onMatchJoined]);

  useEffect(() => {
    const socket = connectHubSocket();

    const roomRefreshInterval = setInterval(() => {
      if (!document.hidden && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'GET_ROOMS' }));
      }
    }, 15_000);

    return () => {
      clearInterval(roomRefreshInterval);
      if (!handoffToMatchRef.current && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [connectHubSocket]);

  const handleRefreshRooms = () => {
    const current = wsRef.current;
    if (current && current.readyState === WebSocket.OPEN) {
      current.send(JSON.stringify({ type: 'GET_ROOMS' }));
      return;
    }
    if (current && current.readyState === WebSocket.CONNECTING) {
      return;
    }
    connectHubSocket();
  };

  const activeDeckboxIds = React.useMemo(() => {
    const base = deckboxIds.includes(selectedDeck)
      ? deckboxIds
      : [selectedDeck, ...deckboxIds];
    return matchFormat === 'BO3' ? base.slice(0, MAX_DECKBOX_SLOTS) : [selectedDeck];
  }, [deckboxIds, selectedDeck, matchFormat]);

  const promptForThreeBo3Decks = (formatToCheck: 'BO1' | 'BO3', boxToCheck: string[]) => {
    if (formatToCheck === 'BO3' && boxToCheck.length < MAX_DECKBOX_SLOTS) {
      setDeckboxPromptText(
        `Best-of-3 matches allow up to ${MAX_DECKBOX_SLOTS} decks in your Deckbox. Pack your decks first so you can swap between games.`
      );
      setShowDeckPickerModal(true);
      return true;
    }
    setDeckboxPromptText(null);
    return false;
  };

  const queueWithDeck = (
    deckIdToUse: string,
    modeToUse: 'Casual' | 'Ranked',
    formatToUse: 'BO1' | 'BO3' = matchFormat,
    boxIdsToUse: string[] = activeDeckboxIds
  ) => {
    if (promptForThreeBo3Decks(formatToUse, boxIdsToUse)) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again in a second.');
      return;
    }
    if (modeToUse === 'Ranked' && isGuest) {
      alert('Please sign in to your account to play Ranked placement & ladder matches!');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    setIsSearchingQueue(true);
    setQueueStatusText(`Joining ${modeToUse} (${formatToUse}) queue...`);
    wsRef.current.send(
      JSON.stringify({
        type: 'QUICK_PLAY',
        token,
        deckId: deckIdToUse,
        deckboxIds: formatToUse === 'BO3' ? boxIdsToUse : [deckIdToUse],
        matchFormat: formatToUse,
        mode: modeToUse,
        username: activeDisplayName,
        userId: user?.id ? String(user.id) : undefined,
      })
    );
  };

  const handleCancelQueue = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CANCEL_QUICK_PLAY' }));
    }
    setIsSearchingQueue(false);
  };

  const handleCreatePrivateMatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (promptForThreeBo3Decks(matchFormat, activeDeckboxIds)) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again.');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    const trimmedPass = privatePassword.trim();
    wsRef.current.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        token,
        roomName: privateRoomName.trim() || `${activeDisplayName}'s Lobby`,
        mode: matchMode,
        matchFormat,
        isPrivate: Boolean(trimmedPass),
        password: trimmedPass || undefined,
        allowSpectators,
        deckId: selectedDeck,
        deckboxIds: activeDeckboxIds,
        username: activeDisplayName,
        userId: user?.id ? String(user.id) : undefined,
      })
    );
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    const matchedRoom = liveRooms.find((r) => r.code.toUpperCase() === code);
    if (matchedRoom?.hasPassword) {
      setJoinPasswordInput('');
      setPasswordPromptRoom({ room: matchedRoom, action: 'JOIN' });
      return;
    }
    executeRoomAction(
      matchedRoom || {
        code,
        name: `Room ${code}`,
        host: '',
        mode: 'Casual',
        matchFormat: 'BO1',
        hasPassword: false,
        status: 'Waiting',
        allowSpectators: true,
        playerCount: 1,
      },
      'JOIN',
      joinPasswordInput.trim()
    );
  };

  const executeRoomAction = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE', suppliedPass = '') => {
    if (action === 'JOIN' && room.matchFormat === 'BO3' && activeDeckboxIds.length < MAX_DECKBOX_SLOTS) {
      setDeckboxPromptText(
        `This room is Best-of-3 (BO3). Select up to ${MAX_DECKBOX_SLOTS} decks for your Deckbox first so you can swap between games.`
      );
      setShowDeckPickerModal(true);
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again in a second.');
      return;
    }
    if (
      action === 'JOIN' &&
      room.host &&
      room.host.toLowerCase() === activeDisplayName.toLowerCase()
    ) {
      alert('You cannot join your own room as the opponent. Use Spectate or sign in with another account.');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    if (action === 'JOIN') {
      wsRef.current.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          token,
          roomCode: room.code,
          password: suppliedPass || undefined,
          deckId: selectedDeck,
          deckboxIds: activeDeckboxIds,
          username: activeDisplayName,
          userId: user?.id ? String(user.id) : undefined,
        })
      );
    } else {
      wsRef.current.send(
        JSON.stringify({
          type: 'SPECTATE_ROOM',
          token,
          roomCode: room.code,
          password: suppliedPass || undefined,
        })
      );
    }
  };

  const handleRoomButtonClick = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE') => {
    if (room.hasPassword) {
      setJoinPasswordInput('');
      setPasswordPromptRoom({ room, action });
      return;
    }
    executeRoomAction(room, action);
  };

  const sendAdminDestroyPayload = (socket: WebSocket, code: string) => {
    const token = localStorage.getItem('token') || undefined;
    socket.send(
      JSON.stringify({
        type: 'ADMIN_DESTROY_ROOM',
        token,
        roomCode: code,
      })
    );
  };

  const handleAdminDestroyRoom = (roomCode: string, roomName?: string) => {
    if (!isAdmin) return;
    const code = roomCode.trim().toUpperCase();
    if (!code) return;
    if (
      !window.confirm(
        `Admin Action: Force-destroy room "${roomName || code}" (${code}) and disconnect any remaining clients?`
      )
    ) {
      return;
    }

    destroyedRoomCodesRef.current.add(code);
    setLiveRooms((prev) => prev.filter((r) => r.code.toUpperCase() !== code));

    const currentWs = wsRef.current;
    if (currentWs && currentWs.readyState === WebSocket.OPEN) {
      sendAdminDestroyPayload(currentWs, code);
      return;
    }

    const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
    const tempSocket = new WebSocket(wsUrl);
    tempSocket.onopen = () => {
      sendAdminDestroyPayload(tempSocket, code);
      setTimeout(() => {
        if (tempSocket.readyState === WebSocket.OPEN) {
          tempSocket.close();
        }
      }, 1500);
    };
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputMsg.trim();
    if (!canChat || !trimmed) return;

    const senderName = user?.displayName || user?.username || 'You';
    setInputMsg('');

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}/api/admin/chat-messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          channel: 'HUB',
          authorId: user?.id ? String(user.id) : undefined,
          authorName: senderName,
          content: trimmed,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setDbChatMessages((prev) => [
          ...prev,
          {
            id: data.message?.id || Date.now(),
            user: senderName,
            text: trimmed,
            isCensored: false,
          },
        ]);
        return;
      }
    } catch {
      // Fallback to local state append if endpoint isn't wired
    }

    setDbChatMessages((prev) => [...prev, { id: Date.now(), user: senderName, text: trimmed }]);
  };

  const currentDeckObj = availableDecks.find((d) => d.id === selectedDeck) || availableDecks[0];

  return (
    <div
      className="hub-container"
      style={{
        backgroundImage: customBgUrl ? `url(${customBgUrl})` : undefined,
        backgroundBlendMode: customBgUrl ? 'overlay' : undefined,
      }}
    >
      {customBgUrl && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#150624',
            opacity: 1 - bgOpacity,
            zIndex: 1,
            pointerEvents: 'none',
          }}
        />
      )}

      <div className="hub-wireframe-layout">
        <div className="hub-left-stack">
          <div className="cloud-panel">
            <h3>☁️ Matchmaking Control Center</h3>

            <div className="matchmaking-grid">
              <div className="match-subbox">
                <span
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 900,
                    color: '#ff9ebb',
                    marginBottom: '10px',
                    textTransform: 'uppercase',
                  }}
                >
                  Match Mode &amp; Series Format
                </span>
                <div className="mode-radio-group">
                  <label className={`mode-radio-label ${matchMode === 'Casual' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchMode"
                      checked={matchMode === 'Casual'}
                      onChange={() => setMatchMode('Casual')}
                    />
                    Casual
                  </label>
                  <label className={`mode-radio-label ${matchMode === 'Ranked' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchMode"
                      checked={matchMode === 'Ranked'}
                      onChange={() => setMatchMode('Ranked')}
                    />
                    Ranked (5 Placement Seeding)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO1' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO1'}
                      onChange={() => {
                        setMatchFormat('BO1');
                        setDeckboxPromptText(null);
                      }}
                    />
                    ⚡ Best of 1 (BO1)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO3' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO3'}
                      onChange={() => {
                        setMatchFormat('BO3');
                        if (activeDeckboxIds.length < MAX_DECKBOX_SLOTS) {
                          setDeckboxPromptText(
                            `Best-of-3 selected: pack up to ${MAX_DECKBOX_SLOTS} decks in your Deckbox so you can swap between games.`
                          );
                        }
                      }}
                    />
                    🏆 Best of 3 (BO3 • 3-Deck Box)
                  </label>
                </div>
              </div>

              <div className="match-subbox">
                <span
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 900,
                    color: '#ff9ebb',
                    marginBottom: '10px',
                    textTransform: 'uppercase',
                  }}
                >
                  {matchFormat === 'BO3'
                    ? `Deckbox Loadout (${activeDeckboxIds.length}/${MAX_DECKBOX_SLOTS} Decks)`
                    : 'Active Deck'}
                </span>
                <div className="deck-select-inner">
                  <div className="deck-current-name">
                    <span>{currentDeckObj ? currentDeckObj.name : 'Default Starter'}</span>
                    <span style={{ fontSize: '11px', color: '#ffd700' }}>
                      {currentDeckObj?.element}
                    </span>
                  </div>
                  {matchFormat === 'BO3' && (
                    <div style={{ fontSize: '11.5px', color: '#fbcfe8' }}>
                      Box:{' '}
                      {activeDeckboxIds
                        .map((id) => availableDecks.find((d) => d.id === id)?.name || id)
                        .join(' • ')}
                    </div>
                  )}
                  <button
                    type="button"
                    className="mlp-cloud-btn secondary"
                    onClick={() => {
                      setDeckboxPromptText(null);
                      setShowDeckPickerModal(true);
                    }}
                  >
                    🃏 {matchFormat === 'BO3' ? 'Manage 3-Deck Box' : 'Choose Deck'} ({availableDecks.length})
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="mlp-cloud-btn"
              onClick={() => queueWithDeck(selectedDeck, matchMode, matchFormat, activeDeckboxIds)}
            >
              ✨ START {matchMode.toUpperCase()} ({matchFormat}) MATCH ✨
            </button>
          </div>

          <div className="cloud-panel quick-play-module">
            <h3 style={{ marginBottom: '6px', color: '#fffdf7' }}>
              ⚡ Quick Play (Starter Decks Only)
            </h3>
            <p style={{ fontSize: '13.5px', color: '#fce7f3', marginBottom: '16px', maxWidth: '520px' }}>
              Pick one of the six Mane 6 starter decks and jump straight into a balanced casual duel!
            </p>
            <button
              type="button"
              className="mlp-cloud-btn"
              style={{ maxWidth: '300px', padding: '12px 26px', fontSize: '15px' }}
              onClick={() => setShowQuickPlayStarterModal(true)}
            >
              🚀 Quick Play (Pick Starter)
            </button>
          </div>

          <div className="lobby-dual-grid">
            <div className="cloud-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0 }}>🎮 Live Matches &amp; Lobbies</h3>
                <button
                  type="button"
                  className="mlp-cloud-btn secondary small-pill"
                  onClick={handleRefreshRooms}
                >
                  🔄 Refresh
                </button>
              </div>

              <form
                onSubmit={handleJoinByCode}
                style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}
              >
                <input
                  type="text"
                  className="hub-input"
                  placeholder="Enter Room Code (e.g. AB12CD)"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  maxLength={8}
                  style={{ padding: '8px 12px', fontSize: '12.5px' }}
                />
                <button
                  type="submit"
                  className="mlp-cloud-btn secondary small-pill"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  Join Code
                </button>
                {isAdmin && joinCodeInput.trim().length > 0 && (
                  <button
                    type="button"
                    className="mlp-cloud-btn small-pill"
                    style={{
                      background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                      borderColor: '#fca5a5',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => handleAdminDestroyRoom(joinCodeInput)}
                    title="Admin: Force-close room by code"
                  >
                    💥 Destroy
                  </button>
                )}
              </form>

              {liveRooms.length === 0 ? (
                <div
                  style={{
                    padding: '28px 16px',
                    textAlign: 'center',
                    color: '#e9d5ff',
                    background: 'rgba(18, 5, 29, 0.5)',
                    borderRadius: '20px',
                    border: '1.5px dashed rgba(255, 158, 187, 0.4)',
                    fontSize: '13.5px',
                  }}
                >
                  No open or active public lobbies right now. Host a room or start Quick Play!
                </div>
              ) : (
                <div className="live-rooms-list">
                  {liveRooms.map((room) => (
                    <div key={room.code} className="live-room-row">
                      <div className="live-room-meta">
                        <span className="live-room-title">
                          {room.hasPassword ? '🔒 ' : '🌐 '}
                          {room.name}{' '}
                          <span style={{ fontSize: '11px', color: '#fde047' }}>
                            [{room.code}]
                          </span>
                        </span>
                        <span className="live-room-sub">
                          Host: {room.host} • {room.mode} • {room.matchFormat || 'BO1'} • {room.playerCount}/2 Players • {room.status}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {room.status === 'Waiting' && room.playerCount < 2 ? (
                          <button
                            type="button"
                            className="mlp-cloud-btn small-pill"
                            onClick={() => handleRoomButtonClick(room, 'JOIN')}
                          >
                            ⚔️ Join
                          </button>
                        ) : room.allowSpectators ? (
                          <button
                            type="button"
                            className="mlp-cloud-btn secondary small-pill"
                            onClick={() => handleRoomButtonClick(room, 'SPECTATE')}
                          >
                            👁️ Spectate
                          </button>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: '#f472b6', fontWeight: 800 }}>
                            🚫 Private View
                          </span>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            className="mlp-cloud-btn small-pill"
                            style={{
                              background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                              borderColor: '#fca5a5',
                              padding: '7px 12px',
                            }}
                            onClick={() => handleAdminDestroyRoom(room.code, room.name)}
                            title="Admin: Force-destroy this room"
                          >
                            💥 Destroy
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cloud-panel">
              <h3>🔐 Host Custom / Private Lobby</h3>
              <form className="private-match-form" onSubmit={handleCreatePrivateMatch}>
                <input
                  type="text"
                  className="hub-input"
                  placeholder="Lobby Title (e.g., Friendship Duel)"
                  value={privateRoomName}
                  onChange={(e) => setPrivateRoomName(e.target.value)}
                />
                <input
                  type="password"
                  className="hub-input"
                  placeholder="Password (leave blank for public lobby)"
                  value={privatePassword}
                  onChange={(e) => setPrivatePassword(e.target.value)}
                />
                <label className="spectator-toggle-row">
                  <span>👁️ Allow Spectators to Watch</span>
                  <input
                    type="checkbox"
                    checked={allowSpectators}
                    onChange={(e) => setAllowSpectators(e.target.checked)}
                  />
                </label>
                <button type="submit" className="mlp-cloud-btn" style={{ padding: '12px 20px', fontSize: '14.5px' }}>
                  ✨ Create {matchFormat} Waiting Lobby
                </button>
              </form>
            </div>
          </div>

          <div className="hub-bottom-row">
            <div className="cloud-panel">
              <h3>🏆 Ranked Ladder</h3>
              <div className="coming-soon-leaderboard-box">
                <div style={{ fontSize: '36px' }}>👑✨</div>
                <strong style={{ color: '#ffd700', fontSize: '17px' }}>
                  Season 1 Ranked Active!
                </strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8', lineHeight: 1.45 }}>
                  Complete 5 seeding placement matches in Ranked Mode to calibrate your Equestrian Tier and climb the leaderboard.
                </p>
                {onNavigateTab && (
                  <button
                    type="button"
                    className="mlp-cloud-btn secondary small-pill"
                    style={{ marginTop: '6px' }}
                    onClick={() => onNavigateTab('standings')}
                  >
                    📊 View Standings &amp; Placement Progress
                  </button>
                )}
              </div>
            </div>

            <div className="cloud-panel">
              <h3>✨ Site Updates &amp; Patch Notes</h3>
              <div className="news-feed-scroll">
                {siteUpdates.map((item, idx) => (
                  <div key={item.id ?? idx} className="news-item">
                    <div className="news-header-line">
                      <span className="news-title">{item.title}</span>
                      <span className="news-date-tag">{item.date}</span>
                    </div>
                    <p className="news-snippet">{item.snippet}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="cloud-panel chat-wireframe-panel">
          <div>
            <h3>💬 Equestrian Community Chat</h3>
            <p style={{ fontSize: '12.5px', color: '#fbcfe8', lineHeight: '1.45', margin: '6px 0 10px' }}>
              {canChat
                ? 'Verified duelist chat is active. Keep discussions friendly and respectful!'
                : 'Restricted Area: Only verified accounts over age 13 may read or post in Community Chat.'}
            </p>
          </div>

          {canChat ? (
            <>
              <div className="chat-wireframe-messages">
                {chatMessages.map((msg, i) => (
                  <div
                    key={msg.id ?? i}
                    className="chat-wireframe-msg"
                    style={msg.isCensored ? { fontStyle: 'italic', opacity: 0.8 } : undefined}
                  >
                    <span className="chat-wireframe-user">{msg.user}:</span> {msg.text}
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="chat-wireframe-form">
                <input
                  type="text"
                  placeholder="Type a message to chat..."
                  value={inputMsg}
                  onChange={(e) => setInputMsg(e.target.value)}
                />
                <button
                  type="submit"
                  className="mlp-cloud-btn secondary"
                  style={{ padding: '10px 20px' }}
                >
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="chat-locked-shield">
              <div style={{ fontSize: '42px' }}>🔒🛡️</div>
              <strong style={{ color: '#ffd700', fontSize: '16px' }}>
                Verified Duelists Only
              </strong>
              <p style={{ fontSize: '13px', color: '#e9d5ff', maxWidth: '300px', lineHeight: 1.5, margin: 0 }}>
                To protect younger players, Community Chat messages and posting are hidden until your account is verified and out of Safe Mode.
              </p>
            </div>
          )}
        </div>
      </div>

      {showDeckPickerModal && (
        <div
          className="hub-modal-backdrop"
          onClick={() => {
            setDeckboxPromptText(null);
            setShowDeckPickerModal(false);
          }}
        >
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
              🃏 {matchFormat === 'BO3' ? 'Pack Your 3-Deck Box' : 'Select Your Active Deck'}
            </h3>
            {deckboxPromptText && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.18)',
                  border: '1.5px solid #fde047',
                  borderRadius: '12px',
                  padding: '8px 12px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#fde047',
                  marginBottom: '8px',
                }}
              >
                ⚠️ {deckboxPromptText}
              </div>
            )}
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              {matchFormat === 'BO3'
                ? `Click a card to set your Lead/Game 1 deck, or use "+ Box" to pack up to ${MAX_DECKBOX_SLOTS} decks for between-game swaps:`
                : 'Choose any of your built decks or official starter decks for matchmaking and private rooms:'}
            </p>

            <div className="hub-picker-grid">
              {availableDecks.map((deck) => {
                const isLead = selectedDeck === deck.id;
                const inBox = activeDeckboxIds.includes(deck.id);
                return (
                  <div
                    key={deck.id}
                    className={`hub-deck-option ${isLead || inBox ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedDeck(deck.id);
                      if (matchFormat !== 'BO3') {
                        setDeckboxPromptText(null);
                        setShowDeckPickerModal(false);
                      }
                    }}
                  >
                    <img
                      src={
                        deck.mane_image_url ||
                        'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp'
                      }
                      alt={deck.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
                      }}
                    />
                    <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{deck.name}</strong>
                    <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                      {deck.element} {deck.is_starter ? '• Starter' : '• Custom'}
                    </span>
                    {matchFormat === 'BO3' && (
                      <button
                        type="button"
                        className="mlp-cloud-btn secondary small-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleDeckInDeckbox(deck.id);
                        }}
                      >
                        {isLead ? '★ Lead Deck' : inBox ? '✓ In Box' : '+ Box'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="mlp-cloud-btn secondary"
              onClick={() => {
                setDeckboxPromptText(null);
                setShowDeckPickerModal(false);
              }}
            >
              {matchFormat === 'BO3' ? `Done (${activeDeckboxIds.length}/${MAX_DECKBOX_SLOTS} Packed)` : 'Close'}
            </button>
          </div>
        </div>
      )}

      {showQuickPlayStarterModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowQuickPlayStarterModal(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
              ⚡ Quick Play — Choose Your Starter Deck
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Select which Mane 6 starter deck you want to pilot before entering the queue:
            </p>

            <div className="hub-picker-grid">
              {starterDecks.map((starter) => (
                <div
                  key={starter.id}
                  className={`hub-deck-option ${quickPlayStarterId === starter.id ? 'selected' : ''}`}
                  onClick={() => setQuickPlayStarterId(starter.id)}
                >
                  <img
                    src={
                      starter.mane_image_url ||
                      'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp'
                    }
                    alt={starter.name}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src =
                        'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
                    }}
                  />
                  <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{starter.name}</strong>
                  <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                    {starter.element}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary"
                onClick={() => setShowQuickPlayStarterModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '11px 28px', fontSize: '14.5px' }}
                onClick={() => {
                  setShowQuickPlayStarterModal(false);
                  queueWithDeck(quickPlayStarterId, 'Casual', matchFormat, [quickPlayStarterId]);
                }}
              >
                🚀 Launch Quick Play!
              </button>
            </div>
          </div>
        </div>
      )}

      {passwordPromptRoom && (
        <div className="hub-modal-backdrop" onClick={() => setPasswordPromptRoom(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', color: '#ffd700' }}>
              🔒 Password Required
            </h3>
            <p style={{ fontSize: '13px', color: '#fbcfe8', marginBottom: '14px' }}>
              Enter the password for <strong>{passwordPromptRoom.room.name}</strong>:
            </p>
            <input
              type="password"
              className="hub-input"
              placeholder="Room password..."
              value={joinPasswordInput}
              onChange={(e) => setJoinPasswordInput(e.target.value)}
              style={{ marginBottom: '16px' }}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary"
                onClick={() => setPasswordPromptRoom(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '10px 24px', fontSize: '14px' }}
                onClick={() => {
                  const target = passwordPromptRoom;
                  setPasswordPromptRoom(null);
                  executeRoomAction(target.room, target.action, joinPasswordInput);
                }}
              >
                Enter Match
              </button>
            </div>
          </div>
        </div>
      )}

      {isSearchingQueue && (
        <div className="hub-modal-backdrop" onClick={handleCancelQueue}>
          <div
            className="hub-picker-modal"
            style={{ textAlign: 'center', maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '36px', marginBottom: '10px' }}>✨🦄✨</div>
            <h3 style={{ color: '#ffd700', marginBottom: '8px', justifyContent: 'center' }}>
              Matchmaking in Progress
            </h3>
            <p style={{ fontSize: '14px', color: '#e9d5ff', marginBottom: '20px' }}>
              {queueStatusText}
            </p>
            <button type="button" className="mlp-cloud-btn secondary" onClick={handleCancelQueue}>
              Cancel &amp; Return
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
