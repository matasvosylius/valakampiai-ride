/** A way from one place to another, with a start line and a finish line: here a piece cut out of the Bezdonys loop. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PARTS } from '../src/board/compare';
// @ts-expect-error The server side is plain JavaScript without type declarations.
import * as server from '../server/board.mjs';
import { apart, Friend } from '../src/friends/friend';
import { Picture, type Pen } from '../src/loading/lap';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { BEYOND, Route, type RouteData } from '../src/ride/route';
import { Session, type Written } from '../src/ride/session';
import { sizeOf, type RoadFacts } from '../src/ride/traffic';
import { mirrored, Ways } from '../src/ride/turning';
import { LoopDrawing, wayNews } from '../src/ui/loop';
import type { StreetData } from '../src/world/paving';
import { dice } from './traffic-ride';

const read = <T>(f: string) => JSON.parse(readFileSync(`public/data/bezdonys/${f}`, 'utf8')) as T;
const whole = read<RouteData>('route.json'), world = read<{ roadLeft: number[]; roadRight: number[]; crossings: number[]; limits: [number, number][] }>('world.json'), streets = read<StreetData>('streets.json');
/** From this point of the loop on, so many points. The lines lie 1000 m from its ends. */
const FIRST = 1000, MANY = 3000, ds = whole.length / whole.x.length, cut = <T>(a: T[]) => a.slice(FIRST, FIRST + MANY), L = MANY * ds, START = 1000, FINISH = L - 1000;
const route = new Route({ ...whole, length: L, x: cut(whole.x), n: cut(whole.n), z: cut(whole.z), open: [START, FINISH] }), back = mirrored(route), loop = new Route(whole);
const here = (list: number[]) => list.map((s) => s - FIRST * ds).filter((s) => s > 0 && s < L), kinds = <T>(list: [number, T][]) => { const all = list.map(([s, v]): [number, T] => [s - FIRST * ds, v]), k = all.filter(([s]) => s <= 0).length - 1; return [[0, all[k]![1]] as [number, T], ...all.slice(k + 1).filter(([s]) => s < L)]; };
const facts: RoadFacts = { humps: here(streets.humps.map((h) => h[0])), centre: kinds(streets.centre), crossings: here(world.crossings), left: cut(world.roadLeft), right: cut(world.roadRight), limits: kinds(world.limits), buses: false };
const far = (a: { x: number; n: number }, b: { x: number; n: number }) => Math.hypot(a.x - b.x, a.n - b.n);

describe('a way that is no loop', () => {
  it('is the same road as in the loop it was cut from, and goes straight on beyond its ends', () => {
    for (const s of [0, 10.5, 2000, L - 3]) expect(far(route.at(s), loop.at(s + FIRST * ds))).toBeLessThan(0.01);
    for (let s = -300; s < L + 300; s += 1) expect(Math.abs(far(route.at(s), route.at(s + 1)) - 1)).toBeLessThan(0.05);
    for (const s of [-500, -1, L + 1, L + 500]) { const p = route.at(s); expect(p.z).toBeCloseTo(route.elevation(s < 0 ? 0 : L), 5); expect(Math.hypot(p.dx, p.dn)).toBeCloseTo(1, 5); }
  });
  it('knows its lines, and where one can be', () => {
    expect([route.lap, route.from, route.to]).toEqual([FINISH - START, START - BEYOND, FINISH + BEYOND]);
    expect([route.within(0), route.within(2000), route.within(1e6)]).toEqual([route.from, 2000, route.to]);
    expect([route.ahead(2000, 1500), route.close(10, L - 10), route.has(-1), route.has(L + 1), route.has(5)]).toEqual([-500, 10, false, false, true]);
    expect([route.lineNear(1200, 77), route.lineNear(L - 1200, 77), loop.lineNear(5, 77)]).toEqual([START, FINISH, 77]);
    // On a loop everything is as it was.
    expect([loop.lap, loop.from, loop.to, loop.zero, loop.open]).toEqual([whole.length, 0, whole.length, 0, null]);
    expect(loop.ahead(2000, 1500)).toBeCloseTo(whole.length - 500, 6); expect(loop.close(10, whole.length - 10)).toBeCloseTo(whole.length + 10, 6); expect(loop.has(-1)).toBe(true);
  });
  it('is the same road the other way', () => {
    expect(back.open).toEqual([L - FINISH, L - START]);
    for (const s of [0, 1, 777.7, 3000, L - 1, L]) expect(far(route.at(s), back.at(L - s))).toBeLessThan(0.02);
    const again = mirrored(back);
    for (const s of [0, 777.7, L]) expect(far(route.at(s), again.at(s))).toBeLessThan(0.02);
  });
  it('is drawn from one end to the other, as far as one can ride', () => {
    const d = new LoopDrawing(route, [[0, 'A'], [900, 'B'], [3000, 'C'], [L - 100, 'D']]);
    expect(d.sections).toEqual([{ name: 'A', from: route.from, to: 900 }, { name: 'B', from: 900, to: 3000 }, { name: 'C', from: 3000, to: route.to }]);
    expect([d.share(route.from), d.share(route.to), d.placeAt(0), d.placeAt(1)]).toEqual([0, 1, route.from, route.to]);
    const p = route.at(0); expect(d.nearest(d.mapX(p.x), d.mapY(p.n))).toBeGreaterThan(route.from - 3);
  });
  it('shows on the loading screen without a line back to where it begins', () => {
    const closed = (path: string) => { let n = 0; const pen = new Proxy({}, { get: (_, k) => () => { if (k === 'closePath') n++; return { width: 40 }; }, set: () => true }) as Pen; new Picture(path, 5).draw(pen, 300, 300, 0.5); return n; };
    expect(closed('M50.0 50.0C60.0 50.0 70.0 50.0 80.0 90.0Z')).toBe(1);
    expect(closed('M50.0 50.0C60.0 50.0 70.0 50.0 80.0 90.0')).toBe(0);
  });
});

