// tests/anticipation-weather-odds.test.ts : chances d'une vigilance de J+2 à J+6 (23/12/2026).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOutlook } from '../api/_lib/anticipation/outlook.js';
import { binOf, featureOf } from '../api/_lib/anticipation/weather-feature.js';
import { BINS, CUTS, POINTS, WEATHER_ODDS_META } from '../api/_lib/anticipation/weather-odds-data.js';
import { MIN_DAYS, weatherChance } from '../api/_lib/anticipation/weather-odds.js';
import { __resetWeatherAheadForTests, forecastUrl, loadWeatherAhead, parseForecast } from '../api/_lib/weather-ahead.js';

const w = (over = {}) => ({ gust: 20, rain: 0, tmax: 15, tmin: 8, ...over });
const NOW = Date.parse('2026-12-23T18:00:00Z');
const cuts = CUTS as Record<string, Record<string, number[]>>;

describe('table des chances', () => {
  it('96 départements, tranches croissantes, comptes cohérents', () => {
    expect(WEATHER_ODDS_META.depts).toBe(96);
    expect(Object.keys(POINTS)).toHaveLength(96);
    for (const [key, byDept] of Object.entries(cuts)) {
      if (!key.startsWith('2')) expect(Object.keys(byDept)).toHaveLength(96);
      for (const c of Object.values(byDept)) expect([...c].sort((a, b) => a - b)).toEqual(c);
      for (const [n, y, o] of (BINS as Record<string, number[][]>)[key]) { expect(y).toBeLessThanOrEqual(n); expect(o).toBeLessThanOrEqual(y); }
    }
  });
  it('contrôle 2026 : gain d’au moins 15 %, et jamais trop sûr de plus de 5 points', () => {
    for (const key of Object.keys(BINS)) {
      const c = (WEATHER_ODDS_META.control as Record<string, Record<string, { gain: number; announced: number | null; observed: number | null }>>)[key];
      for (const x of [c.yellow, ...(WEATHER_ODDS_META.orange.includes(key) ? [c.orange] : [])]) {
        expect(x.gain).toBeGreaterThanOrEqual(15);
        if (x.announced !== null && x.observed !== null) expect(x.announced - x.observed).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe('weatherChance', () => {
  it('une tempête prévue vaut plus qu’un jour calme', () => {
    const calm = weatherChance(1, '33', '2026-12-26', 3, w()), storm = weatherChance(1, '33', '2026-12-26', 3, w({ gust: 130 }));
    expect(calm?.yellow ?? 0).toBeLessThan(5);
    expect(storm?.yellow).toBeGreaterThan(60);
    expect(storm?.days).toBeGreaterThanOrEqual(MIN_DAYS);
  });
  it('rien au-delà de l’échéance mesurée, hors saison, pour demain, ou sans valeur', () => {
    expect(weatherChance(1, '33', '2026-12-28', 5, w({ gust: 130 }))).toBeNull();
    expect(weatherChance(6, '33', '2026-12-26', 3, w({ tmax: 40, tmin: 25 }))).toBeNull();
    expect(weatherChance(6, '33', '2026-07-26', 6, w({ tmax: 41, tmin: 25 }))?.yellow).toBeGreaterThan(60);
    expect(weatherChance(1, '33', '2026-12-24', 1, w({ gust: 130 }))).toBeNull();
    expect(weatherChance(1, '33', '2026-12-26', 3, w({ gust: null }))).toBeNull();
  });
  it('même classement que l’archive', () => {
    expect([binOf([1, 2, 3], 0), binOf([1, 2, 3], 2), binOf([1, 2, 3], 9)]).toEqual([0, 2, 3]);
    expect(featureOf(6, w({ tmax: 40, tmin: 20 }))).toBe(30);
  });
});

describe('calendrier', () => {
  const ahead = { depts: { 33: Object.fromEntries(['2026-12-24', '2026-12-25', '2026-12-26'].map((d) => [d, w({ gust: 130 })])) } };
  it('seulement après le dernier jour de vigilance, sans niveau, ni case ni cumul', () => {
    const o = buildOutlook({ ahead }, NOW);
    expect(o.factors.map((f) => f.id)).toEqual(['tendance:33:1:2026-12-25', 'tendance:33:1:2026-12-26']);
    expect(o.factors[0]).toMatchObject({ level: null, domain: 'meteo' });
    expect(o.factors[0].title).toMatch(/^Vigilance vent.* possible : jaune ou plus .*fois sur 100$/);
    expect(o.cells).toEqual([]);
    const vigilance = { periods: [{ begin: '2026-12-24T23:00:00Z', end: '2026-12-25T23:00:00Z', departments: [] }] };
    expect(buildOutlook({ ahead, vigilance }, NOW).factors.map((f) => f.days[0])).toEqual(['2026-12-26']);
  });
});

describe('loadWeatherAhead', () => {
  const points = { '01': [5.22, 46], '33': [-0.58, 44.8] };
  const reply = (n: number) => Array.from({ length: n }, () => ({ daily: { time: ['2026-12-25'], wind_gusts_10m_max: [50], precipitation_sum: [null], temperature_2m_max: [10], temperature_2m_min: [2] } }));
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); __resetWeatherAheadForTests(); });
  it('une seule demande, gardée 3 h, puis l’ancienne si la source tombe, 12 h au plus', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(reply(2)))).mockImplementation(async () => new Response('', { status: 429 }));
    vi.stubGlobal('fetch', get);
    expect((await loadWeatherAhead(points, NOW)).depts['33']['2026-12-25']).toEqual({ gust: 50, rain: null, tmax: 10, tmin: 2 });
    await loadWeatherAhead(points, NOW + 3_600_000);
    expect(get).toHaveBeenCalledTimes(1);
    expect((await loadWeatherAhead(points, NOW + 4 * 3_600_000)).readAt).toBe(new Date(NOW).toISOString());
    await expect(loadWeatherAhead(points, NOW + 13 * 3_600_000)).rejects.toThrow('429');
  });
  it('refuse une réponse incomplète ; longitude et latitude dans le bon ordre', () => {
    expect(() => parseForecast(reply(1), ['01', '33'], NOW)).toThrow('incomplète');
    expect(forecastUrl(['01', '33'], points)).toContain('latitude=46,44.8&longitude=5.22,-0.58');
  });
});
