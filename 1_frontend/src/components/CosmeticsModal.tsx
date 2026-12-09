import React, { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../config';
import { useAuth } from '../App';

type CosmeticSlot = 'AVATAR' | 'SLEEVE' | 'PLAYMAT';

interface CosmeticItem {
  id: number;
  slot_type: CosmeticSlot;
  title: string;
  image_url: string;
  source: string;
  created_at: string;
}

interface CosmeticsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

async function optimizeCosmeticImage(file: File, slot: CosmeticSlot): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const maxDim = slot === 'AVATAR' ? 512 : slot === 'SLEEVE' ? 800 : 1920;

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale =
        Math.max(bitmap.width, bitmap.height) > maxDim
          ? maxDim / Math.max(bitmap.width, bitmap.height)
          : 1;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', 0.85)
      );
      if (!blob) return file;
      const baseName = file.name.replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}

export default function CosmeticsModal({ isOpen, onClose }: CosmeticsModalProps) {
  const { user, refreshUserSession } = useAuth();
  const [activeSlot, setActiveSlot] = useState<CosmeticSlot>('PLAYMAT');
  const [items, setItems] = useState<CosmeticItem[]>([]);
  const [equipped, setEquipped] = useState<{
    avatar_url: string | null;
    equipped_playmat_url: string | null;
    equipped_sleeve_url: string | null;
  }>({
    avatar_url: null,
    equipped_playmat_url: null,
    equipped_sleeve_url: null,
  });
  const [titleInput, setTitleInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const loadCosmetics = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/media/cosmetics/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        setItems(Array.isArray(data.items) ? data.items : []);
        if (data.equipped) setEquipped(data.equipped);
      }
    } catch (err) {
      console.error('Failed to load cosmetics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      loadCosmetics();
    }
  }, [isOpen, user]);

  if (!isOpen) return null;

  const activeEquippedUrl =
    activeSlot === 'AVATAR'
      ? equipped.avatar_url
      : activeSlot === 'SLEEVE'
      ? equipped.equipped_sleeve_url
      : equipped.equipped_playmat_url;

  const slotItems = items.filter((i) => i.slot_type === activeSlot);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const token = localStorage.getItem('token');
    if (!token) return;

    setUploading(true);
    try {
      const optimized = await optimizeCosmeticImage(file, activeSlot);
      const formData = new FormData();
      formData.append('file', optimized);
      formData.append('slotType', activeSlot);
      formData.append('title', titleInput.trim() || file.name.replace(/\.[^.]+$/, ''));

      const res = await fetch(`${getApiBaseUrl()}/api/media/cosmetics/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Upload failed');
      }

      setTitleInput('');
      await loadCosmetics();
      await refreshUserSession();
    } catch (err: any) {
      alert(err?.message || 'Failed to upload cosmetic.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleEquip = async (imageUrl: string | null) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/media/cosmetics/equip`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ slotType: activeSlot, imageUrl }),
      });
      const data = await res.json();
      if (data?.success) {
        await loadCosmetics();
        await refreshUserSession();
      }
    } catch (err) {
      console.error('Equip failed:', err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this uploaded cosmetic?')) return;
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/media/cosmetics/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await loadCosmetics();
        await refreshUserSession();
      }
    } catch (err) {
      console.error('Delete cosmetic failed:', err);
    }
  };

  return (
    <div className="nav-bug-backdrop" onClick={onClose}>
      <div
        className="nav-bug-modal"
        style={{ maxWidth: '640px', maxHeight: '88dvh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>🎨 Player Cosmetics (Playmat, Sleeves &amp; Avatar)</h3>
          <button type="button" className="nav-bug-cancel-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <p style={{ marginTop: '6px' }}>
          Upload and equip custom <strong>Playmats</strong>, <strong>Deck Sleeves</strong>, and{' '}
          <strong>Profile Avatars</strong>—your equipped cosmetics appear live in matches!
        </p>

        {/* Slot Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
          {(
            [
              { id: 'PLAYMAT', label: '🗺️ Playmat' },
              { id: 'SLEEVE', label: '🃏 Deck Sleeve' },
              { id: 'AVATAR', label: '🦄 Avatar' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="auth-action-btn"
              style={{
                opacity: activeSlot === tab.id ? 1 : 0.62,
                borderColor: activeSlot === tab.id ? '#fde047' : 'transparent',
              }}
              onClick={() => setActiveSlot(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Upload Box */}
        <div
          style={{
            background: 'rgba(15, 7, 26, 0.55)',
            border: '1.5px solid var(--ui-border)',
            borderRadius: '14px',
            padding: '12px',
            marginBottom: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <input
            type="text"
            placeholder={`Optional ${activeSlot.toLowerCase()} name...`}
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '10px',
              background: 'var(--ui-surface-bg)',
              color: 'var(--ui-text)',
              border: '1.5px solid var(--ui-border)',
            }}
          />
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="auth-action-btn" style={{ cursor: 'pointer' }}>
              {uploading ? '⏳ Uploading to R2...' : `📤 Upload Custom ${activeSlot}`}
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={handleUpload}
                style={{ display: 'none' }}
              />
            </label>
            {activeEquippedUrl && (
              <button
                type="button"
                className="nav-bug-cancel-btn"
                onClick={() => handleEquip(null)}
              >
                Reset to Default
              </button>
            )}
          </div>
        </div>

        {/* Saved Items Grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '20px' }}>Loading cosmetics...</div>
        ) : slotItems.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '24px',
              border: '1.5px dashed var(--ui-border)',
              borderRadius: '14px',
              color: 'var(--ui-text-muted)',
              fontSize: '13px',
            }}
          >
            No custom {activeSlot.toLowerCase()}s uploaded yet. Upload an image above to equip it!
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
              gap: '12px',
            }}
          >
            {slotItems.map((item) => {
              const isEquipped = activeEquippedUrl === item.image_url;
              return (
                <div
                  key={item.id}
                  style={{
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: isEquipped ? '2.5px solid #fde047' : '1.5px solid var(--ui-border)',
                    borderRadius: '12px',
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    alignItems: 'center',
                  }}
                >
                  <img
                    src={item.image_url}
                    alt={item.title}
                    style={{
                      width: '100%',
                      height: activeSlot === 'PLAYMAT' ? '82px' : '115px',
                      objectFit: activeSlot === 'PLAYMAT' ? 'cover' : 'contain',
                      borderRadius: '8px',
                    }}
                  />
                  <strong
                    style={{
                      fontSize: '12px',
                      textAlign: 'center',
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.title}
                  </strong>
                  <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
                    <button
                      type="button"
                      className="auth-action-btn"
                      style={{ flex: 1, fontSize: '11px', padding: '4px 8px' }}
                      onClick={() => handleEquip(item.image_url)}
                    >
                      {isEquipped ? '✅ Equipped' : 'Equip'}
                    </button>
                    <button
                      type="button"
                      className="nav-bug-cancel-btn"
                      style={{ padding: '4px 8px', fontSize: '11px' }}
                      onClick={() => handleDelete(item.id)}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}