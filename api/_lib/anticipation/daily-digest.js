// api/_lib/anticipation/daily-digest.js : une journée de presse réduite aux faits utiles aux questions du lendemain (24/12/2026).
import { parisDay } from '../../../src/services/paris-day.js';
import { departementAt } from '../geo-fr.js';
import { plain, pressTags, strikeDay } from './press-tags.js';
import { topicsOf } from './daily-topics.js';

/** @typedef {{ id: number|string, title: string, at: number, lat: number|null, lon: number|null, eventId: number|null }} Article */
/** Journée : articles relevés, faits [sujet, département, instant, événement], annonces de mobilisation [jour visé, instant].
 * @typedef {{ n: number, facts: Array<[string, string, number, string]>, calls: Array<[string, number]> }} Digest */

const CALL_RE = /\b(greve|manifestations?|mobilisations?|blocages?|gilets jaunes)\b/;

/** @param {Article[]} articles @returns {Digest} */
export function digest(articles) {
  /** @type {Map<string, [string, string, number, string]>} */
  const facts = new Map();
  /** @type {Array<[string, number]>} */
  const calls = [];
  for (const a of articles) {
    if (!Number.isFinite(a.at)) continue;
    if (CALL_RE.test(plain(a.title))) {
      const published = parisDay(a.at), day = strikeDay(a.title, published);
      if (day > published) calls.push([day, a.at]);
    }
    if (typeof a.lat !== 'number' || typeof a.lon !== 'number') continue;
    const topics = topicsOf(a.title);
    if (topics.length === 0) continue;
    const dept = departementAt(a.lat, a.lon);
    if (!dept || pressTags(a.title, dept).placeDoubt) continue;
    const event = a.eventId === null ? `i${a.id}` : String(a.eventId);
    for (const q of topics) {
      const key = `${q}|${dept}|${event}`, seen = facts.get(key);
      if (!seen || a.at < seen[2]) facts.set(key, [q, dept, a.at, event]);
    }
  }
  return { n: articles.length, facts: [...facts.values()].sort((x, y) => x[2] - y[2]), calls };
}

/** Sous ce tiers du volume habituel, la presse n'a pas vraiment été relevée. */
const BLIND_SHARE = 1 / 3;

/** Jours aveugles : panne du relevé de presse, à ne pas prendre pour des jours calmes. @param {Array<[string, number]>} volumes Jour, articles ; dans l'ordre. */
export function blindDays(volumes) {
  /** @type {Set<string>} */
  const blind = new Set();
  /** @type {number[]} */
  let usual = [];
  for (const [day, n] of volumes) {
    const sorted = [...usual].sort((a, b) => a - b);
    if (sorted.length >= 5 && n < sorted[Math.floor(sorted.length / 2)] * BLIND_SHARE) blind.add(day);
    else usual = [...usual, n].slice(-28);
  }
  return blind;
}

/**
 * Historique lu par le modèle. Un événement ne compte qu'une fois par sujet et département, à son premier article.
 * @param {Map<string, Digest>} days @param {Map<string, Record<string, Record<string, number>>>} cards Vigilance annoncée la veille, par jour visé.
 * @param {string[]} [extraBlind]
 * @returns {import('./daily-model.js').History}
 */
export function historyOf(days, cards, extraBlind = []) {
  /** @type {Map<string, import('./daily-model.js').Fact>} */
  const facts = new Map();
  /** @type {Map<string, number[]>} */
  const calls = new Map();
  const order = [...days.keys()].sort();
  for (const day of order) {
    const d = /** @type {Digest} */ (days.get(day));
    for (const [q, dept, at, event] of d.facts) {
      const key = `${q}|${dept}|${event}`, seen = facts.get(key);
      if (!seen || at < seen.at) facts.set(key, { q, dept, at, key });
    }
    for (const [target, at] of d.calls) { const l = calls.get(target); if (l) l.push(at); else calls.set(target, [at]); }
  }
  const blind = blindDays(order.map((d) => [d, /** @type {Digest} */ (days.get(d)).n]));
  for (const d of extraBlind) blind.add(d);
  return { facts: [...facts.values()], calls, vigilance: cards, blind };
}
