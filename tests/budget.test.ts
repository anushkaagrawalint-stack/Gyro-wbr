import { describe, expect, it } from 'vitest';
import { budgetParts } from '../src/lib/fiscal';
import { cleanSlice, loadBudget, toSharedLocation, loadBudgetLines, newBudgetLines, saveBudgetSlice, syncBudgetLines, type BudgetLine, type SettingsStore } from '../src/lib/data/budget';
import { ConfigError, validateMapping, withLineIds } from '../src/lib/data/config';
import { addBudget, type LocData } from '../src/lib/data/revenue';
import type { BudgetConfig, LocationConfig, Mapping } from '../src/lib/types';

const m: Mapping = { categories: [{ name: 'Takeout and Instore', color: '#f9a8d4', lines: [{ id: 'takeout-and-instore', name: 'Takeout and Instore', options: ['Dine In'] }] }, { name: 'Delivery', color: '#86efac', lines: [{ id: 'doordash-delivery', name: 'DoorDash Delivery', options: ['DoorDash - Delivery'] }] }] };
const lines: BudgetLine[] = [{ id: 'takeout-and-instore', name: 'Takeout and Instore', category: 'Takeout and Instore' }, { id: 'doordash-delivery', name: 'DoorDash Delivery', category: 'Delivery' }];
const locs: LocationConfig[] = [{ name: 'Fondren', hidden: false, platforms: [], aliases: [] }, { name: 'Katy', hidden: false, platforms: [], aliases: [] }];
const memory = (): SettingsStore => { const kv = new Map<string, unknown>(); return { get: async (k) => kv.get(k), set: async (k, v) => { kv.set(k, v); } }; };

describe('which stored columns make up a period view of a week', () => {
  // FY2026 period 11 = 26 Oct to 22 Nov 2026 (4 weeks), quarter 4 starts with period 10
  it('weekly = this fiscal period spread over its weeks', () => {
    expect(budgetParts('weekly', '2026-11-09')).toEqual({ mode: 'fiscal', year: '2026', parts: [{ col: 'P11', factor: 0.25 }] });
  });
  it('period to date = the share of the period so far (week 3 of 4)', () => {
    expect(budgetParts('ptd', '2026-11-09')!.parts).toEqual([{ col: 'P11', factor: 0.75 }]);
  });
  it('a 5-week period is spread over 5 weeks (period 3 of 2026)', () => {
    expect(budgetParts('weekly', '2026-02-23')!.parts).toEqual([{ col: 'P03', factor: 0.2 }]);
  });
  it('quarter to date = finished periods of the quarter + the share so far', () => {
    expect(budgetParts('quarterly', '2026-11-09')!.parts).toEqual([{ col: 'P10', factor: 1 }, { col: 'P11', factor: 0.75 }]);
    expect(budgetParts('quarterly', '2026-09-28')!.parts).toEqual([{ col: 'P10', factor: 0.25 }]);   // first week of the quarter
  });
  it('year to date = every finished period of the fiscal year + the share so far', () => {
    const p = budgetParts('ytd', '2026-01-26')!.parts;   // first week of period 2
    expect(p).toEqual([{ col: 'P01', factor: 1 }, { col: 'P02', factor: 0.25 }]);
  });
  it('month to date = the calendar month of the last day of the week, by days so far', () => {
    expect(budgetParts('mtd', '2026-11-09')).toEqual({ mode: 'monthly', year: '2026', parts: [{ col: '11', factor: 15 / 30 }] });
    expect(budgetParts('mtd', '2026-10-26')!.parts).toEqual([{ col: '11', factor: 1 / 30 }]);   // 26 Oct to 1 Nov ends in November
  });
  it('a week outside the fiscal calendar has no fiscal budget', () => expect(budgetParts('weekly', '2031-01-06')).toBeNull());
});

