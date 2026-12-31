/** One ride: distance, speed, laps, ghost, workout and the once-a-second record. No drawing and no Bluetooth. */
import type { LapMark, Sample } from '../record/fit';
import type { Reading } from '../trainer/codec';
import type { Lap, Summary } from '../ui/types';
import { workoutAt, type Workout } from '../workouts/parse';
import { Erg } from './erg';
import { gathering, riderOf, stepSpeed, type RiderParams } from './physics';
import { Sprint } from './sprint';
import { PARTS, partAt } from '../board/compare';
import { ghostDistance, ghostTime, type GhostLap, type Route } from './route';

/** Without news from the trainer for this long, assume the rider stopped pedalling. */
const STALE = 3;
const STEP = 0.1;
/** The share of the weight that a trainer's own wheel lacks, the most slope that stands for it, and the seconds it is evened out over. */
const WHEEL = 0.7, HEAVIEST = 0.06, EVEN = 1.2;
/** The share of a downhill that the trainer gets. Zwift gives half as well. */
const DOWNHILL = 0.5;

export type Command = { kind: 'grade'; grade: number } | { kind: 'power'; watts: number };

/**
 * A ride as it is written down, all but its samples, so that it can go on after the page was closed. When this changes so that older rides can't be read, FORMAT in record/keeper.ts goes up.
 * How fast they were is left out: they set off again from a stand.
 */
export interface Written {
  distance: number; elapsed: number; riding: number; ascent: number; top: number;
  base: number; back: boolean;
  laps: number[]; lapFrom: number; lapStart: number; lapCounted: boolean; work: number; parts: number[]; marks: LapMark[];
  /** Some of this lap was ridden with the keyboard. Rides from before 0.8.0 don't say. */
  keys?: boolean;
  /** They had turned round and were on the way back to where this lap began. Older rides don't say. */
  returns?: boolean;
  /** On an open way: they were not on the way from line to line. */
  untimed?: boolean;
  /** They were still on the way to the first lap. Rides from before 0.9.0 had their first lap begin where they set off, and keep that line. */
  leads?: boolean;
  best: { seconds: number; watts: number; parts: number[] } | null;
  pedals: boolean; counted: boolean;
  riderKg: number; bikeKg: number;
  /** The seconds of the lap that the ghost rides, which tell the ghosts apart. */
  ghost: number | null; ghostLead: number;
  workout: Workout | null;
  /** The rider's own watts for the trainer to hold. */
  erg: number | null;
  /** The loops of other maps they have come over from on this ride. */
  came?: readonly Came[];
}
/** A loop they have ridden on before they went over to this one, and how many full laps they did there. */
export interface Came { loop: string; laps: number }

/** A ride as another map takes it over while they ride: all of it, and how they roll at that moment. */
export interface Handed {
  /** The name of the loop they come from. */
  loop: string;
  ride: Written;
  samples: Sample[];
  now: { speed: number; rolls: number; power: number; cadence: number; heartRate: number | null; weight: number };
}

/** What becomes of the lap when the ride goes over to another map, see Session.over. */
export type Lapping = 'on' | 'line' | 'new';

const lapsOf = (came: readonly Came[]) => came.reduce((sum, c) => sum + c.laps, 0);

/** Any slower and they stand. m/s */
const STILL = 0.5;

