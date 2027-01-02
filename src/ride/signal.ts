/** Before the rider turns into another street they hold out that arm, and have both hands on the bars again when the corner comes. Where a road merely bends nobody does that. No drawing here. */
import type { Route } from './route';

/** A corner where the way goes on along another street: from where to where the road bends, metres along the lap, and to which hand, the usual way round. */
export interface Corner { from: number; to: number; side: -1 | 1 }

/** Degrees between the road before and behind: from so many on it is a corner, and from so many even without another name behind it. */
const TURNS = 38, SHARP = 70;
/** Metres before and behind the middle of a corner that count for it, and how far from it the new name may begin. */
const ROUND = 18, NAMED = 60;

/** The corners of a lap. `streets`: from where on it runs along which street. */
export function corners(route: Pick<Route, 'at' | 'length' | 'open' | 'from' | 'to'>, streets: readonly (readonly [number, string])[]): Corner[] {
  const { length, open } = route, all: Corner[] = [];
  const way = (s: number) => { const { dx, dn } = route.at(s); return Math.atan2(dx, dn); }, between = (a: number, b: number) => { const d = way(b) - way(a); return (Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI; };
  const bend = (s: number) => between(s - ROUND, s + ROUND);
  const named = (s: number) => streets.some(([at, name], i) => { const off = Math.abs(at - s); return name !== streets.at(i - 1)![1] && (open ? off : Math.min(off, length - off)) < NAMED; });
  // A lap may begin in the middle of a corner, which then belongs to its end.
  let first = open ? route.from + ROUND : 0;
  if (!open) while (first < length && Math.abs(bend(first)) >= TURNS) first += 2;
  const last = open ? route.to - ROUND : first + length;
  for (let s = first; s < last; s += 2) {
    if (Math.abs(bend(s)) < TURNS) continue;
    let mid = s, most = 0;
    for (let q = s; q < s + 45 && q <= last; q++) { const b = Math.abs(bend(q)); if (b > most) { most = b; mid = q; } }
    const whole = bend(mid), part = (share: number) => { let q = mid - ROUND; while (q < mid + ROUND && between(mid - ROUND, q) / whole < share) q++; return q; };
    if (most >= SHARP || named(mid)) all.push({ from: part(0.12), to: part(0.88), side: whole > 0 ? 1 : -1 });
    s = mid + 45;
  }
  return all;
}

/** Seconds before the corner when the arm goes out, and when it is no longer worth it. Seconds it stays out, and what it takes to get there and back. */
const AHEAD = 3.5, TOO_LATE = 1.9, HOLDS = 2.45, OUT = 0.5, BACK = 0.55;
/** So many seconds before the corner the hand goes back at the latest, should they come to it faster than it looked. */
const LATEST = 0.95;
/** Slower than this, m/s, they keep both hands on the bars. */
const SLOW = 2;

/** What lies ahead: metres to the corner, and its hand. */
export interface Ahead { metres: number; side: -1 | 0 | 1 }

export class Signal {
  /** Which arm, how far it is out, 0..1, and for how many seconds more it stays. */
  side: -1 | 0 | 1 = 0;
  up = 0;
  left = 0;
  /** It has been shown for the corner ahead. */
  private shown = false;
  /** Metres to it a moment ago. */
  private last = Infinity;

  get busy() { return this.up > 0.05; }
  /** How far the arm is out, and which: to the left below 0, to the right above. */
  get arm() { return this.side * this.up; }

  /** `free`: both hands are on the bars, or this is what one of them is doing. */
  step(dt: number, next: Ahead | null, speed: number, free: boolean) {
    const time = next ? next.metres / Math.max(speed, 0.1) : Infinity;
    // The next one is farther away than the last one was a moment ago: they have ridden round that.
    const passed = !!next && next.metres > this.last + 5;
    if (next) this.last = next.metres;
    if (!next || passed || next.metres > 150 || next.metres <= 0) this.shown = false;
    if (next?.side && next.metres > 0 && !this.shown && free && speed > SLOW && time < AHEAD && time > TOO_LATE) {
      this.shown = true;
      if (this.up === 0) { this.side = next.side; this.left = HOLDS; }
    }
    this.left = free && !passed && time >= LATEST ? Math.max(0, this.left - dt) : 0;
    this.up = Math.min(1, Math.max(0, this.up + (this.left > 0 ? dt / OUT : -dt / BACK)));
    if (this.up === 0 && this.left === 0) this.side = 0;
  }
  /** That hand is needed for something else. */
  drop() { this.left = 0; }
  reset() { this.side = 0; this.up = this.left = 0; this.shown = false; this.last = Infinity; }
}

/** The next corner ahead of somebody at `s`, metres along the lap. `back`: they ride the other way round. */
export function nextCorner(all: readonly Corner[], s: number, back: boolean, { length, open }: Pick<Route, 'length' | 'open'>): Ahead | null {
  let next: Ahead | null = null;
  for (const { from, to, side } of all) {
    const far = back ? s - to : from - s, metres = open ? far : ((far % length) + length) % length;
    if (metres > 0 && (!next || metres < next.metres)) next = { metres, side: back ? (-side as -1 | 1) : side };
  }
  return next;
}
