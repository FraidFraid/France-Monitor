// api/_lib/anticipation/daily-model.js : questions du lendemain, chiffrées par département et jugées chaque jour (24/12/2026).
// Les hypothèses de l'outil ne donnent que quelques dizaines de cas par mois : trop peu pour apprendre. Ici, la même question simple est
// posée chaque soir dans chaque département (« la presse signalera-t-elle demain un incident dans un lycée ? ») : près de 100 verdicts par
// jour et par question. Le poids de chaque indice est appris sur les jours passés (régression logistique), sans IA générative. Tout ce qui
// sert à annoncer le jour J est connu la veille à CUTOFF_HOUR (heure de Paris) ; le modèle n'est appris que sur des jours déjà jugés.
import { hasClass } from './school-calendar.js';
import { DEP_TO_REGION } from '../../_shared/departments.js';

/** @typedef {string} QuestionId Identifiant d'un sujet (daily-topics.js). */
/** @typedef {{ q: QuestionId, dept: string, at: number, key: string }} Fact Fait relevé : premier article qui le signale. */
/** @typedef {{ facts: Fact[], calls: Map<string, number[]>, vigilance: Map<string, Record<string, Record<string, number>>>, blind: Set<string> }} History
 *  `calls` : heures de parution des articles qui annoncent une grève ou une manifestation nommant ce jour ; `vigilance` : carte lue la veille, par jour visé. */

export const CUTOFF_HOUR = 18;
export const DEPTS = Object.freeze([...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((c) => c !== '20'), '2A', '2B']);
const DAY = 86_400_000;
/** Poids de la moyenne nationale, en jours, dans l'habitude d'un département. */
const SHRINK = 15;
/** Demi-vie, en jours, de l'habitude récente. */
const RECENT = 10;

