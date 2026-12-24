import type { DataSourceStatus } from '../types/index.ts';
import { Watchdog } from './watchdog.ts';
import { buildReviewSignalFromSource, buildSourceQualityRow } from './qualityMappers.ts';
import { getObservedMetrics } from './source-quality-history.ts';
import type {
  MethodScaleRow,
  ModuleQualityRow,
  ObservedMetrics,
  QualitySourceRow,
  QualitySummaryMetric,
  SignalToReview,
  SourceQualityRegistryEntry,
  SourcesQualityDashboardData,
  SourcesQualityDashboardOptions,
} from './qualityMeta.ts';
import { formatQualityDate } from './qualityMeta.ts';
import { HEALTH_SOURCE_NAMES } from '../config/health-sources.ts';
import { AIR_POSITIONS_SOURCE } from '../config/traffic-sources.ts';

// natureBaseline : socle de confiance lié à la NATURE de la source, snappé sur la
// grille {90 API officielle avec clé, 80 API publique, 65 RSS, 50 scraping/communautaire}
// au plus proche de l'ancien score codé en dur. Le score final combine ce socle (40 %)
// avec le comportement observé (60 %) — voir computeSourceQualityScore.
const SOURCE_REGISTRY: SourceQualityRegistryEntry[] = [
  {
    id: 'rss-pqr',
    name: 'Flux RSS actualités',
    domain: 'Actualités',
    sourceType: 'media',
    natureBaseline: 65,
    watchdogNames: ['RSS PQR', 'Flux RSS actualités'],
    mappedIndicators: ['source', 'date de publication', 'classification'],
    limits: ['Qualité variable selon les médias', 'Certaines sources peuvent bloquer les proxys'],
  },
  {
    id: 'meteo-france',
    name: 'Météo-France',
    sourceUrl: 'https://vigilance.meteofrance.fr/',
    domain: 'Météo',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Météo-France'],
    mappedIndicators: ['source', 'vigilance', 'date', 'criticité'],
    limits: ['Dépendance à la disponibilité API'],
  },
  {
    id: 'vigicrues',
    name: 'Vigicrues',
    sourceUrl: 'https://www.vigicrues.gouv.fr',
    domain: 'Crues',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Vigicrues'],
    mappedIndicators: ['source', 'niveau', 'date'],
    limits: ['Granularité dépendante des tronçons publiés'],
  },
  {
    id: 'hubeau',
    name: 'Hub’Eau hydrométrie',
    sourceUrl: 'https://hubeau.eaufrance.fr/page/api-hydrometrie',
    domain: 'Hydrométrie',
    sourceType: 'open_data',
    natureBaseline: 90,
    watchdogNames: ['Hub’Eau hydrométrie'],
    mappedIndicators: ['source', 'fraîcheur', 'âge observation', 'confiance', 'appui mesuré'],
    limits: ['Appui OSINT, pas télémesure EDF barrage par barrage'],
  },
  {
    id: 'ecowatt',
    name: 'Écowatt RTE',
    sourceUrl: 'https://www.monecowatt.fr',
    domain: 'Énergie',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Écowatt RTE'],
    mappedIndicators: ['source', 'signal', 'statut', 'fraîcheur'],
    limits: ['Signal agrégé, pas diagnostic local exhaustif'],
  },
  {
    id: 'nuclear-rte',
    name: 'Nucléaire RTE',
    sourceUrl: 'https://www.services-rte.com/fr/visualisez-les-donnees-publiees-par-rte.html',
    domain: 'Énergie',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Nucléaire RTE'],
    mappedIndicators: ['source', 'indisponibilités', 'statut'],
    limits: ['Dépend de la disponibilité des flux RTE'],
  },
  {
    id: 'asnr',
    name: 'ASNR',
    sourceUrl: 'https://www.asnr.fr/actualites',
    domain: 'Énergie',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['ASNR'],
    mappedIndicators: ['activation du centre de crise', 'événement de sûreté et niveau INES', 'centrale concernée'],
    limits: ['Avis publiés avec quelques heures à jours de décalage', 'Niveau INES pas toujours indiqué dans l’avis'],
  },
  {
    id: 'sncf',
    name: 'SNCF',
    sourceUrl: 'https://ressources.data.sncf.com/explore/dataset/api-sncf/',
    domain: 'Transport',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['SNCF'],
    mappedIndicators: ['source', 'statut', 'cache', 'date'],
    limits: ['Couverture et fraîcheur variables selon endpoint'],
  },
  {
    id: 'cyber',
    name: 'Cyber',
    sourceUrl: 'https://www.cert.ssi.gouv.fr',
    domain: 'Cyber',
    sourceType: 'technical',
    natureBaseline: 80,
    // Cinq lignes datées du panneau des sources (arbitrage 22) ; identifiant et nom gardés pour l'historique de qualité.
    watchdogNames: ['CERT-FR', 'CISA KEV', 'Ransomware.live', 'Have I Been Pwned', 'Cybermalveillance.gouv.fr'],
    mappedIndicators: ['alerte CERT-FR en cours (statut officiel)', 'dernière version', 'vulnérabilité exploitée (catalogue KEV)', 'revendications agrégées', 'fuites en .fr'],
    limits: ['Revendications non confirmées par les entités visées ; une vulnérabilité ne compte que si son exploitation est connue'],
  },
  {
    id: 'finance',
    name: 'Finance',
    domain: 'Finance',
    sourceType: 'technical',
    natureBaseline: 80,
    watchdogNames: ['Finance'],
    mappedIndicators: ['source', 'date', 'valeurs marché'],
    limits: ['Données indicatives, pas conseil financier'],
  },
  {
    id: 'bce',
    name: 'BCE',
    sourceUrl: 'https://data.ecb.europa.eu',
    domain: 'Finance',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['BCE'],
    mappedIndicators: ['CISS France et zone euro', 'taux directeurs', '€STR', 'EUR/USD (taux de référence)'],
    limits: ['Valeurs publiées avec 1 à 2 jours ouvrés de décalage', 'Seuils de niveau France Monitor, pas BCE'],
  },
  {
    id: 'oat-bund',
    name: 'Écart OAT-Bund',
    domain: 'Finance',
    sourceType: 'technical',
    natureBaseline: 60,
    watchdogNames: ['Écart OAT-Bund'],
    mappedIndicators: ['écart de taux à 10 ans France-Allemagne', 'courbe relevée un point par jour'],
    limits: ['Source de marché non officielle (TradingView)', 'Courbe en constitution depuis le 12/10/2026'],
  },
  {
    id: 'fires-nasa',
    name: 'NASA FIRMS',
    sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/active_fire/',
    domain: 'Environnement',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['NASA FIRMS'],
    mappedIndicators: ['source', 'détection', 'confiance'],
    limits: ['Détections satellites à interpréter avec prudence'],
  },
  {
    id: 'fire-mtg-frp',
    name: 'MTG-FRP LSA SAF',
    sourceUrl: 'https://lsa-saf.eumetsat.int/en/news/news/release-of-mtg-fire-radiative-power-product-as-demonstration/',
    domain: 'Environnement',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['MTG-FRP LSA SAF'],
    mappedIndicators: ['source', 'heure d’observation', 'âge', 'fraîcheur'],
    limits: ['Produit de démonstration EUMETSAT LSA SAF'],
  },
  {
    id: 'fire-radar-2d',
    name: 'Radar Météo-France',
    sourceUrl: 'https://portail-api.meteofrance.fr/web/fr/api/DPRadar',
    domain: 'Environnement',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Radar Météo-France'],
    mappedIndicators: ['source', 'heure d’observation', 'âge', 'fraîcheur'],
    limits: ['Mosaïque de réflectivité 1 km du worker radar, sans diagnostic automatique'],
  },
  {
    id: 'forest-danger',
    name: 'Météo des forêts',
    sourceUrl: 'https://meteofrance.com/meteo-des-forets',
    domain: 'Environnement',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['Météo des forêts'],
    mappedIndicators: ['source', 'niveau de danger', 'date de publication'],
    limits: ['Publication quotidienne en saison (juin à l’automne) ; hors saison, dernière publication affichée'],
  },
  {
    id: 'vigieau',
    name: 'VigiEau',
    sourceUrl: 'https://vigieau.gouv.fr',
    domain: 'Sécheresse',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['VigiEau'],
    mappedIndicators: ['niveau par département', 'niveau par usage', 'date des arrêtés'],
    limits: ['Un stock : hors du score', 'Arrêtés relus chaque nuit par VigiEau'],
  },
  {
    id: 'atmo',
    name: 'Atmo France',
    sourceUrl: 'https://www.atmo-france.org/',
    domain: 'Qualité de l’air',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['Atmo France'],
    mappedIndicators: ['épisodes de pollution', 'indice ATMO', 'date de mise à jour'],
    limits: ['Communes couvertes par les AASQA seulement', 'Textes des arrêtés préfectoraux absents du flux'],
  },
  {
    id: 'bcsf-renass',
    name: 'BCSF-RéNaSS',
    sourceUrl: 'https://renass.unistra.fr/fr/',
    domain: 'Séismes',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['BCSF-RéNaSS'],
    mappedIndicators: ['magnitude', 'profondeur', 'statut automatique ou revu'],
    limits: ['Métropole, Corse et eaux françaises ; EMSC en repli', 'Outre-mer hors champ'],
  },
  {
    id: 'gdacs',
    name: 'GDACS',
    sourceUrl: 'https://www.gdacs.org/',
    domain: 'Catastrophes',
    sourceType: 'official',
    natureBaseline: 75,
    watchdogNames: ['GDACS'],
    mappedIndicators: ['niveau d’alerte (vert, orange, rouge)', 'type d’aléa', 'territoire ou pays touché'],
    limits: ['Alertes calculées par modèle (ONU / Commission européenne), pas une vigilance officielle française', 'Monde : orange et rouge seulement'],
  },  {
    id: 'copernicus-ems',
    name: 'Copernicus EMS',
    sourceUrl: 'https://mapping.emergency.copernicus.eu/',
    domain: 'Catastrophes',
    sourceType: 'official',
    natureBaseline: 85,
    watchdogNames: ['Copernicus EMS'],
    mappedIndicators: ['activation de la cartographie satellite d’urgence', 'zones cartographiées', 'population dans l’emprise'],
    limits: ['Activations à la demande des États', 'Zones et cartes publiées avec quelques heures à jours de décalage'],
  },

  {
    id: 'shom-refmar',
    name: 'Marégraphes SHOM',
    sourceUrl: 'https://refmar.shom.fr',
    domain: 'Submersion marine',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['Marégraphes SHOM'],
    mappedIndicators: ['hauteur d’eau', 'variation sur 1\u00a0h'],
    limits: ['Marée prédite non publiée sans clé', '19 ports suivis'],
  },
  {
    id: 'military-flights',
    name: 'Vols militaires',
    sourceUrl: 'https://www.adsb.lol',
    domain: 'Défense',
    sourceType: 'technical',
    natureBaseline: 65,
    watchdogNames: ['Vols militaires'],
    // O9 : même libellé que le gros chiffre du panneau Défense.
    mappedIndicators: ['relevé du serveur', 'aéronefs militaires ou d’État visibles en ADS-B au-dessus de la métropole', 'urgences confirmées'],
    limits: ['Couverture communautaire : un appareil absent du flux n’est pas absent du ciel'],
  },
  // Souveraineté, phase B (tâche B28) : lignes datées du panneau des sources (contrats § 3.4 ; amendement 7, O15, O17, S7, S8).
  {
    id: 'gnss-grid',
    name: 'Grille GNSS',
    sourceUrl: 'https://www.adsb.lol',
    domain: 'Défense',
    sourceType: 'technical',
    natureBaseline: 50,
    watchdogNames: ['Grille GNSS'],
    mappedIndicators: ['précision de position déclarée (nac_p)', 'mailles de 0,5°', 'compte des 24 h glissantes, sans lieu'],
    limits: [
      'Couverture communautaire adsb.lol : une maille sans avion n’est pas une maille calme',
      'Une maille dégradée est à vérifier : seules la DGAC et l’ANFR qualifient un brouillage',
      'Mailles localisées publiées pour le jour UTC précédent seulement ; en direct, un compte sans lieu',
    ],
  },
  {
    id: 'noaa-swpc',
    name: 'NOAA SWPC',
    sourceUrl: 'https://www.swpc.noaa.gov/',
    domain: 'Météo spatiale',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['NOAA SWPC'],
    mappedIndicators: ['échelles R, S et G', 'indice Kp', 'dernière alerte'],
    limits: ['Indice planétaire, pas régional', 'Prévisions de R et S publiées en probabilités seulement'],
  },
  {
    id: 'ripestat',
    name: 'RIPEstat',
    sourceUrl: 'https://stat.ripe.net',
    domain: 'Connectivité',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['RIPEstat'],
    mappedIndicators: ['routeurs témoins RIPE (RIS)', 'préfixes annoncés', 'instantané'],
    limits: ['Hors score : visibilité d’un réseau, pas sa disponibilité', 'Un instantané toutes les 8 heures'],
  },
  {
    id: 'gels-avoirs',
    name: 'Registre des gels',
    sourceUrl: 'https://gels-avoirs.dgtresor.gouv.fr/',
    domain: 'Sanctions',
    sourceType: 'official',
    natureBaseline: 90,
    watchdogNames: ['Registre des gels'],
    mappedIndicators: ['date de publication', 'entrées par nature', 'nouveaux gels et radiations'],
    limits: ['Hors score', 'Aucun nom affiché'],
  },
  {
    id: 'ais-maritime',
    name: 'AIS maritime',
    sourceUrl: 'https://openwaters.io/ais/',
    domain: 'Maritime',
    sourceType: 'technical',
    natureBaseline: 65,
    watchdogNames: ['AIS maritime'],
    mappedIndicators: ['source', 'statut', 'positions'],
    limits: ['AIS incomplet ou volontairement désactivé'],
  },
  {
    id: 'air-traffic',
    name: 'Trafic aérien',
    sourceUrl: 'https://opensky-network.org',
    domain: 'Aviation',
    sourceType: 'technical',
    natureBaseline: 65,
    // Lignes du panneau des sources hors Watchdog (aperçu du panneau et positions de la carte) : historique échantillonné par App.ts (recordStatusSamples).
    watchdogNames: ['Trafic aérien', AIR_POSITIONS_SOURCE],
    mappedIndicators: ['source', 'statut', 'positions'],
    limits: ['Couverture publique limitée'],
  },
  {
    id: 'arcep',
    name: 'ARCEP sites mobiles',
    sourceUrl: 'https://www.data.gouv.fr/datasets/5f7c7fae9cd6c79b58da3e20/',
    domain: 'Infrastructures',
    sourceType: 'open_data',
    natureBaseline: 80,
    // Ligne du panneau des sources hors Watchdog (A10) : historique échantillonné par App.ts (recordStatusSamples).
    watchdogNames: ['ARCEP sites mobiles'],
    mappedIndicators: ['date de publication du fichier', 'sites indisponibles', 'pannes récentes'],
    limits: ['Déclarations des opérateurs, fichier quotidien : pas un état en continu', 'Pas un inventaire complet du réseau'],
  },
  {
    id: 'edf-indispo',
    name: 'EDF indisponibilités',
    sourceUrl: 'https://opendata.edf.fr/datasets/indisponibilites-des-moyens-de-production-edf-sa',
    domain: 'Énergie',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['EDF indisponibilités'],
    mappedIndicators: ['date de mise à jour du jeu', 'arrêts imprévus', 'maintenances'],
    limits: ['Moyens de production EDF seulement, pas toutes les installations', 'Aucune coupure chez les particuliers'],
  },
  {
    id: 'rte-iip',
    name: 'RTE IIP',
    sourceUrl: 'https://iip.cloud-rte-france.com',
    domain: 'Énergie',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['RTE IIP'],
    mappedIndicators: ['date de publication des messages', 'indisponibilités de production et de transport'],
    limits: ['Messages REMIT déclaratifs, publiés avec délai', 'Emplacement d’une unité parfois inconnu'],
  },
  {
    id: 'edf-sei',
    name: 'EDF SEI (îles)',
    sourceUrl: 'https://opendata.edf.fr',
    domain: 'Énergie',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['EDF SEI (îles)'],
    mappedIndicators: ['signal horaire', 'La Réunion', 'Corse'],
    limits: ['Deux territoires seulement', 'Signal de tension, pas une mesure de panne'],
  },
  {
    id: 'ioda',
    name: 'IODA',
    sourceUrl: 'https://ioda.inetintel.cc.gatech.edu',
    domain: 'Infrastructures',
    sourceType: 'technical',
    natureBaseline: 65,
    watchdogNames: ['IODA'],
    mappedIndicators: ['événements par pays, département et opérateur', 'date de lecture'],
    limits: ['Signal réseau indirect', 'Un événement ouvert depuis plus de 7\u00a0jours est probablement un recalage'],
  },
  {
    id: 'cloudflare-radar',
    name: 'Cloudflare Radar',
    sourceUrl: 'https://radar.cloudflare.com/fr-fr/security/fr',
    domain: 'Infrastructures',
    sourceType: 'technical',
    natureBaseline: 65,
    watchdogNames: ['Cloudflare Radar'],
    mappedIndicators: ['anomalies de trafic', 'coupures vérifiées', 'date de lecture'],
    limits: ['Jeton gratuit à poser sur le serveur : sans lui, source non configurée et non échantillonnée', 'Une anomalie de trafic n’est pas une coupure'],
  },
  {
    id: 'cloud-status',
    name: 'Pages d’état cloud',
    domain: 'Infrastructures',
    sourceType: 'technical',
    natureBaseline: 60,
    watchdogNames: ['Pages d’état cloud'],
    mappedIndicators: ['incidents en cours', 'maintenances', 'état des zones françaises'],
    limits: ['Pages d’état déclaratives des fournisseurs', 'Azure ne publie pas d’état par région', 'Un statut mondial n’est pas un statut France'],
  },
  {
    id: 'health',
    name: 'Santé publique France',
    sourceUrl: 'https://odisse.santepubliquefrance.fr',
    domain: 'Santé',
    sourceType: 'official',
    natureBaseline: 90,
    // Sources santé hors Watchdog (panneau des sources) : leur historique est échantillonné par App.ts (recordStatusSamples).
    watchdogNames: [...HEALTH_SOURCE_NAMES],
    mappedIndicators: ['source', 'date', 'indicateurs santé'],
    limits: ['Données agrégées, pas diagnostic médical'],
  },
  {
    id: 'eolien',
    name: 'Éolien France',
    sourceUrl: 'https://odre.opendatasoft.com/explore/dataset/parc-prod-par-filiere/',
    domain: 'Énergie',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['Éolien France'],
    mappedIndicators: ['production', 'facteur de charge', 'alerte'],
    limits: ['Production estimée selon sources disponibles'],
  },
  {
    id: 'gas',
    name: 'Gaz',
    sourceUrl: 'https://odre.opendatasoft.com',
    domain: 'Énergie',
    sourceType: 'official',
    natureBaseline: 80,
    watchdogNames: ['Gaz'],
    mappedIndicators: ['source', 'statut', 'stockage'],
    limits: ['Plusieurs opérateurs, disponibilité variable'],
  },
  {
    id: 'oil',
    name: 'Pétrole',
    sourceUrl: 'https://www.statistiques.developpement-durable.gouv.fr',
    domain: 'Énergie',
    sourceType: 'open_data',
    natureBaseline: 80,
    watchdogNames: ['Pétrole'],
    mappedIndicators: ['source', 'fraîcheur', 'tension carburant'],
    limits: ['Indicateur de tension, pas prévision'],
  },
];

