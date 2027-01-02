/** Simulated rides among cars, buses and other cyclists, shared by the traffic tests. */
import { halfAt } from '../src/ride/beside';
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { MAPS, type MapId } from '../src/maps';
import { pathsOf, roadOf } from '../src/ride/beside';
import { yardsOn } from '../src/ride/packs';
import { DEFAULT_RIDER, stepSpeed } from '../src/ride/physics';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { Route, type RouteData } from '../src/ride/route';
import type { Cyclist, Vehicle } from '../src/ride/road-users';
import { DIESEL, sizeOf, Traffic, type Bike, type RoadFacts } from '../src/ride/traffic';
import type { StreetData } from '../src/world/paving';

const read = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')) as T;
interface Edges { roadLeft: number[]; roadRight: number[]; crossings: number[]; islands?: [number, number, number, number][]; limits?: [number, number][] }
export let route: Route, streets: StreetData, facts: RoadFacts;
let world: Edges, junctions: [number, number][], L: number;
/** Every test file starts in Valakampiai; those about another loop go there first. */
export function goTo(folder: '' | 'ruda/' | 'bezdonys/' | 'ruda-plus/' | 'treniruociu/') {
  const map = (folder.slice(0, -1) || 'valakampiai') as MapId;
  route = new Route(read<RouteData>(`${folder}route.json`)); streets = read<StreetData>(`${folder}streets.json`); world = read<Edges>(`${folder}world.json`); L = route.length;
  const { oneWay, roundabouts } = MAPS[map];
  facts = { humps: streets.humps.map((h) => h[0]), centre: streets.centre, crossings: world.crossings, left: world.roadLeft, right: world.roadRight, ...(world.islands && { islands: world.islands }), ...(folder ? { limits: world.limits!, yards: yardsOn(map, L)!, buses: false, ...(oneWay && { oneWay }), ...(roundabouts && { roundabouts }), ...(route.data.beside && { paths: pathsOf(route), road: roadOf(route) }) } : {}) };
  // Lakštingalų g., the bridge, and the other places where the centre line announces a junction.
  junctions = streets.centre.flatMap(([a, kind], i): [number, number][] => (kind === 1 ? [[a, streets.centre[i + 1]?.[0] ?? route.length]] : []));
}
/** The same loop the other way round. */
export function turnBack() {
  [facts, route] = [mirroredFacts(facts, L), mirrored(route)]; [world.roadLeft, world.roadRight] = [facts.left!, facts.right!]; junctions = junctions.map(([a, b]) => [L - b, L - a]);
}
goTo('');
const { share } = DIESEL;
/** Whether the black BMW comes along. The rides in these tests are remembered for what once happened in them, and one more hurried driver would change that, so only its own tests ask for it. */
export function bmw(on: boolean) { DIESEL.share = on ? share : 0; }
bmw(false);
export const apart = (a: number, b: number) => ((((a - b) % L) + L * 1.5) % L) - L / 2;

