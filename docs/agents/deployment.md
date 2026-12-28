# Deployment and running services

Read this before touching Fly, Vercel, Neon, DNS, secrets, or anything that polls on a timer. Changing deploy, secret
or infrastructure config needs Leon's yes first (`how-we-work.md` §2).

**Stack:** frontend → **Vercel** (`floreren.app`), backend → **Fly.io** (`api.floreren.app`). Cloudflare is **DNS + the bioclip tunnel only** — there is **no Cloudflare Workers/Pages** build for this repo. (If a "Workers Builds" check ever reappears on a PR, a Cloudflare Git integration got reconnected by accident — disconnect it in Cloudflare → Workers & Pages, don't add a wrangler config.)

## Backend — Fly.io

App: `floreren-api`, region `fra` (moved from `ams` on 2026-12-27: Fly closes Amsterdam in 2027; Neon is in Frankfurt too), `shared-cpu-1x` / 256 MB. Neon Postgres (connection string in Fly secrets). Release command runs `alembic upgrade head` on every deploy.

```bash
# Set a secret (auto-restarts machines)
flyctl secrets set KEY=value -a floreren-api --remote-only

# Deploy (builds Docker image, rolls new machines)
flyctl deploy -a floreren-api --remote-only

# Liveness — is the process serving? (no DB; this is what Fly's check polls)
curl https://floreren-api.fly.dev/health

# Readiness — can it reach Neon? 503 + {"database":"unavailable"} when not
curl https://floreren-api.fly.dev/health/ready
```

Fly binary: `~/.fly/bin/flyctl` (export PATH). Never use `--local-only` — always `--remote-only`.

**Liveness must never touch the database.** It used to run `SELECT 1`, which
made a Neon outage a total outage: the check failed, Fly pulled the machine
from rotation, and the edge returned an empty 503 with no CORS headers — so the
browser blamed CORS and the real cause was invisible. A restart cannot fix an
unreachable database. Use `/health/ready` for that, and read it as a report,
not as rotation input.

## Neon compute — what actually burns it

Neon bills **compute-time**, not queries, and suspends only while **no
connection is open**. Two things used to guarantee it never suspended, and
together they exhausted a month's quota in about 4½ idle days (2026-09-18):

| cause | effect |
|---|---|
| `create_pool(min_size=1)` | one connection held open forever |
| `/health` running `SELECT 1` | a query every 30s, round the clock |

Both are fixed (`min_size=0`, DB-free liveness). `min_machines_running = 1`
stays as it is — it is there so in-process admin jobs are not killed mid-run,
and with an idle pool a running machine now costs Neon nothing. When adding
anything that polls on a timer, remember it wakes Neon for minutes, not
milliseconds: `BIOCLIP_SYNC_INTERVAL_S` (6h) and the digest cron are the only
periodic DB touches left.

Key Fly secrets:
| Secret | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string |
| `JWT_SECRET` | JWT signing key |
| `BIOCLIP_WORKER_URL` | `https://bioclip.floreren.app` — remote GPU worker |
| `BIOCLIP_WORKER_TOKEN` | Shared secret sent as `X-Worker-Token`; the worker rejects `/identify`, `/embed-image`, `/embed-text` and `/coverage` without it. Must match the Windows worker's env var of the same name. |
| `BIOCLIP_SYNC_INTERVAL_S` | Catalog-sync loop interval (default `21600` = 6h; `0` disables). |
| `NOUS_API_KEY` | LLM calls (care thresholds, species, icon generation) via Nous Portal. Models are pinned to dated builds in `backend/llm_config.py` — DeepSeek V4 Pro `-0813` for general calls, Flash for phenology/fun facts — and overridable per environment via `LLM_MODEL` etc. A bare id like `deepseek-v4-pro` is *not* "latest"; the gateway resolves it to a fixed older snapshot, so pin the date. |
| `RESEND_API_KEY` | Transactional email |
| `PLANTNET_API_KEY` | PlantNet fallback identification |
| `R2_*` | Cloudflare R2 for image uploads |

## Frontend — Vercel

```bash
cd frontend
npx vercel deploy --prod --yes           # deploys production build
npx vercel alias <deploy-url> floreren.app  # point domain to new deploy
```

## DNS

`floreren.app` on Cloudflare (NS: `emerie.ns.cloudflare.com`, `garrett.ns.cloudflare.com`). Apex → Vercel. `api.floreren.app` → Fly. `bioclip.floreren.app` → Cloudflare Tunnel (CNAME proxied).
