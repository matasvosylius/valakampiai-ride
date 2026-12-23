import { describe, expect, it } from 'vitest';
import { Saddle } from '../src/ride/saddle';

/** Rides `sec` seconds; the numbers may change with time. Returns what they did, second by second. */
function ride(s: Saddle, sec: number, share: number | ((t: number) => number), o: { cadence?: number; grade?: number; speed?: number; free?: boolean } = {}, dt = 1 / 60) {
  const seen: string[] = [];
  for (let t = 0; t < sec - 1e-9; t += dt) { s.step(dt, typeof share === 'number' ? share : share(t), o.cadence ?? 90, o.grade ?? 0, o.speed ?? 10, o.free ?? true); if (Math.floor(t + dt) > Math.floor(t)) seen.push(s.doing); }
  return seen;
}

describe('out of the saddle', () => {
  it('stays seated at a normal effort, also on a climb', () => {
    const s = new Saddle();
    ride(s, 60, 0.9); ride(s, 60, 1.05, { grade: 0.04 });
    expect(s.up).toBe(0); expect(s.low).toBe(0);
  });
  it('sprints within a second and a half of the watts, and sits down soon after', () => {
    const s = new Saddle();
    ride(s, 5, 0.9); ride(s, 1.5, 2.4);
    expect(s.doing).toBe('sprints'); expect(s.up).toBeGreaterThan(0.95); expect(s.low).toBeGreaterThan(0.95);
    ride(s, 2.5, 0.6);
    expect(s.up).toBe(0); expect(s.low).toBe(0);
  });
  it('does not jump up for a single odd reading, nor bob up and down round the limit', () => {
    const s = new Saddle();
    ride(s, 5, 1); ride(s, 0.25, 2.2); ride(s, 1, 1);
    expect(s.up).toBe(0);
    // Real watts swing by a tenth from one second to the next.
    const seen = ride(new Saddle(), 20, (t) => 1.62 + 0.16 * Math.sin(t * 5));
    expect(seen.filter((d, i) => i > 0 && d !== seen[i - 1]).length).toBeLessThanOrEqual(1);
  });
  it('sits down when it lasts too long, but stays low', () => {
    const s = new Saddle();
    ride(s, 32, 1.8);
    expect(s.doing).toBe('sprints'); expect(s.up).toBe(0); expect(s.low).toBe(1);
  });
  it('stands on a climb for a while, hands on the hoods, and then sits for a while', () => {
    const s = new Saddle(), seen = ride(s, 90, 1.3, { grade: 0.045, cadence: 70, speed: 6 }), up = seen.filter((d) => d === 'climbs').length;
    expect(up).toBeGreaterThan(25); expect(up).toBeLessThan(60); expect(s.low).toBe(0);
  });
  it('stands to get going, and sits once it rolls', () => {
    const s = new Saddle();
    ride(s, 2, 1, { speed: 2, cadence: 50 }); expect(s.doing).toBe('climbs');
    ride(s, 2, 1, { speed: 7 }); expect(s.up).toBe(0);
  });
  it('sits while waving, resting, turning round or coasting, whatever the watts say', () => {
    const s = new Saddle();
    ride(s, 3, 2.4); ride(s, 1.2, 2.4, { free: false }); expect(s.up).toBe(0);
    ride(s, 3, 2.4); ride(s, 1.2, 2.4, { cadence: 0 }); expect(s.up).toBe(0);
  });
  it('does the same at every frame rate', () => {
    for (const dt of [1 / 120, 1 / 30, 1 / 12]) { const s = new Saddle(); ride(s, 1.6, 2.4, {}, dt); expect(s.up).toBeGreaterThan(0.9); }
  });
});
