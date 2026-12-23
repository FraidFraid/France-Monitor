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

  it('pendant les vacances, rien ne s’ouvre ; la zone encore en classe reste suivie', () => {
    const at = (day: string) => press('a', '75', 'Paris. Tir de mortier au lycée Voltaire : un élève blessé', `${day}T15:00:00.000Z`);
    expect(room().tick('2026-12-21T15:30:00Z', [at('2026-12-21')], [lycees])).toEqual([]);
    expect(room().tick('2027-02-08T15:30:00Z', [at('2027-02-08')], [lycees])).toEqual([]);
    const lyon = press('b', '69', 'Lyon. Tir de mortier au lycée Ampère : un élève blessé', '2027-02-08T15:00:00.000Z');
    expect(room().tick('2027-02-08T15:30:00Z', [at('2027-02-08'), lyon], [lycees])).toEqual(['lycees-mobilisation:69:2027-02-09T05:00:00.000Z']);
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

describe('pressTags : crises manquées de décembre (24/12/2026)', () => {
  it.each([
    ["Justice. Attaques chimiques en Syrie en 2013 : l'ex-général al-Hassan incarcéré en France", '69'],
    ['Doubs. Fusillade à Audincourt : deux hommes placés en détention, revivez le direct la conférence de presse du procureur', '25'],
    ['Attentat à la basilique de Nice : "Je suis à la fois curieux et inquiet", confie le mari de l\'une des trois victimes', '06'],
    ["Justice. Attentat de la rue Copernic : le Canada refuse d'extrader Hassan Diab, colère des victimes", '54'],
    ["Les Français prennent d'assaut ce nouveau supermarché à 40 minutes de Perpignan", '66'],
    ['Attentat raciste de Trappes : un mois après, une marche citoyenne partira de Marseille', '13'],
  ])('n’est pas une crise nouvelle : %s', (title, dept) => { expect(pressTags(title, dept).nature).toBe('suite'); });
  it.each([
    ['Une fusillade éclate en plein cœur de Paris', '75'],
    ['Fusillade à Roubaix : un homme tué par balles, un autre grièvement blessé', '59'],
    ["Trois morts après l'attentat à Lyon", '69'],
    ['Attaque au couteau à Dijon : un homme placé en garde à vue', '21'],
    ['Saint-Nazaire : nouvelle fusillade deux jours après la mort d\'un adolescent', '44'],
    ['Un bâtiment administratif de Bastia visé dans la nuit par un "attentat" à l\'explosif', '2B'],
  ])('reste une crise : %s', (title, dept) => { expect(pressTags(title, dept)).toMatchObject({ nature: 'fait', placeDoubt: false }); });
  it('« confié à » n’est pas un témoignage', () => { expect(pressTags('Attentat : un enfant confié à sa tante après l’explosion', '69').nature).toBe('fait'); });
});

// ─── Lieux précis dans la note (11/12/2026) : la note ne donnait que le département. ───
describe('lieux précis', () => {
  it('pressPlace lit l’établissement et la commune dans le titre, sans rien inventer', async () => {
    // @ts-expect-error module JS sans déclaration
    const { pressPlace } = await import('../api/_lib/anticipation/press-tags.js');
    expect(pressPlace('REPORTAGE. Tensions devant le lycée Déodat-de-Séverac à Toulouse : un membre du personnel blessé')).toEqual({ name: 'lycée Déodat-de-Séverac', commune: 'Toulouse' });
    expect(pressPlace("Des tirs de mortier d'artifice retentissent au lycée Toulouse-Lautrec, l'établissement évacué à Toulouse")).toEqual({ name: 'lycée Toulouse-Lautrec', commune: 'Toulouse' });
    expect(pressPlace('Strasbourg. Tir de mortier au lycée Louis-Pasteur : un élève légèrement blessé')).toEqual({ name: 'lycée Louis-Pasteur', commune: 'Strasbourg' });
    expect(pressPlace('Seine-Saint-Denis : un CPE blessé par un tir de mortier d’artifice devant un lycée du Blanc-Mesnil')).toEqual({ name: null, commune: 'Le Blanc-Mesnil' });
    // Un département, une région ou une rubrique ne sont pas une commune.
    expect(pressPlace("Un mortier d'artifice explose dans les couloirs d'un lycée de l'Oise")).toEqual({ name: null, commune: null });
    expect(pressPlace('Alsace. Blocages et violences au lycée : parents d’élèves au bord de la crise de nerfs')).toEqual({ name: null, commune: null });
    expect(pressPlace('Éducation. « Violence barbare » : tirs de mortiers, menaces... dans les lycées')).toEqual({ name: null, commune: null });
  });

  it('la règle lycées nomme l’établissement et la commune, dans la chaîne et dans la zone', () => {
    const now = Date.parse('2026-12-11T07:50:00Z');
    const a = { ...press('a', '31', 'x', '2026-12-10T19:00:00.000Z'), communes: ['Toulouse'] };
    const b = { ...press('b', '31', 'x', '2026-12-10T20:00:00.000Z'), communes: ['Toulouse'] };
    for (const s of [a, b]) Object.assign(s.meta, { topic: 'lycee', nature: 'fait', placeDoubt: false });
    Object.assign(a.meta, { place: 'lycée Déodat-de-Séverac' });
    const [c] = lycees.evaluate([a, b], { now, unknown: [], precedent: () => null });
    expect(c.chain[0].text).toBe('2 incidents relevés dans un établissement scolaire en Haute-Garonne en 24 h : lycée Déodat-de-Séverac (Toulouse)');
    expect(c.zone.communes).toEqual(['Toulouse']);
  });

  it('la règle stade nomme le stade, son adresse, l’heure du coup d’envoi et le lieu du rassemblement', async () => {
    // @ts-expect-error module JS sans déclaration
    const { toSignals } = await import('../api/_lib/anticipation/signals.js');
    // @ts-expect-error module JS sans déclaration
    const { parseMatch } = await import('../api/_lib/football-data.js');
    // @ts-expect-error module JS sans déclaration
    const { default: stade } = await import('../api/_lib/anticipation/rules/evenement-mobilisation.js');
    const now = Date.parse('2026-12-11T07:50:00Z');
    const match = parseMatch({ id: 559596, utcDate: '2026-12-12T16:15:00Z', homeTeam: { name: 'Paris Saint-Germain FC', tla: 'PSG' }, awayTeam: { name: 'Paris FC' } }, 'FL1');
    expect(match).toMatchObject({ stadium: 'Parc des Princes', address: '24 rue du Commandant-Guilbaud, 75016 Paris', venue: null });
    const protests = { readAt: new Date(now).toISOString(), items: [{ id: 'gj:1', source: 'giletsjaunes', status: 'annonce', title: 'Manifestation (gilets jaunes)', startsAt: '2026-12-12T13:00:00.000Z', allDay: false, city: 'Paris', dept: '75', place: 'Esplanade des Invalides (emplacement approximatif), Paris', precision: 'commune', url: 'https://x' }] };
    const { signals } = toSignals({ protests, vigilance: null, rail: null, room: null, cyber: null, ecowatt: null, fuel: null, news: null, football: { configured: true, readAt: new Date(now).toISOString(), errors: [], matches: [match] } }, now);
    const [c] = stade.evaluate(signals, { now, unknown: [], precedent: () => null });
    expect(c.chain[0].text).toBe("Match Paris Saint-Germain FC contre Paris FC (Parc des Princes, 24 rue du Commandant-Guilbaud, 75016 Paris, coup d'envoi 17 h 15) à Paris, après-midi du 12/12");
    expect(c.chain[1].text).toBe('1 rassemblement annoncé ou signalé dans le même département, même demi-journée : Esplanade des Invalides (emplacement approximatif), Paris, 14 h');
    expect(c.verify[0]).toBe('Dispositif de sécurité auprès de la préfecture de Paris');
    expect(JSON.stringify(c)).not.toContain('—');
  });
});
