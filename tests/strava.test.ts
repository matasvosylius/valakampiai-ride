import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error The helper is plain JavaScript without type declarations.
import * as helper from '../server/strava.mjs';
import { stravaConnect, stravaStatus, stravaUpload } from '../src/strava/client';

interface Running { port: number; close(): Promise<void> }
const { startStrava, parseEnv } = helper as {
  startStrava(o: Record<string, unknown>): Promise<Running>;
  parseEnv(text: string): Record<string, string>;
};

const SECRET = 'test-secret-value';
const GAME = 'http://localhost:5173';
const now = () => Math.floor(Date.now() / 1000);
const fit = (extra = 'ride') => Buffer.concat([Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0]), Buffer.from('.FIT'), Buffer.from([0, 0]), Buffer.from(extra)]);

type Reply = { status?: number; body: unknown };
interface Seen { method: string; path: string; auth: string; body: string }

let dir: string;
let tokenFile: string;
let fake: Server;
let app: Running;
let seen: Seen[];
let replies: Record<string, Reply[]>;
let answers: string[]; // everything the helper ever sent back
let creds: { clientId: string; clientSecret: string };

const bodyOf = async (m: IncomingMessage) => { const p: Buffer[] = []; for await (const c of m) p.push(c as Buffer); return Buffer.concat(p); };

function call(method: string, path: string, headers: Record<string, string> = {}, body?: Buffer) {
  return new Promise<{ status: number; headers: IncomingMessage['headers']; text: string; json: () => Record<string, unknown> }>((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port: app.port, method, path, headers }, (res) => {
      bodyOf(res).then((b) => {
        const text = b.toString();
        answers.push(JSON.stringify(res.headers) + text);
        resolve({ status: res.statusCode!, headers: res.headers, text, json: () => JSON.parse(text) as Record<string, unknown> });
      }, reject);
    });
    r.on('error', reject);
    r.end(body);
  });
}
const upload = (body = fit(), name = 'Evening lap', headers: Record<string, string> = {}) =>
  call('POST', '/strava/upload', { origin: GAME, 'x-activity-name': encodeURIComponent(name), ...headers }, body);

const save = (over: Record<string, unknown> = {}) =>
  writeFile(tokenFile, JSON.stringify({ access_token: 'access-1', refresh_token: 'refresh-1', expires_at: now() + 20_000, athlete: 'Test Rider', ...over }));
const saved = async () => JSON.parse(await readFile(tokenFile, 'utf8')) as Record<string, unknown>;
const token = (over: Record<string, unknown> = {}): Reply => ({
  body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_at: now() + 21_600, scope: 'activity:write', athlete: { firstname: 'Test', lastname: 'Rider' }, ...over },
});

