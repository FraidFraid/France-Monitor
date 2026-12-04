// api/_lib/anticipation/mail-list.js : abonnés de la note de 7 h par mail (04/12/2026). Les adresses ne vivent que chez Brevo (liste
// « Note de 7 h », attribut NOTE_REGIONS) : rien n'est écrit sur le disque de la VM, ni dans les journaux.
//  - inscription en deux temps : le formulaire Tally appelle le serveur, qui envoie un mail de confirmation ; l'adresse n'entre dans la
//    liste qu'après le clic sur ce mail ;
//  - les liens de confirmation et de désinscription portent un jeton chiffré (AES-256-GCM) : l'adresse n'est jamais lisible dans l'URL ;
//  - la clé de chiffrement est créée au premier besoin dans le dossier de l'anticipation (mail/secret, lisible par le seul compte fm).
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { REGION_NAMES } from './note-mail.js';

export const SITE = 'https://www.francemonitor.com';
export const MAIL_ROUTE = '/api/anticipation/mail';
export const LIST_NAME = 'Note de 7 h';
export const REGIONS_ATTRIBUTE = 'NOTE_REGIONS';
export const SENDER = Object.freeze({ name: 'France Monitor', email: 'note@francemonitor.com' });
/** Un lien de confirmation vaut 7 jours ; un lien de désinscription n'expire pas. */
export const CONFIRM_TTL_MS = 7 * 24 * 3_600_000;
const DEFAULT_DIR = '/var/lib/francemonitor/data/anticipation';
const BREVO = 'https://api.brevo.com/v3';

export const mailDir = (/** @type {string} */ root = process.env.ANTICIPATION_DIR || DEFAULT_DIR) => path.join(root, 'mail');

/** Clé de chiffrement des jetons : lue, ou créée une seule fois (écriture exclusive, droits 600). */
export async function mailSecret(/** @type {string} */ dir = mailDir()) {
  const file = path.join(dir, 'secret');
  const read = async () => Buffer.from((await readFile(file, 'utf8')).trim(), 'hex');
  try { return await read(); } catch { /* absente : on la crée */ }
  await mkdir(dir, { recursive: true });
  try { await writeFile(file, `${randomBytes(32).toString('hex')}\n`, { flag: 'wx', mode: 0o600 }); } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EEXIST') throw e;
  }
  return read();
}

/**
 * Jeton opaque : base64url(iv | étiquette | chiffré) du JSON donné.
 * @param {Buffer} secret
 * @param {Record<string, unknown>} payload
 */
export function sealToken(secret, payload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/**
 * Contenu d'un jeton, ou null (illisible, falsifié, expiré).
 * @param {Buffer} secret
 * @param {unknown} token
 * @returns {any}
 */
export function openToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string' || token.length < 40 || token.length > 2000) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', secret, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp === 'number' && payload.exp < now) return null;
    return payload;
  } catch { return null; }
}

export const mailLink = (/** @type {'confirm'|'stop'} */ action, /** @type {string} */ token, site = SITE) => `${site}${MAIL_ROUTE}?a=${action}&t=${token}`;