export const addDays = (/** @type {string} */ day, /** @type {number} */ n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const hourOf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' });
/** Instant de « jour, heure » à Paris. */
export function parisAt(/** @type {string} */ day, /** @type {number} */ hour) {
  const guess = Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  return guess - ((Number(hourOf.format(guess)) - hour + 24) % 24) * 3_600_000;
}
const logit = (/** @type {number} */ p) => Math.log(p / (1 - p));
const clamp = (/** @type {number} */ p) => Math.min(0.995, Math.max(0.0005, p));

/** Tables déjà rangées, par liste de faits : l'apprentissage relit la même des centaines de fois. @type {WeakMap<Fact[], Map<QuestionId, Map<string, number[]>>>} */
const TABLES = new WeakMap();
/** Autres départements de la même région. */
const regionOf = (/** @type {string} */ d) => DEP_TO_REGION[/** @type {keyof typeof DEP_TO_REGION} */ (d)];
const NEAR = new Map(DEPTS.map((d) => [d, DEPTS.filter((o) => o !== d && regionOf(o) === regionOf(d))]));

/**
 * Table d'une question : pour chaque département et chaque jour, les instants des faits. @param {History} h @param {QuestionId} q
 * @returns {Map<string, number[]>}
 */
function index(h, q) {
  let tables = TABLES.get(h.facts);
  if (!tables) { tables = new Map(); TABLES.set(h.facts, tables); }
  const known = tables.get(q);
  if (known) return known;
  const out = new Map();
  tables.set(q, out);
  for (const f of h.facts) if (f.q === q) { const l = out.get(f.dept); if (l) l.push(f.at); else out.set(f.dept, [f.at]); }
  return out;
}

/** Arrivé ce jour-là (journée de Paris) ? */
const happened = (/** @type {number[]|undefined} */ times, /** @type {number} */ from, /** @type {number} */ to) => Boolean(times?.some((t) => t >= from && t < to));

export const FEATURES = Object.freeze(['constante', 'habitude récente du département', 'habitude longue du département', 'France, dernières 24 h', 'département, 3 derniers jours', 'région, 3 derniers jours', 'jour de classe', 'week-end', 'mobilisation annoncée ce jour', 'vigilance pluie ou crues', 'vigilance vent, orages ou neige']);

/** Habitude d'un département, ramenée vers la France. `half` : demi-vie en jours, ou Infinity. */
function habits(/** @type {Map<string, Set<number>>} */ slots, /** @type {number[]} */ seen, /** @type {number} */ half) {
  const weight = (/** @type {number} */ k) => (half === Infinity ? 1 : 0.5 ** (k / half));
  const span = seen.reduce((n, k) => n + weight(k), 0);
  const sums = new Map([...slots].map(([d, s]) => [d, [...s].reduce((n, k) => n + weight(k), 0)]));
  const national = ([...sums.values()].reduce((a, b) => a + b, 0) + 0.5) / (span * DEPTS.length + 50);
  return new Map([...sums].map(([d, n]) => [d, clamp((n + SHRINK * national) / (span + SHRINK))]));
}

/**
 * Indices connus la veille à 18 h, pour tous les départements, et les deux références à battre : habitude longue et habitude récente.
 * Un jour où la presse n'a presque pas été relevée (h.blind) n'est pas un jour calme : il est retiré de tous les comptes.
 * @param {History} h @param {QuestionId} q @param {string} day Jour visé. @param {string} start Premier jour de l'historique.
 * @returns {Array<{ dept: string, x: number[], base: number, recent: number }>}
 */
export function features(h, q, day, start) {
  const cut = parisAt(addDays(day, -1), CUTOFF_HOUR);
  const table = index(h, q);
  const span = Math.max(1, Math.round((cut - parisAt(start, 0)) / DAY));
  // Tranches de 24 h avant l'heure limite : 0 = les dernières.
  const seen = Array.from({ length: span }, (_, k) => k).filter((k) => !h.blind.has(addDays(day, -1 - k)));
  const open = new Set(seen);
  const slots = new Map(DEPTS.map((d) => [d, new Set((table.get(d) ?? []).filter((t) => t < cut).map((t) => Math.floor((cut - 1 - t) / DAY)).filter((k) => open.has(k)))]));
  const long = habits(slots, seen, Infinity), short = habits(slots, seen, RECENT);
  const nation = (DEPTS.filter((d) => slots.get(d)?.has(0)).length + 0.2) / (DEPTS.length + 0.4);
  const active = (/** @type {string} */ d) => [0, 1, 2].reduce((n, k) => n + (slots.get(d)?.has(k) ? 1 - k / 4 : 0), 0);
  const calls = (h.calls.get(day) ?? []).filter((t) => t < cut).length;
  const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
  const cards = h.vigilance.get(day) ?? {};
  return DEPTS.map((dept) => {
    const near = NEAR.get(dept) ?? [];
    const water = Math.max(cards['2']?.[dept] ?? 1, cards['4']?.[dept] ?? 1) - 1;
    const storm = Math.max(...['1', '3', '5'].map((p) => cards[p]?.[dept] ?? 1)) - 1;
    const base = long.get(dept) ?? 0, recent = short.get(dept) ?? 0;
    return {
      dept, base, recent,
      x: [1, logit(recent), logit(base), logit(nation), active(dept), near.length ? near.reduce((n, d) => n + active(d), 0) / near.length : 0,
        hasClass(dept, day) && !weekend ? 1 : 0, weekend ? 1 : 0, Math.log1p(calls), water, storm],
    };
  });
}

/** Verdicts d'un jour, dans l'ordre de DEPTS. @param {History} h @param {QuestionId} q @param {string} day @returns {number[]} */
export function outcomes(h, q, day) {
  const table = index(h, q), from = parisAt(day, 0), to = parisAt(addDays(day, 1), 0);
  return DEPTS.map((d) => (happened(table.get(d), from, to) ? 1 : 0));
}

export const predict = (/** @type {number[]} */ w, /** @type {number[]} */ x) => clamp(1 / (1 + Math.exp(-x.reduce((s, v, i) => s + v * w[i], 0))));

/** Résout A·z = b (élimination de Gauss, matrice symétrique petite). @param {number[][]} A @param {number[]} b */
function solve(A, b) {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i += 1) {
    let p = i;
    for (let r = i + 1; r < n; r += 1) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = i + 1; r < n; r += 1) { const f = m[r][i] / m[i][i]; for (let c = i; c <= n; c += 1) m[r][c] -= f * m[i][c]; }
  }
  const z = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) z[i] = (m[i][n] - m[i].slice(i + 1, n).reduce((s, v, k) => s + v * z[i + 1 + k], 0)) / m[i][i];
  return z;
}

/** Point de départ : l'habitude récente du département, telle quelle. Sans preuve contraire, le modèle y reste. */
export const PRIOR = Object.freeze([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

/**
 * Régression logistique ramenée vers PRIOR (méthode de Newton). @param {number[][]} X @param {number[]} y
 * @param {number} [ridge] @param {number[]} [weights] Poids de chaque cas (les jours anciens comptent moins).
 * @returns {number[]}
 */
export function fit(X, y, ridge = 3, weights = undefined) {
  let w = [...PRIOR];
  const n = w.length;
  for (let it = 0; it < 25; it += 1) {
    const g = w.map((v, i) => ridge * (v - PRIOR[i]));
    const H = w.map((_, i) => w.map((__, j) => (i === j ? ridge : 0)));
    for (let k = 0; k < X.length; k += 1) {
      const x = X[k], c = weights ? weights[k] : 1;
      let s = 0;
      for (let i = 0; i < n; i += 1) s += x[i] * w[i];
      const p = 1 / (1 + Math.exp(-s)), e = c * (p - y[k]), v = c * p * (1 - p);
      for (let i = 0; i < n; i += 1) {
        const row = H[i], vi = v * x[i];
        g[i] += e * x[i];
        for (let j = 0; j <= i; j += 1) row[j] += vi * x[j];
      }
    }
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) H[i][j] = H[j][i];
    const step = solve(H, g);
    const size = Math.max(...step.map(Math.abs));
    w = w.map((v, i) => v - step[i] * Math.min(1, 2 / (size || 1)));
    if (size < 1e-6) break;
  }
  return w;
}
