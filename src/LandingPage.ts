import { animateLanding } from './landing-motion.ts';
import { getCurrentLanguage, onLanguageChange, setLanguage, t } from './services/i18n.ts';

// Dimensions intrinsèques des grandes variantes de public/landing/ (23/12/2026) : elles réservent la place avant le chargement (pas de saut de page).
const IMAGES = {
  'mes-lieux': { widths: [540, 1080], width: 1080, height: 955 },
  calendrier: { widths: [540, 1080], width: 1080, height: 1177 },
  energie: { widths: [540, 1080], width: 834, height: 480 },
  carte: { widths: [720, 1440], width: 1440, height: 883 },
} as const;

interface LandingPictureOptions {
  /** Capture de public/landing/. */
  name: keyof typeof IMAGES;
  alt: string;
  /** Attribut sizes du <picture>, ajusté au conteneur réel dans la mise en page. */
  sizes: string;
  /**
   * Image visible dès le premier rendu (ex: le hero) : pas de lazy-loading,
   * priorité de récupération haute. Sinon : loading="lazy" + decoding="async".
   */
  priority?: boolean;
}

/** Construit un <picture> AVIF/WebP en deux largeurs pour une capture de la landing. */
function landingPicture({ name, alt, sizes, priority = false }: LandingPictureOptions): string {
  const loadingAttrs = priority
    ? 'fetchpriority="high" decoding="async"'
    : 'loading="lazy" decoding="async"';
  const { widths: [small, large], width, height } = IMAGES[name];
  const srcset = (ext: string): string => `/landing/${name}-${small}w.${ext} ${small}w, /landing/${name}-${large}w.${ext} ${width}w`;
  return `
    <picture>
      <source
        type="image/avif"
        srcset="${srcset('avif')}"
        sizes="${sizes}"
      />
      <source
        type="image/webp"
        srcset="${srcset('webp')}"
        sizes="${sizes}"
      />
      <img
        src="/landing/${name}-${large}w.webp"
        width="${width}"
        height="${height}"
        alt="${alt}"
        ${loadingAttrs}
      />
    </picture>
  `;
}

function setLandingMeta(): void {
  document.title = t('landing.metaTitle');

  const description = document.querySelector('meta[name="description"]');
  if (description) {
    description.setAttribute('content', t('landing.metaDescription'));
  }

  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) {
    ogTitle.setAttribute('content', t('landing.metaTitle'));
  }

  const ogDescription = document.querySelector('meta[property="og:description"]');
  if (ogDescription) {
    ogDescription.setAttribute('content', t('landing.metaDescription'));
  }

  const twitterTitle = document.querySelector('meta[name="twitter:title"]');
  if (twitterTitle) {
    twitterTitle.setAttribute('content', t('landing.metaTitle'));
  }

  const twitterDescription = document.querySelector('meta[name="twitter:description"]');
  if (twitterDescription) {
    twitterDescription.setAttribute('content', t('landing.metaDescription'));
  }
}

let isLandingSubscribed = false;

/** Flèche des boutons « carte » (03/11/2026) : SVG au trait, même épaisseur que les icônes de l'application. */
const ARROW = '<svg class="landing-button__arrow" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">'
  + '<path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Un exemple : la question que se pose le visiteur, la réponse, la capture qui la montre. */
function example(key: 'calendar' | 'energy' | 'map', name: keyof typeof IMAGES): string {
  return `<article class="landing-example${key === 'map' ? ' landing-example--wide' : ''}">
      <div class="landing-example__copy">
        <h3>${t(`landing.${key}.title`)}</h3>
        <p>${t(`landing.${key}.body`)}</p>
        <p class="landing-example__point">${t(`landing.${key}.point`)}</p>
      </div>
      <div class="landing-example__media">${landingPicture({ name, alt: t(`landing.${key}.alt`), sizes: key === 'map' ? '(max-width: 1120px) 100vw, 860px' : '(max-width: 1120px) 100vw, 540px' })}</div>
    </article>`;
}

const TOPICS = ['environment', 'transport', 'energy', 'outages', 'health', 'security', 'forecast'] as const;
const LIMITS = ['attack', 'official', 'errors'] as const;

