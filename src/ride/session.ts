/** One ride: distance, speed, laps, ghost, workout and the once-a-second record. No drawing and no Bluetooth. */
import type { LapMark, Sample } from '../record/fit';
import type { Reading } from '../trainer/codec';
import type { Lap, Missed, Summary } from '../ui/types';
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
 * A ride as it is written down, all but its samples, so that it can go on after the page was closed. When this changes, FORMAT in record/keeper.ts goes up.
 * How fast they were is left out: they set off again from a stand.
 */
export interface Written {
  distance: number; elapsed: number; riding: number; ascent: number; top: number;
  base: number; back: boolean;
  laps: number[]; lapFrom: number; lapStart: number; lapCounted: boolean; spoilt: Missed; work: number; parts: number[]; marks: LapMark[];
  best: { seconds: number; watts: number; parts: number[] } | null;
  pedals: boolean; counted: boolean;
  riderKg: number; bikeKg: number;
  /** The seconds of the lap that the ghost rides, which tell the ghosts apart. */
  ghost: number | null; ghostLead: number;
  workout: Workout | null;
  /** The rider's own watts for the trainer to hold. */
  erg: number | null;
}

/** Any slower and they stand. m/s */
const STILL = 0.5;

export class Session {
  speed = 0;
  /** Metres ridden. Laps are counted from wherever the ride began. */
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
  /** The fastest lap that may go on the list: on a real trainer from line to line, the usual way round, without a pause. */
  best: { seconds: number; watts: number; parts: number[] } | null = null;
  /** Whether the lap before this one may. */
  lapCounted = false;
  /** Nothing has happened on this lap so far that keeps it off the list, and the joules pushed on it. */
  private fair = true;
  /** What kept the last full lap off the list. */
  private spoilt: Missed = null;
  private work = 0;
  /** Seconds spent on each part of the loop on this lap. */
  private parts = new Array<number>(PARTS).fill(0);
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
  /** Distance at which this lap began. */
  private lapFrom = 0;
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

  constructor(private route: Route, readonly rider: RiderParams, readonly ghost: GhostLap | null, readonly workout: Workout | null, private startedAt: number, readonly from = 0) {
    this.top = route.elevation(from);
    this.base = from;
    this.ghostLead = ghost ? ghostTime(ghost, route.wrap(from)) : 0;
  }

  /** To write the ride down. The samples are apart, because they only ever get more. */
  written(): Written {
    const { distance, elapsed, riding, ascent, top, base, back, lapFrom, lapStart, lapCounted, spoilt, work, best, pedals, counted, ghostLead, workout, rider: { riderKg, bikeKg } } = this;
    return {
      distance, elapsed, riding, ascent, top, base, back, lapFrom, lapStart, lapCounted, spoilt, work, best, pedals, counted, ghostLead, workout, riderKg, bikeKg,
      laps: [...this.laps], parts: [...this.parts], marks: [...this.marks], ghost: this.ghost?.time ?? null, erg: this.erg.own,
    };
  }

  /**
   * A ride that was written down, to go on from there. The time away counts like a pause: the lap it falls into can't go on the list any more.
   * `ways`: the loop the usual way round, and the other way.
   */
  static again(ways: readonly [Route, Route], { riderKg, bikeKg, ghost, workout, erg, ...was }: Written, samples: readonly Sample[], startedAt: number): Session {
    const s = new Session(ways[was.back ? 1 : 0], riderOf(riderKg, bikeKg), ways[0].data.ghost.find((g) => g.time === ghost) ?? null, workout, startedAt);
    Object.assign(s, was, { fair: false });
    for (const q of samples) s.samples.push(q);
    if (erg !== null) s.erg.hold(erg, 0);
    return s;
  }

