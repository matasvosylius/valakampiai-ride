/** Grows plants in code: trees and bushes made of real branches, each carrying pictures of leafy or needled sprays. */
import * as THREE from 'three';
import { inValakampiai, MAP } from '../maps';

/** All trees are built this tall, then scaled. Bushes are built in real metres. */
export const TREE_H = 20;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type RGB = [number, number, number];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const { smoothstep, clamp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; part: number[] = []; idx: number[] = [];
  /** Where the piece being built shrinks to when its level of detail fades, and when it does so (0 first .. 1 last; -1 half-way, at once). */
  root = V(); turn = -1;
  get count() { return this.pos.length / 3; }
  vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: RGB) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(...c); this.part.push(this.root.x, this.root.y, this.root.z, this.turn);
    return this.pos.length / 3 - 1;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 4));
    g.setIndex(this.idx);
    return g;
  }
  /** Tapered tube through points. */
  tube(pts: THREE.Vector3[], radius: number[], sides: number, repeat: number, color: (t: number) => RGB) {
    const base = this.pos.length / 3, dir = V(), a = V(), b = V(), n = V(), p = V();
    let len = 0;
    pts.forEach((c, i) => {
      dir.subVectors(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!).normalize();
      a.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize();
      b.crossVectors(dir, a);
      if (i) len += c.distanceTo(pts[i - 1]!);
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2;
        n.copy(a).multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
        this.vertex(p.copy(c).addScaledVector(n, radius[i]!), n, (k / sides) * repeat, len / 1.35, color(i / (pts.length - 1)));
      }
      if (i) for (let k = 0; k < sides; k++) {
        const o = base + (i - 1) * (sides + 1) + k, q = o + sides + 1;
        this.idx.push(o, o + 1, q, q, o + 1, q + 1);
      }
    });
  }
  /** Dark, lumpy body inside a crown that nobody can look through. `at`: its middle and radius at a height. The same on every level of detail, so nothing shows when they change. */
  core(at: (y: number, a: number) => { c: THREE.Vector3; r: number }, foot: number, top: number, rough: number) {
    const base = this.count, r = rng(5), sides = 8, rows = 5, p = V(), n = V(), wob = Array.from({ length: (rows + 1) * sides }, () => 1 + (r() - 0.5) * 2 * rough);
    this.root.copy(at((foot + top) / 2, 0).c); this.turn = -1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, t = (j / rows) * 2 - 1, { c, r: wide } = at(lerp(foot, top, j / rows), a), k = wide * Math.sqrt(1 - t * t * t * t * 0.98) * wob[j * sides + (i % sides)]!;
      n.set(Math.cos(a), t * 0.8 + 0.2, Math.sin(a)).normalize();
      this.vertex(p.set(c.x + Math.cos(a) * k, c.y, c.z + Math.sin(a) * k), n, ...barkPatch(i / sides, j / rows), [0.08, 0.21, 0.07]);
      if (j && i) { const q = base + j * (sides + 1) + i, m = q - sides - 1; this.idx.push(m - 1, q, m, m - 1, q - 1, q); }
    }
    this.root.set(0, 0, 0);
  }
}
/** The corner of branches.png that is bark all over. */
const barkPatch = (u: number, v: number): [number, number] => [(2010 + u * 32) / 2048, 1 - (6 + v * 32) / 2048];

export interface TreeShape { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry }
/** 0 close by, 1 farther out, 2 only for casting shadows. */
export type Detail = 0 | 1 | 2;

/**
 * Tight outlines of the 16 pictures in branches.png (4 x 4, left to right, top to bottom), close-up and simple,
 * printed by tools/textures.py. Cutting cards to shape saves drawing thousands of empty pixels.
 */
const HULLS: [number, number][][][] = [
  [[[0.22, 0.72], [0.10, 0.46], [0.29, 0.00], [0.81, 0.23], [0.96, 0.55], [0.50, 0.97]], [[0.06, 0.57], [0.29, 0.00], [0.81, 0.23], [0.96, 0.55], [0.50, 0.97]]],
  [[[0.00, 0.50], [0.37, 0.06], [0.80, 0.06], [1.00, 0.62], [0.50, 0.97], [0.00, 0.64]], [[0.37, 0.06], [0.80, 0.06], [1.00, 0.62], [0.50, 0.97], [0.00, 0.60]]],
  [[[0.56, 0.16], [0.87, 0.43], [0.91, 0.66], [0.55, 0.85], [0.09, 0.66], [0.20, 0.31]], [[1.00, 0.58], [0.55, 0.85], [0.09, 0.66], [0.32, 0.00]]],
  [[[0.22, 0.48], [0.52, 0.00], [0.88, 0.57], [0.80, 0.80], [0.50, 0.97], [0.22, 0.78]], [[0.52, 0.00], [0.96, 0.72], [0.50, 0.97], [0.09, 0.70]]],
  [[[0.19, 0.01], [0.74, 0.06], [1.00, 0.59], [0.62, 1.00], [0.20, 0.86], [0.05, 0.51]], [[0.19, 0.01], [0.74, 0.06], [1.00, 0.59], [0.62, 1.00], [0.00, 0.77]]],
  [[[0.17, 0.73], [0.25, 0.10], [0.49, 0.00], [0.73, 0.31], [0.78, 0.80], [0.30, 0.97]], [[0.25, 0.10], [0.49, 0.00], [1.00, 0.70], [0.14, 1.00]]],
  [[[0.33, 0.90], [0.10, 0.51], [0.33, 0.11], [0.65, 0.09], [0.92, 0.47], [0.74, 0.86]], [[0.33, 0.90], [0.10, 0.51], [0.33, 0.11], [0.65, 0.09], [0.92, 0.47], [0.74, 0.86]]],
  [[[1.00, 0.45], [0.77, 0.86], [0.31, 0.91], [0.08, 0.62], [0.20, 0.15], [0.73, 0.15]], [[1.00, 0.45], [0.77, 0.86], [0.00, 0.95], [0.20, 0.15], [0.73, 0.15]]],
  [[[0.79, 1.00], [0.09, 0.91], [0.16, 0.24], [0.31, 0.05], [0.62, 0.07], [0.99, 0.26]], [[0.79, 1.00], [0.09, 0.91], [0.18, 0.05], [1.00, 0.10]]],
  [[[0.16, 0.82], [0.12, 0.05], [0.64, 0.00], [0.97, 0.64], [0.82, 0.90], [0.22, 1.00]], [[0.12, 0.05], [0.64, 0.00], [1.00, 0.85], [0.17, 1.00]]],
  [[[0.63, 0.16], [1.00, 0.43], [0.67, 0.95], [0.22, 0.86], [0.08, 0.55], [0.20, 0.17]], [[0.63, 0.16], [1.00, 0.43], [0.67, 0.95], [0.00, 0.81], [0.20, 0.17]]],
  [[[0.84, 0.05], [0.91, 0.33], [0.85, 0.92], [0.50, 0.97], [0.16, 0.93], [0.12, 0.02]], [[0.95, 0.06], [0.85, 0.92], [0.17, 1.00], [0.12, 0.02]]],
  [[[0.02, 0.40], [0.19, 0.08], [0.68, 0.08], [0.95, 0.39], [0.70, 1.00], [0.12, 0.84]], [[0.00, 0.08], [1.00, 0.09], [0.70, 1.00], [0.12, 0.84]]],
  [[[0.65, 1.00], [0.27, 0.91], [0.01, 0.69], [0.12, 0.11], [0.69, 0.26], [0.95, 0.76]], [[0.65, 1.00], [0.00, 0.84], [0.12, 0.11], [0.69, 0.26], [0.95, 0.76]]],
  [[[0.23, 0.81], [0.12, 0.55], [0.16, 0.21], [0.59, 0.02], [1.00, 0.44], [0.73, 0.90]], [[0.09, 0.78], [0.16, 0.21], [0.59, 0.02], [1.00, 0.44], [0.73, 0.90]]],
  [[[0.91, 0.20], [0.96, 0.85], [0.31, 1.00], [0.02, 0.64], [0.11, 0.04], [0.78, 0.04]], [[0.96, 0.85], [0.31, 1.00], [0.02, 0.64], [0.11, 0.04], [0.90, 0.04]]],
];
/** Pictures of each kind of foliage: sprays grow from their foot, clusters face you. */
const LOOKS = {
  pine: { sprays: [0, 1], clusters: [2] },
  spruce: { sprays: [3], clusters: [] },
  /** A spruce branch from the side. */
  curtain: { sprays: [5], clusters: [] },
  maple: { sprays: [4], clusters: [6] },
  oak: { sprays: [], clusters: [7] },
  hazel: { sprays: [8, 9], clusters: [10] },
  rowan: { sprays: [11], clusters: [] },
  birch: { sprays: [12, 13], clusters: [] },
  alder: { sprays: [], clusters: [14] },
  cherry: { sprays: [15], clusters: [] },
} satisfies Record<string, { sprays: number[]; clusters: number[] }>;
type Look = keyof typeof LOOKS;
/** The side view of a spruce branch has its foot left of the middle. */
const footU = (cell: number) => (cell === 5 ? 0.30 : 0.5);

