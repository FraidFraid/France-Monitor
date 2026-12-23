// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { OutlookFactor, OutlookResponse } from '../types/index.ts';
import { MyPlacesPanel } from '../components/anticipation/my-places-panel.ts';
import { locate, readMyPlaces, routeBetween, saveMyPlaces, threatsTo, type MyPlace } from './my-places.ts';

const f = (over: Partial<OutlookFactor>): OutlookFactor => ({ id: 'x', domain: 'meteo', dept: ['69'], days: ['2026-12-24'], level: null, title: 'T', detail: null, source: 'S', ...over });
const outlook = (factors: OutlookFactor[]): OutlookResponse => ({ generatedAt: 'g', days: ['2026-12-24'], coverage: [], factors, cells: [], undated: [], usual: {}, sites: { total: 0, items: [] } });
const LYON: MyPlace = { id: 'p1', name: 'Dépôt', address: 'Lyon', lon: 4.83, lat: 45.76, dept: '69' };
const PARIS: MyPlace = { id: 'p2', name: 'Magasin', address: 'Paris', lon: 2.35, lat: 48.85, dept: '75' };
const reply = (body: unknown): typeof fetch => async () => new Response(JSON.stringify(body));
const at = (p: MyPlace) => ({ line: [[p.lon, p.lat]], depts: [p.dept] });
const flush = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); };

beforeEach(() => { localStorage.clear(); });

describe('annonces qui touchent un lieu', () => {
  it('placée : seulement à côté, même dans le bon département ; sinon département ; nationale seulement avec un niveau', () => {
    const o = outlook([
      f({ id: 'loin', domain: 'routes', geo: [[[4.4, 45.9]]] }), f({ id: 'pres', domain: 'routes', geo: [[[4.84, 45.77]]] }),
      f({ id: 'vent', level: 'orange' }), f({ id: 'ailleurs', dept: ['13'], level: 'rouge' }), f({ id: 'parc', dept: [] }), f({ id: 'ecowatt', dept: [], level: 'rouge' }),
      f({ id: 'train', domain: 'trains', wide: true }), f({ id: 'vieille', domain: 'routes', standing: true, geo: [[[4.84, 45.77]]] })]);
    expect(threatsTo(at(LYON), o).map((t) => [t.factor.id, t.scope])).toEqual([['ecowatt', 'pays'], ['vent', 'departement'], ['pres', 'proche'], ['train', 'region'], ['vieille', 'proche']]);
  });
  it('trajet : coupure sur l’itinéraire entre deux sommets, et départements traversés', () => {
    const trip = { line: [[2.35, 48.85], [4.83, 45.76]], depts: ['75', '69', '71'] };
    const o = outlook([f({ id: 'sur', domain: 'routes', dept: ['58'], geo: [[[3.59, 47.305]]] }), f({ id: 'hors', domain: 'routes', dept: ['58'], geo: [[[3.2, 47.305]]] }), f({ id: 'neige', dept: ['71'], level: 'jaune' })]);
    expect(threatsTo(trip, o).map((t) => t.factor.id)).toEqual(['neige', 'sur']);
  });
});

describe('Géoplateforme', () => {
  const feature = (score: number) => ({ features: [{ geometry: { coordinates: [4.83, 45.76] }, properties: { label: 'Place Bellecour 69002 Lyon', score, depcode: '69' } }] });
  it('adresse reconnue, douteuse ou absente', async () => {
    expect(await locate('bellecour', reply(feature(0.9)))).toEqual({ address: 'Place Bellecour 69002 Lyon', lon: 4.83, lat: 45.76, dept: '69' });
    expect(await locate('zzz', reply(feature(0.2)))).toBeNull();
    expect(await locate('zzz', reply({ features: [] }))).toBeNull();
  });
  it('itinéraire allégé, bouts gardés, départements relevés', async () => {
    const coordinates = Array.from({ length: 101 }, (_, i) => [2.35 + i * 0.001, 48.85]);
    const t = await routeBetween(PARIS, LYON, { at: () => ({ code: '94', nom: 'Val-de-Marne' }), nameOf: () => null }, reply({ distance: 465.4, geometry: { coordinates } }));
    expect(t?.km).toBe(465);
    expect(t?.line.length).toBeLessThan(30);
    expect([t?.line[0], t?.line.at(-1)]).toEqual([[2.35, 48.85], [2.45, 48.85]]);
    expect(t?.depts).toEqual(['75', '69', '94']);
  });
});

describe('bloc Mes sites', () => {
  it('ajout, annonce et conseil, retrait ; rien d’autre que l’adresse ne sort', async () => {
    const urls: string[] = [];
    const panel = new MyPlacesPanel({ fetchImpl: async (u) => { urls.push(String(u)); return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [4.83, 45.76] }, properties: { label: 'Lyon', score: 0.9, depcode: '69' } }] })); } });
    panel.update(outlook([f({ id: 'pres', domain: 'routes', title: 'Route coupée <i>', geo: [[[4.84, 45.77]]] })]));
    const [name, address] = panel.el.querySelectorAll('input');
    name.value = 'Dépôt secret'; address.value = 'Lyon';
    panel.el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(readMyPlaces().places.map((p) => p.name)).toEqual(['Dépôt secret']);
    expect(urls).toHaveLength(1);
    expect(urls[0]).not.toContain('secret');
    expect(panel.el.textContent).toContain('prévoir un autre itinéraire');
    expect(panel.el.querySelector('li i')).toBeNull();
    panel.el.querySelector<HTMLElement>('[data-remove]')?.click();
    expect(readMyPlaces().places).toEqual([]);
  });
  it('« NOUVEAU » : seulement après une première visite, et quand le niveau monte', () => {
    saveMyPlaces({ places: [LYON], trips: [] });
    const show = (level: 'jaune' | 'orange'): string => { const p = new MyPlacesPanel(); p.update(outlook([f({ id: 'vent', level })])); return p.el.textContent ?? ''; };
    expect(show('jaune')).not.toContain('NOUVEAU');
    expect(show('jaune')).not.toContain('NOUVEAU');
    expect(show('orange')).toContain('NOUVEAU');
    localStorage.removeItem('fm.anticipation.lieux.vus.v1');
    new MyPlacesPanel().update(outlook([]));
    expect(show('jaune')).toContain('NOUVEAU'); // lieu tranquille jusque-là
  });
  it('stockage abîmé : liste vide', () => { localStorage.setItem('fm.anticipation.lieux.v1', '{"places":[{"id":1}],"trips":"x"}'); expect(readMyPlaces()).toEqual({ places: [], trips: [] }); });
});
