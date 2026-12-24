// api/_lib/government-directory.js : composition du Gouvernement d'après l'annuaire officiel (24/12/2026).
//
// Source : annuaire de l'administration, DILA (service-public.gouv.fr). Une fiche par ministère ou ministre délégué, avec la
// personne en poste. L'ancienne lecture (décret sur Légifrance) était refusée : la liste restait figée à 11 noms.
// Une personne qui tient deux portefeuilles n'apparaît qu'une fois. Le Président n'est pas dans cet annuaire.

import { cachedSource, fetchStrictJson } from './health-http.js';

const DATASET = 'https://api-lannuaire.service-public.gouv.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records';
const WHERE = 'startswith(nom,"Minist") or startswith(nom,"Premi") or startswith(nom,"Secrétaire d\'État") or startswith(nom,"Secrétariat d\'État")';
const FIELDS = 'id,nom,affectation_personne,site_internet,telephone,url_service_public,date_modification_datetime';
const PAGE_SIZE = 100;

export const DIRECTORY_URL = `${DATASET}?${new URLSearchParams({ where: WHERE, select: FIELDS, limit: String(PAGE_SIZE) })}`;

/** En dessous, la réponse est jugée incomplète : la dernière liste connue est gardée. */
const MIN_MEMBERS = 15;
const TTL_SEC = 6 * 3_600;
const STALE_SEC = 14 * 86_400;

const OFFICE = /^(ministère|ministre|premi(er|ère) ministre$|secrétaire d['’]état|secrétariat d['’]état)/i;
const HOLDER = /^(ministre|premi(er|ère) ministre|garde des sceaux|secrétaire d['’]état)/i;

/** @param {unknown} value @returns {any[]} */
function list(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** @param {unknown} value */
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
/** @param {string} value */
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);
/** « LE HÉNANFF » → « Le Hénanff ». @param {string} value */
const nameCase = (value) => value.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, before, letter) => before + letter.toUpperCase());

/** @param {string} value */
export function personKey(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Titre de la personne : « Ministère des Transports » → « Ministre des Transports ». @param {string} office @param {string} role */
function fullTitle(office, role) {
  if (/^premi/i.test(office)) return capitalize(office);
  if (/^garde des sceaux/i.test(role)) return 'Garde des Sceaux, ministre de la Justice';
  return office.replace(/^Ministère/i, 'Ministre').replace(/^Secrétariat d['’]État/i, 'Secrétaire d’État').replace(/auprés/g, 'auprès');
}

/** Libellé court : le portefeuille, suivi du rang pour un ministre délégué. @param {string} title */
function shortTitle(title) {
  if (/^premi/i.test(title)) return title;
  if (/porte-parole/i.test(title)) return 'Porte-parole du Gouvernement';
  if (/^garde des sceaux/i.test(title)) return 'Justice';
  const rank = /^(ministre déléguée?|secrétaire d['’]état)/i.exec(title)?.[0].toLowerCase();
  const charge = /chargée? (?:de la |de l['’]|des |du |de )(.+)$/i.exec(title)?.[1];
  const scope = charge
    ?? title.replace(/^.*?(?:de la |de l['’]|des |du )(?:ministre (?:de la |de l['’]|des |du ))?/i, '').split(',')[0];
  const short = capitalize(scope.replace(/ et (?:de la |de l['’]|des |du )/gi, ' et ').replace(/, (?:de la |de l['’]|des |du )/gi, ', '));
  return rank ? `${short} · ${rank}` : short;
}

/** Rang d'affichage : Premier ministre, ministres, puis ministres délégués et secrétaires d'État. @param {string} title */
function rankOf(title) {
  if (/^premi/i.test(title)) return 0;
  return /^(ministre délégué|secrétaire d['’]état)/i.test(title) ? 2 : 1;
}

/**
 * Membres du Gouvernement d'après les fiches de l'annuaire. Lève si la liste est manifestement incomplète.
 * @param {any} payload
 */
export function parseGovernment(payload) {
  const records = Array.isArray(payload?.results) ? payload.results : [];
  if (Number(payload?.total_count) > records.length) throw new Error('annuaire : réponse tronquée');
  /** @type {Map<string, any>} */
  const members = new Map();
  const offices = records
    .filter((/** @type {any} */ r) => OFFICE.test(clean(r?.nom)))
    .map((/** @type {any} */ r) => ({ record: r, office: clean(r.nom) }))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => rankOf(a.office) - rankOf(b.office));

  for (const { record, office } of offices) {
    const holder = list(record.affectation_personne).find((a) => HOLDER.test(clean(a?.fonction)));
    const prenom = clean(holder?.personne?.prenom);
    const nom = nameCase(clean(holder?.personne?.nom));
    if (!prenom || !nom) continue; // poste vacant
    const titre = fullTitle(office, clean(holder.fonction));
    const titreShort = shortTitle(titre);
    const updatedAt = typeof record.date_modification_datetime === 'string' ? record.date_modification_datetime : undefined;
    const id = personKey(`${prenom} ${nom}`);
    const known = members.get(id);
    if (known) {
      known.titre += ` ; ${titre}`;
      known.titreShort += ` ; ${titreShort}`;
      if (updatedAt && (!known.sourceUpdatedAt || updatedAt > known.sourceUpdatedAt)) known.sourceUpdatedAt = updatedAt;
      continue;
    }
    const page = clean(record.url_service_public) || undefined;
    members.set(id, {
      id,
      prenom,
      nom,
      titre,
      titreShort,
      ...(rankOf(titre) === 0 ? { isPM: true } : {}),
      siteMinistere: clean(list(record.site_internet)[0]?.valeur) || undefined,
      officePhone: clean(list(record.telephone)[0]?.valeur) || undefined,
      servicePublicUrl: page,
      sourceLabel: 'Annuaire officiel (service-public.gouv.fr)',
      sourceUrl: page,
      sourceUpdatedAt: updatedAt,
      sourceChain: [{ label: 'service-public.gouv.fr', url: page, kind: 'official', updatedAt }],
      verificationStatus: 'official-directory',
      sourceKind: 'official',
      identityConfidence: 'high',
    });
  }

  const result = [...members.values()].sort((a, b) => rankOf(a.titre) - rankOf(b.titre) || a.titreShort.localeCompare(b.titreShort, 'fr'));
  if (result.filter((m) => m.isPM).length !== 1) throw new Error('annuaire : Premier ministre absent ou en double');
  if (result.length < MIN_MEMBERS) throw new Error(`annuaire : ${result.length} membres seulement`);
  return result;
}

/** Composition en cours, relue toutes les 6 h ; la dernière liste valable sert jusqu'à 14 jours si l'annuaire ne répond pas. */
export function loadGovernment() {
  return cachedSource('gov:composition', { ttlSec: TTL_SEC, staleSec: STALE_SEC, waitMs: 12_000 }, async () =>
    parseGovernment(await fetchStrictJson(DIRECTORY_URL, { timeoutMs: 10_000 })));
}
