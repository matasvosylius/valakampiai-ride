/** The way there is to ride: position, height and gradient at any distance. Most ways are loops. An open one leads from one place to another. */
export interface GhostLap {
  time: number;
  avgPower: number;
  t: number[];
  s: number[];
  w: number[];
}

export interface RouteData {
  name: string;
  origin: [number, number];
  length: number;
  ds: number;
  x: number[]; // metres east of origin
  n: number[]; // metres north of origin
  z: number[]; // metres above sea level
  /** Only where the way is no loop: metres to its start line and to its finish line. The road goes on for a while beyond both. */
  open?: readonly [number, number];
  ghost: GhostLap[];
  /** Where the loop follows a path for bikes: the road beside it, from which point on, half as wide as this, a place for every point of the loop; `isles` as in beside.ts. `z`: how high it lies there, `deep`: how deep the ditch between the two is. */
  beside?: { from: number; half: number; x: number[]; n: number[]; z?: number[]; deep?: number[]; isles?: [number, number][] }[];
}

export interface RoutePoint {
  x: number;
  n: number;
  z: number;
  /** Unit direction of travel, east/north. */
  dx: number;
  dn: number;
}

const KY = 111132;
/** Metres one can ride on beyond the lines of an open way: time to see how it went and to turn round. The road that is drawn is longer still, so nobody sees its end. */
export const BEYOND = 200;

export class Route {
  readonly length: number;
  readonly count: number;
  readonly ds: number;
  readonly grades: Float32Array;
  /** Where an open way has its start line and its finish line; null for a loop. */
  readonly open: readonly [number, number] | null;
  /** Metres from line to line: once round the loop, or from the start to the finish. */
  readonly lap: number;
  /** Where the lap is counted from: the parts of a lap time, for one. */
  readonly zero: number;
  /** From where to where one can ride and look around. */
  readonly from: number;
  readonly to: number;

  constructor(readonly data: RouteData) {
    this.length = data.length;
    this.open = data.open ?? null;
    this.zero = this.open ? this.open[0] : 0;
    this.lap = this.open ? this.open[1] - this.open[0] : data.length;
    this.from = this.open ? this.open[0] - BEYOND : 0;
    this.to = this.open ? this.open[1] + BEYOND : data.length;
    this.count = data.x.length;
    this.ds = data.length / this.count;
    this.grades = new Float32Array(this.count);
    // Gradient over 20 m centred on each point, as a fraction.
    const k = Math.round(10 / this.ds);
    for (let i = 0; i < this.count; i++) {
      const a = data.z[this.wrapIndex(i - k)]!;
      const b = data.z[this.wrapIndex(i + k)]!;
      this.grades[i] = (b - a) / (2 * k * this.ds);
    }
  }

  /** The same point of the loop. An open way has no more points beyond its ends. */
  wrapIndex(i: number): number {
    return this.open ? Math.min(this.count - 1, Math.max(0, i)) : ((i % this.count) + this.count) % this.count;
  }

  /** The same place, counted from the beginning of the loop. An open way ends where it ends. */
  wrap(s: number): number {
    return this.open ? Math.min(this.length - 1e-6, Math.max(0, s)) : ((s % this.length) + this.length) % this.length;
  }

  /** Metres from one place on to another: round the loop if need be. On an open way it is behind when less than 0. */
  ahead(from: number, to: number): number { return this.open ? to - from : this.wrap(to - from); }

  /** The same place as `s`, counted so that it lies closest to `to`. */
  close(s: number, to: number): number {
    const L = this.length;
    return this.open ? s : to + ((((s - to) % L) + L * 1.5) % L) - L / 2;
  }

  /** The nearest place where one can be. */
  within(s: number): number { return this.open ? Math.min(this.to, Math.max(this.from, s)) : this.wrap(s); }

  /** Is there any road? */
  has(s: number): boolean { return !this.open || (s >= 0 && s <= this.length); }

  /** Where the nearest line across the road is, for a loop whose laps begin at `line`. */
  lineNear(s: number, line: number): number { return this.open ? this.open[s - this.open[0] < this.open[1] - s ? 0 : 1] : line; }

