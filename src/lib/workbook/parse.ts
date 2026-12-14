/**
 * Reads the weekly input workbook into plain JSON. Pure: runs in the browser (admin upload) and in Node (tests).
 * Nothing here knows about mapping: Toast rows are kept raw (dining option, sales category, net sales).
 */
import * as XLSX from 'xlsx';
import { parseTpd, type TpdData } from './tpd';
import { PERIODS, type ApolloRow, type Kind, type LocationConfig, type LoyaltyData, type LoyaltyLocation, type MarketingData, type PeriodKey, type ReviewRow, type ReviewsData, type ToastRow, type UeAdRow } from '../types';

export const ALL_LOCATIONS = 'All Locations';

export interface ParsedWorkbook {
  /** Monday of the week being reported, guessed from the review sheets (the admin confirms it). */
  weekStart: string | null;
  toast: Partial<Record<PeriodKey, Partial<Record<Kind, Record<string, ToastRow[]>>>>>;
  reviews?: ReviewsData;
  loyalty?: LoyaltyData;
  marketing?: MarketingData;
  ueAds?: UeAdRow[];
  /** Opus audit score (0-100) per location, from the "Audit" tab (the latest audit of each location). */
  audit?: Record<string, number>;
  /** 30-day guest retention per location: repeat buyers and active members (the "30 days guest retention" tab). */
  retention?: Record<string, { repeat: number; active: number }>;
  /** Scorecard inputs per location (the "Scorecard" tab), in percent. */
  scoreInputs?: Record<string, { retention?: number; signup?: number; penetration?: number }>;
  /** Discounts per location from the "discount-<location>" tabs ("All Locations" = "discount-overall"): [dining option, discount name, amount, count]. */
  discounts?: Record<string, [string, string, number, number][]>;
  /** Uber Eats and DoorDash weekly aggregates per location (3rd Party Delivery tab). */
  tpd?: TpdData;
  /** Names in the workbook that match no configured location or alias, with where they were seen. */
  unknownLocations: { name: string; where: string }[];
  /** Human-readable notes: missing tabs, skipped rows. */
  warnings: string[];
  /** Counts for the upload preview. */
  summary: { toastSheets: number; toastRows: number; reviewRows: number; loyaltyLocations: number; campaigns: number; apolloRows: number };
}

const PERIOD_BY_WORD: Record<string, PeriodKey> = { weekly: 'weekly', ptd: 'ptd', mtd: 'mtd', qtd: 'quarterly', quarterly: 'quarterly', ytd: 'ytd' };

type Cell = string | number | null;
const rowsOf = (ws: XLSX.WorkSheet): Cell[][] => XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, defval: null, blankrows: false });
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v.replace(/[$,]/g, '')) ? +v.replace(/[$,]/g, '') : 0);
const txt = (v: unknown): string => (v == null ? '' : String(v).trim());
/** House style: no em dashes anywhere in the UI. */
const noEm = (s: string) => s.replace(/—/g, '-');

