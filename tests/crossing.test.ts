/** A ride that goes over to the road of another map where the two part. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAPS, type MapId } from '../src/maps';
import { across, BEFORE, Crossing, type Here, landed, runAlong, SIGHT } from '../src/over/crossing';
import { able, type Word } from '../src/over/link';
import { FORKS, nextFork } from '../src/ride/forks';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session, type Lapping } from '../src/ride/session';
import { mirrored } from '../src/ride/turning';
import { FarTrainer } from '../src/trainer/far';
import { RecentWatts } from '../src/ui/gauge';

const T0 = 1_750_000_000;
const known = new Map<MapId, readonly [Route, Route]>();
const ways = (id: MapId) => {
  if (!known.has(id)) { const r = new Route(JSON.parse(readFileSync(`public/data/${id === 'valakampiai' ? '' : `${id}/`}route.json`, 'utf8')) as RouteData); known.set(id, [r, mirrored(r)]); }
  return known.get(id)!;
};
/** The clock of a page starts with the ride there. */
const clocks = new WeakMap<Session, number>();
const on = (s: Session, seconds: number, watts = 220) => { const from = clocks.get(s) ?? 0; clocks.set(s, from + seconds); for (let t = from + 1; t <= from + seconds; t++) { s.reading({ power: watts, cadence: 88, heartRate: 141 }, true); s.advance(1, t); } return s; };
/** Rides on `a` from `from` until that many metres before the next fork. */
const upTo = (a: MapId, from: number, back = false, left = BEFORE) => {
  const [route, other] = ways(a), at = back ? route.length - from : from, s = new Session(back ? other : route, DEFAULT_RIDER, null, null, T0, at, at);
  const lapS = () => (back ? route.length - s.at : s.at), fork = () => nextFork(a, route.wrap(lapS()), back, route.length)!;
  for (let k = 0; k < 9000 && fork().metres > left + 40; k++) on(s, 1);
  for (let k = 0; k < 900 && fork().metres > left; k++) { const t = (clocks.get(s) ?? 0) + 0.1; clocks.set(s, t); s.advance(0.1, t); }
  return { s, choice: fork(), route };
};
/** Metres between two places, given as latitude and longitude. */
const apart = ([a, b]: [number, number], [c, d]: [number, number]) => Math.hypot((a - c) * 111_132, (b - d) * 111_320 * Math.cos((a * Math.PI) / 180));
/** What the main program does with it. */
const go = (a: MapId, from: number, { back = false, lap, left }: { back?: boolean; lap?: Lapping; left?: number } = {}) => {
  const [one] = ways(a), first = nextFork(a, from, back, one.length)!, { s, choice: c, route } = upTo(a, from, back, left ?? (first.shared ? BEFORE : first.stay.bends)), to = ways(c.other.map), dir = c.other.back ? -1 : 1;
  const was = route.wrap(back ? route.length - s.at : s.at), place = { about: c.other.at + dir * (c.shared ? -c.metres : c.other.bends), at: route.latLon(was) }, L = to[0].length;
  const own = MAPS[c.other.map].line, line = c.other.back ? L - own : own, through = !!c.stay.ends && s.untimed && was > MAPS[a].finish!;
  const how = lap ?? (through ? 'line' : c.shared > 0 && !s.leads && !s.untimed && !s.returns && s.lapMetres < c.shared - c.metres ? 'on' : 'new');
  let here: number, right = 0;
  if (c.shared) ({ s: here, right } = landed(to[0], place));
  else { const { dx, dn } = ways(a)[back ? 1 : 0].at(s.at), way = to[c.other.back ? 1 : 0], q = across(way, { at: place.at, from: [dx, dn] }, c.other.back ? L - place.about : place.about, () => 0).s; here = c.other.back ? L - q : q; }
  const at = c.other.back ? L - here : here;
  return { s, c, here, at, line, right, how, over: Session.over(to, structuredClone(s.handed()), { back: c.other.back, at, line, lap: how }, T0 + s.elapsed), to };
};

