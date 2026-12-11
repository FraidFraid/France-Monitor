// api/_lib/anticipation/rules/alertes-serie.js : règle 8 (v2, 11/12/2026), série de fausses alertes à la bombe.
// v2 : une alerte ne fonde qu'un scénario (freshFacts) ; en v1 les alertes de la veille rouvraient une série le lendemain matin.
// Tirée des crises manquées de novembre 2026 : six alertes (avions déroutés, lycées évacués) en une semaine, sans scénario ouvert.
// Scénario national : la série se déplace d'un département à l'autre, le lieu de la suivante n'est pas annoncé.
// Texte fixé par gabarit, aucun mot ni chiffre produit par une IA.
import { cleanSignals, evidenceOf, firstDept, freshFacts, newFactVerdict, PRESS_UNKNOWN, publishedMs as published } from './common.js';
import { parisDayBounds } from './paris-time.js';

/** @typedef {import('../probability.js').Signal} Signal */

export const RULE_ID = 'alertes-serie';
/** Alertes distinctes en 24 h à partir desquelles on parle de série, et seuil du mot « probable ». */
export const SERIES_MIN = 3;
export const SERIES_PROBABLE = 5;

const isAlert = (/** @type {Signal} */ s) => s.kind === 'presse' && s.meta?.topic === 'alerte_bombe';

const VERSION = 2;

/** @type {import('./index.js').CrossRule} */
const rule = {
  id: RULE_ID,
  version: VERSION,
  title: 'Série de fausses alertes à la bombe',
  domains: ['security', 'transport'],
  arrivalTest: "Une nouvelle alerte à la bombe ou fausse alerte, non citée à l'ouverture, est relevée par la presse en France avant la fin de la journée annoncée.",
  evaluate(signals, ctx) {
    const day = parisDayBounds(ctx.now);
    // Alertes nouvelles seulement : celles qui ont déjà fondé le scénario de la veille ne refondent pas celui du jour.
    const alerts = freshFacts(cleanSignals(signals), ctx, RULE_ID, day.from, isAlert);
    if (alerts.length < SERIES_MIN) return [];
    const depts = new Set(alerts.filter((s) => s.meta?.placeDoubt !== true).map(firstDept).filter((d) => typeof d === 'string'));
    const unknown = Array.isArray(ctx.unknown) ? ctx.unknown : [];
    const ids = alerts.map((s) => s.id);
    return [{
      ruleId: RULE_ID,
      ruleVersion: VERSION,
      zone: { dept: [], communes: [] },
      window: { from: new Date(day.from).toISOString(), to: new Date(day.to).toISOString() },
      title: rule.title,
      chain: [
        { text: `${alerts.length} alertes à la bombe ou fausses alertes relevées par la presse en 24 h${depts.size > 1 ? `, dans ${depts.size} départements` : ''}`, signalIds: ids },
        { text: "Hypothèse : nouvelles alertes aujourd'hui contre des établissements scolaires, des gares ou des aéroports, avec évacuations et retards", signalIds: ids },
      ],
      word: alerts.length >= SERIES_PROBABLE ? 'probable' : 'possibilite_reelle',
      why: '',
      unknowns: ['Auteurs et lien entre les alertes : aucune donnée publique', 'Lieux visés ensuite : non annoncés', ...unknown.filter((u) => u === PRESS_UNKNOWN)],
      bascules: [
        { id: 'nouvelle_alerte', label: 'Nouvelle alerte relevée', state: 'surveille', at: null },
        { id: 'serie_etendue', label: `Au moins ${SERIES_PROBABLE} alertes en 24 h`, state: alerts.length >= SERIES_PROBABLE ? 'atteint' : 'surveille', at: alerts.length >= SERIES_PROBABLE ? new Date(Math.max(...alerts.map(published))).toISOString() : null },
      ],
      disconfirmers: ['Auteur interpellé', 'Aucune nouvelle alerte pendant 24 h'],
      verify: ['Levées de doute auprès de la préfecture du département visé', "Consignes aux établissements auprès du rectorat, plan de vol auprès de l'aéroport"],
      evidence: evidenceOf(alerts, { basculeHit: alerts.length >= SERIES_PROBABLE, precedentDay: ctx.precedent(RULE_ID, 'national'), nowMs: ctx.now }),
    }];
  },
  arrived(scenario, signals, ctx = {}) {
    return newFactVerdict(scenario, signals, ctx, isAlert);
  },
};

export default rule;
