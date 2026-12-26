import type { StravaStatus } from '../ui/types';

/** `online`: this is the game on the internet, not on the owner's Mac. `site`: the only address where uploads work, when it is not this one. */
type Status = StravaStatus & { online?: boolean; site?: string };

const OFF: StravaStatus = { running: false, configured: false, connected: false };
const BY_HAND = 'You can save the FIT file and upload it at strava.com/upload/select.';
const STILL_BUSY = 'Strava is still processing the ride. Look at your Strava profile in a few minutes before trying again.';
/** How long to wait before each further question about a slow upload. Strava counts them for all riders together. */
const PAUSES = [3000, 5000, 8000, 12_000, 20_000, 30_000];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Riders online have no terminal and no game folder, so they must not be sent there. */
const online = () => typeof location !== 'undefined' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const notRunning = () => (online() ? `The game could not reach its server. Check the internet connection and try again. ${BY_HAND}`
  : 'The Strava helper is not running. Start it with: npm run strava');
const notConfigured = (site?: string) => (site ? `Uploads to Strava work only at ${site}`
  : online() ? `Uploads to Strava are not set up for this game yet. ${BY_HAND}`
  : 'Strava is not set up yet. Follow docs/SETUP.md first.');

/** Strava swaps the connection for a new one now and then. Two tabs doing that at once would lose it, so they take turns. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : (navigator.locks as LockManager | undefined);
  return locks ? (locks.request('strava', work) as Promise<T>) : work();
}

/** Never throws: when the helper is off, this says running: false. */
export async function stravaStatus(): Promise<Status> {
  const where = online() ? { online: true } : {};
  try {
    const res = await fetch('/strava/status', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { ...OFF, ...where };
    const s = (await res.json()) as Partial<Status>;
    if (s.running !== true) return { ...OFF, ...where };
    return {
      running: true, configured: s.configured === true, connected: s.connected === true,
      ...(s.athlete ? { athlete: s.athlete } : {}), ...(s.site ? { site: s.site } : {}), ...where,
    };
  } catch {
    return { ...OFF, ...where };
  }
}

/** Opens Strava's sign-in window. Must be called straight from a click, or the browser blocks the window. */
export async function stravaConnect(timeoutMs = 5 * 60_000, pollMs = 1000): Promise<void> {
  const win = window.open('about:blank', 'strava', 'popup,width=620,height=820');
  if (!win) throw new Error('The browser blocked the Strava window. Allow pop-ups for this page and try again.');
  const before = await stravaStatus();
  if (before.connected) { win.close(); return; }
  if (!before.running || !before.configured) {
    win.close();
    throw new Error(before.running ? notConfigured(before.site) : notRunning());
  }
  win.location.href = '/strava/auth/start';

  const end = Date.now() + timeoutMs;
  let gone = 0;
  while (Date.now() < end) {
    await sleep(pollMs);
    if ((await stravaStatus()).connected) { win.close(); return; }
    // Some sign-in pages cut the link to this window and then look closed while still open.
    // So the window only counts as closed once the rider is back on this page too.
    gone = win.closed && document.hasFocus() ? gone + 1 : 0;
    if (gone >= 3) throw new Error(online() ? `Strava is not connected. It lets only a few riders connect to this game for now. ${BY_HAND}` : 'The Strava window was closed before the connection was made.');
  }
  win.close();
  throw new Error('Connecting to Strava took too long. Try again.');
}

type Answer = { url?: string; error?: string; pending?: string; revoked?: boolean };

/** Sends the finished ride. Resolves with the address of the new Strava activity. */
export const stravaUpload = (fit: Uint8Array<ArrayBuffer>, name: string, pauses = PAUSES): Promise<string> => inTurn(async () => {
  let res: Response;
  try {
    res = await fetch('/strava/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Activity-Name': encodeURIComponent(name) },
      body: fit,
    });
  } catch {
    throw new Error(notRunning());
  }
  const answer = (await res.json().catch(() => null)) as Answer | null;
  // The hosting service turns away very large files itself, and not with JSON.
  if (!answer && res.status === 413) throw new Error(`The ride file is too large to upload from here. ${BY_HAND}`);
  // Vite answers for the helper when it is off, but not with JSON.
  if (!answer) throw new Error(notRunning());
  if (res.ok && answer.pending) return waitForRide(answer.pending, pauses);
  if (!res.ok || !answer.url) throw new Error(answer.error ?? 'The upload to Strava failed.');
  return answer.url;
});

/** Online the server hands a slow upload back to the browser, because it may not keep a request open for long. */
async function waitForRide(id: string, pauses: number[]): Promise<string> {
  for (const pause of pauses) {
    await sleep(pause);
    // Strava has the ride already, so a lost connection here is no reason to give up.
    const res = await fetch(`/strava/upload?id=${encodeURIComponent(id)}`, { cache: 'no-store' }).catch(() => null);
    const answer = (await res?.json().catch(() => null)) as Answer | null | undefined;
    if (answer?.url && res?.ok) return answer.url;
    if (answer?.error && res && res.status < 500 && res.status !== 429) throw new Error(answer.error);
  }
  throw new Error(STILL_BUSY);
}

/** Forgets the connection in this browser and ends it at Strava. False when Strava did not confirm its part. */
export const stravaDisconnect = (): Promise<boolean> => inTurn(async () => {
  const res = await fetch('/strava/disconnect', { method: 'POST' }).catch(() => null);
  if (!res) throw new Error(notRunning());
  const answer = (await res.json().catch(() => null)) as Answer | null;
  if (!res.ok || !answer) throw new Error(answer?.error ?? 'Strava could not be disconnected. Try again.');
  return answer.revoked === true;
});
