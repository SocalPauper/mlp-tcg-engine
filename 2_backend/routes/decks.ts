import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../../4_data/db.js';
import {
  authenticateToken,
  AuthenticatedRequest,
  verifyJwtToken,
} from '../middleware/authMiddleware.js';
import { routeCache } from '../utils/ttlCache.js';

const router = Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const startermaps: any[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'StartingDecks.json'), 'utf-8')
);

const CARD_LOOKUP_CACHE_KEY = 'cards:lookup_map';
const CARD_LOOKUP_TTL_MS = 30_000;
const DECK_LIST_CACHE_PREFIX = 'decks:list:';
const DECK_LIST_TTL_MS = 15_000;

function invalidateAllDeckCaches() {
  routeCache.invalidatePrefix(DECK_LIST_CACHE_PREFIX);
}

function getOptionalUserId(req: any): string | null {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const decoded = verifyJwtToken(token);
  return decoded?.id ? String(decoded.id) : null;
}

function toCardMap(raw: unknown): Map<string, any> {
  const map = new Map<string, any>();
  if (raw instanceof Map) {
    for (const [k, v] of raw.entries()) {
      map.set(String(k).toLowerCase(), v);
    }
    return map;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (Array.isArray(item) && item.length >= 2) {
        map.set(String(item[0]).toLowerCase(), item[1]);
      } else if (item && typeof item === 'object') {
        const record = item as Record<string, any>;
        if (record.id !== undefined) {
          map.set(String(record.id).toLowerCase(), record);
        }
      }
    }
    return map;
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, any>)) {
      map.set(String(k).toLowerCase(), v);
    }
  }
  return map;
}

async function getCardLookupMap() {
  const cached = routeCache.get<unknown>(CARD_LOOKUP_CACHE_KEY);
  if (cached) {
    const hydrated = toCardMap(cached);
    if (hydrated.size > 0) {
      return hydrated;
    }
  }

  const res = await pool.query(
    `SELECT id, name, card_type, element, rarity, image_url, traits FROM game.cards;`
  );
  const map = new Map<string, any>();
  for (const row of res.rows) {
    map.set(String(row.id).toLowerCase(), row);
  }
  routeCache.set(CARD_LOOKUP_CACHE_KEY, map, CARD_LOOKUP_TTL_MS);
  return map;
}

function isEverydayCardRecord(card: any): boolean {
  if (!card) return false;
  const el = String(card.element || '').trim().toLowerCase();
  const traits = String(card.traits || '').trim().toLowerCase();
  return (
    el === 'everyday' ||
    traits.includes('everyday') ||
    /everyday/i.test(String(card.name || '')) ||
    /-EV/i.test(String(card.id || ''))
  );
}

// Rules v1.3.0 (102.1.0 - 102.1.2): Max 4 copies per base ID (ignoring ※ and -S stamps), unlimited for "Everyday"
function validateRulesV130Deck(
  cardMap: Map<string, any>,
  storyIds: string[],
  sceneIds: string[],
  mainIds: string[]
): string | null {
  if (storyIds.length > 4) return 'Story Deck cannot exceed 4 cards (Rules v1.3.0 Rule 102.1.3).';
  if (sceneIds.length > 15) return 'Scene Deck cannot exceed 15 cards (Rules v1.3.0 Rule 102.0.0).';
  if (mainIds.length > 50) return 'Main Deck cannot exceed 50 cards (Rules v1.3.0 Rule 102.0.0).';

  const counts = new Map<string, number>();
  for (const rawId of [...storyIds, ...sceneIds, ...mainIds]) {
    const card = cardMap.get(String(rawId).toLowerCase());
    if (!card) continue;
    if (isEverydayCardRecord(card)) continue;

    const canonicalId = String(card.id)
      .replace(/^※/, '')
      .replace(/-S$/i, '')
      .toUpperCase();
    const nextCount = (counts.get(canonicalId) || 0) + 1;
    if (nextCount > 4) {
      return `Deck exceeds the 4-copy limit for ${card.name} (${canonicalId}) under Rules v1.3.0 Rule 102.1.0.`;
    }
    counts.set(canonicalId, nextCount);
  }
  return null;
}

