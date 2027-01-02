/**
 * Cars, generated in code: the parked ones, and a few that drive (ride/traffic.ts decides where).
 *
 * Each body is one smooth surface P(q, w): twenty-one control outlines, seen from above, run round the car from the
 * middle of the nose (q = 0) along the right side to the middle of the tail (q = 4), and a quadratic B-spline blends
 * them from the sill (w = 0) over the shoulder, bonnet, windows and roof to the centre line (w = 19). Wheel arches,
 * windows, lamps and grilles are cut out of that surface along exact outlines; thin shut lines are drawn into a texture
 * laid over (q, w). Only the right half is worked out, the left one is its mirror image.
 *
 * Car axes: x = forward, y = up, z = right, in metres, origin on the ground midway between the bumpers.
 * Everything is drawn by batched meshes, so all cars together cost four draw calls whatever their number. Wheels turn and
 * lamps shine in the vertex shader: `aHub` tells it which corner belongs to a wheel or a lamp.
 */
import * as THREE from 'three';
import type { Vehicle } from '../ride/road-users';
import { seeded, type RGB } from './buildings';
import { onPhone } from './device';
import { Smoke } from './smoke';
import { small } from './textures';
import type { WorldContext, WorldPart } from './types';

/** Centre of the bay; direction the nose points. `kind` and `paint` override the seeded choice (used by the test page). */
export interface CarSpot { e: number; n: number; dirE: number; dirN: number; kind?: number; paint?: number }

export type V3 = [number, number, number];
export type P2 = [number, number];
const { clamp, lerp } = THREE.MathUtils;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const srgb = (s: string): RGB => { const c = new THREE.Color(s); return [c.r, c.g, c.b]; };

/** Smooth curve through points without overshoot; flat beyond the ends. */
export function curve(points: P2[]): (x: number) => number {
  const p = [...points].sort((a, b) => a[0] - b[0]), n = p.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1]![1] - p[i]![1]) / (p[i + 1]![0] - p[i]![0]));
  for (let i = 0; i < n; i++) {
    const a = d[i - 1], b = d[i];
    m.push(a === undefined ? b! : b === undefined ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  return (x) => {
    if (x <= p[0]![0]) return p[0]![1];
    if (x >= p[n - 1]![0]) return p[n - 1]![1];
    let i = 0;
    while (x > p[i + 1]![0]) i++;
    const h = p[i + 1]![0] - p[i]![0], t = (x - p[i]![0]) / h, t2 = t * t, t3 = t2 * t;
    return p[i]![1] * (2 * t3 - 3 * t2 + 1) + m[i]! * h * (t3 - 2 * t2 + t) + p[i + 1]![1] * (3 * t2 - 2 * t3) + m[i + 1]! * h * (t3 - t2);
  };
}

/** Signed distance to a closed outline, negative inside. */
function sdPoly(v: P2[], x: number, y: number): number {
  let d = Infinity, s = 1;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const a = v[i]!, b = v[j]!, ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1];
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

/** Replaces every corner of an outline by a small arc. */
export function rounded(v: P2[], r: number): P2[] {
  const out: P2[] = [];
  v.forEach((c, i) => {
    const a = v[(i + v.length - 1) % v.length]!, b = v[(i + 1) % v.length]!;
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]), k = Math.min(r, la * 0.45, lb * 0.45);
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, p = (1 - t) * (1 - t), s = t * t;
      out.push([c[0] + ((a[0] - c[0]) / la) * k * p + ((b[0] - c[0]) / lb) * k * s, c[1] + ((a[1] - c[1]) / la) * k * p + ((b[1] - c[1]) / lb) * k * s]);
    }
  });
  return out;
}

// ---------------------------------------------------------------- finishes

export interface Mat { c: RGB; rough: number; metal: number; coat: number; paint?: number; glow?: number }
/** What a corner belongs to, for cars that drive: front or rear wheel, headlamp up close, tail lamp, headlamp as a whole. */
const FRONT = 1, REAR = 2, BEAM = 3, STOP = 4, LAMP = 5;
const M = {
  paint: { c: [0.5, 0.5, 0.5], rough: 0.27, metal: 1, coat: 1, paint: 1 },
  gloss: { c: [0.007, 0.007, 0.008], rough: 0.16, metal: 0, coat: 0.8 },
  rubber: { c: [0.012, 0.012, 0.012], rough: 0.7, metal: 0, coat: 0 },
  plastic: { c: [0.015, 0.015, 0.016], rough: 0.62, metal: 0, coat: 0 },
  dark: { c: [0.006, 0.006, 0.006], rough: 1, metal: 0, coat: 0 },
  under: { c: [0.009, 0.0085, 0.008], rough: 1, metal: 0, coat: 0 },
  chrome: { c: [0.62, 0.63, 0.64], rough: 0.16, metal: 1, coat: 0 },
  satin: { c: [0.36, 0.37, 0.38], rough: 0.32, metal: 1, coat: 0 },
  pane: { c: [0.012, 0.014, 0.014], rough: 0.08, metal: 0, coat: 1 },
  lampFar: { c: [0.13, 0.137, 0.148], rough: 0.2, metal: 0.5, coat: 1, glow: LAMP },
  bezel: { c: [0.05, 0.052, 0.056], rough: 0.3, metal: 0.5, coat: 0 },
  drl: { c: [0.55, 0.57, 0.6], rough: 0.25, metal: 0, coat: 0.6, glow: LAMP },
  tail: { c: [0.2, 0.004, 0.006], rough: 0.22, metal: 0, coat: 1, glow: STOP },
  reflector: { c: [0.2, 0.004, 0.006], rough: 0.22, metal: 0, coat: 1 },
  tailDeep: { c: [0.1, 0.003, 0.004], rough: 0.4, metal: 0.2, coat: 0.5 },
  tailBar: { c: [0.55, 0.02, 0.02], rough: 0.3, metal: 0, coat: 0.6, glow: STOP },
  white: { c: [0.5, 0.5, 0.49], rough: 0.25, metal: 0.2, coat: 1 },
  tyre: { c: [0.0095, 0.0095, 0.01], rough: 0.88, metal: 0, coat: 0 },
  alloy: { c: [0.42, 0.425, 0.435], rough: 0.25, metal: 0.92, coat: 0.5 },
  alloyDark: { c: [0.085, 0.087, 0.09], rough: 0.32, metal: 0.85, coat: 0.5 },
  alloyBlack: { c: [0.007, 0.007, 0.0075], rough: 0.42, metal: 0, coat: 0.3 },
  shell: { c: [0.2, 0.2, 0.205], rough: 0.32, metal: 0.6, coat: 0.2 },
  slat: { c: [0.018, 0.018, 0.019], rough: 0.35, metal: 0.2, coat: 0.3 },
  ring: { c: [0.62, 0.55, 0.42], rough: 0.25, metal: 0, coat: 0.6, glow: LAMP },
  amber: { c: [0.42, 0.13, 0.012], rough: 0.25, metal: 0, coat: 0.8 },
  blue: { c: [0.006, 0.09, 0.42], rough: 0.25, metal: 0, coat: 1 },
  barrel: { c: [0.035, 0.035, 0.037], rough: 0.5, metal: 0.8, coat: 0 },
  disc: { c: [0.28, 0.27, 0.26], rough: 0.36, metal: 1, coat: 0 },
  plate: { c: [0.74, 0.74, 0.72], rough: 0.4, metal: 0, coat: 0.3 },
  euro: { c: [0.004, 0.022, 0.24], rough: 0.4, metal: 0, coat: 0.3 },
  cloth: { c: [0.011, 0.011, 0.012], rough: 0.95, metal: 0, coat: 0 },
  cabin: { c: [0.007, 0.007, 0.0075], rough: 0.85, metal: 0, coat: 0 },
  lining: { c: [0.075, 0.073, 0.07], rough: 1, metal: 0, coat: 0 },
  shirt: { c: [0.1, 0.1, 0.1], rough: 0.95, metal: 0, coat: 0, paint: 1 },
  skin: { c: [0.36, 0.2, 0.14], rough: 0.6, metal: 0, coat: 0 },
  hair: { c: [0.028, 0.02, 0.014], rough: 0.8, metal: 0, coat: 0 },
  // The next ones go into the see-through mesh, where `coat` is the opacity.
  tint: { c: [0.006, 0.009, 0.008], rough: 0.04, metal: 0, coat: 0.62 },
  privacy: { c: [0.004, 0.005, 0.005], rough: 0.04, metal: 0, coat: 0.86 },
  screen: { c: [0.007, 0.011, 0.01], rough: 0.04, metal: 0, coat: 0.5 },
  lens: { c: [0.03, 0.032, 0.034], rough: 0.05, metal: 0, coat: 0.1 },
  redLens: { c: [0.22, 0.004, 0.006], rough: 0.06, metal: 0, coat: 0.62, glow: STOP },
} satisfies Record<string, Mat>;

/** [colour, how metallic, share of the car park] */
const PAINTS: [string, number, number][] = [
  ['#dfe0dd', 0, 17], ['#a9adb0', 0.75, 17], ['#6a6e72', 0.7, 16], ['#3b3e42', 0.65, 12], ['#0b0c0e', 0.35, 15],
  ['#152848', 0.55, 9], ['#4d0d13', 0.45, 4], ['#1b3524', 0.5, 3], ['#6f6456', 0.6, 3], ['#8e9aa3', 0.7, 4],
  // The M5's: nothing but varnish shines, so it stays deep black in the sun. No other car draws it.
  ['#08090b', 1, 0],
];

// ---------------------------------------------------------------- vertex lists

/** Layer of the detail texture for plates and wheels. Body types take the ones before it, and any further type those after it. */
const MISC = 5, layerOf = (kind: number) => (kind < MISC ? kind : kind + 1);
/** A texel of the detail texture with nothing drawn on it. */
const BLANK: P2 = [0.995, 0.99];

export class Out {
  pos: number[] = [];
  nor: number[] = [];
  tint: number[] = [];
  fin: number[] = [];
  ink: number[] = [];
  hub: number[] = [];
  idx: number[] = [];

  get count() { return this.pos.length / 3; }
  get triangles() { return this.idx.length / 3; }

  vert(p: V3, n: V3, m: Mat, u = BLANK[0], v = BLANK[1], layer = MISC): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    // Colours are stored as square roots, or the darkest ones would come out in steps.
    this.tint.push(Math.sqrt(m.c[0]), Math.sqrt(m.c[1]), Math.sqrt(m.c[2]), m.paint ?? 0);
    this.fin.push(m.rough, m.metal, m.coat, layer / 255);
    this.ink.push(u, v);
    this.hub.push(0, 0, 0, m.glow ?? 0);
    return this.pos.length / 3 - 1;
  }
  /** Flat face, counter-clockwise from the outside. */
  face(pts: V3[], m: Mat, uvs?: P2[], layer = MISC) {
    const a = pts[0]!, b = pts[1]!, c = pts[pts.length - 1]!;
    const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    const i0 = this.count;
    pts.forEach((p, i) => (uvs ? this.vert(p, n, m, uvs[i]![0], uvs[i]![1], layer) : this.vert(p, n, m)));
    for (let i = 2; i < pts.length; i++) this.idx.push(i0, i0 + i - 1, i0 + i);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Mat) {
    const p = (x: number, y: number, z: number): V3 => [x, y, z];
    this.face([p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1)], m);
    this.face([p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], m);
    this.face([p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)], m);
    this.face([p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)], m);
    this.face([p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], m);
    this.face([p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)], m);
  }
  /** Copies another list in, moved by a matrix and mirrored to the left side if asked. `hub` makes all of it a wheel. */
  add(o: Out, m?: THREE.Matrix4, mirror = false, hub?: [number, number, number, number]) {
    const base = this.count, v = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null, k = mirror ? -1 : 1;
    for (let i = 0; i < o.pos.length; i += 3) {
      v.set(o.pos[i]!, o.pos[i + 1]!, o.pos[i + 2]!);
      if (m) v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z * k);
      v.set(o.nor[i]!, o.nor[i + 1]!, o.nor[i + 2]!);
      if (nm) v.applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z * k);
    }
    for (const key of ['tint', 'fin', 'ink'] as const) { const a = this[key], b = o[key]; for (let i = 0; i < b.length; i++) a.push(b[i]!); }
    for (let i = 0; i < o.hub.length; i += 4) this.hub.push(...(hub ?? [0, 0, 0, o.hub[i + 3]!]));
    for (let i = 0; i < o.idx.length; i += 3) this.idx.push(base + o.idx[i]!, base + o.idx[i + (mirror ? 2 : 1)]!, base + o.idx[i + (mirror ? 1 : 2)]!);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.count;
    const nor = new Int16Array(n * 4), bytes = (a: number[]) => Uint8Array.from(a, (x) => Math.round(clamp(x, 0, 1) * 255));
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(clamp(this.nor[i * 3 + k]!, -1, 1) * 32767);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aTint', new THREE.BufferAttribute(bytes(this.tint), 4, true));
    g.setAttribute('aFin', new THREE.BufferAttribute(bytes(this.fin), 4, true));
    g.setAttribute('aInk', new THREE.Float32BufferAttribute(this.ink, 2));
    g.setAttribute('aHub', new THREE.Float32BufferAttribute(this.hub, 4));
    g.setIndex(new THREE.Uint32BufferAttribute(this.idx, 1));
    return g;
  }
}

/** Rounded solid: e = 1 is an ellipsoid, smaller is boxier. */
export function blob(out: Out, c: V3, r: V3, e: number, m: Mat, nu = 12, nv = 7, turn = 0) {
  const pw = (v: number, k: number) => Math.sign(v) * Math.pow(Math.abs(v), k), base = out.count, ct = Math.cos(turn), st = Math.sin(turn);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = (i / nu) * Math.PI * 2, b = (j / nv - 0.5) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const x = pw(cb, e) * pw(ca, e) * r[0], y = pw(sb, e) * r[1], z = pw(cb, e) * pw(sa, e) * r[2];
    const nx = (pw(cb, 2 - e) * pw(ca, 2 - e)) / r[0], ny = pw(sb, 2 - e) / r[1], nz = (pw(cb, 2 - e) * pw(sa, 2 - e)) / r[2];
    // `turn` leans it back about the sideways axis.
    out.vert([c[0] + x * ct - y * st, c[1] + x * st + y * ct, c[2] + z], unit([nx * ct - ny * st, nx * st + ny * ct, nz]), m);
    if (i && j) { const d = base + j * (nu + 1) + i, k = d - nu - 1; out.idx.push(k - 1, d - 1, d, k - 1, d, k); }
  }
}

/** Turned part around the z axis. Profile points are [radius, z]; walking outward the face looks to +z, walking to -z it looks outward. */
export function lathe(out: Out, profile: P2[], segs: number, m: Mat | Mat[]) {
  const n = profile.length, base = out.count, normal: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = profile[Math.max(0, i - 1)]!, b = profile[Math.min(n - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    normal.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]);
  }
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
    for (let i = 0; i < n; i++) {
      const p = profile[i]!, k = normal[i]!;
      out.vert([p[0] * c, p[0] * d, p[1]], [k[0] * c, k[0] * d, k[1]], Array.isArray(m) ? m[i]! : m);
      if (s && i) { const v = base + s * n + i, u = v - n; out.idx.push(u - 1, v, v - 1, u - 1, u, v); }
    }
  }
}

// ---------------------------------------------------------------- the body surface

type Point = (q: number, out: V3) => void;

/** Outline seen from above: flat-sided with round corners, the nose bowed. q as described at the top. */
function outline(q: number, xm: number, xf: number, xr: number, b: number, nf: number, nr: number, out: V3) {
  const dx = q < 1 ? 1 : q < 3 ? 2 - q : -1, dz = q < 1 ? q : q < 3 ? 1 : 4 - q, n = dx >= 0 ? nf : nr;
  const k = Math.pow(Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dz), n), -1 / n);
  out[0] = xm + dx * k * (dx >= 0 ? xf - xm : xm - xr);
  out[2] = b * dz * k;
}

const ROWS = 21, WMAX = ROWS - 2;

interface Spec {
  name: string;
  /** Front and rear axle, wheel radius, arch radius, tyre width. */
  axle: P2; wheel: number; arch: number; tyre: number;
  /** Sill to shoulder, bottom up: nose x, tail x, half width, heights at nose, front axle, middle, rear axle, tail. */
  wall: [number, number, number, [number, number, number, number, number]][];
  /** How much higher the middle of bonnet and boot is than their edges, along x. */
  crown: P2[];
  /** Foot of the cabin and edge of the roof: front x, rear x, half width. */
  base: V3; drip: V3;
  /** Roof line along the middle, and how far the edge lies below it. */
  roof: P2[]; drop: number;
  /** Outline of the side windows seen from the side, and the dark posts between them: x at belt, x at roof, width. */
  glass: P2[]; posts: V3[];
  /** Limits of the windscreen and rear window: q at the foot, q at the top, w low, w high. */
  screen: [number, number, number, number]; back: [number, number, number, number];
  /** Outlines in (q, w). */
  head: P2[]; tail: P2[]; grille: P2[]; intake: P2[]; pod: P2[];
  slats: number;
  /** Shut lines seen from the side; those above the belt are marked by a leading `true`. */
  lines: (P2[])[];
  seams: P2[][];
  handles: P2[];
  mirror: P2;
  plates: P2;
  rim: number; dark?: boolean;
  privacy?: number; cladding?: boolean; rails?: boolean; spoiler?: number; exhaust?: boolean;
  /** Only the M5: two kidneys with upright slats for a grille, light rings and an amber line in the headlamps, badges, black wheels, a skirt along the sills and a fin on the roof. */
  bmw?: boolean;
  /** Middle of the vent behind the front wheel, seen from the side. Tail pipes: metres from the middle. */
  vent?: P2; pipes?: number[];
  /** Front seats, rear seats, seat height. */
  seats: V3;
}

