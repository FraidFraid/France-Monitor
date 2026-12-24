// api/_lib/surveillance.js : surveillance de l'application par elle-même (24/12/2026). Fonctions pures : des relevés entrent, des
// contrôles en français sortent ({ id, label, state, detail }). Rien n'est deviné : ce qui n'a pas pu être lu est « bad », jamais « ok ».
// Un incident s'ouvre au deuxième passage en défaut de suite (un raté isolé n'alerte personne) et se ferme au deuxième passage bon.
// Appelé par scripts/surveillance.mjs (minuteur fm-surveillance, 15 min), servi par /api/surveillance.

/** @typedef {'ok' | 'warn' | 'bad'} State */
/** @typedef {{ id: string, label: string, state: State, detail: string }} Check */
/** @typedef {{ id: string, label: string, state: State, detail: string, openedAt: string, closedAt: string | null }} Incident */
/** @typedef {{ capturedAt: string, score: number, coverage?: { read: number, total: number, missing?: string[] } }} ScoreRecord */
/** @typedef {{ error?: string, value: number | null, base: number | null, deductions: number[], cap: number | null, pageErrors: number, seenAt: string }} Visit */

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Un passage de surveillance plus vieux que cela ne vaut plus rien : le surveillant lui-même est en panne. */
export const STALE_MS = 45 * MIN;
/** Écart admis entre la note vue par un visiteur et le relevé du serveur (le relevé est lissé et a jusqu'à 15 min). */
export const VISITOR_GAP = 7;

const SOURCE_NAMES = {
  presse: 'presse', isnr: 'tension sociale', ecowatt: 'électricité (Écowatt)', vigilance: 'vigilance météo', crues: 'crues', feux: 'feux',
  trains: 'trains', routes: 'routes', telecom: 'télécoms', cyber: 'cyber', militaire: 'vols militaires', finance: 'finance',
  carburants: 'carburants', petrole: 'pétrole',
};

/** @returns {Check} */
const check = (/** @type {string} */ id, /** @type {string} */ label, /** @type {State} */ state, /** @type {string} */ detail) => ({ id, label, state, detail });

/** « 25 min », « 3 h », « 2 jours ». */
export function ageText(/** @type {number} */ ms) {
  if (ms < 90 * MIN) return `${Math.max(0, Math.round(ms / MIN))} min`;
  return ms < 48 * HOUR ? `${Math.round(ms / HOUR)} h` : `${Math.round(ms / (24 * HOUR))} jours`;
}

/** Contrôle d'ancienneté : au-delà de `warnMs` à surveiller, de `badMs` en panne ; date absente : en panne. */
export function freshness(/** @type {string} */ id, /** @type {string} */ label, /** @type {string | null | undefined} */ at, /** @type {number} */ warnMs, /** @type {number} */ badMs, /** @type {number} */ now) {
  const t = Date.parse(at ?? '');
  if (!Number.isFinite(t)) return check(id, label, 'bad', 'aucune date de mise à jour lisible');
  const age = now - t;
  return check(id, label, age > badMs ? 'bad' : age > warnMs ? 'warn' : 'ok', `mis à jour il y a ${ageText(age)}`);
}

/** Relevés de la note : à l'heure, non bloquée sur une valeur, sources lues. */
export function scoreChecks(/** @type {readonly ScoreRecord[]} */ records, /** @type {number} */ now) {
  const list = [...records].sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
  const last = list[list.length - 1];
  /** @type {Check[]} */
  const out = [freshness('note-releve', 'Relevé de la note', last?.capturedAt, 25 * MIN, 50 * MIN, now)];
  if (!last) return out;

  // Bloquée : 78 pile pendant des jours (novembre et décembre 2026) sans que personne ne le voie.
  const half = list.filter((r) => now - Date.parse(r.capturedAt) <= 12 * HOUR);
  const same = half.length >= 40 && half.every((r) => r.score === last.score);
  out.push(check('note-bloquee', 'Note qui bouge', same ? 'bad' : 'ok', same ? `bloquée à ${last.score} depuis 12 h` : `${last.score} au dernier relevé`));

  // Une source est en défaut si elle manque aux 3 derniers relevés : un raté isolé est normal.
  const recent = list.slice(-3);
  const missing = Object.keys(SOURCE_NAMES).filter((k) => recent.length === 3 && recent.every((r) => r.coverage?.missing?.includes(k)));
  const names = missing.map((k) => SOURCE_NAMES[/** @type {keyof typeof SOURCE_NAMES} */ (k)]).join(', ');
  out.push(check('note-sources', 'Sources de la note', missing.length === 0 ? 'ok' : missing.length > 2 ? 'bad' : 'warn', missing.length === 0 ? 'toutes lues' : `non lues : ${names}`));
  return out;
}

