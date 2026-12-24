import express from 'express';
import { pool } from '../../4_data/db.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { routeCache } from '../utils/ttlCache.js';

const router = express.Router();

const STATS_CACHE_TTL_MS = 5 * 60 * 1000; // 5-minute cache (bypassed via ?refresh=1)
const MAX_POINT_DELTA = 1_000_000;

interface CachedStatsPayload {
  computedAt: number;
  data: {
    newAccountsToday: number;
    newAccountsLast7Days: number;
    gamesCreated: number;
    gamesPlayedToday: number;
    ponyPointsSpent: number;
    ponyPointsEarned: number;
    totalWebsiteVisits: number;
    totalRegisteredUsers: number;
    openBugReports: number;
    cachedAt: string;
    refreshIntervalLabel: string;
  };
}

let statsCache: CachedStatsPayload | null = null;

export function invalidateAdminStatsCache() {
  statsCache = null;
}

function invalidateUserCaches(userId: string | number) {
  const id = String(userId);
  routeCache.invalidate(`auth:me:${id}`);
  routeCache.invalidatePrefix(`shop:status:${id}:`);
}

const requireAdmin = async (
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, error: 'Unauthorized: No user ID in token' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT id, username, is_admin FROM auth.users WHERE id = $1 LIMIT 1',
      [userId]
    );
    if (rows.length === 0) {
      return res.status(403).json({ success: false, error: 'Forbidden: User record not found' });
    }
    if (rows[0].is_admin !== true) {
      return res.status(403).json({ success: false, error: 'Forbidden: Admin privileges required' });
    }
    next();
  } catch (err: any) {
    console.error('[ADMIN AUTH ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Authorization check failed' });
  }
};

function normalizeChannel(rawChannel: unknown): 'HUB' | 'FAN_PAGE' {
  return String(rawChannel || 'HUB').toUpperCase() === 'FAN_PAGE' ? 'FAN_PAGE' : 'HUB';
}

// Public lightweight visit incrementer
router.post('/visit', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `INSERT INTO game.site_metrics (metric_key, metric_value, updated_at)
       VALUES ('total_visits', 1, NOW())
       ON CONFLICT (metric_key)
       DO UPDATE SET metric_value = game.site_metrics.metric_value + 1,
                     updated_at = NOW()
       RETURNING metric_value`
    );
    return res.json({ success: true, totalWebsiteVisits: Number(rows[0]?.metric_value || 0) });
  } catch (err: any) {
    console.error('[VISIT METRIC ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to record visit' });
  }
});

