import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';
import {
  extractTriggerClause,
  parseEffectClause,
  sanitizeCardText,
} from '../3_engine/effectParser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const APPLY_MODE = process.argv.includes('--apply');
const REFRESH_CACHE = process.argv.includes('--refresh');
const CACHE_PATH = path.resolve(__dirname, 'wiki_cache.json');
const AUDIT_PATH = path.resolve(__dirname, 'unparsed_audit.json');
const FLAGGED_PATH = path.resolve(__dirname, 'flagged_cards_review.json');

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('render.com')
    ? { rejectUnauthorized: false }
    : undefined,
});

const WIKI_API = 'https://kayoumylittleponycardgame.miraheze.org/w/api.php';

const VALID_ELEMENTS = new Set([
  'Magic',
  'Honesty',
  'Kindness',
  'Laughter',
  'Generosity',
  'Loyalty',
]);

// Subtypes that belong in `traits` when defined in the card's infobox (not merely referenced in effect_text)
const ENFORCED_INFOBOX_SUBTYPES = ['Pet'];

// Matches all booster and starter deck infobox templates
const CARD_INFOBOX_RE =
  /^(?:Character|ManeCharacter|Mane Character|Event|Item|Scene|Story|Token)(?:V2|C|U|R|SR|SPR|CR|GR|RR|UR|ER|L|PR|SC|SP)?\b/i;

// Wiki semantic categorization tags that are not rules text
const SEMANTIC_TAGS_RE =
  /\{\{(?:No Ability|Translation Needed|Inspire|Uninspire|Draw|Discard|Synergy|Mechanic|Card Filter|Party|Group Adventure|Scene Denial|Scene Recovery|Scene Ramp|Unflip Scene|Movement|Removal|Ramp|Filter|Cost Reduction|Retire|Unretire|Direct Play|Create Plan|Plan Intervention|Look at Plan|Untap|Tap Scene|Move|Bounce|Give Gift|Inspo Boost|Unwrap Present|Deliver Present|Advantage)(?:\|[^{}]*)?\}\}/gi;

const EXACT_CARD_OVERRIDES: Record<string, string> = {
  'BP01-SPR28':
    'Only adorn 「Pinkie Pie」. Adorned Character gains "Adventure: Tap: Choose 1 「Pinkie Pie」 with Cost of Force of Harmony 4 or less in your Retirement Area, add it to Hand."',
  'BP02-RR03': '',
};

