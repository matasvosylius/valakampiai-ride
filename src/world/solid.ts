/** Shapes for riders and bikes: tubes and distance fields turned into meshes, the paints they wear, and the buckets that collect them. */
import * as THREE from 'three';
import { PI, RIGHT, SIDE, V, X, clamp, lerp, type V3 } from './skeleton';

// ───────────────────────────────────────────────────────────── distance fields

export type Field = (x: number, y: number, z: number) => number;
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Cross-section of a limb or tube. Radii: o towards +side, i towards -side, a towards +front, b towards -front. */
export interface Station { p: V3; o: number; i?: number; a: number; b?: number; roll?: number }
export const st = (p: V3, o: number, a: number, i = o, b = a, roll = 0): Station => ({ p, o, a, i, b, roll });

/** A smooth tube through stations. `front` is side × direction of travel. */
export class Loft {
  private c: Float64Array; private t: Float64Array; private l: Float64Array; private n: Float64Array; private r: Float64Array;
  readonly length: number;
  /** Arc-length position (0..1) of every station. */
  readonly at: number[] = [];
  s = 0; u = 0; v = 0; w = 0; ro = 0; rf = 0;

  constructor(stations: Station[], readonly m = 22, side: V3 = X, transport = false, private power = 2) {
    const dense: number[][] = [], sub = 10, k = stations.length;
    const val = (q: Station) => [q.p.x, q.p.y, q.p.z, q.o, q.i ?? q.o, q.a, q.b ?? q.a, q.roll ?? 0];
    for (let j = 0; j < k - 1; j++) {
      const p1 = val(stations[j]!), p2 = val(stations[j + 1]!);
      const p0 = j > 0 ? val(stations[j - 1]!) : p1.map((v, e) => 2 * v - p2[e]!), p3 = j < k - 2 ? val(stations[j + 2]!) : p2.map((v, e) => 2 * v - p1[e]!);
      // Non-uniform knots, so uneven spacing does not make the curve overshoot.
      const gap = (a: number[], b: number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)));
      const d0 = gap(p0, p1), d1 = gap(p1, p2), d2 = gap(p2, p3);
      for (let i = 0; i < sub || (j === k - 2 && i === sub); i++) {
        const f = i / sub, f2 = f * f, f3 = f2 * f;
        dense.push(p1.map((v1, e) => {
          const v0 = p0[e]!, v2 = p2[e]!, v3 = p3[e]!;
          const m1 = (v1 - v0) / d0 * d1 - (v2 - v0) / (d0 + d1) * d1 + (v2 - v1), m2 = (v2 - v1) - (v3 - v1) / (d1 + d2) * d1 + (v3 - v2) / d2 * d1;
          return (2 * v1 - 2 * v2 + m1 + m2) * f3 + (-3 * v1 + 3 * v2 - 2 * m1 - m2) * f2 + m1 * f + v1;
        }));
      }
    }
    const cum = [0];
    for (let i = 1; i < dense.length; i++) { const a = dense[i - 1]!, b = dense[i]!; cum.push(cum[i - 1]! + Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)); }
    this.length = cum[cum.length - 1]!;
    for (let j = 0; j < k; j++) this.at.push(cum[Math.min(dense.length - 1, j * sub)]! / this.length);
    const M = m + 1;
    this.c = new Float64Array(M * 3); this.t = new Float64Array(M * 3); this.l = new Float64Array(M * 3); this.n = new Float64Array(M * 3); this.r = new Float64Array(M * 4);
    const roll = new Float64Array(M);
    for (let i = 0, j = 0; i < M; i++) {
      const want = (i / m) * this.length;
      while (j < dense.length - 2 && cum[j + 1]! < want) j++;
      const f = clamp((want - cum[j]!) / Math.max(1e-9, cum[j + 1]! - cum[j]!), 0, 1), a = dense[j]!, b = dense[j + 1]!;
      for (let e = 0; e < 3; e++) this.c[i * 3 + e] = lerp(a[e]!, b[e]!, f);
      for (let e = 0; e < 4; e++) this.r[i * 4 + e] = Math.max(1e-4, lerp(a[3 + e]!, b[3 + e]!, f));
      roll[i] = lerp(a[7]!, b[7]!, f);
    }
    const T = V(0, 0, 0), L = side.clone(), N = V(0, 0, 0);
    for (let i = 0; i < M; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(m, i + 1) * 3;
      T.set(this.c[b]! - this.c[a]!, this.c[b + 1]! - this.c[a + 1]!, this.c[b + 2]! - this.c[a + 2]!).normalize();
      if (!transport) L.copy(side);
      L.addScaledVector(T, -L.dot(T)).normalize();
      N.crossVectors(L, T);
      const c = Math.cos(roll[i]!), s = Math.sin(roll[i]!);
      T.toArray(this.t, i * 3);
      for (let e = 0; e < 3; e++) {
        const le = L.getComponent(e), ne = N.getComponent(e);
        this.l[i * 3 + e] = le * c + ne * s;
        this.n[i * 3 + e] = ne * c - le * s;
      }
    }
  }

  /** Arc-length position (0..1) of the first place along the centre line for which `test` holds. */
  where(test: (c: V3) => boolean): number {
    for (let i = 0; i <= 200; i++) if (test(this.frame(i / 200).c)) return i / 200;
    return 1;
  }

  /** Closest point on the centre line; fills s, u (side), v (front), w (past the end) and the radii there. */
  locate(x: number, y: number, z: number) {
    const { c, m } = this;
    let best = 1e9, bi = 0, bf = 0;
    for (let i = 0; i < m; i++) {
      const j = i * 3, ax = c[j]!, ay = c[j + 1]!, az = c[j + 2]!, bx = c[j + 3]! - ax, by = c[j + 4]! - ay, bz = c[j + 5]! - az;
      const px = x - ax, py = y - ay, pz = z - az;
      const raw = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), f = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const dx = px - bx * f, dy = py - by * f, dz = pz - bz * f, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; bi = i; bf = f; }
    }
    const j = bi * 3, k = j + 3, g = 1 - bf, { l, n, t, r } = this;
    const dx = x - (c[j]! * g + c[k]! * bf), dy = y - (c[j + 1]! * g + c[k + 1]! * bf), dz = z - (c[j + 2]! * g + c[k + 2]! * bf);
    this.s = (bi + bf) / m;
    this.u = dx * (l[j]! * g + l[k]! * bf) + dy * (l[j + 1]! * g + l[k + 1]! * bf) + dz * (l[j + 2]! * g + l[k + 2]! * bf);
    this.v = dx * (n[j]! * g + n[k]! * bf) + dy * (n[j + 1]! * g + n[k + 1]! * bf) + dz * (n[j + 2]! * g + n[k + 2]! * bf);
    this.w = (bi === 0 && bf === 0) || (bi === m - 1 && bf === 1) ? dx * (t[j]! * g + t[k]! * bf) + dy * (t[j + 1]! * g + t[k + 1]! * bf) + dz * (t[j + 2]! * g + t[k + 2]! * bf) : 0;
    const ri = bi * 4 + (this.u > 0 ? 0 : 1), rj = bi * 4 + (this.v > 0 ? 2 : 3);
    this.ro = r[ri]! * g + r[ri + 4]! * bf;
    this.rf = r[rj]! * g + r[rj + 4]! * bf;
  }

  /** Distance measured outwards from the centre line. */
  sd(x: number, y: number, z: number, grow = 0): number {
    this.locate(x, y, z);
    const a = this.ro + grow, b = this.rf + grow, d = Math.hypot(this.u, this.v, this.w);
    if (d < 1e-6) return -Math.min(a, b);
    const u = Math.abs(this.u) / a, v = Math.abs(this.v) / b, w = this.w / ((a + b) / 2), p = this.power;
    const k = p === 2 ? Math.sqrt(u * u + v * v + w * w) : Math.sqrt(Math.pow(Math.pow(u, p) + Math.pow(v, p), 2 / p) + w * w);
    return d * (1 - 1 / k);
  }

  /** Centre, side, front and travel directions and radii at arc position s. */
  frame(s: number) {
    const f = clamp(s, 0, 1) * this.m, i = Math.min(this.m - 1, Math.floor(f)), g = f - i;
    const pick = (a: Float64Array) => V(lerp(a[i * 3]!, a[i * 3 + 3]!, g), lerp(a[i * 3 + 1]!, a[i * 3 + 4]!, g), lerp(a[i * 3 + 2]!, a[i * 3 + 5]!, g));
    const r = [0, 1, 2, 3].map((e) => lerp(this.r[i * 4 + e]!, this.r[i * 4 + 4 + e]!, g)) as [number, number, number, number];
    return { c: pick(this.c), l: pick(this.l).normalize(), n: pick(this.n).normalize(), t: pick(this.t).normalize(), r, p: this.power };
  }
}

