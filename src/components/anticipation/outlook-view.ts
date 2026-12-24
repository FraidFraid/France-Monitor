// src/components/anticipation/outlook-view.ts : perspectives à 7 jours d'un département (23/12/2026). Calendrier domaine × jour d'après les
// annonces des émetteurs, puis le détail du jour choisi. Cinq états jamais confondus : niveau publié, annonce sans niveau, chances comptées, rien
// d'annoncé (la source voit ce jour), et hors de portée (la source ne va pas si loin, ou n'est pas lue).
import type { OutlookDomain, OutlookFactor, OutlookLevel, OutlookResponse, OutlookSite } from '../../types/index.ts';
import { DEPARTEMENT_CODES, departementName } from '../layer-panel/health-format.ts';
import { escapeHtml } from '../france-intel-events.ts';
import { weekdayOf } from '../layer-panel/format.ts';

const DEPT_KEY = 'fm.anticipation.dept.v1';
const DOMAIN_LABEL: Readonly<Record<OutlookDomain, string>> = {
  meteo: 'Météo', crues: 'Crues', forets: 'Feux de forêt', air: 'Pollution', pollens: 'Pollens', routes: 'Routes', trains: 'Trains',
  electricite: 'Électricité', rassemblements: 'Rassemblements', evenements: 'Matchs',
};
const RANK: Readonly<Record<OutlookLevel, number>> = { jaune: 1, orange: 2, rouge: 3 };
const LETTER: Readonly<Record<OutlookLevel, string>> = { jaune: 'J', orange: 'O', rouge: 'R' };

/** « Météo : niveau jaune, 12 départements » : niveaux publiés pour le premier jour, le plus grave de chaque domaine, au plus quatre lignes. */
export function announcedToday(o: OutlookResponse | null): string[] {
  const day = o?.days[0];
  if (!o || day === undefined) return [];
  const rows: Array<{ level: OutlookLevel; text: string }> = [];
  for (const { domain } of o.coverage) {
    const mine = o.factors.filter((f) => f.domain === domain && f.days.includes(day) && f.level !== null);
    const level = mine.map((f) => f.level).filter((l): l is OutlookLevel => l !== null).sort((x, y) => RANK[y] - RANK[x])[0];
    if (level === undefined) continue;
    const top = mine.filter((f) => f.level === level);
    const depts = new Set(top.flatMap((f) => f.dept)).size;
    const where = depts === 0 || top.some((f) => f.dept.length === 0) ? 'France entière' : `${depts}\u00a0département${depts > 1 ? 's' : ''}`;
    rows.push({ level, text: `${DOMAIN_LABEL[domain]}\u00a0: niveau ${level}, ${where}` });
  }
  return rows.sort((x, y) => RANK[y.level] - RANK[x.level]).slice(0, 4).map((r) => r.text);
}

/** Département gardé par ce navigateur ; chaîne vide : France entière. */
/** `fallback` : département du premier lieu suivi, tant que le lecteur n'a rien choisi (« Toute la France » est un choix). */
export function readOutlookDept(fallback = ''): string {
  try {
    const v = localStorage.getItem(DEPT_KEY) ?? fallback;
    return DEPARTEMENT_CODES.includes(v) ? v : '';
  } catch {
    return '';
  }
}

export function rememberOutlookDept(code: string): void {
  try { localStorage.setItem(DEPT_KEY, code); } catch { /* stockage indisponible : le choix vaut pour cette visite */ }
}

/** Annonces qui concernent le département, et les nationales qui portent un niveau (Écowatt) : un chiffre national courant n'y apprend rien. */
export function factorsFor(o: OutlookResponse, dept: string): OutlookFactor[] {
  return o.factors.filter((f) => dept === '' || (f.dept.length === 0 ? f.level !== null : f.dept.includes(dept)));
}

export type CellState = { kind: 'niveau'; level: OutlookLevel } | { kind: 'annonce'; count: number } | { kind: 'chance'; pct: number } | { kind: 'rien' } | { kind: 'aveugle' };

/** État d'une case : une annonce l'emporte toujours ; sans annonce, on ne dit « rien » que si la source voit ce jour. */
export function cellState(o: OutlookResponse, factors: readonly OutlookFactor[], domain: OutlookDomain, day: string): CellState {
  const here = factors.filter((f) => f.domain === domain && f.days.includes(day));
  const level = here.reduce<OutlookLevel | null>((top, f) => (f.level && (top === null || RANK[f.level] > RANK[top]) ? f.level : top), null);
  if (level) return { kind: 'niveau', level };
  const said = here.filter((f) => !f.chance);
  if (said.length > 0) return { kind: 'annonce', count: said.length };
  if (here.length > 0) return { kind: 'chance', pct: Math.round(Math.max(...here.map((f) => f.chance?.yellow ?? 0))) };
  const c = o.coverage.find((x) => x.domain === domain);
  return c?.read && c.until !== null && day <= c.until ? { kind: 'rien' } : { kind: 'aveugle' };
}

const shortDay = (day: string): string => `${escapeHtml(weekdayOf(day, 'short').replace('.', ''))}<br>${Number(day.slice(8))}`;
const longDay = (day: string): string => `${weekdayOf(day, 'long')} ${Number(day.slice(8))}/${day.slice(5, 7)}`;

