#!/usr/bin/env node
// scripts/audit-prefectures-raa.mjs : audit des sites des préfectures (11/12/2026). Pour chaque département, dit si le relevé des
// arrêtés (api/_lib/arretes-prefectoraux.js, les mêmes fonctions que le minuteur fm-arretes) sait trouver les recueils des actes
// administratifs du mois : page d'entrée, pages suivies, PDF trouvés. Ne lit que des pages HTML, jamais un PDF.
//   node scripts/audit-prefectures-raa.mjs [--out docs/audit-prefectures-raa.md] [--only 45,33]
// Lecture lente par nécessité : une page toutes les 6 s (AUDIT_PAUSE_MS), car la plateforme commune des préfectures coupe une adresse
// trop pressée. Cinq échecs de connexion de suite : arrêt, l'adresse est refusée, inutile d'insister. Reprise possible : les
// résultats déjà obtenus sont gardés dans node_modules/.cache/audit-prefectures-raa.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEPT_NAMES } from '../api/_shared/departments.js';
import { PREFECTURES, fold, nextPages, pageLinks, recueilLinks } from '../api/_lib/arretes-prefectoraux.js';

const UA = 'FranceMonitor/1.0 (audit des recueils des actes administratifs ; https://www.francemonitor.com)';
const PAUSE_MS = Number(process.env.AUDIT_PAUSE_MS ?? 6000);
const CACHE = path.resolve('node_modules/.cache/audit-prefectures-raa.json');
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const OUT = arg('--out') ?? 'docs/audit-prefectures-raa.md';
const ONLY = arg('--only')?.split(',').map((s) => s.trim());

/** Sites dont l'adresse ne se déduit pas du nom du département. */
const SITE_OVERRIDES = { 75: 'https://www.prefectures-regions.gouv.fr/ile-de-france' };
/** Adresse du site : « www.<nom sans accent ni apostrophe, traits d'union>.gouv.fr ». */
export function siteOf(code, name) {
  if (SITE_OVERRIDES[code]) return SITE_OVERRIDES[code];
  const slug = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `https://www.${slug}.gouv.fr`;
}

let failuresInARow = 0;
class Blocked extends Error {}
async function page(url) {
  await new Promise((r) => setTimeout(r, PAUSE_MS));
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(45_000), redirect: 'follow' });
    failuresInARow = 0;
    return { status: res.status, url: res.url, html: res.ok ? await res.text() : '' };
  } catch (err) {
    failuresInARow += 1;
    if (failuresInARow >= 5) throw new Blocked('cinq échecs de connexion de suite : adresse refusée par la plateforme, audit interrompu');
    return { status: 0, url, html: '', error: String(err?.cause?.code ?? err?.message ?? err) };
  }
}

/** Liens de la page qui mènent aux recueils : texte « recueil des actes administratifs » ou « RAA ». */
function entryLinks(html, site) {
  const seen = new Set();
  return pageLinks(html, site).filter((l) => /recueils? des actes administratifs|\braa\b/.test(fold(l.text)) && !/\.pdf(?:$|\?)/i.test(l.href) && !seen.has(l.href) && seen.add(l.href));
}

/**
 * Audit d'un site : entrée (celle du relevé si la préfecture est déjà suivie, sinon les liens « recueil des actes administratifs » de
 * la page d'accueil), puis la même descente que le relevé (trois niveaux, mois courant et précédent).
 */
