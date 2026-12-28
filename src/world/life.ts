/**
 * Life in the fields beside the country loop: cows, storks and crows, hay bales, a tractor, hunting towers. Which field has what is worked out by
 * tools/ruda/life.py from the fields noted along the road; where each one stands in it is made up. Loaded only for the long loop.
 */
import * as THREE from 'three';
import type { WorldData } from './data';
import { hex, mul, type RGB } from './buildings';
import type { Environment } from './environment';
import { Shape, bothSides, type V3 } from './shape';
import { rng } from './treegen';
import type { WorldPart } from './types';
import { Batch, Land, noise, type Garden } from './understorey';

/** [east, north, compass heading it looks, what] */
export type Living = [number, number, number, string];

const BLACK = hex('#1d1c1c'), WHITE = hex('#e4e1d8'), PINK = hex('#c79a8c'), HORN = hex('#8d8374'), WOOD = hex('#6f6353'), GALV = hex('#a3a7a8'), RUBBER = hex('#1c1d1e'), STRAW = hex('#cbbd84');

/** All of them look along +z, feet at 0. */
function cow(seed: number, pose: 'grazes' | 'lies', red: boolean): THREE.BufferGeometry {
  const s = new Shape(), r = rng(seed), low = pose === 'lies' ? -0.66 : 0, coat = red ? hex('#6b3420') : BLACK, x0 = r() * 40;
  // Patches of white with sharp edges, as Holsteins have them; the red ones have hardly any.
  const hide = (_a: number, _o: V3, at: V3): RGB => (red ? (at[1] < 0.72 + low && noise(x0 + at[2] * 3, 1) > 0.5 ? WHITE : coat) : noise(x0 + at[2] * 2.1 + (at[0] > 0 ? 9 : 0), at[1] * 2.3) > 0.52 || at[1] < 0.66 + low ? WHITE : coat);
  s.loft([[0, 1.12, -1.02, 0.10, 0.13], [0, 1.10, -0.92, 0.25, 0.28], [0, 1.06, -0.62, 0.30, 0.33], [0, 1.00, -0.25, 0.33, 0.37], [0, 0.99, 0.10, 0.34, 0.38], [0, 1.03, 0.42, 0.27, 0.36], [0, 1.08, 0.66, 0.19, 0.28], [0, 1.09, 0.80, 0.12, 0.18]].map((p) => [p[0]!, p[1]! + low, p[2]!, p[3]!, p[4]!]), 11, hide);
  if (pose === 'grazes') {
    for (const [z, k] of [[0.52, -1], [0.44, 1], [-0.74, -1], [-0.84, 1]] as const) {
      const hind = z < 0, step = (r() - 0.5) * 0.22, tone = (a: number): RGB => (a > 0.92 ? HORN : a > 0.35 || !red ? WHITE : coat);
      s.loft([[k * 0.17, 0.90, z, 0.10, hind ? 0.17 : 0.12], [k * 0.18, 0.62, z + (hind ? -0.05 : 0.02), 0.058, 0.075], [k * 0.18, 0.46, z + (hind ? -0.09 : 0.02) + step * 0.4, 0.046, 0.052], [k * 0.18, 0.12, z + step, 0.034, 0.036], [k * 0.18, 0, z + step + 0.02, 0.052, 0.058]], 6, tone);
    }
    s.loft([[0, 0.72, -0.55, 0.13, 0.12], [0, 0.60, -0.52, 0.11, 0.09], [0, 0.55, -0.52, 0.04, 0.03]], 7, PINK);
    s.loft([[0, 1.12, 0.66, 0.15, 0.24], [0, 0.92, 0.98, 0.11, 0.19], [0, 0.62, 1.20, 0.09, 0.13], [0, 0.46, 1.27, 0.10, 0.11]], 8, hide);
    s.loft([[0, 0.50, 1.24, 0.09, 0.11], [0, 0.38, 1.33, 0.10, 0.12], [0, 0.20, 1.42, 0.066, 0.08], [0, 0.10, 1.46, 0.062, 0.06]], 8, (a) => (a > 0.85 ? PINK : a > 0.4 && !red ? WHITE : coat));
    for (const k of [-1, 1]) s.loft([[k * 0.08, 0.48, 1.24, 0.03, 0.03], [k * 0.17, 0.50, 1.22, 0.045, 0.02], [k * 0.24, 0.47, 1.21, 0.015, 0.01]], 5, coat);
  } else {
    for (const k of [-1, 1]) { s.loft([[k * 0.22, 0.20, 0.42, 0.09, 0.10], [k * 0.24, 0.08, 0.72, 0.06, 0.06], [k * 0.18, 0.06, 0.45, 0.04, 0.04]], 6, WHITE); s.loft([[k * 0.30, 0.24, -0.60, 0.13, 0.17], [k * 0.38, 0.10, -0.25, 0.07, 0.08], [k * 0.36, 0.05, -0.55, 0.04, 0.04]], 6, hide); }
    s.loft([[0, 0.50, 0.66, 0.14, 0.24], [0, 0.72, 0.92, 0.10, 0.17], [0, 0.90, 1.08, 0.09, 0.12]], 8, hide);
    s.loft([[0, 0.96, 1.02, 0.09, 0.10], [0, 0.94, 1.16, 0.10, 0.12], [0, 0.83, 1.36, 0.066, 0.08], [0, 0.79, 1.44, 0.062, 0.06]], 8, (a) => (a > 0.85 ? PINK : a > 0.4 && !red ? WHITE : coat));
    for (const k of [-1, 1]) s.loft([[k * 0.08, 0.98, 1.08, 0.03, 0.03], [k * 0.17, 0.99, 1.06, 0.045, 0.02], [k * 0.24, 0.96, 1.05, 0.015, 0.01]], 5, coat);
  }
  s.loft([[0, 1.18 + low, -1.00, 0.03, 0.03], [0.02, 0.95 + low, -1.10, 0.02, 0.02], [0.03, Math.max(0.12, 0.55 + low), -1.10, 0.018, 0.018], [0.03, Math.max(0.05, 0.38 + low), -1.09, 0.045, 0.045], [0.03, Math.max(0.02, 0.24 + low), -1.08, 0.01, 0.01]], 5, (a) => (a > 0.6 ? WHITE : coat));
  return s.done();
}
function stork(): THREE.BufferGeometry {
  const s = new Shape(), leg = hex('#b8412a'), white = hex('#efede6');
  for (const [k, z] of [[-1, 0.10], [1, -0.08]] as const) s.loft([[k * 0.045, 0.62, 0, 0.020, 0.020], [k * 0.045, 0.32, z * 0.4 - 0.03, 0.012, 0.012], [k * 0.045, 0, z, 0.010, 0.010]], 4, leg);
  s.loft([[0, 0.60, -0.40, 0.02, 0.02], [0, 0.64, -0.24, 0.09, 0.08], [0, 0.68, -0.04, 0.13, 0.13], [0, 0.72, 0.14, 0.11, 0.12], [0, 0.79, 0.24, 0.05, 0.06]], 9, (a) => (a < 0.3 ? BLACK : white));
  for (const k of [-1, 1]) s.loft([[k * 0.10, 0.60, -0.42, 0.012, 0.03], [k * 0.13, 0.65, -0.20, 0.025, 0.08], [k * 0.13, 0.71, 0.05, 0.02, 0.07]], 5, (a) => (a < 0.62 ? BLACK : white));
  s.loft([[0, 0.78, 0.22, 0.05, 0.06], [0, 0.92, 0.30, 0.032, 0.035], [0, 1.02, 0.30, 0.03, 0.032], [0, 1.07, 0.34, 0.040, 0.040], [0, 1.06, 0.40, 0.022, 0.024]], 7, white);
  s.loft([[0, 1.06, 0.39, 0.016, 0.018], [0, 0.98, 0.58, 0.004, 0.005]], 5, leg);
  return s.done();
}
function crow(): THREE.BufferGeometry {
  const s = new Shape(), c = hex('#17171b');
  s.loft([[0, 0.13, -0.24, 0.03, 0.008], [0, 0.16, -0.12, 0.045, 0.035], [0, 0.19, 0, 0.065, 0.065], [0, 0.23, 0.09, 0.05, 0.055], [0, 0.28, 0.13, 0.035, 0.04], [0, 0.28, 0.17, 0.028, 0.03]], 7, c);
  s.loft([[0, 0.28, 0.17, 0.014, 0.016], [0, 0.26, 0.23, 0.004, 0.004]], 4, hex('#3a3936'));
  for (const k of [-1, 1]) s.loft([[k * 0.025, 0.14, 0.01, 0.008, 0.008], [k * 0.025, 0, 0.02, 0.008, 0.008]], 3, c);
  return s.done();
}
/** A round bale, 1.2 m wide and as high, lying on its side: hay under a net, or silage in white film. */
function bale(film: boolean): THREE.BufferGeometry {
  const s = new Shape(), N = 18, R = 0.62, skin = film ? hex('#dfe2df') : STRAW, end = film ? hex('#d3d7d4') : hex('#bfae74'), line: [number, number, number, number, number][] = [[-0.60, R - 0.05, 0, R * 0.94, R * 0.94], [-0.56, R - 0.05, 0, R, R], [-0.2, R - 0.05, 0, R * 1.01, R * 1.01], [0.2, R - 0.05, 0, R * 1.01, R * 1.01], [0.56, R - 0.05, 0, R, R], [0.60, R - 0.05, 0, R * 0.94, R * 0.94]];
  s.loft(line, N, (_a, _o, at) => mul(skin, film ? 0.94 + 0.12 * noise(at[0] * 9, at[1] * 4) : 0.72 + 0.56 * noise(at[0] * 26, at[1] * 5 + at[2] * 5)), false);
  // The ends show how it was rolled up.
  for (const k of [-1, 1]) for (let j = 0; j < 4; j++) for (let i = 0; i < N; i++) {
    const p = (ring: number, a: number): V3 => { const q = (a / N) * 6.283, t = (R * 0.94 * ring) / 4; return [k * (0.60 + 0.02 * (4 - ring)), R - 0.05 + Math.sin(q) * t, Math.cos(q) * t]; }, tone = mul(end, (film ? 0.97 : 0.78) + (j % 2 ? 0.16 : 0) * (film ? 0.2 : 1) + 0.12 * noise(i * 0.9, j * 3));
    s.tri(p(j, i), p(j + 1, i), p(j + 1, i + 1), tone, [k, 0, 0]); if (j) s.tri(p(j, i), p(j + 1, i + 1), p(j, i + 1), tone, [k, 0, 0]);
  }
  return s.done();
}
/** Where hunters wait for deer and boar: a small cabin on four splayed legs with a ladder. */
function tower(): THREE.BufferGeometry {
  const s = new Shape(), old = mul(WOOD, 0.95), dark = mul(WOOD, 0.6), pole = (a: V3, b: V3, t: number) => s.loft([[...a, t, t], [...b, t * 0.85, t * 0.85]], 5, old), H = 3.4;
  for (const x of [-1, 1]) for (const z of [-1, 1]) pole([x * 1.15, -0.3, z * 1.15], [x * 0.72, H, z * 0.72], 0.075);
  for (const [v, t] of [[1.0, 1.0], [2.2, 0.86]] as const) { for (const z of [-1, 1]) pole([-t, v, z * t], [t, v, z * t], 0.045); for (const x of [-1, 1]) pole([x * t, v, -t], [x * t, v, t], 0.045); }
  for (const x of [-1, 1]) { pole([x * 1.0, 0.95, -1], [x * 0.78, 3.2, 0.78], 0.04); pole([-1, 0.95, x], [0.78, 3.2, x * 0.78], 0.04); }
  s.block([-0.9, H, -0.9], [0.9, H + 0.08, 0.9], dark);
  // Boards with a gap to look and shoot through.
  for (const [a, b] of [[H + 0.08, H + 0.95], [H + 1.35, H + 1.75]] as const) for (let k = 0; k < 9; k++) { const u = -0.84 + k * 0.187, c = mul(WOOD, 0.8 + 0.5 * noise(k * 3.1, a)); for (const z of [-0.86, 0.82]) s.block([u, a, z], [u + 0.176, b, z + 0.04], c); for (const x of [-0.86, 0.82]) s.block([x, a, u], [x + 0.04, b, u + 0.176], c); }
  for (const x of [-0.84, 0.8]) for (const z of [-0.84, 0.8]) s.block([x, H, z], [x + 0.07, H + 1.8, z + 0.07], dark);
  s.block([-0.80, H + 0.95, -0.80], [0.80, H + 1.35, -0.78], hex('#15130f')); // dark inside
  for (let k = 0; k < 5; k++) { const z = -1.15 + k * 0.46, y = H + 1.78 + k * 0.09; s.block([-1.1, y, z], [1.1, y + 0.05, z + 0.47], mul(hex('#4a4b48'), 0.9 + 0.2 * (k % 2))); }
  for (const x of [-0.26, 0.26]) pole([x, -0.1, -2.1], [x, H + 0.2, -0.92], 0.04);
  for (let k = 1; k < 10; k++) pole([-0.26, k * 0.35, -2.1 + k * 0.125], [0.26, k * 0.35, -2.1 + k * 0.125], 0.028);
  return s.done();
}
/** Stones gathered from the field and left at its edge, with weeds between them. */
function stones(): THREE.BufferGeometry {
  const s = new Shape(), r = rng(71);
  for (let k = 0; k < 34; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 1.6, w = 0.13 + 0.26 * r() * r() + 0.05, tone = mul(hex(['#8f8a80', '#9c9486', '#77746e', '#87695a'][Math.floor(r() * 4)]!), 0.8 + 0.3 * r());
    s.lump(r, w, w * (0.6 + 0.2 * r()), w * (0.7 + 0.25 * r()), tone, 0.34, [Math.cos(a) * d * 1.3, Math.max(0, 0.7 - d * 0.45) * r() + w * 0.2, Math.sin(a) * d]);
  }
  return s.done();
}
function tractor(): THREE.BufferGeometry {
  const s = new Shape(), blue = hex('#2d5fa3'), grey = hex('#55585a'), pane = hex('#2c3a42');
  const wheel = (x: number, z: number, R: number, w: number) => { s.loft([[x - w, R, z, R * 0.86, R * 0.86], [x - w * 0.8, R, z, R, R], [x + w * 0.8, R, z, R, R], [x + w, R, z, R * 0.86, R * 0.86]], 16, RUBBER); for (const k of [-1, 1]) s.loft([[x + k * w, R, z, R * 0.55, R * 0.55], [x + k * w * 1.05, R, z, R * 0.5, R * 0.5]], 12, hex('#c9c4ae')); };
  for (const x of [-0.9, 0.9]) { wheel(x, -0.75, 0.84, 0.24); wheel(x * 0.92, 1.45, 0.56, 0.18); s.loft([[x, 1.0, -1.55, 0.27, 0.04], [x, 1.55, -1.3, 0.27, 0.04], [x, 1.76, -0.75, 0.27, 0.04], [x, 1.55, -0.1, 0.27, 0.04]], 4, blue); }
  s.block([-0.34, 0.72, 0.1], [0.34, 1.5, 2.05], blue); s.block([-0.30, 0.78, 2.05], [0.30, 1.42, 2.08], hex('#1b1d1f')); s.block([-0.42, 0.55, -1.2], [0.42, 1.05, 1.7], grey);
  s.block([-0.66, 1.0, -1.25], [0.66, 1.5, 0.1], blue); s.block([-0.64, 1.5, -1.22], [0.64, 2.52, 0.06], pane); s.block([-0.72, 2.52, -1.32], [0.72, 2.68, 0.2], hex('#d9d8d2'));
  for (const x of [-0.67, 0.61]) for (const z of [-1.25, 0.02]) s.block([x, 1.5, z], [x + 0.06, 2.55, z + 0.06], blue);
  s.loft([[0.42, 1.4, 1.0, 0.04, 0.04], [0.42, 2.35, 1.0, 0.035, 0.035]], 7, RUBBER);
  // The harrow behind it.
  s.block([-0.05, 0.6, -2.6], [0.05, 0.72, -1.2], grey); for (const z of [-2.7, -3.4, -4.1]) { s.block([-1.9, 0.50, z - 0.05], [1.9, 0.60, z + 0.05], hex('#a8402c')); for (let k = 0; k < 13; k++) s.loft([[-1.8 + k * 0.3, 0.52, z, 0.02, 0.02], [-1.8 + k * 0.3, 0.0, z - 0.12, 0.015, 0.015]], 4, grey); }
  for (const x of [-1.2, 1.2]) s.block([x - 0.05, 0.50, -4.15], [x + 0.05, 0.62, -2.6], hex('#a8402c'));
  return s.done();
}
/** An old bathtub on the pasture, for water. */
function trough(): THREE.BufferGeometry { const s = new Shape(); s.loft([[0, 0.28, -0.80, 0.30, 0.20], [0, 0.26, -0.70, 0.36, 0.26], [0, 0.26, 0.60, 0.36, 0.26], [0, 0.28, 0.76, 0.28, 0.20]], 10, (_a, o) => (o[1] > 0.7 ? hex('#3c4a4c') : hex('#cfcdc4'))); return s.done(); }
/** A plastic post of an electric fence with seven metres of its tape. */
function fence(): THREE.BufferGeometry { const s = new Shape(); for (const z of [0, 7]) s.loft([[0, -0.3, z, 0.012, 0.012], [0, 1.05, z, 0.010, 0.010]], 4, WHITE); for (const v of [0.6, 0.95]) for (const w of [-1, 1]) { const a: V3 = [0, v, 0], b: V3 = [0, v - 0.03, 7], c: V3 = [0, v + 0.014, 7], d: V3 = [0, v + 0.014, 0]; if (w > 0) { s.tri(a, b, c, WHITE, [1, 0, 0]); s.tri(a, c, d, WHITE, [1, 0, 0]); } } s.block([-0.02, 0.93, -0.02], [0.02, 0.98, 0.02], GALV); return s.done(); }

