// tests/anticipation-network.test.ts : effets en chaîne (24/12/2026) : liens prouvés ou non, jours aveugles, causes en cours, relève.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { historyOf, type Digest } from '../api/_lib/anticipation/daily-digest.js';
import { addDays } from '../api/_lib/anticipation/daily-model.js';
import { TOPICS } from '../api/_lib/anticipation/daily-topics.js';
import { CANDIDATES, measureLinks, SPREAD, WEATHER } from '../api/_lib/anticipation/links.js';
import { NETWORK } from '../api/_lib/anticipation/network-data.js';
import { __resetNetworkForTests, activeCauses, readNetwork, tickNetwork } from '../api/_lib/anticipation/network-room.js';
import { cascade, weight, type Link } from '../src/services/cascade.js';

const at = (day: string, hour: number) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
/** 60 jours. Dans dix départements, une grève un jour sur six ; `follow` : transports touchés six heures après. */
function sample(follow: boolean, sameEvent = false): { days: Map<string, Digest>; names: string[] } {
  const names = Array.from({ length: 60 }, (_, i) => addDays('2026-10-01', i));
  const days = new Map<string, Digest>(names.map((d, i) => {
    const facts: Digest['facts'] = [];
    for (let k = 1; k <= 9; k += 1) {
      const dept = `0${k}`;
      if ((i + k) % 6 === 0) { facts.push(['greve', dept, at(d, 8), `g${i}-${k}`]); if (follow) facts.push(['transport', dept, at(d, 14), sameEvent ? `g${i}-${k}` : `t${i}-${k}`]); }
      else if (!follow && (i * 7 + k * 5) % 6 === 1) facts.push(['transport', dept, at(d, 14), `t${i}-${k}`]);
    }
    return [d, { n: 3000, calls: [], facts }];
  }));
  return { days, names };
}
const find = (r: { links: Link[] }, cause: string, effect: string) => r.links.find((l) => l.cause === cause && l.effect === effect && l.where === 'ici') as Link;

describe('liens mesurés', () => {
  it('chaque lien candidat porte sur des sujets connus et une explication, sans doublon', () => {
    const topics = new Set<string>(TOPICS.map((t) => t.id));
    for (const [cause, effect, why] of CANDIDATES) { expect(topics.has(cause) || cause in WEATHER, cause).toBe(true); expect(topics.has(effect), effect).toBe(true); expect(cause).not.toBe(effect); expect(why.length).toBeGreaterThan(5); }
    expect(new Set(CANDIDATES.map(([a, b]) => `${a}>${b}`)).size).toBe(CANDIDATES.length);
    for (const [t] of SPREAD) expect(topics.has(t)).toBe(true);
  });
  it('une suite régulière est prouvée ; deux sujets sans rapport ne le sont pas', () => {
    const a = sample(true), b = sample(false);
    const yes = find(measureLinks(historyOf(a.days, new Map()), a.names, {}), 'greve', 'transport'), no = find(measureLinks(historyOf(b.days, new Map()), b.names, {}), 'greve', 'transport');
    expect(yes.proven).toBe(true);
    expect(yes.lift).toBeGreaterThan(1.5);
    expect(no.proven).toBe(false);
  });
  it('un même événement classé dans deux sujets n’est pas une suite', () => {
    const { days, names } = sample(true, true);
    expect(find(measureLinks(historyOf(days, new Map()), names, {}), 'greve', 'transport').hits).toBe(0);
  });
  it('un jour sans relevé de presse, et ceux qui y mènent, sont écartés', () => {
    const { days, names } = sample(true);
    const all = measureLinks(historyOf(days, new Map()), names, {}).days;
    days.set('2026-11-01', { n: 5, facts: [], calls: [] });
    expect(measureLinks(historyOf(days, new Map()), names, {}).days).toBe(all - 3);
  });
});

