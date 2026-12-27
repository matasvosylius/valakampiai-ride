import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildBike, type Bike } from '../src/world/bike';
import { net, type Bucket, type Mesh } from '../src/world/solid';

/** How often each edge is used, without the direction. In a closed skin every edge belongs to two triangles. */
function edges(m: Mesh) {
  const n = new Map<string, number>();
  for (let k = 0; k < m.i.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const p = m.i[k + a]!, q = m.i[k + b]!, key = p < q ? `${p}-${q}` : `${q}-${p}`; n.set(key, (n.get(key) ?? 0) + 1); }
  return n;
}

describe('a skin drawn from a field', () => {
  const r = 0.03, ball = net((x, y, z) => Math.hypot(x, y, z) - r, [-0.04, 0.04], [-0.04, 0.04], 0.04, 0.004);
  it('lies on the field, and faces out', () => {
    for (let k = 0; k < ball.p.length; k += 3) expect(Math.abs(Math.hypot(ball.p[k]!, ball.p[k + 1]!, ball.p[k + 2]!) - r)).toBeLessThan(1e-4);
    const v = (i: number) => new THREE.Vector3().fromArray(ball.p, i * 3);
    for (let k = 0; k < ball.i.length; k += 3) { const [a, b, c] = [v(ball.i[k]!), v(ball.i[k + 1]!), v(ball.i[k + 2]!)]; const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.length() > 1e-9) expect(n.dot(a)).toBeGreaterThan(0); }
  });
  it('is open only along the middle, where its mirror image joins on', () => {
    let open = 0;
    for (const [key, n] of edges(ball)) { expect(n).toBeLessThanOrEqual(2); if (n === 1) { open++; for (const i of key.split('-')) expect(ball.p[+i * 3]).toBe(0); } }
    expect(open).toBeGreaterThan(20);
  });
});

describe('the bikes', () => {
  const build = (kind: Bike) => {
    const parts: Mesh[] = [], bucket = { add: (m: Mesh) => { parts.push(m); } } as unknown as Bucket;
    buildBike(kind, { hard: bucket, spokes: bucket, blur: bucket, chain: bucket, screen: bucket }, new THREE.Matrix4());
    return parts;
  };
  it.each(['own', 'road', 'tt', 'aero', 'light'] as const)('%s: every part has a shape, and none is too heavy to draw', (kind) => {
    const parts = build(kind);
    let triangles = 0;
    for (const m of parts) { expect(m.i.length).toBeGreaterThan(0); expect(m.p.every(Number.isFinite)).toBe(true); expect(Math.max(...m.i)).toBeLessThan(m.p.length / 3); triangles += m.i.length / 3; }
    expect(triangles).toBeLessThan(60_000);
  });
});
