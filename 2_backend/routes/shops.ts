import express from 'express';
import { pool } from '../../4_data/db';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware';
import { routeCache } from '../utils/ttlCache';

const router = express.Router();
const SHOP_STATUS_TTL_MS = 12_000;

interface PackTierConfig {
  name: string;
  badge: string;
  cost: number;
  packsCount: number;
  cardsPerPack: number;
  category: 'GENERAL' | 'SET' | 'CHARACTER' | 'HIGH_VALUE';
  setFilter?: string;
  characterFilter?: string;
  guaranteedTopSlot?: boolean;
  description: string;
  rates: Record<string, number>;
}

const PACK_ELIGIBLE_SQL = `
  (
    rarity IN ('SR', 'GR', 'CR', 'RR')
    OR id ILIKE '%-S'
  )
  AND id NOT ILIKE 'SD%'
  AND rarity NOT IN ('C', 'U', 'SPR', 'ER')
`;

// Official Kayou ladder: SR < GR < CR < RR < Shining (※)
const STANDARD_RATES = { SR: 0.50, GR: 0.24, CR: 0.14, RR: 0.08, SHINING: 0.04 };
const TARGETED_RATES = { SR: 0.48, GR: 0.24, CR: 0.15, RR: 0.08, SHINING: 0.05 };

const PACK_TIERS: Record<string, PackTierConfig> = {
  STANDARD: {
    name: 'Standard Booster Pack',
    badge: '3 CHASE CARDS',
    cost: 100,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'GENERAL',
    description:
      '3 chase cards (SR, GR, CR, RR & Shining ※). Includes 10-pack RR/Shining pity guarantee!',
    rates: STANDARD_RATES,
  },
  BUNDLE: {
    name: '5-Pack Booster Box',
    badge: '15 CARDS (5×3)',
    cost: 450,
    packsCount: 5,
    cardsPerPack: 3,
    category: 'GENERAL',
    guaranteedTopSlot: true,
    description:
      '5 Standard Boosters (10% discount) with a guaranteed CR, RR, or Shining (※) hit!',
    rates: { SR: 0.50, GR: 0.24, CR: 0.14, RR: 0.08, SHINING: 0.04 },
  },
  SET_BP01: {
    name: 'BP01 Booster Pack',
    badge: '3 BP01 CARDS',
    cost: 115,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'SET',
    setFilter: 'BP01-',
    description: '3 chase cards strictly from BP01 (SR, GR, CR, RR & Shining ※).',
    rates: TARGETED_RATES,
  },
  SET_BP02: {
    name: 'BP02 Booster Pack',
    badge: '3 BP02 CARDS',
    cost: 115,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'SET',
    setFilter: 'BP02-',
    description: '3 chase cards strictly from BP02 (SR, GR, CR, RR & Shining ※).',
    rates: TARGETED_RATES,
  },
  SET_BP03: {
    name: 'BP03 Booster Pack',
    badge: '3 BP03 CARDS',
    cost: 115,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'SET',
    setFilter: 'BP03-',
    description: '3 chase cards strictly from BP03 (SR, GR, CR, RR & Shining ※).',
    rates: TARGETED_RATES,
  },
  SET_BP04: {
    name: 'BP04 Booster Pack',
    badge: '3 BP04 CARDS',
    cost: 115,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'SET',
    setFilter: 'BP04-',
    description: '3 chase cards strictly from BP04 (SR, GR, CR, RR & Shining ※).',
    rates: TARGETED_RATES,
  },
  CHAR_TWILIGHT: {
    name: 'Twilight Sparkle Pack',
    badge: '3 TWILIGHT CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Twilight Sparkle',
    description: '3 chase cards featuring or referencing Twilight Sparkle!',
    rates: TARGETED_RATES,
  },
  CHAR_RAINBOW: {
    name: 'Rainbow Dash Pack',
    badge: '3 RAINBOW CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Rainbow Dash',
    description: '3 chase cards featuring or referencing Rainbow Dash!',
    rates: TARGETED_RATES,
  },
  CHAR_APPLEJACK: {
    name: 'Applejack Pack',
    badge: '3 APPLEJACK CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Applejack',
    description: '3 chase cards featuring or referencing Applejack!',
    rates: TARGETED_RATES,
  },
  CHAR_RARITY: {
    name: 'Rarity Pack',
    badge: '3 RARITY CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Rarity',
    description: '3 chase cards featuring or referencing Rarity!',
    rates: TARGETED_RATES,
  },
  CHAR_FLUTTERSHY: {
    name: 'Fluttershy Pack',
    badge: '3 FLUTTERSHY CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Fluttershy',
    description: '3 chase cards featuring or referencing Fluttershy!',
    rates: TARGETED_RATES,
  },
  CHAR_PINKIE: {
    name: 'Pinkie Pie Pack',
    badge: '3 PINKIE CARDS',
    cost: 125,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'CHARACTER',
    characterFilter: 'Pinkie Pie',
    description: '3 chase cards featuring or referencing Pinkie Pie!',
    rates: TARGETED_RATES,
  },
  SHINING: {
    name: 'Shining & RR+ Pack',
    badge: '1 CR / RR / ※',
    cost: 150,
    packsCount: 1,
    cardsPerPack: 1,
    category: 'HIGH_VALUE',
    description:
      '1 guaranteed Colorful Rare (CR), Ruby Rare (RR), or Shining (※) alternate art!',
    rates: { CR: 0.45, RR: 0.35, SHINING: 0.20 },
  },
  ROYAL_VAULT: {
    name: 'Royal Vault Pack',
    badge: '1 GUARANTEED RR / ※',
    cost: 350,
    packsCount: 1,
    cardsPerPack: 3,
    category: 'HIGH_VALUE',
    guaranteedTopSlot: true,
    description:
      '3 premium chase cards with at least 1 guaranteed RR or Shining (※) hit!',
    rates: { CR: 0.45, RR: 0.35, SHINING: 0.20 },
  },
  PRISMATIC_ALL_FOIL: {
    name: 'Prismatic Foil Pack',
    badge: '2 RR / SHINING ※',
    cost: 350,
    packsCount: 1,
    cardsPerPack: 2,
    category: 'HIGH_VALUE',
    description:
      '2 ultra-rare slots containing only Ruby Rares (RR) or Shining (※) alternate arts.',
    rates: { RR: 0.55, SHINING: 0.45 },
  },
};

