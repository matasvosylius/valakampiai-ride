/**
 * The rider's name among the local cyclists. Greeting somebody gives points, once for each meeting; riding past several
 * in a row without a sign costs some. Whoever trains in the rider's own group doesn't count as ignored, nor do
 * those who stand at the bus stop; a greeting pleases them all the same.
 */
import type { Cyclist } from './road-users';

export const GREETED = 5, IGNORED = 5;
/** So many in a row without a greeting before it costs anything. */
export const PATIENCE = 3;

/** What just happened to the points. */
export interface RepChange { by: number; why: 'greeted' | 'ignored'; people: number }

export class Rep {
  /** Points won and lost on this ride. */
  won = 0;
  greeted = 0;
  ignored = 0;
  /** How many in a row have been ignored. */
  row = 0;
  /** Everybody met on this ride: `near` until they are past. */
  private met = new WeakMap<Cyclist, 'near' | 'done'>();

  constructor(public points = 0) {}

  /** A new ride: the points stay. */
  start() { this.won = this.greeted = this.ignored = this.row = 0; this.met = new WeakMap(); }

  /** The rider waved, and these saw it. Points only for those who weren't greeted before. */
  wave(seen: readonly Cyclist[]): RepChange | null {
    const fresh = seen.filter((c) => this.met.get(c) !== 'done');
    if (!fresh.length) return null;
    for (const c of fresh) this.met.set(c, 'done');
    this.greeted += fresh.length;
    this.row = 0;
    return this.change(GREETED * fresh.length, 'greeted', fresh.length);
  }

  /** Looks who has just been met. `me` in metres as in traffic.ts; `mine` tells who rides in the rider's group. */
  watch(me: number, cyclists: readonly Cyclist[], mine: (c: Cyclist) => boolean): RepChange | null {
    let past = 0;
    for (const c of cyclists) {
      const off = c.s - me, was = this.met.get(c);
      if (was === 'done') continue;
      if (mine(c)) { this.met.set(c, 'done'); continue; }
      if (c.rest > 0.5) this.met.delete(c); else if (off > 0 && off < 25) this.met.set(c, 'near'); else if (was === 'near' && off < -4) { this.met.set(c, 'done'); past++; } else if (was === 'near' && off > 80) this.met.delete(c);
    }
    if (!past) return null;
    this.ignored += past;
    const before = this.row;
    this.row += past;
    const costly = Math.max(0, this.row - Math.max(before, PATIENCE - 1));
    return costly ? this.change(-IGNORED * costly, 'ignored', this.row) : null;
  }

  /** Never below zero: everybody can start again. */
  private change(by: number, why: RepChange['why'], people: number): RepChange {
    const now = Math.max(0, this.points + by), real = now - this.points;
    this.points = now;
    this.won += real;
    return { by: real, why, people };
  }
}
