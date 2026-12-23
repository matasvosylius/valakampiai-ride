import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sorted, spans } from '../src/world/pieces';
import { coarse } from '../src/world/rider';
import { ACROSS, SEEN_CELL, SQUARES, squareOf, stretches } from '../src/world/seen';

const size = (file: string) => { const b = readFileSync(`public/data/${file}`); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

describe('drawing only what can be seen', () => {
  it('covers everything in view with at most two stretches, wasting as little as it can', () => {
    const on = [0, 1, 1, 0, 1, 0, 0, 0, 1, 0], sizes = [9, 3, 3, 2, 3, 50, 50, 50, 3, 9];
    expect(spans(on, sizes, 2)).toEqual([[1, 4], [8, 8]]);
    expect(spans(on, sizes, 1)).toEqual([[1, 8]]);
    expect(spans([0, 0, 0], [1, 1, 1], 2)).toEqual([]);
  });
  it('keeps every triangle when it puts them in order', () => {
    const g = new THREE.PlaneGeometry(400, 400, 20, 20).rotateX(-Math.PI / 2), key = (a: ArrayLike<number>) => Array.from({ length: a.length / 3 }, (_, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]].join()).sort();
    const before = key(Array.from(g.index!.array)), sizes = sorted(g, 96, (x) => x);
    expect(key(g.index!.array)).toEqual(before);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(g.index!.count);
    // Along the loop, here simply from west to east.
    const at = g.getAttribute('position'), x = (i: number) => at.getX(g.index!.getX(i));
    expect(x(0)).toBeLessThan(-100);
    expect(x(g.index!.count - 1)).toBeGreaterThan(100);
  });
  it('makes a shape simpler without moving it', () => {
    const g = new THREE.SphereGeometry(1, 48, 32), c = coarse(g, 0.2);
    g.computeBoundingBox();
    expect(c.index!.count).toBeLessThan(g.index!.count / 3);
    expect(c.getAttribute('position')).toBe(g.getAttribute('position'));
  });
  it('has pictures of what is seen that fit the map and the loop', () => {
    const { half } = JSON.parse(readFileSync('public/data/world.json', 'utf8')) as { half: number }, { length } = JSON.parse(readFileSync('public/data/route.json', 'utf8')) as { length: number }, n = Math.ceil((2 * half) / SEEN_CELL);
    expect(size('seen.png')).toEqual([n, n]);
    expect(size('views.png')).toEqual([ACROSS * SQUARES, Math.ceil(stretches(length) / ACROSS) * SQUARES]);
    for (const [x, z] of [[-half, -half], [half, half], [0, 0]] as const) { const q = squareOf(x, z); expect(q).toBeGreaterThanOrEqual(0); expect(q).toBeLessThan(SQUARES * SQUARES); }
  });
});
