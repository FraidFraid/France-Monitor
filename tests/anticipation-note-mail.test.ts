// tests/anticipation-note-mail.test.ts : mise en forme de la note de 7 h pour le mail (04/12/2026).
import { describe, expect, it } from 'vitest';
// @ts-expect-error module JS sans déclaration
import { noteForRegions, renderNoteMail, scenarioPlace } from '../api/_lib/anticipation/note-mail.js';

const scenario = (over: Record<string, unknown> = {}) => ({
  title: 'Saturation des transports <b>autour</b> du stade', word: 'possibilite_reelle', status: 'ouvert',
  zone: { dept: ['31'], communes: ['Toulouse'] },
  bascules: [{ id: 'a', label: 'Arrêté préfectoral publié', state: 'surveille', at: null }],
  ...over,
});

const note = {
  day: '2026-12-04', generatedAt: '2026-12-04T06:00:00.000Z', degraded: ['vigicrues'],
  bluf: "Aujourd'hui : saturation (possibilité réelle).",
  today: [scenario()],
  week: [{ day: '2026-12-05', scenario: scenario({ zone: { dept: ['75'], communes: ['Paris'] } }) }],
  sinceYesterday: { opened: [scenario({ zone: { dept: [], communes: [] } })], closed: [scenario({ status: 'pas_arrive' })] },
};

describe('renderNoteMail', () => {
  const mail = renderNoteMail(note, { unsubscribeUrl: 'https://www.francemonitor.com/x?t=1&a=2' });

  it('donne un objet daté et les trois parties de la note', () => {
    expect(mail.subject).toBe('Note d’anticipation du 4 décembre · France Monitor');
    for (const part of ['Aujourd’hui', 'Les 7 prochains jours', 'Depuis hier', 'Haute-Garonne · Toulouse', 'Possibilité réelle (40\u00a0à\u00a050\u00a0%)', 'Samedi 5 décembre · Paris', 'pas arrivé', 'vigicrues']) {
      expect(mail.html).toContain(part);
    }
    expect(mail.text).toContain('  Haute-Garonne · Toulouse');
    expect(mail.text).toContain('Note en ligne avec ses sources : https://www.francemonitor.com/anticipation/note?day=2026-12-04');
  });

  it('échappe le texte venu de la note et le lien de désinscription', () => {
    expect(mail.html).not.toContain('<b>autour</b>');
    expect(mail.html).toContain('&lt;b&gt;autour&lt;/b&gt;');
    expect(mail.html).toContain('href="https://www.francemonitor.com/x?t=1&amp;a=2"');
    expect(mail.text).toContain('Se désinscrire : https://www.francemonitor.com/x?t=1&a=2');
  });

  it('n’écrit aucun tiret cadratin et ne répète pas la commune qui porte le nom du département', () => {
    expect(mail.html + mail.text + mail.subject).not.toContain('—');
    expect(scenarioPlace(scenario({ zone: { dept: ['75'], communes: ['Paris'] } }))).toBe('Paris');
    expect(scenarioPlace(scenario({ zone: { dept: [], communes: [] } }))).toBe('National');
  });

  it('détaille chaque scénario du jour et écrit lieu par lieu ce qui diffère', () => {
    const full = (dept: string, why: string) => scenario({
      zone: { dept: [dept], communes: [] }, why, window: { from: '2026-12-04T13:00:00.000Z', to: '2026-12-04T21:00:00.000Z' },
      chain: [{ text: `1 incident relevé (${dept})`, signalIds: [] }, { text: 'Hypothèse : nouveaux blocages aux heures de cours', signalIds: [] }],
      unknowns: ['Établissements visés'], disconfirmers: ['Appel levé'], verify: ['Rectorat'],
    });
    const detailed = renderNoteMail({ ...note, today: [full('14', '1 source'), full('50', '2 sources indépendantes')] });
    for (const part of ['Hypothèse', 'Nouveaux blocages aux heures de cours', 'Ce qui la fonde', 'Ce qui l’infirmerait', 'Ce qu’on ne sait pas', 'À vérifier', 'de 14\u00a0h à 22\u00a0h', 'Lire les probabilités']) {
      expect(detailed.html).toContain(part);
    }
    expect(detailed.text).toContain('    Calvados\u00a0: 1 incident relevé (14)');
    expect(detailed.text).toContain('    Manche\u00a0: 2 sources indépendantes');
    expect(detailed.text.match(/Établissements visés/g)).toHaveLength(1); // ce qui vaut pour tous les lieux n'est écrit qu'une fois
  });

  it('regroupe par lieu les scénarios identiques', () => {
    const grouped = renderNoteMail({ ...note, today: [scenario({ zone: { dept: ['14'], communes: [] } }), scenario({ zone: { dept: ['50'], communes: [] } })] });
    expect(grouped.text).toContain('  Calvados, Manche');
    expect(grouped.html).toContain('>\u00a0\u00a01\u00a0scénario<');
  });

  it('restreint la note aux régions choisies et garde les scénarios nationaux', () => {
    const occitanie = renderNoteMail(note, { regions: ['76'] });
    expect(occitanie.subject).toBe('Note d’anticipation du 4 décembre · Occitanie');
    expect(occitanie.html).toContain('Périmètre\u00a0: Occitanie, et les scénarios nationaux');
    expect(occitanie.text).toContain('  Haute-Garonne · Toulouse');
    expect(occitanie.text).toContain('  National');
    expect(occitanie.text).not.toContain('5 décembre'); // le scénario parisien de la semaine n'est pas en Occitanie
    const bretagne = noteForRegions(note, ['53']);
    expect(bretagne.note.today).toHaveLength(0);
    expect(bretagne.note.bluf).toBe('Aucun croisement détecté aujourd\'hui dans votre périmètre.');
    expect(bretagne.note.sinceYesterday.opened).toHaveLength(1); // le scénario national reste
    expect(note.today).toHaveLength(1); // la note d'origine n'est pas modifiée
  });

  it('rend la France entière quand aucune région connue n’est donnée', () => {
    expect(noteForRegions(note, []).note).toBe(note);
    expect(noteForRegions(note, ['99']).note).toBe(note);
    expect(mail.html).toContain('Périmètre\u00a0: France entière');
  });

  it('reste lisible avec une note vide et sans lien de désinscription', () => {
    const empty = renderNoteMail({ day: '2026-12-04', generatedAt: '2026-12-04T06:00:00.000Z', degraded: [], bluf: 'Aucun croisement détecté aujourd\'hui.', today: [], week: [], sinceYesterday: { opened: [], closed: [] } });
    expect(empty.html).toContain('Aucun scénario ouvert pour aujourd’hui.');
    expect(empty.html).toContain('Rien de nouveau depuis hier.');
    expect(empty.html).not.toContain('Se désinscrire');
  });
});
