import React, { useState } from 'react';
import { API_BASE_URL } from '../config';
import { useAuth } from '../App';
import './BackgroundUploader.css';

interface Props {
  tabKey: string;
  currentUrl?: string;
  onUploaded?: (newUrl: string) => void;
}

async function optimizeBackgroundToWebp(
  file: File,
  maxWidth: number,
  quality = 0.8
): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  const bitmap = await createImageBitmap(file);
  try {
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality)
    );

    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}

export default function BackgroundUploader({ tabKey, currentUrl, onUploaded }: Props) {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const targetMaxWidth = tabKey === 'binder_cover' ? 1200 : 1920;
      const optimizedFile = await optimizeBackgroundToWebp(file, targetMaxWidth, 0.8);

      const formData = new FormData();
      formData.append('file', optimizedFile);
      formData.append('category', 'theme_bg');
      formData.append('targetKey', tabKey);
      formData.append('uploadedBy', user?.username || 'admin');

      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}/api/media/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Upload failed');
      }

      if (onUploaded) onUploaded(data.publicUrl);
      alert(`Global background updated for "${tabKey}"! All users will now see this wallpaper.`);
    } catch (err: any) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const clearBackground = async () => {
    try {
      const token = localStorage.getItem('token');
      await fetch(`${API_BASE_URL}/api/media/settings/bg_${tabKey}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (onUploaded) onUploaded('');
      alert(`Global background reset for "${tabKey}".`);
    } catch {
      alert('Failed to reset background.');
    }
  };

  return (
    <div className="bg-uploader-widget">
      <label className="bg-upload-label">
        {uploading ? '⏳ Optimizing & Uploading to R2...' : '🖼️ Upload Global Wallpaper'}
        <input
          type="file"
          accept="image/*"
          disabled={uploading}
          onChange={handleFileUpload}
          style={{ display: 'none' }}
        />
      </label>
      {currentUrl && (
        <button type="button" onClick={clearBackground} className="bg-clear-btn">
          Reset BG
        </button>
      )}
    </div>
  );
}