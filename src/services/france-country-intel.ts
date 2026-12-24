// src/services/france-country-intel.ts
// Central country-intel engine for FranceMonitor.
// Inspired by WorldMonitor's country-intel.ts pattern.
// App.ts assembles FranceRawData and calls buildFranceCountrySnapshot().
// FranceIntelPanel and france-intel-brief consume the resulting FranceCountrySnapshot.
//
// Pipeline:
//   FranceRawData ──→ buildFranceCountrySnapshot() ──→ FranceCountrySnapshot
//                └──→ detectSituations()            ──→ DetectedSituation[]

import type {
  AsnrEvent,
  EventPressureResponse,
  SituationType,
  FinancialStabilityResponse,
  AisAnomaly,
  NewsItem,
  ISNRData,
  ISNRScore,
  ISNRDimensionScores,
  MeteoAlert,
  FloodSectionRef,
  RailTrain,
  RoadEvent,
  ActiveFire,
  MarketData,
  TelecomOutagesResponse,
  EcowattResponse,
  GasNetworkState,
  NuclearState,
  FranceCountrySignals,
  FranceCountryAxes,
  FranceBriefContext,
  FranceCountrySnapshot,
  FranceIntelEnergySummary,
  FranceIntelTimelineLane,
  EcowattSignal,
  OilDashboard,
  FuelTensionDashboard,
  StructuredBrief,
  SituationSeverity,
  DetectedSituation,
  FranceScoreBreakdown,
  FranceScorePillarBreakdown,
  LocatedFireIncident,
  FireFoyer,
  EnvironmentAvailability,
  CableAlert,
  CyberResponse,
  GnssDegradedCounts,
  MilitaryEmergency,
  SovereigntyAvailability,
  AirEpisode,
  DisasterAlert,
  EmsActivation,
  Quake,
} from '@/types/index.ts';
import type { EolienLive } from '@/services/eolien/types.ts';
import { detectSituations } from './situation-engine.ts';
import { computeCyberPressureAssessment, type CyberPressureAssessment } from './cyber-threat-scoring.ts';
import { MILITARY_FIGURE_LABEL, distinctVessels, isSovereigntyDataLate } from './sovereignty-levels.ts';
import { ecowattToday } from './ecowatt-official.ts';
import { foyerLevel, isMajorFoyer } from './environment-levels.ts';
import { telecomLevel } from './outages-levels.ts';
import { blockLevel } from './financial-stability-levels.ts';
import type { VigilanceLevel } from './vigilance.ts';

/**
 * All raw data App.ts passes to the engine.
 * Exported so App.ts can type its local variable.
 */
