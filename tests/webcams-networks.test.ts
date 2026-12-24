// tests/webcams-networks.test.ts : réseaux nationaux de webcams (24/12/2026) : lecture des quatre sources, sans réseau.
import { describe, expect, it } from 'vitest';
import { spreadWebcams } from '../src/components/deckgl/webcams-map.ts';
import { buildWebcamsView } from '../src/components/layer-panel/webcams.ts';
import type { Webcam, WebcamsDataset } from '../src/types/index.ts';
// @ts-expect-error script JS sans types
import * as net from '../scripts/webcams-networks.mjs';
// @ts-expect-error script JS sans types
import { buildWebcams, distanceM } from '../scripts/build-webcams.mjs';

const draft = (w: Record<string, unknown>): Record<string, unknown> => ({ imageUrl: null, ...w });

describe('Lambert 93', () => {
  it('retombe sur les positions connues (IGN : Paris Notre-Dame, origine du méridien)', () => {
    const [lon, lat] = net.fromLambert93(652381, 6861686) as [number, number];
    expect(lon).toBeCloseTo(2.35, 2);
    expect(lat).toBeCloseTo(48.853, 2);
    expect((net.fromLambert93(700000, 6600000) as number[])[0]).toBeCloseTo(3, 6);
    expect((net.fromLambert93(700000, 6600000) as number[])[1]).toBeCloseTo(46.5, 6);
  });
});

describe('Bison Futé', () => {
  const f = (p: object, c: number[] = [972008.24, 6497229.05]): object => ({ id: 'c1', properties: { libelleCamera: 'A43', fluxCameraOk: true, gestionnaire: 'AREA', sourceFlux: 'camera-upload/x_1.mp4', ...p }, geometry: { coordinates: c } });
  it('place la caméra, lie son fichier et garde l’état de l’État', () => {
    const [a, b] = net.parseBisonFute({ features: [f({}), f({ fluxCameraOk: false })] }, draft);
    expect(a).toMatchObject({ dept: '73', status: 'ok', pageUrl: 'https://www.bison-fute.gouv.fr/camera-upload/x_1.mp4', imageUrl: null });
    expect(b.status).toBe('down');
  });
  it('écarte une adresse inattendue ou une position absente', () => {
    expect(net.parseBisonFute({ features: [f({ sourceFlux: 'https://ailleurs.example/x' }), f({}, [])] }, draft)).toEqual([]);
  });
});

describe('inforoutes des départements', () => {
  it('ne garde que le numéro, le titre, la position et l’état, jamais les champs techniques', () => {
    const j = { features: [{ properties: { id_webcam: '7', titre: 'Col', actif: '1', username: 'SECRET', password: 'SECRET', path_dossier: '/var/www/SECRET', url_distant: 'http://SECRET' }, geometry: { coordinates: [3.97, 45.355] } }, { properties: { id_webcam: '8', titre: 'Hors', actif: '1' }, geometry: { coordinates: [0, 0] } }] };
    const out = net.parseDepartment(j, 'www.inforoute43.fr', draft);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ dept: '43', status: 'ok', pageUrl: 'https://www.inforoute43.fr/#webcam-7' });
    expect(JSON.stringify(out)).not.toContain('SECRET');
  });
});

it('Guadeloupe : placée, rattachée au 971, état non inventé', () => {
  const out = net.parseGuadeloupe({ camera: [{ id: 'CAF029', lb: 'CAF-La Jaille II', pX: '16.2522', pY: '-61.57985' }, { id: 'x"', pX: '16.2', pY: '-61.5' }] }, draft);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ name: 'La Jaille II', dept: '971', status: 'unknown' });
  expect(net.deptAt(-21.1, 55.5)).toBe('974');
  expect(net.deptAt(48.85, 2.35)).toBe('75');
});

describe('Skaping', () => {
  const page = `<script>x={"explore":{"data":[{"label":"Le [port] \\"nord\\"","latitude":"43.33","longitude":"5.04","povs":{"1":{"is_online":true,"player_url":"https://www.skaping.com/a/port"},"2":{"is_online":true,"player_url":"https://www.skaping.com/a/port/video"}}},{"label":"Maroc","latitude":"31.5","longitude":"-9.7","povs":{"1":{"is_online":true,"player_url":"https://www.skaping.com/m/x"}}}]},"b":1}</script>`;
  it('lit les caméras de la page, une seule fois chacune, en France seulement', () => {
    const list = net.parseSkapingPage(page);
    expect(list).toHaveLength(3);
    expect(net.skapingDrafts(list, draft)).toMatchObject([{ id: 'skaping:a/port', name: 'Le [port] "nord"', dept: '13', status: 'ok' }]);
  });
  it('une page sans liste rend une liste vide', () => expect(net.parseSkapingPage('<html></html>')).toEqual([]));
});

