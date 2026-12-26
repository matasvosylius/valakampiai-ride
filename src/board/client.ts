/** Talks to the list of the fastest laps (server/board.mjs) and remembers who this rider is on it. */
import type { Lap } from '../ui/types';

export interface Row { who: string; name: string; seconds: number; watts: number | null; day: string | null; parts: number[] | null }
export interface Board { week: Row[]; all: Row[]; /** How many people have ridden the whole loop. */ riders: number }
export interface Place { who: string; week: number; all: number; /** The time that stands, which may be from an earlier day. */ best: number; better: boolean }
/** `id` stays between this browser and the server: whoever has it can change the entry. `who` is what the list shows of it. */
interface Me { id: string; name: string; who?: string }

const KEPT = 'valakampiai-board', COUNTED = 'valakampiai-counted', URL = '/api/board';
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

export async function addLap(lap: Lap, name: string): Promise<Place> {
  const id = me()?.id ?? crypto.randomUUID(), place = await ask<Place>('POST', { ...lap, parts: lap.parts.map((p) => Math.round(p * 100) / 100), id, name });
  keep({ id, name, who: place.who });
  return place;
}

let counting = false;
/** After a full lap on a trainer: one more person has ridden the loop. Each browser says so once, and if it didn't arrive, again after the next lap. */
export async function countMe(): Promise<void> {
  try {
    if (counting || localStorage.getItem(COUNTED)) return;
    counting = true;
    await ask('POST', { rode: true });
    localStorage.setItem(COUNTED, '1');
  } catch { /* nothing the rider has to know about */ } finally { counting = false; }
}

export async function takeOff(): Promise<void> {
  const m = me();
  if (m) await ask('DELETE', { id: m.id });
  keep(null);
}