/** The control outlines of a body and the surface they span. */
function surface(s: Spec) {
  const L = s.wall[3]![0], [fa, ra] = s.axle;
  const rise = s.wall.map((r) => curve([[-L, r[3][4]], [ra, r[3][3]], [0, r[3][2]], [fa, r[3][1]], [L, r[3][0]]]));
  const edge = rise[8]!, crown = curve(s.crown), roof = curve(s.roof);
  const A = s.wall[8]!, xm = (s.drip[0] + s.drip[1]) / 2;
  const NF = 5, NR = 6;
  /** Half width of the shoulder outline at x. */
  const wide = (x: number) => {
    const X = Math.min(1, Math.abs(x) / (x >= 0 ? A[0] : -A[1])), n = x >= 0 ? NF : NR;
    return Math.max(1e-3, A[2] * Math.pow(Math.max(0, 1 - Math.pow(X, n)), 1 / n));
  };
  const deck = (x: number, z: number) => {
    const t = Math.min(1, Math.abs(z) / wide(x));
    // A soft ridge runs from the lamps to the windscreen pillars.
    return edge(x) + crown(x) * (1 - t * t + 0.16 * Math.exp(-Math.pow((t - 0.74) / 0.1, 2)));
  };
  const rows: Point[] = s.wall.map((r, i) => (q, o) => { outline(q, 0, r[0], r[1], r[2], NF, NR, o); o[1] = rise[i]!(o[0]); });
  const foot = (q: number, o: V3) => outline(q, xm, s.base[0], s.base[1], s.base[2], 4.6, 5.5, o);
  const a: V3 = [0, 0, 0], b: V3 = [0, 0, 0];
  const between = (m: (gap: number) => number): Point => (q, o) => {
    rows[8]!(q, a); foot(q, b);
    const t = m(Math.hypot(a[0] - b[0], a[2] - b[2]));
    o[0] = lerp(a[0], b[0], t); o[2] = lerp(a[2], b[2], t); o[1] = deck(o[0], o[2]);
  };
  rows.push(between((g) => clamp(0.16 * g, 0.012, 0.07) / g), between(() => 0.5), between((g) => 1 - clamp(0.05 / g, 0.03, 0.25)));
  rows.push((q, o) => { foot(q, o); o[1] = deck(o[0], o[2]) - 0.002; });
  const up = (f: number): Point => (q, o) => {
    const swell = 0.022 * 4 * f * (1 - f);
    outline(q, xm, lerp(s.base[0], s.drip[0], f) + swell, lerp(s.base[1], s.drip[1], f) - swell, lerp(s.base[2], s.drip[2], f) + swell, 4.8, 5.8, o);
    foot(q, b);
    o[1] = lerp(deck(b[0], b[2]), roof(o[0]) - s.drop, f);
  };
  rows.push(up(0.06), up(0.4), up(0.78), up(1));
  const lid = (df: number, dr: number, half: number, drop: number): Point => (q, o) => {
    outline(q, xm, s.drip[0] - df, s.drip[1] + dr, half, 4.8, 5.8, o);
    o[1] = roof(o[0]) - drop;
  };
  rows.push(lid(0.09, 0.05, s.drip[2] - 0.05, s.drop * 0.36), lid(0.3, 0.25, s.drip[2] * 0.55, s.drop * 0.1), lid(0.42, 0.38, 0.05, 0), lid(0.42, 0.38, -0.05, 0));

  const p0: V3 = [0, 0, 0], p1: V3 = [0, 0, 0], p2: V3 = [0, 0, 0], sill = rise[1]!, crease = rise[6]!;
  const at = (q: number, w: number, o: V3) => {
    const i = clamp(Math.floor(w), 0, ROWS - 3), t = w - i, c0 = 0.5 * (1 - t) * (1 - t), c1 = 0.5 + t * (1 - t), c2 = 0.5 * t * t;
    rows[i]!(q, p0); rows[i + 1]!(q, p1); rows[i + 2]!(q, p2);
    for (let k = 0; k < 3; k++) o[k] = p0[k]! * c0 + p1[k]! * c1 + p2[k]! * c2;
    if (w < 6.5 && (q < 1.3 || q > 2.75)) {
      // Bumpers: a proud edge with a hollow under it, so the ends are not one smooth bulge.
      const front = q < 2, u = o[0] / L, v = o[2] / 0.9, nx = u * Math.abs(u) ** 3, nz = v * Math.abs(v) ** 3, l = Math.hypot(nx, nz) || 1;
      const f = front ? smooth(1.3, 1.05, q) : smooth(2.75, 2.95, q), c = front ? 3.55 : 4.1;
      const d = f * (0.01 * Math.exp(-Math.pow((w - c) / 0.5, 2)) - 0.014 * Math.exp(-Math.pow((w - c + 1.05) / 0.6, 2)));
      o[0] += (nx / l) * d; o[2] += (nz / l) * d;
    }
    if (w > 7.5 || q < 0.85 || q > 3.15) return;
    // Swollen wheel arches, and a shallow scoop low in the doors that catches the light.
    const x = o[0], y = o[1], top = crease(x), fade = smooth(top + 0.03, top - 0.12, y), out = Math.sign(o[2]);
    let push = 0;
    for (const ax of s.axle) {
      const d = Math.hypot(x - ax, y - s.wheel) - s.arch;
      push += (s.cladding ? 0.016 : 0.02) * Math.exp(-Math.pow(Math.max(0, d) / 0.1, 2));
    }
    const door = smooth(ra + s.arch - 0.05, ra + s.arch + 0.5, x) * smooth(fa - s.arch + 0.05, fa - s.arch - 0.5, x), h = (y - sill(x)) / (top - sill(x));
    push -= door * (0.02 * Math.exp(-Math.pow((h - 0.38) / 0.15, 2)) - 0.006 * Math.exp(-Math.pow((h - 0.14) / 0.09, 2)));
    o[2] += push * fade * out * smooth(0.85, 1, q) * smooth(3.15, 3, q);
  };
  return { at, deck, crease, half: L };
}
type Surface = ReturnType<typeof surface>;

/** What a piece of the skin is made of. */
enum T { paint, trim, side, privacy, screen, back, frit, head, tail, grille, intake, plastic, arch, pod, cowl }

type Field = (x: number, y: number, z: number, q: number, w: number) => number;

/** A triangle mesh on the body surface that can be refined and cut; every vertex remembers its q and w. */
class Skin {
  q: number[] = [];
  w: number[] = [];
  p: number[] = [];
  n: number[] = [];
  tri: number[] = [];
  tag: T[] = [];
  private flat = new Set<number>();

  constructor(readonly surf: Surface, qs: number[], ws: number[]) {
    for (const w of ws) for (const q of qs) this.vertex(q, w);
    for (let j = 1; j < ws.length; j++) for (let i = 1; i < qs.length; i++) {
      const d = j * qs.length + i, b = d - qs.length;
      this.tri.push(b - 1, d - 1, d, b - 1, d, b);
      this.tag.push(T.paint, T.paint);
    }
  }

  vertex(q: number, w: number): number {
    const p: V3 = [0, 0, 0], a: V3 = [0, 0, 0], b: V3 = [0, 0, 0], e = 2e-3, { at } = this.surf;
    at(q, w, p);
    at(q - e, w, a); at(q + e, w, b);
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    at(q, Math.max(0, w - e), a); at(q, Math.min(WMAX, w + e), b);
    const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], u));
    this.q.push(q); this.w.push(w);
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]);
    return this.q.length - 1;
  }
  pos(i: number): V3 { return [this.p[i * 3]!, this.p[i * 3 + 1]!, this.p[i * 3 + 2]!]; }
  nor(i: number): V3 { return [this.n[i * 3]!, this.n[i * 3 + 1]!, this.n[i * 3 + 2]!]; }
  length(a: number, b: number) { const p = this.p; return Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!); }

  /** Splits every edge that `want` asks for, neighbours included, until none is left or the passes run out. */
  refine(want: (a: number, b: number) => boolean, passes: number, remember = false) {
    for (let k = 0; k < passes; k++) {
      const mid = new Map<number, number>(), tri: number[] = [], tag: T[] = [];
      let any = false;
      const split = (a: number, b: number): number => {
        if (!remember && !want(a, b)) return -1;
        const key = a < b ? a * 2097152 + b : b * 2097152 + a;
        if (remember && this.flat.has(key)) return -1;
        let m = mid.get(key);
        if (m === undefined) {
          if (remember && !want(a, b)) { this.flat.add(key); return -1; }
          m = this.vertex((this.q[a]! + this.q[b]!) / 2, (this.w[a]! + this.w[b]!) / 2);
          any = true;
          mid.set(key, m);
        }
        return m;
      };
      for (let t = 0; t < this.tag.length; t++) {
        const v = [this.tri[t * 3]!, this.tri[t * 3 + 1]!, this.tri[t * 3 + 2]!], e = [split(v[0]!, v[1]!), split(v[1]!, v[2]!), split(v[2]!, v[0]!)], g = this.tag[t]!;
        const put = (a: number, b: number, c: number) => { tri.push(a, b, c); tag.push(g); };
        const n = e.filter((m) => m >= 0).length;
        if (n === 0) put(v[0]!, v[1]!, v[2]!);
        else if (n === 3) { put(v[0]!, e[0]!, e[2]!); put(e[0]!, v[1]!, e[1]!); put(e[2]!, e[1]!, v[2]!); put(e[0]!, e[1]!, e[2]!); }
        else {
          // Turn the triangle so the odd edge out comes first.
          const r = n === 1 ? e.findIndex((m) => m >= 0) : e.findIndex((m) => m < 0), a = v[r]!, b = v[(r + 1) % 3]!, c = v[(r + 2) % 3]!;
          if (n === 1) { const m = e[r]!; put(a, m, c); put(m, b, c); } else {
            const m = e[(r + 1) % 3]!, o = e[(r + 2) % 3]!;
            put(m, c, o);
            if (this.length(a, m) < this.length(b, o)) { put(a, b, m); put(a, m, o); } else { put(a, b, o); put(b, m, o); }
          }
        }
      }
      this.tri = tri; this.tag = tag;
      if (!any) break;
    }
  }

  /** Adds triangles where the surface bends, until it is within `tol` metres and `turn` radians. */
  bend(tol: number, turn: number, passes: number) {
    const o: V3 = [0, 0, 0], c = Math.cos(turn), broad = Math.cos(turn * 0.45), { p, n, q, w } = this;
    this.refine((a, b) => {
      const l = this.length(a, b);
      if (l < 0.02) return false;
      const d = n[a * 3]! * n[b * 3]! + n[a * 3 + 1]! * n[b * 3 + 1]! + n[a * 3 + 2]! * n[b * 3 + 2]!;
      // Broad panels need closer normals than tight corners, or their reflections break up.
      if (d < c || (l > 0.09 && d < broad)) return true;
      this.surf.at((q[a]! + q[b]!) / 2, (w[a]! + w[b]!) / 2, o);
      return Math.hypot((p[a * 3]! + p[b * 3]!) / 2 - o[0], (p[a * 3 + 1]! + p[b * 3 + 1]!) / 2 - o[1], (p[a * 3 + 2]! + p[b * 3 + 2]!) / 2 - o[2]) > tol;
    }, passes, true);
  }

  /** Cuts the mesh exactly along f = 0 and gives the inside (f < 0) a new tag where `from` allows it. Thin shapes need more `reach`. */
  cut(f: Field, tag: T, from: (t: T) => boolean, fine: number, reach = 0.12) {
    const val: number[] = [];
    const get = (i: number) => val[i] ?? (val[i] = f(this.p[i * 3]!, this.p[i * 3 + 1]!, this.p[i * 3 + 2]!, this.q[i]!, this.w[i]!));
    this.refine((a, b) => {
      const u = get(a), v = get(b), apart = u < 0 !== v < 0, close = Math.min(Math.abs(u), Math.abs(v));
      if (!apart && close > 0.15) return false;
      const l = this.length(a, b);
      return l > fine && (apart || close < l * reach);
    }, 5);
    const sign = (i: number) => { const v = get(i); return Math.abs(v) < 0.0012 ? 0 : Math.sign(v); };
    const cache = new Map<number, number>(), o: V3 = [0, 0, 0];
    const crossing = (a: number, b: number) => {
      const key = a < b ? a * 2097152 + b : b * 2097152 + a, had = cache.get(key);
      if (had !== undefined) return had;
      let lo = get(a) < 0 ? a : b;
      const hi = lo === a ? b : a, q0 = this.q[lo]!, w0 = this.w[lo]!, dq = this.q[hi]! - q0, dw = this.w[hi]! - w0;
      let t0 = 0, t1 = 1, f0 = get(lo), f1 = get(hi);
      for (let k = 0; k < 9; k++) {
        const t = k % 3 === 2 ? (t0 + t1) / 2 : lerp(t0, t1, clamp(-f0 / (f1 - f0), 0.02, 0.98));
        this.surf.at(q0 + dq * t, w0 + dw * t, o);
        const v = f(o[0], o[1], o[2], q0 + dq * t, w0 + dw * t);
        if (v < 0) { t0 = t; f0 = v; } else { t1 = t; f1 = v; }
        if (Math.abs(v) < 2e-4) break;
      }
      const t = Math.abs(f0) < Math.abs(f1) ? t0 : t1;
      lo = this.vertex(q0 + dq * t, w0 + dw * t);
      val[lo] = 0;
      cache.set(key, lo);
      return lo;
    };
    const tri: number[] = [], tags: T[] = [];
    for (let t = 0; t < this.tag.length; t++) {
      const v = [this.tri[t * 3]!, this.tri[t * 3 + 1]!, this.tri[t * 3 + 2]!], s = v.map(sign), old = this.tag[t]!, now = from(old) ? tag : old;
      const put = (l: number[], g: T) => { for (let i = 2; i < l.length; i++) { tri.push(l[0]!, l[i - 1]!, l[i]!); tags.push(g); } };
      if (Math.min(...s) >= 0) { put(v, old); continue; }
      if (Math.max(...s) <= 0) { put(v, now); continue; }
      const inside: number[] = [], outside: number[] = [];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        if (s[i]! <= 0) inside.push(v[i]!);
        if (s[i]! >= 0) outside.push(v[i]!);
        if (s[i]! * s[j]! < 0) { const m = crossing(v[i]!, v[j]!); inside.push(m); outside.push(m); }
      }
      put(outside, old); put(inside, now);
    }
    this.tri = tri; this.tag = tags;
  }

  /** Rim of all triangles whose tag passes, as directed edges with the region on their left. The centre line is no rim. */
  rim(pass: (t: T) => boolean): P2[] {
    const seen = new Map<number, P2>();
    for (let t = 0; t < this.tag.length; t++) if (pass(this.tag[t]!)) for (let k = 0; k < 3; k++) {
      const a = this.tri[t * 3 + k]!, b = this.tri[t * 3 + ((k + 1) % 3)]!, key = a < b ? a * 2097152 + b : b * 2097152 + a;
      if (seen.has(key)) seen.delete(key); else seen.set(key, [a, b]);
    }
    return [...seen.values()].filter(([a, b]) => Math.abs(this.p[a * 3 + 2]!) > 1e-3 || Math.abs(this.p[b * 3 + 2]!) > 1e-3);
  }
}

// ---------------------------------------------------------------- the six cars

const HATCH: Spec = {
  name: 'hatch', axle: [1.29, -1.34], wheel: 0.322, arch: 0.36, tyre: 0.205,
  wall: [
    [2.0, -1.98, 0.76, [0.2, 0.2, 0.19, 0.22, 0.28]], [2.08, -2.07, 0.845, [0.18, 0.19, 0.175, 0.2, 0.25]],
    [2.135, -2.125, 0.872, [0.27, 0.27, 0.24, 0.28, 0.34]], [2.15, -2.15, 0.888, [0.4, 0.42, 0.42, 0.44, 0.47]],
    [2.145, -2.15, 0.895, [0.51, 0.58, 0.59, 0.6, 0.6]], [2.125, -2.135, 0.893, [0.59, 0.7, 0.73, 0.75, 0.74]],
    [2.09, -2.11, 0.887, [0.655, 0.79, 0.835, 0.86, 0.86]], [2.05, -2.095, 0.872, [0.7, 0.845, 0.895, 0.92, 0.94]],
    [2.0, -2.07, 0.855, [0.735, 0.885, 0.935, 0.96, 0.985]],
  ],
  crown: [[-2.1, 0.005], [-1.9, 0.015], [0.6, 0.06], [1.05, 0.055], [1.6, 0.045], [2.0, 0.0]],
  base: [1.05, -2.0, 0.805], drip: [0.4, -1.72, 0.6],
  roof: [[0.5, 1.395], [0.1, 1.44], [-0.4, 1.46], [-1.0, 1.44], [-1.75, 1.36]], drop: 0.075,
  glass: [[0.74, 0.975], [0.21, 1.33], [-0.35, 1.378], [-1.0, 1.352], [-1.4, 1.27], [-1.5, 1.18], [-1.36, 1.035], [-0.3, 0.995]],
  posts: [[-0.27, -0.34, 0.085], [-1.12, -1.16, 0.05]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.84, 0.78, 13.0, 15.3],
  head: [[0.56, 5.0], [0.5, 6.2], [0.8, 6.85], [1.07, 7.05], [1.16, 6.85], [1.09, 5.8], [0.92, 4.9], [0.72, 4.7]],
  tail: [[2.94, 6.8], [2.92, 5.6], [3.05, 4.7], [3.42, 4.6], [3.47, 5.9], [3.25, 6.8]],
  grille: [[-0.4, 5.15], [0.5, 5.2], [0.45, 6.15], [-0.4, 6.3]], intake: [[-0.4, 0.9], [0.52, 1.0], [0.64, 2.3], [0.5, 2.85], [-0.4, 2.85]],
  pod: [[0.74, 1.0], [1.04, 1.2], [1.055, 2.75], [0.98, 2.85], [0.86, 2.05], [0.76, 1.75]], slats: 2,
  lines: [
    [[0.79, 0.23], [0.82, 0.45], [0.82, 0.68], [0.76, 0.93]], [[-0.24, 0.23], [-0.27, 0.6], [-0.29, 0.955]],
    [[-0.92, 0.24], [-0.945, 0.42], [-1.06, 0.62], [-1.22, 0.76], [-1.29, 0.88], [-1.3, 0.97]], [[0.79, 0.23], [0.3, 0.226], [-0.5, 0.228], [-0.92, 0.24]],
  ],
  seams: [
    [[1.05, 7.0], [1.06, 7.6], [1.05, 9], [1.03, 10.8]], [[1.05, 7.0], [0.8, 6.98], [0.5, 6.5], [0, 6.5]],
    [[3.14, 15.6], [3.14, 13], [3.13, 11], [3.16, 8], [3.24, 6.9]], [[3.44, 4.6], [3.4, 4.1], [3.6, 3.95], [4, 3.95]], [[2.93, 4.9], [3.1, 4.35], [3.4, 4.1]],
  ],
  handles: [[-0.13, 0.86], [-1.12, 0.885]], mirror: [0.66, 1.0], plates: [0.46, 0.8], rim: 0,
  spoiler: 0.1, exhaust: true, seats: [0.0, -0.86, 0.5],
};

