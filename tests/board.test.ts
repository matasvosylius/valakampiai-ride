import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error The server side is plain JavaScript without type declarations.
import * as server from '../server/board.mjs';
import { addLap, comeBack, isOff, lapDone, me, nameMe, rideDone, settle, takeOff, waiting, type Row } from '../src/board/client';
import { PARTS, near, standing, timeOver, turned } from '../src/board/compare';
import { against } from '../src/board/own-best';
import { LAP, Meter, owed, ridden, untold } from '../src/board/ridden';
import { DEFAULT_RIDER, riderOf } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';
import { mirrored } from '../src/ride/turning';
import { nth, tenths } from '../src/ui/dom';

const { LOOPS, PARTS: SERVER_PARTS, ROAD, cleanName, createBoard, pretend, redis, weekOf, wrongWith } = server as {
  PARTS: number; ROAD: Record<string, number>; LOOPS: Record<string, { length: number }>; cleanName(s: unknown): string | null; weekOf(now: number): string; wrongWith(lap: object): string | null;
  createBoard(o: object): (r: Request) => Promise<Response>; pretend(now?: () => number): (c: unknown[][]) => Promise<unknown[]>; redis(url: string, token: string): (c: unknown[][]) => Promise<unknown[]>;
};
const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData), longOnes = (['ruda', 'bezdonys', 'ruda-plus', 'treniruociu'] as const).map((map) => [map, new Route(JSON.parse(readFileSync(`public/data/${map}/route.json`, 'utf8')) as RouteData)] as const);

const even = (seconds: number) => new Array<number>(PARTS).fill(seconds / PARTS);
/** Rides `laps` laps with these watts at each second. */
function ride(watts: (t: number) => number, o: { kg?: number; from?: number; laps?: number; real?: boolean; at?: (s: Session, t: number) => void; draft?: number } = {}) {
  const s = new Session(route, o.kg ? riderOf(o.kg, 9) : DEFAULT_RIDER, null, null, 0, o.from);
  s.draft = o.draft ?? 0;
  for (let t = 0; s.laps.length < (o.laps ?? 1) && t < 9000; t++) { s.reading({ power: watts(t), cadence: 85 }, o.real ?? true); o.at?.(s, t); s.advance(1, t); }
  return s;
}

