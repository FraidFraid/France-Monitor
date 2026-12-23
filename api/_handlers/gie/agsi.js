// api/_handlers/gie/agsi.js — Vercel Serverless Function
// Proxy vers l'API AGSI (Aggregated Gas Storage Inventory) de GIE — niveaux de
// stockage gaz agrégés France (30 dernières journées gazières). En dev, servi
// tel quel par api-router-fallback (GIE_API_KEY requise, sinon 503).
//
// Route  : GET /api/gie/agsi
// Cache  : 1h (données publiées quotidiennement par GIE)

import { fetchGie, GieRefusedError, GIE_STALE_MAX_MS } from '../../_lib/gie.js';

const AGSI_URL = 'https://agsi.gie.eu/api?country=FR';

/** Dernier relevé réussi, servi si GIE ne répond pas. @type {{ at: number, body: string } | null} */
let lastGood = null;

/** Pour les tests. */
export function resetAgsiCache() {
  lastGood = null;
}

/**
 * @param {{ method?: string }} req
 * @param {{ statusCode: number, setHeader: (k: string, v: string) => void, status: (c: number) => any, end: (b?: unknown) => unknown }} res
 */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const apiKey = process.env.GIE_API_KEY;
  if (!apiKey) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'GIE_API_KEY non configurée' });
  }

  try {
    const { text } = await fetchGie(AGSI_URL, apiKey);
    lastGood = { at: Date.now(), body: text };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=1800');
    return res.status(200).end(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const refused = err instanceof GieRefusedError;
    if (!refused && lastGood && Date.now() - lastGood.at < GIE_STALE_MAX_MS) {
      console.warn('[gie/agsi] relevé précédent servi :', message);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, s-maxage=600');
      return res.status(200).end(lastGood.body);
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(refused ? err.status : 502).json({ error: `GIE AGSI : ${message}` });
  }
}