describe('cascade', () => {
  const link = (cause: string, effect: string, proven: boolean, over: Partial<Link> = {}): Link => ({ cause, effect, why: 'w', where: 'ici', cases: 50, days: 20, hits: 20, usual: 0.19, lift: 2, proven, ...over });
  const links = [link('pluie_orange', 'inondation', true), link('pluie_orange', 'terrain', false), link('inondation', 'transport', true), link('inondation', 'terrain', true), link('inondation', 'inondation', true, { where: 'region' })];
  it('chiffre seulement les liens prouvés, prouvés d’abord, sans répéter un effet ni compter les voisins', () => {
    const steps = cascade('pluie_orange', links, () => 0.1);
    expect(steps.map((s) => [s.effect, s.p === null])).toEqual([['inondation', false], ['terrain', true]]);
    expect(steps[0].p).toBeCloseTo(21.9 / 60);
    expect(steps[0].then.map((s) => s.effect)).toEqual(['transport']);
    expect(weight(steps)).toBeCloseTo(21.9 / 60 - 0.19);
  });
  it('plafonnée, et muette quand l’habitude du département est inconnue', () => {
    expect(cascade('pluie_orange', links, () => 0.9)[0].p).toBe(0.9);
    expect(cascade('pluie_orange', links, () => 0.003)[0].p).toBeGreaterThan(0.05);
    expect(cascade('pluie_orange', links, () => undefined)[0].p).toBeNull();
  });
});

describe('réseau physique', () => {
  it('96 départements ; les voisins par le train le sont dans les deux sens', () => {
    expect(Object.keys(NETWORK)).toHaveLength(96);
    for (const [d, v] of Object.entries(NETWORK)) for (const o of v.rail) expect(NETWORK[o].rail, `${d}-${o}`).toContain(d);
    expect(NETWORK['32'].rail).toContain('31');
  });
});

describe('en service', () => {
  const NOW = Date.parse('2026-12-24T12:00:00Z');
  const art = (id: number, title: string, iso: string, eventId: number | null = id) => ({ id, title, at: Date.parse(iso), lat: 45.76, lon: 4.83, eventId });
  const vig = { periods: [{ echeance: 'J', departments: [{ code: '29', phenomena: [{ id: '1', color: 2 }] }] }, { echeance: 'J1', departments: [{ code: '29', phenomena: [{ id: '1', color: 4 }, { id: '6', color: 3 }] }, { code: '99', phenomena: [{ id: '1', color: 3 }] }] }] };
  let root = '';
  beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), 'reseau-')); __resetNetworkForTests(); });
  afterEach(async () => { vi.restoreAllMocks(); await rm(root, { recursive: true, force: true }); });

  it('causes en cours : fait le plus récent, vigilance la plus forte, rien de vieux ni d’inconnu', () => {
    const list = activeCauses([art(1, 'Violent incendie dans un immeuble', '2026-12-24T08:00:00Z'), art(2, 'Violent incendie dans une usine', '2026-12-24T10:00:00Z'), art(3, 'Violent incendie dans un immeuble', '2026-12-20T10:00:00Z')], vig, NOW);
    expect(list.filter((a) => a.dept === '69')).toMatchObject([{ cause: 'incendie', title: 'Violent incendie dans une usine' }]);
    expect(list.filter((a) => a.dept !== '69')).toMatchObject([{ cause: 'vent_orange', dept: '29', title: 'Vigilance rouge vent violent, demain' }]);
  });
  it('relève un quart d’heure sur l’autre, liens réappris une fois par jour', async () => {
    const learn = vi.fn(async () => ({ links: [], days: 65, habits: {} })), read = vi.fn(async () => [art(1, 'Violent incendie dans un immeuble', '2026-12-24T08:00:00Z')]);
    const run = (now: number) => tickNetwork({ now, root, read, learn, vigilance: async () => null });
    await run(NOW); await run(NOW + 60_000); await run(NOW + 16 * 60_000);
    expect([learn.mock.calls.length, read.mock.calls.length]).toEqual([1, 2]);
    expect(await readNetwork(root)).toMatchObject({ days: 65, pressRead: false, active: [{ cause: 'incendie', dept: '69' }] });
  });
  it('base injoignable : le dernier réseau reste servi', async () => {
    const learn = async () => ({ links: [], days: 65, habits: {} }), log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await tickNetwork({ now: NOW, root, learn, vigilance: async () => null, read: async () => [] });
    await tickNetwork({ now: NOW + 3_600_000, root, learn, vigilance: async () => null, read: async () => { throw new Error('panne'); } });
    expect((await readNetwork(root)).madeAt).toBe(new Date(NOW).toISOString());
    expect(log).toHaveBeenCalledOnce();
  });
});