export class Session {
  speed = 0;
  /** Metres ridden, those on the way to the first lap too. */
  distance = 0;
  elapsed = 0;
  /** The part of it they were on the move, seconds: without breaks and waiting. */
  riding = 0;
  paused = false;
  power = 0;
  cadence = 0;
  heartRate: number | null = null;
  /** Share of the air resistance that others take off the rider; a little below 0 right beside somebody. */
  draft = 0;
  /** Rides with a group. There everybody picks up speed as on the road, or whoever pushes harder would be gone before the others get going. */
  grouped = false;
  readonly samples: Sample[] = [];
  readonly laps: number[] = [];
  /** Where they have been on this ride before they came over to this loop. */
  readonly came: readonly Came[] = [];
  /** The fastest lap for the list: a full one on a real trainer, whichever way round, whether they paused or turned back on the way or not. */
  best: { seconds: number; watts: number; parts: number[] } | null = null;
  /** The lap before this one, and whether it was ridden on a trainer from line to line. */
  last: { seconds: number; watts: number; parts: number[] } | null = null;
  lapCounted = false;
  /** Some of this lap was ridden with the keyboard, which keeps it off the list. */
  private keys = false;
  /** Joules pushed on this ride, and by the time this lap began. */
  private work = 0;
  private workFrom = 0;
  /** The watts of all samples together. */
  private pushed = 0;
  /** Seconds spent on each part of the loop, counted the usual way round, and by the time this lap began. */
  private parts = new Array<number>(PARTS).fill(0);
  private partsFrom: readonly number[] = [...this.parts];
  /** Where this lap began, and ends, or where the first one will begin, counted like `at`. */
  private line: number;
  /** On the way to the line, before the first lap. */
  leads: boolean;
  /** They have turned round and ride back towards it. The lap goes on all the same, until they are back there. */
  returns = false;
  /** On an open way: they are past the finish line, or have set off somewhere between the two lines. No clock runs until they come to a line from outside. */
  untimed = false;
  /** They have come to an end of the open way. The ride is over. */
  over = false;
  private lapStart = 0;
  private marks: LapMark[] = [];
  private age = Infinity;
  private heartAge = Infinity;
  private ascent = 0;
  private top: number;
  /** Ghost time at the point where this ride begins, so both set off side by side. */
  private ghostLead: number;
  /** Metres to add to the distance ridden for the place on the loop. */
  private base: number;
  /** Riding the loop the other way round, without the ghost. */
  back = false;
  /** While turning round: no faster than this, whether they brake as hard as they can for it, and how far round they are, in radians. */
  cap: number | null = null;
  sharp = false;
  heading = 0;
  /** Brakes down to this speed at most, on the way to a stop. */
  most: number | null = null;
  /** Stands still whatever the pedals do, until they sit on the bike again. */
  hold = false;
  /** The watts the trainer holds for the rider or for their team, if any, and how it eases off when the legs slow down, in a workout too. */
  readonly erg = new Erg();
  /** Brings the hills back for as long as they sprint, although there are watts to hold. */
  readonly sprint = new Sprint();
  /** Metres a second squared the brakes take off. */
  brake = 0;
  /** The weight that gets faster just now, as a slope the trainer adds, see `gathers`. */
  weight = 0;
  /** How fast the bike would be on the road that the trainer feels. The same as `speed`, except downhill. */
  private rolls = 0;

  /** `from`: where on the loop they set off. `line`: where laps begin and end there. */
  constructor(private route: Route, readonly rider: RiderParams, readonly ghost: GhostLap | null, readonly workout: Workout | null, private startedAt: number, readonly from = 0, line = from) {
    this.top = route.elevation(from);
    this.base = from;
    this.line = from;
    this.leads = false;
    if (route.open) this.aim(); else { this.line = from + route.wrap(line - from); this.leads = this.line > from; }
    this.ghostLead = ghost ? ghostTime(ghost, route.wrap(from)) : 0;
  }

  /** To write the ride down. The samples are apart, because they only ever get more. */
  written(): Written {
    const { distance, elapsed, riding, ascent, top, base, back, returns, untimed, leads, lapStart, lapCounted, keys, best, pedals, counted, ghostLead, workout, came, rider: { riderKg, bikeKg } } = this;
    return {
      distance, elapsed, riding, ascent, top, base, back, returns, ...(untimed && { untimed }), ...(came.length && { came }), leads, lapFrom: this.line - base, lapStart, lapCounted, keys, best, pedals, counted, ghostLead, workout, riderKg, bikeKg,
      work: this.work - this.workFrom, laps: [...this.laps], parts: this.lapParts(), marks: [...this.marks], ghost: this.ghost?.time ?? null, erg: this.erg.own,
    };
  }