/** One spray of leaves or needles, growing from `at` along `dir`. */
interface Spray {
  at: THREE.Vector3; dir: THREE.Vector3; size: number; tone: number; look: Look;
  /** How far it turns about its own length from lying flat, in radians. */
  roll: number;
  /** Show the picture that faces outward instead of the one that grows from its foot. */
  face?: boolean;
}
interface Crown {
  /** Bend of a spray along its length: positive hangs down, negative turns up at the tip. */
  droop: number;
  /** Middle of the crown at a height, and how wide it is there. */
  axis: (y: number) => THREE.Vector3; wide: (y: number) => number;
  foot: number; top: number;
  /** Brightness deep inside the crown, where hardly any light arrives, compared with the outside. */
  dark: number;
  tint: RGB;
  /** No leaf hangs lower than this. */
  floor?: number;
}

/** Hang a card on every spray. Light follows the crown as a whole, but every card also catches it at its own angle, so crowns glitter instead of looking like balls. */
function foliage(m: Mesher, sprays: Spray[], f: Crown, detail: Detail, seed: number) {
  const r = rng(seed * 31 + detail), U = V(), S = V(), N = V(), p = V(), nrm = V(), out = V(), q = V(), mid = V();
  for (const s of sprays) {
    const look = LOOKS[s.look], face = s.face ? look.clusters.length > 0 : !look.sprays.length, all: number[] = face ? look.clusters : look.sprays;
    const cell = all[Math.floor(r() * all.length)]!, size = s.size;
    U.copy(s.dir).normalize();
    if (face) {
      N.copy(U).add(q.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.9)).normalize();
      S.crossVectors(UP, N); if (S.lengthSq() < 0.02) S.set(1, 0, 0);
      S.normalize().applyAxisAngle(N, r() * Math.PI * 2);
      U.crossVectors(N, S);
    } else {
      S.crossVectors(UP, U); if (S.lengthSq() < 0.02) S.set(1, 0, 0);
      S.normalize().applyAxisAngle(U, s.roll);
    }
    N.crossVectors(S, U);
    const foot = face ? 0.5 : 0.965, fu = face ? 0.5 : footU(cell), hull = HULLS[cell]![detail === 0 ? 0 : 1]!, base = m.count, cx = cell % 4, cy = cell >> 2;
    mid.copy(s.at).addScaledVector(U, face ? 0 : size * 0.5);
    out.subVectors(mid, f.axis(mid.y)); out.y = 0.25 * out.length(); if (out.lengthSq() < 0.01) out.set(0, 1, 0);
    out.normalize();
    if (N.dot(q.copy(out).setY(out.y + 0.7)) < 0) N.negate();
    m.root.copy(s.at); m.turn = r();
    const hue = (r() - 0.5) * 0.16, tone = s.tone * lerp(0.84, 1.16, r()), jx = (r() - 0.5) * 0.5, jy = (r() - 0.5) * 0.4, jz = (r() - 0.5) * 0.5;
    const put = (u: number, v: number, dome: number) => {
      const h = foot - v;
      p.copy(s.at).addScaledVector(S, (u - fu) * size).addScaledVector(U, h * size).addScaledVector(N, dome * size);
      if (!face) p.y -= f.droop * h * h * size * 0.5;
      if (f.floor !== undefined && p.y < f.floor) p.y = f.floor;
      // Leaves far from the edge of the crown, or low in it, sit in deep shade.
      const c = f.axis(p.y), deep = clamp(Math.hypot(p.x - c.x, p.z - c.z) / Math.max(0.6, f.wide(p.y)), 0, 1), high = clamp((p.y - f.foot) / (f.top - f.foot), 0, 1);
      const shade = tone * lerp(f.dark, 1.08, Math.pow(Math.max(deep, high * high * high), 1.35)) * lerp(0.72, 1.06, high);
      nrm.subVectors(p, c).setY(0).normalize().multiplyScalar(0.70).addScaledVector(N, 0.34); nrm.x += jx; nrm.y += 0.30 + 0.35 * high + jy; nrm.z += jz; nrm.normalize();
      m.vertex(p, nrm, (cx + u) / 4, 1 - (cy + v) / 4, [shade * f.tint[0] * (1 + hue), shade * f.tint[1], shade * f.tint[2] * (1 - hue)]);
    };
    let mu = 0, mv = 0;
    for (const [u, v] of hull) { put(u, v, 0); mu += u / hull.length; mv += v / hull.length; }
    if (detail === 0) {
      put(mu, mv, 0.06);
      for (let i = 0; i < hull.length; i++) m.idx.push(base + hull.length, base + ((i + 1) % hull.length), base + i);
    } else for (let i = 1; i < hull.length - 1; i++) m.idx.push(base, base + i + 1, base + i);
  }
  m.root.set(0, 0, 0); m.turn = -1;
}