export interface FranceRawData {
  /**
   * Sources de l'indice non lues ou en retard (clés de scoreCoverageOf). La composante qui en dépend est retirée de la moyenne de son
   * pilier (24/12/2026) : comptée zéro, une panne de source faisait monter la note. Absent : toutes lues.
   */
  unread?: ReadonlySet<string>;
  newsItems: NewsItem[];
  isnrData: ISNRData | null;
  /**
   * Étendue des mobilisations et des violences sur 24 h complètes (/api/news/event-pressure, 26/10/2026) : situations
   * SOCIAL_MOBILISATION et SECURITY_UNREST seulement. Absente ou null : ni l'une ni l'autre (jamais un comptage inventé).
   */
  eventPressure?: EventPressureResponse | null;
  /** Vigilance cyber (spec 2026-10-04 souveraineté § 2.3) : réponse de /api/sovereignty/cyber, CERT-FR lu et à l'heure ; null sinon. */
  cyber: CyberResponse | null;
  meteoAlerts: MeteoAlert[];
  floodSegments: FloodSectionRef[];
  /** Trains signalés par la SNCF, en cours et à venir (spec 2026-10-03 trafics § 2.4). */
  railTrains: RailTrain[];
  /** Événements en cours du réseau routier national non concédé (DIR, § 2.1). */
  roadEvents: RoadEvent[];
  /** Bouchons des agglomérations collectés par le serveur (TomTom, catégorie 6, § 2.2). */
  urbanJamCount: number;
  /** Réponse de /api/outages/telecom ; null si non lue : jamais 0 (spec 2026-10-08 § 2.3). */
  telecomOutages: TelecomOutagesResponse | null;
  /** Navires lents confirmés sur un câble, veille évaluée et AIS frais (§ 2.2) ; AIS muet : aucun. */
  cableAlerts: CableAlert[];
  /** Mailles à précision GNSS dégradée, comptes sans lieu (O17) : phase A, null ; phase B (B28), grille mesurée sur le NACp. */
  gnssDegraded: GnssDegradedCounts | null;
  /** Aéronefs militaires ou d'État visibles en ADS-B au-dessus de la métropole (adsb.lol, O9) ; 0 si indisponible. */
  militaryFlightsCount: number;
  /** Parmi eux, ceux du bloc OACI France (tuile « Militaire ») ; absent : 0. */
  militaryFrenchCount?: number;
  /** Urgences militaires qui colorent (affichées sur deux relevés, au-dessus du territoire ou à moins de 40 km) : un 7500 ouvre « Signal défense » (O7). */
  militaryEmergencies?: MilitaryEmergency[];
  /** Sources Souveraineté lues (affichage « n.d. », S3 ; jamais lu par la formule) ; absent : toutes lues. */
  sovereigntyAvailable?: SovereigntyAvailability;
  /** Pastilles Défense et Vigilance cyber (tuiles ; jamais lues par la formule) ; absentes : anciens niveaux des tuiles. */
  defensePillLevel?: FranceCountrySignals['defensePillLevel'];
  cyberPillLevel?: FranceCountrySignals['cyberPillLevel'];
  /** La grille GNSS seule a relevé la pastille Défense (tuile « Militaire » : « GNSS à vérifier » ; phase B, revue de B28). */
  defensePillFromGnss?: boolean;
  maritimeCount: number;
  /** Détections en France non récurrentes (spec 2026-10-04 environnement § 2.7) : seule l'entrée change, la formule reste. */
  activeFires: ActiveFire[];
  /** Incidents DBSCAN sur ces détections, géo-résolus, fournis par App.ts (environmentInputs). */
  fireIncidents?: LocatedFireIncident[];
  /** Foyers du serveur en France (tuile « Météo », fiche Environnement) ; absent : aucun. */
  fireFoyers?: FireFoyer[];
  /** Sources Environnement lues (affichage « n.d. », S3 ; jamais lu par la formule) ; absent : toutes lues. */
  environmentAvailable?: EnvironmentAvailability;
  /** Niveau de la pastille Feux (part « Feux » de la tuile, arbitrage 14 ; jamais lu par la formule) ; absent : seuls les foyers. */
  firesPillLevel?: FranceCountrySignals['firesPillLevel'];
  /** Séismes des 7 derniers jours, France et 20 km autour (BCSF-RéNaSS, EMSC en repli ; spec 2026-10-04 § 3.3). Situations seulement. */
  quakes?: Quake[];
  /** Alertes GDACS (spec 2026-10-12) : situations NATURAL_HAZARD_ALERT seulement, aucun pilier ni plafond. */
  disasters?: DisasterAlert[];
  /** Activations Copernicus EMS françaises en cours, relevé à jour (spec 2026-10-12) : situations EMS_ACTIVATION seulement, aucun pilier ni plafond. */
  emsActive?: EmsActivation[];
  /** Événements de sûreté ASNR du journal servi (spec 2026-10-13) : situations ASNR_CRISIS et NUCLEAR_INCIDENT seulement, jamais le score. */
  asnrEvents?: AsnrEvent[];
  /** Épisodes de pollution de J à J+2 (Atmo France, § 3.2). Situations seulement ; aucune entrée du score. */
  airEpisodes?: AirEpisode[];
  marketData: MarketData[];
  /** Stabilité financière (BCE + écart OAT-Bund, /api/finance/stability) : pilier finance du score (spec 2026-10-12). */
  financialStability?: FinancialStabilityResponse | null;
  ecowattResponse: EcowattResponse | null;
  gasState: GasNetworkState | null;
  nuclearState: NuclearState | null;
  eolienLive: EolienLive | null;
  aisAnomalies: AisAnomaly[];
  timeline: { days: string[]; lanes: FranceIntelTimelineLane[] };
  briefLang: 'fr' | 'en';
  // Souveraineté pétrolière
  oilDashboard: OilDashboard | null;
  fuelTensionDashboard: FuelTensionDashboard | null;
}

// ─── Private helpers ──────────────────────────────────────────────────────────

/**
 * Compute the average of a dimension key across active ISNR scores only.
 * Active = score > 0 || eventCount > 0. Result is rounded.
 * Ported verbatim from FranceIntelPanel.ts avgDim().
 */
function avgDim(scores: ISNRScore[], key: keyof ISNRDimensionScores): number {
  const activeScores = scores.filter((s) => s.score > 0 || s.eventCount > 0);
  if (activeScores.length === 0) return 0;
  const sum = activeScores.reduce((acc, s) => acc + s.dimensions[key], 0);
  return Math.round(sum / activeScores.length);
}

/** Clamp and round a raw axis value to the 0–100 range. */
function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Convert a raw national count into a bounded contribution.
 * Uses log scaling so very large totals do not instantly saturate the axis.
 */
/** Pilier finance (spec 2026-10-12) : composante du pilier signal (poids 15) et apport à la pression informationnelle, même plafond que les anciennes baisses de marché (60 / 10). */
export const FINANCE_COMPONENT: Readonly<Record<VigilanceLevel, { pillar: number; pressure: number }>> = {
  vert: { pillar: 0, pressure: 0 }, jaune: { pillar: 20, pressure: 3 }, orange: { pillar: 40, pressure: 6 }, rouge: { pillar: 60, pressure: 10 },
};

export function financeComponent(level: VigilanceLevel | null): { pillar: number; pressure: number } {
  return level === null ? FINANCE_COMPONENT.vert : FINANCE_COMPONENT[level];
}

function scaleCount(count: number, cap: number, maxContribution: number): number {
  if (count <= 0 || cap <= 0 || maxContribution <= 0) return 0;
  const bounded = Math.min(count, cap);
  const ratio = Math.log1p(bounded) / Math.log1p(cap);
  return Math.round(ratio * maxContribution);
}

