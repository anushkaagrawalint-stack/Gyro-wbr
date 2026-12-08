import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { budgetWeeks } from '../src/lib/fiscal';
import { ConfigError, loadBudget, saveBudget, saveLocations, saveMapping } from '../src/lib/data/config';
import { addBudget, type LocData } from '../src/lib/data/revenue';
import { LocalStorage } from '../src/lib/storage/local';
import type { Mapping } from '../src/lib/types';

const dir = mkdtempSync(path.join(tmpdir(), 'wbr-budget-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const m: Mapping = { categories: [{ name: 'Takeout and Instore', color: '#f9a8d4', lines: [{ name: 'Takeout and Instore', options: ['Dine In'] }] }, { name: 'Delivery', color: '#86efac', lines: [{ name: 'DoorDash Delivery', options: ['DoorDash - Delivery'] }] }] };
const WEEKS = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'];

describe('which budgeted weeks make up a period', () => {
  it('weekly is the week itself', () => expect(budgetWeeks('weekly', '2026-11-23', WEEKS)).toEqual(['2026-11-23']));
  it('period to date = the fiscal period so far (period 11 starts 26 Oct 2026)', () => {
    expect(budgetWeeks('ptd', '2026-11-16', [...WEEKS, '2026-10-19', '2026-10-26'])).toEqual(['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);
  });
  it('month to date = weeks whose last day is in the same month, up to the week', () => {
    expect(budgetWeeks('mtd', '2026-11-16', [...WEEKS, '2026-10-26'])).toEqual(['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);   // 26 Oct to 1 Nov ends in November
    expect(budgetWeeks('mtd', '2026-11-16', ['2026-10-19', ...WEEKS])).not.toContain('2026-10-19');
  });
  it('quarter to date = the fiscal quarter so far (Q4 starts 28 Sep 2026); year to date = the calendar year so far', () => {
    expect(budgetWeeks('quarterly', '2026-11-09', ['2026-09-21', '2026-09-28', ...WEEKS])).toEqual(['2026-09-28', '2026-11-02', '2026-11-09']);
    expect(budgetWeeks('ytd', '2026-11-09', ['2025-12-22', '2026-01-05', ...WEEKS])).toEqual(['2026-01-05', '2026-11-02', '2026-11-09']);
  });
});

describe('budget storage and series', () => {
  const s = new LocalStorage(path.join(dir, 's'));
  it('rejects a date that is not a Monday, an unknown restaurant, an unknown line and a negative amount', async () => {
    await saveLocations(s, [{ name: 'Fondren', hidden: false, platforms: [], aliases: [] }, { name: 'Katy', hidden: false, platforms: [], aliases: [] }]);
    await saveMapping(s, m);
    await expect(saveBudget(s, { '2026-11-17': { Fondren: { 'DoorDash Delivery': 1 } } })).rejects.toBeInstanceOf(ConfigError);
    await expect(saveBudget(s, { '2026-11-16': { Nowhere: { 'DoorDash Delivery': 1 } } })).rejects.toBeInstanceOf(ConfigError);
    await expect(saveBudget(s, { '2026-11-16': { Fondren: { Mystery: 1 } } })).rejects.toBeInstanceOf(ConfigError);
    await expect(saveBudget(s, { '2026-11-16': { Fondren: { 'DoorDash Delivery': -5 } } })).rejects.toBeInstanceOf(ConfigError);
  });
  it('keeps each week apart, drops zero amounts, and removes a week sent empty', async () => {
    await saveBudget(s, { '2026-11-09': { Fondren: { 'DoorDash Delivery': 100, 'Takeout and Instore': 0 } }, '2026-11-16': { Fondren: { 'DoorDash Delivery': 150, 'Takeout and Instore': 400 }, Katy: { 'DoorDash Delivery': 50 } } });
    expect((await loadBudget(s)).weeks).toEqual({ '2026-11-09': { Fondren: { 'DoorDash Delivery': 100 } }, '2026-11-16': { Fondren: { 'DoorDash Delivery': 150, 'Takeout and Instore': 400 }, Katy: { 'DoorDash Delivery': 50 } } });
    await saveBudget(s, { '2026-11-09': {} });
    expect(Object.keys((await loadBudget(s)).weeks)).toEqual(['2026-11-16']);
  });
  it('turns it into the Budget series: per restaurant, All Locations is their sum, to-date periods add the weeks', async () => {
    await saveBudget(s, { '2026-11-09': { Fondren: { 'DoorDash Delivery': 100 } } });
    const b = await loadBudget(s);
    const ld: LocData = { weekly: { actual: {} }, mtd: { actual: {} } };
    addBudget(ld, b, '2026-11-16', m, ['Fondren', 'Katy']);
    expect(ld.weekly.bud.Fondren.total).toBe(550);
    expect(ld.weekly.bud.Fondren.lines).toEqual({ 'Takeout and Instore': 400, 'DoorDash Delivery': 150 });
    expect(ld.weekly.bud['All Locations'].total).toBe(600);
    expect(ld.mtd.bud.Fondren.total).toBe(650);   // 9 Nov (100) + 16 Nov (550)
    expect(ld.mtd.bud.Katy.total).toBe(50);
  });
  it('leaves the Budget series out when nothing is typed for the period', () => {
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, { weeks: { '2026-11-02': { Fondren: { 'DoorDash Delivery': 5 } } } }, '2026-11-16', m, ['Fondren']);
    expect(ld.weekly.bud).toBeUndefined();
  });
});
