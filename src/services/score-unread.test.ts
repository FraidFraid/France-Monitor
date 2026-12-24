// score-unread.test.ts : une source muette ne fait jamais monter la note (24/12/2026).
import { describe, expect, it } from 'vitest';
import { buildFranceCountrySnapshot, type FranceRawData } from './france-country-intel.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
function raw(over: Partial<FranceRawData> = {}): FranceRawData {
  return {
    newsItems: [], isnrData: null, cyber: null, meteoAlerts: [], floodSegments: [], railTrains: [], roadEvents: [], urbanJamCount: 9,
    telecomOutages: null, cableAlerts: [], gnssDegraded: null, militaryFlightsCount: 0, maritimeCount: 0, activeFires: [],
    marketData: [], ecowattResponse: null, gasState: null, nuclearState: null, eolienLive: null, aisAnomalies: [], timeline: { days: [], lanes: [] },
    briefLang: 'fr', oilDashboard: null, fuelTensionDashboard: null, ...over,
  };
}
const at = (unread: string[]) => buildFranceCountrySnapshot(raw({ unread: new Set(unread) }), { nowMs: NOW } as never);

describe('source non lue', () => {
  it('sort de la moyenne du pilier au lieu de compter pour zéro', () => {
    const all = at([]); const partial = at(['ecowatt', 'carburants', 'petrole', 'telecom']);
    const c = (s: typeof all): number => s.scoreBreakdown.pillars.find((p) => p.key === 'continuity')!.value;
    expect(c(all)).toBeGreaterThan(0);
    expect(c(partial)).toBeGreaterThan(c(all));
    expect(partial.score).toBeLessThanOrEqual(all.score);
  });
  it('toutes les sources d’un pilier muettes : pression 0, jamais NaN', () => {
    expect(Number.isFinite(at(['ecowatt', 'carburants', 'petrole', 'telecom', 'trains', 'routes', 'vigilance', 'crues', 'cyber', 'militaire', 'presse', 'isnr', 'finance', 'feux', 'cables']).score)).toBe(true);
  });
});
