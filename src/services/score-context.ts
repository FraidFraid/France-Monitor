// src/services/score-context.ts : situe la note nationale par rapport à l'habitude (24/12/2026). « 85 » seul se lit comme une note
// d'examen ; ce module dit si c'est plus calme ou plus agité que les 30 derniers jours. Les relevés de la VM sont RECALCULÉS avec la
// formule du moment à partir de leurs piliers : on compare la même mesure, jamais d'anciennes notes plafonnées autrement. Pur.
import { scoreFromPillars, situationsForScore } from './france-country-intel.ts';
import type { SituationSeverity, SituationType } from '../types/index.ts';

export interface ScoreRecord {
  capturedAt: string;
  axes: { continuity: number; security: number; signal: number; defense: number };
  situations: ReadonlyArray<{ type: SituationType; severity: SituationSeverity }>;
  coverage?: { read: number; total: number };
}

export interface ScoreHabit { low: number; high: number; calmerThan: number; days: number; delta24h: number | null }

/** Sous ce nombre de relevés complets (un par 6 h), rien n'est dit de l'habitude : 15 jours. */
export const MIN_RECORDS = 60;
const DAY = 86_400_000;

export function scoreHabit(records: readonly ScoreRecord[], score: number, now: number): ScoreHabit | null {
  const list = records
    .filter((r) => !r.coverage || r.coverage.read >= r.coverage.total)
    .map((r) => ({ at: Date.parse(r.capturedAt), v: scoreFromPillars({ ...r.axes, shock: 0 }, situationsForScore(r.situations)).score }))
    .filter((r) => Number.isFinite(r.at) && r.at < now);
  if (list.length < MIN_RECORDS) return null;
  const v = list.map((r) => r.v).sort((a, b) => a - b);
  const at = (q: number): number => v[Math.round(q * (v.length - 1))]!;
  // À égalité, un demi-point chacun : une note habituelle tombe à 50, pas à 100.
  const below = v.filter((x) => x < score).length + v.filter((x) => x === score).length / 2;
  const dayAgo = list.reduce<{ at: number; v: number } | null>((b, r) => (Math.abs(r.at - (now - DAY)) < Math.abs((b?.at ?? 0) - (now - DAY)) ? r : b), null);
  return {
    low: at(0.1), high: at(0.9), calmerThan: Math.round((below / v.length) * 100), days: Math.round((now - Math.min(...list.map((r) => r.at))) / DAY),
    delta24h: dayAgo && Math.abs(dayAgo.at - (now - DAY)) <= 4 * 3_600_000 ? score - dayAgo.v : null,
  };
}

/** Phrase affichée sous la note. */
export function habitText(h: ScoreHabit, score: number, lang: 'fr' | 'en'): string {
  const fr = score > h.high ? 'plus calme que d’habitude' : score < h.low ? 'plus agité que d’habitude' : 'dans l’habitude';
  const en = score > h.high ? 'calmer than usual' : score < h.low ? 'more disrupted than usual' : 'within the usual range';
  return lang === 'fr'
    ? `${fr.charAt(0).toUpperCase()}${fr.slice(1)} : la note va le plus souvent de ${h.low} à ${h.high} depuis ${h.days}\u00a0jours.`
    : `${en.charAt(0).toUpperCase()}${en.slice(1)}: the index mostly ranged from ${h.low} to ${h.high} over ${h.days}\u00a0days.`;
}
