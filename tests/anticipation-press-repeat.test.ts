// tests/anticipation-press-repeat.test.ts : un fait de presse ne fonde qu'un scénario (11/12/2026).
// Constat de décembre 2026 : la note de 7 h répétait chaque matin les mêmes hypothèses « lycées ». Le même article refondait un scénario
// le lendemain (encore âgé de moins de 24 h quand la fenêtre passait au jour suivant, ou événement de presse resté « récent » parce que
// des reprises paraissaient), alors que le test d'arrivée, lui, exigeait un fait nouveau. Les titres sont ceux relevés en production.
import { describe, expect, it } from 'vitest';
// @ts-expect-error module JS sans déclaration
import { pressTags } from '../api/_lib/anticipation/press-tags.js';
// @ts-expect-error module JS sans déclaration
import { evaluate } from '../api/_lib/anticipation/engine.js';
// @ts-expect-error module JS sans déclaration
import lycees from '../api/_lib/anticipation/rules/lycees-mobilisation.js';
// @ts-expect-error module JS sans déclaration
import alertes from '../api/_lib/anticipation/rules/alertes-serie.js';

const H = 3_600_000;
type Sc = { id: string; ruleId: string; status: string; zone: { dept: string[] }; window: { from: string; to: string }; chain: Array<{ signalIds: string[] }> };

function press(id: string, dept: string, title: string, publishedAt: string) {
  return {
    id, kind: 'presse', domain: 'press', source: 'x', origin: `presse:event:${id}`, official: false, dept: [dept], communes: [], level: null, value: null, window: null,
    publishedAt, observedAt: publishedAt, checkedAt: publishedAt, ref: 'https://x', meta: { eventId: 1, category: 'security', severity: 'low', title, ...pressTags(title, dept) },
  };
}

/** Registre en mémoire : fait tourner le moteur réel à un instant et enregistre ce qu'il ouvre ou révise. */
function room() {
  const state = new Map<string, Sc>();
  const registry = { state: () => state };
  return {
    state,
    tick(at: string, signals: unknown[], rules: unknown[]) {
      const res = evaluate(signals, registry, Date.parse(at), rules, []);
      for (const s of [...res.opened, ...res.revised] as Sc[]) state.set(s.id, s);
      return (res.opened as Sc[]).map((s) => s.id);
    },
    close(id: string) {
      const s = state.get(id);
      if (s) state.set(id, { ...s, status: 'pas_arrive' });
    },
  };
}

describe('règle lycées : un incident ne fonde qu’un scénario', () => {
  const TITLE = 'Strasbourg. Tir de mortier au lycée Louis-Pasteur : un élève légèrement blessé';

  it('le même article ne rouvre pas un scénario le lendemain, quand la fenêtre passe au jour suivant', () => {
    const r = room();
    // Lundi 7 décembre, 17 h à Paris : l'article ouvre le scénario de mardi.
    const a = press('a', '67', TITLE, '2026-12-07T16:00:00.000Z');
    expect(r.tick('2026-12-07T16:30:00Z', [a], [lycees])).toEqual(['lycees-mobilisation:67:2026-12-08T05:00:00.000Z']);
    // Mardi 16 h 30 à Paris : la fenêtre passe à mercredi, l'article a moins de 24 h. Rien de neuf : rien ne s'ouvre.
    expect(r.tick('2026-12-08T15:30:00Z', [a], [lycees])).toEqual([]);
    expect([...r.state.keys()]).toEqual(['lycees-mobilisation:67:2026-12-08T05:00:00.000Z']);
  });

  it('un événement de presse resté « récent » par ses reprises ne refonde rien les jours suivants', () => {
    const r = room();
    expect(r.tick('2026-12-07T16:30:00Z', [press('a', '67', TITLE, '2026-12-07T16:00:00.000Z')], [lycees])).toHaveLength(1);
    r.close('lycees-mobilisation:67:2026-12-08T05:00:00.000Z');
    // Même événement (même identifiant), daté par une reprise parue deux jours plus tard.
    expect(r.tick('2026-12-09T16:30:00Z', [press('a', '67', TITLE, '2026-12-09T16:00:00.000Z')], [lycees])).toEqual([]);
  });

  it('un incident nouveau ouvre bien le scénario du jour suivant, et ne cite que lui', () => {
    const r = room();
    const a = press('a', '67', TITLE, '2026-12-07T16:00:00.000Z');
    r.tick('2026-12-07T16:30:00Z', [a], [lycees]);
    const b = press('b', '67', 'Strasbourg. Incendie et tirs de mortiers au lycée Marcel-Rudloff, les élèves évacués', '2026-12-08T15:00:00.000Z');
    expect(r.tick('2026-12-08T15:30:00Z', [a, b], [lycees])).toEqual(['lycees-mobilisation:67:2026-12-09T05:00:00.000Z']);
    expect(r.state.get('lycees-mobilisation:67:2026-12-09T05:00:00.000Z')?.chain[0].signalIds).toEqual(['b']);
  });

  it('dans sa propre fenêtre, le scénario garde son incident (aucune révision qui le viderait)', () => {
    const r = room();
    const a = press('a', '67', TITLE, '2026-12-07T16:00:00.000Z');
    r.tick('2026-12-07T16:30:00Z', [a], [lycees]);
    r.tick('2026-12-08T08:00:00Z', [a], [lycees]);
    expect(r.state.get('lycees-mobilisation:67:2026-12-08T05:00:00.000Z')?.chain[0].signalIds).toEqual(['a']);
  });

  it('le mouvement national se compte sur les incidents nouveaux seulement', () => {
    const r = room();
    const day1 = [press('a', '67', TITLE, '2026-12-07T16:00:00.000Z'), press('b', '31', 'Tirs de mortier devant un lycée de Toulouse', '2026-12-07T16:00:00.000Z'), press('c', '38', 'Grenoble. Blocage du lycée Mounier', '2026-12-07T16:00:00.000Z')];
    expect(r.tick('2026-12-07T16:30:00Z', day1, [lycees])).toHaveLength(4);
    expect(r.tick('2026-12-08T15:30:00Z', day1, [lycees])).toEqual([]);
  });

  it('sans registre (rejeu, tests unitaires), la règle se lit comme avant', () => {
    const now = Date.parse('2026-12-07T16:30:00Z');
    const out = lycees.evaluate([press('a', '67', TITLE, '2026-12-07T16:00:00.000Z')], { now, unknown: [], precedent: () => null });
    expect(out).toHaveLength(1);
  });
});

