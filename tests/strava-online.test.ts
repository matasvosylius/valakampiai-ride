import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error The server side is plain JavaScript without type declarations.
import * as online from '../server/strava-online.mjs';
// @ts-expect-error The same goes for the function Vercel runs.
import * as vercel from '../api/strava.mjs';
import { stravaConnect, stravaDisconnect, stravaStatus, stravaUpload } from '../src/strava/client';

type Config = Record<'clientId' | 'clientSecret' | 'cookieSecret' | 'site' | 'apiBase' | 'oauthBase', string> & { athleteId?: string; missing: string[] };
type Handler = (r: Request) => Promise<Response>;
interface Kind { name: string; seconds: number }
const { createOnlineHandler, configFromEnv, seal, unseal } = online as {
  createOnlineHandler(o: Record<string, unknown>): Handler;
  configFromEnv(env: Record<string, string>): Config;
  seal(secret: string, kind: Kind, data: unknown): string;
  unseal(secret: string, kind: Kind, text: string): unknown;
};

const SITE = 'https://game.example';
const SECRET = 'test-client-secret';
const COOKIE_SECRET = 'a-test-cookie-secret-of-40-characters-xx';
const TOKENS: Kind = { name: '__Host-strava', seconds: 1000 };
const STATE: Kind = { name: '__Host-strava-state', seconds: 600 };
const now = () => Math.floor(Date.now() / 1000);
const fit = (extra = 'ride') => Buffer.concat([Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0]), Buffer.from('.FIT'), Buffer.from([0, 0]), Buffer.from(extra)]);

type Reply = { status?: number; body: unknown };
interface Seen { method: string; path: string; auth: string; body: string }

let fake: Server;
let base: string;
let handler: Handler;
let cfg: Config;
let seen: Seen[];
let replies: Record<string, Reply[]>;
let answers: string[]; // everything sent back to browsers, and everything logged

const bodyOf = async (m: IncomingMessage) => { const p: Buffer[] = []; for await (const c of m) p.push(c as Buffer); return Buffer.concat(p); };

async function call(method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit, site = SITE) {
  const res = await handler(new Request(`${site}${path}`, { method, headers, body, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) } as RequestInit));
  const text = await res.text();
  answers.push(JSON.stringify([...res.headers]) + text);
  const set = Object.fromEntries(res.headers.getSetCookie().map((c) => [c.slice(0, c.indexOf('=')), c]));
  return { status: res.status, headers: res.headers, text, set, json: () => JSON.parse(text) as Record<string, unknown> };
}
const valueOf = (line: string) => line.slice(line.indexOf('=') + 1, line.indexOf(';'));
const rider = (over: Record<string, unknown> = {}, secret = COOKIE_SECRET, kind = TOKENS) =>
  `${TOKENS.name}=${seal(secret, kind, { access_token: 'access-1', refresh_token: 'refresh-1', expires_at: now() + 20_000, athlete: 'Test Rider', ...over })}`;
const upload = (cookie = rider(), body: BodyInit = fit(), headers: Record<string, string> = {}) =>
  call('POST', '/strava/upload', { origin: SITE, 'x-activity-name': encodeURIComponent('Evening lap'), ...(cookie ? { cookie } : {}), ...headers }, body);
const kept = (line: string) => unseal(COOKIE_SECRET, TOKENS, valueOf(line)) as Record<string, unknown>;

const token = (over: Record<string, unknown> = {}): Reply => ({
  body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_at: now() + 21_600, scope: 'activity:write', athlete: { firstname: 'Test', lastname: 'Rider' }, ...over },
});
const busy = (id = 77): Reply => ({ status: 201, body: { id, id_str: String(id), error: null, activity_id: null } });
const done = (activity = 9): Reply => ({ status: 201, body: { id: 77, id_str: '77', error: null, activity_id: activity } });

