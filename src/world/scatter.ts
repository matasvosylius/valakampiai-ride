/**
 * Small things on the ground beside the country loop: wildflowers in drifts, stones on the shoulders, clods on ploughed land, sticks and cones along
 * the woods. What grows where follows the fields and woods of the map; the single flower or stone is made up. Loaded only for the long loop.
 */
import * as THREE from 'three';
import { MAP } from '../maps';
import type { WorldData } from './data';
import { onPhone } from './device';
import type { Environment } from './environment';
import { hex, inside, type RGB } from './buildings';
import { spare, unfinished } from './haste';
import { Shape, bothSides, type V3 } from './shape';
import { rng } from './treegen';
import type { WorldPart } from './types';
import { Batch, Land, Patches, noise, within, type Garden } from './understorey';

const CELL = 8, FAR = 62; // metres: the size of a square, and where the last of them has shrunk away
const { lerp, smoothstep } = THREE.MathUtils;

const STEM = hex('#5f7f35'), LEAF = hex('#56752f');
type Head = (s: Shape, at: V3, r: () => number, tilt: [number, number]) => void;
/** Some flowers of one kind that stand close together. `tall`: metres. */
function flowers(seed: number, many: number, tall: number, wide: number, head: Head, leaves = 5): THREE.BufferGeometry {
  const r = rng(seed), s = new Shape();
  for (let i = 0; i < many; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * wide, x = Math.cos(a) * d, z = Math.sin(a) * d, h = tall * (0.7 + 0.45 * r()), top: V3 = [x + (r() - 0.5) * h * 0.3, h, z + (r() - 0.5) * h * 0.3];
    s.stalk(x, z, top, 0.006, STEM, r() * 3.14);
    head(s, top, r, [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9]);
  }
  for (let i = 0; i < leaves; i++) { const a = r() * 6.283, l = tall * (0.3 + 0.3 * r()), x = (r() - 0.5) * wide, z = (r() - 0.5) * wide; s.stalk(x, z, [x + Math.cos(a) * l * 0.6, l * 0.8, z + Math.sin(a) * l * 0.6], 0.016, LEAF, a + 1.57); }
  return s.done();
}

const DAISY: Head = (s, at, _r, tilt) => { s.round(at, 0.032, 7, hex('#f3f2ea', 1.15), tilt, 0.002); s.round([at[0], at[1] + 0.007, at[2]], 0.010, 4, hex('#e8b820'), tilt); };
const CORNFLOWER: Head = (s, at, _r, tilt) => { s.round(at, 0.030, 6, hex('#4a62d8', 1.2), tilt, 0.012); s.round([at[0], at[1] + 0.004, at[2]], 0.009, 4, hex('#4a3a9c'), tilt, 0.006); };
const POPPY: Head = (s, at, _r, tilt) => { s.round(at, 0.042, 5, hex('#d8301c', 1.15), tilt, 0.022); s.round([at[0], at[1] + 0.006, at[2]], 0.009, 4, hex('#241a1c'), tilt); };
const YELLOW: Head = (s, at, r) => { for (let k = 0; k < 5; k++) s.round([at[0] + (r() - 0.5) * 0.07, at[1] + (r() - 0.5) * 0.03, at[2] + (r() - 0.5) * 0.07], 0.014, 5, hex('#e6bd1c', 1.1), [0, 0], 0.004); };
/** Cow parsley and yarrow: a flat plate of tiny white ones. */
const PLATE: Head = (s, at, r) => { for (let k = 0; k < 13; k++) { const a = k * 2.4, d = 0.014 * Math.sqrt(k) * (0.9 + 0.3 * r()), t = 0.86 + 0.2 * r(), c = hex('#e6e6d4'); s.round([at[0] + Math.cos(a) * d, at[1] - d * d * 6 + 0.006 * r(), at[2] + Math.sin(a) * d], 0.0085, 4, [c[0] * t, c[1] * t, c[2] * t], [r() - 0.5, r() - 0.5]); } };
/** Lupins: a candle of whorls, darker toward the tip. */
const LUPIN = (tones: string[]): Head => (s, at, r) => {
  const c = hex(tones[Math.floor(r() * tones.length)]!, 1.1);
  for (let k = 0; k < 10; k++) for (let j = 0; j < 5; j++) {
    const a = j * 1.257 + k * 0.63 + r() * 0.3, w = 0.034 * (1 - k / 12), y = at[1] - 0.12 + k * 0.027, m = (1.12 - k * 0.06) * (0.8 + 0.4 * r()), x = Math.cos(a), z = Math.sin(a), g: RGB = k > 7 ? [c[0] * 0.55 + 0.03, c[1] * 0.55 + 0.05, c[2] * 0.45] : [c[0] * m, c[1] * m, c[2] * m];
    s.tri([at[0] - z * 0.009, y, at[2] + x * 0.009], [at[0] + z * 0.009, y, at[2] - x * 0.009], [at[0] + x * w, y + 0.020, at[2] + z * w], g, [x * 0.6, 0.8, z * 0.6], [g[0] * 1.25, g[1] * 1.25, g[2] * 1.25]);
  }
};
/** Sorrel gone to seed: rusty spikes that stand over the grass. */
const SORREL: Head = (s, at, r) => { for (let k = 0; k < 7; k++) { const a = r() * 6.283, w = 0.012 * (1 - k / 9), y = at[1] - 0.12 + k * 0.03; s.tri([at[0] + Math.cos(a) * w, y, at[2] + Math.sin(a) * w], [at[0] - Math.cos(a) * w, y, at[2] - Math.sin(a) * w], [at[0], y + 0.06, at[2]], hex('#8a6244'), [0, 1, 0]); } };

