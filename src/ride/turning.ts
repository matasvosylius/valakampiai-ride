/**
 * Riding the loop the other way round. For the traffic the rider always rides forwards on the right-hand side: turning round
 * swaps the loop for its mirror image, where distances run the other way and left is right, and takes everybody along.
 */
import { mirroredPaths, pathsOf, roadOf } from './beside';
import { LINES, type Line } from './bus15';
import { PullIn } from './pull-in';
import { Route } from './route';
import type { Session } from './session';
import { Traffic, type RoadFacts } from './traffic';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The same way with its distances counted from its other end, which on a loop is the same start line. No ghost has ever ridden it. */
export function mirrored(route: Route): Route {
  const { data, count, length: L } = route, { open } = data;
  /** An open way ends one step after its last point. */
  const end = (a: readonly number[]) => (open ? 2 * a[count - 1]! - a[count - 2]! : a[0]!), back = (a: readonly number[]) => Array.from({ length: count }, (_, i) => (i ? a[count - i]! : end(a)));
  return new Route({ ...data, x: back(data.x), n: back(data.n), z: back(data.z), ghost: [], ...(open && { open: [L - open[1], L - open[0]] as const }) });
}
export function mirroredFacts(f: RoadFacts, L: number): RoadFacts {
  const flip = (list: readonly number[]) => list.map((s) => L - s).sort((a, b) => a - b), side = (a?: number[]) => a && a.map((_, i) => a[(a.length - i) % a.length]!);
  return {
    humps: flip(f.humps), crossings: flip(f.crossings), left: side(f.right), right: side(f.left),
    centre: f.centre.map(([, kind], i): [number, number] => [L - (f.centre[i + 1]?.[0] ?? L), kind]).sort((a, b) => a[0] - b[0]),
    mirrored: true,
    ...(f.limits && { limits: f.limits.map(([, v], i): [number, number] => [L - (f.limits![i + 1]?.[0] ?? L), v]).sort((a, b) => a[0] - b[0]) }),
    ...(f.yards && { yards: f.yards }),
    ...(f.buses === false && { buses: false }),
    ...(f.trucks && { trucks: [L - f.trucks[1], L - f.trucks[0]] as const }),
    ...(f.oneWay && { oneWay: [L - f.oneWay[1], L - f.oneWay[0]] as const }),
    ...(f.paths && { paths: mirroredPaths(f.paths, L), road: mirrored(f.road!) }),
    ...(f.islands && { islands: f.islands.map(([from, to, left, right]) => [L - to, L - from, -right, -left] as const) }),
    ...(f.roundabouts && { roundabouts: f.roundabouts.map(([a, b]) => [L - b, L - a] as const) }),
  };
}
export const mirroredLines = (L: number): Line[] => LINES.map((l) => ({ ...l, dir: l.dir > 0 ? -1 : 1, from: L - l.from, to: L - l.to, stops: l.stops.map(([s, t]): [number, number] => [L - s, t]) }));

/** Metres a second in the turn, how hard they brake for it, and the usual circle in metres. */
const SLOW = 2.8, BRAKES = 6.5, RADIUS = 1.62;
/** Where the turn may start, metres right of the centre line: farther left there is no room for it. */
const INSIDE = 0.4;

/** One turn to the left across the road, at once: brake hard and swing round. The others mind the rider, see Traffic.swing. */
export class UTurn {
  phase: 'off' | 'slow' | 'arc' = 'off';
  /** How far round the bike is, radians to the left, and where it is across the road while it turns. */
  angle = 0;
  x = 0;
  private bend = 0;
  private radius = RADIUS;

  get busy() { return this.phase !== 'off'; }
  ask() { if (this.phase === 'off') this.phase = 'slow'; }
  cancel() { this.phase = 'off'; this.angle = this.bend = 0; }

