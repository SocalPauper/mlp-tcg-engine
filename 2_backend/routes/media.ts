import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import path from 'path';
import { pool } from '../../4_data/db.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { routeCache } from '../utils/ttlCache.js';

const router = Router();

// Store upload in memory buffer (max 15 MB) for Sharp processing & direct R2 streaming
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  },
});

const ALLOWED_UI_ASSETS: Record<string, { width: number; height: number; fit: 'cover' | 'inside' }> = {
  main_menu_background: { width: 1920, height: 1080, fit: 'cover' },
  main_menu_playmat:    { width: 1920, height: 1080, fit: 'cover' },
  menu_card_play:       { width: 600,  height: 840,  fit: 'cover' },
  menu_card_stable:     { width: 600,  height: 840,  fit: 'cover' },
  menu_card_binder:     { width: 600,  height: 840,  fit: 'cover' },
  menu_card_shop:       { width: 600,  height: 840,  fit: 'cover' },
  menu_card_arcade:     { width: 600,  height: 840,  fit: 'cover' },
  menu_card_standings:  { width: 600,  height: 840,  fit: 'cover' },
  menu_card_account:    { width: 600,  height: 840,  fit: 'cover' },
};

const requireAdminUser = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT is_admin FROM auth.users WHERE id = $1 LIMIT 1',
      [userId]
    );
    if (rows[0]?.is_admin !== true) {
      return res.status(403).json({ success: false, message: 'Forbidden: Admin privileges required' });
    }
    next();
  } catch (err: any) {
    console.error('[MEDIA ADMIN AUTH ERROR]', err.message);
    return res.status(500).json({ success: false, message: 'Authorization check failed' });
  }
};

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

function getUserColumnForSlot(
  slotType: string
): 'avatar_url' | 'equipped_playmat_url' | 'equipped_sleeve_url' | null {
  const s = slotType.toUpperCase();
  if (s === 'AVATAR') return 'avatar_url';
  if (s === 'PLAYMAT') return 'equipped_playmat_url';
  if (s === 'SLEEVE') return 'equipped_sleeve_url';
  return null;
}

// 1. Public: Fetch all global site settings (wallpapers, opacities, announcements, UI asset versions)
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

// 5. Admin: Upload, compress, convert to WebP, and store under ui_assets/ in R2
router.post(
  '/ui-assets/:assetKey',
  authenticateToken,
  requireAdminUser,
  upload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const assetKey = String(req.params.assetKey || '').trim();
      const spec = ALLOWED_UI_ASSETS[assetKey];
      if (!spec) {
        return res.status(400).json({
          success: false,
          message: `Invalid assetKey. Allowed: ${Object.keys(ALLOWED_UI_ASSETS).join(', ')}`,
        });
      }

      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No image file provided.' });
      }

      const webpBuffer = await sharp(req.file.buffer)
        .rotate()
        .resize(spec.width, spec.height, { fit: spec.fit, position: 'center' })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();

      const r2Key = `ui_assets/${assetKey}.webp`;
      const r2 = getR2Client();
      const bucketName = process.env.R2_BUCKET_NAME;
      const r2PublicBase = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');

      if (!r2 || !bucketName || !r2PublicBase) {
        return res.status(500).json({
          success: false,
          message: 'R2 storage environment variables are not configured.',
        });
      }

      await r2.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: r2Key,
          Body: webpBuffer,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=300',
        })
      );

      const version = Date.now();
      const publicUrl = `${r2PublicBase}/${r2Key}?v=${version}`;
      const updatedBy = String(req.user?.username || 'admin');

      await pool.query(
        `INSERT INTO auth.site_settings (setting_key, setting_value, updated_by, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = EXCLUDED.setting_value,
                       updated_by = EXCLUDED.updated_by,
                       updated_at = NOW()`,
        [`ui_asset_ver_${assetKey}`, String(version), updatedBy]
      );

      return res.json({
        success: true,
        key: r2Key,
        url: publicUrl,
        sizeKb: Math.round(webpBuffer.length / 1024),
        version,
      });
    } catch (err: any) {
      console.error('[UI ASSET UPLOAD ERROR]', err.message);
      return res.status(500).json({
        success: false,
        message: err.message || 'Failed to process and upload UI asset.',
      });
    }
  }
);

// 6. Public Gallery Feed (Reusable for Fan Page & Admin Media Manager)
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

// 7. Admin: Delete media entry (and remove from R2 if applicable)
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