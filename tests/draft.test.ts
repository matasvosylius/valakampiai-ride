import { describe, expect, it } from 'vitest';
import { shelter } from '../src/ride/draft';
import { DEFAULT_RIDER, steadySpeed } from '../src/ride/physics';
import { Session } from '../src/ride/session';
import { route } from './traffic-ride';

const me = { s: 100, x: 1.25 }, ahead = (d: number, side = 0) => ({ s: 100 + d, x: 1.25 + side });
describe('the wind shadow', () => {
  it('is strongest right behind a wheel and gone a dozen metres further back', () => {
    expect(shelter(me, [ahead(2.7)])).toBeCloseTo(0.34, 1);
    expect(shelter(me, [ahead(6)])).toBeGreaterThan(0.1);
    expect(shelter(me, [ahead(6)])).toBeLessThan(0.25);
    expect(shelter(me, [ahead(14.5)])).toBe(0);
  });
  it('is not there far to the side, tiny in front of a wheel, and a little less than nothing side by side', () => {
    expect(shelter(me, [ahead(3, 1.3)])).toBe(0);
    expect(shelter(me, [ahead(-2.7)])).toBeCloseTo(0.03, 2);
    expect(shelter(me, [ahead(0, 1.05)])).toBeCloseTo(-0.025, 3);
  });
  it('is bigger behind a moving bus than behind a car, and none behind one that stands', () => {
    const bus = (v: number, gap = 2) => ({ s: 100 + 0.9 + gap + 6, x: 1.6, v, len: 12, wide: 2.55 }), car = { s: 100 + 0.9 + 2 + 2.3, x: 1.6, v: 9, len: 4.6, wide: 1.86 }, rolling = { ...me, v: 9 };
    expect(shelter(rolling, [], [bus(9)])).toBeGreaterThan(0.45);
    expect(shelter(rolling, [], [bus(9)])).toBeLessThan(0.6);
    expect(shelter(rolling, [], [car])).toBeGreaterThan(0.15);
    expect(shelter(rolling, [], [car])).toBeLessThan(shelter(rolling, [], [bus(9)]));
    expect(shelter(rolling, [], [bus(9, 20)])).toBeLessThan(0.15);
    expect(shelter(rolling, [], [bus(0)])).toBe(0);
  });
  it('grows behind several, but never past 46 %', () => {
    expect(shelter(me, [ahead(2.7), ahead(5.4)])).toBeGreaterThan(shelter(me, [ahead(2.7)]));
    expect(shelter(me, [ahead(2.7), ahead(5.4), ahead(8), ahead(2.7, 0.2)])).toBeLessThanOrEqual(0.46);
  });
  it('makes a ride of the same power faster by a few kilometres an hour', () => {
    const alone = steadySpeed(200, 0, DEFAULT_RIDER) * 3.6, behind = steadySpeed(200, 0, { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * 0.66 }) * 3.6;
    expect(behind - alone).toBeGreaterThan(3);
    expect(behind - alone).toBeLessThan(6);
    const go = (draft: number) => { const s = new Session(route, DEFAULT_RIDER, null, null, 0, 0); s.draft = draft; for (let t = 1; t < 300; t++) { s.reading({ power: 200, cadence: 85 }); s.advance(1, t); } return s.distance; };
    expect(go(0.34)).toBeGreaterThan(go(0) * 1.05);
  });
});
