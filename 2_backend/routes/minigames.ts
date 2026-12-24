import { Router, Response } from 'express';
import { pool } from '../../4_data/db.js';
import {
  authenticateToken,
  AuthenticatedRequest,
} from '../middleware/authMiddleware.js';

const router = Router();

const DAILY_CAP = 100;
const COOLDOWN_SECONDS = 30;

// Server-side max payout per game so the client cannot spoof huge scores
const GAME_MAX_POINTS: Record<string, number> = {
  memory_match: 15,
  silhouette_guess: 20,
  card_quiz: 20,
  cloudsdale_dash: 20,
  sweet_apple_catch: 25,
  spike_bubble_pop: 20,
};

async function getDailyEarned(userId: string): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(points_awarded), 0)::int AS earned
     FROM game.minigame_rewards
     WHERE user_id = $1
       AND played_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC')`,
    [userId]
  );
  return rows[0]?.earned ?? 0;
}

// GET /api/minigames/status
router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = String(req.user?.id || '');
    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const dailyEarned = await getDailyEarned(userId);
    return res.json({
      dailyEarned,
      dailyCap: DAILY_CAP,
      remaining: Math.max(0, DAILY_CAP - dailyEarned),
    });
  } catch (err) {
    console.error('[MINIGAMES STATUS ERROR]', err);
    return res.status(500).json({ message: 'Failed to load mini-game status.' });
  }
});

// GET /api/minigames/leaderboard
router.get('/leaderboard', async (_req, res: Response) => {
  try {
    const { rows } = await pool.query(
      `WITH best_per_player AS (
         SELECT
           r.game_id,
           r.user_id,
           MAX(r.score)::int AS score,
           MIN(r.played_at) AS first_at
         FROM game.minigame_rewards r
         GROUP BY r.game_id, r.user_id
       ),
       ranked AS (
         SELECT
           b.game_id AS "gameId",
           b.score,
           COALESCE(u.username, 'Player') AS username,
           b.first_at AS "playedAt",
           ROW_NUMBER() OVER (
             PARTITION BY b.game_id
             ORDER BY b.score DESC, b.first_at ASC
           ) AS rank
         FROM best_per_player b
         LEFT JOIN auth.users u ON u.id = b.user_id
       )
       SELECT "gameId", score, username, "playedAt", rank::int
       FROM ranked
       WHERE rank <= 5
       ORDER BY "gameId", rank ASC`
    );

    return res.json({ leaders: rows });
  } catch (err) {
    console.error('[MINIGAMES LEADERBOARD ERROR]', err);
    return res.status(500).json({ message: 'Failed to load arcade leaderboard.' });
  }
});

// POST /api/minigames/claim
router.post('/claim', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = String(req.user?.id || '');
    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { gameId, score, meta } = req.body || {};
    const maxForGame = GAME_MAX_POINTS[String(gameId)];
    if (!maxForGame) {
      return res.status(400).json({ message: 'Invalid mini-game ID.' });
    }

    // Per-game cooldown check
    const cooldownRes = await pool.query(
      `SELECT played_at
       FROM game.minigame_rewards
       WHERE user_id = $1 AND game_id = $2
       ORDER BY played_at DESC
       LIMIT 1`,
      [userId, gameId]
    );
    if (cooldownRes.rows.length > 0) {
      const elapsedSec =
        (Date.now() - new Date(cooldownRes.rows[0].played_at).getTime()) / 1000;
      if (elapsedSec < COOLDOWN_SECONDS) {
        const wait = Math.ceil(COOLDOWN_SECONDS - elapsedSec);
        return res.status(429).json({
          message: `Please wait ${wait}s before claiming again for this game.`,
        });
      }
    }

    const dailyEarned = await getDailyEarned(userId);
    const remaining = Math.max(0, DAILY_CAP - dailyEarned);

    const rawScore = Math.max(0, Math.floor(Number(score) || 0));
    const safeScore = Math.min(maxForGame, rawScore);
    const pointsAwarded = Math.min(safeScore, remaining);

    // Log rawScore for the arcade leaderboard, points_awarded stays capped
    await pool.query(
      `INSERT INTO game.minigame_rewards (user_id, game_id, score, points_awarded, meta)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, gameId, rawScore, pointsAwarded, JSON.stringify(meta || {})]
    );

    let newBalance: number | undefined;
    if (pointsAwarded > 0) {
      const updateRes = await pool.query(
        `UPDATE auth.users
         SET reward_points = COALESCE(reward_points, 0) + $1
         WHERE id = $2
         RETURNING reward_points`,
        [pointsAwarded, userId]
      );
      newBalance = updateRes.rows[0]?.reward_points;
    }

    return res.json({
      pointsAwarded,
      dailyEarned: dailyEarned + pointsAwarded,
      dailyCap: DAILY_CAP,
      remaining: Math.max(0, remaining - pointsAwarded),
      ...(newBalance !== undefined ? { newBalance } : {}),
      ...(pointsAwarded === 0
        ? { message: 'Daily mini-game Pony Points cap reached! Come back tomorrow.' }
        : {}),
    });
  } catch (err) {
    console.error('[MINIGAMES CLAIM ERROR]', err);
    return res.status(500).json({ message: 'Failed to claim mini-game reward.' });
  }
});

export default router;