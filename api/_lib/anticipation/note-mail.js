// api/_lib/anticipation/note-mail.js : mise en forme de la note de 7 h pour l'envoi par mail (04/12/2026).
// Fonction pure : reçoit la note figée (même objet que /api/anticipation/note) et rend l'objet, le HTML et le texte brut.
// Aucun appel réseau ici. Tout texte venu de la note est échappé. Styles en ligne et tableaux : les messageries
// ignorent les feuilles de style. Une seule colonne : la note reste lisible sur téléphone et dans un volet étroit.
// Les scénarios identiques (même titre, même mot) sont regroupés par lieu, comme dans l'onglet Anticipation.
// Chaque scénario du jour est détaillé : ce qui le fonde, l'hypothèse, ce qu'il faut surveiller, ce qui l'infirmerait,
// ce qu'on ne sait pas et auprès de qui vérifier. Ce qui diffère d'un lieu à l'autre est écrit lieu par lieu.
import { WORDS, WORD_LABEL, WORD_RANGE } from './probability.js';
import { DEP_TO_REGION, DEPT_NAMES } from '../../_shared/departments.js';

const SITE = 'https://www.francemonitor.com';

/** Régions proposées à l'inscription (code Insee, nom). L'abonné en choisit une ou plusieurs, ou la France entière. */
export const REGION_NAMES = Object.freeze({
  '84': 'Auvergne-Rhône-Alpes', '27': 'Bourgogne-Franche-Comté', '53': 'Bretagne', '24': 'Centre-Val de Loire', '94': 'Corse',
  '44': 'Grand Est', '32': 'Hauts-de-France', '11': 'Île-de-France', '28': 'Normandie', '75': 'Nouvelle-Aquitaine',
  '76': 'Occitanie', '52': 'Pays de la Loire', '93': 'Provence-Alpes-Côte d’Azur',
  '01': 'Guadeloupe', '02': 'Martinique', '03': 'Guyane', '04': 'La Réunion', '06': 'Mayotte',
});

const STATUS_TEXT = Object.freeze({
  arrive: 'arrivé',
  pas_arrive: 'pas arrivé',
  indecidable: 'indécidable',
  expire: 'expiré',
  manque: 'crise manquée',
});

