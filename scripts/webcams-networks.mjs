// scripts/webcams-networks.mjs : réseaux nationaux de webcams publiques ajoutés au recensement (24/12/2026). Pour chacun, seulement le nom, la
// position et le lien vers la page ou le fichier du diffuseur : aucune image n'est copiée ni affichée ici.
//   e. Bison Futé (État et sociétés d'autoroutes) : la liste que lit sa carte publique, positions en Lambert 93.
//   f. Inforoutes des départements : la couche « webcams » de leurs cartes publiques (même logiciel sur dix-huit sites). Ces réponses portent aussi
//      des champs techniques (identifiants de connexion, chemins internes) : jamais lus, jamais gardés. Un site dont robots.txt ferme ce chemin est exclu.
//      Plus Routes de Guadeloupe. Celles de La Réunion refusent les robots : laissées de côté.
//   g. Skaping : pages déclarées dans son plan du site ; la position et l'état sont dans la page. Une page à la fois.
//   h. Viewsurf : pages déclarées dans son plan du site ; sans position publiée, placées au centre de la commune (`approx`).
// Écartés : Sanef (refuse les robots, ses caméras publiques sont déjà chez Bison Futé), Vision-Environnement (réutilisation interdite sans accord écrit),
// annuaires tiers (copies d'autres sites), caméras privées trouvées par des moteurs d'appareils connectés (jamais).
import { readFileSync } from 'node:fs';
import { departementAt } from '../api/_lib/geo-fr.js';

const BISON = 'https://www.bison-fute.gouv.fr';
export const DEPARTMENT_SITES = Object.freeze(['inforoute.alsace.eu', 'inforoute.gard.fr', 'inforoute.herault.fr', 'inforoutes.ladrome.fr', 'itinisere.fr', 'www.inforoute-massif-central.fr', 'www.inforoute11.fr', 'www.inforoute12.fr', 'www.inforoute15.fr', 'www.inforoute21.fr', 'www.inforoute25.fr', 'www.inforoute39.fr', 'www.inforoute43.fr', 'www.inforoute48.fr', 'www.inforoute57.fr', 'www.inforoute74.fr', 'www.inforoute81.fr', 'www.inforoutes06.fr']);
const DEPARTMENT_PATH = '/mod_turbolead/mod/inforoute/index.php?action=383';
const GUADELOUPE = 'https://www.trafikera.fr/ref/data/ref_camera/ref_camera.data';
const OPERATORS = { DIRCE: 'DIR Centre-Est', DIRN: 'DIR Nord', DIRA: 'DIR Atlantique', DIRMC: 'DIR Massif Central', DIRCO: 'DIR Centre-Ouest', DIRE: 'DIR Est', DIRMED: 'DIR Méditerranée', DIRNO: 'DIR Nord-Ouest', DIRIF: 'DIR Île-de-France', DIRO: 'DIR Ouest', DIRSO: 'DIR Sud-Ouest', ASF: 'Vinci Autoroutes (ASF)', COFIROUTE: 'Vinci Autoroutes (Cofiroute)', CEVM: 'Viaduc de Millau' };

/** Lambert 93 (EPSG:2154) vers [lon, lat]. */
export function fromLambert93(x, y) {
  const n = 0.725607765053267, c = 11754255.426096, xs = 700000, ys = 12655612.049876, e = 0.0818191910428158;
  const r = Math.hypot(x - xs, y - ys), gamma = Math.atan((x - xs) / (ys - y)), iso = -Math.log(r / c) / n;
  let phi = 2 * Math.atan(Math.exp(iso)) - Math.PI / 2;
  for (let i = 0; i < 12; i += 1) phi = 2 * Math.atan(((1 + e * Math.sin(phi)) / (1 - e * Math.sin(phi))) ** (e / 2) * Math.exp(iso)) - Math.PI / 2;
  return [3 + (gamma / n) * 180 / Math.PI, phi * 180 / Math.PI];
}