const CANARY_IDS = new Set([
  'BP01-C01',
  'BP01-C10',
  'BP01-C26',
  'BP01-C28',
  'BP02-ER01',
  'BP02-SR02',
  'BP04-C11',
  'BP04-ER01',
  'BP04-SPR01',
  'SD01C-U04',
  'SD01E-C06',
  'SD01E-U01',
  'SD01E-SPR04',
]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isStoryCardRecord(cardId: string, cardType: string, cardName: string): boolean {
  return (
    String(cardType || '').toLowerCase() === 'story' ||
    cardName.includes(' - ') ||
    cardName.includes(' – ') ||
    /-(?:C2[5-9]|C[3-4]\d)(-S)?$/i.test(cardId)
  );
}

interface WikiCacheData {
  fetchedAt: string;
  idToTitle: Record<string, string>;
  titleToWikitext: Record<string, string>;
}

async function fetchAllCardPagesToCache(): Promise<WikiCacheData> {
  if (!REFRESH_CACHE && fs.existsSync(CACHE_PATH)) {
    const cached = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf-8')) as WikiCacheData;
    console.log(
      `Loaded local wiki cache (${Object.keys(cached.idToTitle).length} card IDs, fetched ${cached.fetchedAt}). Use --refresh to re-download.\n`
    );
    return cached;
  }

  console.log('Fetching full Miraheze page index...');
  const idToTitle: Record<string, string> = {};
  let apcontinue: string | undefined;

  do {
    const params = new URLSearchParams({
      action: 'query',
      list: 'allpages',
      aplimit: '500',
      format: 'json',
    });
    if (apcontinue) params.set('apcontinue', apcontinue);

    const res = await fetch(`${WIKI_API}?${params.toString()}`, {
      headers: { 'User-Agent': 'EquestriaClashCatalogSync/10.2' },
    });
    if (!res.ok) throw new Error(`Miraheze allpages failed (${res.status})`);

    const data: any = await res.json();
    const pages: Array<{ title: string }> = data?.query?.allpages || [];

    for (const p of pages) {
      if (p.title.includes('/')) continue;
      const idMatch = p.title.match(/\b((?:BP0[1-5]|SD01[A-F]?|TK|GR)-[A-Z0-9-]+)\b/i);
      if (idMatch) {
        const key = idMatch[1].toUpperCase();
        const isShiningPage = p.title.includes('※');
        if (!idToTitle[key] || !isShiningPage) {
          idToTitle[key] = p.title;
        }
      }
    }

    apcontinue = data?.continue?.apcontinue;
  } while (apcontinue);

  const uniqueTitles = Array.from(new Set(Object.values(idToTitle)));
  console.log(
    `Mapped ${Object.keys(idToTitle).length} card IDs (${uniqueTitles.length} unique pages). Batch-downloading wikitext...`
  );

  const titleToWikitext: Record<string, string> = {};
  const BATCH_SIZE = 50;

  for (let i = 0; i < uniqueTitles.length; i += BATCH_SIZE) {
    const batch = uniqueTitles.slice(i, i + BATCH_SIZE);
    const params = new URLSearchParams({
      action: 'query',
      prop: 'revisions',
      rvprop: 'content',
      rvslots: 'main',
      redirects: '1',
      format: 'json',
      titles: batch.join('|'),
    });

    const res = await fetch(`${WIKI_API}?${params.toString()}`, {
      headers: { 'User-Agent': 'EquestriaClashCatalogSync/10.2' },
    });
    if (!res.ok) throw new Error(`Miraheze batch fetch failed (${res.status})`);

    const data: any = await res.json();
    const normalizedMap = new Map<string, string>();
    for (const n of data?.query?.normalized || []) {
      normalizedMap.set(n.from, n.to);
    }
    const redirectMap = new Map<string, string>();
    for (const r of data?.query?.redirects || []) {
      redirectMap.set(r.from, r.to);
    }

    const contentByResolvedTitle = new Map<string, string>();
    for (const page of Object.values(data?.query?.pages || {}) as any[]) {
      const content =
        page?.revisions?.[0]?.slots?.main?.['*'] ?? page?.revisions?.[0]?.['*'] ?? '';
      if (page?.title && content) {
        contentByResolvedTitle.set(page.title, content);
      }
    }

    for (const origTitle of batch) {
      let current = normalizedMap.get(origTitle) || origTitle;
      let hops = 0;
      while (redirectMap.has(current) && hops < 5) {
        current = redirectMap.get(current)!;
        hops++;
      }
      const content = contentByResolvedTitle.get(current);
      if (content) {
        titleToWikitext[origTitle] = content;
      }
    }

    await sleep(100);
  }

  const cacheData: WikiCacheData = {
    fetchedAt: new Date().toISOString(),
    idToTitle,
    titleToWikitext,
  };
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cacheData, null, 2), 'utf-8');
  console.log(`Saved ${Object.keys(titleToWikitext).length} pages to ${CACHE_PATH}.\n`);
  return cacheData;
}

function lookupWikitext(cache: WikiCacheData, rawId: string): string | null {
  const upper = rawId.toUpperCase().replace(/-S$/, '');
  let title = cache.idToTitle[upper];

  if (!title) {
    const sdMatch = upper.match(/^SD01([A-F])-(.+)$/);
    if (sdMatch) {
      title = cache.idToTitle[`SD01-${sdMatch[2]}`];
    }
  }

  return title ? cache.titleToWikitext[title] || null : null;
}

interface ParsedInfobox {
  templateName: string;
  named: Record<string, string>;
  positional: string[];
  explicitNoAbility: boolean;
}

