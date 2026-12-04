// Mouvement de la page d'accueil (Motion) : entrée du haut de page, puis révélation des blocs au défilement.
// L'image principale n'est jamais masquée (elle porte le temps d'affichage de la page).
// Si Motion n'arrive pas à temps, tout est affiché tel quel.
import { EASE_BACK, EASE_OUT, clearInline, loadMotion, prefersReducedMotion } from './utils/motion.ts';

const MOTION_CLASS = 'landing-motion';
const SAFETY_MS = 1500;

let played = false;

function mark(els: Iterable<Element>): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of els) {
    if (!(el instanceof HTMLElement)) continue;
    el.setAttribute('data-reveal', '');
    out.push(el);
  }
  return out;
}

/** À appeler juste après le rendu de la page d'accueil, avant le premier affichage. */
export function animateLanding(container: HTMLElement): void {
  // Une seule fois par visite : un changement de langue redessine la page sans rejouer l'entrée.
  if (played || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
  played = true;

  const shell = container.querySelector<HTMLElement>('.landing-shell');
  if (!shell) return;

  const q = (selector: string): HTMLElement[] => mark(shell.querySelectorAll(selector));

  const header = q('.landing-header');
  const heroCopy = q('.landing-hero__copy > .landing-chip-row, .landing-hero__copy > h1, .landing-hero__copy > .landing-lead, .landing-hero__copy > .landing-actions');
  const metrics = q('.landing-metrics > li');
  const notes = q('.landing-floating-note');

  // Blocs sous le haut de page : chaque groupe est révélé quand il entre dans l'écran.
  const groups: HTMLElement[][] = [];
  for (const section of shell.querySelectorAll('.landing-section, .landing-cta')) {
    groups.push(mark(section.querySelectorAll('.landing-section__heading, .landing-cta > *')));
    for (const grid of section.querySelectorAll('.landing-value-grid, .landing-feature-grid, .landing-gallery')) {
      groups.push(mark(grid.children));
    }
  }

  shell.classList.add(MOTION_CLASS);
  let done = false;
  const showAll = (): void => {
    done = true;
    shell.classList.remove(MOTION_CLASS);
  };
  const safety = window.setTimeout(() => {
    if (!done) showAll();
  }, SAFETY_MS);

  void loadMotion().then((motion) => {
    if (done) return; // trop tard : la page est déjà affichée sans animation
    window.clearTimeout(safety);
    if (!motion) {
      showAll();
      return;
    }
    done = true;
    const { animate, stagger } = motion;
    // Motion prend la main : l'état de départ est posé en ligne, la classe de masquage n'est plus nécessaire.
    const below = groups.flat();
    for (const el of [...header, ...heroCopy, ...metrics, ...notes, ...below]) el.style.opacity = '0';
    shell.classList.remove(MOTION_CLASS);

    const enter = (els: HTMLElement[], from: { y: number; scale?: number }, duration: number, delay: number, each: number, ease = EASE_OUT): Promise<void> => {
      if (els.length === 0) return Promise.resolve();
      const keyframes: Record<string, number[]> = { opacity: [0, 1], y: [from.y, 0] };
      if (from.scale) keyframes.scale = [from.scale, 1];
      return animate(els, keyframes, { duration, delay: stagger(each, { startDelay: delay }), ease }).then(() =>
        clearInline(els, ['opacity', 'transform']),
      );
    };

    void enter(header, { y: -10 }, 0.5, 0, 0);
    void enter(heroCopy, { y: 22 }, 0.7, 0.05, 0.09);
    void enter(metrics, { y: 14 }, 0.5, 0.45, 0.07);

    // Les deux encarts posés sur la capture entrent, puis respirent légèrement (arrêt hors écran).
    const hero = shell.querySelector('.landing-hero');
    void enter(notes, { y: 10, scale: 0.92 }, 0.6, 0.55, 0.14, EASE_BACK).then(() => {
      const floats = notes.map((note, i) =>
        animate(note, { y: [0, i === 0 ? -6 : 6] }, { duration: 3.6 + i * 0.8, ease: 'easeInOut', repeat: Infinity, repeatType: 'mirror' }),
      );
      if (hero) {
        new IntersectionObserver(([entry]) => {
          for (const f of floats) {
            if (entry?.isIntersecting) f.play();
            else f.pause();
          }
        }).observe(hero);
      }
    });

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal.unobserve(entry.target);
          const group = groups.find((g) => g[0] === entry.target);
          if (group) void enter(group, { y: 26 }, 0.65, 0, 0.08);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    for (const group of groups) {
      const first = group[0];
      if (first) reveal.observe(first);
    }
  });
}
