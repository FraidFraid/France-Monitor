import { existsSync, readFileSync } from 'fs';
import { createServer } from 'http';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { parseEnv } from 'util';

import { boundStatics, createAisTracker, slowVesselsResponse, snapshotResponse } from './api/_lib/ais-snapshot.js';
import { kvReadJson, kvWriteJson } from './api/_lib/kv-history.js';
import { AIS_ZONES, freshMessages, vesselsUrl } from './src/services/open-waters.js';

// Relevé AIS du serveur (VM : fm-relay.service, 127.0.0.1:8090 ; Caddy sert /relay* en retirant le préfixe).
// Depuis le 24/12/2026 : zones de métropole lues toutes les 2 min chez Open Waters AIS, à la place du flux d'aisstream.io (muet depuis
// le 23/12, fermé le 31/12). Plus aucun WebSocket : la carte lit le service directement (src/services/ais-connection.ts), car AISHub,
// d'où vient la majorité des positions, interdit de les retransmettre.
// - GET /snapshot : comptes maritimes du panneau (spec 2026-10-03 panneaux trafic § 2.5), sans position des navires sensibles.
// - GET /slow-vessels : navires lents pour la veille des câbles (spec 2026-10-04 souveraineté § 2.2) ; réservé au serveur.
// - GET /health : santé du processus (script de déploiement).

const DEFAULT_RELAY_PORT = 8090;
/** Le service demande un nom, une version et une adresse où joindre l'auteur ; refus sans cela à partir du 01/02/2027. */
const USER_AGENT = 'france-monitor/1.0 (https://www.francemonitor.com)';
const POLL_MS = 2 * 60_000;
/** Écart entre deux zones : 3 lectures par minute au plus en moyenne, le service en admet 20. */
const ZONE_GAP_MS = 2_000;
const FETCH_TIMEOUT_MS = 30_000;
const SNAPSHOT_CACHE_MS = 30_000;
const STATICS_KEY = 'ais:statics';
const STATICS_SAVE_MS = 30 * 60_000;
const STATICS_KEEP_SEC = 7 * 86_400;
const PRUNE_MS = 60_000;
const SHUTDOWN_SAVE_TIMEOUT_MS = 5_000;

// Utilisation de global pour survivre aux rechargements HMR de Vite
let relayInstance = global.__aisRelayInstance || null;

/**
 * Complète process.env avec les fichiers .env du dossier courant, dans l'ordre de priorité de
 * `loadEnv` de Vite (.env.<mode>.local > .env.<mode> > .env.local > .env), sans jamais écraser une
 * variable déjà posée. Sans dépendance à vite : en production (VM, `npm ci --omit=dev`), vite n'est
 * pas installé et les variables viennent de l'EnvironmentFile systemd.
 */
function loadRelayEnv(mode = process.env.NODE_ENV || 'development') {
  for (const file of [`.env.${mode}.local`, `.env.${mode}`, '.env.local', '.env']) {
    const path = join(process.cwd(), file);
    if (!existsSync(path)) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(path, 'utf8')))) {
      if (typeof value === 'string' && value.length > 0 && !process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(payload));
}

/** Sites admis à lire /snapshot depuis un navigateur : le site, et le poste de développement. */
const DEFAULT_ALLOWED_ORIGINS = ['https://www.francemonitor.com', 'https://francemonitor.com'];
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
/**
 * Origine admise ? Un navigateur envoie toujours Origin : un site tiers est refusé (positions réservées à
 * l'affichage sur France Monitor). Sans en-tête Origin (même site, sonde, test), la demande passe.
 * @param {string | undefined} origin
 * @param {string[]} allowed
 */
export function isRelayOriginAllowed(origin, allowed = DEFAULT_ALLOWED_ORIGINS) {
  if (!origin) return true;
  return allowed.includes(origin) || LOCAL_ORIGIN_RE.test(origin);
}

export function getRelayHttpBaseUrl() {
  return `http://127.0.0.1:${process.env.RELAY_PORT || DEFAULT_RELAY_PORT}`;
}

