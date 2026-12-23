import { handle, json, requireEditBudget } from '@/lib/auth/request';
import { loadBudget, loadBudgetLines, saveBudgetSlice } from '@/lib/data/budget';
import { loadLocations, loadMapping } from '@/lib/data/config';
import { storage } from '@/lib/storage';
import type { BudgetColMap, BudgetMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** The shared budget (same record the PMIX dashboard uses), with the restaurants and the line list (id, name, category) it is typed against. Open to the owner (client login) and admins. */
export const GET = handle(async (req: Request) => {
  await requireEditBudget(req);
  const s = storage();
  const [budget, locs, mapping] = await Promise.all([loadBudget(), loadLocations(s), loadMapping(s)]);
  return json({ budget, locations: locs.filter((l) => !l.hidden).map((l) => l.name), lines: await loadBudgetLines(mapping) });
});

/** PUT { mode: "fiscal" | "monthly", year: "2026", cols: { P01: { Fondren: { "Delivery": 1200 } } } }: replaces that mode and year; the rest is kept. */
export const PUT = handle(async (req: Request) => {
  await requireEditBudget(req);
  const body = (await req.json().catch(() => null)) as { mode?: BudgetMode; year?: string; cols?: BudgetColMap } | null;
  if (!body?.mode || !body.year || !body.cols) return json({ error: 'No budget received.' }, 400);
  const s = storage();
  const [locs, mapping] = await Promise.all([loadLocations(s), loadMapping(s)]);
  return json({ budget: await saveBudgetSlice(body.mode, body.year, body.cols, locs, await loadBudgetLines(mapping)) });
});
