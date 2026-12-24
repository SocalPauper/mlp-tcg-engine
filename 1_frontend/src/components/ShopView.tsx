import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config';
import { useAuth } from '../App';
import {
  formatDisplayCardType,
  formatRarityBadge,
  getOfficialFoilClass,
  isShiningCard,
} from '../utils/cardTaxonomy';
import CardPreviewModal, {
  PreviewableCard,
  invalidatePreviewCollectionCache,
  resolveCardArtist,
} from './CardPreviewModal';
import './ShopView.css';

interface CardItem extends PreviewableCard {
  id: string;
  name: string;
  card_type: string;
  element: string;
  rarity: string;
  cost: number;
  power: number;
  effect_text?: string;
  image_url?: string;
  artist?: string | null;
  convertedToDust?: number;
}

interface WeeklyDeal {
  id: number;
  price: number;
  slot_index: number;
  card_id: string;
  name: string;
  card_type: string;
  element: string;
  rarity: string;
  cost: number;
  power: number;
  effect_text?: string;
  image_url?: string;
  artist?: string | null;
}

type ShopShelf = 'ALL' | 'WEEKLY' | 'GENERAL' | 'SET' | 'CHARACTER' | 'HIGH_VALUE' | 'TRADE_IN';

const R2_BASE = 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev';
const R2_CARDS_BASE = `${R2_BASE}/cards`;
const CARD_BACK_URL = `${R2_CARDS_BASE}/CardBack.webp`;

const PACK_ART_URLS: Record<string, string> = {
  // Core Boosters — distinct showcase art
  STANDARD: `${R2_CARDS_BASE}/BP03-CR01.webp`,
  BUNDLE: `${R2_CARDS_BASE}/BP04-GR01.webp`,
  // Set Boosters — official Kayou pack wrappers in R2 cards/ folder
  SET_BP01: `${R2_CARDS_BASE}/bp01.webp`,
  SET_BP02: `${R2_CARDS_BASE}/bp02.webp`,
  SET_BP03: `${R2_CARDS_BASE}/bp03.webp`,
  SET_BP04: `${R2_CARDS_BASE}/bp04.webp`,
  // Character Boosters — kept as-is
  CHAR_TWILIGHT: `${R2_CARDS_BASE}/SD01-RR01.webp`,
  CHAR_RAINBOW: `${R2_CARDS_BASE}/SD01-RR02.webp`,
  CHAR_APPLEJACK: `${R2_CARDS_BASE}/SD01-RR03.webp`,
  CHAR_RARITY: `${R2_CARDS_BASE}/SD01-RR04.webp`,
  CHAR_FLUTTERSHY: `${R2_CARDS_BASE}/SD01-RR05.webp`,
  CHAR_PINKIE: `${R2_CARDS_BASE}/SD01-RR06.webp`,
  // High-Value Vault Boosters — distinct Shining / RR showcase arts
  SHINING: `${R2_CARDS_BASE}/BP02-RR01-S.webp`,
  ROYAL_VAULT: `${R2_CARDS_BASE}/BP03-CR01-S.webp`,
  PRISMATIC_ALL_FOIL: `${R2_CARDS_BASE}/BP04-RR01-S.webp`,
};

const PACK_ART_FALLBACKS: Record<string, string> = {
  SET_BP01: `${R2_CARDS_BASE}/BP01-CR01.webp`,
  SET_BP02: `${R2_CARDS_BASE}/BP02-CR01.webp`,
  SET_BP03: `${R2_CARDS_BASE}/BP03-CR01.webp`,
  SET_BP04: `${R2_CARDS_BASE}/BP04-CR01.webp`,
};

