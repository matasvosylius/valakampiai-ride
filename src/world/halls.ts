/** Industrial halls beside the country loop, over the plain walls that buildings.ts puts up. */
import { box, hex, rect, tube, type Buf, type Frame, type RGB } from './buildings';
import { mul } from './fences';
import type { Made } from './made';

type P2 = readonly [number, number];
/** Metres: half of a door for lorries with the rubber round it, and the free wall it needs on either side. */
const GATE = 1.95, ROOM = 0.35;

/** From where to where a plan has built something against the wall from `a` to `b`, in metres along it: the glass of a shop, its entrance, boards. */
export function fronts(made: readonly Made[], a: P2, b: P2): [number, number][] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dn = (b[1] - a[1]) / L, all: [number, number][] = [];
  for (const [e, n, face, parts] of made) {
    const q = (face * Math.PI) / 180, oe = Math.sin(q), on = Math.cos(q);
    if (Math.hypot(e - a[0], n - a[1]) > L + 25 || oe * dn - on * dx < 0.95) continue; // it has to look the same way as the wall
    for (const part of parts) if (part[0] === 'box') {
      const [, , , x, , z, wide] = part, pe = e - on * x + oe * z - a[0], pn = n + oe * x + on * z - a[1], u = pe * dx + pn * dn, off = pe * dn - pn * dx;
      if (off > -0.6 && off < 1.2 && u + wide / 2 > 0 && u - wide / 2 < L) all.push([Math.max(0, u - wide / 2), Math.min(L, u + wide / 2)]);
    }
  }
  return all.sort((p, q) => p[0] - q[0]);
}

/**
 * Where the doors for lorries are, wall by wall, in metres along each. A shop whose front a plan has built has only one: in the widest free part of that front or, where there is
 * no room, round the corner nearest to it. Its other walls keep their windows.
 */
export function gates(walls: { a: P2; b: P2; L: number }[], made: readonly Made[]): number[][] {
  const built = walls.map((w) => fronts(made, w.a, w.b)), front = built.reduce((m, q, i) => (q.length > (built[m]?.length ?? 0) ? i : m), -1);
  if (front < 0) return walls.map(({ L }) => { const n = L > 15 ? Math.max(1, Math.floor(L / 9)) : 0; return Array.from({ length: n }, (_, k) => (k + 0.5) * (L / n)); });
  const all: number[][] = walls.map(() => []), L = walls[front]!.L, need = GATE + ROOM;
  let from = 0, best = [0, 0];
  for (const [p, q] of [...built[front]!, [L, L]] as [number, number][]) { if (p - from > best[1]! - best[0]!) best = [from, p]; from = Math.max(from, q); }
  if (best[1]! - best[0]! > 2 * need) all[front] = [(best[0]! + best[1]!) / 2];
  else {
    const on = best[0]! + best[1]! > L, side = (front + (on ? 1 : walls.length - 1)) % walls.length, wide = walls[side]!.L;
    if (wide > 2 * need) all[side] = [on ? Math.min(wide / 2, 4) : Math.max(wide / 2, wide - 4)];
  }
  return all;
}

