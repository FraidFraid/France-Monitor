// api/_lib/anticipation/daily-learn.js : apprentissage, contrôle et choix de la probabilité publiée (24/12/2026).
// Pour chaque sujet, le modèle est rejoué jour après jour comme s'il était en service : appris sur les jours déjà jugés, comparé à
// l'habitude récente du département sur le jour suivant. Il n'est publié qu'après avoir battu cette habitude ; s'il perd son avance, l'outil
// revient seul à l'habitude. Aucun réglage par sujet : les deux réglages ont été choisis sur octobre et novembre 2026, pour tous.
import { features, fit, outcomes, predict, PRIOR } from './daily-model.js';

/** @typedef {import('./daily-model.js').History} History */
/** @typedef {{ day: string, model: number[], habit: number[], published: number[], y: number[], used: 'modele'|'habitude' }} Judged */

export const RIDGE = 30;
/** Demi-vie, en jours, du poids d'un cas dans l'apprentissage. */
export const FORGET = 30;
/** Jours d'historique avant la première annonce, puis entre deux apprentissages. */
export const WARM_DAYS = 18;
export const REFIT_DAYS = 3;
/** Avance exigée pour publier le modèle : assez de jours, assez de faits, et 1 % d'erreur en moins. */
export const MIN_JUDGED_DAYS = 14;
export const MIN_EVENTS = 15;
export const MIN_GAIN = 0.01;

const sq = (/** @type {number[]} */ p, /** @type {number[]} */ y) => p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0);

/** Le modèle a-t-il fait ses preuves sur ces jours ? @param {Array<Pick<Judged, 'model'|'habit'|'y'>>} past */
export function proven(past) {
  if (past.length < MIN_JUDGED_DAYS || past.reduce((n, r) => n + r.y.reduce((a, b) => a + b, 0), 0) < MIN_EVENTS) return false;
  const model = past.reduce((n, r) => n + sq(r.model, r.y), 0), habit = past.reduce((n, r) => n + sq(r.habit, r.y), 0);
  return model < habit * (1 - MIN_GAIN);
}

/**
 * Rejoue un sujet sur tout l'historique, puis annonce `target`. @param {History} h @param {string} q
 * @param {string[]} days Jours consécutifs entièrement jugés, du plus ancien au plus récent. @param {string|null} target Jour à annoncer.
 * @returns {{ judged: Judged[], next: { probs: number[], used: 'modele'|'habitude', weights: number[] } | null }}
 */
export function learn(h, q, days, target) {
  const start = days[0];
  const usable = days.slice(3).filter((d) => !h.blind.has(d));
  const rows = usable.map((d) => ({ d, f: features(h, q, d, start), y: outcomes(h, q, d) }));
  /** @type {Judged[]} */
  const judged = [];
  let w = [...PRIOR];
  const train = (/** @type {number} */ end, /** @type {string} */ day) => {
    const X = [], y = [], c = [];
    for (const r of rows.slice(0, end)) {
      const age = (Date.parse(day) - Date.parse(r.d)) / 86_400_000;
      for (const [k, f] of r.f.entries()) { X.push(f.x); y.push(r.y[k]); c.push(0.5 ** (age / FORGET)); }
    }
    return fit(X, y, RIDGE, c);
  };
  // La veille du jour annoncé n'est pas finie à 18 h : on n'apprend ni ne juge dessus.
  const before = (/** @type {string} */ day) => { const eve = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10); return rows.filter((r) => r.d < eve).length; };
  for (let i = WARM_DAYS; i < rows.length; i += 1) {
    const { d, f, y } = rows[i], end = before(d);
    if ((i - WARM_DAYS) % REFIT_DAYS === 0) w = train(end, d);
    const model = f.map((r) => predict(w, r.x)), habit = f.map((r) => r.recent);
    const used = proven(judged.filter((r) => r.day < rows[end]?.d)) ? 'modele' : 'habitude';
    judged.push({ day: d, model, habit, published: used === 'modele' ? model : habit, y, used });
  }
  if (!target) return { judged, next: null };
  const end = before(target), f = features(h, q, target, start);
  const used = proven(judged) ? 'modele' : 'habitude';
  const weights = train(end, target);
  return { judged, next: { probs: f.map((r) => (used === 'modele' ? predict(weights, r.x) : r.recent)), used, weights } };
}