describe('the ride on the other map', () => {
  it('goes on at the same place, with everything that was counted', () => {
    const { s, over, at, right, to, c } = go('ruda', 19_000);
    expect(c.metres).toBeLessThanOrEqual(BEFORE);
    expect(Math.abs(at - (c.other.at - c.metres))).toBeLessThan(6);
    expect(Math.abs(right)).toBeLessThan(1);
    expect(over.at).toBeCloseTo(at, 6);
    expect(over.lapS).toBeCloseTo(to[0].wrap(at), 6);
    for (const k of ['distance', 'elapsed', 'riding', 'speed', 'power', 'cadence', 'heartRate', 'average', 'back'] as const) expect(over[k], k).toEqual(s[k]);
    expect(over.samples).toEqual(s.samples);
    expect(over.speed).toBeGreaterThan(5);
  });

  it('rolls on at the same speed, and writes down one sample a second without a gap', () => {
    const { s, over } = go('ruda', 19_000), before = s.samples.length, d = over.distance;
    on(over, 30);
    expect(over.samples.length).toBe(before + 30);
    const times = over.samples.map((q) => q.time);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo(1, 3);
    for (let i = 1; i < over.samples.length; i++) expect(over.samples[i]!.distance).toBeGreaterThan(over.samples[i - 1]!.distance);
    expect(over.distance - d).toBeGreaterThan(150);
    expect(over.distance - d).toBeLessThan(400);
  });

  it('keeps the lap that began on the road both have, and it ends after the length of the new loop', () => {
    const { s, over, how, to } = go('ruda', 20_300);
    expect(how).toBe('on');
    expect(over.leads).toBe(false);
    expect(over.lapMetres).toBeCloseTo(s.lapMetres, 6);
    expect(over.lapTime).toBeCloseTo(s.lapTime, 6);
    const rest = to[0].length - over.lapMetres;
    for (let k = 0; k < 40_000 && !over.laps.length; k++) on(over, 1, 260);
    expect(over.laps.length).toBe(1);
    expect(over.distance - s.distance).toBeGreaterThan(rest - 1);
    expect(over.distance - s.distance).toBeLessThan(rest + 30);
  });

  it('starts a new lap at the line where the old one was partly on a road of its own', () => {
    const { over, at, to } = go('ruda', 20_300, { lap: 'new' }), line = MAPS['ruda-plus'].line;
    expect(over.leads).toBe(true);
    for (let k = 0; k < 40_000 && over.leads; k++) on(over, 1, 260);
    expect(over.laps.length).toBe(0);
    expect(Math.abs(to[0].wrap(over.at - line + 100) - 100)).toBeLessThan(25);
    expect(over.at - at).toBeCloseTo(to[0].wrap(line - at), -2);
  });

  it('keeps the watts that the trainer holds', () => {
    const { s, choice: c, route } = upTo('ruda', 20_300);
    s.erg.hold(240, s.power);
    const to = ways('ruda-plus'), { s: at } = landed(to[0], { about: c.other.at - c.metres, at: route.latLon(route.wrap(s.at)) });
    const over = on(Session.over(to, s.handed(), { back: false, at, line: MAPS['ruda-plus'].line, lap: 'on' }, T0 + s.elapsed), 5);
    expect(over.erg.watts).toBe(240);
  });

  it('finds the place from the other side, too', () => {
    for (const f of FORKS) for (const [a, b] of [[0, 1], [1, 0]] as const) {
      const ids = Object.keys(f.roads) as MapId[], one = ids[a]!, two = ids[b]!, dir = f.after ? 1 : -1;
      for (const d of [10, BEFORE]) {
        const { s, right } = landed(ways(two)[0], { about: f.roads[two]!.at + dir * d, at: ways(one)[0].latLon(f.roads[one]!.at + dir * d) });
        expect(Math.abs(right), `${one} ${d}`).toBeLessThan(1.5);
        expect(Math.abs(s - (f.roads[two]!.at + dir * d))).toBeLessThan(8);
      }
    }
  });
});