/** What can be drawn: its shape, what may grow under it (numbers of CROPS), and the metres from which nobody sees it any more. */
const KINDS: Record<string, { make: () => THREE.BufferGeometry; on: number[]; reach: number; sizes?: [number, number] }> = {
  cow: { make: () => cow(5, 'grazes', false), on: [0, 7], reach: 420, sizes: [0.92, 1.06] }, 'red cow': { make: () => cow(11, 'grazes', true), on: [0, 7], reach: 420, sizes: [0.9, 1.04] },
  'lying cow': { make: () => cow(17, 'lies', false), on: [0, 7], reach: 420, sizes: [0.92, 1.06] }, stork: { make: stork, on: [0, 5, 7], reach: 260 }, crow: { make: crow, on: [5], reach: 150, sizes: [0.9, 1.15] },
  bale: { make: () => bale(false), on: [0, 7], reach: 650, sizes: [0.95, 1.05] }, film: { make: () => bale(true), on: [0, 7], reach: 650 }, tower: { make: tower, on: [0, 1, 2, 3, 4, 5, 6, 7], reach: 900 },
  stones: { make: stones, on: [0, 1, 2, 3, 5, 6, 7], reach: 300, sizes: [0.8, 1.3] }, tractor: { make: tractor, on: [5], reach: 700 }, trough: { make: trough, on: [0, 7], reach: 200 }, fence: { make: fence, on: [0, 6, 7], reach: 220 },
};
/** Metres that each needs free of trees and houses. */
const ROOM = 3;