/** Ellipsoid with radii along the axes of q. */
export function ellipsoid(c: V3, rx: number, ry: number, rz: number, q = new THREE.Quaternion()): Field {
  const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements;
  return (x, y, z) => {
    const dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const u = (dx * e[0]! + dy * e[1]! + dz * e[2]!), v = (dx * e[4]! + dy * e[5]! + dz * e[6]!), w = (dx * e[8]! + dy * e[9]! + dz * e[10]!);
    const k0 = Math.hypot(u / rx, v / ry, w / rz), k1 = Math.hypot(u / (rx * rx), v / (ry * ry), w / (rz * rz));
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
}

/** Capsule whose radius goes from ra to rb. */
export function cone(a: V3, b: V3, ra: number, rb: number): Field {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - a.x, py = y - a.y, pz = z - a.z, yy = px * bx + py * by + pz * bz, zz = yy - l2;
    const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy, x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
  };
}

/** Folds a right-side field onto both sides, with a soft crease in the middle. */
export const both = (f: Field, soft = 0.008): Field => (x, y, z) => f(Math.sqrt(x * x + soft * soft), y, z);

export const gradient = (f: Field, x: number, y: number, z: number, e: number, out: V3) =>
  out.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).multiplyScalar(0.5 / e);

// ───────────────────────────────────────────────────────────── meshes

