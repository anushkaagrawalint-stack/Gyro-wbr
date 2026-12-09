# Task for the PMIX repo: store budget under fixed line IDs, not line names

Repo: `gyro-pmix-dashboard`. The WBR dashboard (`Gyro-wbr`) will share the same budget record, so both repos must use the same format. WBR is changed separately; this file describes only the PMIX side and the shared format.

## Why
Today the budget is saved under the exact line name (`src/lib/budgetConfig.ts`, `src/lib/settings.ts`). If a line is renamed, the amounts saved under the old name are no longer found and the budget silently drops out. A fixed ID per line means a rename changes only the label and loses nothing.

Nothing has been saved yet: `public.app_settings` has no rows (checked on the shared Neon database `gyro_toast_pipeline`). So there is no data to convert.

## Shared format (both repos must follow this exactly)

### 1. Line registry: new `app_settings` row, key `budget_lines`
```
[ { "id": "takeout-and-instore", "name": "Takeout and Instore", "category": "Takeout and Instore" }, ... ]
```
- `id`: lowercase slug created once from the original name (letters, digits, hyphens), unique, never changed, never reused.
- `name` and `category`: labels, free to change.
- Order is the display order.
- Seed it with the current 20 lines of `BUDGET_LINES`, using these IDs (slug of the name; "(Phone/In store)" becomes `catering-phone-in-store`, "Uber Eats - Takeout" becomes `uber-eats-takeout`).
- If the row is missing, `getBudgetLines()` returns the seed list (same pattern as `getOpenLocations`).

### 2. Budget record: `app_settings` key `budget`, same shape as now, but the line key is the ID
```
fiscal | monthly -> year -> P01..P12 | 01..12 -> location -> lineId -> amount
```
Locations stay keyed by name for now (same names in both apps).

## Changes in this repo
1. `src/lib/budgetConfig.ts`
   - Keep `BUDGET_LINES` as the seed list only, and add an `id` to each entry.
   - `BUDGET_LINE_SET` and `BUDGET_CATEGORIES` should come from the registry, not constants, wherever they validate or list.
2. `src/lib/settings.ts`
   - Add `getBudgetLines()` and `setBudgetLines()` (key `budget_lines`, validate ids unique, slug format, non-empty name and category).
   - `setBudgetSlice`: validate each line key against the registry IDs (not names). Keep the other rules (known locations, amounts above 0, rounded to cents).
3. `src/app/admin/page.tsx` and `src/app/admin/BudgetEditor.tsx`
   - Load the registry, pass it as a prop, list rows from it, use `id` as the cell key and the name as the label. The CSV template shows the name and category as now, with an extra first column `Line ID` so a filled sheet maps back correctly.
4. `src/dashboard/engine.js`
   - `budOf()` is not wired yet. When it is, roll lines up by `id` and show `name`. Do not match on names.
5. Optional admin screen to rename a line (edits `name` in the registry only). Never allow editing an `id`.

## Checks before finishing
- Seed list matches the 20 names in `budgetConfig.ts`, with unique IDs.
- Save a budget, rename a line in the registry, reload: the amount is still there under the new name.
- `setBudgetSlice` rejects an unknown line ID and keeps unknown names out.
- `npm run lint` and `npm run build` pass.

## What WBR will do on its side (for reference, not for this repo)
- Add an `id` to each line in `config/mapping.json` and keep it in step with the `budget_lines` registry.
- Read and write the same `budget` and `budget_lines` rows through the shared database.
- Show the Budget tab in the same layout as the PMIX editor.

Do not change the stored shape or the IDs once either repo has saved real budget, or the two will disagree.
