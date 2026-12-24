// api/_lib/anticipation/rules/common.js : briques communes aux règles (lecture tolérante des signaux, preuves, intervalles).
import { countOrigins } from '../probability.js';
import { parisHourLabel } from './paris-time.js';

/** @typedef {import('../probability.js').Signal} Signal */
/** @typedef {import('../probability.js').Evidence} Evidence */

/** Liste de signaux exploitables : tolère null, valeurs absentes et éléments mal formés. */
export function cleanSignals(/** @type {unknown} */ signals) {
  return (Array.isArray(signals) ? signals : []).filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && typeof s.kind === 'string');
}

/** Intervalle [from, to] en ms d'un signal, ou null si sa fenêtre manque ou est illisible. */
export function span(/** @type {Signal} */ s) {
  const from = Date.parse(s?.window?.from ?? '');
  const to = Date.parse(s?.window?.to ?? '');
  return Number.isFinite(from) && Number.isFinite(to) && to >= from ? { from, to } : null;
}

/** Département principal d'un signal, ou null. */
export const firstDept = (/** @type {Signal} */ s) => (Array.isArray(s.dept) && typeof s.dept[0] === 'string' ? s.dept[0] : null);
export const inDept = (/** @type {Signal} */ s, /** @type {string} */ dept) => Array.isArray(s.dept) && s.dept.includes(dept);

