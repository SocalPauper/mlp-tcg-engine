import React, { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../config';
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
const MAX_COPIES_PER_CARD = 4;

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
  apiBaseUrl = API_BASE_URL,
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
  const [ownedQuantities, setOwnedQuantities] = useState(() => new Map<string, number>());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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

  const [activeStep, setActiveStep] = useState<'mane' | 'story' | 'scene' | 'main'>(
    isViewOnly ? 'main' : 'mane'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSet, setSelectedSet] = useState<string>('ALL');
  const [selectedRarity, setSelectedRarity] = useState<string>('ALL');
  const [selectedElementFilter, setSelectedElementFilter] = useState<string>('ALL');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);
  const [hoveredCard, setHoveredCard] = useState<Card | null>(null);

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
          const collectionRes = await fetch(`${apiBaseUrl}/api/auth/me/collection`, { headers });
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

      const expandIds = (entries: DeckEntry[]) =>
        entries.flatMap((e) => Array.from({ length: e.quantity }, () => e.card.id));

      const res = await fetch(endpoint, {
        method,
        headers,
        body: JSON.stringify({
          name: payload.name,
          mane_character: maneCharacter.id,
          story_deck: expandIds(safeStoryCards),
          scene_deck: expandIds(safeSceneCards),
          main_deck: expandIds(safeMainDeck),
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || errBody.error || `Save failed (${res.status})`);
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
                Import Deckimport React, { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../config';
import { invalidateTabCache } from '../utils/tabCache';
import './DeckBuilder.css';

export interface Card {
  id: string;
  card_number?: string;
  name: string;
  card_type: string;
  set_code?: string;
  cost: number;
  power: number;
  defense?: number;
  traits?: string;
  effect_text?: string;
  flavor_text?: string | null;
  element?: string | null;
  rarity?: string;
  image_url?: string | null;
}

export type BuilderMode = 'CREATE' | 'EDIT' | 'VIEW' | 'COPY';

interface DeckBuilderProps {
  deckId: string | null;
  mode: BuilderMode;
  onClose: () => void;
}

type BuilderStep = 'MANE' | 'STORY' | 'SCENE' | 'MAIN' | 'SHOWCASE';

function toSafeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        if (typeof obj.card_id === 'string') return obj.card_id;
        if (typeof obj.id === 'string') return obj.id;
        if (obj.card && typeof (obj.card as Record<string, unknown>).id === 'string') {
          return String((obj.card as Record<string, unknown>).id);
        }
      }
      return '';
    })
    .filter((id) => id.length > 0);
}

function classifyCard(card: Card): 'MANE' | 'STORY' | 'SCENE' | 'MAIN' {
  const type = String(card.card_type || '').toLowerCase();
  const id = String(card.id || '').toUpperCase();
  if (type.includes('mane') || type.includes('maincharacter')) return 'MANE';
  if (type === 'story') return 'STORY';
  if (type === 'scene' || id.includes('-ER')) return 'SCENE';
  return 'MAIN';
}

function isAltArtCard(card: Card): boolean {
  const id = String(card.id || '').toUpperCase();
  const rarity = String(card.rarity || '').toUpperCase();
  return id.endsWith('-S') || ['SPR', 'SSR', 'CR', 'GR'].includes(rarity);
}

function canonicalCardId(id: string): string {
  return String(id || '')
    .replace(/^※/, '')
    .replace(/-S$/i, '')
    .toUpperCase();
}

