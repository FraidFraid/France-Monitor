// Note de 7 h par mail : inscription en deux temps, désinscription, envoi quotidien (04/12/2026).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
// @ts-expect-error module JS sans types
import * as list from '../api/_lib/anticipation/mail-list.js';
// @ts-expect-error module JS sans types
import { sendDailyNote, MAX_DAILY_SENDS } from '../api/_lib/anticipation/mail-send.js';
// @ts-expect-error module JS sans types
import handler, { __setMailDepsForTests, MAX_CONFIRMATIONS_PER_DAY } from '../api/_handlers/anticipation/mail.js';
// @ts-expect-error module JS sans types
import { parisDay } from '../src/services/paris-day.js';

vi.mock('../api/_utils/rate-limit.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  checkRateLimit: vi.fn(async () => ({ allowed: true, remaining: 10, retryAfter: 0 })),
}));

const tally = (email: string, picked: string[], consent = true) => ({
  eventType: 'FORM_RESPONSE',
  data: {
    formId: '5X1oWv',
    fields: [
      { key: 'q1', label: 'Votre adresse mail', type: 'INPUT_EMAIL', value: email },
      {
        key: 'q2', label: 'Votre périmètre', type: 'CHECKBOXES',
        options: [{ id: 'fr', text: 'France entière' }, { id: 'occ', text: 'Occitanie' }, { id: 'paca', text: 'Provence-Alpes-Côte d’Azur' }, { id: 'idf', text: 'Île-de-France' }],
        value: picked,
      },
      { key: 'q2_occ', label: 'Votre périmètre (Occitanie)', type: 'CHECKBOXES', value: picked.includes('occ') },
      { key: 'q3', label: 'Votre accord', type: 'CHECKBOXES', options: [{ id: 'ok', text: "J'accepte de recevoir la note de 7 h par mail" }], value: consent ? ['ok'] : [] },
    ],
  },
});

interface FakeRes { statusCode: number; headers: Record<string, string>; body: string; setHeader(k: string, v: string): void; status(c: number): FakeRes; json(b: unknown): void; end(b?: string): void }
const fakeRes = (): FakeRes => ({
  statusCode: 200, headers: {}, body: '',
  setHeader(k, v) { this.headers[k.toLowerCase()] = String(v); },
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = JSON.stringify(b); },
  end(b) { this.body = b ?? ''; },
});
const call = async (method: string, query: Record<string, string>, body?: unknown) => {
  const res = fakeRes();
  await handler({ method, query, headers: { 'content-type': 'application/json' }, body, url: '/api/anticipation/mail' }, res);
  return res;
};

describe('jetons et lecture du formulaire', () => {
  const secret = randomBytes(32);

  it('scelle l’adresse : jeton opaque, refusé s’il est modifié ou expiré', () => {
    const token = list.sealToken(secret, { e: 'lea@example.org', r: ['76'], exp: 2_000 });
    expect(token).not.toContain('lea');
    expect(Buffer.from(token, 'base64url').toString('latin1')).not.toContain('lea@example.org');
    expect(list.openToken(secret, token, 1_000)).toMatchObject({ e: 'lea@example.org', r: ['76'] });
    expect(list.openToken(secret, token, 3_000)).toBeNull();
    expect(list.openToken(secret, `${token.slice(0, -2)}AA`, 1_000)).toBeNull();
    expect(list.openToken(randomBytes(32), token, 1_000)).toBeNull();
    expect(list.openToken(secret, 'n’importe quoi', 1_000)).toBeNull();
  });

  it('garde la même clé d’un appel à l’autre', async () => {
    const dir = path.join(await mkdtemp(path.join(tmpdir(), 'fm-mail-')), 'mail');
    const a = await list.mailSecret(dir);
    expect(a).toHaveLength(32);
    expect((await list.mailSecret(dir)).equals(a)).toBe(true);
  });

  it('lit adresse, régions et accord d’un envoi Tally', () => {
    expect(list.parseTallySubmission(tally(' Lea@Example.org ', ['paca', 'occ']))).toEqual({ email: 'lea@example.org', regions: ['76', '93'] });
    expect(list.parseTallySubmission(tally('lea@example.org', ['fr', 'occ']))).toEqual({ email: 'lea@example.org', regions: [] });
    expect(list.parseTallySubmission(tally('lea@example.org', ['occ'], false))).toBeNull(); // sans accord
    expect(list.parseTallySubmission(tally('lea@example.org', []))).toBeNull(); // sans périmètre
    expect(list.parseTallySubmission(tally('pas une adresse', ['fr']))).toBeNull();
    expect(list.parseTallySubmission({ eventType: 'AUTRE' })).toBeNull();
  });

  it('écrit le périmètre pour Brevo et le relit', () => {
    expect(list.regionsToAttribute([])).toBe('FR');
    expect(list.regionsFromAttribute('FR')).toEqual([]);
    expect(list.regionsFromAttribute('93, 76,inconnu')).toEqual(['76', '93']);
    expect(list.regionsLabel(['76', '93'])).toBe('Occitanie, Provence-Alpes-Côte d’Azur');
  });

  it('mail de confirmation : lien, périmètre, aucun tiret cadratin', () => {
    const mail = list.renderConfirmMail({ confirmUrl: 'https://www.francemonitor.com/api/anticipation/mail?a=confirm&t=abc', regions: ['76'] });
    expect(mail.html).toContain('a=confirm&amp;t=abc');
    expect(mail.text).toContain('a=confirm&t=abc');
    expect(mail.html).toContain('Occitanie');
    expect(mail.subject + mail.html + mail.text).not.toContain('—');
  });

  it('vérifie la signature Tally', () => {
    const body = tally('lea@example.org', ['fr']);
    expect(list.tallySignatureOk(body, 'faux', 's')).toBe(false);
    expect(list.tallySignatureOk(body, undefined, 's')).toBe(false);
  });
});