describe('budget storage', () => {
  it('keeps only known restaurants and mapped lines, and amounts above zero rounded to cents', () => {
    const out = cleanSlice('fiscal', { P01: { Fondren: { 'doordash-delivery': 100.456, 'takeout-and-instore': 0, mystery: 5 }, Nowhere: { 'doordash-delivery': 1 } } }, locs, lines);
    expect(out).toEqual({ P01: { Fondren: { 'doordash-delivery': 100.46 } } });
  });
  it('rejects a column that is not a period / month of the chosen mode', () => {
    expect(() => cleanSlice('fiscal', { '03': {} }, locs, lines)).toThrow(ConfigError);
    expect(() => cleanSlice('monthly', { P03: {} }, locs, lines)).toThrow(ConfigError);
  });
  it('replaces one mode and year and leaves the rest alone', async () => {
    const s = memory();
    await saveBudgetSlice('fiscal', '2026', { P11: { Fondren: { 'doordash-delivery': 400 } } }, locs, lines, s);
    await saveBudgetSlice('monthly', '2026', { '11': { Fondren: { 'doordash-delivery': 3000 } } }, locs, lines, s);
    await saveBudgetSlice('fiscal', '2025', { P01: { Katy: { 'doordash-delivery': 9 } } }, locs, lines, s);
    await saveBudgetSlice('fiscal', '2026', { P11: { Fondren: { 'doordash-delivery': 500 } } }, locs, lines, s);
    const b = await loadBudget(s);
    expect(b.fiscal['2026']).toEqual({ P11: { Fondren: { 'doordash-delivery': 500 } } });
    expect(b.fiscal['2025']).toEqual({ P01: { Katy: { 'doordash-delivery': 9 } } });
    expect(b.monthly['2026']).toEqual({ '11': { Fondren: { 'doordash-delivery': 3000 } } });
  });
  it('rejects a bad mode or year', async () => {
    await expect(saveBudgetSlice('weekly' as never, '2026', {}, locs, lines, memory())).rejects.toBeInstanceOf(ConfigError);
    await expect(saveBudgetSlice('fiscal', '26', {}, locs, lines, memory())).rejects.toBeInstanceOf(ConfigError);
  });
});

describe('the Budget series on the dashboard', () => {
  const budget: BudgetConfig = {
    fiscal: { '2026': { P10: { Fondren: { 'doordash-delivery': 800 } }, P11: { Fondren: { 'doordash-delivery': 400, 'takeout-and-instore': 800 }, Katy: { 'doordash-delivery': 40 } } } },
    monthly: { '2026': { '11': { Fondren: { 'doordash-delivery': 3000 } } } },
  };
  it('weekly = a quarter of the period, All Locations is the sum; to-date periods add up', () => {
    const ld: LocData = { weekly: { actual: {} }, ptd: { actual: {} }, quarterly: { actual: {} }, mtd: { actual: {} } };
    addBudget(ld, budget, '2026-11-09', m, ['Fondren', 'Katy']);   // week 3 of 4 in period 11
    expect(ld.weekly.bud.Fondren.total).toBe(300);
    expect(ld.weekly.bud.Fondren.lines).toEqual({ 'Takeout and Instore': 200, 'DoorDash Delivery': 100 });   // the dashboard series is by the mapping's line names
    expect(ld.weekly.bud.Katy.total).toBe(10);
    expect(ld.weekly.bud['All Locations'].total).toBe(310);
    expect(ld.ptd.bud.Fondren.total).toBe(900);               // 3/4 of 1200
    expect(ld.quarterly.bud.Fondren.total).toBe(1700);        // P10 in full (800) + 3/4 of P11
    expect(ld.mtd.bud.Fondren.total).toBe(1500);              // 15 of 30 days of 3000
    expect(ld.mtd.bud.Katy).toBeUndefined();                  // no monthly budget for Katy
  });
  it('leaves the Budget series out when nothing is typed for the period', () => {
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, { fiscal: { '2026': { P03: { Fondren: { 'doordash-delivery': 5 } } } }, monthly: {} }, '2026-11-09', m, ['Fondren']);
    expect(ld.weekly.bud).toBeUndefined();
  });
});

