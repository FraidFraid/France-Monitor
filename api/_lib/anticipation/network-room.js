// api/_lib/anticipation/network-room.js : effets en chaîne en service (24/12/2026). Les liens sont réappris une fois par jour ; les causes en
// cours (presse des 48 dernières heures, vigilance d'aujourd'hui et de demain) sont relues tous les quarts d'heure.
import path from 'node:path';
import { parisDay } from '../../../src/services/paris-day.js';
import { loadVigilance } from '../meteo-vigilance.js';
import { digest, historyOf } from './daily-digest.js';
import { addDays, DEPTS, parisAt } from './daily-model.js';
import { apart, DIR, KEEP_DAYS, known, readArticles, readJson, write } from './daily-room.js';
import { TOPICS } from './daily-topics.js';
import { WEATHER, WINDOW_MS } from './links.js';
import { NETWORK } from './network-data.js';

const REFRESH_MS = 15 * 60_000;
/** Sous ce nombre d'articles en deux jours, la presse n'a pas vraiment été relevée. */
const MIN_ARTICLES = 500;
const COLOR = /** @type {const} */ ({ 2: 'jaune', 3: 'orange', 4: 'orange' });
const COLOR_WORD = /** @type {Record<number, string>} */ ({ 2: 'jaune', 3: 'orange', 4: 'rouge' });
const NAME = /** @type {Record<string, string>} */ ({ vent: 'vent violent', pluie: 'pluie et inondation', orages: 'orages', crues: 'crues', neige_verglas: 'neige et verglas' });

/** @typedef {{ cause: string, dept: string, at: string, title: string }} Active */

/** Causes en cours. La presse : le fait le plus récent par sujet et département. @param {import('./daily-digest.js').Article[]} articles @param {any} vigilance @param {number} now @returns {Active[]} */
export function activeCauses(articles, vigilance, now) {
  /** @type {Map<string, Active>} */
  const out = new Map();
  const eventOf = (/** @type {import('./daily-digest.js').Article} */ a) => (a.eventId === null ? `i${a.id}` : String(a.eventId));
  const titles = new Map([...articles].sort((a, b) => b.at - a.at).map((a) => [`${eventOf(a)}|${a.at}`, a.title]));
  for (const [q, dept, at, event] of digest(articles).facts) if (DEPTS.includes(dept) && at > now - WINDOW_MS && at <= now) out.set(`${q}|${dept}`, { cause: q, dept, at: new Date(at).toISOString(), title: titles.get(`${event}|${at}`) ?? '' });
  for (const p of vigilance?.periods ?? []) for (const d of p.departments) for (const ph of d.phenomena) {
    const cause = Object.keys(WEATHER).find((k) => /** @type {Record<string, string>} */ (WEATHER)[k] === String(ph.id)), color = COLOR[/** @type {2|3|4} */ (ph.color)];
    if (!cause || !color || !DEPTS.includes(d.code)) continue;
    const key = `${cause}|${d.code}`;
    if (color === 'jaune' && out.has(key)) continue;
    out.set(key, { cause: `${cause}_${color}`, dept: d.code, at: p.echeance === 'J1' ? new Date(parisAt(addDays(parisDay(now), 1), 0)).toISOString() : new Date(now).toISOString(), title: `Vigilance ${COLOR_WORD[ph.color]} ${NAME[cause]}, ${p.echeance === 'J1' ? 'demain' : 'aujourd’hui'}` });
  }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at));
}

let running = false;
let nextAt = 0;
/** @type {{ day: string, value: any } | null} */
let learned = null;
/** Réservé aux tests. */
export function __resetNetworkForTests() { running = false; nextAt = 0; learned = null; }
const FILE = (/** @type {string} */ root) => path.join(root, 'network.json');

/** @param {{ now?: number, root?: string, read?: typeof readArticles, vigilance?: () => Promise<any>, learn?: typeof apart }} [deps] */
export async function tickNetwork(deps = {}) {
  const now = deps.now ?? Date.now(), root = deps.root ?? DIR(), today = parisDay(now);
  if (running || now < nextAt) return;
  running = true;
  nextAt = now + REFRESH_MS;
  try {
    if (learned?.day !== today) {
      const { days, cards } = await known(root, addDays(today, -KEEP_DAYS));
      learned = { day: today, value: await (deps.learn ?? apart)({ task: 'network', history: historyOf(days, cards), days: [...days.keys()].sort(), target: today }) };
    }
    const articles = await (deps.read ?? readArticles)(now - WINDOW_MS, now);
    const vigilance = await (deps.vigilance ?? (() => loadVigilance(now)))().catch(() => null);
    await write(FILE(root), {
      madeAt: new Date(now).toISOString(), days: learned.value.days, depts: DEPTS, topics: TOPICS.map((t) => ({ id: t.id, label: t.label })),
      links: learned.value.links, habits: learned.value.habits, places: NETWORK, active: activeCauses(articles, vigilance, now), pressRead: articles.length >= MIN_ARTICLES,
    });
  } catch (e) {
    console.error('[effets en chaîne] relève impossible :', e instanceof Error ? e.message : String(e));
  } finally { running = false; }
}

export const readNetwork = (root = DIR()) => readJson(FILE(root));
