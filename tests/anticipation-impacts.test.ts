import { describe, expect, it } from 'vitest';
import { sitesAtRisk } from '../api/_lib/anticipation/impacts.js';
import { kmToLine } from '../src/services/proximity.js';
import { OUTLOOK_SITES } from '../api/_lib/anticipation/outlook-sites-data.js';

type Site = (typeof OUTLOOK_SITES)[number];
const river = (level: string) => ({ id: 'crue', domain: 'crues', level, days: ['2026-12-24'], geo: [[[2, 48], [2.2, 48]]] });
const road = { id: 'route', domain: 'routes', level: null, days: ['2026-12-24', '2026-12-25'], geo: [[[2.1, 48.01]]] };
const site = (kind: string, id: string, lon: number, lat: number, flood: string | null): Site => [kind, id, id, 'X', '45', lon, lat, flood, null];

describe('effets en chaîne', () => {
  it('distance au segment, pas seulement à ses extrémités', () => {
    expect(kmToLine(2.1, 48.01, [[2, 48], [2.2, 48]])).toBeCloseTo(1.11, 1);
    expect(kmToLine(2, 49, [[2, 48]])).toBeCloseTo(111.2, 0);
  });
  it('crue : seulement les établissements en zone inondable ; crue extrême seulement en rouge', () => {
    const sites = [site('ehpad', 'moyen', 2.1, 48.01, 'moyen'), site('ehpad', 'extreme', 2.1, 48.01, 'extreme'), site('urgences', 'sec', 2.1, 48.01, null), site('ehpad', 'loin', 2.1, 48.1, 'moyen')];
    expect(sitesAtRisk([river('jaune')], sites).items.map((s) => s.id)).toEqual(['moyen']);
    expect(sitesAtRisk([river('rouge')], sites).items.map((s) => s.id)).toEqual(['extreme', 'moyen']);
  });
  it('cumul crue et route coupée en tête ; coupure installée ignorée', () => {
    const sites = [site('urgences', 'route-seule', 2.1, 48.03, null), site('seveso_haut', 'cumul', 2.1, 48.01, 'moyen')];
    const r = sitesAtRisk([river('jaune'), road], sites);
    expect(r.items.map((s) => s.id)).toEqual(['cumul', 'route-seule']);
    expect(r.items[0].hits.map((h) => h.domain).sort()).toEqual(['crues', 'routes']);
    expect(sitesAtRisk([{ ...road, standing: true as const }], sites).total).toBe(0);
  });
  it('table : urgences et Seveso seuil haut complets, positions plausibles', () => {
    expect(OUTLOOK_SITES.filter((s) => s[0] === 'urgences').length).toBeGreaterThan(600);
    expect(OUTLOOK_SITES.filter((s) => s[0] === 'seveso_haut').length).toBeGreaterThan(600);
    expect(OUTLOOK_SITES.filter((s) => s[0] === 'ehpad').every((s) => s[7] !== null)).toBe(true);
    expect(new Set(OUTLOOK_SITES.map((s) => s[1])).size).toBe(OUTLOOK_SITES.length);
  });
});
