import { describe, expect, it } from 'vitest';
import type { Runner } from '../src/ride/dog';
import { CHANCE, DOWN, HOMES, Lads, lasts, LIES, SHOW, SPOT, TOP, UP, type Act, type Mood, type Word } from '../src/ride/lads';
import { LINES } from '../src/ride/lines';

const L = 31788.5, seeded = (a: number) => () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
const along = (a: number, b: number) => { const d = (((b - a) % L) + L) % L; return d > L / 2 ? d - L : d; };
interface Shot { t: number; out: number; v: number; mood: Mood; men: { s: number; x: number; v: number; gap: number; at: number; side: number; faces: number; mood: Mood; act: Act; down: number; steps: boolean }[]; said: number }
/** Somebody comes along, as fast as `speed` says for so many metres past their spot and so many seconds. */
function ride(speed: (out: number, t: number) => number, seconds: number, o: { dir?: 1 | -1; seed?: number; cars?: (t: number) => Runner[] } = {}) {
  const dir = o.dir ?? 1, lads = new Lads(L, seeded(o.seed ?? 3), 1), r: Runner = { s: SPOT.s - dir * 80, x: dir * 1.25, v: 0, dir }, log: Shot[] = [], words: { who: number; word: Word; t: number }[] = [], looks: { t: number; gap: number }[] = [];
  for (let t = 0, had = [0, 0]; t < seconds; t += 1 / 30) {
    r.v = speed(along(SPOT.s, r.s) * dir, t); r.s = (((r.s + (dir * r.v) / 30) % L) + L) % L;
    lads.step(1 / 30, r, o.cars?.(t));
    lads.both.forEach((l, i) => { if (l.said > had[i]!) words.push({ who: i, word: l.word, t }); had[i] = l.said; });
    for (const l of lads.both) if (l.mood === 'dance' && l.gaze !== null) looks.push({ t, gap: Math.hypot(along(l.s, r.s), r.x - l.x) });
    log.push({ t, out: along(SPOT.s, r.s) * dir, v: r.v, mood: lads.mood, said: words.length, men: lads.both.map((l) => { const off = along(l.s, r.s); return { s: l.s, x: l.x, v: l.v, gap: Math.hypot(off, r.x - l.x), at: -off * dir, side: (l.x - r.x) * dir, faces: Math.cos(Math.atan2(r.x - l.x, off) - l.heading), mood: l.mood, act: l.act, down: l.down, steps: l.steps }; }) });
  }
  return { log, words, looks, lads };
}
const kmh = (v: number) => () => v / 3.6;
/** Rides up at 25 km/h, brakes to a stop `at` metres past them, waits, and rides off again. */
const stops = (at: number, from = 10, to = 40) => { let since = -1; return (out: number, t: number) => { if (since < 0 && out > at - 0.5) since = t; if (since >= 0) return t - since < to - from ? 0 : Math.min(9, (t - since - (to - from)) * 2); return Math.min(25 / 3.6, Math.max(0.6, Math.sqrt(2 * 1.6 * Math.max(0, at - out)))); }; };