async function beginSignIn() {
  const r = await call('GET', '/strava/auth/start');
  return { r, url: new URL(r.headers.get('location')!), cookie: `${STATE.name}=${valueOf(r.set[STATE.name]!)}` };
}

beforeEach(async () => {
  seen = []; replies = {}; answers = [];
  for (const kind of ['error', 'warn', 'log'] as const) vi.spyOn(console, kind).mockImplementation((...a) => { answers.push(a.join(' ')); });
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
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  cfg = {
    clientId: '12345', clientSecret: SECRET, cookieSecret: COOKIE_SECRET, site: SITE, missing: [],
    apiBase: `${base}/api/v3`, oauthBase: `${base}/oauth`,
  };
  handler = createOnlineHandler({ config: () => cfg, maxBytes: 10_000, pollMs: 5, pollTries: 2 });
});

afterEach(async () => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers();
  await new Promise((r) => { fake.close(r); fake.closeAllConnections(); });
  const all = answers.join('\n');
  for (const secret of [SECRET, COOKIE_SECRET, 'access-1', 'access-2', 'refresh-1', 'refresh-2']) expect(all).not.toContain(secret);
});

describe('settings', () => {
  const env = { STRAVA_CLIENT_ID: '1', STRAVA_CLIENT_SECRET: SECRET, VERCEL_PROJECT_PRODUCTION_URL: 'ride.vercel.app' };

  it('stays off without the variables, and nothing breaks', async () => {
    for (const name of [...Object.keys(env), 'STRAVA_SITE_URL', 'STRAVA_COOKIE_SECRET', 'STRAVA_ATHLETE_ID', 'STRAVA_API_BASE']) vi.stubEnv(name, '');
    handler = (vercel as { default: { fetch: Handler } }).default.fetch;
    expect((await call('GET', '/strava/status')).json()).toEqual({ running: true, configured: false, connected: false });
    expect((await call('GET', '/strava/auth/start')).status).toBe(409);
    const r = await upload();
    expect(r.status).toBe(409);
    expect(r.json().error).toBe('Uploads to Strava are not set up for this game yet.');
    expect(answers.filter((a) => /Missing or not usable: STRAVA_CLIENT_ID \(.+\), STRAVA_CLIENT_SECRET \(.+\), STRAVA_SITE_URL \(.+\)$/.test(a))).toHaveLength(1);
  });
  it('takes the address from Vercel or from the owner, and only over https', () => {
    expect(configFromEnv(env)).toMatchObject({ site: 'https://ride.vercel.app', apiBase: 'https://www.strava.com/api/v3', oauthBase: 'https://www.strava.com/oauth', missing: [] });
    expect(configFromEnv({ ...env, STRAVA_SITE_URL: ' ride.example/ \n' }).site).toBe('https://ride.example');
    expect(configFromEnv({ ...env, STRAVA_SITE_URL: 'http://ride.example' }).missing).toEqual(['STRAVA_SITE_URL']);
  });
  it('says in the log that the address is missing, and never takes it from a request', async () => {
    handler = createOnlineHandler({ config: () => configFromEnv({ ...env, VERCEL_PROJECT_PRODUCTION_URL: '' }) });
    const r = await call('GET', '/strava/status', { host: 'game.example', 'x-forwarded-host': 'game.example', origin: SITE });
    expect(r.json()).toEqual({ running: true, configured: false, connected: false });
    expect(answers).toContain('Strava uploads are off. Missing or not usable: STRAVA_SITE_URL (the address of the game, starting with https://)');
  });
  it('makes the cookie secret from the client secret, unless there is one', () => {
    const own = configFromEnv(env).cookieSecret;
    expect(own.length).toBeGreaterThanOrEqual(32);
    expect(own).not.toContain(SECRET);
    expect(configFromEnv(env).cookieSecret).toBe(own);
    const cookie = seal(own, TOKENS, 'x');
    expect(unseal(own, TOKENS, cookie)).toBe('x');
    // The client secret itself opens nothing, and a new one ends the old connections.
    expect(unseal(SECRET, TOKENS, cookie)).toBeNull();
    expect(unseal(configFromEnv({ ...env, STRAVA_CLIENT_SECRET: 'renewed' }).cookieSecret, TOKENS, cookie)).toBeNull();
    expect(configFromEnv({ ...env, STRAVA_COOKIE_SECRET: COOKIE_SECRET }).cookieSecret).toBe(COOKIE_SECRET);
  });
  it('refuses a short cookie secret and an address that is not Strava', () => {
    expect(configFromEnv({ ...env, STRAVA_COOKIE_SECRET: 'short' }).missing).toEqual(['STRAVA_COOKIE_SECRET']);
    expect(configFromEnv({ ...env, STRAVA_API_BASE: 'https://api-v3.strava.com/' })).toMatchObject({ apiBase: 'https://api-v3.strava.com', missing: [] });
    expect(configFromEnv({ ...env, STRAVA_ATHLETE_ID: '42' })).toMatchObject({ athleteId: '42', missing: [] });
    expect(configFromEnv({ ...env, STRAVA_ATHLETE_ID: 'me' }).missing).toEqual(['STRAVA_ATHLETE_ID']);
    for (const bad of ['https://strava.com.evil.example', 'http://www.strava.com/api/v3', 'https://evilstrava.com']) {
      expect(configFromEnv({ ...env, STRAVA_API_BASE: bad }).missing).toEqual(['STRAVA_API_BASE']);
    }
  });
  it('gives Vercel a time limit longer than the work can take', () => {
    expect((vercel as { config: { maxDuration: number } }).config.maxDuration).toBeGreaterThan(45 + 6);
  });
});