/** Boîtes des départements d'outre-mer : les contours du dépôt s'arrêtent à la métropole. [code, sud, nord, ouest, est] */
const OVERSEAS = [['971', 15.8, 16.6, -61.9, -60.9], ['972', 14.3, 15, -61.3, -60.7], ['973', 2, 6, -54.7, -51.5], ['974', -21.5, -20.8, 55.1, 55.95], ['976', -13.1, -12.6, 44.9, 45.4]];
export const deptAt = (lat, lon) => OVERSEAS.find(([, s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e)?.[0] ?? departementAt(lat, lon);

const text = (v) => String(v ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#0?39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export function parseBisonFute(json, draft) {
  return (json?.features ?? []).flatMap((f) => {
    const p = f.properties ?? {}, [x, y] = f.geometry?.coordinates ?? [];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !/^camera-upload\/[\w.-]+$/.test(p.sourceFlux ?? '')) return [];
    const [lon, lat] = fromLambert93(x, y), who = OPERATORS[p.gestionnaire] ?? p.gestionnaire ?? 'n.d.';
    return [{ ...draft({ id: `bison-fute:${f.id}`, name: text(p.libelleCamera), lat, lon, source: 'bison-fute', dept: deptAt(lat, lon), pageUrl: `${BISON}/${p.sourceFlux}`, attribution: `© ${who}, Bison Futé · image : site d’origine` }), status: p.fluxCameraOk === true ? 'ok' : 'down', _known: true }];
  });
}

/** Seuls ces champs sont lus : numéro, titre, position, état. */
export function parseDepartment(json, host, draft) {
  const seen = new Set();
  return (json?.features ?? []).flatMap((f) => {
    const { id_webcam: id, titre, actif } = f.properties ?? {}, [lon, lat] = f.geometry?.coordinates ?? [];
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lon) || !deptAt(lat, lon) || seen.has(id)) return [];
    seen.add(id);
    // La caméra s'ouvre depuis la carte du site : le repère garde un lien distinct par caméra.
    return [{ ...draft({ id: `departements:${host}/${id}`, name: text(titre) || null, lat, lon, source: 'departements', dept: deptAt(lat, lon), pageUrl: `https://${host}/#webcam-${id}`, attribution: `© ${host.replace(/^www\./, '')} · image : site d’origine` }), status: actif === '1' ? 'ok' : 'down', _known: true, _shared: true }];
  });
}

/** Routes de Guadeloupe (carte publique Trafikera) : la liste ne dit pas si la caméra tourne. */
export function parseGuadeloupe(json, draft) {
  return (json?.camera ?? []).flatMap((c) => {
    const lat = Number(c.pX), lon = Number(c.pY), name = text(c.lb).replace(/^CA[A-Z]\s*-\s*/, '');
    if (!/^\w+$/.test(c.id ?? '') || deptAt(lat, lon) !== '971') return [];
    return [{ ...draft({ id: `departements:trafikera/${c.id}`, name: name || null, lat, lon, source: 'departements', dept: '971', pageUrl: `https://www.trafikera.fr/#${c.id}`, attribution: '© Routes de Guadeloupe · image : site d’origine' }), status: 'unknown', _known: true, _shared: true }];
  });
}

