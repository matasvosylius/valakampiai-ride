/**
 * The other cyclists on the loop: road and time trial bikes, and people with their own kit, bike, helmet, skin and
 * size. The six teams wear the jerseys of real amateur teams of Vilnius (see kits.ts); those people are invented. The playable
 * riders are in people.ts. They are only made for friends who ride along from other computers.
 *
 * Each person is one draw call: bike, clothes, skin and spokes share a mesh and a material that tells them apart by `aKind`.
 */
import * as THREE from 'three';
import { TEAMS, type Cyclist, type Who } from '../ride/road-users';
import { cueShape } from '../ride/cue';
import { PUSH } from '../ride/nose';
import { SKIN } from './body';
import { iblWithTrees, shade } from './cars';
import { Saddle } from '../ride/saddle';
import { LEGS } from '../ride/bunch';
import { footing } from './footing';
import { kitTexture, type Kit, type Outfit } from './kits';
import { BARE, BLACK, BROWN, carbon, FAIR, FRIENDS, lookOf, palette, TANNED, WHITE, type Person } from './people';
import { buildFigure, forgetBodies, prepareRider, Rider, type Figure, type Model, type Part } from './rider';
import { PAINT_LIST, paletteTextures, type OWN, type Paint } from './solid';
import { onPhone } from './device';
import { small } from './textures';
import { breathe } from './thrift';
import type { WorldContext, WorldPart } from './types';

export interface CyclistsPart extends WorldPart {
  /** Puts everybody in the list on the road and hides the rest. */
  drive(list: readonly Cyclist[], dt: number): void;
  /** Slot of the cyclist under the pointer, generously measured, or null. */
  pick(ray: THREE.Ray): number | null;
  /** Makes those whom somebody in the same ride rides as, if they aren't there yet. Until then others stand in for them. */
  prepare(who: readonly Who[]): Promise<void>;
  /** A Farmer's Blow by somebody who is not in the list: the rider. */
  puff(who: THREE.Object3D, speed: number): void;
  /** Who plays the cyclist in this slot, as a number that means the same on every computer, or -1. See `Cyclist.as`. */
  plays(slot: number): number;
}

// ───────────────────────────────────────────────────────────── who they are