const ESTATE: Spec = {
  name: 'estate', axle: [1.5, -1.34], wheel: 0.332, arch: 0.372, tyre: 0.22,
  wall: [
    [2.24, -2.22, 0.77, [0.2, 0.2, 0.19, 0.22, 0.3]], [2.32, -2.31, 0.86, [0.18, 0.19, 0.175, 0.2, 0.27]],
    [2.385, -2.375, 0.89, [0.27, 0.27, 0.24, 0.28, 0.35]], [2.4, -2.4, 0.908, [0.39, 0.42, 0.42, 0.44, 0.47]],
    [2.395, -2.4, 0.915, [0.5, 0.58, 0.59, 0.6, 0.6]], [2.375, -2.385, 0.912, [0.58, 0.7, 0.73, 0.75, 0.75]],
    [2.34, -2.365, 0.905, [0.645, 0.79, 0.835, 0.865, 0.88]], [2.3, -2.35, 0.89, [0.69, 0.845, 0.9, 0.93, 0.955]],
    [2.25, -2.325, 0.873, [0.725, 0.885, 0.94, 0.97, 1.0]],
  ],
  crown: [[-2.35, 0.005], [-2.1, 0.015], [0.8, 0.06], [1.2, 0.055], [1.8, 0.05], [2.25, 0.0]],
  base: [1.2, -2.25, 0.82], drip: [0.5, -2.0, 0.61],
  roof: [[0.6, 1.4], [0.18, 1.455], [-0.4, 1.48], [-1.2, 1.468], [-2.05, 1.395]], drop: 0.075,
  glass: [[0.88, 0.98], [0.31, 1.34], [-0.3, 1.396], [-1.2, 1.386], [-1.78, 1.335], [-1.93, 1.27], [-1.86, 1.07], [-0.3, 1.0]],
  posts: [[-0.1, -0.17, 0.085], [-1.12, -1.2, 0.1]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.86, 0.8, 13.0, 15.4],
  head: [[0.55, 5.2], [0.5, 6.3], [0.8, 6.9], [1.07, 7.1], [1.15, 6.9], [1.08, 5.9], [0.9, 5.05], [0.7, 4.9]],
  tail: [[2.95, 6.6], [2.94, 5.5], [3.05, 5.0], [3.55, 5.0], [3.6, 5.7], [3.3, 6.4]],
  grille: [[-0.4, 4.0], [0.36, 4.0], [0.47, 5.1], [0.44, 6.2], [-0.4, 6.35]], intake: [[-0.4, 0.9], [0.62, 1.0], [0.74, 1.9], [0.6, 2.3], [-0.4, 2.3]],
  pod: [[0.74, 1.0], [1.04, 1.2], [1.055, 2.75], [0.98, 2.85], [0.86, 2.05], [0.76, 1.75]], slats: 4,
  lines: [
    [[0.98, 0.23], [1.01, 0.45], [1.0, 0.68], [0.9, 0.935]], [[-0.07, 0.23], [-0.1, 0.6], [-0.12, 0.96]],
    [[-0.9, 0.24], [-0.93, 0.42], [-1.05, 0.63], [-1.2, 0.77], [-1.26, 0.88], [-1.27, 0.98]], [[0.98, 0.23], [0.4, 0.226], [-0.4, 0.228], [-0.9, 0.24]],
  ],
  seams: [
    [[1.05, 7.0], [1.06, 7.6], [1.05, 9], [1.03, 10.8]], [[1.05, 7.0], [0.8, 7.0], [0.5, 6.6], [0, 6.6]],
    [[3.13, 15.6], [3.13, 13], [3.12, 11], [3.14, 8], [3.2, 6.6]], [[3.3, 5.0], [3.3, 4.1], [3.6, 3.9], [4, 3.9]], [[2.94, 4.9], [3.1, 4.3], [3.3, 4.1]],
  ],
  handles: [[0.04, 0.865], [-1.08, 0.892]], mirror: [0.8, 1.0], plates: [0.4, 0.68], rim: 1,
  privacy: -1.2, rails: true, spoiler: 0.07, exhaust: true, seats: [0.16, -0.72, 0.5],
};

const SUV: Spec = {
  name: 'suv', axle: [1.36, -1.3], wheel: 0.34, arch: 0.385, tyre: 0.225,
  wall: [
    [2.08, -2.05, 0.77, [0.27, 0.26, 0.25, 0.28, 0.36]], [2.16, -2.15, 0.865, [0.24, 0.25, 0.235, 0.26, 0.33]],
    [2.235, -2.225, 0.9, [0.34, 0.34, 0.31, 0.35, 0.42]], [2.25, -2.25, 0.917, [0.49, 0.5, 0.49, 0.51, 0.54]],
    [2.25, -2.25, 0.925, [0.62, 0.67, 0.68, 0.69, 0.7]], [2.235, -2.235, 0.922, [0.73, 0.81, 0.84, 0.85, 0.86]],
    [2.21, -2.21, 0.912, [0.815, 0.91, 0.95, 0.965, 0.975]], [2.175, -2.195, 0.897, [0.87, 0.97, 1.01, 1.03, 1.05]],
    [2.12, -2.17, 0.88, [0.91, 1.01, 1.05, 1.07, 1.09]],
  ],
  crown: [[-2.2, 0.005], [-1.95, 0.015], [0.7, 0.06], [1.1, 0.06], [1.7, 0.055], [2.12, 0.0]],
  base: [1.12, -2.1, 0.825], drip: [0.42, -1.84, 0.635],
  roof: [[0.5, 1.56], [0.08, 1.625], [-0.4, 1.65], [-1.1, 1.632], [-1.88, 1.545]], drop: 0.08,
  glass: [[0.8, 1.1], [0.24, 1.49], [-0.35, 1.556], [-1.1, 1.538], [-1.55, 1.46], [-1.66, 1.37], [-1.48, 1.175], [-0.3, 1.12]],
  posts: [[-0.2, -0.27, 0.09], [-1.12, -1.17, 0.05]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.84, 0.78, 13.0, 15.3],
  head: [[0.58, 5.3], [0.52, 6.2], [0.8, 6.7], [1.07, 6.95], [1.15, 6.75], [1.08, 5.9], [0.9, 5.2], [0.74, 5.05]],
  tail: [[2.94, 6.7], [2.93, 5.5], [3.05, 5.0], [3.34, 4.9], [3.55, 5.5], [3.5, 6.0], [3.25, 6.5]],
  grille: [[-0.4, 3.9], [0.42, 3.9], [0.54, 5.1], [0.47, 6.1], [-0.4, 6.25]], intake: [[-0.4, 0.8], [0.6, 0.9], [0.7, 2.2], [0.55, 2.6], [-0.4, 2.6]],
  pod: [[0.74, 1.0], [1.04, 1.2], [1.055, 2.75], [0.98, 2.85], [0.86, 2.05], [0.76, 1.75]], slats: 3,
  lines: [
    [[0.85, 0.3], [0.88, 0.5], [0.87, 0.8], [0.8, 1.04]], [[-0.17, 0.3], [-0.2, 0.7], [-0.22, 1.07]],
    [[-0.85, 0.31], [-0.88, 0.5], [-1.0, 0.7], [-1.16, 0.85], [-1.22, 0.96], [-1.23, 1.085]], [[0.85, 0.3], [0.3, 0.295], [-0.5, 0.297], [-0.85, 0.31]],
  ],
  seams: [
    [[1.05, 6.95], [1.06, 7.6], [1.05, 9], [1.03, 10.8]], [[1.05, 6.95], [0.8, 6.85], [0.5, 6.45], [0, 6.45]],
    [[3.14, 15.6], [3.14, 13], [3.13, 11], [3.15, 8], [3.2, 6.6]], [[3.28, 4.95], [3.28, 4.0], [3.6, 3.7], [4, 3.7]], [[2.93, 4.9], [3.1, 4.2], [3.28, 4.0]],
  ],
  handles: [[-0.06, 0.965], [-1.05, 0.985]], mirror: [0.73, 1.13], plates: [0.5, 0.8], rim: 2, dark: true,
  privacy: -0.25, cladding: true, rails: true, spoiler: 0.12, seats: [0.06, -0.8, 0.66],
};

const SALOON: Spec = {
  name: 'saloon', axle: [1.47, -1.35], wheel: 0.33, arch: 0.368, tyre: 0.22,
  wall: [
    [2.19, -2.17, 0.77, [0.2, 0.2, 0.19, 0.22, 0.3]], [2.27, -2.27, 0.86, [0.18, 0.19, 0.175, 0.2, 0.27]],
    [2.335, -2.335, 0.89, [0.27, 0.27, 0.24, 0.28, 0.35]], [2.35, -2.35, 0.908, [0.39, 0.42, 0.42, 0.44, 0.48]],
    [2.345, -2.35, 0.915, [0.5, 0.58, 0.59, 0.61, 0.62]], [2.325, -2.34, 0.912, [0.58, 0.7, 0.73, 0.76, 0.77]],
    [2.29, -2.325, 0.905, [0.645, 0.79, 0.835, 0.875, 0.91]], [2.25, -2.315, 0.89, [0.69, 0.845, 0.9, 0.94, 0.975]],
    [2.2, -2.3, 0.873, [0.725, 0.885, 0.94, 0.98, 1.01]],
  ],
  crown: [[-2.3, 0.0], [-2.1, 0.02], [-1.6, 0.035], [0.7, 0.06], [1.2, 0.055], [1.75, 0.05], [2.2, 0.0]],
  base: [1.16, -1.8, 0.815], drip: [0.47, -1.06, 0.59],
  roof: [[0.55, 1.372], [0.15, 1.43], [-0.35, 1.45], [-0.75, 1.434], [-1.15, 1.365]], drop: 0.072,
  glass: [[0.85, 0.98], [0.28, 1.318], [-0.25, 1.366], [-0.72, 1.342], [-1.12, 1.23], [-1.42, 1.065], [-1.36, 1.03], [-0.3, 0.995]],
  posts: [[-0.12, -0.19, 0.085], [-1.05, -1.06, 0.045]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.88, 0.84, 12.8, 15.4],
  head: [[0.52, 5.4], [0.5, 6.3], [0.8, 6.9], [1.07, 7.1], [1.15, 6.95], [1.08, 6.0], [0.9, 5.3], [0.7, 5.1]],
  tail: [[2.95, 6.7], [2.93, 5.6], [3.05, 5.1], [3.42, 5.0], [3.66, 5.4], [3.64, 5.9], [3.3, 6.5]],
  grille: [[-0.4, 4.2], [0.34, 4.2], [0.46, 5.2], [0.43, 6.2], [-0.4, 6.35]], intake: [[-0.4, 0.9], [0.55, 1.0], [0.66, 1.9], [0.52, 2.4], [-0.4, 2.4]],
  pod: [[0.74, 1.0], [1.04, 1.2], [1.055, 2.75], [0.98, 2.85], [0.86, 2.05], [0.76, 1.75]], slats: 5,
  lines: [
    [[0.95, 0.23], [0.98, 0.45], [0.97, 0.68], [0.87, 0.935]], [[-0.09, 0.23], [-0.12, 0.6], [-0.14, 0.96]],
    [[-0.91, 0.24], [-0.94, 0.42], [-1.05, 0.63], [-1.2, 0.78], [-1.27, 0.89], [-1.28, 0.985]], [[0.95, 0.23], [0.4, 0.226], [-0.4, 0.228], [-0.91, 0.24]],
  ],
  seams: [
    [[1.05, 7.0], [1.06, 7.6], [1.05, 9], [1.03, 10.8]], [[1.05, 7.0], [0.8, 7.0], [0.5, 6.6], [0, 6.6]],
    [[3.08, 10.6], [3.08, 9], [3.09, 7.6], [3.2, 6.6]], [[3.08, 10.6], [3.5, 10.7], [4, 10.7]], [[3.4, 5.0], [3.4, 4.0], [3.65, 3.85], [4, 3.85]], [[2.94, 5.0], [3.1, 4.3], [3.4, 4.0]],
  ],
  handles: [[0.02, 0.865], [-1.07, 0.895]], mirror: [0.77, 1.0], plates: [0.42, 0.79], rim: 3,
  exhaust: true, seats: [0.12, -0.72, 0.5],
};

const VAN: Spec = {
  name: 'van', axle: [1.35, -1.37], wheel: 0.318, arch: 0.355, tyre: 0.205,
  wall: [
    [2.03, -2.02, 0.77, [0.21, 0.21, 0.2, 0.23, 0.3]], [2.11, -2.1, 0.86, [0.19, 0.2, 0.185, 0.21, 0.27]],
    [2.185, -2.18, 0.888, [0.29, 0.29, 0.26, 0.3, 0.36]], [2.2, -2.2, 0.9, [0.44, 0.45, 0.45, 0.47, 0.5]],
    [2.195, -2.195, 0.905, [0.58, 0.63, 0.64, 0.65, 0.66]], [2.17, -2.185, 0.902, [0.7, 0.78, 0.81, 0.82, 0.83]],
    [2.13, -2.175, 0.895, [0.79, 0.9, 0.94, 0.955, 0.97]], [2.085, -2.165, 0.883, [0.845, 0.96, 1.0, 1.02, 1.04]],
    [2.03, -2.145, 0.87, [0.885, 1.0, 1.05, 1.07, 1.09]],
  ],
  crown: [[-2.15, 0.003], [-2.0, 0.01], [1.0, 0.05], [1.4, 0.05], [1.75, 0.045], [2.03, 0.0]],
  base: [1.5, -2.11, 0.835], drip: [0.74, -2.0, 0.69],
  roof: [[0.82, 1.645], [0.38, 1.755], [-0.25, 1.8], [-1.2, 1.8], [-2.05, 1.752]], drop: 0.078,
  glass: [[1.14, 1.105], [0.56, 1.565], [0.1, 1.68], [-0.5, 1.7], [-1.2, 1.698], [-1.82, 1.665], [-1.88, 1.6], [-1.88, 1.18], [-0.3, 1.12]],
  posts: [[0.82, 0.76, 0.045], [-0.05, -0.09, 0.12], [-1.13, -1.16, 0.12]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.84, 0.82, 12.9, 15.35],
  head: [[0.62, 4.4], [0.56, 5.8], [0.8, 6.6], [1.07, 7.05], [1.15, 6.8], [1.08, 5.6], [0.92, 4.4], [0.76, 4.1]],
  tail: [[2.93, 7.1], [2.93, 5.0], [2.99, 3.9], [3.2, 3.8], [3.22, 5.0], [3.2, 7.1]],
  grille: [[-0.4, 5.0], [0.56, 5.0], [0.5, 5.7], [-0.4, 5.8]], intake: [[-0.4, 0.9], [0.62, 1.0], [0.68, 2.2], [0.56, 3.0], [-0.4, 3.0]],
  pod: [[0.74, 1.0], [1.04, 1.2], [1.055, 2.75], [0.98, 2.85], [0.86, 2.05], [0.76, 1.75]], slats: 2,
  lines: [
    [[0.86, 0.25], [0.88, 0.45], [0.92, 0.72], [1.0, 1.045]], [[-0.02, 0.25], [-0.05, 0.6], [-0.06, 1.08]],
    [[-0.96, 0.26], [-1.0, 0.5], [-1.08, 0.72], [-1.12, 1.1]], [[0.86, 0.25], [0.3, 0.246], [-0.5, 0.248], [-0.96, 0.26]], [[-0.1, 0.99], [-1.0, 1.005], [-2.0, 1.02]],
  ],
  seams: [
    [[1.05, 7.0], [1.06, 7.6], [1.05, 9], [1.03, 10.8]], [[1.05, 7.0], [0.8, 6.75], [0.55, 6.1], [0, 6.1]],
    [[3.2, 15.6], [3.22, 13], [3.22, 11], [3.23, 8], [3.23, 4.7], [3.25, 3.75], [3.6, 3.6], [4, 3.6]], [[2.95, 4.3], [3.1, 3.75], [3.25, 3.75]],
  ],
  handles: [[0.09, 0.93], [-0.22, 0.945]], mirror: [1.05, 1.16], plates: [0.5, 0.88], rim: 4,
  privacy: -0.1, seats: [0.3, -0.62, 0.72],
};

