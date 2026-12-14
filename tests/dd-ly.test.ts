import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import type { LocationConfig } from '../src/lib/types';
const locs: LocationConfig[] = ['Pearland', 'Fondren'].map((name) => ({ name, hidden: false, platforms: [], aliases: [] }));
describe('DD Sales LY tab', () => {
  it('adds up the Subtotal of an order export, leaving cancelled orders out', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Order ID', 'Store name', 'Is cancelled', 'Subtotal'],
      ['1', 'Gyro Republic - Fondren', 'FALSE', 40.5], ['2', 'Gyro Republic - Fondren', 'FALSE', 10], ['3', 'Gyro Republic - Fondren', 'TRUE', 99], ['4', 'Gyro Republic Pearland', false, 25]]), 'DD Sales LY');
    const dd = parseWorkbook(wb, locs).tpd!.dd;
    expect(dd.Fondren.salesLY).toBe(50.5);
    expect(dd.Pearland.salesLY).toBe(25);
  });
});
describe('DD Sales LY store names', () => {
  it('skips "Drive" stores and reads Waterview Town Center Dr as Fondren', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Order ID', 'Store name', 'Is cancelled', 'Subtotal'],
      ['1', 'Gyro Republic (Waterview Town Center Dr)', 'FALSE', 30], ['2', 'Drive Gyro Republic (Pearland)', 'FALSE', 500], ['3', 'Gyro Republic (Pearland)', 'FALSE', 20]]), 'DD Sales LY');
    const dd = parseWorkbook(wb, locs).tpd!.dd;
    expect(dd.Fondren.salesLY).toBe(30);
    expect(dd.Pearland.salesLY).toBe(20);
  });
});
