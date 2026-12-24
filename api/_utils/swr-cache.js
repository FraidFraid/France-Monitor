// api/_utils/swr-cache.js
// Cache « stale-while-revalidate » à deux étages pour les handlers API lents.
//
// Étage 1 : mémoire du process (survit tant que l'instance Vercel Fluid Compute est
//           réutilisée, perdu au cold start).
// Étage 2 : Redis (Upstash), partagé entre toutes les instances/régions — voir
//           api/_utils/redis.js (never-throw : renvoie null/no-op si Redis n'est pas configuré).
//
// Sémantique par clé :
//   - fraîche (age < ttlSec)                          → renvoyée telle quelle, cache: 'hit'.
//   - périmée mais tolérée (ttlSec <= age < ttl+stale) → on retente le producer, borné à
//     timeoutMs ; succès → valeur fraîche (cache: 'miss') ; échec/délai dépassé → on sert
//     quand même la valeur périmée (cache: 'stale'). Le producer continue en tâche de fond
//     et met à jour le cache dès qu'il aboutit, même après le délai.
//   - absente, ou trop périmée (age >= ttl+stale)      → on attend le producer sans borne de
//     temps ; en cas d'échec, on retombe sur une valeur en cache si une existe encore
//     (aussi périmée soit-elle) plutôt que de faire échouer l'appelant.
//
// Un seul producer tourne à la fois par clé au sein d'une même instance (single-flight) :
// des appels concurrents sur la même clé partagent la même promesse.
//
// Mémoire de panne (option `negativeTtlSec`, désactivée par défaut) : après un échec du producer,
// la même erreur est renvoyée sans le relancer pendant `negativeTtlSec` secondes (mémoire du process) ;
// une valeur connue, même périmée, reste servie pendant ce temps. Évite de relancer à chaque requête
// un amont en panne ou qui bloque l'adresse IP sur des requêtes répétées.
//
// Ne lève jamais à cause de Redis : les erreurs Redis sont absorbées par api/_utils/redis.js
// (get renvoie null, set ne fait rien). Ce module ne propage que les erreurs du `producer`,
// et seulement quand aucune valeur de repli n'est disponible.

import { redisGet, redisSet } from './redis.js';

/** @type {Map<string, { value: unknown, storedAt: number, bytes?: number }>} */
const memoryCache = new Map();

// Mémoire bornée (audit du 13/11/2026) : certaines clés dépendent de la requête (emprise NDWI, boîte des zones inondables,
// point d'une commune). Sans plafond, une boucle de requêtes variées faisait grossir le process sans fin. Les entrées les
// plus anciennement rangées partent d'abord.
const MEMORY_MAX_ENTRIES = 2_000;
const MEMORY_MAX_BYTES = 96 * 1024 * 1024;
let memoryBytes = 0;

/** Taille approchée d'une valeur en mémoire (longueur de son JSON). */
function approxBytes(value) {
  try {
    return typeof value === 'string' ? value.length : (JSON.stringify(value)?.length ?? 0);
  } catch {
    return 0;
  }
}

/** Range une entrée en tête de récence et évince les plus anciennes au-delà des plafonds. */
function rememberLocal(key, entry) {
  const previous = memoryCache.get(key);
  if (previous) {
    memoryBytes -= previous.bytes ?? 0;
    memoryCache.delete(key);
  }
  const bytes = entry.bytes ?? approxBytes(entry.value);
  memoryCache.set(key, { ...entry, bytes });
  memoryBytes += bytes;
  for (const [oldKey, old] of memoryCache) {
    if (memoryCache.size <= MEMORY_MAX_ENTRIES && memoryBytes <= MEMORY_MAX_BYTES) break;
    if (oldKey === key) break;
    memoryCache.delete(oldKey);
    memoryBytes -= old.bytes ?? 0;
  }
}

/** Mémoire de panne bornée elle aussi : purge des échecs échus, puis remise à zéro si la table reste pleine. */
function rememberFailure(key, memo) {
  if (failures.size >= MEMORY_MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of failures) if (now >= v.until) failures.delete(k);
    if (failures.size >= MEMORY_MAX_ENTRIES) failures.clear();
  }
  failures.set(key, memo);
}

/** @type {Map<string, Promise<unknown>>} */
const inflight = new Map();

/** Mémoire de panne la plus longue pour une connexion refusée ou coupée (erreur `kind: 'network'`). */
const NETWORK_MEMO_SEC = 60;

/** Échecs mémorisés par clé : erreur du producer et instant jusqu'auquel elle est renvoyée sans relance. */
/** @type {Map<string, { error: unknown, until: number }>} */
const failures = new Map();

/**
 * Producer gardé par la mémoire de panne : échec récent renvoyé tel quel, nouvel échec mémorisé, réussite qui l'efface.
 * @template T
 * @param {string} key
 * @param {number} negativeTtlSec
 * @param {() => Promise<T>} producer
 * @returns {() => Promise<T>}
 */
function withFailureMemo(key, negativeTtlSec, producer) {
  if (!negativeTtlSec || negativeTtlSec <= 0) return producer;
  return async () => {
    const memo = failures.get(key);
    if (memo && Date.now() < memo.until) throw memo.error;
    try {
      const value = await producer();
      failures.delete(key);
      return value;
    } catch (error) {
      // Panne de connexion : relancée après une minute au plus. Un hôte qui refuse la connexion ne nous bloque pas, il est indisponible
      // un instant ; attendre 5 minutes privait le site de vigilance météo (24/12/2026).
      const seconds = /** @type {{ kind?: string }} */ (error)?.kind === 'network' ? Math.min(negativeTtlSec, NETWORK_MEMO_SEC) : negativeTtlSec;
      rememberFailure(key, { error, until: Date.now() + seconds * 1000 });
      throw error;
    }
  };
}

