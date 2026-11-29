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
