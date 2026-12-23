// api/_handlers/anticipation/outlook.js : perspectives à 7 jours par département, d'après les annonces des émetteurs (23/12/2026).
// Toujours 200 : une source en panne est nommée dans `coverage` (read: false).
import { loadOutlook } from '../../_lib/anticipation/outlook-room.js';
import { handlePreflight, sendSourceJson } from '../../_lib/source-http.js';

export const CACHE_CONTROL = 's-maxage=300, stale-while-revalidate=600';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const body = await loadOutlook(Date.now());
  sendSourceJson(res, body, { ok: body.coverage.some((/** @type {{ read: boolean }} */ c) => c.read), cacheControl: CACHE_CONTROL });
}
