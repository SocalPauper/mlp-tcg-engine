import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../../4_data/db.js';
import { sendVerificationEmail } from '../services/mailer.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { routeCache } from '../utils/ttlCache.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'mlp_tcg_super_secret_key_2026';
const AUTH_ME_TTL_MS = 10_000;

function getAuthMeCacheKey(userId: string | number) {
  return `auth:me:${String(userId)}`;
}

async function ensureAlphaTesterColumns(clientOrPool: any) {
  await clientOrPool.query(`
    ALTER TABLE auth.users
      ADD COLUMN IF NOT EXISTS is_alpha_tester BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS alpha_tester_granted_at TIMESTAMPTZ;
  `);
}

// CURRENT SESSION ENDPOINT
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false });

    const cacheKey = getAuthMeCacheKey(userId);
    const cached = routeCache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    await ensureAlphaTesterColumns(pool);

    const result = await pool.query(
      `SELECT id, username, display_name, email, is_safe_mode, is_verified, is_admin,
              COALESCE(is_alpha_tester, FALSE) AS is_alpha_tester,
              reward_points, win_streak
       FROM auth.users WHERE id = $1`,
      [userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false });

    const user = result.rows[0];
    const adminFlag = Boolean(user.is_admin === true);
    const alphaFlag = Boolean(user.is_alpha_tester === true);
    const payload = {
      success: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        email: user.email,
        isSafeMode: Boolean(user.is_safe_mode),
        isVerified: Boolean(user.is_verified),
        isAdmin: adminFlag,
        is_admin: adminFlag,
        isAlphaTester: alphaFlag,
        is_alpha_tester: alphaFlag,
        reward_points: user.reward_points ?? 500,
        win_streak: user.win_streak ?? 0,
      },
    };

    routeCache.set(cacheKey, payload, AUTH_ME_TTL_MS);
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ success: false });
  }
});

