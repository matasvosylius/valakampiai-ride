import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Runner } from '../src/ride/dog';
import { AREA, AT_BIKE, DOOR, DOWN, FLATS, Lads, lasts, LONG, onWay, STEPS, TOP, UP, WAITS, type Act, type Mood, type Word } from '../src/ride/lads';
import { LINES } from '../src/ride/lines';
import { Route, type RouteData } from '../src/ride/route';

const L = 31802.55, seeded = (a: number) => () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
const along = (a: number, b: number) => { const d = (((b - a) % L) + L) % L; return d > L / 2 ? d - L : d; };
/** Somewhere in the middle of the flats. Places are given as metres past it, the way the rider goes. */
const MID = AREA.from + 75, INSIDE = [AREA.from - MID, AREA.to - MID] as const;
interface Shot { t: number; out: number; v: number; mood: Mood; open: number; men: { s: number; x: number; v: number; on: number | null; gap: number; at: number; side: number; faces: number; mood: Mood; act: Act; down: number; steps: boolean }[]; said: number }
/** Somebody comes along, as fast as `speed` says for so many metres past the middle of the flats and so many seconds. */
function ride(speed: (out: number, t: number) => number, seconds: number, o: { dir?: 1 | -1; seed?: number; cars?: (t: number) => Runner[] } = {}) {
  const dir = o.dir ?? 1, lads = new Lads(L, seeded(o.seed ?? 3)), r: Runner = { s: MID - dir * 130, x: dir * 1.25, v: 0, dir }, log: Shot[] = [], words: { who: number; word: Word; t: number }[] = [];
  for (let t = 0, had = [0, 0]; t < seconds; t += 1 / 30) {
    r.v = speed(along(MID, r.s) * dir, t); r.s = (((r.s + (dir * r.v) / 30) % L) + L) % L;
    lads.step(1 / 30, r, o.cars?.(t));
    lads.both.forEach((l, i) => { if (l.said > had[i]!) words.push({ who: i, word: l.word, t }); had[i] = l.said; });
    log.push({ t, out: along(MID, r.s) * dir, v: r.v, mood: lads.mood, open: Math.max(...lads.open), said: words.length, men: lads.both.map((l) => { const off = along(l.s, r.s); return { s: l.s, x: l.x, v: l.v, on: l.on, gap: Math.hypot(off, r.x - l.x), at: -off * dir, side: (l.x - r.x) * dir, faces: Math.cos(Math.atan2(r.x - l.x, off) - l.heading), mood: l.mood, act: l.act, down: l.down, steps: l.steps }; }) });
  }
  return { log, words, lads };
}
const kmh = (v: number) => () => v / 3.6;
/** Rides up at 25 km/h, brakes to a stop `at` metres past the middle, waits so many seconds, and rides off again, as fast as `then`. */
const stops = (at: number, wait = 30, then = 9) => { let since = -1; return (out: number, t: number) => { if (since < 0 && out > at - 0.5) since = t; if (since >= 0) return t - since < wait ? 0 : Math.min(then, (t - since - wait) * 2); return Math.min(25 / 3.6, Math.sqrt(2 * 2.5 * Math.max(0.05, at - out))); }; };

