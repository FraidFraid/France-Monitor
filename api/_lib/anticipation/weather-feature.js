// api/_lib/anticipation/weather-feature.js : la valeur du jour qui sert à classer une prévision, la même pour l'archive (scripts/build-weather-odds.mjs)
// et pour le direct (23/12/2026). Seuls trois phénomènes : l'essai sur 2026 n'a pas tenu pour les crues, les orages, la neige et le froid.

/** Clé : phénomène de Météo-France. `leads` : échéances mesurées, en jours. `local` : rang dans le passé du département plutôt que valeur nationale. */
export const PHENOMENA = {
  1: { months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], leads: [2, 4], local: true },
  2: { months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], leads: [2, 4], local: false },
  6: { months: [6, 7, 8, 9], leads: [2, 4, 6], local: true },
};

/** @param {string|number} phenomenon @param {{ gust: number|null, rain: number|null, tmax: number|null, tmin: number|null }} w @returns {number|null} */
export function featureOf(phenomenon, w) {
  if (String(phenomenon) === '1') return w.gust;
  if (String(phenomenon) === '2') return w.rain;
  return w.tmax === null || w.tmin === null ? null : (w.tmax + w.tmin) / 2;
}
/** Nombre de seuils atteints : la tranche. @param {number[]} cuts @param {number} v */
export const binOf = (cuts, v) => cuts.filter((c) => v >= c).length;
