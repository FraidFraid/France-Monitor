// src/ChainPage.ts : effets en chaîne (/anticipation/chaine, 24/12/2026). « Et si… ? » en français ou par listes ; l'arbre des suites, ce qui
// est exposé sur place, et les causes en cours en France. Tout se calcule dans le navigateur à partir du réseau servi par l'API ; aucune IA.
import './styles/anticipation-pages.css';
import './styles/chain-page.css';
import { siteFoot, siteHead } from './components/site-chrome.ts';
import { escapeHtml } from './components/france-intel-events.ts';
import { departementName } from './components/layer-panel/health-format.ts';
import { percent } from './components/anticipation/chances-view.ts';
import { fetchChainNetwork } from './services/anticipation.ts';
import { cascade, weight, type Step } from './services/cascade.js';
import type { ChainNetwork } from './types/index.ts';

const WEATHER_LABEL: Readonly<Record<string, string>> = { vent: 'Vent violent', pluie: 'Fortes pluies', orages: 'Orages', crues: 'Crues', neige_verglas: 'Neige et verglas' };
const LEVELS = ['orange', 'jaune'] as const;

/** Mots de la question vers une cause ; le premier qui correspond gagne. */
const CAUSE_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/tempete|vent|ouragan|rafale/, 'vent_orange'], [/orage|grele|foudre/, 'orages_orange'], [/crue|riviere/, 'crues_orange'], [/pluie|deluge|cevenol/, 'pluie_orange'], [/neige|verglas/, 'neige_verglas_orange'],
  [/inond/, 'inondation'], [/courant|electri|blackout|panne/, 'electricite'], [/cyber|pirat|hack/, 'cyber'], [/bombe|colis suspect/, 'alerte_bombe'], [/greve/, 'greve'], [/lycee|college|ecole/, 'lycee'],
  [/heurt|manif|cortege/, 'heurts'], [/emeute|violences? urbaine/, 'violences_urbaines'], [/blocage|barrage|rond-point/, 'blocage_route'], [/explosion|gaz/, 'explosion'], [/incendie|feu/, 'incendie'],
  [/pollution|usine|seveso|industriel|chimique/, 'pollution'], [/eboulement|glissement|seisme|effondrement/, 'terrain'], [/accident|carambolage/, 'route_grave'], [/route|autoroute|pont/, 'route_coupee'], [/train|sncf|metro|gare|transport/, 'transport'], [/fusillade|tirs?\b/, 'fusillade'], [/prison/, 'prison'],
];
/** Grandes villes dites à la place du département. */
const CITY: Readonly<Record<string, string>> = { marseille: '13', lyon: '69', toulouse: '31', nice: '06', nantes: '44', montpellier: '34', strasbourg: '67', bordeaux: '33', lille: '59', rennes: '35', reims: '51', toulon: '83', grenoble: '38', dijon: '21', angers: '49', nimes: '30', brest: '29', quimper: '29', 'le havre': '76', rouen: '76', tours: '37', amiens: '80', limoges: '87', metz: '57', perpignan: '66', orleans: '45', besancon: '25', caen: '14', nancy: '54', avignon: '84', poitiers: '86', pau: '64', auch: '32', 'la rochelle': '17', valence: '26', annecy: '74', chambery: '73', troyes: '10', ajaccio: '2A', bastia: '2B', 'le mans': '72', mulhouse: '68', 'clermont-ferrand': '63', 'saint-etienne': '42' };
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2019']/g, ' ').replace(/\s+/g, ' ').trim();
const hasWord = (text: string, word: string): boolean => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text);

/** Lit une question en français. Nom de département d'abord (le plus long gagne : « Loire-Atlantique » avant « Loire »), puis ville, puis numéro. */
export function readQuestion(text: string, depts: readonly string[]): { cause: string | null; dept: string | null } {
  const t = plain(text);
  const named = depts.map((d) => [d, plain(departementName(d))] as const).sort((a, b) => b[1].length - a[1].length).find(([, n]) => hasWord(t, n));
  const city = Object.keys(CITY).find((c) => hasWord(t, c));
  const code = depts.find((d) => hasWord(t, d.toLowerCase()));
  const rest = named ? t.replace(named[1], ' ') : t;
  return { cause: CAUSE_WORDS.find(([re]) => re.test(rest))?.[1] ?? null, dept: named?.[0] ?? (city ? CITY[city] : null) ?? code ?? null };
}

export function causeLabel(n: ChainNetwork, cause: string): string {
  const m = /^(.*)_(orange|jaune)$/.exec(cause);
  return m ? `${WEATHER_LABEL[m[1]] ?? m[1]} (vigilance ${m[2]})` : n.topics.find((t) => t.id === cause)?.label ?? cause;
}
const habitOf = (n: ChainNetwork, dept: string) => (topic: string): number | undefined => n.habits[topic]?.[n.depts.indexOf(dept)];

