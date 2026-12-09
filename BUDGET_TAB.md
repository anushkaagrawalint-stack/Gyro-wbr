# Budget tab: context for Claude Code

Owner/admin screen where budget is typed **per fiscal period or per calendar month**, per line, per location. The same budget record is shared with the PMIX dashboard (`gyro-pmix-dashboard`): what is typed in either one shows in both. The numbers feed the WBR dashboard's existing "Budget" series.

## Stack and conventions
- Next.js 16, TypeScript, Chart.js 4.6. Roles: Admin, Client (owner), Location.
- Config and weekly data are JSON files in GitHub storage (`Storage` interface, `src/lib/storage`). **The budget is the exception: it lives in Postgres**, in the shared Neon database `gyro_toast_pipeline`, table `public.app_settings`, key `budget`. Needs `DATABASE_URL` (in `.env.local`, and on the live host).
- Weekly input workbooks must never be stored in Postgres. The budget is typed config, not an input sheet.
- Dashboard modules in `src/dashboard/*.ts` are `// @ts-nocheck` and render DOM strings. The Budget screen is a React component.

## Access
- `tabsFor` in `src/lib/auth/access.ts`: admin gets `[...ALL_TABS, 'Budget', 'Admin']`, client gets `[...ALL_TABS, 'Budget']`, location gets neither.
- The API uses `requireOwner` (admin or client) from `src/lib/auth/request.ts`.
- `LIVE_TABS` in `src/dashboard/core.ts` has `'Budget':'budget'`.

## Stored format (same as PMIX, do not change on one side only)
Two rows in `public.app_settings` of the shared database:
```
key "budget"        fiscal | monthly -> year -> column -> location -> line id -> dollars
                    column: P01..P12 for fiscal, 01..12 for calendar months
key "budget_lines"  [ { "id": "doordash-delivery", "name": "DoorDash Delivery" }, ... ]   (20 lines, order = display order)
```
- **Lines are keyed by a fixed id** (lowercase slug made once from the original name, never changed). The name is only a label, so a rename loses nothing. The shared list holds only `id` and `name`; **which category a line rolls up into is each dashboard's own grouping** (WBR: `config/mapping.json`).
- Types: `BudgetConfig` and friends in `src/lib/types.ts`. Locations are keyed by name (from `config/locations.json`, 7 of them). All Locations is never typed; it is summed.
- **Spring:** WBR's "Spring" is PMIX's "Spring Klein" (same restaurant). The shared budget is stored under "Spring Klein"; `src/lib/data/budget.ts` translates (`toSharedLocation` / `fromSharedLocation`) when WBR reads and saves, so WBR still shows "Spring". Add any other differently spelled restaurant to `SHARED_LOCATION` there.
- Amounts: above zero, rounded to cents. Blank or 0 is not stored. Fiscal and monthly are independent, each with its own years (FY2025, FY2026 as in `FISCAL`).
- WBR mapping lines carry an `id` (`MappingLine.id`). `withLineIds` in `src/lib/data/config.ts` gives a line without one the slug of its name, and `validateMapping` keeps the id when a line is renamed. Saving the Mapping also calls `syncBudgetLines` (new lines are appended to `budget_lines`, renames carried over, never removed; only `{id,name}` is written).
- Code: `src/lib/data/budget.ts` (`pgStore`, `loadBudget`, `loadBudgetLines`, `syncBudgetLines`, `cleanSlice`, `saveBudgetSlice`) and `src/lib/db.ts` (pg pool). `saveBudgetSlice(mode, year, cols, ...)` replaces one mode+year slice and keeps the rest.
- A budget that cannot be read (for example `DATABASE_URL` missing) must never break the dashboard: `buildBoot` catches it and uses an empty budget.

## API
`src/app/api/admin/budget/route.ts`
- `GET` returns `{ budget, locations (visible ones), categories (with lines) }`.
- `PUT { mode, year, cols }` saves one slice; returns `{ budget }`.

## From the stored budget to dashboard numbers
`addBudget(locData, budget, ws, mapping, allowed)` in `src/lib/data/revenue.ts` fills `locData[period].bud`. It uses `budgetParts(period, ws)` in `src/lib/fiscal.ts`, which says which columns count and how much. A period is spread evenly over its weeks (week k of n):
- **Weekly** = this fiscal period / n.
- **Period to date** = this period x k/n.
- **Quarter to date** = the finished periods of the fiscal quarter in full + this period x k/n.
- **Year to date** = the finished periods of the fiscal year in full + this period x k/n.
- **Month to date** = the calendar-month budget (month of the week's last day) x days so far / days in the month. Uses the monthly budget.
- All Locations = sum of the locations the user may see. A restaurant or period with no budget typed gets no series (the dashboard shows "-").
- The dashboard code already read the `bud` kind, so no dashboard change was needed.
- The fiscal calendar is the pure module `src/lib/fiscal.ts` (`FISCAL`, `fiscalWeeks`, `fiscalPeriodOf`, `budgetParts`, `addDaysISO`).

## UI
`src/components/admin/BudgetScreen.tsx`, rendered by `src/components/Dashboard.tsx` as a React portal into `#view-budget` (the slot is in `src/dashboard/markup.ts`). Same layout as the PMIX editor:
- Toggle Fiscal periods / Calendar months, a year select, period (P1..P12) or month buttons with a tick when that column has data.
- Grid: lines grouped by category (rows) x locations (columns), number inputs, per-line and per-location totals, grand total.
- "Copy <period> to all periods", "Confirm budget (FY year)", and a "Refresh the dashboard" button after a save.
- **"Download template (CSV)"**, the same file as PMIX: header `Location, Category, Line, Period 1..12` (or `Jan..Dec`), one row per location x line, filled with what is typed; file name `gyro_budget_<fiscal|monthly>_<year>.csv`. Download only, there is no upload. Category in the file comes from WBR's Mapping.
- Rows follow the shared line list's order and are grouped by WBR's Mapping category; a line that the Mapping does not have is shown under "Other" and is not counted on the dashboard.

## Tests and checks
- `tests/budget.test.ts`: period maths (`budgetParts`), validation, replace-one-slice, and the Budget series. Uses an in-memory store, never the database.
- `tests/auth.test.ts`: client has the Budget tab, location does not.
- Commands: `npx tsc --noEmit`, `npx vitest run`, `node scripts/check-dashboard.mjs`.
- `scripts/check-dashboard.mjs` copies the dashboard files and `src/lib/fiscal.ts` into a temp dir; keep that layout if you add imports.

## Gotchas
- `src/dashboard/markup.ts` is three lines with one very long string. No real newlines inside it; use `\n` escapes.
- Weekly is always an even split of the period; there is no per-week override.
- Saved amounts are filed under the line id, so renaming a line in Admin > Mapping loses nothing. Do not edit or reuse an id. A budget id that the WBR Mapping does not have is not counted on the WBR dashboard.
- The live `config/mapping.json` must have the ids and the "Takeout and Instore" rename (pushed from here) before the "Takeout and Instore" line is counted on live.
- The dev server on port 3100 and the live site both read the same shared database, so a save while testing is real.
- Pull `origin main` before pushing, because the app itself commits data to `main`.