function fuelTensionPressure(
  fuelLevel: FuelTensionDashboard['national']['topDepartments'][number]['tensionLevel'] | null,
  anomalyShare: number | null,
): number {
  const levelBase = fuelLevel === 'CRITICAL'
    ? 28
    : fuelLevel === 'HIGH'
      ? 20
      : fuelLevel === 'MEDIUM'
        ? 12
        : fuelLevel === 'LOW'
          ? 4
          : 0;

  const anomalyBoost = anomalyShare == null
    ? 0
    : anomalyShare >= 18
      ? 12
      : anomalyShare >= 12
        ? 8
        : anomalyShare >= 7
          ? 5
          : anomalyShare >= 3
            ? 2
            : 0;

  return levelBase + anomalyBoost;
}

function oilPressure(status: OilDashboard['meta']['status'] | null, stocksDays: number | null): number {
  const statusBase = status === 'critical'
    ? 18
    : status === 'tense'
      ? 10
      : 0;

  const stockBoost = stocksDays == null
    ? 0
    : stocksDays < 55
      ? 10
      : stocksDays < 75
        ? 5
        : 0;

  return statusBase + stockBoost;
}

function energyStressPressure(raw: FranceRawData): number {
  return fuelTensionPressure(
    raw.fuelTensionDashboard?.national.topDepartments?.[0]?.tensionLevel ?? null,
    raw.fuelTensionDashboard?.national.anomalyShare ?? null,
  ) + oilPressure(
    raw.oilDashboard?.meta.status ?? null,
    raw.oilDashboard?.stocks.nationalStocksDays ?? null,
  );
}

/** Moyenne des composantes lues ; `null` = source non lue, son poids est retiré. */
function averageWeighted(all: Array<{ value: number | null; weight: number }>): number {
  const parts = all.filter((p): p is { value: number; weight: number } => p.value !== null);
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  if (totalWeight <= 0) return 0;
  const weighted = parts.reduce((sum, part) => sum + (part.value * part.weight), 0);
  return clamp(Math.round(weighted / totalWeight));
}

/** Écowatt est un signal NATIONAL (RTE) : le niveau du jour, pas une agrégation régionale. */
function ecowattPressure(raw: FranceRawData, nowMs: number = Date.now()): number {
  const level = ecowattToday(raw.ecowattResponse?.official, nowMs);
  if (level === 'red') return 75;
  if (level === 'orange') return 45;
  return 0;
}

function transportPressure(signals: FranceCountrySignals): number {
  return clamp(
    scaleCount(signals.railDisruptions, 20, 75)
      + scaleCount(signals.roadIncidents, 120, 25),
  );
}

/** Pannes télécom imprévues récentes (< 24 h) ; source muette (null) : pression 0 par construction (formule inchangée). */
function telecomPressure(signals: FranceCountrySignals): number {
  return clamp(scaleCount(signals.telecomOutages ?? 0, 50_000, 75));
}

function weatherPressure(signals: FranceCountrySignals): number {
  return clamp(
    scaleCount(signals.meteoAlerts, 10, 65)
      + scaleCount(signals.floodAlerts, 10, 35),
  );
}

function fuelPressure(raw: FranceRawData): number {
  return clamp(Math.round(energyStressPressure(raw) * 2.6));
}

function defensePressure(signals: FranceCountrySignals): number {
  return clamp(
    scaleCount(signals.defenseHigh, 4, 35)
      + scaleCount(Math.max(0, signals.defenseAlerts - signals.defenseHigh), 6, 15)
      + scaleCount(signals.jammingSignals, 4, 30)
      + scaleCount(Math.max(0, signals.militaryFlights - 10), 30, 20),
  );
}

function headlinePressure(signals: FranceCountrySignals): number {
  return clamp(
    scaleCount(signals.criticalNews, 8, 65)
      + scaleCount(signals.highNews, 20, 35),
  );
}

function signalPressure(signals: FranceCountrySignals): number {
  return clamp(
    scaleCount(signals.criticalNews + signals.highNews, 15, 40)
      + scaleCount(signals.meteoAlerts + signals.floodAlerts, 30, 22)
      + financeComponent(signals.financeLevel).pressure
      + scaleCount(signals.cyberAlerts, 40, 12),
  );
}

/** Pression cyber du pilier Sécurité (arbitrage 12) : réponse cyber à l'heure et pannes du moment. */
function cyberPressureOf(raw: FranceRawData, nowMs: number): CyberPressureAssessment {
  return computeCyberPressureAssessment(raw.cyber, {
    // Pannes télécom imprévues récentes ; l'entrée électrique fabriquée est retirée (spec 2026-10-08 § 2.3).
    telecomOutageCount: raw.telecomOutages?.summary?.recent ?? 0,
  }, nowMs);
}

