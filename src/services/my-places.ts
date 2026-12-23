// src/services/my-places.ts : « Mes sites, mes trajets » (23/12/2026). Adresses et itinéraires gardés dans ce navigateur seulement ; seule
// l'adresse tapée, puis les deux bouts d'un trajet, partent à la Géoplateforme (IGN) pour être placés. Le croisement avec les annonces
// se fait ici : le serveur de France Monitor ne reçoit jamais ces lieux.
import type { OutlookFactor, OutlookResponse } from '../types/index.ts';
import { FLOOD_KM, ROAD_KM, kmToLine } from './proximity.js';
import type { DepartementIndex } from './departement-lookup.ts';

export const GEOCODE_URL = 'https://data.geopf.fr/geocodage/search';
export const ROUTE_URL = 'https://data.geopf.fr/navigation/itineraire';
export const MAX_PLACES = 20;
export const MAX_TRIPS = 10;
/** Distance à l'itinéraire (tracé allégé à un point tous les 400 m environ). */
export const TRIP_KM = 1;
const KEY = 'fm.anticipation.lieux.v1';
const SEEN_KEY = 'fm.anticipation.lieux.vus.v1';
const TIMEOUT_MS = 12_000;

export interface MyPlace { id: string; name: string; address: string; lon: number; lat: number; dept: string }
export interface MyTrip { id: string; from: string; to: string; km: number; line: number[][]; depts: string[] }
export interface MyPlaces { places: MyPlace[]; trips: MyTrip[] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isPair = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const isPlace = (v: unknown): v is MyPlace => isRecord(v) && ['id', 'name', 'address', 'dept'].every((k) => typeof v[k] === 'string') && Number.isFinite(v.lon) && Number.isFinite(v.lat);
const isTrip = (v: unknown): v is MyTrip => isRecord(v) && ['id', 'from', 'to'].every((k) => typeof v[k] === 'string') && Number.isFinite(v.km)
  && Array.isArray(v.line) && v.line.length > 1 && v.line.every(isPair) && Array.isArray(v.depts) && v.depts.every((d) => typeof d === 'string');

export function readMyPlaces(): MyPlaces {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isRecord(raw)) return { places: [], trips: [] };
    const places = Array.isArray(raw.places) ? raw.places.filter(isPlace).slice(0, MAX_PLACES) : [];
    const known = new Set(places.map((p) => p.id));
    return { places, trips: (Array.isArray(raw.trips) ? raw.trips.filter(isTrip) : []).filter((t) => known.has(t.from) && known.has(t.to)).slice(0, MAX_TRIPS) };
  } catch {
    return { places: [], trips: [] };
  }
}

/** Faux si le navigateur refuse le stockage : le lieu vaut alors pour cette visite. */
export function saveMyPlaces(v: MyPlaces): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; }
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`Géoplateforme : HTTP ${res.status}`);
  return res.json();
}

/** Lieu d'une adresse ; null si l'IGN n'en reconnaît aucune avec assez de certitude. */
export async function locate(address: string, fetchImpl: typeof fetch = fetch): Promise<Omit<MyPlace, 'id' | 'name'> | null> {
  const body = await getJson(`${GEOCODE_URL}?${new URLSearchParams({ q: address.slice(0, 200), limit: '1' })}`, fetchImpl);
  const f: unknown = isRecord(body) && Array.isArray(body.features) ? body.features[0] : null;
  if (!isRecord(f) || !isRecord(f.properties) || !isRecord(f.geometry) || !isPair(f.geometry.coordinates)) return null;
  const { label, score, depcode, citycode } = f.properties;
  if (typeof label !== 'string' || typeof score !== 'number' || score < 0.5) return null;
  const insee = typeof citycode === 'string' ? citycode : '';
  const dept = typeof depcode === 'string' ? depcode : insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2);
  return { address: label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], dept };
}