export function resolveLocationName(raw: string, locs: LocationConfig[]): string | null {
  const t = raw.trim().toLowerCase();
  for (const l of locs) if (l.name.toLowerCase() === t || l.aliases.some((a) => a.toLowerCase() === t)) return l.name;
  return null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** "Oct 12 - Oct 18, 2026" -> "2026-10-12". A range that crosses New Year ("Dec 28 - Jan 03, 2027") starts in the year before. */
export function weekStartFromRange(range: string): string | null {
  const m = /^\s*([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s*-\s*([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s*(\d{4})\s*$/.exec(range);
  if (!m) return null;
  const sm = MONTHS[m[1].toLowerCase()], em = MONTHS[m[3].toLowerCase()];
  if (!sm || !em) return null;
  const year = +m[5] - (sm > em ? 1 : 0);
  return `${year}-${String(sm).padStart(2, '0')}-${String(+m[2]).padStart(2, '0')}`;
}

export function parseWorkbook(wb: XLSX.WorkBook, locations: LocationConfig[]): ParsedWorkbook {
  const warnings: string[] = [];
  const unknown = new Map<string, string>();
  const noteUnknown = (name: string, where: string) => { if (name && !unknown.has(name)) unknown.set(name, where); };
  const out: ParsedWorkbook = {
    weekStart: null, toast: {}, unknownLocations: [], warnings,
    summary: { toastSheets: 0, toastRows: 0, reviewRows: 0, loyaltyLocations: 0, campaigns: 0, apolloRows: 0 },
  };

  /* ---------- Toast sales tabs, new layout: one tab per period (weekly, ptd, mtd, qtd, ytd), every location in it ---------- */
  // columns: DINING_OPTION_NAME, LOCATION_NAME, NET_SALES, DISCOUNT_AMOUNT and the sameWeekLastYear_ twins (the LY series)
  const key = (s: unknown) => txt(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const resolveToastLoc = (raw: string): string | null =>
    resolveLocationName(raw, locations) ?? raw.split(/\s+-\s+/).map((p) => resolveLocationName(p, locations)).find((x) => x) ?? null;
  const newPeriods = new Set<string>();
  for (const name of wb.SheetNames) {
    const nm = name.trim().toLowerCase(), isLw = /^weekly[ _-]?lw$/.test(nm);   // "Weekly-LW": last week's figures, in the previousWeek_ columns
    const pw = isLw ? 'weekly' as const : PERIOD_BY_WORD[nm];
    if (!pw) continue;
    const all = rowsOf(wb.Sheets[name]);
    const head = (all[0] ?? []).map(key);
    const col = (n: string) => head.indexOf(key(n));
    const lyCol = (n: string) => head.findIndex((h) => h.startsWith('same') && h.endsWith(key('LastYear_' + n)));   // sameWeekLastYear_ (weekly) or samePeriodLastYear_ (mtd, qtd, ytd)
    const lwCol = (n: string) => head.findIndex((h) => h.startsWith('previousweek') && h.endsWith(key(n)));
    const cOpt = col('DINING_OPTION_NAME'), cLoc = col('LOCATION_NAME');
    if (cOpt < 0 || cLoc < 0) continue;
    const cols: Record<Kind, { net: number; disc: number; gross: number; ref: number; ord: number }> = {
      actual: { net: col('NET_SALES'), disc: col('DISCOUNT_AMOUNT'), gross: col('GROSS_SALES'), ref: col('REFUND_AMOUNT'), ord: col('ORDER_COUNT') },
      ly: { net: lyCol('NET_SALES'), disc: lyCol('DISCOUNT_AMOUNT'), gross: lyCol('GROSS_SALES'), ref: lyCol('REFUND_AMOUNT'), ord: lyCol('ORDER_COUNT') },
      lw: { net: lwCol('NET_SALES'), disc: lwCol('DISCOUNT_AMOUNT'), gross: lwCol('GROSS_SALES'), ref: lwCol('REFUND_AMOUNT'), ord: lwCol('ORDER_COUNT') },
    };
    const kinds: Kind[] = isLw ? ['lw'] : ['actual', 'ly'];
    if (kinds.every((k) => cols[k].net < 0)) { warnings.push(`Tab "${name.trim()}" has no ${isLw ? 'previousWeek_NET_SALES' : 'NET_SALES'} column.`); continue; }
    for (const kind of kinds) {
      const c = cols[kind];
      if (c.net < 0) continue;
      const by = new Map<string, Map<string, number[]>>();   // location -> dining option -> [net, discount, gross, refund]
      for (const r of all.slice(1)) {
        const opt = txt(r[cOpt]), rawLoc = txt(r[cLoc]);
        if (!opt || !rawLoc || r[c.net] == null || r[c.net] === '') continue;   // no sales in this series for that row
        const loc = resolveToastLoc(rawLoc);
        if (!loc) { noteUnknown(rawLoc, `Toast tab "${name.trim()}"`); continue; }
        const m = by.get(loc) ?? by.set(loc, new Map()).get(loc)!;
        const cur = m.get(opt) ?? [0, 0, 0, 0, 0];
        const net = num(r[c.net]), disc = c.disc >= 0 ? num(r[c.disc]) : 0;
        m.set(opt, [cur[0] + net, cur[1] + disc, cur[2] + (c.gross >= 0 && r[c.gross] != null && r[c.gross] !== '' ? num(r[c.gross]) : net + disc), cur[3] + (c.ref >= 0 ? num(r[c.ref]) : 0), cur[4] + (c.ord >= 0 ? num(r[c.ord]) : 0)]);
      }
      if (!by.size) continue;
      const byLoc: Record<string, ToastRow[]> = {};
      const total = new Map<string, number[]>();
      const rowOf = (opt: string, v: number[]) => [opt, null, ...v.map((x) => Math.round(x * 100) / 100)] as ToastRow;
      for (const [loc, m] of by) {
        byLoc[loc] = [...m].map(([opt, v]) => rowOf(opt, v));
        for (const [opt, v] of m) { const t = total.get(opt) ?? [0, 0, 0, 0, 0]; total.set(opt, t.map((x, i) => x + v[i])); }
      }
      byLoc[ALL_LOCATIONS] = [...total].map(([opt, v]) => rowOf(opt, v));
      (out.toast[pw] ??= {})[kind] = byLoc;
      newPeriods.add(pw + kind);
      out.summary.toastSheets++;
      out.summary.toastRows += Object.values(byLoc).reduce((s, r) => s + r.length, 0);
    }
  }

  /* ---------- Toast sales tabs ---------- */
  const overall = /^Toast\s+(Weekly|PTD|MTD|Quarterly|QTD|YTD)\s*-\s*(Actual|LY)$/i;
  const perLoc = /^(Weekly|PTD|MTD|Quarterly|QTD|YTD)\s*-\s*(.+?)\s+(Actual|LY)$/i;
  for (const name of wb.SheetNames) {
    const sheet = name.trim();
    let period: PeriodKey | undefined, kind: Kind | undefined, loc: string | undefined;
    let m = overall.exec(sheet);
    if (m) { period = PERIOD_BY_WORD[m[1].toLowerCase()]; kind = m[2].toLowerCase() === 'ly' ? 'ly' : 'actual'; loc = ALL_LOCATIONS; }
    else if ((m = perLoc.exec(sheet))) {
      period = PERIOD_BY_WORD[m[1].toLowerCase()]; kind = m[3].toLowerCase() === 'ly' ? 'ly' : 'actual';
      const resolved = resolveLocationName(m[2], locations);
      if (!resolved) { noteUnknown(m[2], `Toast tab "${sheet}"`); continue; }
      loc = resolved;
    }
    if (!period || !kind || !loc) continue;
    if (newPeriods.has(period + kind)) continue;   // the new one-tab-per-period layout wins
    const rows: ToastRow[] = [];
    for (const r of rowsOf(wb.Sheets[name]).slice(1)) {
      const opt = txt(r[0]);
      if (!opt) continue;
      const cat = txt(r[1]);
      rows.push(cat ? [opt, cat, Math.round(num(r[3]) * 100) / 100] : [opt, null, Math.round(num(r[3]) * 100) / 100, Math.round(num(r[4]) * 100) / 100, Math.round(num(r[5]) * 100) / 100]);
    }
    ((out.toast[period] ??= {})[kind] ??= {})[loc] = rows;
    out.summary.toastSheets++;
    out.summary.toastRows += rows.length;
  }
  for (const p of PERIODS) {
    const k = out.toast[p];
    if (!k) { warnings.push(`No Toast tabs found for the ${p.toUpperCase()} period.`); continue; }
    for (const kind of ['actual', 'ly'] as Kind[]) if (!k[kind]?.[ALL_LOCATIONS]) warnings.push(`Missing overall Toast ${p} ${kind === 'ly' ? 'LY' : 'Actual'} tab.`);
  }

  /* ---------- reviews (SO 7 & 90, SO 30) ---------- */
  const parseSo = (sheetName: string): ReviewRow[] | null => {
    const ws = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === sheetName.toLowerCase()) ?? ''];
    if (!ws) { warnings.push(`Tab "${sheetName}" not found: reviews not updated.`); return null; }
    const rows: ReviewRow[] = [];
    for (const r of rowsOf(ws).slice(1)) {
      const platform = txt(r[0]), rawLoc = txt(r[1]);
      if (!platform || !rawLoc) continue;
      const loc = resolveLocationName(rawLoc, locations);
      if (!loc) { noteUnknown(rawLoc, `"${sheetName}" reviews`); continue; }
      const ws0 = weekStartFromRange(txt(r[3]));
      if (!ws0) { warnings.push(`"${sheetName}": could not read the week "${txt(r[3])}"; row skipped.`); continue; }
      rows.push([platform, loc, ws0, num(r[6]), num(r[7]), num(r[8]), num(r[9]), num(r[10])]);
    }
    return rows;
  };
  const so790 = parseSo('SO 7 & 90'), so30 = parseSo('SO 30');
  if (so790 || so30) {
    out.reviews = { so7_90: so790 ?? [], so30: so30 ?? [] };
    out.summary.reviewRows = (so790?.length ?? 0) + (so30?.length ?? 0);
    const weeks = (so790 ?? []).map((r) => r[2]).sort();
    out.weekStart = weeks.length ? weeks[weeks.length - 1] : null;
  }

  /* ---------- loyalty (AppFront) ---------- */
  const afLoc = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'appfront location') ?? ''];
  const afCamp = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'appfront campagin' || n.trim().toLowerCase() === 'appfront campaign') ?? ''];
  if (afLoc || afCamp || wb.SheetNames.some((n) => /-\s*AppFront Campa(?:gin|ign)$/i.test(n.trim()))) {
    const loyalty: LoyaltyData = { locations: {}, campaigns: [] };
    if (afLoc) for (const r of rowsOf(afLoc).slice(1)) {
      const raw = txt(r[0]);
      if (!raw) continue;
      const loc = resolveLocationName(raw, locations);
      if (!loc) { noteUnknown(raw, '"AppFront Location"'); continue; }
      const m = /^\s*\$?([\d,]+(?:\.\d+)?)\s*(?:\(([+-]?\d+(?:\.\d+)?)%\))?\s*$/.exec(txt(r[1]));
      const d: LoyaltyLocation = {
        sales: m ? +m[1].replace(/,/g, '') : null, salesVar: m && m[2] != null ? +m[2] : null,
        activeUsers: num(r[2]), activeMembers: num(r[3]), totalUsers: num(r[4]), totalMembers: num(r[5]), loyaltyPct: num(r[6]),
        newMembers: num(r[7]), newApp: num(r[8]), newWeb: num(r[9]),
      };
      loyalty.locations[loc] = d;
    } else warnings.push('Tab "AppFront Location" not found.');
    // last year's sales: the optional "AppFront Location-LY" tab, same format as "AppFront Location"
    const lyName = wb.SheetNames.find((n) => /^appfront\s*loc\w*\s*-\s*ly$/i.test(n.trim()));
    if (lyName) for (const lr of rowsOf(wb.Sheets[lyName]).slice(1)) {
      const lraw = txt(lr[0]);
      if (!lraw) continue;
      const lloc = resolveLocationName(lraw, locations);
      if (!lloc) { noteUnknown(lraw, `"${lyName.trim()}"`); continue; }
      const lm = /^\s*\$?([\d,]+(?:\.\d+)?)/.exec(txt(lr[1]));
      if (lm && loyalty.locations[lloc]) loyalty.locations[lloc].salesLY = +lm[1].replace(/,/g, '');
    }
    const campRows = (ws: XLSX.WorkSheet) => {
      const list: LoyaltyData['campaigns'] = [];
      for (const r of rowsOf(ws).slice(1)) {
        const name = noEm(txt(r[0]));
        if (!name || /^total$/i.test(name)) continue;
        list.push({ name, generated: num(r[1]), redeemed: num(r[2]), discount: num(r[3]), sales: num(r[4]) });
      }
      return list;
    };
    if (afCamp) loyalty.campaigns = campRows(afCamp); else warnings.push('Tab "AppFront Campagin" not found.');
    // one tab per location: "<Location>-AppFront Campagin"
    for (const n of wb.SheetNames) {
      const m = /^(.+?)\s*-\s*AppFront Campa(?:gin|ign)$/i.exec(n.trim());
      if (!m) continue;
      const loc = resolveLocationName(m[1], locations);
      if (!loc) { noteUnknown(m[1], `"${n.trim()}"`); continue; }
      (loyalty.locCampaigns ??= {})[loc] = campRows(wb.Sheets[n]);
    }
    out.loyalty = loyalty;
    out.summary.loyaltyLocations = Object.keys(loyalty.locations).length;
    out.summary.campaigns = loyalty.campaigns.length;
  }

  /* ---------- marketing (Apollo) ---------- */
  const apo = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'apollo') ?? ''];
  if (apo) {
    const m: MarketingData = { apollo: { '7': [], '30': [] } };
    let cur: '7' | '30' | null = null;
    for (const r of rowsOf(apo)) {
      const a = txt(r[0]);
      const h = /Last\s+(7|30)\s+Days/i.exec(a);
      if (h) { cur = h[1] as '7' | '30'; continue; }
      if (!cur || !a || /^campaigns$/i.test(a) || /^total$/i.test(a)) continue;
      const row: ApolloRow = { name: noEm(a), sent: num(r[1]), delivered: num(r[2]), bounced: num(r[3]), spamBlocked: num(r[4]), unsubscribed: num(r[5]), opened: num(r[6]), replied: num(r[7]) };
      m.apollo[cur].push(row);
    }
    out.marketing = m;
    out.summary.apolloRows = m.apollo['7'].length + m.apollo['30'].length;
  } else warnings.push('Tab "Apollo" not found: marketing not updated.');

  /* ---------- Uber Eats ads ("UE ADS") ---------- */
  const ads = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'ue ads') ?? ''];
  if (ads) {
    const all = rowsOf(ads);
    const head = (all[0] ?? []).map((c) => txt(c).toLowerCase());
    const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n));
    const cName = col('campaign name'), cShop = col('shops (based on your access)', 'shops'), cSales = col('ad sales (usd)', 'ad sales'), cSpend = col('ad spend (usd)', 'ad spend'), cRoas = col('roas'),
      cImp = col('impressions'), cClk = col('clicks'), cOrd = col('orders'), cCpo = col('average cost per order (usd)', 'average cost per order'), cNew = head.findIndex((h) => /^new customers?/.test(h));
    if (cName < 0 || cShop < 0 || cSales < 0 || cSpend < 0) warnings.push('Tab "UE ADS" is missing the Campaign name, Shops, Ad sales or Ad spend column: ads not updated.');
    else {
      const list: UeAdRow[] = [];
      const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
      for (const r of all.slice(1)) {
        const name = noEm(txt(r[cName]));
        if (!name) continue;
        const shops = txt(r[cShop]).split(',').map((x) => x.trim()).filter(Boolean);
        const names: string[] = [];
        for (const sh of shops) {
          const inner = /\(([^)]+)\)/.exec(sh)?.[1] ?? sh.replace(/^gyro republic\s*/i, '');
          const loc = resolveLocationName(inner, locations) ?? resolveLocationName(sh, locations);
          if (loc) names.push(loc); else noteUnknown(sh, '"UE ADS"');
        }
        if (!names.length) continue;
        const sales = num(r[cSales]), spend = num(r[cSpend]), imp = cImp >= 0 ? num(r[cImp]) : 0, clk = cClk >= 0 ? num(r[cClk]) : 0, ord = cOrd >= 0 ? num(r[cOrd]) : 0;
        const cpo = cCpo >= 0 && r[cCpo] != null ? num(r[cCpo]) : ord ? spend / ord : null;
        list.push({ campaign: name, location: [...new Set(names)].join(', '), sales, spend, roas: cRoas >= 0 && r[cRoas] != null ? num(r[cRoas]) : spend ? sales / spend : null,
          impressions: imp, clicks: clk, ctr: pct(clk, imp), orders: ord, conv: pct(ord, clk), cpo, newCustomers: cNew >= 0 && r[cNew] != null ? num(r[cNew]) : null });
      }
      out.ueAds = list;
    }
  }

  /* ---------- Opus audits ("Audit" tab): the latest row of each location ---------- */
  const aud = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'audit') ?? ''];
  if (aud) {
    const rows = rowsOf(aud);
    const head = (rows[0] ?? []).map((c) => txt(c).toLowerCase());
    const cLoc = head.indexOf('location'), cAt = head.indexOf('submitted at'), cPts = head.indexOf('points'), cScore = head.findIndex((h) => h === 'score %' || h === 'score');
    if (cLoc < 0 || (cPts < 0 && cScore < 0)) warnings.push('Tab "Audit" needs a Location column and a Points or Score % column: audits not updated.');
    else {
      const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const resolve = (raw: string) => resolveLocationName(raw, locations) ?? locations.find((l) => [l.name, ...l.aliases].some((n) => squash(n) === squash(raw)))?.name ?? null;   // "Sugarland" = Sugar Land
      const scoreOf = (r: Cell[]): number | null => {
        const p = /^([0-9.]+) *\/ *([0-9.]+)$/.exec(txt(r[cPts]));
        if (p && +p[2]) return Math.round((+p[1] / +p[2]) * 1000) / 10;
        const v = r[cScore];
        if (typeof v === 'number') return Math.round((v <= 1 ? v * 100 : v) * 10) / 10;
        const t = txt(v).replace(/[%, ]/g, '');
        return t !== '' && Number.isFinite(+t) ? Math.round(+t * 10) / 10 : null;
      };
      const whenOf = (v: Cell): number => { const t = typeof v === 'number' ? (v - 25569) * 864e5 : Date.parse(txt(v)); return Number.isNaN(t) ? -Infinity : t; };
      const latest = new Map<string, { at: number; score: number }>();
      for (const r of rows.slice(1)) {
        const raw = txt(r[cLoc]);
        if (!raw) continue;
        const loc = resolve(raw), score = scoreOf(r);
        if (!loc) { noteUnknown(raw, '"Audit"'); continue; }
        if (score == null) continue;
        const at = cAt >= 0 ? whenOf(r[cAt]) : -Infinity, cur = latest.get(loc);
        if (!cur || at > cur.at) latest.set(loc, { at, score });   // two audits for one location: the later one
      }
      if (latest.size) out.audit = Object.fromEntries([...latest].map(([l, v]) => [l, v.score]));
    }
  }

  /* ---------- 30-day guest retention: Store, Repeat buyers and the active members of the same 30 days ---------- */
  const ret = wb.Sheets[wb.SheetNames.find((n) => ['30 days guest retention', '30 day guest retention'].includes(n.trim().toLowerCase())) ?? ''];
  if (ret) {
    const rows = rowsOf(ret);
    const head = (rows[0] ?? []).map((c) => txt(c).toLowerCase());
    const cStore = head.indexOf('store'), cRep = head.findIndex((h) => h.startsWith('repeat')), cAct = head.findIndex((h) => h.includes('active'));
    if (cStore < 0 || cRep < 0 || cAct < 0) warnings.push('Tab "30 days guest retention" needs the columns Store, Repeat buyers and Active members: retention not updated.');
    else {
      const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const found: Record<string, { repeat: number; active: number }> = {};
      for (const r of rows.slice(1)) {
        const raw = txt(r[cStore]);
        if (!raw) continue;
        const loc = resolveLocationName(raw, locations) ?? locations.find((l) => [l.name, ...l.aliases].some((n) => squash(n) === squash(raw)))?.name ?? null;
        if (!loc) { noteUnknown(raw, '"30 days guest retention"'); continue; }
        found[loc] = { repeat: num(r[cRep]), active: num(r[cAct]) };
      }
      if (Object.keys(found).length) out.retention = found;
    }
  }

  /* ---------- Scorecard tab: three small tables side by side (Location + Retention rate | Location + Signup rate | Location + Transaction Penetration) ---------- */
  const scTab = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'scorecard') ?? ''];
  if (scTab) {
    const all = rowsOf(scTab), head = (all[0] ?? []).map((c) => txt(c).toLowerCase());
    const pctOf = (v: Cell): number | null => {
      if (v == null || v === '') return null;
      if (typeof v === 'number') return v <= 1 ? Math.round(v * 10000) / 100 : v;   // a cell formatted as % holds the fraction
      const t = txt(v).replace(/[%,\s]/g, '');
      return t !== '' && Number.isFinite(+t) ? +t : null;
    };
    const found: NonNullable<ParsedWorkbook['scoreInputs']> = {};
    for (const [field, re] of [['retention', /^retention rate/], ['signup', /^signup rate|^sign-up rate/], ['penetration', /^transaction penetration/]] as const) {
      const c = head.findIndex((h) => re.test(h));
      if (c < 0) { warnings.push(`Tab "Scorecard" has no "${field === 'retention' ? 'Retention rate' : field === 'signup' ? 'Signup rate' : 'Transaction Penetration'}" column.`); continue; }
      let lc = c - 1; while (lc >= 0 && head[lc] !== 'location') lc--;   // the Location column of its own table, to the left
      if (lc < 0) continue;
      for (const r of all.slice(1)) {
        const raw = txt(r[lc]);
        if (!raw) continue;
        const loc = resolveLocationName(raw, locations);
        if (!loc) { noteUnknown(raw, '"Scorecard"'); continue; }
        const v = pctOf(r[c]);
        if (v != null) (found[loc] ??= {})[field] = v;
      }
    }
    if (Object.keys(found).length) out.scoreInputs = found;
  }

  /* ---------- discounts: "discount-overall" and one "discount-<location>" tab (the tab is spelled "dicount" in the workbook too) ---------- */
  for (const n of wb.SheetNames) {
    const m = /^\s*(?:dicount|discount)s?\s*[-_ ]\s*(.+?)\s*$/i.exec(n);
    if (!m) continue;
    const all = rowsOf(wb.Sheets[n]);
    const head = (all[0] ?? []).map(key);
    const cOpt = head.indexOf(key('DINING_OPTION_NAME')), cName = head.indexOf(key('APPLIED_DISCOUNT_NAME')), cAmt = head.indexOf(key('DISCOUNT_AMOUNT')), cCnt = head.indexOf(key('DISCOUNT_COUNT'));
    if (cOpt < 0 || cName < 0 || cAmt < 0) { warnings.push(`Tab "${n.trim()}" needs the columns DINING_OPTION_NAME, APPLIED_DISCOUNT_NAME and DISCOUNT_AMOUNT: discounts not read.`); continue; }
    const overallTab = /^(overall|all|all locations)$/i.test(m[1]);
    const loc = overallTab ? ALL_LOCATIONS : resolveToastLoc(m[1]);
    if (!loc) { noteUnknown(m[1], `"${n.trim()}"`); continue; }
    const rows: [string, string, number, number][] = [];
    for (const r of all.slice(1)) {
      const opt = txt(r[cOpt]), name = noEm(txt(r[cName]));
      if (!opt || !name) continue;
      rows.push([opt, name, Math.round(num(r[cAmt]) * 100) / 100, cCnt >= 0 ? num(r[cCnt]) : 0]);
    }
    (out.discounts ??= {})[loc] = rows;
  }

  /* ---------- Uber Eats and DoorDash (3rd Party Delivery) ---------- */
  const tpd = parseTpd(wb, { locations, noteUnknown, warnings });
  if (tpd) out.tpd = tpd;

  out.unknownLocations = [...unknown].map(([name, where]) => ({ name, where }));
  return out;
}

