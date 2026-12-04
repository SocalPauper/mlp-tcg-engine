import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';
import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import {
  extractTriggerClause,
  parseEffectClause,
  sanitizeCardText,
} from '../3_engine/effectParser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('render.com')
    ? { rejectUnauthorized: false }
    : undefined,
});

const WIKI_API = 'https://kayoumylittleponycardgame.miraheze.org/w/api.php';
const BUCKET_NAME = process.env.R2_BUCKET_NAME || 'mlp-tcg-assets';
const R2_PUBLIC_BASE = (
  process.env.R2_PUBLIC_URL || 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev'
).replace(/\/+$/, '');

const s3 = new S3Client({
  region: 'auto',
  endpoint:
    process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY || '',
    secretAccessKey: process.env.R2_SECRET_KEY || '',
  },
});

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function formatElapsed(startMs: number): string {
  const sec = Math.floor((Date.now() - startMs) / 1000);
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

async function fetchWithTimeout(
  url: string,
  init: Record<string, any> = {},
  timeoutMs = 10000
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'User-Agent': 'EquestriaClashMasterSync/2.1',
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

const VALID_ELEMENTS = new Set([
  'Magic',
  'Honesty',
  'Kindness',
  'Laughter',
  'Generosity',
  'Loyalty',
]);

const KNOWN_BRACKET_TERMS = [
  'Twilight Sparkle',
  'Fluttershy',
  'Pinkie Pie',
  'Applejack',
  'Rainbow Dash',
  'Rarity',
  'Spike',
  'Princess Celestia',
  'Princess Luna',
  'Princess Cadance',
  'Starlight Glimmer',
  'Trixie',
  'Apple Bloom',
  'Sweetie Belle',
  'Scootaloo',
  'Big McIntosh',
  'Granny Smith',
  'Earth Pony',
  'Unicorn',
  'Pegasus',
  'Alicorn',
  'Pet',
  'Nightmare Night',
  "Hearth's Warming Eve",
];

// Official set checklists used to detect and probe any missing IDs directly
const EXPECTED_SET_IDS: Record<string, string[]> = {
  BP04: [
    ...Array.from({ length: 48 }, (_, i) => `BP04-C${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 18 }, (_, i) => `BP04-U${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 14 }, (_, i) => `BP04-SR${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 12 }, (_, i) => `BP04-GR${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 12 }, (_, i) => `BP04-CR${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 6 }, (_, i) => `BP04-RR${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 6 }, (_, i) => `BP04-ER${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 28 }, (_, i) => `BP04-SPR${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 12 }, (_, i) => `BP04-CR${String(i + 1).padStart(2, '0')}-S`),
    ...Array.from({ length: 6 }, (_, i) => `BP04-GR${String(i + 7).padStart(2, '0')}-S`),
    ...Array.from({ length: 6 }, (_, i) => `BP04-RR${String(i + 1).padStart(2, '0')}-S`),
    ...Array.from({ length: 6 }, (_, i) => `BP04-ER${String(i + 1).padStart(2, '0')}-S`),
    ...[2, 3, 5, 7, 10, 12, 15, 18, 21, 24, 28].map(
      (n) => `BP04-SPR${String(n).padStart(2, '0')}-S`
    ),
  ],
  TK: Array.from({ length: 7 }, (_, i) => `TK-${String(i + 1).padStart(2, '0')}`),
};

function inferRarityFromId(cardId: string, parsedRarity?: string): string {
  const upperId = cardId.toUpperCase();
  if (upperId.startsWith('TK-')) return 'TK';
  if (/-SSR\d+/.test(upperId)) return 'SSR';
  if (/-SPR\d+/.test(upperId)) return 'SPR';
  if (/-RR\d+/.test(upperId)) return 'RR';
  if (/-ER\d+/.test(upperId)) return 'ER';
  if (/-CR\d+/.test(upperId)) return 'CR';
  if (/-GR\d+/.test(upperId)) return 'GR';
  if (/-UR\d+/.test(upperId)) return 'UR';
  if (/-SR\d+/.test(upperId)) return 'SR';
  if (/-U\d+/.test(upperId)) return 'U';
  if (/-C\d+/.test(upperId)) return 'C';

  const cleanParsed = String(parsedRarity || '').trim().toUpperCase();
  return cleanParsed || 'C';
}

function determineCardType(cardId: string, templateName: string): string {
  const upperId = cardId.toUpperCase();
  const tpl = templateName.toLowerCase();

  if (upperId.startsWith('TK-')) return 'Token';
  if (/-(?:RR0[1-6])(-S)?$/.test(upperId)) return 'Mane Character';
  if (upperId.includes('-ER') || tpl.includes('scene')) return 'Scene';
  if (/-(?:C2[5-9]|C[3-4]\d)(-S)?$/.test(upperId) || tpl.includes('story')) return 'Story';
  if (upperId.includes('-SPR') || tpl.includes('event')) return 'Event';
  if (tpl.includes('item')) return 'Item';
  return 'Character';
}

function isStoryCard(cardId: string, cardType: string = '', cardName: string = ''): boolean {
  return (
    String(cardType || '').toLowerCase() === 'story' ||
    cardName.includes(' - ') ||
    cardName.includes(' – ') ||
    /-(?:C2[5-9]|C[3-4]\d)(-S)?$/i.test(cardId)
  );
}

function inferElementFromName(cardName: string): string | null {
  const lower = cardName.toLowerCase();
  if (
    lower.includes('twilight sparkle') ||
    lower.includes('spike') ||
    lower.includes('trixie') ||
    lower.includes('celestia') ||
    lower.includes('luna') ||
    lower.includes('cadance') ||
    lower.includes('shining armor') ||
    lower.includes('discord') ||
    lower.includes('starlight')
  ) {
    return 'Magic';
  }
  if (
    lower.includes('applejack') ||
    lower.includes('apple bloom') ||
    lower.includes('big mcintosh') ||
    lower.includes('granny smith') ||
    lower.includes('mayor mare')
  ) {
    return 'Honesty';
  }
  if (lower.includes('fluttershy') || lower.includes('angel') || lower.includes('zecora')) {
    return 'Kindness';
  }
  if (
    lower.includes('pinkie pie') ||
    lower.includes('gummy') ||
    lower.includes('cheese sandwich')
  ) {
    return 'Laughter';
  }
  if (
    lower.includes('rarity') ||
    lower.includes('sweetie belle') ||
    lower.includes('opalescence') ||
    lower.includes('opal')
  ) {
    return 'Generosity';
  }
  if (
    lower.includes('rainbow dash') ||
    lower.includes('scootaloo') ||
    lower.includes('gilda') ||
    lower.includes('spitfire') ||
    lower.includes('tank')
  ) {
    return 'Loyalty';
  }
  return null;
}

function enforceCardTypeStats(
  cardType: string,
  cost: number,
  power: number
): { cost: number; power: number; defense: number } {
  const isCombatCard = cardType === 'Character' || cardType === 'Friend Character';
  const isZeroCostType =
    cardType === 'Story' ||
    cardType === 'Scene' ||
    cardType === 'Mane Character' ||
    cardType === 'Token';

  const normalizedCost = isZeroCostType ? 0 : Math.max(0, cost);
  const normalizedPower = isCombatCard ? Math.max(0, power) : 0;
  return {
    cost: normalizedCost,
    power: normalizedPower,
    defense: normalizedPower,
  };
}

// ============================================================================
// STAGE 1: DISCOVER & UPSERT ALL ENGLISH CARDS (INCLUDING MISSING BP04 & TK)
// ============================================================================
async function fetchWikiAllPages(): Promise<string[]> {
  const titles: string[] = [];
  let apcontinue: string | null = null;
  let pageBatch = 0;

  do {
    pageBatch++;
    const queryUrl = new URL(WIKI_API);
    queryUrl.searchParams.set('action', 'query');
    queryUrl.searchParams.set('list', 'allpages');
    queryUrl.searchParams.set('aplimit', '500');
    queryUrl.searchParams.set('format', 'json');
    if (apcontinue) queryUrl.searchParams.set('apcontinue', apcontinue);

    try {
      const res = await fetchWithTimeout(queryUrl.toString(), {}, 12000);
      if (!res.ok) break;
      const data: any = await res.json();
      const batch = data.query?.allpages || [];
      for (const page of batch) {
        if (page.title) titles.push(page.title);
      }
      console.log(`  [Wiki allpages batch ${pageBatch}] Fetched ${titles.length} page titles...`);
      apcontinue = data.continue?.apcontinue || null;
    } catch {
      console.warn(`  [Wiki allpages batch ${pageBatch}] Timed out or failed; continuing.`);
      break;
    }
  } while (apcontinue);

  return titles;
}

async function searchWikiTitleForId(rawId: string): Promise<string | null> {
  const clean = rawId.replace(/※/g, '').replace(/-S$/i, '');
  const url = `${WIKI_API}?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&format=json&origin=*`;
  try {
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) return null;
    const data: any = await res.json();
    const hits = data.query?.search || [];
    for (const h of hits) {
      const t: string = h.title || '';
      if (/[\u4e00-\u9fa5]/.test(t)) continue;
      if (t.toUpperCase().includes(clean.toUpperCase())) {
        return t;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchWikiPageWikitext(pageTitle: string): Promise<string> {
  const url = `${WIKI_API}?action=parse&page=${encodeURIComponent(
    pageTitle
  )}&prop=wikitext&format=json&origin=*`;
  try {
    const response = await fetchWithTimeout(url, {}, 8000);
    if (!response.ok) return '';
    const data: any = await response.json();
    return data.parse?.wikitext?.['*'] || '';
  } catch {
    return '';
  }
}

async function upsertCardFromWikiTitle(
  client: pg.PoolClient,
  title: string,
  forcedCardId?: string
): Promise<boolean> {
  const titleMatch = title.match(/^([※]?[A-Z0-9]+-[※]?[A-Z0-9]+)/i);
  const isShining =
    title.includes('※') || Boolean(forcedCardId && forcedCardId.toUpperCase().endsWith('-S'));

  const baseRawId = forcedCardId
    ? forcedCardId.replace(/※/g, '').replace(/-S$/i, '').toUpperCase()
    : titleMatch
    ? titleMatch[1].replace(/※/g, '').toUpperCase()
    : '';

  if (!baseRawId) return false;

  const cardId = isShining ? `${baseRawId}-S` : baseRawId;
  const setCode = baseRawId.split('-')[0];

  const wikitext = await fetchWikiPageWikitext(title);
  if (/[\u4e00-\u9fa5]/.test(title) || /[\u4e00-\u9fa5]/.test(wikitext)) {
    return false;
  }

  let cardName = title.replace(/^([※]?[A-Z0-9]+-[※]?[A-Z0-9]+)/i, '').trim();
  const templateMatch = wikitext.match(/\{\{([a-zA-Z0-9_-]+)\s*\|([\s\S]*?)\}\}/);
  const templateName = templateMatch ? templateMatch[1].toLowerCase() : '';
  const rawParams: string[] = [];
  const namedParams: Record<string, string> = {};

  if (templateMatch && templateMatch[2]) {
    for (const part of templateMatch[2].split('|')) {
      const trimmed = part.trim();
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        namedParams[trimmed.substring(0, eqIdx).trim().toLowerCase()] = trimmed
          .substring(eqIdx + 1)
          .trim();
      } else {
        rawParams.push(trimmed);
      }
    }
  }

  if (
    namedParams['image-lang'] === 'Chinese' ||
    namedParams['variant-cn-suffix'] ||
    wikitext.includes('_cn')
  ) {
    return false;
  }

  const cleanParam = (val: string) => {
    if (!val) return '';
    const cleaned = val.replace(/<!--[\s\S]*?-->/g, '').trim();
    const nestedMatch = cleaned.match(/\{\{([^\|}]+)(?:\|([^}]+))?\}\}/);
    if (nestedMatch) {
      const macro = nestedMatch[1].trim();
      const arg = nestedMatch[2] ? nestedMatch[2].trim() : '';
      if (VALID_ELEMENTS.has(macro)) return macro;
      if (VALID_ELEMENTS.has(arg)) return arg;
      return arg || macro;
    }
    return cleaned
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/\[\[(?:[^\]]*\|)?([^\]]+)\]\]/g, '$1')
      .trim();
  };

  if (!cardName && (namedParams['name'] || rawParams[3])) {
    cardName = cleanParam(namedParams['name'] || rawParams[3]);
  }
  if (!cardName) cardName = `Card ${cardId}`;
  if (isShining && !cardName.toLowerCase().includes('shining')) {
    cardName = `Shining ${cardName}`;
  }

  const rarity = inferRarityFromId(cardId, namedParams['rarity'] || rawParams[1]);
  const cardType =
    namedParams['type'] || namedParams['card_type'] || determineCardType(cardId, templateName);
  let traits = cleanParam(namedParams['trait'] || namedParams['traits'] || rawParams[4] || '');
  if (!traits && cardType.includes('Character')) traits = 'Pony';

  let element: string | null =
    cleanParam(namedParams['element'] || namedParams['color'] || '') || null;
  let rawCost = parseInt(namedParams['cost'] || namedParams['c'] || '0', 10) || 0;
  let rawPower =
    parseInt(namedParams['power'] || namedParams['pwr'] || namedParams['p'] || '0', 10) || 0;
  let ability = cleanParam(namedParams['effect'] || namedParams['ability'] || '');
  const flavor = cleanParam(namedParams['flavor'] || '');

  const numericTokens: number[] = [];
  const textTokens: string[] = [];
  for (let i = 0; i < rawParams.length; i++) {
    const val = cleanParam(rawParams[i]);
    if (!val) continue;
    if (!element && VALID_ELEMENTS.has(val)) {
      element = val;
    } else if (/^\d+$/.test(val)) {
      if (i >= 4) numericTokens.push(parseInt(val, 10));
    } else if (i > 4 && isNaN(Number(val))) {
      textTokens.push(val);
    }
  }

  if (rawCost === 0 && numericTokens.length > 0) rawCost = numericTokens[0];
  if (rawPower === 0 && numericTokens.length > 1) rawPower = numericTokens[1];
  if (!ability && textTokens.length > 0) ability = textTokens.join('\n');
  if (!element) {
    element = inferElementFromName(cardName) || (cardType === 'Scene' ? 'Everyday' : null);
  }

  const { cost, power, defense } = enforceCardTypeStats(cardType, rawCost, rawPower);
  const publicR2Url = `${R2_PUBLIC_BASE}/cards/${cardId}.webp`;

  await client.query(
    `
    INSERT INTO game.cards (
      id, card_number, name, card_type, set_code, cost, power, defense,
      traits, effect_text, flavor_text, element, rarity, image_url
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (id) DO UPDATE SET
      name = CASE WHEN EXCLUDED.name LIKE 'Card %' THEN game.cards.name ELSE EXCLUDED.name END,
      card_type = EXCLUDED.card_type,
      set_code = EXCLUDED.set_code,
      cost = EXCLUDED.cost,
      power = EXCLUDED.power,
      defense = EXCLUDED.defense,
      traits = COALESCE(NULLIF(EXCLUDED.traits, ''), game.cards.traits),
      effect_text = COALESCE(NULLIF(EXCLUDED.effect_text, ''), game.cards.effect_text),
      flavor_text = COALESCE(EXCLUDED.flavor_text, game.cards.flavor_text),
      element = COALESCE(EXCLUDED.element, game.cards.element),
      rarity = EXCLUDED.rarity,
      image_url = COALESCE(game.cards.image_url, EXCLUDED.image_url);
    `,
    [
      cardId,
      cardId,
      cardName,
      cardType,
      setCode,
      cost,
      power,
      defense,
      traits,
      ability,
      flavor || null,
      element,
      rarity,
      publicR2Url,
    ]
  );

  return true;
}

