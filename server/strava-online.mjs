/**
 * Strava uploads for the game on the internet, where many riders share one server. There is no
 * database: each rider's tokens live in an encrypted cookie in their own browser, which only this
 * server can read. api/strava.mjs hands Vercel's requests to it; the local helper is strava.mjs.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  DEFAULT_OAUTH, JSON_HEADERS, LEAVE_HEADERS, PAGE_HEADERS, Problem, apiAddress, askUpload, checkFit, collect, explain,
  finishSignIn, followUpload, pageText, renew, revoke, rideName, runsOut, sendRide, signInAddress, tooBig,
} from './strava-core.mjs';

// Vercel turns away requests above 4.5 MB. A ride of ten hours is about 1 MB.
const MAX_FIT_BYTES = 4 * 1024 * 1024;
const MIN_SECRET = 32;
// "__Host-" makes browsers insist on https, this exact address and no other site setting the cookie.
const TOKENS = { name: '__Host-strava', seconds: 180 * 86_400 };
const STATE = { name: '__Host-strava-state', seconds: 10 * 60 };
const BY_HAND = 'You can save the FIT file and upload it at strava.com/upload/select.';
const TEXTS = {
  private: 'Uploading straight from this game is private. The ride file works for everybody: save the FIT file and upload it at strava.com/upload/select.',
  unreachable: `The game could not reach Strava. Try again in a few minutes. ${BY_HAND}`,
  moved: `The game cannot use Strava right now. ${BY_HAND}`,
  refused: (code) => (code === 403
    ? `Strava did not let the game connect your account. It may have reached the number of riders Strava allows. ${BY_HAND}`
    : `Strava did not accept the sign-in (code ${code}). Close this window and try again in a few minutes.`),
};

// --- settings ---

/**
 * The one address riders come to. It is never taken from a request: whoever could choose it would
 * decide where Strava sends the sign-in code.
 */
function siteAddress(env) {
  const given = (env.STRAVA_SITE_URL || env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(given) ? given : `https://${given}`);
    return url.protocol === 'https:' ? url.origin : null;
  } catch { return null; }
}

/** What each variable must be, for the function's log. */
const NEEDED = {
  STRAVA_CLIENT_ID: 'shown on strava.com/settings/api',
  STRAVA_CLIENT_SECRET: 'shown on strava.com/settings/api',
  STRAVA_SITE_URL: 'the address of the game, starting with https://',
  STRAVA_COOKIE_SECRET: `at least ${MIN_SECRET} characters, or leave it out`,
  STRAVA_ATHLETE_ID: 'only digits, or leave it out',
  STRAVA_API_BASE: 'an https address on strava.com, or leave it out',
};

/**
 * The owner should not have to invent a second secret, so the one for the cookies is made from
 * Strava's, under a label of its own: the two are never the same key, and the cookies give nothing
 * away about Strava's. When the client secret (or STRAVA_COOKIE_SECRET, where it is set) changes,
 * old cookies cannot be read any more and everybody connects again.
 */
const cookieSecretFrom = (clientSecret) =>
  Buffer.from(hkdfSync('sha256', clientSecret, 'valakampiai-strava-v1', 'secret for the cookies', 32)).toString('base64url');

/** `missing` names the variables that are absent or unusable, never their values. */
export function configFromEnv(env) {
  const read = (name) => (env[name] ?? '').trim();
  const cfg = {
    clientId: read('STRAVA_CLIENT_ID'), clientSecret: read('STRAVA_CLIENT_SECRET'), athleteId: read('STRAVA_ATHLETE_ID'),
    cookieSecret: read('STRAVA_COOKIE_SECRET') || cookieSecretFrom(read('STRAVA_CLIENT_SECRET')),
    site: siteAddress(env), apiBase: apiAddress(read('STRAVA_API_BASE')), oauthBase: DEFAULT_OAUTH,
  };
  const missing = [
    !cfg.clientId && 'STRAVA_CLIENT_ID', !cfg.clientSecret && 'STRAVA_CLIENT_SECRET',
    cfg.cookieSecret.length < MIN_SECRET && 'STRAVA_COOKIE_SECRET', !cfg.site && 'STRAVA_SITE_URL',
    !/^\d*$/.test(cfg.athleteId) && 'STRAVA_ATHLETE_ID', !cfg.apiBase && 'STRAVA_API_BASE',
  ].filter(Boolean);
  return { ...cfg, missing };
}

