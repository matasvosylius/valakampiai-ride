/**
 * What the helper on this Mac (strava.mjs) and the online version (strava-online.mjs) share:
 * everything said to Strava, and everything said to the rider about it. It keeps nothing itself.
 *
 * `cfg` is { clientId, clientSecret, apiBase, oauthBase }, plus:
 *   texts   sentences that differ, because a rider online has no settings file to look at
 *   signal  optional, ends all calls of one request together
 *   athleteId  optional, the only Strava account that may connect
 */
import { createHash } from 'node:crypto';

export const DEFAULT_API = 'https://www.strava.com/api/v3';
export const DEFAULT_OAUTH = 'https://www.strava.com/oauth';
const REFRESH_BEFORE_S = 10 * 60;
const SCOPE = 'activity:write';
const CONNECT_AGAIN = 'Strava no longer accepts the saved connection. Connect Strava again.';
export const STILL_BUSY = 'Strava is still processing the ride. Look at your Strava profile in a few minutes before trying again.';

/** An error whose message is safe and useful to show to the rider. `forget` means the saved connection is dead. */
export class Problem extends Error {
  constructor(status, message, extra = {}, forget = false) { super(message); this.status = status; this.extra = extra; this.forget = forget; }
}

/** Strava's address, or null when the given one is not Strava's: the rider's access is sent there. */
export function apiAddress(text) {
  const base = (text || DEFAULT_API).replace(/\/+$/, '');
  return /^https:\/\/([a-z0-9-]+\.)*strava\.com(\/|$)/.test(base) ? base : null;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Strava ids are growing past what a JavaScript number can hold, so long ones are kept as text. */
const parseStrava = (text) => {
  try { return JSON.parse(text.replace(/("(?:id|activity_id)"\s*:\s*)(\d{16,})/g, '$1"$2"')) ?? {}; } catch { return {}; }
};

// --- calls to Strava ---
async function strava(cfg, url, init) {
  let res, text;
  try {
    res = await fetch(url, { ...init, redirect: 'manual', signal: cfg.signal ?? AbortSignal.timeout(60_000) });
    text = await res.text();
  } catch {
    throw new Problem(502, cfg.texts.unreachable);
  }
  if (res.status >= 300 && res.status < 400) throw new Problem(502, cfg.texts.moved);
  if (res.status === 429) throw new Problem(429, 'Strava is limiting requests right now. Try again in 15 minutes.');
  return { status: res.status, ok: res.ok, data: parseStrava(text) };
}

const requestToken = (cfg, fields) => strava(cfg, `${cfg.oauthBase}/token`, {
  method: 'POST',
  headers: { Accept: 'application/json' },
  body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...fields }),
});

/** Strava's error text can contain HTML. Keep it plain, short and free of anything secret. */
function plain(text, cfg, tokens) {
  let s = String(text).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  for (const secret of [cfg.clientSecret, tokens.access_token, tokens.refresh_token]) if (secret) s = s.replaceAll(secret, '***');
  return s;
}

// --- signing in ---
export function signInAddress(cfg, state, redirectUri) {
  const url = new URL(`${cfg.oauthBase}/authorize`);
  url.search = new URLSearchParams({
    client_id: cfg.clientId, response_type: 'code', approval_prompt: 'auto', scope: SCOPE, state, redirect_uri: redirectUri,
  }).toString();
  return url.href;
}

/** The second half of signing in, once `state` was found to be right. Returns the tokens to keep. */
export async function finishSignIn(cfg, query) {
  if (query.get('error')) throw new Problem(400, 'Strava access was not granted. Close this window. You can try again from the game.');
  const allowed = (scope) => scope.split(/[\s,]+/).includes(SCOPE);
  const noPermission = () => new Problem(400, 'The upload permission was left unticked. Close this window, press Connect with Strava again and keep it ticked.');
  if (!allowed(query.get('scope') ?? '')) throw noPermission();
  const r = await requestToken(cfg, { grant_type: 'authorization_code', code: query.get('code') ?? '' });
  if (!r.ok || !r.data.access_token || !r.data.refresh_token) throw new Problem(502, cfg.texts.refused(r.status));
  if (cfg.athleteId && String(r.data.athlete?.id ?? '') !== cfg.athleteId) {
    // Strava has already let the game in, so that is undone before anything else.
    await revoke(cfg, r.data).catch(() => false);
    throw new Problem(403, cfg.texts.private);
  }
  if (typeof r.data.scope === 'string' && !allowed(r.data.scope)) throw noPermission();
  const { access_token, refresh_token, expires_at, athlete } = r.data;
  const name = [athlete?.firstname, athlete?.lastname].filter(Boolean).join(' ');
  return { access_token, refresh_token, expires_at, ...(name ? { athlete: name } : {}) };
}

export const runsOut = (tokens) => !(tokens.expires_at - Date.now() / 1000 > REFRESH_BEFORE_S);

