import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BufferGeometry } from 'three';
import type { Front } from '../src/world/front';

type Hedge = Front['hedges'][number];
/** The plants of the loop from Kazlų Rūda. */
let trees: typeof import('../src/world/treegen'), hedges: typeof import('../src/world/hedges'), fences: typeof import('../src/world/fences'), Buf: typeof import('../src/world/buildings').Buf;
beforeAll(async () => {
  vi.stubGlobal('location', { search: '?map=ruda' }); vi.resetModules();
  [trees, hedges, fences, { Buf }] = await Promise.all([import('../src/world/treegen'), import('../src/world/hedges'), import('../src/world/fences'), import('../src/world/buildings')]);
});
afterAll(() => { vi.unstubAllGlobals(); vi.resetModules(); });

const spread = (g: BufferGeometry) => { g.computeBoundingBox(); const { min, max } = g.boundingBox!; return { wide: (max.x - min.x + max.z - min.z) / 2, low: min.y, high: max.y }; };
/** How much of the middle of a crown, seen from the side, has leaves in front of the sky. Leaf cards are full of holes, so one card alone counts for little. */
function shut(g: BufferGeometry, from: number, to: number, half: number) {
  const n = 24, hits = new Float32Array(n * n), p = g.getAttribute('position'), at = g.index!;
  for (let i = 0; i < at.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [((p.getX(at.getX(i + k)) + half) / (2 * half)) * n, ((p.getY(at.getX(i + k)) - from) / (to - from)) * n]) as [number[], number[], number[]];
    const area = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = x + 0.5, Y = y + 0.5, u = ((b[0]! - X) * (c[1]! - Y) - (c[0]! - X) * (b[1]! - Y)) / area, v = ((c[0]! - X) * (a[1]! - Y) - (a[0]! - X) * (c[1]! - Y)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) hits[y * n + x]!++;
    }
  }
  return hits.filter((h) => h >= 3).length / hits.length;
}

describe('the trees of a town', () => {
  it('are broad and closed, and hang down to just above the heads of people', () => {
    for (const [kind, seed] of [['avenue', 45], ['round', 77]] as const) for (const detail of [0, 1] as const) {
      const { leaves } = trees.growTree(kind, seed, detail), { wide, low, high } = spread(leaves), scale = 14 / 20;
      expect(wide / high, `${kind} ${detail} width`).toBeGreaterThan(0.55);
      expect(low * scale, `${kind} ${detail} foot`).toBeGreaterThan(2); expect(low * scale, `${kind} ${detail} foot`).toBeLessThan(2.8);
      expect(shut(leaves, 5, 14, 3.3), `${kind} ${detail} closed`).toBeGreaterThan(detail ? 0.7 : 0.9);
    }
  });
  it('have longer trunks where they stand over a road, and are no narrower there', () => {
    for (const [kind, seed] of [['avenue', 45], ['round', 77]] as const) {
      const [yard, street] = [seed, seed + 100].map((s) => spread(trees.growTree(kind, s, 0).leaves)) as [ReturnType<typeof spread>, ReturnType<typeof spread>];
      expect((street.low * 11) / 20, `${kind} over a lane, 11 m high`).toBeGreaterThan(3);
      expect(street.wide / yard.wide, kind).toBeGreaterThan(0.85);
    }
  });
});

describe('young pines and firs', () => {
  it('are bushy down to the grass, near and a little farther off', () => {
    for (const [kind, seed] of [['fir', 148]] as const) for (const detail of [0, 1] as const) {
      const g = trees.growBush(kind, seed, detail), { wide, low, high } = spread(g);
      expect(low, `${kind} ${detail} foot`).toBeLessThan(0.5); expect(wide / high, `${kind} ${detail} width`).toBeGreaterThan(0.55);
      expect(shut(g, 0.5, 4, 1.1), `${kind} ${detail} closed`).toBeGreaterThan(detail ? 0.7 : 0.85);
    }
  });
  it('are taken for plants of some height, small ones stay as they were', () => {
    const kinds = [...hedges.seedlings([[0, 0, 'pine', 6.5, 4.6], [0, 0, 'spruce', 6, 5], [0, 0, 'pine', 2, 1.6], [0, 0, 'young', 3, 2]])].map((s) => [s.kind, s.far]);
    expect(kinds).toEqual([['fir', 6.5 * 45], ['fir', 270], ['conifer', 160], ['maples', 160]]);
  });
  it('are garden bushes of a colour of their own where gold or red ones were noted', () => {
    const [gold, red, pine] = [...hedges.seedlings([[0, 0, 'gold bush', 1, 1.3], [5, 0, 'red bush', 1.4, 1.7], [9, 0, 'pine', 1.5, 1.5], [9, 9, 'thuja', 2, 1]])];
    expect([gold!.kind, red!.kind, pine!.kind, pine!.tone]).toEqual(['garden', 'garden', 'conifer', undefined]); expect(gold!.wide / gold!.high).toBeGreaterThan(1.5);
    expect(gold!.tone![1]).toBeGreaterThan(2 * gold!.tone![2]); expect(red!.tone![0]).toBeGreaterThan(2 * red!.tone![1]);
  });
});

