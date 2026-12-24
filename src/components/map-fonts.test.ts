// src/components/map-fonts.test.ts : polices des étiquettes de carte (24/12/2026). Le fond de carte ne fournit pas toutes les polices :
// « Open Sans Semibold » et « Noto Sans Bold » répondaient 404, les étiquettes de plus de dix couches ne s'affichaient pas.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Polices vérifiées chez le fournisseur du fond de carte (tiles.basemaps.cartocdn.com/fonts). */
const SERVED = new Set(['Open Sans Bold', 'Open Sans Regular', 'Noto Sans Regular']);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [join(dir, e.name)] : []));
}

describe('étiquettes de carte', () => {
  it('toutes les polices demandées existent', () => {
    const asked = files(import.meta.dirname).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/'((?:Open Sans|Noto Sans|Montserrat)[A-Za-z ]*)'/g)].map((m) => m[1]!));
    expect(asked.length).toBeGreaterThan(10);
    expect(asked.filter((f) => !SERVED.has(f))).toEqual([]);
  });
});