describe('sign-in', () => {
  it('sends the rider to Strava and always back to the same address', async () => {
    const r = await call('GET', '/strava/auth/start?redirect_uri=https://evil.example', { 'x-forwarded-host': 'evil.example' });
    const url = new URL(r.headers.get('location')!);
    expect(r.status).toBe(302);
    expect(url.origin + url.pathname).toBe(`${base}/oauth/authorize`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: '12345', response_type: 'code', scope: 'activity:write', redirect_uri: `${SITE}/strava/auth/callback`,
    });
    expect(url.searchParams.get('state')!.length).toBeGreaterThanOrEqual(32);
    expect(r.set[STATE.name]).toMatch(/; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
    expect(r.set[STATE.name]).not.toContain(url.searchParams.get('state')!);
  });
  it('keeps the tokens in an encrypted cookie', async () => {
    const { url, cookie } = await beginSignIn();
    replies['POST /oauth/token'] = [token()];
    const r = await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${url.searchParams.get('state')}`, { cookie });
    expect(r.status).toBe(200);
    expect(r.text).toContain('You can close this window');
    expect(Object.fromEntries(new URLSearchParams(seen[0]!.body))).toEqual({ client_id: '12345', client_secret: SECRET, grant_type: 'authorization_code', code: 'abc' });
    expect(r.set[TOKENS.name]).toMatch(/; Path=\/; Max-Age=15552000; HttpOnly; Secure; SameSite=Lax$/);
    expect(Buffer.from(valueOf(r.set[TOKENS.name]!), 'base64url').toString('latin1')).not.toMatch(/access-2|refresh-2|Rider/);
    expect(kept(r.set[TOKENS.name]!)).toMatchObject({ access_token: 'access-2', refresh_token: 'refresh-2', athlete: 'Test Rider' });
    expect(r.set[STATE.name]).toContain('Max-Age=0');
    const status = await call('GET', '/strava/status', { cookie: `other=1; ${TOKENS.name}=${valueOf(r.set[TOKENS.name]!)}` });
    expect(status.json()).toEqual({ running: true, configured: true, connected: true, athlete: 'Test Rider' });
    expect(status.headers.get('cache-control')).toBe('no-store');
  });
  it('rejects a sign-in that this browser did not start, or started too long ago', async () => {
    const { url, cookie } = await beginSignIn();
    const good = url.searchParams.get('state')!;
    const other = (await beginSignIn()).cookie;
    const swapped = `${STATE.name}=${seal(COOKIE_SECRET, TOKENS, good)}`;
    for (const [state, c] of [['wrong', cookie], ['', cookie], [good, ''], [good, other], [good, swapped], [good, `${STATE.name}=${good}`]] as const) {
      const r = await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${state}`, { cookie: c });
      expect(r.status).toBe(400);
      expect(r.set).toEqual({});
    }
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 });
    expect((await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${good}`, { cookie })).status).toBe(400);
    expect(seen).toEqual([]);
  });
  it('explains a missing permission, a refusal, and a game that is full', async () => {
    const again = async (query: string) => {
      const { url, cookie } = await beginSignIn();
      return call('GET', `/strava/auth/callback?${query}&state=${url.searchParams.get('state')}`, { cookie });
    };
    expect((await again('code=abc&scope=read')).text).toContain('permission');
    expect((await again('error=access_denied')).text).toContain('not granted');
    expect(seen).toEqual([]);
    replies['POST /oauth/token'] = [{ status: 403, body: { message: `Limit ${SECRET}` } }, { status: 400, body: {} }];
    const full = await again('code=%3Cscript%3E&scope=activity:write');
    expect(full.status).toBe(502);
    expect(full.text).toContain('number of riders');
    expect(full.text).not.toContain('<script');
    expect(full.set[TOKENS.name]).toBeUndefined();
    expect((await again('code=abc&scope=activity:write')).text).not.toMatch(/\.env|SETUP|terminal/i);
  });
});

describe('a game with one owner', () => {
  const arrive = async (athlete: unknown) => {
    cfg.athleteId = '42';
    const { url, cookie } = await beginSignIn();
    replies['POST /oauth/token'] = [token({ athlete })];
    return call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${url.searchParams.get('state')}`, { cookie });
  };
  it('lets the owner in', async () => {
    const r = await arrive({ id: 42, firstname: 'Test' });
    expect(r.status).toBe(200);
    expect(kept(r.set[TOKENS.name]!)).toMatchObject({ access_token: 'access-2' });
    expect(seen).toHaveLength(1);
  });
  it('gives back the access of anybody else, and tells them what works', async () => {
    // Also when Strava does not confirm that, or does not say who it was.
    for (const [athlete, reply] of [[{ id: 43 }, { body: '' }], [{ id: 421 }, { status: 503, body: {} }], [undefined, { body: '' }]] as const) {
      seen = []; replies['POST /oauth/revoke'] = [reply];
      const r = await arrive(athlete);
      expect(r.status).toBe(403);
      expect(r.text).toContain('is private');
      expect(r.text).toContain('works for everybody');
      expect(r.set[TOKENS.name]).toBeUndefined();
      expect(seen.map((s) => s.path)).toEqual(['/oauth/token', '/oauth/revoke']);
      expect(new URLSearchParams(seen[1]!.body).get('token')).toBe('refresh-2');
    }
  });
});