export default function DeckBuilder({ deckId, mode, onClose }: DeckBuilderProps) {
  const isViewOnly = mode === 'VIEW';

  const [catalog, setCatalog] = useState<Card[]>([]);
  const [ownedCounts, setOwnedCounts] = useState(() => new Map<string, number>());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Deck state
  const [deckName, setDeckName] = useState<string>('My Sparkle Deck');
  const [isPublic, setIsPublic] = useState<boolean>(true);
  const [maneCard, setManeCard] = useState<Card | null>(null);
  const [storyIds, setStoryIds] = useState<string[]>([]);
  const [sceneIds, setSceneIds] = useState<string[]>([]);
  const [mainIds, setMainIds] = useState<string[]>([]);
  const [bannerUrl, setBannerUrl] = useState<string>('');
  const [bannerCrop, setBannerCrop] = useState<string>('50% 25%');
  const [bannerZoom, setBannerZoom] = useState<number>(100);

  // Navigation & Filters
  const [activeStep, setActiveStep] = useState<BuilderStep>(isViewOnly ? 'SHOWCASE' : 'MANE');
  const [searchText, setSearchText] = useState<string>('');
  const [setFilter, setSetFilter] = useState<string>('ALL');
  const [rarityFilter, setRarityFilter] = useState<string>('ALL');
  const [hideLocked, setHideLocked] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  // Collapsible deck zones
  const [collapsedZones, setCollapsedZones] = useState<Record<string, boolean>>({});

  // Inspector & Modals
  const [inspectedCard, setInspectedCard] = useState<Card | null>(null);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importInput, setImportInput] = useState<string>('');

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      try {
        const token = localStorage.getItem('token');
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

        const [cardsRes, colRes, deckRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/cards`, { headers }),
          token ? fetch(`${API_BASE_URL}/api/auth/me/collection`, { headers }) : Promise.resolve(null),
          deckId
            ? fetch(`${API_BASE_URL}/api/decks/${encodeURIComponent(deckId)}`, { headers })
            : Promise.resolve(null),
        ]);

        const rawCards = cardsRes.ok ? await cardsRes.json() : [];
        const cardList: Card[] = Array.isArray(rawCards)
          ? rawCards
          : Array.isArray(rawCards?.cards)
          ? rawCards.cards
          : [];

        const mapById = new Map<string, Card>();
        for (const c of cardList) {
          mapById.set(String(c.id).toUpperCase(), c);
        }

        const ownedMap = new Map<string, number>();
        if (colRes && colRes.ok) {
          const rawCol = await colRes.json();
          const rows = Array.isArray(rawCol) ? rawCol : [];
          for (const r of rows) {
            if (r && typeof r === 'object' && r.card_id) {
              ownedMap.set(String(r.card_id).toUpperCase(), Number(r.quantity) || 1);
            }
          }
        }

        if (!active) return;
        setCatalog(cardList);
        setOwnedCounts(ownedMap);

        if (deckRes && deckRes.ok) {
          const deckData = await deckRes.json();
          if (deckData && typeof deckData === 'object') {
            const rawManeId =
              typeof deckData.mane_character === 'string'
                ? deckData.mane_character
                : deckData.mane_character?.id || '';
            const resolvedMane = rawManeId
              ? mapById.get(String(rawManeId).toUpperCase()) || null
              : null;

            setDeckName(
              mode === 'COPY'
                ? `${deckData.name || 'Deck'} (Copy)`
                : deckData.name || 'Untitled Deck'
            );
            setIsPublic(deckData.is_public !== false);
            setManeCard(resolvedMane);
            setStoryIds(toSafeStringArray(deckData.story_deck));
            setSceneIds(toSafeStringArray(deckData.scene_deck));
            setMainIds(toSafeStringArray(deckData.main_deck));
            setBannerUrl(
              deckData.deck_banner_url ||
                deckData.mane_image_url ||
                resolvedMane?.image_url ||
                ''
            );
            setBannerCrop(deckData.banner_crop_position || '50% 25%');
            setBannerZoom(Number(deckData.banner_zoom || 100));
            if (mode === 'VIEW') {
              setActiveStep('SHOWCASE');
            }
          }
        }
      } catch (err) {
        console.error('Error initializing DeckBuilder:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, [deckId, mode]);

  const cardMap = useMemo(() => {
    const m = new Map<string, Card>();
    for (const c of catalog) {
      m.set(String(c.id).toUpperCase(), c);
    }
    return m;
  }, [catalog]);

  const safeStoryIds = Array.isArray(storyIds) ? storyIds : [];
  const safeSceneIds = Array.isArray(sceneIds) ? sceneIds : [];
  const safeMainIds = Array.isArray(mainIds) ? mainIds : [];

  const availableSets = useMemo(() => {
    const sets = new Set<string>();
    for (const c of catalog) {
      if (c.set_code) sets.add(String(c.set_code).toUpperCase());
    }
    return Array.from(sets).sort();
  }, [catalog]);

  const deckElement = (maneCard?.element || 'Unaligned').trim();
  const elementClass = deckElement.toLowerCase();

  const filteredCatalog = useMemo(() => {
    if (activeStep === 'SHOWCASE') return [];
    const q = searchText.trim().toLowerCase();

    return catalog.filter((card) => {
      if (classifyCard(card) !== activeStep) return false;
      if (String(card.card_type || '').toLowerCase() === 'token') return false;

      if (setFilter !== 'ALL' && String(card.set_code || '').toUpperCase() !== setFilter) {
        return false;
      }
      if (rarityFilter !== 'ALL' && String(card.rarity || '').toUpperCase() !== rarityFilter) {
        return false;
      }

      if (activeStep === 'MAIN' && maneCard?.element) {
        const el = String(card.element || '').trim();
        if (el && el.toLowerCase() !== 'everyday' && el !== maneCard.element) {
          return false;
        }
      }

      if (hideLocked && isAltArtCard(card)) {
        const owned = ownedCounts.get(String(card.id).toUpperCase()) || 0;
        if (owned <= 0) return false;
      }

      if (q) {
        const hay = `${card.id} ${card.name} ${card.traits || ''} ${card.effect_text || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    catalog,
    activeStep,
    searchText,
    setFilter,
    rarityFilter,
    maneCard,
    hideLocked,
    ownedCounts,
  ]);

  function countCopiesInDeck(card: Card): number {
    const isEveryday =
      String(card.element || '').toLowerCase() === 'everyday' ||
      /everyday/i.test(card.name || '') ||
      /-EV/i.test(card.id || '');
    const targetCanonical = canonicalCardId(card.id);
    const allIds = [...safeStoryIds, ...safeSceneIds, ...safeMainIds];

    return allIds.filter((id) => {
      if (isEveryday) return String(id).toUpperCase() === String(card.id).toUpperCase();
      return canonicalCardId(id) === targetCanonical;
    }).length;
  }

  function handleAddCard(card: Card) {
    if (isViewOnly) return;
    const bucket = classifyCard(card);

    if (bucket === 'MANE') {
      setManeCard(card);
      if (!bannerUrl && card.image_url) {
        setBannerUrl(card.image_url);
      }
      setActiveStep('STORY');
      return;
    }

    if (bucket === 'STORY') {
      if (safeStoryIds.length >= 4) return;
      if (safeStoryIds.some((id) => canonicalCardId(id) === canonicalCardId(card.id))) return;
      setStoryIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
      return;
    }

    if (bucket === 'SCENE') {
      if (safeSceneIds.length >= 15) return;
      if (countCopiesInDeck(card) >= 4) return;
      setSceneIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
      return;
    }

    if (safeMainIds.length >= 50) return;
    if (countCopiesInDeck(card) >= 4) return;
    setMainIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
  }

  function handleRemoveOneId(zone: 'STORY' | 'SCENE' | 'MAIN', targetId: string) {
    if (isViewOnly) return;
    const removeFirst = (list: string[]) => {
      const safe = Array.isArray(list) ? [...list] : [];
      const idx = safe.findIndex((id) => String(id).toUpperCase() === targetId.toUpperCase());
      if (idx !== -1) safe.splice(idx, 1);
      return safe;
    };

    if (zone === 'STORY') setStoryIds(removeFirst);
    else if (zone === 'SCENE') setSceneIds(removeFirst);
    else setMainIds(removeFirst);
  }

  function groupZoneIds(ids: string[]): Array<{ card: Card; count: number }> {
    const grouped = new Map<string, { card: Card; count: number }>();
    for (const rawId of Array.isArray(ids) ? ids : []) {
      const key = String(rawId).toUpperCase();
      const card = cardMap.get(key) || {
        id: rawId,
        name: rawId,
        card_type: 'Unknown',
        cost: 0,
        power: 0,
      };
      const prev = grouped.get(key);
      grouped.set(key, { card, count: (prev?.count || 0) + 1 });
    }
    return Array.from(grouped.values());
  }

  const groupedStories = useMemo(() => groupZoneIds(safeStoryIds), [safeStoryIds, cardMap]);
  const groupedScenes = useMemo(() => groupZoneIds(safeSceneIds), [safeSceneIds, cardMap]);
  const groupedMain = useMemo(() => groupZoneIds(safeMainIds), [safeMainIds, cardMap]);

  function handleExport() {
    const lines: string[] = [];
    if (maneCard) lines.push(`1 ${maneCard.id}`);
    for (const g of groupedStories) lines.push(`${g.count} ${g.card.id}`);
    for (const g of groupedScenes) lines.push(`${g.count} ${g.card.id}`);
    for (const g of groupedMain) lines.push(`${g.count} ${g.card.id}`);
    navigator.clipboard?.writeText(lines.join('\n'));
    alert('Deck list copied to clipboard!');
  }

  function handleImport() {
    if (isViewOnly) return;
    const lines = importInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));

    let nextMane: Card | null = maneCard;
    const nextStories: string[] = [];
    const nextScenes: string[] = [];
    const nextMain: string[] = [];

    for (const line of lines) {
      const m = line.match(/^(\d+)\s*[xX]?\s+([※]?[A-Za-z0-9-]+)/);
      const qty = m ? Math.max(1, parseInt(m[1], 10)) : 1;
      const raw = (m ? m[2] : line.split(/\s+/)[0]).toUpperCase();
      const normalized = raw.startsWith('※') ? `${raw.replace(/^※+/, '')}-S` : raw;
      const found = cardMap.get(normalized) || cardMap.get(raw.replace(/^※+/, ''));
      if (!found) continue;

      const bucket = classifyCard(found);
      if (bucket === 'MANE') {
        nextMane = found;
      } else if (bucket === 'STORY') {
        if (nextStories.length < 4 && !nextStories.includes(found.id)) nextStories.push(found.id);
      } else if (bucket === 'SCENE') {
        for (let i = 0; i < Math.min(4, qty) && nextScenes.length < 15; i++) {
          nextScenes.push(found.id);
        }
      } else {
        for (let i = 0; i < Math.min(4, qty) && nextMain.length < 50; i++) {
          nextMain.push(found.id);
        }
      }
    }

    setManeCard(nextMane);
    setStoryIds(nextStories);
    setSceneIds(nextScenes);
    setMainIds(nextMain);
    setShowImportModal(false);
    setImportInput('');
  }

  async function handleSave() {
    if (isViewOnly) return;
    if (!maneCard) {
      alert('Please select a Mane Character first.');
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      const isUpdate = mode === 'EDIT' && deckId && !String(deckId).startsWith('starter-');
      const url = isUpdate
        ? `${API_BASE_URL}/api/decks/${encodeURIComponent(deckId)}`
        : `${API_BASE_URL}/api/decks`;

      const res = await fetch(url, {
        method: isUpdate ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: deckName.trim() || 'My Sparkle Deck',
          is_public: isPublic,
          mane_character: maneCard.id,
          deck_banner_url: bannerUrl || maneCard.image_url || null,
          banner_crop_position: bannerCrop,
          banner_zoom: bannerZoom,
          story_deck: safeStoryIds,
          scene_deck: safeSceneIds,
          main_deck: safeMainIds,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save deck.');
      }

      invalidateTabCache('decks:list');
      alert('Deck saved!');
      onClose();
    } catch (err: any) {
      alert(err?.message || 'Error saving deck.');
    } finally {
      setSaving(false);
    }
  }

  const toggleZone = (zone: string) =>
    setCollapsedZones((prev) => ({ ...prev, [zone]: !prev[zone] }));

  return (
    <div className="deck-builder-container">
      {/* Left Section: Catalog or Full Deck Showcase */}
      <div className="card-library-section">
        <div className="library-sticky-header">
          <div className="phase-tracker">
            <button type="button" className="phase-btn" onClick={onClose}>
              ← Stable
            </button>
            {!isViewOnly && (
              <>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'MANE' ? 'active' : ''}`}
                  onClick={() => setActiveStep('MANE')}
                >
                  1. Mane ({maneCard ? 1 : 0}/1)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'STORY' ? 'active' : ''}`}
                  onClick={() => setActiveStep('STORY')}
                >
                  2. Story ({safeStoryIds.length}/4)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'SCENE' ? 'active' : ''}`}
                  onClick={() => setActiveStep('SCENE')}
                >
                  3. Scene ({safeSceneIds.length}/15)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'MAIN' ? 'active' : ''}`}
                  onClick={() => setActiveStep('MAIN')}
                >
                  4. Main ({safeMainIds.length}/50)
                </button>
              </>
            )}
            <button
              type="button"
              className={`phase-btn showcase-tab-btn ${activeStep === 'SHOWCASE' ? 'active' : ''}`}
              onClick={() => setActiveStep('SHOWCASE')}
            >
              ✨ Deck Showcase ({(maneCard ? 1 : 0) + safeStoryIds.length + safeSceneIds.length + safeMainIds.length})
            </button>
          </div>

          {!isViewOnly && activeStep !== 'SHOWCASE' && (
            <>
              <div className="mobile-filter-toggle-row">
                <span className="mobile-tip-pill">Tap card to add • Right-click to inspect</span>
                <button
                  type="button"
                  className="action-btn import-btn mobile-filters-toggle-btn"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                >
                  {mobileFiltersOpen ? 'Hide Filters' : 'Filters'}
                </button>
              </div>

              <div className={`filters-bar ${mobileFiltersOpen ? 'mobile-expanded' : ''}`}>
                <input
                  type="text"
                  className="input-bubble search-input"
                  placeholder="Search name, ID, trait, effect..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
                <select
                  className="input-bubble rarity-select"
                  value={setFilter}
                  onChange={(e) => setSetFilter(e.target.value)}
                >
                  <option value="ALL">All Sets</option>
                  {availableSets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  className="input-bubble rarity-select"
                  value={rarityFilter}
                  onChange={(e) => setRarityFilter(e.target.value)}
                >
                  <option value="ALL">All Rarities</option>
                  {['C', 'U', 'R', 'SR', 'GR', 'CR', 'RR', 'ER', 'SPR', 'SSR'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <label className="locked-toggle-pill">
                  <input
                    type="checkbox"
                    checked={hideLocked}
                    onChange={(e) => setHideLocked(e.target.checked)}
                  />
                  Owned Alt-Arts Only
                </label>
              </div>
            </>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', fontWeight: 800 }}>
            Loading Deck &amp; Catalog...
          </div>
        ) : activeStep === 'SHOWCASE' ? (
          <div className="completed-deck-showcase">
            <div className="showcase-header-banner">
              <div>
                <h2 className="showcase-deck-title">{deckName}</h2>
                <div className="showcase-deck-subtitle">
                  {deckElement} • {(maneCard ? 1 : 0) + safeStoryIds.length + safeSceneIds.length + safeMainIds.length} Total Cards
                </div>
              </div>
            </div>

            {/* Mane & Story Row */}
            <div className="showcase-section">
              <h3 className="showcase-section-title">Mane Character &amp; Story Stages</h3>
              <div className="showcase-top-row">
                {maneCard && (
                  <div
                    className="stacked-deck-slot"
                    onClick={() => setInspectedCard(maneCard)}
                  >
                    <div className="card-copy-stack">
                      <img
                        src={maneCard.image_url || ''}
                        alt={maneCard.name}
                        className="stacked-copy-img layer-0"
                      />
                    </div>
                    <div className="diamond-count-wrapper">
                      <div className="diamond-badge">
                        <span>1</span>
                      </div>
                      <span className="diamond-copies-label">Mane</span>
                    </div>
                  </div>
                )}

                {groupedStories.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="stacked-deck-slot story-showcase-slot"
                    onClick={() => setInspectedCard(card)}
                  >
                    <div className="story-copy-stack">
                      {Array.from({ length: Math.min(4, count) }).map((_, i) => (
                        <img
                          key={i}
                          src={card.image_url || ''}
                          alt={card.name}
                          className={`stacked-story-img layer-${i}`}
                        />
                      ))}
                    </div>
                    <div className="diamond-count-wrapper">
                      <div className="diamond-badge">
                        <span>{count}</span>
                      </div>
                      <span className="diamond-copies-label">{card.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Scenes Section */}
            <div className="showcase-section">
              <h3 className="showcase-section-title">Scene Deck ({safeSceneIds.length})</h3>
              <div className="showcase-cards-grid">
                {groupedScenes.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="stacked-deck-slot"
                    onClick={() => setInspectedCard(card)}
                  >
                    <div className="card-copy-stack">
                      {Array.from({ length: Math.min(5, count) }).map((_, i) => (
                        <img
                          key={i}
                          src={card.image_url || ''}
                          alt={card.name}
                          className={`stacked-copy-img layer-${i}`}
                        />
                      ))}
                    </div>
                    <div className="diamond-count-wrapper">
                      <div className="diamond-badge">
                        <span>{count}</span>
                      </div>
                      <span className="diamond-copies-label">{card.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Main Deck Section */}
            <div className="showcase-section">
              <h3 className="showcase-section-title">Main Deck ({safeMainIds.length})</h3>
              <div className="showcase-cards-grid">
                {groupedMain.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="stacked-deck-slot"
                    onClick={() => setInspectedCard(card)}
                  >
                    <div className="card-copy-stack">
                      {Array.from({ length: Math.min(5, count) }).map((_, i) => (
                        <img
                          key={i}
                          src={card.image_url || ''}
                          alt={card.name}
                          className={`stacked-copy-img layer-${i}`}
                        />
                      ))}
                    </div>
                    <div className="diamond-count-wrapper">
                      <div className="diamond-badge">
                        <span>{count}</span>
                      </div>
                      <span className="diamond-copies-label">{card.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="card-grid">
            {filteredCatalog.map((card) => {
              const locked =
                isAltArtCard(card) && (ownedCounts.get(String(card.id).toUpperCase()) || 0) <= 0;

              return (
                <div
                  key={card.id}
                  className={`card-item ${locked ? 'locked' : ''}`}
                  onClick={() => {
                    if (!locked) handleAddCard(card);
                    else setInspectedCard(card);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setInspectedCard(card);
                  }}
                >
                  <img src={card.image_url || ''} alt={card.name} loading="lazy" />
                  {locked && <span className="lock-icon">🔒</span>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Panel: Deck Sidebar */}
      <div className="deck-panel-section">
        <div className={`decorated-element-banner ${elementClass}`}>
          <span>✨ {deckElement} Deck</span>
        </div>

        <div className="deck-name-container">
          <label className="deck-name-label">Deck Name</label>
          <input
            type="text"
            className="input-bubble deck-name-input"
            value={deckName}
            readOnly={isViewOnly}
            onChange={(e) => setDeckName(e.target.value)}
          />
        </div>

        {!isViewOnly && (
          <div className="deck-visibility-bar">
            <label className="visibility-switch">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              <span className="slider" />
            </label>
            <span className="visibility-label">
              {isPublic ? 'Public (Visible in Community)' : 'Private (Only You)'}
            </span>
          </div>
        )}

        <div className="deck-zones-container">
          {/* Mane Character */}
          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('MANE')}>
              <span>Mane Character ({maneCard ? 1 : 0}/1)</span>
              <span className="collapse-chevron">{collapsedZones.MANE ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.MANE &&
              (maneCard ? (
                <div
                  className="deck-row mane-row"
                  onClick={() => (!isViewOnly ? setManeCard(null) : setInspectedCard(maneCard))}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setInspectedCard(maneCard);
                  }}
                >
                  <span>
                    1x {maneCard.name} ({maneCard.id})
                  </span>
                  {!isViewOnly && <span className="remove-tag">✕</span>}
                </div>
              ) : (
                <div className="empty-zone">Select a Mane Character</div>
              ))}
          </div>

          {/* Story Deck */}
          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('STORY')}>
              <span>Story Deck ({safeStoryIds.length}/4)</span>
              <span className="collapse-chevron">{collapsedZones.STORY ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.STORY &&
              (groupedStories.length > 0 ? (
                groupedStories.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="deck-row"
                    onClick={() =>
                      !isViewOnly ? handleRemoveOneId('STORY', card.id) : setInspectedCard(card)
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setInspectedCard(card);
                    }}
                  >
                    <span>
                      {count}x {card.name} ({card.id})
                    </span>
                    {!isViewOnly && <span className="remove-tag">−</span>}
                  </div>
                ))
              ) : (
                <div className="empty-zone">No Story cards added</div>
              ))}
          </div>

          {/* Scene Deck */}
          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('SCENE')}>
              <span>Scene Deck ({safeSceneIds.length}/15)</span>
              <span className="collapse-chevron">{collapsedZones.SCENE ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.SCENE &&
              (groupedScenes.length > 0 ? (
                groupedScenes.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="deck-row"
                    onClick={() =>
                      !isViewOnly ? handleRemoveOneId('SCENE', card.id) : setInspectedCard(card)
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setInspectedCard(card);
                    }}
                  >
                    <span>
                      {count}x {card.name} ({card.id})
                    </span>
                    {!isViewOnly && <span className="remove-tag">−</span>}
                  </div>
                ))
              ) : (
                <div className="empty-zone">No Scene cards added</div>
              ))}
          </div>

          {/* Main Deck */}
          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('MAIN')}>
              <span>Main Deck ({safeMainIds.length}/50)</span>
              <span className="collapse-chevron">{collapsedZones.MAIN ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.MAIN &&
              (groupedMain.length > 0 ? (
                groupedMain.map(({ card, count }) => (
                  <div
                    key={card.id}
                    className="deck-row"
                    onClick={() =>
                      !isViewOnly ? handleRemoveOneId('MAIN', card.id) : setInspectedCard(card)
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setInspectedCard(card);
                    }}
                  >
                    <span>
                      {count}x {card.name} ({card.id})
                    </span>
                    {!isViewOnly && <span className="remove-tag">−</span>}
                  </div>
                ))
              ) : (
                <div className="empty-zone">No Main Deck cards added</div>
              ))}
          </div>
        </div>

        <div className="deck-actions-bar">
          {!isViewOnly && (
            <>
              <button
                type="button"
                className="action-btn save-btn"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="action-btn import-btn"
                onClick={() => setShowImportModal(true)}
              >
                Import
              </button>
              <button
                type="button"
                className="action-btn clear-btn"
                onClick={() => {
                  setManeCard(null);
                  setStoryIds([]);
                  setSceneIds([]);
                  setMainIds([]);
                }}
              >
                Clear
              </button>
            </>
          )}
          <button type="button" className="action-btn export-btn" onClick={handleExport}>
            Export
          </button>
        </div>
      </div>

      {/* Card Inspector Modal */}
      {inspectedCard && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setInspectedCard(null)}
        >
          <div
            className={`inspector-modal ${
              classifyCard(inspectedCard) === 'STORY' ? 'story-landscape-modal' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="inspector-close-btn"
              onClick={() => setInspectedCard(null)}
            >
              ✕
            </button>
            <div
              className={`inspector-image-container ${
                classifyCard(inspectedCard) === 'STORY' ? 'story-landscape-box' : ''
              }`}
            >
              <img src={inspectedCard.image_url || ''} alt={inspectedCard.name} />
            </div>
            <div className="inspector-data-panel">
              <div className="inspector-header">
                <h2>{inspectedCard.name}</h2>
                <span className="cost-badge">Cost {inspectedCard.cost ?? 0}</span>
              </div>
              <p>
                <strong>ID:</strong> {inspectedCard.id} • <strong>Type:</strong>{' '}
                {inspectedCard.card_type}
              </p>
              {inspectedCard.element && (
                <p>
                  <strong>Element:</strong> {inspectedCard.element}
                </p>
              )}
              {inspectedCard.traits && (
                <p>
                  <strong>Traits:</strong> {inspectedCard.traits}
                </p>
              )}
              {inspectedCard.effect_text && (
                <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                  {inspectedCard.effect_text}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Import Modal */}
      {showImportModal && !isViewOnly && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setShowImportModal(false)}
        >
          <div className="crop-modal-container" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Import Deck List</h3>
            <textarea
              className="input-bubble"
              rows={10}
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder={`1 BP01-RR01\n3 BP01-C01`}
              style={{ width: '100%', marginBottom: '14px' }}
            />
            <div className="deck-actions-bar">
              <button type="button" className="action-btn save-btn" onClick={handleImport}>
                Import
              </button>
              <button
                type="button"
                className="action-btn clear-btn"
                onClick={() => setShowImportModal(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DeckBuilder;