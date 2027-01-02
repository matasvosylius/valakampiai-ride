/**
 * Which of two roads the rider takes at the next fork, and when it is time to go over to the other map. No drawing here.
 * On the road that both have, the two maps are the same to the last tree (tools/loop/join.py). So the ride goes over long before the fork, wherever nobody can see it.
 * Nobody ever waits for it: as long as the other map isn't there, there is nothing to choose, and if it doesn't get a place ready in time, the ride goes on over its own road.
 */
import { MAPS } from '../maps';
import type { Choice, Road } from '../ride/forks';
import { roadOn, wayOf } from '../ride/forks';
import type { Route, RoutePoint } from '../ride/route';
import type { Place } from './link';

/** Metres ahead from which a fork can be chosen. */
export const SIGHT = 2000;
/** Metres before the fork where the ride goes over at the latest. */
export const BEFORE = 60;
/** Seconds that a choice has to stand before the ride goes over for it. */
export const STANDS = 1.2;
/**
 * The other page gets a place ready so many seconds ahead of the rider, it is good for so many metres around it, and it is asked again after so many seconds.
 * That work slows down the ride a little, so it waits until the ride can go over, but no longer than until so many seconds before it has to.
 */
const LEAD = 1.5, GOOD = 80, AGAIN = 8, SOON = 8;
/** To get a place ready takes the other page about so many seconds. With less than that left the other road is no longer offered, and so many metres before the fork it is too late for it. */
const NEEDS = 3, LATE = 15;
/** Straight over a junction they go at the latest so many metres before the fork. */
const MUST = 4;
/** Whoever comes over a road that only one of the two has goes over where it begins to bend, see Arm. From so many metres before the fork the road runs straight on for them. */
export const STRAIGHTENS = 70;

/** In the background the game looks only once a second. Whoever was closer than this and has the fork behind them now has just ridden past it. */
const PAST = 60;

export interface RoadNow { name: string; way: string; picked: boolean; other: boolean }
/** The fork as the display shows it. */
export interface ForkNow { metres: number; left: RoadNow; right: RoadNow }

/** Where they are, metres ridden, when that is, seconds, how fast they go, m/s, and whether everything around them can go along or is out of sight.
 * `beside`: a car of this map is right there. */
export interface Here { at: number; time: number; speed: number; clear: () => boolean; beside?: () => boolean }

export class Crossing {
  /** The fork ahead, once it is in sight. */
  choice: Choice | null = null;
  /** They take the road of the other map, and there is a fork in sight where they can. */
  wants = false;
  /** They have asked for it, maybe long before that fork is in sight. */
  asked = false;
  /** There is nothing to choose at this fork any more: they have just come straight over it from the other map, or it is too late. */
  private done = false;
  /** Since when they want it, seconds. */
  private since = 0;
  /** What the other page gets ready: where that is, metres ridden, when it was asked to, and whether it has. */
  private place: { at: number; asked: number; set: boolean } | null = null;
  /** The line that leads straight over the junction, as the other page has laid it. */
  path: Path | null = null;

