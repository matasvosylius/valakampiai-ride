/** A ride that goes over to the road of another map where the two part. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAPS, type MapId } from '../src/maps';
import { across, BEFORE, Crossing, landed, SIGHT, straighten } from '../src/over/crossing';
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
/** What the main program does with it. */
const go = (a: MapId, from: number, { back = false, lap }: { back?: boolean; lap?: Lapping } = {}) => {
  const [one] = ways(a), first = nextFork(a, from, back, one.length)!, { s, choice: c, route } = upTo(a, from, back, first.shared ? BEFORE : first.stay.bends), to = ways(c.other.map), dir = c.other.back ? -1 : 1;
  const place = { about: c.other.at + dir * (c.shared ? -c.metres : c.other.bends), at: route.latLon(route.wrap(back ? route.length - s.at : s.at)) }, L = to[0].length;
  const own = MAPS[c.other.map].line, line = c.other.back ? L - own : own, how = lap ?? (c.stay.ends ? 'line' : c.shared > 0 && !s.leads && !s.untimed && !s.returns && s.lapMetres < c.shared - c.metres ? 'on' : 'new');
  let here: number, right = 0;
  if (c.shared) ({ s: here, right } = landed(to[0], place));
  else { const { dx, dn } = ways(a)[back ? 1 : 0].at(s.at), way = to[c.other.back ? 1 : 0], q = across(way, { at: place.at, from: [dx, dn] }, c.other.back ? L - place.about : place.about, () => 0).s; here = c.other.back ? L - q : q; }
  const at = c.other.back ? L - here : here;
  return { s, c, here, at, line, right, how, over: Session.over(to, structuredClone(s.handed()), { back: c.other.back, at, line, lap: how }, T0 + s.elapsed), to };
};

describe('the ride on the other map', () => {
  it('goes on at the same place, with everything that was counted', () => {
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
  it('bends no more once they have chosen to ride straight on', () => {
    const [b] = ways('bezdonys'), s = FORKS[0]!.roads.bezdonys!.at - FORKS[0]!.roads.bezdonys!.bends!, p = b.at(s), was = b.at(s + 20);
    straighten(b, s);
    expect(b.at(s + 20).dx * p.dx + b.at(s + 20).dn * p.dn).toBeGreaterThan(0.999);
    b.mend();
    expect(b.at(s + 20)).toEqual(was);
    expect(was.dx * p.dx + was.dn * p.dn).toBeLessThan(0.2);
  });
  it('comes to the road later if they are far over the junction already', () => {
    // A second in the background, and they are 40 m on.
    const [b] = ways('bezdonys'), way = ways('treniruociu')[1], fork = FORKS[0]!.roads, s = fork.bezdonys!.at - 14, p = b.at(s), L = way.length;
    straighten(b, s);
    const j = across(way, { at: b.latLon(s + 40), from: [p.dx, p.dn] }, L - (fork.treniruociu!.at - 26), () => 0);
    b.mend();
    expect(j.to).toBeGreaterThan(L - fork.treniruociu!.at + 30);
    expect(j.to - j.s).toBeGreaterThan(15);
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

  it('keeps the watts that the trainer holds', () => {
    const { s, choice: c } = upTo('treniruociu', 42_000);
    s.erg.hold(240, s.power);
    const over = on(Session.over(ways('bezdonys'), s.handed(), { back: false, at: c.other.at - c.metres, line: MAPS.bezdonys.line, lap: 'line' }, T0 + s.elapsed), 5);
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
  const at = (metres: number) => nextFork('bezdonys', FORKS[0]!.roads.bezdonys!.at + metres, true, ways('bezdonys')[0].length)!;
  it('shows the fork in time, each road on its side, and stays on this map by itself', () => {
    const x = new Crossing();
    x.step(at(SIGHT + 50), false);
    expect(x.now(0)).toBeNull();
    x.step(at(900), false);
    expect(x.now(0)).toMatchObject({ left: { name: 'Bezdonių - Tapelių ratas', way: 'Turn left, 20.3 km', picked: true }, right: { name: 'Treniruočių ratas', way: 'Turn right, 42.1 km', picked: false }, part: null });
    for (let m = 900; m > -5; m -= 10) expect(x.step(at(Math.max(0, m)), true)).toBe(false);
  });
  it('goes over just before the fork, once the other map is there, and waits for it otherwise', () => {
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
  it('misses no fork in the background, where a second goes by between two looks', () => {
    const x = new Crossing(), L = ways('bezdonys')[0].length, fork = FORKS[0]!.roads.bezdonys!.at, near = (metres: number) => nextFork('bezdonys', fork - metres, false, L);
    x.step(near(40), true);
    x.take('left');
    expect(x.step(near(16), true)).toBe(false);
    expect(x.step(near(-6), false)).toBe(false);
    expect([x.waits, x.choice?.metres]).toEqual([true, 0]);
    expect(x.step(near(-6), true)).toBe(true);
    // Whoever wants to stay does so.
    const y = new Crossing();
    y.step(near(12), true);
    expect(y.step(near(-6), true)).toBe(false);
    expect(y.choice).toBeNull();
  });
  it('lets them think again', () => {
    const x = new Crossing();
    x.step(at(500), true);
    x.take('right'); x.take('left');
    expect(x.step(at(10), true)).toBe(false);
  });
  it('doesn’t ask again at the fork they have just come over', () => {
    const x = new Crossing();
    x.reset(true);
    x.step(at(20), true);
    expect(x.now(0)).toBeNull();
    x.step(at(SIGHT + 100), true);
    x.step(at(1000), true);
    expect(x.now(0)).not.toBeNull();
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