function parseCardInfobox(wikitext: string): ParsedInfobox {
  const result: ParsedInfobox = {
    templateName: '',
    named: {},
    positional: [],
    explicitNoAbility: /\{\{\s*No Ability\s*\}\}/i.test(wikitext),
  };

  const cleanWiki = wikitext.replace(/<!--[\s\S]*?-->/g, '');
  let searchPos = 0;
  let startIdx = -1;

  while (searchPos < cleanWiki.length) {
    const idx = cleanWiki.indexOf('{{', searchPos);
    if (idx === -1) break;
    const ahead = cleanWiki.slice(idx + 2, idx + 45).trim();
    if (CARD_INFOBOX_RE.test(ahead)) {
      startIdx = idx;
      break;
    }
    searchPos = idx + 2;
  }

  if (startIdx === -1) return result;

  let idx = startIdx + 2;
  let curlyDepth = 1;
  let squareDepth = 0;
  let currentSegment = '';
  const segments: string[] = [];

  while (idx < cleanWiki.length && curlyDepth > 0) {
    const two = cleanWiki.slice(idx, idx + 2);
    if (two === '{{') {
      curlyDepth++;
      currentSegment += two;
      idx += 2;
      continue;
    }
    if (two === '}}') {
      curlyDepth--;
      if (curlyDepth === 0) {
        segments.push(currentSegment);
        break;
      }
      currentSegment += two;
      idx += 2;
      continue;
    }
    if (two === '[[') {
      squareDepth++;
      currentSegment += two;
      idx += 2;
      continue;
    }
    if (two === ']]') {
      if (squareDepth > 0) squareDepth--;
      currentSegment += two;
      idx += 2;
      continue;
    }

    const ch = cleanWiki[idx];
    if (ch === '|' && curlyDepth === 1 && squareDepth === 0) {
      segments.push(currentSegment);
      currentSegment = '';
      idx++;
      continue;
    }

    currentSegment += ch;
    idx++;
  }

  if (segments.length === 0) return result;
  result.templateName = segments[0].trim();

  for (const seg of segments.slice(1)) {
    const trimmedSeg = seg.trim();
    let eqIdx = -1;
    let cDepth = 0;
    let sDepth = 0;

    for (let i = 0; i < trimmedSeg.length; i++) {
      const pair = trimmedSeg.slice(i, i + 2);
      if (pair === '{{') {
        cDepth++;
        i++;
      } else if (pair === '}}') {
        cDepth = Math.max(0, cDepth - 1);
        i++;
      } else if (pair === '[[') {
        sDepth++;
        i++;
      } else if (pair === ']]') {
        sDepth = Math.max(0, sDepth - 1);
        i++;
      } else if (trimmedSeg[i] === '=' && cDepth === 0 && sDepth === 0) {
        eqIdx = i;
        break;
      }
    }

    if (eqIdx > 0) {
      const key = trimmedSeg.slice(0, eqIdx).trim().toLowerCase();
      const val = trimmedSeg.slice(eqIdx + 1).trim();
      if (key) result.named[key] = val;
    } else {
      result.positional.push(trimmedSeg);
    }
  }

  return result;
}

