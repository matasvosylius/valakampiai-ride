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

/** tests/forks.test.ts holds these, and what is below, against the roads themselves. */
export const FORKS: readonly Fork[] = [
  // Antanavo g. and Kazlų Rūdos g.: left on the short loop, straight on for Antanavas on the long one.
  { shared: 33, long: 22_066, after: false, roads: { ruda: { at: 21_182, bearing: 103, bends: 16 }, 'ruda-plus': { at: 21_182, bearing: 214, bends: 16 } } },
  // The same two on the other side, for those who ride the other way round.
  { shared: 74, long: 22_066, after: true, roads: { ruda: { at: 30_918.7, bearing: 254, bends: 16 }, 'ruda-plus': { at: 48_475, bearing: 139, bends: 16 } } },
  // In Bezdonys: the loop turns right towards Ąžuolinė, straight on it goes to Nemenčinė and Verkiai.
  { shared: 145, long: 11_880, after: true, roads: { bezdonys: { at: 9_349.85, bearing: 233, bends: 24 }, treniruociu: { at: 32_064, bearing: 40, bends: 40 } } },
  // Treniruočių ratas ends at the start line of the loop round Bezdonys. Whoever has seen their time there can ride on into a lap of that one.
  { shared: 245, long: 11_000, after: false, ends: 'treniruociu', roads: { treniruociu: { at: 43_270, bearing: 55 }, bezdonys: { at: 243.7, bearing: 55 } } },
];
/** From where to where a map has a road of its own, metres along it. A way with two ends begins on it. */
export const OWN: Partial<Record<MapId, readonly [from: number | null, to: number]>> = { ruda: [21_182, 30_918.7], 'ruda-plus': [21_182, 48_475], bezdonys: [930, 9_349.85], treniruociu: [null, 32_064] };
/** From where to where that is on a route: a way with two ends has it from its beginning. */
export const ownOf = (map: MapId, route: { from: number }): [from: number, to: number] | null => { const own = OWN[map]; return own ? [own[0] ?? route.from, own[1]] : null; };
/** Where the lap of this map begins on the other one of the two, metres along that. The others begin at the same place. */
const BEGINS: Partial<Record<MapId, number>> = { bezdonys: 43_026.29 };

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

/** Up to so many degrees it is straight on. Whoever comes over a road that only one map has can go on over the other one's if that turns off no more sharply than CORNER: a corner to ride round, not the way back. */
const STRAIGHT = 30, CORNER = 80;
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
      if (id === map || (!both && Math.abs(turn) > CORNER)) continue;
      next = { metres, stay: { map, turn: round((both ? own.bearing : shared) - heading), bends: own.bends ?? 0, ...(ends && { ends: true }) }, other: { map: id, turn, at: arm.at, bends: arm.bends ?? 0, back: after }, shared: both ? long : 0 };
    }
  }
  return next;
}

/** The map whose road parts from this one's somewhere on the lap. */
export function neighbour(map: MapId): MapId | null {
  for (const { roads, ends } of FORKS) if (roads[map] && (!ends || ends === map)) return (Object.keys(roads) as MapId[]).find((id) => id !== map) ?? null;
  return null;
}

/**
 * From so many metres on, the road counts back from the end of the lap for whatever is made up from its metres, like cracks in the asphalt. The two maps are of different
 * lengths, and the road that both have goes on past the start line, so only that way it looks the same in both. The place is in the middle of the road of its own.
 */
export function seamOf(map: MapId): number {
  const [from, to] = OWN[map] ?? [null, 0];
  return from === null ? Infinity : (from + to) / 2;
}
/** And so many metres are added for that, where the other map counts from another start. */
export const countsFrom = (map: MapId) => BEGINS[map] ?? 0;

/**
 * Is this on the road that only this map has, but near enough to where the roads part to be seen from there? On the other map it is just a street in the fields, and what stands
 * beside it has to look the same on both.
 */
export function inSightOfFork(map: MapId, s: number, reach = 400): boolean {
  const own = OWN[map];
  if (!own) return false;
  const [from, to] = own;
  return s > (from ?? 0) && s < to && ((from !== null && s < from + reach) || s > to - reach);
}

/** The one of the two that lies on this hand of the other. */
export const roadOn = (side: 'left' | 'right', { stay, other }: Choice): Road => ((!!stay.ends || stay.turn < other.turn) === (side === 'left') ? stay : other);
export const wayOf = ({ turn, ends }: Road) => (ends ? 'Finish here' : Math.abs(turn) < STRAIGHT ? 'Straight on' : turn < 0 ? 'Turn left' : 'Turn right');
export const nameOf = ({ map }: Road) => MAPS[map].name;