describe('the ride between the loop round Bezdonys and the way from Verkiai', () => {
  it('goes straight on over the junction, with everything that was counted', () => {
    const { s, over, at, here, right, to, c } = go('bezdonys', 8_000);
    expect(c.other).toMatchObject({ map: 'treniruociu', back: true });
    expect(Math.abs(here - c.other.at)).toBeLessThan(15);
    expect(right).toBe(0);
    expect(over.at).toBeCloseTo(at, 6);
    expect(over.lapS).toBeCloseTo(at, 6);
    expect(over.back).toBe(true);
    expect(over.left).toBeCloseTo(to[1].to - at, 6);
    for (const k of ['distance', 'elapsed', 'riding', 'speed', 'power', 'cadence', 'heartRate', 'average'] as const) expect(over[k], k).toEqual(s[k]);
    expect(over.samples).toEqual(s.samples);
    expect(over.speed).toBeGreaterThan(5);
  });

  it('lands where they were', () => {
    for (const [a, from, back] of [['bezdonys', 11_000, true], ['treniruociu', 34_000, true], ['treniruociu', 42_000, false]] as const) {
      const { s, here, to } = go(a, from, { back }), [one] = ways(a), was = one.latLon(back ? one.length - s.at : s.at), is = to[0].latLon(here);
      expect(Math.hypot((was[0] - is[0]) * 111_132, (was[1] - is[1]) * 111_320 * Math.cos((was[0] * Math.PI) / 180)), `${a} ${from}`).toBeLessThan(1.5);
    }
  });

  it('leads straight over the junction, without a jump or a sharp bend, from the one road to the other', () => {
    for (const [a, from] of [['bezdonys', 8_000], ['treniruociu', 31_000]] as const) {
      const { s, choice: c } = upTo(a, from, false, nextFork(a, from, false, ways(a)[0].length)!.stay.bends), [one] = ways(a), way = ways(c.other.map)[1], L = way.length, p = one.at(s.at);
      const before = [...way.data.x, ...way.data.n, ...way.data.z], to = L - (c.other.at - c.other.bends), j = across(way, { at: one.latLon(s.at), from: [p.dx, p.dn] }, to, () => way.at(to).z);
      const heading = (q: { dx: number; dn: number }) => (Math.atan2(q.dx, q.dn) * 180) / Math.PI, turn = (u: number, v: number) => Math.abs(((((u - v + 180) % 360) + 360) % 360) - 180);
      expect(j.to).toBe(to);
      j.bend();
      const [lat, lon] = way.latLon(j.s), [la, lo] = one.latLon(s.at);
      expect(Math.hypot((lat - la) * 111_132, (lon - lo) * 111_320 * Math.cos((la * Math.PI) / 180)), a).toBeLessThan(0.5);
      expect(turn(heading(way.at(j.s)), heading(p)), a).toBeLessThan(4);
      for (let m = j.s - 20; m < to + 30; m++) {
        const u = way.at(m), v = way.at(m + 1);
        expect(Math.abs(Math.hypot(u.x - v.x, u.n - v.n) - 1), `${a} ${Math.round(m - to)}`).toBeLessThan(0.1);
        expect(turn(heading(u), heading(v)), `${a} ${Math.round(m - to)}`).toBeLessThan(3);
        expect(turn(heading(u), heading(p)), `${a} ${Math.round(m - to)}`).toBeLessThan(35);
      }
      way.mend();
      expect([...way.data.x, ...way.data.n, ...way.data.z]).toEqual(before);
    }
  });
  it('is the same line on both maps, so that nobody sees the one follow the other', () => {
    for (const [a, b] of [['bezdonys', 'treniruociu'], ['treniruociu', 'bezdonys']] as const) {
      const from = FORKS[2]!.roads[a]!, to = FORKS[2]!.roads[b]!, one = ways(a)[0], two = ways(b)[1], s = from.at - from.bends!, p = one.at(s), was = [...one.data.x, ...one.data.n, ...one.data.z];
      const line = across(two, { at: one.latLon(s), from: [p.dx, p.dn] }, two.length - to.at + to.bends!, () => 0);
      runAlong(one, s, line.path); line.bend();
      let turned = 0;
      for (let m = 0; m < 100; m += 1) {
        const q = one.latLon(s + m), found = line.find(q)!, [e, n] = [one.at(s + m), two.at(line.s + m)];
        expect(Math.abs(found - m), `${a} ${m}`).toBeLessThan(1);
        expect(apart(q, two.latLon(line.s + m)), `${a} ${m}`).toBeLessThan(0.35);
        expect(e.dx * n.dx + e.dn * n.dn).toBeGreaterThan(0.999);
        if (m > 3) { const o = one.at(s + m - 3); turned = Math.max(turned, Math.acos(Math.min(1, o.dx * e.dx + o.dn * e.dn))); }
      }
      // It is almost straight: within three metres they never turn by more than that.
      expect((turned * 180) / Math.PI).toBeLessThan(4);
      expect(line.find(one.latLon(s - 300))).toBeNull();
      one.mend(); two.mend();
      expect([...one.data.x, ...one.data.n, ...one.data.z]).toEqual(was);
    }
  });
  it('comes to the road later if they are far over the junction already', () => {
    // A second in the background, and they are 40 m on.
    const [b] = ways('bezdonys'), way = ways('treniruociu')[1], fork = FORKS[2]!.roads, s = fork.bezdonys!.at - fork.bezdonys!.bends!, p = b.at(s), L = way.length, at: [number, number] = [b.latLon(s)[0] + (45 * p.dn) / 111_132, b.latLon(s)[1] + (45 * p.dx) / (111_320 * Math.cos((b.latLon(s)[0] * Math.PI) / 180))];
    const j = across(way, { at, from: [p.dx, p.dn] }, L - fork.treniruociu!.at + 20, () => 0);
    expect(j.to).toBeGreaterThan(L - fork.treniruociu!.at + 20);
    expect(j.to - j.s).toBeGreaterThan(14);
    expect(j.to - j.s).toBeLessThan(40);
  });

  it('rolls on at the same speed, and writes down one sample a second without a gap', () => {
    const { s, over } = go('treniruociu', 31_000), before = s.samples.length, d = over.distance;
    expect(over.back).toBe(true);
    on(over, 30);
    expect(over.samples.length).toBe(before + 30);
    const times = over.samples.map((q) => q.time);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo(1, 3);
    for (let i = 1; i < over.samples.length; i++) expect(over.samples[i]!.distance).toBeGreaterThan(over.samples[i - 1]!.distance);
    expect(over.distance - d).toBeGreaterThan(100);
    expect(over.distance - d).toBeLessThan(400);
  });

  it('runs no clock on the way from the loop to Verkiai, which nobody rides from line to line', () => {
    const { over, how, to } = go('bezdonys', 8_000);
    expect(how).toBe('new');
    expect([over.leads, over.untimed, over.lapTime]).toEqual([false, true, 0]);
    expect(over.left).toBeCloseTo(to[1].to - over.at, 6);
    for (let k = 0; k < 20_000 && !over.over; k++) on(over, 1, 260);
    expect(over.over).toBe(true);
    expect(over.laps).toEqual([]);
  });

  it('keeps the lap that began at the line of both, and takes it to the other end of the way', () => {
    // The other way round: from the start line in Bezdonys over the road that both have, and on to Verkiai.
    const L = ways('bezdonys')[0].length, { s, over, how, to } = go('bezdonys', 100, { back: true });
    expect(L - s.at).toBeLessThan(9_400);
    expect(how).toBe('on');
    expect([over.leads, over.untimed]).toEqual([false, false]);
    expect(over.lapMetres).toBeCloseTo(s.lapMetres, 6);
    expect(over.lapTime).toBeCloseTo(s.lapTime, 6);
    const rest = to[0].lap - over.lapMetres;
    for (let k = 0; k < 20_000 && !over.laps.length; k++) on(over, 1, 260);
    expect(over.laps.length).toBe(1);
    expect(over.distance - s.distance).toBeGreaterThan(rest - 1);
    expect(over.distance - s.distance).toBeLessThan(rest + 30);
    expect(over.here).toEqual(over.laps);
  });

  it('starts a new lap at the line where the old one was partly on a road of its own', () => {
    const { over, at, line, how, to } = go('treniruociu', 31_000);
    expect(how).toBe('new');
    expect(over.leads).toBe(true);
    for (let k = 0; k < 40_000 && over.leads; k++) on(over, 1, 260);
    expect(over.laps.length).toBe(0);
    expect(over.at - at).toBeCloseTo(to[0].wrap(line - at), -2);
  });
});