export interface Mesh { p: number[]; i: number[]; n?: number[] }

export function settle(f: Field, p: number[], from = 0, steps = 3) {
  const g = V(0, 0, 0);
  for (let k = from; k < p.length; k += 3) {
    for (let s = 0; s < steps; s++) {
      const x = p[k]!, y = p[k + 1]!, z = p[k + 2]!, d = f(x, y, z);
      if (Math.abs(d) < 5e-5) break;
      gradient(f, x, y, z, 6e-4, g);
      const step = clamp(d / Math.max(0.35, g.lengthSq()), -0.006, 0.006);
      p[k] = x - g.x * step; p[k + 1] = y - g.y * step; p[k + 2] = z - g.z * step;
    }
  }
}

/** Mesh of a field's surface (surface nets). With `mirror` the field must be symmetric and only half is evaluated. */
export function skinOf(f: Field, lo: V3, hi: V3, h: number, mirror = false): Mesh {
  if (mirror) lo = V(-hi.x, lo.y, lo.z);
  let nx = Math.ceil((hi.x - lo.x) / h);
  if (mirror) { nx += nx & 1; lo.x = (-nx / 2) * h; }
  const ny = Math.ceil((hi.y - lo.y) / h), nz = Math.ceil((hi.z - lo.z) / h), sx = nx + 1, sy = ny + 1, sz = nz + 1;
  const g = new Float32Array(sx * sy * sz), id = (i: number, j: number, k: number) => i + sx * (j + sy * k);
  const first = mirror ? nx / 2 : 0, S = 4;
  // Blocks that lie well clear of the surface are filled from one sample.
  for (let k0 = 0; k0 < sz; k0 += S) for (let j0 = 0; j0 < sy; j0 += S) for (let i0 = first; i0 < sx; i0 += S) {
    const c = (S - 1) / 2, mid = f(lo.x + (i0 + c) * h, lo.y + (j0 + c) * h, lo.z + (k0 + c) * h), far = Math.abs(mid) > S * h * 2;
    for (let k = k0; k < Math.min(sz, k0 + S); k++) for (let j = j0; j < Math.min(sy, j0 + S); j++) for (let i = i0; i < Math.min(sx, i0 + S); i++) {
      const v = far ? mid : f(lo.x + i * h, lo.y + j * h, lo.z + k * h);
      g[id(i, j, k)] = v;
      if (mirror) g[id(nx - i, j, k)] = v;
    }
  }
  const p: number[] = [], idx: number[] = [], cell = new Int32Array(nx * ny * nz).fill(-1), cid = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let x = 0, y = 0, z = 0, n = 0;
    const edge = (a: number, b: number, c: number, axis: number) => {
      const va = g[id(i + a, j + b, k + c)]!, vb = g[id(i + a + (axis === 0 ? 1 : 0), j + b + (axis === 1 ? 1 : 0), k + c + (axis === 2 ? 1 : 0))]!;
      if (va < 0 === vb < 0) return;
      const t = va / (va - vb);
      x += a + (axis === 0 ? t : 0); y += b + (axis === 1 ? t : 0); z += c + (axis === 2 ? t : 0); n++;
    };
    for (let q = 0; q < 4; q++) { const a = q & 1, b = q >> 1; edge(0, a, b, 0); edge(a, 0, b, 1); edge(a, b, 0, 2); }
    if (!n) continue;
    cell[cid(i, j, k)] = p.length / 3;
    p.push(lo.x + (i + x / n) * h, lo.y + (j + y / n) * h, lo.z + (k + z / n) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const v = g[id(i, j, k)]! < 0;
    if (v !== g[id(i + 1, j, k)]! < 0) quad(cell[cid(i, j - 1, k - 1)]!, cell[cid(i, j, k - 1)]!, cell[cid(i, j, k)]!, cell[cid(i, j - 1, k)]!, !v);
    if (v !== g[id(i, j + 1, k)]! < 0) quad(cell[cid(i - 1, j, k - 1)]!, cell[cid(i - 1, j, k)]!, cell[cid(i, j, k)]!, cell[cid(i, j, k - 1)]!, !v);
    if (v !== g[id(i, j, k + 1)]! < 0) quad(cell[cid(i - 1, j - 1, k)]!, cell[cid(i, j - 1, k)]!, cell[cid(i, j, k)]!, cell[cid(i - 1, j, k)]!, !v);
  }
  settle(f, p);
  return { p, i: idx };
}

