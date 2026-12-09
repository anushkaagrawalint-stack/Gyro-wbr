import { db } from '../db';
import type { BudgetColMap, BudgetConfig, BudgetMode, LocationConfig, Mapping } from '../types';
import { ConfigError, lineSlug } from './config';

/**
 * The budget is shared with the PMIX dashboard: two records in the shared Postgres (public.app_settings):
 *   key "budget"        what was typed: fiscal | monthly -> year -> P01..P12 | 01..12 -> restaurant -> line id -> dollars
 *   key "budget_lines"  the line list [{ id, name }]: ids never change, names are only labels. Which category a line rolls up into is each dashboard's own grouping (here: the Mapping).
 * What is typed in either dashboard shows in both, and renaming a line loses nothing.
 */
/** category is not stored in the shared list; it is filled in from this dashboard's Mapping (or the list's own label if it has one) */
export interface BudgetLine { id: string; name: string; category: string }
interface StoredLine { id: string; name: string; category?: string }
export interface SettingsStore { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }

let ready: Promise<void> | null = null;
const ensure = () => (ready ??= db().query('CREATE TABLE IF NOT EXISTS public.app_settings (key text PRIMARY KEY, value jsonb NOT NULL)').then(() => undefined, (e) => { ready = null; throw e; }));

export const pgStore: SettingsStore = {
  async get(key) {
    await ensure();
    const r = await db().query<{ value: unknown }>('SELECT value FROM public.app_settings WHERE key=$1', [key]);
    return r.rows[0]?.value;
  },
  async set(key, value) {
    await ensure();
    await db().query('INSERT INTO public.app_settings (key, value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]);
  },
};

/* ---------- the line list ---------- */

/** group label for a line that is in the shared list but that this Mapping has not put in a category yet */
export const NEW_LINES = 'New lines';

const fromMapping = (m: Mapping): BudgetLine[] => m.categories.flatMap((c) => c.lines.map((l) => ({ id: l.id ?? lineSlug(l.name), name: l.name, category: c.name })));

async function stored(store: SettingsStore): Promise<StoredLine[]> {
  const v = await store.get('budget_lines');
  return Array.isArray(v) ? (v as StoredLine[]).filter((l) => l && l.id && l.name) : [];
}

/** The lines the budget is typed against, in the shared list's order. When nobody has saved a list yet it is built from the mapping. */
export async function loadBudgetLines(mapping: Mapping, store: SettingsStore = pgStore): Promise<BudgetLine[]> {
  const list = await stored(store);
  const mine = fromMapping(mapping);
  if (!list.length) return mine;
  const catOf = new Map(mine.map((l) => [l.id, l.category]));
  return list.map((l) => ({ id: l.id, name: l.name, category: catOf.get(l.id) ?? l.category ?? NEW_LINES }));
}

/** Lines of the shared list that this Mapping does not have yet (the admin chooses their category in Mapping). */
export async function newBudgetLines(mapping: Mapping, store: SettingsStore = pgStore): Promise<{ id: string; name: string }[]> {
  const have = new Set(mapping.categories.flatMap((c) => c.lines.map((l) => l.id)));
  return (await stored(store)).filter((l) => !have.has(l.id)).map((l) => ({ id: l.id, name: l.name }));
}

/**
 * Keeps the shared line list in step with the mapping: a line that is new here is added, a renamed line keeps its id and gets the new name.
 * Lines are never removed (their budget stays). Only { id, name } is written. Returns true when the list changed.
 */
export async function syncBudgetLines(mapping: Mapping, store: SettingsStore = pgStore): Promise<boolean> {
  const next = await stored(store);
  let changed = false;
  for (const l of fromMapping(mapping)) {
    const hit = next.find((x) => x.id === l.id);
    if (!hit) { next.push({ id: l.id, name: l.name }); changed = true; }
    else if (hit.name !== l.name) { hit.name = l.name; changed = true; }
  }
  if (changed) await store.set('budget_lines', next);
  return changed;
}

/* ---------- the budget ---------- */

/** WBR's restaurant names that PMIX spells differently. The shared budget uses PMIX's spelling; WBR reads and shows its own. */
const SHARED_LOCATION: Record<string, string> = { Spring: 'Spring Klein' };
const WBR_LOCATION: Record<string, string> = Object.fromEntries(Object.entries(SHARED_LOCATION).map(([w, s]) => [s, w]));
export const toSharedLocation = (name: string): string => SHARED_LOCATION[name] ?? name;
export const fromSharedLocation = (name: string): string => WBR_LOCATION[name] ?? name;

const renameLocations = (cols: BudgetColMap, f: (n: string) => string): BudgetColMap =>
  Object.fromEntries(Object.entries(cols).map(([col, byLoc]) => [col, Object.fromEntries(Object.entries(byLoc).map(([loc, v]) => [f(loc), v]))]));
const renameBudget = (b: BudgetConfig, f: (n: string) => string): BudgetConfig => ({
  fiscal: Object.fromEntries(Object.entries(b.fiscal).map(([y, c]) => [y, renameLocations(c, f)])),
  monthly: Object.fromEntries(Object.entries(b.monthly).map(([y, c]) => [y, renameLocations(c, f)])),
});

async function loadShared(store: SettingsStore): Promise<BudgetConfig> {
  const b = ((await store.get('budget')) ?? {}) as Partial<BudgetConfig>;
  return { fiscal: b.fiscal ?? {}, monthly: b.monthly ?? {} };
}

/** The budget with WBR's restaurant names. */
export async function loadBudget(store: SettingsStore = pgStore): Promise<BudgetConfig> {
  return renameBudget(await loadShared(store), fromSharedLocation);
}

export const FISCAL_COLS = Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'));
export const MONTH_COLS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

/** Keeps only known restaurants and listed line ids, and amounts above zero (rounded to cents). Unknown period columns are rejected. */
export function cleanSlice(mode: BudgetMode, cols: BudgetColMap, locs: LocationConfig[], lines: BudgetLine[]): BudgetColMap {
  const names = new Set(locs.map((l) => l.name));
  const ids = new Set(lines.map((l) => l.id));
  const allowed = new Set(mode === 'fiscal' ? FISCAL_COLS : MONTH_COLS);
  const out: BudgetColMap = {};
  for (const [col, byLoc] of Object.entries(cols ?? {})) {
    if (!allowed.has(col)) throw new ConfigError(`"${col}" is not a ${mode === 'fiscal' ? 'fiscal period (P01 to P12)' : 'month (01 to 12)'}.`);
    const lc: Record<string, Record<string, number>> = {};
    for (const [loc, byLine] of Object.entries(byLoc ?? {})) {
      if (!names.has(loc)) continue;
      const lm: Record<string, number> = {};
      for (const [id, v] of Object.entries(byLine ?? {})) {
        if (!ids.has(id)) continue;
        const n = Math.round(Number(v) * 100) / 100;
        if (Number.isFinite(n) && n > 0) lm[id] = n;
      }
      if (Object.keys(lm).length) lc[loc] = lm;
    }
    if (Object.keys(lc).length) out[col] = lc;
  }
  return out;
}

/** Replaces one (mode, year) slice; the other mode and years are left alone. */
export async function saveBudgetSlice(mode: BudgetMode, year: string, cols: BudgetColMap, locs: LocationConfig[], lines: BudgetLine[], store: SettingsStore = pgStore): Promise<BudgetConfig> {
  if (mode !== 'fiscal' && mode !== 'monthly') throw new ConfigError('Choose Fiscal periods or Calendar months.');
  if (!/^\d{4}$/.test(year)) throw new ConfigError('Choose a year.');
  // cols come with WBR's restaurant names; the shared record keeps PMIX's spelling
  const clean = cleanSlice(mode, renameLocations(cols ?? {}, toSharedLocation), locs.map((l) => ({ ...l, name: toSharedLocation(l.name) })), lines);
  const cur = await loadShared(store);
  const next: BudgetConfig = { ...cur, [mode]: { ...cur[mode], [year]: clean } };
  await store.set('budget', next);
  return renameBudget(next, fromSharedLocation);
}