/** Low broad leaves flat on bare ground: coltsfoot and plantain. */
function rosette(seed: number): THREE.BufferGeometry {
  const r = rng(seed), s = new Shape();
  for (let k = 0; k < 9; k++) {
    const a = k * 0.7 + r() * 0.4, l = 0.10 + 0.08 * r(), w = l * 0.36, c = Math.cos(a), q = Math.sin(a), tone = hex(r() < 0.5 ? '#6b8440' : '#5c7838'), mid: V3 = [c * l * 0.55, 0.035 + 0.03 * r(), q * l * 0.55], tip: V3 = [c * l, 0.015, q * l];
    for (const k2 of [-1, 1]) { const e: V3 = [mid[0] - q * w * k2, mid[1] - 0.008, mid[2] + c * w * k2]; s.tri([0, 0, 0], e, mid, tone, [0, 1, 0]); s.tri(mid, e, tip, tone, [0, 1, 0]); }
  }
  return s.done();
}
function stick(seed: number, long: number, thick: number, twigs: number): THREE.BufferGeometry {
  const r = rng(seed), s = new Shape(), bark = hex('#6a5a4a');
  const rod = (a: V3, b: V3, t0: number, t1: number) => {
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / d, nz = (b[0] - a[0]) / d, ring = (p: V3, t: number): V3[] => [[p[0] + nx * t, p[1], p[2] + nz * t], [p[0], p[1] + t * 1.3, p[2]], [p[0] - nx * t, p[1], p[2] - nz * t]], A = ring(a, t0), B = ring(b, t1);
    for (let k = 0; k < 2; k++) { const tone = 0.8 + 0.4 * r(), c: RGB = [bark[0] * tone, bark[1] * tone, bark[2] * tone]; s.tri(A[k]!, A[k + 1]!, B[k]!, c); s.tri(B[k]!, A[k + 1]!, B[k + 1]!, c); }
  };
  let at: V3 = [-long / 2, 0.01, 0];
  for (let k = 0; k < 4; k++) {
    const to: V3 = [at[0] + long / 4, 0.01 + r() * thick * 2, at[2] + (r() - 0.5) * long * 0.12];
    rod(at, to, thick * (1 - k * 0.2), thick * (0.8 - k * 0.2));
    if (k < twigs) rod(to, [to[0] + long * 0.14, to[1] + 0.03 + r() * 0.08, to[2] + (r() < 0.5 ? -1 : 1) * long * (0.12 + 0.1 * r())], thick * 0.45, thick * 0.15);
    at = to;
  }
  return s.done();
}