// Public/non-admin chat feed reader so MainHub & Fan Page users see censored/deleted updates
router.get('/chat/feed', async (req, res) => {
  try {
    const channel = normalizeChannel(req.query.channel);

    const { rows } = await pool.query(
      `SELECT id,
              channel,
              author_name AS "authorName",
              content,
              is_censored AS "isCensored",
              created_at AS "createdAt"
       FROM game.chat_messages
       WHERE UPPER(channel) = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [channel]
    );

    return res.json({ success: true, messages: rows });
  } catch (err: any) {
    console.error('[CHAT FEED GET ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to load chat feed' });
  }
});

// Post a chat message to HUB or FAN_PAGE (any non-safe-mode authenticated user)
router.post('/chat-messages', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { rows: uRows } = await pool.query(
      'SELECT id, username, display_name, is_safe_mode FROM auth.users WHERE id = $1 LIMIT 1',
      [userId]
    );
    if (uRows.length === 0 || uRows[0].is_safe_mode === true) {
      return res.status(403).json({ success: false, error: 'Account cannot post in chat' });
    }

    const channel = normalizeChannel(req.body?.channel);
    const content = String(req.body?.content || '').trim().slice(0, 1000);
    if (!content) {
      return res.status(400).json({ success: false, error: 'Message required' });
    }

    const authorName = String(
      uRows[0].display_name || uRows[0].username || 'Duelist'
    ).slice(0, 120);

    const { rows } = await pool.query(
      `INSERT INTO game.chat_messages (channel, author_id, author_name, content)
       VALUES ($1, $2, $3, $4)
       RETURNING id,
                 channel,
                 author_id AS "authorId",
                 author_name AS "authorName",
                 content,
                 is_censored AS "isCensored",
                 created_at AS "createdAt"`,
      [channel, String(userId), authorName, content]
    );

    return res.json({ success: true, message: rows[0] });
  } catch (err: any) {
    console.error('[CHAT POST ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to post chat message' });
  }
});

// 0. Website Statistics (cached for 5 minutes unless ?refresh=1 is passed)
router.get('/stats', authenticateToken, requireAdmin, async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const now = Date.now();

  if (!forceRefresh && statsCache && now - statsCache.computedAt < STATS_CACHE_TTL_MS) {
    return res.json({ success: true, stats: statsCache.data, fromCache: true });
  }

  try {
    const [usersTotalRes, usersTodayRes, users7dRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM auth.users`),
      pool.query(
        `SELECT COUNT(*)::int AS today
         FROM auth.users
         WHERE created_at >= (DATE_TRUNC('day', NOW() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles')`
      ),
      pool.query(
        `SELECT COUNT(*)::int AS week_count
         FROM auth.users
         WHERE created_at >= NOW() - INTERVAL '7 days'`
      ),
    ]);

    let gamesCreated = 0;
    let gamesPlayedToday = 0;
    try {
      const [gAll, gToday, gMetric] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM game.match_logs`),
        pool.query(
          `SELECT COUNT(*)::int AS today
           FROM game.match_logs
           WHERE created_at >= (DATE_TRUNC('day', NOW() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles')`
        ),
        pool
          .query(`SELECT metric_value FROM game.site_metrics WHERE metric_key = 'games_created' LIMIT 1`)
          .catch(() => ({ rows: [] as any[] })),
      ]);
      const loggedTotal = Number(gAll.rows[0]?.total || 0);
      const metricTotal = Number(gMetric.rows[0]?.metric_value || 0);
      gamesCreated = Math.max(loggedTotal, metricTotal);
      gamesPlayedToday = Number(gToday.rows[0]?.today || 0);
    } catch (err: any) {
      console.error('[ADMIN STATS GAMES ERROR]', err.message);
      gamesCreated = 0;
      gamesPlayedToday = 0;
    }

    let ponyPointsSpent = 0;
    let ponyPointsEarned = 0;
    try {
      const [txRes, spendMetricRes] = await Promise.all([
        pool.query(
          `SELECT
             COALESCE(SUM(CASE WHEN delta < 0 THEN ABS(delta) ELSE 0 END), 0)::bigint AS spent,
             COALESCE(SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END), 0)::bigint AS earned
           FROM auth.point_transactions`
        ),
        pool
          .query(`SELECT metric_value FROM game.site_metrics WHERE metric_key = 'pony_points_spent' LIMIT 1`)
          .catch(() => ({ rows: [] as any[] })),
      ]);

      const txSpent = Number(txRes.rows[0]?.spent || 0);
      const metricSpent = Number(spendMetricRes.rows[0]?.metric_value || 0);
      ponyPointsSpent = Math.max(txSpent, metricSpent);
      ponyPointsEarned = Number(txRes.rows[0]?.earned || 0);

      // If no negative transactions exist yet, estimate spent points from unlocked non-free user_cards
      if (ponyPointsSpent === 0) {
        const unlockedCardsRes = await pool
          .query(
            `SELECT COALESCE(SUM(uc.quantity), 0)::bigint AS unlocked_copies
             FROM auth.user_cards uc
             JOIN game.cards gc ON UPPER(gc.id) = UPPER(uc.card_id)
             WHERE UPPER(COALESCE(gc.rarity, 'C')) NOT IN ('C', 'U', 'R')
                OR UPPER(uc.card_id) LIKE '%-S'`
          )
          .catch(() => ({ rows: [{ unlocked_copies: 0 }] }));
        const unlockedCopies = Number(unlockedCardsRes.rows[0]?.unlocked_copies || 0);
        if (unlockedCopies > 0) {
          ponyPointsSpent = unlockedCopies * 100;
        }
      }
    } catch (err: any) {
      console.error('[ADMIN STATS POINTS ERROR]', err.message);
      ponyPointsSpent = 0;
    }

    let openBugReports = 0;
    try {
      const bugsRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM game.bug_reports WHERE status <> 'RESOLVED'`
      );
      openBugReports = Number(bugsRes.rows[0]?.cnt || 0);
    } catch {
      openBugReports = 0;
    }

    const visitsRes = await pool.query(
      `SELECT metric_value FROM game.site_metrics WHERE metric_key = 'total_visits' LIMIT 1`
    );
    const totalWebsiteVisits = Number(visitsRes.rows[0]?.metric_value || 0);

    const payload = {
      newAccountsToday: Number(usersTodayRes.rows[0]?.today || 0),
      newAccountsLast7Days: Number(users7dRes.rows[0]?.week_count || 0),
      gamesCreated,
      gamesPlayedToday,
      ponyPointsSpent,
      ponyPointsEarned,
      totalWebsiteVisits,
      totalRegisteredUsers: Number(usersTotalRes.rows[0]?.total || 0),
      openBugReports,
      cachedAt: new Date(now).toISOString(),
      refreshIntervalLabel: 'Live PostgreSQL telemetry (click Refresh Now anytime)',
    };

    statsCache = { computedAt: now, data: payload };
    return res.json({ success: true, stats: payload, fromCache: false });
  } catch (err: any) {
    console.error('[ADMIN STATS ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to load site statistics' });
  }
});

// Global Announcements: List, Create, Edit, Delete
router.get('/announcements', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    let { rows } = await pool.query(
      `SELECT id,
              message,
              updated_by AS "updatedBy",
              created_at AS "createdAt",
              updated_at AS "updatedAt"
       FROM game.global_announcements
       ORDER BY COALESCE(updated_at, created_at) DESC
       LIMIT 50`
    );

    if (rows.length === 0) {
      const legacyRes = await pool.query(
        `SELECT setting_value, updated_by, updated_at
         FROM auth.site_settings
         WHERE setting_key = 'site_announcement' AND COALESCE(setting_value, '') <> ''
         LIMIT 1`
      );
      if (legacyRes.rows.length > 0) {
        const legacy = legacyRes.rows[0];
        const inserted = await pool.query(
          `INSERT INTO game.global_announcements (message, updated_by, created_at, updated_at)
           VALUES ($1, $2, COALESCE($3, NOW()), COALESCE($3, NOW()))
           RETURNING id,
                     message,
                     updated_by AS "updatedBy",
                     created_at AS "createdAt",
                     updated_at AS "updatedAt"`,
          [legacy.setting_value, legacy.updated_by || 'admin', legacy.updated_at]
        );
        rows = inserted.rows;
      }
    }

    return res.json({ success: true, announcements: rows });
  } catch (err: any) {
    console.error('[ADMIN ANNOUNCEMENTS GET ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to load announcements' });
  }
});

router.post('/announcements', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const updatedBy = String(req.user?.username || 'admin').slice(0, 80);
    if (!message) {
      return res.status(400).json({ success: false, error: 'Announcement message is required' });
    }

    const { rows } = await pool.query(
      `INSERT INTO game.global_announcements (message, updated_by, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW())
       RETURNING id,
                 message,
                 updated_by AS "updatedBy",
                 created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [message, updatedBy]
    );

    await pool.query(
      `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
       VALUES ('site_announcement', $1, $2, NOW())
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value,
                     updated_by = EXCLUDED.updated_by,
                     updated_at = NOW()`,
      [message, updatedBy]
    ).catch(() => {});

    return res.json({ success: true, announcement: rows[0] });
  } catch (err: any) {
    console.error('[ADMIN ANNOUNCEMENTS POST ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to create announcement' });
  }
});

