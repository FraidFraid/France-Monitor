import type { LineString, MultiLineString, Polygon } from 'geojson';

// ═══ Threat & Classification ═══

export type ThreatLevel = 'critical' | 'high' | 'medium' | 'low' | 'info';

/** Temporalité d'un article ou d'un événement (axe « urgency » du CAP, spec 2026-09-28 § 4.1). */
export type EventTemporality = 'en_cours' | 'passe' | 'a_venir';

/** Zone d'un article ou d'un événement. */
export type EventZone = 'france' | 'etranger' | 'indeterminee';

/** Motif d'abaissement de la gravité (spec 2026-09-28 § 4.1). */
export type ClassificationReason =
  | 'declencheur_hors_titre'
  | 'metaphore'
  | 'passe'
  | 'hypothetique'
  | 'etranger'
  | 'non_confirme';

export type EventCategory =
  | 'social'
  | 'security'
  | 'energy'
  | 'weather'
  | 'transport'
  | 'infrastructure'
  | 'health'
  | 'general'
  | 'finance'
  | 'floods'
  | 'fires'
  | 'cyber';

export interface ThreatClassification {
  level: ThreatLevel;
  category: EventCategory;
  confidence: number;
  source: 'keyword' | 'ml' | 'llm';
}

// ═══ Feeds & News ═══

export interface Feed {
  name: string;
  url: string;
  type?: 'general' | 'economy' | 'tech' | 'sport' | 'politics';
  region?: string;
  tier: number;
}

export interface NewsItem {
  id: string;
  source: string;
  title: string;
  link: string;
  pubDate: Date;
  isAlert: boolean;
  tier?: number;
  feedRegion?: string;  // Region from the feed config (e.g. "Bretagne"), used as geocoding fallback
  threat?: ThreatClassification;
  lat?: number;
  lon?: number;
  locationName?: string;
  summary?: string;
  aiSummary?: string;
  aiSummaryStatus?: 'pending' | 'done' | 'failed';  // Status of AI summary generation
  // Champs additifs du scoring serveur Jev (TypeSafe) — optionnels : absents
  // tant que /api/news n'a pas scoré l'item (NEWS_SCORING='off', ou colonnes
  // pas encore migrées). Voir api/_lib/jev-policy.js#derive et docs/audit-2026-09-chargement-jev-ui.md §4.5.
  relevance?: number;         // 0..1, pertinence stratégique jugée par Jev
  noise?: boolean;            // true = à masquer par défaut (hors sujet / fait divers isolé)
  alertable?: boolean;        // true = remplit les critères d'alerte (cf. jev-policy.derive)
  scope?: string;             // 'commune' | 'departement' | 'region' | 'national' | 'international' | 'unknown'
  scoredBy?: 'keywords' | 'groq' | 'jev' | 'llm';  // moteur ayant produit category/severity/confidence
  /** Événement consolidé de rattachement (serveur, spec 2026-10-14) ; absent en repli flux directs. */
  eventId?: number;
  /** Lu dans le flux du média par le navigateur, faute de réponse du serveur : affiché, jamais compté dans la note (24/12/2026). */
  direct?: true;
}

// ═══ Time & Filters ═══

export type TimeRange = '1h' | '6h' | '24h' | '48h' | '7d' | 'all';

export interface MapLayers {
  newsGroup: boolean;
  news: boolean;
  /** Événements consolidés en cours (v2, spec 2026-09-29 § 5). */
  events: boolean;
  alerts: boolean;
  energySystems: boolean;
  dromEnergy: boolean;
  powerGrid: boolean;
  hydroBackbone: boolean;
  windMonitor: boolean;
  biomethaneSites?: boolean;
  mineGasSites?: boolean;
  health: boolean;
  healthOscour: boolean;
  healthApl: boolean;
  hospitals: boolean;
  environmentGroup: boolean;
  environmental: boolean;
  /** Crues : tronçons Vigicrues et stations Hub'Eau (spec 2026-10-04 environnement § 2.2), séparée de la vigilance météo. */
  floods: boolean;
  weatherRadar: boolean;
  fires: boolean;
  /** Environnement, phase B (spec 2026-10-04 § 3) : sécheresse (VigiEau), qualité de l'air (Atmo France), séismes (BCSF-RéNaSS). */
  drought: boolean;
  airQuality: boolean;
  earthquakes: boolean;
  /** Environnement, catastrophes GDACS (spec 2026-10-12). */
  disasters: boolean;
  traffic: boolean;
  trafficRoad: boolean;
  trafficMaritime: boolean;
  trafficAir: boolean;
  trafficRail: boolean;
  metroLoad: boolean;
  sovereignty: boolean;
  military: boolean;
  subseaCables: boolean;
  outages: boolean;
  outagesElec: boolean;
  outagesTelecom: boolean;
  outagesInternet: boolean;
  outagesCloud: boolean;
  /** Manifestations : agenda militant Démosphère et signal de la presse GDELT (spec 2026-10-17 manifestations). */
  protests: boolean;
  /** Criminalité : délinquance enregistrée SSMSI, départements et villes de 20 000 habitants et plus (spec 2026-10-17 criminalité). */
  crime: boolean;
  /** Webcams publiques recensées (OSM, data.gouv.fr), état des liens vérifié au recensement (scripts/build-webcams.mjs). */
  webcams: boolean;
  /** En bref de l'onglet Environnement : synthèse décideur et enjeux exposés aux phénomènes en cours (spec 2026-10-20). */
  envBrief: boolean;
  /** Sites Seveso (Géorisques) et leur exposition aux phénomènes en cours, onglet Environnement (20/10/2026). */
  seveso: boolean;
  /** Pollens : indice pollen Atmo France par département, J à J+2, onglet Environnement (20/10/2026). */
  pollens: boolean;
  /** En bref des autres onglets (Vue générale, Énergie, Sécurité, Santé, Transports) : synthèse décideur, sans dessin (20/10/2026). */
  brief: boolean;
  /** Flux piétons : prévisions modélisées autour des rassemblements annoncés, publiées par flux_osint (data/flux-pietons/). */
  pedestrianFlows: boolean;
  stability: boolean;
  cyber: boolean;
  gasNetwork: boolean;
  oilNetwork: boolean;
  nuclearFleet: boolean;
  elus?: boolean;
}

export type LayerRole = 'groupMaster' | 'child' | 'standalone';

export interface LayerConfig<L = unknown> {
  id: keyof MapLayers;
  groupId?: string;           // Ex: 'health'
  role: LayerRole;
  label?: string;
  dependsOnGroup?: boolean;   // Si false, visible même si le master du groupe est OFF
  legend?: L;                 // Pointeur vers la configuration de la légende
}

export interface FilterState {
  timeRange: TimeRange;
  categories: EventCategory[];
  threatLevels: ThreatLevel[];
  layers: MapLayers;
  searchQuery: string;
  // History mode
  mode: 'live' | 'history';
  historyPeriod?: '7d' | '30d' | '90d';
  historyCategory?: EventCategory | null;
  historyDate?: string | null;
  historyRegion?: string | null;
}

export interface HistoryBucket {
  t: string;          // ISO timestamp (truncated to day/week)
  category: string | null;
  severity: string | null;
  count: number;
}

export interface NewsHistoryResponse {
  buckets: HistoryBucket[];
  from: string;
  to: string;
  bucket: 'hour' | 'day' | 'week';
}


// ═══ Energy (Ecowatt) ═══

/**
 * Niveau du signal Écowatt OFFICIEL de RTE, national par nature (il n'existe pas de signal
 * Écowatt régional) : dvalue 1 = vert, 2 = orange (système électrique tendu), 3 = rouge
 * (système très tendu, coupures possibles).
 */
export type EcowattSignal = 'green' | 'orange' | 'red';

/** Pas horaire Écowatt (hvalue) : 0 = vert avec production décarbonée (API v5), 1 vert, 2 orange, 3 rouge. */
export type EcowattHourValue = 0 | 1 | 2 | 3;

export interface EcowattOfficialDay {
  /** Jour concerné, heure de Paris, « AAAA-MM-JJ ». */
  date: string;
  level: EcowattSignal;
  /** Message du jour publié par RTE (« Pas d'alerte. »…), texte brut. */
  message: string;
  /** 24 pas horaires, de 0 h à 23 h (heure de Paris). */
  hours: EcowattHourValue[];
}

export interface EcowattOfficial {
  /**
   * 'rte' : API Écowatt v5 de RTE (jour J à J+3, temps réel).
   * 'odre' : jeu open data RTE « nouveau_signal_ecowatt » sur ODRÉ, repli : jours PASSÉS
   * seulement (J-1 au mieux), jamais présenté comme le signal du jour.
   */
  source: 'rte' | 'odre';
  /** Dernière génération du fichier par RTE (ISO 8601), null si inconnue. */
  generatedAt: string | null;
  /** Jours triés par date croissante. */
  days: EcowattOfficialDay[];
}

export interface RegionEnergyStats {
  regionCode:          string;     // code INSEE région (ex: "11")
  regionName:          string;
  updatedAt:           Date;
  consumptionMW:       number;
  consumptionDeltaPct: number;     // variation vs même heure J-1 (%)
  production:          EnergyMix;  // réutilise le type existant
  lowCarbonPct:        number;     // (nucleaire+hydro+eolien+solaire) / total
  carbonIntensity:     number;     // gCO₂/kWh estimé
}

export interface InterconnectionFlowStats {
  id:                    string;   // "FR-ES", "FR-DE", etc.
  label:                 string;   // "France → Espagne"
  direction:             'export' | 'import' | 'balanced';
  powerMW:               number;   // positif = export FR
  capacityMW:            number;   // NTC de l'interconnexion
  utilizationPct:        number;
  dailyBalanceMWh:       number;   // solde estimé J en cours
  dailyBalancePrevMWh:   number;   // solde estimé J-1
  summary:               string;   // phrase générée
  updatedAt:             Date;
}

export interface InterconnectionFlow {
  country: string;
  flowMW: number; // positive = import INTO France, negative = export FROM France (convention éCO2mix)
  coordinates: [number, number]; // target coordinates outside France
}

/**
 * Données électriques : signal Écowatt officiel (national, RTE) + mix éco2mix par région et
 * national + échanges aux frontières (ODRÉ). Le mix régional n'est PAS une vigilance : une
 * région importatrice (Île-de-France…) l'est structurellement.
 */
export interface EcowattResponse {
  /** Signal Écowatt officiel ; null si RTE et le repli open data sont indisponibles. */
  official: EcowattOfficial | null;
  mixes: Record<string, EnergyMix>;
  national: EnergyMix;
  interconnections: InterconnectionFlow[];
  /** Réseau national éCO2mix ; null si indisponible. */
  grid: GridSnapshot | null;
}

/** Production par filière, MW ; null si la source ne l'a pas publiée. */
export interface GridMix {
  nuclear: number | null;
  hydro: number | null;
  wind: number | null;
  solar: number | null;
  /** gaz + fioul + charbon */
  thermal: number | null;
  bio: number | null;
}
/** Détail de l'hydraulique éCO2mix (MW) ; pompage tel que publié (≤ 0 quand les STEP pompent). */
export interface GridHydroDetail { runOfRiver: number | null; lakes: number | null; stepTurbine: number | null; pumping: number | null }
/** Éolien terrestre et en mer (MW). */
export interface GridWindDetail { onshore: number | null; offshore: number | null }
export interface GridPoint { at: number; consumptionMw: number | null; forecastMw: number | null; windMw: number | null }
/** Réseau national éCO2mix (ODRÉ, pas de 15 min) au dernier quart d'heure mesuré. */
export interface GridSnapshot {
  /** Heure de la donnée (ms epoch). */
  dataTime: number;
  consumptionMw: number | null;
  forecastMw: number | null;
  co2gPerKwh: number | null;
  /** Solde physique, positif = import (convention éCO2mix). */
  netImportMw: number | null;
  mix: GridMix;
  hydroDetail: GridHydroDetail;
  windDetail: GridWindDetail;
  /** Journée de Paris en cours, ordre croissant ; réalisé null pour les quarts d'heure à venir. */
  day: GridPoint[];
}

export interface EnergyMix {
  timestamp: Date;
  nuclear: number;
  wind: number;
  solar: number;
  hydro: number;
  gas: number;
  other: number;
  total: number;
}

// ═══ Weather (Météo-France) ═══

export type MeteoVigilanceLevel = 'green' | 'yellow' | 'orange' | 'red';

export type MeteoRiskType =
  | 'wind'
  | 'rain-flood'
  | 'thunderstorm'
  | 'flood'
  | 'snow-ice'
  | 'heat'
  | 'cold'
  | 'avalanche'
  | 'wave-surge';

export interface MeteoAlert {
  department: string;
  departmentCode: string;
  level: MeteoVigilanceLevel;
  risks: MeteoRiskType[];
  startDate?: Date;
  endDate?: Date;
}

export const RISK_LABELS: Record<string, string> = {
  'wind': 'Vent violent',
  'rain-flood': 'Pluie-inondation',
  'thunderstorm': 'Orages',
  'flood': 'Crues',
  'snow-ice': 'Neige-verglas',
  'heat': 'Canicule',
  'cold': 'Grand froid',
  'avalanche': 'Avalanches',
  'wave-surge': 'Vagues-submersion',
};


// ═══ Floods (Vigicrues) ═══

export type FloodVigilanceLevel = 'green' | 'yellow' | 'orange' | 'red';

// ═══ Copernicus / Satellite ═══

/** Used by copernicus.ts buildEoBrowserUrl() and EO Browser CTA links in popups. */
export type SatelliteCollection = 'sentinel-2-l2a' | 'sentinel-1-grd';

export type SatelliteSourceType = 'news' | 'flood';

export interface CopernicusScene {
  id: string;
  datetime: string;
  cloudCover?: number;
  thumbnailUrl?: string;
  cogUrl?: string;
  bbox: [number, number, number, number];
  collection: SatelliteCollection;
}

export interface SatelliteViewRequest {
  bbox: [number, number, number, number];
  sourceType: SatelliteSourceType;
  title?: string;
  point?: [number, number];
  geometry?: LineString | MultiLineString;
  preferredCollection?: SatelliteCollection;
  eventDate?: Date;
}

export type SentinelNdwiDateInput =
  | string
  | {
    from: string;
    to: string;
  };

export interface SentinelNdwiResponse {
  sceneId: string;
  acquisitionDate: string;
  cloudCoverage: number | null;
  imageUrl?: string;
  tileUrl?: string;
}

export interface SentinelNdwiRequest {
  aoi: Polygon;
  date: SentinelNdwiDateInput;
  maxCloudCoverage?: number;
}

// ═══ Fires (NASA FIRMS) ═══

export interface MtgFrpMetadata {
  readonly observedAt: string;
  readonly fetchedAt: number;
  readonly cadenceMinutes: 10;
  readonly attribution: 'EUMETSAT LSA SAF · CC BY 4.0';
  readonly demonstration: true;
}

export type FireObservationRuntimeStatus =
  | 'loading'
  | 'ok'
  | 'stale'
  | 'not-configured'
  | 'error';

export interface FireObservationFeedState {
  readonly status: FireObservationRuntimeStatus;
  readonly observedAt: number | null;
  readonly fetchedAt: number | null;
  readonly source: string;
  readonly detail?: string;
}

export interface ActiveFire {
  id: string;
  latitude: number;
  longitude: number;
  bright_ti4: number;
  scan: number;
  track: number;
  acq_date: string;
  acq_time: string;
  satellite: string;
  confidence: string;
  version: string;
  bright_ti5: number;
  frp: number;
  daynight: string;
}

/**
 * Un incident feu = cluster DBSCAN de détections VIIRS proches spatio-temporellement.
 * Centroïde pondéré par FRP, enveloppe bbox, stats agrégées.
 */
export interface FireIncident {
  id: string;                       // hash déterministe du cluster
  centroidLat: number;              // centroïde pondéré FRP
  centroidLon: number;
  bboxMinLat: number;               // enveloppe englobante
  bboxMaxLat: number;
  bboxMinLon: number;
  bboxMaxLon: number;
  detectionsCount: number;
  frpMean: number;                  // MW
  frpMax: number;
  frpTotal: number;
  confidenceMax: 'high' | 'nominal' | 'low';
  startDatetime: string;            // ISO 8601 UTC
  endDatetime: string;
  durationMinutes: number;
  satellites: string[];             // ex: ['SNPP', 'NOAA-20']
  hasNightDetection: boolean;
  nearUrban: boolean;               // dans un rayon de 15 km d'une zone urbaine/industrielle
  clusterMethod: 'dbscan';
  epsKm: number;
  minPoints: number;
  score: FireIncidentScore;
  detectionIds: string[];           // IDs des ActiveFire membres
}

/**
 * Score de sévérité et d'impact pour un incident feu.
 * severityScore : intensité intrinsèque (FRP, persistance, confiance).
 * impactScore   : risque contextuel (zones urbaines, infra critique, nuit).
 */
export interface FireIncidentScore {
  severityScore: number;   // 0–100
  impactScore: number;     // 0–100
  labels: string[];        // ex: ['high_frp', 'persistent', 'near_urban', 'night', 'multi_satellite']
}

/** Niveau de source, indépendant de sa fiabilité (§12.2 du design). */
export type SourceLevel = 'primary' | 'secondary' | 'tertiary';

/** Fiabilité de la source, code Admiralty simplifié (§12.1). */
export type Reliability = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

/** Crédibilité de l'information : DÉRIVÉE à l'assemblage, jamais stockée (§12.1). */
export type Credibility = 1 | 2 | 3 | 4 | 5 | 6;

export type ImpactFactKind =
  | 'area_ha' | 'evacuated' | 'dwellings_destroyed' | 'injured'
  | 'evacuation_order' | 'road_closed' | 'rail_disrupted';

/**
 * Un fait d'impact déclaré. L'unité est LE FAIT, pas le nombre :
 * `value` est nul pour un ordre d'évacuation (§3.4).
 */
export interface ImpactFact {
  id: number;
  kind: ImpactFactKind;
  value: number | null;
  unit: string | null;
  quote: string;              // phrase source verbatim — obligatoire (§3.3)
  sourceUrl: string;
  sourceName: string;
  sourceLevel: SourceLevel;
  reliability: Reliability;
  hedged: boolean;
  provisional: boolean;
  observedAt: string;
  communes: string[];
  credibility?: Credibility;  // calculée par buildDossier
  corroboration?: string[];   // sources indépendantes (§12.3)
  /**
   * Traçabilité de l'extraction (§3.1) : `'pattern'` (motifs déterministes,
   * Task 1) ou `'llm'` (relecture Ollama, Task 9). Optionnel car les faits
   * produits avant l'ajout de ce champ n'en portent pas — absence à traiter
   * comme `'pattern'`, jamais comme une valeur par défaut fabriquée.
   */
  method?: 'pattern' | 'llm';
}

/**
 * Un incident dont la géographie administrative a été résolue.
 * `FireIncident` ne porte QUE des coordonnées : le rattachement commune/département
 * exige un appel réseau (geo.api.gouv.fr), donc il vit dans un type distinct
 * produit par resolveIncidentGeography (Task 10).
 */
export interface LocatedFireIncident extends FireIncident {
  deptCodes: string[];
  communes: string[];
}

/** Dossier d'incident : observé et déclaré côte à côte, jamais fusionnés (§12.5). */
export interface WildfireDossier {
  incident: FireIncident;
  severity: SituationSeverity;
  deptCodes: string[];        // un incident peut en couvrir plusieurs (§3.5)
  communes: string[];
  facts: ImpactFact[];
  /** Séries par genre, ordonnées dans le temps. Aucune valeur réconciliée (§12.4). */
  series: Record<ImpactFactKind, ImpactFact[]>;
}

export interface WaterLevel {
  stationCode: string;
  stationName: string;
  level: number;
  timestamp: Date;
  trend: 'rising' | 'stable' | 'falling';
}

// ═══ Map & Geo ═══

export interface MapViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface ViewPreset {
  name: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
}

export interface InfrastructurePoint {
  id: string;
  name: string;
  type: 'nuclear' | 'thermal' | 'hydro' | 'dam' | 'substation' | 'gas-terminal' | 'gas-storage' | 'refinery' | 'oil-depot';
  coordinates: [number, number]; // [lng, lat]
  status?: 'active' | 'maintenance' | 'shutdown';
  capacity?: number;
  capacityUnit?: string;
  operator?: string;
  voltageKv?: number;
  fuelType?: string;
  storageCapacityHm3?: number;
  throughputKbpd?: number;
  notes?: string;
  /** Couleur CSS override (ex. pour statut nucléaire dynamique RTE). */
  colorOverride?: string;
  /** État de l'énergie (spec 2026-10-15), porté sur la carte pour la légende et le masquage. */
  energyState?: import('../services/energy-state.ts').EnergyState;
}

export type HydraulicAssetType =
  | 'hydro_production'
  | 'step_storage'
  | 'water_regulation';

export type HydraulicAssetSubtype =
  | 'dam'
  | 'reservoir'
  | 'pumped_storage'
  | 'run_of_river';

export type HydraulicTrend = 'low' | 'normal' | 'high' | 'stress';
export type HydraulicSignalSource = 'DERIVED_CONTEXT_ONLY' | 'DERIVED_REAL_MEASURE_SUPPORT';
export type HydraulicMeasuredSupportLevel = 'none' | 'partial' | 'strong';
export type HydraulicDataFreshness = 'fresh' | 'aging' | 'stale' | 'unavailable';
export type HydraulicObservationTrend = 'rising' | 'falling' | 'stable' | 'mixed' | 'unavailable';

export type HydraulicLocationAccuracy = 'site' | 'commune' | 'approx';

export interface HydraulicBackboneAsset {
  id: string;
  name: string;
  type: HydraulicAssetType;
  subtype: HydraulicAssetSubtype;
  location: {
    lat: number;
    lon: number;
    region: string;
    country: 'FR';
  };
  capacity_mw: number | null;
  reservoir_volume: number | null;
  operator: string | null;
  river: string | null;
  commune?: string | null;
  department?: string | null;
  technology?: string | null;
  head_m?: number | null;
  annual_generation_gwh?: number | null;
  location_accuracy?: HydraulicLocationAccuracy;
  official_name?: string | null;
  source_date?: string | null;
  verification_sources?: string[];
  criticality_score: number;
  signals: {
    hydro_trend: HydraulicTrend;
    last_update: string;
    signalSource: HydraulicSignalSource;
    dataFreshness: HydraulicDataFreshness;
    measuredSupportLevel: HydraulicMeasuredSupportLevel;
    hydroTrend: HydraulicObservationTrend;
    observationTimestamp: string | null;
    confidence: number;
    measuredStationCount: number;
    sourceDetail: string | null;
    /** Cause principale du signal (« crue vigilance orange », « débit en hausse »…) ; null sans cause identifiée. */
    cause?: string | null;
  };
  selection_reason?: string;
}

