// tests/anticipation-verdicts.test.ts : verdicts fiables (23/12/2026). Constats de l'audit du bilan : preuves de confirmation absorbées
// par une révision, manifestations « arrivées » sur leurs propres preuves, fenêtres repoussées sans fin, verdicts rendus sans presse.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
// @ts-expect-error module JS sans déclaration
import { closeDue, windowOver } from '../api/_lib/anticipation/closing.js';
// @ts-expect-error module JS sans déclaration
import { evaluate } from '../api/_lib/anticipation/engine.js';
// @ts-expect-error module JS sans déclaration
import { openRegistry } from '../api/_lib/anticipation/registry.js';
// @ts-expect-error module JS sans déclaration
import crue from '../api/_lib/anticipation/rules/crue-inondation.js';
// @ts-expect-error module JS sans déclaration
import lycees from '../api/_lib/anticipation/rules/lycees-mobilisation.js';
// @ts-expect-error module JS sans déclaration
import mobilisation from '../api/_lib/anticipation/rules/mobilisation-transports.js';
// @ts-expect-error module JS sans déclaration
import tempete from '../api/_lib/anticipation/rules/tempete-reseaux.js';
// @ts-expect-error module JS sans déclaration
import { blindReason } from '../api/_lib/anticipation/blind.js';
// @ts-expect-error module JS sans déclaration
import { rejudge } from '../api/_lib/anticipation/rejudge.js';
// @ts-expect-error module JS sans déclaration
import { buildNote } from '../api/_lib/anticipation/note.js';

type Sig = Record<string, unknown>;
type Scen = { id: string; window: { from: string; to: string }; status: string; chain: Array<{ signalIds: string[] }> };
const T = (s: string) => Date.parse(s);
const PRESS = 'Presse non lue';
const sig = (over: Sig): Sig => ({
  domain: 'press', kind: 'presse', source: 's', origin: String(over.id), official: false, dept: ['62'], communes: [], level: null, value: null, window: null,
  publishedAt: null, observedAt: over.publishedAt ?? '2026-11-17T08:00:00.000Z', checkedAt: '2026-11-17T08:00:00.000Z', ref: 'r', ...over,
});
const vigilance = (from: string, to: string) => sig({ id: 'vig', domain: 'weather', kind: 'vigilance', origin: 'meteo', official: true, level: 'orange',
  window: { from, to }, publishedAt: '2026-11-17T08:00:00.000Z', meta: { phenomenon: 'crues', echeance: 'J' } });
const flood = (id: string, publishedAt: string) => sig({ id, publishedAt, meta: { topic: 'inondation', category: 'weather', severity: 'high' } });

let dir = '';
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'antic-verdict-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

/** Un tick : règles, journal, clôtures, archive (même ordre que room.js). */
async function tick(reg: any, rule: unknown, signals: Sig[], now: number, unknown: string[] = []) {
  const at = new Date(now).toISOString();
  const { opened, revised, open } = evaluate(signals, reg, now, [rule], unknown);
  for (const scenario of opened) await reg.record({ at, type: 'ouverture', scenario });
  for (const scenario of revised) await reg.record({ at, type: 'revision', scenario });
  for (const c of await closeDue(open, signals, [rule], now, { registry: reg, unknown })) await reg.record({ at, type: 'cloture', scenario: c.scenario });
  await reg.archiveSignals(signals, now, unknown);
}
const all = (reg: any): Scen[] => [...reg.state().values()];

describe('preuves figées à l’ouverture', () => {
  it('crue : un dégât relevé pendant la fenêtre confirme, même après une révision qui le cite', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    const v = vigilance('2026-11-17T09:00:00.000Z', '2026-11-17T17:00:00.000Z');
    const hit = flood('degat', '2026-11-17T12:00:00.000Z');
    await tick(reg, crue, [v], T('2026-11-17T08:00:00Z'));
    await tick(reg, crue, [v, hit], T('2026-11-17T12:05:00Z'));
    expect(all(reg)[0]?.chain.flatMap((c) => c.signalIds)).toContain('degat'); // la fiche le montre toujours
    await tick(reg, crue, [hit], T('2026-11-17T19:05:00Z'));
    expect(all(reg)[0]?.status).toBe('arrive');
  });
  it('crue : un dégât déjà cité à l’ouverture ne confirme pas', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    const v = vigilance('2026-11-17T06:00:00.000Z', '2026-11-17T17:00:00.000Z');
    const old = flood('avant', '2026-11-17T07:00:00.000Z');
    await tick(reg, crue, [v, old], T('2026-11-17T08:00:00Z'));
    await tick(reg, crue, [old], T('2026-11-18T19:05:00Z'));
    expect(all(reg)[0]?.status).toBe('pas_arrive');
  });
  it('lycées : un incident nouveau pendant les cours confirme malgré la révision', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T04:00:00Z') });
    const inc = (id: string, at: string) => sig({ id, publishedAt: at, meta: { topic: 'lycee', category: 'security', severity: 'high' } });
    const a = inc('a', '2026-11-16T18:00:00.000Z'), b = inc('b', '2026-11-17T09:00:00.000Z');
    await tick(reg, lycees, [a], T('2026-11-17T04:00:00Z'));
    await tick(reg, lycees, [a, b], T('2026-11-17T09:05:00Z'));
    await tick(reg, lycees, [a, b], T('2026-11-17T19:05:00Z'));
    expect(all(reg).find((s) => s.window.from.startsWith('2026-11-17'))?.status).toBe('arrive');
  });
});

