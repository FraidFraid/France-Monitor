// api/_handlers/anticipation/questions.js : questions du lendemain, probabilités par département et contrôle (24/12/2026).
import { readDaily } from '../../_lib/anticipation/daily-room.js';
import { handlePreflight, sendSourceJson } from '../../_lib/source-http.js';

export const CACHE_CONTROL = 's-maxage=300, stale-while-revalidate=600';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const body = await readDaily();
  if (!body) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'aucune annonce : la première paraît à 18 h' });
    return;
  }
  sendSourceJson(res, body, { ok: true, cacheControl: CACHE_CONTROL });
}