describe('the lap for the list', () => {
  it('is the fastest one, with its own watts', () => {
    const s = ride((t) => (t < 700 ? 150 : 230), { laps: 3 });
    expect(s.best!.seconds).toBe(Math.min(...s.laps));
    expect(s.best!.watts).toBeCloseTo(230, 0);
    expect(s.summary().best).toMatchObject({ riderKg: 75, bikeKg: 9 });
  });
  it('needs a full one, which a rider on a trainer hears', () => {
    const short = (o: Parameters<typeof ride>[1]) => ride(() => 200, o).summary().short;
    expect([short({}), short({ laps: 0 }), short({ real: false })]).toEqual([false, true, false]);
  });
  it('is not one with the keyboard, not even for a second', () => {
    expect(ride(() => 200, { real: false }).best).toBeNull();
    const part = ride(() => 200, { laps: 2, at: (s, t) => { if (t === 300) s.reading({ power: 200 }); } });
    expect(part.best!.seconds).toBe(part.laps[1]);
  });
  it('may have a pause, in which its clock stands still', () => {
    const plain = ride(() => 200), rest = ride(() => 200, { at: (s, t) => { if (t === 100) { s.paused = true; s.advance(60, t); s.paused = false; } } });
    expect(rest.lapCounted).toBe(true);
    expect(rest.best).toEqual(plain.best);
    expect(wrongWith(rest.summary().best!)).toBeNull();
  });
  it('counts the other way round as well, with its parts where the others have theirs', () => {
    const other = mirrored(route), there = ride(() => 200), back = ride(() => 200, { at: (q, t) => { if (t === 0) q.reverse(other); } });
    expect(back.back && back.lapCounted).toBe(true);
    const lap = back.summary().best!, sum = lap.parts.reduce((a, p) => a + p, 0);
    expect(sum).toBeCloseTo(lap.seconds, 3);
    expect(Math.abs(lap.seconds / there.best!.seconds - 1)).toBeLessThan(0.02);
    expect(wrongWith(lap)).toBeNull();
    // Against itself, seen the way it was ridden, it is level all along.
    const row: Row = { who: 'a', name: 'A', seconds: lap.seconds, watts: 200, day: null, parts: lap.parts };
    const again = ride(() => 200, { laps: 1, at: (q, t) => { if (t === 0) q.reverse(other); if (t > 60 && t % 60 === 0) expect(Math.abs(standing([turned(row)], undefined, route.length, q.lapBegan, q.lapMetres, q.lapTime)!.gap)).toBeLessThan(6); } });
    expect(again.laps.length).toBe(1);
  });
  it('goes on after turning round by mistake, with the detour in its time', () => {
    const other = mirrored(route), plain = ride(() => 200, { from: 2680 });
    const s = ride(() => 200, { from: 2680, at: (q, t) => { if (t === 300) q.reverse(other); if (t === 330) q.reverse(route); } });
    expect([s.laps.length, s.back, s.lapCounted]).toEqual([1, false, true]);
    // Half a minute back and the same way again.
    expect(s.best!.seconds - plain.best!.seconds).toBeGreaterThan(50);
    expect(s.best!.seconds - plain.best!.seconds).toBeLessThan(75);
    expect(s.best!.parts.reduce((a, p) => a + p, 0)).toBeCloseTo(s.best!.seconds, 3);
    expect(s.best!.watts).toBeCloseTo(200, 0);
    expect(wrongWith(s.summary().best!)).toBeNull();
    // It ends where it began, and is one lap in the file as well.
    expect(Math.abs(s.lapBegan - 2680)).toBeLessThan(0.01);
    expect(s.lapMetres).toBeLessThan(12);
    expect(s.lapMarks()[0]!.start).toBe(0);
    expect(s.lapMarks()[0]!.end).toBeGreaterThan(plain.best!.seconds);
  });
  it('begins anew for whoever rides back past its beginning', () => {
    const other = mirrored(route), s = ride(() => 200, { laps: 0, from: 2680 });
    let began = 0; const clock: number[] = [], metres: number[] = [];
    for (let t = 0; t < 260; t++) {
      if (t === 60) s.reverse(other); if (t === 200) s.reverse(route);
      s.reading({ power: 200, cadence: 85 }, true); s.advance(1, t); clock.push(s.lapTime); metres.push(s.lapMetres);
      if (!began && t > 60 && clock[t]! < clock[t - 1]!) began = t;
      // The line stays where they set off, whichever way they see the loop.
      expect(Math.abs((s.back ? route.length - s.lapBegan : s.lapBegan) - 2680)).toBeLessThan(0.01);
    }
    // The first one goes on when they turn round, all the way back. The clock only starts again at the line.
    expect(clock[80]).toBeCloseTo(81, 6); expect(metres[80]).toBeLessThan(metres[59]!); expect(metres[80]).toBeGreaterThan(50);
    expect(began).toBeGreaterThan(100); expect(began).toBeLessThan(130); expect(clock[began]).toBeLessThan(1);
    // And the new one goes on when they turn round once more.
    expect(clock[230]! - clock[began]!).toBeCloseTo(230 - began, 6);
    expect([s.laps.length, s.best, s.returns, s.lapMarks().length]).toEqual([0, null, true, 2]);
  });
  it('begins at the same line for everybody, wherever they set off', () => {
    const line = 2780, L = route.length;
    for (const from of [2680, 2780, 4000, 100]) {
      const s = new Session(route, DEFAULT_RIDER, null, null, 0, from, line), lead = route.wrap(line - from), clock: number[] = []; let t = 0;
      expect([s.leads, s.ahead, s.lapBegan]).toEqual([lead > 0, lead, line]);
      while (!s.laps.length && t < 3000) {
        s.reading({ power: 200, cadence: 85 }, true); s.advance(1, ++t); clock.push(s.lapTime);
        if (s.leads) { expect([s.lapTime, s.lapMetres, s.lapCounted]).toEqual([0, 0, false]); expect(s.ahead).toBeCloseTo(lead - s.distance, 6); } else expect(s.ahead).toBe(0);
        expect(s.lapBegan).toBeCloseTo(line, 6);
      }
      // One lap is the loop once round, from the line to the line, without the way there.
      expect(s.laps.length, `${from}`).toBe(1); expect(s.lapCounted).toBe(true); expect(Math.abs(s.distance - lead - L)).toBeLessThan(12); expect(Math.abs(s.lapS - line)).toBeLessThan(12);
      const began = clock.findIndex((c) => c > 0); expect(clock[began]).toBeLessThan(1.01); expect(clock[began + 60]! - clock[began]!).toBeCloseTo(60, 6);
      expect(s.best!.parts.reduce((a, p) => a + p, 0)).toBeCloseTo(s.best!.seconds, 3); expect(s.best!.watts).toBeCloseTo(200, 0); expect(wrongWith(s.summary().best!)).toBeNull();
      // The way there has a mark of its own in the file, so that laps in it are as long as in the game.
      expect(s.lapMarks().length).toBeLessThanOrEqual(lead > 0 ? 3 : 2);
    }
    // Two who set off at different places have the same lap: only the speed they bring to the line tells them apart.
    const time = (from: number) => { const s = new Session(route, DEFAULT_RIDER, null, null, 0, from, line); for (let t = 0; !s.laps.length; t++) { s.reading({ power: 200, cadence: 85 }, true); s.advance(1, t); } return s.laps[0]!; };
    expect(Math.abs(time(2680) - time(4000))).toBeLessThan(3);
  });
  it('waits for the line from the other side when they turn round before the first lap', () => {
    const other = mirrored(route), line = 2780, s = new Session(route, DEFAULT_RIDER, null, null, 0, 2500, line); let t = 0;
    const go = (seconds: number) => { for (let k = 0; k < seconds; k++) { s.reading({ power: 200, cadence: 85 }, true); s.advance(1, ++t); } };
    go(25); const left = s.ahead; expect(left).toBeGreaterThan(80); expect(left).toBeLessThan(270);
    s.reverse(other); expect(s.leads).toBe(true); expect(s.ahead).toBeCloseTo(route.length - left, 6); expect(route.length - s.lapBegan).toBeCloseTo(line, 6);
    go(10); s.reverse(route); expect(s.ahead).toBeGreaterThan(left); expect(s.ahead).toBeLessThan(left + 120); expect(s.lapBegan).toBeCloseTo(line, 6); expect(s.returns).toBe(false);
    // All the way round the other way: a lap from line to line.
    s.reverse(other); while (!s.laps.length && t < 4000) go(1);
    expect([s.laps.length, s.lapCounted, s.back]).toEqual([1, true, true]); expect(Math.abs(route.length - s.lapS - line)).toBeLessThan(12);
  });
  it('is the whole loop, however often and wherever they turn round', () => {
    const other = mirrored(route), plain = ride(() => 200, { from: 2680 }), turns = [100, 160, 300, 380, 420, 440];
    const s = ride(() => 200, { from: 2680, at: (q, t) => { if (turns.includes(t)) q.reverse(q.back ? route : other); } });
    // Every stretch back is ridden twice more: 60, 80 and 20 seconds of it.
    expect([s.laps.length, s.back, s.returns]).toEqual([1, false, false]);
    expect(s.best!.seconds - plain.best!.seconds).toBeGreaterThan(260); expect(s.best!.seconds - plain.best!.seconds).toBeLessThan(380);
    expect(s.best!.parts.reduce((a, p) => a + p, 0)).toBeCloseTo(s.best!.seconds, 3);
    expect(wrongWith(s.summary().best!)).toBeNull();
    // To and fro on the same kilometre is no lap, however long.
    const idle = ride(() => 200, { laps: 0, from: 2680 });
    for (let t = 0; t < 2400; t++) { if (t % 120 === 100) idle.reverse(idle.back ? route : other); idle.reading({ power: 200, cadence: 85 }, true); idle.advance(1, t); }
    expect(idle.distance).toBeGreaterThan(2 * route.length); expect(idle.laps).toEqual([]);
  });
});

