/**
 * Everybody else on the loop: a few cars, city bus 15, trucks with logs on one country road, and some cyclists. No drawing here.
 *
 * Drivers keep right, slow down for bends and humps, wait behind a bike until there is room, and then pass it on the other
 * side of the road. They join and leave the loop only where the rider can't see it. Distances are metres along the loop,
 * counted on past the start line; x is metres right of the centre line, seen by the rider. Inside `flow` everything is
 * seen from the drivers' own seat instead: `at` grows the way they drive, `right` is metres to their right.
 */
import { Company, MOST_FRIENDS, type Companion } from './company';
import type { Cueing } from './cue';
import { shelter } from './draft';
import { ahead, HALT, joins, LINES, planned, RIDE_FROM, ROLL, SHORT, type Line } from './bus15';
import { within, Bunch, CYCLISTS, type Other, type Seen } from './bunch';
import { halfAt, isleAt, type Path } from './beside';
import { YARD, yardBack, type Yard } from './packs';
import { owned, type Guests, type Owned } from './owned';
import { GHOST_LINE, LINE, Passing, type Slow } from './passing';
import type { RiderParams } from './physics';
import type { Cyclist, Vehicle, Who } from './road-users';
import type { Route } from './route';

/** The rider comes first in every list of bikes, then the ghost. Where the rider is across the road is decided here, see `rider`. */
export interface Bike { s: number; v: number; x: number }

export interface Driven extends Vehicle, Owned {
  from: string | null;
  /** Speed this driver likes, as a share of the limit. */
  mood: number;
  passing: boolean;
  /** The last of the bikes it set out to pass. */
  past: number; /** Seconds it has stood behind others who stand as well. */ stuck: number; /** Rolls past people who stand at the edge. */ creeps: boolean;
  /** The claim of the rider's it waits for, or lets be because it was too close already: see passing.ts. */
  heard: number;
  waits: boolean;
  /** Buses only: the line, its departure, the next stop, and seconds left at this one. */
  line?: Line;
  start: number;
  stop: number;
  halt: number;
  /** Trucks only: seconds until the horn may sound again, and whether it has already while the cab went past the rider. */
  hush: number;
  beside: boolean;
}

/** The road near the rider, on its way from one map to another. */
export interface Passed {
  clock: number;
  x: number;
  speed: number;
  cars: Driven[];
  riders: Other[];
  /** Trucks and black BMWs that have come past in this ride, those of the `cars` that are among them by their name, and seconds on that road until the next truck. */
  came: { trucks: number; bmws: number };
  counted: string[];
  nextTruck: number;
}

/** What the drivers need to know about the loop. */
export interface RoadFacts {
  /** Middle of each speed hump. */
  humps: number[];
  /** [from, kind of centre line], see paving.ts. */
  centre: [number, number][];
  crossings: number[];
  /** Islands in the middle of the road: from, to, and their left and right edges, metres right of the centre line. */
  islands?: readonly (readonly [number, number, number, number])[];
  /** Metres from the centre line to both edges of the asphalt at every route point. */
  left?: number[];
  right?: number[];
  /** The loop ridden the other way. */
  mirrored?: boolean;
  /** [from, km/h], where the loop has signs of its own; without them it is the one in Valakampiai. */
  limits?: [number, number][];
  /** The bus stops where teams wait, for the usual way round and for the other one; without them the two in Valakampiai. */
  yards?: readonly [Yard, Yard];
  /** Whether bus 15 comes along. Only in Vilnius, and not on a phone. */
  buses?: boolean;
  /** From where to where trucks with logs come past, if they do. */
  trucks?: readonly [number, number];
  /** From where to where cars go the usual way round only: one carriageway of a wide road, a slip road, a roundabout. It may lead across the start. */
  oneWay?: readonly [number, number];
  /** Where the loop follows a path for bikes, and the way of the cars, who keep to the road beside it (see beside.ts). */
  paths?: readonly Path[];
  road?: Route;
  /** More such places, each within the road. */
  roundabouts?: readonly (readonly [number, number])[];
}

/** Most there can be at once, those included that belong to friends. Of its own a computer has five cars at most, one bus and one truck: with more of them, groups and buses only get in each other's way. */
export const CARS = 10, BUSES = 2, TRUCKS = 2;
const ROOM_FOR = { car: CARS, bus: BUSES, truck: TRUCKS } as const;
/** The black BMW: its share of the cars, how much faster than others it wants to go, how much harder it pulls away, m/s², by how much it comes past at first, m/s, and how many metres ahead of the rider its middle is when the driver floors it. */
export const DIESEL = { share: 1 / 8, hurry: 0.16, kick: 2.3, creep: 5, floors: 1.5 };
/** In one ride: how often a truck with logs comes past, and how often the black BMW does at most. */
export const RARE = { trucks: 1, bmws: 3 };
/** A bus at its stop lets everybody pass first who gets there within so many seconds. */
const STAYS = 4.5;
/** Seconds from the last bus that went the rider's way until another one sets out besides the timetable. */
const EXTRA = 600;
export { CYCLISTS };
const SIZE = { car: { len: 4.6, wide: 1.86 }, bus: { len: 12, wide: 2.55 }, truck: { len: 19.6, wide: 2.55 } } as const;
export const sizeOf = (c: Vehicle) => SIZE[c.kind];
/** Most cars on the loop at once, by direction. */
const TOWARDS = 3, ALONG = 2;
/** Only those guests count for that who are within so many metres of the rider. */
const AROUND = 1000;
/** Seconds that a rider who turns round leaves to a guest on the road, who can't be stopped from here. */
const LEAVES = 4.5;
/** Nobody sets out on a way that ends, for them, less than so many metres beyond the rider. */
const AFTER = 90;
/** Metres before a stretch that goes the other way only where nobody sets out any more who would have to follow the rider into it. */
const FOLLOW = 1200;
/** Between a car and the middle of a bike, side by side. */
const ROOM = 1.45;
/** The fastest a loaded truck goes, m/s, how it picks up speed on the way past somebody, m/s², and within how many seconds on its road it sets out. */
const LADEN = 22.8, HEAVY = 1.5, SETS_OUT: [number, number] = [15, 240];
/** 50 km/h between these two places, 30 km/h elsewhere. */
const FAST: [number, number] = [2548, 3204];
/** The bridge and its junction have several lanes, so nobody overtakes there. */
const BRIDGE: [number, number] = [2640, 2830];
/** Metres after the place where a path leaves the road until a bike is off it. */
const JOINT = 8;
const CLEAR_OF = 0.95, STEP = 1 / 30, GRIP = 2.1, EASE = 1.5, BRAKE = 2.2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Somebody on the road: half their length and width, and how hard they can brake. */
interface Around { o: Driven | Other; half: number; wide: number; hard: number }

export class Traffic {
  /** Cars and buses. */
  readonly cars: Driven[] = [];
  private readonly bunch: Bunch;
  /** Friends who ride along from their own computers. */
  readonly company = new Company();
  /** Looks after the cars and cyclists that belong to those computers. */
  guests: Guests | null = null;
  /** Time of day in seconds; the buses keep to it. */
  clock = RIDE_FROM;
  private served = new Set<string>();
  private retry = 0;
  /** Cyclists who have to hurry because a car behind them is being pushed along by the rider. */
  private rush = new Map<number, number>();
  /** Where the rider is, counted on without wrapping. */
  private me = 0;
  private speed = 0;
  private fresh = true;
  private left = 0;
  /** The rider's place across the road, and how they get past whoever is slower. */
  readonly rider = new Passing();
  readonly ghost = new Passing(GHOST_LINE);
  /** Share of the air resistance that those in front take off the rider just now. */
  draft = 0;
  /** Metres of approach until the next car comes the other way, and seconds until the next one from behind. */
  private nextTowards = 0;
  private nextAlong = 0;
  /** Seconds on that road until the next truck. */
  private nextTruck = 0;
  /** Trucks and black BMWs that have come past in this ride. */
  private came = { trucks: 0, bmws: 0 };
  private counted = new WeakSet<Driven>();
  /** Fastest sensible speed at each route point, driving with and against the lap. */
  private readonly pace: [Float32Array, Float32Array];
  private readonly solid: Uint8Array;
  /** The speed limit at every route point, m/s. */
  private readonly limits: Float32Array;
  /** That place, as this way round counts it, if the loop has one. */
  private readonly bridge: [number, number] | null;
  /** The way round that nobody drives where the traffic goes one way. */
  private readonly against: 1 | -1;
  /** The way of the cars. */
  readonly road: Route;
  /** Metres of asphalt left and right of the centre line for the cars. */
  private readonly wide: { left?: number[]; right?: number[] };