async function runStage1DatabaseSync(client: pg.PoolClient) {
  const stageStart = Date.now();
  console.log('\n====================================================');
  console.log('[STAGE 1] MASTER CATALOG SYNC & RARITY REPAIR');
  console.log('====================================================');

  const configPath = path.resolve(process.cwd(), '4_data/allowed_sets.json');
  let activeSets = new Set<string>([
    'BP01',
    'BP02',
    'BP03',
    'BP04',
    'SD01',
    'SD01A',
    'SD01B',
    'SD01C',
    'SD01D',
    'SD01E',
    'SD01F',
    'TK',
  ]);

  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (Array.isArray(cfg.activeSets) && cfg.activeSets.length > 0) {
        activeSets = new Set(cfg.activeSets.map((s: string) => s.toUpperCase()));
      }
    } catch {
      console.warn('[WARN] Could not parse allowed_sets.json, using default active sets.');
    }
  }

  const { rowCount: repairedRarities } = await client.query(`
    UPDATE game.cards
    SET rarity = CASE
      WHEN id ~* '-SSR[0-9]+' THEN 'SSR'
      WHEN id ~* '-SPR[0-9]+' THEN 'SPR'
      WHEN id ~* '-RR[0-9]+'  THEN 'RR'
      WHEN id ~* '-ER[0-9]+'  THEN 'ER'
      WHEN id ~* '-CR[0-9]+'  THEN 'CR'
      WHEN id ~* '-GR[0-9]+'  THEN 'GR'
      WHEN id ~* '-UR[0-9]+'  THEN 'UR'
      WHEN id ~* '-SR[0-9]+'  THEN 'SR'
      WHEN id ~* '-U[0-9]+'   THEN 'U'
      WHEN id ~* '^TK-'       THEN 'TK'
      ELSE rarity
    END
    WHERE rarity = 'C' AND id !~* '-C[0-9]+';
  `);
  console.log(`[STAGE 1] Corrected rarity codes on ${repairedRarities ?? 0} existing cards.`);

  await client.query(`
    UPDATE game.cards
    SET power = 0,
        defense = 0,
        cost = CASE
          WHEN card_type IN ('Story', 'Scene', 'Mane Character', 'Token') THEN 0
          ELSE cost
        END
    WHERE card_type NOT IN ('Character', 'Friend Character')
      AND (power <> 0 OR defense <> 0);
  `);

  const allTitles = await fetchWikiAllPages();
  const cardPages = allTitles.filter((t) => {
    if (!/^[※]?[A-Z0-9]+-[※]?[A-Z0-9]+/i.test(t)) return false;
    const m = t.match(/^([※]?[A-Z0-9]+)-[※]?[A-Z0-9]+/i);
    const setCode = m ? m[1].replace(/※/g, '').toUpperCase() : '';
    return activeSets.has(setCode);
  });

  console.log(`[STAGE 1] Syncing ${cardPages.length} active-set wiki card pages...`);

  let upserted = 0;
  for (let i = 0; i < cardPages.length; i++) {
    const title = cardPages[i];
    if (await upsertCardFromWikiTitle(client, title)) {
      upserted++;
    }
    if ((i + 1) % 50 === 0 || i + 1 === cardPages.length) {
      console.log(
        `  [Stage 1 Wiki Progress] ${i + 1}/${cardPages.length} (${upserted} synced) • ${formatElapsed(
          stageStart
        )}`
      );
    }
    await delay(20);
  }

  const { rows: existingRows } = await client.query<{ id: string }>(
    'SELECT UPPER(id) AS id FROM game.cards'
  );
  const existingSet = new Set(existingRows.map((r) => r.id));

  const missingCandidates: { setCode: string; expectedId: string }[] = [];
  for (const [setCode, idList] of Object.entries(EXPECTED_SET_IDS)) {
    if (!activeSets.has(setCode)) continue;
    for (const expectedId of idList) {
      if (!existingSet.has(expectedId.toUpperCase())) {
        missingCandidates.push({ setCode, expectedId });
      }
    }
  }

  console.log(
    `[STAGE 1] Probing ${missingCandidates.length} missing expected BP04/TK card IDs...`
  );

  let backfilledMissing = 0;
  for (let i = 0; i < missingCandidates.length; i++) {
    const { setCode, expectedId } = missingCandidates[i];
    const foundTitle = await searchWikiTitleForId(expectedId);
    if (foundTitle && (await upsertCardFromWikiTitle(client, foundTitle, expectedId))) {
      backfilledMissing++;
      console.log(`  [${i + 1}/${missingCandidates.length}] [BACKFILLED] ${expectedId} <- "${foundTitle}"`);
    } else {
      const baseId = expectedId.replace(/-S$/i, '');
      const isShining = expectedId.endsWith('-S');
      const cardType = determineCardType(expectedId, '');
      const rarity = inferRarityFromId(expectedId);
      const stubName = isShining ? `Shining Card ${baseId}` : `Card ${baseId}`;
      const stats = enforceCardTypeStats(cardType, 0, 0);

      await client.query(
        `
        INSERT INTO game.cards (
          id, card_number, name, card_type, set_code, cost, power, defense,
          traits, effect_text, element, rarity, image_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '', '', $9, $10, $11)
        ON CONFLICT (id) DO NOTHING;
        `,
        [
          expectedId,
          expectedId,
          stubName,
          cardType,
          setCode,
          stats.cost,
          stats.power,
          stats.defense,
          cardType === 'Scene' ? 'Everyday' : null,
          rarity,
          `${R2_PUBLIC_BASE}/cards/${expectedId}.webp`,
        ]
      );
      backfilledMissing++;
      if ((i + 1) % 15 === 0 || i + 1 === missingCandidates.length) {
        console.log(
          `  [Stage 1 Backfill Progress] ${i + 1}/${missingCandidates.length} checked • ${formatElapsed(
            stageStart
          )}`
        );
      }
    }
    await delay(50);
  }

  console.log(
    `[STAGE 1 COMPLETE in ${formatElapsed(
      stageStart
    )}] Upserted ${upserted} wiki pages + backfilled ${backfilledMissing} missing BP04/TK entries.`
  );
}

