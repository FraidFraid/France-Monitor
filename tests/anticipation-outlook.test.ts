// tests/anticipation-outlook.test.ts : perspectives à 7 jours par département (23/12/2026).
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error module JS sans déclaration
import { __resetOutlookForTests, freezeOutlook, loadOutlook } from '../api/_lib/anticipation/outlook-room.js';
// @ts-expect-error module JS sans déclaration
import { buildOutlook, datesInTitle, horizon } from '../api/_lib/anticipation/outlook.js';

const NOW = Date.parse('2026-12-23T18:00:00Z');
type Cell = { dept: string; day: string; level: string | null; domains: string[] };
type Factor = { id: string; domain: string; dept: string[]; days: string[]; level: string | null; title: string };
const cell = (o: { cells: Cell[] }, dept: string, day: string) => o.cells.find((c) => c.dept === dept && c.day === day);
const vigilance = { periods: [{ echeance: 'J1', begin: '2026-12-23T23:00:00Z', end: '2026-12-24T23:00:00Z', departments: [
  { code: '69', phenomena: [{ id: '1', color: 3, slots: [{ from: '2026-12-23T23:00:00Z', to: '2026-12-24T12:00:00Z', color: 3 }, { from: '2026-12-24T12:00:00Z', to: '2026-12-24T23:00:00Z', color: 1 }] }] }] }] };
const protests = { readAt: '2026-12-23T17:00:00Z', items: [
  { status: 'annonce', startsAt: '2026-12-24T13:00:00Z', dept: '69', city: 'Lyon', source: 'cgt' },
  { status: 'signale', startsAt: '2026-12-24T13:00:00Z', dept: '13', city: 'Marseille', source: 'presse' }] };

