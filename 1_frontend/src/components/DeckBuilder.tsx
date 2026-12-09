import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '../config';
import { invalidateTabCache } from '../utils/tabCache';
import {
  FILTERABLE_RARITIES,
  formatDisplayCardId,
  formatDisplayCardType,
  formatRarityBadge,
  getRarityName,
  isShiningCard,
} from '../utils/cardTaxonomy';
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
  onDirtyChange?: (dirty: boolean) => void;
  registerSaveHandler?: (handler: (() => Promise<boolean>) | null) => void;
}

type BuilderStep = 'MANE' | 'SCENE' | 'STORY' | 'MAIN' | 'SHOWCASE';

interface StorySetGroup {
  key: string;
  title: string;
  cards: Card[];
}

const EVERYDAY_SCENE_IDS = new Set([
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
  'GR-EV01', 'GR-EV02', 'GR-EV03',
]);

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
  if (type === 'scene' || id.includes('-ER') || id.includes('-EV')) return 'SCENE';
  return 'MAIN';
}

function isEverydayCard(card: Card): boolean {
  const id = String(card.id || '').trim().toUpperCase();
  const el = String(card.element || '').trim().toLowerCase();
  const traits = String(card.traits || '').trim().toLowerCase();
  return (
    EVERYDAY_SCENE_IDS.has(id) ||
    el === 'everyday' ||
    traits.includes('everyday') ||
    /everyday/i.test(card.name || '') ||
    /-EV/i.test(id)
  );
}

function canonicalCardId(id: string): string {
  return String(id || '')
    .replace(/^※/, '')
    .replace(/-S$/i, '')
    .toUpperCase();
}

function isFreePoolCard(card: Card): boolean {
  if (isShiningCard(card)) return false;
  const type = String(card.card_type || '').trim().toLowerCase();
  if (type === 'scene' || type === 'item' || type === 'event') return true;

  const id = String(card.id || '').toUpperCase();
  const setCode = String(card.set_code || '').toUpperCase();
  if (/^SD/i.test(id) || /^SD/i.test(setCode)) return true;

  const rarity = String(card.rarity || 'C').toUpperCase();
  if (['C', 'U', 'R', 'SPR', 'ER'].includes(rarity)) return true;

  if (isEverydayCard(card)) return true;
  return false;
}