// ============================================================================
// STAGE 2: R2 ART AUDIT, UNIFORM SHARP RESIZE & UPLOAD
// ============================================================================
async function testUrl(url: string): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetchWithTimeout(url, { method: 'HEAD' }, 6000);
    if (res.ok) return true;
    const getRes = await fetchWithTimeout(url, { method: 'GET' }, 8000);
    return getRes.ok;
  } catch {
    return false;
  }
}

async function wipeR2CardsFolder(): Promise<number> {
  let deletedTotal = 0;
  let continuationToken: string | undefined;
  do {
    const listRes = await s3.send(
      new ListObjectsV2Command({
        Bucket: BUCKET_NAME,
        Prefix: 'cards/',
        ContinuationToken: continuationToken,
      })
    );
    const objects = (listRes.Contents || []).filter((o) => o.Key).map((o) => ({ Key: o.Key! }));
    if (objects.length > 0) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: BUCKET_NAME,
          Delete: { Objects: objects, Quiet: true },
        })
      );
      deletedTotal += objects.length;
    }
    continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
  } while (continuationToken);
  return deletedTotal;
}

async function checkExistingR2Dimensions(
  fileName: string,
  expectedWidth: number,
  expectedHeight: number
): Promise<'OK' | 'MISSING' | 'MISMATCH'> {
  try {
    const res = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET_NAME, Key: `cards/${fileName}` })
    );
    if (!res.Body) return 'MISSING';
    const buffer = Buffer.from(await res.Body.transformToByteArray());
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) return 'MISMATCH';
    return meta.width === expectedWidth && meta.height === expectedHeight ? 'OK' : 'MISMATCH';
  } catch {
    return 'MISSING';
  }
}

