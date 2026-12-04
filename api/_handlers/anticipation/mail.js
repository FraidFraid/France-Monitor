// api/_handlers/anticipation/mail.js : inscription et désinscription à la note de 7 h par mail (04/12/2026).
//  - POST (JSON, événement Tally FORM_RESPONSE) : le formulaire annonce une demande ; le serveur envoie un mail de confirmation. Rien
//    n'est conservé à ce stade. Signature Tally vérifiée si TALLY_SIGNING_SECRET est posée ;
//  - GET  ?a=confirm|stop&t=<jeton> : page avec un bouton (un simple chargement du lien, par un antivirus de messagerie, ne fait rien) ;
//  - POST ?a=confirm|stop&t=<jeton> : inscrit l'adresse chez Brevo, ou l'efface (aussi appelé par le bouton « Se désabonner » des
//    messageries, en-tête List-Unsubscribe-Post).
// Garde-fous : limite de débit par adresse IP, une confirmation par adresse mail et par 10 min, 150 confirmations par jour au plus.
// Aucune adresse n'est écrite dans un journal. Sans BREVO_API_KEY la route répond 503.
import { createHash } from 'node:crypto';
import { parisDay } from '../../../src/services/paris-day.js';
import { asRateLimitRequest, checkRateLimit } from '../../_utils/rate-limit.js';
import {
  CONFIRM_TTL_MS, brevoClient, cleanRegions, mailLink, mailSecret, openToken, parseTallySubmission, regionsLabel, renderConfirmMail,
  sealToken, tallySignatureOk, validEmail,
} from '../../_lib/anticipation/mail-list.js';
import { queryParam } from './note.js';

export const WEBHOOK_PER_MIN = 20;
export const LINK_PER_MIN = 20;
export const MAX_CONFIRMATIONS_PER_DAY = 150;
export const SAME_ADDRESS_GAP_MS = 10 * 60_000;

/** @type {{ day: string, count: number, last: Map<string, number> }} */
let confirmations = { day: '', count: 0, last: new Map() };
/** @type {{ key: string, client: ReturnType<typeof brevoClient> } | null} */
let cached = null;
/** @type {{ brevo?: any, secret?: Buffer } | null} */
let testDeps = null;

/** Réservé aux tests : compteurs remis à zéro, client Brevo et clé de jetons remplacés. */
export function __setMailDepsForTests(/** @type {{ brevo?: any, secret?: Buffer } | null} */ deps) {
  confirmations = { day: '', count: 0, last: new Map() };
  cached = null;
  testDeps = deps;
}

function brevo() {
  if (testDeps?.brevo) return testDeps.brevo;
  const key = process.env.BREVO_API_KEY;
  if (!key) return null;
  if (cached?.key !== key) cached = { key, client: brevoClient(key) };
  return cached.client;
}
const secret = async () => testDeps?.secret ?? mailSecret();

