// api/_lib/anticipation/network-learn.js : liens et habitudes du réseau des effets en chaîne, réappris chaque jour (24/12/2026).
import { features } from './daily-model.js';
import { TOPICS } from './daily-topics.js';
import { measureLinks } from './links.js';
import { NETWORK } from './network-data.js';

const RAIL = Object.fromEntries(Object.entries(NETWORK).map(([d, v]) => [d, v.rail]));

/** @param {import('./daily-model.js').History} history @param {string[]} days Journées terminées. @param {string} target Jour courant. */
export function learnNetwork(history, days, target) {
  const { links, days: usable } = measureLinks(history, days, RAIL);
  const habits = Object.fromEntries(TOPICS.map((t) => [t.id, features(history, t.id, target, days[0]).map((f) => Math.round(f.base * 10_000) / 10_000)]));
  return { links, days: usable, habits };
}
