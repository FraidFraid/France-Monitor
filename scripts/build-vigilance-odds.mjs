#!/usr/bin/env node
// scripts/build-vigilance-odds.mjs : ce que valait une vigilance annoncée la veille (23/12/2026). Lit l'archive ouverte des cartes de
// Météo-France depuis le 28/11/2022 (prévision J1, puis niveau J le plus haut du lendemain) et compte, sans modèle ni lissage. « Constaté »
// veut dire : la vigilance du jour a atteint ce niveau, pas : des dégâts ont eu lieu. Écrit api/_lib/anticipation/vigilance-odds-data.js.
//   node scripts/build-vigilance-odds.mjs     (reprise possible ; environ 3 min la première fois ; VIGILANCE_CACHE : relevé compact)
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parisDay } from '../src/services/paris-day.js';

const BASE = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/vigilance';
const CACHE = process.env.VIGILANCE_CACHE ?? fileURLToPath(new URL('../node_modules/.cache/vigilance-cartes.jsonl', import.meta.url));
const OUT = new URL('../api/_lib/anticipation/vigilance-odds-data.js', import.meta.url);
const CONNECTIONS = 3;
/** Année gardée hors du calcul de contrôle. */
const TEST_FROM = '2026-01-01';
const DEPTS = [...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((c) => c !== '20'), '2A', '2B'];
const PHENOMENA = ['1', '2', '3', '4', '5', '6', '7', '8'];

const parisHour = (ms) => Number(new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }).format(ms));

async function pull() {
  mkdirSync(path.dirname(CACHE), { recursive: true });
  const tree = await (await fetch(`${BASE}/vigilance-hexagone-tree.json`, { signal: AbortSignal.timeout(60_000) })).json();
  const done = new Set(existsSync(CACHE) ? readFileSync(CACHE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).k) : []);
  const todo = [];
  for (const [y, months] of Object.entries(tree)) for (const [m, days] of Object.entries(months)) for (const [d, folders] of Object.entries(days)) for (const [f, files] of Object.entries(folders)) {
    if (/^\d{6}$/.test(f) && files.includes('CDP_CARTE_EXTERNE.json') && !done.has(`${y}/${m}/${d}/${f}`)) todo.push(`${y}/${m}/${d}/${f}`);
  }
  const compact = (p) => {
    const v = {};
    for (const x of p.timelaps.domain_ids) if (/^(\d\d|2A|2B)$/.test(x.domain_id)) for (const ph of x.phenomenon_items) if (ph.phenomenon_max_color_id > 1) (v[ph.phenomenon_id] ??= {})[x.domain_id] = ph.phenomenon_max_color_id;
    return { b: p.begin_validity_time, e: p.end_validity_time, v };
  };
  let next = 0;
  await Promise.all(Array.from({ length: CONNECTIONS }, async () => {
    while (next < todo.length) {
      const k = todo[next]; next += 1;
      const res = await fetch(`${BASE}/metropole/${k}/CDP_CARTE_EXTERNE.json`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`${k} : HTTP ${res.status}`); // un refus arrête tout : on ne force pas la source
      const { product } = await res.json();
      const of = (e) => { const p = product.periods.find((x) => x.echeance === e); return p ? compact(p) : null; };
      appendFileSync(CACHE, `${JSON.stringify({ k, u: product.update_time, J: of('J'), J1: of('J1') })}\n`);
    }
  }));
  console.log(`${todo.length} cartes relevées, ${done.size} déjà là`);
}

/** Dernière prévision du soir (et du matin) pour chaque jour, et niveau le plus haut constaté. */
function readDays() {
  const seen = new Map(), forecast = { matin: new Map(), soir: new Map() };
  for (const line of readFileSync(CACHE, 'utf8').split('\n').filter(Boolean)) {
    const r = JSON.parse(line), at = Date.parse(r.u);
    if (r.J) {
      const day = parisDay(Date.parse(r.J.e) - 1), o = seen.get(day) ?? new Map();
      for (const [ph, x] of Object.entries(r.J.v)) for (const [d, c] of Object.entries(x)) o.set(`${ph}:${d}`, Math.max(o.get(`${ph}:${d}`) ?? 1, c));
      seen.set(day, o);
    }
    if (r.J1) {
      const day = parisDay(Date.parse(r.J1.e) - 1);
      if (parisDay(at) >= day) continue;
      for (const slot of /** @type {const} */ (['matin', 'soir'])) {
        if (slot === 'matin' && parisHour(at) >= 12) continue;
        const had = forecast[slot].get(day);
        if (!had || had.at < at) forecast[slot].set(day, { at, v: r.J1.v });
      }
    }
  }
  seen.delete([...seen.keys()].sort().at(-1)); // jour en cours : pas fini
  return { seen, forecast };
}

