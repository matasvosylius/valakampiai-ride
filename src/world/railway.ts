/** The railway where the loop crosses it: rails on their sleepers in a bed of stones, and where the road goes over them, level with plates of dark grey rubber. */
import * as THREE from 'three';
import { Buf, hex, type RGB } from './buildings';
import { chips } from './crossroads';
import type { WorldData } from './data';
import type { Environment } from './environment';
import type { Surface } from './ground';
import { resample } from './streets';
import { small } from './textures';

type P2 = [number, number]; // east, north
type V3 = [number, number, number];
type Layer = [shape: Buf, look: THREE.Material, name: string, casts: boolean, reach: number];

/** Half of the track gauge to the middle of a rail's head: 1520 mm between the rails. */
export const RAIL = 0.795;
/** The top of the stones and the head of the rails, above the ground beside them. */
const BED = 0.24, HEAD = 0.42, HALF_HEAD = 0.036, SLEEPER = 0.545;
/** Where memory is short, sleepers and rails have sides only this close to the road, and the sleepers end so far out: they are thinner than a dot of the screen there. */
const NEAR = 60, FAR_SMALL = 130;

const STEEL = hex('#b9bbbd'), RUST = hex('#5d4636'), CONCRETE = hex('#a39e94'), GROOVE = hex('#1b1a19'), RUBBER = hex('#4b4b4c'), JOINT = hex('#353536'), PLAIN: RGB = [1, 1, 1];

/** One point of a track: where, which way to its left, how high the ground is, and how much of the bed is left there (0 on the road). */
interface Point { e: number; n: number; x: number; y: number; ground: number; free: number }

export function pointsOf(line: P2[], step: number, height: (e: number, n: number) => number, gap: (e: number, n: number) => number): Point[] {
  const p = resample(line, step), raw = p.map(([e, n]) => height(e, n));
  return p.map(([e, n], i) => {
    const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // The bed ends where the asphalt begins, and the rails come down to the level of the road over a few metres.
    const free = Math.min(1, Math.max(0, (gap(e, n) - 0.3) / 3.2));
    let sum = 0, many = 0; for (let k = -4; k <= 4; k++) { const h = raw[i + k]; if (h !== undefined) { sum += h; many++; } }
    return { e, n, x: -(b[1] - a[1]) / l, y: (b[0] - a[0]) / l, ground: raw[i]! + (sum / many - raw[i]!) * free, free };
  });
}

/** Flat plates of rubber between the rails and beside them, 0.9 m long, with shallow grooves. Every face lists its corners against the clock as seen from above, or it is lit from below and turns black. */
function plates(flat: Buf, line: P2[], surface: Surface, gap: (e: number, n: number) => number): void {
  const LONG = 0.9, RIB = 0.15, UP = 0.006, uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const q of pointsOf(line, LONG, (e, n) => surface.at(e, n), gap)) {
    if (q.free > 0) continue;
    const t: P2 = [q.y, -q.x], c = (o: number, d: number, h: number): V3 => [q.e + q.x * o + t[0] * d, surface.at(q.e + q.x * o + t[0] * d, q.n + q.y * o + t[1] * d) + h, -(q.n + q.y * o + t[1] * d)];
    for (const [a, b] of [[-RAIL - 0.62, -RAIL - HALF_HEAD], [-RAIL + HALF_HEAD + 0.07, RAIL - HALF_HEAD - 0.07], [RAIL + HALF_HEAD, RAIL + 0.62]] as const) {
      const tone = 0.92 + (((q.e * 5.1 + q.n * 2.7 + a) % 1) + 1) % 1 * 0.16, dark = mix3(RUBBER, tone), ribs = Math.round((b - a) / RIB), half = LONG / 2;
      flat.poly([c(a, -half, UP - 0.002), c(a, half, UP - 0.002), c(b, half, UP - 0.002), c(b, -half, UP - 0.002)], [0, 1, 0], uv, JOINT);
      for (let k = 0; k < ribs; k++) {
        const o0 = a + (k + 0.06) * ((b - a) / ribs), o1 = a + (k + 0.94) * ((b - a) / ribs);
        flat.poly([c(o0, -half + 0.01, UP), c(o0, half - 0.01, UP), c(o1, half - 0.01, UP), c(o1, -half + 0.01, UP)], [0, 1, 0], uv, dark);
      }
    }
  }
}
const mix3 = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Metres from a place to the loop. The street map only knows distances up to 4 m. */
function toRoad(data: WorldData, line: P2[]): (e: number, n: number) => number {
  const { x, n: north } = data.route.data, all = [0, 1].map((k) => line.map((q) => q[k]!)), [e0, n0] = all.map((v) => Math.min(...v) - 300) as P2, [e1, n1] = all.map((v) => Math.max(...v) + 300) as P2, near: P2[] = [];
  for (let i = 0; i < x.length; i += 2) if (x[i]! > e0 && x[i]! < e1 && north[i]! > n0 && north[i]! < n1) near.push([x[i]!, north[i]!]);
  return (e, n) => { let d = Infinity; for (const [a, b] of near) d = Math.min(d, Math.hypot(a - e, b - n)); return d; };
}