const PEOPLE: Person[] = [
  { build: 'woman', size: 0.945, girth: 0, skin: FAIR, flash: true,
    kit: { design: 'yoke', main: '#1f5f68', second: '#e9dfc8', trim: '#e07a3c', sleeve: '#e9dfc8', cuff: '#1f5f68', shorts: '#15181c', gripper: '#1f5f68', sock: '#e9e4d8' },
    paint: { frame: '#d9d5ca', tape: '#e8e4da', saddle: '#d8d3c6', helmet: '#e8e5dd', lens: '#4a2410', hair: '#6b4320', glove: '#24474d', shoe: '#e9e6df', bottle: '#2b6d77', bottleTop: '#e9e6df' } },
  { build: 'man', size: 1.02, girth: 0.024, skin: FAIR, flash: false,
    kit: { design: 'hoops', main: '#22406e', second: '#f0ece2', trim: '#f0ece2', sleeve: '#22406e', cuff: '#f0ece2', shorts: '#121418', gripper: '#22406e', sock: '#22406e' },
    paint: { frame: '#1b1c1e', tan: '#1a1a1a', helmet: '#1f2023', lens: '#20262c', glove: '#e2dfd8', shoe: '#1c1c1e', bottle: '#c33a2c', bottleTop: '#1a1a1a' } },
  { build: 'man', size: 0.985, girth: 0, skin: TANNED, flash: true,
    kit: { design: 'fade', main: '#e8a51f', second: '#d2521d', trim: '#1c1f24', sleeve: '#d2521d', cuff: '#1c1f24', shorts: '#17191d', gripper: '#17191d', sock: '#f1ede4' },
    paint: { frame: '#8f1f1a', tan: '#1a1a1a', helmet: '#d9561f', lens: '#1f2f45', glove: '#1c1d20', shoe: '#ece9e2', bottle: '#e6e3da' } },
  { build: 'woman', size: 0.97, girth: 0.004, skin: TANNED, flash: false,
    kit: { design: 'slash', main: '#6f2c4f', second: '#e98f86', trim: '#f3e9dc', sleeve: '#6f2c4f', cuff: '#e98f86', shorts: '#1a1720', gripper: '#6f2c4f', sock: '#e98f86' },
    paint: { frame: '#5f7f86', helmet: '#26262a', lens: '#3a1626', hair: '#1c120c', glove: '#2a1d28', shoe: '#e4e1da', bottle: '#efe9df', bottleTop: '#6f2c4f' } },
  { build: 'man', size: 1.0, girth: 0.008, skin: BROWN, flash: true,
    kit: { design: 'band', main: '#eceae3', second: '#2c7a55', trim: '#17352a', sleeve: '#eceae3', cuff: '#2c7a55', shorts: '#101215', gripper: '#2c7a55', sock: '#eceae3' },
    paint: { frame: '#2f5d47', tape: '#6b4526', saddle: '#5c3a20', helmet: '#eceae4', lens: '#2a2016', glove: '#17191b', shoe: '#ebe8e1', bottle: '#dedbd2' } },
  { build: 'man', size: 1.035, girth: 0.034, skin: FAIR, flash: true,
    kit: { design: 'plain', main: '#c9d62c', second: '#5d6266', trim: '#5d6266', sleeve: '#c9d62c', cuff: '#5d6266', shorts: '#1a1c1f', gripper: '#1a1c1f', sock: '#1d1f22' },
    paint: { frame: '#7b8084', tan: '#1a1a1a', helmet: '#c43127', lens: '#2a2a2a', glove: '#2a2c2f', shoe: '#2b2c2e', bottle: '#3a6fb0', bottleTop: '#e0e0e0' } },
  { build: 'woman', size: 0.955, girth: 0, skin: FAIR, flash: true,
    kit: { design: 'halves', main: '#20242c', second: '#5fb3a4', trim: '#ece7db', sleeve: '#20242c', cuff: '#5fb3a4', shorts: '#14161a', gripper: '#5fb3a4', sock: '#20242c' },
    paint: { frame: '#c9b27c', tan: '#1a1a1a', helmet: '#5fb3a4', lens: '#1c2e33', hair: '#b08a4e', glove: '#1d1f22', shoe: '#26272a', bottle: '#5fb3a4' } },
  // Triathletes.
  { build: 'man', bike: 'tt', lid: 'aero', size: 1.0, girth: 0, skin: TANNED, flash: false,
    kit: { design: 'yoke', main: '#17181b', second: '#d8452c', trim: '#f0efec', sleeve: '#d8452c', cuff: '#17181b', shorts: '#17181b', gripper: '#17181b', sock: '#f0efec' },
    paint: { frame: '#1a1b1e', mast: '#1a1b1e', rim: '#17181a', tan: '#161616', helmet: '#e9e9e6', lens: '#2a1a33', glove: '#17181b', shoe: '#ecebe7', bottle: '#d8452c', tape: '#1a1a1b' } },
  { build: 'woman', bike: 'tt', lid: 'aero', size: 0.965, girth: 0, skin: FAIR, flash: true,
    kit: { design: 'slash', main: '#174a63', second: '#58c0c4', trim: '#f0efec', sleeve: '#174a63', cuff: '#58c0c4', shorts: '#12313f', gripper: '#58c0c4', sock: '#f0efec' },
    paint: { frame: '#e4e4e0', mast: '#17181a', rim: '#17181a', tan: '#161616', helmet: '#1b1c1f', lens: '#5a3416', hair: '#7a5330', glove: '#174a63', shoe: '#e8e7e2', bottle: '#58c0c4' } },
  { build: 'man', bike: 'tt', lid: 'aero', size: 1.03, girth: 0.01, skin: FAIR, flash: true,
    kit: { design: 'halves', main: '#e6e6e2', second: '#2a5bd0', trim: '#17181b', sleeve: '#2a5bd0', cuff: '#e6e6e2', shorts: '#15161a', gripper: '#2a5bd0', sock: '#15161a' },
    paint: { frame: '#b3231f', mast: '#17181a', rim: '#17181a', tan: '#161616', helmet: '#2a5bd0', lens: '#20262c', glove: '#e6e6e2', shoe: '#1c1c1e', bottle: '#e6e6e2' } },
];

// Two middle-aged rivals share one Pinarello model and wear different AliExpress kits.
const RIVALS: Person[] = [
  { build: 'masters', bike: 'pinarello', size: 1, girth: 0.027, skin: FAIR, flash: true,
    kit: { design: 'express', main: '#082bb8', second: '#f42d18', trim: '#f8ff04', sleeve: '#082bb8', cuff: '#f8ff04', shorts: '#111325', gripper: '#f42d18', sock: '#f8ff04' },
    paint: { frame: '#ec1d13', fork: WHITE, tape: WHITE, tan: BLACK, helmet: '#e83219', lens: '#263347', glove: WHITE, shoe: WHITE, bottle: '#ffe309' } },
  { build: 'masters', bike: 'pinarello', size: 1, girth: 0.016, skin: TANNED, flash: false,
    kit: { design: 'express', main: '#ec3023', second: '#20202b', trim: '#ffffff', sleeve: '#fff720', cuff: '#20202b', shorts: '#18181c', gripper: '#fff720', sock: WHITE },
    paint: { frame: '#f4e3bf', fork: BLACK, tape: '#ed211a', tan: BLACK, helmet: WHITE, lens: '#8f3610', glove: BLACK, shoe: BLACK, bottle: '#f3250d' } },
];