/** Trajet en voiture le plus rapide (IGN), allégé ; il ignore les coupures du jour. */
export async function routeBetween(a: MyPlace, b: MyPlace, index: DepartementIndex | null, fetchImpl: typeof fetch = fetch): Promise<Omit<MyTrip, 'id'> | null> {
  const q = new URLSearchParams({ resource: 'bdtopo-osrm', start: `${a.lon},${a.lat}`, end: `${b.lon},${b.lat}`, profile: 'car', optimization: 'fastest', geometryFormat: 'geojson', getSteps: 'false', distanceUnit: 'kilometer' });
  const body = await getJson(`${ROUTE_URL}?${q}`, fetchImpl);
  if (!isRecord(body) || !isRecord(body.geometry) || !Array.isArray(body.geometry.coordinates) || typeof body.distance !== 'number') return null;
  const all = body.geometry.coordinates.filter(isPair);
  if (all.length < 2) return null;
  const line: number[][] = [];
  for (const [i, p] of all.entries()) {
    const last = line.at(-1);
    if (!last || i === all.length - 1 || kmToLine(p[0], p[1], [last]) >= 0.4) line.push([Number(p[0].toFixed(4)), Number(p[1].toFixed(4))]);
  }
  const depts = new Set([a.dept, b.dept]);
  if (index) for (let i = 0; i < line.length; i += 5) { const d = index.at(line[i][0], line[i][1]); if (d) depts.add(d.code); }
  return { from: a.id, to: b.id, km: Math.round(body.distance), line, depts: [...depts] };
}

export interface Target { id: string; name: string; sub: string; line: number[][]; depts: string[] }

/** Sites, puis trajets, sous la forme que lit threatsTo. */
export function targetsOf(data: MyPlaces): Target[] {
  const nameOf = (id: string): string => data.places.find((p) => p.id === id)?.name ?? '';
  return [
    ...data.places.map((p) => ({ id: p.id, name: p.name, sub: p.address, line: [[p.lon, p.lat]], depts: [p.dept] })),
    ...data.trips.map((t) => ({ id: t.id, name: `${nameOf(t.from)} \u2192 ${nameOf(t.to)}`, sub: `trajet, ${t.km}\u00a0km`, line: t.line, depts: t.depts })),
  ];
}

export interface Threat {
  factor: OutlookFactor;
  /** Distance si l'annonce est placée ; null : elle vaut pour tout le département, la région ou le pays. */
  km: number | null;
  scope: 'proche' | 'departement' | 'region' | 'pays';
}

const RANK = { rouge: 3, orange: 2, jaune: 1 } as const;
/** Plus grave d'abord, puis le plus près, puis le moins large. */
const weight = (t: Threat): number => (t.factor.level ? RANK[t.factor.level] * 100 : 0) + (t.scope === 'proche' ? 50 - (t.km ?? 0) : t.scope === 'departement' ? 20 : 0) - (t.factor.standing ? 60 : 0);

/** Annonces qui touchent un lieu (`line` d'un seul point) ou un trajet. Une annonce placée ne compte que si elle est vraiment à côté. */
export function threatsTo(target: { line: number[][]; depts: readonly string[] }, o: OutlookResponse): Threat[] {
  const trip = target.line.length > 1;
  const out: Threat[] = [];
  for (const factor of o.factors) {
    if (factor.dept.length === 0) {
      if (factor.level) out.push({ factor, km: null, scope: 'pays' });
    } else if (factor.geo && factor.geo.length > 0) {
      // Distance entre deux lignes : du plus court des sommets de l'une à l'autre, dans les deux sens.
      const km = Math.min(...factor.geo.map((g) => Math.min(...target.line.map(([x, y]) => kmToLine(x, y, g)), ...(trip ? g.map(([x, y]) => kmToLine(x, y, target.line)) : []))));
      if (km <= (trip ? TRIP_KM : factor.domain === 'crues' ? FLOOD_KM : ROAD_KM)) out.push({ factor, km: Math.round(km * 10) / 10, scope: 'proche' });
    } else if (factor.dept.some((d) => target.depts.includes(d))) {
      out.push({ factor, km: null, scope: factor.wide ? 'region' : 'departement' });
    }
  }
  return out.sort((a, b) => weight(b) - weight(a));
}

/** Annonces déjà vues (« lieu|annonce ») ; null à la première visite : rien n'est alors marqué nouveau. */
export function readSeen(): Set<string> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null');
    return Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === 'string')) : null;
  } catch {
    return null;
  }
}
export function saveSeen(keys: readonly string[]): void {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(keys.slice(0, 2000))); } catch { /* stockage indisponible */ }
}
/** Un niveau qui monte est une nouveauté. */
export const seenKey = (id: string, t: Threat): string => `${id}|${t.factor.id}|${t.factor.level ?? ''}`;