function node(n: ChainNetwork, s: Step, second: boolean): string {
  const usual = s.usual ?? 0;
  const value = s.p === null ? `<em>possible</em><small>pas encore prouvé ; ${percent(usual)} d’habitude</small>` : `<b>${percent(s.p)}</b><small>${second ? 'si le précédent arrive ; ' : ''}${percent(usual)} d’habitude</small>`;
  const proof = `${s.link.hits} fois sur ${s.link.cases} cas observés`;
  const then = s.then.filter((x) => x.p !== null).concat(s.then.filter((x) => x.p === null).slice(0, 2)).slice(0, 4);
  return `<li><div class="ch-node${s.p === null ? ' is-open' : ''}" title="${escapeHtml(proof)}"><strong>${escapeHtml(causeLabel(n, s.effect))}</strong><span>${escapeHtml(s.why)}</span><div class="ch-val">${value}</div></div>${then.length ? `<ul>${then.map((x) => node(n, x, true)).join('')}</ul>` : ''}</li>`;
}

const count = (v: number): string => v.toLocaleString('fr-FR');

function exposedHtml(n: ChainNetwork, dept: string): string {
  const p = n.places[dept];
  if (!p) return '';
  const cell = (value: number, label: string, detail: string): string => `<div class="anb-kpi"><div class="anb-v">${count(value)}</div><div class="anb-c">${label}</div>${detail ? `<div class="ch-detail">${escapeHtml(detail)}</div>` : ''}</div>`;
  const names = (l: Array<[string, number]>): string => l.map(([x]) => x).join(', ');
  return `<section class="ch-part"><h2>Ce qui est sur place</h2><div class="anb-kpis">${cell(p.pop, 'habitants', '')}${cell(p.urgencesTotal, 'services d’urgences', names(p.urgences))}${cell(p.ehpad, 'EHPAD', `${count(p.ehpadPlaces)} places`)}${cell(p.garesTotal, 'gares', names(p.gares))}</div>
    ${p.rail.length ? `<p class="anb-hint">Relié par le train à : ${p.rail.map((d) => escapeHtml(departementName(d))).join(', ')}. ${p.seveso ? `${p.seveso} site${p.seveso > 1 ? 's' : ''} Seveso seuil haut.` : ''}</p>` : ''}</section>`;
}

/** Voisins : seulement quand la propagation est prouvée. */
function spreadHtml(n: ChainNetwork, cause: string): string {
  return n.links.filter((l) => l.cause === cause && l.where !== 'ici' && l.proven).map((l) => `<p class="ch-spread"><b>Chez les voisins :</b> le même fait est signalé ${l.lift.toFixed(1).replace('.', ',')} fois plus que d’habitude dans les départements ${l.where === 'rail' ? 'reliés par le train' : 'de la région'} (${escapeHtml(l.why)}).</p>`).join('');
}

export function chainHtml(n: ChainNetwork, cause: string, dept: string): string {
  const steps = cascade(cause, n.links, habitOf(n, dept));
  const proven = steps.filter((s) => s.p !== null).length;
  const tree = steps.length === 0 ? '<p class="anb-hint">Aucune suite connue pour ce sujet.</p>'
    : `<div class="ch-tree"><div class="ch-node is-cause"><strong>${escapeHtml(causeLabel(n, cause))}</strong><span>${escapeHtml(departementName(dept))}</span></div><ul>${steps.map((s) => node(n, s, false)).join('')}</ul></div>`;
  return `<section class="ch-part"><h2>Ce qui peut suivre dans les 48 heures</h2>
    <p class="anb-hint">${proven === 0 ? 'Aucune suite n’est encore prouvée par l’historique : tout est donné sans chiffre.' : `${proven} suite${proven > 1 ? 's' : ''} confirmée${proven > 1 ? 's' : ''} par l’historique, sur ${steps.length} possibles.`}</p>
    ${tree}${spreadHtml(n, cause)}</section>${exposedHtml(n, dept)}`;
}

/** Causes en cours, celles qui entraînent le plus de suites prouvées d'abord. */
export function activeRows(n: ChainNetwork): Array<{ cause: string; dept: string; title: string; top: Step }> {
  return n.active.map((a) => { const steps = cascade(a.cause, n.links, habitOf(n, a.dept)); return { ...a, top: steps[0], w: weight(steps) }; })
    .filter((a) => a.top?.p !== null && a.top !== undefined && a.w > 0).sort((a, b) => b.w - a.w);
}

function activeHtml(n: ChainNetwork): string {
  const rows = activeRows(n), shown = rows.slice(0, 12);
  const warn = n.pressRead ? '' : '<p class="anb-hint"><b>Prudence</b> : la presse n’a presque pas été relevée ces deux derniers jours.</p>';
  if (shown.length === 0) return `<section class="ch-part"><h2>En cours en France</h2>${warn}<p class="anb-hint">Aucun fait récent n’a de suite prouvée.</p></section>`;
  return `<section class="ch-part"><h2>En cours en France</h2>${warn}<ul class="ch-active">${shown.map((a) => `<li><button type="button" data-cause="${escapeHtml(a.cause)}" data-dept="${escapeHtml(a.dept)}"><strong>${escapeHtml(departementName(a.dept))} · ${escapeHtml(causeLabel(n, a.cause))}</strong><span>${escapeHtml(a.title)}</span><span class="ch-next">Suite la plus probable : ${escapeHtml(causeLabel(n, a.top.effect).toLowerCase())}, ${percent(a.top.p ?? 0)}</span></button></li>`).join('')}</ul>
    ${rows.length > shown.length ? `<p class="anb-hint">${rows.length - shown.length} autres faits en cours, aux suites moins marquées.</p>` : ''}</section>`;
}

