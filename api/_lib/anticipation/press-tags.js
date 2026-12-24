// api/_lib/anticipation/press-tags.js : étiquettes d'un événement de presse, lues dans son titre (13/11/2026).
// Le bilan de novembre comptait 35 « crises manquées » dont 16 n'étaient pas des faits nouveaux (suites judiciaires, faits divers, un
// dessin de presse) et plusieurs étaient rangées dans un département que le titre contredisait. Ces étiquettes servent au compte des
// crises manquées et aux règles « lycées » et « fausses alertes ». Mots-clés seulement, aucun appel à une IA.
import { DEPT_NAMES } from '../../_shared/departments.js';

/** @typedef {'lycee'|'alerte_bombe'|'inondation'|'neige'|null} PressTopic */
/** @typedef {'fait'|'suite'|'fait_divers'} PressNature */

/** Minuscules sans accents, apostrophes droites. */
export function plain(/** @type {unknown} */ text) {
  return String(text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'");
}

const ALERTE_RE = /\b(alertes? a la bombe|fausses? alertes?|menaces? d'attentat|colis suspects?)\b/;
const SCHOOL_RE = /\b(lycees?|lyceens?|lyceennes?|colleges?|collegiens?|cite scolaire|etablissements? scolaires?)\b/;
const INCIDENT_RE = /\b(mortiers?|blocages?|blocus|bloque[es]*|casseurs?|incendie[es]*|confine[es]*|confinement|evacue[es]*|evacuation|feux? de poubelles?|degradations?|affrontements?|heurts|interpelle[es]*|interpellations?)\b/;
/**
 * Suite d'un incident scolaire, pas un incident nouveau : suites judiciaires (déféré, jugé, interpellé à son domicile), réouverture,
 * retour sur les faits (« que s'est-il passé lundi »), titre en forme de question. Constat du 11/12/2026 : ces titres refondaient chaque
 * matin une hypothèse « lycées » (38 émises en décembre, 4 arrivées). Lu seulement dans un titre qui parle d'un établissement scolaire.
 */
const SCHOOL_AFTERMATH_RE = /\b(deferee?s?|juge[es]*|audience|tribunal|comparution|rouvr\w*|reouverture|que s'est-il passe|interpelle[es]* (chez (lui|elle|eux)|a (son|leur) domicile)|apres (son|leur) exclusion|(jours?|semaines?|mois) apres)\b|\?\s*$/;
/** Inondation avec dégâts : l'eau ET une conséquence (une vigilance annoncée seule n'est pas un dégât). */
const FLOOD_RE = /\b(inondations?|inonde[es]*|crues?|deborde[es]*|submersion|submerge[es]*|coulees? de boue|montee des eaux)\b/;
const FLOOD_DAMAGE_RE = /\b(routes? (coupees?|fermees?|barrees?|inondees?)|evacue[es]*|evacuations?|sinistre[es]*|degats|habitations?|maisons?|caves?|sous les eaux|les pieds dans l'eau|interventions?|pompiers|coupe[es]* du monde|coupures?|releve[es]* sur le toit|helitreuill\w*|disparue?s?|morts?|victimes?)\b/;
/** Neige ou verglas avec blocage : une vigilance annoncée ou un paysage enneigé ne compte pas. */
const SNOW_RE = /\b(neige|verglas|chutes de neige|pluies? verglacantes?)\b/;
const SNOW_BLOCK_RE = /\b(naufrages? de la route|routes? (coupees?|fermees?|bloquees?|impraticables?)|automobilistes? (bloques?|coinces?|immobilises?)|poids lourds|circulation (interdite|coupee|paralysee|tres difficile)|carambolages?|trains? (supprimes?|annules?|a l'arret)|transports? scolaires? (suspendus?|annules?)|ecoles? fermees?|foyers? prives? d'electricite)\b/;
/** Suite certaine d'un fait passé : l'emporte même sur un sujet reconnu (le dessin du jour sur les alertes n'est pas une alerte). */
const HARD_SUITE_RE = /\b(dessin du|hommages?|un an apres|proces|assises|non-lieu|interrogatoires?|recit|recueill\w*|temoignages?|message fort|mis en examen|mise en examen|condamne[es]*|juge[es]? (pour|en)|avait dresse|liste[es]* par)\b/;
/** Suite probable : cède devant un sujet reconnu (une plainte annoncée après un tir de mortier dans un lycée reste un incident). */
const SOFT_SUITE_RE = /\b(plaintes?|enquete ouverte|parquet|reactions?|dispositif|en direct|suivez|selon le procureur|que sait-on|ce que l'on sait)\b/;
/**
 * Suites relevées dans les 47 « crises manquées » de décembre (24/12/2026) : justice, témoins, hommages, retour sur un fait ancien. Comme
 * SOFT_SUITE_RE, elles cèdent devant un sujet reconnu. Un fait nouveau reste compté, même s'il nous dessert.
 */
const AFTERMATH_RE = /\b(incarceree?s?|place[es]* en detention|extrad\w+|parties civiles|conference de presse|vise[es]* par une enquete|apologie du terrorisme|temoigne(nt)?|se confie(nt)?|confie(nt)? (le|la|les|son|sa|un|une)|revient sur|a la memoire|marches? (citoyennes?|blanches?)|sortie?s? du coma|(jours?|semaines?|mois|ans) apres|reste un mystere|revele(nt)? les images|(attentats?|attaques?|fusillades?|attaques chimiques) [^:]{0,60}\ben (19|20)\d\d|(marches?|manifestations?|rassemblements?|questions?) apres (l'attentat|l'attaque|la fusillade|l'agression)|apres (l'attentat|l'attaque|la fusillade)[^:]{0,40}, la marche)\b/;
/** « Nouvelle fusillade deux jours après » : un fait nouveau, malgré la référence au précédent. */
const AGAIN_RE = /\bnouvel(le)?s?\b/;
/** Annonce, analyse ou image : rien ne s'est encore produit, ou rien de grave (« les Français prennent d'assaut ce supermarché »). */
const NOT_A_FACT_RE = /\b(pren(d|nent|dre) d'assaut|pris(es?)? d'assaut|selon un rapport|a quoi (faut-il )?s'attendre|vers un nouveau|vigilance maximale|marque le pas)\b/;
const FAIT_DIVERS_RE = /\b(retrouvee? (tuee?|morte?|eviscere[es]*|sans vie)|tuee? (par balle|de plusieurs coups|a coups)|coups de (fusil|couteau)|feminicide|meurtre|homicide|corps (retrouve|decouvert)|(decouverte|retrouve) d'un corps|sequestre[es]*|lynche[es]*|son (fils|mari|compagnon|conjoint|ex)|domicile d'un\w* \w+ incendie|rixe|noyade|accident de la route)\b/;
const ATTACK_RE = /\b(attentats?|terroris\w*)\b/;

/** Noms trop courts ou trop courants pour contredire un lieu (« le nord de la ville », « parquet de Paris »). */
const AMBIGUOUS = new Set(['nord', 'manche', 'lot', 'var', 'ain', 'eure', 'somme', 'loire', 'paris', 'cher', 'aube', 'orne', 'marne', 'meuse', 'oise', 'vienne', 'gard', 'jura', 'doubs', 'landes', 'rhone', 'aisne', 'indre', 'savoie', 'correze', 'creuse', 'drome', 'isere', 'allier', 'sarthe', 'vosges', 'yonne', 'tarn', 'gers', 'aude', 'corse']);
const DEPT_PLAIN = Object.entries(DEPT_NAMES).map(([code, name]) => ({ code, name: plain(name) }))
  .sort((a, b) => b.name.length - a.name.length);

/**
 * Départements nommés dans un titre (nom complet, le plus long d'abord : « Loire-Atlantique » ne compte pas pour « Loire »).
 * @param {string} title Titre déjà passé par plain().
 * @returns {string[]} Codes.
 */
function namedDepts(title) {
  let rest = title;
  /** @type {string[]} */
  const out = [];
  for (const d of DEPT_PLAIN) {
    const i = rest.indexOf(d.name);
    if (i < 0) continue;
    const before = rest[i - 1], after = rest[i + d.name.length];
    if ((before && /[a-z0-9-]/.test(before)) || (after && /[a-z0-9-]/.test(after))) continue;
    rest = `${rest.slice(0, i)}${' '.repeat(d.name.length)}${rest.slice(i + d.name.length)}`;
    if (!AMBIGUOUS.has(d.name)) out.push(d.code);
  }
  return out;
}

/**
 * @param {unknown} title
 * @param {string|null|undefined} dept Département où l'événement est rangé.
 * @returns {{ topic: PressTopic, nature: PressNature, placeDoubt: boolean }}
 */
export function pressTags(title, dept) {
  const t = plain(title);
  /** @type {PressTopic} */
  let topic = null;
  if (ALERTE_RE.test(t)) topic = 'alerte_bombe';
  else if (SCHOOL_RE.test(t) && INCIDENT_RE.test(t)) topic = 'lycee';
  else if (FLOOD_RE.test(t) && FLOOD_DAMAGE_RE.test(t)) topic = 'inondation';
  else if (SNOW_RE.test(t) && SNOW_BLOCK_RE.test(t)) topic = 'neige';
  /** @type {PressNature} */
  let nature = 'fait';
  if (HARD_SUITE_RE.test(t) || (topic === 'lycee' && SCHOOL_AFTERMATH_RE.test(t))) nature = 'suite';
  else if (!topic && (SOFT_SUITE_RE.test(t) || (AFTERMATH_RE.test(t) && !AGAIN_RE.test(t)) || NOT_A_FACT_RE.test(t))) nature = 'suite';
  else if (!topic && FAIT_DIVERS_RE.test(t) && !ATTACK_RE.test(t)) nature = 'fait_divers';
  if (nature === 'suite') topic = null;
  const named = namedDepts(t);
  const placeDoubt = Boolean(dept) && named.length > 0 && !named.includes(String(dept));
  return { topic, nature, placeDoubt };
}

/** Mot capitalisé d'un nom propre (« Déodat-de-Séverac », « Saint-Étienne », « Blanc-Mesnil »). */
const PROPER = "\\p{Lu}[\\p{L}'’]*(?:-[\\p{L}'’]+)*";
const SCHOOL_NAME_RE = new RegExp(`\\b(lycée|collège|cité scolaire)\\s+(${PROPER}(?:\\s+${PROPER})*)`, 'u');
const CITY = `((?:Le |La |Les )?${PROPER})`;
/** Commune dite par le titre : « à Toulouse », « près de Bordeaux », « un lycée de Rouen », « du Blanc-Mesnil », « Strasbourg. … ». */
const CITY_RES = [
  new RegExp(`(?:^|[\\s,:«"(])(?:à|À|A)\\s+${CITY}`, 'u'),
  new RegExp(`\\bprès (?:de |d['’])${CITY}`, 'u'),
  new RegExp(`\\b(?:lycées?|collèges?|cité scolaire)(?:\\s+${PROPER})*\\s+(?:de |du |d['’])${CITY}`, 'u'),
  new RegExp(`^(?:Métropole de )?${CITY}\\s?[.:]\\s`, 'u'),
];
/** Ce qui n'est pas une commune : départements, régions, et les mots de rubrique qui ouvrent un titre (« Éducation. », « Blocus : »). */
const NOT_A_CITY = new Set([...Object.values(DEPT_NAMES).map(plain), 'alsace', 'picardie', 'bretagne', 'normandie', 'occitanie', 'corse', 'provence', 'lorraine', 'bourgogne', 'auvergne', 'france',
  'education', 'societe', 'reportage', 'video', 'direct', 'info', 'debat', 'decryptage', 'blocus', 'blocages', 'blocage', 'mobilisation', 'greve', 'violences', 'tirs', 'colere', 'crise',
  'manifestations', 'manifestation', 'lycees', 'lycee', 'universites', 'justice', 'securite', 'politique', 'social', 'faits divers', 'temoignage', 'enquete', 'incidents', 'incendie', 'insolite', 'sante', 'transports', 'economie']);

/**
 * Lieu nommé par un titre de presse : l'établissement scolaire (« lycée Déodat-de-Séverac ») et la commune (« Toulouse »). Lecture par
 * gabarit, sans IA ni géocodage : ce que le titre ne dit pas reste null (un nom de département ou de région n'est pas une commune).
 * @param {unknown} title
 * @returns {{ name: string|null, commune: string|null }}
 */
export function pressPlace(title) {
  const t = String(title ?? '').replace(/\s+/g, ' ');
  const school = SCHOOL_NAME_RE.exec(t);
  let commune = null;
  for (const re of CITY_RES) {
    const m = re.exec(t);
    if (!m || NOT_A_CITY.has(plain(m[1])) || m[1] === m[1].toUpperCase()) continue;
    // Le nom de l'établissement n'est pas la commune (« lycée Toulouse-Lautrec », « lycée Jean Monnet »).
    const at = m.index + m[0].lastIndexOf(m[1]);
    if (school && at >= school.index && at < school.index + school[0].length) continue;
    // « un lycée du Blanc-Mesnil », « du Havre » : l'article fait partie du nom de la commune.
    commune = /\bdu $/.test(t.slice(0, at)) ? `Le ${m[1]}` : m[1];
    break;
  }
  return { name: school ? `${school[1].toLowerCase()} ${school[2]}` : null, commune };
}

// ─── Grèves et heurts (24/12/2026) ───

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DATE_RE = new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTHS.join('|')})\\b`);
const WEEKDAY_RE = new RegExp(`\\b(?:ce|du|des|le|de ce) (${WEEKDAYS.join('|')})\\b`);

/**
 * Jour d'une grève d'après le titre qui l'annonce : « Grève du 5 novembre », « grève TCL ce vendredi », « demain » ; à défaut, le jour de
 * parution. Treize des vingt-six hypothèses « cortège » de novembre portaient sur la veille de la grève, jour de l'article.
 * @param {unknown} title
 * @param {string} publishedDay Jour de Paris de parution, AAAA-MM-JJ.
 * @returns {string} AAAA-MM-JJ
 */
export function strikeDay(title, publishedDay) {
  const t = plain(title), noon = Date.parse(`${publishedDay}T12:00:00Z`);
  const shift = (/** @type {number} */ n) => new Date(noon + n * 86_400_000).toISOString().slice(0, 10);
  const date = DATE_RE.exec(t);
  if (date) {
    const year = new Date(noon).getUTCFullYear();
    // L'année la plus proche de la parution : « grève du 2 janvier » lue en décembre est celle de l'année suivante.
    const best = [year - 1, year, year + 1].map((y) => Date.UTC(y, MONTHS.indexOf(date[2]), Number(date[1]), 12)).sort((a, b) => Math.abs(a - noon) - Math.abs(b - noon))[0];
    return new Date(best).toISOString().slice(0, 10);
  }
  if (/\bdemain\b/.test(t)) return shift(1);
  const day = WEEKDAY_RE.exec(t);
  return day ? shift((WEEKDAYS.indexOf(day[1]) - new Date(noon).getUTCDay() + 7) % 7) : publishedDay;
}

const CLASH_RE = /\b(affrontements?|heurts|lacrymo\w*|echauffourees?|debordements?|casseurs|tirs? de mortiers?|jets? de projectiles|violences en marge|tensions entre manifestants)\b/;
const MARCH_RE = /\b(manifest\w*|corteges?|mobilisations?|greve|gilets jaunes|rassemblements?)\b/;
/** Heurts craints ou à prévenir : rien ne s'est produit. */
const FEARED_RE = /\b(craintes?|crain\w*|risques?|redout\w*|prevenir|eviter|sans (heurts?|debordements?|incidents?)|aucun (heurt|debordement|incident))\b/;

/** Heurts constatés en marge d'une manifestation, d'après un titre. */
export function isClash(/** @type {unknown} */ title) {
  const t = plain(title);
  return CLASH_RE.test(t) && MARCH_RE.test(t) && !FEARED_RE.test(t) && pressTags(title, null).nature === 'fait';
}