/** A BMW M5 of the E60 series, after two photographs and its published measures: 4855 mm long, 1846 mm wide, 1469 mm high, 2889 mm between the axles. */
const M5: Spec = {
  name: 'm5', axle: [1.595, -1.294], wheel: 0.342, arch: 0.374, tyre: 0.265,
  wall: [
    [2.27, -2.25, 0.79, [0.17, 0.17, 0.17, 0.2, 0.27]], [2.35, -2.35, 0.875, [0.15, 0.165, 0.155, 0.18, 0.24]],
    [2.415, -2.415, 0.902, [0.24, 0.25, 0.22, 0.26, 0.34]], [2.4275, -2.4275, 0.918, [0.36, 0.41, 0.41, 0.43, 0.48]],
    [2.425, -2.425, 0.923, [0.48, 0.58, 0.59, 0.61, 0.64]], [2.415, -2.415, 0.918, [0.585, 0.705, 0.735, 0.77, 0.79]],
    [2.395, -2.4, 0.908, [0.67, 0.8, 0.845, 0.89, 0.925]], [2.362, -2.39, 0.893, [0.73, 0.855, 0.91, 0.955, 0.995]],
    [2.3, -2.378, 0.875, [0.765, 0.892, 0.95, 0.995, 1.035]],
  ],
  crown: [[-2.37, 0.0], [-2.15, 0.018], [-1.65, 0.03], [0.5, 0.06], [1.0, 0.06], [1.7, 0.058], [2.3, 0.0]],
  base: [0.97, -1.86, 0.815], drip: [0.26, -1.3, 0.585],
  roof: [[0.34, 1.385], [-0.05, 1.445], [-0.5, 1.467], [-0.95, 1.449], [-1.4, 1.372]], drop: 0.072,
  glass: [[0.66, 0.985], [0.08, 1.33], [-0.45, 1.383], [-0.95, 1.36], [-1.36, 1.25], [-1.6, 1.11], [-1.6, 1.07], [-1.49, 1.035], [-0.3, 1.0]],
  posts: [[-0.28, -0.35, 0.085], [-1.2, -1.2, 0.045]],
  screen: [0.93, 0.9, 12.0, 15.45], back: [0.88, 0.84, 12.8, 15.4],
  head: [[0.5, 4.95], [0.47, 5.9], [0.7, 6.4], [0.98, 6.85], [1.25, 7.25], [1.17, 6.3], [1.03, 5.4], [0.84, 4.9], [0.66, 4.75]],
  tail: [[2.84, 6.35], [2.89, 5.3], [2.99, 4.5], [3.3, 4.2], [3.6, 4.2], [3.62, 4.6], [3.48, 5.4], [3.24, 6.05], [3.02, 6.45]],
  grille: [[0.05, 4.65], [0.03, 5.9], [0.1, 6.3], [0.31, 6.2], [0.41, 5.65], [0.37, 4.75], [0.21, 4.4]], intake: [[-0.4, 0.8], [0.4, 0.9], [0.5, 1.6], [0.56, 2.65], [-0.4, 2.8]],
  pod: [[0.66, 1.1], [1.0, 1.15], [1.05, 2.5], [0.97, 2.75], [0.78, 2.5], [0.64, 1.75]], slats: 9,
  lines: [
    [[0.79, 0.24], [0.81, 0.45], [0.8, 0.68], [0.71, 0.94]], [[-0.24, 0.23], [-0.27, 0.6], [-0.3, 0.965]],
    [[-0.87, 0.24], [-0.9, 0.42], [-1.0, 0.63], [-1.18, 0.79], [-1.26, 0.9], [-1.28, 0.995]], [[0.79, 0.24], [0.3, 0.232], [-0.4, 0.234], [-0.87, 0.24]],
  ],
  seams: [
    [[1.15, 7.2], [1.12, 7.9], [1.09, 9], [1.05, 10.8]], [[1.15, 7.2], [0.8, 6.75], [0.5, 6.45], [0.2, 6.55], [0, 6.55]],
    [[3.08, 10.6], [3.08, 9], [3.1, 7.6], [3.2, 6.3]], [[3.08, 10.6], [3.5, 10.7], [4, 10.7]], [[3.6, 4.3], [3.62, 3.6], [3.72, 3.3], [4, 3.25]], [[2.9, 4.6], [3.1, 4.1], [3.6, 4.0]],
  ],
  handles: [[-0.07, 0.875], [-1.09, 0.905]], mirror: [0.58, 1.0], plates: [0.475, 0.8], rim: 5,
  privacy: 2, seats: [-0.04, -0.9, 0.48], bmw: true, vent: [0.975, 0.775], pipes: [0.47, 0.57],
};

const SPECS = [HATCH, ESTATE, SUV, SALOON, VAN];
/** How often each body type turns up. */
const SHARE = [32, 21, 25, 14, 8];
/** The M5 comes after them, only where it is asked for. It is always black. How often it comes is up to the traffic (ride/traffic.ts). */
const OWN = { kind: SPECS.length, paint: PAINTS.length - 1 };

export const CAR_SIZE: { length: number; width: number } = { length: 4.8, width: 1.86 };

// ---------------------------------------------------------------- cutting the skin

/** Metres per unit of q and w near a feature, so its corners come out evenly round. */
const field = (poly: P2[], sq: number, sw: number, r: number): Field => {
  const v = rounded(poly.map(([q, w]): P2 => [q * sq, w * sw]), r);
  return (_x, _y, _z, q, w) => sdPoly(v, q * sq, w * sw);
};
const mirrorQ = (poly: P2[]): P2[] => poly.map(([q, w]): P2 => [4 - q, w]);

interface Detail { tol: number; turn: number; passes: number; fine: number; qs: number[]; ws: number[]; level: 0 | 1 | 2 | 3 }
const every = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);
const QS = [0, 0.2, 0.4, 0.6, 0.75, 0.88, 1, 1.09, 1.18, 1.27, 1.37, 1.47, 1.57, 1.68, 1.8, 1.92, 2.05, 2.18, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.12, 3.25, 3.4, 3.6, 3.8, 4];
const COARSE_Q = [0, 0.4, 0.75, 1, 1.25, 1.6, 2, 2.4, 2.75, 3, 3.25, 3.6, 4], COARSE_W = [0, 1, 2.5, 4, 5.5, 6.5, 7.5, 8.5, 10, 11.5, 12.5, 14, 15.5, 16.5, 17.5, 19];
/** 0 = everything, 1 = still see-through windows, 2 = plain dark windows, 3 = shape and colours only. */
const DETAIL: Detail[] = [
  { level: 0, tol: 0.0045, turn: 0.38, passes: 4, fine: 0.1, qs: QS, ws: [...every(WMAX), 2.33, 2.67, 3.33, 3.67, 4.33, 4.67, 7.5, 8.5, 10.5, 10.75, 11.25, 11.5, 11.75].sort((a, b) => a - b) },
  { level: 1, tol: 0.008, turn: 0.55, passes: 2, fine: 0.17, qs: COARSE_Q, ws: COARSE_W },
  { level: 2, tol: 0.012, turn: 0.7, passes: 1, fine: 0.25, qs: COARSE_Q, ws: COARSE_W },
  { level: 3, tol: 0.05, turn: 2, passes: 0, fine: 0.5, qs: [0, 0.6, 1, 1.4, 2, 2.6, 3, 3.4, 4], ws: [0, 2, 5, 7, 8.5, 11.5, 12.5, 15.5, 17, 19] },
];

function buildSkin(s: Spec, surf: Surface, d: Detail): Skin {
  const k = new Skin(surf, d.qs, d.ws), near = d.level === 0, some = d.level < 3;
  k.bend(d.tol, d.turn, d.passes);
  if (some) k.refine((a, b) => {
    if (k.w[a]! > 7 || k.p[a * 3 + 2]! < 0.6 || k.length(a, b) < (near ? 0.13 : 0.24)) return false;
    return s.axle.some((x) => { const r = Math.hypot((k.p[a * 3]! + k.p[b * 3]!) / 2 - x, (k.p[a * 3 + 1]! + k.p[b * 3 + 1]!) / 2 - s.wheel) - s.arch; return r > -0.09 && r < 0.17; });
  }, 3);

  // The hollows of the bumpers are too fine for the coarse grid to notice.
  if (near) k.refine((a, b) => { const q = (k.q[a]! + k.q[b]!) / 2, w = (k.w[a]! + k.w[b]!) / 2; return w > 1.8 && w < 5.6 && (q < 1.3 || q > 2.75) && k.length(a, b) > 0.15; }, 2);

  const only = (...t: T[]) => (x: T) => t.includes(x), side = (q: number) => Math.max(0.8 - q, q - 3.2);
  const low: Field = (_x, _y, _z, q, w) => Math.max((w - 8) * 0.05, side(q));
  // Wheel arches.
  for (const ax of s.axle) k.cut((x, y, z, q, w) => Math.max(Math.hypot(x - ax, y - s.wheel) - s.arch, low(x, y, z, q, w)), T.arch, () => true, d.fine);
  if (s.cladding) {
    for (const ax of s.axle) k.cut((x, y, z, q, w) => Math.max(Math.hypot(x - ax, y - s.wheel) - s.arch - 0.05, low(x, y, z, q, w)), T.plastic, only(T.paint), d.fine);
    k.cut((x, y) => y - 0.385 - 0.05 * smooth(1.5, 2.2, Math.abs(x)), T.plastic, only(T.paint), d.fine);
  } else if (some) k.cut((_x, _y, _z, q, w) => Math.max(w - 1.7 - 0.15 * Math.cos((4 - q) * 4), 3.12 - q) * 0.09, T.plastic, only(T.paint), d.fine);

  // Side windows: black frame, then glass, then the posts.
  const frame = rounded(s.glass, 0.035), belt: Field = (_x, _y, _z, q, w) => Math.max((12.3 - w) * 0.05, side(q));
  if (some) k.cut((x, y, z, q, w) => Math.max(sdPoly(frame, x, y) - 0.02, belt(x, y, z, q, w)), T.trim, only(T.paint), d.fine);
  k.cut((x, y, z, q, w) => Math.max(sdPoly(frame, x, y), belt(x, y, z, q, w)), T.side, only(T.trim, T.paint), d.fine);
  const y0 = s.glass[0]![1], y1 = Math.max(...s.glass.map((p) => p[1]));
  const post = ([a, b, w]: V3, i: number): Field => (x, y, z, q, v) => (i < 0 ? (x - lerp(a, b, (y - y0) / (y1 - y0))) : Math.max(Math.abs(x - lerp(a, b, (y - y0) / (y1 - y0))) - w / 2, belt(x, y, z, q, v), 1.05 - q));
  if (some) s.posts.forEach((p, i) => k.cut(post(p, i), T.trim, only(T.side), d.fine, 0.35));
  if (s.privacy !== undefined) k.cut(post([s.privacy, s.privacy, 0], -1), T.privacy, only(T.side), 0.5);

  // Windscreen and rear window, each inside a black printed border.
  const pane = (g: [number, number, number, number], flip: boolean, tag: T) => {
    const quad = (m: number): P2[] => { const v: P2[] = [[-0.5, g[2] + m * 6], [g[0] - m, g[2] + m * 6], [g[1] - m, g[3] - m * 5], [-0.5, g[3] - m * 5]]; return flip ? mirrorQ(v) : v; };
    if (some) k.cut(field(quad(0), 0.75, 0.17, 0.05), T.frit, only(T.paint), d.fine);
    k.cut(field(quad(some ? 0.045 : 0), 0.75, 0.17, 0.05), tag, only(T.frit, T.paint), d.fine);
  };
  pane(s.screen, false, T.screen);
  pane(s.back, true, T.back);
  if (some) k.cut(field([[-0.4, 11.3], [0.72, 11.3], [0.9, 12.1], [-0.4, 12.1]], 0.8, 0.1, 0.03), T.cowl, only(T.paint), d.fine);

  k.cut(field(s.head, 0.85, 0.075, 0.035), T.head, only(T.paint), d.fine);
  k.cut(field(s.tail, 0.85, 0.1, 0.035), T.tail, only(T.paint), d.fine);
  k.cut(field(s.grille, 0.85, 0.075, 0.03), T.grille, only(T.paint, T.plastic), d.fine);
  k.cut(field(s.intake, 0.85, 0.11, 0.04), T.intake, only(T.paint, T.plastic), d.fine);
  if (some) {
    k.cut(field(s.pod, 0.85, 0.11, 0.03), T.pod, only(T.paint, T.plastic), d.fine);
  }
  return k;
}

// ---------------------------------------------------------------- wheels

/** Round badge facing +z at height z: a black ring round blue and white quarters. */
function roundel(o: Out, r: number, z: number) {
  lathe(o, [[r * 0.68, z], [r * 0.93, z], [r, z - 0.003], [r, z - 0.014]], 24, [M.gloss, M.gloss, M.satin, M.satin]);
  for (let a = 0; a < 4; a++) o.face([[0, 0, z + 0.0005], ...Array.from({ length: 7 }, (_, j): V3 => { const t = ((a + j / 6) * Math.PI) / 2; return [Math.cos(t) * r * 0.68, Math.sin(t) * r * 0.68, z + 0.0005]; })], a % 2 ? M.blue : M.white);
}

/** Wheel with its outer face toward +z, centred on the axle. */
function wheel(s: Spec, segs: number): Out {
  const o = new Out(), R = s.wheel, h = s.tyre / 2, r = R - (s.name === 'van' ? 0.118 : 0.106), near = segs > 24;
  // Tyre: bead, bulging sidewall, shoulder, tread, and a simple inner side.
  lathe(o, near
    ? [[r + 0.003, h - 0.026], [r + 0.008, h - 0.013], [r + 0.022, h - 0.005], [R - 0.066, h], [R - 0.038, h - 0.001], [R - 0.016, h - 0.01], [R - 0.004, h - 0.026], [R, h - 0.045], [R, -h + 0.05], [R - 0.004, -h + 0.03], [R - 0.03, -h + 0.004], [r - 0.06, -h + 0.03]]
    : [[r, h - 0.02], [r + 0.03, h], [R - 0.02, h - 0.01], [R, h - 0.04], [R - 0.01, -h + 0.02], [r - 0.05, -h + 0.03]], segs, M.tyre);
  const metal = s.bmw ? M.alloyBlack : s.dark ? M.alloyDark : M.alloy;
  if (!near) {
    // Spokes as a picture on a flat disc.
    const c: V3 = [0, 0, h - 0.035], u0 = s.rim / 8, v0 = 0.25, uv = (a: number): P2 => [u0 + (0.5 + 0.485 * Math.cos(a)) / 8, v0 + (0.5 + 0.485 * Math.sin(a)) / 4];
    const mid = o.vert(c, [0, 0, 1], metal, u0 + 0.0625, v0 + 0.125);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const v = o.vert([Math.cos(a) * (r + 0.004), Math.sin(a) * (r + 0.004), h - 0.02], [0, 0, 1], metal, ...uv(a));
      if (i) o.idx.push(mid, v - 1, v);
    }
    return o;
  }
  // Rim flange, inner barrel, then brake disc and darkness behind.
  lathe(o, [[r - 0.013, h - 0.034], [r - 0.011, h - 0.018], [r - 0.004, h - 0.012], [r + 0.004, h - 0.013], [r + 0.006, h - 0.02]], segs, s.rim === 2 ? M.alloy : metal);
  lathe(o, [[r - 0.03, -h + 0.05], [r - 0.022, h - 0.07], [r - 0.013, h - 0.034]], segs, M.barrel);
  lathe(o, [[0.01, h - 0.118], [r - 0.024, h - 0.118]], 20, M.dark);
  lathe(o, [[0.05, h - 0.094], [0.146, h - 0.094]], 28, s.bmw ? M.barrel : M.disc);
  // Brake caliper.
  { const c = new Out(); c.box(0.085, 0.158, -0.055, 0.055, h - 0.115, h - 0.07, M.barrel); o.add(c, new THREE.Matrix4().makeRotationZ(2.7)); }
  const [n, twin, w0, w1, dish] = ([[5, 0.17, 0.021, 0.026, 0.02], [10, 0, 0.022, 0.03, 0.03], [5, 0.23, 0.024, 0.02, 0.012], [7, 0.11, 0.017, 0.021, 0.026], [5, 0, 0.075, 0.105, 0.016], [10, 0.08, 0.015, 0.0205, 0.03]] as const)[s.rim]!;
  const face = (t: number) => h - 0.022 - dish * (1 - t) * (1 - t) - 0.004, r0 = 0.03, r1 = r - 0.008;
  for (let i = 0; i < n; i++) for (const k of twin ? [-1, 1] : [0]) {
    const a = ((i + 0.25) / n) * Math.PI * 2, rows = 4, base = o.count;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, rr = lerp(r0, r1, t), off = k * twin * lerp(0.35, 1, t) * lerp(0.05, r1, t) * 0.9, w = lerp(w0, w1, t) / 2, f = face(t);
      const across = (d: number, z: number, nx: number, nz: number) => {
        const y = off + d, l = Math.sqrt(Math.max(0, rr * rr - (j === rows ? y * y : 0))), c = Math.cos(a), b = Math.sin(a);
        o.vert([l * c - y * b, l * b + y * c, z], unit([-nx * b, nx * c, nz]), metal);
      };
      across(-w - 0.007, f - 0.034, -1, 0.1); across(-w, f - 0.005, -1, 0.3); across(-w + 0.004, f, -0.25, 1); across(w - 0.004, f, 0.25, 1); across(w, f - 0.005, 1, 0.3); across(w + 0.007, f - 0.034, 1, 0.1);
      if (j) for (let q = 1; q < 6; q++) { const d = base + j * 6 + q, b = d - 6; o.idx.push(b - 1, d - 1, d, b - 1, d, b); }
    }
  }
  // Hub and cap.
  if (s.bmw) roundel(o, 0.03, face(0) + 0.004); else lathe(o, [[0.004, face(0) + 0.004], [0.026, face(0) + 0.003], [0.03, face(0) - 0.001]], 16, M.satin);
  lathe(o, [[0.028, face(0) - 0.001], [0.056, face(0) - 0.004], [0.064, face(0) - 0.012], [0.066, face(0) - 0.05]], 20, metal);
  for (let i = 0; i < 5; i++) { const a = ((i + 0.75) / 5) * Math.PI * 2; blob(o, [Math.cos(a) * 0.047, Math.sin(a) * 0.047, face(0) - 0.003], [0.0075, 0.0075, 0.005], 1, M.barrel, 5, 3); }
  return o;
}