  /** `on`: beyond the ends of an open way it goes straight on, else it stays as it is there. */
  private lerp(arr: ArrayLike<number>, s: number, on = false): number {
    if (this.open) {
      const f = s / this.ds, i = Math.min(this.count - 2, Math.max(0, Math.floor(f))), a = arr[i]!, b = arr[i + 1]!;
      return a + (b - a) * (on ? f - i : Math.min(1, Math.max(0, f - i)));
    }
    const f = this.wrap(s) / this.ds;
    const i = Math.floor(f);
    const a = arr[this.wrapIndex(i)]!;
    const b = arr[this.wrapIndex(i + 1)]!;
    return a + (b - a) * (f - i);
  }

  grade(s: number): number {
    return this.lerp(this.grades, s);
  }

  elevation(s: number): number {
    return this.lerp(this.data.z, s);
  }

  at(s: number): RoutePoint {
    const e = 3;
    const ax = this.lerp(this.data.x, s - e, true);
    const an = this.lerp(this.data.n, s - e, true);
    const bx = this.lerp(this.data.x, s + e, true);
    const bn = this.lerp(this.data.n, s + e, true);
    const len = Math.hypot(bx - ax, bn - an) || 1;
    return {
      x: this.lerp(this.data.x, s, true),
      n: this.lerp(this.data.n, s, true),
      z: this.lerp(this.data.z, s),
      dx: (bx - ax) / len,
      dn: (bn - an) / len,
    };
  }

  /** What the points of a detour were before it. */
  private were: [k: number, x: number, n: number, z: number][] = [];
  /** For a moment the road runs differently between two places: `line` tells where it is so many metres after the first. There is one at a time. */
  detour(from: number, to: number, line: (metres: number) => { x: number; n: number; z: number }) {
    this.mend();
    const { x, n, z } = this.data;
    for (let i = Math.ceil(from / this.ds); i * this.ds <= to; i++) {
      const k = this.wrapIndex(i), p = line(i * this.ds - from);
      this.were.push([k, x[k]!, n[k]!, z[k]!]);
      x[k] = p.x; n[k] = p.n; z[k] = p.z;
    }
  }
  /** The road runs as it always did. */
  mend() {
    for (const [k, x, n, z] of this.were.splice(0).reverse()) { this.data.x[k] = x; this.data.n[k] = n; this.data.z[k] = z; }
  }

  /** Metres along the lap of the point on it nearest to a place. */
  nearest(x: number, n: number): number {
    const { x: rx, n: rn } = this.data;
    let best = 0, least = Infinity;
    for (let i = 0; i < rx.length; i += 4) { const d = (rx[i]! - x) ** 2 + (rn[i]! - n) ** 2; if (d < least) { least = d; best = i; } }
    return best * this.ds;
  }

  /** Where a place lies on this map, metres east and north. */
  placeOf([lat, lon]: readonly [lat: number, lon: number]): [x: number, n: number] {
    const [la0, lo0] = this.data.origin;
    return [(lon - lo0) * 111320 * Math.cos((la0 * Math.PI) / 180), (lat - la0) * KY];
  }

  /** Latitude and longitude, for the recorded file. */
  latLon(s: number): [number, number] {
    const [la0, lo0] = this.data.origin;
    const kx = 111320 * Math.cos((la0 * Math.PI) / 180);
    return [la0 + this.lerp(this.data.n, s, true) / KY, lo0 + this.lerp(this.data.x, s, true) / kx];
  }
}

/** Seconds the ghost needs from the start line to `s` metres into the lap. */
export function ghostTime(lap: GhostLap, s: number): number {
  let lo = 0, hi = lap.s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lap.s[m]! <= s) lo = m; else hi = m; }
  const a = lap.s[lo]!, b = lap.s[hi]!;
  return lap.t[lo]! + (lap.t[hi]! - lap.t[lo]!) * (b > a ? (s - a) / (b - a) : 0);
}

/** Ghost distance along the lap after `t` seconds, repeating the lap forever. */
export function ghostDistance(lap: GhostLap, routeLength: number, t: number): number {
  const laps = Math.floor(t / lap.time);
  const r = t - laps * lap.time;
  let lo = 0;
  let hi = lap.t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lap.t[mid]! <= r) lo = mid;
    else hi = mid;
  }
  const t0 = lap.t[lo]!;
  const t1 = lap.t[hi]!;
  const f = t1 > t0 ? (r - t0) / (t1 - t0) : 0;
  return laps * routeLength + lap.s[lo]! + (lap.s[hi]! - lap.s[lo]!) * f;
}
