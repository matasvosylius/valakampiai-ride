import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { PullIn } from '../src/ride/pull-in';
import { Session } from '../src/ride/session';
import { sizeOf, type Traffic } from '../src/ride/traffic';
import { Ways } from '../src/ride/turning';
import { dice, facts, route } from './traffic-ride';

interface Plan { seed: number; from?: number; watts?: number; clock?: number; /** Which team, or null to ride on alone. */ team?: number | null; seconds?: number; /** Metres before the stop at which they ask. */ ask?: number; turn?: number; stay?: number; fps?: number }

/** Rides to the stop, pulls in, waits a little, picks a team and rolls out, and looks at everybody thirty times a second. */
export function visit({ seed, from = 2680, watts = 190, clock, team = 0, seconds = 110, ask = 1e3, turn, stay = 4, fps = 30 }: Plan) {
  const ways = new Ways(route, facts, dice(seed)), session = new Session(route, DEFAULT_RIDER, null, null, 0, from);
  if (clock !== undefined) ways.clear(clock);
  for (const t of ways.roads) t.legs(220, DEFAULT_RIDER);
  const log = { stood: null as null | { off: number; x: number; t: number; teams: number }, jump: 0, side: 0, close: [] as string[], news: [] as string[], rolled: 0, back: 0, brake: 0, phases: [] as string[], away: 0 };
  let last: { x: number; n: number } | null = null, before = 0, asked = false, picked = false, turned = false;
  for (let k = 0; k < seconds * fps; k++) {
    const t = k / fps, { pull } = ways;
    if (turn !== undefined && !turned && t > turn) { ways.ask(); turned = true; }
    // Once they are together the rider does what the training asks for.
    if (k % fps === 0) session.reading({ power: ways.traffic.training?.need ?? watts, cadence: 85 });
    before = session.speed;
    session.advance(1 / fps, t);
    if (ways.step(1 / fps, session)) last = null;
    session.hold = ways.pull.holds;
    const { traffic } = ways, s = session.at, v = session.speed;
    traffic.update(1 / fps, ways.route.wrap(s), v, [{ s: ways.route.wrap(s), v, x: 1.25 }]);
    const meet = traffic.meeting;
    if (!asked && meet && meet.off < ask && PullIn.reaches(meet.off, v)) { asked = true; pull.ask(); }
    if (log.phases.at(-1) !== pull.phase) log.phases.push(pull.phase);
    if (pull.phase === 'in' || pull.phase === 'asked') log.brake = Math.max(log.brake, (before - v) * fps);
    if (pull.phase === 'stands') {
      log.stood ??= { off: meet?.off ?? NaN, x: traffic.across.rider, t, teams: meet?.teams.length ?? 0 };
      if (!picked && t > log.stood.t + stay) { picked = true; traffic.choose(team); pull.go(team === null); }
    }
    if (pull.phase === 'out' && !log.rolled) log.rolled = t;
    if (picked && pull.phase === 'off' && !log.back) log.back = t;
    log.news.push(...traffic.tell().map((n) => n.what));
    look(traffic, t, log.close);
    const p = ways.route.at(s), x = traffic.across.rider, spot = { x: p.x + p.dn * x, n: p.n - p.dx * x };
    if (last) log.jump = Math.max(log.jump, Math.hypot(spot.x - last.x, spot.n - last.n) - v / fps);
    last = spot;
    if (log.back && traffic.training) log.away = Math.max(0, ...traffic.training.others.map(Math.abs));
  }
  return { log, ways, session };
}
/** Whoever comes too close to the rider or to each other. */
function look(traffic: Traffic, t: number, close: string[]) {
  // As in the picture, at this very moment.
  const { cars, cyclists } = traffic.shown, x = traffic.across.rider, people = [{ s: traffic.at, x, who: 'rider' }, ...cyclists.map((c) => ({ s: c.s, x: c.x, who: `${c.team ?? 'someone'} ${c.slot}` }))];
  for (const [i, a] of people.entries()) {
    for (const b of people.slice(i + 1)) if (Math.abs(a.s - b.s) < 1.75 && Math.abs(a.x - b.x) < 0.5) close.push(`${t.toFixed(1)} ${a.who} ${b.who} ${(b.s - a.s).toFixed(1)} ${(b.x - a.x).toFixed(2)}`);
    for (const c of cars) { const z = sizeOf(c); if (Math.abs(c.s - a.s) < z.len / 2 + 0.8 && Math.abs(c.x - a.x) < z.wide / 2 + 0.25) close.push(`${t.toFixed(1)} ${a.who} ${c.kind} ${(c.s - a.s).toFixed(1)} ${(c.x - a.x).toFixed(2)}`); }
  }
}

const fine = ({ log }: ReturnType<typeof visit>) => { expect(log.close).toEqual([]); expect(log.jump).toBeLessThan(0.12); expect(log.brake).toBeLessThan(3.2); };

describe('pulling in at the bus stop', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) it(`stops behind the teams, picks one and rolls out with it (${seed})`, () => {
    const r = visit({ seed, team: seed % 3, watts: 140 + seed * 25, from: 2560 + seed * 24, fps: seed % 2 ? 30 : 60 }), { log } = r;
    fine(r);
    expect(log.stood).toMatchObject({ x: 7.25, teams: 3 });
    expect(Math.abs(log.stood!.off)).toBeLessThan(0.4);
    expect(log.phases).toEqual(expect.arrayContaining(['asked', 'in', 'stands', 'count', 'out', 'off']));
    expect(log.news[0]).toBe('together');
    expect(log.back).toBeGreaterThan(0);
    expect(log.away).toBeLessThan(25);
  });
  for (const seed of [1, 2, 3, 4]) it(`works at the stop across the road for those who ride the other way (${seed})`, () => {
    const r = visit({ seed, team: seed % 3, from: 3000 + seed * 60, turn: 3, seconds: 230 }), { log, ways } = r;
    fine(r);
    expect(ways.back).toBe(true);
    expect(log.stood).toMatchObject({ x: 7.25 });
    expect(log.stood!.teams).toBeGreaterThan(1);
    expect(log.news).toContain('together');
    expect(log.away).toBeLessThan(25);
  });
});
