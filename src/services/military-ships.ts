/**
 * military-ships.ts — Navires militaires français (Marine Nationale)
 *
 * Sources:
 *  1. Open Waters AIS (ais-connection.ts) → positions reçues par des antennes à terre
 *  2. Données statiques enrichies (navires connus de la Marine Nationale)
 *     avec position de référence au port d'attache
 *
 * L'AIS des navires militaires est souvent coupé. On affiche :
 *  - Les navires détectés en AIS live
 *  - La base statique au port d'attache quand aucun AIS récent n'est disponible
 */

import { getMmsiCountry } from '../utils/mmsi-country.ts';
import { isInFranceZone, getNearestPort, getFrenchMaritimeTerritory, type FrenchMaritimeTerritoryCode } from '../config/french-ports.ts';
import type { NavyMmsiVerification } from '../types/index.ts';
import { getFlagRisk } from '../config/risk-flags.ts';
import type { FlagRisk } from '../config/risk-flags.ts';
import {
    onAisMessage,
    getAisConnectionStatus,
    getAisLastMessageTs,
    type AisConnectionStatus,
} from './ais-connection.ts';

export { AIS_RELAY_URL } from './ais-connection.ts';

export type RiskLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

export interface MilitaryShip {
    id: string;
    name: string;
    type: string;          // Classe / type (Frégate, porte-avions, patrouilleur...)
    role: string;          // Rôle opérationnel
    mmsi?: string;         // MMSI AIS si connu
    lat: number;
    lon: number;
    speed?: number;        // nœuds
    heading?: number;      // degrés
    cog?: number;          // Course over ground (deg)
    navStatus?: number;    // AIS navigational status
    callSign?: string;     // Indicatif radio
    imoNumber?: number;    // IMO
    draught?: number;      // Tirant d'eau (m)
    dimensions?: {         // Dimensions (m)
        a?: number;
        b?: number;
        c?: number;
        d?: number;
        length?: number;
        width?: number;
    };
    eta?: {                // ETA déclarée (UTC)
        month?: number;
        day?: number;
        hour?: number;
        minute?: number;
    };
    port?: string;         // Port d'attache
    lastSeen?: number;     // timestamp
    isLive?: boolean;      // true si données AIS en temps réel
    shipType?: number;     // Code AIS type (70-79=cargo, 80-89=tanker, etc.)
    destination?: string;  // Destination déclarée
    country?: string;      // Flag emoji + country name from MMSI MID (e.g. "🇫🇷 France")
    trail?: Array<[number, number]>; // Dernières positions [lon, lat] (max 80 points)
    riskLevel?: RiskLevel;
    riskReasons?: string[];
    nearestPort?: { name: string; locode: string; distanceKm: number };
    maritimeTerritory?: { code: FrenchMaritimeTerritoryCode; name: string };
    flagRisk?: FlagRisk;
    /** Identification d'un bâtiment par son propre message AIS (type 35, MID français, nom de la liste) : jamais un contrôle de registre. */
    mmsiSource?: string;
    /** Première réception du message qui a permis l'identification (ms). */
    identifiedAt?: number;
}

