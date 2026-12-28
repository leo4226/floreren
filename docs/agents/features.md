# How some features work

Rules per feature that the code alone does not tell you. Read the part you are about to change.

## Instant start-up (device cache)

`store/deviceCache.ts` keeps the last-loaded household data on the device (localStorage, keyed per account + household from the token): the store's boot data (`me`, users, locations, maps, plants) and each map's `useMapData` payload. The app draws that copy at once and refreshes it quietly (`load({ quiet: true })`, `isStale`). It is wiped on sign-out, on a 401 and in `resetForNewSession`. **When a cached shape changes incompatibly, bump `VERSION` in `deviceCache.ts`.** Don't add data to it that a viewer of this device must not see after signing out without going through `clearToken()`.

## Weather and photos never hold a page up

- **Weather** (`services/environment.py`, `services/weather_forecast.py`): one shared fetch per source, a 5 s timeout, and a 2-minute backoff after a failure. Rain and temperature are served from memory at once and refreshed in the background once older than 50 min (stale is fine for care advice). The per-map forecast is refreshed ahead the same way but **never served as fresh once expired**: warnings may only lean on a current forecast (`get_usable_forecast_days`). Map routers run the three lookups together (`_care_context` in `routers/maps.py`).
- **Photos**: uploads store a ~480 px JPEG beside the original (`services/thumbnails.py`); `plant_photos.thumb_url` and `plants.photo_thumb_path` (migration 0083) hold it, NULL meaning "use the original". Anything that changes `plants.photo_path` must keep `photo_thumb_path` in step (`_sync_thumbnail` in `routers/plant_photos.py`). Photo and thumbnail keys are unique and never rewritten, so they are stored with a one-year immutable `Cache-Control`; never pass that header for a key that gets overwritten. Older photos get thumbnails from the admin job "Make photo thumbnails".

## Calendar and agenda feed

- **Weather tasks sync per household.** Opening the calendar calls `sync_ephemeral_schedules(db, household_id)`; only the notification cron runs it for everyone. Forecasts are read per map before the transaction opens, and unchanged tasks are not rewritten. A weather task that was done or skipped today stays that way.
- **The Month view shows late work once, on today** (`late_today` on `/calendar/events`); later rounds count from today and past days hold only what was done. View, filter and day live in the URL. Done and skipped jobs can be undone from the notice; a skipped weather task can't.
- **The ICS feed is cached in-process and dropped on every successful write by a household member** (`FeedInvalidationMiddleware` in `main.py`), so finished care is gone at the next poll. How often Outlook, Google or Apple poll is up to them.
- **The direct Outlook link does not wait for polling** (`routers/outlook.py`, `services/outlook_sync.py`, `services/outlook_graph.py`, migration 0087). A member signs in with Microsoft once; Floreren then keeps its own "Floreren" calendar in their Outlook equal to the plan, one way, and never touches another calendar.
  - Every successful write by a household member triggers a sync about 2 s later. The digest cron and an app start sync everyone, for a new day, weather or a sync cut off by a deploy. Code that changes care outside a member's request must call `forget_household_feeds` and `outlook_sync.household_changed` itself (see `_generate_thresholds_deferred`).
  - It uses the feed's projection and texts (`_project_events`, `event_text`), compares with `outlook_events` and sends only differences. A create is written down with its transaction id before it is sent, so a lost answer never doubles an event. Never hold a DB connection while waiting for Microsoft.
  - The refresh token is stored encrypted with a key derived from `JWT_SECRET`; a new `JWT_SECRET` means every member reconnects.
  - Off, and hidden in the UI, unless `OUTLOOK_CLIENT_ID` and `OUTLOOK_CLIENT_SECRET` are set on Fly. Setup: `docs/outlook-setup.md`.

## Integrations (LAveren)

Leon's local dashboard, LAveren, reads Floreren through `/api/integrations/*` (`routers/integrations.py`):
- a JSON snapshot of one household: care due, activity, photos, plants, maps with biodiversity scores, and weather, each with a deep link
- per-map SVG thumbnails
- one write: `POST /care/done`

The contract, the stdlib client (`floreren_sync.py`) and the brief for LAveren's own agent are in `integrations/laveren/`.