/** Splits a mesh along keep = 0. Returns both halves; with `rim` the kept half gets a folded edge that thick. */
export function cut(mesh: Mesh, keep: Field, f?: Field, rim = 0): [Mesh, Mesh] {
  const p = mesh.p.slice(), val: number[] = [], made = new Map<string, number>(), a: number[] = [], b: number[] = [], edges: [number, number][] = [];
  for (let k = 0; k < p.length; k += 3) val.push(keep(p[k]!, p[k + 1]!, p[k + 2]!));
  const old = p.length;
  const split = (i: number, j: number) => {
    const key = i < j ? `${i}_${j}` : `${j}_${i}`;
    let v = made.get(key);
    if (v === undefined) {
      const t = clamp(val[i]! / (val[i]! - val[j]!), 0.001, 0.999);
      v = p.length / 3;
      for (let e = 0; e < 3; e++) p.push(lerp(p[i * 3 + e]!, p[j * 3 + e]!, t));
      made.set(key, v);
    }
    return v;
  };
  for (let k = 0; k < mesh.i.length; k += 3) {
    const t = [mesh.i[k]!, mesh.i[k + 1]!, mesh.i[k + 2]!], s = t.map((q) => val[q]! >= 0), n = s.filter(Boolean).length;
    if (n === 3) { a.push(...t); continue; }
    if (n === 0) { b.push(...t); continue; }
    const lone = s.findIndex((q) => q === (n === 1)), i = t[lone]!, j = t[(lone + 1) % 3]!, l = t[(lone + 2) % 3]!, x = split(i, j), y = split(i, l);
    (n === 1 ? a : b).push(i, x, y);
    (n === 1 ? b : a).push(x, j, l, x, l, y);
    edges.push(n === 1 ? [x, y] : [y, x]);
  }
  if (f) settle(f, p, old, 2);
  const pack = (idx: number[]): Mesh => {
    const map = new Map<number, number>(), q: number[] = [];
    return { p: q, i: idx.map((v) => { let w = map.get(v); if (w === undefined) { w = q.length / 3; map.set(v, w); q.push(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!); } return w; }) };
  };
  if (rim && f) {
    const g = V(0, 0, 0), inner = new Map<number, number>();
    const sink = (v: number) => {
      let w = inner.get(v);
      if (w === undefined) {
        w = p.length / 3;
        inner.set(v, w);
        gradient(f, p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!, 1e-3, g).normalize();
        p.push(p[v * 3]! - g.x * rim, p[v * 3 + 1]! - g.y * rim, p[v * 3 + 2]! - g.z * rim);
      }
      return w;
    };
    for (const [x, y] of edges) a.push(y, x, sink(x), y, sink(x), sink(y));
  }
  return [pack(a), pack(b)];
}

export interface TubeOptions { segs?: number; rings?: number | number[]; from?: number; to?: number; capA?: number; capB?: number; grow?: number; onto?: Field; reach?: number; wave?: (s: number) => number }

/** Rings along a loft. Caps are rounded ends of the given length; `onto` pushes the rings out to a blended field. */
export function tube(loft: Loft, o: TubeOptions = {}): Mesh {
  const segs = o.segs ?? 12, from = o.from ?? 0, to = o.to ?? 1, grow = o.grow ?? 0;
  const list = Array.isArray(o.rings) ? o.rings : Array.from({ length: (o.rings ?? 8) + 1 }, (_, i) => lerp(from, to, i / (o.rings as number ?? 8)));
  const rows: { s: number; k: number; w: number }[] = list.map((s) => ({ s, k: 1, w: 0 }));
  const bends = segs > 10 ? [0.5, 1.0, PI / 2] : [0.8, PI / 2];
  if (o.capA) for (const b of bends) rows.unshift({ s: list[0]!, k: Math.cos(b), w: -o.capA * Math.sin(b) });
  if (o.capB) for (const b of bends) rows.push({ s: list[list.length - 1]!, k: Math.cos(b), w: o.capB * Math.sin(b) });
  const p: number[] = [], idx: number[] = [], d = V(0, 0, 0), c = V(0, 0, 0);
  const start: number[] = [];
  for (const row of rows) {
    const q = loft.frame(row.s), wave = o.wave ? o.wave(row.s) : 0;
    start.push(p.length / 3);
    c.copy(q.c).addScaledVector(q.t, row.w);
    if (row.k < 1e-6) { p.push(c.x, c.y, c.z); continue; }
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * 2 * PI, cs = Math.cos(a), sn = Math.sin(a), ra = q.r[cs > 0 ? 0 : 1] + grow + wave, rb = q.r[sn > 0 ? 2 : 3] + grow + wave;
      const e = 2 / q.p, u = Math.sign(cs) * Math.pow(Math.abs(cs), e) * ra * row.k, v = Math.sign(sn) * Math.pow(Math.abs(sn), e) * rb * row.k;
      d.set(0, 0, 0).addScaledVector(q.l, u).addScaledVector(q.n, v);
      let r = d.length();
      const most = r + (o.reach ?? 1);
      d.divideScalar(r || 1);
      if (o.onto) for (let n = 0; n < 14; n++) { const e2 = o.onto(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r) - grow; r = clamp(r - e2 * 0.85, 0.001, most); if (Math.abs(e2) < 4e-5) break; }
      p.push(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
    }
  }
  const size = (r: number) => (start[r + 1] ?? p.length / 3) - start[r]!;
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs, A = start[r]!, C = start[r + 1]!;
    if (size(r) === 1) idx.push(A, C + i, C + j);
    else if (size(r + 1) === 1) idx.push(A + i, C, A + j);
    else idx.push(A + i, C + i, C + j, A + i, C + j, A + j);
  }
  return { p, i: idx };
}

