// src/components/anticipation/my-places-panel.ts : bloc « Mes sites et mes trajets » de l'onglet Anticipation (23/12/2026). Le formulaire
// n'est écrit qu'une fois : une relève ne redessine que la liste et n'efface jamais une saisie.
import type { OutlookDomain, OutlookResponse } from '../../types/index.ts';
import { loadDepartementIndex } from '../../services/departement-lookup.ts';
import { MAX_PLACES, MAX_TRIPS, locate, readMyPlaces, readSeen, routeBetween, saveMyPlaces, saveSeen, seenKey, targetsOf, threatsTo, type MyPlaces, type Threat } from '../../services/my-places.ts';
import { isUrgent, newAlerts, notificationsSupported, readWatch, saveWatch, showAlert } from '../../services/places-watch.ts';
import { escapeHtml } from '../france-intel-events.ts';
import { weekdayOf } from '../layer-panel/format.ts';
import { oddsText } from './outlook-view.ts';

const TODO: Readonly<Partial<Record<OutlookDomain, string>>> = {
  crues: 'relire le plan inondation, mettre à l\u2019abri ce qui craint l\u2019eau', routes: 'prévoir un autre itinéraire', trains: 'vérifier les trains avant de partir',
  meteo: 'suivre les consignes de Météo-France', electricite: 'décaler les gros usages, prévoir une coupure', rassemblements: 'prévoir du temps d\u2019accès', evenements: 'prévoir du temps d\u2019accès',
  air: 'limiter les efforts dehors', forets: 'aucune flamme ni travaux à étincelles',
};
const SCOPE = { proche: '', departement: 'dans le département', region: 'dans la région, lieu exact non précisé', pays: 'toute la France' } as const;
const SHOWN = 4;

const shortDay = (d: string): string => `${weekdayOf(d, 'short')} ${Number(d.slice(8))}`;
const when = (days: readonly string[]): string => (days.length > 1 ? `${shortDay(days[0])} au ${shortDay(days[days.length - 1])}` : days[0] ? shortDay(days[0]) : '');

function threatHtml(t: Threat, isNew: boolean, trip: boolean): string {
  const todo = trip && t.factor.domain === 'crues' ? 'vérifier que la route est ouverte avant de partir' : TODO[t.factor.domain];
  const where = t.km === null ? SCOPE[t.scope] : `à ${String(t.km).replace('.', ',')}\u00a0km`;
  return `<li>${isNew ? '<span class="anr-mark">NOUVEAU</span> ' : ''}<b>${escapeHtml(when(t.factor.days))}</b> : ${escapeHtml(t.factor.title)} <small>${escapeHtml([where, t.factor.detail, t.factor.standing ? 'en place depuis plus d\u2019un mois' : '', t.factor.source].filter(Boolean).join(' · '))}</small>`
    + `${t.factor.odds ? `<br><small class="anr-odds">${escapeHtml(oddsText(t.factor))}</small>` : ''}${todo ? `<br><small>À faire : ${escapeHtml(todo)}</small>` : ''}</li>`;
}

/** Résumé en tête de l'agenda (24/12/2026) : un bouton par lieu touché par une annonce sérieuse, qui mène au bloc détaillé. Vide sans lieu suivi. */
export function mineSummaryHtml(data: MyPlaces, o: OutlookResponse | null): string {
  const targets = targetsOf(data);
  if (targets.length === 0) return '';
  const rows = !o ? [] : targets.flatMap((target) => {
    const urgent = threatsTo(target, o).filter((t) => isUrgent(t) && t.factor.standing !== true);
    const first = urgent[0];
    if (!first) return [];
    const others = urgent.length - 1;
    return [`<button type="button" class="anr-item" data-mine><span class="anr-row"><span class="anr-where">${escapeHtml(target.name)}</span></span>`
      + `<span class="anr-what">${escapeHtml(`${when(first.factor.days)} : ${first.factor.title}${others > 0 ? `, et ${others} autre${others > 1 ? 's' : ''}` : ''}`)}</span></button>`];
  });
  const calm = !o ? 'Annonces pas encore lues.' : 'Rien d\u2019urgent annoncé par les sources lues.';
  return `<section class="anr-mysum"><h2>Mes lieux</h2>${rows.join('') || `<p class="anr-hint">${calm}</p>`}`
    + '<button type="button" class="anr-minelink" data-mine>Voir le détail de mes lieux</button></section>';
}

export interface MyPlacesOptions {
  fetchImpl?: typeof fetch;
  /** Lieu ou trajet ajouté ou retiré. */
  onChange?: () => void;
}

export class MyPlacesPanel {
  readonly el = document.createElement('section');
  private readonly list = document.createElement('div');
  private readonly form = document.createElement('form');
  private readonly tripForm = document.createElement('form');
  private readonly status = document.createElement('p');
  private readonly alertBox = document.createElement('div');
  private data: MyPlaces = readMyPlaces();
  private outlook: OutlookResponse | null = null;
  /** Vu avant cette visite : reste figé, pour que « NOUVEAU » ne s'efface pas à la relève suivante. */
  private readonly seen = readSeen();
  private readonly fetchImpl: typeof fetch;
  private readonly onChange: () => void;
  private busy = false;