router.patch('/announcements/:id', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const updatedBy = String(req.user?.username || 'admin').slice(0, 80);

    if (!Number.isInteger(id) || id <= 0 || !message) {
      return res.status(400).json({ success: false, error: 'Valid announcement ID and message required' });
    }

    const { rows } = await pool.query(
      `UPDATE game.global_announcements
       SET message = $1, updated_by = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING id,
                 message,
                 updated_by AS "updatedBy",
                 created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [message, updatedBy, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Announcement not found' });
    }

    await pool.query(
      `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
       VALUES ('site_announcement', $1, $2, NOW())
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value,
                     updated_by = EXCLUDED.updated_by,
                     updated_at = NOW()`,
      [message, updatedBy]
    ).catch(() => {});

    return res.json({ success: true, announcement: rows[0] });
  } catch (err: any) {
    console.error('[ADMIN ANNOUNCEMENTS PATCH ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to update announcement' });
  }
});

router.delete('/announcements/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid announcement ID' });
    }

    await pool.query(`DELETE FROM game.global_announcements WHERE id = $1`, [id]);

    const latestRes = await pool.query(
      `SELECT message FROM game.global_announcements ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 1`
    );
    const nextBanner = latestRes.rows[0]?.message || '';
    await pool.query(
      `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
       VALUES ('site_announcement', $1, 'admin', NOW())
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
      [nextBanner]
    ).catch(() => {});

    return res.json({ success: true });
  } catch (err: any) {
    console.error('[ADMIN ANNOUNCEMENTS DELETE ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to delete announcement' });
  }
});