function computeFranceRiskPillars(
  raw: FranceRawData,
  signals: FranceCountrySignals,
  isnr: ISNRData | null,
  nowMs: number = Date.now(),
): { continuity: number; defense: number; security: number; signal: number; shock: number } {
  const scores = isnr?.scores ?? [];
  const isnrSocial = avgDim(scores, 'social');
  const isnrInfra = avgDim(scores, 'infra');
  const cyberScore = cyberPressureOf(raw, nowMs).score;

  // Une composante est retirée quand aucune de ses sources ne donne de pression et qu'il en manque au moins une : ce qui a été lu et qui
  // alerte reste compté.
  const read = (value: number, ...sources: string[]): number | null =>
    value === 0 && sources.some((s) => raw.unread?.has(s)) || sources.every((s) => raw.unread?.has(s)) ? null : value;

  // Continuité : énergie + transport + télécom + pannes + météo
  // (transport n'apparaît PLUS dans social pour éviter le double-comptage)
  const continuity = averageWeighted([
    { value: read(ecowattPressure(raw, nowMs), 'ecowatt'), weight: 25 },
    { value: read(fuelPressure(raw), 'carburants', 'petrole'), weight: 20 },
    { value: read(telecomPressure(signals), 'telecom'), weight: 15 },
    { value: read(transportPressure(signals), 'trains', 'routes'), weight: 25 },
    { value: read(Math.max(weatherPressure(signals), isnrInfra), 'vigilance', 'crues'), weight: 15 },
  ]);

  // Défense : aéronefs visibles en ADS-B, navires lents sur un câble, précision GNSS dégradée
  const defense = defensePressure(signals);

  // Sécurité : cyber + headlines critiques + bleed défense
  const security = averageWeighted([
    { value: read(cyberScore, 'cyber'), weight: 45 },
    { value: read(defense, 'militaire'), weight: 30 },
    { value: read(headlinePressure(signals), 'presse'), weight: 25 },
  ]);

  // Signal : pression informationnelle multi-source
  // (remplace l'ancien "social" déconnecté + ancien "information")
  const signal = averageWeighted([
    { value: read(isnrSocial, 'isnr'), weight: 30 },
    { value: read(signalPressure(signals), 'presse'), weight: 40 },
    { value: read(financeComponent(signals.financeLevel).pillar, 'finance'), weight: 15 },
    { value: read(clamp(scaleCount(signals.fireDetections, 15, 50)), 'feux'), weight: 15 },
  ]);

  // Choc : pic soudain (poids réduit dans le score final : 15% au lieu de 25%)
  const shock = clamp(Math.max(
    headlinePressure(signals),
    scaleCount(signals.meteoAlerts + signals.floodAlerts, 8, 55)
      + scaleCount(signals.jammingSignals, 3, 20),
    Math.max(ecowattPressure(raw, nowMs), fuelPressure(raw) >= 70 ? 50 : fuelPressure(raw) >= 45 ? 28 : 0),
  ));

  return { continuity, defense, security, signal, shock };
}

// ─── Score v3 : baseline − déductions progressives (spec §4) ─────────────────

const SCORE_BASELINE = 95;
/** Composante « aéronefs » du pilier Défense (O9) : le libellé du gros chiffre Défense, jamais « au-dessus de la France ». */
const MILITARY_COMPONENT_LABEL = `${MILITARY_FIGURE_LABEL.charAt(0).toUpperCase()}${MILITARY_FIGURE_LABEL.slice(1)}`;
const SCORE_WEIGHTS = { continuity: 0.35, security: 0.30, signal: 0.20, defense: 0.15 } as const;
const NOISE_CEILING = 15;        // sous ce niveau : bruit ambiant (×0,25)
const ESCALATION_FLOOR = 40;     // au-delà : aggravation sur-linéaire (×1,2)
const NOISE_FACTOR = 0.25;
const ESCALATION_FACTOR = 1.2;
const SHOCK_FLOOR = 50;
const SHOCK_FACTOR = 0.25;
const SMOOTHING_ALPHA = 0.5;
const SMOOTHING_BREAK_DELTA = 15;
const CAP_ONE_CRITICAL = 55;
const CAP_TWO_HIGH = 65;
const CAP_ONE_HIGH = 78;

/** Réponse progressive par morceaux : le bruit pèse peu, la vraie pression pèse plein pot. */
export function pillarResponse(value: number): number {
  const v = Math.max(0, value);
  const noise = Math.min(v, NOISE_CEILING) * NOISE_FACTOR;
  const linear = Math.max(0, Math.min(v, ESCALATION_FLOOR) - NOISE_CEILING);
  const escalation = Math.max(0, v - ESCALATION_FLOOR) * ESCALATION_FACTOR;
  return noise + linear + escalation;
}

export interface FranceScoreResult {
  score: number;
  deductions: Record<'continuity' | 'security' | 'signal' | 'defense', number>;
  shockExtra: number;
  situationCap: number | null;
}