/** Rides until `until` says that it is enough, or the ride is over. */
const go = (s: Session, until: (s: Session) => boolean = () => false, watts = 220) => { for (let t = s.elapsed; t < 3600 && !s.over && !until(s); t++) { s.reading({ power: watts, cadence: 90 }, true); s.advance(1, t); } return s; };
const ride = (from: number) => new Session(route, DEFAULT_RIDER, null, null, 0, from, START);
const total = (p: number[]) => p.reduce((a, b) => a + b, 0);

describe('a ride from the start to the finish', () => {
  it('is timed from line to line and is over a little later', () => {
    const s = go(ride(START - 100), (q) => q.at > START - 50);
    expect(s.leads).toBe(true); expect(s.lapTime).toBe(0); expect(s.ahead).toBeGreaterThan(0);
    go(s, (q) => q.at > START); const began = s.elapsed - s.lapTime;
    expect(s.leads || s.untimed).toBe(false); expect(s.lapMetres).toBeLessThan(15);
    go(s, (q) => q.laps.length > 0);
    expect(s.at).toBeGreaterThanOrEqual(FINISH); expect(s.at).toBeLessThan(FINISH + 15);
    expect(s.untimed).toBe(true); expect(s.lapTime).toBe(0); expect(s.over).toBe(false);
    expect(s.laps[0]).toBeGreaterThan(s.elapsed - began - 1.5); expect(s.laps[0]).toBeLessThanOrEqual(s.elapsed - began + 0.01);
    expect(s.best!.parts.length).toBe(PARTS); expect(total(s.best!.parts)).toBeCloseTo(s.laps[0]!, 3); expect(Math.min(...s.best!.parts)).toBeGreaterThan(5);
    const metres = s.distance; go(s);
    expect(s.over).toBe(true); expect(s.distance - metres).toBeGreaterThan(BEYOND - 16); expect(s.at).toBeLessThan(FINISH + BEYOND + 2);
    expect(s.laps.length).toBe(1); expect(s.left).toBeLessThanOrEqual(0);
    // Nothing moves any more, however long the page sleeps.
    const { at } = s; s.advance(600, 9999); expect(s.at).toBe(at);
  });
  it('can go back again after the finish, and that is timed too', () => {
    const s = go(ride(START - 100), (q) => q.at > FINISH + 60); s.reverse(back);
    expect(s.back && s.leads).toBe(true); expect(s.ahead).toBeGreaterThan(55); expect(s.ahead).toBeLessThan(80);
    go(s); expect(s.over).toBe(true); expect(s.laps.length).toBe(2); expect(total(s.last!.parts)).toBeCloseTo(s.laps[1]!, 3);
    // They are where they set off, and a bit farther: beyond the start line.
    expect(L - s.at).toBeLessThan(START - BEYOND + 1);
    // The parts are the same pieces of road both ways: uphill one way is downhill the other.
    const climbs = (k: number) => route.elevation(START + ((k + 1) * route.lap) / PARTS) - route.elevation(START + (k * route.lap) / PARTS), steep = Array.from({ length: PARTS }, (_, k) => k).sort((a, b) => climbs(b) - climbs(a))[0]!;
    expect(s.last!.parts[steep]).toBeLessThan(s.best!.parts[steep]! + 1e-9);
  });
  it('turns round half way and comes back to the start without a time', () => {
    const s = go(ride(START - 100), (q) => q.at > START + 900), clock = s.lapTime; s.reverse(back);
    expect(s.returns).toBe(true); expect(s.lapTime).toBeCloseTo(clock, 6); expect(s.lapMetres).toBeGreaterThan(895);
    go(s, (q) => !q.returns); expect(L - s.at).toBeLessThanOrEqual(START); expect(s.untimed).toBe(true); expect(s.laps).toEqual([]);
    // Once more round, and the clock starts at the line as it did before.
    s.reverse(route); expect(s.leads).toBe(true); go(s, (q) => q.laps.length > 0); expect(s.laps.length).toBe(1); expect(s.best).not.toBeNull();
  });
  it('turns round twice on the way, and the clock never stops', () => {
    const s = go(ride(START - 100), (q) => q.at > START + 900); s.reverse(back); go(s, (q) => q.lapMetres < 500); s.reverse(route);
    expect(s.returns).toBe(false); go(s, (q) => q.laps.length > 0); expect(s.laps[0]).toBeGreaterThan(s.elapsed - 20);
    expect(s.distance).toBeGreaterThan(route.lap + 800);
  });
  it('has no time for whoever sets off on the way', () => {
    const s = go(ride(START + 700)); expect(s.over).toBe(true); expect(s.laps).toEqual([]); expect(s.lapTime).toBe(0); expect(s.summary().short).toBe(true);
    const t = go(ride(START + 700), (q) => q.distance > 200); t.reverse(back); expect(t.untimed).toBe(true); go(t); expect(t.over).toBe(true); expect(t.laps).toEqual([]);
    // One who sets off behind the finish line and turns round there rides the whole way back.
    const u = go(ride(FINISH + 20), (q) => q.distance > 50); u.reverse(back); go(u); expect(u.laps.length).toBe(1);
  });
  it('ends at the other end too', () => { const s = go(ride(START - 100), (q) => q.distance > 30); s.reverse(back); expect(s.untimed).toBe(true); go(s); expect(s.over).toBe(true); expect(L - s.at).toBeGreaterThan(START - BEYOND - 15); });
  it('goes on after the page was closed, whatever they were doing', () => {
    const states: [string, () => Session][] = [
      ['before the start', () => go(ride(START - 100), (q) => q.distance > 40)], ['on the way', () => go(ride(START - 100), (q) => q.at > START + 600)], ['through', () => go(ride(START - 100), (q) => q.at > FINISH + 30)],
      ['on the way back', () => { const s = go(ride(START - 100), (q) => q.at > START + 900); s.reverse(back); return go(s, (q) => q.lapMetres < 700); }], ['set off on the way', () => go(ride(START + 700), (q) => q.distance > 100)],
    ];
    for (const [what, make] of states) {
      const s = make(), t = Session.again([route, back], JSON.parse(JSON.stringify(s.written())) as Written, s.samples, 0);
      expect([t.at, t.leads, t.returns, t.untimed, t.back, t.lapMetres, t.lapTime, t.ahead].map(Number), what).toEqual([s.at, s.leads, s.returns, s.untimed, s.back, s.lapMetres, s.lapTime, s.ahead].map(Number));
      go(s); go(t); expect(t.laps.length, what).toBe(s.laps.length); expect(t.over).toBe(true);
    }
  });
});