describe('the privacy page', () => {
  const page = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8');
  it('says what the server does', async () => {
    const { headers, set } = await call('GET', '/strava/auth/start');
    expect(new URL(headers.get('location')!).searchParams.get('scope')).toBe('activity:write');
    expect(page).toContain('can’t read the rides');
    expect(Object.values(set).join()).toMatch(/HttpOnly; Secure/);
    const code = readFileSync(new URL('../server/strava-online.mjs', import.meta.url), 'utf8');
    const days = Number(/'__Host-strava', seconds: (\d+) \* 86_400/.exec(code)![1]);
    expect(page).toContain(`up to ${days} days`);
  });
});

describe('the cookie', () => {
  it('counts for nothing when changed, foreign, swapped or too old', async () => {
    const good = rider();
    const raw = Buffer.from(good.slice(TOKENS.name.length + 1), 'base64url');
    const changed = [0, 12, 28, raw.length - 1].map((i) => { const b = Buffer.from(raw); b[i]! ^= 1; return `${TOKENS.name}=${b.toString('base64url')}`; });
    const short = `${TOKENS.name}=${raw.subarray(0, 20).toString('base64url')}`;
    for (const cookie of [...changed, short, `${TOKENS.name}=`, rider({}, 'another-cookie-secret-of-40-characters-x'), rider({}, COOKIE_SECRET, STATE), rider({}, COOKIE_SECRET, { ...TOKENS, seconds: -1 })]) {
      expect((await call('GET', '/strava/status', { cookie })).json()).toEqual({ running: true, configured: true, connected: false });
      expect((await upload(cookie)).status).toBe(401);
    }
    expect((await call('GET', '/strava/status', { cookie: good })).json().connected).toBe(true);
    expect(seen).toEqual([]);
  });
  it('is different each time, even for the same rider', () => {
    expect(seal(COOKIE_SECRET, TOKENS, 'x')).not.toBe(seal(COOKIE_SECRET, TOKENS, 'x'));
  });
});

