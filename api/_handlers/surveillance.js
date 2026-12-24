// api/_handlers/surveillance.js : état de la surveillance (24/12/2026), écrit par scripts/surveillance.mjs. Fichier absent ou trop
// vieux : « unknown », jamais « ok ». Jamais mis en cache : c'est la page qu'on ouvre quand quelque chose va mal.
import { readFile } from 'node:fs/promises';
import { publicReport } from '../_lib/surveillance.js';

const FILE = process.env.SURVEILLANCE_FILE ?? '/var/lib/francemonitor/data/surveillance.json';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  let stored = null;
  try {
    stored = JSON.parse(await readFile(FILE, 'utf8'));
  } catch {
    // jamais passée, ou fichier illisible : publicReport répond « unknown »
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).json(publicReport(stored, Date.now()));
}
