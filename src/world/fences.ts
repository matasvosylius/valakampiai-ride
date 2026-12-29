/** The pieces that yards and roadsides are made of: lengths of fence, gates, hedges, and single conifers and bushes. */
import { Buf, Frame, box, hex, seeded, tube, type P2, type RGB } from './buildings';
import { MAP, inValakampiai } from '../maps';
import { rings, type Run } from './hedges';
import type { FenceKind } from './house-facts';
import { growBush, type Bush, type Detail } from './treegen';
import { noise } from './understorey';

export type V3 = [number, number, number];
/** leaf: the closed skin of a hedge. cards: sprigs standing out from it. foliage: whole plants with the leaves of the forest. */
export type Mat = 'foliage' | 'leaf' | 'cards' | 'plain' | 'timber' | 'stone' | 'wire' | 'pavers';
export const CONC = hex('#96938c'), GREEN = hex('#24452f'), GRAPHITE = hex('#2c2f32'), GALV = hex('#9da1a3'), RAW = hex('#a08a6c', 1.5), BROWN = hex('#6f4a30', 1.6);
export interface Look { wire: RGB; wood: RGB; stone: RGB; board: RGB; high: number }
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Lumpy closed skin around an upright axis; `radius` by height 0..1. */
export function hull(b: Buf, o: V3, radius: (t: number) => number, high: number, sides: number, rows: number, c: RGB, rnd: () => number, rough = 0.14, stretch = 1): void {
  const i0 = b.pos.length / 3, P: V3[] = [];
  const wob = Array.from({ length: (rows + 1) * sides }, () => 1 + (rnd() - 0.5) * 2 * rough);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) { const t = j / rows, a = (i / sides) * Math.PI * 2, r = Math.max(0.01, radius(t)) * wob[j * sides + (i % sides)]!; P.push([o[0] + Math.cos(a) * r, o[1] + t * high, o[2] + Math.sin(a) * r]); }
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
    const t = j / rows, a = (i / sides) * Math.PI * 2, r0 = radius(Math.max(0, t - 0.08)), r1 = radius(Math.min(1, t + 0.08)), s = (r0 - r1) / (0.16 * high), l = Math.hypot(1, s);
    b.vert(P[j * (sides + 1) + i]!, [Math.cos(a) / l, s / l, Math.sin(a) / l], (i / sides) * radius(0.4) * 6, t * high * stretch, mul(c, 0.6 + 0.4 * Math.min(1, t * 2.2)));
    if (j && i) { const k = i0 + j * (sides + 1) + i, m = k - sides - 1; b.idx.push(m - 1, k, m, m - 1, k - 1, k); }
  }
}

/** One sprig standing out from a bush. `lift` tips it upward; `cell` is the picture. */
export function card(b: Buf, p: V3, out: V3, lift: number, w: number, h: number, cell: number, c: RGB, rnd: () => number): void {
  const l = Math.hypot(...out) || 1, n: V3 = [out[0] / l, out[1] / l, out[2] / l], a = Math.atan2(n[2], n[0]) + (rnd() - 0.5) * 1.5, tilt = lift + (rnd() - 0.5) * 0.5;
  const up: V3 = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)], side: V3 = [-Math.sin(a), (rnd() - 0.5) * 0.5, Math.cos(a)], u0 = (cell + 0.02) / 4, u1 = (cell + 0.98) / 4, flip = rnd() < 0.5;
  const at = (s: number, t: number): V3 => [p[0] + side[0] * w * s + up[0] * h * t, p[1] + side[1] * w * s + up[1] * h * t, p[2] + side[2] * w * s + up[2] * h * t];
  b.poly([at(-0.5, -0.45), at(0.5, -0.45), at(0.5, 0.55), at(-0.5, 0.55)], n, flip ? [[u1, 0], [u0, 0], [u0, 1], [u1, 1]] : [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [mul(c, 0.8), mul(c, 0.8), mul(c, 1.1), mul(c, 1.1)]);
}

