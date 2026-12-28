/**
 * Shapes cut from one piece of wood or stone. A shape is a rule that tells for any point how far it is from the surface, negative inside; such rules melt
 * into each other and can be cut out of each other. `net` then lays a net of small squares over the surface.
 * x to the right, y up, z towards whoever stands in front.
 */
import type * as THREE from 'three';
import { canvas, canvasTexture, normalFrom, seeded, type Buf, type Frame, type RGB } from './buildings';

export type Solid = (x: number, y: number, z: number) => number;
type V3 = [number, number, number];

export const egg = (cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx): Solid => (x, y, z) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = Math.sqrt(a * a + b * b + c * c), l = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  return l < 1e-6 ? -Math.min(rx, ry, rz) : (k * (k - 1)) / l;
};
/** From one point to another, thick `ra` there and `rb` here. */
export const limb = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb = ra): Solid => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l)); return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - ra - (rb - ra) * t; };
};
export const slab = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, round = 0): Solid => (x, y, z) => {
  const a = Math.abs(x - cx) - hx + round, b = Math.abs(y - cy) - hy + round, c = Math.abs(z - cz) - hz + round;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - round;
};
/** Upright and round, from y0 to y1, its radius given by height and by the angle around it: 0 to the right, a quarter turn in front. */
export const trunk = (y0: number, y1: number, radius: (y: number, a: number) => number, cx = 0, cz = 0): Solid => (x, y, z) => {
  const d = Math.hypot(x - cx, z - cz) - radius(Math.max(y0, Math.min(y1, y)), Math.atan2(z - cz, x - cx)), v = Math.max(y0 - y, y - y1);
  return Math.min(Math.max(d, v), 0) + Math.hypot(Math.max(d, 0), Math.max(v, 0));
};
/** A ring that looks along (nx, ny, nz). */
export const ring = (cx: number, cy: number, cz: number, R: number, r: number, nx = 0, ny = 0, nz = 1): Solid => {
  const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
  return (x, y, z) => { const a = x - cx, b = y - cy, c = z - cz, h = a * nx + b * ny + c * nz; return Math.hypot(Math.sqrt(Math.max(0, a * a + b * b + c * c - h * h)) - R, h) - r; };
};
const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** All of them as one, their seams filled up over `k` metres. */
export const join = (k: number, ...all: Solid[]): Solid => (x, y, z) => { let d = all[0]!(x, y, z); for (let i = 1; i < all.length; i++) d = melt(d, all[i]!(x, y, z), k); return d; };
/** The first without the others. */
export const cut = (k: number, from: Solid, ...tools: Solid[]): Solid => (x, y, z) => { let d = from(x, y, z); for (const t of tools) d = -melt(-d, t(x, y, z), k); return d; };
/** Both halves alike: made for the right one. */
export const twice = (s: Solid): Solid => (x, y, z) => s(Math.abs(x), y, z);
/** The surface raised by so many metres; keep it small. */
export const raised = (s: Solid, by: Solid): Solid => (x, y, z) => { const d = s(x, y, z); return d > 0.12 || d < -0.12 ? d : d - by(x, y, z); };
export const moved = (s: Solid, dx: number, dy: number, dz: number, size = 1): Solid => (x, y, z) => s((x - dx) / size, (y - dy) / size, (z - dz) / size) * size;
/** Tipped to the right by `a` around a point. */
export const tipped = (s: Solid, a: number, cx = 0, cy = 0): Solid => { const c = Math.cos(a), n = Math.sin(a); return (x, y, z) => s(cx + (x - cx) * c - (y - cy) * n, cy + (x - cx) * n + (y - cy) * c, z); };

