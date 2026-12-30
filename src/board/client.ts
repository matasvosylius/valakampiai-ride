/** Talks to the list of the fastest laps (server/board.mjs) and remembers who this rider is on it. */
import { inAddress, MAP } from '../maps';
import type { Lap } from '../ui/types';
import { heardLaps, heardMetres, owed, SHORTEST, untold } from './ridden';

export interface Row { who: string; name: string; seconds: number; watts: number | null; day: string | null; parts: number[] | null }
/** Somebody on the list of the most kilometres. Laps are those of the first loop, with a decimal, because parts of them count too. */
export interface Far { who: string; name: string; laps: number; km: number }
export interface Board { week: Row[]; all: Row[]; most: Far[]; /** How many people have ridden here, and how many laps altogether, parts of laps included. */ riders: number; laps: number }
export interface Place { who: string; /** What the list calls them: their name, or "Rider" and a number. */ name: string; week: number; all: number; /** The time that stands, which may be from an earlier day. */ best: number; better: boolean; /** Everything they have ridden so far. */ laps: number; km: number }
/**
 * `id` stays between this browser and the server: whoever has it can change the entry. `who` is what the list shows of it, once there is an entry.
 * `name` is empty for riders who have given none, and `called` what the list says instead.
 */
interface Me { id: string; name: string; who?: string; called?: string }

const KEPT = 'valakampiai-board', COUNTED = 'valakampiai-counted', FIRST = MAP.id === 'valakampiai', /** Each loop keeps its own. */ WAITING = FIRST ? 'valakampiai-lap' : `valakampiai-lap-${MAP.id}`, OFF = 'valakampiai-off', URL = '/api/board';
/** The server takes no more metres than this in one go: a little more than the longest loop. What is left goes with the next ones. */
export const AT_ONCE = 35_000;
const AWAY = 'The list can’t be reached. Check the internet connection and try again.';

export function me(): Me | null {
  try { const m = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Me | null; return m && typeof m.id === 'string' ? m : null; } catch { return null; }
}
function keep(m: Me | null) { try { if (m) localStorage.setItem(KEPT, JSON.stringify(m)); else localStorage.removeItem(KEPT); } catch { /* then the next time is a new entry */ } }

/** The number is kept before it is used, or an answer that gets lost would make two riders of one. */
function mine(): Me { const m = me() ?? { id: crypto.randomUUID(), name: '' }; keep(m); return m; }
/** Whether the rider wants to stay off the list. */
export function isOff(): boolean { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } }

/** `keepalive`: the browser sends it even if the page closes meanwhile. */
async function ask<T>(method: 'GET' | 'POST' | 'DELETE', body?: object, about = '', keepalive = false): Promise<T> {
  let res: Response;
  try { res = await fetch(URL + about, { method, keepalive, signal: AbortSignal.timeout(10_000), ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); } catch { throw new Error(AWAY); }
  const said = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !said) throw Object.assign(new Error(said?.error ?? AWAY), { status: res.status });
  return said;
}

/** The times on this loop, and the kilometres on all of them. Null where there is no list. */
export async function board(): Promise<Board | null> {
  const b = await ask<Board & { on: boolean }>('GET', undefined, FIRST ? '' : `?${inAddress(MAP.id)}`);
  return b.on ? b : null;
}

/** Their fastest lap that is not on the list yet. It stays in this browser for a week, so that nobody loses it by closing the page. */
export const waiting = (): Lap | null => kept()?.lap ?? null;
/** `auto`: ridden since laps go on the list by themselves. Those from before were promised to stay here until the rider adds them. */
function kept(): { lap: Lap; at: number; auto?: boolean } | null {
  try { const w = JSON.parse(localStorage.getItem(WAITING) ?? 'null') as { lap: Lap; at: number; auto?: boolean } | null; return w && Date.now() - w.at < 7 * 86_400_000 ? w : null; } catch { return null; }
}
function wait(lap: Lap | null) { try { if (lap) localStorage.setItem(WAITING, JSON.stringify({ lap, at: Date.now(), auto: true })); else localStorage.removeItem(WAITING); } catch { /* then only the page after the ride offers it */ } }

/** Where the last lap that went on the list has put them. */
let latest: Place | null = null;
/** One thing after the other, or the same laps would be added up twice. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(what: () => Promise<T>): Promise<T> { const now = last.then(what); last = now.catch(() => null); return now; }

async function add(lap: Lap, name = me()?.name ?? ''): Promise<Place> {
  const { id } = mine();
  // The kilometres go by themselves, see `tell`: with the lap as well they could count twice.
  try { latest = await ask<Place>('POST', { ...(FIRST ? {} : { map: MAP.id }), ...lap, parts: lap.parts.map((p) => Math.round(p * 100) / 100), id, ...(name ? { name } : {}) }); } catch (e) {
    // The list will never take this one.
    if ((e as { status?: number }).status === 422) wait(null);
    throw e;
  }
  if ((waiting()?.seconds ?? 0) >= lap.seconds) wait(null);
  keep({ id, name, who: latest.who, called: latest.name });
  return latest;
}
/** `name`: empty for riders who want to give none. */
export const addLap = (lap: Lap, name: string) => inTurn(() => add(lap, name || undefined));

