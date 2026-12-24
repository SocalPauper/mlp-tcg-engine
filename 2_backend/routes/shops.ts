import express from 'express';
import { pool } from '../../4_data/db.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { invalidateAdminStatsCache } from './admin.js';
import { routeCache } from '../utils/ttlCache.js';

const router = express.Router();

const SHOP_STATUS_TTL_MS = 12_000;

function getShopStatusCacheKey(userId: string | number, weekId: string) {
  return `shop:status:${String(userId)}:${weekId}`;
}

function invalidateShopUserCache(userId: string | number) {
  routeCache.invalidatePrefix(`shop:status:${String(userId)}:`);
  routeCache.invalidate(`auth:me:${String(userId)}`);
}

// Exclude free-pool cards (all non-Shining Scenes, Items, Events, C/U/SPR/ER, SD01, Tokens)
// and exclude Everyday scene cards from pack pulls.
const PACK_ELIGIBLE_SQL = `
  LOWER(COALESCE(card_type, '')) <> 'token'
  AND NOT (
    LOWER(COALESCE(card_type, '')) IN ('scene', 'item', 'event')
    AND id NOT ILIKE '%-S'
  )
  AND NOT (
    (
      rarity IN ('C', 'U', 'SPR', 'ER')
      OR id ILIKE 'SD01%'
      OR LOWER(COALESCE(element, '')) = 'everyday'
    )
    AND id NOT ILIKE '%-S'
  )
  AND LOWER(COALESCE(element, '')) <> 'everyday'
  AND id !~* '-EV\\d+'
  AND UPPER(id) NOT IN (
    'SD01-ER01', 'SD01-ER01-S',
    'SD01-ER02', 'SD01-ER02-S',
    'SD01-ER03', 'SD01-ER03-S',
    'SD01-ER04', 'SD01-ER04-S',
    'SD01-ER05', 'SD01-ER05-S',
    'SD01-ER06', 'SD01-ER06-S',
    'SD01-ER07', 'SD01-ER07-S',
    'SD01-ER08', 'SD01-ER08-S',
    'SD01-ER09', 'SD01-ER09-S',
    'SD01-ER10', 'SD01-ER10-S',
    'SD01-ER11', 'SD01-ER11-S',
    'SD01-ER12', 'SD01-ER12-S',
    'BP02-ER01', 'BP02-ER01-S',
    'BP02-ER02', 'BP02-ER02-S',
    'BP02-ER03', 'BP02-ER03-S',
    'BP02-ER04', 'BP02-ER04-S',
    'BP02-ER05', 'BP02-ER05-S',
    'BP02-ER06', 'BP02-ER06-S',
    'GR-EV01', 'GR-EV02', 'GR-EV03'
  )
`;

interface PackTierConfig {
  name: string;
  badge: string;
  cost: number;
  packsCount: number;
  cardsPerPack: number;
  category: 'GENERAL' | 'SET' | 'CHARACTER' | 'HIGH_VALUE';
  characterFilter?: string;
  setFilter?: string;
  guaranteedTopSlot?: boolean;
  description: string;
  rates: Record<string, number>;
}

// True Kayou hit-slot distribution (excluding free C/U/SPR/ER fillers)
const STANDARD_RATES = {
  SR: 0.50,
  GR: 0.24,
  CR: 0.14,
  RR: 0.08,
  SHINING: 0.04, // Parallel ※ alt-arts (SPR※ / GR※ / CR※ / RR※ / ER※)
};

const TARGETED_RATES = {
  SR: 0.48,
  GR: 0.24,
  CR: 0.15,
  RR: 0.08,
  SHINING: 0.05,
};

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
    cost: 180,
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
    cost: 500,
    packsCount: 1,
    cardsPerPack: 2,
    category: 'HIGH_VALUE',
    description:
      '2 ultra-rare slots containing only Ruby Rares (RR) or Shining (※) alternate arts.',
    rates: { RR: 0.55, SHINING: 0.45 },
  },
};

