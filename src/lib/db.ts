import { Pool } from 'pg';

// One pool per server process (re-used across hot reloads in dev). Only the shared budget uses it.
const g = globalThis as unknown as { __wbrPool?: Pool };

export function db(): Pool {
  if (!g.__wbrPool) {
    const raw = process.env.DATABASE_URL;
    if (!raw) throw new Error('DATABASE_URL is not set, so the budget cannot be read or saved.');
    // same pinning as the PMIX dashboard: require/prefer/verify-ca already mean verify-full
    const url = raw.replace(/([?&]sslmode=)(require|prefer|verify-ca)\b/i, '$1verify-full');
    g.__wbrPool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000 });
  }
  return g.__wbrPool;
}