/** The skin of an industrial hall: a foot of concrete, ribbed steel, a folded edge along the roof, pipes for the rain and, with `docks`, doors for lorries. */
export function sheds(buf: (m: 'plaster' | 'plain') => Buf, f: Frame, L: number, { base, floor, top, edge, wall, frame, docks, open, free, ground }: { base: number; floor: number; top: number; edge: number; wall: RGB; frame: RGB; docks: number[]; open: [number, number, number, number][]; free: (u: number) => boolean; ground: (u: number) => number }): void {
  const plain = buf('plain'), foot = hex('#a9a7a0'), y0 = floor + 0.55, dark = mul(wall, 0.55), doors: [number, number, number, number][] = [];
  box(buf('plaster'), f, -0.05, L + 0.05, base, y0, 0, 0.09, foot, 'bd'); box(plain, f, -0.05, L + 0.05, y0, y0 + 0.05, 0, 0.12, dark, 'bd');
  if (docks.length) {
    for (const u of docks) {
      const w = 1.45, sill = Math.max(floor, ground(u) + 0.05) + 0.9, lid = sill + 3; if (!free(u) || lid + 0.5 > top) continue;
      doors.push([u - w - 0.5, u + w + 0.5, sill, lid + 0.45]); const pale = hex('#d5d8d8'), rubber = hex('#1b1c1e');
      box(buf('plaster'), f, u - w - 0.45, u + w + 0.45, base, sill, 0, 0.14, mul(foot, 0.85), 'bd'); for (let q = 0; q < 6; q++) { rect(plain, f, u - w, u + w, sill + q * 0.5, sill + q * 0.5 + 0.47, 0.05, mul(pale, 0.94 + (q % 2) * 0.06)); rect(plain, f, u - w, u + w, sill + q * 0.5 + 0.47, sill + q * 0.5 + 0.5, 0.045, mul(pale, 0.5)); } rect(plain, f, u - 0.5, u + 0.5, sill + 1.65, sill + 1.9, 0.055, hex('#3c474d'));
      box(plain, f, u - w - 0.45, u - w, sill, lid + 0.42, 0, 0.5, rubber, 'b'); box(plain, f, u + w, u + w + 0.45, sill, lid + 0.42, 0, 0.5, rubber, 'b'); box(plain, f, u - w, u + w, lid, lid + 0.42, 0, 0.5, rubber, 'b');
      for (const s of [-1, 1]) { const x = u + s * (w - 0.25); box(plain, f, x - 0.13, x + 0.13, sill - 0.45, sill - 0.08, 0.14, 0.34, rubber, 'b'); const e = u + s * (w + 0.22); for (let q = 0; q < 5; q++) rect(plain, f, e - 0.06, e + 0.06, sill + 0.1 + q * 0.24, sill + 0.22 + q * 0.24, 0.505, hex('#d9b32a')); }
    }
  }
  const holes = [...open, ...doors], step = L / Math.max(1, Math.round(L / 0.5));
  for (let u = step / 2; u < L; u += step) {
    const cuts = holes.filter((o) => u > o[0] - 0.16 && u < o[1] + 0.16).sort((a, b) => a[2] - b[2]); let y = y0 + 0.05;
    for (const [, , a, b] of [...cuts, [0, 0, edge - 0.32, 0] as const]) { if (a - y > 0.15) { const p = (x: number, v: number, w: number) => f.p(x, v, w), t = mul(wall, 1.08); plain.poly([p(u - 0.07, y, 0.045), p(u + 0.07, y, 0.045), p(u + 0.07, a, 0.045), p(u - 0.07, a, 0.045)], f.w, [[0, 0], [1, 0], [1, 1], [0, 1]], t); for (const s of [-1, 1]) { const q = [p(u + s * 0.07, y, 0.045), p(u + s * 0.13, y, 0), p(u + s * 0.13, a, 0), p(u + s * 0.07, a, 0.045)]; plain.poly(s > 0 ? q : q.reverse(), [(f.u[0] * s + f.w[0]) * 0.7, 0, (f.u[2] * s + f.w[2]) * 0.7], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(wall, 0.86)); } } y = Math.max(y, b); }
  }
  for (const [a, b, c, d] of open) for (const [p, q, r, s] of [[a - 0.1, b + 0.1, d, d + 0.1], [a - 0.1, b + 0.1, c - 0.1, c]] as const) box(plain, f, p, q, r, s, 0, 0.09, frame, 'b');
  box(plain, f, -0.08, L + 0.08, edge - 0.32, edge + 0.06, 0, 0.11, dark, 'b');
  for (let k = 1, n = Math.round(L / 24); k <= n; k++) { const u = ((k - 0.5) / n) * L + 0.25; if (holes.some((o) => u > o[0] - 0.15 && u < o[1] + 0.15 && o[2] < floor + 4)) continue; box(plain, f, u - 0.16, u + 0.16, edge - 0.75, edge - 0.32, 0, 0.24, dark, 'b'); tube(plain, [f.p(u, edge - 0.75, 0.12), f.p(u, Math.max(base, ground(u)) + 0.15, 0.12)], 0.06, 6, mul(wall, 0.9)); }
}