// ═══ Nuclear Sites (RTE / ASN) ═══

export type NuclearStatus =
  | 'operational'
  | 'planned_outage'
  | 'forced_outage'
  | 'decommissioning';

export interface NuclearSiteStats {
  /** Nom du site (ex. "Gravelines") */
  name: string;
  /** Région administrative */
  region: string;
  /** Nombre de réacteurs */
  reactorCount: number;
  /** Puissance nette installée totale (MW) */
  totalNetCapacityMW: number;
  /** Description courte des types de réacteurs (ex. ["4 x 1300 MW (P4)"]) */
  reactorTypes: string[];
  /** Années de mise en service de chaque réacteur */
  commissioningYears: number[];
  /** État opérationnel du site */
  status: NuclearStatus;
  /** Production instantanée en MW (si connue) */
  currentOutputMW?: number;
  /** Taux d'utilisation actuel en % */
  loadFactorPct?: number;
  /** Production annuelle récente en TWh (moyenne) */
  annualGenerationTWh?: number;
  /** Info prolongation durée de vie (ex. "Prolongation 50 ans approuvée") */
  lifetimeExtension?: string;
  /** URL fiche sûreté ASN */
  asnLink?: string;
  /** Timestamp ISO des données RTE/éCO2mix */
  updatedAt?: string;
}

export interface NuclearUnitReference {
  id: string;
  plantId: string;
  plantName: string;
  unitName: string;
  nominalPowerMW: number;
  aliases?: string[];
}

// ═══ Nuclear Module (RTE Layer 1 + REMIT Layer 2 + Correlation Layer 3) ═══

export type ReactorAvailabilityStatus =
  | 'AVAILABLE'
  | 'REDUCED'
  | 'OUTAGE_PLANNED'
  | 'OUTAGE_UNPLANNED'
  | 'UNKNOWN';

/** Indisponibilité structurée RTE (Layer 1 — OAuth2 API) */
export interface NuclearUnavailability {
  id: string;
  plantName: string;          // ex. "Gravelines"
  unitName: string;           // ex. "GRAVELINES-1" (nom RTE normalisé)
  nominalPowerMW: number;
  availablePowerMW: number;
  status: ReactorAvailabilityStatus;
  startDate: Date;
  endDate: Date | null;
  type: 'PLANNED' | 'UNPLANNED' | 'FORCE_MAJEURE';
  updatedAt: Date;
  /** Version du message RTE (la plus haute fait foi) */
  version?: number;
  /** ACTIVE | INACTIVE | DISMISSED (RTE) */
  eventStatus?: string;
}

/** Signal REMIT filtré pour le nucléaire (Layer 2 — IIP RSS) */
export interface NuclearRemitSignal {
  id: string;
  plantName: string;
  unitName: string | null;
  classifiedAs:
    | 'UNPLANNED_OUTAGE'
    | 'PLANNED_MAINTENANCE'
    | 'RESTART'
    | 'EXTENSION'
    | 'OTHER';
  capacityMW: number | null;
  publishedAt: Date;
  title: string;
  link: string;
  /** false par défaut dans nuclear-remit.ts, résolu dans nuclear-correlation.ts */
  confirmedByRTE: boolean;
  matchConfidence: number; // 0–1
}

/** Signal REMIT non reflété dans les données RTE structurées */
export interface UnconfirmedRemitSignal {
  remitSignal: NuclearRemitSignal;
  reason: string;
  confidence: number;
}

/** Score de tension nucléaire (Layer 3) */
export interface NuclearStressScore {
  installedCapacityMW: number;
  /** Toutes indisponibilités comprises, maintenance programmée incluse. */
  availableCapacityMW: number;
  /** Puissance perdue en arrêts imprévus seuls (fortuits, force majeure), une fois par tranche. */
  unplannedLostMW: number;
  /** unplannedLostMW / installé : la maintenance programmée n'y entre pas. */
  stressRatio: number;
  /** Paliers du panneau Parc nucléaire : TENSION dès 3 GW perdus en arrêts imprévus, CRITIQUE dès 6 GW. */
  level: 'NORMAL' | 'TENSION' | 'CRITIQUE';
  gridTensionRisk: boolean;
  updatedAt: Date;
  freshness: 'quasi-realtime' | 'stale' | 'unavailable';
}

/** État global du module nucléaire */
export interface NuclearState {
  unavailabilities: NuclearUnavailability[];
  remitSignals: NuclearRemitSignal[];
  unconfirmedSignals: UnconfirmedRemitSignal[];
  stress: NuclearStressScore | null;
  rteAvailable: boolean;
  remitAvailable: boolean;
  remitStatus: 'ok' | 'empty' | 'html' | 'loading' | 'unavailable';
  fetchedAt: Date;
  /** Heure de lecture des indisponibilités RTE (serveur ou cache), distincte de la construction de l'état */
  rteFetchedAt?: Date;
  /** Heure de lecture du flux REMIT (IIP) */
  remitFetchedAt?: Date;
}

// ═══ Military (Def & Sec) ═══

export type FrenchMilitaryOperator =
  | 'armee-air'      // Armée de l'Air et de l'Espace
  | 'marine'         // Marine Nationale
  | 'gendarmerie'    // Gendarmerie Nationale (Aviation)
  | 'alat'           // Aviation Légère de l'Armée de Terre
  | 'securite-civile' // Sécurité Civile
  | 'douanes'        // Direction générale des douanes
  | 'unknown';

export type FrenchAircraftType =
  | 'fighter'
  | 'transport'
  | 'tanker'
  | 'awacs'
  | 'patrol'
  | 'helicopter'
  | 'trainer'
  | 'drone'
  | 'liaison'
  | 'unknown';

export interface AirTrafficFlight {
  id: string;
  callsign: string;
  longitude: number;
  latitude: number;
  altitude: number;
  speed: number;
  heading: number;
  registration?: string;
  aircraftType?: string;
  aircraftModel?: string;
  operator?: string;
  category?: string;
  originAirport?: string;
  destinationAirport?: string;
  eta?: number;
  lastSeen?: number;
  onGround?: boolean;
  /** Code transpondeur (squawk) tel qu'OpenSky le publie ; 7500, 7600 et 7700 sont des urgences. */
  squawk?: string;
  /** Numéro de vol commercial (« AF 1234 ») déduit de l'indicatif d'une compagnie connue (03/11/2026). */
  flightNumber?: string;
  /** Pays d'immatriculation de l'appareil (OpenSky, en anglais : « France », « Ireland »). */
  originCountry?: string;
  /** Taux vertical en pieds par minute (positif : montée), absent si non transmis. */
  verticalRateFtMin?: number;
  source: string;
  anomalies?: AirTrafficAnomaly[];
  nearbyAirportIata?: string;
  nearbyAirportName?: string;
  nearbyAirportDistanceKm?: number;
}

export interface AirTrafficAnomaly {
  type: 'holding' | 'go-around' | 'reroute-probable';
  label: string;
  severity: ThreatLevel;
  details?: string;
  airportIata?: string;
}

export interface MilitaryBase {
  id: string;
  name: string;
  type: 'air' | 'navy' | 'army' | 'joint' | 'fortification' | 'other';
  coordinates: [number, number]; // [lng, lat]
  /** Sous-type enrichi (aeronavale, commandement, fortification, etc.) */
  subtype?: string;
  /** Tier de visibilité (1=zoom 3+, 2=zoom 5+, 3=zoom 8+) */
  tier?: number;
}

// ═══ Finance (Bourse) ═══

export interface MarketData {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  trend: 'up' | 'down' | 'flat';
  lastUpdated: Date;
  history?: number[];
  category?: 'indices' | 'defense' | 'services' | 'devises';
}

// ═══ Finance : stabilité financière (BCE + écart OAT-Bund, spec 2026-10-12) ═══

/** État d'une partie du bloc : à jour, servie en retard (avec sa date) ou absente. */
export type FinancialSourceStatus = 'ok' | 'stale' | 'unavailable';

/** Observation datée (date de valeur AAAA-MM-JJ). */
export interface FinancialPoint {
  date: string;
  value: number;
}

export type EcbSeriesId = 'cissFr' | 'cissEa' | 'estr' | 'eurusd';

/** Série quotidienne de la BCE : dernière valeur, sa date et les 90 dernières observations (ordre chronologique). */
export interface EcbSeries {
  id: EcbSeriesId;
  value: number | null;
  date: string | null;
  history: FinancialPoint[];
  status: FinancialSourceStatus;
  error: string | null;
}

export type PolicyRateId = 'depot' | 'refi';

/** Taux directeur de la BCE : valeur, date d'effet du dernier changement et taux précédent. */
export interface PolicyRate {
  id: PolicyRateId;
  value: number | null;
  since: string | null;
  previous: number | null;
  status: FinancialSourceStatus;
  error: string | null;
}

/** Écart de taux à 10 ans France-Allemagne (points) : relevé de marché et un point par jour enregistré. */
export interface OatBundSpread {
  value: number | null;
  fr10y: number | null;
  de10y: number | null;
  readAt: string | null;
  history: FinancialPoint[];
  status: FinancialSourceStatus;
  error: string | null;
}

/** Réponse de GET /api/finance/stability. */
export interface FinancialStabilityResponse {
  readAt: string;
  series: EcbSeries[];
  rates: PolicyRate[];
  spread: OatBundSpread;
  /** Repère officiel (BCE, taux à 10 ans mensuels France et Allemagne) ; absent ou null s'il n'est pas lisible. */
  officialSpread?: OfficialSpread | null;
  errors: string[];
}

/** Écart OAT-Bund officiel d'un mois (BCE, moyenne mensuelle des taux à 10 ans « pour la convergence »). */
export interface OfficialSpread { month: string; fr10y: number; de10y: number; value: number }

// ═══ Finance (Matières premières) ═══

export interface CommodityData extends Omit<MarketData, 'history' | 'category'> {
  history: number[];  // Required (Omit+redeclaration — TypeScript strict interdit d'affiner un champ optionnel via extends direct)
  category: 'energy' | 'metals' | 'agro';
  unit: string;       // '$/bbl', '$/oz', '$/MMBtu', '¢/bu', '$/lb'
}

// ═══ Data Freshness & Watchdog ═══

/**
 * Vérité intrinsèque de la donnée exposée par une source.
 *
 * TEMPS_REEL     — flux live mis à jour en continu (< quelques minutes)
 * HISTORIQUE     — agrégats statistiques ou archives (jour/mois/an)
 * CACHE_FIGE     — dernière valeur connue, source injoignable
 * RECONSTRUIT    — calculé / estimé à partir d'autres signaux
 * INDISPONIBLE   — source en échec, aucune donnée servie
 */
export type DataFreshness =
  | 'TEMPS_REEL'
  | 'HISTORIQUE'
  | 'CACHE_FIGE'
  | 'RECONSTRUIT'
  | 'INDISPONIBLE';

/** Labels d'affichage correspondant à chaque DataFreshness */
export const DATA_FRESHNESS_LABELS: Record<DataFreshness, string> = {
  TEMPS_REEL:  'À JOUR',
  HISTORIQUE:  'HISTORIQUE',
  CACHE_FIGE:  'CACHE FIGÉ',
  RECONSTRUIT: 'RECONSTRUIT / ESTIMÉ',
  INDISPONIBLE:'INDISPONIBLE',
};

export interface DataSourceStatus {
  name: string;
  lastUpdate: Date | null;
  status: 'ok' | 'stale' | 'error' | 'loading';
  error?: string;
  detail?: string;
  /** Vérité intrinsèque de la donnée (indépendante du statut de fetch) */
  freshness?: DataFreshness;
  /**
   * Période réelle d'une donnée hebdomadaire ou annuelle (« S39 · publiée le 30/09 », « millésime 2024 ») : affichée à la
   * place de l'âge relatif et du libellé « temps réel » (spec 2026-10-03 S1).
   */
  period?: string;
  // ── Watchdog metrics (optionnels, rétrocompatibles) ──
  lastSuccess?: Date | null;
  lastError?: Date | null;
  cacheAgeMs?: number | null;      // ms depuis le dernier fetch réussi
  fetchCount?: number;             // total de fetches tentés (session)
  failureCount?: number;           // total d'échecs cumulés (session)
  fallbackCount?: number;          // nombre de fallbacks activés (session)
  responseTimeMs?: number | null;  // durée du dernier fetch réussi (ms)
}

/**
 * Événement émis par un service vers le Watchdog.
 * Chaque fetch doit émettre loading → success | failure.
 * Un fallback peut être déclaré indépendamment.
 */
export type WatchdogEvent =
  | { type: 'loading' }
  | { type: 'success'; responseTimeMs?: number; detail?: string }
  | { type: 'failure'; error: string; isFallback?: boolean }
  | { type: 'fallback'; reason: string };

/** Configuration déclarée une fois par service au module load */
export interface WatchdogSourceConfig {
  /** Nom affiché dans StatusPanel */
  label: string;
  /** Délai en ms avant de passer automatiquement à 'stale' (défaut: 10 min) */
  staleAfterMs?: number;
  /** Description fixe (provenance, licence…) affichée sous le nom */
  detail?: string;
  /** Vérité intrinsèque de la donnée servie par cette source */
  freshness?: DataFreshness;
}

/** Snapshot exporté par Watchdog.getSnapshot() */
export interface WatchdogSnapshot {
  sourceId: string;
  status: DataSourceStatus;
}

// ═══ Cache ═══

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

// ═══ Circuit Breaker ═══

export interface CircuitBreakerState {
  failureCount: number;
  cooldownUntil: number;
  isOpen: boolean;
}

// ═══ ISNR (Indice de Stabilité Nationale & Régionale) ═══

export interface ISNRDimensionScores {
  social: number;      // 0-100 : grèves, manifs, blocages
  security: number;    // 0-100 : incidents, interventions
  infra: number;       // 0-100 : météo, crues, pannes
  velocity: number;    // 0-100 : densité articles récents
}

export interface ISNRScore {
  code: string;           // Code département (01-95, 971-976)
  name: string;           // Nom département
  score: number;          // Score global 0-100
  status: 'stable' | 'elevated' | 'critical';
  dimensions: ISNRDimensionScores;
  trend: 'up' | 'down' | 'stable';  // Tendance vs période précédente
  momentum?: number;
  topDriver?: {
    dimension: keyof ISNRDimensionScores;
    label: string;
    score: number;
    source: string;
    detail?: string;
  };
  eventCount: number;     // Nombre d'événements dans la fenêtre
  lastUpdate: Date;
  history?: number[];     // sliding window max 12 snapshots (scores 0-100)
}

export interface ISNRData {
  scores: ISNRScore[];
  nationalScore: number;
  timestamp: Date;
}

// ═══ France Intelligence Card ═══

/** Sources Environnement lues pour le score et la tuile « Météo » (spec 2026-10-04 environnement S3) : false si indisponible. */
export interface EnvironmentAvailability {
  vigilance: boolean;
  floods: boolean;
  fires: boolean;
}

export interface FranceCountrySignals {
  // News
  criticalNews: number;
  highNews: number;
  topNewsCount: number;      // min(newsItems.length, 20) — used in information axis formula
  // Météo / crues / feux (severe levels only)
  meteoAlerts: number;       // orange | red
  floodAlerts: number;       // orange | red
  fireDetections: number;    // détections en France non récurrentes (spec 2026-10-04 environnement § 2.7)
  /** Départements en vigilance rouge (échéance du jour). Absent : 0. */
  meteoRedAlerts?: number;
  /** Tronçons Vigicrues en rouge. Absent : 0. */
  floodRedAlerts?: number;
  /** Foyers confirmés (au moins deux passages) non récurrents, en France. Absent : 0. */
  fireFoyersConfirmed?: number;
  /** Parmi eux, ceux d'au moins 10 MW cumulés (orange ou rouge sur la pastille Feux, arbitrage 14 du contrôleur). Absent : 0. */
  fireFoyersOrange?: number;
  /** Parmi eux, les foyers majeurs (isMajorFoyer : au moins 100 MW cumulés, confiance non faible). Absent : 0. */
  fireFoyersMajor?: number;
  /** Détections isolées (foyers non confirmés) non récurrentes, en France : part « Feux » de la tuile au jaune (arbitrage 14). Absent : 0. */
  fireFoyersIsolated?: number;
  /**
   * Source Environnement indisponible (jamais lue, en échec sans donnée, sans carte ou sans relevé ; collecte des feux de plus de
   * 2 jours) : chiffres « n.d. » et point gris, jamais un « 0 » vert (S3). Le score, lui, voit des listes vides. Absent : lue.
   */
  vigilanceUnavailable?: boolean;
  floodsUnavailable?: boolean;
  firesUnavailable?: boolean;
  /**
   * Niveau de la pastille Feux (firesLevel : foyers et météo des forêts du jour), repris par la part « Feux » de la tuile « Météo »
   * (arbitrage 14) ; 'nd' : FIRMS et météo des forêts indisponibles. Affichage seulement. Absent : niveau des seuls foyers.
   */
  firesPillLevel?: 'vert' | 'jaune' | 'orange' | 'rouge' | 'nd';
  // Transport
  railDisruptions: number;
  railSevere: number;
  roadIncidents: number;
  // Infrastructure
  /** Pannes télécom imprévues récentes (< 24 h) du fichier ARCEP ; null : source muette (spec 2026-10-08 § 2.3). */
  telecomOutages: number | null;
  /** Niveau de la pastille Télécoms (telecomLevel) du même fichier : une seule règle de couleur pour le même chiffre ; null sans fichier. */
  telecomOutagesLevel: 'vert' | 'jaune' | 'orange' | 'rouge' | null;
  // Cyber
  cyberAlerts: number;
  cyberCritical: number;
  // Defense / intelligence
  militaryFlights: number;
  maritimeTrafficFrance: number;
  /** Navires lents confirmés sur un câble, AIS frais : navires distincts, pas des alertes (arbitrage FX2). */
  defenseAlerts: number;
  defenseHigh: number;
  jammingSignals: number;
  /*
   * Souveraineté (spec 2026-10-04 souveraineté § 2.4, tâche A16), affichage seulement (tuiles, fiche ; S3) : la formule ne lit aucun de
   * ces champs. Absents : comportement d'avant (niveaux des tuiles par leurs anciens seuils).
   */
  /** Aéronefs du bloc d'adresse OACI France parmi ceux visibles en ADS-B au-dessus de la métropole. */
  militaryFrench?: number;
  /** Source indisponible (jamais lue ou en retard) : « n.d. » et point gris, jamais un « 0 » vert. */
  militaryUnavailable?: boolean;
  cablesUnavailable?: boolean;
  cyberUnavailable?: boolean;
  /**
   * Mailles à précision GNSS dégradée non mesurées (phase A : aucune grille ; phase B : grille jamais complète, en retard ou en
   * dégradation générale) : « GNSS non évalué », jamais « GNSS 0 ».
   */
  gnssUnavailable?: boolean;
  /** Compte de mailles positif sur une fenêtre partielle : heures de mesure (« mesure partielle de N h ») ; absent sur 24 h. */
  gnssPartialHours?: number;
  /** Catalogue KEV de la CISA indisponible ou en retard (26 h) : vulnérabilités citées et avis KEV « non évalués », jamais « 0 ». */
  kevUnavailable?: boolean;
  /** Alertes CERT-FR au statut « en cours » repris du CERT-FR (O1 ; gros chiffre du panneau Vigilance cyber, tuile « Cyber », fiche). */
  cyberOpenAlerts?: number;
  /** Avis du CERT-FR citant une vulnérabilité ajoutée au catalogue KEV depuis moins de 7 jours (O6), dits à part des alertes au brief. */
  cyberKevAdvisories?: number;
  /** Pastilles des panneaux Défense et Vigilance cyber, mêmes fonctions (defenseLevel, cyberLevel). */
  defensePillLevel?: 'vert' | 'jaune' | 'orange' | 'rouge' | 'nd';
  cyberPillLevel?: 'vert' | 'jaune' | 'orange' | 'rouge' | 'nd';
  /** Pastille Défense relevée par la seule grille GNSS (mailles à précision dégradée) : la tuile « Militaire » le dit (« GNSS à vérifier »). */
  defensePillFromGnss?: boolean;
  /** Stabilité financière (spec 2026-10-12 pilier finance) : plus haut niveau de CISS France, CISS zone euro, écart OAT-Bund ; null sans donnée. */
  financeLevel: 'vert' | 'jaune' | 'orange' | 'rouge' | null;
  /** Écart OAT-Bund en points (tuile, brief) ; null sans relevé. */
  financeSpread: number | null;
  /** CISS France (tuile, brief) ; null sans relevé. */
  financeCissFr: number | null;
  /** CISS zone euro (tuile, brief) : il peut fixer le niveau seul ; null sans relevé. */
  financeCissEa?: number | null;
}

export interface FranceCountryAxes {
  continuity: number;  // 0–100 — continuity / operations 
  defense: number;     // 0–100 — military posture / defense
  security: number;    // 0–100 — security severity
  signal: number;      // 0–100 — multi-source signal pressure
}

export interface FranceBriefContext {
  score: number;
  axes: FranceCountryAxes;
  signals: FranceCountrySignals;
  topHeadlines: string[];              // max 6 normalized titles
  ecowattSignal: string | null;
  meteoMaxLevel: string | null;
  /** Pression cyber consolidée (0 à 100) ; null : CERT-FR indisponible ou en retard, dit « non évaluée » au modèle (jamais « faible »). */
  cyberScore: number | null;
  isnrComponents: { social: number; security: number; infra: number };
  energySummary: FranceIntelEnergySummary | null;
}

// ─── Brief structuré (refonte Country Intelligence) ─────────────────────────

export type BriefConfidence = 'high' | 'moderate' | 'low';
export type BriefHorizon = '6h' | '24h' | '48h';

export interface BriefJudgment {
  priority: 1 | 2 | 3 | 4;              // P1 = le plus important
  text: string;                          // ≤ 280 caractères
  confidence: BriefConfidence;
  sources: string[];                     // ≤ 5 noms, DÉDUITS des preuves (jamais du modèle)
  evidence: string[];                    // ≤ 4 identifiants cités : E<id> événement, S<n> situation
  unsupported: boolean;                  // aucune preuve valide → affiché « non étayé »
}

export interface BriefWatchItem {
  text: string;
  horizon: BriefHorizon;
}

export interface StructuredBrief {
  bluf: string;                          // évaluation d'ensemble, ≤ 400 caractères
  judgments: BriefJudgment[];            // ≤ 4, triés par priorité
  watch: BriefWatchItem[];               // ≤ 4
  origin: 'llm' | 'deterministic';
}

