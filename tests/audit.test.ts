import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/lib/workbook/parse';
import { validateWeek } from '../src/lib/data/weeks';
import type { LocationConfig } from '../src/lib/types';
const L = (name: string, aliases: string[] = []): LocationConfig => ({ name, hidden: false, platforms: [], aliases });
const locs = [L('Spring', ['Klein']), L('Sugar Land'), L('Katy')];
describe('Audit tab (Opus)', () => {
  it('takes the latest audit of each location, matches Klein and Sugarland, scores from the points', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Location', 'Submitted at', 'Flags', 'Submitted by', 'Outcome', 'Points', 'Score %'],
      ['Klein', 'Dec 9 2026 05:14', 8, 'A', 'Fail', '300/380', 0.79],
      ['Sugarland', '10/24/2026 20:00', 4, 'A', 'Pass', '340/380', 0.89],
      ['Klein', 'Oct 27 2026 00:20', 13, 'A', 'Fail', '250/380', 0.66],
      ['Katy', 'Oct 22 2026 00:40', 6, 'A', 'Pass', '320/380', 0.84],
      ['Sugarland', 'Oct 20 2026 00:00', 19, 'A', 'Fail', '190/380', 0.5],
      ['Mars', 'Oct 20 2026 00:00', 1, 'A', 'Fail', '1/380', 0.1],
    ]), 'Audit');
    const p = parseWorkbook(wb, locs);
    expect(p.audit).toEqual({ Spring: 78.9, 'Sugar Land': 89.5, Katy: 84.2 });
    expect(p.unknownLocations.map((u) => u.name)).toEqual(['Mars']);
    expect(validateWeek({ weekStart: '2026-11-23', toast: { weekly: { actual: { Katy: [['x', null, 1]] } } }, audit: p.audit }).audit).toEqual(p.audit);
  });
});

describe('30 days guest retention tab', () => {
  it('reads repeat buyers and active members per store', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Store', 'Repeat buyers', 'Range nov 7 to dec 6 2026', 'Active members'], ['Spring', 25, null, 100], ['Sugarland', 128, null, 400], ['Mars', 1, null, 2]]), '30 days guest retention');
    const p = parseWorkbook(wb, locs);
    expect(p.retention).toEqual({ Spring: { repeat: 25, active: 100 }, 'Sugar Land': { repeat: 128, active: 400 } });
    expect(p.unknownLocations.map((u) => u.name)).toEqual(['Mars']);
    expect(validateWeek({ weekStart: '2026-11-23', toast: { weekly: { actual: { Katy: [['x', null, 1]] } } }, retention: p.retention }).retention).toEqual(p.retention);
  });
});
