import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import type { LocationConfig } from '../src/lib/types';
const locs: LocationConfig[] = ['Pearland', 'Fondren'].map((name) => ({ name, hidden: false, platforms: [], aliases: [] }));
describe('discount tabs', () => {
  it('reads dicount-overall and discount-<location> tabs', () => {
    const wb = XLSX.utils.book_new();
    const head = ['DINING_OPTION_NAME', 'APPLIED_DISCOUNT_NAME', 'DISCOUNT_AMOUNT', 'DISCOUNT_COUNT'];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ['Dine In', '10% Off', 120.456, 12], ['Takeout', 'Staff', 30, 3]]), 'dicount-overall');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ['Dine In', '10% Off', 20, 2]]), 'discount-Pearland');
    const d = parseWorkbook(wb, locs).discounts!;
    expect(d['All Locations']).toEqual([['Dine In', '10% Off', 120.46, 12], ['Takeout', 'Staff', 30, 3]]);
    expect(d.Pearland).toEqual([['Dine In', '10% Off', 20, 2]]);
  });
});
describe('Scorecard tab', () => {
  it('reads retention, signup and transaction penetration from the three side by side tables', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Location', 'Retention rate', null, 'Location', 'Orders from new', 'Total orders', 'Signup rate', null, 'Location', 'Loyalty orders', 'Total orders', 'Transaction Penetration'],
      ['Pearland', 0.226, null, 'Fondren', 1, 955, 0.001, null, 'Fondren', 156, 2840, 0.0549],
      ['Fondren', 0.287, null, 'Pearland', 0, 264, 0, null, 'Pearland', 38, 1115, 0.0341]]), 'Scorecard');
    const s = parseWorkbook(wb, locs).scoreInputs!;
    expect(s.Pearland).toEqual({ retention: 22.6, signup: 0, penetration: 3.41 });
    expect(s.Fondren).toEqual({ retention: 28.7, signup: 0.1, penetration: 5.49 });
  });
});