/** Caméras citées dans une page Skaping (données de sa propre carte). */
export function parseSkapingPage(html) {
  const mark = '"explore":{"data":', at = html.indexOf(mark);
  if (at < 0) return [];
  let depth = 0, quoted = false, end = at + mark.length;
  for (; end < html.length; end += 1) {
    const c = html[end];
    if (quoted) { if (c === '\\') end += 1; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth += 1;
    else if (c === ']' || c === '}') { depth -= 1; if (depth === 0) break; }
  }
  try {
    return JSON.parse(html.slice(at + mark.length, end + 1)).flatMap((x) => Object.values(x.povs ?? {}).map((p) => ({ label: x.label, lat: Number(x.latitude), lon: Number(x.longitude), online: p.is_online === true, url: p.player_url })));
  } catch { return []; }
}

export function skapingDrafts(list, draft) {
  const seen = new Set();
  return list.flatMap((x) => {
    // « …/video », « …/video0 » : la même caméra, en images animées.
    const url = String(x.url ?? '').replace(/\/video\d*$/, ''), dept = deptAt(x.lat, x.lon);
    if (!dept || !/^https:\/\/www\.skaping\.com\/[\w./-]+$/.test(url) || seen.has(url)) return [];
    seen.add(url);
    return [{ ...draft({ id: `skaping:${url.slice(24)}`, name: text(x.label) || null, lat: x.lat, lon: x.lon, source: 'skaping', dept, pageUrl: url, attribution: '© Skaping et son client · image : site d’origine' }), status: x.online ? 'ok' : 'down', _known: true }];
  });
}

/** Les adresses Viewsurf collent l'apostrophe : « Saint-Jean-d'Arves » donne « saint-jean-darves ». */
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Anciennes régions des adresses Viewsurf vers les départements. */
const OLD_REGIONS = { alsace: '67 68', aquitaine: '24 33 40 47 64', auvergne: '03 15 43 63', 'basse-normandie': '14 50 61', bourgogne: '21 58 71 89', bretagne: '22 29 35 56', centre: '18 28 36 37 41 45', 'champagne-ardenne': '08 10 51 52', corse: '2A 2B', 'franche-comte': '25 39 70 90', 'haute-normandie': '27 76', 'ile-de-france': '75 77 78 91 92 93 94 95', 'languedoc-roussillon': '11 30 34 48 66', limousin: '19 23 87', lorraine: '54 55 57 88', 'midi-pyrenees': '09 12 31 32 46 65 81 82', 'nord-pas-de-calais': '59 62', 'pays-de-la-loire': '44 49 53 72 85', picardie: '02 60 80', 'poitou-charentes': '16 17 79 86', 'provence-alpes-cote-dazur': '04 05 06 13 83 84', 'rhone-alpes': '01 07 26 38 42 69 73 74', 'la-reunion': '974', guadeloupe: '971', martinique: '972', guyane: '973' };
/** Stations, hameaux et communes fusionnées : le nom de l'adresse vers la commune d'aujourd'hui. */
const PLACES = { 'le-sauze': 'enchastrayes', vallouise: 'vallouise-pelvoux', 'saint-etienne-en-devoluy': 'devoluy', larche: 'val-doronaye', gavarnie: 'gavarnie-gedre', 'les-menuires': 'les-belleville', 'la-norma': 'villarodin-bourget', hautacam: 'beaucens', arjuzanx: 'morcenx-la-nouvelle', contis: 'saint-julien-en-born', 'cherbourg-octeville': 'cherbourg-en-cotentin', pourville: 'hautot-sur-mer', 'caudebec-en-caux': 'rives-en-seine', goulier: 'val-de-sos', beille: 'les-cabannes', evires: 'filliere', 'ile-du-levan': 'hyeres', mortain: 'mortain-bocage', 'la-saline-les-bains': 'saint-paul', quiberville: 'quiberville-sur-mer', 'la-faute-sur-mer': 'laiguillon-la-presquile', 'domaine-dognoas': 'arthez-darmagnac', 'peyragudes-peyresourde': 'peyresourde', peyragudes: 'peyresourde' };

let byDept = null;
function loadCommunes() {
  byDept ??= JSON.parse(readFileSync(new URL('../public/data/communes.json', import.meta.url), 'utf8')).communes.reduce((m, [, name, dept, pop, lon, lat]) => { const l = m.get(dept) ?? []; l.push({ name, slug: slug(name), dept, pop: pop ?? 0, lon, lat }); return m.set(dept, l); }, new Map());
  return byDept;
}
/** Commune dont le centre est le plus proche : sert seulement à nommer « près de », jamais à dire dans quelle commune est la caméra. */
export function nearestCommune(lat, lon, dept) {
  let best = null, d = Infinity;
  for (const c of loadCommunes().get(dept) ?? []) { const k = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (k < d) { d = k; best = c.name; } }
  return best;
}
function communeOf(slugged, depts) {
  const alias = Object.keys(PLACES).filter((k) => slugged.startsWith(`${k}-`)).sort((a, b) => b.length - a.length)[0];
  const rest = alias ? PLACES[alias] : slugged;
  loadCommunes();
  let best = null;
  for (const d of depts) for (const c of byDept.get(d) ?? []) if ((rest === c.slug || rest.startsWith(`${c.slug}-`)) && (!best || c.slug.length > best.slug.length || (c.slug.length === best.slug.length && c.pop > best.pop))) best = c;
  return best;
}

/** @param {{ url: string, h?: string[], last?: string|null, tsp?: number|null }} v `last` : « MM-JJ HH:MM » de la dernière vue datée ; `tsp` : heure Unix de la dernière image. */
export function viewsurfDraft(v, today, draft) {
  const m = /vue\/(\d+)-france-(.+)$/.exec(v.url);
  const region = m && Object.keys(OLD_REGIONS).sort((a, b) => b.length - a.length).find((r) => m[2].startsWith(`${r}-`));
  const c = region ? communeOf(m[2].slice(region.length + 1), OLD_REGIONS[region].split(' ')) : null;
  if (!c) return null;
  const age = v.tsp ? Math.max(0, Date.parse(today) / 86_400_000 - v.tsp / 86_400) : v.last ? (Date.parse(today) - Date.parse(`${today.slice(0, 4)}-${v.last.slice(0, 5)}`)) / 86_400_000 : null;
  return { ...draft({ id: `viewsurf:${m[1]}`, name: text(v.h?.[0]) || null, lat: c.lat, lon: c.lon, source: 'viewsurf', commune: c.name, dept: c.dept, pageUrl: v.url, attribution: '© Viewsurf et son client · image : site d’origine · placée au centre de la commune' }),
    // Page sans vue datée : la caméra peut marcher (direct) ou non, on ne le sait pas.
    status: age === null ? 'unknown' : age >= 0 && age <= 3 ? 'ok' : 'down', approx: true, _known: true, _shared: true };
}

const locs = (xml) => [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);

/** Lecteurs. `ctx.page(url)` rend le texte d'une page ; `ctx.pause()` attend entre deux pages d'un même site. */
export async function fetchBisonFute(ctx, draft) {
  const [stamp] = JSON.parse(await ctx.page(`${BISON}/data/iteration/date.json`));
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(stamp)).replace(/[-:]/g, '').replace(' ', '-');
  return parseBisonFute(JSON.parse(await ctx.page(`${BISON}/data/data-${local}/trafic/maintenant/camerasOL6/camerasOL6.json`)), draft);
}
export async function fetchDepartments(ctx, draft) {
  const out = [], failed = [];
  for (const host of DEPARTMENT_SITES) { try { out.push(...parseDepartment(JSON.parse(await ctx.page(`https://${host}${DEPARTMENT_PATH}`)), host, draft)); } catch { failed.push(host); } }
  try { out.push(...parseGuadeloupe(JSON.parse((await ctx.secure(GUADELOUPE)).replace(/^\uFEFF/, '')), draft)); } catch { failed.push('trafikera.fr'); }
  if (failed.length) ctx.log(`départements non lus : ${failed.join(', ')}`);
  if (out.length === 0) throw new Error('aucun département lu');
  return out;
}
export async function fetchSkaping(ctx, draft) {
  const urls = locs(await ctx.page('https://www.skaping.com/sitemap.players.xml')).filter((u) => u.startsWith('https://www.skaping.com/') && !/\/video\d*$/.test(u));
  const covered = new Set(), found = [];
  for (const u of urls) {
    if (covered.has(u)) continue;
    covered.add(u);
    try { for (const x of parseSkapingPage(await ctx.page(u))) { covered.add(x.url); found.push(x); } } catch { /* page absente : les autres suffisent */ }
    await ctx.pause();
  }
  return skapingDrafts(found, draft);
}
export async function fetchViewsurf(ctx, draft) {
  const ids = new Map();
  for (const u of locs(await ctx.page('https://viewsurf.com/sitemap.xml'))) { const m = /vue\/(\d+)-france-/.exec(u); if (m && !ids.has(m[1])) ids.set(m[1], u); }
  const out = [], today = ctx.now().toISOString().slice(0, 10);
  for (const url of ids.values()) {
    try {
      const raw = await ctx.page(url), html = raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');
      const w = viewsurfDraft({ url, h: [/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? /<h[2-3][^>]*>([\s\S]*?)<\/h[2-3]>/.exec(html)?.[1] ?? ''], last: [...html.matchAll(/(\d\d)\/(\d\d) (\d\d:\d\d)/g)].map((m) => `${m[2]}-${m[1]} ${m[3]}`).sort().at(-1) ?? null, tsp: Number(/[?&;]tsp=(\d{10})/.exec(raw)?.[1]) || null }, today, draft);
      if (w) out.push(w);
    } catch { /* page absente */ }
    await ctx.pause();
  }
  return out;
}

