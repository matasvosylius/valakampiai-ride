import { describe, expect, it } from 'vitest';
import { skyAt, skyLight } from '../src/world/sky';

describe('the sky of a summer late afternoon', () => {
  const light = skyLight(19.07), sum = (c: number[]) => c[0]! + c[1]! + c[2]!;
  it('is deep blue overhead and pale low down', () => {
    const top = skyAt(light, 90, 85), low = skyAt(light, 90, 2);
    expect(top[2] / top[0]).toBeGreaterThan(3);
    expect(low[2] / low[0]).toBeLessThan(2);
    expect(sum(low)).toBeGreaterThan(3 * sum(top));
  });
  it('is brighter and warmer towards the sun', () => {
    const near = skyAt(light, 5, 3), far = skyAt(light, 120, 3);
    expect(sum(near)).toBeGreaterThan(1.5 * sum(far));
    expect(near[0] / near[2]).toBeGreaterThan(1.3 * (far[0] / far[2]));
  });
  it('has a golden sun, and a whiter one at noon', () => {
    const [r, g, b] = light.sun, noon = skyLight(58).sun;
    expect(r).toBe(1);
    expect(g).toBeGreaterThan(b);
    expect(b).toBeLessThan(0.65);
    expect(noon[2]).toBeGreaterThan(b + 0.15);
  });
  it('changes smoothly, without a step anywhere', () => {
    for (const el of [1, 5, 19, 45]) for (let r = 2; r < 178; r++) {
      const a = sum(skyAt(light, r, el)), b = sum(skyAt(light, r + 1, el));
      expect(Math.abs(a - b) / a).toBeLessThan(0.06);
    }
  });
});