describe('the check', () => {
  it('uses the physics of the game', () => {
    expect(SERVER_PARTS).toBe(PARTS);
    expect(ROAD).toMatchObject({ length: route.length, crr: DEFAULT_RIDER.crr, rho: DEFAULT_RIDER.rho, efficiency: DEFAULT_RIDER.efficiency, cda: DEFAULT_RIDER.cda });
    expect([LAP, LOOPS.valakampiai!.length]).toEqual([route.length, route.length]);
    for (const [map, long] of longOnes) { const { length, drop = 0 } = LOOPS[map]! as { length: number; drop?: number }, [a, b] = long.open ?? [0, 0]; expect(length).toBeCloseTo(long.lap, 6); expect(drop).toBeCloseTo(Math.abs(long.elevation(a) - long.elevation(b)), 0); }
    expect(ROAD.cda! * (60 / ROAD.cdaAt!) ** ROAD.cdaPower!).toBeCloseTo(riderOf(60, 9).cda, 6);
  });
  it('lets every honest lap through', () => {
    const ways: [string, (t: number) => number][] = [['even', () => 1], ['in sprints', (t) => (t % 60 < 15 ? 2.5 : 0.5)], ['fading', (t) => 1.4 - t / 1500], ['hard at the line', (t) => (t % 600 > 560 ? 2.6 : 0.88)]];
    for (const kg of [50, 75, 100]) for (const perKg of [1.5, 3, 5.5]) for (const [name, share] of ways) for (const draft of [0, 0.4]) {
      const s = ride((t) => kg * perKg * share(t), { kg, laps: 2, draft }), lap = s.summary().best!;
      expect(lap.watts / kg > 7 ? 'legs' : wrongWith(lap), `${kg} kg, ${perKg} W/kg ${name}, draft ${draft}`).toBe(lap.watts / kg > 7 ? 'legs' : null);
    }
  });
  it.each(longOnes)('lets every honest lap of the long loop %s through as well, and none of the short one', (map, long) => {
    for (const kg of [50, 75, 100]) for (const perKg of [1.2, 3, 5]) for (const draft of [0, 0.4]) {
      const s = new Session(long, riderOf(kg, 9), null, null, 0, 180);
      s.draft = draft;
      for (let t = 0; !s.laps.length && t < 20_000; t++) { s.reading({ power: kg * perKg * (t % 60 < 15 ? 1.9 : 0.7), cadence: 85 }, true); s.advance(1, t); }
      const lap = s.summary().best!;
      expect(wrongWith({ map, ...lap }), `${kg} kg, ${perKg} W/kg, draft ${draft}, ${lap.seconds} s`).toBeNull();
      expect(wrongWith({ map, ...lap, seconds: lap.seconds * 0.65, parts: lap.parts.map((p) => p * 0.65) })).not.toBeNull();
    }
    const short = ride(() => 220).summary().best!;
    expect(wrongWith({ map, ...short })).toBe('numbers');
    for (const other of [...longOnes.map(([m]) => m).filter((m) => m !== map), 'moon', 'toString', 7, null]) expect(wrongWith({ map: other, ...short })).toBe('numbers');
  });
  it('stops the impossible ones', () => {
    const honest = ride(() => 220).summary().best!;
    expect(wrongWith({ ...honest, seconds: honest.seconds * 0.72, parts: honest.parts.map((p) => p * 0.72) })).toBe('time');
    expect(wrongWith({ ...honest, watts: 60 })).toBe('time');
    expect(wrongWith({ ...honest, watts: 560 })).toBe('legs');
    for (const bad of [{ seconds: 5 }, { seconds: NaN }, { seconds: '500' }, { watts: Infinity }, { riderKg: 5 }, { bikeKg: 0 }, { parts: undefined }, { parts: [1] }, { parts: honest.parts.map((p) => p + 1) }, { parts: honest.parts.map((p, i) => (i ? p : 'x')) }]) expect(wrongWith({ ...honest, ...bad })).toBe('numbers');
  });
  it('takes names as people write them, and nothing else', () => {
    expect(cleanName('  Žydrūnė   K. ')).toBe('Žydrūnė K.');
    expect(cleanName('<b>Al</b>')).toBe('bAlb');
    expect(cleanName('Jo\u202E\u0000nas')).toBe('Jonas');
    for (const bad of ['', 'a', '..', 'x'.repeat(21), 'www.spam', 'buy at spam.com', 7, null]) expect(cleanName(bad)).toBeNull();
  });
});

