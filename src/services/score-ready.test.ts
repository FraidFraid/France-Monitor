// score-ready.test.ts : la note n'est montrée qu'une fois ses sources lues, ou après 20 s en nommant ce qui manque (24/12/2026).
import { describe, expect, it } from 'vitest';
import { coverageText } from '../components/fiche/france.ts';
import { SCORE_WAIT_MS, scoreCoverageOf, scoreReady } from './situation-history.ts';

describe('note affichée', () => {
  it('attend les sources, 20 s au plus', () => {
    const partial = scoreCoverageOf({ presse: true, petrole: false });
    expect(scoreReady(partial, 3000)).toBe(false);
    expect(scoreReady(partial, SCORE_WAIT_MS)).toBe(true);
    expect(scoreReady(scoreCoverageOf({ presse: true }), 0)).toBe(true);
  });
  it('dit quand la veille des câbles est muette', () => {
    expect(coverageText({ read: 14, total: 15, missing: ['cables'] }, true, 'fr')).toContain('navires près des câbles sous-marins');
  });
});
