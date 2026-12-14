# Gyro Republic WBR Dashboard: full context

A single reference for what this dashboard is, what every tab shows, where each number comes from, how the weekly data gets in, and the rules we have agreed on. Written for someone new to the project (an engineer, or an AI assistant picking it up). It sits next to `README.md`, `PLAN.md`, `CLAUDE.md` and `BUDGET_TAB.md`; where those disagree with the code, the code wins (see "Known gaps" at the end).

---

## 1. Summary

The **Gyro Republic Weekly Business Review (WBR)** is a web dashboard for the restaurant group Gyro Republic (7 locations in the Houston area), built by Kutlerri.ai. Every week an admin uploads one Excel workbook; the dashboard turns it into tabs of KPI cards, charts and tables: sales against last year and budget, revenue by channel, guest reviews, third party delivery (Uber Eats, DoorDash, ezCater), loyalty, marketing, catering, a per-location summary, and a composite **Scorecard** that ranks the locations out of 100.

- **Stack:** Next.js 16 (App Router), TypeScript, Chart.js 4.6, vitest. Light mode only.
- **Locations (7):** Fondren, Sugar Land, Richmond, Katy, Missouri City, Spring, Pearland. "All Locations" is always the sum (or weighted average) of these.
- **People:** three roles (Admin, Client/owner, Location), enforced on the server before any data is sent.
- **Data store:** JSON files behind a `Storage` interface (local `./.data`, or a private GitHub repo). The one exception is the **budget**, which lives in a shared Postgres database.
- **The weekly workbook is never stored in a database.** It is parsed in the browser at upload time and only the parsed JSON is saved.

---

## 2. Where things live (repo map)

Project root: `Gyro-wbr/`

| Path | What it is |
|---|---|
| `src/app/` | Next.js app: `page.tsx` (the dashboard shell), `login/`, `globals.css`, and `api/` routes (`boot`, `login`, `logout`, `admin/*`). |
| `src/dashboard/*.ts` | The dashboard itself, one module per tab. DOM-string rendering, `// @ts-nocheck`. They read `window.__BOOT__` and never embed data. A verbatim port of the original `reference/index.html`. |
| `src/lib/data/boot.ts` | Builds the `__BOOT__` object per person and week on the server. **All access filtering happens here.** |
| `src/lib/data/revenue.ts` | Applies the admin's dining-option mapping to raw Toast rows; adds budget; fills "Unmapped". |
| `src/lib/data/weeks.ts`, `config.ts`, `admin.ts`, `budget.ts` | Validation and storage of weeks, JSON config, admin actions, budget (Postgres). |
| `src/lib/workbook/parse.ts`, `tpd.ts`, `catering.ts` | Reads the weekly workbook (runs in the browser and in tests). `tpd.ts` = delivery tabs and ezCater; `catering.ts` = catering outreach. |
| `src/lib/storage`, `src/lib/auth` | Storage adapters (local / GitHub), scrypt-hashed passwords, signed session cookie, access rules (`access.ts`). |
| `src/lib/fiscal.ts` | Fiscal calendar helpers used for budget splitting and periods. |
| `src/components/admin/*` | Admin screens: Weeks & data, Mapping, Locations, People & access, Formatting, Delivery status, plus the Budget screen (React). |
| `config/*.json` | Admin-edited configuration: `mapping.json`, `locations.json`, `people.json`, `formats.json`, `delivery-status.json`, `dining-options.json`, `embedded.json`. |
| `weeks/<weekStart>.json`, `weeks/index.json` | One parsed JSON per reported week (e.g. `2026-11-30.json`) and the index of weeks. |
| `db/*.sql` | Early Postgres schema scripts (users, locations, categories, dining options). The app is not wired to these tables yet. |
| `tests/` | vitest suites (parse, toast tabs, audit, loyalty campaigns, ezCater, boot, auth, revenue, budget, catering, storage). |
| `scripts/` | `check-dashboard.mjs`, `e2e-parity.mjs`, `e2e-access.mjs`, `dev-load-sample.ts`, `seed-embedded.ts`, `port-reference.mjs`. |
| `reference/` | Original `index.html` and a sample workbook (git-ignored: business data). |

