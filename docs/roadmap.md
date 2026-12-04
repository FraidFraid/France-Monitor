# Roadmap

France Monitor is a France-focused situational awareness platform built on public data. This page states what is done, what is in progress and what is deferred. It carries the project's own milestones and is not tied to any funding programme.

Status as of December 2026: beta v2, public instance at `francemonitor.com`, no institutional user yet, everything runs on free tiers.

## M1: Open-source release and documentation

Done:

- public GitHub repository under AGPL-3.0, CI quality gates (lint, typecheck, tests, build, generated-files check)
- contribution guide and issue/PR templates
- public pages on `francemonitor.com`: about, methodology, documentation, legal, contact, source quality
- architecture, deployment, data-source, privacy and classification docs

## M2: Stable data model and API contracts

Done:

- read-only public API with an OpenAPI 3.1 contract at `/openapi.json` (version 0.1.0, experimental)
- consolidated news events with severity, status and change log (`/api/events*`)
- alert feeds in standard formats: CAP and Atom (`/api/alerts/cap`, `/api/alerts/atom`)
- source attribution in every map tooltip and legend, computed source reliability scores

Next:

- freeze the response schemas and announce a stability policy (leave "experimental")
- typed examples per domain (news, weather, energy, transport, cyber)

## M3: Reproducible ingestion and memory

Done:

- server-side news ingestion every 30 minutes (about 40 RSS feeds, Postgres, content-hash deduplication, keyword classification with LLM arbitration, geocoding, 90-day retention). Test suite: `npm run test:ingest`
- national score recorded server-side every 15 minutes, situation notes archived every 6 hours for 90 days
- shared national brief: written once server-side, read by every visitor
- replay tooling: the score and the anticipation rules are replayed on archived days before any rule change (`npm run replay:score`, `npm run replay:anticipation`, reports in `docs/rejeu/`)
- Anticipation engine (beta): deterministic rules producing evidence-backed hypotheses of consequences, with a public track record of hits and misses

Next:

- source-by-source ingestion documentation and fixtures for the critical sources
- public source registry

## M4: Reuse beyond France

Not started. Deliverables:

- "how to add a country or a territory" guide
- country connector pattern and one non-France example connector
- multi-country administrative geography abstraction
- English version of the self-hosting guide (`docs/deployment-oracle.md` is in French)

Several sources are already European or global (ENTSOG and GIE gas data, EMSC earthquakes, GDACS alerts, ECB indicators, Copernicus EMS), which is the starting point for a second country.

## M5: Restricted access and institutional deployment (deferred, decision 2026-07)

The public instance stays fully open. This milestone only applies to dedicated institutional deployments and is deferred until a concrete demo or partnership requires it:

- opt-in protected mode via an environment variable (unset = current public behaviour)
- separate deployment recipe for a préfecture or ministry demo
- ProConnect (AgentConnect) authentication for state agents
- role-based access per layer or feature
- sovereign hosting (French provider) and a sovereign LLM endpoint: deferred until the project is funded

## Longer-term work

- Playwright end-to-end tests for critical UI flows
- stronger API contract tests
- exportable situation snapshots
- accessibility and mobile map parity improvements
