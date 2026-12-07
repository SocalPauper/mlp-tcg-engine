import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../App';
import { getApiBaseUrl, getWsBaseUrl } from '../config';
import { fetchWithSWR } from '../utils/tabCache';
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

interface MainHubProps {
  onMatchJoined: (
    ws: WebSocket,
    state: LiveGameState,
    seat: '0' | '1' | 'spectator',
    lobby?: LobbySnapshot
  ) => void;
  onNavigateTab?: (tab: string) => void;
}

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

const WELCOME_CHAT_MSG: HubChatEntry = {
  id: 'welcome-celestia',
  user: 'Princess Celestia',
  text: 'Welcome, verified duelists of Equestria! Share your deck tech and good sportsmanship here. ✨',
};

const MAX_DECKBOX_SLOTS = 3;

export default function MainHub({ onMatchJoined, onNavigateTab }: MainHubProps) {
  const { user } = useAuth();
  const isGuest = !user;
  const isAdmin = Boolean(user?.isAdmin === true || user?.is_admin === true);
  const isSafeMode = user?.isSafeMode ?? true;
  const canChat = Boolean(user && !isSafeMode && (user.isVerified || isAdmin));

  const wsRef = useRef<WebSocket | null>(null);
  const handoffToMatchRef = useRef<boolean>(false);
  const destroyedRoomCodesRef = useRef<Set<string>>(new Set());

  const [starterDecks, setStarterDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [availableDecks, setAvailableDecks] = useState<SelectableDeck[]>(DEFAULT_STARTER_DECKS);
  const [liveRooms, setLiveRooms] = useState<LobbyRoom[]>([]);

  const [matchMode, setMatchMode] = useState<'Casual' | 'Ranked'>('Casual');
  const [matchFormat, setMatchFormat] = useState<'BO1' | 'BO3'>('BO1');
  const [selectedDeck, setSelectedDeck] = useState<string>(() => {
    return localStorage.getItem('mlp_last_deck_id') || 'starter-sd01';
  });
  const [deckboxIds, setDeckboxIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('mlp_last_deck_id') || 'starter-sd01';
    return [saved];
  });
  const [deckboxNotice, setDeckboxNotice] = useState<string | null>(null);
  const [showDeckPickerModal, setShowDeckPickerModal] = useState(false);

  const [showQuickPlayStarterModal, setShowQuickPlayStarterModal] = useState(false);
  const [quickPlayStarterId, setQuickPlayStarterId] = useState<string>('starter-sd01');
  const [quickPlayExtraDeckIds, setQuickPlayExtraDeckIds] = useState<string[]>([
    'starter-sd02',
    'starter-sd03',
  ]);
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

  useEffect(() => {
    localStorage.setItem('mlp_last_deck_id', selectedDeck);
    setDeckboxIds((prev) => {
      const rest = prev.filter((id) => id !== selectedDeck).slice(0, MAX_DECKBOX_SLOTS - 1);
      return [selectedDeck, ...rest];
    });
  }, [selectedDeck]);

  const toggleDeckInDeckbox = (deckId: string) => {
    if (deckId === selectedDeck) return;
    setDeckboxIds((prev) => {
      const base = prev.includes(selectedDeck) ? prev : [selectedDeck, ...prev];
      if (base.includes(deckId)) {
        return base.filter((id) => id !== deckId);
      }
      if (base.length >= MAX_DECKBOX_SLOTS) {
        return [...base.slice(0, MAX_DECKBOX_SLOTS - 1), deckId];
      }
      return [...base, deckId];
    });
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
            'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp',
        }));

        const filtered = isGuest ? mapped.filter((d) => d.is_starter) : mapped;
        if (filtered.length > 0) {
          setAvailableDecks(filtered);
          if (!filtered.some((d) => d.id === selectedDeck)) {
            setSelectedDeck(filtered[0].id);
          }
        }
      })
      .catch((err) => console.error('Error loading decks:', err));
  }, [isGuest]);

  const activeDeckboxIds = React.useMemo(() => {
    const base = deckboxIds.includes(selectedDeck)
      ? deckboxIds
      : [selectedDeck, ...deckboxIds];
    return matchFormat === 'BO3' || matchMode === 'Casual'
      ? base.slice(0, MAX_DECKBOX_SLOTS)
      : [selectedDeck];
  }, [deckboxIds, selectedDeck, matchFormat, matchMode]);

  const ensureThreeDecksRequired = useCallback(
    (
      modeToCheck: 'Casual' | 'Ranked',
      formatToCheck: 'BO1' | 'BO3',
      boxToCheck: string[],
      reasonMessage: string
    ) => {
      const requiresThree = formatToCheck === 'BO3' || modeToCheck === 'Casual';
      if (requiresThree && boxToCheck.length < MAX_DECKBOX_SLOTS) {
        setDeckboxNotice(reasonMessage);
        setShowDeckPickerModal(true);
        return false;
      }
      return true;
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

  const queueWithDeck = (
    deckIdToUse: string,
    modeToUse: 'Casual' | 'Ranked',
    formatToUse: 'BO1' | 'BO3' = matchFormat,
    boxIdsToUse: string[] = activeDeckboxIds
  ) => {
    const normalizedBox = Array.from(new Set([deckIdToUse, ...boxIdsToUse])).slice(
      0,
      MAX_DECKBOX_SLOTS
    );
    if (
      !ensureThreeDecksRequired(
        modeToUse,
        formatToUse,
        normalizedBox,
        'Casual and Best-of-3 matches require 3 decks in your Deckbox. Select 3 decks first!'
      )
    ) {
      return;
    }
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

  const handleCancelQueue = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CANCEL_QUICK_PLAY' }));
    }
    setIsSearchingQueue(false);
  };

  const handleCreatePrivateMatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !ensureThreeDecksRequired(
        matchMode,
        matchFormat,
        activeDeckboxIds,
        'Casual and Best-of-3 lobbies require 3 decks in your Deckbox. Select 3 decks first!'
      )
    ) {
      return;
    }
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

  const executeRoomAction = (room: LobbyRoom, action: 'JOIN' | 'SPECTATE', suppliedPass = '') => {
    if (
      action === 'JOIN' &&
      !ensureThreeDecksRequired(
        room.mode || 'Casual',
        room.matchFormat || 'BO1',
        activeDeckboxIds,
        'This match requires 3 decks in your Deckbox before joining. Please select 3 decks first!'
      )
    ) {
      return;
    }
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

  const currentDeckObj = availableDecks.find((d) => d.id === selectedDeck) || availableDecks[0];

  const resolvedQuickPlayBox = React.useMemo(() => {
    const others = quickPlayExtraDeckIds.filter((id) => id !== quickPlayStarterId);
    const fallbackPool = starterDecks.map((d) => d.id).filter((id) => id !== quickPlayStarterId);
    const combined = [quickPlayStarterId, ...others, ...fallbackPool];
    return Array.from(new Set(combined)).slice(0, MAX_DECKBOX_SLOTS);
  }, [quickPlayStarterId, quickPlayExtraDeckIds, starterDecks]);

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
                      onChange={() => {
                        setMatchMode('Casual');
                        if (deckboxIds.length < MAX_DECKBOX_SLOTS) {
                          setDeckboxNotice(
                            'Casual matches require 3 decks in your Deckbox. Pick 3 decks to continue.'
                          );
                          setShowDeckPickerModal(true);
                        }
                      }}
                    />
                    Casual (3 Decks Required)
                  </label>
                  <label className={`mode-radio-label ${matchMode === 'Ranked' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchMode"
                      checked={matchMode === 'Ranked'}
                      onChange={() => {
                        setMatchMode('Ranked');
                        if (matchFormat !== 'BO3') setDeckboxNotice(null);
                      }}
                    />
                    Ranked (5 Placement Seeding)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO1' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO1'}
                      onChange={() => {
                        setMatchFormat('BO1');
                        if (matchMode !== 'Casual') setDeckboxNotice(null);
                      }}
                    />
                    ⚡ Best of 1 (BO1)
                  </label>
                  <label className={`mode-radio-label ${matchFormat === 'BO3' ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="matchFormat"
                      checked={matchFormat === 'BO3'}
                      onChange={() => {
                        setMatchFormat('BO3');
                        if (deckboxIds.length < MAX_DECKBOX_SLOTS) {
                          setDeckboxNotice(
                            'Best-of-3 selected: pack 3 decks in your Deckbox so you can swap between games.'
                          );
                          setShowDeckPickerModal(true);
                        }
                      }}
                    />
                    🏆 Best of 3 (BO3 • 3-Deck Box)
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
                  {matchFormat === 'BO3' || matchMode === 'Casual'
                    ? `Deckbox Loadout (${activeDeckboxIds.length}/${MAX_DECKBOX_SLOTS} Decks)`
                    : 'Active Deck'}
                </span>
                <div className="deck-select-inner">
                  <div className="deck-current-name">
                    <span>{currentDeckObj ? currentDeckObj.name : 'Default Starter'}</span>
                    <span style={{ fontSize: '11px', color: '#ffd700' }}>
                      {currentDeckObj?.element}
                    </span>
                  </div>
                  {(matchFormat === 'BO3' || matchMode === 'Casual') && (
                    <div style={{ fontSize: '11.5px', color: '#fbcfe8' }}>
                      Box ({activeDeckboxIds.length}/{MAX_DECKBOX_SLOTS}):{' '}
                      {activeDeckboxIds
                        .map((id) => availableDecks.find((d) => d.id === id)?.name || id)
                        .join(' • ')}
                    </div>
                  )}
                  <button
                    type="button"
                    className="mlp-cloud-btn secondary"
                    onClick={() => {
                      setDeckboxNotice(null);
                      setShowDeckPickerModal(true);
                    }}
                  >
                    🃏 {matchFormat === 'BO3' || matchMode === 'Casual' ? 'Manage 3-Deck Box' : 'Choose Deck'} ({availableDecks.length})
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
              ⚡ Quick Play (3-Deck Starter Box)
            </h3>
            <p style={{ fontSize: '13.5px', color: '#fce7f3', marginBottom: '16px', maxWidth: '520px' }}>
              Select your lead starter deck plus 2 backup starter decks (3 decks total) and jump into a casual duel!
            </p>
            <button
              type="button"
              className="mlp-cloud-btn"
              style={{ maxWidth: '300px', padding: '12px 26px', fontSize: '15px' }}
              onClick={() => setShowQuickPlayStarterModal(true)}
            >
              🚀 Quick Play (Pick 3 Starters)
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
              🃏 {matchFormat === 'BO3' || matchMode === 'Casual' ? 'Pack Your 3-Deck Box' : 'Select Your Active Deck'}
            </h3>
            {deckboxNotice && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1.5px solid #ffd700',
                  borderRadius: '14px',
                  padding: '10px 14px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#fde047',
                  marginBottom: '8px',
                }}
              >
                ⚠️ {deckboxNotice}
              </div>
            )}
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              {matchFormat === 'BO3' || matchMode === 'Casual'
                ? `Click a card to set your Lead deck, or use "+ Box" to pack ${MAX_DECKBOX_SLOTS} decks for your match:`
                : 'Choose any of your built decks or official starter decks for matchmaking and private rooms:'}
            </p>

            <div className="hub-picker-grid">
              {availableDecks.map((deck) => {
                const isLead = selectedDeck === deck.id;
                const inBox = activeDeckboxIds.includes(deck.id);
                return (
                  <div
                    key={deck.id}
                    className={`hub-deck-option ${isLead || inBox ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedDeck(deck.id);
                      if (matchFormat !== 'BO3' && matchMode !== 'Casual') {
                        setDeckboxNotice(null);
                        setShowDeckPickerModal(false);
                      }
                    }}
                  >
                    <img
                      src={
                        deck.mane_image_url ||
                        'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp'
                      }
                      alt={deck.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
                      }}
                    />
                    <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{deck.name}</strong>
                    <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                      {deck.element} {deck.is_starter ? '• Starter' : '• Custom'}
                    </span>
                    {(matchFormat === 'BO3' || matchMode === 'Casual') && (
                      <button
                        type="button"
                        className="mlp-cloud-btn secondary small-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleDeckInDeckbox(deck.id);
                        }}
                      >
                        {isLead ? '★ Lead Deck' : inBox ? '✓ In Box' : '+ Box'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="mlp-cloud-btn secondary"
              onClick={() => {
                setDeckboxNotice(null);
                setShowDeckPickerModal(false);
              }}
            >
              {matchFormat === 'BO3' || matchMode === 'Casual'
                ? `Done (${activeDeckboxIds.length}/${MAX_DECKBOX_SLOTS} Packed)`
                : 'Close'}
            </button>
          </div>
        </div>
      )}

      {showQuickPlayStarterModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowQuickPlayStarterModal(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
              ⚡ Quick Play — Choose 3 Starter Decks
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Click a starter for your Lead deck ({resolvedQuickPlayBox.length}/{MAX_DECKBOX_SLOTS} decks selected):
            </p>

            <div className="hub-picker-grid">
              {starterDecks.map((starter) => {
                const isLead = quickPlayStarterId === starter.id;
                const isIncluded = resolvedQuickPlayBox.includes(starter.id);
                return (
                  <div
                    key={starter.id}
                    className={`hub-deck-option ${isLead || isIncluded ? 'selected' : ''}`}
                    onClick={() => setQuickPlayStarterId(starter.id)}
                  >
                    <img
                      src={
                        starter.mane_image_url ||
                        'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp'
                      }
                      alt={starter.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
                      }}
                    />
                    <strong style={{ fontSize: '13px', color: '#fffdf7' }}>{starter.name}</strong>
                    <span style={{ fontSize: '11px', color: '#ffd700', fontWeight: 800 }}>
                      {starter.element} {isLead ? '• Lead' : isIncluded ? '• Box Deck' : ''}
                    </span>
                    <button
                      type="button"
                      className="mlp-cloud-btn secondary small-pill"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isLead) return;
                        setQuickPlayExtraDeckIds((prev) => {
                          if (prev.includes(starter.id)) {
                            return prev.filter((id) => id !== starter.id);
                          }
                          return [...prev.slice(-(MAX_DECKBOX_SLOTS - 2)), starter.id];
                        });
                      }}
                    >
                      {isLead ? '★ Lead' : isIncluded ? '✓ Selected' : '+ Select'}
                    </button>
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
                  setSelectedDeck(quickPlayStarterId);
                  setDeckboxIds(resolvedQuickPlayBox);
                  queueWithDeck(quickPlayStarterId, 'Casual', matchFormat, resolvedQuickPlayBox);
                }}
              >
                🚀 Launch Quick Play ({resolvedQuickPlayBox.length}/3 Decks)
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