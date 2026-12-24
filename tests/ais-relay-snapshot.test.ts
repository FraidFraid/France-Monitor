import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZONE_SILENT_MS, createAisTracker, relayZones, slowVesselsResponse } from '../api/_lib/ais-snapshot.js';
import { __setKvClientForTests } from '../api/_lib/kv-history.js';
import { getRelayHttpBaseUrl, startRelayServer } from '../ais-relay.js';
import { AIS_ZONES } from '../src/services/open-waters.js';
import { fixtureText } from './helpers/traffic-fixtures.ts';

type Relay = { saveStatics(reason?: string): Promise<{ ok: boolean; persisted: boolean; error?: string; count: number; bytes: number }>; server: { address(): { port: number } | string | null; once(e: string, f: () => void): void; listening: boolean }; close(): void };
let relay: Relay | null = null;

afterEach(() => { relay?.close(); relay = null; __setKvClientForTests(null); vi.restoreAllMocks(); });

async function started(tracker = createAisTracker()): Promise<number> {
  relay = startRelayServer({ port: 0, tracker }) as Relay;
  if (!relay.server.listening) await new Promise<void>((resolve) => relay?.server.once('listening', resolve));
  const address = relay.server.address();
  if (!address || typeof address === 'string') throw new Error('adresse du relais inconnue');
  return address.port;
}

/** Un navire comme le service le rend. */
const feature = (mmsi: string, lat: number, lon: number, over: Record<string, unknown> = {}) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { mmsi, kind: 'vessel', source: 'aishub', seen: new Date(Date.now() - 60_000).toISOString(), sog: 0.4, nav_status: 1, name: `ESSAI ${mmsi}`, type: 80, ...over },
});
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const METRO = AIS_ZONES.filter((z) => z.metro);

describe('relevé Open Waters (24/12/2026)', () => {
  async function polling(fetchImpl: (url: string, init: RequestInit) => Promise<Response>): Promise<number> {
    __setKvClientForTests({ get: async () => null, set: async () => {} });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    relay = startRelayServer({ port: 0, poll: true, fetchImpl, userAgent: 'essai/1.0', pollMs: 60_000, zoneGapMs: 1, tracker: createAisTracker() }) as Relay;
    if (!relay.server.listening) await new Promise<void>((resolve) => relay?.server.once('listening', resolve));
    return (relay.server.address() as { port: number }).port;
  }
  it('chaque zone de métropole est lue une fois par tour, navires comptés, position des navires sensibles non publiée', async () => {
    const urls: string[] = [];
    const port = await polling(async (url, init) => {
      urls.push(url);
      expect((init.headers as Record<string, string>)['User-Agent']).toBe('essai/1.0');
      return reply({ features: urls.length === 1 ? [feature('229000001', 49.45, -0.45)] : [] });
    });
    await vi.waitFor(() => expect(urls).toHaveLength(METRO.length));
    expect(urls[0]).toBe('https://ais.openwaters.io/v1/vessels?bbox=48.2,-6,50.9,2.4&max_age=15m');
    const body = await (await fetch(`http://127.0.0.1:${port}/snapshot`)).json() as { vessels: number; sensitive: { list: Array<Record<string, unknown>> } };
    expect(body.vessels).toBe(1);
    expect(body.sensitive.list).toHaveLength(1);
    expect(body.sensitive.list[0]).not.toHaveProperty('lat');
  });
  it('service en panne : chaque zone est nommée coupée, jamais « calme »', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    const port = await polling(async () => { calls += 1; return reply({}, 500); });
    await vi.waitFor(() => expect(calls).toBe(METRO.length));
    const slow = await (await fetch(`http://127.0.0.1:${port}/slow-vessels`)).json() as { errors: string[]; zones: Array<{ label: string; muted: boolean }> };
    expect(slow.zones.map((z) => [z.label, z.muted])).toEqual(METRO.map((z) => [z.label, true]));
    expect(slow.errors).toHaveLength(METRO.length);
    expect(slow.errors[0]).toContain('Manche');
    expect(said.mock.calls.flat().join(' ')).toContain('HTTP 500');
  });
  it('trop de demandes (429) : le tour s’arrête aussitôt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    await polling(async () => { calls += 1; return reply({}, 429, { 'retry-after': '120' }); });
    await new Promise((r) => { setTimeout(r, 80); });
    expect(calls).toBe(1);
  });
  it('/slow-vessels fermé à Internet, /snapshot fermé aux autres sites', async () => {
    const port = await started();
    const get = (path: string, headers: Record<string, string>) => fetch(`http://127.0.0.1:${port}${path}`, { headers }).then((r) => r.status);
    expect(await get('/slow-vessels', { 'x-forwarded-for': '203.0.113.7' })).toBe(404);
    expect(await get('/slow-vessels', { 'cf-connecting-ip': '203.0.113.7' })).toBe(404);
    expect(await get('/slow-vessels', {})).toBe(200);
    expect(await get('/snapshot', { origin: 'https://exemple-tiers.test' })).toBe(403);
    expect(await get('/snapshot', { origin: 'https://www.francemonitor.com' })).toBe(200);
  });
});

