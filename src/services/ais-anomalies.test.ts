// Anomalies AIS (revue finale I1) : un bâtiment de la Marine nationale, reconnu par un registre public, par son propre message
// (NAVY_MMSI_SET) ou par la règle FX2 (type 35 ou nom « FRENCH WARSHIP » sous pavillon français), ne déclenche jamais « Silence
// radio » ni « Rendezvous suspect » ; un navire civil à risque élevé reste suivi.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAisAnomalyState, detectAisAnomalies } from './ais-anomalies.ts';
import { registerAisNavyIdentity, resetAisNavyIdentities, type MilitaryShip } from './military-ships.ts';

const T0 = Date.parse('2026-10-05T10:00:00Z');
const MIN = 60_000;

/** Navire au large du golfe de Gascogne (loin de tout port français), en route. */
function ship(mmsi: string, over: Partial<MilitaryShip> = {}): MilitaryShip {
  return { id: mmsi, name: `NAVIRE ${mmsi}`, type: 'n.d.', role: 'n.d.', mmsi, lat: 46.5, lon: -6.5, speed: 8, lastSeen: T0, ...over };
}

describe('anomalies AIS : Marine nationale jamais retenue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    clearAisAnomalyState();
    resetAisNavyIdentities();
  });
  afterEach(() => {
    vi.useRealTimers();
    clearAisAnomalyState();
    resetAisNavyIdentities();
  });

  it('bâtiment identifié par son propre message, muet 15 min : aucune anomalie', () => {
    expect(registerAisNavyIdentity('227123456', 35, 'FS PROVENCE', T0)).toBe(true);
    expect(detectAisAnomalies([ship('227123456', { name: 'FS PROVENCE' })])).toEqual([]);
    vi.setSystemTime(T0 + 15 * MIN);
    expect(detectAisAnomalies([])).toEqual([]);
  });

  it('nom « FRENCH WARSHIP » ou type 35 sous pavillon français, même à risque élevé et muet 30 min : aucune anomalie', () => {
    const named = ship('227000001', { name: 'FRENCH WARSHIP 12', riskLevel: 'high' });
    const typed = ship('540000018', { name: 'BATIMENT', shipType: 35, riskLevel: 'critical' });
    expect(detectAisAnomalies([named, typed])).toEqual([]);
    vi.setSystemTime(T0 + 30 * MIN);
    expect(detectAisAnomalies([])).toEqual([]);
  });

  it('navire à risque élevé à moins de 2 km d\'un bâtiment de la Marine : aucun rendez-vous', () => {
    registerAisNavyIdentity('227123456', 35, 'FS PROVENCE', T0);
    const tanker = ship('412000001', { name: 'PETROLIER', riskLevel: 'high' });
    const provence = ship('227123456', { name: 'FS PROVENCE', lat: 46.505 });
    const warship = ship('227000001', { name: 'FRENCH WARSHIP 12', lat: 46.495 });
    expect(detectAisAnomalies([tanker, provence, warship])).toEqual([]);
  });

  it('rendez-vous entre civils : signalé si les deux positions sont du même moment, jamais à 15 min d\'écart', () => {
    const tanker = ship('412000001', { name: 'PETROLIER', riskLevel: 'high' });
    const cargo = ship('636000001', { name: 'CARGO', lat: 46.505 });
    expect(detectAisAnomalies([tanker, { ...cargo, lastSeen: T0 - 15 * MIN }])).toEqual([]);
    expect(detectAisAnomalies([tanker, cargo]).map((a) => [a.type, a.severity])).toEqual([['rendezvous', 'medium']]);
  });

  it('navire à risque élevé qui disparaît : jamais un signal (trou de réception)', () => {
    expect(detectAisAnomalies([ship('412000001', { riskLevel: 'critical' })])).toEqual([]);
    vi.setSystemTime(T0 + 45 * MIN);
    expect(detectAisAnomalies([])).toEqual([]);
  });
});