/** Fewer but larger sprays for the coarser levels, spread evenly over the crown. */
const thin = (all: Spray[], every: number, grow: number) => all.filter((_, i) => i % every === 0).map((s) => ({ ...s, size: s.size * grow }));

/** Two lists as one, both spread evenly, so that the coarser levels leave out the same share of each. */
function weave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0, k = 0; i < a.length || k < b.length;) out.push(k < b.length && (i >= a.length || k * a.length <= i * b.length) ? b[k++]! : a[i++]!);
  return out;
}
/** Large dim clusters of leaves half-way into a crown: behind the outer leaves one sees more leaves, not the sky. */
const filling = (n: number, size: number, foot: number, top: number, axis: (y: number) => THREE.Vector3, wide: (y: number, a: number) => number, r: () => number): Spray[] => Array.from({ length: n }, (_, i) => {
  const a = i * 2.39996 + r() * 0.5, t = (i + r()) / n, y = lerp(foot, top, 0.04 + t * 0.84), c = axis(y), out = wide(y, a) * lerp(0.5, 0.74, r());
  return { at: V(c.x + Math.cos(a) * out, y, c.z + Math.sin(a) * out), dir: aim(a, lerp(-0.2, 1.1, t * t)), size: size * lerp(0.85, 1.2, r()), tone: lerp(0.55, 0.8, r()), look: 'hazel', roll: 0, face: true };
});

/** How wide a crown is at height t (0 its foot, 1 its top), widest at `belly`. */
const profile = (t: number, belly: number, foot: number) => {
  const k = t < belly ? (belly - t) / belly * Math.sqrt(1 - foot * foot) : (t - belly) / (1 - belly);
  return Math.sqrt(Math.max(0.03, 1 - k * k * 0.97));
};
/** A direction from a compass angle and a slope, both in radians. */
const aim = (a: number, slope: number) => V(Math.cos(a) * Math.cos(slope), Math.sin(slope), Math.sin(a) * Math.cos(slope));

/** A limb as it leaves the trunk, for the wood. */
interface Limb { pts: THREE.Vector3[]; r: number }

export type Species = 'pine' | 'spruce' | 'young' | 'maple' | 'oak' | 'linden' | 'birch' | 'alder' | 'poplar' | 'avenue' | 'round' | 'willow';
/** Broadleaf trees. Heights are shares of the whole, lengths metres at 20 m. */
interface Habit {
  look: Look[]; foot: [number, number]; R: [number, number]; belly: number; open: number;
  /** Main limbs, and sprays along each. */
  limbs: number; per: number; size: number;
  /** Slope of the lowest and the highest limbs. */
  slope: [number, number];
  droop: number; tint: RGB; trunk: number; stems: number; dark: number;
  /** Share of sprays drawn as clusters facing outward, which close the crown. */
  shut: number;
  /** Trees that stood in the light all their life: so many more sprays all over the outside, and how much of the inside is too dense to look through. */
  shell?: number; core?: number;
}
/** Around Kazlų Rūda every tree along a street was looked at. */
const LONG = inValakampiai(false, true);
const HABITS: Record<Exclude<Species, 'pine' | 'spruce'>, Habit> = {
  /** Thickets and saplings at the roadside: several thin stems, leaves down to the ground. */
  young: { look: ['maple', 'hazel', 'maple'], foot: [0.02, 0.04], R: [3.3, 4.1], belly: 0.34, open: 0.72, limbs: 30, per: 4, size: 2.5, slope: [0.25, 1.15], droop: 0.35, tint: [0.96, 1, 0.94], trunk: 0.15, stems: 3, dark: 0.36, shut: 0.2 },
  maple: { look: ['maple'], foot: [0.22, 0.30], R: [3.4, 4.1], belly: 0.42, open: 0.5, limbs: 32, per: 8, size: 1.8, slope: [0.3, 1.05], droop: 0.3, tint: [1, 1, 1], trunk: 0.17, stems: 1, dark: 0.34, shut: 0.22 },
  oak: { look: ['oak'], foot: [0.18, 0.24], R: [3.8, 4.5], belly: 0.48, open: 0.5, limbs: 30, per: 9, size: 1.75, slope: [0.15, 1.0], droop: 0.1, tint: [1.02, 1, 0.96], trunk: 0.21, stems: 1, dark: 0.34, shut: 1, ...(LONG && { shell: 130, core: 0.3 }) },
  linden: { look: ['hazel'], foot: [0.10, 0.16], R: [3.1, 3.7], belly: 0.34, open: 0.6, limbs: 36, per: 7, size: 1.75, slope: [0.1, 1.1], droop: 0.45, tint: [0.94, 1, 0.94], trunk: 0.18, stems: 1, dark: 0.34, shut: 0.25 },
  // Along streets and in gardens: round heads of leaves nearly as wide as the tree is high, down to where people walk. Seeds from 100 have longer trunks, for lower trees over a footpath.
  avenue: { look: ['hazel'], foot: [0.18, 0.19], R: [5.4, 5.9], belly: 0.36, open: 0.66, limbs: 24, per: 4, size: 2.1, slope: [0.05, 1.1], droop: 0.35, tint: [1.0, 1.05, 0.92], trunk: 0.36, stems: 1, dark: 0.36, shut: 0.4, shell: 230, core: 0.34 },
  round: { look: ['maple'], foot: [0.18, 0.19], R: [6.1, 6.6], belly: 0.40, open: 0.62, limbs: 24, per: 4, size: 2.35, slope: [0.1, 1.05], droop: 0.25, tint: [1, 1, 0.98], trunk: 0.38, stems: 1, dark: 0.34, shut: 0.45, shell: 240, core: 0.34 },
  // Wider than high, from the ground up.
  willow: { look: ['cherry', 'cherry', 'hazel'], foot: [0.02, 0.03], R: [8.6, 9.4], belly: 0.42, open: 0.86, limbs: 24, per: 4, size: 3.4, slope: [0.2, 1.2], droop: 0.7, tint: [1.22, 1.18, 1.0], trunk: 0.3, stems: 4, dark: 0.4, shut: 0.3, shell: 230 },
  birch: { look: ['birch'], foot: [0.30, 0.42], R: [2.1, 2.7], belly: 0.32, open: 0.4, limbs: 32, per: 7, size: 1.75, slope: [0.45, 1.15], droop: 1.3, tint: [1, 1, 0.98], trunk: 0.12, stems: 1, dark: 0.42, shut: 0 },
  alder: { look: ['alder'], foot: [0.12, 0.2], R: [2.6, 3.1], belly: 0.32, open: 0.5, limbs: 34, per: 7, size: 1.7, slope: [0.2, 0.9], droop: 0.15, tint: [1, 1, 1], trunk: 0.15, stems: 1, dark: 0.36, shut: 1 },
  poplar: { look: ['alder', 'birch', 'cherry'], foot: [0.16, 0.24], R: [3.0, 3.8], belly: 0.5, open: 0.45, limbs: 34, per: 7, size: 1.8, slope: [0.35, 1.15], droop: 0.4, tint: [1.08, 1.08, 1.12], trunk: 0.21, stems: 1, dark: 0.36, shut: 0.1 },
};

