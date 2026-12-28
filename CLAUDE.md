# Floreren — Plant Care PWA

Mobile-first PWA for Leon & Lisbeth (Amsterdam) to track plants, log care, and visualise their garden and indoor spaces. Built to eventually support other users with their own gardens.

**Agents: read `docs/agents/how-we-work.md` before your first change.** It is short. It covers how a change ships (a green PR auto-merges and deploys), what to ask Leon about first, and how parallel agents claim work and use worktrees.

## Read before you touch it

| Changing… | Read first |
|---|---|
| Any screen (which files make it up) | `docs/agents/code-map.md` |
| Maps, layout editor, sun, shadow | `docs/agents/maps.md` |
| Calendar, ICS feed, Outlook, weather, photos, device cache, the Laveren feed, Jaarquiz, bulk archive | `docs/agents/features.md` |
| Sign-in, sessions, roles, account deletion, pushes | `docs/agents/accounts.md` |
| Plant identification, the photo worker, its tunnel | `docs/agents/bioclip.md` |
| Fly, Vercel, Neon, DNS, secrets, anything on a timer | `docs/agents/deployment.md` |

## Dev

All commands run from the repo root:

```
npm run dev          # starts both frontend (port 5173) and backend (port 1415)
npm run dev:frontend
npm run dev:backend
```

**Check your work with `.claude/skills/verify/SKILL.md`** before you open a PR: a green PR is live.

**Frontend verification must run `npm run build` (Vite/rolldown), not just `tsc`.** `tsc` is lenient about JSX nesting (e.g. an unbalanced `</div>`) that Vite's rolldown parser rejects, so `tsc` can pass while the production build — and the Vercel deploy — fails. CI runs the build as the `Frontend · tsc + build` check; reproduce locally with `cd frontend && npm run build`.

## Stack

| Layer | Tech |
|---|---|
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS |
| State | Zustand — `useFloreren` (FlorerStore) |
| Backend | FastAPI + Python + asyncpg (Neon PostgreSQL) |
| PWA | vite-plugin-pwa |

### Page changes

All pages share one scroll container (`<main>` in `App.tsx`). `useScrollMemory` opens a new page at the top and returns to the old position on "back". A list page keeps its search and filters in the URL so "back" finds the same list (`usePlantFilters`).

### Database

