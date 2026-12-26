import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Erg, FIRST, LEAST, MOST, holdable } from '../src/ride/erg';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';
import type { Workout } from '../src/workouts/parse';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
const FLAT = { kind: 'grade', grade: 0 };
/** The slope and the rider's own weight getting faster, see downhill.test.ts. */
const hills = (s: Session, part = 1) => ({ kind: 'grade', grade: (s.grade + s.weight) * part });
const watts = (w: number) => ({ kind: 'power', watts: w });

/** A ride that can be carried on, with a word from the trainer every quarter of a second. */
const rider = (workout: Workout | null = null) => {
  const s = new Session(route, DEFAULT_RIDER, null, workout, 1_750_000_000);
  let t = 0;
  const on = (seconds: number, power: number, cadence: number | undefined = 85) => { for (const end = t + seconds; t < end - 1e-9;) { t += 0.25; s.reading({ power, ...(cadence === undefined ? {} : { cadence }) }, true); s.advance(0.25, t); } };
  return { s, on };
};
const asks = (e: Erg, seconds: number, rpm: number) => { for (let t = 0; t < seconds - 1e-9; t += 0.1) e.step(0.1, rpm); return e.target; };

describe('watts to hold', () => {
  it('stay within what makes sense, and begin at 200', () => {
    expect(FIRST).toBe(200);
    expect([10, 204.6, 5000].map(holdable)).toEqual([LEAST, 205, MOST]);
  });
  it('go up and down in steps, as far as the limits', () => {
    const e = new Erg();
    e.change(10);
    expect(e.watts).toBeNull(); // the hills have no number to change
    e.hold(200, 200);
    e.change(10); e.change(20); e.change(-10);
    expect([e.watts, e.target]).toEqual([220, 220]);
    for (let i = 0; i < 99; i++) e.change(20);
    expect(e.watts).toBe(MOST);
    for (let i = 0; i < 99; i++) e.change(-10);
    expect(e.watts).toBe(LEAST);
  });
});

describe('the trainer in ERG mode', () => {
  it('holds the watts on every slope, and feels the hills again afterwards', () => {
    const { s, on } = rider();
    on(20, 200);
    expect(s.command(1)).toEqual(hills(s));
    s.erg.hold(200, s.power);
    const slopes = new Set<number>();
    for (let i = 0; i < 60; i++) { on(10, 200, 60 + (i % 5) * 10); slopes.add(Math.round(s.grade * 100)); expect(s.command(1)).toEqual(watts(200)); }
    expect(slopes.size).toBeGreaterThan(4);
    s.erg.off();
    expect(s.command(0.5)).toEqual(hills(s, 0.5));
  });
  it('leaves the speed to the watts and the road', () => {
    const a = rider(), b = rider();
    b.s.erg.hold(200, 0);
    a.on(300, 200); b.on(300, 200);
    expect(b.s.distance).toBe(a.s.distance);
  });
  it('begins with the watts pushed just now, and comes to its own in a few seconds', () => {
    const { s, on } = rider();
    on(20, 100);
    s.erg.hold(200, s.power);
    expect(s.command(1)).toEqual(watts(100));
    on(1, 110);
    expect(s.command(1)).toEqual(watts(133));
    on(3, 180);
    expect(s.command(1)).toEqual(watts(200));
  });
  it('chosen before the start, waits for the legs and is there within six seconds', () => {
    const { s, on } = rider();
    s.erg.hold(210, 0);
    expect(s.command(1)).toEqual({ kind: 'grade', grade: 0 });
    on(3, 100);
    expect(s.command(1)).toEqual(watts(105));
    on(4, 190);
    expect(s.command(1)).toEqual(watts(210));
  });
  it('holds them for riders whose trainer sends no cadence', () => {
    const { s } = rider();
    s.erg.hold(200, 200);
    for (let t = 1; t < 30; t++) { s.reading({ power: 200 }, true); s.advance(1, t); }
    expect(s.command(1)).toEqual(watts(200));
  });
  it('lets go in a pause and while they stand, and comes back gently', () => {
    const { s, on } = rider(), back = () => {
      expect(s.command(1)).toEqual(FLAT);
      on(1, 60);
      const first = s.command(1);
      expect(first.kind === 'power' && first.watts).toBeLessThan(80);
      on(6, 150);
      expect(s.command(1)).toEqual(watts(200));
    };
    s.erg.hold(200, 0);
    on(20, 200);
    s.paused = true;
    expect(s.command(1)).toEqual(FLAT);
    on(5, 0, 0);
    s.paused = false;
    back();
    s.hold = true; // the bus stop, or a pee
    on(5, 200); // the pedals may still turn
    s.hold = false;
    back();
  });
});