const MODULE_MATRIX: ModuleQualityRow[] = [
  {
    module: 'Hub’Eau',
    availableIndicators: ['source', 'fraîcheur de mesure', 'âge observation', 'confiance', 'niveau mesuré'],
    mappedFields: ['sourceName', 'freshnessLabel', 'ageMinutes', 'confidenceScore'],
    harmonizationStatus: 'mappé',
    comment: 'Le module expose déjà une structure de qualification exploitable.',
  },
  {
    module: 'Météo',
    availableIndicators: ['source', 'vigilance', 'date', 'criticité'],
    mappedFields: ['sourceName', 'severity', 'publishedAt'],
    harmonizationStatus: 'partiel',
    comment: 'La criticité est lisible via les niveaux de vigilance.',
  },
  {
    module: 'Réseau',
    availableIndicators: ['sous-scores', 'score global', 'statut'],
    mappedFields: ['domainScore', 'status', 'reasons'],
    harmonizationStatus: 'partiel',
    comment: 'Le baromètre réseau agrège déjà plusieurs scores métier.',
  },
  {
    module: 'Transport',
    availableIndicators: ['source', 'statut', 'cache', 'date'],
    mappedFields: ['sourceName', 'status', 'collectedAt'],
    harmonizationStatus: 'partiel',
    comment: 'Les statuts sont surtout portés par le panneau sources et Watchdog.',
  },
  {
    module: 'Cyber',
    availableIndicators: ['source', 'catégorie', 'criticité', 'score global'],
    mappedFields: ['sourceName', 'severity', 'domainScore'],
    harmonizationStatus: 'partiel',
    comment: 'Le score cyber existe mais les événements restent hétérogènes.',
  },
  {
    module: 'Actualités',
    availableIndicators: ['source', 'date', 'classification'],
    mappedFields: ['sourceName', 'publishedAt', 'confidenceScore'],
    harmonizationStatus: 'partiel',
    comment: 'La classification existe, la fiabilité source reste à harmoniser.',
  },
  {
    module: 'Énergie',
    availableIndicators: ['source', 'fraîcheur', 'statut'],
    mappedFields: ['sourceName', 'freshnessLabel', 'status'],
    harmonizationStatus: 'partiel',
    comment: 'Plusieurs sous-domaines énergie exposent déjà des statuts.',
  },
];

