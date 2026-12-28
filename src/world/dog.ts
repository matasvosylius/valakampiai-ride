/** The small dog of a farm: a mongrel of 37 cm at the shoulder with a curled tail, modelled from distance fields, with bones to run on and a coat of short hair. */
import * as THREE from 'three';
import { gallops, type Dog, type Mood } from '../ride/dog';
import { footing } from './footing';
import { F, PI, V, clamp, ease, lerp, smooth, type V3 } from './skeleton';
import { cone, ellipsoid, normals, skinOf, smin, type Field, type Mesh } from './solid';
import type { WorldContext } from './types';

/** Where the joints are when it stands, as [name, parent, forward, up, right]. */
const JOINTS = [
  ['body', '', 0, 0.3, 0], ['chest', 'body', 0.02, 0.32, 0], ['rump', 'body', -0.05, 0.32, 0],
  ['neck', 'chest', 0.17, 0.335, 0], ['head', 'neck', 0.255, 0.43, 0], ['jaw', 'head', 0.3, 0.436, 0], ['earR', 'head', 0.262, 0.487, 0.036], ['earL', 'head', 0.262, 0.487, -0.036],
  ['tail', 'rump', -0.255, 0.35, 0], ['tail2', 'tail', -0.315, 0.42, 0], ['tail3', 'tail2', -0.29, 0.495, 0],
  ['fR', 'chest', 0.125, 0.285, 0.05], ['fR2', 'fR', 0.085, 0.19, 0.052], ['fR3', 'fR2', 0.105, 0.08, 0.05],
  ['fL', 'chest', 0.125, 0.285, -0.05], ['fL2', 'fL', 0.085, 0.19, -0.052], ['fL3', 'fL2', 0.105, 0.08, -0.05],
  ['hR', 'rump', -0.185, 0.3, 0.048], ['hR2', 'hR', -0.135, 0.19, 0.056], ['hR3', 'hR2', -0.235, 0.1, 0.054],
  ['hL', 'rump', -0.185, 0.3, -0.048], ['hL2', 'hL', -0.135, 0.19, -0.056], ['hL3', 'hL2', -0.235, 0.1, -0.054],
] as const;
type Joint = (typeof JOINTS)[number][0];
const joint = Object.fromEntries(JOINTS.map(([n, , f, y, x]) => [n, F(f, y, x)])) as Record<Joint, V3>;
/** Which skin each bone moves: a line from the joint to here, and how thick the flesh is around it. */
const REACH: Partial<Record<Joint, [V3, number]>> = {
  chest: [F(0.16, 0.3), 0.085], rump: [F(-0.2, 0.305), 0.07], body: [F(-0.03, 0.31), 0.03], neck: [F(0.235, 0.405), 0.05], head: [F(0.36, 0.445), 0.042], jaw: [F(0.375, 0.42), 0.012],
  earR: [F(0.268, 0.535, 0.052), 0.012], earL: [F(0.268, 0.535, -0.052), 0.012], tail: [F(-0.31, 0.412), 0.016], tail2: [F(-0.295, 0.488), 0.018], tail3: [F(-0.225, 0.5), 0.02],
  fR: [F(0.088, 0.195, 0.052), 0.028], fR2: [F(0.105, 0.09, 0.05), 0.016], fR3: [F(0.13, 0.018, 0.05), 0.015], fL: [F(0.088, 0.195, -0.052), 0.028], fL2: [F(0.105, 0.09, -0.05), 0.016], fL3: [F(0.13, 0.018, -0.05), 0.015],
  hR: [F(-0.14, 0.2, 0.056), 0.038], hR2: [F(-0.228, 0.108, 0.054), 0.018], hR3: [F(-0.205, 0.018, 0.054), 0.014], hL: [F(-0.14, 0.2, -0.056), 0.038], hL2: [F(-0.228, 0.108, -0.054), 0.018], hL3: [F(-0.205, 0.018, -0.054), 0.014],
};

