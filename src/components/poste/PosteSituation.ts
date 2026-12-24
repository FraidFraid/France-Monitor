// src/components/poste/PosteSituation.ts — contrôleur de la disposition A1 (refonte UI, étape 2) :
// assemble bandeau d'état, barre de thèmes, liste « À traiter », fiche et onglets mobiles à partir
// des données en cache que lui passe App.ts. Tout l'état d'interface (thème, sélection, volets
// ouverts, onglet, liste dépliée) vit ici, jamais dans le DOM : les composants sont reconstruits à
// chaque arrivée de données (une vingtaine de fois au démarrage).

import type {
  CommodityData,
  DataSourceStatus,
  DetectedSituation,
  EcowattResponse,
  FloodSectionRef,
  IntelEventsState,
  MarketData,
  MeteoAlert,
  ScoreCoverage,
  StructuredBrief,
} from '../../types/index.ts';
import type { StabilityPillarValues } from '../../utils/stability-history.ts';
import type { BriefSourceSituation } from '../../services/situation-brief.ts';
import type { DepartementIndex } from '../../services/departement-lookup.ts';
import type { VisitBaseline } from '../../services/intel-last-visit.ts';
import type { ScoreHabit } from '../../services/score-context.ts';
import { levelAssessable } from '../../services/situation-history.ts';
import { scoreLevel, type VigilanceLevel } from '../../services/vigilance.ts';
import { SPECIFIC_THEMES, type SpecificThemeId, type ThemeId } from '../../services/themes.ts';
import {
  buildWorkQueue,
  levelsForBaseline,
  marketLines,
  viewWorkQueue,
  visitCounts,
  type WorkQueue,
} from '../../services/work-queue.ts';
import { fetchEventDetail } from '../../services/news-events.ts';
import { escapeHtml, unavailableEventsState, type EventDetailState } from '../france-intel-events.ts';
import { scoreDriverPlain, trendText } from '../france-intel-score.ts';
import type { InfraInput } from '../../services/infra-continuity.ts';
import type { NationalHealthSummary } from '../layer-panel/veille.ts';
import { loadSectionState, saveSectionState, sectionsOf, sectionMemoryKey, type SectionStorage } from '../../services/fiche-sections-store.ts';
import { buildFranceFiche, type FranceFicheSnapshot, type LayerLevelChange } from '../fiche/france.ts';
import { buildDeptFiche } from '../fiche/dept.ts';
import type { ArchivedNoteSummary } from '../../services/situation-notes.ts';
import type { UpcomingItem } from '../../services/upcoming.ts';
import { buildEventFiche, buildMarketFiche, buildOfficialFiche, buildSituationFiche, buildThemeFiche } from '../fiche/items.ts';
import type { FicheModel, Lang } from '../fiche/parts.ts';
import { StatusBar, freshnessCounts, freshnessText } from './StatusBar.ts';
import { NewsWire, wireItems } from './NewsWire.ts';
import { departmentPressure, type DepartmentPressure } from '../../services/department-pressure.ts';
import { ThemeBar } from './ThemeBar.ts';
import { WorkList } from './WorkList.ts';
import { FichePanel } from './FichePanel.ts';

import { innerLayerOpen } from '../../services/escape-layers.ts';
import { layoutFor, type PosteLayout } from '../../services/ui-mode.ts';
export { layoutFor };
export type { PosteLayout };
export type PosteTab = 'list' | 'map' | 'fiche';

/** Chauffe du démarrage : ce qui apparaît pendant ces 2 min vient des données qui arrivent, pas d'un changement. */
const WARMUP_MS = 2 * 60 * 1000;
const MAX_EVENT_DETAILS = 50;

