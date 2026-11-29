# GTM Engine

Clickable prototype of the GTM Engine: four engines, one self-updating CRM, one Brain, and Ask on every screen.
Built from the "GTM Engine: Key Screens v0.1" design. All companies, people and numbers are synthetic.

## Run

```bash
npm install
npm run dev
```

`npm run build` type-checks and builds to `dist/`.

## Structure

- `src/styles/tokens.css`: design tokens (colors, fonts, radii) as CSS variables. `base.css` holds shared classes (`.card`, `.btn`, `.tag`, `.table`, ...).
- `src/components/`: shared UI (`Button`, `Tag`, `SectionCard`, `KpiCard`, `StatTile`, `Grid`, `SourceBar`, `PageHeader`).
- `src/layout/`: `AppShell` (sidebar, top bar, Ask panel). Pages wrap themselves in `AppShell` and pass the persona and Ask content. `useAsk()` opens Ask from page content.
- `src/pages/`: one file per screen. `src/routes.ts` lists every route.

## Status

Built: Start, the five role Homes (manager, campaigns, content, seller, leadership), Inbox.
Placeholder routes: Outbound (campaigns, detail, prospects), Inbound, Content Studio, Referrals, CRM (accounts, record, deals), Brain, Admin.
