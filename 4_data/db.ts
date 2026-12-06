import pkg from 'pg';
import dotenv from 'dotenv';

dotenv.config();
const { Pool } = pkg;

export type AppEnv = 'dev' | 'prod';

export function resolveAppEnv(): AppEnv {
  const raw = (process.env.APP_ENV || process.env.NODE_ENV || 'prod').trim().toLowerCase();
  return raw === 'dev' || raw === 'development' ? 'dev' : 'prod';
}

export function resolveDatabaseUrl(appEnv: AppEnv = resolveAppEnv()): string | undefined {
  if (appEnv === 'dev' && process.env.DEV_DATABASE_URL) {
    return process.env.DEV_DATABASE_URL;
  }
  return process.env.DATABASE_URL;
}

export function describeDatabaseTarget(connectionString: string | undefined): string {
  if (!connectionString) return '(missing DATABASE_URL)';
  try {
    const parsed = new URL(connectionString);
    const dbName = parsed.pathname.replace(/^\//, '') || '(default)';
    return `${dbName} @ ${parsed.hostname}`;
  } catch {
    return '(unparsed connection string)';
  }
}

export const appEnv: AppEnv = resolveAppEnv();
export const activeDatabaseUrl: string | undefined = resolveDatabaseUrl(appEnv);

export const pool = new Pool({
  connectionString: activeDatabaseUrl,
  ssl: {
    rejectUnauthorized: false,
  },
});

export async function initDatabase() {
  console.log(`[DATABASE] Mode=${appEnv.toUpperCase()} | Target=${describeDatabaseTarget(activeDatabaseUrl)}`);
  const client = await pool.connect();
  try {
    await client.query('SET search_path TO game, auth, public;');

    await client.query('CREATE SCHEMA IF NOT EXISTS game;');
    await client.query('CREATE SCHEMA IF NOT EXISTS auth;');

    await client.query(`
      CREATE TABLE IF NOT EXISTS auth.users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        display_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        age INT NOT NULL,
        is_safe_mode BOOLEAN DEFAULT TRUE,
        is_verified_adult BOOLEAN DEFAULT FALSE,
        is_admin BOOLEAN DEFAULT FALSE,
        is_verified BOOLEAN DEFAULT FALSE,
        verification_token VARCHAR(255),
        reward_points INT DEFAULT 500,
        win_streak INT DEFAULT 0,
        last_first_win_date DATE,
        pity_counter INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS display_name VARCHAR(100);
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS age INT;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_safe_mode BOOLEAN DEFAULT TRUE;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_verified_adult BOOLEAN DEFAULT FALSE;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS verification_token VARCHAR(255);
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS reward_points INT DEFAULT 500;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS win_streak INT DEFAULT 0;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS last_first_win_date DATE;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS pity_counter INT DEFAULT 0;
    `);

    const idTypeRes = await client.query(`
      SELECT data_type, udt_name
      FROM information_schema.columns
      WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'id';
    `);
    const udt = idTypeRes.rows[0]?.udt_name || 'int4';
    const userIdColType =
      udt === 'uuid' ? 'UUID' : udt === 'int8' ? 'BIGINT' : udt === 'int4' ? 'INT' : 'VARCHAR(100)';

    await client.query(`
      CREATE TABLE IF NOT EXISTS auth.point_transactions (
        id SERIAL PRIMARY KEY,
        user_id ${userIdColType} NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        room_code VARCHAR(100),
        queue_type VARCHAR(50) NOT NULL,
        delta INT NOT NULL,
        reason TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, room_code)
      );
    `);

    await client.query(`
      INSERT INTO auth.user_cards (user_id, card_id, quantity, user_alerted)
      SELECT u.id, c.id,
        CASE WHEN c.card_type ILIKE '%Mane%' THEN 1 ELSE 4 END,
        TRUE
      FROM auth.users u
      CROSS JOIN game.cards c
      WHERE (c.rarity IN ('C', 'U', 'R', 'SPR') OR c.id ILIKE 'SD01%' OR c.element = 'Everyday')
        AND c.id NOT ILIKE '%-S'
      ON CONFLICT (user_id, card_id) DO UPDATE
      SET quantity = GREATEST(auth.user_cards.quantity, EXCLUDED.quantity);
    `);

    console.log('[DATABASE] Database initialization, economy ledger, and 4x starter unlocks complete.');
  } finally {
    client.release();
  }
}