  constructor(options: MyPlacesOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.onChange = options.onChange ?? (() => undefined);
    this.el.className = 'anr-out anr-places-box';
    this.el.tabIndex = -1;
    this.form.innerHTML = '<input name="name" maxlength="40" placeholder="Nom (ex. Dépôt)" aria-label="Nom du site" required>'
      + '<input name="address" maxlength="200" placeholder="Adresse ou commune" aria-label="Adresse du site" required autocomplete="off"><button type="submit">Ajouter le site</button>';
    this.status.className = 'anr-hint';
    this.status.setAttribute('role', 'status');
    const title = document.createElement('h3');
    title.textContent = 'Mes sites et mes trajets';
    const note = document.createElement('p');
    note.className = 'anr-hint';
    note.textContent = 'Vos lieux restent dans ce navigateur. L\u2019adresse est placée par l\u2019IGN, qui calcule aussi les trajets.';
    // Ouvert tant qu'aucun lieu n'est suivi, replié ensuite : la saisie ne repousse plus la fiche.
    const adding = document.createElement('details');
    adding.className = 'anr-adding';
    adding.open = this.data.places.length === 0;
    adding.innerHTML = '<summary>Ajouter un site ou un trajet</summary>';
    adding.append(this.form, this.tripForm, note);
    this.el.append(title, this.list, adding, this.status, this.alertBox);
    this.alertBox.addEventListener('click', (ev) => { if (ev.target instanceof HTMLButtonElement) void this.toggleAlerts(); });
    this.form.addEventListener('submit', (ev) => { ev.preventDefault(); void this.addPlace(); });
    this.tripForm.addEventListener('submit', (ev) => { ev.preventDefault(); void this.addTrip(); });
    this.list.addEventListener('click', (ev) => {
      const id = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-remove]')?.dataset.remove : undefined;
      if (id !== undefined) this.remove(id);
    });
    this.renderTripForm();
    this.renderAlerts();
    this.renderList();
  }

  /** Lieux suivis en ce moment, même si le navigateur refuse de les enregistrer. */
  current(): MyPlaces { return this.data; }

  update(o: OutlookResponse | null): void {
    this.outlook = o;
    this.renderList();
  }

  private save(next: MyPlaces, done: string): void {
    this.data = next;
    this.status.textContent = saveMyPlaces(next) ? done : 'Ce navigateur refuse d\u2019enregistrer : valable pour cette visite seulement.';
    this.renderTripForm();
    this.renderAlerts();
    this.renderList();
    this.onChange();
  }

  private async run(pending: string, job: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.status.textContent = pending;
    try { await job(); } catch { this.status.textContent = 'L\u2019IGN ne répond pas : réessayez dans un moment.'; } finally { this.busy = false; }
  }

  private addPlace(): Promise<void> {
    return this.run('Recherche de l\u2019adresse…', async () => {
      const v = new FormData(this.form);
      const name = String(v.get('name') ?? '').trim(), address = String(v.get('address') ?? '').trim();
      if (!name || !address) { this.status.textContent = 'Il faut un nom et une adresse.'; return; }
      if (this.data.places.length >= MAX_PLACES) { this.status.textContent = `${MAX_PLACES} sites au plus.`; return; }
      const found = await locate(address, this.fetchImpl);
      if (!found) { this.status.textContent = 'Adresse non reconnue : ajoutez le code postal ou la commune.'; return; }
      this.form.reset();
      this.save({ ...this.data, places: [...this.data.places, { id: crypto.randomUUID(), name, ...found }] }, `${name} ajouté : ${found.address}.`);
    });
  }

  private addTrip(): Promise<void> {
    return this.run('Calcul du trajet…', async () => {
      const v = new FormData(this.tripForm);
      const from = this.data.places.find((p) => p.id === v.get('from')), to = this.data.places.find((p) => p.id === v.get('to'));
      if (!from || !to || from === to) { this.status.textContent = 'Choisissez deux sites différents.'; return; }
      if (this.data.trips.length >= MAX_TRIPS) { this.status.textContent = `${MAX_TRIPS} trajets au plus.`; return; }
      if (this.data.trips.some((t) => t.from === from.id && t.to === to.id)) { this.status.textContent = 'Ce trajet est déjà suivi.'; return; }
      const trip = await routeBetween(from, to, await loadDepartementIndex(), this.fetchImpl);
      if (!trip) { this.status.textContent = 'Aucun itinéraire routier trouvé entre ces deux sites.'; return; }
      this.save({ ...this.data, trips: [...this.data.trips, { id: crypto.randomUUID(), ...trip }] }, `Trajet ajouté : ${trip.km}\u00a0km.`);
    });
  }

  private remove(id: string): void {
    this.save({ places: this.data.places.filter((p) => p.id !== id), trips: this.data.trips.filter((t) => t.id !== id && t.from !== id && t.to !== id) }, 'Retiré.');
  }

  /** Bouton d'alerte : seulement avec un lieu suivi, et l'autorisation du navigateur n'est demandée qu'au clic. */
  private renderAlerts(): void {
    this.alertBox.hidden = this.data.places.length === 0 || !notificationsSupported();
    const on = readWatch() !== null && notificationsSupported() && Notification.permission === 'granted';
    this.alertBox.className = 'anr-alerts';
    this.alertBox.innerHTML = this.alertBox.hidden ? '' : `<button type="button" aria-pressed="${on ? 'true' : 'false'}">${on ? 'Alertes actives : arrêter' : 'M\u2019alerter sur cet ordinateur'}</button>`
      + '<p class="anr-hint">Une alerte s\u2019affiche pour un niveau orange ou rouge, ou un problème tout près d\u2019un lieu. Gardez un onglet de France Monitor ouvert : vérification toutes les 15 minutes environ.</p>';
  }

  private async toggleAlerts(): Promise<void> {
    if (readWatch() !== null && Notification.permission === 'granted') {
      saveWatch(null);
      this.status.textContent = 'Alertes arrêtées.';
      this.renderAlerts();
      return;
    }
    if (await Notification.requestPermission() !== 'granted') {
      this.status.textContent = 'Votre navigateur bloque les alertes de ce site : autorisez-les dans ses réglages, puis réessayez.';
      return;
    }
    // Ce qui est déjà à l'écran ne sera pas signalé.
    const known = this.outlook ? newAlerts(this.data, this.outlook, new Set()).keys : new Set<string>();
    if (!saveWatch(known)) { this.status.textContent = 'Ce navigateur refuse d\u2019enregistrer : les alertes ne peuvent pas fonctionner.'; return; }
    try {
      showAlert({ id: 'essai', title: 'Alertes activées', body: 'Vous serez prévenu ici quand une annonce touchera vos lieux.' });
      this.status.textContent = 'Alertes activées. Un essai vient de s\u2019afficher : sinon, vérifiez les notifications de l\u2019ordinateur.';
    } catch {
      saveWatch(null);
      this.status.textContent = 'Ce navigateur ne sait pas afficher ces alertes.';
    }
    this.renderAlerts();
  }

  private renderTripForm(): void {
    this.tripForm.hidden = this.data.places.length < 2;
    const options = this.data.places.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('');
    this.tripForm.innerHTML = this.tripForm.hidden ? '' : `<select name="from" aria-label="Départ">${options}</select><select name="to" aria-label="Arrivée">${options}</select><button type="submit">Suivre ce trajet</button>`;
    const to = this.tripForm.querySelector<HTMLSelectElement>('select[name="to"]');
    if (to) to.selectedIndex = 1;
  }

  private renderList(): void {
    const o = this.outlook;
    const targets = targetsOf(this.data);
    const keys: string[] = [];
    const rows = targets.map((target) => {
      const threats = o ? threatsTo(target, o) : [];
      const own = threats.map((t) => ({ t, key: seenKey(target.id, t) }));
      // Le lieu lui-même est noté vu, même sans annonce : sa première alerte sera bien « NOUVEAU ».
      keys.push(target.id, ...own.map((x) => x.key));
      const known = this.seen?.has(target.id) === true;
      const items = own.map(({ t, key }) => threatHtml(t, known && this.seen?.has(key) !== true, target.line.length > 1));
      const top = threats.find((t) => t.factor.level)?.factor.level;
      const pip = top ? ` style="--c: var(--sev-${top === 'rouge' ? 'red' : top === 'orange' ? 'orange' : 'yellow'})"` : '';
      const body = !o ? '<p class="anr-hint">Annonces pas encore lues.</p>' : items.length === 0 ? '<p class="anr-hint">Rien d\u2019annoncé à cet endroit par les sources lues.</p>'
        : `<ul>${items.slice(0, SHOWN).join('')}</ul>${items.length > SHOWN ? `<details data-k="${escapeHtml(target.id)}"><summary>${items.length - SHOWN} de plus</summary><ul>${items.slice(SHOWN).join('')}</ul></details>` : ''}`;
      return `<div class="anr-mine"><div class="anr-mine-h"><i class="anr-pip"${pip}></i><b>${escapeHtml(target.name)}</b> <small>${escapeHtml(target.sub)}</small>`
        + `<button type="button" data-remove="${escapeHtml(target.id)}" aria-label="Retirer ${escapeHtml(target.name)}">Retirer</button></div>${body}</div>`;
    });
    const open = new Set([...this.list.querySelectorAll<HTMLDetailsElement>('details[open]')].map((d) => d.dataset.k));
    this.list.innerHTML = rows.join('') || '<p class="anr-hint">Ajoutez un magasin, un dépôt, un domicile : vous verrez ce qui est annoncé à cet endroit, quel jour, et quoi faire.</p>';
    for (const d of this.list.querySelectorAll<HTMLDetailsElement>('details')) d.open = open.has(d.dataset.k);
    if (o && targets.length > 0) saveSeen(keys);
  }
}
