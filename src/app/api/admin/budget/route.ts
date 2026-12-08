import { handle, json, requireOwner } from '@/lib/auth/request';
import { loadBudget, loadLocations, loadMapping, saveBudget } from '@/lib/data/config';
import { storage } from '@/lib/storage';
import type { BudgetConfig } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** The budget, with the restaurants and lines it is typed against. Open to the owner (client login) and admins. */
export const GET = handle(async (req: Request) => {
  await requireOwner(req);
  const s = storage();
  const [budget, locs, mapping] = await Promise.all([loadBudget(s), loadLocations(s), loadMapping(s)]);
  return json({ budget, locations: locs.filter((l) => !l.hidden).map((l) => l.name), categories: mapping.categories.map((c) => ({ name: c.name, color: c.color, lines: c.lines.map((l) => l.name) })) });
});

/** PUT { weeks: { "2026-11-16": { Fondren: { "Delivery": 1200 } } } }: each week sent replaces that week's figures. */
export const PUT = handle(async (req: Request) => {
  await requireOwner(req);
  const body = (await req.json().catch(() => null)) as { weeks?: BudgetConfig['weeks'] } | null;
  if (!body?.weeks) return json({ error: 'No budget received.' }, 400);
  return json({ budget: await saveBudget(storage(), body.weeks) });
});
