#!/usr/bin/env node
// scripts/build-weather-odds.mjs : ce que valait une prévision à 2, 4 et 6 jours (23/12/2026). Croise les anciennes prévisions gardées par Open-Meteo
// (depuis janvier 2024, au centre de chaque département) avec le niveau de vigilance réellement atteint, relevé par build-vigilance-odds.mjs.
// Contrôle : tranches et fréquences d'avant 2026 appliquées à 2026, face à la simple habitude du mois. Le jaune ou l'orange n'est gardé que si
// l'erreur baisse d'au moins 15 %. Écrit api/_lib/anticipation/weather-odds-data.js.
//   VIGILANCE_CACHE=… WEATHER_CACHE=… node scripts/build-weather-odds.mjs [--pull]   (relevé : environ 2 h, reprise possible, une demande à la fois)
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PHENOMENA, binOf, featureOf } from '../api/_lib/anticipation/weather-feature.js';
import { DEPARTEMENT_CENTROIDS } from '../src/config/departements.ts';
import { parisDay } from '../src/services/paris-day.js';

const cache = (env, name) => process.env[env] ?? fileURLToPath(new URL(`../node_modules/.cache/${name}`, import.meta.url));
const VIGILANCE = cache('VIGILANCE_CACHE', 'vigilance-cartes.jsonl'), WEATHER = cache('WEATHER_CACHE', 'meteo-anciennes.jsonl');
const OUT = new URL('../api/_lib/anticipation/weather-odds-data.js', import.meta.url);
const LEADS = [2, 4, 6], TEST_FROM = '2026-01-01', FROM = '2024-01-20', MIN_GAIN = 0.15;
const QUANTILES = [0.5, 0.8, 0.9, 0.95, 0.98, 0.99, 0.995, 0.998];
const DEPTS = Object.keys(DEPARTEMENT_CENTROIDS).filter((d) => /^(\d\d|2A|2B)$/.test(d)).sort();
const readLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

