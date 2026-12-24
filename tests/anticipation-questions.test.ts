// tests/anticipation-questions.test.ts : questions du lendemain (24/12/2026) : rien du futur, jours aveugles, choix du modèle, annonce figée.
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blindDays, digest, historyOf, type Digest } from '../api/_lib/anticipation/daily-digest.js';
import { proven, runLearning, scoreOf } from '../api/_lib/anticipation/daily-learn.js';
import { DEPTS, addDays, features, fit, outcomes, parisAt, predict, PRIOR } from '../api/_lib/anticipation/daily-model.js';
import { __resetDailyForTests, cardFor, readDaily, tickDaily } from '../api/_lib/anticipation/daily-room.js';
import { topicsOf } from '../api/_lib/anticipation/daily-topics.js';

const LYON = { lat: 45.76, lon: 4.83 };
const art = (id: number, title: string, iso: string, over = {}) => ({ id, title, at: Date.parse(iso), ...LYON, eventId: id, ...over });
const RHONE = DEPTS.indexOf('69');

describe('sujets lus dans un titre', () => {
  it.each([
    ['Incendie dans un EHPAD de l’Eure : les résidents évacués', 'incendie'],
    ['Violente collision entre une voiture et un scooter sur la N118 : une victime entre la vie et la mort', 'route_grave'],
    ['Cyberattaque à Chambourcy : la mairie obligée de travailler à l’ancienne', 'cyber'],
    ['Une grosse panne perturbe la ligne 1 du métro de Lille Ilévia ce lundi', 'transport'],
    ['Tempête Austen : 24 000 foyers encore privés d\'électricité dans le Finistère', 'electricite'],
  ])('%s', (title, topic) => { expect(topicsOf(title)).toContain(topic); });
  it.each([
    'Incendie de la maison : le suspect jugé au tribunal', 'Fusillade à Cracovie : Donald Tusk dénonce un acte de terrorisme',
    'Il avait entamé une grève de la faim pour son droit au mariage', 'Automobile. Effondrement du cours de l\'action de Stellantis',
    'Comment éviter un incendie de maison ?',
  ])('écarté : %s', (title) => { expect(topicsOf(title)).toEqual([]); });
});

describe('journée de presse', () => {
  it('un événement compte une fois, à son premier article ; un article sans lieu ne compte pas', () => {
    const d = digest([art(1, 'Violent incendie dans un immeuble', '2026-12-10T10:00:00Z', { eventId: 7 }), art(2, 'Violent incendie dans un immeuble de Lyon', '2026-12-10T08:00:00Z', { eventId: 7 }), art(3, 'Violent incendie dans un immeuble', '2026-12-10T09:00:00Z', { lat: null, lon: null })]);
    expect(d.n).toBe(3);
    expect(d.facts).toEqual([['incendie', '69', Date.parse('2026-12-10T08:00:00Z'), '7']]);
  });
  it('repris le lendemain, le même événement n’est pas un fait nouveau', () => {
    const days = new Map([['2026-12-10', digest([art(1, 'Violent incendie dans un immeuble', '2026-12-10T10:00:00Z', { eventId: 7 })])], ['2026-12-11', digest([art(2, 'Violent incendie dans un immeuble', '2026-12-11T10:00:00Z', { eventId: 7 })])]]);
    const h = historyOf(days, new Map());
    expect([outcomes(h, 'incendie', '2026-12-10')[RHONE], outcomes(h, 'incendie', '2026-12-11')[RHONE]]).toEqual([1, 0]);
  });
  it('une panne du relevé est un jour aveugle, un dimanche non', () => {
    const v: Array<[string, number]> = [3000, 3100, 2000, 2100, 3000, 3200, 2000, 40, 60, 3000].map((n, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, n]);
    expect([...blindDays(v)]).toEqual(['2026-12-08', '2026-12-09']);
  });
});