describe('règle fausses alertes : une série déjà annoncée ne se réannonce pas', () => {
  const a = (id: string, at: string) => press(id, '13', `Alerte à la bombe dans un lycée (${id})`, at);
  it('les alertes de la veille ne rouvrent pas un scénario le lendemain matin ; trois alertes nouvelles, si', () => {
    const r = room();
    const eve = [a('1', '2026-12-07T15:00:00.000Z'), a('2', '2026-12-07T15:10:00.000Z'), a('3', '2026-12-07T15:20:00.000Z')];
    expect(r.tick('2026-12-07T16:00:00Z', eve, [alertes])).toHaveLength(1);
    expect(r.tick('2026-12-08T07:00:00Z', eve, [alertes])).toEqual([]);
    const fresh = [a('4', '2026-12-08T07:10:00.000Z'), a('5', '2026-12-08T07:20:00.000Z'), a('6', '2026-12-08T07:30:00.000Z')];
    expect(r.tick('2026-12-08T08:00:00Z', [...eve, ...fresh], [alertes])).toHaveLength(1);
  });
});

describe('pressTags : la suite d’un incident scolaire n’est pas un incident', () => {
  it.each([
    ['Un lycéen exclu de son établissement interpellé à son domicile à Marseille après une plainte du proviseur', '13'],
    ['Marseille : après son exclusion du lycée, un jeune de 17 ans interpellé chez lui par la police', '13'],
    ['Strasbourg. Incendie et tirs de mortiers au lycée Marcel-Rudloff : trois mineurs déférés', '67'],
    ['Strasbourg. Tirs de mortiers, élèves à l’infirmerie : que s’est-il passé lundi au lycée Marcel-Rudloff ?', '67'],
    ["Blocus du lycée Jean Monnet à Montpellier : l'infirmière jugée à une audience de \"plaider coupable\" pour outrages", '34'],
    ["Tirs de mortier, proviseure blessée... Cinq jeunes bientôt jugés après des violences dans des lycées de l'agglo de Rouen", '76'],
    ['Tirs de mortiers, incendies, blocages... La situation est-elle devenue incontrôlable au lycée Blaise-Pascal de Rouen ?', '76'],
    ['Crise sociale : le lycée Nelson-Mandela rouvre ses portes à Nantes, six semaines après l\'incendie qui a touché l\'établissement', '44'],
  ])('%s', (title, dept) => {
    expect(pressTags(title, dept)).toMatchObject({ topic: null, nature: 'suite' });
  });

  it.each([
    ['Strasbourg. Tir de mortier au lycée Louis-Pasteur : un élève légèrement blessé', '67'],
    ["Incidents devant des lycées de Toulouse : des tirs de mortiers d'artifice et des feux signalés, un personnel blessé à la tête, le tramway est à l'arrêt", '31'],
    ['Nancy. Tentative de blocus ce mercredi matin, trois interpellations au lycée Chopin', '54'],
    ['Les CRS délogent des lycéens sur un blocus à Montpellier : un policier blessé, un élève interpellé', '34'],
    ["«Restez confinés» : des mortiers d'artifice tirés dans les couloirs d'un lycée à Chelles", '77'],
    ["Le ministre de l'Education nationale annonce une plainte après un tir de mortier dans l'enceinte d'un lycée de Lille", '59'],
    ['A Pau, deux lycéens interpellés après des tirs de mortiers', '64'],
  ])('reste un incident : %s', (title, dept) => {
    expect(pressTags(title, dept)).toMatchObject({ topic: 'lycee', nature: 'fait' });
  });
});