async function beginSignIn(headers: Record<string, string> = {}) {
  const r = await call('GET', '/strava/auth/start', headers);
  return { r, url: new URL(r.headers.location!) };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'strava-test-'));
  tokenFile = join(dir, 'token.json');
  seen = []; replies = {}; answers = [];
  creds = { clientId: '12345', clientSecret: SECRET };
  fake = createServer((req, res) => {
    void bodyOf(req).then((b) => {
      const key = `${req.method} ${req.url}`;
      seen.push({ method: req.method!, path: req.url!, auth: req.headers.authorization ?? '', body: b.toString('latin1') });
      const r = replies[key]?.shift() ?? { status: 599, body: { message: `no reply prepared for ${key}` } };
      res.writeHead(r.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    });
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await startStrava({
    port: 0, tokenFile, pollMs: 5, pollTries: 5, maxBytes: 10_000,
    config: () => ({ ...creds, apiBase: `${base}/api/v3`, oauthBase: `${base}/oauth` }),
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
  await new Promise((r) => { fake.close(r); fake.closeAllConnections(); });
  await rm(dir, { recursive: true, force: true });
  const all = answers.join('\n');
  for (const secret of [SECRET, 'access-1', 'access-2', 'refresh-1', 'refresh-2']) expect(all).not.toContain(secret);
});

describe('status', () => {
  it('says when nothing is set up', async () => {
    creds = { clientId: '', clientSecret: '' };
    expect((await call('GET', '/strava/status')).json()).toEqual({ running: true, configured: false, connected: false });
    const start = await call('GET', '/strava/auth/start');
    expect(start.status).toBe(409);
    expect(start.text).toContain('docs/SETUP.md');
  });
  it('says when it is set up, and when it is connected', async () => {
    expect((await call('GET', '/strava/status')).json()).toEqual({ running: true, configured: true, connected: false });
    await save();
    expect((await call('GET', '/strava/status')).json()).toEqual({ running: true, configured: true, connected: true, athlete: 'Test Rider' });
  });
  it('reads settings with quotes, spaces and comments', () => {
    expect(parseEnv('# x\nSTRAVA_CLIENT_ID = 42 # mine\r\nexport STRAVA_CLIENT_SECRET="a#b"\nEMPTY=\nbad line')).toEqual({
      STRAVA_CLIENT_ID: '42', STRAVA_CLIENT_SECRET: 'a#b', EMPTY: '',
    });
  });
});

describe('sign-in', () => {
  it('sends the rider to Strava with only the upload permission', async () => {
    const { r, url } = await beginSignIn({ host: 'localhost:5173' });
    expect(r.status).toBe(302);
    expect(url.pathname).toBe('/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: '12345', response_type: 'code', scope: 'activity:write', redirect_uri: 'http://localhost:5173/strava/auth/callback',
    });
    expect(url.searchParams.get('state')!.length).toBeGreaterThanOrEqual(32);
  });
  it('exchanges the code and keeps the tokens private', async () => {
    const { url } = await beginSignIn();
    replies['POST /oauth/token'] = [token()];
    const done = await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${url.searchParams.get('state')}`);
    expect(done.status).toBe(200);
    expect(done.text).toContain('You can close this window');
    expect(Object.fromEntries(new URLSearchParams(seen[0]!.body))).toEqual({
      client_id: '12345', client_secret: SECRET, grant_type: 'authorization_code', code: 'abc',
    });
    expect((await stat(tokenFile)).mode & 0o777).toBe(0o600);
    expect(await saved()).toMatchObject({ access_token: 'access-2', refresh_token: 'refresh-2', athlete: 'Test Rider' });
    expect((await call('GET', '/strava/status')).json()).toMatchObject({ connected: true, athlete: 'Test Rider' });
  });
  it('rejects a wrong, missing or reused state without asking Strava', async () => {
    const { url } = await beginSignIn();
    const state = url.searchParams.get('state')!;
    for (const q of ['state=wrong', '', `error=access_denied&state=${state}`, `state=${state}`]) {
      expect((await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&${q}`)).status).toBe(400);
    }
    expect(seen).toEqual([]);
    expect((await call('GET', '/strava/status')).json().connected).toBe(false);
  });
  it('does not connect when the upload permission was unticked', async () => {
    const { url } = await beginSignIn();
    const r = await call('GET', `/strava/auth/callback?code=abc&scope=read&state=${url.searchParams.get('state')}`);
    expect(r.status).toBe(400);
    expect(r.text).toContain('permission');
    expect(seen).toEqual([]);
  });
  it('explains a refused code without repeating what Strava or the address said', async () => {
    const { url } = await beginSignIn();
    replies['POST /oauth/token'] = [{ status: 400, body: { message: `Bad ${SECRET}` } }];
    const r = await call('GET', `/strava/auth/callback?code=%3Cscript%3E&scope=activity:write&state=${url.searchParams.get('state')}`);
    expect(r.status).toBe(502);
    expect(r.text).not.toContain('<script');
  });
  it('forgets the tokens on disconnect', async () => {
    await save();
    expect((await call('POST', '/strava/disconnect', { origin: GAME })).status).toBe(200);
    await expect(stat(tokenFile)).rejects.toThrow();
  });
});

