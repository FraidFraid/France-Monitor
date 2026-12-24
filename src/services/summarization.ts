/**
 * summarization.ts — The summarization fallback chain for FranceMonitor.
 * 1. Ollama local (mistral:instruct) -> max privacy, local
 * 2. Groq cloud (llama3) -> if Groq key exists and Ollama is down
 * Sans réponse : pas de résumé, l'article garde son texte. L'IA embarquée dans le navigateur a été retirée le 24/12/2026 (modèle
 * anglophone lourd, en échec chez les visiteurs).
 */

import { noEmDash } from './typography.ts';

const inFlightSummaries = new Map<string, Promise<string | undefined>>();

// TTL de sécurité : si une promesse ne se résout jamais, l'entrée est purgée après 60s.
const IN_FLIGHT_TTL_MS = 60_000;

const OLLAMA_URL = import.meta.env.VITE_OLLAMA_URL ?? 'http://localhost:11434/api/generate';
const OLLAMA_MODEL = 'mistral:instruct';

// Set VITE_USE_OLLAMA=true in .env.local to enable Ollama calls (disabled by default in prod)
const USE_OLLAMA = import.meta.env.VITE_USE_OLLAMA === 'true';

export async function summarizeWithFallback(text: string): Promise<string | undefined> {
    const cleanText = text.trim();
    if (!cleanText) return undefined;

    const cacheKey = cleanText.replace(/\s+/g, ' ').slice(0, 4000);
    const existing = inFlightSummaries.get(cacheKey);
    if (existing) return existing;

    const promise: Promise<string | undefined> = summarizeWithFallbackUncached(cleanText).then((r) => (r === undefined ? r : noEmDash(r)))
        .finally(() => {
            // ttlTimer est toujours affecté avant le premier microtask.
            clearTimeout(ttlTimer);
            if (inFlightSummaries.get(cacheKey) === promise) {
                inFlightSummaries.delete(cacheKey);
            }
        });
    inFlightSummaries.set(cacheKey, promise);

    // TTL de sécurité : purge l'entrée même si la promesse ne se résout jamais.
    const ttlTimer = setTimeout(() => {
        if (inFlightSummaries.get(cacheKey) === promise) {
            inFlightSummaries.delete(cacheKey);
        }
    }, IN_FLIGHT_TTL_MS);

    return promise;
}

async function summarizeWithFallbackUncached(text: string): Promise<string | undefined> {
    // 1. Ollama local
    if (USE_OLLAMA) {
        try {
            const ollamaRes = await fetch(OLLAMA_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: OLLAMA_MODEL,
                    prompt: `Fais un résumé ultra-court (max 1 phrase) de cet événement français en gardant seulement les faits.\n\nTexte: ${text}\nRésumé:`,
                    stream: false
                }),
                signal: AbortSignal.timeout(5000)
            });

            if (ollamaRes.ok) {
                const data = await ollamaRes.json() as { response?: string };
                if (data.response) {
                    return data.response.trim();
                }
            }
        } catch (err) {
            console.warn('[Summarization] Ollama error, fallback to Groq proxy:', err instanceof Error ? err.message : err);
        }
    }

    // 2. Groq via proxy serveur (clé jamais exposée côté client)
    try {
        const proxyRes = await fetch('/api/intelligence/v1/summarize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
            signal: AbortSignal.timeout(10000),
        });
        const data = await proxyRes.json() as { summary?: string };
        if (data.summary) {
            return data.summary;
        }
    } catch (err) {
        console.warn('[Summarization] Groq proxy error:', err instanceof Error ? err.message : err);
    }

    return undefined;
}
