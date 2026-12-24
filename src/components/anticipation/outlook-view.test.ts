// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutlookFactor, OutlookResponse } from '../../types/index.ts';
import { cellState, factorsFor, mergeSame, oddsText, usualText, outlookHtml, readOutlookDept, rememberOutlookDept } from './outlook-view.ts';
import { AnticipationRoom } from './AnticipationRoom.ts';
import { FIXTURE } from './fixture.test-data.ts';

const f = (over: Partial<OutlookFactor>): OutlookFactor => ({ id: 'x', domain: 'meteo', dept: ['69'], days: ['2026-11-05'], level: null, title: 'T', detail: null, source: 'S', ...over });
const OUTLOOK: OutlookResponse = {
  generatedAt: '2026-11-04T12:00:00Z', days: FIXTURE.agenda.map((a) => a.day), cells: [], undated: [], usual: { '11': { days: 123, since: '2022', depts: { '69': [31, 6] } } }, sites: { total: 1, items: [{ id: 'u:1', kind: 'urgences', name: 'CH Test', commune: 'Lyon', dept: '69', lon: 4.8, lat: 45.7, places: null, flood: null, hits: [{ factorId: 'b', domain: 'routes', km: 1.2, days: ['2026-11-05'], check: 'itinéraire d’accès' }] }] },
  coverage: [
    { domain: 'meteo', source: 'Météo-France', read: true, until: '2026-11-05' }, { domain: 'rassemblements', source: 'annonces', read: true, until: '2026-11-10' },
    { domain: 'trains', source: 'SNCF', read: false, until: null }, { domain: 'electricite', source: 'RTE', read: true, until: '2026-11-07' }],
  factors: [
    f({ id: 'a', level: 'orange', title: 'Vigilance orange vent' }), f({ id: 'b', level: 'jaune', title: 'Vigilance jaune neige' }),
    f({ id: 'c', domain: 'rassemblements', title: '2 rassemblements annoncés <b>' }), f({ id: 'd', domain: 'electricite', dept: [], title: 'Écowatt', level: 'orange' }), f({ id: 'parc', domain: 'electricite', dept: [], title: 'MW indisponibles' }),
    f({ id: 'e', dept: ['13'], title: 'Ailleurs' })],
};
const root = (html: string): HTMLElement => { const el = document.createElement('div'); el.innerHTML = html; return el; };

beforeEach(() => { localStorage.clear(); });

describe('cellState : états jamais confondus', () => {
  const own = factorsFor(OUTLOOK, '69');
  it('le plus haut niveau publié, sinon le nombre d’annonces', () => {
    expect(cellState(OUTLOOK, own, 'meteo', '2026-11-05')).toEqual({ kind: 'niveau', level: 'orange' });
    expect(cellState(OUTLOOK, own, 'rassemblements', '2026-11-05')).toEqual({ kind: 'annonce', count: 1 });
  });
  it('« rien » seulement si la source voit ce jour ; au-delà ou non lue : aveugle', () => {
    expect(cellState(OUTLOOK, own, 'meteo', '2026-11-04').kind).toBe('rien');
    expect(cellState(OUTLOOK, own, 'meteo', '2026-11-06').kind).toBe('aveugle');
    expect(cellState(OUTLOOK, own, 'trains', '2026-11-04').kind).toBe('aveugle');
  });
  it('une chance comptée n’est ni un niveau ni une annonce, et s’efface devant elles', () => {
    const chance = f({ id: 't', days: ['2026-11-06'], chance: { yellow: 56.4, orange: 12, days: 120, since: '2024' } });
    expect(cellState(OUTLOOK, [chance], 'meteo', '2026-11-06')).toEqual({ kind: 'chance', pct: 56 });
    expect(cellState(OUTLOOK, [chance, f({ id: 'v', days: ['2026-11-06'], level: 'jaune' })], 'meteo', '2026-11-06').kind).toBe('niveau');
    const html = outlookHtml({ ...OUTLOOK, factors: [chance] }, { state: 'ok', dept: '69', day: '2026-11-06' });
    expect(html).toContain('is-chance');
    expect(html).toContain('Rien de publié');
  });
});