/** The skin of a field that is the same left and right, between two heights and two depths and out to `wide`: its right half, open at the edges of the box. For joints that no single tube describes. */
export function net(f: Field, [y0, y1]: [number, number], [z0, z1]: [number, number], wide: number, step: number): Mesh {
  // The first layer of corners lies left of the middle, so the first row of points falls on it.
  const nx = Math.ceil(wide / step) + 2, ny = Math.ceil((y1 - y0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, X0 = -step / 2, sy = (y1 - y0) / (ny - 1), sz = (z1 - z0) / (nz - 1);
  const at = (i: number, j: number, k: number) => (i * ny + j) * nz + k, v = new Float64Array(nx * ny * nz), id = new Map<number, number>();
  for (let i = 1; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
    const d = v[at(i, j, k)] = f(X0 + i * step, y0 + j * sy, z0 + k * sz);
    // Far from the skin the next few corners lie on the same side of it.
    if (Math.abs(d) > 2.5 * step) for (let n = Math.floor((0.5 * Math.abs(d)) / sz); n > 0 && k < nz - 1; n--) v[at(i, j, ++k)] = d * 0.5;
  }
  for (let q = 0; q < ny * nz; q++) v[q] = v[q + ny * nz]!;
  const p: number[] = [], idx: number[] = [], g = V(0, 0, 0);
  /** The point of a cell: the middle of where its edges cross the skin, then drawn onto it. */
  const point = (i: number, j: number, k: number) => {
    const c = at(i, j, k), known = id.get(c);
    if (known !== undefined) return known;
    let x = 0, y = 0, z = 0, n = 0;
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, a = e & 1, b = (e >> 1) & 1, o = axis === 0 ? [0, a, b] : axis === 1 ? [a, 0, b] : [a, b, 0], d = [0, 0, 0]; d[axis] = 1;
      const va = v[at(i + o[0]!, j + o[1]!, k + o[2]!)]!, vb = v[at(i + o[0]! + d[0]!, j + o[1]! + d[1]!, k + o[2]! + d[2]!)]!;
      if (va < 0 === vb < 0) continue;
      const s = va / (va - vb); x += o[0]! + d[0]! * s; y += o[1]! + d[1]! * s; z += o[2]! + d[2]! * s; n++;
    }
    const q = V(i ? X0 + (i + x / n) * step : 0, y0 + (j + y / n) * sy, z0 + (k + z / n) * sz);
    gradient(f, q.x, q.y, q.z, 5e-4, g);
    if (!i) g.x = 0;
    const l = g.lengthSq();
    for (let m = 0; m < 2 && l > 0.05; m++) q.addScaledVector(g, -clamp(f(q.x, q.y, q.z), -step / 2, step / 2) / l);
    id.set(c, p.length / 3); p.push(q.x, q.y, q.z);
    return p.length / 3 - 1;
  };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const a = v[at(i, j, k)]! < 0;
    const quad = (out: boolean, q: number[]) => { if (out) idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!); else idx.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!); };
    if (a !== v[at(i + 1, j, k)]! < 0) quad(a, [point(i, j - 1, k - 1), point(i, j, k - 1), point(i, j, k), point(i, j - 1, k)]);
    if (a !== v[at(i, j + 1, k)]! < 0) quad(a, [point(i - 1, j, k - 1), point(i - 1, j, k), point(i, j, k), point(i, j, k - 1)]);
    if (a !== v[at(i, j, k + 1)]! < 0) quad(a, [point(i - 1, j - 1, k), point(i, j - 1, k), point(i, j, k), point(i - 1, j, k)]);
  }
  return { p, i: idx };
}

/** A profile of [x, radius] points spun around the x axis. Runs clockwise, x to the right, radius up. */
export function spin(profile: [number, number][], segs = 24, at = V(0, 0, 0)): Mesh {
  const p: number[] = [], idx: number[] = [], n = profile.length;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * 2 * PI, c = Math.cos(a), s = Math.sin(a), k = i * n, l = ((i + 1) % segs) * n;
    for (const [x, r] of profile) p.push(at.x + x, at.y + r * c, at.z + r * s);
    for (let j = 0; j < n - 1; j++) {
      if (profile[j]![1] > 1e-6) idx.push(k + j, l + j, l + j + 1);
      if (profile[j + 1]![1] > 1e-6) idx.push(k + j, l + j + 1, k + j + 1);
    }
  }
  return { p, i: idx };
}

