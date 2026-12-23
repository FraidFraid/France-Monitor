#!/usr/bin/env node
// scripts/anticipation-rejudge.mjs : rejuge les scénarios clos avec la définition du 23/12/2026 (api/_lib/anticipation/rejudge.js). Rien
// n'est effacé : une ligne est AJOUTÉE au journal du mois de chaque verdict changé, la dernière ligne d'un scénario faisant foi à la
// relecture ; l'ancien verdict est rappelé dans outcomeNote. À lancer une fois sur la VM, fm-api arrêté, puis redémarrer fm-api.
//   node scripts/anticipation-rejudge.mjs            (essai à blanc)
//   APPLY=1 node scripts/anticipation-rejudge.mjs
import { appendFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { openRegistry } from '../api/_lib/anticipation/registry.js';
import { rejudge } from '../api/_lib/anticipation/rejudge.js';
import { RULES } from '../api/_lib/anticipation/rules/index.js';

const dir = process.env.FM_ANTICIPATION_DIR ?? '/var/lib/francemonitor/data/anticipation';
const now = Date.now();
const events = [];
/** Mois du journal où se trouve la dernière ligne de chaque scénario. */
const monthOf = new Map();
for (const f of (await readdir(path.join(dir, 'journal'))).filter((n) => /^\d{4}-\d{2}\.jsonl$/.test(n)).sort()) {
  for (const line of (await readFile(path.join(dir, 'journal', f), 'utf8')).split('\n')) {
    let ev;
    try { ev = JSON.parse(line); } catch { continue; } // ligne vide ou coupée
    events.push(ev);
    if (ev?.scenario?.id) monthOf.set(ev.scenario.id, f);
  }
}
const results = await rejudge(events, await openRegistry({ dir, now }), RULES, now);
const changed = results.filter((r) => r.scenario.status !== r.was);
const count = (list, get) => list.reduce((acc, r) => { const k = get(r); acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
for (const { was, scenario: s } of changed) console.log(`${s.ruleId.padEnd(24)} ${(s.zone.dept.join(',') || 'FR').padEnd(4)} ${s.window.from.slice(0, 16)} ${s.peakWord ?? s.word}  ${was} -> ${s.status}`);
console.log('\navant', count(results, (r) => r.was), '\naprès', count(results, (r) => r.scenario.status));
console.log('par règle', count(results, (r) => `${r.scenario.ruleId} ${r.scenario.status}`));
console.log('par mot', count(results, (r) => `${r.scenario.peakWord ?? r.scenario.word} ${r.scenario.status}`));
console.log(`sans archive : ${results.filter((r) => !r.evidence).length} ; changés : ${changed.length}${process.env.APPLY === '1' ? '' : ' (essai à blanc, APPLY=1 pour écrire)'}`);
if (process.env.APPLY === '1') {
  for (const { scenario } of changed) await appendFile(path.join(dir, 'journal', monthOf.get(scenario.id)), `${JSON.stringify({ at: new Date(now).toISOString(), type: 'cloture', scenario })}\n`);
}
