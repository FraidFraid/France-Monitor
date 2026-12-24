# Deployment

Operational reference: who runs what in production, how the single API router works, how tasks are scheduled, and the local dev commands.

Since 2026-09-28 the production runs on **one Oracle Cloud "Always Free" VM (Paris region) behind Cloudflare**, for 0 €/month. The step-by-step procedure (accounts, secrets, backup, rollback) is `docs/deployment-oracle.md` (in French). The previous Vercel + Railway + Render topology is described in `docs/audit-2026-09-infrastructure.md` and `docs/runbook-passage-hobby.md`, both kept as history.

## 0. Topology: who does what

```
Browser (every visitor)
  ├─ HTTPS / WSS → Cloudflare (DNS, CDN, TLS, cache) → the VM
  └─ HTTPS       → public APIs called directly (Hub'Eau, ODRE, geo.api.gouv.fr,
                   api-adresse/BAN, data.gouv.fr, NOAA SWPC, map tiles, NASA GIBS…)

VM `francemonitor` (Oracle Cloud Always Free, Ubuntu 24.04 aarch64)
  ├─ Caddy: TLS, security headers, static files from dist/, reverse proxy.
  │         Direct connections that do not come from Cloudflare are refused.
  ├─ fm-api    (127.0.0.1:3000): Node HTTP server `server/prod/http-server.mjs`,
  │            every /api/* route + background collectors (traffic, environment,
  │            sovereignty, outages, anticipation)
  ├─ fm-relay  (127.0.0.1:8090, public path /relay): AIS WebSocket relay (`ais-relay.js`)
  ├─ fm-radar  (127.0.0.1:8091, public path /radar): Météo-France radar worker
  │            (`services/radar-worker/`, Python)
  ├─ systemd timers: see §2
  └─ local disk: score history, situation notes, shared brief, anticipation
     register, archives, database backups

Neon Postgres (EU): feeds, news_items (90-day retention), news_events
Upstash Redis: response cache, locks, rate limiting
Groq (US): LLM arbitration of ambiguous press articles, summaries, national brief

GitHub Actions (public repo)
  ├─ ci.yml: lint, typecheck, tests, build, radar-worker tests, generated-files check (§5)
  ├─ deploy-vm.yml: on every push to `main`, builds and deploys a release to the VM
  │                 (health check, automatic rollback, 5 releases kept)
  ├─ smoke.yml: daily production smoke test (API routes, radar worker, AIS relay)
  ├─ backup-score-history.yml, archive-protests.yml: off-VM copies of what the VM records
  └─ radar-refresh.yml: best-effort safety net only
```

One-line summary: **one VM serves the site, the API, the AIS relay and the radar worker; Cloudflare sits in front; Neon and Upstash store; GitHub Actions deploys and keeps off-VM copies.**

## 1. The single API router

France Monitor has about 100 API routes, all served by one router. The layout dates from the Vercel period (a 12-function limit), and the production server keeps it: `server/prod/http-server.mjs` loads the same router and the same three dedicated files.

Only 4 files sit directly under `api/`:

- `api/index.js` — the router entry (Vercel-style). Every other route lives under `api/_handlers/**`.
- `api/ingest/news.ts` — needs its own 300s `maxDuration`, kept as a dedicated function.
- `api/fuel-price-series-refresh.js` — daily cron target.
- `api/sentinel-ndwi.ts` — kept dedicated (large POST body handling).

On the VM, Caddy forwards `/api/*` to the Node server, which calls `dispatch()` from `api/_utils/dispatch.js` (`vercel.json` is still in the repository and is checked by the router test, but nothing is deployed to Vercel any more). `dispatch()`:

