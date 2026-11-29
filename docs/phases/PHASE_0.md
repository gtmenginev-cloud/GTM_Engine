# Phase 0: Foundations — plan

Per `CLAUDE.md`: plan first, then build, then report (report is at the bottom once done).

## Starting point

The repo held a Vite + React Router clickable prototype (PR #1) built from the Key Screens mockups. `ARCHITECTURE.md` specifies Next.js App Router, so Phase 0 moves that work into Next.js (this follows the docs; it is not a deviation).

## Files and why

| Path | Why |
| --- | --- |
| `package.json`, `tsconfig.json`, `next.config.ts` | Next.js 16 App Router, TypeScript strict; Vite removed |
| `app/layout.tsx`, `app/globals.css` | Root layout, fonts, design tokens (`styles/tokens.css`, `styles/base.css` ported) |
| `app/(auth)/login`, `app/auth/callback`, `app/auth/signout` | Google sign-in via Supabase Auth; callback rejects non-`indexnine.com` emails server-side |
| `proxy.ts` | Next 16 Proxy (was middleware): refreshes the Supabase session and sends signed-out users to `/login` |
| `app/(app)/...` | App shell (sidebar, top bar, Ask) and one route per screen; `/home` routes to the role's Home |
| `components/`, `components/shell/` | Ported shared UI (`Button`, `Tag`, `KpiCard`, `SectionCard`, ...) and the shell |
| `lib/db/` | Supabase clients: server (cookies), browser, admin (service role, server only) |
| `lib/auth/` | `getSession()`, roles, `homeForRoles()`, permission helpers, allowed-domain check |
| `lib/pipeline/events.ts` | Append-only `events` writer |
| `supabase/config.toml` | Local Supabase stack config (Google provider) |
| `supabase/migrations/*.sql` | Every table in `DATA_MODEL.md`, RLS on every table, role helper functions, domain trigger on `auth.users`, append-only `events` |
| `supabase/seed/` | MOCK: deterministic synthetic generator (fixed seed) → `supabase/seed.sql` |
| `tests/rls.test.sql` + `scripts/test-rls.sh` | Proves a `seller` cannot read cost data or other sellers' deals |
| `docs/DECISIONS.md` | New small decisions recorded |

## Acceptance (from BUILD_PLAN.md)

- `npm run dev` starts; Google sign-in with indexnine.com works; other domains rejected
- `campaigns` role lands on Campaign Home; `manager` on Manager Home
- Seed creates ~300 synthetic accounts, every row `is_synthetic = true`
- RLS: seller cannot read cost data or other sellers' deals (tested)
- Kill switch toggles and is written to `events`

---

# Phase 0 report

## What was built
- Next.js 16 App Router app (TypeScript strict); the Vite prototype screens ported into it.
- Supabase schema: 47 tables from `DATA_MODEL.md` (`supabase/migrations/20261130000100_schema.sql`), RLS on every table with role helpers (`…0200_auth_rls.sql`), lifecycle triggers for deal stage, billing and reply classification (`…0300_lifecycle.sql`).
- Auth: Google via Supabase; non-`indexnine.com` rejected by the callback and by an `auth.users` trigger; `proxy.ts` session refresh; role-based Home routing; `/no-access` for users without a role; `grant-role` CLI.
- App shell: sidebar with live Inbox and Brain-alert counts, admin-only spend widget, top bar with offer scope from the `offers` table, search, Ask, kill switch (confirm dialog, banner, toast), person menu with sign-out.
- MOCK synthetic seed: 301 accounts (all `is_synthetic`), 1,339 people, signals, locks, billing, 6 campaigns, 6 recipes, stale and conflicted proof, wave 1 and 2 KPI baseline.

## How to verify
```bash
npm run db:start && npm run db:dev-users
npm run test:rls                       # 20 PASS lines
npm run dev                            # in another terminal
npx tsx scripts/smoke/ui-phase0.ts     # browser: role homes, kill switch, cost visibility
npm run typecheck && npm run build
```

## Mocked
- Seed data (`MOCK:` in `supabase/seed/generate.ts`). Billing records are synthetic.
- The role Home screens other than routing are still the static prototype content; Manager and Campaign Homes get real data in Phase 3 (KPI panel) — marked here, not hidden.
- Ask panel shows static content (basic Ask is Phase 3).

## Known issues
- Google sign-in itself is **not verified**: no Google OAuth client is configured in this environment. The domain checks are verified at the database level (`tests/rls.test.sql` #8) and in code (`app/auth/callback/route.ts`).
- The hosted Supabase project in `.env` has not had migrations pushed (needs `supabase link` with a database password or access token).

## Acceptance
| Criterion | Result |
| --- | --- |
| `npm run dev` starts | PASS |
| Sign-in with an indexnine.com Google account works | NOT VERIFIED (needs Google OAuth client); dev sign-in PASS |
| Other domains are rejected | PASS (DB trigger test; callback check in code) |
| `campaigns` lands on Campaign Home; `manager` on Manager Home | PASS (browser smoke) |
| Seed creates about 300 synthetic accounts, all `is_synthetic = true` | PASS (301) |
| RLS: a seller cannot read cost data or other sellers' deals (tested) | PASS (`npm run test:rls`) |
| Kill switch toggles and is written to `events` | PASS (RLS test #6 and browser smoke) |