  /**
   * A ride that was written down, to go on from there. The time away counts like a pause.
   * `ways`: the loop the usual way round, and the other way.
   */
  static again(ways: readonly [Route, Route], { riderKg, bikeKg, ghost, workout, erg, lapFrom, ...was }: Written, samples: readonly Sample[], startedAt: number): Session {
    const s = new Session(ways[was.back ? 1 : 0], riderOf(riderKg, bikeKg), ways[0].data.ghost.find((g) => g.time === ghost) ?? null, workout, startedAt);
    // Rides from before this was written down with every lap count all of them from the first one.
    const { length, open } = s.route, whole = was.returns || open ? 0 : Math.max(0, Math.floor((was.distance - lapFrom) / length)) * length;
    Object.assign(s, was, { line: was.base + lapFrom + whole });
    for (const q of samples) { s.samples.push(q); s.pushed += q.power; }
    if (erg !== null) s.erg.hold(erg, 0);
    return s;
  }

  /** To go on over the road of another map. */
  handed(): Handed {
    const { speed, rolls, power, cadence, heartRate, weight } = this;
    return { loop: this.route.data.name, ride: this.written(), samples: [...this.samples], now: { speed, rolls, power, cadence, heartRate, weight } };
  }
  /**
   * The same ride on the road of this map, without a stop. `at`: where they are on it, counted the way they go, and `line`, where laps begin and end there.
   * `lap`: it goes 'on', because all of it so far was on the road that both maps have. Or they have come over the 'line' of this map a moment ago, and it began there.
   * Otherwise a 'new' one begins at the next line, as after the start.
   */
  static over(ways: readonly [Route, Route], { loop, ride, samples, now }: Handed, { back, at, line, lap }: { back: boolean; at: number; line: number; lap: Lapping }, startedAt: number): Session {
    const s = Session.again(ways, { ...ride, back, ghost: null, returns: false, untimed: false, best: null, came: [...ride.came ?? [], { loop, laps: ride.laps.length - lapsOf(ride.came ?? []) }] }, samples, startedAt), { route } = s;
    s.base = at - s.distance;
    const began = lap === 'line' ? s.distance - route.wrap(at - line) : ride.lapFrom;
    // They may have set off behind that line only.
    if (lap === 'on' || (lap === 'line' && began >= 0)) {
      Object.assign(s, { leads: false, line: at - (s.distance - began) });
      if (lap === 'line') {
        // When was that? The samples tell, one for every second.
        const next = samples.findIndex((q) => q.distance > began), b = samples[next], a = samples[next - 1];
        s.lapStart = !b ? s.elapsed : !a ? 0 : next - 1 + (began - a.distance) / Math.max(0.01, b.distance - a.distance);
        s.workFrom = s.work - (next < 0 ? 0 : samples.slice(next).reduce((sum, q) => sum + q.power, 0));
        s.lapCounted = false;
      }
      // The parts of this loop are as long as its own lap, so the seconds are dealt out anew, one for every sample of the lap.
      const ridden = samples.slice(Math.floor(s.lapStart) + 1), parts = new Array<number>(PARTS).fill(0);
      const on = (place: number) => { const k = partAt(route.wrap(place) - route.zero, route.lap); return back ? PARTS - 1 - k : k; };
      for (const q of ridden) parts[on(at - (s.distance - q.distance))]! += 1;
      // The first of them was not a whole second, and the last one is not over yet.
      parts[on(at - (ridden[0] ? s.distance - ridden[0].distance : 0))]! += s.lapTime - ridden.length;
      s.parts = parts;
    } else {
      Object.assign(s, { leads: true, lapCounted: false, keys: false, line: at + route.wrap(line - at) });
      if (route.open) s.aim();
    }
    Object.assign(s, now, { age: 0, heartAge: 0 });
    // What the trainer holds stays as it is, too.
    if (ride.erg !== null) s.erg.hold(ride.erg, now.power);
    if (s.workoutWatts !== null) s.erg.resume(s.workoutWatts, now.power);
    return s;
  }

