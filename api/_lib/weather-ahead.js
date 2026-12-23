// api/_lib/weather-ahead.js : prévision brute à 7 jours au centre de chaque département (23/12/2026). Open-Meteo, sans clé, CC BY 4.0, usage non
// commercial seulement : si le site devient payant ou affiche de la publicité, il faut leur formule payante. Une demande pour les 96
// départements, relue toutes les 3 h. Ces valeurs ne sont jamais montrées comme une vigilance : elles servent à retrouver, dans l'archive,
// ce qu'est devenue la vigilance quand la prévision ressemblait à celle-ci (weather-odds.js).
import { SOURCE_USER_AGENT } from './source-http.js';

export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const TTL_MS = 3 * 3_600_000;
/** Une prévision relue sans succès reste valable un moment, puis est dite non lue. */
const STALE_MS = 12 * 3_600_000;

/** @typedef {{ gust: number|null, rain: number|null, tmax: number|null, tmin: number|null }} DayWeather */
/** @typedef {{ readAt: string, depts: Record<string, Record<string, DayWeather>> }} WeatherAhead */

/** @param {string[]} codes @param {Record<string, readonly number[]>} points [lon, lat] */
export function forecastUrl(codes, points) {
  return `${FORECAST_URL}?latitude=${codes.map((c) => points[c][1]).join(',')}&longitude=${codes.map((c) => points[c][0]).join(',')}`
    + '&timezone=Europe%2FParis&forecast_days=7&daily=wind_gusts_10m_max,precipitation_sum,temperature_2m_max,temperature_2m_min';
}

const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Réponse groupée, dans l'ordre demandé. Lève si un département manque. @param {any} json @param {string[]} codes @param {number} now @returns {WeatherAhead} */
export function parseForecast(json, codes, now) {
  if (!Array.isArray(json) || json.length !== codes.length) throw new Error('réponse incomplète');
  return {
    readAt: new Date(now).toISOString(),
    depts: Object.fromEntries(codes.map((code, i) => {
      const d = json[i]?.daily;
      if (!Array.isArray(d?.time)) throw new Error(`département ${code} sans prévision`);
      return [code, Object.fromEntries(d.time.map((/** @type {string} */ day, /** @type {number} */ k) => [day, {
        gust: num(d.wind_gusts_10m_max?.[k]), rain: num(d.precipitation_sum?.[k]), tmax: num(d.temperature_2m_max?.[k]), tmin: num(d.temperature_2m_min?.[k]),
      }]))];
    })),
  };
}

/** @type {{ at: number, value: WeatherAhead } | null} */
let memo = null;
/** Réservé aux tests. */
export function __resetWeatherAheadForTests() { memo = null; }

/** Lève si rien d'assez récent n'est disponible. @param {Record<string, readonly number[]>} points @param {number} [now] */
export async function loadWeatherAhead(points, now = Date.now()) {
  if (memo && now - memo.at < TTL_MS) return memo.value;
  const codes = Object.keys(points).sort();
  try {
    const res = await fetch(forecastUrl(codes, points), { headers: { Accept: 'application/json', 'User-Agent': SOURCE_USER_AGENT }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    memo = { at: now, value: parseForecast(await res.json(), codes, now) };
  } catch (e) {
    console.error('[météo à 7 jours]', e instanceof Error ? e.message : String(e));
    if (!memo || now - memo.at > STALE_MS) throw e;
  }
  return memo.value;
}