const DEFAULT_REDIS_CLIENT = { get: redisGet, set: redisSet };

/**
 * Exécute `producer` une seule fois par clé, même si plusieurs appels concurrents
 * arrivent avant qu'il n'aboutisse (single-flight au sein de cette instance).
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} producer
 * @returns {Promise<T>}
 */
function runSingleFlight(key, producer) {
  const existing = inflight.get(key);
  if (existing) return /** @type {Promise<T>} */ (existing);

  const p = Promise.resolve()
    .then(() => producer())
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

/**
 * Attend `promise` avec un budget de temps. Ne rejette jamais et ne provoque jamais
 * d'unhandled rejection (la promesse d'origine peut continuer à vivre après le délai).
 * @template T
 * @param {Promise<T>} promise
 * @param {number} timeoutMs
 * @returns {Promise<{ ok: true, value: T } | { ok: false, error?: unknown, timedOut?: boolean }>}
 */
function raceWithTimeout(promise, timeoutMs) {
  const settled = promise.then(
    (value) => /** @type {const} */ ({ ok: true, value }),
    (error) => /** @type {const} */ ({ ok: false, error }),
  );

  if (!timeoutMs || timeoutMs <= 0) return settled;

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, timedOut: true }), timeoutMs);
  });

  return Promise.race([settled, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {{ get(key: string): Promise<string | null> }} redisClient
 * @param {string} key
 * @returns {Promise<{ value: unknown, storedAt: number } | null>}
 */
async function readRedis(redisClient, key) {
  const raw = await redisClient.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.storedAt === 'number' && 'value' in parsed) {
      return parsed;
    }
  } catch {
    // Valeur corrompue : traitée comme absente plutôt que de faire planter l'appelant.
  }
  return null;
}

/**
 * @param {{ set(key: string, value: string, ttlSec: number): Promise<void> }} redisClient
 * @param {string} key
 * @param {unknown} value
 * @param {number} storedAt
 * @param {number} ttlTotalSec
 */
async function writeRedis(redisClient, key, value, storedAt, ttlTotalSec) {
  try {
    await redisClient.set(key, JSON.stringify({ value, storedAt }), Math.max(1, Math.round(ttlTotalSec)));
  } catch {
    // Best-effort — un échec Redis ne doit jamais faire échouer le handler.
  }
}

/**
 * @param {string} key
 * @param {{
 *   ttlSec: number,
 *   staleSec?: number,
 *   timeoutMs?: number,
 *   negativeTtlSec?: number,
 *   redis?: { get(key: string): Promise<string | null>, set(key: string, value: string, ttlSec: number): Promise<void> },
 * }} options
 * @param {() => Promise<any>} rawProducer
 * @returns {Promise<{ value: any, cache: 'hit' | 'stale' | 'miss', ageSec: number }>}
 */
export async function getOrRefresh(key, options, rawProducer) {
  const { ttlSec, staleSec = 0, timeoutMs = 8_000, negativeTtlSec = 0, redis = DEFAULT_REDIS_CLIENT } = options;
  const producer = withFailureMemo(key, negativeTtlSec, rawProducer);

  let entry = memoryCache.get(key) ?? null;
  if (!entry) {
    const fromRedis = await readRedis(redis, key);
    if (fromRedis) {
      entry = fromRedis;
      rememberLocal(key, entry);
    }
  }

  const ageSec = entry ? (Date.now() - entry.storedAt) / 1000 : Infinity;

  const persist = async (value) => {
    const storedAt = Date.now();
    rememberLocal(key, { value, storedAt });
    await writeRedis(redis, key, value, storedAt, ttlSec + staleSec);
  };

  // Fraîche : pas besoin de solliciter le producer.
  if (entry && ageSec < ttlSec) {
    return { value: entry.value, cache: 'hit', ageSec };
  }

  // Périmée mais tolérée : on tente un rafraîchissement borné dans le temps, et on
  // persiste dès que le producer aboutit — même si ça arrive après le délai imparti.
  if (entry && ageSec < ttlSec + staleSec) {
    const shared = runSingleFlight(key, producer);
    shared.then((value) => persist(value), () => {});

    const outcome = await raceWithTimeout(shared, timeoutMs);
    if (outcome.ok) {
      return { value: outcome.value, cache: 'miss', ageSec: 0 };
    }
    return { value: entry.value, cache: 'stale', ageSec };
  }

  // Absente, ou trop périmée pour être servie telle quelle : on attend le producer.
  try {
    const value = await runSingleFlight(key, producer);
    await persist(value);
    return { value, cache: 'miss', ageSec: 0 };
  } catch (error) {
    if (entry) {
      // Le producer échoue mais une valeur (aussi périmée soit-elle) existe encore :
      // on la sert plutôt que de faire échouer l'appelant.
      return { value: entry.value, cache: 'stale', ageSec };
    }
    throw error;
  }
}

/** Réservé aux tests : vide les caches mémoire/single-flight entre deux scénarios. */
export function __resetSwrCacheForTests() {
  memoryCache.clear();
  memoryBytes = 0;
  inflight.clear();
  failures.clear();
}