  /** Whether there are pedals to push. On the keyboard nothing gets too heavy, and the watts are simply followed. */
  private pedals = true;
  /** `real`: from a trainer, not from the keyboard. */
  reading(r: Reading, real = false) {
    this.pedals = real;
    if (!real) this.fair = false;
    if (r.power !== undefined) { this.power = Math.max(0, r.power); this.age = 0; }
    if (r.cadence !== undefined) { this.cadence = r.cadence; this.counted ||= r.cadence > 0; }
    if (r.heartRate !== undefined) this.heart(r.heartRate);
  }
  /** Some trainers send no cadence. Their riders are drawn with legs that turn all the same. */
  private counted = false;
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
  /** Where on the loop this lap began, and how far into it they are. */
  get lapBegan() { return this.route.wrap(this.base + this.lapFrom); }
  get lapMetres() { return (this.distance - this.lapFrom) % this.route.length; }
  get lapTime() { return this.elapsed - this.lapStart; }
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
    if (this.paused) { this.fair = false; this.weight = 0; this.erg.letGo(); this.sprint.end(); return; }
    for (let left = dt; left > 1e-6;) {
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
      const before = this.distance - this.lapFrom;
      this.distance += this.speed * h;
      this.base += (Math.cos(this.heading) - 1) * this.speed * h;
      this.elapsed += h;
      if (this.speed > STILL) this.riding += h;
      this.work += this.power * h;
      const part = partAt(this.lapS, this.route.length);
      this.parts[part]! += h;
      this.climb();
      const ridden = this.distance - this.lapFrom, lap = Math.floor(ridden / this.route.length);
      if (lap > Math.floor(before / this.route.length)) {
        const at = this.elapsed - (ridden - lap * this.route.length) / Math.max(this.speed, 0.1);
        const seconds = at - this.lapStart, over = this.power * (this.elapsed - at);
        this.laps.push(seconds);
        this.parts[part]! -= this.elapsed - at;
        this.lapCounted = this.fair && !this.back;
        this.spoilt = this.lapCounted || !this.pedals ? null : this.back ? 'back' : 'pause';
        if (this.lapCounted && seconds < (this.best?.seconds ?? Infinity)) this.best = { seconds, watts: (this.work - over) / seconds, parts: this.parts };
        this.parts = new Array<number>(PARTS).fill(0);
        this.parts[part] = this.elapsed - at;
        this.fair = true;
        this.work = over;
        this.lapStart = at;
        this.marks.push({ start: this.marks.at(-1)?.end ?? 0, end: this.samples.length });
      }
      if (this.elapsed + 1e-6 >= this.samples.length) this.record(now - left);
    }
  }

  /** They have turned round here: the same place, seen on the loop the other way round, and a new lap. */
  reverse(route: Route) {
    const L = route.length, at = L - this.route.wrap(this.at);
    this.route = route;
    this.base = at - this.distance;
    this.lapFrom = this.distance;
    this.lapStart = this.elapsed;
    this.fair = true;
    this.work = 0;
    this.parts.fill(0);
    if (this.samples.length > (this.marks.at(-1)?.end ?? 0)) this.marks.push({ start: this.marks.at(-1)?.end ?? 0, end: this.samples.length });
    this.back = !this.back;
    this.heading = 0;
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
  }

  lapMarks(): LapMark[] {
    const start = this.marks.at(-1)?.end ?? 0;
    return start < this.samples.length ? [...this.marks, { start, end: this.samples.length }] : this.marks;
  }

  ghostAt(): number | null { return this.ghost && !this.back ? ghostDistance(this.ghost, this.route.length, this.elapsed + this.ghostLead) : null; }

  /** Seconds ahead (+) of or behind (-) the ghost at this spot on the road. */
  ghostGap(): number | null {
    const g = this.ghost;
    if (!g || this.back) return null;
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

  /** Their fastest lap that may go on the list. */
  get bestLap(): Lap | null { return this.best && { ...this.best, riderKg: this.rider.riderKg, bikeKg: this.rider.bikeKg }; }

  summary(): Summary {
    const n = Math.max(1, this.samples.length), avg = (f: (s: Sample) => number) => this.samples.reduce((a, s) => a + f(s), 0) / n;
    const hr = this.samples.filter((s) => s.heartRate !== null), turning = this.samples.filter((s) => s.cadence > 0);
    return {
      seconds: this.riding, metres: this.distance, avgPower: avg((s) => s.power),
      maxPower: this.samples.reduce((a, s) => Math.max(a, s.power), 0),
      avgHeartRate: hr.length ? hr.reduce((a, s) => a + s.heartRate!, 0) / hr.length : null,
      avgCadence: turning.length ? turning.reduce((a, s) => a + s.cadence, 0) / turning.length : 0,
      ascent: this.ascent, laps: this.laps,
      best: this.bestLap, missed: this.best ? null : this.laps.length ? this.spoilt : this.pedals ? 'short' : null,
    };
  }
}