  constructor(private route: Route, private facts: RoadFacts, private random: () => number = Math.random, private lines: readonly Line[] = facts.buses === false ? [] : LINES) {
    const here = ([a, b]: [number, number]): [number, number] => (facts.mirrored ? [route.length - b, route.length - a] : [a, b]);
    const fast = here(FAST), own = facts.limits;
    this.bridge = own ? null : here(BRIDGE);
    this.against = facts.mirrored ? 1 : -1;
    this.road = facts.road ?? route;
    this.wide = { left: this.asphalt(facts.left), right: this.asphalt(facts.right) };
    this.limits = Float32Array.from({ length: route.count }, (_, i) => { const s = i * route.ds; return (own ? (own[own.findIndex(([from]) => from > s) - 1] ?? own.at(-1)!)[1] : s >= fast[0] && s < fast[1] ? 50 : 30) / 3.6; });
    const n = route.count, ds = route.ds, free = new Float32Array(n).fill(30);
    this.solid = new Uint8Array(n);
    const span = Math.round(8 / ds);
    for (let i = 0; i < n; i++) {
      // Bend over 16 m, from the turn between two straight pieces.
      const a = this.road.at((i - span) * ds), b = this.road.at((i + span) * ds), turn = Math.abs(Math.asin(clamp(a.dx * b.dn - a.dn * b.dx, -1, 1))) / (2 * span * ds);
      if (turn > 1e-4) free[i] = Math.min(30, Math.sqrt(GRIP / turn));
      if (turn > 1 / 70) for (let k = -10; k <= 10; k++) this.solid[route.wrapIndex(i + k)] = 1;
    }
    const mark = (from: number, to: number) => { for (let s = from; s <= to; s += ds) this.solid[this.index(s)] = 1; };
    for (const h of facts.humps) for (let d = -4; d <= 4; d += ds) { const i = this.index(h + d); free[i] = Math.min(free[i]!, 6.5); }
    for (const c of facts.crossings) mark(c - 15, c + 15);
    for (const [from, to] of facts.islands ?? []) mark(from - 30, to + 30);
    // Short gaps in the centre line announce a junction, and across the junction itself the line stops.
    facts.centre.forEach(([from, kind], i) => { const to = facts.centre[i + 1]?.[0] ?? route.length; if (kind === 1 || kind === 2 || (kind === 3 && to - from < 60)) mark(from, to); });
    if (this.bridge) mark(...this.bridge);
    // Nobody overtakes where bikes come from a path or turn off to it.
    for (const p of facts.paths ?? []) for (const at of [p.from, p.to]) mark(at - 160, at + 160);
    // Braking starts in time for whatever comes next.
    const brakingFor = (sign: 1 | -1) => {
      const v = free.slice();
      const point = (k: number) => (((sign * k) % n) + n) % n;
      for (let k = 2 * n; k > 0; k--) { const i = point(k), j = point(k + 1); v[i] = Math.min(v[i]!, Math.sqrt(v[j]! ** 2 + 2 * EASE * ds)); }
      return v;
    };
    this.pace = [brakingFor(1), brakingFor(-1)];
    this.bunch = new Bunch(route, random, (s) => this.unseen(s));
    const { right } = facts;
    const [there, back] = facts.yards ?? [YARD, yardBack(route.length)], yard = facts.mirrored ? back : there, { bay } = yard;
    this.bunch.packs.yard = yard;
    if (facts.islands?.length) { this.bunch.least = (s, dir) => this.least(s, dir); this.bunch.packs.least = (s) => this.least(s, 1); }
    if (facts.left && right) this.bunch.packs.keep = (s, dir) => within((dir > 0 ? right : facts.left!)[this.index(s)]!);
    if (right) this.bunch.packs.edge = (s) => {
      const q = route.wrap(s), k = bay ? bay.findIndex(([to]) => to > q) : 0;
      if (!bay || k < 1) return right[this.index(s)]!;
      const [a, from] = bay[k - 1]!, [b, to] = bay[k]!;
      return from + ((to - from) * (q - a)) / (b - a);
    };
  }

  get cyclists(): readonly Cyclist[] { return this.bunch.riders; }
  /** What the group the rider belongs to is doing, or null when they ride alone. */
  get training() { return this.bunch.packs.training(this.me); }
  /** How the rider tells the group that they are done at the front. */
  get cue(): Cueing { return this.bunch.packs.cue; }
  /** The training of the rider's group harder or easier by this share of it. */
  harder(by: number) { this.bunch.packs.harder(by); }
  /** The rider's FTP, and what they and their bike are like: that sets the pace of a training. */
  legs(ftp: number, rider: RiderParams) { Object.assign(this.bunch.packs, { ftp, legs: rider }); }
  set rideAs(who: Who) { this.bunch.packs.rideAs = who; }
  /** A group near enough to ride along with, or null. */
  get offer() { return this.bunch.packs.offer(this.me); }
  /** The rider wants to come along. False if nobody is there. */
  accept() { return this.bunch.packs.accept(this.me); }
  /** The teams at the bus stop once they are in sight, and the rider's choice among them. */
  get meeting() { return this.bunch.packs.meeting(this.me); }
  choose(team: number | null) { this.bunch.packs.choose(team); }
  /** Teams wait at the stop across the road, close by. */
  get opposite() { return this.bunch.loners.some((r) => r.x < -4.2 && Math.abs(r.s - this.me) < 170); }
  /** What has happened between the rider and a group since the last look. */
  tell() { return this.bunch.packs.tell(); }
  /** The rider takes a break beside the road: their group waits. */
  set pause(on: boolean) { this.bunch.packs.pause = on; }
  /** Does this one train with the rider? */
  mate(c: Cyclist) { return this.bunch.packs.joined(c as Other); }
  /**
   * Everybody as they are at this very moment, for the picture. The rules move them thirty times a second, but the rider and the
   * camera move with every picture: drawn from the rules alone, whoever rides beside the rider would jump back and forth.
   */
  get shown() {
    const { left } = this, now = <T extends Driven | Cyclist>(c: T): T => ({ ...c, s: c.s + c.dir * c.v * left, x: c.x + c.drift * left });
    let cyclists: Cyclist[] = [...this.company.riders, ...this.cyclists];
    // More than can be drawn: whoever is nearest.
    if (cyclists.length > CYCLISTS + MOST_FRIENDS) cyclists = cyclists.sort((a, b) => Math.abs(a.s - this.me) - Math.abs(b.s - this.me)).slice(0, CYCLISTS + MOST_FRIENDS);
    return { cars: this.cars.map(now), cyclists: cyclists.map(now) };
  }
  /** Where the rider and the ghost are across the road at this very moment. */
  get across() { return { rider: this.rider.fixed ?? this.rider.x + this.rider.drift * this.left, ghost: this.ghost.x + this.ghost.drift * this.left }; }
  /** The rider's place in the same count of metres as everybody else's. */
  get at() { return this.me; }
  /** The rider raises a palm, to everybody near or to one of them. Returns who saw it. */
  greet(slot: number | null = null) { return this.bunch.greet(this.me, slot); }

