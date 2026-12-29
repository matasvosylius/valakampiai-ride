/** A ride that is written down while it goes on, and taken up again after the page was closed. */
import { readFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Meter, ridden, untold } from '../src/board/ridden';
import { encodeFit } from '../src/record/fit';
import { FORMAT, Keeper, type Beside, type Head, type Locks, type Piece, type Shelf } from '../src/record/keeper';
import { DEFAULT_RIDER, riderOf } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';
import { mirrored } from '../src/ride/turning';
import { dayTime } from '../src/ui/dom';
import type { Workout } from '../src/workouts/parse';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
const ways = [route, mirrored(route)] as const;
const T0 = 1_750_000_000;
const beside: Beside = { counted: true, keys: null, won: 10, greeted: 2 };

/** A browser's shelf: copies what it is given, and outlives the page. */
class Box implements Shelf {
  rides = new Map<string, any>();
  parts = new Map<string, any>();
  full = false;
  writes = 0;
  /** Samples it was given, over and over. */
  given = 0;
  async write(head: Head, piece: Piece) {
    this.writes++;
    this.given += piece.samples.length;
    if (this.full) throw new DOMException('full', 'QuotaExceededError');
    this.rides.set(head.id, structuredClone(head));
    this.parts.set(`${piece.id} ${piece.from}`, structuredClone(piece));
  }
  async heads() { return [...this.rides.values()].map((h) => structuredClone(h)); }
  async pieces(id: string) { return [...this.parts.values()].filter((p) => p.id === id).map((p) => structuredClone(p)); }
  async remove(id: string) { this.rides.delete(id); for (const [k, p] of this.parts) if (p.id === id) this.parts.delete(k); }
}
/** The browser's locks as several tabs see them. `close` is what happens to a tab that ends. */
function tabs() {
  const held = new Map<string, object>();
  return () => {
    const mine = new Set<string>();
    const locks = {
      query: async () => ({ held: [...held.keys()].map((name) => ({ name })) }),
      request: async (name: string, _: object, work: (lock: object | null) => Promise<void> | undefined) => {
        if (held.has(name)) return work(null);
        held.set(name, locks); mine.add(name);
        await work({ name });
        if (held.get(name) === locks) held.delete(name);
      },
    };
    return { locks: locks as unknown as Locks, close: () => { for (const n of mine) held.delete(n); } };
  };
}
const soon = () => new Promise((r) => setTimeout(r, 0));

/** Rides on, second by second, and writes it down every five. */
async function on(s: Session, seconds: number, o: { keeper?: Keeper; meter?: Meter; watts?: number; clock?: number; each?: (t: number) => void; every?: () => number } = {}) {
  const from = o.clock ?? Math.round(s.elapsed);
  for (let t = from + 1; t <= from + seconds; t++) {
    s.reading({ power: o.watts ?? 200, cadence: 85, heartRate: 140 }, true);
    o.each?.(t);
    s.advance(1, t);
    if (o.meter?.move(s.distance, s.elapsed, true) || o.keeper?.due(t)) { o.meter?.keep(); o.keeper?.write(s, { ...beside, counted: o.meter?.counted ?? true }, t); await soon(); }
  }
  return s;
}
const fresh = (o: { ghost?: number; workout?: Workout; from?: number; kg?: number } = {}) => new Session(route, o.kg ? riderOf(o.kg, 8) : DEFAULT_RIDER, o.ghost === undefined ? null : route.data.ghost[o.ghost]!, o.workout ?? null, T0, o.from);
/** What can be seen of a ride from outside. */
const all = (s: Session) => ({ ...s.summary(), samples: s.samples, marks: s.lapMarks(), at: s.at, lapS: s.lapS, lapTime: s.lapTime, lapBegan: s.lapBegan, lapMetres: s.lapMetres, elapsed: s.elapsed, back: s.back, ghost: s.ghostAt(), gap: s.ghostGap(), workout: s.point, rider: s.rider, counted: s.lapCounted, erg: s.erg.watts });

let box: Box, tab: ReturnType<typeof tabs>;
beforeEach(() => { box = new Box(); tab = tabs(); });
/** The page is gone, and opened again: what the start page finds. */
const reopened = async () => { const keeper = new Keeper(box, tab().locks), found = await keeper.look(); return { keeper, found }; };

