// api/_lib/anticipation/calibration.js : le mot d'une hypothèse, recalé sur ce qui est arrivé (23/12/2026).
// « Possibilité réelle » (40 à 50 %) n'arrivait que dans 21 % des cas en décembre. La règle propose toujours son mot ; l'historique de
// cette même règle peut l'abaisser, jamais le relever. Les effectifs étant petits, la fréquence est ramenée vers celle de l'ensemble
// (KEEP cas de poids). Seules les hypothèses closes avant l'ouverture comptent : le mot ne bouge pas en cours de route et le calcul se
// rejoue à l'identique (tests/anticipation-calibration.test.ts). Aucune IA.
import { WORDS, peakWordOf } from './probability.js';

/** @typedef {import('./probability.js').Word} Word */
/** @typedef {import('./registry.js').Scenario} Scenario */

/** Poids, en nombre de cas, de la fréquence plus générale face à la plus précise. */
const KEEP = 10;
/** Cas jugés au minimum : pour la règle (sinon son mot est gardé) et pour l'ensemble. */
export const MIN_RULE = 5;
export const MIN_ALL = 20;
/** Mot le plus bas attribué : sous ce seuil, les effectifs ne permettent pas de trancher. */
const LOWEST = WORDS.indexOf('tres_peu_probable');
/** Limite haute de chaque mot : milieu entre sa fourchette et la suivante. */
const UPPER = [0.075, 0.225, 0.375, 0.525, 0.775, 0.925, Infinity];

/** Mot proposé par la règle au plus haut, avant recalage ; les scénarios anciens n'ont que le mot publié, qui était celui de la règle. */
const proposed = (/** @type {Scenario} */ s) => peakWordOf({ word: s.ruleWord ?? s.word, peakWord: s.ruleWord ? undefined : s.peakWord });
const arrivals = (/** @type {Scenario[]} */ l) => l.filter((s) => s.status === 'arrive').length;

/**
 * @param {Word} word Mot de la règle, plancher appliqué.
 * @param {string} ruleId
 * @param {Iterable<Scenario>} scenarios Tous les scénarios connus.
 * @param {number} at Ouverture de l'hypothèse (ms) : rien de ce qui a été jugé ensuite n'est lu.
 * @param {boolean} [strong] Vigilance officielle orange ou rouge, ou signe déjà constaté : seuls des cas jugés au même mot peuvent alors abaisser.
 *   Dix petites crues sans dégât ne disent rien d'une crue en rouge.
 * @returns {{ word: Word, why: string|null }}
 */
export function calibrate(word, ruleId, scenarios, at, strong = false) {
  const past = [...scenarios].filter((s) => (s.status === 'arrive' || s.status === 'pas_arrive') && Date.parse(s.closedAt ?? '') < at);
  const rule = past.filter((s) => s.ruleId === ruleId);
  if (past.length < MIN_ALL || rule.length < MIN_RULE) return { word, why: null };
  const same = rule.filter((s) => proposed(s) === word);
  if (strong && same.length < MIN_RULE) return { word, why: null };
  const all = arrivals(past) / past.length;
  const ofRule = (arrivals(rule) + KEEP * all) / (rule.length + KEEP);
  const rate = (arrivals(same) + KEEP * ofRule) / (same.length + KEEP);
  const i = Math.min(WORDS.indexOf(word), Math.max(LOWEST, UPPER.findIndex((u) => rate < u)));
  if (WORDS[i] === word) return { word, why: null };
  const n = arrivals(rule);
  return { word: WORDS[i], why: `abaissé d'après le bilan : ${n === 0 ? 'aucune arrivée' : `${n} arrivée${n > 1 ? 's' : ''}`} sur ${rule.length} hypothèses de ce type` };
}
