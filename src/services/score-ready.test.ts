// score-ready.test.ts : la note n'est montrée qu'une fois ses sources lues, ou après 20 s en nommant ce qui manque (24/12/2026).
import { describe, expect, it } from 'vitest';
import { coverageText } from '../components/fiche/france.ts';
import { MIN_PRESS_ITEMS, SCORE_WAIT_MS, newsForScore, pressRead, scoreCoverageOf, scoreReady } from './situation-history.ts';

describe('note affichée', () => {
  it('attend les sources, 20 s au plus', () => {
    const partial = scoreCoverageOf({ presse: true, petrole: false });
    expect(scoreReady(partial, 3000)).toBe(false);
    expect(scoreReady(partial, SCORE_WAIT_MS)).toBe(true);
    expect(scoreReady(scoreCoverageOf({ presse: true }), 0)).toBe(true);
  });
  it('presse lue : assez d’articles, et du jour', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const items = (n: number, h: number) => Array.from({ length: n }, () => ({ pubDate: new Date(now - h * 3_600_000) }));
    expect(pressRead(items(MIN_PRESS_ITEMS, 5), now)).toBe(true);
    expect(pressRead(items(28, 5), now)).toBe(false);
    expect(pressRead(items(1000, 30), now)).toBe(false);
  });
  it('articles lus en direct par le navigateur : affichés, jamais comptés (84 chez un visiteur, 88 chez les autres)', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const direct = Array.from({ length: 500 }, () => ({ pubDate: new Date(now - 3_600_000), direct: true as const }));
    expect(newsForScore(direct)).toEqual([]);
    expect(pressRead(direct, now)).toBe(false);
  });
  it('dit quand la veille des câbles est muette', () => {
    expect(coverageText({ read: 14, total: 15, missing: ['cables'] }, true, 'fr')).toContain('navires près des câbles sous-marins');
  });
});
