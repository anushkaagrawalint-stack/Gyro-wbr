import type { Storage } from '../storage';
import { ALL, PERIODS, type ApolloRow, type Kind, type LoyaltyData, type MarketingData, type PeriodKey, type ReviewRow, type ReviewsData, type ToastRow, type UeAdRow, type WeekData, type WeekIndexEntry } from '../types';

export class WeekError extends Error {}
export class WeekConflict extends WeekError {}
export class UnmappedError extends WeekError { constructor(message: string, public unmapped: { name: string; netSales: number }[]) { super(message); } }

const INDEX = 'weeks/index.json';
const key = (weekStart: string) => `weeks/${weekStart}.json`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const sectionsOf = (w: WeekData): string[] =>
  (['toast', 'reviews', 'loyalty', 'marketing', 'ueAds', 'audit', 'retention', 'discounts', 'scoreInputs', 'tpd', 'catering'] as const).filter((k) => (w as unknown as Record<string, unknown>)[k] != null);

export async function listWeeks(s: Storage): Promise<WeekIndexEntry[]> {
  const idx = (await s.get<WeekIndexEntry[]>(INDEX)) ?? [];
  return [...idx].sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)); // newest first
}

export async function getWeek(s: Storage, weekStart: string): Promise<WeekData | null> {
  if (!isIsoDate(weekStart)) return null;
  return s.get<WeekData>(key(weekStart));
}

export async function latestWeekStart(s: Storage): Promise<string | null> {
  return (await listWeeks(s))[0]?.weekStart ?? null;
}

/** Strict shape check for a week that arrives from the browser. Throws WeekError with a readable message. */
export function validateWeek(input: unknown): WeekData {
  const w = input as Partial<WeekData> | null;
  if (!w || typeof w !== 'object') throw new WeekError('No week data received.');
  if (!isIsoDate(w.weekStart)) throw new WeekError('The week start must be a date like 2026-10-12.');
  if (!w.toast || typeof w.toast !== 'object') throw new WeekError('The week has no Toast sales data.');
  const toast: WeekData['toast'] = {};
  let sheets = 0;
  for (const [p, kinds] of Object.entries(w.toast)) {
    if (!(PERIODS as readonly string[]).includes(p)) throw new WeekError(`Unknown period "${p}".`);
    for (const [k, byLoc] of Object.entries(kinds ?? {})) {
      if (k !== 'actual' && k !== 'ly' && k !== 'lw') throw new WeekError(`Unknown series "${k}".`);
      for (const [loc, rows] of Object.entries(byLoc ?? {})) {
        if (!Array.isArray(rows)) throw new WeekError(`Toast rows for ${loc} are not a list.`);
        const clean: ToastRow[] = rows.map((r) => {
          if (!Array.isArray(r) || typeof r[0] !== 'string' || !(r[1] === null || typeof r[1] === 'string') || typeof r[2] !== 'number' || !Number.isFinite(r[2])) throw new WeekError(`Bad Toast row in ${p}/${k}/${loc}.`);
          const extra = r.slice(3, 7);
          return (extra.length && extra.every((x: unknown) => typeof x === 'number' && Number.isFinite(x)) ? [r[0], r[1], r[2], ...extra] : typeof r[3] === 'number' && Number.isFinite(r[3]) ? [r[0], r[1], r[2], r[3]] : [r[0], r[1], r[2]]) as ToastRow;
        });
        (((toast[p as PeriodKey] ??= {})[k as Kind] ??= {}))[loc] = clean;
        sheets++;
      }
    }
  }
  if (!sheets) throw new WeekError('The week has no Toast sales data.');
  if (!toast.weekly?.actual?.[ALL] && !Object.keys(toast.weekly?.actual ?? {}).length) throw new WeekError('The week needs at least the weekly Actual sales.');
  const out: WeekData = { weekStart: w.weekStart, uploadedAt: new Date().toISOString(), toast };
  if (typeof w.workbook === 'string') out.workbook = w.workbook.slice(0, 200);
  // catering is never accepted here (it has its own upload); tpd is read from the weekly workbook
  if (w.reviews != null) out.reviews = checkReviews(w.reviews);
  if (w.loyalty != null) out.loyalty = checkLoyalty(w.loyalty);
  if (w.marketing != null) out.marketing = checkMarketing(w.marketing);
  if (w.ueAds != null) out.ueAds = checkUeAds(w.ueAds);
  if (w.audit != null) {
    if (!isObj(w.audit) || !Object.values(w.audit).every(isNum)) throw new WeekError('The audit scores are malformed.');
    out.audit = Object.fromEntries(Object.entries(w.audit).map(([k, v]) => [k.slice(0, 200), v as number]));
  }
  if (w.retention != null) {
    if (!isObj(w.retention) || !Object.values(w.retention).every((r) => isObj(r) && isNum(r.repeat) && isNum(r.active))) throw new WeekError('The guest retention numbers are malformed.');
    out.retention = Object.fromEntries(Object.entries(w.retention).map(([k, r]) => [k.slice(0, 200), { repeat: (r as { repeat: number }).repeat, active: (r as { active: number }).active }]));
  }
  if (w.scoreInputs != null) {
    const okV = (v: unknown) => v === undefined || isNum(v);
    if (!isObj(w.scoreInputs) || !Object.values(w.scoreInputs).every((r) => isObj(r) && okV(r.retention) && okV(r.signup) && okV(r.penetration))) throw new WeekError('The scorecard inputs are malformed.');
    out.scoreInputs = Object.fromEntries(Object.entries(w.scoreInputs).map(([k, r]) => { const o = r as Record<string, number | undefined>; return [k.slice(0, 200), { ...(o.retention != null ? { retention: o.retention } : {}), ...(o.signup != null ? { signup: o.signup } : {}), ...(o.penetration != null ? { penetration: o.penetration } : {}) }]; }));
  }
  if (w.discounts != null) {
    const ok = (r: unknown) => Array.isArray(r) && r.length === 4 && typeof r[0] === 'string' && typeof r[1] === 'string' && isNum(r[2]) && isNum(r[3]);
    if (!isObj(w.discounts) || !Object.values(w.discounts).every((l) => Array.isArray(l) && l.every(ok))) throw new WeekError('The discounts are malformed.');
    out.discounts = Object.fromEntries(Object.entries(w.discounts).map(([k, l]) => [k.slice(0, 200), (l as [string, string, number, number][]).map((r) => [r[0].slice(0, 200), r[1].slice(0, 200), r[2], r[3]] as [string, string, number, number])]));
  }
  if (w.tpd != null) out.tpd = checkTpd(w.tpd);
  return out;
}