describe('a ride that is taken up again', () => {
  const cut = async (s: Session, seconds: number, each?: (t: number) => void) => {
    const t = tab(), keeper = new Keeper(box, t.locks);
    keeper.begin();
    await on(s, seconds, { keeper, each });
    keeper.write(s, beside, seconds);
    await soon();
    t.close();
    const next = await reopened(), kept = (await next.keeper.take(next.found!.id))!;
    return { kept, keeper: next.keeper, again: (now = T0 + 5000) => Session.again(ways, kept.ride, kept.samples, now) };
  };

  it('is the same ride', async () => {
    const s = fresh({ ghost: 1, from: 2680, kg: 68 }), { kept, again } = await cut(s, 1500);
    expect(s.laps.length).toBe(2);
    expect(all(again())).toEqual(all(s));
    expect(kept).toMatchObject(beside);
    // Only what is new was written each time.
    expect(box.given).toBe(s.samples.length);
  });

  it('waits on its own map, and the start page of another one knows of it', async () => {
    const t = tab(), there = new Keeper(box, t.locks, 'ruda');
    there.begin();
    await on(fresh(), 200, { keeper: there });
    const here = new Keeper(box, tab().locks);
    expect([await here.look(), await here.elsewhere()]).toEqual([null, null]); // it still goes on in the other tab
    t.close();
    expect(await here.look()).toBeNull();
    expect((await here.elsewhere())!.map).toBe('ruda');
    const back = new Keeper(box, tab().locks, 'ruda');
    expect((await back.look())!.samples.length).toBeGreaterThan(190);
    expect(await back.elsewhere()).toBeNull();
  });

  it('is the same the other way round, and goes on that way', async () => {
    const s = fresh({ ghost: 0 }), { again } = await cut(s, 400, (t) => { if (t === 200) s.reverse(ways[1]); }), b = again();
    expect(b.back).toBe(true);
    expect(all(b)).toEqual(all(s));
    const [lat, lon] = [b.samples.at(-1)!.lat, b.samples.at(-1)!.lon], at = b.lapS;
    await on(b, 30, { clock: 0 });
    expect(b.lapS).toBeGreaterThan(at + 100);
    expect(b.samples.at(-1)!.lat).toBeCloseTo(ways[1].latLon(b.at)[0], 6);
    expect(Math.abs(b.samples.at(-1)!.lat - lat) + Math.abs(b.samples.at(-1)!.lon - lon)).toBeLessThan(0.02);
  });

  it('of a rider on the way back keeps its lap, and so does one from before that was written down', async () => {
    const s = fresh(), { again, kept } = await cut(s, 300, (t) => { if (t === 200) s.reverse(ways[1]); }), b = again();
    expect([b.returns, b.lapMetres, b.lapTime]).toEqual([true, s.lapMetres, s.lapTime]);
    await on(b, 150, { clock: 0 });
    expect([b.returns, b.laps.length]).toEqual([false, 0]); expect(b.lapTime).toBeLessThan(100);
    // Every lap of an older ride was counted from the first one.
    const { returns: _, ...older } = kept.ride, long = { ...older, back: false, base: 100, distance: 2.25 * route.length, lapFrom: 0 };
    const o = Session.again(ways, long, kept.samples, T0 + 5000);
    expect(o.returns).toBe(false); expect(o.lapMetres).toBeCloseTo(0.25 * route.length, 6); expect(o.lapBegan).toBeCloseTo(100, 6);
  });

  it('on the way to the first lap still has that way before it, whichever way round, and a finished lap after it', async () => {
    for (const turn of [false, true]) {
      const s = new Session(route, DEFAULT_RIDER, null, null, T0, 1000, 2780), { again, kept } = await cut(s, 120, (t) => { if (turn && t === 60) s.reverse(ways[1]); }), b = again();
      expect(kept.ride.leads).toBe(true); expect([b.leads, b.ahead, b.lapTime]).toEqual([true, s.ahead, 0]); expect(b.ahead).toBeGreaterThan(500);
      const left = b.ahead, from = b.distance; let t = Math.round(b.elapsed); while (b.leads && t < 3000) { b.reading({ power: 200, cadence: 85 }, true); b.advance(1, ++t); }
      expect(Math.abs(b.distance - from - left)).toBeLessThan(12); expect(b.lapTime).toBeLessThan(1.01);
    }
    // Rides from before there was one line for everybody keep their own.
    const s = fresh({ from: 1000 }), { kept } = await cut(s, 200), { leads: _, ...older } = kept.ride, o = Session.again(ways, older, kept.samples, T0 + 5000);
    expect([o.leads, o.lapBegan, o.lapTime]).toEqual([false, 1000, s.lapTime]);
  });

  it('goes on from a stand, as after a pause: the time away is in no clock, and the lap still counts', async () => {
    const s = fresh(), { again } = await cut(s, 900), b = again(T0 + 4000), { elapsed, riding, distance, lapTime } = b, count = b.samples.length;
    expect([b.speed, b.laps.length]).toEqual([0, 1]);
    await on(b, 60, { clock: 0 });
    expect(b.elapsed).toBeCloseTo(elapsed + 60, 6);
    expect(b.riding).toBeGreaterThan(riding + 55);
    expect(b.lapTime).toBeCloseTo(lapTime + 60, 6);
    expect(b.distance).toBeGreaterThan(distance + 300);
    expect(b.samples[count]!.time).toBe(T0 + 4001);
    for (let i = 1; i < b.samples.length; i++) { expect(b.samples[i]!.time).toBeGreaterThan(b.samples[i - 1]!.time); expect(b.samples[i]!.distance).toBeGreaterThanOrEqual(b.samples[i - 1]!.distance); }
    const parts = () => b.best!.parts.reduce((a, p) => a + p, 0);
    await on(b, 400, { clock: 60, watts: 320 });
    expect([b.laps.length, b.lapCounted, b.best!.seconds]).toEqual([2, true, b.laps[1]]);
    expect(parts()).toBeCloseTo(b.laps[1]!, 3);
    await on(b, 450, { clock: 460, watts: 320 });
    expect([b.laps.length, b.lapCounted, b.best!.seconds]).toEqual([3, true, b.laps[2]]);
    expect(parts()).toBeCloseTo(b.laps[2]!, 3);
  });

  it('still knows that a part of the lap was ridden with the keyboard', async () => {
    const s = fresh(), { again } = await cut(s, 300, (t) => { if (t === 100) s.reading({ power: 200 }); }), b = again();
    await on(b, 500, { clock: 0 });
    expect([b.laps.length, b.lapCounted, b.best]).toEqual([1, false, null]);
  });

  it('has rising times even if the clock of the computer was set back', async () => {
    const { again } = await cut(fresh(), 100), b = again(T0 - 9999), last = b.samples.at(-1)!.time;
    await on(b, 3, { clock: 0 });
    expect(b.samples.slice(-3).map((q) => q.time - last)).toEqual([1, 2, 3]);
  });

  it('goes on with the workout where it was, and with the watts to hold', async () => {
    const workout: Workout = { name: 'x', duration: 900, segments: [{ duration: 300, from: 150, to: 150 }, { duration: 300, from: 200, to: 260 }, { duration: 300, from: null, to: null }] };
    const s = fresh({ workout }), { again } = await cut(s, 400), b = again();
    expect(b.workoutWatts).toBeCloseTo(s.workoutWatts!, 6);
    const e = fresh();
    e.erg.hold(230, 200);
    const c = (await cut(e, 100)).again();
    expect(c.erg.watts).toBe(230);
    // Gently, like after a pause.
    expect(c.command(1)).toEqual({ kind: 'grade', grade: 0 });
    await on(c, 10, { clock: 0 });
    expect(c.command(1)).toEqual({ kind: 'power', watts: 230 });
  });

  it('makes a file that Garmin’s own reader takes, where the time away is no riding time', async () => {
    const { again } = await cut(fresh(), 700), b = again(T0 + 700 + 3600);
    await on(b, 700, { clock: 0 });
    const decoder = new Decoder(Stream.fromByteArray([...encodeFit(b.samples, b.lapMarks())]));
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read() as unknown as { messages: Record<string, any[]>; errors: unknown[] };
    expect(errors).toEqual([]);
    expect(messages.recordMesgs!.length).toBe(b.samples.length);
    const [all] = messages.sessionMesgs!, laps = messages.lapMesgs!;
    expect(all.totalElapsedTime).toBeCloseTo(5000, -1);
    expect(all.totalTimerTime).toBeCloseTo(1400, -1);
    expect(all.avgSpeed ?? all.enhancedAvgSpeed).toBeCloseTo(b.distance / 1400, 1);
    expect(laps.map((l) => Math.round(l.totalTimerTime / 10) * 10)).toEqual([expect.any(Number), expect.any(Number), expect.any(Number)]);
    laps.slice(0, 2).forEach((l, i) => expect(Math.abs(l.totalTimerTime - b.laps[i]!)).toBeLessThan(4));
    expect(messages.eventMesgs!.map((e) => e.eventType)).toEqual(['start', 'stopAll', 'start', 'stopAll']);
  });
});

