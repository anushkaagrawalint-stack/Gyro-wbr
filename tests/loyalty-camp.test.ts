import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import { validateWeek } from '../src/lib/data/weeks';
import type { LocationConfig } from '../src/lib/types';
const locs: LocationConfig[] = [{ name: 'Fondren', hidden: false, platforms: [], aliases: [] }, { name: 'Spring', hidden: false, platforms: [], aliases: ['Klein'] }];
const head = ['Campaign', 'Generated', 'Redeemed', 'Discount Amount', 'Total Sales Generated'];
describe('AppFront campaigns per location', () => {
  it('reads "<Location>-AppFront Campagin" tabs, skips Total rows, keeps the overall list', () => {
    const wb = XLSX.utils.book_new();
    const add = (name: string, rows: unknown[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), name);
    add('AppFront Campagin', [['A', 10, 2, '$5.00', '$20.00']]);
    add('Fondren-AppFront Campagin', [['A', 10, 1, '$2.00', '$9.00'], ['Total', 10, 1, '$2.00', '$9.00']]);
    add('Spring-AppFront Campagin', [['B', 5, 1, '$3.00', '$7.00']]);
    add('Mars-AppFront Campagin', [['C', 1, 1, '$1.00', '$1.00']]);
    const p = parseWorkbook(wb, locs);
    expect(p.loyalty!.campaigns).toHaveLength(1);
    expect(p.loyalty!.locCampaigns).toEqual({
      Fondren: [{ name: 'A', generated: 10, redeemed: 1, discount: 2, sales: 9 }],
      Spring: [{ name: 'B', generated: 5, redeemed: 1, discount: 3, sales: 7 }],
    });
    expect(p.unknownLocations.map((u) => u.name)).toEqual(['Mars']);
    const w = validateWeek({ weekStart: '2026-11-23', toast: { weekly: { actual: { Fondren: [['x', null, 1]] } } }, loyalty: p.loyalty });
    expect(w.loyalty!.locCampaigns!.Spring[0].sales).toBe(7);
  });
});
