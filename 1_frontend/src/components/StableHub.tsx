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

function isCardUnowned(card: any, ownedIds: Set<string>): boolean {
  if (!card) return false;
  const id = String(card.id || '');
  if (id.toUpperCase().endsWith('-S') || id.startsWith('※')) {
    return !ownedIds.has(id);
  }

  const type = String(card.card_type || '').trim().toLowerCase();
  if (type === 'scene' || type === 'item' || type === 'event') return false;

  const setCode = String(card.set_code || '');
  if (/^SD/i.test(id) || /^SD/i.test(setCode)) return false;

  const rarity = String(card.rarity || 'C').toUpperCase();
  if (['C', 'U', 'R', 'SPR', 'ER'].includes(rarity)) return false;

  const isEveryday =
    String(card.element || '').trim().toLowerCase() === 'everyday' ||
    /everyday/i.test(card.name || '') ||
    /-EV/i.test(id);
  if (isEveryday) return false;

  return !ownedIds.has(id);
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

      const ownedIds = new Set<string>(
        Array.isArray(colData) ? colData.map((row: any) => String(row.card_id)) : []
      );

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