export async function buildLife(env: Environment, data: WorldData, garden?: Garden): Promise<WorldPart> {
  const object = new THREE.Group(), land = await Land.of(data, garden), all = data.paving.info.life ?? [];
  object.name = 'life';
  const cropAt = (e: number, n: number) => (data.long ? Math.round(data.long.sun.at(e, n, 2, 0) / 32) : 0);
  const free = (e: number, n: number) => land.toHouse(e, n) > 12 && data.paving.gap(e, n) > ROOM && data.paving.dirtGap(e, n) > 0.5 && [[0, 0], [ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]].every(([a, b]) => land.cover(e + a!, n + b!) < 0.3);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  env.patch(material, { key: 'life', extend: bothSides });
  const sets = Object.entries(KINDS).map(([name, kind]) => {
    const put = all.filter((q) => q[3] === name && kind.on.includes(cropAt(q[0], q[1])) && free(q[0], q[1])), r = rng(name.length * 97 + 5), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const mats = put.map(([e, n, way]) => { const s = kind.sizes ? THREE.MathUtils.lerp(...kind.sizes, r()) : 1, y = data.heightAt(e, n) - (name === 'cow' || name === 'red cow' ? 0.04 : 0.02); return new THREE.Matrix4().compose(new THREE.Vector3(e, y, -n), q.setFromAxisAngle(up, Math.PI - (way * Math.PI) / 180), new THREE.Vector3(s, s, s)).clone(); });
    return { kind, put, mats };
  }).filter((s) => s.put.length).map((s) => {
    const mesh = Batch.mesh(s.kind.make(), material, s.put.length, false);
    mesh.castShadow = true;
    object.add(mesh);
    return { ...s, mesh };
  });
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    object,
    /** Every few metres: only what is near enough to be made out. */
    update(camera) {
      if (last.distanceToSquared(camera.position) < 36) return;
      last.copy(camera.position);
      for (const { kind, put, mats, mesh } of sets) {
        let n = 0;
        put.forEach(([e, m], i) => { if ((e - last.x) ** 2 + (m + last.z) ** 2 < kind.reach ** 2) mesh.setMatrixAt(n++, mats[i]!); });
        mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = n > 0;
      }
    },
  };
}