export function scoreFromPillars(
  pillars: { continuity: number; security: number; signal: number; defense: number; shock: number },
  situations: ReadonlyArray<{ severity: SituationSeverity }> = [],
  previousScore: number | null = null,
): FranceScoreResult {
  const deductions = {
    continuity: SCORE_WEIGHTS.continuity * pillarResponse(pillars.continuity),
    security: SCORE_WEIGHTS.security * pillarResponse(pillars.security),
    signal: SCORE_WEIGHTS.signal * pillarResponse(pillars.signal),
    defense: SCORE_WEIGHTS.defense * pillarResponse(pillars.defense),
  };
  const shockExtra = Math.max(0, pillars.shock - SHOCK_FLOOR) * SHOCK_FACTOR;
  const total = deductions.continuity + deductions.security + deductions.signal
    + deductions.defense + shockExtra;
  let score = clamp(Math.round(SCORE_BASELINE - total));

  // Lissage EMA — débrayé sur vraie rupture pour ne jamais masquer un choc
  if (previousScore != null && Math.abs(score - previousScore) <= SMOOTHING_BREAK_DELTA) {
    score = Math.round(SMOOTHING_ALPHA * score + (1 - SMOOTHING_ALPHA) * previousScore);
  }

  // Cohérence inter-blocs : le score ne peut pas dire « stable » avec une situation grave affichée
  const criticalCount = situations.filter((s) => s.severity === 'critical').length;
  const highCount = situations.filter((s) => s.severity === 'high').length;
  const situationCap = criticalCount >= 1 ? CAP_ONE_CRITICAL
    : highCount >= 2 ? CAP_TWO_HIGH
    : highCount >= 1 ? CAP_ONE_HIGH
    : null;
  if (situationCap != null && score > situationCap) score = situationCap;

  return { score, deductions, shockExtra, situationCap };
}

function selectDiverseNews(items: NewsItem[], maxItems: number, maxPerSource = 2): NewsItem[] {
  if (maxItems <= 0) return [];

  const selected: NewsItem[] = [];
  const perSource = new Map<string, number>();
  const overflow: NewsItem[] = [];

  for (const item of items) {
    const source = item.source || 'unknown';
    const current = perSource.get(source) ?? 0;
    if (current < maxPerSource) {
      selected.push(item);
      perSource.set(source, current + 1);
      if (selected.length >= maxItems) return selected;
    } else {
      overflow.push(item);
    }
  }

  for (const item of overflow) {
    selected.push(item);
    if (selected.length >= maxItems) break;
  }

  return selected;
}

/**
 * Assembles the energy summary from ecowattResponse + nuclearState + eolienLive.
 * Exact same logic as App.ts buildFranceIntelData() lines ~4730–4783.
 */
function buildEnergySnapshot(raw: FranceRawData, nowMs: number = Date.now()): FranceIntelEnergySummary | null {
  const nationalMix = raw.ecowattResponse?.national ?? null;
  if (!nationalMix) return null;

  const totalMw = nationalMix.total > 0 ? Math.round(nationalMix.total) : null;
  const share = (value: number): number => {
    if (!totalMw || totalMw <= 0) return 0;
    return Math.round((value / nationalMix.total) * 100);
  };

  // Écowatt est un signal NATIONAL (RTE) : le niveau du jour, pas une agrégation régionale.
  const ecowattSignal: EcowattSignal | null = ecowattToday(raw.ecowattResponse?.official, nowMs);

  return {
    ecowattSignal,
    totalMw,
    shares: {
      nuclear: share(nationalMix.nuclear),
      gas: share(nationalMix.gas),
      hydro: share(nationalMix.hydro),
      wind: share(nationalMix.wind),
      solar: share(nationalMix.solar),
      other: share(nationalMix.other),
    },
    nuclearStress: raw.nuclearState?.stress
      ? Math.round(raw.nuclearState.stress.stressRatio * 100)
      : null,
    windGw: raw.eolienLive?.production_gw ?? null,
    windLoadFactor: raw.eolienLive
      ? Math.round(raw.eolienLive.facteur_charge * 100)
      : null,
    // Souveraineté pétrolière
    oilStocksDays: raw.oilDashboard?.stocks.nationalStocksDays ?? null,
    oilVigilanceStatus: raw.oilDashboard?.meta.status ?? null,
    // Tension carburants
    fuelTensionLevel: raw.fuelTensionDashboard?.national.tensionLevel ?? null,
    fuelTensionAnomalyShare: raw.fuelTensionDashboard?.national.anomalyShare ?? null,
    fuelPriceHistory: raw.oilDashboard?.fuelPriceHistory ?? null,
  };
}

// ─── Exported pipeline functions ──────────────────────────────────────────────

function financeSignals(fs: FinancialStabilityResponse | null): Pick<FranceCountrySignals, 'financeLevel' | 'financeSpread' | 'financeCissFr' | 'financeCissEa'> {
  const ciss = fs?.series.find((s) => s.id === 'cissFr');
  const cissEa = fs?.series.find((s) => s.id === 'cissEa');
  const usable = (v: number | null | undefined, status: string | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) && status !== 'unavailable' ? v : null;
  return {
    financeLevel: blockLevel(fs),
    financeSpread: usable(fs?.spread.value, fs?.spread.status),
    financeCissFr: usable(ciss?.value, ciss?.status),
    financeCissEa: usable(cissEa?.value, cissEa?.status),
  };
}

/**
 * Build the flat FranceCountrySignals from raw data arrays.
 * Each field counts relevant items at the appropriate severity threshold.
 */