/** Une demande par département et par trimestre, au plus une toutes les 5 s : sous la limite horaire gratuite. Un refus arrête tout. */
async function pull() {
  const done = new Set(readLines(WEATHER).map((r) => r.d + r.a)), yesterday = parisDay(Date.now() - 86_400_000);
  const VARS = ['wind_gusts_10m', 'precipitation', 'temperature_2m'], wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  for (const d of DEPTS) for (let y = 2024; y <= Number(yesterday.slice(0, 4)); y += 1) for (let q = 0; q < 4; q += 1) {
    const a = [new Date(Date.UTC(y, q * 3, 1)).toISOString().slice(0, 10), FROM].sort()[1], b = [new Date(Date.UTC(y, q * 3 + 3, 0)).toISOString().slice(0, 10), yesterday].sort()[0];
    if (a > b || done.has(d + a)) continue;
    const t0 = Date.now(), [lon, lat] = DEPARTEMENT_CENTROIDS[d];
    const res = await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=Europe%2FParis&start_date=${a}&end_date=${b}&hourly=${VARS.flatMap((v) => LEADS.map((l) => `${v}_previous_day${l}`)).join(',')}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${d} ${a} : HTTP ${res.status}`);
    const h = (await res.json()).hourly, days = {};
    // Par jour et par échéance : [rafale la plus forte, pluie, température la plus haute, la plus basse, heures lues].
    h.time.forEach((t, i) => LEADS.forEach((l, j) => {
      const x = (days[t.slice(0, 10)] ??= LEADS.map(() => [null, 0, null, null, 0]))[j];
      const [g, p, c] = VARS.map((v) => h[`${v}_previous_day${l}`][i]);
      if (g !== null) x[0] = Math.max(x[0] ?? 0, g);
      if (p !== null) { x[1] += p; x[4] += 1; }
      if (c !== null) { x[2] = Math.max(x[2] ?? -99, c); x[3] = Math.min(x[3] ?? 99, c); }
    }));
    appendFileSync(WEATHER, `${JSON.stringify({ d, a, days })}\n`);
    await wait(Math.max(0, 5000 - (Date.now() - t0)));
  }
}

/** Niveau le plus haut de chaque jour : jour → « phénomène:département » → 1 à 4. */
function reached() {
  const seen = new Map();
  for (const r of readLines(VIGILANCE)) if (r.J) {
    const day = parisDay(Date.parse(r.J.e) - 1), o = seen.get(day) ?? new Map();
    for (const [ph, x] of Object.entries(r.J.v)) for (const [d, c] of Object.entries(x)) o.set(`${ph}:${d}`, Math.max(o.get(`${ph}:${d}`) ?? 1, c));
    seen.set(day, o);
  }
  return seen;
}

/** Seuils (par département ou nationaux) et comptes par tranche : [cas, jaune ou plus, orange ou plus, jours distincts]. */
function learn(points, local) {
  const groups = new Map();
  for (const p of points) { const k = local ? p.dept : 'FR'; groups.set(k, [...(groups.get(k) ?? []), p.v]); }
  const cuts = Object.fromEntries([...groups].map(([k, vs]) => { vs.sort((a, b) => a - b); return [k, QUANTILES.map((q) => vs[Math.floor(q * vs.length)])]; }));
  const bins = Array.from({ length: QUANTILES.length + 1 }, () => ({ n: 0, y: 0, o: 0, days: new Set() }));
  for (const p of points) { const b = bins[binOf(cuts[local ? p.dept : 'FR'], p.v)]; b.n += 1; b.y += p.level >= 2 ? 1 : 0; b.o += p.level >= 3 ? 1 : 0; b.days.add(p.day); }
  return { cuts, bins };
}

if (process.argv.includes('--pull')) await pull();
const seen = reached(), byDept = new Map(), byKey = {};
for (const r of readLines(WEATHER)) byDept.set(r.d, Object.assign(byDept.get(r.d) ?? {}, r.days));
const depts = [...byDept].filter(([, days]) => Object.keys(days).length > 1000);
if (depts.length < DEPTS.length) console.warn(`ATTENTION : ${depts.length} départements complets sur ${DEPTS.length}`);
const allDays = depts.flatMap(([, days]) => Object.keys(days)).sort();
const CUTS = {}, BINS = {}, control = {}, kept = { yellow: [], orange: [] };
for (const [ph, spec] of Object.entries(PHENOMENA)) for (const lead of spec.leads) {
  const key = `${ph}:${lead}`, points = [];
  for (const [dept, days] of depts) for (const [day, x] of Object.entries(days)) {
    const [gust, rain, tmax, tmin, hours] = x[LEADS.indexOf(lead)];
    if (hours < 20 || !seen.has(day) || !spec.months.includes(Number(day.slice(5, 7)))) continue;
    const v = featureOf(ph, { gust, rain, tmax, tmin });
    if (v !== null) points.push({ dept, day, v, level: seen.get(day).get(`${ph}:${dept}`) ?? 1 });
  }
  const train = points.filter((p) => p.day < TEST_FROM), test = points.filter((p) => p.day >= TEST_FROM), m = learn(train, spec.local);
  control[key] = {};
  for (const [name, min] of [['yellow', 2], ['orange', 3]]) {
    const month = {};
    for (const p of train) { const c = (month[p.day.slice(5, 7)] ??= [0, 0]); c[0] += 1; c[1] += p.level >= min ? 1 : 0; }
    let err = 0, ref = 0; const said = { n: 0, p: 0, o: 0 };
    for (const p of test) {
      const b = m.bins[binOf(m.cuts[spec.local ? p.dept : 'FR'], p.v)], q = (min === 2 ? b.y : b.o) / b.n, o = p.level >= min ? 1 : 0, c = month[p.day.slice(5, 7)];
      err += (q - o) ** 2; ref += (c[1] / c[0] - o) ** 2;
      if (q >= 0.3) { said.n += 1; said.p += q; said.o += o; }
    }
    const pct = (x) => Math.round(1000 * x) / 10, gain = 1 - err / ref;
    control[key][name] = { gain: pct(gain), cases: said.n, announced: said.n ? pct(said.p / said.n) : null, observed: said.n ? pct(said.o / said.n) : null };
    if (gain >= MIN_GAIN) kept[name].push(key);
  }
  if (!kept.yellow.includes(key)) continue;
  const all = learn(points, spec.local); // publié : toute l'archive
  CUTS[key] = Object.fromEntries(Object.entries(all.cuts).map(([k, c]) => [k, c.map((v) => Math.round(v * 10) / 10)]));
  BINS[key] = all.bins.map((b) => [b.n, b.y, b.o, b.days.size]);
}
console.table(Object.entries(control).flatMap(([k, c]) => Object.entries(c).map(([n, x]) => ({ clé: k, niveau: n, ...x, gardé: kept[n].includes(k) }))));
const meta = { from: allDays[0], to: allDays.at(-1), depts: depts.length, testFrom: TEST_FROM, orange: kept.orange, control };
writeFileSync(OUT, `// Généré par scripts/build-weather-odds.mjs : ne pas modifier à la main. Sources : Open-Meteo (CC BY 4.0), Météo-France (Licence Ouverte 2.0).
// BINS : par « phénomène:échéance » et par tranche, [cas, jaune ou plus, orange ou plus, jours distincts].
export const WEATHER_ODDS_META = ${JSON.stringify(meta)};
/** Centre des départements [lon, lat] : le point même dont l'archive a été lue. @type {Record<string, number[]>} */
export const POINTS = ${JSON.stringify(Object.fromEntries(DEPTS.map((d) => [d, DEPARTEMENT_CENTROIDS[d]])))};
/** @type {Record<string, Record<string, number[]>>} */
export const CUTS = ${JSON.stringify(CUTS)};
/** @type {Record<string, number[][]>} */
export const BINS = ${JSON.stringify(BINS)};
`);
