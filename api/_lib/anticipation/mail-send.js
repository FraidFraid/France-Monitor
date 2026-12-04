// api/_lib/anticipation/mail-send.js : envoi quotidien de la note de 7 h aux abonnés (04/12/2026), lancé par scripts/send-note-mail.mjs
// (minuteur fm-note-mail). Une note par jour et par abonné, restreinte à son périmètre ; un témoin par jour empêche tout double envoi.
// Aucune adresse n'est écrite : le témoin et le journal ne portent que des nombres.
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parisDay } from '../../../src/services/paris-day.js';
import { readNote } from './note.js';
import { renderNoteMail } from './note-mail.js';
import { mailDir, mailLink, mailSecret, sealToken } from './mail-list.js';

/** Palier gratuit de Brevo : 300 messages par jour. On en garde pour les confirmations d'inscription. */
export const MAX_DAILY_SENDS = 270;
const KEEP_MARKERS_DAYS = 30;

/**
 * @param {{ root: string, now?: number, brevo: { subscribers: () => Promise<{ email: string, regions: string[] }[]>, send: (m: any) => Promise<void> }, pause?: number }} o
 * @returns {Promise<{ status: 'envoyé'|'déjà envoyé'|'note absente'|'aucun abonné'|'échec', day: string, sent: number, failed: number, skipped: number }>}
 */
export async function sendDailyNote({ root, now = Date.now(), brevo, pause = 120 }) {
  const day = parisDay(now);
  const base = { day, sent: 0, failed: 0, skipped: 0 };
  const note = await readNote(root, day);
  if (!note || note.day !== day) return { status: 'note absente', ...base };

  const dir = mailDir(root);
  await mkdir(dir, { recursive: true });
  const marker = path.join(dir, `sent-${day}.json`);
  try { await writeFile(marker, `${JSON.stringify({ day, startedAt: new Date(now).toISOString() })}\n`, { flag: 'wx' }); } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code === 'EEXIST') return { status: 'déjà envoyé', ...base };
    throw e;
  }

  let subscribers;
  try { subscribers = await brevo.subscribers(); } catch (e) {
    await unlink(marker).catch(() => {}); // rien n'est parti : le passage suivant du minuteur réessaie
    throw e;
  }
  const secret = await mailSecret(dir);
  const targets = subscribers.slice(0, MAX_DAILY_SENDS);
  const result = { ...base, skipped: subscribers.length - targets.length };
  for (const s of targets) {
    const stop = mailLink('stop', sealToken(secret, { e: s.email }));
    const mail = renderNoteMail(note, { unsubscribeUrl: stop, regions: s.regions });
    try {
      await brevo.send({
        to: s.email, subject: mail.subject, html: mail.html, text: mail.text,
        headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      result.sent += 1;
    } catch { result.failed += 1; }
    if (pause > 0) await new Promise((r) => setTimeout(r, pause));
  }

  if (targets.length > 0 && result.sent === 0) {
    await unlink(marker).catch(() => {}); // tout a échoué (panne Brevo) : nouvel essai au passage suivant
    return { status: 'échec', ...result };
  }
  await writeFile(marker, `${JSON.stringify({ day, startedAt: new Date(now).toISOString(), sent: result.sent, failed: result.failed, skipped: result.skipped })}\n`);
  const limit = parisDay(now - KEEP_MARKERS_DAYS * 86_400_000);
  for (const name of await readdir(dir).catch(() => [])) {
    const m = /^sent-(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
    if (m && m[1] < limit) await unlink(path.join(dir, name)).catch(() => {});
  }
  return { status: targets.length === 0 ? 'aucun abonné' : 'envoyé', ...result };
}