function formHtml(n: ChainNetwork): string {
  const causes = [...Object.keys(WEATHER_LABEL).flatMap((w) => LEVELS.map((l) => `${w}_${l}`)), ...n.topics.map((t) => t.id)].filter((c) => n.links.some((l) => l.cause === c && l.where === 'ici'));
  return `<form class="ch-ask"><label for="ch-q">Et si…</label><div class="ch-line"><input id="ch-q" type="text" autocomplete="off" placeholder="une tempête touchait le Finistère ?"><button type="submit">Voir la suite</button></div>
    <div class="ch-line"><select id="ch-cause" aria-label="Événement">${causes.map((c) => `<option value="${c}">${escapeHtml(causeLabel(n, c))}</option>`).join('')}</select>
    <select id="ch-dept" aria-label="Département">${n.depts.map((d) => `<option value="${d}">${d} · ${escapeHtml(departementName(d))}</option>`).join('')}</select></div><p class="anb-hint" role="status"></p></form>`;
}

/** Monte la page ; `?cause=` et `?dept=` sont lus et gardés dans l'adresse (la question tapée ne part nulle part). */
export function renderChainPage(container: HTMLElement): void {
  document.documentElement.classList.remove('fm-landing-mode');
  document.body.classList.remove('fm-landing-mode');
  document.title = 'Effets en chaîne · France Monitor';
  container.innerHTML = `<div class="anb-page">${siteHead('/anticipation/chaine')}<main class="anb-wrap"><div class="anb-main"><h1>Quand quelque chose arrive, qu’est-ce qui suit ?</h1>
    <p class="anb-lead">Choisissez un événement et un département. Les suites chiffrées ont été observées dans la presse et la vigilance météo des derniers mois ; les autres sont possibles, mais pas encore prouvées.</p>
    <div class="ch-body"><p class="anb-hint" role="status">Chargement…</p></div></div></main>${siteFoot('/anticipation/chaine')}</div>`;
  const body = container.querySelector('.ch-body') as HTMLElement;
  void fetchChainNetwork().then((n) => {
    if (!n) { body.innerHTML = '<p class="anb-hint" role="alert">Le réseau n’est pas encore calculé. Réessayez dans quelques minutes.</p>'; return; }
    body.innerHTML = `${formHtml(n)}<div class="ch-result"></div>${activeHtml(n)}<p class="anb-legend">Appris sur ${n.days} jours. « Suivi par » ne veut pas dire « causé par ». Un fait que la presse ne rapporte pas n’est pas compté. Gares et lignes : SNCF (ODbL). Urgences et EHPAD : FINESS. Seveso : Géorisques. Habitants : Insee. <a href="/methodology#les-effets-en-chaine">Méthode</a>.</p>`;
    const cause = body.querySelector<HTMLSelectElement>('#ch-cause')!, dept = body.querySelector<HTMLSelectElement>('#ch-dept')!;
    const input = body.querySelector<HTMLInputElement>('#ch-q')!, note = body.querySelector<HTMLElement>('.ch-ask [role="status"]')!, result = body.querySelector<HTMLElement>('.ch-result')!;
    const show = (): void => {
      result.innerHTML = chainHtml(n, cause.value, dept.value);
      const url = new URL(window.location.href);
      url.searchParams.set('cause', cause.value); url.searchParams.set('dept', dept.value);
      window.history.replaceState({}, '', url);
    };
    const pick = (c: string | null, d: string | null): void => { if (c && [...cause.options].some((o) => o.value === c)) cause.value = c; if (d && n.depts.includes(d)) dept.value = d; };
    const params = new URLSearchParams(window.location.search), first = activeRows(n)[0];
    cause.value = 'pluie_orange';
    if (params.has('cause') || params.has('dept')) pick(params.get('cause'), params.get('dept')); else if (first) pick(first.cause, first.dept);
    cause.addEventListener('change', show);
    dept.addEventListener('change', show);
    body.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = readQuestion(input.value, n.depts);
      pick(q.cause, q.dept);
      note.textContent = q.cause && q.dept ? '' : q.cause ? 'Département non reconnu : celui de la liste est gardé.' : q.dept ? 'Événement non reconnu : celui de la liste est gardé.' : 'Question non comprise. Dites un événement et un département, ou utilisez les listes.';
      show();
    });
    body.querySelector('.ch-active')?.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button[data-cause]');
      if (!b) return;
      pick(b.dataset.cause ?? null, b.dataset.dept ?? null);
      show();
      result.scrollIntoView({ block: 'start' });
    });
    show();
  }).catch(() => { body.innerHTML = '<p class="anb-hint" role="alert">Page indisponible. Réessayez dans quelques minutes.</p>'; });
}
