import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Session } from '../src/ride/session';
import { sizeOf } from '../src/ride/traffic';
import { mirrored, Ways } from '../src/ride/turning';
import { dice, facts, route } from './traffic-ride';

const L = route.length;
describe('the loop the other way round', () => {
  const other = mirrored(route);
  it('has the same places at mirrored distances, the opposite direction and the opposite slope', () => {
    for (const s of [0, 1, 700.3, 2777, 5100]) {
      const a = route.at(s), b = other.at(L - s);
      expect(Math.hypot(a.x - b.x, a.n - b.n)).toBeLessThan(0.02);
      expect(Math.abs(a.z - b.z)).toBeLessThan(0.01);
      expect(a.dx * b.dx + a.dn * b.dn).toBeLessThan(-0.999);
      expect(route.grade(s) + other.grade(L - s)).toBeCloseTo(0, 3);
    }
  });
});

/** Rides with turns at the given seconds and looks at everything thirty times a second. */
function outing(seed: number, seconds: number, turns: number[], watts = 190, from = 1500) {
  const ways = new Ways(route, facts, dice(seed)), session = new Session(route, DEFAULT_RIDER, null, null, 0, from);
  const log = { flips: [] as number[], close: [] as string[], jump: 0, widest: 0, swings: [] as number[], took: [] as number[] };
  let last: { x: number; n: number } | null = null, asked = 0, since = 0, before = 'off';
  for (let k = 0; k < seconds * 30; k++) {
    const t = k / 30;
    if (turns[asked] !== undefined && t >= turns[asked]!) { ways.ask(); asked++; since = t; }
    if (k % 30 === 0) session.reading({ power: watts, cadence: 85 });
    session.advance(1 / 30, t);
    if (ways.step(1 / 30, session)) { log.flips.push(t); log.took.push(t - since); }
    if (ways.turn.phase === 'arc' && before !== 'arc') log.swings.push(t - since);
    before = ways.turn.phase;
    const { traffic } = ways, s = session.at, v = session.speed;
    traffic.update(1 / 30, ways.route.wrap(s), v, [{ s: ways.route.wrap(s), v, x: 1.25 }]);
    // Where the bike really is: it must never jump.
    const p = ways.route.at(s), x = traffic.rider.x, spot = { x: p.x + p.dn * x, n: p.n - p.dx * x };
    if (last) log.jump = Math.max(log.jump, Math.hypot(spot.x - last.x, spot.n - last.n) - v / 30);
    last = spot;
    log.widest = Math.max(log.widest, Math.abs(x));
    for (const c of traffic.cars) {
      const z = sizeOf(c);
      if (Math.abs(c.s - traffic.at) < z.len / 2 + 0.8 && Math.abs(c.x - x) < z.wide / 2 + 0.25) log.close.push(`${t.toFixed(1)} ${c.kind} ${(c.s - traffic.at).toFixed(1)}`);
    }
    for (const c of traffic.cyclists) if (Math.abs(c.s - traffic.at) < 1.5 && Math.abs(c.x - x) < 0.5) log.close.push(`${t.toFixed(1)} cyclist ${(c.s - traffic.at).toFixed(1)} ${(c.x - x).toFixed(1)}`);
  }
  return { log, ways, session };
}

describe('turning round', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) it(`works again and again without hitting anybody (${seed})`, () => {
    const { log, ways, session } = outing(seed, 900, [40, 130, 250, 380, 520, 700], 150 + seed * 15, 300 + seed * 610);
    expect(log.close).toEqual([]);
    expect(log.flips.length).toBe(6);
    expect(ways.back).toBe(log.flips.length % 2 === 1);
    expect(session.back).toBe(ways.back);
    // One picture later nobody has jumped, and nobody left the asphalt.
    expect(log.jump).toBeLessThan(0.12);
    expect(log.widest).toBeLessThan(2.75);
    // At once: brakes, swings round, done. Only somebody who can't stop any more is let by first.
    expect([...log.swings].sort((a, b) => a - b)[2]).toBeLessThan(1.6);
    expect(Math.max(...log.took)).toBeLessThan(9);
  });
  it('goes back over the same places', () => {
    const { session, ways, log } = outing(7, 200, [60]);
    expect(ways.back).toBe(true);
    // Twenty seconds after the turn they are where they were some twenty seconds before it.
    const turned = Math.ceil(log.flips[0]!), back = session.samples[turned + 20]!, metres = session.samples.slice(0, turned).map((q) => Math.hypot((q.lat - back.lat) * 111132, (q.lon - back.lon) * 64000));
    expect(Math.min(...metres)).toBeLessThan(6);
    // By now they are back past the line, and on a new lap.
    expect(session.lapMarks().length).toBe(2); expect(session.lapTime).toBeLessThan(100); expect(session.returns).toBe(false);
    // Until then the first one and its clock go on.
    const { session: soon } = outing(7, 90, [60]);
    expect(soon.back && soon.returns).toBe(true); expect(soon.lapMarks().length).toBe(1); expect(soon.lapTime).toBeCloseTo(soon.elapsed, 6);
    expect(session.distance).toBeGreaterThan(1000);
  });
  it('begins the moment they ask, from any speed, and ends with the ride', () => {
    const { ways, session } = outing(8, 5, []);
    session.speed = 12; ways.ask(); expect(ways.turn.phase).toBe('slow');
    ways.step(1 / 30, session); session.advance(1 / 30, 5.1); expect(session.speed).toBeLessThan(11.9);
    ways.ask(); expect(ways.turn.busy).toBe(true);
    ways.back = true; ways.clear(); expect(ways.back).toBe(false); expect(ways.turn.busy).toBe(false);
    // Standing still they push off and turn all the same.
    const slow = outing(9, 12, [0.1], 60); expect(slow.log.flips.length).toBe(1); expect(slow.log.took[0]).toBeLessThan(7);
  });
  it('a group rides on, and shows up on the other side of the road', () => {
    const { ways, log } = outing(3, 150, [100], 190, 2550);
    expect(log.flips.length).toBe(1);
    for (const c of ways.traffic.cyclists) if (c.dir < 0) expect(c.x).toBeLessThan(0);
    expect(ways.traffic.training).toBeNull();
  });
});