// Chat Moderation (Main Hub & Fan Page)
router.get('/chat-messages', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const channelParam = String(req.query.channel || 'ALL').toUpperCase();

    if (channelParam === 'HUB' || channelParam === 'FAN_PAGE') {
      const { rows } = await pool.query(
        `SELECT id,
                channel,
                author_id AS "authorId",
                author_name AS "authorName",
                content,
                is_censored AS "isCensored",
                created_at AS "createdAt"
         FROM game.chat_messages
         WHERE UPPER(channel) = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [channelParam]
      );
      return res.json({ success: true, messages: rows });
    }

    const { rows } = await pool.query(
      `SELECT id,
              channel,
              author_id AS "authorId",
              author_name AS "authorName",
              content,
              is_censored AS "isCensored",
              created_at AS "createdAt"
       FROM game.chat_messages
       ORDER BY created_at DESC
       LIMIT 100`
    );
    return res.json({ success: true, messages: rows });
  } catch (err: any) {
    console.error('[ADMIN CHAT GET ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to load chat messages' });
  }
});

router.patch('/chat-messages/:id/censor', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid message ID' });
    }

    const replacement = String(req.body?.replacement || '[Message censored by moderator]')
      .trim()
      .slice(0, 500);

    const { rows } = await pool.query(
      `UPDATE game.chat_messages
       SET content = $1, is_censored = TRUE
       WHERE id = $2
       RETURNING id,
                 channel,
                 author_id AS "authorId",
                 author_name AS "authorName",
                 content,
                 is_censored AS "isCensored",
                 created_at AS "createdAt"`,
      [replacement, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Chat message not found' });
    }

    return res.json({ success: true, message: rows[0] });
  } catch (err: any) {
    console.error('[ADMIN CHAT CENSOR ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to censor message' });
  }
});

router.delete('/chat-messages/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid message ID' });
    }

    await pool.query(`DELETE FROM game.chat_messages WHERE id = $1`, [id]);
    return res.json({ success: true });
  } catch (err: any) {
    console.error('[ADMIN CHAT DELETE ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to delete chat message' });
  }
});

// Bulk import / seed Meta Decks into auth.decks (is_public = TRUE)
router.post('/seed-meta-decks', authenticateToken, requireAdmin, async (req, res) => {
  const decksInput = Array.isArray(req.body?.decks) ? req.body.decks : [];
  if (decksInput.length === 0) {
    return res.status(400).json({ success: false, error: 'Provide a non-empty decks array.' });
  }

  try {
    const cardsRes = await pool.query(`SELECT id, card_type FROM game.cards`);
    const cardTypeMap = new Map<string, string>();
    for (const row of cardsRes.rows) {
      cardTypeMap.set(String(row.id).toUpperCase(), String(row.card_type || '').toLowerCase());
    }

    const imported: string[] = [];
    const unknownIds = new Set<string>();

    for (const item of decksInput) {
      const name = String(item?.name || '').trim().slice(0, 120);
      const author = String(item?.author || 'Equestria Meta Archive').trim().slice(0, 120);
      if (!name) continue;

      const slug = `meta-${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48)}`;

      let maneId: string | null = item?.mane_character
        ? String(item.mane_character).trim().toUpperCase()
        : null;
      const storyDeck: string[] = [];
      const sceneDeck: string[] = [];
      const mainDeck: string[] = [];

      if (typeof item?.decklistText === 'string') {
        const lines = item.decklistText.split(/\r?\n/);
        for (const rawLine of lines) {
          const match = rawLine.trim().match(/^(\d+)\s*x?\s+([※A-Za-z0-9_-]+)/i);
          if (!match) continue;
          const qty = Math.min(15, Math.max(1, parseInt(match[1], 10)));
          const cid = match[2].toUpperCase();
          const cType = cardTypeMap.get(cid) || '';

          if (!cType) {
            unknownIds.add(cid);
            continue;
          }

          if (cType.includes('mane') || cType.includes('maincharacter')) {
            maneId = cid;
          } else if (cType.includes('story')) {
            for (let i = 0; i < qty; i++) storyDeck.push(cid);
          } else if (cType.includes('scene')) {
            for (let i = 0; i < qty; i++) sceneDeck.push(cid);
          } else {
            for (let i = 0; i < qty; i++) mainDeck.push(cid);
          }
        }
      } else {
        if (Array.isArray(item?.story_deck)) storyDeck.push(...item.story_deck);
        if (Array.isArray(item?.scene_deck)) sceneDeck.push(...item.scene_deck);
        if (Array.isArray(item?.main_deck)) mainDeck.push(...item.main_deck);
      }

      await pool.query(
        `INSERT INTO auth.decks (id, name, author, author_id, is_public, mane_character, cards)
         VALUES ($1, $2, $3, NULL, TRUE, $4::jsonb, $5::jsonb)
         ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name,
             author = EXCLUDED.author,
             is_public = TRUE,
             mane_character = EXCLUDED.mane_character,
             cards = EXCLUDED.cards`,
        [
          slug,
          name,
          author,
          maneId ? JSON.stringify({ id: maneId }) : null,
          JSON.stringify({
            story_deck: storyDeck.slice(0, 4),
            scene_deck: sceneDeck.slice(0, 15),
            main_deck: mainDeck.slice(0, 50),
          }),
        ]
      );
      imported.push(name);
    }

    return res.json({
      success: true,
      importedCount: imported.length,
      imported,
      unknownIds: Array.from(unknownIds),
    });
  } catch (err: any) {
    console.error('[SEED META DECKS ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to seed meta decks' });
  }
});

// 1. Search or list users from auth.users
router.get('/users', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const search = String(req.query.search || '').trim().slice(0, 100);
  try {
    if (search) {
      const pattern = `%${search}%`;
      const { rows } = await pool.query(
        `SELECT id, username, COALESCE(display_name, username) AS display_name, email, COALESCE(reward_points, 0) AS reward_points, is_verified, is_safe_mode, created_at
         FROM auth.users
         WHERE username ILIKE $1 OR COALESCE(display_name, '') ILIKE $1 OR COALESCE(email, '') ILIKE $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [pattern]
      );
      return res.json({ success: true, users: rows });
    }

    const { rows } = await pool.query(
      `SELECT id, username, COALESCE(display_name, username) AS display_name, email, COALESCE(reward_points, 0) AS reward_points, is_verified, is_safe_mode, created_at
       FROM auth.users
       ORDER BY created_at DESC
       LIMIT 50`
    );
    return res.json({ success: true, users: rows });
  } catch (err: any) {
    console.error('[ADMIN USERS GET ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to query users' });
  }
});