/** A thuja or another garden conifer: a pointed skin with sprigs all over. `o` is its foot, `wide` its radius, `lush` how many sprigs it gets. */
export function cone(buf: (m: Mat) => Buf, o: V3, high: number, wide: number, dark: number, lush: number, near: boolean, rnd: () => number): void {
  const top = 0.62, c: RGB = [dark * (0.9 + rnd() * 0.2), dark * (0.95 + rnd() * 0.1), dark * 0.85], base = -0.05;
  hull(buf('leaf'), [o[0], o[1] + base, o[2]], (t) => wide * 0.86 * Math.min(1, 0.62 + t * 2.6) * Math.pow(1 - t, top), high * 0.96, near ? 8 : 6, near ? 6 : 4, c, rnd, 0.09, 0.45);
  for (let k = 0, m = Math.round(high * wide * 60 * lush); k < m; k++) {
    const t = Math.pow(rnd(), 1.25) * 0.97, a = rnd() * 6.28, r = wide * Math.min(1, 0.62 + t * 2.6) * Math.pow(1 - t, top) * (0.86 + rnd() * 0.2), s = 0.2 + rnd() * 0.12;
    card(buf('cards'), [o[0] + Math.cos(a) * r, o[1] + base + t * high, o[2] + Math.sin(a) * r], [Math.cos(a), 0.35, Math.sin(a)], 1.3, s, s * 1.25, 0, mul(c, (0.8 + 0.5 * t) * (0.85 + rnd() * 0.3)), rnd);
  }
}

/** An old thuja in a garden, as wide as a room: an egg of leaves with lumps in it, green down to the grass and blunt on top. */
export function broadThuja(buf: (m: Mat) => Buf, o: V3, high: number, wide: number, rnd: () => number): void {
  const olive = 0.78 + rnd() * 0.2, c: RGB = [olive, olive * 0.98, olive * 0.62], p1 = rnd() * 6.28, p2 = rnd() * 6.28;
  const r = (t: number) => (wide / 2) * (t < 0.3 ? 0.7 + t : Math.sqrt(Math.max(0, 1 - ((t - 0.3) / 0.7) ** 2.3))), lump = (a: number, t: number) => 0.93 + 0.09 * Math.sin(a * 3 + p1 + t * 7) + 0.06 * Math.sin(a * 7 + p2 - t * 13);
  hull(buf('leaf'), [o[0], o[1] - 0.05, o[2]], (t) => r(t) * 0.84, high * 0.96, 11, 9, mul(c, 0.6), rnd, 0.1, 0.45);
  for (let k = 0, m = Math.min(2600, Math.round(high * wide * 34)); k < m; k++) {
    const t = Math.pow(rnd(), 1.1) * 0.99, a = rnd() * 6.28, q = r(t) * lump(a, t) * (0.9 + rnd() * 0.16), s = 0.3 + rnd() * 0.24;
    card(buf('cards'), [o[0] + Math.cos(a) * q, o[1] + t * high, o[2] + Math.sin(a) * q], [Math.cos(a), 0.3, Math.sin(a)], 1.25, s, s * 1.5, 0, mul(c, (0.62 + 0.55 * t) * (0.72 + rnd() * 0.45) * lump(a, t)), rnd);
  }
}