describe('outlookHtml', () => {
  it('département : ses annonces et les nationales, textes échappés, source non lue nommée', () => {
    const el = root(outlookHtml(OUTLOOK, { state: 'ok', dept: '69', day: '2026-11-05' }));
    const text = el.textContent ?? '';
    expect([...el.querySelectorAll('li')].map((x) => x.textContent?.split(' ·')[0])[0]).toContain('Vigilance orange vent');
    expect(text).toContain('Écowatt');
    expect(text).not.toContain('MW indisponibles');
    expect(outlookHtml(OUTLOOK, { state: 'ok', dept: '', day: '2026-11-05' })).toContain('MW indisponibles');
    expect(text).not.toContain('Ailleurs');
    expect(text).toContain('Établissements à côté (1)');
    expect(text).toContain('à 1,2\u00a0km');
    expect(outlookHtml(OUTLOOK, { state: 'ok', dept: '69', day: '2026-11-04' })).not.toContain('Établissements à côté');
    expect(el.innerHTML).toContain('annoncés &lt;b&gt;');
    expect(text).toContain('Non lu : trains');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(el.querySelector('option[selected]')?.getAttribute('value')).toBe('69'); // happy-dom lit mal select.value
  });
  it('même annonce dans plusieurs départements : une ligne', () => {
    const list = ['01', '38', '73', '74', '05', '04'].map((d) => f({ id: d, dept: [d], title: 'Vigilance jaune avalanches', level: 'jaune' }));
    expect(mergeSame(list)).toHaveLength(1);
    expect(outlookHtml({ ...OUTLOOK, factors: list }, { state: 'ok', dept: '', day: '2026-11-05' })).toContain('Ain, Isère, Savoie, Haute-Savoie et 2 autres');
  });
  it('fréquence de l\u2019archive, en clair ; rien sans archive', () => {
    expect(oddsText(f({ odds: { same: 86.03, above: 0.6, days: 50, since: '2022' } }))).toBe('Se confirme 86\u00a0fois sur 100, monte d\u2019un niveau moins d\u20191\u00a0fois sur 100 (50\u00a0jours comparables depuis 2022)');
    expect(oddsText(f({ odds: { same: 99.6, above: null, days: 637, since: '2022' } }))).toContain('plus de 99\u00a0fois');
    expect(oddsText(f({}))).toBe('');
  });
  it('repère de saison seulement au-delà de ce que voit Météo-France', () => {
    expect(usualText(OUTLOOK, '69', '2026-11-05')).toBe('');
    expect(usualText(OUTLOOK, '69', '2026-11-06')).toContain('31\u00a0jours sur 123 en vigilance jaune ou plus, dont 6');
    expect(usualText(OUTLOOK, '', '2026-11-06')).toBe('');
  });
  it('chargement et panne', () => {
    expect(outlookHtml(null, { state: 'loading', dept: '', day: null })).toContain('Chargement');
    expect(outlookHtml(null, { state: 'failed', dept: '', day: null })).toContain('indisponibles');
  });
});

describe('dans la salle', () => {
  it('choix du département gardé, clic sur un jour, panne passagère sans effacement', () => {
    vi.useFakeTimers({ now: Date.parse('2026-11-04T12:30:00Z') });
    const host = document.createElement('div');
    const room = new AnticipationRoom(host);
    room.setData(FIXTURE);
    room.setOutlook(OUTLOOK);
    const select = host.querySelector<HTMLSelectElement>('.anr-out select');
    if (!select) throw new Error('sélecteur absent');
    select.value = '13';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(readOutlookDept()).toBe('13');
    host.querySelector<HTMLElement>('.anr-out [data-day="2026-11-05"]')?.click();
    expect(room.currentDay()).toBe('2026-11-05');
    expect(host.querySelector('.anr-out:not(.anr-places-box, .anr-chances)')?.textContent).toContain('Ailleurs');
    room.setOutlook(null);
    expect(host.querySelector('.anr-out:not(.anr-places-box, .anr-chances)')?.textContent).toContain('Ailleurs');
    room.destroy();
    vi.useRealTimers();
  });
  it('valeur gardée inconnue : France entière', () => { rememberOutlookDept('zz'); expect(readOutlookDept()).toBe(''); });
});
