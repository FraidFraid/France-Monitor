// api/_lib/anticipation/blind.js : ce que l'on dit quand une source clé n'est pas lue (23/12/2026). Du 21 au 30/11 puis dès le 20/12, la
// presse n'était plus lue et l'onglet affichait « Rien à signaler » : une absence de données n'est jamais présentée comme un calme.

/** Sources sans lesquelles la plupart des règles ne peuvent pas s'ouvrir, et leur nom dans la phrase. */
const KEY_SOURCES = /** @type {const} */ ([['Presse non lue', 'presse', false], ['Météo-France non lue', 'Météo-France', false], ['Manifestations non lues', 'manifestations', true]]);

/**
 * Phrase à afficher à la place de « rien à signaler », ou null si toutes les sources clés sont lues. Sans la presse, presque aucune règle
 * ne s'ouvre et aucun verdict n'est possible : la prévision est dite suspendue ; sinon elle est dite incomplète.
 * @param {string[]|null|undefined} unknown Liste `unknown` de toSignals.
 * @returns {string|null}
 */
export function blindReason(unknown) {
  const list = Array.isArray(unknown) ? unknown : [];
  const off = KEY_SOURCES.filter(([label]) => list.includes(label));
  if (!off.length) return null;
  const names = off.map(([, name]) => name);
  const text = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0];
  const plural = off.length > 1 || off[0][2];
  return `Prévision ${list.includes('Presse non lue') ? 'suspendue' : 'incomplète'} : ${text} non lue${plural ? 's' : ''}. L'absence d'hypothèse ne veut pas dire qu'il n'y a rien à signaler.`;
}