// ─── Événements consolidés (socle Intelligence France) ──────────────────────
// Produits côté serveur par le cron d'ingestion (api/_lib/news-events-db.js),
// lus via /api/events, /api/events/detail et /api/events/changes.

export type NewsEventStatus = 'active' | 'cooling' | 'closed';
export type NewsEventChangeKind = 'created' | 'escalated' | 'deescalated' | 'corroborated' | 'reopened' | 'cooling' | 'closed';

export interface NewsEvent {
  id: number;
  evidenceId: string;                    // « E<id> », identifiant citable par le brief
  title: string;
  category: string;
  severity: ThreatLevel;
  status: NewsEventStatus;
  firstSeen: string;                     // ISO
  lastSeen: string;                      // ISO
  articleCount: number;
  sourceCount: number;                   // flux distincts
  independentCount: number;              // groupes de presse distincts
  sourceNames: string[];                 // ≤ 8, ordre d'apparition
  lat: number | null;
  lon: number | null;
  /** Gravité la plus élevée signalée par ses articles ; > severity → « à confirmer » (spec 2026-09-28). */
  peakSeverity?: ThreatLevel;
  temporality?: EventTemporality | null;
  zone?: EventZone | null;
  reasons?: ClassificationReason[];
}

export interface NewsEventChange {
  at: string;                            // ISO
  kind: NewsEventChangeKind;
  from: string | null;
  to: string | null;
  event: NewsEvent;
}

export interface NewsEventArticle {
  id: number;
  title: string;
  link: string;
  feedName: string | null;
  publishedAt: string | null;
  /** Extrait du chapeau (280 caractères au plus) pour l'aperçu de carte ; null si le flux n'en donne pas. */
  summary: string | null;
}

export interface NewsEventDetail {
  event: NewsEvent;
  articles: NewsEventArticle[];
  log: Array<{ at: string; kind: NewsEventChangeKind; from: string | null; to: string | null }>;
}

/** Point de départ du fil « depuis votre dernière visite ». */
export interface IntelVisitAnchor {
  since: number;                         // ms epoch
  kind: 'last-visit' | 'default';        // default = aucune visite connue → 24 h
}

/** Changements regroupés par événement pour l'affichage. */
export interface ChangeDigestItem {
  event: NewsEvent;
  kinds: NewsEventChangeKind[];          // triés du plus au moins important
  latestAt: string;
  severityFrom: string | null;           // gravité avant la première aggravation de la période
  independentFrom: number | null;        // sources indépendantes avant la première corroboration
}

export interface IntelEventsState {
  events: NewsEvent[];
  digest: ChangeDigestItem[];
  totals: Partial<Record<NewsEventChangeKind, number>>;
  anchor: IntelVisitAnchor;
  fetchedAt: number;
  unavailable: boolean;                  // historique serveur injoignable : le dire, ne rien inventer
}

/** Événement consolidé et corroboré repris comme alerte presse (spec 2026-09-28 § 4.7). */
export interface PressAlertEvent {
  id: number;
  title: string;
  severity: ThreatLevel;
  category: EventCategory;
  sources: string[];
  lastSeen: string;
}

/** Événement tel qu'envoyé au brief (contrat v14, validé par api/_lib/brief-evidence.js). */
export interface BriefEventInput {
  id: string;                            // « E<id> »
  title: string;
  category: string;
  severity: ThreatLevel;
  sources: string[];
  sourceCount: number;
  independentCount: number;
  lastSeen: string;
  status: NewsEventStatus;
}

// ─── Explicabilité du score de stabilité ────────────────────────────────────

export interface FranceScorePillarBreakdown {
  key: 'continuity' | 'security' | 'signal' | 'defense';
  value: number;                         // 0–100
  deduction: number;                     // points retirés au score (poids × réponse)
  components: Array<{ label: string; value: number }>; // top 3, triés décroissant
}

export interface FranceScoreBreakdown {
  score: number;
  baseline: number;                      // 95
  pillars: FranceScorePillarBreakdown[]; // toujours les 4, ordre continuity/security/signal/defense
  shockValue: number;
  shockExtra: number;
  situationCap: number | null;           // plafond appliqué (55/65/78) ou null
}

export interface FranceCountrySnapshot {
  // Computed by the engine
  signals: FranceCountrySignals;
  axes: FranceCountryAxes;
  score: number;                       // CII 0–100
  scoreBreakdown: FranceScoreBreakdown;
  briefContext: FranceBriefContext;
  situations: DetectedSituation[];     // Situation engine output
  // Raw data for the renderer (mirrors old FranceIntelData fields)
  stability: ISNRData;
  /**
   * Pression cyber consolidée (0 à 100), même fonction que le pilier Sécurité (contrats § 6) ; historique de situation. null : CERT-FR
   * indisponible ou en retard (jamais un 0 calme).
   */
  cyberScore: number | null;
  meteo: MeteoAlert[];
  topNews: NewsItem[];
  energy: FranceIntelEnergySummary | null;
  timeline: { days: string[]; lanes: FranceIntelTimelineLane[] };
  brief?: StructuredBrief | null;
  briefLang: 'fr' | 'en';
  briefFreshness?: 'fresh' | 'cached';
}

export interface FranceIntelEnergySummary {
  ecowattSignal: EcowattSignal | null;
  totalMw: number | null;
  shares: {
    nuclear: number;
    gas: number;
    hydro: number;
    wind: number;
    solar: number;
    other: number;
  };
  nuclearStress: number | null;
  windGw: number | null;
  windLoadFactor: number | null;
  // Souveraineté pétrolière (CPDP/SDES via oil.ts)
  oilStocksDays: number | null;
  oilVigilanceStatus: OilVigilanceStatus | null;
  // Tension carburants (fuel-tension.ts)
  fuelTensionLevel: FuelTensionLevel | null;
  fuelTensionAnomalyShare: number | null;
  fuelPriceHistory: FuelPriceHistorySnapshot | null;
}

export interface FranceIntelTimelineLane {
  key: 'social' | 'security' | 'weather' | 'transport' | 'cyber';
  label: string;
  color: string;
  counts: number[];
}

/** Seuils pour le calcul du score cyber */
export const CYBER_THRESHOLDS = {
  // Alertes CERT-FR
  CERT_CRITICAL_COUNT: 3,     // > 3 critical alerts = max score contrib
  CERT_HIGH_COUNT: 10,        // > 10 high alerts = high contrib
  CERT_WEIGHT: 0.40,          // 40% du score global

  // Ransomware
  RANSOM_HIGH_COUNT: 20,      // > 20 victimes FR/30j = max contrib
  RANSOM_WEIGHT: 0.40,        // 40% du score global

  // CVE
  CVE_CRITICAL_COUNT: 5,      // > 5 CVE critiques = max contrib
  CVE_WEIGHT: 0.20,           // 20% du score global

  // Score plancher si alerte critique CERT-FR
  CRITICAL_FLOOR: 70,
} as const;

/** Couleurs du baromètre cyber */
export const CYBER_SCORE_COLORS = {
  low: { min: 0, max: 33, color: '#10B981', label: 'Vigilance normale' },      // emerald-500
  medium: { min: 34, max: 66, color: '#F59E0B', label: 'Vigilance accrue' },   // amber-500
  high: { min: 67, max: 100, color: '#EF4444', label: 'Alerte cyber' },        // red-500
} as const;

// ═══ AIS Maritime Traffic ═══

export interface AisShipData {
  id: string;
  name: string;
  type: string;
  shipType: number;       // AIS type code (70-79=cargo, 80-89=tanker, 30=fishing, etc.)
  shipCategory: string;   // Legacy category string
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  mmsi: string;
  callSign?: string;
  imoNumber?: number;
  navStatus?: number;
  cog?: number;
  draught?: number;
  dimensions?: {
    a?: number;
    b?: number;
    c?: number;
    d?: number;
    length?: number;
    width?: number;
  };
  eta?: {
    month?: number;
    day?: number;
    hour?: number;
    minute?: number;
  };
  destination?: string;   // Declared destination port
  lastSeen?: number;
  country?: string;         // "ISO2|CountryName" from MMSI MID (e.g. "FR|France")
  trail?: Array<[number, number]>; // Dernières positions [lon, lat] (max 80 points)
}

// ═══ ORE Incidents (Electricity/Gas) ═══

export interface OreIncident {
  id: string;
  type: 'electricity' | 'gas';
  nature: string;
  department: string;
  city: string;
  startDate: Date;
  severity: 'critical' | 'high' | 'medium' | 'low';
  coordinates: [number, number]; // [lon, lat]
}

// ═══ Gas Network (EcoGaz + GRTgaz/Teréga) ═══

export type EcoGazSignal = 'green' | 'yellow' | 'orange' | 'red' | 'unknown';

export interface GasTerminal {
  id: string;
  name: string;
  type: 'lng-terminal';
  coordinates: [number, number]; // [lng, lat]
  operator: 'Elengy' | 'Dunkerque LNG';
  capacityGWh: number; // Daily regasification capacity
  /** Code EIC de l'installation chez GIE ALSI (appariement des données par terminal). */
  gieEic?: string;
  currentSendOut?: number; // Current send-out rate (GWh/day)
  utilizationPct?: number; // Utilization percentage
  inventory?: number; // Current LNG stock level (GWh)
  inventoryCapacity?: number; // Total tank capacity (GWh)
  inventoryPct?: number; // Fill level of tanks
  /** Journée gazière (YYYY-MM-DD) des chiffres GIE ALSI ; absent = valeurs de configuration. */
  dataDate?: string;
  status: 'active' | 'maintenance' | 'offline';
}

export interface GasStorage {
  id: string;
  name: string;
  type: 'underground-storage';
  coordinates: [number, number]; // [lng, lat]
  operator: 'Storengy' | 'Terega' | 'Geomethane';
  capacityTWh: number; // Max capacity
  fillLevel: number; // 0-100 percentage
  /** Taux issu d'un relevé ODRÉ (sinon valeur de configuration, sans état sur la carte, spec 2026-10-15). */
  fillMeasured?: boolean;
  currentStockTWh?: number; // Absolute stock value
  flowRateGWhDay?: number; // Daily injection/withdrawal rate
  fillTrend: 'filling' | 'stable' | 'withdrawing';
  status: 'active' | 'maintenance';
}

export interface GasInterconnection {
  id: string;
  name: string;
  country: string; // Espagne, Belgique, Allemagne, Suisse
  direction: 'bidirectional' | 'import' | 'export';
  coordinates: [number, number]; // Border point [lng, lat]
  flowGWhDay: number; // Current flow (positive = import, negative = export)
  /** true : ENTSOG n'a pas publié ce point (réponse partielle) ; flowGWhDay vaut 0 par défaut mais n'est pas une mesure. */
  flowMissing?: boolean;
  maxCapacityGWhDay: number;
  entsogKey?: string; // ENTSOG connectionpoint key (ITP-XXXXX)
}

export type GasDirection = 'import' | 'export';

export interface GasInterconnectionFlowStats {
  borderCode:               string;   // ex. 'FR-ES'
  originLabel:              string;   // ex. 'Espagne'
  destinationLabel:         string;   // ex. 'France'
  direction:                GasDirection;
  currentFlowGWhPerDay:     number;   // valeur absolue
  capacityGWhPerDay:        number;
  utilizationPct:           number;
  dailyNetGWh:              number;   // solde jour (>0 = export FR)
  sevenDayNetGWh:           number;   // solde 7 j
  nationalStorageLevelPct:  number;
  storageTrend:             'filling' | 'withdrawing' | 'stable';
  ecogazSignal:             'vert' | 'jaune' | 'orange' | 'rouge';
  updatedAt:                Date;
  sevenDaySeries:           number[]; // GWh/j J-7→J0 (>0=export FR)
}

export interface EcoGazStatus {
  date: string;
  signal: EcoGazSignal;
  message: string;
  forecast: Array<{
    date: string;
    signal: EcoGazSignal;
  }>;
  lastUpdate: Date;
}

export interface GasNetworkState {
  ecogaz: EcoGazStatus;
  terminals: GasTerminal[];
  storages: GasStorage[];
  interconnections: GasInterconnection[];
  nationalStats: {
    totalStorageCapacityTWh: number;
    currentStorageTWh: number;
    averageFillLevel: number;
    storageTrend: 'filling' | 'stable' | 'withdrawing';
    totalImportGWhDay: number;
    totalExportGWhDay: number;
    storageNetFlowGWhDay?: number; // Total national injection(+) or withdrawal(-) from underground storages
  };
  sourceStatus: {
    ecogaz: 'ok' | 'stale' | 'error';
    grtgaz: 'ok' | 'stale' | 'error';
    terega: 'ok' | 'stale' | 'error';
    odre: 'ok' | 'stale' | 'error';
    /** GIE AGSI (stockages agrégés) et ALSI (terminaux GNL) : source à citer, conditions de la clé GIE. */
    agsi: 'ok' | 'stale' | 'error';
    alsi: 'ok' | 'stale' | 'error';
  };
  lastUpdate: Date;
}

// ═══ Energy Assets (Biomethane + Mine Gas) ═══

export type EnergyLayerFreshness = 'live' | 'recent' | 'structural' | 'stale' | 'unknown';

export type EnergyAssetSource = 'public-data' | 'api' | 'config' | 'manual' | 'unknown';

export interface BiomethaneSite {
  id: string;
  name: string;
  operator?: string;
  commune?: string;
  department?: string;
  region?: string;
  latitude: number;
  longitude: number;
  capacityGwhYear?: number;
  status: 'active' | 'project' | 'unknown';
  sourceName: string;
  sourceUrl?: string;
  updatedAt?: string;
  raw?: unknown;
}

/* ── Biogas daily production monitoring ─────────────────── */

export interface BiogasDaily {
  date: string;
  productionMWh: number;
  sitesCount: number;
  status: 'Provisoire' | 'Consolidée';
}

export interface BiogasState {
  daily: BiogasDaily[];
  latestMWh: number;
  deltaJ1Pct: number | null;
  avg7dMWh: number;
  alert: BiogasAlert | null;
  updatedAt: Date;
}

export interface BiogasAlert {
  type: 'production_drop';
  severityPct: number;
}

export interface MineGasSite {
  id: string;
  name: string;
  basinName?: string;
  operator?: string;
  commune?: string;
  department?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  geometry?: LineString | MultiLineString | Polygon;
  gasType: 'AMM' | 'CMM' | 'CBM' | 'unknown';
  exploitationStatus: 'active' | 'potential' | 'legacy' | 'risk_only' | 'unknown';
  evidenceLevel: 1 | 2 | 3;
  sourceName: string;
  sourceUrl?: string;
  updatedAt?: string;
  notes?: string;
  raw?: unknown;
}

// ═══ Oil Network (CPDP / Pétrole) ═══

export type OilVigilanceStatus = 'normal' | 'tense' | 'critical' | 'unknown';

export type OilPipelineKind = 'crude' | 'products';

export interface OilPipeline {
  id: string;
  name: string;
  operator: string;
  kind: OilPipelineKind;
  description?: string;
  // GeoJSON geometry loaded separately from oil_pipelines.geojson
}

export interface OilRefinery {
  id: string;
  name: string;
  operator: string;
  capacityMtPerYear: number; // Million tonnes per year
  location: [number, number]; // [lng, lat]
  status: 'active' | 'maintenance' | 'offline';
  region: string;
}

export interface OilDepot {
  id: string;
  name: string;
  role: 'terminal' | 'distribution' | 'strategic';
  location: [number, number]; // [lng, lat]
  capacityM3?: number; // Capacity in cubic meters
  operator?: string;
}

export interface OilProductStock {
  product: string; // 'gazole', 'essence', 'carburéacteur', 'fioul domestique', 'fioul lourd'
  stocksTons: number;
  daysCover: number; // Days of consumption covered
  trend: 'up' | 'down' | 'stable';
}

export type OilFreshnessLevel = 'HYBRID' | 'MONTHLY' | 'STRUCTURAL' | 'DAILY' | 'PROVISIONAL';

export interface OilFreshnessInfo {
  level: OilFreshnessLevel;
  label: string;
  detail: string;
  asOf?: string;
}

export interface OilStocksSnapshot {
  date: string;
  /** Stocks stratégiques (stocks d'urgence de la directive UE, Eurostat nrg_stk_oem) en jours ; null si la source ne répond pas. */
  nationalStocksDays: number | null;
  /** Mois des stocks déclarés (AAAA-MM) et minimum légal en jours (90). */
  stocksMonth: string | null;
  minimumDays: number | null;
  totalStocksTons: number | null;
  byProduct: OilProductStock[];
  /** Réserves de pétrole brut en gisement (SDES) : ce ne sont pas des stocks. */
  crudeReserveMtep: number;
  crudeReserveDays: number;
}

export interface OilFlowsSnapshot {
  netImportTonsPerDay: number; // Positive = net import, negative = net export
  trend: 'up' | 'down' | 'stable';
  importTonsPerDay: number;
  exportTonsPerDay: number;
  consumptionTonsPerDay: number;
}

export interface OilOriginShare {
  label: string;
  volumeMt: number;
  sharePct: number;
  referenceYear?: number;
  sourceLabel?: string;
  /** Période couverte en mots (« 12 mois jusqu’à juillet 2026 ») ; absente pour un bilan annuel. */
  periodLabel?: string;
  /** Dernier mois renseigné (Eurostat) : volume et part de l'origine ce mois-là. */
  lastMonth?: { label: string; volumeMt: number; sharePct: number };
  partialBreakdown?: boolean;
  breakdown?: Array<{
    label: string;
    volumeMt: number;
    sharePct: number;
  }>;
}

export interface OilMonthlyDelivery {
  title: string;
  periodLabel: string;
  publicationDate?: string;
  sourceLabel?: string;
  roadFuelMillionM3: number | null;
  roadFuelYoYPct: number | null;
  totalProductsMillionTons: number | null;
  totalProductsYoYPct: number | null;
  jetFuelMillionM3: number | null;
  jetFuelYoYPct: number | null;
  gasoilYoYPct: number | null;
  gasolineYoYPct: number | null;
}

export type FuelPriceSeriesKey = 'gazole' | 'sp95' | 'sp98' | 'e10' | 'gpl';

export interface FuelPricePoint {
  timestamp: string;
  price: number;
}

export interface FuelPriceSeries {
  fuelType: FuelPriceSeriesKey;
  label: string;
  color: string;
  latestPrice: number | null;
  delta7dCents: number | null;
  delta30dCents: number | null;
  points: FuelPricePoint[];
}

export interface FuelPriceHistorySnapshot {
  provider: 'carbu' | 'data-economie';
  generatedAt: string;
  sourceLabel: string;
  rangeStart: string;
  rangeEnd: string;
  series: FuelPriceSeries[];
}

export interface OilLocalConsumptionRegion {
  regionCode: string;
  regionName: string;
  roadFuelVolume: number;
}

export interface OilLocalConsumptionSnapshot {
  year: number;
  totalRoadFuelVolume: number;
  topRegions: OilLocalConsumptionRegion[];
  sourceLabel?: string;
}

export interface OilHarmonizedProductRow {
  product: string;
  demandKbd: number | null;
  importsKbd: number | null;
}

export interface OilHarmonizedSnapshot {
  available: boolean;
  provisional: boolean;
  methodologyLabel: string;
  sourceLabel: string;
  caveat: string;
  oilDataMonth: string | null;
  gasDataMonth: string | null;
  latestUfipPeriodLabel: string | null;
  oilProducts: OilHarmonizedProductRow[];
  crudeImportsKbd: number | null;
  gasTotalDemandTj: number | null;
  gasLngImportsTj: number | null;
  gasPipeImportsTj: number | null;
  gasLngSharePct: number | null;
}

export interface OilDashboard {
  meta: {
    lastUpdate: string;
    vigilanceScore: number | null; // 0-100, higher = more tension ; null sans stocks stratégiques connus
    status: OilVigilanceStatus;
    partialData: boolean;
    freshness: {
      dashboard: OilFreshnessInfo;
      deliveries: OilFreshnessInfo;
      infrastructure: OilFreshnessInfo;
      harmonized: OilFreshnessInfo;
      fuelPrices: OilFreshnessInfo;
    };
  };
  stocks: OilStocksSnapshot;
  flows: OilFlowsSnapshot;
  origins: OilOriginShare[];
  deliveries: OilMonthlyDelivery[];
  harmonized: OilHarmonizedSnapshot | null;
  fuelPriceHistory: FuelPriceHistorySnapshot | null;
  localConsumption: OilLocalConsumptionSnapshot | null;
  refineries: OilRefinery[];
  depots: OilDepot[];
  sourceStatus: {
    sdes: 'ok' | 'stale' | 'error';
    eurostat: 'ok' | 'stale' | 'error';
    insee: 'ok' | 'stale' | 'error';
    cpdp: 'ok' | 'stale' | 'error';
    monthlyConsumption: 'ok' | 'stale' | 'error';
    localConsumption: 'ok' | 'stale' | 'error';
    fuelPrices: 'ok' | 'stale' | 'error';
    pipelines: 'ok' | 'stale' | 'error';
  };
}

// ═══ Fuel Tension (Prix Carburants) ═══

export type FuelType = 'gazole' | 'sp95' | 'sp98' | 'e10';

export type FuelTensionLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type FuelTensionBadge = 'LIVE' | 'QUASI-LIVE' | 'NO_DATA';

export interface FuelFreshness {
  timestamp: string | null;
  ageMinutes: number | null;
  badge: FuelTensionBadge;
}

export interface FuelStationFuelStatus {
  fuelType: FuelType;
  label: string;
  price: number | null; // EUR/L
  updatedAt: string | null;
  updateAgeMinutes: number | null;
  ruptureType: 'temporaire' | 'definitive' | null;
  /** Début de la rupture déclarée (`<carburant>_rupture_debut` du flux), sinon null. */
  ruptureSince: string | null;
  available: boolean;
}

export interface FuelStation {
  id: string;
  departmentCode: string;
  departmentName: string;
  city: string;
  address?: string;
  location: [number, number] | null;
  fetchedAt: string;
  fuels: Partial<Record<FuelType, FuelStationFuelStatus>>;
}

export interface FuelTensionSignal {
  departmentCode: string;
  departmentName: string;
  fuelType: FuelType;
  avgPrice: number | null; // EUR/L
  deltaPrice7d: number | null; // cents/L
  stationCount: number;
  anomalyShare: number; // percent
  avgUpdateAgeMinutes: number | null;
  tensionLevel: FuelTensionLevel;
  dataFreshness: FuelFreshness;
}

export interface FuelTensionDepartmentSummary {
  departmentCode: string;
  departmentName: string;
  stationCount: number;
  anomalyShare: number; // percent
  avgUpdateAgeMinutes: number | null;
  deltaPrice7d: number | null; // cents/L, mean of comparable fuels
  maxDeltaPrice7d: number | null; // cents/L
  tensionLevel: FuelTensionLevel;
  freshness: FuelFreshness;
  fuelSignals: FuelTensionSignal[];
}