async function audit(code, name, now) {
  const site = siteOf(code, name);
  const origin = new URL(site).origin;
  const followed = PREFECTURES.find((p) => p.dept === code);
  const row = { code, name, site, followed: Boolean(followed), entry: null, pagesRead: 0, readOk: false, pdf: 0, sample: null, verdict: '', detail: '' };
  let entries = followed ? [`${followed.site}${followed.root}`] : [];
  if (!followed) {
    const home = await page(site);
    row.pagesRead += 1;
    if (home.status !== 200) return { ...row, verdict: 'injoignable', detail: home.error ?? `HTTP ${home.status}` };
    entries = entryLinks(home.html, origin).slice(0, 2).map((l) => l.href);
    if (entries.length === 0) return { ...row, verdict: 'entrée introuvable', detail: 'aucun lien « recueil des actes administratifs » sur la page d\'accueil' };
  }
  row.entry = entries[0];
  const visited = new Set();
  const found = new Map();
  let pages = entries;
  for (let depth = 0; depth < 3 && pages.length > 0 && row.pagesRead < 7; depth += 1) {
    const next = [];
    for (const url of pages.slice(0, 3)) {
      if (visited.has(url)) continue;
      visited.add(url);
      const p = await page(url);
      row.pagesRead += 1;
      if (p.status !== 200) { row.detail = p.error ?? `HTTP ${p.status} sur ${url}`; continue; }
      row.readOk = true;
      for (const l of recueilLinks(p.html, origin)) if (!found.has(l.href)) found.set(l.href, l);
      next.push(...nextPages(p.html, origin, now), ...(depth === 0 ? entryLinks(p.html, origin).map((l) => l.href) : []));
    }
    pages = [...new Set(next)].filter((u) => !visited.has(u));
  }
  // Aucune page lue du tout : le site n'a pas répondu, ce n'est pas un verdict sur sa structure.
  if (!row.readOk) return { ...row, verdict: 'injoignable' };
  row.pdf = found.size;
  row.sample = [...found.values()][0]?.text.slice(0, 90) ?? null;
  row.verdict = found.size > 0 ? 'lisible' : 'recueils non trouvés';
  if (found.size === 0 && !row.detail) row.detail = `${visited.size} page(s) lue(s), aucun PDF de recueil reconnu`;
  return row;
}

const cell = (v) => String(v ?? 'n.d.').replace(/\|/g, '/').replace(/\s+/g, ' ');

export function renderReport(rows, generatedAt, interrupted) {
  const by = (v) => rows.filter((r) => r.verdict === v);
  const total = Object.keys(DEPT_NAMES).length;
  const lines = [
    '# Audit des sites des préfectures : recueils des actes administratifs', '',
    `Généré le ${generatedAt} par \`scripts/audit-prefectures-raa.mjs\`. ${rows.length} départements audités sur ${total}.`, '',
    'Question posée : le relevé des arrêtés (mêmes fonctions que le minuteur `fm-arretes`) sait-il trouver les recueils du mois sur le site de chaque préfecture ? Seules des pages HTML sont lues, aucun PDF : « lisible » veut dire que les recueils sont trouvés, pas que chaque arrêté y est bien analysé.', '',
    ...(interrupted ? [`**Audit interrompu** : ${interrupted}. Relancer la commande plus tard, les résultats obtenus sont gardés.`, ''] : []),
    '## Bilan', '',
    `- Lisibles : ${by('lisible').length}`,
    `- Recueils non trouvés : ${by('recueils non trouvés').length}`,
    `- Entrée introuvable : ${by('entrée introuvable').length}`,
    `- Injoignables : ${by('injoignable').length}`, '',
    '## Détail', '',
    '| Département | Site | Verdict | PDF trouvés | Entrée | Remarque |', '| --- | --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.code} ${cell(r.name)}${r.followed ? ' (suivi)' : ''} | ${cell(r.site)} | ${r.verdict} | ${r.pdf} | ${cell(r.entry)} | ${cell(r.detail || r.sample || '')} |`),
    '',
  ];
  return lines.join('\n');
}

async function main() {
  const now = Date.now();
  let cache = {};
  try { cache = JSON.parse(await readFile(CACHE, 'utf8')); } catch { /* premier passage */ }
  const depts = Object.entries(DEPT_NAMES).sort(([a], [b]) => a.localeCompare(b, 'fr', { numeric: true })).filter(([c]) => !ONLY || ONLY.includes(c));
  let interrupted = null;
  for (const [code, name] of depts) {
    // Un verdict « injoignable » n'est pas gardé : il est retenté au passage suivant.
    if (cache[code] && cache[code].verdict !== 'injoignable') continue;
    try {
      cache[code] = await audit(code, name, now);
      console.log(`${code} ${name} : ${cache[code].verdict} (${cache[code].pdf} PDF)`);
    } catch (err) {
      if (!(err instanceof Blocked)) throw err;
      interrupted = err.message;
      delete cache[code];
      console.error(`[audit] ${interrupted}`);
      break;
    }
    await mkdir(path.dirname(CACHE), { recursive: true });
    await writeFile(CACHE, JSON.stringify(cache));
  }
  const rows = depts.map(([code]) => cache[code]).filter(Boolean);
  await writeFile(OUT, renderReport(rows, new Date(now).toISOString(), interrupted), 'utf8');
  console.log(`[audit] ${rows.length} départements → ${OUT}`);
  if (interrupted) process.exitCode = 2;
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((err) => { console.error(err); process.exit(1); });
