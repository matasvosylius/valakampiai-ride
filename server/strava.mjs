/**
 * Strava upload helper. Runs only on this Mac (127.0.0.1) and keeps the Strava secret and tokens
 * out of the browser. Start it with `npm run strava`. The online version is strava-online.mjs.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_OAUTH, JSON_HEADERS, LEAVE_HEADERS, PAGE_HEADERS, Problem, STILL_BUSY, apiAddress, checkFit, collect, explain,
  finishSignIn, followUpload, pageText, renew, rideName, runsOut, sendRide, signInAddress, tooBig,
} from './strava-core.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST = '127.0.0.1';
const PORT = 8787;
const GAME_PORT = 5173;
const MAX_FIT_BYTES = 25 * 1024 * 1024;
const STATE_LIFETIME_MS = 10 * 60_000;
const TEXTS = {
  unreachable: 'Could not reach Strava. Check the internet connection and try again.',
  moved: 'Strava has moved its address. See STRAVA_API_BASE in docs/SETUP.md.',
  refused: (code) => `Strava did not accept the sign-in (code ${code}). Check the ID and secret in .env.local, then try again.`,
};

/** KEY=value lines, with optional quotes and # comments. */
export function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i.exec(line);
    if (!m) continue;
    const quoted = /^(["'])(.*?)\1/.exec(m[2]);
    out[m[1]] = quoted ? quoted[2] : m[2].replace(/(^|\s)#.*$/, '').trim();
  }
  return out;
}

/** Reads .env.local each time, so saving the file is enough and no restart is needed. */
function configFromFile(file) {
  let env = {};
  try { env = parseEnv(readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const apiBase = apiAddress(env.STRAVA_API_BASE);
  if (!apiBase) throw new Problem(500, 'STRAVA_API_BASE in .env.local must be an https address on strava.com.');
  return { clientId: env.STRAVA_CLIENT_ID ?? '', clientSecret: env.STRAVA_CLIENT_SECRET ?? '', apiBase, oauthBase: DEFAULT_OAUTH };
}

/**
 * @param {object} o
 * @param {() => {clientId: string, clientSecret: string, apiBase: string, oauthBase: string}} o.config
 * @param {string} o.tokenFile
 * @param {Set<string>} o.hosts    allowed Host headers
 * @param {Set<string>} o.origins  allowed Origin headers for requests that change something
 */
export function createStravaHandler({ config, tokenFile, hosts, origins, pollMs = 1500, pollTries = 40, maxBytes = MAX_FIT_BYTES }) {
  const states = new Map(); // one-time state -> expiry
  let refreshing = null;

  // --- tokens ---
  const readTokens = async () => {
    try {
      const t = JSON.parse(await readFile(tokenFile, 'utf8'));
      return t.access_token && t.refresh_token ? t : null;
    } catch { return null; }
  };
  const saveTokens = async (t) => {
    const tmp = `${tokenFile}.${randomBytes(6).toString('hex')}`;
    await writeFile(tmp, JSON.stringify(t), { mode: 0o600, flag: 'wx' });
    await rename(tmp, tokenFile);
  };
  const forgetTokens = () => rm(tokenFile, { force: true });

  /** Strava no longer knows these tokens, so they are of no use here either. */
  const forgetIfDead = async (e) => { if (e.forget) await forgetTokens(); throw e; };

  async function freshTokens(cfg) {
    const t = await readTokens();
    if (!t) throw new Problem(401, 'Strava is not connected yet.');
    if (!runsOut(t)) return t;
    // Strava cancels the old refresh token straight away, so two renewals must never run at once.
    refreshing ??= renew(cfg, t).then(async (next) => { await saveTokens(next); return next; }).catch(forgetIfDead).finally(() => { refreshing = null; });
    return refreshing;
  }

  // --- responses ---
  const json = (res, status, body) => {
    res.writeHead(status, JSON_HEADERS);
    res.end(JSON.stringify(body));
  };
  const page = (res, status, title, text) => {
    res.writeHead(status, PAGE_HEADERS);
    res.end(pageText(title, text));
  };

  function readBody(req) {
    if (Number(req.headers['content-length']) > maxBytes) throw tooBig();
    // The default would cut the connection on an early exit, before the reason could be sent.
    return collect(req.iterator({ destroyOnReturn: false }), maxBytes);
  }

  const requireConfig = () => {
    const cfg = config();
    if (!cfg.clientId || !cfg.clientSecret) throw new Problem(409, 'The Strava ID and secret are not set yet. See docs/SETUP.md.');
    return { ...cfg, texts: TEXTS };
  };

  // --- routes ---
  async function status(req, res) {
    const cfg = config();
    const configured = Boolean(cfg.clientId && cfg.clientSecret);
    const tokens = configured ? await readTokens() : null;
    json(res, 200, { running: true, configured, connected: Boolean(tokens), ...(tokens?.athlete ? { athlete: tokens.athlete } : {}) });
  }

  function authStart(req, res) {
    const cfg = requireConfig();
    const now = Date.now();
    for (const [s, expiry] of states) if (expiry < now || states.size >= 20) states.delete(s);
    const state = randomBytes(24).toString('base64url');
    states.set(state, now + STATE_LIFETIME_MS);
    // Come back the same way the request arrived. Host was checked against the allowed list above.
    res.writeHead(302, { ...LEAVE_HEADERS, Location: signInAddress(cfg, state, `http://${req.headers.host}/strava/auth/callback`) });
    res.end();
  }

  async function authCallback(req, res, query) {
    const state = query.get('state') ?? '';
    const expiry = states.get(state);
    states.delete(state);
    if (!expiry || expiry < Date.now()) {
      return page(res, 400, 'Not connected', 'This sign-in link is not valid any more. Close this window and press Connect with Strava in the game again.');
    }
    await saveTokens(await finishSignIn(requireConfig(), query));
    page(res, 200, 'Connected', 'Strava is connected. You can close this window.');
  }

  async function upload(req, res) {
    const cfg = requireConfig();
    const fit = await readBody(req);
    checkFit(fit);
    const tokens = await freshTokens(cfg);
    const sent = await sendRide(cfg, tokens, fit, rideName(req.headers['x-activity-name']))
      .then((r) => followUpload(cfg, tokens, r, { pollMs, pollTries })).catch(forgetIfDead);
    if (!sent.url) throw new Problem(504, STILL_BUSY);
    json(res, 200, { url: sent.url });
  }

  async function disconnect(req, res) {
    await refreshing?.catch(() => {});
    await forgetTokens();
    json(res, 200, { ok: true });
  }

  const routes = {
    'GET /strava/status': status,
    'GET /strava/auth/start': authStart,
    'GET /strava/auth/callback': authCallback,
    'POST /strava/upload': upload,
    'POST /strava/disconnect': disconnect,
  };

  return async function handler(req, res) {
    let isPage = false;
    try {
      // A page from elsewhere can point its own domain name at 127.0.0.1. Its Host header gives it away.
      if (!hosts.has(String(req.headers.host ?? '').toLowerCase())) throw new Problem(403, 'Wrong address.');
      const url = new URL(req.url ?? '/', 'http://localhost');
      isPage = url.pathname.startsWith('/strava/auth/');
      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) throw new Problem(404, 'Not found.');
      if (req.method !== 'GET' && !origins.has(String(req.headers.origin ?? ''))) throw new Problem(403, 'Only the game may do this.');
      await route(req, res, url.searchParams);
    } catch (e) {
      const [code, message, extra] = explain(e, 'The Strava helper ran into a problem.');
      if (res.headersSent) return res.destroy();
      if (!req.complete) res.setHeader('Connection', 'close');
      if (isPage) page(res, code, 'Not connected', message);
      else json(res, code, { error: message, ...extra });
    }
  };
}

/** Starts the helper. Tests pass port 0 and their own config, so they never touch the real Strava. */
export async function startStrava({
  port = PORT, gamePort = GAME_PORT, config = () => configFromFile(join(ROOT, '.env.local')), tokenFile = join(ROOT, '.strava-token.json'), ...rest
} = {}) {
  const names = ['localhost', '127.0.0.1'];
  const hosts = new Set(names.map((n) => `${n}:${gamePort}`));
  const origins = new Set(names.map((n) => `http://${n}:${gamePort}`));
  const server = createServer(createStravaHandler({ config, tokenFile, hosts, origins, ...rest }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, HOST, resolve); });
  const actual = server.address().port;
  for (const n of names) hosts.add(`${n}:${actual}`);
  return { server, port: actual, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { port } = await startStrava();
    console.log(`Strava helper is running on http://${HOST}:${port}. Leave this window open and press Ctrl+C to stop.`);
    const { clientId, clientSecret } = configFromFile(join(ROOT, '.env.local'));
    if (!clientId || !clientSecret) console.log('The Strava ID and secret are not set yet. See docs/SETUP.md.');
  } catch (e) {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. The helper may already be running in another window.` : e.message);
    process.exit(1);
  }
}