export interface FuelTensionNationalSummary {
  stationCount: number;
  departmentCount: number;
  anomalyShare: number; // percent
  avgUpdateAgeMinutes: number | null;
  medianUpdateAgeMinutes: number | null;
  /** Dernier relevé de prix du flux (fraîcheur du flux), ISO ; null si aucun. */
  latestUpdateAt: string | null;
  tensionLevel: FuelTensionLevel;
  avgPrices: Partial<Record<FuelType, number>>;
  topDepartments: FuelTensionDepartmentSummary[];
}

export interface FuelTensionDashboard {
  generatedAt: string;
  departments: string[];
  signals: FuelTensionSignal[];
  summaries: FuelTensionDepartmentSummary[];
  national: FuelTensionNationalSummary;
  sourceStatus: 'ok' | 'stale' | 'error';
  degraded: boolean;
  sourceLabel: string;
  coverageLabel: string;
  disclaimerFr: string;
  disclaimerEn?: string;
  errorMessage?: string;
}

// ═══ Situation Engine ═══

export type SituationType =
  | 'ENERGY_STRESS'
  | 'IMPORT_DEPENDENCY_RISK'
  | 'FLOOD_CRISIS'
  | 'WILDFIRE_ESCALATION'
  | 'CYBER_PRESSURE'
  | 'SOCIAL_ESCALATION'
  | 'SOCIAL_MOBILISATION'
  | 'SECURITY_UNREST'
  | 'TELECOM_DISRUPTION'
  | 'MARITIME_ANOMALY'
  | 'DEFENSE_SIGNAL_ELEVATED'
  | 'FUEL_SUPPLY_RISK'
  | 'NEWS_ALERT'
  | 'MILITARY_SURGE_ALERT'
  | 'WEATHER_ALERT'
  | 'AIS_ANOMALY_ALERT'
  | 'DEFENSE_ALERT'
  | 'GPS_JAMMING_ALERT'
  | 'SEISMIC_EVENT'
  | 'NATURAL_HAZARD_ALERT'
  | 'EMS_ACTIVATION'
  | 'AIR_POLLUTION_EPISODE'
  | 'ASNR_CRISIS'
  | 'NUCLEAR_INCIDENT';

export type SituationSeverity = 'critical' | 'high' | 'medium' | 'watch';

/**
 * Étendue des mobilisations et des violences sur les 12 dernières heures (/api/news/event-pressure, 26/10/2026) : événements consolidés
 * distincts, jamais des articles.
 */
export interface EventPressureResponse {
  readAt: string;
  since: string;
  /** Événements dont un article social est de gravité moyenne ou plus. */
  socialEvents12h: number;
  /** Événements dont un article de sécurité est de gravité élevée ou critique. */
  securityHighEvents12h: number;
}

export type SituationActionType = 'investigate' | 'monitor' | 'cross-check' | 'escalate';

export interface SituationAction {
  label: string;
  ownerHint: string;
  actionType: SituationActionType;
  automatable?: boolean;
}

export interface DetectedSituation {
  id: string;                      // slug stable ex: 'energy-stress-paca'
  type: SituationType;
  severity: SituationSeverity;
  confidence: number;              // 0.0–1.0
  title: string;
  summary: string;
  affectedZones: string[];         // régions ou dept concernés
  drivers: string[];               // facteurs causaux lisibles (2-4)
  recommendedActions: SituationAction[]; // actions immédiates structurées
  sourceRefs: string[];            // sources de données impliquées
  linkUrl?: string;
  linkLabel?: string;
  /** Catégorie de l'article d'origine (alertes presse) : rattache l'alerte à son thème. */
  category?: EventCategory;
  /** Identifiant métier de l'objet à ouvrir (ex: ICAO24 d'un avion). */
  entityId?: string;
  updatedAt: Date;
  // Optionnel : position géo pour fly-to + layers à activer au clic
  lat?: number;
  lon?: number;
  activateLayers?: string[];       // clés de layers MapLayers à activer (ex: ['subseaCables', 'trafficMaritime'])
  /**
   * Entrées du moniteur d'alertes que cette situation dit déjà (identifiants) : la liste « À traiter » ne les montre pas une seconde fois
   * (« Précision GNSS dégradée » et l'entrée GNSS, 7500 confirmé et son urgence ; revue de B28). Le moniteur, lui, les garde.
   */
  coveredAlertIds?: string[];
}

// ─── Situation History ────────────────────────────────────────────────────────

export interface SituationSnapshotAxes {
  continuity: number | null;  // FranceCountryAxes.continuity — infra/ops
  defense:    number | null;  // FranceCountryAxes.defense — military posture
  security:   number | null;  // FranceCountryAxes.security — security severity
  signal:     number | null;  // FranceCountryAxes.signal — multi-source pressure
  cyber:      number | null;  // FranceCountrySnapshot.cyberScore (pression cyber consolidée)
  social:     number | null;  // ISNRData.nationalScore
}

export interface SnapshotSituation {
  id:            string;
  type:          string;  // SituationType value — kept as string for forward-compat serialisation
  severity:      SituationSeverity;
  title:         string;
  topDriver:     string;          // first driver, max 80 chars
  affectedZones: string[];        // max 3
  confidence:    number;
}

export interface SituationSnapshot {
  readonly status?: never;   // discriminant — ensures HistorySlot narrows without casts
  version:     1;
  slotKey:     string;            // "2026-04-10T12:00" — UTC, canonical slot
  capturedAt:  string;            // ISO8601 actual push time
  score:       number;            // CII 0–100
  axes:        SituationSnapshotAxes;
  situations:  SnapshotSituation[];
  meta: {
    totalSituations: number;
    maxSeverity:     SituationSeverity | null;
    avgConfidence:   number;
  };
  /** Sources principales de la note lues au moment du relevé (26/10/2026) ; absent sur les relevés plus anciens. */
  coverage?: ScoreCoverage;
  dataStatus: {
    overall:  'ok' | 'degraded';
    // 'missing' = source absent at push time. No 'stale'/'error' needed — client-push model.
    sources: {
      countryAxes: 'ok' | 'missing';
      cyber:       'ok' | 'missing';
      social:      'ok' | 'missing';
    };
  };
}

/** Couverture d'un relevé de la note : sources principales lues sur le total, et celles qui manquaient. */
export interface ScoreCoverage {
  read:    number;
  total:   number;
  missing: string[];
}

export type HistorySlot = SituationSnapshot | { slotKey: string; status: 'missing' };

export interface HistoryResponse {
  requestedRange: { from: string; to: string };
  slotCount: {
    expected: number;
    captured: number;
    missing:  number;
    degraded: number;
  };
  slots: HistorySlot[];
}

export interface HistoryResult {
  data:                    HistoryResponse;
  source:                  'fresh' | 'cached' | 'stale';
  fetchedAt:               string;
  isDegraded:              boolean;
  errorRecoveredFromCache: boolean;
}

// ═══ AIS Anomalies ═══

export interface AisAnomaly {
    id: string;                          // silence-${mmsi}-${ts} | rendez-${mmsiA}-${mmsiB}-${ts}
    type: 'radio_silence' | 'rendezvous';
    // severity : radio_silence militaire → 'high', radio_silence risque → 'medium', rendezvous → 'medium'
    severity: ThreatLevel;
    position: [number, number];          // [lng, lat] — lastSeenPos pour silence, centroïde pour rendezvous
    timestamp: number;                   // Unix milliseconds (Date.now())
    mmsis: string[];                     // 1 MMSI pour silence, 2 pour rendezvous
    description: string;                 // Texte FR pour toast, ex: "Silence radio · Dixmude · 14 min"
}

// ═══ Radar — profil vertical (colonne PAM) ═══

export interface RadarColumnLevel {
  readonly elevationDeg: number;
  readonly altitudeM: number;
  readonly dbz: number | null;
}

export interface RadarColumnProfile {
  readonly schemaVersion: 1;
  readonly source: 'Météo-France DPRadar';
  readonly license: 'Licence Ouverte 2.0';
  readonly station: { readonly id: number; readonly name: string; readonly lat: number; readonly lon: number };
  readonly distanceKm: number;
  readonly observedAt: string;
  readonly levels: readonly RadarColumnLevel[];
}

export type RadarColumnResult =
  | { readonly kind: 'profile'; readonly profile: RadarColumnProfile }
  | { readonly kind: 'hors-couverture' };

// ═══ DROM et Corse : production par filière en temps réel (EDF SEI, spec lot 2 § 2.2) ═══
export type DromLiveCode = 'RE' | 'GP' | 'MQ' | 'GF' | 'COR';
export type DromLiveSector = 'coal' | 'oil' | 'turbine' | 'bio' | 'geothermal' | 'hydro' | 'solar' | 'wind' | 'storage' | 'links' | 'other';
/** MW signés (négatif : stockage en charge, export par les liaisons, auxiliaires) ; null = filière non publiée. */
export type DromLiveMix = Record<DromLiveSector, number | null>;
export interface DromLivePoint { at: number; totalMw: number | null }
export interface DromLiveTerritory {
  code: DromLiveCode;
  name: string;
  /** « UTC+4 », « UTC−4 », « UTC−3 », « heure de Paris ». */
  utcOffsetLabel: string;
  /** Fuseau IANA de l'heure locale. */
  timeZone: string;
  state: 'ok' | 'error';
  /** Message interne, jamais affiché. */
  error: string | null;
  /** Heure de la donnée (ms epoch) ; null en erreur. */
  dataTime: number | null;
  /** Statut publié par EDF (« Estimé ») ; null s'il n'est pas publié (Guyane). */
  status: string | null;
  totalMw: number | null;
  mix: DromLiveMix;
  renewableSharePct: number | null;
  /** Journée locale de la dernière donnée, ordre croissant. */
  day: DromLivePoint[];
}
export interface DromLiveResponse { fetchedAt: number; territories: DromLiveTerritory[] }

// ═══ Santé, phase A : sources (spec 2026-10-03 panneaux santé § 2, contrats partagés avec la phase B) ═══
/** Semaine épidémiologique ISO : id « 2026-S39 », lundi et dimanche au format AAAA-MM-JJ. */
export interface EpiWeek { id: string; start: string; end: string }

export type SyndromeKey = 'ira' | 'grippe' | 'covid' | 'bronchio' | 'gastro' | 'asthme' | 'allergie';

/** Parts en % (taux Odissé pour 100 000 divisé par 1 000 : 2 108 → 2.108). er : passages aux urgences ;
 *  hosp : hospitalisations après passage ; sos : actes SOS Médecins (null : pas d'association). */
export interface SyndromicValue { er: number | null; hosp: number | null; sos: number | null }
export interface SyndromicWeekPoint extends SyndromicValue { week: string; start: string }
export interface SyndromicSeries {
  key: SyndromeKey;
  label: string;                                // 'IRA' | 'Grippe' | 'COVID-19' | 'Bronchiolite' | 'Gastro-entérite' | 'Asthme' | 'Allergie'
  ageClass: string;                             // classe de la série principale : 'Tous âges' ou '0 an' (bronchiolite)
  france: SyndromicWeekPoint[];                 // chronologique, depuis la semaine du lundi 2022-07-04
  ages: Record<string, SyndromicWeekPoint[]>;   // 14 dernières semaines ; IRA : '00-04 ans', '05-14 ans', '15-64 ans', '65 ans ou plus' ; COVID : '65 ans ou plus' ; autres : {}
}
/** refEr : part aux urgences de la même semaine ISO des 3 saisons précédentes, de la plus récente à la plus ancienne. */
export interface SyndromicDepartmentValue extends SyndromicValue { refEr: number[] }
export interface SyndromicDepartment { code: string; name: string; values: Partial<Record<SyndromeKey, SyndromicDepartmentValue>> }
export interface SyndromicResponse {
  week: EpiWeek | null;
  publishedAt: string | null;                   // data_processed (ISO) du jeu IRA France
  syndromes: SyndromicSeries[];                 // ordre : ira, bronchio, gastro, asthme, allergie, grippe, covid
  departments: SyndromicDepartment[];           // dernière semaine, 101 départements
  errors: string[];                             // un message par jeu en échec
}

/** 1 pas d'alerte, 2 pré-épidémie, 3 épidémie, 4 post-épidémie (4 revient à 1 : pas plus grave que 3). */
export type EpidemicPhase = 1 | 2 | 3 | 4;
export interface RegionalAlertLevel { region: string; regionName: string; pathology: 'grippe' | 'bronchiolite'; phase: EpidemicPhase; week: string; start: string }
export interface HealthBulletin { territory: string; title: string; date: string; url: string; summary: string }
export interface AlertLevelsResponse {
  levels: RegionalAlertLevel[];                 // dernière ligne publiée par région et pathologie
  bulletins: HealthBulletin[];                  // bulletins régionaux SPF des DROM, 45 derniers jours
  latestWeek: EpiWeek | null;
  ignoredRegionCodes: string[];                 // codes sans libellé (07, 08)
  errors: string[];
}

export type SentinellesIndicatorKey = 'ira' | 'covid' | 'grippe' | 'vrs' | 'bronchiolite' | 'diarrhee' | 'varicelle';
export interface SentinellesIndicator {
  key: SentinellesIndicatorKey; label: string; parent: 'ira' | null;
  rate: number | null; ciLow: number | null; ciHigh: number | null;   // cas pour 100 000 habitants, France hexagonale
  previous: number | null;                      // semaine précédente consolidée
  trend: string | null;                         // mots du réseau : « en augmentation », « stable »…
  activity: string | null;                      // « faible », « modérée », « forte », « très forte » ou autre libellé brut
}
export interface SentinellesNationalResponse {
  week: EpiWeek | null; provisional: boolean;
  indicators: SentinellesIndicator[];
  topRegions: Array<{ indicator: SentinellesIndicatorKey; region: string; rate: number; ciLow: number | null; ciHigh: number | null }>;
  bulletinUrl: string | null; errors: string[];
}

export interface WastewaterPoint { week: string; start: string; national54: number | null; national12: number | null }
export interface WastewaterResponse {
  points: WastewaterPoint[];                    // 26 dernières semaines, chronologique
  lastYear: WastewaterPoint | null;             // même semaine ISO, un an plus tôt
  stationsReporting: number | null; stationsTotal: number;
  publishedAt: string | null; errors: string[];
}

export interface OutbreakNews { id: string; title: string; originalTitle: string; date: string; url: string; summary: string }
export interface EcdcReport { title: string; date: string; url: string; topics: string[] }
export interface InternationalResponse { who: OutbreakNews[]; ecdc: EcdcReport[]; errors: string[] }

export interface MinistryMessage { kind: 'DGS-Urgent' | 'MARS'; number: string; date: string; title: string; url: string | null; reply: boolean }
export interface MinistryMessagesResponse { messages: MinistryMessage[]; sourceUrl: string; officialUrl: string; errors: string[] }

export type ShortageStatus = 'rupture' | 'tension' | 'remise' | 'arret';
export interface DrugShortage { name: string; status: ShortageStatus; updatedAt: string | null; startedAt: string | null; availableAgainAt: string | null; domains: string[]; url: string | null }
/** Réponse de /api/health/drug-shortages (ANSM, au fil de l’eau). */
export interface DrugShortagesV2 { items: DrugShortage[]; counts: Record<ShortageStatus, number>; latestUpdate: string | null; mitmListUrl: string; errors: string[] }

export type RecallRisk = 'listeria' | 'salmonelle' | 'stec' | 'campylobacter' | 'staphylocoque' | 'histamine' | 'allergene' | 'autre';
export interface ProductRecall { id: string; date: string; label: string; brand: string; category: string; risks: RecallRisk[]; riskText: string; zone: string; url: string }
export interface RecallsResponse {
  since: string; total: number; healthRisk: number;
  byRisk: Partial<Record<RecallRisk, number>>;
  byDay: Array<{ day: string; total: number; healthRisk: number }>;
  latest: ProductRecall[];                      // 10 derniers à risque sanitaire
  errors: string[];
}

/** mg : consultations par an et par habitant standardisé ; autres : ETP pour 100 000 habitants (sf : pour 100 000 femmes). */
export type AplProfession = 'mg' | 'inf' | 'kine' | 'sf' | 'dent';
export interface AplDepartment {
  code: string; name: string;
  apl: Record<AplProfession, number | null>; apl2023: Record<AplProfession, number | null>;
  pop: number; popUnder25: number; shareUnder25: number;   // généralistes, seuil 2,5 ; part en %
}
export interface AplDataset {
  vintage: number; publishedAt: string; source: string;
  france: { apl: Record<AplProfession, number>; apl2023: Record<AplProfession, number>; byYear: Array<{ year: number; aplMg: number; shareUnder25: number; popUnder25: number }> };
  departments: AplDepartment[]; missing: string[];
}

export type HospitalCategory = 'chu' | 'ch' | 'private' | 'gcs' | 'army' | 'other';
export interface EmergencySite {
  finess: string; name: string; commune: string; dept: string; category: HospitalCategory; lat: number; lon: number;
  general: boolean; pediatric: boolean; seasonal: boolean; antenna: boolean;
  passages: number | null; bedsMco: number | null; bedsIcu: number | null; bedsIntensive: number | null; bedsUhcd: number | null;
}
export interface HospitalsDataset {
  vintage: number; finessDate: string; sites: EmergencySite[]; unmatched: string[];
  totals: { sites: number; passages: number; bedsMco: number; bedsIcu: number; bedsIntensive: number; icuSites: number };
  establishments: Array<{ aggregate: string; label: string; count: number }>;
}

// ═══ Trafics, phase A : sources (spec 2026-10-03 panneaux trafic § 2, contrats partagés avec la phase B) ═══
export type RoadEventKind = 'accident' | 'obstruction' | 'queue' | 'weather' | 'closure' | 'lane' | 'works' | 'info';
export interface RoadEvent {
  id: string; kind: RoadEventKind; subtype: string; label: string;      // label : « Accident », « Route coupée », « Bouchon »…
  road: string | null; place: string | null; direction: string | null;  // road « A7 » ; direction « vers Lyon »
  dir: string; start: string; end: string | null;                        // dir « DIR Méditerranée » ; ISO
  severity: 'low' | 'medium' | 'high' | 'highest' | null; safety: boolean;
  planned: boolean; longTerm: boolean;                                   // T2 : planifié, ou démarré depuis plus de 24 h
  lat: number | null; lon: number | null; detail: string;
}
export interface RoadSpeedStation { id: string; dir: string; road: string | null; speed: number; flow: number | null; lat: number | null; lon: number | null }
export interface RoadAggloOfficial { network: string; label: string; sections: number; freeFlow: number; heavy: number; congested: number; unknown: number; congestedPct: number | null; at: string }
export interface ConcededJam { motorway: string; lengthKm: number | null; from: string | null; to: string | null; operator: string | null; importance: 1 | 2 | 3; text: string }
export interface RoadNationalResponse {
  publishedAt: string | null;
  events: RoadEvent[];            // en cours (non planifiés, moins de 24 h), incidents, coupures, bouchons
  longTerm: RoadEvent[];          // fermetures et chantiers de longue durée
  counts: { incidents: number; accidents: number; closures: number; obstructions: number; weather: number; works: number };
  byDir: Array<{ dir: string; incidents: number }>;
  speeds: { at: string | null; stations: number; under50: number; median: number | null; slowest: RoadSpeedStation[] };
  agglos: RoadAggloOfficial[];
  sections: Array<{ id: string; network: string; status: 'freeFlow' | 'heavy' | 'congested' | 'unknown'; path: Array<[number, number]> }>; // sections Traficolor géolocalisées (carte)
  conceded: { at: string | null; jams: ConcededJam[] };
  errors: string[];
}

export interface UrbanJam { road: string | null; from: string | null; to: string | null; lengthKm: number; delayMin: number; magnitude: 1 | 2 | 3; start: string | null; lat: number; lon: number; path: Array<[number, number]> }
export interface UrbanAgglo { name: string; jams: number; jamKm: number; delayMin: number; longest: UrbanJam | null; collectedAt: string }
export interface RoadUrbanResponse { collectedAt: string | null; agglos: UrbanAgglo[]; jams: UrbanJam[]; quota: { callsToday: number; limit: number }; errors: string[] }

export type Squawk = '7500' | '7600' | '7700';
export interface AirEmergency { icao24: string; callsign: string | null; squawk: Squawk; lat: number; lon: number; altitudeM: number | null; firstSeen: string; lastSeen: string; overFrance: boolean }
export interface AirportActivity {
  icao: string; iata: string; name: string; lat: number; lon: number;
  departures: number | null; departuresWindow: { begin: string; end: string } | null;
  onGround: number; approaching: number;
  board: { delayed: number; cancelled: number; at: string } | null;       // Beauvais et Bordeaux seulement
}
export interface AirVolumeSample { at: string; airborneZone: number; airborneFrance: number }
export interface AirAnomaly { callsign: string | null; kind: string; airport: string | null; at: string }
export interface AirOverviewResponse {
  at: string | null; airborneZone: number; airborneFrance: number; onGround: number;
  emergencies: AirEmergency[]; emergencyLog: AirEmergency[];
  airports: AirportActivity[];
  volume: { samples: AirVolumeSample[]; sameHourPrevDays: number[] };     // 8 jours ; valeurs de la même heure les jours précédents, plus récent d'abord
  anomalies: AirAnomaly[];
  credits: { remaining: number | null };
  errors: string[];
}

export type RailAxis = 'sud-est' | 'atlantique' | 'nord' | 'est' | 'intercites-bercy' | 'normandie' | 'province';
export type RailEffect = 'retard' | 'supprime' | 'service-reduit' | 'detour' | 'modifie' | 'ajoute';
export interface RailGroupStats { key: string; label: string; trains: number; avgDelayMin: number | null; maxDelayMin: number | null; cancelled: number; reduced: number; detour: number }
export interface RailTrain {
  id: string; number: string; kind: 'grandes-lignes' | 'ter' | 'autre';
  axis: RailAxis | null; region: string | null;
  origin: string; destination: string; effect: RailEffect; delayMin: number | null;
  status: 'en-cours' | 'a-venir'; updatedAt: string;
  stops: Array<{ name: string; lat: number; lon: number; delayMin: number | null }>;
}
export interface RailOverviewResponse {
  updatedAt: string | null;
  longDistance: { active: number; delayed15: number };
  axes: RailGroupStats[]; regions: RailGroupStats[];
  topDelays: RailTrain[]; trains: RailTrain[];
  errors: string[];
}
export type RailCauseKind = 'intemperies' | 'passage-a-niveau' | 'obstacle' | 'panne-installation' | 'panne-train' | 'malaise' | 'forces-ordre' | 'travaux' | 'autre';
export interface RailSituation { id: string; title: string; cause: string | null; causeKind: RailCauseKind; scope: string; start: string; end: string | null; trains: number }
export interface RailSituationsResponse { at: string | null; situations: RailSituation[]; errors: string[] }

