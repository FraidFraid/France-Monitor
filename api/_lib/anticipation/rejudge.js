// api/_lib/anticipation/rejudge.js : verdicts déjà rendus, relus avec la définition du 23/12/2026 (closing.js : fenêtre et preuves de
// l'annonce, relevés muets pendant la fenêtre). Lecture seule : rend les scénarios relus, le script décide de les écrire.
import { asAnnounced, unreadDuring } from './closing.js';

/** @typedef {import('./registry.js').Scenario} Scenario */

const VERDICTS = new Set(['arrive', 'pas_arrive', 'indecidable']);
const LABEL = /** @type {Record<string, string>} */ ({ arrive: 'arrivé', pas_arrive: 'pas arrivé', indecidable: 'indécidable' });

/**
 * @param {Array<{ type?: string, scenario?: Scenario }>} events Journal, dans l'ordre d'écriture.
 * @param {any} registry Archive des signaux (signalsBetween, blindBetween).
 * @param {import('./rules/index.js').CrossRule[]} rules
 * @param {number} now
 * @returns {Promise<Array<{ was: string, scenario: Scenario, evidence: number }>>} Un élément par scénario clos relu.
 */
export async function rejudge(events, registry, rules, now) {
  /** @type {Map<string, Scenario>} */
  const opened = new Map();
  /** @type {Map<string, Scenario>} */
  const last = new Map();
  for (const ev of events) {
    const s = ev?.scenario;
    if (!s || typeof s.id !== 'string') continue;
    if (ev.type === 'ouverture' && !opened.has(s.id)) opened.set(s.id, s);
    last.set(s.id, s);
  }
  const day = new Date(now).toISOString();
  const out = [];
  for (const s of last.values()) {
    const first = opened.get(s.id);
    const rule = rules.find((r) => r.id === s.ruleId);
    if (!VERDICTS.has(s.status) || !first || typeof rule?.arrived !== 'function') continue;
    const basis = s.basis ?? { window: first.window, chain: first.chain.map((l) => ({ ...l, text: '' })) };
    const judged = asAnnounced({ ...s, openedAt: first.openedAt, basis });
    // Relu à l'heure de la clôture d'origine ; si la fenêtre avait glissé, deux heures après la fin annoncée.
    const closed = s.closedAt && s.window.to === judged.window.to ? Date.parse(s.closedAt) : Date.parse(judged.window.to) + 2 * 3_600_000;
    const delay = rule.reportDelayMs ?? 0;
    const at = delay ? Math.max(closed, Date.parse(judged.window.to) + delay + 2 * 3_600_000) : closed;
    const signals = await registry.signalsBetween(judged.window.from, new Date(at).toISOString());
    // Archive absente ou vide : rien à relire, le verdict rendu à l'époque est gardé.
    const status = signals.length ? rule.arrived(judged, signals, { now: at, unknown: await unreadDuring(registry, judged, []) }) ?? s.status : s.status;
    const outcomeNote = status === s.status ? s.outcomeNote : `Rejugé le ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)} : ${LABEL[status]} (d'abord ${LABEL[s.status]}). Test : ${rule.arrivalTest}`;
    out.push({ was: s.status, evidence: signals.length, scenario: { ...s, basis, window: judged.window, status, outcomeNote, revisedAt: new Date(now).toISOString() } });
  }
  return out;
}
