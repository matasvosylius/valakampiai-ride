import { describe, expect, it } from 'vitest';
import { FACES, Stop, type Verge, flowing } from '../src/ride/stop';

const VERGE: Verge = { right: 3.6, along: 2.8, grass: 1.2 };
/** Steps on for `seconds`, and hands every picture to `look`. */
function go(s: Stop, seconds: number, o: { speed?: number; pedals?: boolean; verge?: Verge | null; clear?: () => boolean } = {}, look: (s: Stop, t: number) => void = () => {}) {
  for (let k = 1; k <= seconds * 60; k++) { s.step(1 / 60, o.speed ?? 0, o.pedals ?? false, () => (o.verge === undefined ? VERGE : o.verge), o.clear ?? (() => true)); look(s, k / 60); }
}

describe('coming to a stand', () => {
  it('puts a foot down, and takes it up again to ride off', () => {
    const s = new Stop();
    go(s, 1); expect(s.foot).toBe(1); expect(s.holds).toBe(true); expect(s.away).toBeNull();
    go(s, 0.5, { pedals: true }); expect(s.foot).toBe(0); expect(s.holds).toBe(false);
  });
  it('gets off after a while, walks to the trees, stays there, comes back and waits', () => {
    const s = new Stop(), seen = { far: 0, stood: 0, lay: 0, jump: 0, spin: 0 };
    let last: { right: number; along: number; turn: number; br: number; roll: number } | null = null, back = 0;
    go(s, 45, {}, (_s, t) => {
      const a = s.away;
      if (!a) { if (seen.stood && !back) back = t; last = null; return; }
      seen.far = Math.max(seen.far, a.body.right); seen.lay = Math.max(seen.lay, a.bike.roll);
      if (a.relieve > 0.9) { seen.stood += 1 / 60; expect(Math.abs(a.body.turn - FACES)).toBeLessThan(0.05); expect(a.stride).toBeCloseTo(0); }
      const now = { right: a.body.right, along: a.body.along, turn: a.body.turn, br: a.bike.right, roll: a.bike.roll };
      if (last) { seen.jump = Math.max(seen.jump, Math.hypot(now.right - last.right, now.along - last.along) * 60, Math.abs(now.br - last.br) * 60); seen.spin = Math.max(seen.spin, Math.abs(now.turn - last.turn) * 60); }
      last = now;
    });
    expect(seen.far).toBeCloseTo(3.6, 1);
    expect(seen.lay).toBeGreaterThan(1.2);
    expect(seen.stood).toBeGreaterThan(9); expect(seen.stood).toBeLessThan(14);
    expect(seen.jump).toBeLessThan(2.2); expect(seen.spin).toBeLessThan(6);
    expect(back).toBeGreaterThan(20); expect(back).toBeLessThan(32);
    // Then they just wait, a foot on the ground.
    expect(s.away).toBeNull(); expect(s.foot).toBe(1);
  });
  it('comes back within a few seconds when the pedals turn, from any moment', () => {
    for (let after = 3.6; after < 30; after += 1.7) {
      const s = new Stop();
      go(s, after);
      let free = 0;
      go(s, 6, { pedals: true }, (_s, t) => { if (!free && !s.holds) free = t; });
      expect(free).toBeGreaterThan(0); expect(free).toBeLessThan(4.2);
    }
  });
  it('waits beside the road while somebody comes by', () => {
    const s = new Stop();
    go(s, 14);
    go(s, 6, { pedals: true, clear: () => false });
    expect(s.away).not.toBeNull(); expect(s.waits).toBe(true); expect(s.aside).toBeGreaterThan(0.6);
    go(s, 3, { pedals: true });
    expect(s.away).toBeNull(); expect(s.waits).toBe(false);
  });
  it('stays on the bike where there is nowhere to go, and does not go again at once', () => {
    const s = new Stop();
    go(s, 30, { verge: null }); expect(s.away).toBeNull(); expect(s.foot).toBe(1);
    const q = new Stop();
    go(q, 40); expect(q.away).toBeNull();
    go(q, 3, { speed: 8, pedals: true }); go(q, 20); expect(q.away).toBeNull();
    go(q, 150, { speed: 8, pedals: true }); go(q, 6); expect(q.away).not.toBeNull();
  });
  it('stops at once when asked, although the pedals still turn for a moment', () => {
    const s = new Stop();
    s.reset(); go(s, 5, { speed: 9, pedals: true });
    s.ask();
    expect(s.asked).toBe(true);
    s.step(1 / 60, 9, true, () => VERGE, () => true);
    expect(s.brake).toBeGreaterThan(1.5); expect(s.pulls).toBe(true);
    go(s, 2, { speed: 0, pedals: true }); expect(s.away).not.toBeNull();
    // Asked again, or pedalling once more, they come back.
    s.ask(); go(s, 5); expect(s.away).toBeNull();
  });
  it('rides on by themself after the break if the pedals never stopped, and hurries back when pushed harder', () => {
    const s = new Stop();
    s.reset(); go(s, 5, { speed: 9, pedals: true });
    s.ask(); go(s, 2, { speed: 0, pedals: true }); expect(s.away).not.toBeNull();
    go(s, 60, { speed: 0, pedals: true });
    expect(s.away).toBeNull(); expect(s.holds).toBe(false); expect(s.foot).toBe(0);
    s.ask(); go(s, 12, { speed: 0, pedals: true }); expect(s.away).not.toBeNull();
    s.heed(); go(s, 6, { speed: 0, pedals: true }); expect(s.away).toBeNull(); expect(s.holds).toBe(false);
    // Nor do they stay where there was no place to go.
    s.ask(); go(s, 3, { speed: 0, pedals: true, verge: null }); expect(s.refused).toBe(true);
    go(s, 1, { speed: 0, pedals: true }); expect(s.holds).toBe(false);
  });
  it('is called off by pedalling again, and says so where there is no place', () => {
    const s = new Stop();
    s.ask(); go(s, 1, { speed: 6 }); go(s, 0.1, { speed: 5, pedals: true });
    expect(s.asked).toBe(false); expect(s.brake).toBe(0);
    s.ask(); go(s, 2, { verge: null });
    expect(s.refused).toBe(true); expect(s.away).toBeNull(); expect(s.asked).toBe(false);
  });
  it('waits at the start with a foot down, and nobody has to go in the first minute', () => {
    const s = new Stop();
    s.reset(); expect(s.holds).toBe(true);
    go(s, 60); expect(s.away).toBeNull(); expect(s.way).toBe(0);
    go(s, 1, { pedals: true }); expect(s.holds).toBe(false);
  });
  it('brakes gently when rolling on slowly without pedalling, but not on a fast descent', () => {
    const s = new Stop();
    go(s, 6, { speed: 9 }); expect(s.brake).toBe(0);
    go(s, 0.2, { speed: 3 }); expect(s.brake).toBeGreaterThan(0.3); expect(s.brake).toBeLessThan(1);
  });
});

it('flows only while they stand by the trees, comes and goes softly, and is over before they walk back', () => {
  expect(flowing(0)).toBe(0); expect(flowing(4)).toBe(1); expect(flowing(10.5)).toBeCloseTo(0);
  for (let t = 0; t < 11; t += 0.02) { expect(flowing(t)).toBeGreaterThanOrEqual(0); expect(flowing(t)).toBeLessThanOrEqual(1); expect(Math.abs(flowing(t + 0.02) - flowing(t))).toBeLessThan(0.08); }
  const s = new Stop(), verge = { right: 3.2, along: 5.5, grass: 1.7 };
  s.reset(); s.ask();
  let ran = 0;
  for (let k = 0; k < 60 * 60; k++) { s.step(1 / 60, 0, false, () => verge, () => true); if (s.away && s.away.flow > 0) { ran += 1 / 60; expect(s.away.relieve).toBeGreaterThan(0.85); expect(s.away.stride).toBeLessThan(0.01); } }
  expect(ran).toBeGreaterThan(6); expect(ran).toBeLessThan(10);
});
