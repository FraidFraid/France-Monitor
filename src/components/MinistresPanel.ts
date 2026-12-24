/**
 * MinistresPanel.ts — Section "Gouvernement" dans la right sidebar.
 * Affiche le PM + ministres compétents selon le contexte (categories).
 * Clic → modal OSINT complet avec tabs.
 */

import { GOUVERNEMENT, getMinistersForCategories, type Minister } from '../config/government.ts';
import {
  fetchMinisterAgenda,
  fetchMinisterOpenData,
  fetchMinisterPhoto,
  getFullMinisterProfile,
  getMinistersForCategoriesLive,
  prewarmGovernmentProfiles,
  type MinisterEnriched,
  type OpenDataDataset,
} from '../services/ministers.ts';
import type { EventCategory } from '../types/index.ts';
import { fmIcon } from './shared/icons.ts';
import { escapeHtml, safeHref } from './france-intel-events.ts';

// Tout ce que ce panneau affiche vient de tiers (data.gouv.fr, Wikidata, pages et agendas ministériels) : chaque valeur est
// échappée, chaque lien doit être http(s).
/** Texte tiers, échappé pour un contexte HTML ou d'attribut. */
const esc = (value: unknown): string => escapeHtml(String(value ?? ''));
/** Lien tiers : valeur d'attribut href échappée, ou null s'il n'est pas http(s). */
const href = (value: unknown): string | null => (typeof value === 'string' ? safeHref(value) : null);
/** Identifiant de compte X : lettres, chiffres, tiret bas. */
const twitterHandle = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Za-z0-9_]{1,30}$/.test(value.replace(/^@/, '')) ? value.replace(/^@/, '') : null;
/** Adresse de courriel plausible, sinon null (elle entre dans un lien mailto:). */
const emailAddress = (value: unknown): string | null =>
  typeof value === 'string' && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value.trim()) ? value.trim() : null;

export class MinistresPanel {
  private containerEl!: HTMLElement;
  private bodyEl!: HTMLElement;
  private currentCategories: EventCategory[] = [];
  private liveMinisters: Minister[] | null = null;
  private liveRequestId = 0;
  private liveEnabled = false;
  private readonly parentEl: HTMLElement;

  constructor(parentEl: HTMLElement) {
    this.parentEl = parentEl;
  }

  mount(): void {
    this.containerEl = document.createElement('div');
    this.bodyEl = document.createElement('div');
    this.containerEl.className = 'ministers-panel-root';
    this.bodyEl.className = 'ministers-panel-body';
    this.containerEl.appendChild(this.bodyEl);
    this.parentEl.appendChild(this.containerEl);

    // Affichage immédiat sur base statique; le live est déclenché à l'ouverture réelle.
    this._render();
  }

  setContext(categories: EventCategory[]): void {
    this.currentCategories = categories;
    this.liveMinisters = null;
    this._render();
    if (this.liveEnabled) {
      void this._prewarmVisibleProfiles();
      void this._refreshLiveMinisters();
    }
  }

  activateLiveData(): void {
    this.liveEnabled = true;
    void this._prewarmVisibleProfiles();
    void this._refreshLiveMinisters();
  }

  private _formatPersonName(prenom: string, nom: string): string {
    return `${prenom} ${nom.toUpperCase()}`.trim();
  }

  private _formatVerificationStatus(minister: Minister): string | null {
    switch (minister.verificationStatus) {
      case 'official-live':
        return 'Source officielle';
      case 'official-directory':
        return 'Annuaire officiel';
      case 'official-static':
        return 'Source officielle, relevée à la main';
      case 'fallback-static':
        return 'Liste de secours, relevée à la main';
      default:
        return null;
    }
  }

