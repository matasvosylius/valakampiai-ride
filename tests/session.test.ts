import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';
import type { Workout } from '../src/workouts/parse';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
const T0 = 1_750_000_000;
const ride = (seconds: number, watts: number, o: { dt?: number; workout?: Workout; ghost?: number } = {}) => {
  const s = new Session(route, DEFAULT_RIDER, o.ghost === undefined ? null : route.data.ghost[o.ghost]!, o.workout ?? null, T0);
  const dt = o.dt ?? 1 / 60;
  let t = 0;
  while (t < seconds - 1e-9) { t += dt; s.reading({ power: watts, cadence: 85 }); s.advance(dt, t); }
  return s;
};

describe('session', () => {
  it('counts laps and starts each lap clock at the line', () => {
    const s = ride(1300, 180);
    expect(s.laps.length).toBe(2);
    expect(s.laps[0]! + s.laps[1]! + s.lapTime).toBeCloseTo(1300, 0);
    // The second lap has a flying start, so it is the quicker one.
    expect(s.laps[1]!).toBeLessThan(s.laps[0]!);
    expect(s.laps[1]!).toBeGreaterThan(570);
    expect(s.laps[1]!).toBeLessThan(660);
  });

  it('gives the same ride whether frames are smooth or the tab was slow', () => {
    const a = ride(300, 200), b = ride(300, 200, { dt: 1 });
    expect(Math.abs(a.distance - b.distance) / a.distance).toBeLessThan(0.002);
  });

  it('counts the time on the move by itself, without breaks and pauses', () => {
    const s = ride(300, 180), on = s.riding, go = (seconds: number, watts: number) => { for (let i = 0; i < seconds * 10; i++) { s.reading({ power: watts, cadence: watts ? 85 : 0 }); s.advance(0.1, 300 + i / 10); } };
    expect(on).toBeCloseTo(300, 0);
    // Standing at the bus stop: the lap goes on, the riding time doesn't.
    s.hold = true; go(60, 0);
    expect([s.riding, s.elapsed]).toEqual([on, expect.closeTo(360, 1)]);
    s.hold = false; s.paused = true; go(60, 180);
    expect(s.riding).toBe(on);
    s.paused = false; go(60, 180);
    expect(s.riding - on).toBeGreaterThan(58);
    // Rolling without pedalling is riding as well.
    const before = s.riding; go(5, 0);
    expect(s.riding - before).toBeCloseTo(5, 1);
    expect(s.summary().seconds).toBe(s.riding);
  });

  it('knows the average watts on the way, the same number as at the end, and leaves pauses out', () => {
    const s = new Session(route, DEFAULT_RIDER, null, null, 0); let t = 0;
    const go = (seconds: number, power: number) => { for (let k = 0; k < seconds; k++) { s.reading({ power, cadence: 85 }, true); s.advance(1, ++t); } };
    expect(s.average).toBe(0); go(60, 300); expect(s.average).toBeCloseTo(300, 6); go(60, 100); expect(Math.abs(s.average - 200)).toBeLessThan(1);
    const was = s.average; s.paused = true; go(60, 250); s.paused = false; expect(s.average).toBe(was);
    go(120, 0); expect(Math.abs(s.average - 100)).toBeLessThan(1); expect(s.summary().avgPower).toBe(s.average);
  });
  it('records one sample a second with rising times, also across a pause', () => {
    const s = ride(30, 150);
    s.paused = true;
    s.advance(60, 90);
    expect(s.elapsed).toBeCloseTo(30, 1);
    s.paused = false;
    for (let t = 91; t <= 100; t++) { s.reading({ power: 150 }); s.advance(1, t); }
    expect(s.samples.length).toBeGreaterThanOrEqual(39);
    expect(s.samples.length).toBeLessThanOrEqual(42);
    for (let i = 1; i < s.samples.length; i++) expect(s.samples[i]!.time).toBeGreaterThan(s.samples[i - 1]!.time);
    expect(s.samples.at(-1)!.time).toBe(T0 + 100);
  });

  it('coasts to a stop when the trainer goes silent', () => {
    const s = ride(60, 200);
    s.advance(4, 64);
    expect(s.power).toBe(0);
    const v = s.speed;
    s.advance(10, 74);
    expect(s.speed).toBeLessThan(v);
  });

  it('laps in the record cover every sample exactly once', () => {
    const s = ride(1300, 180), m = s.lapMarks();
    expect(m.length).toBe(3);
    expect(m[0]!.start).toBe(0);
    for (let i = 1; i < m.length; i++) expect(m[i]!.start).toBe(m[i - 1]!.end);
    expect(m.at(-1)!.end).toBe(s.samples.length);
  });

  it('gap to the ghost matches where the ghost is', () => {
    const s = ride(200, 260, { ghost: 0 }), gap = s.ghostGap()!;
    expect(Math.sign(gap)).toBe(Math.sign(s.distance - s.ghostAt()!));
    const slow = ride(200, 90, { ghost: 0 });
    expect(slow.ghostGap()!).toBeLessThan(0);
  });

  it('asks for hills without a workout, watts with one, and eases off when paused', () => {
    const s = ride(100, 180);
    expect(s.command(0.5)).toEqual({ kind: 'grade', grade: s.felt * 0.5 + s.weight });
    const w: Workout = { name: 'x', duration: 100, segments: [{ duration: 100, from: 210, to: 210 }] };
    const t = ride(20, 180, { workout: w });
    expect(t.command(1)).toEqual({ kind: 'power', watts: 210 });
    t.paused = true;
    expect(t.command(1)).toEqual({ kind: 'grade', grade: 0 });
    expect(ride(120, 180, { workout: w }).command(1).kind).toBe('grade');
  });

  it('climbs about 20 m a lap', () => {
    const s = ride(620, 180);
    expect(s.summary().ascent).toBeGreaterThan(14);
    expect(s.summary().ascent).toBeLessThan(26);
  });

  it('starts anywhere on the loop and counts laps from there', () => {
    const from = 3800, s = new Session(route, DEFAULT_RIDER, route.data.ghost[0]!, null, T0, from);
    expect(s.lapS).toBeCloseTo(from, 5);
    expect(s.distance).toBe(0);
    // The ghost sets off from the same place.
    expect(route.wrap(s.ghostAt()!)).toBeCloseTo(from, 0);
    expect(s.ghostGap()!).toBeCloseTo(0, 3);
    s.advance(1, 1);
    const [lat, lon] = route.latLon(from);
    expect(s.samples[0]!.lat).toBeCloseTo(lat, 3);
    expect(s.samples[0]!.lon).toBeCloseTo(lon, 3);
    expect(s.samples[0]!.distance).toBeLessThan(5);
    let t = 1;
    // Past the loop's own start line, but not yet round: still the first lap.
    while (s.distance < route.length - from + 200) { s.reading({ power: 200 }); s.advance(1, ++t); }
    expect(s.laps.length).toBe(0);
    expect(s.lapS).toBeLessThan(400);
    while (s.distance < route.length + 50) { s.reading({ power: 200 }); s.advance(1, ++t); }
    expect(s.laps.length).toBe(1);
    expect(Math.abs(s.lapS - from)).toBeLessThan(80);
  });
});
