import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { useAuth } from '../App';
import { fetchWithSWR, invalidateTabCache } from '../utils/tabCache';
import BackgroundUploader from './BackgroundUploader';
import { SiteUpdateEntry } from './MainHub';
import './AdminPanel.css';

interface UserEntity {
  id: string;
  username: string;
  display_name: string;
  email: string;
  reward_points: number;
  is_verified: boolean;
  is_safe_mode: boolean;
}

interface CardEntity {
  id: string;
  name: string;
  rarity: string;
  card_type: string;
  element: string;
  image_url: string;
}

interface BugComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

interface BugReportItem {
  id: number;
  reporter_name: string;
  category: string;
  room_code: string | null;
  seat: string | null;
  summary: string;
  board_snapshot: any;
  diagnostic_clues: any;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  admin_notes: BugComment[];
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  created_at: string;
  updated_at?: string;
}

interface SiteStatsData {
  newAccountsToday: number;
  newAccountsLast7Days?: number;
  gamesCreated: number;
  gamesPlayedToday: number;
  ponyPointsSpent: number;
  ponyPointsEarned?: number;
  totalWebsiteVisits: number;
  totalRegisteredUsers: number;
  openBugReports: number;
  cachedAt?: string;
  refreshIntervalLabel?: string;
}

interface GlobalAnnouncementItem {
  id: string | number;
  message: string;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface ChatMessageItem {
  id: string | number;
  channel: 'HUB' | 'FAN_PAGE' | string;
  authorName: string;
  authorId?: string;
  content: string;
  isCensored?: boolean;
  createdAt?: string;
}

type AdminTabKey =
  | 'STATS'
  | 'SITE_UPDATES'
  | 'ANNOUNCEMENTS'
  | 'CHAT_MOD'
  | 'BUGS'
  | 'USERS'
  | 'THEME_BINDER'
  | 'AUDIT';

type TicketClassKey = 'BUG' | 'FEATURE' | 'QOL' | 'PROPOSAL';

const R2_UI_ASSETS_BASE = 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/ui_assets';

const UI_ASSET_SLOTS = [
  { key: 'main_menu_background', label: 'Main Menu Background', ratio: '16:9 (1920x1080)' },
  { key: 'main_menu_playmat',    label: 'Playmat Texture',      ratio: '16:9 (1920x1080)' },
  { key: 'menu_card_play',       label: 'Card: Play a Match',   ratio: '5:7 (600x840)' },
  { key: 'menu_card_stable',     label: 'Card: The Stable',     ratio: '5:7 (600x840)' },
  { key: 'menu_card_binder',     label: 'Card: Card Binder',    ratio: '5:7 (600x840)' },
  { key: 'menu_card_shop',       label: 'Card: Canterlot Shop', ratio: '5:7 (600x840)' },
  { key: 'menu_card_arcade',     label: 'Card: Pony Arcade',    ratio: '5:7 (600x840)' },
  { key: 'menu_card_standings',  label: 'Card: Standings',      ratio: '5:7 (600x840)' },
  { key: 'menu_card_account',    label: 'Card: My Account',     ratio: '5:7 (600x840)' },
];

const PRIORITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#38bdf8',
};

const STATUS_COLORS: Record<string, string> = {
  OPEN: '#f43f5e',
  IN_PROGRESS: '#f59e0b',
  RESOLVED: '#10b981',
};

const TICKET_CLASS_META: Record<
  TicketClassKey,
  { label: string; color: string; bg: string }
> = {
  BUG: { label: '🐞 Bug', color: '#fecaca', bg: '#991b1b' },
  FEATURE: { label: '✨ Feature', color: '#e9d5ff', bg: '#6b21a8' },
  QOL: { label: '🎨 QoL', color: '#bae6fd', bg: '#075985' },
  PROPOSAL: { label: '💡 Proposal', color: '#fef08a', bg: '#854d0e' },
};

const BUG_CLASS_STORAGE_KEY = 'equestria_admin_bug_classifications';