/**
 * La note telle qu'un visiteur la voit : affichée, égale à la somme de son détail, proche du relevé du serveur.
 * C'est le contrôle qui aurait vu « 90 » affiché un jour à 85.
 */
export function visitorChecks(/** @type {Visit | null} */ visit, /** @type {ScoreRecord | undefined} */ last, /** @type {number} */ now) {
  const label = 'Note vue par un visiteur';
  if (!visit) return [check('visiteur', label, 'bad', 'aucune visite de contrôle')];
  if (visit.error) return [check('visiteur', label, 'bad', `page non ouverte : ${visit.error}`)];
  if (visit.value === null) return [check('visiteur', label, 'bad', 'aucune note affichée')];
  /** @type {Check[]} */
  const out = [];
  const sum = visit.base === null ? null : visit.base - visit.deductions.reduce((a, b) => a + b, 0);
  const expected = sum === null ? null : visit.cap === null ? sum : Math.min(sum, visit.cap);
  // Quatre arrondis au dixième, plus l'arrondi de la note.
  const exact = expected !== null && visit.deductions.length > 0 && Math.abs(visit.value - expected) <= 0.8;
  out.push(check('visiteur-somme', 'Note égale à son détail', exact ? 'ok' : 'bad',
    expected === null ? 'détail illisible' : `${visit.value} affiché, ${expected.toFixed(1).replace('.', ',')} d'après le détail`));
  if (last && Math.abs(now - Date.parse(last.capturedAt)) < 50 * MIN) {
    const gap = Math.abs(visit.value - last.score);
    out.push(check('visiteur-ecart', 'Même note pour tous', gap > VISITOR_GAP ? 'bad' : 'ok', `visiteur ${visit.value}, serveur ${last.score}`));
  }
  out.push(check('visiteur-erreurs', 'Page sans erreur', visit.pageErrors > 0 ? 'warn' : 'ok', visit.pageErrors > 0 ? `${visit.pageErrors} erreur(s) à l'ouverture` : 'aucune erreur'));
  return out;
}

/** Collecte de la presse : dernier passage et volume sur 24 h (2 000 à 3 000 articles un jour normal). */
export function pressChecks(/** @type {any} */ health, /** @type {number | null} */ count24h, /** @type {number} */ now) {
  const at = health?.articles?.lastArticleAt ?? null;
  const volume = count24h === null ? check('presse-volume', 'Volume de presse', 'bad', 'non lu')
    : check('presse-volume', 'Volume de presse', count24h < 300 ? 'bad' : count24h < 800 ? 'warn' : 'ok', count24h >= 1000 ? 'plus de 1 000 articles en 24 h' : `${count24h} articles en 24 h`);
  return [freshness('presse', 'Collecte de la presse', at, 90 * MIN, 3 * HOUR, now), volume];
}

/** Veille des navires près des câbles sous-marins. */
export function shipCheck(/** @type {any} */ body) {
  const ok = body?.evaluated === true;
  return check('navires', 'Positions des navires', ok ? 'ok' : 'bad', ok ? 'flux reçu' : 'flux muet : la veille des câbles ne fonctionne pas');
}

const UNIT_NAMES = {
  'fm-api': 'Serveur', 'fm-relay': 'Relais des navires', 'fm-radar': 'Radar de pluie', 'fm-fuel-series': 'Historique des prix des carburants',
  'fm-fuel': 'Prix des carburants', 'fm-oil': 'Tableau pétrole', 'fm-ingest-news': 'Collecte de la presse', 'fm-backup-db': 'Sauvegarde de la base',
  'fm-score-recorder': 'Relevé de la note', 'fm-note-mail': 'Envoi de la note', 'fm-arretes': 'Arrêtés préfectoraux',
  'fm-archive-protests': 'Archive des manifestations', 'fm-eau-potable': 'Eau du robinet', 'fm-flux-pietons': 'Flux piétons',
};