export type MaritimeZone = 'pas-de-calais' | 'manche' | 'atlantique' | 'mediterranee';
export interface MaritimeZoneStats { zone: MaritimeZone; label: string; vessels: number; classA: number; classB: number; atAnchor: number; moored: number; underWay: number; restricted: number; fishing: number }
export interface MaritimePortStats { port: string; vessels: number; atAnchor: number; moored: number; underWay: number; lastSeenAt: string | null }  // lastSeenAt : dernière position reçue dans la zone du port (24 h, UTC)
export interface MaritimeSignal { mmsi: string; name: string | null; type: string | null; status: number; statusLabel: string; lat: number; lon: number; since: string; confirmed: boolean; sensitive: boolean }
export interface MaritimeSensitiveVessel { mmsi: string; name: string | null; type: 'petrolier' | 'passagers'; distanceNm: number }
export interface MaritimeSnapshot {
  at: string | null; lastMessageAt: string | null;
  vessels: number; frenchFlag: number; typedShare: number;            // typedShare en %
  zones: MaritimeZoneStats[]; ports: MaritimePortStats[];
  byType: Record<'cargo' | 'petrolier' | 'passagers' | 'peche' | 'remorqueur' | 'plaisance' | 'grande-vitesse' | 'service' | 'militaire' | 'autre' | 'inconnu', number>;
  signals: MaritimeSignal[];                                          // seulement les confirmés (T3)
  info: { restricted: number; draught: number; fishing: number };
  sensitive: { tankers: number; passenger: number; list: MaritimeSensitiveVessel[] };
  errors: string[];
}

// ═══ Environnement, phase A (spec 2026-10-04 panneaux environnement § 2 ; contrats § 1.1) ═══

// ─── Commun ───
/** Couleur officielle Météo-France et niveau Vigicrues (NivInfViCr) : 1 vert, 2 jaune, 3 orange, 4 rouge. */
export type OfficialColorId = 1 | 2 | 3 | 4;

// ─── Vigilance météo : GET /api/environment/vigilance ───
/** 1 vent violent, 2 pluie-inondation, 3 orages, 4 crues, 5 neige-verglas, 6 canicule, 7 grand froid, 8 avalanches, 9 vagues-submersion. */
export type VigilancePhenomenonId = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type VigilanceEcheance = 'J' | 'J1';
/** Créneau horaire publié (timelaps_items), bornes ISO UTC. */
export interface VigilanceSlot { from: string; to: string; color: OfficialColorId }
export interface VigilancePhenomenon {
  id: VigilancePhenomenonId;
  color: OfficialColorId;            // phenomenon_max_color_id
  slots: VigilanceSlot[];            // [] quand Météo-France ne publie pas de créneau (phénomène 4 crues) : la frise prend toute l'échéance
}
export interface VigilanceDepartment {
  code: string;                      // « 66 », « 2A »
  name: string;                      // « Pyrénées-Orientales » (api/_shared/departments.js DEPT_NAMES)
  color: OfficialColorId;            // max_color_id ; la liste ne garde que jaune et plus
  phenomena: VigilancePhenomenon[];  // jaune et plus, du plus fort au plus faible, puis par id
}
/** Domaine littoral « XX10 » (phénomène 9 vagues-submersion), 25 domaines. */
export interface VigilanceCoastDomain {
  code: string;                      // « 6610 »
  departement: string;               // « 66 » (deux premiers caractères)
  name: string;                      // « Pyrénées-Orientales, littoral »
  color: OfficialColorId;
  slots: VigilanceSlot[];
}
export interface VigilanceColorCount { color: 2 | 3 | 4; count: number }
export interface VigilancePhenomenonCount { id: VigilancePhenomenonId; anyColor: number; counts: VigilanceColorCount[] }
export interface VigilancePeriod {
  echeance: VigilanceEcheance;
  begin: string; end: string;          // begin_validity_time, end_validity_time (UTC)
  maxColor: OfficialColorId;           // max des départements et des domaines littoraux (domaine FRA exclu)
  comment: string | null;              // text_items.text réunis ; null si vide (J1 souvent)
  departments: VigilanceDepartment[];  // jaune et plus seulement ; tri : couleur décroissante puis nom
  greenDepartments: number;            // départements verts (96 moins la liste)
  coast: VigilanceCoastDomain[];       // les 25 domaines, toutes couleurs (affichés en phase B, § 3.4)
  counts: VigilanceColorCount[];       // max_count_items (départements)
  perPhenomenon: VigilancePhenomenonCount[];
}
export type VigilanceBulletinScope = 'national' | 'zonal' | 'departemental';
/** Rubrique d'un texte : heading « Faits nouveaux » (deux-points finaux retirés) ; underline_text pris comme heading quand bold_text est vide. */
export interface VigilanceBulletinParagraph { heading: string; text: string[] }
export interface VigilanceBulletinItem {
  kind: 'situation' | 'suivi';                 // type_group SITUATION / SUIVI
  phenomenon: VigilancePhenomenonId | null;    // hazard_code ; null pour « tous aléas »
  hazard: string;                              // hazard_name (« Pluie », « tous aléas »)
  echeance: VigilanceEcheance;                 // term_names
  color: OfficialColorId;                      // risk_code
  paragraphs: VigilanceBulletinParagraph[];
}
export interface VigilanceBulletin {
  scope: VigilanceBulletinScope;
  domainId: string;                  // « FRA », « ZDF_SUD », « 66 »
  domainName: string;                // « France », « Défense Sud », « Pyrénées-Orientales »
  items: VigilanceBulletinItem[];    // [] : zone sans texte (6 zones sur 7 le 04/10)
}
/** Maximum du jour (jour de Paris) des départements par couleur, sur les publications de l'archive (échéance J). */
export interface VigilanceDayCount {
  date: string; jaune: number; orange: number; rouge: number; publications: number;
  /** Vrai pour le jour de Paris en cours (maximum encore susceptible de monter) et pour un jour dont des cartes n'ont pas pu être lues ; à montrer « jour en cours » ou incomplet. */
  partial?: boolean;
}
export interface VigilanceResponse {
  updateTime: string | null;           // product.update_time de la carte ; null : carte jamais lue
  textsUpdateTime: string | null;      // update_time des textes
  periods: VigilancePeriod[];          // [J, J1] dans cet ordre ; [] sans carte
  bulletins: VigilanceBulletin[];      // national, 7 zonaux (ZDF_NORD, ZDF_EST, ZDF_OUEST, ZDF_PARIS, ZDF_SUD, ZDF_SUD_EST, ZDF_SUD_OUEST), départementaux non vides
  history: { days: VigilanceDayCount[]; since: string | null };  // 30 jours au plus, plus ancien d'abord ; since = premier jour gardé
  readAt: string | null;               // dernière lecture réussie de la carte par le serveur
  errors: string[];
}

// ─── Crues : GET /api/environment/floods ───
export type FloodLevel = OfficialColorId;
/** Point de série, valeur en unité SI (m ou m³/s). Aucun point inventé : un trou reste un trou. */
export interface FloodSeriesPoint { at: string; value: number }
/** Prévision de hauteur publiée par Vigicrues (service « previsions.json », Beta) : fourchette heure par heure, en m. */
export interface FloodForecast { producedAt: string; points: Array<{ at: string; min: number; mean: number; max: number }> }
export interface FloodStation {
  code: string;                        // « Y046401001 » (10 caractères)
  name: string;                        // « Vinca » (LbEntVigiCruInferieur)
  lat: number | null; lon: number | null;   // coordonnées des observations Hub'Eau ; null sans observation
  lastAt: string | null;               // dernière mesure de hauteur (UTC)
  heightM: number | null;              // hauteur au repère de la station (Hub'Eau H en mm / 1000)
  flowM3s: number | null;              // débit (Hub'Eau Q en L/s / 1000) ; null si la station ne publie pas Q
  flowAt?: string | null;              // date propre de la dernière mesure de débit (UTC) ; la hauteur et le débit peuvent différer
  change1hM: number | null;            // dernière hauteur moins celle d'une heure avant (à 10 min près) ; null si absente
  /** Prévision Vigicrues (lot 3, 20/10/2026) ; null ou absente : aucune prévision publiée pour cette station. */
  forecast?: FloodForecast | null;
  heightSeries: FloodSeriesPoint[];    // 48 h, un point par quart d'heure au plus
  flowSeries: FloodSeriesPoint[];      // [] sans débit
}
export interface FloodTerritory { code: string; name: string | null; url: string }  // « 21 », « Méditerranée Ouest », https://www.vigicrues.gouv.fr/territoire/21
export interface FloodSection {
  id: string;                          // CdEntCru « MO12 »
  name: string;                        // lbentcru « Têt »
  level: FloodLevel;                   // NivInfViCr (2 à 4 dans la liste)
  territory: FloodTerritory;
  path: Array<Array<[number, number]>>;  // MultiLineString [lng, lat] tel que publié par Vigicrues (aucun recalage)
  stations: FloodStation[];
}
export interface FloodsResponse {
  readAt: string | null;               // relevé du serveur (InfoVigiCru n'a pas d'heure de bulletin) ; null : jamais lu
  total: number;                       // tronçons surveillés (337 le 04/10)
  counts: { vert: number; jaune: number; orange: number; rouge: number };
  sections: FloodSection[];            // niveaux 2 à 4 seulement ; les verts sont comptés, pas listés
  stationsReadAt: string | null;       // dernière lecture Hub'Eau réussie
  stationsOmitted: number;             // stations au-delà du plafond de 60 (0 en temps ordinaire)
  errors: string[];
}
/** Référence d'un tronçon pour le score, la note de situation, la file de travail, le stress hydro et le poste v2. */
export interface FloodSectionRef { id: string; name: string; level: FloodVigilanceLevel; geometry: LineString | MultiLineString }

// ─── Feux de forêt : GET /api/environment/fires ───
export type FireSatellite = 'Suomi NPP' | 'NOAA-20' | 'NOAA-21' | 'Terra' | 'Aqua';
export type FireSensor = 'VIIRS' | 'MODIS';
/** VIIRS l, n, h ; MODIS 0 à 29 faible, 30 à 79 nominale, 80 à 100 haute (classes FIRMS). */
export type FireConfidence = 'faible' | 'nominale' | 'haute';
export type FirmsSourceId = 'VIIRS_SNPP_NRT' | 'VIIRS_NOAA20_NRT' | 'VIIRS_NOAA21_NRT' | 'MODIS_NRT' | 'VIIRS_SNPP_PUBLIC_24H';
export interface FireDetection {
  id: string;                          // `${lat.toFixed(4)}_${lon.toFixed(4)}_${acq_date}_${HHMM}_${satellite}`
  lat: number; lon: number;
  acquiredAt: string;                  // ISO UTC (acq_date + acq_time complété à 4 chiffres : « 137 » = 01:37)
  satellite: FireSatellite;
  sensor: FireSensor;
  confidence: FireConfidence;
  confidenceRaw: string;               // « l », « n », « h » ou « 0 » à « 100 », tel que publié
  frpMw: number;
  daynight: 'D' | 'N';
  dept: string;                        // département (point dans polygone) ; la liste ne contient que la France
  recurrent: boolean;                  // une détection à moins de 1 km au moins 5 des 10 derniers jours
  foyerId: string;
}
export interface FireAbroadDetection { lat: number; lon: number; acquiredAt: string; frpMw: number; satellite: FireSatellite }
export interface FireFoyer {
  id: string;                          // id de sa première détection
  dept: string;                        // département majoritaire
  depts: string[];
  lat: number; lon: number;            // centroïde pondéré par la FRP
  detections: number;
  passes: number;                      // passages distincts (satellite + heure d'acquisition)
  confirmed: boolean;                  // passes >= 2
  recurrent: boolean;                  // centroïde récurrent (règle de FireDetection.recurrent) : « à vérifier, probablement industriel »
  frpTotalMw: number; frpMaxMw: number;
  firstAt: string; lastAt: string;
  satellites: FireSatellite[];
  confidenceMax: FireConfidence;
  nightDetections: number;
}
export type ForestDangerLevel = 1 | 2 | 3 | 4;   // 1 faible, 2 modéré, 3 élevé, 4 très élevé
export interface ForestDangerDept { dept: string; name: string; j1: ForestDangerLevel; j2: ForestDangerLevel }
/** Départements par niveau pour un jour J1 de la saison (CSV annuel). */
export interface ForestDangerDay { date: string; n1: number; n2: number; n3: number; n4: number }
export interface ForestDanger {
  publishedAt: string;                 // colonne date du dernier jour publié (« 2026-10-03T14:50:06Z »)
  j1Date: string; j2Date: string;      // jours de Paris couverts par J1 et J2 (publication + 1 et + 2 jours)
  season: 'en-saison' | 'hors-saison'; // forestDangerSeason(publishedAt, readAt)
  departments: ForestDangerDept[];     // 96
  history: ForestDangerDay[];          // saison de l'année en cours, plus ancien d'abord (129 jours le 04/10)
}
export interface FiresResponse {
  readAt: string | null;               // dernière collecte FIRMS réussie ; null : jamais
  lastAcquisitionAt: string | null;    // acquisition la plus récente dans la boîte (France et marges)
  sources: Array<{ id: FirmsSourceId; ok: boolean; lastAcquisitionAt: string | null }>;
  detections: FireDetection[];         // France seulement, 24 h glissantes
  abroadCount: number;                 // détections de la boîte hors de France, 24 h
  abroad: FireAbroadDetection[];       // les mêmes, pour la carte (gris clair)
  foyers: FireFoyer[];                 // France, 24 h ; tri : niveau (foyerLevel) puis FRP cumulée
  daily: { days: Array<{ date: string; france: number; recurrent: number }>; since: string | null };  // 10 jours (jour UTC d'acquisition)
  nextPasses: Array<{ satellite: FireSatellite; expectedAt: string }>;  // estimés : passages de la veille + 24 h encore à venir ; [] si inconnus
  forestDanger: ForestDanger | null;   // null : CSV jamais lu
  errors: string[];
}

// ─── Communes autour d'un foyer : GET /api/fires/impacts?lat=&lon= ───
export interface FireImpactCommune { code: string; name: string; dept: string; population: number | null; distanceKm: number }
export interface FireImpactsResponse {
  lat: number; lon: number;
  radiusKm: 10;
  communes: FireImpactCommune[];       // centre de commune à moins de 10 km, du plus proche au plus lointain
  nearest: FireImpactCommune | null;
  georisquesUrl: string | null;        // zonage de la commune la plus proche (forme du lien : § 9, vérification 6)
  readAt: string;
  errors: string[];
}

// ═══ Environnement, phase B (spec 2026-10-04 panneaux environnement § 3 ; contrats § 1.2 ; amendement 2 : Quake.inFrance ; amendement 16 : nonSeismic) ═══

// ─── Sécheresse : GET /api/environment/drought ───
export type DroughtLevel = 'vigilance' | 'alerte' | 'alerte_renforcee' | 'crise';   // valeurs VigiEau telles quelles
export interface DroughtDept {
  dept: string; name: string; region: string;
  /**
   * Amendement 15 : false quand VigiEau publie le département « unavailable » (availability.AEP.status ; niveaux null, Guyane et
   * Mayotte le 04/10) : « donnée indisponible », jamais « aucun arrêté », hors de la répartition par niveau.
   */
  available: boolean;
  max: DroughtLevel | null;            // niveauGraviteMax ; null : aucun arrêté (département disponible seulement)
  superficielle: DroughtLevel | null;  // niveauGraviteSupMax
  souterraine: DroughtLevel | null;    // niveauGraviteSouMax
  potable: DroughtLevel | null;        // niveauGraviteAepMax
}
export interface DroughtDayCount { date: string; vigilance: number; alerte: number; alerte_renforcee: number; crise: number }
export interface DroughtResponse {
  asOf: string | null;                 // availability.AEP.asOf le plus récent
  departments: DroughtDept[];          // 101 (métropole et DROM) ; la carte dessine les 96 de métropole
  counts: Record<DroughtLevel, number> & { aucun: number };     // départements disponibles seulement (amendement 15)
  history: { days: DroughtDayCount[]; since: string | null };   // série serveur depuis la mise en service (référence en construction)
  readAt: string | null;
  errors: string[];
}

// ─── Qualité de l'air : GET /api/environment/air ───
export type AirEpisodeState = 'information' | 'alerte' | 'inconnu';   // « PAS DE DEPASSEMENT » n'est pas un épisode
export interface AirEpisode {
  zoneCode: string; zone: string;      // code_zone, lib_zone (zone de l'AASQA, telle que publiée)
  pollutantCode: string; pollutant: string;   // clé normalisée (PM2.5, PM10, O3, NO2, SO2) et nom français (arbitrage 6)
  date: string;                        // date_ech (jour civil)
  state: AirEpisodeState;
  stateRaw: string;                    // etat tel que publié
  updatedAt: string | null;            // date_maj
}
/** Jours publiés seulement (arbitrage 8) : un jour absent est « prévision non encore publiée ». */
export interface AirPollutantDays { pollutantCode: string; pollutant: string; days: Array<{ date: string; information: number; alerte: number }> }
export interface AirIndexDept {
  dept: string; name: string;
  communes: number;                    // communes couvertes ce jour (codes INSEE seulement, arbitrage 7)
  degrade: number; mauvais: number; tresMauvaisEtPlus: number;   // code_qual 3, 4, 5 et plus
  maxIndex: number | null;             // code_qual le plus haut ; null sans commune
}
export interface AirQualityResponse {
  days: string[];                      // [J, J+1, J+2] (jours de Paris)
  episodesUpdatedAt: string | null;    // date_maj la plus récente de la couche des épisodes
  zonesCovered: number;                // zones distinctes publiées
  episodes: AirEpisode[];              // états autres que « PAS DE DEPASSEMENT » seulement ; tri : jour, état, zone
  perPollutant: AirPollutantDays[];    // barres J, J+1, J+2
  index: { date: string | null; updatedAt: string | null; communes: number; departments: AirIndexDept[] };
  readAt: string | null;
  errors: string[];
}

// ─── Séismes : GET /api/environment/earthquakes ───
export interface Quake {
  id: string;
  at: string;                          // heure d'origine (UTC)
  lat: number; lon: number;
  depthKm: number | null;
  magnitude: number;                   // arrondie au dixième, comme la description publiée (arbitrage 4)
  magType: string | null;              // « MLv », « ml »
  type: string | null;                 // type d'événement publié (null : pas encore qualifié)
  description: string;                 // description.fr (BCSF) ou flynn_region (EMSC)
  status: 'automatique' | 'revu';
  url: string | null;
  dept: string | null;                 // département de l'épicentre ; null en mer ou à l'étranger
  distanceKm: number;                  // distance au territoire : 0 dessus, sinon au dixième (bornée à 999)
  inFrance: boolean;                   // amendement 2 : polygone métropolitain ou eaux françaises
  source: 'BCSF-RéNaSS' | 'EMSC';
}
export interface EarthquakesResponse {
  readAt: string | null;
  source: 'BCSF-RéNaSS' | 'EMSC' | null;   // EMSC = repli
  quakes: Quake[];                     // 7 jours, France et 20 km autour, plus récent d'abord
  nonSeismic: number;                  // tirs de carrière, explosions, glissements écartés sur 7 jours (arbitrage 3, amendement 16)
  errors: string[];
}

// ─── Catastrophes (GDACS) : GET /api/environment/disasters ───
export type DisasterType = 'cyclone' | 'seisme' | 'inondation' | 'volcan' | 'secheresse' | 'feu';
export type DisasterLevel = 'vert' | 'orange' | 'rouge';
export interface DisasterAlert {
  id: string;                          // `${eventtype}-${eventid}` (ex. « TC-1001335 »)
  type: DisasterType;
  level: DisasterLevel;
  name: string;                        // nom GDACS nettoyé (« Tropical Cyclone SIMON-26 »)
  countries: string[];                 // ISO3 des pays touchés (iso3 puis affectedcountries), sans doublon ni vide
  frenchTerritory: string | null;      // libellé du territoire français touché (« La Réunion »), sinon null
  lat: number; lon: number;
  from: string; to: string;            // ISO 8601 UTC
  current: boolean;
  severity: string | null;             // severitydata.severitytext ; null si vide ou « Magnitude 0 »
  url: string | null;                  // fiche GDACS (url.report)
}
export interface DisastersResponse {
  readAt: string | null;
  alerts: DisasterAlert[];             // territoire français d'abord, puis rouge > orange > vert, puis plus récent d'abord
  errors: string[];
}

// ═══ Copernicus EMS : cartographie satellite d'urgence (spec 2026-10-12 Copernicus EMS) ═══

export type EmsCategory = 'feu' | 'inondation' | 'tempete' | 'seisme' | 'mouvement' | 'volcan' | 'industriel' | 'transport' | 'autre';

/** Zone cartographiée : anneau extérieur [lon, lat]. */
export interface EmsZone {
  name: string;
  ring: Array<[number, number]>;
}

/** Activation du service de cartographie rapide ; détail (déclencheur, population, zones) pour les activations françaises en cours seulement. */
export interface EmsActivation {
  code: string;
  category: EmsCategory;
  /** Nom d'origine (anglais), gardé en infobulle. */
  name: string;
  /** Lieu tiré du nom (« New Aquitaine »). */
  place: string;
  /** Territoire français (« Mayotte », « France (Hexagone et Corse) »). */
  territory: string;
  activationTime: string;
  eventTime: string | null;
  closed: boolean;
  gdacsId: string | null;
  products: number;
  url: string;
  activator: string | null;
  population: number | null;
  zones: EmsZone[];
  lon: number | null;
  lat: number | null;
}

/** Réponse de GET /api/environment/ems. */
export interface EmsResponse {
  readAt: string | null;
  active: EmsActivation[];
  recent: EmsActivation[];
  elsewhere: { count: number; countries: string[] };
  errors: string[];
}

// ═══ Événements de sûreté ASNR (spec 2026-10-13 ASNR sûreté) ═══

/** Groupe d'un avis : centre de crise activé, incident d'installation nucléaire, radioprotection (santé, recherche, transport). */
export type AsnrKind = 'crise' | 'installation' | 'radioprotection';

export interface AsnrEvent {
  id: string;
  url: string;
  title: string;
  /** Jour de publication (Paris), « AAAA-MM-JJ ». */
  date: string;
  kind: AsnrKind;
  /** Niveau INES lu dans l'avis ; null si non indiqué. */
  ines: number | null;
  /** Centrale EDF (`NUCLEAR_PLANTS`) ; null hors centrale. */
  plantId: string | null;
  site: string | null;
}

