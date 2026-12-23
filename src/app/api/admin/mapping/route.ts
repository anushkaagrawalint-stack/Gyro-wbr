import { handle, json, requireEditMappings, requireManageData } from '@/lib/auth/request';
import { loadDiningOptions } from '@/lib/data/admin';
import { newBudgetLines, syncBudgetLines } from '@/lib/data/budget';
import { loadMapping, saveMapping } from '@/lib/data/config';
import { storage } from '@/lib/storage';
import type { Mapping } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const GET = handle(async (req: Request) => {
  await requireManageData(req);
  const s = storage();
  const [mapping, seen] = await Promise.all([loadMapping(s), loadDiningOptions(s)]);
  const fresh = await newBudgetLines(mapping).catch(() => []);   // lines added to the shared budget list (for example in PMIX) that this Mapping has no category for yet
  return json({ mapping, newLines: fresh, options: Object.entries(seen).map(([name, v]) => ({ name, ...v })).sort((a, b) => a.name.localeCompare(b.name)) });
});

export const PUT = handle(async (req: Request) => {
  await requireEditMappings(req);
  const body = (await req.json().catch(() => null)) as { mapping?: Mapping } | null;
  if (!body?.mapping) return json({ error: 'No mapping received.' }, 400);
  const mapping = await saveMapping(storage(), body.mapping);
  // keep the shared budget line list in step (new lines added, renames carried over); the mapping is saved either way
  const budgetLines = await syncBudgetLines(mapping).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
  return json({ mapping, ...(budgetLines ? { budgetLinesWarning: `The mapping is saved, but the shared budget line list could not be updated: ${budgetLines}` } : {}) });
});
