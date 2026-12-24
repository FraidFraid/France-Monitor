// api/_lib/anticipation/outlook.js : perspectives à 7 jours, par département et par jour (23/12/2026). Rassemble ce que les émetteurs
// annoncent eux-mêmes (météo, crues, forêts, air, pollens, routes, trains, électricité, rassemblements, matchs), attribué et daté.
// Un niveau est celui de la source, ou null (annonce sans niveau). Seule probabilité : `odds`, fréquence comptée dans l'archive. `coverage` dit jusqu'à quel jour chaque
// source voit : au-delà, l'absence de facteur ne veut rien dire et n'est jamais présentée comme un calme.
import { parisDay } from '../../../src/services/paris-day.js';
import { DEP_TO_REGION, DEPT_NAMES } from '../../_shared/departments.js';
import { PHENOMENON_WORD } from '../../_shared/phenomenon-word.js';
import { departementAt } from '../geo-fr.js';
import { sitesAtRisk } from './impacts.js';
import { REGION_NAMES } from './note-mail.js';
import { parisHour } from './note.js';
import { usualFor, vigilanceOdds } from './vigilance-odds.js';
import { weatherChance } from './weather-odds.js';

/** @typedef {'meteo'|'crues'|'forets'|'air'|'pollens'|'routes'|'trains'|'electricite'|'rassemblements'|'evenements'} Domain */
/** @typedef {'jaune'|'orange'|'rouge'} Level */
/**
 * @typedef {object} Factor
 * @property {string} id
 * @property {Domain} domain
 * @property {string[]} dept Vide : national.
 * @property {string[]} days Jours de Paris concernés, dans l'horizon.
 * @property {Level|null} level Niveau publié par la source.
 * @property {string} title
 * @property {string|null} detail
 * @property {string} source
 * @property {number[][][]} [geo] Lignes [lon, lat] : tronçon de cours d'eau, ou point d'une coupure de route.
 * @property {{ same: number, above: number|null, days: number, since: string }} [odds] Vigilance de demain : ce qu'est devenue, dans l'archive, la même annonce.
 * @property {{ yellow: number, orange: number|null, days: number, since: string }} [chance] Météo de J+2 à J+6 : aucune vigilance publiée, chances (%) comptées dans l'archive. Ni case ni cumul.
 * @property {true} [wide] Annonce régionale : montrée, mais elle ne crée ni case ni cumul (le lieu exact dans la région est inconnu).
 * @property {true} [standing] En place depuis plus de 30 jours : contexte connu, ni case ni cumul.
 */
/** @typedef {{ domain: Domain, source: string, read: boolean, until: string|null }} Coverage */