describe('upload', () => {
  it('uses each rider\'s own connection, also when several upload at once', async () => {
    const names = ['Ann', 'Ben', 'Cat'];
    replies['POST /api/v3/uploads'] = names.map((_, i) => done(i + 1));
    const all = await Promise.all(names.map((n) => upload(rider({ access_token: `own-${n}` }), fit(n))));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    for (const n of names) expect(seen.find((s) => s.auth === `Bearer own-${n}`)!.body).toContain(`.FIT\0\0${n}`);
    expect(all.every((r) => Object.keys(r.set).length === 0)).toBe(true);
  });
  it('waits for the activity', async () => {
    replies['POST /api/v3/uploads'] = [busy()];
    replies['GET /api/v3/uploads/77'] = [busy(), { body: '{"id":77,"id_str":"77","error":null,"activity_id":12345678901234567891}' }];
    const r = await upload();
    expect(r.status).toBe(200);
    expect(r.json()).toEqual({ url: 'https://www.strava.com/activities/12345678901234567891' });
    expect(seen[0]!.body).toContain('name="sport_type"\r\n\r\nVirtualRide\r\n');
  });
  it('hands a slow upload back to the browser, which can go on asking', async () => {
    replies['POST /api/v3/uploads'] = [busy()];
    replies['GET /api/v3/uploads/77'] = [busy(), busy(), busy(), { status: 503, body: {} }, done()];
    const r = await upload();
    expect(r.status).toBe(202);
    expect(r.json()).toEqual({ pending: '77' });
    const ask = () => call('GET', '/strava/upload?id=77', { cookie: rider() });
    expect((await ask()).json()).toEqual({ pending: '77' });
    expect((await ask()).json()).toEqual({ pending: '77' });
    expect((await ask()).json()).toEqual({ url: 'https://www.strava.com/activities/9' });
    expect(seen).toHaveLength(6);
    for (const id of ['', '7/../../athlete', '77?x=1', 'abc']) {
      expect((await call('GET', `/strava/upload?id=${encodeURIComponent(id)}`, { cookie: rider() })).status).toBe(400);
    }
    expect((await call('GET', '/strava/upload?id=77')).status).toBe(401);
    expect(seen).toHaveLength(6);
  });
  it('does not call an accepted ride a failure when Strava then goes quiet', async () => {
    replies['POST /api/v3/uploads'] = [busy()];
    replies['GET /api/v3/uploads/77'] = [{ status: 429, body: {} }];
    expect((await upload()).json()).toEqual({ pending: '77' });
  });
  it('gives up on Strava before Vercel gives up on the function', async () => {
    const slow = createServer(() => { /* never answers */ });
    await new Promise<void>((r) => slow.listen(0, '127.0.0.1', r));
    cfg.apiBase = `http://127.0.0.1:${(slow.address() as AddressInfo).port}`;
    handler = createOnlineHandler({ config: () => cfg, budgetMs: 60 });
    const r = await upload();
    slow.close(); slow.closeAllConnections();
    expect(r.status).toBe(502);
    expect(r.json().error).toContain('save the FIT file');
  });
  it('points to the existing activity, and passes on other errors without secrets', async () => {
    replies['POST /api/v3/uploads'] = [
      { status: 201, body: { id: 5, error: "ride-1.fit duplicate of <a href='/activities/21234316'>Lap</a>", activity_id: null } },
      { status: 400, body: { id: 5, error: `<b>The file is malformed.</b> access-1 ${SECRET}` } },
    ];
    expect((await upload()).json()).toEqual({ error: 'This ride is already on Strava: https://www.strava.com/activities/21234316', url: 'https://www.strava.com/activities/21234316' });
    expect((await upload()).json().error).toBe('Strava could not use this ride: The file is malformed. *** ***');
  });
  it('refuses rides that are too large, not FIT files, or sent before connecting', async () => {
    const big = fit('x'.repeat(20_000));
    expect((await upload('')).status).toBe(401);
    expect((await upload(rider(), Buffer.from('hello, this is not a ride'))).status).toBe(400);
    expect((await upload(rider(), big, { 'content-length': '20014' })).status).toBe(413);
    expect((await upload(rider(), new Blob([big]).stream())).status).toBe(413);
    expect(seen).toEqual([]);
  });
});

