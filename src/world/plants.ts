/** Low cover around the rider: even grass on the verges, meadow flowers, ferns and bilberry under the trees. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WorldData } from './data';
import type { Environment } from './environment';
import { CROPS, type RoadIndex } from './ground';
import { onPhone } from './device';
import { spare, unfinished } from './haste';
import { texture } from './textures';
import { rng } from './treegen';
import type { WorldPart } from './types';
import { NOISE } from './noise.glsl';
import { Batch, Land, Patches, leafLight, noise, time, type Garden } from './understorey';
import { MAP } from '../maps';

/** Metres from a house up to where the grass is mown, and from where it stands high. */
const NEAT = MAP.wild ? [4, 10] as const : [20, 40] as const;

const CELL = 6, FAR = 80, NEAR = 25; // metres: the size of a planted square, and where the first and the last tufts of a meadow end
const { lerp, smoothstep } = THREE.MathUtils;
/** Leaves are lit a little differently from soil; this makes a tuft of the ground's colour look like the ground. */
export const groundMatch = { value: new THREE.Vector3(0.68, 0.57, 0.93) };

/**
 * Plants rise slowly out of the ground over the outer half of their own reach, and take on the colour of the ground there
 * (the same sums as in ground.ts), so neither the start of a tuft nor the end of the meadow shows. Grass moves a little.
 */