describe('manifestations : pas d’arrivée sur ses propres preuves', () => {
  const scen = { openedAt: '2026-11-04T15:00:00.000Z', zone: { dept: ['69'], communes: [] }, window: { from: '2026-11-04T13:00:00.000Z', to: '2026-11-04T21:00:00.000Z' }, chain: [{ text: '', signalIds: ['greve'] }] };
  const strike = (id: string, at: string) => sig({ id, kind: 'mouvement_social_transport', domain: 'transport', origin: `presse:${id}`, dept: ['69'], publishedAt: at });
  const now = T('2026-11-04T23:30:00Z');
  it('grève citée, ou fait antérieur à l’ouverture : pas arrivé ; fait nouveau : arrivé', () => {
    expect(mobilisation.arrived(scen, [strike('greve', '2026-11-04T14:32:00.000Z')], { now, unknown: [] })).toBe('pas_arrive');
    expect(mobilisation.arrived(scen, [strike('autre', '2026-11-04T14:50:00.000Z')], { now, unknown: [] })).toBe('pas_arrive');
    expect(mobilisation.arrived(scen, [strike('autre', '2026-11-04T18:00:00.000Z')], { now, unknown: [] })).toBe('arrive');
  });
  it('fait ancien repris pendant la fenêtre : sa date avance, il n’est pas nouveau', () => {
    const versions = [strike('vieux', '2026-11-04T12:00:00.000Z'), strike('vieux', '2026-11-04T18:00:00.000Z')];
    expect(mobilisation.arrived(scen, versions, { now, unknown: [] })).toBe('pas_arrive');
  });
  it('tempête : une panne citée à l’ouverture ne confirme pas', () => {
    const panne = sig({ id: 'greve', kind: 'panne', domain: 'energy', dept: ['69'], level: 'rouge', window: { from: '2026-11-04T10:00:00.000Z', to: '2026-11-04T20:00:00.000Z' }, meta: { network: 'electricite' } });
    expect(tempete.arrived(scen, [panne], { now, unknown: [] })).toBe('pas_arrive');
    expect(tempete.arrived(scen, [{ ...panne, id: 'neuve' }], { now, unknown: [] })).toBe('arrive');
  });
});

describe('fenêtre jugée telle qu’annoncée', () => {
  it('une vigilance prolongée jour après jour donne un verdict par échéance, puis un nouveau scénario', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    await tick(reg, crue, [vigilance('2026-11-17T08:00:00.000Z', '2026-11-17T23:00:00.000Z')], T('2026-11-17T08:00:00Z'));
    await tick(reg, crue, [vigilance('2026-11-17T15:00:00.000Z', '2026-11-18T23:00:00.000Z')], T('2026-11-17T15:05:00Z'));
    expect(all(reg)).toHaveLength(1);
    expect(all(reg)[0]?.window).toEqual({ from: '2026-11-17T08:00:00.000Z', to: '2026-11-18T23:00:00.000Z' }); // affichage : prolongée, début gardé
    // Deux heures après la fin annoncée : la prolongation ouvre la suite, la première attend encore la presse et n'est plus révisée.
    await tick(reg, crue, [vigilance('2026-11-17T22:00:00.000Z', '2026-11-18T23:00:00.000Z')], T('2026-11-18T01:10:00Z'));
    expect(all(reg).map((s) => [s.status, windowOver(s, T('2026-11-18T01:10:00Z'))])).toEqual([['ouvert', true], ['ouvert', false]]);
    expect(all(reg)[1]?.window).toEqual({ from: '2026-11-17T23:00:00.000Z', to: '2026-11-18T23:00:00.000Z' });
    await tick(reg, crue, [], T('2026-11-19T01:05:00Z'));
    expect(all(reg)[0]).toMatchObject({ status: 'pas_arrive', window: { to: '2026-11-17T23:00:00.000Z' } });
  });
  it('dégâts publiés 14 h après la fin de la vigilance : arrivé (Pas-de-Calais, 19/11/2026) ; 30 h après : trop tard', async () => {
    for (const [published, status] of [['2026-11-18T07:00:00.000Z', 'arrive'], ['2026-11-18T23:00:00.000Z', 'pas_arrive']] as const) {
      const reg = await openRegistry({ dir: path.join(dir, status), now: T('2026-11-17T08:00:00Z') });
      await tick(reg, crue, [vigilance('2026-11-17T09:00:00.000Z', '2026-11-17T17:00:00.000Z')], T('2026-11-17T08:00:00Z'));
      await tick(reg, crue, [flood('tard', published)], T('2026-11-18T23:05:00Z'));
      expect(all(reg)[0]?.status).toBe(status);
    }
  });
});