describe('where a way ends', () => {
  const NAMES = [ways('treniruociu')[0].data.name, ways('bezdonys')[0].data.name];
  it('they ride on around the loop that begins there, in a lap that began at its line', () => {
    const { s, over, how, to } = go('treniruociu', 42_000), line = MAPS.bezdonys.line;
    expect(how).toBe('line');
    expect(s.over).toBe(false);
    expect([over.leads, over.untimed]).toEqual([false, false]);
    expect(over.lapMetres).toBeCloseTo(over.at - line, 6);
    // At the speed they had there.
    expect(over.lapMetres / over.lapTime).toBeGreaterThan(s.speed * 0.8);
    expect(over.lapMetres / over.lapTime).toBeLessThan(s.speed * 1.25);
    for (let k = 0; k < 20_000 && !over.laps.length; k++) on(over, 1, 260);
    expect(over.laps.length).toBe(1);
    expect(Math.abs(over.at - line - to[0].length)).toBeLessThan(30);
    expect(over.lapCounted).toBe(true);
    // The time for the lap is made up of its parts, and those belong on this loop.
    expect(over.last!.parts.reduce((a, b) => a + b, 0)).toBeCloseTo(over.laps[0]!, 0);
    expect(Math.min(...over.last!.parts)).toBeGreaterThan(20);
    expect(over.summary().came).toEqual([{ loop: NAMES[0], laps: 0 }]);
  });
  it('the time from line to line stays the one of that way, and the next lap is one of the loop', () => {
    const [there] = ways('treniruociu'), s = new Session(there, DEFAULT_RIDER, null, null, T0, 850, MAPS.treniruociu.line);
    while (there.to - s.at > 80 && s.elapsed < 20_000) on(s, 1, 260);
    expect(s.laps.length).toBe(1);
    const c = nextFork('treniruociu', s.at, false, there.length)!, { s: at } = landed(ways('bezdonys')[0], { about: c.other.at - c.metres, at: there.latLon(s.at) });
    const over = Session.over(ways('bezdonys'), s.handed(), { back: false, at, line: MAPS.bezdonys.line, lap: 'line' }, T0 + s.elapsed);
    // It began at the moment the other one ended.
    expect(over.lapTime).toBeCloseTo(s.elapsed - s.laps[0]! - 13, -1);
    expect(over.lapTime).toBeLessThan(40);
    expect(over.here).toEqual([]);
    for (let k = 0; k < 20_000 && over.laps.length < 2; k++) on(over, 1, 260);
    expect(over.here).toEqual([over.laps[1]]);
    expect(over.summary().came).toEqual([{ loop: NAMES[0], laps: 1 }]);
    expect(over.laps[1]!).toBeLessThan(over.laps[0]!);
  });
  it('whoever has set off behind the line comes to it first', () => {
    const { over, s } = go('treniruociu', 43_180);
    expect(s.distance).toBeLessThan(60);
    expect(over.leads).toBe(true);
    expect(over.lapTime).toBe(0);
  });
});

