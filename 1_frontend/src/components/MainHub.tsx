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

interface HubChatEntry {
  id?: string | number;
  user: string;
  text: string;
  isCensored?: boolean;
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
    title: 'Mobile Navigation & Hub Layout Overhaul',
    date: 'Dec 2026 • UI Update',
    snippet:
      'Added a collapsible mobile drawer menu, improved phone spacing across the Main Hub, and added a direct Discord community invite button in the top bar.',
  },
  {
    id: 'default-2',
    title: 'Mane 6 Color Schemes & Contrast Modes',
    date: 'Dec 2026 • Accessibility',
    snippet:
      'Customize your interface with 7 character color schemes (Royal, Twilight, Rainbow, Applejack, Rarity, Fluttershy, Pinkie) plus Standard, Uniform, Light, and Dark modes.',
  },
  {
    id: 'default-3',
    title: 'Official Equestria Clash Discord Server Live',
    date: 'Dec 2026 • Community',
    snippet:
      'Join our new Discord hub via the top navigation bar to find casual or ranked matches, share deck lists, and submit live feedback.',
  },
  {
    id: 'default-4',
    title: 'Season 1 Ranked Ladder & Placement Seeding',
    date: 'Alpha Season 1',
    snippet:
      'Queue in Ranked Mode to complete your 5 placement matches, earn Pony Points for booster packs, and climb the Equestrian standings.',
  },
];