- **Postgres only** — SQLite was dropped; the backend requires `DATABASE_URL` (asyncpg) even for local dev. Set in `backend/.env`. Leftover `backend/*.db` SQLite files are unused.
- **Neon branches**: prod (Fly `DATABASE_URL` secret) uses the `production` branch (`ep-weathered-lake-al5q450z`); local dev uses the `dev` branch (`ep-crimson-darkness-alvzvh16`, created 2026-06-10 as a copy of production). Refresh dev data via "Reset from parent" in the Neon console. Alembic migrations reach **both** branches without anyone running them by hand: prod at every Fly deploy, dev via `.github/workflows/dev-migrate.yml` on every push to master that touches `backend/alembic/**`. That workflow also has a "Run workflow" button (`workflow_dispatch`) for the rare manual catch-up. **Only Leon can press it** — an agent's GitHub token has no `actions: write`, so `POST /actions/workflows/{id}/dispatches` returns `403 Resource not accessible by integration`. An agent that needs dev migrated outside the automatic path asks Leon to press the button; it cannot do it itself, and it does not get the credential instead — `DEV_DATABASE_URL` lives only in GitHub Actions. The workflow refuses to run unless the URL is the known dev endpoint. Never point `backend/.env` at the production branch.
- Routers use the legacy aiosqlite-style call surface via `services/db_adapter.py` (`DbAdapter`), which converts `?` placeholders to `$N`. **asyncpg is strict about parameter types**: pass `datetime`/`date` objects (naive UTC for `TIMESTAMP` columns), never `.isoformat()` strings, and `int` for INTEGER columns — strings/floats raise `DataError` at runtime (see #142).
- **Never hold a connection while waiting for something outside** (AI, the photo worker, R2, geocoding). Wrap the call in `async with without_connection(db):` (`services/db_adapter.py`): the pool has ten connections, and a handful of slow scans used to stall the app for everyone. Storage uploads also go through `run_in_threadpool`: boto3 blocks the event loop.
- Schema migrations: Alembic (`backend/alembic/`); prod runs `alembic upgrade head` on every Fly deploy.

## Project structure

**Which files make up a screen: `docs/agents/code-map.md`**, by menu, with components, routers and services. The outline:

```
Floreren/
  frontend/src/
    pages/          # route-level components
    components/
      map/          # map view (read-only garden/indoor display)
      editor/       # layout editor (draw zones, rooms, walls)
      sheets/       # bottom sheet panels
      sun/          # sun position + heatmap overlays
    store/          # useFloreren.ts (Zustand)
    utils/          # coordinate math, sun calc, shadow geometry
    hooks/
  backend/
    routers/        # FastAPI route modules
    services/       # business logic (species_knowledge, garden_log, db_adapter, …)
    database/       # asyncpg pool + db_dep FastAPI dependency
    alembic/        # schema migrations
    models.py       # Pydantic response models
    main.py
```

## Routes

| Path | Page |
|---|---|
| `/maps` | Map list |
| `/maps/:id/edit-layout` | Layout editor |
| `/map/:slug` | Garden/indoor map view |
| `/dashboard` | Daily care overview |
| `/plants` | Plant list |
| `/calendar` | Planning calendar |
| `/settings` | Settings |

## Rules that bite outside their own area

- **Device cache:** when a cached shape changes incompatibly, bump `VERSION` in `store/deviceCache.ts`.
- **A real address or location never goes into code, tests or docs:** the repo is public. Use 52.3731°N 4.8926°E.
- **Routes:** a fixed path such as `bulk-archive` goes before `{plant_id}` in the router, or FastAPI returns 405.
- **`/health` never touches the database,** and a new timer that does wakes Neon and costs quota.
- **Care changed outside a member's request:** call `forget_household_feeds` and `outlook_sync.household_changed` yourself.
- **A viewer's own settings** use `get_current_account`, not `require_editor`.

## Languages (NL/EN)

The app is fully bilingual Dutch/English; `accounts.language` ('nl'|'en') drives the UI. Rules for **every** user-facing feature (2026-07 language audit — a big NL/EN-mixing cleanup — is the origin of all of these):

- **Frontend strings go through the typed catalog** — `useT()` + `src/i18n/{translations,en,nl}.ts`. The `Translations` type forces en/nl parity. Never hardcode user-facing text in JSX: CI runs an i18n guard (`npm run lint:i18n`, `frontend/eslint.i18n.config.js`). Pre-existing offenders are baselined in that config's ignore list — when you touch a baselined file, translate its strings and remove it from the list; the list must only shrink.
- **Backend never invents Dutch sentences.** User-facing `HTTPException` details must be localized to the request's `?lang=` (see `_msg()` in `routers/plant_id.py`); long-term prefer machine-readable error codes translated client-side. The frontend must branch on HTTP status (the api client attaches `.status` to thrown errors), never on message text.
- **Bilingual data is written bilingual.** Species/content columns come in `*_nl`/`*_en` pairs; LLM generation must always produce both languages in one call. Never cross-fill languages silently at read time — generate the missing language instead, and only persist genuinely bilingual pairs (see `get_species_fun_fact`).
- **Language flows explicitly**: `/plants/identify` and `/plants/identify/commit` take `?lang=`; commit returns localized `name_suggested` (`name_nl_suggested` is deprecated). The public share page (`/s/{token}`) renders in the **sharer's** account language.
- **Place names are endonyms** (reverse geocode without `accept-language`): one stored `place_name` serves both languages.
- **A plant shows its owner's name for it, with the species below** (`plantDisplayName` / `plantSpeciesLine` in `utils/plantDisplayName.ts`). A name that is only the species' own name is translated. Where outsiders look (the atlas), use `plantSpeciesName`: a nickname stays private.
- **Verify new UI in English too.** Development is Dutch-first, so English-mode bugs are invisible unless you flip your account language to `en` and click through the feature once.

## Agent skills

Matt Pocock's engineering + productivity skills are installed globally
(`~/.claude/skills/`). `docs/agents/how-we-work.md` §7 maps each skill to a workflow
step; the three configs below tell those skills Floreren's specifics.

### Issue tracker

Issues live in GitHub Issues (`leo4226/floreren`). See `docs/agents/issue-tracker.md`.

### Triage labels

`needs-triage`, `needs-info`, `ready`, `needs-plan`, `wontfix`, plus `difficulty: …` and the `in-progress` claim. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — `CONTEXT.md` (glossary) at repo root; ADRs/specs archived in
`docs/archive/`, active plans & designs in `docs/plans/` (there is no `docs/adr/`). See
`docs/agents/domain.md`.
