// api/_lib/anticipation/links.js : liens « A, puis B dans les 48 heures » mesurés sur l'historique (24/12/2026). Chaque lien candidat a
// d'abord une explication concrète ; il n'est chiffré que si l'historique le confirme. Sinon il reste « possible », sans chiffre.
// Mesuré veut dire observé ensemble plus souvent que d'habitude, jamais cause prouvée.
import { DEP_TO_REGION } from '../../_shared/departments.js';
import { addDays, DEPTS, parisAt } from './daily-model.js';
import { parisDay } from '../../../src/services/paris-day.js';

/** @typedef {import('../../../src/services/cascade.js').Link} Link */

export const WINDOW_MS = 48 * 3_600_000;
/** Poids de l'habitude dans un lien : dix cas attendus. Les liens retenus sont ceux qui ont eu le plus de chance : appris avant décembre 2026 avec un poids de cinq, ils annonçaient 46 suites pour 36 vues. */
const SHRINK = 10;
const MIN_CASES = 20;
const MIN_SEEN = 5;
const DRAWS = 500;

/** Vigilances de Météo-France utilisées comme causes : numéro du phénomène. */
export const WEATHER = Object.freeze({ vent: '1', pluie: '2', orages: '3', crues: '4', neige_verglas: '5' });

/** Cause, effet, pourquoi. @type {ReadonlyArray<readonly [string, string, string]>} */
export const CANDIDATES = Object.freeze([
  ['vent', 'intemperies', 'arbres et toitures arrachés'], ['vent', 'electricite', 'lignes abîmées par les chutes d’arbres'], ['vent', 'route_coupee', 'arbres sur la chaussée'], ['vent', 'transport', 'arbres sur les voies et les caténaires'],
  ['pluie', 'inondation', 'ruissellement et débordements'], ['pluie', 'intemperies', 'dégâts des eaux'], ['pluie', 'route_coupee', 'chaussée sous l’eau'], ['pluie', 'transport', 'voies inondées'], ['pluie', 'terrain', 'sols gorgés d’eau'],
  ['orages', 'intemperies', 'grêle et rafales'], ['orages', 'inondation', 'fortes pluies soudaines'], ['orages', 'electricite', 'foudre et rafales'], ['orages', 'transport', 'signalisation et caténaires touchées'], ['orages', 'incendie', 'impacts de foudre'], ['orages', 'route_coupee', 'arbres et coulées de boue'],
  ['crues', 'inondation', 'débordement du cours d’eau'], ['crues', 'route_coupee', 'routes basses submergées'], ['crues', 'transport', 'voies submergées'],
  ['neige_verglas', 'neige', 'chaussées glissantes'], ['neige_verglas', 'route_grave', 'perte d’adhérence'], ['neige_verglas', 'transport', 'circulation ralentie ou arrêtée'], ['neige_verglas', 'route_coupee', 'axes fermés'], ['neige_verglas', 'electricite', 'neige collante sur les lignes'],
  ['intemperies', 'electricite', 'lignes abîmées'], ['intemperies', 'route_coupee', 'arbres et débris'], ['intemperies', 'transport', 'voies encombrées'], ['intemperies', 'inondation', 'pluies associées'],
  ['inondation', 'route_coupee', 'chaussée sous l’eau'], ['inondation', 'transport', 'voies sous l’eau'], ['inondation', 'electricite', 'installations noyées ou coupées par sécurité'], ['inondation', 'pollution', 'cuves et réseaux débordés'], ['inondation', 'terrain', 'berges et talus fragilisés'],
  ['electricite', 'transport', 'signalisation et traction à l’arrêt'], ['electricite', 'incendie', 'éclairage et chauffage de secours'],
  ['neige', 'route_grave', 'perte d’adhérence'], ['neige', 'transport', 'circulation ralentie'], ['neige', 'route_coupee', 'axes fermés'], ['neige', 'electricite', 'neige collante sur les lignes'],
  ['terrain', 'route_coupee', 'chaussée encombrée'], ['terrain', 'transport', 'voie encombrée'],
  ['incendie', 'route_coupee', 'périmètre de sécurité'], ['incendie', 'transport', 'voies interrompues'], ['incendie', 'pollution', 'fumées et eaux d’extinction'], ['incendie', 'electricite', 'réseau coupé par sécurité'], ['incendie', 'explosion', 'gaz et produits stockés'],
  ['explosion', 'incendie', 'feu après l’explosion'], ['explosion', 'route_coupee', 'périmètre de sécurité'], ['pollution', 'transport', 'périmètre de sécurité'], ['pollution', 'route_coupee', 'périmètre de sécurité'],
  ['route_grave', 'route_coupee', 'secours et constatations'], ['route_coupee', 'transport', 'bus et trains déviés'],
  ['greve', 'transport', 'personnel absent'], ['greve', 'blocage_route', 'piquets et barrages'], ['greve', 'heurts', 'tension dans les cortèges'],
  ['blocage_route', 'route_coupee', 'axe fermé par le barrage'], ['blocage_route', 'transport', 'accès bloqués'], ['blocage_route', 'heurts', 'évacuation du barrage'],
  ['lycee', 'heurts', 'tension aux abords'], ['lycee', 'violences_urbaines', 'incidents aux abords'], ['lycee', 'blocage_route', 'accès bloqués'], ['lycee', 'transport', 'bus et tramways arrêtés'],
  ['heurts', 'violences_urbaines', 'suite en soirée'], ['heurts', 'incendie', 'feux de poubelles et de véhicules'], ['heurts', 'transport', 'stations fermées'], ['heurts', 'lycee', 'reprise le lendemain'],
  ['violences_urbaines', 'incendie', 'véhicules et bâtiments brûlés'], ['violences_urbaines', 'transport', 'bus et tramways arrêtés'], ['violences_urbaines', 'heurts', 'rassemblements en réaction'],
  ['fusillade', 'violences_urbaines', 'réactions dans le quartier'], ['alerte_bombe', 'transport', 'gare ou ligne évacuée'], ['prison', 'greve', 'mouvement des surveillants'], ['cyber', 'transport', 'systèmes à l’arrêt'],
]);
/** Effets chez les voisins : même sujet, ailleurs dans la région ou le long d'une ligne de train. @type {ReadonlyArray<readonly [string, 'region'|'rail', string]>} */
export const SPREAD = Object.freeze([['transport', 'rail', 'mêmes lignes de train'], ['inondation', 'region', 'mêmes pluies, mêmes rivières'], ['intemperies', 'region', 'même perturbation'], ['electricite', 'region', 'même perturbation'], ['lycee', 'region', 'mouvement qui s’étend'], ['violences_urbaines', 'region', 'contagion entre villes proches'], ['greve', 'region', 'même appel'], ['blocage_route', 'region', 'même mouvement']]);

