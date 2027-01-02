/** Everything underfoot at the crossroads of the long loops: paving of every kind up to its kerb, strips one can feel, concrete borders, manholes and drains. And the sports ground of the school. */
import * as THREE from 'three';
import { Buf, canvas, canvasTexture, seeded, type RGB } from './buildings';
import type { WorldData } from './data';
import type { Environment } from './environment';
import { KERB_H } from './footing';
import { streetMap, type Surface } from './ground';
import { laidGlsl, strewnGlsl, tarredGlsl } from './paths';
import { NOISE } from './noise.glsl';
import { resample, slabTexture } from './streets';
import { small, texture } from './textures';

type P2 = [number, number]; // east, north
type V3 = [number, number, number];
type Layer = [shape: Buf, look: THREE.Material, name: string, reach: number];

/** Where a flat piece is compared with the ground under it: one with four corners, and one with three. */
const MIDDLES = [[0.5, 0.5], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]] as const, CORNERS = [[1 / 3, 1 / 3], [0.5, 0], [0, 0.5], [0.5, 0.5], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]] as const;
/** In the order of KINDS in tools/loop/crossroads.py. */
const enum Kind { Pavers, Slabs, Tar, Setts, Yellow, Red, Rubber, Turf, Chips, RedTar, PaleSetts, DarkTar }
const KINDS = 15;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** `high`: how much of its height the kerb keeps at a place, see streets.ts. */
export function crossroads(env: Environment, data: WorldData, surface: Surface, high: (e: number, n: number) => number): Layer[] {
  const { info } = data.paving, gap = (e: number, n: number) => data.paving.asphaltGap(e, n), layers = Array.from({ length: KINDS }, () => new Buf());
  // Where a kerb stands: a path without one lies level with the grass.
  const kerb = new Map<number, P2[]>(), cell = (e: number, n: number) => Math.floor(e / 3) * 100003 + Math.floor(n / 3);
  for (const line of info.kerbs) for (const q of resample(line, 1.5)) { const k = cell(q[0], q[1]), list = kerb.get(k); if (list) list.push(q); else kerb.set(k, [q]); }
  const kerbed = (e: number, n: number): number => {
    let least = 9;
    for (const x of [-3, 0, 3]) for (const y of [-3, 0, 3]) for (const [a, b] of kerb.get(cell(e + x, n + y)) ?? []) least = Math.min(least, Math.hypot(a - e, b - n));
    return 1 - smooth(1.1, 2.4, least);
  };
  /** Level with the kerb beside it, and a few steps further on level with the grass. On the road itself: setts and paved ways in. */
  const top = (e: number, n: number): number => {
    const g = gap(e, n), ground = surface.at(e, n) + 0.035;
    if (g < 0.02) return ground - 0.012;
    if (g > 2.6) return ground;
    const x = gap(e + 0.3, n) - gap(e - 0.3, n), y = gap(e, n + 0.3) - gap(e, n - 0.3), l = Math.hypot(x, y) || 1, a = e - (x / l) * (g + 0.1), b = n - (y / l) * (g + 0.1);
    const stone = surface.at(a, b) + KERB_H * high(a, b) * kerbed(a, b) - 0.006 + g * 0.012;
    return Math.max(ground, stone + (ground - stone) * smooth(0.7, 2.5, g));
  };

  for (const { k, a, o, p } of info.paved ?? []) {
    const into = layers[k]!, c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
    const height = k === Kind.Chips ? (e: number, n: number) => surface.at(e, n) + 0.045 : (e: number, n: number) => top(e, n) + (k > Kind.Setts ? 0.004 : 0);
    /** A flat piece by its corners, and any point of it: from the first corner, `u` towards the second and `v` towards the last. */
    type Piece = { e: number[]; n: number[]; y: number[] };
    const on = ({ length }: number[], q: number[], u: number, v: number) => (length === 4 ? (q[0]! * (1 - u) + q[1]! * u) * (1 - v) + (q[3]! * (1 - u) + q[2]! * u) * v : q[0]! * (1 - u - v) + q[1]! * u + q[2]! * v);
    const pieces: Piece[] = [];
    for (const flat of p) {
      const e: number[] = [], n: number[] = [];
      for (let i = 0; i < flat.length; i += 2) { e.push(o[0] + flat[i]! / 100); n.push(o[1] + flat[i + 1]! / 100); }
      const y = e.map((x, i) => height(x, n[i]!));
      if (e.length === 4) pieces.push({ e, n, y });
      else for (const t of THREE.ShapeUtils.triangulateShape(e.map((x, i) => new THREE.Vector2(x, n[i]!)), [])) pieces.push({ e: t.map((i) => e[i]!), n: t.map((i) => n[i]!), y: t.map((i) => y[i]!) });
    }
    // Loose stones follow every bump. Anything else does where the ground would come through it, and then all of it, so that no gaps open between its pieces.
    const pierced = ({ e, n, y }: Piece) => (e.length === 4 ? MIDDLES : CORNERS).some(([u, v]) => surface.at(on(e, e, u, v), on(e, n, u, v)) > on(e, y, u, v) - 0.012);
    const M = k === Kind.Chips || pieces.some(pierced) ? 4 : 1;
    for (const { e, n } of pieces) {
      const first = into.pos.length / 3, all = e.length === 4, nr = (i: number, j: number) => first + i * (M + 1) - (all ? 0 : (i * (i - 1)) / 2) + j; // in a triangle row i holds M + 1 - i points
      for (let i = 0; i <= M; i++) for (let j = 0; j <= (all ? M : M - i); j++) { const x = on(e, e, i / M, j / M), q = on(e, n, i / M, j / M); into.vert([x, height(x, q), -q], [0, 1, 0], x * c - q * s, x * s + q * c, [1, 1, 1]); }
      for (let i = 0; i < M; i++) for (let j = 0; j < (all ? M : M - i); j++) { into.idx.push(nr(i, j), nr(i + 1, j), nr(i, j + 1)); if (all || j < M - i - 1) into.idx.push(nr(i + 1, j), nr(i + 1, j + 1), nr(i, j + 1)); }
    }
  }

  // A border of concrete 8 cm wide, set on edge, holds the paving where no kerb does.
  const border = new Buf(), rnd = seeded(61), W = 0.04;
  for (const line of info.edging ?? []) {
    const p = resample(line, 3), row = p.map(([e, n], i) => {
      const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / l, y = (b[0] - a[0]) / l, h = top(e, n) + 0.012;
      return { x, y, v: ([[-W, -0.16], [-W, 0], [W, 0], [W, -0.16]] as const).map(([o, d]): V3 => [e + x * o, h + d, -(n + y * o)]) };
    });
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i]!, b = row[i + 1]!, t = 0.8 + rnd() * 0.25, tint: RGB = [t, t * 0.985, t * 0.95];
      for (const k of [0, 1, 2]) border.poly([a.v[k + 1]!, a.v[k]!, b.v[k]!, b.v[k + 1]!].reverse(), k === 1 ? [0, 1, 0] : [a.x * (k - 1), 0.1, -a.y * (k - 1)], [[0, 0], [0, 0.08], [1, 0.08], [1, 0]], tint);
    }
  }

  // Lines on rubber and turf, cut short so that they follow the ground.
  const lines = new Buf();
  for (const [e0, n0, e1, n1, w] of info.courts ?? []) {
    const l = Math.hypot(e1 - e0, n1 - n0), x = (e1 - e0) / l, y = (n1 - n0) / l, many = Math.max(1, Math.ceil(l / 2)); if (l < 0.02) continue;
    const at = (t: number, o: number): V3 => { const e = e0 + x * t - y * o, n = n0 + y * t + x * o; return [e, top(e, n) + 0.012, -n]; };
    for (let k = 0; k < many; k++) { const a = (l * k) / many, b = (l * (k + 1)) / many; lines.poly([at(a, -w / 2), at(b, -w / 2), at(b, w / 2), at(a, w / 2)], [0, 1, 0], [[a, 0], [b, 0], [b, w], [a, w]], [1, 1, 1]); }
  }

  // Cast iron: a round lid or a grate from one picture, half and half.
  const iron = new Buf(), lay = (e: number, n: number) => surface.at(e, n) + 0.009;
  for (const [e, n, r] of info.covers ?? []) {
    const turn = rnd() * 6.28, at = Array.from({ length: 20 }, (_, i): P2 => [Math.cos((i / 20) * 2 * Math.PI), Math.sin((i / 20) * 2 * Math.PI)]);
    iron.poly(at.map(([x, y]): V3 => [e + x * r, lay(e, n), -(n + y * r)]), [0, 1, 0], at.map(([x, y]): P2 => { const c = Math.cos(turn), s = Math.sin(turn); return [0.25 + (x * c - y * s) * 0.24, 0.5 + (x * s + y * c) * 0.48]; }), [1, 1, 1]);
  }
  for (const [e, n, deg] of info.drains ?? []) {
    const a = (deg * Math.PI) / 180, x = Math.cos(a), y = -Math.sin(a), at: P2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; // x points right of the street
    iron.poly(at.map(([u, v]): V3 => [e + x * u * 0.2 - y * v * 0.3, lay(e, n), -(n + y * u * 0.2 + x * v * 0.3)]), [0, 1, 0], at.map(([u, v]): P2 => [0.75 + u * 0.24, 0.5 + v * 0.48]), [1, 1, 1]);
  }

  // Sand and grit that no wheel sweeps away lie along the kerbs, most of all inside a corner. The red of the colour says how thick.
  const dust = new Buf();
  for (const line of info.kerbs) {
    const p = resample(line, 1.5); if (p.length < 2) continue;
    const across = p.map((_, i): P2 => { const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    let vote = 0; p.forEach(([e, n], i) => { const [x, y] = across[i]!; vote += gap(e + x * 0.6, n + y * 0.6) - gap(e - x * 0.6, n - y * 0.6); });
    const k = vote >= 0 ? -1 : 1, row = p.map(([e, n], i) => {
      const [x, y] = across[i]!, before = across[Math.max(0, i - 2)]!, after = across[Math.min(p.length - 1, i + 2)]!, bend = Math.abs(before[0] * after[1] - before[1] * after[0]), w = 0.75 + Math.min(1, bend * 2.2) * 1.1, end = Math.min(1, Math.min(i, p.length - 1 - i) / 2);
      return ([[0, 1.3], [0.35, 1], [1, 0]] as const).map(([o, thick]) => { const a = e + x * k * o * w, b = n + y * k * o * w; return { v: [a, surface.at(a, b) + 0.01, -b] as V3, c: [thick * end, 1, 1] as RGB }; });
    });
    for (let i = 0; i + 1 < row.length; i++) for (const j of [0, 1]) {
      const quad = [row[i]![j]!, row[i + 1]![j]!, row[i + 1]![j + 1]!, row[i]![j + 1]!]; if (k < 0) quad.reverse();
      const first = quad.map((q) => dust.vert(q.v, [0, 1, 0], 0, 0, q.c)); dust.idx.push(first[0]!, first[1]!, first[2]!, first[0]!, first[2]!, first[3]!);
    }
  }
  const grit = env.patch(new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), {
    key: 'crossroads dust',
    extend: (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <color_fragment>', /* glsl */ `
        { vec2 p = vWorld.xz; float a = fbm(p * 0.45), b = vnoise(p * 5.0), c = vnoise(p * 43.0);
          diffuseColor.rgb = mix(vec3(0.33, 0.285, 0.215), vec3(0.45, 0.4, 0.315), c);
          diffuseColor.a = min(0.88, vColor.r * smoothstep(0.12, 0.62, a * 0.75 + b * 0.35) * (0.6 + 0.35 * c)); }`);
    },
  });

  const { long } = data;
  /** Worn paths, dust and damp, so that no two square metres look the same. */
  const streets = long && !small() ? streetMap(data) : null, slabs = streets ? laidGlsl(4, 4, info.range) : '', stones_ = streets ? laidGlsl(10, 20, info.range) : '', square_ = streets ? laidGlsl(20, 20, info.range) : '', tarred_ = streets ? tarredGlsl(info.range) : '';
  const worn = (key: string, look: THREE.MeshStandardMaterialParameters, dirt: number, laid = '') => env.patch(new THREE.MeshStandardMaterial({ roughness: 0.93, vertexColors: true, ...look }), {
    key: `crossroads ${key}`,
    extend: (s) => {
      if (laid) {
        Object.assign(s.uniforms, streets!.uniforms);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${streets!.glsl} vec2 leans_ = vec2(0.0);${laid === tarred_ ? strewnGlsl : ''}`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(leans_.x, 0.0, leans_.y, 0.0)).xyz);');
      }
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        { vec2 p = vWorld.xz; float a = fbm(p * 0.33), b = fbm(p * 2.1 + 7.0);
          diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * a + 0.14 * b, ${dirt.toFixed(2)});
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.165, 0.12), ${dirt.toFixed(2)} * 0.3 * smoothstep(0.52, 0.78, b)); }${laid}`);
    },
  });
  const heap = chips(), feel = tactile(), stones = setts(), tar = texture('/assets/tex/asphalt_clean_diffuse.jpg', 'color'), bumps = texture('/assets/tex/asphalt_clean_nor_gl.jpg', 'data');
  const looks: [string, THREE.Material, number][] = [
    ['pavers', worn('pavers', { map: pavers(), ...(long && { color: new THREE.Color(1.24, 1.21, 1.14) }) }, 1, stones_), 420],
    ['old slabs', worn('slabs', { map: slabTexture(), color: long ? 0xe6e1d6 : 0xffffff }, 0.8, slabs), 420],
    ['paths of asphalt', worn('tar', { map: tar, normalMap: bumps, color: new THREE.Color(1.95, 1.87, 1.76) }, 0.7, tarred_), 600],
    ['setts', worn('setts', { map: stones, bumpMap: stones, bumpScale: 2.2 }, 0.7), 300],
    ['yellow tactile paving', worn('yellow', { map: feel, bumpMap: feel, bumpScale: 1.6, color: 0xd2bd84 }, 0.75), 260],
    ['red tactile paving', worn('red', { map: feel, bumpMap: feel, bumpScale: 1.6, color: 0xa06a58 }, 0.75), 260],
    ['red rubber', worn('rubber', { map: crumbs(), color: 0xa8523f }, 0.45), 600],
    ['artificial turf', worn('turf', { map: blades(), roughness: 1 }, 0.2), 600],
    ['crushed stone', worn('chips', { map: heap, roughness: 1 }, 0.6), 500],
    ['red asphalt', worn('red tar', { map: tar, normalMap: bumps, color: new THREE.Color(1.75, 0.82, 0.66) }, 0.6, tarred_), 600],
    ['pale setts', worn('pale setts', { map: pavers(true), color: new THREE.Color(1.36, 1.41, 1.45) }, 0.45, square_), 300],
    ['new asphalt', worn('new tar', { map: tar, normalMap: bumps, color: new THREE.Color(1.12, 1.12, 1.13) }, 0.6, tarred_), 600],
    ['crushed limestone', worn('white stone', { map: heap, roughness: 1, color: new THREE.Color(1.75, 1.74, 1.7) }, 0.45), 500],
    ['red pavers', worn('red pavers', { map: pavers(), color: new THREE.Color(1.0, 0.53, 0.43) }, 0.8, stones_), 420],
    ['pink pavers', worn('pink pavers', { map: pavers(), color: new THREE.Color(1.4, 1.03, 0.9) }, 0.8, stones_), 420],
  ];
  const lid = new THREE.MeshStandardMaterial({ map: castIron(), roughness: 0.62, metalness: 0.35, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  return [...looks.map(([name, look, reach], k): Layer => [layers[k]!, look, name, reach]), [dust, grit, 'dust', 200], [border, worn('border', { color: 0xa19c91 }, 0.6), 'borders', 160], [iron, env.patch(lid, { key: 'iron' }), 'manholes', 140],
    [lines, worn('court lines', { color: 0xd9d8d2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, 0.35), 'court lines', 260]];
}

/** Concrete pavers of 20 by 10 cm in running bond, or `square` ones of 10 by 10, 2 m to a tile: grey, a few warmer, sand and moss between them. */
function pavers(square = false): THREE.Texture {
  const N = 1024, across = square ? 20 : 10, W = N / across, H = N / 20, [c, g] = canvas(N, N), rnd = seeded(83);
  g.fillStyle = '#5d584c'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < 20; y++) for (let x = 0; x < across; x++) {
    const t = 140 + rnd() * 26 - (rnd() < 0.08 ? 20 : 0), warm = rnd() * 9;
    g.fillStyle = `rgb(${t + warm},${t + 1},${t - 7})`;
    for (const wrap of [0, -N]) { const px = x * W + (y % 2) * W * 0.5 + wrap; if (px < N) { g.beginPath(); g.roundRect(px + 2.6, y * H + 2.6, W - 5.2, H - 5.2, 4); g.fill(); g.strokeStyle = 'rgba(255,252,240,.09)'; g.lineWidth = 2; g.stroke(); } }
  }
  speckle(g, N, rnd, 30000, 0.13);
  for (let i = 0; i < 1500; i++) { const row = Math.floor(rnd() * 20) * H, r = 1 + rnd() * 2.6; g.fillStyle = `rgba(${rnd() > 0.55 ? '78,84,48' : '150,134,104'},${0.15 + rnd() * 0.35})`; g.beginPath(); g.ellipse(rnd() * N, row + (rnd() - 0.5) * 5, r * 2.2, r, 0, 0, 7); g.fill(); }
  return canvasTexture(c, true, 2);
}

/** Granite setts about 13 cm across, 1.2 m to a tile, rounded by a hundred years of wheels. */
function setts(): THREE.Texture {
  const N = 1024, M = 9, S = N / M, [c, g] = canvas(N, N), rnd = seeded(89), tones: RGB[] = [[128, 122, 116], [112, 106, 104], [140, 124, 112], [120, 108, 98], [104, 102, 104], [146, 134, 122]];
  g.fillStyle = '#39342b'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < M; y++) {
    const shift = rnd() * S;
    for (let x = 0; x < M; x++) {
      const [r, gg, b] = tones[Math.floor(rnd() * tones.length)]!, t = 0.88 + rnd() * 0.24, w = S * (0.41 + rnd() * 0.045), h = S * (0.41 + rnd() * 0.04), jx = (rnd() - 0.5) * 6, jy = (rnd() - 0.5) * 6;
      for (const wrap of [0, -N]) for (const down of [0, -N]) {
        const px = x * S + shift + S / 2 + jx + wrap, py = y * S + S / 2 + jy + down;
        if (px < -S || px > N + S || py < -S) continue;
        for (let k = 0; k < 5; k++) { const q = 1 - k * 0.13, l = t * (0.72 + k * 0.085); g.fillStyle = `rgb(${r * l},${gg * l},${b * l})`; g.beginPath(); g.roundRect(px - w * q, py - h * q, 2 * w * q, 2 * h * q, 20 * q); g.fill(); }
      }
    }
  }
  speckle(g, N, rnd, 40000, 0.16);
  return canvasTexture(c, true, 1.2);
}

/** Rubber crumbs pressed together, 1 m to a tile. Pale, so that it can be tinted. */
function crumbs(): THREE.Texture {
  const N = 512, [c, g] = canvas(N, N), rnd = seeded(101);
  g.fillStyle = '#cfccc6'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 26000; i++) { const t = 150 + rnd() * 105; g.fillStyle = `rgba(${t},${t - 3},${t - 6},.55)`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 1 + rnd() * 3); }
  speckle(g, N, rnd, 5000, 0.3);
  return canvasTexture(c, true, 1);
}

/** Artificial turf: short blades that all lean a little, dark sand between them, 1 m to a tile. */
function blades(): THREE.Texture {
  const N = 512, [c, g] = canvas(N, N), rnd = seeded(103);
  g.fillStyle = '#33472a'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 24000; i++) { const t = 0.75 + rnd() * 0.5; g.strokeStyle = `rgba(${74 * t},${108 * t},${52 * t},.8)`; g.beginPath(); const x = rnd() * N, y = rnd() * N; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 6); g.stroke(); }
  return canvasTexture(c, true, 1);
}

/** Crushed stone as it lies beside a road: grey and buff chips with dark gaps, 1.5 m to a tile. */
export function chips(): THREE.Texture {
  const N = 1024, [c, g] = canvas(N, N), rnd = seeded(107);
  g.fillStyle = '#7d766a'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 15000; i++) {
    const x = rnd() * N, y = rnd() * N, r = 2.5 + rnd() * rnd() * 11, t = 128 + rnd() * 62, warm = rnd() * 16, turn = rnd() * 6.28, many = 5 + Math.floor(rnd() * 3), at = Array.from({ length: many }, (_, k) => { const a = turn + (k / many) * 6.28, q = r * (0.7 + rnd() * 0.45); return [Math.cos(a) * q, Math.sin(a) * q * 0.8] as const; });
    for (const wx of [0, -N]) for (const wy of [0, -N]) {
      if ((wx && x < N - 14) || (wy && y < N - 14)) continue;
      const stone = (dx: number, dy: number, fill: string) => { g.fillStyle = fill; g.beginPath(); at.forEach(([u, v], k) => (k ? g.lineTo(x + wx + u + dx, y + wy + v + dy) : g.moveTo(x + wx + u + dx, y + wy + v + dy))); g.fill(); };
      stone(1.4, 1.8, 'rgba(48,42,34,.5)'); stone(0, 0, `rgb(${t + warm},${t + warm * 0.55},${t - 4})`);
    }
  }
  return canvasTexture(c, true, 1.5);
}

/** Paving one can feel: flat-topped knobs on tiles of 30 cm. Pale, so that it can be tinted. */
function tactile(): THREE.Texture {
  const N = 512, [c, g] = canvas(N, N), rnd = seeded(97), S = N / 12;
  g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const px = (x + 0.5) * S, py = (y + 0.5) * S;
    g.fillStyle = '#8d8a82'; g.beginPath(); g.arc(px + 1.5, py + 2.5, S * 0.31, 0, 7); g.fill();
    g.fillStyle = '#e9e6dd'; g.beginPath(); g.arc(px, py, S * 0.28, 0, 7); g.fill();
  }
  g.fillStyle = '#5e5b52'; for (const v of [0, N / 2]) { g.fillRect(v, 0, 5, N); g.fillRect(0, v, N, 5); }
  speckle(g, N, rnd, 9000, 0.14);
  return canvasTexture(c, true, 0.6);
}

/** A manhole lid on the left, a street drain on the right. */
function castIron(): THREE.Texture {
  const [c, g] = canvas(512, 256), rnd = seeded(101);
  g.fillStyle = '#4a4744'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#6d6862'; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill();
  g.strokeStyle = '#1d1b19'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 101, 0, 7); g.stroke();
  g.fillStyle = '#2b2927';
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.hypot(x, y) < 6.1) g.fillRect(128 + x * 15 - 5 + (y % 2) * 4, 128 + y * 15 - 3, 10, 6);
  g.fillStyle = '#5b5752'; g.beginPath(); g.arc(128, 128, 22, 0, 7); g.fill();
  g.fillStyle = '#6a655f'; g.fillRect(262, 6, 244, 244); g.fillStyle = '#0d0c0b';
  for (let k = 0; k < 9; k++) g.fillRect(280, 20 + k * 25, 208, 13);
  g.fillStyle = '#615c56'; g.fillRect(376, 14, 16, 228);
  speckle(g, 512, rnd, 6000, 0.2);
  return canvasTexture(c, true);
}

function speckle(g: CanvasRenderingContext2D, N: number, rnd: () => number, count: number, strong: number): void {
  for (let i = 0; i < count; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '240,236,226' : '32,29,24'},${rnd() * strong})`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 2, 1 + rnd() * 2); }
}
