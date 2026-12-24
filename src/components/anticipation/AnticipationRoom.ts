// src/components/anticipation/AnticipationRoom.ts : salle de l'onglet Anticipation (04/11/2026, maquette écran 1). Sur la carte, seulement
// le titre, la mention BÊTA, la légende des mots et le curseur des 7 jours ; l'agenda prend la place de la liste « À traiter » (colonne de
// gauche) et la fiche celle de l'État (colonne de droite), aux largeurs de ces colonnes (fix round 1, maquette exacte). Sur mobile, les
// onglets À traiter / Carte / État montrent l'agenda, la carte, la fiche. La carte (départements colorés par mot) est pilotée par le
// pilote à partir des rappels onFocus et onDay.
import type { AnticipationNowResponse, AnticipationScenario, AnticipationVote, AnticipationWord, DailyQuestions, OutlookResponse } from '../../types/index.ts';
import { readAnticipationVote, sendAnticipationFeedback } from '../../services/anticipation.ts';
import { V1_WORDS, WORD_COLOR_VAR, WORD_LABEL } from '../../services/anticipation-words.ts';
import { beginAnticipationVisit, recordAnticipationVisit, type AnticipationVisit } from '../../services/intel-last-visit.ts';
import { escapeHtml } from '../france-intel-events.ts';
import { weekdayOf } from '../layer-panel/format.ts';
import { agendaHtml, dayLabel, visitMarks } from './agenda-view.ts';
import { chancesHtml } from './chances-view.ts';
import { MyPlacesPanel, mineSummaryHtml } from './my-places-panel.ts';
import { announcedToday, outlookHtml, readOutlookDept, rememberOutlookDept } from './outlook-view.ts';
import { BETA_TEXT, scenarioHtml, type FeedbackState } from './scenario-view.ts';

const VOTES: readonly AnticipationVote[] = ['utile', 'deja_su', 'faux'];
const isVote = (v: string | undefined): v is AnticipationVote => VOTES.some((x) => x === v);
const hasWord = (s: AnticipationScenario): s is AnticipationScenario & { word: AnticipationWord } => s.word !== '';

/** Colonnes de la disposition v2 où l'agenda et la fiche prennent place (absentes : tout reste sur la carte). */
export interface AnticipationColumns {
  list: HTMLElement;
  fiche: HTMLElement;
}

/** Ce qu'il faut montrer après une action, sur mobile : la fiche (scénario choisi) ou la carte (« Voir sur la carte »). */
export type AnticipationReveal = 'card' | 'map';

/** Signature de ce qui s'affiche : une relève sans changement ne redessine rien (le focus clavier reste en place). */
function dataSignature(d: AnticipationNowResponse): string {
  return JSON.stringify({
    b: d.blind ?? null,
    s: d.scenarios.map((s) => [s.id, s.revisedAt, s.word, s.status]),
    a: d.agenda.map((a) => [a.day, a.scenarioIds, a.halves ?? null, a.deadlines]),
  });
}

/**
 * Signature des signaux cités, telle que la fiche les montre (id, source, heure affichée : publication sinon relevé) : un signal cité qui
 * change redessine la fiche seule. L'heure de relecture seule (`observedAt` d'un signal publié) ne redessine rien chaque minute.
 */
function signalsSignature(d: AnticipationNowResponse): string {
  return Object.values(d.signals).map((x) => `${x.id}|${x.source}|${x.publishedAt ?? x.observedAt}`).sort().join('\n');
}

/** Options de la salle. */
export interface AnticipationRoomOptions {
  /** Faux sur la carte SVG de repli (mobile) : les départements n'y sont pas colorés, la légende des mots laisse place à une ligne. */
  mapColoured?: boolean;
}

/** Ligne affichée à la place de la légende quand la carte ne colore pas les départements. */
export const NO_COLOUR_LINE = 'Zones colorées sur la carte grand écran';