export const HORIZON_DAYS = 7;
const DAY_MS = 86_400_000;
/** Au-delà, une coupure est installée : elle n'annonce plus rien. */
const STANDING_MS = 30 * DAY_MS;
const NB = '\u00a0';
const LEVELS = /** @type {const} */ ({ 2: 'jaune', 3: 'orange', 4: 'rouge' });
const RANK = { rouge: 3, orange: 2, jaune: 1 };
const rankOf = (/** @type {Level|null} */ l) => (l ? RANK[l] : 0);
const list = (/** @type {any} */ v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const ms = (/** @type {unknown} */ v) => (typeof v === 'string' ? Date.parse(v) : NaN);

/** Les `n` jours de Paris à partir de `now` (midi : juste aussi aux changements d'heure). */
export function horizon(/** @type {number} */ now, n = HORIZON_DAYS) {
  const noon = Date.parse(`${parisDay(now)}T11:00:00Z`);
  return Array.from({ length: n }, (_, i) => parisDay(noon + i * DAY_MS));
}
/** Jours de l'horizon touchés par [from, to). */
const daysIn = (/** @type {string[]} */ days, /** @type {number} */ from, /** @type {number} */ to) => {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return [];
  const a = parisDay(from), b = parisDay(Math.max(from, to - 1));
  return days.filter((d) => d >= a && d <= b);
};

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const M = MONTHS.join('|');
/**
 * Jours nommés par un titre (« du 14 au 18 décembre 2026 et du 04 au 15 janvier », « week-end des 16 et 17 janvier », « le 5 mai ») :
 * intervalles [de, à] en AAAA-MM-JJ. La SNCF date la publication d'une information, pas les travaux : seul le titre dit quand.
 * @param {string} title
 * @param {number} now
 * @returns {Array<[string, string]>}
 */
export function datesInTitle(title, now) {
  const t = String(title ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b1er\b/g, '1');
  /** Année écrite, sinon celle qui rapproche le plus la date d'aujourd'hui. */
  const iso = (/** @type {string} */ d, /** @type {string} */ m, /** @type {string|undefined} */ y) => {
    const month = MONTHS.indexOf(m), base = new Date(now).getUTCFullYear();
    const years = y ? [Number(y)] : [base - 1, base, base + 1];
    const best = years.map((yy) => Date.UTC(yy, month, Number(d), 12)).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
    return new Date(best).getUTCMonth() === month ? new Date(best).toISOString().slice(0, 10) : null;
  };
  /** @type {Array<[string, string]>} */
  const out = [];
  const add = (/** @type {string|null} */ a, /** @type {string|null} */ b) => { if (a && b && a <= b) out.push([a, b]); };
  const rest = t.replace(new RegExp(`\\b(?:du|des)\\s+(\\d{1,2})(?:\\s+(${M}))?(?:\\s+(20\\d\\d))?\\s+(?:au|et)\\s+(\\d{1,2})\\s+(${M})(?:\\s+(20\\d\\d))?`, 'g'),
    (_, d1, m1, y1, d2, m2, y2) => {
      const end = iso(d2, m2, y2);
      let start = iso(d1, m1 ?? m2, y1 ?? (m1 ? undefined : end?.slice(0, 4)));
      if (start && end && start > end) start = iso(d1, m1 ?? m2, String(Number(end.slice(0, 4)) - 1)); // du 28 décembre au 3 janvier
      add(start, end);
      return ' ';
    });
  for (const m of rest.matchAll(new RegExp(`\\ble\\s+(?:[a-z]+\\s+)?(\\d{1,2})\\s+(${M})(?:\\s+(20\\d\\d))?`, 'g'))) { const d = iso(m[1], m[2], m[3]); add(d, d); }
  return out;
}

/** @param {any} v @param {string[]} days @param {number} now @returns {Factor[]} */
function meteo(v, days, now) {
  const slot = parisHour(now) < 16 ? 'matin' : 'soir';
  /** @type {Factor[]} */
  const out = [];
  for (const p of list(v?.periods)) for (const d of list(p.departments)) for (const ph of list(d.phenomena)) {
    const word = PHENOMENON_WORD[/** @type {keyof typeof PHENOMENON_WORD} */ (ph.id)];
    if (!word || !DEPT_NAMES[/** @type {keyof typeof DEPT_NAMES} */ (d.code)]) continue;
    /** Plus haut niveau par jour : une période de Météo-France couvre un jour, ses créneaux disent lesquels. @type {Map<string, number>} */
    const byDay = new Map();
    for (const s of list(ph.slots)) for (const day of s.color >= 2 ? daysIn(days, ms(s.from), ms(s.to)) : []) byDay.set(day, Math.max(byDay.get(day) ?? 0, s.color));
    for (const [day, color] of byDay) {
      const level = LEVELS[/** @type {2|3|4} */ (Math.min(color, 4))];
      const odds = day === days[1] ? vigilanceOdds(ph.id, Math.min(color, 4), slot) : null;
      out.push({ id: `meteo:${d.code}:${ph.id}:${day}`, domain: 'meteo', dept: [d.code], days: [day], level, title: `Vigilance ${level} ${word}`, detail: null, source: 'Météo-France', ...(odds ? { odds } : {}) });
    }
  }
  return out;
}

/** Sous ce seuil, une chance n'est pas montrée : presque tous les jours d'hiver en ont une petite. */
const MIN_CHANCE = 30;
/** Vent, pluie, canicule au-delà de ce qu'annonce Météo-France. @param {any} ahead @param {string[]} days @param {string|null} until Dernier jour de vigilance. @returns {Factor[]} */
function tendances(ahead, days, until) {
  return days.flatMap((day, i) => (i < 2 || (until !== null && day <= until) ? [] : Object.entries(ahead?.depts ?? {}).flatMap(([dept, byDay]) => (byDay?.[day] ? /** @type {const} */ ([1, 2, 6]) : []).flatMap((ph) => {
    const chance = weatherChance(ph, dept, day, i, byDay[day]);
    if (!chance || chance.yellow < MIN_CHANCE) return [];
    const times = (/** @type {number} */ p) => (p > 99 ? 'plus de 99' : p < 1 ? "moins d'1" : String(Math.round(p)));
    const word = PHENOMENON_WORD[/** @type {keyof typeof PHENOMENON_WORD} */ (String(ph))];
    return [{
      id: `tendance:${dept}:${ph}:${day}`, domain: /** @type {const} */ ('meteo'), dept: [dept], days: [day], level: null, chance,
      title: `Vigilance ${word} possible : jaune ou plus ${times(chance.yellow)}${NB}fois sur 100`,
      detail: `${chance.orange === null ? '' : `orange ou plus ${times(chance.orange)}${NB}fois sur 100, `}${chance.days}${NB}jours comparables depuis ${chance.since}`,
      source: "calcul d'après Open-Meteo et l'archive de Météo-France",
    }];
  }))));
}

/** Tracé d'un tronçon : une ligne ou plusieurs. @param {any} path @returns {number[][][]} */
const lines = (path) => (Array.isArray(path) ? (typeof path[0]?.[0] === 'number' ? [path] : path) : []).filter((/** @type {any} */ l) => Array.isArray(l) && l.length > 0);

/** @param {any} f @param {string[]} days @param {number} now @returns {Factor[]} */
function crues(f, days, now) {
  return list(f?.sections).flatMap((sec) => {
    const level = LEVELS[/** @type {2|3|4} */ (sec.level)] ?? null;
    if (!level) return [];
    const stations = list(sec.stations).map((st) => ({ st, dept: departementAt(st.lat, st.lon) })).filter((x) => x.dept);
    const dept = [...new Set(stations.map((x) => /** @type {string} */ (x.dept)))];
    if (!dept.length) return [];
    // Vigicrues qualifie les 24 h à venir ; au-delà, les jours où une hauteur est prévue à une station du tronçon.
    const points = stations.flatMap((x) => list(x.st.forecast?.points));
    const hit = new Set([...daysIn(days, now, now + DAY_MS), ...points.map((p) => parisDay(ms(p.at))).filter((d) => days.includes(d))]);
    const top = stations.flatMap((x) => list(x.st.forecast?.points).map((p) => ({ name: x.st.name, now: x.st.heightM, ...p }))).filter((p) => typeof p.mean === 'number').sort((a, b) => b.mean - a.mean)[0];
    // Vigicrues ne rend parfois qu'un code de tronçon (« DO22 ») : les communes des stations disent où.
    const towns = [...new Set(stations.map((x) => String(x.st.name ?? '').replace(/\s*\[.*$/, '').trim()).filter(Boolean))].slice(0, 3);
    const place = /^[A-Z]{2}\d+$/.test(String(sec.name)) && towns.length ? `secteur de ${towns.join(', ')}` : sec.name;
    const detail = top ? `pic prévu ${top.mean.toFixed(2).replace('.', ',')}${NB}m à ${top.name} le ${parisDay(ms(top.at)).slice(8)}/${parisDay(ms(top.at)).slice(5, 7)}` : null;
    return [{ id: `crues:${sec.id}`, domain: /** @type {const} */ ('crues'), dept, days: days.filter((d) => hit.has(d)), level, title: `Vigilance crues ${level} : ${place}`, detail, source: 'Vigicrues', geo: lines(sec.path) }];
  });
}

/** Danger de feu (Météo des forêts) : 3 élevé, 4 très élevé. @param {any} fd @param {string[]} days @returns {Factor[]} */
function forets(fd, days) {
  if (!fd || fd.season === 'hors-saison') return [];
  return list(fd.departments).flatMap((d) => /** @type {const} */ (['j1', 'j2']).filter((k) => d[k] >= 3 && days.includes(fd[`${k}Date`])).map((k) => ({
    id: `forets:${d.dept}:${fd[`${k}Date`]}`, domain: /** @type {const} */ ('forets'), dept: [d.dept], days: [fd[`${k}Date`]], level: d[k] === 4 ? /** @type {const} */ ('rouge') : /** @type {const} */ ('orange'),
    title: `Danger de feu ${d[k] === 4 ? 'très élevé' : 'élevé'}`, detail: null, source: 'Météo-France, météo des forêts',
  })));
}

/** @param {any} air @param {string[]} days @returns {Factor[]} */
function pollution(air, days) {
  return list(air?.episodes).filter((e) => (e.state === 'information' || e.state === 'alerte') && days.includes(e.date) && DEPT_NAMES[/** @type {keyof typeof DEPT_NAMES} */ (e.zoneCode)]).map((e) => ({
    id: `air:${e.zoneCode}:${e.pollutantCode}:${e.date}`, domain: /** @type {const} */ ('air'), dept: [e.zoneCode], days: [e.date], level: e.state === 'alerte' ? /** @type {const} */ ('rouge') : /** @type {const} */ ('orange'),
    title: `Épisode de pollution : ${e.pollutant}`, detail: `seuil ${e.state === 'alerte' ? "d'alerte" : "d'information"}`, source: 'Atmo France',
  }));
}

/** @param {any} pollen @param {string[]} days @returns {Factor[]} */
function pollens(pollen, days) {
  return list(pollen?.departments).flatMap((d) => list(d.days).filter((x) => days.includes(x.date) && (x.alerte === true || (x.communes > 0 && x.high / x.communes >= 0.5))).map((x) => ({
    id: `pollens:${d.code}:${x.date}`, domain: /** @type {const} */ ('pollens'), dept: [d.code], days: [x.date], level: /** @type {const} */ ('jaune'), title: 'Risque pollen élevé', detail: null, source: 'Atmo France',
  })));
}

/** Coupures de route publiées (hors cols fermés pour l'hiver, connus d'avance). @param {any} road @param {string[]} days @param {number} now @returns {Factor[]} */
function routes(road, days, now) {
  return [...list(road?.events), ...list(road?.longTerm)].flatMap((e) => {
    if ((e.kind !== 'closure' && e.kind !== 'obstruction') || e.subtype === 'closedPermanentlyForTheWinter' || typeof e.lat !== 'number') return [];
    // Sans fin publiée ou finissant aujourd'hui : c'est du présent, pas une perspective.
    if (!(ms(e.end) > now) || parisDay(ms(e.end)) <= days[0]) return [];
    const dept = departementAt(e.lat, e.lon);
    const hit = daysIn(days, Math.max(now, ms(e.start) || now), ms(e.end));
    return dept && hit.length ? [{ id: `routes:${e.id}`, domain: /** @type {const} */ ('routes'), dept: [dept], days: hit, level: null, title: `${e.label ?? 'Coupure'} : ${[e.road, e.place].filter(Boolean).join(', ')}`, detail: `jusqu'au ${parisDay(ms(e.end)).split('-').reverse().join('/')}`, source: e.dir ?? 'Bison Futé', geo: [[[e.lon, e.lat]]], ...(now - ms(e.start) > STANDING_MS ? { standing: /** @type {const} */ (true) } : {}) }] : [];
  });
}

const fold = (/** @type {string} */ s) => s.replace(/[’']/g, "'").toLowerCase();
const REGION_DEPTS = Object.fromEntries(Object.entries(REGION_NAMES).map(([code, name]) => [fold(name), Object.keys(DEP_TO_REGION).filter((d) => DEP_TO_REGION[/** @type {keyof typeof DEP_TO_REGION} */ (d)] === code)]));

/** Trains touchés dans une région et un jour, à partir desquels la grève est annoncée. */
const STRIKE_MIN_TRAINS = 5;

/** Travaux et pannes SNCF : placés seulement quand le titre nomme les jours ; sinon rendus à part, sans date. @param {any} rail @param {string[]} days @param {number} now */
function trains(rail, days, now) {
  /** @type {Factor[]} */
  const factors = [];
  /** @type {Array<{ scope: string, title: string, trains: number, source: string }>} */
  const undated = [];
  // Grèves en cours : un avis par train, réunis par région (la SNCF ne donne pas plus précis). Un ou deux trains ne font pas une grève.
  /** @type {Map<string, any[]>} */
  const strikes = new Map();
  for (const s of list(rail?.situations)) if (/mouvement social|\bgr[eè]ve/.test(fold(`${s.title ?? ''} ${s.cause ?? ''}`)) && ms(s.end) > now) strikes.set(String(s.scope ?? ''), [...(strikes.get(String(s.scope ?? '')) ?? []), s]);
  for (const [scope, notices] of strikes) {
    const dept = REGION_DEPTS[fold(scope)] ?? [];
    for (const day of dept.length ? days : []) {
      const n = notices.filter((s) => parisDay(ms(s.start)) <= day && parisDay(ms(s.end)) >= day).reduce((sum, s) => sum + (s.trains || 1), 0);
      if (n >= STRIKE_MIN_TRAINS) factors.push({ id: `trains:greve:${fold(scope)}:${day}`, domain: 'trains', dept, days: [day], level: null, title: `Grève à la SNCF : ${n} trains touchés`, detail: `région ${scope}`, source: 'SNCF', wide: true });
    }
  }
  for (const s of list(rail?.situations)) {
    if ((s.causeKind !== 'travaux' && s.causeKind !== 'panne-installation') || !(ms(s.end) > now) || parisDay(ms(s.end)) <= days[0]) continue;
    const spans = datesInTitle(s.title, now);
    if (!spans.length) { undated.push({ scope: s.scope, title: s.title, trains: s.trains ?? 0, source: 'SNCF' }); continue; }
    const hit = days.filter((d) => spans.some(([a, b]) => d >= a && d <= b));
    const dept = REGION_DEPTS[fold(String(s.scope ?? ''))] ?? [];
    if (hit.length && dept.length) factors.push({ id: `trains:${s.id}`, domain: 'trains', dept, days: hit, level: null, title: s.title, detail: `région ${s.scope}${s.trains ? `, ${s.trains} trains cités` : ''}`, source: 'SNCF', wide: true });
  }
  return { factors, undated: undated.sort((a, b) => b.trains - a.trains) };
}

/** Écowatt, et puissance de production annoncée indisponible chaque jour (EDF, RTE). @param {any} eco @param {any} power @param {string[]} days @returns {Factor[]} */
function electricite(eco, power, days) {
  /** @type {Factor[]} */
  const out = list(eco?.days).filter((d) => days.includes(d.date) && (d.level === 'orange' || d.level === 'red')).map((d) => ({
    id: `electricite:ecowatt:${d.date}`, domain: /** @type {const} */ ('electricite'), dept: [], days: [d.date], level: d.level === 'red' ? /** @type {const} */ ('rouge') : /** @type {const} */ ('orange'),
    title: d.level === 'red' ? 'Écowatt rouge : coupures possibles' : 'Écowatt orange : système électrique tendu', detail: d.message || null, source: 'RTE',
  }));
  const units = [...new Map([...list(power?.unplanned), ...list(power?.planned), ...list(power?.upcoming)].map((u) => [u.id, u])).values()];
  if (units.length) for (const day of days) {
    const noon = Date.parse(`${day}T11:00:00Z`);
    const off = units.filter((u) => ms(u.start) <= noon && !(ms(u.end) <= noon));
    const mw = off.reduce((n, u) => n + (typeof u.lostMw === 'number' ? u.lostMw : 0), 0);
    if (mw > 0) out.push({ id: `electricite:parc:${day}`, domain: 'electricite', dept: [], days: [day], level: null, title: `${mw.toLocaleString('fr-FR').replace(/\s/g, NB)}${NB}MW de production annoncés indisponibles`, detail: `${off.length} unités, dont ${off.filter((u) => u.nuclear).length} réacteurs nucléaires`, source: 'EDF, RTE' });
  }
  return out;
}

/** @param {any} protests @param {string[]} days @returns {Factor[]} */
function rassemblements(protests, days) {
  /** @type {Map<string, { dept: string, day: string, items: any[] }>} */
  const by = new Map();
  for (const p of list(protests?.items)) {
    const day = parisDay(ms(p.startsAt) || 0);
    const dept = DEPT_NAMES[/** @type {keyof typeof DEPT_NAMES} */ (p.dept)] ? p.dept : departementAt(p.lat, p.lon);
    if (p.status !== 'annonce' || !dept || !days.includes(day)) continue;
    const k = `${dept}:${day}`;
    by.set(k, { dept, day, items: [...(by.get(k)?.items ?? []), p] });
  }
  return [...by.entries()].map(([k, g]) => {
    const n = g.items.length, cities = [...new Set(g.items.map((p) => p.city).filter(Boolean))].slice(0, 4);
    return { id: `rassemblements:${k}`, domain: /** @type {const} */ ('rassemblements'), dept: [g.dept], days: [g.day], level: null, title: `${n} rassemblement${n > 1 ? 's' : ''} annoncé${n > 1 ? 's' : ''}`, detail: cities.join(', ') || null, source: [...new Set(g.items.map((p) => p.source))].join(', ') };
  });
}

/** @param {any} football @param {string[]} days @returns {Factor[]} */
function evenements(football, days) {
  return list(football?.matches).filter((m) => m.dept && days.includes(parisDay(ms(m.kickoff) || 0))).map((m) => ({
    id: `evenements:${m.id}`, domain: /** @type {const} */ ('evenements'), dept: [m.dept], days: [parisDay(ms(m.kickoff))], level: null, title: `Match ${m.home}, ${m.away}`, detail: [m.stadium, m.commune].filter(Boolean).join(', ') || null, source: 'football-data.org',
  }));
}

/**
 * Perspectives à 7 jours. Une entrée nulle est un relevé absent : son domaine est dit non lu, jamais calme.
 * @param {{ vigilance?: any, ahead?: any, floods?: any, forest?: any, air?: any, pollen?: any, road?: any, rail?: any, ecowatt?: any, power?: any, protests?: any, football?: any }} inputs
 * @param {number} now
 */
export function buildOutlook(inputs, now) {
  const days = horizon(now);
  const last = days[days.length - 1];
  /** Dernier jour nommé par une source, borné à l'horizon. */
  const until = (/** @type {Array<string|null|undefined>} */ ds) => ds.filter((d) => typeof d === 'string' && d >= days[0]).map((d) => (/** @type {string} */ (d) > last ? last : /** @type {string} */ (d))).sort().at(-1) ?? null;
  const rail = trains(inputs.rail, days, now);
  const vigEnd = list(inputs.vigilance?.periods).map((p) => (Number.isFinite(ms(p.end)) ? parisDay(ms(p.end) - 1) : null));
  const fd = inputs.forest;
  const footballRead = Boolean(inputs.football) && inputs.football.configured !== false;
  /** @type {Coverage[]} */
  const coverage = [
    { domain: 'meteo', source: 'Météo-France', read: Boolean(inputs.vigilance), until: until(vigEnd) },
    { domain: 'crues', source: 'Vigicrues', read: Boolean(inputs.floods?.readAt), until: inputs.floods?.readAt ? days[1] : null },
    { domain: 'forets', source: 'Météo des forêts', read: Boolean(fd), until: fd && fd.season !== 'hors-saison' ? until([fd.j1Date, fd.j2Date]) : null },
    { domain: 'air', source: 'Atmo France', read: Boolean(inputs.air?.episodesUpdatedAt), until: inputs.air?.episodesUpdatedAt ? until(list(inputs.air?.perPollutant).flatMap((p) => list(p.days).map((d) => d.date))) : null },
    { domain: 'pollens', source: 'Atmo France', read: Boolean(inputs.pollen?.updatedAt), until: until(list(inputs.pollen?.departments).flatMap((d) => list(d.days).map((x) => x.date))) },
    { domain: 'routes', source: 'Bison Futé', read: Boolean(inputs.road?.publishedAt), until: inputs.road?.publishedAt ? last : null },
    { domain: 'trains', source: 'SNCF', read: Boolean(inputs.rail?.at), until: inputs.rail?.at ? last : null },
    { domain: 'electricite', source: 'RTE, EDF', read: Boolean(inputs.ecowatt), until: until(list(inputs.ecowatt?.days).map((d) => d.date)) },
    { domain: 'rassemblements', source: 'annonces publiques', read: Boolean(inputs.protests?.readAt), until: inputs.protests?.readAt ? last : null },
    { domain: 'evenements', source: 'football-data.org', read: footballRead, until: footballRead ? last : null },
  ];
  const factors = [
    ...meteo(inputs.vigilance, days, now), ...tendances(inputs.ahead, days, until(vigEnd)), ...crues(inputs.floods, days, now), ...forets(fd, days), ...pollution(inputs.air, days), ...pollens(inputs.pollen, days),
    ...routes(inputs.road, days, now), ...rail.factors, ...electricite(inputs.ecowatt, inputs.power, days), ...rassemblements(inputs.protests, days), ...evenements(inputs.football, days),
  ].filter((f) => f.days.length > 0);
  // Case département × jour : niveau publié le plus haut, domaines présents. Le cumul de domaines n'est pas un niveau : il est compté à part.
  /** @type {Map<string, { dept: string, day: string, level: Level|null, domains: Domain[], factorIds: string[] }>} */
  const cells = new Map();
  for (const f of factors.filter((x) => !x.wide && !x.standing && !x.chance)) for (const dept of f.dept) for (const day of f.days) {
    const k = `${dept}:${day}`;
    const c = cells.get(k) ?? { dept, day, level: null, domains: [], factorIds: [] };
    if (rankOf(f.level) > rankOf(c.level)) c.level = f.level;
    if (!c.domains.includes(f.domain)) c.domains.push(f.domain);
    c.factorIds.push(f.id);
    cells.set(k, c);
  }
  const ordered = [...cells.values()].sort((a, b) => a.day.localeCompare(b.day) || rankOf(b.level) - rankOf(a.level) || b.domains.length - a.domains.length || a.dept.localeCompare(b.dept));
  return { days, coverage, factors, cells: ordered, undated: rail.undated.slice(0, 30), sites: sitesAtRisk(factors), usual: usualFor(days) };
}