### Commands
- `npm run dev` (needs `.env.local`; port 3000 by default, we have used 3100)
- `npm test` (vitest, `vmThreads` pool), `npm run typecheck`, `npm run check:dashboard` (undefined names / broken imports in the dashboard modules)
- `npm run e2e:parity`, `npm run e2e:access` (headless Chrome checks; need the dev server and the sample loaded)

---

## 3. Roles and access

| Role | Sees | Notes |
|---|---|---|
| **Admin** | Every tab, plus **Budget** and **Admin** | Uploads weeks, edits mapping, people, formats, delivery status. |
| **Client** (owner) | Every dashboard tab plus **Budget** | No Admin tab. Types the budget. |
| **Location** | Only their assigned locations | **Marketing** and **Scorecard** tabs hidden and their data not sent. "All Locations" means their locations. Gets per-location views instead of the company views. |

- Tab order: Scorecard, Overview, Revenue Channels, Reviews & Ratings, 3rd Party Delivery, Loyalty, Marketing, Catering, (Location), Budget, Admin.
- The **Location** ("Summary") tab still exists in code but is **hidden from the front end** (`HIDDEN_TABS = ['Location']` in `main.ts`).
- Every mutating API call needs the header `X-Requested-With: gwbr` and an admin session (`requireAdmin`); the Budget API uses `requireOwner` (admin or client).

---

## 4. How a week gets in (data flow)

1. An admin opens **Admin > Weeks & data** and uploads the weekly workbook (`.xlsx`).
2. The browser parses it with `src/lib/workbook/parse.ts` (+ `tpd.ts`, `catering.ts`). Because parsing runs client-side, a browser tab holding old JavaScript parses with old code: **hard refresh before uploading after any parser change**.
3. The parsed result is validated (`weeks.ts` `validateWeek`) and saved as `weeks/<weekStart>.json`, and the week is added to `weeks/index.json`.
4. On page load, `/api/boot` calls `buildBoot` (`boot.ts`), which picks the week, applies the person's access, applies the dining-option mapping and the budget, and returns `__BOOT__`.
5. The dashboard modules render from `__BOOT__`.

Important consequences:
- Data is read **at upload time**. If we add a new field to the parser, older weeks do not have it until they are re-uploaded.
- Storage is either local `./.data` or a private GitHub repo (every save is a commit). The live app reads the GitHub repo; a local dev server can read the same one.
- Admin-edited config (mapping, people, formats, locations, delivery status) is stored the same way.

---

## 5. The weekly workbook (input format from week 2026-11-30)

### 5.1 Toast sales tabs
One tab per period, all locations in one tab: **`weekly`, `ptd`, `mtd`, `qtd`, `ytd`**. A **`Weekly-LW`** tab carries last week's figures.

- Columns: `DINING_OPTION_NAME`, `LOCATION_NAME`, `GROSS_SALES`, `NET_SALES`, `ITEM_QUANTITY`, `ORDER_COUNT`, `DISCOUNT_AMOUNT`, `GUEST_COUNT`, `REFUND_AMOUNT`.
- Last-year columns: `sameWeekLastYear_*` (weekly) or `samePeriodLastYear_*` (mtd, qtd, ytd). `ptd` has **no** LY columns, so Period-to-Date LY shows "-".
- `Weekly-LW` uses `previousWeek_*` columns.
- `net = gross - discount`. All Locations = sum of the location rows. A location written "Spring - Klein" resolves to Spring.
- Rows with an empty `DINING_OPTION_NAME` are skipped (a possible small undercount).
- Internal row shape: `[dining option, sales category|null, net, discount?, gross?, refund?, orderCount?]`; kinds `actual | ly | lw`.

