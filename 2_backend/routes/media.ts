import { Router, Request, Response } from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import path from 'path';
import { pool } from '../../4_data/db.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { routeCache } from '../utils/ttlCache.js';

const router = Router();

// Store upload in memory buffer (max 10 MB) for direct R2 streaming
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  },
});

function getR2Client(): S3Client | null {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

async function ensureCosmeticsSchema() {
  await pool.query(`
    ALTER TABLE auth.users
      ADD COLUMN IF NOT EXISTS avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS equipped_playmat_url TEXT,
      ADD COLUMN IF NOT EXISTS equipped_sleeve_url TEXT;

    CREATE TABLE IF NOT EXISTS auth.user_cosmetics (
      id SERIAL PRIMARY KEY,
      user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
      slot_type VARCHAR(30) NOT NULL,
      title VARCHAR(120) NOT NULL,
      image_url TEXT NOT NULL,
      file_name TEXT,
      source VARCHAR(40) DEFAULT 'UPLOAD',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

function getUserColumnForSlot(slotType: string): 'avatar_url' | 'equipped_playmat_url' | 'equipped_sleeve_url' | null {
  const s = slotType.toUpperCase();
  if (s === 'AVATAR') return 'avatar_url';
  if (s === 'PLAYMAT') return 'equipped_playmat_url';
  if (s === 'SLEEVE') return 'equipped_sleeve_url';
  return null;
}

// 1. Public: Fetch all global site settings (wallpapers, opacities, announcements)
router.get('/settings', async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT setting_key, setting_value, updated_at FROM auth.site_settings`
    );
    const settingsMap: Record<string, string> = {};
    for (const row of rows) {
      settingsMap[row.setting_key] = row.setting_value;
    }
    res.json({ success: true, settings: settingsMap });
  } catch (err: any) {
    console.error('[MEDIA SETTINGS GET ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to load site settings' });
  }
});

// 2. Admin: Update a scalar setting (e.g., bg_hub_opacity, site_announcement)
router.post('/settings', async (req: Request, res: Response) => {
  try {
    const { key, value, updatedBy } = req.body;
    if (!key || value === undefined) {
      return res.status(400).json({ success: false, message: 'Missing key or value' });
    }

    await pool.query(
      `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value,
                     updated_by = EXCLUDED.updated_by,
                     updated_at = NOW()`,
      [String(key), String(value), updatedBy || 'admin']
    );

    res.json({ success: true, key, value: String(value) });
  } catch (err: any) {
    console.error('[MEDIA SETTINGS POST ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to save setting' });
  }
});

// 3. Admin: Delete / reset a setting
router.delete('/settings/:key', async (req: Request, res: Response) => {
  try {
    const { key } = req.params;
    await pool.query(`DELETE FROM auth.site_settings WHERE setting_key = $1`, [key]);
    res.json({ success: true });
  } catch (err: any) {
    console.error('[MEDIA SETTINGS DELETE ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to reset setting' });
  }
});