// ---------------------------------------------------------------- putting a car together

interface Chart { u: (q: number) => number; v: (w: number) => number }

/** Even spacing over the detail texture: u follows the length of the car, v its section. */
function chart(surf: Surface): Chart {
  const a: V3 = [0, 0, 0], b: V3 = [0, 0, 0], us: P2[] = [], vs: P2[] = [];
  let run = 0;
  for (let i = 0; i <= 40; i++) { surf.at(i / 10, 4, b); if (i) run += Math.hypot(b[0] - a[0], b[2] - a[2]); us.push([i / 10, run]); a[0] = b[0]; a[2] = b[2]; }
  const at = [0.3, 1, 2, 3, 3.7], last = at.map((): V3 => [0, 0, 0]);
  let sum = 0;
  for (let i = 0; i <= WMAX * 2; i++) {
    at.forEach((q, k) => { const l = last[k]!; surf.at(q, i / 2, b); if (i) sum += Math.min(0.4, Math.hypot(b[0] - l[0], b[1] - l[1], b[2] - l[2])); l[0] = b[0]; l[1] = b[1]; l[2] = b[2]; });
    vs.push([i / 2, sum]);
  }
  return { u: curve(us.map(([q, l]): P2 => [q, 0.004 + (l / run) * 0.992])), v: curve(vs.map(([w, l]): P2 => [w, 0.006 + (l / sum) * 0.988])) };
}

/** Finds q and w of a point seen from the side. */
function finder(surf: Surface, upper: boolean) {
  const o: V3 = [0, 0, 0], a: V3 = [0, 0, 0], b: V3 = [0, 0, 0];
  let q = NaN, w = NaN;
  return (x: number, y: number): P2 => {
    if (Number.isNaN(q)) {
      let best = Infinity;
      for (let i = 0; i <= 24; i++) for (let j = 0; j <= 16; j++) {
        const u = 0.95 + (i / 24) * 2.1, v = upper ? 12.5 + (j / 16) * 4 : (j / 16) * 8;
        surf.at(u, v, o);
        const d = Math.hypot(o[0] - x, o[1] - y);
        if (d < best) { best = d; q = u; w = v; }
      }
    }
    for (let k = 0; k < 7; k++) {
      const e = 1e-3;
      surf.at(q, w, o); surf.at(q + e, w, a); surf.at(q, w + e, b);
      const xq = (a[0] - o[0]) / e, yq = (a[1] - o[1]) / e, xw = (b[0] - o[0]) / e, yw = (b[1] - o[1]) / e, det = xq * yw - xw * yq || 1e-6, dx = x - o[0], dy = y - o[1];
      q = clamp(q + clamp((dx * yw - dy * xw) / det, -0.3, 0.3), 0, 4);
      w = clamp(w + clamp((dy * xq - dx * yq) / det, -1, 1), upper ? 12 : 0, upper ? WMAX : 8.5);
    }
    return [q, w];
  };
}