/** Réponse de GET /api/nuclear/asnr. */
export interface AsnrResponse {
  readAt: string | null;
  events: AsnrEvent[];
  errors: string[];
}

// ─── Submersion marine : GET /api/environment/sea-levels ───
export interface TideGauge {
  id: number;                          // identifiant REFMAR (shom_id)
  name: string;                        // « Brest »
  coastDomain: string;                 // domaine de vigilance « 2910 »
  dept: string;
  lat: number; lon: number;
  lastAt: string | null;
  heightM: number | null;              // hauteur d'eau observée (m, zéro hydrographique)
  change1hM: number | null;
  series: Array<{ at: string; value: number }>;   // 24 h, minutes rondes toutes les 10 min plus la dernière mesure (arbitrage 10)
}
export interface SeaLevelsResponse {
  readAt: string | null;
  gauges: TideGauge[];
  predictionAvailable: false;          // le SHOM ne publie pas la marée prédite sans clé (contrats § 9)
  errors: string[];
}

// ═══ Souveraineté, phase A (spec 2026-10-04 panneaux souveraineté § 2 ; contrats § 1.1 ; amendement 7 : conformité aux autorités) ═══

// ─── Commun ───
/** Famille d'un aéronef par son bloc d'adresse OACI (V2, faits § 5.3) : bloc France 380000 à 3BFFFF ; tout le reste, « autres ». */
export type AircraftFamily = 'francais' | 'autres';
/**
 * Précision GNSS dégradée retenue par le score et la situation « Signal défense » (amendement 7, O7 et O17) : des comptes de mailles,
 * jamais un lieu (les mailles localisées ne sont publiées que pour le jour UTC précédent). Phase A : aucune grille, aucun compte.
 */
export interface GnssDegradedCounts {
  rolling24h: number;                               // mailles à précision dégradée sur les 24 dernières heures (pastille, score)
  previousUtcDays: readonly [number | null, number | null];   // deux derniers jours UTC complets, veille d'abord ; null : jour non couvert
  /**
   * Côté navigateur seulement (gnssDegradedCounts, jamais dans la réponse du serveur) : heures entières de mesure quand un compte positif
   * vient d'une fenêtre de moins de 23 h 50 (après un redémarrage du serveur) ; la tuile, la fiche et le brief disent « mesure partielle ».
   */
  partialHours?: number;
}
/** Sources Souveraineté lues pour le score et les tuiles (S3) : false si indisponible ; jamais lu par la formule. */
export interface SovereigntyAvailability { military: boolean; cables: boolean; cyber: boolean }
/** En-tête commun des fichiers statiques datés tirés d'OpenStreetMap (V5). */
export interface OsmFileMeta {
  generatedAt: string;              // ISO, date de génération par le script
  osmBase: string;                  // osm3s.timestamp_osm_base de la réponse Overpass
  licence: 'ODbL 1.0';
  source: string;                   // « © les contributeurs d'OpenStreetMap »
}

// ─── Défense : GET /api/sovereignty/military ───
/**
 * Aéronef militaire ou d'État au-dessus de la France, montré un par un avec son identité publiée par adsb.lol (décision du
 * 08/10/2026, qui remplace la règle O10 : plus aucun masquage, appareils français, PIA, LADD et adresses non OACI compris).
 */
export interface MilitaryAircraft {
  hex: string;                      // adresse 24 bits en minuscules (« 43c700 ») ; « ~… » : adresse non OACI, pays inconnu
  callsign: string | null;          // `flight` sans espaces de remplissage ; null si vide
  registration: string | null;      // `r` (« F-ZFIC », fictif) ; null si non publiée
  type: string | null;              // `t` (« A400 », « A332 »)
  country: string | null;           // pays du bloc OACI (« Royaume-Uni ») ; null hors table ou adresse non OACI
  family: AircraftFamily;
  lat: number; lon: number;
  dept: string | null;              // departementAt ; null au-dessus de la mer territoriale (eaux françaises à moins de 22 km)
  altitudeFt: number | null;        // alt_baro (pieds) ; « ground » écarté avant : un aéronef au sol n'est jamais compté
  speedKt: number | null;           // gs
  track: number | null;
  seenAt: string;                   // instant de la position : `now` d'adsb.lol moins `seen_pos` (ISO UTC)
}
/** Position de /v2/mil dans la zone d'affichage (41 à 51,8 N ; −5,8 à 10,2 E) hors de France : dessinée en gris, jamais comptée. */
export interface MilitaryAbroad {
  hex: string; callsign: string | null; registration: string | null; type: string | null; country: string | null;
  family: AircraftFamily; lat: number; lon: number;
}
/** Appareils du bloc France au-dessus de la France, comptés par département (résumé) ; dept null : au-dessus de la mer territoriale. */
export interface MilitaryDeptCount { dept: string | null; count: number }
/**
 * Urgence militaire (règle T3 du Trafic aérien réutilisée, arbitrage 6), identité complète. `overFrance` garde le sens
 * d'AirEmergency : territoire ou moins de 40 km (APPROACH_KM), pour qu'emergencyColoursPill s'applique tel quel ; `inFrance` est le
 * périmètre V2.
 */
export interface MilitaryEmergency extends AirEmergency {
  registration: string | null;
  family: AircraftFamily;
  type: string | null;
  country: string | null;
  emergency: string | null;         // champ `emergency` publié (« general », « nordo », « unlawful »…) ; null si seul le transpondeur
  inFrance: boolean;
  dept: string | null;              // null au-dessus de la mer territoriale ou hors de France
}
/** Aéronefs distincts (par hex) vus au-dessus de la France pendant une heure UTC, par famille. */
export interface MilitaryHourCount { hour: string; francais: number; autres: number }   // hour : « 2026-10-04T14 »
export interface MilitaryResponse {
  readAt: string | null;            // dernière collecte réussie (horloge du serveur) ; null : jamais lue
  sourceNow: string | null;         // `now` d'adsb.lol de cette collecte (ms, converti en ISO)
  frenchByDept: MilitaryDeptCount[];   // appareils du bloc OACI France au-dessus de la France (V2), par département, mer en dernier
  aircraft: MilitaryAircraft[];     // tous les appareils au-dessus de la France (V2) : français d'abord, puis tri par indicatif
  abroadCount: number;              // aéronefs de la zone d'affichage hors de France : jamais comptés au-dessus de la France
  abroad: MilitaryAbroad[];         // ces mêmes aéronefs, dessinés en gris
  emergencies: MilitaryEmergency[]; // épisodes vus à la dernière lecture, partout dans la zone d'affichage
  emergencyLog: MilitaryEmergency[];// 7 jours, plus récent d'abord
  hourly: { hours: MilitaryHourCount[]; since: string | null };   // 7 jours au plus, plus ancien d'abord ; since : première heure gardée
  errors: string[];
}

// ─── Vigipirate : saisie datée (src/config/vigipirate.ts, tâche A9) et relecture de la page officielle (O14, tâche A8) ───
/** Stades du plan Vigipirate 2026, libellés du SGDSN (arbitrage 18) : une posture, jamais une couleur de niveau. */
export type VigipirateStade = 'vigilance' | 'vigilance-renforcee' | 'alerte-attentat';
export interface VigipirateEntry {
  stade: VigipirateStade;
  depuis: string;                   // « 2026-06-22 » : début du stade (alerte attentat : début des 12 jours)
  posture: string;                  // « été-automne 2026 »
  accents: readonly string[];       // « menace drones », « sites touristiques », « bâtiments publics »
  saisiLe: string;                  // « 2026-10-04 »
  lien: string;                     // « https://www.sgdsn.gouv.fr/vigipirate »
}
/**
 * Relecture quotidienne de https://www.sgdsn.gouv.fr/vigipirate par le serveur (O14) : GET, empreinte du contenu utile, jamais le
 * texte lui-même. Une modification lue après le jour de la saisie affiche « niveau à revérifier sur sgdsn.gouv.fr (page modifiée le
 * JJ/MM) ».
 */
export interface VigipiratePageCheck {
  readAt: string | null;            // dernière lecture réussie (horloge du serveur) ; null : jamais lue
  fingerprint: string | null;       // empreinte (SHA-256 hexadécimal) du contenu utile à cette lecture ; null : jamais lue
  pageChangedAt: string | null;     // lecture où l'empreinte a changé pour la dernière fois (ISO) ; null : aucun changement vu
  errors: string[];
}

// ─── Marine nationale : MMSI vérifiés (O12, tâches A10 et A18) ───
/**
 * MMSI d'un bâtiment de la Marine nationale vérifié sur une source officielle publique (base MARS de l'UIT, page du bâtiment sur
 * defense.gouv.fr) : seul un MMSI vérifié reconnaît un bâtiment en AIS ; sans vérification, aucune ligne « vu en AIS ».
 */
export interface NavyMmsiVerification {
  mmsi: string;
  mmsiVerifiedAt: string;           // « AAAA-MM-JJ » : jour de la vérification
  mmsiSource: string;               // lien de la source officielle consultée
}

// ─── Fichier des câbles sous-marins : Shom en référence, compléments OpenStreetMap (amendement 7, O18 ; public/data/subsea-cables.json) ───
export type CableSourceName = 'Shom' | 'OpenStreetMap';
/** Source du fichier des câbles, datée par son édition ; ordre : câbles du Shom, zones de câbles, zones de mouillage, OpenStreetMap. */
export interface CableDataSource {
  source: CableSourceName;
  dataset: string;                  // fiche data.gouv.fr du Shom, ou « OpenStreetMap »
  layer: string;                    // couche WFS du Shom (« CABLES_BDD_WFS:cblsub_lv »…), ou « Overpass »
  licence: 'CC BY-SA' | 'Licence ouverte 2.0' | 'ODbL 1.0';
  attribution: string;              // « Shom » ou « © les contributeurs d'OpenStreetMap »
  edition: string | null;           // « 2019-01-07 » (câbles du Shom), « 2021-07 » (réglementation), base OSM ; null si non publiée
  url: string;                      // fiche de la donnée et de sa licence
  count: number;                    // objets gardés de cette source
}
export interface CableLanding { commune: string; dept: string; lat: number; lon: number }
export interface SubseaCable {
  id: string;                       // « shom/FR000015019700001 » (identifiant INSPIRE du Shom) ou « way/761201757 » (OSM)
  name: string | null;              // toujours null pour le Shom (il ne publie pas de nom) ; tag name d'OSM, null si absent
  operator: string | null;          // toujours null pour le Shom
  path: Array<Array<[number, number]>>;   // [lng, lat] ; un câble du Shom peut avoir plusieurs lignes
  landings: CableLanding[];         // extrémités dans un département ou à moins de 2 km de sa côte ; vide pour un tronçon du Shom au large
  source: CableSourceName;
  licence: 'CC BY-SA' | 'ODbL 1.0'; // Shom : CC BY-SA (citer « Shom ») ; OpenStreetMap : ODbL 1.0
  outOfService: boolean;            // Shom : STATUS S-57 4 sur tous ses objets (gardé, dessiné en gris, jamais une alerte) ; OSM : false
}
/** Zone réglementaire du Shom (« Réglementation - Navigation ») : polygones [lng, lat] simplifiés à 10 m, trous gardés. */
export interface ShomZone {
  id: string;                       // « shom/FR… »
  name: string | null;              // nom publié (« Sainte-Marie ») ; souvent absent
  info: string | null;              // information en français
  source: 'Shom';
  licence: 'Licence ouverte 2.0';
  polygons: Array<Array<Array<[number, number]>>>;   // polygones : anneau extérieur puis trous
}
export interface CableZone extends ShomZone { cableCategory: 'telecom' | 'power' | null }
/** Zone de mouillage : un navire lent dans une zone permise qui ne recoupe aucune zone de câbles n'est pas signalé (S9). */
export interface AnchorageZone extends ShomZone { anchoringProhibited: boolean; crossesCableZone: boolean }
/** Fichier des câbles : licences mêlées, donc ni licence ni source au niveau du fichier ; source et licence par objet. */
export interface SubseaCablesFile {
  generatedAt: string;              // ISO, date de génération par le script
  osmBase: string;                  // osm3s.timestamp_osm_base de la réponse Overpass
  sources: CableDataSource[];
  cables: SubseaCable[];            // câbles du Shom d'abord, compléments OpenStreetMap (absents du Shom) ensuite
  cableZones: CableZone[];
  anchorageZones: AnchorageZone[];
}

// ─── Fichiers OpenStreetMap (scripts, public/data/) ───
export interface DefenseOsmWork {
  id: string; name: string | null; kind: string;        // kind : tag OSM brut (bunker, barracks, airfield…)
  type: MilitaryBase['type']; lat: number; lon: number; dept: string;
}
export interface DefenseOsmWorksFile extends OsmFileMeta { items: DefenseOsmWork[] }    // public/data/defense-osm-works.json

// ─── Connectivité : GET /api/sovereignty/cables-watch ───
export interface CableAlert {
  id: string;                       // `${mmsi}:${cableId}` : stable, jamais l'horloge (audit 31)
  mmsi: string;
  name: string | null;
  vesselType: string | null;        // typeLabel AIS du relais
  cableId: string;                  // « shom/FR… » (câble du Shom) ou « way/… » (complément OpenStreetMap)
  cableName: string | null;         // null pour un câble du Shom (le Shom ne publie pas de nom) ou un tracé OSM sans nom
  lat: number; lon: number;
  distanceM: number;                // au segment le plus proche du tracé (Shom ou OSM), arrondi au mètre
  speedKn: number;                  // vitesse connue (jamais une absence prise pour 0)
  navStatus: number | null;
  firstSeen: string; lastSeen: string;
  confirmed: boolean;               // revu sur un message AIS postérieur d'au moins 5 min à sa première vue (jamais le même message relu)
  /**
   * Vrai : « non évaluée (flux de la zone muet) » : absente du dernier relevé alors que sa position n'est couverte que par des lots
   * amont muets ; gardée telle quelle (dates, confirmation) jusqu'à ce que le lot reparle. Faux : évaluée par le dernier relevé. Le
   * serveur l'écrit toujours ; facultatif dans le type pour les alertes construites avant ce champ.
   */
  zoneMuted?: boolean;
}
export interface CablesWatchResponse {
  readAt: string | null;            // dernier relevé du relais lu par le serveur ; null : jamais lu
  aisLastMessageAt: string | null;  // dernier message AIS en eaux françaises, selon le relais
  evaluated: boolean;               // false : flux AIS muet depuis plus de 5 min (T3), relais injoignable ou fichier des câbles illisible ; alertes gardées, « non évaluées »
  cablesFile: { generatedAt: string; osmBase: string; cables: number; landings: number } | null;   // câbles Shom et OSM, atterrages (aucun pour un tronçon au large) ; null : fichier illisible
  slowVessels: number | null;       // navires de moins de 2 nœuds du relevé, avant les exclusions (dénominateur de la méthode) ; null quand evaluated est faux (« non évalué », jamais un compte périmé)
  alerts: CableAlert[];             // confirmées d'abord, puis vues une fois ; distance croissante
  errors: string[];
}

// ─── Vigilance cyber : GET /api/sovereignty/cyber ───
export type CertFrKind = 'alerte' | 'avis';
/** Statut officiel d'une alerte (O1) : « Alerte en cours » ou « Clôturée le … » de la page liste, sinon « Clôture de l'alerte » de sa page. */
export type CertFrStatus = 'en-cours' | 'cloturee';
export interface CertFrItem {
  ref: string;                      // « CERTFR-2026-ALE-011 », « CERTFR-2026-AVI-1257 »
  kind: CertFrKind;
  title: string;                    // sans le préfixe « [MàJ] » ni la date entre parenthèses
  product: string | null;           // titre sans « Multiples vulnérabilités dans » ni « Vulnérabilité dans » ; null si illisible
  updatedMark: boolean;             // préfixe « [MàJ] » ou « [Màj] » présent dans le flux
  url: string;
  firstVersion: string;             // date de publication en « AAAA-MM-JJ » (pubDate du flux, première version de la page)
  lastVersion: string | null;       // « Date de la dernière version » de la page ; null : page non lue
  cves: string[];                   // section « Référence CVE » de la page, sinon CVE du résumé du flux ; triés
  kevCves: string[];                // parmi eux, ceux du catalogue KEV
  pageReadAt: string | null;
  status: CertFrStatus | null;      // alerte : statut repris du CERT-FR ; null : avis (pas de statut) ou statut non lu, jamais « en cours » supposé
  closedAt: string | null;          // « AAAA-MM-JJ » : date de clôture d'une alerte close ; null sinon
  exploited: boolean | null;        // le texte de la page dit l'exploitation (« activement exploitées », O3) ; null : page non lue
  exploitedQuote: string | null;    // la phrase citée telle quelle (elle peut attribuer l'exploitation à un éditeur) ; null sinon
}
/** Rapport « Menaces et incidents » de l'ANSSI (flux CTI du CERT-FR, S12) : plus récent d'abord. */
export interface CertFrReport {
  ref: string;                      // « CERTFR-2026-CTI-006 »
  title: string;                    // sans la date finale ni le drapeau de langue
  lang: 'fr' | 'en';
  date: string;                     // « AAAA-MM-JJ »
  url: string;
}
export interface KevItem {
  cve: string; vendor: string; product: string; name: string;
  dateAdded: string;                // « AAAA-MM-JJ »
  dueDate: string | null;
  ransomware: boolean;              // knownRansomwareCampaignUse === 'Known'
  certfrRefs: string[];             // alertes et avis qui citent ce CVE ; non vide : « citée par le CERT-FR »
}
/** Semaine glissante de 7 × 24 h, plus ancienne d'abord ; weekStart : début ISO. */
export interface KevWeek { weekStart: string; added: number; cited: number }
export interface RansomWeek { weekStart: string; count: number }
/** Secteur ou groupe tel que publié par ransomware.live (traduit par la vue), compte sur 30 jours. */
export interface RansomShare { label: string; count: number }
export interface RansomwareSummary {
  lastModified: string | null;      // en-tête last-modified de victims.json
  checkedAt: string | null;         // dernière lecture réussie, 304 compris
  weeks: RansomWeek[];              // 12 semaines, France seulement
  weekCount: number;                // dernière semaine
  baselineWeekly: number | null;    // moyenne hebdomadaire des 90 jours précédant la dernière semaine ; null sans historique
  ratio: number | null;             // weekCount / baselineWeekly ; null si baselineWeekly est null ou nul
  last30: number;
  baseline30: number | null;        // moyenne sur 30 jours des 90 jours précédant les 30 derniers jours
  sectors30: RansomShare[];         // décroissant
  groups30: RansomShare[];
}
/**
 * Fuites publiées en « .fr » ajoutées depuis moins de 30 jours (O5, opération REACTIV de l'ANSSI) : un compte et un lien seulement,
 * jamais un titre, un domaine, un nom ni une description.
 */
export interface HibpSummary {
  readAt: string;                   // lecture de la liste publique (horloge du serveur)
  count: number;
  newestAddedDate: string | null;   // AddedDate telle que publiée de la fuite la plus récente ; null sans fuite
  url: string;                      // https://haveibeenpwned.com/PwnedWebsites
}
export interface CybermalveillanceEntry {
  feed: 'alertes' | 'actualites'; title: string; url: string; published: string | null; updated: string | null;
}
export interface CyberResponse {
  readAt: string | null;            // dernière collecte où au moins une source a répondu
  certfr: {
    readAt: string | null;
    alerts: CertFrItem[];           // plus récent d'abord (lastVersion ?? firstVersion) ; 90 jours
    avis: CertFrItem[];             // plus récent d'abord ; 30 jours
    reports: CertFrReport[];        // flux CTI, plus récent d'abord (S12)
  };
  kev: {
    readAt: string | null; catalogVersion: string | null; dateReleased: string | null; count: number | null;
    recent: KevItem[];              // ajoutées depuis 30 jours ; citées par le CERT-FR d'abord, puis date décroissante
    weeks: KevWeek[];               // 12 semaines
  };
  ransomware: RansomwareSummary | null;   // null : jamais lu
  hibp: HibpSummary | null;               // null : jamais lu
  cybermalveillance: { readAt: string | null; entries: CybermalveillanceEntry[] } | null;
  errors: string[];                 // préfixées par la source : « CERT-FR, avis : HTTP 503 », « CISA KEV : délai dépassé (15000 ms) »
}

// ─── Veille cyber élargie : GET /api/sovereignty/cyber-watch (18/10/2026) ───
export interface CyberWatchCount { label: string; count: number }
export interface RadarAs { asn: number | null; name: string | null; cc: string | null }
export interface CyberWatchRadar {
  readAt: string; dataUntil: string;
  l7: { day: string; value: number }[];   // attaques DDoS applicatives visant la France, par jour, normalisées (1 = maximum de la période)
  l3: { day: string; value: number }[];   // attaques DDoS réseau, idem
  l7Ratio: number | null; l3Ratio: number | null;   // dernier jour rapporté à la médiane des jours précédents
  industries: { label: string; pct: number }[];      // secteurs visés en France sur 7 jours (part en %)
  targetRank: number | null; targetShare: number | null;   // rang et part de la France parmi les pays visés (couche 7, 7 jours)
  hijacks: { id: string; start: string; end: string; hijacker: RadarAs; victims: RadarAs[]; prefixes: number; confidence: number | null; ongoing: boolean }[];
  hijackCount: number;
  leaks: { id: string; start: string; leaker: RadarAs; countries: string[]; prefixes: number | null; finished: boolean }[];
  leakCount: number;
}
export interface CyberWatchAbuse {
  readAt: string;
  urlhaus: {
    last30: number; online: number; threats: CyberWatchCount[]; asns: { asn: number; count: number; name: string | null }[];
    weeks: { weeksAgo: number; count: number }[]; latest: { added: string; host: string; threat: string; asn: number | null }[];
  };
  feodo: {
    total: number; fr: number; frOnline: number;
    servers: { ip: string; port: number | null; malware: string | null; asName: string | null; status: string | null; lastOnline: string | null }[];
  };
}
export interface DdosiaPlace { dept: string; name: string; how: string; lon: number | null; lat: number | null }
export interface DdosiaHost { host: string; first: string; last: string; configs: number; kind: string; place: DdosiaPlace | null }
export interface CyberWatchDdosia {
  readAt: string;
  lastConfig: { id: string; at: string; targets: number; fr: number; tlds: CyberWatchCount[] } | null;
  hosts: DdosiaHost[];             // sites français relevés sur 30 jours, le plus récent d'abord
  days: { day: string; configs: number; targets: number; fr: number; frHosts: string[] }[];
}
export interface CyberWatchLookalikes {
  readAt: string; domains: { domain: string; brand: string; day: string }[]; perDay: { day: string; total: number; matched: number }[];
}
export interface CyberWatchCnil {
  readAt: string; fileDate: string; file: string | null; note: string; quarters: { q: string; count: number }[]; last4: number;
  hackingPct: number | null; externalPct: number | null; sectors: CyberWatchCount[]; origins: CyberWatchCount[];
}
export interface CyberWatchEpss { readAt: string; date: string | null; scores: { cve: string; epss: number | null; percentile: number | null }[] }
export interface CyberWatchEuvd {
  readAt: string; total30: number; last7: number;
  items: { id: string; cve: string | null; vendor: string | null; product: string | null; score: number | null; exploitedSince: string | null; published: string | null }[];
}
export interface CyberWatchService {
  id: string; name: string; url: string; ok: boolean; status: number | null; ms: number | null; error: string | null; downSince: string | null;
  uptime24: number | null; medianMs: number | null; hours: (number | null)[];
}
/** Site français visé par NoName057(16) dans une liste de moins de 24 h, sondé toutes les 10 min par le serveur. */
export interface CyberWatchTarget {
  host: string; ok: boolean; status: number | null; ms: number | null; error: string | null; medianMs: number | null;
  state: 'joignable' | 'lent' | 'injoignable'; since: string | null;
}
/** Exposition d'un site sondé selon Shodan InternetDB (20/10/2026) : ports, logiciels, vulnérabilités connues et suivies. */
export interface CyberWatchExposure {
  host: string; kind: 'service public' | 'site visé'; ips: string[]; known: boolean; ports: number[]; portCount: number; products: string[];
  tags: string[]; cdn: boolean; vulns: string[]; vulnCount: number; tracked: string[];
}
export interface CyberWatchResponse {
  readAt: string | null;
  radar: CyberWatchRadar | null;
  abuse: CyberWatchAbuse | null;
  ddosia: CyberWatchDdosia | null;
  lookalikes: CyberWatchLookalikes | null;
  cnil: CyberWatchCnil | null;
  epss: CyberWatchEpss | null;
  euvd: CyberWatchEuvd | null;
  services: { readAt: string; items: CyberWatchService[] } | null;
  targets: { readAt: string; items: CyberWatchTarget[] } | null;
  /** Absent des réponses d'avant le 20/10/2026 : traité comme null. */
  exposure?: { readAt: string; items: CyberWatchExposure[]; unresolved: number; failed: number } | null;
  errors: string[];
}

