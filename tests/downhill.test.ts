import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER, gathering, resistance, stepSpeed } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
const KG = DEFAULT_RIDER.riderKg + DEFAULT_RIDER.bikeKg, G = 9.81;

/**
 * A trainer on the hills: its wheel counts as 20 kg, it is told something once a second and does it a little later, and the legs steer
 * towards the watts of the plan. `told` can change what it is told. Gives the most its wheel was ahead of the bike in the game, in km/h, the same from two seconds after a sprint, how fast its wheel got, and the least there was to push against.
 */
function ride(from: number, seconds: number, draft: number, plan: (t: number) => number, told: (grade: number, s: Session) => number = (g) => g, difficulty = 1) {
  const s = new Session(route, DEFAULT_RIDER, null, null, 0, from), h = 0.02, late: [number, number][] = [];
  let slowest = Infinity, wheel = 9.5, brake = 20, legs = 18, grade = route.grade(from), power = 180, most = 0, after = 0, top = 0, least = Infinity, lightest = Infinity;
  s.speed = 9.5; s.draft = draft;
  for (let i = 0; i < seconds / h; i++) {
    const t = i * h;
    legs += (plan(t) / Math.max(wheel, 2) - legs) * (h / 1.2);
    power += (legs * wheel - power) * (h / 0.5);
    if (i % 12 === 0) s.reading({ power, cadence: 85 }, true);
    s.advance(h, t);
    if (i % 50 === 0) { const c = s.command(difficulty); expect(c.kind).toBe('grade'); if (c.kind === 'grade') { late.push([t + 0.7, told(c.grade, s)]); lightest = Math.min(lightest, c.grade - s.grade); } }
    while (late.length && late[0]![0] <= t) grade = late.shift()![1];
    brake += (Math.max(0, resistance(wheel, grade, { ...DEFAULT_RIDER, cda: s.cda })) - brake) * (h / 0.35);
    wheel += ((legs * DEFAULT_RIDER.efficiency - brake) / 20) * h;
    if (t > 17) after = Math.max(after, (wheel - s.speed) * 3.6);
    if (t > 3) { most = Math.max(most, (wheel - s.speed) * 3.6); top = Math.max(top, wheel * 3.6); least = Math.min(least, brake); slowest = Math.min(slowest, wheel * 3.6); }
  }
  return { most, after, lightest, top, least, slowest, s };
}
/** Turns of the pedals in a minute in the last gear of most road bikes, 50 to 11. */
const inLastGear = (kmh: number) => kmh / 3.6 / 2.105 / (50 / 11) * 60;
const slopeOnly = (_: number, s: Session) => s.grade, afterSprint = (t: number) => (t < 5 ? 200 : t < 15 ? 650 : 270);

describe('the trainer on a downhill', () => {
  it('does not run away from the legs after a sprint, behind a wheel, down to the car park', () => {
    const now = ride(3480, 45, 0.28, afterSprint), before = ride(3480, 45, 0.28, afterSprint, slopeOnly);
    expect(before.after).toBeGreaterThan(4);
    expect(now.after).toBeLessThan(0.5);
    expect(now.most).toBeLessThan(before.most - 2);
  });
  it('nor alone at a steady pace', () => {
    const now = ride(3480, 55, 0, () => 200), before = ride(3480, 55, 0, () => 200, slopeOnly);
    expect(now.most).toBeLessThan(0.6 * before.most);
  });
  it('always leaves something to push against, at a cadence that legs can turn in the last gear', () => {
    for (const [draft, plan, most] of [[0, () => 180, 75], [0.28, () => 180, 82], [0.28, afterSprint, 92]] as const) {
      const now = ride(3480, 60, draft, plan);
      expect(inLastGear(now.top)).toBeLessThan(most);
      expect(now.least).toBeGreaterThan(6);
    }
    expect(inLastGear(ride(3480, 60, 0.28, afterSprint, slopeOnly).top)).toBeGreaterThan(105);
  });
  it('gets half of a downhill, all of a climb, and changes nothing about the speed in the game', () => {
    for (const at of [300, 3480, 3850, 5000]) {
      const s = new Session(route, DEFAULT_RIDER, null, null, 0, at);
      expect(s.felt).toBeCloseTo(s.grade > 0 ? s.grade : s.grade / 2, 9);
    }
    const s = new Session(route, DEFAULT_RIDER, null, null, 0, 3800);
    let v = (s.speed = 11);
    for (let i = 0; i < 100; i++) { s.reading({ power: 200, cadence: 85 }, true); v = stepSpeed(v, 200, s.grade, 0.1, DEFAULT_RIDER); s.advance(0.1, i / 10); }
    expect(s.speed).toBeCloseTo(v, 6);
  });
  it('is softer uphill and downhill at half the difficulty, and still doesn’t run away after a sprint', () => {
    const at = (from: number, plan: (t: number) => number, d: number) => ride(from, 60, 0.28, plan, undefined, d);
    expect(at(100, () => 250, 0.5).slowest).toBeGreaterThan(at(100, () => 250, 1).slowest + 4);
    const down = at(3480, afterSprint, 0.5);
    expect(down.top).toBeLessThan(at(3480, afterSprint, 1).top);
    expect(down.least).toBeGreaterThan(at(3480, afterSprint, 1).least);
    expect(down.after).toBeLessThan(0.5);
  });
  it('is never lighter than the slope, and is the slope alone once the speed is steady or falls', () => {
    const { lightest } = ride(100, 70, 0, () => 250);
    expect(lightest).toBeGreaterThanOrEqual(0);
    expect(gathering(9, 250, 0.05, DEFAULT_RIDER)).toBe(0);
    const v = 10, steady = (v * resistance(v, 0, DEFAULT_RIDER)) / DEFAULT_RIDER.efficiency;
    expect(gathering(v, steady, 0, DEFAULT_RIDER)).toBeCloseTo(0, 6);
    expect(gathering(v, steady, -0.03, DEFAULT_RIDER)).toBeCloseTo(0.03, 3);
    expect(gathering(v, steady + 100 / DEFAULT_RIDER.efficiency, 0, DEFAULT_RIDER)).toBeCloseTo(100 / v / KG / G, 6);
  });
  it('sets off as easily as before, and adds nothing while they brake or stand', () => {
    const s = new Session(route, DEFAULT_RIDER, null, null, 0, 200);
    for (let t = 0; t < 4; t += 0.25) { s.reading({ power: 150, cadence: 60 }, true); s.advance(0.25, t); if (s.speed < 4) { const c = s.command(1); if (c.kind === 'grade') expect(c.grade).toBeCloseTo(s.grade, 6); } }
    const { s: fast } = ride(3480, 14, 0, afterSprint);
    fast.brake = 3;
    for (let t = 14; t < 20; t += 0.25) { fast.reading({ power: 0, cadence: 0 }, true); fast.advance(0.25, t); }
    const c = fast.command(1); if (c.kind === 'grade') expect(c.grade - fast.felt).toBeLessThan(0.001);
  });
});
