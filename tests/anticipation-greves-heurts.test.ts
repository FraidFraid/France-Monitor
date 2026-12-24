// tests/anticipation-greves-heurts.test.ts : jour d'une grève, heurts en marge d'un cortège, grèves SNCF par région (24/12/2026).
import { describe, expect, it } from 'vitest';
import { isClash, strikeDay } from '../api/_lib/anticipation/press-tags.js';
// @ts-expect-error module JS sans déclaration
import { toSignals } from '../api/_lib/anticipation/signals.js';
// @ts-expect-error module JS sans déclaration
import mobilisation from '../api/_lib/anticipation/rules/mobilisation-transports.js';
import { buildOutlook } from '../api/_lib/anticipation/outlook.js';

const NOW = Date.parse('2026-11-04T12:00:00Z');
const BORDEAUX = { lat: 44.84, lon: -0.58 };
const article = (id: number, title: string, publishedAt: string, over = {}) => ({ id, eventId: 73871, category: 'social', severity: 'low', title, feedName: 'A', publishedAt, ...BORDEAUX, ...over });
type S = { id: string; kind: string; dept: string[]; window: { from: string; to: string } | null; publishedAt: string };
const read = (news: unknown[], now = NOW): S[] => toSignals({ news }, now).signals;

describe('jour de la grève', () => {
  it.each([
    ['Grève du 5 novembre : des perturbations sont à prévoir sur le réseau TBM et en gare de Bordeaux', '2026-11-04', '2026-11-05'],
    ['SNCF, écoles, manif... Ce qui vous attend à Lille pour la grève du mardi 17 novembre', '2026-11-16', '2026-11-17'],
    ['Grève dans les TCL : nouvelle journée de perturbations attendue ce vendredi à Lyon', '2026-11-18', '2026-11-20'],
    ['Rhône. Info trafic : jour de grève TCL ce vendredi, anticipez vos déplacements', '2026-11-20', '2026-11-20'],
    ['Grève à la RATP demain', '2026-12-31', '2027-01-01'],
    ['Préavis de grève SNCF du 2 janvier', '2026-12-28', '2027-01-02'],
    ['Métropole de Lyon. TCL : pourquoi la grève se poursuit dans les métros', '2026-12-19', '2026-12-19'],
  ])('%s', (title, published, day) => { expect(strikeDay(title, published)).toBe(day); });
});

describe('heurts', () => {
  it.each([
    'Grève du 5 novembre : une foule immense dans la rue, quelques affrontements... revivez cette journée à Bordeaux',
    "Grève du 17 novembre: de premières tensions entre manifestants et forces de Lyon à l'arrivée du cortège place Bellecour",
    "Mobilisation du 19 décembre à Paris: des tirs de gaz lacrymogène ont été utilisés par les forces de l'ordre pour disperser les cortèges",
  ])('constatés : %s', (t) => { expect(isClash(t)).toBe(true); });
  it.each([
    'Manifestation à Lyon : la préfecture craint des débordements',
    'Gilets jaunes : la mobilisation se termine sans heurts à Rennes',
    'Affrontements au Soudan : des milliers de déplacés',
    'Un an après les heurts de la manifestation, le procès s’ouvre',
  ])('ni craints, ni absents, ni ailleurs, ni jugés : %s', (t) => { expect(isClash(t)).toBe(false); });
});

describe('règle « cortège »', () => {
  const strike = article(1, 'Grève du 5 novembre : des perturbations sont à prévoir sur le réseau TBM et en gare de Bordeaux', '2026-11-04T09:00:00.000Z');
  const rally = (from: string, to: string) => ({ id: `r:${from}`, kind: 'rassemblement_annonce', domain: 'social', source: 'x', origin: `x:${from}`, official: false, dept: ['33'], communes: [], level: null, value: null,
    window: { from, to }, publishedAt: '2026-11-03T09:00:00.000Z', observedAt: '2026-11-04T09:00:00.000Z', checkedAt: '2026-11-04T09:00:00.000Z', ref: 'x', meta: {} });
  const ctx = { now: NOW, unknown: [], precedent: () => null };

  it('la grève de demain ne fonde rien aujourd’hui', () => {
    const signals = read([strike]);
    expect(signals.find((s) => s.kind === 'mouvement_social_transport')?.window).toEqual({ from: '2026-11-04T23:00:00.000Z', to: '2026-11-05T23:00:00.000Z' });
    expect(mobilisation.evaluate([...signals, rally('2026-11-04T14:00:00.000Z', '2026-11-04T16:00:00.000Z')], ctx)).toEqual([]);
    expect(mobilisation.evaluate([...signals, rally('2026-11-05T14:00:00.000Z', '2026-11-05T16:00:00.000Z')], ctx)).toHaveLength(1);
  });
  it('des heurts publiés dans le même événement que l’annonce confirment l’hypothèse', () => {
    const before = read([strike]);
    const [c] = mobilisation.evaluate([...before, rally('2026-11-05T14:00:00.000Z', '2026-11-05T16:00:00.000Z')], ctx);
    const later = Date.parse('2026-11-05T18:00:00Z');
    const clash = article(2, 'Grève du 5 novembre : une foule immense dans la rue, quelques affrontements à Bordeaux', '2026-11-05T16:30:00.000Z');
    const scenario = { ...c, openedAt: new Date(NOW).toISOString() };
    expect(mobilisation.arrived(scenario, read([strike, clash], later), { now: later, unknown: [] })).toBe('arrive');
    expect(mobilisation.arrived(scenario, read([strike], later), { now: later, unknown: [] })).toBeNull();
  });
  it('le lieu est celui de l’article sur la grève, pas celui d’un autre article de l’événement', () => {
    const other = article(3, 'Quelles sont les mobilisations prévues cette semaine ?', '2026-11-04T08:00:00.000Z', { lat: 48.39, lon: -4.49 });
    const nowhere = { ...strike, lat: null, lon: null };
    expect(read([other, nowhere]).find((s) => s.kind === 'mouvement_social_transport')?.dept).toEqual([]);
  });
  it('« une star en grève » n’est pas le réseau de Rennes', () => {
    expect(read([article(4, 'Une star de la télévision en grève de la faim', '2026-11-04T08:00:00.000Z')]).some((s) => s.kind === 'mouvement_social_transport')).toBe(false);
  });
});

describe('grèves SNCF dans ce qui est annoncé', () => {
  it('réunies par région et par jour ; un train isolé n’est pas une grève', () => {
    const notice = (id: string, scope: string, trains: number, end: string) => ({ id, scope, trains, title: 'Mouvement social du personnel', causeKind: 'autre', start: '2026-11-04T01:00:00+01:00', end });
    const rail = { at: '2026-11-04T11:00:00.000Z', situations: [notice('a', 'Hauts-de-France', 40, '2026-11-05T18:00:00+01:00'), notice('b', 'Hauts-de-France', 4, '2026-11-04T18:00:00+01:00'), notice('c', 'Bretagne', 1, '2026-11-04T18:00:00+01:00')] };
    const found = buildOutlook({ rail } as unknown as Parameters<typeof buildOutlook>[0], NOW).factors.filter((f) => f.id.startsWith('trains:greve'));
    expect(found.map((f) => [f.days[0], f.title])).toEqual([['2026-11-04', 'Grève à la SNCF : 44 trains touchés'], ['2026-11-05', 'Grève à la SNCF : 40 trains touchés']]);
    expect(found[0]?.dept).toContain('59');
  });
});