describe('Viewsurf', () => {
  const v = (last: string | null, slug = 'france-aquitaine-biarritz-grande-plage'): object => net.viewsurfDraft({ url: `https://viewsurf.com/univers/plage/vue/13894-${slug}`, h: ['Biarritz Grande Plage'], last }, '2026-12-24', draft);
  it('place au centre de la commune et le dit', () => expect(v('12-24 11:00')).toMatchObject({ commune: 'Biarritz', dept: '64', approx: true, status: 'ok' }));
  it('sans date : inconnu ; vieille vue : arrêtée', () => {
    expect(v(null)).toMatchObject({ status: 'unknown' });
    expect(v('07-31 10:00')).toMatchObject({ status: 'down' });
  });
  it('l’heure de la dernière image l’emporte sur l’absence de date', () => {
    const t = (tsp: number): object => net.viewsurfDraft({ url: 'https://viewsurf.com/univers/montagne/vue/1-france-rhone-alpes-les-menuires-la-croix', h: ['x'], last: null, tsp }, '2026-12-24', draft);
    expect(t(Date.parse('2026-12-23T12:00Z') / 1000)).toMatchObject({ status: 'ok', commune: 'Les Belleville' });
    expect(t(Date.parse('2026-12-09T12:00Z') / 1000)).toMatchObject({ status: 'down' });
  });
  it('commune introuvable : pas de point inventé', () => expect(v(null, 'france-aquitaine-zzzz-plage')).toBeNull());
});

it('une même caméra routière chez l’État et au département ne compte qu’une fois', () => {
  const w = (id: string, source: string, lat: number, status = 'ok'): object => ({ id, source, lat, lon: 3, status, pageUrl: 'https://x.fr/' });
  const ids = (l: object[]): string[] => (net.dropRoadTwins(l, distanceM) as { id: string }[]).map((x) => x.id);
  expect(ids([w('d', 'departements', 45.0005), w('b', 'bison-fute', 45), w('s', 'skaping', 45)])).toEqual(['b', 's']);
  // Deux départements voisins montrent la même ; deux caméras d'un même site restent deux.
  expect(ids([w('departements:a/1', 'departements', 45), w('departements:b/7', 'departements', 45.0001), w('departements:a/2', 'departements', 45.0002)])).toEqual(['departements:a/1', 'departements:a/2']);
  expect(ids([w('d', 'departements', 45.0005), w('b', 'bison-fute', 45, 'down')])).toEqual(['d', 'b']);
});

it('une source en panne garde ses fiches de la relève précédente', async () => {
  const old = { id: 'skaping:a', name: 'A', lat: 45, lon: 3, commune: 'X', dept: '43', source: 'skaping', pageUrl: null, imageUrl: null, status: 'ok' };
  const none = async (): Promise<unknown[]> => [];
  const { dataset, errors } = await buildWebcams({
    fetchImpl: async () => { throw new Error('coupé'); }, sleep: async () => {}, log: () => {}, youtubeListUrl: null, localPlaces: true, previous: { sources: [], webcams: [old] },
    networks: { 'bison-fute': none, departements: none, viewsurf: none, skaping: async () => { throw new Error('panne'); } },
  });
  expect(dataset.webcams.map((w: { id: string }) => w.id)).toEqual(['skaping:a']);
  expect(errors.join()).toContain('1 fiches précédentes gardées');
});

describe('affichage', () => {
  const cam = (id: string, approx?: true): Webcam => ({
    id, name: id, lat: 43.48, lon: -1.55, commune: 'Biarritz', dept: '64', source: 'viewsurf', pageUrl: 'https://viewsurf.com/x', imageUrl: null, streamUrl: null, license: null,
    attribution: null, status: 'ok', httpStatus: null, contentType: null, checkedAt: null, countable: false, ...(approx ? { approx } : {}),
  });
  it('des webcams au même point restent cliquables une par une, à moins d’un kilomètre', () => {
    const at = spreadWebcams(Array.from({ length: 20 }, (_, i) => cam(`c${i}`, true)));
    expect(at[0]).toEqual([-1.55, 43.48]);
    expect(new Set(at.map(String)).size).toBe(20);
    for (const [lon, lat] of at) expect(distanceM({ lat, lon }, { lat: 43.48, lon: -1.55 })).toBeLessThan(1000);
  });
  it('dit la position approximative et la couverture par département', () => {
    const data: WebcamsDataset = { generatedAt: '2026-12-24T10:00:00Z', sources: [{ id: 'viewsurf', name: 'Viewsurf', license: null, url: 'https://viewsurf.com', count: 1 }], webcams: [cam('c', true)] };
    const html = JSON.stringify(buildWebcamsView({ data, error: null, selectedId: 'c', open: () => true }));
    expect(html).toContain('Placée au centre de la commune');
    expect(html).toContain('Pyrénées-Atlantiques (64)');
    expect(html).toContain('1 sur 101');
    expect(html).toContain('Haute-Corse (2B)');
    expect(html).toContain('Mayotte (976)');
  });
});
