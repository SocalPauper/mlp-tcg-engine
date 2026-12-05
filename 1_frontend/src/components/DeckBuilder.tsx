import React, { useEffect, useMemo, useState } from 'react';
import './DeckBuilder.css';

export interface Card {
  id: string;
  card_number?: string;
  name: string;
  card_type: string;
  set_code?: string;
  cost: number;
  power: number;
  defense: number;
  traits?: string;
  effect_text?: string;
  flavor_text?: string | null;
  element?: string | null;
  rarity?: string;
  image_url?: string | null;
}

export interface DeckEntry {
  card: Card;
  quantity: number;
}

export interface SavedDeck {
  id?: string | number;
  name: string;
  maneCharacter: Card | null;
  storyCards: DeckEntry[];
  sceneCards: DeckEntry[];
  mainDeck: DeckEntry[];
}

export type DeckBuilderMode = 'CREATE' | 'EDIT' | 'VIEW' | 'COPY';

interface DeckBuilderProps {
  apiBaseUrl?: string;
  authToken?: string | null;
  userId?: string | number | null;
  deckId?: string | null;
  mode?: DeckBuilderMode;
  initialDeck?: SavedDeck | null;
  onDeckSaved?: (deck: SavedDeck) => void;
  onClose?: () => void;
}

const ELEMENTS = ['Magic', 'Honesty', 'Kindness', 'Laughter', 'Generosity', 'Loyalty'] as const;
const MAX_MAIN_DECK_SIZE = 50;
const MAX_COPIES_PER_CARD = 3;

function normalizeCardType(card: Card): 'mane' | 'story' | 'scene' | 'main' {
  const type = String(card.card_type || '').toLowerCase();
  const id = String(card.id || '').toUpperCase();

  if (type.includes('mane') || /-(?:RR0[1-6])(-S)?$/i.test(id)) return 'mane';
  if (type === 'story' || /-(?:C2[5-9]|C[3-4]\d)(-S)?$/i.test(id)) return 'story';
  if (type === 'scene' || id.includes('-ER')) return 'scene';
  return 'main';
}

function safeDeckEntries(raw: unknown): DeckEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is DeckEntry =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      'card' in entry &&
      Boolean((entry as DeckEntry).card) &&
      typeof (entry as DeckEntry).quantity === 'number'
  );
}

function hydrateZoneFromIds(rawZone: unknown, cardMap: Map<string, Card>): DeckEntry[] {
  if (!Array.isArray(rawZone)) return [];

  const grouped = new Map<string, DeckEntry>();
  for (const item of rawZone) {
    if (item && typeof item === 'object' && 'card' in item && (item as DeckEntry).card) {
      const entry = item as DeckEntry;
      const key = String(entry.card.id).toUpperCase();
      const prev = grouped.get(key);
      grouped.set(key, {
        card: entry.card,
        quantity: (prev?.quantity || 0) + (Number(entry.quantity) || 1),
      });
      continue;
    }

    const rawId =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && 'card_id' in item
        ? String((item as { card_id: string }).card_id)
        : '';
    const qty =
      item && typeof item === 'object' && 'quantity' in item
        ? Math.max(1, Number((item as { quantity: number }).quantity) || 1)
        : 1;

    if (!rawId) continue;
    const found = resolveImportedCardId(rawId, cardMap);
    if (!found) continue;

    const key = found.id.toUpperCase();
    const prev = grouped.get(key);
    grouped.set(key, {
      card: found,
      quantity: (prev?.quantity || 0) + qty,
    });
  }

  return Array.from(grouped.values());
}

/**
 * Resolves external deck list card IDs against the master catalog, supporting:
 * - Standard IDs (e.g., BP04-C01)
 * - Shining prefixes and suffixes (e.g., ※BP04-RR06 -> BP04-RR06-S)
 * - Day/Night scene suffixes on ER cards (e.g., ※SD01-ER07N -> SD01-ER07-S, ※BP04-ER03D -> BP04-ER03-S)
 */