function computeDeckDraftStatus(params: {
  cardMap: Map<string, any>;
  maneId: string | null;
  storyIds: string[];
  sceneIds: string[];
  mainIds: string[];
  clientDraftFlag?: boolean;
}): boolean {
  if (params.clientDraftFlag === true) return true;
  if (!params.maneId) return true;
  if (params.storyIds.length !== 4) return true;
  if (params.sceneIds.length !== 15) return true;
  if (params.mainIds.length !== 50) return true;

  const maneCard = params.cardMap.get(String(params.maneId).toLowerCase());
  const maneEl = String(maneCard?.element || '').trim().toLowerCase();
  if (maneEl) {
    for (const rawId of params.mainIds) {
      const c = params.cardMap.get(String(rawId).toLowerCase());
      if (!c || isEverydayCardRecord(c)) continue;
      const cEl = String(c.element || '').trim().toLowerCase();
      if (cEl && cEl !== 'none' && cEl !== maneEl) {
        return true;
      }
    }
  }
  return false;
}

function findRealManeCard(cardMap: any, maneId: string | null, ponyHint?: string) {
  const safeMap: Map<string, any> =
    cardMap instanceof Map
      ? cardMap
      : new Map(
          cardMap && typeof cardMap === 'object' ? Object.entries(cardMap) : []
        );

  if (maneId) {
    const direct = safeMap.get(String(maneId).toLowerCase());
    if (direct && direct.image_url) return direct;
  }
  if (ponyHint) {
    const hint = ponyHint.toLowerCase();
    for (const card of safeMap.values()) {
      const t = String(card.card_type || '').toLowerCase();
      const n = String(card.name || '').toLowerCase();
      if (
        (t === 'mane character' || t === 'maincharacter') &&
        n.includes(hint) &&
        !n.includes(' - ') &&
        !n.includes(' – ') &&
        !String(card.id).includes('-S')
      ) {
        return card;
      }
    }
  }
  return null;
}

async function buildStarterDecks(cardMap: Map<string, any>) {
  return startermaps.map((starter: any) => {
    const ponyName = String(starter.name || '').split('-')[0].trim();
    const realMane = findRealManeCard(cardMap, starter.mane_character, ponyName);

    return {
      ...starter,
      is_starter: true,
      is_public: false,
      is_draft: false,
      mane_character: realMane ? realMane.id : starter.mane_character,
      mane_image_url: realMane?.image_url || starter.mane_image_url,
      deck_banner_url: realMane?.image_url || starter.mane_image_url,
      banner_crop_position: '50% 25%',
      banner_zoom: 100,
    };
  });
}

function normalizeDeckRow(row: any, cardMap: Map<string, any>) {
  let parsedCards: any = {};
  if (row.cards) {
    if (typeof row.cards === 'string') {
      try {
        parsedCards = JSON.parse(row.cards);
      } catch {
        parsedCards = {};
      }
    } else {
      parsedCards = row.cards;
    }
  }

  let parsedMane = row.mane_character;
  if (typeof parsedMane === 'string' && parsedMane.startsWith('{')) {
    try {
      const obj = JSON.parse(parsedMane);
      parsedMane = obj?.id || obj?.card_id || null;
    } catch {
      // Keep raw string ID
    }
  } else if (parsedMane && typeof parsedMane === 'object') {
    parsedMane = parsedMane.id || parsedMane.card_id || null;
  }

  const storyDeck = row.story_deck || parsedCards.story_deck || parsedCards.stories || [];
  const sceneDeck = row.scene_deck || parsedCards.scene_deck || parsedCards.scenes || [];
  const mainDeck = row.main_deck || parsedCards.main_deck || parsedCards.main || [];

  const isDraft = Boolean(
    parsedCards.is_draft ||
      computeDeckDraftStatus({
        cardMap,
        maneId: parsedMane,
        storyIds: Array.isArray(storyDeck) ? storyDeck : [],
        sceneIds: Array.isArray(sceneDeck) ? sceneDeck : [],
        mainIds: Array.isArray(mainDeck) ? mainDeck : [],
      })
  );

  const realMane = findRealManeCard(cardMap, parsedMane);
  const resolvedBanner =
    parsedCards.deck_banner_url || row.deck_banner_url || realMane?.image_url || null;

  return {
    ...row,
    author_id: row.author_id ? String(row.author_id) : null,
    is_starter: Boolean(row.is_starter),
    is_public: isDraft ? false : Boolean(row.is_public),
    is_draft: isDraft,
    element: row.element || realMane?.element || 'Unaligned',
    mane_character: parsedMane || null,
    mane_image_url: resolvedBanner,
    deck_banner_url: resolvedBanner,
    banner_crop_position: parsedCards.banner_crop_position || row.banner_crop_position || '50% 25%',
    banner_zoom: Number(parsedCards.banner_zoom || 100),
    story_deck: storyDeck,
    scene_deck: sceneDeck,
    main_deck: mainDeck,
  };
}