const TRADE_IN_VALUES: Record<string, number> = {
  C: 5,
  U: 10,
  SPR: 12,
  ER: 12,
  SR: 15,
  GR: 25,
  CR: 40,
  RR: 60,
  SHINING: 90,
};

function getCurrentWeekId() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getCardDustRate(cardId: string, rarity: string): number {
  if (String(cardId || '').trim().toUpperCase().endsWith('-S')) {
    return TRADE_IN_VALUES.SHINING;
  }
  return TRADE_IN_VALUES[String(rarity || 'SR').trim().toUpperCase()] ?? 15;
}

function getMaxPlaysetForCard(cardType: string): number {
  const t = String(cardType || '').trim().toLowerCase();
  return t.includes('mane') || t.includes('main character') ? 1 : 4;
}

async function recordShopPointTransaction(
  client: any,
  userId: string,
  delta: number,
  reason: string
) {
  if (!delta || delta === 0) return;
  const txCode = `SHOP-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
  await client.query(
    `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
     VALUES ($1, $2, 'SHOP', $3, $4)`,
    [userId, txCode, delta, reason]
  );

  if (delta < 0) {
    await client.query(
      `INSERT INTO game.site_metrics (metric_key, metric_value, updated_at)
       VALUES ('pony_points_spent', $1, NOW())
       ON CONFLICT (metric_key)
       DO UPDATE SET metric_value = game.site_metrics.metric_value + EXCLUDED.metric_value,
                     updated_at = NOW()`,
      [Math.abs(delta)]
    );
  }
}

async function calculateTradeInSummary(client: any, userId: string) {
  const { rows } = await client.query(
    `SELECT uc.card_id, uc.quantity, c.rarity, c.card_type
     FROM auth.user_cards uc
     JOIN game.cards c ON uc.card_id = c.id
     WHERE uc.user_id = $1`,
    [userId]
  );

  let extraCardsCount = 0;
  let totalPointsValue = 0;

  for (const row of rows) {
    const maxPlayset = getMaxPlaysetForCard(row.card_type);
    const qty = Number(row.quantity) || 0;
    if (qty > maxPlayset) {
      const extras = qty - maxPlayset;
      const rate = getCardDustRate(row.card_id, row.rarity);
      extraCardsCount += extras;
      totalPointsValue += extras * rate;
    }
  }

  return { extraCardsCount, totalPointsValue };
}

async function getUserOwnedQuantities(client: any, userId: string): Promise<Record<string, number>> {
  const { rows } = await client.query(
    `SELECT card_id, quantity FROM auth.user_cards WHERE user_id = $1`,
    [userId]
  );
  const ownedQuantities: Record<string, number> = {};
  for (const r of rows) {
    ownedQuantities[r.card_id] = Number(r.quantity) || 0;
  }
  return ownedQuantities;
}

async function drawSingleChaseCard(
  client: any,
  bucket: string,
  characterFilter?: string,
  setFilter?: string
) {
  let cardRes;

  if (setFilter) {
    const setPattern = `${setFilter}%`;
    if (bucket === 'SHINING') {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE id ILIKE $1
           AND id ILIKE '%-S'
           AND LOWER(COALESCE(card_type, '')) <> 'token'
         ORDER BY RANDOM() LIMIT 1`,
        [setPattern]
      );
    } else {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE id ILIKE $1
           AND rarity = $2
           AND id NOT ILIKE '%-S'
           AND ${PACK_ELIGIBLE_SQL}
         ORDER BY RANDOM() LIMIT 1`,
        [setPattern, bucket]
      );
    }

    if (!cardRes || cardRes.rows.length === 0) {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE id ILIKE $1
           AND (rarity IN ('SR', 'RR', 'CR', 'GR') OR id ILIKE '%-S')
           AND ${PACK_ELIGIBLE_SQL}
         ORDER BY RANDOM() LIMIT 1`,
        [setPattern]
      );
    }
    if (cardRes && cardRes.rows.length > 0) {
      return cardRes.rows[0];
    }
  }

  if (characterFilter) {
    const pattern = `%${characterFilter}%`;
    if (bucket === 'SHINING') {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE id ILIKE '%-S'
           AND LOWER(COALESCE(card_type, '')) <> 'token'
           AND (name ILIKE $1 OR traits ILIKE $1 OR effect_text ILIKE $1)
         ORDER BY RANDOM() LIMIT 1`,
        [pattern]
      );
    } else {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE rarity = $1
           AND id NOT ILIKE '%-S'
           AND ${PACK_ELIGIBLE_SQL}
           AND (name ILIKE $2 OR traits ILIKE $2 OR effect_text ILIKE $2)
         ORDER BY RANDOM() LIMIT 1`,
        [bucket, pattern]
      );
    }

    if (!cardRes || cardRes.rows.length === 0) {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE (rarity IN ('SR', 'RR', 'CR', 'GR') OR id ILIKE '%-S')
           AND ${PACK_ELIGIBLE_SQL}
           AND (name ILIKE $1 OR traits ILIKE $1 OR effect_text ILIKE $1)
         ORDER BY RANDOM() LIMIT 1`,
        [pattern]
      );
    }

    if (!cardRes || cardRes.rows.length === 0) {
      cardRes = await client.query(
        `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
         FROM game.cards
         WHERE (rarity IN ('SR', 'RR', 'CR', 'GR') OR id ILIKE '%-S')
           AND ${PACK_ELIGIBLE_SQL}
         ORDER BY RANDOM() LIMIT 1`
      );
    }
    return cardRes.rows[0];
  }

  if (bucket === 'SHINING') {
    cardRes = await client.query(
      `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
       FROM game.cards
       WHERE id ILIKE '%-S'
         AND LOWER(COALESCE(card_type, '')) <> 'token'
       ORDER BY RANDOM() LIMIT 1`
    );
  } else {
    cardRes = await client.query(
      `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
       FROM game.cards
       WHERE rarity = $1
         AND id NOT ILIKE '%-S'
         AND ${PACK_ELIGIBLE_SQL}
       ORDER BY RANDOM() LIMIT 1`,
      [bucket]
    );
  }

  if (!cardRes || cardRes.rows.length === 0) {
    cardRes = await client.query(
      `SELECT id, name, card_type, element, rarity, cost, power, effect_text, image_url
       FROM game.cards
       WHERE (rarity IN ('SR', 'RR', 'CR', 'GR') OR id ILIKE '%-S')
         AND ${PACK_ELIGIBLE_SQL}
       ORDER BY RANDOM() LIMIT 1`
    );
  }
  return cardRes.rows[0];
}

router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const weekId = getCurrentWeekId();
  const cacheKey = getShopStatusCacheKey(userId, weekId);
  const cachedStatus = routeCache.get<any>(cacheKey);
  if (cachedStatus) {
    return res.json(cachedStatus);
  }

  const client = await pool.connect();
  try {
    const userRes = await client.query(
      'SELECT reward_points, pity_counter FROM auth.users WHERE id = $1',
      [userId]
    );
    if (userRes.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const rewardPoints = userRes.rows[0].reward_points;
    const pityCounter = userRes.rows[0].pity_counter ?? 0;

    let dealsRes = await client.query(
      `SELECT d.id, d.price, d.slot_index, c.id as card_id, c.name, c.card_type, c.element, c.rarity, c.cost, c.power, c.effect_text, c.image_url 
       FROM game.weekly_shop_deals d
       JOIN game.cards c ON d.card_id = c.id
       WHERE d.week_identifier = $1 ORDER BY d.slot_index ASC`,
      [weekId]
    );

    if (dealsRes.rows.length < 4) {
      await client
        .query(
          `DO $$
           BEGIN
             PERFORM setval(
               'game.weekly_shop_deals_id_seq',
               COALESCE((SELECT MAX(id) FROM game.weekly_shop_deals), 1),
               true
             );
           EXCEPTION WHEN OTHERS THEN
             NULL;
           END $$;`
        )
        .catch(() => {});

      const slotSpecs = [
        { query: `rarity = 'SR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 150 },
        { query: `rarity = 'GR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 250 },
        { query: `rarity = 'CR' AND id NOT ILIKE '%-S' AND ${PACK_ELIGIBLE_SQL}`, price: 400 },
        { query: `(rarity = 'RR' OR id ILIKE '%-S') AND ${PACK_ELIGIBLE_SQL}`, price: 550 },
      ];

      const existingSlots = new Set<number>(
        dealsRes.rows.map((r: any) => Number(r.slot_index))
      );
      const chosenIds = new Set<string>(
        dealsRes.rows.map((r: any) => String(r.card_id))
      );

      for (let i = 0; i < slotSpecs.length; i++) {
        const slotIndex = i + 1;
        if (existingSlots.has(slotIndex)) continue;

        const spec = slotSpecs[i];
        let pickRes = await client.query(
          `SELECT id FROM game.cards WHERE ${spec.query} ORDER BY RANDOM() LIMIT 10`
        );
        if (pickRes.rows.length === 0) {
          pickRes = await client.query(
            `SELECT id FROM game.cards WHERE ${PACK_ELIGIBLE_SQL} ORDER BY RANDOM() LIMIT 10`
          );
        }
        if (pickRes.rows.length === 0) {
          pickRes = await client.query(
            `SELECT id FROM game.cards WHERE LOWER(COALESCE(card_type, '')) <> 'token' ORDER BY RANDOM() LIMIT 10`
          );
        }

        const pickedRow =
          pickRes.rows.find((r: any) => !chosenIds.has(String(r.id))) || pickRes.rows[0];
        const pickedId = pickedRow?.id;
        if (pickedId) {
          chosenIds.add(String(pickedId));
          try {
            await client.query(
              `INSERT INTO game.weekly_shop_deals (card_id, price, week_identifier, slot_index)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (week_identifier, slot_index) DO NOTHING`,
              [pickedId, spec.price, weekId, slotIndex]
            );
          } catch (insertErr) {
            console.error('[WEEKLY DEAL SLOT INSERT FAILED]', slotIndex, insertErr);
          }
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

    const tradeInSummary = await calculateTradeInSummary(client, userId);
    const ownedQuantities = await getUserOwnedQuantities(client, userId);

const payload = {
      reward_points: rewardPoints,
      pityCounter,
      weekId,
      weeklyDeals: dealsRes.rows,
      tiers: PACK_TIERS,
      tradeInValues: TRADE_IN_VALUES,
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

router.post('/buy-pack', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  const tierKey = String(req.body.tier || 'STANDARD').toUpperCase();
  const packConfig = PACK_TIERS[tierKey] || PACK_TIERS.STANDARD;

  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      'SELECT reward_points, pity_counter FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (userRes.rows.length === 0) throw new Error('User not found');

    if (userRes.rows[0].reward_points < packConfig.cost) {
      throw new Error('Not enough Pony Points');
    }

    let pityCounter = Number(userRes.rows[0].pity_counter || 0);

    await client.query(
      'UPDATE auth.users SET reward_points = reward_points - $1 WHERE id = $2',
      [packConfig.cost, userId]
    );

    await recordShopPointTransaction(
      client,
      String(userId),
      -packConfig.cost,
      `Purchased ${packConfig.name}`
    );

    const ownedRows = await client.query(
      'SELECT card_id, quantity FROM auth.user_cards WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    const runningOwned = new Map<string, number>(
      ownedRows.rows.map((r: any) => [String(r.card_id), Number(r.quantity) || 0])
    );

    const totalCards = packConfig.packsCount * packConfig.cardsPerPack;
    const pulledCards: any[] = [];
    let autoDustEarned = 0;

    for (let i = 0; i < totalCards; i++) {
      const isChaseSlot =
        packConfig.cardsPerPack === 1 || (i + 1) % packConfig.cardsPerPack === 0;

      let targetBucket = 'SR';
      if (isChaseSlot) {
        pityCounter += 1;
        if (pityCounter >= 10) {
          const pityRoll = Math.random();
          targetBucket = pityRoll < 0.6 ? 'CR' : pityRoll < 0.85 ? 'SHINING' : 'GR';
          pityCounter = 0;
        } else {
          const roll = Math.random();
          let cumulative = 0;
          for (const [bucket, chance] of Object.entries(packConfig.rates)) {
            cumulative += chance;
            if (roll <= cumulative) {
              targetBucket = bucket;
              break;
            }
          }
          if (['CR', 'SHINING', 'GR'].includes(targetBucket)) {
            pityCounter = 0;
          }
        }
      } else {
        targetBucket = Math.random() < 0.8 ? 'SR' : 'RR';
      }

      if (
        packConfig.guaranteedTopSlot &&
        i === totalCards - 1 &&
        !pulledCards.some(
          (c) => ['CR', 'GR'].includes(c.rarity) || String(c.id).endsWith('-S')
        )
      ) {
        const topRoll = Math.random();
        targetBucket = topRoll < 0.55 ? 'CR' : topRoll < 0.85 ? 'SHINING' : 'GR';
      }

      const pulledCard = await drawSingleChaseCard(
        client,
        targetBucket,
        packConfig.characterFilter,
        packConfig.setFilter
      );
      if (pulledCard) {
        const maxPlayset = getMaxPlaysetForCard(pulledCard.card_type);
        const currentQty = runningOwned.get(pulledCard.id) || 0;

        if (currentQty >= maxPlayset) {
          const dust = getCardDustRate(pulledCard.id, pulledCard.rarity);
          autoDustEarned += dust;
          pulledCards.push({ ...pulledCard, convertedToDust: dust });
        } else {
          const nextQty = Math.min(maxPlayset, currentQty + 1);
          runningOwned.set(pulledCard.id, nextQty);
          pulledCards.push(pulledCard);
          await client.query(
            `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
             VALUES ($1, $2, 1, FALSE)
             ON CONFLICT (user_id, card_id)
             DO UPDATE SET
               quantity = LEAST($3, auth.user_cards.quantity + 1),
               user_alerted = FALSE`,
            [userId, pulledCard.id, maxPlayset]
          );
        }
      }
    }

    const updatedUser = await client.query(
      `UPDATE auth.users
       SET reward_points = reward_points + $1,
           pity_counter = $2
       WHERE id = $3
       RETURNING reward_points, pity_counter`,
      [autoDustEarned, pityCounter, userId]
    );

    if (autoDustEarned > 0) {
      await recordShopPointTransaction(
        client,
        String(userId),
        autoDustEarned,
        `Auto-refund for extra copies from ${packConfig.name}`
      );
    }

    const tradeInSummary = await calculateTradeInSummary(client, userId);
    const ownedQuantities = await getUserOwnedQuantities(client, userId);

    await client.query('COMMIT');
    invalidateShopUserCache(userId);
    invalidateAdminStatsCache();

    res.json({
      success: true,
      tierName: packConfig.name,
      remainingPoints: updatedUser.rows[0].reward_points,
      pityCounter: updatedUser.rows[0].pity_counter,
      autoDustEarned,
      cards: pulledCards,
      tradeInSummary,
      ownedQuantities,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Buy guaranteed weekly deal card — strictly capped at 4x (or 1x for Mane Characters)
router.post('/buy-deal', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  const { dealId } = req.body;

  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const dealRes = await client.query(
      `SELECT d.id AS deal_id, d.price, d.slot_index, c.id AS card_id, c.*
       FROM game.weekly_shop_deals d
       JOIN game.cards c ON d.card_id = c.id
       WHERE d.id = $1`,
      [dealId]
    );
    if (dealRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Deal not found' });
    }
    
    const deal = dealRes.rows[0];
    const targetCardId = String(deal.card_id);

    const maxPlayset = getMaxPlaysetForCard(deal.card_type);
    const existingRes = await client.query(
      'SELECT quantity FROM auth.user_cards WHERE user_id = $1 AND card_id = $2 FOR UPDATE',
      [userId, targetCardId]
    );
    const currentQty = Number(existingRes.rows[0]?.quantity) || 0;
    if (currentQty >= maxPlayset) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `You already own the maximum playset (${currentQty}/${maxPlayset}) of ${deal.name}!`,
      });
    }

    const userRes = await client.query(
      'SELECT reward_points FROM auth.users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }

    if (userRes.rows[0].reward_points < deal.price) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Not enough Pony Points for this deal' });
    }

    await client.query('UPDATE auth.users SET reward_points = reward_points - $1 WHERE id = $2', [
      deal.price,
      userId,
    ]);

    await recordShopPointTransaction(
      client,
      String(userId),
      -Math.abs(Number(deal.price) || 0),
      `Purchased weekly deal: ${deal.name} (${targetCardId})`
    );

    const upsertRes = await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       VALUES ($1, $2, 1, FALSE)
       ON CONFLICT (user_id, card_id)
       DO UPDATE SET
         quantity = LEAST($3, auth.user_cards.quantity + 1),
         user_alerted = FALSE
       RETURNING quantity`,
      [userId, targetCardId, maxPlayset]
    );

    const updatedUser = await client.query('SELECT reward_points FROM auth.users WHERE id = $1', [
      userId,
    ]);
    const tradeInSummary = await calculateTradeInSummary(client, userId);
    const ownedQuantities = await getUserOwnedQuantities(client, userId);

    await client.query('COMMIT');
    invalidateShopUserCache(userId);
    invalidateAdminStatsCache();

    res.json({
      success: true,
      remainingPoints: updatedUser.rows[0].reward_points,
      card: deal,
      newQuantity: Number(upsertRes.rows[0]?.quantity) || currentQty + 1,
      maxPlayset,
      tradeInSummary,
      ownedQuantities,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Trade in any extra copies beyond a 4-card playset
router.post('/trade-in-extras', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT uc.card_id, uc.quantity, c.rarity, c.card_type
       FROM auth.user_cards uc
       JOIN game.cards c ON uc.card_id = c.id
       WHERE uc.user_id = $1
       FOR UPDATE OF uc`,
      [userId]
    );

    let tradedCount = 0;
    let pointsEarned = 0;

    for (const row of rows) {
      const maxPlayset = getMaxPlaysetForCard(row.card_type);
      const qty = Number(row.quantity) || 0;
      if (qty > maxPlayset) {
        const extras = qty - maxPlayset;
        const rate = getCardDustRate(row.card_id, row.rarity);
        tradedCount += extras;
        pointsEarned += extras * rate;

        await client.query(
          `UPDATE auth.user_cards SET quantity = $1 WHERE user_id = $2 AND card_id = $3`,
          [maxPlayset, userId, row.card_id]
        );
      }
    }

    if (tradedCount === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No extra copies beyond a 4-card playset to trade in!' });
    }

    const updatedUser = await client.query(
      `UPDATE auth.users
       SET reward_points = reward_points + $1
       WHERE id = $2
       RETURNING reward_points`,
      [pointsEarned, userId]
    );

    await recordShopPointTransaction(
      client,
      String(userId),
      pointsEarned,
      `Traded in ${tradedCount} duplicate card(s)`
    );

    const ownedQuantities = await getUserOwnedQuantities(client, userId);

    await client.query('COMMIT');
    invalidateShopUserCache(userId);
    invalidateAdminStatsCache();

    res.json({
      success: true,
      tradedCount,
      pointsEarned,
      remainingPoints: updatedUser.rows[0].reward_points,
      tradeInSummary: { extraCardsCount: 0, totalPointsValue: 0 },
      ownedQuantities,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

export default router;