function grow(shader: THREE.WebGLProgramParametersWithUniforms, sway: number, fields: boolean) {
  const wild = !!MAP.wild;
  Object.assign(shader.uniforms, { uTime: time, uMatch: groundMatch, ...(fields && { uCrops: { value: CROPS.map((c) => new THREE.Vector3(...c.colour)) } }) });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec3 uMatch; varying vec4 vGround;${fields ? ` uniform vec3 uCrops[${CROPS.length}]; varying float vCrop;` : ''}\n${NOISE}`)
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float reach = instanceColor.b * 100.0, away = distance(root.xz, cameraPosition.xz), up_ = 1.0 - smoothstep(reach * 0.45, reach, away);
      transformed *= vec3(0.75 + 0.25 * up_, up_, 0.75 + 0.25 * up_);
      transformed.y -= 0.04 * (1.0 - up_);
      transformed.x += (sin(uTime * 1.6 + root.x * 0.7 + root.z * 0.5) + 0.5 * sin(uTime * 3.7 + root.x * 2.1)) * ${sway.toFixed(3)} * position.y * up_;
      float patch_ = fbm(root.xz * 0.037 + 11.0), wood = ${fields ? 'mod(floor(instanceColor.g), 20.0)' : 'floor(instanceColor.g)'} * 0.1;
      vec3 meadow = mix(vec3(0.151, 0.206, 0.071), vec3(0.197, 0.216, 0.090), smoothstep(0.45, 0.75, patch_))${fields ? ' * vec3(0.92, 1.05, 0.52)' : ''};
      vGround = vec4(mix(meadow, vec3(0.152, 0.136, 0.063), wood) * (0.82 + 0.36 * patch_) * uMatch, max(smoothstep(10.0, 55.0, away) * 0.85, 1.0 - up_));
      ${fields ? /* glsl */ `int crop = int(instanceColor.g / 20.0); vCrop = crop == 3 ? 2.0 : crop > 0 ? 1.0 : 0.0;
      if (crop > 0) { float n2 = fbm(root.xz * 0.037 + 11.0); vGround.rgb = uCrops[crop] * (0.80 + 0.40 * n2) * (0.82 + 0.36 * n2) * uMatch; }` : ''}${wild ? /* glsl */ `
      { // Beside paving the ground is short green grass (ground.ts), and a tuft there is of the same green.
        vec2 p = root.xz; float n1 = fbm(p * 0.21), n3 = vnoise(p * 1.7), room = floor(instanceColor.r * 0.5) * 0.25;
        float kept = smoothstep(-4.2, -1.6, (n3 - 0.5) * 0.25 + (n1 - 0.5) * 1.95 - room), open_ = kept * (1.0 - 0.8 * wood);
        vec3 verge = 0.215 * mix(vec3(0.70, 1.20, 0.32), vec3(0.88, 1.24, 0.42), n1) * (0.86 + 0.28 * vnoise(p * 3.1));
        verge *= mix(vec3(1.0), vec3(0.66, 0.86, 0.84), 0.75 * smoothstep(0.54, 0.62, vnoise(p * 0.9 + 33.0) * 0.65 + 0.175));
        verge *= mix(vec3(1.0), vec3(0.86, 1.0, 0.50), open_) * mix(vec3(1.0), vec3(0.78, 1.0, 0.68), open_ * smoothstep(0.75, 0.35, n3 * 0.4 + patch_ * 0.6));
        verge *= mix(vec3(1.0), vec3(0.88, 0.98, 0.42), wood); // in shade leaves take more blue from the sky than the ground does
        if (vCrop < 0.5) vGround.rgb = mix(vGround.rgb, verge * (0.82 + 0.36 * patch_) * uMatch, kept * (1.0 - 0.12 * wood));
        vGround.rgb *= 1.2; // makes up for the glow these tufts do without
      }` : ''}`)
    // Colour needs only brightness and warmth; the rest of the two numbers carries the woods overhead, and the third the reach.
    .replace('#include <color_vertex>', /* glsl */ `#include <color_vertex>
      float warm = fract(instanceColor.g) - 0.5;
      vColor = color * ${wild ? 'mod(instanceColor.r, 2.0)' : 'instanceColor.r'} * vec3(1.0 + warm, 1.0, 1.0 - warm)${fields ? ' * vec3(0.90, 1.03, 0.58)' : ''};`);
  // The feet of a tuft follow the slope (see `plant`), so they tell which way the ground faces: a tuft on a dark bank is as dark as the bank.
  if (wild) shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', /* glsl */ `#include <defaultnormal_vertex>
      transformedNormal = normalize(normalMatrix * (normalize(mat3(instanceMatrix) * objectNormal) - vec3(0.0, 1.0, 0.0) + normalize(cross(instanceMatrix[2].xyz, instanceMatrix[0].xyz))));`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vGround;${fields ? ' varying float vCrop;' : ''}`)
    .replace('#include <color_fragment>', `#include <color_fragment>${fields ? '\n// Corn has the colour of its field; the picture of the grass gives it light and dark.\nif (vCrop > 0.5) diffuseColor.rgb = vGround.rgb * clamp(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * 7.5, vCrop > 1.5 ? 1.05 : 0.65, vCrop > 1.5 ? 1.45 : 1.9) * (vCrop > 1.5 ? vec3(0.96, 1.20, 0.10) : vec3(0.88, 1.0, 0.62)); // rape is one closed sheet of blossom' : ''}
${MAP.wild ? '\n// Round Bezdonys a tuft has the colour of the meadow it stands in, and only its light and dark blades from the picture.\ndiffuseColor.rgb = mix(diffuseColor.rgb, vGround.rgb * clamp(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * 8.0, 0.74, 1.5), 0.78);' : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, vGround.rgb, vGround.a);`);
}

