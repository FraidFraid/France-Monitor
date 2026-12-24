// api/_handlers/anticipation/network.js : réseau des effets en chaîne, liens mesurés, lieux et causes en cours (24/12/2026).
import { readNetwork } from '../../_lib/anticipation/network-room.js';
import { handlePreflight, sendSourceJson } from '../../_lib/source-http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const body = await readNetwork();
  if (!body) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'réseau pas encore calculé' });
    return;
  }
  sendSourceJson(res, body, { ok: true, cacheControl: 's-maxage=300, stale-while-revalidate=600' });
}