/** Four of each team. They share the jersey; bikes, helmets and bodies are their own. */
const BODIES: Pick<Person, 'build' | 'size' | 'girth' | 'skin' | 'lid'>[] = [
  { build: 'man', size: 1.0, girth: 0, skin: FAIR, lid: 'open' }, { build: 'man', size: 0.975, girth: 0.004, skin: TANNED }, { build: 'woman', size: 0.955, girth: 0, skin: FAIR }, { build: 'man', size: 1.03, girth: 0.014, skin: FAIR, lid: 'open' }];
const RIDES: Record<(typeof TEAMS)[number], Person['paint'][]> = {
  energus: [{ frame: '#2e1a30', helmet: WHITE, shoe: WHITE, glove: BARE, lens: '#26303a' }, { frame: '#2e1a30', helmet: WHITE, shoe: WHITE, glove: BARE, lens: '#7fa6c9' }, { frame: '#1b1c1f', helmet: WHITE, shoe: WHITE, glove: BARE, hair: '#8a6236', lens: '#26303a' }, { frame: '#2e1a30', helmet: WHITE, shoe: WHITE, glove: BLACK, lens: '#7fa6c9' }],
  siandien: [{ frame: '#e4e5e4', mast: '#e4e5e4', helmet: '#a9adb0', shoe: WHITE, glove: BLACK, lens: '#1d1f22' }, { frame: '#e4e5e4', mast: '#e4e5e4', helmet: WHITE, shoe: WHITE, glove: WHITE, lens: '#5a3416' }, { frame: '#2f4a52', helmet: WHITE, shoe: WHITE, glove: BLACK, hair: '#3a2416', lens: '#24303a' }, { frame: '#1b1c1f', helmet: BLACK, shoe: WHITE, glove: BLACK, lens: '#1d1f22' }],
  colibri: [{ frame: '#1d2147', helmet: WHITE, shoe: WHITE, glove: BLACK, lens: '#26222e' }, { frame: '#b7b2a6', helmet: BLACK, shoe: BLACK, glove: BLACK, lens: '#1d1f22' }, { frame: '#e3e4e4', mast: '#e3e4e4', helmet: WHITE, shoe: WHITE, glove: '#1d2147', hair: '#5a3a20', lens: '#40162a' }, { frame: '#1b1c1f', helmet: WHITE, shoe: WHITE, glove: BLACK, lens: '#26222e' }],
  topteam: [{ frame: '#24262a', helmet: WHITE, shoe: WHITE, glove: '#e07a9a', lens: '#2f6b4a' }, { frame: '#dcdcd8', mast: '#dcdcd8', helmet: WHITE, shoe: WHITE, glove: BLACK, lens: '#24303a' }, { frame: '#c9b27c', helmet: WHITE, shoe: WHITE, glove: '#3aa6ab', hair: '#2a1a12', lens: '#5a3416' }, { frame: '#24262a', helmet: '#26282c', shoe: BLACK, glove: BLACK, lens: '#1d1f22' }],
  kalve: [{ frame: '#e8e9e8', mast: '#e8e9e8', helmet: WHITE, shoe: WHITE, glove: BARE, glasses: '#f0761c', lens: '#2a1730' }, { frame: '#1b1c1f', helmet: WHITE, shoe: WHITE, glove: BARE, lens: '#24303a' }, { frame: '#e8e9e8', mast: '#e8e9e8', helmet: WHITE, shoe: WHITE, glove: BLACK, hair: '#6b4320', lens: '#40162a' }, { frame: '#1d2f66', helmet: BLACK, shoe: WHITE, glove: BLACK, glasses: '#f0761c', lens: '#1d1f22' }],
  blitz: [{ frame: '#1c1f22', tan: '#7d4e2c', helmet: BLACK, shoe: WHITE, glove: BARE, glasses: '#3fb8ae', lens: '#b8321f', bottle: '#c21f6e', bottleTop: '#1a1a1a' }, { frame: '#d9dbdc', mast: '#d9dbdc', helmet: WHITE, shoe: WHITE, glove: BARE, glasses: '#3fb8ae', lens: '#1d1f22' }, { frame: '#1f3a35', helmet: WHITE, shoe: WHITE, glove: BARE, hair: '#4a2f1c', lens: '#24303a' }, { frame: '#f4301c', mast: '#35b3a8', helmet: WHITE, shoe: WHITE, glove: BARE, glasses: '#2f8fd0', lens: '#2f8fd0', bottle: '#e6e6e2' }],
};
for (const team of TEAMS) RIDES[team].forEach((paint, i) => PEOPLE.push({ ...BODIES[i]!, kit: team, flash: i !== 1, paint: { ...carbon, ...paint } }));

