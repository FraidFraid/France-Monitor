// api/_lib/anticipation/outlook-room.js : relevés et archive des perspectives à 7 jours (23/12/2026). Les lecteurs du site et leurs caches,
// plus la prévision brute à 7 jours. Figées chaque matin après 7 h : seule une annonce écrite avant les faits permettra de mesurer, plus tard, ce
// qu'elle valait un, trois ou six jours à l'avance.
import { link, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parisDay } from '../../../src/services/paris-day.js';
import { loadEcowattOfficial } from '../../_handlers/energy/ecowatt-signal.js';
import { loadPower } from '../../_handlers/outages/power.js';
import { loadRoadNational } from '../../_handlers/traffic/road-national.js';
import { loadSituations } from '../../_handlers/transport/rail-situations.js';
import { loadAirQuality } from '../atmo.js';
import { footballSnapshot } from '../football-data.js';
import { loadForestDanger } from '../forest-danger.js';
import { loadVigilance } from '../meteo-vigilance.js';
import { loadPollen } from '../pollen.js';
import { loadProtests } from '../protests.js';
import { loadFloods } from '../vigicrues.js';
import { loadWeatherAhead } from '../weather-ahead.js';
import { parisHour } from './note.js';
import { buildOutlook } from './outlook.js';
import { POINTS } from './weather-odds-data.js';

const TTL_MS = 10 * 60_000;
const BUDGET_MS = 25_000;
const DIR = () => process.env.ANTICIPATION_DIR || '/var/lib/francemonitor/data/anticipation';

/** @type {Record<string, (now: number) => any>} */
const READERS = {
  vigilance: loadVigilance, ahead: (now) => loadWeatherAhead(POINTS, now), floods: loadFloods, forest: async (now) => (await loadForestDanger(now)).forestDanger, air: loadAirQuality, pollen: loadPollen,
  road: loadRoadNational, rail: loadSituations, ecowatt: loadEcowattOfficial, power: loadPower, protests: loadProtests, football: footballSnapshot,
};

/** @type {{ at: number, value: any } | null} */
let memo = null;
/** @type {Promise<any> | null} */
let running = null;
let frozenDay = '';

/** Réservé aux tests. */
export function __resetOutlookForTests() { memo = null; running = null; frozenDay = ''; }

/** Lecture bornée : échec ou délai dépassé donnent null (domaine « non lu »). */
async function bounded(/** @type {(now: number) => any} */ read, /** @type {number} */ now, /** @type {number} */ budget) {
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), budget); });
  try { return (await Promise.race([Promise.resolve().then(() => read(now)), late])) ?? null; } catch { return null; } finally { clearTimeout(timer); }
}

/** Perspectives courantes, recalculées au plus toutes les dix minutes. @param {number} [now] @param {any} [readers] */
export async function loadOutlook(now = Date.now(), readers = READERS) {
  if (memo && now - memo.at < TTL_MS) return memo.value;
  running ??= (async () => {
    const names = Object.keys(READERS).filter((n) => typeof readers[n] === 'function');
    const values = await Promise.all(names.map((n) => bounded(readers[n], now, readers.budgetMs ?? BUDGET_MS)));
    const value = { generatedAt: new Date(now).toISOString(), ...buildOutlook(Object.fromEntries(names.map((n, i) => [n, values[i]])), now) };
    memo = { at: now, value };
    return value;
  })().finally(() => { running = null; });
  return running;
}

/** Fige les perspectives du jour au premier passage après 7 h (Paris). Écriture atomique, jamais d'écrasement ; ne lève jamais. */
export async function freezeOutlook(now = Date.now(), readers = READERS, root = DIR()) {
  const day = parisDay(now);
  if (frozenDay === day || parisHour(now) < 7) return;
  const dir = path.join(root, 'outlook');
  const tmp = path.join(dir, `.${day}.${process.pid}.tmp`);
  try {
    const value = await loadOutlook(now, readers);
    await mkdir(dir, { recursive: true });
    await writeFile(tmp, `${JSON.stringify(value)}\n`, 'utf8');
    await link(tmp, path.join(dir, `${day}.json`));
    frozenDay = day;
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code === 'EEXIST') frozenDay = day;
    else console.error('[perspectives] archive du jour non écrite :', e instanceof Error ? e.message : String(e));
  } finally {
    await unlink(tmp).catch(() => {});
  }
}