const esc = (/** @type {unknown} */ v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const wordText = (/** @type {any} */ s) => (s?.word ? (/** @type {Record<string, string>} */ (WORD_LABEL)[s.word] ?? String(s.word)) : 'n.d.');

/** Lieu d'un scénario : « National », nom du ou des départements, suivi de la commune quand il n'y en a qu'un. */
export function scenarioPlace(/** @type {any} */ s) {
  const dept = Array.isArray(s?.zone?.dept) ? s.zone.dept : [];
  if (dept.length === 0) return 'National';
  const names = dept.map((/** @type {string} */ c) => /** @type {Record<string, string>} */ (DEPT_NAMES)[c] ?? c).join(', ');
  const communes = Array.isArray(s?.zone?.communes) ? s.zone.communes : [];
  const commune = dept.length === 1 ? communes.find((/** @type {unknown} */ c) => typeof c === 'string' && c.trim() !== '' && !/^\d/.test(c) && c !== names) : undefined;
  return commune ? `${names} · ${commune}` : names;
}

const utcNoon = (/** @type {string} */ day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const dayMonth = (/** @type {string} */ day) => utcNoon(day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const longDay = (/** @type {string} */ day) => {
  const t = utcNoon(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const titleWithWord = (/** @type {any} */ s) => `${String(s.title).replace(/[.\s]+$/, '')} (${wordText(s)})`;
const rankOf = (/** @type {any} */ s) => /** @type {readonly string[]} */ (WORDS).indexOf(s?.word);

/**
 * Note restreinte aux régions choisies. Un scénario est gardé s'il est national (aucun département) ou s'il touche au moins un
 * département d'une région choisie. La phrase d'ouverture est refaite sur ce qui reste, avec la même règle que la note nationale.
 * Liste vide ou sans code connu : la note est rendue telle quelle (France entière).
 * @param {any} note
 * @param {string[]} regions Codes Insee de région.
 * @returns {{ note: any, regions: string[] }} `regions` : codes retenus, dans l'ordre demandé.
 */
export function noteForRegions(note, regions) {
  const wanted = [...new Set((Array.isArray(regions) ? regions : []).filter((r) => typeof r === 'string' && r in REGION_NAMES))];
  if (wanted.length === 0) return { note, regions: [] };
  const keep = (/** @type {any} */ s) => {
    const dept = Array.isArray(s?.zone?.dept) ? s.zone.dept : [];
    return dept.length === 0 || dept.some((/** @type {string} */ d) => wanted.includes(/** @type {Record<string, string>} */ (DEP_TO_REGION)[d]));
  };
  const today = (Array.isArray(note.today) ? note.today : []).filter(keep);
  const week = (Array.isArray(note.week) ? note.week : []).filter((/** @type {any} */ w) => keep(w.scenario));
  const topWeek = week.map((/** @type {any} */ w) => w.scenario).sort((/** @type {any} */ a, /** @type {any} */ b) => rankOf(b) - rankOf(a))[0];
  const parts = [];
  if (today[0]) parts.push(`Aujourd'hui : ${titleWithWord(today[0])}.`);
  if (topWeek) parts.push(`Cette semaine : ${titleWithWord(topWeek)}.`);
  return {
    regions: wanted,
    note: {
      ...note, today, week,
      bluf: [...(typeof note.blind === 'string' ? [note.blind] : []), ...parts].join(' ') || 'Aucun croisement détecté aujourd\'hui dans votre périmètre.',
      sinceYesterday: {
        opened: (Array.isArray(note?.sinceYesterday?.opened) ? note.sinceYesterday.opened : []).filter(keep),
        closed: (Array.isArray(note?.sinceYesterday?.closed) ? note.sinceYesterday.closed : []).filter(keep),
      },
    },
  };
}

const SANS = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const SERIF = "font-family:Georgia,'Times New Roman',Times,serif;";
const INK = '#14181f';
const SOFT = '#4a5361';
const RULE = '#dde1e7';
const PARIS = 'Europe/Paris';

/** Couleur de la pastille de chaque mot, lisible sur papier blanc (même ordre que l'échelle du site : gris, bleu, jaune, orange, rouge, magenta). */
const WORD_CHIP = Object.freeze({
  chance_infime: '#98a2b3', tres_peu_probable: '#667085', peu_probable: '#2563eb', possibilite_reelle: '#e0a100',
  probable: '#e8590c', tres_probable: '#d92d20', quasi_certain: '#a21caf',
});

const cap = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${n} ${n > 1 ? many : one}`;
const rangeOf = (/** @type {any} */ s) => (s?.word ? /** @type {Record<string, string>} */ (WORD_RANGE)[s.word] ?? '' : '');
const wordWithRange = (/** @type {any} */ s) => (rangeOf(s) ? `${cap(wordText(s))} (${rangeOf(s)})` : cap(wordText(s)));
const longDayOf = (/** @type {string} */ day) => cap(utcNoon(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
const strings = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim() !== '') : []);

const PARIS_PARTS = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function parisParts(/** @type {string} */ iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  /** @type {Record<string, string>} */
  const p = {};
  for (const part of PARIS_PARTS.formatToParts(new Date(t))) p[part.type] = part.value;
  return { day: `${p.year}-${p.month}-${p.day}`, hour: `${Number(p.hour)} h${p.minute === '00' ? '' : ` ${p.minute}`}` };
}

/** Fenêtre d'un scénario à l'heure de Paris : « de 14 h à 22 h », ou avec les jours quand elle en chevauche plusieurs. Vide si illisible. */
export function windowText(/** @type {any} */ s) {
  const from = parisParts(s?.window?.from), to = parisParts(s?.window?.to);
  if (!from || !to) return '';
  if (from.day === to.day) return `de ${from.hour} à ${to.hour}`;
  return `du ${dayMonth(from.day)} ${from.hour} au ${dayMonth(to.day)} ${to.hour}`;
}

const HYPOTHESIS = /^Hypothèse\s*:\s*/;
/** Champs détaillés d'un scénario, en listes de phrases. */
const FIELDS = Object.freeze({
  basis: (/** @type {any} */ s) => (Array.isArray(s?.chain) ? s.chain : []).map((/** @type {any} */ c) => String(c?.text ?? '')).filter((/** @type {string} */ t) => t !== '' && !HYPOTHESIS.test(t)),
  hypothesis: (/** @type {any} */ s) => (Array.isArray(s?.chain) ? s.chain : []).map((/** @type {any} */ c) => String(c?.text ?? '')).filter((/** @type {string} */ t) => HYPOTHESIS.test(t)).map((/** @type {string} */ t) => cap(t.replace(HYPOTHESIS, ''))),
  why: (/** @type {any} */ s) => (typeof s?.why === 'string' && s.why.trim() !== '' ? [cap(s.why)] : []),
  watch: (/** @type {any} */ s) => (Array.isArray(s?.bascules) ? s.bascules : []).filter((/** @type {any} */ b) => b?.state !== 'atteint' && b?.label).map((/** @type {any} */ b) => String(b.label)),
  reached: (/** @type {any} */ s) => (Array.isArray(s?.bascules) ? s.bascules : []).filter((/** @type {any} */ b) => b?.state === 'atteint' && b?.label).map((/** @type {any} */ b) => String(b.label)),
  disconfirmers: (/** @type {any} */ s) => strings(s?.disconfirmers),
  unknowns: (/** @type {any} */ s) => strings(s?.unknowns),
  verify: (/** @type {any} */ s) => strings(s?.verify),
  window: (/** @type {any} */ s) => (windowText(s) ? [windowText(s)] : []),
});

/**
 * Regroupe les scénarios identiques par lieu. `keyOf` dit ce qui rend deux scénarios identiques.
 * @param {any[]} list
 * @param {(s: any) => string} keyOf
 * @returns {Array<{ first: any, members: Array<{ place: string, s: any }>, places: string[] }>}
 */
function groupByPlace(list, keyOf) {
  /** @type {Map<string, { first: any, members: Array<{ place: string, s: any }>, places: string[] }>} */
  const groups = new Map();
  for (const s of list) {
    const key = keyOf(s);
    const place = scenarioPlace(s);
    const g = groups.get(key);
    if (!g) groups.set(key, { first: s, members: [{ place, s }], places: [place] });
    else {
      g.members.push({ place, s });
      if (!g.places.includes(place)) g.places.push(place);
    }
  }
  return [...groups.values()];
}

/**
 * Phrases d'un champ pour un groupe : ce qui vaut pour tous les lieux est écrit une fois, le reste est précédé du lieu.
 * @param {{ members: Array<{ place: string, s: any }> }} g
 * @param {(s: any) => string[]} field
 * @param {boolean} [commonOnly] Ne garder que ce qui vaut pour tous les lieux (l'hypothèse d'un groupe : le titre la dit déjà).
 */
function merged(g, field, commonOnly = false) {
  const per = g.members.map((m) => ({ place: m.place, items: field(m.s) }));
  if (per.length === 1) return per[0].items;
  const common = per[0].items.filter((item) => per.every((m) => m.items.includes(item)));
  /** @type {string[]} */
  const out = [...common];
  if (commonOnly) return out;
  for (const m of per) for (const item of m.items) if (!common.includes(item)) out.push(`${m.place} : ${item}`);
  return out;
}

const chip = (/** @type {any} */ word) => {
  const color = /** @type {Record<string, string>} */ (WORD_CHIP)[word] ?? '#98a2b3';
  return `<span style="color:${color};font-size:15px;line-height:1;">&#9632;</span>&nbsp;`;
};

const h2 = (/** @type {string} */ title, /** @type {string} */ count) => `<tr><td style="padding:34px 0 7px;border-bottom:2px solid ${INK};">`
  + `<span style="${SERIF}font-size:20px;font-weight:700;color:${INK};">${esc(title)}</span>`
  + (count ? `<span style="${SANS}font-size:14px;color:${SOFT};">  ${esc(count)}</span>` : '') + '</td></tr>';

const none = (/** @type {string} */ text) => `<tr><td style="${SANS}font-size:15px;line-height:1.5;color:${SOFT};padding:14px 0 0;">${esc(text)}</td></tr>`;
const sub = (/** @type {string} */ text) => `<tr><td style="${SANS}font-size:15px;font-weight:700;color:${INK};padding:20px 0 0;">${esc(text)}</td></tr>`;

/** Un détail : son intitulé, puis une phrase par ligne. Rien si la liste est vide. */
const detail = (/** @type {string} */ label, /** @type {string[]} */ items) => (items.length === 0 ? ''
  : `<p style="${SANS}font-size:13px;line-height:1.4;font-weight:700;color:${SOFT};margin:12px 0 2px;">${esc(label)}</p>`
  + items.map((i) => `<p style="${SANS}font-size:15px;line-height:1.5;color:${INK};margin:0;">${esc(i)}</p>`).join(''));

/**
 * Une entrée : titre, lieux et horaire, probabilité, puis le détail éventuel (HTML déjà échappé).
 * @param {{ title: string, meta: string, word?: any, prob: string, extra?: string, body?: string }} e `prob`, `extra` et `body` sont du HTML échappé.
 */
const entry = (e) => `<tr><td style="padding:18px 0;border-bottom:1px solid ${RULE};">`
  + `<p style="${SANS}font-size:17px;line-height:1.35;font-weight:700;color:${INK};margin:0;">${esc(e.title)}</p>`
  + `<p style="${SANS}font-size:15px;line-height:1.45;color:${SOFT};margin:3px 0 0;">${esc(e.meta)}</p>`
  + `<p style="${SANS}font-size:15px;line-height:1.45;color:${INK};margin:8px 0 0;">${e.word ? chip(e.word) : ''}${e.prob}${e.extra ?? ''}</p>`
  + (e.body ?? '') + '</td></tr>';

const joinMeta = (/** @type {string[]} */ parts) => parts.filter((p) => p !== '').join(' · ');
const whyHtml = (/** @type {string[]} */ why) => (why.length === 1 ? `<span style="color:${SOFT};"> · ${esc(why[0])}</span>` : '');
const resultOf = (/** @type {any} */ s) => /** @type {Record<string, string>} */ (STATUS_TEXT)[s.status] ?? String(s.status ?? '');

/** Constat de clôture, sans le résultat déjà écrit au-dessus (« Pas arrivé : les relevés… » devient « Les relevés… »). */
const outcomeOf = (/** @type {any} */ s) => {
  if (typeof s?.outcomeNote !== 'string' || s.outcomeNote.trim() === '') return [];
  const result = resultOf(s).toLowerCase();
  const note = s.outcomeNote.trim();
  const cut = note.toLowerCase().startsWith(`${result} :`) ? note.slice(result.length + 2).trim() : note;
  return cut ? [cap(cut)] : [];
};

/** Détail complet d'un groupe de scénarios (HTML). */
function detailHtml(/** @type {any} */ g) {
  const why = merged(g, FIELDS.why);
  return detail('Hypothèse', merged(g, FIELDS.hypothesis, true))
    + detail('Ce qui la fonde', merged(g, FIELDS.basis))
    + (why.length > 1 ? detail('Appui', why) : '')
    + detail('À surveiller', merged(g, FIELDS.watch))
    + detail('Déjà atteint', merged(g, FIELDS.reached))
    + detail('Ce qui l’infirmerait', merged(g, FIELDS.disconfirmers))
    + detail('Ce qu’on ne sait pas', merged(g, FIELDS.unknowns))
    + detail('À vérifier', merged(g, FIELDS.verify));
}

/** Détail complet d'un groupe de scénarios (texte brut, indenté). */
function detailText(/** @type {any} */ g) {
  const why = merged(g, FIELDS.why);
  /** @type {Array<[string, string[]]>} */
  const blocks = [
    ['Hypothèse', merged(g, FIELDS.hypothesis, true)], ['Ce qui la fonde', merged(g, FIELDS.basis)], ['Appui', why.length > 1 ? why : []],
    ['À surveiller', merged(g, FIELDS.watch)], ['Déjà atteint', merged(g, FIELDS.reached)], ['Ce qui l’infirmerait', merged(g, FIELDS.disconfirmers)],
    ['Ce qu’on ne sait pas', merged(g, FIELDS.unknowns)], ['À vérifier', merged(g, FIELDS.verify)],
  ];
  return blocks.filter(([, items]) => items.length > 0).flatMap(([label, items]) => [`  ${label} :`, ...items.map((i) => `    ${i}`)]);
}

const SCALE = /** @type {Array<keyof typeof WORD_LABEL>} */ (['chance_infime', 'tres_peu_probable', 'peu_probable', 'possibilite_reelle', 'probable', 'tres_probable', 'quasi_certain']);

/**
 * @param {any} fullNote Note figée du jour.
 * @param {{ unsubscribeUrl?: string, siteUrl?: string, regions?: string[] }} [opts] `unsubscribeUrl` : lien de désinscription propre au
 *   destinataire ; `regions` : codes Insee des régions choisies par l'abonné (absent ou vide : France entière).
 * @returns {{ subject: string, html: string, text: string }}
 */
export function renderNoteMail(fullNote, opts = {}) {
  const scoped = noteForRegions(fullNote, opts.regions ?? []);
  const note = scoped.note;
  const scope = scoped.regions.length ? scoped.regions.map((r) => /** @type {Record<string, string>} */ (REGION_NAMES)[r]).join(', ') : 'France entière';
  const scopeLine = scoped.regions.length ? `${scope}, et les scénarios nationaux` : scope;
  const site = (opts.siteUrl ?? SITE).replace(/\/+$/, '');
  const noteUrl = `${site}/anticipation/note?day=${encodeURIComponent(note.day)}`;
  const sameScenario = (/** @type {any} */ s) => `${s.title}|${s.word}`;
  const today = groupByPlace(Array.isArray(note.today) ? note.today : [], sameScenario);
  const week = Array.isArray(note.week) ? note.week : [];
  const opened = groupByPlace(Array.isArray(note?.sinceYesterday?.opened) ? note.sinceYesterday.opened : [], sameScenario);
  const closed = groupByPlace(Array.isArray(note?.sinceYesterday?.closed) ? note.sinceYesterday.closed : [], (s) => `${s.title}|${s.word}|${s.status}`);
  const degraded = strings(note.degraded);
  const subject = `Note d’anticipation du ${dayMonth(note.day)} · ${scoped.regions.length ? scope : 'France Monitor'}`;
  const unsub = opts.unsubscribeUrl;
  const frozen = parisParts(note.generatedAt);
  const dateLine = frozen ? `${longDay(note.day)}, note arrêtée à ${frozen.hour}` : longDay(note.day);
  const counts = `${plural(today.length, 'scénario', 'scénarios')} aujourd’hui, ${week.length} sur les sept prochains jours, ${opened.length} ${opened.length > 1 ? 'ouverts' : 'ouvert'} et ${closed.length} clos depuis hier.`;

  const todayRows = today.length === 0 ? none('Aucun scénario ouvert pour aujourd’hui.') : today.map((g) => {
    const why = merged(g, FIELDS.why);
    return entry({
      title: g.first.title, meta: joinMeta([g.places.join(', '), merged(g, FIELDS.window).length === 1 ? merged(g, FIELDS.window)[0] : '']),
      word: g.first.word, prob: `<b>${esc(wordWithRange(g.first))}</b>`, extra: whyHtml(why), body: detailHtml(g),
    });
  }).join('');
  const weekRows = week.length === 0 ? none('Aucun scénario ouvert pour les sept prochains jours.') : week.map((/** @type {any} */ w) => {
    const g = { members: [{ place: scenarioPlace(w.scenario), s: w.scenario }] };
    return entry({
      title: w.scenario.title, meta: joinMeta([longDayOf(w.day), scenarioPlace(w.scenario), windowText(w.scenario)]),
      word: w.scenario.word, prob: `<b>${esc(wordWithRange(w.scenario))}</b>`, extra: whyHtml(FIELDS.why(w.scenario)),
      body: detail('Hypothèse', merged(g, FIELDS.hypothesis)) + detail('Ce qui la fonde', merged(g, FIELDS.basis)) + detail('À surveiller', merged(g, FIELDS.watch)),
    });
  }).join('');
  const sinceRows = opened.length + closed.length === 0 ? none('Rien de nouveau depuis hier.') : [
    ...(opened.length ? [sub(plural(opened.length, 'scénario ouvert', 'scénarios ouverts'))] : []),
    ...opened.map((g) => entry({ title: g.first.title, meta: g.places.join(', '), word: g.first.word, prob: `<b>${esc(wordWithRange(g.first))}</b>` })),
    ...(closed.length ? [sub(plural(closed.length, 'scénario clos', 'scénarios clos'))] : []),
    ...closed.map((g) => entry({
      title: g.first.title, meta: g.places.join(', '),
      prob: `Résultat : <b>${esc(resultOf(g.first))}</b>${g.first.word ? ` <span style="color:${SOFT};">(annoncé : ${esc(wordText(g.first))})</span>` : ''}`,
      body: detail('Constat', merged(g, outcomeOf)),
    })),
  ].join('');

  const scaleHtml = SCALE.map((w) => `<span style="white-space:nowrap;">${chip(w)}${esc(cap(WORD_LABEL[w]))} ${esc(WORD_RANGE[w])}</span>`).join(' &nbsp;&nbsp; ');

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body bgcolor="#f1f3f6" style="margin:0;padding:0;background:#f1f3f6;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f1f3f6;mso-hide:all;">${esc(note.bluf)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f3f6" style="background:#f1f3f6;"><tr><td align="center" style="padding:20px 10px;">
<!--[if mso]><table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:640px;background:#ffffff;border:1px solid ${RULE};"><tr><td align="left" style="padding:26px 30px 30px;text-align:left;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
<tr><td style="${SANS}font-size:15px;font-weight:700;color:${INK};padding:0 0 12px;border-bottom:1px solid ${RULE};">France Monitor<span style="font-weight:400;color:${SOFT};">  ·  Note d’anticipation, version bêta</span></td></tr>
<tr><td style="padding:24px 0 0;"><h1 style="${SERIF}font-size:28px;line-height:1.2;font-weight:700;color:${INK};margin:0;">Note d’anticipation du ${esc(dayMonth(note.day))}</h1>
<p style="${SANS}font-size:15px;line-height:1.5;color:${SOFT};margin:8px 0 0;">${esc(dateLine)}<br>Périmètre : ${esc(scopeLine)}</p></td></tr>
<tr><td style="padding:20px 0 0;"><p style="${SERIF}font-size:19px;line-height:1.5;color:${INK};margin:0;">${esc(note.bluf)}</p>
<p style="${SANS}font-size:15px;line-height:1.5;color:${SOFT};margin:10px 0 0;">${esc(cap(counts))}</p></td></tr>
${h2('Aujourd’hui', today.length ? plural(today.length, 'scénario', 'scénarios') : '')}${todayRows}
${h2('Les 7 prochains jours', week.length ? plural(week.length, 'scénario', 'scénarios') : '')}${weekRows}
${h2('Depuis hier', '')}${sinceRows}
<tr><td style="padding:28px 0 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${INK}" style="background:${INK};border-radius:4px;padding:12px 18px;"><a href="${esc(noteUrl)}" style="${SANS}font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Ouvrir la note en ligne avec ses sources</a></td></tr></table></td></tr>
${degraded.length ? `<tr><td style="${SANS}font-size:14px;line-height:1.5;color:${SOFT};padding:18px 0 0;">Sources non lues au moment de la note : ${degraded.map(esc).join(', ')}.</td></tr>` : ''}
${h2('Lire les probabilités', '')}
<tr><td style="${SANS}font-size:14px;line-height:1.6;color:${INK};padding:14px 0 0;">${scaleHtml}</td></tr>
<tr><td style="${SANS}font-size:14px;line-height:1.55;color:${SOFT};padding:10px 0 0;">Chaque mot correspond à une fourchette, sur l’échelle utilisée par les services de renseignement. Ce sont des hypothèses à vérifier, pas des prévisions officielles. <a href="${esc(site)}/methodology.html#anticipation" style="color:${INK};">Méthode et bilan publics</a>.</td></tr>
<tr><td style="${SANS}font-size:14px;line-height:1.55;color:${SOFT};padding:24px 0 0;"><div style="border-top:1px solid ${RULE};padding-top:16px;">Vous recevez ce message parce que vous êtes inscrit à la note de 7 h de France Monitor (${esc(scope)}).${unsub ? ` <a href="${esc(unsub)}" style="color:${INK};">Se désinscrire</a>.` : ''}</div></td></tr>
</table>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;

  const lines = [
    `FRANCE MONITOR · NOTE D’ANTICIPATION DU ${dayMonth(note.day).toUpperCase()}`, dateLine, `Périmètre : ${scopeLine}`, '',
    note.bluf, cap(counts), '',
    'AUJOURD’HUI',
    ...(today.length ? today.flatMap((g) => {
      const why = merged(g, FIELDS.why), win = merged(g, FIELDS.window);
      return ['', `- ${g.first.title}`, `  ${joinMeta([g.places.join(', '), win.length === 1 ? win[0] : ''])}`,
        `  ${wordWithRange(g.first)}${why.length === 1 ? ` · ${why[0]}` : ''}`, ...detailText(g)];
    }) : ['Aucun scénario ouvert pour aujourd’hui.']), '',
    'LES 7 PROCHAINS JOURS',
    ...(week.length ? week.flatMap((/** @type {any} */ w) => {
      const why = FIELDS.why(w.scenario), hyp = FIELDS.hypothesis(w.scenario);
      return ['', `- ${w.scenario.title}`, `  ${joinMeta([longDayOf(w.day), scenarioPlace(w.scenario), windowText(w.scenario)])}`,
        `  ${wordWithRange(w.scenario)}${why.length === 1 ? ` · ${why[0]}` : ''}`, ...(hyp.length ? ['  Hypothèse :', ...hyp.map((h) => `    ${h}`)] : [])];
    }) : ['Aucun scénario ouvert pour les sept prochains jours.']), '',
    'DEPUIS HIER',
    ...(opened.length + closed.length ? [
      ...opened.flatMap((g) => [`- Ouvert : ${g.first.title}`, `  ${g.places.join(', ')}`, `  ${wordWithRange(g.first)}`]),
      ...closed.flatMap((g) => [`- Clos : ${g.first.title}`, `  ${g.places.join(', ')}`, `  Résultat : ${resultOf(g.first)}${g.first.word ? ` (annoncé : ${wordText(g.first)})` : ''}`]),
    ] : ['Rien de nouveau depuis hier.']), '',
    `Note en ligne avec ses sources : ${noteUrl}`,
    ...(degraded.length ? [`Sources non lues au moment de la note : ${degraded.join(', ')}.`] : []),
    `Échelle : ${SCALE.map((w) => `${WORD_LABEL[w]} ${WORD_RANGE[w]}`).join(' ; ')}.`,
    'Hypothèses à vérifier, pas des prévisions officielles.',
    ...(unsub ? ['', `Se désinscrire : ${unsub}`] : []),
  ];
  return { subject, html, text: lines.join('\n') };
}