describe('GET /snapshot et /health (relevé local, sans lecture)', () => {
  it('instantané JSON, cache court ; panne nommée', async () => {
    const tracker = createAisTracker();
    for (const l of fixtureText('ais-messages.jsonl').split('\n').filter(Boolean)) tracker.ingest(l);
    const port = await started(tracker);
    const r = await fetch(`http://127.0.0.1:${port}/snapshot`);
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
    expect(r.headers.get('cache-control')).toBe('public, max-age=30');
    const body = await r.json() as { lastMessageAt: string; errors: string[] };
    expect(body.lastMessageAt).toBe('2026-10-03T13:19:48.822Z');
    expect(body.errors).toEqual(['AIS : source des navires injoignable']);
  });
  it('/health inchangé ; /opensky retiré (404)', async () => {
    const port = await started();
    expect(await (await fetch(`http://127.0.0.1:${port}/health`)).json()).toMatchObject({ ok: true, ais: false });
    expect((await fetch(`http://127.0.0.1:${port}/opensky`)).status).toBe(404);
  });
});

describe('mémoire MMSI, fermeture', () => {
  it('sauvegarde de la mémoire MMSI : succès journalisé ; échec Redis journalisé, jamais avalé', async () => {
    const tracker = createAisTracker();
    for (const l of fixtureText('ais-messages.jsonl').split('\n').filter(Boolean)) tracker.ingest(l);
    const written: string[] = [];
    __setKvClientForTests({ get: async () => null, set: async () => {}, setStrict: async (_k: string, v: string) => { written.push(v); return true; } } as never);
    relay = startRelayServer({ port: 0, tracker }) as Relay;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = await relay.saveStatics('essai');
    expect([ok.ok, ok.persisted]).toEqual([true, true]);
    expect(JSON.parse(written[0]).length).toBe(ok.count);
    expect(ok.bytes).toBeLessThanOrEqual(900 * 1024);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Mémoire MMSI sauvée (essai)'));
    __setKvClientForTests({ get: async () => null, set: async () => {}, setStrict: async () => { throw new Error('quota dépassé'); } } as never);
    const ko = await relay.saveStatics('essai');
    expect(ko.ok).toBe(false);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('échouée'));
    expect(err).toHaveBeenCalledWith(expect.stringContaining('quota dépassé'));
  });
  it('après close() : plus aucune lecture', async () => {
    __setKvClientForTests({ get: async () => null, set: async () => {} });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let calls = 0;
    const fetchImpl = async () => { calls += 1; return reply({ features: [] }); };
    relay = startRelayServer({ port: 0, poll: true, fetchImpl, pollMs: 1, zoneGapMs: 1, tracker: createAisTracker() }) as Relay;
    await vi.waitFor(() => expect(calls).toBeGreaterThan(8));
    relay.close(); relay = null;
    await new Promise((r) => { setTimeout(r, 20); });
    const after = calls;
    await new Promise((r) => { setTimeout(r, 60); });
    expect(calls).toBe(after);
  });
  it('l’URL HTTP du relais ne dépend plus de AIR_RELAY_URL', () => {
    vi.stubEnv('AIR_RELAY_URL', 'https://autre.example');
    vi.stubEnv('RELAY_PORT', '8090');
    expect(getRelayHttpBaseUrl()).toBe('http://127.0.0.1:8090');
    vi.unstubAllEnvs();
  });
});

