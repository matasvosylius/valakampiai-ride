import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Route, type RouteData } from '../src/ride/route';
import { curved, rowsOf, sharp } from '../src/world/bend';
import { Buf, Frame } from '../src/world/buildings';
import { paleChurch } from '../src/world/church';
import { plots, WIDTHS, type Grave } from '../src/world/graves';
import { FUELS, priceRow } from '../src/world/prices';
import { within } from '../src/world/understorey';

const straight = () => new Frame([0, 0, 0], [1, 0, 0], [0, 1, 0]);
const span = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

describe('the graves of a cemetery', () => {
  const { list, first } = plots();
  it('come in full and in plain, the plain ones much lighter', () => {
    expect(first).toHaveLength(WIDTHS.length); expect(list.length % 2).toBe(0);
    for (let k = 0; k < list.length; k += 2) expect(list[k + 1]!.index!.count).toBeLessThan(list[k]!.index!.count * 0.7);
  });
  it('stay on their own plot and stand upright', () => {
    first.forEach((from, w) => { for (let k = from; k < (first[w + 1] ?? list.length); k++) {
      const b = span(list[k]!); expect(b.max.x).toBeLessThan(WIDTHS[w]! / 2 + 0.15); expect(b.min.x).toBeGreaterThan(-WIDTHS[w]! / 2 - 0.15);
      expect(b.max.y).toBeGreaterThan(0.6); expect(b.max.y).toBeLessThan(2.2); expect(b.max.z).toBeLessThan(0.1); expect(b.min.z).toBeGreaterThan(-2.7);
    } });
  });
  const file = new URL('../public/data/ruda-plus/streets.json', import.meta.url);
  it.skipIf(!existsSync(file))('lie in rows without one on top of another', () => {
    const graves = (JSON.parse(readFileSync(file, 'utf8')) as { graves?: Grave[] }).graves!; expect(graves.length).toBeGreaterThan(300);
    // The middle of each plot, half its depth behind its front.
    const mid = graves.map(([e, n, face, , deep]): [number, number] => [e - (Math.sin((face * Math.PI) / 180) * deep) / 2, n - (Math.cos((face * Math.PI) / 180) * deep) / 2]);
    let close = 0; mid.forEach((a, i) => { for (let j = 0; j < i; j++) if (Math.hypot(a[0] - mid[j]![0], a[1] - mid[j]![1]) < Math.min(graves[i]![3], graves[j]![3]) * 0.9) close++; });
    expect(close).toBe(0);
  });
});

describe('the wooden church of Kazlų Rūda', () => {
  const all: Record<string, Buf> = {}; paleChurch((m) => (all[m] ??= new Buf()), straight());
  it('has two spires far above its long nave', () => {
    expect(all.glass!.idx.length).toBeGreaterThan(0);
    const b = new THREE.Box3(); Object.values(all).filter((q) => q.idx.length).forEach((q) => b.union(span(q.geometry())));
    expect(b.max.y).toBeGreaterThan(18); expect(b.max.y).toBeLessThan(40); expect(b.max.z - b.min.z).toBeGreaterThan(33); expect(b.max.x - b.min.x).toBeGreaterThan(15); expect(b.max.x - b.min.x).toBeLessThan(24);
  });
});

describe('the price pylon', () => {
  it('writes each fuel and its price inside its own field', () => {
    FUELS.forEach((_, k) => { const buf = new Buf(); priceRow(buf, straight(), k, -1, 2, 2, 0.5, 0); const b = span(buf.geometry()); expect(b.min.x).toBeGreaterThanOrEqual(-1); expect(b.max.x).toBeLessThanOrEqual(1.001); expect(b.min.y).toBeGreaterThan(2); expect(b.max.y).toBeLessThan(2.5); });
  });
});

describe('a sharp corner of the loop', () => {
  // North for 40 m, then east, in steps of two metres.
  const x = Array.from({ length: 41 }, (_, i) => Math.max(0, i - 20) * 2), n = Array.from({ length: 41 }, (_, i) => Math.min(20, i) * 2);
  const route = new Route({ length: 82, ds: 2, x, n, z: x.map(() => 0) } as unknown as RouteData);
  it('gets a row at least every half metre, a straight road does not', () => {
    expect(sharp(route, 20)).toBe(true); expect(sharp(route, 8)).toBe(false);
    const rows = rowsOf(route, 5, 30); expect(rows.length).toBeGreaterThan(31); rows.forEach((f, i) => { if (i) expect(f).toBeGreaterThan(rows[i - 1]!); });
    expect(rows).toContain(20.5); expect(rows).not.toContain(8.5);
  });
  it('is one smooth curve through its points', () => {
    for (let f = 18; f < 23; f += 0.25) { const a = curved(route, f), b = curved(route, f + 0.25); expect(Math.hypot(b.x - a.x, b.n - a.n)).toBeLessThan(0.75); expect(a.dx * b.dx + a.dn * b.dn).toBeGreaterThan(0.7); }
    const at = curved(route, 20); expect(at.x).toBeCloseTo(x[20]!, 6); expect(at.n).toBeCloseTo(n[20]!, 6);
  });
});

describe('a lawn that somebody looks after', () => {
  it('is found by its outline', () => {
    const on = within([[[0, 0], [10, 0], [10, 10], [0, 10]], [[20, 0], [30, 0], [20, 10]]]);
    expect(on(5, 5)).toBe(true); expect(on(22, 2)).toBe(true); expect(on(29, 9)).toBe(false); expect(on(15, 5)).toBe(false);
  });
});