function readSavedBugClassifications(): Record<number, TicketClassKey> {
  try {
    const raw = localStorage.getItem(BUG_CLASS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function inferTicketClass(bug: BugReportItem): TicketClassKey {
  const s = `${bug.summary || ''} ${bug.category || ''}`.toLowerCase();
  if (
    bug.category === 'IN_MATCH_GAMEPLAY' ||
    bug.category === 'ENGINE_RULES' ||
    /\b(bug|broken|wrong art|didn't let|doesn't|still bright|crash|error|stuck|missing|max out|glitch|wrong)\b/i.test(
      s
    )
  ) {
    return 'BUG';
  }
  if (/\b(proposal|addendum|roguelike|streak|roadmap|spitballing|idea:)\b/i.test(s)) {
    return 'PROPOSAL';
  }
  if (
    /\b(would be cool|potentially link|top commented|trending|banner formatting|filter|sort|shortcut)\b/i.test(
      s
    )
  ) {
    return 'QOL';
  }
  return 'FEATURE';
}

const PRIORITY_RANK: Record<string, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const ADMIN_TABS: { key: AdminTabKey; label: string }[] = [
  { key: 'STATS', label: '📊 Website Stats' },
  { key: 'SITE_UPDATES', label: '✨ Site Updates' },
  { key: 'ANNOUNCEMENTS', label: '📢 Announcements' },
  { key: 'CHAT_MOD', label: '💬 Chat Moderation' },
  { key: 'BUGS', label: '🐞 Bug Tracker' },
  { key: 'USERS', label: '👥 Users & Moderation' },
  { key: 'THEME_BINDER', label: '🎨 Theme & Binder' },
  { key: 'AUDIT', label: '🏆 Meta & Audit' },
];

const INITIAL_FALLBACK_UPDATES: SiteUpdateEntry[] = [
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

function parseSiteUpdatesFromSettings(raw: unknown): SiteUpdateEntry[] {
  if (!raw) return INITIAL_FALLBACK_UPDATES;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_FALLBACK_UPDATES;
    return parsed.map((item: any, idx: number) => ({
      id: item.id ?? `update-${idx}-${Date.now()}`,
      title: String(item.title || '').trim(),
      date: String(item.date || 'Patch Note').trim(),
      snippet: String(item.snippet || '').trim(),
    }));
  } catch {
    return INITIAL_FALLBACK_UPDATES;
  }
}

export default function AdminPanel() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTabKey>('STATS');

  // Website Statistics State
  const [siteStats, setSiteStats] = useState<SiteStatsData>({
    newAccountsToday: 0,
    newAccountsLast7Days: 0,
    gamesCreated: 0,
    gamesPlayedToday: 0,
    ponyPointsSpent: 0,
    ponyPointsEarned: 0,
    totalWebsiteVisits: 0,
    totalRegisteredUsers: 0,
    openBugReports: 0,
    refreshIntervalLabel: 'Live PostgreSQL telemetry',
  });
  const [loadingStats, setLoadingStats] = useState(false);

  // Site Updates & Patch Notes State
  const [siteUpdatesList, setSiteUpdatesList] = useState<SiteUpdateEntry[]>(INITIAL_FALLBACK_UPDATES);
  const [newUpdateTitle, setNewUpdateTitle] = useState('');
  const [newUpdateDate, setNewUpdateDate] = useState('Dec 2026 • Patch Note');
  const [newUpdateSnippet, setNewUpdateSnippet] = useState('');
  const [editingUpdateId, setEditingUpdateId] = useState<string | number | null>(null);
  const [editUpdateTitle, setEditUpdateTitle] = useState('');
  const [editUpdateDate, setEditUpdateDate] = useState('');
  const [editUpdateSnippet, setEditUpdateSnippet] = useState('');
  const [savingSiteUpdates, setSavingSiteUpdates] = useState(false);

  // Global Announcements State
  const [announcement, setAnnouncement] = useState('');
  const [announcementsList, setAnnouncementsList] = useState<GlobalAnnouncementItem[]>([]);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | number | null>(null);
  const [editingAnnouncementText, setEditingAnnouncementText] = useState('');
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);

  // Chat Moderation State
  const [chatChannelFilter, setChatChannelFilter] = useState<'ALL' | 'HUB' | 'FAN_PAGE'>('ALL');
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);

  // Theme, UI Assets & Binder States
  const [selectedBgTab, setSelectedBgTab] = useState<string>('hub');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [opacity, setOpacity] = useState<number>(1.0);
  const [savingOpacity, setSavingOpacity] = useState(false);
  const [binderTitle, setBinderTitle] = useState<string>('Equestria Royal Archive');
  const [binderArtist, setBinderArtist] = useState<string>('Equestria Clash Design Team');
  const [savingBinderTitle, setSavingBinderTitle] = useState(false);

  // Main Menu R2 ui_assets Uploader States
  const [selectedUiAssetKey, setSelectedUiAssetKey] = useState<string>(UI_ASSET_SLOTS[0].key);
  const [uploadingUiAsset, setUploadingUiAsset] = useState<boolean>(false);
  const [uiAssetStatus, setUiAssetStatus] = useState<string | null>(null);
  const [uiAssetCacheBust, setUiAssetCacheBust] = useState<number>(Date.now());

  // User Management & Moderation States
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [usersList, setUsersList] = useState<UserEntity[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserEntity | null>(null);

  // Modal Action States
  const [activeModal, setActiveModal] = useState<'POINTS' | 'CARD' | 'TEMP_PASSWORD' | null>(null);
  const [awardPointsInput, setAwardPointsInput] = useState('100');

  // Owner-Gated Temp Password Reset States
  const [ownerSecretInput, setOwnerSecretInput] = useState('');
  const [generatedTempPassword, setGeneratedTempPassword] = useState<string | null>(null);
  const [tempPasswordLoading, setTempPasswordLoading] = useState(false);
  const [tempPasswordError, setTempPasswordError] = useState<string | null>(null);

  // Card Gifting States
  const [allCards, setAllCards] = useState<CardEntity[]>([]);
  const [cardSearchQuery, setCardSearchQuery] = useState('');
  const [selectedCardId, setSelectedCardId] = useState('');

  // Bug Reports & Triage States
  const [bugReports, setBugReports] = useState<BugReportItem[]>([]);
  const [loadingBugs, setLoadingBugs] = useState(false);
  const [bugSearchQuery, setBugSearchQuery] = useState('');
  const [bugClassFilter, setBugClassFilter] = useState<'ALL' | TicketClassKey>('ALL');
  const [bugCategoryFilter, setBugCategoryFilter] = useState<string>('ALL');
  const [bugStatusFilter, setBugStatusFilter] = useState<string>('ALL');
  const [bugPriorityFilter, setBugPriorityFilter] = useState<string>('ALL');
  const [bugSortBy, setBugSortBy] = useState<'PRIORITY' | 'NEWEST' | 'OLDEST' | 'ID'>('PRIORITY');
  const [hideResolvedBugs, setHideResolvedBugs] = useState<boolean>(true);
  const [onlyWithClues, setOnlyWithClues] = useState<boolean>(false);
  const [bugClassOverrides, setBugClassOverrides] = useState<Record<number, TicketClassKey>>(() =>
    readSavedBugClassifications()
  );
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [inspectedBug, setInspectedBug] = useState<BugReportItem | null>(null);

  // Bulk Selection & Inline Ticket Edit States
  const [selectedBugIds, setSelectedBugIds] = useState<number[]>([]);
  const [editingBugId, setEditingBugId] = useState<number | null>(null);
  const [editingBugSummary, setEditingBugSummary] = useState<string>('');
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);

  // Manual Bug Creation Form States
  const [showNewBugForm, setShowNewBugForm] = useState(false);
  const [newBugSummary, setNewBugSummary] = useState('');
  const [newBugCategory, setNewBugCategory] = useState('ENGINE_RULES');
  const [newBugPriority, setNewBugPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>(
    'HIGH'
  );
  const [newBugRoomCode, setNewBugRoomCode] = useState('');
  const [newBugNote, setNewBugNote] = useState('');

  // Meta Deck Importer States
  const [metaDeckName, setMetaDeckName] = useState('');
  const [metaDeckAuthor, setMetaDeckAuthor] = useState('Equestria Meta Archive');
  const [metaDecklistText, setMetaDecklistText] = useState('');
  const [importingMetaDeck, setImportingMetaDeck] = useState(false);

  useEffect(() => {
    fetchWithSWR<any>(
      'media:settings',
      async () => {
        const res = await fetch(`${API_BASE_URL}/api/media/settings`);
        return res.json();
      },
      { maxAgeMs: 30_000 }
    )
      .then((data) => {
        if (data?.success && data.settings) {
          setSettings(data.settings);
          const initialOpacity = data.settings[`bg_${selectedBgTab}_opacity`];
          setOpacity(initialOpacity !== undefined ? parseFloat(initialOpacity) : 1.0);
          if (data.settings.binder_cover_title) {
            setBinderTitle(data.settings.binder_cover_title);
          }
          if (data.settings.binder_cover_artist) {
            setBinderArtist(data.settings.binder_cover_artist);
          }
          if (data.settings.site_updates) {
            setSiteUpdatesList(parseSiteUpdatesFromSettings(data.settings.site_updates));
          }
          if (data.settings.site_announcement && announcementsList.length === 0) {
            setAnnouncementsList([
              {
                id: 'current-banner',
                message: data.settings.site_announcement,
                updatedBy: 'Admin',
              },
            ]);
          }
        }
      })
      .catch((err) => console.error('Failed to load admin settings:', err));

    fetchSiteStats(true);
    fetchAnnouncements();
    fetchChatMessages('ALL');
    fetchUsers('');
    fetchCards();
    fetchBugReports();
  }, []);

  const authHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const handleUploadUiAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingUiAsset(true);
    setUiAssetStatus('Compressing to WebP & uploading to R2 ui_assets/...');

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${API_BASE_URL}/api/media/ui-assets/${selectedUiAssetKey}`, {
        method: 'POST',
        headers: authHeaders(),
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setUiAssetStatus(`Error: ${data.message || `HTTP ${res.status}`}`);
        return;
      }

      const ver = data.version || Date.now();
      setUiAssetCacheBust(ver);
      setSettings((prev) => ({
        ...prev,
        [`ui_asset_ver_${selectedUiAssetKey}`]: String(ver),
      }));
      invalidateTabCache('media:settings');
      setUiAssetStatus(`Uploaded ${data.key} (${data.sizeKb} KB)`);
    } catch (err: any) {
      setUiAssetStatus(`Network error: ${err?.message || 'Upload failed'}`);
    } finally {
      setUploadingUiAsset(false);
      e.target.value = '';
    }
  };

  const persistSiteUpdates = async (nextList: SiteUpdateEntry[]): Promise<boolean> => {
    setSavingSiteUpdates(true);
    try {
      const serialized = JSON.stringify(nextList);
      const res = await fetch(`${API_BASE_URL}/api/media/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          key: 'site_updates',
          value: serialized,
          updatedBy: user?.username || 'admin',
        }),
      });
      if (!res.ok) {
        alert(`Failed to save site updates (HTTP ${res.status}).`);
        return false;
      }
      setSiteUpdatesList(nextList);
      setSettings((prev) => ({ ...prev, site_updates: serialized }));
      invalidateTabCache('media:settings');
      return true;
    } catch (err: any) {
      console.error('Failed to save site updates:', err);
      alert(`Network error saving site updates: ${err?.message || 'Unknown error'}`);
      return false;
    } finally {
      setSavingSiteUpdates(false);
    }
  };

  const handlePublishSiteUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newUpdateTitle.trim();
    const date = newUpdateDate.trim() || 'Patch Note';
    const snippet = newUpdateSnippet.trim();
    if (!title || !snippet) return;

    const entry: SiteUpdateEntry = {
      id: `upd-${Date.now()}`,
      title,
      date,
      snippet,
    };
    const ok = await persistSiteUpdates([entry, ...siteUpdatesList]);
    if (ok) {
      setNewUpdateTitle('');
      setNewUpdateSnippet('');
      alert(`✨ Published "${title}" to the Main Hub Site Updates feed!`);
    }
  };

  const handleSaveEditedSiteUpdate = async (id: string | number) => {
    const title = editUpdateTitle.trim();
    const date = editUpdateDate.trim() || 'Patch Note';
    const snippet = editUpdateSnippet.trim();
    if (!title || !snippet) return;

    const nextList = siteUpdatesList.map((item) =>
      item.id === id ? { ...item, title, date, snippet } : item
    );
    const ok = await persistSiteUpdates(nextList);
    if (ok) {
      setEditingUpdateId(null);
    }
  };

  const handleMoveSiteUpdate = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= siteUpdatesList.length) return;
    const nextList = [...siteUpdatesList];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    await persistSiteUpdates(nextList);
  };

  const handleDeleteSiteUpdate = async (id: string | number) => {
    if (!window.confirm('Remove this update from the Main Hub Site Updates feed?')) return;
    const nextList = siteUpdatesList.filter((item) => item.id !== id);
    await persistSiteUpdates(nextList);
    if (editingUpdateId === id) {
      setEditingUpdateId(null);
    }
  };

  const fetchSiteStats = async (forceRefresh = false) => {
    setLoadingStats(true);
    try {
      const url = `${API_BASE_URL}/api/admin/stats${forceRefresh ? '?refresh=1' : ''}`;
      const res = await fetch(url, { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && data.stats) {
        setSiteStats((prev) => ({ ...prev, ...data.stats }));
      }
    } catch (err) {
      console.error('Failed to load website statistics:', err);
    } finally {
      setLoadingStats(false);
    }
  };

  const fetchAnnouncements = async () => {
    setLoadingAnnouncements(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/announcements`, {
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.announcements)) {
        setAnnouncementsList(data.announcements);
      }
    } catch (err) {
      console.error('Failed to fetch announcements:', err);
    } finally {
      setLoadingAnnouncements(false);
    }
  };

  const postAnnouncement = async () => {
    const trimmed = announcement.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/announcements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          message: trimmed,
          updatedBy: user?.username || 'admin',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.announcement) {
          setAnnouncementsList((prev) => [data.announcement, ...prev]);
        } else {
          await fetchAnnouncements();
        }
        setAnnouncement('');
        alert('Global Announcement published!');
        return;
      }
    } catch {
      // Fallback
    }

    await fetch(`${API_BASE_URL}/api/media/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: 'site_announcement',
        value: trimmed,
        updatedBy: user?.username || 'admin',
      }),
    });
    setAnnouncementsList((prev) => [
      { id: Date.now(), message: trimmed, updatedBy: user?.username || 'admin', createdAt: new Date().toISOString() },
      ...prev,
    ]);
    setAnnouncement('');
    alert(`Global Announcement Published: "${trimmed}"`);
  };

  const handleSaveEditedAnnouncement = async (id: string | number) => {
    const trimmed = editingAnnouncementText.trim();
    if (!trimmed) return;

    const numericId = typeof id === 'number' ? id : Number(id);
    const isPersistedRow = Number.isInteger(numericId) && numericId > 0;

    try {
      const endpoint = isPersistedRow
        ? `${API_BASE_URL}/api/admin/announcements/${numericId}`
        : `${API_BASE_URL}/api/admin/announcements`;
      const method = isPersistedRow ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          message: trimmed,
          updatedBy: user?.username || 'admin',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        alert(data.error || `Failed to save announcement edit (HTTP ${res.status}).`);
        return;
      }

      if (data.announcement) {
        setAnnouncementsList((prev) =>
          isPersistedRow
            ? prev.map((item) => (item.id === id ? data.announcement : item))
            : [data.announcement, ...prev.filter((item) => item.id !== id)]
        );
      } else {
        await fetchAnnouncements();
      }
      setEditingAnnouncementId(null);
      setEditingAnnouncementText('');
    } catch (err: any) {
      console.error('Failed to update announcement:', err);
      alert(`Network error saving announcement: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleDeleteAnnouncement = async (id: string | number) => {
    if (!window.confirm('Delete this global announcement?')) return;
    try {
      await fetch(`${API_BASE_URL}/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
    } catch (err) {
      console.error('Failed to delete announcement:', err);
    }
    setAnnouncementsList((prev) => prev.filter((item) => item.id !== id));
    if (editingAnnouncementId === id) {
      setEditingAnnouncementId(null);
      setEditingAnnouncementText('');
    }
  };

  const fetchChatMessages = async (channel: 'ALL' | 'HUB' | 'FAN_PAGE') => {
    setLoadingChat(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/admin/chat-messages?channel=${encodeURIComponent(channel)}`,
        { headers: authHeaders() }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.messages)) {
        setChatMessages(data.messages);
      }
    } catch (err) {
      console.error('Failed to fetch chat messages:', err);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleCensorChatMessage = async (msgId: string | number) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/chat-messages/${msgId}/censor`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ replacement: '[Message censored by moderator]' }),
      });
      if (res.ok) {
        const data = await res.json();
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? data.message || { ...m, content: '[Message censored by moderator]', isCensored: true }
              : m
          )
        );
        return;
      }
    } catch (err) {
      console.error('Failed to censor message:', err);
    }

    setChatMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, content: '[Message censored by moderator]', isCensored: true } : m
      )
    );
  };

  const handleDeleteChatMessage = async (msgId: string | number) => {
    if (!window.confirm('Permanently delete this chat message?')) return;
    try {
      await fetch(`${API_BASE_URL}/api/admin/chat-messages/${msgId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
    } catch (err) {
      console.error('Failed to delete message:', err);
    }
    setChatMessages((prev) => prev.filter((m) => m.id !== msgId));
  };

  const fetchUsers = async (query: string) => {
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/admin/users?search=${encodeURIComponent(query)}`,
        { headers: authHeaders() }
      );
      const data = await res.json();
      if (data.success) {
        setUsersList(data.users || []);
      }
    } catch (err) {
      console.error('Failed to fetch users:', err);
    }
  };

  const fetchCards = async () => {
    try {
      const data = await fetchWithSWR<any[]>(
        'cards:all',
        async () => {
          const res = await fetch(`${API_BASE_URL}/api/cards`);
          return res.json();
        },
        { maxAgeMs: 300_000 }
      );
      if (Array.isArray(data)) {
        setAllCards(data);
        if (data.length > 0) setSelectedCardId(data[0].id);
      }
    } catch (err) {
      console.error('Failed to load cards catalog:', err);
    }
  };

  const fetchBugReports = async () => {
    setLoadingBugs(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/bug-reports`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.reports)) {
        setBugReports(data.reports);
      }
    } catch (err) {
      console.error('Failed to fetch bug reports:', err);
    } finally {
      setLoadingBugs(false);
    }
  };

  const handleUpdateBug = async (
    id: number,
    updates: { status?: string; priority?: string; newComment?: string; summary?: string }
  ) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/bug-reports/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success && data.report) {
        setBugReports((prev) => prev.map((r) => (r.id === id ? data.report : r)));
        if (updates.newComment) {
          setCommentDrafts((prev) => ({ ...prev, [id]: '' }));
        }
        if (inspectedBug?.id === id) {
          setInspectedBug(data.report);
        }
      }
    } catch (err) {
      console.error('Failed to update bug report:', err);
    }
  };

  const handleSetBugClass = (id: number, nextClass: TicketClassKey) => {
    setBugClassOverrides((prev) => {
      const updated = { ...prev, [id]: nextClass };
      localStorage.setItem(BUG_CLASS_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const getBugClass = (bug: BugReportItem): TicketClassKey =>
    bugClassOverrides[bug.id] || inferTicketClass(bug);

  const toggleSelectBug = (id: number) => {
    setSelectedBugIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredBugs.map((b) => b.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedBugIds.includes(id));
    setSelectedBugIds(allSelected ? [] : visibleIds);
  };

  const handleBulkStatusUpdate = async (nextStatus: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED') => {
    if (selectedBugIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(
        selectedBugIds.map((id) => handleUpdateBug(id, { status: nextStatus }))
      );
      setSelectedBugIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkPriorityUpdate = async (nextPriority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL') => {
    if (selectedBugIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(
        selectedBugIds.map((id) => handleUpdateBug(id, { priority: nextPriority }))
      );
      setSelectedBugIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkClassUpdate = (nextClass: TicketClassKey) => {
    selectedBugIds.forEach((id) => handleSetBugClass(id, nextClass));
    setSelectedBugIds([]);
  };

  const handleBulkDelete = async () => {
    if (selectedBugIds.length === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedBugIds.length} selected ticket(s)?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      await Promise.all(
        selectedBugIds.map((id) =>
          fetch(`${API_BASE_URL}/api/admin/bug-reports/${id}`, {
            method: 'DELETE',
            headers: authHeaders(),
          })
        )
      );
      setBugReports((prev) => prev.filter((r) => !selectedBugIds.includes(r.id)));
      setSelectedBugIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveBugSummary = async (bugId: number) => {
    const trimmed = editingBugSummary.trim();
    if (!trimmed) return;
    await handleUpdateBug(bugId, { summary: trimmed });
    setEditingBugId(null);
    setEditingBugSummary('');
  };

  const handleCreateManualBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBugSummary.trim()) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/bug-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          summary: newBugSummary.trim(),
          category: newBugCategory,
          priority: newBugPriority,
          roomCode: newBugRoomCode.trim() || null,
          initialNote: newBugNote.trim() || null,
        }),
      });
      const data = await res.json();
      if (data.success && data.report) {
        setBugReports((prev) => [data.report, ...prev]);
        setNewBugSummary('');
        setNewBugRoomCode('');
        setNewBugNote('');
        setShowNewBugForm(false);
      }
    } catch (err) {
      console.error('Failed to create manual bug:', err);
    }
  };

  const handleDeleteBug = async (id: number) => {
    if (!window.confirm(`Permanently delete Bug Report #${id}?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/bug-reports/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        setBugReports((prev) => prev.filter((r) => r.id !== id));
        setSelectedBugIds((prev) => prev.filter((item) => item !== id));
        if (inspectedBug?.id === id) setInspectedBug(null);
      }
    } catch (err) {
      console.error('Failed to delete bug report:', err);
    }
  };

  const handleDownloadBugJson = (report: BugReportItem) => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bug-report-${report.id}${report.room_code ? `-${report.room_code}` : ''}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportAllOpenTickets = () => {
    const openTickets = bugReports.filter((b) => b.status !== 'RESOLVED');
    if (openTickets.length === 0) {
      alert('No open or in-progress tickets to export!');
      return;
    }

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      totalOpenTickets: openTickets.length,
      tickets: openTickets.map((t) => ({
        id: t.id,
        classification: getBugClass(t),
        priority: t.priority || 'MEDIUM',
        status: t.status,
        category: t.category,
        reporter: t.reporter_name,
        roomCode: t.room_code,
        seat: t.seat,
        summary: t.summary,
        createdAt: t.created_at,
        adminNotes: t.admin_notes || [],
        flaggedAnomalies: t.diagnostic_clues?.flaggedAnomalies || [],
        diagnosticClues: t.diagnostic_clues || null,
        boardSnapshot: t.board_snapshot || null,
      })),
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `equestria-clash-open-tickets-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportMetaDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaDeckName.trim() || !metaDecklistText.trim()) return;
    setImportingMetaDeck(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/seed-meta-decks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          decks: [
            {
              name: metaDeckName.trim(),
              author: metaDeckAuthor.trim() || 'Equestria Meta Archive',
              decklistText: metaDecklistText,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to import meta decklist.');
        return;
      }
      const warn =
        Array.isArray(data.unknownIds) && data.unknownIds.length > 0
          ? `\nSkipped unrecognized IDs: ${data.unknownIds.join(', ')}`
          : '';
      alert(`🏆 Published "${metaDeckName.trim()}" to Current Meta!${warn}`);
      setMetaDeckName('');
      setMetaDecklistText('');
    } catch (err) {
      console.error('Meta deck import failed:', err);
      alert('Network error importing meta deck.');
    } finally {
      setImportingMetaDeck(false);
    }
  };

  const handleTabChange = (tab: string) => {
    setSelectedBgTab(tab);
    const saved = settings[`bg_${tab}_opacity`];
    setOpacity(saved !== undefined ? parseFloat(saved) : 1.0);
  };

  const handleSaveOpacity = async () => {
    setSavingOpacity(true);
    try {
      const key = `bg_${selectedBgTab}_opacity`;
      const res = await fetch(`${API_BASE_URL}/api/media/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          value: opacity.toString(),
          updatedBy: user?.username || 'admin',
        }),
      });
      if (res.ok) {
        setSettings((prev) => ({ ...prev, [key]: opacity.toString() }));
        alert(`Global opacity (${Math.round(opacity * 100)}%) saved for all users!`);
      }
    } finally {
      setSavingOpacity(false);
    }
  };

  const handleSaveBinderDetails = async () => {
    const trimmedTitle = binderTitle.trim() || 'Equestria Royal Archive';
    const trimmedArtist = binderArtist.trim() || 'Equestria Clash Design Team';
    setSavingBinderTitle(true);
    try {
      const [resTitle, resArtist] = await Promise.all([
        fetch(`${API_BASE_URL}/api/media/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: 'binder_cover_title',
            value: trimmedTitle,
            updatedBy: user?.username || 'admin',
          }),
        }),
        fetch(`${API_BASE_URL}/api/media/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: 'binder_cover_artist',
            value: trimmedArtist,
            updatedBy: user?.username || 'admin',
          }),
        }),
      ]);
      if (resTitle.ok && resArtist.ok) {
        setSettings((prev) => ({
          ...prev,
          binder_cover_title: trimmedTitle,
          binder_cover_artist: trimmedArtist,
        }));
        setBinderTitle(trimmedTitle);
        setBinderArtist(trimmedArtist);
        alert(`Global Collection Binder title & artist credit updated!`);
      }
    } finally {
      setSavingBinderTitle(false);
    }
  };

  const handleAwardPointsSubmit = async () => {
    if (!selectedUser) return;
    const pts = parseInt(awardPointsInput, 10);
    if (isNaN(pts)) return alert('Please enter a valid number of points.');

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/award-points`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ userId: selectedUser.id, points: pts }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`Successfully updated Pony Points (${pts > 0 ? `+${pts}` : pts}) for ${selectedUser.username}!`);
        setActiveModal(null);
        fetchUsers(userSearchQuery);
        fetchSiteStats(true);
      } else {
        alert(data.error || 'Failed to award points.');
      }
    } catch (err) {
      console.error(err);
      alert('Error communicating with server.');
    }
  };

  const handleGiftCardSubmit = async () => {
    if (!selectedUser || !selectedCardId) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/gift-card`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ userId: selectedUser.id, cardId: selectedCardId }),
      });
      const data = await res.json();
      if (data.success) {
        alert(data.message || `Successfully gifted card to ${selectedUser.username}!`);
        setActiveModal(null);
      } else {
        alert(data.error || 'Failed to gift card.');
      }
    } catch (err) {
      console.error(err);
      alert('Error communicating with server.');
    }
  };

  const handleModerationAction = async (actionType: 'SILENCE' | 'SUSPEND' | 'BAN' | 'ACTIVE') => {
    if (!selectedUser) return;
    if (
      !window.confirm(
        `Are you sure you want to apply action [${actionType}] to user ${selectedUser.username}?`
      )
    ) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/moderate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ userId: selectedUser.id, action: actionType }),
      });
      const data = await res.json();
      if (data.success) {
        alert(data.message || `Action ${actionType} applied successfully.`);
        fetchUsers(userSearchQuery);
      } else {
        alert(data.error || 'Failed to apply moderation action.');
      }
    } catch (err) {
      console.error(err);
      alert('Error communicating with server.');
    }
  };

  const handleGenerateTempPassword = async () => {
    if (!selectedUser) return;
    if (!ownerSecretInput.trim()) {
      setTempPasswordError('Enter the owner recovery secret.');
      return;
    }

    setTempPasswordLoading(true);
    setTempPasswordError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/${selectedUser.id}/temp-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ ownerSecret: ownerSecretInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTempPasswordError(data.error || 'Failed to generate temporary password.');
        return;
      }
      setGeneratedTempPassword(data.tempPassword);
      setOwnerSecretInput('');
    } catch (err) {
      console.error(err);
      setTempPasswordError('Error communicating with server.');
    } finally {
      setTempPasswordLoading(false);
    }
  };

  const closeTempPasswordModal = () => {
    setActiveModal(null);
    setOwnerSecretInput('');
    setGeneratedTempPassword(null);
    setTempPasswordError(null);
  };

  const filteredCardsCatalog = allCards.filter(
    (c) =>
      c.name.toLowerCase().includes(cardSearchQuery.toLowerCase()) ||
      c.id.toLowerCase().includes(cardSearchQuery.toLowerCase())
  );

  const bugCountsByClass = bugReports.reduce(
    (acc, b) => {
      if (hideResolvedBugs && b.status === 'RESOLVED') return acc;
      const cls = getBugClass(b);
      acc[cls] = (acc[cls] || 0) + 1;
      acc.ALL += 1;
      return acc;
    },
    { ALL: 0, BUG: 0, FEATURE: 0, QOL: 0, PROPOSAL: 0 } as Record<'ALL' | TicketClassKey, number>
  );

  const uniqueBugCategories = Array.from(
    new Set(bugReports.map((b) => b.category).filter(Boolean))
  ).sort();

  const filteredBugs = bugReports
    .filter((b) => {
      if (hideResolvedBugs && b.status === 'RESOLVED') return false;
      if (bugStatusFilter !== 'ALL' && b.status !== bugStatusFilter) return false;
      if (bugPriorityFilter !== 'ALL' && (b.priority || 'MEDIUM') !== bugPriorityFilter)
        return false;
      if (bugCategoryFilter !== 'ALL' && b.category !== bugCategoryFilter) return false;
      if (bugClassFilter !== 'ALL' && getBugClass(b) !== bugClassFilter) return false;
      if (onlyWithClues && !b.diagnostic_clues && !b.board_snapshot) return false;

      const q = bugSearchQuery.trim().toLowerCase();
      if (q) {
        const notesText = Array.isArray(b.admin_notes)
          ? b.admin_notes.map((n) => `${n.author} ${n.text}`).join(' ')
          : '';
        const haystack = `#${b.id} ${b.id} ${b.summary} ${b.reporter_name} ${b.category} ${
          b.room_code || ''
        } ${notesText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (bugSortBy === 'PRIORITY') {
        const pDiff =
          (PRIORITY_RANK[b.priority || 'MEDIUM'] || 0) -
          (PRIORITY_RANK[a.priority || 'MEDIUM'] || 0);
        if (pDiff !== 0) return pDiff;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      if (bugSortBy === 'OLDEST') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (bugSortBy === 'ID') {
        return b.id - a.id;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const filteredChatMessages = chatMessages.filter((m) => {
    const channelOk = chatChannelFilter === 'ALL' || m.channel === chatChannelFilter;
    const q = chatSearchQuery.trim().toLowerCase();
    const searchOk =
      !q ||
      String(m.authorName || '').toLowerCase().includes(q) ||
      String(m.content || '').toLowerCase().includes(q);
    return channelOk && searchOk;
  });

  const openBugCount = bugReports.filter((b) => b.status !== 'RESOLVED').length;
  const currentTabBgUrl = settings[`bg_${selectedBgTab}`] || '';
  const currentBinderCoverUrl = settings['bg_binder_cover'] || '';
  const selectedUiSlot =
    UI_ASSET_SLOTS.find((slot) => slot.key === selectedUiAssetKey) || UI_ASSET_SLOTS[0];
  const selectedUiAssetVer =
    settings[`ui_asset_ver_${selectedUiAssetKey}`] || String(uiAssetCacheBust);
  const selectedUiPreviewUrl = `${R2_UI_ASSETS_BASE}/${selectedUiAssetKey}.webp?v=${selectedUiAssetVer}`;

  return (
    <div
      className="admin-container"
      style={settings['bg_admin'] ? { backgroundImage: `url(${settings['bg_admin']})` } : undefined}
    >
      <div className="admin-header-row">
        <h1>🛡️ Admin Control Panel</h1>
        <span className="admin-role-pill">
          Logged in as <strong>{user?.username || 'Admin'}</strong>
        </span>
      </div>

      {/* SELECTABLE MODULE TABS */}
      <nav className="admin-tab-bar" aria-label="Admin Modules">
        {ADMIN_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`admin-tab-btn ${activeTab === t.key ? 'active' : ''}`}
            onClick={() => {
              setActiveTab(t.key);
              if (t.key === 'STATS') fetchSiteStats(true);
            }}
          >
            {t.label}
            {t.key === 'BUGS' && openBugCount > 0 && (
              <span className="admin-tab-badge">{openBugCount}</span>
            )}
          </button>
        ))}
      </nav>

      {/* TAB 1: WEBSITE STATISTICS */}
      {activeTab === 'STATS' && (
        <div className="panel-box">
          <div className="admin-panel-topbar">
            <div>
              <h3>📊 Website Statistics</h3>
              <p className="admin-subtext">
                {siteStats.refreshIntervalLabel || 'Live PostgreSQL telemetry'}
                {siteStats.cachedAt ? ` • Last updated: ${new Date(siteStats.cachedAt).toLocaleString()}` : ''}
              </p>
            </div>
            <button
              type="button"
              className="admin-ghost-btn"
              onClick={() => fetchSiteStats(true)}
              disabled={loadingStats}
            >
              {loadingStats ? 'Refreshing...' : '🔄 Refresh Now'}
            </button>
          </div>

          <div className="admin-stats-grid">
            <div className="admin-stat-card">
              <span className="admin-stat-label">New Accounts Today</span>
              <strong className="admin-stat-value">
                {Number(siteStats.newAccountsToday || 0).toLocaleString()}
              </strong>
              <span className="admin-stat-meta">
                Last 7 Days: {Number(siteStats.newAccountsLast7Days || 0).toLocaleString()} • Total:{' '}
                {Number(siteStats.totalRegisteredUsers || 0).toLocaleString()}
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">Games Created / Played</span>
              <strong className="admin-stat-value">
                {Number(siteStats.gamesCreated || 0).toLocaleString()}
              </strong>
              <span className="admin-stat-meta">
                Played Today: {Number(siteStats.gamesPlayedToday || 0).toLocaleString()}
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">Pony Points Spent</span>
              <strong className="admin-stat-value">
                🪙 {Number(siteStats.ponyPointsSpent || 0).toLocaleString()}
              </strong>
              <span className="admin-stat-meta">
                Total Awarded: {Number(siteStats.ponyPointsEarned || 0).toLocaleString()} Pts
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">Total Website Visits</span>
              <strong className="admin-stat-value">
                {Number(siteStats.totalWebsiteVisits || 0).toLocaleString()}
              </strong>
              <span className="admin-stat-meta">
                Open Bugs: {Number(siteStats.openBugReports || 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SITE UPDATES & PATCH NOTES */}
      {activeTab === 'SITE_UPDATES' && (
        <div className="panel-box">
          <div className="admin-panel-topbar">
            <div>
              <h3>✨ Site Updates &amp; Patch Notes Feed ({siteUpdatesList.length})</h3>
              <p className="admin-subtext">
                Publish changelog entries displayed live in the Main Hub&apos;s Site Updates &amp; Patch Notes box.
              </p>
            </div>
          </div>

          <form onSubmit={handlePublishSiteUpdate} className="admin-subform-box">
            <strong style={{ color: 'var(--ui-highlight)', fontSize: '14px' }}>
              ➕ Publish New Site Update
            </strong>
            <div className="admin-filter-row">
              <input
                type="text"
                required
                placeholder="Update Title (e.g., Card Effect & Mobile Polish Patch)"
                value={newUpdateTitle}
                onChange={(e) => setNewUpdateTitle(e.target.value)}
                style={{ flex: 2, minWidth: '220px' }}
              />
              <input
                type="text"
                placeholder="Tag / Date (e.g., Dec 2026 • Gameplay Fix)"
                value={newUpdateDate}
                onChange={(e) => setNewUpdateDate(e.target.value)}
                style={{ flex: 1, minWidth: '180px' }}
              />
            </div>
            <textarea
              rows={2}
              required
              placeholder="Write a concise summary of what changed, what bugs were fixed, or what features went live..."
              value={newUpdateSnippet}
              onChange={(e) => setNewUpdateSnippet(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                className="admin-action-btn save"
                disabled={savingSiteUpdates}
              >
                {savingSiteUpdates ? 'Saving...' : '✨ Publish Update Live'}
              </button>
            </div>
          </form>

          <div className="admin-list-stack">
            {siteUpdatesList.length === 0 ? (
              <div className="admin-empty-state">No site updates posted yet.</div>
            ) : (
              siteUpdatesList.map((item, idx) => {
                const itemId = item.id ?? idx;
                const isEditing = editingUpdateId === itemId;
                return (
                  <div key={itemId} className="admin-list-card">
                    {isEditing ? (
                      <div className="announcement-edit-box">
                        <div className="admin-filter-row">
                          <input
                            type="text"
                            value={editUpdateTitle}
                            onChange={(e) => setEditUpdateTitle(e.target.value)}
                            placeholder="Update Title"
                            style={{ flex: 2, minWidth: '200px' }}
                          />
                          <input
                            type="text"
                            value={editUpdateDate}
                            onChange={(e) => setEditUpdateDate(e.target.value)}
                            placeholder="Tag / Date"
                            style={{ flex: 1, minWidth: '160px' }}
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editUpdateSnippet}
                          onChange={(e) => setEditUpdateSnippet(e.target.value)}
                        />
                        <div className="mod-buttons">
                          <button
                            type="button"
                            className="admin-action-btn save"
                            disabled={savingSiteUpdates}
                            onClick={() => handleSaveEditedSiteUpdate(itemId)}
                          >
                            💾 Save Changes
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn cancel"
                            onClick={() => setEditingUpdateId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="admin-list-card-row">
                        <div className="admin-list-card-body">
                          <div className="chat-msg-header">
                            <strong style={{ color: 'var(--ui-highlight)', fontSize: '14.5px' }}>
                              {item.title}
                            </strong>
                            <span className="chat-channel-tag ch-HUB">{item.date}</span>
                          </div>
                          <div className="admin-list-message">{item.snippet}</div>
                        </div>

                        <div className="mod-buttons">
                          <button
                            type="button"
                            className="admin-ghost-btn"
                            disabled={idx === 0 || savingSiteUpdates}
                            onClick={() => handleMoveSiteUpdate(idx, -1)}
                            title="Move Up"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="admin-ghost-btn"
                            disabled={idx === siteUpdatesList.length - 1 || savingSiteUpdates}
                            onClick={() => handleMoveSiteUpdate(idx, 1)}
                            title="Move Down"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn edit"
                            onClick={() => {
                              setEditingUpdateId(itemId);
                              setEditUpdateTitle(item.title);
                              setEditUpdateDate(item.date);
                              setEditUpdateSnippet(item.snippet);
                            }}
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn danger"
                            disabled={savingSiteUpdates}
                            onClick={() => handleDeleteSiteUpdate(itemId)}
                          >
                            🗑️ Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: GLOBAL ANNOUNCEMENTS */}
      {activeTab === 'ANNOUNCEMENTS' && (
        <div className="panel-box">
          <div className="admin-panel-topbar">
            <div>
              <h3>📢 Post &amp; Manage Global Announcements</h3>
              <p className="admin-subtext">
                Publish site-wide banners, edit existing announcements to fix typos, or delete outdated notices.
              </p>
            </div>
            <button
              type="button"
              className="admin-ghost-btn"
              onClick={fetchAnnouncements}
              disabled={loadingAnnouncements}
            >
              {loadingAnnouncements ? 'Refreshing...' : '🔄 Refresh'}
            </button>
          </div>

          <div className="announcement-composer-row">
            <textarea
              rows={2}
              placeholder="Type a new global announcement broadcast for all users..."
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
            />
            <button type="button" onClick={postAnnouncement} className="mlp-btn announcement-publish-btn">
              Publish Announcement
            </button>
          </div>

          <div className="admin-list-stack">
            {announcementsList.length === 0 ? (
              <div className="admin-empty-state">No global announcements posted yet.</div>
            ) : (
              announcementsList.map((item) => {
                const isEditing = editingAnnouncementId === item.id;
                return (
                  <div key={item.id} className="admin-list-card">
                    {isEditing ? (
                      <div className="announcement-edit-box">
                        <textarea
                          rows={2}
                          value={editingAnnouncementText}
                          onChange={(e) => setEditingAnnouncementText(e.target.value)}
                        />
                        <div className="mod-buttons">
                          <button
                            type="button"
                            className="admin-action-btn save"
                            onClick={() => handleSaveEditedAnnouncement(item.id)}
                          >
                            💾 Save Edit
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn cancel"
                            onClick={() => {
                              setEditingAnnouncementId(null);
                              setEditingAnnouncementText('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="admin-list-card-row">
                        <div className="admin-list-card-body">
                          <div className="admin-list-message">{item.message}</div>
                          <div className="admin-list-meta">
                            By <strong>{item.updatedBy || 'Admin'}</strong>
                            {item.updatedAt
                              ? ` • Edited ${new Date(item.updatedAt).toLocaleString()}`
                              : item.createdAt
                              ? ` • Posted ${new Date(item.createdAt).toLocaleString()}`
                              : ''}
                          </div>
                        </div>
                        <div className="mod-buttons">
                          <button
                            type="button"
                            className="admin-action-btn edit"
                            onClick={() => {
                              setEditingAnnouncementId(item.id);
                              setEditingAnnouncementText(item.message);
                            }}
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn danger"
                            onClick={() => handleDeleteAnnouncement(item.id)}
                          >
                            🗑️ Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CHAT MODERATION */}
      {activeTab === 'CHAT_MOD' && (
        <div className="panel-box">
          <div className="admin-panel-topbar">
            <div>
              <h3>💬 Main Hub &amp; Fan Page Chat Moderation</h3>
              <p className="admin-subtext">
                Censor inappropriate text or permanently delete messages across the Main Hub and Fan Page chats.
              </p>
            </div>
            <button
              type="button"
              className="admin-ghost-btn"
              onClick={() => fetchChatMessages(chatChannelFilter)}
              disabled={loadingChat}
            >
              {loadingChat ? 'Refreshing...' : '🔄 Refresh'}
            </button>
          </div>

          <div className="admin-filter-row">
            <select
              value={chatChannelFilter}
              onChange={(e) => {
                const next = e.target.value as 'ALL' | 'HUB' | 'FAN_PAGE';
                setChatChannelFilter(next);
                fetchChatMessages(next);
              }}
              style={{ maxWidth: '210px' }}
            >
              <option value="ALL">All Channels (Hub &amp; Fan Page)</option>
              <option value="HUB">🏠 Main Hub Chat</option>
              <option value="FAN_PAGE">🌟 Fan Page Chat</option>
            </select>

            <input
              type="text"
              placeholder="Filter by username or message text..."
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              style={{ maxWidth: '340px' }}
            />
          </div>

          <div className="admin-list-stack">
            {filteredChatMessages.length === 0 ? (
              <div className="admin-empty-state">No chat messages match the current filter.</div>
            ) : (
              filteredChatMessages.map((msg) => (
                <div key={msg.id} className="admin-list-card">
                  <div className="admin-list-card-row">
                    <div className="admin-list-card-body">
                      <div className="chat-msg-header">
                        <span className={`chat-channel-tag ch-${msg.channel}`}>
                          {msg.channel === 'FAN_PAGE' ? '🌟 Fan Page' : '🏠 Main Hub'}
                        </span>
                        <strong>{msg.authorName}</strong>
                        {msg.isCensored && <span className="chat-censored-pill">CENSORED</span>}
                        {msg.createdAt && (
                          <span className="admin-list-meta">
                            - {new Date(msg.createdAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className={`admin-list-message ${msg.isCensored ? 'is-censored' : ''}`}>
                        {msg.content}
                      </div>
                    </div>

                    <div className="mod-buttons">
                      <button
                        type="button"
                        className="admin-action-btn censor"
                        disabled={Boolean(msg.isCensored)}
                        onClick={() => handleCensorChatMessage(msg.id)}
                      >
                        🚫 Censor
                      </button>
                      <button
                        type="button"
                        className="admin-action-btn danger"
                        onClick={() => handleDeleteChatMessage(msg.id)}
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ALPHA BUG REPORTS */}
      {activeTab === 'BUGS' && (
        <div className="panel-box">
          <div className="admin-panel-topbar">
            <div>
              <h3>🐞 Alpha Bug Reports &amp; Progress Tracker ({filteredBugs.length})</h3>
              <p className="admin-subtext">
                Triage player bug reports, separate features/proposals from real bugs, inspect engine clues, and log progress notes.
              </p>
            </div>

            <div className="mod-buttons">
              <button
                type="button"
                className="admin-action-btn inspect"
                onClick={handleExportAllOpenTickets}
                title="Download all OPEN and IN_PROGRESS bug reports as a single JSON file"
              >
                📦 Export Open Tickets ({openBugCount})
              </button>
              <button
                type="button"
                className="admin-action-btn edit"
                onClick={() => setShowNewBugForm((prev) => !prev)}
              >
                {showNewBugForm ? '✕ Close Form' : '+ Log New Bug'}
              </button>
              <button
                type="button"
                className="admin-ghost-btn"
                onClick={fetchBugReports}
                disabled={loadingBugs}
              >
                {loadingBugs ? 'Refreshing...' : '🔄 Refresh'}
              </button>
            </div>
          </div>

          {showNewBugForm && (
            <form onSubmit={handleCreateManualBug} className="admin-subform-box">
              <strong style={{ color: '#fde047', fontSize: '14px' }}>➕ Add New Bug / Alpha Task</strong>
              <div className="admin-filter-row">
                <select
                  value={newBugCategory}
                  onChange={(e) => setNewBugCategory(e.target.value)}
                  style={{ maxWidth: '200px' }}
                >
                  <option value="ENGINE_RULES">Engine / Card Rules</option>
                  <option value="IN_MATCH_GAMEPLAY">In-Match Gameplay</option>
                  <option value="UI_UX">UI / UX Polish</option>
                  <option value="DATABASE_CARDS">Database / Card Data</option>
                  <option value="OTHER">Other / Suggestion</option>
                </select>
                <select
                  value={newBugPriority}
                  onChange={(e) => setNewBugPriority(e.target.value as any)}
                  style={{ maxWidth: '170px' }}
                >
                  <option value="CRITICAL">🔴 Critical</option>
                  <option value="HIGH">🟠 High</option>
                  <option value="MEDIUM">🟡 Medium</option>
                  <option value="LOW">🔵 Low</option>
                </select>
                <input
                  type="text"
                  placeholder="Room code or Card ID (optional)"
                  value={newBugRoomCode}
                  onChange={(e) => setNewBugRoomCode(e.target.value)}
                  style={{ maxWidth: '220px' }}
                />
              </div>
              <textarea
                rows={2}
                required
                placeholder="Describe the bug or expected behavior..."
                value={newBugSummary}
                onChange={(e) => setNewBugSummary(e.target.value)}
              />
              <input
                type="text"
                placeholder="Initial progress comment / reproduction note (optional)..."
                value={newBugNote}
                onChange={(e) => setNewBugNote(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="mlp-btn">
                  Save Bug Entry 💾
                </button>
              </div>
            </form>
          )}

          <div className="ticket-kpi-strip">
            <div className="ticket-kpi-card kpi-open">
              <span>Open</span>
              <strong>{bugReports.filter((b) => b.status === 'OPEN').length}</strong>
            </div>
            <div className="ticket-kpi-card kpi-crit">
              <span>Critical / High</span>
              <strong>
                {
                  bugReports.filter(
                    (b) =>
                      b.status !== 'RESOLVED' &&
                      (b.priority === 'CRITICAL' || b.priority === 'HIGH')
                  ).length
                }
              </strong>
            </div>
            <div className="ticket-kpi-card kpi-prog">
              <span>In Progress</span>
              <strong>{bugReports.filter((b) => b.status === 'IN_PROGRESS').length}</strong>
            </div>
            <div className="ticket-kpi-card kpi-done">
              <span>Resolved</span>
              <strong>{bugReports.filter((b) => b.status === 'RESOLVED').length}</strong>
            </div>
          </div>

          {filteredBugs.length > 0 && (
            <div className="ticket-bulk-bar">
              <div className="ticket-bulk-left">
                <input
                  type="checkbox"
                  className="ticket-checkbox"
                  checked={
                    filteredBugs.length > 0 &&
                    filteredBugs.every((b) => selectedBugIds.includes(b.id))
                  }
                  onChange={toggleSelectAllVisible}
                />
                <span>
                  {selectedBugIds.length > 0
                    ? `${selectedBugIds.length} selected`
                    : `Select all ${filteredBugs.length} visible`}
                </span>
              </div>

              {selectedBugIds.length > 0 && (
                <div className="mod-buttons">
                  <button
                    type="button"
                    className="admin-action-btn save"
                    disabled={bulkBusy}
                    onClick={() => handleBulkStatusUpdate('RESOLVED')}
                  >
                    ✓ Resolve
                  </button>
                  <button
                    type="button"
                    className="admin-action-btn suspend"
                    disabled={bulkBusy}
                    onClick={() => handleBulkStatusUpdate('IN_PROGRESS')}
                  >
                    In Progress
                  </button>
                  <button
                    type="button"
                    className="admin-action-btn edit"
                    disabled={bulkBusy}
                    onClick={() => handleBulkPriorityUpdate('HIGH')}
                  >
                    Set High
                  </button>
                  <button
                    type="button"
                    className="admin-ghost-btn"
                    disabled={bulkBusy}
                    onClick={() => handleBulkClassUpdate('BUG')}
                  >
                    Tag Bug
                  </button>
                  <button
                    type="button"
                    className="admin-action-btn danger"
                    disabled={bulkBusy}
                    onClick={handleBulkDelete}
                  >
                    🗑️ Delete
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="admin-filter-row" style={{ flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
            {(['ALL', 'BUG', 'FEATURE', 'QOL', 'PROPOSAL'] as const).map((cls) => {
              const active = bugClassFilter === cls;
              const label =
                cls === 'ALL'
                  ? `All (${bugCountsByClass.ALL})`
                  : `${TICKET_CLASS_META[cls].label} (${bugCountsByClass[cls]})`;
              return (
                <button
                  key={cls}
                  type="button"
                  className={active ? 'admin-action-btn edit' : 'admin-ghost-btn'}
                  style={{
                    padding: '5px 12px',
                    fontSize: '12px',
                    borderRadius: '999px',
                    outline: active ? '2px solid #fde047' : 'none',
                  }}
                  onClick={() => setBugClassFilter(cls)}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="admin-filter-row" style={{ flexWrap: 'wrap', gap: '8px' }}>
            <input
              type="text"
              placeholder="Search #ID, summary, reporter, room, or notes..."
              value={bugSearchQuery}
              onChange={(e) => setBugSearchQuery(e.target.value)}
              style={{ flex: 2, minWidth: '220px' }}
            />

            <select
              value={bugCategoryFilter}
              onChange={(e) => setBugCategoryFilter(e.target.value)}
              style={{ maxWidth: '175px' }}
            >
              <option value="ALL">All Categories</option>
              {uniqueBugCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={bugStatusFilter}
              onChange={(e) => setBugStatusFilter(e.target.value)}
              style={{ maxWidth: '150px' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
            </select>

            <select
              value={bugPriorityFilter}
              onChange={(e) => setBugPriorityFilter(e.target.value)}
              style={{ maxWidth: '150px' }}
            >
              <option value="ALL">All Priorities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            <select
              value={bugSortBy}
              onChange={(e) => setBugSortBy(e.target.value as any)}
              style={{ maxWidth: '165px' }}
            >
              <option value="PRIORITY">Sort: Priority</option>
              <option value="NEWEST">Sort: Newest</option>
              <option value="OLDEST">Sort: Oldest</option>
              <option value="ID">Sort: Ticket #</option>
            </select>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                color: '#e2e8f0',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={hideResolvedBugs}
                onChange={(e) => setHideResolvedBugs(e.target.checked)}
              />
              Hide Resolved
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                color: '#e2e8f0',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={onlyWithClues}
                onChange={(e) => setOnlyWithClues(e.target.checked)}
              />
              Has Clues
            </label>
          </div>

          <div className="admin-list-stack">
            {filteredBugs.length === 0 ? (
              <div className="admin-empty-state">No bug reports match the selected filters.</div>
            ) : (
              filteredBugs.map((bug) => {
                const prio = bug.priority || 'MEDIUM';
                const ticketClass = getBugClass(bug);
                const classMeta = TICKET_CLASS_META[ticketClass];
                const notes = Array.isArray(bug.admin_notes) ? bug.admin_notes : [];
                const anomalies: string[] = bug.diagnostic_clues?.flaggedAnomalies || [];
                const isSelected = selectedBugIds.includes(bug.id);

                return (
                  <div
                    key={bug.id}
                    className={`admin-list-card ${isSelected ? 'ticket-card-selected' : ''}`}
                    style={{ borderColor: PRIORITY_COLORS[prio] || '#a855f7' }}
                  >
                    <div className="admin-list-card-row">
                      <div className="admin-list-card-body">
                        <div className="chat-msg-header">
                          <input
                            type="checkbox"
                            className="ticket-checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectBug(bug.id)}
                          />
                          <strong style={{ color: '#fde047', fontSize: '15px' }}>#{bug.id}</strong>
                          <span
                            className="bug-badge"
                            style={{ background: classMeta.bg, color: classMeta.color }}
                          >
                            {classMeta.label}
                          </span>
                          <span
                            className="bug-badge"
                            style={{ background: PRIORITY_COLORS[prio] || '#eab308', color: '#111827' }}
                          >
                            {prio}
                          </span>
                          <span
                            className="bug-badge"
                            style={{ background: STATUS_COLORS[bug.status] || '#f43f5e', color: '#fff' }}
                          >
                            {bug.status}
                          </span>
                          <span className="admin-list-meta">
                            by <strong>{bug.reporter_name}</strong> • {bug.category}
                            {bug.room_code ? ` • Room: ${bug.room_code}` : ''}
                            {bug.seat ? ` (Seat ${bug.seat})` : ''}
                          </span>
                        </div>

                        {editingBugId === bug.id ? (
                          <div className="ticket-summary-edit">
                            <textarea
                              rows={2}
                              value={editingBugSummary}
                              onChange={(e) => setEditingBugSummary(e.target.value)}
                            />
                            <div className="mod-buttons">
                              <button
                                type="button"
                                className="admin-action-btn save"
                                onClick={() => handleSaveBugSummary(bug.id)}
                              >
                                💾 Save
                              </button>
                              <button
                                type="button"
                                className="admin-action-btn cancel"
                                onClick={() => setEditingBugId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="admin-list-message">{bug.summary}</div>
                        )}

                        <div className="admin-list-meta">
                          Reported: {new Date(bug.created_at).toLocaleString()}
                        </div>
                      </div>

                      <div className="mod-buttons">
                        <button
                          type="button"
                          className={
                            bug.status === 'RESOLVED'
                              ? 'admin-action-btn suspend'
                              : 'admin-action-btn save'
                          }
                          style={{ padding: '5px 10px', fontSize: '11.5px' }}
                          onClick={() =>
                            handleUpdateBug(bug.id, {
                              status: bug.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED',
                            })
                          }
                        >
                          {bug.status === 'RESOLVED' ? '↺ Reopen' : '✓ Resolve'}
                        </button>

                        <button
                          type="button"
                          className="admin-ghost-btn"
                          style={{ padding: '5px 9px', fontSize: '11.5px' }}
                          onClick={() => {
                            setEditingBugId(bug.id);
                            setEditingBugSummary(bug.summary);
                          }}
                        >
                          ✏️ Edit
                        </button>

                        <select
                          aria-label="Ticket classification"
                          value={ticketClass}
                          onChange={(e) =>
                            handleSetBugClass(bug.id, e.target.value as TicketClassKey)
                          }
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '11.5px' }}
                        >
                          <option value="BUG">🐞 Bug</option>
                          <option value="FEATURE">✨ Feature</option>
                          <option value="QOL">🎨 QoL</option>
                          <option value="PROPOSAL">💡 Proposal</option>
                        </select>

                        <select
                          value={prio}
                          onChange={(e) => handleUpdateBug(bug.id, { priority: e.target.value })}
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '11.5px' }}
                        >
                          <option value="CRITICAL">Critical</option>
                          <option value="HIGH">High</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="LOW">Low</option>
                        </select>

                        <select
                          value={bug.status}
                          onChange={(e) => handleUpdateBug(bug.id, { status: e.target.value })}
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '11.5px' }}
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="RESOLVED">RESOLVED</option>
                        </select>

                        {(bug.diagnostic_clues || bug.board_snapshot) && (
                          <button
                            type="button"
                            className="admin-action-btn inspect"
                            onClick={() => setInspectedBug(bug)}
                          >
                            🔍 Clues
                          </button>
                        )}

                        <button
                          type="button"
                          className="admin-ghost-btn"
                          style={{ padding: '5px 9px', fontSize: '11.5px' }}
                          onClick={() => handleDownloadBugJson(bug)}
                        >
                          📥 JSON
                        </button>

                        <button
                          type="button"
                          className="admin-action-btn danger"
                          style={{ padding: '5px 9px', fontSize: '11.5px' }}
                          onClick={() => handleDeleteBug(bug.id)}
                        >
                          🗑️
                        </button>
                      </div>
                    </div>

                    {anomalies.length > 0 && (
                      <div className="bug-anomalies-box">
                        <strong>⚠️ Auto-Detected Engine Clues:</strong>
                        <ul>
                          {anomalies.slice(-3).map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {notes.length > 0 && (
                      <div className="bug-notes-box">
                        <span>💬 Progress Notes ({notes.length}):</span>
                        {notes.map((n) => (
                          <div key={n.id} className="bug-note-line">
                            <strong>{n.author}</strong> <span>({new Date(n.createdAt).toLocaleString()})</span>: {n.text}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="announcement-composer-row">
                      <input
                        type="text"
                        placeholder="Add progress comment or fix note..."
                        value={commentDrafts[bug.id] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [bug.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (commentDrafts[bug.id] || '').trim()) {
                            e.preventDefault();
                            handleUpdateBug(bug.id, { newComment: commentDrafts[bug.id] });
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="admin-action-btn save"
                        onClick={() => {
                          if ((commentDrafts[bug.id] || '').trim()) {
                            handleUpdateBug(bug.id, { newComment: commentDrafts[bug.id] });
                          }
                        }}
                      >
                        + Comment
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 6: USER MANAGEMENT */}
      {activeTab === 'USERS' && (
        <div className="panel-box">
          <h3>👥 User Management, Points, Gifting &amp; Moderation</h3>
          <p className="admin-subtext">
            Search for registered users to award Pony Points, gift specific cards, or silence, suspend, and ban accounts.
          </p>

          <input
            type="text"
            placeholder="Search users by username, display name or email..."
            value={userSearchQuery}
            onChange={(e) => {
              setUserSearchQuery(e.target.value);
              fetchUsers(e.target.value);
            }}
            style={{ maxWidth: '420px' }}
          />

          <div className="admin-user-table-wrapper">
            {usersList.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#c084fc' }}>
                No users found.
              </div>
            ) : (
              usersList.map((u) => (
                <div
                  key={u.id}
                  className="admin-user-row"
                  style={{
                    background:
                      selectedUser?.id === u.id ? 'rgba(147, 51, 234, 0.35)' : 'transparent',
                    cursor: 'pointer',
                  }}
                  onClick={() => setSelectedUser(u)}
                >
                  <div>
                    <strong>{u.username}</strong> ({u.display_name || 'No Display Name'})
                    <div style={{ fontSize: '11px', color: '#cbd5e1' }}>{u.email}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ color: '#fde047', fontWeight: 900 }}>
                      🪙 {u.reward_points || 0} Pts
                    </span>
                    <div
                      style={{
                        fontSize: '10px',
                        color: u.is_safe_mode ? '#fca5a5' : '#34d399',
                      }}
                    >
                      {u.is_safe_mode ? 'Restricted / Silenced' : 'Active'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {selectedUser && (
            <div className="admin-selected-user-box">
              <div className="admin-panel-topbar">
                <div>
                  <h4 style={{ margin: '0 0 4px 0', color: '#ffd700' }}>
                    Selected User: {selectedUser.username}
                  </h4>
                  <span style={{ fontSize: '12px', color: '#fbcfe8' }}>
                    Email: {selectedUser.email} • Balance:{' '}
                    <strong>{selectedUser.reward_points || 0} Pony Points</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="admin-action-btn cancel"
                  onClick={() => setSelectedUser(null)}
                >
                  Deselect
                </button>
              </div>

              <div className="mod-buttons">
                <button
                  type="button"
                  className="admin-action-btn points"
                  onClick={() => setActiveModal('POINTS')}
                >
                  🪙 Award Pony Points
                </button>
                <button
                  type="button"
                  className="admin-action-btn edit"
                  onClick={() => setActiveModal('CARD')}
                >
                  🎁 Gift Specific Card
                </button>
                <button
                  type="button"
                  className="admin-action-btn censor"
                  onClick={() => handleModerationAction('SILENCE')}
                >
                  🔇 Silence
                </button>
                <button
                  type="button"
                  className="admin-action-btn suspend"
                  onClick={() => handleModerationAction('SUSPEND')}
                >
                  ⏳ Suspend
                </button>
                <button
                  type="button"
                  className="admin-action-btn danger"
                  onClick={() => handleModerationAction('BAN')}
                >
                  🚫 Ban User
                </button>
                <button
                  type="button"
                  className="admin-action-btn save"
                  onClick={() => handleModerationAction('ACTIVE')}
                >
                  ✅ Restore Active
                </button>
                <button
                  type="button"
                  className="admin-action-btn danger"
                  onClick={() => {
                    setOwnerSecretInput('');
                    setGeneratedTempPassword(null);
                    setTempPasswordError(null);
                    setActiveModal('TEMP_PASSWORD');
                  }}
                >
                  🔑 Reset Password
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: GLOBAL THEME, MAIN MENU UI ASSETS & BINDER COVER */}
      {activeTab === 'THEME_BINDER' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* NEW: Main Menu Playmat & Card Assets (ui_assets/*.webp) */}
          <div className="panel-box">
            <h3>Main Menu &amp; Playmat Assets (R2 ui_assets/ — Auto WebP)</h3>
            <p className="admin-subtext">
              Upload any PNG, JPG, or WebP. The backend automatically resizes, compresses, converts to WebP, and stores it under <code>ui_assets/&lt;key&gt;.webp</code> in Cloudflare R2.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'flex-start' }}>
              <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label className="admin-field-label">
                  Asset Slot:
                  <select
                    value={selectedUiAssetKey}
                    onChange={(e) => {
                      setSelectedUiAssetKey(e.target.value);
                      setUiAssetStatus(null);
                    }}
                  >
                    {UI_ASSET_SLOTS.map((slot) => (
                      <option key={slot.key} value={slot.key}>
                        {slot.label} — {slot.ratio}
                      </option>
                    ))}
                  </select>
                </label>

                <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
                  R2 target: <code>ui_assets/{selectedUiAssetKey}.webp</code>
                </div>

                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingUiAsset}
                  onChange={handleUploadUiAsset}
                />

                {uiAssetStatus && (
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: uiAssetStatus.startsWith('Error') || uiAssetStatus.startsWith('Network')
                        ? '#f87171'
                        : '#34d399',
                    }}
                  >
                    {uiAssetStatus}
                  </div>
                )}
              </div>

              <div style={{ width: '220px', textAlign: 'center' }}>
                <img
                  key={selectedUiPreviewUrl}
                  src={selectedUiPreviewUrl}
                  alt={selectedUiSlot.label}
                  style={{
                    width: '100%',
                    maxHeight: '220px',
                    objectFit: 'cover',
                    borderRadius: '12px',
                    border: '1px solid var(--ui-border)',
                    background: '#0f172a',
                  }}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0.25';
                  }}
                  onLoad={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '1';
                  }}
                />
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '6px' }}>
                  Live preview ({selectedUiSlot.ratio})
                </div>
              </div>
            </div>
          </div>

          <div className="admin-two-col-grid">
            <div className="panel-box">
              <h3>🎨 Global Tab Background &amp; Opacity</h3>
              <p className="admin-subtext">
                Upload wallpapers to R2 and adjust background opacity globally for all visitors.
              </p>
              <label className="admin-field-label">
                Target Tab:
                <select value={selectedBgTab} onChange={(e) => handleTabChange(e.target.value)}>
                  <option value="hub">Main Hub (Landing Arena)</option>
                  <option value="stable">The Stable (Deck Builder)</option>
                  <option value="collection">Collection Binder</option>
                  <option value="shop">Card Shop</option>
                  <option value="fanPage">Fan Art &amp; Lore Page</option>
                  <option value="admin">Admin Panel</option>
                </select>
              </label>

              <BackgroundUploader
                tabKey={selectedBgTab}
                currentUrl={currentTabBgUrl}
                onUploaded={(newUrl) =>
                  setSettings((prev) => ({ ...prev, [`bg_${selectedBgTab}`]: newUrl }))
                }
              />

              {currentTabBgUrl && (
                <div className="admin-preview-box">
                  <img
                    src={currentTabBgUrl}
                    alt="Active Wallpaper Preview"
                    style={{ width: '100%', height: '120px', objectFit: 'cover', opacity }}
                  />
                </div>
              )}

              <label className="admin-field-label">
                Global Wallpaper Opacity: {Math.round(opacity * 100)}%
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={opacity}
                  onChange={(e) => setOpacity(parseFloat(e.target.value))}
                  style={{ accentColor: '#ec4899', cursor: 'pointer' }}
                />
              </label>
              <button
                type="button"
                onClick={handleSaveOpacity}
                disabled={savingOpacity}
                className="mlp-btn"
              >
                {savingOpacity ? 'Saving...' : 'Save Global Opacity'}
              </button>
            </div>

            <div className="panel-box">
              <h3>📖 Collection Binder Cover, Title &amp; Artist Credit</h3>
              <p className="admin-subtext">
                Customize the closed 3-ring binder front cover art, album title, and artist attribution displayed to all players.
              </p>

              <label className="admin-field-label">
                Global Binder Title:
                <input
                  type="text"
                  placeholder="e.g., Equestria Royal Archive"
                  value={binderTitle}
                  onChange={(e) => setBinderTitle(e.target.value)}
                />
              </label>

              <label className="admin-field-label">
                Binder Cover Artist Credit:
                <input
                  type="text"
                  placeholder="e.g., @ArtistHandle / DeviantArt / Pixiv"
                  value={binderArtist}
                  onChange={(e) => setBinderArtist(e.target.value)}
                />
              </label>

              <button
                type="button"
                onClick={handleSaveBinderDetails}
                disabled={savingBinderTitle}
                className="mlp-btn"
              >
                {savingBinderTitle ? 'Saving Binder Details...' : 'Save Binder Title & Artist Credit'}
              </button>

              <div>
                <span className="admin-field-label" style={{ marginBottom: '6px' }}>
                  Binder Cover Artwork (R2 Upload):
                </span>
                <BackgroundUploader
                  tabKey="binder_cover"
                  currentUrl={currentBinderCoverUrl}
                  onUploaded={(newUrl) =>
                    setSettings((prev) => ({ ...prev, bg_binder_cover: newUrl }))
                  }
                />
              </div>

              {currentBinderCoverUrl && (
                <div className="admin-preview-box gold">
                  <img
                    src={currentBinderCoverUrl}
                    alt="Binder Cover Preview"
                    style={{ width: '100%', height: '140px', objectFit: 'cover' }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: META DECK IMPORTER & CONTENT AUDIT */}
      {activeTab === 'AUDIT' && (
        <div className="admin-two-col-grid">
          <form onSubmit={handleImportMetaDeck} className="panel-box">
            <h3>🏆 Publish Decklist to Current Meta</h3>
            <p className="admin-subtext">
              Paste any decklist exported from PonyRec or DreamTCG (e.g., <code>1x SD01-RR04</code>,{' '}
              <code>4x BP04-SR01</code>). The server automatically sorts Mane, Story, Scene, and Main cards.
            </p>

            <label className="admin-field-label">
              Meta Deck Name:
              <input
                type="text"
                required
                placeholder="e.g., Applejack Ramp (BP04 Top Cut)"
                value={metaDeckName}
                onChange={(e) => setMetaDeckName(e.target.value)}
              />
            </label>

            <label className="admin-field-label">
              Pilot / Source Credit:
              <input
                type="text"
                placeholder="e.g., Equestria Meta Archive / DreamTCG"
                value={metaDeckAuthor}
                onChange={(e) => setMetaDeckAuthor(e.target.value)}
              />
            </label>

            <label className="admin-field-label">
              Card IDs &amp; Quantities:
              <textarea
                rows={8}
                required
                placeholder={`1x SD01-RR04\n1x SD01D-C06\n1x SD01D-C07\n1x SD01D-C08\n1x SD01D-C09\n15x SD01-ER04\n4x SD01D-SR01\n...`}
                value={metaDecklistText}
                onChange={(e) => setMetaDecklistText(e.target.value)}
              />
            </label>

            <button type="submit" disabled={importingMetaDeck} className="mlp-btn">
              {importingMetaDeck ? 'Importing Deck...' : '🏆 Publish to Current Meta'}
            </button>
          </form>

          <div className="panel-box">
            <h3>🔍 Audit Decks &amp; Content</h3>
            <p className="admin-subtext">
              Review user-submitted deck lists for Rules v1.3.0 compliance and manage public featured lists.
            </p>
            <div>
              <button type="button" className="mlp-btn">
                Audit Database Decks
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: AWARD PONY POINTS */}
      {activeModal === 'POINTS' && selectedUser && (
        <div className="admin-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, color: '#ffd700' }}>🪙 Award Pony Points</h3>
            <p className="admin-subtext">
              Grant or deduct Pony Points for user <strong>{selectedUser.username}</strong>:
            </p>
            <input
              type="number"
              placeholder="Enter number of points (use negative to deduct)..."
              value={awardPointsInput}
              onChange={(e) => setAwardPointsInput(e.target.value)}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
              <button type="button" className="admin-action-btn cancel" onClick={() => setActiveModal(null)}>
                Cancel
              </button>
              <button type="button" className="admin-action-btn points" onClick={handleAwardPointsSubmit}>
                Submit &amp; Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: GIFT SPECIFIC CARD */}
      {activeModal === 'CARD' && selectedUser && (
        <div className="admin-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, color: '#ffd700' }}>🎁 Gift Specific Card</h3>
            <p className="admin-subtext">
              Select a card to gift directly to <strong>{selectedUser.username}</strong>&apos;s collection:
            </p>

            <input
              type="text"
              placeholder="Search cards by name or ID..."
              value={cardSearchQuery}
              onChange={(e) => setCardSearchQuery(e.target.value)}
            />

            <select
              value={selectedCardId}
              onChange={(e) => setSelectedCardId(e.target.value)}
              style={{ maxHeight: '160px' }}
            >
              {filteredCardsCatalog.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.id}] {c.name} ({c.rarity} - {c.card_type})
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
              <button type="button" className="admin-action-btn cancel" onClick={() => setActiveModal(null)}>
                Cancel
              </button>
              <button type="button" className="admin-action-btn edit" onClick={handleGiftCardSubmit}>
                Gift Card 🎁
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: DIAGNOSTIC CLUES & BOARD SNAPSHOT INSPECTOR */}
      {inspectedBug && (
        <div className="admin-modal-backdrop" onClick={() => setInspectedBug(null)}>
          <div
            className="admin-modal-box"
            style={{ maxWidth: '820px', width: '94vw', maxHeight: '85dvh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-panel-topbar">
              <h3 style={{ margin: 0, color: '#fde047' }}>
                🔍 Diagnostic Clues — Bug #{inspectedBug.id}
              </h3>
              <button type="button" className="admin-action-btn cancel" onClick={() => setInspectedBug(null)}>
                ✕ Close
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '13.5px', color: '#fff' }}>
              <strong>Summary:</strong> {inspectedBug.summary}
            </p>

            {inspectedBug.diagnostic_clues && (
              <>
                <strong style={{ color: '#38bdf8', fontSize: '12.5px' }}>
                  Structured Diagnostic Clues:
                </strong>
                <pre className="admin-json-pre">
                  {JSON.stringify(inspectedBug.diagnostic_clues, null, 2)}
                </pre>
              </>
            )}

            {inspectedBug.board_snapshot && (
              <>
                <strong style={{ color: '#f472b6', fontSize: '12.5px' }}>
                  Full Board Snapshot &amp; Debug Trace:
                </strong>
                <pre className="admin-json-pre">
                  {JSON.stringify(inspectedBug.board_snapshot, null, 2)}
                </pre>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL 4: OWNER-GATED EMERGENCY TEMP PASSWORD */}
      {activeModal === 'TEMP_PASSWORD' && selectedUser && (
        <div className="admin-modal-backdrop" onClick={closeTempPasswordModal}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, color: '#fca5a5' }}>🔑 Emergency Password Reset</h3>
            <p className="admin-subtext">
              Generate a one-time temporary password for <strong>{selectedUser.username}</strong>.
              They will be prompted to set a new password on their next login.
            </p>

            {!generatedTempPassword ? (
              <>
                <input
                  type="password"
                  placeholder="Enter OWNER_RECOVERY_SECRET..."
                  value={ownerSecretInput}
                  onChange={(e) => setOwnerSecretInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGenerateTempPassword();
                  }}
                />
                {tempPasswordError && (
                  <div style={{ color: '#fca5a5', fontSize: '12.5px' }}>{tempPasswordError}</div>
                )}
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
                  <button
                    type="button"
                    className="admin-action-btn cancel"
                    onClick={closeTempPasswordModal}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="admin-action-btn danger"
                    onClick={handleGenerateTempPassword}
                    disabled={tempPasswordLoading}
                  >
                    {tempPasswordLoading ? 'Generating...' : 'Generate Temp Password'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div
                  style={{
                    background: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid #f59e0b',
                    borderRadius: '8px',
                    padding: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <code style={{ color: '#fde047', fontSize: '16px', fontWeight: 700 }}>
                    {generatedTempPassword}
                  </code>
                  <button
                    type="button"
                    className="admin-action-btn points"
                    onClick={() => navigator.clipboard.writeText(generatedTempPassword)}
                  >
                    Copy
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1' }}>
                  Copy this now and send it directly to the user—it will not be shown again once you close this modal.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                  <button
                    type="button"
                    className="admin-action-btn save"
                    onClick={closeTempPasswordModal}
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}