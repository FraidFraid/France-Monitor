/**
 * layer-presets.ts — Vues prédéfinies de couches (chantier simplification UI, audit 2026-09).
 *
 * Remplace le choix « 35 cases à cocher réparties en 7 groupes » par 6 vues
 * nommées, sélectionnables en un clic depuis `LayerPanel`. L'arbre complet
 * des couches reste accessible derrière « Personnaliser les couches ».
 *
 * `layers` ne liste que des clés ENFANTS (celles qui ont une checkbox propre
 * dans `LayerPanel`, cf. `LAYER_DEFS`) — jamais une clé de groupe
 * (`newsGroup`, `energySystems`, `health`, `traffic`, `sovereignty`,
 * `outages`, `environmentGroup`). L'état des groupes est dérivé par
 * l'orchestrateur (`App.ts`, `syncTrafficGroupState()` / `getEffectiveLayers()`)
 * à partir de l'état de leurs enfants — pas la responsabilité de ce module.
 */

import { OUTAGES_LAYER_KEYS } from './outages-sources.ts';
import type { MapLayers } from '../types/index.ts';
import type { IconName } from '../components/shared/icons.ts';

export type LayerPresetId = 'general' | 'energy' | 'security' | 'outages' | 'health' | 'environment' | 'transport' | 'finance' | 'anticipation';

export interface LayerPreset {
  id: LayerPresetId;
  label: string;
  icon: IconName;
  description: string;
  /** Couches enfants cochées par la vue. */
  layers: ReadonlyArray<keyof MapLayers>;
  /** v2 : la vue coche ou décoche aussi « Événements en cours » (couche absente de la v1). */
  events: boolean;
}

/**
 * Toutes les clés ENFANTS exposées par `LayerPanel` (hors clés de groupe et hors `events`, propre à la
 * v2). Sert de référentiel à `layersForPreset()` pour remettre à `false` tout ce qu'une vue n'active pas
 * explicitement. Tenue à jour avec `LAYER_DEFS` (`src/components/LayerPanel.ts`) — un enfant qui y est
 * ajouté doit aussi apparaître ici ET dans `THEME_LAYERS`.
 */
export const ALL_PRESETABLE_LAYER_KEYS: ReadonlyArray<keyof MapLayers> = [
  'news',
  'stability',
  'dromEnergy',
  'powerGrid',
  'nuclearFleet',
  'gasNetwork',
  'hydroBackbone',
  'oilNetwork',
  'windMonitor',
  'metroLoad',
  'health',
  'healthOscour',
  'healthApl',
  'hospitals',
  'trafficRoad',
  'trafficMaritime',
  'trafficAir',
  'trafficRail',
  'environmental',
  'floods',
  'weatherRadar',
  'fires',
  'drought',
  'airQuality',
  'earthquakes',
  'disasters',
  'military',
  'subseaCables',
  'cyber',
  'outagesElec',
  'outagesTelecom',
  'outagesInternet',
  'outagesCloud',
  'protests',
  'crime',
  'webcams',
  'envBrief',
  'seveso',
  'pollens',
  'pedestrianFlows',
];

/**
 * Appartenance de chaque couche à un thème : chaque couche de `ALL_PRESETABLE_LAYER_KEYS` est dans
 * exactement un thème (vérifié par test). La vue d'un thème les coche toutes, sauf `news`.
 */
/** Partition des couches par thème. « Pannes » n'y figure pas : c'est une vue transversale (ses couches restent à Sécurité et Énergie). */
export const THEME_LAYERS: Readonly<Record<Exclude<LayerPresetId, 'general' | 'outages' | 'finance' | 'anticipation'>, ReadonlyArray<keyof MapLayers>>> = {
  energy: ['powerGrid', 'nuclearFleet', 'gasNetwork', 'oilNetwork', 'outagesElec', 'hydroBackbone', 'windMonitor', 'dromEnergy', 'metroLoad'],
  security: ['military', 'cyber', 'outagesTelecom', 'outagesInternet', 'outagesCloud', 'subseaCables', 'protests', 'pedestrianFlows', 'crime', 'news', 'stability'],
  health: ['health', 'healthOscour', 'hospitals', 'healthApl'],
  environment: ['envBrief', 'environmental', 'floods', 'weatherRadar', 'fires', 'airQuality', 'pollens', 'drought', 'earthquakes', 'disasters', 'seveso', 'webcams'],
  transport: ['trafficRoad', 'trafficRail', 'trafficMaritime', 'trafficAir'],
};

