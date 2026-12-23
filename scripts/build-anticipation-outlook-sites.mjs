#!/usr/bin/env node
// scripts/build-anticipation-outlook-sites.mjs : établissements placés pour les effets en chaîne des perspectives (23/12/2026). Tous les
// services d'urgences et sites Seveso seuil haut, plus les EHPAD et Seveso seuil bas situés en zone de crue cartographiée. Le résultat
// Géorisques vient du cache de build-anticipation-flood-exposure.mjs (aucune requête ici) ; son chemin peut être donné par FLOOD_CACHE.
// Écrit api/_lib/anticipation/outlook-sites-data.js (GÉNÉRÉ) :  node scripts/build-anticipation-outlook-sites.mjs
import { readFile, writeFile } from 'node:fs/promises';

const read = async (/** @type {string} */ name) => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const cache = JSON.parse(await readFile(process.env.FLOOD_CACHE ?? new URL('../node_modules/.cache/flood-exposure.json', import.meta.url), 'utf8'));
const [hospitals, seveso, ehpad] = await Promise.all([read('hospitals-urgences'), read('seveso'), read('ehpad')]);
const title = (/** @type {string} */ s) => String(s ?? '').toLowerCase().replace(/(^|[\s'’(-])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Chu|Chr|Ch|Aphp|Ghu|Chi|Hia|Ehpad|Sa|Sas)\b/g, (m) => m.toUpperCase()).slice(0, 70);
const rows = [
  ...hospitals.sites.map((/** @type {any} */ s) => ['urgences', `u:${s.finess}`, s]),
  ...seveso.sites.map((/** @type {any} */ s) => [s.seuil === 'haut' ? 'seveso_haut' : 'seveso_bas', `s:${s.id}`, s]),
  ...ehpad.sites.map((/** @type {any} */ s) => ['ehpad', `e:${s.finess}`, s]),
].filter(([, , s]) => Number.isFinite(s.lat) && Number.isFinite(s.lon) && typeof s.dept === 'string')
  .map(([kind, id, s]) => ({ kind, id, s, flood: cache[id]?.scenario ?? null }))
  .filter((r) => r.kind === 'urgences' || r.kind === 'seveso_haut' || r.flood)
  .map(({ kind, id, s, flood }) => [kind, id, title(s.name), title(s.commune), s.dept, Number(s.lon.toFixed(4)), Number(s.lat.toFixed(4)), flood, s.places ?? null]);
await writeFile(new URL('../api/_lib/anticipation/outlook-sites-data.js', import.meta.url), `// api/_lib/anticipation/outlook-sites-data.js : GÉNÉRÉ par scripts/build-anticipation-outlook-sites.mjs, ne pas éditer à la main.
// Urgences et Seveso seuil haut (tous), EHPAD et Seveso seuil bas en zone de crue cartographiée. FINESS du ${hospitals.finessDate}, Géorisques.
// Colonnes : genre, identifiant, nom, commune, département, longitude, latitude, zone de crue (moyen, extreme, null), places.

/** @type {Array<[string, string, string, string, string, number, number, string|null, number|null]>} */
export const OUTLOOK_SITES = [
${rows.map((r) => JSON.stringify(r)).join(',\n')},
];
`);
console.log(`${rows.length} établissements`);
