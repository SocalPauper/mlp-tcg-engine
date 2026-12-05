export type OfficialRarityCode = 'CR' | 'GR' | 'SR' | 'U' | 'C' | 'RR' | 'SPR' | 'ER' | 'TK';

export interface RarityMeta {
  code: OfficialRarityCode;
  name: string;
  category: 'Character / Story' | 'Main Character' | 'Item / Event' | 'Scene' | 'Token';
  rank: number;
}

export const OFFICIAL_RARITY_META: Record<OfficialRarityCode, RarityMeta> = {
  CR: { code: 'CR', name: 'Crown Rare', category: 'Character / Story', rank: 1 },
  GR: { code: 'GR', name: 'Gold Rare', category: 'Character / Story', rank: 2 },
  SR: { code: 'SR', name: 'Silver Rare', category: 'Character / Story', rank: 3 },
  U: { code: 'U', name: 'Uncommon', category: 'Character / Story', rank: 4 },
  C: { code: 'C', name: 'Common', category: 'Character / Story', rank: 5 },
  RR: { code: 'RR', name: 'Ruby Rare', category: 'Main Character', rank: 6 },
  SPR: { code: 'SPR', name: 'Sapphire Rare', category: 'Item / Event', rank: 7 },
  ER: { code: 'ER', name: 'Emerald Rare', category: 'Scene', rank: 8 },
  TK: { code: 'TK', name: 'Token', category: 'Token', rank: 9 },
};

export const FILTERABLE_RARITIES: OfficialRarityCode[] = [
  'CR',
  'GR',
  'SR',
  'U',
  'C',
  'RR',
  'SPR',
  'ER',
];

export function isShiningCard(cardOrId: { id?: string; card_id?: string } | string | null | undefined): boolean {
  if (!cardOrId) return false;
  const raw =
    typeof cardOrId === 'string'
      ? cardOrId
      : String(cardOrId.id || cardOrId.card_id || '');
  const upper = raw.trim().toUpperCase();
  return upper.startsWith('※') || upper.endsWith('-S');
}

/**
 * Formats internal DB IDs (e.g., "BP04-RR06-S") into official Kayou display format ("※BP04-RR06").
 */
export function formatDisplayCardId(rawId: string | null | undefined): string {
  const cleaned = String(rawId || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (cleaned.startsWith('※')) return cleaned.replace(/-S$/i, '');
  if (cleaned.endsWith('-S')) return `※${cleaned.slice(0, -2)}`;
  return cleaned;
}

/**
 * Maps internal DB card_type values (e.g., "Mane Character") to official Kayou terminology ("Main Character").
 */
export function formatDisplayCardType(rawType: string | null | undefined): string {
  const norm = String(rawType || '').trim().toLowerCase();
  if (norm === 'mane character' || norm === 'maincharacter' || norm === 'mane') {
    return 'Main Character';
  }
  return String(rawType || 'Card').trim() || 'Card';
}

export function getRarityName(rarity: string | null | undefined): string {
  const code = String(rarity || 'C').trim().toUpperCase() as OfficialRarityCode;
  return OFFICIAL_RARITY_META[code]?.name || code;
}

export function formatRarityBadge(rarity: string | null | undefined, cardId?: string): string {
  const code = String(rarity || 'C').trim().toUpperCase();
  return isShiningCard(cardId) ? `※${code}` : code;
}

/**
 * Maps official Kayou rarities + Shining (※ / -S) variants to CardFoil.css classes.
 */
export function getOfficialFoilClass(
  card: { id?: string; card_id?: string; rarity?: string } | null | undefined
): string {
  if (!card) return '';
  const rarity = String(card.rarity || '').trim().toUpperCase();

  if (isShiningCard(card) || rarity === 'GR') {
    return 'foil-shining foil-diamond-gold';
  }
  if (rarity === 'CR') {
    return 'foil-ur foil-crystal-ur';
  }
  if (rarity === 'SR' || rarity === 'RR' || rarity === 'SPR' || rarity === 'ER') {
    return 'foil-sr';
  }
  return '';
}