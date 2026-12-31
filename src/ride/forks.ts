/** Where the roads of two maps part: up to there both have the same road, so a rider can go on over either of them. No drawing here. */
import { MAPS, type MapId } from '../maps';

/** Where a map's own road begins, metres along its lap, the compass bearing in which it leads away from there, and from how many metres before the fork it bends towards the road that both have. */
interface Arm { at: number; bearing: number; bends?: number }
interface Fork {
  /** The bearing in which the road that both have leads away, and how long it is. */
  shared: number;
  long: number;
  /** It lies beyond this place, the usual way round. Otherwise it ends here. */
  after: boolean;
  roads: Partial<Record<MapId, Arm>>;
  /** The roads don't part here. The way of this map ends, and only those who come to its end have something to choose. */
  ends?: MapId;
}

/** tests/forks.test.ts holds these against the roads themselves. */
export const FORKS: readonly Fork[] = [
  // In Bezdonys: the loop turns right towards Ąžuolinė, straight on it goes to Nemenčinė and Verkiai.
  { shared: 145, long: 11_880, after: true, roads: { bezdonys: { at: 9_352, bearing: 233, bends: 14 }, treniruociu: { at: 32_064, bearing: 40, bends: 26 } } },
  // Treniruočių ratas ends at the start line of the loop round Bezdonys. Whoever has seen their time there can ride on into a lap of that one.
  { shared: 245, long: 11_000, after: false, ends: 'treniruociu', roads: { treniruociu: { at: 43_241, bearing: 55 }, bezdonys: { at: 214, bearing: 55 } } },
];

/** One of the two roads: on which map it goes on, and how far it turns off, degrees, to the right if more than 0. */
export interface Road { map: MapId; turn: number; /** It goes no farther. */ ends?: boolean }
export interface Choice {
  /** Metres to the place where the roads part. */
  metres: number;
  /** The road of the map they are on, and from how many metres before the fork it bends away from the straight line over the junction. */
  stay: Road & { bends: number };
  /** The road of the other one: where it begins there, how far behind the fork the straight line comes to it, and whether it leads the other way round. */
  other: Road & { at: number; bends: number; back: boolean };
  /** They come over the road that both maps have. Then the other map looks the same before the fork, and this many metres back. */
  shared: number;
}

/** Whoever comes over a road that only one map has can go on over the other one's as long as it leads nearly straight on. */
const STRAIGHT = 30;
const round = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** The next fork ahead of somebody at `s`, as the map counts it, or null if the map has none. `length`: of its lap. `back`: they ride the other way round. */
export function nextFork(map: MapId, s: number, back: boolean, length: number): Choice | null {
  let next: Choice | null = null;
  for (const { shared, long, after, roads, ends } of FORKS) {
    const own = roads[map], both = back === after;
    if (!own || (ends && (ends !== map || !both))) continue;
    // On a way that is no loop, what lies behind doesn't come again.
    const far = back ? s - own.at : own.at - s, metres = MAPS[map].finish === undefined ? ((far % length) + length) % length : far;
    if (metres < 0 || (next && next.metres <= metres)) continue;
    const heading = (both ? shared : own.bearing) + 180;
    for (const [id, arm] of Object.entries(roads) as [MapId, Arm][]) {
      const turn = round(arm.bearing - heading);
      if (id === map || (!both && Math.abs(turn) > STRAIGHT)) continue;
      next = { metres, stay: { map, turn: round((both ? own.bearing : shared) - heading), bends: own.bends ?? 0, ...(ends && { ends: true }) }, other: { map: id, turn, at: arm.at, bends: arm.bends ?? 0, back: after }, shared: both ? long : 0 };
    }
  }
  return next;
}

/** The one of the two that lies on this hand of the other. */
export const roadOn = (side: 'left' | 'right', { stay, other }: Choice): Road => ((!!stay.ends || stay.turn < other.turn) === (side === 'left') ? stay : other);
export const wayOf = ({ turn, ends }: Road) => (ends ? 'Finish here' : Math.abs(turn) < STRAIGHT ? 'Straight on' : turn < 0 ? 'Turn left' : 'Turn right');
export const nameOf = ({ map }: Road) => MAPS[map].name;