/** Where the bark of a pine turns from grey to orange, as a share of its height. The dense woods around Kazlų Rūda keep their trunks grey for longer. */
const HIGH: [number, number] = LONG ? [0.36, 0.66] : [0.26, 0.56];

export function growTree(species: Species, seed: number, detail: Detail): TreeShape {
  const r = rng(seed), wood = new Mesher(), leaves = new Mesher(), pine = species === 'pine', spruce = species === 'spruce', H = TREE_H;
  const habit = pine || spruce ? null : HABITS[species as keyof typeof HABITS];
  const r0 = habit ? habit.trunk : spruce ? 0.19 + r() * 0.03 : 0.17 + r() * 0.05;
  const swayA = (spruce ? 0.06 : pine ? 0.28 : 0.45) * (r() - 0.5) * 2, swayP = r() * 6;
  const axis = (y: number) => V(Math.sin(y * 0.16 + swayP) * swayA - Math.sin(swayP) * swayA, y, Math.cos(y * 0.13 + swayP) * swayA - Math.cos(swayP) * swayA);
  const rad = (y: number) => r0 * Math.pow(Math.max(0, 1 - y / H), 0.75) + 0.012 + 0.10 * Math.exp(-y * 2.4);
  const bark = (t: number): RGB => {
    if (species === 'birch') { const k = Math.min(1, t * 6) * (1 - 0.8 * smoothstep(t, 0.72, 0.95)); return [lerp(0.6, 2.4, k), lerp(0.55, 2.5, k), lerp(0.5, 2.6, k)]; }
    if (spruce) return [0.62, 0.55, 0.50];
    if (!pine) return [0.44, 0.48, 0.48];
    // Grey-brown plates below, flaking orange above: what makes a Scots pine a Scots pine.
    const k = smoothstep(t, ...HIGH);
    if (LONG) return [lerp(0.47, 1.28, k), lerp(0.45, 0.80, k), lerp(0.44, 0.52, k)];
    return [lerp(0.60, 1.50, k), lerp(0.57, 0.90, k), lerp(0.56, 0.56, k)];
  };
  const twig: RGB = pine ? (MAP.wild && seed >= 100 ? [0.62, 0.52, 0.42] : [1.25, 0.80, 0.52]) : spruce ? [0.5, 0.42, 0.36] : species === 'birch' ? [0.8, 0.75, 0.7] : [0.36, 0.37, 0.35];

  const sprays: Spray[] = [], limbs: Limb[] = [];
  let crown: Crown;
  if (pine) {
    // One that grew up in the light (seeds from 100) keeps its boughs down to head height; in a stand the lower ones die.
    // Rings of crooked boughs, bare near the trunk, ending in flat clouds of needles; the sky shows between them.
    // A young one on an old field (from 200) has them all, down to the grass; it is drawn small, so its needles are big for its height.
    const light = seed >= 100, field = seed >= 200, foot = H * (field ? 0.09 : light ? 0.14 : [0.50, 0.60, 0.42, 0.55][seed % 4]!), R = field ? lerp(5.6, 6.6, r()) : lerp(2.5, 3.2, r()) * (light ? 1.3 : 1), lean = r() * 6.28;
    const wide = (y: number) => { const t = clamp((y - foot) / (H - foot), 0, 1); if (field) return R * (t < 0.2 ? 0.7 + 1.5 * t : 1 - 0.93 * Math.pow((t - 0.2) / 0.8, 1.05)); return R * (t < 0.3 ? 0.72 + 0.93 * t : 1 - 0.90 * Math.pow((t - 0.3) / 0.7, 1.1)); };
    let y = foot;
    for (let ring = 0; y < H * 0.975; ring++) {
      const t = (y - foot) / (H - foot), n = t < 0.10 ? 3 : 5, a0 = ring * 2.1 + r();
      for (let i = 0; i < n; i++) {
        if (r() < 0.12) continue;
        const a = a0 + (i / n) * 6.283 + (r() - 0.5) * 0.9, L = wide(y) * lerp(0.62, 1.22, r()) * (1 + 0.20 * Math.cos(a - lean)), slope = lerp(-0.02, 0.85, t * t) + (r() - 0.35) * 0.3;
        const root = axis(y + (r() - 0.5) * 0.5), tip = root.clone().addScaledVector(aim(a, slope), L), mid = root.clone().lerp(tip, 0.55).add(V((r() - 0.5) * 0.3, -0.07 * L, (r() - 0.5) * 0.3));
        limbs.push({ pts: [root, mid, tip], r: 0.018 + 0.017 * L });
        const tone = lerp(0.82, 1.14, r()), up = 0.22 + 0.4 * t;
        const add = (q: number, turn: number, size: number, face = false) => sprays.push({ at: (q < 0.55 ? root.clone().lerp(mid, q / 0.55) : mid.clone().lerp(tip, (q - 0.55) / 0.45)), dir: aim(a + turn, slope * 0.5 + up + (r() - 0.5) * 0.45), size, tone, look: 'pine', roll: (r() - 0.5) * 2.2, face });
        const s = lerp(1.25, 1.65, r()) * lerp(1, 0.62, t) * (field ? 2.1 : 1);
        add(0.78, 0, s); add(0.55, 0.75 + r() * 0.3, s * 0.95); add(0.66, -0.75 - r() * 0.3, s * 0.95);
        if (L > 1.4) { add(0.36, r() < 0.5 ? 0.9 : -0.9, s * 0.85); if (r() < 0.5) add(0.92, 0, s * 0.85, true); }
        if (field) { add(0.2, r() < 0.5 ? 0.6 : -0.6, s); add(0.98, 0.25, s * 0.8, true); }
      }
      y += lerp(0.98, 0.62, t) * lerp(0.8, 1.2, r()) * (field ? 1.75 : light ? 1.25 : 1);
    }
    if (field) { // needles all over the outside, dim ones half-way in: no sky shows through the middle of it
      const shell: Spray[] = Array.from({ length: 104 }, (_, i) => {
        const t = Math.pow((i + r()) / 104, 1.12) * 0.97, y = lerp(foot + 0.4, H, t), a = i * 2.39996 + r() * 0.8, c = axis(y), out = wide(y) * lerp(0.66, 1.02, r()) * (1 + 0.14 * Math.sin(a * 3 + lean + t * 9));
        return { at: V(c.x + Math.cos(a) * out, y, c.z + Math.sin(a) * out), dir: aim(a, lerp(0.05, 1.3, t * t) + (r() - 0.5) * 0.45), size: lerp(2.5, 3.5, r()) * lerp(1, 0.68, t), tone: lerp(0.82, 1.2, r()), look: 'pine', roll: (r() - 0.5) * 2.4, face: r() < 0.55 };
      });
      sprays.push(...weave(sprays.splice(0), weave(shell, filling(36, 4.2, foot, H, axis, wide, r).map((q) => ({ ...q, look: 'pine' as const })))));
    }
    for (let i = 0; i < 4; i++) sprays.push({ at: axis(H * (0.93 + i * 0.01)), dir: aim(i * 1.7, 1.1), size: field ? 2 : 0.95, tone: 1.08, look: 'pine', roll: i });
    if (field) for (const q of sprays) { const room = H + 0.75 - q.at.y; if (q.size > room) { q.size = Math.max(0.8, room); q.at.y = Math.min(q.at.y, H - 0.05); } } // a tip, inside the frame of the picture that is taken of it
    crown = { droop: -0.45, axis, wide: (h) => wide(h) * 1.15, foot, top: H, dark: field ? 0.46 : 0.36, tint: field ? [0.84, 1.06, 0.88] : [0.92, 0.95, 0.94] };
  } else if (spruce) {
    // A narrow cone of rings; low branches hang, high ones reach up, and the inside is nearly black.
    // One in the open (seeds from 200) is twice as broad and green down to the grass; beside a road its lowest boughs were sawn off (from 260).
    const field = seed >= 200, foot = H * (seed >= 260 ? 0.2 : field ? 0.03 : (MAP.wild ? [0.05, 0.34, 0.45] : [0.05, 0.12, 0.26])[seed % 3]!), R = field ? lerp(4.5, 5.2, r()) : lerp(2.15, 2.75, r());
    const wide = (y: number) => { const t = clamp((y - foot) / (H - foot), 0, 1); return R * Math.pow(1 - t, 0.82) * (0.72 + 0.28 * smoothstep(t, 0, 0.12)) + 0.10; };
    let y = foot;
    if (field) {
      const p1 = r() * 6.28, uneven = (a: number, t: number) => 1 + 0.1 * Math.sin(a * 2 + p1 + t * 5) + 0.07 * Math.sin(a * 5 - p1 + t * 11);
      for (let ring = 0; y < H * 0.965; ring++) {
        const t = (y - foot) / (H - foot), n = t > 0.85 ? 4 : t > 0.6 ? 5 : t > 0.3 ? 7 : 8, a0 = ring * 2.4;
        for (let i = 0; i < n; i++) {
          // A bough bends down under its own weight and turns up again at its tip; from both sides of it the twigs hang like curtains.
          const a = a0 + ((i + (r() - 0.5) * 0.6) / n) * 6.283, L = wide(y) * lerp(0.8, 1.12, r()) * uneven(a, t), slope = lerp(-0.34, 0.6, Math.pow(t, 0.8)) + (r() - 0.5) * 0.14, root = axis(y + (r() - 0.5) * 0.4), tone = lerp(0.8, 1.16, r());
          const size = lerp(0.9, 2.5, Math.min(1, L / 5)), tip = root.clone().addScaledVector(aim(a, slope), L), sag = 0.05 * L;
          const put = (q: number, turn: number, s: number, look: Look, roll: number, lift: number) => sprays.push({ at: root.clone().lerp(tip, q).add(V(0, -sag * Math.sin(q * 3.14), 0)), dir: aim(a + turn, slope * 0.7 + lift), size: s, tone: tone * lerp(0.92, 1.08, r()), look, roll });
          const from = Math.max(0, 1 - size * 0.86 / L);
          put(from, 0, size, 'spruce', (r() - 0.5) * 0.7, 0.1); put(from * 0.92, 0.04, size * 0.96, 'curtain', -Math.PI / 2 + (r() - 0.5) * 0.6, 0.04);
          if (L > 1.9) { put(from * 0.62, 0.62, size * 0.92, 'spruce', (r() - 0.5) * 0.9, 0); put(from * 0.62, -0.62, size * 0.92, 'spruce', (r() - 0.5) * 0.9, 0); }
          if (L > 3.2) { put(from * 0.3, i % 2 ? 0.35 : -0.35, size, 'curtain', -Math.PI / 2 + (r() - 0.5) * 0.8, 0); }
          if (i % 2 === 0) limbs.push({ pts: [root, root.clone().lerp(tip, 0.5).add(V(0, -sag, 0)), root.clone().lerp(tip, 0.85)], r: 0.012 + 0.009 * L });
        }
        y += lerp(1.05, 0.46, t) * lerp(0.85, 1.15, r());
      }
      sprays.push(...weave(sprays.splice(0), filling(72, 3.6, foot + 1, H * 0.95, axis, (h_) => wide(h_) * 0.62, r).map((q) => ({ ...q, look: 'pine' as const, tone: q.tone * 0.62 }))));
    } else for (let ring = 0; y < H * 0.965; ring++) {
      const t = (y - foot) / (H - foot), n = t > 0.85 ? 4 : 5, a0 = ring * 2.4;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.283 + (r() - 0.5) * 0.5, L = wide(y) * lerp(0.72, 1.22, r()), slope = lerp(-0.42, 0.62, Math.pow(t, 0.9)) + (r() - 0.5) * 0.16, root = axis(y + (r() - 0.5) * 0.25), tone = lerp(0.82, 1.14, r());
        const size = Math.max(0.75, L * 1.22);
        sprays.push({ at: root, dir: aim(a, slope), size, tone, look: 'spruce', roll: (r() - 0.5) * 0.9 }, { at: root, dir: aim(a + 0.05, slope - 0.04), size: size * 0.96, tone: tone * 0.92, look: 'curtain', roll: -Math.PI / 2 + (r() - 0.5) * 0.7 });
        if (i % 3 === 0) limbs.push({ pts: [root, root.clone().addScaledVector(aim(a, slope), L * 0.6)], r: 0.012 + 0.008 * L });
      }
      y += lerp(0.66, 0.40, t) * lerp(0.85, 1.15, r());
    }
    for (let i = 0; i < 3; i++) sprays.push({ at: axis(H * 0.945), dir: aim(i * 2.1, 1.45), size: 1.15, tone: 1.05, look: 'spruce', roll: i * 1.05 });
    crown = { droop: -0.22, axis, wide, foot, top: H, dark: 0.36, tint: [0.88, 0.90, 0.90] };
  } else {
    // Limbs climb from the trunk and fork into twigs; every twig ends in one spray, with gaps to look through.
    const h = habit!, foot = H * (lerp(h.foot[0], h.foot[1], r()) + (seed >= 100 ? 0.11 : 0)), R = lerp(h.R[0], h.R[1], r()), p1 = r() * 6.28, p2 = r() * 6.28;
    const wide = (y: number) => R * profile(clamp((y - foot) / (H - foot), 0, 1), h.belly, h.open);
    for (let i = 0; i < h.limbs; i++) {
      const t = (i + 0.2 + r() * 0.6) / h.limbs, a = i * 2.39996 + (r() - 0.5) * 0.9, end = lerp(foot + 0.4, H * 0.97, t), slope = lerp(h.slope[0], h.slope[1], t) + (r() - 0.5) * 0.35;
      const reach = wide(end) * lerp(0.70, 1.12, r()) * (1 + 0.16 * Math.sin(a * 2 + p1 + t * 4) + 0.12 * Math.sin(a * 3 + p2 - t * 6));
      const root = axis(Math.max(H * 0.02, end - reach * Math.tan(Math.min(1.2, slope)))), hub = axis(end), tip = V(hub.x + Math.cos(a) * reach, end + (r() - 0.5) * 0.6, hub.z + Math.sin(a) * reach);
      const mid = root.clone().lerp(tip, 0.5).add(V((r() - 0.5) * 0.5, -0.10 * reach, (r() - 0.5) * 0.5));
      limbs.push({ pts: [root, mid, tip], r: 0.012 + 0.016 * reach * (r0 / 0.17) });
      const n = Math.max(2, Math.round(h.per * lerp(0.7, 1.2, reach / R))), tone0 = lerp(0.84, 1.12, r());
      for (let k = 0; k < n; k++) {
        const q = k === n - 1 ? 0.93 : lerp(0.34, 0.95, (k + r() * 0.7) / n), at = q < 0.5 ? root.clone().lerp(mid, q * 2) : mid.clone().lerp(tip, q * 2 - 1), side = (k % 2 ? 1 : -1) * lerp(0.4, 1.15, r()) * (k === n - 1 ? 0.2 : 1);
        const dir = aim(a + side, slope * 0.45 + (r() - 0.42) * 1.0 - h.droop * 0.35), size = h.size * lerp(0.72, 1.2, r()), out = 0.55 * size;
        // A thin twig carries the spray a little way out from the limb.
        const from = at.clone(); at.addScaledVector(dir, out * 0.45);
        if (q > 0.45 && k % 2) limbs.push({ pts: [from, at.clone().addScaledVector(dir, out * 0.4)], r: 0.011 });
        sprays.push({ at, dir, size, tone: tone0 * lerp(0.9, 1.1, r()), look: h.look[Math.floor(r() * h.look.length)]!, roll: (r() - 0.5) * 2.6, face: r() < h.shut });
      }
    }
    // Saplings are bushy from the ground up.
    if (species === 'young') for (let i = 0; i < 26; i++) {
      const a = i * 2.39996 + r(), y = lerp(0.4, 4.5, (i + r()) / 26), d = R * lerp(0.15, 0.55, r());
      sprays.push({ at: V(Math.cos(a) * d, y, Math.sin(a) * d), dir: aim(a, 0.15 + (r() - 0.4) * 0.8), size: h.size * lerp(0.7, 1.05, r()), tone: lerp(0.84, 1.08, r()), look: h.look[i % h.look.length]!, roll: (r() - 0.5) * 2.4 });
    }
    // The leader is leafy to its tip.
    for (let i = 0; i < 12; i++) sprays.push({ at: axis(H * lerp(0.74, 0.95, i / 11)), dir: aim(i * 2.4 + r(), lerp(0.5, 1.35, i / 11)), size: h.size * lerp(0.95, 0.65, i / 11), tone: lerp(0.92, 1.08, r()), look: h.look[i % h.look.length]!, roll: (r() - 0.5) * 2 });
    crown = { droop: h.droop, axis, wide: (y) => wide(y) * 1.12, foot, top: H, dark: h.dark, tint: h.tint };
    const lobe = (y: number, a: number) => { const t = (y - foot) / (H - foot); return wide(y) * (1 + 0.13 * Math.sin(a * 2 + p1 + t * 4) + 0.10 * Math.sin(a * 3 + p2 - t * 6)); };
    if (h.shell) {
      const more: Spray[] = [], under = Math.round(h.shell * 0.14), up = foot > H * 0.1 ? h.size * 0.3 : 0;
      for (let i = 0; i < h.shell; i++) {
        const a = i * 2.39996 + r() * 0.8, low = i < under, t = low ? r() * 0.05 : Math.pow((i - under + r()) / (h.shell - under), 1.12) * 0.97, y = lerp(foot + up, H, t), c = axis(y), out = lobe(y, a) * (low ? Math.sqrt(r()) * 0.9 : lerp(0.80, 1.0, r()));
        more.push({ at: V(c.x + Math.cos(a) * out, y, c.z + Math.sin(a) * out), dir: aim(a, low ? -0.3 : lerp(-0.1, 1.35, t * t) + (r() - 0.5) * 0.5), size: h.size * lerp(0.85, 1.2, r()), tone: lerp(0.88, 1.12, r()), look: h.look[i % h.look.length]!, roll: (r() - 0.5) * 2.6, face: r() < 0.7 });
      }
      sprays.push(...weave(sprays.splice(0), weave(more, filling(Math.max(70, Math.round(h.shell * 0.36)), h.size * 1.7, foot + up, H, axis, lobe, r))));
      if (up) crown.floor = foot - H * 0.015;
    }
    if (h.core) leaves.core((y, a) => ({ c: axis(y), r: lobe(y, a) * h.core! }), lerp(foot, H, 0.12), lerp(foot, H, 0.4 + h.core * 0.6), 0.16);
  }

  // Trunk, or for young growth a few thin stems from one root.
  const tip = habit ? 17.6 : 19, ys = detail === 0 ? [-0.6, 0, 0.35, 1, 2.5, 5, 8, 11, 14, 16.4, tip] : detail === 1 ? [-0.6, 0.3, 4, 9, 14, tip] : [-0.6, 6, 14, tip], sides = detail === 0 ? 12 : detail === 1 ? 6 : 4;
  wood.tube(ys.map((y) => axis(y)), ys.map((y) => rad(Math.max(0, y))), sides, 1, bark);
  if (habit) for (let i = 1; i < habit.stems; i++) {
    const a = r() * 6.28, top = H * 0.72, w = 1.5;
    wood.tube(ys.filter((y) => y < top).map((y) => { const k = Math.min(1, Math.max(0, y) / top); return axis(y).add(V(Math.cos(a) * w * Math.sqrt(k), 0, Math.sin(a) * w * Math.sqrt(k))); }), ys.filter((y) => y < top).map((y) => rad(Math.max(0, y)) * 0.7 * (1 - 0.6 * y / top)), sides >> 1, 1, bark);
  }
  if (detail < 2) limbs.forEach((l, i) => {
    // From farther out only the heaviest limbs still show.
    if (detail === 1 && (l.r < 0.03 || i % 2)) return;
    wood.root.copy(l.pts[0]!); wood.turn = (i * 0.618) % 1;
    const n = l.pts.length;
    wood.tube(l.pts, l.pts.map((_, k) => lerp(l.r, 0.006, k / (n - 1))), l.r > 0.03 && detail === 0 ? 5 : 3, 1, () => twig);
  });
  if (pine && detail === 0 && seed < 200) for (let i = 0; i < 12; i++) { // dead snags under the crown
    const y = H * lerp(0.16, 0.56, r()), a = r() * 6.28, L = lerp(0.3, 1.6, r()), root = axis(y);
    wood.root.copy(root); wood.turn = r();
    wood.tube([root, root.clone().add(V(Math.cos(a) * L, (r() - 0.5) * L * 0.5, Math.sin(a) * L))], [0.020, 0.005], 3, 1, () => [0.62, 0.55, 0.50]);
  }
  const cards = detail === 0 ? sprays : detail === 1 ? thin(sprays, spruce || pine || habit!.shell ? 2 : 3, spruce ? 1.22 : pine || habit!.shell ? 1.32 : 1.55) : thin(sprays, spruce ? 5 : 6, spruce ? 1.5 : 1.7);
  foliage(leaves, cards, crown, detail, seed);
  return { wood: wood.build(), leaves: leaves.build() };
}