describe('route /api/anticipation/mail', () => {
  const secret = randomBytes(32);
  const brevo = { send: vi.fn(async (_m: { to: string; text: string }) => {}), subscribe: vi.fn(async () => {}), unsubscribe: vi.fn(async () => {}) };
  beforeEach(() => {
    for (const f of Object.values(brevo)) f.mockClear();
    __setMailDepsForTests({ brevo, secret });
    delete process.env.TALLY_SIGNING_SECRET;
  });
  const tokenOf = () => /[?&]t=([\w-]+)/.exec(brevo.send.mock.calls[0]![0].text)![1]!;

  it('inscription en deux temps : rien n’est inscrit avant le bouton de confirmation', async () => {
    const res = await call('POST', {}, tally('lea@example.org', ['occ']));
    expect(res.statusCode).toBe(200);
    expect(brevo.send).toHaveBeenCalledTimes(1);
    expect(brevo.send.mock.calls[0]![0].to).toBe('lea@example.org');
    expect(brevo.subscribe).not.toHaveBeenCalled();

    const shown = await call('GET', { a: 'confirm', t: tokenOf() });
    expect(shown.statusCode).toBe(200);
    expect(shown.body).toContain('<form method="post"');
    expect(shown.body).toContain('Occitanie');
    expect(shown.body).not.toContain('lea@example.org');
    expect(shown.headers['cache-control']).toBe('no-store');
    expect(brevo.subscribe).not.toHaveBeenCalled(); // un simple chargement du lien n'inscrit pas

    const done = await call('POST', { a: 'confirm', t: tokenOf() });
    expect(done.body).toContain('Inscription confirmée');
    expect(brevo.subscribe).toHaveBeenCalledWith('lea@example.org', ['76']);
  });

  it('une seule confirmation par adresse en 10 min, plafond par jour', async () => {
    await call('POST', {}, tally('lea@example.org', ['fr']));
    const again = await call('POST', {}, tally('lea@example.org', ['fr']));
    expect(again.statusCode).toBe(200);
    expect(brevo.send).toHaveBeenCalledTimes(1);
    for (let i = 0; i < MAX_CONFIRMATIONS_PER_DAY; i++) await call('POST', {}, tally(`a${i}@example.org`, ['fr']));
    expect(brevo.send).toHaveBeenCalledTimes(MAX_CONFIRMATIONS_PER_DAY);
    expect((await call('POST', {}, tally('dernier@example.org', ['fr']))).statusCode).toBe(429);
  });

  it('refuse un envoi inexploitable, une signature fausse, un jeton faux', async () => {
    expect((await call('POST', {}, { eventType: 'FORM_RESPONSE', data: { fields: [] } })).statusCode).toBe(400);
    expect((await call('GET', {})).statusCode).toBe(405);
    expect((await call('GET', { a: 'confirm', t: 'x'.repeat(60) })).statusCode).toBe(400);
    expect((await call('POST', { a: 'stop', t: 'x'.repeat(60) })).statusCode).toBe(400);
    expect((await call('GET', { a: 'autre', t: 'x' })).statusCode).toBe(400);
    process.env.TALLY_SIGNING_SECRET = 'secret-de-test';
    expect((await call('POST', {}, tally('lea@example.org', ['fr']))).statusCode).toBe(401);
    expect(brevo.send).not.toHaveBeenCalled();
    expect(brevo.unsubscribe).not.toHaveBeenCalled();
  });

  it('désinscription : page avec bouton, puis effacement', async () => {
    const t = list.sealToken(secret, { e: 'lea@example.org' });
    const shown = await call('GET', { a: 'stop', t });
    expect(shown.body).toContain('Me désinscrire');
    expect(brevo.unsubscribe).not.toHaveBeenCalled();
    const done = await call('POST', { a: 'stop', t });
    expect(done.body).toContain('Désinscription faite');
    expect(brevo.unsubscribe).toHaveBeenCalledWith('lea@example.org');
  });

  it('sans clé Brevo : 503', async () => {
    __setMailDepsForTests({ secret });
    const before = process.env.BREVO_API_KEY;
    delete process.env.BREVO_API_KEY;
    expect((await call('POST', {}, tally('lea@example.org', ['fr']))).statusCode).toBe(503);
    if (before) process.env.BREVO_API_KEY = before;
  });
});

