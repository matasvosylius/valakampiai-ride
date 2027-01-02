/** The level crossings of Kazlųrūdietiškas+. */
import { readFileSync } from 'node:fs';
import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import type { WorldData } from '../src/world/data';
import type { Environment } from '../src/world/environment';
import type { Surface } from '../src/world/ground';
import type { StreetData } from '../src/world/paving';
import { pointsOf, railway } from '../src/world/railway';

vi.mock('../src/world/crossroads', () => ({ chips: () => null })); // the picture of the stones is drawn on a canvas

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
  it('shows its upper sides to the sky, or the sun would light the plates and sleepers from below', () => {
    const data = { paving: { info: { tracks: [[[-40, 2], [40, -3]]] }, asphaltGap: (e: number) => Math.abs(e) - 3.5 } } as unknown as WorldData;
    const layers = railway({ patch: (m: THREE.Material) => m } as unknown as Environment, data, { at: () => 50 } as unknown as Surface);
    for (const [shape, , name] of layers) {
      const idx = shape.idx.all, pos = shape.pos.all, nor = shape.nor.all;
      expect(shape.idx.length, name).toBeGreaterThan(0);
      for (let i = 0; i < shape.idx.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [...pos.slice(idx[i + k]! * 3, idx[i + k]! * 3 + 3)]) as [number[], number[], number[]], up = nor[idx[i]! * 3 + 1]!;
        const y = (b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!);
        if (up > 0.5) expect(y, name).toBeGreaterThan(-1e-6);
      }
    }
  });
});