export async function saveWeek(s: Storage, week: WeekData): Promise<WeekIndexEntry> {
  await s.put(key(week.weekStart), week);
  const entry: WeekIndexEntry = { weekStart: week.weekStart, uploadedAt: week.uploadedAt, sections: sectionsOf(week) };
  const idx = ((await s.get<WeekIndexEntry[]>(INDEX)) ?? []).filter((e) => e.weekStart !== week.weekStart);
  await s.put(INDEX, [...idx, entry].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1)));
  return entry;
}

export async function deleteWeek(s: Storage, weekStart: string): Promise<void> {
  if (!isIsoDate(weekStart)) throw new WeekError('Bad week.');
  await s.delete(key(weekStart));
  const idx = ((await s.get<WeekIndexEntry[]>(INDEX)) ?? []).filter((e) => e.weekStart !== weekStart);
  await s.put(INDEX, idx);
}

export function addDays(iso: string, n: number): string {
  return new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
}

/** Section data for `weekStart`: its own copy, or the latest earlier week that has one. */
export async function sectionFor<K extends 'reviews' | 'loyalty' | 'marketing' | 'ueAds' | 'audit' | 'retention' | 'discounts' | 'scoreInputs' | 'tpd' | 'catering'>(
  s: Storage, week: WeekData, k: K,
): Promise<{ data: NonNullable<WeekData[K]>; from: string } | null> {
  if (week[k] != null) return { data: week[k] as NonNullable<WeekData[K]>, from: week.weekStart };
  for (const e of await listWeeks(s)) {
    if (e.weekStart >= week.weekStart || !e.sections.includes(k)) continue;
    const w = await getWeek(s, e.weekStart);
    if (w?.[k] != null) return { data: w[k] as NonNullable<WeekData[K]>, from: e.weekStart };
  }
  return null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function checkUeAds(v: unknown): UeAdRow[] {
  if (!Array.isArray(v)) throw new WeekError('The Uber Eats ads are not a list.');
  const n = (x: unknown) => (isNum(x) ? x : null);
  return v.map((r) => {
    if (!isObj(r) || typeof r.campaign !== 'string' || typeof r.location !== 'string') throw new WeekError('Bad Uber Eats ads row.');
    return { campaign: r.campaign.slice(0, 200), location: r.location.slice(0, 200), sales: n(r.sales) ?? 0, spend: n(r.spend) ?? 0, roas: n(r.roas), impressions: n(r.impressions) ?? 0, clicks: n(r.clicks) ?? 0,
      ctr: n(r.ctr), orders: n(r.orders) ?? 0, conv: n(r.conv), cpo: n(r.cpo), newCustomers: n(r.newCustomers) };
  });
}

function checkReviews(r: unknown): ReviewsData {
  const rows = (v: unknown, label: string): ReviewRow[] => {
    if (!Array.isArray(v)) throw new WeekError(`Reviews (${label}) are not a list.`);
    return v.map((x) => {
      if (!Array.isArray(x) || x.length !== 8 || typeof x[0] !== 'string' || typeof x[1] !== 'string' || !isIsoDate(x[2]) || !x.slice(3).every(isNum)) throw new WeekError(`Bad review row in ${label}.`);
      return x as ReviewRow;
    });
  };
  const o = r as Record<string, unknown>;
  return { so7_90: rows(o.so7_90 ?? [], 'SO 7 & 90'), so30: rows(o.so30 ?? [], 'SO 30') };
}

const LOYALTY_NUM = ['activeUsers', 'activeMembers', 'totalUsers', 'totalMembers', 'loyaltyPct', 'newMembers', 'newApp', 'newWeb'] as const;
function checkLoyalty(l: unknown): LoyaltyData {
  if (!isObj(l) || !isObj(l.locations) || !Array.isArray(l.campaigns)) throw new WeekError('Loyalty data is malformed.');
  const locations: LoyaltyData['locations'] = {};
  for (const [name, d] of Object.entries(l.locations)) {
    if (!isObj(d) || !LOYALTY_NUM.every((k) => isNum(d[k])) || !(d.sales === null || isNum(d.sales)) || !(d.salesVar === null || isNum(d.salesVar))) throw new WeekError(`Loyalty row for ${name} is malformed.`);
    locations[name] = d as unknown as LoyaltyData['locations'][string];
  }
  const campaigns = l.campaigns.map((c) => {
    if (!isObj(c) || typeof c.name !== 'string' || !['generated', 'redeemed', 'discount', 'sales'].every((k) => isNum(c[k]))) throw new WeekError('A loyalty campaign row is malformed.');
    return { name: c.name, generated: c.generated as number, redeemed: c.redeemed as number, discount: c.discount as number, sales: c.sales as number };
  });
  const camp = (c: unknown) => {
    if (!isObj(c) || typeof c.name !== 'string' || !['generated', 'redeemed', 'discount', 'sales'].every((k) => isNum(c[k]))) throw new WeekError('A loyalty campaign row is malformed.');
    return { name: c.name, generated: c.generated as number, redeemed: c.redeemed as number, discount: c.discount as number, sales: c.sales as number };
  };
  const out: LoyaltyData = { locations, campaigns };
  if (l.locCampaigns != null) {
    if (!isObj(l.locCampaigns)) throw new WeekError('Loyalty campaigns per location are malformed.');
    out.locCampaigns = Object.fromEntries(Object.entries(l.locCampaigns).map(([loc, list]) => {
      if (!Array.isArray(list)) throw new WeekError(`Campaigns for ${loc} are not a list.`);
      return [loc.slice(0, 200), list.map(camp)];
    }));
  }
  return out;
}

const APOLLO_NUM = ['sent', 'delivered', 'bounced', 'spamBlocked', 'unsubscribed', 'opened', 'replied'] as const;
function checkMarketing(m: unknown): MarketingData {
  if (!isObj(m) || !isObj(m.apollo)) throw new WeekError('Marketing data is malformed.');
  const one = (v: unknown) => {
    if (!Array.isArray(v)) throw new WeekError('Apollo rows are not a list.');
    return v.map((r) => {
      if (!isObj(r) || typeof r.name !== 'string' || !APOLLO_NUM.every((k) => isNum(r[k]))) throw new WeekError('An Apollo row is malformed.');
      return r as unknown as ApolloRow;
    });
  };
  return { apollo: { '7': one(m.apollo['7'] ?? []), '30': one(m.apollo['30'] ?? []) } };
}

const COUNTS = ['calls', 'connected', 'over90', 'emails', 'opens', 'mqls', 'mqlFup'] as const;
const counts = (v: unknown, what: string) => {
  if (!isObj(v) || !COUNTS.every((k) => isNum(v[k]))) throw new WeekError(`${what} is malformed.`);
  return Object.fromEntries(COUNTS.map((k) => [k, v[k] as number]));
};
const blockOf = (b: unknown) => {
  if (!isObj(b) || typeof b.week !== 'string' || !isObj(b.locations)) throw new WeekError('A catering location block is malformed.');
  return { week: b.week.slice(0, 60), locations: Object.fromEntries(Object.entries(b.locations).map(([n, c]) => [n.slice(0, 200), counts(c, `Catering row for ${n}`)])), total: counts(b.total, `Catering total for ${b.week}`) };
};

/** Strict shape check for the catering data that arrives from the browser (the separate catering workbook). */
export function checkCatering(c: unknown): NonNullable<WeekData['catering']> {
  if (!isObj(c) || !Array.isArray(c.weeks) || !Array.isArray(c.locationWeeks)) throw new WeekError('Catering data is malformed.');
  const n = (x: unknown) => (isNum(x) ? x : null);
  const weeks = c.weeks.map((w) => {
    if (!isObj(w) || typeof w.week !== 'string' || !COUNTS.every((k) => isNum(w[k]))) throw new WeekError('A catering week row is malformed.');
    return { week: w.week.slice(0, 60), ...Object.fromEntries(COUNTS.map((k) => [k, w[k] as number])), ordersConfirmed: n(w.ordersConfirmed), ordersPaid: n(w.ordersPaid), valueConfirmed: n(w.valueConfirmed), valuePaid: n(w.valuePaid) };
  });
  if (!weeks.length) throw new WeekError('The catering workbook has no weeks in its Outbound tab.');
  const locationWeeks = c.locationWeeks.map(blockOf);
  return { weeks, location: locationWeeks[locationWeeks.length - 1] ?? null, locationWeeks };
}

function checkTpd(t: unknown): NonNullable<WeekData['tpd']> {
  if (!isObj(t) || !isObj(t.ue) || !isObj(t.dd)) throw new WeekError('3rd Party Delivery data is malformed.');
  const side = (v: Record<string, unknown>, what: string) => Object.fromEntries(Object.entries(v).map(([loc, o]) => {
    if (!isObj(o)) throw new WeekError(`${what} row for ${loc} is malformed.`);
    return [loc.slice(0, 200), Object.fromEntries(Object.entries(o).map(([k, x]) => {
      if (typeof x === 'string') return [k.slice(0, 60), x.slice(0, 500)];
      if (!isNum(x)) throw new WeekError(`${what} value "${k}" for ${loc} is not a number.`);
      return [k.slice(0, 60), x];
    }))];
  }));
  const out: Record<string, unknown> = { ue: side(t.ue, 'Uber Eats'), dd: side(t.dd, 'DoorDash') };
  if (t.sheet != null) {
    if (!isObj(t.sheet)) throw new WeekError('The Uber Eats / DoorDash tab tables are malformed.');
    const sheet: Record<string, unknown> = {};
    for (const k of ['uePerf', 'ueOps', 'ddRating']) {
      const tb = (t.sheet as Record<string, unknown>)[k];
      if (tb == null) continue;
      const str = (x: unknown) => { if (typeof x !== 'string') throw new WeekError('The Uber Eats / DoorDash tab tables are malformed.'); return x.slice(0, 500); };
      if (!isObj(tb) || !Array.isArray(tb.head) || !Array.isArray(tb.rows) || tb.rows.length > 50 || tb.head.length > 30) throw new WeekError('The Uber Eats / DoorDash tab tables are malformed.');
      sheet[k] = { head: tb.head.map(str), rows: tb.rows.map((r) => { if (!Array.isArray(r) || r.length > 30) throw new WeekError('The Uber Eats / DoorDash tab tables are malformed.'); return r.map(str); }) };
    }
    out.sheet = sheet;
  }
  if (t.ez != null) {
    if (!isObj(t.ez)) throw new WeekError('The ezCater tables are malformed.');
    const ez: Record<string, unknown> = {};
    for (const k of ['perf', 'reviews', 'ops']) {
      const tb = (t.ez as Record<string, unknown>)[k];
      if (tb == null) continue;
      const str = (x: unknown) => { if (typeof x !== 'string') throw new WeekError('The ezCater tables are malformed.'); return x.slice(0, 500); };
      if (!isObj(tb) || !Array.isArray(tb.head) || !Array.isArray(tb.rows) || tb.rows.length > 2000 || tb.head.length > 30) throw new WeekError('The ezCater tables are malformed.');
      ez[k] = { head: tb.head.map(str), rows: tb.rows.map((r) => { if (!Array.isArray(r) || r.length > 30) throw new WeekError('The ezCater tables are malformed.'); return r.map(str); }) };
    }
    out.ez = ez;
  }
  return out as NonNullable<WeekData['tpd']>;
}
