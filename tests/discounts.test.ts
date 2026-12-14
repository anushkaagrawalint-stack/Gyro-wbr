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