1. Resolves the route from the URL or the `__fmroute` hint against the generated table `api/_routes.js` (`ROUTES` + a small `ALIASES` map for renamed legacy paths).
2. Lazily imports the matching handler in `api/_handlers/`.
3. Runs it. Two handler styles coexist and both work unmodified:
   - **Node style** `(req, res)` using the familiar Vercel helpers (`req.query`, `res.status().json()`) — called as-is.
   - **"Edge" style** `Request → Response` (marked with `export const config = { runtime: 'edge' }`) — historically written for Vercel's Edge runtime. Since Vercel is deprecating Edge, these now run on the **Node runtime** too; `dispatch()` adapts the incoming `IncomingMessage` into a `Request` and the returned `Response` back into a `ServerResponse`, so the handlers written this way (`rss`, `rss-proxy`, `oil-proxy`, `fuel-prices-proxy`, `intelligence/v1/*` ×3) did not need rewriting (`threats`, `exposure` and `json-proxy` were retired with the old cyber dashboard in the Souveraineté lot).

`api/_routes.js` is **generated** — never edit it by hand:

```bash
npm run generate:api-routes
```

`tests/api-router.test.ts` fails the build if the checked-in file is stale or if a new file appears directly under `api/`.

### Adding a new endpoint

1. Create the handler in `api/_handlers/<path>.js` (or `.ts`), Node or Edge style, matching the URL you want (`api/_handlers/energy/foo.js` → `/api/energy/foo`).
2. Run `npm run generate:api-routes` to regenerate `api/_routes.js`.
3. Nothing more is needed for local dev: the Vite fallback plugin serves the production handler (see §4).
4. `npm run typecheck && npm test` — the router test and the generated-files CI check (§5) both catch drift.

Do **not** add a new top-level file directly under `api/`: the router test rejects it.

## 2. Scheduling

Scheduled work runs on **systemd timers on the VM** (units in `deploy/oracle/systemd/`). GitHub's scheduler drifts by hours on low-activity repositories, so it is never the primary mechanism.

| Timer | Cadence | Role |
|---|---|---|
| `fm-ingest-news` | every 30 min | press ingestion into Postgres, event consolidation |
| `fm-score-recorder` | every 15 min | records the national score and writes the shared brief |
| `fm-fuel` | every 15 min | fuel data |
| `fm-fuel-series` | every 3 h | official fuel price series |
| `fm-oil` | every 3 h | oil data |
| `fm-arretes` | hourly | prefectoral orders |
| `fm-archive-protests` | hourly | archive of the demonstrations layer |
| `fm-eau-potable` | weekly | drinking water dataset |
| `fm-backup-db` | nightly, 03:15 UTC | database backup |

Other collections (traffic, environment, sovereignty, outages, anticipation) run inside the API process as background collectors (`server/prod/*-collectors.mjs`). The radar worker refreshes itself about every 5 minutes.

## 3. Environment variables

- Local development: copy `.env.example` to `.env.local`.
- Production: `/etc/francemonitor/francemonitor.env` on the VM, template in `deploy/oracle/francemonitor.env.example`. Changing a secret means editing that file and restarting the service.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | news ingestion, events, history | absent → `/api/news` returns 503 |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | shared cache, locks, rate limiting | absent → caches disabled |
| `CRON_SECRET` | ingestion endpoint | bearer checked by `api/ingest/news.ts` |
| `RTE_CLIENT_ID` / `_SECRET` | Ecowatt, Eco2mix, nuclear unavailability | |
| `METEO_FRANCE_API_KEY` | weather vigilance | |
| `METEO_FRANCE_RADAR_API_KEY`, `RADAR_WORKER_TOKEN`, `RADAR_STORAGE_DIR`, `RADAR_PUBLIC_BASE_URL` | radar worker | |
| `OPEN_WATERS_USER_AGENT` | ship reader (`ais-relay.js`) | optional; the service asks for a name and a contact address |
| `TOMTOM_API_KEY` | road traffic | |
| `OPENSKY_CLIENT_ID` / `_SECRET` | civil air traffic | anonymous quota if absent |
| `SNCF_API_KEY`, `NASA_FIRMS_API_KEY`, `CDSE_*` / `COPERNICUS_*`, `CLOUDFLARE_RADAR_TOKEN`, `GIE_API_KEY`, `FOOTBALL_DATA_KEY` | optional sources | graceful degradation if absent |
| `GROQ_API_KEY` | press arbitration, summaries, brief | **never** set a `VITE_GROQ_API_KEY` |
| `GROQ_MODEL` / `GROQ_FAST_MODEL` | optional | model list in `api/_lib/groq-models.js` |
| `FM_BRIEF_TOKEN` | shared brief | only the VM recorder may write the brief; visitors read it |
| `TYPESAFE_API_KEY`, `NEWS_SCORING`, `JEV_BUDGET_PER_TICK` | optional news scoring path | `NEWS_SCORING` defaults to `off` |
| `VITE_ENABLE_CYBER_PANEL` / `_GAS_PANEL` / `_OIL_LAYER` | build-time opt-out | unset = active; set to `false` to disable |