/** Strava cancels the old refresh token straight away, so whoever calls this must keep the answer. */
export async function renew(cfg, old) {
  const r = await requestToken(cfg, { grant_type: 'refresh_token', refresh_token: old.refresh_token });
  if (r.status === 400 || r.status === 401) throw new Problem(401, CONNECT_AGAIN, {}, true);
  if (!r.ok || !r.data.access_token || !r.data.refresh_token) throw new Problem(502, `Strava could not renew the connection (code ${r.status}). Try again later.`);
  return { ...old, access_token: r.data.access_token, refresh_token: r.data.refresh_token, expires_at: r.data.expires_at };
}

/** Ends the game's access at Strava itself. True when Strava confirmed it. */
export async function revoke(cfg, tokens) {
  const r = await strava(cfg, `${cfg.oauthBase}/revoke`, {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}` },
    body: new URLSearchParams({ token: tokens.refresh_token, token_type_hint: 'refresh_token' }),
  });
  return r.ok;
}

// --- the ride ---
export function rideName(header) {
  try { return decodeURIComponent(String(header ?? '')).trim().slice(0, 200); } catch { return ''; /* the default is used */ }
}

export const tooBig = () => new Problem(413, 'The ride file is too large to upload.');

/** Collects a request body and stops as soon as it is too long. */
export async function collect(parts, maxBytes) {
  const kept = [];
  let size = 0;
  for await (const part of parts) {
    size += part.length;
    if (size > maxBytes) throw tooBig();
    kept.push(part);
  }
  return Buffer.concat(kept);
}

export function checkFit(fit) {
  if (fit.length < 14 || fit.toString('latin1', 8, 12) !== '.FIT') throw new Problem(400, 'This is not a FIT ride file.');
}

const bearer = (tokens) => ({ Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' });

/** What an answer about an upload means: { url } when the activity is there, { id } while Strava is still busy. */
function readUpload(cfg, tokens, { status, ok, data: d }) {
  if (status === 401) throw new Problem(401, CONNECT_AGAIN, {}, true);
  if (d.error) {
    const same = /duplicate of/i.test(d.error) && /(?:activities\/|activity\s+)(\d+)/i.exec(d.error);
    if (same) {
      const url = `https://www.strava.com/activities/${same[1]}`;
      throw new Problem(409, `This ride is already on Strava: ${url}`, { url });
    }
    throw new Problem(422, `Strava could not use this ride: ${plain(d.error, cfg, tokens)}`);
  }
  if (!ok) throw new Problem(502, `Strava did not accept the upload (code ${status}). Try again later.`);
  if (/^\d+$/.test(String(d.activity_id ?? ''))) return { url: `https://www.strava.com/activities/${d.activity_id}` };
  const id = String(d.id_str ?? d.id ?? '');
  if (!/^\d+$/.test(id)) throw new Problem(502, 'Strava sent an answer the game does not understand.');
  return { id };
}

export async function sendRide(cfg, tokens, fit, name) {
  // The same ride always gets the same file name, which makes a repeated upload easy to recognise.
  const file = `ride-${createHash('sha256').update(fit).digest('hex').slice(0, 16)}`;
  const form = new FormData();
  form.set('data_type', 'fit');
  form.set('sport_type', 'VirtualRide');
  // Not `trainer`: that marks the ride as indoor, and Strava hides the map of those. The sport says already that it is virtual.
  form.set('name', name || 'Virtual ride');
  form.set('external_id', file);
  form.set('file', new Blob([fit], { type: 'application/octet-stream' }), `${file}.fit`);
  return readUpload(cfg, tokens, await strava(cfg, `${cfg.apiBase}/uploads`, { method: 'POST', headers: bearer(tokens), body: form }));
}

export const askUpload = async (cfg, tokens, id) =>
  readUpload(cfg, tokens, await strava(cfg, `${cfg.apiBase}/uploads/${id}`, { headers: bearer(tokens) }));

/** Asks again until the activity is there or the tries are used up. Returns the last answer either way. */
export async function followUpload(cfg, tokens, sent, { pollMs, pollTries }) {
  let now = sent;
  for (let i = 0; !now.url && i < pollTries; i++) {
    await sleep(pollMs);
    now = await askUpload(cfg, tokens, now.id);
  }
  return now;
}

// --- answers to the browser ---
export const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
export const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
};
export const LEAVE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

/** The small page in the sign-in window. */
export const pageText = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title>
<body style="font:18px/1.5 system-ui;max-width:28em;margin:20vh auto;padding:0 1em"><h1 style="font-size:1.5em">${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></body></html>`;

/** The status and text to answer an error with. Only its kind is logged: messages from elsewhere could carry private data. */
export function explain(e, otherwise) {
  if (e instanceof Problem) return [e.status, e.message, e.extra];
  console.error(`Unexpected error: ${e?.name ?? 'unknown'} ${e?.code ?? ''}`);
  return [500, otherwise, {}];
}