/** A trunk the wind has thrown, half sunk in and mossy on top. */
function trunk(seed: number): THREE.BufferGeometry {
  const r = rng(seed), s = new Shape(), N = 7, bark = hex('#5d5146'), moss = hex('#5b6b34'), ring = (k: number): V3[] => Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.283, t = 0.15 - k * 0.02; return [-2.2 + k * 1.1, 0.08 + Math.sin(a) * t, Math.cos(a) * t + Math.sin(k * 1.7) * 0.06]; });
  for (let k = 0; k < 4; k++) { const A = ring(k), B = ring(k + 1); for (let i = 0; i < N; i++) { const j = (i + 1) % N, top = i >= 1 && i <= 2 && r() < 0.8, c = top ? moss : bark, d = 0.8 + 0.4 * r(), tone: RGB = [c[0] * d, c[1] * d, c[2] * d]; s.tri(A[i]!, B[i]!, A[j]!, tone); s.tri(A[j]!, B[i]!, B[j]!, tone); } }
  const end = ring(0), cut = hex('#a08055'); for (let i = 1; i + 1 < N; i++) s.tri(end[0]!, end[i]!, end[i + 1]!, cut);
  for (let k = 0; k < 5; k++) { const x = -1.2 + k * 0.65, a = r() * 2 - 1; s.tri([x - 0.03, 0.18, 0], [x + 0.03, 0.18, 0], [x + 0.15, 0.4 + 0.3 * r(), a * 0.4], bark); }
  return s.done();
}
/** The heap that red wood ants pile up from needles in the pines. */
function anthill(seed: number): THREE.BufferGeometry { const s = new Shape(); s.lump(rng(seed), 0.62, 0.62, 0.66, hex('#6b4a2e'), 0.12); return s.done(); }

/** What there is, with the most of it that can lie in view at once. The order is that of KIND. */
const MADE: [THREE.BufferGeometry | (() => THREE.BufferGeometry), number][] = [
  [() => { const s = new Shape(); s.lump(rng(3), 1, 0.72, 0.85, hex('#9c958a')); return s.done(); }, 1500],
  [() => { const s = new Shape(); s.lump(rng(8), 1, 0.5, 0.7, hex('#8a7a68'), 0.36); return s.done(); }, 1100],
  [() => stick(5, 0.7, 0.011, 2), 420], [() => stick(9, 1.6, 0.022, 3), 160],
  [() => { const s = new Shape(); s.lump(rng(12), 0.022, 0.024, 0.036, hex('#6e4c31'), 0.4); return s.done(); }, 500],
  [() => rosette(4), 420],
  [() => trunk(31), 60], [() => anthill(33), 24],
  [() => flowers(21, 8, 0.50, 0.30, DAISY), 1000], [() => flowers(22, 5, 0.52, 0.24, CORNFLOWER), 600], [() => flowers(23, 4, 0.50, 0.24, POPPY), 420],
  [() => flowers(24, 5, 0.55, 0.24, YELLOW), 700], [() => flowers(25, 4, 0.85, 0.28, PLATE), 700],
  [() => flowers(26, 5, 0.72, 0.24, LUPIN(['#5b49b0', '#6a55bd', '#4c46a4', '#a86aa8']), 9), 600], [() => flowers(27, 5, 0.70, 0.20, SORREL), 500],
];
const KIND = { stone: 0, flat: 1, twig: 2, branch: 3, cone: 4, rosette: 5, trunk: 6, anthill: 7, daisy: 8, cornflower: 9, poppy: 10, yellow: 11, plate: 12, lupin: 13, sorrel: 14 } as const;