function cellHtml(s: CellState): string {
  if (s.kind === 'niveau') return `<td class="anr-c is-${s.level}" title="Niveau ${s.level} publié"><span aria-hidden="true">${LETTER[s.level]}</span><span class="anr-sr">niveau ${s.level}</span></td>`;
  if (s.kind === 'annonce') return `<td class="anr-c is-annonce" title="${s.count} annonce${s.count > 1 ? 's' : ''}">${s.count}</td>`;
  if (s.kind === 'chance') return `<td class="anr-c is-chance" title="Rien de publié ; vigilance jaune ou plus ${s.pct} fois sur 100 par une prévision semblable">${s.pct}\u00a0%</td>`;
  return s.kind === 'rien' ? '<td class="anr-c is-rien" title="Rien d\u2019annoncé"><span class="anr-sr">rien d\u2019annoncé</span></td>'
    : '<td class="anr-c is-aveugle" title="Hors de portée de la source"><span class="anr-sr">hors de portée de la source</span></td>';
}

const KEY = '<p class="anr-key"><span><i class="anr-c is-orange"></i>niveau publié (J, O, R)</span><span><i class="anr-c is-annonce"></i>annoncé</span><span><i class="anr-c is-chance"></i>chances d\u2019une vigilance</span>'
  + '<span><i class="anr-c is-rien"></i>rien d\u2019annoncé</span><span><i class="anr-c is-aveugle"></i>source sans visibilité</span></p>';

/** France entière : une même annonce dans plusieurs départements tient en une ligne. */
export function mergeSame(factors: readonly OutlookFactor[]): OutlookFactor[] {
  const by = new Map<string, OutlookFactor>();
  for (const f of factors) {
    const key = [f.domain, f.level, f.title, f.detail, f.source].join('|');
    const seen = by.get(key);
    by.set(key, seen ? { ...seen, dept: [...new Set([...seen.dept, ...f.dept])] } : f);
  }
  return [...by.values()];
}

/** « Ain, Isère, Savoie et 4 autres ». */
function deptNames(codes: readonly string[]): string {
  const names = codes.slice(0, 4).map(departementName);
  const rest = codes.length - names.length;
  return `${names.join(', ')}${rest > 0 ? ` et ${rest} autre${rest > 1 ? 's' : ''}` : ''}`;
}

/** Jamais « 0 » ni « 100 » quand l'archive a compté une exception. */
const times = (pct: number): string => (pct > 0 && pct < 1 ? 'moins d\u20191\u00a0fois' : pct > 99 && pct < 100 ? 'plus de 99\u00a0fois' : `${Math.round(pct)}\u00a0fois`);
/** « Se confirme 86 fois sur 100, monte d'un niveau 2 fois sur 100 (50 jours comparables depuis 2022) ». */
export function oddsText(f: OutlookFactor): string {
  if (!f.odds) return '';
  const { same, above, days, since } = f.odds;
  return `Se confirme ${times(same)} sur 100${above === null ? '' : `, monte d\u2019un niveau ${times(above)} sur 100`} (${days}\u00a0jours comparables depuis ${since})`;
}