export type Bush = 'hazel' | 'maples' | 'rowan' | 'cherry' | 'dark' | 'birch' | 'linden' | 'pine' | 'bramble' | 'spruce' | 'willow' | 'lilac' | 'garden' | 'apple' | 'conifer' | 'fir';
/** `fork`: height of a single trunk below the stems. `core` as for trees; those are leafy all over. */
interface BushHabit { fork?: number; core?: number; H: number; R: number; look: Look[]; stems: number; splay: number; sprays: number; size: number; belly: number; open: number; foot: number; droop: number; tint: RGB; wood: RGB; dark: number }
/** Height and half width in metres of what each kind is built as. */
export const BUSHES: Record<Bush, BushHabit> = {
  hazel: { H: 3.6, R: 1.6, look: ['hazel'], stems: 7, splay: 0.6, sprays: 60, size: 1.05, belly: 0.6, open: 0.6, foot: 0.4, droop: 0.4, tint: [0.96, 1, 0.95], wood: [0.62, 0.58, 0.54], dark: 0.34 },
  maples: { H: 5.2, R: 1.5, look: ['maple'], stems: 3, splay: 0.3, sprays: 62, size: 1.15, belly: 0.55, open: 0.4, foot: 0.8, droop: 0.4, tint: [1, 1, 1], wood: [0.58, 0.56, 0.52], dark: 0.34 },
  rowan: { H: 4.4, R: 1.3, look: ['rowan', 'rowan', 'hazel'], stems: 4, splay: 0.35, sprays: 46, size: 1.1, belly: 0.6, open: 0.4, foot: 0.7, droop: 0.5, tint: [0.98, 1, 1], wood: [0.66, 0.64, 0.6], dark: 0.36 },
  cherry: { H: 4.0, R: 1.5, look: ['cherry', 'cherry', 'hazel'], stems: 5, splay: 0.5, sprays: 54, size: 1.1, belly: 0.5, open: 0.55, foot: 0.4, droop: 0.5, tint: [1, 1.02, 0.96], wood: [0.5, 0.42, 0.38], dark: 0.32 },
  dark: { H: 2.3, R: 1.4, look: ['alder', 'hazel', 'hazel'], stems: 6, splay: 0.7, sprays: 48, size: 0.9, belly: 0.45, open: 0.8, foot: 0.15, droop: 0.3, tint: [0.92, 0.96, 0.94], wood: [0.5, 0.46, 0.42], dark: 0.32 },
  birch: { H: 6.8, R: 1.35, look: ['birch'], stems: 2, splay: 0.12, sprays: 60, size: 1.25, belly: 0.4, open: 0.45, foot: 1.2, droop: 1.2, tint: [1, 1.02, 0.96], wood: [2.0, 2.0, 2.0], dark: 0.42 },
  linden: { H: 7.6, R: 1.9, look: ['hazel', 'maple', 'hazel'], stems: 3, splay: 0.22, sprays: 86, size: 1.4, belly: 0.45, open: 0.45, foot: 0.9, droop: 0.4, tint: [0.95, 1, 0.96], wood: [0.58, 0.56, 0.52], dark: 0.32 },
  pine: { H: 5.4, R: 1.35, look: ['pine'], stems: 1, splay: 0, sprays: 66, size: 1.0, belly: 0.2, open: 0.85, foot: 0.5, droop: -0.5, tint: [1.06, 1.06, 1], wood: [0.9, 0.7, 0.5], dark: 0.32 },
  bramble: { H: 1.05, R: 1.1, look: ['hazel', 'cherry', 'maple'], stems: 0, splay: 0, sprays: 26, size: 0.66, belly: 0.25, open: 0.95, foot: 0.05, droop: 0.6, tint: [0.96, 1, 0.98], wood: [0.5, 0.45, 0.4], dark: 0.4 },
  spruce: { H: 5.0, R: 1.35, look: ['spruce'], stems: 1, splay: 0, sprays: 0, size: 0, belly: 0, open: 0, foot: 0.25, droop: -0.2, tint: [1, 1, 1], wood: [0.5, 0.42, 0.36], dark: 0.26 },
  // Only on the long loop: thickets, hedges left to themselves, and gardens.
  willow: { H: 4.0, R: 1.7, look: ['cherry', 'cherry', 'hazel'], stems: 7, splay: 0.55, sprays: 78, size: 1.25, belly: 0.5, open: 0.85, foot: 0.1, droop: 0.35, tint: [1.28, 1.22, 1.0], wood: [0.6, 0.58, 0.45], dark: 0.42, core: 0.36 },
  lilac: { H: 3.2, R: 1.5, look: ['hazel', 'alder', 'hazel'], stems: 7, splay: 0.5, sprays: 84, size: 1.0, belly: 0.55, open: 0.85, foot: 0.12, droop: 0.2, tint: [0.92, 1.02, 0.95], wood: [0.6, 0.55, 0.5], dark: 0.36, core: 0.36 },
  garden: { H: 1.5, R: 0.9, look: ['hazel', 'cherry', 'maple'], stems: 5, splay: 0.6, sprays: 52, size: 0.62, belly: 0.42, open: 0.92, foot: 0.05, droop: 0.2, tint: [1.02, 1.04, 0.95], wood: [0.6, 0.55, 0.5], dark: 0.38, core: 0.4 },
  apple: { H: 4.4, R: 2.0, look: ['hazel', 'cherry', 'alder'], stems: 5, splay: 0.62, sprays: 104, size: 1.0, belly: 0.42, open: 0.7, foot: 1.25, droop: 0.45, tint: [1.0, 1.0, 0.9], wood: [0.62, 0.55, 0.5], dark: 0.4, fork: 1.15, core: 0.3 },
  conifer: { H: 2.4, R: 0.9, look: ['spruce'], stems: 1, splay: 0, sprays: 0, size: 0, belly: 0, open: 0, foot: 0.1, droop: -0.3, tint: [1.34, 1.3, 1.02], wood: [0.6, 0.48, 0.38], dark: 0.4, core: 0.42 },
  fir: { H: 6.4, R: 2.1, look: ['spruce'], stems: 1, splay: 0, sprays: 0, size: 0, belly: 0, open: 0, foot: 0.12, droop: -0.3, tint: [1.08, 1.12, 1.1], wood: [0.6, 0.48, 0.38], dark: 0.36, core: 0.44 },
};

