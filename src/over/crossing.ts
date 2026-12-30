/** Which of two roads the rider takes at the next fork, and when it is time to go over to the other map. No drawing here. */
import { MAPS } from '../maps';
import type { Choice, Road } from '../ride/forks';
import { roadOn, wayOf } from '../ride/forks';
import type { Route } from '../ride/route';
import type { Place } from './link';

/** Metres ahead from which a fork can be chosen: long enough for the other map to load, also downhill. */
export const SIGHT = 2000;
/** Metres before the fork where the ride goes over. Both maps still look the same there. */
export const BEFORE = 30;
/** The same for whoever comes over a road that only one of the two has: only at the fork itself. */
const AT = 3;

export interface RoadNow { name: string; km: string; way: string; picked: boolean; other: boolean }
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
    const near = c && c.metres < SIGHT;
    if (!near) this.done = false;
    const choice = near && !this.done ? c : null;
    if (!choice || (this.choice && (choice.other.at !== this.choice.other.at || choice.metres > this.choice.metres + 200))) this.wants = false;
    this.choice = choice;
    const now = this.wants && choice!.metres <= (choice!.shared ? BEFORE : AT);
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
    const row = (r: Road): RoadNow => ({ name: MAPS[r.map].name, km: MAPS[r.map].km, way: wayOf(r), picked: (r === c.other) === this.wants, other: r === c.other });
    return { metres: c.metres, left: row(roadOn('left', c)), right: row(roadOn('right', c)), part: this.wants ? part : null, waits: this.waits };
  }
}

/** The place on this map's road that is the same as one on the other's: metres along the lap, and how far to the right of the middle of the road here the middle of the road there is. */
export function landed(route: Route, { about, at: [lat, lon] }: Pick<Place, 'about' | 'at'>, reach = 15): { s: number; right: number } {
  const { data: { origin: [la0, lo0] } } = route, n = (lat - la0) * 111_132, x = (lon - lo0) * 111_320 * Math.cos((la0 * Math.PI) / 180);
  let s = about, least = Infinity, right = 0;
  for (let d = -reach; d <= reach; d += 0.25) {
    const p = route.at(about + d), e = x - p.x, m = n - p.n, far = Math.hypot(e, m);
    if (far < least) { least = far; s = about + d; right = e * p.dn - m * p.dx; }
  }
  return { s: route.wrap(s), right };
}