const EMAIL = /^[^\s@<>"',;:\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
export const validEmail = (/** @type {unknown} */ v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v);

const fold = (/** @type {string} */ s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
const CODE_BY_NAME = new Map(Object.entries(REGION_NAMES).map(([code, name]) => [fold(name), code]));

/** Codes de région connus, sans doublon, triés. Liste vide = France entière. */
export function cleanRegions(/** @type {unknown} */ regions) {
  if (!Array.isArray(regions)) return [];
  return [...new Set(regions.filter((r) => typeof r === 'string' && Object.hasOwn(REGION_NAMES, r)))].sort();
}

/** Attribut Brevo ↔ liste de codes : « FR » pour la France entière, sinon « 76,93 ». */
export const regionsToAttribute = (/** @type {string[]} */ regions) => (regions.length === 0 ? 'FR' : regions.join(','));
export const regionsFromAttribute = (/** @type {unknown} */ v) => cleanRegions(typeof v === 'string' ? v.split(',').map((x) => x.trim()) : []);
export const regionsLabel = (/** @type {string[]} */ regions) => (regions.length === 0 ? 'France entière' : regions.map((r) => REGION_NAMES[r]).join(', '));

/**
 * Lit un envoi du formulaire Tally (événement FORM_RESPONSE) : adresse, régions cochées, accord.
 * « France entière » cochée, même avec des régions, vaut France entière. Null si l'envoi n'est pas exploitable.
 * @param {any} body
 * @returns {{ email: string, regions: string[] } | null}
 */
export function parseTallySubmission(body) {
  const fields = body?.eventType === 'FORM_RESPONSE' && Array.isArray(body?.data?.fields) ? body.data.fields : null;
  if (!fields) return null;
  let email = '';
  let consent = false;
  let whole = false;
  let perimeter = false;
  /** @type {string[]} */
  const regions = [];
  for (const f of fields) {
    if (f?.type === 'INPUT_EMAIL' && typeof f.value === 'string' && !email) email = f.value.trim().toLowerCase();
    if (f?.type !== 'CHECKBOXES' || !Array.isArray(f.options) || !Array.isArray(f.value)) continue;
    for (const o of f.options) {
      if (typeof o?.text !== 'string' || !f.value.includes(o.id)) continue;
      const text = fold(o.text);
      if (text.startsWith('j accepte')) consent = true;
      else if (text === 'france entiere') { whole = true; perimeter = true; }
      else if (CODE_BY_NAME.has(text)) { regions.push(/** @type {string} */ (CODE_BY_NAME.get(text))); perimeter = true; }
    }
  }
  if (!validEmail(email) || !consent || !perimeter) return null;
  return { email, regions: whole ? [] : cleanRegions(regions) };
}

/** Signature d'un envoi Tally (en-tête Tally-Signature) : HMAC-SHA256 en base64 du corps JSON. */
export function tallySignatureOk(/** @type {unknown} */ body, /** @type {unknown} */ signature, /** @type {string} */ secret) {
  if (typeof signature !== 'string' || !signature) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(JSON.stringify(body)).digest('base64'));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const esc = (/** @type {unknown} */ v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

/** Mail de confirmation d'inscription (objet, HTML, texte brut). */
export function renderConfirmMail(/** @type {{ confirmUrl: string, regions: string[] }} */ { confirmUrl, regions }) {
  const scope = regionsLabel(regions);
  const subject = 'Confirmez votre inscription à la note de 7 h · France Monitor';
  const text = [
    'FRANCE MONITOR · NOTE D’ANTICIPATION', '',
    'Vous avez demandé à recevoir chaque matin la note de 7 h par mail.',
    `Périmètre choisi : ${scope}.`, '',
    `Pour confirmer, ouvrez ce lien (valable 7 jours) : ${confirmUrl}`, '',
    'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : sans confirmation, votre adresse n’est pas conservée.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body bgcolor="#f1f3f6" style="margin:0;padding:0;background:#f1f3f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f3f6" style="background:#f1f3f6;"><tr><td align="center" style="padding:20px 10px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #dde1e7;"><tr><td align="left" style="padding:26px 30px 30px;text-align:left;">
<p style="${FONT}font-size:14px;line-height:1.4;color:#4a5361;margin:0 0 18px;"><strong style="color:#14181f;">France Monitor</strong> · Note d’anticipation, version bêta</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:#14181f;margin:0 0 14px;">Confirmez votre inscription</h1>
<p style="${FONT}font-size:16px;line-height:1.55;color:#14181f;margin:0 0 10px;">Vous avez demandé à recevoir chaque matin la note de 7&nbsp;h par mail.</p>
<p style="${FONT}font-size:16px;line-height:1.55;color:#14181f;margin:0 0 22px;">Périmètre choisi&nbsp;: <strong>${esc(scope)}</strong>.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#14181f" style="background:#14181f;border-radius:4px;padding:12px 18px;"><a href="${esc(confirmUrl)}" style="${FONT}font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Confirmer mon inscription</a></td></tr></table>
<p style="${FONT}font-size:14px;line-height:1.5;color:#4a5361;margin:22px 0 0;">Ce lien est valable 7&nbsp;jours. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message&nbsp;: sans confirmation, votre adresse n’est pas conservée.</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return { subject, html, text };
}

/**
 * Client Brevo minimal (contacts de la liste et envoi transactionnel). Lève sur une réponse en erreur, sans jamais citer d'adresse.
 * @param {string} apiKey
 * @param {typeof fetch} [fetchImpl]
 */
export function brevoClient(apiKey, fetchImpl = fetch) {
  /** @type {number | null} */
  let listId = null;
  const call = async (/** @type {string} */ method, /** @type {string} */ route, /** @type {unknown} */ body = undefined, /** @type {number[]} */ accept = []) => {
    const res = await fetchImpl(`${BREVO}${route}`, {
      method,
      headers: { 'api-key': apiKey, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok && !accept.includes(res.status)) throw new Error(`Brevo ${method} ${route.split('?')[0].replace(/\/contacts\/[^/]*(?:@|%40)[^/]*/i, '/contacts/…')} : ${res.status}`);
    const text = await res.text();
    try { return text ? JSON.parse(text) : null; } catch { return null; }
  };

  /** Liste « Note de 7 h » et attribut des régions : trouvés, sinon créés (une fois par processus). */
  const ensureList = async () => {
    if (listId !== null) return listId;
    const lists = await call('GET', '/contacts/lists?limit=50&offset=0');
    const found = (lists?.lists ?? []).find((/** @type {any} */ l) => l?.name === LIST_NAME);
    if (found) listId = Number(found.id);
    else {
      const folders = await call('GET', '/contacts/folders?limit=10&offset=0');
      const created = await call('POST', '/contacts/lists', { name: LIST_NAME, folderId: Number(folders?.folders?.[0]?.id ?? 1) });
      listId = Number(created?.id);
    }
    if (!Number.isInteger(listId)) { listId = null; throw new Error('Brevo : liste des abonnés introuvable'); }
    await call('POST', `/contacts/attributes/normal/${REGIONS_ATTRIBUTE}`, { type: 'text' }, [400]); // 400 : l'attribut existe déjà
    return listId;
  };

  return {
    ensureList,
    /** Inscrit l'adresse (ou met à jour son périmètre). */
    async subscribe(/** @type {string} */ email, /** @type {string[]} */ regions) {
      const id = await ensureList();
      await call('POST', '/contacts', { email, listIds: [id], updateEnabled: true, attributes: { [REGIONS_ATTRIBUTE]: regionsToAttribute(regions) } });
    },
    /** Efface l'adresse chez Brevo (désinscription). Une adresse déjà absente n'est pas une erreur. */
    async unsubscribe(/** @type {string} */ email) {
      await call('DELETE', `/contacts/${encodeURIComponent(email)}`, undefined, [404]);
    },
    /** Abonnés confirmés, hors adresses bloquées par Brevo (rebond, plainte). */
    async subscribers() {
      const id = await ensureList();
      /** @type {{ email: string, regions: string[] }[]} */
      const out = [];
      for (let offset = 0; offset < 20_000; offset += 500) {
        const page = await call('GET', `/contacts/lists/${id}/contacts?limit=500&offset=${offset}&sort=asc`);
        const contacts = Array.isArray(page?.contacts) ? page.contacts : [];
        for (const c of contacts) {
          if (validEmail(c?.email) && c.emailBlacklisted !== true) out.push({ email: c.email, regions: regionsFromAttribute(c?.attributes?.[REGIONS_ATTRIBUTE]) });
        }
        if (contacts.length < 500) break;
      }
      return out;
    },
    /** Envoi d'un message à une adresse. */
    async send(/** @type {{ to: string, subject: string, html: string, text: string, headers?: Record<string, string> }} */ m) {
      await call('POST', '/smtp/email', {
        sender: SENDER, to: [{ email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text,
        ...(m.headers ? { headers: m.headers } : {}),
      });
    },
  };
}