/**
 * Vues (décisions du 12/10/2026) : chaque thème coche toutes ses couches qui ont un panneau (donc toutes ses puces), sans les
 * actualités brutes (`news`, sans panneau, doublon des événements) ; « Vue générale » coche son socle (vigilance météo, crues) et
 * « Événements en cours », les autres couches suivies s'y allumant d'elles-mêmes en jaune ou plus.
 */
export const LAYER_PRESETS: ReadonlyArray<LayerPreset> = [
  {
    id: 'general',
    label: 'Vue générale',
    icon: 'compass',
    // Socle seulement : les autres couches suivies s'allument d'elles-mêmes en jaune ou plus (Vue générale dynamique, 12/10/2026,
    // App.refreshGeneralWatch et layer-panel/watch.ts).
    description: 'Ce qui demande attention maintenant : actualités, vigilance météo et crues, plus toute couche suivie passée en jaune ou plus.',
    layers: ['environmental', 'floods'],
    events: true,
  },
  {
    id: 'energy',
    label: 'Énergie',
    icon: 'zap',
    description: 'Tout le thème énergie : réseau électrique, nucléaire, gaz, pétrole, pannes d’électricité, hydraulique, éolien, DROM et charge métropolitaine.',
    layers: THEME_LAYERS.energy,
    events: false,
  },
  {
    id: 'security',
    label: 'Sécurité & défense',
    icon: 'shield',
    description: 'Tout le thème sécurité & défense : défense, cyber, pannes télécoms, Internet et cloud, manifestations, flux piétons estimés, criminalité, connectivité et indice de stabilité.',
    layers: THEME_LAYERS.security.filter((key) => key !== 'news'),
    events: false,
  },
  {
    // Control room des pannes (21/10/2026) : vue transversale des quatre couches Pannes, aussi présentes dans Sécurité et Énergie.
    id: 'outages',
    label: 'Pannes',
    icon: 'plug-zap',
    description: 'Toutes les pannes en cours : téléphone mobile, internet, électricité, cloud ; presse, mesures et pages d’état, chacune avec l’heure de sa dernière lecture.',
    layers: OUTAGES_LAYER_KEYS,
    events: false,
  },
  {
    id: 'health',
    label: 'Santé',
    icon: 'stethoscope',
    description: 'Tout le thème santé : veille sanitaire, urgences et SOS Médecins, hôpitaux et accès aux soins.',
    layers: THEME_LAYERS.health,
    events: false,
  },
  {
    id: 'environment',
    label: 'Environnement',
    icon: 'leaf',
    description: 'Tout le thème environnement : synthèse En bref et enjeux exposés, sites Seveso, pollens, vigilance météo, crues, radar météo, feux de forêt, qualité de l’air, sécheresse, séismes, catastrophes (GDACS) et webcams publiques.',
    layers: THEME_LAYERS.environment,
    events: false,
  },
  {
    id: 'transport',
    label: 'Transports',
    icon: 'train-front',
    description: 'Tout le thème transports : trafics routier, ferroviaire, maritime et aérien.',
    layers: THEME_LAYERS.transport,
    events: false,
  },
  {
    // Finance (24/12/2026) : page à part (stabilité financière, matières premières), auparavant cachée sous la carte ; aucune couche.
    id: 'finance',
    label: 'Finance',
    icon: 'trending-up',
    description: 'Tensions sur les marchés, taux, euro et cours des matières premières.',
    layers: [],
    events: false,
  },
  {
    // Anticipation (04/11/2026) : salle montée sur la carte, sans couche propre ; elle colore les départements de ses scénarios.
    id: 'anticipation',
    label: 'Anticipation',
    icon: 'target',
    description: 'Ce qui pourrait arriver dans les 7 jours : hypothèses à vérifier, avec leurs preuves et ce qu\u2019on ignore.',
    layers: [],
    events: false,
  },
];

