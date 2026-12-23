// api/_lib/anticipation/calibration.js : le mot d'une hypothèse, recalé sur ce qui est arrivé (23 et 24/12/2026).
// « Possibilité réelle » (40 à 50 %) n'arrivait que dans 21 % des cas en décembre. La règle propose son mot ; l'historique des hypothèses
// COMPARABLES l'abaisse, ou le relève d'un cran au plus. Comparables : même règle, même portée (nationale ou départementale : l'extension
// nationale des incidents dans les lycées est arrivée 10 fois sur 11, les hypothèses par département 22 sur 114), puis même situation
// (un signe constaté ou non), puis même mot. Les effectifs étant petits, chaque fréquence est ramenée vers la plus générale. Seules les
// hypothèses closes avant l'ouverture comptent, le calcul se rejoue à l'identique (tests/anticipation-calibration.test.ts). Aucune IA.
import { WORDS, peakWordOf } from './probability.js';

/** @typedef {import('./probability.js').Word} Word */
/** @typedef {import('./registry.js').Scenario} Scenario */
/** @typedef {{ ruleId: string, national: boolean, sign: boolean, official?: boolean }} Profile Règle, portée, signe constaté, vigilance officielle orange ou rouge. */

/** Poids, en nombre de cas, de la fréquence plus générale face à la plus précise. */
const KEEP = 10;
/** Cas jugés au minimum : comparables (sinon le mot est gardé), pour l'ensemble, et comparables pour relever un mot. */
export const MIN_RULE = 5;
export const MIN_ALL = 20;
export const MIN_RAISE = 10;
/** Mot le plus bas attribué : sous ce seuil, les effectifs ne permettent pas de trancher. */
const LOWEST = WORDS.indexOf('tres_peu_probable');
/** Limite haute de chaque mot : milieu entre sa fourchette et la suivante. */
const UPPER = [0.075, 0.225, 0.375, 0.525, 0.775, 0.925, Infinity];

/** Mot proposé par la règle au plus haut, avant recalage ; les scénarios anciens n'ont que le mot publié, qui était celui de la règle. */
const proposed = (/** @type {Scenario} */ s) => peakWordOf({ word: s.ruleWord ?? s.word, peakWord: s.ruleWord ? undefined : s.peakWord });
const arrivals = (/** @type {Scenario[]} */ l) => l.filter((s) => s.status === 'arrive').length;
const isNational = (/** @type {Scenario} */ s) => !(Array.isArray(s.zone?.dept) && s.zone.dept.length > 0);
const hasSign = (/** @type {Scenario} */ s) => (Array.isArray(s.bascules) ? s.bascules : []).some((b) => b?.state === 'atteint');

/**
 * @param {Word} word Mot de la règle, plancher appliqué.
 * @param {Profile} profile
 * @param {Iterable<Scenario>} scenarios Tous les scénarios connus.
 * @param {number} at Ouverture de l'hypothèse (ms) : rien de ce qui a été jugé ensuite n'est lu.
 * @returns {{ word: Word, why: string|null }}
 */
export function calibrate(word, profile, scenarios, at) {
  const keep = { word, why: null };
  const past = [...scenarios].filter((s) => (s.status === 'arrive' || s.status === 'pas_arrive') && Date.parse(s.closedAt ?? '') < at);
  const scope = past.filter((s) => s.ruleId === profile.ruleId && isNational(s) === profile.national);
  if (past.length < MIN_ALL || scope.length < MIN_RULE) return keep;
  const situation = scope.filter((s) => hasSign(s) === profile.sign);
  const same = situation.filter((s) => proposed(s) === word);
  // Dix petites crues sans dégât ne disent rien d'une crue en rouge : il faut des cas jugés au même mot.
  if (profile.official && same.length < MIN_RULE) return keep;
  let rate = arrivals(past) / past.length;
  let wider = past.length;
  for (const pool of [scope, situation, same]) {
    if (pool.length === wider) continue; // mêmes cas que le groupe précédent : ne pas les compter deux fois
    rate = (arrivals(pool) + KEEP * rate) / (pool.length + KEEP);
    wider = pool.length;
  }
  // Effectif affiché : la situation si elle a assez de cas, sinon la portée.
  const shown = situation.length >= MIN_RULE ? situation : scope;
  const now = WORDS.indexOf(word);
  const highest = shown.length >= MIN_RAISE ? now + 1 : now;
  const i = Math.min(highest, Math.max(LOWEST, UPPER.findIndex((u) => rate < u)));
  if (i === now) return keep;
  const n = arrivals(shown);
  return { word: WORDS[i], why: `${i < now ? 'abaissé' : 'relevé'} d'après le bilan : ${n === 0 ? 'aucune arrivée' : `${n} arrivée${n > 1 ? 's' : ''}`} sur ${shown.length} hypothèses comparables` };
}