describe('the two lads by the flats', () => {
  it('are nowhere to be seen or heard for anybody who rides past, however slowly', () => {
    for (const dir of [1, -1] as const) for (const v of [4, 9, 20, 45]) {
      const { log, words } = ride(kmh(v), Math.min(150, 260 / (v / 3.6)), { dir }), what = `${v} km/h, ${dir}`;
      expect(log.at(-1)!.out, what).toBeGreaterThan(30); expect(log.every((q) => q.mood === 'in' && q.open === 0), what).toBe(true); expect(words, what).toEqual([]);
    }
  });
  it('stay in for whoever stops somewhere else, or only for a moment', () => {
    for (const dir of [1, -1] as const) for (const at of dir > 0 ? [INSIDE[0] - 5, INSIDE[1] + 5] : [-INSIDE[1] - 5, -INSIDE[0] + 5]) expect(ride(stops(at), 60, { dir }).log.every((q) => q.mood === 'in'), `${dir} ${at}`).toBe(true);
    expect(ride(stops(0, WAITS - 0.6), 40).log.every((q) => q.mood === 'in')).toBe(true);
  });
  it('come out of a door on the side of whoever stops, one after the other, and are at the bike soon', () => {
    for (const dir of [1, -1] as const) for (const at of dir > 0 ? [-70, -30, 0, 25, 60] : [-60, -25, 0, 30, 70]) for (const seed of [1, 2]) {
      const { log, words, lads } = ride(stops(at), 70, { dir, seed }), what = `${at} m, ${dir}, ${seed}`, stood = log.find((q) => q.v === 0)!.t, out = log.find((q) => q.mood !== 'in')!, there = log.find((q) => q.men.every((l) => l.mood === 'face'))!;
      expect(FLATS[lads.flat].side, what).toBe(dir); expect(out.t - stood, what).toBeGreaterThan(WAITS - 0.1); expect(out.t - stood, what).toBeLessThan(WAITS + 0.2);
      expect(there.t - stood, what).toBeLessThan(28); expect(words[0]!.t - out.t, what).toBeLessThan(1.6); expect(['timpom', 'svilpiu', 'trecias'], what).toContain(words[0]!.word);
      const flat = lads.flat, way = log.filter((q) => q.t >= out.t && q.t < there.t);
      for (const [k, q] of way.entries()) for (const [i, l] of q.men.entries()) {
        const p = l.on === null ? null : onWay(flat, l.on);
        // Close to the way that is free of trees and cars, and through the door only while it is open.
        if (p) expect(Math.hypot(l.s - p.s, l.x - p.x), what).toBeLessThan(0.7);
        if (k && l.on !== null && l.on > DOOR[flat]! && way[k - 1]!.men[i]!.on! <= DOOR[flat]!) expect(q.open, what).toBeGreaterThan(0.6);
        // Down the steps he walks.
        if (l.on !== null && l.on < STEPS[flat]!) expect(l.v, what).toBeLessThan(1.7);
        if (k) expect(Math.hypot(l.s - way[k - 1]!.men[i]!.s, l.x - way[k - 1]!.men[i]!.x), what).toBeLessThan(TOP / 30 + 0.05);
      }
      // Then it falls shut.
      expect(there.open, what).toBeLessThan(0.7); expect(log.find((q) => q.t > there.t + 1.2)!.open, what).toBe(0);
    }
  });
  it('stand at the bike, on the side of the kerb, and ask again and again', () => {
    for (const dir of [1, -1] as const) for (const at of [-50, -8, 0, 3, 20, 45]) for (const seed of [1, 2, 3]) {
      const { log, words } = ride(stops(at, 60), 90, { dir, seed }), what = `${at} m, ${dir}, ${seed}`, still = log.filter((q) => q.v === 0), there = still.filter((q) => q.men.every((l) => l.mood === 'face')), calm = still.filter((q) => q.t > there[0]!.t + 2.5);
      for (const q of calm) for (const l of q.men) {
        expect(l.mood, what).toBe('face');
        expect(l.gap, what).toBeGreaterThan(0.85); expect(l.gap, what).toBeLessThan(4);
        expect(l.side, what).toBeGreaterThan(0.35);
        expect(l.v, what).toBeLessThan(1.6);
      }
      // He walks a step or two to where there is room for push-ups, and back. Otherwise they stand close, still, with their eyes on the rider.
      const upright = calm.flatMap((q) => q.men).filter((l) => l.act !== 'push' && l.down === 0);
      expect(upright.filter((l) => l.faces > 0.95 && l.v < 0.4 && l.gap < 1.9).length / upright.length, what).toBeGreaterThan(0.85);
      const heard = words.filter((w) => w.t > there[0]!.t && w.t < still.at(-1)!.t);
      // Something new all the time, from both of them.
      expect(new Set(heard.map((w) => w.word)).size, what).toBeGreaterThan(7); expect(new Set(heard.map((w) => w.who)).size, what).toBe(2);
      for (const [i, w] of heard.entries()) if (i) expect(w.word, what).not.toBe(heard[i - 1]!.word);
    }
  });
  it('run after whoever rides off, give up in the end, and are gone behind their door', () => {
    for (const dir of [1, -1] as const) for (const then of [3.5, 5, 9, 12]) {
      const { log, words, lads } = ride(stops(-10, 25, then), 190, { dir }), what = `${then} m/s, ${dir}`, off = log.filter((q) => q.t > log.filter((p) => p.v === 0).at(-1)!.t), chase = off.filter((q) => q.mood === 'run');
      expect(chase.length / 30, what).toBeGreaterThan(then > 6 ? 1.5 : 5); if (then > 6) expect(chase.length / 30, what).toBeLessThan(8);
      expect(['greitas', 'sportas'], what).toContain(words.at(-1)!.word);
      expect(Math.max(...log.flatMap((q) => q.men.map((l) => l.v))), what).toBeLessThan(TOP + 0.01);
      expect([lads.mood, lads.here, ...lads.open], what).toEqual(['in', false, 0, 0]);
      // Nobody vanishes in front of the door.
      for (const [k, q] of log.entries()) for (const [i, l] of q.men.entries()) if (k && l.mood === 'in' && log[k - 1]!.men[i]!.mood !== 'in' && Math.abs(q.out) < 480) expect(log[k - 1]!.men[i]!.on!, what).toBeLessThan(DOOR[lads.flat]! - 0.8);
    }
  });
  it('turn back at once when the rider is gone before they are through the door', () => {
    const { log, words, lads } = ride(stops(0, WAITS + 0.1), 30);
    expect(log.some((q) => q.mood !== 'in')).toBe(true); expect(words).toEqual([]); expect(lads.mood).toBe('in');
    expect(Math.max(...log.flatMap((q) => q.men.map((l) => l.on ?? 99)))).toBeLessThan(DOOR[0]!);
  });
  it('come back to whoever stops again, from wherever they are', () => {
    for (const wait of [1, 6, 14, 30, 45]) {
      const { lads } = ride(stops(0, 20, 9), 60), r: Runner = { s: MID, x: 1.25, v: 0, dir: 1 }; // the rider is some 200 m away by now, and they are on their way home or in
      for (let t = 0; t < wait; t += 1 / 30) lads.step(1 / 30, { ...r, s: MID + 200, v: 5 });
      let t = 0; for (; t < 50 && lads.mood !== 'face'; t += 1 / 30) lads.step(1 / 30, r);
      expect(lads.mood, `${wait}`).toBe('face');
    }
  });
  it('never talk at the same time, nor go through the bike or each other', () => {
    for (const dir of [1, -1] as const) for (const at of [-40, 5, 30]) {
      const { log, words } = ride(stops(at), 100, { dir, seed: at + 60 });
      for (let i = 1; i < words.length; i++) expect(words[i]!.t - words[i - 1]!.t).toBeGreaterThan(lasts(words[i - 1]!.word, words[i - 1]!.who as 0 | 1) - 0.05);
      for (const [i, q] of log.entries()) {
        const [a, b] = q.men as [Shot['men'][0], Shot['men'][0]];
        if (a.mood !== 'in' && b.mood !== 'in' && a.on === null && b.on === null) expect(Math.hypot(along(a.s, b.s), a.x - b.x)).toBeGreaterThan(0.45);
        // The bike is 1.7 m long and its bars are 0.42 m wide.
        for (const l of q.men) if (l.mood !== 'in' && Math.abs(l.at) < 0.85) expect(Math.abs(l.side), `${dir} ${at} t ${q.t.toFixed(1)}`).toBeGreaterThan(0.42);
        if (i) for (const [k, l] of q.men.entries()) if (l.mood !== 'in' && log[i - 1]!.men[k]!.mood !== 'in') expect(Math.hypot(along(log[i - 1]!.men[k]!.s, l.s), l.x - log[i - 1]!.men[k]!.x)).toBeLessThan(0.45);
      }
    }
  });
  it('say everything they have to say sooner or later, both of them', () => {
    const heard = new Set<string>();
    for (let seed = 0; seed < 30; seed++) for (const w of ride(stops([-50, 0, 40][seed % 3]!, 40, [4, 5, 9][seed % 3]!), 95, { seed: seed * 987_654_321, dir: seed % 2 ? 1 : -1 }).words) heard.add(`${w.word} ${w.who}`);
    expect(Object.keys(LINES).flatMap((w) => [0, 1].map((k) => `${w} ${k}`)).filter((w) => !heard.has(w))).toEqual([]);
  });
  it('answer each other', () => {
    const { words } = ride(stops(5, 70), 95), at = words.findIndex((w) => w.word === 'kiek');
    expect(at).toBeGreaterThan(0); expect(words[at + 1]!.word).toBe('atimsiu'); expect(words[at + 1]!.who).toBe(1 - words[at]!.who);
  });
  it('do not run in front of a car', () => {
    let near = 9;
    for (const dir of [1, -1] as const) for (let seed = 0; seed < 24; seed++) {
      const v = 11, from = MID - 60 - seed * 11, { log } = ride(stops(12), 55, { dir, seed, cars: (t) => [{ s: from + v * t, x: -0.8, v, dir: 1 }, { s: MID + 150 + seed * 9 - v * t, x: -2, v, dir: -1 }] });
      for (const q of log) for (const l of q.men) if (l.mood !== 'in') for (const [s, x] of [[from + v * q.t, -0.8], [MID + 150 + seed * 9 - v * q.t, -2]] as const) if (dir > 0 && Math.abs(along(s, l.s)) < 2.6) near = Math.min(near, Math.abs(l.x - x) - 0.95);
    }
    expect(near).toBeGreaterThan(0.6);
  });
  it('box, dance, flex and do push-ups beside the bike, where the rider sees them', () => {
    for (const dir of [1, -1] as const) for (const seed of [1, 2]) {
      const { log, lads } = ride(stops(5, 95), 135, { dir, seed }), still = log.filter((q) => q.v === 0 && q.mood === 'face'), what = `${dir}, ${seed}`;
      for (const i of [0, 1]) {
        const mine = still.map((q) => q.men[i]!), flat = mine.filter((l) => l.down === 1);
        // With his feet at rest, or he would walk on the spot instead.
        for (const act of ['box', 'flex', 'dance'] as const) { const own = mine.filter((l) => l.act === act); expect(own.filter((l) => !l.steps).length / own.length, `${what} ${i} ${act} stands`).toBeGreaterThan(0.75); }
        for (const act of ['ask', 'dance', 'box', 'flex', 'push'] as const) expect(mine.filter((l) => l.act === act).length / 30, `${what} ${i} ${act}`).toBeGreaterThan(3);
        expect(flat.length / 30, what).toBeGreaterThan(5);
        for (const l of flat) { expect(l.at, what).toBeGreaterThan(2); expect(l.at, what).toBeLessThan(3.8); expect(l.side, what).toBeGreaterThan(0.75); expect(l.side, what).toBeLessThan(1.45); expect(l.v).toBe(0); }
        for (const l of mine.slice(90).filter((q) => q.act === 'box' && q.v < 0.05)) { expect(l.at, what).toBeGreaterThan(0); expect(l.gap, what).toBeLessThan(2); }
      }
      expect(still.every((q) => q.men.filter((l) => l.down > 0).length < 2), what).toBe(true); expect(AT_BIKE.every(([a, b]) => a !== 'push' || b !== 'push')).toBe(true);
      // And after the rider again as soon as he is off.
      const off = log.slice(log.indexOf(still.at(-1)!) + 1); expect(off.some((q) => q.mood === 'run'), what).toBe(true); expect(off.slice(50, 180).every((q) => q.men.every((l) => l.down === 0)), what).toBe(true); expect(lads.both.every((l) => l.act === 'ask'), what).toBe(true);
    }
  });
  it('get up from the ground before they run', () => {
    for (let seed = 0; seed < 6; seed++) {
      const lads = new Lads(L, seeded(seed)), r: Runner = { s: MID, x: 1.25, v: 0, dir: 1 };
      for (let t = 0; t < 120 && !lads.both.some((l) => l.down === 1); t += 1 / 30) lads.step(1 / 30, r);
      const i = lads.both.findIndex((l) => l.down === 1), l = lads.both[i]!, from = l.s; let t = 0; r.v = 4;
      for (; l.down > 0 && t < 3; t += 1 / 30) { r.s += r.v / 30; const was = l.down; lads.step(1 / 30, r); expect(was - l.down).toBeLessThan(1 / 30 / Math.min(UP, DOWN) + 1e-6); if (l.down > 0) expect(l.s).toBe(from); }
      expect(l.mood).toBe('run'); expect(t).toBeLessThan(UP + 0.1);
      for (let u = 0; u < 4; u += 1 / 30) { r.s += r.v / 30; lads.step(1 / 30, r); }
      expect(l.act).toBe('ask'); expect(Math.abs(along(from, l.s))).toBeGreaterThan(2);
    }
  });
});

