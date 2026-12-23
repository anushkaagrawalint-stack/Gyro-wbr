import { db } from '../db';

/**
 * Data layer for the /forgot one-time codes (public.password_resets). Business rules
 * (throttles, expiry, attempt limits, anti-enumeration) live in resets.ts; this only reads
 * and writes rows, mirroring peopleStore.ts. The default is Postgres; tests can inject their own.
 */
export interface ResetRow {
  id: string;
  user_id: string;
  email: string;
  code_hash: string;
  expires_at: string; // ISO
  attempts: number;
  used_at: string | null;
  created_at: string; // ISO
}

export interface ResetStore {
  create(row: { id: string; userId: string; email: string; codeHash: string; expiresAt: Date }): Promise<void>;
  /** How many codes this user has been issued since `since` (for the per-24h cap). */
  countSince(userId: string, since: Date): Promise<number>;
  /** When this user last requested a code (for the cooldown), or null. */
  lastRequestAt(userId: string): Promise<Date | null>;
  /** The newest unused, unexpired code for this user, or null. */
  activeFor(userId: string): Promise<ResetRow | null>;
  bumpAttempts(id: string): Promise<void>;
  markUsed(id: string): Promise<void>;
}

const COLS = 'id, user_id, email, code_hash, expires_at, attempts, used_at, created_at';

// Create the table on first use, mirroring db/004_create_password_resets.sql.
let ready: Promise<void> | null = null;
const ensure = () =>
  (ready ??= db()
    .query(
      `CREATE TABLE IF NOT EXISTS public.password_resets (
         id          uuid        PRIMARY KEY,
         user_id     uuid        NOT NULL,
         email       text        NOT NULL,
         code_hash   text        NOT NULL,
         expires_at  timestamptz NOT NULL,
         attempts    integer     NOT NULL DEFAULT 0,
         used_at     timestamptz,
         created_at  timestamptz NOT NULL DEFAULT now()
       );
       CREATE INDEX IF NOT EXISTS password_resets_user_created_idx
         ON public.password_resets (user_id, created_at DESC);`,
    )
    .then(() => undefined, (e) => { ready = null; throw e; }));

export const pgResetStore: ResetStore = {
  async create({ id, userId, email, codeHash, expiresAt }) {
    await ensure();
    await db().query(
      `INSERT INTO public.password_resets (id, user_id, email, code_hash, expires_at) VALUES ($1, $2, $3, $4, $5)`,
      [id, userId, email, codeHash, expiresAt.toISOString()],
    );
  },
  async countSince(userId, since) {
    await ensure();
    const r = await db().query<{ n: string }>(
      `SELECT count(*)::int AS n FROM public.password_resets WHERE user_id = $1 AND created_at >= $2`,
      [userId, since.toISOString()],
    );
    return Number(r.rows[0]?.n ?? 0);
  },
  async lastRequestAt(userId) {
    await ensure();
    const r = await db().query<{ created_at: string }>(
      `SELECT created_at FROM public.password_resets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    return r.rows[0] ? new Date(r.rows[0].created_at) : null;
  },
  async activeFor(userId) {
    await ensure();
    const r = await db().query<ResetRow>(
      `SELECT ${COLS} FROM public.password_resets
         WHERE user_id = $1 AND used_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    return r.rows[0] ?? null;
  },
  async bumpAttempts(id) {
    await ensure();
    await db().query(`UPDATE public.password_resets SET attempts = attempts + 1 WHERE id = $1`, [id]);
  },
  async markUsed(id) {
    await ensure();
    await db().query(`UPDATE public.password_resets SET used_at = now() WHERE id = $1`, [id]);
  },
};
