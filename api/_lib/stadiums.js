// api/_lib/stadiums.js : stades des clubs français suivis par le calendrier sportif (04/11/2026).
// Clés : nom normalisé du club et code à trois lettres (TLA) de football-data.org, jamais l'identifiant numérique (invérifiable hors ligne).
// Un club absent de la table, ou hors de France (Monaco), n'a pas de département : l'instantané le nomme « Stade non reconnu » ou
// « Stade hors de France » (marque `abroad` du match), la règle ne devine pas.

/**
 * `stadium` : nom du stade. `address` : voie, code postal, commune (voies contrôlées sur la Base Adresse Nationale le 11/12/2026 ; numéro
 * donné seulement quand la base le connaît). Un stade sans adresse vérifiée n'en porte pas.
 * @typedef {{ names: string[], tla?: string, commune: string, stadium?: string, address?: string|null, dept: string|null }} Stadium
 */

/** @type {Stadium[]} */
export const STADIUMS = [
  { names: ['Paris Saint-Germain FC', 'Paris Saint-Germain', 'PSG'], tla: 'PSG', commune: 'Paris', stadium: 'Parc des Princes', address: '24 rue du Commandant-Guilbaud, 75016 Paris', dept: '75' },
  { names: ['Paris FC'], tla: 'PFC', commune: 'Paris', stadium: 'Stade Jean-Bouin', address: '26 avenue du Général-Sarrail, 75016 Paris', dept: '75' },
  { names: ['Olympique de Marseille', 'Marseille', 'OM'], tla: 'OLM', commune: 'Marseille', stadium: 'Stade Vélodrome', address: 'boulevard Michelet, 13008 Marseille', dept: '13' },
  { names: ['Olympique Lyonnais', 'Lyon', 'OL'], tla: 'LYO', commune: 'Décines-Charpieu', stadium: 'Parc Olympique Lyonnais', address: '10 avenue Simone-Veil, 69150 Décines-Charpieu', dept: '69' },
  { names: ['Lille OSC', 'LOSC Lille', 'Lille'], tla: 'LIL', commune: 'Villeneuve-d\'Ascq', stadium: 'Stade Pierre-Mauroy', address: 'boulevard de Tournai, 59650 Villeneuve-d\'Ascq', dept: '59' },
  { names: ['AS Monaco FC', 'AS Monaco', 'Monaco'], tla: 'ASM', commune: 'Monaco', dept: null },
  { names: ['OGC Nice', 'Nice'], tla: 'NIC', commune: 'Nice', stadium: 'Stade de Nice (Allianz Riviera)', address: 'boulevard des Jardiniers, 06200 Nice', dept: '06' },
  { names: ['Stade Rennais FC 1901', 'Stade Rennais FC', 'Rennes'], tla: 'REN', commune: 'Rennes', stadium: 'Roazhon Park', address: '111 rue de Lorient, 35000 Rennes', dept: '35' },
  { names: ['RC Lens', 'Racing Club de Lens', 'Lens'], tla: 'RCL', commune: 'Lens', stadium: 'Stade Bollaert-Delelis', address: 'avenue Alfred-Maës, 62300 Lens', dept: '62' },
  { names: ['FC Nantes', 'Nantes'], tla: 'NAN', commune: 'Nantes', stadium: 'Stade de la Beaujoire', address: 'route de Saint-Joseph, 44300 Nantes', dept: '44' },
  { names: ['RC Strasbourg Alsace', 'RC Strasbourg', 'Strasbourg'], tla: 'STR', commune: 'Strasbourg', stadium: 'Stade de la Meinau', address: 'rue de l\'Extenwoerth, 67100 Strasbourg', dept: '67' },
  { names: ['Toulouse FC', 'Toulouse'], tla: 'TFC', commune: 'Toulouse', stadium: 'Stadium de Toulouse', address: '1 allée Gabriel-Biénès, 31400 Toulouse', dept: '31' },
  { names: ['Montpellier HSC', 'Montpellier'], tla: 'MON', commune: 'Montpellier', stadium: 'Stade de la Mosson', address: 'avenue de Heidelberg, 34080 Montpellier', dept: '34' },
  { names: ['Stade de Reims', 'Reims'], tla: 'REI', commune: 'Reims', stadium: 'Stade Auguste-Delaune', address: '33 chaussée Bocquaine, 51100 Reims', dept: '51' },
  { names: ['Stade Brestois 29', 'Brest'], tla: 'BRE', commune: 'Brest', stadium: 'Stade Francis-Le Blé', address: '26 rue de Quimper, 29200 Brest', dept: '29' },
  { names: ['Le Havre AC', 'Le Havre'], tla: 'HAC', commune: 'Le Havre', stadium: 'Stade Océane', address: 'boulevard de Léningrad, 76600 Le Havre', dept: '76' },
  { names: ['Angers SCO', 'Angers'], tla: 'ANG', commune: 'Angers', stadium: 'Stade Raymond-Kopa', address: 'boulevard Pierre-de-Coubertin, 49000 Angers', dept: '49' },
  { names: ['AJ Auxerre', 'Auxerre'], tla: 'AUX', commune: 'Auxerre', stadium: 'Stade de l\'Abbé-Deschamps', address: 'route de Vaux, 89000 Auxerre', dept: '89' },
  // Ajouté le 13/11/2026 (première lecture du calendrier avec la clé : « Stade non reconnu : ES Troyes AC »). Sans code TLA, non vérifié.
  { names: ['ES Troyes AC', 'ESTAC Troyes', 'Troyes'], commune: 'Troyes', stadium: 'Stade de l\'Aube', address: 'avenue Robert-Schumann, 10000 Troyes', dept: '10' },
  { names: ['AS Saint-Étienne', 'AS Saint-Etienne', 'Saint-Étienne'], tla: 'STE', commune: 'Saint-Étienne', stadium: 'Stade Geoffroy-Guichard', address: '14 rue Paul-et-Pierre-Guichard, 42000 Saint-Étienne', dept: '42' },
  { names: ['FC Lorient', 'Lorient'], tla: 'LOR', commune: 'Lorient', stadium: 'Stade du Moustoir', address: null, dept: '56' },
  { names: ['FC Metz', 'Metz'], tla: 'MET', commune: 'Metz', stadium: 'Stade Saint-Symphorien', address: '3 boulevard Saint-Symphorien, 57050 Longeville-lès-Metz', dept: '57' },
  { names: ['FC Girondins de Bordeaux', 'Girondins de Bordeaux', 'Bordeaux'], tla: 'BOR', commune: 'Bordeaux', stadium: 'Stade de Bordeaux (Matmut Atlantique)', address: 'cours Jules-Ladoumègue, 33300 Bordeaux', dept: '33' },
  { names: ['SM Caen', 'Stade Malherbe Caen', 'Caen'], tla: 'CAE', commune: 'Caen', stadium: 'Stade Michel-d\'Ornano', address: 'boulevard Georges-Pompidou, 14000 Caen', dept: '14' },
  { names: ['EA Guingamp', 'En Avant Guingamp', 'Guingamp'], tla: 'EAG', commune: 'Guingamp', stadium: 'Stade de Roudourou', address: 'rue du Manoir, 22200 Guingamp', dept: '22' },
  { names: ['Grenoble Foot 38', 'Grenoble'], tla: 'GRE', commune: 'Grenoble', stadium: 'Stade des Alpes', address: '1 avenue de Valmy, 38100 Grenoble', dept: '38' },
  { names: ['Clermont Foot 63', 'Clermont Foot', 'Clermont'], tla: 'CLE', commune: 'Clermont-Ferrand', stadium: 'Stade Gabriel-Montpied', address: 'rue Adrien-Mabrut, 63100 Clermont-Ferrand', dept: '63' },
];

/** Nom comparable : minuscules, sans accents ni ponctuation. */
export function normalizeTeamName(/** @type {unknown} */ name) {
  return String(name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const BY_NAME = new Map(STADIUMS.flatMap((s) => s.names.map((n) => [normalizeTeamName(n), s])));
const BY_TLA = new Map(STADIUMS.filter((s) => s.tla).map((s) => [String(s.tla).toUpperCase(), s]));

/**
 * Stade d'un club de football-data (`{ name, shortName, tla }`), ou null si le club n'est pas dans la table.
 * Le sigle (TLA) n'est un repli que pour la Ligue 1 (`useTla`) : un club étranger de Ligue des champions peut porter le même sigle.
 * @param {{ name?: unknown, shortName?: unknown, tla?: unknown }|null|undefined} team
 * @param {{ useTla?: boolean }} [opts]
 * @returns {Stadium|null}
 */
export function stadiumOf(team, { useTla = false } = {}) {
  if (!team || typeof team !== 'object') return null;
  return BY_NAME.get(normalizeTeamName(team.name)) ?? BY_NAME.get(normalizeTeamName(team.shortName))
    ?? (useTla && typeof team.tla === 'string' ? BY_TLA.get(team.tla.toUpperCase()) : undefined) ?? null;
}