  // ---- a path for bikes beside the road
  /** Is that place on the path, for a bike, and on the road beside it for a car? There they have nothing to do with each other. */
  private aside(s: number) { const w = this.route.wrap(s); return !!this.facts.paths?.some((p) => w > p.from + JOINT && w < p.to - JOINT); }
  /** The cars that bikes have to do with. */
  private get met(): Driven[] { return this.facts.paths ? this.cars.filter((c) => !this.aside(c.s)) : this.cars; }
  private asphalt(edge?: number[]) {
    const { paths } = this.facts, { ds } = this.route;
    return paths && edge ? edge.map((v, i) => { const p = paths.find((q) => i * ds > q.from - 4 && i * ds < q.to + 4); return p ? halfAt(p, i * ds) : v; }) : edge;
  }
  /** Where a path leaves the road or comes back to it, a car stops for whoever crosses the road there, and lets those go first who join its lane: how fast it may go. */
  private gives(c: Driven, everyone: readonly Seen[]): number {
    let v = Infinity;
    const { len } = sizeOf(c);
    for (const p of this.facts.paths ?? []) for (const joint of [p.from, p.to]) {
      const at = this.close(joint, this.me), gap = (at - c.s) * c.dir - len / 2 - 5;
      if (gap < -1.5 || gap > 170) continue;
      for (const b of everyone) {
        const to = (at - b.s) * b.dir, joins = (joint === p.to) === b.dir > 0;
        if (to < -9 || to > 120 || (p.side * b.dir > 0 && !(joins && b.dir === c.dir)) || (b.v < 0.5 && to > 5)) continue;
        // By before they get there, or too late to stop.
        if ((gap + len + 14) / Math.max(c.v, 4) < (to - 7) / Math.max(b.v, 3) || c.v ** 2 / 12 > gap + 2) continue;
        v = Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, gap)));
      }
    }
    return v;
  }

  private index(s: number) { return this.route.wrapIndex(Math.floor(this.route.wrap(s) / this.route.ds)); }
  private limit(s: number) { return this.limits[this.index(s)]!; }
  /** What somebody in that mood drives there. On an open road nobody goes much beyond the limit. */
  private likes(s: number, mood: number) { const v = this.limit(s); return v > 17 ? Math.min(v * mood, v + 1.7) : v * mood; }
  private wish(c: Driven) { return Math.min(this.likes(c.s, c.mood), c.kind === 'truck' ? LADEN : Infinity, this.pace[c.dir > 0 ? 0 : 1][this.index(c.s)]! * (c.kind === 'car' ? 1 : 0.85), this.teases(c) ? this.speed + DIESEL.creep : Infinity); }
  /** The driver of the black BMW comes up beside the rider slowly and floors it only then. */
  private teases(c: Driven) { const gap = c.s - this.me; return !!c.diesel && c.dir > 0 && gap > -45 && gap < DIESEL.floors; }
  /** How far from the middle a car keeps that drives past an island or a lane for turning; 0 where there is none. */
  private isle(w: number) { const p = this.facts.paths?.find((q) => w > q.from && w < q.to), wide = p ? isleAt(p, w) : 0; return wide && wide + 0.2 + SIZE.car.wide / 2; }
  /** Middle of the lane, wider on the bridge; closer to the middle of the road where it is so narrow that a wheel would leave the asphalt, but never so close that two cars could not get past each other: there the outer wheels run along the very edge. */
  private lane(s: number, dir = 1) { const w = this.route.wrap(s), { left, right } = this.wide, half = Math.min(...[-50, -25, 0, 25, 50].map((d) => { const i = this.index(s + d); return Math.min(left?.[i] ?? 9, right?.[i] ?? 9); })); return Math.max(Math.min(1.58, Math.max(SIZE.car.wide / 2 + 0.12, half - SIZE.car.wide / 2 - 0.15)), this.isle(w)) + (this.bridge ? 0.3 * clamp(Math.min(w - this.bridge[0] - 40, this.bridge[1] - 15 - w) / 25, 0, 1) : 0) + this.beside(s, dir, 1.58, SIZE.car.wide / 2 + 0.3); }
  /** How near to the middle of the road a bike may come: as near as it likes, but for the islands. */
  private least(s: number, dir: number) { return this.beside(s, dir, 0, 0.6) || -Infinity; }
  /** How much farther out than `usual` whatever is so wide on its left side has to be, to keep clear of the islands in the road. They move over in good time. */
  private beside(s: number, dir: number, usual: number, wide: number) {
    let more = 0;
    for (const [from, to, left, right] of this.facts.islands ?? []) { const w = this.route.wrap(s), k = clamp(1.25 - Math.max(from - w, w - to, 0) / 32, 0, 1); more = Math.max(more, ((dir > 0 ? right : -left) + wide - usual) * k * k * (3 - 2 * k)); }
    return more;
  }

  /** Nobody at all; they come back by themselves. Used at every start, `clock` being the time of day. */
  clear(clock = RIDE_FROM) { this.cars.length = 0; this.bunch.clear(); this.company.clear(); this.draft = 0; this.fresh = true; this.left = 0; this.came = { trucks: 0, bmws: 0 }; this.clock = clock; this.offRoad = this.tame = false; this.swing = null; this.rider.reset(); this.ghost.reset(); }

  // ---- stopping by the roadside
  /** The rider is off the road: nobody has to mind them. */
  offRoad = false;
  /** Could the rider wheel the bike back onto the edge of the road now? */
  roomToJoin(): boolean {
    const near = (s: number, v: number, half: number) => { const gap = this.me - s; return gap > -half - 3 && gap < half + 5 + v * 4; };
    return !this.met.some((c) => c.dir > 0 && near(c.s, Math.max(c.v, c.halt > 0 ? 4 : 0), sizeOf(c).len / 2)) && !this.bunch.riders.some((r) => r.dir > 0 && r.x > 1.6 && r.x < 4.2 && r.v > 0.5 && near(r.s, r.v, 1));
  }

  // ---- pulling in at the bus stop
  /** Where the rider stops there: metres, counted like `at`, and metres right of the centre line. */
  get yard(): [number, number] { const { stand: [s, x] } = this.bunch.packs.yard; return [this.close(s, this.me), x]; }
  /** A place on the loop, counted like `at`. */
  placed(s: number) { return this.close(s, this.me); }
  /** The rider is on the way there or stands there: they brake for others, and whoever they have picked waits for them. */
  set visits(on: boolean) { this.tame = on; this.bunch.packs.stay = on; }
  private tame = false;
  /** Whoever goes the rider's way in front of them, `x` metres right of the centre line: metres up to them, and how fast they are. */
  before(x: number): { gap: number; v: number }[] {
    const cars = this.met.filter((c) => c.dir > 0).map((c) => ({ s: c.s, x: c.x, v: c.v, len: sizeOf(c).len, wide: sizeOf(c).wide })), bikes = this.bunch.packs.riders.map((r) => ({ s: r.s, x: r.x, v: r.v, len: 1.8, wide: 0.5 }));
    return [...cars, ...bikes].filter((o) => Math.abs(o.x - x) < o.wide / 2 + 0.5).map((o) => ({ gap: o.s - o.len / 2 - this.me - 0.9, v: o.v })).filter((o) => o.gap > -1 && o.gap < 60);
  }
  /** Could everybody roll down from the pavement now? */
  roomToLeave(): boolean {
    return this.roomToJoin() && !this.met.some((c) => { const half = sizeOf(c).len / 2, off = c.s - this.me; return c.dir > 0 && ((off < 0 && -off < half + 8 + Math.max(c.v, 12) * 6.5) || (c.kind === 'bus' && off > -half - 45 && off < half + 34 && (c.halt > 0 || c.signal > 0 || c.v < 5)) || (off > 0 && off < 30 && c.v < 3)); });
  }

  // ---- turning round
  /** The group rides on without the rider. */
  goodbye() { this.bunch.packs.goodbye(this.me); }
  /**
   * The rider turns round here and now and asks nobody: `arc` once the bike swings round, `ahead` metres it still needs to slow down before.
   * Whoever can still stop does so, see `yield`. The few who can't are by in a moment, and the rider waits for them with the swing, see `roomToSwing`.
   */
  swing: { arc: boolean; ahead: number } | null = null;
  /** Where the bike began to swing round. */
  private pivot = 0;
  private around(): Around[] {
    return [...this.met.map((o) => ({ o, half: sizeOf(o).len / 2, wide: sizeOf(o).wide / 2, hard: o.kind === 'car' ? 7.5 : 6 })),
      ...this.bunch.riders.filter((r) => Math.abs(r.x) < 4.2).map((o) => ({ o, half: 0.9, wide: 0.25, hard: 7 }))];
  }
  /** Metres until somebody has to stand still for the turn; null for those it doesn't concern, who are past or drive away. */
  private leaves({ o, half, wide }: Around): { gap: number; same: boolean } | null {
    const at = (this.swing?.arc ? this.pivot : this.me + (this.swing?.ahead ?? 0)), nose = o.s + o.dir * half;
    if (o.dir < 0) return o.s + half > this.me - 1.3 ? { gap: nose - at - 4.4, same: false } : null;
    if (nose > this.me + 0.5) return null;
    return { gap: at - 2 - nose, same: Math.abs(o.x - this.rider.x) < wide + 0.45 };
  }
  /** Too close and too fast to stop, or out on the other side already, on the way past the rider. */
  private late(b: Around, gap: number) { return b.o.v ** 2 / (2 * b.hard) > Math.max(0, gap) || (b.o.dir > 0 && 'kind' in b.o && b.o.x + b.wide < 1 && gap < 45); }
  /** Can the rider swing across the road now? */
  roomToSwing(): boolean {
    // Friends can't brake for the rider here. Whoever is beside them or close behind goes by first.
    if (this.company.riders.some((c) => c.dir > 0 && c.x < this.rider.x + 0.4 && c.s < this.me + 3.6 && c.s > this.me - 2 - Math.max(0, c.v - this.speed) * 1.5)) return false;
    return !this.around().some((b) => {
      const { o, half, wide } = b, to = this.leaves(b);
      // On the right, away from where the bike goes.
      if (o.x - wide > this.rider.x + 0.4) return false;
      if (o.s + half > this.me - 1.4 && o.s - half < this.me + 3.6) return true;
      // Nobody here can make a guest stop. Those right behind see the rider slow down.
      if (o.from && !to?.same) { const gap = o.dir < 0 ? o.s - half - this.me - 3.6 : this.me - 2 - o.s - half; return o.v > 0.3 && gap > 0 && gap / o.v < LEAVES; }
      if (!to) return false;
      // Right behind and much faster still: it needs the lane to slow down in.
      if (to.same) return o.v > this.speed + 1 && o.v ** 2 / (2 * b.hard) > to.gap + 1.5;
      return (o.v > 0.3 || o.dir > 0) && this.late(b, to.gap);
    });
  }
  /** After everybody has moved by the usual rules in one step: those who stop for the rider's turn, with `was` how fast and where they were before. */
  private yield(dt: number, was: Map<object, { s: number; v: number; x: number }>) {
    const stopped: Around[] = [];
    // Whoever is out there beside them doesn't cut back in before they are past.
    for (const c of this.cars) { const old = was.get(c), { len, wide } = sizeOf(c); if (old && !c.from && c.dir > 0 && old.x + wide / 2 < 1 && c.x > old.x && c.s - len / 2 < this.me + 2 && c.s + len / 2 > this.me - 45) { c.x = old.x; c.drift = 0; } }
    for (const { b, to } of this.around().map((b) => ({ b, to: this.leaves(b) })).filter((q) => q.to).sort((p, q) => p.to!.gap - q.to!.gap)) {
      const { o, half, hard } = b, old = was.get(o), arc = this.swing!.arc;
      if (!old || o.from) continue;
      if (!to!.same && this.late(b, to!.gap)) {
        // Out on the other side already: past the rider quickly, unless somebody is in front.
        if ('kind' in o && o.dir > 0 && !this.cars.some((c) => c !== o && c.dir > 0 && c.s > o.s && c.s - o.s < 35)) { o.v = Math.max(o.v, Math.min(12, old.v + 3.4 * dt)); o.s = old.s + o.v * dt; }
        continue;
      }
      // Behind the rider they brake as the rider does; the others stop with a little room to spare if they can.
      let v = to!.same && !arc ? Math.sqrt(this.speed ** 2 + 1.8 * hard * Math.max(0, this.me - 1.5 - o.s - half)) : Math.sqrt(1.4 * hard * Math.max(0, to!.gap - (o.dir < 0 ? 3 : 0)));
      for (const p of stopped) if (p.o.dir === o.dir && Math.abs(p.o.x - o.x) < p.wide + b.wide + 0.1) v = Math.min(v, Math.sqrt(p.o.v ** 2 + 1.8 * hard * Math.max(0, (p.o.s - o.s) * o.dir - half - p.half - 0.4)));
      stopped.push(b);
      if (v >= o.v) continue;
      o.v = Math.max(0, v, old.v - hard * dt);
      o.s = old.s + o.dir * o.v * dt;
      if ('braking' in o) o.braking = true;
    }
  }
  /** The rider has turned round at `x`: everybody from the road as it was seen before comes along, seen the other way. */
  adopt(o: Traffic, x: number) {
    this.clear(o.clock);
    this.fresh = false;
    this.me = this.route.wrap(this.route.length - o.route.wrap(o.me));
    this.speed = o.speed;
    const flip = <T extends Driven | Other>(c: T): T => Object.assign(c, { s: this.me - (c.s - o.me), x: -c.x, dir: -c.dir as 1 | -1, drift: -c.drift, goal: this.me - (c.goal - o.me), across: -c.across, slide: -c.slide });
    for (const c of o.cars) this.cars.push(Object.assign(flip(c), { heard: 0, waits: false }, c.line && { line: this.lines[o.lines.indexOf(c.line)]! }));
    this.served = new Set(o.served);
    this.came = { ...o.came }; this.counted = o.counted;
    this.nextBus = o.nextBus;
    this.bunch.adopt(o.bunch, o.me, flip, o.viewers());
    this.nextTowards = 150 + this.random() * 500;
    this.nextAlong = 40 + this.random() * 80;
    this.nextTruck = o.nextTruck;
    this.rider.x = x;
    o.clear(o.clock);
  }

  /** What another map needs to go on with this road at the same moment: who is near the rider, by their distance from them. Those more than `ahead` metres ahead have gone the other way. */
  handed(ahead: number): Passed {
    const near = (off: number) => off < ahead && off > -800, cars = this.cars.filter((c) => c.kind !== 'bus' && near(c.s - this.me));
    return {
      clock: this.clock, x: this.rider.x, speed: this.speed, cars: cars.map((c) => ({ ...c, s: c.s - this.me, past: -1 })), riders: this.bunch.handed(this.me, near),
      came: { ...this.came }, counted: cars.filter((c) => this.counted.has(c)).map((c) => c.id), nextTruck: this.nextTruck,
    };
  }
  /** Can everybody whom the rider sees go along? A bus can't, and neither can a group. */
  get allCome() { return [...this.cars.filter((c) => c.kind === 'bus'), ...this.bunch.bound].every((c) => this.unseen(c.s)); }
  /** Goes on with it from there: the rider is at `s`. */
  receive({ clock, x, speed, cars, riders, came, counted, nextTruck }: Passed, s: number) {
    this.clear(clock);
    Object.assign(this, { fresh: false, me: s, speed, came: { ...came } });
    for (const c of cars) {
      if (this.cars.some((o) => o.kind === c.kind && o.slot === c.slot) || c.slot >= ROOM_FOR[c.kind]) continue;
      const here = { ...c, s: c.s + s, heard: 0, waits: false };
      this.cars.push(here);
      if (counted.includes(c.id)) this.counted.add(here);
    }
    this.bunch.receive(riders, s);
    this.nextTowards = 150 + this.random() * 500;
    this.nextAlong = 40 + this.random() * 80;
    if (this.facts.trucks) this.nextTruck = nextTruck;
    this.nextBus = clock + 90 + 150 * this.random();
    this.rider.x = x;
  }

  /** True if trees and bends hide the loop at `b` from someone at `a`. */
  hidden(a: number, b: number, clear = 14): boolean {
    const p = this.route.at(a), q = this.route.at(b), l = Math.hypot(q.x - p.x, q.n - p.n) || 1, ux = (q.x - p.x) / l, un = (q.n - p.n) / l;
    if (this.aside(a) || this.aside(b)) clear += 14; // the cars are that far beside the path
    const steps = Math.ceil(Math.abs(b - a) / 15);
    for (let i = 1; i < steps; i++) { const m = this.route.at(a + ((b - a) * i) / steps); if (Math.abs((m.x - p.x) * un - (m.n - p.n) * ux) > clear) return true; }
    return false;
  }
  /** The rider and the friends on the road, all of whom look at the same cars. */
  private viewers(): number[] { return [this.me, ...this.company.riders.map((c) => c.s)]; }
  /** Can nobody see that place? */
  private unseen(s: number) { return this.viewers().every((me) => { const d = Math.abs(s - me); return d > 800 || (d > 60 && this.hidden(me, s)); }); }

  /** `s` is where the rider is; `bikes` are the rider and the ghost. `alone`: nobody rides, so nobody is overtaken. `friends`: those who ride along from elsewhere. */
  update(dt: number, s: number, speed: number, bikes: readonly Bike[], alone = false, friends: readonly Companion[] = []) {
    const step = this.close(s, this.me) - this.me;
    if (this.fresh || Math.abs(step) > 40 + speed * dt) {
      this.cars.length = 0;
      this.left = 0;
      this.me = this.route.wrap(s);
      this.fresh = false;
      this.nextTowards = 60 + this.random() * 250;
      this.nextAlong = 25 + this.random() * 60;
      if (this.facts.trucks) this.nextTruck = this.setsOut();
      this.bunch.clear();
      this.served.clear();
      this.rider.reset(); this.ghost.reset();
      this.retry = 0;
      this.nextBus = this.clock + 90 + 150 * this.random();
      this.guests?.again();
      this.placeBuses(alone);
    } else this.me += step;
    this.speed = speed;
    if (!this.swing?.arc) this.pivot = this.me;
    const here: Seen[] = bikes.map((b, id) => ({ ...b, id, dir: 1, blind: id > 0 || !this.tame, s: this.close(b.s, this.me) }));
    this.left = Math.min(this.left + dt, 1);
    const me = this.me, from = here.map((b) => b.s);
    this.company.set(friends, (q) => this.close(q, me));
    while (this.left >= STEP) {
      this.left -= STEP;
      // The rules see the rider where they were at the end of this step, not where they are by now.
      this.me = me - speed * this.left;
      here.forEach((b, i) => { b.s = from[i]! - b.v * this.left; });
      this.company.at(this.left);
      this.clock += STEP;
      const was = this.swing && new Map(this.around().map(({ o }) => [o as object, { s: o.s, v: o.v, x: o.x }]));
      this.steer(STEP, here);
      this.bunch.packs.draft = this.draft;
      this.bunch.move(STEP, this.me, here[0] ?? null, this.met, sizeOf, this.rush, this.rider, this.company.riders.filter((c) => c.dir > 0 && c.x < 4.2));
      // Beside the lane, on the wide part by the stop, only buses mind the rider. Whoever rolls back onto the road is seen in time.
      const x = this.rider.fixed ?? 0, off = this.offRoad || x > 6.9, aside = off || x > (this.tame ? 3.6 : 5.2), all = [...(aside ? here.slice(1) : here), ...this.company.seen(), ...this.bunch.seen()];
      this.push(all);
      for (const d of [1, -1] as const) this.flow(d, STEP, all, aside && !off ? here[0] : undefined);
      if (was) this.yield(STEP, was);
      this.guests?.roll(STEP);
      // Whoever only looks around near friends who ride sees what is on their road, and brings nobody.
      this.quiet = alone && this.company.riders.some((c) => Math.abs(c.s - this.me) < 1500);
      this.come(STEP, speed, all, alone);
      this.bunch.come(STEP, this.me, speed, this.met, here, this.viewers(), this.quiet);
    }
    this.me = me;
    this.company.at(this.left);
  }

  /** The same place on the loop as `v`, but counted so that it lies closest to `to`. */
  private close(v: number, to: number) { return this.route.close(v, to); }
  private count(dir: number) { return this.cars.reduce((a, c) => a + (c.kind === 'car' && c.dir === dir && (!c.from || Math.abs(c.s - this.me) < AROUND) ? 1 : 0), 0); }
  private quiet = false;
  /** Is there a place among the drawn ones? */
  slotFor(kind: Vehicle['kind']) { return Array.from({ length: ROOM_FOR[kind] }, (_, i) => i).find((i) => !this.cars.some((c) => c.kind === kind && c.slot === i)); }
  /** A guest has just turned up. It will do for a while, just as if it had come from here. */
  welcome(c: Driven) {
    const ahead = (c.s - this.me) * c.dir;
    if (Math.abs(ahead) > AROUND || ahead > 0) return;
    if (c.kind === 'truck') this.nextTruck = Math.max(this.nextTruck, this.setsOut());
    else if (c.kind === 'car' && c.dir < 0) this.nextTowards = Math.max(this.nextTowards, 1000 + this.random() * 1400);
    else if (c.kind === 'car') this.nextAlong = Math.max(this.nextAlong, 80 + this.random() * 130);
  }
  /** A car for a guest to be. `line`: which of the bus lines, or -1. Undefined if there is no such bus on this road. */
  guest(kind: Vehicle['kind'], slot: number, line: number): Driven | undefined {
    const c = this.vehicle(kind, slot, 1, this.me, 1);
    if (kind !== 'bus') return c;
    const its = this.lines[line];
    return its && Object.assign(c, { line: its, sign: its.sign });
  }
  lineOf(c: Driven) { return c.line ? this.lines.indexOf(c.line) : -1; }
  /** This computer drives it from now on. */
  inherit(c: Driven) { Object.assign(c, { from: null, hand: c.hand + 1, lost: 0, passing: false, past: -1, stuck: 0, creeps: false, heard: 0, waits: false, hush: 0, beside: false }); if (c.line) this.served.add(`${c.sign} ${c.start}`); }
  /** The others on bikes, for whoever looks after the guests. */
  get riders() { return this.bunch; }
  /** Seconds that the picture is ahead of the rules. */
  get ahead() { return this.left; }
  get length() { return this.route.length; }

  /** Lets cars and buses join and leave out of sight. */
  private come(dt: number, speed: number, bikes: Seen[], alone: boolean) {
    // A guest goes when its own computer lets it go. What belongs to this one stays for as long as any of the friends might see it.
    const seers = this.viewers();
    for (let i = this.cars.length; i--;) {
      const c = this.cars[i]!, off = (c.s - this.me) * c.dir;
      this.note(c, off);
      if (c.from) continue;
      if (c.kind === 'bus') {
        // A bus runs its whole line, seen or not, and turns off the loop at the end of it.
        c.s = this.close(c.s, this.me);
        if (this.over(c) && Math.abs(off) > 40 && this.unseen(c.s)) this.cars.splice(i, 1);
      } else if (!this.route.has(c.s) || seers.every((me) => { const by = (c.s - me) * c.dir; return Math.abs(by) > 1500 || (by > 100 && (by > 800 || this.hidden(me, c.s))); }) || (c.dir === this.against && (off > 40 ? this.oneWay(c.s, 0) : c.dir > 0 && off < -15 && this.oneWay(c.s, 60)))) this.cars.splice(i, 1); // past the rider, or hopelessly far away, or turned off where the road goes the other way only
    }
    this.nextTowards -= (Math.max(speed, 4) + 11) * dt;
    this.nextAlong -= dt;
    if (this.quiet) return;
    if (this.nextTowards <= 0) this.nextTowards = this.count(-1) < TOWARDS && !this.cars.some((c) => c.passing) && this.join(-1, bikes) ? 1000 + this.random() * 1400 : 40;
    if (!alone && this.nextAlong <= 0) this.nextAlong = this.count(1) < ALONG && !this.cars.some((c) => c.passing && c.dir < 0) && this.join(1, bikes) ? 80 + this.random() * 130 : 6;
    if (this.facts.trucks && !alone) this.sendTruck(dt, speed, bikes, this.facts.trucks);
    this.retry -= dt;
    if (this.retry <= 0) { this.retry = 1; this.sendBuses(bikes, alone); }
  }

  /** Counts the trucks and black BMWs that come past the rider, a friend's as well: everybody looks at the same road. */
  private note(c: Driven, off: number) {
    if ((c.kind !== 'truck' && !c.diesel) || off < 0 || off > 60 || this.counted.has(c)) return;
    this.counted.add(c);
    if (c.kind === 'truck') this.came.trucks++;
    else this.came.bmws++;
  }
  private setsOut() { return SETS_OUT[0] + this.random() * (SETS_OUT[1] - SETS_OUT[0]); }

  /** On that road a truck with logs comes up from behind once in a ride, early enough to be past before the road ends. */
  private sendTruck(dt: number, speed: number, bikes: Seen[], [from, to]: readonly [number, number]) {
    const s = this.route.wrap(this.me);
    if (this.came.trucks >= RARE.trucks || s < from || s > to - 900 || speed < 3 || this.offRoad || this.cars.some((c) => c.kind === 'truck' || (c.dir < 0 && c.passing))) return;
    this.nextTruck -= dt;
    if (this.nextTruck > 0) return;
    this.nextTruck = 3;
    for (let back = 130; back < 1000; back += 30) {
      const at = this.me - back;
      if (!this.route.has(at) || !this.unseen(at) || this.occupied(at, 60, 60, bikes)) continue;
      this.cars.push(this.vehicle('truck', 0, 1, at, 1));
      this.nextTruck = this.setsOut(); // for another one, in case this one never gets past
      return;
    }
  }
  /** Its driver has no patience: the horn sounds on the way up to the rider, again beside them, and over and over while there is no room to pass. */
  private hoot(c: Driven, dt: number, nose: number) {
    const gap = this.me - nose, blow = () => { c.horns++; c.hush = 2.8 + Math.min(9, 1.3 * c.horns) * (0.7 + 0.6 * this.random()); };
    c.hush -= dt;
    if (this.offRoad || this.speed < 1) return;
    if (gap > 0) { c.beside = false; if (c.hush <= 0 && gap < Math.max(36, (c.v - this.speed) * 4.6)) blow(); }
    else if (!c.beside) { c.beside = true; if (gap > -2) blow(); }
  }

  private join(dir: 1 | -1, bikes: Seen[]): boolean {
    const slot = this.slotFor('car');
    if (slot === undefined) return false;
    for (let k = 0; k < 8; k++) {
      const s = this.me - dir * (150 + this.random() * 700);
      if (dir === this.against && this.oneWay(s, dir * (Math.abs(this.me - s) + (dir > 0 ? FOLLOW : AFTER)))) continue;
      if (!this.route.has(s) || !this.unseen(s) || this.occupied(s, 70, 60, bikes)) continue;
      const c = this.vehicle('car', slot, dir, s, 1.12 + this.random() * 0.24);
      // Told by its looks, so that nobody else on the road drives any differently for it.
      if (c.look < DIESEL.share && this.came.bmws < RARE.bmws && !this.cars.some((o) => o.diesel)) { c.diesel = true; c.mood += DIESEL.hurry; }
      this.cars.push(c);
      return true;
    }
    return false;
  }
  /** Does the traffic go one way somewhere between here and so many metres on? */
  private oneWay(s: number, on: number) {
    const { facts: { oneWay, roundabouts }, route: { length: L, open } } = this;
    if (roundabouts?.some(([from, to]) => Math.min(s, s + on) < to && Math.max(s, s + on) >= from)) return true;
    if (!oneWay) return false;
    if (open) return Math.min(s, s + on) < oneWay[1] && Math.max(s, s + on) >= oneWay[0];
    const [from, to] = oneWay, start = this.route.wrap(Math.min(s, s + on) - from), long = (to - from + L) % L;
    return start < long || start + Math.abs(on) > L;
  }
  private occupied(s: number, cars: number, room: number, bikes: readonly Seen[]) { return this.cars.some((c) => Math.abs(c.s - s) < cars + sizeOf(c).len / 2) || bikes.some((b) => Math.abs(b.s - s) < room); }
  private vehicle(kind: Vehicle['kind'], slot: number, dir: 1 | -1, s: number, mood: number): Driven {
    const c: Driven = { ...owned(), kind, slot, dir, s, x: dir * this.lane(s, dir), v: 0, drift: 0, mood, passing: false, past: -1, stuck: 0, creeps: false, heard: 0, waits: false, braking: false, look: this.random(), doors: 0, signal: 0, horns: 0, sign: '', start: 0, stop: 0, halt: 0, hush: 0, beside: false };
    c.v = this.wish(c);
    return c;
  }

  // ---- bus 15
  /** Has it reached the end of its line? */
  private over(c: Driven) { return c.stop >= c.line!.stops.length && ahead(this.route.wrap(c.s), c.line!.to, c.dir, this.route.length) > this.route.length / 2; }
  private bus(line: Line, start: number, s: number, stop: number): boolean {
    if (this.cars.some((c) => c.kind === 'bus')) return false;
    const c = this.vehicle('bus', 0, line.dir, this.close(s, this.me), 1.16);
    // The timetable is the same for everybody. So is the name, and friends who both send the same bus at the same moment have only one of them.
    const id = `bus${this.lines.indexOf(line)}t${Math.round((start + 20_000) * 60).toString(36)}`;
    Object.assign(c, { id, party: id, line, start, stop, sign: line.sign });
    c.v = Math.min(c.v, Math.sqrt(2 * Math.max(0.1, this.toStop(c))));
    this.cars.push(c);
    this.served.add(`${line.sign} ${start}`);
    return true;
  }
  /** Puts every bus that is on its way where the timetable wants it. Only when the picture starts anew. */
  private placeBuses(alone: boolean) {
    for (const line of this.lines) for (const start of line.times) {
      const p = alone && line.dir > 0 ? null : planned(line, start, this.clock, this.route.length);
      if (!p || Math.abs(this.close(p.s, this.me) - this.me) < 30 || !this.bus(line, start, p.s, p.stop)) continue;
      const c = this.cars.at(-1)!;
      if (p.halted) Object.assign(c, { v: 0, halt: HALT, doors: 1, x: c.dir * this.kerb(c, c.s) });
    }
  }
  /** Sends off whichever bus is due, from the nearest place before its junction that is out of sight. If the rider looks that way for long, it turns up later, further along its line. */
  private sendBuses(bikes: Seen[], alone: boolean) {
    for (const line of this.lines) for (const start of line.times) {
      const late = this.clock - joins(line, start, this.route.length);
      if (late < 0 || (alone && line.dir > 0) || this.served.has(`${line.sign} ${start}`)) continue;
      const send = (at: number, stop: number) => { const s = this.close(at, this.me); return this.unseen(s) && !this.occupied(s, 70, 60, bikes) && this.bus(line, start, s, stop); };
      let sent = false;
      for (let back = 0; back < 900 && late < 150 && !sent; back += 30) sent = send(line.from - line.dir * back, 0);
      const p = sent ? null : planned(line, start, this.clock, this.route.length);
      if (p && !p.halted) send(p.s, p.stop);
    }
    if (!alone) this.extraBus(bikes);
  }
  /**
   * The real line has one bus an hour each way, so most rides would never catch one. When the rider hasn't had one in front
   * for a while, another sets out: just ahead, where a bend or the trees hide it.
   */
  private extraBus(bikes: Seen[]) {
    if (this.cars.some((c) => c.kind === 'bus')) { if (this.cars.some((c) => c.kind === 'bus' && c.dir > 0)) this.nextBus = this.clock + EXTRA * (0.8 + 0.5 * this.random()); return; }
    if (this.clock < this.nextBus || this.speed < 5) return;
    const L = this.route.length;
    for (const line of this.lines) {
      if (line.dir < 0 || line.times.some((t) => { const wait = joins(line, t, L) - this.clock; return wait > 0 && wait < 600; })) continue;
      for (let d = 60; d < 600; d += 20) {
        const s = this.me + d, on = ahead(line.from, this.route.wrap(s), 1, L);
        // It should stay on the loop long enough to be caught.
        if (on > ahead(line.from, line.to, 1, L) - 1200 || !this.unseen(s) || this.occupied(s, 70, 60, bikes)) continue;
        const stop = line.stops.findIndex(([at]) => ahead(line.from, at, 1, L) > on + SHORT + 25), next = line.stops[stop];
        if (next && this.bus(line, (this.clock + (ahead(line.from, next[0], 1, L) - on) / ROLL) / 60 - next[1], s, stop)) return;
      }
    }
  }
  private nextBus = Infinity;
  /** Metres right of the centre line, seen by the driver, where a bus stands at its stop: by the kerb, also where the road widens for it. */
  private kerb(c: Driven, s: number) {
    const edge = c.dir > 0 ? this.wide.right : this.wide.left, half = SIZE.bus.wide / 2 + 0.3;
    if (!edge) return this.lane(s, c.dir) + 0.1;
    let room = Infinity;
    for (let k = -7; k <= 7; k += 2) room = Math.min(room, edge[this.index(s + k)]!);
    return Math.max(Math.min(this.lane(s, c.dir) + 0.1, room - half + 0.17), room - half);
  }

  // ---- the rider among them
  /** The stops ahead, and whatever is slower than they are, decide where the rider and the ghost ride. */
  private steer(dt: number, bikes: Seen[]) {
    const [me, ghost] = bikes, { company } = this;
    company.move(dt, me?.s ?? null, (who, c) => this.slower(who, c), this.bunch.riders.filter((r) => r.dir > 0 && r.x < 4).map((r) => ({ s: r.s + r.v * dt, x: r.x, v: r.v })));
    if (me) {
      // The rider has moved on already in this step, the others come after. Friends are where they are at the end of it, too.
      const mates = [...company.riders.filter((c) => c.dir > 0 && Math.abs(c.s - me.s) < 25).map((c) => ({ s: c.s, x: c.x, v: c.v, own: false, gone: false })),
        ...this.bunch.riders.filter((r) => r.dir > 0 && r.x < 4 && Math.abs(r.s - me.s) < 25).map((r) => ({ s: r.s + r.v * dt, x: r.x, v: r.v, own: this.bunch.packs.joined(r), gone: this.bunch.packs.leaving(r) }))], group = this.bunch.packs.together(me.s);
      this.rider.seat = this.bunch.packs.seat(me.s);
      this.rider.edge = this.bunch.packs.keep(me.s + me.v, 1);
      this.rider.least = this.least(me.s, 1);
      this.rider.wall = Math.max(-Infinity, ...this.met.filter((c) => c.dir > 0 && c.x < me.x && Math.abs(c.s - me.s) < sizeOf(c).len / 2 + 1.8 + Math.max(0, me.s > c.s ? c.v - me.v : me.v - c.v) * 0.8).map((c) => c.x + sizeOf(c).wide / 2 + 0.9));
      this.rider.step(dt, me.s, me.v, this.slower(this.rider, me, group[1]), mates, (to) => this.free(to), this.met.some((c) => this.squeezed(c)), ...group);
      me.x = this.rider.x;
      this.draft += (shelter(me, mates, this.met.filter((c) => c.dir > 0 && c.s > me.s && c.s < me.s + 50).map((c) => ({ s: c.s, x: c.x, v: c.v, ...sizeOf(c) }))) - this.draft) * Math.min(1, dt * 1.6);
    }
    if (!ghost) return;
    // Nobody waits for a ghost.
    this.ghost.edge = this.bunch.packs.keep(ghost.s + ghost.v, 1);
    this.ghost.step(dt, ghost.s, ghost.v, this.slower(this.ghost, ghost), [], () => true);
    ghost.x = this.ghost.x;
  }
  /** A bus that stands or soon will, or one that is slower than the bike, and the cars held up behind it. */
  private slower(who: Passing, { s: me, v }: { s: number; v: number }, tail = me): Slow[] {
    const out: Slow[] = [], half = SIZE.bus.len / 2, known = (c: Vehicle) => who.row.some((q) => q.c === c);
    for (const c of this.cars) {
      if (c.dir < 0 || c.kind !== 'bus' || c.s + half < tail - 3 || c.s - half > me + 190) continue;
      const left = Math.max(0, this.toStop(c)), stops = c.halt > 0 || left < 170, rear = c.s - half, eta = (rear + left - me - 0.9) / Math.max(v, 1);
      // Gone again before the rider gets there? It stays for anybody who is that near.
      const gone = c.halt > 0 ? Math.max(c.halt + 1.5, STAYS) : left / 6 + HALT;
      const wide = SIZE.bus.wide / 2, aside = (x: number) => x - wide > LINE + CLEAR_OF, bay = stops && aside(this.kerb(c, c.s + left));
      // Out of the way in its bay, or passing somebody itself.
      if (aside(c.x) || ((c.passing || c.x < (stops ? 0 : 1.2)) && !known(c))) continue;
      if (stops && !bay && eta < gone) out.push({ c, rear, front: c.s + half, side: (eta < 2.5 ? Math.min(c.x, this.kerb(c, c.s)) : this.kerb(c, c.s + left)) - wide, v: c.v, halts: left });
      else if (known(c) ? (v > 1.5 || rear < me + 1) : rear < me + 34 + 9 * (v - Math.min(c.v, this.wish(c))) && v > 3 && v - Math.min(c.v, this.wish(c)) > 0.6) out.push({ c, rear, front: c.s + half, side: c.x - wide, v: Math.min(c.v, this.wish(c)), halts: null });
    }
    const bus = out[0];
    if (bus) for (const c of this.cars) {
      const z = SIZE.car.len / 2;
      if (c.dir > 0 && c.kind === 'car' && !c.passing && c.s + z > me - 3 && c.s < bus.c.s) out.push({ c, rear: c.s - z, front: c.s + z, side: c.x - SIZE.car.wide / 2, v: c.v, halts: bus.halts === null ? null : Math.max(0, bus.rear + bus.halts - 4 - c.s - z) });
    }
    // Cyclists who wait behind the bus as well, unless they come along.
    if (bus) for (const r of this.bunch.riders) if (r.dir > 0 && r.x > 0.7 && r.x < 4 && r.s > me && r.s < bus.c.s && r.v < v - 1.5 && !this.bunch.packs.joined(r)) out.push({ c: r, rear: r.s - 0.9, front: r.s + 0.9, side: r.x - 0.25, v: r.v, halts: bus.halts === null ? null : Math.max(0, bus.rear + bus.halts - 3 - r.s) });
    return out.sort((a, b) => a.rear - b.rear);
  }
  /** Nobody will be beside the rider on the other side of the road from here to `to`? */
  private free(to: number) {
    // Somebody on a bike who passes them just then.
    if ([...this.company.riders, ...this.bunch.riders].some((r) => r.dir > 0 && r.x < this.rider.x - 0.4 && r.s > this.me - 4 - Math.max(0, r.v - this.speed) * 3 && r.s < this.me + 6)) return false;
    return this.met.every((o) => {
      const half = sizeOf(o).len / 2;
      if (o.dir > 0) return !o.passing || o.s - half > to || o.s + half < this.me - 30;
      const gap = o.s - half - this.me;
      return gap + 2 * half < 0 || o.waits || gap > to - this.me + 60 || gap / (this.speed + o.v) < 0.5;
    });
  }

  /** The rider and the ghost never brake, so whoever is in front of them has to be quick enough. */
  private push(bikes: Seen[]) {
    this.floor.clear();
    this.rush.clear();
    const pushers = bikes.filter((b) => b.blind && !(this.aside(b.s) && this.aside(b.s + 40))).map((b) => ({ s: b.s, v: b.v, rider: b.id === 0, goes: b.id === 1 ? this.ghost : this.company.passing(b.id), keep: 15 })), first = pushers.find((p) => p.rider), nose = first && this.bunch.packs.together(first.s)[0];
    // Whoever rides in front of the rider in the same group needs the same room.
    if (first && nose! > first.s + 1) pushers.push({ ...first, s: nose! });
    const line: { s: number; car?: Driven; bike?: Seen }[] = [...this.met.filter((c) => c.dir > 0).map((car) => ({ s: car.s, car })), ...bikes.filter((b) => b.dir > 0 && !b.blind).map((bike) => ({ s: bike.s, bike }))].sort((a, b) => a.s - b.s);
    const cars: { s: number; v: number; keep: number; rider: boolean }[] = [];
    // The hindmost first.
    for (const { car: c, bike } of line) {
      if (bike) {
        // Bikes pass each other within the lane, but a car that has to hurry can't.
        let least = 0, rider = false;
        for (const p of cars) { const gap = bike.s - 0.9 - p.s; if (gap > -1 && gap < 70) { const v = Math.max(gap < 30 ? p.v + (p.keep - gap) * 0.3 : 0, p.v - Math.sqrt(1.8 * Math.max(0, gap - p.keep))); if (v > 0) { least = Math.max(least, v); rider ||= p.rider; } } }
        if (least > 0 && least > bike.v - 0.5) {
          least = Math.min(17, least);
          this.rush.set(bike.id, least);
          // Those in front of a hurrying bike hurry as well.
          cars.push({ s: bike.s + 0.9, v: Math.max(bike.v, least), keep: 5, rider });
          pushers.push({ s: bike.s + 0.9, v: Math.max(bike.v, least), keep: 7, rider, goes: undefined });
        }
        continue;
      }
      // The rider goes round these.
      if (this.rider.claim && this.rider.row.some((q) => q.c === c)) continue;
      const { len, wide } = sizeOf(c!), half = len / 2;
      // Neither do those out of the way in a bay have to hurry.
      if (c!.x - wide / 2 > GHOST_LINE + 0.6) continue;
      let least = 0, rider = false;
      for (const p of pushers) { if (p.goes?.claim && p.goes.row.some((q) => q.c === c)) continue; const gap = c!.s - half - p.s, v = gap < p.keep + 11 ? p.v + (p.keep - gap) * 0.3 : p.v - Math.sqrt(3.2 * (gap - p.keep)); if (gap > -half && gap < 90 && v > 0) { least = Math.max(least, v); rider ||= p.rider; } }
      // One that is already out beside a slower bike can hurry on as well.
      if (least > 0 && (!c!.passing || (rider && c!.x < 0.35))) {
        this.floor.set(c!, { v: least, rider });
        pushers.push({ s: c!.s + half, v: Math.max(c!.v, least), rider, goes: undefined, keep: 15 });
        cars.push({ s: c!.s + half, v: Math.max(c!.v, least), keep: 12, rider });
      }
      // Whoever drives ahead of an overtaking car makes room for it to come back in.
      if (c!.passing) pushers.push({ s: c!.s + half + 10, v: c!.v, rider: false, goes: undefined, keep: 15 });
    }
  }
  private floor = new Map<Driven, { v: number; rider: boolean }>();

  /** Everybody who drives in direction `d`. */
  private flow(d: 1 | -1, dt: number, all: Seen[], beside?: Seen) {
    const everyone = this.facts.paths ? all.filter((b) => !this.aside(b.s)) : all;
    const at = (o: { s: number }) => d * o.s, right = (o: { x: number }) => d * o.x;
    const there = (list: Seen[]) => list.filter((b) => b.dir === d).sort((a, b) => at(a) - at(b)), known = there(everyone), withRider = beside ? there([beside, ...everyone]) : known, meeting = everyone.filter((b) => b.dir !== d);
    for (const c of this.cars) {
      if (c.dir !== d || c.from) continue;
      const bikes = c.kind === 'bus' ? withRider : known, { len, wide } = sizeOf(c), half = len / 2, nose = at(c) + half, wish = this.wish(c), bus = c.kind === 'bus', truck = c.kind === 'truck', big = bus || truck;
      let v = wish, want = this.lane(c.s, c.dir), free = true;
      // The speed from which there is still room to slow down to `speed` and stay `keep` metres behind.
      const follow = (gap: number, speed: number, keep: number) => { v = Math.min(v, gap > keep ? Math.sqrt(speed * speed + 2 * BRAKE * (gap - keep)) : speed * clamp(gap / keep, 0, 1) ** 2); };
      // The one in front in the same lane.
      let room = Infinity, front: Driven | undefined, shut = false;
      for (const o of this.cars) if (o !== c && o.dir === d && !this.inBay(o, c)) { const between = half + sizeOf(o).len / 2, gap = at(o) - at(c) - between; if (gap > -between && gap < 90) { follow(gap, o.v, 4 + c.v * 0.9); if (gap < room) { room = gap; front = o; } } }
      // The rider brakes to turn round: whoever has only just begun to pull out stays behind.
      if (this.swing && d > 0 && c.passing && c.x + wide / 2 >= 1) c.passing = false;
      if (c.passing) {
        // Bikes riding side by side may swap places meanwhile, so whoever is level with the last one counts too.
        let last = bikes.find((b) => b.id === c.past);
        for (const b of bikes) if (last && at(b) > at(last) && at(b) < at(last) + 8) last = b;
        c.past = last?.id ?? -1;
        c.passing = !!last && at(last) > at(c) - half - 11;
        // The car in front has slowed down and left no gap to go back into: give up and drop in behind the bike again.
        shut = c.passing && !!front && front.v < last!.v + 1 && at(front) - sizeOf(front).len / 2 - at(last!) < len + 14 + c.v * 0.9;
        if (shut) v = Math.min(v, Math.max(0, last!.v - 2));
        // Another bike not far ahead: carry on past that one too, or stay behind it.
        const next = last && bikes.find((b) => at(b) > at(last!) && at(b) > nose && at(b) - nose < 60);
        if (c.passing && next) { if (this.clearAhead(c, next, next, next.v, meeting)) c.past = next.id; else {
          follow(at(next) - nose, next.v, 6);
          // No room between the two either: fall back and wait behind both.
          if (at(next) - at(last!) < len + 12) v = Math.min(v, Math.max(0, last!.v - 2));
        } }
      }
      // Whoever stands at the edge leaves room: slowly past them, still in the lane. A bus needs a little of the other one. Not while somebody comes along there.
      const beside = (b: Seen) => right(b) - (big ? 1.16 : 0.97) - wide / 2, stands = (b: Seen) => b.v < (c.creeps ? 4 : 0.3) && beside(b) - wide / 2 > (!c.creeps && this.oncoming(c) ? -0.1 : big ? -1.46 : -0.5);
      c.creeps = !c.passing && bikes.some((b) => { const gap = at(b) - nose; return gap < 3 && gap > -len - 2 && stands(b); });
      if (!c.passing) for (const b of bikes) {
        const gap = at(b) - nose;
        // Never closer to somebody who is beside the car, or will be before it has slowed down behind them.
        if (gap < Math.max(2, (c.v - b.v) * 0.9) && gap > -len - 2 && right(b) > right(c) && right(c) < beside(b) + 0.35) want = Math.min(want, Math.max(right(c), beside(b)));
        if (gap > 30 || gap < -len - 1 || !stands(b)) continue;
        want = Math.min(want, beside(b));
        v = Math.min(v, Math.max(3.5, gap * 0.4, b.v + 2.5));
        if (right(c) > beside(b) + 0.3 && gap > -1) { follow(gap, 0, 2); if (gap > 1.5 && room > 4) v = Math.max(v, 1.2); }
      }
      // Nor back towards the middle while somebody comes past on that side.
      if (!c.passing && !c.halt) for (const b of bikes) if (right(b) < right(c) - 0.6 && at(b) < nose + 1 && at(b) > nose - len - 2 - Math.max(0, b.v - c.v) * 2.5) want = Math.max(want, Math.min(right(c), right(b) + (big ? 1.16 : 0.97) + wide / 2));
      // The same for somebody who still comes towards them, out round a bus.
      if (!c.passing && !c.halt) for (const b of meeting) if (right(b) < right(c) - 0.6 && at(b) > nose - len - 1 && at(b) < nose + 25) want = Math.max(want, Math.min(right(c), right(b) + (big ? 1.16 : 0.97) + wide / 2));
      // A bus that is kept from its lane like this, where the road gets narrower, lets them go ahead first.
      if (bus && !c.halt && this.wide.right && right(c) > this.lane(c.s, c.dir) + 0.05 && want > right(c) - 0.05) {
        const edge = d > 0 ? this.wide.right : this.wide.left!, reach = 3 + c.v * c.v / 2.4;
        for (let k = 0; k < reach; k += 2) if (edge[this.index(c.s + d * (half + k))]! < right(c) + wide / 2 + 0.14) { v = Math.min(v, Math.max(1.2, Math.sqrt(2.8 * k))); break; }
      }
      c.stuck = c.v < 0.3 && !c.halt ? c.stuck + dt : 0;
      const group = this.group(c, nose, c.passing ? bikes : bikes.filter((b) => !stands(b)));
      if (group.length) {
        const first = group[0]!, last = group.at(-1)!, slow = Math.max(...group.map((b) => b.v));
        // Whoever is behind already needs no more room.
        const still = group.filter((b) => at(b) > nose - len - 1.5), side = Math.min(...(still.length ? still : group).map(right)) - ROOM - wide / 2;
        // Where the road is too narrow for that, they pass closer by if there still is a metre.
        const left = this.reach(c, c.passing ? c.v * 1.2 : 120), fits = side - wide / 2 > -0.09 - left - (left < 2.9 ? ROOM - 1.05 : 0);
        if (!c.passing && fits && !this.swing && at(first) - nose < (truck ? 88 : 34) && !this.stopsSoon(c, 170) && this.clearAhead(c, first, last, slow, meeting)) { c.passing = true; c.past = last.id; }
        // They sped up and there is no longer time before the next car: drop back in behind.
        else if (c.passing && at(first) > nose + 3 && (!fits || shut || room < at(first) - nose || !this.roomFor(c, last, slow, 8, meeting))) c.passing = false;
        if (c.passing) {
          want = Math.max(side, wide / 2 - left);
          v = Math.min(v < wish ? v : 22, Math.max(wish, slow + 3.6));
          // Not beside the bike before the car is over far enough.
          const near = right(c) > side + 0.42 ? group.find((b) => at(b) > nose) : undefined;
          if (near) { follow(at(near) - nose, near.v, 5); if (at(near) - nose > 1.5 && room > 4) v = Math.max(v, near.v + 0.9); }
        } else { follow(at(first) - nose, first.v, (bus ? 9 : 11) + first.v * 0.6); free = !group.some((b) => b.id === 0);
          // Stopped halfway out: creep back into the lane.
          if (right(c) < this.lane(c.s, c.dir) - 0.5 && at(first) - nose > 2.5 && room > 4) v = Math.max(v, 0.9); }
      }
      // Someone from the other side is overtaking in this lane: hold back and let them finish.
      for (const o of this.cars) if (o.dir !== d && (o.passing || o.dir * o.x < sizeOf(o).wide / 2 + 0.1) && at(o) > at(c)) { const gap = at(o) - at(c) - half - sizeOf(o).len / 2; if (gap < 130) v = Math.min(v, Math.max(0, (gap - 20) * 0.12)); }
      // At the end of its line and behind the rider: it falls back until it can turn off unseen, instead of following for ever.
      if (bus && d > 0 && !c.passing && c.s < this.me - 8 && this.over(c)) v = Math.min(v, Math.max(2, this.speed * 0.7));
      if (bus) { const to = this.serve(c, dt, everyone); if (to !== null && !c.passing) { v = Math.min(v, to); if (!this.over(c)) want = this.kerb(c, c.s); } }
      if (d < 0) { const hold = this.hold(c); if (hold !== null) { v = Math.min(v, hold); if (hold < 7) want = this.verge(c); }
        // Too late to wait, and the rider is out already: over to the very edge and slowly by.
        if (this.squeezed(c) || this.meets(c)) { v = Math.min(v, 2.2); want = this.verge(c); } }
      // The rider is passing: let them, and make room.
      else if (this.rider.out && this.rider.row.some((q) => q.c === c)) { if (this.speed > 1.5) v = Math.min(v, Math.max(1.5, this.speed - 3.6)); if (!c.passing) want = Math.max(want, this.verge(c)); }
      // Or one of the friends is.
      else for (const { pass, c: { v: fast } } of this.company.passes) if (pass.out && pass.row.some((q) => q.c === c)) { if (fast > 1.5) v = Math.min(v, Math.max(1.5, fast - 3.6)); if (!c.passing) want = Math.max(want, this.verge(c)); }
      if (d > 0 && !c.halt) v = Math.max(v, this.tooClose(c));
      if (this.facts.paths) v = Math.min(v, this.gives(c, all));
      c.signal = bus ? c.signal : c.passing ? -1 : 0;
      // Nobody is pushed into the rider. A car caught between the rider and the ghost gives way to the rider.
      const push = this.floor.get(c), rush = !!push && push.v > v && (free || push.rider) && c.doors < 0.5;
      // But never into the one in front.
      if (rush) {
        const bike = bikes.find((b) => !b.blind && at(b) > nose - 1 && Math.abs(right(b) - right(c)) < wide / 2 + 0.5), behind = (s: number, gap: number) => Math.sqrt(s * s + 5.2 * Math.max(0, gap - 1.8));
        v = Math.max(v, Math.min(push!.v, front ? behind(front.v, room) : Infinity, bike ? behind(bike.v, at(bike) - nose - 0.9) : Infinity));
      }
      const before = c.v;
      c.v += clamp(v - c.v, -(v < c.v - 3 ? 5.5 : 2.8) * dt, (rush ? 3.4 : truck ? (c.passing ? HEAVY : 0.8) : c.passing ? 3.4 : bus ? 1.3 : 1.6) * dt);
      if (c.diesel && c.v > before) c.v = Math.min(v, c.v + DIESEL.kick * dt);
      c.v = Math.max(0, c.v);
      c.braking = before - c.v > 0.5 * dt || (c.v < 0.3 && v < 0.3);
      c.s += d * c.v * dt;
      // Sideways only while rolling, and gently.
      const slide = clamp((want - right(c)) * 1.2, -1.25, 1.25) * clamp(c.v / 3, 0, 1);
      c.drift = d * slide;
      c.x += d * slide * dt;
      if (truck && d > 0) this.hoot(c, dt, d * c.s + half);
    }
  }

  /** Slower than this and the rider, who is still moving over, would be on its bumper. */
  private tooClose(c: Driven) {
    const { len, wide } = sizeOf(c), gap = c.s - len / 2 - this.me - 0.9, across = this.rider.x - (c.x - wide / 2 - 0.9) + (this.rider.held ? 2 : 0);
    return c.x < 3 && gap > -2 && gap < 30 && across > 0 && this.rider.row.some((q) => q.c === c) ? this.speed - Math.max(0, gap - 1) / (across + 0.5) : 0;
  }
  /** How far across the middle the side of a car may be while it passes somebody, on the road from here to some metres ahead: less where it is narrow. */
  private reach(c: Driven, ahead: number) {
    const edge = c.dir > 0 ? this.facts.left : this.facts.right, half = sizeOf(c).len / 2;
    let room = 3.1;
    if (edge) for (let k = -half; k < half + ahead; k += 2) room = Math.min(room, edge[this.index(c.s + c.dir * k)]!);
    return room - 0.14;
  }
  /** As far over as a driver goes without leaving the asphalt. */
  private verge(c: Driven) {
    const edge = c.dir > 0 ? this.wide.right : this.wide.left, half = sizeOf(c).len / 2;
    if (!edge) return this.lane(c.s, c.dir);
    let room = Infinity;
    // Being passed takes a while: where the road is narrower by then, the rider needs the room on the other side from the start.
    for (let k = -half; k < half + 16 + (c.kind === 'bus' ? c.v * 4 : 0); k += 2) room = Math.min(room, edge[this.index(c.s + c.dir * k)]!);
    // Nor into those who are just rolling onto the road there.
    for (const b of this.cyclists) { const gap = (b.s - c.s) * c.dir; if (b.dir === c.dir && (b.x - c.x) * c.dir > 0.9 && gap > -half - 2 && gap < half + 25) room = Math.min(room, b.x * c.dir - 0.8); }
    return Math.min(this.lane(c.s, c.dir) + 0.6, room - sizeOf(c).wide / 2 - 0.13);
  }
  /** Coming the other way while the rider is out there beside somebody. */
  private squeezed(c: Driven) { const gap = c.s - this.me; return c.dir < 0 && !this.aside(this.me) && !this.aside(c.s) && this.rider.x < LINE - 0.7 && gap > -4 && gap < 10 + (this.speed + c.v) * 3 && (!c.waits || c.s - sizeOf(c).len / 2 < (this.rider.claim?.to ?? Infinity)); }
  /** The same for a friend. */
  private meets(c: Driven) { return this.company.passes.some(({ pass, c: f }) => { const gap = c.s - f.s; return f.x < LINE - 0.7 && !!pass.claim && !this.aside(f.s) && !this.aside(c.s) && gap > -4 && gap < 10 + (f.v + c.v) * 3 && (!c.waits || c.s - sizeOf(c).len / 2 < pass.claim.to); }); }
  /** Does `o` stand far enough aside for `c` to drive by, or is it just rolling in there? */
  private inBay(o: Driven, c: Driven) { return (o.halt > 0 || o.signal > 0) && (o.x * o.dir - sizeOf(o).wide / 2) - (c.x * c.dir + sizeOf(c).wide / 2) > 0.35; }
  /** Metres to where the middle of the bus halts next. */
  private toStop(c: Driven) { const t = c.line!.stops[c.stop]; if (!t) return Infinity; const L = this.route.length, m = ahead(this.route.wrap(c.s), t[0] - c.dir * SHORT, c.dir, L); return m > L - 60 ? m - L : m; }
  private stopsSoon(c: Driven, within: number) { return c.kind === 'bus' && this.toStop(c) < within; }

  /** Coming the other way while the rider needs the lane: how fast it may go towards the place where it waits, or null if it needn't. */
  private hold(c: Driven): number | null {
    const { claim, out } = this.claimed(c);
    if (!claim) { c.waits = false; return null; }
    const gap = c.s - sizeOf(c).len / 2 - claim.to - 5;
    // Too close to stop gently, or already in there: drive on and be gone before the rider swings out.
    if (c.heard !== claim.id) { c.heard = claim.id; c.waits = gap > (c.v * c.v) / (2 * BRAKE) - 3; }
    // The bus drove on, and now they'd meet beside it: better go first.
    else if (c.waits && gap < -4 && !out) c.waits = false;
    return c.waits ? (gap > 0.3 ? Math.sqrt(2 * 1.9 * gap) : 0) : null;
  }
  /** The rider needs this driver's lane, or a friend does: whoever of them it gets to first. */
  private claimed(c: Driven): { claim: { to: number; id: number } | null; out: boolean } {
    const { rider } = this, tail = c.s + sizeOf(c).len / 2;
    let best: { claim: { to: number; id: number } | null; out: boolean } = { claim: rider.claim && (tail > rider.claim.from || !this.company.passes.length) ? rider.claim : null, out: rider.out };
    for (const { pass: { claim, out }, c: f } of this.company.passes) if (claim && tail > claim.from && claim.to > (best.claim?.to ?? -Infinity)) best = { claim: { to: claim.to, id: claim.id + f.slot * 1e6 }, out };
    return best;
  }

  /** What a bus does about its next stop: the fastest it may go now, or null if the stop doesn't matter yet. */
  private serve(c: Driven, dt: number, bikes: Seen[]): number | null {
    const door = (to: number) => { c.doors += clamp(to - c.doors, -dt / 1.1, dt / 1.1); };
    if (c.halt > 0) {
      c.halt -= dt;
      // Somebody rides past just now or is about to: stay until they are by.
      const { len } = sizeOf(c), rear = -len / 2, busy = c.halt < 1.4 && ((c.dir > 0 && this.bunch.packs.rolling(c.s)) || bikes.some((b) => { const off = (b.s - c.s) * c.dir; return b.dir === c.dir && b.v > 1.5 && off < len / 2 + 7 && off > rear - 3 - b.v * STAYS && !(b.id === 1 && b.blind); })
        || (this.kerb(c, c.s) > this.lane(c.s, c.dir) + 1 && this.cars.some((o) => { const off = (o.s - c.s) * c.dir; return o !== c && o.dir === c.dir && off > rear - 12 - o.v * 4 && off < len / 2 + 5; })));
      if (busy) c.halt = Math.max(c.halt, 1.2);
      if (c.halt <= 1.1) { door(0); c.signal = -1; } else { door(1); c.signal = 1; }
      if (c.halt > 0.05 || c.doors > 0.02) { c.halt = Math.max(c.halt, 0.01); return 0; }
      c.halt = 0; c.stop++;
      return null;
    }
    door(0);
    const left = this.toStop(c);
    if (c.signal === -1 && c.v > 6) c.signal = 0;
    if (left > 70) { if (c.signal === 1) c.signal = 0; return null; }
    // Only a stop it is already past is left out.
    if (left < -1.5) { c.stop++; c.signal = 0; return null; }
    c.signal = 1;
    if (left < 0.5 && c.v < 0.6) {
      // A late bus is quick about it, an early one waits for its minute.
      const due = (c.start + c.line!.stops[c.stop]![1]) * 60 + HALT - this.clock;
      c.halt = clamp(due, HALT * 0.6, HALT * 3) + this.random() * HALT * 0.3;
      return 0;
    }
    return Math.max(0.35, Math.sqrt(2 * 1.05 * Math.max(0, left - 0.3)));
  }

  /** Does anybody come the other way who would meet it soon? */
  private oncoming(c: Driven) { return this.cars.some((o) => { const gap = (o.s - c.s) * c.dir; return o.dir !== c.dir && gap > -12 && gap < 130; }); }

  /** The bikes this car has to deal with next: those it is passing, or else the next one in front and any riding close ahead of it. */
  private group(c: Driven, nose: number, bikes: Seen[]): Seen[] {
    const d = c.dir, out: Seen[] = [], from = c.passing ? d * c.s - sizeOf(c).len / 2 - 11 : nose - 1;
    for (const b of bikes) {
      if (d * b.s < from || d * b.s > nose + 90) continue;
      // A slower one further on comes closer while the car is still passing.
      if (c.passing || !out.length || d * (b.s - out.at(-1)!.s) < 42 + Math.max(0, out.at(-1)!.v - b.v) * 16) out.push(b);
      if (c.passing && b.id === c.past) break;
    }
    return out;
  }

  /** Is there time and room to pass everyone from `first` to `last`? */
  private clearAhead(c: Driven, first: Seen, last: Seen, slow: number, meeting: Seen[]): boolean {
    const d = c.dir, { len } = sizeOf(c), fast = Math.max(this.wish(c), slow + 3.6), me = d * c.s;
    // The rider is about to swing out themselves.
    if (d > 0 && this.rider.claim && last.s > this.me - 12) return false;
    // A bus is too long to get past a whole group; it stays behind until its next stop.
    if (d > 0 && c.kind === 'bus' && this.training && last.s > this.me - 12) return false;
    // Nobody waits for ever behind people who just stand there, whatever is painted on the road.
    const late = c.stuck > 8 && slow < 0.5;
    if (!late && fast > this.limit(c.s) + (c.kind === 'car' ? 17 : 12) / 3.6) return false;
    const time = this.timeFor(c, last, fast, slow), end = me + fast * time + 10;
    // Moving over takes time: whoever comes up fast needs more room to start.
    if (time > (c.kind === 'car' ? 16 : 19) || d * first.s - me < len / 2 + Math.max(7, (c.v - first.v) * 2.4 + 2)) return false;
    if (!late) for (let p = me; p < end; p += this.route.ds * 2) if (this.solid[this.index(d * p)] || this.pace[d > 0 ? 0 : 1][this.index(d * p)]! < fast - 0.5) return false;
    return this.roomFor(c, last, slow, 25, meeting) && !this.cars.some((o) => {
      if (o === c || o.dir !== d) return false;
      const gap = d * o.s - me, more = (sizeOf(o).len + len) / 2 - 4.6;
      // A bus ahead may stop at any moment.
      return o.passing || (gap > 0 ? gap + me + (o.kind === 'bus' ? 0 : o.v * time) < end + 15 + more : -gap < 30 + more && d * o.x < 0.6);
    });
  }

  private timeFor(c: Driven, last: Bike, fast: number, slow: number) {
    const more = Math.max(0, fast - c.v), late = c.kind === 'truck' ? more ** 2 / (2 * HEAVY * (fast - slow)) : more * 0.15;
    return ((last.s - c.s) * c.dir + sizeOf(c).len + 14) / (fast - slow) + 2 + late;
  }

  /** Will it be back in its lane before the next one comes the other way, with `spare` metres left? */
  private roomFor(c: Driven, last: Seen, slow: number, spare: number, meeting: Seen[]): boolean {
    const d = c.dir, me = d * c.s, fast = Math.max(this.wish(c), slow + 3.6), time = this.timeFor(c, last, fast, slow), end = me + fast * time + 10, half = sizeOf(c).len / 2;
    // Past is only who has the whole of this one behind them, with their own tail too.
    const clear = (front: number, v: number, tail = front) => tail < me - half - 7.7 || front - v * time > end + spare;
    return this.cars.every((o) => o.dir === d || clear(d * o.s - sizeOf(o).len / 2 + 2.3, Math.max(o.v, this.likes(o.s, o.mood), this.likes(d * end, o.mood)), d * o.s + sizeOf(o).len / 2 - 2.3))
      && meeting.every((b) => clear(d * b.s, b.blind ? Math.max(b.v + 3, 8) : b.v + 1));
  }

  /** Who rides so close that they would hide the rider from a camera behind, or from one in the other lane? */
  get mates() {
    const { me, rider: { x } } = this, any = (from: number, to: number, left: number, right: number) => [...this.company.riders, ...this.cyclists].some((c) => c.dir > 0 && c.s > me + from && c.s < me + to && c.x > x + left && c.x < x + right);
    return { behind: any(-7.5, -1.2, -1.2, 1.2), beside: any(-1.6, 1.8, -3, -0.5) };
  }

  /** Is anyone in the other lane beside the spot `ahead` metres in front of the rider, or there soon? An overtaker closes in slowly, so it is announced earlier. 1 = a car, 2 = a bus or a truck. */
  near(ahead: number, speed: number): 0 | 1 | 2 {
    let found: 0 | 1 | 2 = 0;
    for (const c of this.met) {
      if (c.dir > 0 && c.x > 0.9) continue;
      const off = c.s - (this.me + ahead), closing = c.dir < 0 ? c.v + speed : speed - c.v;
      if (Math.abs(off) < sizeOf(c).len / 2 + 3.7 || (off * closing > 0 && off / closing < (c.dir > 0 ? 4 : 2))) { if (c.kind !== 'car') return 2; found = 1; }
    }
    return found;
  }
}
