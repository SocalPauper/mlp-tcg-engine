import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../App';
import { getApiBaseUrl, getWsBaseUrl } from '../config';
import { fetchWithSWR, invalidateTabCache } from '../utils/tabCache';
import { LiveGameState } from './GameBoard';
import { LobbySnapshot } from './MatchLobbyView';
import './MainHub.css';

interface SelectableDeck {
  id: string;
  name: string;
  element: string;
  is_starter: boolean;
  mane_image_url?: string | null;
}

interface LobbyRoom {
  code: string;
  name: string;
  host: string;
  mode: 'Casual' | 'Ranked';
  matchFormat?: 'BO1' | 'BO3';
  hasPassword: boolean;
  status: 'Waiting' | 'Lobby Ready' | 'In-Progress';
  allowSpectators: boolean;
  playerCount: number;
}

export interface SiteUpdateEntry {
  id?: string | number;
  title: string;
  date: string;
  snippet: string;
}

interface PersistedLoadout {
  selectedDeck: string;
  deckboxIds: string[];
  matchMode: 'Casual' | 'Ranked';
  matchFormat: 'BO1' | 'BO3';
  quickPlayStarterId: string;
}

interface MainHubProps {
  onMatchJoined: (
    ws: WebSocket,
    state: LiveGameState,
    seat: '0' | '1' | 'spectator',
    lobby?: LobbySnapshot
  ) => void;
  onNavigateTab?: (tab: string) => void;
}

type LobbyFilter = 'ALL' | 'CASUAL' | 'RANKED' | 'OPEN';
type PlaySubAction = 'QUEUE' | 'HOST' | 'JOIN_CODE';

const CARD_BACK_FALLBACK =
  'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';

const DEFAULT_STARTER_DECKS: SelectableDeck[] = [
  {
    id: 'starter-sd01',
    name: 'Twilight Sparkle - Magic Starter',
    element: 'Magic',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR01.webp',
  },
  {
    id: 'starter-sd02',
    name: 'Rainbow Dash - Loyalty Starter',
    element: 'Loyalty',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR05.webp',
  },
  {
    id: 'starter-sd03',
    name: 'Applejack - Honesty Starter',
    element: 'Honesty',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR04.webp',
  },
  {
    id: 'starter-sd04',
    name: 'Rarity - Generosity Starter',
    element: 'Generosity',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR06.webp',
  },
  {
    id: 'starter-sd05',
    name: 'Fluttershy - Kindness Starter',
    element: 'Kindness',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR02.webp',
  },
  {
    id: 'starter-sd06',
    name: 'Pinkie Pie - Laughter Starter',
    element: 'Laughter',
    is_starter: true,
    mane_image_url: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR03.webp',
  },
];

const DEFAULT_SITE_UPDATES: SiteUpdateEntry[] = [
  {
    id: 'default-1',
    title: 'Streamlined Main Hub & Live Lobby Browser',
    date: 'Dec 2026 • UI Update',
    snippet:
      'Removed lobby chat to give players a clean Casual/Ranked flow, dedicated Host Private Lobby modal, and a full-width Live Match Lobby browser.',
  },
  {
    id: 'default-2',
    title: 'Mane 6 Color Schemes & Contrast Modes',
    date: 'Dec 2026 • Accessibility',
    snippet:
      'Customize your interface with 7 character color schemes (Royal, Twilight, Rainbow, Applejack, Rarity, Fluttershy, Pinkie) plus Light and Dark modes.',
  },
  {
    id: 'default-3',
    title: 'Season 1 Ranked Ladder & Placement Seeding',
    date: 'Alpha Season 1',
    snippet:
      'Queue in Ranked Mode to complete your 5 placement matches, earn Pony Points for booster packs, and climb the Equestrian standings.',
  },
];

const MAX_DECKBOX_SLOTS = 3;

function getLoadoutStorageKey(userId?: string | number | null): string {
  return `mlp_deckbox_loadout_v1_${userId ? String(userId) : 'guest'}`;
}