/** Puts the lap that waits on the list. Null if there is nothing to tell. */
export const settle = () => inTurn(async () => { const w = kept(); return w && !isOff() && (me()?.who || w.auto) ? add(w.lap) : latest; });

/** After every full lap on a trainer. `best`: that lap, if it was their fastest so far and may go on the list. */
export async function lapDone(best: Lap | null): Promise<void> {
  if (best && !isOff()) { latest = null; if (best.seconds < (waiting()?.seconds ?? Infinity)) wait(best); }
  await rideDone();
  await settle().catch(() => null);
}

/** What the rider has ridden so far, as the list of the most kilometres has it. */
let sum: { name: string; km: number } | null = null;
/**
 * Tells the site what was ridden: every few minutes on the way, when the page is closed or goes out of sight, after each lap and each ride, and when the
 * page opens, for whatever didn't get through before.
 */
export const rideDone = () => inTurn(async () => { for (let i = 0; i < AT_MOST && await tell(); i++); return sum; });
/** So many times in a row, because the site only listens so often. The rest is told the next time. */
const AT_MOST = 4;

/**
 * What is on its way to the site: so many metres more for everybody together, once for each browser one more person, and the rider's own kilometres if they
 * are on the list. It is written down before it goes, and goes again with the same key until the site has answered. The site counts each key once. So
 * nothing is lost or counted twice when the page closes, or the internet goes, before the answer is there.
 */
interface Parcel { key: string; metres: number; laps: number; first: boolean; listed: boolean }
const PARCEL = 'valakampiai-parcel';
function parcel(): Parcel | null {
  try { const p = JSON.parse(localStorage.getItem(PARCEL) ?? 'null') as Parcel | null; return p && typeof p.key === 'string' && p.metres > 0 && p.laps >= 0 ? p : null; } catch { return null; }
}
function pack(): Parcel | null {
  const metres = Math.min(Math.floor(untold()), AT_ONCE);
  if (metres < SHORTEST) return null;
  const p = { key: crypto.randomUUID(), metres, laps: owed(), first: !localStorage.getItem(COUNTED), listed: !isOff() };
  localStorage.setItem(PARCEL, JSON.stringify(p));
  return p;
}

/** True if there may be more to tell. */
async function tell(): Promise<boolean> {
  try {
    const p = parcel() ?? pack();
    if (!p) return false;
    const m = p.listed && !isOff() ? mine() : null, done = () => { const was = parcel()?.key === p.key; if (was) localStorage.removeItem(PARCEL); return was; };
    let now: { who?: string; name?: string; laps?: number; km?: number };
    try { now = await ask('POST', { rode: true, key: p.key, metres: p.metres, first: p.first, ...(m ? { id: m.id, laps: p.laps } : {}) }, '', true); } catch (e) {
      // The site can't read it. The metres are still there, and go into the next one.
      if ((e as { status?: number }).status === 400) done();
      return false;
    }
    // Another tab may have had the answer already.
    if (done()) {
      heardMetres(p.metres);
      if (p.first) localStorage.setItem(COUNTED, '1');
      if (m && now.who) heardLaps(p.laps);
    }
    if (m && now.who) {
      keep({ ...m, who: now.who, called: now.name });
      sum = { name: now.name!, km: now.km! };
      if (latest) latest = { ...latest, laps: now.laps!, km: now.km! };
    }
    return true;
  } catch { return false; /* nothing the rider has to know about: it is told the next time */ }
}

/** Puts a name to an entry that has none yet. */
export const nameMe = (name: string) => inTurn(async () => {
  const { id } = mine(), now = await ask<{ who: string; name: string }>('POST', { rename: true, id, name });
  keep({ id, name: now.name, who: now.who, called: now.name });
  if (latest) latest = { ...latest, name: now.name };
  if (sum) sum = { ...sum, name: now.name };
  return now.name;
});

/** Off the list, and later rides stay off it as well. */
export const takeOff = () => inTurn(async () => {
  const m = me();
  if (m) await ask('DELETE', { id: m.id });
  keep(null);
  wait(null);
  latest = sum = null;
  try { localStorage.setItem(OFF, '1'); } catch { /* then the next ride goes on again */ }
});
/** From now on their rides go on the list again. */
export function comeBack() { try { localStorage.removeItem(OFF); } catch { /* it was never set */ } }
