/**
 * ais-connection.ts : navires de la carte (24/12/2026), lus par le navigateur chez Open Waters AIS, à la place du WebSocket de notre
 * relais (aisstream.io ferme le 31/12/2026). Une zone à la fois : la métropole toutes les 2 min, l'outre-mer toutes les 5 min ; rien
 * tant que l'onglet est caché. Messages remis aux abonnés au format AIS déjà lu par military-ships.ts.
 *
 * États : connecting (première lecture), connected, stale (aucune lecture réussie depuis 5 min), disconnected.
 */
import { AIS_ZONES, freshMessages, vesselsUrl } from './open-waters.js';

export type AisConnectionStatus = 'connecting' | 'connected' | 'stale' | 'disconnected';

/**
 * Adresse du relevé du serveur (comptes du panneau maritime) ; son absence retire aussi la couche maritime.
 * Dev : ws://localhost:8090 par défaut ; prod : VITE_AIS_RELAY_URL. Le préfixe ws(s) vient de l'ancien relais (maritimeSnapshotUrl le convertit).
 */
export const AIS_RELAY_URL: string | null =
  import.meta.env.VITE_AIS_RELAY_URL ||
  (import.meta.env.DEV ? 'ws://localhost:8090' : null);

export const METRO_EVERY_MS = 2 * 60_000;
export const OVERSEAS_EVERY_MS = 5 * 60_000;
/** Au plus 15 lectures de zone par minute (le service en admet 20 par adresse). */
export const GAP_MS = 4_000;
const STALE_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;

let requested = false;
let lastMessageTs = 0;
let lastOkTs = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
const nextAt = AIS_ZONES.map(() => 0);
const known = new Map<string, string>();
const subscribers = new Set<(raw: string) => void>();

/** État courant : jugé sur la dernière lecture réussie, pas sur une connexion. */
export function getAisConnectionStatus(now: number = Date.now()): AisConnectionStatus {
  if (!running) return 'disconnected';
  if (lastOkTs === 0) return 'connecting';
  return now - lastOkTs > STALE_MS ? 'stale' : 'connected';
}

/** Vrai dès que les navires ont été demandés (couche maritime ou Défense allumée au moins une fois). */
export function isAisRequested(): boolean {
  return requested;
}

/** Date (ms) de la position la plus récente reçue, telle que le navire l'a émise. */
export function getAisLastMessageTs(): number {
  return lastMessageTs;
}

/** S'abonne aux messages AIS ; rend la fonction de désabonnement. */
export function onAisMessage(handler: (raw: string) => void): () => void {
  subscribers.add(handler);
  return () => subscribers.delete(handler);
}

async function readNext(): Promise<void> {
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = Date.now();
  // Première zone échue dans l'ordre de la liste : la métropole passe toujours avant l'outre-mer.
  const i = nextAt.findIndex((at) => at <= now);
  if (i < 0) return;
  const zone = AIS_ZONES[i]!;
  nextAt[i] = now + (zone.metro ? METRO_EVERY_MS : OVERSEAS_EVERY_MS);
  try {
    const r = await fetch(vesselsUrl(zone.box), { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
    if (r.status === 429) {
      const wait = Math.max(60_000, Number(r.headers.get('retry-after')) * 1000 || 0);
      nextAt.forEach((at, k) => { nextAt[k] = Math.max(at, now + wait); });
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { messages, newest } = freshMessages(await r.json(), known);
    lastOkTs = Date.now();
    if (newest !== null) lastMessageTs = Math.max(lastMessageTs, newest);
    for (const raw of messages) {
      for (const sub of subscribers) {
        try { sub(raw); } catch { /* un abonné en erreur ne prive pas les autres */ }
      }
    }
  } catch (err) {
    console.warn(`[AIS] ${zone.label} : lecture en échec`, err);
  }
}

/** Démarre la lecture. Sans effet si elle tourne déjà. */
export function connectAis(): void {
  requested = true;
  if (!AIS_RELAY_URL || running) return;
  running = true;
  const loop = async (): Promise<void> => {
    await readNext();
    if (running) timer = setTimeout(() => { void loop(); }, GAP_MS);
  };
  void loop();
}

/** Arrête la lecture ; les zones seront toutes relues à la reprise. */
export function disconnectAis(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  running = false;
  lastOkTs = 0;
  nextAt.fill(0);
}