// Balanced duplicate dust (~64% EV on Standard 3-card packs)
const TRADE_IN_VALUES: Record<string, number> = {
  C: 5,
  U: 10,
  SPR: 10,
  ER: 10,
  SR: 10,
  GR: 20,
  CR: 35,
  RR: 50,
  SHINING: 75,
};

// Direct crafting prices (Glass Display Case stays discounted vs. direct craft)
const CRAFT_PRICES: Record<string, number> = {
  SR: 120,
  GR: 200,
  CR: 350,
  RR: 500,
  SHINING: 800,
};

function getCurrentWeekId(): string {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getDustValue(cardId: string, rarity: string): number {
  if (String(cardId || '').toUpperCase().endsWith('-S')) {
    return TRADE_IN_VALUES.SHINING;
  }
  const r = String(rarity || 'SR').toUpperCase();
  return TRADE_IN_VALUES[r] ?? TRADE_IN_VALUES.SR;
}

function rollRarity(rates: Record<string, number>): string {
  const roll = Math.random();
  let cumulative = 0;
  for (const [rarity, prob] of Object.entries(rates)) {
    cumulative += prob;
    if (roll <= cumulative) return rarity;
  }
  const keys = Object.keys(rates);
  return keys[0] || 'SR';
}

async function computeTradeInSummaryAndOwned(client: any, userId: string | number) {
  const ownedRes = await client.query(
    `SELECT uc.card_id, uc.quantity, c.card_type, c.rarity
     FROM auth.user_cards uc
     JOIN game.cards c ON uc.card_id = c.id
     WHERE uc.user_id = $1`,
    [userId]
  );

  const ownedQuantities: Record<string, number> = {};
  let extraCardsCount = 0;
  let totalPointsValue = 0;

  for (const row of ownedRes.rows) {
    const qty = Number(row.quantity) || 0;
    ownedQuantities[row.card_id] = qty;
    const isMane = /mane|main/i.test(String(row.card_type || ''));
    const maxPlayset = isMane ? 1 : 4;
    if (qty > maxPlayset) {
      const extras = qty - maxPlayset;
      extraCardsCount += extras;
      totalPointsValue += extras * getDustValue(row.card_id, row.rarity);
    }
  }

  return {
    ownedQuantities,
    tradeInSummary: { extraCardsCount, totalPointsValue },
  };
}

async function drawCardForRarity(
  client: any,
  targetRarity: string,
  tier: PackTierConfig
): Promise<any | null> {
  const params: any[] = [];
  const clauses: string[] = [PACK_ELIGIBLE_SQL];

  if (targetRarity === 'SHINING') {
    clauses.push(`id ILIKE '%-S'`);
  } else {
    params.push(targetRarity);
    clauses.push(`rarity = $${params.length} AND id NOT ILIKE '%-S'`);
  }

  if (tier.setFilter) {
    params.push(`${tier.setFilter}%`);
    clauses.push(`id ILIKE $${params.length}`);
  }

  if (tier.characterFilter) {
    params.push(`%${tier.characterFilter}%`);
    const pIdx = params.length;
    clauses.push(`(name ILIKE $${pIdx} OR effect_text ILIKE $${pIdx})`);
  }

  const sql = `
    SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
    FROM game.cards
    WHERE ${clauses.join(' AND ')}
    ORDER BY RANDOM()
    LIMIT 1
  `;

  const res = await client.query(sql, params);
  if (res.rows.length > 0) return res.rows[0];

  // Fallback within the same set/character if exact rarity is missing
  const fallbackParams: any[] = [];
  const fallbackClauses: string[] = [PACK_ELIGIBLE_SQL];
  if (tier.setFilter) {
    fallbackParams.push(`${tier.setFilter}%`);
    fallbackClauses.push(`id ILIKE $${fallbackParams.length}`);
  }
  if (tier.characterFilter) {
    fallbackParams.push(`%${tier.characterFilter}%`);
    const pIdx = fallbackParams.length;
    fallbackClauses.push(`(name ILIKE $${pIdx} OR effect_text ILIKE $${pIdx})`);
  }

  const fbRes = await client.query(
    `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
     FROM game.cards
     WHERE ${fallbackClauses.join(' AND ')}
     ORDER BY RANDOM()
     LIMIT 1`,
    fallbackParams
  );
  if (fbRes.rows.length > 0) return fbRes.rows[0];

  const anyRes = await client.query(
    `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
     FROM game.cards
     WHERE ${PACK_ELIGIBLE_SQL}
     ORDER BY RANDOM()
     LIMIT 1`
  );
  return anyRes.rows[0] || null;
}

// GET /api/shop/status
router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const weekId = getCurrentWeekId();
  const cacheKey = `shop:status:${userId}:${weekId}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return res.json(cached);

  const client = await pool.connect();
  try {
    const userRes = await client.query(
      'SELECT reward_points, COALESCE(pack_pity_counter, 0) AS pity_counter FROM auth.users WHERE id = $1 LIMIT 1',
      [userId]
    );
    const rewardPoints = Number(userRes.rows[0]?.reward_points ?? 0);
    const pityCounter = Number(userRes.rows[0]?.pity_counter ?? 0);

    let dealsRes = await client.query(
      `SELECT d.id, d.price, d.slot_index, c.id as card_id, c.name, c.card_type, c.element, c.rarity, c.cost, c.power, c.effect_text, c.image_url
       FROM game.weekly_shop_deals d
       JOIN game.cards c ON d.card_id = c.id
       WHERE d.week_identifier = $1 ORDER BY d.slot_index ASC`,
      [weekId]
    );

    if (dealsRes.rows.length < 4) {
      const slotSpecs = [
        { query: `rarity = 'SR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 150 },
        { query: `rarity = 'GR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 250 },
        { query: `rarity = 'CR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 400 },
        { query: `(rarity = 'RR' OR id ILIKE '%-S') AND ${PACK_ELIGIBLE_SQL}`, price: 550 },
      ];

      const existingSlots = new Set(dealsRes.rows.map((r: any) => Number(r.slot_index)));

      for (let i = 0; i < slotSpecs.length; i++) {
        if (existingSlots.has(i)) continue;
        const spec = slotSpecs[i];
        try {
          const pickRes = await client.query(
            `SELECT id FROM game.cards WHERE ${spec.query} ORDER BY RANDOM() LIMIT 1`
          );
          const pickedId = pickRes.rows[0]?.id;
          if (!pickedId) continue;

          await client.query(
            `INSERT INTO game.weekly_shop_deals (week_identifier, slot_index, card_id, price)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (week_identifier, slot_index) DO NOTHING`,
            [weekId, i, pickedId, spec.price]
          );
        } catch (insertErr: any) {
          console.error(`[WEEKLY DEALS] Slot ${i} insert failed for ${weekId}:`, insertErr.message);
        }
      }

      dealsRes = await client.query(
        `SELECT d.id, d.price, d.slot_index, c.id as card_id, c.name, c.card_type, c.element, c.rarity, c.cost, c.power, c.effect_text, c.image_url
         FROM game.weekly_shop_deals d
         JOIN game.cards c ON d.card_id = c.id
         WHERE d.week_identifier = $1 ORDER BY d.slot_index ASC`,
        [weekId]
      );

      if (dealsRes.rows.length === 0) {
        console.warn(`[WEEKLY DEALS] Still 0 rows for week ${weekId} after auto-fill!`);
      }
    }

    const { ownedQuantities, tradeInSummary } = await computeTradeInSummaryAndOwned(client, userId);

    const payload = {
      reward_points: rewardPoints,
      pityCounter,
      weekId,
      weeklyDeals: dealsRes.rows,
      tiers: PACK_TIERS,
      tradeInValues: TRADE_IN_VALUES,
      craftPrices: CRAFT_PRICES,
      tradeInSummary,
      ownedQuantities,
    };

    if (dealsRes.rows.length > 0) {
      routeCache.set(cacheKey, payload, SHOP_STATUS_TTL_MS);
    }
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/shop/buy-pack
router.post('/buy-pack', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  const tierKey = String(req.body?.tier || 'STANDARD').toUpperCase();
  const tier = PACK_TIERS[tierKey];
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!tier) return res.status(400).json({ error: 'Invalid pack tier.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      'SELECT reward_points, COALESCE(pack_pity_counter, 0) AS pity_counter FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const currentPoints = Number(userRes.rows[0]?.reward_points ?? 0);
    let pityCounter = Number(userRes.rows[0]?.pity_counter ?? 0);

    if (currentPoints < tier.cost) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Not enough Pony Points!' });
    }

    const remainingPointsBase = currentPoints - tier.cost;
    const totalCards = tier.packsCount * tier.cardsPerPack;
    const pulledCards: any[] = [];
    let autoDustEarned = 0;

    for (let i = 0; i < totalCards; i++) {
      let targetRarity = rollRarity(tier.rates);

      if (tier.guaranteedTopSlot && i === totalCards - 1) {
        targetRarity = Math.random() < 0.35 ? 'SHINING' : 'RR';
      } else if (tierKey === 'STANDARD') {
        pityCounter += 1;
        if (pityCounter >= 10) {
          targetRarity = Math.random() < 0.35 ? 'SHINING' : 'RR';
          pityCounter = 0;
        } else if (targetRarity === 'RR' || targetRarity === 'SHINING') {
          pityCounter = 0;
        }
      }

      const card = await drawCardForRarity(client, targetRarity, tier);
      if (!card) continue;

      const isMane = /mane|main/i.test(String(card.card_type || ''));
      const maxPlayset = isMane ? 1 : 4;

      const ownedRes = await client.query(
        'SELECT quantity FROM auth.user_cards WHERE user_id = $1 AND card_id = $2 LIMIT 1',
        [userId, card.id]
      );
      const currentQty = Number(ownedRes.rows[0]?.quantity || 0);

      if (currentQty >= maxPlayset) {
        const dust = getDustValue(card.id, card.rarity);
        autoDustEarned += dust;
        pulledCards.push({ ...card, convertedToDust: dust });
      } else {
        await client.query(
          `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
           VALUES ($1, $2, 1, TRUE)
           ON CONFLICT (user_id, card_id)
           DO UPDATE SET quantity = auth.user_cards.quantity + 1, user_alerted = TRUE`,
          [userId, card.id]
        );
        pulledCards.push(card);
      }
    }

    const finalPoints = remainingPointsBase + autoDustEarned;
    await client.query(
      'UPDATE auth.users SET reward_points = $1, pack_pity_counter = $2 WHERE id = $3',
      [finalPoints, pityCounter, userId]
    );

    await client
      .query(
        `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
         VALUES ($1, $2, 'SHOP_PACK', $3, $4)`,
        [userId, `PACK-${Date.now()}`, -tier.cost + autoDustEarned, `Opened ${tier.name}`]
      )
      .catch(() => {});

    const { ownedQuantities, tradeInSummary } = await computeTradeInSummaryAndOwned(client, userId);

    await client.query('COMMIT');
    routeCache.invalidate(`auth:me:${userId}`);
    routeCache.invalidatePrefix(`shop:status:${userId}:`);

    return res.json({
      success: true,
      cards: pulledCards,
      autoDustEarned,
      remainingPoints: finalPoints,
      pityCounter,
      tradeInSummary,
      ownedQuantities,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[BUY PACK ERROR]', err.message);
    return res.status(500).json({ error: 'Failed to open pack.' });
  } finally {
    client.release();
  }
});