function buildCar(s: Spec, surf: Surface, ch: Chart, layer: number, d: Detail) {
  const k = buildSkin(s, surf, d), half = new Out(), glassHalf = new Out(), whole = new Out(), near = d.level === 0, open = d.level < 2, some = d.level < 3;
  const flat: Partial<Record<T, Mat>> = {
    [T.trim]: M.gloss, [T.frit]: M.gloss, [T.plastic]: M.plastic, [T.cowl]: M.plastic, [T.grille]: M.dark, [T.intake]: M.dark, [T.pod]: M.plastic,
    [T.side]: M.pane, [T.privacy]: M.pane, [T.screen]: M.pane, [T.back]: M.pane, [T.head]: M.lampFar, [T.tail]: M.tail,
  };
  const clear: Partial<Record<T, Mat>> = open ? { [T.side]: M.tint, [T.privacy]: M.privacy, [T.screen]: M.screen, [T.back]: s.privacy === undefined ? M.tint : M.privacy } : {};
  if (near) Object.assign(clear, { [T.head]: M.lens, [T.tail]: M.redLens });

  /** Copies the triangles of some tags out, moved along `by` or along their normals. */
  const lay = (to: Out, pass: (t: T) => boolean, mat: (t: T) => Mat, move?: V3 | number) => {
    const seen = new Map<number, number>();
    for (let t = 0; t < k.tag.length; t++) {
      const tag = k.tag[t]!;
      if (!pass(tag)) continue;
      const m = mat(tag), v = [0, 1, 2].map((c) => {
        const i = k.tri[t * 3 + c]!, key = i * 32 + tag;
        let j = seen.get(key);
        if (j === undefined) {
          const p = k.pos(i), n = k.nor(i), b: V3 = typeof move === 'number' ? [n[0] * move, n[1] * move, n[2] * move] : move ?? [0, 0, 0];
          if (Math.abs(p[2]) < 1e-4) { n[2] = 0; b[2] = 0; }
          const q: V3 = [p[0] + b[0], p[1] + b[1], p[2] + b[2]], u = unit(n);
          j = move === undefined ? to.vert(q, u, m, ch.u(k.q[i]!), ch.v(k.w[i]!), layer) : to.vert(q, u, m);
          seen.set(key, j);
        }
        return j;
      });
      to.idx.push(v[0]!, v[1]!, v[2]!);
    }
  };
  /** Walls from the rim of a region inward, facing its middle. */
  const walls = (rim: P2[], rings: { by: (p: V3) => V3; m: Mat }[]) => {
    const sum = new Map<number, V3>(), end = rings[0]!.by;
    for (const [a, b] of rim) {
      const p = k.pos(a), q = k.pos(b), r = end(p), n = unit(cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]));
      for (const i of [a, b]) { const o = sum.get(i) ?? [0, 0, 0]; sum.set(i, [o[0] + n[0], o[1] + n[1], o[2] + n[2]]); }
    }
    let from = (p: V3) => p;
    for (const ring of rings) {
      const made = new Map<number, P2>(), get = (i: number) => {
        let v = made.get(i);
        if (!v) { const p = k.pos(i), n = unit(sum.get(i)!); v = [half.vert(from(p), n, ring.m), half.vert(ring.by(p), n, ring.m)]; made.set(i, v); }
        return v;
      };
      for (const [a, b] of rim) { const [a0, a1] = get(a), [b0, b1] = get(b); half.idx.push(a0, b0, b1, a0, b1, a1); }
      from = ring.by;
    }
  };
  const shift = (v: V3) => (p: V3): V3 => [p[0] + v[0], p[1] + v[1], Math.abs(p[2]) < 1e-4 ? 0 : p[2] + v[2]];
  /** A raised strip that follows the skin along a path in (q, w): from `lo` to `hi` above it, `wide` across. */
  const strip = (path: P2[], lo: number, hi: number, wide: number, m: Mat, taper = 0) => {
    const pts = path.map(([q, w]) => { const i = k.vertex(q, w); return { p: k.pos(i), n: k.nor(i) }; }), rows: V3[][] = [];
    pts.forEach(({ p, n }, i) => {
      const a = pts[Math.max(0, i - 1)]!.p, b = pts[Math.min(pts.length - 1, i + 1)]!.p, t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), c = unit(cross(n, t));
      const f = taper ? smooth(0, taper, Math.min(i, pts.length - 1 - i)) : 1, w = (wide / 2) * lerp(0.6, 1, f), top = lerp(lo, hi, f);
      const at = (l: number, h: number): V3 => [p[0] + c[0] * l + n[0] * h, p[1] + c[1] * l + n[1] * h, p[2] + c[2] * l + n[2] * h];
      rows.push([at(-w, lo), at(-w * 0.92, top), at(w * 0.92, top), at(w, lo)]);
    });
    for (let i = 1; i < rows.length; i++) for (let j = 0; j < 3; j++) {
      const a = rows[i - 1]!, b = rows[i]!;
      half.face([a[j]!, b[j]!, b[j + 1]!, a[j + 1]!], m);
    }
    half.face(rows[0]!, m);
    half.face([...rows[rows.length - 1]!].reverse(), m);
  };
  const run = (a: P2, b: P2, n: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]);
  /** A path along the upper edge of an outline, `under` it, from q0 to q1. */
  const along = (poly: P2[], q0: number, q1: number, under: number, n: number): P2[] => run([q0, 0], [q1, 0], n).flatMap(([q]): P2[] => { for (let w = WMAX; w > 0; w -= 0.04) if (sdPoly(poly, q, w) < 0) return [[q, w - under]]; return []; });
  const box = (poly: P2[]) => ({ q0: Math.max(0, Math.min(...poly.map((p) => p[0]))), q1: Math.max(...poly.map((p) => p[0])), w0: Math.min(...poly.map((p) => p[1])), w1: Math.max(...poly.map((p) => p[1])) });
  /** Ends of a (q, w) outline at height w. */
  const spanAt = (poly: P2[], w: number, floor = 0): P2 => {
    let a = Infinity, b = -Infinity;
    poly.forEach((p, i) => { const n = poly[(i + 1) % poly.length]!; if (p[1] <= w !== n[1] <= w) { const q = lerp(p[0], n[0], (w - p[1]) / (n[1] - p[1])); a = Math.min(a, q); b = Math.max(b, q); } });
    return [Math.max(floor, a), b];
  };

  const sunk = near ? [T.grille, T.intake, T.pod, T.head, T.tail] : [];
  lay(half, (t) => t !== T.arch && !clear[t] && !sunk.includes(t), (t) => flat[t] ?? M.paint);
  lay(glassHalf, (t) => clear[t] !== undefined, (t) => clear[t]!);

  const hb = box(s.head);
  // Reversing lamp: a pale block at the inner end of the tail lamp.
  if (some && s.bmw) strip(along(s.tail, 2.93, 3.5, 0.28, near ? 12 : 5), -0.004, 0.003, 0.026, M.white);
  else if (some) {
    const b = box(s.tail), w = lerp(b.w0, b.w1, 0.42), [q0, q1] = spanAt(s.tail, w), end = q1 - 0.04, start = Math.max(q0 + 0.05, q1 - 0.24);
    strip(run([start, w], [end, w], 3), near ? -0.03 : -0.004, near ? -0.006 : 0.002, 0.03, M.white);
  }

  // Wheel wells and floor.
  const well = 0.56, rimA = k.rim((t) => t === T.arch).filter(([a, b]) => k.w[a]! > 1e-6 || k.w[b]! > 1e-6);
  if (some) {
    const lip = s.cladding ? M.plastic : M.paint;
    walls(rimA, near ? [{ by: (p) => [p[0], p[1], p[2] - 0.016], m: lip }, { by: (p) => [p[0], p[1], well], m: M.under }] : [{ by: (p) => [p[0], p[1], well], m: M.under }]);
  }
  for (const ax of s.axle) {
    const n = near ? 14 : 6, y0 = 0.2;
    const mid = half.vert([ax, s.wheel, well], [0, 0, 1], M.under);
    for (let i = 0; i <= n; i++) { const a = lerp(-0.42, Math.PI + 0.42, i / n), v = half.vert([ax + Math.cos(a) * (s.arch + 0.03), Math.max(y0, s.wheel + Math.sin(a) * (s.arch + 0.03)), well], [0, 0, 1], M.under); if (i) half.idx.push(mid, v - 1, v); }
    half.face([[ax - s.arch, y0, well], [ax - s.arch, y0, 0], [ax + s.arch, y0, 0], [ax + s.arch, y0, well]], M.under);
  }
  for (const [a, b] of k.rim((t) => t !== T.arch)) if (k.w[a]! < 1e-6 && k.w[b]! < 1e-6) {
    const p = k.pos(a), q = k.pos(b);
    half.face([p, [p[0], p[1], 0], [q[0], q[1], 0], q], M.under);
  }

  const across = (poly: P2[], n: number, lo: number, hi: number, wide: number, m: Mat) => {
    const b = box(poly);
    for (let i = 1; i <= n; i++) { const w = lerp(b.w0, b.w1, i / (n + 1)), e = spanAt(poly, w)[1] - 0.012; strip(run([0, w], [e, w], near ? 7 : 3), lo, hi, wide, m); }
  };
  if (d.level < 2) {
    // Light strip along the lower edge of the headlamp.
    const drl: P2[] = [], n = near ? 9 : 4;
    for (let i = 0; i <= n; i++) {
      const q = lerp(hb.q0 + 0.05, hb.q1 - 0.05, i / n);
      for (let w = hb.w0; w < hb.w1; w += 0.05) if (sdPoly(s.head, q, w) < 0) { drl.push([q, w + 0.3]); break; }
    }
    if (drl.length > 2 && !s.bmw) strip(drl, near ? -0.03 : -0.002, near ? -0.012 : 0.004, 0.009, M.drl);
    // Rear reflectors low in the bumper.
    if (!s.bmw) strip(run([3.36, 2.25], [3.56, 2.25], near ? 3 : 1), -0.004, 0.003, 0.03, M.reflector);
    if (s.bmw) {
      kidneys();
      strip(along(s.head, 0.56, 1.17, 0.3, near ? 12 : 5), near ? -0.03 : -0.002, near ? -0.01 : 0.004, 0.011, M.amber);
      strip(along(s.head, 0.52, 1.2, 0.07, near ? 12 : 5), near ? -0.02 : -0.002, near ? -0.004 : 0.005, 0.008, M.chrome);
    }
    if (!near) { if (!s.bmw) across(s.grille, s.slats, -0.002, 0.004, 0.012, s.slats > 3 ? M.satin : M.gloss); across(s.intake, 2, -0.002, 0.004, 0.02, M.plastic); }
  }

  if (near) {
    // Openings in the nose: a dark recess with bars across it.
    const sink = (tag: T, by: V3, floor: Mat, wall: Mat) => { lay(half, (t) => t === tag, () => floor, by); walls(k.rim((t) => t === tag), [{ by: shift(by), m: wall }]); };
    sink(T.grille, [-0.05, 0, 0], M.dark, M.gloss);
    sink(T.intake, [-0.07, 0, 0], M.dark, M.plastic);
    sink(T.pod, s.bmw ? [-0.07, 0, -0.025] : [-0.03, 0, -0.01], s.bmw ? M.dark : M.gloss, s.bmw ? M.dark : M.plastic);
    const g = box(s.grille);
    if (!s.bmw) across(s.grille, s.slats, -0.03, -0.008, 0.012, s.slats > 3 ? M.satin : M.gloss);
    across(s.intake, s.bmw ? 6 : 3, -0.045, -0.02, s.bmw ? 0.006 : 0.014, s.bmw ? M.rubber : M.plastic);
    // Bright line round the top of the grille on the dearer ones.
    if (s.name !== 'van' && !s.bmw) strip(run([0, g.w1 - 0.12], [spanAt(s.grille, g.w1 - 0.25)[1] - 0.01, g.w1 - 0.22], 8), -0.012, 0.004, 0.011, s.dark ? M.gloss : M.chrome);
    // Headlamps: dark housing, two round lenses, a light strip along the lower edge.
    const by: V3 = [-0.055, 0.004, -0.03];
    sink(T.head, by, s.bmw ? M.shell : M.bezel, s.bmw ? M.shell : M.bezel);
    const hw = lerp(hb.w0, hb.w1, 0.56);
    for (const [q, r] of s.bmw ? [[0.635, 0.036], [0.83, 0.041]] as const : [[lerp(hb.q0, hb.q1, 0.33), 0.034], [lerp(hb.q0, hb.q1, 0.6), 0.036]] as const) {
      const i = k.vertex(q, s.bmw ? 5.5 : hw), p = k.pos(i), c = new Out(), n = unit([1, 0.02, s.bmw ? 0.5 : 0.12]);
      if (s.bmw) { const m = k.nor(i); for (const d of [0, 1, 2] as const) p[d] -= m[d] * 0.02; }
      lathe(c, [[r, 0.02], [r + 0.007, 0.012], [r + 0.009, -0.03]], 18, M.chrome);
      if (s.bmw) lathe(c, [[r - 0.003, 0.022], [r + 0.007, 0.021], [r + 0.009, 0.013]], 22, M.ring);
      lathe(c, [[0.002, 0.016], [r * 0.5, 0.012], [r * 0.85, 0.003], [r, -0.006]], 18, { c: [0.02, 0.022, 0.026], rough: 0.05, metal: 0, coat: 1, glow: BEAM });
      const z = new THREE.Vector3(...n), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
      half.add(c, new THREE.Matrix4().makeBasis(x, y, z).setPosition(p[0] - 0.034 - 0.012, p[1], p[2] - 0.016));
    }
    // Fog lamps.
    if (!s.bmw) { const b = box(s.pod), i = k.vertex((b.q0 + b.q1) / 2, (b.w0 + b.w1) / 2), p = k.pos(i); const c = new Out(); lathe(c, [[0.002, 0.003], [0.029, 0.001]], 14, M.satin); lathe(c, [[0.029, 0.003], [0.036, 0.005], [0.042, -0.004]], 14, M.gloss); half.add(c, new THREE.Matrix4().makeRotationY(Math.PI / 2 - 0.3).setPosition(p[0] - 0.02, p[1], p[2] - 0.008)); }
    // Tail lamps: housing behind a red cover, with a light bar and a reflector.
    const back: V3 = [0.045, 0, -0.022], isTail = (t: T) => t === T.tail;
    lay(half, isTail, () => M.tailDeep, back);
    walls(k.rim(isTail), [{ by: shift(back), m: M.tailDeep }]);
    const tb = box(s.tail);
    for (const f of s.name === 'van' ? [0.2, 0.68, 0.86] : [0.17, 0.72]) {
      const w = lerp(tb.w0, tb.w1, f), [a, b] = spanAt(s.tail, w, 0);
      if (b - a > 0.16) strip(run([a + 0.05, w], [b - 0.07, w], 6), -0.03, -0.008, 0.016, M.tailBar);
    }
    // Depth around the window openings, and the inside of the roof, posts and doors.
    for (const tag of [T.side, T.privacy, T.screen, T.back]) walls(k.rim((t) => t === tag), [{ by: tag === T.screen || tag === T.back ? shift([tag === T.back ? 0.03 : -0.03, -0.02, 0]) : shift([0, -0.004, -0.028]), m: M.cabin }]);
  }

  if (open) lining();

  // Door handles, mirrors, rails.
  const side = finder(surf, false);
  if (near) for (const [x, y] of s.handles) { const [q, w] = side(x, y), z = k.pos(k.vertex(q, w))[2]; blob(half, [x, y, z + 0.014], [0.1, 0.0165, 0.021], 0.62, M.paint, 14, 6, -0.03); }
  if (some) {
    const [mx, my] = s.mirror, f = finder(surf, true), [mq, mw] = f(mx, my), p = k.pos(k.vertex(mq, mw)), z = p[2], v = near ? [14, 8] : [7, 4];
    blob(half, [mx + 0.02, my + 0.035, z + 0.155], [0.075, 0.068, 0.105], 0.72, M.paint, v[0], v[1], 0.12);
    blob(half, [mx + 0.028, my - 0.018, z + 0.14], [0.066, 0.03, 0.098], 0.8, M.gloss, v[0], v[1]);
    if (near) {
      blob(half, [mx + 0.03, my - 0.03, z + 0.03], [0.045, 0.016, 0.07], 0.8, M.gloss, 8, 5);
      half.face([[mx - 0.053, my - 0.012, z + 0.082], [mx - 0.053, my - 0.012, z + 0.226], [mx - 0.0605, my + 0.074, z + 0.22], [mx - 0.0605, my + 0.074, z + 0.088]], { c: [0.3, 0.32, 0.34], rough: 0.06, metal: 1, coat: 0 });
    }
  }
  if (some && s.rails) {
    const path = run([1.5, 16.35], [2.72, 16.35], near ? 14 : 5);
    strip(path, near ? 0.018 : 0, 0.042, 0.03, s.dark ? M.gloss : M.satin, 2);
    if (near) for (const q of [1.51, 1.9, 2.3, 2.71]) strip([[q - 0.035, 16.35], [q + 0.035, 16.35]], -0.005, 0.03, 0.026, M.gloss);
  }
  if (near) {
    // Wipers, resting on the windscreen's foot.
    strip(run([0.02, 12.1], [0.74, 12.45], 5), 0.006, 0.018, 0.013, M.rubber);
    if (s.name !== 'saloon' && !s.bmw) strip(run([3.98, 13.0], [3.5, 13.12], 4), 0.006, 0.018, 0.013, M.rubber);
    // Rear lip of the roof with the third brake lamp.
    if (s.spoiler) spoiler(s.spoiler);
  }
  /** The two halves of the grille, each in a chrome frame with upright slats. */
  function kidneys() {
    const v = rounded(s.grille.map(([q, w]): P2 => [q * 0.85, w * 0.075]), 0.03).map(([q, w]): P2 => [q / 0.85, w / 0.075]), b = box(s.grille), ring = near ? v : v.filter((_, i) => i % 2 === 0);
    strip([...ring, ring[0]!, ring[1]!], near ? -0.02 : -0.002, 0.008, near ? 0.017 : 0.022, M.chrome);
    if (near) for (let i = 1; i <= s.slats; i++) {
      const q = lerp(b.q0, b.q1, i / (s.slats + 1)), ws = v.flatMap((p, j) => { const n = v[(j + 1) % v.length]!; return p[0] <= q !== n[0] <= q ? [lerp(p[1], n[1], (q - p[0]) / (n[0] - p[0]))] : []; });
      if (ws.length > 1) strip(run([q, Math.min(...ws) + 0.12], [q, Math.max(...ws) - 0.12], 5), -0.045, -0.008, 0.011, M.slat);
    }
  }
  function lining() {
    const c = buildSkin(s, surf, { ...DETAIL[2]!, level: 3, passes: 0 }), seen = new Map<number, number>();
    c.tag.forEach((t, i) => {
      const v = [c.tri[i * 3]!, c.tri[i * 3 + 1]!, c.tri[i * 3 + 2]!];
      if (t !== T.paint || v.some((j) => c.w[j]! < 12.4)) return;
      const j = v.map((a) => { let o = seen.get(a); if (o === undefined) { const p = c.pos(a), n = c.nor(a); o = half.vert([p[0] - n[0] * 0.035, p[1] - n[1] * 0.035, Math.max(0, p[2] - n[2] * 0.035)], [-n[0], -n[1], -n[2]], M.lining); seen.set(a, o); } return o; });
      half.idx.push(j[0]!, j[2]!, j[1]!);
    });
  }
  function spoiler(reach: number) {
    const n = 10, a: V3[] = [], b: V3[] = [], c: V3[] = [], e: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const q = lerp(3.02, 4, i / n), p = k.pos(k.vertex(q, 16.55)), f = smooth(0, 3, i), r = lerp(0.015, reach, f);
      if (i === n) p[2] = 0;
      a.push([p[0] + 0.05, p[1] + 0.003, p[2]]); b.push([p[0] - r * 0.55, p[1] + 0.004 - r * 0.07, p[2]]); c.push([p[0] - r, p[1] - 0.004 - r * 0.22, p[2]]); e.push([p[0] + 0.05, p[1] - 0.045 * f - 0.012, p[2]]);
    }
    const sheet = (x: V3[], y: V3[], m: Mat, up: V3) => { const base = half.count; for (let i = 0; i <= n; i++) { half.vert(x[i]!, up, m); half.vert(y[i]!, up, m); if (i) { const v = base + i * 2; half.idx.push(v - 2, v, v + 1, v - 2, v + 1, v - 1); } } };
    sheet(a, b, M.paint, unit([-0.05, 1, 0])); sheet(b, c, M.paint, unit([-0.35, 1, 0]));
    const low = c.map((p): V3 => [p[0] + 0.008, p[1] - 0.018, p[2]]);
    sheet(c, low, M.paint, [-1, 0, 0]); sheet(low, e, M.gloss, unit([-0.2, -1, 0]));
    const m = low[n]!, w = 0.15;
    half.face([[m[0] - 0.012, m[1] + 0.002, 0], [m[0] - 0.012, m[1] + 0.002, w], [m[0] - 0.012, m[1] + 0.015, w], [m[0] - 0.012, m[1] + 0.015, 0]], M.tail);
  }

  whole.add(half); whole.add(half, undefined, true);
  const glass = new Out();
  glass.add(glassHalf); glass.add(glassHalf, undefined, true);

  // Wheels.
  const round = wheel(s, near ? 32 : open ? 22 : some ? 16 : 9), track = s.wall[4]![2] - s.tyre / 2 - 0.018;
  s.axle.forEach((x, i) => { for (const left of [false, true]) whole.add(round, new THREE.Matrix4().makeRotationZ(0.7 + i * 1.9 + (left ? 0.8 : 0)).setPosition(x, s.wheel - 0.006, track), left, [x, s.wheel - 0.006, left ? -track : track, i ? REAR : FRONT]); });

  if (some && s.bmw) trimmings();
  /** What tells an M5 from any other saloon: vents, skirts, badges, the fin and four pipes. */
  function trimmings() {
    const spot: V3 = [0, 0, 0], extra = new Out(), at = (x: number, y: number, lift: number): { p: V3; n: V3 } => { const [q, w] = side(x, y), i = k.vertex(q, w), p = k.pos(i), n = k.nor(i); return { p: [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift], n }; };
    /** A flat bar on the flank from x0 to x1 at height y. */
    const bar = (x0: number, x1: number, y: number, tall: number, lift: number, m: Mat, n = near ? 4 : 1) => { for (let i = 0; i < n; i++) { const a = lerp(x0, x1, i / n), b = lerp(x0, x1, (i + 1) / n); extra.face([at(a, y - tall / 2, lift).p, at(b, y - tall / 2, lift).p, at(b, y + tall / 2, lift).p, at(a, y + tall / 2, lift).p], m); } };
    if (s.vent) {
      const [x, y] = s.vent;
      bar(x - 0.1, x + 0.095, y, 0.074, 0.002, M.dark);
      for (const d of [-0.018, 0.018]) bar(x - 0.094, x + 0.089, y + d, 0.011, 0.007, M.chrome);
    }
    // The sill stands out with a ledge on top that catches the light.
    const ledge = [[0.178, 0], [0.205, 0.022], [0.268, 0.024], [0.284, 0.012], [0.3, 0.001]] as const, n = near ? 14 : 4;
    for (let i = 0; i < n; i++) for (let j = 1; j < ledge.length; j++) {
      const a = lerp(-0.88, 1.18, i / n), b = lerp(-0.88, 1.18, (i + 1) / n), [y0, l0] = ledge[j - 1]!, [y1, l1] = ledge[j]!, f = (x: number, l: number) => l * smooth(0, 0.16, Math.min(x + 0.88, 1.18 - x));
      extra.face([at(a, y0, f(a, l0)).p, at(b, y0, f(b, l0)).p, at(b, y1, f(b, l1)).p, at(a, y1, f(a, l1)).p], M.paint);
    }
    whole.add(extra); whole.add(extra, undefined, true);
    // A fin at the back of the roof: rising to the rear, thin at the top.
    const fx = s.drip[1] + 0.26, fy = curve(s.roof), F: V3 = [fx + 0.1, fy(fx + 0.1) - 0.004, 0], B = (z: number): V3 => [fx - 0.06, fy(fx - 0.06) - 0.004, z * 0.024], C = (z: number): V3 => [fx - 0.045, fy(fx) + 0.058, z * 0.005];
    whole.face([B(1), F, C(1)], M.paint); whole.face([F, B(-1), C(-1)], M.paint); whole.face([F, C(-1), C(1)], M.paint); whole.face([B(-1), B(1), C(1), C(-1)], M.paint);
    for (const z of s.pipes ?? []) for (const f of [1, -1]) {
      // Just inside the lower edge of the bumper, wherever that is at this place.
      let end = 0, off = 9;
      for (let q = 3; q <= 4; q += 0.01) { surf.at(q, 1, spot); if (Math.abs(spot[2] - z) < off) { off = Math.abs(spot[2] - z); end = spot[0]; } }
      const c = new Out();
      lathe(c, [[0.033, -0.07], [0.036, -0.004], [0.039, 0], [0.041, -0.004], [0.041, -0.2]], near ? 18 : 8, M.chrome); lathe(c, [[0.002, -0.05], [0.036, -0.05]], near ? 12 : 8, M.dark);
      whole.add(c, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(end + 0.035, 0.24, f * z));
    }
    if (near) for (const [q, w] of [[0, 7.0], [4, 5.7]] as const) {
      const i = k.vertex(q, w), p = k.pos(i), n = k.nor(i), c = new Out(), z = new THREE.Vector3(n[0], n[1], 0).normalize(), y = new THREE.Vector3(0, 1, 0).addScaledVector(z, -z.y).normalize(), x = y.clone().cross(z);
      roundel(c, 0.041, 0.004);
      whole.add(c, new THREE.Matrix4().makeBasis(x, y, z).setPosition(p[0], p[1], 0));
    }
  }

  // Number plates.
  const nose: V3 = [0, 0, 0], probe = (q: number, y: number): V3 => { let best = Infinity, w = 0; for (let v = 0.5; v < 9; v += 0.05) { surf.at(q, v, nose); const e = Math.abs(nose[1] - y); if (e < best) { best = e; w = v; } } surf.at(q, w, nose); return [...nose]; };
  const plate = (front: boolean) => {
    const y = s.plates[front ? 0 : 1]!, q = front ? 0 : 4, a = probe(q, y - 0.055), b = probe(q, y + 0.055), f = front ? 1 : -1, out = 0.014, w = 0.26;
    const x0 = Math.abs(a[0]) + out, x1 = Math.abs(b[0]) + out, X0 = Math.max(x0, x1 - 0.02), X1 = Math.max(x1, x0 - 0.05);
    const at = (z: number, t: number, d = 0): V3 => [f * (lerp(X0, X1, t) + d), y - 0.055 + 0.11 * t, z * -f];
    // Seen from outside, z runs to the left on the nose and to the right on the tail.
    const quad = (z0: number, z1: number, t0: number, t1: number, d: number, m: Mat, uv?: [number, number, number, number]) =>
      whole.face([at(z0, t0, d), at(z1, t0, d), at(z1, t1, d), at(z0, t1, d)], m, uv && [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    if (some) { quad(-w - 0.012, w + 0.012, -0.12, 1.12, -0.004, M.rubber); if (near) for (const z of [-w - 0.012, w + 0.012]) whole.face([at(z, -0.12, -0.004), at(z, 1.12, -0.004), at(z, 1.12, -0.04), at(z, -0.12, -0.04)], M.rubber); }
    quad(-w, w, 0, 1, 0, M.plate, [0.0, 0.11, 0.25, 0.0]);
    if (some) quad(-w, -w + 0.043, 0, 1, 0.0008, M.euro);
  };
  plate(true); plate(false);

  if (open) interior(whole, s, near);
  if (near) {
    if (s.exhaust) { const c = new Out(); lathe(c, [[0.026, -0.06], [0.031, -0.004], [0.034, 0], [0.036, -0.004], [0.036, -0.09]], 14, M.chrome); lathe(c, [[0.002, -0.05], [0.03, -0.05]], 10, M.dark); whole.add(c, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-surf.half + 0.12, s.wall[1]![3][4] + 0.012, -0.5)); }
    // Rear wiper and roof aerial.
    if (!s.bmw) blob(whole, [s.drip[1] + 0.4, curve(s.roof)(s.drip[1] + 0.4) + 0.012, 0], [0.07, 0.02, 0.013], 0.9, M.gloss, 10, 5, 0.3);
  }
  return { whole, glass };
}

/** Enough of a cabin to be seen through the windows. */
function interior(o: Out, s: Spec, near: boolean) {
  const [front, rear, y] = s.seats, w = s.base[2], belt = s.glass[0]![1], rear0 = s.base[1] + 0.32;
  o.box(s.base[1] + 0.5, s.base[0] - 0.1, y - 0.2, y - 0.18, 0.1 - w, w - 0.1, M.cabin);
  for (const z of [-1, 1]) {
    const f = z * (w - 0.1);
    o.face(z > 0 ? [[rear0, y - 0.2, f], [rear0, belt - 0.045, f], [s.base[0] - 0.2, belt - 0.045, f], [s.base[0] - 0.2, y - 0.2, f]] : [[s.base[0] - 0.2, y - 0.2, f], [s.base[0] - 0.2, belt - 0.045, f], [rear0, belt - 0.045, f], [rear0, y - 0.2, f]], M.cabin);
    const lo = Math.min(f, z * (w - 0.055)), hi = Math.max(f, z * (w - 0.055));
    o.face([[rear0, belt - 0.045, hi], [s.base[0] - 0.2, belt - 0.045, hi], [s.base[0] - 0.2, belt - 0.045, lo], [rear0, belt - 0.045, lo]], M.cabin);
    for (const x of [front, rear]) {
      const c = z * (x === front ? 0.36 : 0.37);
      blob(o, [x + 0.08, y - 0.03, c], [0.27, 0.085, 0.25], 0.5, M.cloth, near ? 10 : 6, near ? 5 : 3, 0.1);
      blob(o, [x - 0.24, y + 0.3, c], [0.075, 0.34, 0.235], 0.5, M.cloth, near ? 12 : 8, near ? 7 : 4, 0.3);
      blob(o, [x - 0.375, y + 0.69, c], [0.045, 0.085, 0.125], 0.6, M.cloth, near ? 10 : 7, near ? 6 : 4, 0.25);
    }
  }
  // Dashboard, wheel, shelf behind the seats.
  const dash = s.base[0] - 0.42;
  blob(o, [dash, belt - 0.1, 0], [0.25, 0.115, w - 0.13], 0.5, M.cabin, near ? 12 : 8, near ? 6 : 4);
  const turn = new Out(), ring: P2[] = [], side = near ? 7 : 4;
  for (let i = 0; i <= side; i++) { const a = (i / side) * Math.PI * 2; ring.push([0.178 - 0.013 * Math.cos(a), 0.013 * Math.sin(a)]); }
  lathe(turn, ring, near ? 22 : 12, M.cabin);
  blob(turn, [0, 0, -0.012], [0.055, 0.045, 0.02], 0.7, M.cabin, 8, 5);
  turn.box(-0.17, 0.17, -0.014, 0.014, -0.012, 0, M.cabin);
  o.add(turn, new THREE.Matrix4().makeRotationZ(-0.42).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).setPosition(dash - 0.28, belt - 0.03, -0.36));
  const shelf = rear - 0.42;
  o.box(rear0, shelf, belt - 0.08, belt - 0.055, 0.14 - w, w - 0.14, M.cabin);
}