const METHOD_SCALE: MethodScaleRow[] = [
  {
    range: '70-100',
    label: 'Exploitable',
    description: 'Signal suffisamment récent, sourcé ou fiable pour orienter la lecture.',
  },
  {
    range: '40-69',
    label: 'À vérifier',
    description: 'Signal utile mais incomplet, vieillissant ou partiellement qualifié.',
  },
  {
    range: '0-39',
    label: 'Faible confiance',
    description: 'Signal trop ancien, non recoupé ou porté par une source instable.',
  },
  {
    range: 'N/D',
    label: 'Non disponible',
    description: 'La donnée n’existe pas encore dans le module source.',
  },
];

const SYSTEM_LIMITS = [
  'France Monitor ne remplace pas les sources officielles.',
  'France Monitor ne remplace pas les services d’urgence.',
  'France Monitor ne remplace pas les journalistes.',
  'France Monitor ne remplace pas les analystes humains.',
  'Les scores servent à orienter la lecture, pas à produire une vérité automatique.',
];

export function getSourceQualityRegistry(): SourceQualityRegistryEntry[] {
  return SOURCE_REGISTRY.map((entry) => ({
    ...entry,
    mappedIndicators: [...entry.mappedIndicators],
    limits: [...entry.limits],
    watchdogNames: [...entry.watchdogNames],
  }));
}