/** Demande arrivée par Internet : Caddy et Cloudflare ajoutent toujours l'un de ces en-têtes, l'API locale jamais. */
function fromOutside(req) {
  return Boolean(req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip']);
}

/** Comptes publics : les navires sensibles gardent leur nom et leur distance aux côtes, pas leur position (conditions d'AISHub). */
export function publicSnapshot(body) {
  const list = body.sensitive.list.map((v) => ({ mmsi: v.mmsi, name: v.name, type: v.type, distanceNm: v.distanceNm }));
  return { ...body, sensitive: { ...body.sensitive, list } };
}

/**
 * Démarre le relevé. Options : port, host, mode, poll (lecture du service ; vrai en production), fetchImpl, userAgent, pollMs,
 * zoneGapMs et tracker (tests).
 */
export function startRelayServer(options = {}) {
  if (relayInstance) return relayInstance;

  loadRelayEnv(options.mode);

  const relayPort = Number(options.port ?? (process.env.RELAY_PORT || DEFAULT_RELAY_PORT));
  // Boucle locale par défaut : Caddy (prod) et le navigateur du poste (dev) sont sur la même machine.
  const relayHost = options.host ?? process.env.RELAY_HOST ?? '127.0.0.1';
  const poll = options.poll ?? false;
  const fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  const userAgent = options.userAgent ?? process.env.OPEN_WATERS_USER_AGENT ?? USER_AGENT;
  const pollMs = options.pollMs ?? POLL_MS;
  const zoneGapMs = options.zoneGapMs ?? ZONE_GAP_MS;
  const tracker = options.tracker ?? createAisTracker();
  /** @type {Map<string, string>} dernière date lue par navire */
  const known = new Map();
  /** État de chaque zone : dernière lecture réussie ou non, position la plus récente. */
  const states = AIS_ZONES.filter((z) => z.metro).map((zone, index) => ({ zone, index, ok: false, newest: null, error: null }));
  let snapshotCache = null;
  let slowCache = null;
  let closed = false;
  let pollTimer = null;
  let staticsTimer = null;
  let pruneTimer = null;

  /** État des zones au format de `upstreamErrors` et `relayZones` (api/_lib/ais-snapshot.js). */
  const upstreamLots = () => states.map((s) => ({
    index: s.index, open: s.ok, lastAt: s.newest, labels: [s.zone.label], metro: true, boxes: [{ label: s.zone.label, metro: true, box: s.zone.box }],
  }));
  const sourceState = () => ({ hasKey: true, upstreamOpen: states.some((s) => s.ok), ...(poll ? { upstreams: upstreamLots() } : {}) });

  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const now = Date.now();
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin && isRelayOriginAllowed(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
    if (!isRelayOriginAllowed(origin)) {
      sendJson(res, 403, { error: 'Forbidden' }, { 'Cache-Control': 'no-store' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true, ais: states.some((s) => s.ok), source: 'openwaters.io' }, { 'Cache-Control': 'no-store' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/snapshot') {
      if (!snapshotCache || now - snapshotCache.at > SNAPSHOT_CACHE_MS) {
        snapshotCache = { at: now, body: publicSnapshot(snapshotResponse(tracker, now, sourceState())) };
      }
      sendJson(res, 200, snapshotCache.body, { 'Cache-Control': 'public, max-age=30' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/slow-vessels' && !fromOutside(req)) {
      if (!slowCache || now - slowCache.at > SNAPSHOT_CACHE_MS) slowCache = { at: now, body: slowVesselsResponse(tracker, now, sourceState()) };
      sendJson(res, 200, slowCache.body, { 'Cache-Control': 'no-store' });
      return;
    }
    sendJson(res, 404, { error: 'Not found' }, { 'Cache-Control': 'no-store' });
  });

  /** Lit une zone ; un échec garde la dernière position connue et sera nommé par `upstreamErrors`. Rend l'attente demandée (ms). */
  const readZone = async (state) => {
    let wait = 0;
    let error = null;
    try {
      const r = await fetchImpl(vesselsUrl(state.zone.box), { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (r.status === 429) wait = Math.min(15 * 60_000, Math.max(60_000, Number(r.headers.get('retry-after')) * 1000 || 0));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      const { messages, newest } = freshMessages(body, known);
      if (body.truncated) console.warn(`[AIS] ⚠️ ${state.zone.label} : liste tronquée par le service`);
      messages.forEach((m) => tracker.ingest(m));
      state.newest = newest ?? state.newest;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    // Journal aux changements d'état seulement.
    if (error !== null && error !== state.error) console.error(`[AIS] ❌ ${state.zone.label} : lecture en échec (${error})`);
    if (error === null && !state.ok) console.log(`[AIS] ✅ ${state.zone.label} : lue`);
    state.ok = error === null;
    state.error = error;
    return wait;
  };

  const pause = (ms) => new Promise((resolve) => { pollTimer = setTimeout(resolve, ms); });
  const pollLoop = async () => {
    while (!closed) {
      const started = Date.now();
      let wait = 0;
      for (const state of states) {
        if (closed) return;
        wait = await readZone(state);
        // Trop de demandes : on s'arrête là et on attend ce que le service demande.
        if (wait > 0) break;
        if (closed) return;
        await pause(zoneGapMs);
      }
      if (closed) return;
      await pause(Math.max(wait, pollMs - (Date.now() - started)));
    }
  };

  const closeLocalRelay = () => {
    closed = true;
    clearTimeout(pollTimer);
    clearInterval(staticsTimer);
    clearInterval(pruneTimer);
    try {
      server.close();
    } catch {}
  };

  server.on('error', (err) => {
    closeLocalRelay();
    if (err?.code !== 'EADDRINUSE') {
      console.error('[AIS] ❌ Échec du démarrage :', err);
      throw err;
    }
    // Poste de développement : un relevé tourne déjà.
    console.log(`[AIS] ♻️  Port ${relayPort} occupé : relevé déjà en marche réutilisé`);
    relayInstance = { port: relayPort, external: true, server: null, close() { relayInstance = null; global.__aisRelayInstance = null; } };
    global.__aisRelayInstance = relayInstance;
  });

  /**
   * Sauvegarde la mémoire MMSI (navires vus dans les eaux françaises depuis 7 jours, champs minimaux, bornée à 900 Ko).
   * Écriture stricte : taille et résultat sont journalisés, un échec n'est jamais avalé.
   */
  const saveStatics = async (reason = 'périodique') => {
    const { list, bytes, trimmed } = boundStatics(tracker.exportStatics(Date.now()));
    const ko = `${Math.round(bytes / 1024)} Ko`;
    const result = await kvWriteJson(STATICS_KEY, list, STATICS_KEEP_SEC);
    if (!result.ok) {
      console.error(`[AIS] ❌ Sauvegarde de la mémoire MMSI (${reason}) échouée : ${list.length} navires, ${ko} : ${result.error}`);
    } else if (!result.persisted) {
      console.warn(`[AIS] ⚠️ Mémoire MMSI (${reason}) gardée en mémoire seulement : Redis non configuré (${list.length} navires, ${ko})`);
    } else {
      console.log(`[AIS] 💾 Mémoire MMSI sauvée (${reason}) : ${list.length} navires, ${ko}${trimmed ? `, ${trimmed} plus anciens retirés` : ''}`);
    }
    return { ...result, count: list.length, bytes, trimmed };
  };

  server.listen(relayPort, relayHost, () => {
    if (closed) return;
    console.log(`[AIS] 🚀 Relevé démarré sur le port ${relayPort}`);
    // Élagage des suivis sur minuteur (sans appel HTTP, les tables ne seraient plus bornées).
    pruneTimer = setInterval(() => tracker.prune(Date.now()), PRUNE_MS);
    pruneTimer.unref?.();
    if (!poll) return;
    // Mémoire MMSI gardée d'un redémarrage à l'autre.
    kvReadJson(STATICS_KEY).then(({ value, failed }) => {
      if (failed) console.error('[AIS] ❌ Relecture de la mémoire MMSI impossible (Redis en panne) : démarrage sans mémoire');
      else tracker.importStatics(value, Date.now());
    }, (err) => console.error('[AIS] ❌ Relecture de la mémoire MMSI échouée :', err instanceof Error ? err.message : String(err)));
    staticsTimer = setInterval(() => {
      void saveStatics();
    }, STATICS_SAVE_MS);
    staticsTimer.unref?.();
    void pollLoop();
  });

  relayInstance = {
    port: relayPort,
    server,
    tracker,
    saveStatics,
    close() {
      closeLocalRelay();
      relayInstance = null;
      global.__aisRelayInstance = null;
    },
  };

  global.__aisRelayInstance = relayInstance;
  return relayInstance;
}

const isEntryPoint = process.argv[1] === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const relay = startRelayServer({ poll: true });
  console.log(`Relais AIS démarré sur ${getRelayHttpBaseUrl()}`);
  // Arrêt propre (systemd) : la mémoire MMSI apprise depuis la dernière sauvegarde n'est pas perdue.
  process.once('SIGTERM', () => {
    // Délai de 5 s : si l'écriture Redis se bloque, on journalise et on sort quand même (systemd n'a pas à tuer le relais).
    const timeout = new Promise((resolve) => {
      setTimeout(() => {
        console.error('[AIS] ❌ Sauvegarde de la mémoire MMSI (arrêt) sans réponse après 5 s : arrêt sans attendre');
        resolve(null);
      }, SHUTDOWN_SAVE_TIMEOUT_MS).unref?.();
    });
    Promise.race([relay.saveStatics('arrêt'), timeout]).catch(() => {}).finally(() => {
      relay.close();
      process.exit(0);
    });
  });
}