// ═══ Souveraineté, phase B (spec § 3 ; contrats § 1.2 ; amendement 7 : O15 à O17, S6 à S8) ═══

// ─── GNSS et météo spatiale : GET /api/sovereignty/gnss ───
/** peu : moins de 5 aéronefs distincts sur la fenêtre (« trop peu d'avions », jamais dessinée). */
export type GnssCellLevel = 'vert' | 'jaune' | 'orange' | 'peu';
export interface GnssCell {
  lat: number; lon: number;         // coin sud-ouest de la maille de 0,5° × 0,5°
  good: number;                     // aéronefs distincts à nac_p ≥ 8
  degraded: number;                 // aéronefs distincts à nac_p de 1 à 7, ou à nac_p 0 après une bonne précision (O16, limite dite en méthode)
  unknown: number;                  // nac_p 0 (précision non déclarée) sans bonne précision antérieure, hors calcul
  pct: number | null;               // 100 × (degraded − 1) / (good + degraded) ; null sous 5 aéronefs
  level: GnssCellLevel;             // jaune de 2 à 10 %, orange au-delà de 10 % : précision de position dégradée, jamais « brouillage » (O15)
  inFrance: boolean;                // centre de la maille au-dessus de la France (V2)
}
export interface GnssDay { date: string; jaune: number; orange: number; general: boolean }   // jour UTC ; mailles françaises
export interface NoaaScaleDay {
  date: string;                     // DateStamp
  observed: boolean;                // clé "0" : observé ; "1" à "3" : prévu
  r: number | null; s: number | null; g: number | null;   // échelles (null : non publiées, prévisions R et S)
  rMinorProb: number | null; rMajorProb: number | null; sProb: number | null;   // probabilités publiées (%)
}
export interface KpPoint { at: string; kp: number }               // tranche de 3 h (time_tag), Kp au tiers
export interface NoaaAlert { productId: string; issuedAt: string; title: string; gScale: number | null }
export interface SpaceWeather {
  readAt: string | null;
  scalesAt: string | null;          // DateStamp + TimeStamp de la clé "0" (UTC)
  today: NoaaScaleDay | null;
  forecast: NoaaScaleDay[];         // J+1 à J+3
  kp: KpPoint[];                    // 7 jours (60 tranches au plus), plus ancien d'abord
  lastAlert: NoaaAlert | null;
}
export interface GnssResponse {
  readAt: string | null;            // dernière collecte complète (5 lectures)
  windowStart: string | null;       // début du cumul ; moins de 24 h après un redémarrage : « référence en construction »
  reads: number;                    // lectures réussies dans la fenêtre
  aircraft: number;                 // aéronefs distincts de la fenêtre
  /**
   * Mailles localisées du jour UTC précédent seulement (O17, choix de l'utilisateur : jamais le glissant en direct, un lieu en direct
   * peut signaler une protection en cours), « peu » comprises ; [] tant que la veille n'est pas couverte.
   */
  cells: GnssCell[];
  cellsDay: string | null;          // jour UTC « AAAA-MM-JJ » des mailles localisées ; null : veille non couverte
  frenchCells: number;              // mailles françaises d'au moins 5 aéronefs (jour des mailles localisées)
  generalDegradation: boolean;      // plus de 30 % des mailles françaises dégradées (jaune ou orange) et Kp ≥ 4,67 dans la fenêtre
  /** Comptes sans lieu (O17) : glissant de 24 h pour la pastille et le score, deux derniers jours UTC complets (veille d'abord) ; hors dégradation générale. */
  degraded: GnssDegradedCounts;
  days: { days: GnssDay[]; since: string | null };   // 14 jours
  spaceWeather: SpaceWeather;
  errors: string[];
}

// ─── Connectivité, grands réseaux : GET /api/sovereignty/connectivity ───
export type MajorNetworkAsn = 3215 | 15557 | 5410 | 12322 | 2200 | 16276;
export interface NetworkVisibility {
  asn: MajorNetworkAsn;
  name: string;                     // « Orange », « SFR », « Bouygues Telecom », « Free », « RENATER », « OVHcloud »
  v4Seeing: number; v4Total: number; v6Seeing: number; v6Total: number;   // routeurs témoins RIPE (RIS) qui voient l'AS
  v4Prefixes: number; v6Prefixes: number;   // préfixes annoncés (base de la règle de baisse, S8)
  visibilityPct: number;            // min(v4Seeing / v4Total, v6Seeing / v6Total) × 100
}
export interface VisibilitySample { at: string; minPct: number }          // query_time, minimum des six réseaux
export interface ExchangePoint { id: number; name: string; city: string | null; updated: string | null; url: string }
/** Préfixes annoncés par réseau à un instantané (clé : ASN), IPv4 + IPv6 : base de la règle de baisse (S8), seuil à poser par B26. */
export interface PrefixSample { at: string; prefixes: Record<string, number> }
/** Réseau non lu à cet instantané : jamais omis, jamais compté à 0 ; `error` = panne nommée (« RIPEstat, AS15557 : HTTP 503 »), null si lecture en cours. */
export interface UnreadNetwork { asn: MajorNetworkAsn; name: string; error: string | null }
export interface ConnectivityResponse {
  readAt: string | null;
  snapshotAt: string | null;        // query_time RIPEstat (00 h, 08 h ou 16 h UTC)
  networks: NetworkVisibility[];    // ordre de MajorNetworkAsn
  unread?: UnreadNetwork[];         // les réseaux de MajorNetworkAsn absents de `networks` : networks + unread = toujours les six
  history: { samples: VisibilitySample[]; since: string | null; prefixSamples?: PrefixSample[] };       // 30 jours
  exchanges: { readAt: string | null; items: ExchangePoint[] } | null;  // PeeringDB, points d'échange en France
  errors: string[];
}

// ─── Registre national des gels : GET /api/sovereignty/sanctions ───
export interface SanctionsPublication {
  publishedAt: string;              // DatePublication (ISO avec décalage de Paris)
  total: number; physiques: number; morales: number; navires: number;
  added: number | null;             // différence des IdRegistre ; null au premier passage (jamais « tout est nouveau »)
  removed: number | null;
}
export interface SanctionsResponse {
  readAt: string | null;            // dernière lecture réussie du fichier complet
  dateCheckedAt: string | null;     // dernière lecture réussie de la date (base du retard)
  current: SanctionsPublication | null;
  history: { publications: SanctionsPublication[]; since: string | null };   // plus ancienne d'abord
  errors: string[];
}

// ─── Zones drones DGAC (public/data/drone-restrictions.json) ───
export interface DroneZone { id: string; remarque: string | null; polygons: Array<Array<Array<[number, number]>>> }  // [lng, lat]
export interface DroneZonesFile {
  generatedAt: string; edition: string;   // « 2025-07-01 » (GetCapabilities)
  source: string;                         // « DGAC / IGN, Géoplateforme »
  licence: string;                        // « CGU cartes.gouv.fr »
  counts: { volInterdit: number; agglomerations: number; kept: number };
  zones: DroneZone[];
}

// ═══ Pannes réseau (spec 2026-10-08 panneaux pannes ; faits .superpowers/sdd/panneaux-couches-pannes/facts.md) ═══

// ─── Télécoms : GET /api/outages/telecom (fichier ARCEP « sites indisponibles » classé par âge et cause) ───
/** Tranche d'âge d'une panne imprévue longue, relative à la publication du fichier. */
export type TelecomAgeBand = '1-3j' | '3-7j' | '7-30j' | '30j+';
/** recente : incident commencé moins de 24 h avant la publication ; longue : plus ancien ; sans-date : incident sans début lisible ou au début futur. */
export type TelecomSiteClass = 'recente' | 'longue' | 'maintenance' | 'sans-date';
export type TelecomTech = '2G' | '3G' | '4G' | '5G';
export interface TelecomSite {
  id: string;                       // « station_anfr:opérateur »
  operator: string;                 // « Orange », « SFR », « Bouygues Telecom », « Free »
  dept: string | null;              // espace final retiré ; null si non renseigné
  commune: string | null;
  insee: string | null;
  lat: number; lon: number;
  techs: TelecomTech[];             // technologies hors service (2G : voix2g ; 3G : voix3g ou data3g ; 4G : voix4g ou data4g ; 5G : data5g)
  voice: 'HS' | 'OK' | null;        // agrégat `voix` de l'ARCEP, lu tel quel
  data: 'HS' | 'OK' | null;         // agrégat `data` de l'ARCEP, lu tel quel
  cause: 'incident' | 'maintenance' | null;
  since: string | null;             // `debut` (heure de Paris) en ISO UTC
  detail: string | null;
  cls: TelecomSiteClass;
  band: TelecomAgeBand | null;      // pour cls === 'longue' seulement
}
export interface TelecomOperatorCount { operator: string; recent: number; long: number; maintenance: number; voiceCut: number; dataCut: number }
/** Pannes récentes d'un département ; dept null : département non renseigné. */
export interface TelecomDeptCount { dept: string | null; recent: number }
/** Fichier ARCEP : jour (« 2026-10-08 ») et heure de publication (Last-Modified, ISO UTC). */
export interface TelecomFileRef { day: string; publishedAt: string }
export interface TelecomOutagesResponse {
  readAt: string | null;            // dernière lecture réussie (horloge du serveur)
  file: TelecomFileRef | null;      // fichier servi ; null : jamais lu
  previousFile: TelecomFileRef | null;
  summary: {
    total: number; recent: number; long: number; maintenance: number; undated: number;
    bands: Record<TelecomAgeBand, number>;
    newSincePrevious: number | null; resolvedSincePrevious: number | null;   // null : fichier précédent illisible
  } | null;
  byOperator: TelecomOperatorCount[];   // ordre : récentes décroissantes, puis nom
  byDept: TelecomDeptCount[];           // départements avec au moins une panne récente, décroissant, null en dernier
  sites: TelecomSite[];                 // tous les sites, récentes d'abord
  history: Array<{ day: string; recent: number }>;  // 30 jours au plus, plus ancien d'abord
  errors: string[];
  press?: TelecomPressReport[];         // pannes signalées par la presse (24 h) ; absent : non lu
}

// ─── Pannes en cours : GET /api/outages/now (téléphone et internet, toutes sources, api/_lib/outages-now.js, 21/10/2026) ───
export type OutageNowSource = 'presse' | 'usagers' | 'arcep' | 'ioda' | 'radar' | 'atlas' | 'rte' | 'edf' | 'statut';
/** Réseaux suivis ; gaz, eau, urgences, paiement et télévision n'ont que la presse (aucun flux ouvert, recherche du 21/10/2026). */
export type OutageNetwork = 'mobile' | 'internet' | 'electricite' | 'cloud' | 'gaz' | 'eau' | 'urgence' | 'paiement' | 'tv';
/** Échelle de confirmation : presse seule, mesurée par une source réseau, confirmée par la page d'état du fournisseur. */
export type OutageRung = 'signalee' | 'mesuree' | 'confirmee';
export interface OutageNowEvidence { source: OutageNowSource; text: string; at: string | null; link: string | null }
export interface OutageNow {
  id: string;                           // « mobile|op:Orange », « mobile|dept:32 », « internet|national », « electricite|ouvrage:<nom> »
  network: OutageNetwork;
  scope: 'operateur' | 'departement' | 'national' | 'inconnu';
  operator: string | null;
  dept: string | null;
  label: string | null;                 // opérateur, « France entière », nom IODA du département ; null : le client nomme le département
  level: 'jaune' | 'orange' | 'rouge';
  since: string | null;                 // première preuve
  until?: string | null;                // fin prévue, quand la source la donne (ouvrage RTE, 22/10/2026)
  national: boolean;                    // pays entier, ou panne d'opérateur dite nationale
  measured: boolean;                    // vue par une source autre que la presse (rung !== 'signalee')
  rung: OutageRung;
  evidence: OutageNowEvidence[];
  exposed?: OutageExposure;             // services publics exposés ; absent : panne sans territoire
}
/** Changement d'état d'une panne (journal serveur, 7 jours). `name` : libellé de la panne, ou code du département (nommé par le client). */
export interface OutageJournalEntry {
  at: string;
  kind: 'nouvelle' | 'aggravee' | 'attenuee' | 'confirmee' | 'retablie';
  id: string;
  network: OutageNetwork;
  name: string;
  dept: string | null;
  level: 'jaune' | 'orange' | 'rouge';
  rung: OutageRung;
}
/** Services publics exposés à une panne (lot 2) : département, communes des antennes coupées de l'opérateur, ou décompte national. */
export type PublicServiceType = 'prefecture' | 'sous_pref' | 'police' | 'gendarmerie' | 'sdis' | 'hopital';
export interface OutageExposure {
  basis: 'departement' | 'communes' | 'national';
  total: number;
  byType: Partial<Record<PublicServiceType, number>>;
  sample: Array<{ type: PublicServiceType; name: string; commune: string | null; dept: string }>;   // vide pour « national »
  points?: Array<{ type: PublicServiceType; name: string; lon: number; lat: number }>;            // carte de la salle ; vide pour « national »
}
/** Panne en cascade (lot 3) : un territoire touché par plusieurs réseaux en moins de 6 h, étapes dans l'ordre des débuts. */
export interface OutageCascade {
  key: string;                          // « dept:13 », « national »
  dept: string | null;
  national: boolean;
  level: 'jaune' | 'orange' | 'rouge';
  steps: Array<{ id: string; network: OutageNetwork; since: string | null }>;
}
export interface OutagesNowResponse {
  generatedAt: string;
  outages: OutageNow[];                 // en cours : vues par au moins une source en direct
  bulletin?: OutageNow[];               // vues par le seul fichier ARCEP du jour (22/10/2026) ; absent : serveur antérieur
  cascades?: OutageCascade[];           // absent : serveur antérieur au lot 3
  journal: OutageJournalEntry[];        // 50 dernières entrées, plus récente d'abord
  sources: Array<{ source: OutageNowSource; readAt: string | null; ok: boolean }>;
  errors: string[];
}

/** Panne télécom signalée par la presse (api/_lib/telecom-press.js, 21/10/2026) : regroupée par opérateur cité, null si aucun. */
export interface TelecomPressReport {
  operator: string | null;
  severity: 'medium' | 'high' | 'critical';
  articles: number;
  sources: number;
  firstAt: string;
  lastAt: string;
  title: string;                        // article le plus récent
  link: string;
  national: boolean;                    // un titre au moins dit la panne nationale
}

// ─── Électricité : GET /api/outages/power (EDF OpenData, RTE IIP, EDF SEI) ───
export type PowerKind = 'imprevue' | 'planifiee';
export interface PowerUnitOutage {
  id: string;                       // identifiant EDF, ou messageId IIP sans version
  name: string;                     // « PALUEL 1 »
  sector: string;                   // filière en français (« Nucléaire », « Gaz fossile »…)
  nuclear: boolean;
  kind: PowerKind;
  lostMw: number;                   // EDF : puissance maximale − disponible ; IIP : capacité indisponible de l'intervalle en cours
  maxMw: number | null;
  start: string; end: string | null;   // ISO UTC
  publishedAt: string | null;
  cause: string | null;             // « Défaillance », « Maintenance prévisionnelle »…
  source: 'edf' | 'rte';
}
export interface TransmissionOutage {
  id: string;                       // messageId sans sens ni version (« 90259 »)
  asset: string;                    // « Mandarins-Sellindge 1 »
  kind: PowerKind;
  start: string; end: string | null; publishedAt: string; reason: string | null;
  directions: Array<{ label: string; unavailableMw: number | null; installedMw: number | null }>;   // « France → Royaume-Uni »
}
/** Signal horaire des îles (EDF SEI) : conseil de consommation, jamais un niveau de vigilance. */
export interface IslandPowerSignal { zone: 'reunion' | 'corse'; at: string; color: string; text: string; cyclone: boolean }
export interface PowerOutagesResponse {
  readAt: string | null;
  edfUpdatedAt: string | null;      // `dataUpdatedAt` du jeu EDF
  edfReadAt: string | null;         // dernière lecture réussie du jeu EDF (horloge du serveur) : le retard EDF se mesure dessus
  iipPublishedAt: string | null;    // `lastBuildDate` du flux production (ISO UTC), affiché comme date de la donnée
  iipReadAt: string | null;         // dernière lecture réussie de l'IIP (horloge du serveur) : le retard IIP se mesure dessus
  unplanned: PowerUnitOutage[];     // en cours, MW décroissants
  planned: PowerUnitOutage[];       // en cours, MW décroissants
  upcoming: PowerUnitOutage[];      // début dans les 7 jours, plus proche d'abord
  transmission: { unplanned: TransmissionOutage[]; planned: TransmissionOutage[] } | null;   // null : IIP illisible
  islands: IslandPowerSignal[];
  history: Array<{ day: string; unplannedMw: number }>;   // 30 jours, MW à 12 h Paris
  errors: string[];
}

// ─── Internet : GET /api/outages/internet (IODA, Cloudflare Radar, rappel RIPEstat) ───
export type InternetScope = 'national' | 'departement' | 'operateur' | 'inconnu';
export interface InternetEvent {
  id: string;                       // « region/1157:1789083000:bgp »
  scope: InternetScope;
  dept: string | null;              // département (scope departement)
  asn: number | null;               // opérateur (scope operateur)
  label: string;                    // « Haute-Vienne », « Scaleway (AS12876) », « France »
  signal: string;                   // datasource IODA : « bgp », « ping-slash24 », « merit-nt », « gtr »
  start: string; end: string | null;   // end null : en cours
  durationSec: number;
  ongoing: boolean;
  staleOpen: boolean;               // en cours depuis plus de 7 jours : écarté du « en cours » (probable recalage)
  score: number;
}
export interface RadarItem {
  id: string; kind: 'anomalie' | 'panne'; label: string; asn: number | null; start: string; end: string | null;
  verified: boolean | null; cause: string | null; outageType: string | null;
  national: boolean;                // portée du pays entier : anomalie sans réseau, ou coupure nationale de la France seule (jamais déduit du libellé, P29)
}
export interface InternetOutagesResponse {
  readAt: string | null;            // dernière lecture réussie d'une des deux sources (horloge du serveur)
  iodaReadAt: string | null;        // instant `until` de la dernière lecture IODA réussie
  radar: { configured: boolean; readAt: string | null; items: RadarItem[] };
  events: InternetEvent[];          // 30 jours, en cours d'abord puis plus récents
  ripe: { snapshotAt: string | null; networks: Array<{ asn: number; name: string; visibilityPct: number }> } | null;
  errors: string[];
}

// ─── Cloud : GET /api/outages/cloud (pages d'état filtrées France, référentiel) ───
export type CloudProvider = 'ovhcloud' | 'scaleway' | 'cloudflare' | 'gcp' | 'aws' | 'outscale' | 'azure';
export type CloudStatus = 'operational' | 'maintenance' | 'degraded' | 'partial' | 'major' | 'unknown';
export interface CloudZone {
  id: string; label: string; status: CloudStatus;
  updatedAt: string | null;         // date publiée du composant ; null : zone déduite de l'absence d'incident (GCP, AWS), jamais datée
  lat: number | null; lon: number | null;
}
export interface CloudIncident {
  id: string; provider: CloudProvider; title: string;
  zones: string[];                  // zones françaises touchées (vide : incident rattaché à la France par son titre)
  state: 'en-cours' | 'surveille';  // en-cours : investigating ou identified (compté) ; surveille : monitoring (listé, non compté)
  impact: 'none' | 'minor' | 'major' | 'critical';
  start: string; updatedAt: string | null; url: string | null;
}
export interface CloudMaintenance { id: string; provider: CloudProvider; title: string; zones: string[]; inProgress: boolean; start: string; end: string | null }
export interface CloudProviderState {
  provider: CloudProvider; label: string;
  readAt: string | null;            // dernière lecture RÉUSSIE de la page (horloge du serveur), null : jamais lue
  zones: CloudZone[]; note: string | null; error: string | null;
}
/** Centre de données du référentiel (OSM, Île-de-France, projets) : un inventaire, jamais un état de service (P5). */
export interface CloudReferenceSite {
  id: string; name: string; operator: string | null; city: string | null; lat: number; lon: number;
  stage: string | null;             // état d'avancement publié (« site existant », « en projet »…), null s'il n'est pas publié
  power: string | null;             // tranche de puissance publiée, null sinon
  source: string;                   // source du site (OpenStreetMap, DRIEAT, uMap…)
}
/** Point d'échange français (PeeringDB, sans coordonnées : listé, jamais dessiné). */
export interface CloudExchange { id: number; name: string; city: string | null; url: string }
export interface CloudOutagesResponse {
  readAt: string | null;            // dernière lecture réussie d'un fournisseur (horloge du serveur)
  providers: CloudProviderState[];  // les sept fournisseurs, dans l'ordre fixe
  incidents: CloudIncident[];       // France, en cours d'abord, comptés une fois
  maintenances: CloudMaintenance[]; // France, en cours d'abord puis à 7 jours
  elsewhere: CloudIncident[];       // incidents des mêmes pages hors France : listés à part, jamais comptés ni colorés
  reference: { generatedAt: string | null; datacenters: CloudReferenceSite[]; exchanges: CloudExchange[] };   // generatedAt : dernière lecture réussie d'une de ses sources (DRIEAT, uMap, PeeringDB), null si aucune
  errors: string[];
}