async function processAndUploadImage(
  url: string,
  fileName: string,
  cardId: string,
  cardType: string,
  cardName: string
): Promise<string | null> {
  try {
    const imgRes = await fetchWithTimeout(url, {}, 10000);
    if (!imgRes.ok) return null;

    const buffer = Buffer.from(await imgRes.arrayBuffer());
    const image = sharp(buffer);
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) return null;

    const story = isStoryCard(cardId, cardType, cardName);
    const aspectRatio = metadata.width / metadata.height;
    if (aspectRatio > 1.75) return null;
    if (metadata.width > metadata.height && !story) return null;
    if (metadata.height > metadata.width && story) return null;

    const targetWidth = story ? 840 : 600;
    const targetHeight = story ? 600 : 840;

    const webpBuffer = await image
      .resize(targetWidth, targetHeight, { fit: 'fill' })
      .webp({ quality: 90 })
      .toBuffer();

    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: `cards/${fileName}`,
        Body: webpBuffer,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000',
      })
    );

    return `${R2_PUBLIC_BASE}/cards/${fileName}?v=${Date.now()}`;
  } catch {
    return null;
  }
}

function getMlpMerchDetailUrls(cardId: string): string[] {
  const normalized = cardId.toLowerCase().replace(/※/g, 'x').replace(/-s$/i, '');
  const rawSuffix = cardId.replace(/[^a-zA-Z0-9-]/g, '').split('-').pop() || '';
  const cleanNum = normalized.replace(/[^a-z0-9]/g, '');

  let prefix = '';
  let numberPart = rawSuffix;
  const urls: string[] = [];

  if (normalized.startsWith('bp01-')) {
    prefix = 'bpfw';
    numberPart = cleanNum.substring(4);
  } else if (normalized.startsWith('bp02-')) {
    prefix = 'bpd';
    numberPart = cleanNum.substring(4);
  } else if (normalized.startsWith('bp03-')) {
    prefix = 'bpnn';
    numberPart = cleanNum.substring(4);
  } else if (normalized.startsWith('bp04-')) {
    prefix = 'bphwe';
    numberPart = cleanNum.substring(4);
  } else if (normalized.startsWith('sd01a-')) {
    prefix = 'fbts';
    numberPart = cleanNum.substring(5);
    urls.push(`https://data.mlpmerch.com/kayou-cards/details/kctcgfbt${numberPart}/`);
  } else if (normalized.startsWith('sd01b-')) {
    prefix = 'fbf';
    numberPart = cleanNum.substring(5);
  } else if (normalized.startsWith('sd01c-')) {
    prefix = 'fbppc';
    numberPart = cleanNum.substring(5);
    urls.push(`https://data.mlpmerch.com/kayou-cards/details/kctcgfbpp${numberPart}/`);
  } else if (normalized.startsWith('sd01d-')) {
    prefix = 'fba';
    numberPart = cleanNum.substring(5);
  } else if (normalized.startsWith('sd01e-')) {
    prefix = 'fbrd';
    numberPart = cleanNum.substring(5);
  } else if (normalized.startsWith('sd01f-')) {
    prefix = 'fbr';
    numberPart = cleanNum.substring(5);
  } else if (normalized.startsWith('sd01-')) {
    for (const pfx of ['fbts', 'fbf', 'fbppc', 'fba', 'fbrd', 'fbr', 'fbbp']) {
      urls.push(`https://data.mlpmerch.com/kayou-cards/details/kctcg${pfx}${rawSuffix}/`);
    }
  }

  if (prefix && !normalized.startsWith('sd01-')) {
    urls.unshift(`https://data.mlpmerch.com/kayou-cards/details/kctcg${prefix}${numberPart}/`);
  }
  return urls;
}