/** Someone at the wheel, seen through the glass: shirt in the instance's colour. */
function driver(s: Spec): Out {
  const o = new Out(), [x, , y] = s.seats, z = -0.36, wheelX = s.base[0] - 0.7, wheelY = s.glass[0]![1] - 0.03;
  blob(o, [x - 0.1, y + 0.32, z], [0.125, 0.3, 0.2], 0.75, M.shirt, 12, 7, 0.24);
  blob(o, [x - 0.15, y + 0.6, z], [0.055, 0.09, 0.055], 0.9, M.skin, 8, 4);
  blob(o, [x - 0.125, y + 0.73, z], [0.098, 0.125, 0.078], 0.95, M.skin, 12, 7);
  blob(o, [x - 0.145, y + 0.765, z], [0.103, 0.105, 0.085], 0.95, M.hair, 12, 7);
  // Arms, from the shoulders over the elbows to the wheel.
  for (const k of [-1, 1]) {
    const a = new THREE.Vector3(x - 0.13, y + 0.47, z + k * 0.2), h = new THREE.Vector3(wheelX, wheelY + 0.02, z + k * 0.15), e = a.clone().lerp(h, 0.5).add(new THREE.Vector3(0, -0.12, k * 0.05));
    for (const [p, q, r, m] of [[a, e, 0.05, M.shirt], [e, h, 0.036, M.skin]] as const) {
      const limb = new Out(), d = q.clone().sub(p);
      blob(limb, [0, 0, 0], [d.length() / 2 + r * 0.6, r, r], 0.8, m, 8, 5);
      o.add(limb, new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize())).setPosition(p.clone().add(q).multiplyScalar(0.5)));
    }
  }
  return o;
}

// ---------------------------------------------------------------- shut lines and other fine marks

const TW = 2048, TH = 1024;

/** One layer per body type with its shut lines, and one more for plates and wheel pictures. Red = dark mark, green = grime. */
function detailTexture(cars: { s: Spec; surf: Surface; ch: Chart }[]): THREE.DataArrayTexture {
  const fewer = onPhone() ? 4 : small() ? 2 : 1, W = TW / fewer, H = TH / fewer, data = new Uint8Array(W * H * 2 * (cars.length + 1)), cv = document.createElement('canvas'), sheet = document.createElement('canvas');
  // A phone draws them at their final size: to draw them large first took it seconds.
  const plan = onPhone() ? fewer : 1;
  cv.width = TW / plan; cv.height = TH / plan;
  const g = cv.getContext('2d', { willReadFrequently: true })!, rnd = seeded(77);
  g.scale(1 / plan, 1 / plan);
  sheet.width = W; sheet.height = H;
  const half = fewer > plan ? sheet.getContext('2d', { willReadFrequently: true })! : g;
  const store = (layer: number) => {
    if (half !== g) half.drawImage(cv, 0, 0, W, H);
    const px = half.getImageData(0, 0, W, H).data, base = layer * W * H * 2;
    for (let i = 0; i < W * H; i++) { data[base + i * 2] = px[i * 4]!; data[base + i * 2 + 1] = px[i * 4 + 1]!; }
  };
  const grime = () => {
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgb(0,96,0)';
    g.fillRect(0, 0, TW, TH);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * TW, y = rnd() * TH, r = 20 + rnd() * 120, k = rnd() < 0.5 ? 0 : 200, f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, `rgba(0,${k},0,0.28)`); f.addColorStop(1, `rgba(0,${k},0,0)`);
      g.fillStyle = f;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.globalCompositeOperation = 'lighter';
  };
  cars.forEach(({ s, surf, ch }, layer) => {
    grime();
    const o: V3 = [0, 0, 0], a: V3 = [0, 0, 0], b: V3 = [0, 0, 0];
    /** Draws a line of even width in metres along a path in (q, w). */
    const draw = (path: P2[], width: number, ink: string) => {
      const L: P2[] = [], R: P2[] = [];
      path.forEach(([q, w], i) => {
        const p = path[Math.max(0, i - 1)]!, n = path[Math.min(path.length - 1, i + 1)]!, tq = n[0] - p[0], tw = n[1] - p[1], e = 1e-3;
        const w1 = Math.min(w, WMAX - e);
        surf.at(q, w1, o); surf.at(q + e, w1, a); surf.at(q, w1 + e, b);
        const pq = [0, 1, 2].map((c) => (a[c]! - o[c]!) / e), pw = [0, 1, 2].map((c) => (b[c]! - o[c]!) / e), dot = (x: number[], y: number[]) => x[0]! * y[0]! + x[1]! * y[1]! + x[2]! * y[2]!;
        const E = dot(pq, pq), F = dot(pq, pw), G = dot(pw, pw), det = E * G - F * F || 1e-9;
        // The direction square to the path, measured on the curved surface.
        let dq = (G * -tw - F * tq) / det, dw = (E * tq + F * tw) / det;
        const l = Math.sqrt(E * dq * dq + 2 * F * dq * dw + G * dw * dw) || 1;
        dq *= width / 2 / l; dw *= width / 2 / l;
        L.push([ch.u(q + dq) * TW, ch.v(w + dw) * TH]); R.push([ch.u(q - dq) * TW, ch.v(w - dw) * TH]);
      });
      g.fillStyle = ink;
      g.beginPath();
      [...L, ...R.reverse()].forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.fill();
    };
    const dense = (pts: P2[], step: number): P2[] => {
      // Rounded path through the given points.
      const out: P2[] = [], c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal'), n = Math.max(4, Math.ceil(c.getLength() / step));
      for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); out.push([p.x, p.y]); }
      return out;
    };
    const line = (path: P2[]) => { draw(path, 0.02, 'rgb(34,0,0)'); draw(path, 0.0062, 'rgb(225,0,0)'); };
    for (const l of s.lines) { const f = finder(surf, false); line(dense(l, 0.04).map(([x, y]) => f(x, y))); }
    for (const l of s.seams) line(dense(l.map(([q, w]): P2 => [q, w * 0.12]), 0.03).map(([q, w]): P2 => [q, w / 0.12]));
    // Bumpers meet the wings between the wheel arches and the lamps.
    for (const [ax, ang, to] of [[s.axle[0], 0.72, s.head[5]!], [s.axle[1], Math.PI - 0.72, s.seams[s.seams.length - 1]![0]!]] as const) {
      const a0 = finder(surf, false)(ax + Math.cos(ang) * s.arch, s.wheel + Math.sin(ang) * s.arch);
      line(Array.from({ length: 13 }, (_, i): P2 => { const t = i / 12; return [lerp(a0[0], to[0], t), lerp(a0[1], to[1], Math.pow(t, 0.8))]; }));
    }
    // Shade behind the door handles.
    const f = finder(surf, false);
    for (const [x, y] of s.handles) { const p = [-0.11, -0.05, 0, 0.05, 0.11].map((d) => f(x + d, y - 0.012)); draw(p, 0.05, 'rgb(70,0,0)'); draw(p.slice(1, 4), 0.034, 'rgb(90,0,0)'); }
    store(layerOf(layer));
  });
  grime();
  // Four number plates: shapes with the rhythm of three letters and three figures, but no real ones.
  g.fillStyle = 'rgb(225,0,0)';
  g.filter = `blur(${2.2 / plan}px)`;
  for (let p = 0; p < 4; p++) {
    let x = p * 512 + 66;
    for (let i = 0; i < 6; i++) {
      if (i === 3) x += 34;
      // Strokes on a coarse grid, never closed into a sign that could be read.
      for (let j = 0; j < 5; j++) { const c = Math.floor(rnd() * 3), l = Math.floor(rnd() * 4), long = rnd() < 0.6; g.fillRect(x + c * 17, 24 + l * 16, long ? 10 : 27 - c * 5, long ? 32 : 9); }
      x += 62;
    }
  }
  g.filter = 'none';
  // Wheels as seen from afar: dark gaps between the spokes.
  for (let k = 0; k < 6; k++) {
    g.save();
    g.translate(k * 256 + 128, 256 + 128);
    const [n, twin] = ([[5, 0.17], [10, 0], [5, 0.23], [7, 0.11], [5, 0], [10, 0.08]] as const)[k]!, wide = [6, 8, 6, 5, 24, 5][k]!;
    g.fillStyle = 'rgb(228,0,0)';
    g.beginPath(); g.arc(0, 0, 113, 0, 7); g.arc(0, 0, 26, 0, 7, true); g.fill();
    g.globalCompositeOperation = 'multiply';
    g.strokeStyle = 'rgb(0,255,0)';
    g.lineWidth = wide * 1.5;
    for (let i = 0; i < n; i++) for (const d of twin ? [-1, 1] : [0]) {
      const a = ((i + 0.25) / n) * Math.PI * 2, c = a + d * twin;
      g.beginPath(); g.moveTo(Math.cos(a) * 20, Math.sin(a) * 20); g.lineTo(Math.cos(c) * 116, Math.sin(c) * 116); g.stroke();
    }
    g.restore();
    g.globalCompositeOperation = 'lighter';
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgb(0,110,0)';
  g.fillRect(TW - 40, TH - 40, 40, 40);
  store(MISC);
  const t = new THREE.DataArrayTexture(data, W, H, cars.length + 1);
  t.format = THREE.RGFormat;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- materials

/** Trees all round the car park, as a car's paint mirrors them: the plain sky light has none. */
const TREELINE = /* glsl */ `
vec3 withTrees(vec3 light, vec3 dir, float rough) {
  float a = atan(dir.z, dir.x), soft = 0.035 + rough * 0.45;
  float tops = 0.20 + 0.075 * sin(a * 2.0 + 0.7) + 0.04 * sin(a * 5.3 + 2.0) + 0.012 * sin(a * 17.0) + 0.01 * sin(a * 41.0 + 3.0 * sin(a * 9.0));
  float el = dir.y / max(0.05, length(dir.xz));
  float trees = (1.0 - smoothstep(tops - soft, tops + soft, el)) * smoothstep(-0.10 - soft, 0.02 + soft * 0.5, el);
  float ground = 1.0 - smoothstep(-0.12 - soft, 0.02 + soft * 0.5, el);
  vec3 wood = vec3(0.050, 0.062, 0.030) * (0.6 + 6.0 * (tops - 0.15));
  vec3 road = vec3(0.11, 0.105, 0.098);
  #ifdef FOREST_LIGHT
    // In the shade of the forest its floor and trunks are dark in the mirror too.
    vec2 here = bakedLight(vWorld.xz);
    road *= mix(0.3, 1.0, here.r) * mix(0.6, 1.0, here.g);
    wood *= mix(0.45, 1.0, here.g);
  #endif
  light = mix(light, wood * envMapIntensity * 2.0, trees * 0.9);
  return mix(light, road * envMapIntensity * 2.0, ground * 0.85);
}`;

export function shade(mat: THREE.Material, ctx: WorldContext, name: string, edit: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  mat.name = name;
  ctx.patch(mat);
  const shared = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => { shared.call(mat, s, r); edit(s); };
  mat.customProgramCacheKey = () => name;
  return mat;
}
const IBL = 'return envMapColor.rgb * envMapIntensity;';
export const iblWithTrees = () => {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  return chunk.replace('#ifdef USE_ENVMAP', `#ifdef USE_ENVMAP\n${TREELINE}`).replace(IBL, 'return withTrees(envMapColor.rgb * envMapIntensity, reflectVec, roughness);');
};
/** Looks up only the reflections that can be seen: plain paint shines through its varnish alone, rubber and trim have none. */
export const leanMaps = () => THREE.ShaderChunk.lights_fragment_maps
  .replace(/(\t\tradiance \+= getIBLRadiance\()/, '\t\tif (vFin.y > 0.02 || vFin.z < 0.5) $1')
  .replace(/(\t\tclearcoatRadiance \+= getIBLRadiance\()/, '\t\tif (vFin.z > 0.02) $1');
const PARS_V = /* glsl */ `#include <common>
attribute vec4 aTint, aFin, aHub; attribute vec2 aInk;
varying vec4 vTint, vFin; varying vec3 vInk; varying vec3 vCar; varying vec3 vGlow;`;
/** For cars that drive: how far the wheels have rolled, steering (+ = left), brake lamps, lights on. */
const MOVE_V = (cars: number) => /* glsl */ `#include <batching_pars_vertex>
uniform vec4 uMove[${Math.max(1, cars)}]; uniform int uFirst;
vec4 carMove() { int k = int(getIndirectIndex(gl_DrawID)) - uFirst; return k >= 0 && k < ${cars} ? uMove[k] : vec4(0.0); }
vec3 wheelTurn(vec3 p, vec4 mv) {
  float c = cos(mv.x), s = sin(mv.x);
  p = vec3(c * p.x + s * p.y, c * p.y - s * p.x, p.z);
  if (aHub.w > 1.5) return p;
  c = cos(mv.y); s = sin(mv.y);
  return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}`;
const NORMAL_V = /* glsl */ `#include <beginnormal_vertex>
  vec4 mv = carMove();
  bool rolls = aHub.w > 0.5 && aHub.w < 2.5;
  if (rolls) objectNormal = wheelTurn(objectNormal, mv);`;
const BODY_V = /* glsl */ `#include <begin_vertex>
  if (rolls) transformed = wheelTurn(transformed - aHub.xyz, mv) + aHub.xyz;
  vGlow = aHub.w < 2.5 ? vec3(0.0) : aHub.w < 3.5 ? vec3(7.0, 6.6, 6.0) * mv.w : aHub.w < 4.5 ? vec3(1.0, 0.012, 0.006) * (0.05 * mv.w + 0.5 * mv.z) : vec3(1.05, 1.02, 0.95) * mv.w;
  {
    int id = int(getIndirectIndex(gl_DrawID)), size = textureSize(batchingColorTexture, 0).x;
    vec4 car = texelFetch(batchingColorTexture, ivec2(id % size, id / size), 0);
    vTint = vec4(mix(aTint.rgb * aTint.rgb, car.rgb, aTint.a), aTint.a);
    vFin = vec4(aFin.xyz, 0.0);
    vFin.y *= mix(1.0, car.a, aTint.a);
    vInk = vec3(aInk, floor(aFin.w * 255.0 + 0.5));
    // Only the M5 has paint that is all metal: it has just been washed.
    vCar = vec3(position.y, fract(float(id) * 0.618 + 0.13), step(0.99, car.a));
    // One of four number plates.
    if (abs(vInk.z - ${MISC}.0) < 0.5 && aInk.y < 0.12 && aInk.x < 0.26) vInk.x += floor(fract(vCar.y * 7.3) * 4.0) * 0.25;
  }`;

interface Moving { uMove: { value: THREE.Vector4[] }; uFirst: { value: number } }

function paintMaterial(ctx: WorldContext, ink: THREE.Texture, moving: Moving) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04 });
  shade(m, ctx, 'prop-car-body', (s) => {
    s.uniforms.uInk = { value: ink };
    Object.assign(s.uniforms, moving);
    s.vertexShader = s.vertexShader.replace('#include <common>', PARS_V).replace('#include <batching_pars_vertex>', MOVE_V(moving.uMove.value.length)).replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BODY_V);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2DArray uInk; varying vec4 vTint, vFin; varying vec3 vInk, vCar, vGlow;')
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 ink = texture(uInk, vInk).rg;
        // Road dust, thickest along the sills.
        float dust = smoothstep(0.75, 0.12, vCar.x) * (0.25 + 1.1 * ink.g) * (0.25 + 0.75 * vCar.y) * smoothstep(0.02, 0.3, vFin.z + vFin.x) * (1.0 - vCar.z);
        diffuseColor.rgb = mix(vTint.rgb, vec3(0.17, 0.15, 0.125), dust * mix(0.05, 0.3, vTint.a));
        diffuseColor.rgb *= 1.0 - 0.96 * ink.r;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vFin.x + dust * 0.25, 0.0, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y * (1.0 - dust * 0.5);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Rubber and grained plastic hardly shine.
        material.specularColor *= mix(1.0, 0.3, smoothstep(0.45, 0.85, vFin.x) * (1.0 - vFin.y));
        material.clearcoat = vFin.z * (1.0 - ink.r) * (1.0 - 0.55 * dust) * (1.0 - 0.4 * vCar.z);
        // Seen along its side the M5 would mirror the bright horizon and look grey: only its varnish shines, and less so the flatter the look.
        float along = vCar.z * vTint.a;
        material.specularF90 *= 1.0 - along;
        material.clearcoat *= 1.0 - 0.75 * along * smoothstep(0.55, 0.15, abs(dot(normalize(vNormal), normalize(vViewPosition))));
        material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + dust * 0.16);`)
      .replace('#include <lights_fragment_maps>', leanMaps())
      .replace('#include <aomap_fragment>', /* glsl */ `
        reflectedLight.indirectSpecular *= 1.0 - 0.95 * ink.r;
        ${'uSunMap' in s.uniforms ? /* glsl */ `{
          // The shared forest light does not know about the varnish.
          vec2 baked = bakedLight(vWorld.xz);
          clearcoatSpecularIndirect *= mix(baked.g, 1.0, 0.35);
          clearcoatSpecularDirect *= mix(1.0, baked.r, smoothstep(36.0, 47.5, distance(vWorld.xz, uFocus.xz)));
        }` : ''}`);
  });
  return m;
}

function glassMaterial(ctx: WorldContext, moving: Moving) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  // Reflections stay at full strength however clear the glass is.
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  shade(m, ctx, 'prop-car-glass', (s) => {
    Object.assign(s.uniforms, moving);
    s.vertexShader = s.vertexShader.replace('#include <common>', PARS_V).replace('#include <batching_pars_vertex>', MOVE_V(moving.uMove.value.length)).replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BODY_V);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTint, vFin; varying vec3 vInk, vCar, vGlow;')
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <color_fragment>', /* glsl */ `
        // Fades to the solid dark glass of the simpler models before they take over.
        float solid = smoothstep(${(RANGE[1]! * 0.65).toFixed(1)}, ${(RANGE[1]! * 0.93).toFixed(1)}, length(vViewPosition));
        float see = mix(vFin.z, 1.0, solid);
        float graze = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 5.0);
        diffuseColor = vec4(vTint.rgb * see, see + (1.0 - see) * graze);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.x;');
  });
  return m;
}