describe('a time on an open way', () => {
  const { LOOPS, wrongWith } = server as unknown as { LOOPS: Record<string, object>; wrongWith(lap: object): string | null };
  it('may be a quick one downhill, but not one that nobody could ride', () => {
    // 5 km down a steady hill of 100 m, without any wattage to speak of.
    const lap = { map: 'hill', seconds: 420, watts: 60, riderKg: 75, bikeKg: 9, parts: Array.from({ length: PARTS }, () => 21) }, way = { length: 5000, seconds: [300, 3600], part: [8, 1800], legs: 7, lists: 'board:hill' };
    try {
      LOOPS.hill = way; expect(wrongWith(lap)).toBe('time');
      LOOPS.hill = { ...way, drop: 100 }; expect(wrongWith(lap)).toBeNull(); expect(wrongWith({ ...lap, seconds: 301, parts: lap.parts.map(() => 15.05) })).toBe('time');
    } finally { delete LOOPS.hill; }
  });
});

describe('what the display says about the lines', () => {
  const at = (metres: number, seconds: number, left: number, how = {}, keys = true) => wayNews(seconds, metres, 5000, left, how, keys);
  it('tells the way to the start, to the finish and to the end of the ride', () => {
    expect(at(0, 0, 5300, { ahead: 93 })).toBe('The start line is in 100 m'); expect(at(0, 0, 5300, { ahead: 1240 })).toBe('The start line is in 1.2 km');
    expect(at(30, 3, 5170)).toBe('The clock is running'); expect(at(900, 100, 4300)).toBe(''); expect(at(4800, 600, 400)).toBe('Finish in 200 m');
    expect(at(5020, 0, 180, { untimed: true })).toBe('The ride ends in 180 m. T turns round.'); expect(at(5020, 0, 180, { untimed: true }, false)).toBe('The ride ends in 180 m'); expect(at(5020, 0, 180, { untimed: true, on: true })).toBe(''); expect(at(5201, 0, -1, { untimed: true })).toBe('');
    expect(at(2000, 0, 3200, { untimed: true })).toBe(''); expect(at(4900, 0, 300, { untimed: true })).toBe('Finish in 100 m'); expect(at(240, 90, 4000, { returns: true })).toBe('Back at the start line in 240 m');
  });
});

