/**
 * Every ride by itself, in this browser: when it was, on which loop, how far and how long. A ride is written down while it goes on, so it is here
 * whether the rider finishes it, closes the page or loses the internet. What counts for the lists is added up apart from this, see ridden.ts.
 */
import { SHORTEST } from './ridden';

export interface Ride {
  /** When it began, Unix milliseconds. That also tells it from the others. */
  at: number;
  /** The loop, see maps.ts. */
  map: string;
  metres: number;
  /** On the move, without breaks. */
  seconds: number;
  /** The mean of the whole ride. */
  watts: number;
  /** So many of the metres were ridden with the keyboard, and don't count for the lists. */
  keyed: number;
  /** The rider has finished it. Otherwise the page was closed on the way, or it still goes on. */
  done: boolean;
}

const KEPT = 'valakampiai-rides';
/** More than a ride a day for a year. The oldest ones give way; their kilometres stay in the total. */
export const MOST = 500;

const sound = (r: Ride | null) => !!r && typeof r.map === 'string' && [r.at, r.metres, r.seconds, r.watts, r.keyed].every((n) => Number.isFinite(n) && n >= 0);

/** All of them, the newest first. */
export function rides(): Ride[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEPT) ?? '[]') as (Ride | null)[];
    return Array.isArray(all) ? all.filter((r): r is Ride => sound(r)).sort((a, b) => b.at - a.at) : [];
  } catch { return []; }
}

/** Writes down how far this ride has got. False if it is too short to be one, or if the browser keeps nothing. */
export function keepRide(ride: Ride): boolean {
  if (!(ride.metres >= SHORTEST) || !sound(ride)) return false;
  const { at, map, done } = ride, now: Ride = { at, map, metres: Math.round(ride.metres), seconds: Math.round(ride.seconds), watts: Math.round(ride.watts), keyed: Math.round(ride.keyed), done };
  try {
    localStorage.setItem(KEPT, JSON.stringify([now, ...rides().filter((r) => r.at !== at)].sort((a, b) => b.at - a.at).slice(0, MOST)));
    return true;
  } catch { return false; }
}

/** Whether any of it counts for the lists. */
export const counts = (r: Ride) => r.metres - r.keyed >= SHORTEST - 1;