describe('the shelf', () => {
  it('leaves out rides of less than a minute', async () => {
    const t = tab(), keeper = new Keeper(box, t.locks);
    keeper.begin();
    await on(fresh(), 55, { keeper });
    expect([box.writes, keeper.keeps]).toEqual([0, false]);
  });

  it('offers the last ride, and the one before once that is dealt with', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 * 1000 });
    try {
      for (const seconds of [100, 200]) {
        const t = tab(), keeper = new Keeper(box, t.locks);
        keeper.begin();
        await on(fresh(), seconds, { keeper });
        t.close();
        vi.advanceTimersByTime(60_000);
      }
    } finally { vi.useRealTimers(); }
    const { keeper, found } = await reopened();
    expect(found!.samples.length).toBeGreaterThan(190);
    await keeper.take(found!.id);
    await keeper.drop();
    expect((await keeper.look())!.samples.length).toBeLessThan(110);
    expect(box.parts.size).toBeGreaterThan(0);
    await keeper.take((await keeper.look())!.id);
    await keeper.drop();
    expect([box.rides.size, box.parts.size]).toEqual([0, 0]);
  });

  it('keeps a finished ride until it is dealt with, and a new ride leaves it alone', async () => {
    const t = tab(), keeper = new Keeper(box, t.locks), s = fresh();
    keeper.begin();
    await on(s, 100, { keeper });
    keeper.begin();
    await on(fresh(), 80, { keeper, clock: 100 });
    expect(box.rides.size).toBe(2);
    // The one from before may go on in any tab.
    expect((await reopened()).found!.samples.length).toBeGreaterThan(94);
  });

  it('goes on from where it was once more, when the page is closed again', async () => {
    const s = fresh();
    let t = tab(), keeper = new Keeper(box, t.locks);
    keeper.begin();
    await on(s, 100, { keeper });
    let b = s;
    for (let i = 1; i <= 3; i++) {
      t.close();
      t = tab();
      keeper = new Keeper(box, t.locks);
      const kept = (await keeper.take((await keeper.look())!.id))!;
      b = Session.again(ways, kept.ride, kept.samples, T0 + 1000 * i);
      await on(b, 100, { keeper, clock: 0 });
    }
    const last = (await reopened().then(async (r) => { t.close(); return r.keeper.look(); }))!;
    expect(last.samples).toEqual(b.samples.slice(0, last.count));
    expect(b.samples.length - last.count).toBeLessThan(6);
    expect(box.rides.size).toBe(1);
  });

  it('doesn’t offer a ride that goes on in another tab, nor gives it to two', async () => {
    const t = tab(), keeper = new Keeper(box, t.locks);
    keeper.begin();
    await on(fresh(), 100, { keeper });
    expect((await reopened()).found).toBeNull();
    t.close();
    const [a, b] = [await reopened(), await reopened()];
    expect(a.found!.id).toBe(b.found!.id);
    expect(await a.keeper.take(a.found!.id)).not.toBeNull();
    expect(await b.keeper.take(b.found!.id)).toBeNull();
    expect((await b.keeper.look())).toBeNull();
    // Nor one that was saved there in the meantime.
    await a.keeper.drop();
    expect(await b.keeper.take(b.found!.id)).toBeNull();
  });

  it('lets go of the ride with the page, and has it back only if nobody took it', async () => {
    const keeper = new Keeper(box, tab().locks), s = fresh();
    keeper.begin();
    await on(s, 100, { keeper });
    keeper.rest();
    await soon();
    await keeper.wake();
    expect([keeper.keeps, (await reopened()).found]).toEqual([true, null]);
    keeper.rest();
    await soon();
    const other = await reopened(), kept = (await other.keeper.take(other.found!.id))!;
    await other.keeper.drop();
    expect(kept.samples.length).toBeGreaterThan(94);
    await keeper.wake();
    expect(keeper.keeps).toBe(false);
    await on(s, 20, { keeper });
    expect(box.rides.size).toBe(0);
  });

  it('leaves alone what it can’t read, and offers the next one', async () => {
    const t = tab(), keeper = new Keeper(box, t.locks);
    keeper.begin();
    await on(fresh(), 100, { keeper });
    t.close();
    const [good] = [...box.rides.values()], [piece] = [...box.parts.values()], put = (id: string, change: object, parts: object[] = [{ ...piece, id }]) => { box.rides.set(id, { ...structuredClone(good), at: good.at + 1000, id, ...change }); for (const p of parts as Piece[]) box.parts.set(`${id} ${p.from}`, p); };
    put('older', { format: FORMAT - 1 }); put('newer', { format: FORMAT + 1 });
    put('empty', { ride: undefined }); put('nonsense', { ride: 'x' }); put('nan', { ride: { ...good.ride, distance: NaN } }); put('laps', { ride: { ...good.ride, laps: ['a'] } }); put('workout', { ride: { ...good.ride, workout: {} } });
    put('missing', {}, []); put('gap', {}, [{ ...piece, id: 'gap', from: 5 }]); put('holes', {}, [{ ...piece, id: 'holes', samples: [null, {}] }]);
    box.rides.set('null', null);
    const found = await keeper.look();
    expect(found?.id).toBe(good.id);
    expect(box.rides.size).toBe(12);
  });

  it('does nothing where the browser keeps nothing, has no locks, or is full, and catches up when there is room again', async () => {
    const s = fresh(), blocked: Shelf = { write: () => Promise.reject(new Error('blocked')), heads: () => Promise.reject(new Error('blocked')), pieces: () => Promise.reject(new Error('blocked')), remove: () => Promise.reject(new Error('blocked')) };
    for (const keeper of [new Keeper(blocked, tab().locks), new Keeper(box, undefined)]) {
      keeper.begin();
      await on(fresh(), 100, { keeper });
      expect([keeper.keeps, await keeper.look()]).toEqual([false, null]);
      keeper.rest();
      await keeper.wake();
      await keeper.drop();
    }
    const t = tab(), keeper = new Keeper(box, t.locks), without = await on(fresh(), 1300);
    keeper.begin();
    await on(s, 100, { keeper });
    box.full = true;
    box.writes = 0;
    await on(s, 1000, { keeper });
    // It doesn't try every few seconds, with more and more to write.
    expect(box.writes).toBeLessThan(12);
    box.full = false;
    await on(s, 200, { keeper });
    keeper.write(s, beside, 1300);
    await soon();
    // The ride itself has noticed nothing.
    expect(all(s)).toEqual(all(without));
    t.close();
    expect((await reopened()).found!.samples).toEqual(s.samples);
  });
});