describe('fixed line ids: a rename loses nothing', () => {
  const budget: BudgetConfig = { fiscal: { '2026': { P11: { Fondren: { 'doordash-delivery': 400 } } } }, monthly: {} };
  it('the amount follows the id when the line is renamed in the mapping', () => {
    const renamed: Mapping = { categories: m.categories.map((c) => ({ ...c, lines: c.lines.map((l) => (l.id === 'doordash-delivery' ? { ...l, name: 'DoorDash Dispatch' } : l)) })) };
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, budget, '2026-11-09', renamed, ['Fondren']);
    expect(ld.weekly.bud.Fondren.lines['DoorDash Dispatch']).toBe(100);
  });
  it('rolls up into whichever category the mapping puts the line in', () => {
    const moved: Mapping = { categories: [{ name: 'Delivery', color: '#86efac', lines: [m.categories[0].lines[0], m.categories[1].lines[0]] }] };
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, budget, '2026-11-09', moved, ['Fondren']);
    expect(ld.weekly.bud.Fondren.total).toBe(100);
  });
  it('an id that the mapping does not have is not counted', () => {
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, { fiscal: { '2026': { P11: { Fondren: { 'no-such-line': 400 } } } }, monthly: {} }, '2026-11-09', m, ['Fondren']);
    expect(ld.weekly.bud).toBeUndefined();
  });
  it('lines without an id get one from their name (like the shared list), and keep it when renamed', () => {
    const w = withLineIds({ categories: [{ name: 'Catering', color: '#fcd34d', lines: [{ name: 'Catering (Phone/In store)', options: [] }, { name: 'Ez Cater', options: [] }] }] });
    expect(w.categories[0].lines.map((l) => l.id)).toEqual(['catering-phone-in-store', 'ez-cater']);
    const saved = validateMapping({ categories: [{ name: 'Catering', color: '#fcd34d', lines: [{ id: 'ez-cater', name: 'EZ Cater Orders', options: [] }, { name: 'Ez Cater', options: [] }] }] });
    expect(saved.categories[0].lines.map((l) => l.id)).toEqual(['ez-cater', 'ez-cater-2']);   // renamed keeps its id; a new line never reuses it
  });
  it('syncs the shared line list from the mapping: adds new lines, carries renames, never removes, writes only id and name', async () => {
    const st = memory();
    await st.set('budget_lines', [{ id: 'takeout-and-instore', name: 'Takeout and Instore' }, { id: 'doordash-delivery', name: 'DoorDash Delivery' }]);
    const next: Mapping = { categories: [{ name: 'Delivery', color: '#86efac', lines: [{ id: 'doordash-delivery', name: 'DoorDash Dispatch', options: [] }, { id: 'google-delivery', name: 'Google Delivery', options: [] }] }] };
    expect(await syncBudgetLines(next, st)).toBe(true);
    expect(await st.get('budget_lines')).toEqual([{ id: 'takeout-and-instore', name: 'Takeout and Instore' }, { id: 'doordash-delivery', name: 'DoorDash Dispatch' }, { id: 'google-delivery', name: 'Google Delivery' }]);
    expect(await syncBudgetLines(next, st)).toBe(false);
  });
  it('the category of a line comes from the mapping, since the shared list only has id and name', async () => {
    const st = memory();
    await st.set('budget_lines', [{ id: 'doordash-delivery', name: 'DoorDash Delivery' }, { id: 'takeout-and-instore', name: 'Takeout and Instore' }, { id: 'only-in-list', name: 'Only In List' }]);
    expect(await loadBudgetLines(m, st)).toEqual([
      { id: 'doordash-delivery', name: 'DoorDash Delivery', category: 'Delivery' },
      { id: 'takeout-and-instore', name: 'Takeout and Instore', category: 'Takeout and Instore' },
      { id: 'only-in-list', name: 'Only In List', category: 'New lines' },
    ]);
  });
  it('a line added to the shared list (say in PMIX) is offered in Mapping until it has a category, and the dashboard ignores its budget until then', async () => {
    const st = memory();
    await st.set('budget_lines', [{ id: 'takeout-and-instore', name: 'Takeout and Instore' }, { id: 'doordash-delivery', name: 'DoorDash Delivery' }, { id: 'ghost-kitchen', name: 'Ghost Kitchen' }]);
    expect(await newBudgetLines(m, st)).toEqual([{ id: 'ghost-kitchen', name: 'Ghost Kitchen' }]);
    expect((await loadBudgetLines(m, st)).map((l) => `${l.name}:${l.category}`)).toContain('Ghost Kitchen:New lines');   // typed in the Budget tab right away
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, { fiscal: { '2026': { P11: { Fondren: { 'ghost-kitchen': 400 } } } }, monthly: {} }, '2026-11-09', m, ['Fondren']);
    expect(ld.weekly.bud).toBeUndefined();
    const placed: Mapping = { categories: [...m.categories, { name: 'Delivery 2', color: '#000000', lines: [{ id: 'ghost-kitchen', name: 'Ghost Kitchen', options: [] }] }] };
    expect(await newBudgetLines(placed, st)).toEqual([]);
    addBudget(ld, { fiscal: { '2026': { P11: { Fondren: { 'ghost-kitchen': 400 } } } }, monthly: {} }, '2026-11-09', placed, ['Fondren']);
    expect(ld.weekly.bud.Fondren.total).toBe(100);   // counted once the line has a category
  });
  it('with no shared list yet the lines come from the mapping', async () => {
    expect((await loadBudgetLines(m, memory())).map((l) => l.id)).toEqual(['takeout-and-instore', 'doordash-delivery']);
  });
});

