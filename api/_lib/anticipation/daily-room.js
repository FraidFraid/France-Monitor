// api/_lib/anticipation/daily-room.js : questions du lendemain en service (24/12/2026). Chaque soir après 18 h : la presse des derniers jours
// est réduite aux faits utiles, le modèle réapprend sur tout ce qui a été jugé, et l'annonce du lendemain est figée sur disque avant les faits.
// Le bilan public ne compte que ces annonces figées ; le rejeu sur l'historique est montré à part, sous son nom.
import { existsSync } from 'node:fs';
import { link, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { parisDay } from '../../../src/services/paris-day.js';
import { openDb } from '../db.js';
import { loadVigilance } from '../meteo-vigilance.js';
import { digest, historyOf } from './daily-digest.js';
import { scoreOf } from './daily-learn.js';
import { addDays, CUTOFF_HOUR, DEPTS, outcomes, parisAt } from './daily-model.js';
import { TOPICS } from './daily-topics.js';
import { parisHour } from './note.js';

/** @typedef {import('./daily-digest.js').Digest} Digest */
/** @typedef {import('./daily-digest.js').Article} Article */

export const DIR = () => path.join(process.env.ANTICIPATION_DIR || '/var/lib/francemonitor/data/anticipation', 'questions');
/** Jours d'historique gardés pour apprendre, et jours relus en base au plus en un passage. */
export const KEEP_DAYS = 180;
const MAX_READ = 90;
/** Une journée est définitive six heures après sa fin : les articles tardifs sont alors relevés. */
const SETTLE_MS = 6 * 3_600_000;
const RETRY_MS = 15 * 60_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const errMsg = (/** @type {unknown} */ e) => (e instanceof Error ? e.message : String(e));
export const readJson = async (/** @type {string} */ file) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; } };
const listDays = async (/** @type {string} */ dir) => (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, 10)).filter((d) => DAY_RE.test(d)).sort();

