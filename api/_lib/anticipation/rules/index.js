// api/_lib/anticipation/rules/index.js : registre des règles de croisement actives.
import mobilisationTransports from './mobilisation-transports.js';
import tempeteReseaux from './tempete-reseaux.js';
import chaleurSante from './chaleur-sante.js';
import socialCyber from './social-cyber.js';
import greveCarburant from './greve-carburant.js';
import evenementMobilisation from './evenement-mobilisation.js';
import lyceesMobilisation from './lycees-mobilisation.js';
import alertesSerie from './alertes-serie.js';
import crueInondation from './crue-inondation.js';
import froidElectricite from './froid-electricite.js';
import neigeTransports from './neige-transports.js';

/** @typedef {import('../probability.js').Signal} Signal */
/** @typedef {import('../probability.js').Evidence} Evidence */
/** @typedef {import('../registry.js').Scenario} Scenario */
/** @typedef {Omit<Scenario, 'id'|'openedAt'|'revisedAt'|'status'|'closedAt'|'outcomeNote'|'feedback'> & { evidence: Evidence }} Candidate */
/**
 * @typedef {object} CrossRule
 * @property {string} id
 * @property {number} version
 * @property {string} title
 * @property {string[]} domains
 * @property {(signals: Signal[], ctx: { now: number, precedent(ruleId: string, dept: string): string|null, citedBefore?(ruleId: string, windowFrom: number): Set<string>, unknown?: string[] }) => Candidate[]} evaluate
 * @property {(scenario: Scenario, signals: Signal[], ctx?: { now?: number, unknown?: string[] }) => 'arrive'|'pas_arrive'|'indecidable'|null} arrived
 * @property {number} [reportDelayMs] Délai laissé après la fenêtre aux faits publiés en retard, avant de conclure « pas arrivé ».
 * @property {string} arrivalTest Phrase publique de la méthode.
 * @property {{ since: string, reason: string }} [suspended] Règle suspendue : elle n'émet plus, son bilan reste publié.
 */

/** @type {CrossRule[]} */
export const RULES = [mobilisationTransports, tempeteReseaux, chaleurSante, socialCyber, greveCarburant, evenementMobilisation, lyceesMobilisation, alertesSerie, crueInondation, froidElectricite, neigeTransports];