describe('the way from their doors to the road', () => {
  const read = (name: string) => readFileSync(`public/data/ruda/${name}`), route = new Route(JSON.parse(String(read('route.json'))) as RouteData), world = JSON.parse(String(read('world.json'))) as { buildings: { p: [number, number][]; use?: string }[] };
  const spot = (flat: number, d: number) => { const { s, x } = onWay(flat, d), p = route.at(s); return [p.x + p.dn * x, p.n - p.dx * x] as const; };
  const inside = (p: [number, number][], e: number, n: number) => p.reduce((odd, [a, b], i) => { const [c, d] = p[(i + 1) % p.length]!; return (b > n) !== (d > n) && e < ((c - a) * (n - b)) / (d - b) + a ? !odd : odd; }, false);
  it('begins in a block of flats, and is in the open from the door on', () => {
    for (const flat of [0, 1]) {
      const home = world.buildings.find((b) => inside(b.p, ...spot(flat, 0)))!; expect(home.use).toBe('apartments');
      expect(inside(home.p, ...spot(flat, DOOR[flat]! - 0.1))).toBe(true);
      for (let d = DOOR[flat]! + 0.1; d < LONG[flat]!; d += 0.25) expect(world.buildings.some((b) => inside(b.p, ...spot(flat, d))), `${flat} ${d}`).toBe(false);
    }
  });
  it('leads past the trees and the parked cars', () => {
    const file = read('trees.bin'), { per } = JSON.parse(String(read('world.json'))) as { per: number }, trees: [number, number][] = []; for (let i = 0; i < file.length; i += 10) trees.push([file.readInt16LE(i) / per, file.readInt16LE(i + 2) / per]);
    expect(trees.filter(([a, b]) => Math.hypot(a - spot(0, 3)[0], b - spot(0, 3)[1]) < 60).length).toBeGreaterThan(5);
    const { bays } = JSON.parse(String(read('streets.json'))) as { bays: [number, number, number, number, number][] };
    for (const flat of [0, 1]) for (let d = DOOR[flat]!; d < LONG[flat]!; d += 0.25) {
      const [e, n] = spot(flat, d);
      for (const [a, b] of trees) if (Math.abs(a - e) < 3 && Math.abs(b - n) < 3) expect(Math.hypot(a - e, b - n), `${flat} ${d.toFixed(1)} tree`).toBeGreaterThan(1.1);
      for (const [a, b, u, v] of bays) { const x = Math.abs((e - a) * u + (n - b) * v), y = Math.abs((e - a) * v - (n - b) * u); expect(x > 2.4 + 0.5 || y > 0.95 + 0.5, `${flat} ${d.toFixed(1)} car`).toBe(true); }
    }
  });
  it('are the same two for friends who ride together, with the same words, whoever of them stops', () => {
    const all = [new Lads(L, seeded(1)), new Lads(L, seeded(2))], said: Word[][] = [[], []], riders: Runner[] = [{ id: 'b', s: MID + 40, x: 1.25, v: 8, dir: 1 }, { id: 'a', s: MID - 60, x: 1.25, v: 0, dir: 1 }];
    for (const l of all) l.dice = (id) => seeded(id.charCodeAt(0));
    const had = [[0, 0], [0, 0]];
    let worst = 0;
    for (let t = 0; t < 70; t += 1 / 30) {
      riders[0]!.s += riders[0]!.v / 30;
      all.forEach((l, i) => {
        // On each computer another one of them is the rider there.
        l.step(1 / 30, l.pick(i ? [...riders].reverse() : riders));
        l.both.forEach((m, k) => { if (m.said > had[i]![k]!) said[i]!.push(m.word); had[i]![k] = m.said; });
      });
      expect(all[0]!.mood).toBe(all[1]!.mood);
      if (all[0]!.here) for (const k of [0, 1]) worst = Math.max(worst, Math.hypot(all[0]!.both[k]!.s - all[1]!.both[k]!.s, all[0]!.both[k]!.x - all[1]!.both[k]!.x));
    }
    expect(all[0]!.mood).not.toBe('in');
    expect(said[0]!.length).toBeGreaterThan(4);
    expect(said[1]).toEqual(said[0]);
    expect(worst).toBeLessThan(0.01);
  });
});