/** On a phone one of each kind has to do, with as many doubles as there can be on the road at once. */
const few = () => { const seen = new Set<string>(); return PEOPLE.filter((p) => { const k = typeof p.kit === 'string' ? p.kit : `${p.build} ${p.bike}`; return !(p.lid === 'open' || (p.bike === 'tt' && p.build !== 'man')) && !seen.has(k) && !!seen.add(k); }); };
const DOUBLES = 3;
/** Everybody there is. Their places in here go from one computer to the other. */
const EVERYBODY = [...PEOPLE, ...RIVALS];

// ───────────────────────────────────────────────────────────── one mesh for everything

const KIND = { paint: 0, cloth: 1, skin: 2, spokes: 3 } as const;
const PARTS: [Part, number, Paint?][] = [['hard', KIND.paint], ['head', KIND.paint], ['cloth', KIND.cloth], ['torso', KIND.cloth], ['skin', KIND.skin], ['face', KIND.skin], ['spokes', KIND.spokes, 'satin'], ['chain', KIND.paint, 'chain'], ['screen', KIND.paint, 'dark']];

function merge(figure: Figure): THREE.BufferGeometry {
  const list = PARTS.map(([p, kind, paint]) => ({ g: figure.parts[p], kind, u: paint ? (PAINT_LIST.indexOf(paint) + 0.5) / PAINT_LIST.length : null }));
  const n = list.reduce((s, q) => s + q.g.getAttribute('position').count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), kinds = new Uint8Array(n), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), idx: number[] = [];
  let at = 0;
  for (const { g, kind, u } of list) {
    const a = (name: string) => g.getAttribute(name).array, count = g.getAttribute('position').count;
    pos.set(a('position'), at * 3); nor.set(a('normal'), at * 3); si.set(a('skinIndex'), at * 4); sw.set(a('skinWeight'), at * 4);
    if (u === null) uv.set(a('uv'), at * 2); else for (let i = 0; i < count; i++) { uv[(at + i) * 2] = u; uv[(at + i) * 2 + 1] = 0.5; }
    const c = a('color');
    // Skin keeps only its shading; everybody brings their own tone.
    for (let i = 0; i < count * 3; i++) col[at * 3 + i] = kind === KIND.skin ? c[i]! / SKIN[i % 3]! : c[i]!;
    kinds.fill(kind, at, at + count);
    for (const v of g.index!.array) idx.push(v + at);
    at += count;
  }
  return pack(pos, nor, uv, col, kinds, si, sw, idx);
}

function pack(pos: Float32Array, nor: Float32Array, uv: Float32Array, col: Float32Array, kinds: Uint8Array, si: Uint8Array, sw: Float32Array, idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor, (v) => Math.round(THREE.MathUtils.clamp(v, -1, 1) * 127)), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col, (v) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255)), 3, true));
  g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.45);
  return g;
}