export function railway(env: Environment, data: WorldData, surface: Surface): Layer[] {
  const { info } = data.paving, thrifty = small(), gap = (e: number, n: number) => data.paving.asphaltGap(e, n), bed = new Buf(), wood = new Buf(), steel = new Buf(), flat = new Buf();
  for (const line of info.tracks ?? []) {
    const away = thrifty ? toRoad(data, line) : () => 0;
    const p = pointsOf(line, 2, (e, n) => surface.at(e, n), gap), at = (q: Point, o: number, h: number): V3 => [q.e + q.x * o, q.ground + h, -(q.n + q.y * o)];
    const up = (q: Point) => 0.012 + (HEAD - 0.012) * q.free, stones = (q: Point) => -0.1 + (BED + 0.1) * Math.min(1, q.free * 1.6);
    let far = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i]!, b = p[i + 1]!, l = Math.hypot(b.e - a.e, b.n - a.n), n = (o: number, h: number): V3 => [a.x * o, h, -a.y * o];
      if (a.free || b.free) for (const [o0, h0, o1, h1, side] of [[-2.7, -0.12, -1.75, 0, -0.35], [-1.75, 0, 1.75, 0, 0], [1.75, 0, 2.7, -0.12, 0.35]] as const) {
        const low = (q: Point, h: number, k: number) => (k ? h : stones(q));
        bed.poly([at(a, o1, low(a, h1, h1)), at(a, o0, low(a, h0, h0)), at(b, o0, low(b, h0, h0)), at(b, o1, low(b, h1, h1))], n(side, 1), [[o1, far], [o0, far], [o0, far + l], [o1, far + l]], PLAIN);
      }
      for (const r of [-RAIL, RAIL]) {
        const top = (q: Point, o: number) => at(q, r + o * HALF_HEAD, up(q)), foot = (q: Point, o: number) => at(q, r + o * HALF_HEAD, Math.min(up(q) - 0.02, stones(q)));
        steel.poly([top(a, 1), top(a, -1), top(b, -1), top(b, 1)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], STEEL);
        if ((a.free || b.free) && away(a.e, a.n) < NEAR) for (const k of [-1, 1]) {
          const q = [foot(a, k), foot(b, k), top(b, k), top(a, k)];
          steel.poly(k > 0 ? q.reverse() : q, n(k, 0.1), [[0, 0], [1, 0], [1, 1], [0, 1]], RUST);
        }
        // The wheels need a gap beside each rail, on its inner side.
        if (a.free < 0.4 || b.free < 0.4) {
          const k = r > 0 ? -1 : 1, g = (q: Point, o: number) => at(q, r + k * (HALF_HEAD + o), 0.009), q = [g(a, 0.07), g(a, 0), g(b, 0), g(b, 0.07)];
          flat.poly(k > 0 ? q : q.reverse(), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], GROOVE);
        }
      }
      far += l;
    }
    plates(flat, line, surface, gap);
    // Sleepers of concrete, their tops just above the stones.
    for (const q of pointsOf(line, SLEEPER, (e, n) => surface.at(e, n), gap)) {
      const far = away(q.e, q.n);
      if (q.free < 0.55 || far > FAR_SMALL) continue;
      const h = stones(q) + 0.035, w = 0.13, L = 1.3, along: P2 = [q.y, -q.x], c = (o: number, t: number, y: number): V3 => [q.e + q.x * o + along[0] * t, q.ground + y, -(q.n + q.y * o + along[1] * t)];
      const tone = 0.86 + (((q.e * 7.3 + q.n * 3.1) % 1) + 1) % 1 * 0.2, col: RGB = [CONCRETE[0] * tone, CONCRETE[1] * tone, CONCRETE[2] * tone], uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
      wood.poly([c(-L, -w, h), c(-L, w, h), c(L, w, h), c(L, -w, h)], [0, 1, 0], uv, col);
      if (far > NEAR) continue;
      for (const t of [-w, w]) { const s = [c(L, t, h - 0.09), c(-L, t, h - 0.09), c(-L, t, h), c(L, t, h)]; wood.poly(t < 0 ? s.reverse() : s, [along[0] * Math.sign(t), 0, -along[1] * Math.sign(t)], uv, col); }
    }
  }
  const heap = chips(), look = (o: THREE.MeshStandardMaterialParameters, key: string) => env.patch(new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true, ...o }), { key });
  return [
    [bed, look({ map: heap, color: new THREE.Color(0.86, 0.8, 0.73), side: THREE.DoubleSide }, 'rail bed'), 'rail bed', false, 420],
    [wood, look({ side: THREE.DoubleSide }, 'sleepers'), 'sleepers', false, 260],
    [steel, look({ roughness: 0.42, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide }, 'rails'), 'rails', false, 420],
    [flat, look({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide }, 'rail gaps'), 'rail gaps', false, 160],
  ];
}
