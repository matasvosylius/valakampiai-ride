/**
 * The leafy wall along the road: bushes, saplings and brambles at every forest edge, thinner inside.
 * Also what all foliage shares: leaf shading, soft level changes, distant pictures and maps of the open and wooded land.
 */
import * as THREE from 'three';
import { MAP, inValakampiai } from '../maps';
import type { WorldData } from './data';
import { onPhone } from './device';
import { SHADOW_BOTTOM, SHADOW_RADIUS, SHADOW_TOP, type Environment } from './environment';
import { seedlings, sprouts, type Sprout } from './hedges';
import { NOISE } from './noise.glsl';
import { squareOf, type Seen } from './seen';
import { texture } from './textures';
import { BUSHES, growBush, rng, type Bush } from './treegen';

const { smoothstep, lerp } = THREE.MathUtils;
export const time = { value: 0 };

/* ------------------------------------------------------------------ shading */

/** Small plants look small sooner: how much farther away than it is a plant counts as being, by its height scale. In GLSL and here alike. */
const SOONER = (sy: string) => `(1.0 + 0.9 * (1.0 - min(1.0, ${sy} * 1.8)))`;
export const sooner = (sy: number) => 1 + 0.9 * (1 - Math.min(1, sy * 1.8));

/**
 * Swaps detail levels between two distances without a pop or a pattern of dots: branch by branch, the pieces of a plant shrink into the
 * limb they grow from while those of the next level grow. Shrunken pieces cost no pixels. `tall` is the height that sways fully.
 */

export function fade(shader: THREE.WebGLProgramParametersWithUniforms, uFade: THREE.IUniform, tall: number) {
  Object.assign(shader.uniforms, { uFade, uTime: time });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aPart; uniform vec4 uFade; uniform float uTime;')
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vec3 treeAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      {
        float away = distance(treeAt.xz, cameraPosition.xz) * ${SOONER('instanceMatrix[1].y')}, soft = aPart.w < 0.0 ? 0.001 : 0.3, turn = (aPart.w < 0.0 ? 0.5 : aPart.w) * (1.0 - soft);
        float inn = clamp((away - uFade.x) / (uFade.y - uFade.x), 0.0, 1.0), outt = clamp((away - uFade.z) / (uFade.w - uFade.z), 0.0, 1.0);
        transformed = mix(aPart.xyz, transformed, smoothstep(turn, turn + soft, inn) * (1.0 - smoothstep(turn, turn + soft, outt)));
      }
      float hgt = position.y / ${tall.toFixed(1)}; float ph = treeAt.x * 0.13 + treeAt.z * 0.17;
      transformed.x += (sin(uTime * 0.9 + ph) * 0.10 + sin(uTime * 2.7 + ph * 3.0 + position.x * 1.5) * 0.025) * hgt * hgt;
      transformed.z += (cos(uTime * 0.7 + ph) * 0.08 + sin(uTime * 3.1 + ph * 2.0 + position.z * 1.5) * 0.025) * hgt * hgt;`);
}

// Four blended shadow reads instead of sixteen: nobody can see a soft edge on a leaf, and leaves fill most of the screen.
const LEAF_SHADOW = '#undef SHADOWMAP_TYPE_PCF_SOFT\n' + THREE.ShaderChunk.shadowmap_pars_fragment.replace('shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );', /* glsl */ `
  vec2 st = 1.0 / shadowMapSize, sf = fract(shadowCoord.xy * shadowMapSize - 0.5), sc = shadowCoord.xy - sf * st;
  shadow = mix(mix(texture2DCompare(shadowMap, sc, shadowCoord.z), texture2DCompare(shadowMap, sc + vec2(st.x, 0.0), shadowCoord.z), sf.x),
    mix(texture2DCompare(shadowMap, sc + vec2(0.0, st.y), shadowCoord.z), texture2DCompare(shadowMap, sc + st, shadowCoord.z), sf.x), sf.y);`);

/** Cheap light for leaves and grass: smooth volume normals, light wrapping round the shaded side, no mirror of the sky. */
export function leafLight(s: THREE.WebGLProgramParametersWithUniforms, o: { wrap?: number; atlas?: number; cards?: boolean; bounce?: number; sun?: [number, number, number] } = {}) {
  const { wrap = 0.35, atlas = 0, cards = false, bounce = 1.55, sun = [0.70, 0.84, 0.54] } = o;
  s.fragmentShader = s.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', LEAF_SHADOW)
    .replace('#include <normal_fragment_begin>', /* glsl */ `
      vec3 normal = normalize(normalize(vNormal) + (viewMatrix * vec4(uSunDir, 0.0)).xyz * ${wrap.toFixed(2)});
      vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;`)
    .replace('#include <lights_fragment_maps>', '#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)\niblIrradiance += getIBLIrradiance(geometryNormal);\n#endif')
    // Light bounces about between leaves: their shade is softer than that of a solid thing.
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= ${bounce.toFixed(2)}; reflectedLight.directDiffuse *= vec3(${sun.map((v) => v.toFixed(3)).join(', ')}); reflectedLight.directSpecular *= 0.2;`);
  if (cards) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
    { // A card seen from its edge is a smear, not a branch.
      vec3 flatN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      diffuseColor.a *= smoothstep(0.15, 0.26, abs(dot(flatN, normalize(vViewPosition))));
      // Tufts at the back of a spray get less light than those in front, also when they are too small to cast a shadow.
      diffuseColor.rgb *= min(1.7, 0.42 + 8.5 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))); }`);
  // Keep distant grass from thinning out as the texture shrinks.
  else if (atlas) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
    { vec2 tx = vMapUv * ${atlas.toFixed(1)}; float mip = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
      diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + mip * 0.22)); }`);
}

/** Needles and leaves smaller than a pixel cover part of it, so far crowns are fuzzy instead of cut out with scissors. */
function soft(s: THREE.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', /* glsl */ `
    #ifdef ALPHA_TO_COVERAGE
      diffuseColor.a = smoothstep(0.36, 0.92, diffuseColor.a);
      if (diffuseColor.a < 0.1) discard;
    #else
      if (diffuseColor.a < alphaTest) discard;
    #endif`);
}

/** Leaves and needles in a wood swallow most of the light that falls on them. */
const LONG = inValakampiai(false, true);
const LEAF: { bounce: number; sun: [number, number, number] } = inValakampiai({ bounce: 1.25, sun: [0.60, 0.62, 0.44] }, { bounce: 1.7, sun: [0.92, 0.96, 0.56] });

/** How leaves of branches.png look, wherever they grow. */
export const leafy = (s: THREE.WebGLProgramParametersWithUniforms) => { soft(s); leafLight(s, { cards: true, wrap: 0.12, bounce: LEAF.bounce, sun: LEAF.sun }); };

export function leafMaterial(env: Environment, uFade: THREE.IUniform, tall: number, lift: string, key: string): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: texture('/assets/tex/branches.png', 'color'), alphaTest: 0.42, alphaToCoverage: !onPhone(), side: THREE.DoubleSide, roughness: 0.75, vertexColors: true,
  });
  return env.patch(m, { key, lift, translucent: 0.2, extend: (s) => { fade(s, uFade, tall); leafy(s); } });
}