export function getSourcesQualityDashboardData(options: SourcesQualityDashboardOptions = {}): SourcesQualityDashboardData {
  const now = options.now ?? new Date();
  const statuses = options.statuses ?? Watchdog.getSnapshot().map((snapshot) => snapshot.status);
  const resolveObserved = options.getObserved ?? getObservedMetrics;
  const statusByName = new Map<string, DataSourceStatus>();
  for (const status of statuses) statusByName.set(status.name, status);

  const visibleRegistry = SOURCE_REGISTRY.filter((entry) =>
    (entry.id !== 'fire-mtg-frp' && entry.id !== 'fire-radar-2d') || findStatus(entry, statusByName) !== undefined,
  );
  const sources = visibleRegistry.map((entry) => {
    const status = findStatus(entry, statusByName);
    return buildSourceQualityRow(entry, status, findObserved(entry, resolveObserved));
  });

  const signalsToReview = visibleRegistry
    .map((entry) => buildReviewSignalFromSource(entry, findStatus(entry, statusByName)))
    .filter((item): item is SignalToReview => item !== null);

  return {
    generatedAt: now,
    summary: buildSummary(now, sources, signalsToReview),
    sources,
    moduleMatrix: MODULE_MATRIX.map((row) => ({
      ...row,
      availableIndicators: [...row.availableIndicators],
      mappedFields: [...row.mappedFields],
    })),
    signalsToReview,
    methodScale: METHOD_SCALE.map((row) => ({ ...row })),
    limits: [...SYSTEM_LIMITS],
  };
}