/** n, jours distincts, et cas où le lendemain a atteint au moins jaune, orange, rouge. */
function table({ seen, forecast }, slot, keep = () => true) {
  const t = {};
  for (const [day, f] of forecast[slot]) {
    const o = seen.get(day);
    if (!o || !keep(day)) continue;
    for (const ph of PHENOMENA) for (const d of DEPTS) {
      const level = f.v[ph]?.[d] ?? 1, got = o.get(`${ph}:${d}`) ?? 1;
      const c = (t[`${ph}:${level}`] ??= { n: 0, days: new Set(), hit: [0, 0, 0] });
      c.n += 1; c.days.add(day);
      for (const i of [0, 1, 2]) if (got >= i + 2) c.hit[i] += 1;
    }
  }
  return t;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await pull();
  const data = readDays();
  const pack = (t) => Object.fromEntries(Object.entries(t).sort().map(([k, c]) => [k, [c.n, c.days.size, ...c.hit]]));
  // Contrôle : fréquences d'avant 2026, comparées aux faits de 2026 (passage en orange ou plus), par tranche de probabilité.
  const past = table(data, 'soir', (d) => d < TEST_FROM), fresh = table(data, 'soir', (d) => d >= TEST_FROM), bins = {};
  for (const [k, c] of Object.entries(fresh)) {
    if (k.endsWith(':1') || !past[k] || past[k].days.size < 20) continue;
    const p = past[k].hit[1] / past[k].n, b = (bins[p < 0.1 ? 'faible' : p < 0.8 ? 'moyenne' : 'forte'] ??= { n: 0, said: 0, got: 0, days: new Set() });
    b.n += c.n; b.said += p * c.n; b.got += c.hit[1]; for (const d of c.days) b.days.add(d);
  }
  const usual = {};
  const count = Array(12).fill(0);
  for (const [day, o] of data.seen) {
    const m = Number(day.slice(5, 7)) - 1; count[m] += 1;
    const top = {};
    for (const [k, c] of o) { const d = k.split(':')[1]; top[d] = Math.max(top[d] ?? 1, c); }
    for (const [d, c] of Object.entries(top)) { const u = (usual[d] ??= Array.from({ length: 12 }, () => [0, 0])); u[m][0] += 1; if (c >= 3) u[m][1] += 1; }
  }
  const days = [...data.seen.keys()].sort();
  const check = Object.fromEntries(Object.entries(bins).map(([k, b]) => [k, { said: Math.round((1000 * b.said) / b.n) / 10, got: Math.round((1000 * b.got) / b.n) / 10, n: b.n, days: b.days.size }]));
  writeFileSync(OUT, `// api/_lib/anticipation/vigilance-odds-data.js : GÉNÉRÉ par scripts/build-vigilance-odds.mjs, ne pas éditer à la main.
// Comptes bruts tirés de l'archive des cartes de vigilance de Météo-France. « constaté » : niveau atteint par la vigilance du jour.

/** \`check\` : fréquences d'avant 2026 (said, %) face aux faits de 2026 (got, %), passage en orange ou plus. */
export const ODDS_META = ${JSON.stringify({ from: days[0], to: days.at(-1), days: days.length, source: 'Météo-France, archive des cartes de vigilance', check })};
/** « phénomène:niveau annoncé la veille » : [cas, jours distincts, ≥ jaune, ≥ orange, rouge]. @type {Record<'matin'|'soir', Record<string, number[]>>} */
export const ODDS = ${JSON.stringify({ matin: pack(table(data, 'matin')), soir: pack(table(data, 'soir')) })};
/** Jours observés par mois (janvier d'abord). */
export const USUAL_DAYS = ${JSON.stringify(count)};
/** Par département et par mois : [jours en jaune ou plus, jours en orange ou plus], tous phénomènes. @type {Record<string, number[][]>} */
export const USUAL = ${JSON.stringify(Object.fromEntries(Object.entries(usual).sort()))};
`);
  console.log(days.length, 'jours', JSON.stringify(check));
}