describe('verdict impossible quand la source était muette', () => {
  const v = vigilance('2026-11-17T09:00:00.000Z', '2026-11-17T17:00:00.000Z');
  it('presse muette pendant la fenêtre puis revenue avant la clôture : indécidable', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    await tick(reg, crue, [v], T('2026-11-17T08:00:00Z'));
    await tick(reg, crue, [v], T('2026-11-17T10:00:00Z'), [PRESS]);
    await tick(reg, crue, [v], T('2026-11-17T16:00:00Z'));
    await tick(reg, crue, [], T('2026-11-17T19:05:00Z'));
    expect(all(reg)[0]?.status).toBe('ouvert'); // la presse a encore 24 h
    await tick(reg, crue, [], T('2026-11-18T19:05:00Z'));
    expect(all(reg)[0]?.status).toBe('indecidable');
  });
  it('coupure brève : on conclut ; presse seule muette à la clôture : la fenêtre lue suffit', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    await tick(reg, crue, [v], T('2026-11-17T08:00:00Z'));
    await tick(reg, crue, [v], T('2026-11-17T10:00:00Z'), [PRESS]);
    await tick(reg, crue, [v], T('2026-11-17T10:30:00Z'));
    await tick(reg, crue, [], T('2026-11-18T19:05:00Z'), [PRESS]);
    expect(all(reg)[0]?.status).toBe('pas_arrive');
  });
  it('crue : la presse seule non lue suffit à ne pas conclure', () => {
    const s = { openedAt: '2026-11-17T08:00:00.000Z', zone: { dept: ['62'] }, window: v.window, chain: [] };
    expect(crue.arrived(s, [], { now: T('2026-11-18T19:05:00Z'), unknown: [PRESS] })).toBe('indecidable');
  });
});

describe('source muette : jamais « rien à signaler »', () => {
  it('nomme la source et ce que l’absence ne prouve pas', () => {
    expect(blindReason([])).toBeNull();
    expect(blindReason(['Carburants non lus'])).toBeNull();
    expect(blindReason([PRESS])).toMatch(/^Prévision suspendue : presse non lue\./);
    expect(blindReason(['Météo-France non lue', 'Manifestations non lues'])).toMatch(/^Prévision incomplète : Météo-France et manifestations non lues\./);
  });
  it('note de 7 h : la phrase de synthèse le dit d’abord', () => {
    const note = buildNote([], [], [], T('2026-12-23T06:01:00Z'), [PRESS]);
    expect(note.bluf).toMatch(/^Prévision suspendue : presse non lue/);
    expect(note.bluf).not.toContain('Aucun croisement');
    expect(note.blind).toBe(note.bluf);
  });
});

describe('rejudge : historique relu sur l’annonce', () => {
  it('rend son succès à une crue confirmée puis absorbée, et rappelle l’ancien verdict', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    const v = vigilance('2026-11-17T09:00:00.000Z', '2026-11-17T17:00:00.000Z');
    const hit = flood('degat', '2026-11-17T12:00:00.000Z');
    await tick(reg, crue, [v], T('2026-11-17T08:00:00Z'));
    const { basis: _basis, ...first } = all(reg)[0] as Scen & { basis?: unknown }; // ligne d'avant le 23/12/2026
    await tick(reg, crue, [v, hit], T('2026-11-17T12:05:00Z'));
    const events = [
      { type: 'ouverture', scenario: first },
      { type: 'cloture', scenario: { ...first, status: 'pas_arrive', closedAt: '2026-11-17T19:00:30.000Z', chain: [{ text: '', signalIds: ['vig', 'degat'] }] } },
    ];
    const [r] = await rejudge(events, reg, [crue], T('2026-12-23T18:00:00Z'));
    expect(r?.was).toBe('pas_arrive');
    expect(r?.scenario.status).toBe('arrive');
    expect(r?.scenario.outcomeNote).toContain("d'abord pas arrivé");
  });
  it('sans archive, garde le verdict d’origine', async () => {
    const reg = await openRegistry({ dir, now: T('2026-11-17T08:00:00Z') });
    const s = { id: 'x', ruleId: 'crue-inondation', zone: { dept: ['62'], communes: [] }, window: { from: '2026-11-17T09:00:00.000Z', to: '2026-11-17T17:00:00.000Z' }, chain: [], openedAt: '2026-11-17T08:00:00.000Z', closedAt: '2026-11-17T19:00:30.000Z' };
    const [r] = await rejudge([{ type: 'ouverture', scenario: s }, { type: 'cloture', scenario: { ...s, status: 'arrive' } }], reg, [crue], T('2026-12-23T18:00:00Z'));
    expect(r?.scenario.status).toBe('arrive');
  });
});