/** The dimness under a parked car, laid on the ground around it. */
function contactTexture(): THREE.DataTexture {
  const W = 64, H = 128, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Covers 1.5 car widths and 1.24 car lengths.
    const px = Math.abs((x + 0.5) / W - 0.5) * 1.5, pz = Math.abs((y + 0.5) / H - 0.5) * 1.24;
    const out = Math.hypot(Math.max(0, px - 0.36) * 1.85, Math.max(0, pz - 0.4) * 4.5), core = 1 - smooth(0, 0.27, out);
    const tyre = Math.exp(-Math.pow((px - 0.44) / 0.075, 2)) * Math.exp(-Math.pow((pz - 0.295) / 0.045, 2));
    d[(y * W + x) * 4 + 3] = 255 * Math.min(1, core * core * 0.86 + tyre * 0.55);
  }
  const t = new THREE.DataTexture(d, W, H);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- placing them

/** Metres at which each simpler model takes over, and how far away cars still cast shadows. */
const RANGE = [11.5, 22, 42], CAST = 62;

/** Batched mesh for a list of geometries, sized to fit. */
function batch(max: number, list: THREE.BufferGeometry[], mat: THREE.Material, name: string): { mesh: THREE.BatchedMesh; ids: number[] } {
  const mesh = new THREE.BatchedMesh(max, list.reduce((a, g) => a + g.attributes.position!.count, 0), list.reduce((a, g) => a + g.index!.count, 0), mat);
  mesh.name = name;
  mesh.frustumCulled = false;
  return { mesh, ids: list.map((g) => mesh.addGeometry(g)) };
}

export interface CarsPart extends WorldPart {
  /** Puts the driving cars where they are now; the others stay hidden. */
  drive(cars: readonly Vehicle[], dt: number): void;
}

/** `moving`: how many cars may drive at the same time. The M5 is one of them now and then. */
export async function buildCars(ctx: WorldContext, spots: CarSpot[], moving = 0): Promise<CarsPart> {
  const group = new THREE.Group();
  group.name = 'cars';
  if (!spots.length && !moving) return { object: group, drive() {} };
  /** Lets the page breathe between models; unlike a timer this is not slowed down in a hidden tab. */
  const pause = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  const types = [...SPECS, M5], cars = types.map((s) => { const surf = surface(s); return { s, surf, ch: chart(surf) }; });
  /** On a phone even the nearest car has the second shape. `shape`: where the shapes of a level begin among all of them; the drivers come last. */
  const finest = onPhone() ? 1 : 0, shape = (level: number) => (level - finest) * types.length;
  const levels: THREE.BufferGeometry[][] = [[], [], [], []], panes: THREE.BufferGeometry[][] = [[], []], casts: THREE.BufferGeometry[] = [], stats: Record<string, number[]> = {};
  for (let i = 0; i < cars.length; i++) {
    const { s, surf, ch } = cars[i]!;
    for (const d of DETAIL.slice(finest)) {
      const c = buildCar(s, surf, ch, layerOf(i), d);
      levels[d.level]!.push(c.whole.geometry());
      (stats[s.name] ??= []).push(c.whole.triangles + c.glass.triangles);
      if (d.level < 2) panes[d.level]!.push(c.glass.geometry());
      if (d.level === 2) casts.push(shadowShape(c.whole));
    }
    await pause();
  }
  const ink = detailTexture(cars);
  await pause();

  const n = spots.length, all = n + moving, move: Moving = { uMove: { value: Array.from({ length: Math.max(1, moving) }, () => new THREE.Vector4()) }, uFirst: { value: n } };
  const people = moving ? types.map((s) => driver(s).geometry()) : [];
  const body = batch(all + moving, [...levels.flat(), ...people], paintMaterial(ctx, ink, move), 'cars-body'), glass = batch(all, panes.flat(), glassMaterial(ctx, move), 'cars-glass');
  const cast = batch(all, casts, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'cars-shadow');
  for (const g of [...levels.flat(), ...panes.flat(), ...casts, ...people]) g.dispose();
  body.mesh.receiveShadow = glass.mesh.receiveShadow = cast.mesh.castShadow = true;
  body.mesh.sortObjects = true;
  // Drawn before the rest of the scene: cars hide a lot of costly ground and leaves.
  body.mesh.renderOrder = -2;
  glass.mesh.renderOrder = 2;
  // The stand-ins for the sun are drawn into the shadow map only.
  const cull = cast.mesh.onBeforeRender;
  cast.mesh.sortObjects = false;
  cast.mesh.onBeforeRender = function (this: THREE.BatchedMesh, r, scene, camera, geometry, material, g) {
    if (scene) (this as unknown as { _multiDrawCount: number })._multiDrawCount = 0; else cull.call(this, r, scene, camera, geometry, material, g);
  };
  const contact = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 2),
    new THREE.MeshBasicMaterial({ name: 'prop-car-contact', map: contactTexture(), color: 0x000000, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), all);
  contact.name = 'cars-contact';
  contact.frustumCulled = false;
  contact.renderOrder = -1;

  const total = PAINTS.reduce((a, p) => a + p[2], 0), many = SHARE.reduce((a, b) => a + b, 0), at: { p: THREE.Vector3; kind: number; level: number; cast: boolean }[] = [];
  const m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3();
  let last = -1;
  spots.forEach((spot, i) => {
    // Seeded by the place itself, so adding cars elsewhere changes nothing here.
    const r = seeded(Math.round(spot.e * 10) * 7919 + Math.round(spot.n * 10) * 104729);
    const draw = (weights: number[], sum: number) => { let v = r() * sum; return Math.max(0, weights.findIndex((w) => (v -= w) < 0)); };
    let kind = draw(SHARE, many), colour = draw(PAINTS.map((p) => p[2]), total);
    if (kind === last && r() < 0.5) kind = (kind + 1 + Math.floor(r() * 3)) % SPECS.length;
    if (types[kind]!.name === 'van' && r() < 0.4) colour = 0;
    kind = spot.kind ?? kind; colour = spot.paint ?? colour;
    last = kind;
    const { s } = cars[kind]!, skew = (r() - 0.5) * 0.085 * (r() < 0.15 ? 1.6 : 1), l = Math.hypot(spot.dirE, spot.dirN) || 1, c = Math.cos(skew), k = Math.sin(skew);
    const fe = (spot.dirE * c - spot.dirN * k) / l, fn = (spot.dirN * c + spot.dirE * k) / l, along = (r() - 0.5) * 0.3, across = (r() - 0.5) * 0.16;
    const e = spot.e + fe * along + fn * across, no = spot.n + fn * along - fe * across, tr = s.wall[4]![2] - s.tyre / 2;
    // Ground under each wheel, then the plane through them.
    const g = (x: number, z: number) => ctx.heightAt(e + fe * x + fn * z, no + fn * x - fe * z), [fa, ra] = s.axle;
    const a = g(fa, tr), b = g(fa, -tr), d = g(ra, tr), h = g(ra, -tr), pitch = (a + b - d - h) / 2 / (fa - ra), roll = (a + d - b - h) / 2 / (2 * tr);
    X.set(fe, pitch, -fn).normalize();
    Z.set(fn, roll, fe).normalize();
    Y.crossVectors(Z, X).normalize();
    Z.crossVectors(X, Y);
    P.set(e, (a + b + d + h) / 4 - pitch * ((fa + ra) / 2), -no);
    m.makeBasis(X, Y, Z).setPosition(P);
    const paint = PAINTS[colour]!, tone = srgb(paint[0]), vary = 0.88 + r() * 0.24;
    const tint = new THREE.Vector4(tone[0] * vary, tone[1] * vary, tone[2] * vary, paint[1]);
    for (const [q, id] of [[body, body.ids[shape(3) + kind]!], [glass, glass.ids[kind]!], [cast, cast.ids[kind]!]] as const) {
      const j = q.mesh.addInstance(id);
      q.mesh.setMatrixAt(j, m);
      q.mesh.setColorAt(j, tint as unknown as THREE.Color);
    }
    contact.setMatrixAt(i, m.clone().multiply(new THREE.Matrix4().makeScale(2 * s.wall[3]![0] * 1.24, 1, 2 * s.wall[4]![2] * 1.5).setPosition(0, 0.014, 0)));
    at.push({ p: P.clone(), kind, level: 3, cast: true });
  });
  group.add(contact, body.mesh, glass.mesh, cast.mesh);
  group.userData.stats = { triangles: stats };

  const levelAt = (d: number) => { const found = RANGE.findIndex((x) => d < x); return found < 0 ? 3 : Math.max(finest, found); };
  const seen = new THREE.Vector3(1e9, 0, 0);
  let near = false;
  const pick = (camera: THREE.Vector3, force = false) => {
    if (!force && seen.distanceToSquared(camera) < 4) return;
    seen.copy(camera);
    let close = 0;
    at.forEach((c, i) => {
      const d = c.p.distanceTo(camera), level = levelAt(d);
      if (force || level !== c.level) {
        c.level = level;
        body.mesh.setGeometryIdAt(i, body.ids[shape(level) + c.kind]!);
        glass.mesh.setVisibleAt(i, level < 2);
        if (level < 2) glass.mesh.setGeometryIdAt(i, glass.ids[shape(level) + c.kind]!);
      }
      if (level < 2) close++;
      const on = d < CAST;
      if (force || on !== c.cast) { c.cast = on; cast.mesh.setVisibleAt(i, on); }
    });
    near = close > 0;
  };
  pick(new THREE.Vector3(1e6, 0, 0), true);

  // ---- the driving ones. Instances n … n + moving - 1 are the cars, the ones after that their drivers.
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), flat = new THREE.Matrix4();
  const fleet = Array.from({ length: moving }, (_, k) => {
    for (const [q, id] of [[body, body.ids[0]!], [glass, glass.ids[0]!], [cast, cast.ids[0]!]] as const) { const j = q.mesh.addInstance(id); q.mesh.setMatrixAt(j, zero); q.mesh.setVisibleAt(j, false); }
    contact.setMatrixAt(n + k, zero);
    return { on: false, look: -1, kind: 0, p: new THREE.Vector3(), brake: 0, v: 0, pull: 0 };
  });
  for (let k = 0; k < moving; k++) { const j = body.mesh.addInstance(body.ids[shape(4)]!); body.mesh.setMatrixAt(j, zero); body.mesh.setVisibleAt(j, false); }
  // Where no car is parked, nothing has a colour yet, and without one the shader for painted things can't be made.
  if (!n) for (const q of [body, glass, cast]) q.mesh.setColorAt(0, new THREE.Vector4(1, 1, 1, 0) as unknown as THREE.Color);
  const SHIRTS = ['#5b6470', '#d8d5cc', '#23262b', '#6d2b2b', '#2f4a63', '#7b7f5c'];
  /** Paint, body type and shirt of a car that has just joined. */
  const dress = (f: (typeof fleet)[number], k: number, look: number, diesel = false) => {
    const r = seeded(Math.floor(look * 2 ** 31)), draw = (weights: number[], sum: number) => { let v = r() * sum; return Math.max(0, weights.findIndex((w) => (v -= w) < 0)); };
    f.look = look;
    f.kind = draw(SHARE, many);
    let paint = PAINTS[draw(PAINTS.map((p) => p[2]), total)]!;
    const shirt = srgb(SHIRTS[Math.floor(r() * SHIRTS.length)]!);
    if (diesel) { f.kind = OWN.kind; paint = PAINTS[OWN.paint]!; }
    const tone = srgb(paint[0]);
    const tint = new THREE.Vector4(...tone, paint[1]) as unknown as THREE.Color;
    for (const q of [body, glass, cast]) q.mesh.setColorAt(n + k, tint);
    body.mesh.setColorAt(all + k, new THREE.Vector4(...shirt, 0) as unknown as THREE.Color);
    body.mesh.setGeometryIdAt(all + k, body.ids[shape(4) + f.kind]!);
    cast.mesh.setGeometryIdAt(n + k, cast.ids[f.kind]!);
  };
  /** A point on the road, `x` metres right of the centre line; the road falls away a little to both sides. */
  const road = (out: THREE.Vector3, s: number, x: number) => { const p = ctx.drive.at(s); return out.set(p.x + p.dn * x, p.z - Math.abs(x) * 0.018, -(p.n - p.dx * x)); };
  const F = new THREE.Vector3(), R = new THREE.Vector3(), S = new THREE.Vector3(), smoke = new Smoke(), pipes = [-1, 1].map((k) => new THREE.Vector3(-2.46, 0.25, 0.52 * k)), ends = pipes.map((q) => q.clone());
  group.add(smoke.object);
  const drive = (list: readonly Vehicle[], dt: number) => {
    fleet.forEach((f, k) => {
      const c = list.find((o) => o.kind === 'car' && o.slot === k);
      if (!c) {
        if (f.on) { f.on = false; for (const q of [body, glass, cast]) q.mesh.setVisibleAt(n + k, false); body.mesh.setVisibleAt(all + k, false); contact.setMatrixAt(n + k, zero); contact.instanceMatrix.needsUpdate = true; }
        return;
      }
      if (c.look !== f.look) { dress(f, k, c.look, c.diesel); f.v = c.v; f.pull = 0; }
      f.on = true;
      const s = types[f.kind]!, [fa, ra] = s.axle, slip = c.drift / Math.max(c.v, 4), tr = s.wall[4]![2] - s.tyre / 2;
      // Both axles follow the road, so the car turns in like a real one.
      road(F, c.s + c.dir * fa, c.x + slip * fa); road(R, c.s + c.dir * ra, c.x + slip * ra);
      X.subVectors(F, R).normalize();
      road(S, c.s, c.x + tr).sub(road(P, c.s, c.x - tr)).normalize();
      if (c.dir < 0) S.negate();
      Y.crossVectors(S, X).normalize();
      Z.crossVectors(X, Y);
      P.copy(R).lerp(F, -ra / (fa - ra));
      f.p.copy(P);
      m.makeBasis(X, Y, Z).setPosition(P);
      for (const q of [body, glass, cast]) q.mesh.setMatrixAt(n + k, m);
      body.mesh.setMatrixAt(all + k, m);
      contact.setMatrixAt(n + k, flat.makeScale(2 * s.wall[3]![0] * 1.24, 1, 2 * s.wall[4]![2] * 1.5).setPosition(0, 0.014, 0).premultiply(m));
      contact.instanceMatrix.needsUpdate = true;
      if (c.diesel && dt > 0) {
        // How hard it pulls, and that is how black the smoke is.
        f.pull += (clamp((c.v - f.v) / dt, -9, 9) - f.pull) * (1 - Math.exp(-dt * 9)); f.v = c.v;
        const load = clamp((f.pull - 1.3) / 2.2, 0, 1);
        if (load > 0) { pipes.forEach((q, i) => ends[i]!.copy(q).applyMatrix4(m)); smoke.blow(dt, ends, X, c.v, load); }
      }
      // The front wheels point along the road where they stand.
      const t = ctx.drive.at(c.s + c.dir * (fa + 1.5)), side = (t.dx * c.dir * X.z + t.dn * c.dir * X.x) - c.dir * slip * 0.6;
      const u = move.uMove.value[k]!;
      f.brake += ((c.braking ? 1 : 0) - f.brake) * (1 - Math.exp(-dt * 22));
      // Rolling any faster than this, the spokes would seem to jump about from picture to picture.
      u.set((u.x + Math.min(c.v / s.wheel, 15) * dt) % (Math.PI * 2), clamp(Math.asin(clamp(side, -1, 1)) * 1.4, -0.5, 0.5), f.brake, 1);
    });
    smoke.step(dt);
  };
  const show = (camera: THREE.Vector3) => {
    let close = near;
    fleet.forEach((f, k) => {
      if (!f.on) return;
      const d = f.p.distanceTo(camera), level = levelAt(d);
      body.mesh.setVisibleAt(n + k, true);
      body.mesh.setGeometryIdAt(n + k, body.ids[shape(level) + f.kind]!);
      body.mesh.setVisibleAt(all + k, level < 2);
      glass.mesh.setVisibleAt(n + k, level < 2);
      if (level < 2) { close = true; glass.mesh.setGeometryIdAt(n + k, glass.ids[shape(level) + f.kind]!); }
      cast.mesh.setVisibleAt(n + k, d < CAST);
    });
    glass.mesh.visible = close;
  };
  return { object: group, drive, update: (camera) => { pick(camera.position); show(camera.position); } };
}

/** Outer shell and wheels only, windows left open so the sun falls through them. */
function shadowShape(o: Out): THREE.BufferGeometry {
  const keep: number[] = [], map = new Map<number, number>(), pos: number[] = [], pane = Math.sqrt(M.pane.c[0]);
  for (let i = 0; i < o.idx.length; i += 3) {
    const v = [o.idx[i]!, o.idx[i + 1]!, o.idx[i + 2]!];
    if (v.every((j) => Math.abs(o.tint[j * 4]! - pane) < 1e-6 && o.fin[j * 4 + 2] === 1 && o.fin[j * 4] === M.pane.rough)) continue;
    for (const j of v) {
      let k = map.get(j);
      if (k === undefined) {
        k = pos.length / 3;
        map.set(j, k);
        // Slightly smaller than the car, or it would throw streaks of shade on itself.
        const inset = o.tint[j * 4 + 3]! > 0 ? 0.03 : 0;
        for (let c = 0; c < 3; c++) pos.push(o.pos[j * 3 + c]! - o.nor[j * 3 + c]! * inset);
      }
      keep.push(k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(new THREE.Uint32BufferAttribute(keep, 1));
  return g;
}
