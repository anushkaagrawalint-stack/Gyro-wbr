import { allowedLocations, tabsFor } from '../auth/access';
import { tierOf } from '../auth/roles';
import type { Storage } from '../storage';
import { PLATFORMS, UNMAPPED, mappingIndex, loadDeliveryStatus, loadFormats, loadLocations, loadMapping } from './config';
import { loadBudget } from './budget';
import { addBudget, buildLocData, channelsFor, fillUnmapped, type Channel, type LocData } from './revenue';
import { addDays, getWeek, latestWeekStart, listWeeks, sectionFor } from './weeks';
import type { DeliveryStatus, FormatConfig, LoyaltyData, Mapping, PublicPerson, ReviewsData, Role, UeAdRow, ViewTier, WeekData } from '../types';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The object the dashboard script reads as window.__BOOT__. Built per person and per week, on the server. */
export interface Boot {
  /** `role` is the legacy view tier the ported dashboard modules read; `capRole` is the real access role for the admin UI. */
  user: { email: string; role: ViewTier; name: string; capRole: Role };
  tabs: string[];
  locations: string[];
  channels: Channel[];
  /** The dining-option to channel mapping, for the read-only view of the owner (admin and client logins only). */
  mapping?: Mapping;
  locData: LocData;
  integrations: Record<string, string[]>;
  sections: {
    reviews?: ReviewsData;
    tpd?: unknown;
    loyalty?: LoyaltyData;
    marketing?: unknown;
    ueAds?: UeAdRow[];
    /** the week before's own 3rd Party Delivery, Uber Eats ads and loyalty campaigns (for the "vs LW" cards) */
    prev?: { tpd?: unknown; ueAds?: UeAdRow[]; loyalty?: LoyaltyData };
    audit?: Record<string, number>;
    retention?: Record<string, { repeat: number; active: number }>;
    catering?: unknown;
    /** Scorecard inputs per location (retention, loyalty signup, transaction penetration), in percent. */
    scoreInputs?: Record<string, { retention?: number; signup?: number; penetration?: number }>;
    /** Discounts per location (and "All Locations"), already put on the admin's mapping: [channel, line, discount name, amount, count]. */
    discounts?: Record<string, [string, string, string, number, number][]>;
  };
  week: { weekOf: string; weekStart: string };
  /**
   * Location logins only: the company totals (all locations added together) for the Location tab's "All Locations" view.
   * Totals only: no other location's own figures are sent.
   */
  company?: Company;
  /** Location logins only: every store's figures, used only to rank the stores on the Scorecard tab. */
  league?: { locations: string[]; integrations: Record<string, string[]>; locData: LocData; sections: Boot['sections'] };
  /** Every store's figures for the week before, used only to rank the stores last week (the Scorecard's rank arrows). */
  prevLeague?: { week: { weekOf: string; weekStart: string }; locations: string[]; integrations: Record<string, string[]>; locData: LocData; sections: Boot['sections'] };
  /** section -> week it actually came from, when this week's upload did not include it. */
  asOf: Record<string, string>;
  formats: FormatConfig[];
  /** Admin's DoorDash / Uber Eats badges per restaurant (only the restaurants this person can see). */
  deliveryStatus: DeliveryStatus;
}

/** Key of the company-wide entry in locData for location logins. */
export const COMPANY_KEY = '__company';

export interface Company {
  reviews?: { so7_90: unknown[][]; so30: unknown[][] };
  tpd?: { ue: Record<string, number>; dd: Record<string, number> };
  /** Uber Eats ad sales and spend over every campaign (the ROAS of all locations). */
  ueAds?: { sales: number; spend: number };
  /** The All Stores row of the Uber Eats tables of the "UBER EATS-DOOR DASH" tab, so a location login compares with the same company figures as the shared tabs. */
  tpdSheet?: { uePerf?: { head: string[]; row: string[] }; ueOps?: { head: string[]; row: string[] } };
  loyalty?: Record<string, number | null>;
  catering?: { total: Record<string, number> | null; weekTotals: Record<string, number>[] };
}

export interface BootResult {
  boot: Boot;
  weeks: { weekStart: string; label: string }[];
  /** Dining options in this week that the mapping does not know yet. */
  unmapped: string[];
}