export const DEFAULT_PRESET_ID: LayerPresetId = 'general';

/**
 * Calcule l'état de couches enfants correspondant à une vue : tout à `false`
 * sauf les couches de la vue, à `true`. Pure (aucun accès DOM/réseau) —
 * testable indépendamment de `LayerPanel`/`App`.
 */
export function layersForPreset(id: LayerPresetId): Partial<MapLayers> {
  const preset = LAYER_PRESETS.find((p) => p.id === id);
  const active = new Set<keyof MapLayers>(preset?.layers ?? []);
  const result: Partial<MapLayers> = {};
  for (const key of ALL_PRESETABLE_LAYER_KEYS) {
    result[key] = active.has(key);
  }
  return result;
}

/** La vue affiche-t-elle les actualités (« Événements en cours ») ? Seule « Vue générale ». */
export function presetShowsEvents(id: LayerPresetId): boolean {
  return LAYER_PRESETS.find((p) => p.id === id)?.events ?? false;
}

/** v2 (spec 2026-09-29 § 5) : couches d'une nouvelle visite, celles de « Vue générale » (thème de départ). */
export function v2StartupLayers(): Partial<MapLayers> {
  return Object.fromEntries(Object.entries(themeLayers(true, 'general')).filter(([, on]) => on)) as Partial<MapLayers>;
}

/**
 * Couches d'un thème : la vue, plus « Événements en cours » en v2 (la v1 n'a pas cette couche) et la pastille « En bref » de l'onglet
 * (20/10/2026 ; l'Environnement a la sienne, envBrief, dans ses couches).
 */
export function themeLayers(uiV2: boolean, id: LayerPresetId): Partial<MapLayers> {
  const layers = layersForPreset(id);
  if (!uiV2) return layers;
  // Anticipation (04/11/2026) : sa salle tient la colonne de droite (fiche du scénario), pas d'En bref.
  return { ...layers, events: LAYER_PRESETS.find((p) => p.id === id)?.events ?? false, brief: id !== 'environment' && id !== 'finance' && id !== 'anticipation' };
}

/**
 * Migration de l'état de couches mémorisé (spec 2026-10-04 environnement § 2.2 et § 2.5 ; amendement 9) : la couche
 * `environmental` (« Météo / crues ») a été scindée ; un état ancien sans clé `floods` reçoit `floods = environmental`, pour que
 * les tronçons Vigicrues restent visibles. La couche Jour / Nuit est retirée : sa clé `dayNight` est supprimée. Pure.
 */
export function migrateStoredLayers(parsed: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...parsed };
  if (!('floods' in out) && typeof out.environmental === 'boolean') out.floods = out.environmental;
  delete out.dayNight;
  // Pastille « En bref » des onglets (20/10/2026) : présente pour un état mémorisé avant son arrivée.
  if (!('brief' in out)) out.brief = true;
  return out;
}

/**
 * Vrai si l'état de couches persisté (URL ou stockage) contient au moins une couche enfant active.
 * Un état « tout éteint » est traité comme un premier chargement. La couche Événements, hors des
 * vues, compte aussi : une carte réduite à elle seule se conserve au rechargement (spec 2026-09-29 § 5).
 */
export function hasPersistedLayers(persisted: Partial<MapLayers> | null): boolean {
  if (!persisted) return false;
  return Boolean(persisted.events) || ALL_PRESETABLE_LAYER_KEYS.some((key) => persisted[key]);
}
