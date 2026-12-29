/**
 * What has been ridden on a trainer in this browser. It is written down while the ride goes on, so that nobody loses it by closing the page: once for
 * the rider's own totals, and once as what the site has yet to hear of, see client.ts. The rides one by one are in rides.ts.
 */
export interface Ridden { rides: number; metres: number; seconds: number; /** The day of the first of these rides, as in "2026-12-27". */ since: string }

const RIDDEN = 'valakampiai-ridden', OWED = 'valakampiai-owed', UNTOLD = 'valakampiai-untold';
/** Metres below which nobody has been for a ride, and the seconds between two times it is written down. */
export const SHORTEST = 100;
const EVERY = 5;
/** Metres in one lap of the first loop. The list of the most kilometres counts in those, wherever they were ridden. */
export const LAP = 5268.68;

const number = (key: string) => { try { return Math.max(0, Number(localStorage.getItem(key)) || 0); } catch { return 0; } };
const put = (key: string, value: number) => { try { localStorage.setItem(key, String(value)); } catch { /* then only what comes later counts */ } };

/** Laps, and parts of laps, that the list of the most kilometres doesn't know of yet. */
export const owed = () => number(OWED);
/** Metres that are missing from what everybody has ridden together. */
export const untold = () => number(UNTOLD);
/** The site has heard of this much. More may have been ridden in the meantime. */
export const heardLaps = (laps: number) => put(OWED, Math.max(0, owed() - laps));
export const heardMetres = (metres: number) => put(UNTOLD, Math.max(0, untold() - metres));

/** Everything so far, or null before the first ride. */
export function ridden(): Ridden | null {
  try {
    const r = JSON.parse(localStorage.getItem(RIDDEN) ?? 'null') as Ridden | null;
    return r && [r.rides, r.metres, r.seconds].every((n) => Number.isFinite(n) && n >= 0) && typeof r.since === 'string' ? r : null;
  } catch { return null; }
}

/** The day where the rider is, not in Greenwich. */
const today = () => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

/** Follows one ride after the other. */
export class Meter {
  private distance = 0;
  private elapsed = 0;
  /** Ridden, but not written down yet. */
  private metres = 0;
  private seconds = 0;
  /** This ride is among the rider's own. */
  counted = false;
  /** Metres of this ride with the keyboard. */
  keyed = 0;

  /** A ride that goes on after the page was closed starts where it was, `counted` if it is among the rider's own already. */
  start(distance = 0, elapsed = 0, counted = false, keyed = 0) { this.distance = distance; this.elapsed = elapsed; this.metres = this.seconds = 0; this.counted = counted; this.keyed = keyed; }

  /** How far the ride has got. What is ridden with the keyboard (not `real`) doesn't count. True when it was written down just now. */
  move(distance: number, elapsed: number, real: boolean): boolean {
    if (real) { this.metres += distance - this.distance; this.seconds += elapsed - this.elapsed; } else this.keyed += distance - this.distance;
    this.distance = distance;
    this.elapsed = elapsed;
    return this.seconds >= EVERY && this.keep();
  }

  /** False if there is nothing to write down yet. */
  keep(): boolean {
    if (this.metres < (this.counted ? 1e-6 : SHORTEST)) return false;
    const was = ridden() ?? { rides: 0, metres: 0, seconds: 0, since: today() };
    const now: Ridden = { ...was, rides: was.rides + (this.counted ? 0 : 1), metres: was.metres + this.metres, seconds: was.seconds + this.seconds };
    try { localStorage.setItem(RIDDEN, JSON.stringify(now)); } catch { /* then there are no totals */ }
    put(OWED, owed() + this.metres / LAP);
    put(UNTOLD, untold() + this.metres);
    this.metres = this.seconds = 0;
    return this.counted = true;
  }
}