/** Tâches du serveur en échec. `failed` null : liste non lue. */
export function unitCheck(/** @type {string[] | null} */ failed) {
  if (failed === null) return check('taches', 'Tâches du serveur', 'bad', 'liste non lue');
  const names = failed.map((u) => u.replace(/\.service$/, '')).filter((u) => u !== 'fm-surveillance')
    .map((u) => UNIT_NAMES[/** @type {keyof typeof UNIT_NAMES} */ (u)] ?? 'tâche inconnue');
  return check('taches', 'Tâches du serveur', names.length === 0 ? 'ok' : 'bad', names.length === 0 ? 'toutes réussies' : `en échec : ${names.join(', ')}`);
}

/** Services de lecture : statut HTTP de chaque route interrogée. */
export function routeCheck(/** @type {ReadonlyArray<{ label: string, status: number }>} */ routes) {
  const down = routes.filter((r) => r.status !== 200);
  return check('services', 'Services de données', down.length === 0 ? 'ok' : down.length > 2 ? 'bad' : 'warn',
    down.length === 0 ? `${routes.length} services répondent` : `sans réponse : ${down.map((r) => r.label).join(', ')}`);
}

/** Place libre sur le disque, en pourcentage occupé. */
export function diskCheck(/** @type {number | null} */ used) {
  if (used === null) return check('disque', 'Place sur le serveur', 'bad', 'non lue');
  return check('disque', 'Place sur le serveur', used >= 93 ? 'bad' : used >= 85 ? 'warn' : 'ok', `${used} % occupés`);
}

/**
 * Incidents après un passage. `streak` compte les passages de suite dans le même sens par contrôle ; un contrôle disparu du passage
 * (visite non refaite) garde son état.
 * @param {{ streak?: Record<string, number>, incidents?: Incident[] } | null} prev
 * @param {readonly Check[]} checks
 * @param {number} now
 */
export function updateIncidents(prev, checks, now) {
  const at = new Date(now).toISOString();
  const streak = { ...(prev?.streak ?? {}) };
  let incidents = (prev?.incidents ?? []).map((i) => ({ ...i }));
  for (const c of checks) {
    const good = c.state === 'ok';
    const before = streak[c.id] ?? 0;
    streak[c.id] = good ? Math.max(1, before + 1) : Math.min(-1, before - 1);
    const open = incidents.find((i) => i.id === c.id && i.closedAt === null);
    if (!good && open) { open.state = c.state; open.detail = c.detail; }
    if (!good && !open && streak[c.id] <= -2) incidents.push({ id: c.id, label: c.label, state: c.state, detail: c.detail, openedAt: at, closedAt: null });
    if (good && open && streak[c.id] >= 2) open.closedAt = at;
  }
  incidents = incidents.filter((i) => i.closedAt === null || now - Date.parse(i.closedAt) < 30 * 24 * HOUR).slice(-200);
  return { streak, incidents };
}

/** Réponse publique : jamais de chemin, de nom de machine ni de compteur interne. */
export function publicReport(/** @type {any} */ stored, /** @type {number} */ now) {
  const checkedAt = stored?.checkedAt ?? null;
  const age = now - Date.parse(checkedAt ?? '');
  const alive = Number.isFinite(age) && age <= STALE_MS;
  const incidents = /** @type {Incident[]} */ (stored?.incidents ?? []);
  const open = incidents.filter((i) => i.closedAt === null);
  const status = !alive ? 'unknown' : open.some((i) => i.state === 'bad') ? 'bad' : open.length > 0 ? 'warn' : 'ok';
  const pick = (/** @type {Incident} */ i) => ({ id: i.id, label: i.label, state: i.state, detail: i.detail, openedAt: i.openedAt, closedAt: i.closedAt });
  return {
    status, checkedAt,
    checks: alive ? /** @type {Check[]} */ (stored.checks ?? []).map((c) => ({ id: c.id, label: c.label, state: c.state, detail: c.detail })) : [],
    open: open.map(pick),
    closed: incidents.filter((i) => i.closedAt !== null).sort((a, b) => Date.parse(b.closedAt ?? '') - Date.parse(a.closedAt ?? '')).slice(0, 30).map(pick),
  };
}