export function renderLandingPage(container: HTMLElement): void {
  document.documentElement.classList.add('fm-landing-mode');
  document.body.classList.add('fm-landing-mode');
  setLandingMeta();

  const language = getCurrentLanguage();
  container.innerHTML = `
    <div class="landing-shell">
      <div class="landing-backdrop"></div>
      <header class="landing-header">
        <a class="landing-brand" href="/" aria-label="France Monitor">
          <img class="landing-brand__logo" src="/icon.svg" alt="" />
          <span class="landing-brand__text">
            <span class="landing-brand__france">France</span><span class="landing-brand__monitor">Monitor</span>
          </span>
        </a>
        <nav class="landing-nav" aria-label="${t('landing.navAria')}">
          <a href="#exemples">${t('landing.nav.examples')}</a>
          <a href="#suivi">${t('landing.nav.topics')}</a>
          <a href="#limites">${t('landing.nav.limits')}</a>
          <a href="/sources-quality">${t('landing.nav.sources')}</a>
          <a href="/anticipation/note">${t('landing.nav.note')}</a>
        </nav>
        <div style="display:flex;align-items:center;gap:12px;">
          <div class="header-language-toggle" role="group" aria-label="${t('app.languageSwitcher')}">
            <button class="header-language-toggle__btn ${language === 'fr' ? 'is-active' : ''}" type="button" data-language="fr">FR</button>
            <button class="header-language-toggle__btn ${language === 'en' ? 'is-active' : ''}" type="button" data-language="en">EN</button>
          </div>
          <a class="landing-button landing-button--primary landing-button--compact" href="/?view=app#live">${t('landing.openMap')}${ARROW}</a>
        </div>
      </header>

      <main class="landing-main">
        <section class="landing-hero">
          <div class="landing-hero__copy">
            <h1>${t('landing.heroTitle')}</h1>
            <p class="landing-lead">${t('landing.heroLead')}</p>
            <div class="landing-actions">
              <a class="landing-button landing-button--primary landing-button--hero" href="/?view=app#live">${t('landing.enterDashboard')}${ARROW}</a>
              <a class="landing-button landing-button--ghost" href="#exemples">${t('landing.seeExamples')}</a>
            </div>
            <p class="landing-access">${t('landing.access')}</p>
          </div>
          <figure class="landing-hero__visual">
            <a class="landing-hero-card landing-hero-card--link" href="/?view=app#live" aria-label="${t('landing.enterDashboard')}">
              <span class="landing-hero-card__go" aria-hidden="true">${t('landing.enterDashboard')}${ARROW}</span>
              ${landingPicture({ name: 'mes-lieux', alt: t('landing.heroAlt'), sizes: '(max-width: 1120px) 100vw, 600px', priority: true })}
            </a>
            <figcaption>${t('landing.heroCaption')}</figcaption>
          </figure>
        </section>

        <section class="landing-section" id="exemples">
          <div class="landing-section__heading">
            <h2>${t('landing.examplesTitle')}</h2>
            <p>${t('landing.examplesBody')}</p>
          </div>
          <div class="landing-examples">
            ${example('calendar', 'calendrier')}
            ${example('energy', 'energie')}
            ${example('map', 'carte')}
          </div>
        </section>

        <section class="landing-section" id="suivi">
          <div class="landing-section__heading"><h2>${t('landing.topicsTitle')}</h2></div>
          <dl class="landing-topics">
            ${TOPICS.map((k) => `<div><dt>${t(`landing.topics.${k}.title`)}</dt><dd>${t(`landing.topics.${k}.body`)}</dd></div>`).join('')}
          </dl>
        </section>

        <section class="landing-section" id="limites">
          <div class="landing-section__heading"><h2>${t('landing.limitsTitle')}</h2></div>
          <ul class="landing-limits">
            ${LIMITS.map((k) => `<li>${t(`landing.limits.${k}`)}${k === 'errors' ? ` <a href="/anticipation/bilan">${t('landing.limitsLink')}</a>` : ''}</li>`).join('')}
          </ul>
        </section>

        <section class="landing-cta">
          <div>
            <h2>${t('landing.ctaTitle')}</h2>
            <p>${t('landing.ctaBody')}</p>
          </div>
          <a class="landing-button landing-button--primary landing-button--hero" href="/?view=app#live">${t('landing.openApp')}${ARROW}</a>
        </section>
      </main>
      <a class="landing-sticky-cta landing-button landing-button--primary" href="/?view=app#live">${t('landing.enterDashboard')}${ARROW}</a>
    </div>
  `;

  // Mobile : la barre « Ouvrir la carte » n'apparaît qu'une fois le bouton du haut sorti de l'écran (sinon, deux boutons l'un sur l'autre).
  const heroCta = container.querySelector<HTMLElement>('.landing-actions .landing-button--primary');
  const sticky = container.querySelector<HTMLElement>('.landing-sticky-cta');
  if (heroCta && sticky && typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver(([entry]) => sticky.classList.toggle('is-visible', entry ? !entry.isIntersecting : false)).observe(heroCta);
  }

  container.querySelectorAll<HTMLButtonElement>('[data-language]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextLanguage = button.dataset.language;
      if (nextLanguage === 'fr' || nextLanguage === 'en') {
        void setLanguage(nextLanguage);
      }
    });
  });

  animateLanding(container);

  if (!isLandingSubscribed) {
    isLandingSubscribed = true;
    onLanguageChange(() => renderLandingPage(container));
  }
}
