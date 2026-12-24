/**
 * ais-anomalies.ts — Détection d'anomalies AIS.
 *
 * Détecte :
 *  - Rendezvous suspect : deux navires (dont un à risque élevé) < 2 km hors port, vus à moins de 2 min d'écart
 *
 * « Silence radio » retiré le 24/12/2026 : les positions viennent d'antennes de bénévoles, un navire qui disparaît est d'abord un
 * navire hors de portée. Une absence n'est pas un événement (V1).
 *
 * Bâtiments de la Marine nationale jamais retenus (revue finale I1) : reconnus par un registre public ou leur propre message
 * (NAVY_MMSI_SET), ou sous pavillon français de type AIS 35 ou nommés « FRENCH WARSHIP » (isFrenchWarship, même règle que la
 * veille des câbles). Un bâtiment de guerre qui coupe son AIS est un usage courant, pas un signal (V1 : une absence n'est pas un
 * événement) ; un ravitaillement à la mer n'est pas un rendez-vous suspect ; et suivre l'heure où un bâtiment nommé se tait irait
 * contre la discrétion d'O10 et O11. Aucune anomalie, donc jamais de situation « Anomalie maritime » ni de plafond du score.
 *
 * Détecteur stateful — appeler à chaque cycle de polling AIS avec getAllLiveTraffic().
 *
 * Convention coordonnées : [lng, lat] (GeoJSON, cohérent avec le reste du projet).
 * Convention timestamps   : milliseconds Unix (Date.now()).
 */

import { NAVY_MMSI_SET, type MilitaryShip } from './military-ships.ts';
import { isFrenchWarship } from './french-warship.js';
import { FRENCH_PORTS } from '../config/french-ports.ts';
import type { AisAnomaly } from '../types/index.ts';

// ─── Seuils ──────────────────────────────────────────────────────────────────

const RENDEZVOUS_DIST_KM   = 2;               // Distance max rendezvous (km)
const RENDEZVOUS_MIN_SPEED = 1;               // Vitesse min des deux navires (kts)
const RENDEZVOUS_COOLDOWN_MS = 30 * 60 * 1000; // 30 min entre deux alertes pour la même paire
/** Écart maximal entre les deux positions comparées : elles ont jusqu'à 20 min, deux navires passés au même endroit à 15 min d'écart ne se sont pas rencontrés. */
const RENDEZVOUS_SYNC_MS = 2 * 60 * 1000;

// ─── State interne ──────────────────────────────────────────────────────────

/** Cooldowns actifs pour les paires de rendezvous : clé → timestamp d'expiry. */
const rendezvousCooldowns = new Map<string, number>();
/** MMSI vus comme bâtiment de la Marine nationale (type 35 ou nom « FRENCH WARSHIP » sous pavillon français). */
const navySeen = new Set<string>();

/** Bâtiment de la Marine nationale : registre public ou propre message AIS (NAVY_MMSI_SET), sinon règle FX2 (isFrenchWarship). */
function isNavy(mmsi: string): boolean {
    return NAVY_MMSI_SET.has(mmsi) || navySeen.has(mmsi);
}

// ─── Utilitaires ─────────────────────────────────────────────────────────────

/** Distance haversine en kilomètres entre deux points [lng, lat]. */
function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.asin(Math.sqrt(a));
}

/** Retourne true si le point est dans le rayon d'un port français. */
function isNearFrenchPort(lat: number, lon: number): boolean {
    for (const port of FRENCH_PORTS) {
        if (haversineKm(lon, lat, port.lon, port.lat) <= port.radiusKm) return true;
    }
    return false;
}

// ─── API publique ─────────────────────────────────────────────────────────────

/**
 * Détecte les anomalies AIS dans la liste courante de navires.
 * Appeler à chaque cycle de polling (tous les 5s dans App.ts).
 *
 * @param ships  Résultat de getAllLiveTraffic() — liste des navires AIS actifs
 * @returns      Anomalies à signaler (nouvelles uniquement, dédupliquées)
 */
export function detectAisAnomalies(ships: MilitaryShip[]): AisAnomaly[] {
    const nowMs = Date.now();
    const nowSec = Math.round(nowMs / 1000);
    const anomalies: AisAnomaly[] = [];

    // Purge cooldowns rendezvous expirés
    for (const [key, expiry] of rendezvousCooldowns) {
        if (nowMs > expiry) rendezvousCooldowns.delete(key);
    }

    for (const ship of ships) {
        if (ship.mmsi && isFrenchWarship({ mmsi: ship.mmsi, name: ship.name, typeCode: ship.shipType ?? null })) navySeen.add(ship.mmsi);
    }

    // ── Rendezvous suspects (navire à risque élevé ; aucune paire qui compte un bâtiment de la Marine nationale) ──
    const watchedShips = ships.filter(s =>
        s.mmsi && !isNavy(s.mmsi) && (s.riskLevel === 'high' || s.riskLevel === 'critical')
    );

    for (const watched of watchedShips) {
        if (!watched.mmsi) continue;
        if ((watched.speed ?? 0) < RENDEZVOUS_MIN_SPEED) continue;
        if (isNearFrenchPort(watched.lat, watched.lon)) continue;

        for (const other of ships) {
            if (!other.mmsi || other.mmsi === watched.mmsi) continue;
            if (isNavy(other.mmsi)) continue;
            if ((other.speed ?? 0) < RENDEZVOUS_MIN_SPEED) continue;
            if (isNearFrenchPort(other.lat, other.lon)) continue;

            if (Math.abs((watched.lastSeen ?? nowMs) - (other.lastSeen ?? nowMs)) > RENDEZVOUS_SYNC_MS) continue;

            const distKm = haversineKm(watched.lon, watched.lat, other.lon, other.lat);
            if (distKm >= RENDEZVOUS_DIST_KM) continue;

            // Clé lexicographique pour éviter les doublons A-B / B-A
            const key = [watched.mmsi, other.mmsi].sort().join('-');
            const cooldownExpiry = rendezvousCooldowns.get(key) ?? 0;
            if (nowMs < cooldownExpiry) continue;

            rendezvousCooldowns.set(key, nowMs + RENDEZVOUS_COOLDOWN_MS);
            const centLon = (watched.lon + other.lon) / 2;
            const centLat = (watched.lat + other.lat) / 2;
            const idx = anomalies.length;
            anomalies.push({
                id: `rendez-${key}-${nowSec}-${idx}`,
                type: 'rendezvous',
                severity: 'medium',
                position: [centLon, centLat],
                timestamp: nowMs,
                mmsis: [watched.mmsi, other.mmsi],
                description: `Rendezvous suspect · ${distKm.toFixed(1)} km · ${watched.name ?? watched.mmsi} / ${other.name ?? other.mmsi}`,
            });
        }
    }

    return anomalies;
}

/** Remet à zéro l'état interne (utile pour les tests ou un restart de session). */
export function clearAisAnomalyState(): void {
    rendezvousCooldowns.clear();
    navySeen.clear();
}
