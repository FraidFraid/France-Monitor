// Composition du Gouvernement lue dans l'annuaire officiel : réponse réelle du 24/12/2026 (tests/fixtures/annuaire-gouvernement.json).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error : module JS sans déclaration de types
import { parseGovernment } from '../api/_lib/government-directory.js';
import { fromDirectory, type MinisterEnriched } from '../src/services/ministers.ts';

interface Row { nom: string; affectation_personne: string | null }
const payload = JSON.parse(readFileSync('tests/fixtures/annuaire-gouvernement.json', 'utf8')) as { total_count: number; results: Row[] };
const members = parseGovernment(payload) as MinisterEnriched[];
const find = (nom: string) => members.find((m) => m.nom === nom);

describe('annuaire officiel du Gouvernement', () => {
  it('rend les 36 membres, Premier ministre en tête, sans les services voisins', () => {
    expect(members).toHaveLength(36);
    expect(members[0]).toMatchObject({ prenom: 'Sébastien', nom: 'Lecornu', isPM: true });
    expect(members.filter((m) => m.isPM)).toHaveLength(1);
    expect(members.some((m) => /cassation|contrôle/i.test(m.titre))).toBe(false);
  });

  it('nomme le portefeuille et le rang', () => {
    expect(find('Tabarot')).toMatchObject({ titre: 'Ministre des Transports', titreShort: 'Transports' });
    expect(find('Darmanin')?.titre).toBe('Garde des Sceaux, ministre de la Justice');
    expect(find('Le Hénanff')?.titreShort).toBe('Intelligence artificielle et numérique · ministre déléguée');
    expect(find('Berger')?.titreShort).toBe('Intérieur · ministre délégué');
  });

  it('réunit deux portefeuilles tenus par la même personne', () => {
    expect(members.filter((m) => m.nom === 'Bregeon')).toHaveLength(1);
    expect(find('Bregeon')?.titreShort).toContain('Porte-parole du Gouvernement');
    expect(find('Bregeon')?.titreShort).toContain('Énergie');
  });

  it('refuse une réponse vide, tronquée ou sans Premier ministre (la dernière liste valable est gardée)', () => {
    expect(() => parseGovernment({ total_count: 0, results: [] })).toThrow();
    expect(() => parseGovernment({ ...payload, total_count: 140 })).toThrow(/tronquée/);
    expect(() => parseGovernment({ ...payload, results: payload.results.filter((r) => r.nom !== 'Premier ministre') })).toThrow();
  });

  it('laisse de côté un poste vacant', () => {
    const results = payload.results.map((r) => (r.nom === 'Ministère des Transports' ? { ...r, affectation_personne: null } : r));
    expect(parseGovernment({ ...payload, results })).toHaveLength(35);
  });

  it('au remaniement, le nouveau titulaire n’hérite de rien de son prédécesseur', () => {
    const same = fromDirectory(find('Lecornu')!);
    expect(same).toMatchObject({ id: 'pm', twitter: 'SebLecornu' });
    const next = fromDirectory({ ...find('Lecornu')!, id: 'camille-exemple', prenom: 'Camille', nom: 'Exemple' });
    expect(next).toMatchObject({ id: 'camille-exemple', isPM: true });
    expect(next.twitter ?? next.wikidataId ?? next.dateNomination ?? next.parti).toBeUndefined();
  });
});