/** The same mesh for farther away: points that share a cell move to one place, and those with the same paint become one. Thin things also keep their two sides apart. */
function thin(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const a = (name: string) => g.getAttribute(name).array, pos = a('position'), nor = a('normal'), uv = a('uv'), kind = a('aKind'), si = a('skinIndex'), sw = a('skinWeight'), n = kind.length;
  const col = a('color'), cells = new Map<string, number>(), places = new Map<string, number[]>(), to = new Uint32Array(n), keep: number[] = [], spot: number[][] = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!, k = kind[i]!, cloth = k === KIND.cloth;
    // Seams of the cloth keep both their ends of the texture.
    const side = k === KIND.paint || k === KIND.spokes ? (nor[i * 3]! > 0 ? 1 : 0) + (nor[i * 3 + 1]! > 0 ? 2 : 0) + (nor[i * 3 + 2]! > 0 ? 4 : 0) : 0, mark = cloth ? Math.floor(uv[i * 2]! * 8) * 16 + Math.floor(uv[i * 2 + 1]! * 8) : Math.round(uv[i * 2]! * PAINT_LIST.length * 2);
    const where = `${k},${side},${cloth ? 0 : mark},${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`, key = `${where},${mark}`;
    let p = places.get(where), c = cells.get(key);
    if (!p) places.set(where, (p = [0, 0, 0, 0, 0, 0, 0, i]));
    if (c === undefined) { cells.set(key, (c = keep.length)); keep.push(i); spot.push(p); }
    to[i] = c;
    p[0]! += x; p[1]! += y; p[2]! += z; p[3]!++;
    for (let e = 0; e < 3; e++) p[4 + e]! += nor[i * 3 + e]!;
  }
  const idx: number[] = [], seen = new Set<string>();
  for (let t = 0; t < g.index!.count; t += 3) {
    const [p, q, r] = [to[g.index!.getX(t)]!, to[g.index!.getX(t + 1)]!, to[g.index!.getX(t + 2)]!];
    if (p === q || q === r || r === p) continue;
    const key = p < q && p < r ? `${p},${q},${r}` : q < r ? `${q},${r},${p}` : `${r},${p},${q}`;
    if (!seen.has(key)) { seen.add(key); idx.push(p, q, r); }
  }
  // One place has one direction and one set of bones, or cracks would open when it moves.
  const from = (src: ArrayLike<number>, w: number, scale: number, shared: boolean) => { const out = new Float32Array(keep.length * w); keep.forEach((i, c) => { const q = shared ? spot[c]![7]! : i; for (let e = 0; e < w; e++) out[c * w + e] = src[q * w + e]! * scale; }); return out; };
  const mid = new Float32Array(keep.length * 3), face = new Float32Array(keep.length * 3);
  spot.forEach((p, c) => { const l = Math.hypot(p[4]!, p[5]!, p[6]!) || 1; for (let e = 0; e < 3; e++) { mid[c * 3 + e] = p[e]! / p[3]!; face[c * 3 + e] = p[4 + e]! / l; } });
  return pack(mid, face, from(uv, 2, 1, false), from(col, 3, 1 / 255, false), Uint8Array.from(from(kind, 1, 1, true)), Uint8Array.from(from(si, 4, 1, true)), from(sw, 4, 1, true), idx);
}

/** Changed every frame, read by the shaders. */
interface Dials { uSpin: { value: number }; uLight: { value: number }; uGone: { value: number } }

