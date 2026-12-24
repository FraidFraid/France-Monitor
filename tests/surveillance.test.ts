// tests/surveillance.test.ts : surveillance de l'application par elle-même (24/12/2026).
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  diskCheck, freshness, pressChecks, publicReport, routeCheck, scoreChecks, shipCheck, unitCheck, updateIncidents, visitorChecks,
} from '../api/_lib/surveillance.js';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const at = (min: number): string => new Date(NOW - min * 60_000).toISOString();
const records = (n: number, score: (i: number) => number, missing: string[] = []) =>
  Array.from({ length: n }, (_, i) => ({ capturedAt: at(10 + 15 * i), score: score(i), coverage: { read: 14 - missing.length, total: 14, missing } }));
const state = (list: Array<{ id: string; state: string }>, id: string): string | undefined => list.find((c) => c.id === id)?.state;
const visit = { value: 85, base: 95, deductions: [3.8, 2.9, 3, 0], cap: null, pageErrors: 0, seenAt: at(1) };

describe('note nationale', () => {
  it('relevé à l’heure, note qui bouge, sources lues : tout bon', () => {
    expect(scoreChecks(records(48, (i) => 80 + (i % 4)), NOW).every((c) => c.state === 'ok')).toBe(true);
  });
  it('note bloquée à 78 depuis 12 h : en panne', () => {
    expect(state(scoreChecks(records(48, () => 78), NOW), 'note-bloquee')).toBe('bad');
  });
  it('aucun relevé, ou relevé vieux : en panne, jamais « ok »', () => {
    expect(state(scoreChecks([], NOW), 'note-releve')).toBe('bad');
    expect(state(scoreChecks([{ capturedAt: at(120), score: 80 }], NOW), 'note-releve')).toBe('bad');
  });
  it('source absente de trois relevés de suite : nommée', () => {
    expect(scoreChecks(records(5, (i) => 80 + i, ['petrole']), NOW).find((c) => c.id === 'note-sources')).toMatchObject({ state: 'warn', detail: 'non lues : pétrole' });
  });
});

describe('note vue par un visiteur', () => {
  it('égale à son détail et au serveur : bon', () => {
    expect(visitorChecks(visit, { capturedAt: at(5), score: 84 }, NOW).every((c) => c.state === 'ok')).toBe(true);
  });
  it('le faux 90 du 24/12 est vu', () => {
    expect(state(visitorChecks({ ...visit, value: 90 }, { capturedAt: at(5), score: 85 }, NOW), 'visiteur-somme')).toBe('bad');
  });
  it('plafond pris en compte ; détail illisible, note absente ou page fermée : en panne', () => {
    expect(state(visitorChecks({ ...visit, value: 78, cap: 78 }, undefined, NOW), 'visiteur-somme')).toBe('ok');
    expect(state(visitorChecks({ ...visit, deductions: [] }, undefined, NOW), 'visiteur-somme')).toBe('bad');
    expect(state(visitorChecks({ ...visit, value: null }, undefined, NOW), 'visiteur')).toBe('bad');
    expect(state(visitorChecks({ ...visit, error: 'TimeoutError' }, undefined, NOW), 'visiteur')).toBe('bad');
    expect(state(visitorChecks(null, undefined, NOW), 'visiteur')).toBe('bad');
  });
  it('visiteur et serveur trop différents : en panne', () => {
    expect(state(visitorChecks(visit, { capturedAt: at(5), score: 70 }, NOW), 'visiteur-ecart')).toBe('bad');
  });
});

describe('collectes et serveur', () => {
  it('presse vide ou en retard, navires muets, tâche en échec, disque plein', () => {
    expect(pressChecks({ articles: { lastArticleAt: at(10) } }, 1000, NOW).map((c) => c.state)).toEqual(['ok', 'ok']);
    expect(pressChecks({ articles: { lastArticleAt: at(400) } }, 28, NOW).map((c) => c.state)).toEqual(['bad', 'bad']);
    expect(pressChecks(null, null, NOW).map((c) => c.state)).toEqual(['bad', 'bad']);
    expect([shipCheck({ evaluated: true }).state, shipCheck({ evaluated: false }).state, shipCheck(null).state]).toEqual(['ok', 'bad', 'bad']);
    expect(unitCheck(['fm-fuel-series.service'])).toMatchObject({ state: 'bad', detail: 'en échec : Historique des prix des carburants' });
    expect([unitCheck([]).state, unitCheck(null).state]).toEqual(['ok', 'bad']);
    expect([diskCheck(77).state, diskCheck(88).state, diskCheck(95).state, diskCheck(null).state]).toEqual(['ok', 'warn', 'bad', 'bad']);
    expect(routeCheck([{ label: 'crues', status: 502 }, { label: 'feux', status: 200 }])).toMatchObject({ state: 'warn', detail: 'sans réponse : crues' });
    expect(freshness('x', 'X', null, 1, 2, NOW).state).toBe('bad');
  });
});

describe('incidents', () => {
  const bad = [{ id: 'a', label: 'A', state: 'bad' as const, detail: 'cassé' }];
  const good = [{ id: 'a', label: 'A', state: 'ok' as const, detail: 'bon' }];
  const play = (...runs: Array<typeof bad | typeof good>) => runs.reduce((s: ReturnType<typeof updateIncidents> | null, c, i) => updateIncidents(s, c, NOW + i * 900_000), null)!;
  it('un raté isolé n’ouvre rien ; deux de suite ouvrent un seul incident ; deux bons le ferment', () => {
    expect(play(bad, good, bad).incidents).toHaveLength(0);
    expect(play(bad, bad, bad, bad).incidents).toHaveLength(1);
    expect(play(bad, bad, good).incidents[0]!.closedAt).toBeNull();
    expect(play(bad, bad, good, good).incidents[0]!.closedAt).not.toBeNull();
  });
  it('surveillance arrêtée ou jamais passée : « unknown », jamais « ok »', () => {
    expect(publicReport(null, NOW).status).toBe('unknown');
    expect(publicReport({ checkedAt: at(60), checks: good, incidents: [] }, NOW)).toMatchObject({ status: 'unknown', checks: [] });
    expect(publicReport({ checkedAt: at(5), checks: good, incidents: [] }, NOW).status).toBe('ok');
    expect(publicReport({ checkedAt: at(5), checks: bad, ...play(bad, bad) }, NOW).status).toBe('bad');
  });
});

it('alerte du Mac : chaque incident annoncé une fois, site injoignable au deuxième raté, retour annoncé', () => {
  const script = `
import sys, json; sys.path.insert(0, 'scripts/mac')
from surveillance_mac import decide
inc = {"status": "bad", "open": [{"id": "a", "openedAt": "t", "label": "Navires", "state": "bad", "detail": "muet"}]}
ok = {"status": "ok", "open": []}
s, out = {}, []
for r in [inc, inc, ok, None, None, None, ok]:
    s, m = decide(s, r); out.append([x[0] for x in m])
print(json.dumps(out))`;
  const out = execFileSync('python3', ['-B', '-c', script], { encoding: 'utf8' });
  expect(JSON.parse(out)).toEqual([['Panne : Navires'], [], ['Réparé : Navires'], [], ['Site injoignable'], [], ['De nouveau en marche']]);
});
