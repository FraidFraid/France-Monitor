/**
 * api/_lib/db.js : accès PostgreSQL + utilitaires d'ingestion.
 * Node runtime uniquement (node:crypto, pg, @neondatabase/serverless).
 *
 * La base de production est sur la VM (décembre 2026) : le palier gratuit Neon suspendait la base au-delà de 5 Go de transfert par
 * mois (octobre, novembre, décembre). Une adresse *.neon.tech passe encore par le pilote HTTP Neon (retour arrière possible).
 */

import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import pg from 'pg';

/** Une connexion par adresse : le groupe de connexions pg est partagé par toutes les routes du processus. @type {Map<string, ReturnType<typeof neon>>} */
const clients = new Map();

/** @param {string} url */
export function isNeonUrl(url) {
  try {
    return new URL(url).hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

/**
 * Même forme d'appel que le pilote Neon : sql`… ${valeur}` et sql.query(texte, paramètres), qui rendent les lignes.
 * Chaque valeur devient un paramètre $n, jamais du texte SQL.
 * @param {{ query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }} pool
 */
export function sqlFromPool(pool) {
  /** @param {string} text @param {unknown[]} [params] */
  const query = async (text, params = []) => (await pool.query(text, params)).rows;
  /** @param {TemplateStringsArray} strings @param {...unknown} params */
  const sql = (strings, ...params) => query(strings.reduce((text, part, i) => `${text}$${i}${part}`), params);
  return Object.assign(sql, { query });
}

/**
 * Client SQL pour une adresse PostgreSQL (gardé et réutilisé).
 * @param {string} url
 * @returns {ReturnType<typeof neon>}
 */
export function openDb(url) {
  const known = clients.get(url);
  if (known) return known;
  let client;
  if (isNeonUrl(url)) {
    client = neon(url);
  } else {
    const pool = new pg.Pool({ connectionString: url, max: 8, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 30_000, allowExitOnIdle: true, statement_timeout: 60_000 });
    // Sans écouteur, une connexion inactive coupée (redémarrage de PostgreSQL) arrêterait tout le processus d'API.
    pool.on('error', (err) => console.error('[db] connexion inactive perdue :', err.message));
    client = /** @type {ReturnType<typeof neon>} */ (/** @type {unknown} */ (sqlFromPool(pool)));
  }
  clients.set(url, client);
  return client;
}

/**
 * Retourne le client SQL (tagged-template + .query()).
 * Lève une erreur claire si DATABASE_URL est absent — à appeler
 * UNIQUEMENT dans le handler (jamais au chargement du module).
 * @returns {ReturnType<typeof neon>}
 */
export function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set: configure the PostgreSQL connection string');
  }
  return openDb(process.env.DATABASE_URL);
}

/** @returns {boolean} */
export function hasDatabaseUrl() {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Hash de dédoublonnage d'un item news : sha256(feedId|link|title), hex.
 * @param {string} feedId
 * @param {string} link
 * @param {string} title
 * @returns {string}
 */
export function contentHash(feedId, link, title) {
  return createHash('sha256').update(`${feedId}|${link}|${title}`, 'utf8').digest('hex');
}

/** Backoff feed en échec : 2 min → 5 min → 10 min (plafonné). */
const BACKOFF_STEPS_MS = [2 * 60_000, 5 * 60_000, 10 * 60_000];

/**
 * Durée de cooldown (ms) après `consecutiveFailures` échecs consécutifs.
 * 0 échec → 0 ms ; 1 → 2 min ; 2 → 5 min ; ≥3 → 10 min (plafond).
 * Fonction pure (testée par scripts/test-ingest.mjs).
 * @param {number} consecutiveFailures
 * @returns {number}
 */
export function computeBackoffMs(consecutiveFailures) {
  if (!Number.isFinite(consecutiveFailures) || consecutiveFailures <= 0) return 0;
  const idx = Math.min(Math.floor(consecutiveFailures), BACKOFF_STEPS_MS.length) - 1;
  return BACKOFF_STEPS_MS[idx];
}

/**
 * Slug déterministe (kebab-case, sans accents) pour les ids de feeds.
 * "L'Obs" → "l-obs", "NC la 1ère" → "nc-la-1ere".
 * @param {string} name
 * @returns {string}
 */
export function slugifyFeedId(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