/** Bushes and saplings: one mesh, with stems taken from the bark patch in the corner of branches.png. */
export function growBush(kind: Bush, seed: number, detail: Detail): THREE.BufferGeometry {
  const b = BUSHES[kind], r = rng(seed), m = new Mesher(), sprays: Spray[] = [], tubes: { pts: THREE.Vector3[]; r: number[] }[] = [];
  const stems = Array.from({ length: Math.max(1, b.stems) }, (_, i) => {
    const a = i * 2.39996 + r(), w = b.R * b.splay * lerp(0.6, 1.1, r()), top = b.H * lerp(0.74, 0.97, r()), bow = (r() - 0.5) * 0.8;
    const pts = [b.fork ? V(0, b.fork, 0) : V(Math.cos(a) * w * 0.12, -0.3, Math.sin(a) * w * 0.12), V(Math.cos(a) * w * 0.4, b.fork ? lerp(b.fork, top, 0.4) : top * 0.45, Math.sin(a) * w * 0.4), V(Math.cos(a + bow) * w, top, Math.sin(a + bow) * w)];
    if (b.stems) tubes.push({ pts, r: [0.012 + 0.0055 * b.H, 0.009 + 0.003 * b.H, 0.005] });
    return { a, top, on: (y: number) => { const k = clamp(y / top, 0, 1); return k < 0.45 ? pts[0]!.clone().lerp(pts[1]!, k / 0.45).setY(y) : pts[1]!.clone().lerp(pts[2]!, (k - 0.45) / 0.55).setY(y); } };
  });
  const needles = kind === 'conifer' || kind === 'fir', wide = (y: number) => kind === 'spruce' || needles ? b.R * Math.pow(clamp(1 - (y - b.foot) / (b.H - b.foot), 0, 1), 0.85) + 0.08 : b.R * profile(clamp((y - b.foot) / (b.H - b.foot), 0, 1), b.belly, b.open);
  if (kind === 'spruce') {
    for (let y = b.foot, ring = 0; y < b.H * 0.93; ring++) {
      const t = y / b.H;
      for (let i = 0; i < 5; i++) {
        const a = ring * 2.4 + i * 1.2566 + (r() - 0.5) * 0.5, L = wide(y) * lerp(0.75, 1.2, r()), slope = lerp(-0.1, 0.7, t) + (r() - 0.5) * 0.15, tone = lerp(0.84, 1.14, r());
        sprays.push({ at: V(0, y, 0), dir: aim(a, slope), size: Math.max(0.4, L * 1.15), tone, look: i % 2 ? 'curtain' : 'spruce', roll: i % 2 ? -1.57 + (r() - 0.5) * 0.7 : (r() - 0.5) });
      }
      y += lerp(0.36, 0.22, t);
    }
    for (let i = 0; i < 2; i++) sprays.push({ at: V(0, b.H * 0.84, 0), dir: V(0.03, 1, 0), size: 0.9, tone: 1.05, look: 'spruce', roll: i * 1.57 });
  }
  // A young pine or spruce in a meadow: so many short twigs that no stem shows, all of them pointing up a little.
  if (needles) for (let i = 0, n = kind === 'fir' ? 230 : 96; i < n; i++) {
    const t = Math.pow((i + r()) / n, 1.25), y = lerp(b.foot, b.H * 0.86, t), a = i * 2.39996 + (r() - 0.5) * 0.6, out = wide(y) * 0.42 * r();
    sprays.push({ at: V(Math.cos(a) * out, y, Math.sin(a) * out), dir: aim(a, lerp(0.12, 1.15, t * t) + (r() - 0.5) * 0.3), size: Math.max(0.42, wide(y) * lerp(0.8, 1.1, r()) - out), tone: lerp(0.82, 1.18, r()), look: 'spruce', roll: (i % 3) * 1.05 + (r() - 0.5) * 0.7 });
  }
  if (needles) for (let i = 0; i < 3; i++) sprays.unshift({ at: V(0, b.H * 0.8, 0), dir: V(0.02, 1, 0), size: kind === 'fir' ? 1.2 : 0.5, tone: 1.08, look: 'spruce', roll: i * 1.05 });
  for (let i = 0; i < b.sprays; i++) {
    const s = stems[i % stems.length]!, y = lerp(b.foot, b.H * 0.93, (i + r()) / b.sprays), a = i * 2.39996 + (r() - 0.5) * 1.1, look = b.look[Math.floor(r() * b.look.length)]!;
    const size = b.size * lerp(0.7, 1.2, r()), at = s.on(Math.min(y, s.top)), room = Math.max(0.05, wide(y) * lerp(0.35, 1.05, Math.sqrt(r())) - size * 0.6), slope = lerp(0.05, 1.1, (y / b.H) ** 2) + (r() - 0.4) * 0.7 - b.droop * 0.2, dir = aim(a, slope);
    const from = at.clone(); at.x = at.x * 0.6 + Math.cos(a) * room; at.z = at.z * 0.6 + Math.sin(a) * room; at.y = Math.max(0.12, y);
    if (b.stems && i % 3 === 0 && room > 0.15) { from.y = Math.max(0.1, at.y - room * 0.8); tubes.push({ pts: [from, at.clone().addScaledVector(dir, size * 0.3)], r: [0.008, 0.004] }); }
    sprays.push({ at, dir, size, tone: lerp(0.84, 1.14, r()), look, roll: (r() - 0.5) * 2.6, face: r() < (b.core ? 0.45 : 0.2) });
  }
  if (b.fork) tubes.unshift({ pts: [V(0, -0.25, 0), V(0.04, b.fork * 0.5, 0), V(0, b.fork + 0.05, 0)], r: [0.15, 0.115, 0.1] });
  const bare = b.stems + (b.fork ? 1 : 0);
  if (detail < 2) tubes.forEach((t, i) => {
    if (detail === 1 && i >= bare) return;
    const from = m.count;
    if (i >= bare) { m.root.copy(t.pts[0]!); m.turn = (i * 0.618) % 1; } else { m.root.set(0, 0, 0); m.turn = -1; }
    m.tube(t.pts, t.r, i < bare && detail === 0 ? 5 : 3, 1, () => b.wood);
    for (let k = from; k < m.count; k++) { m.uv[k * 2] = (2010 + (m.uv[k * 2]! % 1) * 32) / 2048; m.uv[k * 2 + 1] = 1 - (6 + ((m.uv[k * 2 + 1]! * 40) % 32)) / 2048; }
  });
  if (b.core) {
    m.core((y) => ({ c: V(0, y, 0), r: wide(y) * b.core! }), lerp(b.foot, b.H, b.fork ? 0.12 : 0), lerp(b.foot, b.H, 0.4 + b.core * 0.6), 0.16);
    sprays.push(...weave(sprays.splice(0), filling(Math.round(b.sprays * 0.4), b.size * 1.6, b.foot, b.H, (y) => V(0, y, 0), wide, r)));
  }
  const cards = detail === 0 ? sprays : detail === 1 ? thin(sprays, b.core ? 2 : 3, b.core ? 1.3 : 1.5) : thin(sprays, 6, 1.9);
  foliage(m, cards, { droop: b.droop, axis: (y) => V(0, y, 0), wide: (y) => wide(y) * 1.1, foot: b.foot, top: b.H, dark: b.dark, tint: b.tint }, detail, seed);
  return m.build();
}