const esc = (/** @type {unknown} */ v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Petite page de réponse, lisible sans script. `action` : bouton qui renvoie le même lien en POST. */
function page(res, status, title, lines, action = null) {
  const button = action
    ? `<form method="post" action="${esc(action.url)}"><button type="submit">${esc(action.label)}</button></form>`
    : '<p><a href="/anticipation/note">Lire la note du jour</a></p>';
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · France Monitor</title>
<style>
body{margin:0;background:#f1f3f6;color:#14181f;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:520px;margin:9vh auto;padding:28px 30px 30px;background:#fff;border:1px solid #dde1e7}
.brand{font-size:14px;color:#4a5361;margin:0 0 18px}.brand strong{color:#14181f}
h1{font:700 24px/1.25 Georgia,"Times New Roman",serif;margin:0 0 14px}
p{margin:0 0 12px}a{color:#14181f}
button{font:600 15px/1 inherit;font-family:inherit;color:#fff;background:#14181f;border:0;border-radius:4px;padding:13px 18px;margin-top:8px;cursor:pointer}
button:focus-visible,a:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
@media (max-width:560px){main{margin:0;min-height:100vh;border:0;box-sizing:border-box}}
</style></head>
<body><main>
<p class="brand"><strong>France Monitor</strong> · Note d’anticipation, version bêta</p>
<h1>${esc(title)}</h1>
${lines.map((l) => `<p>${esc(l)}</p>`).join('\n')}
${button}
</main></body></html>`);
}

const json = (res, status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };

/** Demande venue du formulaire : envoie le mail de confirmation. */
async function onFormSubmission(req, res) {
  const rl = await checkRateLimit('note-mail-form', asRateLimitRequest(req), WEBHOOK_PER_MIN);
  if (!rl.allowed) { res.setHeader('Retry-After', String(rl.retryAfter)); return json(res, 429, { error: 'trop de demandes' }); }
  const signing = process.env.TALLY_SIGNING_SECRET;
  if (signing && !tallySignatureOk(req.body, req.headers?.['tally-signature'], signing)) return json(res, 401, { error: 'signature invalide' });
  const sub = parseTallySubmission(req.body);
  if (!sub) return json(res, 400, { error: 'envoi inexploitable (adresse, périmètre ou accord manquant)' });
  const client = brevo();
  if (!client) return json(res, 503, { error: 'envoi de mails non configuré' });

  const now = Date.now();
  const day = parisDay(now);
  if (confirmations.day !== day) confirmations = { day, count: 0, last: new Map() };
  const who = createHash('sha256').update(sub.email).digest('hex'); // empreinte en mémoire seulement
  const last = confirmations.last.get(who) ?? 0;
  if (now - last < SAME_ADDRESS_GAP_MS) return json(res, 200, { ok: true }); // même réponse : on ne dit pas si l'adresse a déjà demandé
  if (confirmations.count >= MAX_CONFIRMATIONS_PER_DAY) return json(res, 429, { error: 'trop de demandes aujourd’hui' });
  confirmations.count += 1;
  confirmations.last.set(who, now);

  const token = sealToken(await secret(), { e: sub.email, r: sub.regions, exp: now + CONFIRM_TTL_MS });
  const mail = renderConfirmMail({ confirmUrl: mailLink('confirm', token), regions: sub.regions });
  try {
    await client.send({ to: sub.email, subject: mail.subject, html: mail.html, text: mail.text });
  } catch (e) {
    confirmations.last.delete(who);
    console.error(`[note-mail] confirmation non envoyée : ${e instanceof Error ? e.message : String(e)}`);
    return json(res, 502, { error: 'mail de confirmation non envoyé' });
  }
  return json(res, 200, { ok: true });
}

export default async function handler(req, res) {
  const action = queryParam(req, 'a');
  const method = String(req.method ?? 'GET').toUpperCase();
  if (!action) {
    if (method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'méthode non autorisée' }); }
    return onFormSubmission(req, res);
  }
  if (action !== 'confirm' && action !== 'stop') return page(res, 400, 'Lien invalide', ['Ce lien n’est pas reconnu.']);
  if (method !== 'GET' && method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return json(res, 405, { error: 'méthode non autorisée' }); }
  const rl = await checkRateLimit('note-mail-link', asRateLimitRequest(req), LINK_PER_MIN);
  if (!rl.allowed) { res.setHeader('Retry-After', String(rl.retryAfter)); return page(res, 429, 'Trop de demandes', ['Réessayez dans une minute.']); }

  const token = queryParam(req, 't');
  const payload = openToken(await secret(), token);
  const email = payload?.e;
  if (!validEmail(email)) {
    return page(res, 400, 'Lien invalide ou expiré', action === 'confirm'
      ? ['Ce lien de confirmation n’est plus valable (il dure 7 jours).', 'Vous pouvez refaire la demande depuis la page de la note.']
      : ['Ce lien de désinscription n’est pas reconnu.', 'Écrivez-nous depuis la page Contact pour faire effacer votre adresse.']);
  }
  const regions = cleanRegions(payload?.r);
  const self = mailLink(action, /** @type {string} */ (token), '');

  if (method === 'GET') {
    return action === 'confirm'
      ? page(res, 200, 'Confirmez votre inscription', ['Vous recevrez chaque matin la note de 7 h par mail.', `Périmètre : ${regionsLabel(regions)}.`], { url: self, label: 'Confirmer mon inscription' })
      : page(res, 200, 'Se désinscrire de la note de 7 h', ['Vous ne recevrez plus la note par mail et votre adresse sera effacée.'], { url: self, label: 'Me désinscrire' });
  }

  const client = brevo();
  if (!client) return page(res, 503, 'Service indisponible', ['L’envoi de mails n’est pas configuré. Réessayez plus tard.']);
  try {
    if (action === 'confirm') {
      await client.subscribe(email, regions);
      return page(res, 200, 'Inscription confirmée', ['Vous recevrez la note chaque matin, peu après 7 h.', `Périmètre : ${regionsLabel(regions)}.`, 'Chaque message porte un lien pour se désinscrire.']);
    }
    await client.unsubscribe(email);
    return page(res, 200, 'Désinscription faite', ['Vous ne recevrez plus la note par mail. Votre adresse a été effacée.']);
  } catch (e) {
    console.error(`[note-mail] ${action} en échec : ${e instanceof Error ? e.message : String(e)}`);
    return page(res, 502, 'Demande non enregistrée', ['Le service de mail n’a pas répondu. Réessayez dans quelques minutes avec le même lien.']);
  }
}