/** The trunk with head, legs and tail; the lower jaw, which opens; one ear, right for `k` = 1. */
function shape(): { trunk: Field; jaw: Field; ear: (k: number) => Field } {
  const c = (a: V3, b: V3, ra: number, rb: number) => cone(a, b, ra, rb), e = ellipsoid;
  const trunk = [e(F(0.075, 0.283), 0.071, 0.092, 0.135), c(F(0, 0.292), F(-0.15, 0.31), 0.068, 0.058), e(F(-0.19, 0.31), 0.064, 0.07, 0.082), e(F(0.165, 0.292), 0.052, 0.062, 0.05), e(F(0.09, 0.345), 0.036, 0.03, 0.09)];
  const neck = [c(F(0.15, 0.325), F(0.245, 0.425), 0.061, 0.046)];
  const head = [e(F(0.283, 0.458), 0.046, 0.042, 0.053), c(F(0.31, 0.449), F(0.383, 0.439), 0.031, 0.0195), e(F(0.305, 0.4725), 0.033, 0.02, 0.028), c(F(0.29, 0.436), F(0.318, 0.43), 0.026, 0.019)], chin = c(F(0.3, 0.427), F(0.373, 0.4275), 0.0205, 0.0135);
  const tail = [c(F(-0.245, 0.342), F(-0.315, 0.415), 0.023, 0.02), c(F(-0.315, 0.415), F(-0.298, 0.49), 0.02, 0.022), c(F(-0.298, 0.49), F(-0.225, 0.505), 0.022, 0.013)];
  const limbs = [1, -1].map((k) => {
    const fore = [c(F(0.125, 0.29, 0.046 * k), F(0.085, 0.192, 0.052 * k), 0.041, 0.0235), c(F(0.085, 0.192, 0.052 * k), F(0.105, 0.082, 0.05 * k), 0.0215, 0.0135), c(F(0.105, 0.082, 0.05 * k), F(0.113, 0.026, 0.05 * k), 0.0135, 0.0135), e(F(0.127, 0.0155, 0.05 * k), 0.0175, 0.0155, 0.026)];
    const hind = [c(F(-0.185, 0.295, 0.044 * k), F(-0.137, 0.195, 0.056 * k), 0.053, 0.03), c(F(-0.137, 0.195, 0.056 * k), F(-0.234, 0.102, 0.054 * k), 0.028, 0.0145), c(F(-0.234, 0.102, 0.054 * k), F(-0.217, 0.024, 0.054 * k), 0.0145, 0.0125), e(F(-0.202, 0.0155, 0.054 * k), 0.0175, 0.0155, 0.026)];
    return { fore, hind };
  });
  const join = (list: Field[], k: number): Field => (x, y, z) => { let d = list[0]!(x, y, z); for (let i = 1; i < list.length; i++) d = smin(d, list[i]!(x, y, z), k); return d; };
  const parts: [Field, number][] = [[join(trunk, 0.05), 0.04], [join(neck, 0.02), 0.045], [join(head, 0.022), 0.03], [join(tail, 0.015), 0.022], ...limbs.flatMap(({ fore, hind }): [Field, number][] => [[join(fore, 0.016), 0.032], [join(hind, 0.018), 0.036]])];
  return {
    // Under the upper lip there is room for the jaw.
    trunk: (x, y, z) => { let d = 1; for (const [f, k] of parts) d = smin(d, f(x, y, z), k); return Math.max(d, -Math.max(y - 0.4335, 0.319 + z)); },
    jaw: (x, y, z) => Math.max(chin(x, y, z), y - 0.4325),
    // Thin and three-cornered, turned half outward, with the tip falling forward.
    ear: (k) => {
      const co = Math.cos(0.75), si = Math.sin(0.75), leaf = c(V(0, 0, 0), V(0, 0.034, 0), 0.0235, 0.0165), tip = c(V(0, 0.034, 0), V(0, 0.034, 0.024), 0.0165, 0.005);
      return (x, y, z) => {
        const u = x * k - 0.036 - (y - 0.48) * 0.3, f = -z - 0.262, a = u * co - f * si, t = u * si + f * co, h = y - 0.484, over = Math.max(0, t);
        return smin(leaf(a, h, (t - h * h * 4) * 3.4) / 2.3, tip(a, 0.034 + (h - 0.036 + over * 0.45) * 3.4, t) / 2.3, 0.005);
      };
    },
  };
}

