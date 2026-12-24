// src/components/site-chrome.ts : en-tête et pied communs des pages publiques servies par l'application (Sources et qualité, note de 7 h,
// bilan, rejeu), 23/12/2026. Mêmes liens et même aspect que les pages fixes (public/pages.css) ; styles dans src/styles/site-chrome.css.
import '../styles/site-chrome.css';

const NAV: ReadonlyArray<readonly [string, string]> = [
  ['/anticipation/chaine', 'Effets en chaîne'], ['/about', 'À propos'], ['/methodology', 'Méthode'], ['/sources-quality', 'Sources et qualité'], ['/docs', 'Documentation'],
];
const FOOT: ReadonlyArray<readonly [string, string]> = [
  ['/', 'Accueil'], ...NAV, ['/anticipation/note', 'Note du jour'], ['/anticipation/bilan', 'Bilan public'], ['/legal', 'Mentions légales'], ['/contact', 'Contact'],
];

const links = (list: ReadonlyArray<readonly [string, string]>, current: string): string =>
  list.map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('');

/** En-tête : marque, pages du site, bouton vers la carte. `current` = chemin de la page affichée. */
export function siteHead(current: string): string {
  return `<header class="site-head"><a class="site-brand" href="/" aria-label="Accueil France Monitor"><img src="/icon.svg" alt="" width="26" height="26" /><span>France<b>Monitor</b></span></a>`
    + `<nav class="site-nav" aria-label="Pages du site">${links(NAV, current)}</nav><a class="site-open" href="/?view=app#live">Ouvrir la carte</a></header>`;
}

export function siteFoot(current: string): string {
  return `<footer class="site-foot"><nav aria-label="Pied de page">${links(FOOT, current)}</nav></footer>`;
}