// 2. Award or deduct Pony Points for a user
router.post('/users/award-points', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const userId = String(req.body?.userId || '').trim();
  const ptsToAdd = Number(req.body?.points);

  if (!userId || !Number.isInteger(ptsToAdd) || ptsToAdd === 0 || Math.abs(ptsToAdd) > MAX_POINT_DELTA) {
    return res.status(400).json({
      success: false,
      error: `Invalid user ID or point amount (must be a non-zero integer within ±${MAX_POINT_DELTA})`,
    });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE auth.users
       SET reward_points = GREATEST(0, COALESCE(reward_points, 0) + $1)
       WHERE id = $2
       RETURNING id, username, reward_points`,
      [ptsToAdd, userId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const txCode = `ADMIN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    await pool
      .query(
        `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
         VALUES ($1, $2, 'ADMIN', $3, $4)`,
        [
          userId,
          txCode,
          ptsToAdd,
          ptsToAdd > 0
            ? `Admin grant by ${req.user?.username || 'admin'}`
            : `Admin deduction by ${req.user?.username || 'admin'}`,
        ]
      )
      .catch(() => {});

    invalidateUserCaches(userId);
    invalidateAdminStatsCache();
    return res.json({ success: true, user: rows[0] });
  } catch (err: any) {
    console.error('[ADMIN AWARD POINTS ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to update points' });
  }
});

