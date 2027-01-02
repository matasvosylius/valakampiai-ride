/** Gathers what can be heard just now: where the camera stands among the woods, and who is around on the road. */
import * as THREE from 'three';
import type { Dog } from '../ride/dog';
import type { Cyclist, Vehicle } from '../ride/road-users';
import type { Route } from '../ride/route';
import type { Lads } from '../ride/lads';
import type { Party } from '../world/party';
import type { ScooterMan } from '../world/scooterman';
import type { Scene } from './soundscape';

const facing = new THREE.Vector3();

export function hear(camera: THREE.Object3D, way: Route, drive: Route, cars: readonly Vehicle[], bikes: readonly Cyclist[], own: Scene['own'], forest: (e: number, n: number) => number, wild: number, dog?: { of: Dog; along: Route } | null, party?: { are: Lads; figures: Party } | null, scooter?: ScooterMan | null): Scene {
  const { x, z } = camera.position, f = camera.getWorldDirection(facing), flat = Math.hypot(f.x, f.z) || 1;
  const spot = (s: number, right: number, on = way) => { const p = on.at(s); return { x: p.x + p.dn * right, z: -(p.n - p.dx * right) }; };
  // The trees around, not only the one overhead: the road itself is always open to the sky. They only count where it is wild.
  let woods = 0;
  if (wild > 0) for (const [e, n] of [[18, 0], [-18, 0], [0, 18], [0, -18], [40, 0], [-40, 0], [0, 40], [0, -40]] as const) woods += (wild * forest(x + e, -z + n)) / 8;
  return {
    ear: { x, z, fx: f.x / flat, fz: f.z / flat }, own, woods,
    cars: cars.map((c) => ({ id: c.kind + c.slot, kind: c.kind, ...spot(c.s, c.x, drive), v: c.v, doors: c.doors, horns: c.horns, ...(c.diesel && { diesel: true }) })),
    bikes: bikes.map((c) => ({ id: `bike${c.slot}`, ...spot(c.s, c.x), v: c.v, cadence: c.cadence, power: c.power, blow: c.blow })),
    ...(dog && { dog: { ...spot(dog.of.s, dog.of.x, dog.along), barks: dog.of.barks } }),
    ...(party && { party: { out: party.are.here, x: party.figures.at.x, z: party.figures.at.z, beat: party.figures.beat, men: party.are.both.map((l) => ({ ...spot(l.s, l.x, party.figures.route), word: l.word, said: l.said })) } }),
    ...(scooter?.man.here && { scooter: { x: scooter.at.x, z: scooter.at.z, beat: scooter.beat, v: scooter.man.v } }),
  };
}