/** Écriture atomique. `once` : une annonce déjà figée n'est jamais remplacée. */
export async function write(/** @type {string} */ file, /** @type {unknown} */ value, once = false) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value)}\n`, 'utf8');
  try {
    if (!once) await unlink(file).catch(() => {});
    await link(tmp, file);
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EEXIST') throw e;
  } finally { await unlink(tmp).catch(() => {}); }
}

/** Articles parus dans l'intervalle, tels que la base les a. @returns {Promise<Article[]>} */
export async function readArticles(/** @type {number} */ from, /** @type {number} */ to) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('base de presse non configurée');
  const rows = await openDb(url).query('SELECT id, title, published_at, lat, lon, event_id FROM news_items WHERE published_at >= $1 AND published_at < $2', [new Date(from).toISOString(), new Date(to).toISOString()]);
  const num = (/** @type {any} */ v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  return /** @type {any[]} */ (rows).map((r) => ({ id: String(r.id), title: String(r.title ?? ''), at: new Date(r.published_at).getTime(), lat: num(r.lat), lon: num(r.lon), eventId: num(r.event_id) }));
}

/** Vigilance annoncée pour `day`, par phénomène puis département (niveaux 2 à 4) ; null si la carte ne le couvre pas. */
export function cardFor(/** @type {any} */ vigilance, /** @type {string} */ day) {
  const p = vigilance?.periods?.find((/** @type {any} */ x) => x.echeance === 'J1' && parisDay(Date.parse(x.end) - 1) === day);
  if (!p) return null;
  /** @type {Record<string, Record<string, number>>} */
  const out = {};
  for (const d of p.departments) for (const ph of d.phenomena) (out[ph.id] ??= {})[d.code] = ph.color;
  return out;
}

/** @returns {Promise<ReturnType<typeof import('./daily-learn.js').runLearning>>} */
function learnApart(/** @type {any} */ history, /** @type {string[]} */ days, /** @type {string} */ target) {
  return apart({ history, days, target });
}

/** Calcul long dans un fil séparé. @param {any} workerData @returns {Promise<any>} */
export function apart(workerData) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./daily-worker.js', import.meta.url), { workerData });
    w.once('message', resolve);
    w.once('error', reject);
    w.once('exit', (code) => { if (code !== 0) reject(new Error(`apprentissage interrompu (${code})`)); });
  });
}

/** Journées connues : l'historique livré avec le code, puis celles relevées sur ce serveur. @returns {Promise<{ days: Map<string, Digest>, cards: Map<string, any> }>} */
export async function known(/** @type {string} */ root, /** @type {string} */ from) {
  const { SEED } = await import('./daily-seed-data.js');
  const days = new Map(Object.entries(/** @type {Record<string, Digest>} */ (SEED.days)));
  const cards = new Map(Object.entries(/** @type {Record<string, any>} */ (SEED.cards)));
  for (const d of await listDays(path.join(root, 'days'))) { const v = await readJson(path.join(root, 'days', `${d}.json`)); if (v) days.set(d, v); }
  for (const d of await listDays(path.join(root, 'cards'))) { const v = await readJson(path.join(root, 'cards', `${d}.json`)); if (v) cards.set(d, v); }
  for (const d of [...days.keys()]) if (d < from) days.delete(d);
  return { days, cards };
}

/** Relève les journées terminées qui manquent. @returns {Promise<Map<string, Digest>>} */
async function refreshDays(/** @type {string} */ root, /** @type {Map<string, Digest>} */ days, /** @type {number} */ now, /** @type {typeof readArticles} */ read) {
  const today = parisDay(now);
  const last = [...days.keys()].sort().at(-1) ?? addDays(today, -MAX_READ);
  let day = last < addDays(today, -MAX_READ) ? addDays(today, -MAX_READ) : last;
  // Du dernier jour connu à hier : une journée lue avant d'être définitive est relue.
  for (day = addDays(day, 1); day < today; day = addDays(day, 1)) {
    const end = parisAt(addDays(day, 1), 0);
    const value = digest(await read(parisAt(day, 0), end));
    days.set(day, value);
    if (now - end >= SETTLE_MS) await write(path.join(root, 'days', `${day}.json`), value);
  }
  return days;
}

/** @typedef {{ now?: number, root?: string, read?: typeof readArticles, vigilance?: () => Promise<any>, learn?: typeof learnApart }} Deps */

let running = false;
let retryAt = 0;
let doneFor = '';
/** @type {{ key: string, value: any } | null} */
let memo = null;
/** Réservé aux tests. */
export function __resetDailyForTests() { running = false; retryAt = 0; doneFor = ''; memo = null; }

/** Annonce du lendemain, une fois par soir. Ne lève jamais : un échec est réessayé un quart d'heure plus tard. @param {Deps} [deps] */
export async function tickDaily(deps = {}) {
  const now = deps.now ?? Date.now(), root = deps.root ?? DIR();
  const today = parisDay(now), target = addDays(today, 1), file = path.join(root, 'forecasts', `${target}.json`);
  if (running || now < retryAt || doneFor === target || parisHour(now) < CUTOFF_HOUR) return;
  if (existsSync(file)) { doneFor = target; return; }
  running = true;
  try {
    const read = deps.read ?? readArticles;
    const { days, cards } = await known(root, addDays(today, -KEEP_DAYS));
    await refreshDays(root, days, now, read);
    const past = [...days.keys()].sort();
    const partial = digest(await read(parisAt(today, 0), parisAt(today, CUTOFF_HOUR)));
    // Journée en cours : à 18 h, environ les trois quarts des articles du jour sont parus.
    const blindNow = historyOf(new Map([...days, [today, { ...partial, n: Math.round(partial.n / 0.75) }]]), cards).blind.has(today);
    days.set(today, partial);
    const card = await (deps.vigilance ?? (() => loadVigilance(now)))().then((v) => cardFor(v, target)).catch(() => null);
    if (card) { cards.set(target, card); await write(path.join(root, 'cards', `${target}.json`), card, true); }
    const history = historyOf(new Map([...days].filter(([d]) => d !== today)), cards, blindNow ? [today] : []);
    // Les faits d'aujourd'hui servent d'indices, jamais de verdict : la journée n'est pas finie.
    history.facts = historyOf(days, cards).facts;
    history.calls = historyOf(days, cards).calls;
    const result = await (deps.learn ?? learnApart)(history, past, target);
    await write(file, { day: target, madeAt: new Date(now).toISOString(), vigilanceRead: card !== null, blind: blindNow, ...result }, true);
    doneFor = target;
    memo = null;
  } catch (e) {
    retryAt = now + RETRY_MS;
    console.error('[questions du lendemain] annonce non écrite :', errMsg(e));
  } finally { running = false; }
}

const round = (/** @type {number} */ p) => Math.round(p * 10_000) / 10_000;

/** Réponse publique : annonce la plus récente, contrôle des annonces figées, rejeu. null tant qu'aucune annonce n'existe. @param {Deps} [deps] */
export async function readDaily(deps = {}) {
  const now = deps.now ?? Date.now(), root = deps.root ?? DIR(), today = parisDay(now);
  const made = await listDays(path.join(root, 'forecasts'));
  const judgedDays = await listDays(path.join(root, 'days'));
  const day = made.at(-1);
  if (!day) return null;
  const key = `${day}|${judgedDays.at(-1) ?? ''}|${today}`;
  if (memo?.key === key) return memo.value;
  const latest = await readJson(path.join(root, 'forecasts', `${day}.json`));
  if (!latest) return null;
  const { days, cards } = await known(root, addDays(today, -KEEP_DAYS));
  const history = historyOf(days, cards);
  /** @type {Array<{ day: string, published: number[], habit: number[], y: number[] }>} */
  const rows = [];
  for (const d of made) {
    // Jugé seulement sur une journée définitive et réellement relevée.
    if (!judgedDays.includes(d) || history.blind.has(d)) continue;
    const f = await readJson(path.join(root, 'forecasts', `${d}.json`));
    for (const [id, t] of Object.entries(/** @type {Record<string, any>} */ (f?.topics ?? {}))) rows.push({ day: d, published: t.probs, habit: t.habit, y: outcomes(history, id, d) });
  }
  const value = {
    day, madeAt: latest.madeAt, current: day >= today, blind: latest.blind === true, vigilanceRead: latest.vigilanceRead === true, depts: DEPTS,
    topics: TOPICS.filter((t) => latest.topics[t.id]).map((t) => {
      const v = latest.topics[t.id];
      return { id: t.id, label: t.label, ask: t.ask, learned: v.used === 'modele', probs: v.probs.map(round), habit: v.habit.map(round) };
    }),
    live: rows.length > 0 ? scoreOf(rows) : null,
    replay: latest.replay,
  };
  memo = { key, value };
  return value;
}