// ─── Base statique de la Marine Nationale ───
// Bâtiments de surface et leur port base. Le MMSI est un candidat : il n'est reconnu en AIS que s'il est vérifié sur une source officielle
// publique (O12 : base MARS de l'UIT, defense.gouv.fr), jour et lien dans mmsiVerifiedAt et mmsiSource. La recherche publique de l'UIT
// (stations de navire) a répondu 403 à un GET honnête le 04/10/2026 : aucune entrée n'est vérifiée, la tâche A18 recontrôle en direct.
// Les sous-marins (SNLE, SNA) n'y figurent plus (O11) ; l'Île Longue reste un site de défense (config/military-bases-db.ts).
interface NavyEntry extends Omit<MilitaryShip, 'lat' | 'lon' | 'mmsiSource' | 'identifiedAt'> {
    homeLat: number;
    homeLon: number;
    /** « AAAA-MM-JJ » du contrôle sur la source officielle ; null : MMSI non vérifié, donc non reconnu. */
    mmsiVerifiedAt: NavyMmsiVerification['mmsiVerifiedAt'] | null;
    /** Lien de la source officielle consultée ; null tant que non vérifié. */
    mmsiSource: NavyMmsiVerification['mmsiSource'] | null;
}
const FRENCH_NAVY_SHIPS: NavyEntry[] = [
    // ─── Porte-avions ───
    { id: 'r91', name: 'Charles de Gaulle', type: 'Porte-avions', role: 'Aviation', mmsi: '227334000', port: 'Toulon', homeLat: 43.122, homeLon: 5.928, mmsiVerifiedAt: null, mmsiSource: null },

    // ─── Frégates de défense aérienne (FDA) ───
    { id: 'd620', name: 'Chevalier Paul', type: 'Frégate DA', role: 'Défense aérienne', mmsi: '227731000', port: 'Toulon', homeLat: 43.120, homeLon: 5.925, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd621', name: 'Forbin', type: 'Frégate DA', role: 'Défense aérienne', mmsi: '227732000', port: 'Toulon', homeLat: 43.119, homeLon: 5.926, mmsiVerifiedAt: null, mmsiSource: null },

    // ─── Frégates multi-missions (FREMM) ───
    { id: 'd650', name: 'Aquitaine', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227801000', port: 'Toulon', homeLat: 43.121, homeLon: 5.924, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd651', name: 'Provence', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227802000', port: 'Toulon', homeLat: 43.118, homeLon: 5.927, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd652', name: 'Languedoc', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227803000', port: 'Toulon', homeLat: 43.117, homeLon: 5.923, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd653', name: 'Auvergne', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227804000', port: 'Toulon', homeLat: 43.123, homeLon: 5.929, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd654', name: 'Bretagne', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227805000', port: 'Brest', homeLat: 48.375, homeLon: -4.495, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'd655', name: 'Normandie', type: 'FREMM', role: 'Frégate multi-missions', mmsi: '227806000', port: 'Brest', homeLat: 48.377, homeLon: -4.497, mmsiVerifiedAt: null, mmsiSource: null },

    // ─── Bâtiments de projection et de commandement (BPC) ───
    { id: 'l9011', name: 'Mistral', type: 'BPC', role: 'Projection amphibie', mmsi: '227301000', port: 'Toulon', homeLat: 43.116, homeLon: 5.921, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'l9012', name: 'Tonnerre', type: 'BPC', role: 'Projection amphibie', mmsi: '227302000', port: 'Toulon', homeLat: 43.115, homeLon: 5.920, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'l9013', name: 'Dixmude', type: 'BPC', role: 'Projection amphibie', mmsi: '227303000', port: 'Toulon', homeLat: 43.114, homeLon: 5.919, mmsiVerifiedAt: null, mmsiSource: null },

    // ─── Patrouilleurs / OPV ───
    { id: 'p680', name: 'Leopard', type: 'Patrouilleur', role: 'Surveillance maritime', mmsi: '227501000', port: 'Cherbourg', homeLat: 49.646, homeLon: -1.624, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'p689', name: 'Géranium', type: 'Patrouilleur outre-mer', role: 'Surveillance ZEE', mmsi: '227509000', port: 'Fort-de-France', homeLat: 14.598, homeLon: -61.079, mmsiVerifiedAt: null, mmsiSource: null },

    // ─── Bâtiment de soutien et d'assistance ───
    { id: 'a607', name: 'Marne', type: 'Ravitailleur', role: 'Soutien logistique', mmsi: '227201000', port: 'Toulon', homeLat: 43.126, homeLon: 5.932, mmsiVerifiedAt: null, mmsiSource: null },
    { id: 'a608', name: 'Somme', type: 'Ravitailleur', role: 'Soutien logistique', mmsi: '227202000', port: 'Brest', homeLat: 48.380, homeLon: -4.500, mmsiVerifiedAt: null, mmsiSource: null },
];

// Cache des positions live AIS - stocke TOUS les navires reçus (pas seulement Marine Nationale)
interface LivePosition {
    lat: number;
    lon: number;
    speed: number;
    heading: number;
    cog?: number;
    navStatus?: number;
    ts: number;
    name?: string;       // Nom du navire si disponible
    shipType?: number;   // Type AIS (cargo, tanker, etc.)
    destination?: string; // Destination du navire (port)
    isMilitary?: boolean; // Marqué true si MMSI dans FRENCH_NAVY_SHIPS
    country?: string;     // "🇫🇷 France" format
}
const livePositions = new Map<string, LivePosition>();
/** Navire affiché tant que sa position a moins de 20 min : le service rend celles de 15 min, l'outre-mer est relu toutes les 5 min. */
const SHIP_MAX_AGE_MS = 20 * 60_000;
interface TrailPoint {
    lon: number;
    lat: number;
    ts: number;
}

// Historique de positions par navire (max MAX_TRAIL_POINTS points)
const MAX_TRAIL_POINTS = 80;
const MAX_TRAIL_GAP_MS = 12 * 60 * 1000; // 12 min sans message → on casse le sillon
const HARD_TRAIL_JUMP_KM = 120; // téléportation évidente → on casse le sillon
const shipTrails = new Map<string, TrailPoint[]>(); // MMSI → [{ lon, lat, ts }, ...]
interface StaticAisData {
    name?: string;
    shipType?: number;
    destination?: string;
    callSign?: string;
    imoNumber?: number;
    draught?: number;
    dimensions?: {
        a?: number;
        b?: number;
        c?: number;
        d?: number;
        length?: number;
        width?: number;
    };
    eta?: {
        month?: number;
        day?: number;
        hour?: number;
        minute?: number;
    };
}
const staticByMmsi = new Map<string, StaticAisData>();
let lastStaticSample: { mmsi: string; staticReport: unknown } | null = null;
// Set de MMSI de la Marine Nationale pour marquage rapide
// Exported for sovereign whitelist filtering in App.ts
/** Source déclarée d'un bâtiment identifié par son propre message AIS (aucun registre n'a répondu : l'UIT a refusé l'accès, 403). */
export const AIS_SELF_SOURCE = 'message AIS du bâtiment';
/** MMSI français : MID 226, 227 ou 228. */
const FRENCH_MID = /^22[678]\d{6}$/;
const NAVY_AIS_SHIP_TYPE = 35; // type AIS « militaire »

/** Nom comparable : sans accents, majuscules, sans espaces ni ponctuation, préfixe « FS » ou « F » toléré. */
function navyNameKey(name: string): string {
    const k = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return k;
}
const NAVY_BY_NAME_KEY = new Map(FRENCH_NAVY_SHIPS.map(e => [navyNameKey(e.name), e]));

/** Entrée de la liste dont le nom (préfixe « FS » ou « F » toléré) est celui du message AIS ; sinon undefined. */
function matchNavyEntry(name: string): NavyEntry | undefined {
    const raw = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    const stripped = raw.replace(/^(FS|F)[\s.\-_]+/, '');
    return NAVY_BY_NAME_KEY.get(navyNameKey(stripped)) ?? NAVY_BY_NAME_KEY.get(navyNameKey(raw));
}

/**
 * Reconnaissance d'un bâtiment de la Marine nationale par son propre message AIS : type 35 (militaire), MMSI français (MID 226 à 228)
 * et nom d'une entrée de la liste. Pur : rend l'identifiant de l'entrée, sinon null.
 */
export function recognizeNavyByAis(input: { mmsi: string; shipType: number | undefined; name: string | undefined }): string | null {
    if (input.shipType !== NAVY_AIS_SHIP_TYPE || !FRENCH_MID.test(input.mmsi) || !input.name) return null;
    return matchNavyEntry(input.name)?.id ?? null;
}

/** MMSI identifiés en direct : MMSI → entrée, source et première réception. */
const aisIdentified = new Map<string, { entryId: string; firstSeen: number }>();

/**
 * Enregistre un bâtiment reconnu par son message AIS (type, MID, nom) dans NAVY_MMSI_SET ; rend vrai s'il est reconnu. La première
 * réception est gardée. Les MMSI vérifiés sur un registre public (mmsiVerifiedAt) y entrent d'emblée.
 */
export function registerAisNavyIdentity(mmsi: string, shipType: number | undefined, name: string | undefined, now: number = Date.now()): boolean {
    const entryId = recognizeNavyByAis({ mmsi, shipType, name });
    if (entryId === null) return false;
    if (!aisIdentified.has(mmsi)) aisIdentified.set(mmsi, { entryId, firstSeen: now });
    NAVY_MMSI_SET.add(mmsi);
    return true;
}

/** Remise à zéro des identifications en direct (tests). */
export function resetAisNavyIdentities(): void {
    aisIdentified.clear();
    NAVY_MMSI_SET.clear();
    for (const s of FRENCH_NAVY_SHIPS) if (s.mmsi && s.mmsiVerifiedAt !== null) NAVY_MMSI_SET.add(s.mmsi);
}

/** Entrée de la liste pour un MMSI reconnu : par registre vérifié, sinon par message AIS. */
function navyEntryForMmsi(mmsi: string): { entry: NavyEntry; source: string; at: number | undefined } | undefined {
    const verified = FRENCH_NAVY_SHIPS.find(e => e.mmsiVerifiedAt !== null && e.mmsi === mmsi);
    if (verified) return { entry: verified, source: verified.mmsiSource ?? 'registre public', at: undefined };
    const id = aisIdentified.get(mmsi);
    const entry = id ? FRENCH_NAVY_SHIPS.find(e => e.id === id.entryId) : undefined;
    return entry && id ? { entry, source: AIS_SELF_SOURCE, at: id.firstSeen } : undefined;
}

/** Seuls les MMSI vérifiés sur une source officielle publique (O12) ou identifiés par leur propre message AIS sont reconnus. */
export const NAVY_MMSI_SET = new Set<string>(
    FRENCH_NAVY_SHIPS.filter(s => s.mmsi && s.mmsiVerifiedAt !== null).map(s => s.mmsi!)
);

// Callback for first data arrival (allows App.ts to trigger immediate refresh)
let onFirstDataCallback: (() => void) | null = null;
let firstDataReceived = false;

/**
 * Register a callback to be called when the first AIS data arrives.
 * This allows App.ts to refresh the map immediately instead of waiting 60s.
 */
export function onFirstAisData(callback: () => void): void {
    onFirstDataCallback = callback;
    // If we already have data, call immediately
    if (firstDataReceived && livePositions.size > 0) {
        callback();
    }
}

const toNumber = (value: unknown): number | undefined => {
    if (value == null) return undefined;
    const num = Number(value);
    return Number.isFinite(num) ? num : undefined;
};

const toInt = (value: unknown): number | undefined => {
    const num = toNumber(value);
    return num == null ? undefined : Math.trunc(num);
};

const buildDimensions = (dimension: unknown): StaticAisData['dimensions'] | undefined => {
    const dim = dimension as { A?: unknown; B?: unknown; C?: unknown; D?: unknown } | undefined;
    const a = toNumber(dim?.A);
    const b = toNumber(dim?.B);
    const c = toNumber(dim?.C);
    const d = toNumber(dim?.D);
    if (a == null && b == null && c == null && d == null) return undefined;
    const length = a != null && b != null ? a + b : undefined;
    const width = c != null && d != null ? c + d : undefined;
    return { a, b, c, d, length, width };
};

const buildEta = (eta: unknown): StaticAisData['eta'] | undefined => {
    const e = eta as { Month?: unknown; Day?: unknown; Hour?: unknown; Minute?: unknown } | undefined;
    const month = toInt(e?.Month);
    const day = toInt(e?.Day);
    const hour = toInt(e?.Hour);
    const minute = toInt(e?.Minute);
    if (month == null && day == null && hour == null && minute == null) return undefined;
    return { month, day, hour, minute };
};

const normalizeShipName = (value: unknown): string | undefined => {
    if (value == null) return undefined;
    const name = String(value).replace(/\s+/g, ' ').trim();
    if (!name) return undefined;
    const upper = name.toUpperCase();
    if (upper === 'UNKNOWN' || upper === 'N/A' || upper === 'NOT AVAILABLE') return undefined;
    return name;
};

const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.asin(Math.sqrt(a));
};

function shouldBreakTrail(prev: LivePosition | undefined, nextLat: number, nextLon: number, nextSpeed: number, nowMs: number): boolean {
    if (!prev) return false;

    const elapsedMs = Math.max(0, nowMs - prev.ts);
    if (elapsedMs > MAX_TRAIL_GAP_MS) return true;

    const distKm = haversineKm(prev.lat, prev.lon, nextLat, nextLon);
    if (distKm > HARD_TRAIL_JUMP_KM) return true;

    const elapsedHours = elapsedMs / 3_600_000;
    const referenceSpeedKn = Math.max(prev.speed ?? 0, nextSpeed ?? 0, 8);
    const plausibleKm = (referenceSpeedKn * 1.852 * elapsedHours) + 3;
    return elapsedMs > 0 && distKm > Math.max(8, plausibleKm * 3);
}

/** « 2026-12-24 12:30:00 +0000 UTC » → ms ; null si illisible. */
function sentAt(meta: unknown): number | null {
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/.exec(String((meta as { time_utc?: unknown } | undefined)?.time_utc ?? ''));
    const at = m ? Date.parse(`${m[1]}T${m[2]}Z`) : NaN;
    return Number.isFinite(at) ? at : null;
}

// ─── Handler AIS messages (abonné via ais-connection.ts) ────────────────────

let _wsMessageCount = 0;

function _handleAisMessage(raw: string): void {
    _wsMessageCount++;
    if (_wsMessageCount === 1) {
        console.log('[AIS] 📡 Premier message reçu du relais');
    } else if (_wsMessageCount === 50) {
        console.log(`[AIS] 📡 50 messages reçus : ${livePositions.size} navires en cache`);
    }

    try {
        const msg = JSON.parse(raw) as Record<string, unknown>;

        if (msg.MessageType === 'Error' || msg.error || msg.Error) {
            console.error('[AIS] ❌ Erreur relais:', (msg as Record<string, unknown>).Error ?? msg.error ?? msg.message);
            return;
        }

        const posReport = (msg?.Message as Record<string, unknown> | undefined)?.PositionReport ?? (msg?.Message as Record<string, unknown> | undefined)?.StandardClassBPositionReport;
        const metaData = msg?.MetaData;
        const staticReport = (msg?.Message as Record<string, unknown> | undefined)?.ShipStaticData ?? (msg?.Message as Record<string, unknown> | undefined)?.StaticData;
        const mmsiRaw =
            (metaData as Record<string, unknown> | undefined)?.MMSI ??
            (posReport as Record<string, unknown> | undefined)?.UserID ??
            (posReport as Record<string, unknown> | undefined)?.MMSI ??
            (staticReport as Record<string, unknown> | undefined)?.UserID ??
            (staticReport as Record<string, unknown> | undefined)?.MMSI ??
            (staticReport as Record<string, unknown> | undefined)?.Mmsi ??
            ((staticReport as Record<string, unknown> | undefined)?.MetaData as Record<string, unknown> | undefined)?.MMSI ??
            '';
        const mmsi = String(mmsiRaw).trim();

        if (!mmsi) return;

        let isMilitary = NAVY_MMSI_SET.has(mmsi);
        const existing = livePositions.get(mmsi);
        const cachedStatic = staticByMmsi.get(mmsi);

        const shipNameRaw = (metaData as Record<string, unknown> | undefined)?.ShipName ?? (staticReport as Record<string, unknown> | undefined)?.Name ?? cachedStatic?.name ?? existing?.name;
        const shipName = normalizeShipName(shipNameRaw);
        const shipTypeRaw =
            (metaData as Record<string, unknown> | undefined)?.ShipType ??
            (staticReport as Record<string, unknown> | undefined)?.ShipType ??
            (staticReport as Record<string, unknown> | undefined)?.TypeOfShipAndCargoType ??
            (staticReport as Record<string, unknown> | undefined)?.Type ??
            cachedStatic?.shipType ??
            existing?.shipType;
        const shipTypeText = shipTypeRaw == null ? '' : String(shipTypeRaw).trim();
        const shipTypeParsed = shipTypeText ? Number.parseInt(shipTypeText.match(/\d+/)?.[0] ?? '', 10) : NaN;
        const shipType = Number.isFinite(shipTypeParsed) ? shipTypeParsed : undefined;
        if (!isMilitary && registerAisNavyIdentity(mmsi, shipType, shipName)) isMilitary = true;
        const rawDest = (metaData as Record<string, unknown> | undefined)?.Destination ?? (staticReport as Record<string, unknown> | undefined)?.Destination ?? cachedStatic?.destination ?? existing?.destination;
        const destination = rawDest != null ? String(rawDest).replace(/@/g, '').trim() || undefined : undefined;
        const callSign = (staticReport as Record<string, unknown> | undefined)?.CallSign ?? cachedStatic?.callSign;
        const imoNumberRaw = (staticReport as Record<string, unknown> | undefined)?.ImoNumber ?? cachedStatic?.imoNumber;
        const imoNumber = toInt(imoNumberRaw);
        const draught = toNumber((staticReport as Record<string, unknown> | undefined)?.MaximumStaticDraught ?? cachedStatic?.draught);
        const dimensions = (staticReport as Record<string, unknown> | undefined)?.Dimension ? buildDimensions((staticReport as Record<string, unknown>).Dimension) : cachedStatic?.dimensions;
        const eta = (staticReport as Record<string, unknown> | undefined)?.Eta ? buildEta((staticReport as Record<string, unknown>).Eta) : cachedStatic?.eta;

        if (staticReport) {
            lastStaticSample = { mmsi, staticReport };
            staticByMmsi.set(mmsi, {
                name: shipName ?? cachedStatic?.name,
                shipType,
                destination,
                callSign: callSign != null ? String(callSign).trim() : cachedStatic?.callSign,
                imoNumber,
                draught,
                dimensions,
                eta,
            });
        }

        if (posReport) {
            // Heure émise par le navire, jamais celle de la lecture ; une position plus ancienne que la connue est ignorée.
            const nowMs = Math.min(Date.now(), sentAt(metaData) ?? Date.now());
            if (existing && nowMs < existing.ts) return;
            const lat = toNumber(
                (posReport as Record<string, unknown>).Latitude ??
                (posReport as { latitude?: unknown }).latitude ??
                (metaData as Record<string, unknown> | undefined)?.latitude ??
                (metaData as Record<string, unknown> | undefined)?.Latitude
            );
            const lon = toNumber(
                (posReport as Record<string, unknown>).Longitude ??
                (posReport as { longitude?: unknown }).longitude ??
                (metaData as Record<string, unknown> | undefined)?.longitude ??
                (metaData as Record<string, unknown> | undefined)?.Longitude
            );
            const navStatus = toInt(
                (posReport as Record<string, unknown>).NavigationalStatus ??
                (posReport as { navigationStatus?: unknown }).navigationStatus ??
                (metaData as Record<string, unknown> | undefined)?.NavigationalStatus ??
                existing?.navStatus
            );
            const cog = toNumber(
                (posReport as Record<string, unknown>).Cog ??
                (posReport as Record<string, unknown>).CourseOverGround ??
                (metaData as Record<string, unknown> | undefined)?.Cog ??
                (metaData as Record<string, unknown> | undefined)?.CourseOverGround ??
                existing?.cog
            );
            const speed = toNumber(
                (posReport as Record<string, unknown>).Sog ??
                (posReport as Record<string, unknown>).SpeedOverGround ??
                (metaData as Record<string, unknown> | undefined)?.Sog ??
                (metaData as Record<string, unknown> | undefined)?.SpeedOverGround ??
                existing?.speed
            ) ?? 0;
            const heading = toNumber(
                (posReport as Record<string, unknown>).TrueHeading ??
                (posReport as Record<string, unknown>).CourseOverGround ??
                (metaData as Record<string, unknown> | undefined)?.TrueHeading ??
                (metaData as Record<string, unknown> | undefined)?.CourseOverGround ??
                existing?.heading
            ) ?? 0;

            if (lat == null || lon == null || lat > 90 || lat < -90 || lon > 180 || lon < -180) return;

            const isFirstShip = livePositions.size === 0;

            livePositions.set(mmsi, {
                lat,
                lon,
                speed,
                heading,
                cog,
                navStatus,
                ts: nowMs,
                name: shipName,
                shipType,
                destination,
                isMilitary,
                country: (() => { const c = getMmsiCountry(mmsi); return c ? `${c.iso2}|${c.name}` : undefined; })(),
            });

            // Historique de route
            let trail = shipTrails.get(mmsi) ?? [];
            const lastPt = trail[trail.length - 1];
            if (shouldBreakTrail(existing, lat, lon, speed, nowMs)) {
                trail = [];
            }
            // N'ajoute un point que si le navire a bougé (évite points dupliqués)
            if (!lastPt || trail.length === 0 || Math.abs(lastPt.lon - lon) > 0.0001 || Math.abs(lastPt.lat - lat) > 0.0001) {
                trail.push({ lon, lat, ts: nowMs });
                if (trail.length > MAX_TRAIL_POINTS) trail.shift();
                shipTrails.set(mmsi, trail);
            }

            // Trigger callback on first data arrival
            if (isFirstShip && !firstDataReceived) {
                firstDataReceived = true;
                if (onFirstDataCallback) {
                    // Small delay to let a few more ships arrive
                    setTimeout(() => {
                        onFirstDataCallback?.();
                    }, 500);
                }
            }
        } else if (staticReport) {
            // Static data can arrive without position; merge into cache if possible
            if (!existing) return;
            livePositions.set(mmsi, {
                ...existing,
                name: shipName,
                shipType,
                destination,
                isMilitary,
            });
        } else {
            return;
        }

    } catch { /* silencieux */ }
}

// Nettoyage périodique des entrées périmées (> 30 min) pour éviter la croissance mémoire
if (typeof window !== 'undefined') {
    const AIS_CACHE_TTL = 30 * 60 * 1000; // 30 minutes
    setInterval(() => {
        const cutoff = Date.now() - AIS_CACHE_TTL;
        for (const [mmsi, pos] of livePositions) {
            if (pos.ts < cutoff) {
                livePositions.delete(mmsi);
                staticByMmsi.delete(mmsi);
                shipTrails.delete(mmsi);
            }
        }
    }, 5 * 60 * 1000); // toutes les 5 minutes
}

// ─── Abonnement AIS messages ──────────────────────────────────────────────
// Le subscriber est enregistré au chargement du module.
// connectAis() doit être appelé par App.ts pour démarrer la lecture.
let _unsubscribeAis: (() => void) | null = null;

if (typeof window !== 'undefined') {
    _unsubscribeAis = onAisMessage(_handleAisMessage);
}

/** Détache le subscriber AIS (appelé lors du teardown de l'app). */
export function destroyMilitaryShips(): void {
    _unsubscribeAis?.();
    _unsubscribeAis = null;
}

/**
 * Retourne l'état de la lecture AIS.
 * Utile pour le debugging dans la console.
 */
export function getAisStatus(): { connected: boolean; shipCount: number; messageCount: number } {
    return {
        connected: getAisConnectionStatus() === 'connected',
        shipCount: livePositions.size,
        messageCount: _wsMessageCount,
    };
}

export function getAisConnectionState(): {
    connected: boolean;
    shipCount: number;
    franceShipCount: number;
    reconnectAttempts: number;
    lastMessageAt: number | null;
    status: AisConnectionStatus;
} {
    const lastTs = getAisLastMessageTs();
    return {
        connected: getAisConnectionStatus() === 'connected',
        shipCount: livePositions.size,
        franceShipCount: Array.from(livePositions.values()).filter(p => isInFranceZone(p.lat, p.lon)).length,
        reconnectAttempts: 0,
        lastMessageAt: lastTs > 0 ? lastTs : null,
        status: getAisConnectionStatus(),
    };
}

function computeRiskLevel(
    mmsi: string,
    pos: { shipType?: number; speed: number; country?: string },
    flagRisk: FlagRisk,
    nearestPort: ReturnType<typeof getNearestPort>
): { level: RiskLevel; reasons: string[] } {
    const reasons: string[] = [];
    let score = 0;

    if (flagRisk === 'sanctioned') { score += 40; reasons.push('Pavillon sanctionné OFAC'); }
    if (flagRisk === 'blacklist')  { score += 20; reasons.push('Pavillon liste noire Paris MOU'); }
    if (flagRisk === 'greylist')   { score += 10; reasons.push('Pavillon liste grise Paris MOU'); }

    const isCargo = pos.shipType != null && pos.shipType >= 70 && pos.shipType <= 89;
    if (isCargo && pos.speed > 22) { score += 15; reasons.push(`Vitesse anormale: ${pos.speed.toFixed(1)} kn`); }

    if (pos.shipType === 35 && !NAVY_MMSI_SET.has(mmsi)) {
        const country = pos.country?.split('|')[1] ?? 'Inconnu';
        if (country !== 'France') { score += 25; reasons.push(`Navire militaire étranger (${country})`); }
    }

    void nearestPort; // proximité des câbles : veille du serveur (api/_lib/cable-watch.js)

    if (score >= 40) return { level: 'critical', reasons };
    if (score >= 25) return { level: 'high', reasons };
    if (score >= 15) return { level: 'medium', reasons };
    if (score >= 5)  return { level: 'low', reasons };
    return { level: 'none', reasons };
}

// Exposer pour debug dans la console du navigateur
if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).aisDebug = {
        status: () => getAisStatus(),
        // reconnect removed — use connectAis() from ais-connection.ts
        ships: () => {
            const ships: Array<{ mmsi: string; lat: number; lon: number; name?: string; speed: number }> = [];
            for (const [mmsi, pos] of livePositions) {
                ships.push({ mmsi, lat: pos.lat, lon: pos.lon, name: pos.name, speed: pos.speed });
            }
            return ships.slice(0, 10);
        },
        allShips: () => {
            const ships: Array<{ mmsi: string; lat: number; lon: number; name?: string; speed: number }> = [];
            for (const [mmsi, pos] of livePositions) {
                ships.push({ mmsi, lat: pos.lat, lon: pos.lon, name: pos.name, speed: pos.speed });
            }
            return ships;
        },
        // Raw livePositions map for debugging
        rawCache: () => livePositions,
        cacheSize: () => livePositions.size,
        navySet: () => Array.from(NAVY_MMSI_SET),
        traffic: () => getAllLiveTraffic(),
        staticSample: () => lastStaticSample,
        staticFor: (mmsi: string) => staticByMmsi.get(mmsi),
        // Check first data callback state
        firstDataState: () => ({ firstDataReceived, hasCallback: !!onFirstDataCallback }),
    };
}

