/** Where to stand for a picture of the rider with friends: ahead of them and to the side, so that every face is in it, also of whoever sits on the rider's wheel. */
import * as THREE from 'three';
import type { Route } from '../ride/route';

/** Metres along the road and across it, + ahead and to the right. */
export interface Spot { s: number; x: number }
export interface Pose { from: THREE.Vector3; to: THREE.Vector3; fov: number }

/** Friends further off than this are too small beside the rider. Metres. */
export const REACH = 25;
/** From somebody at the front to the camera, and to the side, metres. */
const AHEAD = 5, MOST = 15, ASIDE = 2.8, UP = 1.45;
/** How high a helmet gets, and how far elbows and wheels reach from the middle. */
const HEAD = 1.8, WIDE = 0.45;
/** Room around them. More at the top, for the names. */
const ROOM = 1.22;
const NARROW = 12, WIDEST = 74;

const on = (way: Route, s: number, x: number, up: number) => { const p = way.at(s); return new THREE.Vector3(p.x + p.dn * x, p.z + up, -(p.n - p.dx * x)); };
const span = (all: readonly Spot[]) => Math.max(...all.map((a) => a.s)) - Math.min(...all.map((a) => a.s));
const distance = (long: number) => Math.min(MOST, AHEAD + 0.6 * long);

/** The stretch of road that has to be clear of cars and of others, from behind the last one to behind the camera. */
export function stretch(all: readonly Spot[]): [number, number] {
  const last = Math.min(...all.map((a) => a.s));
  return [last - 1, last + span(all) + distance(span(all)) + 3];
}

/** What the picture is worth: more friends first, then how close together they are. */
export const worth = (all: readonly Spot[]) => all.length - 1 + (1 - Math.min(1, span(all) / REACH));

/** `all`: the rider and the friends. `aspect`: width by height. Null where a bend would put trees between them. */
export function pose(way: Route, all: readonly Spot[], aspect: number): Pose | null {
  const [from] = stretch(all), long = span(all), first = Math.max(...all.map((a) => a.s)), far = distance(long);
  const a = way.at(from + 1), b = way.at(first + far);
  if (a.dx * b.dx + a.dn * b.dn < 1 - 0.6 / (long + far)) return null;
  const middle = all.reduce((sum, p) => sum + p.x, 0) / all.length, eye = on(way, first + far, middle - ASIDE, UP);
  // Everything that has to be in it, as angles from the camera.
  const back = on(way, first, middle, 0).sub(eye), zero = Math.atan2(back.x, back.z), turns: number[] = [], tilts: number[] = [];
  for (const p of all) for (const [dx, up] of [[-WIDE, 0], [WIDE, 0], [-WIDE, HEAD], [WIDE, HEAD]] as const) {
    const v = on(way, p.s, p.x + dx, up).sub(eye), t = Math.atan2(v.x, v.z) - zero;
    turns.push(Math.atan2(Math.sin(t), Math.cos(t)));
    tilts.push(Math.atan2(v.y, Math.hypot(v.x, v.z)));
  }
  const mid = (n: number[]) => (Math.min(...n) + Math.max(...n)) / 2, half = (n: number[]) => (Math.max(...n) - Math.min(...n)) / 2;
  const turn = zero + mid(turns), tilt = mid(tilts), need = Math.max(Math.tan(half(tilts)), Math.tan(half(turns)) / aspect) * ROOM;
  const to = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)).multiplyScalar(10).add(eye);
  return { from: eye, to, fov: Math.min(WIDEST, Math.max(NARROW, 2 * Math.atan(need) * THREE.MathUtils.RAD2DEG)) };
}

/** “With Jonas and Ona” */
export function withNames(names: readonly string[]) {
  const [a, b, ...more] = names;
  return `With ${more.length ? `${a}, ${b} and ${more.length} more` : b ? `${a} and ${b}` : a}`;
}