/** Réseaux routiers : une caméra d'État reprise par un département, ou une ancienne fiche OpenStreetMap vers le même site, n'est comptée qu'une fois. */
const ROAD = new Set(['bison-fute', 'departements']);
export const SAME_ROAD_CAMERA_M = 150;
const roadLink = (w) => ROAD.has(w.source) || /inforoute|itinisere|bison-fute|savoie-route/.test(w.pageUrl ?? w.imageUrl ?? '');
/** Un département montre aussi les caméras de ses voisins : on compare site par site. Deux caméras d'un même site restent distinctes. */
const publisher = (w) => (w.source === 'departements' ? w.id.split('/')[0] : w.source);
/** @param {(a: any, b: any) => number} distance */
export function dropRoadTwins(list, distance) {
  const rank = (w) => (w.source === 'bison-fute' ? 0 : w.source === 'departements' ? 1 : 2);
  const roads = list.filter(roadLink).sort((a, b) => rank(a) - rank(b)), out = new Set();
  // Une fiche vivante n'est jamais effacée au profit d'une caméra arrêtée.
  roads.forEach((w, i) => { if (roads.slice(0, i).some((k) => publisher(k) !== publisher(w) && !out.has(k.id) && k.status !== 'down' && distance(k, w) < SAME_ROAD_CAMERA_M)) out.add(w.id); });
  return list.filter((w) => !out.has(w.id));
}