// ═══ Manifestations : annonces Démosphère, presse française ingérée et signal presse GDELT (spec 2026-10-17 manifestations) ═══

export type ProtestSource = 'demosphere' | 'presse' | 'gdelt' | 'prefecture' | 'giletsjaunes' | 'cgt';
/** annonce : rendez-vous publié à l'avance (Démosphère), jamais confirmé ; signale : relevé dans la presse (française ou GDELT). */
export type ProtestStatus = 'annonce' | 'signale';

/** Article de presse relevé (un par adresse ou par dépêche, sans doublon). */
export interface ProtestArticle {
  url: string;
  domain: string;
  seenAt: string;                      // ISO 8601 UTC : publication (presse française) ou DATEADDED GDELT
  violent: boolean;                    // heurts ou tensions dans le titre ; GDELT : code CAMEO 145
  title: string | null;                // titre de l'article (presse française) ; GDELT : null
  outlet: string | null;               // journal (« Le Dauphiné ») ; GDELT : null
}

/** Manifestation annoncée ou signalée. Sans lieu lisible : lat/lon null (listée, jamais placée sur la carte). */
export interface ProtestItem {
  id: string;
  source: ProtestSource;
  status: ProtestStatus;
  title: string;                       // titre Démosphère ; presse : « Heurts ou tensions » ou « Manifestation ou rassemblement » ; GDELT : libellé CAMEO
  startsAt: string | null;             // ISO 8601 UTC ; Démosphère : début du rendez-vous ; presse et GDELT : dernier article
  allDay: boolean;                     // rendez-vous Démosphère sans heure
  city: string | null;                 // commune, ou département pour un titre qui ne nomme que lui
  dept: string | null;                 // code département (« 31 », « 2A »), Démosphère seulement
  lat: number | null; lon: number | null;
  url: string | null;                  // fiche Démosphère ; presse et GDELT : article le plus récent
  place: string | null;                // lieu de rendez-vous en texte libre tel qu'annoncé par Démosphère ; presse et GDELT : null
  edition: string | null;              // édition Démosphère (« Toulouse ») ; sinon null
  violent: boolean;                    // presse et GDELT : au moins un article de heurts ; Démosphère : toujours false
  participants: number | null;         // presse : plus grand chiffre cité pour ce seul lieu (« 800 personnes ») ; sinon null
  precision: 'commune' | 'departement' | null; // null : sans lieu
  articles: ProtestArticle[];          // presse et GDELT (au plus 8, plus récent d'abord) ; Démosphère : []
  articleCount: number;                // nombre total d'articles du lieu (dépêches reprises comptées une fois)
  /** Arrêté préfectoral (source « prefecture ») : nature, identifiant, heures autorisées, phrase qui décrit le rassemblement. */
  arrete?: ProtestArrete;
}

/** Arrêté préfectoral lié à un rassemblement, relevé dans un recueil des actes administratifs (scripts/build-arretes.mjs). */
export interface ProtestArrete {
  kind: 'drone' | 'interdiction' | 'mesures';
  act: string;                         // identifiant de l'acte (« 45-2026-10-14-00001 »)
  hours: [string, string] | null;      // plage autorisée, heure de Paris (« 07:00 », « 18:00 »)
  excerpt: string | null;              // phrase de l'arrêté qui décrit le rassemblement, 220 caractères au plus
  publishedOn: string | null;          // jour de publication du recueil (« AAAA-MM-JJ »)
}

export interface ProtestsResponse {
  readAt: string | null;               // dernière lecture réussie d'une des trois sources
  items: ProtestItem[];                // signalés d'abord, puis annonces par heure de début
  demosphere: { readAt: string | null; editions: number; failedEditions: string[]; scanned: number };
  gdelt: { readAt: string | null; files: number; missingFiles: number };
  presse: { readAt: string | null; scanned: number; matched: number; unplaced: number };
  errors: string[];
}

// ═══ Criminalité : délinquance enregistrée SSMSI, département et villes de 20 000 habitants et plus (spec 2026-10-17 criminalité) ═══

/** Clé d'indicateur SSMSI (liste fixe de scripts/build-crime.mjs). */
export type CrimeIndicatorKey =
  | 'homicides' | 'tentatives' | 'violencesIntrafamiliales' | 'violencesPhysiques' | 'violencesSexuelles' | 'volsArmes' | 'volsViolents'
  | 'volsSansViolence' | 'cambriolages' | 'volsVehicules' | 'volsDansVehicules' | 'volsAccessoires' | 'degradations'
  | 'stupefiantsUsage' | 'stupefiantsTrafic' | 'escroqueries';

export interface CrimeIndicator {
  key: CrimeIndicatorKey;
  label: string;
  communal: boolean;                   // false : homicides et tentatives, publiés au département seulement
  base: 'habitants' | 'logements';     // dénominateur du taux pour mille (logements : cambriolages)
}

/** [nombre, taux pour mille, nombre de l'année précédente] ; nombre null et taux renseigné : estimation lissée (secret statistique). */
export type CrimeValue = [number | null, number | null, number | null];

export interface CrimeDepartment {
  code: string; name: string; population: number | null;
  values: Partial<Record<CrimeIndicatorKey, CrimeValue>>;
  homicides: Array<{ year: number; count: number | null }>;
}

export interface CrimeCity {
  code: string; name: string; dept: string; lat: number; lon: number; population: number;
  values: Partial<Record<CrimeIndicatorKey, CrimeValue>>;   // indicateurs communaux seulement
}

/** public/data/crime.json, produit par scripts/build-crime.mjs. */
export interface CrimeDataset {
  year: number;
  previousYear: number | null;
  publishedAt: string | null;          // AAAA-MM-JJ : mise à jour du jeu data.gouv
  source: string;
  sourceUrl: string;
  cityMinPopulation: number;
  indicators: CrimeIndicator[];
  france: Partial<Record<CrimeIndicatorKey, Array<{ year: number; count: number; rate: number | null }>>>;
  departments: CrimeDepartment[];
  cities: CrimeCity[];
}

// ─── Webcams (recensement scripts/build-webcams.mjs → public/data/webcams.json) ───
// Contrat partagé avec flux_osint (docs/webcams_format.md) : ne pas renommer ni retirer un champ.

/** État du lien au moment du recensement. */
export type WebcamStatus = 'ok' | 'down' | 'unknown';

export interface WebcamSource {
  id: string;
  name: string;
  license: string | null;
  url: string;
  count: number;
}

export interface Webcam {
  /** Stable : source + identifiant de la source (« osm:node/123456 »). */
  id: string;
  /** Jamais vide (repli « Webcam · <commune> »). */
  name: string;
  /** Position de la caméra (WGS84). */
  lat: number;
  lon: number;
  commune: string | null;
  dept: string | null;
  /** Identifiant d'une entrée de `sources`. */
  source: string;
  pageUrl: string | null;
  imageUrl: string | null;
  streamUrl: string | null;
  license: string | null;
  attribution: string | null;
  status: WebcamStatus;
  httpStatus: number | null;
  contentType: string | null;
  checkedAt: string | null;
  /** Image directe vivante ET licence de réutilisation. */
  countable: boolean;
  /** Placée au centre de sa commune : le diffuseur ne publie pas la position. */
  approx?: true;
}

export interface WebcamsDataset {
  generatedAt: string;
  sources: WebcamSource[];
  webcams: Webcam[];
}

// ─── Flux piétons (publication flux_osint → data/flux-pietons/, contrat flux_osint/docs/francemonitor_flux_format.md) ───
// ESTIMATIONS MODÉLISÉES, jamais des mesures : données agrégées, aucune donnée individuelle.

export interface FluxTopRue { rue: string; chargeP90: number; densiteP90: number; pSaturation: number }

export interface FluxEvent {
  id: string;
  evenement: string;
  ville: string;
  /** null : ville calculée hors de la configuration de flux_osint. */
  codeInsee: string | null;
  debut: string | null;
  lieu: string;
  lieuSuppose: boolean;
  /** [lon, lat] du point de rassemblement. */
  point: [number, number];
  /** p25-p75 : fourchette probable (1 chance sur 2), p10-p90 : fourchette large (8 sur 10) ; `plafond` : personnes que le lieu et
   * les rues à moins de 300 m contiennent debout, `partPlafonnee` : part des tirages ramenés à ce plafond. null : publication
   * antérieure à ces champs. */
  affluence: {
    p10: number; p25: number | null; p50: number; p75: number | null; p90: number; base: string;
    plafond: number | null; partPlafonnee: number | null;
  };
  meteo: string | null;
  recale: boolean;
  cortege: boolean;
  /** Paramètres du rejeu dans le temps (curseur) ; null : publication antérieure au 19/10/2026, sans rejeu. */
  temps: FluxTiming | null;
  calculeLe: string;
  fichier: string;
  resume: { troncons: number; satures: number; goulots: number; topRues: FluxTopRue[] };
}

/** Rejeu : fenêtres d'arrivée et de départ (minutes) et leur facteur de pointe, durée supposée du rassemblement, vitesse de marche (m/s). */
export interface FluxTiming {
  arriveeMin: number; pointeArrivee: number; departMin: number; pointeDepart: number; dureeMin: number; vitesse: number;
}

export interface FluxIndex {
  version: 1;
  generatedAt: string;
  avertissement: string;
  methode: string;
  evenements: FluxEvent[];
}

export type FluxPhase = 'arrivee' | 'depart';

// ═══ Pollens (Atmo France, 20/10/2026) ═══

/** Taxon publié par Atmo France : aulne, bouleau, olivier, graminées, armoise, ambroisie. */
export type PollenTaxon = 'aulne' | 'bouleau' | 'olivier' | 'graminees' | 'armoise' | 'ambroisie';

/** Échéance du panneau et de la carte : J, J+1, J+2. */
export type PollenDay = 'J' | 'J1' | 'J2';

export interface PollenTaxonLevel {
  taxon: PollenTaxon;
  /** Plus haut code Atmo du taxon dans le département (1 très faible à 6 extrêmement élevé). */
  code: number;
}

export interface PollenDeptDay {
  /** Jour d'échéance « AAAA-MM-JJ ». */
  date: string;
  /** Plus haut code Atmo des communes (1 à 6). */
  maxCode: number;
  /** Communes comptées (code lisible). */
  communes: number;
  /** Communes au code 4 (élevé) ou plus. */
  high: number;
  alerte: boolean;
  /** Taxons par code décroissant. */
  taxa: PollenTaxonLevel[];
}

export interface PollenDept {
  /** Code département (« 01 », « 2A », « 971 »). */
  code: string;
  name: string;
  days: PollenDeptDay[];
}

export interface PollenResponse {
  readAt: string | null;
  /** Jours publiés parmi J, J+1 et J+2. */
  days: string[];
  /** `date_maj` la plus récente. */
  updatedAt: string | null;
  departments: PollenDept[];
  /** Associations de surveillance (AASQA) vues dans la réponse. */
  sources: string[];
  errors: string[];
}

// ═══ Zones inondables (Géorisques, 20/10/2026) ═══
/** Scénario de la Directive inondation : crue fréquente, moyenne (~centennale), extrême. */
export type FloodZoneScenario = 'frequent' | 'moyen' | 'extreme';

/** Zone inondable officielle (TRI, débordement de cours d'eau) : anneau extérieur simplifié, `[lon, lat]`, fermé. */
export interface FloodZone {
  id: string;
  scenario: FloodZoneScenario;
  ring: Array<[number, number]>;
}

export interface FloodZonesResponse {
  /** null : aucun scénario lu. */
  readAt: string | null;
  /** Boîte réellement lue (arrondie à 0,05°), `[minLon, minLat, maxLon, maxLat]`. */
  bbox: [number, number, number, number];
  zones: FloodZone[];
  /** Au moins une zone trouvée. Faux hors des territoires à risque important (TRI) : normal, pas une absence de risque. */
  covered: boolean;
  errors: string[];
}

// ── Anticipation (04/11/2026) ──
// Miroir des réponses de /api/anticipation/* (api/_lib/anticipation/*.js). Mêmes noms de champs que le serveur.

/** Échelle de probabilité à sept mots (PHIA / OTAN), du moins au plus probable. */
export type AnticipationWord =
  | 'chance_infime'
  | 'tres_peu_probable'
  | 'peu_probable'
  | 'possibilite_reelle'
  | 'probable'
  | 'tres_probable'
  | 'quasi_certain';

export type AnticipationSignalDomain =
  | 'social'
  | 'transport'
  | 'energy'
  | 'telecom'
  | 'weather'
  | 'cyber'
  | 'health'
  | 'fuel'
  | 'press'
  | 'event';

/** Relevé normalisé cité par un scénario. */
export interface AnticipationSignal {
  id: string;
  domain: AnticipationSignalDomain;
  kind: string;
  source: string;
  origin: string;
  official: boolean;
  dept: string[];
  communes: string[];
  level: string | null;
  value: number | null;
  window: { from: string; to: string } | null;
  publishedAt: string | null;
  observedAt: string;
  checkedAt: string;
  ref: string;
  meta?: {
    phenomenon?: string;
    echeance?: 'J' | 'J1';
    network?: string;
    eventId?: number | null;
    category?: string | null;
    severity?: string | null;
    participants?: number | null;
    /** JSDoc serveur ouvert : d'autres champs propres à chaque nature de signal (previousValue, national...). */
    [key: string]: unknown;
  };
}

export type AnticipationStatus = 'ouvert' | 'arrive' | 'pas_arrive' | 'indecidable' | 'expire' | 'manque';

export interface AnticipationChainLink {
  text: string;
  signalIds: string[];
  levels?: Record<string, string | null>;
}

/** Document officiel qui a levé une bascule (arrêté préfectoral : PDF du recueil ouvert à la page de l'arrêté). */
export interface AnticipationDoc {
  url: string;
  act: string | null;
  title: string | null;
  excerpt: string | null;
  issuer: string | null;
  publishedOn: string | null;
  hours: string[] | null;
}

export interface AnticipationBascule {
  id: string;
  label: string;
  state: 'surveille' | 'atteint';
  at: string | null;
  doc?: AnticipationDoc;
}

export type AnticipationVote = 'utile' | 'deja_su' | 'faux';

export interface AnticipationScenario {
  id: string;
  ruleId: string;
  ruleVersion: number;
  zone: { dept: string[]; communes: string[] };
  window: { from: string; to: string };
  title: string;
  chain: AnticipationChainLink[];
  /** Mot de probabilité ; chaîne vide pour une crise manquée (`status: 'manque'`). */
  word: AnticipationWord | '';
  peakWord?: AnticipationWord;
  why: string;
  unknowns: string[];
  bascules: AnticipationBascule[];
  disconfirmers: string[];
  verify: string[];
  openedAt: string;
  revisedAt: string;
  status: AnticipationStatus;
  closedAt: string | null;
  outcomeNote: string | null;
  /** Enjeux exposés dans les départements de la zone (absent pour un scénario national). */
  exposure?: { urgences: number; passages: number; mainHospitals: string[]; ehpad: number; ehpadPlaces: number; sevesoHaut: number; sevesoBas: number; sources: string[];
    /** Règle crue seulement : établissements dans une zone de crue cartographiée (Géorisques, TRI). */
    flood?: { total: number; counts: Record<string, number>; source: string; sites: Array<{ kind: string; name: string; commune: string; scenario: string; river: string | null; places?: number }> } };
  feedback: Record<AnticipationVote, number>;
}

export type AnticipationHalf = 'matin' | 'apres-midi' | 'soir';

export interface AnticipationAgendaDay {
  /** Jour de Paris AAAA-MM-JJ. */
  day: string;
  /** Aujourd'hui seulement. */
  halves?: Array<{ half: AnticipationHalf; scenarioIds: string[] }>;
  scenarioIds: string[];
  deadlines: Array<{ day: string; level: string | null; title: string; detail: string | null; source: string }>;
}

export interface AnticipationNowResponse {
  generatedAt: string;
  beta: boolean;
  scenarios: AnticipationScenario[];
  agenda: AnticipationAgendaDay[];
  /** Seuls les signaux cités par les scénarios servis, par identifiant. */
  signals: Record<string, AnticipationSignal>;
  unknown: string[];
  /** Source clé non lue : phrase affichée à la place de « rien à signaler ». */
  blind?: string | null;
  errors: string[];
}

export type OutlookDomain = 'meteo' | 'crues' | 'forets' | 'air' | 'pollens' | 'routes' | 'trains' | 'electricite' | 'rassemblements' | 'evenements';
export type OutlookLevel = 'jaune' | 'orange' | 'rouge';

/** Annonce d'un émetteur, attribuée et datée (api/_lib/anticipation/outlook.js). */
export interface OutlookFactor {
  id: string;
  domain: OutlookDomain;
  /** Vide : national. */
  dept: string[];
  days: string[];
  /** Niveau publié par la source ; null : annonce sans niveau. */
  level: OutlookLevel | null;
  title: string;
  detail: string | null;
  source: string;
  /** Lignes [lon, lat] : tronçon de cours d'eau, ou point d'une coupure de route. */
  geo?: number[][][];
  /** Vigilance de demain : part (%) des mêmes annonces qui ont atteint, ou dépassé, ce niveau dans l'archive. */
  odds?: { same: number; above: number | null; days: number; since: string };
  /** Météo de J+2 à J+6, sans vigilance publiée : chances (%) d'atteindre le jaune, l'orange, comptées dans l'archive. */
  chance?: { yellow: number; orange: number | null; days: number; since: string };
  /** Annonce régionale : le lieu exact dans la région est inconnu. */
  wide?: true;
  /** En place depuis plus de 30 jours. */
  standing?: true;
}

/** Établissement à côté d'une annonce placée (api/_lib/anticipation/impacts.js) : proximité constatée, pas un effet prédit. */
export interface OutlookSite {
  id: string;
  kind: string;
  name: string;
  commune: string;
  dept: string;
  lon: number;
  lat: number;
  places: number | null;
  flood: string | null;
  hits: Array<{ factorId: string; domain: OutlookDomain; km: number; days: string[]; check: string }>;
}

/** Perspectives à 7 jours (/api/anticipation/outlook). `until` : dernier jour que la source annonce. */
export interface OutlookResponse {
  generatedAt: string;
  days: string[];
  coverage: Array<{ domain: OutlookDomain; source: string; read: boolean; until: string | null }>;
  factors: OutlookFactor[];
  cells: Array<{ dept: string; day: string; level: OutlookLevel | null; domains: OutlookDomain[]; factorIds: string[] }>;
  /** Travaux SNCF dont le titre ne dit pas les jours. */
  undated: Array<{ scope: string; title: string; trains: number; source: string }>;
  sites: { total: number; items: OutlookSite[] };
  /** Par mois (« 12 ») : jours observés, et par département jours en vigilance jaune ou plus, orange ou plus. */
  usual: Record<string, { days: number; since: string; depts: Record<string, number[]> }>;
}

/** Contrôle des questions du lendemain : écart quadratique moyen publié (`error`) et de l'habitude seule (`habit`), 0 : parfait. */
export interface DailyScore {
  cases: number;
  events: number;
  days: number;
  error: number;
  habit: number;
  bins: Array<{ from: number; to: number; cases: number; said: number; seen: number }>;
}

/** Questions du lendemain (/api/anticipation/questions). `probs` et `habit` suivent l'ordre de `depts`. */
export interface DailyQuestions {
  day: string;
  madeAt: string;
  /** Faux : la dernière annonce porte sur un jour passé. */
  current: boolean;
  blind: boolean;
  vigilanceRead: boolean;
  depts: string[];
  topics: Array<{ id: string; label: string; ask: string; learned: boolean; probs: number[]; habit: number[] }>;
  /** Annonces figées la veille et jugées ; null avant la première. */
  live: DailyScore | null;
  /** Même modèle rejoué jour après jour sur l'historique. */
  replay: DailyScore;
}

/** Réseau des effets en chaîne (/api/anticipation/network). `habits` suit l'ordre de `depts`. */
export interface ChainNetwork {
  madeAt: string;
  /** Jours d'historique utilisables pour les liens. */
  days: number;
  depts: string[];
  topics: Array<{ id: string; label: string }>;
  links: ChainLink[];
  habits: Record<string, number[]>;
  places: Record<string, ChainPlaces>;
  /** Causes en cours, 48 dernières heures. */
  active: Array<{ cause: string; dept: string; at: string; title: string }>;
  pressRead: boolean;
}

export interface ChainLink {
  cause: string;
  effect: string;
  why: string;
  where: 'ici' | 'region' | 'rail';
  cases: number;
  days: number;
  hits: number;
  usual: number;
  lift: number;
  proven: boolean;
}

export interface ChainPlaces {
  pop: number;
  urgences: Array<[string, number]>;
  urgencesTotal: number;
  ehpad: number;
  ehpadPlaces: number;
  seveso: number;
  gares: Array<[string, number]>;
  garesTotal: number;
  rail: string[];
}

export interface AnticipationNote {
  day: string;
  generatedAt: string;
  bluf: string;
  /** Source clé non lue à 7 h ; absent des notes d'avant le 23/12/2026. */
  blind?: string | null;
  /** Relevés absents, périmés ou en erreur au tick qui a figé la note. */
  degraded: string[];
  today: AnticipationScenario[];
  week: Array<{ day: string; scenario: AnticipationScenario }>;
  sinceYesterday: { opened: AnticipationScenario[]; closed: AnticipationScenario[] };
}

export interface AnticipationBilan {
  /** AAAA-MM. */
  month: string;
  emitted: number;
  arrived: number;
  notArrived: number;
  undecided: number;
  missed: number;
  /** Signaux écartés du compte des crises manquées (suite d'un fait passé, fait divers, lieu incertain). */
  missedExcluded?: number;
  byWord: Array<{ word: string; closed: number; arrived: number; percent: number | null }>;
  byRule: Array<{ ruleId: string; title: string; emitted: number; arrived: number; useful: number; inReview: boolean; suspended?: boolean; arrivalTest: string }>;
}