Never prefix a server-only secret with `VITE_`: it would be embedded in the client bundle.

## 4. Local development

```bash
npm install
cp .env.example .env.local
npm run dev          # Vite only, http://localhost:3001
npm run dev:full      # Vite + the Scrapling Python sidecar (Cloudflare-protected PQR RSS, port 8080)
```

Local `/api/*` calls are served first by the Vite dev plugins under `src/plugins/` (registered in `vite.config.ts`). Any `/api/*` route without a dedicated plugin falls through to `apiRouterFallbackPlugin()` (`src/plugins/api-router-fallback.ts`, registered **after** every proxy plugin), which runs the production router `api/_utils/dispatch.js` and loads `.env*` into `process.env`. New endpoints therefore work locally without writing a plugin. Prefer this over writing a plugin that re-implements a handler: the `arcep`, `biogas-sites` and `json-proxy` plugins were removed on 2026-09-23 because they had drifted from production (old ARCEP URL, removed GRDF fields, no ransomware trimming).

Use relative `/api/...` URLs in client services: absolute `http://localhost:3001/...` dev URLs were removed so the app runs on any port (`npx vite --port 3011`). Radar worker (`npm run radar:dev`, port 8091) and the AIS relay can also be run locally; see `services/radar-worker/` and `ais-relay.js`.

Without any API keys the app still starts — energy, weather, and news panels show errors or fallback states; the map, UI, and classification engine work regardless.

```bash
npm run typecheck   # tsc --noEmit, 0 errors required
npm run build        # tsc && vite build
npm run test          # vitest run
npm run lint           # eslint src/
```

## 5. Generated files — do not hand-edit

Three files are generated from source and checked by CI (`scripts/check-generated.mjs`, see `.github/workflows/ci.yml`):

| Generated file | Generator | Source of truth |
|---|---|---|
| `api/_routes.js` | `npm run generate:api-routes` | `api/_handlers/**` (filesystem walk) |
| `api/_lib/server-classifier.js`, `api/_lib/server-geocoder.js` | `npm run generate:server-libs` | `src/services/classifier.ts`, `src/services/geocoder.ts`, `src/config/geo.ts` |
| `api/_lib/feeds-snapshot.js` | `npm run sync:feeds` | `src/config/feeds.ts` |

If you change any of the source files above, run the matching command and commit the regenerated output in the same commit. CI regenerates and diffs `api/` on every push; a stale generated file fails the build with a message telling you which command to run.

## 6. Monitoring

- `/api/health-check` reports `ok` / `degraded` / `down` from the last ingestion tick age and the newest article age. See `api/_handlers/health-check.js` for the thresholds and keep them in sync with the ingestion cadence (§2).
- `/healthz` on the Node server is a process probe used by the deploy script.
- `.github/workflows/smoke.yml` runs daily against production and checks that key routes return JSON (not the SPA fallback HTML), plus the radar worker and AIS relay health endpoints.

## 7. Cost

Everything runs on free tiers: Oracle Always Free VM, Cloudflare Free, Neon Free (watch the 5 GB/month transfer cap), Upstash Free, Groq free tier. The only recurring cost is the domain name. Moving to a French sovereign host and a sovereign LLM endpoint is deferred until the project is funded (see `docs/roadmap.md`).