describe('renewing the connection', () => {
  const old = () => rider({ expires_at: now() + 60 });
  const renewed = { access_token: 'access-2', refresh_token: 'refresh-2', athlete: 'Test Rider' };

  it('sends the new cookie back with the uploaded ride', async () => {
    replies['POST /oauth/token'] = [token({ athlete: undefined })];
    replies['POST /api/v3/uploads'] = [done()];
    const r = await upload(old());
    expect(r.status).toBe(200);
    expect(kept(r.set[TOKENS.name]!)).toMatchObject(renewed);
    expect(Object.fromEntries(new URLSearchParams(seen[0]!.body))).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });
    expect(seen[1]!.auth).toBe('Bearer access-2');
  });
  it('sends it back too when the upload then fails, whatever the reason', async () => {
    for (const [reply, status] of [
      [{ status: 400, body: { error: 'The file is malformed.' } }, 422], [{ status: 500, body: {} }, 502],
      [{ status: 429, body: {} }, 429], [{ status: 302, body: {} }, 502], [busy(), 202],
    ] as const) {
      replies['POST /oauth/token'] = [token({ athlete: undefined })];
      replies['POST /api/v3/uploads'] = [reply];
      const r = await upload(old());
      expect(r.status).toBe(status);
      expect(kept(r.set[TOKENS.name]!)).toMatchObject(renewed);
    }
  });
  it('sends it back while asking about a slow upload', async () => {
    replies['POST /oauth/token'] = [token({ athlete: undefined })];
    replies['GET /api/v3/uploads/77'] = [busy()];
    expect(kept((await call('GET', '/strava/upload?id=77', { cookie: old() })).set[TOKENS.name]!)).toMatchObject(renewed);
  });
  it('removes the cookie when Strava no longer accepts it, but not when Strava is only down', async () => {
    replies['POST /oauth/token'] = [{ status: 503, body: {} }, { status: 400, body: {} }];
    const down = await upload(old());
    expect([down.status, down.set]).toEqual([502, {}]);
    const dead = await upload(old());
    expect(dead.status).toBe(401);
    expect(dead.json().error).toContain('Connect Strava again');
    expect(dead.set[TOKENS.name]).toMatch(/^__Host-strava=; Path=\/; Max-Age=0;/);
    replies['POST /api/v3/uploads'] = [{ status: 401, body: {} }];
    expect((await upload()).set[TOKENS.name]).toContain('Max-Age=0');
  });
});

