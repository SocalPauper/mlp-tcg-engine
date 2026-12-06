import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../App';
import { API_BASE_URL } from '../config';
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
  const [isSearchingQueue, setIsSearchingQueue] = useState(false);
  const [queueStatusText, setQueueStatusText] = useState('Searching for opponent...');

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
    if (sessionStorage.getItem('mlp_visit_recorded')) return;
    sessionStorage.setItem('mlp_visit_recorded', '1');
    fetch(`${API_BASE_URL}/api/admin/visit`, { method: 'POST' }).catch(() => {});
  }, []);

  const loadSettingsAndAnnouncement = useCallback(async (forceRefresh = false) => {
    try {
      const data = await fetchWithSWR<any>(
        'media:settings',
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/media/settings`);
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
    const token = localStorage.getItem('token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      let res = await fetch(`${API_BASE_URL}/api/admin/chat/feed?channel=HUB`, { headers });
      if (!res.ok) {
        res = await fetch(`${API_BASE_URL}/api/admin/chat-messages?channel=HUB`, { headers });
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
    const token = localStorage.getItem('token');
    Promise.all([
      fetchWithSWR<any[]>(
        `decks:list:${token ? 'auth' : 'guest'}`,
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/decks`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          return res.ok ? res.json() : [];
        },
        { maxAgeMs: 20_000 }
      ),
      fetchWithSWR<any[]>(
        'cards:all',
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/cards`);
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
    return matchFormat === 'BO3' ? base.slice(0, MAX_DECKBOX_SLOTS) : [selectedDeck];
  }, [deckboxIds, selectedDeck, matchFormat]);

  const ensureThreeBo3Decks = useCallback(
    (formatToCheck: 'BO1' | 'BO3', boxToCheck: string[], reasonMessage: string) => {
      if (formatToCheck === 'BO3' && boxToCheck.length < MAX_DECKBOX_SLOTS) {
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
    const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'GET_ROOMS' }));
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ROOMS_LIST' && Array.isArray(data.rooms)) {
          const blocked = destroyedRoomCodesRef.current;
          setLiveRooms(
            data.rooms.filter((r: LobbyRoom) => !blocked.has(String(r.code || '').toUpperCase()))
          );
        } else if (data.type === 'QUEUED') {
          setQueueStatusText(data.message || 'Waiting for opponent...');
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
    if (
      !ensureThreeBo3Decks(
        formatToUse,
        boxIdsToUse,
        'Best-of-3 matches require 3 decks selected in your Deckbox. Pack your 3 decks below first!'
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
    setIsSearchingQueue(true);
    setQueueStatusText(`Joining ${modeToUse} (${formatToUse}) queue...`);
    wsRef.current.send(
      JSON.stringify({
        type: 'QUICK_PLAY',
        token,
        deckId: deckIdToUse,
        deckboxIds: formatToUse === 'BO3' ? boxIdsToUse : [deckIdToUse],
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
      !ensureThreeBo3Decks(
        matchFormat,
        activeDeckboxIds,
        'Best-of-3 matches require 3 decks selected in your Deckbox. Pack your 3 decks below first!'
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
      room.matchFormat === 'BO3' &&
      !ensureThreeBo3Decks(
        'BO3',
        activeDeckboxIds,
        'This match is Best-of-3 (BO3). Please select 3 decks in your Deckbox first before joining!'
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

    const wsUrl = API_BASE_URL.replace(/^http/, 'ws');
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

    const senderName = user?.displayName || user?.username || 'You';
    setInputMsg('');

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}/api/admin/chat-messages`, {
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
                      onChange={() => {
                        setMatchFormat('BO1');
                        setDeckboxNotice(null);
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
                  {matchFormat === 'BO3'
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
                  {matchFormat === 'BO3' && (
                    <div style={{ fontSize: '11.5px', color: '#fbcfe8' }}>
                      Box:{' '}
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
                    🃏 {matchFormat === 'BO3' ? 'Manage 3-Deck Box' : 'Choose Deck'} ({availableDecks.length})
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
              ⚡ Quick Play (Starter Decks Only)
            </h3>
            <p style={{ fontSize: '13.5px', color: '#fce7f3', marginBottom: '16px', maxWidth: '520px' }}>
              Pick one of the six Mane 6 starter decks and jump straight into a balanced casual duel!
            </p>
            <button
              type="button"
              className="mlp-cloud-btn"
              style={{ maxWidth: '300px', padding: '12px 26px', fontSize: '15px' }}
              onClick={() => setShowQuickPlayStarterModal(true)}
            >
              🚀 Quick Play (Pick Starter)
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
                          Host: {room.host} • {room.mode} • {room.matchFormat || 'BO1'} • {room.playerCount}/2 Players • {room.status}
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
              🃏 {matchFormat === 'BO3' ? 'Pack Your 3-Deck Box' : 'Select Your Active Deck'}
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
              {matchFormat === 'BO3'
                ? `Click a card to set your Lead/Game 1 deck, or use "+ Box" to pack up to ${MAX_DECKBOX_SLOTS} decks for between-game swaps:`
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
                      if (matchFormat !== 'BO3') {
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
                    {matchFormat === 'BO3' && (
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
              {matchFormat === 'BO3' ? `Done (${activeDeckboxIds.length}/${MAX_DECKBOX_SLOTS} Packed)` : 'Close'}
            </button>
          </div>
        </div>
      )}

      {showQuickPlayStarterModal && (
        <div className="hub-modal-backdrop" onClick={() => setShowQuickPlayStarterModal(false)}>
          <div className="hub-picker-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', color: '#ffd700', fontFamily: 'Nunito, sans-serif', fontWeight: 900, fontSize: '20px' }}>
              ⚡ Quick Play — Choose Your Starter Deck
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              Select which Mane 6 starter deck you want to pilot before entering the queue:
            </p>

            <div className="hub-picker-grid">
              {starterDecks.map((starter) => (
                <div
                  key={starter.id}
                  className={`hub-deck-option ${quickPlayStarterId === starter.id ? 'selected' : ''}`}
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
                    {starter.element}
                  </span>
                </div>
              ))}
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
                  queueWithDeck(quickPlayStarterId, 'Casual', matchFormat, [quickPlayStarterId]);
                }}
              >
                🚀 Launch Quick Play!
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
```[cite: 12]

---

### 2. `1_frontend/src/components/MatchLobbyView.tsx`

```tsx
import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { fetchWithSWR } from '../utils/tabCache';
import './MatchLobbyView.css';

export interface LobbySeatInfo {
  displayName: string;
  deckId?: string;
  deckName?: string;
  deckboxIds?: string[];
  leader?: {
    id: string;
    name: string;
    element?: string;
    imageUrl?: string;
  } | null;
  ready: boolean;
  isConnected: boolean;
  isGuest: boolean;
}

export interface LobbySnapshot {
  roomCode: string;
  roomName: string;
  mode: string;
  matchFormat?: 'BO1' | 'BO3';
  isPrivate: boolean;
  isRandomMatch: boolean;
  allowSpectators: boolean;
  createdAt: number;
  expiresAt: number;
  seats: {
    '0': LobbySeatInfo | null;
    '1': LobbySeatInfo | null;
  };
  spectatorCount: number;
}

interface SelectableDeck {
  id: string;
  name: string;
  element: string;
  is_starter: boolean;
}

interface MatchLobbyViewProps {
  ws: WebSocket;
  lobby: LobbySnapshot;
  seat: '0' | '1' | 'spectator';
  onLeaveLobby: () => void;
}

const CARD_BACK_URL = 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
const MAX_DECKBOX_SLOTS = 3;

export default function MatchLobbyView({
  ws,
  lobby,
  seat,
  onLeaveLobby,
}: MatchLobbyViewProps) {
  const normalizedSeat = String(seat) as '0' | '1' | 'spectator';
  const isBo3 = lobby.matchFormat === 'BO3';
  const [copiedCode, setCopiedCode] = useState(false);
  const [decks, setDecks] = useState<SelectableDeck[]>([]);
  const [deckboxSlots, setDeckboxSlots] = useState<string[]>(['starter-sd01']);
  const [bo3PromptBanner, setBo3PromptBanner] = useState<string | null>(null);
  const [pendingReady, setPendingReady] = useState<boolean | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((lobby.expiresAt - Date.now()) / 1000))
  );

  const mySeatInfo =
    normalizedSeat === '0' || normalizedSeat === '1' ? lobby.seats[normalizedSeat] : null;
  const bothSeated = Boolean(lobby.seats['0'] && lobby.seats['1']);

  useEffect(() => {
    setPendingReady(null);
    if (mySeatInfo) {
      const fromLobby =
        Array.isArray(mySeatInfo.deckboxIds) && mySeatInfo.deckboxIds.length > 0
          ? mySeatInfo.deckboxIds
          : [mySeatInfo.deckId || 'starter-sd01'];
      const trimmed = fromLobby.slice(0, MAX_DECKBOX_SLOTS);
      setDeckboxSlots(trimmed);
      if (isBo3 && trimmed.length < MAX_DECKBOX_SLOTS) {
        setBo3PromptBanner(
          `Best-of-3 loadout: select up to ${MAX_DECKBOX_SLOTS} decks in your Deckbox so you can swap between games.`
        );
      } else if (trimmed.length >= MAX_DECKBOX_SLOTS) {
        setBo3PromptBanner(null);
      }
    }
  }, [lobby, mySeatInfo?.deckId, mySeatInfo?.deckboxIds, isBo3]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.floor((lobby.expiresAt - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [lobby.expiresAt]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const applyDeckRows = (rows: any) => {
      if (Array.isArray(rows) && rows.length > 0) {
        const filtered = token
          ? rows
          : rows.filter((d: any) => d.is_starter || String(d.id).startsWith('starter-'));
        setDecks(
          filtered.map((d: any) => ({
            id: d.id,
            name: d.name,
            element: d.element || 'Everyday',
            is_starter: Boolean(d.is_starter || String(d.id).startsWith('starter-')),
          }))
        );
      }
    };

    fetchWithSWR<any[]>(
      `decks:list:${token ? 'auth' : 'guest'}`,
      async () => {
        const res = await fetch(`${API_BASE_URL}/api/decks`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        return res.ok ? res.json() : [];
      },
      {
        maxAgeMs: 20_000,
        onBackgroundUpdate: applyDeckRows,
      }
    )
      .then(applyDeckRows)
      .catch(() => {});
  }, []);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(lobby.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const syncDeckSelection = (nextSlots: string[]) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const primaryDeckId = nextSlots[0] || 'starter-sd01';
    const token = localStorage.getItem('token') || undefined;
    localStorage.setItem('mlp_last_deck_id', primaryDeckId);
    setDeckboxSlots(nextSlots);
    setPendingReady(false);
    if (!isBo3 || nextSlots.length >= MAX_DECKBOX_SLOTS) {
      setBo3PromptBanner(null);
    }
    ws.send(
      JSON.stringify({
        type: 'LOBBY_CHANGE_DECK',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        deckId: primaryDeckId,
        deckboxIds: isBo3 ? nextSlots : [primaryDeckId],
      })
    );
  };

  const handleAddDeckboxSlot = () => {
    if (deckboxSlots.length >= MAX_DECKBOX_SLOTS) return;
    const fallbackDeck =
      decks.find((d) => !deckboxSlots.includes(d.id))?.id ||
      decks[0]?.id ||
      'starter-sd01';
    syncDeckSelection([...deckboxSlots, fallbackDeck]);
  };

  const handleToggleReady = () => {
    if (!mySeatInfo) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      alert('Connection to lobby was interrupted. Please close and re-open the lobby.');
      return;
    }
    const currentEffectiveReady =
      pendingReady !== null ? pendingReady : Boolean(mySeatInfo.ready);
    const nextReady = !currentEffectiveReady;

    if (isBo3 && nextReady && deckboxSlots.length < MAX_DECKBOX_SLOTS) {
      setBo3PromptBanner(
        `Please select ${MAX_DECKBOX_SLOTS} decks in your BO3 Deckbox before readying up. A swap slot has been opened for you.`
      );
      handleAddDeckboxSlot();
      return;
    }

    setBo3PromptBanner(null);
    const token = localStorage.getItem('token') || undefined;
    const activeDeckId = deckboxSlots[0] || mySeatInfo.deckId || 'starter-sd01';
    setPendingReady(nextReady);
    ws.send(
      JSON.stringify({
        type: 'LOBBY_READY',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
        deckId: activeDeckId,
        deckboxIds: isBo3 ? deckboxSlots : [activeDeckId],
        ready: nextReady,
      })
    );
  };

  const handleDeckChange = (newDeckId: string) => {
    const updated = [newDeckId, ...deckboxSlots.slice(1)];
    syncDeckSelection(updated);
  };

  const handleDeckboxSlotChange = (slotIdx: number, newDeckId: string) => {
    const updated = [...deckboxSlots];
    updated[slotIdx] = newDeckId;
    syncDeckSelection(updated);
  };

  const handleRemoveDeckboxSlot = (slotIdx: number) => {
    if (slotIdx === 0 || deckboxSlots.length <= 1) return;
    const updated = deckboxSlots.filter((_, idx) => idx !== slotIdx);
    syncDeckSelection(updated);
  };

  const handleKickChallenger = () => {
    if (!ws || ws.readyState !== WebSocket.OPEN || normalizedSeat !== '0') return;
    const token = localStorage.getItem('token') || undefined;
    ws.send(
      JSON.stringify({
        type: 'LOBBY_KICK_GUEST',
        token,
        roomCode: lobby.roomCode,
        seat: normalizedSeat,
      })
    );
  };

  const handleLeave = () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    onLeaveLobby();
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const renderSeatCard = (slotKey: '0' | '1', label: string) => {
    const info = lobby.seats[slotKey];
    const isMe = normalizedSeat === slotKey;
    const effectiveReady =
      isMe && pendingReady !== null ? pendingReady : Boolean(info?.ready);

    return (
      <div
        className={`lobby-seat-card ${info ? 'occupied' : ''} ${
          effectiveReady ? 'is-ready' : ''
        }`}
      >
        <span className="lobby-seat-role">
          {label} {isMe ? '(You)' : ''}
        </span>

        {info ? (
          <>
            <div className="lobby-leader-frame">
              <img
                src={info.leader?.imageUrl || CARD_BACK_URL}
                alt={info.leader?.name || 'Main Character'}
              />
            </div>

            <div className="lobby-player-name">
              <span>{info.displayName}</span>
              {info.isGuest && <span className="lobby-guest-tag">Guest</span>}
            </div>

            <div className="lobby-deck-badge">
              🃏 {info.deckName || 'Starter Deck'}
              {isBo3 && (
                <span>
                  {' '}
                  • Deckbox ({(isMe ? deckboxSlots.length : info.deckboxIds?.length) || 1}/
                  {MAX_DECKBOX_SLOTS})
                </span>
              )}
            </div>

            {isMe && decks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                {isBo3 && (bo3PromptBanner || deckboxSlots.length < MAX_DECKBOX_SLOTS) && (
                  <div
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 800,
                      color: '#fde047',
                      background: 'rgba(245, 158, 11, 0.16)',
                      border: '1.5px solid #ffd700',
                      borderRadius: '10px',
                      padding: '7px 10px',
                      textAlign: 'left',
                    }}
                  >
                    {bo3PromptBanner ||
                      `BO3 Loadout: Select up to ${MAX_DECKBOX_SLOTS} decks below to swap between games.`}
                  </div>
                )}

                <select
                  className="lobby-deck-select"
                  value={deckboxSlots[0] || info.deckId || 'starter-sd01'}
                  onChange={(e) => handleDeckChange(e.target.value)}
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isBo3 ? `Game 1 Deck: ${d.name} (${d.element})` : `${d.name} (${d.element})`}
                    </option>
                  ))}
                </select>

                {isBo3 &&
                  Array.from({ length: MAX_DECKBOX_SLOTS - 1 }, (_, idx) => {
                    const slotIdx = idx + 1;
                    const slotNum = idx + 2;
                    const currentVal = deckboxSlots[slotIdx] || '';
                    return (
                      <div key={`box-slot-${slotNum}`} style={{ display: 'flex', gap: '4px' }}>
                        <select
                          className="lobby-deck-select"
                          value={currentVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            const updated = [...deckboxSlots];
                            updated[slotIdx] = val;
                            syncDeckSelection(updated);
                          }}
                        >
                          <option value="">{`Select Swap Deck #${slotNum} (Up to 3)...`}</option>
                          {decks.map((d) => (
                            <option key={d.id} value={d.id}>
                              Swap #{slotNum}: {d.name} ({d.element})
                            </option>
                          ))}
                        </select>
                        {currentVal && (
                          <button
                            type="button"
                            className="lobby-kick-btn"
                            style={{ padding: '0 8px' }}
                            onClick={() => handleRemoveDeckboxSlot(slotIdx)}
                            title="Remove swap deck"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            <div className={`lobby-status-pill ${effectiveReady ? 'ready' : ''}`}>
              {effectiveReady ? '✓ Ready to Duel' : '⏳ Selecting / Not Ready'}
            </div>

            {normalizedSeat === '0' && slotKey === '1' && (
              <button
                type="button"
                className="lobby-kick-btn"
                onClick={handleKickChallenger}
              >
                ✖ Remove Player
              </button>
            )}
          </>
        ) : (
          <div className="lobby-empty-seat">
            <div className="lobby-waiting-orb">🦄</div>
            <strong style={{ color: '#fff', fontSize: '16px' }}>Waiting for Opponent...</strong>
            <span style={{ fontSize: '13px', maxWidth: '240px', lineHeight: 1.45 }}>
              Share room code <strong>{lobby.roomCode}</strong> or wait for a duelist to join from Live Lobbies.
            </span>
          </div>
        )}
      </div>
    );
  };

  const isCurrentlyReady =
    pendingReady !== null ? pendingReady : Boolean(mySeatInfo?.ready);

  return (
    <div className="lobby-viewport">
      <div className="lobby-cloud-card">
        <div className="lobby-header">
          <div>
            <div className="lobby-mode-kicker">
              {lobby.isPrivate ? '🔒 Private Match Lobby' : '🌐 Open Match Lobby'} • {lobby.mode} •{' '}
              {isBo3 ? '🏆 Best of 3 (Up to 3 Decks)' : '⚡ Best of 1'}
            </div>
            <h2 className="lobby-title">{lobby.roomName}</h2>
          </div>

          <div className="lobby-header-pills">
            <button type="button" className="lobby-code-pill" onClick={handleCopyCode}>
              Room Code: {lobby.roomCode} {copiedCode ? '✓ Copied!' : '📋'}
            </button>
            <span
              className="lobby-ttl-pill"
              title="Inactive lobbies automatically close to prevent abandoned rooms"
            >
              ⏳ Auto-close in {mins}:{secs}
            </span>
          </div>
        </div>

        <div className="lobby-seats-stage">
          {renderSeatCard('0', 'Host (Seat 1)')}
          <div className="lobby-vs-divider" aria-hidden="true">
            <div className="lobby-vs-medallion">VS</div>
          </div>
          {renderSeatCard('1', 'Challenger (Seat 2)')}
        </div>

        <div className="lobby-footer-bar">
          <button
            type="button"
            className="lobby-leave-btn"
            style={{ position: 'relative', zIndex: 10 }}
            onClick={handleLeave}
          >
            {normalizedSeat === '0' ? '✖ Close Lobby' : '← Leave Lobby'}
          </button>

          <div className="lobby-hint-text" style={{ pointerEvents: 'none' }}>
            {!bothSeated
              ? '✨ Waiting for a challenger to join this room...'
              : isBo3
              ? '🏆 Best-of-3 ready! Pack up to 3 decks in your Deckbox to swap between games.'
              : '⚔️ Both players seated! Click Ready to launch the match.'}
          </div>

          {mySeatInfo && (
            <button
              type="button"
              className={`lobby-ready-btn ${isCurrentlyReady ? 'is-ready' : ''}`}
              style={{ position: 'relative', zIndex: 10, pointerEvents: 'auto' }}
              onClick={handleToggleReady}
            >
              {isCurrentlyReady ? '✓ Ready! (Click to Unready)' : '✨ Ready Up!'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}