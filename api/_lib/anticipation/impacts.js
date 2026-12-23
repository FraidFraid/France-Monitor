// api/_lib/anticipation/impacts.js : effets en chaîne des perspectives (23/12/2026). Relie une annonce placée (tronçon en vigilance crues,
// route coupée) aux établissements réellement à côté. Proximité constatée, jamais un effet prédit : la fiche dit « à vérifier ».
import { OUTLOOK_SITES } from './outlook-sites-data.js';
import { FLOOD_KM, ROAD_KM, kmToLine } from '../../../src/services/proximity.js';

export const SITES_MAX = 300;
const KIND_RANK = /** @type {Record<string, number>} */ ({ urgences: 0, seveso_haut: 1, ehpad: 2, seveso_bas: 3 });

/**
 * @typedef {{ factorId: string, domain: string, km: number, days: string[], check: string }} Hit
 * @typedef {{ id: string, kind: string, name: string, commune: string, dept: string, lon: number, lat: number, places: number|null, flood: string|null, hits: Hit[] }} SiteAtRisk
 */

/**
 * Établissements touchés, ceux qui cumulent plusieurs annonces un même jour d'abord.
 * @param {Array<{ id: string, domain: string, level: string|null, days: string[], standing?: true, geo?: number[][][] }>} factors
 * @param {typeof OUTLOOK_SITES} [sites]
 * @returns {{ total: number, items: SiteAtRisk[] }}
 */
export function sitesAtRisk(factors, sites = OUTLOOK_SITES) {
  const placed = factors.filter((f) => f.geo?.length && !f.standing);
  /** @type {SiteAtRisk[]} */
  const out = [];
  for (const [kind, id, name, commune, dept, lon, lat, flood, places] of placed.length ? sites : []) {
    /** @type {Hit[]} */
    const hits = [];
    for (const f of placed) {
      const river = f.domain === 'crues';
      // Zone de crue moyenne dès le jaune ; zone de crue extrême seulement en rouge.
      if (river ? !(flood === 'moyen' || (flood === 'extreme' && f.level === 'rouge')) : kind !== 'urgences' && kind !== 'seveso_haut') continue;
      const km = Math.min(.../** @type {number[][][]} */ (f.geo).map((line) => kmToLine(lon, lat, line)));
      if (km > (river ? FLOOD_KM : ROAD_KM)) continue;
      hits.push({ factorId: f.id, domain: f.domain, km: Math.round(km * 10) / 10, days: f.days, check: river ? 'plan inondation et accès' : 'itinéraire d\u2019accès' });
    }
    if (hits.length) out.push({ id, kind, name, commune, dept, lon, lat, places, flood, hits: hits.sort((a, b) => a.km - b.km) });
  }
  /** Domaines différents un même jour. */
  const overlap = (/** @type {SiteAtRisk} */ s) => Math.max(...s.hits.flatMap((h) => h.days.map((d) => new Set(s.hits.filter((x) => x.days.includes(d)).map((x) => x.domain)).size)));
  out.sort((a, b) => overlap(b) - overlap(a) || (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9) || a.hits[0].km - b.hits[0].km || a.id.localeCompare(b.id));
  return { total: out.length, items: out.slice(0, SITES_MAX) };
}