const WELCOME_CHAT_MSG: HubChatEntry = {
  id: 'welcome-celestia',
  user: 'Princess Celestia',
  text: 'Welcome, verified duelists of Equestria! Share your deck tech and good sportsmanship here. ✨',
};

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
  const isSafeMode = user?.isSafeMode ?? true;
  const canChat = Boolean(user && !isSafeMode && (user.isVerified || isAdmin));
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

  const [matchMode, setMatchMode] = useState<'Casual' | 'Ranked'>(initialLoadout.matchMode);
  const [matchFormat, setMatchFormat] = useState<'BO1' | 'BO3'>(initialLoadout.matchFormat);
  const [selectedDeck, setSelectedDeck] = useState<string>(initialLoadout.selectedDeck);
  const [deckboxIds, setDeckboxIds] = useState<string[]>(initialLoadout.deckboxIds);
  const [deckboxNotice, setDeckboxNotice] = useState<string | null>(null);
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

  const [siteAnnouncement, setSiteAnnouncement] = useState<string>('');
  const [siteUpdates, setSiteUpdates] = useState<SiteUpdateEntry[]>(DEFAULT_SITE_UPDATES);
  const [dbChatMessages, setDbChatMessages] = useState<HubChatEntry[]>([]);
  const [inputMsg, setInputMsg] = useState('');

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
        '🧪 Alpha Tester Mode Activated!\n\nYou have been granted 1,000,000 Pony Points and unlocked every card in the database.'
      );
    } catch (err: any) {
      alert(err?.message || 'Network error activating Alpha Tester Mode.');
    } finally {
      setClaimingAlphaTester(false);
    }
  };

  // Reload per-user loadout whenever the signed-in user changes
  useEffect(() => {
    const saved = readPersistedLoadout(user?.id);
    hydratedKeyRef.current = storageKey;
    setSelectedDeck(saved.selectedDeck);
    setDeckboxIds(saved.deckboxIds);
    setMatchMode(saved.matchMode);
    setMatchFormat(saved.matchFormat);
    setQuickPlayStarterId(saved.quickPlayStarterId);
  }, [storageKey, user?.id]);

  // Persist loadout changes for the current user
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

  const loadSettingsAndAnnouncement = useCallback(async (forceRefresh = false) => {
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
        setSiteAnnouncement(String(data.settings.site_announcement || '').trim());
        setSiteUpdates(parseSiteUpdatesSetting(data.settings.site_updates));
      }
    } catch (err) {
      console.error('Error loading global hub theme:', err);
    }
  }, []);

  useEffect(() => {
    loadSettingsAndAnnouncement();
    const timer = setInterval(() => {
      if (!document.hidden) {
        void loadSettingsAndAnnouncement(true);
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [loadSettingsAndAnnouncement]);

  const loadHubChat = useCallback(async () => {
    if (!canChat) return;
    const apiBase = getApiBaseUrl();
    const token = localStorage.getItem('token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      let res = await fetch(`${apiBase}/api/admin/chat/feed?channel=HUB`, { headers });
      if (!res.ok) {
        res = await fetch(`${apiBase}/api/admin/chat-messages?channel=HUB`, { headers });
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.messages)) {
        const mapped: HubChatEntry[] = [...data.messages].reverse().map((m: any) => ({
          id: m.id,
          user: m.authorName || 'Duelist',
          text: m.content,
          isCensored: Boolean(m.isCensored),
        }));
        setDbChatMessages(mapped);
      }
    } catch {
      // Preserve current messages on transient network errors
    }
  }, [canChat]);

  useEffect(() => {
    if (!canChat) return;
    loadHubChat();
    const poll = setInterval(() => {
      if (!document.hidden) {
        void loadHubChat();
      }
    }, 10_000);
    return () => clearInterval(poll);
  }, [canChat, loadHubChat]);

  const chatMessages: HubChatEntry[] = React.useMemo(() => {
    const list: HubChatEntry[] = [WELCOME_CHAT_MSG];
    if (siteAnnouncement) {
      list.push({
        id: 'royal-decree',
        user: 'Royal Decree',
        text: siteAnnouncement,
      });
    }
    return [...list, ...dbChatMessages];
  }, [siteAnnouncement, dbChatMessages]);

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
    if (current && current.readyState === WebSocket.CONNECTING) {
      return;
    }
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
        if (tempSocket.readyState === WebSocket.OPEN) {
          tempSocket.close();
        }
      }, 1500);
    };
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputMsg.trim();
    if (!canChat || !trimmed) return;

    const apiBase = getApiBaseUrl();
    const senderName = user?.displayName || user?.username || 'You';
    setInputMsg('');

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${apiBase}/api/admin/chat-messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          channel: 'HUB',
          authorId: user?.id ? String(user.id) : undefined,
          authorName: senderName,
          content: trimmed,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setDbChatMessages((prev) => [
          ...prev,
          {
            id: data.message?.id || Date.now(),
            user: senderName,
            text: trimmed,
            isCensored: false,
          },
        ]);
        return;
      }
    } catch {
      // Fallback to local state append if endpoint isn't wired
    }

    setDbChatMessages((prev) => [...prev, { id: Date.now(), user: senderName, text: trimmed }]);
  };

  const getDeckById = (id: string) => availableDecks.find((d) => d.id === id);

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

      <div className="hub-wireframe-layout">
        <div className="hub-left-stack">
          {/* Temporary Alpha Tester Mode Grant Banner for Signed-Up & Verified Users */}
          {(canClaimAlphaTester || isAlphaTester) && (
            <div
              className="cloud-panel"
              style={{
                background:
                  'linear-gradient(135deg, rgba(16, 185, 129, 0.22) 0%, rgba(245, 158, 11, 0.24) 100%)',
                borderColor: '#fde047',
                padding: '18px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px',
              }}
            >
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '16.5px', color: '#fde047' }}>
                  {isAlphaTester
                    ? '🧪 Alpha Tester Mode Active'
                    : '🧪 Alpha Playtester Grant Available!'}
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#f3e8ff' }}>
                  {isAlphaTester
                    ? 'Your account is flagged as an Alpha Tester with 1,000,000 Pony Points and full catalog access.'
                    : 'Verified Alpha testers can claim 1,000,000 Pony Points and unlock every card in the database to test all decks & interactions.'}
                </p>
              </div>
              {canClaimAlphaTester && (
                <button
                  type="button"
                  className="mlp-cloud-btn"
                  style={{ width: 'auto', padding: '11px 22px', fontSize: '14px' }}
                  onClick={() => setShowAlphaTesterModal(true)}
                >
                  🧪 Activate Alpha Tester Mode
                </button>
              )}
            </div>
          )}

          <div className="cloud-panel">
            <h3>☁️ Matchmaking Control Center</h3>

            <div className="matchmaking-grid">
              <div className="match-subbox">
                <span
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 900,
                    color: '#ff9ebb',
                    marginBottom: '10px',
                    textTransform: 'uppercase',
                  }}
                >
                  Match Mode &amp; Series Format
                </span>
                <div className="mode-radio-group">
                  <label className={`mode-radio-label ${matchMode === 'Casual' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchMode"
                      checked={matchMode === 'Casual'}
                      onChange={() => setMatchMode('Casual')}
                    />
                    Casual
                  </label>
                  <label className={`mode-radio-label ${matchMode === 'Ranked' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchMode"
                      checked={matchMode === 'Ranked'}
                      onChange={() => setMatchMode('Ranked')}
                    />
                    Ranked (5 Placement Seeding)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO1' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO1'}
                      onChange={() => setMatchFormat('BO1')}
                    />
                    ⚡ Best of 1 (BO1)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO3' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO3'}
                      onChange={() => setMatchFormat('BO3')}
                    />
                    🏆 Best of 3 (BO3 • Up to 3 Decks)
                  </label>
                </div>
              </div>

              <div className="match-subbox">
                <span
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 900,
                    color: '#ff9ebb',
                    marginBottom: '10px',
                    textTransform: 'uppercase',
                  }}
                >
                  Deckbox Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS} Saved)
                </span>
                <div className="deck-select-inner">
                  <div className="deckbox-summary-chips">
                    {activeDeckboxIds.map((id, idx) => {
                      const d = getDeckById(id);
                      const isLead = idx === 0;
                      return (
                        <div
                          key={id}
                          className={`deckbox-summary-chip ${isLead ? 'lead' : ''}`}
                        >
                          <span>
                            {isLead ? '★ ' : `${idx + 1}. `}
                            {d ? d.name : id}
                          </span>
                          <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                            {d?.element || ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="mlp-cloud-btn secondary"
                    onClick={() => {
                      setDeckboxNotice(null);
                      setShowDeckPickerModal(true);
                    }}
                  >
                    🃏 Manage Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="mlp-cloud-btn"
              onClick={() => queueWithDeck(selectedDeck, matchMode, matchFormat, activeDeckboxIds)}
            >
              ✨ START {matchMode.toUpperCase()} ({matchFormat}) MATCH ✨
            </button>
          </div>

          <div className="cloud-panel quick-play-module">
            <h3 style={{ marginBottom: '6px', color: '#fffdf7' }}>
              ⚡ Quick Play (Single Starter Duel)
            </h3>
            <p style={{ fontSize: '13.5px', color: '#fce7f3', marginBottom: '16px', maxWidth: '520px' }}>
              Pick any 1 starter deck and jump straight into a fast Best-of-1 casual duel—no 3-deck box needed!
            </p>
            <button
              type="button"
              className="mlp-cloud-btn"
              style={{ maxWidth: '300px', padding: '12px 26px', fontSize: '15px' }}
              onClick={() => setShowQuickPlayStarterModal(true)}
            >
              🚀 Quick Play (Pick a Starter)
            </button>
          </div>

          <div className="lobby-dual-grid">
            <div className="cloud-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0 }}>🎮 Live Matches &amp; Lobbies</h3>
                <button
                  type="button"
                  className="mlp-cloud-btn secondary small-pill"
                  onClick={handleRefreshRooms}
                >
                  🔄 Refresh
                </button>
              </div>

              <form
                onSubmit={handleJoinByCode}
                style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}
              >
                <input
                  type="text"
                  className="hub-input"
                  placeholder="Enter Room Code (e.g. AB12CD)"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  maxLength={8}
                  style={{ padding: '8px 12px', fontSize: '12.5px' }}
                />
                <button
                  type="submit"
                  className="mlp-cloud-btn secondary small-pill"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  Join Code
                </button>
                {isAdmin && joinCodeInput.trim().length > 0 && (
                  <button
                    type="button"
                    className="mlp-cloud-btn small-pill"
                    style={{
                      background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                      borderColor: '#fca5a5',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => handleAdminDestroyRoom(joinCodeInput)}
                    title="Admin: Force-close room by code"
                  >
                    💥 Destroy
                  </button>
                )}
              </form>

              {liveRooms.length === 0 ? (
                <div
                  style={{
                    padding: '28px 16px',
                    textAlign: 'center',
                    color: '#e9d5ff',
                    background: 'rgba(18, 5, 29, 0.5)',
                    borderRadius: '20px',
                    border: '1.5px dashed rgba(255, 158, 187, 0.4)',
                    fontSize: '13.5px',
                  }}
                >
                  No open or active public lobbies right now. Host a room or start Quick Play!
                </div>
              ) : (
                <div className="live-rooms-list">
                  {liveRooms.map((room) => (
                    <div key={room.code} className="live-room-row">
                      <div className="live-room-meta">
                        <span className="live-room-title">
                          {room.hasPassword ? '🔒 ' : '🌐 '}
                          {room.name}{' '}
                          <span style={{ fontSize: '11px', color: '#fde047' }}>
                            [{room.code}]
                          </span>
                        </span>
                        <span className="live-room-sub">
                          Host: {room.host} • {room.mode} • <strong>{room.matchFormat || 'BO1'}</strong> • {room.playerCount}/2 Players • {room.status}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {room.status === 'Waiting' && room.playerCount < 2 ? (
                          <button
                            type="button"
                            className="mlp-cloud-btn small-pill"
                            onClick={() => handleRoomButtonClick(room, 'JOIN')}
                          >
                            ⚔️ Join
                          </button>
                        ) : room.allowSpectators ? (
                          <button
                            type="button"
                            className="mlp-cloud-btn secondary small-pill"
                            onClick={() => handleRoomButtonClick(room, 'SPECTATE')}
                          >
                            👁️ Spectate
                          </button>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: '#f472b6', fontWeight: 800 }}>
                            🚫 Private View
                          </span>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            className="mlp-cloud-btn small-pill"
                            style={{
                              background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                              borderColor: '#fca5a5',
                              padding: '7px 12px',
                            }}
                            onClick={() => handleAdminDestroyRoom(room.code, room.name)}
                            title="Admin: Force-destroy this room"
                          >
                            💥 Destroy
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cloud-panel">
              <h3>🔐 Host Custom / Private Lobby</h3>
              <form className="private-match-form" onSubmit={handleCreatePrivateMatch}>
                <input
                  type="text"
                  className="hub-input"
                  placeholder="Lobby Title (e.g., Friendship Duel)"
                  value={privateRoomName}
                  onChange={(e) => setPrivateRoomName(e.target.value)}
                />
                <input
                  type="password"
                  className="hub-input"
                  placeholder="Password (leave blank for public lobby)"
                  value={privatePassword}
                  onChange={(e) => setPrivatePassword(e.target.value)}
                />
                <label className="spectator-toggle-row">
                  <span>👁️ Allow Spectators to Watch</span>
                  <input
                    type="checkbox"
                    checked={allowSpectators}
                    onChange={(e) => setAllowSpectators(e.target.checked)}
                  />
                </label>
                <button type="submit" className="mlp-cloud-btn" style={{ padding: '12px 20px', fontSize: '14.5px' }}>
                  ✨ Create {matchFormat} Waiting Lobby
                </button>
              </form>
            </div>
          </div>

          <div className="hub-bottom-row">
            <div className="cloud-panel">
              <h3>🏆 Ranked Ladder</h3>
              <div className="coming-soon-leaderboard-box">
                <div style={{ fontSize: '36px' }}>👑✨</div>
                <strong style={{ color: '#ffd700', fontSize: '17px' }}>
                  Season 1 Ranked Active!
                </strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8', lineHeight: 1.45 }}>
                  Complete 5 seeding placement matches in Ranked Mode to calibrate your Equestrian Tier and climb the leaderboard.
                </p>
                {onNavigateTab && (
                  <button
                    type="button"
                    className="mlp-cloud-btn secondary small-pill"
                    style={{ marginTop: '6px' }}
                    onClick={() => onNavigateTab('standings')}
                  >
                    📊 View Standings &amp; Placement Progress
                  </button>
                )}
              </div>
            </div>

            <div className="cloud-panel">
              <h3>✨ Site Updates &amp; Patch Notes</h3>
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
        </div>

        <div className="cloud-panel chat-wireframe-panel">
          <div>
            <h3>💬 Equestrian Community Chat</h3>
            <p style={{ fontSize: '12.5px', color: '#fbcfe8', lineHeight: '1.45', margin: '6px 0 10px' }}>
              {canChat
                ? 'Verified duelist chat is active. Keep discussions friendly and respectful!'
                : 'Restricted Area: Only verified accounts over age 13 may read or post in Community Chat.'}
            </p>
          </div>

          {canChat ? (
            <>
              <div className="chat-wireframe-messages">
                {chatMessages.map((msg, i) => (
                  <div
                    key={msg.id ?? i}
                    className="chat-wireframe-msg"
                    style={msg.isCensored ? { fontStyle: 'italic', opacity: 0.8 } : undefined}
                  >
                    <span className="chat-wireframe-user">{msg.user}:</span> {msg.text}
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="chat-wireframe-form">
                <input
                  type="text"
                  placeholder="Type a message to chat..."
                  value={inputMsg}
                  onChange={(e) => setInputMsg(e.target.value)}
                />
                <button
                  type="submit"
                  className="mlp-cloud-btn secondary"
                  style={{ padding: '10px 20px' }}
                >
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="chat-locked-shield">
              <div style={{ fontSize: '42px' }}>🔒🛡️</div>
              <strong style={{ color: '#ffd700', fontSize: '16px' }}>
                Verified Duelists Only
              </strong>
              <p style={{ fontSize: '13px', color: '#e9d5ff', maxWidth: '300px', lineHeight: 1.5, margin: 0 }}>
                To protect younger players, Community Chat messages and posting are hidden until your account is verified and out of Safe Mode.
              </p>
            </div>
          )}
        </div>
      </div>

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
            <h3
              style={{
                margin: '0 0 10px',
                color: '#fde047',
                fontFamily: 'Nunito, sans-serif',
                fontWeight: 900,
                fontSize: '21px',
              }}
            >
              🧪 Alpha Playtester Grant &amp; Reset Notice
            </h3>
            <p style={{ fontSize: '14px', color: '#f3e8ff', lineHeight: 1.55, margin: '0 0 12px' }}>
              Activating <strong>Alpha Tester Mode</strong> will immediately grant your account:
            </p>
            <ul
              style={{
                margin: '0 0 14px 20px',
                padding: 0,
                color: '#6ee7b7',
                fontSize: '13.5px',
                fontWeight: 800,
                lineHeight: 1.6,
              }}
            >
              <li>🪙 1,000,000 Pony Points</li>
              <li>🃏 Complete Playset Access to Every Card in the Database</li>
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
              <strong>⚠️ Alpha Reset Acknowledgment:</strong> By proceeding, you acknowledge that
              your account is being flagged for <strong>Alpha Testing</strong>, and any Pony Points,
              unlocked cards, or progression earned during the initial Alpha period will likely be{' '}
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
                  : '✅ I Understand — Activate Alpha Tester Mode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REDESIGNED 1–3 DECK LOADOUT PICKER */}
      {showDeckPickerModal && (
        <div
          className="hub-modal-backdrop"
          onClick={() => {
            setDeckboxNotice(null);
            setShowDeckPickerModal(false);
          }}
        >
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
              🃏 Manage Your Deckbox Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Click any deck to add or remove it. Pack 1, 2, or 3 decks—your selection is automatically saved for your account.
            </p>

            {/* Live 3-Slot Preview Bar */}
            <div className="deckbox-slot-strip">
              {[0, 1, 2].map((slotIdx) => {
                const deckId = activeDeckboxIds[slotIdx];
                const deckObj = deckId ? getDeckById(deckId) : null;
                const isLead = slotIdx === 0;
                return (
                  <div
                    key={slotIdx}
                    className={`deckbox-slot-card ${deckObj ? 'filled' : ''} ${
                      isLead && deckObj ? 'lead' : ''
                    }`}
                  >
                    {deckObj ? (
                      <>
                        <img
                          src={deckObj.mane_image_url || CARD_BACK_FALLBACK}
                          alt={deckObj.name}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = CARD_BACK_FALLBACK;
                          }}
                        />
                        <div className="deckbox-slot-info">
                          <span className="deckbox-slot-tag">
                            {isLead ? '★ Lead Deck' : `Slot ${slotIdx + 1}`}
                          </span>
                          <span className="deckbox-slot-name" title={deckObj.name}>
                            {deckObj.name}
                          </span>
                        </div>
                        {activeDeckboxIds.length > 1 && (
                          <button
                            type="button"
                            className="deckbox-slot-remove"
                            title="Remove from loadout"
                            onClick={() => handleToggleDeckInLoadout(deckObj.id)}
                          >
                            ✕
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="deckbox-slot-info" style={{ textAlign: 'center' }}>
                        <span className="deckbox-slot-tag">Slot {slotIdx + 1}</span>
                        <span style={{ fontSize: '11.5px', color: 'var(--ui-text-muted)' }}>
                          Optional
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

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
                  marginTop: '8px',
                }}
              >
                ⚠️ {deckboxNotice}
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
                    <div className="deckbox-option-actions">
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
                            ★ Make Lead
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="mlp-cloud-btn"
                style={{ width: 'auto', padding: '10px 26px', fontSize: '14px' }}
                onClick={() => {
                  setDeckboxNotice(null);
                  setShowDeckPickerModal(false);
                }}
              >
                ✓ Save Loadout ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SINGLE-DECK QUICK PLAY STARTER MODAL */}
      {showQuickPlayStarterModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowQuickPlayStarterModal(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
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
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 900,
                        padding: '4px 12px',
                        borderRadius: '999px',
                        background: isSelected ? '#fde047' : 'rgba(255,255,255,0.12)',
                        color: isSelected ? '#1e1124' : '#fff',
                      }}
                    >
                      {isSelected ? '✓ Selected' : 'Select'}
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
                🚀 Launch Quick Play
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1- OR 2-DECK LOADOUT CONFIRMATION PROMPT */}
      {loadoutConfirmPrompt && (
        <div className="hub-modal-backdrop" onClick={() => setLoadoutConfirmPrompt(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '460px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '19px' }}>
              ⚠️ Confirm {loadoutConfirmPrompt.deckIds.length}-Deck Loadout
            </h3>
            <p style={{ fontSize: '14px', color: '#fbcfe8', margin: '0 0 12px', lineHeight: 1.5 }}>
              Are you sure you wish to submit a{' '}
              <strong>
                {loadoutConfirmPrompt.deckIds.length}-deck
              </strong>{' '}
              loadout?
            </p>
            <div className="deckbox-summary-chips" style={{ marginBottom: '18px' }}>
              {loadoutConfirmPrompt.deckIds.map((id, idx) => {
                const d = getDeckById(id);
                return (
                  <div key={id} className={`deckbox-summary-chip ${idx === 0 ? 'lead' : ''}`}>
                    <span>
                      {idx === 0 ? '★ Lead: ' : `${idx + 1}. `}
                      {d ? d.name : id}
                    </span>
                    <span style={{ color: '#ffd700', fontWeight: 800 }}>{d?.element || ''}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mlp-cloud-btn secondary small-pill"
                onClick={() => {
                  setLoadoutConfirmPrompt(null);
                  setShowDeckPickerModal(true);
                }}
              >
                🃏 Edit Loadout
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
                Yes, Submit ({loadoutConfirmPrompt.deckIds.length}-Deck)
              </button>
            </div>
          </div>
        </div>
      )}

      {passwordPromptRoom && (
        <div className="hub-modal-backdrop" onClick={() => setPasswordPromptRoom(null)}>
          <div
            className="hub-picker-modal"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', color: '#ffd700' }}>
              🔒 Password Required
            </h3>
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

      {isSearchingQueue && (
        <div className="hub-modal-backdrop" onClick={handleCancelQueue}>
          <div
            className="hub-picker-modal"
            style={{ textAlign: 'center', maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '36px', marginBottom: '10px' }}>✨🦄✨</div>
            <h3 style={{ color: '#ffd700', marginBottom: '8px', justifyContent: 'center' }}>
              Matchmaking in Progress
            </h3>
            <div
              style={{
                fontSize: '18px',
                fontWeight: 900,
                color: '#fde047',
                marginBottom: '8px',
              }}
            >
              ⏱️ {formatDuration(queueElapsedSec)} • {activeQueueCriteria.mode} ({activeQueueCriteria.matchFormat})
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