  /** Whether there are pedals to push. On the keyboard nothing gets too heavy, and the watts are simply followed. */
  private pedals = true;
  /** `real`: from a trainer, not from the keyboard. */
  reading(r: Reading, real = false) {
    this.pedals = real;
    if (!real) this.keys = true;
    if (r.power !== undefined) { this.power = Math.max(0, r.power); this.age = 0; }
    if (r.cadence !== undefined) { this.cadence = r.cadence; this.counted ||= r.cadence > 0; }
    if (r.heartRate !== undefined) this.heart(r.heartRate);
  }
  /** Some trainers send no cadence. Their riders are drawn with legs that turn all the same. */
  private counted = false;
  /** The mean of their watts on this ride so far, waiting and rolling included, as the page after the ride gives it. */
  get average() { return this.pushed / Math.max(1, this.samples.length); }
  get legs() { return this.power <= 0 ? 0 : this.counted ? this.cadence : 85; }
  heart(bpm: number | null) { this.heartRate = bpm; this.heartAge = 0; }

  /** Place on the loop, counted from the loop's own start line and never wrapped. */
  get at() { return this.base + this.distance; }
  get lapS() { return this.route.wrap(this.at); }
  get grade() { return this.route.grade(this.at) * Math.cos(this.heading); }
  /**
   * The slope for the trainer. On the road they stop pedalling downhill. Here they go on, and on the whole slope there is nothing to push
   * against below 50 km/h, so they would spin out in the last gear. The speed in the game always comes from the real slope.
   */
  get felt() { const { grade } = this; return grade < 0 ? grade * DOWNHILL : grade; }
  /** Where on the loop this lap began, and how far into it they are. On the way back it gets less. */
  get lapBegan() { return this.route.wrap(this.line); }
  get lapMetres() { return Math.max(0, this.gone); }
  /** Metres to where an open way ends, or null on a loop. */
  get left() { return this.route.open ? this.route.to - this.at : null; }
  /** Which part of the loop they are on. */
  private get partNow() { const { zero, lap } = this.route, on = partAt(this.lapS - zero, lap); return this.back ? PARTS - 1 - on : on; }
  private get gone() { return this.returns ? this.line - this.at : this.at - this.line; }
  /** Metres to the line where the first lap begins, or 0 after that. */
  get ahead() { return this.leads ? this.line - this.at : 0; }
  get lapTime() { return this.leads || this.untimed ? 0 : this.elapsed - this.lapStart; }
  get point() { return this.workout ? workoutAt(this.workout, this.elapsed) : null; }
  /** What the workout asks for now. Its free parts and the time after it have no number, and there the rider decides. */
  get workoutWatts() { return this.point?.target ?? null; }
  /** The watts there are to hold just now: a workout's, a team's or the rider's own. */
  private get asked() { return this.workoutWatts ?? this.erg.asked; }

  /** Drag area behind whoever breaks the wind. */
  get cda() { return this.rider.cda * (1 - this.draft); }

  /** Watts the rider doesn't have to push just now, thanks to whoever is in front. */
  get saved() { return 0.5 * this.rider.rho * this.rider.cda * this.draft * this.speed ** 3; }

  /** Move time forward, however long the gap was since the last call. */
  advance(dt: number, now: number) {
    if (this.paused) { this.weight = 0; this.erg.letGo(); this.sprint.end(); return; }
    for (let left = dt; left > 1e-6 && !this.over;) {
      const h = Math.min(STEP, left);
      left -= h;
      this.age += h;
      this.heartAge += h;
      if (this.age > STALE) { this.power = 0; this.cadence = 0; }
      if (this.heartAge > 8) this.heartRate = null;
      const p = { ...this.rider, cda: this.cda, pickup: this.grouped ? 1 : this.rider.pickup }, { felt } = this;
      this.gathers(h, felt, p);
      this.rolls = stepSpeed(this.rolls, this.power, felt, h, p);
      this.speed = stepSpeed(this.speed, this.power, this.grade, h, p);
      if (this.cap !== null) this.speed = this.speed > this.cap ? Math.max(this.cap, this.speed - (this.sharp ? 6.5 : 2.4) * h) : Math.max(this.speed, Math.min(this.cap - 0.2, this.speed + (this.sharp ? 2.5 : 1.2) * h));
      if (this.most !== null && this.speed > this.most) this.speed = Math.max(this.most, this.speed - 2.2 * h);
      if (this.brake) this.speed = Math.max(0, this.speed - this.brake * h);
      if (this.hold) { this.speed = 0; this.erg.letGo(); this.sprint.end(); } else { this.erg.step(h, this.legs); this.sprints(h); }
      if (felt >= 0 || this.rolls > this.speed) this.rolls = this.speed;
      this.distance += this.speed * h;
      this.base += (Math.cos(this.heading) - 1) * this.speed * h;
      this.elapsed += h;
      if (this.speed > STILL) this.riding += h;
      this.work += this.power * h;
      const part = this.partNow;
      this.parts[part]! += h;
      this.climb();
      if (this.route.open) this.along(part);
      else if (this.gone >= this.route.length) { this.line += this.route.length; this.begin(part, true); } else if (this.leads ? this.gone >= 0 : this.returns && this.gone <= 0) this.begin(part, false);
      if (this.elapsed + 1e-6 >= this.samples.length) this.record(now - left);
    }
  }