  private _render(): void {
    const ministers =
      this.liveMinisters && this.liveMinisters.length > 0
        ? this.liveMinisters
        : this.currentCategories.length > 0
          ? getMinistersForCategories(this.currentCategories)
          : GOUVERNEMENT;
    const showAllMinisters = this.currentCategories.length === 0;
    this.bodyEl.innerHTML = '';

    // Chips contexte
    if (this.currentCategories.length > 0) {
      const chips = document.createElement('div');
      chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px;';
      this.currentCategories.forEach(cat => {
        const chip = document.createElement('span');
        chip.style.cssText = 'background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:3px;padding:2px 7px;font-size:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;';
        chip.textContent = cat;
        chips.appendChild(chip);
      });
      this.bodyEl.appendChild(chips);
    }

    const visibleMinisters = showAllMinisters ? ministers : ministers.slice(0, 4);
    visibleMinisters.forEach(m => this.bodyEl.appendChild(this._ministerCard(m)));

    if (!showAllMinisters && ministers.length > 4) {
      const more = document.createElement('div');
      more.style.cssText = 'color:var(--text-muted);font-size:11px;text-align:center;padding:6px;cursor:pointer;';
      more.textContent = `+ ${ministers.length - 4} autre(s) ministre(s)`;
      more.addEventListener('click', () => {
        const fragment = document.createDocumentFragment();
        ministers.slice(4).forEach(m => fragment.appendChild(this._ministerCard(m)));
        more.replaceWith(fragment);
      });
      this.bodyEl.appendChild(more);
    }
    this.bodyEl.appendChild(this._sourceNote());
  }

  /** D'où vient la liste, et de quand : liste complète de l'annuaire, ou liste de secours nommée comme telle. */
  private _sourceNote(): HTMLElement {
    const note = document.createElement('div');
    note.className = 'ministers-source-note';
    note.style.cssText = 'color:var(--text-muted);font-size:10px;line-height:1.5;padding:8px 2px 4px;';
    const live = (this.liveMinisters ?? []).filter((m) => m.verificationStatus === 'official-directory');
    if (live.length === 0) {
      note.textContent = this.liveEnabled && this.liveMinisters
        ? 'Annuaire officiel injoignable : liste de secours, partielle.'
        : 'Lecture de l’annuaire officiel…';
      return note;
    }
    const latest = live.map((m) => m.sourceUpdatedAt ?? '').sort().at(-1);
    const date = latest ? new Date(latest).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    const count = this.currentCategories.length === 0 ? `${live.length} membres du Gouvernement. ` : '';
    note.textContent = `${count}Source : annuaire officiel de l’administration (service-public.gouv.fr)${date ? `, dernière fiche modifiée le ${date}` : ''}.`;
    return note;
  }