// POST /api/shop/buy-deal
router.post('/buy-deal', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  const dealId = Number(req.body?.dealId);
  if (!userId || !dealId) return res.status(400).json({ error: 'Invalid deal ID.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const dealRes = await client.query(
      `SELECT d.id, d.price, d.card_id, c.name, c.card_type
       FROM game.weekly_shop_deals d
       JOIN game.cards c ON d.card_id = c.id
       WHERE d.id = $1 LIMIT 1`,
      [dealId]
    );
    if (dealRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const deal = dealRes.rows[0];
    const isMane = /mane|main/i.test(String(deal.card_type || ''));
    const maxPlayset = isMane ? 1 : 4;

    const ownedRes = await client.query(
      'SELECT quantity FROM auth.user_cards WHERE user_id = $1 AND card_id = $2 LIMIT 1',
      [userId, deal.card_id]
    );
    const currentQty = Number(ownedRes.rows[0]?.quantity || 0);
    if (currentQty >= maxPlayset) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'You already own the maximum playset of this card.' });
    }

    const userRes = await client.query(
      'SELECT reward_points FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const currentPoints = Number(userRes.rows[0]?.reward_points ?? 0);
    const price = Number(deal.price);
    if (currentPoints < price) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Not enough Pony Points for this single.' });
    }

    const newPoints = currentPoints - price;
    await client.query('UPDATE auth.users SET reward_points = $1 WHERE id = $2', [
      newPoints,
      userId,
    ]);

    const newQty = currentQty + 1;
    await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       VALUES ($1, $2, 1, TRUE)
       ON CONFLICT (user_id, card_id)
       DO UPDATE SET quantity = auth.user_cards.quantity + 1, user_alerted = TRUE`,
      [userId, deal.card_id]
    );

    const { ownedQuantities, tradeInSummary } = await computeTradeInSummaryAndOwned(client, userId);

    await client.query('COMMIT');
    routeCache.invalidate(`auth:me:${userId}`);
    routeCache.invalidatePrefix(`shop:status:${userId}:`);

    return res.json({
      success: true,
      remainingPoints: newPoints,
      newQuantity: newQty,
      maxPlayset,
      ownedQuantities,
      tradeInSummary,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[BUY DEAL ERROR]', err.message);
    return res.status(500).json({ error: 'Failed to purchase single.' });
  } finally {
    client.release();
  }
});

// POST /api/shop/trade-in-extras
router.post('/trade-in-extras', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const ownedRes = await client.query(
      `SELECT uc.card_id, uc.quantity, c.card_type, c.rarity
       FROM auth.user_cards uc
       JOIN game.cards c ON uc.card_id = c.id
       WHERE uc.user_id = $1 FOR UPDATE OF uc`,
      [userId]
    );

    let tradedCount = 0;
    let pointsEarned = 0;

    for (const row of ownedRes.rows) {
      const qty = Number(row.quantity) || 0;
      const isMane = /mane|main/i.test(String(row.card_type || ''));
      const maxPlayset = isMane ? 1 : 4;
      if (qty > maxPlayset) {
        const extras = qty - maxPlayset;
        tradedCount += extras;
        pointsEarned += extras * getDustValue(row.card_id, row.rarity);
        await client.query(
          'UPDATE auth.user_cards SET quantity = $1 WHERE user_id = $2 AND card_id = $3',
          [maxPlayset, userId, row.card_id]
        );
      }
    }

    const userRes = await client.query(
      'SELECT reward_points FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const remainingPoints = Number(userRes.rows[0]?.reward_points ?? 0) + pointsEarned;

    await client.query('UPDATE auth.users SET reward_points = $1 WHERE id = $2', [
      remainingPoints,
      userId,
    ]);

    const { ownedQuantities, tradeInSummary } = await computeTradeInSummaryAndOwned(client, userId);

    await client.query('COMMIT');
    routeCache.invalidate(`auth:me:${userId}`);
    routeCache.invalidatePrefix(`shop:status:${userId}:`);

    return res.json({
      success: true,
      tradedCount,
      pointsEarned,
      remainingPoints,
      ownedQuantities,
      tradeInSummary,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[TRADE IN ERROR]', err.message);
    return res.status(500).json({ error: 'Failed to trade in extra cards.' });
  } finally {
    client.release();
  }
});

// POST /api/shop/craft-card
router.post('/craft-card', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  const cardId = String(req.body?.cardId || '').trim();
  if (!userId || !cardId) {
    return res.status(400).json({ error: 'Missing card ID.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cardRes = await client.query(
      'SELECT id, name, card_type, rarity FROM game.cards WHERE id = $1 LIMIT 1',
      [cardId]
    );
    if (cardRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Card not found.' });
    }

    const card = cardRes.rows[0];
    const isShining = String(card.id).toUpperCase().endsWith('-S');
    const rarityKey = isShining ? 'SHINING' : String(card.rarity || 'SR').toUpperCase();
    const cost = CRAFT_PRICES[rarityKey];

    if (!cost) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This card is already free or not craftable.' });
    }

    const isMane = /mane|main/i.test(String(card.card_type || ''));
    const maxPlayset = isMane ? 1 : 4;

    const ownedRes = await client.query(
      'SELECT quantity FROM auth.user_cards WHERE user_id = $1 AND card_id = $2 LIMIT 1',
      [userId, card.id]
    );
    const currentQty = Number(ownedRes.rows[0]?.quantity || 0);
    if (currentQty >= maxPlayset) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `You already own the full playset (${currentQty}/${maxPlayset}) of ${card.name}.`,
      });
    }

    const userRes = await client.query(
      'SELECT reward_points FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const currentPoints = Number(userRes.rows[0]?.reward_points || 0);
    if (currentPoints < cost) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Not enough Pony Points (need ${cost} PP).` });
    }

    const newPoints = currentPoints - cost;
    await client.query('UPDATE auth.users SET reward_points = $1 WHERE id = $2', [
      newPoints,
      userId,
    ]);

    const newQty = currentQty + 1;
    await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       VALUES ($1, $2, 1, TRUE)
       ON CONFLICT (user_id, card_id)
       DO UPDATE SET quantity = auth.user_cards.quantity + 1, user_alerted = TRUE`,
      [userId, card.id]
    );

    await client
      .query(
        `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
         VALUES ($1, $2, 'CRAFT', $3, $4)`,
        [userId, `CRAFT-${Date.now()}`, -cost, `Crafted ${card.name} (${card.id})`]
      )
      .catch(() => {});

    await client.query('COMMIT');
    routeCache.invalidate(`auth:me:${userId}`);
    routeCache.invalidatePrefix(`shop:status:${userId}:`);

    return res.json({
      success: true,
      cardId: card.id,
      cardName: card.name,
      newQuantity: newQty,
      maxPlayset,
      remainingPoints: newPoints,
      cost,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[CRAFT CARD ERROR]', err.message);
    return res.status(500).json({ error: 'Failed to craft card.' });
  } finally {
    client.release();
  }
});

export default router;