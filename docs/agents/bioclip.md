# BioCLIP: plant identification

Read this before touching identification, the photo worker, anchors, or the tunnel that reaches it.

## BioCLIP Worker

Runs **natively on Windows** (Leon's desktop, AMD Ryzen 7 5800X, RTX 2070, 16 GB), bound to **`127.0.0.1:8001`** (loopback only — cloudflared reaches it via localhost) — no WSL. Health: `GET /health` → `{"status":"ok","model_loaded":true,"embeddings_loaded":true,"device":"cuda"}` (health is unauthenticated).

**Auth:** `/identify`, `/embed-image`, `/embed-text` and `/coverage` require the `X-Worker-Token` header to match the worker's `BIOCLIP_WORKER_TOKEN` env var (set as a persistent user env var via `setx`, inherited by the scheduled task; mirrors the Fly secret of the same name). If `BIOCLIP_WORKER_TOKEN` is unset on the worker, auth is disabled (dev fallback). GPU inference is serialized behind an async lock and runs in a threadpool so health checks stay responsive.

The Fly backend offloads plant identification to this worker via `BIOCLIP_WORKER_URL`. When the env var is set (production), `main.py` skips local BioCLIP preloading — the backend image does not include torch/open_clip.

**Catalog sync (#866).** The reference set (`backend/data/bioclip/species_embeddings.npy`) is no longer only rebuilt by a manual `scripts/precompute_embeddings.py` run. `plant_species.embedded_at IS NULL` marks a species as queued (new rows — e.g. a species first seen through a PlantNet correction — start that way), and `services/bioclip_catalog_sync.py` pushes the queue to the worker's `POST /embed-text`, which appends to the live matrix and persists it atomically. It runs on every identify commit, every `BIOCLIP_SYNC_INTERVAL_S` from `main.py`, and on demand via `POST /admin-panel/bioclip/sync`; the periodic pass also diffs against `/coverage` and re-queues anything the worker lost. Full-catalog rebuilds (prompt changes, model swaps) are still the batch script's job.

**User-confirmed anchors (#866).** `user_confirmed_embeddings` holds real photos labelled by their owner; `_blend_scores` matches new photos against them image-to-image, strongly enough to rescue a species the text ranking missed. `services/user_refs.py` is the single write path: `/identify/commit` and every journal photo of a species-linked plant (the embedding the photo sanity-check already computes) go through `add_anchor`, which dedupes near-identical photos (cosine ≥ 0.98) and caps a species at 20 anchors, evicting the oldest. Anchors are retracted when the photo is deleted or the plant is re-identified as something else — a stale anchor keeps pulling future photos towards a label the user rejected. Note the identify read path caches anchors for 5 minutes, so a retraction takes effect within that window.

**Identify telemetry (#866).** `identify_log` records what the engine led with (`top_species_id`/`top_confidence`) and, once `/identify/commit` runs with the `identify_id` the identify response returned, what the user actually kept (`chosen_species_id`/`chosen_source`/`committed_at`). `GET /admin-panel/growth-metrics` rolls that into `identify_outcomes`: accepted vs missed BioCLIP identifies, the miss rate, and the species users had to reach past BioCLIP to find — the ranked list of what the catalog still lacks.

**Runtime / startup** (migrated WSL → Windows-native 2026-06-07):

| Item | Detail |
|---|---|
| Python env | uv-managed venv `backend\.venv` on **Python 3.12** (Win Python 3.14 has no torch wheels) |
| Key deps | `torch 2.6.0+cu124` + torchvision, `open-clip-torch`, fastapi, uvicorn, **`python-multipart`** (required by the `UploadFile` endpoints) |
| Launcher | `C:\Users\leon_\Scripts\start-floreren-workers.ps1` — `Start-Process` on the venv python, hidden, port 8001 |
| Autostart | scheduled task **"Floreren Workers"** (AtLogon + AtStartup); (re)register via `C:\Users\leon_\Scripts\register-task.ps1` **elevated** (AtStartup needs admin) |
| Worker log | `C:\Users\leon_\Scripts\bioclip-worker.log` (+ `.err`) |

## Cloudflare Tunnel (bioclip.floreren.app)

Permanent named tunnel exposing the BioCLIP worker securely to the internet. Setup:

| Component | Detail |
|---|---|
| Tunnel name | `bioclip-worker` |
| Tunnel ID | `d3e07eaa-19d7-43a7-9314-5526adb16173` |
| Domain | `bioclip.floreren.app` |
| DNS | CNAME → `d3e07eaa-19d7-43a7-9314-5526adb16173.cfargotunnel.com` (proxied) |
| Service | Windows service `Cloudflared` — auto-starts at boot |
| Config path | `C:\Windows\System32\config\systemprofile\.cloudflared\config.yml` |
| Ingress | `bioclip.floreren.app` → `http://localhost:8001`, default → 404 |

**Config file** (`config.yml`):
```yaml
tunnel: d3e07eaa-19d7-43a7-9314-5526adb16173
credentials-file: C:\Windows\System32\config\systemprofile\.cloudflared\d3e07eaa-19d7-43a7-9314-5526adb16173.json

ingress:
  - hostname: bioclip.floreren.app
    service: http://localhost:8001
  - service: http_status:404
```

**Windows service management:**
```cmd
sc query Cloudflared       # check status
sc stop Cloudflared        # stop
sc start Cloudflared       # start
taskkill /F /IM cloudflared.exe   # force kill if hung
```

**Tunnel lifecycle** (if re-creating from scratch):
```cmd
cloudflared tunnel login                  # one-time: browser auth, saves cert.pem
cloudflared tunnel create bioclip-worker  # creates credentials JSON
cloudflared tunnel route dns bioclip-worker bioclip.floreren.app
cloudflared service install               # registers as Windows service
```

Credentials (`cert.pem`, `config.yml`, `<tunnel-id>.json`) must live in BOTH:
- `%USERPROFILE%\.cloudflared\` (for `cloudflared tunnel` CLI commands)
- `C:\Windows\System32\config\systemprofile\.cloudflared\` (for the `LocalSystem` service)
