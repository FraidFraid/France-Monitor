#!/usr/bin/env node
// scripts/surveillance.mjs : passage de surveillance sur la VM (minuteur fm-surveillance, toutes les 15 min, entre deux relevés de la
// note). Lit les relevés, interroge les services, ouvre le site comme un visiteur neuf (une fois par heure, ou à chaque passage tant
// que la note vue est en défaut), écrit data/surveillance.json. Ne répare rien et n'envoie rien : il constate.
//   PLAYWRIGHT_MODULE=/opt/fm-recorder/node_modules/playwright/index.mjs node scripts/surveillance.mjs
import { execFile } from 'node:child_process';
import { readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import {
  diskCheck, freshness, pressChecks, routeCheck, scoreChecks, shipCheck, unitCheck, updateIncidents, visitorChecks,
} from '../api/_lib/surveillance.js';

const DATA = process.env.FM_DATA_DIR ?? '/var/lib/francemonitor/data';
const OUT = process.env.SURVEILLANCE_FILE ?? `${DATA}/surveillance.json`;
const API = process.env.FM_API ?? 'http://127.0.0.1:3000';
const SITE = process.env.FM_SITE ?? 'https://www.francemonitor.com';
const HOUR = 3_600_000;
const run = promisify(execFile);
const now = Date.now();

const ROUTES = [
  ['vigilance météo', '/api/environment/vigilance'], ['crues', '/api/environment/floods'], ['feux', '/api/environment/fires'],
  ['électricité', '/api/energy/ecowatt'], ['télécoms', '/api/outages/telecom'], ['pannes', '/api/outages/now'],
  ['cyber', '/api/sovereignty/cyber'], ['vols militaires', '/api/sovereignty/military'], ['finance', '/api/finance/stability'],
  ['prévision', '/api/anticipation/now'], ['note du jour', '/api/anticipation/note'], ['historique', '/api/situation-history?days=7'],
];

async function get(path, base = API) {
  try {
    const r = await fetch(base + path, { signal: AbortSignal.timeout(25_000) });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* page HTML : corps null */ }
    return { status: r.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

/** La page ouverte par un visiteur neuf : note, détail et plafond LUS À L'ÉCRAN, pas dans le code. */
async function visit() {
  const seenAt = new Date().toISOString();
  const empty = { value: null, base: null, deductions: [], cap: null, pageErrors: 0, seenAt };
  let browser = null;
  try {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
    browser = await chromium.launch({
      headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'],
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    });
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', serviceWorkers: 'block' })).newPage();
    let pageErrors = 0;
    page.on('pageerror', () => { pageErrors += 1; });
    await page.goto(`${SITE}/?view=app`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForSelector('.fmk-score-value', { timeout: 90_000 }).catch(() => null);
    const read = await page.evaluate(() => {
      const head = document.querySelector('.fmk-head');
      const text = head?.innerText ?? '';
      const n = (s) => (s === undefined ? null : Number(s.replace(',', '.')));
      const value = document.querySelector('.fmk-score-value')?.textContent;
      return {
        value: value ? Number(value) : null,
        base: n(text.match(/\(base\s+(\d+)\)/i)?.[1]),
        // Dernier nombre de chaque ligne (la variation sur 24 h le précède), plus le choc du moment.
        deductions: [...document.querySelectorAll('.fmk-head .fmk-meters--pillars > *, .fmk-head .fmk-shock')]
          .map((row) => n([...row.textContent.matchAll(/−(\d+,\d)/g)].at(-1)?.[1])).filter((v) => v !== null),
        cap: n(text.match(/Plafonné à\s+(\d+)/)?.[1]),
      };
    });
    return { ...read, pageErrors, seenAt };
  } catch (error) {
    return { ...empty, error: String(error?.name ?? 'erreur').slice(0, 60) };
  } finally {
    await browser?.close().catch(() => {});
  }
}

async function failedUnits() {
  try {
    const { stdout } = await run('systemctl', ['list-units', 'fm-*.service', '--state=failed', '--no-legend', '--plain'], { timeout: 10_000 });
    return stdout.split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean);
  } catch {
    return null;
  }
}

async function diskUsed() {
  try {
    const s = await statfs(DATA);
    return Math.round((1 - s.bavail / s.blocks) * 100);
  } catch {
    return null;
  }
}

let prev = null;
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* premier passage */ }

const records = [];
try {
  for (const line of (await readFile(`${DATA}/score-history.jsonl`, 'utf8')).split('\n').slice(-120)) {
    try { records.push(JSON.parse(line)); } catch { /* ligne vide ou coupée */ }
  }
} catch { /* aucun relevé : dit par scoreChecks */ }

const [health, news, ships, series, site, units, disk, ...routes] = await Promise.all([
  get('/api/health-check'), get('/api/news?hours=24&limit=1000'), get('/api/sovereignty/cables-watch'), get('/api/fuel-price-series'),
  get('/', SITE), failedUnits(), diskUsed(), ...ROUTES.map(([, path]) => get(path)),
]);

const lastVisit = prev?.visit ?? null;
const visitBad = (prev?.checks ?? []).some((c) => c.id.startsWith('visiteur') && c.state !== 'ok');
const due = !lastVisit || visitBad || now - Date.parse(lastVisit.seenAt) > 50 * 60_000;
const seen = due ? await visit() : lastVisit;

const checks = [
  { id: 'site', label: 'Site ouvert au public', state: site.status === 200 ? 'ok' : 'bad', detail: site.status === 200 ? 'répond' : `réponse ${site.status || 'absente'}` },
  ...scoreChecks(records, now),
  // Visite ancienne : pas de nouveau verdict, l'état des incidents ne bouge pas.
  ...(due ? visitorChecks(seen, records.at(-1), now) : (prev?.checks ?? []).filter((c) => c.id.startsWith('visiteur'))),
  ...pressChecks(health.body, Array.isArray(news.body?.items) ? news.body.items.length : null, now),
  routeCheck(ROUTES.map(([label], i) => ({ label, status: routes[i].body === null ? 0 : routes[i].status }))),
  shipCheck(ships.body),
  freshness('carburants-historique', 'Historique des prix des carburants', series.body?.updatedAt, 60 * HOUR, 96 * HOUR, now),
  unitCheck(units),
  diskCheck(disk),
];

const { streak, incidents } = updateIncidents(prev, checks, now);
await writeFile(`${OUT}.tmp`, JSON.stringify({ checkedAt: new Date(now).toISOString(), checks, streak, incidents, visit: seen }));
await rename(`${OUT}.tmp`, OUT);
const notOk = checks.filter((c) => c.state !== 'ok');
console.log(`[surveillance] ${checks.length} contrôles, ${notOk.length} en défaut${notOk.map((c) => ` · ${c.label} : ${c.detail}`).join('')}`);