describe('choosing', () => {
  const at = (metres: number) => nextFork('ruda', FORKS[0]!.roads.ruda!.at - metres, false, ways('ruda')[0].length)!;
  const bez = (metres: number) => nextFork('bezdonys', FORKS[2]!.roads.bezdonys!.at - metres, false, ways('bezdonys')[0].length)!;
  /** Somebody at 36 km/h. */
  const here = (at = 0, time = 0, clear = true, speed = 10): Here => ({ at, time, speed, clear: () => clear });
  it('shows the fork in time, each road on its side, and stays on this map by itself', () => {
    const x = new Crossing();
    x.step(at(SIGHT + 50), true, here());
    expect(x.now()).toBeNull();
    x.step(at(900), true, here());
    expect(x.now()).toMatchObject({ left: { name: 'Kazlųrūdietiškas', way: 'Turn left, 31.8 km', picked: true }, right: { name: 'Kazlųrūdietiškas+', way: `Straight on, ${MAPS['ruda-plus'].km} km`, picked: false } });
    for (let m = 900; m > -5; m -= 10) expect(x.step(at(Math.max(0, m)), true, here())).toBe(false);
  });
  it('offers nothing as long as the other map isn’t there, so that nobody ever waits for it', () => {
    const x = new Crossing();
    for (const m of [1900, 1000, 300]) { expect(x.step(at(m), false, here())).toBe(false); expect(x.now()).toBeNull(); }
    x.take('right');
    expect(x.wants).toBe(false);
    x.step(at(290), true, here());
    expect(x.now()).not.toBeNull();
    // It is gone again: the ride goes on along its own loop, and the fork isn't offered once more.
    x.take('right');
    expect(x.step(at(280), false, here())).toBe(false);
    expect([x.wants, x.now()]).toEqual([false, null]);
    expect(x.step(at(270), true, here())).toBe(false);
    expect(x.now()).toBeNull();
  });
  it('keeps in mind what they have asked for long before the fork, until they change their mind', () => {
    const x = new Crossing();
    x.step(at(12_000), true, here());
    x.ask(true);
    expect([x.asked, x.wants, x.now()]).toEqual([true, false, null]);
    x.step(at(SIGHT + 50), true, here(0, 60));
    expect(x.prepare(here(0, 60))).toBeNull(); // too early to get anything ready
    x.step(at(1900), true, here(0, 80));
    expect([x.wants, x.now()?.right.picked]).toEqual([true, true]);
    expect(x.prepare(here(0, 80))).toBe(15);
    x.ready();
    expect(x.step(at(1890), true, here(10, 80.5))).toBe(false); // it has to stand a moment, like any other choice
    expect(x.step(at(1880), true, here(20, 82))).toBe(true);
    x.reset();
    expect(x.asked).toBe(false);

    const y = new Crossing();
    y.step(at(12_000), true, here());
    y.ask(true); y.ask(false);
    y.step(at(1900), true, here());
    expect(y.wants).toBe(false);
    // The arrows at the fork say the same.
    y.take('right');
    expect(y.asked).toBe(true);
    y.take('left');
    expect([y.asked, y.wants]).toEqual([false, false]);
  });
  it('forgets it where the other map isn’t ready in time', () => {
    const x = new Crossing();
    x.step(at(12_000), true, here());
    x.ask(true);
    for (const m of [1900, 1000, 300, 20, 10]) expect(x.step(at(m), true, here(0, 2000 - m))).toBe(false);
    expect([x.asked, x.wants]).toEqual([false, false]);
  });
  it('goes over long before the fork, once the other page is ready for that place and nobody can see it', () => {
    const x = new Crossing();
    x.step(at(1500), true, here(0, 10));
    expect(x.prepare(here(0, 10))).toBeNull(); // nobody wants it
    x.take('right', 10);
    expect(x.prepare(here(0, 10))).toBe(15);
    expect(x.prepare(here(5, 10.5))).toBeNull(); // it has been asked already
    expect(x.step(at(1490), true, here(10, 11))).toBe(false); // the other page is still at it
    x.ready();
    expect(x.step(at(1489), true, here(11, 11.1))).toBe(false); // they may think again
    expect(x.step(at(1485), true, here(15, 11.5, false))).toBe(false); // somebody would see it
    expect(x.step(at(1484), true, here(16, 11.6))).toBe(true);
    // Too far on by now: the place is made ready anew.
    expect(x.step(at(1300), true, here(200, 30))).toBe(false);
    expect(x.prepare(here(200, 30))).toBe(15);
  });
  it('asks for a place again if the other page doesn’t answer, and never for one behind the last metres', () => {
    const x = new Crossing();
    x.step(at(BEFORE + 40), true, here(0, 10));
    x.take('right', 10);
    x.step(at(BEFORE + 6), true, here(0, 12));
    expect(x.prepare(here(0, 12))).toBeCloseTo(6);
    expect(x.prepare(here(1, 14))).toBeNull();
    expect(x.prepare(here(2, 20.5))).not.toBeNull();
    x.take('left', 21);
    expect(x.prepare(here(3, 26))).toBeNull();
  });
  it('doesn’t trouble the other page as long as the ride can’t go over anyway, unless the fork is near', () => {
    const x = new Crossing();
    x.step(at(900), true, here(0, 10, false, 12));
    x.take('right', 10);
    expect(x.prepare(here(0, 10, false, 12))).toBeNull();
    expect(x.prepare(here(0, 11, true, 12))).toBeCloseTo(18);
    const y = new Crossing();
    y.step(at(BEFORE + 90), true, here(0, 10, false, 12));
    y.take('right', 10);
    expect(y.prepare(here(0, 10, false, 12))).toBeCloseTo(18);
  });
  it('goes over just before the fork at the latest, and rides on over its own road if the other page isn’t ready by then', () => {
    for (const ready of [true, false]) {
      const x = new Crossing(), busy = (m: number) => x.step(at(m), true, here(500 - m, 100 - m / 10, false));
      busy(500);
      x.take('right', 50);
      expect(x.now()).toMatchObject({ right: { picked: true } });
      expect(x.prepare(here(430, 93, false))).toBeNull();
      expect(busy(BEFORE + 70)).toBe(false);
      expect(x.prepare(here(370, 87, false))).toBe(15);
      if (ready) x.ready();
      expect(busy(BEFORE + 5)).toBe(false);
      expect(busy(BEFORE - 1)).toBe(ready);
      if (ready) continue;
      expect(busy(20)).toBe(false);
      expect(x.wants).toBe(true);
      expect(busy(14)).toBe(false);
      expect([x.wants, x.now()]).toEqual([false, null]);
      expect(busy(5)).toBe(false);
    }
  });
  it('goes straight on over a junction where the road begins to bend, or not at all', () => {
    for (const ready of [true, false]) {
      const x = new Crossing();
      x.step(bez(300), true, here());
      expect(x.now()).toMatchObject({ left: { way: 'Straight on, 42.1 km' }, right: { way: 'Turn right, 20.3 km', picked: true } });
      x.take('left');
      expect(x.prepare(here())).toBeCloseTo(276);
      if (ready) x.ready();
      expect(x.step(bez(26), true, here(274))).toBe(false);
      expect(x.step(bez(23), true, here(277))).toBe(ready);
      if (!ready) expect([x.wants, x.now()]).toEqual([false, null]);
    }
  });
  it('lets a car go by first where they ride straight on, but not for ever', () => {
    const x = new Crossing(), car = (at: number, there: boolean): Here => ({ ...here(at), beside: () => there });
    x.step(bez(300), true, here());
    x.take('left');
    x.prepare(here());
    x.ready();
    expect(x.step(bez(23), true, car(277, true))).toBe(false);
    expect([x.wants, x.now()?.left.picked]).toEqual([true, true]);
    expect(x.step(bez(20), true, car(280, false))).toBe(true);
    expect(x.step(bez(19), true, car(281, true))).toBe(false);
    expect(x.step(bez(3), true, car(297, true))).toBe(true);
  });
  it('misses no fork in the background, where a second goes by between two looks', () => {
    const x = new Crossing();
    x.step(bez(100), true, here());
    x.take('left');
    x.prepare(here());
    x.ready();
    expect(x.step(bez(26), true, here(74))).toBe(false);
    expect(x.step(bez(-6), true, here(106))).toBe(true);
    expect(x.choice?.metres).toBe(0);
    // Whoever wants to stay does so.
    const y = new Crossing();
    y.step(bez(60), true, here());
    expect(y.step(bez(-6), true, here(66))).toBe(false);
    expect(y.choice).toBeNull();
  });
  it('is over some seconds before the last moment for those who haven’t chosen, so that no choice comes to nothing', () => {
    const x = new Crossing();
    x.step(at(BEFORE + 35), true, here());
    expect(x.now()).not.toBeNull();
    x.step(at(BEFORE + 25), true, here());
    expect(x.now()).toBeNull();
    x.take('right');
    expect(x.wants).toBe(false);
  });
  it('lets them think again', () => {
    const x = new Crossing();
    x.step(at(500), true, here());
    x.take('right'); x.take('left');
    expect(x.step(at(10), true, here())).toBe(false);
  });
  it('goes on asking behind an early crossing, with the road they have chosen', () => {
    const x = new Crossing();
    x.reset();
    x.step(nextFork('ruda-plus', FORKS[0]!.roads['ruda-plus']!.at - 1000, false, ways('ruda-plus')[0].length), true, here());
    expect(x.now()).toMatchObject({ metres: 1000, left: { name: 'Kazlųrūdietiškas', picked: false }, right: { name: 'Kazlųrūdietiškas+', picked: true } });
  });
  it('doesn’t ask again at the fork they have just come straight over', () => {
    const x = new Crossing();
    x.reset(true);
    x.step(at(120), true, here());
    expect(x.now()).toBeNull();
    x.step(at(SIGHT + 100), true, here());
    x.step(at(1000), true, here());
    expect(x.now()).not.toBeNull();
  });
});