const str = (/** @type {unknown} */ v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * Suite « : A ; B ; et 2 autres » d'une ligne de la chaîne, pour nommer les lieux précis derrière un compte. Vide si aucun lieu n'est
 * connu : la ligne reste alors celle d'avant, rien n'est inventé.
 * @param {Array<string|null>} labels
 * @param {number} [max]
 */
export function placeSuffix(labels, max = 3) {
  const list = [...new Set(labels.filter((l) => typeof l === 'string' && l !== ''))];
  if (!list.length) return '';
  const rest = list.length - max;
  return ` : ${list.slice(0, max).join(' ; ')}${rest > 0 ? ` ; et ${rest} autre${rest > 1 ? 's' : ''}` : ''}`;
}

/** Lieu d'un rassemblement : point de rendez-vous donné par la source (à défaut la commune), puis l'heure de Paris du début. */
export function rallyPlace(/** @type {Signal} */ s) {
  const city = str(s.meta?.city) ?? (Array.isArray(s.communes) ? str(s.communes[0]) : null);
  let where = str(s.meta?.place) ?? city;
  if (!where) return null;
  // « Nice, place de la Libération, 06100 Nice » : la commune dite deux fois n'est gardée qu'à la fin.
  if (city && where.startsWith(`${city}, `) && where.slice(city.length + 2).includes(city)) where = where.slice(city.length + 2);
  const from = Date.parse(s.window?.from ?? '');
  return Number.isFinite(from) ? `${where}, ${parisHourLabel(from)}` : where;
}

/**
 * Lieux de faits de presse : l'établissement nommé par le titre et sa commune, « lycée Déodat-de-Séverac (Toulouse) », à défaut la
 * commune seule. Une commune seule n'est pas répétée quand un établissement de cette commune est déjà nommé.
 * @param {Signal[]} signals
 * @returns {string[]}
 */
export function pressPlaces(signals) {
  const rows = signals.map((s) => ({ name: str(s.meta?.place), commune: Array.isArray(s.communes) ? str(s.communes[0]) : null }));
  const named = new Set(rows.filter((r) => r.name && r.commune).map((r) => r.commune));
  return rows.flatMap((r) => (r.name ? [r.commune ? `${r.name} (${r.commune})` : r.name] : r.commune && !named.has(r.commune) ? [r.commune] : []));
}

/** Stade d'un match : nom, adresse quand elle est vérifiée, heure du coup d'envoi. Null si rien n'est connu. */
export function matchPlace(/** @type {Signal} */ s) {
  const kick = Date.parse(String(s.meta?.kickoff ?? ''));
  const parts = [str(s.meta?.venue), str(s.meta?.address), Number.isFinite(kick) ? `coup d'envoi ${parisHourLabel(kick)}` : null].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** Libellé (liste `unknown` de toSignals) de la presse absente ou périmée. */
export const PRESS_UNKNOWN = 'Presse non lue';
const DAY_MS = 86_400_000;
/** Date de publication d'un signal (à défaut, d'observation), en ms. */
export const publishedMs = (/** @type {Signal} */ s) => Date.parse(s.publishedAt ?? s.observedAt ?? '');
/** Identifiants des signaux cités par un scénario. */
export const chainIds = (/** @type {{ chain?: Array<{ signalIds?: string[] }> }} */ scenario) =>
  new Set((Array.isArray(scenario?.chain) ? scenario.chain : []).flatMap((c) => (Array.isArray(c?.signalIds) ? c.signalIds : [])));

/**
 * Délai laissé à la presse après la fenêtre (24/12/2026), pour les règles jugées sur des dégâts. Une vigilance orange pluie-inondation dure
 * souvent 2 à 4 h : les inondations de l'Hérault du 15/11 ont été publiées 4 à 7 h après la fin, celles du Pas-de-Calais 14 h après.
 */
export const REPORT_DELAY_MS = 24 * 3_600_000;

/**
 * Identifiants des faits déjà publiés à l'instant `since`, d'après toutes leurs versions archivées. La date d'un événement de presse avance
 * à chaque reprise : sans cela un fait ancien, repris pendant la fenêtre, passait pour un fait nouveau (23/12/2026).
 * @param {Signal[]} signals
 * @param {number} since
 */
export const knownBefore = (signals, since) => new Set(signals.filter((s) => publishedMs(s) <= since).map((s) => s.id));

/**
 * Faits de presse des dernières 24 h qui peuvent fonder un scénario de la règle : ceux qu'un scénario antérieur de la même règle (fenêtre
 * commencée avant `windowFrom`) a déjà cités sont écartés. Un fait ne fonde donc qu'un scénario, comme il ne compte qu'une fois à
 * l'arrivée (newFactVerdict). Sans cela le même article rouvrait la même hypothèse le lendemain : il a encore moins de 24 h quand la
 * fenêtre passe au jour suivant, et un événement de presse consolidé reste « récent » tant que des reprises paraissent (11/12/2026).
 * @param {Signal[]} signals Signaux déjà passés par cleanSignals.
 * @param {{ now: number, citedBefore?: (ruleId: string, windowFrom: number) => Set<string> }} ctx
 * @param {string} ruleId
 * @param {number} windowFrom Début (ms) de la fenêtre du scénario candidat.
 * @param {(s: Signal) => boolean} isFact
 * @returns {Signal[]}
 */
export function freshFacts(signals, ctx, ruleId, windowFrom, isFact) {
  const used = typeof ctx.citedBefore === 'function' ? ctx.citedBefore(ruleId, windowFrom) : new Set();
  return signals.filter((s) => isFact(s) && !used.has(s.id) && ctx.now - publishedMs(s) <= DAY_MS && publishedMs(s) - ctx.now <= 5 * 60_000);
}

/**
 * Verdict d'une règle dont l'arrivée est un fait de presse NOUVEAU : publié après l'ouverture, pendant la fenêtre, et non cité par le
 * scénario. Après la fenêtre sans fait : pas arrivé si la presse a été lue, indécidable sinon.
 * @param {{ window?: { from?: string, to?: string }, openedAt?: string, chain?: Array<{ signalIds?: string[] }> }} scenario
 * @param {unknown} signals
 * @param {{ now?: number, unknown?: string[] }} ctx
 * @param {(s: Signal, seen: { all: Signal[], cited: Set<string> }) => boolean} accept Le fait attendu par la règle.
 * @returns {'arrive'|'pas_arrive'|'indecidable'|null}
 */
export function newFactVerdict(scenario, signals, ctx, accept) {
  const now = ctx.now ?? Date.now();
  const from = Date.parse(scenario?.window?.from ?? ''), to = Date.parse(scenario?.window?.to ?? '');
  const opened = Date.parse(scenario?.openedAt ?? '');
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const all = cleanSignals(signals);
  const cited = chainIds(scenario);
  const since = Number.isFinite(opened) ? Math.max(opened, from) : from;
  const known = knownBefore(all, since);
  const hit = all.some((s) => {
    if (cited.has(s.id) || known.has(s.id) || !accept(s, { all, cited })) return false;
    const t = publishedMs(s);
    return Number.isFinite(t) && t > since && t <= to;
  });
  if (hit) return 'arrive';
  if (now <= to) return null;
  const pressRead = Array.isArray(ctx.unknown) ? !ctx.unknown.includes(PRESS_UNKNOWN) : all.some((s) => s.kind === 'presse');
  return pressRead ? 'pas_arrive' : 'indecidable';
}

/** Adresse d'un document officiel affichable : https sur un site en .gouv.fr seulement, sinon null. */
export function officialDocUrl(/** @type {unknown} */ ref) {
  if (typeof ref !== 'string' || !ref) return null;
  try {
    const u = new URL(ref);
    return u.protocol === 'https:' && (u.hostname === 'gouv.fr' || u.hostname.endsWith('.gouv.fr')) ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Bascule « Arrêté préfectoral publié » : atteinte si un arrêté couvre la demi-journée, avec le document (PDF du recueil ouvert à la
 * page de l'arrêté, numéro, titre, extrait, préfecture) pour l'ouvrir en un clic depuis la fiche.
 * @param {Signal|undefined} arrete
 */
export function arreteBascule(arrete) {
  const base = { id: 'arrete', label: 'Arrêté préfectoral publié' };
  if (!arrete) return { ...base, state: /** @type {const} */ ('surveille'), at: null };
  const url = officialDocUrl(arrete.ref);
  const d = /** @type {Record<string, unknown>} */ ((arrete.meta && typeof arrete.meta === 'object' && /** @type {any} */ (arrete.meta).doc) || {});
  const str = (/** @type {unknown} */ v) => (typeof v === 'string' && v ? v : null);
  const doc = url ? {
    url, act: str(d.act), title: str(d.title), excerpt: str(d.excerpt), issuer: str(d.issuer), publishedOn: str(d.publishedOn),
    hours: Array.isArray(d.hours) ? d.hours.filter((h) => typeof h === 'string').slice(0, 2) : null,
  } : null;
  return { ...base, state: /** @type {const} */ ('atteint'), at: arrete.publishedAt ?? arrete.observedAt, ...(doc ? { doc } : {}) };
}

const LEVEL_RANK = { jaune: 1, orange: 2, rouge: 3 };

/**
 * Preuves d'un scénario, tirées des seuls signaux cités.
 * @param {Signal[]} cited
 * @param {{ basculeHit: boolean, precedentDay: string|null, nowMs: number }} extra
 * @returns {Evidence}
 */
export function evidenceOf(cited, extra) {
  const official = cited.filter((s) => s.official === true);
  let officialLevel = null;
  for (const s of official) {
    const r = /** @type {Record<string, number>} */ (LEVEL_RANK)[String(s.level)] ?? 0;
    if (r > (officialLevel ? /** @type {Record<string, number>} */ (LEVEL_RANK)[officialLevel] : 0)) officialLevel = /** @type {'jaune'|'orange'|'rouge'} */ (s.level);
  }
  const hasPublishedDeadline = official.some((s) => {
    const w = span(s);
    return w !== null && w.to > extra.nowMs && (s.kind === 'vigilance' || s.kind === 'ecowatt');
  });
  return { origins: countOrigins(cited), hasOfficial: official.length > 0, hasPublishedDeadline, officialLevel, basculeHit: extra.basculeHit, precedentDay: extra.precedentDay };
}

/** Locutions de lieu qui ne suivent pas « dans le <nom> ». */
const PLACE_PHRASE = Object.freeze({
  '01': "dans l'Ain", '02': "dans l'Aisne", '03': "dans l'Allier", '04': 'dans les Alpes-de-Haute-Provence', '05': 'dans les Hautes-Alpes',
  '06': 'dans les Alpes-Maritimes', '07': 'en Ardèche', '08': 'dans les Ardennes', '09': 'en Ariège', '10': "dans l'Aube", '11': "dans l'Aude",
  '12': "dans l'Aveyron", '13': 'dans les Bouches-du-Rhône', '16': 'en Charente', '17': 'en Charente-Maritime', '19': 'en Corrèze',
  '21': "en Côte-d'Or", '22': "dans les Côtes-d'Armor", '23': 'dans la Creuse', '24': 'en Dordogne', '26': 'dans la Drôme', '27': "dans l'Eure",
  '28': 'en Eure-et-Loir', '31': 'en Haute-Garonne', '33': 'en Gironde', '34': "dans l'Hérault", '35': 'en Ille-et-Vilaine', '36': "dans l'Indre",
  '37': 'en Indre-et-Loire', '38': "dans l'Isère", '40': 'dans les Landes', '42': 'dans la Loire', '43': 'en Haute-Loire', '44': 'en Loire-Atlantique',
  '45': 'dans le Loiret', '48': 'en Lozère', '50': 'dans la Manche', '51': 'dans la Marne', '52': 'en Haute-Marne', '53': 'en Mayenne',
  '54': 'en Meurthe-et-Moselle', '55': 'dans la Meuse', '57': 'en Moselle', '58': 'dans la Nièvre', '60': "dans l'Oise", '61': "dans l'Orne",
  '64': 'dans les Pyrénées-Atlantiques', '65': 'dans les Hautes-Pyrénées', '66': 'dans les Pyrénées-Orientales', '70': 'en Haute-Saône',
  '71': 'en Saône-et-Loire', '72': 'dans la Sarthe', '73': 'en Savoie', '74': 'en Haute-Savoie', '75': 'à Paris', '76': 'en Seine-Maritime',
  '77': 'en Seine-et-Marne', '78': 'dans les Yvelines', '79': 'dans les Deux-Sèvres', '80': 'dans la Somme', '85': 'en Vendée', '86': 'dans la Vienne',
  '87': 'en Haute-Vienne', '88': 'dans les Vosges', '89': "dans l'Yonne", '91': "dans l'Essonne", '92': 'dans les Hauts-de-Seine',
  '93': 'en Seine-Saint-Denis', '95': "dans le Val-d'Oise", '2A': 'en Corse-du-Sud', '2B': 'en Haute-Corse', '971': 'en Guadeloupe',
  '972': 'en Martinique', '973': 'en Guyane', '974': 'à La Réunion', '976': 'à Mayotte',
});

/**
 * Locution de lieu d'un département : « dans le Rhône », « en Gironde », « dans les Bouches-du-Rhône », « à Paris ».
 * @param {string} code
 * @param {Record<string, string>} names DEPT_NAMES
 */
export function inPlace(code, names) {
  const fixed = /** @type {Record<string, string>} */ (PLACE_PHRASE)[code];
  if (fixed) return fixed;
  return `dans le ${names[code] ?? code}`;
}

/**
 * Complément « de » d'un département, tiré de sa locution de lieu : « du Rhône », « de la Gironde », « de l'Ardèche », « des Landes »,
 * « de Paris ». Les départements en « en » sont tous féminins dans la table (« en Gironde » → « de la Gironde »).
 * @param {string} code
 * @param {Record<string, string>} names DEPT_NAMES
 */
export function ofPlace(code, names) {
  const at = inPlace(code, names);
  const m = /^(dans le |dans la |dans l'|dans les |en |à )(.+)$/.exec(at);
  if (!m) return `de ${names[code] ?? code}`;
  const [, prep, rest] = m;
  if (prep === 'dans le ') return `du ${rest}`;
  if (prep === 'dans la ') return `de la ${rest}`;
  if (prep === "dans l'") return `de l'${rest}`;
  if (prep === 'dans les ') return `des ${rest}`;
  if (prep === 'à ') return `de ${rest}`;
  return /^[AEIOUYÉÈÊÂÎÔ]/i.test(rest) ? `de l'${rest}` : `de la ${rest}`;
}