describe('when the legs slow down', () => {
  it('holds on down to 50 rpm, and through a short rest', () => {
    const e = new Erg();
    e.hold(250, 250);
    expect(asks(e, 60, 50)).toBe(250);
    expect(asks(e, 1.4, 0)).toBe(250);
    expect(asks(e, 5, 80)).toBe(250);
  });
  it('never asks for more force than at 50 rpm, less and less below, and lets go near a stand', () => {
    const e = new Erg();
    e.hold(250, 250);
    asks(e, 2, 49);
    let force = 250 / 50;
    for (let rpm = 48; rpm >= 25; rpm--) {
      const now = asks(e, 0.5, rpm)! / rpm;
      expect(now).toBeLessThan(force);
      force = now;
    }
    expect(asks(e, 0.5, 20)).toBeNull();
  });
  it('comes back within six seconds, without a jump', () => {
    const e = new Erg();
    e.hold(300, 300);
    asks(e, 3, 0);
    expect(e.target).toBeNull();
    let last = LEAST;
    for (let t = 0; t < 6; t++) { const now = asks(e, 1, 85)!; expect(now - last).toBeLessThanOrEqual(51); expect(now).toBeGreaterThanOrEqual(last); last = now; }
    expect(last).toBe(300);
  });
  it('never asks for fewer watts than a trainer can hold', () => {
    const e = new Erg();
    e.hold(LEAST, 0);
    expect(asks(e, 1, 85)).toBe(LEAST);
  });
});

describe('following a team', () => {
  it('holds what the team needs, softly when that changes, and gives the rider their own back', () => {
    const { s, on } = rider();
    s.erg.hold(200, 200);
    on(5, 200);
    s.erg.follow(150, 200);
    expect([s.erg.watts, s.erg.follows, s.command(1)]).toEqual([150, true, watts(150)]);
    s.erg.guide(180); // the front
    on(0.25, 150);
    const first = s.command(1);
    expect(first.kind === 'power' && first.watts).toBeLessThan(160);
    expect(s.erg.watts).toBe(180); // the screen says at once where it goes
    on(8, 180);
    expect(s.command(1)).toEqual(watts(180));
    s.erg.leave();
    expect([s.erg.watts, s.erg.follows, s.command(1)]).toEqual([200, false, watts(200)]);
  });
  it('begins with the watts pushed just now, and eases off with the legs as always', () => {
    const { s, on } = rider();
    on(3, 90);
    s.erg.follow(180, s.power);
    expect(s.command(1)).toEqual(watts(90));
    on(6, 180);
    expect(s.command(1)).toEqual(watts(180));
    on(3, 20, 10);
    expect(s.command(1)).toEqual(FLAT);
  });
  it('stops when the rider wants the hills, whatever the team needs afterwards', () => {
    const { s, on } = rider();
    s.erg.follow(180, 180);
    s.erg.off();
    s.erg.guide(200);
    on(5, 180);
    expect(s.erg.watts).toBeNull();
    expect(s.command(1)).toEqual(hills(s));
  });
  it('is not changed by the number of the rider, and waits for a workout', () => {
    const { s, on } = rider({ name: 'x', duration: 20, segments: [{ duration: 20, from: 250, to: 250 }] });
    s.erg.follow(180, 180);
    s.erg.change(50);
    expect(s.erg.watts).toBe(180);
    on(10, 200);
    expect(s.command(1)).toEqual(watts(250));
    on(12, 200);
    expect(s.command(1)).toEqual(watts(180));
  });
});

