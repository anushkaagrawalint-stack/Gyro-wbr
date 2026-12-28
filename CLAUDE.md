# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Gyro Republic Weekly Business Review dashboard: Next.js (App Router) + TypeScript, with an admin panel inside the dashboard.
Weeks and config (mapping, locations, formatting) are JSON files behind a `Storage` interface (local `./.data`, or a private GitHub repo via env vars). User accounts live in Postgres (`public.users_wbr`, via `DATABASE_URL`), as does the shared budget. See README.md and PLAN.md.

## Commands

- Dev: `npm run dev` (needs `.env.local`, see `.env.local.example`)
- Tests: `npm test` (vitest, `vmThreads` pool; the default pools fail to register suites on this machine)
- Types: `npm run typecheck`; ported dashboard modules: `npm run check:dashboard`
- Browser checks (dev server running, sample loaded with `npm run sample -- --map`): `npm run e2e:parity`, `npm run e2e:access`

## Structure

- `src/dashboard/*.ts`: one module per tab, originally ported from `reference/index.html`'s script. DOM-string rendering, `// @ts-nocheck`. They read `window.__BOOT__`; do not embed data in them. The reference was the starting point, not a contract: the dashboard may intentionally diverge from it (e.g. product changes to KPI cards, like the single-location Google Rating card). `npm run e2e:parity` compares these modules to the reference, so an intentional change makes it report that card as "different" - that is expected, not a regression. Keep it green only if you want to: mirror the change into the reference, or scope that card out of the check. Keep `npm run check:dashboard` and `npm run typecheck` passing. The Scorecard tab's KPI cards and their origin tabs' cards may diverge. CURRENT standing rule (as of the location-view phase): any change the user asks for is made under the LOCATION-WISE view ONLY - the single-store / location-login renderers in `locviews.ts` (`renderOverviewLoc`, `renderReviews`, `renderTpdLoc`, `renderLoyaltyLoc`, `renderMarketingLoc`, `renderCateringLoc`) - leaving the Scorecard tab and the company/origin tabs unchanged, unless the user explicitly says otherwise. (Earlier phase, now complete: changes were Scorecard-only, built in `scorecard.ts`'s `fillKpis()`; that work stays.) Note the Scorecard does not own its KPI cards - `fillKpis()` clones the live cards from each origin tab at render time, except sections already decoupled with their own builder in `scorecard.ts`. The location-wise view IS an origin for the Scorecard's single-store clones. CURRENT rule: a change to a location tab's KPI cards must stay unique to that tab and must NOT reflect on the Scorecard's KPI cards. Because `fillKpis()` clones location cards into the single-store Scorecard, honour this by decoupling: the Scorecard must not pick up location-view card additions/edits (give the affected Scorecard section its own builder, or strip the added cards from the clone). (This reverses the earlier "should reflect in the Scorecard" note.)
- `src/lib/data/boot.ts`: builds `__BOOT__` per person and week, on the server. All access filtering happens here.
- `src/lib/data/revenue.ts`: applies the admin's dining-option mapping to raw Toast rows. Unmapped options go to the "Unmapped" line and still count in totals.
- `src/lib/workbook/parse.ts`: reads the weekly workbook (runs in the browser and in tests).
- `src/lib/storage`, `src/lib/auth`: storage adapters, scrypt passwords, signed session cookie, access rules. User accounts go through `auth/people.ts` (business rules) over a `PeopleStore` (`auth/peopleStore.ts`): Postgres `users_wbr` in production, an in-memory store in tests. `db/001_create_users_wbr.sql` is the canonical DDL; `npm run migrate:users` copies accounts from an old JSON `config/people.json` into the table (remapping roles). `auth/people.ts` exposes `setPersonPassword` (updates both the scrypt hash and the AES vault copy) - the shared password-setter.
- Roles: five access roles (`kutlerri_admin`, `super_admin`, `corporate_admin`, `franchise_mgr`, `general_mgr`) with capabilities in `auth/roles.ts` (one `canX(role)` helper per capability, plus `assignableRoles`/`canEditUser`). API routes guard with capability requires (`requireManageUsers`, `requireEditBudget`, `requireEditMappings`, `requireEditLocations`, `requireManageData`, `requireViewPasswords` in `auth/request.ts`); the UI hides what a role cannot do but the server re-checks. The parity-guarded `src/dashboard/*` ports still read `BOOT.user.role` as the legacy view tier (`admin`/`client`/`location`); boot.ts maps each role down to a tier via `tierOf` and keeps the real role in `BOOT.user.capRole` for the admin UI. `db/005_migrate_roles_to_five.sql` migrates an existing 3-role table.
- Forgot-password flow: `/forgot` page + `/api/forgot/request|verify` use `auth/resets.ts` (throttles, anti-enumeration, `sha256(code | PASSWORD_VAULT_KEY)` codes) over a `ResetStore` (`auth/resetStore.ts`, Postgres `password_resets`, `db/004_create_password_resets.sql`). Email goes through `src/lib/email/send.ts` (Resend REST, no SDK; dev stub logs to console when `RESEND_API_KEY` is unset) - also the welcome email sent when an admin adds a user.
- `src/components/admin/*`: the five admin screens (Weeks & data, Mapping, Locations, People & access, Formatting).

## Conventions

- Feature branch and PR to `main`; small commits with imperative messages.
- Never hard-code secrets. `.env.local`, `.data/` and `reference/` are git-ignored (business data).
- Email env (optional): `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `WBR <no-reply@kutlerri.ai>`, domain must be Resend-verified) turn on the welcome and reset emails. Without `RESEND_API_KEY` the app runs fine and logs emails to the console. Reset codes are peppered with `PASSWORD_VAULT_KEY` (or `SESSION_SECRET`).
- House style in the UI: no em dashes (use "-"), negative variances in brackets like (11.2%), first table column left aligned and the rest centered, toggles on the right, light mode only.
- Every mutating API call needs the `X-Requested-With: gwbr` header and an admin session (`requireAdmin`).
- The old dining-option mapping from `index.html` is NOT a default; it only exists as a test fixture (`tests/helpers/fixtureMapping.ts`).
- Ask before adding dependencies or restructuring.
