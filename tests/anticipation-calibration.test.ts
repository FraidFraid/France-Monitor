// tests/anticipation-calibration.test.ts : mot d'une hypothèse recalé sur ce qui est arrivé (23/12/2026).
import { describe, expect, it } from 'vitest';
import { hasClass, schoolZone } from '../api/_lib/anticipation/school-calendar.js';
import { calibrate } from '../api/_lib/anticipation/calibration.js';
// @ts-expect-error module JS sans déclaration
import { evaluate } from '../api/_lib/anticipation/engine.js';

type Past = Parameters<typeof calibrate>[2] extends Iterable<infer S> ? S : never;
const P = (ruleId: string) => ({ ruleId, national: false, sign: false });
const AT = Date.parse('2026-12-20T09:00:00Z');
const past = (ruleId: string, n: number, arrived: number, word = 'possibilite_reelle', closedAt = '2026-12-10T12:00:00Z'): Past[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${ruleId}:${word}:${closedAt}:${i}`, ruleId, ruleVersion: 1, word, peakWord: word, status: i < arrived ? 'arrive' : 'pas_arrive', closedAt,
    openedAt: '2026-12-09T00:00:00Z', zone: { dept: ['01'], communes: [] }, window: { from: '2026-12-09T00:00:00Z', to: '2026-12-10T00:00:00Z' }, chain: [] }) as unknown as Past);

describe('recalage sur le bilan', () => {
  it('abaisse un mot qui n’arrive pas assez, et le dit', () => {
    expect(calibrate('possibilite_reelle', P('a'), past('a', 30, 3), AT)).toEqual({ word: 'tres_peu_probable', why: 'abaissé d\'après le bilan : 3 arrivées sur 30 hypothèses comparables' });
  });
  it('relève d’un cran au plus, après 10 cas, et garde un mot qui tient parole', () => {
    expect(calibrate('peu_probable', P('a'), past('a', 30, 28, 'peu_probable'), AT)).toMatchObject({ word: 'possibilite_reelle', why: expect.stringContaining('relevé') });
    expect(calibrate('peu_probable', P('a'), [...past('a', 9, 9, 'peu_probable'), ...past('b', 30, 3)], AT).word).toBe('peu_probable');
    expect(calibrate('possibilite_reelle', P('a'), past('a', 30, 14), AT).word).toBe('possibilite_reelle');
  });
  it('ne mélange ni le pays et les départements, ni les cas avec et sans signe constaté', () => {
    const national = past('a', 11, 10).map((s) => ({ ...s, id: `n${s.id}`, zone: { dept: [], communes: [] } }));
    const signed = past('a', 20, 10).map((s) => ({ ...s, id: `s${s.id}`, bascules: [{ id: 'x', label: 'x', state: 'atteint' as const, at: null }] }));
    const all = [...national, ...signed, ...past('a', 40, 1)];
    expect(calibrate('possibilite_reelle', { ...P('a'), national: true }, all, AT)).toEqual({ word: 'probable', why: 'relevé d\'après le bilan : 10 arrivées sur 11 hypothèses comparables' });
    expect(calibrate('possibilite_reelle', P('a'), all, AT).word).toBe('tres_peu_probable');
    expect(calibrate('possibilite_reelle', { ...P('a'), sign: true }, all, AT).word).toBe('possibilite_reelle');
  });
  it('trop peu de cas pour la règle ou pour l’ensemble : mot gardé', () => {
    expect(calibrate('probable', P('b'), [...past('a', 40, 2), ...past('b', 4, 0)], AT).word).toBe('probable');
    expect(calibrate('probable', P('a'), past('a', 19, 0), AT).word).toBe('probable');
  });
  it('ne lit pas ce qui a été jugé après l’ouverture', () => {
    expect(calibrate('possibilite_reelle', P('a'), past('a', 30, 0, 'possibilite_reelle', '2026-12-21T00:00:00Z'), AT).word).toBe('possibilite_reelle');
  });
  it('vigilance rouge : les petites crues sans dégât ne l’abaissent pas, des cas du même mot oui', () => {
    const small = past('crue', 30, 0, 'peu_probable');
    expect(calibrate('probable', { ...P('crue'), official: true }, small, AT).word).toBe('probable');
    expect(calibrate('probable', { ...P('crue'), official: true }, [...small, ...past('crue', 6, 0, 'probable')], AT).word).not.toBe('probable');
  });
  it('compte au mot proposé par la règle, pas au mot déjà abaissé', () => {
    const lowered = past('a', 30, 3, 'tres_peu_probable').map((s) => ({ ...s, ruleWord: 'possibilite_reelle' }));
    expect(calibrate('possibilite_reelle', P('a'), lowered, AT)).toEqual(calibrate('possibilite_reelle', P('a'), past('a', 30, 3), AT));
  });
  it('dans le moteur : mot publié abaissé, mot de la règle gardé, pas de révision quand d’autres se ferment', () => {
    const cand = () => ({ ruleId: 'a', ruleVersion: 1, zone: { dept: ['69'], communes: [] }, window: { from: '2026-12-20T13:00:00.000Z', to: '2026-12-20T21:00:00.000Z' }, title: 't',
      chain: [{ text: 'x', signalIds: ['s'] }], word: 'possibilite_reelle', why: '', unknowns: [], bascules: [], disconfirmers: [], verify: [],
      evidence: { origins: 2, hasOfficial: false, hasPublishedDeadline: true, officialLevel: null, basculeHit: false, precedentDay: null } });
    const rule = { id: 'a', version: 1, title: 'a', domains: [], evaluate: () => [cand()], arrived: () => null, arrivalTest: 'x' };
    const state = new Map(past('a', 30, 3).map((s) => [s.id, s]));
    const first = evaluate([], { state: () => state }, AT, [rule]).opened[0];
    expect(first).toMatchObject({ word: 'tres_peu_probable', peakWord: 'tres_peu_probable', ruleWord: 'possibilite_reelle' });
    expect(first.why).toContain('abaissé d\'après le bilan');
    state.set(first.id, first);
    for (const s of past('a', 30, 30, 'possibilite_reelle', '2026-12-20T09:30:00Z')) state.set(s.id, s);
    const next = evaluate([], { state: () => state }, AT + 3_600_000, [rule]);
    expect(next.opened).toHaveLength(0);
    expect(next.revised).toHaveLength(0);
  });
});

describe('calendrier scolaire 2026-2027', () => {
  it('zones, vacances, reprise et jours fériés', () => {
    expect(['69', '33', '2A'].map(schoolZone)).toEqual(['A', 'A', 'A']);
    expect(['13', '59', '14', '67'].map(schoolZone)).toEqual(['B', 'B', 'B', 'B']);
    expect(['75', '31', '34', '93'].map(schoolZone)).toEqual(['C', 'C', 'C', 'C']);
    expect(hasClass('75', '2026-12-18')).toBe(true);
    expect(hasClass('75', '2026-12-21')).toBe(false);
    expect(hasClass('75', '2027-01-04')).toBe(true);
    expect([hasClass('75', '2027-02-08'), hasClass('69', '2027-02-08'), hasClass(null, '2027-02-08')]).toEqual([false, true, true]);
    expect(hasClass(null, '2026-11-11')).toBe(false);
  });
  it('outre-mer ou année non relevée : inconnu, jamais « ouvert »', () => {
    expect([hasClass('974', '2026-11-10'), hasClass('75', '2027-10-01'), hasClass(null, '2027-10-01')]).toEqual([null, null, null]);
  });
});