describe('hedges', () => {
  const bend: [number, number][] = [[0, 0], [1, 0], [2, 0.1], [2.9, 0.5], [3.5, 1.3]], on: [number, number][] = [[3.5, 1.3], [3.7, 2.3], [3.7, 3.3]];
  it('go on from piece to piece without a gap', () => {
    const [a, b, c] = hedges.runs([['green wall', 1.5, 1, bend], ['green wall', 1.5, 1, on], ['green wall', 1.2, 1, on]]);
    expect(a!.before).toBeUndefined(); expect(a!.after).toEqual(on[1]); expect(b!.before).toEqual(bend.at(-2)); expect(b!.after).toBeUndefined(); expect(c!.before).toBeUndefined();
    const end = hedges.rings(a!, 0.3).at(-1)!, start = hedges.rings(b!, 0.3)[0]!;
    expect(start.p).toEqual(end.p); expect(start.wide).toBeCloseTo(end.wide, 9); for (const k of [0, 1] as const) expect(start.d[k]).toBeCloseTo(end.d[k], 9);
    expect(b!.from).toBeCloseTo(a!.from + end.u, 9);
  });
  it('have one skin around their bends, low or high', () => {
    for (const high of [1.5, 5]) {
      const runs = hedges.runs([['green wall', high, 1.2, bend], ['green wall', high, 1.2, on]]), rims = runs.map((r) => {
        const all = new Map<string, InstanceType<typeof Buf>>(), buf = (m: string) => { let b = all.get(m); if (!b) all.set(m, (b = new Buf())); return b; };
        fences.clipped(buf, r, high, 1.2, () => 0, () => 0.5);
        const pos = all.get('leaf')!.pos.all, at = new Set<string>(); for (let i = 0; i < pos.length; i += 3) at.add([pos[i]!, pos[i + 1]!, pos[i + 2]!].map((v) => v.toFixed(4)).join(' '));
        return at;
      });
      expect([...rims[0]!].filter((p) => rims[1]!.has(p)).length, `${high} m`).toBeGreaterThanOrEqual(12);
    }
  });
  it('of the open map are cut where a drive passes, and left out where a noted one stands', () => {
    const line: [number, number][] = [[0, 0], [40, 0]], list = hedges.mapped([line], [['green wall', 1.9, 1, [[0, 0.5], [1, 0.5], [2, 0.5]]]], (e) => e > 19.5 && e < 23.5), at = list.flatMap((h) => h[3].map((p) => p[0]));
    expect(Math.min(...at)).toBe(3); expect(Math.max(...at)).toBe(40);
    expect(at.some((e) => e > 19.5 && e < 23.5)).toBe(false);
    const goes = hedges.runs(list); expect(goes.filter((r) => !r.before).length).toBe(2); expect(goes.filter((r) => !r.after).length).toBe(2);
  });
  it('grow into thickets one cannot look through, if nobody clips them', () => {
    const line: [number, number][] = Array.from({ length: 41 }, (_, i) => [i, Math.sin(i / 9) * 2]), all: Hedge[] = [['thicket', 4.5, 3, line], ['bushes', 1.4, 1.2, line], ['lilac', 2.5, 2, line], ['green wall', 2, 1, line]];
    for (const h of all) {
      const list = [...hedges.sprouts([h])];
      if (h[0] === 'green wall') { expect(list).toEqual([]); continue; }
      for (let x = 0.5; x < 40; x += 0.25) expect(list.some((t) => Math.abs(t.e - x) < t.wide * 0.45), `${h[0]} at ${x}`).toBe(true);
      const wood = h[0] === 'thicket', out = list.filter((t) => t.high > h[1] * 1.15).length / list.length;
      for (const t of list) { expect(t.high).toBeGreaterThan(h[1] * (wood ? 0.44 : 0.55)); expect(t.high).toBeLessThan(h[1] * (wood ? 1.7 : 1.15)); }
      expect(out > 0.05 && out < 0.3, `${h[0]}: ${out} stand out`).toBe(wood); // young trees come up out of a thicket, but not out of bushes
      expect([...hedges.sprouts([h])]).toEqual(list);
    }
  });
});