/** A tuft of meadow about a metre across: upright cards for the view from the side, leaning ones for the view from above. */
function meadow(row: number, seed: number, cards: number, wide: number): THREE.BufferGeometry {
  const r = rng(seed), pos: number[] = [], uv: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  for (let a = 0; a < cards; a++) {
    const turn = (a * Math.PI) / cards + r() * 0.5 + (r() < 0.5 ? Math.PI : 0), c = Math.cos(turn), s = Math.sin(turn), b = pos.length / 3, k = a & 1, flip = r() < 0.5;
    const lean = a % 3 === 2 ? 1.0 : 0.10 + r() * 0.3, w = wide * lerp(0.85, 1.12, r()), off = (r() - 0.4) * wide * 0.45, along = (r() - 0.5) * wide * 0.35;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]] as const) {
      const h = (w / 2) * y, out = off + Math.sin(lean) * h, side = x * w + along;
      pos.push(side * c - out * s, h * Math.cos(lean) - 0.015, side * s + out * c);
      uv.push((k + (flip ? 0.5 - x : 0.5 + x) * 0.98 + 0.01) / 2, 1 - (row + 1 - y * 0.985 - 0.005) / 4);
      nor.push(-s * 0.25, 1, c * 0.25);
      const t = y ? 1.2 : 0.74;
      col.push(t, t, t);
    }
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/** Reeds for the wet hollows round Bezdonys: many thin stems of uneven height, long narrow leaves, and last year's plumes on top. Two different clumps side by side. */
function reedPicture(): THREE.Texture {
  const cv = document.createElement('canvas'), r = rng(41); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d')!; g.lineCap = 'round';
  for (const x0 of [0, 256]) for (let i = 0; i < 74; i++) {
    const x = x0 + 14 + r() * 228, high = (0.5 + 0.5 * Math.pow(r(), 0.7)) * (1 - 0.35 * Math.pow(Math.abs(x - x0 - 128) / 128, 3)) * 226, lean = (r() - 0.5) * 26, v = 84 + (i / 74) * 60 + r() * 34, tone = (k: number, warm = 1) => `rgb(${v * k * 1.06 * warm},${v * k},${v * k * 0.62})`;
    const to = Math.min(x0 + 250, Math.max(x0 + 6, x + lean));
    g.strokeStyle = tone(1); g.lineWidth = 1.5 + r() * 1.1; g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x, 256 - high * 0.6, to, 256 - high); g.stroke();
    for (let k = 0; k < 3; k++) { const t = 0.25 + r() * 0.55, y = 256 - high * t, way = r() < 0.5 ? -1 : 1, long = 16 + r() * 22, tip = Math.min(x0 + 252, Math.max(x0 + 4, x + way * long)); g.strokeStyle = tone(0.8 + r() * 0.4); g.lineWidth = 1.4 + r(); g.beginPath(); g.moveTo(x + lean * t * t, y); g.quadraticCurveTo(x + way * long * 0.4, y - 22, tip, y - 12 + r() * 16); g.stroke(); }
    if (r() < 0.55) { g.strokeStyle = tone(0.86, 1.22); g.lineWidth = 4 + r() * 3; g.beginPath(); g.moveTo(to, 256 - high); g.lineTo(Math.min(x0 + 250, to + 3 + r() * 4), 256 - high - 12 - r() * 10); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/** Upright cards of them, two metres wide at size 1 and as tall as the scale says. */
function reedClump(cards: number): THREE.BufferGeometry {
  const r = rng(61), geo = meadow(0, 61, cards, 1), pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  for (let a = 0; a < cards; a++) {
    const turn = (a * Math.PI) / cards + r() * 0.4, c = Math.cos(turn), s = Math.sin(turn), off = (r() - 0.5) * 0.5, k = a & 1, high = lerp(0.42, 0.5, r());
    for (const [i, x, y] of [[0, -0.5, 0], [1, 0.5, 0], [2, -0.5, 1], [3, 0.5, 1]] as const) { pos.setXYZ(a * 4 + i, x * 1.15 * c - off * s, y * high - 0.02, x * 1.15 * s + off * c); uv.setXY(a * 4 + i, (k + 0.01 + (x + 0.5) * 0.98) / 2, y * 0.99 + 0.005); }
  }
  return geo;
}

/** Late sun on the ground at x, z, 0 to 1, from the one picture of the short loop. */
function shine(data: WorldData, env: Environment) {
  const sunImg = (env.uniforms.uSunMap!.value as THREE.Texture).image as HTMLImageElement, cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(sunImg, 0, 0, 256, 256);
  const sunPx = cx.getImageData(0, 0, 256, 256).data;
  return (x: number, z: number) => {
    const k = 256 / (2 * data.meta.inner), i = Math.floor(x * k + 128), j = Math.floor(z * k + 128);
    return i < 0 || j < 0 || i > 255 || j > 255 ? 0.5 : sunPx[(j * 256 + i) * 4]! / 255;
  };
}

export async function buildPlants(env: Environment, data: WorldData, roads: RoadIndex, density: number, garden?: Garden, lawnAt?: Garden): Promise<WorldPart & { setDensity(d: number): void }> {
  const object = new THREE.Group(), land = await Land.of(data, garden);
  // How much late sun reaches the ground: grass is long and dense in it, short and thin out of it.
  const sunny = data.long ? (x: number, z: number) => data.long!.sun.at(x, -z, 0, 128) / 255 : shine(data, env);
  /** What grows in the field here, see CROPS. */
  const cropAt = (e: number, n: number) => (data.long ? Math.round(data.long.sun.at(e, n, 2, 0) / 32) : 0);

  const grassMat = new THREE.MeshStandardMaterial({ map: texture('/assets/tex/grass_tufts.png', 'color'), alphaTest: 0.4, alphaToCoverage: !onPhone(), side: THREE.DoubleSide, roughness: 0.8, vertexColors: true });
  grassMat.map!.wrapT = THREE.ClampToEdgeWrapping;
  env.patch(grassMat, { key: 'grass', translucent: MAP.wild ? 0.1 : 0.3, extend: (s) => { grow(s, 0.10, !!data.long); leafLight(s, { wrap: MAP.wild ? 0.08 : 0.25, atlas: 1024, bounce: 1.2 }); } }); // round Bezdonys tufts glow little against the sun, or they stand out from the banks
  const batches: Batch[] = [], radius: number[] = []; // radius: how far a plant of size 1 reaches sideways, blowing in the wind
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) => {
    const m = Batch.mesh(geo, mat, onPhone() ? Math.ceil(cap * 0.3) : cap, true);
    m.renderOrder = -2;
    object.add(m);
    const v = geo.getAttribute('position');
    let r = 0;
    for (let i = 0; i < v.count; i++) r = Math.max(r, Math.hypot(v.getX(i), v.getZ(i)) + 0.15 * v.getY(i));
    radius.push(r);
    return batches.push(new Batch([m])) - 1;
  };
  const lawn = [add(meadow(0, 5, 5, 0.95), grassMat, 9000), add(meadow(0, 9, 5, 0.85), grassMat, 9000)], seeds = add(meadow(1, 13, 4, 0.95), grassMat, 4000);
  const herbs = add(meadow(2, 17, 5, 0.95), grassMat, 4000), berries = add(meadow(3, 21, 5, 0.95), grassMat, 5000);

  let reeds = -1;
  if (MAP.wild) {
    const mat = new THREE.MeshStandardMaterial({ map: reedPicture(), alphaTest: 0.35, alphaToCoverage: !onPhone(), side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
    env.patch(mat, { key: 'reeds', translucent: 0.3, extend: (s) => { grow(s, 0.05, !!data.long); leafLight(s, { wrap: 0.3 }); } });
    reeds = add(reedClump(4), mat, 2500);
  }

  // Ferns: a scanned model, lightest versions only.
  const ferns: number[] = [];
  {
    const g = await new GLTFLoader().loadAsync('/assets/models/fern_02/fern_02.gltf'), alpha = texture('/assets/models/fern_02/alpha.png', 'data');
    alpha.flipY = false;
    let mat: THREE.MeshStandardMaterial | null = null;
    for (const name of ['fern_02_a', 'fern_02_d']) {
      const src = g.scene.getObjectByName(name) as THREE.Mesh | undefined;
      if (!src) continue;
      if (!mat) {
        mat = (src.material as THREE.MeshStandardMaterial).clone();
        Object.assign(mat, { normalMap: null, alphaMap: alpha, alphaTest: 0.4, alphaToCoverage: !onPhone(), transparent: false, side: THREE.DoubleSide, metalness: 0, vertexColors: true });
        env.patch(mat, { key: 'fern', translucent: 0.4, extend: (s) => { grow(s, 0.02, !!data.long); leafLight(s, { wrap: 0.25 }); } });
      }
      const geo = src.geometry.clone();
      geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
      ferns.push(add(geo, mat, 220));
    }
  }

  // How far from the asphalt the verge is kept short, by point of the loop and side.
  const { route } = data, cut = [new Float32Array(route.count), new Float32Array(route.count)] as const;
  for (const [s0, s1, side, w] of data.paving.info.mown ?? []) for (let s = s0; s < s1; s += route.ds) cut[side > 0 ? 0 : 1][route.wrapIndex(Math.round(s / route.ds))] = w;
  const lawns = data.paving.info.lawns.map((p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), n0: Math.min(...p.map((q) => q[1])), n1: Math.max(...p.map((q) => q[1])) }));
  const onLawn = (e: number, n: number) => lawns.some(({ p, x0, x1, n0, n1 }) => {
    if (e < x0 || e > x1 || n < n0 || n > n1) return false;
    let hit = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i]!, b = p[j]!;
      if (a[1] > n !== b[1] > n && e < ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  });
  const shortHere = (near: { i: number; d: number } | null, e: number, n: number) => {
    if (onLawn(e, n)) return 1e3;
    if (!near) return 0;
    const p = route.at(near.i * route.ds);
    return cut[(n - p.n) * p.dx - (e - p.x) * p.dn > 0 ? 0 : 1][near.i]!;
  };

  let patches = new Patches(CELL), made = new Set<number>();
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  const plant = (a: number, b: number) => {
    const r = rng(Math.imul(a, 73856093) ^ Math.imul(b, 19349663)), items: Parameters<Patches['add']>[0] = [];
    const mid = { e: (a + 0.5) * CELL, n: -(b + 0.5) * CELL }, forest0 = land.forest(mid.e, mid.n), depth0 = land.depth(mid.e, mid.n);
    // Deep in the woods only a few tries are worth making.
    const tries = Math.round((forest0 > 0.5 && depth0 > 12 ? 60 : 210) * density);
    const side = Math.max(1, Math.round(Math.sqrt(tries))); // one plant in each small square leaves no bald spots, as pure chance would
    for (let i = 0; i < tries; i++) {
      const x = (a + ((i % side) + r()) / side) * CELL, z = (b + ((Math.floor(i / side) % side) + r()) / side) * CELL, e = x, n = -z, roll = r(), rank = r(), turn = r() * 6.28, tone = r(), size = r(), pick = r();
      const gap = data.paving.gap(e, n);
      // A ragged dusty strip along the asphalt.
      if (gap < 0.14 + 0.28 * noise(e / 1.7, n / 1.7)) continue;
      if (data.bare?.(e, n)) continue;
      const dirt = data.paving.dirtGap(e, n);
      if (dirt < 0.12 + 0.3 * size) continue;
      const bare = land.sand(e, n) > 0.5;
      if (bare && (!data.long || roll > 0.05 + 0.5 * smoothstep(noise(e / 3.1 + 50, n / 3.1), 0.55, 0.8))) continue; // on bare shoulders only a weed here and there
      const near = roads.nearest(e, n), edge = near ? data.roadGap(e, n, near) : 99;
      if (edge < 0.2 || (edge < 1.8 && land.atStop(e, n, 5))) continue;
      const depth = land.depth(e, n), forest = land.forest(e, n), shade = smoothstep(land.cover(e, n), 0.25, 0.75), sun = sunny(x, z), hills = noise(e / 7, n / 7), drift = noise(e / 19 + 30, n / 19);
      const inside = forest * smoothstep(depth, 3, 9);
      let kind: number, s = lerp(0.8, 1.2, size), p: number, small = false;
      const verge = smoothstep(gap, 0.3, 1.8), crop = forest < 0.5 ? cropAt(e, n) : 0;
      if (crop === 5 || (crop === 3 && MAP.wild)) continue; // bare soil, sand
      if (crop > 0 && crop < 7) {
        // Sown by a machine: thick and even, and all of one height.
        kind = crop === 4 && reeds >= 0 ? reeds : crop <= 2 || (crop === 6 && pick < 0.35) ? seeds : crop === 6 && pick < 0.5 ? herbs : lawn[i & 1]!;
        p = 1; s = (CROPS[crop]!.tall / 0.46) * lerp(0.9, 1.08, size) * lerp(0.92, 1.06, hills);
      } else if (inside > 0.5 && pick < 0.86) {
        // Forest floor: drifts of bilberry and fern between bare needle litter.
        if (pick < 0.045 && ferns.length) { kind = ferns[Math.floor(pick * 1000) % ferns.length]!; p = drift > 0.45 ? 0.8 : 0.15; s = lerp(0.6, 1.2, size); }
        else { kind = berries; p = smoothstep(hills * 0.6 + drift * 0.4, 0.36, 0.62) * lerp(0.8, 0.2, land.broad(e, n)) * (data.long ? 1 - smoothstep(land.airy(e, n), 0.7, 0.95) : 1); s *= 0.95; } // litter under broadleaf trees
      } else {
        const lush = lerp(0.45, 1, Math.max(sun, 1 - forest)), keep = shortHere(near, e, n), mown = Math.max((1 - smoothstep(land.toHouse(e, n), NEAT[0], NEAT[1])) * (1 - forest), keep > 0 ? smoothstep(keep - edge + hills * 1.5, 0, 1.5) : 0);
        p = lerp(1, 0.42, inside) * lerp(0.9, 1, lush) * lerp(0.92, 1, hills);
        // Mown or trodden short by the asphalt, long where it meets the bushes or lies open.
        if (edge < 4 && land.atStop(e, n, 7.5)) s *= lerp(0.4, 1, smoothstep(edge, 1.8, 3.8));
        s *= lerp(0.46, lerp(0.7, 1.25, lush), verge) * lerp(0.85, 1.15, hills) * lerp(1, 0.5, mown);
        if (data.long && mown > 0.5) { if (MAP.wild || roll > 0.42) continue; small = true; } // few tufts stand up from a mown verge, and round Bezdonys none
        // Round Bezdonys the meadows are short and even, with few weeds.
        if (MAP.wild && mown <= 0.5) s *= 0.62;
        kind = mown > 0.5 ? lawn[i & 1]! : pick < (0.06 + 0.16 * smoothstep(drift, 0.5, 0.8) * verge) * (MAP.wild ? 0.07 : 1) ? herbs : pick > 0.985 - (MAP.wild ? 0.14 : data.long ? 0.36 : 0.17) * verge * lush * smoothstep(hills, 0.35, 0.8) ? seeds : lawn[i & 1]!;
        if (data.long && !small && edge < 7) s *= kind === herbs ? 0.7 : 1.4; // a country verge is mown once a year
      }
      if (roll > p) continue;
      if (bare) { kind = pick < 0.3 ? herbs : lawn[i & 1]!; s = lerp(0.22, 0.6, size * size); small = true; }
      // Only as broad as the room it has: no blade may lie on paving, whatever way the plant is turned.
      const fits = Math.min(gap - 0.05, edge - 0.05, dirt + 0.15) / radius[kind]!;
      if (fits < 0.3) continue;
      let wide = crop > 0 && crop < 7 ? lerp(0.85, 1.1, size) : kind === berries || ferns.includes(kind) ? s : Math.max(small ? 0.26 : lerp(0.48, 0.74, verge), s);
      if (wide > fits) { s *= Math.max(0.65, fits / wide); wide = fits; }
      if (land.garden(e, n, wide * radius[kind]! * 1.05)) {
        if (!lawnAt?.(e, n)) continue;
        kind = lawn[i & 1]!; s = lerp(0.26, 0.36, size); wide = Math.min(0.62, Math.max(0.2, (gap - 0.05) / radius[kind]!));
      }
      // In the crook of two kerbs the room is less than the distance to the nearest one: look round the rim as well.
      const rim = wide * radius[kind]!;
      if (gap < rim + 0.7) {
        let out = 0;
        for (let k = 0; k < 8; k++) out = Math.max(out, 0.04 - data.paving.gap(e + Math.cos(k * 0.7854) * rim, n + Math.sin(k * 0.7854) * rim));
        if (out > 0.04) wide = Math.max(0.2, wide - (out * 1.3) / radius[kind]!);
      }
      const m = new THREE.Matrix4().compose(pos.set(x, data.heightAt(e, n) - 0.01, z), q.setFromAxisAngle(up, turn), sc.set(wide, s, wide));
      let room = 0;
      if (MAP.wild) {
        const l = m.elements, dx = THREE.MathUtils.clamp((data.heightAt(e + 0.8, n) - data.heightAt(e - 0.8, n)) / 1.6, -1, 1), dz = THREE.MathUtils.clamp((data.heightAt(e, n - 0.8) - data.heightAt(e, n + 0.8)) / 1.6, -1, 1);
        l[1]! += dx * l[0]! + dz * l[2]!; l[9]! += dx * l[8]! + dz * l[10]!; // the blades stay upright, their feet lie along the slope
        room = Math.round(Math.min(Math.max(0, gap), 1.6 + Math.max(0, edge - 1.2) * 1.44, 5) * 4); // quarters of a metre to the nearest paving; the grass by the ridden road is cut less wide
      }
      // A tenth of the plants reach the far edge; the rest give way one by one as they shrink from view.
      const reach = ferns.includes(kind) ? lerp(48, 34, rank) : MAP.wild && crop === 4 ? lerp(FAR, 55, rank) : lerp(FAR, NEAR, Math.pow(rank, 0.55));
      items.push({ x, y: 0, z, kind, m, c: new THREE.Color(room * 2 + lerp(0.80, 1.18, tone) * lerp(0.92, 1.06, drift), (crop > 0 && crop < 7 ? crop * 20 : 0) + Math.round(shade * 10) + 0.5 + ((tone * 6.1) % 1 - 0.5) * 0.16 + (drift - 0.5) * 0.22, reach / 100) });
    }
    patches.add(items.sort((p, q) => q.c.b - p.c.b)); // far-reaching ones first, see update()
  };

  const last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), was = new THREE.Vector3(), span = Math.ceil(FAR / CELL) + 1;
  let queue: { a: number; b: number; d: number; turn: number }[] = [], centre = '';
  /**
   * Plant the squares coming into reach a few at a time, those ahead first, so no frame has to wait. Plants there are still flat
   * on the ground, so nobody sees it happen. Right after a jump to another place, everything is planted at once.
   */
  const extend = (x: number, z: number): boolean => {
    const a0 = Math.floor(x / CELL), b0 = Math.floor(z / CELL), here = `${a0},${b0}`;
    if (here !== centre) {
      centre = here;
      queue = [];
      for (let a = a0 - span; a <= a0 + span; a++) for (let b = b0 - span; b <= b0 + span; b++) {
        const d = Math.hypot(a - a0, b - b0);
        if (d <= span && !made.has(Patches.key(a, b))) queue.push({ a, b, d, turn: d + ((a - a0) * look.x + (b - b0) * look.z < 0 ? 7 : 0) });
      }
      queue.sort((p, q) => q.turn - p.turn);
      if (made.size > 2600) for (const k of made) if (Math.hypot(Math.floor(k / 4096) - 1024 - a0, (k % 4096) - 1024 - b0) > span + 6) { made.delete(k); patches.drop(k); }
    }
    if (!queue.length) return false;
    unfinished();
    const jumped = queue.some((c) => c.d < span * 0.3), late = 1 - queue[queue.length - 1]!.d / span, until = spare(0.7 + 5 * late);
    for (let i = 0; queue.length && (jumped || i < 2 || performance.now() < until); i++) { const c = queue.pop()!; made.add(Patches.key(c.a, c.b)); plant(c.a, c.b); }
    return jumped;
  };
  const update = (camera: THREE.PerspectiveCamera) => {
    camera.getWorldDirection(look).setY(0).normalize();
    const grown = extend(camera.position.x, camera.position.z);
    if (!grown && last.distanceToSquared(camera.position) < 4 && look.dot(was) > 0.99) return;
    last.copy(camera.position); was.copy(look);
    const wide = Math.cos(Math.min(Math.PI, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.2));
    for (const b of batches) b.n = 0;
    for (const p of patches.around(last.x, last.z, FAR, look, wide)) {
      const closest = Math.hypot(p.x - last.x, p.z - last.z) - CELL * 0.71 - 4;
      for (let i = 0; i < p.kind.length; i++) {
        const reach = p.col[i * 3 + 2]! * 100;
        if (reach < closest) break; // none of the rest reaches this far
        if (Math.hypot(p.pos[i * 3]! - last.x, p.pos[i * 3 + 2]! - last.z) < reach + 4) batches[p.kind[i]!]!.push(p, i);
      }
    }
    for (const b of batches) b.done();
  };
  const clear = () => { patches = new Patches(CELL); made = new Set(); centre = ''; last.set(1e9, 0, 0); };
  const setDensity = (d: number) => { if (d === density) return; density = d; clear(); };
  return { object, update, setDensity };
}
