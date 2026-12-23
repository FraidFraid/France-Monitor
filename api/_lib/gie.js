// api/_lib/gie.js : appel commun aux deux API de GIE (AGSI, ALSI).
//
// GIE met parfois plus de 10 s à répondre : la route rendait alors 502 (décembre 2026, test de fumée en échec).
// Deux essais, puis les routes servent leur dernier relevé réussi (données journalières, datées par gasDayStart).

const ATTEMPTS = 2;
const TIMEOUT_MS = 10_000;

/** Au-delà, un relevé gardé n'est plus servi : la panne doit se voir. */
export const GIE_STALE_MAX_MS = 48 * 60 * 60_000;

/** GIE a répondu et refuse la demande (clé, adresse) : ni nouvel essai, ni relevé gardé, l'erreur doit se voir. */
export class GieRefusedError extends Error {
  /** @param {string} message @param {number} status */
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Réponse JSON de GIE (texte et objet). Lève GieRefusedError sur un refus, une Error simple sur une panne passagère.
 * @param {string} url
 * @param {string} apiKey
 * @returns {Promise<{ text: string, json: any }>}
 */
export async function fetchGie(url, apiKey) {
  let lastError = new Error('GIE injoignable');
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      const resp = await fetch(url, { headers: { 'x-key': apiKey }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!resp.ok) {
        if (resp.status < 500 && resp.status !== 429) throw new GieRefusedError(`HTTP ${resp.status}`, resp.status);
        throw new Error(`HTTP ${resp.status}`);
      }
      const text = await resp.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('réponse non JSON');
      }
      // GIE répond 200 avec { error, message } quand la clé est refusée.
      if (json?.error) throw new GieRefusedError(String(json.message || json.error), 502);
      return { text, json };
    } catch (err) {
      if (err instanceof GieRefusedError) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError;
}