/** Every distinct dining option in the parsed Toast rows, with its total net sales (subtotal rows only). */
export function diningOptionsIn(toast: ParsedWorkbook['toast']): { name: string; netSales: number }[] {
  const m = new Map<string, number>();
  for (const kinds of Object.values(toast)) for (const byLoc of Object.values(kinds ?? {})) for (const [loc, rows] of Object.entries(byLoc ?? {})) {
    if (loc !== ALL_LOCATIONS) continue; // the overall sheet already contains every location
    for (const [opt, cat, net] of rows) if (cat == null) m.set(opt, (m.get(opt) ?? 0) + net);
  }
  // options that only appear in a single-location tab still need a home
  for (const kinds of Object.values(toast)) for (const byLoc of Object.values(kinds ?? {})) for (const [loc, rows] of Object.entries(byLoc ?? {})) {
    if (loc === ALL_LOCATIONS) continue;
    for (const [opt] of rows) if (!m.has(opt)) m.set(opt, 0);
  }
  return [...m].map(([name, netSales]) => ({ name, netSales })).sort((a, b) => a.name.localeCompare(b.name));
}

export function readWorkbookBuffer(buf: ArrayBuffer | Uint8Array): XLSX.WorkBook {
  return XLSX.read(buf, { type: 'array' });
}
