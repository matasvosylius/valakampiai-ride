import { describe, expect, it } from 'vitest';
import { Buf, Frame } from '../src/world/buildings';
import { build, size, type Part } from '../src/world/made';

const one = (part: Part) => { const b = new Buf(); build({ paint: b, metal: b, wood: b, plain: b, brick: b, glass: b, mesh: b }, new Frame([10, 5, -20], [1, 0, 0], [0, 1, 0]), [part]); return b.geometry(); };
const parts: Record<string, [Part, low: number, high: number, wide: number]> = {
  box: [['box', 'paint', '#ffffff', 1, 0.5, 0, 2, 3, 1], 0.5, 3.5, 2],
  'turned box': [['box', 'paint', '#ffffff', 0, 0, 0, 1, 1, 4, 90], 0, 1, 2],
  post: [['post', 'metal', '#ffffff', 0, 0, 0, 0.1, 4, 0.05], 0, 4, 0.1],
  bar: [['bar', 'wood', '#ffffff', 0.05, -1, 1, 0, 1, 1, 0], 0.95, 1.05, 1],
  roof: [['roof', 'paint', '#ffffff', 0, 3, 0, 6, 1, 4], 3, 4.06, 3],
  hip: [['hip', 'paint', '#ffffff', 0, 3, 0, 6, 1.5, 4], 2.91, 4.5, 3],
  slope: [['slope', 'paint', '#ffffff', 0, 3, 0, 6, 1, 4], 3, 4.08, 3],
  'upright boards': [['boards', 'wood', '#ffffff', -2, 0, 2, 0, 0.2, 1.5, 0.12, 0.03], 0.2, 1.7, 2],
  'level boards': [['boards', 'wood', '#ffffff', -2, 0, 2, 0, 0.9, 1.6, 0.12, 0.03, 1], 0.9, 2.5, 2],
  ball: [['ball', 'plain', '#ffffff', 0, 1, 0, 0.5, 1, 0.5], 0, 2, 0.5],
};

describe('things put together from parts', () => {
  for (const [name, [part, low, high, wide]] of Object.entries(parts)) it(`gives a ${name} its size, and every face looks outwards`, () => {
    const s = size([part], () => new Buf()); expect(s.low).toBeCloseTo(low, 0.7); expect(s.high).toBeCloseTo(high, 0.7); expect(s.wide).toBeCloseTo(wide, 0.7);
    const g = one(part), p = g.getAttribute('position'), n = g.getAttribute('normal'), idx = g.getIndex()!, v = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [v(idx.getX(t)), v(idx.getX(t + 1)), v(idx.getX(t + 2))], u = b.map((q, k) => q - a[k]!), w = c.map((q, k) => q - a[k]!);
      const x = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...x); if (l < 1e-6) continue;
      const i = idx.getX(t); expect((x[0]! * n.getX(i) + x[1]! * n.getY(i) + x[2]! * n.getZ(i)) / l).toBeGreaterThan(0.3);
    }
  });
});