describe('disconnect', () => {
  const leave = (cookie = rider()) => call('POST', '/strava/disconnect', { origin: SITE, cookie });
  it('clears the cookie and ends the access at Strava', async () => {
    replies['POST /oauth/revoke'] = [{ body: '' }];
    const r = await leave();
    expect(r.json()).toEqual({ ok: true, revoked: true });
    expect(r.set[TOKENS.name]).toContain('Max-Age=0');
    expect(seen[0]!.auth).toBe(`Basic ${Buffer.from(`12345:${SECRET}`).toString('base64')}`);
    expect(Object.fromEntries(new URLSearchParams(seen[0]!.body))).toEqual({ token: 'refresh-1', token_type_hint: 'refresh_token' });
  });
  it('clears the cookie even when Strava does not answer, and says so', async () => {
    const r = await leave();
    expect(r.json()).toEqual({ ok: true, revoked: false });
    expect(r.set[TOKENS.name]).toContain('Max-Age=0');
    expect((await leave('')).json()).toEqual({ ok: true, revoked: true });
  });
});

describe('who may talk to it', () => {
  it('takes changes only from the game itself', async () => {
    for (const origin of ['https://evil.example', 'null', 'http://game.example', `${SITE}.evil.example`, undefined]) {
      const headers: Record<string, string> = { cookie: rider(), ...(origin === undefined ? {} : { origin }) };
      expect((await call('POST', '/strava/disconnect', headers)).status).toBe(403);
      expect((await call('POST', '/strava/upload', headers, fit())).status).toBe(403);
    }
    expect((await call('GET', '/strava/disconnect', { cookie: rider() })).status).toBe(404);
    expect((await call('GET', '/strava/anything')).status).toBe(404);
    expect(seen).toEqual([]);
  });
  it('points to the main address when opened at another one', async () => {
    const other = 'https://game-git-test.example';
    expect((await call('GET', '/strava/status', { cookie: rider() }, undefined, other)).json()).toEqual({ running: true, configured: false, connected: false, site: SITE });
    const r = await call('GET', '/strava/auth/start', {}, undefined, other);
    expect([r.status, r.headers.get('location'), r.set]).toEqual([403, null, {}]);
    expect(r.text).toContain('Uploads to Strava work only at');
  });
  it('finds the way when the rewrite shows the function its own path', async () => {
    expect((await call('GET', '/api/strava?path=status')).json()).toEqual({ running: true, configured: true, connected: false });
    expect((await call('GET', '/api/strava?path=auth/start')).status).toBe(302);
    expect((await call('GET', '/api/strava')).status).toBe(404);
  });
});

