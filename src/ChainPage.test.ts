// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChainLink, ChainNetwork } from './types/index.ts';

const fetchNet = vi.fn<() => Promise<ChainNetwork | null>>();
vi.mock('./services/anticipation.ts', () => ({ fetchChainNetwork: () => fetchNet() }));
import { activeRows, chainHtml, readQuestion, renderChainPage } from './ChainPage.ts';

const link = (cause: string, effect: string, proven: boolean, where: ChainLink['where'] = 'ici'): ChainLink => ({ cause, effect, why: 'raison <i>', where, cases: 40, days: 20, hits: 12, usual: 0.1, lift: 2, proven });
const places = { pop: 933455, urgences: [['CH Quimper', 5] as [string, number]], urgencesTotal: 12, ehpad: 131, ehpadPlaces: 12339, seveso: 6, gares: [['Brest', 9] as [string, number]], garesTotal: 19, rail: ['22'] };
const NET: ChainNetwork = {
  madeAt: '2026-12-24T12:00:00Z', days: 65, depts: ['29', '22', '42', '44', '75', '69'], pressRead: true,
  topics: [{ id: 'inondation', label: 'Inondation avec dégâts' }, { id: 'transport', label: 'Trains perturbés' }, { id: 'cyber', label: 'Cyberattaque' }],
  links: [link('pluie_orange', 'inondation', true), link('inondation', 'transport', false), link('inondation', 'inondation', true, 'region'), link('cyber', 'transport', false), link('vent_orange', 'transport', true)],
  habits: { inondation: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], transport: [0.05, 0.05, 0.05, 0.05, 0.05, 0.05] }, places: { 29: places },
  active: [{ cause: 'cyber', dept: '29', at: '2026-12-24T10:00:00Z', title: 'x' }, { cause: 'pluie_orange', dept: '29', at: '2026-12-24T10:00:00Z', title: 'Vigilance <b>orange' }],
};

describe('question en français', () => {
  it.each([
    ['une tempête touchait le Finistère ?', 'vent_orange', '29'], ['Et si une grève bloquait la Loire-Atlantique', 'greve', '44'], ['grève dans la Loire', 'greve', '42'],
    ['cyberattaque à Lyon', 'cyber', '69'], ['une panne de courant à Paris', 'electricite', '75'], ['inondation dans le 22', 'inondation', '22'], ['bonjour', null, null],
  ])('%s', (q, cause, dept) => { expect(readQuestion(q, NET.depts)).toEqual({ cause, dept }); });
});

describe('page', () => {
  let host: HTMLElement;
  beforeEach(() => { host = document.createElement('div'); document.body.append(host); window.history.replaceState({}, '', '/anticipation/chaine'); });
  afterEach(() => { host.remove(); });
  const flush = async (): Promise<void> => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

  it('suites prouvées chiffrées, les autres sans pourcentage annoncé, lieux nommés, texte échappé', () => {
    const el = document.createElement('div');
    el.innerHTML = chainHtml(NET, 'pluie_orange', '29');
    expect([...el.querySelectorAll('.ch-val b')].map((x) => x.textContent)).toEqual(['36\u00a0%']);
    expect(el.querySelector('.is-open em')?.textContent).toBe('possible');
    expect(el.textContent).toContain('raison <i>');
    expect(el.textContent).toContain('CH Quimper');
    expect(el.textContent).toContain('1 suite confirmée');
  });
  it('en cours : seulement ce qui a une suite prouvée', () => { expect(activeRows(NET).map((a) => a.cause)).toEqual(['pluie_orange']); });
  it('ouvre sur le fait le plus lourd ; une question change le scénario et l’adresse, sans y mettre le texte', async () => {
    fetchNet.mockResolvedValue(NET);
    renderChainPage(host); await flush();
    expect(host.querySelector('.is-cause')?.textContent).toContain('Fortes pluies');
    const input = host.querySelector<HTMLInputElement>('#ch-q')!;
    input.value = 'une tempête dans les Côtes-d’Armor';
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    expect(window.location.search).toBe('?cause=vent_orange&dept=22');
    input.value = 'bonjour';
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    expect(host.querySelector('.ch-ask [role="status"]')?.textContent).toContain('non comprise');
  });
  it('réseau absent ou en panne : dit clairement', async () => {
    fetchNet.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('x'));
    renderChainPage(host); await flush();
    expect(host.textContent).toContain('pas encore calculé');
    renderChainPage(host); await flush();
    expect(host.textContent).toContain('indisponible');
  });
});