describe('a sprint while there are watts to hold', () => {
  it('brings the hills back within a second, and the watts once they have eased off', () => {
    const { s, on } = rider();
    s.erg.hold(160, 160);
    on(20, 160);
    expect(s.command(1)).toEqual(watts(160));
    on(0.75, 500, 100);
    expect(s.command(1)).toEqual(hills(s));
    expect(s.erg.watts).toBe(160); // the screen still says where it goes back to
    on(12, 500, 110);
    expect(s.command(1)).toEqual(hills(s));
    on(10, 0, 0); // resting legs: the wheel slows down on the hills
    expect(s.command(1)).toEqual(hills(s));
    on(2, 150);
    expect(s.command(1)).toEqual(hills(s));
    on(1, 150);
    const first = s.command(1);
    expect(first.kind === 'power' && first.watts).toBeGreaterThan(145); // begins with what they push
    on(3, 160);
    expect(s.command(1)).toEqual(watts(160));
  });
  it('takes more than an uneven pedal stroke, one jump of the power meter or a bit too much', () => {
    const { s, on } = rider();
    s.erg.hold(200, 200);
    on(10, 200);
    for (let i = 0; i < 40; i++) { on(0.25, 330); on(0.75, 180); on(5, 280); expect(s.command(1)).toEqual(watts(200)); }
  });
  it('is none when a hard block ends and the legs take a moment to follow', () => {
    const { s, on } = rider({ name: 'x', duration: 60, segments: [{ duration: 20, from: 400, to: 400 }, { duration: 40, from: 120, to: 120 }] });
    on(20.25, 400);
    for (const p of [390, 340, 280, 220, 170, 130]) { on(0.5, p); expect(s.command(1)).toEqual(watts(120)); }
  });
  it('works in a workout and with a team, and ends with a pause, a stop and the end of the watts', () => {
    const w = rider({ name: 'x', duration: 60, segments: [{ duration: 60, from: 180, to: 180 }] });
    w.on(10, 180); w.on(1, 600);
    expect(w.s.command(1)).toEqual(hills(w.s));
    const { s, on } = rider();
    s.erg.follow(180, 180);
    on(10, 180); on(1, 600);
    expect(s.sprint.on).toBe(true);
    s.paused = true; on(1, 0, 0); s.paused = false;
    expect(s.sprint.on).toBe(false);
    on(8, 180); on(1, 600);
    expect(s.sprint.on).toBe(true);
    s.hold = true; on(1, 0, 0); s.hold = false;
    expect(s.sprint.on).toBe(false);
    on(8, 180); on(1, 600);
    s.erg.off(); on(1, 600);
    expect(s.sprint.on).toBe(false);
    s.erg.hold(200, 200); on(0.25, 200);
    expect(s.command(1)).toEqual(watts(200));
  });
});

describe('a workout and ERG mode', () => {
  const w: Workout = { name: 'x', duration: 60, segments: [{ duration: 20, from: 250, to: 250 }, { duration: 20, from: null, to: null }, { duration: 20, from: 120, to: 120 }] };
  it('the workout leads while it has a number; in its free parts and after it the rider does', () => {
    const { s, on } = rider(w), said: unknown[] = [];
    s.erg.hold(180, 0);
    for (let i = 0; i < 4; i++) { on(10, 180); said.push([s.workoutWatts, s.command(1)]); on(10, 180); }
    expect(said).toEqual([[250, watts(250)], [null, watts(180)], [120, watts(120)], [null, watts(180)]]);
  });
  it('eases off when the legs slow down, lets go near a stand, and is back within six seconds', () => {
    const { s, on } = rider({ ...w, segments: [{ duration: 60, from: 250, to: 250 }] });
    on(10, 250);
    expect(s.command(1)).toEqual(watts(250));
    on(1, 0, 0); // a short rest changes nothing
    expect(s.command(1)).toEqual(watts(250));
    on(5, 250); on(3, 180, 40);
    expect(s.command(1)).toEqual(watts(160));
    on(3, 20, 15);
    expect(s.command(1)).toEqual(FLAT);
    on(3, 100);
    expect(s.command(1)).toEqual(watts(125));
    on(3, 200);
    expect(s.command(1)).toEqual(watts(250));
  });
  it('comes back gently after a pause and a stop, and begins gently', () => {
    const { s, on } = rider({ ...w, segments: [{ duration: 60, from: 300, to: 300 }] }), gently = () => {
      expect(s.command(1)).toEqual(FLAT);
      on(3, 100);
      expect(s.command(1)).toEqual(watts(150));
      on(3, 250);
      expect(s.command(1)).toEqual(watts(300));
    };
    gently();
    s.paused = true; on(5, 0, 0); s.paused = false;
    gently();
    s.hold = true; on(5, 0, 0); s.hold = false;
    gently();
  });
  it('asks for all of a sprint and for no more than an easy part, beyond what the rider can choose', () => {
    const { s, on } = rider({ ...w, segments: [{ duration: 20, from: 900, to: 900 }, { duration: 20, from: 30, to: 30 }, { duration: 20, from: 0, to: 0 }] });
    on(10, 900);
    expect(s.command(1)).toEqual(watts(900));
    on(20, 30);
    expect(s.command(1)).toEqual(watts(30));
    on(2, 20, 40);
    expect(s.command(1)).toEqual(watts(30));
    on(18, 5); // the legs still turn
    expect(s.command(1)).toEqual(watts(0));
  });
  it('leads the keyboard rider as before, who has no pedals to get too heavy', () => {
    const s = new Session(route, DEFAULT_RIDER, null, w, 1_750_000_000);
    for (let t = 1; t < 10; t++) { s.reading({ power: 0, cadence: 0 }); s.advance(1, t); expect(s.command(1)).toEqual(watts(250)); }
  });
  it('without it, the hills are on there as before', () => {
    const { s, on } = rider(w);
    on(30, 180);
    expect(s.command(1)).toEqual(hills(s));
  });
});