/** Smooth random hills between -1 and 1. */
export function lumps(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t: number) => t * t * (3 - 2 * t), u = e(x - i), v = e(y - j), w = e(z - k);
  const h = (a: number, b: number, c: number) => { let q = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647 - 1274126177); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 2147483648 - 1; };
  const m = (a: number, b: number, t: number) => a + (b - a) * t;
  return m(m(m(h(i, j, k), h(i + 1, j, k), u), m(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), m(m(h(i, j, k + 1), h(i + 1, j, k + 1), u), m(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w);
}

export interface Block { solid: Solid; /** What holds all of it: x0, y0, z0, x1, y1, z1. */ box: [number, number, number, number, number, number]; /** How bright, or a colour of its own. */ tone?: (x: number, y: number, z: number) => number | RGB }

/** The surface of a block as a net: for each knot its place, the way it looks, how far round it lies, its brightness or colour; and four knots for each square. */
export interface Net { at: V3[]; n: V3[]; turn: number[]; tone: (number | RGB)[]; wide: number; squares: number[][] }

/** `cell`: side of the little squares. */
export function net({ solid, box: [x0, y0, z0, x1, y1, z1], tone }: Block, cell: number): Net {
  const B = 4, nx = Math.ceil((x1 - x0) / cell / B) * B + 1, ny = Math.ceil((y1 - y0) / cell / B) * B + 1, nz = Math.ceil((z1 - z0) / cell / B) * B + 1, D = new Float32Array(nx * ny * nz).fill(1), far = cell * B * 1.35, o = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    // Parts that lie wholly inside or outside are told by one look at their middle.
    const h = (B - 1) / 2, d = solid(x0 + (i + h) * cell, y0 + (j + h) * cell, z0 + (k + h) * cell), full = Math.abs(d) < far;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let v = j; v < Math.min(ny, j + B); v++) for (let u = i; u < Math.min(nx, i + B); u++) D[o(u, v, c)] = full ? solid(x0 + u * cell, y0 + v * cell, z0 + c * cell) : d;
  }
  const id = new Int32Array(D.length).fill(-1), out: Net = { at: [], n: [], turn: [], tone: [], wide: Math.max(0.05, (x1 - x0) * 0.32), squares: [] }, q = new Float32Array(8), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const c = o(i, j, k); let mask = 0;
    for (let v = 0; v < 8; v++) if ((q[v] = D[c + (v & 1) + ((v >> 1) & 1) * nx + (v >> 2) * nx * ny]!) < 0) mask |= 1 << v;
    if (!mask || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const bit of [1, 2, 4]) for (let v = 0; v < 8; v++) if (!(v & bit) && (q[v]! < 0) !== (q[v | bit]! < 0)) { const t = q[v]! / (q[v]! - q[v | bit]!); sx += bit === 1 ? t : v & 1; sy += bit === 2 ? t : (v >> 1) & 1; sz += bit === 4 ? t : v >> 2; m++; }
    const p: V3 = [x0 + (i + sx / m) * cell, y0 + (j + sy / m) * cell, z0 + (k + sz / m) * cell];
    // The net lies a little beside the true surface: move each knot onto it.
    let gx = q[1]! + q[3]! + q[5]! + q[7]! - q[0]! - q[2]! - q[4]! - q[6]!, gy = q[2]! + q[3]! + q[6]! + q[7]! - q[0]! - q[1]! - q[4]! - q[5]!, gz = q[4]! + q[5]! + q[6]! + q[7]! - q[0]! - q[1]! - q[2]! - q[3]!, l = Math.hypot(gx, gy, gz) || 1;
    const step = Math.max(-cell * 0.4, Math.min(cell * 0.4, (solid(...p) * 4 * cell) / l)) / l; p[0] -= gx * step; p[1] -= gy * step; p[2] -= gz * step;
    const e = cell * 0.35, [x, y, z] = p; gx = solid(x + e, y, z) - solid(x - e, y, z); gy = solid(x, y + e, z) - solid(x, y - e, z); gz = solid(x, y, z + e) - solid(x, y, z - e); l = Math.hypot(gx, gy, gz) || 1;
    const n: V3 = [gx / l, gy / l, gz / l], deep = Math.max(0.03, cell * 2), dim = 0.42 + 0.58 * Math.max(0, Math.min(1, solid(x + n[0] * deep, y + n[1] * deep, z + n[2] * deep) / deep)), t = tone?.(x, y, z) ?? 1; // less light where the surface folds in
    id[c] = out.at.length; out.at.push(p); out.n.push(n); out.turn.push(Math.atan2(mx - x, mz - z) + Math.PI); out.tone.push(typeof t === 'number' ? t * dim : [t[0] * dim, t[1] * dim, t[2] * dim]);
  }
  const quad = (flip: boolean, ...v: number[]) => { if (v.every((c) => c >= 0)) out.squares.push(flip ? v.reverse() : v); }, X = 1, Y = nx, Z = nx * ny;
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    const c = o(i, j, k), a = D[c]! < 0;
    if (a !== D[c + X]! < 0) quad(!a, id[c - Y - Z]!, id[c - Z]!, id[c]!, id[c - Y]!);
    if (a !== D[c + Y]! < 0) quad(!a, id[c - X - Z]!, id[c - X]!, id[c]!, id[c - Z]!);
    if (a !== D[c + Z]! < 0) quad(!a, id[c - X - Y]!, id[c - Y]!, id[c]!, id[c - X]!);
  }
  return out;
}

