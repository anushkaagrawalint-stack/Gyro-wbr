import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import { applyMapping } from '../src/lib/data/revenue';
import type { LocationConfig, Mapping } from '../src/lib/types';

const locs: LocationConfig[] = [
  { name: 'Katy', hidden: false, platforms: [], aliases: [] },
  { name: 'Spring', hidden: false, platforms: [], aliases: ['Klein'] },
];
const head = 'DINING_OPTION_NAME,LOCATION_NAME,GROSS_SALES,NET_SALES,DISCOUNT_AMOUNT,sameWeekLastYear_NET_SALES,sameWeekLastYear_DISCOUNT_AMOUNT';
const csv = [head, 'Dine In,Katy,100,90,10,80,5', 'Take Out,Katy,,,,50,4', 'Dine In,Spring - Klein,60,55,5,40,2', 'Dine In,Mars,1,1,0,1,0'].join('\n');
const book = (name: string) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.read(csv, { type: 'string' }).Sheets.Sheet1, name); return wb; };
const m: Mapping = { categories: [{ name: 'Takeout and Instore', color: '#000000', lines: [{ id: 'takeout-and-instore', name: 'Takeout and Instore', options: ['Dine In', 'Take Out'] }] }] };

describe('Toast tabs: one tab per period, every location in it', () => {
  it('reads net sales and discounts for Actual and LY, sums All Locations, matches Spring - Klein', () => {
    const p = parseWorkbook(book('weekly'), locs);
    const a = p.toast.weekly!.actual!, l = p.toast.weekly!.ly!;
    expect(Object.keys(a).sort()).toEqual(['All Locations', 'Katy', 'Spring']);
    expect(a.Katy).toEqual([['Dine In', null, 90, 10]]);          // no sales in a row = not a row
    expect(a['All Locations']).toEqual([['Dine In', null, 145, 15]]);
    expect(l['All Locations']).toEqual([['Dine In', null, 120, 7], ['Take Out', null, 50, 4]]);
    expect(p.unknownLocations.map((u) => u.name)).toEqual(['Mars']);
  });
  it('also reads ptd, mtd, qtd and ytd tabs', () => {
    for (const [tab, key] of [['ptd', 'ptd'], ['MTD', 'mtd'], ['qtd', 'quarterly'], ['YTD', 'ytd']] as const) expect(parseWorkbook(book(tab), locs).toast[key]?.actual?.Katy).toBeTruthy();
  });
  it('mapping gives a discount per line and net sales are untouched', () => {
    const e = applyMapping(parseWorkbook(book('weekly'), locs).toast.weekly!.ly!['All Locations'], m);
    expect(e.total).toBe(170);
    expect(e.disc).toEqual({ 'Takeout and Instore': 11 });
  });
});