export class AnticipationRoom {
  private readonly el: HTMLElement;
  /** Conteneur des colonnes, marqué `anr-active` tant que la salle est montée (les colonnes d'origine y sont masquées). */
  private readonly columnsParent: HTMLElement | null;
  private readonly title: HTMLElement;
  private readonly agenda: HTMLElement;
  private readonly card: HTMLElement;
  private readonly slider: HTMLElement;
  /** Fiche de l'hypothèse, puis perspectives du département : deux blocs, pour qu'une relève de l'un ne redessine pas l'autre. */
  private readonly cardBody = document.createElement('div');
  private readonly outlookEl = document.createElement('section');
  private readonly mine = new MyPlacesPanel({ onChange: () => { this.renderAgenda(); } });
  private readonly chancesEl = document.createElement('section');
  private questions: DailyQuestions | null = null;
  private outlook: OutlookResponse | null = null;
  private outlookState: 'loading' | 'ok' | 'failed' = 'loading';
  private dept: string = readOutlookDept(this.mine.current().places[0]?.dept);
  private data: AnticipationNowResponse | null = null;
  private day: string | null = null;
  private picked: string | null = null;
  private readonly feedback = new Map<string, FeedbackState>();
  private readonly visit: AnticipationVisit | null = beginAnticipationVisit();
  private focusCb: ((s: AnticipationScenario) => void) | null = null;
  private dayCb: ((day: string) => void) | null = null;
  private revealCb: ((where: AnticipationReveal) => void) | null = null;
  /** Hypothèse dont la fiche est affichée (les blocs repliés ne gardent leur état que pour elle). */
  private cardFor: string | null = null;
  private signature = '';
  private signalsSig = '';
  private recordedWords: string | null = null;
  /** Sous la barre des pastilles posée sur la carte, comme la salle des pannes (sa hauteur dépend de la largeur). */
  private readonly resize: ResizeObserver | null = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.placeBelowPills());
  private observedPills: Element | null = null;

  constructor(host: HTMLElement, columns?: AnticipationColumns, options: AnticipationRoomOptions = {}) {
    this.el = document.createElement('div');
    this.el.className = 'anr';
    const top = document.createElement('div');
    top.className = 'anr-top';
    this.title = document.createElement('div');
    this.title.className = 'anr-maptitle';
    const beta = document.createElement('span');
    beta.className = 'anr-beta';
    beta.textContent = BETA_TEXT;
    top.append(this.title, beta);
    // Dans une colonne v2, l'élément porte la classe de la colonne qu'il remplace : mêmes largeurs, mêmes règles des onglets mobiles.
    this.agenda = document.createElement('aside');
    this.agenda.className = columns ? 'fm-v2-list anr-col anr-agenda' : 'anr-col anr-agenda';
    this.agenda.setAttribute('aria-label', 'Ce qui pourrait arriver, 7 jours');
    this.card = document.createElement('aside');
    this.card.className = columns ? 'fm-v2-fiche anr-col anr-side' : 'anr-col anr-side';
    this.card.setAttribute('aria-label', 'Fiche de l\'hypothèse et perspectives');
    this.outlookEl.className = 'anr-out';
    this.chancesEl.className = 'anr-out anr-chances';
    // Qui suit des lieux ouvre l'onglet dessus ; une hypothèse choisie repasse devant.
    if (this.mine.current().places.length > 0) this.card.append(this.mine.el, this.cardBody, this.chancesEl, this.outlookEl);
    else this.card.append(this.cardBody, this.mine.el, this.chancesEl, this.outlookEl);
    this.outlookEl.addEventListener('change', (ev) => {
      if (!(ev.target instanceof HTMLSelectElement)) return;
      this.dept = ev.target.value;
      rememberOutlookDept(this.dept);
      this.renderOutlook();
      this.outlookEl.querySelector('select')?.focus();
    });
    const bottom = document.createElement('div');
    bottom.className = 'anr-bottom';
    const legend = document.createElement('div');
    legend.className = 'anr-legend';
    legend.innerHTML = options.mapColoured === false
      ? `<span>${escapeHtml(NO_COLOUR_LINE)}</span>`
      : [...V1_WORDS].reverse().map((w: AnticipationWord) =>
        `<span><i class="anr-dot" style="--c: var(${WORD_COLOR_VAR[w] ?? '--text-muted'})"></i>${escapeHtml(WORD_LABEL[w])}</span>`).join('');
    this.slider = document.createElement('div');
    this.slider.className = 'anr-slider';
    this.slider.setAttribute('role', 'group');
    this.slider.setAttribute('aria-label', 'Jour affiché sur la carte');
    bottom.append(legend, this.slider);
    this.el.append(top, bottom);
    // Un écouteur par arbre : en colonnes, l'agenda et la fiche ne sont plus dans la salle posée sur la carte.
    for (const node of columns ? [this.el, this.agenda, this.card] : [this.el]) node.addEventListener('click', (ev) => this.onClick(ev));
    host.appendChild(this.el);
    this.columnsParent = columns?.list.parentElement ?? null;
    if (columns) {
      columns.list.after(this.agenda);
      columns.fiche.after(this.card);
      this.columnsParent?.classList.add('anr-active');
    } else {
      const body = document.createElement('div');
      body.className = 'anr-body';
      body.append(this.agenda, this.card);
      top.after(body);
    }
    this.render();
  }

  onFocus(cb: (s: AnticipationScenario) => void): void { this.focusCb = cb; }
  onDay(cb: (day: string) => void): void { this.dayCb = cb; }
  /** Mobile : la fiche après le choix d'un scénario, la carte après « Voir sur la carte ». */
  onReveal(cb: (where: AnticipationReveal) => void): void { this.revealCb = cb; }

  setData(d: AnticipationNowResponse): void {
    const signature = dataSignature(d);
    const signalsSig = signalsSignature(d);
    if (this.data !== null && signature === this.signature) {
      // Scénarios et agenda inchangés : seuls les signaux cités ont pu changer, la fiche seule est redessinée (l'agenda garde son focus).
      if (signalsSig !== this.signalsSig) {
        this.signalsSig = signalsSig;
        this.data = d;
        this.renderCard();
      }
      return;
    }
    this.signature = signature;
    this.signalsSig = signalsSig;
    this.data = d;
    const days = d.agenda.map((a) => a.day);
    // Premier affichage : le premier jour qui porte une hypothèse (un aujourd'hui calme n'ouvre pas une fiche vide), sinon aujourd'hui.
    if (this.day === null) this.day = d.agenda.find((x) => x.scenarioIds.length > 0)?.day ?? days[0] ?? null;
    else if (!days.includes(this.day)) this.day = days[0] ?? null;
    if (this.picked !== null && !d.scenarios.some((s) => s.id === this.picked)) this.picked = null;
    this.render();
    // Visite notée au premier affichage puis quand les mots changent : la prochaine session comparera à ce qui a été vu (la visite
    // de cette session reste figée).
    const words = Object.fromEntries(d.scenarios.filter(hasWord).map((s) => [s.id, s.word]));
    const key = JSON.stringify(words);
    if (key !== this.recordedWords) {
      this.recordedWords = key;
      recordAnticipationVisit(words);
    }
  }

  /** Perspectives à 7 jours ; null : relève en échec (les dernières lues restent affichées). */
  setOutlook(o: OutlookResponse | null): void {
    if (o === null && this.outlook !== null) return;
    if (o !== null && o.generatedAt === this.outlook?.generatedAt) return;
    this.outlook = o;
    this.outlookState = o === null ? 'failed' : 'ok';
    this.mine.update(o);
    this.render();
  }

  /** Questions du lendemain ; null : aucune annonce, le bloc reste vide. */
  setQuestions(q: DailyQuestions | null): void {
    if (q?.madeAt === this.questions?.madeAt && q?.current === this.questions?.current) return;
    this.questions = q;
    this.renderChances();
  }

  private renderChances(): void {
    const html = chancesHtml(this.questions, this.dept);
    this.chancesEl.hidden = html === '';
    AnticipationRoom.swap(this.chancesEl, html);
  }

  private renderOutlook(): void {
    this.renderChances();
    this.outlookEl.innerHTML = outlookHtml(this.outlook, { state: this.outlookState, dept: this.dept, day: this.day });
  }

  setDay(day: string): void {
    if (day === this.day) return;
    this.day = day;
    this.picked = null;
    this.render();
  }

  /** Aucune réponse lisible et rien en mémoire (première lecture en échec). */
  setUnavailable(): void {
    if (this.data) return;
    this.agenda.innerHTML = '<h2>Ce qui pourrait arriver · 7 jours</h2><p class="anr-hint">Hypothèses indisponibles pour le moment : nouvel essai dans une minute.</p>';
  }

  /** Jour affiché (AAAA-MM-JJ) ; null avant la première réponse. */
  currentDay(): string | null { return this.day; }

  destroy(): void {
    this.resize?.disconnect();
    this.el.remove();
    this.agenda.remove();
    this.card.remove();
    this.columnsParent?.classList.remove('anr-active');
  }

  private dayIds(): string[] {
    return this.data?.agenda.find((a) => a.day === this.day)?.scenarioIds ?? [];
  }

  /** Scénario affiché : celui choisi, sinon le premier du jour. */
  private current(): AnticipationScenario | null {
    const scenarios = this.data?.scenarios ?? [];
    const id = this.picked ?? this.dayIds()[0];
    return scenarios.find((s) => s.id === id) ?? null;
  }

  private placeBelowPills(): void {
    const host = this.el.parentElement;
    const pills = host?.parentElement?.querySelector('.floating-panel-switcher');
    if (!host || !pills) return;
    if (this.resize && pills !== this.observedPills) {
      this.resize.disconnect();
      this.resize.observe(pills);
      this.resize.observe(host);
      this.observedPills = pills;
    }
    const top = pills.getBoundingClientRect().bottom - host.getBoundingClientRect().top;
    if (top > 0) this.el.style.setProperty('--anr-top', `${Math.round(top + 8)}px`);
  }

  private feedbackOf(id: string): FeedbackState {
    const known = this.feedback.get(id);
    if (known) return known;
    return readAnticipationVote(id) ? 'deja' : 'idle';
  }

  /**
   * Remplace le contenu en gardant l'état ouvert ou fermé des blocs repliables (`details[data-k]`) : une relève ou un clic ne referme
   * pas ce que le lecteur a ouvert. `keep` faux (autre hypothèse) : chaque bloc reprend son état de départ.
   */
  private static swap(node: HTMLElement, html: string, keep = true): void {
    const before = new Map<string, boolean>();
    if (keep) for (const d of node.querySelectorAll<HTMLDetailsElement>('details[data-k]')) before.set(d.dataset.k ?? '', d.open);
    node.innerHTML = html;
    for (const d of node.querySelectorAll<HTMLDetailsElement>('details[data-k]')) {
      const was = before.get(d.dataset.k ?? '');
      if (was !== undefined) d.open = was;
    }
  }

  private renderCard(): void {
    const d = this.data;
    const s = this.current();
    const id = s?.id ?? null;
    AnticipationRoom.swap(this.cardBody, d ? scenarioHtml(s, d.signals, { today: d.agenda[0]?.day ?? '', feedback: s ? this.feedbackOf(s.id) : 'idle', blind: d.blind ?? null }) : '', id === this.cardFor);
    this.cardFor = id;
  }

  private renderAgenda(): void {
    AnticipationRoom.swap(this.agenda, mineSummaryHtml(this.mine.current(), this.outlook)
      + agendaHtml(this.data, { selectedId: this.current()?.id ?? null, marks: visitMarks(this.data?.scenarios ?? [], this.visit), announced: announcedToday(this.outlook) }));
  }

  private render(): void {
    this.placeBelowPills();
    const d = this.data;
    const today = d?.agenda[0]?.day ?? '';
    this.renderAgenda();
    this.renderCard();
    this.renderOutlook();
    const n = this.dayIds().length;
    const hits = (d?.scenarios ?? []).filter((x) => this.dayIds().includes(x.id) && x.bascules.some((b) => b.state === 'atteint')).length;
    this.title.innerHTML = !d || this.day === null ? 'Anticipation'
      : `<b>${escapeHtml(dayLabel(this.day, ''))}</b> · ${n === 0 ? (d.blind ? 'non évalué' : 'aucune hypothèse') : `${n} hypothèse${n > 1 ? 's' : ''}`}`
        + (hits > 0 ? ` · ${hits} avec un signe constaté` : '');
    this.slider.innerHTML = (d?.agenda ?? []).map((a) => {
      const label = a.day === today ? 'Auj.' : weekdayOf(a.day, 'short').replace(/^./, (c) => c.toUpperCase());
      const on = a.day === this.day;
      return `<button type="button" data-day="${escapeHtml(a.day)}" aria-pressed="${on ? 'true' : 'false'}"${a.scenarioIds.length > 0 ? ' class="has-sc"' : ''}>${escapeHtml(label)}</button>`;
    }).join('');
  }

  private vote(s: AnticipationScenario, vote: AnticipationVote): void {
    if (this.feedbackOf(s.id) !== 'idle' && this.feedbackOf(s.id) !== 'erreur') return;
    this.feedback.set(s.id, 'sending');
    this.renderCard();
    void sendAnticipationFeedback(s.id, vote).then((r) => {
      this.feedback.set(s.id, r);
      // La fiche seulement : l'agenda garde son focus clavier ; le message part dans la zone annoncée (.anr-fb-state).
      this.renderCard();
    });
  }

  private onClick(ev: Event): void {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const day = target.closest<HTMLElement>('[data-day]')?.dataset.day;
    if (day !== undefined) {
      this.setDay(day);
      this.dayCb?.(day);
      return;
    }
    if (target.closest('[data-mine]')) {
      this.card.prepend(this.mine.el);
      this.card.scrollTop = 0;
      this.revealCb?.('card');
      this.mine.el.focus();
      return;
    }
    const vote = target.closest<HTMLElement>('button[data-vote]')?.dataset.vote;
    const s = this.current();
    if (isVote(vote)) {
      if (s) this.vote(s, vote);
      return;
    }
    if (target.closest('[data-fly]')) {
      if (s) {
        this.revealCb?.('map');
        this.focusCb?.(s);
      }
      return;
    }
    const id = target.closest<HTMLElement>('[data-scenario]')?.dataset.scenario;
    const picked = id === undefined ? undefined : this.data?.scenarios.find((x) => x.id === id);
    if (picked) {
      // Scénario d'un autre jour (ou fenêtre hors du jour affiché) : la carte passe à son premier jour.
      const own = this.data?.agenda.find((a) => a.scenarioIds.includes(picked.id))?.day;
      const moved = own !== undefined && !this.dayIds().includes(picked.id);
      if (moved) this.day = own;
      this.picked = picked.id;
      this.card.prepend(this.cardBody);
      this.card.scrollTop = 0;
      this.render();
      if (moved) this.dayCb?.(own);
      this.focusCb?.(picked);
      this.revealCb?.('card');
    }
  }
}
