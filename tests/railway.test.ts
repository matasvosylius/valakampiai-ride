/** The level crossings of Kazlųrūdietiškas+. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import type { StreetData } from '../src/world/paving';
import { pointsOf } from '../src/world/railway';

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../public/data/ruda-plus/${name}`, import.meta.url), 'utf8')) as T;

describe('the railway', () => {
  const route = new Route(read<RouteData>('route.json')), tracks = read<StreetData>('streets.json').tracks!;
  /** Where a track goes over the ridden road, metres along the loop. */
  const over = tracks.flatMap((p) => {
    const out: number[] = [];
    for (let s = 0; s < route.length; s += route.ds) {
      const a = route.at(s), b = route.at(s + route.ds); if (Math.abs(a.x - p[0]![0]) > 600 || Math.abs(a.n - p[0]![1]) > 600) continue;
      for (let i = 0; i + 1 < p.length; i++) {
        const [c, d] = [p[i]!, p[i + 1]!], side = (e: number, n: number, q: { x: number; n: number }, r: { x: number; n: number }) => (r.x - q.x) * (n - q.n) - (r.n - q.n) * (e - q.x);
        if (side(...c, a, b) * side(...d, a, b) < 0 && side(a.x, a.n, { x: c[0], n: c[1] }, { x: d[0], n: d[1] }) * side(b.x, b.n, { x: c[0], n: c[1] }, { x: d[0], n: d[1] }) < 0) out.push(s);
      }
    }
    return out;
  }).sort((a, b) => a - b);
  it('crosses the road in three places: two tracks, three by Vinčai station, four in Kazlų Rūda', () => {
    const near = (s: number) => over.filter((q) => Math.abs(q - s) < 40).length;
    expect([near(21_884), near(34_908), near(48_104), over.length]).toEqual([2, 3, 4, 9]);
  });
  it('lies in stones beside the road and level with the asphalt on it', () => {
    const p = pointsOf([[-30, 0], [30, 0]], 2, (e) => 50 + (Math.abs(e) > 4 ? Math.sin(e * 3) * 0.2 : 0), (e) => Math.abs(e) - 3.5);
    for (const q of p) {
      if (Math.abs(q.e) < 3.5) { expect(q.free).toBe(0); expect(q.ground).toBe(50); }
      if (Math.abs(q.e) > 8) { expect(q.free).toBe(1); expect(Math.abs(q.ground - 50)).toBeLessThan(0.15); }
      expect(Math.hypot(q.x, q.y)).toBeCloseTo(1);
    }
  });
});