describe('nothing counts twice', () => {
  it('neither the kilometres nor the ride', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    try {
      let t = tab(), keeper = new Keeper(box, t.locks), meter = new Meter();
      const s = fresh();
      keeper.begin();
      meter.start();
      await on(s, 703, { keeper, meter });
      const lost = s.distance - ridden()!.metres;
      expect(lost).toBeLessThan(60);
      t.close();
      t = tab(); keeper = new Keeper(box, t.locks); meter = new Meter();
      const back = (await keeper.take((await keeper.look())!.id))!, b = Session.again(ways, back.ride, back.samples, T0 + 5000);
      expect(b.distance).toBeCloseTo(ridden()!.metres, 6);
      meter.start(b.distance, b.elapsed, back.counted);
      // Finished at once, nothing is added.
      meter.keep();
      expect(ridden()!.metres).toBeCloseTo(b.distance, 6);
      await on(b, 400, { keeper, meter, clock: 0 });
      // Closed again, less than a second after the last sample.
      const page = () => { meter.move(b.distance, b.elapsed, true); meter.keep(); keeper.write(b, { ...beside, counted: meter.counted }, 401); return soon(); };
      await page();
      const n = b.samples.length, { writes } = box;
      b.advance(0.4, 400.4);
      expect(b.samples.length).toBe(n);
      await page();
      expect(box.rides.get(back.id).ride.distance).toBeCloseTo(ridden()!.metres, 6);
      // While nothing moves there is nothing to write.
      expect(box.writes).toBe(writes + 1);
      await page();
      expect(box.writes).toBe(writes + 1);
      expect(ridden()).toMatchObject({ rides: 1, metres: expect.closeTo(b.distance, 3), seconds: expect.closeTo(b.elapsed, 3) });
      expect(untold()).toBeCloseTo(b.distance, 3);
    } finally { vi.unstubAllGlobals(); }
  });
});

it('says when a ride began as people do', () => {
  const now = new Date(2026, 11, 27, 9, 30).getTime(), at = (...d: [number, number, number, number, number]) => dayTime(new Date(...d).getTime(), now);
  expect(at(2026, 11, 27, 8, 5)).toBe('Today, 08:05');
  expect(at(2026, 11, 26, 23, 59)).toBe('Yesterday, 23:59');
  expect(at(2026, 11, 20, 18, 0)).toBe('20 Dec, 18:00');
});