/**
 * Retourne la liste des navires militaires français avec positions.
 * Cherche dans TOUTES les données AIS reçues globalement (pas de restriction géographique).
 * Priorité : position AIS live → position de référence au port d'attache (après 20 min sans données).
 */
export function getMilitaryShips(): MilitaryShip[] {
    const now = Date.now();

    return FRENCH_NAVY_SHIPS.map(ship => {
        const aisMmsi = [...aisIdentified].find(([, v]) => v.entryId === ship.id)?.[0];
        const verifiedMmsi = ship.mmsiVerifiedAt !== null ? ship.mmsi : aisMmsi;
        const identity = verifiedMmsi ? navyEntryForMmsi(verifiedMmsi) : undefined;
        const live = verifiedMmsi ? livePositions.get(verifiedMmsi) : undefined;
        const isLive = live != null && (now - live.ts) < SHIP_MAX_AGE_MS;

        return {
            id: ship.id,
            name: ship.name,
            type: ship.type,
            role: ship.role,
            mmsi: verifiedMmsi,
            mmsiSource: identity?.source,
            identifiedAt: identity?.at,
            lat: isLive ? live!.lat : ship.homeLat,
            lon: isLive ? live!.lon : ship.homeLon,
            speed: isLive ? live!.speed : 0,
            heading: isLive ? live!.heading : 0,
            port: ship.port,
            lastSeen: isLive ? live!.ts : undefined,
            isLive,
        };
    });
}

