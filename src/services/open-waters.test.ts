// Navires d'Open Waters (24/12/2026) : conversion au format AIS, dates réelles, limites du service, lecture par le navigateur.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseAisMessage } from '../../api/_lib/ais-snapshot.js';
import { AIS_ZONES, freshMessages, toAisMessages, vesselsUrl } from './open-waters.js';

const vessel = (over: Record<string, unknown> = {}) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [1.8, 50.9] },
  properties: {
    mmsi: '228000001', name: 'ESSAI', kind: 'vessel', source: 'aishub', type: 70, sog: 11.2, cog: 200, heading: 201, nav_status: 0,
    destination: 'LE HAVRE', draught: 6.1, length: 120, to_bow: 100, to_stern: 20, seen: '2026-12-24T12:40:05Z', ...over,
  },
});

describe('zones', () => {
  it('au plus 100 degrés carrés par lecture (limite du service)', () => {
    for (const { label, box: [[s, w], [n, e]] } of AIS_ZONES) expect((n - s) * (e - w), label).toBeLessThanOrEqual(100);
    expect(AIS_ZONES.slice(0, 6).every((z) => z.metro)).toBe(true);
  });
  it('seulement les positions de moins de 15 min', () => { expect(vesselsUrl(AIS_ZONES[0]!.box)).toContain('max_age=15m'); });
});

describe('conversion', () => {
  it('relue par le suivi du serveur : date du navire, type, destination', () => {
    const [fixed, position] = toAisMessages(vessel()).map((m) => parseAisMessage(m));
    expect(fixed).toMatchObject({ kind: 'static', mmsi: '228000001', type: 70, destination: 'LE HAVRE', length: 120, draught: 6.1 });
    expect(position).toMatchObject({ kind: 'position', lat: 50.9, lon: 1.8, sog: 11.2, status: 0, classA: true, at: Date.parse('2026-12-24T12:40:05Z') });
  });
  it('vitesse absente : jamais 0', () => {
    expect(parseAisMessage(toAisMessages(vessel({ sog: undefined }))[1]!)).toMatchObject({ sog: null });
  });
  it('bouée, station, position reprise d’aisstream ou sans date : écartées', () => {
    for (const over of [{ kind: 'aton' }, { kind: 'base' }, { source: 'aisstream' }, { seen: undefined }]) expect(toAisMessages(vessel(over))).toEqual([]);
  });
  it('position déjà lue : pas un nouveau message ; réponse illisible : une erreur, pas une mer vide', () => {
    const known = new Map<string, string>();
    const first = freshMessages({ features: [vessel()] }, known);
    expect([first.messages.length, first.newest]).toEqual([2, Date.parse('2026-12-24T12:40:05Z')]);
    expect(freshMessages({ features: [vessel()] }, known).messages).toEqual([]);
    expect(() => freshMessages({ error: 'x' }, known)).toThrow();
  });
});

describe('lecture par le navigateur', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
  it('métropole d’abord, moins de 20 lectures par minute, attente demandée respectée, retard dit', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-24T12:41:00Z') });
    vi.resetModules();
    vi.stubEnv('VITE_AIS_RELAY_URL', 'wss://exemple.test/relay');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const urls: string[] = [];
    let status = 200;
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ features: [vessel()] }), { status, headers: { 'retry-after': '300' } });
    });
    const ais = await import('./ais-connection.ts');
    const got: string[] = [];
    ais.onAisMessage((m) => got.push(m));
    expect(ais.getAisConnectionStatus()).toBe('disconnected');
    ais.connectAis();
    ais.connectAis();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(urls.length).toBeLessThanOrEqual(15);
    expect(urls.slice(0, 6)).toEqual(AIS_ZONES.slice(0, 6).map((z) => vesselsUrl(z.box)));
    expect(got).toHaveLength(2);
    expect([ais.getAisConnectionStatus(), ais.getAisLastMessageTs()]).toEqual(['connected', Date.parse('2026-12-24T12:40:05Z')]);
    status = 429;
    await vi.advanceTimersByTimeAsync(120_000);
    const refused = urls.length;
    await vi.advanceTimersByTimeAsync(170_000);
    expect(urls.length).toBe(refused);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ais.getAisConnectionStatus()).toBe('stale');
    ais.disconnectAis();
  });
});
