// Mouvement de l'interface : point d'entrée unique vers Motion (motion.dev, licence MIT).
//
// Règles (lisibilité opérationnelle d'abord) :
//  - Motion est chargé à la demande, jamais dans le lot critique ;
//  - rien n'est animé si l'utilisateur demande moins de mouvement ;
//  - une entrée dure au plus 280 ms et ne touche qu'à l'opacité et à la position ;
//  - un élément déjà animé par le CSS, ou positionné par un style en ligne, garde son comportement ;
//  - si Motion ne se charge pas, tout reste visible (aucun contenu ne dépend de l'animation).

export type MotionLib = typeof import('./motion-lib.ts');

/** Courbe de sortie commune (décélération franche), la même que celle des transitions CSS de l'accueil. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
/** Sortie avec léger dépassement, pour les petits encarts. */
export const EASE_BACK: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

let motionPromise: Promise<MotionLib | null> | null = null;
/** Motion une fois chargé : permet de jouer une entrée dans la même image, sans clignotement. */
let motionReady: MotionLib | null = null;

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Charge Motion une seule fois. Renvoie null si le chargement échoue ou si le mouvement est réduit. */
export function loadMotion(): Promise<MotionLib | null> {
  if (prefersReducedMotion()) return Promise.resolve(null);
  if (!motionPromise) {
    motionPromise = import('./motion-lib.ts')
      .then((m) => {
        motionReady = m;
        return m;
      })
      .catch(() => null);
  }
  return motionPromise;
}

/**
 * Retire les styles en ligne laissés par une animation terminée : le CSS reprend la main.
 * Fait à l'image suivante, car Motion écrit encore l'état final juste après la fin.
 */
export function clearInline(els: Iterable<HTMLElement>, props: Array<'opacity' | 'transform'>): Promise<void> {
  const list = [...els];
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      for (const el of list) for (const prop of props) el.style.removeProperty(prop);
      resolve();
    });
  });
}

export type EnterKind = 'panel' | 'sheet' | 'modal' | 'toast';

const ENTER_FROM: Record<EnterKind, { x?: number; y?: number; scale?: number; duration: number }> = {
  panel: { y: 10, duration: 0.26 },
  sheet: { x: 18, duration: 0.28 },
  modal: { y: 8, scale: 0.97, duration: 0.24 },
  toast: { y: 12, duration: 0.22 },
};

/** Vrai si le CSS anime déjà l'opacité ou la position de l'élément : Motion n'y touche pas. */
function cssAlreadyAnimates(el: HTMLElement): boolean {
  const cs = getComputedStyle(el);
  if (cs.animationName && cs.animationName !== 'none') return true;
  const props = cs.transitionProperty.split(',').map((p) => p.trim());
  const durations = cs.transitionDuration.split(',').map((d) => parseFloat(d) || 0);
  return props.some((p, i) => {
    const d = durations[i % durations.length] ?? 0;
    return d > 0 && (p === 'all' || p === 'opacity' || p === 'transform');
  });
}

/** Joue l'entrée d'un élément qui vient d'apparaître. Ne laisse aucun style en ligne derrière elle. */
export function playEnter(motion: MotionLib, el: HTMLElement, kind: EnterKind): void {
  if (cssAlreadyAnimates(el)) return;
  const from = ENTER_FROM[kind];
  const moves = el.style.transform === '' && getComputedStyle(el).transform === 'none';
  const fades = el.style.opacity === '';
  if (!moves && !fades) return;
  const keyframes: Record<string, number[]> = {};
  const clear: Array<'opacity' | 'transform'> = [];
  if (fades) {
    keyframes.opacity = [0, 1];
    clear.push('opacity');
  }
  if (moves) {
    if (from.x) keyframes.x = [from.x, 0];
    if (from.y) keyframes.y = [from.y, 0];
    if (from.scale) keyframes.scale = [from.scale, 1];
    clear.push('transform');
  }
  void motion.animate(el, keyframes, { duration: from.duration, ease: EASE_OUT }).then(() => clearInline([el], clear));
}

export interface EntranceRule {
  selector: string;
  kind: EnterKind;
}

function isShown(el: HTMLElement): boolean {
  return el.isConnected && el.getClientRects().length > 0;
}

