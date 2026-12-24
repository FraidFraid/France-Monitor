// src/services/open-waters.js : positions des navires d'Open Waters AIS (24/12/2026), à la place d'aisstream.io qui ferme le 31/12/2026.
// Module pur, commun au relais du serveur (ais-relay.js : veille des câbles, comptes par zone) et au navigateur (ais-connection.ts :
// navires de la carte). La carte lit le service DIRECTEMENT : AISHub, d'où vient la majorité des positions, autorise leur affichage
// crédité mais interdit de les retransmettre ; notre serveur n'en republie donc pas le flux.
// Sans compte, usage non commercial : 20 requêtes de zone par minute et par adresse, 100 degrés carrés au plus par requête.

export const OPEN_WATERS_URL = 'https://openwaters.io/ais/';
/** Crédit exigé sous la carte dès que des navires y figurent (ODbL, AISHub, mise en garde du service). */
export const SHIPS_ATTRIBUTION = 'Navires : <a href="https://openwaters.io/ais/" target="_blank" rel="noopener">Open Waters AIS</a> (ODbL), <a href="https://www.aishub.net/" target="_blank" rel="noopener">AISHub</a>, pas pour naviguer';
const API = 'https://ais.openwaters.io/v1/vessels';
/** Navires entendus depuis 15 min au plus : sans ce filtre, le service rend aussi les navires à quai vus il y a 7 jours. */
const MAX_AGE = '15m';

/** @typedef {[[number, number], [number, number]]} Box  [[sud, ouest], [nord, est]] */
/** @typedef {{ label: string, metro: boolean, box: Box }} Zone */

/** @type {readonly Zone[]} Métropole d'abord : la carte s'ouvre dessus. */
export const AIS_ZONES = [
  { label: 'Manche', metro: true, box: [[48.2, -6.0], [50.9, 2.4]] },
  { label: 'Atlantique', metro: true, box: [[42.0, -10.5], [48.9, -0.8]] },
  { label: 'golfe du Lion', metro: true, box: [[41.0, 1.8], [44.8, 8.2]] },
  { label: 'Corse', metro: true, box: [[41.0, 7.8], [43.8, 10.2]] },
  { label: 'Dunkerque-Calais', metro: true, box: [[50.9, 1.0], [51.4, 2.6]] },
  { label: 'Gironde', metro: true, box: [[44.5, -1.3], [45.4, -0.4]] },
  { label: 'Antilles', metro: false, box: [[14.0, -62.5], [19.5, -58.0]] },
  { label: 'Guyane', metro: false, box: [[2.0, -54.8], [6.0, -51.4]] },
  { label: 'La Réunion', metro: false, box: [[-21.6, 55.0], [-20.6, 56.1]] },
  { label: 'Mayotte', metro: false, box: [[-13.2, 44.7], [-12.4, 45.6]] },
  { label: 'Saint-Pierre-et-Miquelon', metro: false, box: [[46.6, -56.8], [47.4, -55.8]] },
  { label: 'Wallis-et-Futuna', metro: false, box: [[-14.6, -178.6], [-13.0, -175.8]] },
  { label: 'Tahiti et îles Sous-le-Vent', metro: false, box: [[-18.5, -153.0], [-15.5, -148.0]] },
  { label: 'Marquises', metro: false, box: [[-11.0, -141.5], [-7.5, -138.0]] },
  { label: 'Nouvelle-Calédonie', metro: false, box: [[-23.8, 157.5], [-17.6, 173.0]] },
];

/** @param {Box} box */
export function vesselsUrl([[south, west], [north, east]]) {
  return `${API}?bbox=${south},${west},${north},${east}&max_age=${MAX_AGE}`;
}

const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (/** @type {unknown} */ v) => (typeof v === 'string' ? v : '');

/**
 * Un navire du service → messages au format AIS déjà lu par l'application (données fixes, puis position). Une valeur absente reste
 * absente : une vitesse inconnue n'est jamais 0. Bouées, stations à terre et aéronefs écartés ; positions reprises d'aisstream.io
 * aussi, faute de licence publiée.
 * @param {any} feature
 * @returns {string[]}
 */
export function toAisMessages(feature) {
  const p = feature?.properties;
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  const seen = Date.parse(p?.seen ?? '');
  if (p?.kind !== 'vessel' || p.source === 'aisstream' || !p.mmsi || !Number.isFinite(seen) || num(lat) === undefined || num(lon) === undefined) return [];
  const meta = {
    MMSI: p.mmsi, ShipName: str(p.name), latitude: lat, longitude: lon,
    time_utc: `${new Date(seen).toISOString().slice(0, 19).replace('T', ' ')} +0000 UTC`,
  };
  const out = [];
  if (num(p.type) !== undefined || p.destination || num(p.length) !== undefined) {
    const eta = /^(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(str(p.eta));
    out.push({
      MetaData: meta, MessageType: 'ShipStaticData',
      Message: { ShipStaticData: {
        UserID: p.mmsi, Name: str(p.name), Type: num(p.type), Destination: str(p.destination), CallSign: p.callsign, ImoNumber: num(p.imo),
        MaximumStaticDraught: num(p.draught),
        Dimension: { A: num(p.to_bow), B: num(p.to_stern), C: num(p.to_port), D: num(p.to_starboard) },
        ...(eta ? { Eta: { Month: Number(eta[1]), Day: Number(eta[2]), Hour: Number(eta[3]), Minute: Number(eta[4]) } } : {}),
      } },
    });
  }
  // Classe A : seule à émettre un état de navigation.
  const type = num(p.nav_status) !== undefined ? 'PositionReport' : 'StandardClassBPositionReport';
  out.push({
    MetaData: meta, MessageType: type,
    Message: { [type]: {
      UserID: p.mmsi, Latitude: lat, Longitude: lon, Sog: num(p.sog), Cog: num(p.cog), TrueHeading: num(p.heading) ?? num(p.cog),
      NavigationalStatus: num(p.nav_status),
    } },
  });
  return out.map((m) => JSON.stringify(m));
}

/**
 * Réponse d'une zone → messages nouveaux et date de la position la plus récente. `known` (MMSI → dernière date vue) écarte une position
 * déjà lue : relue toutes les deux minutes, elle compterait pour un nouveau message du navire.
 * @param {any} body
 * @param {Map<string, string>} known
 * @returns {{ messages: string[], newest: number | null }}
 */
export function freshMessages(body, known) {
  if (!Array.isArray(body?.features)) throw new Error('réponse illisible');
  const messages = [];
  let newest = null;
  for (const f of body.features) {
    const list = toAisMessages(f);
    if (list.length === 0) continue;
    const { mmsi, seen } = f.properties;
    const at = Date.parse(seen);
    if (newest === null || at > newest) newest = at;
    if (known.get(String(mmsi)) === seen) continue;
    known.set(String(mmsi), seen);
    messages.push(...list);
  }
  if (known.size > 20_000) known.clear();
  return { messages, newest };
}