// CLAIM ALPHA TESTER MODE (1,000,000 PP + FULL CARD POOL + DB AUDIT FLAG)
router.post('/claim-alpha-tester', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Sign in first.' });
  }

  const client = await pool.connect();
  try {
    await ensureAlphaTesterColumns(client);
    await client.query('BEGIN');

    const userRes = await client.query(
      `SELECT id, username, is_verified, COALESCE(is_alpha_tester, FALSE) AS is_alpha_tester, reward_points
       FROM auth.users WHERE id = $1 FOR UPDATE`,
      [userId]
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const userRow = userRes.rows[0];
    if (!userRow.is_verified) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        message: 'Please verify your account email before activating Alpha Tester Mode.',
      });
    }

    if (userRow.is_alpha_tester) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Alpha Tester Mode is already active on your account!',
      });
    }

    const updatedUser = await client.query(
      `UPDATE auth.users
       SET is_alpha_tester = TRUE,
           alpha_tester_granted_at = NOW(),
           reward_points = 1000000
       WHERE id = $1
       RETURNING reward_points, is_alpha_tester`,
      [userId]
    );

    await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       SELECT $1, id,
         CASE
           WHEN LOWER(COALESCE(card_type, '')) LIKE '%mane%'
             OR LOWER(COALESCE(card_type, '')) LIKE '%main character%'
           THEN 1
           ELSE 4
         END,
         TRUE
       FROM game.cards
       WHERE LOWER(COALESCE(card_type, '')) <> 'token'
       ON CONFLICT (user_id, card_id)
       DO UPDATE SET
         quantity = GREATEST(auth.user_cards.quantity, EXCLUDED.quantity),
         user_alerted = TRUE`,
      [userId]
    );

    try {
      const txCode = `ALPHA-GRANT-${userId}`;
      await client.query(
        `INSERT INTO auth.point_transactions (user_id, room_code, queue_type, delta, reason)
         VALUES ($1, $2, 'ALPHA_TESTER', $3, 'Activated Alpha Tester Mode (1,000,000 PP + Full Card Catalog)')
         ON CONFLICT DO NOTHING`,
        [userId, txCode, 1000000 - (Number(userRow.reward_points) || 0)]
      );
    } catch {
      // Ignore if point_transactions constraint differs
    }

    await client.query('COMMIT');
    routeCache.invalidate(getAuthMeCacheKey(userId));
    routeCache.invalidatePrefix(`shop:status:${String(userId)}:`);

    return res.json({
      success: true,
      message:
        'Alpha Tester Mode activated! Granted 1,000,000 Pony Points and unlocked every card in the database.',
      reward_points: Number(updatedUser.rows[0]?.reward_points ?? 1000000),
      isAlphaTester: true,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[ALPHA TESTER CLAIM ERROR]', err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'Failed to activate Alpha Tester Mode.',
    });
  } finally {
    client.release();
  }
});

// GET USER CARD COLLECTION
router.get('/me/collection', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await pool.query(
      'SELECT card_id, quantity, user_alerted FROM auth.user_cards WHERE user_id = $1',
      [req.user?.id]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('Error fetching collection:', err);
    return res.status(500).json([]);
  }
});

// ACKNOWLEDGE NEW UNLOCKS
router.post('/me/collection/acknowledge', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    await pool.query(
      'UPDATE auth.user_cards SET user_alerted = TRUE WHERE user_id = $1 AND user_alerted = FALSE',
      [req.user?.id]
    );
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false });
  }
});

// REGISTER ENDPOINT
router.post('/register', async (req, res) => {
  const { username, displayName, email, password, age } = req.body;

  if (!username || !displayName || !password || age === undefined) {
    return res.status(400).json({ success: false, message: 'Missing required registration fields.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT id FROM auth.users WHERE username = $1 OR ($2::text IS NOT NULL AND email = $2)',
      [username, email || null]
    );

    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Username or email already in use.' });
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);
    const verificationToken = crypto.randomBytes(32).toString('hex');

    const isVerified = !email;
    const isSafeMode = !(age >= 13);

    const insertResult = await client.query(
      `INSERT INTO auth.users (username, display_name, email, password_hash, age, verification_token, is_verified, is_safe_mode, reward_points, is_admin)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 500, FALSE) 
       RETURNING id, username, display_name, email, reward_points, is_safe_mode, is_verified, is_admin`,
      [username, displayName, email || null, passwordHash, age, verificationToken, isVerified, isSafeMode]
    );

    const newUser = insertResult.rows[0];

    await client.query(
      `INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
       SELECT $1, id,
         CASE WHEN card_type ILIKE '%Mane%' THEN 1 ELSE 4 END,
         TRUE
       FROM game.cards
       WHERE (
           LOWER(card_type) IN ('scene', 'item', 'event')
           OR rarity IN ('C', 'U', 'R', 'SPR', 'ER')
           OR id ILIKE 'SD01%'
           OR LOWER(COALESCE(element, '')) = 'everyday'
         )
         AND id NOT ILIKE '%-S'
         AND LOWER(COALESCE(card_type, '')) <> 'token'
       ON CONFLICT (user_id, card_id) DO NOTHING`,
      [newUser.id]
    );

    await client.query('COMMIT');

    const token = jwt.sign(
      {
        id: newUser.id,
        username: newUser.username,
        isSafeMode: Boolean(newUser.is_safe_mode),
        isVerifiedAdult: false,
        isAdmin: false,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    if (email) {
      try {
        await sendVerificationEmail(email, verificationToken);
      } catch (emailErr) {
        console.error('Failed to send verification email:', emailErr);
      }
    }

    return res.status(201).json({
      success: true,
      message: email
        ? 'Registration successful! Please check your email to verify your account.'
        : 'Registration successful!',
      token,
      user: {
        id: newUser.id,
        username: newUser.username,
        displayName: newUser.display_name,
        email: newUser.email,
        isSafeMode: Boolean(newUser.is_safe_mode),
        isVerified: Boolean(newUser.is_verified),
        isAdmin: false,
        is_admin: false,
        isAlphaTester: false,
        is_alpha_tester: false,
        reward_points: newUser.reward_points ?? 500,
      },
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Registration error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during registration.' });
  } finally {
    client.release();
  }
});

// LOGIN ENDPOINT
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username and password are required.' });
  }

  try {
    await ensureAlphaTesterColumns(pool);
    const result = await pool.query('SELECT * FROM auth.users WHERE username = $1 OR email = $1', [
      username,
    ]);

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const user = result.rows[0];
    const passwordMatch = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatch) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    let currentSafeMode = user.is_safe_mode;
    if (user.is_verified && user.age >= 13 && currentSafeMode) {
      await pool.query('UPDATE auth.users SET is_safe_mode = FALSE WHERE id = $1', [user.id]);
      currentSafeMode = false;
    }

    const adminFlag = Boolean(user.is_admin === true);
    const alphaFlag = Boolean(user.is_alpha_tester === true);

    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
        isSafeMode: Boolean(currentSafeMode),
        isVerifiedAdult: Boolean(user.is_verified_adult),
        isAdmin: adminFlag,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    routeCache.invalidate(getAuthMeCacheKey(user.id));

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        email: user.email,
        isSafeMode: Boolean(currentSafeMode),
        isVerified: Boolean(user.is_verified),
        isAdmin: adminFlag,
        is_admin: adminFlag,
        isAlphaTester: alphaFlag,
        is_alpha_tester: alphaFlag,
        reward_points: user.reward_points ?? 500,
      },
    });
  } catch (err: any) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during login.' });
  }
});

// EMAIL VERIFICATION ENDPOINT
router.get('/verify', async (req, res) => {
  const { token } = req.query;

  if (!token) return res.status(401).json({ success: false, message: 'No verification token provided.' });
  if (typeof token !== 'string') return res.status(400).json({ success: false, message: 'Invalid token format.' });

  try {
    const userResult = await pool.query(
      'SELECT id, age, is_verified FROM auth.users WHERE verification_token = $1',
      [token]
    );
    if (userResult.rows.length === 0)
      return res.status(400).json({ success: false, message: 'Token invalid or expired.' });

    const user = userResult.rows[0];
    const removeSafeMode = user.age >= 13;

    await pool.query(
      `UPDATE auth.users 
       SET is_verified = TRUE, 
           is_safe_mode = CASE WHEN $2::boolean THEN FALSE ELSE is_safe_mode END, 
           verification_token = NULL 
       WHERE id = $1`,
      [user.id, removeSafeMode]
    );

    routeCache.invalidate(getAuthMeCacheKey(user.id));

    return res.json({ success: true, message: 'Email verified successfully! Safe mode has been removed.' });
  } catch (err) {
    console.error('Verification error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during verification.' });
  }
});

// LOGOUT ENDPOINT
router.post('/logout', (req: AuthenticatedRequest, res) => {
  if (req.user?.id) {
    routeCache.invalidate(getAuthMeCacheKey(req.user.id));
  }
  return res.json({ success: true, message: 'Logged out successfully.' });
});

export default router;