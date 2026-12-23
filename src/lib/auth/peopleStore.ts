import { db } from '../db';
import type { Person } from '../types';

/**
 * The data layer for user accounts. Business rules (validation, "last admin", uniqueness) live in people.ts;
 * this only reads and writes rows. The default is Postgres (public.users_wbr); tests inject an in-memory one,
 * exactly as the budget does with SettingsStore.
 */
export interface PeopleStore {
  /** Everyone, ordered by name. */
  list(): Promise<Person[]>;
  get(id: string): Promise<Person | null>;
  /** Case-insensitive lookup by email. */
  getByEmail(email: string): Promise<Person | null>;
  /** Insert, or replace the row with this id. */
  put(p: Person): Promise<void>;
  remove(id: string): Promise<void>;
  /** Record a successful sign-in; best-effort, never blocks login. */
  markLogin(id: string): Promise<void>;
}

const COLS = 'id, name, email, password_salt, password_hash, password_sealed, locations, role';

interface Row {
  id: string;
  name: string;
  email: string;
  password_salt: string;
  password_hash: string;
  password_sealed: string | null;
  locations: string[] | null;
  role: Person['role'];
}

const toPerson = (r: Row): Person => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
  locations: r.locations ?? [],
  salt: r.password_salt,
  hash: r.password_hash,
  pw: r.password_sealed ?? undefined,
});

// Create the table on first use, mirroring db/001_create_users_wbr.sql. One promise per process (like budget's ensure()).
let ready: Promise<void> | null = null;
const ensure = () =>
  (ready ??= db()
    .query(
      `CREATE TABLE IF NOT EXISTS public.users_wbr (
         id               uuid        PRIMARY KEY,
         name             text        NOT NULL,
         email            text        NOT NULL,
         password_salt    text        NOT NULL,
         password_hash    text        NOT NULL,
         password_sealed  text,
         locations        text[]      NOT NULL DEFAULT '{}',
         role             text        NOT NULL CHECK (role IN ('kutlerri_admin','super_admin','corporate_admin','franchise_mgr','general_mgr')),
         created_at       timestamptz NOT NULL DEFAULT now(),
         last_update      timestamptz NOT NULL DEFAULT now(),
         last_login       timestamptz,
         CONSTRAINT users_wbr_location_has_store CHECK (role NOT IN ('franchise_mgr','general_mgr') OR cardinality(locations) > 0)
       );
       CREATE UNIQUE INDEX IF NOT EXISTS users_wbr_email_lower_uq ON public.users_wbr (lower(email));`,
    )
    .then(() => undefined, (e) => { ready = null; throw e; }));

/** Postgres-backed store (public.users_wbr). The production default. */
export const pgPeopleStore: PeopleStore = {
  async list() {
    await ensure();
    const r = await db().query<Row>(`SELECT ${COLS} FROM public.users_wbr ORDER BY lower(name), id`);
    return r.rows.map(toPerson);
  },
  async get(id) {
    await ensure();
    const r = await db().query<Row>(`SELECT ${COLS} FROM public.users_wbr WHERE id = $1`, [id]);
    return r.rows[0] ? toPerson(r.rows[0]) : null;
  },
  async getByEmail(email) {
    await ensure();
    const r = await db().query<Row>(`SELECT ${COLS} FROM public.users_wbr WHERE lower(email) = lower($1)`, [email]);
    return r.rows[0] ? toPerson(r.rows[0]) : null;
  },
  async put(p) {
    await ensure();
    await db().query(
      `INSERT INTO public.users_wbr (id, name, email, password_salt, password_hash, password_sealed, locations, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name, email = excluded.email,
         password_salt = excluded.password_salt, password_hash = excluded.password_hash,
         password_sealed = excluded.password_sealed, locations = excluded.locations,
         role = excluded.role, last_update = now()`,
      [p.id, p.name, p.email, p.salt, p.hash, p.pw ?? null, p.locations, p.role],
    );
  },
  async remove(id) {
    await ensure();
    await db().query('DELETE FROM public.users_wbr WHERE id = $1', [id]);
  },
  async markLogin(id) {
    await ensure();
    await db().query('UPDATE public.users_wbr SET last_login = now() WHERE id = $1', [id]);
  },
};

/** Postgres unique-violation (e.g. a duplicate email), so callers can turn it into a friendly message. */
export const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';