function cleanWikiMarkup(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/<!--[\s\S]*?-->/g, '');

  text = text.replace(/\[\[Category:[^\]]+\]\]/gi, '');
  text = text.replace(SEMANTIC_TAGS_RE, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/?(?:b|i|strong|em|span|div|p|small|u|font)[^>]*>/gi, '');

  text = text.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '「$2」');
  text = text.replace(/\[\[([^\]]+)\]\]/g, '「$1」');

  let prev = '';
  let safety = 0;
  while (text !== prev && safety < 12) {
    prev = text;
    safety++;
    text = text.replace(/\{\{([^{}]+)\}\}/g, (_full, inner: string) => {
      const parts = inner
        .split('|')
        .map((p) => p.trim())
        .filter((p) => p.length > 0 && !p.includes('='));

      if (parts.length === 0) return '';
      const tplName = parts[0];

      if (VALID_ELEMENTS.has(tplName)) return tplName;
      if (parts[1] && VALID_ELEMENTS.has(parts[1])) return parts[1];

      if (
        /^(?:Plan|Scene|Hand|Deck|Retirement Area|Story Area|Adventure Area|Rival|Inspiration|Cost of Force of Harmony|Gift|Item|Event|Character)$/i.test(
          tplName
        ) &&
        parts.length === 1
      ) {
        return tplName;
      }

      if (
        /^(?:tokenref|keyword|card|token|link|trait|name|subject|charref)$/i.test(tplName) &&
        parts[1]
      ) {
        return `「${parts[1]}」`;
      }
      if (/^(?:or less|less)$/i.test(tplName) && parts[1]) {
        return `${parts[1]} or less`;
      }
      if (/^(?:or more|more)$/i.test(tplName) && parts[1]) {
        return `${parts[1]} or more`;
      }
      if (/^Adventure$/i.test(tplName) && parts[1]) {
        return `Adventure: ${parts[1]}:`;
      }
      if (/^(?:icon|ability|tag|badge)$/i.test(tplName) && parts[1]) {
        return `[${parts[1]}]`;
      }
      if (parts.length === 1) {
        return `[${tplName}]`;
      }
      return `[${tplName}] ${parts.slice(1).join(' ')}`;
    });
  }

  text = text
    .replace(/'''?/g, '')
    .replace(/\{\{|\}\}/g, '')
    .replace(/\[Cost of Force of Harmony\]/gi, 'Cost of Force of Harmony')
    .replace(/\[Pre[\s-]*plan\]\s*:?/gi, 'Pre-Plan: ')
    .replace(/\[Appear\]\s*:?/gi, 'Appear: ')
    .replace(/\[Farewell\]\s*:?/gi, 'Farewell: ')
    .replace(/\[Adventure\s+Tap\]\s*:?/gi, 'Adventure: Tap: ')
    .replace(/\[Adventure\]\s*:?/gi, 'Adventure: ')
    .replace(/\[Tap\]\s*:?/gi, 'Tap: ');

  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function getBaseTemplateType(templateName: string): string {
  const lower = templateName.trim().toLowerCase();
  if (/^mane\s*character/.test(lower)) return 'mane';
  if (/^character/.test(lower)) return 'character';
  if (/^item/.test(lower)) return 'item';
  if (/^event/.test(lower)) return 'event';
  if (/^scene/.test(lower)) return 'scene';
  if (/^story/.test(lower)) return 'story';
  if (/^token/.test(lower)) return 'token';
  return lower;
}

function hasInfoboxSubtype(parsed: ParsedInfobox, subtype: string): boolean {
  const escaped = subtype.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const subtypeRe = new RegExp(`\\b${escaped}\\b`, 'i');

  for (const key of ['trait', 'traits', 'subtype']) {
    if (parsed.named[key] && subtypeRe.test(cleanWikiMarkup(parsed.named[key]))) {
      return true;
    }
  }

  const p = (idx: number) => cleanWikiMarkup(parsed.positional[idx] || '');
  const isCompactId = /^[A-Z0-9]+-[A-Z0-9-]+$/i.test(p(0));

  for (let k = 2; k <= 7; k++) {
    if (/^\d+$/.test(p(k)) && /^\d+$/.test(p(k + 1))) {
      const traitStart = isCompactId ? 2 : 4;
      for (let t = traitStart; t < k; t++) {
        if (subtypeRe.test(p(t))) return true;
      }
      break;
    }
  }

  return false;
}

function mergeSubtypeTrait(existingTraits: string, subtype: string): string {
  const parts = existingTraits
    .split(/\s*[•,|]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const escaped = subtype.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactRe = new RegExp(`^${escaped}$`, 'i');
  if (!parts.some((part) => exactRe.test(part))) {
    parts.push(subtype);
  }
  return parts.join(' • ');
}

function extractCardFields(
  wikitext: string,
  cardId: string,
  cardType: string,
  cardName: string
) {
  const parsed = parseCardInfobox(wikitext);
  const { templateName, named, positional, explicitNoAbility } = parsed;
  const p = (idx: number) => cleanWikiMarkup(positional[idx] || '');

  const isCompactId = /^[A-Z0-9]+-[A-Z0-9-]+$/i.test(p(0));
  const baseTpl = getBaseTemplateType(templateName);

  let name = cleanWikiMarkup(named['name'] || (isCompactId ? p(1) : p(3)));
  let traits = cleanWikiMarkup(named['trait'] || named['traits'] || '');
  let effect = cleanWikiMarkup(
    named['effect'] || named['effect_en'] || named['ability'] || named['text'] || ''
  );
  let cost: number | null = null;
  let power: number | null = null;
  let detectedCardType: string | null = null;
  let explicitVanilla = explicitNoAbility;

  if (baseTpl === 'character') {
    detectedCardType = 'Character';
    // Dynamically anchor on the (Cost, Power) numeric pair
    let statIdx = -1;
    for (let k = 2; k <= 7; k++) {
      if (/^\d+$/.test(p(k)) && /^\d+$/.test(p(k + 1))) {
        statIdx = k;
        break;
      }
    }

    if (statIdx !== -1) {
      cost = parseInt(p(statIdx), 10);
      power = parseInt(p(statIdx + 1), 10);
      const traitStart = isCompactId ? 2 : 4;
      const traitParts: string[] = [];
      for (let t = traitStart; t < statIdx; t++) {
        if (p(t)) traitParts.push(p(t));
      }
      if (!traits && traitParts.length > 0) traits = traitParts.join(' • ');
      if (!effect) effect = p(statIdx + 2);
    } else {
      if (!effect) effect = isCompactId ? p(6) : p(8);
    }

    if (!effect) explicitVanilla = true;
  } else if (baseTpl === 'item' || baseTpl === 'event') {
    detectedCardType = baseTpl === 'item' ? 'Item' : 'Event';
    let costIdx = -1;
    for (let k = isCompactId ? 2 : 4; k <= 6; k++) {
      if (/^\d+$/.test(p(k))) {
        costIdx = k;
        break;
      }
    }

    if (costIdx !== -1) {
      cost = parseInt(p(costIdx), 10);
      if (costIdx > (isCompactId ? 2 : 4) && !traits) {
        traits = p(costIdx - 1);
      }
      if (!effect) effect = p(costIdx + 1);
    } else if (!effect) {
      effect = isCompactId ? p(3) : p(6);
    }
  } else if (baseTpl === 'scene') {
    detectedCardType = 'Scene';
    if (isCompactId) {
      if (p(3) && !/^(?:yes|no)$/i.test(p(3))) {
        if (!traits && p(2)) traits = p(2);
        if (!effect) effect = p(3);
      } else {
        if (!effect) effect = p(2);
      }
    } else {
      // Legacy Scene / SceneV2: [4]=Owner/SubType, [5]=Effect (empty on vanilla Scenes)
      if (!traits && p(4)) traits = p(4);
      if (!effect && p(5) && !/^(?:yes|no)$/i.test(p(5))) {
        effect = p(5);
      }
      if (!effect) explicitVanilla = true;
    }
    cost = 0;
  } else if (baseTpl === 'story' || isStoryCardRecord(cardId, cardType, cardName)) {
    detectedCardType = 'Story';
    let stageIdx = -1;
    for (let k = 2; k <= 5; k++) {
      if (/^(?:I|II|III|IV)$/i.test(p(k))) {
        stageIdx = k;
        break;
      }
    }

    const stage = stageIdx !== -1 ? p(stageIdx).toUpperCase() : '';
    if (stage) traits = `Stage ${stage}`;

    const arcTitle = isCompactId ? p(1) : p(2);
    const subTitle = isCompactId ? p(2) : p(3);
    if (arcTitle && subTitle) {
      name = `${arcTitle} – ${subTitle}`;
    } else if (arcTitle) {
      name = arcTitle;
    }

    if (!effect && stageIdx !== -1) {
      // Compact Story: [stageIdx+1] = Effect; Legacy Story: [stageIdx+1] = Protagonist, [stageIdx+2] = Effect
      effect = isCompactId ? p(stageIdx + 1) : p(stageIdx + 2);
    }

    if (!effect && (stage === 'IV' || /-(?:C28|C32|C36|C40|C44|C48)(-S)?$/i.test(cardId))) {
      effect = 'When promoted to this stage, you win the game.';
    } else if (effect && !/^When promoted to this stage/i.test(effect)) {
      effect =
        'When promoted to this stage, ' +
        effect.charAt(0).toLowerCase() +
        effect.slice(1);
    }
    cost = 0;
  } else if (baseTpl === 'mane') {
    detectedCardType = 'Mane Character';
    const t1 = isCompactId ? p(2) : p(4);
    const t2 = isCompactId ? p(3) : p(5);
    if (!traits) traits = [t1, t2].filter(Boolean).join(' • ');
    if (!effect) effect = isCompactId ? p(4) : p(6);
    cost = 0;
  }

  for (const subtype of ENFORCED_INFOBOX_SUBTYPES) {
    if (hasInfoboxSubtype(parsed, subtype)) {
      traits = mergeSubtypeTrait(traits, subtype);
    }
  }

  return {
    templateName,
    name,
    traits,
    effect,
    cost,
    power,
    detectedCardType,
    explicitVanilla,
  };
}

async function run() {
  console.log('====================================================');
  console.log(
    `[CATALOG SYNC v10.2] Mode: ${APPLY_MODE ? 'APPLY (WRITING TO DB)' : 'DRY-RUN (NO DB WRITES)'}`
  );
  console.log('====================================================');

  const cache = await fetchAllCardPagesToCache();
  const client = await pool.connect();

  try {
    const { rows } = await client.query<{
      id: string;
      set_code: string;
      name: string;
      card_type: string;
      cost: number;
      power: number;
      traits: string | null;
      effect_text: string | null;
    }>(`
      SELECT id, set_code, name, card_type, cost, power, traits, effect_text
      FROM game.cards
      WHERE id NOT LIKE '%-S'
      ORDER BY set_code, id;
    `);

    const updates: Array<{
      id: string;
      name: string;
      card_type: string;
      traits: string;
      effect_text: string;
      cost: number;
      power: number;
    }> = [];

    const unparsedAudit: Array<{
      id: string;
      card_type: string;
      templateName: string;
      rawWikitext: string;
    }> = [];

    console.log('--- CANARY CARD VERIFICATION ---');

    for (const row of rows) {
      const upperId = row.id.toUpperCase();
      let nextName = row.name;
      let nextCardType = row.card_type;
      let nextTraits = row.traits || '';
      let nextEffect = row.effect_text || '';
      let nextCost = row.cost;
      let nextPower = row.power;

      const wikitext = lookupWikitext(cache, upperId);

      if (wikitext) {
        const extracted = extractCardFields(wikitext, row.id, row.card_type, row.name);

        if (
          extracted.name &&
          (row.name.startsWith('Card ') || isStoryCardRecord(row.id, row.card_type, row.name))
        ) {
          nextName = extracted.name;
        }
        if (
          extracted.detectedCardType &&
          row.card_type !== extracted.detectedCardType &&
          row.card_type !== 'Mane Character' &&
          row.card_type !== 'Friend Character'
        ) {
          nextCardType = extracted.detectedCardType;
        }
        if (extracted.traits) {
          nextTraits = extracted.traits;
        }
        for (const subtype of ENFORCED_INFOBOX_SUBTYPES) {
          if (hasInfoboxSubtype(parseCardInfobox(wikitext), subtype)) {
            nextTraits = mergeSubtypeTrait(nextTraits, subtype);
          }
        }

        if (extracted.effect || extracted.explicitVanilla) {
          nextEffect = extracted.effect;
        }
        if (extracted.cost !== null) nextCost = extracted.cost;
        if (
          extracted.power !== null &&
          (nextCardType === 'Character' || nextCardType === 'Friend Character')
        ) {
          nextPower = extracted.power;
        }

        if (
          !nextEffect &&
          !extracted.explicitVanilla &&
          nextCardType !== 'Mane Character' &&
          nextCardType !== 'Token'
        ) {
          unparsedAudit.push({
            id: row.id,
            card_type: nextCardType,
            templateName: extracted.templateName,
            rawWikitext: wikitext.slice(0, 600),
          });
        }
      } else if (
        isStoryCardRecord(row.id, row.card_type, row.name) &&
        !nextEffect &&
        /-(?:C28|C32|C36|C40|C44|C48)(-S)?$/i.test(row.id)
      ) {
        nextEffect = 'When promoted to this stage, you win the game.';
        if (!nextTraits) nextTraits = 'Stage IV';
      }

      if (Object.prototype.hasOwnProperty.call(EXACT_CARD_OVERRIDES, upperId)) {
        nextEffect = EXACT_CARD_OVERRIDES[upperId];
      }

      if (CANARY_IDS.has(upperId)) {
        console.log(
          `[${upperId}] (${nextCardType}) Traits="${nextTraits}" Cost=${nextCost} Power=${nextPower} | Effect="${nextEffect.replace(
            /\n/g,
            ' | '
          )}"`
        );
      }

      if (
        nextName !== row.name ||
        nextCardType !== row.card_type ||
        nextEffect !== (row.effect_text || '') ||
        nextTraits !== (row.traits || '') ||
        nextCost !== row.cost ||
        nextPower !== row.power
      ) {
        updates.push({
          id: row.id,
          name: nextName,
          card_type: nextCardType,
          traits: nextTraits,
          effect_text: nextEffect,
          cost: nextCost,
          power: nextPower,
        });
      }
    }

    fs.writeFileSync(AUDIT_PATH, JSON.stringify(unparsedAudit, null, 2), 'utf-8');
    console.log('--------------------------------');
    console.log(`Pending base card updates: ${updates.length}`);
    console.log(`Unparsed non-vanilla cards: ${unparsedAudit.length} (saved to ${AUDIT_PATH})`);

    if (!APPLY_MODE) {
      console.log('\n[DRY-RUN COMPLETE] Review the canary cards above.');
      console.log('If they look right, commit to PostgreSQL with:');
      console.log('  npx tsx 4_data/cleanCatalogEffectText.ts --apply\n');
      return;
    }

    await client.query('BEGIN');
    for (const u of updates) {
      await client.query(
        `UPDATE game.cards
         SET name = $1,
             card_type = $2,
             effect_text = $3,
             traits = COALESCE(NULLIF($4, ''), traits),
             cost = $5,
             power = $6,
             defense = $6
         WHERE id = $7`,
        [u.name, u.card_type, u.effect_text, u.traits, u.cost, u.power, u.id]
      );
    }

    const mirrorRes = await client.query(`
      UPDATE game.cards AS s
      SET name = CASE WHEN s.name LIKE 'Shining Card %' THEN 'Shining ' || base.name ELSE s.name END,
          card_type = base.card_type,
          effect_text = base.effect_text,
          traits = COALESCE(NULLIF(base.traits, ''), s.traits),
          cost = base.cost,
          power = base.power,
          defense = base.defense
      FROM game.cards AS base
      WHERE s.id LIKE '%-S'
        AND base.id = REGEXP_REPLACE(s.id, '-S$', '');
    `);
    await client.query('COMMIT');

    const { rows: auditRows } = await client.query<{
      id: string;
      name: string;
      card_type: string;
      effect_text: string;
    }>(`
      SELECT id, name, card_type, effect_text
      FROM game.cards
      WHERE effect_text IS NOT NULL AND TRIM(effect_text) <> ''
      ORDER BY id ASC;
    `);

    const flagged = auditRows.filter((row) => {
      const text = sanitizeCardText(row.effect_text);
      if (/\{\{|\}\}|\[\[|\]\]|<br/i.test(text)) return true;
      const appear = extractTriggerClause(text, 'Appear');
      const farewell = extractTriggerClause(text, 'Farewell');
      if (appear && !parseEffectClause(appear)) return true;
      if (farewell && !parseEffectClause(farewell)) return true;
      return false;
    });

    fs.writeFileSync(FLAGGED_PATH, JSON.stringify(flagged, null, 2), 'utf-8');

    console.log('\n====================================================');
    console.log(
      `[APPLIED] Updated ${updates.length} base cards, mirrored ${
        mirrorRes.rowCount ?? 0
      } -S variants, engine parser flagged: ${flagged.length}.`
    );
    console.log('====================================================');
  } catch (err) {
    if (APPLY_MODE) {
      await client.query('ROLLBACK').catch(() => {});
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});