describe('envoi quotidien', () => {
  const now = Date.parse('2026-12-04T06:12:00Z'); // 07:12 à Paris
  const day = parisDay(now);
  const note = {
    day, generatedAt: '2026-12-04T06:00:00.000Z', degraded: [], bluf: 'Aujourd’hui : rien à signaler.', week: [], sinceYesterday: { opened: [], closed: [] },
    today: [{ id: 's1', ruleId: 'r', title: 'Saturation des transports', word: 'possibilite_reelle', why: '2 sources', zone: { dept: ['31'], communes: ['Toulouse'] }, chain: [], unknowns: [], bascules: [], disconfirmers: [], verify: [] }],
  };
  const setup = async (withNote = true) => {
    const root = await mkdtemp(path.join(tmpdir(), 'fm-note-'));
    await mkdir(path.join(root, 'notes'), { recursive: true });
    if (withNote) await writeFile(path.join(root, 'notes', `${day}.json`), JSON.stringify(note));
    return root;
  };
  const people = [{ email: 'a@example.org', regions: [] }, { email: 'b@example.org', regions: ['53'] }];

  it('une note par abonné, à son périmètre, avec son lien de désinscription', async () => {
    const root = await setup();
    const sent: { to: string; subject: string; html: string; headers: Record<string, string> }[] = [];
    const brevo = { subscribers: async () => people, send: async (m: (typeof sent)[number]) => { sent.push(m); } };
    const r = await sendDailyNote({ root, now, brevo, pause: 0 });
    expect(r).toMatchObject({ status: 'envoyé', sent: 2, failed: 0, skipped: 0 });
    expect(sent[0]!.html).toContain('Saturation des transports');
    expect(sent[1]!.subject).toContain('Bretagne');
    expect(sent[1]!.html).not.toContain('Saturation des transports'); // hors de son périmètre
    const link = /<(https:[^>]+)>/.exec(sent[0]!.headers['List-Unsubscribe']!)![1]!;
    expect(link).toContain('/api/anticipation/mail?a=stop&t=');
    expect(link).not.toContain('example.org');
    expect(sent[0]!.html).toContain(link.replace(/&/g, '&amp;'));
    expect(sent[0]!.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    const secret = await list.mailSecret(list.mailDir(root));
    expect(list.openToken(secret, link.split('t=')[1])).toEqual({ e: 'a@example.org' });

    // second passage du minuteur : rien ne repart ; le témoin ne porte aucune adresse
    expect(await sendDailyNote({ root, now, brevo, pause: 0 })).toMatchObject({ status: 'déjà envoyé', sent: 0 });
    expect(sent).toHaveLength(2);
    const marker = await readFile(path.join(root, 'mail', `sent-${day}.json`), 'utf8');
    expect(marker).not.toContain('@');
    expect(JSON.parse(marker)).toMatchObject({ sent: 2 });
  });

  it('note pas encore figée : rien ne part, le passage suivant réessaie', async () => {
    const root = await setup(false);
    const send = vi.fn(async () => {});
    expect(await sendDailyNote({ root, now, brevo: { subscribers: async () => people, send }, pause: 0 })).toMatchObject({ status: 'note absente' });
    expect(send).not.toHaveBeenCalled();
    expect(await readdir(root)).not.toContain('mail');
  });

  it('panne de Brevo : pas de témoin, donc nouvel essai possible', async () => {
    const root = await setup();
    const down = { subscribers: async () => people, send: async () => { throw new Error('503'); } };
    expect(await sendDailyNote({ root, now, brevo: down, pause: 0 })).toMatchObject({ status: 'échec', sent: 0, failed: 2 });
    const listing = { subscribers: async () => { throw new Error('Brevo GET : 500'); }, send: async () => {} };
    await expect(sendDailyNote({ root, now, brevo: listing, pause: 0 })).rejects.toThrow('500');
    const ok = { subscribers: async () => people, send: vi.fn(async () => {}) };
    expect(await sendDailyNote({ root, now, brevo: ok, pause: 0 })).toMatchObject({ status: 'envoyé', sent: 2 });
  });

  it('respecte le palier gratuit et le cas sans abonné', async () => {
    const root = await setup();
    const many = Array.from({ length: MAX_DAILY_SENDS + 5 }, (_, i) => ({ email: `p${i}@example.org`, regions: [] }));
    const send = vi.fn(async () => {});
    expect(await sendDailyNote({ root, now, brevo: { subscribers: async () => many, send }, pause: 0 })).toMatchObject({ sent: MAX_DAILY_SENDS, skipped: 5 });
    const empty = await setup();
    expect(await sendDailyNote({ root: empty, now, brevo: { subscribers: async () => [], send }, pause: 0 })).toMatchObject({ status: 'aucun abonné', sent: 0 });
  });
});

describe('client Brevo', () => {
  it('crée la liste et l’attribut au besoin, inscrit avec le périmètre, ne cite pas d’adresse dans une erreur', async () => {
    const calls: { method: string; url: string; body: unknown }[] = [];
    const fetchImpl = (async (url: string, init: { method: string; body?: string }) => {
      calls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : undefined });
      const reply = (status: number, body: unknown = null) => new Response(body === null ? null : JSON.stringify(body), { status });
      if (url.includes('/contacts/lists?')) return reply(200, { lists: [{ id: 2, name: 'Votre première liste' }] });
      if (url.includes('/contacts/folders')) return reply(200, { folders: [{ id: 1 }] });
      if (url.endsWith('/contacts/lists')) return reply(201, { id: 7 });
      if (url.includes('/contacts/attributes/')) return reply(400, { code: 'invalid_parameter' });
      if (url.includes('/contacts/lists/7/contacts')) return reply(200, { contacts: [{ email: 'a@example.org', emailBlacklisted: false, attributes: { NOTE_REGIONS: '76' } }, { email: 'b@example.org', emailBlacklisted: true, attributes: {} }] });
      if (init.method === 'DELETE') return reply(500, {});
      return reply(201, {});
    }) as unknown as typeof fetch;
    const client = list.brevoClient('cle', fetchImpl);
    await client.subscribe('a@example.org', ['76']);
    await client.subscribe('c@example.org', []);
    expect(calls.filter((c) => c.url.endsWith('/contacts/lists'))).toHaveLength(1); // liste créée une seule fois
    expect(calls.filter((c) => c.url.endsWith('/contacts')).map((c) => c.body)).toEqual([
      { email: 'a@example.org', listIds: [7], updateEnabled: true, attributes: { NOTE_REGIONS: '76' } },
      { email: 'c@example.org', listIds: [7], updateEnabled: true, attributes: { NOTE_REGIONS: 'FR' } },
    ]);
    expect(await client.subscribers()).toEqual([{ email: 'a@example.org', regions: ['76'] }]); // adresse bloquée écartée
    await expect(client.unsubscribe('a@example.org')).rejects.toThrow(/^Brevo DELETE \/contacts\/… : 500$/);
  });
});