### 5.2 Other tabs
| Tab | Feeds |
|---|---|
| Delivery tabs (UE, DD, "UBER EATS-DOOR DASH", UE ADS) | 3rd Party Delivery performance, operations, ratings, ads. |
| ezCater Performance + ezCater Reviews | ezCater view of 3rd Party Delivery. |
| Reviews & Ratings (7 / 30 / 90 days, Superorder) | Reviews & Ratings tab, Scorecard review metrics. |
| `<Location>-AppFront Campagin` / `Campaign` (one per location) | Loyalty Marketing campaigns by location. |
| AppFront location tab | Loyalty members and sales. |
| Catering outreach (calls, MQL, emails) | Catering and Marketing. |
| **`Audit`** | Opus audit score per location (latest row by "Submitted at"; Points "a/b" preferred). |
| **`30 days guest retention`** (also "30 day") | Retention: Store, Repeat, and an "active members" column. |
| `prime cost` | **Not yet received.** Will feed the Prime Cost metric (weight 10, target at or below 52%). |

---

## 6. The tabs, one by one

### Scorecard (first tab; Admin and Client)
A composite score **out of 100** per location plus a company row, for the reported week. See section 7 for the full model. Layout: Top Location, Lowest Score and Company Score cards; a "Score by Location" bar chart; the ranked table (score plus each metric's value and points earned); "How the Score Works" (Pillar, Metric, Weight, Target, Better when); and below it **every KPI card of the other tabs**, grouped under the tab and sub-tab name (for example "Marketing · Catering Marketing"). For weeks **before 2026-11-30** the previous, relative-ranking scorecard is shown exactly as it was.

### Overview
Period toggle: Weekly, Period to Date, Month to Date, Quarter to Date, Year to Date. KPI cards: Total Sales, Last Year (LY), Budget (Bud), each with Var $ and Var %. Charts: Sales by Location (Actual, LY, Budget, Last Week) and **Variance % vs ...** with a dropdown (vs LY, vs LW where last-week data exists, vs Budget). "Location Results" table with Var vs LW (weekly only), LY, Budget, Var vs LY, Var vs Bud. Last-week columns and bars are hidden for the to-date periods.

### Revenue Channels
Period toggle plus two dropdowns (category/line and location). Bar chart "Revenue by Channel vs LY & Budget" (Last Week bars only in Weekly), donut "Actual Revenue Mix", and the consolidated table: `Actual | LW | Var % vs LW | LY | Var $ vs LY | Var % vs LY | Budget | Var $ vs Bud | Var % vs Bud`.
- The table shows **gross sales**, with **Discounts** and **Refunds** rows above **Total**; Total = gross - discounts - refunds (also in the All Channels view). Choosing a category shows its own Discounts row.
- Categories and lines come from the admin **Mapping** (dining options mapped to lines such as "Takeout and Instore"). Unmapped options land on an "Unmapped" line and still count in totals.
- The Var % vs LW cell comes from the `Weekly-LW` tab when present, otherwise from the previous stored week.

### Reviews & Ratings
Toggle: Overall, Google, Yelp, Uber Eats, DoorDash; and 7 / 30 / 90 days. Average-rating KPI cards, bar chart by platform or location, star distribution, and a table by location. Restaurants the admin marked **Top Eats** (Uber Eats) or **Most Loved** (DoorDash) show a trophy.

### 3rd Party Delivery
Toggle: Uber Eats, DoorDash, ezCater.
- KPI cards: Total Sales, Number of Orders, Total Net Payout, Overall Error Rate, ROAS (Promo / Sponsor ROAS on DoorDash), each with Var and Var % vs LW from the previous week's data; the Var % is a colour pill.
- Tables: Performance by Location (with trophies), Operations by Location (Order Error Rate, **Accuracy** = 100% - error rate, waits, cancellations, uptime, Conversion Rate), Ratings, Promotions & Sponsored Ads, Uber Eats Ads by campaign.
- **ezCater:** one "ezCater Performance" table (Location, Sales, Order Volume, AOV, Rating; rating from the Reviews tab stars by order number) and three cards (Total Sales, Number of Orders, AOV).

### Loyalty
Sub-tabs: **Members & Sales** (KPI cards, AppFront sales chart, "Sales & Activity by Location" including **New Signups**, "Membership by Location") and **App vs Web** (new members by app / web, mix, acquisition table).

### Marketing
Sub-tabs: **Catering** (email sent / delivered / opened / replied cards, trend charts, flows) and **Loyalty Marketing** (campaign cards, Top Campaigns chart, and a **location dropdown** next to the toggle that shows each location's campaigns from its AppFront tab). Hidden for Location users.

### Catering
Outbound catering team metrics: KPI cards (Dials, % Calls Connected, % Meaningful Conversations, MQLs, Order Value with "No. of orders" only when there were paid orders), a 5-week trend, and the input and output metrics table. A fiscal-period view uses the 4-4-5 calendar.

### Location ("Summary", hidden)
A per-location scorecard page. Still in the code, not shown in the tab bar.

### Budget (Admin and Client)
The owner types budget per fiscal period (P01 to P12) or calendar month, per line, per location. It is stored in Postgres and **shared with the PMIX dashboard**. See `BUDGET_TAB.md`.

### Admin (Admin only)
Weeks & data (upload, delete, re-upload), Mapping (dining option to category and line), Locations, People & access, Formatting, Delivery status (Top Eats / Most Loved / etc.).

### KPI card "i" buttons
Every KPI card has a small "i": click it for a plain-language definition and, where the card shows a rate, what it is out of (the denominator). The text lives in `src/dashboard/cardinfo.ts`; a card whose label is not listed there gets no button.

---

## 7. Scorecard model (new from the week of 2026-11-30)

Five pillars, total weight **100**:

| Pillar | Weight | Metrics (weight, target) |
|---|---|---|
| Operational Excellence | 35 | **Opus Audit Score** (15, 95% or more; the `Audit` tab), **Order Accuracy** (12, 99% or more; 100% - order error rate, Uber Eats and DoorDash weighted by orders), **Service Speed** (8, 60 seconds or less; average courier wait, weighted by orders) |
| Guest Experience | 25 | **Review Score** (25, full points at 282; average stars x number of reviews of the last 30 days, all platforms together, capped at 282 = 60 reviews at a 4.7 average) |
| Retention & Loyalty | 20 | **30-Day Guest Retention** (10, 30% or more; repeat buyers over active members of the same 30 days), **Loyalty Penetration** (10, 50% or more; loyalty members over app users) |
| Growth | 10 | **Transaction Growth** (5, 5% or more YoY; ytd orders vs LY), **Sales Growth** (5, 5% or more YoY; ytd net sales vs LY) |
| Profitability | 10 | **Prime Cost** (10, 52% or less). **No data yet**: the column is shown empty. |

How a metric turns into points:
- Higher is better: `share = value / target`, capped at 1. Lower is better: `share = target / value` (full if at or under target). A negative value earns 0.
- `points = weight x share`.
- `score = points earned / points available x 100`, where "available" is the weights of the metrics that have a figure (so with Prime Cost empty the other 90 points are scaled to 100).
- **Exception: a missing Opus Audit Score counts as 0** (its 15 points stay available) and shows as "0.0%" with "0.0 pts".
- **Company row:** each metric is the average of the locations' values, then scored the same way (not a plain average of the location scores).
- Locations are ranked by score.

Open question raised in review: "composite always out of 100, no rescaling" would mean an empty Prime Cost simply earns 0 (best possible 90) instead of scaling. Not changed yet; waiting for a decision.

---

## 8. Formatting and house style

- **Formats** (Admin > Formatting): rules stored in `config/formats.json` colour table cells or pills by value; modes pill / cell / text. A plain-text cell is wrapped in a pill span so only the number is coloured, not the whole cell. The same colour rules apply to the KPI cards' Var % pills.
- No em dashes in the UI (use "-"). Negative variances in brackets like (11.2%). First table column left aligned, the rest centered. Toggles on the right. Light mode only.
- Bar series colour order: purple, grey, blue, pink, green.
- A Var % pill is red for a negative number everywhere, including Discounts and Refunds (a drop in discounts shows red; reversing that colour was offered but not requested).

---

## 9. Fiscal calendar and budget

- The fiscal calendar (periods and week numbers) is hard-coded in `src/dashboard/core.ts` for FY2025 and FY2026; **add FY2027 before that year starts**. Periods use a 4-4-5 pattern.
- Budget is typed per period or month and spread to the dashboard views: Weekly = this period / n weeks; Period to Date = this period x k/n; Quarter to Date = finished periods of the quarter in full plus this period x k/n; and so on (see `BUDGET_TAB.md` and `budgetParts` in `src/lib/fiscal.ts`).
- Postgres is the **shared Neon database `gyro_toast_pipeline`** (table `public.app_settings`, keys `budget` and `budget_lines`). Spring is stored as "Spring Klein" there and translated by `budget.ts`. If the database cannot be read, the dashboard still loads with an empty budget.
- The other Postgres tables (users, locations, categories, dining options) exist in `db/` but **the app is not wired to them yet**.

---

## 10. Working agreements (from the owner of this project)

- Make **one change at a time** and **do not change anything else**.
- Input workbooks never go into the database; only parsed JSON is stored.
- Ask before adding dependencies or restructuring. Feature branch and PR to `main`, small imperative commits.
- Never hard-code secrets; `.env.local`, `.data/` and `reference/` are git-ignored.
- `npm run e2e:parity` must stay green: change dashboard behaviour only if the reference changes, or the owner asks.
- The classifier/hosting setup blocks writes to the shared database and the live data repo from automation; those changes are made by the owner (for example saving the mapping in Admin > Mapping).

---

## 11. Status snapshot (as of 2026-12-11)

Built and working locally (not committed or pushed): new Toast tab format with Discounts / Refunds / Gross; `Weekly-LW` support and an LW $ column in Revenue; ezCater view; Var vs LW on delivery cards; Loyalty location dropdown and New Signups column; Overview variance dropdown; Accuracy column; Top Eats / Most Loved trophies on Reviews; Scorecard (new model, Prime Cost column empty, old model for earlier weeks); KPI "i" definitions.

Pending or open:
- **Prime Cost:** the owner will add a `prime cost` sheet; its column names are needed to wire the metric.
- **Scorecard rescaling:** decide whether a missing metric such as Prime Cost earns 0 (best 90) or the score is scaled to 100.
- **Live site:** none of the new code is deployed (needs pull of `origin/main`, push, and a Vercel redeploy). The live data repo still has the mapping line "Takeout"; the rename to "Takeout and Instore" exists only in the local `config/mapping.json` until saved in Admin > Mapping.
- Older weeks need a **re-upload** to gain fields added later (LW, gross, refunds, orders, audit, retention).
- Possible follow-ups, not requested: count blank dining options as "No Dining Option"; show all three delivery platforms' cards on the Scorecard (it shows only the selected platform); a real database save test of the Budget tab.

---

## 12. Known gaps and gotchas

- `README.md` says "no database" and that Marketing **and Catering** are hidden for Location users; in code the budget uses Postgres and the Location role hides **Marketing and Scorecard**.
- Dashboard modules are `// @ts-nocheck`, so type errors there are caught only by `check:dashboard` and the e2e scripts.
- Review Volume shows "-" if the weekly order count (`ORDER_COUNT`) was not in the upload.
- Uber Eats ROAS variance can show 0.00x when the previous and current ads data are identical.
- Flaky test: `tests/boot.test.ts` occasionally fails once and passes on rerun.
- Vitest must use the `vmThreads` pool on this machine; the default pools fail to register suites.
