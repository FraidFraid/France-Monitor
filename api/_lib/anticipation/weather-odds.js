// api/_lib/anticipation/weather-odds.js : chances d'une vigilance de J+2 à J+6 (23/12/2026). Comptes dans l'archive : quand la prévision, à la même
// échéance, était dans la même tranche, combien de fois la vigilance a-t-elle atteint le jaune, l'orange ? Rien n'est estimé à la main.
import { BINS, CUTS, WEATHER_ODDS_META } from './weather-odds-data.js';
import { PHENOMENA, binOf, featureOf } from './weather-feature.js';

/** Jours distincts exigés, comme pour la vigilance de la veille. */
export const MIN_DAYS = 20;

/**
 * @param {1|2|6} phenomenon @param {string} dept @param {string} day AAAA-MM-JJ @param {number} ahead Jours d'avance (2 à 6).
 * @param {import('../weather-ahead.js').DayWeather} w
 * @returns {{ yellow: number, orange: number|null, days: number, since: string }|null} Parts en %.
 */
export function weatherChance(phenomenon, dept, day, ahead, w) {
  const spec = PHENOMENA[phenomenon];
  // Échéance non mesurée (J+3, J+5) : la suivante, plus lointaine, donc plutôt trop prudente que trop sûre.
  const lead = spec.leads.find((l) => l >= ahead);
  if (ahead < 2 || !lead || !spec.months.includes(Number(day.slice(5, 7)))) return null;
  const v = featureOf(phenomenon, w), key = `${phenomenon}:${lead}`;
  const cuts = CUTS[key]?.[spec.local ? dept : 'FR'];
  if (v === null || !cuts) return null;
  const row = BINS[key][binOf(cuts, v)];
  if (!row || row[3] < MIN_DAYS) return null;
  const pct = (/** @type {number} */ n) => Math.round((1000 * n) / row[0]) / 10;
  return { yellow: pct(row[1]), orange: WEATHER_ODDS_META.orange.includes(key) ? pct(row[2]) : null, days: row[3], since: WEATHER_ODDS_META.from.slice(0, 4) };
}