/** Flat plate from a forward/up outline, standing across the bike from x0 to x1. */
export function plate(outline: [number, number][], holes: [number, number][][], x0: number, x1: number, at = V(0, 0, 0)): Mesh {
  const ring = (r: [number, number][], ccw: boolean) => { const v = r.map(([f, y]) => new THREE.Vector2(f, y)); return THREE.ShapeUtils.isClockWise(v) === ccw ? v.reverse() : v; };
  const o = ring(outline, true), hs = holes.map((h) => ring(h, false)), all = [...o, ...hs.flat()], tris = THREE.ShapeUtils.triangulateShape(o, hs);
  const p: number[] = [], n: number[] = [], idx: number[] = [];
  const put = (v: THREE.Vector2, x: number, nx: number, nf: number, ny: number) => { p.push(at.x + x, at.y + v.y, at.z - v.x); n.push(nx, ny, -nf); return p.length / 3 - 1; };
  const back = all.map((v) => put(v, x0, -1, 0, 0)), front = all.map((v) => put(v, x1, 1, 0, 0));
  for (const [a, b, c] of tris as [number, number, number][]) { idx.push(front[a]!, front[b]!, front[c]!, back[a]!, back[c]!, back[b]!); }
  for (const r of [o, ...hs]) for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nf = (b.y - a.y) / l, ny = -(b.x - a.x) / l;
    const q = [put(a, x0, 0, nf, ny), put(b, x0, 0, nf, ny), put(b, x1, 0, nf, ny), put(a, x1, 0, nf, ny)];
    idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  }
  return { p, i: idx, n };
}

/** A mesh moved into place, and one changed over from right to left. */
export const moved = (m: Mesh, by: THREE.Matrix4): Mesh => { const n = new THREE.Matrix3().getNormalMatrix(by), a = V(0, 0, 0), nor = normals(m); return { i: m.i, p: m.p.flatMap((_, k) => (k % 3 ? [] : a.fromArray(m.p, k).applyMatrix4(by).toArray())), n: nor.flatMap((_, k) => (k % 3 ? [] : a.fromArray(nor, k).applyMatrix3(n).normalize().toArray())) }; };
export const flipped = (m: Mesh): Mesh => { const x = (a: number[]) => a.map((v, k) => (k % 3 ? v : -v)); return { p: x(m.p), n: x(normals(m)), i: m.i.flatMap((_, k) => (k % 3 ? [] : [m.i[k]!, m.i[k + 2]!, m.i[k + 1]!])) }; };
export const circle = (r: number, n: number, f = 0, y = 0): [number, number][] => Array.from({ length: n }, (_, i) => [f + r * Math.cos((i / n) * 2 * PI), y + r * Math.sin((i / n) * 2 * PI)]);
export const cogRadius = (t: number) => 0.0127 / (2 * Math.sin(PI / t));
export function toothed(t: number): [number, number][] {
  const r = cogRadius(t), out: [number, number][] = [];
  for (let i = 0; i < t; i++) for (const [d, e] of [[0, -0.0022], [0.5, 0.0038]] as const) { const a = ((i + d) / t) * 2 * PI; out.push([(r + e) * Math.cos(a), (r + e) * Math.sin(a)]); }
  return out;
}

/** Rounded box from a three.js geometry, or any other indexed geometry. */
export function from(g: THREE.BufferGeometry, m: THREE.Matrix4): Mesh {
  g.applyMatrix4(m);
  const n = g.getAttribute('position').count, i = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, k) => k);
  return { p: Array.from(g.getAttribute('position').array), n: Array.from(g.getAttribute('normal').array), i };
}
export const place = (p: V3, q = new THREE.Quaternion(), s = 1) => new THREE.Matrix4().compose(p, q, V(s, s, s));