/** Soixante jours : le Rhône brûle un jour sur deux, le reste de la France jamais. */
function sample(n = 60): { days: Map<string, Digest>; names: string[] } {
  const names = Array.from({ length: n }, (_, i) => addDays('2026-10-01', i));
  return { names, days: new Map(names.map((d, i) => [d, { n: 3000, calls: [], facts: i % 2 === 0 ? [['incendie', '69', Date.parse(`${d}T10:00:00Z`), `e${i}`]] : [] } satisfies Digest])) };
}

describe('modèle', () => {
  it('heure de Paris, été comme hiver', () => {
    expect(new Date(parisAt('2026-10-10', 18)).toISOString()).toBe('2026-10-10T16:00:00.000Z');
    expect(new Date(parisAt('2026-12-10', 0)).toISOString()).toBe('2026-12-09T23:00:00.000Z');
  });
  it('aucun fait postérieur à la veille 18 h ne change les indices', () => {
    const { days } = sample(30);
    const target = '2026-10-25';
    const before = features(historyOf(days, new Map()), 'incendie', target, '2026-10-01');
    days.get('2026-10-24')?.facts.push(['incendie', '75', parisAt('2026-10-24', 19), 'tard']);
    days.get(target)?.facts.push(['incendie', '75', parisAt(target, 9), 'futur']);
    expect(features(historyOf(days, new Map()), 'incendie', target, '2026-10-01')).toEqual(before);
  });
  it('un jour aveugle ne fait pas baisser l’habitude', () => {
    const { days } = sample(30);
    const base = features(historyOf(days, new Map()), 'incendie', '2026-10-25', '2026-10-01')[RHONE].recent;
    // Jours sans incendie : calmes s'ils sont relevés, inconnus sinon.
    for (const d of ['2026-10-18', '2026-10-20', '2026-10-22']) days.set(d, { n: 10, facts: [], calls: [] });
    expect(features(historyOf(days, new Map()), 'incendie', '2026-10-25', '2026-10-01')[RHONE].recent).toBeGreaterThan(base);
  });
  it('sans donnée, le modèle reste sur l’habitude ; avec un signal net, il l’apprend', () => {
    expect(fit([], [])).toEqual([...PRIOR]);
    const X = Array.from({ length: 400 }, (_, i) => PRIOR.map((_, k) => (k === 0 ? 1 : k === 1 ? -2 : k === 9 ? i % 2 : 0)));
    const w = fit(X, X.map((x) => x[9]), 3);
    expect(predict(w, X[1])).toBeGreaterThan(0.8);
    expect(predict(w, X[0])).toBeLessThan(0.1);
  });
  it('publié seulement après avoir battu l’habitude, sur assez de jours et de faits', () => {
    const day = (model: number, habit: number) => ({ model: [model, 0], habit: [habit, 0], y: [1, 0] });
    expect(proven(Array(20).fill(day(0.6, 0.3)))).toBe(true);
    expect(proven(Array(20).fill(day(0.3, 0.6)))).toBe(false);
    expect(proven(Array(13).fill(day(0.6, 0.3)))).toBe(false);
    expect(proven(Array(20).fill({ ...day(0.1, 0.3), y: [0, 0] }))).toBe(false);
  });
  it('tranches du contrôle : annoncé et arrivé', () => {
    const s = scoreOf([{ day: 'a', published: [0.1, 0.12, 0.01, 1], habit: [0.1, 0.1, 0.1, 0.1], y: [1, 0, 0, 1] }]);
    expect(s).toMatchObject({ cases: 4, events: 2, days: 1 });
    expect(s.bins.map((b) => [b.from, b.cases, b.seen])).toEqual([[0, 1, 0], [0.1, 2, 0.5], [0.35, 1, 1]]);
  });
});