describe('the list', () => {
  const NOW = Date.parse('2026-12-23T18:00:00Z'), ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const lap = { watts: 230, riderKg: 75, bikeKg: 9 };
  type Sent = { seconds?: number; parts?: number[] };
  const start = () => {
    const at = { now: NOW }, clock = () => at.now, db = pretend(clock), answer = createBoard({ send: () => db, now: clock });
    const ask = async (method: string, given?: object, headers: Record<string, string> = {}, about = '') => {
      const seconds = (given as Sent | undefined)?.seconds, body = given && seconds ? { parts: even(seconds), ...given } : given;
      const r = await answer(new Request(`https://ride.test/api/board${about}`, { method, headers: { host: 'ride.test', origin: 'https://ride.test', 'content-type': 'application/json', 'x-real-ip': '1.2.3.4', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }));
      return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() as Record<string, never> & { week: { name: string; seconds: number; who: string }[]; all: { name: string }[]; most: { who: string; name: string; laps: number; km: number }[]; riders: number; laps: number; error: string } };
    };
    return { at, ask, db };
  };
  /** A browser that remembers, and whose game talks to `ask`. `net.works`: whether the internet does. */
  const browser = (at: { now: number }, ask: ReturnType<typeof start>['ask']) => {
    const kept = new Map<string, string>(), net = { works: true, /** The site hears it, but its answer gets lost. */ deaf: false, sent: [] as Record<string, unknown>[] };
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      net.sent.push(body);
      if (!net.works) throw new Error('offline');
      at.now += 60_000;
      const a = await ask(init.method!, body);
      if (net.deaf) throw new Error('closed');
      return Response.json(a.body, { status: a.status });
    });
    return { kept, net };
  };
  /** A ride of so many metres on a trainer, at 30 km/h. */
  const rode = (metres: number) => { const m = new Meter(); m.start(); m.move(metres, metres / (30 / 3.6), true); m.keep(); };

  it('puts the fastest first and tells everybody their place', async () => {
    const { ask } = start();
    expect((await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 610 })).body).toMatchObject({ week: 1, all: 1, better: true });
    expect((await ask('POST', { ...lap, id: ID(2), name: 'Jonas', seconds: 580.44 })).body).toMatchObject({ week: 1, all: 1 });
    expect((await ask('POST', { ...lap, id: ID(3), name: 'Rasa', seconds: 700 })).body).toMatchObject({ week: 3, all: 3 });
    const { body, cache } = await ask('GET');
    expect(body.week.map((r) => r.name)).toEqual(['Jonas', 'Ona', 'Rasa']);
    expect(body.week[0]).toMatchObject({ seconds: 580.44, watts: 230, day: '2026-12-23', parts: even(580).map(() => 29) });
    expect(cache).toContain('s-maxage');
  });
  it('keeps the times of each loop apart, and the rider and their kilometres together', async () => {
    const { ask } = start(), names = async (about = '') => { const { week, all } = (await ask('GET', undefined, {}, about)).body; return [week, all].map((l) => l.map((r) => `${r.name} ${(r as { seconds?: number }).seconds}`)); };
    await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 610 });
    expect((await ask('POST', { ...lap, map: 'ruda', id: ID(2), name: 'Jonas', seconds: 3500 })).body).toMatchObject({ week: 1, all: 1 });
    expect((await ask('POST', { ...lap, map: 'ruda', id: ID(1), seconds: 3600 })).body).toMatchObject({ name: 'Ona', week: 2, all: 2 });
    expect([await names(), await names('?map=ruda'), await names('?map=moon')]).toEqual([[['Ona 610'], ['Ona 610']], [['Jonas 3500', 'Ona 3600'], ['Jonas 3500', 'Ona 3600']], [['Ona 610'], ['Ona 610']]]);
    expect((await ask('POST', { ...lap, map: 'moon', id: ID(1), seconds: 3600 })).status).toBe(422);
    await ask('POST', { rename: true, id: ID(1), name: 'Ona K.' });
    expect([(await names())[1], (await names('?map=ruda'))[1]]).toEqual([['Ona K. 610'], ['Jonas 3500', 'Ona K. 3600']]);
    await ask('DELETE', { id: ID(1) });
    expect([(await names())[1], (await names('?map=ruda'))[1]]).toEqual([[], ['Jonas 3500']]);
  });
  it('has a list of its own for each loop', async () => {
    const { ask } = start(), all = async (about: string) => (await ask('GET', undefined, {}, about)).body.all.map((r) => (r as { seconds?: number }).seconds);
    for (const [map, seconds] of [['ruda', 3500], ['bezdonys', 2300], ['treniruociu', 4700]] as const) await ask('POST', { ...lap, map, id: ID(1), name: 'Ona', seconds, parts: even(seconds) });
    expect([await all(''), await all('?map=ruda'), await all('?map=bezdonys'), await all('?map=treniruociu')]).toEqual([[], [3500], [2300], [4700]]);
  });
  it('hears from the game which loop a lap was ridden on', async () => {
    const { at, ask } = start(), { net, kept } = browser(at, ask);
    vi.stubGlobal('location', { search: '?map=ruda' });
    vi.resetModules();
    const there = await import('../src/board/client');
    await there.lapDone({ ...lap, seconds: 3500, parts: even(3500) });
    expect(net.sent.at(-1)).toMatchObject({ map: 'ruda', seconds: 3500 });
    expect((await ask('GET', undefined, {}, '?map=ruda')).body.all.length).toBe(1);
    // One that has to wait stays apart from the laps of the other loop.
    net.works = false;
    await there.lapDone({ ...lap, seconds: 3400, parts: even(3400) });
    expect([kept.has('valakampiai-lap-ruda'), waiting()]).toEqual([true, null]);
    vi.resetModules();
  });
  it('keeps the best time of each rider', async () => {
    const { ask } = start();
    await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600 });
    expect((await ask('POST', { ...lap, id: ID(1), name: 'Slow Ona', seconds: 650 })).body).toMatchObject({ better: false, best: 600 });
    await ask('POST', { ...lap, id: ID(1), name: 'Fast Ona', seconds: 590 });
    expect((await ask('GET')).body.all).toMatchObject([{ name: 'Fast Ona', seconds: 590 }]);
  });
  it('begins a new week on Monday in Vilnius', async () => {
    expect(weekOf(Date.parse('2026-12-20T21:59:00Z'))).toBe('2026-12-14');
    expect(weekOf(Date.parse('2026-12-20T22:01:00Z'))).toBe('2026-12-21');
    const { at, ask } = start();
    await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600 });
    at.now += 6 * 86_400_000;
    const { body } = await ask('GET');
    expect([body.week.length, body.all.length]).toEqual([0, 1]);
  });
  it('counts the metres and the people who rode them, and nothing else about those who stay off the list', async () => {
    const { ask, db } = start(), L = ROAD.length!, counts = async () => { const { riders, laps } = (await ask('GET')).body; return [riders, Math.round(laps * L)]; };
    expect(await counts()).toEqual([0, 0]);
    for (const n of [1, 2, 3]) expect((await ask('POST', { rode: true, metres: 1000 * n, first: true }, { 'x-real-ip': `1.1.1.${n}` })).body).toEqual({ counted: true });
    for (const n of [1, 2]) await ask('POST', { rode: true, metres: 150, first: false }, { 'x-real-ip': `1.1.1.${n}` });
    expect(await counts()).toEqual([3, 6300]);
    const { body } = await ask('GET');
    expect([body.week, body.all, body.most]).toEqual([[], [], []]);
    expect(await db([['GET', 'board:riders'], ['GET', 'board:metres']])).toEqual(['3', '6300']);
    // Pages from before parts of laps counted still add their laps, and what was ridden by then stays.
    await ask('POST', { rode: true, first: false }, { 'x-real-ip': '1.1.1.9' });
    expect(await counts()).toEqual([3, Math.round(6300 + L)]);
    expect((await ask('POST', { rode: true, metres: 500, first: true }, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await ask('POST', { rode: 'yes' })).status).toBe(400);
    for (const metres of [0, -5, 1.5, 55_001, '900', null]) expect((await ask('POST', { rode: true, metres, first: true })).status).toBe(400);
    expect(await counts()).toEqual([3, Math.round(6300 + L)]);
    const codes: number[] = [];
    for (let n = 0; n < 14; n++) codes.push((await ask('POST', { rode: true, metres: 100, first: false })).status);
    expect(codes.filter((c) => c === 429).length).toBe(2);
    // Being counted doesn't use up the tries for the list.
    expect((await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600 })).status).toBe(200);
  });
  it('adds up what everybody has ridden, with a name or without', async () => {
    const { ask } = start(), L = ROAD.length!, far = async () => (await ask('GET')).body.most.map((r) => [r.name, r.laps, r.km]);
    const went = (n: number, laps: number) => ask('POST', { rode: true, metres: Math.round(laps * L), first: false, id: ID(n), laps }, { 'x-real-ip': `1.1.1.${n}` });
    const said = (await went(1, 0.75)).body as unknown as { who: string; name: string; km: number };
    expect(said).toMatchObject({ counted: true, laps: 0.8, km: 4 });
    expect(said.name).toMatch(/^Rider \d{4}$/);
    await went(1, 1.5);
    await went(2, 1);
    expect(await far()).toEqual([[said.name, 2.3, 11.9], [expect.stringMatching(/^Rider \d{4}$/), 1, 5.3]]);
    // A lap without a name keeps the number, and one with a name puts it everywhere.
    expect((await ask('POST', { ...lap, id: ID(1), seconds: 600, laps: 0 })).body).toMatchObject({ name: said.name, km: 11.9 });
    await ask('POST', { ...lap, id: ID(2), name: 'Jonas', seconds: 580, laps: 0 });
    expect(await far()).toEqual([[said.name, 2.3, 11.9], ['Jonas', 1, 5.3]]);
    expect((await ask('POST', { ...lap, id: ID(2), seconds: 570, laps: 0 })).body).toMatchObject({ name: 'Jonas', best: 570 });
    await ask('DELETE', { id: ID(2) });
    expect(await far()).toEqual([[said.name, 2.3, 11.9]]);
  });
  it('puts a name to what is there already', async () => {
    const { ask } = start();
    expect((await ask('POST', { rename: true, id: ID(1), name: 'Ona' })).status).toBe(404);
    await ask('POST', { ...lap, id: ID(1), seconds: 600 });
    await ask('POST', { ...lap, id: ID(2), seconds: 620 });
    await ask('POST', { rode: true, metres: 5269, id: ID(1), laps: 1 });
    expect((await ask('POST', { rename: true, id: ID(1), name: ' Ona  K. ' })).body).toMatchObject({ name: 'Ona K.' });
    for (const name of ['', '!', undefined, 'www.ride.lt']) expect((await ask('POST', { rename: true, id: ID(1), name })).status).toBe(400);
    const { week, all, most } = (await ask('GET')).body as unknown as { week: Row[]; all: Row[]; most: Row[] };
    for (const list of [week, all]) expect(list.map((r) => [r.name.replace(/\d{4}/, 'n'), r.seconds, r.watts, r.parts?.length])).toEqual([['Ona K.', 600, 230, PARTS], ['Rider n', 620, 230, PARTS]]);
    expect(most.map((r) => r.name)).toEqual(['Ona K.']);
  });
  it('believes nobody who has ridden more than everybody together', async () => {
    const { ask } = start();
    for (let i = 0; i < 3; i++) await ask('POST', { rode: true, first: !i });
    for (const laps of [-5, '9', null, 1e9]) await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600, laps });
    expect((await ask('GET')).body.most).toEqual([]);
    expect((await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600, laps: 9999 })).body).toMatchObject({ laps: 3 });
    expect((await ask('POST', { rode: true, id: 'board:all', laps: 1 })).status).toBe(400);
    for (const key of ['board:all', 5, null]) expect((await ask('POST', { rode: true, key, metres: 500 })).status).toBe(400);
  });
  it('hears of every ride by itself, once, also after the internet was gone', async () => {
    const { at, ask } = start(), { net } = browser(at, ask), all = async () => { at.now += 11 * 60_000; const b = (await ask('GET')).body; return [b.riders, Math.round(b.laps * ROAD.length!), b.most.map((r) => r.km)]; };
    net.works = false;
    rode(3200);
    await rideDone();
    expect(untold()).toBeCloseTo(3200);
    net.works = true;
    rode(1500);
    expect(await rideDone()).toMatchObject({ km: 4.7, name: me()!.called });
    expect([untold(), owed()]).toEqual([0, 0]);
    await rideDone();
    expect(await all()).toEqual([1, 4700, [4.7]]);
    // Always the same rider, and only the first time a new person. What got no answer goes again as it was.
    expect(net.sent.map((b) => [b.metres, b.first, b.id === me()!.id])).toEqual([[3200, true, true], [3200, true, true], [1500, false, true]]);
    expect(net.sent[0]!.key).toBe(net.sent[1]!.key);
    expect(net.sent[1]!.key).not.toBe(net.sent[2]!.key);
    // More than the site takes in one go is told bit by bit.
    rode(58_000);
    await rideDone();
    expect(await all()).toEqual([1, 62_700, [62.7]]);
    expect(net.sent.slice(3).map((b) => b.metres)).toEqual([55_000, 3000]);
  });
  it('counts a ride once when the page closes before the answer is there', async () => {
    const { at, ask } = start(), { net, kept } = browser(at, ask), all = async () => { at.now += 11 * 60_000; const b = (await ask('GET')).body; return [b.riders, Math.round(b.laps * ROAD.length!), b.most.map((r) => r.km)]; };
    net.deaf = true;
    rode(4000);
    await rideDone();
    // The site has it, but the game never heard so.
    expect([await all(), untold()]).toEqual([[1, 4000, [4]], 4000]);
    net.deaf = false;
    rode(2000);
    expect(await rideDone()).toMatchObject({ km: 6 });
    expect([await all(), untold(), kept.has('valakampiai-parcel')]).toEqual([[1, 6000, [6]], 0, false]);
    // A lap that goes on the list brings no kilometres of its own.
    await lapDone({ ...lap, seconds: 600, parts: even(600) });
    expect([await all(), net.sent.at(-1)!.laps]).toEqual([[1, 6000, [6]], undefined]);
  });
  it('tries again after the database has failed in the middle of it', async () => {
    const real = pretend(() => NOW), broken = { on: true }, answer = createBoard({ send: () => async (commands: unknown[][]) => { if (broken.on && commands.some(([c]) => c === 'INCRBY')) throw new Error('down'); return real(commands); }, now: () => NOW });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const tell = async () => (await answer(new Request('https://ride.test/api/board', { method: 'POST', headers: { host: 'ride.test', origin: 'https://ride.test', 'content-type': 'application/json' }, body: JSON.stringify({ rode: true, key: ID(7), metres: 900, first: true, id: ID(1), laps: 0.17 }) }))).status;
    expect(await tell()).toBe(502);
    broken.on = false;
    expect([await tell(), await tell()]).toEqual([200, 200]);
    expect(await real([['GET', 'board:metres'], ['GET', 'board:riders'], ['ZSCORE', 'board:most', (await real([['ZRANGE', 'board:most', 0, 0, 'WITHSCORES']]) as string[][])[0]![0]]])).toEqual(['900', '1', '0.17']);
  });
  it('gets everybody’s fastest lap by itself, and the name when there is one', async () => {
    const { at, ask } = start(), { net } = browser(at, ask), L = ROAD.length!;
    const lists = async () => { at.now += 11 * 60_000; const { all, most } = (await ask('GET')).body as unknown as { all: Row[]; most: { name: string; laps: number }[] }; return [all.map((r) => [r.name, r.seconds]), most.map((r) => [r.name, r.laps])]; };
    const of = (seconds: number, watts = 230) => ({ ...lap, watts, seconds, parts: even(seconds) }), done = (best: ReturnType<typeof of> | null) => { rode(L); return lapDone(best); };
    await done(of(640));
    const called = me()!.called!;
    expect(called).toMatch(/^Rider \d{4}$/);
    expect(waiting()).toBeNull();
    await done(of(610)); await done(null);
    expect(await settle()).toMatchObject({ best: 610, week: 1, laps: 3, name: called });
    expect(await lists()).toEqual([[[called, 610]], [[called, 3]]]);
    expect(await nameMe('Ona')).toBe('Ona');
    expect(await lists()).toEqual([[['Ona', 610]], [['Ona', 3]]]);
    // They can change it later, and what they ride from then on carries the new one.
    await nameMe('Ona K.');
    expect(await lists()).toEqual([[['Ona K.', 610]], [['Ona K.', 3]]]);
    expect(await settle()).toMatchObject({ name: 'Ona K.' });
    await nameMe('Ona');
    // Also when the connection was gone for a while. Nothing is added twice.
    net.works = false;
    await done(of(590));
    expect(waiting()!.seconds).toBe(590);
    net.works = true;
    expect(await settle()).toMatchObject({ best: 590, name: 'Ona' });
    await rideDone();
    expect(await lists()).toEqual([[['Ona', 590]], [['Ona', 4]]]);
    // One the list will never take doesn't stay in the way.
    await done(of(400, 60));
    expect([waiting(), await settle()]).toEqual([null, null]);
  });
  it('leaves out whoever wants to stay off, until they come back', async () => {
    const { at, ask } = start(), { net } = browser(at, ask), L = ROAD.length!, of = (seconds: number) => ({ ...lap, seconds, parts: even(seconds) });
    const lists = async () => { at.now += 11 * 60_000; const b = (await ask('GET')).body; return [b.all.length, b.most.length, Math.round(b.laps)]; };
    rode(L); await lapDone(of(600));
    expect(await lists()).toEqual([1, 1, 1]);
    await takeOff();
    expect([isOff(), me(), await lists()]).toEqual([true, null, [0, 0, 1]]);
    rode(L); await lapDone(of(590));
    expect([await lists(), await settle(), waiting()]).toEqual([[0, 0, 2], null, null]);
    expect(net.sent.at(-1)).toEqual({ rode: true, key: expect.any(String), metres: 5269, first: false }); // with what was left of the metre before
    comeBack();
    rode(L); await lapDone(of(595));
    expect(await lists()).toEqual([1, 1, 3]);
  });
  it('keeps a lap from before this was so to itself, until the rider adds it', async () => {
    const { at, ask } = start(), { kept } = browser(at, ask);
    kept.set('valakampiai-lap', JSON.stringify({ lap: { ...lap, seconds: 600, parts: even(600) }, at: Date.now() }));
    await settle(); await rideDone();
    expect([waiting()?.seconds, (await ask('GET')).body.all]).toEqual([600, []]);
    expect(await addLap(waiting()!, '')).toMatchObject({ best: 600, name: me()!.called });
    expect(waiting()).toBeNull();
  });
  it('forgets a lap that never got through after a week', async () => {
    const { at, ask } = start(), { net } = browser(at, ask);
    net.works = false;
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    try {
      await lapDone({ ...lap, seconds: 600, parts: even(600) });
      vi.setSystemTime(NOW + 6 * 86_400_000); expect(waiting()?.seconds).toBe(600);
      vi.setSystemTime(NOW + 8 * 86_400_000); expect(waiting()).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('gives nobody’s secret away, and keeps no weight', async () => {
    const { ask } = start();
    await ask('POST', { ...lap, id: ID(1), name: 'Ona', seconds: 600 });
    const text = JSON.stringify((await ask('GET')).body);
    expect(text).not.toContain(ID(1));
    expect(text).not.toMatch(/kg/i);
  });
  it('lets a rider take only their own time off', async () => {
    const { ask } = start();
    for (const n of [1, 2]) await ask('POST', { ...lap, id: ID(n), name: `Rider ${n}`, seconds: 600 + n });
    expect((await ask('DELETE', { id: ID(1) })).status).toBe(200);
    const { body } = await ask('GET');
    expect([body.week.map((r) => r.name), body.all.map((r) => r.name)]).toEqual([['Rider 2'], ['Rider 2']]);
  });
  it('refuses what doesn’t come from the game or can’t be', async () => {
    const { ask } = start(), good = { ...lap, id: ID(1), name: 'Ona', seconds: 600 };
    expect((await ask('POST', good, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await ask('POST', good, { origin: 'null' })).status).toBe(403);
    expect((await ask('POST', good, { 'content-type': 'text/plain' })).status).toBe(403);
    expect((await ask('POST', { ...good, id: 'board:all' })).status).toBe(400);
    expect((await ask('POST', { ...good, name: '!' })).status).toBe(400);
    expect((await ask('POST', { ...good, name: 'x'.repeat(2000) })).status).toBe(413);
    expect((await ask('POST', { ...good, seconds: 330 })).status).toBe(422);
    expect((await ask('PUT', good)).status).toBe(405);
    expect((await ask('GET')).body.all).toEqual([]);
  });
  it('slows down whoever tries all the time', async () => {
    const { at, ask } = start(), codes: number[] = [];
    for (let n = 0; n < 14; n++) codes.push((await ask('POST', { ...lap, id: ID(n), name: 'Ona', seconds: 600 })).status);
    expect(codes.filter((c) => c === 429).length).toBe(2);
    at.now += 601_000;
    expect((await ask('POST', { ...lap, id: ID(20), name: 'Ona', seconds: 600 })).status).toBe(200);
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('is simply not there without a database, and says so when it fails', async () => {
    const none = createBoard({ send: () => null }), get = new Request('https://ride.test/api/board');
    expect(await (await none(get)).json()).toEqual({ on: false });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { seen.push([url, init]); return new Response('no', { status: 500 }); });
    const r = await createBoard({ send: () => redis('https://db.test/', 'key') })(get);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain('key');
    expect(seen[0]![0]).toBe('https://db.test/pipeline');
    expect(JSON.parse(String(seen[0]![1].body))).toEqual([['ZRANGE', expect.stringMatching(/^board:week:\d{4}-\d\d-\d\d$/), 0, 19, 'WITHSCORES']]);
  });
});

describe('the rider’s own totals', () => {
  const L = ROAD.length!;
  const browser = () => { const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }); return kept; };
  /** Rides second by second, as the game does. */
  const follow = (meter: Meter, seconds: number, o: { real?: boolean; at?: (s: Session, t: number) => void } = {}) => {
    const s = new Session(route, DEFAULT_RIDER, null, null, 0);
    meter.start();
    for (let t = 0; t < seconds; t++) { s.reading({ power: 200, cadence: 85 }, o.real ?? true); o.at?.(s, t); s.advance(1, t); meter.move(s.distance, s.elapsed, o.real ?? true); }
    return s;
  };

  it('add up every metre and second, ride after ride', () => {
    browser();
    const meter = new Meter();
    expect(ridden()).toBeNull();
    const a = follow(meter, 900); meter.keep();
    const b = follow(meter, 303); meter.keep(); meter.keep();
    expect(a.laps.length).toBe(1);
    const all = ridden()!;
    expect(all.rides).toBe(2);
    expect(all.metres).toBeCloseTo(a.distance + b.distance, 3);
    expect(all.seconds).toBeCloseTo(1203, 3);
    expect(all.since).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(untold()).toBeCloseTo(all.metres, 3);
    expect(owed() * L).toBeCloseTo(all.metres, 3);
  });
  it('have nearly all of a ride whose page was closed', () => {
    browser();
    const s = follow(new Meter(), 302);
    expect(ridden()!.seconds).toBeGreaterThan(296);
    expect(ridden()!.metres).toBeGreaterThan(s.distance - 60);
  });
  it('leave out the keyboard, breaks, and whoever only sat down for a moment', () => {
    browser();
    const meter = new Meter();
    follow(meter, 300, { real: false }); meter.keep();
    follow(meter, 8); meter.keep();
    expect([ridden(), untold(), owed(), meter.counted]).toEqual([null, 0, 0, false]);
    follow(meter, 400, { at: (s, t) => { s.paused = t >= 100 && t < 200; } }); meter.keep();
    expect(ridden()!.seconds).toBeCloseTo(300, 3);
  });
  it('begin anew where the browser kept nonsense, and do without where it keeps nothing', () => {
    const kept = browser(), meter = new Meter();
    kept.set('valakampiai-ridden', '{"rides":"x"}'); kept.set('valakampiai-owed', 'x');
    follow(meter, 60); meter.keep();
    expect(ridden()!.rides).toBe(1);
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    expect(() => { follow(meter, 60); meter.keep(); }).not.toThrow();
    expect(ridden()).toBeNull();
  });
});

describe('a lap against the list while riding', () => {
  const L = route.length, row = (who: string, seconds: number, parts: number[] | null = even(seconds)): Row => ({ who, name: who.toUpperCase(), seconds, watts: 200, day: null, parts });
  it('knows how long somebody took for any stretch', () => {
    const parts = even(600).map((p, i) => p + (i % 2 ? 5 : -5));
    expect(timeOver(parts, L, 1234, L)).toBeCloseTo(600, 6);
    expect(timeOver(parts, L, 0, L / PARTS)).toBeCloseTo(25, 6);
    expect(timeOver(parts, L, L - L / PARTS / 2, L / PARTS)).toBeCloseTo(17.5 + 12.5, 6); // over the line
    expect(timeOver(parts, L, 300, 0)).toBe(0);
  });
  it('sees no gap to the same ride, wherever on the loop it began', () => {
    const best = ride(() => 210, { laps: 2 }).best!;
    expect(best.parts.reduce((a, p) => a + p, 0)).toBeCloseTo(best.seconds, 6);
    let far = 0;
    ride(() => 210, { from: 2680, laps: 2, at: (s) => { if (s.laps.length === 1 && s.lapMetres > 150) far = Math.max(far, Math.abs(standing([row('a', best.seconds, best.parts)], 'me', L, s.lapBegan, s.lapMetres, s.lapTime)!.gap)); } });
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(2.5);
  });
  it('gives the place and the next one ahead, or whoever chases the lead', () => {
    const rows = [row('a', 560), row('b', 600), row('c', 640)], half = (seconds: number) => standing(rows, undefined, L, 700, L / 2, seconds / 2);
    expect(half(610)).toMatchObject({ place: 3, rival: 'B', gap: expect.closeTo(-5, 3) });
    expect(half(700)).toMatchObject({ place: 4, rival: 'C' });
    expect(half(540)).toMatchObject({ place: 1, rival: 'A', gap: expect.closeTo(10, 3) });
  });
  it('never sees the rider’s own time as somebody else', () => {
    expect(standing([row('me', 560), row('b', 600)], 'me', L, 0, L / 2, 290)).toMatchObject({ place: 1, rival: 'B', gap: expect.closeTo(10, 3) });
    expect(standing([row('me', 600)], 'me', L, 0, L / 2, 290)).toMatchObject({ rival: null, gap: expect.closeTo(10, 3) });
    expect(standing([], 'me', L, 0, L / 2, 290)).toBeNull();
    expect(standing([row('a', 560, null)], 'me', L, 0, L / 2, 290)).toBeNull();
  });
  it('doesn’t make up a place behind the end of the list', () => {
    const full = Array.from({ length: 20 }, (_, i) => row(`r${i}`, 560 + i));
    expect(standing(full, 'me', L, 0, L / 2, 350)).toMatchObject({ place: null, rival: 'R19' });
  });
});

describe('the riders around a lap', () => {
  const list = [560, 573, 586, 599, 612, 625].map((at, i) => ({ name: 'ABCDEF'[i]!, at })), told = (seconds: number, each = 2, full = false, best: number | null = null) => near(list, seconds, each, full, best).map((l) => `${l.place ?? '-'} ${l.name}`);
  it('are as many ahead as behind, and more on one side where the other has too few', () => {
    expect(told(590)).toEqual(['2 B', '3 C', '4 You', '5 D', '6 E']);
    expect(told(500)).toEqual(['1 You', '2 A', '3 B', '4 C', '5 D']);
    expect(told(620)).toEqual(['3 C', '4 D', '5 E', '6 You', '7 F']);
    expect(told(700)).toEqual(['3 C', '4 D', '5 E', '6 F', '7 You']);
    expect(told(590, 1)).toEqual(['3 C', '4 You', '5 D']);
  });
  it('are all there are on a short list', () => { expect(near([{ name: 'A', at: 600 }], 590, 2, false).map((l) => l.name)).toEqual(['You', 'A']); });
  it('come with the rider’s own best in between, which takes nobody’s place', () => {
    expect(told(590, 1, false, 588)).toEqual(['3 C', '- Your best', '4 You', '5 D']);
    expect(told(590, 1, false, 640)).toEqual(['3 C', '4 You', '5 D', '- Your best']);
  });
  it('don’t make up a place where the list ends', () => { expect(told(700, 1, true)).toEqual(['5 E', '6 F', '- You']); expect(told(620, 1, true)).toEqual(['5 E', '6 You', '7 F']); });
});

it('tells how a lap did against the best one before it', () => {
  expect([against(576.2, 580.4), against(583.5, 580.4), against(580.42, 580.4), against(700, 580), against(580, null)]).toEqual([
    { text: '4.2 s faster than your best', better: true }, { text: '3.1 s slower than your best', better: false }, { text: 'Level with your best', better: false },
    { text: '2:00 slower than your best', better: false }, { text: 'Your first full lap here', better: true }]);
});

it('knows the time and the watts of the lap before this one', () => {
  const s = ride(() => 210, { laps: 2 });
  expect(s.last!.seconds).toBe(s.laps[1]);
  expect(s.last!.watts).toBeCloseTo(210, 0);
  expect(s.last!.parts.reduce((a, p) => a + p, 0)).toBeCloseTo(s.last!.seconds, 6);
});

it('writes times and places', () => {
  expect([tenths(598.34), tenths(599.96), tenths(3723.1)]).toEqual(['9:58.3', '10:00.0', '1:02:03.1']);
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(nth)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th']);
});