const eventOf = (/** @type {string} */ key) => key.slice(key.lastIndexOf('|') + 1);
const regionOf = (/** @type {string} */ d) => DEP_TO_REGION[/** @type {keyof typeof DEP_TO_REGION} */ (d)];
const REGION_MATES = new Map(DEPTS.map((d) => [d, DEPTS.filter((o) => o !== d && regionOf(o) === regionOf(d))]));

/** Tirage reproductible. */
function draws(/** @type {number} */ seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/**
 * Mesure tous les liens. Un jour où la presse n'a pas été relevée ne compte ni comme cause ni comme absence d'effet.
 * @param {import('./daily-model.js').History} h @param {string[]} days Journées terminées. @param {Record<string, string[]>} rail Départements voisins par le train.
 * @param {(link: string, day: string, dept: string, hit: number) => void} [onCase] Chaque cas, pour contrôler les liens hors de leurs propres journées.
 * @returns {{ links: Link[], days: number }}
 */
export function measureLinks(h, days, rail, onCase) {
  const seen = new Set(days.filter((d) => !h.blind.has(d)));
  // Les 48 heures qui suivent touchent trois journées de presse : toutes doivent avoir été relevées.
  const usable = [...seen].filter((d) => seen.has(addDays(d, 1)) && seen.has(addDays(d, 2)));
  const ok = new Set(usable);
  /** @type {Map<string, Array<[number, string]>>} */
  const facts = new Map();
  for (const f of h.facts) { const k = `${f.q}|${f.dept}`, l = facts.get(k); if (l) l.push([f.at, eventOf(f.key)]); else facts.set(k, [[f.at, eventOf(f.key)]]); }
  for (const l of facts.values()) l.sort((a, b) => a[0] - b[0]);
  const starts = usable.map((d) => parisAt(d, 12));
  /** @type {Map<string, number>} */
  const usual = new Map();
  /** Part des jours où l'effet est signalé dans les 48 heures, sans condition. */
  const habit = (/** @type {string} */ q, /** @type {string} */ d) => {
    const k = `${q}|${d}`, known = usual.get(k);
    if (known !== undefined) return known;
    const l = facts.get(k) ?? [], n = starts.filter((s) => l.some(([at]) => at > s && at <= s + WINDOW_MS)).length;
    const p = starts.length ? n / starts.length : 0;
    usual.set(k, p);
    return p;
  };
  /** @typedef {{ dept: string, at: number, day: string, event: string|null }} Trigger */
  const eventTriggers = (/** @type {string} */ q) => {
    /** @type {Trigger[]} */
    const out = [];
    for (const dept of DEPTS) {
      let last = -Infinity;
      // Une série de faits rapprochés est un seul départ.
      for (const [at, event] of facts.get(`${q}|${dept}`) ?? []) { if (at - last >= WINDOW_MS && ok.has(parisDay(at))) { out.push({ dept, at, day: parisDay(at), event }); last = at; } }
    }
    return out;
  };
  const cardTriggers = (/** @type {string} */ phenomenon, /** @type {boolean} */ orange) => {
    /** @type {Trigger[]} */
    const out = [];
    for (const [day, card] of h.vigilance) if (ok.has(day)) for (const [dept, color] of Object.entries(card[phenomenon] ?? {})) if (DEPTS.includes(dept) && (orange ? color >= 3 : color === 2)) out.push({ dept, at: parisAt(day, 0), day, event: null });
    return out;
  };
  const follow = (/** @type {string} */ name, /** @type {Trigger[]} */ triggers, /** @type {string} */ effect, /** @type {(d: string) => string[]} */ where) => {
    /** @type {Map<string, [number, number]>} */
    const byDay = new Map();
    let cases = 0, hits = 0, expected = 0;
    for (const t of triggers) for (const dept of where(t.dept)) {
      const hit = (facts.get(`${effect}|${dept}`) ?? []).some(([at, event]) => at > t.at && at <= t.at + WINDOW_MS && event !== t.event) ? 1 : 0, p = habit(effect, dept);
      cases += 1; hits += hit; expected += p;
      onCase?.(name, t.day, dept, hit);
      const d = byDay.get(t.day) ?? [0, 0];
      d[0] += hit; d[1] += p; byDay.set(t.day, d);
    }
    const D = [...byDay.values()], rnd = draws(7);
    // Tirage par journée entière : cent départements touchés par la même tempête ne font pas cent preuves.
    const lifts = Array.from({ length: hits >= MIN_SEEN && cases >= MIN_CASES ? DRAWS : 0 }, () => { let a = 0, b = 0; for (let i = 0; i < D.length; i += 1) { const r = D[Math.floor(rnd() * D.length)]; a += r[0]; b += r[1]; } return (a + SHRINK) / (b + SHRINK); }).sort((a, b) => a - b);
    const low = lifts.length ? lifts[Math.floor(DRAWS * 0.01)] : 0;
    return { cases, days: D.length, hits, usual: cases ? expected / cases : 0, lift: (hits + SHRINK) / (expected + SHRINK), proven: D.length >= 8 && low > 1 };
  };
  const self = (/** @type {string} */ d) => [d];
  /** @type {Link[]} */
  const links = [];
  for (const [cause, effect, why] of CANDIDATES) {
    const phenomenon = /** @type {Record<string, string>} */ (WEATHER)[cause];
    if (phenomenon) for (const orange of [true, false]) links.push({ cause: `${cause}_${orange ? 'orange' : 'jaune'}`, effect, why, where: 'ici', ...follow(`${cause}_${orange ? 'orange' : 'jaune'}>${effect}`, cardTriggers(phenomenon, orange), effect, self) });
    else links.push({ cause, effect, why, where: 'ici', ...follow(`${cause}>${effect}`, eventTriggers(cause), effect, self) });
  }
  for (const [topic, kind, why] of SPREAD) links.push({ cause: topic, effect: topic, why, where: kind, ...follow(`${topic}>${kind}`, eventTriggers(topic), topic, (d) => (kind === 'rail' ? rail[d] : REGION_MATES.get(d)) ?? []) });
  return { links, days: usable.length };
}