// 3. Gift a specific card to a user
router.post('/users/gift-card', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const userId = String(req.body?.userId || '').trim();
  const cardId = String(req.body?.cardId || '').trim();
  if (!userId || !cardId) {
    return res.status(400).json({ success: false, error: 'Missing user ID or card ID' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cardCheck = await client.query('SELECT id, name FROM game.cards WHERE id = $1 LIMIT 1', [cardId]);
    if (cardCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Card not found in database' });
    }

    await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       VALUES ($1, $2, 1, FALSE)
       ON CONFLICT (user_id, card_id)
       DO UPDATE SET quantity = auth.user_cards.quantity + 1, user_alerted = FALSE`,
      [userId, cardId]
    );

    await client.query('COMMIT');
    invalidateUserCaches(userId);
    invalidateAdminStatsCache();
    return res.json({ success: true, message: `Successfully gifted ${cardCheck.rows[0].name} (${cardId})!` });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[ADMIN GIFT CARD ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to gift card' });
  } finally {
    client.release();
  }
});

// 4. Moderate user status
router.post('/users/moderate', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const userId = String(req.body?.userId || '').trim();
  const action = String(req.body?.action || '').trim().toUpperCase();
  if (!userId || !action) {
    return res.status(400).json({ success: false, error: 'Missing user ID or action' });
  }

  try {
    let updateQuery = '';
    const params = [userId];

    switch (action) {
      case 'SILENCE':
        updateQuery = `UPDATE auth.users SET is_safe_mode = TRUE WHERE id = $1 RETURNING id, username`;
        break;
      case 'SUSPEND':
      case 'BAN':
        updateQuery = `UPDATE auth.users SET is_safe_mode = TRUE, is_verified = FALSE WHERE id = $1 RETURNING id, username`;
        break;
      case 'ACTIVE':
        updateQuery = `UPDATE auth.users SET is_safe_mode = FALSE, is_verified = TRUE WHERE id = $1 RETURNING id, username`;
        break;
      default:
        return res.status(400).json({ success: false, error: 'Invalid moderation action' });
    }

    const { rows } = await pool.query(updateQuery, params);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    invalidateUserCaches(userId);
    return res.json({ success: true, message: `User ${rows[0].username} status updated to ${action}` });
  } catch (err: any) {
    console.error('[ADMIN MODERATE ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to update user status' });
  }
});

// 5. Emergency Owner-Gated Temporary Password Reset ("Nuclear Option")
router.post('/users/:id/temp-password', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const targetUserId = String(req.params.id || '').trim();
  const ownerSecret = String(req.body?.ownerSecret || '');
  const expectedSecret = String(process.env.OWNER_RECOVERY_SECRET || '');

  if (!targetUserId) {
    return res.status(400).json({ success: false, error: 'Missing target user ID' });
  }

  if (!expectedSecret) {
    return res.status(503).json({
      success: false,
      error: 'OWNER_RECOVERY_SECRET is not configured on the server.',
    });
  }

  const providedBuf = Buffer.from(ownerSecret);
  const expectedBuf = Buffer.from(expectedSecret);
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return res.status(403).json({
      success: false,
      error: 'Invalid owner recovery secret.',
    });
  }

  try {
    // Ensure recovery columns exist before updating
    await pool.query(`
      ALTER TABLE auth.users
        ADD COLUMN IF NOT EXISTS reset_token_hash TEXT,
        ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS recovery_key_hash TEXT,
        ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    const tempPassword = crypto.randomBytes(6).toString('base64url');
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const { rows } = await pool.query(
      `UPDATE auth.users
       SET password_hash = $1,
           must_change_password = TRUE,
           reset_token_hash = NULL,
           reset_token_expires = NULL
       WHERE id = $2
       RETURNING id, username`,
      [passwordHash, targetUserId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    return res.json({
      success: true,
      username: rows[0].username,
      tempPassword,
      message: `Temporary password generated for ${rows[0].username}.`,
    });
  } catch (err: any) {
    console.error('[ADMIN TEMP PASSWORD ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to generate temporary password' });
  }
});

export default router;