// src/services/cascade.js : effets en chaîne (24/12/2026). Module pur, commun au serveur et au navigateur : « et si » se calcule sur place.
// Un chiffre n'est donné que pour un lien confirmé par l'historique ; les probabilités du deuxième rang sont conditionnelles (« si cela arrive »).

/**
 * @typedef {{ cause: string, effect: string, why: string, where: 'ici'|'region'|'rail', cases: number, days: number, hits: number, usual: number, lift: number, proven: boolean }} Link
 * @typedef {{ effect: string, why: string, p: number|null, usual: number|null, link: Link, then: Step[] }} Step
 */

const MAX_P = 0.9;
/** Poids de l'habitude dans un taux observé : dix cas. */
const SHRINK = 10;
/** Habitude moyenne la plus basse prise en compte, pour ne pas diviser par presque rien. */
const MIN_USUAL = 0.005;
/** Habitude d'un jour ramenée à deux jours. */
export const twoDays = (/** @type {number} */ p) => 1 - (1 - p) ** 2;

/**
 * Chance de la suite : taux observé après la cause, ajusté au département par la racine de son habitude rapportée à l'habitude moyenne.
 * Formule choisie sur des journées tenues à l'écart (3 244 cas) : 390 suites annoncées pour 370 vues, 211 par l'habitude seule. Multiplier
 * l'habitude récente donnait 156, et 1 % d'inondation sous une vigilance orange dans un département épargné ces derniers jours.
 */
export function chance(/** @type {Link} */ link, /** @type {number} */ usual) {
  const rate = (link.hits + SHRINK * link.usual) / (link.cases + SHRINK);
  return Math.min(MAX_P, Math.max(usual, rate * Math.sqrt(usual / Math.max(link.usual, MIN_USUAL))));
}

/** @param {Link} link @param {number|undefined} daily Habitude quotidienne de l'effet dans le département. */
function step(link, daily) {
  const usual = typeof daily === 'number' ? twoDays(daily) : null;
  return { effect: link.effect, why: link.why, p: link.proven && usual !== null ? chance(link, usual) : null, usual, link, then: /** @type {Step[]} */ ([]) };
}
const byChance = (/** @type {Step} */ a, /** @type {Step} */ b) => (b.p ?? -1) - (a.p ?? -1) || (b.usual ?? 0) - (a.usual ?? 0);

/**
 * Suites d'une cause dans un département, sur deux rangs. Un effet déjà au premier rang n'est pas répété plus loin.
 * @param {string} cause @param {Link[]} links @param {(topic: string) => number|undefined} habit
 * @returns {Step[]}
 */
export function cascade(cause, links, habit) {
  const here = links.filter((l) => l.where === 'ici');
  const first = here.filter((l) => l.cause === cause).map((l) => step(l, habit(l.effect))).sort(byChance);
  const done = new Set([cause.replace(/_(orange|jaune)$/, ''), cause, ...first.map((s) => s.effect)]);
  for (const s of first) s.then = here.filter((l) => l.cause === s.effect && !done.has(l.effect)).map((l) => step(l, habit(l.effect))).sort(byChance);
  return first;
}

/** Ampleur attendue d'une cause : combien elle ajoute, au total, à ses suites prouvées. Sert à classer ce qui est en cours. */
export function weight(/** @type {Step[]} */ steps) {
  return steps.reduce((n, s) => n + (s.p === null || s.usual === null ? 0 : Math.max(0, s.p - s.usual)), 0);
}