describe('others on an open way', () => {
  it('finds friends where they are, never round the back', () => {
    expect([apart(100, 40_000, 42_000), apart(100, 40_000, 42_000, true)]).toEqual([-2100, 39_900]);
    const f = new Friend('a', L, true); f.hear({ s: L - 5, v: 10, dir: 1, riding: true, name: 'A', bye: false, map: 'valakampiai', x: 1, turn: 0, power: 0, cadence: 0, rests: false, waves: false, blows: false, who: 'own' }, 0, 0);
    for (let k = 0; k < 90; k++) f.step(1 / 30, k / 30); expect(f.s).toBe(L);
  });
  /** Rides with real traffic from the start to the end and, if asked, back. Nobody may appear or vanish in sight, touch the rider, or be where there is no road. */
  const outing = (seed: number, from: number, turnAt: number | null) => {
    const ways = new Ways(route, facts, dice(seed)), s = new Session(route, DEFAULT_RIDER, null, null, 0, from, START), dt = 1 / 30, log = { close: [] as string[], pop: [] as string[], off: 0, met: 0, jump: 0 };
    let before = new Map<object, number>(), asked = false, last: { x: number; n: number } | null = null;
    for (let k = 0; k < 40 * 60 * 30 && !s.over; k++) {
      const t = k * dt; if (k % 30 === 0) s.reading({ power: 260, cadence: 90 }); s.advance(dt, t);
      if (turnAt !== null && !asked && s.at > turnAt) { ways.ask(); asked = true; }
      const turned = ways.step(dt, s), { traffic } = ways; traffic.update(dt, ways.route.wrap(s.at), s.speed, [{ s: ways.route.wrap(s.at), v: s.speed, x: 1.25 }]);
      const p = ways.route.at(s.at), x = traffic.rider.x, spot = { x: p.x + p.dn * x, n: p.n - p.dx * x }; if (last) log.jump = Math.max(log.jump, far(spot, last) - s.speed * dt); last = spot;
      const now = new Map<object, number>();
      for (const c of [...traffic.cars, ...traffic.cyclists]) {
        now.set(c, c.s); const gap = c.s - s.at, wide = 'kind' in c ? sizeOf(c).wide / 2 : 0.25, long = 'kind' in c ? sizeOf(c).len / 2 : 0.9;
        if (Math.abs(gap) < long + 0.8 && Math.abs(c.x - x) < wide + 0.25) log.close.push(`${t.toFixed(1)} ${gap.toFixed(1)}`);
        if (c.s < -1 || c.s > L + 1) log.off++;
        if (!before.has(c) && k && !turned && !traffic.hidden(s.at, c.s, 12.5) && Math.abs(gap) < 790) log.pop.push(`${t.toFixed(1)} comes ${gap.toFixed(0)}`);
      }
      for (const [c, was] of before) if (!now.has(c) && !turned && !traffic.hidden(s.at, was, 12.5) && Math.abs(was - s.at) < 790) log.pop.push(`${t.toFixed(1)} goes ${(was - s.at).toFixed(0)}`);
      log.met = Math.max(log.met, now.size); before = now;
    }
    return { log, s, ways };
  };
  it.each([[1, null], [2, null], [3, FINISH + 40], [4, FINISH + 60], [5, 2200], [6, START + 40]] as const)('has traffic that keeps to the road, ride %i', (seed, turnAt) => {
    const { log, s, ways } = outing(seed, START - 100, turnAt);
    expect(s.over).toBe(true); expect(ways.back).toBe(turnAt !== null); expect(s.laps.length).toBe(turnAt === null ? 1 : turnAt > FINISH ? 2 : 0);
    expect(log.close).toEqual([]); expect(log.pop).toEqual([]); expect(log.off).toBe(0); expect(log.met).toBeGreaterThan(turnAt !== null && turnAt < FINISH ? 0 : 2); expect(log.jump).toBeLessThan(0.12);
  });
});