// --- cookies ---

/** Each cookie has its own key, so one can never be passed off as the other. */
const keyFor = (secret, name) => Buffer.from(hkdfSync('sha256', secret, 'valakampiai-strava-v1', name, 32));

/** The end date goes inside as well, because a copied cookie does not obey the browser's own date. */
export function seal(secret, { name, seconds }, data) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', keyFor(secret, name), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ until: Date.now() + seconds * 1000, data }), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Null for anything that was not sealed here, was changed, or is too old. */
export function unseal(secret, { name }, text) {
  try {
    const raw = Buffer.from(text, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', keyFor(secret, name), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const { until, data } = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    return until > Date.now() ? data : null;
  } catch { return null; }
}

const cookieLine = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/** The cookies of one request, and those to send back with whatever the answer turns out to be. */
function cookieJar(request, secret) {
  const sent = new Map((request.headers.get('cookie') ?? '').split(';').map((c) => {
    const at = c.indexOf('=');
    return [c.slice(0, at).trim(), c.slice(at + 1).trim()];
  }));
  const lines = new Map();
  return {
    lines,
    read: (kind) => unseal(secret, kind, sent.get(kind.name) ?? ''),
    keep: (kind, data) => lines.set(kind.name, cookieLine(kind.name, seal(secret, kind, data), kind.seconds)),
    drop: (kind) => lines.set(kind.name, cookieLine(kind.name, '', 0)),
  };
}

const same = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Answers a web Request with a Response.
 * @param {object} o
 * @param {() => ReturnType<typeof configFromEnv>} o.config
 * @param {number} o.budgetMs  longest time to spend on Strava per request, well inside Vercel's limit
 */
export function createOnlineHandler({
  config = () => configFromEnv(process.env), maxBytes = MAX_FIT_BYTES, pollMs = 2000, pollTries = 3, budgetMs = 45_000,
} = {}) {
  let told = false;

  const answer = (status, headers, body, jar) => {
    const h = new Headers(headers);
    for (const line of jar?.lines.values() ?? []) h.append('Set-Cookie', line);
    return new Response(body, { status, headers: h });
  };
  const json = (status, body, jar) => answer(status, JSON_HEADERS, JSON.stringify(body), jar);
  const page = (status, title, text, jar) => answer(status, PAGE_HEADERS, pageText(title, text), jar);

  /** The rider's tokens, renewed when they are about to run out. */
  async function freshTokens({ cfg, jar }) {
    const t = jar.read(TOKENS);
    if (!t) throw new Problem(401, 'Strava is not connected yet.');
    if (!runsOut(t)) return t;
    // From here on only the new tokens work, so they go back to the browser even if the rest fails.
    const next = await renew(cfg, t);
    jar.keep(TOKENS, next);
    return next;
  }

  const uploaded = (sent, jar) => (sent.url ? json(200, { url: sent.url }, jar) : json(202, { pending: sent.id }, jar));

  // --- routes ---
  function authStart({ cfg, jar }) {
    const state = randomBytes(24).toString('base64url');
    jar.keep(STATE, state);
    return answer(302, { ...LEAVE_HEADERS, Location: signInAddress(cfg, state, `${cfg.site}/strava/auth/callback`) }, null, jar);
  }

  async function authCallback({ cfg, jar, query }) {
    const state = jar.read(STATE);
    if (!state || !same(state, query.get('state') ?? '')) {
      throw new Problem(400, 'This sign-in link is not valid any more. Close this window and connect Strava from the game again.');
    }
    jar.drop(STATE);
    const tokens = await finishSignIn(cfg, query);
    // Browsers drop cookies above 4 KB, so an endless name must not cost the rider the connection.
    jar.keep(TOKENS, { ...tokens, ...(tokens.athlete ? { athlete: tokens.athlete.slice(0, 100) } : {}) });
    return page(200, 'Connected', 'Strava is connected. You can close this window and go back to the game.', jar);
  }

  async function upload({ cfg, jar, request }) {
    if (!jar.read(TOKENS)) throw new Problem(401, 'Strava is not connected yet.');
    if (Number(request.headers.get('content-length')) > maxBytes) throw tooBig();
    const fit = await collect(request.body ?? [], maxBytes);
    checkFit(fit);
    const tokens = await freshTokens({ cfg, jar });
    const sent = await sendRide(cfg, tokens, fit, rideName(request.headers.get('x-activity-name')));
    return uploaded(await patiently(followUpload(cfg, tokens, sent, { pollMs, pollTries }), sent), jar);
  }

  /** Strava already has the ride here, so trouble while asking about it only means: ask again later. */
  const patiently = (asking, sent) => asking.catch((e) => { if (e.status === 502 || e.status === 429) return sent; throw e; });

  /** Lets the browser go on asking about a ride that Strava needed longer for. */
  async function uploadState({ cfg, jar, query }) {
    const id = query.get('id') ?? '';
    if (!/^\d{1,25}$/.test(id)) throw new Problem(400, 'This upload is not known.');
    const tokens = await freshTokens({ cfg, jar });
    return uploaded(await patiently(askUpload(cfg, tokens, id), { id }), jar);
  }

  async function disconnect({ cfg, jar }) {
    const tokens = jar.read(TOKENS);
    jar.drop(TOKENS);
    const revoked = tokens ? await revoke(cfg, tokens).catch(() => false) : true;
    return json(200, { ok: true, revoked }, jar);
  }

  const routes = {
    'GET /strava/auth/start': authStart,
    'GET /strava/auth/callback': authCallback,
    'POST /strava/upload': upload,
    'GET /strava/upload': uploadState,
    'POST /strava/disconnect': disconnect,
  };

  return async function handler(request) {
    let isPage = false, jar;
    try {
      const url = new URL(request.url);
      // After the rewrite in vercel.json the path may be the function's own; then `path` holds the rest.
      const path = url.pathname.startsWith('/strava/') ? url.pathname : `/strava/${url.searchParams.get('path') ?? ''}`;
      isPage = path.startsWith('/strava/auth/');
      const cfg = { ...config(), texts: TEXTS, signal: AbortSignal.timeout(budgetMs) };
      const ready = cfg.missing.length === 0;
      if (!ready && !told) { told = true; console.warn(`Strava uploads are off. Missing or not usable: ${cfg.missing.map((n) => `${n} (${NEEDED[n]})`).join(', ')}`); }
      // Vercel gives every version its own address too, but cookies and Strava only know the main one.
      const here = ready && `https://${(request.headers.get('host') ?? url.host).toLowerCase()}` === cfg.site;
      if (here) jar = cookieJar(request, cfg.cookieSecret);

      if (`${request.method} ${path}` === 'GET /strava/status') {
        const tokens = jar?.read(TOKENS);
        return json(200, {
          running: true, configured: here, connected: Boolean(tokens),
          ...(tokens?.athlete ? { athlete: tokens.athlete } : {}), ...(ready && !here ? { site: cfg.site } : {}),
        });
      }
      const route = routes[`${request.method} ${path}`];
      if (!route) throw new Problem(404, 'Not found.');
      if (!ready) throw new Problem(409, 'Uploads to Strava are not set up for this game yet.');
      if (!here) throw new Problem(403, `Uploads to Strava work only at ${cfg.site}`);
      if (request.method !== 'GET' && request.headers.get('origin') !== cfg.site) throw new Problem(403, 'Only the game may do this.');
      return await route({ cfg, jar, request, query: url.searchParams });
    } catch (e) {
      if (e?.forget) jar?.drop(TOKENS);
      const [code, message, extra] = explain(e, 'Something went wrong. Try again in a few minutes.');
      return isPage ? page(code, 'Not connected', message, jar) : json(code, { error: message, ...extra }, jar);
    }
  };
}