/** An old thuja that nobody has trimmed for forty years: a few pale stems from one foot, and high above the grass a loose crown whose sprays hang. */
export function oldThuja(buf: (m: Mat) => Buf, o: V3, high: number, wide: number, rnd: () => number): void {
  const stems = 2 + Math.floor(rnd() * 3), from = high * (0.13 + rnd() * 0.07), turn = rnd() * 6.28, olive = 0.8 + rnd() * 0.25;
  for (let i = 0; i < stems; i++) {
    const a = turn + (i / stems) * 6.28 + rnd() * 0.7, d = wide * (0.16 + rnd() * 0.1), tall = high * (i ? 0.72 + rnd() * 0.2 : 0.97), dx = Math.cos(a), dz = Math.sin(a), grey = 0.85 + rnd() * 0.25;
    const on = (t: number): V3 => [o[0] + dx * (0.12 + d * Math.sqrt(t)), o[1] - 0.15 + t * tall, o[2] + dz * (0.12 + d * Math.sqrt(t))];
    tube(buf('plain'), [0, 0.12, 0.35, 0.65, 0.96].map(on), [0.13, 0.1, 0.085, 0.06, 0.015], 7, mul(hex('#8b8172'), grey));
    // The crown of this stem: broadest a third of the way up, then drawn out to a ragged point. A dark core inside, slimmer than the sprays reach.
    const r = (t: number) => wide * 0.38 * Math.min(1, 0.5 + t * 1.9) * Math.pow(Math.max(0, 1 - t), 0.85), long = tall - from;
    hull(buf('leaf'), [on(0.4)[0], o[1] + from + long * 0.1, on(0.4)[2]], (t) => r(0.1 + t * 0.78) * 0.5 * (1 - t * 0.55), long * 0.78, 7, 8, [olive * 0.2, olive * 0.23, olive * 0.14], rnd, 0.3, 0.5);
    for (let k = 0, m = Math.round(long * wide * 24); k < m; k++) {
      const t = Math.pow(rnd(), 1.1), b = rnd() * 6.28, deep = Math.sqrt(rnd()), q = r(t) * (0.35 + 0.75 * deep) * (0.85 + 0.3 * Math.sin(b * 3 + i + t * 9)), [x, , z] = on(Math.min(0.96, (from + t * long) / tall)), size = (0.3 + rnd() * 0.26) * (1 - 0.35 * t), c = olive * (0.3 + 0.4 * deep * deep + rnd() * 0.2);
      card(buf('cards'), [x + Math.cos(b) * q, o[1] + from + t * long, z + Math.sin(b) * q], [Math.cos(b), 0.25, Math.sin(b)], t > 0.86 ? 0.9 : -0.35 + rnd() * 0.9, size, size * 1.5, 0, [c, c * 1.06, c * 0.6], rnd);
    }
  }
}

const grown = new Map<string, Record<'pos' | 'nor' | 'uv' | 'col' | 'idx', ArrayLike<number>>>();
/** Sets a plant of treegen.ts into a mesh, `wide` times as broad and `tall` times as high as it is grown. */
export function plant(b: Buf, kind: Bush, seed: number, detail: Detail, o: V3, wide: number, tall: number, turn: number, c: RGB): void {
  const key = `${kind} ${seed} ${detail}`;
  let g = grown.get(key);
  if (!g) { const s = growBush(kind, seed, detail), a = (n: string) => s.getAttribute(n).array; grown.set(key, (g = { pos: a('position'), nor: a('normal'), uv: a('uv'), col: a('color'), idx: s.index!.array })); }
  const { pos, nor, uv, col, idx } = g, base = b.pos.length / 3, co = Math.cos(turn), si = Math.sin(turn);
  for (let i = 0, k = 0; i < pos.length; i += 3, k += 2) {
    const x = pos[i]! * wide, z = pos[i + 2]! * wide, p = nor[i]!, q = nor[i + 2]!;
    b.vert([o[0] + x * co - z * si, o[1] + pos[i + 1]! * tall, o[2] + x * si + z * co], [p * co - q * si, nor[i + 1]!, p * si + q * co], uv[k]!, uv[k + 1]!, [col[i]! * c[0], col[i + 1]! * c[1], col[i + 2]! * c[2]]);
  }
  for (let i = 0; i < idx.length; i += 3) b.idx.push(base + idx[i]!, base + idx[i + 1]!, base + idx[i + 2]!);
}
/** On the long loop garden plants are grown like those of the forest. */
export const GROWN = inValakampiai(false, true);