describe('upload', () => {
  it('sends the ride and waits for the activity', async () => {
    await save();
    replies['POST /api/v3/uploads'] = [{ status: 201, body: { id: 77, id_str: '77', error: null, activity_id: null, status: 'Your activity is still being processed.' } }];
    replies['GET /api/v3/uploads/77'] = [
      { body: { id: 77, id_str: '77', error: null, activity_id: null } },
      { body: '{"id":77,"id_str":"77","error":null,"activity_id":12345678901234567891}' },
    ];
    const r = await upload(fit(), 'Valakampių žiedas');
    expect(r.status).toBe(200);
    expect(r.json()).toEqual({ url: 'https://www.strava.com/activities/12345678901234567891' });
    const sent = Buffer.from(seen[0]!.body, 'latin1').toString();
    expect(seen[0]!.auth).toBe('Bearer access-1');
    for (const [k, v] of [['data_type', 'fit'], ['sport_type', 'VirtualRide'], ['name', 'Valakampių žiedas']]) {
      expect(sent).toContain(`name="${k}"\r\n\r\n${v}\r\n`);
    }
    expect(sent).not.toContain('name="trainer"'); // Strava would hide the map
    expect(sent).toMatch(/name="file"; filename="ride-[0-9a-f]{16}\.fit"/);
    expect(sent).toContain('.FIT');
    expect(seen).toHaveLength(3);
  });
  it('points to the existing activity when the ride was already uploaded', async () => {
    await save();
    replies['POST /api/v3/uploads'] = [{ status: 201, body: { id: 5, id_str: '5', error: null, activity_id: null } }];
    replies['GET /api/v3/uploads/5'] = [{ body: { id: 5, id_str: '5', error: "ride-1.fit duplicate of <a href='/activities/21234316'>Lap</a>", activity_id: null } }];
    const r = await upload();
    expect(r.status).toBe(409);
    expect(r.json()).toEqual({ error: 'This ride is already on Strava: https://www.strava.com/activities/21234316', url: 'https://www.strava.com/activities/21234316' });
  });
  it('passes on other errors as plain text, without secrets', async () => {
    await save();
    replies['POST /api/v3/uploads'] = [{ status: 400, body: { id: 5, error: `<b>The file is malformed.</b> access-1 ${SECRET}` } }];
    const r = await upload();
    expect(r.status).toBe(422);
    expect(r.json().error).toBe('Strava could not use this ride: The file is malformed. *** ***');
  });
  it('gives up politely when Strava takes too long', async () => {
    await save();
    const waiting = { body: { id: 5, id_str: '5', error: null, activity_id: null } };
    replies['POST /api/v3/uploads'] = [waiting];
    replies['GET /api/v3/uploads/5'] = Array.from({ length: 10 }, () => waiting);
    expect((await upload()).status).toBe(504);
  });
  it('refuses rides that are not FIT files, too large, or sent before connecting', async () => {
    expect((await upload()).status).toBe(401);
    await save();
    expect((await upload(Buffer.from('hello, this is not a ride'))).status).toBe(400);
    expect((await upload(fit('x'.repeat(20_000)))).status).toBe(413);
    expect((await upload(fit('x'.repeat(20_000)), 'Lap', { 'transfer-encoding': 'chunked' })).status).toBe(413);
    expect(seen).toEqual([]);
  });
});

describe('renewing the connection', () => {
  const ok: Reply = { status: 201, body: { id: 5, id_str: '5', error: null, activity_id: 9 } };
  it('renews once before the token runs out, even for two uploads at once', async () => {
    await save({ expires_at: now() + 60 });
    replies['POST /oauth/token'] = [token({ athlete: undefined })];
    replies['POST /api/v3/uploads'] = [ok, ok];
    const both = await Promise.all([upload(fit('a')), upload(fit('b'))]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const renewals = seen.filter((s) => s.path === '/oauth/token');
    expect(renewals).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(renewals[0]!.body))).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });
    expect(seen.filter((s) => s.path === '/api/v3/uploads').map((s) => s.auth)).toEqual(['Bearer access-2', 'Bearer access-2']);
    expect(await saved()).toMatchObject({ refresh_token: 'refresh-2', athlete: 'Test Rider' });
    expect((await stat(tokenFile)).mode & 0o777).toBe(0o600);
  });
  it('asks to connect again when Strava refuses the saved connection', async () => {
    await save({ expires_at: now() - 10 });
    replies['POST /oauth/token'] = [{ status: 400, body: { message: 'Bad Request' } }];
    const r = await upload();
    expect(r.status).toBe(401);
    expect(r.json().error).toContain('Connect Strava again');
    expect((await call('GET', '/strava/status')).json().connected).toBe(false);
  });
});

