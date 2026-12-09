import { WebSocket, WebSocketServer } from 'ws';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../../4_data/db.js';
import { verifyJwtToken } from '../middleware/authMiddleware.js';
import { invalidateAdminStatsCache } from '../routes/admin.js';
import { recordRankedMatchResult } from '../routes/ranked.js';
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
  lastGameLoserSeat?: '0' | '1';
  deckboxSummaries: Record<
    '0' | '1',
    { deckId: string; deckName: string; leader: CardDefinition | null }[]
  >;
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
  timedOutBySeat?: '0' | '1';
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
  { win: number; bo3Win: number; loss: number; bo3Loss: number; firstWin: number; timeoutWin: number }
> = {
  QUICK_PLAY: { win: 25, bo3Win: 45, loss: 10, bo3Loss: 15, firstWin: 25, timeoutWin: 10 },
  CASUAL: { win: 40, bo3Win: 70, loss: 15, bo3Loss: 25, firstWin: 40, timeoutWin: 10 },
  RANKED: { win: 65, bo3Win: 110, loss: 20, bo3Loss: 35, firstWin: 50, timeoutWin: 10 },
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
      lastGameLoserSeat: prev?.lastGameLoserSeat,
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
    } catch {}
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
      const cardType = catalog.typeByUpperId.get(upId) || '';
      const rar = meta?.rarity || 'C';
      const isFreePool =
        (!upId.endsWith('-S') && ['scene', 'item', 'event'].includes(cardType)) ||
        (['C', 'U', 'R', 'SPR', 'ER'].includes(rar) && !upId.endsWith('-S')) ||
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
        room.state.players[seat].maneCharacter = seatConn.hydratedDeck?.leader || null;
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
    const prevPlayers = room.state.players;
    room.lastActivityAt = Date.now();
    room.rewardsGranted = false;
    room.rankedRecorded = false;
    room.matchArchived = false;
    room.forfeitedBySeat = undefined;
    room.timedOutBySeat = undefined;
    room.finishedAt = undefined;

    room.state = startSeatedMatch(
      room.seats['0'].hydratedDeck,
      room.seats['1'].hydratedDeck,
      room.seats['0'].displayName,
      room.seats['1'].displayName
    );
    room.state.roomId = room.roomCode;
    for (const s of ['0', '1'] as const) {
      room.state.players[s].avatarUrl = prevPlayers[s]?.avatarUrl || null;
      room.state.players[s].playmatUrl = prevPlayers[s]?.playmatUrl || null;
      room.state.players[s].sleeveUrl = prevPlayers[s]?.sleeveUrl || null;
    }
    this.syncSeriesState(room);
    this.resetTurnTimer(room);
  }

  private startNextBo3Game(room: GameRoom) {
    const series = room.state.seriesState;
    const prevPlayers = room.state.players;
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
      room.seats['1'].displayName,
      series.lastGameLoserSeat
    );

    room.state = {
      ...nextState,
      roomId: room.roomCode,
      seriesState: {
        ...series,
        wins: { ...series.wins },
        selectedDeckIndex: { ...series.selectedDeckIndex },
        nextGameReady: { '0': false, '1': false },
        lastGameLoserSeat: series.lastGameLoserSeat,
        deckboxSummaries: series.deckboxSummaries,
      },
    };
    for (const s of ['0', '1'] as const) {
      room.state.players[s].avatarUrl = prevPlayers[s]?.avatarUrl || null;
      room.state.players[s].playmatUrl = prevPlayers[s]?.playmatUrl || null;
      room.state.players[s].sleeveUrl = prevPlayers[s]?.sleeveUrl || null;
    }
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
    room.state.players[seat].maneCharacter = seatConn.hydratedDeck?.leader || null;
    room.state.players[seat].isConnected = true;

    if (userId) {
      try {
        const cosRes = await pool.query(
          `SELECT avatar_url, equipped_playmat_url, equipped_sleeve_url
           FROM auth.users WHERE id = $1 LIMIT 1`,
          [userId]
        );
        if (cosRes.rows[0]) {
          room.state.players[seat].avatarUrl = cosRes.rows[0].avatar_url || null;
          room.state.players[seat].playmatUrl = cosRes.rows[0].equipped_playmat_url || null;
          room.state.players[seat].sleeveUrl = cosRes.rows[0].equipped_sleeve_url || null;
        }
      } catch {}
    }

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
          room.timedOutBySeat = '0';
          s.wins['1'] = 2;
          room.state.winReason = `${room.state.players['0'].displayName} did not ready up for the next BO3 game in time.`;
          await this.runMatchFinalization(room);
          this.broadcastState(room);
        } else if (!s.nextGameReady['1'] && s.nextGameReady['0']) {
          room.forfeitedBySeat = '1';
          room.timedOutBySeat = '1';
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
      room.timedOutBySeat = idleSeat;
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
      series.lastGameLoserSeat = winnerSeat === '0' ? '1' : '0';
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

        try {
          await recordRankedMatchResult(winnerUserId, loserUserId);
        } catch (err) {
          console.error('[RANKED STANDINGS RECORD ERROR]', err);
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
    const isBo3Match = room.matchFormat === 'BO3';
    const isOpponentTimeout = Boolean(
      room.timedOutBySeat && room.timedOutBySeat !== finalWinnerSeat
    );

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
          if (isOpponentTimeout) {
            basePoints = tierRates.timeoutWin;
            nextStreak = currentStreak;
            note = `Reduced victory payout (${tierRates.timeoutWin} PP): opponent timed out.`;
          } else {
            basePoints = isBo3Match ? tierRates.bo3Win : tierRates.win;
            nextStreak = currentStreak + 1;
            if (!claimedToday) {
              firstWinBonus = tierRates.firstWin;
            }
            if (nextStreak >= 2 && (queueTier === 'CASUAL' || queueTier === 'RANKED')) {
              streakBonus = Math.min(30, (nextStreak - 1) * 10);
            }
            note = `Victory in ${queueTier.replace('_', ' ')}${isBo3Match ? ' (BO3)' : ''}!`;
          }
        } else {
          nextStreak = 0;
          if (!didThisSeatForfeit && reachedTurn4 && !isForfeitOrDisconnect) {
            basePoints = isBo3Match ? tierRates.bo3Loss : tierRates.loss;
            note = `Completed ${isBo3Match ? 'BO3 ' : ''}match (Turn ${room.state.turnNumber}) consolation reward.`;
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