/** Rounded bush or, without a `foot`, a crown: a dark core wrapped in `cards` sprigs. kind: 1 pine, 2 broad leaves, 3 pale or flowering. */
export function shrub(buf: (m: Mat) => Buf, o: V3, y: number, rx: number, ry: number, kind: 1 | 2 | 3, c: RGB, cards: number, rnd: () => number, foot = true, inside = foot ? 1.05 : 1.1): void {
  if (GROWN && kind !== 1 && foot) return plant(buf('foliage'), rnd() < 0.75 ? 'garden' : 'lilac', 5, cards > 120 ? 0 : 1, [o[0], o[1] + y - 0.03, o[2]], rx / 0.95, ry / 1.55, rnd() * 6.28, [1.5 * c[0], 1.4 * c[1], 1.2 * c[2]]);
  hull(buf('leaf'), [o[0], o[1] + y + (foot ? -0.1 : ry * 0.22), o[2]], (t) => rx * (foot ? 0.82 : 0.5) * Math.sqrt(Math.max(0, 1 - (foot ? t : t * 2 - 1) ** 2)), ry * (foot ? 0.86 : 1.25), 7, 4, mul(c, kind === 1 ? 0.65 : inside), rnd, foot ? 0.14 : 0.24);
  for (let k = 0; k < cards; k++) {
    const v = foot ? rnd() * 0.98 : rnd() * 1.9 - 0.92, a = rnd() * 6.28, q = Math.sqrt(1 - v * v), s = (kind === 1 ? 0.42 : foot ? 0.36 : 0.33) + rnd() * 0.16, d: V3 = [Math.cos(a) * q, Math.max(0.12, v), Math.sin(a) * q], m = foot ? 0.84 + rnd() * 0.2 : 0.55 + rnd() * 0.5;
    card(buf('cards'), [o[0] + Math.cos(a) * q * rx * m, o[1] + y + (foot ? v * ry : ry * 0.85 + v * ry) * m, o[2] + Math.sin(a) * q * rx * m], d, kind === 1 ? 0.7 : 0.25 + rnd() * 0.6, s, s, kind, mul(c, (0.7 + 0.4 * Math.max(0, v)) * (0.8 + rnd() * 0.4)), rnd);
  }
}

/** An old apple tree: a short stem that forks at `y` metres into a crown of five clumps, `r` metres wide each way. */
export function fruitTree(buf: (m: Mat) => Buf, at: P2, o: V3, heightAt: (e: number, n: number) => number, y: number, r: number, lush: number, rnd: () => number): void {
  if (GROWN) { const g = 0.95 + rnd() * 0.35; return plant(buf('foliage'), 'apple', rnd() < 0.5 ? 7 : 8, lush > 0.7 ? 0 : 1, o, (r / 2) * (0.95 + rnd() * 0.15), (y + r * 1.75) / 4.5, rnd() * 6.28, [g * (0.9 + rnd() * 0.2), g, g * 0.72]); }
  const bark = hex('#5d5148');
  tube(buf('plain'), [[o[0], o[1] - 0.2, o[2]], [o[0] + 0.05, o[1] + 0.7, o[2]], [o[0], o[1] + y, o[2] + 0.06]], [0.13, 0.1, 0.09], 7, bark);
  for (let j = 0; j < 5; j++) {
    const a = (j / 5) * 6.28 + rnd(), d = r * (0.45 + rnd() * 0.25), e = at[0] + Math.cos(a) * d, n = at[1] - Math.sin(a) * d, up = y + 0.35 + rnd() * 0.7, low = heightAt(e, n);
    tube(buf('plain'), [[o[0], o[1] + y - 0.05, o[2]], [o[0] + Math.cos(a) * d * 0.5, o[1] + y + 0.25, o[2] + Math.sin(a) * d * 0.5], [e, o[1] + up + 0.3, -n]], [0.07, 0.05, 0.02], 5, bark);
    shrub(buf, [e, low, -n], up - 0.35 + (o[1] - low), r * 0.58, r * 0.45, 2, [0.85, 0.95, 0.62], 90 * lush, rnd, false);
  }
}