/**
 * Retourne l'intégralité du trafic AIS reçu (tous navires, pas seulement Marine Nationale).
 * Utilisé pour la détection de menaces sur les câbles sous-marins.
 *
 * @param maxAgeMs - Age max des données en ms (défaut : 20 min). Les données plus anciennes sont exclues.
 * @returns Liste de tous les navires avec positions récentes
 */
export function getAllLiveTraffic(
    maxAgeMs: number = SHIP_MAX_AGE_MS,
    filterFrance = false,
    territoryCode?: FrenchMaritimeTerritoryCode
): MilitaryShip[] {
    const now = Date.now();
    const ships: MilitaryShip[] = [];

    for (const [mmsi, pos] of livePositions) {
        if ((now - pos.ts) > maxAgeMs) continue;
        if (filterFrance && !isInFranceZone(pos.lat, pos.lon, territoryCode)) continue;

        const staticData = staticByMmsi.get(mmsi);
        const navyIdentity = navyEntryForMmsi(mmsi);
        const navyShip = navyIdentity?.entry;
        const resolvedShipType = pos.shipType ?? staticData?.shipType;
        const resolvedName = normalizeShipName(pos.name) ?? normalizeShipName(staticData?.name);
        const resolvedDestination = pos.destination ?? staticData?.destination;
        const resolvedCallSign = staticData?.callSign != null ? String(staticData.callSign).trim() || undefined : undefined;
        const resolvedImoNumber = staticData?.imoNumber;
        const resolvedDraught = staticData?.draught;
        const resolvedDimensions = staticData?.dimensions;
        const resolvedEta = staticData?.eta;

        const countryIso2 = pos.country?.split('|')[0];
        const flagRisk = getFlagRisk(countryIso2);
        const nearestPort = getNearestPort(pos.lat, pos.lon);
        const maritimeTerritory = getFrenchMaritimeTerritory(pos.lat, pos.lon);
        const { level: riskLevel, reasons: riskReasons } = computeRiskLevel(mmsi, { ...pos, shipType: resolvedShipType }, flagRisk, nearestPort);

        const displayName = navyShip?.name ?? resolvedName ?? resolvedCallSign ?? `MMSI ${mmsi}`;

        ships.push({
            id: navyShip?.id ?? `ais-${mmsi}`,
            name: displayName,
            type: navyShip?.type ?? getShipTypeLabel(resolvedShipType),
            role: navyShip?.role ?? 'Civil/Inconnu',
            mmsi,
            lat: pos.lat,
            lon: pos.lon,
            speed: pos.speed,
            heading: pos.heading,
            cog: pos.cog,
            navStatus: pos.navStatus,
            callSign: resolvedCallSign,
            imoNumber: resolvedImoNumber,
            draught: resolvedDraught,
            dimensions: resolvedDimensions,
            eta: resolvedEta,
            port: navyShip?.port,
            mmsiSource: navyIdentity?.source,
            identifiedAt: navyIdentity?.at,
            lastSeen: pos.ts,
            isLive: true,
            shipType: resolvedShipType,
            destination: resolvedDestination,
            country: pos.country,
            trail: shipTrails.get(mmsi)?.map((p) => [p.lon, p.lat] as [number, number]),
            riskLevel,
            riskReasons,
            nearestPort: nearestPort ? { name: nearestPort.port.name, locode: nearestPort.port.locode, distanceKm: nearestPort.distanceKm } : undefined,
            maritimeTerritory: maritimeTerritory ? { code: maritimeTerritory.code, name: maritimeTerritory.name } : undefined,
            flagRisk,
        });
    }

    return ships;
}

/**
 * Convertit le code type AIS en label lisible
 */
function getShipTypeLabel(shipType?: number): string {
    if (shipType == null) return 'Inconnu';

    // Codes AIS standards (simplifié)
    if (shipType >= 70 && shipType <= 79) return 'Cargo';
    if (shipType >= 80 && shipType <= 89) return 'Tanker';
    if (shipType >= 60 && shipType <= 69) return 'Passagers';
    if (shipType >= 40 && shipType <= 49) return 'Pêche';
    if (shipType >= 50 && shipType <= 59) return 'Plaisance';
    if (shipType >= 30 && shipType <= 39) return 'Remorqueur/Spécial';
    if (shipType >= 20 && shipType <= 29) return 'Wing in Ground';
    if (shipType === 35) return 'Militaire';
    if (shipType === 55) return 'Police/SAR';

    return `Type ${shipType}`;
}
