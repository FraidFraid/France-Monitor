import { describe, expect, it } from 'vitest';
import { levelAssessable } from './situation-history.ts';
import { renderFiche } from '../components/fiche/parts.ts';

const cov = (read: number) => ({ read, total: 14, missing: [] });
describe('levelAssessable : pas de vert sans la moitié des sources', () => {
  it('vert retenu sous la moitié, montré à partir de la moitié ou sans couverture connue', () => {
    expect([levelAssessable(cov(2), 95), levelAssessable(cov(6), 95), levelAssessable(cov(7), 95), levelAssessable(null, 95)]).toEqual([false, false, true, true]);
  });
  it('un niveau dégradé reste montré', () => { expect(levelAssessable(cov(2), 60)).toBe(true); });
  it('la fiche le dit', () => {
    expect(renderFiche({ key: 'france', kind: 'État', name: 'France', level: 'vert', driver: '', freshness: '', actions: [], sections: [], score: 'partial' }, 'fr')).toContain('non évalué');
  });
});
