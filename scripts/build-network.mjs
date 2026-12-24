#!/usr/bin/env node
// scripts/build-network.mjs : réseau physique des effets en chaîne, par département (24/12/2026). Gares et lignes : SNCF (ODbL, API publique) ;
// habitants, urgences, EHPAD, Seveso : jeux déjà publiés par le site. Le réseau électrique n'est pas détaillé : RTE a retiré la position de
// ses postes pour des raisons de sécurité publique, on ne la reconstitue pas. Écrit api/_lib/anticipation/network-data.js (GÉNÉRÉ).
import { readFile, writeFile } from 'node:fs/promises';
import { departementAt } from '../api/_lib/geo-fr.js';

const HOST = 'https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets';
const get = async (/** @type {string} */ id, /** @type {string} */ select) => {
  const r = await fetch(`${HOST}/${id}/exports/json?select=${encodeURIComponent(select)}`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${id} : HTTP ${r.status}`);
  return r.json();
};
const read = async (/** @type {string} */ name) => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const title = (/** @type {string} */ s) => String(s ?? '').toLowerCase().replace(/(^|[\s'’(-])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Chu|Chr|Ch|Aphp|Ghu|Chi|Hia|Gh)\b/g, (m) => m.toUpperCase());

const [stations, traffic, lines, hospitals, ehpad, seveso, communes] = await Promise.all([
  get('gares-de-voyageurs', 'nom,position_geographique,codes_uic'), get('frequentation-gares', 'code_uic_complet,total_voyageurs_2025'), get('formes-des-lignes-du-rfn', 'geo_shape,code_ligne,mnemo,libelle').catch(() => get('formes-des-lignes-du-rfn', '*')),
  read('hospitals-urgences'), read('ehpad'), read('seveso'), read('communes')]);

/** @type {Record<string, any>} */
const D = {};
for (const f of JSON.parse(await readFile(new URL('../public/data/departements.geojson', import.meta.url), 'utf8')).features) D[f.properties.code] = { pop: 0, urgences: [], urgencesTotal: 0, ehpad: 0, ehpadPlaces: 0, seveso: 0, gares: [], garesTotal: 0 };
for (const [, , dept, pop] of communes.communes) if (D[dept]) D[dept].pop += pop ?? 0;
for (const s of hospitals.sites) if (D[s.dept]) { D[s.dept].urgencesTotal += 1; D[s.dept].urgences.push([title(s.name), s.passages ?? 0]); }
for (const s of ehpad.sites) if (D[s.dept]) { D[s.dept].ehpad += 1; D[s.dept].ehpadPlaces += s.places ?? 0; }
for (const s of seveso.sites) if (D[s.dept] && s.seuil === 'haut') D[s.dept].seveso += 1;
const byUic = new Map(traffic.map((/** @type {any} */ t) => [String(t.code_uic_complet), t.total_voyageurs_2025 ?? 0]));
for (const g of stations) {
  const p = g.position_geographique, dept = p && departementAt(p.lat, p.lon);
  if (!dept || !D[dept]) continue;
  const n = Math.max(0, ...String(g.codes_uic ?? '').split(/[;,/]/).map((u) => byUic.get(u.trim()) ?? 0));
  D[dept].garesTotal += 1; D[dept].gares.push([g.nom, n]);
}
for (const d of Object.values(D)) for (const k of ['urgences', 'gares']) d[k] = d[k].sort((/** @type {any} */ a, /** @type {any} */ b) => b[1] - a[1]).slice(0, 3);

/** Départements traversés à la suite par une même ligne. @type {Record<string, Set<string>>} */
const rail = Object.fromEntries(Object.keys(D).map((d) => [d, new Set()]));
for (const l of lines) {
  const g = l.geo_shape?.geometry;
  for (const part of g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []) {
    let last = null;
    for (let i = 0; i < part.length; i += 1) {
      const d = departementAt(part[i][1], part[i][0]);
      if (d && D[d] && last && d !== last) { rail[last].add(d); rail[d].add(last); }
      if (d && D[d]) last = d;
    }
  }
}
for (const d in D) D[d].rail = [...rail[d]].sort();
await writeFile(new URL('../api/_lib/anticipation/network-data.js', import.meta.url), `// api/_lib/anticipation/network-data.js : GÉNÉRÉ par scripts/build-network.mjs, ne pas éditer à la main.
// Gares, fréquentation 2025 et lignes : SNCF Voyageurs, SNCF Gares & Connexions, SNCF Réseau (ODbL), lues le ${new Date().toISOString().slice(0, 10)}. Urgences et EHPAD : FINESS du ${hospitals.finessDate}. Seveso : Géorisques. Habitants : Insee.

/** @typedef {{ pop: number, urgences: Array<[string, number]>, urgencesTotal: number, ehpad: number, ehpadPlaces: number, seveso: number, gares: Array<[string, number]>, garesTotal: number, rail: string[] }} DeptNetwork */
/** @type {Record<string, DeptNetwork>} */
export const NETWORK = {
${Object.entries(D).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')},
};
`);
console.log(Object.keys(D).length, 'départements', stations.length, 'gares', lines.length, 'lignes ; sans voisin par le train :', Object.keys(D).filter((d) => !D[d].rail.length).join(' '));