async function scrapeMlpMerchFronts(cardId: string): Promise<string[]> {
  const urls = getMlpMerchDetailUrls(cardId);
  const candidates: string[] = [];
  const cardSuffix = cardId.toLowerCase().replace(/-s$/i, '').split('-').pop() || '';

  for (const detailUrl of urls) {
    try {
      const res = await fetchWithTimeout(detailUrl, {}, 6000);
      if (!res.ok) continue;
      const html = await res.text();
      const $ = cheerio.load(html);
      $('img').each((_, el) => {
        let src = $(el).attr('src') || $(el).attr('data-src') || '';
        if (src.includes('blogger.googleusercontent.com')) {
          const parts = src.split('/');
          if (parts.length > 2) {
            parts[parts.length - 2] = 's1600';
            src = parts.join('/');
          }
          const lowerImg = src.toLowerCase();
          if (
            (lowerImg.includes('kayou') || lowerImg.includes('mlp')) &&
            (lowerImg.includes(`-${cardSuffix}`) || lowerImg.includes(`${cardSuffix}.`)) &&
            !candidates.includes(src)
          ) {
            candidates.push(src);
          }
        }
      });
    } catch {
      continue;
    }
  }
  return candidates;
}

async function scrapeWikiArtViaAPI(cardId: string): Promise<string | null> {
  const cleanId = cardId.replace(/-S$/i, '');
  const searchUrl = `${WIKI_API}?action=query&list=search&srnamespace=6&srsearch="${encodeURIComponent(
    cleanId
  )}"&format=json`;
  try {
    const searchRes = await fetchWithTimeout(searchUrl, {}, 8000);
    if (!searchRes.ok) return null;
    const searchData: any = await searchRes.json();
    const hits = searchData.query?.search || [];
    if (!hits.length) return null;

    let fileTitle = hits[0].title;
    for (const item of hits) {
      if (item.title.toLowerCase().includes(cardId.toLowerCase())) {
        fileTitle = item.title;
        break;
      }
    }

    const imgInfoUrl = `${WIKI_API}?action=query&titles=${encodeURIComponent(
      fileTitle
    )}&prop=imageinfo&iiprop=url&format=json`;
    const infoRes = await fetchWithTimeout(imgInfoUrl, {}, 8000);
    if (!infoRes.ok) return null;
    const infoData: any = await infoRes.json();
    const pages = infoData.query?.pages || {};
    const pageId = Object.keys(pages)[0];
    if (!pageId || pageId === '-1' || !pages[pageId].imageinfo) return null;

    const finalUrl = pages[pageId].imageinfo[0].url;
    return (await testUrl(finalUrl)) ? finalUrl : null;
  } catch {
    return null;
  }
}

