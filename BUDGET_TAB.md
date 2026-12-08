# Budget tab: context for Claude Code

Owner/admin screen where budget is typed per fiscal week, per line, per location. The numbers feed the dashboard's existing "Budget" series.

## Stack and conventions
- Next.js 16, TypeScript, Chart.js 4.6. Roles: Admin, Client (owner), Location.
- Config and weekly data are JSON files in GitHub storage (repo `anushkaagrawalint-stack/Gyro-wbr`, branch `main`), read through the `Storage` interface (`src/lib/storage`). Local edits to `config/*.json` reach the live site only after being pushed to `main`.
- Dashboard modules in `src/dashboard/*.ts` are `// @ts-nocheck` and render DOM strings. The Budget screen is the exception: a React component.

## Access
- `tabsFor` in `src/lib/auth/access.ts`: admin gets `[...ALL_TABS, 'Budget', 'Admin']`, client gets `[...ALL_TABS, 'Budget']`, location gets neither.
- API routes use `requireOwner` (admin or client) from `src/lib/auth/request.ts`.
- Tab-to-view map: `LIVE_TABS` in `src/dashboard/core.ts` has `'Budget':'budget'`.

## Data model: `config/budget.json`
```
{ "weeks": { "<Monday ISO date>": { "<location>": { "<line name>": number } } } }
```
- Type: `BudgetConfig` in `src/lib/types.ts`.
- "Line" means a line from `config/mapping.json` (categories contain lines). Admin edits the mapping, so budget lines follow it.
- Store and load: `loadBudget` and `saveBudget` in `src/lib/data/config.ts`.
- `saveBudget(s, input)` merges the weeks in `input` into the stored budget:
  - Each week must be a Monday (`YYYY-MM-DD`).
  - Each location must be a configured location, and each line a mapped line.
  - Each amount must be a number of 0 or more. Zero or blank amounts are dropped.
  - A week sent empty is deleted.
  - Failures throw `ConfigError`.

## Input: what the budget is made of

The budget is a single set of numbers, one per combination of **fiscal week x location x line**. It is currently typed by hand in the Budget tab (there is no file upload or import yet). The plan is that PMIX and WBR share this one budget instead of each keeping its own, and that a template is generated so the budget can be filled in outside the app.

### The four dimensions
| Dimension | Values | Where it comes from |
|---|---|---|
| Fiscal week | Every Monday of a fiscal year (weeks run Monday to Sunday). Stored by its Monday date, `YYYY-MM-DD`. | `fiscalWeeks(fy)` in `src/lib/fiscal.ts`, from the client calendar `FY2026_Calendar.xlsx` (FY2025 and FY2026 are defined; 12 periods per year, 4 or 5 weeks each, with a quarter per period). |
| Location | Fondren, Sugar Land, Richmond, Katy, Missouri City, Spring, Pearland | `config/locations.json` (admin-editable, hidden locations are skipped). "All Locations" is never typed; it is summed. |
| Line | The 19 lines below, grouped in 4 categories. | `config/mapping.json` (admin-editable, so this list can change). |
| Amount | Net sales budget in dollars, a number of 0 or more, up to 2 decimals. | Typed by the owner. |

### Lines (current `config/mapping.json`)
- **Takeout and Instore:** Takeout and Instore, App Pickup, Curbside, Doordash Takeout, Uber Eats - Takeout, Grubhub Takeout, Phone Order, Google Ordering, Postmates Takeout
- **Delivery:** Uber Eats - Delivery, App Delivery, Delivery, DoorDash Delivery, Grubhub - Delivery, Google Delivery
- **Catering:** App Catering, Catering (Phone/In store), Ez Cater, DeliverThat
- **Others:** No Dining Option

A line is a mapping name, not a raw Toast "dining option". Many dining options map into one line. The category total is the sum of its lines, and the location total is the sum of all lines.

### Input rules
- Granularity is weekly only. Period, month, quarter and year budgets are never typed; they are the sum of the weeks (see below).
- A blank cell and 0 mean the same thing: no budget, and nothing is stored.
- A week with no amounts at all is not stored, and the dashboard shows "-" for periods that contain no budgeted weeks.
- Names must match exactly (case and spacing), or the save is rejected: unknown location, unknown line, a date that is not a Monday, a negative or non-numeric amount.
- Typed amounts are rounded to cents. Totals are calculated, not typed.
- One budget for both reports: WBR uses it for the Budget series in Overview and Revenue (weekly, PTD, MTD, quarterly, YTD). PMIX should read the same `config/budget.json` and not keep a second copy.

### Template to generate (proposed)
Preferred shape is **long format**, one row per week, location and line. It is easy to validate, easy to import, and works for both reports.

| Column | Example | Notes |
|---|---|---|
| Fiscal Year | 2026 | Helper only, ignored on import. |
| Period | 11 | Helper only, ignored on import. |
| Week | 47 | Helper only, ignored on import. |
| Week Start (Monday) | 2026-11-16 | **Key.** Must be a Monday, `YYYY-MM-DD`. |
| Location | Fondren | **Key.** Exact name from `config/locations.json`. |
| Category | Delivery | Helper only, ignored on import. |
| Line | DoorDash Delivery | **Key.** Exact name from `config/mapping.json`. |
| Budget | 1500.00 | The amount, a number of 0 or more. Blank or 0 means none. |

