#!/usr/bin/env node
// scripts/send-note-mail.mjs : envoi de la note de 7 h par mail (minuteur fm-note-mail, 07:10, 07:40 et 08:40 heure de Paris). Les
// passages suivants ne font rien si la note du jour est déjà partie ; ils rattrapent une note figée en retard ou une panne de Brevo.
// Sans BREVO_API_KEY le script ne fait rien. Le journal ne porte que des nombres, jamais d'adresse.
import { brevoClient } from '../api/_lib/anticipation/mail-list.js';
import { sendDailyNote } from '../api/_lib/anticipation/mail-send.js';

const key = process.env.BREVO_API_KEY;
if (!key) {
  console.log('[note-mail] inactif : BREVO_API_KEY absente');
  process.exit(0);
}
const root = process.env.ANTICIPATION_DIR || '/var/lib/francemonitor/data/anticipation';
try {
  const r = await sendDailyNote({ root, brevo: brevoClient(key) });
  console.log(`[note-mail] ${r.day} : ${r.status} (envoyés ${r.sent}, en échec ${r.failed}, au-delà du quota ${r.skipped})`);
  process.exit(r.status === 'échec' ? 1 : 0);
} catch (e) {
  console.error(`[note-mail] arrêt : ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