export function buildFranceSignals(raw: FranceRawData, nowMs: number = Date.now()): FranceCountrySignals {
  const cyberPressure = cyberPressureOf(raw, nowMs);

  return {
    // News
    criticalNews: raw.newsItems.filter((i) => i.threat?.level === 'critical').length,
    highNews: raw.newsItems.filter((i) => i.threat?.level === 'high').length,
    topNewsCount: Math.min(raw.newsItems.length, 20),
    // Météo / crues / feux (severe levels only)
    meteoAlerts: raw.meteoAlerts.filter((a) => a.level === 'orange' || a.level === 'red').length,
    floodAlerts: raw.floodSegments.filter((s) =>
      (s.level === 'orange' || s.level === 'red'),
    ).length,
    fireDetections: raw.activeFires.length,
    meteoRedAlerts: raw.meteoAlerts.filter((a) => a.level === 'red').length,
    floodRedAlerts: raw.floodSegments.filter((s) => s.level === 'red').length,
    fireFoyersConfirmed: (raw.fireFoyers ?? []).filter((f) => f.confirmed && !f.recurrent).length,
    fireFoyersOrange: (raw.fireFoyers ?? []).filter((f) => foyerLevel(f) === 'orange' || foyerLevel(f) === 'rouge').length,
    fireFoyersMajor: (raw.fireFoyers ?? []).filter(isMajorFoyer).length,
    fireFoyersIsolated: (raw.fireFoyers ?? []).filter((f) => !f.confirmed && !f.recurrent).length,
    // Affichage seulement (S3) : la formule ne lit pas ces champs, une source indisponible lui donne des listes vides.
    vigilanceUnavailable: raw.environmentAvailable?.vigilance === false,
    floodsUnavailable: raw.environmentAvailable?.floods === false,
    firesUnavailable: raw.environmentAvailable?.fires === false,
    firesPillLevel: raw.firesPillLevel,
    // Transport
    railDisruptions: raw.railTrains.length,
    // Ancien « critique ou élevé » : NO_SERVICE et SIGNIFICANT_DELAYS, soit les trains supprimés ou retardés.
    railSevere: raw.railTrains.filter((t) => t.effect === 'supprime' || t.effect === 'retard').length,
    roadIncidents: raw.roadEvents.length + raw.urbanJamCount,
    // Infrastructure
    telecomOutages: raw.telecomOutages?.summary?.recent ?? null,
    telecomOutagesLevel: raw.telecomOutages ? telecomLevel(raw.telecomOutages) : null,
    // Cyber (souveraineté § 2.3 ; O1, O6) : alertes CERT-FR en cours, plus les avis qui citent une vulnérabilité ajoutée au catalogue KEV
    // depuis moins de 7 jours ; vulnérabilités exploitées citées par le CERT-FR depuis 30 jours.
    cyberAlerts: cyberPressure.inputs.openAlerts + cyberPressure.inputs.kevAdvisories7d,
    cyberCritical: cyberPressure.inputs.kevCited30d,
    // Défense (§ 2.1, § 2.2) : aéronefs visibles en ADS-B au-dessus de la métropole ; navires lents confirmés sur un câble, AIS frais
    // (une alerte vue une fois reste au panneau, en jaune), comptés par navire et non par alerte (arbitrage FX2 : la veille fait une
    // alerte par navire et par câble) ; mailles à précision GNSS dégradée sur 24 h (phase B). Formules inchangées.
    militaryFlights: raw.militaryFlightsCount,
    maritimeTrafficFrance: raw.maritimeCount,
    defenseAlerts: distinctVessels(raw.cableAlerts),
    defenseHigh: distinctVessels(raw.cableAlerts),
    jammingSignals: raw.gnssDegraded?.rolling24h ?? 0,
    // Affichage seulement (S3) : tuiles et fiche ; la formule ne lit pas ces champs.
    militaryFrench: raw.militaryFrenchCount ?? 0,
    militaryUnavailable: raw.sovereigntyAvailable?.military === false,
    cablesUnavailable: raw.sovereigntyAvailable?.cables === false,
    cyberUnavailable: raw.sovereigntyAvailable?.cyber === false,
    // Aucune grille mesurée (phase A) ou grille inexploitable (phase B) : « non évalué », jamais « 0 » (S3).
    gnssUnavailable: raw.gnssDegraded === null,
    ...(raw.gnssDegraded?.partialHours !== undefined ? { gnssPartialHours: raw.gnssDegraded.partialHours } : {}),
    kevUnavailable: raw.sovereigntyAvailable?.cyber === false || (raw.cyber !== null && isSovereigntyDataLate('kev', raw.cyber.kev.readAt, nowMs)),
    cyberOpenAlerts: cyberPressure.inputs.openAlerts,
    cyberKevAdvisories: cyberPressure.inputs.kevAdvisories7d,
    defensePillLevel: raw.defensePillLevel,
    cyberPillLevel: raw.cyberPillLevel,
    ...(raw.defensePillFromGnss === true ? { defensePillFromGnss: true } : {}),
    // Stabilité financière (spec 2026-10-12) : niveau du bloc, les baisses de marché n'entrent plus dans le score.
    ...financeSignals(raw.financialStability ?? null),
  };
}