- **Auth is its own token, not a login.** `integration_tokens` (migration 0082) stores only the SHA-256 of a `flo_…` token. Owners and editors make and revoke them in Settings → App. The tokens work on `/api/integrations/*` only; `get_current_account` never accepts them. Each token is bound to the account's `session_version`, so a password change retires it.
- **Scopes are fixed at creation.** `read` covers the snapshot and thumbnails. `care` adds `care/done`, which reuses `routers.care.mark_care_done` as the token's account and stops working if that account becomes a viewer. A wider scope means a new token. Never widen an existing one.
- **Cheap and cached.** No LLM, R2 or PlantNet calls. Weather comes from the shared 1-hour Open-Meteo cache and biodiversity from `garden_biodiversity.compute_for_map`. Both fail soft to `null`. Responses are cached in-process for 15 min per token with ETags, so a polling dashboard doesn't keep Neon awake. `care/done` drops the household's cached entries. Add new fields only if they stay cheap, and bump `schema_version` only for breaking changes.

## Jaarquiz (quiz.floreren.app)

The page is served twice from the same file: at `quiz.floreren.app` by its own Vercel project `jaarquiz` (root directory `frontend/public/jaarquiz`, with its own `vercel.json`, which passes only `/api/jaarquiz` on), and at `floreren.app/jaarquiz` by the app. Keep the second: voters' tokens and hosts' quiz lists live per address in the browser, and `#beheer` needs the admin login of floreren.app. Links made in `#beheer` point to quiz.floreren.app.

A standalone ranking quiz for Leon's group of friends, not part of the plant app. One static page (`frontend/public/jaarquiz/index.html`, Dutch only, no third-party scripts because it shares the origin and so the admin's token) and `routers/jaarquiz.py` (migration 0084). Names, photos and questions are config in the database, never in this public repo; Leon loads them at `/jaarquiz#beheer` with his admin login. Participants use `/jaarquiz#<invite code>`, claim a name once and get a token whose hash is stored. Answers stay private; after the reveal only averages are served. `/jaarquiz#presenteer` (admin) is a slideshow for the quiz night: places revealed 10→1 per question, a synthesized drumroll and canvas confetti for #1, then awards.

**Anyone can host their own quiz** (migration 0086), without an account: `/jaarquiz#nieuw` takes pasted names and questions (one per line, `vraag | boven | onder` for end labels, or JSON) and leads to the host page `#host/<secret>` (only the secret's hash is stored; the browser remembers its quizzes on `/jaarquiz`). The host plays along through the normal invite link. The host page shows progress, **never results**: `POST /host/close` closes voting and is the only host route that returns them, so the host sees the scores with the room while presenting. Leon's quiz stays row id 1 and `#beheer`; hosted rows take the ids after it. Creation is rate-limited per IP, capped at 300 KB per quiz and 2,000 live quizzes, and a hosted quiz expires 90 days after its last host action (swept lazily on the next creation, no timer). Hosted questions always rank the quiz's own people (custom `options` lists give 422 `people_only`; they stay an admin JSON feature), and the create form has a "Geef me inspiratie" button that fills in questions from a built-in bank (no LLM). The secret bonus and Paloma Blanca are admin-only.

## Error icon

- **`frontend/public/icons/error-plant.svg`** — custom error icon (burning plant in terracotta pot with flames and smoke). Used by `ErrorBoundary.tsx` as fallback when a page crashes.
- Registered in `manifest.json` for offline/icon consistency.
- Replaces the old plain 🌱 emoji that showed on error pages.

## Bulk archive (Plants page)

- **Select mode** on `/plants`: toggle with "Selecteer" button in header (desktop & mobile).
- Checkboxes appear on each PlantCard; selected cards get a visible outline.
- Floating bottom bar shows count, "Annuleren" and "Archiveer (N)" buttons.
- **Backend**: `POST /api/plants/bulk-archive` with `{ plant_ids: number[] }` body. Soft-deletes (`is_active = false`).
- **Route order critical**: the lettered path `bulk-archive` MUST be defined **before** `{plant_id}` in `backend/routers/plants.py`, or FastAPI matches the param route and returns 405.
- Frontend: `api.client.ts` → `bulkArchive()`, `useFloreren.ts` → `bulkArchivePlants()`, `Plants.tsx` → select mode + floating bar.