describe('the two lads by the flats', () => {
  it('are there about every other time, and that is settled long before anybody can see or hear them', () => {
    const lads = new Lads(L, seeded(5)), r: Runner = { s: SPOT.s - 900, x: 1.25, v: 9, dir: 1 }, came: boolean[] = [];
    for (let lap = 0; lap < 400; lap++) {
      const first = lads.here, said = lads.both.map((l) => l.said).join();
      for (r.s = SPOT.s - 900; r.s < SPOT.s + 499; r.s += 9 / 10) { lads.step(1 / 10, r); expect(lads.here).toBe(first); if (!first) expect(`${lads.mood} ${lads.both.map((l) => l.said).join()}`).toBe(`dance ${said}`); }
      came.push(first); r.s = SPOT.s + 900; lads.step(1 / 10, r);
    }
    const share = came.filter(Boolean).length / came.length; expect(Math.abs(share - CHANCE)).toBeLessThan(0.08);
    // Neither by turns nor for hours on end.
    const changes = came.filter((c, i) => i && c !== came[i - 1]).length / came.length; expect(changes).toBeGreaterThan(0.35); expect(changes).toBeLessThan(0.65);
  });
  it('leave whoever stops there in peace when they are not out', () => {
    const lads = new Lads(L, () => 0.99), r: Runner = { s: SPOT.s - 3, x: 1.25, v: 0, dir: 1 }; expect(lads.here).toBe(false);
    for (let t = 0; t < 60; t += 1 / 30) lads.step(1 / 30, r);
    expect(lads.here).toBe(false); expect(lads.mood).toBe('dance'); expect(lads.both.map((l) => l.said)).toEqual([0, 0]);
  });
  it('take no notice of anybody who is still on the way, fast or slow', () => {
    for (const dir of [1, -1] as const) for (const v of [6, 12, 20, 27, 45]) {
      const { log, words, looks } = ride(kmh(v), 70, { dir }), on = log.filter((q) => q.out < -2 - (0.45 * v) / 3.6 - 0.3), what = `${v} km/h, ${dir}`;
      expect(on.length, what).toBeGreaterThan(100);
      expect(on.every((q) => q.mood === 'dance' && q.said === 0), what).toBe(true);
      for (const q of on) for (const [i, l] of q.men.entries()) expect(Math.hypot(l.s - HOMES[i]!.s, l.x - HOMES[i]!.x), what).toBeLessThan(0.05);
      // Not even a look from farther away than a few steps.
      expect(looks.filter((g) => g.gap > 9.1), what).toEqual([]);
      // But they are off as soon as the bike is level with them, and the first thing is a shout.
      const run = log.find((q) => q.mood === 'run')!; expect(run.out, what).toBeLessThan(0.5); expect(['timpom', 'eisport', 'svilpiu', 'skubi'], what).toContain(words[0]!.word); expect(words[0]!.t - run.t, what).toBeLessThan(0.3);
    }
  });
  it('run a few steps along the pavement after somebody too fast for them', () => {
    for (const dir of [1, -1] as const) for (const v of [29, 34, 45]) for (const seed of [1, 2, 3]) {
      const { log, words } = ride(kmh(v), 40, { dir, seed }), chase = log.filter((q) => q.mood === 'run'), what = `${v} km/h, ${dir}, ${seed}`;
      expect(chase.length / 30, what).toBeGreaterThan(2); expect(chase.length / 30, what).toBeLessThan(5);
      expect(Math.min(...log.flatMap((q) => q.men.map((l) => l.x))), what).toBeGreaterThan(3.9);
      expect(words.length, what).toBeGreaterThan(1); expect(words.length, what).toBeLessThan(5);
      expect(['greitas', 'sportas'], what).toContain(words.at(-1)!.word);
      expect(log.at(-1)!.mood === 'back' || log.at(-1)!.mood === 'dance', what).toBe(true);
    }
  });
  it('run after whoever is slow, shout, and give up in the end', () => {
    for (const dir of [1, -1] as const) for (const v of [9, 13, 17, 22]) {
      const { log, words } = ride(kmh(v), 75, { dir }), chase = log.filter((q) => q.mood === 'run');
      expect(chase.length / 30, `${v} km/h, ${dir}`).toBeGreaterThan(5);
      expect(Math.min(...chase.map((q) => q.men[0]!.gap))).toBeLessThan(1.8);
      expect(words.length).toBeGreaterThan(3);
      expect(['greitas', 'sportas']).toContain(words.at(-1)!.word);
      expect(log.at(-1)!.men.every((l) => l.mood === 'back' || l.mood === 'dance')).toBe(true);
      expect(Math.max(...log.flatMap((q) => q.men.map((l) => l.v)))).toBeLessThan(TOP + 0.01);
    }
  });
  it('are lost once the rider speeds up', () => {
    const { log } = ride((out) => (out < 10 ? 14 / 3.6 : Math.min(36, 14 + (out - 10) * 2) / 3.6), 40), last = log.filter((q) => q.mood === 'run').at(-1)!;
    expect(last.out).toBeLessThan(60);
    expect(log.at(-1)!.mood === 'back' || log.at(-1)!.mood === 'dance').toBe(true);
  });
  it('stand at the bike of whoever stops, on the side of the kerb, and ask again and again', () => {
    for (const dir of [1, -1] as const) for (const at of [-20, -8, 0, 3, 20, 45]) for (const seed of [1, 2, 3]) {
      const { log, words } = ride(stops(at), 70, { dir, seed }), what = `${at} m, ${dir}, ${seed}`, still = log.filter((q) => q.v === 0), first = still[0]!.t, there = still.filter((q) => q.men.every((l) => l.mood === 'face'));
      expect(there.length, what).toBeGreaterThan(0);
      expect(there[0]!.t - first, what).toBeLessThan(13);
      const calm = still.filter((q) => q.t > there[0]!.t + 2.5);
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
      expect(log.at(-1)!.mood === 'back' || log.at(-1)!.mood === 'dance', what).toBe(true);
    }
  });
  it('never talk at the same time, nor go through the bike or each other', () => {
    for (const dir of [1, -1] as const) for (const at of [-20, 5, 30]) {
      const { log, words } = ride(stops(at), 70, { dir, seed: at + 40 });
      for (let i = 1; i < words.length; i++) expect(words[i]!.t - words[i - 1]!.t).toBeGreaterThan(lasts(words[i - 1]!.word, words[i - 1]!.who as 0 | 1) - 0.05);
      for (const [i, q] of log.entries()) {
        const [a, b] = q.men as [Shot['men'][0], Shot['men'][0]];
        expect(Math.hypot(along(a.s, b.s), a.x - b.x)).toBeGreaterThan(0.45);
        // The bike is 1.7 m long and its bars are 0.42 m wide.
        for (const l of q.men) if (Math.abs(l.at) < 0.85) expect(Math.abs(l.side), `${dir} ${at} t ${q.t.toFixed(1)}`).toBeGreaterThan(0.42);
        if (i) for (const [k, l] of q.men.entries()) expect(Math.hypot(along(log[i - 1]!.men[k]!.s, l.s), l.x - log[i - 1]!.men[k]!.x)).toBeLessThan(0.45);
      }
    }
  });
  it('say everything they have to say sooner or later, both of them', () => {
    const heard = new Set<string>();
    for (let seed = 0; seed < 24; seed++) for (const w of ride(seed % 3 ? stops(8, 0, 45) : kmh(seed % 2 ? 15 : 34), 75, { seed: seed * 7 + 1 }).words) heard.add(`${w.word} ${w.who}`);
    expect(Object.keys(LINES).flatMap((w) => [0, 1].map((k) => `${w} ${k}`)).filter((w) => !heard.has(w))).toEqual([]);
  });
  it('answer each other', () => {
    const { words } = ride(stops(5, 0, 60), 80), at = words.findIndex((w) => w.word === 'kiek');
    expect(at).toBeGreaterThan(0); expect(words[at + 1]!.word).toBe('atimsiu'); expect(words[at + 1]!.who).toBe(1 - words[at]!.who);
  });
  it('do not run in front of a car', () => {
    let near = 9;
    for (let seed = 0; seed < 30; seed++) {
      const v = 11, from = SPOT.s - 60 - seed * 7, { log } = ride(stops(12), 40, { seed, cars: (t) => [{ s: from + v * t, x: -0.8, v, dir: 1 }, { s: SPOT.s + 150 + seed * 5 - v * t, x: -2, v, dir: -1 }] });
      for (const q of log) for (const l of q.men) for (const [s, x] of [[from + v * q.t, -0.8], [SPOT.s + 150 + seed * 5 - v * q.t, -2]] as const) if (Math.abs(along(s, l.s)) < 2.6) near = Math.min(near, Math.abs(l.x - x) - 0.95);
    }
    expect(near).toBeGreaterThan(0.6);
  });
  it('go back to dancing where they came from, and may start again', () => {
    const { log } = ride((out, t) => stops(0)(out, t), 9), { lads } = ride(stops(0, 0, 12), 24);
    expect(log.length).toBeGreaterThan(0);
    for (let t = 0; t < 90; t += 1 / 30) lads.step(1 / 30, null);
    // Not in the middle of a turn between two acts.
    for (let t = 0, act = ''; t < 0.4; t += 1 / 30) { const now = lads.both.map((l) => l.act).join(); if (now !== act) { act = now; t = 0; } lads.step(1 / 30, null); }
    expect(lads.mood).toBe('dance');
    for (const [i, l] of lads.both.entries()) { expect(Math.hypot(l.s - HOMES[i]!.s, l.x - HOMES[i]!.x)).toBeLessThan(0.15); expect(Math.cos(l.heading - (l.act === 'push' || l.down ? LIES : HOMES[i]!.look))).toBeGreaterThan(0.99); }
    const r: Runner = { s: SPOT.s - 20, x: 1.25, v: 0, dir: 1 };
    for (let t = 0; t < 12; t += 1 / 30) lads.step(1 / 30, r);
    expect(lads.mood).toBe('face');
  });
  it('dance, flex, box and do push-ups by turns, one of them on the ground at most', () => {
    const all = SHOW.reduce((a, [, , t]) => a + t, 0);
    for (const seed of [1, 2, 3, 4]) {
      const lads = new Lads(L, seeded(seed), 1), done = [new Set<Act>(), new Set<Act>()], most = [0, 0];
      for (let t = 0; t < all + 12; t += 1 / 30) {
        const was = lads.both.map((l) => [l.down, l.heading, l.s] as const); lads.step(1 / 30, null);
        expect(lads.mood).toBe('dance'); expect(lads.both.filter((l) => l.down > 0).length).toBeLessThan(2);
        lads.both.forEach((l, i) => {
          done[i]!.add(l.act); most[i] = Math.max(most[i]!, l.pushed);
          expect(Math.abs(l.down - was[i]![0])).toBeLessThan(1 / 30 / Math.min(UP, DOWN) + 1e-6);
          if (was[i]![0] > 0 && l.down > 0) { expect(l.s).toBe(was[i]![2]); expect(l.heading).toBe(was[i]![1]); expect(Math.cos(l.heading - LIES)).toBeGreaterThan(0.99); }
          expect(Math.hypot(l.s - HOMES[i]!.s, l.x - HOMES[i]!.x)).toBeLessThan(0.15);
        });
      }
      for (const d of done) expect([...d].sort()).toEqual(['box', 'dance', 'flex', 'push']);
      for (const n of most) expect(n).toBeGreaterThan(4);
    }
  });
  it('box, flex and do push-ups beside the bike of whoever stops, where the rider sees them', () => {
    for (const dir of [1, -1] as const) for (const seed of [1, 2]) {
      const { log, lads } = ride(stops(5, 0, 75), 105, { dir, seed }), still = log.filter((q) => q.v === 0 && q.mood === 'face'), what = `${dir}, ${seed}`;
      for (const i of [0, 1]) {
        const mine = still.map((q) => q.men[i]!), flat = mine.filter((l) => l.down === 1);
        // With his feet at rest, or he would walk on the spot instead of boxing and flexing.
        for (const act of ['box', 'flex'] as const) { const own = mine.filter((l) => l.act === act); expect(own.filter((l) => !l.steps).length / own.length, `${what} ${i} ${act} stands`).toBeGreaterThan(0.75); }
        for (const act of ['dance', 'box', 'flex', 'push'] as const) expect(mine.filter((l) => l.act === act).length / 30, `${what} ${i} ${act}`).toBeGreaterThan(3);
        expect(flat.length / 30, what).toBeGreaterThan(5);
        for (const l of flat) { expect(l.at, what).toBeGreaterThan(2); expect(l.at, what).toBeLessThan(3.8); expect(l.side, what).toBeGreaterThan(0.75); expect(l.side, what).toBeLessThan(1.45); expect(l.v).toBe(0); }
        for (const l of mine.slice(90).filter((q) => q.act === 'box' && q.v < 0.05)) { expect(l.at, what).toBeGreaterThan(0); expect(l.gap, what).toBeLessThan(2); }
      }
      expect(still.every((q) => q.men.filter((l) => l.down > 0).length < 2), what).toBe(true);
      // And after the rider again as soon as he is off.
      const off = log.slice(log.indexOf(still.at(-1)!) + 1); expect(off.some((q) => q.mood === 'run'), what).toBe(true); expect(off.slice(50, 180).every((q) => q.men.every((l) => l.down === 0)), what).toBe(true); expect(lads.both.every((l) => l.act === 'dance' || l.mood === 'dance')).toBe(true);
    }
  });
  it('get up from the ground before they run', () => {
    let tried = 0;
    for (let seed = 0; seed < 12; seed++) {
      const lads = new Lads(L, seeded(seed), 1), r: Runner = { s: SPOT.s - 3, x: 1.25, v: 3, dir: 1 };
      for (let t = 0; t < 90 && !lads.both.some((l) => l.down === 1); t += 1 / 30) lads.step(1 / 30, null);
      const i = lads.both.findIndex((l) => l.down === 1), l = lads.both[i]!, from = l.s; let t = 0; tried++;
      for (; l.down > 0 && t < 3; t += 1 / 30) { lads.step(1 / 30, r); if (l.down > 0) expect(l.s).toBe(from); }
      expect(lads.mood).toBe('run'); expect(l.mood).toBe('run'); expect(t).toBeLessThan(UP + 0.1);
      for (let u = 0; u < 4; u += 1 / 30) { r.s += r.v / 30; lads.step(1 / 30, r); }
      expect(l.act).toBe('dance'); expect(Math.abs(along(from, l.s))).toBeGreaterThan(2);
    }
    expect(tried).toBe(12);
  });
});