function toSlimDeckItem(deck: any) {
  const storyDeck = Array.isArray(deck.story_deck) ? deck.story_deck : [];
  const sceneDeck = Array.isArray(deck.scene_deck) ? deck.scene_deck : [];
  const mainDeck = Array.isArray(deck.main_deck) ? deck.main_deck : [];

  const { cards: _cards, story_deck: _s, scene_deck: _sc, main_deck: _m, ...summary } = deck;

  return {
    ...summary,
    story_count: storyDeck.length,
    scene_count: sceneDeck.length,
    main_count: mainDeck.length,
    card_count: storyDeck.length + sceneDeck.length + mainDeck.length,
  };
}

// GET /api/decks — returns starter decks + requester's own decks (public & private) + other users' public decks
router.get('/decks', async (req, res) => {
  try {
    const includeFull = req.query.full === '1' || req.query.full === 'true';
    const scope = String(req.query.scope || 'ALL').toUpperCase();
    const requesterId = getOptionalUserId(req);

    const cacheKey = `${DECK_LIST_CACHE_PREFIX}${requesterId || 'guest'}:${scope}:${
      includeFull ? 'full' : 'slim'
    }`;
    const cachedList = routeCache.get<any[]>(cacheKey);
    if (cachedList) {
      return res.json(cachedList);
    }

    const cardMap = await getCardLookupMap();
    const starters = scope === 'COMMUNITY' ? [] : await buildStarterDecks(cardMap);

    let dbQuery = `SELECT * FROM auth.decks WHERE is_public = TRUE ORDER BY created_at DESC;`;
    let params: any[] = [];

    if (scope === 'MINE') {
      if (!requesterId) {
        return res.json(starters.map((s) => (includeFull ? s : toSlimDeckItem(s))));
      }
      dbQuery = `SELECT * FROM auth.decks WHERE author_id::text = $1 ORDER BY created_at DESC;`;
      params = [requesterId];
    } else if (scope === 'COMMUNITY') {
      dbQuery = `SELECT * FROM auth.decks WHERE is_public = TRUE ORDER BY created_at DESC;`;
    } else if (requesterId) {
      dbQuery = `
        SELECT * FROM auth.decks
        WHERE is_public = TRUE OR author_id::text = $1
        ORDER BY created_at DESC;
      `;
      params = [requesterId];
    }

    const result = await pool.query(dbQuery, params);
    const userDecks = result.rows
      .map((r: any) => normalizeDeckRow(r, cardMap))
      .filter((d: any) => (scope === 'COMMUNITY' ? d.is_public && !d.is_draft : true));

    const fullList = [...starters, ...userDecks];
    const output = includeFull ? fullList : fullList.map(toSlimDeckItem);

    routeCache.set(cacheKey, output, DECK_LIST_TTL_MS);
    return res.json(output);
  } catch (err) {
    console.error('Error fetching decks:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch decks.' });
  }
});