/** Which flower stands in a drift here: one or two kinds share each, as they do along a real verge. `corn`: beside a field of grain. */
export function flowerAt(drift: number, pick: number, shade: number, corn: boolean): number {
  if (corn && pick < 0.6) return pick < 0.38 ? KIND.cornflower : KIND.poppy;
  if (shade > 0.45) return drift < 0.55 ? KIND.lupin : KIND.plate;
  const here = drift < 0.36 ? [KIND.daisy, KIND.plate] : drift < 0.47 ? [KIND.plate, KIND.daisy] : drift < 0.56 ? [KIND.yellow, KIND.plate] : drift < 0.66 ? [KIND.lupin, KIND.daisy] : [KIND.yellow, KIND.sorrel];
  return here[pick < 0.72 ? 0 : 1]!;
}

export async function buildScatter(env: Environment, data: WorldData, density: number, garden?: Garden): Promise<WorldPart & { setDensity(d: number): void }> {
  const object = new THREE.Group(), land = await Land.of(data, garden), { route, paving } = data, few = onPhone() ? 0.3 : 1;
  object.name = 'scatter';
  const cropAt = (e: number, n: number) => (data.long ? Math.round(data.long.sun.at(e, n, 2, 0) / 32) : 0);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  env.patch(mat, {
    key: 'scatter', translucent: 0.2,
    // They grow out of the ground as the rider comes near. The three numbers of an instance: how bright, how brown, how far it is seen.
    extend: (s) => {
      bothSides(s);
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        transformed *= 1.0 - smoothstep(instanceColor.b * 55.0, instanceColor.b * 100.0, distance(root.xz, cameraPosition.xz));`)
        .replace('#include <color_vertex>', 'vColor = color * instanceColor.r * mix(vec3(1.0), vec3(0.62, 0.45, 0.31), instanceColor.g);');
    },
  });
  /** How far each kind reaches from its middle, in metres at size 1. */
  const wide: number[] = [];
  const batches = MADE.map(([make, cap]) => {
    const shape = typeof make === 'function' ? make() : make, p = shape.getAttribute('position'); let far = 0;
    for (let i = 0; i < p.count; i++) far = Math.max(far, Math.hypot(p.getX(i), p.getZ(i)));
    wide.push(far);
    const m = Batch.mesh(shape, mat, Math.ceil(cap * few), true); object.add(m); return new Batch([m]);
  });

  // Mown verges, by point of the loop and side: nothing tall flowers there.
  const cut = [new Float32Array(route.count), new Float32Array(route.count)] as const;
  for (const [s0, s1, side, w] of paving.info.mown ?? []) for (let s = s0; s < s1; s += route.ds) cut[side > 0 ? 0 : 1][route.wrapIndex(Math.round(s / route.ds))] = w;
  const near = new Map<number, number[]>(), square = (e: number, n: number) => Patches.key(Math.floor(e / 24), Math.floor(n / 24));
  for (let i = 0; i < route.count; i++) { const k = square(route.data.x[i]!, route.data.n[i]!), l = near.get(k); if (l) l.push(i); else near.set(k, [i]); }
  /** Metres to the asphalt of the loop and whether the verge is mown there; null farther than about 24 m from it. */
  const verge = (e: number, n: number): { gap: number; mown: boolean } | null => {
    let best = -1, d = 26 ** 2;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of near.get(square(e + a * 24, n + b * 24)) ?? []) { const q = (route.data.x[i]! - e) ** 2 + (route.data.n[i]! - n) ** 2; if (q < d) { d = q; best = i; } }
    if (best < 0) return null;
    const p = route.at(best * route.ds), side = (n - p.n) * p.dx - (e - p.x) * p.dn > 0 ? 1 : -1, gap = Math.sqrt(d) - data.roadHalfAt(best * route.ds, side);
    return { gap, mown: cut[side > 0 ? 0 : 1][best]! > gap };
  };

  const kept = paving.info.tidy ?? 0, tidy = within(kept ? paving.info.lawns.slice(-kept) : []);
  const water = (data.meta.ponds ?? []).map(({ ring }) => { const x = ring.map((p) => p[0]), y = ring.map((p) => p[1]); return { ring, e0: Math.min(...x), e1: Math.max(...x), n0: Math.min(...y), n1: Math.max(...y) }; });

  let patches = new Patches(CELL), made = new Set<number>(), dense = density;
  const q = new THREE.Quaternion(), pos = new THREE.Vector3(), size3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const sow = (a: number, b: number) => {
    const r = rng(Math.imul(a, 83492791) ^ Math.imul(b, 29996224)), items: Parameters<Patches['add']>[0] = [], mid = verge((a + 0.5) * CELL, -(b + 0.5) * CELL);
    if (!mid) return;
    const wet = water.filter((w) => w.e1 > a * CELL && w.e0 < (a + 1) * CELL && w.n1 > -(b + 1) * CELL && w.n0 < -b * CELL);
    const tries = Math.round(230 * dense), row = Math.max(1, Math.round(Math.sqrt(tries)));
    for (let i = 0; i < tries; i++) {
      const x = (a + ((i % row) + r()) / row) * CELL, z = (b + ((Math.floor(i / row) % row) + r()) / row) * CELL, e = x, n = -z, roll = r(), pick = r(), size = r(), turn = r() * 6.283, tone = r(), rank = r();
      if (paving.gap(e, n) < 0.06 || data.bare?.(e, n)) continue;
      const v = verge(e, n);
      if (!v || v.gap < 0.06 || v.gap > 22 || wet.some((w) => inside(w.ring, e, n))) continue;
      const crop = cropAt(e, n), sand = land.sand(e, n) > 0.5 || paving.dirtGap(e, n) < 0.05, trim = tidy(e, n), forest = land.forest(e, n);
      let kind = -1, s = 1, reach = lerp(FAR, 24, Math.sqrt(rank)), brown = 0;
      if (crop === 3 && MAP.wild) continue; // a beach
      if (sand || (v.gap < 0.7 && roll < 0.5)) {
        // Mostly grit; few stones as large as a fist.
        if (pick < 0.80 && roll < 0.75) { kind = pick < 0.45 ? KIND.stone : KIND.flat; s = 0.010 + 0.022 * size + 0.055 * size ** 9; reach = Math.min(reach, 12 + s * 900); brown = tone * 0.25; } else if (sand && pick > 0.93 && v.gap > 0.5) { kind = KIND.rosette; s = lerp(0.7, 1.5, size); }
      } else if (crop === 5) {
        if (roll < 0.55) { kind = pick < 0.5 ? KIND.stone : KIND.flat; s = 0.03 + 0.06 * size * size; brown = 1; reach = Math.min(reach, 40); } // clods
      } else if (land.garden(e, n, 0.6)) continue;
      else if (crop > 0 && crop < 6) {
        // Flowers stand along the rim of the grain and hardly ever inside.
        if (roll < 0.05 && crop <= 3) { kind = pick < 0.6 ? KIND.cornflower : KIND.poppy; s = lerp(1.2, 1.6, size); }
      } else if (forest > 0.5 && land.depth(e, n) > 1.5 && !trim) {
        if (roll < 0.10) kind = pick < 0.52 ? KIND.cone : pick < 0.9 ? KIND.twig : KIND.branch;
        if (roll > 0.9975 && land.depth(e, n) > 4) kind = land.broad(e, n) < 0.4 && pick < 0.22 ? KIND.anthill : KIND.trunk;
        if (kind === KIND.cone) reach = Math.min(reach, 22); else if (kind >= KIND.trunk) reach = FAR;
        s = lerp(0.7, 1.3, size); brown = kind === KIND.cone || kind >= KIND.trunk ? 0 : tone * 0.3;
      } else if (v.mown || trim) {
        // Only daisies low in the grass.
        if (roll < 0.30 * smoothstep(noise(e / 5 + 9, n / 5), 0.42, 0.65)) { kind = KIND.daisy; s = lerp(0.26, 0.4, size); reach = Math.min(reach, 34); }
        else if (roll > 0.985 && noise(e / 11 + 40, n / 11) > 0.66) { kind = KIND.stone; s = 0.08 + 0.09 * size; brown = 1; } // molehills
      } else if (v.gap > 0.9 && land.atStop(e, n, 7) === false) {
        const drift = noise(e / 27 + 70, n / 27), thick = smoothstep(noise(e / 6.5 + 20, n / 6.5) * 0.7 + noise(e / 2.1, n / 2.1 + 20) * 0.3, 0.42, 0.62), corn = [[5, 0], [-5, 0], [0, 5], [0, -5]].some(([u, w]) => { const c = cropAt(e + u!, n + w!); return c >= 1 && c <= 3; });
        if (roll < (0.05 + 0.60 * thick) * smoothstep(v.gap, 0.9, 1.8)) { kind = flowerAt(drift, pick, land.cover(e, n), corn); s = lerp(1.25, 1.65, size) * lerp(0.62, 1, smoothstep(v.gap, 1, 3)); } // over the tips of the grass
      }
      if (kind < 0) continue;
      const stone = kind <= KIND.flat;
      if (!stone && paving.gap(e, n) < wide[kind]! * s) continue; // no flower and no log hangs over asphalt or a pavement
      const m = new THREE.Matrix4().compose(pos.set(x, data.heightAt(e, n) + (stone ? s * 0.12 : 0), z), q.setFromAxisAngle(up, turn), size3.set(s, s, s));
      items.push({ x, y: 0, z, kind, m, c: new THREE.Color(lerp(0.75, 1.2, tone), brown, reach / 100) });
    }
    patches.add(items.sort((p, t) => t.c.b - p.c.b)); // far-reaching ones first, see update()
  };

  const last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), was = new THREE.Vector3(), span = Math.ceil(FAR / CELL) + 1;
  let queue: { a: number; b: number; d: number }[] = [], centre = '';
  /** A few squares for each picture, the nearest first; right after a jump all of those close by at once. */
  const extend = (x: number, z: number): boolean => {
    const a0 = Math.floor(x / CELL), b0 = Math.floor(z / CELL), here = `${a0},${b0}`;
    if (here !== centre) {
      centre = here; queue = [];
      for (let a = a0 - span; a <= a0 + span; a++) for (let b = b0 - span; b <= b0 + span; b++) { const d = Math.hypot(a - a0, b - b0); if (d <= span && !made.has(Patches.key(a, b))) queue.push({ a, b, d: d + ((a - a0) * look.x + (b - b0) * look.z < 0 ? 5 : 0) }); }
      queue.sort((p, t) => t.d - p.d);
      if (made.size > 1200) for (const k of made) if (Math.hypot(Math.floor(k / 4096) - 1024 - a0, (k % 4096) - 1024 - b0) > span + 5) { made.delete(k); patches.drop(k); }
    }
    if (!queue.length) return false;
    unfinished();
    const jumped = queue.at(-1)!.d < span * 0.3, until = spare(0.8);
    for (let i = 0; queue.length && (jumped || i < 1 || performance.now() < until); i++) { const c = queue.pop()!; made.add(Patches.key(c.a, c.b)); sow(c.a, c.b); }
    return jumped;
  };
  const update = (camera: THREE.PerspectiveCamera) => {
    camera.getWorldDirection(look).setY(0).normalize();
    if (!extend(camera.position.x, camera.position.z) && last.distanceToSquared(camera.position) < 4 && look.dot(was) > 0.99) return;
    last.copy(camera.position); was.copy(look);
    const wide = Math.cos(Math.min(Math.PI, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.2));
    for (const b of batches) b.n = 0;
    for (const p of patches.around(last.x, last.z, FAR, look, wide)) {
      const closest = Math.hypot(p.x - last.x, p.z - last.z) - CELL * 0.71 - 4;
      for (let i = 0; i < p.kind.length; i++) {
        const reach = p.col[i * 3 + 2]! * 100;
        if (reach < closest) break;
        if (Math.hypot(p.pos[i * 3]! - last.x, p.pos[i * 3 + 2]! - last.z) < reach + 4) batches[p.kind[i]!]!.push(p, i);
      }
    }
    for (const b of batches) b.done();
  };
  return { object, update, setDensity: (d) => { if (d === dense) return; dense = d; patches = new Patches(CELL); made = new Set(); centre = ''; last.set(1e9, 0, 0); } };
}