/** Au-delà de ce que voit Météo-France : l'habitude de la saison, en jours comptés. */
export function usualText(o: OutlookResponse, dept: string, day: string): string {
  const meteo = o.coverage.find((c) => c.domain === 'meteo');
  const u = o.usual[day.slice(5, 7)];
  const row = u?.depts[dept];
  if (!meteo?.read || meteo.until === null || day <= meteo.until || !u || !row) return '';
  const month = new Date(`${day}T11:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'Europe/Paris' });
  return `Météo-France n\u2019annonce encore rien pour ce jour. Au-delà de demain, seuls le vent, la pluie et la canicule sont estimés, à partir de 30\u00a0chances sur 100. Repère, ${departementName(dept)} en ${month} depuis ${u.since} : ${row[0]}\u00a0jours sur ${u.days} en vigilance jaune ou plus, dont ${row[1]} en orange ou rouge.`;
}

function factorHtml(f: OutlookFactor, dept: string): string {
  const where = dept !== '' ? '' : f.dept.length === 0 ? 'France' : f.wide ? '' : deptNames(f.dept);
  const note = [where, f.detail, f.wide ? 'lieu exact non précisé' : '', f.standing ? 'en place depuis plus d\u2019un mois' : '', f.source].filter(Boolean).join(' · ');
  return `<li>${escapeHtml(f.title)} <small>${escapeHtml(note)}</small>${f.odds ? `<br><small class="anr-odds">${escapeHtml(oddsText(f))}</small>` : ''}</li>`;
}

const SITE_KIND: Readonly<Record<string, string>> = { urgences: 'Urgences', seveso_haut: 'Seveso seuil haut', ehpad: 'EHPAD', seveso_bas: 'Seveso seuil bas' };
const MAX_SITES = 8;

/** Établissements à côté d'une annonce placée, le jour choisi. */
function sitesHtml(o: OutlookResponse, dept: string, day: string): string {
  const near = o.sites.items.map((s) => ({ s, hits: s.hits.filter((h) => h.days.includes(day)) })).filter((x) => x.hits.length > 0 && (dept === '' || x.s.dept === dept));
  if (near.length === 0) return '';
  const byId = new Map(o.factors.map((f) => [f.id, f]));
  const row = ({ s, hits }: { s: OutlookSite; hits: OutlookSite['hits'] }): string => {
    const why = hits.slice(0, 2).map((h) => `${byId.get(h.factorId)?.title ?? h.domain}, à ${String(h.km).replace('.', ',')}\u00a0km`).join(' ; ');
    const zone = hits.some((h) => h.domain === 'crues') ? ' · en zone inondable cartographiée' : '';
    const check = [...new Set(hits.map((h) => h.check))].join(', ');
    return `<li><b>${escapeHtml(s.name)}</b>, ${escapeHtml(s.commune)} <small>${escapeHtml(`${SITE_KIND[s.kind] ?? s.kind}${s.places ? `, ${s.places}\u00a0places` : ''}${zone}`)}</small><br>${escapeHtml(why)}<br><small>À vérifier : ${escapeHtml(check)}</small></li>`;
  };
  const rest = near.length - MAX_SITES;
  return `<h4>Établissements à côté (${near.length})</h4><ul>${near.slice(0, MAX_SITES).map(row).join('')}</ul>${rest > 0 ? `<p class="anr-hint">et ${rest} autre${rest > 1 ? 's' : ''}.</p>` : ''}`
    + '<p class="anr-hint">Distance à vol d\u2019oiseau : une proximité, pas un effet prévu.</p>';
}

export interface OutlookViewOptions {
  state: 'loading' | 'ok' | 'failed';
  /** Code du département ; vide : France entière. */
  dept: string;
  /** Jour choisi dans l'onglet ; hors horizon ou null : premier jour. */
  day: string | null;
}

const MAX_FACTORS = 12;

export function outlookHtml(o: OutlookResponse | null, opts: OutlookViewOptions): string {
  const title = '<h3>Ce qui est annoncé · 7 jours</h3>';
  if (!o) return `${title}<p class="anr-hint">${opts.state === 'failed' ? 'Annonces indisponibles pour le moment : nouvel essai dans une minute.' : 'Chargement des annonces…'}</p>`;
  const day = opts.day !== null && o.days.includes(opts.day) ? opts.day : o.days[0] ?? '';
  const factors = factorsFor(o, opts.dept);
  const options = DEPARTEMENT_CODES.map((c) => `<option value="${escapeHtml(c)}"${c === opts.dept ? ' selected' : ''}>${escapeHtml(c)} · ${escapeHtml(departementName(c))}</option>`).join('');
  const head = o.days.map((d) => `<th scope="col"><button type="button" data-day="${escapeHtml(d)}" aria-pressed="${d === day ? 'true' : 'false'}">${shortDay(d)}</button></th>`).join('');
  const rows = o.coverage.map((c) => `<tr><th scope="row">${escapeHtml(DOMAIN_LABEL[c.domain])}</th>${o.days.map((d) => cellHtml(cellState(o, factors, c.domain, d))).join('')}</tr>`).join('');
  const order = (f: OutlookFactor): number => (f.level ? RANK[f.level] * 10 : 0) + (f.chance ? f.chance.yellow / 100 : 0) - (f.standing ? 2 : 0) - (f.wide ? 1 : 0);
  const today = mergeSame(factors.filter((f) => f.days.includes(day))).sort((a, b) => order(b) - order(a));
  const rest = today.length - MAX_FACTORS;
  const usual = usualText(o, opts.dept, day);
  const blind = o.coverage.filter((c) => !c.read).map((c) => DOMAIN_LABEL[c.domain].toLowerCase());
  return `${title}<select aria-label="Département"><option value="">France entière</option>${options}</select>`
    + `<table class="anr-grid"><thead><tr><th><span class="anr-sr">Domaine</span></th>${head}</tr></thead><tbody>${rows}</tbody></table>${KEY}`
    + `<h4>${escapeHtml(longDay(day).replace(/^./, (x) => x.toUpperCase()))}</h4>`
    + (today.length === 0 ? '<p class="anr-hint">Rien d\u2019annoncé par les sources qui voient ce jour.</p>'
      : `<ul>${today.slice(0, MAX_FACTORS).map((f) => factorHtml(f, opts.dept)).join('')}</ul>${rest > 0 ? `<p class="anr-hint">et ${rest} autre${rest > 1 ? 's' : ''}.</p>` : ''}`)
    + (usual ? `<p class="anr-hint">${escapeHtml(usual)}</p>` : '')
    + sitesHtml(o, opts.dept, day)
    + (blind.length > 0 ? `<p class="anr-hint">Non lu : ${escapeHtml(blind.join(', '))}.</p>` : '')
    + '<p class="anr-warn">Annonces reprises de leurs émetteurs. « Se confirme » : la vigilance du lendemain a atteint ce niveau, d\u2019après l\u2019archive de Météo-France ; cela ne dit rien des dégâts.</p>';
}