async function runStage2R2ArtSync(client: pg.PoolClient, wipeR2: boolean) {
  const stageStart = Date.now();
  console.log('\n====================================================');
  console.log('[STAGE 2] R2 ASSET AUDIT, UNIFORM RESIZE & UPLOAD');
  console.log('====================================================');

  if (wipeR2) {
    const deleted = await wipeR2CardsFolder();
    console.log(`[WIPE] Removed ${deleted} existing R2 card images.`);
    await client.query('UPDATE game.cards SET image_url = NULL;');
  }

  const { rows: cards } = await client.query<{
    id: string;
    name: string;
    card_type: string;
    image_url: string | null;
  }>('SELECT id, name, card_type, image_url FROM game.cards ORDER BY id ASC');

  console.log(`[STAGE 2] Auditing ${cards.length} cards against R2 bucket "${BUCKET_NAME}"...`);

  let okCount = 0;
  let uploadedCount = 0;
  let missingCount = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const fileName = `${card.id}.webp`;
    const story = isStoryCard(card.id, card.card_type, card.name);
    const expectedWidth = story ? 840 : 600;
    const expectedHeight = story ? 600 : 840;

    if (!wipeR2) {
      const status = await checkExistingR2Dimensions(fileName, expectedWidth, expectedHeight);
      if (status === 'OK') {
        okCount++;
        if ((i + 1) % 50 === 0 || i + 1 === cards.length) {
          console.log(
            `  [Stage 2 R2 Progress] ${i + 1}/${cards.length} (${okCount} OK, ${uploadedCount} uploaded, ${missingCount} missing) • ${formatElapsed(
              stageStart
            )}`
          );
        }
        continue;
      }
    }

    let finalUrl: string | null = null;
    const mlpFronts = await scrapeMlpMerchFronts(card.id);
    for (const candidate of mlpFronts) {
      finalUrl = await processAndUploadImage(
        candidate,
        fileName,
        card.id,
        card.card_type,
        card.name
      );
      if (finalUrl) break;
    }

    if (!finalUrl) {
      const wikiUrl = await scrapeWikiArtViaAPI(card.id);
      if (wikiUrl) {
        finalUrl = await processAndUploadImage(
          wikiUrl,
          fileName,
          card.id,
          card.card_type,
          card.name
        );
      }
    }

    if (finalUrl) {
      await client.query('UPDATE game.cards SET image_url = $1 WHERE id = $2', [
        finalUrl,
        card.id,
      ]);
      uploadedCount++;
      console.log(
        `  [${i + 1}/${cards.length}] [R2 UPLOADED] ${card.id} (${expectedWidth}x${expectedHeight}) • ${formatElapsed(
          stageStart
        )}`
      );
    } else {
      missingCount++;
      console.log(
        `  [${i + 1}/${cards.length}] [ART MISSING] ${card.id} (${card.name}) • ${formatElapsed(
          stageStart
        )}`
      );
    }

    await delay(150);
  }

  console.log(
    `[STAGE 2 COMPLETE in ${formatElapsed(
      stageStart
    )}] Already Valid: ${okCount} | Newly Uploaded: ${uploadedCount} | Missing Art: ${missingCount}`
  );
}