export interface PosteData {
  snapshot: FranceFicheSnapshot;
  alerts: readonly DetectedSituation[];
  ecowatt: EcowattResponse | null;
  meteo: readonly MeteoAlert[];
  floods: readonly FloodSectionRef[];
  markets: readonly MarketData[];
  /** Baromètre des infrastructures (section Infrastructures de l'État). */
  infra?: InfraInput | null;
  /** Niveau national de santé (fiche thème Santé, spec 2026-10-03 § 3.5) ; absent ou null tant que la veille n'est pas chargée. */
  health?: NationalHealthSummary | null;
  commodities: readonly CommodityData[];
  /** Panne en cours la plus grave (/api/outages/now) : niveau de l'onglet Pannes ; absent ou null sans réponse. */
  outagesLevel?: VigilanceLevel | null;
  /** Stabilité financière : voyant de l'onglet Finance ; null tant que rien n'est lu. */
  financeLevel?: VigilanceLevel | null;
  sources: readonly DataSourceStatus[];
  /** Sources lues par l'indice (App.scoreCoverage) : ligne d'état de la fiche France. */
  coverage?: ScoreCoverage | null;
  /** Échéances annoncées par les sources : section de la fiche France. */
  upcoming?: readonly UpcomingItem[] | null;
  /** Notes de situation archivées par la VM : section « Notes archivées » de la fiche France ; absente : pas encore lues. */
  archivedNotes?: readonly ArchivedNoteSummary[] | null;
  score: { delta24h: number | null; pillarDeltas: StabilityPillarValues | null; series: number[]; habit?: ScoreHabit | null };
  /**
   * Couches critiques chargées. Avant, l'indice national est calculé sur des données absentes :
   * aucun niveau national ni de thème n'est affiché (jamais un « vert » qui rassurerait à tort).
   */
  ready: boolean;
  lang: Lang;
  now: number;
}

export interface PosteCallbacks {
  /** Thème choisi (barre de thèmes, garde, action de la fiche) : App applique la vue de couches (A5). */
  onThemeChange: (theme: ThemeId) => void;
  onFlyTo: (lon: number, lat: number, zoom: number) => void;
  onActivateLayers: (keys: readonly string[]) => void;
  /** Dossier dédié d'une alerte ou d'une situation (grand feu, vol militaire) ; false s'il n'existe pas. */
  onOpenDossier: (situation: DetectedSituation) => boolean;
  onOpenReport: () => void;
  onShowFrance: () => void;
  /** Onglet « Carte » affiché (mobile) : la carte, créée masquée, s'ajuste à son conteneur (m7). */
  onMapShown: () => void;
  /** Toute sélection (ligne, carte, lien) : App ferme d'abord le panneau de module ouvert dans la colonne (v2). */
  onSelect: (key: string) => void;
  /** Lien d'une fiche vers le panneau d'une couche (fiche thème Santé) : App active la couche et ouvre son panneau. */
  onOpenLayerPanel?: (key: string) => void;
  /** Pression par département recalculée avec le fil (panneau et couche « Pression par département », 12/10/2026). */
  onPressure?: (depts: DepartmentPressure[]) => void;
  /** « Voir sur la carte » d'une fiche département : App allume la pression par département et met le département en évidence. */
  onShowDepartment?: (code: string) => void;
  /** Note archivée choisie dans la fiche France : App la relit et l'ouvre au format A4. */
  onOpenArchivedNote?: (id: string) => void;
  /** Liste « À traiter » recalculée (tous thèmes) : pastille « En bref » de chaque onglet (20/10/2026). */
  onQueue?: (queue: WorkQueue) => void;
  /** Fiche refermée (retour à la liste) : App rouvre l'En bref de l'onglet dans la colonne (20/10/2026). */
  onFicheClosed?: () => void;
}

export interface PosteRoots {
  /** Racine #app : porte data-v2-tab et data-v2-fiche pour la mise en page CSS. */
  app: HTMLElement;
  status: HTMLElement;
  themes: HTMLElement;
  list: HTMLElement;
  fiche: HTMLElement;
  tabs: HTMLElement;
}

export interface PosteOptions {
  /** Largeur de la fenêtre, injectable pour les tests. */
  viewportWidth?: () => number;
  /** Stockage de la mémoire des sections ; défaut : localStorage s'il est accessible. */
  storage?: SectionStorage | null;
  /** Presse-papiers (copie de la référence) ; défaut : navigator.clipboard s'il existe. */
  clipboard?: { writeText(text: string): Promise<void> } | null;
}

function defaultClipboard(): { writeText(text: string): Promise<void> } | null {
  try {
    return typeof navigator !== 'undefined' && navigator.clipboard ? navigator.clipboard : null;
  } catch {
    return null;
  }
}