/** `len` metres of clipped green wall. */
export function hedge(buf: (m: Mat) => Buf, f: Frame, len: number, high: number, half: number, tone: number, rnd: () => number, ends = ''): void {
  const N = Math.max(1, Math.round(len / 0.33)), V = 5, b = buf('leaf');
  const ring = (c: number) => { const o = f.p((c / N) * len, 0, 0); return Array.from({ length: V * 2 + 3 }, (_, m): P2 => { const j = seeded(Math.floor(o[0] * 9 + 0.0137) * 7 + Math.floor(o[2] * 9 + 0.0137) * 3 + m * 31)() * 0.09, up = m <= V ? m / V : m === V + 1 ? 1 : (2 * V + 2 - m) / V; return m <= V ? [half + j - up * 0.05, up * high] : m === V + 1 ? [0, high + j] : [-half - j + up * 0.05, up * high]; }); };
  let A = ring(0);
  for (let c = 0; c < N; c++) {
    const u0 = (c / N) * len, u1 = ((c + 1) / N) * len, B = ring(c + 1);
    for (let m = 0; m + 1 < A.length; m++) {
      const [w0, v0] = A[m]!, [w1, v1] = A[m + 1]!, [w2, v2] = B[m + 1]!, [w3, v3] = B[m]!, l = Math.hypot(v1 - v0, w0 - w1) || 1, t = tone * 1.15 * (0.62 + 0.38 * Math.min(1, v0 / 0.8));
      b.poly([f.p(u0, v0 - 0.05, w0), f.p(u1, v3 - 0.05, w3), f.p(u1, v2 - 0.05, w2), f.p(u0, v1 - 0.05, w1)], [(f.w[0] * (v1 - v0)) / l, (w0 - w1) / l, (f.w[2] * (v1 - v0)) / l], [[u0, v0 - w0], [u1, v3 - w3], [u1, v2 - w2], [u0, v1 - w1]], [t, t, t * 0.9]);
    }
    for (let k = 0; k < 7; k++) { const s = rnd() < 0.5 ? 1 : -1, v = Math.pow(rnd(), 0.6) * high, w = k < 4 ? (rnd() * 2 - 1) * half : s * half, y = k < 4 ? high : v, q = tone * (0.75 + rnd() * 0.45); card(buf('cards'), f.p(u0 + rnd() * (u1 - u0), y - 0.03, w), [f.w[0] * s * (k < 4 ? 0.2 : 1), k < 4 ? 1 : 0.3, f.w[2] * s * (k < 4 ? 0.2 : 1)], 0.9, 0.2, 0.2, 2, [q, q, q * 0.85], rnd); }
    if ((c === 0 && ends.includes('l')) || (c === N - 1 && ends.includes('r'))) { const r = !(c === 0 && ends.includes('l')), E = r ? B : A, u = r ? u1 : 0, pts = E.map(([w, v]) => f.p(u, v - 0.05, w)), n: V3 = r ? f.u : [-f.u[0], 0, -f.u[2]]; b.poly(r ? pts : pts.reverse(), n, (E === B ? E : [...E].reverse()).map(([w, v]): P2 => [w, v]), [tone, tone, tone * 0.9]); }
    A = B;
  }
}

/** Half of the outline of a hedge cut across, from its foot to the middle of its top: share of its half width, share of its height, and the way the skin looks there. */
const CUT: [number, number, number, number][] = [[1, 0, 1, 0], [1, 0.25, 1, 0.02], [0.99, 0.5, 1, 0.04], [0.97, 0.74, 1, 0.08], [0.93, 0.92, 0.9, 0.4], [0.76, 0.985, 0.4, 0.9], [0.36, 1, 0.1, 1]];
/** One that has grown tall ends in many rounded heads. */
const TALL: typeof CUT = [[0.92, 0, 1, 0], [1, 0.16, 1, 0.02], [1, 0.34, 1, 0.03], [0.97, 0.52, 1, 0.06], [0.9, 0.7, 1, 0.14], [0.76, 0.85, 0.85, 0.5], [0.46, 0.96, 0.45, 0.88]];

