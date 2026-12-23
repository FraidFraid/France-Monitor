// src/services/proximity.js : distances des perspectives (23/12/2026). Module pur, commun au serveur (api/_lib/anticipation/impacts.js)
// et au navigateur (my-places.ts), pour que « Mes sites » se calcule sur place sans rien envoyer au serveur.

/** À vol d'oiseau. Tronçon : établissement en zone de crue cartographiée ; route : accès des urgences et des sites Seveso seuil haut. */
export const FLOOD_KM = 3;
export const ROAD_KM = 5;
const RAD = Math.PI / 180;

/** Distance en km d'un point à une ligne brisée (ou à un point seul), en plan local. @param {number} lon @param {number} lat @param {number[][]} line */
export function kmToLine(lon, lat, line) {
  const k = 111.195, kx = k * Math.cos(lat * RAD);
  const pts = line.map(([x, y]) => [(x - lon) * kx, (y - lat) * k]);
  if (pts.length === 1) return Math.hypot(pts[0][0], pts[0][1]);
  let best = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
