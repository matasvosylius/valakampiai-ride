import { describe, expect, it } from 'vitest';
import { ahead, HALT, joins, LINES, planned, SHORT, type Line } from '../src/ride/bus15';
import { Traffic } from '../src/ride/traffic';
import { dice, route, streets } from './traffic-ride';

const L = route.length, minutes = (h: number, m: number) => h * 60 + m;

describe.each(LINES)('bus $sign', (line: Line) => {
  it('stops one after the other, on its own way round, between the two corners', () => {
    const way = ahead(line.from, line.to, line.dir, L);
    let before = 0, time = -1;
    for (const [at, min] of line.stops) {
      const m = ahead(line.from, at, line.dir, L);
      expect(m).toBeGreaterThan(before); expect(m).toBeLessThan(way); expect(min).toBeGreaterThan(time);
      before = m; time = min;
    }
    expect(line.stops[0]![1]).toBe(0);
  });
  it('leaves in the order of the day, from early morning to late evening', () => {
    for (let i = 1; i < line.times.length; i++) expect(line.times[i]!).toBeGreaterThan(line.times[i - 1]!);
    expect(line.times[0]!).toBeGreaterThan(minutes(5, 0)); expect(line.times.at(-1)!).toBeLessThan(minutes(23, 30));
  });
  it('stands at every stop at the minute of the timetable', () => {
    for (const start of line.times) line.stops.forEach(([at, min], i) => {
      const p = planned(line, start, (start + min) * 60 + HALT / 2, L)!;
      expect(p.halted).toBe(true); expect(p.stop).toBe(i);
      expect(Math.abs(p.s - (at - line.dir * SHORT))).toBeLessThan(1e-6);
    });
  });
  it('moves on without jumps and at a speed a city bus can drive', () => {
    const start = line.times[4]!, first = joins(line, start, L);
    expect(planned(line, start, first - 1, L)).toBeNull();
    let last = planned(line, start, first + 0.01, L)!, t = first + 0.01;
    expect(ahead(line.from, last.s, line.dir, L)).toBeLessThan(1);
    for (;; t++) {
      const p = planned(line, start, t + 1, L);
      if (!p) break;
      const step = ahead(last.s, p.s, line.dir, L);
      expect(step < 1e-6 || step > L - 1e-6 ? 0 : step).toBeLessThan(60 / 3.6);
      last = p;
    }
    // It leaves the loop where it should, a few minutes after the last stop at most.
    expect(ahead(last.s, line.to, line.dir, L)).toBeLessThan(15);
    expect(t).toBeLessThan((start + line.stops.at(-1)![1] + 2) * 60);
  });
  it('is on time among other traffic', () => {
    // The rider rests where the bus never comes, so the bus has the road to itself apart from a few cars and bikes.
    const start = line.times[8]!, t = new Traffic(route, { humps: streets.humps.map((h) => h[0]), centre: streets.centre, crossings: [] }, dice(3)), rest = line.dir > 0 ? 1650 : 2300, late: number[] = [];
    t.clear(joins(line, start, L) - 40);
    let open = false;
    for (let k = 0; k < 13 * 60 * 30; k++) {
      t.update(1 / 30, rest, 0, [{ s: rest, v: 0, x: 1.25 }]);
      const bus = t.cars.find((c) => c.kind === 'bus' && c.sign === line.sign);
      if (bus && bus.doors > 0.5 && !open) {
        const i = line.stops.findIndex(([at]) => Math.min(ahead(at, bus.s + line.dir * SHORT, 1, L), ahead(bus.s + line.dir * SHORT, at, 1, L)) < 2);
        expect(i).toBe(late.length);
        late.push(t.clock - (start + line.stops[i]![1]) * 60);
      }
      open = !!bus && bus.doors > 0.5;
    }
    expect(late).toHaveLength(line.stops.length);
    // Joining out of the rider's sight costs it up to a minute and a half, and the timetable is a tight one.
    for (const v of late) { expect(v).toBeGreaterThan(-45); expect(v).toBeLessThan(200); }
  });
});
