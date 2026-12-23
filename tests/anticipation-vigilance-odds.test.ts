import { describe, expect, it } from 'vitest';
import { MIN_DAYS, usualFor, vigilanceOdds } from '../api/_lib/anticipation/vigilance-odds.js';
import { ODDS, ODDS_META } from '../api/_lib/anticipation/vigilance-odds-data.js';
// @ts-expect-error module JS sans déclaration
import { buildOutlook } from '../api/_lib/anticipation/outlook.js';

describe('fréquences de vigilance', () => {
  it('parts cohérentes : dépasser un niveau est plus rare que l’atteindre ; rien au-dessus du rouge', () => {
    for (const slot of ['matin', 'soir'] as const) for (const key of Object.keys(ODDS[slot])) {
      const [ph, level] = key.split(':'), o = vigilanceOdds(ph, Number(level), slot);
      if (!o) continue;
      expect(o.days).toBeGreaterThanOrEqual(MIN_DAYS);
      expect(o.same).toBeLessThanOrEqual(100);
      if (Number(level) === 4) expect(o.above).toBeNull(); else expect(o.above ?? 0).toBeLessThanOrEqual(o.same);
    }
  });
  it('trop peu de jours, vert ou phénomène inconnu : rien', () => {
    expect(vigilanceOdds('1', 4, 'soir')).toBeNull(); // vent rouge annoncé la veille : 3 jours en quatre ans
    expect(vigilanceOdds('1', 1, 'soir')).toBeNull();
    expect(vigilanceOdds('99', 3, 'soir')).toBeNull();
  });
  it('contrôle sur 2026 : écart de 2 points au plus pour les tranches bien fournies', () => {
    for (const c of Object.values(ODDS_META.check).filter((x) => x.days >= 100)) expect(Math.abs(c.said - c.got)).toBeLessThanOrEqual(2);
  });
  it('seulement sur la vigilance de demain ; repère des mois touchés', () => {
    const slot = (from: string, to: string) => ({ from, to, color: 3 });
    const vigilance = { periods: [{ departments: [{ code: '69', phenomena: [{ id: '1', color: 3, slots: [slot('2026-12-30T18:00:00Z', '2026-12-30T23:00:00Z'), slot('2026-12-30T23:00:00Z', '2026-12-31T23:00:00Z')] }] }] }] };
    const o = buildOutlook({ vigilance }, Date.parse('2026-12-30T18:00:00Z'));
    expect(o.factors.map((f: { odds?: unknown }) => f.odds !== undefined)).toEqual([false, true]);
    expect(Object.keys(o.usual).sort()).toEqual(['01', '12']);
    expect(usualFor(['2026-12-31'])['12'].depts['33'][0]).toBeGreaterThan(0);
  });
});