/** Distance from a point to the line a–b. */
const beside = (p: V3, a: V3, b: V3) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(ab.multiplyScalar(t).add(a)); };
const wave = (x: number, y: number, z: number) => Math.sin(x * 61 + 1.3) * Math.sin(y * 47 + z * 29) * 0.6 + Math.sin(x * 23 - z * 37 + 0.7) * Math.sin(y * 71 + x * 13) * 0.4;

const TAN = new THREE.Color('#96683a'), DARK = new THREE.Color('#2b2019'), CREAM = new THREE.Color('#d8c8ab'), BLACK = new THREE.Color('#0d0b0a'), PINK = new THREE.Color('#8a4a46');
/** Tan, with a dark back and muzzle and a pale chest, belly and paws. */
function coat(p: V3, up: number): THREE.Color {
  const f = -p.z, { x, y } = p, w = wave(x, y, p.z), out = TAN.clone();
  const back = smooth(0.05, 0.6, up + w * 0.12) * smooth(0.285, 0.325, y + w * 0.01) * smooth(0.24, 0.15, f + w * 0.015);
  out.lerp(DARK, 0.92 * back);
  const under = Math.max(smooth(0.275, 0.235, y + w * 0.012) * smooth(0.075, 0.04, Math.abs(x)) * smooth(0.18, 0.2, y), smooth(0.15, 0.2, f + w * 0.015) * smooth(0.4, 0.34, y) * smooth(0.055, 0.03, Math.abs(x)) * smooth(0.2, 0.24, y));
  out.lerp(CREAM, 0.85 * under);
  out.lerp(CREAM, 0.8 * smooth(0.062, 0.035, y + w * 0.01));
  if (f < -0.22 && y > 0.34) out.lerp(DARK, 0.9 * smooth(0.345, 0.375, y));
  if (f < -0.215 && y > 0.35) out.lerp(CREAM, 0.75 * smooth(-0.262, -0.235, f) * smooth(0.46, 0.49, y));
  if (y > 0.405 && f > 0.29) { out.lerp(DARK, 0.8 * smooth(0.322, 0.352, f + w * 0.006) * smooth(0.425, 0.435, y)); out.lerp(CREAM, 0.5 * smooth(0.434, 0.424, y)); }
  return out.multiplyScalar(0.95 + 0.07 * w);
}

