#!/usr/bin/env node
// scripts/build-daily-seed.mjs : historique de départ des questions du lendemain (24/12/2026). Lit un dossier de journées de presse
// (AAAA-MM-JJ.json, tirées de /api/news) et le relevé compact des cartes de vigilance (scripts/build-vigilance-odds.mjs), sans réseau.
//   DAILY_NEWS_DIR=… VIGILANCE_CACHE=… node scripts/build-daily-seed.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parisDay } from '../src/services/paris-day.js';
import { digest } from '../api/_lib/anticipation/daily-digest.js';
import { addDays, CUTOFF_HOUR, parisAt } from '../api/_lib/anticipation/daily-model.js';

const { DAILY_NEWS_DIR, VIGILANCE_CACHE } = process.env;
if (!DAILY_NEWS_DIR || !VIGILANCE_CACHE) throw new Error('DAILY_NEWS_DIR et VIGILANCE_CACHE sont requis');
/** Rangement par jour de Paris : les fichiers suivent le jour UTC. */
const byDay = new Map();
for (const f of readdirSync(DAILY_NEWS_DIR).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort()) {
  for (const a of JSON.parse(readFileSync(path.join(DAILY_NEWS_DIR, f), 'utf8'))) {
    const at = Date.parse(a.p), day = parisDay(at);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ id: a.i, title: a.t, at, lat: a.a ?? null, lon: a.o ?? null, eventId: a.e ?? null });
  }
}
// La première et la dernière journée peuvent être coupées par le changement d'heure.
const names = [...byDay.keys()].sort().slice(1, -1);
const days = Object.fromEntries(names.map((d) => [d, digest(byDay.get(d))]));
const best = new Map();
for (const line of readFileSync(VIGILANCE_CACHE, 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(line);
  if (!r.J1) continue;
  const day = parisDay(Date.parse(r.J1.e) - 1), at = Date.parse(r.u);
  if (day < names[0] || at >= parisAt(addDays(day, -1), CUTOFF_HOUR) || (best.get(day)?.at ?? 0) >= at) continue;
  best.set(day, { at, v: r.J1.v });
}
const cards = Object.fromEntries([...best].sort().map(([d, o]) => [d, o.v]));
const head = `// api/_lib/anticipation/daily-seed-data.js : GÉNÉRÉ par scripts/build-daily-seed.mjs, ne pas éditer. Faits relevés dans les titres de presse\n// (sujet, département, instant, événement) et vigilance annoncée la veille, du ${names[0]} au ${names.at(-1)}.\n`;
writeFileSync(new URL('../api/_lib/anticipation/daily-seed-data.js', import.meta.url), `${head}/** @type {{ days: Record<string, any>, cards: Record<string, any> }} */\nexport const SEED = JSON.parse(${JSON.stringify(JSON.stringify({ days, cards }))});\n`);
console.log(`${names.length} journées, ${Object.values(days).reduce((n, d) => n + d.facts.length, 0)} faits, ${best.size} cartes`);
