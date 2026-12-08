/** Fiscal calendar (client file FY2026_Calendar.xlsx): per fiscal year the 12 periods as [start, end, quarter]; weeks run Monday to Sunday. */
export const FISCAL: Record<number, [string, string, number][]> = { 2025:[['2024-12-30','2025-01-26',1],['2025-01-27','2025-02-23',1],['2025-02-24','2025-03-30',1],['2025-03-31','2025-04-27',2],['2025-04-28','2025-05-25',2],['2025-05-26','2025-06-29',2],['2025-06-30','2025-07-27',3],['2025-07-28','2025-08-24',3],['2025-08-25','2025-09-28',3],['2025-09-29','2025-10-26',4],['2025-10-27','2025-11-23',4],['2025-11-24','2025-12-28',4]],
                 2026:[['2025-12-29','2026-01-25',1],['2026-01-26','2026-02-22',1],['2026-02-23','2026-03-29',1],['2026-03-30','2026-04-26',2],['2026-04-27','2026-05-24',2],['2026-05-25','2026-06-28',2],['2026-06-29','2026-07-26',3],['2026-07-27','2026-08-23',3],['2026-08-24','2026-09-27',3],['2026-09-28','2026-10-25',4],['2026-10-26','2026-11-22',4],['2026-11-23','2026-12-27',4]] };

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
/**
 * Which budgeted weeks (Mondays) make up a period view of the week `ws`, matching the period filters of the dashboard:
 * weekly = that week; ptd = the fiscal period so far; mtd = the calendar month of the week's last day so far;
 * quarterly = the fiscal quarter so far; ytd = the calendar year so far.
 */
export function budgetWeeks(period: BudgetPeriod, ws: string, keys: string[]): string[] {
  const end = addDaysISO(ws, 6), f = fiscalPeriodOf(ws);
  const inRange = (k: string): boolean => {
    if (k > ws) return false;
    const kEnd = addDaysISO(k, 6);
    switch (period) {
      case 'weekly': return k === ws;
      case 'ptd': return !!f && k >= f.pStart;
      case 'mtd': return kEnd.slice(0, 7) === end.slice(0, 7);
      case 'quarterly': return !!f && k >= f.qStart;
      case 'ytd': return kEnd.slice(0, 4) === end.slice(0, 4);
    }
  };
  return keys.filter(inRange).sort();
}