/** localStorage s'il est accessible (navigation privée, iframe sans stockage : null). */
function defaultStorage(): SectionStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function durationLabel(ms: number, lang: Lang): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} ${lang === 'fr' ? 'j' : 'd'}`;
}

/** Champ de saisie : Échap y garde son sens (effacer, fermer une liste déroulante). */
function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
}

export class PosteSituation {
  private readonly roots: PosteRoots;
  private readonly callbacks: PosteCallbacks;
  private readonly viewportWidth: () => number;
  private readonly storage: SectionStorage | null;
  private readonly clipboard: { writeText(text: string): Promise<void> } | null;
  private readonly sectionOpen: Map<string, boolean>;
  private readonly statusBar: StatusBar;
  private readonly newsWire: NewsWire;
  private readonly themeBar: ThemeBar;
  private readonly workList: WorkList;
  private readonly fichePanel: FichePanel;

  // ── État d'interface (jamais lu dans le DOM) ──
  private theme: ThemeId = 'general';
  /** Clé sélectionnée (« event:42 », « situation:… », « france »…) ; null = fiche par défaut. */
  private selection: string | null = null;
  private showAll = false;
  private tab: PosteTab = 'list';
  private lastModel: FicheModel | null = null;
  /** Groupe « Hors de France » déplié (état conservé d'un rafraîchissement à l'autre). */
  private foreignOpen = false;
  private lastTabsHtml = '';

  // ── Données ──
  private data: PosteData | null = null;
  private queue: WorkQueue | null = null;
  private events: IntelEventsState | null = null;
  private brief: { brief: StructuredBrief; freshness: 'fresh' | 'cached' } | null = null;
  private briefMeta: { at: number; level: VigilanceLevel } | null = null;
  private briefSituationIds: string[] = [];
  private resolved: BriefSourceSituation[] = [];
  private baseline: VisitBaseline | null = null;
  private departements: DepartementIndex | null = null;
  /** Dernière pression par département calculée (fiche département). */
  private pressure: DepartmentPressure[] = [];
  private layerChanges: readonly LayerLevelChange[] = [];
  private warmupUntil: number | null = null;
  private readonly knownKeys = new Set<string>();
  private readonly firstSeen = new Map<string, number>();
  private readonly eventDetails = new Map<number, EventDetailState>();

  constructor(roots: PosteRoots, callbacks: PosteCallbacks, options: PosteOptions = {}) {
    this.roots = roots;
    this.callbacks = callbacks;
    this.viewportWidth = options.viewportWidth ?? ((): number => window.innerWidth);
    this.storage = options.storage !== undefined ? options.storage : defaultStorage();
    this.clipboard = options.clipboard !== undefined ? options.clipboard : defaultClipboard();
    this.sectionOpen = loadSectionState(this.storage);
    // Première ligne : l'état national, puis le fil des alertes dans l'espace libre (12/10/2026).
    const statusMain = document.createElement('div');
    statusMain.className = 'sb-main';
    const wireHost = document.createElement('div');
    wireHost.className = 'nw-host';
    roots.status.replaceChildren(statusMain, wireHost);
    this.statusBar = new StatusBar(statusMain);
    this.newsWire = new NewsWire(wireHost);
    this.newsWire.setOnSelect((key) => this.select(key));
    this.themeBar = new ThemeBar(roots.themes);
    this.workList = new WorkList(roots.list);
    this.fichePanel = new FichePanel(roots.fiche);

    this.statusBar.setOnSelectFrance(() => this.select('france'));
    this.themeBar.setOnSelect((theme) => this.chooseTheme(theme));
    this.themeBar.setOnSelectFrance(() => this.select('france'));
    this.workList.setOnSelect((key) => this.select(key));
    this.workList.setOnShowAll((showAll) => {
      this.showAll = showAll;
      this.render();
    });
    this.workList.setOnGuard((theme) => this.setTheme(theme));
    this.workList.setOnForeignToggle((open) => {
      this.foreignOpen = open;
    });
    this.fichePanel.setOnSelect((key) => this.select(key));
    this.fichePanel.setOnAction((action, ficheKey) => this.runAction(action, ficheKey));
    this.fichePanel.setOnSectionToggle((rawKey, open) => {
      const sectionKey = sectionMemoryKey(rawKey);
      if (this.sectionOpen.get(sectionKey) === open) return;
      this.sectionOpen.set(sectionKey, open);
      saveSectionState(this.storage, this.sectionOpen);
    });
    this.fichePanel.setOnClose(() => this.close());

    // À l'ouverture, Intelligence France (fiche État de la France) est affichée à toutes les largeurs (décision du
    // 12/10/2026) : ordinateur, colonne de droite par défaut ; tablette, volet ouvert ; mobile, onglet État.
    const startLayout = this.layout();
    if (startLayout === 'tablet') this.selection = 'france';
    if (startLayout === 'mobile') this.tab = 'fiche';

    // Échap ramène à l'État où que soit le focus — liste, fiche ou carte (spec 2026-09-29 § 4) —,
    // sauf dans un champ de saisie. Écouté sur `window` (après tous les écouteurs de `document`) :
    // Échap ne ferme que l'élément le plus intérieur — un gestionnaire qui l'a traité (defaultPrevented),
    // une fenêtre, un menu ou une bulle de carte ouverts passent avant la fiche.
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.selection === null || e.defaultPrevented || !roots.app.isConnected || isTypingTarget(e.target)) return;
      if (innerLayerOpen()) return;
      e.preventDefault();
      this.close();
    });
    roots.tabs.addEventListener('click', (e) => {
      const tab = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tab]')?.dataset.tab : undefined;
      if (tab === 'list' || tab === 'map' || tab === 'fiche') this.setTab(tab);
    });
  }

  update(data: PosteData): void {
    this.data = data;
    this.rebuild();
  }

  /** null : modules d'événements non chargés → « indisponible », jamais un chargement sans fin. */
  setEvents(state: IntelEventsState | null): void {
    this.events = state ?? unavailableEventsState(Date.now());
    this.rebuild();
  }

  /** Journal des passages de niveau des couches suivies par la Vue générale (App, 12/10/2026) ; affiché dans « Depuis votre visite ». */
  setLayerChanges(changes: readonly LayerLevelChange[]): void {
    this.layerChanges = changes;
    this.render();
  }

  setDepartements(index: DepartementIndex): void {
    this.departements = index;
    this.rebuild();
  }

  setBrief(brief: StructuredBrief, freshness: 'fresh' | 'cached', situationIds: readonly string[], meta: { at: number; level: VigilanceLevel }): void {
    this.brief = { brief, freshness };
    this.briefMeta = meta;
    this.briefSituationIds = [...situationIds];
    this.render();
  }

  setBriefPending(): void {
    this.brief = null;
    this.briefMeta = null;
    this.render();
  }

  setResolved(items: readonly BriefSourceSituation[]): void {
    this.resolved = [...items];
    this.render();
  }

  setBaseline(baseline: VisitBaseline | null): void {
    this.baseline = baseline;
    this.rebuild();
  }

  /** Niveaux affichés, enregistrés comme ligne de base de la prochaine visite. */
  currentLevels(): VisitBaseline {
    return this.queue ? levelsForBaseline(this.queue) : {};
  }

  setTheme(theme: ThemeId, opts: { silent?: boolean } = {}): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.showAll = false;
    this.selection = null; // l'État reste affiché (spec 2026-09-29 § 7)
    if (!opts.silent) this.callbacks.onThemeChange(theme);
    this.render();
  }

  private chooseTheme(theme: ThemeId): void {
    // Second clic sur le thème actif : sa fiche (spec 2026-09-29 § 7). Hors ordinateur, choisir un
    // thème ouvre aussi sa fiche (la fiche n'y est visible qu'en volet).
    // Anticipation (04/11/2026) : pas de fiche thème, sa salle tient la colonne de droite (l'onglet État sur mobile).
    const hasFiche = theme !== 'general' && theme !== 'finance' && theme !== 'anticipation';
    if (theme === this.theme && hasFiche) {
      this.select(`theme:${theme}`);
      return;
    }
    this.setTheme(theme);
    // Téléphone, onglet Carte : la carte filtrée reste visible ; un second appui sur le thème ouvre sa fiche.
    const onPhoneMap = this.layout() === 'mobile' && this.tab === 'map';
    if (hasFiche && this.layout() !== 'desktop' && !onPhoneMap) this.select(`theme:${theme}`);
  }

  /** Clé de la fiche ouverte (« theme:health », « event:42 »…) ; null : fiche par défaut. */
  selectedKey(): string | null {
    return this.selection;
  }

  select(key: string | null): void {
    if (key !== null) this.leaveFinance();
    if (key !== null) this.callbacks.onSelect(key);
    this.selection = key;
    this.render();
    // Tablette et mobile : la fiche s'ouvre en volet, le focus la suit.
    if (key !== null && this.layout() !== 'desktop') this.fichePanel.focusClose();
  }

  close(): void {
    const key = this.selection;
    if (key === null) return;
    this.selection = null;
    this.render();
    this.restoreFocus(key);
    this.callbacks.onFicheClosed?.();
  }

  /**
   * Focus après la fermeture du volet (relecture finale I2) : la ligne de la clé si elle est
   * affichée, sinon le titre de la fiche visible, sinon l'onglet actif (mobile) ou le titre de la
   * liste — jamais <body> (une ligne d'une liste masquée ne peut pas recevoir le focus).
   */
  private restoreFocus(key: string | null): void {
    if (key !== null && this.workList.focusRow(key)) return;
    if (this.fichePanel.focusHeading()) return;
    if (this.layout() === 'mobile' && this.focusActiveTab()) return;
    this.workList.focusTitle();
  }

  private focusActiveTab(): boolean {
    const tab = this.roots.tabs.querySelector<HTMLElement>(`[data-tab="${this.tab}"]`);
    tab?.focus({ preventScroll: true });
    return tab !== null;
  }

  /**
   * Actions qui montrent la carte, hors ordinateur (relecture finale I2) : le volet se ferme
   * d'abord (sélection effacée), puis l'onglet Carte s'affiche (mobile) ; l'appelant active
   * ensuite les couches et fait le flyTo, sur une carte visible que le volet ne recouvre plus.
   */
  private revealMap(): void {
    const layout = this.layout();
    if (layout === 'desktop') return;
    const key = this.selection;
    const mapShown = layout === 'mobile' && this.tab !== 'map';
    this.selection = null;
    if (layout === 'mobile') this.tab = 'map';
    this.render();
    if (mapShown) this.callbacks.onMapShown(); // avant le flyTo de l'appelant (m7)
    this.restoreFocus(key);
  }

  /** La page Finance remplace la liste, la carte et la fiche : ouvrir l'une d'elles ramène à la Vue générale. */
  private leaveFinance(): void {
    if (this.theme === 'finance') this.setTheme('general');
  }

  setTab(tab: PosteTab): void {
    this.leaveFinance();
    const mapShown = tab === 'map' && this.tab !== 'map';
    this.tab = tab;
    if (tab === 'fiche') this.selection = null; // l'onglet « France » montre la fiche du pays ou du thème
    this.render();
    // Relecture finale m7 : la carte, créée dans l'onglet masqué, s'ajuste maintenant qu'elle s'affiche.
    if (mapShown) this.callbacks.onMapShown();
  }

  private layout(): PosteLayout {
    return layoutFor(this.viewportWidth());
  }

  private rebuild(): void {
    const data = this.data;
    if (!data) return;
    const queue = buildWorkQueue({
      situations: data.snapshot.situations,
      alerts: data.alerts,
      events: this.events,
      ecowatt: data.ecowatt,
      meteo: data.meteo,
      floods: data.floods,
      markets: marketLines(data.markets, data.commodities),
      baseline: this.baseline,
      firstSeen: this.firstSeen,
      departements: this.departements,
      lang: data.lang,
      outagesLevel: data.outagesLevel ?? null,
    });
    this.trackAppearances(queue, data.now);
    this.queue = queue;
    try {
      this.callbacks.onQueue?.(queue);
    } catch (err) {
      console.error('[Poste] En bref', err);
    }
    // Après le rendu du fil : un calcul en échec ne doit jamais bloquer la liste.
    this.render();
    try {
      this.pressure = departmentPressure({
        items: queue.items, meteo: data.meteo, floods: data.floods, departements: this.departements, now: data.now,
      });
      this.callbacks.onPressure?.(this.pressure);
    } catch (err) {
      console.error('[Poste] pression par département', err);
    }
  }

  /** Heure d'apparition des éléments nouveaux pendant la session, après la chauffe du démarrage. */
  private trackAppearances(queue: WorkQueue, now: number): void {
    this.warmupUntil ??= now + WARMUP_MS;
    const warming = now < this.warmupUntil;
    for (const item of queue.items) {
      if (this.knownKeys.has(item.key)) continue;
      this.knownKeys.add(item.key);
      if (!warming) this.firstSeen.set(item.key, now);
    }
  }

  private render(): void {
    const data = this.data;
    const queue = this.queue;
    if (!data || !queue) return;
    const { lang, now } = data;
    const assessable = levelAssessable(data.coverage, data.snapshot.score);
    const national = data.ready && assessable ? scoreLevel(data.snapshot.score) : null;

    // La fiche d'abord : un élément sélectionné qui a disparu ramène à la fiche par défaut, et
    // la liste doit alors être rendue sans sélection.
    const active = document.activeElement;
    const ficheHadFocus = active instanceof HTMLElement && this.roots.fiche.contains(active);
    let model = this.selection === null ? null : this.ficheFor(this.selection, data, queue);
    const vanished = this.selection !== null && model === null;
    if (vanished) this.selection = null;
    model ??= this.defaultFiche(data, queue);
    // La fiche France affiche son propre en-tête d'attente ; seules les fiches de thème gardent ce pilote,
    // placé devant le contexte (l'en-tête kit n'affiche plus `driver`).
    if (!data.ready && model.key.startsWith('theme:')) {
      const notReadyText = lang === 'fr' ? 'niveau en cours de calcul' : 'level being computed';
      model = { ...model, level: null, context: [notReadyText, ...(model.context ?? [])] };
    }
    this.lastModel = model;
    // Ordinateur : la fiche État de la France est la fiche par défaut, sans croix (sinon le contenu se décale de la hauteur de la
    // croix en passant d'Intelligence France à un thème, 12/10/2026) ; tablette et mobile : volet à fermer.
    const franceOnDesktop = this.selection === 'france' && this.layout() === 'desktop';
    this.fichePanel.render(model, lang, this.selection !== null && !franceOnDesktop);
    if (vanished && ficheHadFocus) this.restoreFocus(null);

    const history = this.events && !(this.events.unavailable && this.events.events.length === 0) ? this.events : null;
    this.statusBar.update({
      level: national,
      partial: data.ready && !assessable,
      drivenBy: national ? scoreDriverPlain(data.snapshot.scoreBreakdown, lang) : '',
      trend: national ? trendText(data.score.delta24h, lang) : '',
      visit: history
        ? { firstVisit: history.anchor.kind === 'default', since: durationLabel(now - history.anchor.since, lang), ...visitCounts(queue) }
        : null,
      freshness: freshnessCounts(data.sources),
      lang,
    });
    this.newsWire.update(wireItems(queue.items, now), now, lang);
    const franceOn = this.theme !== 'finance' && (this.selection === 'france' || (this.selection === null && (this.layout() === 'desktop' || this.tab === 'fiche')));
    this.themeBar.update({ selected: this.theme, franceOn, levels: national ? { general: national, ...queue.themeLevels, ...(data.financeLevel ? { finance: data.financeLevel } : {}) } : null, lang });
    this.workList.update({ view: viewWorkQueue(queue, this.theme, this.showAll), selectedKey: this.selection, ready: data.ready, lang, now, foreignOpen: this.foreignOpen });
    this.renderTabs(lang);
    this.roots.app.dataset.v2Tab = this.tab;
    this.roots.app.dataset.v2Theme = this.theme;
    this.roots.app.dataset.v2Fiche = this.selection === null ? 'default' : 'open';
  }

  private freshness(data: PosteData): string {
    return freshnessText(freshnessCounts(data.sources), data.lang);
  }

  private franceFiche(data: PosteData, queue: WorkQueue): FicheModel {
    return buildFranceFiche({
      snapshot: data.snapshot,
      queue,
      brief: this.brief,
      briefSituationIds: this.briefSituationIds,
      briefMeta: this.briefMeta,
      events: this.events,
      resolved: this.resolved,
      changeTimes: this.firstSeen,
      layerChanges: this.layerChanges,
      score: data.score,
      freshness: this.freshness(data),
      coverage: data.coverage ?? null,
      archivedNotes: data.archivedNotes,
      upcoming: data.upcoming,
      infra: data.infra ?? null,
      sectionOpen: sectionsOf(this.sectionOpen, 'france'),
      ready: data.ready,
      lang: data.lang,
      now: data.now,
    });
  }

  /** Fiche par défaut : l'onglet État de la France, quel que soit le thème (spec 2026-09-29 § 7). */
  private defaultFiche(data: PosteData, queue: WorkQueue): FicheModel {
    return this.franceFiche(data, queue);
  }

  private themeFiche(theme: SpecificThemeId, data: PosteData, queue: WorkQueue): FicheModel {
    return buildThemeFiche({
      theme,
      queue,
      snapshot: data.snapshot,
      events: this.events,
      changeTimes: this.firstSeen,
      freshness: this.freshness(data),
      sectionOpen: sectionsOf(this.sectionOpen, 'theme'),
      now: data.now,
      ready: data.ready,
      lang: data.lang,
      health: data.health ?? null,
    });
  }

  private ficheFor(key: string, data: PosteData, queue: WorkQueue): FicheModel | null {
    const { lang, now } = data;
    if (key === 'france') return this.franceFiche(data, queue);
    if (key.startsWith('dept:')) {
      const code = key.slice('dept:'.length);
      const index = this.departements;
      const events = (this.events?.events ?? []).filter((e) => e.lat !== null && e.lon !== null && index?.at(e.lon, e.lat)?.code === code);
      return buildDeptFiche({
        code, name: index?.nameOf(code) ?? null, pressure: this.pressure.find((p) => p.code === code) ?? null, meteo: data.meteo, events,
        sectionOpen: sectionsOf(this.sectionOpen, 'dept'), lang, now,
      });
    }
    if (key.startsWith('theme:')) {
      // Fiche thème ouverte en volet (tablette, mobile : relecture finale I3).
      const theme = SPECIFIC_THEMES.find((th) => key === `theme:${th}`);
      return theme ? this.themeFiche(theme, data, queue) : null;
    }
    const item = queue.items.find((i) => i.key === key);
    if (key.startsWith('event:')) {
      const id = Number(key.slice('event:'.length));
      // Une preuve peut citer un événement hors de la liste (non corroboré) : il reste consultable.
      const event = item?.ref.kind === 'event' ? item.ref.event : this.events?.events.find((e) => e.id === id);
      if (!event) return null;
      this.ensureEventDetail(event.id);
      const place = event.lat !== null && event.lon !== null ? this.departements?.at(event.lon, event.lat) ?? null : null;
      return buildEventFiche({ event, detail: this.eventDetails.get(event.id), place, sectionOpen: sectionsOf(this.sectionOpen, 'event'), lang, now });
    }
    if (key.startsWith('situation:')) {
      const id = key.slice('situation:'.length);
      const situation = item?.ref.kind === 'situation' ? item.ref.situation : data.snapshot.situations.find((s) => s.id === id);
      if (!situation) return null;
      return buildSituationFiche({
        situation, kind: 'situation', badge: item?.badge ?? null, changeAt: this.firstSeen.get(key) ?? null,
        hasDossier: situation.type === 'WILDFIRE_ESCALATION', sectionOpen: sectionsOf(this.sectionOpen, 'situation'), lang, now,
      });
    }
    if (item?.ref.kind === 'alert') {
      const situation = item.ref.situation;
      return buildSituationFiche({
        situation, kind: 'alert', badge: item.badge, changeAt: this.firstSeen.get(key) ?? null,
        hasDossier: situation.type === 'MILITARY_SURGE_ALERT' || situation.type === 'WILDFIRE_ESCALATION', sectionOpen: sectionsOf(this.sectionOpen, 'alert'), lang, now,
      });
    }
    if (item?.ref.kind === 'official') return buildOfficialFiche(item.ref.group, { freshness: this.freshness(data), sectionOpen: sectionsOf(this.sectionOpen, 'official'), lang });
    if (item?.ref.kind === 'market') return buildMarketFiche(item.ref.line, { sectionOpen: sectionsOf(this.sectionOpen, 'market'), lang });
    return null;
  }

  private ensureEventDetail(id: number): void {
    if (this.eventDetails.has(id)) return;
    if (this.eventDetails.size >= MAX_EVENT_DETAILS) {
      const oldest = this.eventDetails.keys().next();
      if (!oldest.done) this.eventDetails.delete(oldest.value);
    }
    this.eventDetails.set(id, 'loading');
    void fetchEventDetail(id).then((detail) => {
      this.eventDetails.set(id, detail ?? 'error');
      this.render();
    });
  }

  private runAction(action: string, ficheKey: string): void {
    const data = this.data;
    if (!data) return;
    if (action === 'copy-ref') {
      const reference = this.lastModel?.reference;
      if (!reference) return;
      const lang = data.lang;
      const done = (ok: boolean): void => this.fichePanel.announce(
        ok ? (lang === 'fr' ? 'Référence copiée' : 'Reference copied') : (lang === 'fr' ? 'Copie impossible' : 'Copy failed'),
      );
      try {
        const clip = this.clipboard;
        if (!clip) { done(false); return; }
        void clip.writeText(reference).then(() => done(true), () => done(false));
      } catch {
        done(false);
      }
      return;
    }
    if (action === 'open-cyber') {
      document.dispatchEvent(new CustomEvent('open-cyber-panel'));
      return;
    }
    if (action.startsWith('open-layer:')) {
      this.revealMap();
      this.callbacks.onOpenLayerPanel?.(action.slice('open-layer:'.length));
      return;
    }
    if (action === 'report') {
      this.callbacks.onOpenReport();
      return;
    }
    if (action.startsWith('archived-note:')) {
      this.callbacks.onOpenArchivedNote?.(action.slice('archived-note:'.length));
      return;
    }
    if (action === 'show-dept' && ficheKey.startsWith('dept:')) {
      this.revealMap();
      this.callbacks.onShowDepartment?.(ficheKey.slice('dept:'.length));
      return;
    }
    // Toute action qui montre la carte ferme d'abord le volet (hors ordinateur), puis agit.
    if (action === 'show-france') {
      this.revealMap();
      this.callbacks.onShowFrance();
      return;
    }
    if (action === 'show-theme') {
      this.revealMap();
      this.callbacks.onThemeChange(this.theme);
      return;
    }
    const item = this.queue?.items.find((i) => i.key === ficheKey);
    if (action === 'show-layer' && item?.ref.kind === 'official') {
      // Vigicrues ouvre la couche Crues, séparée de la vigilance météo (spec 2026-10-04 environnement § 2.2).
      const source = item.ref.group.source;
      const layers = source === 'ecowatt' ? ['powerGrid'] : source === 'vigicrues' ? ['floods'] : ['environmental'];
      this.revealMap();
      // Couche déjà allumée : allumer ne montrait rien ; son panneau s'ouvre (tronçons, conséquences), la couche avec (20/10/2026).
      if (this.callbacks.onOpenLayerPanel && source !== 'ecowatt') this.callbacks.onOpenLayerPanel(layers[0] ?? 'environmental');
      else this.callbacks.onActivateLayers(layers);
      return;
    }
    const situation = item?.ref.kind === 'situation' || item?.ref.kind === 'alert'
      ? item.ref.situation
      : data.snapshot.situations.find((s) => `situation:${s.id}` === ficheKey);
    if (action === 'dossier' && situation) {
      // « Voir l'aéronef » vole vers l'appareil sur la carte ; le dossier d'incendie s'ouvre dans l'onglet « Dossier d'un feu » du
      // panneau Feux de forêt.
      if (situation.type === 'MILITARY_SURGE_ALERT') this.revealMap();
      this.callbacks.onOpenDossier(situation);
      return;
    }
    if (action !== 'map') return;
    const eventId = ficheKey.startsWith('event:') ? Number(ficheKey.slice('event:'.length)) : null;
    const event = situation || eventId === null ? undefined : this.events?.events.find((e) => e.id === eventId);
    this.revealMap();
    if (situation) {
      if (situation.activateLayers && situation.activateLayers.length > 0) this.callbacks.onActivateLayers(situation.activateLayers);
      if (situation.lon != null && situation.lat != null) this.callbacks.onFlyTo(situation.lon, situation.lat, 10);
    } else if (event && event.lon !== null && event.lat !== null) {
      this.callbacks.onFlyTo(event.lon, event.lat, 10);
    }
  }

  private renderTabs(lang: Lang): void {
    const ficheLabel = lang === 'fr' ? 'État' : 'State';
    const tabs: Array<[PosteTab, string]> = [
      ['list', lang === 'fr' ? 'À traiter' : 'To handle'],
      ['map', lang === 'fr' ? 'Carte' : 'Map'],
      ['fiche', ficheLabel],
    ];
    const html = `<div class="v2-tabs" role="tablist">${tabs.map(([id, label]) => {
      const on = this.tab === id && this.theme !== 'finance'; // Finance remplace les trois onglets
      return `<button type="button" role="tab" class="v2-tab${on ? ' is-on' : ''}" data-tab="${id}" aria-selected="${on ? 'true' : 'false'}">${escapeHtml(label)}</button>`;
    }).join('')}</div>`;
    if (html === this.lastTabsHtml) return;
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && this.roots.tabs.contains(active) ? active.dataset.tab : undefined;
    this.roots.tabs.innerHTML = html;
    this.lastTabsHtml = html;
    if (focused) this.roots.tabs.querySelector<HTMLElement>(`[data-tab="${focused}"]`)?.focus({ preventScroll: true });
  }
}