  /** Returns true when the bike points the other way. `clear` tells whether nobody is in the way who can't stop any more. */
  step(dt: number, speed: number, x: number, clear: () => boolean): boolean {
    if (this.phase === 'slow') {
      this.x = x;
      if (speed < SLOW + 0.6 && speed > 1.2 && x > INSIDE && clear()) { this.phase = 'arc'; this.angle = this.bend = 0; this.radius = clamp((x + 2) / 2, 1.2, RADIUS); }
    } else if (this.phase === 'arc') {
      // Leans in, holds the circle, and straightens up again.
      const left = Math.PI - this.angle, want = Math.min(1 / this.radius, Math.sqrt(2 * 1.5 * Math.max(0, left)) / Math.max(speed, 1) + 0.06);
      this.bend += clamp(want - this.bend, -2.6 * dt, 2.6 * dt);
      const turn = Math.min(left, speed * this.bend * dt), mid = this.angle + turn / 2;
      this.x -= Math.sin(mid) * speed * dt;
      this.angle += turn;
      if (this.angle > Math.PI - 0.01) { this.cancel(); return true; }
    }
    return false;
  }
}

/** Both ways round the loop, the traffic on each, and the turn from one to the other. */
export class Ways {
  readonly routes: readonly [Route, Route];
  readonly roads: readonly [Traffic, Traffic];
  readonly turn = new UTurn();
  /** The way to the teams at the bus stop, and back onto the road. */
  readonly pull = new PullIn();
  back = false;

  /** The same for the cars, who keep to the road where the loop follows a path for bikes. */
  readonly drives: readonly [Route, Route];

  /** `height`: how high the ground is at a place. */
  constructor(route: Route, facts: RoadFacts, random: () => number = Math.random, height?: (e: number, n: number) => number) {
    const other = mirrored(route), L = route.length;
    if (route.data.beside?.length) facts = { ...facts, paths: pathsOf(route), road: roadOf(route, height) };
    this.routes = [route, other];
    this.roads = [new Traffic(route, facts, random), new Traffic(other, mirroredFacts(facts, L), random, facts.buses === false ? [] : mirroredLines(L))];
    this.drives = [facts.road ?? route, this.roads[1].road];
  }

  get route() { return this.routes[this.back ? 1 : 0]; }
  get traffic() { return this.roads[this.back ? 1 : 0]; }
  get drive() { return this.drives[this.back ? 1 : 0]; }
  /** The place on the loop as the map counts it. */
  onMap(s: number) { const r = this.routes[0]; return r.wrap(this.back ? r.length - s : s); }

  /** The usual way round, nobody on the road, the clock set. */
  clear(clock?: number) { this.back = false; this.turn.cancel(); this.pull.cancel(); for (const r of this.roads) r.clear(clock); }

  /** Turns round, now. A group rides on without them. */
  ask() {
    if (this.pull.phase === 'asked') this.pull.cancel();
    if (this.pull.busy || this.turn.busy) return;
    this.turn.ask();
    this.traffic.goodbye();
  }

  /** Moves the turn on; call it before the traffic. Returns true at the moment they ride the other way. */
  step(dt: number, session: Session): boolean {
    const { turn, traffic, pull } = this;
    pull.step(dt, session, traffic);
    traffic.visits = pull.busy && pull.phase !== 'out';
    if (pull.busy) { traffic.rider.aim = null; traffic.rider.fixed = pull.x; traffic.rider.veer = pull.drift; return false; }
    const over = turn.step(dt, session.speed, traffic.rider.x, () => traffic.roomToSwing());
    session.cap = turn.busy ? SLOW : null;
    session.sharp = turn.busy;
    traffic.swing = turn.busy ? { arc: turn.phase === 'arc', ahead: Math.max(0, session.speed ** 2 - SLOW ** 2) / (2 * BRAKES) } : null;
    session.heading = turn.angle;
    traffic.rider.aim = turn.phase === 'slow' && traffic.rider.x < 1 ? 1.25 : null;
    traffic.rider.fixed = turn.phase === 'arc' ? turn.x : null;
    if (!over) return false;
    const next = this.roads[this.back ? 0 : 1];
    traffic.rider.aim = traffic.rider.fixed = null;
    session.reverse(this.routes[this.back ? 0 : 1]);
    next.adopt(traffic, -turn.x);
    this.back = !this.back;
    next.guests?.again();
    return true;
  }
}