describe('navires lents pour la veille des câbles (souveraineté § 2.2, arbitrage 8)', () => {
  const NOW = Date.parse('2026-10-03T13:20:00Z');
  const loaded = () => {
    const tracker = createAisTracker();
    for (const l of fixtureText('ais-messages.jsonl').split('\n').filter(Boolean)) tracker.ingest(l);
    return tracker;
  };
  it('eaux françaises, vus depuis moins de 15 min, vitesse connue sous 2 nœuds', () => {
    const slow = loaded().slowVessels(NOW);
    expect(slow).toHaveLength(20);
    expect(slow.every((v) => typeof v.sog === 'number' && v.sog < 2)).toBe(true);
    expect(slow[0]).toMatchObject({ mmsi: '224016730', type: null, typeCode: null, status: 3, sog: 1.7, lastAt: '2026-10-03T13:19:44.977Z' });
    expect(loaded().slowVessels(NOW + 16 * 60_000)).toEqual([]);
  });
  it('position sans vitesse : jamais retenue (une absence n’est pas un arrêt)', () => {
    const tracker = createAisTracker();
    tracker.ingest(JSON.stringify({
      MessageType: 'PositionReport',
      MetaData: { MMSI: 229000009, ShipName: 'SANS VITESSE', latitude: 42.85, longitude: 4.8558, time_utc: '2026-10-03 13:19:00.000 +0000 UTC' },
      Message: { PositionReport: { Latitude: 42.85, Longitude: 4.8558, NavigationalStatus: 1 } },
    }));
    expect(tracker.slowVessels(NOW)).toEqual([]);
  });
  it('corps de /slow-vessels : date, dernier message en eaux françaises, pannes nommées comme /snapshot', () => {
    const body = slowVesselsResponse(loaded(), NOW, { hasKey: true, upstreamOpen: false });
    expect([body.at, body.lastMessageAt, body.vessels.length, body.errors, body.zones]).toEqual([
      '2026-10-03T13:20:00.000Z', '2026-10-03T13:19:48.822Z', 20, ['AIS : source des navires injoignable'], [],
    ]);
  });
  it('zones des lots amont (veille des câbles) : boîtes métropolitaines seulement, muettes si le lot est coupé ou muet depuis plus de 15 min', () => {
    const box = (s: number, w: number, n: number, e: number): [[number, number], [number, number]] => [[s, w], [n, e]];
    const lots = [
      { index: 0, open: true, lastAt: NOW - 60_000, labels: ['golfe du Lion'], metro: true, boxes: [{ label: 'golfe du Lion', metro: true, box: box(41, 1.8, 44.8, 8.2) }] },
      { index: 1, open: true, lastAt: NOW - ZONE_SILENT_MS - 1, labels: ['Gironde', 'Antilles'], metro: true, boxes: [
        { label: 'Gironde', metro: true, box: box(44.5, -1.3, 45.4, -0.4) }, { label: 'Antilles', metro: false, box: box(14, -62.5, 19.5, -58) },
      ] },
      { index: 2, open: false, lastAt: null, labels: ['Manche'], metro: true, boxes: [{ label: 'Manche', metro: true, box: box(48.2, -6, 50.9, 2.4) }] },
    ];
    expect(relayZones(lots, NOW)).toEqual([
      { label: 'golfe du Lion', box: box(41, 1.8, 44.8, 8.2), muted: false },
      { label: 'Gironde', box: box(44.5, -1.3, 45.4, -0.4), muted: true },
      { label: 'Manche', box: box(48.2, -6, 50.9, 2.4), muted: true },
    ]);
  });
  it('GET /slow-vessels : JSON, jamais mis en cache hors du serveur ; /snapshot inchangé à côté (cache distinct)', async () => {
    const port = await started(loaded());
    const r = await fetch(`http://127.0.0.1:${port}/slow-vessels`);
    expect([r.status, r.headers.get('cache-control')]).toEqual([200, 'no-store']);
    const body = await r.json() as { lastMessageAt: string; vessels: unknown[]; errors: string[] };
    expect([body.lastMessageAt, Array.isArray(body.vessels), body.errors]).toEqual(['2026-10-03T13:19:48.822Z', true, ['AIS : source des navires injoignable']]);
    const snap = await (await fetch(`http://127.0.0.1:${port}/snapshot`)).json() as { vessels: unknown; zones: unknown[]; errors: string[] };
    expect([typeof snap.vessels, snap.zones.length, snap.errors]).toEqual(['number', 4, ['AIS : source des navires injoignable']]);
  });
});
