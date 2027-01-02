import { describe, expect, it } from 'vitest';
import { readings, RecentWatts } from '../src/ui/gauge';

/** Pushes `watts(second)` for `sec` seconds at `fps` pictures a second and returns what the screen says at the end. */
function shown(sec: number, watts: (t: number) => number, fps = 60, recent = new RecentWatts(), from = 0) {
  let now = from;
  for (let i = 0; i < sec * fps; i++) { now = from + (i * 1000) / fps; recent.add(now, watts(i / fps)); }
  return recent.mean(now);
}

describe('the watts on the screen', () => {
  it('are the mean of the last three seconds, on slow and on fast screens', () => {
    for (const fps of [20, 60, 120, 240]) {
      expect(shown(10, () => 200, fps)).toBeCloseTo(200, 3);
      // From 200 to 260 W: a third of the way after one second, all of it after three.
      expect(Math.abs(shown(11, (t) => (t < 10 ? 200 : 260), fps) - 220)).toBeLessThan(1.5);
      expect(shown(13, (t) => (t < 10 ? 200 : 260), fps)).toBeCloseTo(260, 3);
    }
  });
  it('hardly move when the pushes are uneven', () => {
    const recent = new RecentWatts(), seen: number[] = [];
    for (let i = 0; i < 600; i++) { recent.add(i * 16, 200 + 40 * Math.sin((i * 16) / 110)); if (i > 200) seen.push(recent.mean(i * 16)); }
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(8);
  });
  it('are right from the first moment, and forget the ride before', () => {
    const recent = new RecentWatts();
    expect(recent.mean(0)).toBe(0);
    shown(5, () => 300, 60, recent);
    recent.clear();
    expect(shown(0.5, () => 150, 60, recent, 5100)).toBeCloseTo(150, 3);
  });
  it('fall to nothing within three seconds of the last push', () => expect(shown(13.1, (t) => (t < 10 ? 250 : 0))).toBe(0));
});

describe('the computer on the handlebar', () => {
  it('has the rounded numbers of the screen, and a new set only when one of them changes', () => {
    const a = readings({ watts: 0, cadence: 0, speed: 0 }, 230.4, 86.6, 8.111);
    expect(a).toEqual({ watts: 230, cadence: 87, speed: 29.2 });
    expect(readings(a, 229.9, 87.2, 8.114)).toBe(a);
    expect(readings(a, 231.2, 87.2, 8.114)).toEqual({ ...a, watts: 231 });
  });
});