// 4. Upload image to Cloudflare R2 + record in auth.uploaded_media (reusable for Admin & Fan Page)
router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file provided' });
    }

    const category = String(req.body.category || 'theme_bg'); // 'theme_bg' | 'fan_art'
    const targetKey = String(req.body.targetKey || 'hub');
    const uploadedBy = String(req.body.uploadedBy || 'admin');
    const title = String(req.body.title || req.file.originalname);

    const ext = path.extname(req.file.originalname) || '.png';
    const uniqueName = `${category}/${targetKey}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;

    let publicUrl = '';
    const r2 = getR2Client();
    const bucketName = process.env.R2_BUCKET_NAME;
    const r2PublicBase = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');

    if (r2 && bucketName && r2PublicBase) {
      await r2.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: uniqueName,
          Body: req.file.buffer,
          ContentType: req.file.mimetype,
        })
      );
      publicUrl = `${r2PublicBase}/${uniqueName}`;
    } else {
      const base64 = req.file.buffer.toString('base64');
      publicUrl = `data:${req.file.mimetype};base64,${base64}`;
    }

    const insertRes = await pool.query(
      `INSERT INTO auth.uploaded_media (category, target_key, title, file_name, public_url, uploaded_by, is_approved)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, public_url, created_at`,
      [
        category,
        targetKey,
        title,
        uniqueName,
        publicUrl,
        uploadedBy,
        category === 'theme_bg',
      ]
    );

    if (category === 'theme_bg') {
      const settingKey = `bg_${targetKey}`;
      await pool.query(
        `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = EXCLUDED.setting_value,
                       updated_by = EXCLUDED.updated_by,
                       updated_at = NOW()`,
        [settingKey, publicUrl, uploadedBy]
      );
    }

    res.json({
      success: true,
      media: insertRes.rows[0],
      publicUrl,
    });
  } catch (err: any) {
    console.error('[MEDIA UPLOAD ERROR]', err.message);
    res.status(500).json({ success: false, message: err.message || 'Image upload failed' });
  }
});

// 5. Public Gallery Feed (Reusable for Fan Page & Admin Media Manager)
router.get('/gallery/:category', async (req: Request, res: Response) => {
  try {
    const { category } = req.params;
    const includeUnapproved = req.query.all === 'true';

    const query = includeUnapproved
      ? `SELECT * FROM auth.uploaded_media WHERE category = $1 ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM auth.uploaded_media WHERE category = $1 AND is_approved = TRUE ORDER BY created_at DESC LIMIT 100`;

    const { rows } = await pool.query(query, [category]);
    res.json({ success: true, items: rows });
  } catch (err: any) {
    console.error('[MEDIA GALLERY ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch gallery' });
  }
});

// 6. Admin: Delete media entry (and remove from R2 if applicable)
router.delete('/item/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      `DELETE FROM auth.uploaded_media WHERE id = $1 RETURNING file_name`,
      [id]
    );

    if (rows[0]?.file_name) {
      const r2 = getR2Client();
      const bucketName = process.env.R2_BUCKET_NAME;
      if (r2 && bucketName) {
        await r2
          .send(new DeleteObjectCommand({ Bucket: bucketName, Key: rows[0].file_name }))
          .catch(() => {});
      }
    }

    res.json({ success: true });
  } catch (err: any) {
    console.error('[MEDIA DELETE ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to delete media' });
  }
});

// =========================================================================
// PLAYER COSMETICS: PLAYMAT, DECK SLEEVE & AVATAR FRAMEWORK
// =========================================================================

router.get('/cosmetics/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  try {
    await ensureCosmeticsSchema();
    const [userRes, itemsRes] = await Promise.all([
      pool.query(
        `SELECT avatar_url, equipped_playmat_url, equipped_sleeve_url
         FROM auth.users WHERE id = $1`,
        [userId]
      ),
      pool.query(
        `SELECT id, slot_type, title, image_url, source, created_at
         FROM auth.user_cosmetics
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
      ),
    ]);

    const equipped = userRes.rows[0] || {
      avatar_url: null,
      equipped_playmat_url: null,
      equipped_sleeve_url: null,
    };

    res.json({
      success: true,
      equipped,
      items: itemsRes.rows,
    });
  } catch (err: any) {
    console.error('[COSMETICS GET ERROR]', err.message);
    res.status(500).json({ success: false, message: 'Failed to load player cosmetics.' });
  }
});