Example rows:
```
Fiscal Year,Period,Week,Week Start (Monday),Location,Category,Line,Budget
2026,11,47,2026-11-16,Fondren,Takeout and Instore,Takeout and Instore,4200.00
2026,11,47,2026-11-16,Fondren,Delivery,DoorDash Delivery,1500.00
2026,11,47,2026-11-16,Katy,Delivery,DoorDash Delivery,
```

How to build it: for each week of the fiscal year, for each visible location, for each mapped line, write one row with the Budget cell empty. That is 7 locations x 19 lines = 133 rows per week, about 6,900 rows per year. Generate it from `fiscalWeeks`, `loadLocations` and `loadMapping` so it always matches the current setup. A reference sheet listing valid locations, lines and Mondays is useful. Alternatively, a wide layout (a tab per week with lines as rows and locations as columns) mirrors the screen in `BudgetScreen.tsx`, but long format is easier to import.

Import would convert rows into `{ weeks: { '<Monday>': { '<location>': { '<line>': amount } } } }` and send them to `saveBudget`, so all the validation above applies for free. Do not add a second validator.

### How the periods are summed
Nothing else is typed. The dashboard's period views add up the weekly numbers (see "From budget to dashboard numbers"). For example, Period-to-date for the week of 2026-11-16 adds the weeks of 10-26, 11-02, 11-09 and 11-16.

### Open points for whoever builds the template and import
- PMIX: the exact PMIX shape was not checked. Confirm whether PMIX needs the budget at the same line level or at a coarser level such as category or channel. If coarser, derive it by summing lines; do not store a different budget.
- Whether the template covers one fiscal year or several, and whether weeks that already have a budget are pre-filled (recommended) so a re-upload does not wipe them.
- Whether a blank cell in a re-uploaded week should clear that cell. `saveBudget` currently replaces the whole week it receives, so a blank cell clears it.
- Where the template and import live: an owner action on the Budget tab (download template, upload filled file) is the natural place. This is not built yet.

## API
`src/app/api/admin/budget/route.ts`
- `GET` returns `{ budget, locations (visible ones), categories }`.
- `PUT` takes `{ weeks }` and calls `saveBudget`.

## From budget to dashboard numbers
- `addBudget(locData, budget, ws, mapping, allowed)` in `src/lib/data/revenue.ts` fills `locData[period].bud` (total and per-line figures). It is called from `buildBoot` in `src/lib/data/boot.ts` right after `buildLocData`.
- The dashboard code already reads the `bud` kind, so no dashboard change was needed.
- Period series are sums of the budgeted weeks. `budgetWeeks(period, ws, weeks)` in `src/lib/fiscal.ts` picks them:
  - `weekly`: that week only.
  - `ptd`: the fiscal period so far.
  - `mtd`: weeks whose last day falls in the same calendar month, up to the selected week.
  - `quarterly`: the fiscal quarter so far.
  - `ytd`: the calendar year so far.
- "All Locations" is the sum of the locations the user may see.
- A period with no typed budget gets no series, so the dashboard shows "-".
- The fiscal calendar lives in the pure module `src/lib/fiscal.ts` (`FISCAL`, `fiscalWeeks`, `fiscalPeriodOf`, `budgetWeeks`, `addDaysISO`). `core.ts` re-exports `FISCAL`.

## UI
`src/components/admin/BudgetScreen.tsx`, rendered by `src/components/Dashboard.tsx` as a React portal into `#view-budget`.
- The slot `<div id="view-budget" hidden>` is in `src/dashboard/markup.ts`.
- A fiscal-week select lists all fiscal-year weeks. A ✓ marks weeks that already have a budget.
- The table has lines grouped by category as rows and locations as columns, with number inputs and totals.
- Buttons: "Save this week", "Save to all weeks of Period N", and "Refresh the dashboard" after a save.
- Styling: `.tab[data-view="budget"]{margin-left:auto}` in `src/app/globals.css`.

## Tests and checks
- `tests/budget.test.ts` (8 tests: period week selection, validation, merge and removal, series building) and `tests/auth.test.ts` (client has the Budget tab, location does not).
- Commands: `npx tsc --noEmit`, `npx vitest run`, `node scripts/check-dashboard.mjs`.
- `scripts/check-dashboard.mjs` copies the dashboard files and `src/lib/fiscal.ts` into a temp dir. Keep that layout if you add imports.

## Gotchas
- `src/dashboard/markup.ts` is three lines, with one very long string. Do not put real newlines inside the string; use `\n` escapes.
- Input workbooks (weekly sheets) must never be stored in Postgres. The budget is config, so it stays in JSON on GitHub.
- All changes may be uncommitted. Pull `origin main` before pushing, because the app itself commits data to `main`.