describe('who may talk to it', () => {
  it('rejects other host names', async () => {
    for (const host of ['evil.example', 'localhost:9999', `evil.example:${app.port}`]) {
      expect((await call('GET', '/strava/status', { host })).status).toBe(403);
    }
    expect((await call('GET', '/strava/status', { host: '127.0.0.1:5173' })).status).toBe(200);
  });
  it('rejects changes that do not come from the game', async () => {
    await save();
    for (const origin of ['https://evil.example', 'null', 'http://localhost:3000', undefined]) {
      const headers: Record<string, string> = origin === undefined ? {} : { origin };
      expect((await call('POST', '/strava/disconnect', headers)).status).toBe(403);
      expect((await call('POST', '/strava/upload', headers, fit())).status).toBe(403);
    }
    expect(seen).toEqual([]);
    expect((await call('GET', '/strava/status')).json().connected).toBe(true);
    expect((await call('GET', '/strava/disconnect')).status).toBe(404);
  });
});

describe('browser side', () => {
  const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  const popup = () => ({ closed: false, location: { href: '' }, close() { this.closed = true; } });

  it('reports a stopped helper instead of failing', async () => {
    const off = { running: false, configured: false, connected: false };
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed'); }));
    expect(await stravaStatus()).toEqual(off);
    vi.stubGlobal('fetch', vi.fn(async () => reply('', 500)));
    expect(await stravaStatus()).toEqual(off);
    await expect(stravaUpload(new Uint8Array(4), 'Lap')).rejects.toThrow('npm run strava');
  });
  it('returns the activity address, or the reason it failed', async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) => reply({ url: 'https://www.strava.com/activities/9' }));
    vi.stubGlobal('fetch', send);
    expect(await stravaUpload(new Uint8Array(4), 'Žiedas')).toBe('https://www.strava.com/activities/9');
    expect(send.mock.calls[0]![1].headers).toMatchObject({ 'X-Activity-Name': '%C5%BDiedas' });
    vi.stubGlobal('fetch', vi.fn(async () => reply({ error: 'This ride is already on Strava' }, 409)));
    await expect(stravaUpload(new Uint8Array(4), 'Lap')).rejects.toThrow('already on Strava');
  });
  it('resolves once connected, and says why when it is not', async () => {
    const win = popup();
    vi.stubGlobal('window', { open: () => win });
    vi.stubGlobal('document', { hasFocus: () => true });
    let connected = false;
    vi.stubGlobal('fetch', vi.fn(async () => reply({ running: true, configured: true, connected })));
    const going = stravaConnect(5000, 5);
    await vi.waitFor(() => expect(win.location.href).toBe('/strava/auth/start'));
    connected = true;
    await going;
    expect(win.closed).toBe(true);

    connected = false;
    const second = popup();
    vi.stubGlobal('window', { open: () => second });
    const closed = expect(stravaConnect(5000, 5)).rejects.toThrow('was closed');
    await vi.waitFor(() => expect(second.location.href).not.toBe(''));
    second.close();
    await closed;

    vi.stubGlobal('window', { open: () => popup() });
    await expect(stravaConnect(20, 5)).rejects.toThrow('too long');
    vi.stubGlobal('window', { open: () => null });
    await expect(stravaConnect(20, 5)).rejects.toThrow('pop-ups');
    vi.stubGlobal('window', { open: () => popup() });
    vi.stubGlobal('fetch', vi.fn(async () => reply({ running: true, configured: false, connected: false })));
    await expect(stravaConnect(20, 5)).rejects.toThrow('docs/SETUP.md');
  });
});