const SHELLS = 9;
interface Pelt { body: THREE.BufferGeometry; hair: THREE.BufferGeometry }
/** The skin with its weights and colours, and the same skin again and again for the hair. */
export function pelt(h = 0.0085): Pelt {
  const { trunk, jaw, ear } = shape(), at = V(0, 0, 0), names = JOINTS.map((j) => j[0]), nth = (name: Joint) => names.indexOf(name);
  /** By how much every bone moves a point, the four strongest. */
  const pulled = (p: V3) => {
    const near = names.map((name, k) => {
      const to = REACH[name], side = /R[23]?$/.test(name) ? 1 : /L[23]?$/.test(name) ? -1 : 0;
      if (!to || (side && p.x * side < 0.004) || /^(jaw|ear)/.test(name) || (/^[fh][RL]/.test(name) && p.y > 0.33)) return { k, w: 0 };
      return { k, w: Math.pow(Math.max(0.004, beside(p, joint[name], to[0]) - to[1] + 0.012), -3.2) };
    }).sort((a, b) => b.w - a.w).slice(0, 4), sum = near.reduce((a, q) => a + q.w, 0);
    return near.map((q) => ({ k: q.k, w: q.w / sum }));
  };
  const one = (a: Joint, b: Joint, t: number) => [{ k: nth(a), w: 1 - t }, { k: nth(b), w: t }];
  interface Part { mesh: Mesh; bones: (p: V3) => { k: number; w: number }[]; tint: (p: V3, up: number) => THREE.Color; long: (p: V3, up: number) => number }
  const parts: Part[] = [
    { mesh: skinOf(trunk, V(-0.1, -0.01, -0.42), V(0.1, 0.57, 0.36), h), bones: pulled, tint: (p, up) => (up < -0.5 && -p.z > 0.325 && p.y > 0.42 ? PINK.clone().multiplyScalar(0.35) : coat(p, up)), long: (p) => {
      const f = -p.z;
      // Long on the neck, the breeches and the tail, short on the face and the legs.
      return f > 0.3 && p.y > 0.4 ? 0.0022 : 0.0045 + 0.012 * smooth(0.16, 0.24, p.y) * smooth(0.27, 0.22, f) + 0.012 * smooth(-0.24, -0.27, f) * smooth(0.33, 0.37, p.y) + 0.007 * smooth(0.13, 0.19, f) * smooth(0.42, 0.38, p.y) * smooth(0.24, 0.28, p.y);
    } },
    { mesh: skinOf(jaw, V(-0.03, 0.4, -0.4), V(0.03, 0.445, -0.27), h * 0.5), bones: () => one('jaw', 'head', 0), tint: (_, up) => (up > 0.6 ? PINK.clone().multiplyScalar(0.5) : CREAM.clone().lerp(TAN, 0.35)), long: (_, up) => (up > 0.3 ? 0 : 0.002) },
    ...([1, -1] as const).map((k): Part => ({ mesh: skinOf(ear(k), V(k > 0 ? 0 : -0.1, 0.45, -0.33), V(k > 0 ? 0.1 : 0, 0.56, -0.21), h * 0.42), bones: (p) => one('head', k > 0 ? 'earR' : 'earL', smooth(0.484, 0.504, p.y)), tint: (p) => DARK.clone().lerp(TAN, 0.7 * smooth(0.52, 0.49, p.y)), long: () => 0.0035 })),
  ];
  const many = parts.reduce((a, q) => a + q.mesh.p.length / 3, 0), spots = new Float32Array(many * 3), n = new Float32Array(many * 3), color = new Float32Array(many * 3), index = new Uint16Array(many * 4), weight = new Float32Array(many * 4), long = new Float32Array(many), faces: number[] = [];
  let i = 0;
  for (const part of parts) {
    const own = normals(part.mesh), first = i, all = part.mesh.p.length / 3;
    for (let q = 0; q < all; q++, i++) {
      at.fromArray(part.mesh.p, q * 3).toArray(spots, i * 3);
      for (let a = 0; a < 3; a++) n[i * 3 + a] = own[q * 3 + a]!;
      part.tint(at, own[q * 3 + 1]!).toArray(color, i * 3); long[i] = part.long(at, own[q * 3 + 1]!);
      part.bones(at).forEach((b, j) => { index[i * 4 + j] = b.k; weight[i * 4 + j] = b.w; });
    }
    for (const q of part.mesh.i) faces.push(first + q);
  }
  const make = (times: number) => {
    const g = new THREE.BufferGeometry(), again = <T extends Float32Array | Uint16Array>(a: T, make: (n: number) => T) => { const out = make(a.length * times); for (let k = 0; k < times; k++) out.set(a, k * a.length); return out; }, floats = (k: number) => new Float32Array(k);
    g.setAttribute('position', new THREE.BufferAttribute(again(spots, floats), 3)); g.setAttribute('normal', new THREE.BufferAttribute(again(n, floats), 3)); g.setAttribute('color', new THREE.BufferAttribute(again(color, floats), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(again(index, (k) => new Uint16Array(k)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(again(weight, floats), 4));
    const idx: number[] = []; for (let k = 0; k < times; k++) for (const i of faces) idx.push(i + k * many); g.setIndex(idx);
    if (times > 1) { g.setAttribute('aLong', new THREE.BufferAttribute(again(long, floats), 1)); g.setAttribute('aShell', new THREE.BufferAttribute(Float32Array.from({ length: many * times }, (_, i) => (Math.floor(i / many) + 1) / times), 1)); }
    g.boundingSphere = new THREE.Sphere(V(0, 0.3, 0), 0.75);
    return g;
  };
  return { body: make(1), hair: make(SHELLS) };
}

/** What moves it: angles of the joints in radians. A positive one swings what hangs from the joint forward. */
export type Pose = Partial<Record<Joint, [pitch: number, yaw?: number, roll?: number]>> & { up: number };
/** `at` is how far it is through a stride, `v` its speed; `bark` runs from 0 to 1 and back with every bark; `t` are seconds that go by. */
export function pose(o: { at: number; v: number; mood: Mood; bark: number; gaze: number; t: number }): Pose {
  const { at, v, bark, gaze, t } = o, run = gallops(v), go = clamp(v / 0.8, 0, 1), c = (k: number) => Math.cos(2 * PI * (at + k)), out: Pose = { up: 0 };
  /** One leg: how far it swings, and how much it folds while it is brought forward. */
  const leg = (name: 'fR' | 'fL' | 'hR' | 'hL', trot: number, gallop: number) => {
    const k = run > 0.5 ? gallop : trot, swing = c(k), fold = Math.max(0, -Math.sin(2 * PI * (at + k))), reach = lerp(lerp(0.26, 0.42, clamp(v / 3, 0, 1)), 0.82, run) * go, bend = lerp(0.62, 1.05, run) * go * fold, fore = name[0] === 'f';
    out[name] = [swing * reach + (fore ? -0.25 * bend : 0.42 * bend) + (fore ? 0.05 : -0.06) * run];
    out[`${name}2`] = [fore ? 0.95 * bend : -1.0 * bend];
    out[`${name}3`] = [fore ? -1.5 * bend + 0.25 * reach * Math.max(0, -swing) : 0.85 * bend - 0.3 * reach * Math.max(0, -swing)];
  };
  // At a trot the legs work in crossed pairs, at a gallop first the hind ones and then the front ones.
  leg('fR', 0, 0.46); leg('hL', 0.02, 0); leg('fL', 0.5, 0.58); leg('hR', 0.52, 0.1);
  const bend = c(0.05) * run, breath = Math.sin(t * 5) * 0.012 * (1 - go);
  out.up = run * (0.022 + 0.026 * c(0.02)) + (1 - run) * go * 0.008 * Math.cos(4 * PI * at) - 0.006 * bark;
  out.body = [0.05 * run * Math.sin(2 * PI * at + 0.5) - 0.05 * bark];
  out.chest = [-0.2 * bend + breath + 0.05 * bark]; out.rump = [0.3 * bend];
  const alert = o.mood === 'chase' || o.mood === 'bay' || o.mood === 'watch' ? 1 : 0;
  out.neck = [-0.28 * run * (1 - 0.4 * bark) + 0.12 * bend + 0.1 * bark + 0.1 * (1 - go) * alert, -gaze * 0.45];
  out.head = [0.22 * run - 0.08 * bend + 0.32 * bark, -gaze * 0.55, gaze * 0.12];
  out.jaw = [-0.62 * bark - 0.1 * run - 0.05 * alert];
  const flap = run * 0.35 * Math.max(0, c(0.3)) + bark * 0.25;
  out.earR = [-0.35 * run - flap * 0.6, 0, -flap * 0.7]; out.earL = [-0.35 * run - flap * 0.6, 0, flap * 0.7];
  const wag = (1 - run) * Math.sin(t * (alert ? 15 : 7)) * (alert ? 0.4 : 0.22);
  out.tail = [0.55 * run + 0.12 * bend, wag]; out.tail2 = [0.5 * run + 0.1 * c(0.2) * run, wag * 0.7]; out.tail3 = [0.4 * run, wag * 0.5];
  return out;
}

/** The hair is drawn up to here, metres; the dog itself up to there. */
const COMBED = 16, SEEN = 170;

export class DogFigure {
  readonly object = new THREE.Group();
  private bones = {} as Record<Joint, THREE.Bone>;
  private hair: THREE.SkinnedMesh;
  private lying = V(0, 0, 0);
  private t = 0;
  private v = 0;
  private level = 0;

  /** `combed`: with its hair, for devices that can afford it. */
  constructor(private ctx: WorldContext, private combed = true) {
    const { body, hair } = pelt(combed ? 0.0085 : 0.0115), rest = new THREE.Group(), all: THREE.Bone[] = [];
    for (const [name, parent, f, y, x] of JOINTS) { const b = new THREE.Bone(); b.name = name; b.position.copy(F(f, y, x)); if (parent) { b.position.sub(joint[parent as Joint]); this.bones[parent as Joint].add(b); } else { rest.add(b); this.lying.copy(b.position); } this.bones[name] = b; all.push(b); }
    rest.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(all), skin = (g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean) => { const s = new THREE.SkinnedMesh(g, m); s.bind(skeleton, new THREE.Matrix4()); s.castShadow = shadow; s.receiveShadow = true; s.frustumCulled = false; rest.add(s); return s; };
    skin(body, ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { key: 'dog' }), true);
    this.hair = skin(hair, ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { key: 'dog hair', extend: (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLong; attribute float aShell; varying float vShell; varying vec3 vRoot;')
        // Combed back and a little down.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = aShell; vRoot = position; transformed += aLong * (normal * aShell + vec3(0.0, -0.35, 0.95) * aShell * aShell * 0.8);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vShell; varying vec3 vRoot;
        float tuft(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vRoot * vec3(620.0, 620.0, 430.0), cell = floor(q); float thick = tuft(cell), lock = tuft(floor(vRoot * vec3(95.0, 95.0, 60.0)));
          if (thick * (0.72 + 0.4 * lock) < vShell * vShell * 0.92 + 0.08) discard;
          diffuseColor.rgb *= (0.45 + 0.75 * vShell) * (0.82 + 0.36 * thick); }`);
    } }), false);
    // A wet nose, two dark eyes that catch the light, and a tongue.
    const wet = ctx.patch(new THREE.MeshPhysicalMaterial({ color: BLACK, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }), { key: 'dog eyes' }), ball = new THREE.SphereGeometry(1, 14, 10), put = (parent: Joint, m: THREE.Material, at: V3, r: V3) => { const q = new THREE.Mesh(ball, m); q.position.copy(at).sub(joint[parent]); q.scale.copy(r); q.castShadow = false; q.receiveShadow = true; this.bones[parent].add(q); };
    put('head', wet, F(0.401, 0.4445), V(0.0105, 0.0075, 0.007));
    // Each eye sits in the skin, wherever that is.
    const { trunk } = shape();
    for (const k of [1, -1]) { let x = 0.05; while (x > 0 && trunk(x * k, 0.4635, -0.3235) > 0) x -= 0.0005; put('head', wet, F(0.3235, 0.4635, (x - 0.003) * k), V(0.0068, 0.0068, 0.0068)); }
    put('jaw', ctx.patch(new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.45 }), { key: 'dog tongue' }), F(0.35, 0.433), V(0.0095, 0.003, 0.03));
    this.object.add(rest);
    this.object.visible = false;
  }

  /** `s` and `x` along the map's own route. */
  drive(dog: Dog, camera: THREE.Camera, dt: number) {
    const { object, ctx } = this, p = ctx.route.at(dog.s), e = p.x + p.dn * dog.x, n = p.n - p.dx * dog.x, far = Math.hypot(e - camera.position.x, -n - camera.position.z);
    object.visible = far < SEEN;
    if (!object.visible) return;
    this.t += dt; this.v = ease(this.v, dog.v, dt * 8);
    // On asphalt or grass, whichever is under it, and level with the slope.
    const under = (f: number) => { const way = ctx.way; const back = way !== ctx.route, s = dog.s + Math.cos(dog.heading) * f, x = dog.x + Math.sin(dog.heading) * f; return footing(ctx, back ? ctx.route.length - s : s, back ? -x : x); }, front = under(0.12), rear = under(-0.2);
    this.level = ease(this.level, Math.atan2(front - rear, 0.32), dt * 10);
    object.position.set(e, (front + rear) / 2, -n);
    object.rotation.set(this.level, Math.atan2(-p.dx, p.dn) - dog.heading, 0, 'YXZ');
    this.hair.visible = this.combed && far < COMBED;
    const { since } = dog, bark = since < 0.05 ? since / 0.05 : Math.max(0, 1 - (since - 0.05) / 0.13);
    this.strike(pose({ at: dog.stride % 1, v: this.v, mood: dog.mood, bark, gaze: dog.gaze, t: this.t }));
  }

  strike(now: Pose) {
    for (const [name] of JOINTS) { const [pitch, yaw = 0, roll = 0] = now[name] ?? [0]; this.bones[name].rotation.set(pitch, yaw, roll, 'YXZ'); }
    this.bones.body.position.set(this.lying.x, this.lying.y + now.up, this.lying.z);
  }
}
