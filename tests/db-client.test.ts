import { describe, it, expect } from 'vitest';
// @ts-expect-error : module JS sans déclaration de types
import { isNeonUrl, openDb, sqlFromPool } from '../api/_lib/db.js';

// Base sur la VM (décembre 2026) : même forme d'appel que le pilote Neon, sur un PostgreSQL ordinaire.
describe('client PostgreSQL', () => {
  it('ne garde le pilote Neon que pour une adresse neon.tech', () => {
    expect(isNeonUrl('postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require')).toBe(true);
    expect(isNeonUrl('postgresql://fm:p@127.0.0.1:5432/francemonitor')).toBe(false);
    expect(isNeonUrl('postgresql://fm:p@neon.tech.exemple.fr/db')).toBe(false);
    expect(isNeonUrl('pas une adresse')).toBe(false);
  });

  it('rend le même client pour la même adresse (un seul groupe de connexions)', () => {
    const url = 'postgresql://fm:p@127.0.0.1:1/x';
    expect(openDb(url)).toBe(openDb(url));
  });

  it('passe chaque valeur en paramètre et rend les lignes', async () => {
    const calls: Array<[string, unknown[] | undefined]> = [];
    const sql = sqlFromPool({
      query: async (text: string, params?: unknown[]) => { calls.push([text, params]); return { rows: [{ ok: 1 }] }; },
    });
    expect(await sql`SELECT ${"a'; DROP TABLE x"} , ${[1, 2]}::bigint[]`).toEqual([{ ok: 1 }]);
    expect(await sql.query('SELECT $1', ['b'])).toEqual([{ ok: 1 }]);
    expect(calls).toEqual([
      ['SELECT $1 , $2::bigint[]', ["a'; DROP TABLE x", [1, 2]]],
      ['SELECT $1', ['b']],
    ]);
  });
});