router.post(
  '/cosmetics/upload',
  authenticateToken,
  upload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    if (!req.file) return res.status(400).json({ success: false, message: 'No image provided.' });

    const slotType = String(req.body.slotType || '').toUpperCase();
    const userCol = getUserColumnForSlot(slotType);
    if (!userCol) {
      return res.status(400).json({
        success: false,
        message: 'Invalid cosmetic slotType. Must be AVATAR, PLAYMAT, or SLEEVE.',
      });
    }

    const title = String(req.body.title || req.file.originalname || slotType).slice(0, 100);
    const ext = path.extname(req.file.originalname) || '.webp';
    const uniqueName = `cosmetics/${slotType.toLowerCase()}/${userId}-${Date.now()}-${crypto
      .randomBytes(4)
      .toString('hex')}${ext}`;

    try {
      await ensureCosmeticsSchema();

      let publicUrl = '';
      const r2 = getR2Client();
      const bucketName = process.env.R2_BUCKET_NAME;
      const r2PublicBase = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');

      if (r2 && bucketName && r2PublicBase) {
        await r2.send(
          new PutObjectCommand({
            Bucket: bucketName,
            Key: uniqueName,
            Body: req.file.buffer,
            ContentType: req.file.mimetype,
          })
        );
        publicUrl = `${r2PublicBase}/${uniqueName}`;
      } else {
        const base64 = req.file.buffer.toString('base64');
        publicUrl = `data:${req.file.mimetype};base64,${base64}`;
      }

      const insertRes = await pool.query(
        `INSERT INTO auth.user_cosmetics (user_id, slot_type, title, image_url, file_name, source)
         VALUES ($1, $2, $3, $4, $5, 'UPLOAD')
         RETURNING id, slot_type, title, image_url, source, created_at`,
        [userId, slotType, title, publicUrl, uniqueName]
      );

      await pool.query(`UPDATE auth.users SET ${userCol} = $1 WHERE id = $2`, [publicUrl, userId]);
      routeCache.invalidate(`auth:me:${String(userId)}`);

      res.json({
        success: true,
        item: insertRes.rows[0],
        publicUrl,
        slotType,
      });
    } catch (err: any) {
      console.error('[COSMETICS UPLOAD ERROR]', err.message);
      res.status(500).json({ success: false, message: err.message || 'Cosmetic upload failed.' });
    }
  }
);

router.post(
  '/cosmetics/equip',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const slotType = String(req.body.slotType || '').toUpperCase();
    const userCol = getUserColumnForSlot(slotType);
    if (!userCol) {
      return res.status(400).json({ success: false, message: 'Invalid slotType.' });
    }

    const imageUrl = req.body.imageUrl ? String(req.body.imageUrl).trim() : null;

    try {
      await ensureCosmeticsSchema();
      await pool.query(`UPDATE auth.users SET ${userCol} = $1 WHERE id = $2`, [imageUrl, userId]);
      routeCache.invalidate(`auth:me:${String(userId)}`);
      res.json({ success: true, slotType, imageUrl });
    } catch (err: any) {
      console.error('[COSMETICS EQUIP ERROR]', err.message);
      res.status(500).json({ success: false, message: 'Failed to update equipped cosmetic.' });
    }
  }
);

router.delete(
  '/cosmetics/:id',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    try {
      await ensureCosmeticsSchema();
      const { rows } = await pool.query(
        `DELETE FROM auth.user_cosmetics
         WHERE id = $1 AND user_id = $2
         RETURNING slot_type, image_url, file_name`,
        [req.params.id, userId]
      );

      if (rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Cosmetic item not found.' });
      }

      const deleted = rows[0];
      const userCol = getUserColumnForSlot(deleted.slot_type);
      if (userCol) {
        await pool.query(
          `UPDATE auth.users SET ${userCol} = NULL WHERE id = $1 AND ${userCol} = $2`,
          [userId, deleted.image_url]
        );
      }

      if (deleted.file_name) {
        const r2 = getR2Client();
        const bucketName = process.env.R2_BUCKET_NAME;
        if (r2 && bucketName) {
          await r2
            .send(new DeleteObjectCommand({ Bucket: bucketName, Key: deleted.file_name }))
            .catch(() => {});
        }
      }

      routeCache.invalidate(`auth:me:${String(userId)}`);
      res.json({ success: true });
    } catch (err: any) {
      console.error('[COSMETICS DELETE ERROR]', err.message);
      res.status(500).json({ success: false, message: 'Failed to delete cosmetic.' });
    }
  }
);

export default router;