  /** `c`: the next fork, or null where there is nothing to choose. `there`: the other map is loaded. Returns true when it is time to go over. */
  step(c: Choice | null, there: boolean, here: Here): boolean {
    const was = this.choice;
    if (was && this.wants && was.metres < PAST && (!c || c.other.at !== was.other.at || c.metres > was.metres + 200)) c = { ...was, metres: 0 };
    const near = c && c.metres < SIGHT;
    if (!near) this.done = false;
    const same = !!near && !!was && c!.other.at === was.other.at && c!.metres <= was.metres + 200;
    if (!same) this.wants = false;
    if (was && !same) this.asked = false;
    const last = near ? Crossing.last(c!) : 0, left = near ? c!.metres - last : 0;
    if (near && !this.done) {
      // Whoever wants it goes over as soon as it can't be seen, or else at the last moment. Straight over a junction both maps lead them along the same line, so there is time to let a car go by first.
      const set = there && this.wants && !!this.place?.set;
      if (set && (left <= 0 ? c!.shared || c!.metres < MUST || !here.beside?.() : this.early(c!, here))) { this.choice = c; return true; }
      this.done = this.wants ? !there || (!set && c!.metres <= (c!.shared ? LATE : last)) : there && left < here.speed * NEEDS;
      if (this.done) this.asked = false;
    }
    this.choice = near && there && !this.done ? c : null;
    if (!this.choice) this.wants = false;
    else if (this.asked && !this.wants) this.want(true, here.time);
    if (!this.wants) this.place = this.path = null;
    return false;
  }
  /** Where the ride goes over at the latest, metres before the fork. */
  private static last({ shared, stay }: Choice) { return shared ? BEFORE : stay.bends; }
  /** On the road that both maps have, with everything ready on the other page. */
  private early({ metres, shared }: Choice, { at, time, clear }: Here): boolean {
    return metres < shared && Math.abs(at - this.place!.at) < GOOD && time - this.since >= STANDS && clear();
  }
  /** What the other page has to get ready now: a place so many metres ahead of the rider, or null as long as the last one is good. */
  prepare({ at, time, speed, clear }: Here): number | null {
    const { choice: c, place: p } = this;
    if (!c || !this.wants) return null;
    const last = c.metres - Crossing.last(c);
    if (p && (time - p.asked < AGAIN || (p.set && (!c.shared || at < p.at + GOOD)))) return null;
    if (c.shared && last > speed * SOON && !clear()) return null;
    const ahead = Math.max(0, c.shared ? Math.min(last, speed * LEAD) : last);
    this.place = { at: at + ahead, asked: time, set: false };
    return ahead;
  }
  /** It is ready there. */
  ready(path: Path | null = null) { if (this.place) { this.place.set = true; this.path = path; } }
  /** The road on that hand, please. */
  take(side: 'left' | 'right', time = 0) { if (this.choice) this.ask(roadOn(side, this.choice) === this.choice.other, time); }
  /** The road of the other map, please, or not after all. Before the fork is in sight it is only kept in mind. */
  ask(other: boolean, time = 0) {
    this.asked = other;
    if (this.choice) this.want(other, time);
  }
  private want(other: boolean, time: number) {
    if (this.wants === other) return;
    this.wants = other;
    this.since = time;
    this.place = this.path = null;
  }
  /** They have come over from the other map, or start anew. `done`: straight over the junction, so there is nothing to choose any more. */
  reset(done = false) { this.choice = this.place = this.path = null; this.wants = this.asked = false; this.done = done; }

  now(): ForkNow | null {
    const c = this.choice;
    if (!c) return null;
    const row = (r: Road): RoadNow => ({ name: MAPS[r.map].name, way: r.ends ? wayOf(r) : `${wayOf(r)}, ${MAPS[r.map].km} km`, picked: (r === c.other) === this.wants, other: r === c.other });
    return { metres: c.metres, left: row(roadOn('left', c)), right: row(roadOn('right', c)) };
  }
}

/** The place on this map's road that is the same as one on the other's: metres along the lap, and how far to the right of the middle of the road here the middle of the road there is. */
export function landed(route: Route, { about, at }: Pick<Place, 'about' | 'at'>, reach = 15): { s: number; right: number } {
  const [x, n] = route.placeOf(at);
  let s = about, least = Infinity, right = 0;
  for (let d = -reach; d <= reach; d += 0.25) {
    const p = route.at(about + d), e = x - p.x, m = n - p.n, far = Math.hypot(e, m);
    if (far < least) { least = far; s = about + d; right = e * p.dn - m * p.dx; }
  }
  return { s: route.wrap(s), right };
}