describe('browser side, online', () => {
  const cookies = new Map<string, string>();
  let turns: string[];
  /** A browser that keeps cookies, with the game open at the site's address. */
  beforeEach(() => {
    cookies.clear(); turns = [];
    vi.stubGlobal('location', { hostname: 'game.example' });
    vi.stubGlobal('navigator', { locks: { request: (name: string, work: () => unknown) => { turns.push(name); return work(); } } });
    const real = fetch;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (!url.startsWith('/')) return real(url, init);
      const cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await call(init.method ?? 'GET', url, { ...(init.headers as Record<string, string>), cookie, ...(init.method === 'POST' ? { origin: SITE } : {}) }, init.body ?? undefined);
      for (const [name, line] of Object.entries(res.set)) { if (line.includes('Max-Age=0')) cookies.delete(name); else cookies.set(name, valueOf(line)); }
      return new Response(res.text, { status: res.status });
    });
  });

  it('connects, uploads a slow ride and disconnects', async () => {
    const win = { closed: false, location: { href: '' }, close() { this.closed = true; } };
    vi.stubGlobal('window', { open: () => win });
    vi.stubGlobal('document', { hasFocus: () => true });
    replies['POST /oauth/token'] = [token()];
    const going = stravaConnect(5000, 5);
    await vi.waitFor(() => expect(win.location.href).toBe('/strava/auth/start'));
    // The sign-in window shares the cookies.
    const start = await call('GET', win.location.href);
    const cookie = `${STATE.name}=${valueOf(start.set[STATE.name]!)}`;
    const back = await call('GET', `/strava/auth/callback?code=abc&scope=activity:write&state=${new URL(start.headers.get('location')!).searchParams.get('state')}`, { cookie });
    cookies.set(TOKENS.name, valueOf(back.set[TOKENS.name]!));
    await going;
    expect(await stravaStatus()).toEqual({ running: true, configured: true, connected: true, athlete: 'Test Rider', online: true });

    replies['POST /api/v3/uploads'] = [busy()];
    replies['GET /api/v3/uploads/77'] = [busy(), busy(), busy(), done(33)];
    expect(await stravaUpload(new Uint8Array(fit()), 'Lap', [1, 1, 1])).toBe('https://www.strava.com/activities/33');

    replies['POST /oauth/revoke'] = [{ body: '' }];
    expect(await stravaDisconnect()).toBe(true);
    expect((await stravaStatus()).connected).toBe(false);
    expect(turns).toEqual(['strava', 'strava']);
  });
  it('points a rider whom Strava turned away to the file', async () => {
    // Strava may refuse on its own page, so the game only sees that the window was closed.
    vi.stubGlobal('window', { open: () => ({ closed: true, location: { href: '' }, close() {} }) });
    vi.stubGlobal('document', { hasFocus: () => true });
    const error = await stravaConnect(5000, 5).catch((e: Error) => e.message);
    expect(error).toMatch(/few riders/);
    expect(error).toContain('save the FIT file');
  });
  it('stops asking after a while, or when Strava found something wrong', async () => {
    cookies.set(TOKENS.name, rider().slice(TOKENS.name.length + 1));
    replies['POST /api/v3/uploads'] = [busy(), busy()];
    replies['GET /api/v3/uploads/77'] = [busy(), busy(), busy(), busy()];
    await expect(stravaUpload(new Uint8Array(fit()), 'Lap', [1, 1])).rejects.toThrow('still processing');
    replies['GET /api/v3/uploads/77'] = [busy(), busy(), { body: { id: 77, error: 'The file is empty.' } }];
    await expect(stravaUpload(new Uint8Array(fit()), 'Lap', [1, 1])).rejects.toThrow('The file is empty.');
  });
  it('never sends a rider to a terminal or a settings file', async () => {
    const texts: string[] = [];
    const said = async (work: () => Promise<unknown>) => { texts.push(await work().then(() => 'nothing', (e: Error) => e.message)); };
    vi.stubGlobal('window', { open: () => ({ closed: false, location: { href: '' }, close() {} }) });
    const ride = () => stravaUpload(new Uint8Array(fit()), 'Lap', []);
    cfg.missing = ['STRAVA_CLIENT_ID'];
    await said(() => stravaConnect(20, 5)); await said(ride);
    cfg.missing = [];
    vi.stubGlobal('fetch', async () => new Response('FUNCTION_PAYLOAD_TOO_LARGE', { status: 413 }));
    await said(ride);
    vi.stubGlobal('fetch', async () => { throw new TypeError('failed'); });
    expect(await stravaStatus()).toEqual({ running: false, configured: false, connected: false, online: true });
    await said(() => stravaConnect(20, 5)); await said(ride); await said(stravaDisconnect);
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ running: true, site: SITE })));
    await said(() => stravaConnect(20, 5));
    expect(texts[2]).toContain('too large');
    expect(texts[6]).toContain(SITE);
    for (const t of texts) { expect(t).not.toBe('nothing'); expect(t).not.toMatch(/npm|terminal|SETUP|folder|helper|\.env/i); }
  });
});