export default function ShopView() {
  const { user, updateUserPoints } = useAuth();
  const [points, setPoints] = useState<number>(user?.reward_points ?? 0);
  const [pityCounter, setPityCounter] = useState<number>(0);
  const [weekId, setWeekId] = useState<string>('');
  const [deals, setDeals] = useState<WeeklyDeal[]>([]);
  const [tiers, setTiers] = useState<Record<string, any>>({});
  const [ownedQuantities, setOwnedQuantities] = useState<Record<string, number>>({});
  const [tradeInSummary, setTradeInSummary] = useState<{
    extraCardsCount: number;
    totalPointsValue: number;
  }>({ extraCardsCount: 0, totalPointsValue: 0 });
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [activeShelf, setActiveShelf] = useState<ShopShelf>('ALL');

  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [bgOpacity, setBgOpacity] = useState<number>(1);

  const [activePackTier, setActivePackTier] = useState<{ key: string; name: string } | null>(null);
  const [packStage, setPackStage] = useState<'SEALED' | 'RIPPING' | 'REVEALING'>('SEALED');
  const [pulledCards, setPulledCards] = useState<CardItem[] | null>(null);
  const [autoDustBanner, setAutoDustBanner] = useState<number>(0);
  const [flippedIndices, setFlippedIndices] = useState<Record<number, boolean>>({});
  const [previewCard, setPreviewCard] = useState<PreviewableCard | null>(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/media/settings`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.settings) {
          if (data.settings.bg_shop) setCustomBgUrl(data.settings.bg_shop);
          if (data.settings.bg_shop_opacity !== undefined) {
            setBgOpacity(parseFloat(data.settings.bg_shop_opacity));
          }
        }
      })
      .catch((err) => console.error('Error loading global shop theme:', err));
  }, []);

  const syncPoints = (newVal: number) => {
    setPoints(newVal);
    updateUserPoints(newVal);
  };

  const getMaxCopiesForCard = (cardType?: string) => {
    const t = String(cardType || '').toLowerCase();
    return t.includes('mane') || t.includes('main') ? 1 : 4;
  };

  const getOwnedCount = (card: { id: string; card_type?: string; rarity?: string }) => {
    const maxPlayset = getMaxCopiesForCard(card.card_type);
    if (ownedQuantities[card.id] !== undefined) {
      return Number(ownedQuantities[card.id]) || 0;
    }
    const id = String(card.id || '').toUpperCase();
    const rarity = String(card.rarity || 'C').toUpperCase();
    if (isShiningCard(id)) return 0;
    if (/^SD/i.test(id) || ['C', 'U', 'SPR', 'ER'].includes(rarity)) return maxPlayset;
    return 0;
  };

  const fetchShopData = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const [shopRes, collectionRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/api/shop/status`, { headers }),
        token
          ? axios.get(`${API_BASE_URL}/api/auth/me/collection`, { headers }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const data = shopRes.data;
      syncPoints(data.reward_points);
      setPityCounter(data.pityCounter ?? 0);
      setWeekId(data.weekId || '');
      setDeals(data.weeklyDeals || []);
      setTiers(data.tiers || {});
      if (data.tradeInSummary) {
        setTradeInSummary(data.tradeInSummary);
      }

      const mergedOwned: Record<string, number> = { ...(data.ownedQuantities || {}) };
      if (collectionRes && Array.isArray(collectionRes.data)) {
        for (const row of collectionRes.data) {
          if (row?.card_id) {
            mergedOwned[row.card_id] = Number(row.quantity) || 0;
          }
        }
      }
      setOwnedQuantities(mergedOwned);
    } catch (err) {
      console.error('Failed to load shop', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShopData();
  }, []);

  const handleBuyPack = async (tierKey: string, cost: number, tierName: string) => {
    if (points < cost) {
      setMessage('Not enough Pony Points! Play matches, hit the arcade, or trade in extras at the counter.');
      return;
    }
    setPurchasing(true);
    setMessage(null);
    setAutoDustBanner(0);
    try {
      const token = localStorage.getItem('token');
      const { data } = await axios.post(
        `${API_BASE_URL}/api/shop/buy-pack`,
        { tier: tierKey },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      syncPoints(data.remainingPoints);
      if (data.pityCounter !== undefined) setPityCounter(data.pityCounter);
      if (data.tradeInSummary) setTradeInSummary(data.tradeInSummary);
      if (data.ownedQuantities) {
        setOwnedQuantities((prev) => ({ ...prev, ...data.ownedQuantities }));
      }
      invalidatePreviewCollectionCache();
      if (data.autoDustEarned > 0) setAutoDustBanner(data.autoDustEarned);
      setPulledCards(data.cards);
      setActivePackTier({ key: tierKey, name: tierName });
      setPackStage('SEALED');
      setFlippedIndices({});
    } catch (err: any) {
      setMessage(err.response?.data?.error || 'Failed to open pack.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleRipPack = () => {
    if (packStage !== 'SEALED') return;
    setPackStage('RIPPING');
    setTimeout(() => {
      setPackStage('REVEALING');
    }, 680);
  };

  const handleCardSlotClick = (card: CardItem, idx: number) => {
    if (!flippedIndices[idx]) {
      setFlippedIndices((prev) => ({ ...prev, [idx]: true }));
    } else {
      setPreviewCard(card);
    }
  };

  const revealAllCards = () => {
    if (!pulledCards) return;
    const all: Record<number, boolean> = {};
    pulledCards.forEach((_, idx) => {
      all[idx] = true;
    });
    setFlippedIndices(all);
  };

  const closePackModal = () => {
    setPulledCards(null);
    setActivePackTier(null);
    setPackStage('SEALED');
    setFlippedIndices({});
    setPreviewCard(null);
    setAutoDustBanner(0);
  };

  const handleBuyDeal = async (deal: WeeklyDeal) => {
    const maxPlayset = getMaxCopiesForCard(deal.card_type);
    const prevOwned = getOwnedCount({
      id: deal.card_id,
      card_type: deal.card_type,
      rarity: deal.rarity,
    });

    if (prevOwned >= maxPlayset) {
      setMessage(`You already own the maximum playset (${prevOwned}/${maxPlayset}) of ${deal.name}!`);
      return;
    }

    if (points < deal.price) {
      setMessage('Not enough Pony Points for this display case single.');
      return;
    }

    setPurchasing(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('token');
      const { data } = await axios.post(
        `${API_BASE_URL}/api/shop/buy-deal`,
        { dealId: deal.id },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      syncPoints(data.remainingPoints);
      if (data.tradeInSummary) setTradeInSummary(data.tradeInSummary);

      const resolvedQty = Math.min(
        maxPlayset,
        typeof data.newQuantity === 'number' ? data.newQuantity : prevOwned + 1
      );
      const resolvedMax =
        typeof data.maxPlayset === 'number' ? data.maxPlayset : maxPlayset;

      setOwnedQuantities((prev) => ({
        ...prev,
        ...(data.ownedQuantities || {}),
        [deal.card_id]: resolvedQty,
      }));
      invalidatePreviewCollectionCache();
      setMessage(`Added 1 copy of ${deal.name} (${resolvedQty}/${resolvedMax} owned)!`);
      await fetchShopData();
    } catch (err: any) {
      console.error('Failed to buy deal', err);
      const serverError = err?.response?.data?.error || err?.response?.data?.message;
      setMessage(serverError || 'Failed to purchase single. Please try again.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleTradeInExtras = async () => {
    if (tradeInSummary.extraCardsCount <= 0) return;
    if (
      !window.confirm(
        `Sell back ${tradeInSummary.extraCardsCount} extra card(s) beyond your 4-card playsets for +${tradeInSummary.totalPointsValue} Pony Points?`
      )
    ) {
      return;
    }

    setPurchasing(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('token');
      const { data } = await axios.post(
        `${API_BASE_URL}/api/shop/trade-in-extras`,
        {},
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      syncPoints(data.remainingPoints);
      setTradeInSummary(data.tradeInSummary || { extraCardsCount: 0, totalPointsValue: 0 });
      if (data.ownedQuantities) {
        setOwnedQuantities((prev) => ({ ...prev, ...data.ownedQuantities }));
      }
      invalidatePreviewCollectionCache();
      setMessage(
        `Sold back ${data.tradedCount} extra copy/copies beyond 4x playsets for +${data.pointsEarned} Pony Points!`
      );
      await fetchShopData();
    } catch (err: any) {
      setMessage(err.response?.data?.error || 'Failed to sell back extra cards.');
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) {
    return (
      <div className="shop-viewport">
        <div className="shop-loading">Unlocking the Canterlot Card Shop...</div>
      </div>
    );
  }

  const allRevealed =
    pulledCards !== null &&
    pulledCards.length > 0 &&
    pulledCards.every((_, idx) => Boolean(flippedIndices[idx]));

  const formatRate = (prob: number) => {
    const pct = prob * 100;
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  };

  const getPackVisualClass = (key: string) => {
    const k = key.toLowerCase();
    if (k === 'shining') return 'tier-harmony';
    if (k === 'bundle') return 'tier-royal';
    if (k === 'royal_vault') return 'tier-royal-vault';
    if (k === 'prismatic_all_foil') return 'tier-prismatic';
    if (k.startsWith('set_bp01')) return 'tier-set-bp01';
    if (k.startsWith('set_bp02')) return 'tier-set-bp02';
    if (k.startsWith('set_bp03')) return 'tier-set-bp03';
    if (k.startsWith('set_bp04')) return 'tier-set-bp04';
    if (k === 'char_twilight') return 'tier-char-twilight';
    if (k === 'char_rainbow') return 'tier-char-rainbow';
    if (k === 'char_applejack') return 'tier-char-applejack';
    if (k === 'char_rarity') return 'tier-char-rarity';
    if (k === 'char_fluttershy') return 'tier-char-fluttershy';
    if (k === 'char_pinkie') return 'tier-char-pinkie';
    return 'tier-sparkle';
  };

  const generalTiers = Object.entries(tiers).filter(([, t]) => t?.category === 'GENERAL');
  const setPackTiers = Object.entries(tiers).filter(([, t]) => t?.category === 'SET');
  const characterTiers = Object.entries(tiers).filter(([, t]) => t?.category === 'CHARACTER');
  const highValueTiers = Object.entries(tiers).filter(([, t]) => t?.category === 'HIGH_VALUE');

  const renderPackShelf = (
    title: string,
    tag: string,
    desc: string,
    entries: Array<[string, any]>,
    shelfVariant: 'wood' | 'velvet' | 'gold' = 'wood'
  ) => {
    if (entries.length === 0) return null;
    return (
      <section className={`shop-shelf-panel shelf-${shelfVariant}`}>
        <div className="shop-section-header">
          <h3>{title}</h3>
          <span className="week-tag">{tag}</span>
        </div>
        <p className="shop-section-desc">{desc}</p>

        <div className="packs-showcase-grid">
          {entries.map(([key, tier]) => {
            const artUrl = PACK_ART_URLS[key] || '';
            const isWrapperArt = key.startsWith('SET_');
            const affordable = points >= tier.cost;
            return (
              <div key={key} className="pack-showcase-column">
                <div
                  className={`shiny-foil-pack ${getPackVisualClass(key)} ${
                    isWrapperArt ? 'is-official-wrapper' : ''
                  }`}
                  onClick={() => !purchasing && handleBuyPack(key, tier.cost, tier.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && !purchasing && handleBuyPack(key, tier.cost, tier.name)
                  }
                >
                  {artUrl && (
                    <img
                      src={artUrl}
                      alt={tier.name}
                      className={isWrapperArt ? 'foil-pack-wrapper-img' : 'foil-pack-art-bg'}
                      loading="lazy"
                      onError={(e) => {
                        const fallback = PACK_ART_FALLBACKS[key];
                        if (fallback && e.currentTarget.src !== fallback) {
                          e.currentTarget.src = fallback;
                        } else {
                          e.currentTarget.style.display = 'none';
                        }
                      }}
                    />
                  )}
                  {!isWrapperArt && (
                    <>
                      <div className="foil-pack-scrim" aria-hidden="true" />
                      <div className="foil-pack-crimp" />
                      <div className="foil-pack-center">
                        <div className="foil-pack-logo">EQUESTRIA CLASH</div>
                        <div className="foil-pack-tier-title">{tier.name}</div>
                        <div className="foil-pack-count-badge">{tier.badge}</div>
                        <div className="foil-pack-cost-pill">{tier.cost} PP</div>
                      </div>
                      <div className="foil-pack-crimp bottom" />
                    </>
                  )}
                </div>

                <div className="pack-shelf-ledge" aria-hidden="true" />

                <div className="pack-distribution-box">
                  <div className="pack-dist-header">
                    <h4>{tier.name}</h4>
                    <span className="pack-dist-cost">{tier.cost} PP</span>
                  </div>
                  <p className="pack-dist-desc">{tier.description}</p>

                  {tier.rates && (
                    <div className="pack-odds-pills">
                      {Object.entries(tier.rates).map(([rar, prob]) => (
                        <span
                          key={rar}
                          className={`odds-pill odds-${rar.toLowerCase()}`}
                        >
                          {rar === 'SHINING' ? '※ Shining' : rar}: {formatRate(Number(prob))}
                        </span>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    className={`shop-buy-btn ${!affordable ? 'insufficient' : ''}`}
                    disabled={purchasing}
                    onClick={() => handleBuyPack(key, tier.cost, tier.name)}
                  >
                    {purchasing
                      ? 'Pulling Pack...'
                      : affordable
                      ? `Buy Pack • ${tier.cost} PP`
                      : `Need ${tier.cost - points} More PP`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div
      className="shop-viewport"
      style={customBgUrl ? { backgroundImage: `url(${customBgUrl})` } : undefined}
    >
      {customBgUrl && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#12081c',
            opacity: 1 - bgOpacity,
            zIndex: 1,
            pointerEvents: 'none',
          }}
        />
      )}

      <div className="shop-container">
        <CardPreviewModal
          card={previewCard}
          ownedCount={previewCard ? getOwnedCount(previewCard) : undefined}
          onClose={() => setPreviewCard(null)}
        />

        {/* Storefront Marquee Header */}
        <header className="shop-header">
          <div className="shop-brand-block">
            <div className="shop-open-sign">● OPEN • LGS COUNTER</div>
            <h2>Canterlot Card Shop</h2>
            <span className="shop-subtitle">
              All C, U, SPR &amp; ER cards are free! Pull official Kayou chase hits: SR, GR, CR, RR &amp; Shining (※)
            </span>
          </div>

          <div className="shop-header-actions">
            <div
              className="pity-tracker-pill"
              title="Guaranteed RR or Shining (※) every 10th Standard chase slot"
            >
              <span>RR+ Pity</span>
              <strong>{pityCounter}/10</strong>
              <div className="pity-bar-track">
                <div
                  className="pity-bar-fill"
                  style={{ width: `${Math.min(100, (pityCounter / 10) * 100)}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              className="trade-in-btn"
              disabled={purchasing || tradeInSummary.extraCardsCount <= 0}
              onClick={handleTradeInExtras}
            >
              {tradeInSummary.extraCardsCount > 0
                ? `Trade In ${tradeInSummary.extraCardsCount} Extra(s) (+${tradeInSummary.totalPointsValue} PP)`
                : '4x Playset Protected'}
            </button>

            <div className="shop-points-badge">
              <span>Balance</span>
              <strong>{points.toLocaleString()} PP</strong>
            </div>
          </div>
        </header>

        {/* TCG Counter Shelf Tabs */}
        <nav className="shop-shelf-tabs" aria-label="Shop shelves">
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'ALL' ? 'active' : ''}`}
            onClick={() => setActiveShelf('ALL')}
          >
            All Shelves
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'WEEKLY' ? 'active' : ''}`}
            onClick={() => setActiveShelf('WEEKLY')}
          >
            Display Case ({deals.length})
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'GENERAL' ? 'active' : ''}`}
            onClick={() => setActiveShelf('GENERAL')}
          >
            Core Packs
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'SET' ? 'active' : ''}`}
            onClick={() => setActiveShelf('SET')}
          >
            Set Packs (BP01–04)
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'CHARACTER' ? 'active' : ''}`}
            onClick={() => setActiveShelf('CHARACTER')}
          >
            Mane 6 Packs
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'HIGH_VALUE' ? 'active' : ''}`}
            onClick={() => setActiveShelf('HIGH_VALUE')}
          >
            High-Value Vault
          </button>
          <button
            type="button"
            className={`shop-shelf-tab ${activeShelf === 'TRADE_IN' ? 'active' : ''}`}
            onClick={() => setActiveShelf('TRADE_IN')}
          >
            Trade-In Desk
          </button>
        </nav>

        {message && <div className="shop-message-banner">{message}</div>}

        {/* Glass Display Case — Cards of the Week */}
        {(activeShelf === 'ALL' || activeShelf === 'WEEKLY') && (
          <section className="shop-section glass-display-case">
            <div className="shop-section-header">
              <h3>Glass Display Case — Weekly Singles</h3>
              {weekId && <span className="week-tag">Rotating • {weekId}</span>}
            </div>
            <p className="shop-section-desc">
              Hand-picked chase singles up to a full playset (4x standard / 1x Main Character). Tap any card to inspect abilities &amp; artist credit.
            </p>

            <div className="weekly-easels-grid">
              {deals.length === 0 ? (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '24px', color: 'var(--ui-text-muted)', fontWeight: 700 }}>
                  Weekly singles are currently restocking. Refresh in a moment to view this week&apos;s display case!
                </div>
              ) : (
                deals.map((deal) => {
                  const maxCopies = getMaxCopiesForCard(deal.card_type);
                  const owned = Math.min(
                    maxCopies,
                    getOwnedCount({
                      id: deal.card_id,
                      card_type: deal.card_type,
                      rarity: deal.rarity,
                    })
                  );
                  const isMaxed = owned >= maxCopies;
                  const dealCardObj: PreviewableCard = {
                    id: deal.card_id,
                    name: deal.name,
                    card_type: deal.card_type,
                    element: deal.element,
                    rarity: deal.rarity,
                    cost: deal.cost,
                    power: deal.power,
                    effect_text: deal.effect_text,
                    image_url: deal.image_url,
                    artist: deal.artist,
                  };

                  return (
                    <div key={deal.id} className="easel-stage">
                      <div className="easel-spotlight-beam" aria-hidden="true" />
                      <span className="easel-rarity-pill">
                        {formatRarityBadge(deal.rarity, deal.card_id)}
                      </span>

                      <div className="mini-easel-assembly">
                        <div className="easel-top-finial" />
                        <div
                          className={`easel-card-canvas ${getOfficialFoilClass({
                            id: deal.card_id,
                            rarity: deal.rarity,
                          })}`}
                          onClick={() => setPreviewCard(dealCardObj)}
                        >
                          <img src={deal.image_url || CARD_BACK_URL} alt={deal.name} />
                        </div>
                        <div className="easel-ledge" />
                        <div className="easel-legs" aria-hidden="true">
                          <span className="easel-leg left" />
                          <span className="easel-leg right" />
                        </div>
                      </div>

                      <div className="easel-info-plaque">
                        <h4>{deal.name}</h4>
                        <div className="easel-card-meta">
                          {formatDisplayCardType(deal.card_type)} • {deal.element || 'Unaligned'}
                        </div>
                        <div className="easel-artist-line">
                          🎨 {resolveCardArtist(dealCardObj)}
                        </div>
                        <div
                          className={`easel-owned-line ${isMaxed ? 'maxed' : ''}`}
                        >
                          Owned: {owned} / {maxCopies}
                        </div>
                        <button
                          type="button"
                          className="shop-buy-btn deal-btn"
                          disabled={purchasing || isMaxed}
                          onClick={() => handleBuyDeal(deal)}
                        >
                          {isMaxed
                            ? `Max Playset (${owned}/${maxCopies})`
                            : `Buy Single • ${deal.price} PP`}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Core Packs Shelf */}
        {(activeShelf === 'ALL' || activeShelf === 'GENERAL') &&
          renderPackShelf(
            'Core Booster Shelf',
            'Best Value',
            'Standard 3-card chase boosters and discounted 5-pack boxes. Excess 5th+ copies auto-convert to Pony Points.',
            generalTiers,
            'wood'
          )}

        {/* Set-Specific Packs Shelf */}
        {(activeShelf === 'ALL' || activeShelf === 'SET') &&
          renderPackShelf(
            'Set Booster Wall (BP01 – BP04)',
            'Targeted Set Pools • 115 PP',
            'Hunting a specific wave? Pull 3 chase cards strictly from the booster set on the wrapper.',
            setPackTiers,
            'wood'
          )}

        {/* Character-Specific Packs Shelf */}
        {(activeShelf === 'ALL' || activeShelf === 'CHARACTER') &&
          renderPackShelf(
            'Mane 6 Character Shelf',
            'Character Pools • 125 PP',
            'Each pack contains 3 chase cards featuring or referencing that specific Mane Character.',
            characterTiers,
            'velvet'
          )}

        {/* High-Value Vault Shelf */}
        {(activeShelf === 'ALL' || activeShelf === 'HIGH_VALUE') &&
          renderPackShelf(
            'High-Value Collector Vault',
            'Guaranteed Premium Hits',
            'High-roller foil packs focused strictly on Colorful Rares (CR), Ruby Rares (RR), and Shining (※) alternate arts.',
            highValueTiers,
            'gold'
          )}

        {/* Trade-In Desk */}
        {(activeShelf === 'ALL' || activeShelf === 'TRADE_IN') && (
          <section className="shop-section trade-in-desk">
            <div className="shop-section-header">
              <h3>Trade-In Desk (Duplicate Buyback)</h3>
              <span className="week-tag">
                {tradeInSummary.extraCardsCount > 0
                  ? `${tradeInSummary.extraCardsCount} Extra(s) Ready`
                  : '0 Extras Found'}
              </span>
            </div>
            <p className="shop-section-desc">
              Sell back any extra copies beyond a full <strong>4-card playset</strong> (1x for Main Characters):{' '}
              <strong>SR: 10 • GR: 20 • CR: 35 • RR: 50 • Shining (※): 75 PP</strong>
            </p>
            <button
              type="button"
              className="trade-in-btn"
              disabled={purchasing || tradeInSummary.extraCardsCount <= 0}
              onClick={handleTradeInExtras}
            >
              {tradeInSummary.extraCardsCount > 0
                ? `Trade In ${tradeInSummary.extraCardsCount} Extra Card(s) for +${tradeInSummary.totalPointsValue} PP`
                : 'No Extra Copies Beyond 4x Playset'}
            </button>
          </section>
        )}

        {/* Pack Rip & Reveal Modal */}
        {pulledCards && (
          <div
            className="pack-reveal-backdrop"
            onClick={() => {
              if (packStage === 'REVEALING' && allRevealed && !previewCard) closePackModal();
            }}
          >
            <div
              className={`pack-reveal-modal ${previewCard ? 'pause-foil-animations' : ''}`}
              onClick={(e) => e.stopPropagation()}
            >
              {packStage !== 'REVEALING' ? (
                <div className="sealed-pack-stage">
                  <h3>{activePackTier?.name || 'Booster Pack'} Ready!</h3>
                  <p>Tap the foil pack to tear it open on the counter.</p>

                  <div
                    className={`booster-foil-wrapper ${
                      packStage === 'RIPPING' ? 'ripping-active' : 'sealed-idle'
                    } ${getPackVisualClass(activePackTier?.key || 'standard')}`}
                    onClick={handleRipPack}
                  >
                    <div className="booster-foil-top-flap">
                      <span className="foil-crimp-lines" />
                      <span className="foil-tear-hint">TEAR HERE</span>
                    </div>
                    <div className="booster-tear-laser" />
                    <div className="booster-foil-body" style={{ position: 'relative', overflow: 'hidden' }}>
                      {activePackTier?.key && PACK_ART_URLS[activePackTier.key] && (
                        <img
                          src={PACK_ART_URLS[activePackTier.key]}
                          alt=""
                          className="foil-pack-art-bg"
                          onError={(e) => {
                            const fallback = PACK_ART_FALLBACKS[activePackTier.key];
                            if (fallback && e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                            } else {
                              e.currentTarget.style.display = 'none';
                            }
                          }}
                        />
                      )}
                      <div className="foil-pack-scrim" aria-hidden="true" />
                      <div className="booster-emblem" style={{ position: 'relative', zIndex: 2 }}>
                        EQUESTRIA CLASH
                      </div>
                      <div className="booster-sub-emblem" style={{ position: 'relative', zIndex: 2 }}>
                        {activePackTier?.name}
                      </div>
                      <div className="booster-sparkle-ring" style={{ position: 'relative', zIndex: 2 }}>
                        ✦ ✧ ✦
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="shop-buy-btn rip-trigger-btn"
                    onClick={handleRipPack}
                    disabled={packStage === 'RIPPING'}
                  >
                    {packStage === 'RIPPING' ? 'Ripping Foil...' : 'Rip Open Pack!'}
                  </button>
                </div>
              ) : (
                <>
                  <h3>Tap to Flip — Click Revealed Cards to Inspect</h3>
                  <p>
                    Tap a face-down card to reveal it, or click an open card for rules text &amp; artist credit.
                    {autoDustBanner > 0 && (
                      <strong style={{ color: '#fde047', display: 'block', marginTop: '4px' }}>
                        Excess 5th+ copies converted into +{autoDustBanner} Pony Points!
                      </strong>
                    )}
                  </p>

                  <div className="pulled-cards-row">
                    {pulledCards.map((card, idx) => {
                      const isFlipped = Boolean(flippedIndices[idx]);
                      const foilCls = getOfficialFoilClass(card);
                      const isUltra = Boolean(foilCls);
                      return (
                        <div
                          key={idx}
                          className={`flip-card-scene ${isFlipped ? 'is-flipped' : ''} ${
                            isUltra ? 'ultra-foil' : ''
                          }`}
                          style={{ animationDelay: `${idx * 0.08}s` }}
                          onClick={() => handleCardSlotClick(card, idx)}
                        >
                          <div className="flip-card-inner">
                            <div className="flip-card-face flip-card-back">
                              <img src={CARD_BACK_URL} alt="Card Back" />
                              {!isFlipped && <span className="tap-to-flip-pill">Tap to Flip</span>}
                            </div>

                            <div className={`flip-card-face flip-card-front ${foilCls}`}>
                              <span
                                className={`pulled-rarity rarity-${String(
                                  card.rarity || ''
                                ).toLowerCase()}`}
                              >
                                {formatRarityBadge(card.rarity, card.id)}
                              </span>
                              <img src={card.image_url || CARD_BACK_URL} alt={card.name} />
                              <h5>{card.name}</h5>
                              <span>
                                {card.convertedToDust
                                  ? `+${card.convertedToDust} PP Dust`
                                  : 'Click to Preview'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pack-modal-actions">
                    {!allRevealed && (
                      <button
                        type="button"
                        className="shop-buy-btn deal-btn"
                        style={{ width: 'auto', padding: '10px 22px' }}
                        onClick={revealAllCards}
                      >
                        Reveal All Cards
                      </button>
                    )}
                    <button
                      type="button"
                      className="shop-buy-btn"
                      style={{ width: 'auto', padding: '10px 26px' }}
                      onClick={closePackModal}
                    >
                      Collect &amp; Close
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}