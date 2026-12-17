/** Fiscal calendar (client file FY2026_Calendar.xlsx): per fiscal year the 12 periods as [start, end, quarter]; weeks run Monday to Sunday. */
export const FISCAL: Record<number, [string, string, number][]> = { 2025:[['2024-12-30','2025-01-26',1],['2025-01-27','2025-02-23',1],['2025-02-24','2025-03-30',1],['2025-03-31','2025-04-27',2],['2025-04-28','2025-05-25',2],['2025-05-26','2025-06-29',2],['2025-06-30','2025-07-27',3],['2025-07-28','2025-08-24',3],['2025-08-25','2025-09-28',3],['2025-09-29','2025-10-26',4],['2025-10-27','2025-11-23',4],['2025-11-24','2025-12-28',4]],
                 2026:[['2025-12-29','2026-01-25',1],['2026-01-26','2026-02-22',1],['2026-02-23','2026-03-29',1],['2026-03-30','2026-04-26',2],['2026-04-27','2026-05-24',2],['2026-05-25','2026-06-28',2],['2026-06-29','2026-07-26',3],['2026-07-27','2026-08-23',3],['2026-08-24','2026-09-27',3],['2026-09-28','2026-10-25',4],['2026-10-26','2026-11-22',4],['2026-11-23','2026-12-27',4]],
                 2027:[['2026-12-28','2027-01-24',1],['2027-01-25','2027-02-21',1],['2027-02-22','2027-03-28',1],['2027-03-29','2027-04-25',2],['2027-04-26','2027-05-23',2],['2027-05-24','2027-06-27',2],['2027-06-28','2027-07-25',3],['2027-07-26','2027-08-22',3],['2027-08-23','2027-09-26',3],['2027-09-27','2027-10-24',4],['2027-10-25','2027-11-21',4],['2027-11-22','2027-12-26',4]] };   // FY2027 follows the same 4-4-5 week pattern (52 weeks); replace it if the client's FY2027 calendar differs

const day = (iso: string) => new Date(iso + 'T00:00:00Z').getTime();
export const addDaysISO = (iso: string, n: number) => new Date(day(iso) + n * 864e5).toISOString().slice(0, 10);

/** Every Monday of a fiscal year, with its fiscal period (1-12) and week number. */
export function fiscalWeeks(fy: number): { weekStart: string; period: number; week: number }[] {
  const ps = FISCAL[fy] ?? [];
  const out: { weekStart: string; period: number; week: number }[] = [];
  ps.forEach((p, i) => { for (let s = p[0]; s <= p[1]; s = addDaysISO(s, 7)) out.push({ weekStart: s, period: i + 1, week: out.length + 1 }); });
  return out;
}

export function fiscalPeriodOf(iso: string): { fy: number; period: number; quarter: number; pStart: string; qStart: string } | null {
  for (const [fy, ps] of Object.entries(FISCAL)) for (let i = 0; i < ps.length; i++) if (iso >= ps[i][0] && iso <= ps[i][1]) {
    const q = ps[i][2];
    return { fy: +fy, period: i + 1, quarter: q, pStart: ps[i][0], qStart: ps.find((x) => x[2] === q)![0] };
  }
  return null;
}

export type BudgetPeriod = 'weekly' | 'ptd' | 'mtd' | 'quarterly' | 'ytd';
export const periodCol = (p: number) => 'P' + String(p).padStart(2, '0');

/**
 * Which stored budget columns make up a period view of the week `ws`, and how much of each counts.
 * The budget is typed per fiscal period (P01..P12) or calendar month; a period is spread evenly over its weeks:
 *   weekly    = this period / its weeks
 *   ptd       = this period x (weeks so far / its weeks)
 *   quarterly = the finished periods of the fiscal quarter + the share of this one so far
 *   ytd       = the finished periods of the fiscal year + the share of this one so far
 *   mtd       = the calendar month of the week's last day x (days so far / days in the month)   (monthly budget)
 * Returns null when the week is outside the fiscal calendar.
 */
export function budgetParts(period: BudgetPeriod, ws: string): { mode: 'fiscal' | 'monthly'; year: string; parts: { col: string; factor: number }[] } | null {
  if (period === 'mtd') {
    const end = addDaysISO(ws, 6), y = +end.slice(0, 4), m = +end.slice(5, 7);
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { mode: 'monthly', year: String(y), parts: [{ col: end.slice(5, 7), factor: +end.slice(8, 10) / dim }] };
  }
  const f = fiscalPeriodOf(ws);
  if (!f) return null;
  const weeks = fiscalWeeks(f.fy).filter((w) => w.period === f.period);
  const n = weeks.length, k = weeks.findIndex((w) => w.weekStart === ws) + 1;
  if (!n || !k) return null;
  const share = k / n;
  const quarterOf = (p: number) => FISCAL[f.fy][p - 1][2];
  const done = (keep: (p: number) => boolean) => Array.from({ length: f.period - 1 }, (_, i) => i + 1).filter(keep).map((p) => ({ col: periodCol(p), factor: 1 }));
  const cur = (factor: number) => ({ col: periodCol(f.period), factor });
  const parts = period === 'weekly' ? [cur(1 / n)]
    : period === 'ptd' ? [cur(share)]
    : period === 'quarterly' ? [...done((p) => quarterOf(p) === f.quarter), cur(share)]
    : [...done(() => true), cur(share)];
  return { mode: 'fiscal', year: String(f.fy), parts };
}
