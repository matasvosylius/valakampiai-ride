/** The closed loop: position, height and gradient at any distance. */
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

export class Route {
  readonly length: number;
  readonly count: number;
  readonly ds: number;
  readonly grades: Float32Array;

  constructor(readonly data: RouteData) {
    this.length = data.length;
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

  wrapIndex(i: number): number {
    return ((i % this.count) + this.count) % this.count;
  }

  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  private lerp(arr: ArrayLike<number>, s: number): number {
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
    const ax = this.lerp(this.data.x, s - e);
    const an = this.lerp(this.data.n, s - e);
    const bx = this.lerp(this.data.x, s + e);
    const bn = this.lerp(this.data.n, s + e);
    const len = Math.hypot(bx - ax, bn - an) || 1;
    return {
      x: this.lerp(this.data.x, s),
      n: this.lerp(this.data.n, s),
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

  /** Latitude and longitude, for the recorded file. */
  latLon(s: number): [number, number] {
    const [la0, lo0] = this.data.origin;
    const kx = 111320 * Math.cos((la0 * Math.PI) / 180);
    return [la0 + this.lerp(this.data.n, s) / KY, lo0 + this.lerp(this.data.x, s) / kx];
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
