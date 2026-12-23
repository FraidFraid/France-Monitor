// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutlookFactor, OutlookResponse } from '../types/index.ts';
import { MyPlacesPanel } from '../components/anticipation/my-places-panel.ts';
import { saveMyPlaces, type MyPlaces } from './my-places.ts';
import { newAlerts, readWatch, saveWatch, watchOnce } from './places-watch.ts';

const f = (over: Partial<OutlookFactor>): OutlookFactor => ({ id: 'x', domain: 'meteo', dept: ['69'], days: ['2026-12-24'], level: null, title: 'T', detail: null, source: 'S', ...over });
const outlook = (factors: OutlookFactor[]): OutlookResponse => ({ generatedAt: 'g', days: ['2026-12-24'], coverage: [], factors, cells: [], undated: [], usual: {}, sites: { total: 0, items: [] } });
const LYON: MyPlaces = { places: [{ id: 'p1', name: 'Dépôt', address: 'Lyon', lon: 4.83, lat: 45.76, dept: '69' }], trips: [] };
const known = new Set(['p1']);

beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

describe('alerte sur un lieu suivi', () => {
  it('orange, rouge ou tout près ; ni jaune, ni ancien, ni ailleurs ; une seule par lieu', () => {
    const o = outlook([f({ id: 'j', level: 'jaune' }), f({ id: 'vent', level: 'orange', title: 'Vent orange' }), f({ id: 'ailleurs', dept: ['13'], level: 'rouge' }),
      f({ id: 'route', domain: 'routes', geo: [[[4.84, 45.77]]] }), f({ id: 'vieux', domain: 'routes', standing: true, geo: [[[4.84, 45.77]]] })]);
    expect(newAlerts(LYON, o, known).alerts).toEqual([{ id: 'p1', title: 'Dépôt', body: 'Vent orange, et 1 autre (S)' }]);
  });
  it('dite une fois, même si la source se tait puis revient ; une hausse alerte, une baisse non', () => {
    const at = (level: 'orange' | 'rouge') => outlook([f({ id: 'v', level })]);
    const first = newAlerts(LYON, at('orange'), known);
    const silent = newAlerts(LYON, outlook([]), first.keys);
    expect(newAlerts(LYON, at('orange'), silent.keys).alerts).toHaveLength(0);
    const up = newAlerts(LYON, at('rouge'), silent.keys);
    expect(up.alerts).toHaveLength(1);
    expect(newAlerts(LYON, at('orange'), newAlerts(LYON, at('rouge'), known).keys).alerts).toHaveLength(0);
  });
  it('lieu ajouté à l’instant : ce qui le touche déjà ne sonne pas', () => {
    expect(newAlerts(LYON, outlook([f({ level: 'rouge' })]), new Set()).alerts).toHaveLength(0);
  });
  it('éteinte, refusée ou sans lieu : aucune lecture ; sinon signalée une fois', async () => {
    const read = vi.fn(async () => outlook([f({ level: 'rouge' })])), notify = vi.fn();
    const run = (ok = true) => watchOnce({ read, notify, granted: () => ok });
    saveMyPlaces(LYON);
    expect(await run()).toBe(0);
    saveWatch(known);
    expect(await run(false)).toBe(0);
    expect(read).not.toHaveBeenCalled();
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});

describe('bouton', () => {
  const stub = (answer: NotificationPermission) => {
    const shown: string[] = [];
    class FakeNotification { static permission: NotificationPermission = 'default'; static async requestPermission() { FakeNotification.permission = answer; return answer; } onclick = null; constructor(t: string) { shown.push(t); } close(): void { /* rien */ } }
    vi.stubGlobal('Notification', FakeNotification);
    return shown;
  };
  const press = async (p: MyPlacesPanel) => { p.el.querySelector<HTMLButtonElement>('.anr-alerts button')?.click(); await new Promise((r) => setTimeout(r, 0)); };
  it('absent sans lieu ; allume avec un essai, puis éteint', async () => {
    const shown = stub('granted');
    expect(new MyPlacesPanel().el.querySelector('.anr-alerts button')).toBeNull();
    saveMyPlaces(LYON);
    const p = new MyPlacesPanel();
    await press(p);
    expect(shown).toEqual(['Alertes activées']);
    expect(readWatch()).not.toBeNull();
    await press(p);
    expect(readWatch()).toBeNull();
  });
  it('refus du navigateur : reste éteint et le dit', async () => {
    stub('denied');
    saveMyPlaces(LYON);
    const p = new MyPlacesPanel();
    await press(p);
    expect(readWatch()).toBeNull();
    expect(p.el.textContent).toContain('bloque les alertes');
  });
});