/** A clipped green wall. Trimmers are only human: it bulges a little and its top is not quite level. From 2.3 m on nobody trims the top, and one sees where one thuja ends and the next begins. */
export function clipped(buf: (m: Mat) => Buf, run: Run, high: number, wide: number, heightAt: (e: number, n: number) => number, rnd: () => number): void {
  const tall = high >= 2.3, cut = tall ? TALL : CUT, all = [...cut, [0, tall ? 1 : 1.005, 0, 1] as const, ...[...cut].reverse().map(([w, v, x, y]) => [-w, v, -x, y] as const)], many = all.length, half = wide / 2;
  const b = buf('leaf'), cards = buf('cards'), rough = tall ? 0.09 * Math.min(3, high / 2.3) : 0.05, list = rings(run, tall ? 0.3 : 0.34), first = b.pos.length / 3;
  const thuja = tall || seeded(Math.round(high * 100 + wide * 1000))() < 0.5, tone = (tall ? 0.62 : thuja ? 0.8 : 0.95) * (MAP.wild ? 0.78 : 1);
  const ring = list.map(({ p, d, wide: slant, u }) => {
    const at = (run.from + u) / 0.92, dent = tall ? 1 - Math.pow(Math.abs(Math.sin(at * Math.PI)), 0.6) : 0, y = heightAt(p[0], p[1]);
    const up = high * (1 - 0.09 * dent) + (noise(p[0] * (tall ? 1.1 : 0.45), p[1] * (tall ? 1.1 : 0.45) + 60) - 0.5) * (tall ? 0.16 * high : 0.1);
    return all.map(([w, v]): V3 => {
      const side = Math.sign(w), out = w * half * slant * (1 - 0.2 * dent) + side * rough * ((noise(p[0] * 0.9 + side * 31, p[1] * 0.9 + v * high * 1.2) - 0.5) * 2 + noise(p[0] * 3.1 + v * 9, p[1] * 3.1 + side * 17) - 0.5);
      return [p[0] + d[1] * out, y + (v ? v * up : -0.2), -p[1] + d[0] * out];
    });
  });
  const shade = (p: V3, v: number): RGB => { const t = tone * 1.12 * (0.6 + 0.4 * Math.min(1, (v * high) / 0.8)) * (tall ? 0.6 + 0.8 * noise(p[0] * 1.3 + v, p[2] * 1.3 + v * high * 1.5) : 0.78 + 0.44 * noise(p[0] * 0.6 + v, p[2] * 0.6 + v * high * 0.7)), y = noise(p[0] * 0.21 + 80, p[2] * 0.21); return [t * (0.9 + 0.22 * y), t, t * (0.92 - 0.2 * y)]; };
  ring.forEach((pts, i) => {
    const { d, u } = list[i]!, far = run.from + u;
    // The picture of the leaves lies a little askew, and never the same way twice.
    pts.forEach((p, m) => { const [w, v, x, y] = all[m]!, l = Math.hypot(x, y); b.vert(p, [(d[1] * x) / l, y / l, (d[0] * x) / l], far + 0.5 * noise(far * 0.31, v * 2), v * high - w * half + 0.9 * noise(far * 0.23 + 9, 0), shade(p, v)); });
    if (i) for (let m = 0, a = first + (i - 1) * many, c = a + many; m + 1 < many; m++) b.idx.push(a + m, c + m, c + m + 1, a + m, c + m + 1, a + m + 1);
    if (i) for (let k = 0, n = Math.min(14, Math.round((2 * high + wide) * 1.45)); k < n; k++) {
      const m = Math.min(many - 1, 1 + Math.floor(rnd() * (many - 2))), [, v, x, y] = all[m]!, p = pts[m]!, q = ring[i - 1]![m + (rnd() < 0.5 ? 1 : -1)]!, t = rnd(), s = (thuja ? 0.24 : 0.19) + rnd() * 0.06;
      card(cards, [p[0] + (q[0] - p[0]) * t, Math.max(p[1] + (q[1] - p[1]) * t, heightAt(p[0], -p[2]) + 0.06) - 0.03, p[2] + (q[2] - p[2]) * t], [d[1] * x, 0.25 + y, d[0] * x], thuja ? 1.2 : 0.9, s, s * (thuja ? 1.25 : 1), thuja ? 0 : 2, mul(shade(p, v), 0.8 + rnd() * 0.4), rnd);
    }
  });
  const end = (i: number, s: 1 | -1) => { const { d } = list[i]!, pts = ring[i]!, uv = all.map(([w, v]): P2 => [w * half, v * high]), cols = pts.map((p, m) => shade(p, all[m]![1])); b.poly(s > 0 ? [...pts].reverse() : pts, [d[0] * s, 0, -d[1] * s], s > 0 ? uv.reverse() : uv, s > 0 ? cols.reverse() : cols); };
  if (!run.before) end(0, -1);
  if (!run.after) end(list.length - 1, 1);
}