// ============================================================================
// STAGE 3: OCR EXTRACTION, CONTEXTUAL GRAMMAR REPAIR & PARALLEL SYNC
// ============================================================================
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function closestBracketTerm(rawInner: string): string {
  const cleaned = rawInner.replace(/[^A-Za-z' ]/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) return rawInner;

  let bestTerm = cleaned;
  let bestDist = Infinity;
  for (const term of KNOWN_BRACKET_TERMS) {
    const dist = levenshtein(cleaned.toLowerCase(), term.toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      bestTerm = term;
    }
  }
  return bestDist <= Math.ceil(bestTerm.length * 0.42) ? bestTerm : cleaned;
}

function repairAbilityText(rawText: string, cardType: string): string {
  if (!rawText || !rawText.trim()) return '';

  let s = rawText
    .replace(/\r?\n+/g, ' ')
    .replace(/[|\\/]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const normalizedType = String(cardType || '').toLowerCase();

  if (normalizedType === 'story') {
    s = s.replace(
      /^.*?\b(?:When|vinci|Wh)\s+[a-z]{4,12}\s+to\s+[a-z]{2,6}\s+[a-z]{3,7}[,;:]?\s*/i,
      'When promoted to this stage, '
    );
    const periodMatch = s.match(/^(When promoted to this stage,[^.]+\.)/i);
    if (periodMatch) {
      s = periodMatch[1];
    } else if (/win\s+the\s+game/i.test(s)) {
      s = 'When promoted to this stage, you win the game.';
    }
  } else {
    s = s
      .replace(/\bPre[\s-]*plan\b/gi, 'Pre-Plan:')
      .replace(/\bAppear\b(?!\s*:)/gi, 'Appear:')
      .replace(/\bFarewell\b(?!\s*:)/gi, 'Farewell:')
      .replace(/\bInspo\s*Boost\b(?!\s*:)/gi, 'Inspo Boost:')
      .replace(/\bInspiration\s*Boost\b(?!\s*:)/gi, 'Inspiration Boost:')
      .replace(/:\s*:/g, ':');
  }

  s = s
    .replace(/[\[\(「｢]\s*([A-Za-z:.' -]{3,26}?)\s*[\]\)」｣]/g, (_, inner) => {
      return `「${closestBracketTerm(inner)}」`;
    })
    .replace(/\bAdventure:\s*Area\b/gi, 'Adventure Area')
    .replace(/\bScene:\s*Area\b/gi, 'Scene Area')
    .replace(/\bRetirement:\s*Area\b/gi, 'Retirement Area')
    .replace(/\bStory:\s*Area\b/gi, 'Story Area')
    .replace(/\bCost\s+of\s+Force\s+of\s+Harmon[a-z]*/gi, 'Cost of Force of Harmony')
    .replace(/[—–]\s*(\d+)\s*i?Inspiration/gi, '-$1 Inspiration')
    .replace(/\+\s*(\d+)\s*Inspiration/gi, '+$1 Inspiration')
    .replace(/\b(?:SD\d+|BP\d+|TK\d+)[A-Z0-9-]*\b.*$/i, '')
    .replace(/©\s*\d{4}\s*Hasbro\.?/gi, '')
    .replace(/\s+,/g, ',')
    .replace(/\s+\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (
    normalizedType.includes('character') &&
    /^(?:Choose|Draw|Reveal|Discard|Put|Switch|Move|Retire|All|Each)\b/.test(s)
  ) {
    s = `Appear: ${s}`;
  }

  return s;
}

async function runStage3EffectsAndParallels(client: pg.PoolClient, forceOcr: boolean) {
  const stageStart = Date.now();
  console.log('\n====================================================');
  console.log('[STAGE 3] EFFECT TEXT OCR, REPAIR & PARALLEL SYNC');
  console.log('====================================================');

  if (forceOcr) {
    const { rows: cards } = await client.query<{
      id: string;
      name: string;
      card_type: string;
      image_url: string | null;
    }>(
      `SELECT id, name, card_type, image_url FROM game.cards
       WHERE image_url IS NOT NULL AND id NOT LIKE '%-S'
       ORDER BY id ASC`
    );

    console.log(`[STAGE 3] Running OCR across ${cards.length} base cards...`);
    const worker = await createWorker('eng');
    try {
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        try {
          const res = await fetchWithTimeout(card.image_url!, {}, 10000);
          if (res.ok) {
            const imgBuffer = Buffer.from(await res.arrayBuffer());
            const meta = await sharp(imgBuffer).metadata();
            const width = meta.width || 600;
            const height = meta.height || 840;
            const story = isStoryCard(card.id, card.card_type, card.name);

            const cropRegion = story
              ? {
                  left: Math.floor(width * 0.08),
                  top: Math.floor(height * 0.67),
                  width: Math.floor(width * 0.84),
                  height: Math.floor(height * 0.23),
                }
              : {
                  left: Math.floor(width * 0.09),
                  top: Math.floor(height * 0.725),
                  width: Math.floor(width * 0.82),
                  height: Math.floor(height * 0.18),
                };

            const processedBox = await sharp(imgBuffer)
              .extract(cropRegion)
              .resize({ width: cropRegion.width * 2 })
              .grayscale()
              .linear(1.3, -25)
              .sharpen()
              .toBuffer();

            const {
              data: { text },
            } = await worker.recognize(processedBox);
            const repaired = repairAbilityText(text, card.card_type);
            if (repaired) {
              await client.query('UPDATE game.cards SET effect_text = $1 WHERE id = $2', [
                repaired,
                card.id,
              ]);
            }
          }
        } catch {
          // continue on individual card OCR failure
        }

        if ((i + 1) % 40 === 0 || i + 1 === cards.length) {
          console.log(
            `  [Stage 3 OCR Progress] ${i + 1}/${cards.length} • ${formatElapsed(stageStart)}`
          );
        }
      }
    } finally {
      await worker.terminate();
    }
  }

  const { rows: abilityRows } = await client.query<{
    id: string;
    name: string;
    card_type: string;
    effect_text: string;
  }>(`
    SELECT id, name, card_type, effect_text
    FROM game.cards
    WHERE effect_text IS NOT NULL AND TRIM(effect_text) <> ''
  `);

  let repairedCount = 0;
  for (const row of abilityRows) {
    const cleaned = repairAbilityText(row.effect_text, row.card_type);
    if (cleaned !== row.effect_text) {
      await client.query('UPDATE game.cards SET effect_text = $1 WHERE id = $2', [
        cleaned,
        row.id,
      ]);
      repairedCount++;
    }
  }

  const { rowCount: syncedParallels } = await client.query(`
    UPDATE game.cards AS s
    SET effect_text = base.effect_text,
        name = CASE WHEN s.name LIKE 'Shining Card %' THEN 'Shining ' || base.name ELSE s.name END,
        element = COALESCE(s.element, base.element),
        cost = CASE WHEN s.card_type IN ('Story', 'Scene', 'Mane Character', 'Token') THEN 0 ELSE GREATEST(s.cost, base.cost) END,
        power = CASE WHEN s.card_type NOT IN ('Character', 'Friend Character') THEN 0 ELSE GREATEST(s.power, base.power) END,
        defense = CASE WHEN s.card_type NOT IN ('Character', 'Friend Character') THEN 0 ELSE GREATEST(s.defense, base.defense) END
    FROM game.cards AS base
    WHERE s.id LIKE '%-S'
      AND base.id = REGEXP_REPLACE(s.id, '-S$', '');
  `);

  const { rows: auditRows } = await client.query<{
    id: string;
    name: string;
    card_type: string;
    effect_text: string;
    image_url: string;
  }>(`
    SELECT id, name, card_type, effect_text, image_url
    FROM game.cards
    WHERE effect_text IS NOT NULL AND TRIM(effect_text) <> ''
    ORDER BY id ASC
  `);

  const flagged = auditRows.filter((row) => {
    const text = sanitizeCardText(row.effect_text);
    const openB = (text.match(/「/g) || []).length;
    const closeB = (text.match(/」/g) || []).length;
    if (openB !== closeB || /[|\\~_<>@#*]/.test(text)) return true;

    const appear = extractTriggerClause(text, 'Appear');
    const farewell = extractTriggerClause(text, 'Farewell');
    if (appear && !parseEffectClause(appear)) return true;
    if (farewell && !parseEffectClause(farewell)) return true;
    return false;
  });

  const outPath = path.resolve(__dirname, 'flagged_cards_review.json');
  fs.writeFileSync(outPath, JSON.stringify(flagged, null, 2), 'utf-8');

  console.log(
    `[STAGE 3 COMPLETE in ${formatElapsed(
      stageStart
    )}] Repaired ${repairedCount} texts | Synced ${
      syncedParallels ?? 0
    } "-S" parallels | Flagged for review: ${flagged.length}`
  );
}

// ============================================================================
// STAGE 4: STARTER & BASE POOL COLLECTION BACKFILL
// ============================================================================
async function runStage4CollectionBackfill(client: pg.PoolClient, grantFullUsername?: string) {
  const stageStart = Date.now();
  console.log('\n====================================================');
  console.log('[STAGE 4] USER COLLECTION BACKFILL');
  console.log('====================================================');

  const res = await client.query(`
    INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
    SELECT
      u.id,
      c.id,
      CASE WHEN LOWER(c.card_type) LIKE '%mane%' THEN 1 ELSE 4 END,
      TRUE
    FROM auth.users u
    CROSS JOIN game.cards c
    WHERE (
      c.rarity IN ('C', 'U', 'R', 'SPR')
      OR c.id LIKE 'SD01%'
      OR c.element = 'Everyday'
    )
    AND c.id NOT LIKE '%-S'
    ON CONFLICT (user_id, card_id)
    DO UPDATE SET quantity = GREATEST(
      auth.user_cards.quantity,
      CASE WHEN LOWER(EXCLUDED.card_id) ~ '-rr0[1-6]$' THEN 1 ELSE 4 END
    );
  `);
  console.log(`[STAGE 4] Backfilled base/starter pool (${res.rowCount ?? 0} rows affected).`);

  if (grantFullUsername) {
    const fullRes = await client.query(
      `
      INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
      SELECT u.id, c.id, 4, TRUE
      FROM auth.users u
      CROSS JOIN game.cards c
      WHERE LOWER(u.username) = LOWER($1)
      ON CONFLICT (user_id, card_id)
      DO UPDATE SET quantity = GREATEST(auth.user_cards.quantity, 4);
      `,
      [grantFullUsername]
    );
    console.log(
      `[STAGE 4] Granted 100% master catalog (4x) to "${grantFullUsername}" (${
        fullRes.rowCount ?? 0
      } rows) in ${formatElapsed(stageStart)}.`
    );
  }
}

// ============================================================================
// CLI ENTRYPOINT
// ============================================================================
async function runMasterSync() {
  const totalStart = Date.now();
  const args = process.argv.slice(2);
  const skipDb = args.includes('--skip-db');
  const skipArt = args.includes('--skip-art');
  const skipText = args.includes('--skip-text');
  const skipCollection = args.includes('--skip-collection');
  const wipeR2 = args.includes('--wipe-r2');
  const forceOcr = args.includes('--force-ocr');

  const grantArg = args.find((a) => a.startsWith('--grant-full-to='));
  const grantFullUsername = grantArg ? grantArg.split('=')[1]?.trim() : undefined;

  const client = await pool.connect();
  try {
    if (!skipDb) await runStage1DatabaseSync(client);
    if (!skipArt) await runStage2R2ArtSync(client, wipeR2);
    if (!skipText) await runStage3EffectsAndParallels(client, forceOcr);
    if (!skipCollection) await runStage4CollectionBackfill(client, grantFullUsername);

    const { rows: summary } = await client.query<{
      set_code: string;
      total: number;
      missing_art: number;
    }>(`
      SELECT
        COALESCE(set_code, 'UNKNOWN') AS set_code,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE image_url IS NULL OR TRIM(image_url) = '')::int AS missing_art
      FROM game.cards
      GROUP BY 1
      ORDER BY 1;
    `);

    console.log('\n====================================================');
    console.log(`[MASTER SYNC SUMMARY BY SET] (Total time: ${formatElapsed(totalStart)})`);
    for (const row of summary) {
      console.log(`  • ${row.set_code.padEnd(8)} : ${row.total} cards (missing art: ${row.missing_art})`);
    }
    console.log('====================================================\n');
  } finally {
    client.release();
    await pool.end();
  }
}

runMasterSync().catch((err) => {
  console.error('[MASTER SYNC FATAL]', err);
  process.exit(1);
});