function dress(ctx: WorldContext, person: Person, kit: THREE.Texture, orm: THREE.Texture, own: Model, dials: Dials): THREE.Material {
  const mat = new THREE.MeshPhysicalMaterial({ map: kit, normalMap: own.cloth.normal, vertexColors: true, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, shadowSide: THREE.DoubleSide });
  const uniforms = { uPalette: { value: palette(person) }, uOrm: { value: orm }, uSkin: { value: new THREE.Vector3(...person.skin) }, uGirth: { value: person.girth }, ...dials };
  return shade(mat, ctx, 'cyclist', (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; uniform float uGirth;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vKind = aKind;
        if (aKind > 0.5 && aKind < 2.5) {
          // Weight sits round the middle, a little of it everywhere else.
          float middle = smoothstep(0.98, 1.12, position.y) * smoothstep(1.43, 1.24, position.y) * step(aKind, 1.5);
          transformed += objectNormal * uGirth * (0.12 + 0.88 * middle);
        }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; uniform sampler2D uPalette, uOrm; uniform vec3 uSkin; uniform float uSpin, uLight, uGone;\nfloat grain() { return fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); }')
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 fin = vec4(0.0, 0.82, 0.0, 0.45), cloth = texture2D(map, vMapUv), dab = texture2D(uPalette, vMapUv), wear = texture2D(uOrm, vMapUv);
        float lamp = 0.0;
        // Whoever gets into the camera's way dissolves.
        if (grain() < uGone) discard;
        if (vKind < 0.5 || vKind > 2.5) {
          // Spokes dissolve as the wheels turn faster.
          if (vKind > 2.5 && grain() < uSpin) discard;
          diffuseColor.rgb = dab.rgb; fin = wear; lamp = dab.a;
        } else if (vKind < 1.5) diffuseColor.rgb = cloth.rgb;
        else { diffuseColor.rgb = uSkin; fin = vec4(0.0, 0.56, 0.0, 0.7); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fin.g;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fin.b;')
      .replace('#include <normal_fragment_maps>', 'if (vKind > 0.5 && vKind < 1.5) {\n#include <normal_fragment_maps>\n}')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.03, 0.015) * lamp * uLight;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= mix(fin.a, 1.0, fin.b); material.specularF90 = mix(fin.a, 1.0, fin.b);
        material.clearcoat = fin.r;`);
  });
}

// ───────────────────────────────────────────────────────────── on the road

/** Distances in metres where the simpler meshes take over, and where nobody is drawn any more. */
const RANGE = [11, 38], GONE = 620, CAST = 60;
/** Whoever rides just at one of these distances keeps the mesh they have, or it would flicker. */
const HOLD = 0.08;
const LOOK = new THREE.Vector3(), NEAR = new THREE.Vector3(), UP = new THREE.Vector3(), SEG = new THREE.Line3();

/** What comes out of a nose: a dozen specks that fly to the verge and are gone. */
class Drops {
  readonly object: THREE.InstancedMesh;
  private list: { at: THREE.Vector3; v: THREE.Vector3; size: number; left: number }[] = [];
  private m = new THREE.Matrix4();
  constructor(ctx: WorldContext) {
    this.object = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), ctx.patch(new THREE.MeshStandardMaterial({ color: 0xdfe3d2, roughness: 0.2, transparent: true, opacity: 0.75 })), 36);
    this.object.frustumCulled = false;
    this.object.count = 0;
  }
  /** `more`: how much bigger the specks are than in life, for the one the camera follows. */
  puff(who: THREE.Object3D, size: number, speed: number, more = 1) {
    who.updateMatrixWorld();
    for (let i = 0; i < 12; i++) {
      const r = () => Math.random() - 0.5, at = new THREE.Vector3(0.1, 1.5, -0.36).applyMatrix4(who.matrixWorld);
      const v = new THREE.Vector3(2.9 + r() * 1.6, -1.6 + r() * 1.4, 0.4 + r() * 0.8).applyQuaternion(who.quaternion).multiplyScalar(0.7 + Math.random() * 0.4);
      v.add(LOOK.set(0, 0, -speed).applyQuaternion(who.quaternion));
      this.list.push({ at, v, size: (0.0025 + Math.random() * 0.0045) * size * more, left: 1.3 });
    }
    if (this.list.length > 36) this.list.splice(0, this.list.length - 36);
  }
  step(dt: number) {
    this.object.visible = this.list.length > 0;
    if (!this.list.length) return;
    // The air stops something this light almost at once.
    for (const p of this.list) { p.v.multiplyScalar(Math.exp(-dt * 2.2)); p.v.y -= 9.81 * dt; p.at.addScaledVector(p.v, dt); p.left -= dt; }
    this.list = this.list.filter((p) => p.left > 0);
    this.list.forEach((p, i) => this.object.setMatrixAt(i, this.m.makeScale(p.size, p.size * 1.4, p.size).setPosition(p.at)));
    this.object.count = this.list.length;
    this.object.instanceMatrix.needsUpdate = true;
  }
}

export async function buildCyclists(ctx: WorldContext, count: number): Promise<CyclistsPart> {
  const t0 = performance.now(), object = new THREE.Group();
  object.name = 'cyclists';
  const figures = new Map<string, { inverses: THREE.Matrix4[]; blur: THREE.BufferGeometry; levels: THREE.BufferGeometry[] }>(), kits = new Map<Outfit | Kit, THREE.Texture>(), orm = paletteTextures().orm;
  const shine = (finish: typeof OWN) => { const { color, glow, orm } = paletteTextures(finish); color.dispose(); glow.dispose(); return orm; };
  const nameOf = ({ build, bike = 'road', lid = 'vents', bottles = 2 }: Person) => `${build} ${bike} ${lid} ${bottles}`;
  const make = async (person: Person) => {
    const name = nameOf(person);
    if (!kits.has(person.kit)) { kits.set(person.kit, kitTexture(person.kit, small() ? 512 : 1024)); await breathe(); }
    if (figures.has(name)) return;
    const figure = buildFigure(lookOf(person)), full = merge(figure);
    figures.set(name, { inverses: figure.inverses, blur: figure.parts.blur, levels: [onPhone() ? thin(full, 0.008) : full, thin(full, 0.016), thin(full, 0.042)] });
    await breathe();
  };
  const people = onPhone() ? few() : PEOPLE;
  for (const person of [...people, ...RIVALS]) await make(person);
  forgetBodies();
  await prepareRider();
  const triangles = Object.fromEntries([...figures].map(([k, b]) => [k, b.levels.map((g) => g.index!.count / 3)]));
  let blurMat: THREE.MeshStandardMaterial | undefined;
  const hire = (person: Person, i: number) => {
    const { levels, ...figure } = figures.get(nameOf(person))!, dials: Dials = { uSpin: { value: 0 }, uLight: { value: 0 }, uGone: { value: 0 } }, meshes: THREE.SkinnedMesh[] = [];
    let blur!: THREE.SkinnedMesh;
    const rider = new Rider(ctx, { other: { build: lookOf(person).build, figure, tt: person.bike === 'tt', dress(mesh, own) {
      const mat = dress(ctx, person, kits.get(person.kit)!, person.finish ? shine(person.finish) : orm, own, dials);
      for (const g of levels) meshes.push(mesh(g, mat));
      blurMat ??= ctx.patch(new THREE.MeshStandardMaterial({ map: own.blur, roughness: 0.55, transparent: true, forceSinglePass: true, depthWrite: false, side: THREE.DoubleSide }));
      blur = mesh(figure.blur, blurMat, false);
    } } });
    rider.object.scale.setScalar(person.size);
    rider.object.visible = false;
    object.add(rider.object);
    return { person, group: person.bike === 'pinarello' ? 'rival' : person.bike === 'tt' ? 'tri' : person.who || typeof person.kit !== 'string' ? 'own' : person.kit, rider, dials, meshes, blur, slot: -1, look: -1, lean: 0, blink: 0, on: false, level: 0, down: 0, saddle: new Saddle(), blew: 0, trait: (i * 0.618) % 1 };
  };
  const crowd = (onPhone() ? Array.from({ length: DOUBLES }, () => people).flat() : people).concat(RIVALS).map(hire);
  const drops = new Drops(ctx);
  object.add(drops.object);
  type Actor = (typeof crowd)[number];
  const known = new Set<Who>();
  let making = Promise.resolve();
  /** Who plays the cyclist in this slot. Chosen by team and `look`, but never the same person twice at a time. */
  const cast = (c: Cyclist, list: readonly Cyclist[]): Actor | undefined => {
    const friend = c.who ? crowd.find((q) => q.person.who === c.who && (q.slot < 0 || q.slot === c.slot)) : undefined;
    let a = crowd.find((q) => q.slot === c.slot);
    // The same one as on the friend's computer that this cyclist belongs to. If they are out already as somebody else, the first by name has them,
    // and whoever only stands in for another gives them back.
    const same = c.from && c.as !== undefined && a?.person !== EVERYBODY[c.as] ? crowd.filter((q) => q.person === EVERYBODY[c.as!]).find((q) => {
      const other = q.slot < 0 ? undefined : list.find((o) => o.slot === q.slot);
      return !other || (other.from && other.as !== c.as) || (other.id ?? '') > (c.id ?? '');
    }) : undefined;
    if (a && (same || a.look !== c.look || (friend ? a !== friend : a.person.who))) { a.slot = -1; a = undefined; }
    if (a) return a;
    a = friend ?? same;
    const want = c.solo ?? c.team ?? 'own';
    // If a whole team is out already, somebody in their own kit comes along.
    for (const group of a ? [] : [want, 'own', null]) {
      const those = crowd.filter((q) => !q.person.who && (group === null ? q.group !== 'rival' : q.group === group)), first = Math.floor(c.look * those.length);
      for (let i = 0; i < those.length && !a; i++) { const q = those[(first + i) % those.length]!; if (q.slot < 0) a = q; }
      if (a) break;
    }
    if (a) { a.slot = c.slot; a.look = c.look; a.lean = 0; a.blink = c.look * 7; a.rider.crank = c.look * 40; a.down = 1 - c.rest; a.blew = 0; a.saddle.reset(); }
    return a;
  };

  object.userData.stats = { ms: Math.round(performance.now() - t0), triangles };
  return {
    object,
    drive(list, dt) {
      for (const a of crowd) { a.on = false; if (a.slot >= 0 && !list.some((c) => c.slot === a.slot && c.look === a.look)) a.slot = -1; }
      for (const c of list.slice(0, count)) {
        const a = cast(c, list);
        if (!a) continue;
        a.on = true;
        const { rider } = a, d = c.dir, p = ctx.way.at(c.s), q = ctx.way.at(c.s - 3 * d), r = ctx.way.at(c.s + 3 * d), dx = p.dx * d, dn = p.dn * d;
        rider.object.position.set(p.x + p.dn * c.x, footing(ctx, c.s, c.x), -(p.n - p.dx * c.x));
        // They steer into every move to the side.
        rider.object.rotation.set(0, Math.atan2(-dx, dn) - Math.atan2(c.drift * d, Math.max(3, c.v)) - c.turn, 0);
        const bend = (-(q.dx * r.dn - q.dn * r.dx) * 1) / 6, want = THREE.MathUtils.clamp((c.v * c.v * bend) / 9.81 + c.drift * d * 0.03, -0.4, 0.4);
        a.lean += (want - a.lean) * (1 - Math.exp(-dt * 4));
        // Down on the long bars unless there is a reason to sit up. The teams ride low as well, lowest when they push hard; others only when it goes fast.
        const { smoothstep: from, clamp } = THREE.MathUtils, fast = a.group === 'tri' ? 1 : a.group === 'own' ? 0.45 * from(c.v, 8, 12) : from(c.v, 3.5, 7) * (0.68 + 0.14 * a.trait + 0.3 * from(c.power, 200, 290)) * (1 - 0.55 * c.wave), low = c.rest < 0.05 ? Math.min(1, fast) : 0;
        a.down = clamp(a.down + clamp(low - a.down, -dt / 0.9, dt / 0.9), 0, 1);
        if (dt > 0) a.saddle.step(dt, c.power / LEGS, c.cadence, ctx.way.grade(c.s) * d, c.v, c.solo !== 'tri' && c.rest < 0.02 && c.wave < 0.1 && !c.blow && !c.cue);
        rider.update({ up: a.saddle.up, low: a.saddle.low, speed: c.v, cadence: c.cadence, power: c.power, grade: ctx.way.grade(c.s) * d, lean: a.lean, wave: c.wave, gaze: c.gaze, rest: c.rest, way: c.way, blow: c.blow, aero: a.down, ...cueShape(c) }, dt);
        if (c.blow > PUSH && a.blew <= PUSH) drops.puff(rider.object, a.person.size, c.v);
        a.blew = c.blow;
        a.dials.uSpin.value = THREE.MathUtils.smoothstep(c.v, 1.6, 5);
        a.blink = (a.blink + dt * 1.6) % 1;
        a.dials.uLight.value = a.person.flash ? (a.blink < 0.12 || (a.blink > 0.22 && a.blink < 0.34) ? 5 : 0.12) : 1.6;
      }
      for (const a of crowd) a.rider.object.visible = a.on;
      drops.step(dt);
    },
    prepare(who) {
      for (const w of who) {
        if (known.has(w)) continue;
        known.add(w);
        making = making.then(async () => { await make(FRIENDS[w]); forgetBodies(); crowd.push(hire(FRIENDS[w], crowd.length)); }).catch((e: unknown) => console.error(e));
      }
      return making;
    },
    puff(who, speed) { drops.puff(who, 1, speed, 2); },
    plays(slot) { const a = crowd.find((q) => q.slot === slot); return a ? EVERYBODY.indexOf(a.person) : -1; },
    pick(ray) {
      let best = Infinity, slot: number | null = null;
      for (const a of crowd) {
        if (!a.on) continue;
        // A standing capsule round bike and rider, wider when they are far away and small.
        NEAR.copy(a.rider.object.position); NEAR.y += 0.35;
        UP.copy(NEAR); UP.y += 1.35;
        const d2 = ray.distanceSqToSegment(NEAR, UP, LOOK), far = LOOK.distanceTo(ray.origin), reach = 0.75 + far * 0.022;
        if (d2 < reach * reach && far < 160 && far < best) { best = far; slot = a.slot; }
      }
      return slot;
    },
    update(camera) {
      for (const a of crowd) {
        if (!a.on) continue;
        const d = a.rider.object.position.distanceTo(camera.position) * (camera.fov / 54), near = d / (ctx.detail?.value ?? 1), level = RANGE.filter((far, i) => near > far * (a.level > i ? 1 - HOLD : 1 + HOLD)).length;
        a.level = level;
        a.rider.object.visible = d < GONE;
        a.meshes.forEach((m, i) => { m.visible = i === level; m.castShadow = d < CAST; });
        NEAR.copy(a.rider.object.position); NEAR.y += 0.6;
        UP.copy(NEAR); UP.y += 0.9;
        const gap = d < 3 ? Math.sqrt(SEG.set(NEAR, UP).closestPointToPoint(camera.position, true, LOOK).distanceToSquared(camera.position)) : 9;
        a.dials.uGone.value = 1 - THREE.MathUtils.smoothstep(gap, 0.5, 0.95);
        a.blur.visible = a.dials.uSpin.value > 0.01 && d < 90 && gap > 0.7;
      }
    },
  };
}
