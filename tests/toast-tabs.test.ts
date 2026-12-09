import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import { applyMapping } from '../src/lib/data/revenue';
import type { LocationConfig, Mapping } from '../src/lib/types';

const locs: LocationConfig[] = [
  { name: 'Katy', hidden: false, platforms: [], aliases: [] },
  { name: 'Spring', hidden: false, platforms: [], aliases: ['Klein'] },
];
const head = 'DINING_OPTION_NAME,LOCATION_NAME,GROSS_SALES,NET_SALES,DISCOUNT_AMOUNT,REFUND_AMOUNT,sameWeekLastYear_GROSS_SALES,sameWeekLastYear_NET_SALES,sameWeekLastYear_DISCOUNT_AMOUNT,sameWeekLastYear_REFUND_AMOUNT,ORDER_COUNT,sameWeekLastYear_ORDER_COUNT';
const csv = [head, 'Dine In,Katy,100,90,10,3,85,80,5,1,7,6', 'Take Out,Katy,,,,,54,50,4,2,,3', 'Dine In,Spring - Klein,60,55,5,0,42,40,2,0,4,2', 'Dine In,Mars,1,1,0,0,1,1,0,0,1,1'].join('\n');
const book = (name: string) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.read(csv, { type: 'string' }).Sheets.Sheet1, name); return wb; };
const m: Mapping = { categories: [{ name: 'Takeout and Instore', color: '#000000', lines: [{ id: 'takeout-and-instore', name: 'Takeout and Instore', options: ['Dine In', 'Take Out'] }] }] };

describe('Toast tabs: one tab per period, every location in it', () => {
  it('reads net sales and discounts for Actual and LY, sums All Locations, matches Spring - Klein', () => {
    const p = parseWorkbook(book('weekly'), locs);
    const a = p.toast.weekly!.actual!, l = p.toast.weekly!.ly!;
    expect(Object.keys(a).sort()).toEqual(['All Locations', 'Katy', 'Spring']);
    expect(a.Katy).toEqual([['Dine In', null, 90, 10, 100, 3, 7]]);          // no sales in a row = not a row
    expect(a['All Locations']).toEqual([['Dine In', null, 145, 15, 160, 3, 11]]);
    expect(l['All Locations']).toEqual([['Dine In', null, 120, 7, 127, 1, 8], ['Take Out', null, 50, 4, 54, 2, 3]]);
    expect(p.unknownLocations.map((u) => u.name)).toEqual(['Mars']);
  });
  it('also reads ptd, mtd, qtd and ytd tabs', () => {
    for (const [tab, key] of [['ptd', 'ptd'], ['MTD', 'mtd'], ['qtd', 'quarterly'], ['YTD', 'ytd']] as const) expect(parseWorkbook(book(tab), locs).toast[key]?.actual?.Katy).toBeTruthy();
  });
  it('mapping gives a discount per line and net sales are untouched', () => {
    const e = applyMapping(parseWorkbook(book('weekly'), locs).toast.weekly!.ly!['All Locations'], m);
    expect(e.total).toBe(170);
    expect(e.disc).toEqual({ 'Takeout and Instore': 11 });
    expect(e.gross).toEqual({ 'Takeout and Instore': 181 });   // gross - discounts = net
    expect(e.ref).toEqual({ 'Takeout and Instore': 3 });
    expect(e.orders).toBe(11);   // order count of the series (LY here)
  });
});

describe('Weekly-LW tab: last week in the previousWeek_ columns', () => {
  it('becomes the lw series with net, discount, gross, refund and orders', () => {
    const wb = XLSX.utils.book_new();
    const rows = [['DINING_OPTION_NAME', 'LOCATION_NAME', 'GROSS_SALES', 'NET_SALES', 'DISCOUNT_AMOUNT', 'REFUND_AMOUNT', 'ORDER_COUNT', 'previousWeek_GROSS_SALES', 'previousWeek_NET_SALES', 'previousWeek_DISCOUNT_AMOUNT', 'previousWeek_REFUND_AMOUNT', 'previousWeek_ORDER_COUNT'],
      ['Dine In', 'Katy', 100, 90, 10, 0, 7, 80, 70, 10, 2, 5], ['Dine In', 'Spring - Klein', 60, 55, 5, 0, 4, 40, 36, 4, 0, 3]];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Weekly-LW');
    const p = parseWorkbook(wb, locs);
    expect(Object.keys(p.toast.weekly!)).toEqual(['lw']);
    expect(p.toast.weekly!.lw!.Katy).toEqual([['Dine In', null, 70, 10, 80, 2, 5]]);
    expect(p.toast.weekly!.lw!['All Locations']).toEqual([['Dine In', null, 106, 14, 120, 2, 8]]);
  });
});
