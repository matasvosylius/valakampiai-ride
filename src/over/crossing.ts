/** Which of two roads the rider takes at the next fork, and when it is time to go over to the other map. No drawing here. */
import { MAPS } from '../maps';
import type { Choice, Road } from '../ride/forks';
import { roadOn, wayOf } from '../ride/forks';
import type { Route, RoutePoint } from '../ride/route';
import type { Place } from './link';

/** Metres ahead from which a fork can be chosen: long enough for the other map to load, also downhill. */
export const SIGHT = 2000;
/** Metres before the fork where the ride goes over. Both maps still look the same there. */
export const BEFORE = 30;
/** Whoever comes over a road that only one of the two has goes over where it begins to bend, see Arm. From so many metres before the fork the road runs straight on for them. */
export const STRAIGHTENS = 70;

/** In the background the game looks only once a second. Whoever was closer than this and has the fork behind them now has just ridden past it. */
const PAST = 60;

export interface RoadNow { name: string; way: string; picked: boolean; other: boolean }
/** The fork as the display shows it. `part`: how much of the other map is loaded, null as long as nobody wants it. `waits`: they stand at the fork because of it. */
export interface ForkNow { metres: number; left: RoadNow; right: RoadNow; part: number | null; waits: boolean }

export class Crossing {
  /** The fork ahead, once it is in sight. */
  choice: Choice | null = null;
  /** They take the road of the other map. */
  wants = false;
  /** They are at the fork, and the other map isn't there yet. */
  waits = false;
  /** They have just come over this fork from the other map. */
  private done = false;

  /** `c`: the next fork, or null where there is nothing to choose. Returns true when it is time to go over. `there`: the other map is ready. */
  step(c: Choice | null, there: boolean): boolean {
    const was = this.choice;
    if (was && this.wants && was.metres < PAST && (!c || c.other.at !== was.other.at || c.metres > was.metres + 200)) c = { ...was, metres: 0 };
    const near = c && c.metres < SIGHT;
    if (!near) this.done = false;
    const choice = near && !this.done ? c : null;
    if (!choice || (this.choice && (choice.other.at !== this.choice.other.at || choice.metres > this.choice.metres + 200))) this.wants = false;
    this.choice = choice;
    const now = this.wants && choice!.metres <= (choice!.shared ? BEFORE : choice!.stay.bends);
    this.waits = now && !there;
    return now && there;
  }
  /** The road on that hand, please. */
  take(side: 'left' | 'right') { if (this.choice) this.wants = roadOn(side, this.choice) === this.choice.other; }
  /** They have come over from the other map, or start anew. */
  reset(over = false) { this.choice = null; this.wants = this.waits = false; this.done = over; }

  now(part: number): ForkNow | null {
    const c = this.choice;
    if (!c) return null;
    const row = (r: Road): RoadNow => ({ name: MAPS[r.map].name, way: r.ends ? wayOf(r) : `${wayOf(r)}, ${MAPS[r.map].km} km`, picked: (r === c.other) === this.wants, other: r === c.other });
    return { metres: c.metres, left: row(roadOn('left', c)), right: row(roadOn('right', c)), part: this.wants ? part : null, waits: this.waits };
  }
}

const placeOf = ({ data: { origin: [la0, lo0] } }: Route, [lat, lon]: Place['at']): [x: number, n: number] => [(lon - lo0) * 111_320 * Math.cos((la0 * Math.PI) / 180), (lat - la0) * 111_132];

/** The place on this map's road that is the same as one on the other's: metres along the lap, and how far to the right of the middle of the road here the middle of the road there is. */
export function landed(route: Route, { about, at }: Pick<Place, 'about' | 'at'>, reach = 15): { s: number; right: number } {
  const [x, n] = placeOf(route, at);
  let s = about, least = Infinity, right = 0;
  for (let d = -reach; d <= reach; d += 0.25) {
    const p = route.at(about + d), e = x - p.x, m = n - p.n, far = Math.hypot(e, m);
    if (far < least) { least = far; s = about + d; right = e * p.dn - m * p.dx; }
  }
  return { s: route.wrap(s), right };
}

/** How far the line over a junction goes on behind the rider, for the camera and whoever follows. */
const BEHIND = 40;
/**
 * The way straight over a junction from a road that this map doesn't have: a line that begins at `at` in the direction `from` and runs into this map's road at `to`, metres along `route`,
 * which leads the way they ride. Returns where on the route that is, and what makes it run like that. `heightAt`: of the ground here.
 */
export function across(route: Route, { at, from: [dx, dn] }: Pick<Place, 'at'> & { from: [number, number] }, to: number, heightAt: (x: number, n: number) => number): { s: number; to: number; bend: () => void } {
  const [x, n] = placeOf(route, at);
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
  return { s: route.wrap(s), to: end, bend: () => route.detour(s - BEHIND, end - 0.01, (m) => { const [e, o] = spot(m - BEHIND); return { x: e, n: o, z: heightAt(e, o) + lift }; }) };
}

/** The road runs straight on from `s` for whoever is going to ride on over the junction there: neither they nor the camera follow its bend any more. */
export function straighten(route: Route, s: number) {
  const { x, n, z, dx, dn } = route.at(s);
  route.detour(s, s + STRAIGHTENS + 40, (m) => ({ x: x + dx * m, n: n + dn * m, z }));
}
