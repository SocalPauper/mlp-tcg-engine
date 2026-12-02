import { Router } from 'express';
import { pool } from '../../4_data/db.js';
import { routeCache } from '../utils/ttlCache.js';

const router = Router();

const CARDS_FULL_CACHE_KEY = 'cards:all:full';
const CARDS_SLIM_CACHE_KEY = 'cards:all:slim';
const CARDS_CACHE_TTL_MS = 30_000;

router.get('/cards', async (req, res) => {
  try {
    const slim = req.query.slim === '1' || req.query.slim === 'true';
    const cacheKey = slim ? CARDS_SLIM_CACHE_KEY : CARDS_FULL_CACHE_KEY;

    const cached = routeCache.get<any[]>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const query = slim
      ? `SELECT id, name, card_type, element, rarity, image_url FROM game.cards ORDER BY id ASC;`
      : `SELECT * FROM game.cards ORDER BY id ASC;`;

    const result = await pool.query(query);
    routeCache.set(cacheKey, result.rows, CARDS_CACHE_TTL_MS);
    return res.json(result.rows);
  } catch (err) {
    console.error('Failed to fetch cards from database:', err);
    return res
      .status(500)
      .json({ success: false, message: 'Internal server error loading cards.' });
  }
});

export default router;