export function normals(mesh: Mesh): number[] {
  if (mesh.n) return mesh.n;
  const { p, i } = mesh, n = new Array<number>(p.length).fill(0);
  for (let k = 0; k < i.length; k += 3) {
    const a = i[k]! * 3, b = i[k + 1]! * 3, c = i[k + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { n[q]! += x; n[q + 1]! += y; n[q + 2]! += z; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!) || 1; n[k]! /= l; n[k + 1]! /= l; n[k + 2]! /= l; }
  return (mesh.n = n);
}

export const fieldNormals = (mesh: Mesh, f: Field, e = 0.003): Mesh => {
  const n: number[] = [], g = V(0, 0, 0);
  for (let k = 0; k < mesh.p.length; k += 3) { gradient(f, mesh.p[k]!, mesh.p[k + 1]!, mesh.p[k + 2]!, e, g).normalize(); n.push(g.x, g.y, g.z); }
  mesh.n = n;
  return mesh;
};

// ───────────────────────────────────────────────────────────── paint

/** colour, roughness, metalness, clear coat, glow */
export const PAINTS = {
  frame: [0x16304a, 0.36, 0.45, 1, 0],
  frameLight: [0xd9d2c2, 0.4, 0.05, 1, 0],
  carbon: [0x151618, 0.5, 0.0, 0.14, 0],
  rim: [0x0f1012, 0.58, 0, 0.12, 0],
  satin: [0x1c1d1f, 0.55, 0.1, 0, 0],
  rubber: [0x161616, 0.86, 0, 0, 0],
  tread: [0x181818, 0.93, 0, 0, 0],
  tan: [0x9a6b3c, 0.8, 0, 0, 0],
  tape: [0x141415, 0.74, 0, 0, 0],
  saddle: [0x18181a, 0.6, 0, 0, 0],
  steel: [0xb9babb, 0.3, 1, 0, 0],
  alloy: [0x75777a, 0.42, 1, 0, 0],
  dark: [0x3a3b3d, 0.4, 0.9, 0, 0],
  chain: [0x8d8a84, 0.38, 1, 0, 0],
  bottle: [0xdcdcd6, 0.38, 0, 0, 0],
  bottleTop: [0x20262e, 0.5, 0, 0, 0],
  light: [0x5a0402, 0.25, 0, 1, 1],
  shoe: [0xe6e4de, 0.42, 0, 0.25, 0],
  sole: [0x1a1a1b, 0.5, 0, 0, 0],
  glove: [0x1f2329, 0.9, 0, 0, 0],
  glovePalm: [0x111214, 0.8, 0, 0, 0],
  helmet: [0xe4e2dc, 0.34, 0, 0.7, 0],
  foam: [0x141414, 0.95, 0, 0, 0],
  strap: [0x1b1b1d, 0.85, 0, 0, 0],
  hair: [0x2b1c12, 0.62, 0, 0, 0],
  lens: [0x2a1c16, 0.06, 0.75, 1, 0],
  glasses: [0x141416, 0.35, 0, 0.5, 0],
  watch: [0xe8e8e5, 0.5, 0, 0.1, 0],
  screen: [0x101214, 0.15, 0, 0.6, 0],
  /** Post and clamps, which may differ from the frame. */
  mast: [0x151618, 0.5, 0.0, 0.14, 0],
  /** Second colours: the front of a frame, a mark on its head tube, the fork, parts of the rims, and the sides of a helmet. */
  frame2: [0x16304a, 0.34, 0.1, 1, 0],
  flash: [0xe8e8e6, 0.34, 0, 1, 0],
  fork: [0x16304a, 0.36, 0.3, 1, 0],
  rim2: [0x0f1012, 0.4, 0.55, 0.3, 0],
  helmet2: [0xe4e2dc, 0.3, 0, 0.8, 0],
} satisfies Record<string, [number, number, number, number, number]>;
export type Paint = keyof typeof PAINTS;
/** What a second colour is for those who have only one. */
export const SAME_AS: Partial<Record<Paint, Paint>> = { frame2: 'frame', flash: 'frame2', fork: 'frame', rim2: 'rim', helmet2: 'helmet' };
/** The rider's own: a white frame with everything else on it black, smoke grey bottles, white helmet, straps and shoes. */
export const OWN: Partial<Record<Paint, readonly [number, number, number, number, number]>> = {
  frame: [0xe6e7e6, 0.3, 0, 1, 0], tan: [0x151515, 0.86, 0, 0, 0], rim: [0x232120, 0.42, 0, 0.35, 0], bottle: [0x47474c, 0.3, 0, 0.35, 0], bottleTop: [0x1b1b1c, 0.55, 0, 0, 0], saddle: [0x121213, 0.55, 0, 0, 0],
  alloy: [0x6d6b67, 0.42, 1, 0, 0], helmet: [0xe9e9e7, 0.36, 0, 0.6, 0], strap: [0xcfcdc8, 0.85, 0, 0, 0], lens: [0x17161c, 0.06, 0.6, 1, 0], shoe: [0xe9e8e4, 0.4, 0, 0.3, 0], hair: [0x4a3320, 0.62, 0, 0, 0],
};
export const PAINT_LIST = Object.keys(PAINTS) as Paint[];

/** One pixel per paint, so every hard part of the bike shares a material. */
export function paletteTextures(own: typeof OWN = {}) {
  const n = PAINT_LIST.length, color = new Uint8Array(n * 4), orm = new Uint8Array(n * 4), glow = new Uint8Array(n * 4);
  PAINT_LIST.forEach((k, i) => {
    const [c, r, m, coat, e] = own[k] ?? PAINTS[k];
    color.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
    // Alpha dims the plain reflection of matt parts, or black rubber turns grey in low sun.
    orm.set([coat * 255, r * 255, m * 255, m > 0.4 || coat > 0.5 ? 255 : 130], i * 4);
    glow.set(e ? [255, 12, 5, 255] : [0, 0, 0, 255], i * 4);
  });
  const make = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(d, n, 1);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { color: make(color, true), orm: make(orm, false), glow: make(glow, true) };
}

export type Bind = number | ((x: number, y: number, z: number) => [number, number][]);
export type Tint = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number];
export interface AddOptions { bone: Bind; /** Bones of the mirrored half, when they are not simply the same ones on the left. */ left?: Bind; paint?: Paint; uv?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number]; turn?: number; tint?: Tint; matrix?: THREE.Matrix4; mirror?: boolean }