/**
 * Surveille l'apparition des éléments décrits par `rules` et joue leur entrée.
 * Un élément est suivi dès qu'il existe ; son entrée est jouée à chaque passage de caché à visible.
 * `rootAttributes` : attributs de `root` dont le changement peut révéler un élément suivi (mise en page pilotée par data-*).
 * Renvoie une fonction d'arrêt.
 */
export function watchEntrances(root: HTMLElement, rules: EntranceRule[], rootAttributes: string[] = []): () => void {
  if (prefersReducedMotion() || typeof MutationObserver === 'undefined') return () => undefined;

  const tracked = new Map<HTMLElement, { kind: EnterKind; shown: boolean }>();
  const allSelector = rules.map((r) => r.selector).join(', ');
  // Pas d'entrée pendant la mise en place : seuls les changements faits ensuite par l'utilisateur sont animés.
  let armed = false;
  let scheduled = false;
  let stopped = false;

  const kindOf = (el: HTMLElement): EnterKind | null => rules.find((r) => el.matches(r.selector))?.kind ?? null;

  const track = (el: HTMLElement): void => {
    if (tracked.has(el)) return;
    const kind = kindOf(el);
    if (!kind) return;
    // Élément nouveau : compté comme caché, pour que sa première apparition soit jouée.
    tracked.set(el, { kind, shown: false });
    attrObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  };

  const evaluate = (): void => {
    scheduled = false;
    if (stopped) return;
    const entering: Array<{ el: HTMLElement; kind: EnterKind }> = [];
    for (const [el, state] of tracked) {
      if (!el.isConnected) {
        tracked.delete(el);
        continue;
      }
      const shown = isShown(el);
      if (shown && !state.shown) entering.push({ el, kind: state.kind });
      state.shown = shown;
    }
    // Trop d'apparitions d'un coup (changement de vue, premier affichage) : on n'anime pas, l'écran doit être lisible tout de suite.
    if (!armed || entering.length === 0 || entering.length > 4) return;
    // Motion pas encore là : on le charge pour la prochaine fois et on n'anime pas celle-ci.
    // Animer après coup ferait disparaître puis réapparaître un panneau déjà affiché.
    if (!motionReady) {
      void loadMotion();
      return;
    }
    for (const { el, kind } of entering) playEnter(motionReady, el, kind);
  };

  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(evaluate);
  };

  const attrObserver = new MutationObserver(schedule);
  const treeObserver = new MutationObserver((mutations) => {
    let found = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(allSelector)) {
          track(node);
          found = true;
        }
        if (node.firstElementChild) {
          for (const inner of node.querySelectorAll<HTMLElement>(allSelector)) {
            track(inner);
            found = true;
          }
        }
      }
    }
    if (found) schedule();
  });

  for (const el of document.querySelectorAll<HTMLElement>(allSelector)) track(el);
  treeObserver.observe(document.body, { childList: true, subtree: true });
  if (rootAttributes.length) attrObserver.observe(root, { attributes: true, attributeFilter: rootAttributes });
  schedule();
  // L'interface se construit par vagues pendant les premières secondes ; on arme ensuite.
  const armTimer = window.setTimeout(() => {
    armed = true;
    void loadMotion(); // préchargement au calme, pour que la première ouverture soit déjà fluide
  }, 2500);

  return () => {
    stopped = true;
    window.clearTimeout(armTimer);
    treeObserver.disconnect();
    attrObserver.disconnect();
    tracked.clear();
  };
}

/** Éléments de l'outil dont l'apparition est animée : panneaux flottants, fiche, fenêtres. */
export const APP_ENTRANCE_RULES: EntranceRule[] = [
  { selector: '[class*="-panel-modal"], .fm-floating-panel', kind: 'panel' },
  { selector: '.fm-v2-fiche, .frintel-drawer', kind: 'sheet' },
  { selector: '.sentinel-modal, .search-modal-content, .minister-modal', kind: 'modal' },
  { selector: '.status-menu-dropdown, .export-menu', kind: 'toast' },
];

/** Attributs de #app qui pilotent la mise en page (ouverture de la fiche, onglet mobile). */
export const APP_ROOT_ATTRIBUTES = ['data-v2-fiche', 'data-v2-tab'];
