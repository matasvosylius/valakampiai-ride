import { describe, expect, it } from 'vitest';
import type { Route } from '../src/ride/route';
import { Heights } from '../src/world/heights';
import { pack, unpack } from '../src/world/pack';
import { enough, only } from '../src/world/pieces';
import { LEG, PLOT, Stock } from '../src/world/stock';

/** The land of a large map: hills some hundred metres long. */
const hill = (e: number, n: number) => 60 + Math.sin(e / 90) * 4 + Math.cos(n / 140) * 6;

describe('the heights of a large map', () => {
  const half = 768, step = 6, grid = (2 * half) / step + 1, side = 64, every = 4, cols = Math.ceil(grid / side), at = [cols + 1, cols + 2, 2 * cols + 4];
  const height = (i: number, j: number) => hill(i * step - half, half - j * step), last = (grid - 1) / every + 1;
  const all = new Heights({ half, step, grid }, Float32Array.from({ length: grid * grid }, (_, o) => height(o % grid, Math.floor(o / grid))));
  const far = Float32Array.from({ length: last * last }, (_, o) => height((o % last) * every, Math.floor(o / last) * every));
  const near = Float32Array.from({ length: at.length * side * side }, (_, o) => { const b = at[Math.floor(o / side / side)]!; return height((b % cols) * side + (o % side), Math.floor(b / cols) * side + (Math.floor(o / side) % side)); });
  const large = new Heights({ half, step, grid, near: { every, side, at } }, far, near);
  it('are the same as those of a small one near the road', () => {
    for (const b of at) for (let y = 1; y < side - 1; y += 7) for (let x = 1; x < side - 1; x += 5) {
      const i = Math.min(grid - 1, (b % cols) * side + x), j = Math.min(grid - 1, Math.floor(b / cols) * side + y);
      expect(large.at(i, j)).toBe(all.at(i, j));
    }
    const e = 1.6 * side * step - half, n = half - 1.4 * side * step;
    for (let q = -90; q < 90; q += 3.7) expect(large.over(e + q, n - q / 2)).toBe(all.over(e + q, n - q / 2));
  });
  it('are even between every fourth point elsewhere, and never far off', () => {
    for (let j = 0; j < grid; j += 3) for (let i = 0; i < grid; i += 3) {
      if (i % every === 0 && j % every === 0) expect(large.at(i, j)).toBe(all.at(i, j));
      expect(Math.abs(large.at(i, j) - all.at(i, j))).toBeLessThan(0.3);
    }
    expect(large.top(0)).toBeGreaterThan(69); expect(large.top(200)).toBe(200);
  });
  it('make no step anywhere, also not where the two meet', () => {
    for (let n = -half; n < half; n += 31) for (let e = -half; e < half - 2; e += 1.5) if (Math.abs(large.over(e + 1.5, n) - large.over(e, n)) > 0.25) throw new Error(`A step at ${e}, ${n}`);
  });
  it('come over the network as they are', () => {
    const file = new Uint8Array(Uint16Array.from({ length: 3 * side * side }, (_, i) => Math.round(near[i]! * 100)).buffer), columns = [{ size: 2, way: 'grid', side: 64 }] as const;
    expect(new Uint8Array(unpack(pack(file, [...columns]), [...columns]))).toEqual(file);
  });
});

describe('the trees of a large map', () => {
  // A road from west to east through the south of a map of 18 km, where the squares have numbers that two bytes can't hold.
  const half = 9216, per = 3.125, across = (2 * half) / PLOT, n0 = -8000, places = [[-8800, -7990], [-8790.4, -8020], [8700, -7900], [8999.6, -8100]] as const;
  const route = { at: (s: number) => ({ x: s - 9000, n: n0 }) } as unknown as Route;
  const square = (e: number, n: number) => Math.floor((half - n) / PLOT) * across + Math.floor((e + half) / PLOT);
  const trees = new DataView(new ArrayBuffer(places.length * 10));
  places.forEach(([e, n], i) => { trees.setInt16(i * 10, Math.round(e * per), true); trees.setInt16(i * 10 + 2, Math.round(n * per), true); trees.setUint8(i * 10 + 6, 60); });
  // Each stretch sees the square of the road, one far to the north and one to the south.
  const seen = (k: number) => { const p = route.at((k + 0.5) * LEG); return [square(p.x, p.n + 2300), square(p.x, p.n), square(p.x, p.n - 1100)]; };
  const views = Uint16Array.from(Array.from({ length: 280 }, (_, k) => [3, ...seen(k).map((q) => q % 65536)]).flat());
  const stock = new Stock(trees.buffer, views.buffer, { half, hmin: 40, per }, route);
  it('stand where they are, to a hand’s breadth or two', () => {
    for (const [e, n] of places) {
      const all = stock.trees(stock.square(e, -n)), d = Array.from({ length: all.length / 6 }, (_, i) => Math.hypot(all[i * 6]! - e, all[i * 6 + 1]! - n));
      expect(Math.min(...d)).toBeLessThan(0.25);
    }
  });
  it('are found again in squares with high numbers', () => {
    expect(square(0, n0)).toBeGreaterThan(65536);
    for (const s of [300, 9000, 17500]) { const p = route.at(s), { ready, keep } = stock.wanted(p.x, -p.n, s), here = Math.floor(s / LEG); for (let k = here - 3; k <= here + 3; k++) for (const q of seen(k)) { expect(ready).toContain(q); expect(keep.has(q)).toBe(true); } }
  });
});

describe('a strip beside the road where memory is short', () => {
  // Straight and even for 60 rows, then a bend that rises.
  const rows = 101, points = 2, v = Array.from({ length: rows }, (_, r) => [0, 1].flatMap((c) => { const t = Math.max(0, r - 60) / 10; return [r * 2, t * t + c, 50 + t * 0.5]; })).flat();
  const stay = enough(rows, points, [{ v, size: 3, most: 0.03 }]);
  it('keeps both ends, few rows where it is straight and more in the bend', () => {
    expect([stay[0], stay.at(-1)]).toEqual([0, rows - 1]);
    const straight = stay.filter((r) => r < 60).length, bend = stay.filter((r) => r >= 60).length;
    expect(straight).toBeLessThan(12); expect(bend).toBeGreaterThan(straight);
    for (let i = 1; i < stay.length; i++) expect(stay[i]! - stay[i - 1]!).toBeLessThanOrEqual(7);
  });
  it('is nowhere off by more than was allowed', () => {
    const left = only({ v, size: 3, most: 0 }, points, stay), n = points * 3;
    for (let k = 1; k < stay.length; k++) for (let r = stay[k - 1]!; r <= stay[k]!; r++) for (let i = 0; i < n; i++) {
      const f = (r - stay[k - 1]!) / (stay[k]! - stay[k - 1]!), at = left[(k - 1) * n + i]! * (1 - f) + left[k * n + i]! * f;
      expect(Math.abs(at - v[r * n + i]!)).toBeLessThanOrEqual(0.0301);
    }
  });
});