/** A straight piece of a hedge as a run. */
const along = (f: Frame, len: number, first: boolean, last: boolean): Run => {
  const at = (u: number): P2 => { const p = f.p(u, 0, 0); return [p[0], -p[2]]; };
  return { line: [at(0), at(len)], from: 0, ...(!first && { before: at(-1) }), ...(!last && { after: at(len + 1) }) };
};

/** One length of fence, its post at the left end and, when it is the last, at the right one too. Frame: along, up, outward. */
export function panel(buf: (m: Mat) => Buf, f: Frame, len: number, kind: FenceKind, look: Look, rnd: () => number, first: boolean, last: boolean): void {
  const ends = last ? [0, len] : [0], plain = buf('plain'), timber = buf('timber');
  if (kind === 'hedge' && GROWN) return clipped(buf, along(f, len, first, last), look.high + 0.15, 0.8, (e, n) => f.o[1] + (f.u[1] * ((e - f.o[0]) * f.u[0] - (n + f.o[2]) * f.u[2])) / (f.u[0] ** 2 + f.u[2] ** 2), rnd);
  if (kind === 'hedge') return hedge(buf, f, len, look.high + 0.15, 0.4, 0.95, rnd, (first ? 'l' : '') + (last ? 'r' : ''));
  if (kind === 'mesh' || kind === 'pillars') {
    const wall = kind === 'pillars', y0 = wall ? 0.42 : 0.2, y1 = wall ? 1.72 : look.high, t = wall ? 0.1 : 0.06;
    box(buf('stone'), f, 0, len, -0.45, y0, -t, t, wall ? mul(look.stone, 0.92) : mul(CONC, 0.9 + rnd() * 0.15), 'dlr');
    if (wall) for (let k = 0, h = (y1 - y0 - 0.06) / 7; k < 7; k++) for (const [w, d] of [[0.018, 1], [-0.004, -1]] as const) lath(plain, f, 0.05, len - 0.05, y0 + 0.06 + k * h, y0 + 0.06 + (k + 1) * h - 0.05, w, mul(look.board, 0.92 + rnd() * 0.16), d, 0);
    else buf('wire').poly([f.p(0, y0 + 0.04, 0), f.p(len, y0 + 0.04, 0), f.p(len, y1, 0), f.p(0, y1, 0)], f.w, [[0, 0], [len, 0], [len, y1 - y0], [0, y1 - y0]], look.wire);
    for (const u of ends) {
      if (wall) { box(buf('stone'), f, u - 0.19, u + 0.19, -0.45, 1.86, -0.19, 0.19, look.stone, 'd'); box(plain, f, u - 0.23, u + 0.23, 1.86, 1.93, -0.23, 0.23, mul(CONC, 0.8), ''); }
      else box(plain, f, u - 0.025, u + 0.025, 0, y1 + 0.05, -0.03, 0.03, look.wire, 'd');
    }
    return;
  }
  for (const u of ends) box(plain, f, u - 0.035, u + 0.035, -0.4, (kind === 'screen' ? 1.95 : look.high) + 0.02, -0.09, -0.02, kind === 'timber' ? hex('#4b3a2c') : GRAPHITE, 'd');
  if (kind === 'timber') {
    for (const v of [0.35, look.high - 0.25]) box(timber, f, 0, len, v, v + 0.07, -0.02, 0.015, mul(look.wood, 0.8), 'lr');
    const n = Math.round(len / 0.135);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len, c = mul(look.wood, 0.85 + rnd() * 0.3), top = look.high + (rnd() - 0.5) * 0.02; for (const [w, d] of [[0.04, 1], [0.014, -1]] as const) lath(timber, f, u - 0.045, u + 0.045, 0.1, top, w, c, d, k * 0.31); }
  } else if (kind === 'slats') {
    const n = 11, h = (look.high - 0.08) / n;
    for (let k = 0; k < n; k++) for (const [w, d] of [[0.02, 1], [-0.005, -1]] as const) lath(plain, f, 0.02, len - 0.02, 0.08 + k * h, 0.08 + (k + 1) * h - 0.022, w, mul(GRAPHITE, 0.95 + rnd() * 0.2), d, 0);
  } else if (kind === 'screen') {
    for (const v of [0.3, 1.6]) box(plain, f, 0, len, v, v + 0.05, -0.03, 0.0, GRAPHITE, 'lr');
    const n = Math.round(len / 0.085);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len, c = mul(RAW, 0.8 + rnd() * 0.35); for (const [w, d] of [[0.03, 1], [0.002, -1]] as const) lath(timber, f, u - 0.028, u + 0.028, 0.05, 1.95, w, c, d, k * 0.17); }
  } else {
    for (const v of [0.18, look.high - 0.14]) box(plain, f, 0, len, v, v + 0.035, -0.02, 0.02, GRAPHITE, 'lr');
    const n = Math.round(len / 0.125);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; for (const [w, d] of [[0.009, 1], [-0.009, -1]] as const) lath(plain, f, u - 0.009, u + 0.009, 0.08, look.high, w, GRAPHITE, d, 0); }
  }
}