export function resolveImportedCardId(rawId: string, cardMap: Map<string, Card>): Card | undefined {
  const cleaned = rawId.trim().toUpperCase();
  if (!cleaned) return undefined;

  const isShining = cleaned.startsWith('※') || cleaned.endsWith('-S');
  const coreId = cleaned.replace(/^※+/, '').replace(/-S$/i, '');
  const candidates: string[] = [];

  if (isShining) {
    candidates.push(`${coreId}-S`);
    if (/-ER\d+[DN]$/i.test(coreId)) {
      candidates.push(`${coreId.replace(/[DN]$/i, '')}-S`);
    }
    candidates.push(coreId);
    if (/-ER\d+[DN]$/i.test(coreId)) {
      candidates.push(coreId.replace(/[DN]$/i, ''));
    }
  } else {
    candidates.push(coreId);
    if (/-ER\d+[DN]$/i.test(coreId)) {
      candidates.push(coreId.replace(/[DN]$/i, ''));
    }
  }

  for (const candidate of candidates) {
    const found = cardMap.get(candidate);
    if (found) return found;
  }

  return undefined;
}

export const DeckBuilder: React.FC<DeckBuilderProps> = ({
  apiBaseUrl = import.meta.env.VITE_API_URL || '',
  authToken = null,
  userId = null,
  deckId = null,
  mode = 'CREATE',
  initialDeck = null,
  onDeckSaved,
  onClose,
}) => {
  const isViewOnly = mode === 'VIEW';
  const effectiveToken =
    authToken || (typeof window !== 'undefined' ? localStorage.getItem('token') : null);

  const [catalog, setCatalog] = useState<Card[]>([]);
  const [ownedQuantities, setOwnedQuantities] = useState>(new Map());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Deck state (strictly guarded against non-array payloads such as boolean `true`)
  const [activeDeckId, setActiveDeckId] = useState<string | number | undefined>(
    mode === 'COPY' ? undefined : initialDeck?.id ?? deckId ?? undefined
  );
  const [deckName, setDeckName] = useState<string>(
    initialDeck?.name
      ? mode === 'COPY'
        ? `${initialDeck.name} (Copy)`
        : initialDeck.name
      : 'New Harmony Deck'
  );
  const [maneCharacter, setManeCharacter] = useState<Card | null>(
    initialDeck?.maneCharacter && typeof initialDeck.maneCharacter === 'object'
      ? initialDeck.maneCharacter
      : null
  );
  const [storyCards, setStoryCards] = useState<DeckEntry[]>(() =>
    safeDeckEntries(initialDeck?.storyCards)
  );
  const [sceneCards, setSceneCards] = useState<DeckEntry[]>(() =>
    safeDeckEntries(initialDeck?.sceneCards)
  );
  const [mainDeck, setMainDeck] = useState<DeckEntry[]>(() =>
    safeDeckEntries(initialDeck?.mainDeck)
  );

  // Filters & UI state
  const [activeStep, setActiveStep] = useState<'mane' | 'story' | 'scene' | 'main'>(
    isViewOnly ? 'main' : 'mane'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSet, setSelectedSet] = useState<string>('ALL');
  const [selectedRarity, setSelectedRarity] = useState<string>('ALL');
  const [selectedElementFilter, setSelectedElementFilter] = useState<string>('ALL');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);
  const [hoveredCard, setHoveredCard] = useState<Card | null>(null);

  // Importer modal state
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>('');

  useEffect(() => {
    let isMounted = true;

    async function loadCatalogAndDeck() {
      setLoading(true);
      setError(null);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (effectiveToken) {
          headers.Authorization = `Bearer ${effectiveToken}`;
        }

        const cardsRes = await fetch(`${apiBaseUrl}/api/cards`, { headers });
        if (!cardsRes.ok) {
          throw new Error(`Failed to fetch catalog (${cardsRes.status})`);
        }
        const cardsPayload = await cardsRes.json();
        const cardList: Card[] = Array.isArray(cardsPayload)
          ? cardsPayload
          : Array.isArray(cardsPayload?.cards)
          ? cardsPayload.cards
          : [];

        const lookup = new Map<string, Card>();
        for (const c of cardList) {
          lookup.set(String(c.id).toUpperCase(), c);
          if (c.card_number) {
            lookup.set(String(c.card_number).toUpperCase(), c);
          }
        }

        if (isMounted) {
          setCatalog(cardList);
        }

        if (effectiveToken || userId) {
          const collectionRes = await fetch(`${apiBaseUrl}/api/collection`, { headers });
          if (collectionRes.ok) {
            const colPayload = await collectionRes.json();
            const entries: Array<{ card_id: string; quantity: number }> = Array.isArray(colPayload)
              ? colPayload
              : Array.isArray(colPayload?.cards)
              ? colPayload.cards
              : Array.isArray(colPayload?.collection)
              ? colPayload.collection
              : [];
            const qMap = new Map<string, number>();
            for (const row of entries) {
              if (row && typeof row === 'object' && row.card_id) {
                qMap.set(String(row.card_id).toUpperCase(), Number(row.quantity) || 0);
              }
            }
            if (isMounted) {
              setOwnedQuantities(qMap);
            }
          }
        }

        // Hydrate deck when opened by deckId (VIEW / EDIT / COPY)
        if (deckId && !initialDeck) {
          let rawDeck: any = null;
          const singleRes = await fetch(`${apiBaseUrl}/api/decks/${encodeURIComponent(deckId)}`, {
            headers,
          });
          if (singleRes.ok) {
            const payload = await singleRes.json();
            rawDeck = payload?.deck && typeof payload.deck === 'object' ? payload.deck : payload;
          } else {
            const listRes = await fetch(`${apiBaseUrl}/api/decks`, { headers });
            if (listRes.ok) {
              const listPayload = await listRes.json();
              const all = Array.isArray(listPayload)
                ? listPayload
                : Array.isArray(listPayload?.decks)
                ? listPayload.decks
                : [];
              rawDeck = all.find((d: any) => String(d?.id) === String(deckId)) || null;
            }
          }

          if (rawDeck && typeof rawDeck === 'object' && isMounted) {
            const rawMane =
              rawDeck.maneCharacter && typeof rawDeck.maneCharacter === 'object'
                ? rawDeck.maneCharacter
                : typeof rawDeck.mane_character === 'string'
                ? resolveImportedCardId(rawDeck.mane_character, lookup) || null
                : typeof rawDeck.mane_character_id === 'string'
                ? resolveImportedCardId(rawDeck.mane_character_id, lookup) || null
                : null;

            const hydratedStories = hydrateZoneFromIds(
              rawDeck.storyCards ?? rawDeck.story_cards ?? rawDeck.story_deck,
              lookup
            );
            const hydratedScenes = hydrateZoneFromIds(
              rawDeck.sceneCards ?? rawDeck.scene_cards ?? rawDeck.scene_deck,
              lookup
            );
            const hydratedMain = hydrateZoneFromIds(
              rawDeck.mainDeck ?? rawDeck.main_deck,
              lookup
            );

            setActiveDeckId(mode === 'COPY' ? undefined : rawDeck.id);
            setDeckName(
              mode === 'COPY'
                ? `${rawDeck.name || 'Deck'} (Copy)`
                : rawDeck.name || 'Untitled Deck'
            );
            setManeCharacter(rawMane);
            setStoryCards(hydratedStories);
            setSceneCards(hydratedScenes);
            setMainDeck(hydratedMain);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err?.message || 'Unable to load card catalog.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadCatalogAndDeck();
    return () => {
      isMounted = false;
    };
  }, [apiBaseUrl, effectiveToken, userId, deckId, mode, initialDeck]);

  const cardMap = useMemo(() => {
    const map = new Map<string, Card>();
    for (const card of catalog) {
      map.set(card.id.toUpperCase(), card);
      if (card.card_number) {
        map.set(card.card_number.toUpperCase(), card);
      }
    }
    return map;
  }, [catalog]);

  const availableSets = useMemo(() => {
    const sets = new Set<string>();
    for (const card of catalog) {
      if (card.set_code) sets.add(card.set_code.toUpperCase());
    }
    return Array.from(sets).sort();
  }, [catalog]);

  const deckElement = useMemo(() => {
    return maneCharacter?.element ? maneCharacter.element.trim() : null;
  }, [maneCharacter]);

  const safeStoryCards = Array.isArray(storyCards) ? storyCards : [];
  const safeSceneCards = Array.isArray(sceneCards) ? sceneCards : [];
  const safeMainDeck = Array.isArray(mainDeck) ? mainDeck : [];

  const mainDeckCount = useMemo(() => {
    return safeMainDeck.reduce((sum, entry) => sum + (Number(entry.quantity) || 0), 0);
  }, [safeMainDeck]);

  const storyDeckCount = useMemo(() => {
    return safeStoryCards.reduce((sum, entry) => sum + (Number(entry.quantity) || 0), 0);
  }, [safeStoryCards]);

  const sceneDeckCount = useMemo(() => {
    return safeSceneCards.reduce((sum, entry) => sum + (Number(entry.quantity) || 0), 0);
  }, [safeSceneCards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return catalog.filter((card) => {
      const bucket = normalizeCardType(card);
      if (bucket !== activeStep) return false;
      if (String(card.card_type || '').toLowerCase() === 'token') return false;

      if (selectedSet !== 'ALL' && String(card.set_code || '').toUpperCase() !== selectedSet) {
        return false;
      }

      if (selectedRarity !== 'ALL' && String(card.rarity || '').toUpperCase() !== selectedRarity) {
        return false;
      }

      if (ownedOnly) {
        const owned = ownedQuantities.get(card.id.toUpperCase()) || 0;
        if (owned <= 0) return false;
      }

      if (activeStep === 'main' && deckElement) {
        const cardEl = String(card.element || '').trim();
        if (cardEl && cardEl.toLowerCase() !== 'everyday' && cardEl !== deckElement) {
          return false;
        }
      } else if (selectedElementFilter !== 'ALL') {
        const cardEl = String(card.element || '').trim();
        if (cardEl !== selectedElementFilter) return false;
      }

      if (q) {
        const haystack = [
          card.id,
          card.name,
          card.traits || '',
          card.effect_text || '',
          card.element || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    catalog,
    activeStep,
    selectedSet,
    selectedRarity,
    selectedElementFilter,
    ownedOnly,
    ownedQuantities,
    deckElement,
    searchQuery,
  ]);

  function getCardQuantityInDeck(cardId: string): number {
    const upper = cardId.toUpperCase();
    if (maneCharacter?.id.toUpperCase() === upper) return 1;

    const inStory = safeStoryCards.find((e) => e.card.id.toUpperCase() === upper);
    if (inStory) return inStory.quantity;

    const inScene = safeSceneCards.find((e) => e.card.id.toUpperCase() === upper);
    if (inScene) return inScene.quantity;

    const inMain = safeMainDeck.find((e) => e.card.id.toUpperCase() === upper);
    if (inMain) return inMain.quantity;

    return 0;
  }

  function handleAddCard(card: Card) {
    if (isViewOnly) return;
    const bucket = normalizeCardType(card);

    if (bucket === 'mane') {
      setManeCharacter(card);
      if (activeStep === 'mane') {
        setActiveStep('story');
      }
      return;
    }

    if (bucket === 'story') {
      setStoryCards((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const existing = list.find((e) => e.card.id === card.id);
        if (existing) {
          if (existing.quantity >= 1) return list;
          return list.map((e) => (e.card.id === card.id ? { ...e, quantity: 1 } : e));
        }
        return [...list, { card, quantity: 1 }];
      });
      return;
    }

    if (bucket === 'scene') {
      setSceneCards((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const existing = list.find((e) => e.card.id === card.id);
        if (existing) {
          if (existing.quantity >= MAX_COPIES_PER_CARD) return list;
          return list.map((e) =>
            e.card.id === card.id ? { ...e, quantity: e.quantity + 1 } : e
          );
        }
        return [...list, { card, quantity: 1 }];
      });
      return;
    }

    setMainDeck((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const currentTotal = list.reduce((sum, e) => sum + e.quantity, 0);
      if (currentTotal >= MAX_MAIN_DECK_SIZE) return list;

      const existing = list.find((e) => e.card.id === card.id);
      if (existing) {
        if (existing.quantity >= MAX_COPIES_PER_CARD) return list;
        return list.map((e) =>
          e.card.id === card.id ? { ...e, quantity: e.quantity + 1 } : e
        );
      }
      return [...list, { card, quantity: 1 }];
    });
  }

  function handleRemoveCard(card: Card) {
    if (isViewOnly) return;
    const bucket = normalizeCardType(card);

    if (bucket === 'mane') {
      if (maneCharacter?.id === card.id) {
        setManeCharacter(null);
      }
      return;
    }

    const decrementEntry = (list: DeckEntry[]) =>
      (Array.isArray(list) ? list : [])
        .map((e) => (e.card.id === card.id ? { ...e, quantity: e.quantity - 1 } : e))
        .filter((e) => e.quantity > 0);

    if (bucket === 'story') {
      setStoryCards(decrementEntry);
    } else if (bucket === 'scene') {
      setSceneCards(decrementEntry);
    } else {
      setMainDeck(decrementEntry);
    }
  }

  function handleImportDecklist() {
    if (isViewOnly) return;
    const rawLines = importText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('//') && !line.startsWith('#'));

    if (rawLines.length === 0) {
      alert('Please paste a deck list containing card IDs and quantities first.');
      return;
    }

    let importedMane: Card | null = null;
    const importedStories = new Map<string, DeckEntry>();
    const importedScenes = new Map<string, DeckEntry>();
    const importedMain = new Map<string, DeckEntry>();
    const missingIds: string[] = [];

    for (const line of rawLines) {
      const prefixQtyMatch = line.match(/^(\d+)\s*[xX]?\s+([※]?[A-Za-z0-9-]+)(?:\s+.*)?$/);
      const suffixQtyMatch = line.match(/^([※]?[A-Za-z0-9-]+)\s*[xX]?\s*(\d+)$/);
      const singleIdMatch = line.match(/^([※]?[A-Za-z0-9-]+)(?:\s+.*)?$/);

      let qty = 1;
      let rawCardId = '';

      if (prefixQtyMatch) {
        qty = Math.max(1, parseInt(prefixQtyMatch[1], 10));
        rawCardId = prefixQtyMatch[2];
      } else if (suffixQtyMatch) {
        rawCardId = suffixQtyMatch[1];
        qty = Math.max(1, parseInt(suffixQtyMatch[2], 10));
      } else if (singleIdMatch) {
        rawCardId = singleIdMatch[1];
      } else {
        continue;
      }

      const matchedCard = resolveImportedCardId(rawCardId, cardMap);
      if (!matchedCard) {
        if (!missingIds.includes(rawCardId)) {
          missingIds.push(rawCardId);
        }
        continue;
      }

      const bucket = normalizeCardType(matchedCard);
      if (bucket === 'mane') {
        importedMane = matchedCard;
      } else if (bucket === 'story') {
        importedStories.set(matchedCard.id, { card: matchedCard, quantity: 1 });
      } else if (bucket === 'scene') {
        const prev = importedScenes.get(matchedCard.id);
        const nextQty = Math.min(MAX_COPIES_PER_CARD, (prev?.quantity || 0) + qty);
        importedScenes.set(matchedCard.id, { card: matchedCard, quantity: nextQty });
      } else {
        const prev = importedMain.get(matchedCard.id);
        const nextQty = Math.min(MAX_COPIES_PER_CARD, (prev?.quantity || 0) + qty);
        importedMain.set(matchedCard.id, { card: matchedCard, quantity: nextQty });
      }
    }

    if (importedMane) setManeCharacter(importedMane);
    if (importedStories.size > 0) setStoryCards(Array.from(importedStories.values()));
    if (importedScenes.size > 0) setSceneCards(Array.from(importedScenes.values()));
    if (importedMain.size > 0) setMainDeck(Array.from(importedMain.values()));

    setShowImportModal(false);
    setImportText('');

    if (missingIds.length > 0) {
      alert(
        `Deck imported! Note: These card IDs were not found in the catalog yet: ${missingIds.join(
          ', '
        )}`
      );
    } else {
      alert('Deck imported successfully!');
    }
  }

  function handleExportDecklist() {
    const lines: string[] = [];
    if (maneCharacter) {
      lines.push(`1 ${maneCharacter.id} ${maneCharacter.name}`);
    }
    for (const entry of safeStoryCards) {
      lines.push(`${entry.quantity} ${entry.card.id} ${entry.card.name}`);
    }
    for (const entry of safeSceneCards) {
      lines.push(`${entry.quantity} ${entry.card.id} ${entry.card.name}`);
    }
    for (const entry of safeMainDeck) {
      lines.push(`${entry.quantity} ${entry.card.id} ${entry.card.name}`);
    }

    const exported = lines.join('\n');
    navigator.clipboard?.writeText(exported);
    alert('Deck list copied to clipboard!');
  }

  async function handleSaveDeck() {
    if (isViewOnly) return;
    if (!maneCharacter) {
      alert('Please select a Mane Character before saving your deck.');
      return;
    }

    setSaving(true);
    try {
      const payload: SavedDeck = {
        id: mode === 'COPY' ? undefined : activeDeckId,
        name: deckName.trim() || 'Untitled Deck',
        maneCharacter,
        storyCards: safeStoryCards,
        sceneCards: safeSceneCards,
        mainDeck: safeMainDeck,
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (effectiveToken) {
        headers.Authorization = `Bearer ${effectiveToken}`;
      }

      const method = payload.id ? 'PUT' : 'POST';
      const endpoint = payload.id
        ? `${apiBaseUrl}/api/decks/${payload.id}`
        : `${apiBaseUrl}/api/decks`;

      const res = await fetch(endpoint, {
        method,
        headers,
        body: JSON.stringify({
          name: payload.name,
          mane_character_id: maneCharacter.id,
          story_cards: safeStoryCards.map((e) => ({ card_id: e.card.id, quantity: e.quantity })),
          scene_cards: safeSceneCards.map((e) => ({ card_id: e.card.id, quantity: e.quantity })),
          main_deck: safeMainDeck.map((e) => ({ card_id: e.card.id, quantity: e.quantity })),
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Save failed (${res.status})`);
      }

      const savedData = await res.json();
      const nextId = savedData.id ?? payload.id;
      setActiveDeckId(nextId);
      if (onDeckSaved) {
        onDeckSaved({ ...payload, id: nextId });
      }
      alert('Deck saved successfully!');
    } catch (err: any) {
      alert(err?.message || 'Failed to save deck.');
    } finally {
      setSaving(false);
    }
  }

  function handleClearDeck() {
    if (isViewOnly) return;
    setManeCharacter(null);
    setStoryCards([]);
    setSceneCards([]);
    setMainDeck([]);
    setActiveStep('mane');
  }

  return (
    <div className="deck-builder-container">
      {/* Top Toolbar */}
      <div className="deck-builder-header">
        <div className="deck-title-group">
          {onClose && (
            <button type="button" className="btn-secondary" onClick={onClose}>
              ← Back to Stable
            </button>
          )}
          <input
            type="text"
            className="deck-name-input"
            value={deckName}
            readOnly={isViewOnly}
            onChange={(e) => setDeckName(e.target.value)}
            placeholder="Deck Name..."
          />
          {deckElement && (
            <span className={`element-badge element-${deckElement.toLowerCase()}`}>
              {deckElement}
            </span>
          )}
          {isViewOnly && <span className="element-badge">View Only</span>}
        </div>

        <div className="deck-actions">
          {!isViewOnly && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowImportModal(true)}
            >
              Import List
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={handleExportDecklist}>
            Export List
          </button>
          {!isViewOnly && (
            <>
              <button type="button" className="btn-danger" onClick={handleClearDeck}>
                Clear
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSaveDeck}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Deck'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sequential Workflow Step Tabs */}
      <div className="deck-steps-bar">
        <button
          type="button"
          className={`step-tab ${activeStep === 'mane' ? 'active' : ''}`}
          onClick={() => setActiveStep('mane')}
        >
          1. Mane Character ({maneCharacter ? '1/1' : '0/1'})
        </button>
        <button
          type="button"
          className={`step-tab ${activeStep === 'story' ? 'active' : ''}`}
          onClick={() => setActiveStep('story')}
        >
          2. Story Deck ({storyDeckCount})
        </button>
        <button
          type="button"
          className={`step-tab ${activeStep === 'scene' ? 'active' : ''}`}
          onClick={() => setActiveStep('scene')}
        >
          3. Scenes ({sceneDeckCount})
        </button>
        <button
          type="button"
          className={`step-tab ${activeStep === 'main' ? 'active' : ''}`}
          onClick={() => setActiveStep('main')}
        >
          4. Main Deck ({mainDeckCount}/{MAX_MAIN_DECK_SIZE})
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="deck-workspace">
        {/* Left: Catalog Browser */}
        <div className="catalog-pane">
          <div className="catalog-filters">
            <input
              type="text"
              className="filter-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, trait, or effect..."
            />

            <select
              className="filter-select"
              value={selectedSet}
              onChange={(e) => setSelectedSet(e.target.value)}
            >
              <option value="ALL">All Sets</option>
              {availableSets.map((setCode) => (
                <option key={setCode} value={setCode}>
                  {setCode}
                </option>
              ))}
            </select>

            <select
              className="filter-select"
              value={selectedRarity}
              onChange={(e) => setSelectedRarity(e.target.value)}
            >
              <option value="ALL">All Rarities</option>
              {['C', 'U', 'SR', 'GR', 'CR', 'RR', 'ER', 'SPR', 'SSR'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            {(!deckElement || activeStep !== 'main') && (
              <select
                className="filter-select"
                value={selectedElementFilter}
                onChange={(e) => setSelectedElementFilter(e.target.value)}
              >
                <option value="ALL">All Elements</option>
                {ELEMENTS.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
                <option value="Everyday">Everyday</option>
              </select>
            )}

            <label className="filter-checkbox">
              <input
                type="checkbox"
                checked={ownedOnly}
                onChange={(e) => setOwnedOnly(e.target.checked)}
              />
              Owned Only
            </label>
          </div>

          {loading ? (
            <div className="catalog-status">Loading Equestria Clash catalog...</div>
          ) : error ? (
            <div className="catalog-status error">{error}</div>
          ) : (
            <div className="catalog-grid">
              {filteredCards.map((card) => {
                const inDeck = getCardQuantityInDeck(card.id);
                const owned = ownedQuantities.get(card.id.toUpperCase());

                return (
                  <div
                    key={card.id}
                    className={`catalog-card ${inDeck > 0 ? 'in-deck' : ''}`}
                    onClick={() => handleAddCard(card)}
                    onMouseEnter={() => setHoveredCard(card)}
                    onMouseLeave={() => setHoveredCard(null)}
                  >
                    <div className="card-image-wrapper">
                      {card.image_url ? (
                        <img
                          src={card.image_url}
                          alt={card.name}
                          loading="lazy"
                          className="card-art"
                        />
                      ) : (
                        <div className="card-placeholder">{card.id}</div>
                      )}
                      {inDeck > 0 && <span className="deck-qty-badge">{inDeck}x</span>}
                      {owned !== undefined && (
                        <span className="owned-qty-badge">Owned: {owned}</span>
                      )}
                    </div>
                    <div className="card-meta">
                      <span className="card-id">{card.id}</span>
                      <span className="card-name" title={card.name}>
                        {card.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Deck Summary */}
        <div className="deck-sidebar">
          <div className="deck-section">
            <h4>Mane Character</h4>
            {maneCharacter ? (
              <div
                className="deck-entry-row"
                onMouseEnter={() => setHoveredCard(maneCharacter)}
                onMouseLeave={() => setHoveredCard(null)}
              >
                <span className="entry-qty">1x</span>
                <span className="entry-name">
                  {maneCharacter.name} <small>({maneCharacter.id})</small>
                </span>
                {!isViewOnly && (
                  <button
                    type="button"
                    className="btn-mini-remove"
                    onClick={() => handleRemoveCard(maneCharacter)}
                  >
                    −
                  </button>
                )}
              </div>
            ) : (
              <p className="empty-slot-hint">Select a Mane Character to set deck element.</p>
            )}
          </div>

          <div className="deck-section">
            <h4>Story Cards ({storyDeckCount})</h4>
            {safeStoryCards.map((entry) => (
              <div
                key={entry.card.id}
                className="deck-entry-row"
                onMouseEnter={() => setHoveredCard(entry.card)}
                onMouseLeave={() => setHoveredCard(null)}
              >
                <span className="entry-qty">{entry.quantity}x</span>
                <span className="entry-name">
                  {entry.card.name} <small>({entry.card.id})</small>
                </span>
                {!isViewOnly && (
                  <button
                    type="button"
                    className="btn-mini-remove"
                    onClick={() => handleRemoveCard(entry.card)}
                  >
                    −
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="deck-section">
            <h4>Scenes ({sceneDeckCount})</h4>
            {safeSceneCards.map((entry) => (
              <div
                key={entry.card.id}
                className="deck-entry-row"
                onMouseEnter={() => setHoveredCard(entry.card)}
                onMouseLeave={() => setHoveredCard(null)}
              >
                <span className="entry-qty">{entry.quantity}x</span>
                <span className="entry-name">
                  {entry.card.name} <small>({entry.card.id})</small>
                </span>
                {!isViewOnly && (
                  <div className="entry-controls">
                    <button
                      type="button"
                      className="btn-mini-add"
                      onClick={() => handleAddCard(entry.card)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="btn-mini-remove"
                      onClick={() => handleRemoveCard(entry.card)}
                    >
                      −
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="deck-section">
            <h4>
              Main Deck ({mainDeckCount}/{MAX_MAIN_DECK_SIZE})
            </h4>
            {safeMainDeck.map((entry) => (
              <div
                key={entry.card.id}
                className="deck-entry-row"
                onMouseEnter={() => setHoveredCard(entry.card)}
                onMouseLeave={() => setHoveredCard(null)}
              >
                <span className="entry-qty">{entry.quantity}x</span>
                <span className="entry-name">
                  {entry.card.name} <small>({entry.card.id})</small>
                </span>
                {!isViewOnly && (
                  <div className="entry-controls">
                    <button
                      type="button"
                      className="btn-mini-add"
                      onClick={() => handleAddCard(entry.card)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="btn-mini-remove"
                      onClick={() => handleRemoveCard(entry.card)}
                    >
                      −
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hover Card Inspector */}
      {hoveredCard && (
        <div className="card-hover-inspector">
          <div className="inspector-header">
            <strong>{hoveredCard.name}</strong>
            <span>{hoveredCard.id}</span>
          </div>
          <div className="inspector-meta">
            <span>{hoveredCard.card_type}</span>
            {hoveredCard.element && <span> • {hoveredCard.element}</span>}
            {hoveredCard.rarity && <span> • {hoveredCard.rarity}</span>}
          </div>
          {(hoveredCard.cost > 0 || hoveredCard.power > 0) && (
            <div className="inspector-stats">
              Cost: {hoveredCard.cost} | Power: {hoveredCard.power}
            </div>
          )}
          {hoveredCard.traits && <div className="inspector-traits">[{hoveredCard.traits}]</div>}
          {hoveredCard.effect_text && (
            <p className="inspector-effect">{hoveredCard.effect_text}</p>
          )}
        </div>
      )}

      {/* Deck Importer Modal */}
      {showImportModal && !isViewOnly && (
        <div className="modal-backdrop" onClick={() => setShowImportModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>Import Deck List</h3>
            <p className="modal-hint">
              Paste card IDs with quantities (supports <code>3 BP04-C01</code>,{' '}
              <code>1 ※BP04-RR06</code>, <code>1 ※SD01-ER07N</code>, or <code>2 BP04-ER03D</code>).
            </p>
            <textarea
              className="import-textarea"
              rows={12}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`1 ※BP04-RR06\n1 ※SD01-ER07N\n1 ※BP04-ER03D\n1 ※BP04-ER05D\n3 BP04-C01`}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowImportModal(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={handleImportDecklist}>
                Import Deck
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DeckBuilder;