/** Puts a net into `b`, `size` times as large as it was described. */
export function lay(b: Buf, f: Frame, { at, n, turn, tone, wide, squares }: Net, colour: RGB, size = 1): void {
  const first = b.pos.length / 3, { u, v, w } = f, R = wide * size;
  const vert = (i: number, round = 0) => { const p = at[i]!, m = n[i]!, t = tone[i]!; return b.vert(f.p(p[0] * size, p[1] * size, p[2] * size), [u[0] * m[0] + v[0] * m[1] + w[0] * m[2], u[1] * m[0] + v[1] * m[1] + w[1] * m[2], u[2] * m[0] + v[2] * m[1] + w[2] * m[2]], (turn[i]! + round) * R, p[1] * size, typeof t === 'number' ? [colour[0] * t, colour[1] * t, colour[2] * t] : t); };
  at.forEach((_, i) => vert(i));
  // Behind, where the grain closes round, its picture must not run back through all of itself.
  const again = new Map<number, number>(), over = (i: number) => { let k = again.get(i); if (k === undefined) again.set(i, (k = vert(i, Math.PI * 2))); return k; };
  for (const q of squares) {
    const t = q.map((i) => turn[i]!), shut = Math.max(...t) - Math.min(...t) > Math.PI, k = q.map((i, m) => (shut && t[m]! < Math.PI ? over(i) : first + i));
    b.idx.push(k[0]!, k[1]!, k[2]!, k[0]!, k[2]!, k[3]!);
  }
}

/** The skin of old carved wood: fine grain that runs up, checks where it has dried, a knot here and there. Half a metre wide and one metre high; colours are for the corners to give. */
export function grain(half: boolean): { map: THREE.Texture; normalMap: THREE.Texture } {
  const S = half ? 256 : 512, [c, g] = canvas(S, S), id = g.createImageData(S, S), h = new Float32Array(S * S), rnd = seeded(41);
  const knots = Array.from({ length: 5 }, () => [rnd() * S, rnd() * S, S * (0.012 + rnd() * 0.016)] as const), lines = Array.from({ length: S }, () => rnd()), wrap = (d: number) => d - S * Math.round(d / S);
  const checks = Array.from({ length: 13 }, () => ({ x: rnd() * S, y: rnd() * S, l: S * (0.12 + rnd() * 0.3), w: (S / 512) * (0.8 + rnd() * 1.8), s: rnd() * 6 }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let push = Math.sin((y / S) * Math.PI * 2 + 1) * S * 0.008 + Math.sin((y / S) * Math.PI * 4) * S * 0.004, dark = 0;
    for (const [kx, ky, r] of knots) { const a = wrap(x - kx), q = wrap(y - ky) * 0.45, d = Math.hypot(a, q); push += Math.sign(a) * r * 1.6 * Math.exp(-((d / r / 2.2) ** 2)); if (d < r) dark = Math.max(dark, 1 - d / r); }
    const at = (((x + push) % S) + S) % S, fine = lines[Math.floor(at)]!, broad = 0.5 + 0.5 * Math.sin((at / S) * Math.PI * 2 * 9 + Math.sin((at / S) * Math.PI * 2 * 3) * 2);
    let deep = 0; for (const q of checks) { const v = wrap(y - q.y) / q.l; if (Math.abs(v) < 1) deep = Math.max(deep, 1 - Math.abs(wrap(x - q.x - Math.sin(v * 3 + q.s) * S * 0.006)) / (q.w * (1.05 - v * v) + 0.4)); }
    const i = y * S + x, v = (205 + (fine - 0.5) * 46 + (broad - 0.5) * 34 + (rnd() - 0.5) * 12) * (1 - dark * 0.5) * (1 - Math.max(0, deep) * 0.72);
    id.data.set([v + 3, v, v - 4, 255], i * 4); h[i] = fine * 0.35 + broad * 0.55 - dark * 0.6 - Math.max(0, deep) * 2.6;
  }
  g.putImageData(id, 0, 0);
  return { map: canvasTexture(c, true, 0.7), normalMap: normalFrom(h, S, half ? 0.6 : 0.9, 0.7) };
}
