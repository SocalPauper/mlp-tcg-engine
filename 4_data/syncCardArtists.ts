import { pool } from './db.js';

const WIKI_API = 'https://kayoumylittleponycardgame.miraheze.org/w/api.php';
const USER_AGENT = 'EquestriaClashArtistSync/1.0 (https://equestria-clash.pages.dev)';

function extractParam(wikitext: string, paramNames: string[]): string | null {
  for (const paramName of paramNames) {
    const regex = new RegExp(`\\|\\s*${paramName}\\s*=\\s*([^|\\n}]+)`, 'i');
    const match = wikitext.match(regex);
    if (!match) continue;
    const cleaned = match[1]
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\[\[([^|\]]+\|)?([^\]]+)\]\]/g, '$2')
      .replace(/'''?/g, '')
      .trim();
    if (cleaned.length > 0 && cleaned !== '?' && cleaned.toLowerCase() !== 'unknown') {
      return cleaned;
    }
  }
  return null;
}

function extractCardCode(wikitext: string, title: string): string | null {
  const fromParam = extractParam(wikitext, ['id', 'code', 'card-id', 'cardid', 'number', 'card_number']);
  if (fromParam) return fromParam.toUpperCase();

  const titleMatch = title.match(/^(※?[A-Z0-9]+-[A-Z0-9]+(?:-[A-Z0-9]+)?)/i);
  return titleMatch ? titleMatch[1].toUpperCase() : null;
}

async function fetchAllWikiCardTitles(): Promise<string[]> {
  const titles: string[] = [];
  let apcontinue: string | undefined;

  do {
    const params = new URLSearchParams({
      action: 'query',
      list: 'allpages',
      apnamespace: '0',
      aplimit: '500',
      format: 'json',
    });
    if (apcontinue) params.set('apcontinue', apcontinue);

    const res = await fetch(`${WIKI_API}?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
    });
    const data = (await res.json()) as any;
    const pages = data?.query?.allpages || [];
    for (const p of pages) {
      if (/^(※)?(BP|SD|TK)\d+/i.test(p.title)) {
        titles.push(p.title);
      }
    }
    apcontinue = data?.continue?.apcontinue;
  } while (apcontinue);

  return titles;
}

async function fetchWikitextBatch(titles: string[]): Promise<any[]> {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content',
    titles: titles.join('|'),
    format: 'json',
  });

  const res = await fetch(`${WIKI_API}?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT },
  });
  const data = (await res.json()) as any;
  const pagesObj = data?.query?.pages || {};
  return Object.values(pagesObj);
}

async function syncArtists() {
  console.log('Fetching card pages from Kayou MLP TCG Wiki...');
  const titles = await fetchAllWikiCardTitles();
  console.log(`Found ${titles.length} card pages on wiki.`);

  const artistByCardId = new Map<string, string>();
  let printedSample = false;

  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const pages = await fetchWikitextBatch(batch);

    for (const page of pages) {
      const rev = page.revisions?.[0];
      const wikitext: string | undefined = rev?.['*'] || rev?.slots?.main?.['*'] || rev?.slots?.main?.content;
      if (!wikitext) continue;

      if (!printedSample && wikitext.includes('{{')) {
        printedSample = true;
        console.log(`Sample wikitext (${page.title}):\n${wikitext.slice(0, 450)}\n---`);
      }

      const cardId = extractCardCode(wikitext, page.title);
      if (!cardId) continue;

      const artist = extractParam(wikitext, ['artist', 'illustrator', 'art', 'artist_en', 'illustrator_en']);
      const source = extractParam(wikitext, ['source', 'origin', 'episode']);

      if (artist) {
        artistByCardId.set(cardId, artist.slice(0, 100));
      } else if (source) {
        artistByCardId.set(cardId, `Official Art (${source})`.slice(0, 100));
      }
    }

    await new Promise((r) => setTimeout(r, 250));
  }

  console.log(`Extracted artist/source credits for ${artistByCardId.size} cards.`);

  if (artistByCardId.size === 0) {
    console.log('No credits matched; exiting before DB update.');
    await pool.end();
    return;
  }

  const client = await pool.connect();
  let updated = 0;
  try {
    await client.query('BEGIN');
    for (const [cardId, credit] of artistByCardId.entries()) {
      const stripped = cardId.replace(/^※/, '');
      const shiningVariant = cardId.startsWith('※') ? `${stripped}-S` : stripped;

      const res = await client.query(
        `UPDATE game.cards
         SET artist = $1
         WHERE UPPER(id) = $2
            OR UPPER(id) = $3
            OR UPPER(COALESCE(card_number, '')) = $2`,
        [credit, cardId, shiningVariant]
      );
      updated += res.rowCount || 0;
    }
    await client.query('COMMIT');
    console.log(`Updated ${updated} card rows in game.cards.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

syncArtists().catch((err) => {
  console.error('Artist sync failed:', err);
  process.exit(1);
});
