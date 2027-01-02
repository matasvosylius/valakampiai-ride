/** The asphalt: surface, wear, repairs and markings, all in one shader. */
import * as THREE from 'three';
import { MAP } from '../maps';
import { countsFrom, seamOf } from '../ride/forks';
import type { WorldData } from './data';
import type { Environment } from './environment';
import { CARRIED, kerbed, openGlsl, planked, wearGlsl } from './asphalt';
import { curved, mitred, rowsOf } from './bend';
import { NOISE } from './noise.glsl';
import { streetMap } from './ground';
import { CREPT, NARROW, pathGlsl, strewnGlsl } from './paths';
import { Pieces, enough, only } from './pieces';
import { small, texture } from './textures';
import type { WorldPart } from './types';

/** Raised crossing on Svajonių g., read off the aerial photo. */
export const RAISED = MAP.id === 'valakampiai' ? [1128] : [];

/** Metres of road in one row of the picture that holds the centre line: no graphics card takes a picture as wide as the long loop. */
const WIDE = 8192;

export function buildRoad(env: Environment, data: WorldData): WorldPart {
  const { route, meta } = data;
  const pieces = new Pieces('road', route), strips: THREE.BufferGeometry[] = [];
  const u = {
    tA: { value: texture('/assets/tex/asphalt_clean_diffuse.jpg', 'color') },
    tN: { value: texture('/assets/tex/asphalt_clean_nor_gl.jpg', 'data') },
    tLitter: { value: texture('/assets/tex/forrest_ground_01_diffuse.jpg', 'color') },
    uCross: { value: [...meta.crossings.map((s) => new THREE.Vector2(s, 0)), ...RAISED.map((s) => new THREE.Vector2(s, 1))] },
  };
  const count = u.uCross.value.length;
  // Centre line pattern for every metre of the lap.
  const seam = seamOf(MAP.id), from = countsFrom(MAP.id);
  const { info } = data.paving, metres = Math.ceil(route.length), rows = Math.ceil(metres / WIDE), wide = rows > 1 ? WIDE : metres, modes = new Uint8Array(wide * rows);
  info.centre.forEach(([from, mode], i) => modes.fill(mode, from, info.centre[i + 1]?.[0] ?? metres));
  // And the lines along the edges, 2 bits for each side.
  const lined = !!info.edges?.length;
  for (const [from, to, side, style] of info.edges ?? []) for (let s = Math.ceil(from); s < to; s++) modes[Math.floor(route.wrap(s))]! |= style << (side > 0 ? 2 : 4);
  const centre = new THREE.DataTexture(modes, wide, rows, THREE.RedFormat, THREE.UnsignedByteType);
  centre.unpackAlignment = 1;
  centre.needsUpdate = true;
  // How old and how worn the asphalt is, one point for every 8 metres, evened out in between.
  const aged = !!info.asphalt?.length, EVERY = 8, long = Math.ceil(metres / EVERY), down = Math.ceil(long / 2048), state = new Uint8Array(2048 * down * 4);
  const held = aged ? kerbed(route, info.kerbs, (s) => data.roadHalfAt(s), EVERY) : new Uint8Array(0);
  if (aged) for (let k = 0; k < 2048 * down; k++) { const s = (k % long) * EVERY, at = info.asphalt!.filter((q) => q[0] <= s).at(-1) ?? info.asphalt![0]!; state.set([at[1] * 255, at[2] * 85, Math.min(255, at[3] * 100), held[k % long] ? 0 : 255], k * 4); }
  // Where unpaved tracks join, by side: left in red, right in green. Looked for a little way out, or every bare shoulder would count as one.
  const joins = new Uint8Array(state.length);
  if (aged) for (let k = 0; k < long; k++) {
    const p = route.at(k * EVERY);
    [1, -1].forEach((side, c) => { const d = data.roadHalfAt(k * EVERY, side) + 3.2; if ([-3, 0, 3].some((a) => data.paving.dirtGap(p.x - p.dn * side * d + p.dx * a, p.n + p.dx * side * d + p.dn * a) < -0.4)) joins[k * 4 + c] = 255; });
  }
  // Where the loop turns from one road into another it has no look of its own: there lies the asphalt of the junction.
  const between = (s: number, a: number, b: number) => route.wrap(s - a) <= route.wrap(b - a);
  if (aged) for (const [a, b, own] of info.turns ?? []) if (!own) for (let k = 0; k < long; k++) if (between(k * EVERY, route.wrap(a - 4), route.wrap(b + 4))) joins[k * 4 + 2] = 255;
  const tracks = new THREE.DataTexture(joins, 2048, Math.max(1, down), THREE.RGBAFormat, THREE.UnsignedByteType);
  tracks.needsUpdate = true;
  const ages = new THREE.DataTexture(state, 2048, Math.max(1, down), THREE.RGBAFormat, THREE.UnsignedByteType);
  ages.needsUpdate = true;
  // Does the loop use a path for bikes anywhere?
  const path = aged && Array.from({ length: long }, (_, k) => data.roadHalfAt(k * EVERY)).some((w) => w < NARROW);
  const streets = streetMap(data), humps = info.humps.length ? info.humps : [[-1e6, 0] as (typeof info.humps)[number]]; // a list in a shader can't be empty
  const red = humps.some((q) => q[2] === 2); // worn red paint between the white squares
  const decks = info.decks ?? [], tint = (c: string) => { const { r, g, b } = new THREE.Color(c); return `vec3(${[r, g, b].map((v) => v.toFixed(3)).join()})`; };
  Object.assign(u, streets.uniforms, { uCentre: { value: centre }, uHump: { value: humps.map(([s, h, bands]) => new THREE.Vector3(s, h, bands === 1 ? 1 : 0)) }, ...(red && { uRed: { value: humps.map((q) => (q[2] === 2 ? 1 : 0)) } }), ...(aged && { uAges: { value: ages }, uTracks: { value: tracks } }) });
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  env.patch(m, {
    key: 'road',
    extend: (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRoad; varying vec3 vRoad;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}
        uniform sampler2D tA, tN, tLitter; uniform vec2 uCross[${count}]; uniform sampler2D uCentre; ${streets.glsl}${aged ? openGlsl(info.tiles!) : ''} uniform vec3 uHump[${humps.length}];${red ? ` uniform float uRed[${humps.length}];` : ''} varying vec3 vRoad; vec2 rBump; float rRough;${aged ? `
        uniform sampler2D uAges, uTracks; vec4 along8(sampler2D t, float s) { float k = s / ${EVERY}.0, i = floor(k); vec4 a = texelFetch(t, ivec2(int(mod(i, 2048.0)), int(i / 2048.0)), 0), b = texelFetch(t, ivec2(int(mod(i + 1.0, 2048.0)), int((i + 1.0) / 2048.0)), 0); return mix(a, b, k - i); }` : ''}
        float band(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, d); }${path ? strewnGlsl : ''}`)
        .replace('#include <map_fragment>', /* glsl */ `
          float x = vRoad.x, s0 = vRoad.y, hw = vRoad.z; // metres right of centre, metres along, metres from the centre to the edge on this side
          float s = ${from ? `${from.toFixed(2)} + ` : ''}(s0${seam < route.length ? ` > ${seam.toFixed(1)} ? s0 - ${route.length.toFixed(2)} : s0` : ''}); // for whatever is made up from the metres, see seamOf
          vec2 p = vWorld.xz;
          float n1 = fbm(vec2(x * 0.9, s * 0.16)), n2 = fbm(p * 0.05), n3 = vnoise(p * 6.0);
          vec2 q = p / 1.9;
          vec3 a = mix(texture2D(tA, q).rgb, texture2D(tA, mat2(0.6, 0.8, -0.8, 0.6) * q * 0.63 + 0.3).rgb, 0.45);
${aged ? `          vec4 aged = along8(uAges, s0); float wear = aged.y * 3.0, shoulder = aged.z * 2.55, torn = smoothstep(0.8, 3.0, wear), loose = aged.w;
          vec3 c = a * mix(vec3(0.80, 0.81, 0.83), vec3(2.70, 2.62, 2.48), clamp(aged.x + 0.16 * (vnoise(vec2(s * 0.012, 21.0)) - 0.5), 0.0, 1.0));` : `          vec3 c = a * mix(vec3(1.06, 1.07, 1.08), vec3(1.30, 1.27, 1.22), smoothstep(0.35, 0.65, vnoise(vec2(s * 0.004, 21.0))));`}
          c *= 0.86 + 0.3 * n2;
          rRough = 0.88;
          // Tyres polish two tracks in each lane.
          float lane = abs(abs(x) - hw * 0.5);
          float track = exp(-pow((lane - 0.75) / 0.28, 2.0));
          c *= 1.0 + 0.09 * track * (0.6 + 0.8 * n1);
          rRough -= 0.07 * track;
          // Lane seam and hairline cracks.
          float wobble = (vnoise(vec2(s * 0.8, 3.0)) - 0.5) * 0.10;
          float seamAa = fwidth(x) + 0.004;
          c *= 1.0 - 0.35 * band(abs(x - 0.16 - wobble), 0.008, seamAa) * smoothstep(0.35, 0.6, vnoise(vec2(s * 0.11, 7.0)));
          float cell = floor(s / 9.0); float along = s - cell * 9.0;
          float cr = hash12(vec2(cell, 4.0));
          float cd = abs(along - 4.5 - (fbm(vec2(x * 1.3, cell * 9.1)) - 0.5) * 0.9 - (vnoise(vec2(x * 11.0, cell)) - 0.5) * 0.10);
          c *= 1.0 - 0.45 * band(cd, 0.012, fwidth(s0) + 0.006) * step(${aged ? 'mix(0.98, 0.30, wear / 3.0)' : '0.80'}, cr) * smoothstep(0.35, 0.6, vnoise(vec2(x * 1.3, cell))) * 0.5;
${aged ? /* glsl */ `
          // Old asphalt cracks lengthwise under the wheels, and where it is worst into small scales.
          float where_ = smoothstep(0.62 - 0.30 * torn, 0.80 - 0.22 * torn, vnoise(vec2(s * 0.05, x * 0.5 + 40.0)));
          float lengthwise = abs(lane - 0.75 + (fbm(vec2(s * 0.35, floor(x / hw + 2.0) * 7.0)) - 0.5) * 1.1);
          c *= 1.0 - 0.42 * band(lengthwise, 0.010, fwidth(lengthwise) + 0.006) * where_ * smoothstep(0.4, 1.4, wear);
          float web = min(abs(vnoise(p * 3.4) - 0.5), abs(vnoise(p * 2.6 + 17.0) - 0.5));
          c *= 1.0 - 0.38 * band(web, 0.014, fwidth(web) + 0.008) * where_ * smoothstep(1.6, 2.8, wear);
          c *= 1.0 + 0.10 * torn * (n3 - 0.5);` : ''}
${aged ? /* glsl */ `${wearGlsl()}
          // Where asphalt goes on beyond the edge, and in the corner where the loop leaves its road, there is one asphalt for all: ground.ts draws it on by the same rule.
          vec4 joins = along8(uTracks, s0);
          float mouth = smoothstep(0.25, 0.8, (street(p).r - 0.5) * ${(2 * info.range).toFixed(1)} - ed), open_ = max(joins.b, mouth * smoothstep(1.7, 0.15, ed + (n1 - 0.5) * 0.9));` : ''}
          // Dark repair patches, laid along the lanes as in the aerial photos.
          float pc = floor(s / 26.0), ps = s - pc * 26.0, h1 = hash12(vec2(pc, 1.0)), h2 = hash12(vec2(pc, 2.0)), h3 = hash12(vec2(pc, 3.0));
          float px = (h2 > 0.5 ? 1.0 : -1.0) * hw * (0.45 + 0.25 * h3);
          vec2 pd = vec2(abs(x - px) - (0.45 + 0.35 * h3), abs(ps - 13.0) - (1.2 + 3.4 * h2));
          float pin = max(pd.x, pd.y) + (vnoise(p * 3.0) - 0.5) * 0.10 + (n3 - 0.5) * 0.04, paa = fwidth(pin) + 0.01;
          float often = ${aged ? 'mix(0.03, 0.80, wear / 3.0)' : '0.36'}, patched = (1.0 - smoothstep(-paa, paa, pin)) * step(h1, often);
          c = mix(c, a * vec3(0.80, 0.80, 0.81), patched * 0.8);
          c *= 1.0 - 0.25 * band(abs(pin), 0.02, paa) * step(h1, often);
${path ? pathGlsl : ''}
${aged ? `          if (open_ > 0.0) { c = mix(c, openAsphalt(p, a, fwidth(p.x) + fwidth(p.y) + 0.012, n3), open_); rRough = mix(rRough, 0.88, open_); patched *= 1.0 - open_; filled *= 1.0 - open_; gone_ *= 1.0 - open_; }
` : ''}          // Centre line: 2 m dash and 6 m gap in the open, 3 and 1 before junctions, solid before a crossing.
          float aax = fwidth(x) + 0.003, aas = fwidth(s0) + 0.004;
          float mode = floor(${rows > 1 ? `texelFetch(uCentre, ivec2(int(mod(s0, ${wide}.0)), int(s0 / ${wide}.0)), 0).r` : `texture2D(uCentre, vec2(s0 / ${metres}.0, 0.5)).r`} * 255.0 + 0.5);${lined ? ' float marks = floor(mode / 4.0); mode -= marks * 4.0;' : ''}
          float dash = mode < 0.5 ? band(abs(mod(s, 8.0) - 4.0), 1.0, aas) : mode < 1.5 ? band(abs(mod(s, 4.0) - 1.5), 1.5, aas) : mode < 2.5 ? 1.0 : 0.0;
          float cross_ = 0.0, clear_ = 1.0;
          for (int i = 0; i < ${count}; i++) {
            float ds = s0 - uCross[i].x, ad = abs(ds);
            if (uCross[i].y < 0.5) {
              cross_ = max(cross_, band(ad, 2.0, aas) * band(abs(mod(x + 10.0, 1.0) - 0.5), 0.25, aax) * band(abs(x), hw - 0.25, aax));
              clear_ *= smoothstep(2.6, 3.2, ad);
            } else {
              cross_ = max(cross_, band(abs(ad - 2.75), 0.42, aas) * band(abs(mod(x + 10.0, 0.7) - 0.35), 0.2, aax) * band(abs(x), hw - 0.2, aax));
              clear_ *= smoothstep(3.4, 3.8, ad);
            }
          }
          // Checkered paint on the ramps of a speed hump.
${red ? '          float reds = 0.0;\n' : ''}          for (int i = 0; i < ${humps.length}; i++) {
            float hd = abs(s0 - uHump[i].x) - uHump[i].y, row = floor((hd - 0.25 * uHump[i].z) / 0.5);
            float on = step(0.0, hd) * step(hd, 1.5) * (uHump[i].z > 0.5 ? step(0.0, (s0 - uHump[i].x) * x) * step(0.25, hd) * step(hd, 1.25) : 1.0) * step(0.5, fract((floor((x + 20.0) / 0.5) + row) * 0.5 + 0.25));
            cross_ = max(cross_, on * band(abs(x), hw - 0.15, aax));
            clear_ *= smoothstep(1.7, 2.2, hd);
${red ? '            reds = max(reds, uRed[i] * step(hd, 0.0) * band(abs(x), hw - 0.15, aax));\n' : ''}          }
          float line = band(abs(x), 0.06, aax) * dash * clear_;
          ${lined ? /* glsl */ `
          float mine = x < 0.0 ? mod(marks, 4.0) : floor(marks / 4.0);
          line = max(line, mine < 0.5 ? 0.0 : mine < 1.5 ? band(abs(hw - abs(x) - 0.3), 0.06, aax) : band(abs(hw - abs(x) - 0.14), 0.12, aax) * band(abs(mod(s, 2.0) - 1.0), 0.5, aas));` : ''}
          float worn = 0.62 + 0.38 * smoothstep(0.25, 0.6, n3 * 0.6 + n1 * 0.5);${aged ? '\n          worn *= 1.0 - (0.25 + 0.5 * old) * smoothstep(1.25, 0.70, grain + 0.5 * (vnoise(p * 2.3) - 0.4)); // paint goes first from the stones that stand out\n          worn *= 1.0 - gone_;' : ''}
          float mark = max(line, cross_) * worn * (1.0 - patched * step(0.3, abs(x)) * 0.6);${aged ? '\n          mark *= 1.0 - 0.75 * filled;' : ''}
${red ? '          c = mix(c, vec3(0.30, 0.10, 0.075) * (0.6 + 2.2 * a.r), reds * (0.2 + 0.65 * smoothstep(0.35, 0.65, n3 * 0.6 + n1 * 0.5))); // worn red paint on top of a hump\n' : ''}          c = mix(c, vec3(0.60, 0.59, 0.55) * (0.75 + 1.6 * a.r), mark);
          rRough = mix(rRough, 0.62, mark);
          // Needles and dust gather at the edges.
${aged ? '' : '          float ed = hw - abs(x);'}
${aged ? '' : `          // Open mouths of side streets are swept clean by turning cars.
          float mouth = smoothstep(0.25, 0.8, (street(p).r - 0.5) * ${(2 * info.range).toFixed(1)} - ed);
`}          float litter = (1.0 - ${aged ? 'max(mouth, joins.b)' : 'mouth'}) * smoothstep(0.34${aged ? ' + 0.22 * min(shoulder, 1.5)' : ''}, 0.0, ed + (n1 - 0.5) * 0.5 + (n3 - 0.5) * 0.2);
          vec3 lc = texture2D(tLitter, p / 1.7).rgb; lc = dot(lc, vec3(0.33)) * ${aged ? 'mix(vec3(0.62, 0.53, 0.40), vec3(1.28, 1.10, 0.84), min(shoulder, 1.0))' : 'vec3(0.62, 0.53, 0.40)'};
          c = mix(c, lc, litter * ${path ? `(hw < ${NARROW.toFixed(1)} ? 0.25 : 0.7)` : '0.7'});${path ? `
          float keep_ = 1.0 - max(mouth, joins.b);${CREPT}` : ''}
${aged ? `          float dirt = (x < 0.0 ? joins.r : joins.g) * (1.0 - open_);
${CARRIED}` : ''}
          diffuseColor.rgb = c;
          rBump = (texture2D(tN, q).xy * 2.0 - 1.0) * (1.0 - 0.6 * mark);${decks.length ? planked(decks.map(([from, to, c]) => [from, to, tint(c)])) : ''}`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.specularF90 = 0.45;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(rBump.x, 0.0, -rBump.y, 0.0)).xyz * 0.9);');
    },
  });

  // Two halves that share the centre line, since either may be the wider one.
  const cross = [-1, -0.5, 0, 0, 0.5, 1];
  const SEG = 60;
  for (let start = 0; start < route.count; start += SEG) {
    // In a sharp corner a few more rows, on a smooth curve. What crosses itself on the inner side is worked out together with the rows before and behind.
    const many_ = Math.min(SEG, route.count - start), at = aged ? rowsOf(route, start, many_) : Array.from({ length: many_ + 1 }, (_, r) => start + r), rows = at.length;
    let pos: number[] = [], road: number[] = [], many = rows;
    const idx: number[] = [], wide = cross.length, ends = [1, -1].map((side) => {
      if (!aged || rows === many_ + 1) return null;
      const all = rowsOf(route, start - 14, many_ + 28), way = all.map((f) => curved(route, f)), edge = way.map((p, r): [number, number] => { const o = data.roadHalfAt(all[r]! * route.ds, side) * side; return [p.x - p.dn * o, p.n + p.dx * o]; });
      mitred(edge, way);
      return edge.slice(all.indexOf(start));
    });
    for (let r = 0; r < rows; r++) {
      const s = at[r]! * route.ds, p = ends[0] ? curved(route, at[r]!) : route.at(s), left = data.roadHalfAt(s, 1), right = data.roadHalfAt(s, -1);
      for (let c = 0; c < wide; c++) {
        const hw = c < wide / 2 ? left : right, d = cross[c]! * hw, end = ends[c < wide / 2 ? 0 : 1]?.[r], out = Math.abs(cross[c]!); // + is right of travel
        pos.push(end ? p.x + (end[0] - p.x) * out : p.x + p.dn * d, p.z - Math.abs(d) * 0.018, -(end ? p.n + (end[1] - p.n) * out : p.n - p.dx * d));
        road.push(d, s, hw);
      }
    }
    if (small()) {
      const strips = [{ v: pos, size: 3, most: 0.01 }, { v: road, size: 3, most: 0.01 }], stay = enough(rows, wide, strips);
      [pos, road] = strips.map((q) => only(q, wide, stay)) as [number[], number[]]; many = stay.length;
    }
    for (let r = 0; r < many - 1; r++) for (let c = 0; c < wide - 1; c++) if (c !== wide / 2 - 1) {
      const a = r * wide + c, b = a + wide;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: pos.length }, (_, i) => +(i % 3 === 1)), 3));
    geo.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3));
    geo.setIndex(idx);
    strips.push(geo);
  }
  const mesh = new THREE.Mesh(undefined, m);
  mesh.receiveShadow = true;
  pieces.join(mesh, strips, 1200);
  return pieces;
}
