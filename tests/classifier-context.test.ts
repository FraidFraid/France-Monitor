// tests/classifier-context.test.ts : mots qui ne disent leur domaine qu'avec un contexte (23/12/2026). Titres réels vus en production.
import { describe, expect, it } from 'vitest';
import { qualifyByKeywords } from '../src/services/classifier.ts';

const category = (title: string, summary = ''): string => qualifyByKeywords(title, summary).classification?.category ?? 'general';

describe('domaine en contexte', () => {
  it.each([
    ['Il est victime d\'un nouvel accident cardiaque : le pilier du Top 14 contraint de mettre un terme à sa carrière', 'general'],
    ['Après 6 mois de travaux, Intermarché dévoile son nouveau visage', 'general'],
    ['Marché de Noël : « petits prix » et « pénurie de soupe » au Village du partage', 'general'],
    ['Pénurie de médicaments : les pharmacies en première ligne', 'health'],
    ['Pénurie de carburant : les stations-service prises d\'assaut', 'energy'],
    ['Après plusieurs mois de travaux, l\'église accueille les fidèles à 18 heures', 'general'],
    ['Accident sur l\'A709 : une voiture sur le toit', 'transport'],
    ['Travaux sur la ligne : trains supprimés', 'transport'],
    ['Accident de train : la circulation interrompue', 'transport'],
  ])('%s → %s', (title, expected) => expect(category(title)).toBe(expected));

  it('une pénurie hors énergie n\'est pas une crise', () => {
    expect(qualifyByKeywords('Pénurie de soupe au marché de Noël').classification?.level).toBe('low');
  });
});
