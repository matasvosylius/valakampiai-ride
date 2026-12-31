/** A ride that goes over to the road of another map where the two part. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAPS, type MapId } from '../src/maps';
import { BEFORE, Crossing, landed, SIGHT } from '../src/over/crossing';
import { able, type Word } from '../src/over/link';
import { FORKS, nextFork } from '../src/ride/forks';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';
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
  for (let k = 0; k < 9000 && fork().metres > left; k++) on(s, 1);
  return { s, choice: fork(), route };
};
/** What the main program does with it. */
const go = (a: MapId, from: number, whole?: boolean) => {
  const { s, choice: c, route } = upTo(a, from), to = ways(c.other.map), place = { about: c.other.at - c.metres, at: route.latLon(route.wrap(s.at)) };
  const { s: at, right } = landed(to[0], place), line = MAPS[c.other.map].line;
  const all = whole ?? (!s.leads && !s.returns && s.lapMetres < c.shared - c.metres);
  return { s, c, at, right, whole: all, over: Session.over(to, structuredClone(s.handed()), { back: c.other.back, at, line, lap: all ? 'on' : 'new' }, T0 + s.elapsed), to };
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
    const { s, over, whole, to } = go('ruda', 20_300);
    expect(whole).toBe(true);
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
    const { over, at, to } = go('ruda', 20_300, false), line = MAPS['ruda-plus'].line;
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

describe('choosing', () => {
  const at = (metres: number) => nextFork('ruda', FORKS[0]!.roads.ruda!.at - metres, false, ways('ruda')[0].length)!;
  it('shows the fork in time, each road on its side, and stays on this map by itself', () => {
    const x = new Crossing();
    x.step(at(SIGHT + 50), false);
    expect(x.now(0)).toBeNull();
    x.step(at(900), false);
    expect(x.now(0)).toMatchObject({ left: { name: 'Kazlųrūdietiškas', way: 'Turn left, 31.8 km', picked: true }, right: { name: 'Kazlųrūdietiškas+', way: `Straight on, ${MAPS['ruda-plus'].km} km`, picked: false }, part: null });
    for (let m = 900; m > -5; m -= 10) expect(x.step(at(Math.max(0, m)), true)).toBe(false);
  });
  it('goes over long before the fork, once the other page is ready for that place and nobody can see it', () => {
    const x = new Crossing(), here = (at: number, time: number, clear = true) => ({ at, time, clear: () => clear });
    x.step(at(1500), true, here(0, 10));
    expect(x.prepare(here(0, 10), 10)).toBeNull(); // nobody wants it
    x.take('right', 10);
    expect(x.prepare(here(0, 10), 10)).toBe(15);
    expect(x.prepare(here(5, 10.5), 10)).toBeNull(); // it has been asked already
    expect(x.step(at(1490), true, here(10, 11))).toBe(false); // the other page is still at it
    x.ready();
    expect(x.step(at(1489), true, here(11, 11.1))).toBe(false); // they may think again
    expect(x.step(at(1485), true, here(15, 11.5, false))).toBe(false); // somebody would see it
    expect(x.step(at(1485), false, here(15, 11.5))).toBe(false);
    expect(x.step(at(1484), true, here(16, 11.6))).toBe(true);
    // Too far on by now: the place is made ready anew.
    expect(x.step(at(1300), true, here(200, 30))).toBe(false);
    expect(x.prepare(here(200, 30), 10)).toBe(15);
  });
  it('asks for a place again if the other page doesn’t answer, and never for one behind the last metres', () => {
    const x = new Crossing(), here = (at: number, time: number) => ({ at, time, clear: () => true });
    x.step(at(BEFORE + 6), true, here(0, 10));
    x.take('right', 10);
    expect(x.prepare(here(0, 10), 12)).toBeCloseTo(6);
    expect(x.prepare(here(1, 12), 12)).toBeNull();
    expect(x.prepare(here(2, 18.5), 12)).not.toBeNull();
    x.take('left', 19);
    expect(x.prepare(here(3, 24), 12)).toBeNull();
  });
  it('doesn’t trouble the other page as long as the ride can’t go over anyway, unless the fork is near', () => {
    const x = new Crossing(), here = (time: number, free: boolean) => ({ at: 0, time, clear: () => free });
    x.step(at(900), true, here(10, false));
    x.take('right', 10);
    expect(x.prepare(here(10, false), 12)).toBeNull();
    expect(x.prepare(here(11, true), 12)).toBeCloseTo(18);
    const y = new Crossing();
    y.step(at(BEFORE + 90), true, here(10, false));
    y.take('right', 10);
    expect(y.prepare(here(10, false), 12)).toBeCloseTo(18);
  });
  it('goes over just before the fork at the latest, and waits there for the other map if it isn’t there yet', () => {
    const x = new Crossing();
    x.step(at(500), false);
    x.take('right');
    expect(x.now(0.4)).toMatchObject({ right: { picked: true }, part: 0.4, waits: false });
    expect(x.step(at(BEFORE + 5), true)).toBe(false);
    expect(x.step(at(BEFORE - 1), false)).toBe(false);
    expect(x.waits).toBe(true);
    expect(x.step(at(BEFORE - 1), true)).toBe(true);
    expect(x.waits).toBe(false);
  });
  it('lets them think again', () => {
    const x = new Crossing();
    x.step(at(500), true);
    x.take('right'); x.take('left');
    expect(x.step(at(10), true)).toBe(false);
  });
  it('goes on asking behind an early crossing, with the road they have chosen', () => {
    const x = new Crossing();
    x.reset();
    x.step(nextFork('ruda-plus', FORKS[0]!.roads['ruda-plus']!.at - 1000, false, ways('ruda-plus')[0].length), true);
    expect(x.now(0)).toMatchObject({ metres: 1000, left: { name: 'Kazlųrūdietiškas', picked: false }, right: { name: 'Kazlųrūdietiškas+', picked: true }, part: null });
  });
  it('doesn’t ask again at the fork they have just come straight over', () => {
    const x = new Crossing();
    x.reset(true);
    x.step(at(20), true);
    expect(x.now(0)).toBeNull();
    x.step(at(SIGHT + 100), true);
    x.step(at(1000), true);
    expect(x.now(0)).not.toBeNull();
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