  /** On an open way one rides from the first line to the second. After that, or back at the first one, no clock runs until they have turned round and come to a line again. */
  private along(part: number) {
    if (this.leads) { if (this.gone >= 0) this.begin(part, false); } else if (!this.untimed && (this.returns ? this.gone <= 0 : this.gone >= this.route.lap)) {
      const whole = !this.returns;
      if (whole) this.line += this.route.lap;
      this.begin(part, whole);
      this.aim();
    }
    // Whoever is just turning round there may do so.
    if (this.at >= this.route.to && this.cap === null) this.over = true;
  }
  /** With no clock running on an open way: which line comes next? Before the first one they ride towards it. */
  private aim() {
    this.line = this.route.open![0];
    this.leads = this.at < this.line;
    this.untimed = !this.leads;
  }

  /** A new lap: they have just crossed its line. `whole`: all the way round the loop, or else back to it, or there for the first time. */
  private begin(part: number, whole: boolean) {
    this.returns = this.leads = false;
    const late = Math.min(this.gone / Math.max(this.speed, 0.1), this.lapTime), over = this.power * late, at = this.elapsed - late, seconds = at - this.lapStart;
    // The last moment belongs to the new one already.
    this.parts[part]! -= late;
    if (whole) {
      this.laps.push(seconds);
      this.lapCounted = !this.keys;
      this.last = { seconds, watts: (this.work - over - this.workFrom) / seconds, parts: this.lapParts() };
      if (this.lapCounted && seconds < (this.best?.seconds ?? Infinity)) this.best = this.last;
    }
    this.partsFrom = [...this.parts];
    this.parts[part]! += late;
    this.keys = false;
    this.workFrom = this.work - over;
    this.lapStart = at;
    const from = this.marks.at(-1)?.end ?? 0;
    if (whole || this.samples.length > from) this.marks.push({ start: from, end: this.samples.length });
  }

  /** Seconds spent on each part of the loop on this lap. */
  private lapParts() { return this.parts.map((p, k) => p - this.partsFrom[k]!); }

  /**
   * They have turned round here: the same place, seen on the loop the other way round. The lap goes on, with its clock and all: it ends where it began, once they have
   * turned back again and been all the way round. Whoever rides back to its beginning instead starts a new one there, the other way round. Before the first lap they
   * simply come to the line from the other side.
   */
  reverse(route: Route) {
    const { gone } = this, line = route.length - this.route.wrap(this.line), rides = !this.leads && !this.untimed;
    this.base = route.length - this.route.wrap(this.at) - this.distance;
    this.route = route;
    if (route.open && !rides) this.aim();
    else if (this.leads) this.line = this.at + route.wrap(line - this.at);
    else {
      this.returns = !this.returns;
      this.line = this.returns ? this.at + gone : this.at - gone;
    }
    this.back = !this.back;
    this.heading = 0;
    // The turn itself has taken them back over the line.
    if (this.returns && gone <= 0) { this.begin(this.partNow, false); if (route.open) this.aim(); }
    // Back on the usual way, the ghost sets off again side by side.
    if (!this.back && this.ghost) this.ghostLead = ghostTime(this.ghost, route.wrap(this.at)) - this.elapsed;
  }

  /** Climbing counted with a 1 m threshold, so sensor-sized ripples don't add up. */
  private climb() {
    const z = this.route.elevation(this.at);
    if (z > this.top + 1) { this.ascent += z - this.top; this.top = z; } else if (z < this.top - 1) this.top = z;
  }

