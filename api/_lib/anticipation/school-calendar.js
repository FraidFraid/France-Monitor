// api/_lib/anticipation/school-calendar.js : jours de classe en métropole, année 2026-2027 (24/12/2026).
// Source : calendrier scolaire officiel, data.education.gouv.fr (fr-en-calendrier-scolaire), relevé le 24/12/2026. Premier jour sans
// classe inclus, jour de reprise exclu. À compléter chaque été : hors de cette période, la réponse est « inconnu », jamais « ouvert ».

const FROM = '2026-09-01', TO = '2027-09-02';
const COMMON = [['2026-10-17', '2026-11-02'], ['2026-12-19', '2027-01-04'], ['2027-05-07', '2027-05-10'], ['2027-07-03', '2027-09-02']];
/** @type {Record<string, string[][]>} */
const HOLIDAYS = {
  A: [...COMMON, ['2027-02-13', '2027-03-01'], ['2027-04-10', '2027-04-26']],
  B: [...COMMON, ['2027-02-20', '2027-03-08'], ['2027-04-17', '2027-05-03']],
  C: [...COMMON, ['2027-02-06', '2027-02-22'], ['2027-04-03', '2027-04-19']],
};
/** La Corse suit les dates de la zone A cette année (hiver et printemps). */
const ZONE_A = '01 03 07 15 16 17 19 21 23 24 25 26 33 38 39 40 42 43 47 58 63 64 69 70 71 73 74 79 86 87 89 90 2A 2B'.split(' ');
const ZONE_C = '09 11 12 30 31 32 34 46 48 65 66 75 77 78 81 82 91 92 93 94 95'.split(' ');
/** Jours fériés de l'année scolaire, en semaine. */
const PUBLIC_HOLIDAYS = new Set(['2026-11-11', '2026-12-25', '2027-01-01', '2027-03-29', '2027-05-06', '2027-05-17', '2027-07-14']);

/** Zone scolaire d'un département de métropole ; null outre-mer (calendriers propres, non lus). */
export function schoolZone(/** @type {string} */ dept) {
  if (!/^(0[1-9]|[1-8]\d|9[0-5]|2[AB])$/.test(dept) || dept === '20') return null;
  return ZONE_A.includes(dept) ? 'A' : ZONE_C.includes(dept) ? 'C' : 'B';
}

/**
 * Classe ce jour-là ? null : pas de calendrier pour ce lieu ou cette date. Les samedis et dimanches ne sont pas traités ici.
 * @param {string|null} dept Département ; null : au moins une zone de métropole a classe.
 * @param {string} day Jour de Paris AAAA-MM-JJ.
 * @returns {boolean|null}
 */
export function hasClass(dept, day) {
  if (day < FROM || day >= TO) return null;
  if (dept === null) return ['A', 'B', 'C'].some((z) => openIn(z, day));
  const zone = schoolZone(dept);
  return zone === null ? null : openIn(zone, day);
}
const openIn = (/** @type {string} */ zone, /** @type {string} */ day) => !PUBLIC_HOLIDAYS.has(day) && !HOLIDAYS[zone].some(([from, to]) => day >= from && day < to);