function readPersistedLoadout(userId?: string | number | null): PersistedLoadout {
  const fallbackLead = localStorage.getItem('mlp_last_deck_id') || 'starter-sd01';
  const defaults: PersistedLoadout = {
    selectedDeck: fallbackLead,
    deckboxIds: [fallbackLead],
    matchMode: 'Casual',
    matchFormat: 'BO1',
    quickPlayStarterId: 'starter-sd01',
  };

  try {
    const raw = localStorage.getItem(getLoadoutStorageKey(userId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const lead =
      typeof parsed?.selectedDeck === 'string' && parsed.selectedDeck.trim()
        ? parsed.selectedDeck
        : fallbackLead;
    const rawBox = Array.isArray(parsed?.deckboxIds)
      ? parsed.deckboxIds.filter((id: unknown) => typeof id === 'string' && id.trim())
      : [lead];
    const uniqueBox = Array.from(new Set<string>([lead, ...rawBox])).slice(0, MAX_DECKBOX_SLOTS);
    return {
      selectedDeck: uniqueBox[0] || lead,
      deckboxIds: uniqueBox.length > 0 ? uniqueBox : [lead],
      matchMode: parsed?.matchMode === 'Ranked' ? 'Ranked' : 'Casual',
      matchFormat: parsed?.matchFormat === 'BO3' ? 'BO3' : 'BO1',
      quickPlayStarterId:
        typeof parsed?.quickPlayStarterId === 'string' && parsed.quickPlayStarterId.trim()
          ? parsed.quickPlayStarterId
          : 'starter-sd01',
    };
  } catch {
    return defaults;
  }
}

function parseSiteUpdatesSetting(raw: unknown): SiteUpdateEntry[] {
  if (!raw) return DEFAULT_SITE_UPDATES;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return DEFAULT_SITE_UPDATES;
    const valid = parsed
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item, idx) => ({
        id: item.id ?? `update-${idx}`,
        title: String(item.title).trim(),
        date: String(item.date || 'Patch Note').trim(),
        snippet: String(item.snippet || '').trim(),
      }));
    return valid.length > 0 ? valid : DEFAULT_SITE_UPDATES;
  } catch {
    return DEFAULT_SITE_UPDATES;
  }
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function MainHub({ onMatchJoined, onNavigateTab }: MainHubProps) {
  const { user, updateUserPoints, refreshUserSession } = useAuth();
  const isGuest = !user;
  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);
  const isAlphaTester = Boolean(user?.isAlphaTester === true || user?.is_alpha_tester === true);
  const canClaimAlphaTester = Boolean(user && user.isVerified && !isAlphaTester);

  const [showAlphaTesterModal, setShowAlphaTesterModal] = useState(false);
  const [claimingAlphaTester, setClaimingAlphaTester] = useState(false);

  const storageKey = getLoadoutStorageKey(user?.id);
  const hydratedKeyRef = useRef<string>(storageKey);

  const wsRef = useRef<WebSocket | null>(null);
  const handoffToMatchRef = useRef<boolean>(false);
  const destroyedRoomCodesRef = useRef<Set<string>>(new Set());

  const initialLoadout = readPersistedLoadout(user?.id);

  const [starterDecks, setStarterDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [availableDecks, setAvailableDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [liveRooms, setLiveRooms] = useState<LobbyRoom[]>([]);
  const [lobbyFilter, setLobbyFilter] = useState<LobbyFilter>('ALL');

  const [matchMode, setMatchMode] = useState<'Casual' | 'Ranked'>(initialLoadout.matchMode);
  const [matchFormat, setMatchFormat] = useState<'BO1' | 'BO3'>(initialLoadout.matchFormat);
  const [selectedDeck, setSelectedDeck] = useState<string>(initialLoadout.selectedDeck);
  const [deckboxIds, setDeckboxIds] = useState<string[]>(initialLoadout.deckboxIds);
  const [deckboxNotice, setDeckboxNotice] = useState<string | null>(null);

  // Clean sub-menu modal states
  const [playMenuMode, setPlayMenuMode] = useState<'Casual' | 'Ranked' | null>(null);
  const [playSubAction, setPlaySubAction] = useState<PlaySubAction>('QUEUE');
  const [showHostModal, setShowHostModal] = useState(false);
  const [showDeckPickerModal, setShowDeckPickerModal] = useState(false);
  const [showQuickPlayStarterModal, setShowQuickPlayStarterModal] = useState(false);
  const [quickPlayStarterId, setQuickPlayStarterId] = useState<string>(
    initialLoadout.quickPlayStarterId
  );

  const [loadoutConfirmPrompt, setLoadoutConfirmPrompt] = useState<{
    deckIds: string[];
    actionLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const [isSearchingQueue, setIsSearchingQueue] = useState(false);
  const [queueStatusText, setQueueStatusText] = useState('Searching for opponent...');
  const [activeQueueCriteria, setActiveQueueCriteria] = useState<{
    mode: 'Casual' | 'Ranked';
    matchFormat: 'BO1' | 'BO3';
  }>({ mode: 'Casual', matchFormat: 'BO1' });
  const activeQueueCriteriaRef = useRef(activeQueueCriteria);
  activeQueueCriteriaRef.current = activeQueueCriteria;
  const [queueElapsedSec, setQueueElapsedSec] = useState(0);

  const [privateRoomName, setPrivateRoomName] = useState('');
  const [privatePassword, setPrivatePassword] = useState('');
  const [allowSpectators, setAllowSpectators] = useState(true);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [passwordPromptRoom, setPasswordPromptRoom] = useState<{
    room: LobbyRoom;
    action: 'JOIN' | 'SPECTATE';
  } | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState('');

  const [siteUpdates, setSiteUpdates] = useState<SiteUpdateEntry[]>(DEFAULT_SITE_UPDATES);
  const [showUpdatesDrawer, setShowUpdatesDrawer] = useState(false);

  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [bgOpacity, setBgOpacity] = useState<number>(1);

  const [playerDisplayName] = useState<string>(
    () => user?.displayName || user?.username || `Pony_${Math.floor(100 + Math.random() * 900)}`
  );
  const activeDisplayName = user?.displayName || user?.username || playerDisplayName;

  const handleClaimAlphaTester = async () => {
    if (!canClaimAlphaTester || claimingAlphaTester) return;
    setClaimingAlphaTester(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${getApiBaseUrl()}/api/auth/claim-alpha-tester`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Could not activate Alpha Tester Mode.');
        return;
      }

      updateUserPoints(data.reward_points ?? 1000000);
      invalidateTabCache('collection:me');
      invalidateTabCache('decks:stable');
      invalidateTabCache('decks:list');
      await refreshUserSession();
      setShowAlphaTesterModal(false);
      alert(
        'Alpha Tester Mode Activated!\n\nYou have been granted 1,000,000 Pony Points and unlocked every card in the database.'
      );
    } catch (err: any) {
      alert(err?.message || 'Network error activating Alpha Tester Mode.');
    } finally {
      setClaimingAlphaTester(false);
    }
  };

  useEffect(() => {
    const saved = readPersistedLoadout(user?.id);
    hydratedKeyRef.current = storageKey;
    setSelectedDeck(saved.selectedDeck);
    setDeckboxIds(saved.deckboxIds);
    setMatchMode(saved.matchMode);
    setMatchFormat(saved.matchFormat);
    setQuickPlayStarterId(saved.quickPlayStarterId);
  }, [storageKey, user?.id]);

  useEffect(() => {
    if (hydratedKeyRef.current !== storageKey) return;
    const normalizedBox = Array.from(new Set([selectedDeck, ...deckboxIds])).slice(
      0,
      MAX_DECKBOX_SLOTS
    );
    const payload: PersistedLoadout = {
      selectedDeck,
      deckboxIds: normalizedBox,
      matchMode,
      matchFormat,
      quickPlayStarterId,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
      localStorage.setItem('mlp_last_deck_id', selectedDeck);
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, selectedDeck, deckboxIds, matchMode, matchFormat, quickPlayStarterId]);

  useEffect(() => {
    if (!isSearchingQueue) {
      setQueueElapsedSec(0);
      return;
    }
    const startMs = Date.now();
    setQueueElapsedSec(0);
    const interval = setInterval(() => {
      setQueueElapsedSec(Math.floor((Date.now() - startMs) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [isSearchingQueue]);

  useEffect(() => {
    if (sessionStorage.getItem('mlp_visit_recorded')) return;
    sessionStorage.setItem('mlp_visit_recorded', '1');
    fetch(`${getApiBaseUrl()}/api/admin/visit`, { method: 'POST' }).catch(() => {});
  }, []);

  const loadSettings = useCallback(async (forceRefresh = false) => {
    const apiBase = getApiBaseUrl();
    try {
      const data = await fetchWithSWR<any>(
        `media:settings:${apiBase}`,
        async () => {
          const res = await fetch(`${apiBase}/api/media/settings`);
          return res.ok ? res.json() : null;
        },
        { maxAgeMs: 25_000, forceRefresh }
      );
      if (data?.success && data.settings) {
        if (data.settings.bg_hub) setCustomBgUrl(data.settings.bg_hub);
        if (data.settings.bg_hub_opacity !== undefined) {
          setBgOpacity(parseFloat(data.settings.bg_hub_opacity));
        }
        setSiteUpdates(parseSiteUpdatesSetting(data.settings.site_updates));
      }
    } catch (err) {
      console.error('Error loading global hub theme:', err);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    const timer = setInterval(() => {
      if (!document.hidden) void loadSettings(true);
    }, 30_000);
    return () => clearInterval(timer);
  }, [loadSettings]);

  const activeDeckboxIds = React.useMemo(() => {
    const base = deckboxIds.includes(selectedDeck)
      ? deckboxIds
      : [selectedDeck, ...deckboxIds];
    return Array.from(new Set(base)).slice(0, MAX_DECKBOX_SLOTS);
  }, [deckboxIds, selectedDeck]);

  const handleToggleDeckInLoadout = (deckId: string) => {
    setDeckboxNotice(null);
    const current = activeDeckboxIds;
    const exists = current.includes(deckId);

    if (exists) {
      if (current.length <= 1) {
        setDeckboxNotice('Keep at least 1 deck in your loadout.');
        return;
      }
      const next = current.filter((id) => id !== deckId);
      setDeckboxIds(next);
      if (selectedDeck === deckId) {
        setSelectedDeck(next[0]);
      }
      return;
    }

    if (current.length >= MAX_DECKBOX_SLOTS) {
      setDeckboxNotice(
        `Your Deckbox is full (${MAX_DECKBOX_SLOTS}/${MAX_DECKBOX_SLOTS}). Remove a deck above to add another.`
      );
      return;
    }

    setDeckboxIds([...current, deckId]);
  };

  const handleSetLeadDeck = (deckId: string) => {
    setDeckboxNotice(null);
    const rest = activeDeckboxIds.filter((id) => id !== deckId).slice(0, MAX_DECKBOX_SLOTS - 1);
    setSelectedDeck(deckId);
    setDeckboxIds([deckId, ...rest]);
  };

  useEffect(() => {
    const apiBase = getApiBaseUrl();
    const token = localStorage.getItem('token');
    Promise.all([
      fetchWithSWR<any[]>(
        `decks:list:${apiBase}:${token ? 'auth' : 'guest'}`,
        async () => {
          const res = await fetch(`${apiBase}/api/decks`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          return res.ok ? res.json() : [];
        },
        { maxAgeMs: 20_000 }
      ),
      fetchWithSWR<any[]>(
        `cards:all:${apiBase}`,
        async () => {
          const res = await fetch(`${apiBase}/api/cards`);
          return res.ok ? res.json() : [];
        },
        { maxAgeMs: 300_000 }
      ),
    ])
      .then(([decksData, cardsData]: [any[], any[]]) => {
        const maneByElement = new Map<string, string>();
        if (Array.isArray(cardsData)) {
          for (const c of cardsData) {
            const type = String(c.card_type || c.type || '').toLowerCase();
            const el = String(c.element || '').toLowerCase();
            const img = c.image_url || c.imageUrl;
            if (type.includes('mane') && el && img && !maneByElement.has(el)) {
              maneByElement.set(el, img);
            }
          }
        }

        const hydratedStarters = DEFAULT_STARTER_DECKS.map((st) => {
          const fromApi = Array.isArray(decksData)
            ? decksData.find((d) => d.id === st.id)
            : null;
          const dbImg =
            fromApi?.mane_image_url ||
            maneByElement.get(st.element.toLowerCase()) ||
            st.mane_image_url;
          return {
            ...st,
            name: fromApi?.name || st.name,
            mane_image_url: dbImg,
          };
        });

        setStarterDecks(hydratedStarters);

        if (!Array.isArray(decksData) || decksData.length === 0) {
          setAvailableDecks(hydratedStarters);
          return;
        }

        const starterImgMap = new Map(hydratedStarters.map((s) => [s.id, s.mane_image_url]));
        const mapped: SelectableDeck[] = decksData.map((d) => ({
          id: d.id,
          name: d.name,
          element: d.element || 'Unaligned',
          is_starter: Boolean(d.is_starter || String(d.id).startsWith('starter-')),
          mane_image_url:
            d.mane_image_url ||
            starterImgMap.get(d.id) ||
            maneByElement.get(String(d.element || '').toLowerCase()) ||
            CARD_BACK_FALLBACK,
        }));

        const filtered = isGuest ? mapped.filter((d) => d.is_starter) : mapped;
        if (filtered.length > 0) {
          setAvailableDecks(filtered);
          const validIds = new Set(filtered.map((d) => d.id));
          setDeckboxIds((prev) => {
            const pruned = prev.filter((id) => validIds.has(id));
            return pruned.length > 0 ? pruned : [filtered[0].id];
          });
          setSelectedDeck((prev) => (validIds.has(prev) ? prev : filtered[0].id));
        }
      })
      .catch((err) => console.error('Error loading decks:', err));
  }, [isGuest]);

  const confirmPartialLoadoutIfNeeded = useCallback(
    (boxToCheck: string[], actionLabel: string, proceed: () => void) => {
      if (boxToCheck.length < MAX_DECKBOX_SLOTS) {
        setLoadoutConfirmPrompt({
          deckIds: boxToCheck,
          actionLabel,
          onConfirm: () => {
            setLoadoutConfirmPrompt(null);
            proceed();
          },
        });
        return;
      }
      proceed();
    },
    []
  );

  const connectHubSocket = useCallback(() => {
    handoffToMatchRef.current = false;
    const wsUrl = getWsBaseUrl();
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'GET_ROOMS' }));
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        const crit = activeQueueCriteriaRef.current;
        if (data.type === 'ROOMS_LIST' && Array.isArray(data.rooms)) {
          const blocked = destroyedRoomCodesRef.current;
          setLiveRooms(
            data.rooms.filter((r: LobbyRoom) => !blocked.has(String(r.code || '').toUpperCase()))
          );
        } else if (data.type === 'QUEUED') {
          setQueueStatusText(
            data.message ||
              `Waiting for a ${data.mode || crit.mode} (${data.matchFormat || crit.matchFormat}) opponent...`
          );
        } else if (data.type === 'QUEUE_CANCELLED') {
          setIsSearchingQueue(false);
        } else if (data.type === 'PASSWORD_REQUIRED' && data.roomCode) {
          setJoinPasswordInput('');
          setPasswordPromptRoom({
            room: {
              code: String(data.roomCode).toUpperCase(),
              name: data.roomName || `Room ${data.roomCode}`,
              host: '',
              mode: 'Casual',
              matchFormat: 'BO1',
              hasPassword: true,
              status: 'Waiting',
              allowSpectators: true,
              playerCount: 1,
            },
            action: data.action === 'SPECTATE' ? 'SPECTATE' : 'JOIN',
          });
        } else if (data.type === 'ADMIN_ROOM_DESTROYED') {
          const destroyedCode = String(data.roomCode || '').toUpperCase();
          if (destroyedCode) {
            destroyedRoomCodesRef.current.add(destroyedCode);
            setLiveRooms((prev) => prev.filter((r) => r.code.toUpperCase() !== destroyedCode));
          }
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'GET_ROOMS' }));
          }
        } else if (data.type === 'STATE_UPDATE' && data.state) {
          handoffToMatchRef.current = true;
          setIsSearchingQueue(false);
          setPlayMenuMode(null);
          setShowHostModal(false);
          setShowQuickPlayStarterModal(false);
          onMatchJoined(socket, data.state, data.seat, data.lobby);
        } else if (data.type === 'ERROR') {
          setIsSearchingQueue(false);
          alert(data.message || 'Matchmaking error');
        }
      } catch (err) {
        console.error('[WS PARSE ERROR]', err);
      }
    };

    return socket;
  }, [onMatchJoined]);

  useEffect(() => {
    const socket = connectHubSocket();

    const roomRefreshInterval = setInterval(() => {
      if (!document.hidden && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'GET_ROOMS' }));
      }
    }, 15_000);

    return () => {
      clearInterval(roomRefreshInterval);
      if (!handoffToMatchRef.current && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [connectHubSocket]);

  const handleRefreshRooms = () => {
    const current = wsRef.current;
    if (current && current.readyState === WebSocket.OPEN) {
      current.send(JSON.stringify({ type: 'GET_ROOMS' }));
      return;
    }
    if (current && current.readyState === WebSocket.CONNECTING) return;
    connectHubSocket();
  };

  const executeQueueWithDeck = (
    deckIdToUse: string,
    modeToUse: 'Casual' | 'Ranked',
    formatToUse: 'BO1' | 'BO3',
    boxIdsToUse: string[]
  ) => {
    const normalizedBox = Array.from(new Set([deckIdToUse, ...boxIdsToUse])).slice(
      0,
      MAX_DECKBOX_SLOTS
    );
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again in a second.');
      return;
    }
    if (modeToUse === 'Ranked' && isGuest) {
      alert('Please sign in to your account to play Ranked placement & ladder matches!');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    setPlayMenuMode(null);
    setActiveQueueCriteria({ mode: modeToUse, matchFormat: formatToUse });
    setQueueElapsedSec(0);
    setIsSearchingQueue(true);
    setQueueStatusText(`Matching ${modeToUse} • ${formatToUse} queue only...`);
    wsRef.current.send(
      JSON.stringify({
        type: 'QUICK_PLAY',
        token,
        deckId: deckIdToUse,
        deckboxIds: normalizedBox,
        matchFormat: formatToUse,
        mode: modeToUse,
        username: activeDisplayName,
        userId: user?.id ? String(user.id) : undefined,
      })
    );
  };

  const queueWithDeck = (
    deckIdToUse: string,
    modeToUse: 'Casual' | 'Ranked',
    formatToUse: 'BO1' | 'BO3' = matchFormat,
    boxIdsToUse: string[] = activeDeckboxIds,
    skipPartialPrompt = false
  ) => {
    const normalizedBox = Array.from(new Set([deckIdToUse, ...boxIdsToUse])).slice(
      0,
      MAX_DECKBOX_SLOTS
    );
    if (skipPartialPrompt) {
      executeQueueWithDeck(deckIdToUse, modeToUse, formatToUse, normalizedBox);
      return;
    }
    confirmPartialLoadoutIfNeeded(
      normalizedBox,
      `Start ${modeToUse} (${formatToUse}) Match`,
      () => executeQueueWithDeck(deckIdToUse, modeToUse, formatToUse, normalizedBox)
    );
  };

  const handleCancelQueue = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CANCEL_QUICK_PLAY' }));
    }
    setIsSearchingQueue(false);
  };

  const executeCreatePrivateMatch = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again.');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    const trimmedPass = privatePassword.trim();
    setShowHostModal(false);
    setPlayMenuMode(null);
    wsRef.current.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        token,
        roomName: privateRoomName.trim() || `${activeDisplayName}'s Lobby`,
        mode: matchMode,
        matchFormat,
        isPrivate: Boolean(trimmedPass),
        password: trimmedPass || undefined,
        allowSpectators,
        deckId: selectedDeck,
        deckboxIds: activeDeckboxIds,
        username: activeDisplayName,
        userId: user?.id ? String(user.id) : undefined,
      })
    );
  };

  const handleCreatePrivateMatch = (e: React.FormEvent) => {
    e.preventDefault();
    confirmPartialLoadoutIfNeeded(
      activeDeckboxIds,
      `Create ${matchFormat} Lobby`,
      executeCreatePrivateMatch
    );
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    const matchedRoom = liveRooms.find((r) => r.code.toUpperCase() === code);
    if (matchedRoom?.hasPassword) {
      setJoinPasswordInput('');
      setPasswordPromptRoom({ room: matchedRoom, action: 'JOIN' });
      return;
    }
    executeRoomAction(
      matchedRoom || {
        code,
        name: `Room ${code}`,
        host: '',
        mode: 'Casual',
        matchFormat: 'BO1',
        hasPassword: false,
        status: 'Waiting',
        allowSpectators: true,
        playerCount: 1,
      },
      'JOIN',
      joinPasswordInput.trim()
    );
  };

  const sendRoomActionPayload = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE', suppliedPass = '') => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      alert('Connecting to game server... Please try again in a second.');
      return;
    }
    if (
      action === 'JOIN' &&
      room.host &&
      room.host.toLowerCase() === activeDisplayName.toLowerCase()
    ) {
      alert('You cannot join your own room as the opponent. Use Spectate or sign in with another account.');
      return;
    }
    const token = localStorage.getItem('token') || undefined;
    setPlayMenuMode(null);
    if (action === 'JOIN') {
      wsRef.current.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          token,
          roomCode: room.code,
          password: suppliedPass || undefined,
          deckId: selectedDeck,
          deckboxIds: activeDeckboxIds,
          username: activeDisplayName,
          userId: user?.id ? String(user.id) : undefined,
        })
      );
    } else {
      wsRef.current.send(
        JSON.stringify({
          type: 'SPECTATE_ROOM',
          token,
          roomCode: room.code,
          password: suppliedPass || undefined,
        })
      );
    }
  };

  const executeRoomAction = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE', suppliedPass = '') => {
    if (action === 'JOIN') {
      confirmPartialLoadoutIfNeeded(activeDeckboxIds, `Join ${room.name}`, () =>
        sendRoomActionPayload(room, 'JOIN', suppliedPass)
      );
      return;
    }
    sendRoomActionPayload(room, action, suppliedPass);
  };

  const handleRoomButtonClick = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE') => {
    if (room.hasPassword) {
      setJoinPasswordInput('');
      setPasswordPromptRoom({ room, action });
      return;
    }
    executeRoomAction(room, action);
  };

  const sendAdminDestroyPayload = (socket: WebSocket, code: string) => {
    const token = localStorage.getItem('token') || undefined;
    socket.send(
      JSON.stringify({
        type: 'ADMIN_DESTROY_ROOM',
        token,
        roomCode: code,
      })
    );
  };

  const handleAdminDestroyRoom = (roomCode: string, roomName?: string) => {
    if (!isAdmin) return;
    const code = roomCode.trim().toUpperCase();
    if (!code) return;
    if (
      !window.confirm(
        `Admin Action: Force-destroy room "${roomName || code}" (${code}) and disconnect any remaining clients?`
      )
    ) {
      return;
    }

    destroyedRoomCodesRef.current.add(code);
    setLiveRooms((prev) => prev.filter((r) => r.code.toUpperCase() !== code));

    const currentWs = wsRef.current;
    if (currentWs && currentWs.readyState === WebSocket.OPEN) {
      sendAdminDestroyPayload(currentWs, code);
      return;
    }

    const wsUrl = getWsBaseUrl();
    const tempSocket = new WebSocket(wsUrl);
    tempSocket.onopen = () => {
      sendAdminDestroyPayload(tempSocket, code);
      setTimeout(() => {
        if (tempSocket.readyState === WebSocket.OPEN) tempSocket.close();
      }, 1500);
    };
  };

  const getDeckById = (id: string) => availableDecks.find((d) => d.id === id);

  const openPlayMenu = (mode: 'Casual' | 'Ranked') => {
    setMatchMode(mode);
    setPlaySubAction('QUEUE');
    setPlayMenuMode(mode);
  };

  const filteredRooms = liveRooms.filter((room) => {
    if (lobbyFilter === 'CASUAL') return room.mode === 'Casual';
    if (lobbyFilter === 'RANKED') return room.mode === 'Ranked';
    if (lobbyFilter === 'OPEN') return room.status === 'Waiting' && room.playerCount < 2;
    return true;
  });

  const leadDeck = getDeckById(selectedDeck);

  return (
    <div
      className="hub-container"
      style={{
        backgroundImage: customBgUrl ? `url(${customBgUrl})` : undefined,
        backgroundBlendMode: customBgUrl ? 'overlay' : undefined,
      }}
    >
      {customBgUrl && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#150624',
            opacity: 1 - bgOpacity,
            zIndex: 1,
            pointerEvents: 'none',
          }}
        />
      )}

      <div className="hub-clean-shell">
        {/* Temporary Alpha Tester Mode Grant Banner */}
        {(canClaimAlphaTester || isAlphaTester) && (
          <div className="hub-alpha-banner">
            <div>
              <strong>
                {isAlphaTester
                  ? '🧪 Alpha Tester Mode Active'
                  : '🧪 Alpha Playtester Grant Available!'}
              </strong>
              <span>
                {isAlphaTester
                  ? '1,000,000 Pony Points and full catalog access enabled.'
                  : 'Claim 1,000,000 Pony Points and unlock every card to test decks & interactions.'}
              </span>
            </div>
            {canClaimAlphaTester && (
              <button
                type="button"
                className="mlp-cloud-btn small-pill"
                onClick={() => setShowAlphaTesterModal(true)}
              >
                Activate Alpha Mode
              </button>
            )}
          </div>
        )}

        {/* HERO: Simple, Inviting Play Entry */}
        <header className="hub-hero-header">
          <h1 className="hub-hero-title">Equestria Clash</h1>
          <p className="hub-hero-subtitle">
            Pick a mode to jump into a duel, or browse live tables below.
          </p>

          <div className="hub-primary-cta-grid">
            <button
              type="button"
              className="hub-mode-card casual"
              onClick={() => openPlayMenu('Casual')}
            >
              <span className="hub-mode-icon">🎮</span>
              <div className="hub-mode-copy">
                <strong>Casual Match</strong>
                <span>Quick queue, private room, or custom Bo1 / Bo3</span>
              </div>
              <span className="hub-mode-arrow">→</span>
            </button>

            <button
              type="button"
              className="hub-mode-card ranked"
              onClick={() => openPlayMenu('Ranked')}
            >
              <span className="hub-mode-icon">🏆</span>
              <div className="hub-mode-copy">
                <strong>Ranked Match</strong>
                <span>5 placement games &amp; Season 1 ladder MMR</span>
              </div>
              <span className="hub-mode-arrow">→</span>
            </button>
          </div>

          {/* Secondary Action Bar: Loadout + Quick Links */}
          <div className="hub-secondary-strip">
            <button
              type="button"
              className="hub-quick-pill deck-pill"
              onClick={() => {
                setDeckboxNotice(null);
                setShowDeckPickerModal(true);
              }}
            >
              🃏 Loadout: <strong>{leadDeck?.name || 'Starter Deck'}</strong> ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
            </button>

            <button
              type="button"
              className="hub-quick-pill"
              onClick={() => setShowQuickPlayStarterModal(true)}
            >
              ⚡ Quick Starter Duel
            </button>

            {onNavigateTab && (
              <>
                <button
                  type="button"
                  className="hub-quick-pill"
                  onClick={() => onNavigateTab('stable')}
                >
                  The Stable
                </button>
                <button
                  type="button"
                  className="hub-quick-pill"
                  onClick={() => onNavigateTab('binder')}
                >
                  Binder
                </button>
                <button
                  type="button"
                  className="hub-quick-pill"
                  onClick={() => onNavigateTab('shop')}
                >
                  Card Shop
                </button>
                <button
                  type="button"
                  className="hub-quick-pill"
                  onClick={() => onNavigateTab('standings')}
                >
                  Standings
                </button>
              </>
            )}

            <button
              type="button"
              className="hub-quick-pill"
              onClick={() => setShowUpdatesDrawer(true)}
            >
              ✨ Patch Notes
            </button>
          </div>
        </header>

        {/* FULL-WIDTH LIVE MATCH LOBBY */}
        <section className="cloud-panel hub-lobby-panel">
          <div className="hub-lobby-topbar">
            <div>
              <h3 style={{ margin: 0 }}>🎮 Live Match Lobby</h3>
              <p className="hub-lobby-sub">
                {filteredRooms.length} room{filteredRooms.length === 1 ? '' : 's'} shown • Join an open seat or spectate live games
              </p>
            </div>

            <div className="hub-lobby-actions">
              <button
                type="button"
                className="mlp-cloud-btn small-pill"
                onClick={() => setShowHostModal(true)}
              >
                + Host Custom Lobby
              </button>
              <button
                type="button"
                className="mlp-cloud-btn secondary small-pill"
                onClick={handleRefreshRooms}
              >
                🔄 Refresh
              </button>
            </div>
          </div>

          <div className="hub-lobby-controls">
            <div className="hub-filter-pills">
              {(['ALL', 'CASUAL', 'RANKED', 'OPEN'] as LobbyFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`hub-filter-pill ${lobbyFilter === f ? 'active' : ''}`}
                  onClick={() => setLobbyFilter(f)}
                >
                  {f === 'ALL'
                    ? 'All'
                    : f === 'CASUAL'
                    ? 'Casual'
                    : f === 'RANKED'
                    ? 'Ranked'
                    : 'Open Only'}
                </button>
              ))}
            </div>

            <form onSubmit={handleJoinByCode} className="hub-code-form">
              <input
                type="text"
                className="hub-input"
                placeholder="Room Code (e.g. AB12CD)"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                maxLength={8}
              />
              <button type="submit" className="mlp-cloud-btn secondary small-pill">
                Join Code
              </button>
              {isAdmin && joinCodeInput.trim().length > 0 && (
                <button
                  type="button"
                  className="mlp-cloud-btn small-pill danger-pill"
                  onClick={() => handleAdminDestroyRoom(joinCodeInput)}
                  title="Admin: Force-close room by code"
                >
                  Destroy
                </button>
              )}
            </form>
          </div>

          {filteredRooms.length === 0 ? (
            <div className="hub-empty-rooms">
              <div style={{ fontSize: '30px', marginBottom: '6px' }}>🌙</div>
              <strong>No matching lobbies right now</strong>
              <p>Host a custom table or click Casual / Ranked above to start matchmaking.</p>
              <button
                type="button"
                className="mlp-cloud-btn small-pill"
                onClick={() => setShowHostModal(true)}
              >
                + Host Custom Lobby
              </button>
            </div>
          ) : (
            <div className="hub-rooms-grid">
              {filteredRooms.map((room) => (
                <div key={room.code} className="hub-room-card">
                  <div className="hub-room-card-top">
                    <span className="hub-room-code">
                      {room.hasPassword ? '🔒 ' : '🌐 '}
                      {room.code}
                    </span>
                    <span className={`hub-room-mode-tag ${room.mode.toLowerCase()}`}>
                      {room.mode} • {room.matchFormat || 'BO1'}
                    </span>
                  </div>

                  <div className="hub-room-name">{room.name}</div>
                  <div className="hub-room-details">
                    Host: <strong>{room.host}</strong> • {room.playerCount}/2 Seated • {room.status}
                  </div>

                  <div className="hub-room-card-actions">
                    {room.status === 'Waiting' && room.playerCount < 2 ? (
                      <button
                        type="button"
                        className="mlp-cloud-btn small-pill"
                        onClick={() => handleRoomButtonClick(room, 'JOIN')}
                      >
                        Join Match
                      </button>
                    ) : room.allowSpectators ? (
                      <button
                        type="button"
                        className="mlp-cloud-btn secondary small-pill"
                        onClick={() => handleRoomButtonClick(room, 'SPECTATE')}
                      >
                        Spectate
                      </button>
                    ) : (
                      <span className="hub-private-badge">Private View</span>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        className="mlp-cloud-btn small-pill danger-pill"
                        onClick={() => handleAdminDestroyRoom(room.code, room.name)}
                        title="Admin: Force-destroy this room"
                      >
                        Destroy
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* PLAY SUB-MENU MODAL (Casual / Ranked → Mode & Series Format) */}
      {playMenuMode && (
        <div className="hub-modal-backdrop" onClick={() => setPlayMenuMode(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '580px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hub-modal-head">
              <div>
                <span className="hub-modal-kicker">
                  {playMenuMode === 'Ranked' ? 'Season 1 Ladder' : 'Friendly Play'}
                </span>
                <h3 style={{ margin: 0, color: '#ffd700' }}>
                  {playMenuMode === 'Ranked' ? '🏆 Ranked Match' : '🎮 Casual Match'}
                </h3>
              </div>
              <button
                type="button"
                className="hub-close-x"
                onClick={() => setPlayMenuMode(null)}
              >
                ✕
              </button>
            </div>

            <div className="hub-submenu-section">
              <label className="hub-submenu-label">1. Choose How to Play</label>
              <div className="hub-segmented-row">
                <button
                  type="button"
                  className={`hub-seg-btn ${playSubAction === 'QUEUE' ? 'active' : ''}`}
                  onClick={() => setPlaySubAction('QUEUE')}
                >
                  Quick Queue
                </button>
                <button
                  type="button"
                  className={`hub-seg-btn ${playSubAction === 'HOST' ? 'active' : ''}`}
                  onClick={() => setPlaySubAction('HOST')}
                >
                  Host Lobby
                </button>
                <button
                  type="button"
                  className={`hub-seg-btn ${playSubAction === 'JOIN_CODE' ? 'active' : ''}`}
                  onClick={() => setPlaySubAction('JOIN_CODE')}
                >
                  Join with Code
                </button>
              </div>
            </div>

            <div className="hub-submenu-section">
              <label className="hub-submenu-label">2. Series Format</label>
              <div className="hub-segmented-row">
                <button
                  type="button"
                  className={`hub-seg-btn ${matchFormat === 'BO1' ? 'active' : ''}`}
                  onClick={() => setMatchFormat('BO1')}
                >
                  ⚡ Best of 1 (BO1)
                </button>
                <button
                  type="button"
                  className={`hub-seg-btn ${matchFormat === 'BO3' ? 'active' : ''}`}
                  onClick={() => setMatchFormat('BO3')}
                >
                  🏆 Best of 3 (BO3 • 3 Decks)
                </button>
              </div>
            </div>

            <div className="hub-submenu-section">
              <label className="hub-submenu-label">
                3. Active Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
              </label>
              <div className="hub-loadout-inline">
                <div className="deckbox-summary-chips" style={{ flex: 1 }}>
                  {activeDeckboxIds.map((id, idx) => {
                    const d = getDeckById(id);
                    return (
                      <div key={id} className={`deckbox-summary-chip ${idx === 0 ? 'lead' : ''}`}>
                        <span>
                          {idx === 0 ? '★ ' : `${idx + 1}. `}
                          {d ? d.name : id}
                        </span>
                        <span style={{ color: '#ffd700', fontSize: '11px' }}>
                          {d?.element || ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="mlp-cloud-btn secondary small-pill"
                  onClick={() => setShowDeckPickerModal(true)}
                >
                  Edit Decks
                </button>
              </div>
            </div>

            {playSubAction === 'JOIN_CODE' ? (
              <form onSubmit={handleJoinByCode} className="hub-submenu-join-form">
                <input
                  type="text"
                  className="hub-input"
                  placeholder="Enter Room Code (e.g. AB12CD)"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  maxLength={8}
                  autoFocus
                />
                <button type="submit" className="mlp-cloud-btn">
                  Join Room
                </button>
              </form>
            ) : playSubAction === 'HOST' ? (
              <button
                type="button"
                className="mlp-cloud-btn"
                onClick={() => {
                  setPlayMenuMode(null);
                  setShowHostModal(true);
                }}
              >
                Continue to Host Settings →
              </button>
            ) : (
              <button
                type="button"
                className="mlp-cloud-btn"
                onClick={() => queueWithDeck(selectedDeck, playMenuMode, matchFormat, activeDeckboxIds)}
              >
                Start {playMenuMode} ({matchFormat}) Queue
              </button>
            )}
          </div>
        </div>
      )}

      {/* CLEAN HOST CUSTOM / PRIVATE LOBBY MODAL */}
      {showHostModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowHostModal(false)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '500px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hub-modal-head">
              <div>
                <span className="hub-modal-kicker">Custom Table</span>
                <h3 style={{ margin: 0, color: '#ffd700' }}>🔐 Host Custom / Private Lobby</h3>
              </div>
              <button
                type="button"
                className="hub-close-x"
                onClick={() => setShowHostModal(false)}
              >
                ✕
              </button>
            </div>

            <form className="private-match-form" onSubmit={handleCreatePrivateMatch}>
              <div>
                <label className="hub-submenu-label">Lobby Title</label>
                <input
                  type="text"
                  className="hub-input"
                  placeholder={`${activeDisplayName}'s Lobby`}
                  value={privateRoomName}
                  onChange={(e) => setPrivateRoomName(e.target.value)}
                />
              </div>

              <div className="hub-segmented-row">
                <button
                  type="button"
                  className={`hub-seg-btn ${matchMode === 'Casual' ? 'active' : ''}`}
                  onClick={() => setMatchMode('Casual')}
                >
                  Casual
                </button>
                <button
                  type="button"
                  className={`hub-seg-btn ${matchMode === 'Ranked' ? 'active' : ''}`}
                  onClick={() => setMatchMode('Ranked')}
                >
                  Ranked
                </button>
              </div>

              <div className="hub-segmented-row">
                <button
                  type="button"
                  className={`hub-seg-btn ${matchFormat === 'BO1' ? 'active' : ''}`}
                  onClick={() => setMatchFormat('BO1')}
                >
                  ⚡ Best of 1
                </button>
                <button
                  type="button"
                  className={`hub-seg-btn ${matchFormat === 'BO3' ? 'active' : ''}`}
                  onClick={() => setMatchFormat('BO3')}
                >
                  🏆 Best of 3
                </button>
              </div>

              <div>
                <label className="hub-submenu-label">Password (Optional — blank = Public)</label>
                <input
                  type="password"
                  className="hub-input"
                  placeholder="Leave blank to list publicly"
                  value={privatePassword}
                  onChange={(e) => setPrivatePassword(e.target.value)}
                />
              </div>

              <label className="spectator-toggle-row">
                <span>Allow Spectators to Watch</span>
                <input
                  type="checkbox"
                  checked={allowSpectators}
                  onChange={(e) => setAllowSpectators(e.target.checked)}
                />
              </label>

              <button type="submit" className="mlp-cloud-btn">
                Create {matchMode} ({matchFormat}) Lobby
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PATCH NOTES / SITE UPDATES MODAL */}
      {showUpdatesDrawer && (
        <div className="hub-modal-backdrop" onClick={() => setShowUpdatesDrawer(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <div className="hub-modal-head">
              <h3 style={{ margin: 0, color: '#ffd700' }}>✨ Site Updates &amp; Patch Notes</h3>
              <button
                type="button"
                className="hub-close-x"
                onClick={() => setShowUpdatesDrawer(false)}
              >
                ✕
              </button>
            </div>
            <div className="news-feed-scroll">
              {siteUpdates.map((item, idx) => (
                <div key={item.id ?? idx} className="news-item">
                  <div className="news-header-line">
                    <span className="news-title">{item.title}</span>
                    <span className="news-date-tag">{item.date}</span>
                  </div>
                  <p className="news-snippet">{item.snippet}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ALPHA TESTER MODE DISCLAIMER & GRANT MODAL */}
      {showAlphaTesterModal && (
        <div
          className="hub-modal-backdrop"
          onClick={() => !claimingAlphaTester && setShowAlphaTesterModal(false)}
        >
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '520px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 10px', color: '#fde047', fontWeight: 900, fontSize: '21px' }}>
              🧪 Alpha Playtester Grant &amp; Reset Notice
            </h3>
            <p style={{ fontSize: '14px', color: '#f3e8ff', lineHeight: 1.55, margin: '0 0 12px' }}>
              Activating <strong>Alpha Tester Mode</strong> will immediately grant your account:
            </p>
            <ul style={{ margin: '0 0 14px 20px', padding: 0, color: '#6ee7b7', fontSize: '13.5px', fontWeight: 800, lineHeight: 1.6 }}>
              <li>1,000,000 Pony Points</li>
              <li>Complete Playset Access to Every Card in the Database</li>
            </ul>
            <div
              style={{
                background: 'rgba(244, 63, 94, 0.16)',
                border: '1.5px solid #fb7185',
                borderRadius: '14px',
                padding: '12px 14px',
                fontSize: '13px',
                color: '#fecdd3',
                lineHeight: 1.5,
                marginBottom: '18px',
              }}
            >
              <strong>Alpha Reset Acknowledgment:</strong> Any Pony Points, unlocked cards, or
              progression earned during the initial Alpha period will likely be{' '}
              <strong>erased / reset</strong> when Alpha testing concludes.
            </div>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary small-pill"
                disabled={claimingAlphaTester}
                onClick={() => setShowAlphaTesterModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn small-pill"
                style={{ padding: '10px 22px' }}
                disabled={claimingAlphaTester}
                onClick={handleClaimAlphaTester}
              >
                {claimingAlphaTester
                  ? 'Activating Alpha Mode...'
                  : 'I Understand — Activate Alpha Tester Mode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1–3 DECK LOADOUT PICKER */}
      {showDeckPickerModal && (
        <div
          className="hub-modal-backdrop"
          onClick={() => {
            setDeckboxNotice(null);
            setShowDeckPickerModal(false);
          }}
        >
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontWeight: 900, fontSize: '20px' }}>
              🃏 Manage Your Deckbox Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Click any deck to add or remove it. Pack 1, 2, or 3 decks—your selection is saved automatically.
            </p>

            {deckboxNotice && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1.5px solid #ffd700',
                  borderRadius: '14px',
                  padding: '8px 14px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  color: '#fde047',
                  marginTop: '10px',
                }}
              >
                {deckboxNotice}
              </div>
            )}

            <div className="hub-picker-grid">
              {availableDecks.map((deck) => {
                const slotIndex = activeDeckboxIds.indexOf(deck.id);
                const inBox = slotIndex !== -1;
                const isLead = slotIndex === 0;
                return (
                  <div
                    key={deck.id}
                    className={`hub-deck-option ${inBox ? 'selected' : ''}`}
                    onClick={() => handleToggleDeckInLoadout(deck.id)}
                  >
                    <img
                      src={deck.mane_image_url || CARD_BACK_FALLBACK}
                      alt={deck.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = CARD_BACK_FALLBACK;
                      }}
                    />
                    <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{deck.name}</strong>
                    <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                      {deck.element} {deck.is_starter ? '• Starter' : '• Custom'}
                    </span>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      {isLead ? (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 900,
                            color: '#1e1124',
                            background: '#fde047',
                            padding: '4px 10px',
                            borderRadius: '999px',
                          }}
                        >
                          ★ Lead
                        </span>
                      ) : inBox ? (
                        <>
                          <button
                            type="button"
                            className="mlp-cloud-btn secondary small-pill"
                            style={{ padding: '4px 10px', fontSize: '11px' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetLeadDeck(deck.id);
                            }}
                          >
                            ★ Lead
                          </button>
                          <button
                            type="button"
                            className="mlp-cloud-btn secondary small-pill"
                            style={{ padding: '4px 10px', fontSize: '11px', borderColor: '#f87171' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleDeckInLoadout(deck.id);
                            }}
                          >
                            Remove
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="mlp-cloud-btn secondary small-pill"
                          style={{ padding: '4px 12px', fontSize: '11px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleDeckInLoadout(deck.id);
                          }}
                        >
                          + Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '10px 26px', fontSize: '14px' }}
                onClick={() => {
                  setDeckboxNotice(null);
                  setShowDeckPickerModal(false);
                }}
              >
                Save Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK PLAY STARTER MODAL */}
      {showQuickPlayStarterModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowQuickPlayStarterModal(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontWeight: 900, fontSize: '20px' }}>
              ⚡ Quick Play — Choose Your Starter Deck
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Select 1 starter deck and jump straight into a Casual BO1 match:
            </p>

            <div className="hub-picker-grid">
              {starterDecks.map((starter) => {
                const isSelected = quickPlayStarterId === starter.id;
                return (
                  <div
                    key={starter.id}
                    className={`hub-deck-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => setQuickPlayStarterId(starter.id)}
                  >
                    <img
                      src={starter.mane_image_url || CARD_BACK_FALLBACK}
                      alt={starter.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = CARD_BACK_FALLBACK;
                      }}
                    />
                    <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{starter.name}</strong>
                    <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                      {starter.element} {isSelected ? '• Selected' : ''}
                    </span>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary"
                onClick={() => setShowQuickPlayStarterModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '11px 28px', fontSize: '14.5px' }}
                onClick={() => {
                  setShowQuickPlayStarterModal(false);
                  queueWithDeck(quickPlayStarterId, 'Casual', 'BO1', [quickPlayStarterId], true);
                }}
              >
                Launch Quick Play
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PARTIAL LOADOUT CONFIRM */}
      {loadoutConfirmPrompt && (
        <div className="hub-modal-backdrop" onClick={() => setLoadoutConfirmPrompt(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '460px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', color: '#ffd700', fontWeight: 900, fontSize: '19px' }}>
              Confirm {loadoutConfirmPrompt.deckIds.length}-Deck Loadout
            </h3>
            <p style={{ fontSize: '14px', color: '#fbcfe8', margin: '0 0 12px', lineHeight: 1.5 }}>
              Submit your <strong>{loadoutConfirmPrompt.deckIds.length}-deck</strong> loadout for{' '}
              <strong>{loadoutConfirmPrompt.actionLabel}</strong>?
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary small-pill"
                onClick={() => {
                  setLoadoutConfirmPrompt(null);
                  setShowDeckPickerModal(true);
                }}
              >
                Edit Loadout
              </button>
              <button
                type="button"
                className="mlp-cloud-btn secondary small-pill"
                onClick={() => setLoadoutConfirmPrompt(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn small-pill"
                style={{ padding: '9px 20px' }}
                onClick={loadoutConfirmPrompt.onConfirm}
              >
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PASSWORD PROMPT */}
      {passwordPromptRoom && (
        <div className="hub-modal-backdrop" onClick={() => setPasswordPromptRoom(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', color: '#ffd700' }}>🔒 Password Required</h3>
            <p style={{ fontSize: '13px', color: '#fbcfe8', marginBottom: '14px' }}>
              Enter the password for <strong>{passwordPromptRoom.room.name}</strong>:
            </p>
            <input
              type="password"
              className="hub-input"
              placeholder="Room password..."
              value={joinPasswordInput}
              onChange={(e) => setJoinPasswordInput(e.target.value)}
              style={{ marginBottom: '16px' }}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary"
                onClick={() => setPasswordPromptRoom(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '10px 24px', fontSize: '14px' }}
                onClick={() => {
                  const target = passwordPromptRoom;
                  setPasswordPromptRoom(null);
                  executeRoomAction(target.room, target.action, joinPasswordInput);
                }}
              >
                Enter Match
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCHMAKING QUEUE OVERLAY */}
      {isSearchingQueue && (
        <div className="hub-modal-backdrop" onClick={handleCancelQueue}>
          <div
            className="hub-picker-modal"
            style={{ textAlign: 'center', maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '36px', marginBottom: '10px' }}>✨🦄✨</div>
            <h3 style={{ color: '#ffd700', marginBottom: '8px' }}>Matchmaking in Progress</h3>
            <div style={{ fontSize: '18px', fontWeight: 900, color: '#fde047', marginBottom: '8px' }}>
              {formatDuration(queueElapsedSec)} • {activeQueueCriteria.mode} ({activeQueueCriteria.matchFormat})
            </div>
            <p style={{ fontSize: '14px', color: '#e9d5ff', marginBottom: '20px' }}>
              {queueStatusText}
            </p>
            <button type="button" className="mlp-cloud-btn secondary" onClick={handleCancelQueue}>
              Cancel &amp; Return
            </button>
          </div>
        </div>
      )}
    </div>
  );
}