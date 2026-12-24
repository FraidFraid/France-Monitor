// score-context.test.ts : note nationale mesurée proprement (24/12/2026) : source muette, plafond cyber, habitude.
import { describe, expect, it } from 'vitest';
import { habitText, MIN_RECORDS, scoreHabit, type ScoreRecord } from './score-context.ts';
import { scoreFromPillars, situationsForScore } from './france-country-intel.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const rec = (i: number, continuity: number, extra: Partial<ScoreRecord> = {}): ScoreRecord => ({
  capturedAt: new Date(NOW - i * 6 * 3_600_000).toISOString(), axes: { continuity, security: 25, signal: 25, defense: 0 }, situations: [], coverage: { read: 14, total: 14 }, ...extra,
});
const list = Array.from({ length: 100 }, (_, i) => rec(i + 1, 20 + (i % 30)));

describe('habitude', () => {
  it('se tait sans assez de relevés complets', () => {
    expect(scoreHabit(list.slice(0, MIN_RECORDS - 1), 85, NOW)).toBeNull();
    expect(scoreHabit(list.map((r) => ({ ...r, coverage: { read: 10, total: 14 } })), 85, NOW)).toBeNull();
  });
  it('situe la note et la variation sur 24 h', () => {
    const h = scoreHabit(list, 95, NOW)!;
    expect(h.calmerThan).toBe(100);
    expect(h.low).toBeLessThan(h.high);
    expect(h.delta24h).toBe(95 - scoreFromPillars({ ...list[3]!.axes, shock: 0 }).score);
    expect(habitText(h, 95, 'fr')).toContain('Plus calme que d’habitude');
    expect(habitText(h, h.low, 'fr')).toContain('Dans l’habitude');
    expect(habitText(h, 10, 'fr')).toContain('Plus agité que d’habitude');
  });
  it('compare la même mesure : un ancien plafond cyber à 78 ne compte pas', () => {
    const cyber = list.map((r) => ({ ...r, situations: [{ type: 'CYBER_PRESSURE' as const, severity: 'high' as const }] }));
    expect(scoreHabit(cyber, 85, NOW)).toEqual(scoreHabit(list, 85, NOW));
  });
});

it('une alerte cyber ne plafonne plus la note, une mobilisation élevée la plafonne toujours', () => {
  const calm = { continuity: 12, security: 15, signal: 10, defense: 0, shock: 0 };
  const score = (type: 'CYBER_PRESSURE' | 'SOCIAL_MOBILISATION'): number => scoreFromPillars(calm, situationsForScore([{ type, severity: 'high' as const }])).score;
  expect(score('CYBER_PRESSURE')).toBeGreaterThan(85);
  expect(score('SOCIAL_MOBILISATION')).toBe(78);
});
