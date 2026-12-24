// src/services/themes.ts — thèmes de la barre de thèmes (refonte UI, spec §5.3 et §7.3). Les six
// thèmes reprennent les six vues de src/config/layer-presets.ts (mêmes identifiants) ; ce module
// dit à quel thème appartient chaque élément de la liste « À traiter ». Pur, sans DOM.

import type { SituationType } from '../types/index.ts';
import type { LayerPresetId } from '../config/layer-presets.ts';

export type ThemeId = LayerPresetId;
/** Thèmes à éléments « À traiter » et à voyant ; l'Anticipation (04/11/2026) et la Finance (24/12/2026) n'en ont pas : elles ont leur propre page. */
export type SpecificThemeId = Exclude<ThemeId, 'general' | 'finance' | 'anticipation'>;
type Lang = 'fr' | 'en';

interface ThemeDef {
  id: ThemeId;
  fr: string;
  en: string;
}

export const THEMES: ReadonlyArray<ThemeDef> = [
  { id: 'general', fr: 'Vue générale', en: 'Overview' },
  { id: 'energy', fr: 'Énergie', en: 'Energy' },
  { id: 'security', fr: 'Sécurité et défense', en: 'Security and defence' },
  { id: 'outages', fr: 'Pannes', en: 'Outages' },
  { id: 'health', fr: 'Santé', en: 'Health' },
  { id: 'environment', fr: 'Environnement', en: 'Environment' },
  { id: 'transport', fr: 'Transports', en: 'Transport' },
  { id: 'finance', fr: 'Finance', en: 'Finance' },
  { id: 'anticipation', fr: 'Anticipation', en: 'Anticipation' },
];

/** Thèmes proprement dits : « Vue générale » les montre tous. */
export const SPECIFIC_THEMES: ReadonlyArray<SpecificThemeId> = ['energy', 'security', 'outages', 'health', 'environment', 'transport'];

function def(id: ThemeId): ThemeDef {
  return THEMES.find((th) => th.id === id) ?? THEMES[0];
}

export function themeLabel(id: ThemeId, lang: Lang = 'fr'): string {
  const d = def(id);
  return lang === 'fr' ? d.fr : d.en;
}

/** Catégorie d’article ou d’événement → thème (tableau §7.3) ; finance, general et l’inconnu → Vue générale. */
export function categoryTheme(category: string): ThemeId {
  switch (category) {
    case 'energy':
      return 'energy';
    case 'security':
    case 'cyber':
    case 'social':
      return 'security';
    case 'health':
      return 'health';
    case 'weather':
    case 'floods':
    case 'fires':
    case 'infrastructure':
      return 'environment';
    case 'transport':
      return 'transport';
    default:
      return 'general';
  }
}

const SITUATION_THEME: Record<SituationType, ThemeId> = {
  ENERGY_STRESS: 'energy',
  ASNR_CRISIS: 'energy',
  NUCLEAR_INCIDENT: 'energy',
  IMPORT_DEPENDENCY_RISK: 'energy',
  FUEL_SUPPLY_RISK: 'energy',
  CYBER_PRESSURE: 'security',
  SOCIAL_ESCALATION: 'security',
  SOCIAL_MOBILISATION: 'security',
  SECURITY_UNREST: 'security',
  MARITIME_ANOMALY: 'security',
  DEFENSE_SIGNAL_ELEVATED: 'security',
  MILITARY_SURGE_ALERT: 'security',
  AIS_ANOMALY_ALERT: 'security',
  DEFENSE_ALERT: 'security',
  GPS_JAMMING_ALERT: 'security',
  FLOOD_CRISIS: 'environment',
  WILDFIRE_ESCALATION: 'environment',
  WEATHER_ALERT: 'environment',
  SEISMIC_EVENT: 'environment',
  NATURAL_HAZARD_ALERT: 'environment',
  EMS_ACTIVATION: 'environment',
  AIR_POLLUTION_EPISODE: 'environment',
  // Pannes télécoms : même thème que leurs couches dans les vues (décision du 12/10/2026, revient sur l'arbitrage A9).
  TELECOM_DISRUPTION: 'security',
  NEWS_ALERT: 'general',
};

/** Thème d’une situation du moteur ou d’une alerte ; une alerte presse suit la catégorie de son article. */
export function situationTheme(type: SituationType, category?: string): ThemeId {
  if (type === 'NEWS_ALERT' && category !== undefined) return categoryTheme(category);
  return SITUATION_THEME[type];
}

/** « Vue générale » montre tout ; un thème ne montre que ses éléments. */
export function inTheme(itemTheme: ThemeId, selected: ThemeId): boolean {
  return selected === 'general' || itemTheme === selected;
}
