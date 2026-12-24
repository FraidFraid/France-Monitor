<div align="center">

<img src="./public/icon.svg" alt="France Monitor logo" width="120" height="120" />

# France Monitor

**Open-source situational awareness platform for France: public signals correlated on one map, to support decisions**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Version](https://img.shields.io/badge/version-0.1.1-brightgreen)](https://github.com/FraidFraid/France-Monitor)
[![Status](https://img.shields.io/badge/status-beta%20v2-orange)](https://www.francemonitor.com)

[Live App](https://www.francemonitor.com) · [About](https://www.francemonitor.com/about) · [Methodology](https://www.francemonitor.com/methodology) · [Legal](https://www.francemonitor.com/legal)

[Features](#features) · [Architecture](#architecture) · [Getting Started](#getting-started) · [Documentation](#documentation) · [Roadmap](#roadmap) · [Contributing](#contributing)

</div>

---

## What is France Monitor?

France Monitor gathers public signals about France (energy, weather, floods, transport, health, outages, security, finance, press) into a single map-first interface, correlates them, and says what changed, what is affected and how sure it is. Every figure carries its source and its reading time, and a silent source is shown as silent rather than hidden.

It is built to help prepare decisions in public bodies (ministerial offices, prefectures, local authorities) and for analysts, journalists and researchers who need the same unified view. It prepares a decision; it does not take it.

France Monitor is **not an official alerting service, not a media outlet and not operational advice**. Items shown in the app are monitoring signals that may require confirmation from primary sources.

Status: beta v2, public instance, no institutional user yet. The project is maintained by one person and runs entirely on free tiers. The longer-term goal is a reusable commons: documented ingestion patterns, auditable source attribution and connectors that other teams can adapt to another country or territory.

---

## Features

### Map
- WebGL rendering with **MapLibre GL + Deck.gl** on desktop, D3/SVG fallback on mobile and low-memory devices
- Themed views (overview, energy, environment, transport, security and defence, health, outages, anticipation): each theme shows its own layers, and the overview stays empty in calm times
- Shared visual grammar: colour means state on the national vigilance scale (green, yellow, orange, red), shape means category, and a legend is available on demand
- Every tooltip and legend cites its source

### National level, brief and memory
- **National stability index** (0 to 100): baseline 95 minus progressive deductions per pillar, caps tied to active situations, no smoothing. Thresholds 85 / 70 / 55 map to green, yellow, orange, red. Calibration is locked by contract tests
- **Correlated situations**: a deterministic rule engine that links several sources into one explainable situation (drivers, confidence, affected zones)
- **Shared national brief**: BLUF, prioritised judgments and watch items. Written once server-side, read by every visitor. Each judgment cites evidence (`E<id>` consolidated event, `S<n>` situation); displayed sources are derived from that evidence, never copied from the model. A deterministic fallback keeps the block alive without any LLM
- **Server-side history**: the index is recorded every 15 minutes and situation notes are archived every 6 hours for 90 days, so everyone sees the same past
- **Department sheet** and **announced deadlines** (Ecowatt D+1 to D+3, weather vigilance D+1, announced gatherings, forecast river rises)
- **Alert feeds** in standard formats: CAP and Atom (`/api/alerts/cap`, `/api/alerts/atom`)

### Anticipation (beta)
- Deterministic rules turn announced and observed signals into **hypotheses of consequences**, each with its evidence and its unknowns. No probability is assigned by an AI
- Flood, wind, heat, cold and snow sheets name the exposed emergency services, care homes and Seveso sites of the department
- Daily 7 a.m. note, public track record (hits, misses, false alerts), and replay of each rule on archived days before it goes live (`docs/rejeu/`, `/methodology`)

### Energy
- Official **Ecowatt** signal (RTE), electricity mix, wind production
- Nuclear fleet: unplanned unavailabilities (RTE, REMIT/IIP notices) and **ASNR safety notices**
- Gas: GRTgaz / Teréga flows, GIE AGSI and ALSI storage and LNG terminals
- Oil and fuel: strategic stocks and crude origin (Eurostat), fuel tension, official price history
- Hydraulic backbone, biogas sites, overseas territories (DROM) grids

### Environment
- Météo-France vigilance, Vigicrues floods with mapped flood zones and inhabitants in zone (Géorisques), sea levels, drought
- Wildfires (NASA FIRMS) with Météo-France radar context, earthquakes, pollen, air quality
- Disasters: GDACS alerts and Copernicus EMS activations, Seveso sites, public webcams

### Transport
- Rail (SNCF) situations and overview, road traffic (national network and urban, TomTom / Bison Futé)
- Civil air traffic (OpenSky), maritime AIS live positions

### Outages
| Panel | Data | Cadence |
|-------|------|---------|
| Power outages | EDF OpenData unplanned and planned unavailabilities, RTE IIP lines, EDF SEI island signals, Ecowatt (`/api/outages/power`) | 10 min |
| Telecom outages | ARCEP « sites indisponibles » daily file, outages classed by age and cause: recent < 24 h, long, maintenance (`/api/outages/telecom`) | 30 min |
| Internet outages | IODA signals for France by department and operator (read every 10 min), Cloudflare Radar outages and anomalies for France (every 15 min, only with `CLOUDFLARE_RADAR_TOKEN`, otherwise « non configuré »), RIPEstat BGP visibility of French networks (`/api/outages/internet`) | 10 min |
| Cloud outages | Status pages of OVHcloud, Scaleway, Outscale, Cloudflare, Google Cloud and AWS filtered on French zones, each incident counted once, maintenances within 7 days; reference inventory of data centres and PeeringDB exchange points, refreshed every 6 h, never shown as a state (`/api/outages/cloud`) | 30 min |

- **Network barometer**: Ecowatt, BGP visibility (RIPEstat), recent telecom outages (ARCEP), French cloud zones (status pages), space weather, cyber pressure; a silent source reads « n.d. »
- **Internet and Cloud outage panels**: see the Internet outages and Cloud outages rows above (layer panels, map of departments and French cloud zones)
- Control room view: 24-hour timeline with replay, cascading outages across networks, exposed public services

### Security and defence
- Military flights, GNSS interference, submarine cable watch and connectivity
- Cyber watch (CERT-FR and other public feeds), sanctions, Vigipirate level
- Demonstrations (Démosphère agenda, press reports) and crime statistics (SSMSI)

### Health
- Syndromic surveillance, Sentinelles network, wastewater monitoring, alert levels
- DGS messages, drug shortages, recalls, international health alerts
- Medical access (APL), hospitals, drinking water

### Finance
- Financial stability block from ECB data (CISS, rates, €STR, EUR/USD, OAT-Bund spread), with a corroboration rule between market and ECB readings
- Market indices and commodities strip

### Press
- Server-side ingestion of about 40 national and regional RSS feeds every 30 minutes, 90-day retention
- Two-stage classification: keywords first, LLM arbitration only for ambiguous articles
- Articles reporting the same fact are grouped into **consolidated events** with severity, status and a change log; each media group counts once
- History view: heatmap (day × category), filters and search across 90 days

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser                                                         │
│                                                                  │
│  App.ts (orchestrator)                                           │
│  ├── MapContainer → DeckGLMap (WebGL) / Map (D3/SVG)            │
│  ├── UI panels (src/components) and data services (src/services)│
│  ├── Intel engine (index, correlated situations, brief fallback) │
│  └── Watchdog: centralised source health registry               │
│                                                                  │
│  State: in-memory + localStorage + IndexedDB (preferences)       │
└──────────────────────────┬──────────────────────────────────────┘
                           │ fetch /api/*
┌──────────────────────────▼──────────────────────────────────────┐
│  Cloudflare (DNS, CDN, TLS, cache)                               │
└──────────────────────────┬──────────────────────────────────────┘
┌──────────────────────────▼──────────────────────────────────────┐
│  One VM (Oracle Cloud Always Free, Paris)                        │
│                                                                  │
│  Caddy: static files (dist/), security headers, reverse proxy    │
│  Node API server (server/prod/http-server.mjs)                   │
│  ├── one router for every /api/* route → api/_handlers/**        │
│  └── background collectors (traffic, environment, outages,       │
│      sovereignty, anticipation)                                  │
│  AIS relay (WebSocket) · Météo-France radar worker (Python)      │
│  systemd timers: press ingestion (30 min), score recorder and    │
│  shared brief (15 min), archives, backups                        │
│                                                                  │
│  Storage: Postgres (Neon) for press and events, VM disk for      │
│  history and archives, Upstash Redis for cache and locks         │
└─────────────────────────────────────────────────────────────────┘
```

### Key design decisions

| Decision | Rationale |
|----------|-----------|
| **Vanilla TypeScript, no framework** | Zero virtual DOM overhead; direct DOM for smooth map interactions |
| **Single Node API server behind one router** | CORS bypass, caching and secret isolation in one place; the same handlers run in dev and in production |
| **Deterministic first, LLM second** | Scores, situations and anticipation come from rules that can be replayed; the LLM only arbitrates ambiguous press and writes the brief from cited evidence |
| **Written once, read by all** | The brief and the history are produced server-side so every visitor sees the same thing, with no LLM call per visitor |
| **Watchdog registry** | All services self-report; a failing source is named, never hidden |
| **Non-blocking init** | Critical layers load first; optional layers in the background |
| **DeckGLMap lazy-loaded** | Mobile users never download the WebGL stack |
| **Dynamic `import()` for default-hidden modules** | Heavy panels, services and datasets load on demand to keep the critical chunk small |
| **Unified loader (`fmLoaderHTML`)** | One loader everywhere; no blank panels |
| **Service Worker (Workbox)** | API routes NetworkFirst; map tiles CacheFirst; installable PWA |

More detail: [`docs/architecture.md`](docs/architecture.md).

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm** 10+

Without any API key the app still starts: the map, the UI and the classification engine work, and panels without a key show a clear fallback state.

Optional, for fuller coverage (all have a free tier):

- [RTE Open Data](https://data.rte-france.com) for electricity and nuclear data
- [Météo-France API](https://portail-api.meteofrance.fr) for weather vigilance and radar
- A Postgres database ([Neon](https://neon.tech)) for press ingestion and history
- [Upstash](https://upstash.com) Redis for the shared cache
- [Open Waters AIS](https://openwaters.io/ais/), [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/api), [TomTom](https://developer.tomtom.com), [OpenSky](https://opensky-network.org), SNCF, Copernicus, GIE, Cloudflare Radar
- [Groq](https://console.groq.com) for LLM arbitration and the brief, or [Ollama](https://ollama.com) running locally for client-side summaries

### Installation

```bash
git clone https://github.com/FraidFraid/France-Monitor.git
cd France-Monitor
npm install
cp .env.example .env.local
# Edit .env.local and fill in the keys you have
```

### Development

```bash
npm run dev           # Vite dev server, http://localhost:3001
npm run dev:full      # Vite + Scrapling sidecar (Cloudflare-protected RSS, port 8080)
npm run scrapling:install   # Python deps for Scrapling, first time only
```

In development, Vite serves `/api/*` with the same handlers as production.

### Build, type check and tests

```bash
npm run typecheck   # strict, 0 errors required
npm run build       # outputs to dist/
npm test            # vitest
npm run lint
```

### Deployment

Production runs on one Oracle Cloud "Always Free" VM behind Cloudflare, for 0 €/month. A push to `main` builds and deploys a release through GitHub Actions, with a health check and an automatic rollback.

- Topology, scheduling and environment variables: [`docs/deployment.md`](docs/deployment.md)
- Step-by-step self-hosting procedure (in French): [`docs/deployment-oracle.md`](docs/deployment-oracle.md)

---

## Environment Variables

Copy `.env.example` to `.env.local` for local dev. In production the variables live in one file on the VM (template: `deploy/oracle/francemonitor.env.example`). The full table is in [`docs/deployment.md`](docs/deployment.md) §3.

| Variable | Description | If absent |
|----------|-------------|-----------|
| `DATABASE_URL` | Postgres (press ingestion, events, history) | Press history disabled |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Shared cache, locks, rate limiting | Caches disabled |
| `RTE_CLIENT_ID` / `_SECRET` | RTE Open Data (Ecowatt, nuclear) | Energy panels degraded |
| `METEO_FRANCE_API_KEY` | Météo-France vigilance | Vigilance unavailable |
| `GROQ_API_KEY` | LLM arbitration of press, summaries, brief | Keyword classification and deterministic brief only |
| `FM_BRIEF_TOKEN` | Lets the server recorder write the shared brief | Deterministic brief only |
| `TOMTOM_API_KEY`, `SNCF_API_KEY`, `NASA_FIRMS_API_KEY`, `OPENSKY_CLIENT_ID / SECRET`, `CDSE_CLIENT_ID / SECRET`, `GIE_API_KEY` | Optional sources | The layer is disabled or reads « non configuré » |
| `CLOUDFLARE_RADAR_TOKEN` | Cloudflare Radar outages and anomalies (Internet panel); set on the VM by `deploy/oracle/set-radar-token.sh` | Radar section « non configuré », IODA and RIPEstat still served |
| `SCRAPLING_PROXY_URL` | Python Scrapling sidecar URL | Direct fetch |

> **Security:** never prefix a server-only secret with `VITE_`: it would be embedded in the client bundle.

---

## Data Sources

| Domain | Source |
|--------|--------|
| Electricity grid | [RTE Open Data](https://data.rte-france.com), ODRÉ |
| Nuclear | RTE unavailabilities, [IIP RTE](https://iip.cloud-rte-france.com) REMIT notices, ASNR safety notices |
| Gas | GRTgaz / Teréga, ENTSOG, [GIE AGSI / ALSI](https://www.gie.eu) |
| Oil and fuel | Eurostat, [data.economie.gouv.fr](https://data.economie.gouv.fr), Insee, SDES |
| Weather | [Météo-France](https://portail-api.meteofrance.fr) (vigilance, radar) |
| Floods and water | [Vigicrues / Hub'Eau](https://hubeau.eaufrance.fr), Géorisques |
| Wildfires | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) |
| Disasters | [GDACS](https://www.gdacs.org), [Copernicus EMS](https://emergency.copernicus.eu) |
| Satellite imagery | [Copernicus CDSE](https://dataspace.copernicus.eu), NASA GIBS |
| Rail | [SNCF](https://numerique.sncf.com/startup/api) |
| Road traffic | [TomTom](https://developer.tomtom.com), Bison Futé |
| Civil air traffic | [OpenSky Network](https://opensky-network.org) |
| Military flights, GNSS | adsb.lol |
| Maritime traffic | [Open Waters AIS](https://openwaters.io/ais/) |
| Cyber | CERT-FR and other public threat feeds |
| Health | [Santé publique France](https://www.santepubliquefrance.fr), Sentinelles, DGS, ANSM, FINESS |
| Demonstrations | Démosphère, GDELT, press, prefectures |
| Crime statistics | SSMSI |
| Financial stability | [ECB Data Portal](https://data.ecb.europa.eu) |
| Markets and commodities | TradingView scanner, Yahoo Finance (unofficial endpoints, contextual only) |
| Press | About 40 RSS feeds (national and regional), fetched server-side |
| Space weather | [NOAA SWPC](https://www.swpc.noaa.gov) |
| Government, geography | [data.gouv.fr](https://data.gouv.fr), geo.api.gouv.fr |

Outage sources:

| Domain | Source | Type |
|--------|--------|------|
| Power outages | EDF OpenData + RTE IIP + EDF SEI + Ecowatt | REST + RSS |
| Telecom outages | [ARCEP](https://www.arcep.fr) « sites indisponibles » | Daily file |
| Internet outages | [IODA](https://ioda.inetintel.cc.gatech.edu) + [Cloudflare Radar](https://radar.cloudflare.com) + [RIPEstat](https://stat.ripe.net) | REST |
| Cloud outages | OVHcloud, Scaleway, Outscale, Cloudflare and Google Cloud status pages, AWS RSS, [PeeringDB](https://www.peeringdb.com) | REST + RSS |

Calls that need a key are made **server-side only**: no API key is ever exposed to the browser. Some open public APIs are called directly by the browser. A few regional press feeds sit behind an anti-bot challenge and are fetched through an optional sidecar (see Development Notes). Third-party data stays subject to each provider's terms.

---

## Public API

A subset of the `/api/*` endpoints is exposed as a read-only public API so third parties (public agencies, researchers, journalists) can consume the aggregated signals without reading the code. Endpoints are `GET`, unauthenticated, and CORS-open for reads.

The contract is published as a machine-readable **OpenAPI 3.1** document at [`/openapi.json`](https://www.francemonitor.com/openapi.json). The API is at version 0.1.0 and still experimental: schemas may change. See [`docs/api.md`](docs/api.md) for the base URL, curl examples, cache policy and the "signal ≠ confirmed fact" caveat.

---

## Project Structure

```
france-monitor/
├── api/
│   ├── index.js                 # Router entry: every /api/* route goes to api/_handlers/**
│   ├── _routes.js               # GENERATED (npm run generate:api-routes): url → handler table
│   ├── _utils/dispatch.js       # Router shared by dev and production
│   ├── _handlers/               # One file per route
│   │   ├── alerts/              # CAP and Atom feeds
│   │   ├── anticipation/        # Hypotheses, daily note, track record
│   │   ├── energy/ nuclear/ gie/
│   │   ├── environment/ fires/ fire-observations/
│   │   ├── outages/             # Power, telecom, internet, cloud, journal
│   │   ├── sovereignty/ social/ # Defence, cyber, connectivity, demonstrations
│   │   ├── health/ finance/ traffic/ transport/
│   │   ├── events.js news.js    # Consolidated events and press history
│   │   └── intelligence/v1/     # Summaries and national brief
│   ├── _lib/                    # Shared server code (some files are generated)
│   └── ingest/                  # Press ingestion
│
├── server/prod/                 # Production Node server and background collectors
├── deploy/oracle/               # VM setup: Caddyfile, systemd units, scripts
├── services/
│   ├── radar-worker/            # Python worker: Météo-France radar
│   └── scrapling-proxy/         # Optional sidecar for challenge-protected RSS
├── scripts/                     # Dataset builders, score recorder, replay tools
│
├── src/
│   ├── main.ts                  # Entry point
│   ├── App.ts                   # Main orchestrator
│   ├── components/              # UI panels and map wrappers
│   ├── services/                # Data fetching and processing modules
│   │   ├── outages-internet.ts  # Internet outages client (/api/outages/internet)
│   │   ├── outages-cloud.ts     # Cloud outages client (/api/outages/cloud)
│   ├── plugins/                 # Vite dev plugins
│   ├── config/                  # Static datasets (feeds, geography…)
│   ├── utils/                   # URL state, caches, spatial helpers
│   ├── types/index.ts           # Shared TypeScript types
│   └── styles/main.css          # Global styles, dark mode via CSS custom properties
│
├── docs/                        # Architecture, deployment, methodology, replays
├── tests/
└── vite.config.ts
```

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Language | TypeScript 5.9, strict, no `any` |
| Bundler | Vite 7 |
| Map (desktop) | MapLibre GL 5 + Deck.gl 9 |
| Map (mobile) | D3 7 / SVG |
| Clustering, geo | Supercluster, Turf.js |
| Server | Node HTTP server, Caddy, systemd timers |
| Storage | Postgres (Neon), VM disk, Upstash Redis |
| AI, server | Groq (OpenAI-compatible endpoint, replaceable) |
| AI, client | Ollama (local) → Transformers.js in the browser |
| Client persistence | IndexedDB, localStorage |
| Hosting | Oracle Cloud Always Free VM behind Cloudflare |
| PWA | Vite Plugin PWA (Workbox) |

---

## Documentation

| Document | Purpose |
|----------|---------|
| [Architecture](docs/architecture.md) | Runtime layers, data flow, intelligence layer, reuse model |
| [Deployment](docs/deployment.md) | Production topology, API router, scheduling, environment variables, local dev |
| [Self-hosting procedure](docs/deployment-oracle.md) | Step-by-step VM setup, backup and rollback (in French) |
| [Data Sources](docs/data-sources.md) | Source families, provenance principles |
| [Classification](docs/classification.md) | Press classification rules, measurements and limits |
| [Public API](docs/api.md) | Read-only `/api/*` endpoints, OpenAPI 3.1 spec at `/openapi.json` |
| [Privacy and Safety](docs/privacy.md) | Privacy principles, AI processing boundaries, safety scope |
| [Replays](docs/rejeu/) | Replays of the index and the anticipation rules on archived days |
| [Roadmap](docs/roadmap.md) | What is done, in progress and deferred |

Dated audits and design notes under `docs/` (file names carrying a date) are kept as history and may describe an earlier state.

---

## Development Notes

### Challenge-protected RSS

Some French regional newspapers serve RSS behind an anti-bot challenge. An optional Python sidecar (`services/scrapling-proxy/`) using [Scrapling](https://github.com/D4Vinci/Scrapling) fetches these few feeds. It only accepts a short allowlist of press domains.

```bash
npm run scrapling:install   # create venv + install deps (first time only)
npm run dev:full            # Vite (3001) + Scrapling (8080) together
```

### Press ingestion pipeline

Articles are ingested server-side every **30 minutes** into Postgres by a systemd timer (`fm-ingest-news`):

1. **Fetch and parse**: about 40 RSS feeds, concurrent, with backoff on failure
2. **Keyword classification**: instant category and severity
3. **LLM arbitration** (optional): only ambiguous articles are sent, in small batches, to an OpenAI-compatible endpoint (Groq by default, replaceable without code change; see `docs/privacy.md`)
4. **Event consolidation**: articles reporting the same fact are grouped; each media group counts once
5. **Geocoding** and **retention** (90 days)

Rules, measurements and known limits: `docs/classification.md`.

### Watchdog

Every data service registers with `Watchdog` and reports `loading` / `success` / `failure`. A source automatically becomes `stale` when its cache exceeds its threshold, and the source quality page reads from that registry.

### Stability index and brief

- The formula lives in `src/services/france-country-intel.ts`. Its calibration is **locked by contract tests** in `france-country-intel.test.ts`. Never adjust the test targets to make a formula change pass.
- The vigilance scale (green / yellow / orange / red, thresholds 85 / 70 / 55) has a single client-side source: `src/services/vigilance.ts`. The server brief handler keeps its own thresholds for the prompt, aligned by a test.
- The brief is written by the VM recorder (`scripts/score-recorder.mjs`, every 15 minutes), stored on disk and read by all with a GET. Judgments cite evidence IDs; a judgment without valid evidence is shown as unsupported.
- Any change to an anticipation rule or to the index must be replayed first (`npm run replay:anticipation`, `npm run replay:score`).

### Generated files

`api/_routes.js`, `api/_lib/server-classifier.js`, `api/_lib/server-geocoder.js` and `api/_lib/feeds-snapshot.js` are generated. Never edit them by hand; see `docs/deployment.md` §5.

### Coding conventions

- **Strict TypeScript**: `noUnusedLocals`, `noUnusedParameters`, no `any`
- **Vanilla DOM**: no JSX, no virtual DOM, no framework
- **Classes** for UI components; **pure functions** for services
- `PascalCase` → components · `kebab-case` → services · `camelCase` → variables · `UPPER_SNAKE_CASE` → constants
- `@/*` path alias resolves to `./src/*`
- Commit prefixes: `feat:` `fix:` `refactor:` `docs:` `test:`

---

## Contributing

Contributions are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

### Before opening a PR

```bash
npm run typecheck   # 0 errors required
npm run build       # clean build required
npm test
npm run lint        # no new ESLint warnings
```

### Good first contributions

| Area | What to do |
|------|------------|
| **New data source** | `src/services/xxx.ts` + `api/_handlers/xxx.js`, then `npm run generate:api-routes` |
| **New panel** | Extend `Panel.ts`, register in `App.ts`, wire the service |
| **New RSS feed** | Add it to `src/config/feeds.ts`, then `npm run sync:feeds` |
| **Bug report** | Include browser console, network tab, and reproduction steps |

### Hard constraints

- Do not introduce React, Vue, Svelte, or any virtual DOM framework
- Do not send user data to any third party; cloud LLM calls go through server-side endpoints only
- Do not add npm dependencies without a discussion: bundle size is actively managed

---

## Roadmap

See [docs/roadmap.md](docs/roadmap.md).

- M1: open-source release and documentation (done)
- M2: stable data model and API contracts (in progress)
- M3: reproducible ingestion and memory (largely done)
- M4: reuse beyond France (not started)
- M5: restricted access and institutional deployment (deferred)

---

## Recent Updates

The full history is in the git log. Main steps since October 2026:

- **2026-11-13**: Anticipation tab rewritten in plain words; flood sheets name the 547 establishments located in a mapped flood zone; public replay of the Mediterranean episode of 4 to 6 November
- **2026-11-05**: shared national brief, written once server-side and read by all
- **2026-11-04**: Anticipation engine (beta) in production: tab, agenda, sheet, map, 7 a.m. note, public track record
- **2026-10-26**: national score recorded server-side every 15 minutes; situation notes archived for 90 days; CAP and Atom alert feeds; department sheet; announced deadlines
- **2026-10-21**: outages control room: 24-hour timeline with replay, cascading outages, exposed public services
- **2026-10-17 to 20**: demonstrations and crime layers, security and defence map, health map, flood zones, webcams
- **2026-10-12 to 16**: GDACS and Copernicus EMS disasters, ECB financial stability block and finance pillar, ASNR safety notices, energy legend, real strategic oil stocks
- **2026-10-09**: the map-first v2 interface becomes the default
- **2026-09-28**: production moved from Vercel, Railway and Render to a single Oracle Cloud VM behind Cloudflare

---

## License

France Monitor is released under the **GNU Affero General Public License v3.0** (AGPL-3.0-only). Copyright (C) 2026 Fred Aubourg.

- You can freely use, study, modify and share the code
- If you run a modified version as a network service, you must make your modified source available to its users under the same licence
- Using or hosting the unmodified software creates no obligation to publish anything

Versions published before December 2026 were distributed under the MIT licence and remain available under it. For a different licence (for instance to embed France Monitor in a closed product), contact the author.

Third-party data sources are subject to their own terms of service. Review each provider's documentation before commercial use.

---

<div align="center">

Built with public data, for public interest · France, 2026

*Star the repo to follow updates — France Monitor evolves fast.*

</div>
