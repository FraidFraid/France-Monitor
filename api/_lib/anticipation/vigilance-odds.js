// api/_lib/anticipation/vigilance-odds.js : fréquence réelle d'une vigilance annoncée la veille, et habitude de la saison (23/12/2026).
// Comptes bruts sur l'archive de Météo-France : aucune probabilité estimée à la main. Sous MIN_DAYS jours distincts, rien n'est rendu.
import { ODDS, ODDS_META, USUAL, USUAL_DAYS } from './vigilance-odds-data.js';

/** Un épisode couvre beaucoup de départements : c'est le nombre de jours qui fait la preuve, pas celui des cases. */
export const MIN_DAYS = 20;

/**
 * @param {string|number} phenomenon @param {number} color Niveau annoncé : 2 jaune, 3 orange, 4 rouge.
 * @param {'matin'|'soir'} slot Prévision lue avant ou après la publication de l'après-midi.
 * @returns {{ same: number, above: number|null, days: number, since: string }|null} Parts en % : niveau atteint, niveau dépassé.
 */
export function vigilanceOdds(phenomenon, color, slot) {
  const row = ODDS[slot]?.[`${phenomenon}:${color}`];
  if (!row || color < 2 || color > 4 || row[1] < MIN_DAYS) return null;
  const pct = (/** @type {number} */ i) => Math.round((1000 * row[i]) / row[0]) / 10;
  return { same: pct(color), above: color < 4 ? pct(color + 1) : null, days: row[1], since: ODDS_META.from.slice(0, 4) };
}

/** Jours observés et jours en jaune ou plus, orange ou plus, par département, pour les mois touchés. @param {string[]} days */
export function usualFor(days) {
  const months = [...new Set(days.map((d) => d.slice(5, 7)))];
  return Object.fromEntries(months.map((m) => [m, { days: USUAL_DAYS[Number(m) - 1], since: ODDS_META.from.slice(0, 4), depts: Object.fromEntries(Object.entries(USUAL).map(([d, u]) => [d, u[Number(m) - 1]])) }]));
}