/**
 * Compute the four national posture axes from signals + ISNR data.
 * V2 normalized formulas: preserve domain intent while avoiding saturation
 * from raw national totals (outages, fires, headlines, etc.).
 */
export function computeFranceAxes(
  signals: FranceCountrySignals,
  isnr: ISNRData | null,
  raw?: FranceRawData,
  nowMs: number = Date.now(),
): FranceCountryAxes {
  if (!raw) {
    return { continuity: 0, defense: 0, security: 0, signal: 0 };
  }

  const pillars = computeFranceRiskPillars(raw, signals, isnr, nowMs);
  return {
    continuity: pillars.continuity,
    defense: pillars.defense,
    security: pillars.security,
    signal: pillars.signal,
  };
}

/**
 * Build the brief context (all fields except score).
 * Returns Omit<FranceBriefContext, 'score'> — caller adds score separately.
 */
export function buildFranceBriefContext(
  signals: FranceCountrySignals,
  axes: FranceCountryAxes,
  raw: FranceRawData,
  nowMs: number = Date.now(),
): Omit<FranceBriefContext, 'score'> {
  const scores = raw.isnrData?.scores ?? [];
  const isnrComponents = {
    social: avgDim(scores, 'social'),
    security: avgDim(scores, 'security'),
    infra: avgDim(scores, 'infra'),
  };

  const cyberScore = cyberPressureOf(raw, nowMs).score;

  // Niveau maximal parmi les alertes météo (rouge > orange > jaune > vert > aucun)
  const meteoMaxLevel: string | null = (['red', 'orange', 'yellow', 'green'] as const)
    .find((level) => raw.meteoAlerts.some((a) => a.level === level)) ?? null;

  const diverseTopNews = selectDiverseNews(raw.newsItems, 20, 2);

  const topHeadlines = diverseTopNews
    .slice(0, 6)
    .map((n) => n.title.replace(/[\r\n]+/g, ' ').slice(0, 120));

  // Écowatt est un signal NATIONAL (RTE) : le niveau du jour, pas une agrégation régionale.
  const ecowattSignal: string | null = ecowattToday(raw.ecowattResponse?.official, nowMs);

  const energySummary = buildEnergySnapshot(raw, nowMs);

  return {
    axes,
    signals,
    topHeadlines,
    ecowattSignal,
    meteoMaxLevel,
    // CERT-FR indisponible ou en retard : null, dit « non évaluée » au modèle (une absence n'est pas un calme).
    cyberScore: raw.cyber === null ? null : cyberScore,
    isnrComponents,
    energySummary,
  };
}

/**
 * Indice de stabilité v3 (0–100). Baseline 95 − déductions progressives par pilier.
 * Voir docs/superpowers/specs/2026-07-05-refonte-country-intelligence-design.md §4.
 */
export function computeFranceRiskScore(
  axes: FranceCountryAxes,
  raw?: FranceRawData,
  signals?: FranceCountrySignals,
  isnr?: ISNRData | null,
  situations: ReadonlyArray<{ severity: SituationSeverity }> = [],
  previousScore: number | null = null,
  nowMs: number = Date.now(),
): number {
  const pillars = raw && signals
    ? computeFranceRiskPillars(raw, signals, isnr ?? null, nowMs)
    : { continuity: axes.continuity, defense: axes.defense, security: axes.security, signal: axes.signal, shock: 0 };
  return scoreFromPillars(pillars, situations, previousScore).score;
}

/** Détail explicable du score : déductions par pilier + composantes nommées (top 3). */
export function computeFranceScoreBreakdown(
  raw: FranceRawData,
  signals: FranceCountrySignals,
  isnr: ISNRData | null,
  situations: ReadonlyArray<{ severity: SituationSeverity }> = [],
  previousScore: number | null = null,
  nowMs: number = Date.now(),
): FranceScoreBreakdown {
  const pillars = computeFranceRiskPillars(raw, signals, isnr, nowMs);
  const result = scoreFromPillars(pillars, situations, previousScore);

  const scores = isnr?.scores ?? [];
  const isnrSocial = avgDim(scores, 'social');
  const isnrInfra = avgDim(scores, 'infra');
  const cyberScore = cyberPressureOf(raw, nowMs).score;

  const componentsByPillar: Record<FranceScorePillarBreakdown['key'], Array<{ label: string; value: number }>> = {
    continuity: [
      { label: 'Pression électrique', value: ecowattPressure(raw, nowMs) },
      { label: 'Carburants & pétrole', value: fuelPressure(raw) },
      { label: 'Transport', value: transportPressure(signals) },
      { label: 'Télécom', value: telecomPressure(signals) },
      { label: 'Météo / infra', value: Math.max(weatherPressure(signals), isnrInfra) },
    ],
    security: [
      { label: 'Pression cyber', value: cyberScore },
      { label: 'Report défense', value: pillars.defense },
      { label: 'Titres critiques', value: headlinePressure(signals) },
    ],
    signal: [
      { label: 'Tension sociale (ISNR)', value: isnrSocial },
      { label: 'Pression informationnelle', value: signalPressure(signals) },
      { label: 'Stabilité financière', value: financeComponent(signals.financeLevel).pillar },
      { label: 'Feux actifs', value: clamp(scaleCount(signals.fireDetections, 15, 50)) },
    ],
    defense: [
      {
        label: 'Câbles sous-marins',
        value: clamp(scaleCount(signals.defenseHigh, 4, 35)
          + scaleCount(Math.max(0, signals.defenseAlerts - signals.defenseHigh), 6, 15)),
      },
      { label: 'Précision GNSS dégradée (mailles)', value: clamp(scaleCount(signals.jammingSignals, 4, 30)) },
      { label: MILITARY_COMPONENT_LABEL, value: clamp(scaleCount(Math.max(0, signals.militaryFlights - 10), 30, 20)) },
    ],
  };

  const pillarBreakdowns: FranceScorePillarBreakdown[] = (
    ['continuity', 'security', 'signal', 'defense'] as const
  ).map((key) => ({
    key,
    value: pillars[key],
    deduction: Math.round(result.deductions[key] * 10) / 10,
    components: componentsByPillar[key]
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3),
  }));

  return {
    score: result.score,
    baseline: SCORE_BASELINE,
    pillars: pillarBreakdowns,
    shockValue: pillars.shock,
    shockExtra: Math.round(result.shockExtra * 10) / 10,
    situationCap: result.situationCap,
  };
}