  /** Photo demandée seulement quand la vignette devient visible : 36 fiches ne partent pas d'un coup. */
  private _lazyPhoto(card: HTMLElement, avatar: HTMLElement, minister: Minister): void {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void fetchMinisterPhoto(minister).then((url) => {
        if (!url || !card.isConnected) return;
        const initials = avatar.textContent ?? '';
        const img = document.createElement('img');
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
        img.onload = () => avatar.replaceChildren(img);
        img.onerror = () => { avatar.textContent = initials; };
        img.src = url;
      });
    });
    observer.observe(card);
  }

  private _getDisplayedMinisters(): Minister[] {
    if (this.liveMinisters && this.liveMinisters.length > 0) return this.liveMinisters;
    if (this.currentCategories.length > 0) return getMinistersForCategories(this.currentCategories);
    return GOUVERNEMENT;
  }

  private async _prewarmVisibleProfiles(): Promise<void> {
    await prewarmGovernmentProfiles(this._getDisplayedMinisters(), 6);
  }

  private async _refreshLiveMinisters(): Promise<void> {
    const requestId = ++this.liveRequestId;
    try {
      const ministers = await getMinistersForCategoriesLive(this.currentCategories);
      if (requestId !== this.liveRequestId) return;
      this.liveMinisters = ministers;
      this._render();
      void prewarmGovernmentProfiles(ministers, 6);
    } catch {
      if (requestId !== this.liveRequestId) return;
      this.liveMinisters = null;
    }
  }

  private _ministerCard(minister: Minister): HTMLElement {
    const card = document.createElement('div');
    card.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border-color);border-radius:6px;margin-bottom:6px;cursor:pointer;transition:background 0.15s;';
    card.addEventListener('mouseenter', () => { card.style.background = 'rgba(255,255,255,0.07)'; });
    card.addEventListener('mouseleave', () => { card.style.background = 'rgba(255,255,255,0.03)'; });
    card.addEventListener('click', () => this._openModal(minister));

    const avatar = document.createElement('div');
    avatar.style.cssText = 'width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,0.1);flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;';
    const cardPhotoUrl = (minister as Minister & { photoHd?: string }).photoHd ?? minister.photoUrl;
    if (cardPhotoUrl) {
      const img = document.createElement('img');
      img.src = cardPhotoUrl;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
      img.onerror = () => { img.style.display = 'none'; avatar.textContent = minister.prenom[0] + minister.nom[0]; };
      avatar.appendChild(img);
    } else {
      avatar.style.cssText += 'font-size:12px;color:var(--text-muted);font-weight:700;';
      avatar.textContent = minister.prenom[0] + minister.nom[0];
      if (this.liveEnabled) this._lazyPhoto(card, avatar, minister);
    }

    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0;';
    info.innerHTML = `
      <div style="color:var(--text-primary);font-weight:600;font-size:12px;line-height:1.35;white-space:normal;overflow:visible;text-overflow:clip;">
        ${esc(this._formatPersonName(minister.prenom, minister.nom))}${minister.isPM ? ` ${fmIcon('landmark', { label: 'Premier ministre' })}` : ''}
      </div>
      <div style="color:var(--text-muted);font-size:10px;margin-top:1px;line-height:1.35;white-space:normal;overflow:visible;text-overflow:clip;">
        ${esc(minister.titreShort)}${minister.parti ? ` \u00B7 ${esc(minister.parti)}` : ''}
      </div>`;

    const chevron = document.createElement('span');
    chevron.style.cssText = 'color:var(--text-muted);font-size:10px;flex-shrink:0;';
    chevron.textContent = '\u203A';

    card.appendChild(avatar);
    card.appendChild(info);
    card.appendChild(chevron);
    return card;
  }

  private async _openModal(minister: Minister): Promise<void> {
    // Overlay plein panel
    const existing = this.containerEl.parentElement?.querySelector('.minister-modal');
    if (existing) { existing.remove(); return; }

    const modal = document.createElement('div');
    modal.className = 'minister-modal';
    modal.style.cssText = 'position:absolute;inset:0;background:var(--bg-surface);border-radius:8px;z-index:20;display:flex;flex-direction:column;overflow:hidden;';

    // Header
    const hdr = document.createElement('div');
    hdr.style.cssText = 'display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border-color);flex-shrink:0;';
    const backBtn = document.createElement('button');
    backBtn.textContent = '\u2190';
    backBtn.style.cssText = 'background:rgba(255,255,255,0.1);border:none;color:var(--text-muted);cursor:pointer;width:28px;height:28px;border-radius:14px;font-size:14px;flex-shrink:0;';
    backBtn.onclick = () => modal.remove();
    const hdrTitle = document.createElement('div');
    hdrTitle.style.cssText = 'color:var(--text-primary);font-weight:600;font-size:12px;flex:1;';
    hdrTitle.textContent = minister.titreShort;
    hdr.appendChild(backBtn);
    hdr.appendChild(hdrTitle);
    modal.appendChild(hdr);

    // Body scrollable
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;overflow-y:auto;overflow-x:hidden;padding:16px;scrollbar-width:none;';
    body.innerHTML = this._buildModalBodyHtml(minister, true);

    modal.appendChild(body);

    // Mount modal
    const rightSidebarContent = this.containerEl.closest('.right-sidebar-content');
    if (rightSidebarContent) {
      (rightSidebarContent as HTMLElement).style.position = 'relative';
      rightSidebarContent.appendChild(modal);
    }

    void this._hydrateModal(modal, hdrTitle, body, minister);
  }

  private _buildModalBodyHtml(minister: Minister, loading = false): string {
    return `
      <div style="display:flex;gap:14px;align-items:flex-start;margin-bottom:16px;">
        <div id="minister-photo" style="width:72px;height:72px;border-radius:50%;background:rgba(255,255,255,0.1);flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;color:var(--text-muted);">
          ${esc(`${minister.prenom[0] ?? ''}${minister.nom[0] ?? ''}`)}
        </div>
        <div style="flex:1;min-width:0;">
          <div style="color:var(--text-primary);font-weight:700;font-size:14px;">${esc(this._formatPersonName(minister.prenom, minister.nom))}</div>
          <div style="color:var(--text-muted);font-size:11px;margin-top:3px;line-height:1.5;">${esc(minister.titre)}</div>
          ${minister.parti ? `<div style="margin-top:5px;"><span style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:3px;padding:2px 6px;font-size:10px;color:var(--text-muted);">${esc(minister.parti)}</span></div>` : ''}
          ${minister.dateNomination ? `<div style="color:var(--text-muted);font-size:10px;margin-top:4px;">Nommé(e) le ${new Date(minister.dateNomination).toLocaleDateString('fr-FR')}</div>` : ''}
        </div>
      </div>
      <div id="minister-bio" style="color:var(--text-muted);font-size:11px;font-style:${loading ? 'normal' : 'italic'};margin-bottom:14px;line-height:1.6;">${loading ? 'Chargement de la fiche ministre...' : ''}</div>
      ${loading
        ? '<div style="color:var(--text-muted);font-size:11px;">Chargement des détails...</div>'
        : `
      <div style="display:flex;gap:2px;margin-bottom:12px;border-bottom:1px solid var(--border-color);padding-bottom:8px;" id="minister-tabs">
        <button data-tab="portefeuille" class="mtab active" style="background:rgba(255,255,255,0.08);border:none;color:var(--text-primary);cursor:pointer;padding:5px 10px;border-radius:4px;font-size:11px;">Portefeuille</button>
        <button data-tab="agenda" class="mtab" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;padding:5px 10px;border-radius:4px;font-size:11px;">Agenda</button>
        <button data-tab="contact" class="mtab" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;padding:5px 10px;border-radius:4px;font-size:11px;">Contact</button>
        <button data-tab="osint" class="mtab" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;padding:5px 10px;border-radius:4px;font-size:11px;">OSINT</button>
      </div>
      <div id="minister-tab-content"></div>

      <div id="minister-links" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:16px;padding-top:12px;border-top:1px solid var(--border-color);"></div>`}`;
  }

  private async _hydrateModal(
    modal: HTMLElement,
    hdrTitle: HTMLElement,
    body: HTMLElement,
    minister: Minister,
  ): Promise<void> {
    try {
      const profile = await getFullMinisterProfile(minister);
      if (!modal.isConnected) return;

      hdrTitle.textContent = profile.titreShort;
      body.innerHTML = this._buildModalBodyHtml(profile);
      this._setupTabs(modal, profile);
      this._renderLinks(modal, profile);
    } catch {
      if (!modal.isConnected) return;
      const bioEl = body.querySelector('#minister-bio') as HTMLElement | null;
      if (bioEl) {
        bioEl.textContent = 'Chargement de la fiche indisponible pour le moment.';
      }
    }
  }

  private _setupTabs(modal: HTMLElement, minister: MinisterEnriched): void {
    const tabs = modal.querySelectorAll('.mtab');
    const contentEl = modal.querySelector('#minister-tab-content') as HTMLElement;
    let activeTab = 'portefeuille';
    const renderOsintDatasets = (datasets: OpenDataDataset[]): void => {
      contentEl.innerHTML = datasets.length === 0
        ? '<div style="color:var(--text-muted);font-size:11px;">Aucun dataset open data pertinent trouvé</div>'
        : datasets.map(dataset => `
            <div style="padding:9px 0;border-bottom:1px solid var(--border-color);">
              <div style="color:var(--text-primary);font-size:11px;line-height:1.5;font-weight:600;">${esc(dataset.title ?? 'Dataset')}</div>
              <div style="color:var(--text-muted);font-size:10px;margin-top:4px;line-height:1.5;">
                ${dataset.organization ? `Source: ${esc(dataset.organization)}` : 'Source: data.gouv.fr'}
                ${dataset.lastUpdate ? ` · MAJ ${new Date(dataset.lastUpdate).toLocaleDateString('fr-FR')}` : ''}
                ${typeof dataset.resourceCount === 'number' ? ` · ${dataset.resourceCount} ressource(s)` : ''}
              </div>
              ${dataset.description ? `<div style="color:var(--text-muted);font-size:10px;margin-top:4px;line-height:1.5;">${esc(dataset.description)}</div>` : ''}
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                ${href(dataset.url) ? `<a href="${href(dataset.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:10px;">Fiche dataset ${fmIcon('external-link')}</a>` : ''}
                ${(dataset.resources ?? []).map(resource => href(resource.url) ? `<a href="${href(resource.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:10px;">${esc(resource.format ?? resource.type ?? 'Ressource')} ${fmIcon('external-link')}</a>` : '').join('')}
              </div>
            </div>`).join('');
    };
    const renderTab = (tabName: string) => {
      activeTab = tabName;
      tabs.forEach(t => {
        const btn = t as HTMLButtonElement;
        const isActive = btn.dataset['tab'] === tabName;
        btn.style.background = isActive ? 'rgba(255,255,255,0.08)' : 'transparent';
        btn.style.color = isActive ? 'var(--text-primary)' : 'var(--text-muted)';
      });
      if (tabName === 'portefeuille') {
        contentEl.innerHTML = `
          <div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">Domaines de comp\u00E9tence</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;">
            ${minister.portefeuilles.map(p => `<span style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:3px;padding:3px 8px;font-size:11px;color:var(--text-primary);">${esc(p)}</span>`).join('')}
          </div>`;
      } else if (tabName === 'agenda') {
        contentEl.innerHTML = '<div style="color:var(--text-muted);font-size:11px;">Chargement agenda...</div>';
        this._loadAgenda(contentEl, minister);
      } else if (tabName === 'contact') {
        const email = emailAddress(minister.officeEmail ?? minister.emailCabinet);
        const source = minister as { sourceLabel?: string; sourceUrl?: string; sourceUpdatedAt?: string };
        const sourceHref = href(source.sourceUrl);
        const handle = twitterHandle(minister.twitter);
        const contactRows = [
          email ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Email : </span><a href="mailto:${esc(email)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">${esc(email)}</a></div>` : '',
          minister.officePhone ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Téléphone : </span><span style="color:var(--text-primary);font-size:11px;">${esc(minister.officePhone)}</span></div>` : '',
          href(minister.siteMinistere) ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Site : </span><a href="${href(minister.siteMinistere)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">${esc(minister.siteMinistere)}</a></div>` : '',
          href(minister.agendaUrl) ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Agenda : </span><a href="${href(minister.agendaUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">Agenda officiel</a></div>` : '',
          href(minister.servicePublicUrl) ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Annuaire : </span><a href="${href(minister.servicePublicUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">Service-Public</a></div>` : '',
          (source.sourceLabel || sourceHref) ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Source : </span>${sourceHref ? `<a href="${sourceHref}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">${esc(source.sourceLabel ?? 'Source officielle')}</a>` : `<span style="color:var(--text-primary);font-size:11px;">${esc(source.sourceLabel)}</span>`}${source.sourceUpdatedAt ? `<span style="color:var(--text-muted);font-size:10px;"> · MAJ ${esc(new Date(source.sourceUpdatedAt).toLocaleDateString('fr-FR'))}</span>` : ''}</div>` : '',
          this._formatVerificationStatus(minister) ? `<div style="margin-bottom:8px;"><span style="color:var(--text-muted);font-size:10px;">Vérification : </span><span style="color:var(--text-primary);font-size:11px;">${esc(this._formatVerificationStatus(minister))}</span></div>` : '',
          handle ? `<div><span style="color:var(--text-muted);font-size:10px;">Twitter/X : </span><a href="https://twitter.com/${handle}" target="_blank" rel="noopener noreferrer" style="color:var(--text-primary);font-size:11px;">@${handle}</a></div>` : '',
        ].filter(Boolean);
        contentEl.innerHTML = contactRows.length > 0
          ? contactRows.join('')
          : '<div style="color:var(--text-muted);font-size:11px;">Pas d\'info de contact disponible</div>';
      } else if (tabName === 'osint') {
        if (minister.osintDatasets) {
          renderOsintDatasets(minister.osintDatasets);
          return;
        }
        contentEl.innerHTML = '<div style="color:var(--text-muted);font-size:11px;">Chargement open data...</div>';
        void fetchMinisterOpenData(minister).then((datasets) => {
          minister.osintDatasets = datasets;
          if (activeTab !== 'osint' || !modal.isConnected) return;
          renderOsintDatasets(datasets);
        }).catch(() => {
          if (activeTab !== 'osint' || !modal.isConnected) return;
          contentEl.innerHTML = '<div style="color:var(--text-muted);font-size:11px;">Open data indisponible pour le moment</div>';
        });
      }
    };
    tabs.forEach(t => {
      t.addEventListener('click', () => renderTab((t as HTMLButtonElement).dataset['tab'] ?? ''));
    });
    renderTab('portefeuille');
  }

  private async _loadAgenda(el: HTMLElement, minister: Minister): Promise<void> {
    const items = await fetchMinisterAgenda(minister);
    if (items.length === 0) { el.innerHTML = '<div style="color:var(--text-muted);font-size:11px;">Aucun agenda disponible</div>'; return; }
    el.innerHTML = items.map(item => `
      <div style="padding:8px 0;border-bottom:1px solid var(--border-color);">
        <div style="color:var(--text-primary);font-size:11px;line-height:1.5;">${esc(item.title)}</div>
        <div style="color:var(--text-muted);font-size:10px;margin-top:3px;">${esc(item.date)}${item.location ? ` · ${esc(item.location)}` : ''}</div>
        ${item.sourceLabel ? `<div style="color:var(--text-muted);font-size:10px;margin-top:2px;">${esc(item.sourceLabel)}</div>` : ''}
        ${href(item.url) ? `<a href="${href(item.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--text-muted);font-size:10px;">Voir ${fmIcon('external-link')}</a>` : ''}
      </div>`).join('');
  }

  private _renderLinks(modal: HTMLElement, minister: Minister): void {
    const linksEl = modal.querySelector('#minister-links') as HTMLElement | null;
    if (!linksEl) return;

    const addLinkButton = (label: string, url?: string) => {
      if (!url || !/^https?:\/\//i.test(url.trim())) return;
      const link = document.createElement('a');
      link.href = url.trim();
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.cssText = 'display:inline-flex;align-items:center;gap:4px;background:rgba(255,255,255,0.06);border:1px solid var(--border-color);border-radius:4px;padding:4px 8px;font-size:10px;color:var(--text-muted);text-decoration:none;';
      link.innerHTML = `${esc(label)} ${fmIcon('external-link')}`;
      linksEl.appendChild(link);
    };

    addLinkButton('Site officiel', minister.siteMinistere);
    addLinkButton('Fiche officielle', (minister as { sourceLabel?: string; sourceUrl?: string }).sourceLabel === 'info.gouv.fr' ? (minister as { sourceUrl?: string }).sourceUrl : undefined);
    addLinkButton('Service-Public', minister.servicePublicUrl);
    addLinkButton((minister as { appointmentLabel?: string }).appointmentLabel ?? 'JORF', minister.appointmentUrl);
    addLinkButton('Wikipedia', (minister as { wikipediaUrl?: string }).wikipediaUrl);
    addLinkButton('Wikidata', minister.wikidataId && /^Q\d{1,12}$/.test(minister.wikidataId) ? `https://www.wikidata.org/wiki/${minister.wikidataId}` : undefined);
    addLinkButton('X/Twitter', twitterHandle(minister.twitter) ? `https://twitter.com/${twitterHandle(minister.twitter)}` : undefined);
    minister.openDataLinks?.forEach((link) => addLinkButton(link.label, link.url));

    const photoUrl = (minister as { photoHd?: string }).photoHd ?? minister.photoUrl;
    if (photoUrl) {
      const photoEl = modal.querySelector('#minister-photo') as HTMLElement | null;
      if (photoEl) {
        const img = document.createElement('img');
        img.src = photoUrl;
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
        img.onerror = () => {
          img.remove();
          photoEl.textContent = `${minister.prenom[0]}${minister.nom[0]}`;
        };
        photoEl.innerHTML = '';
        photoEl.appendChild(img);
      }
    }
  }
  destroy(): void {
    this.containerEl.remove();
  }
}