export function dice(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Says yes to whoever is near, and at the bus stop to the first, second or third of the teams. */
export function join(t: Traffic, seed: number) { const o = t.offer; if (!o || o.asked) return; if (o.waits) t.choose(seed % t.meeting!.teams.length); else t.accept(); }

/** Half of a road on which two cars can just pass each other. */
const NARROW = 2.25;
type Being = Vehicle | Cyclist;
/** Metres right of the centre line to the edge of the asphalt, the bay at the teams' stop included. */
const kerb = (i: number, car = false) => { if (car && onPath(i * route.ds)) return halfAt(facts.paths![0]!, i * route.ds); const s = i * route.ds, bay = facts.yards?.[0].bay, k = bay ? bay.findIndex(([to]) => to > s) : 0; if (!bay || k < 1) return world.roadRight[i]!; const [a, from] = bay[k - 1]!, [b, to] = bay[k]!; return from + ((to - from) * (s - a)) / (b - a); };
/** Is that place where the loop follows a path for bikes, and the cars drive on the road beside it? */
const onPath = (s: number, more = 0) => !!facts.paths?.some((p) => s > p.from - more && s < p.to + more);
/** Metres between a car and a bike as they really lie on the ground, each on its own way. */
function between(c: Vehicle, b: { s: number; x: number }): number {
  const { len, wide } = sizeOf(c), a = (facts.road ?? route).at(c.s), p = route.at(b.s), e = p.x + p.dn * b.x - (a.x + a.dn * c.x), n = p.n - p.dx * b.x - (a.n - a.dx * c.x);
  let least = Infinity;
  for (const k of [-0.9, 0, 0.9]) { const x = e + p.dx * k, y = n + p.dn * k, along = x * a.dx + y * a.dn, aside = x * a.dn - y * a.dx; least = Math.min(least, Math.hypot(Math.max(0, Math.abs(along) - len / 2), Math.max(0, Math.abs(aside) - wide / 2))); }
  return least;
}
const isVehicle = (b: Being): b is Vehicle => 'kind' in b;

/** Rides on for some minutes and writes down everything that matters. Distances are the smallest gaps seen, in metres. Three riders in four say yes to every group they come near. */
export function ride(seed: number, minutes: number, pace: (t: number, s: number) => number, ghost: number | null = null, start = 2680, clock?: number, watch?: (what: string, gap: number, t: number, traffic: Traffic, s: number, v: number) => void) {
  const t = new Traffic(route, facts, dice(seed));
  // These rides are remembered for what happened in them, and that depends on how fast the groups roll. So they keep the air they were first ridden in.
  t.legs(220, { ...DEFAULT_RIDER, cda: 0.375 });
  if (clock !== undefined) t.clear(clock);
  const gap = { rider: Infinity, ghost: Infinity, cyclist: Infinity, bumper: Infinity, meeting: Infinity, elbow: Infinity, wheel: Infinity, edge: Infinity, squeeze: Infinity, pop: Infinity, joint: Infinity };
  const out = { gap, met: 0, overtaken: 0, most: 0, jolt: 0, fastest: 0, junction: 0, cyclistsMet: 0, along: 0, company: 0, buses: 0, halts: 0, skipped: 0, crew: 0, draft: 0, teams: new Set<string>(), blows: 0, tris: 0, passed: 0, waited: 0, mostCyclists: 0 };
  let s = start, g = start + (ghost ?? 0), v = 0, before = new Map<Being, { off: number; v: number; doors: number; stop: number; open: boolean }>();
  const dt = 1 / 30, down = new Set<Being>();
  /** How far off something in plain sight is; endless if hidden. A little generous, because a car goes at the very moment it is hidden. */
  const away = (off: number) => (t.hidden(s, s + off, 12.5) ? Infinity : Math.abs(off));
  for (let k = 0; k < minutes * 60 / dt; k++) {
    // Even a sprinter needs a moment to get going, and nobody stops dead.
    const time = k * dt;
    v = k ? v + Math.min(3 * dt, Math.max(-3 * dt, pace(time, s) - v)) : pace(0, s);
    s += v * dt; g += 8.6 * dt;
    const bikes: Bike[] = [{ s: route.wrap(s), v, x: t.rider.x }];
    if (ghost !== null) bikes.push({ s: route.wrap(g), v: 8.6, x: t.ghost.x });
    t.update(dt, route.wrap(s), v, bikes);
    if (seed % 4) join(t, seed);
    bikes[0]!.x = t.rider.x;
    if (bikes[1]) bikes[1].x = t.ghost.x;
    const note = (what: keyof typeof gap, value: number) => { if (value < gap[what]) gap[what] = value; watch?.(what, value, time, t, s, v); };
    const now: typeof before = new Map();
    for (const c of [...t.cars, ...t.cyclists] as Being[]) {
      const off = apart(c.s, s), old = before.get(c), i = Math.floor(route.wrap(c.s) / route.ds) % route.count, half = isVehicle(c) ? sizeOf(c).wide / 2 : 0.25;
      const stop = (c as { stop?: number }).stop ?? 0;
      now.set(c, { off, v: c.v, doors: isVehicle(c) ? c.doors : 0, stop, open: isVehicle(c) && (c.doors > 0.9 || (!!old?.open && stop === old.stop)) });
      if (!old) { if (k) note('pop', away(off)); } else {
        const passed = c.dir < 0 ? old.off > 0 && old.off < 50 && off <= 0 : old.off < 0 && old.off > -50 && off >= 0;
        if (passed && isVehicle(c)) {
          if (c.kind === 'bus') out.buses++;
          if (c.dir < 0) out.met++; else { out.overtaken++; if (junctions.some(([a, b]) => route.wrap(s) > a && route.wrap(s) < b)) out.junction++; }
        } else if (passed && c.dir < 0) out.cyclistsMet++;
        if (isVehicle(c) && c.kind === 'bus' && c.dir > 0 && old.off > 0 && old.off < 50 && off <= 0) out.passed++;
        if (isVehicle(c) && c.dir < 0 && (c as { waits?: boolean }).waits && c.v < 0.3) out.waited += dt;
        if (!isVehicle(c) && c.dir > 0 && Math.abs(off) < 8) out.company += dt;
        if (!isVehicle(c)) { if (c.team && c.dir > 0 && c.x < 4) out.teams.add(`${c.team} ${c.slot} ${c.look}`); if (c.blow > 0 && c.blow < 0.02) out.blows++; if (c.team && c.dir > 0 && c.x < 4 && Math.abs(off) < 12) out.crew += dt; if (c.solo === 'tri' && passed) out.tris++; }
        if (isVehicle(c) && c.doors >= 0.5 && old.doors < 0.5) out.halts++;
        if (stop !== old.stop && !old.open) { out.skipped++; watch?.('skipped', -9, time, t, s, v); }
        out.jolt = Math.max(out.jolt, Math.abs(c.v - old.v) / dt);
      }
      out.fastest = Math.max(out.fastest, c.v);
      // The crew waits on the pavement and rolls down from it where the road is widest.
      // Where the asphalt is too narrow for two cars, their outer wheels may run along its very edge.
      const edge = Math.min(Math.max(NARROW, kerb(i, isVehicle(c))) - (c.x + half), Math.max(NARROW, isVehicle(c) && onPath(i * route.ds) ? halfAt(facts.paths![0]!, i * route.ds) : world.roadLeft[i]!) + (c.x - half));
      if (!isVehicle(c) && c.x >= 3.4) down.add(c); else if (c.x + half + 0.1 <= world.roadRight[i]!) down.delete(c);
      // Whoever is just coming down over the bay of the bus has to be on the asphalt, and keeps clear of its edge once they are on the road itself.
      if (isVehicle(c) || c.x < 3.4) note('edge', down.has(c) ? edge + 0.1 : edge);
      if (isVehicle(c)) {
        // A bike is 1.8 m long; beside it only the gap to the side counts.
        const { len, wide } = sizeOf(c), side = (b: { s: number; x: number }) => (Math.abs(apart(c.s, b.s)) < len / 2 + 0.9 ? Math.abs(c.x - b.x) - wide / 2 : Infinity);
        // Somebody who couldn't wait any more creeps by along the edge while the rider is out beside a bus.
        if (onPath(route.wrap(c.s), 12)) for (const b of [bikes[0]!, ...t.cyclists]) { if (Math.abs(apart(b.s, c.s)) < 40) note('joint', between(c, b)); }
        else {
          note(c.dir < 0 && c.v < 6 && c.x < -1.8 && bikes[0]!.x < 0.4 ? 'squeeze' : 'rider', side(bikes[0]!));
          if (bikes[1]) note('ghost', side(bikes[1]));
          for (const b of t.cyclists) note('cyclist', side(b));
        }
        for (const o of t.cars) if (o !== c) {
          const between = Math.abs(apart(o.s, c.s)) - (sizeOf(o).len + len) / 2, beside = Math.abs(o.x - c.x) - (sizeOf(o).wide + wide) / 2;
          if (o.dir === c.dir) { if (beside < 0.15) note('bumper', between); } else if (between < 0) note('meeting', beside);
        }
      } else {
        if (Math.abs(off) < 1.88) note('elbow', Math.abs(c.x - t.rider.x));
        for (const o of t.cyclists) if (o !== c && Math.abs(apart(o.s, c.s)) < 1.9) note('wheel', Math.abs(o.x - c.x));
      }
    }
    for (const [c, o] of before) if (!now.has(c)) note('pop', away(o.off));
    out.draft += t.draft * dt;
    before = now;
    out.most = Math.max(out.most, t.cars.length);
    out.mostCyclists = Math.max(out.mostCyclists, t.cyclists.length);
  }
  return out;
}

/** Nobody was touched or cut up. */
export const LIMITS = { rider: 0.85, cyclist: 0.75, bumper: 1.3, meeting: 0.2, elbow: 0.75, wheel: 0.7, edge: 0.1, squeeze: 0.35, joint: 0.75 } as const;
export const safe = (r: ReturnType<typeof ride>, top = 80) => {
  for (const [what, least] of Object.entries(LIMITS)) expect(r.gap[what as keyof typeof LIMITS], what).toBeGreaterThan(least);
  expect(r.jolt).toBeLessThan(6);
  expect(r.fastest * 3.6).toBeLessThan(top);
};

/**
 * A rider with legs: speed comes from watts, hills and the shelter of others, as in the game. `watts` is told what the group is
 * doing; `accept` decides whether to ride along with one that is near. Looks at everybody ten times a second.
 */
export function pedal(seed: number, seconds: number, watts: (t: Traffic, time: number) => number, look: (t: Traffic, off: (c: Cyclist) => number, time: number, v: number) => void = () => {}, { start = 2680, accept = true, ftp = 220 } = {}) {
  const t = new Traffic(route, facts, dice(seed)), dt = 1 / 30;
  t.legs(ftp, DEFAULT_RIDER);
  let s = start, v = 0;
  for (let k = 0; k < seconds / dt; k++) {
    v = stepSpeed(v, watts(t, k * dt), route.grade(s), dt, { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * (1 - t.draft), pickup: t.training ? 1 : DEFAULT_RIDER.pickup });
    s += v * dt;
    t.update(dt, route.wrap(s), v, [{ s: route.wrap(s), v, x: t.rider.x }]);
    if (accept) join(t, seed);
    if (k % 3 === 0) look(t, (c) => apart(c.s, s), k * dt, v);
  }
  return t;
}