/* ------------------------------------------------------------------ distant pictures */

export interface Sitter { parts: THREE.Mesh[]; half: number; top: number }

/** Photograph each plant once, side by side, for use in the distance. Call draw() when the textures have arrived. */
export function photograph(renderer: THREE.WebGLRenderer, sitters: Sitter[], w: number, h: number) {
  const rt = new THREE.WebGLRenderTarget(w * sitters.length, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  rt.texture.anisotropy = 4;
  const draw = () => {
    const scene = new THREE.Scene(), old = renderer.getRenderTarget(), color = new THREE.Color(), alpha = renderer.getClearAlpha(), tone = renderer.toneMapping;
    renderer.getClearColor(color);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(new THREE.Color(0.03, 0.05, 0.02), 0);
    renderer.clear();
    sitters.forEach((s, i) => {
      const cam = new THREE.OrthographicCamera(-s.half, s.half, s.top, 0, 0.1, 60);
      cam.position.set(0, 0, 30);
      scene.clear();
      scene.add(...s.parts);
      rt.viewport.set(i * w, 0, w, h);
      rt.scissor.set(i * w, 0, w, h);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
      for (const p of s.parts) p.geometry.dispose();
    });
    renderer.setRenderTarget(old);
    renderer.setClearColor(color, alpha);
    renderer.toneMapping = tone;
  };
  rt.texture.userData.draw = draw; // for World.develop, after the graphics card was lost
  return { texture: rt.texture, draw };
}

export const arrived = (t: THREE.Texture) => new Promise<void>((done) => {
  const wait = () => { const i = t.image as HTMLImageElement | undefined; if (i?.complete && i.width) done(); else setTimeout(wait, 15); };
  wait();
});

/** `flip` mirrors the picture, so neighbours of one kind don't look alike. `far`: metres from which on nobody can see it, see seen.ts. */
export interface Stand { x: number; y: number; z: number; w: number; h: number; cell: number; tint: THREE.Color; flip?: boolean; far: number }
/** Distant plants. `update` chooses those that can be seen from here, looking along `look` with `wide` as in Patches.around; from `above`, in the air, that is every one. */
export interface Distant {
  object: THREE.Group; drawn: { count: number; wanted: number };
  /** On the long loop plants come and go square by square. */
  add(stands: Stand[]): void; drop(square: number): void;
  update(camera: THREE.Vector3, look: THREE.Vector3, wide: number, above: boolean, seen?: ((square: number) => boolean) | null): void;
}

/** Upright cards that turn to face you, listed by the squares of seen.ts so only those in view are drawn. `unit` is the height of a plant of size 1, if small ones turn into pictures sooner. */
export function distant(env: Environment, picture: THREE.Texture, cells: number, stands: Stand[], uFade: THREE.IUniform, lift: string, key: string, unit = 0, squareAt: (x: number, z: number) => number = squareOf): Distant {
  const quad = new THREE.PlaneGeometry(1, 1, 2, 1).translate(0, 0.5, 0), group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: picture, alphaTest: 0.4, alphaToCoverage: !onPhone(), roughness: 0.85, side: THREE.DoubleSide });
  env.patch(mat, {
    key, translucent: 0.17, lift,
    extend: (s) => {
      Object.assign(s.uniforms, { uFade });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aCell; attribute vec3 aTint; varying vec3 vTint; varying vec3 vCome; uniform vec4 uFade;')
        .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
          vec2 at_ = instanceMatrix[3].xz;
          vCome = vec3(clamp((distance(at_, cameraPosition.xz)${unit ? ` * ${SOONER(`instanceMatrix[1].y / ${unit.toFixed(1)}`)}` : ''} - uFade.x) / (uFade.y - uFade.x), 0.0, 1.0), uv * vec2(instanceMatrix[0].x, instanceMatrix[1].y) * 2.2 + fract(at_ * 0.37) * 40.0);
          vMapUv = vec2(((fract(aCell) > 0.25 ? 1.0 - uv.x : uv.x) + floor(aCell)) / ${cells.toFixed(1)}, uv.y); vTint = aTint;`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          vec2 toCam = normalize(cameraPosition.xz - instanceMatrix[3].xz);
          vec3 cr = vec3(toCam.y, 0.0, -toCam.x);
          float bx = position.x * 2.0;
          vec3 objectNormal = normalize(cr * bx * 1.1 + vec3(0.0, 0.25 + 0.6 * (position.y - 0.5), 0.0) + vec3(toCam.x, 0.0, toCam.y) * sqrt(max(0.05, 1.0 - bx * bx)));`)
        // Pictures of trees that are drawn in full cost nothing.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = vCome.x > 0.0 ? cr * position.x + vec3(0.0, position.y, 0.0) : vec3(0.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vTint; varying vec3 vCome;\n${NOISE}`)
        .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
          diffuseColor.rgb *= vTint;
          // The picture fills in twig by twig, not dot by dot.
          if (vCome.x < 1.0) diffuseColor.a *= smoothstep(-0.12, 0.12, vCome.x * 1.24 - 0.12 - vnoise(vCome.yz));`);
      leafLight(s, { wrap: 0.10, bounce: LEAF.bounce, sun: LEAF.sun });
    },
  });
  // All of them in one list, square after square, and in each square those seen from farthest away first, so that one can simply stop early.
  const n = stands.length, all = plants(quad, mat, n), some = plants(quad, mat, Math.min(n || Infinity, onPhone() ? MOST_POCKET : MOST));
  interface Square { square: number; lists: [Float32Array, Float32Array, Float32Array]; far: Float32Array; x: number; z: number; r: number }
  const squares = new Map<number, Square>();
  let o = 0;
  /** `room`: where in the list of all of them the numbers go, or none if they stay with the square. */
  const add = (more: Stand[], room: typeof all.lists | null) => {
    const groups = new Map<number, Stand[]>();
    for (const t of more) {
      const k = squareAt(t.x, t.z), g = groups.get(k);
      if (g) g.push(t); else groups.set(k, [t]);
    }
    for (const [square, list] of groups) {
      list.sort((a, b) => b.far - a.far);
      const box = new THREE.Box2(), p = new THREE.Vector2(), c = list.length;
      const lists: Square['lists'] = room ? [room[0].subarray(o * 16, (o + c) * 16), room[1].subarray(o, o + c), room[2].subarray(o * 3, (o + c) * 3)] : [new Float32Array(c * 16), new Float32Array(c), new Float32Array(c * 3)];
      const [m, cell, tint] = lists;
      list.forEach((t, i) => {
        m[i * 16] = t.w; m[i * 16 + 5] = t.h; m[i * 16 + 10] = t.w; m[i * 16 + 12] = t.x; m[i * 16 + 13] = t.y; m[i * 16 + 14] = t.z; m[i * 16 + 15] = 1;
        cell[i] = t.cell + (t.flip ? 0.5 : 0); t.tint.toArray(tint, i * 3);
        box.expandByPoint(p.set(t.x, t.z));
      });
      o += c;
      box.getCenter(p);
      squares.set(square, { square, lists, far: Float32Array.from(list, (t) => t.far), x: p.x, z: p.y, r: box.getSize(new THREE.Vector2()).length() / 2 + 6 });
    }
  };
  add(stands, all.lists);
  all.mesh.count = n;
  all.mesh.visible = false;
  if (onPhone()) group.add(some.mesh); else group.add(all.mesh, some.mesh);
  const drawn = { count: 0, wanted: 0 };
  return {
    object: group, drawn,
    add(more) { add(more, null); },
    drop(square) { squares.delete(square); },
    update(camera, look, wide, above, seen) {
      above &&= n > 0;
      all.mesh.visible = above; some.mesh.visible = !above;
      if (above) return;
      const near: { q: Square; d: number; count: number }[] = [];
      for (const q of squares.values()) {
        const dx = q.x - camera.x, dz = q.z - camera.z, d = Math.hypot(dx, dz), least = Math.max(0, d - q.r);
        if (d > q.r + 10 && (dx * look.x + dz * look.z) / d < Math.cos(Math.min(Math.PI, Math.acos(wide) + Math.asin(Math.min(1, q.r / d))))) continue;
        if (seen && !seen(q.square)) continue;
        let a = 0, b = q.far.length;
        while (a < b) { const m = (a + b) >> 1; if (q.far[m]! > least) a = m + 1; else b = m; }
        if (a) near.push({ q, d, count: a });
      }
      // The nearest first: they hide what is behind them.
      near.sort((a, b) => a.d - b.d);
      let to = 0;
      for (const { q, count } of near) {
        const c = Math.min(count, some.most - to);
        q.lists.forEach((list, k) => { const w = all.widths[k]!; some.lists[k]!.set(c < count ? list.subarray(0, c * w) : list.subarray(0, count * w), to * w); });
        to += c;
      }
      some.show(to);
      drawn.count = to;
      drawn.wanted = near.reduce((sum, q) => sum + q.count, 0);
    },
  };
}

/** Far plants drawn at once. From the road 16,000 are the most; away from it, where nobody knows what is hidden, those farthest off are left out. */
const MOST = 60_000, MOST_POCKET = 16_000;
/** One mesh of cards and the lists that say where each stands, which picture it shows, and its colour. */
function plants(quad: THREE.BufferGeometry, mat: THREE.Material, most: number) {
  const mesh = new THREE.InstancedMesh(quad.clone(), mat, most), cell = new THREE.InstancedBufferAttribute(new Float32Array(most), 1), tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
  mesh.geometry.setAttribute('aCell', cell);
  mesh.geometry.setAttribute('aTint', tint);
  Object.assign(mesh, { receiveShadow: true, renderOrder: 2, frustumCulled: false, count: 0 });
  const all = [mesh.instanceMatrix, cell, tint];
  return {
    mesh, most, lists: all.map((a) => a.array as Float32Array) as [Float32Array, Float32Array, Float32Array], widths: [16, 1, 3],
    show(n: number) {
      mesh.count = n;
      mesh.visible = n > 0;
      for (const a of all) { a.setUsage(THREE.DynamicDrawUsage); a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
    },
  };
}

/* ------------------------------------------------------------------ the land */

/** A sheet of numbers. A phone keeps them in half the room, rounded to `step`. */
class Field {
  private constructor(private list: ArrayLike<number>, private step: number) {}
  static of(f: Float32Array, step: number) { return onPhone() ? new Field(Uint16Array.from(f, (v) => Math.min(65535, Math.round(v / step))), step) : new Field(f, 1); }
  at(o: number) { return this.list[o]! * this.step; }
}

/** Smooth random hills, 0..1. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => { let k = Math.imul(p, 374761393) ^ Math.imul(q, 668265263); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b);
}

const N = 1024;
/** Metres along the loop between which Street View shows tall pines, a broad grassy verge and only thin undergrowth. */
const OPEN_WOOD = [640, 1820] as const;
export type Garden = (e: number, n: number) => boolean;
/** Distances in metres on a 2 m grid, measured from every cell where `seed` holds. */
function spread(seed: Uint8Array): Float32Array {
  const d = new Float32Array(N * N), a = 2, b = 2.83;
  for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : 1e4;
  for (let j = 1; j < N; j++) for (let i = 1, o = j * N + 1; i < N - 1; i++, o++) d[o] = Math.min(d[o]!, d[o - 1]! + a, d[o - N]! + a, d[o - N - 1]! + b, d[o - N + 1]! + b);
  for (let j = N - 2; j >= 0; j--) for (let i = N - 2, o = j * N + N - 2; i > 0; i--, o--) d[o] = Math.min(d[o]!, d[o + 1]! + a, d[o + N]! + a, d[o + N + 1]! + b, d[o + N - 1]! + b);
  return d;
}

/** What the baked maps say about a place. cover: trees overhead, sand: bare soil, both 0..255; wide: share of woods around; depth, road and house: metres into the woods, to the middle of the loop and to a house; airy and broad as in Land. */
type Layers = Record<'cover' | 'sand' | 'wide' | 'depth' | 'road' | 'house' | 'airy' | 'broad', (e: number, n: number) => number>;

/** Metres to the middle of the road, for a loop too long for a map of it: every square of ground knows the few points of the road that can be the nearest. */
function toRoad({ route }: WorldData): Layers['road'] {
  const SIDE = 64, cells = new Map<number, Float32Array>(), { x, n: rn } = route.data;
  return (e, n) => {
    const a = Math.floor(e / SIDE), b = Math.floor(n / SIDE), k = (a + 1024) * 4096 + b + 1024;
    let c = cells.get(k);
    if (!c) {
      const ce = (a + 0.5) * SIDE, cn = (b + 0.5) * SIDE, near: number[] = [];
      let least = Infinity;
      for (let i = 0; i < x.length; i++) least = Math.min(least, (x[i]! - ce) ** 2 + (rn[i]! - cn) ** 2);
      const most = (Math.sqrt(least) + SIDE * Math.SQRT2) ** 2;
      for (let i = 0; i < x.length; i++) if ((x[i]! - ce) ** 2 + (rn[i]! - cn) ** 2 <= most) near.push(x[i]!, rn[i]!);
      cells.set(k, (c = Float32Array.from(near)));
    }
    let d = Infinity;
    for (let i = 0; i < c.length; i += 2) d = Math.min(d, (c[i]! - e) ** 2 + (c[i + 1]! - n) ** 2);
    return Math.sqrt(d);
  };
}

/** What grows where, read from the baked maps. Every lookup takes east and north. */
export class Land {
  /** Mouths of side streets by squares of 16 m. */
  private corners = new Map<number, { e: number; n: number }[]>();
  private constructor(private map: Layers, private mask: Garden | undefined, mouths: { e: number; n: number }[], private stops: { x: number; n: number; dx: number; dn: number; side: number }[]) {
    for (const m of mouths) { const k = Land.corner(m.e, m.n), c = this.corners.get(k); if (c) c.push(m); else this.corners.set(k, [m]); }
  }
  private static corner(e: number, n: number, a = 0, b = 0) { return (Math.floor(e / 16) + a + 4096) * 16384 + Math.floor(n / 16) + b + 4096; }

  private static cache = new WeakMap<WorldData, Promise<Land>>();
  /** Read once per world; the first caller brings the outlines of the gardens. */
  static of(data: WorldData, garden?: Garden): Promise<Land> {
    let p = Land.cache.get(data);
    if (!p) Land.cache.set(data, (p = Land.load(data, garden)));
    return p;
  }

  private static async load(data: WorldData, garden?: Garden): Promise<Land> {
    // Where side streets meet the loop: drivers need to see round these corners, and nothing tall grows there.
    const mouths: { e: number; n: number }[] = [];
    for (let s = 0; s < data.route.length; s += 1.5) for (const side of [1, -1]) {
      const p = data.route.at(s), d = data.roadHalfAt(s, side) + 4.2, e = p.x - p.dn * side * d, n = p.n + p.dx * side * d;
      if (data.paving.asphaltGap(e, n) < -0.4) mouths.push({ e, n });
    }
    const stops = data.meta.stops.map(([s, side]) => { const p = data.route.at(s); return { x: p.x, n: p.n, dx: p.dx, dn: p.dn, side }; });
    return new Land(data.long ? Land.squares(data, data.long) : await Land.whole(data), garden, mouths, stops);
  }

  /** The long loop: everything was worked out by tools/loop/world.py. */
  private static squares(data: WorldData, { ground, land, wood }: NonNullable<WorldData['long']>): Layers {
    return {
      cover: (e, n) => ground.most(e, n, 1, 0), sand: (e, n) => ground.at(e, n, 2, 0),
      depth: (e, n) => land.at(e, n, 0, 200) / 4, wide: (e, n) => land.at(e, n, 1, 230) / 255, house: (e, n) => { const v = land.at(e, n, 2, 255); return v === 255 ? 1000 : v / 2; },
      road: toRoad(data), airy: (e, n) => wood.at(e, n, 0, 0) / 255, broad: (e, n) => wood.at(e, n, 1, 0) / 255,
    };
  }

  /** The short loop: one picture of all of it, and the rest from that. */
  private static async whole(data: WorldData): Promise<Layers> {
    const img = await new THREE.ImageLoader().loadAsync('/data/ground.png'), inner = data.meta.inner;
    const sheet = () => { const cv = document.createElement('canvas'); cv.width = cv.height = N; return cv.getContext('2d', { willReadFrequently: true })!; };
    const g = sheet();
    g.drawImage(img, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data, raw = new Uint8Array(N * N), sandy = new Uint8Array(N * N), paved = new Uint8Array(N * N);
    for (let i = 0; i < raw.length; i++) { paved[i] = px[i * 4]!; raw[i] = px[i * 4 + 1]!; sandy[i] = px[i * 4 + 2]!; }
    // Undergrowth reaches a little beyond the trunks, so grow the woods by one cell.
    const woods = new Uint8Array(N * N);
    for (let j = 1; j < N - 1; j++) for (let i = 1, o = j * N + 1; i < N - 1; i++, o++) woods[o] = Math.max(raw[o]!, raw[o - 1]!, raw[o + 1]!, raw[o - N]!, raw[o + N]!);
    // Average over 18 m tells a forest from a single garden tree.
    const wide = new Float32Array(N * N), sum = new Float32Array(N * N), K = 4;
    for (let j = 0; j < N; j++) { let s = 0; for (let i = 0; i < N; i++) { s += raw[j * N + i]!; if (i > 2 * K) s -= raw[j * N + i - 2 * K - 1]!; if (i >= 2 * K) sum[j * N + i - K] = s; } }
    for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < N; j++) { s += sum[j * N + i]!; if (j > 2 * K) s -= sum[(j - 2 * K - 1) * N + i]!; if (j >= 2 * K) wide[(j - K) * N + i] = s / (255 * (2 * K + 1) ** 2); } }
    const { x: rx, n: rn } = data.route.data, seed = new Uint8Array(N * N);
    const cell = (e: number, n: number) => { const i = Math.floor((e + inner) / 2), j = Math.floor((inner - n) / 2); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
    for (let i = 0; i < rx.length; i++) { const c = cell(rx[i]!, rn[i]!); if (c >= 0) seed[c] = 1; }
    const loop = spread(seed);
    for (let i = 0; i < seed.length; i++) seed[i] = woods[i]! < 100 || paved[i]! > 120 || loop[i]! < 5 ? 1 : 0;
    const open = spread(seed);
    const h = sheet();
    h.fillStyle = '#fff';
    for (const b of data.meta.buildings) { h.beginPath(); for (const [e, n] of b.p) h.lineTo((e + inner) / 2, (inner - n) / 2); h.closePath(); h.fill(); }
    const hp = h.getImageData(0, 0, N, N).data;
    for (let i = 0; i < seed.length; i++) seed[i] = hp[i * 4 + 3]! > 20 ? 1 : 0;
    const house = spread(seed);
    // What kind of wood it is, on an 8 m grid: tall pines let you look in between their trunks, young growth shuts the view.
    const G = 256, all = new Float32Array(G * G), tall = new Float32Array(G * G), broad = new Float32Array(G * G), airs = new Float32Array(G * G), broads = new Float32Array(G * G), t = data.trees;
    for (let i = 0; i < t.length; i += 6) {
      const a = Math.floor((t[i]! + inner) / 8), b = Math.floor((inner - t[i + 1]!) / 8);
      if (a < 0 || b < 0 || a >= G || b >= G) continue;
      const o = b * G + a;
      all[o]!++; if (t[i + 3]! > 13) tall[o]!++; if (t[i + 4] === 1 || t[i + 4]! >= 4) broad[o]!++;
    }
    for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
      let a = 0, h = 0, l = 0;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const o = (j + y) * G + i + x; a += all[o]!; h += tall[o]!; l += broad[o]!; }
      // Fully so only where Street View shows it (OPEN_WOOD); elsewhere hazel and maple fill much of the gap.
      if (a > 2) { airs[j * G + i] = 0.4 * smoothstep(h / a, 0.55, 0.8); broads[j * G + i] = smoothstep(l / a, 0.2, 0.45); }
    }
    const seen = new Uint8Array(G * G);
    for (let s = OPEN_WOOD[0]; s < OPEN_WOOD[1]; s += 6) {
      const p = data.route.at(s), a = Math.floor((p.x + inner) / 8), b = Math.floor((inner - p.n) / 8);
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const o = (b + y) * G + a + x; if (!seen[o]) { seen[o] = 1; airs[o] = Math.min(1, airs[o]! * 2.5); } }
    }
    const at = (f: Field | Uint8Array, outside: number) => (e: number, n: number) => {
      const i = Math.floor((e + inner) / 2), j = Math.floor((inner - n) / 2);
      return i < 0 || j < 0 || i >= N || j >= N ? outside : f instanceof Field ? f.at(j * N + i) : f[j * N + i]!;
    };
    const coarse = (f: Float32Array) => (e: number, n: number) => {
      const i = Math.floor((e + inner) / 8), j = Math.floor((inner - n) / 8);
      return i < 0 || j < 0 || i > 255 || j > 255 ? 0 : f[j * 256 + i]!;
    };
    return { cover: at(woods, 230), sand: at(sandy, 0), wide: at(Field.of(wide, 1 / 4096), 0.9), depth: at(Field.of(open, 0.2), 50), road: at(Field.of(loop, 0.2), 2000), house: at(Field.of(house, 0.2), 1000), airy: coarse(airs), broad: coarse(broads) };
  }

  /** 1 among tall pines with little beneath them, 0 where young trees and bushes fill the edge. */
  airy(e: number, n: number) { return this.map.airy(e, n); }
  /** Share of broadleaf trees overhead: their litter lets little grow. */
  broad(e: number, n: number) { return this.map.broad(e, n); }
  /** Does anything within `r` metres of here lie in a garden? */
  garden(e: number, n: number, r = 0): boolean {
    if (!this.mask || this.toHouse(e, n) > 60) return false;
    if (this.mask(e, n)) return true;
    if (r > 0) for (let a = 0; a < 8; a++) if (this.mask(e + Math.cos(a * 0.785398) * r, n + Math.sin(a * 0.785398) * r)) return true;
    return false;
  }

  /** Tree cover overhead, 0..1. */
  cover(e: number, n: number) { return this.map.cover(e, n) / 255; }
  /** 0 in the open or under a lone tree, 1 where the map shows real woodland. */
  forest(e: number, n: number) { return this.cover(e, n) > 0.38 ? smoothstep(this.map.wide(e, n), 0.26, 0.46) : 0; }
  sand(e: number, n: number) { return this.map.sand(e, n) / 255; }
  /** Metres into the woods from the nearest street, clearing or meadow. */
  depth(e: number, n: number) { return this.map.depth(e, n); }
  /** Metres to the middle of the loop, within a metre or two. */
  road(e: number, n: number) { return this.map.road(e, n); }
  toHouse(e: number, n: number) { return this.map.house(e, n); }
  /** Metres to the mouth of a side street, if there is one within 16 m. */
  mouth(e: number, n: number) {
    let b = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of this.corners.get(Land.corner(e, n, i, j)) ?? []) b = Math.min(b, (m.e - e) ** 2 + (m.n - n) ** 2);
    return Math.sqrt(b);
  }
  /** On the waiting strip of a bus stop, which reaches `deep` metres back from the road's middle. */
  atStop(e: number, n: number, deep: number) {
    return this.stops.some((p) => { const dx = e - p.x, dn = n - p.n, off = (dn * p.dx - dx * p.dn) * p.side; return Math.abs(dx * p.dx + dn * p.dn) < 13 && off > 0 && off < deep; });
  }
}

/* ------------------------------------------------------------------ instances near the rider */

/** A tree or a bush as somebody on foot meets it: metres to the bark, 0 for a bush, and to where the leaves below head height end. */
export interface Plant { e: number; n: number; stem: number; spread: number }

/** Everything of one kind that stands in one square of ground, ready to copy into a mesh. */
export interface Patch { x: number; z: number; pos: Float32Array; kind: Uint8Array; front: Uint8Array; mat: Float32Array; col: Float32Array }

/** Tells whether a place lies in one of these outlines. */
export function within(outlines: [number, number][][]): (e: number, n: number) => boolean {
  const all = outlines.map((p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), n0: Math.min(...p.map((q) => q[1])), n1: Math.max(...p.map((q) => q[1])) }));
  return (e, n) => all.some(({ p, x0, x1, n0, n1 }) => {
    if (e < x0 || e > x1 || n < n0 || n > n1) return false;
    let hit = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i]!, b = p[j]!;
      if (a[1] > n !== b[1] > n && e < ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  });
}

export class Patches {
  private cells = new Map<number, Patch>();
  constructor(readonly size: number) {}
  static key(a: number, b: number) { return (a + 1024) * 4096 + b + 1024; }
  add(items: { x: number; y: number; z: number; kind: number; front?: boolean | number; m: THREE.Matrix4; c: THREE.Color }[]) {
    const by = new Map<number, typeof items>();
    for (const t of items) { const k = Patches.key(Math.floor(t.x / this.size), Math.floor(t.z / this.size)), g = by.get(k); if (g) g.push(t); else by.set(k, [t]); }
    for (const [k, l] of by) {
      const n = l.length, p: Patch = { x: (Math.floor(l[0]!.x / this.size) + 0.5) * this.size, z: (Math.floor(l[0]!.z / this.size) + 0.5) * this.size, pos: new Float32Array(n * 3), kind: new Uint8Array(n), front: new Uint8Array(n), mat: new Float32Array(n * 16), col: new Float32Array(n * 3) };
      l.forEach((t, i) => { p.pos[i * 3] = t.x; p.pos[i * 3 + 1] = t.y; p.pos[i * 3 + 2] = t.z; p.kind[i] = t.kind; p.front[i] = Number(t.front ?? 0); t.m.toArray(p.mat, i * 16); t.c.toArray(p.col, i * 3); });
      this.cells.set(k, p);
    }
  }
  drop(key: number) { this.cells.delete(key); }
  /** Everything in a square `side` metres wide whose western and northern edge this is. */
  clear(x: number, z: number, side: number) { for (let a = 0; a < side / this.size; a++) for (let b = 0; b < side / this.size; b++) this.cells.delete(Patches.key(x / this.size + a, z / this.size + b)); }
  /** Everything that stands within `reach` of a place: where, what, and how much it is scaled across and upward. */
  within(x: number, z: number, reach: number): { x: number; z: number; kind: number; wide: number; tall: number }[] {
    const out: ReturnType<Patches['within']> = [], k = (v: number) => Math.floor(v / this.size);
    for (let a = k(x - reach); a <= k(x + reach); a++) for (let b = k(z - reach); b <= k(z + reach); b++) {
      const p = this.cells.get(Patches.key(a, b));
      if (p) p.kind.forEach((kind, i) => {
        const px = p.pos[i * 3]!, pz = p.pos[i * 3 + 2]!, m = i * 16;
        if (Math.hypot(px - x, pz - z) < reach) out.push({ x: px, z: pz, kind, wide: Math.hypot(p.mat[m]!, p.mat[m + 2]!), tall: p.mat[m + 5]! });
      });
    }
    return out;
  }
  /** Squares within reach, nearest first so close leaves hide what is behind them; behind the viewer only close ones. */
  around(x: number, z: number, reach: number, look?: THREE.Vector3, wide = -1): Patch[] {
    const s = Math.ceil(reach / this.size), a0 = Math.floor(x / this.size), b0 = Math.floor(z / this.size), out: { p: Patch; d: number }[] = [], r = this.size * 0.72;
    for (let a = -s; a <= s; a++) for (let b = -s; b <= s; b++) {
      const p = this.cells.get(Patches.key(a0 + a, b0 + b));
      if (!p) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d - r > reach) continue;
      if (look && d > r + 10 && (dx * look.x + dz * look.z) / d < Math.cos(Math.min(Math.PI, Math.acos(wide) + Math.asin(Math.min(1, r / d))))) continue;
      out.push({ p, d });
    }
    return out.sort((p, q) => p.d - q.d).map((q) => q.p);
  }
  /** Same, but the squares closest to the sun first: what they shade needs no second look in the shadow map. */
  sunward(x: number, z: number, reach: number, sun: THREE.Vector3): Patch[] {
    return this.around(x, z, reach).sort((p, q) => q.x * sun.x + q.z * sun.z - p.x * sun.x - p.z * sun.z);
  }
}

/**
 * Shapes that only throw shadows would still cost an order to draw in the picture itself, for nothing. So they claim to stand where the sun's
 * camera sees them and the viewer's does not: behind the viewer, far towards the sun or far away from it.
 */
export const offstage = {
  ball: new THREE.Sphere(new THREE.Vector3(), 0.1),
  update(focus: THREE.Vector3, look: THREE.Vector3, sun: THREE.Vector3) { offstage.ball.center.copy(focus).addScaledVector(sun, look.dot(sun) > 0 ? -120 : 185); },
};

/** A growing instanced mesh fed from patches. */
export class Batch {
  n = 0;
  constructor(readonly meshes: THREE.InstancedMesh[]) {}
  static mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, color: boolean): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.count = 0; m.frustumCulled = false; m.receiveShadow = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (color) { m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor!.setUsage(THREE.DynamicDrawUsage); }
    return m;
  }
  /** Drawn into the shadow map and nowhere else. */
  onlyShadow() {
    for (const m of this.meshes) {
      // Close the pinholes between leaves: each would become a square fleck of sun, one shadow texel wide.
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.alphaTest) { mat.alphaToCoverage = false; mat.alphaTest = 0.3; }
      m.castShadow = true; m.onBeforeShadow = () => { m.count = this.n; }; m.onAfterShadow = () => { m.count = 0; };
      m.frustumCulled = true; m.boundingSphere = offstage.ball;
    }
    return this;
  }
  push(p: Patch, i: number) {
    const o = this.n;
    if (o >= this.meshes[0]!.instanceMatrix.count) return;
    for (const m of this.meshes) {
      const a = m.instanceMatrix.array as Float32Array;
      for (let k = 0; k < 16; k++) a[o * 16 + k] = p.mat[i * 16 + k]!;
      if (m.instanceColor) { const c = m.instanceColor.array as Float32Array; c[o * 3] = p.col[i * 3]!; c[o * 3 + 1] = p.col[i * 3 + 1]!; c[o * 3 + 2] = p.col[i * 3 + 2]!; }
    }
    this.n++;
  }
  done(show = true) {
    for (const m of this.meshes) {
      if (show) m.count = this.n;
      m.visible = this.n > 0;
      for (const [attr, size] of [[m.instanceMatrix, 16], [m.instanceColor, 3]] as const) {
        if (!attr) continue;
        attr.clearUpdateRanges();
        if (this.n) { attr.addUpdateRange(0, this.n * size); attr.needsUpdate = true; }
      }
    }
  }
}

/** The farthest any part of a plant lower than `top` reaches from its stem, metres at size 1. */
export function widest(geo: THREE.BufferGeometry, top = Infinity): number {
  const p = geo.getAttribute('position').array as Float32Array;
  let r = 0;
  for (let i = 0; i < p.length; i += 3) if (p[i + 1]! < top) r = Math.max(r, p[i]! ** 2 + p[i + 2]! ** 2);
  return Math.sqrt(r);
}

/** Does something `tall` metres high and `wide` across at this place throw its shadow into the shadow window? */
export function shades(env: Environment, f: THREE.Vector3, x: number, y: number, z: number, wide: number, tall: number): boolean {
  const { right, up } = env, dx = x - f.x, dy = y - f.y, dz = z - f.z;
  if (Math.abs(dx * right.x + dz * right.z) > SHADOW_RADIUS + wide) return false;
  const foot = dx * up.x + dy * up.y + dz * up.z;
  return foot - wide < SHADOW_TOP && foot + tall * up.y + wide > SHADOW_BOTTOM;
}

/** What the viewer has before them, seen from above: from where, which way, and how far to each side in radians. `half` is π where everything counts. */
export interface Sight { x: number; z: number; look: THREE.Vector3; half: number }

/**
 * Does the shadow of something `tall` metres high and `wide` across, standing at this place, fall anywhere the viewer looks? In a wood most shadows
 * fall behind them or behind other trees off to the side. Judged from above along the strip the shadow covers, with metres to spare for falling ground.
 */
export function shadeInSight(eye: Sight, focus: THREE.Vector3, sun: THREE.Vector3, x: number, z: number, wide: number, tall: number): boolean {
  if (eye.half >= Math.PI) return true;
  const long = (tall + 8) / Math.max(0.05, sun.y), n = Math.ceil((long * Math.hypot(sun.x, sun.z)) / 8), r = wide + 5;
  for (let k = 0; k <= n; k++) {
    const px = x - (sun.x * long * k) / n, pz = z - (sun.z * long * k) / n;
    if (Math.hypot(px - focus.x, pz - focus.z) > SHADOW_RADIUS + r) continue; // from there on the baked sunlight counts
    const dx = px - eye.x, dz = pz - eye.z, d = Math.hypot(dx, dz);
    if (d < r + 6 || Math.acos(Math.max(-1, Math.min(1, (dx * eye.look.x + dz * eye.look.z) / d))) < eye.half + Math.asin(r / d)) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ bushes */

const KINDS: { kind: Bush; seed: number }[] = [
  { kind: 'hazel', seed: 3 }, { kind: 'maples', seed: 14 }, { kind: 'rowan', seed: 25 }, { kind: 'cherry', seed: 36 }, { kind: 'dark', seed: 47 },
  { kind: 'birch', seed: 58 }, { kind: 'linden', seed: 69 }, { kind: 'pine', seed: 70 }, { kind: 'bramble', seed: 81 }, { kind: 'spruce', seed: 92 },
  ...inValakampiai([], [{ kind: 'willow' as const, seed: 104 }, { kind: 'lilac' as const, seed: 115 }, { kind: 'garden' as const, seed: 126 }, { kind: 'conifer' as const, seed: 137 }, { kind: 'fir' as const, seed: 148 }]),
];
const [HAZEL, MAPLES, ROWAN, CHERRY, DARK, BIRCH, LINDEN, PINE, BRAMBLE, SPRUCE] = KINDS.map((_, i) => i) as [number, number, number, number, number, number, number, number, number, number];
const REACH = 150; // metres from the loop; nothing farther is ever seen up close
const UP = new THREE.Vector3(0, 1, 0);
const LIFT = 'smoothstep(1.5, 13.0, position.y * instanceMatrix[1][1]) * 0.7';

export class Understorey {
  readonly object = new THREE.Group();
  readonly ready: Promise<void>;
  drawn = { near: 0, mid: 0, cast: 0, all: 0 };
  private patches = new Patches(16);
  private levels: Batch[][] = [];
  private casters: Batch[] = [];
  private fades: THREE.Vector4[] = [];
  /** How far each kind reaches from its stem, metres at size 1. */
  private radius = KINDS.map((k) => Math.max(...([0, 1] as const).map((d) => widest(growBush(k.kind, k.seed, d)))));
  private near = 0;
  private mid = 0;
  far: Distant | null = null;
  private land: Land | null = null;
  /** The bushes of hedges, by squares of ground. */
  private sown = new Map<number, Sprout[]>();

  constructor(private env: Environment, private data: WorldData, renderer: THREE.WebGLRenderer, near: number, mid: number, private seen: Seen | null = null) {
    this.fades = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    this.setRange(near, mid);
    this.ready = this.build(renderer);
  }

  setRange(near: number, mid: number) {
    this.near = near; this.mid = mid;
    this.fades[0]!.set(-2, -1, near - 8, near);
    this.fades[1]!.set(near - 8, near, mid - 14, mid);
    // The picture is there before the last leaves go.
    this.fades[1]!.z = mid - 9;
    this.fades[2]!.set(mid - 14, mid - 5, 1e6, 2e6);
  }

  private async build(renderer: THREE.WebGLRenderer) {
    const land = this.land = await Land.of(this.data), { inner } = this.data.meta;
    const { long, paving } = this.data;
    if (long) for (const t of [...sprouts(paving.info.front?.hedges ?? []), ...seedlings(paving.info.front?.plants ?? [])]) { const k = long.stock.square(t.e, -t.n), l = this.sown.get(k); if (l) l.push(t); else this.sown.set(k, [t]); }
    const { stands, items } = this.data.long ? { stands: [], items: [] } : this.plant(land, -inner, inner, N, rng(2024));
    this.patches.add(items);
    for (const [level, cap] of [[0, 170], [1, 420]] as const) {
      const mat = leafMaterial(this.env, { value: this.fades[level]! }, 5, LIFT, 'bush');
      this.levels.push(KINDS.map((k) => {
        const m = Batch.mesh(growBush(k.kind, k.seed, level), mat, cap, true);
        m.renderOrder = level === 0 ? -6 : -4;
        this.object.add(m);
        return new Batch([m]);
      }));
    }
    const plain = leafMaterial(this.env, { value: new THREE.Vector4(-2, -1, 1e6, 2e6) }, 5, LIFT, 'bush');
    this.casters = KINDS.map((k) => {
      const m = Batch.mesh(growBush(k.kind, k.seed, 2), plain, 120, false);
      this.object.add(m);
      return new Batch([m]).onlyShadow();
    });
    const map = texture('/assets/tex/branches.png', 'color');
    const photo = photograph(renderer, KINDS.map((k, i) => ({
      parts: [new THREE.Mesh(growBush(k.kind, k.seed, 0), new THREE.MeshBasicMaterial({ map, alphaTest: 0.35, vertexColors: true, side: THREE.DoubleSide }))],
      half: this.radius[i]!, top: BUSHES[k.kind].H * 1.08,
    })), 192, 256);
    this.far = distant(this.env, photo.texture, KINDS.length, stands, { value: this.fades[2]! }, 'smoothstep(1.5, 13.0, position.y * instanceMatrix[1][1]) * 0.7', 'far-bush', 0, this.seen?.square);
    this.object.add(this.far.object);
    await arrived(map);
    photo.draw();
  }

  /** On the long loop: the bushes of one square of ground, `side` metres wide. */
  grow(square: number, x: number, z: number, side: number) {
    if (!this.land || !this.far) return;
    const { stands, items } = this.plant(this.land, x, -z, side / 2, rng(square + 2024));
    this.sow(square, stands, items);
    this.patches.add(items);
    this.far.add(stands);
  }
  /** The hedges in a square. Beside paving there is room only for smaller bushes. */
  private sow(square: number, stands: Stand[], items: Parameters<Patches['add']>[0]) {
    const { data, radius } = this;
    for (const { e: east, n: north, kind: what, wide, high, pick, far, tone } of this.sown.get(square) ?? []) {
      let e = east, n = north, room = data.paving.gap(e, n) - 0.1;
      if (LONG && room < wide / 2) { // it steps back from the footpath rather than growing as thin as a pole
        const back = Math.min(wide / 2 - room, 1.2);
        for (let a = 0; a < 6.2; a += 0.785) { const x = east + Math.cos(a) * back, y = north + Math.sin(a) * back, free = data.paving.gap(x, y) - 0.1; if (free > room + 0.05) { e = x; n = y; room = free; } }
      }
      const kind = KINDS.findIndex((k) => k.kind === what), b = BUSHES[what], half = Math.min(wide / 2, room), y = data.heightAt(e, n) - 0.05;
      if (half < 0.25) continue;
      const s = half / radius[kind]!, sh = high / b.H, turn = pick * 40, l = lerp(0.88, 1.2, (pick * 7.3) % 1), hue = (((pick * 31) % 1) - 0.5) * 0.2, c = new THREE.Color(l * (1 + hue) * 0.93, l, l * (1 - hue) * 0.62);
      if (tone) c.setRGB(l * tone[0], l * tone[1], l * tone[2]);
      items.push({ x: e, y, z: -n, kind, front: true, m: new THREE.Matrix4().compose(new THREE.Vector3(e, y, -n), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(s, sh, s)), c });
      stands.push({ x: e, y, z: -n, w: 2 * half, h: b.H * 1.08 * sh, cell: kind, tint: c, flip: pick > 0.5, far });
    }
  }
  clear(square: number, x: number, z: number, side: number) { this.patches.clear(x, z, side); this.far?.drop(square); }

  /** Goes over `cells` by `cells` squares of 2 m from the north-western corner `west`, `north`. */
  private plant(land: Land, west: number, north: number, cells: number, r: () => number) {
    const { data, radius } = this, items: Parameters<Patches['add']>[0] = [], stands: Stand[] = [];
    const q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3(), river = data.meta.river.level;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const e = i * 2 + west + r() * 2, n = north - j * 2 - r() * 2, roll = r(), pick = r(), size = r(), tone = r(), turn = r() * 6.28;
      const road = land.road(e, n);
      if (road > REACH || road < 5) continue;
      const forest = land.forest(e, n);
      if (forest <= 0) continue;
      const depth = land.depth(e, n), airy = land.airy(e, n), lush = noise(e / 9 + 40, n / 9), group = noise(e / 23, n / 23 + 70);
      // Thin and broken: drifts of young growth at the edge with gaps between them, where trunks and the dark of the wood show.
      let p = lerp(road < 45 ? 0.24 : 0.05, 0.62, 1 - smoothstep(depth, 7, 15)) * forest * lerp(0.12, 1.35, smoothstep(lush * 0.6 + group * 0.4, 0.28, 0.68));
      p *= 1 - (data.long ? 0.95 : 0.62) * airy;
      // Around Kazlų Rūda somebody noted how thick it grows. Where that is more than thin, young trees and bushes shut the edge of the wood.
      const shut = data.long ? smoothstep(1 - airy, 0.38, 0.65) * (1 - smoothstep(depth, 5, 10)) * forest : 0;
      p = Math.max(p, 0.6 * shut);
      const house = land.toHouse(e, n);
      if (house < 22) p *= house < 9 ? 0.06 : 0.35;
      if (roll > p) continue;
      if (data.bare?.(e, n)) continue;
      const y = data.heightAt(e, n), low = y - river < 5;
      let kind: number;
      const firs = MAP.wild ? 1 - smoothstep(land.broad(e, n), 0.15, 0.45) : 0; // under tall pines and spruces young ones come up, and little else
      if (firs > (tone * 5.3) % 1) { const t = (pick * 7.13) % 1; kind = t < 0.48 ? SPRUCE : t < 0.74 ? PINE : t < 0.85 ? ROWAN : t < 0.93 ? BIRCH : BRAMBLE; }
      else if (pick < lerp(0.34 - 0.2 * shut, 0.12, smoothstep(depth, 1, 7))) kind = BRAMBLE;
      else {
        const t = (pick * 7.13) % 1, wood = group + (tone - 0.5) * 0.35;
        if (low) kind = t < 0.35 ? CHERRY : t < 0.6 ? DARK : t < 0.78 ? BIRCH : t < 0.9 ? ROWAN : LINDEN;
        else if (wood < 0.36) kind = t < 0.42 ? HAZEL : t < 0.56 ? LINDEN : t < 0.72 ? DARK : t < 0.88 ? SPRUCE : ROWAN;
        else if (wood < 0.62) kind = t < 0.52 ? MAPLES : t < 0.68 ? SPRUCE : t < 0.84 ? HAZEL : LINDEN;
        else kind = t < 0.24 ? ROWAN : t < 0.38 ? CHERRY : t < 0.54 ? LINDEN : t < 0.66 ? BIRCH : t < 0.78 ? PINE : t < 0.90 ? SPRUCE : MAPLES;
      }
      const b = BUSHES[KINDS[kind]!.kind], young = depth > 14 ? 0.8 : 1;
      let s = lerp(0.68 + 0.14 * shut, 1.28, size) * young * (1 - 0.22 * airy);
      if (kind === BRAMBLE) s *= 0.9;
      // Every branch stays off the paving; where there is little room a smaller bush grows. The map sees no farther than 4 m.
      const gap = data.paving.gap(e, n), fits = (gap - 0.12) / radius[kind]!;
      if (gap < 3.9 || fits < s) { if (fits < 0.5) continue; s = Math.min(s, fits); }
      const wide = b.R * s, tree = b.H > 5;
      // Grass and dust first, then leaves: a strip along the loop, a narrower one along everything else.
      const strip = road < 15 ? 0.9 + 2.2 * noise(e / 14 + 9, n / 14 + 5) + 1.3 * airy : 0.6;
      if (gap < 3.9 && gap < strip + wide * (tree ? 0.8 : 0.9)) continue;
      if (data.paving.dirtGap(e, n) < 0.5 + wide * 0.65 || land.sand(e, n) > 0.45) continue;
      if (road < 16 && (land.atStop(e, n, 9) || (kind !== BRAMBLE && land.mouth(e, n) < 7.5))) continue;
      if (house < 4 + wide || land.garden(e, n, radius[kind]! * s * 1.05)) continue;
      const sh = s * lerp(0.88, 1.16, (size * 3.7) % 1), m = new THREE.Matrix4().compose(pos.set(e, y - 0.05, -n), q.setFromAxisAngle(Y, turn), sc.set(s, sh, s));
      const l = lerp(0.80, 1.20, tone), hue = ((tone * 5.3) % 1 - 0.5) * 0.22, c = new THREE.Color(l * (1 + hue), l, l * (1 - hue * 1.2));
      if (data.long && kind !== SPRUCE && kind !== PINE) { c.r *= 0.93; c.b *= 0.62; }
      items.push({ x: e, y, z: -n, kind, front: depth < 5.5, m, c });
      const far = this.seen?.far('bush', e, -n) ?? Infinity;
      if (far || !onPhone()) stands.push({ x: e, y: y - 0.05, z: -n, w: radius[kind]! * 2 * s, h: b.H * 1.08 * sh, cell: kind, tint: c, flip: tone > 0.5, far });
    }
    this.drawn.all += items.length;
    return { stands, items };
  }

  /** The bushes within `reach` of a place, and how far their leaves spread. */
  around(e: number, n: number, reach: number): Plant[] {
    return this.patches.within(e, -n, reach + 3).map((b) => ({ e: b.x, n: -b.z, stem: 0, spread: this.radius[b.kind]! * b.wide * 0.8 })).filter((b) => Math.hypot(b.e - e, b.n - n) - b.spread < reach);
  }

  /** Choose which bushes are drawn in full, roughly, or as pictures. */
  place(c: THREE.Vector3, look: THREE.Vector3, wide: number) {
    if (!this.levels.length) return;
    for (const l of this.levels) for (const b of l) b.n = 0;
    for (const p of this.patches.around(c.x, c.z, this.mid + 6, look, wide)) for (let i = 0; i < p.kind.length; i++) {
      const d = Math.hypot(p.pos[i * 3]! - c.x, p.pos[i * 3 + 2]! - c.z), k = p.kind[i]!;
      // Six metres to spare: the lists are made anew only every three, and a preview rider covers as much in one frame.
      if (d < this.near + 6) this.levels[0]![k]!.push(p, i);
      if (d > this.near - 14 && d < this.mid + 6) this.levels[1]![k]!.push(p, i);
    }
    for (const l of this.levels) for (const b of l) b.done();
    this.drawn.near = this.levels[0]!.reduce((s, b) => s + b.n, 0);
    this.drawn.mid = this.levels[1]!.reduce((s, b) => s + b.n, 0);
  }

  cast(f: THREE.Vector3, eye: Sight) {
    if (!this.casters.length) return;
    for (const b of this.casters) b.n = 0;
    // Only the front row: farther in, the big trees already shade everything.
    for (const p of this.patches.sunward(f.x, f.z, 46, this.data.sunDir)) for (let i = 0; i < p.kind.length; i++) {
      if (!p.front[i]) continue;
      const b = BUSHES[KINDS[p.kind[i]!]!.kind];
      if (shades(this.env, f, p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!, b.R * 1.2, b.H * 1.2) && shadeInSight(eye, f, this.data.sunDir, p.pos[i * 3]!, p.pos[i * 3 + 2]!, b.R * 1.2, b.H * 1.2)) this.casters[p.kind[i]!]!.push(p, i);
    }
    for (const b of this.casters) b.done(false);
    this.drawn.cast = this.casters.reduce((s, b) => s + b.n, 0);
  }
}