  private record(now: number) {
    const [lat, lon] = this.route.latLon(this.at);
    // Whole seconds that never repeat, also after a pause.
    const time = Math.max(Math.round(this.startedAt + now), (this.samples.at(-1)?.time ?? 0) + 1);
    this.samples.push({
      time, lat, lon, ele: this.route.elevation(this.at), distance: this.distance, speed: this.speed,
      power: Math.round(this.power), cadence: Math.round(this.cadence), heartRate: this.heartRate,
    });
    this.pushed += Math.round(this.power);
  }

  lapMarks(): LapMark[] {
    const start = this.marks.at(-1)?.end ?? 0;
    return start < this.samples.length ? [...this.marks, { start, end: this.samples.length }] : this.marks;
  }

  ghostAt(): number | null { return this.ghost && !this.back && !this.route.open ? ghostDistance(this.ghost, this.route.length, this.elapsed + this.ghostLead) : null; }

  /** Seconds ahead (+) of or behind (-) the ghost at this spot on the road. */
  ghostGap(): number | null {
    const g = this.ghost;
    if (!g || this.back || this.route.open) return null;
    const laps = Math.floor(this.at / this.route.length);
    return laps * g.time + ghostTime(g, this.at - laps * this.route.length) - this.ghostLead - this.elapsed;
  }

  /** After a sprint the trainer begins with the watts they push by then, so that nothing jerks. */
  private sprints(dt: number) {
    const { asked, sprint } = this, was = sprint.on;
    if (sprint.step(dt, this.power, this.pedals ? asked : null) && was && asked !== null) this.erg.resume(asked, this.power);
  }

  /**
   * The wheel of a trainer weighs a fraction of a rider with a bike. With nothing but the slope it runs up to speed far quicker than they do, and
   * downhill or after a sprint the legs can't follow it, not even in the last gear. So it is told of the weight as well, and its wheel stays as fast as the bike would be.
   */
  private gathers(dt: number, felt: number, p: RiderParams) {
    const held = this.hold || this.brake > 0 || this.cap !== null || this.most !== null, { rolls } = this;
    const want = held ? 0 : Math.min(HEAVIEST, WHEEL * gathering(rolls, this.power, felt, p)) * Math.min(1, Math.max(0, (rolls - 4) / 4));
    this.weight += (want - this.weight) * (1 - Math.exp(-dt / EVEN));
  }

  /** What the trainer should be doing right now. `difficulty`: how much of each hill the rider wants to feel. Their own weight stays whole, or the wheel would run away after a sprint. */
  command(difficulty: number): Command {
    if (this.paused) return { kind: 'grade', grade: 0 };
    const { asked } = this;
    if (asked === null || this.sprint.on) return { kind: 'grade', grade: this.felt * difficulty + this.weight };
    const watts = this.pedals ? this.erg.of(asked) : Math.round(asked);
    return watts === null ? { kind: 'grade', grade: 0 } : { kind: 'power', watts };
  }

  /** The laps on this loop, those from before they left it and came back too. */
  get here() {
    if (!this.came.length) return this.laps;
    const { name } = this.route.data, on = this.came.flatMap((c) => new Array<string>(c.laps).fill(c.loop));
    return this.laps.filter((_, i) => (on[i] ?? name) === name);
  }
  /** Their fastest lap that may go on the list. */
  get bestLap(): Lap | null { return this.best && { ...this.best, riderKg: this.rider.riderKg, bikeKg: this.rider.bikeKg }; }

  summary(): Summary {
    const hr = this.samples.filter((s) => s.heartRate !== null), turning = this.samples.filter((s) => s.cadence > 0);
    return {
      seconds: this.riding, metres: this.distance, avgPower: this.average,
      maxPower: this.samples.reduce((a, s) => Math.max(a, s.power), 0),
      avgHeartRate: hr.length ? hr.reduce((a, s) => a + s.heartRate!, 0) / hr.length : null,
      avgCadence: turning.length ? turning.reduce((a, s) => a + s.cadence, 0) / turning.length : 0,
      ascent: this.ascent, laps: this.laps, came: this.came,
      best: this.bestLap, short: !this.best && this.pedals && !lapsOf(this.came),
    };
  }
}