describe('Spring (WBR) is Spring Klein (PMIX)', () => {
  const spring: LocationConfig[] = [{ name: 'Spring', hidden: false, platforms: [], aliases: ['Klein'] }, ...locs];
  it('saves under the shared spelling and reads back as Spring', async () => {
    const st = memory();
    const b = await saveBudgetSlice('fiscal', '2026', { P11: { Spring: { 'doordash-delivery': 400 } } }, spring, lines, st);
    expect(await st.get('budget')).toEqual({ fiscal: { '2026': { P11: { 'Spring Klein': { 'doordash-delivery': 400 } } } }, monthly: {} });
    expect(b.fiscal['2026'].P11).toEqual({ Spring: { 'doordash-delivery': 400 } });
    expect((await loadBudget(st)).fiscal['2026'].P11).toEqual({ Spring: { 'doordash-delivery': 400 } });
  });
  it('a budget typed in PMIX for Spring Klein shows on the Spring tab', async () => {
    const st = memory();
    await st.set('budget', { fiscal: { '2026': { P11: { 'Spring Klein': { 'doordash-delivery': 400 } } } }, monthly: {} });
    const ld: LocData = { weekly: { actual: {} } };
    addBudget(ld, await loadBudget(st), '2026-11-09', m, ['Spring']);
    expect(ld.weekly.bud.Spring.total).toBe(100);
  });
  it('another save keeps the PMIX amounts of the other restaurants and years', async () => {
    const st = memory();
    await st.set('budget', { fiscal: { '2025': { P01: { 'Spring Klein': { 'doordash-delivery': 9 } } } }, monthly: {} });
    await saveBudgetSlice('fiscal', '2026', { P01: { Spring: { 'doordash-delivery': 5 } } }, spring, lines, st);
    expect((await st.get('budget') as any).fiscal['2025']).toEqual({ P01: { 'Spring Klein': { 'doordash-delivery': 9 } } });
    expect(toSharedLocation('Fondren')).toBe('Fondren');
  });
});
