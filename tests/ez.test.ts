import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import type { LocationConfig } from '../src/lib/types';
const locs: LocationConfig[] = ['Pearland', 'Fondren'].map((name) => ({ name, hidden: false, platforms: [], aliases: [] }));
describe('ezCater tabs', () => {
  it('become two tables, Store as the configured location', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Order #', 'Date & time', 'Store', 'Rating', 'Order value'], ['945-K48', 'Thu, Dec. 3, Noon\n(11:35 AM pickup)', 'Gyro Republic Pearland', null, '$108.55'], ['9KR-JR1', 'Mon', 'Gyro Republic - Fondren', 'No review', '$173.33']]), 'EzCater (Performance)');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Order', 'Ratings'], ['Order # 945-K48', 5]]), 'EzCater (Reviews)');
    const ez = parseWorkbook(wb, locs).tpd!.ez!;
    expect(ez.perf!.head).toEqual(['Order #', 'Date & time', 'Store', 'Rating', 'Order value']);
    expect(ez.perf!.rows).toEqual([['945-K48', 'Thu, Dec. 3, Noon (11:35 AM pickup)', 'Pearland', '', '$108.55'], ['9KR-JR1', 'Mon', 'Fondren', 'No review', '$173.33']]);
    expect(ez.reviews).toEqual({ head: ['Order', 'Ratings'], rows: [['Order # 945-K48', '5']] });
  });
  it('read the per-store Performance layout and an empty Ops tab', () => {
    const l2: LocationConfig[] = ['Sugar Land', 'Spring', 'Fondren'].map((name) => ({ name, hidden: false, platforms: [], aliases: [] }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Caterer Name', 'Order Count', 'Caterer Total', 'Food Total'],
      ['Gyro Republic #1 - Sugar Land (Gyro Republic - Sugar Land)', 0, '$0.00', '$0.00'], ['Gyro Republic #3 - Fondren (Gyro Republic - Fondren)', 2, '$1,215.60', '$1,627.20'],
      ['Gyro Republic #6 - Spring (Klein) (Gyro Republic Spring (Klein))', 0, '$0.00', '$0.00'], ['Total', 2, '$1,215.60', '$1,627.20']]), 'EzCater (Performance)');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Store #', 'Store Name', 'Order #', 'Tracking', 'Driver', 'Event Date', 'Delivery Start', 'Delivery Complete', 'Customer Event', 'Issue Count', 'Issue List']]), 'EzCater (Ops)');
    const ez = parseWorkbook(wb, l2).tpd!.ez!;
    expect(ez.perf!.rows.map((r) => r[0])).toEqual(['Sugar Land', 'Fondren', 'Spring']);
    expect(ez.perf!.rows[1].slice(1)).toEqual(['2', '$1,215.60', '$1,627.20']);
    expect(ez.ops).toEqual({ head: ['Store #', 'Store Name', 'Order #', 'Tracking', 'Driver', 'Event Date', 'Delivery Start', 'Delivery Complete', 'Customer Event', 'Issue Count', 'Issue List'], rows: [] });
  });
});