describe('horizon', () => {
  it('sept jours de Paris, aujourd’hui compris, aussi au changement d’heure', () => {
    expect(horizon(NOW)).toEqual(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']);
    expect(new Set(horizon(Date.parse('2027-03-26T23:30:00Z'))).size).toBe(7);
  });
});

describe('datesInTitle : la SNCF date la publication, le titre dit les travaux', () => {
  it.each([
    ['Travaux prévus le Week-end des 16 et 17 Janvier 2027', [['2027-01-16', '2027-01-17']]],
    ['Travaux les nuits du 14 au 18 décembre 2026 et du 04 au 15 janvier', [['2026-12-14', '2026-12-18'], ['2027-01-04', '2027-01-15']]],
    ['Travaux du 28 décembre au 3 janvier', [['2026-12-28', '2027-01-03']]],
    ['Travaux le samedi 26 décembre', [['2026-12-26', '2026-12-26']]],
    ['Travaux prévus sur le secteur de Lille', []],
    ['Travaux le 31 février', []],
  ])('%s', (title, expected) => { expect(datesInTitle(title, NOW)).toEqual(expected); });
});

describe('buildOutlook', () => {
  it('croise les domaines par département et par jour, niveau de la source seulement', () => {
    const o = buildOutlook({ vigilance, protests }, NOW);
    expect(cell(o, '69', '2026-12-24')).toMatchObject({ level: 'orange', domains: ['meteo', 'rassemblements'] });
    expect(cell(o, '69', '2026-12-25')).toBeUndefined(); // créneau fini à minuit : ne déborde pas
    expect(cell(o, '13', '2026-12-24')).toBeUndefined(); // déjà passé, relevé par la presse
  });
  it('dit jusqu’où chaque source voit, et laquelle n’est pas lue', () => {
    const o = buildOutlook({ vigilance, protests }, NOW);
    const cov = Object.fromEntries(o.coverage.map((c: { domain: string }) => [c.domain, c]));
    expect(cov.meteo).toMatchObject({ read: true, until: '2026-12-24' });
    expect(cov.rassemblements.until).toBe('2026-12-29');
    expect(cov.trains).toMatchObject({ read: false, until: null });
    expect(buildOutlook({}, NOW).coverage.every((c: { read: boolean }) => !c.read)).toBe(true);
  });
  it('trains : placés aux jours du titre, sinon rendus sans date', () => {
    const s = (id: string, title: string, over = {}) => ({ id, title, causeKind: 'travaux', scope: 'Hauts-de-France', start: '2026-12-10T08:00:00+01:00', end: '2027-01-20T23:59:00+01:00', trains: 10, ...over });
    const o = buildOutlook({ rail: { at: 'x', situations: [s('a', 'Travaux du 26 au 27 décembre'), s('b', 'Travaux prévus sur le secteur de Lille'), s('c', 'Travaux des 16 et 17 janvier'), s('d', 'Vacances scolaires', { causeKind: 'autre' })] } }, NOW);
    expect(o.factors.map((f: Factor) => f.id)).toEqual(['trains:a']);
    expect(o.factors[0].days).toEqual(['2026-12-26', '2026-12-27']);
    expect(o.factors[0].dept).toEqual(expect.arrayContaining(['59', '62', '02', '60', '80']));
    expect(o.cells).toEqual([]); // annonce régionale : ni case ni cumul
    expect(o.undated.map((u: { title: string }) => u.title)).toEqual(['Travaux prévus sur le secteur de Lille']);
  });
  it('routes : coupure datée placée, col d’hiver et rétrécissement écartés', () => {
    const e = (id: string, over = {}) => ({ id, kind: 'closure', subtype: 'roadClosed', label: 'Route coupée', road: 'N57', place: 'Lyon', lat: 45.76, lon: 4.84, start: '2026-12-20T08:00:00Z', end: '2026-12-25T10:00:00Z', dir: 'DIR Est', ...over });
    const o = buildOutlook({ road: { publishedAt: 'x', events: [e('a'), e('b', { subtype: 'closedPermanentlyForTheWinter' }), e('c', { kind: 'lane' }), e('d', { end: null })], longTerm: [] } }, NOW);
    expect(o.factors.map((f: Factor) => f.id)).toEqual(['routes:a']);
    expect(o.factors[0].days).toEqual(['2026-12-23', '2026-12-24', '2026-12-25']);
  });
  it('routes : coupure installée depuis plus de 30 jours montrée, sans case', () => {
    const e = { id: 'a13', kind: 'closure', subtype: 'roadClosed', lat: 48.85, lon: 2.35, start: '2026-11-16T08:00:00Z', end: '2027-08-31T10:00:00Z' };
    const o = buildOutlook({ road: { publishedAt: 'x', events: [], longTerm: [e] } }, NOW);
    expect(o.factors[0].standing).toBe(true);
    expect(o.cells).toEqual([]);
  });
  it('électricité : national, sans case départementale ; doublon planned/upcoming compté une fois', () => {
    const u = { id: 'x', nuclear: true, lostMw: 900, start: '2026-12-24T00:00:00Z', end: '2026-12-25T00:00:00Z' };
    const o = buildOutlook({ ecowatt: { days: [{ date: '2026-12-26', level: 'red', message: '' }] }, power: { planned: [u], upcoming: [u], unplanned: [] } }, NOW);
    expect(o.cells).toEqual([]);
    expect(o.factors.map((f: Factor) => [f.id, f.level])).toEqual([['electricite:ecowatt:2026-12-26', 'rouge'], ['electricite:parc:2026-12-24', null]]);
    expect(o.factors[1].title).toContain('900');
  });
  it('entrées abîmées : ignorées sans lever', () => {
    expect(() => buildOutlook({ vigilance: { periods: [null, { departments: [{ code: 'zz', phenomena: [{}] }] }] }, floods: { sections: [{}] }, rail: { situations: [null, {}] }, road: { events: [{}] }, air: { episodes: [{}] }, pollen: { departments: [{}] }, football: { matches: [{}] }, protests: { items: [{}] } }, NOW)).not.toThrow();
  });
});

describe('relevé et archive', () => {
  it('une source en panne ou bloquée est dite non lue, les autres restent ; résultat gardé dix minutes', async () => {
    __resetOutlookForTests();
    let calls = 0;
    const readers = { budgetMs: 20, vigilance: async () => { calls += 1; return vigilance; }, floods: async () => { throw new Error('x'); }, air: () => new Promise(() => {}), protests: async () => protests };
    const o = await loadOutlook(NOW, readers);
    expect(o.coverage.filter((c: { read: boolean }) => c.read).map((c: { domain: string }) => c.domain)).toEqual(['meteo', 'rassemblements']);
    await loadOutlook(NOW + 5 * 60_000, readers);
    expect(calls).toBe(1);
    await loadOutlook(NOW + 11 * 60_000, readers);
    expect(calls).toBe(2);
  });
  it('figée une fois par jour après 7 h, jamais réécrite', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'outlook-'));
    try {
      const readers = { vigilance: async () => vigilance, protests: async () => protests };
      __resetOutlookForTests();
      await freezeOutlook(Date.parse('2026-12-23T05:30:00Z'), readers, root); // 6 h 30
      expect(await readdir(root)).toEqual([]);
      await freezeOutlook(Date.parse('2026-12-23T06:05:00Z'), readers, root);
      const file = path.join(root, 'outlook', '2026-12-23.json');
      const first = await readFile(file, 'utf8');
      __resetOutlookForTests();
      await freezeOutlook(NOW, readers, root);
      expect(await readFile(file, 'utf8')).toBe(first);
      expect(JSON.parse(first).generatedAt).toBe('2026-12-23T06:05:00.000Z');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