describe('the laps of a ride over two loops', () => {
  it('are kept apart', () => {
    const { s } = upTo('ruda', 20_300), [there] = ways('ruda'), done = { ...s.handed(), loop: there.data.name };
    done.ride.laps = [3600, 3500];
    const over = Session.over(ways('ruda-plus'), done, { back: false, at: 21_150, line: MAPS['ruda-plus'].line, lap: 'new' }, T0 + s.elapsed);
    expect(over.here).toEqual([]);
    over.laps.push(5400);
    expect(over.here).toEqual([5400]);
    expect(over.summary().came).toEqual([{ loop: there.data.name, laps: 2 }]);
    // Back on the first one its laps count on.
    const home = Session.over(ways('ruda'), over.handed(), { back: true, at: 900, line: MAPS.ruda.line, lap: 'new' }, T0 + over.elapsed);
    expect(home.here).toEqual([3600, 3500]);
    expect(home.summary().came).toEqual([{ loop: there.data.name, laps: 2 }, { loop: ways('ruda-plus')[0].data.name, laps: 1 }]);
  });
});

describe('who can choose', () => {
  const chrome = (version: number, deviceMemory: number) => ({ userAgentData: { brands: [{ brand: 'Not.A/Brand', version: '24' }, { brand: 'Chromium', version: String(version) }] }, deviceMemory });
  it('those whose computer has room for two maps, as far as the browser tells', () => {
    expect([able(false, chrome(158, 16)), able(false, chrome(158, 32)), able(false, chrome(140, 8))]).toEqual([true, true, true]);
    expect([able(false, chrome(158, 8)), able(false, chrome(140, 4)), able(true, chrome(158, 16)), able(false, {}), able(false, undefined)]).toEqual([false, false, false, false, false]);
  });
});

describe('what goes along', () => {
  it('a trainer on the other page does as it is told, and is heard', async () => {
    const said: Word[] = [], t = new FarTrainer('KICKR CORE', 'FTMS', 'connected', (w) => said.push(w)), seen: unknown[] = [];
    t.onState = (...a) => seen.push(a);
    await t.connect();
    t.setTargetPower(200);
    t.setGrade({ grade: 3 } as never);
    t.tell('reconnecting', 'Lost the trainer');
    expect(said).toEqual([{ is: 'watts', watts: 200 }, { is: 'grade', sim: { grade: 3 } }]);
    expect(seen).toEqual([['connected'], ['reconnecting', 'Lost the trainer']]);
    await t.disconnect();
    expect(said.at(-1)).toEqual({ is: 'unplug' });
  });
  it('the watts of the last three seconds', () => {
    const a = new RecentWatts(), b = new RecentWatts();
    for (let t = 0; t <= 5000; t += 20) a.add(t, 100 + t / 50);
    for (const [ago, w] of a.handed(5000)) b.add(90_000 - ago, w);
    expect(b.mean(90_000)).toBeCloseTo(a.mean(5000), 6);
  });
});