/** Collects parts that share a material. */
export class Bucket {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; si: number[] = []; sw: number[] = []; idx: number[] = []; pale: number[] = [];

  add(mesh: Mesh, o: AddOptions): this {
    const n0 = normals(mesh);
    for (let side = 0; side < (o.mirror ? 2 : 1); side++) {
      const m = side ? -1 : 1, base = this.pos.length / 3, count = mesh.p.length / 3, nm = o.matrix && new THREE.Matrix3().getNormalMatrix(o.matrix), a = V(0, 0, 0), b = V(0, 0, 0);
      const c = o.paint ? new THREE.Color(PAINTS[o.paint][0]) : new THREE.Color(0xffffff), grey = 0.55 + 0.45 * Math.sqrt(c.r * 0.3 + c.g * 0.6 + c.b * 0.1);
      for (let k = 0; k < count; k++) {
        a.fromArray(mesh.p, k * 3); b.fromArray(n0, k * 3);
        if (o.matrix) { a.applyMatrix4(o.matrix); b.applyMatrix3(nm!).normalize(); }
        const uv = o.uv ? o.uv(a.x, a.y, a.z, b.x, b.y, b.z) : [(PAINT_LIST.indexOf(o.paint!) + 0.5) / PAINT_LIST.length, 0.5];
        const t = o.tint ? o.tint(a.x, a.y, a.z, b.x, b.y, b.z) : [1, 1, 1];
        const bind = side && o.left !== undefined ? o.left : o.bone, swap = side && o.left === undefined;
        const w = typeof bind === 'number' ? [[bind, 1]] : bind(a.x, a.y, a.z);
        w.sort((p, q) => q[1]! - p[1]!);
        const sum = w.slice(0, 4).reduce((s, q) => s + q[1]!, 0);
        for (let j = 0; j < 4; j++) { const q = w[j]; this.si.push(q ? q[0]! + (swap && q[0]! >= RIGHT ? SIDE : 0) : 0); this.sw.push(q ? q[1]! / sum : 0); }
        this.pos.push(a.x * m, a.y, a.z); this.nor.push(b.x * m, b.y, b.z);
        this.uv.push(uv[0]!, uv[1]!); this.col.push(t[0]!, t[1]!, t[2]!);
        const g = grey * (0.35 + 0.65 * t[1]!);
        this.pale.push(g, g, g);
      }
      const dup = new Map<number, number>();
      for (let k = 0; k < mesh.i.length; k += 3) {
        const t = [mesh.i[k]! + base, mesh.i[k + 1]! + base, mesh.i[k + 2]! + base];
        if (o.turn) {
          const hi = Math.max(...t.map((v) => this.uv[v * 2]!));
          for (let j = 0; j < 3; j++) if (hi - this.uv[t[j]! * 2]! > o.turn / 2) t[j] = this.twin(t[j]!, o.turn, dup);
        }
        if (side) this.idx.push(t[0]!, t[2]!, t[1]!); else this.idx.push(t[0]!, t[1]!, t[2]!);
      }
    }
    return this;
  }

  private twin(v: number, turn: number, dup: Map<number, number>): number {
    let w = dup.get(v);
    if (w !== undefined) return w;
    w = this.pos.length / 3;
    for (const [arr, n] of [[this.pos, 3], [this.nor, 3], [this.uv, 2], [this.col, 3], [this.pale, 3], [this.si, 4], [this.sw, 4]] as const) for (let e = 0; e < n; e++) arr.push(arr[v * n + e]!);
    this.uv[w * 2]! += turn;
    dup.set(v, w);
    return w;
  }

  /** The same with everything from another one on top. */
  join(q: Bucket): this {
    const base = this.pos.length / 3;
    for (const f of ['pos', 'nor', 'uv', 'col', 'si', 'sw', 'pale'] as const) for (const v of q[f]) this[f].push(v);
    for (const v of q.idx) this.idx.push(v + base);
    return this;
  }

  geometry(color = this.col): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.boundingSphere = new THREE.Sphere(V(0, 0.85, 0), 1.35);
    return g;
  }
}