/**
 * Situations sans effet sur le score : jamais comptées dans le plafond (une high plafonnerait sinon à 78). ASNR (spec 2026-10-13) ;
 * SOCIAL_ESCALATION (décision du 26/10/2026, rejeu du 12 au 25/10) : fondée sur l'ISNR des 1 000 derniers articles, elle se
 * déclenchait à tort un soir calme (12/10, plafond 78) et pas les jours de crise, que SOCIAL_MOBILISATION et SECURITY_UNREST captent ;
 * elle reste affichée, à titre d'information. CYBER_PRESSURE (24/12/2026) : deux failles de logiciels publiées la même semaine bloquaient la
 * note du pays à 78 pile, un relevé sur trois du 19/11 au 24/12 ; la cyber pèse déjà 45 % du pilier Sécurité, sans plafond en plus.
 * MARITIME_ANOMALY (24/12/2026) : calculée dans le navigateur, seulement quand le visiteur allume les navires ; la note du pays ne
 * dépend pas des couches affichées.
 */
export const SCORE_NEUTRAL_SITUATIONS: ReadonlySet<SituationType> = new Set<SituationType>(['ASNR_CRISIS', 'NUCLEAR_INCIDENT', 'SOCIAL_ESCALATION', 'CYBER_PRESSURE', 'MARITIME_ANOMALY']);

/** Situations passées au score : les types neutres sont écartés. */
export function situationsForScore<T extends { type: SituationType }>(situations: readonly T[]): T[] {
  return situations.filter((s) => !SCORE_NEUTRAL_SITUATIONS.has(s.type));
}

/**
 * Full pipeline: assemble a FranceCountrySnapshot from raw data.
 *
 * Steps:
 * 1. buildFranceSignals
 * 2. computeFranceAxes
 * 3. detectSituations — calculées avant le score, elles alimentent son plafond
 * 4. computeFranceScoreBreakdown — breakdown complet (piliers, déductions) embarqué dans le snapshot
 * 5. buildFranceBriefContext
 * 6. Assemble FranceCountrySnapshot
 */
export function buildFranceCountrySnapshot(
  raw: FranceRawData,
  options?: {
    brief?: StructuredBrief | null;
    briefFreshness?: 'fresh' | 'cached';
    previousScore?: number | null;
    /** Horodatage de référence (ms epoch) pour les signaux datés (Écowatt…). Défaut : Date.now(). */
    now?: number;
  },
): FranceCountrySnapshot {
  const nowMs = options?.now ?? Date.now();
  const signals = buildFranceSignals(raw, nowMs);
  const axes = computeFranceAxes(signals, raw.isnrData, raw, nowMs);
  const situations: DetectedSituation[] = detectSituations(raw, nowMs);
  const scoreBreakdown = computeFranceScoreBreakdown(
    raw, signals, raw.isnrData ?? null, situationsForScore(situations), options?.previousScore ?? null, nowMs,
  );
  const score = scoreBreakdown.score;
  const partialCtx = buildFranceBriefContext(signals, axes, raw, nowMs);
  const briefContext: FranceBriefContext = { ...partialCtx, score };

  // Fallback stubs when raw data is unavailable
  const stability: ISNRData = raw.isnrData ?? {
    scores: [],
    nationalScore: 0,
    timestamp: new Date(),
  };

  return {
    signals,
    axes,
    score,
    scoreBreakdown,
    briefContext,
    situations,
    stability,
    // CERT-FR indisponible ou en retard : null (« n.d. » de l'historique), jamais une pression nulle (une absence n'est pas un calme).
    cyberScore: partialCtx.cyberScore,
    meteo: raw.meteoAlerts,
    topNews: selectDiverseNews(raw.newsItems, 20, 2),
    energy: buildEnergySnapshot(raw, nowMs),
    timeline: raw.timeline,
    brief: options?.brief,
    briefLang: raw.briefLang,
    briefFreshness: options?.briefFreshness,
  };
}