function resolveImportedCardId(rawId: string, cardMap: Map<string, Card>): Card | undefined {
  const cleaned = rawId.trim().toUpperCase().replace(/[()[\]]/g, '');
  if (!cleaned) return undefined;

  const shining = cleaned.startsWith('※') || cleaned.endsWith('-S');
  const coreId = cleaned.replace(/^※+/, '').replace(/-S$/i, '');
  const candidates: string[] = [];

  if (shining) {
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

function getStoryGroupKey(card: Card): { key: string; title: string } {
  const rawName = String(card.name || '').trim();
  const baseTitle = rawName.split(/\s+[-–]\s+/)[0].trim() || rawName;
  const setCode = String(card.set_code || '').toUpperCase();
  const shiningTag = isShiningCard(card) ? ' (Shining)' : '';
  return {
    key: `${setCode}::${baseTitle.toLowerCase()}::${isShiningCard(card) ? 'S' : 'N'}`,
    title: `${baseTitle}${shiningTag}`,
  };
}

export default function DeckBuilder({
  deckId,
  mode,
  onClose,
  onDirtyChange,
  registerSaveHandler,
}: DeckBuilderProps) {
  const [activeMode, setActiveMode] = useState<BuilderMode>(mode);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(
    mode === 'COPY' ? null : deckId
  );
  const isViewOnly = activeMode === 'VIEW';

  // Guided vs Free Mode
  const [isGuidedMode, setIsGuidedMode] = useState<boolean>(mode === 'CREATE');

  const [catalog, setCatalog] = useState<Card[]>([]);
  const [ownedCounts, setOwnedCounts] = useState(() => new Map<string, number>());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Deck state
  const [deckName, setDeckName] = useState<string>('My Sparkle Deck');
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [maneCard, setManeCard] = useState<Card | null>(null);
  const [storyIds, setStoryIds] = useState<string[]>([]);
  const [sceneIds, setSceneIds] = useState<string[]>([]);
  const [mainIds, setMainIds] = useState<string[]>([]);
  const [bannerUrl, setBannerUrl] = useState<string>('');
  const [bannerCrop, setBannerCrop] = useState<string>('50% 25%');
  const [bannerZoom, setBannerZoom] = useState<number>(100);

  // Unsaved tracking
  const initialSnapshotRef = useRef<string>('');
  const [showUnsavedModal, setShowUnsavedModal] = useState<boolean>(false);

  // Navigation & Filters
  const [activeStep, setActiveStep] = useState<BuilderStep>(
    mode === 'VIEW' ? 'SHOWCASE' : 'MANE'
  );
  const [searchText, setSearchText] = useState<string>('');
  const [setFilter, setSetFilter] = useState<string>('ALL');
  const [rarityFilter, setRarityFilter] = useState<string>('ALL');
  const [mainTypeFilter, setMainTypeFilter] = useState<'ALL' | 'CHARACTER' | 'EVENT' | 'ITEM'>('ALL');
  const [hideLocked, setHideLocked] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  // Collapsible deck zones
  const [collapsedZones, setCollapsedZones] = useState<Record<string, boolean>>({});

  // Inspector & Modals
  const [inspectedCard, setInspectedCard] = useState<Card | null>(null);
  const [inspectedStoryGroup, setInspectedStoryGroup] = useState<Card[] | null>(null);
  const [inspectedStoryIndex, setInspectedStoryIndex] = useState<number>(0);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importInput, setImportInput] = useState<string>('');
  const [showExportModal, setShowExportModal] = useState<boolean>(false);

  const buildSnapshotString = useCallback(
    (params: {
      name: string;
      pub: boolean;
      maneId: string | null;
      stories: string[];
      scenes: string[];
      main: string[];
    }) =>
      JSON.stringify({
        name: params.name.trim(),
        pub: params.pub,
        maneId: params.maneId || '',
        stories: params.stories,
        scenes: params.scenes,
        main: params.main,
      }),
    []
  );

  useEffect(() => {
    setActiveMode(mode);
    setActiveDeckId(mode === 'COPY' ? null : deckId);
    setIsGuidedMode(mode === 'CREATE');
    setActiveStep(mode === 'VIEW' ? 'SHOWCASE' : 'MANE');
    if (mode === 'CREATE' || mode === 'COPY') {
      setIsPublic(false);
    }
  }, [deckId, mode]);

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

            const loadedName =
              mode === 'COPY'
                ? `${deckData.name || 'Deck'} (Copy)`
                : deckData.name || 'Untitled Deck';
            const loadedPublic = mode === 'EDIT' ? Boolean(deckData.is_public) : false;
            const loadedStories = toSafeStringArray(deckData.story_deck);
            const loadedScenes = toSafeStringArray(deckData.scene_deck);
            const loadedMain = toSafeStringArray(deckData.main_deck);

            setDeckName(loadedName);
            setIsPublic(loadedPublic);
            setManeCard(resolvedMane);
            setStoryIds(loadedStories);
            setSceneIds(loadedScenes);
            setMainIds(loadedMain);
            setBannerUrl(
              deckData.deck_banner_url ||
                deckData.mane_image_url ||
                resolvedMane?.image_url ||
                ''
            );
            setBannerCrop(deckData.banner_crop_position || '50% 25%');
            setBannerZoom(Number(deckData.banner_zoom || 100));

            initialSnapshotRef.current =
              mode === 'COPY'
                ? '__UNSAVED_COPY__'
                : buildSnapshotString({
                    name: loadedName,
                    pub: loadedPublic,
                    maneId: resolvedMane?.id || null,
                    stories: loadedStories,
                    scenes: loadedScenes,
                    main: loadedMain,
                  });

            if (mode === 'VIEW') {
              setActiveStep('SHOWCASE');
            }
          }
        } else {
          initialSnapshotRef.current = buildSnapshotString({
            name: 'My Sparkle Deck',
            pub: false,
            maneId: null,
            stories: [],
            scenes: [],
            main: [],
          });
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
  }, [deckId, mode, buildSnapshotString]);

  const cardMap = useMemo(() => {
    const m = new Map<string, Card>();
    for (const c of catalog) {
      m.set(String(c.id).toUpperCase(), c);
      if (c.card_number) {
        m.set(String(c.card_number).toUpperCase(), c);
      }
    }
    return m;
  }, [catalog]);

  const safeStoryIds = Array.isArray(storyIds) ? storyIds : [];
  const safeSceneIds = Array.isArray(sceneIds) ? sceneIds : [];
  const safeMainIds = Array.isArray(mainIds) ? mainIds : [];

  const isDirty = useMemo(() => {
    if (loading || isViewOnly) return false;
    const currentSnap = buildSnapshotString({
      name: deckName,
      pub: isPublic,
      maneId: maneCard?.id || null,
      stories: safeStoryIds,
      scenes: safeSceneIds,
      main: safeMainIds,
    });
    return initialSnapshotRef.current !== '' && currentSnap !== initialSnapshotRef.current;
  }, [
    loading,
    isViewOnly,
    deckName,
    isPublic,
    maneCard,
    safeStoryIds,
    safeSceneIds,
    safeMainIds,
    buildSnapshotString,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  function isCardLocked(card: Card): boolean {
    if (isFreePoolCard(card)) return false;
    const owned = ownedCounts.get(String(card.id).toUpperCase()) || 0;
    return owned <= 0;
  }

  const availableSets = useMemo(() => {
    const sets = new Set<string>();
    for (const c of catalog) {
      if (c.set_code) sets.add(String(c.set_code).toUpperCase());
    }
    return Array.from(sets).sort();
  }, [catalog]);

  const deckElement = (maneCard?.element || 'Unaligned').trim();
  const elementClass = deckElement.toLowerCase();

  // Group Story cards into 4-card sets for Guided & Free building
  const storySets = useMemo<StorySetGroup[]>(() => {
    const groups = new Map<string, StorySetGroup>();
    const q = searchText.trim().toLowerCase();

    for (const card of catalog) {
      if (classifyCard(card) !== 'STORY') continue;
      if (setFilter !== 'ALL' && String(card.set_code || '').toUpperCase() !== setFilter) continue;
      if (rarityFilter === 'SHINING' && !isShiningCard(card)) continue;
      if (
        rarityFilter !== 'ALL' &&
        rarityFilter !== 'SHINING' &&
        String(card.rarity || '').toUpperCase() !== rarityFilter
      ) {
        continue;
      }
      if (hideLocked && isCardLocked(card)) continue;

      if (q) {
        const hay = `${card.id} ${formatDisplayCardId(card.id)} ${card.name} ${
          card.effect_text || ''
        }`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const { key, title } = getStoryGroupKey(card);
      const existing = groups.get(key);
      if (existing) {
        existing.cards.push(card);
      } else {
        groups.set(key, { key, title, cards: [card] });
      }
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        cards: g.cards.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [catalog, searchText, setFilter, rarityFilter, hideLocked, ownedCounts]);

  const filteredCatalog = useMemo(() => {
    if (activeStep === 'SHOWCASE' || activeStep === 'STORY') return [];
    const q = searchText.trim().toLowerCase();

    return catalog.filter((card) => {
      if (classifyCard(card) !== activeStep) return false;
      if (String(card.card_type || '').toLowerCase() === 'token') return false;

      if (setFilter !== 'ALL' && String(card.set_code || '').toUpperCase() !== setFilter) {
        return false;
      }
      if (rarityFilter === 'SHINING') {
        if (!isShiningCard(card)) return false;
      } else if (
        rarityFilter !== 'ALL' &&
        String(card.rarity || '').toUpperCase() !== rarityFilter
      ) {
        return false;
      }

      // Guided Mode filters Scenes and Main Deck to Main Character's attribute + Everyday.
      // Free Mode (isGuidedMode === false) exposes ALL cards of the selected category.
      if (isGuidedMode && maneCard?.element && (activeStep === 'MAIN' || activeStep === 'SCENE')) {
        if (!isEverydayCard(card)) {
          const cardEl = String(card.element || '').trim().toLowerCase();
          if (cardEl !== String(maneCard.element).trim().toLowerCase()) {
            return false;
          }
        }
      }

      if (activeStep === 'MAIN' && mainTypeFilter !== 'ALL') {
        const t = String(card.card_type || '').toLowerCase();
        if (mainTypeFilter === 'CHARACTER' && !t.includes('character')) return false;
        if (mainTypeFilter === 'EVENT' && t !== 'event') return false;
        if (mainTypeFilter === 'ITEM' && t !== 'item') return false;
      }

      if (hideLocked && isCardLocked(card)) return false;

      if (q) {
        const hay = `${card.id} ${formatDisplayCardId(card.id)} ${card.name} ${
          card.traits || ''
        } ${card.effect_text || ''}`.toLowerCase();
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
    mainTypeFilter,
    maneCard,
    isGuidedMode,
    hideLocked,
    ownedCounts,
  ]);

  function countCopiesInDeck(card: Card): number {
    const targetCanonical = canonicalCardId(card.id);
    const allIds = [...safeStoryIds, ...safeSceneIds, ...safeMainIds];

    return allIds.filter((id) => {
      if (isEverydayCard(card)) return String(id).toUpperCase() === String(card.id).toUpperCase();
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
      if (isGuidedMode) {
        setActiveStep('SCENE');
      }
      return;
    }

    if (bucket === 'SCENE') {
      if (safeSceneIds.length >= 15) return;
      if (!isEverydayCard(card) && countCopiesInDeck(card) >= 4) return;
      const nextLen = safeSceneIds.length + 1;
      setSceneIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
      if (isGuidedMode && nextLen >= 15) {
        setActiveStep('STORY');
      }
      return;
    }

    if (bucket === 'STORY') {
      if (safeStoryIds.length >= 4) return;
      if (safeStoryIds.some((id) => canonicalCardId(id) === canonicalCardId(card.id))) return;
      setStoryIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
      return;
    }

    if (safeMainIds.length >= 50) return;
    if (!isEverydayCard(card) && countCopiesInDeck(card) >= 4) return;
    setMainIds((prev) => [...(Array.isArray(prev) ? prev : []), card.id]);
  }

  function handleSelectStorySet(group: StorySetGroup) {
    if (isViewOnly) return;
    const nextIds = group.cards.slice(0, 4).map((c) => c.id);
    setStoryIds(nextIds);
    if (isGuidedMode && nextIds.length === 4) {
      setActiveStep('MAIN');
    }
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

  function groupZoneIds(ids: string[]): Array<{ card: Card; count: number; isWishlist: boolean }> {
    const grouped = new Map<string, { card: Card; count: number; isWishlist: boolean }>();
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
      grouped.set(key, {
        card,
        count: (prev?.count || 0) + 1,
        isWishlist: isCardLocked(card),
      });
    }
    return Array.from(grouped.values());
  }

  const groupedStories = useMemo(() => groupZoneIds(safeStoryIds), [safeStoryIds, cardMap, ownedCounts]);
  const groupedScenes = useMemo(() => groupZoneIds(safeSceneIds), [safeSceneIds, cardMap, ownedCounts]);
  const groupedMain = useMemo(() => groupZoneIds(safeMainIds), [safeMainIds, cardMap, ownedCounts]);

  const wishlistCount = useMemo(() => {
    let total = maneCard && isCardLocked(maneCard) ? 1 : 0;
    for (const g of [...groupedStories, ...groupedScenes, ...groupedMain]) {
      if (g.isWishlist) total += g.count;
    }
    return total;
  }, [maneCard, groupedStories, groupedScenes, groupedMain, ownedCounts]);

  // Real-time deck legality (70-card structure + copy caps + owned cards) & Draft evaluation
  const deckValidation = useMemo(() => {
    const issues: string[] = [];
    if (!maneCard) issues.push('Missing Main Character (0/1)');
    if (safeSceneIds.length !== 15) issues.push(`Scenes ${safeSceneIds.length}/15`);
    if (safeStoryIds.length !== 4) issues.push(`Story ${safeStoryIds.length}/4`);
    if (safeMainIds.length !== 50) issues.push(`Main Deck ${safeMainIds.length}/50`);
    if (wishlistCount > 0) issues.push(`${wishlistCount} uncollected Wishlist card(s)`);

    return {
      isValid: issues.length === 0,
      isDraft: issues.length > 0,
      issues,
    };
  }, [maneCard, safeSceneIds, safeStoryIds, safeMainIds, wishlistCount]);

  // Main Deck ratio breakdown for Guided Mode
  const mainRatioStats = useMemo(() => {
    let characters = 0;
    let events = 0;
    let items = 0;
    for (const { card, count } of groupedMain) {
      const t = String(card.card_type || '').toLowerCase();
      if (t === 'event') events += count;
      else if (t === 'item') items += count;
      else characters += count;
    }
    return { characters, events, items };
  }, [groupedMain]);

  // PonyRec-compatible decklist string
  const ponyRecExportText = useMemo(() => {
    const lines: string[] = [];
    if (maneCard) lines.push(`1x ${formatDisplayCardId(maneCard.id)}`);
    for (const g of groupedStories) lines.push(`${g.count}x ${formatDisplayCardId(g.card.id)}`);
    for (const g of groupedScenes) lines.push(`${g.count}x ${formatDisplayCardId(g.card.id)}`);
    for (const g of groupedMain) lines.push(`${g.count}x ${formatDisplayCardId(g.card.id)}`);
    return lines.join('\n');
  }, [maneCard, groupedStories, groupedScenes, groupedMain]);

  function handleCopyExportText() {
    navigator.clipboard?.writeText(ponyRecExportText);
    alert('PonyRec deck list copied to clipboard!');
  }

  function handleCopyDeckForEdit() {
    setActiveMode('COPY');
    setActiveDeckId(null);
    setDeckName((prev) => (prev.endsWith('(Copy)') ? prev : `${prev} (Copy)`));
    setIsPublic(false);
    setIsGuidedMode(false);
    setActiveStep('MAIN');
  }

  function handleImport() {
    if (isViewOnly) return;
    const lines = importInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => {
        if (!l || l.startsWith('#') || l.startsWith('//')) return false;
        if (/^(?:main\s*deck|scene\s*deck|story\s*(?:deck|area)?|mane(?:\s*character)?|side\s*deck)\s*:?$/i.test(l)) {
          return false;
        }
        return true;
      });

    if (lines.length === 0) {
      alert('Paste a deck list first.');
      return;
    }

    let nextMane: Card | null = maneCard;
    const nextStories: string[] = [];
    const nextScenes: string[] = [];
    const nextMain: string[] = [];
    const missingIds: string[] = [];
    let importedWishlistCards = 0;

    for (const line of lines) {
      const normalizedLine = line.replace(/^[-*•]\s*/, '').trim();
      const prefixQtyMatch = normalizedLine.match(
        /^(\d+)\s*[xX×]?\s+([※]?[A-Za-z0-9-]+)(?:\s+.*)?$/
      );
      const suffixQtyMatch = normalizedLine.match(
        /^([※]?[A-Za-z0-9-]+)\s*[xX×]?\s*(\d+)$/
      );
      const singleIdMatch = normalizedLine.match(/^([※]?[A-Za-z0-9-]+)(?:\s+.*)?$/);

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

      const found = resolveImportedCardId(rawCardId, cardMap);
      if (!found) {
        if (!missingIds.includes(rawCardId)) missingIds.push(rawCardId);
        continue;
      }

      const locked = isCardLocked(found);
      const bucket = classifyCard(found);

      if (bucket === 'MANE') {
        nextMane = found;
        if (locked) importedWishlistCards += 1;
      } else if (bucket === 'STORY') {
        if (nextStories.length < 4 && !nextStories.includes(found.id)) {
          nextStories.push(found.id);
          if (locked) importedWishlistCards += 1;
        }
      } else if (bucket === 'SCENE') {
        const limit = isEverydayCard(found) ? qty : Math.min(4, qty);
        for (let i = 0; i < limit && nextScenes.length < 15; i++) {
          nextScenes.push(found.id);
          if (locked) importedWishlistCards += 1;
        }
      } else {
        const limit = isEverydayCard(found) ? qty : Math.min(4, qty);
        for (let i = 0; i < limit && nextMain.length < 50; i++) {
          nextMain.push(found.id);
          if (locked) importedWishlistCards += 1;
        }
      }
    }

    setManeCard(nextMane);
    if (nextStories.length > 0) setStoryIds(nextStories);
    if (nextScenes.length > 0) setSceneIds(nextScenes);
    if (nextMain.length > 0) setMainIds(nextMain);
    setShowImportModal(false);
    setImportInput('');

    const notes: string[] = ['Deck imported!'];
    if (importedWishlistCards > 0) {
      notes.push(
        `${importedWishlistCards} locked card(s) added as Wishlist (🔒) — saved as a Draft until unlocked.`
      );
    }
    if (missingIds.length > 0) {
      notes.push(`Unrecognized IDs skipped: ${missingIds.join(', ')}`);
    }
    alert(notes.join('\n'));
  }

  const performSave = useCallback(
    async (closeAfterSave: boolean): Promise<boolean> => {
      if (isViewOnly) return true;
      if (!maneCard) {
        alert('Please select a Main Character first before saving (even for a Draft).');
        return false;
      }

      setSaving(true);
      try {
        const token = localStorage.getItem('token');
        const isUpdate =
          activeMode === 'EDIT' &&
          Boolean(activeDeckId) &&
          !String(activeDeckId).startsWith('starter-');
        const url = isUpdate
          ? `${API_BASE_URL}/api/decks/${encodeURIComponent(activeDeckId!)}`
          : `${API_BASE_URL}/api/decks`;

        const savingAsDraft = deckValidation.isDraft;
        const effectivePublic = savingAsDraft ? false : isPublic;

        const res = await fetch(url, {
          method: isUpdate ? 'PUT' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            name: deckName.trim() || 'My Sparkle Deck',
            is_public: effectivePublic,
            is_draft: savingAsDraft,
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

        initialSnapshotRef.current = buildSnapshotString({
          name: deckName,
          pub: effectivePublic,
          maneId: maneCard.id,
          stories: safeStoryIds,
          scenes: safeSceneIds,
          main: safeMainIds,
        });
        onDirtyChange?.(false);

        invalidateTabCache('decks:stable');
        invalidateTabCache('decks:list');
        invalidateTabCache('decks:community');

        if (savingAsDraft) {
          alert(
            `Saved as a 📝 Draft Deck (${deckValidation.issues.join(' • ')}). Complete all 70 cards and unlock any Wishlist cards to mark it Valid!`
          );
        } else {
          alert('✅ Valid Deck saved!');
        }

        if (closeAfterSave) {
          onClose();
        }
        return true;
      } catch (err: any) {
        alert(err?.message || 'Error saving deck.');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [
      isViewOnly,
      maneCard,
      activeMode,
      activeDeckId,
      deckValidation,
      isPublic,
      deckName,
      bannerUrl,
      bannerCrop,
      bannerZoom,
      safeStoryIds,
      safeSceneIds,
      safeMainIds,
      buildSnapshotString,
      onDirtyChange,
      onClose,
    ]
  );

  useEffect(() => {
    registerSaveHandler?.(() => performSave(false));
    return () => registerSaveHandler?.(null);
  }, [registerSaveHandler, performSave]);

  const handleRequestClose = () => {
    if (!isViewOnly && isDirty) {
      setShowUnsavedModal(true);
      return;
    }
    onClose();
  };

  const openStoryInspector = (cards: Card[], startIndex = 0) => {
    setInspectedStoryGroup(cards);
    setInspectedStoryIndex(startIndex);
    setInspectedCard(cards[startIndex] || null);
  };

  const closeInspector = () => {
    setInspectedCard(null);
    setInspectedStoryGroup(null);
    setInspectedStoryIndex(0);
  };

  const toggleZone = (zone: string) =>
    setCollapsedZones((prev) => ({ ...prev, [zone]: !prev[zone] }));

  const totalDeckCards =
    (maneCard ? 1 : 0) + safeStoryIds.length + safeSceneIds.length + safeMainIds.length;

  return (
    <div className="deck-builder-container">
      {/* Left Section: Catalog or Full Deck Showcase */}
      <div className="card-library-section">
        <div className="library-sticky-header">
          {/* Live Valid Deck / Draft Status Banner */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '8px 14px',
              marginBottom: '10px',
              borderRadius: '14px',
              fontSize: '12.5px',
              fontWeight: 900,
              background: deckValidation.isValid
                ? 'rgba(16, 185, 129, 0.18)'
                : 'rgba(245, 158, 11, 0.16)',
              border: deckValidation.isValid
                ? '1.5px solid #34d399'
                : '1.5px solid #fbbf24',
              color: deckValidation.isValid ? '#6ee7b7' : '#fde68a',
            }}
          >
            <span>
              {deckValidation.isValid
                ? `✅ Valid Deck (${totalDeckCards}/70) — Ready for Matchmaking!`
                : `📝 Draft Deck (${totalDeckCards}/70) — ${deckValidation.issues.join(' • ')}`}
            </span>
            {!isViewOnly && isDirty && (
              <span style={{ color: '#fda4af', fontSize: '11.5px' }}>● Unsaved Changes</span>
            )}
          </div>

          <div className="phase-tracker">
            <button type="button" className="phase-btn" onClick={handleRequestClose}>
              ← Stable
            </button>
            {!isViewOnly && (
              <>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'MANE' ? 'active' : ''}`}
                  onClick={() => setActiveStep('MANE')}
                >
                  1. Main Char ({maneCard ? 1 : 0}/1)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'SCENE' ? 'active' : ''}`}
                  disabled={isGuidedMode && !maneCard}
                  onClick={() => setActiveStep('SCENE')}
                >
                  2. Scenes ({safeSceneIds.length}/15)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'STORY' ? 'active' : ''}`}
                  disabled={isGuidedMode && !maneCard}
                  onClick={() => setActiveStep('STORY')}
                >
                  3. Story Set ({safeStoryIds.length}/4)
                </button>
                <button
                  type="button"
                  className={`phase-btn ${activeStep === 'MAIN' ? 'active' : ''}`}
                  disabled={isGuidedMode && !maneCard}
                  onClick={() => setActiveStep('MAIN')}
                >
                  4. Main Deck ({safeMainIds.length}/50)
                </button>
              </>
            )}
            <button
              type="button"
              className={`phase-btn showcase-tab-btn ${activeStep === 'SHOWCASE' ? 'active' : ''}`}
              onClick={() => setActiveStep('SHOWCASE')}
            >
              ✨ Showcase ({totalDeckCards})
            </button>
          </div>

          {!isViewOnly && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                marginTop: '10px',
              }}
            >
              <label className="locked-toggle-pill" style={{ padding: '6px 12px' }}>
                <input
                  type="checkbox"
                  checked={isGuidedMode}
                  onChange={(e) => setIsGuidedMode(e.target.checked)}
                />
                {isGuidedMode ? '🧭 Guided Builder: ON' : '🛠️ Free Mode: ON (All Cards Exposed)'}
              </label>

              {isGuidedMode && activeStep === 'MAIN' && (
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 800,
                    color: 'var(--ui-highlight)',
                    display: 'flex',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>
                    Suggested Ratio → Characters: {mainRatioStats.characters} (30–34)
                  </span>
                  <span>Events: {mainRatioStats.events} (10–12)</span>
                  <span>Items: {mainRatioStats.items} (4–8)</span>
                </div>
              )}

              {isGuidedMode && activeStep === 'SCENE' && maneCard && (
                <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--ui-highlight)' }}>
                  Showing {maneCard.element} + Everyday Scenes (∞ copies up to 15)
                </span>
              )}

              {!isGuidedMode && activeStep !== 'SHOWCASE' && (
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#93c5fd' }}>
                  Free Mode: Showing all {activeStep.toLowerCase()} cards across every element
                </span>
              )}

              {isGuidedMode && activeStep === 'STORY' && (
                <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--ui-highlight)' }}>
                  Click any 4-card Story stack to load all 4 stages at once
                </span>
              )}
            </div>
          )}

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
                  placeholder="Search name, ID, keyword, ability..."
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
                  {FILTERABLE_RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {r} ({getRarityName(r)})
                    </option>
                  ))}
                  <option value="SHINING">※ Shining Cards</option>
                </select>
                {activeStep === 'MAIN' && (
                  <select
                    className="input-bubble rarity-select"
                    value={mainTypeFilter}
                    onChange={(e) => setMainTypeFilter(e.target.value as any)}
                  >
                    <option value="ALL">All Types</option>
                    <option value="CHARACTER">Characters</option>
                    <option value="EVENT">Events</option>
                    <option value="ITEM">Items</option>
                  </select>
                )}
                <label className="locked-toggle-pill">
                  <input
                    type="checkbox"
                    checked={hideLocked}
                    onChange={(e) => setHideLocked(e.target.checked)}
                  />
                  Owned Only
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
                  {deckElement} • {totalDeckCards}/70 Total Cards
                  {deckValidation.isValid
                    ? ' • ✅ Valid Deck'
                    : ` • 📝 Draft (${deckValidation.issues.join(' • ')})`}
                </div>
              </div>
            </div>

            <div className="showcase-section">
              <h3 className="showcase-section-title">Main Character &amp; Story Stages</h3>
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
                      <span className="diamond-copies-label">
                        {isCardLocked(maneCard) ? '🔒 ' : ''}Main Character
                      </span>
                    </div>
                  </div>
                )}

                {groupedStories.map(({ card, count, isWishlist }) => (
                  <div
                    key={card.id}
                    className="stacked-deck-slot story-showcase-slot"
                    onClick={() =>
                      openStoryInspector(
                        groupedStories.map((g) => g.card),
                        groupedStories.findIndex((g) => g.card.id === card.id)
                      )
                    }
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
                      <span className="diamond-copies-label">
                        {isWishlist ? '🔒 ' : ''}{card.name}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="showcase-section">
              <h3 className="showcase-section-title">Scene Deck ({safeSceneIds.length})</h3>
              <div className="showcase-cards-grid">
                {groupedScenes.map(({ card, count, isWishlist }) => (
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
                      <span className="diamond-copies-label">
                        {isWishlist ? '🔒 ' : ''}{card.name}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="showcase-section">
              <h3 className="showcase-section-title">Main Deck ({safeMainIds.length})</h3>
              <div className="showcase-cards-grid">
                {groupedMain.map(({ card, count, isWishlist }) => (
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
                      <span className="diamond-copies-label">
                        {isWishlist ? '🔒 ' : ''}{card.name}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : activeStep === 'STORY' ? (
          <div className="card-grid">
            {storySets.map((group) => {
              const locked = group.cards.some((c) => isCardLocked(c));
              return (
                <div
                  key={group.key}
                  className={`story-stack ${locked ? 'locked' : ''}`}
                  onClick={() => handleSelectStorySet(group)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openStoryInspector(group.cards, 0);
                  }}
                >
                  {group.cards.slice(0, 4).map((c) => (
                    <img
                      key={c.id}
                      src={c.image_url || ''}
                      alt={c.name}
                      className="story-card-layer"
                      loading="lazy"
                    />
                  ))}
                  {locked && <span className="lock-icon">🔒</span>}
                  <div className="story-stack-label">
                    {group.title} ({group.cards.length} Stages)
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card-grid">
            {filteredCatalog.map((card) => {
              const locked = isCardLocked(card);
              const everyday = isEverydayCard(card);

              return (
                <div
                  key={card.id}
                  className={`card-item ${locked ? 'locked' : ''}`}
                  onClick={() => handleAddCard(card)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setInspectedCard(card);
                  }}
                  title={
                    locked
                      ? `${card.name} (Locked — clicking adds as Wishlist Draft card)`
                      : everyday
                      ? `${card.name} (${formatDisplayCardId(card.id)} — Everyday: ∞ copies up to 15)`
                      : `${card.name} (${formatDisplayCardId(card.id)})`
                  }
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

        {wishlistCount > 0 && (
          <div
            style={{
              fontSize: '12px',
              fontWeight: 800,
              color: '#fda4af',
              marginBottom: '10px',
              padding: '6px 10px',
              borderRadius: '10px',
              background: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(253, 164, 175, 0.4)',
            }}
          >
            🔒 {wishlistCount} Wishlist card(s) — saved as a Draft until unlocked!
          </div>
        )}

        {!isViewOnly && (
          <div className="deck-visibility-bar">
            <label className="visibility-switch">
              <input
                type="checkbox"
                checked={!deckValidation.isDraft && isPublic}
                disabled={deckValidation.isDraft}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              <span className="slider" />
            </label>
            <span className="visibility-label">
              {deckValidation.isDraft
                ? 'Private Draft (Complete 70 valid cards to publish)'
                : isPublic
                ? 'Public (Visible in Community)'
                : 'Private (Only You)'}
            </span>
          </div>
        )}

        <div className="deck-zones-container">
          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('MANE')}>
              <span>Main Character ({maneCard ? 1 : 0}/1)</span>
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
                    {isCardLocked(maneCard) ? '🔒 ' : ''}1x {maneCard.name} (
                    {formatDisplayCardId(maneCard.id)})
                  </span>
                  {!isViewOnly && <span className="remove-tag">✕</span>}
                </div>
              ) : (
                <div className="empty-zone">Select a Main Character</div>
              ))}
          </div>

          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('SCENE')}>
              <span>Scene Deck ({safeSceneIds.length}/15)</span>
              <span className="collapse-chevron">{collapsedZones.SCENE ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.SCENE &&
              (groupedScenes.length > 0 ? (
                groupedScenes.map(({ card, count, isWishlist }) => (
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
                      {isWishlist ? '🔒 ' : ''}
                      {count}x {card.name} ({formatDisplayCardId(card.id)})
                    </span>
                    {!isViewOnly && <span className="remove-tag">−</span>}
                  </div>
                ))
              ) : (
                <div className="empty-zone">No Scene cards added</div>
              ))}
          </div>

          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('STORY')}>
              <span>Story Deck ({safeStoryIds.length}/4)</span>
              <span className="collapse-chevron">{collapsedZones.STORY ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.STORY &&
              (groupedStories.length > 0 ? (
                groupedStories.map(({ card, count, isWishlist }) => (
                  <div
                    key={card.id}
                    className="deck-row"
                    onClick={() =>
                      !isViewOnly
                        ? handleRemoveOneId('STORY', card.id)
                        : openStoryInspector(
                            groupedStories.map((g) => g.card),
                            groupedStories.findIndex((g) => g.card.id === card.id)
                          )
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openStoryInspector(
                        groupedStories.map((g) => g.card),
                        groupedStories.findIndex((g) => g.card.id === card.id)
                      );
                    }}
                  >
                    <span>
                      {isWishlist ? '🔒 ' : ''}
                      {count}x {card.name} ({formatDisplayCardId(card.id)})
                    </span>
                    {!isViewOnly && <span className="remove-tag">−</span>}
                  </div>
                ))
              ) : (
                <div className="empty-zone">No Story set selected</div>
              ))}
          </div>

          <div className="deck-zone">
            <h4 className="collapsible-zone-header" onClick={() => toggleZone('MAIN')}>
              <span>Main Deck ({safeMainIds.length}/50)</span>
              <span className="collapse-chevron">{collapsedZones.MAIN ? '▶' : '▼'}</span>
            </h4>
            {!collapsedZones.MAIN &&
              (groupedMain.length > 0 ? (
                groupedMain.map(({ card, count, isWishlist }) => (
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
                      {isWishlist ? '🔒 ' : ''}
                      {count}x {card.name} ({formatDisplayCardId(card.id)})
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
                onClick={() => performSave(true)}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Deck'}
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
          {(isViewOnly || activeMode === 'EDIT') && (
            <button
              type="button"
              className="action-btn import-btn"
              onClick={handleCopyDeckForEdit}
            >
              📋 Copy Deck
            </button>
          )}
          <button
            type="button"
            className="action-btn export-btn"
            onClick={() => setShowExportModal(true)}
          >
            Export
          </button>
        </div>
      </div>

      {/* Unsaved Changes Prompt when clicking ← Stable */}
      {showUnsavedModal && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setShowUnsavedModal(false)}
        >
          <div className="crop-modal-container" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, color: '#fde047' }}>⚠️ Unsaved Deck Changes</h3>
            <p style={{ fontSize: '13.5px', lineHeight: 1.5, marginTop: 0 }}>
              You have unsaved changes to <strong>{deckName}</strong>. Would you like to save before returning to The Stable?
            </p>
            <div className="deck-actions-bar">
              <button
                type="button"
                className="action-btn save-btn"
                disabled={saving}
                onClick={async () => {
                  setShowUnsavedModal(false);
                  await performSave(true);
                }}
              >
                {deckValidation.isDraft ? '💾 Save Draft & Leave' : '💾 Save & Leave'}
              </button>
              <button
                type="button"
                className="action-btn clear-btn"
                onClick={() => {
                  setShowUnsavedModal(false);
                  onDirtyChange?.(false);
                  onClose();
                }}
              >
                Discard Changes
              </button>
              <button
                type="button"
                className="action-btn import-btn"
                onClick={() => setShowUnsavedModal(false)}
              >
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Card Inspector Modal (with Story Stage Arrows) */}
      {inspectedCard && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={closeInspector}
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
              onClick={closeInspector}
            >
              ✕
            </button>
            <div
              className={`inspector-image-container ${
                classifyCard(inspectedCard) === 'STORY' ? 'story-landscape-box' : ''
              }`}
            >
              {inspectedStoryGroup && inspectedStoryGroup.length > 1 && (
                <button
                  type="button"
                  className="story-nav-arrow prev"
                  onClick={() => {
                    const nextIdx =
                      (inspectedStoryIndex - 1 + inspectedStoryGroup.length) %
                      inspectedStoryGroup.length;
                    setInspectedStoryIndex(nextIdx);
                    setInspectedCard(inspectedStoryGroup[nextIdx]);
                  }}
                >
                  ‹
                </button>
              )}
              <img src={inspectedCard.image_url || ''} alt={inspectedCard.name} />
              {inspectedStoryGroup && inspectedStoryGroup.length > 1 && (
                <>
                  <button
                    type="button"
                    className="story-nav-arrow next"
                    onClick={() => {
                      const nextIdx = (inspectedStoryIndex + 1) % inspectedStoryGroup.length;
                      setInspectedStoryIndex(nextIdx);
                      setInspectedCard(inspectedStoryGroup[nextIdx]);
                    }}
                  >
                    ›
                  </button>
                  <div className="story-stage-indicator">
                    Stage {inspectedStoryIndex + 1} / {inspectedStoryGroup.length}
                  </div>
                </>
              )}
            </div>
            <div className="inspector-data-panel">
              <div className="inspector-header">
                <h2>{inspectedCard.name}</h2>
                <span className="cost-badge">Cost {inspectedCard.cost ?? 0}</span>
              </div>
              <p>
                <strong>Card ID:</strong> {formatDisplayCardId(inspectedCard.id)} •{' '}
                <strong>Type:</strong> {formatDisplayCardType(inspectedCard.card_type)} •{' '}
                <strong>Rarity:</strong>{' '}
                {formatRarityBadge(inspectedCard.rarity, inspectedCard.id)} (
                {getRarityName(inspectedCard.rarity)})
              </p>
              {inspectedCard.power > 0 && (
                <p>
                  <strong>Inspiration:</strong> {inspectedCard.power}
                </p>
              )}
              {inspectedCard.element && (
                <p>
                  <strong>Type Mark:</strong> {inspectedCard.element}
                </p>
              )}
              {inspectedCard.traits && (
                <p>
                  <strong>Keywords:</strong> {inspectedCard.traits}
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

      {/* Import Modal (Shining + Wishlist Support) */}
      {showImportModal && !isViewOnly && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setShowImportModal(false)}
        >
          <div className="crop-modal-container" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Import Deck List</h3>
            <p style={{ fontSize: '12.5px', color: 'var(--ui-text-muted)', marginTop: 0 }}>
              Supports PonyRec format, Shining variants (<code>※BP04-RR06</code> /{' '}
              <code>BP04-RR06-S</code>), and Scene Day/Night suffixes. Unowned cards are saved as a
              📝 Draft with 🔒 Wishlist tags.
            </p>
            <textarea
              className="input-bubble"
              rows={10}
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder={`1x ※BP04-RR06\n15x BP04-ER01\n4x BP04-C01`}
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

      {/* Export Modal (PonyRec Format) */}
      {showExportModal && (
        <div
          className="inspector-overlay"
          style={{ pointerEvents: 'auto' }}
          onClick={() => setShowExportModal(false)}
        >
          <div className="crop-modal-container" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Export Deck (PonyRec Format)</h3>
            <textarea
              className="input-bubble"
              rows={12}
              readOnly
              value={ponyRecExportText}
              style={{ width: '100%', marginBottom: '14px', fontFamily: 'monospace' }}
            />
            <div className="deck-actions-bar">
              <button type="button" className="action-btn save-btn" onClick={handleCopyExportText}>
                📋 Copy for PonyRec
              </button>
              <button
                type="button"
                className="action-btn clear-btn"
                onClick={() => setShowExportModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```[cite: 12]

---

### Fix for `StableHub.tsx`
Here is the updated `StableHub.tsx` so `ownedIds` normalizes IDs and respects `d.is_draft` / `totalCount === 70` cleanly instead of marking completed decks as Draft when `ownedIds` has lowercase/variant IDs or when `d.is_draft` is `false`:

```tsx
import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { fetchWithSWR, invalidateTabCache } from '../utils/tabCache';
import './StableHub.css';

export interface DeckSummary {
  id: string;
  name: string;
  author: string;
  element: string;
  mane_character: string | null;
  mane_image_url: string;
  banner_crop_position: string;
  banner_zoom: number;
  is_starter: boolean;
  is_public: boolean;
  is_draft: boolean;
  card_count: number;
  has_wishlist_cards: boolean;
  owner_id: string | null;
}

interface StableHubProps {
  currentUserId: string;
  onOpenBuilder: (deckId: string | null, mode: 'CREATE' | 'EDIT' | 'VIEW' | 'COPY') => void;
}

function normalizeCardKey(id: unknown): string {
  return String(id || '')
    .trim()
    .replace(/^※+/, '')
    .replace(/-S$/i, '')
    .toUpperCase();
}

function isCardUnowned(card: any, ownedIds: Set<string>): boolean {
  if (!card) return false;
  const rawId = String(card.id || '').trim().toUpperCase();
  const baseKey = normalizeCardKey(rawId);

  if (rawId.endsWith('-S') || String(card.id || '').startsWith('※')) {
    return !ownedIds.has(rawId) && !ownedIds.has(baseKey);
  }

  const type = String(card.card_type || '').trim().toLowerCase();
  if (type === 'scene' || type === 'item' || type === 'event') return false;

  const setCode = String(card.set_code || '');
  if (/^SD/i.test(rawId) || /^SD/i.test(setCode)) return false;

  const rarity = String(card.rarity || 'C').toUpperCase();
  if (['C', 'U', 'R', 'SPR', 'ER'].includes(rarity)) return false;

  const isEveryday =
    String(card.element || '').trim().toLowerCase() === 'everyday' ||
    /everyday/i.test(card.name || '') ||
    /-EV/i.test(rawId);
  if (isEveryday) return false;

  return !ownedIds.has(rawId) && !ownedIds.has(baseKey);
}

export default function StableHub({ currentUserId, onOpenBuilder }: StableHubProps) {
  const [activeTab, setActiveTab] = useState<'MY_DECKS' | 'STARTERS'>('MY_DECKS');
  const [allDecks, setAllDecks] = useState<DeckSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [bgOpacity, setBgOpacity] = useState<number>(1);

  const normalizedUserId = String(currentUserId || '').trim();

  useEffect(() => {
    fetchWithSWR<any>(
      'media:settings',
      async () => {
        const res = await fetch(`${API_BASE_URL}/api/media/settings`);
        return res.ok ? res.json() : null;
      },
      { maxAgeMs: 30_000 }
    )
      .then((data) => {
        if (data?.success && data.settings) {
          if (data.settings.bg_stable) setCustomBgUrl(data.settings.bg_stable);
          if (data.settings.bg_stable_opacity !== undefined) {
            setBgOpacity(parseFloat(data.settings.bg_stable_opacity));
          }
        }
      })
      .catch((err) => console.error('Error loading global stable theme:', err));
  }, []);

  const fetchDecks = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const userCacheScope = token && normalizedUserId ? normalizedUserId : 'guest';

      const [rawDecks, cards, colData] = await Promise.all([
        fetchWithSWR<any[]>(
          `decks:stable:${userCacheScope}`,
          async () => {
            const res = await fetch(`${API_BASE_URL}/api/decks?scope=MINE&full=1`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            return res.ok ? res.json() : [];
          },
          { maxAgeMs: 15_000 }
        ),
        fetchWithSWR<any[]>(
          'cards:all',
          async () => {
            const res = await fetch(`${API_BASE_URL}/api/cards`);
            return res.ok ? res.json() : [];
          },
          { maxAgeMs: 300_000 }
        ),
        token
          ? fetchWithSWR<any[]>(
              `collection:me:${token}`,
              async () => {
                const res = await fetch(`${API_BASE_URL}/api/auth/me/collection`, {
                  headers: { Authorization: `Bearer ${token}` },
                });
                return res.ok ? res.json() : [];
              },
              { maxAgeMs: 30_000 }
            )
          : Promise.resolve([]),
      ]);

      const ownedIds = new Set<string>();
      if (Array.isArray(colData)) {
        for (const row of colData) {
          if (!row?.card_id) continue;
          const upper = String(row.card_id).trim().toUpperCase();
          ownedIds.add(upper);
          ownedIds.add(normalizeCardKey(upper));
        }
      }

      const cardList = Array.isArray(cards) ? cards : [];
      const cardMap = new Map<string, any>(
        cardList.map((c: any) => [String(c.id).toLowerCase(), c])
      );

      const mapped: DeckSummary[] = (Array.isArray(rawDecks) ? rawDecks : []).map((d: any) => {
        const maneId = d.mane_character ? String(d.mane_character).toLowerCase() : '';
        let maneCard = maneId ? cardMap.get(maneId) : null;

        if (!maneCard && d.name) {
          const ponyName = String(d.name).split('-')[0].trim().toLowerCase();
          maneCard = cardList.find(
            (c: any) =>
              c.card_type === 'Mane Character' &&
              c.name &&
              c.name.toLowerCase().includes(ponyName)
          );
        }

        const storyIds: string[] = Array.isArray(d.story_deck) ? d.story_deck : [];
        const sceneIds: string[] = Array.isArray(d.scene_deck) ? d.scene_deck : [];
        const mainIds: string[] = Array.isArray(d.main_deck) ? d.main_deck : [];
        const totalCount =
          (d.mane_character || maneCard ? 1 : 0) +
          storyIds.length +
          sceneIds.length +
          mainIds.length;

        const isStarter = Boolean(d.is_starter || String(d.id).startsWith('starter-'));
        const rawOwner = d.author_id ?? d.user_id ?? d.owner_id ?? null;
        const ownerId = rawOwner ? String(rawOwner).trim() : null;

        const allIdsInDeck = [
          ...(maneCard ? [maneCard.id] : []),
          ...storyIds,
          ...sceneIds,
          ...mainIds,
        ];
        const hasWishlist =
          !isStarter &&
          allIdsInDeck.some((cid) => {
            const cObj = cardMap.get(String(cid).toLowerCase());
            return cObj ? isCardUnowned(cObj, ownedIds) : false;
          });

        const isDraft =
          !isStarter &&
          (Boolean(d.is_draft) || totalCount !== 70 || hasWishlist);

        return {
          id: d.id,
          name: d.name || 'Untitled Deck',
          author: d.author || 'Player',
          element: d.element || maneCard?.element || 'Unaligned',
          mane_character: d.mane_character || maneCard?.id || null,
          mane_image_url:
            d.deck_banner_url ||
            d.mane_image_url ||
            maneCard?.image_url ||
            'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-C01.webp',
          banner_crop_position: d.banner_crop_position || '50% 25%',
          banner_zoom: Number(d.banner_zoom || 100),
          is_starter: isStarter,
          is_public: isDraft ? false : Boolean(d.is_public),
          is_draft: isDraft,
          card_count: totalCount,
          has_wishlist_cards: hasWishlist,
          owner_id: ownerId,
        };
      });

      setAllDecks(mapped);
    } catch (err) {
      console.error('Failed to load decks in StableHub:', err);
      setAllDecks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDecks();
  }, [normalizedUserId]);

  const handleDeleteDeck = async (deckId: string, deckName: string) => {
    if (!window.confirm(`Are you sure you want to delete "${deckName}"?`)) return;

    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_BASE_URL}/api/decks/${encodeURIComponent(deckId)}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Delete failed');
      invalidateTabCache('decks:stable');
      invalidateTabCache('decks:list');
      invalidateTabCache('decks:community');
      setAllDecks((prev) => prev.filter((d) => d.id !== deckId));
    } catch (err) {
      console.error('Error deleting deck:', err);
      alert('Failed to delete deck.');
    }
  };

  const myDecksCount = allDecks.filter(
    (deck) =>
      Boolean(normalizedUserId) &&
      !deck.is_starter &&
      Boolean(deck.owner_id) &&
      deck.owner_id === normalizedUserId
  ).length;

  const filteredDecks = allDecks.filter((deck) => {
    if (activeTab === 'STARTERS') {
      return deck.is_starter;
    }
    return (
      Boolean(normalizedUserId) &&
      !deck.is_starter &&
      Boolean(deck.owner_id) &&
      deck.owner_id === normalizedUserId
    );
  });

  return (
    <div
      className="stable-hub-container"
      style={customBgUrl ? { backgroundImage: `url(${customBgUrl})` } : undefined}
    >
      {customBgUrl && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#150624',
            opacity: 1 - bgOpacity,
            zIndex: 1,
            pointerEvents: 'none',
          }}
        />
      )}

      <div className="stable-content-wrapper">
        <div className="stable-header">
          <div>
            <h1>🐎 The Stable</h1>
            <span className="stable-subtitle">
              Your private deck garage — completed public decks appear in Community Deck Builds
            </span>
          </div>
          <button
            type="button"
            className="build-new-btn"
            onClick={() => onOpenBuilder(null, 'CREATE')}
          >
            ✨ Build New Deck ✦
          </button>
        </div>

        <div className="stable-tabs">
          <button
            type="button"
            className={`stable-tab-btn ${activeTab === 'MY_DECKS' ? 'active' : ''}`}
            onClick={() => setActiveTab('MY_DECKS')}
          >
            My Decks ({myDecksCount})
          </button>
          <button
            type="button"
            className={`stable-tab-btn ${activeTab === 'STARTERS' ? 'active' : ''}`}
            onClick={() => setActiveTab('STARTERS')}
          >
            Starter Decks (6)
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px', color: '#ffd700', fontSize: '18px' }}>
            <strong>Loading the Stable... ✨</strong>
          </div>
        ) : (
          <div className="deck-grid">
            {filteredDecks.map((deck) => {
              const isEditable =
                !deck.is_starter &&
                Boolean(normalizedUserId) &&
                deck.owner_id === normalizedUserId;

              return (
                <div key={deck.id} className="deck-card">
                  <div
                    className="deck-card-banner"
                    style={{
                      backgroundImage: `url(${deck.mane_image_url})`,
                      backgroundPosition: deck.banner_crop_position || '50% 25%',
                      backgroundSize:
                        deck.banner_zoom && deck.banner_zoom > 100
                          ? `${deck.banner_zoom}%`
                          : 'cover',
                    }}
                  >
                    <div className="deck-card-element">
                      {deck.is_starter
                        ? deck.element
                        : deck.is_draft
                        ? `📝 Draft • ${deck.element}`
                        : `${deck.is_public ? '🌍 Public' : '🔒 Private'} • ${deck.element}`}
                    </div>
                  </div>

                  <div className="deck-card-info">
                    <h3 className="deck-card-title">{deck.name}</h3>
                    <div className="deck-card-author">by {deck.author}</div>

                    <div className="deck-card-stats">
                      <span>{deck.card_count} / 70 Cards</span>
                      {deck.is_starter && <span style={{ color: '#ffd700' }}>★ Official Starter</span>}
                      {!deck.is_starter && !deck.is_draft && (
                        <span style={{ color: '#6ee7b7' }}>✅ Valid Deck</span>
                      )}
                      {deck.is_draft && (
                        <span
                          style={{ color: '#fde68a' }}
                          title="Finish building 70 valid cards and unlock any Wishlist cards to queue"
                        >
                          📝 Draft
                        </span>
                      )}
                      {deck.has_wishlist_cards && (
                        <span
                          style={{ color: '#fda4af' }}
                          title="Unlock missing cards from packs before queuing"
                        >
                          🔒 Wishlist
                        </span>
                      )}
                    </div>

                    <div className="deck-card-actions">
                      {isEditable ? (
                        <>
                          <button
                            type="button"
                            className="deck-action-btn btn-primary"
                            onClick={() => onOpenBuilder(deck.id, 'EDIT')}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="deck-action-btn btn-copy"
                            onClick={() => onOpenBuilder(deck.id, 'COPY')}
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            className="deck-action-btn btn-danger"
                            onClick={() => handleDeleteDeck(deck.id, deck.name)}
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="deck-action-btn btn-secondary"
                            onClick={() => onOpenBuilder(deck.id, 'VIEW')}
                          >
                            View List
                          </button>
                          <button
                            type="button"
                            className="deck-action-btn btn-copy"
                            onClick={() => onOpenBuilder(deck.id, 'COPY')}
                          >
                            Copy to Mine
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {!loading && filteredDecks.length === 0 && (
              <div
                style={{
                  gridColumn: '1 / -1',
                  textAlign: 'center',
                  color: '#fbcfe8',
                  padding: '40px',
                  background: 'rgba(36, 12, 56, 0.55)',
                  borderRadius: '28px',
                  border: '2px dashed rgba(255, 158, 187, 0.45)',
                }}
              >
                {activeTab === 'MY_DECKS'
                  ? 'You have no custom decks in your Stable yet. Click Build New Deck or copy a Starter Deck to get started!'
                  : 'No starter decks found.'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}