/** Flat board seen from one side: `d` is +1 for the outward face, -1 for the inward one. */
export function lath(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w: number, c: RGB, d: 1 | -1, grain: number): void {
  const p = [f.p(u0, v0, w), f.p(u1, v0, w), f.p(u1, v1, w), f.p(u0, v1, w)], uv: P2[] = [[grain, v0], [grain + u1 - u0, v0], [grain + u1 - u0, v1], [grain, v1]], cols = [mul(c, 0.7), mul(c, 0.7), c, c];
  if (d > 0) b.poly(p, f.w, uv, cols); else b.poly(p.reverse(), [-f.w[0], -f.w[1], -f.w[2]], uv.reverse(), cols.reverse());
}

/** Gate leaf across `len`, in the manner of the fence beside it, `w` metres in front of the fence line. */
export function gate(buf: (m: Mat) => Buf, f: Frame, len: number, kind: FenceKind, look: Look, w: number): void {
  const plain = buf('plain'), g = f.at(0, 0, w), high = kind === 'pillars' ? 1.7 : look.high, c = kind === 'timber' ? hex('#4b3a2c') : kind === 'mesh' || kind === 'hedge' ? look.wire : GRAPHITE;
  const bar = (u0: number, u1: number, v0: number, v1: number) => box(plain, g, u0, u1, v0, v1, -0.025, 0.025, c, '');
  bar(0.06, len - 0.06, 0.08, 0.14); bar(0.06, len - 0.06, high - 0.06, high); bar(0.06, 0.12, 0.14, high - 0.06); bar(len - 0.12, len - 0.06, 0.14, high - 0.06);
  if (w === 0) for (const u of [0, len]) box(plain, f, u - 0.05, u + 0.05, -0.3, high + 0.08, -0.05, 0.05, c, 'd');
  if (kind === 'timber' || kind === 'screen') { const n = Math.max(3, Math.round((len - 0.24) / 0.135)); for (let k = 0; k < n; k++) { const u = 0.12 + ((k + 0.5) / n) * (len - 0.24); for (const d of [1, -1] as const) lath(buf('timber'), g, u - 0.045, u + 0.045, 0.14, high - 0.06, d * 0.01, kind === 'screen' ? RAW : look.wood, d, k * 0.3); } }
  else if (kind === 'slats') { const n = 9, h = (high - 0.2) / n; for (let k = 0; k < n; k++) for (const d of [1, -1] as const) lath(plain, g, 0.12, len - 0.12, 0.14 + k * h, 0.14 + (k + 1) * h - 0.025, d * 0.01, GRAPHITE, d, 0); }
  else { const n = Math.round(len / 0.125); for (let k = 1; k < n; k++) for (const d of [1, -1] as const) lath(plain, g, (k / n) * len - 0.009, (k / n) * len + 0.009, 0.14, high - 0.06, d * 0.009, c, d, 0); }
}