function findStatus(
  entry: SourceQualityRegistryEntry,
  statusByName: Map<string, DataSourceStatus>,
): DataSourceStatus | undefined {
  return entry.watchdogNames.map((name) => statusByName.get(name)).find((status): status is DataSourceStatus => status !== undefined);
}

function findObserved(
  entry: SourceQualityRegistryEntry,
  resolve: (sourceName: string) => ObservedMetrics | null,
): ObservedMetrics | null {
  for (const name of entry.watchdogNames) {
    const metrics = resolve(name);
    if (metrics) return metrics;
  }
  return null;
}

function buildSummary(
  now: Date,
  sources: QualitySourceRow[],
  signalsToReview: SignalToReview[],
): SourcesQualityDashboardData['summary'] {
  const active = sources.filter((source) => source.quality.status === 'active').length;
  const degraded = sources.filter((source) =>
    source.quality.status === 'cached' ||
    source.quality.status === 'degraded' ||
    source.quality.status === 'error',
  ).length;
  const freshnessScores = sources
    .map((source) => source.quality.freshnessScore)
    .filter((value): value is number => typeof value === 'number');
  const avgFreshness = freshnessScores.length > 0
    ? `${Math.round(freshnessScores.reduce((sum, score) => sum + score, 0) / freshnessScores.length)}/100`
    : 'N/D';

  return {
    sourcesTracked: metric('sourcesTracked', 'Sources documentées', String(sources.length), 'Origine, méthode et fiabilité décrites sur cette page.', 'neutral'),
    sourcesActive: metric('sourcesActive', 'Sources actives', String(active), 'Sources à jour au dernier relevé de la carte.', active > 0 ? 'good' : 'neutral'),
    sourcesDegraded: metric(
      'sourcesDegraded',
      'Sources en erreur ou dégradées',
      String(degraded),
      'Sources en cache, dégradées ou en erreur.',
      degraded > 0 ? 'warning' : 'good',
    ),
    averageFreshness: metric(
      'averageFreshness',
      'Fraîcheur moyenne',
      avgFreshness,
      'Calculée uniquement sur les sources avec âge connu.',
      avgFreshness === 'N/D' ? 'neutral' : 'good',
    ),
    qualifiedSignals: metric(
      'qualifiedSignals',
      'Signaux qualifiés',
      String(sources.filter((source) => source.quality.reliabilityScore != null || source.quality.freshnessScore != null).length),
      'Sources avec au moins un indicateur mappé.',
      'neutral',
    ),
    signalsToReview: metric(
      'signalsToReview',
      'Signaux à vérifier',
      String(signalsToReview.length),
      'Sources ou signaux nécessitant une lecture humaine.',
      signalsToReview.length > 0 ? 'warning' : 'good',
    ),
    lastUpdated: metric('lastUpdated', 'Dernière mise à jour', formatQualityDate(now), 'Date de génération de cette vue.', 'neutral'),
  };
}

function metric(
  id: QualitySummaryMetric['id'],
  label: string,
  value: string,
  detail: string,
  tone: QualitySummaryMetric['tone'],
): QualitySummaryMetric {
  return { id, label, value, detail, tone };
}
