/** Talks to the list of the fastest laps (server/board.mjs) and remembers who this rider is on it. */
import type { Lap } from '../ui/types';

export interface Row { who: string; name: string; seconds: number; watts: number | null; day: string | null; parts: number[] | null }
/** Somebody on the list of the most kilometres. */
export interface Far { who: string; name: string; laps: number; km: number }
export interface Board { week: Row[]; all: Row[]; most: Far[]; /** How many people have ridden the whole loop, and how many laps altogether. */ riders: number; laps: number }
export interface Place { who: string; week: number; all: number; /** The time that stands, which may be from an earlier day. */ best: number; better: boolean; /** Everything they have ridden so far. */ laps: number; km: number }
/** `id` stays between this browser and the server: whoever has it can change the entry. `who` is what the list shows of it. */
interface Me { id: string; name: string; who?: string }

const KEPT = 'valakampiai-board', COUNTED = 'valakampiai-counted', OWED = 'valakampiai-owed', URL = '/api/board';
const AWAY = 'The list can’t be reached. Check the internet connection and try again.';

export function me(): Me | null {
  try { const m = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Me | null; return m && typeof m.id === 'string' ? m : null; } catch { return null; }
}
function keep(m: Me | null) { try { if (m) localStorage.setItem(KEPT, JSON.stringify(m)); else localStorage.removeItem(KEPT); } catch { /* then the next time is a new entry */ } }

async function ask<T>(method: 'GET' | 'POST' | 'DELETE', body?: object): Promise<T> {
  let res: Response;
  try { res = await fetch(URL, { method, signal: AbortSignal.timeout(10_000), ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); } catch { throw new Error(AWAY); }
  const said = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !said) throw new Error(said?.error ?? AWAY);
  return said;
}

/** Null where there is no list. */
export async function board(): Promise<Board | null> {
  const b = await ask<Board & { on: boolean }>('GET');
  return b.on ? b : null;
}

/** Full laps on a trainer in this browser that the list of the most kilometres doesn't know of yet. */
function owed(): number { try { return Number(localStorage.getItem(OWED)) || 0; } catch { return 0; } }
function owe(laps: number) { try { localStorage.setItem(OWED, String(laps)); } catch { /* then only what comes later counts */ } }

export async function addLap(lap: Lap, name: string): Promise<Place> {
  const id = me()?.id ?? crypto.randomUUID(), place = await ask<Place>('POST', { ...lap, parts: lap.parts.map((p) => Math.round(p * 100) / 100), id, name, laps: owed() });
  owe(0);
  keep({ id, name, who: place.who });
  return place;
}

/**
 * After every full lap on a trainer: one more lap ridden by everybody together, and once for each browser one more person. Who has put their name on
 * the list also gets it added to their own kilometres; for everybody else this browser remembers it until they do.
 */
export async function countLap(): Promise<void> {
  try {
    const first = !localStorage.getItem(COUNTED), m = me(), laps = owed() + 1, known = !!m?.who;
    owe(laps);
    await ask('POST', { rode: true, first, ...(known ? { id: m!.id, laps } : {}) });
    if (first) localStorage.setItem(COUNTED, '1');
    if (known) owe(0);
  } catch { /* nothing the rider has to know about */ }
}

export async function takeOff(): Promise<void> {
  const m = me();
  if (m) await ask('DELETE', { id: m.id });
  keep(null);
}