/** How far the line over a junction goes on behind the rider, for the camera and whoever follows. */
const BEHIND = 40, STEP = 2, BEYOND = 90;
/** Places along a way, every two metres: latitude, longitude, height. */
export type Path = [lat: number, lon: number, z: number][];
export interface Across {
  /** Where on the route the line begins, and where it has become the road there. */
  s: number; to: number;
  /** Makes the route run like that. */
  bend: () => void;
  /** The line and some of the road behind it, for the other page: the ride follows it there already. */
  path: Path;
  /** How many metres after the beginning of the line that place is, or null if it isn't on it. */
  find: (at: Place['at']) => number | null;
}
/**
 * The way straight over a junction from a road that this map doesn't have: a line that begins at `at` in the direction `from` and runs into this map's road at `to`, metres along `route`,
 * which leads the way they ride. `heightAt`: of the ground here.
 */
export function across(route: Route, { at, from: [dx, dn] }: Pick<Place, 'at'> & { from: [number, number] }, to: number, heightAt: (x: number, n: number) => number): Across {
  const [x, n] = route.placeOf(at);
  let end = to, p: RoutePoint = route.at(end);
  // Whoever has got farther before anybody looked comes to it later.
  for (let k = 0; k < 40 && (p.x - x) * dx + (p.n - n) * dn < 15; k++) p = route.at(end += 4);
  const far = Math.hypot(p.x - x, p.n - n), lift = p.z - heightAt(p.x, p.n), MANY = 48, metres = [0], line: [number, number][] = [];
  for (let k = 0; k <= MANY; k++) {
    const u = k / MANY, a = 2 * u ** 3 - 3 * u ** 2 + 1, b = (u ** 3 - 2 * u ** 2 + u) * far, c = 1 - a, d = (u ** 3 - u ** 2) * far;
    line.push([a * x + b * dx + c * p.x + d * p.dx, a * n + b * dn + c * p.n + d * p.dn]);
    if (k) metres.push(metres[k - 1]! + Math.hypot(line[k]![0] - line[k - 1]![0], line[k]![1] - line[k - 1]![1]));
  }
  const long = metres[MANY]!, s = end - long;
  const spot = (m: number): [number, number] => {
    if (m <= 0) return [x + dx * m, n + dn * m];
    const k = Math.min(MANY - 1, Math.max(0, metres.findIndex((q) => q > m) - 1)), f = (m - metres[k]!) / (metres[k + 1]! - metres[k]!), [a, b] = [line[k]!, line[k + 1]!];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const on = (m: number): { x: number; n: number; z: number } => { if (m >= long) return route.at(end + m - long); const [e, o] = spot(m); return { x: e, n: o, z: heightAt(e, o) + lift }; };
  const points = Array.from({ length: Math.ceil((long + BEYOND) / STEP) }, (_, k) => on(k * STEP)), { origin: [la, lo] } = route.data, wide = 111_320 * Math.cos((la * Math.PI) / 180);
  const find = (at: Place['at']) => {
    const [e, o] = route.placeOf(at);
    let best = null as number | null, least = 2;
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1]!, b = points[k]!, l = Math.hypot(b.x - a.x, b.n - a.n), t = Math.min(1, Math.max(0, ((e - a.x) * (b.x - a.x) + (o - a.n) * (b.n - a.n)) / (l * l))), d = Math.hypot(a.x + (b.x - a.x) * t - e, a.n + (b.n - a.n) * t - o);
      if (d < least) { least = d; best = (k - 1 + t) * STEP; }
    }
    return best;
  };
  return { s: route.wrap(s), to: end, bend: () => route.detour(s - BEHIND, end - 0.01, (m) => on(m - BEHIND)), path: points.map((q): Path[number] => [la + q.n / 111_132, lo + q.x / wide, q.z]), find };
}

/** From `s` on the road runs along that line for whoever is going to ride straight on over the junction: neither they nor the camera follow its bend any more. */
export function runAlong(route: Route, s: number, path: Path) {
  const points = path.map(([lat, lon, z]) => [...route.placeOf([lat, lon]), z] as const), last = points.length - 1;
  route.detour(s, s + last * STEP - 0.01, (m) => {
    const k = Math.min(last - 1, Math.floor(m / STEP)), f = m / STEP - k, a = points[k]!, b = points[k + 1]!, at = (i: 0 | 1 | 2) => a[i] + (b[i] - a[i]) * f;
    return { x: at(0), n: at(1), z: at(2) };
  });
}