describe('en service', () => {
  let root = '';
  beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), 'questions-')); __resetDailyForTests(); });
  afterEach(async () => { vi.restoreAllMocks(); await rm(root, { recursive: true, force: true }); });
  const EVENING = Date.parse('2026-12-24T17:05:00Z');
  const fast = async (h: never, days: string[], target: string) => {
    const topics = Object.fromEntries(['incendie', 'lycee'].map((id) => [id, { used: 'modele' as const, probs: DEPTS.map((d) => (d === '69' ? 0.3 : 0.01)), habit: DEPTS.map(() => 0.02), weights: [], replay: scoreOf([]) }]));
    expect([days.at(-1), target, (h as { facts: unknown[] }).facts.length > 100]).toEqual(['2026-12-23', '2026-12-25', true]);
    return { topics, replay: scoreOf([]) };
  };
  const vigilance = async () => ({ periods: [{ echeance: 'J1', end: '2026-12-25T23:00:00Z', departments: [{ code: '29', phenomena: [{ id: '1', color: 3 }] }] }] });

  it('rien avant 18 h ; ensuite une annonce figée, jamais réécrite', async () => {
    const read = vi.fn(async () => [art(1, 'Violent incendie dans un immeuble', '2026-12-24T10:00:00Z')]);
    await tickDaily({ now: EVENING - 3_600_000, root, read, vigilance, learn: fast as never });
    expect(await readDaily({ now: EVENING, root })).toBeNull();
    await tickDaily({ now: EVENING, root, read, vigilance, learn: fast as never });
    const file = path.join(root, 'forecasts', '2026-12-25.json'), first = await readFile(file, 'utf8');
    __resetDailyForTests();
    await tickDaily({ now: EVENING + 3_600_000, root, read, vigilance, learn: fast as never });
    expect(await readFile(file, 'utf8')).toBe(first);
    expect(JSON.parse(await readFile(path.join(root, 'cards', '2026-12-25.json'), 'utf8'))).toEqual({ 1: { 29: 3 } });
    const q = await readDaily({ now: EVENING, root });
    expect(q).toMatchObject({ day: '2026-12-25', current: true, live: null });
    expect(q.topics.map((t: { id: string }) => t.id)).toEqual(['lycee', 'incendie']);
    expect((await readdir(path.join(root, 'forecasts'))).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('jugée le lendemain, sur une journée réellement relevée', async () => {
    const many = (day: string, fire: boolean) => Array.from({ length: 2500 }, (_, i) => art(Number(day.slice(8)) * 10_000 + i, fire && i === 0 ? 'Violent incendie dans un immeuble' : 'Rien', `${day}T10:00:00Z`));
    await tickDaily({ now: EVENING, root, read: async () => many('2026-12-24', false), vigilance, learn: fast as never });
    __resetDailyForTests();
    const later = Date.parse('2026-12-26T17:05:00Z');
    await tickDaily({ now: later, root, vigilance: async () => null, read: async (from: number) => many(new Date(from + 3_600_000).toISOString().slice(0, 10), true), learn: async () => ({ topics: {}, replay: scoreOf([]) }) });
    const q = await readDaily({ now: later, root });
    expect(q.live).toMatchObject({ days: 1, cases: 2 * DEPTS.length, events: 1 });
  });

  it('base injoignable : rien d’écrit, nouvel essai plus tard, sans lever', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const read = vi.fn(async () => { throw new Error('panne'); });
    await tickDaily({ now: EVENING, root, read, vigilance });
    await tickDaily({ now: EVENING + 60_000, root, read, vigilance });
    expect([read.mock.calls.length, log.mock.calls.length]).toEqual([1, 1]);
    expect(await readDaily({ now: EVENING, root })).toBeNull();
  });

  it('carte de vigilance d’un autre jour : ignorée', async () => {
    expect(cardFor(await vigilance(), '2026-12-26')).toBeNull();
  });
});

describe('apprentissage complet', () => {
  it('annonce chaque sujet pour chaque département, entre 0 et 1', () => {
    const { days, names } = sample(45);
    const r = runLearning(historyOf(days, new Map()), names, addDays(names[44], 2));
    expect(Object.keys(r.topics).length).toBeGreaterThan(15);
    expect(r.topics.incendie.probs).toHaveLength(DEPTS.length);
    expect(r.topics.incendie.probs[RHONE]).toBeGreaterThan(0.2);
    expect(Math.max(...r.topics.lycee.probs)).toBeLessThan(0.05);
  }, 30_000);
});