router.get('/decks/:id', async (req, res) => {
  const { id } = req.params;
  const requesterId = getOptionalUserId(req);

  try {
    const cardMap = await getCardLookupMap();

    if (id.startsWith('starter-')) {
      const starters = await buildStarterDecks(cardMap);
      const foundStarter = starters.find((s: any) => s.id === id);
      if (!foundStarter) {
        return res.status(404).json({ success: false, message: 'Starter deck not found.' });
      }
      return res.json(foundStarter);
    }

    const result = await pool.query('SELECT * FROM auth.decks WHERE id = $1;', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Deck not found.' });
    }

    const deck = normalizeDeckRow(result.rows[0], cardMap);
    const isOwner = Boolean(requesterId && deck.author_id && deck.author_id === requesterId);

    if (!deck.is_public && !isOwner) {
      return res.status(403).json({ success: false, message: 'This deck is private.' });
    }

    return res.json(deck);
  } catch (err) {
    console.error('Error fetching deck by ID:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch deck.' });
  }
});

router.post('/decks', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const authorId = req.user?.id ? String(req.user.id) : null;
  if (!authorId) {
    return res.status(401).json({ success: false, message: 'Sign in to save decks.' });
  }

  const {
    name,
    is_public,
    isPublic,
    is_draft,
    isDraft,
    mane_character,
    mane,
    deck_banner_url,
    banner_crop_position,
    banner_zoom,
    story_deck,
    stories,
    scene_deck,
    scenes,
    main_deck,
    main,
  } = req.body;

  const resolvedMane =
    typeof mane_character === 'string'
      ? mane_character
      : mane_character?.id || mane?.id || (typeof mane === 'string' ? mane : null);

  const resolvedStories = Array.isArray(story_deck || stories) ? story_deck || stories : [];
  const resolvedScenes = Array.isArray(scene_deck || scenes) ? scene_deck || scenes : [];
  const resolvedMain = Array.isArray(main_deck || main) ? main_deck || main : [];

  const deckId = `deck-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  try {
    const userRes = await pool.query(
      'SELECT COALESCE(NULLIF(display_name, \'\'), username, \'Player\') AS author_name FROM auth.users WHERE id = $1 LIMIT 1',
      [authorId]
    );
    const authorName =
      userRes.rows[0]?.author_name || req.user?.displayName || req.user?.username || 'Player';

    const cardMap = await getCardLookupMap();
    const validationErr = validateRulesV130Deck(
      cardMap,
      resolvedStories,
      resolvedScenes,
      resolvedMain
    );
    if (validationErr) {
      return res.status(400).json({ success: false, message: validationErr });
    }

    const finalDraft = computeDeckDraftStatus({
      cardMap,
      maneId: resolvedMane,
      storyIds: resolvedStories,
      sceneIds: resolvedScenes,
      mainIds: resolvedMain,
      clientDraftFlag: Boolean(is_draft ?? isDraft),
    });

    const resolvedPublic = finalDraft ? false : Boolean(is_public ?? isPublic ?? false);

    const query = `
      INSERT INTO auth.decks (id, name, author, author_id, is_public, mane_character, cards)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
      RETURNING *;
    `;
    const result = await pool.query(query, [
      deckId,
      name || 'My Sparkle Deck',
      authorName,
      authorId,
      resolvedPublic,
      resolvedMane ? JSON.stringify({ id: resolvedMane }) : null,
      JSON.stringify({
        is_draft: finalDraft,
        story_deck: resolvedStories,
        scene_deck: resolvedScenes,
        main_deck: resolvedMain,
        deck_banner_url: deck_banner_url || null,
        banner_crop_position: banner_crop_position || '50% 25%',
        banner_zoom: Number(banner_zoom || 100),
      }),
    ]);

    invalidateAllDeckCaches();
    return res.json(normalizeDeckRow(result.rows[0], cardMap));
  } catch (err) {
    console.error('Error saving deck:', err);
    return res.status(500).json({ success: false, message: 'Failed to save deck.' });
  }
});

router.put('/decks/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const authorId = req.user?.id ? String(req.user.id) : null;

  if (!authorId) {
    return res.status(401).json({ success: false, message: 'Unauthorized.' });
  }

  if (id.startsWith('starter-')) {
    return res.status(403).json({
      success: false,
      message: 'Starter decks cannot be edited directly. Copy the deck to customize it.',
    });
  }

  const {
    name,
    is_public,
    isPublic,
    is_draft,
    isDraft,
    mane_character,
    mane,
    deck_banner_url,
    banner_crop_position,
    banner_zoom,
    story_deck,
    stories,
    scene_deck,
    scenes,
    main_deck,
    main,
  } = req.body;

  const resolvedMane =
    typeof mane_character === 'string'
      ? mane_character
      : mane_character?.id || mane?.id || (typeof mane === 'string' ? mane : null);

  const resolvedStories = Array.isArray(story_deck || stories) ? story_deck || stories : [];
  const resolvedScenes = Array.isArray(scene_deck || scenes) ? scene_deck || scenes : [];
  const resolvedMain = Array.isArray(main_deck || main) ? main_deck || main : [];

  try {
    const ownerCheck = await pool.query(
      'SELECT author_id FROM auth.decks WHERE id = $1 LIMIT 1;',
      [id]
    );
    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Deck not found.' });
    }
    if (String(ownerCheck.rows[0].author_id || '') !== authorId) {
      return res.status(403).json({
        success: false,
        message: 'You can only edit your own decks. Copy this deck to customize it.',
      });
    }

    const cardMap = await getCardLookupMap();
    const validationErr = validateRulesV130Deck(
      cardMap,
      resolvedStories,
      resolvedScenes,
      resolvedMain
    );
    if (validationErr) {
      return res.status(400).json({ success: false, message: validationErr });
    }

    const finalDraft = computeDeckDraftStatus({
      cardMap,
      maneId: resolvedMane,
      storyIds: resolvedStories,
      sceneIds: resolvedScenes,
      mainIds: resolvedMain,
      clientDraftFlag: Boolean(is_draft ?? isDraft),
    });

    const resolvedPublic = finalDraft ? false : Boolean(is_public ?? isPublic ?? false);

    const query = `
      UPDATE auth.decks
      SET name = $1,
          is_public = $2,
          mane_character = $3::jsonb,
          cards = $4::jsonb
      WHERE id = $5 AND author_id::text = $6
      RETURNING *;
    `;
    const result = await pool.query(query, [
      name || 'My Sparkle Deck',
      resolvedPublic,
      resolvedMane ? JSON.stringify({ id: resolvedMane }) : null,
      JSON.stringify({
        is_draft: finalDraft,
        story_deck: resolvedStories,
        scene_deck: resolvedScenes,
        main_deck: resolvedMain,
        deck_banner_url: deck_banner_url || null,
        banner_crop_position: banner_crop_position || '50% 25%',
        banner_zoom: Number(banner_zoom || 100),
      }),
      id,
      authorId,
    ]);

    invalidateAllDeckCaches();
    return res.json(normalizeDeckRow(result.rows[0], cardMap));
  } catch (err) {
    console.error('Error updating deck:', err);
    return res.status(500).json({ success: false, message: 'Failed to update deck.' });
  }
});

router.delete('/decks/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const authorId = req.user?.id ? String(req.user.id) : null;

  if (!authorId) {
    return res.status(401).json({ success: false, message: 'Unauthorized.' });
  }

  if (id.startsWith('starter-')) {
    return res.status(403).json({
      success: false,
      message: 'Starter decks cannot be deleted.',
    });
  }

  try {
    const result = await pool.query(
      'DELETE FROM auth.decks WHERE id = $1 AND author_id::text = $2 RETURNING id;',
      [id, authorId]
    );
    if (result.rows.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Deck not found or you do not have permission to delete it.',
      });
    }
    invalidateAllDeckCaches();
    return res.json({ success: true });
  } catch (err) {
    console.error('Error deleting deck:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete deck.' });
  }
});

export default router;