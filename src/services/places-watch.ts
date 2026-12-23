// src/services/places-watch.ts : alerte de l'ordinateur quand une annonce nouvelle touche un lieu suivi (23/12/2026). Tout se passe dans le
// navigateur : le serveur ne reçoit ni les lieux ni l'abonnement. Contrepartie, dite à l'écran : il faut garder un onglet du site ouvert.
import type { OutlookResponse } from '../types/index.ts';
import { readMyPlaces, seenKey, targetsOf, threatsTo, type MyPlaces, type Threat } from './my-places.ts';

const KEY = 'fm.anticipation.lieux.alertes.v1';
export const WATCH_MS = 15 * 60_000;
const MAX_KEYS = 2000;

/** Annonces déjà signalées ; null : alertes éteintes. */
export function readWatch(): Set<string> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === 'string')) : null;
  } catch {
    return null;
  }
}
/** Faux si le navigateur refuse le stockage : sans mémoire, la même alerte reviendrait sans fin. */
export function saveWatch(keys: ReadonlySet<string> | null): boolean {
  try {
    if (keys === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify([...keys].slice(-MAX_KEYS)));
    return true;
  } catch {
    return false;
  }
}

/** Mérite de déranger : orange ou rouge, ou placé tout près du lieu ; jamais ce qui est en place depuis plus d'un mois. */
export const isUrgent = (t: Threat): boolean =>
  t.factor.level === 'orange' || t.factor.level === 'rouge' || (t.scope === 'proche' && t.factor.standing !== true);

export interface PlaceAlert { id: string; title: string; body: string }

/**
 * Une alerte par lieu, au plus : la plus grave des annonces nouvelles, et le nombre des autres. `known` garde ce qui a déjà été dit, y compris
 * ce qui a disparu : une source muette puis revenue ne redéclenche rien. Un niveau qui monte est nouveau, un niveau qui baisse non.
 */
export function newAlerts(data: MyPlaces, o: OutlookResponse, known: ReadonlySet<string>): { alerts: PlaceAlert[]; keys: Set<string> } {
  const keys = new Set(known);
  // Remis en fin de liste à chaque passage : la limite de taille n'efface que les plus anciennes clés, jamais un lieu encore suivi.
  const touch = (k: string): void => { keys.delete(k); keys.add(k); };
  const alerts: PlaceAlert[] = [];
  for (const target of targetsOf(data)) {
    // Lieu ajouté depuis la dernière lecture : ce qui le touche déjà vient d'être vu à l'écran.
    const isKnown = known.has(target.id);
    touch(target.id);
    const fresh: Threat[] = [];
    for (const t of threatsTo(target, o).filter(isUrgent)) {
      const key = seenKey(target.id, t);
      const wasRed = t.factor.level === 'orange' && known.has(`${target.id}|${t.factor.id}|rouge`);
      if (!known.has(key) && !wasRed) fresh.push(t);
      touch(key);
    }
    const first = fresh[0];
    if (!isKnown || !first) continue;
    const others = fresh.length - 1;
    alerts.push({ id: target.id, title: target.name, body: `${first.factor.title}${others > 0 ? `, et ${others} autre${others > 1 ? 's' : ''}` : ''} (${first.factor.source})` });
  }
  return { alerts, keys };
}

export interface WatchDeps {
  read: () => Promise<OutlookResponse>;
  notify: (a: PlaceAlert) => void;
  granted: () => boolean;
}

/** Un passage : ne lit rien si les alertes sont éteintes, refusées, ou sans lieu suivi. */
export async function watchOnce(deps: WatchDeps): Promise<number> {
  if (readWatch() === null || !deps.granted()) return 0;
  const data = readMyPlaces();
  if (data.places.length === 0) return 0;
  const o = await deps.read();
  // Relu après l'attente : un autre onglet a pu signaler, ou l'alerte être éteinte.
  const known = readWatch();
  if (known === null) return 0;
  const { alerts, keys } = newAlerts(data, o, known);
  if (!saveWatch(keys)) return 0;
  for (const a of alerts) deps.notify(a);
  return alerts.length;
}

export const notificationsSupported = (): boolean => typeof Notification !== 'undefined';

/** `tag` : deux onglets ouverts ne montrent qu'une alerte par lieu. */
export function showAlert(a: PlaceAlert): void {
  const n = new Notification(a.title, { body: a.body, tag: `fm-lieu-${a.id}`, icon: '/icon-192.png', lang: 'fr' });
  n.onclick = () => { window.focus(); n.close(); };
}

/** Minuterie ordinaire, non suspendue quand l'onglet est caché : c'est justement là que l'alerte sert. */
export function startPlacesWatch(read: () => Promise<OutlookResponse>): () => void {
  if (!notificationsSupported()) return () => undefined;
  const pass = (): void => {
    void watchOnce({ read, notify: showAlert, granted: () => Notification.permission === 'granted' })
      .catch((err: unknown) => { console.warn('[Mes lieux] alerte non vérifiée', err); });
  };
  const timer = setInterval(pass, WATCH_MS);
  pass();
  return () => clearInterval(timer);
}
