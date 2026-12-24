// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { DailyQuestions, DailyScore } from '../../types/index.ts';
import { chancesHtml, dailyScoreHtml, gainOf, percent, trustText } from './chances-view.ts';

const score = (over: Partial<DailyScore> = {}): DailyScore => ({ cases: 1000, events: 60, days: 50, error: 0.019, habit: 0.02,
  bins: [{ from: 0, to: 0.02, cases: 700, said: 0.007, seen: 0.006 }, { from: 0.05, to: 0.1, cases: 200, said: 0.07, seen: 0.08 }, { from: 0.1, to: 0.2, cases: 100, said: 0.14, seen: 0.12 }], ...over });
const Q: DailyQuestions = {
  day: '2026-12-25', madeAt: '2026-12-24T17:00:00Z', current: true, blind: false, vigilanceRead: true, depts: ['69', '75'], live: null, replay: score(),
  topics: [{ id: 'a', label: 'Incendie <b>', ask: '', learned: true, probs: [0.2, 0.004], habit: [0.1, 0.004] }, { id: 'b', label: 'Grève', ask: '', learned: false, probs: [0.05, 0.3], habit: [0.05, 0.3] }],
};
const el = (html: string): HTMLElement => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('chances du lendemain', () => {
  it('jamais « 0 % »', () => { expect([percent(0.004), percent(0.126)]).toEqual(['moins de 1\u00a0%', '13\u00a0%']); });
  it('département : du plus au moins probable, comparé à l’habitude seulement quand l’outil a appris, texte échappé', () => {
    const d = el(chancesHtml(Q, '69'));
    expect([...d.querySelectorAll('.anr-ch')].map((x) => x.textContent)).toEqual(['Incendie <b> plus que d\u2019habitude20\u00a0%', 'Grève5\u00a0%']);
    expect(d.querySelector('h3')?.textContent).toBe('Chances vendredi 25/12 · Rhône');
  });
  it('France entière : le département le plus exposé par sujet', () => {
    expect(el(chancesHtml(Q, '')).querySelector('.anr-ch')?.textContent).toBe('Grève le plus haut : Paris30\u00a0%');
  });
  it('rien d’affiché sans annonce ou pour un jour passé ; outre-mer dit sans chiffre ; relevé en panne signalé', () => {
    expect(chancesHtml(null, '69')).toBe('');
    expect(chancesHtml({ ...Q, current: false }, '69')).toBe('');
    expect(chancesHtml(Q, '974')).toContain('métropole');
    expect(chancesHtml({ ...Q, blind: true }, '69')).toContain('Prudence');
  });
  it('contrôle : le rejeu est nommé tant que quatorze jours réels ne sont pas jugés', () => {
    expect(trustText(Q)).toContain('rejoués');
    expect(trustText({ ...Q, live: score({ days: 13 }) })).toContain('rejoués');
    expect(trustText({ ...Q, live: score({ days: 14 }) })).toContain('déjà jugées');
    expect(trustText(Q)).toContain('9,3\u00a0% en moyenne');
  });
});

describe('bilan', () => {
  it('dit si l’outil fait mieux, pareil ou moins bien que l’habitude', () => {
    expect(gainOf(score())).toBeCloseTo(5);
    expect(dailyScoreHtml(Q)).toContain('5,0\u00a0% de moins que');
    expect(dailyScoreHtml({ ...Q, replay: score({ error: 0.02 }) })).toContain('jeu égal');
    expect(dailyScoreHtml({ ...Q, live: score({ days: 1, error: 0.03 }) })).toContain('de plus que');
    expect(dailyScoreHtml(null)).toBe('');
  });
});