export function weekOfLabel(weekStart: string): string {
  const d = new Date(weekStart + 'T00:00:00Z');
  return `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const sumKeys = (rows: Obj[]): Obj => {
  const t: Obj = {};
  for (const r of rows) for (const [k, v] of Object.entries(r)) if (typeof v === 'number') t[k] = (t[k] ?? 0) + v;
  return t;
};
const pick = <T,>(o: Record<string, T> | undefined, keys: string[]): Record<string, T> => {
  const out: Record<string, T> = {};
  for (const k of keys) if (o && k in o) out[k] = o[k];
  return out;
};

/** Company totals from the full (unfiltered) sections, for location logins. Only sums are returned. */
export function companyTotals(visible: string[], s: Boot['sections']): Company {
  const vis = new Set(visible);
  const c: Company = {};
  if (s.reviews) {
    const sumRows = (rows: (string | number)[][]) => {
      const m = new Map<string, (string | number)[]>();
      for (const r of rows) {
        if (!vis.has(r[1] as string)) continue;
        const key = r[0] + '|' + r[2];
        const t = m.get(key) ?? [r[0], 'All Locations', r[2], 0, 0, 0, 0, 0];
        for (let i = 3; i < 8; i++) t[i] = (t[i] as number) + ((r[i] as number) || 0);
        m.set(key, t);
      }
      return [...m.values()];
    };
    c.reviews = { so7_90: sumRows(s.reviews.so7_90 as never), so30: sumRows(s.reviews.so30 as never) };
  }
  if (s.tpd) {
    const t = s.tpd as Obj;
    const total = (o: Obj | undefined): Record<string, number> => {
      const sum: Record<string, number> = {};
      const add = (k: string, v: number) => { sum[k] = (sum[k] ?? 0) + v; };
      for (const [loc, d] of Object.entries(o ?? {}) as [string, Obj][]) {
        if (!vis.has(loc)) continue;
        for (const [k, v] of Object.entries(d)) if (typeof v === 'number') add(k, v);
        add('waitW', (d.waitMin || 0) * (d.delivered || 0)); add('avoidW', (d.avoidWaitMin || 0) * (d.delivered || 0));
        add('upSum', d.uptime ?? 0); add('upN', d.uptime == null ? 0 : 1);
      }
      return sum;
    };
    c.tpd = { ue: total(t.ue), dd: total(t.dd) };
    const sh = t.sheet as Obj | undefined;
    if (sh) {
      const allRow = (tb: Obj | undefined) => { const row = (tb?.rows as string[][] | undefined)?.find((r) => r[0] === 'All Stores'); return tb && row ? { head: tb.head as string[], row } : undefined; };
      c.tpdSheet = { uePerf: allRow(sh.uePerf), ueOps: allRow(sh.ueOps) };
    }
  }
  if (s.ueAds) c.ueAds = { sales: s.ueAds.reduce((a, r) => a + (r.sales || 0), 0), spend: s.ueAds.reduce((a, r) => a + (r.spend || 0), 0) };
  if (s.loyalty) {
    const rows = Object.entries(s.loyalty.locations).filter(([l]) => vis.has(l)).map(([, v]) => v as Obj);
    const sum = sumKeys(rows);
    const prior = rows.reduce((t, d) => t + (d.salesVar == null ? 0 : d.sales / (1 + d.salesVar / 100)), 0);
    c.loyalty = { ...sum, salesVar: prior ? ((sum.sales ?? 0) / prior - 1) * 100 : null };
  }
  if (s.catering) {
    const cat = s.catering as Obj;
    c.catering = { total: cat.location?.total ?? null, weekTotals: (cat.locationWeeks ?? []).map((b: Obj) => b.total ?? {}) };
  }
  return c;
}

/** Cuts every section down to what this person may see. Runs on the server, before anything is sent. */
export function filterSections(role: ViewTier, allowed: string[], s: Boot['sections']): Boot['sections'] {
  const out: Boot['sections'] = {};
  const ok = new Set(allowed);
  if (s.reviews) out.reviews = { so7_90: s.reviews.so7_90.filter((r) => ok.has(r[1])), so30: s.reviews.so30.filter((r) => ok.has(r[1])) };
  if (s.tpd) {
    const t = s.tpd as Obj;
    const cutTpd: Obj = { ...t, ue: pick(t.ue, allowed), dd: pick(t.dd, allowed) };
    out.tpd = cutTpd;
    if (t.ez) {
      // ezCater orders carry a Store (a location name): keep this person's own; the review rows follow their orders
      const ez = t.ez as Obj, perf = ez.perf as Obj | undefined, rev = ez.reviews as Obj | undefined, ops = ez.ops as Obj | undefined;
      const storeCol = (tb: Obj) => (tb.head as string[]).findIndex((h) => ['store', 'caterer name', 'store name'].includes(h.toLowerCase()));
      const si = perf ? storeCol(perf) : -1;
      const keep = perf ? (perf.rows as string[][]).filter((r) => ok.has(r[si])) : [];
      const orders = new Set(keep.map((r) => r[0]));
      const oi = ops ? storeCol(ops) : -1;
      cutTpd.ez = {
        ...(perf ? { perf: { ...perf, rows: role === 'location' ? keep : perf.rows } } : {}),
        ...(ops ? { ops: { ...ops, rows: role === 'location' ? (ops.rows as string[][]).filter((r) => ok.has(r[oi])) : ops.rows } } : {}),
        ...(rev ? { reviews: { ...rev, rows: role === 'location' ? (rev.rows as string[][]).filter((r) => orders.has(String(r[0]).replace(/^order\s*#\s*/i, ''))) : rev.rows } } : {}),
      };
    }
    if (t.sheet) {
      // the tab's tables are text: keep this person's locations, and the All Stores row only when they may see every location in the table
      const cut = (tb: Obj | undefined): Obj | undefined => {
        if (!tb) return tb;
        const locs = (tb.rows as string[][]).filter((r) => r[0] !== 'All Stores');
        const full = locs.every((r) => ok.has(r[0]));
        return { ...tb, rows: (tb.rows as string[][]).filter((r) => (r[0] === 'All Stores' ? full : ok.has(r[0]))) };
      };
      cutTpd.sheet = { uePerf: cut(t.sheet.uePerf), ueOps: cut(t.sheet.ueOps), ddRating: cut(t.sheet.ddRating) };
    }
  }
  if (s.discounts) out.discounts = pick(s.discounts, role === 'location' ? allowed : [...allowed, 'All Locations']);
  if (s.scoreInputs) out.scoreInputs = pick(s.scoreInputs, allowed);
  if (s.audit) out.audit = pick(s.audit, allowed);
  if (s.retention) out.retention = pick(s.retention, allowed);
  if (s.ueAds) out.ueAds = role === 'location' ? s.ueAds.filter((a) => a.location.split(', ').some((l) => ok.has(l))) : s.ueAds;
  if (s.loyalty) out.loyalty = { locations: pick(s.loyalty.locations, allowed), campaigns: role === 'location' ? [] : s.loyalty.campaigns, ...(s.loyalty.locCampaigns ? { locCampaigns: pick(s.loyalty.locCampaigns, allowed) } : {}) };
  if (role !== 'location') {
    if (s.marketing) out.marketing = s.marketing;
    if (s.catering) out.catering = s.catering;
  } else if (s.catering) {
    // Location people never get the Catering tab, but the Location tab shows outreach for their own sites
    const c = s.catering as Obj;
    const cut = (b: Obj): Obj => {
      const locations = pick<Obj>(b.locations, allowed);
      return { ...b, locations, total: sumKeys(Object.values(locations)) };
    };
    out.catering = { location: c.location ? cut(c.location) : undefined, locationWeeks: (c.locationWeeks ?? []).map(cut) };
  }
  return out;
}

/** Everything a person is allowed to see for one week (default: the latest). */
export async function buildBoot(s: Storage, person: PublicPerson, weekStart?: string | null): Promise<BootResult | null> {
  const weeks = await listWeeks(s);
  const ws = weekStart && weeks.some((w) => w.weekStart === weekStart) ? weekStart : await latestWeekStart(s);
  const [locCfg, mapping, formats, statusAll, budget] = await Promise.all([loadLocations(s), loadMapping(s), loadFormats(s), loadDeliveryStatus(s), loadBudget().catch(() => ({ fiscal: {}, monthly: {} }))]);   // a budget that cannot be read must never take the dashboard down
  const visible = locCfg.filter((l) => !l.hidden).map((l) => l.name);
  const allowed = allowedLocations(person, visible);
  const only = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([l]) => allowed.includes(l)));
  const deliveryStatus: DeliveryStatus = { ue: only(statusAll.ue), dd: only(statusAll.dd) };
  const base = { weeks: weeks.map((w) => ({ weekStart: w.weekStart, label: weekOfLabel(w.weekStart) })) };
  const tier = tierOf(person.role); // the dashboard ports read this; capRole keeps the real role for the admin UI
  const user = { email: person.email, role: tier, capRole: person.role, name: person.name };
  const integrations: Record<string, string[]> = {};
  for (const p of PLATFORMS) integrations[p] = allowed.filter((l) => locCfg.find((c) => c.name === l)?.platforms.includes(p));

  if (!ws) {
    // nothing uploaded yet: an empty dashboard, so the admin can still reach the Admin tab
    const boot: Boot = { user, tabs: tabsFor(person.role), locations: allowed, channels: channelsFor(mapping, false), locData: {}, integrations, sections: {}, week: { weekOf: '-', weekStart: '' }, asOf: {}, formats, deliveryStatus, ...(tier === 'location' ? {} : { mapping }) };
    return { boot, ...base, unmapped: [] };
  }
  const week = (await getWeek(s, ws)) as WeekData;
  const { locData, hasUnmapped, unmappedOptions } = buildLocData(week, { allowed, mapping });

  if (ws) addBudget(locData, budget, ws, mapping, allowed);   // the owner's budget (Budget tab) is the Budget series

  // "vs last week": the same series from the week before, when it has been uploaded
  const prev = await getWeek(s, addDays(ws, -7));
  if (prev) {
    const pl = buildLocData(prev, { allowed, mapping });
    for (const [p, kinds] of Object.entries(pl.locData)) if (kinds.actual && locData[p] && !locData[p].lw) locData[p].lw = kinds.actual;   // only when the week has no Weekly-LW tab
    if (pl.hasUnmapped) { /* previous week's unmapped sales sit under the Unmapped line too */ }
  }
  if (hasUnmapped || Object.values(locData).some((k) => Object.values(k).some((b) => Object.values(b).some((e) => 'Unmapped' in e.lines)))) fillUnmapped(locData);

  const sections: Boot['sections'] = {};
  const asOf: Record<string, string> = {};
  // 3rd Party Delivery and Catering are not read from the workbook yet: they come from the copy that was embedded in the reference dashboard
  const embedded = await s.get<{ weekStart: string; tpd?: unknown; catering?: unknown }>('config/embedded.json');
  for (const k of ['reviews', 'tpd', 'loyalty', 'marketing', 'ueAds', 'audit', 'retention', 'discounts', 'scoreInputs', 'catering'] as const) {
    let f: { data: unknown; from: string } | null = await sectionFor(s, week, k);
    if (!f && (k === 'tpd' || k === 'catering') && embedded?.[k] != null) f = { data: embedded[k], from: embedded.weekStart };
    if (!f) continue;
    (sections as Obj)[k] = f.data;
    if (f.from !== ws) asOf[k] = f.from;
  }
  if (week.discounts || sections.discounts) {
    // each discount row's dining option goes to the channel and line the admin mapped it to (unmapped ones to "Unmapped")
    const idx = mappingIndex(mapping);
    const raw = (sections as Obj).discounts as Record<string, [string, string, number, number][]>;
    sections.discounts = Object.fromEntries(Object.entries(raw ?? {}).map(([loc, rows]) => [loc, rows.map(([opt, name, amt, cnt]) => {
      const m = idx.get(opt);
      return [m?.category ?? UNMAPPED, m?.line ?? UNMAPPED, name, amt, cnt] as [string, string, string, number, number];
    })]));
  }
  const filtered = filterSections(tier, allowed, sections);
  // last week's own loyalty campaigns, for the Loyalty Marketing cards' vs-LW line (the campaign sheet carries no prior-week column of its own)
  const prevLoyalty = prev ? await sectionFor(s, prev, 'loyalty') : null;
  if (prev && (prev.tpd != null || prev.ueAds != null || prevLoyalty)) {
    const pf = filterSections(tier, allowed, { ...(prev.tpd != null ? { tpd: prev.tpd } : {}), ...(prev.ueAds != null ? { ueAds: prev.ueAds } : {}), ...(prevLoyalty ? { loyalty: prevLoyalty.data as LoyaltyData } : {}) });
    filtered.prev = { tpd: pf.tpd, ueAds: pf.ueAds, ...(pf.loyalty ? { loyalty: pf.loyalty } : {}) };
  }
  let tabs = tabsFor(person.role);
  // a location login only gets the Catering tab when catering outreach is tracked at one of their stores
  if (tier === 'location' && !Object.keys((filtered.catering as Obj | undefined)?.location?.locations ?? {}).length) tabs = tabs.filter((t) => t !== 'Catering');
  const shown = (k: string) => (k === 'marketing' ? tier !== 'location' : k === 'catering' ? tabs.includes('Catering') : true);
  for (const k of Object.keys(asOf)) if (!shown(k)) delete asOf[k];

  // A manager with more than one assigned store is shown their stores as a little company of their own:
  // their "All Locations" totals only their stores, and they receive the mapping so the Revenue Channels and
  // Discounts tabs work. They still get the full league (unchanged), so the GR Benchmark column keeps comparing
  // against the week's #1 store across every location.
  const multiLoc = tier === 'location' && allowed.length > 1;
  let company: Company | undefined, league: Boot['league'], prevLeague: Boot['prevLeague'];
  if (tier !== 'location' && prev) {
    // last week's figures of the week before: the Scorecard's rank arrows, and the "All KPIs" vs-last-week badges
    // (Overview via locData, plus reviews, tpd, loyalty, marketing and catering). The loyalty campaigns are stripped below; Discounts stay out.
    const psec: Obj = {};
    for (const k of ['reviews', 'tpd', 'loyalty', 'marketing', 'catering', 'audit', 'retention', 'scoreInputs', 'ueAds'] as const) { const f = await sectionFor(s, prev, k); if (f) (psec as Obj)[k] = f.data; }
    const pf = filterSections('client', visible, psec as Boot['sections']);
    prevLeague = { week: { weekOf: weekOfLabel(prev.weekStart), weekStart: prev.weekStart }, locations: [...allowed], integrations: Object.fromEntries(Object.entries(integrations).map(([p, ls]) => [p, [...ls]])), locData: buildLocData(prev, { allowed: visible, mapping }).locData, sections: pf.loyalty ? { ...pf, loyalty: { ...pf.loyalty, campaigns: [], locCampaigns: undefined } } : pf };
  }
  if (tier === 'location') {
    // the Scorecard ranks every store, so it needs every store's figures (the same data an owner login gets)
    const all = await buildBoot(s, { ...person, role: 'corporate_admin', locations: [] }, ws);
    if (all) {
      const { marketing: _m, discounts: _d, loyalty, ...sec } = all.boot.sections;   // the ranking never needs Marketing or the loyalty campaigns
      league = { locations: all.boot.locations, integrations: all.boot.integrations, locData: all.boot.locData, sections: { ...sec, ...(loyalty ? { loyalty: { ...loyalty, campaigns: [], locCampaigns: undefined } } : {}) } };
      prevLeague = all.boot.prevLeague;
    }
    // a multi-store manager's "All Locations" totals only their own stores (never the whole company); a single-store
    // manager keeps the company as their benchmark, exactly as before.
    const coScope = multiLoc ? allowed : visible;
    company = companyTotals(coScope, sections);
    // the Location tab's company comparison: the overall Toast sheet, kept apart from "All Locations" (the person's own total) used by the other tabs
    const whole = buildLocData(week, { allowed: coScope, mapping }).locData;
    for (const [p, kinds] of Object.entries(whole)) for (const [kind, byLoc] of Object.entries(kinds)) {
      if (byLoc['All Locations']) ((locData[p] ??= {})[kind] ??= {})[COMPANY_KEY] = byLoc['All Locations'];
    }
    if (hasUnmapped) fillUnmapped(locData);
  }
  const boot: Boot = {
    user, tabs, locations: allowed, channels: channelsFor(mapping, hasUnmapped), locData, integrations,
    sections: filtered, company, ...(league ? { league } : {}), ...(prevLeague ? { prevLeague } : {}), week: { weekOf: weekOfLabel(ws), weekStart: ws }, asOf, formats, deliveryStatus, ...(tier === 'location' && !multiLoc ? {} : { mapping }),
  };
  return { boot, ...base, unmapped: unmappedOptions };
}
