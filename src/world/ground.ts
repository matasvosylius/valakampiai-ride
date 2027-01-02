/** Terrain, road verge and river. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP, mapFile } from '../maps';
import { Bed, Brooks } from './brook';
import { Buf } from './buildings';
import type { WorldData } from './data';
import { aloft } from './decks';
import { onPhone } from './device';
import type { Environment } from './environment';
import { NOISE } from './noise.glsl';
import { Pieces, enough, only } from './pieces';
import { isleAt, pathsOf } from '../ride/beside';
import { Relief } from './relief';
import { Twins } from './twin';
import { small, texture } from './textures';
import { around, openGlsl } from './asphalt';
import { curved, rowsOf } from './bend';
import { placeGlsl, placesTexture } from './tiles';
import type { WorldPart } from './types';

/** The verge half width, metres from the road's centre line, and how far from there the terrain grid is sunk under it. */
const SPREAD = 9.5, UNDER = 7.2;

/** What covers the ground where. One for all who draw it. */
let cover: THREE.Texture | undefined;
function coverMap(squares: boolean) {
  if (cover) return cover;
  cover = new THREE.TextureLoader().load(mapFile('ground.png'));
  if (squares) { cover.generateMipmaps = false; cover.minFilter = THREE.LinearFilter; }
  cover.flipY = false;
  cover.colorSpace = THREE.NoColorSpace;
  return cover;
}

let streetPlaces: THREE.DataTexture | undefined, streetSheet: THREE.Texture | undefined;
/** The picture of the streets as shaders see it: GLSL for `vec4 street(vec2 p)`, three distances from 0 to 1 and whether the picture knows this place, and what it needs. */
export function streetMap(data: WorldData): { glsl: string; uniforms: Record<string, THREE.IUniform> } {
  const { info, image } = data.paving, t = (streetSheet ??= new THREE.Texture(image)); // one for all who ask, or the card would keep this large picture many times
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  if (!info.tiles) {
    t.anisotropy = 8;
    return {
      uniforms: { uStreets: { value: t }, uBox: { value: new THREE.Vector4(info.x0, info.n1, 1 / (info.w * info.step), 1 / (info.h * info.step)) } },
      glsl: /* glsl */ `uniform sampler2D uStreets; uniform vec4 uBox;
        vec4 street(vec2 p) { vec2 st = vec2(p.x - uBox.x, uBox.y + p.y) * uBox.zw; return vec4(texture2D(uStreets, st).rgb, step(0.001, min(min(st.x, st.y), min(1.0 - st.x, 1.0 - st.y)))); }`,
    };
  }
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return {
    uniforms: { uStreets: { value: t }, uStreetPlaces: { value: (streetPlaces ??= placesTexture(info.tiles, Array.isArray(info.trodden) ? info.trodden : undefined, info.asphalt?.length ? around(data.route, info, info.tiles) : undefined)) } },
    glsl: /* glsl */ `uniform sampler2D uStreets, uStreetPlaces; ${placeGlsl('inStreets', info.tiles, Array.isArray(info.trodden))}
      vec4 street(vec2 p) { vec2 at = inStreets(uStreetPlaces, p); return at.x < 0.0 ? vec4(0.0) : vec4(texture2D(uStreets, at).rgb, 1.0); }`,
  };
}

/** What grows in the fields of the long loop, by the number tools/loop/world.py gives them: the colour seen from above and how tall it stands at the end of June; the rape is in full bloom. 6 is the grassy seam between two fields, 7 a meadow. Where old fields run wild nobody sows maize, there 3 is the sand of a beach and 4 the reeds in the wet hollows. */
export const CROPS: { name: string; colour: [number, number, number]; tall: number }[] = [
  { name: 'grass', colour: [0, 0, 0], tall: 0 },
  { name: 'wheat', colour: [0.158, 0.252, 0.046], tall: 0.85 }, { name: 'barley', colour: [0.262, 0.292, 0.086], tall: 0.75 }, MAP.wild ? { name: 'beach', colour: [0.580, 0.470, 0.300], tall: 0 } : { name: 'rape', colour: [0.470, 0.520, 0.000], tall: 1.1 },
  MAP.wild ? { name: 'reeds', colour: [0.200, 0.215, 0.075], tall: 1.6 } : { name: 'maize', colour: [0.105, 0.185, 0.044], tall: 0.7 }, { name: 'soil', colour: [0.196, 0.146, 0.100], tall: 0 },
  { name: 'seam', colour: [0.112, 0.182, 0.046], tall: 0.8 }, { name: 'meadow', colour: [0.100, 0.184, 0.040], tall: 0.6 },
];
/** GLSL: `int cropAt(vec2 p)` and the colour of the fields. */
const fieldGlsl = (half: number) => /* glsl */ `
  uniform vec3 uCrops[${CROPS.length}];
  int cropAt(vec2 p) {
    vec2 at = inSquare(uSquares, p);
    float v = at.x >= 0.0 ? texelFetch(uSunMap, ivec2(at * vec2(textureSize(uSunMap, 0))), 0).b : texelFetch(uWide, ivec2((p / ${(2 * half).toFixed(1)} + 0.5) * vec2(textureSize(uWide, 0))), 0).r;
    return int(v * 255.0 / 32.0 + 0.5);
  }
  /** Colour of a field, with the tracks of the tractor, rows in the maize and uneven growth. */
  vec3 field(vec2 p, int k, float n1, float n2, float n3) {
    vec3 c = uCrops[k] * (0.80 + 0.40 * n2) * (0.88 + 0.24 * n1) * (0.90 + 0.20 * n3);
    vec2 g = floor(p / 640.0); float turn = 0.6 + 2.0 * hash12(g + float(k)); vec2 along = vec2(cos(turn), sin(turn)); float x = dot(p, vec2(-along.y, along.x)), w = fwidth(x);
    if (k >= 1 && k <= ${MAP.wild ? 2 : 3}) { float t = abs(abs(mod(x, 24.0) - 12.0) - 0.95); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.2, 0.2 + w + 0.1, t)) * min(1.0, 0.5 / (w + 0.1)); }
    if (k == 5) c *= 0.86 + 0.28 * smoothstep(0.1, 0.4, abs(fract(x / 0.42) - 0.5)) * clamp(1.0 - w * 3.0, 0.0, 1.0); // harrowed
    if (k == 4 && ${!MAP.wild}) c = mix(vec3(0.150, 0.115, 0.075), c, mix(smoothstep(0.10, 0.34, abs(fract(x / 0.75) - 0.5)), 0.72, clamp(w * 3.0, 0.0, 1.0)));
    return c;
  }`;

/** GLSL: loose stones on bare ground, from grit to the size of a fist, each a single one with a lit and a dark side. Seen only from close by. */
const stonesGlsl = () => /* glsl */ `
          vec3 stones(vec3 c, vec2 p, float aa) {
            for (int i = ${onPhone() ? 1 : 0}; i < 3; i++) {
              float size = i == 0 ? 0.045 : i == 1 ? 0.10 : 0.26, seen_ = 1.0 - smoothstep(size * 0.18, size * 0.55, aa);
              if (seen_ <= 0.0) continue;
              vec2 g = p / size + float(i) * 17.3, b = floor(g), f = g - b; float h = hash12(b + 3.0), k = hash12(b + 11.0), often = i == 0 ? 0.55 : i == 1 ? 0.34 : 0.13;
              if (h > often) continue;
              vec2 d = f - 0.5 - 0.22 * (vec2(k, hash12(b + 23.0)) - 0.5); float turn_ = k * 6.28; d = mat2(cos(turn_), sin(turn_), -sin(turn_), cos(turn_)) * d; d.x *= 1.0 + 0.6 * h / often;
              float r = 0.20 + 0.14 * k + 0.05 * sin(atan(d.y, d.x) * 3.0 + k * 20.0), l = length(d), w = aa / size * 0.6 + 0.03;
              c *= 1.0 - 0.45 * seen_ * (1.0 - smoothstep(r, r + 0.16, l)); // its shade on the ground
              vec3 tone = mix(vec3(0.24, 0.225, 0.20), mix(vec3(0.44, 0.41, 0.37), vec3(0.40, 0.29, 0.22), step(0.72, hash12(b + 31.0))), hash12(b + 41.0));
              c = mix(c, tone * (0.92 + 0.9 * dot(d, vec2(-0.75, -0.55)) / max(r, 0.05) * 0.5), seen_ * (1.0 - smoothstep(r - w, r + w, l)));
            }
            return c;
          }`;

export function groundMaterial(env: Environment, data: WorldData, verge: boolean): THREE.MeshStandardMaterial {
  const { info } = data.paving, { tiles, half } = data.meta, streets = streetMap(data);
  const u = {
    ...streets.uniforms,
    ...(tiles && { uCrops: { value: CROPS.map((c) => new THREE.Vector3(...c.colour)) } }),
    uCover: { value: coverMap(!!tiles) },
    tForest: { value: texture('/assets/tex/forrest_ground_01_diffuse.jpg', 'color') },
    tForestN: { value: texture('/assets/tex/forrest_ground_01_nor_gl.jpg', 'data') },
    tGrass: { value: texture('/assets/tex/leafy_grass_diffuse.jpg', 'color') },
    tGrassN: { value: texture('/assets/tex/leafy_grass_nor_gl.jpg', 'data') },
    tRoad: { value: texture('/assets/tex/asphalt_clean_diffuse.jpg', 'color') },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  env.patch(m, {
    key: verge ? 'verge' : 'ground',
    extend: (s) => {
      Object.assign(s.uniforms, u);
      if (verge) {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge;');
      }
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${NOISE}
          uniform sampler2D uCover, tForest, tForestN, tGrass, tGrassN, tRoad; ${streets.glsl}${info.asphalt?.length ? openGlsl(info.tiles!) : ''}
          ${verge ? 'varying float vEdge;' : ''}
          vec2 gBump; float gRough, gHard;
          float line(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, d); }${tiles ? stonesGlsl() : ''}`)
        // Fields are read from the pictures of the shared light, so this comes after them.
        .replace('vec3 airLight(', `${tiles ? fieldGlsl(half) : ''}\nvec3 airLight(`)
        .replace('#include <map_fragment>', /* glsl */ `
          vec2 p = vWorld.xz;
          ${tiles ? /* glsl */ `vec2 cuv = inSquare(uSquares, p);
          vec3 cov = cuv.x < 0.0 ? vec3(0.0, texture2D(uWide, p / ${(2 * half).toFixed(1)} + 0.5).g, 0.0) : texture2D(uCover, cuv).rgb;` : /* glsl */ `vec2 cuv = p / (2.0 * uInner) + 0.5;
          vec3 cov = texture2D(uCover, cuv).rgb;
          vec2 outside = abs(cuv - 0.5);
          cov = mix(cov, vec3(0.0, 0.9, 0.0), smoothstep(0.485, 0.499, max(outside.x, outside.y)));`}
          float n1 = fbm(p * 0.21), n2 = fbm(p * 0.037 + 11.0), n3 = vnoise(p * 1.7);
          mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
          vec2 q1 = p / 2.7, q2 = turn * p / 6.1 + 0.37;
          float pick = smoothstep(0.35, 0.65, n1);
          vec3 forest = mix(texture2D(tForest, q1).rgb, texture2D(tForest, q2).rgb, pick);
          vec3 grass = mix(texture2D(tGrass, q1 * 1.2).rgb, texture2D(tGrass, q2 * 1.3).rgb, pick);
          float gl = dot(grass, vec3(0.33)), fl = dot(forest, vec3(0.33));
          // Moss and bilberry over brown needle litter, as under Lithuanian pines.
          vec3 needles = fl * vec3(0.78, 0.52, 0.33), moss = fl * vec3(0.52, 0.66, 0.22);
          forest = mix(mix(forest, needles, 0.62), mix(forest, moss, 0.72), smoothstep(0.38, 0.62, n1 * 0.6 + n2 * 0.4)) * 0.80;
          grass = mix(gl * vec3(0.72, 0.98, 0.34), gl * vec3(0.94, 1.03, 0.43), smoothstep(0.45, 0.75, n2)) * ${tiles ? 'vec3(0.88, 1.0, 0.50)' : '0.95'};
          vec3 sand = mix(vec3(0.42, 0.33, 0.22), vec3(0.54, 0.45, 0.32), n3) * (0.75 + 0.5 * n1);
          float wood = smoothstep(0.25, 0.75, cov.g + (n1 - 0.5) * 0.5);
          ${tiles ? 'int crop = cropAt(p + vec2(n1 - 0.5, n3 - 0.5) * 1.6); if (crop > 0) grass = mix(grass, field(p, crop, n1, n2, n3), 0.86);' : ''}
          vec3 c = mix(grass, forest, wood);
          // From far away a forest shows its crowns, not its floor.
          float away = smoothstep(160.0, 420.0, distance(cameraPosition, vWorld));
          c = mix(c, vec3(0.040, 0.064, 0.022) * (0.55 + 0.9 * vnoise(p * 0.11) * (0.6 + 0.8 * vnoise(p * 0.027))), away * wood * 0.9);
          float sandy = smoothstep(0.35, 0.65, cov.b + (n1 - 0.5) * 0.4);
          // Metres inside (+) or outside (-) asphalt, footway and dirt track.
          vec4 street_ = street(p); float inBox = street_.a;
          vec3 sd = mix(vec3(-4.0), (street_.rgb - 0.5) * ${(2 * info.range).toFixed(1)}, inBox);
          float aa = fwidth(p.x) + fwidth(p.y) + 0.012;
          float raw = (n3 - 0.5) * 0.07 + (n1 - 0.5) * 0.10;
          float hard = mix(smoothstep(0.42, 0.58, cov.r), smoothstep(-aa, aa, sd.r + raw), inBox);
          float path = smoothstep(-aa, aa, sd.g) * (1.0 - hard);
          sandy = max(sandy * (1.0 - smoothstep(-3.0, -1.0, max(sd.r, sd.g))), smoothstep(-0.35, 0.25, sd.b + (n1 - 0.5) * 0.9 + (n3 - 0.5) * 0.3) * 0.92);
          vec3 trodden = mix(sand, fl * vec3(0.80, 0.60, 0.42), wood * 0.75);
          ${data.long ? /* glsl */ `
          // Pale sand and grit there, half grown over: worn into tracks by wheels, with stones of all sizes in it and grass in ragged islands.
          if (sandy > 0.01) {
          trodden *= vec3(0.80, 0.755, 0.68) * (0.80 + 0.40 * vnoise(p * 5.3)) * (0.88 + 0.24 * vnoise(p * 21.0));
          vec3 gravel = stones(trodden, p, aa);
          ${verge ? 'float roll_ = min(abs(vEdge - 1.15 + 0.5 * (n1 - 0.5)), abs(vEdge - 2.75 + 0.5 * (n1 - 0.5))); trodden = mix(gravel, trodden * 0.80, 0.8 * smoothstep(0.24, 0.10, roll_) * smoothstep(0.25, 0.55, n2));' : 'trodden = gravel;'}
          float tufted = smoothstep(0.500, 0.575, n2 * 0.50 + n1 * 0.32 + n3 * 0.09 + vnoise(p * 6.5) * 0.09);
          ${info.trodden ? `float worn_ = ${Array.isArray(info.trodden) ? '!inStreetsMarked(uStreetPlaces, p) ? 0.0 : ' : ''}smoothstep(0.35, 1.3, sd.b + (n1 - 0.5) * 0.8); tufted *= 1.0 - 0.94 * worn_; trodden *= mix(vec3(1.0), vec3(1.26, 1.28, 1.30), worn_); // cars turn there all day: nothing grows` : ''}
          trodden = mix(trodden, c * 0.95, 0.88 * tufted);
          }` : ''}
          // Beside any paving: a strip of dust and grit, then short worn grass.
          float beside = max(sd.r, sd.g) + (n3 - 0.5) * 0.25 + (n1 - 0.5) * 0.35;
          vec3 gritty = mix(fl * vec3(0.66, 0.56, 0.42), vec3(0.32, 0.30, 0.25) * (0.6 + 0.8 * texture2D(tRoad, p / 1.3).r * 3.0), 0.55);
          vec3 verge_ = mix(0.222, gl, 0.6) * mix(vec3(0.70, 1.20, 0.32), vec3(0.88, 1.24, 0.42), n1);
${data.long ? /* glsl */ `
          // Short grass is never of one colour: clover in darker cushions, blades lit and unlit, dry cuttings on top.
          float cushion = smoothstep(0.54, 0.62, vnoise(p * 0.9 + 33.0) * 0.65 + vnoise(p * 4.3) * 0.35), blades = 1.0 - smoothstep(0.03, 0.12, aa);
          verge_ *= 0.86 + 0.28 * vnoise(p * 3.1) + (vnoise(p * 17.0) - 0.5) * 0.5 * blades;
          verge_ = mix(verge_, verge_ * vec3(0.66, 0.86, 0.84), 0.75 * cushion);
          verge_ = mix(verge_, vec3(0.36, 0.31, 0.17), 0.42 * smoothstep(0.70, 0.86, vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p * vec2(46.0, 13.0))) * blades * (1.0 - cushion) * smoothstep(0.35, 0.65, vnoise(p * 0.6 + 71.0)));` : ''}
          float kept = smoothstep(-4.2, -1.6, beside + (n1 - 0.5) * 1.6);
          c = mix(c, mix(verge_, c, 0.12 * wood), kept);
          ${verge ? /* glsl */ `
          // From the loop's asphalt outward: dust, then worn grass, then whatever grows there.
          float e = vEdge + (n3 - 0.5) * 0.30 + (n1 - 0.5) * 0.45;
          vec3 near = mix(verge_, needles * 1.05, smoothstep(0.55, 0.75, n1) * wood * 0.6);
          c = mix(near, c, smoothstep(1.0, 2.8, e));
          sandy *= ${data.long ? 'mix(1.0, smoothstep(0.7, 1.6, e), smoothstep(0.1, -0.3, sd.b))' : 'smoothstep(0.7, 1.6, e)'}; // bare shoulders reach the asphalt
          kept = max(kept, 1.0 - smoothstep(1.4, 3.2, e));
${data.long ? '          if (e < 0.42) gritty = stones(gritty, p, aa);\n' : ''}          c = mix(c, gritty, 1.0 - smoothstep(0.02, 0.42, e));
          hard *= ${info.asphalt?.length ? 'max(smoothstep(-0.02, 0.03, vEdge), smoothstep(0.2, 0.5, sd.r))' : 'smoothstep(-0.02, 0.03, vEdge)'} * smoothstep(0.05, 0.14, sd.r + vEdge);` : ''}
          ${data.long ? 'c *= mix(vec3(1.0), vec3(0.86, 1.0, 0.50), kept * (1.0 - 0.8 * wood)) * mix(vec3(1.0), vec3(0.78, 1.0, 0.68), kept * (1.0 - 0.8 * wood) * smoothstep(0.75, 0.35, n3 * 0.4 + n2 * 0.6)); // rain enough there: the verge is green, only here and there dry' : ''}
          c = mix(c, trodden, sandy);
          c = mix(c, gritty, smoothstep(-0.30, -0.02, beside) * 0.85);
          vec2 aq = p / 1.9;
          vec3 at = mix(texture2D(tRoad, aq).rgb, texture2D(tRoad, mat2(0.6, 0.8, -0.8, 0.6) * aq * 0.63 + 0.3).rgb, 0.45);
          if (hard > 0.0) {
${info.asphalt?.length ? '            vec3 as = openAsphalt(p, at, aa, n3) / (0.82 + 0.36 * n2); // the same as in the mouth on the road\n' : /* glsl */ `            // Older asphalt than the loop's: paler, with cracks, darker mends and dirt along the edges.
            float age = smoothstep(0.35, 0.65, vnoise(p * 0.021 + 40.0));
            vec3 as = at * mix(vec3(1.02, 1.03, 1.04), vec3(1.34, 1.31, 1.26), age) * (0.84 + 0.34 * fbm(p * 0.05));
            float ca = aa * 0.6; if (ca < 0.12) as *= 1.0 - 0.62 * line(cracks(p, 0.20 + 0.25 * age), 0.016, 0.008 + ca) * (0.6 + 0.4 * n3) * min(1.0, 0.045 / (0.016 + ca));
            vec2 pc = floor(p / 13.0); vec2 pf = p - pc * 13.0; float h1 = hash12(pc), h2 = hash12(pc + 7.0), h3 = hash12(pc + 13.0);
            vec2 pd = abs(mat2(cos(h3), sin(h3), -sin(h3), cos(h3)) * (pf - 6.5)) - vec2(0.7 + 1.6 * h2, 0.5 + 1.1 * h3);
            as = mix(as, at * 0.80, line(max(pd.x, pd.y) + (n3 - 0.5) * 0.08, 0.0, aa + 0.01) * step(h1, 0.22) * 0.75);
            float oil = smoothstep(0.62, 0.80, vnoise(p * 0.55 + 90.0)) * age;
            as *= 1.0 - 0.13 * oil;
`}            float ed = smoothstep(0.42, 0.0, sd.r + (n1 - 0.5) * 0.6 + (n3 - 0.5) * 0.2);
            as = mix(as, gritty * 1.02, ed * 0.5${verge ? ' * smoothstep(0.3, 1.2, vEdge)' : ''});
            c = mix(c, as${data.long && !info.asphalt?.length ? ' * vec3(1.72, 1.68, 1.60)' : ''}, hard);
          }
          if (path > 0.0) {
            // Concrete slabs, laid in offset rows.
            vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p / vec2(0.4, 0.2); q.x += step(1.0, mod(q.y, 2.0)) * 0.5;
            vec2 qf = abs(fract(q) - 0.5); float ga = aa * 1.6 + 0.004;
            float joint = max(smoothstep(0.488 - ga, 0.5, qf.x), smoothstep(0.476 - ga, 0.5, qf.y)) * (1.0 - smoothstep(0.05, 0.4, aa));
            vec3 slab = vec3(${data.long ? '0.33, 0.32, 0.30' : '0.24, 0.23, 0.215'}) * (0.80 + 0.28 * hash12(floor(q)) + 0.22 * n1);
            c = mix(c, mix(slab, slab * 0.5, joint), path);
          }
          c *= 0.82 + 0.36 * n2;
          // Wet sand and silt along the waterline.
          c *= mix(vec3(0.42, 0.44, 0.42), vec3(1.0), smoothstep(-0.05, 0.42, vWorld.y - ${data.meta.river.level.toFixed(2)} + (n1 - 0.5) * 0.25));
          diffuseColor.rgb = c;
          vec3 nf = mix(texture2D(tForestN, q1).xyz, texture2D(tForestN, q2).xyz, pick) * 2.0 - 1.0;
          vec3 ng = texture2D(tGrassN, q1 * 1.2).xyz * 2.0 - 1.0;
          gBump = mix(mix(ng.xy * mix(1.1, 0.55, kept), nf.xy * 1.1, wood * (1.0 - 0.9 * kept)), vec2(0.0), max(max(hard, path), sandy * 0.7));
          gRough = mix(0.97, 0.88, hard); gHard = max(hard, path);`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          // Grass and soil hardly glare, even with the sun low ahead.
          material.specularColor *= mix(0.3, 0.8, gHard); material.specularF90 = mix(0.06, 0.40, gHard);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gBump.x, 0.0, -gBump.y, 0.0)).xyz);');
    },
  });
  return m;
}

/** Distance from any point to the road's centre line. */
export class RoadIndex {
  private cells = new Map<number, number[]>();
  constructor(private data: WorldData) {
    data.route.data.x.forEach((x, i) => {
      const k = this.key(x, data.route.data.n[i]!);
      const c = this.cells.get(k);
      if (c) c.push(i); else this.cells.set(k, [i]);
    });
  }
  private key(x: number, n: number) { return Math.floor(x / 24) * 4096 + Math.floor(n / 24); }
  /** Nearest route index and distance, or null when farther than about 24 m. */
  nearest(x: number, n: number): { i: number; d: number } | null {
    let best = Infinity, bi = -1;
    const { x: rx, n: rn } = this.data.route.data;
    // Asked millions of times while the world is made, so it leaves nothing behind that the browser would have to clear away.
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const cell = this.cells.get(this.key(x + a * 24, n + b * 24));
      if (cell) for (let k = 0; k < cell.length; k++) {
        const i = cell[k]!, d = (rx[i]! - x) ** 2 + (rn[i]! - n) ** 2;
        if (d < best) { best = d; bi = i; }
      }
    }
    return bi < 0 ? null : { i: bi, d: Math.sqrt(best) };
  }
}

const OFFS = [-0.12, 0.1, 0.45, 1.0, 2.0, 3.4];
/** Points of the loop in one length of the strip. */
const SEG = 100;
/** The same where a ditch or a bank was seen: closer together, and as far out as that reaches. */
const FINE = [-0.12, 0.1, 0.45, 1.0, 1.6, 2.3, 3.1, 4], BEYOND = 6;
/** As many points out there where a brook crosses. */
const BANKS = 14;

/** Heights of the ground as it is actually drawn, so kerbs, paint and pavements lie on it. */
export class Surface {
  /** Points of the terrain grid that are sunk under the road and verge, which have their own finer mesh. */
  private sunk = new Map<number, number>();
  private rows = new Map<number, { d: number[]; y: number[] }>();

  /** The surveyed ground, before the road's edges were shaped. */
  private survey: WorldData['heightAt'];

  /** What was seen of ditches and banks, on the long loop. */
  private relief: Relief | null;

  /** The cars' road where the loop follows a path for bikes. */
  private twins: Twins | null;
  private paths: ReturnType<typeof pathsOf>;

  /** The rivers and brooks that the loop crosses. */
  readonly brooks: Brooks | null;
  private bed: Bed | null = null;

  /** How far a sunk point of the grid pulls its triangles down with it. The strip has to cover them, or its edge would be a ledge. */
  private readonly pull: number;
  private readonly spread: number;

  constructor(private data: WorldData, private roads: RoadIndex) {
    const land = data.heightAt, brooks = data.meta.brooks?.length ? new Brooks(data.meta.brooks) : null;
    this.brooks = brooks;
    this.survey = brooks ? (e, n) => brooks.bed(e, n, land(e, n), () => THREE.MathUtils.smoothstep(data.paving.gap(e, n), 1.05, 1.3)) : land;
    this.relief = data.meta.relief ? new Relief(data.meta.relief, data.route.length, data.paving) : null;
    this.twins = data.route.data.beside?.some((b) => b.z) ? new Twins(data) : null;
    this.paths = this.twins ? pathsOf(data.route) : [];
    const { half, step, grid } = data.meta;
    this.pull = step > 2 ? step * Math.SQRT2 : SPREAD - UNDER;
    this.spread = UNDER + this.pull;
    const { x, n } = data.route.data, reach = Math.ceil(UNDER / step);
    for (let k = 0; k < x.length; k++) {
      const i0 = Math.round((x[k]! + half) / step), j0 = Math.round((half - n[k]!) / step);
      for (let j = Math.max(0, j0 - reach); j <= Math.min(grid - 1, j0 + reach); j++) for (let i = Math.max(0, i0 - reach); i <= Math.min(grid - 1, i0 + reach); i++) {
        const o = j * grid + i;
        if ((x[k]! - i * step + half) ** 2 + (n[k]! - half + j * step) ** 2 < UNDER ** 2) this.sunk.set(o, Math.fround(data.heights.at(i, j) - 0.55));
      }
    }
    if (this.relief || brooks || this.twins) this.sink();
    if (!brooks) return;
    // Under a street the bed stops a little earlier than in the strip, which is finer. Under the strip itself this net goes down too.
    const under = (e: number, n: number, y: number) => {
      const q = this.locate(e, n);
      if (!q || Math.abs(q.off) > this.row(data.route.wrapIndex(Math.round(q.s / data.route.ds)), q.off > 0 ? 1 : -1).d.at(-1)! - 1.8) return y;
      return Math.min(y, this.strip(q) ?? y) - 1.2;
    };
    this.bed = new Bed(brooks, half, step, grid, (e, n) => brooks.bed(e, n, land(e, n), () => THREE.MathUtils.smoothstep(data.paving.gap(e, n), 1.7, 2)), land, under);
  }

  /** How high a point of the terrain grid is drawn: column from the west, row from the north. `far`: from so far away that nobody sees the bed of a brook. */
  drawn(i: number, j: number, far = false): number { const k = j * this.data.meta.grid + i; return (far ? undefined : this.bed?.dug.get(k)) ?? this.sunk.get(k) ?? this.data.heights.at(i, j); }

  /** The finer net over brook `k`. */
  banks(k: number): THREE.BufferGeometry { return this.bed!.shape(k, (i, j) => this.drawn(i, j, true), this.survey); }

  /** Where nothing grows: in the water, and on the edge of a bridge. */
  bare(e: number, n: number): boolean {
    const { brooks } = this;
    if (!brooks?.near(e, n, 16)) return false;
    const q = this.locate(e, n), edge = q && brooks.edge(this.data.route.wrap(q.s), q.off > 0 ? 1 : -1);
    return brooks.wet(e, n) || brooks.onSide(e, n, 1.7) || (q !== null && edge !== null && edge !== undefined && Math.abs(q.off) < this.data.roadHalfAt(q.s, q.off) + edge + 1);
  }

  /** Under a ditch or a bank the grid goes down farther out and deeper still. */
  private sink(): void {
    const { half, step, grid } = this.data.meta, { x, n } = this.data.route.data;
    for (let k = 0; k < x.length; k += 2) for (const side of [1, -1]) {
      if (!this.fine(k, side)) continue;
      const { d, y } = this.row(k, side), wide = d[d.length - 1]! - this.pull, low = Math.min(...y) - 0.5, p = this.data.route.at(k * this.data.route.ds), reach = Math.ceil(wide / step);
      const i0 = Math.round((x[k]! + half) / step), j0 = Math.round((half - n[k]!) / step);
      for (let j = Math.max(0, j0 - reach); j <= Math.min(grid - 1, j0 + reach); j++) for (let i = Math.max(0, i0 - reach); i <= Math.min(grid - 1, i0 + reach); i++) {
        const e = i * step - half - x[k]!, q = half - j * step - n[k]!, off = (q * p.dx - e * p.dn) * side;
        if (off < -1 || off > wide || Math.abs(e * p.dx + q * p.dn) > step) continue;
        this.sunk.set(j * grid + i, Math.min(this.drawn(i, j), low));
      }
    }
  }

  /** Is the strip beside route point `i` one of the finer ones? They come in lengths of SEG points. */
  fine(i: number, side: number): boolean {
    if (!this.relief && !this.brooks && !this.twins) return false;
    const { count, ds } = this.data.route, from = Math.floor(i / SEG) * SEG, k = from * 2 + (side > 0 ? 1 : 0), old = this.fines.get(k);
    if (old !== undefined) return old;
    let yes = this.beyond(i, side) > BEYOND || !!this.twins?.within(from, Math.min(from + SEG, count), side);
    for (let q = from; q <= Math.min(from + SEG, count) && !yes; q += 2) yes = !!this.relief && this.relief.reach(q * ds, side) > 0;
    this.fines.set(k, yes);
    return yes;
  }
  private fines = new Map<number, boolean>();

  /** How many points a finer strip has beyond the first four metres. */
  beyond(i: number, side: number): number {
    const from = Math.floor(i / SEG) * SEG, k = from * 2 + (side > 0 ? 1 : 0);
    let many = this.many.get(k);
    if (many === undefined) {
      many = BEYOND;
      const { x, n } = this.data.route.data, { count } = this.data.route;
      for (let q = from; this.brooks && q <= Math.min(from + SEG, count); q += 2) if (this.brooks.near(x[q % count]!, n[q % count]!, 14)) many = BANKS;
      if (this.twins?.within(from, Math.min(from + SEG, count), side)) many = BANKS;
      this.many.set(k, many);
    }
    return many;
  }
  private many = new Map<number, number>();

  /** Verge heights from the asphalt outward at route point `i`; side +1 is left of travel. The last row of a strip has as many points as the others of it, whatever comes next. */
  row(i: number, side: number, fine = this.fine(i, side), beyond = this.beyond(i, side)): { d: number[]; y: number[] } {
    const k = ((i * 2 + (side > 0 ? 1 : 0)) * 2 + (fine ? 1 : 0)) * 2 + (beyond > BEYOND ? 1 : 0), old = this.rows.get(k);
    if (old) return old;
    const row = fine ? this.shaped(i, side, beyond) : this.plain(i, side);
    if (onPhone() && this.rows.size > 6000) this.rows.clear(); // quickly worked out again
    this.rows.set(k, row);
    return row;
  }

  /** 1 on grass, 0 where the ground is paved or rolled flat and has no bumps. */
  private loose(e: number, n: number): number {
    const { paving } = this.data;
    return this.relief || this.brooks ? THREE.MathUtils.smoothstep(Math.min(paving.gap(e, n), paving.dirtGap(e, n)), 0.3, 1.6) : 1;
  }

  private shaped(i: number, side: number, beyond: number): { d: number[]; y: number[] } {
    const { data } = this, { route } = data, s = i * route.ds, p = route.at(s), hw = data.roadHalfAt(s, side), d = FINE.map((o) => hw + o), last = d[d.length - 1]!;
    // How far the strip goes changes slowly, so that its edge makes no steps.
    let far = 0;
    for (const q of [-12, -6, 0, 6, 12]) far += Math.max(this.spread, hw + (this.relief?.reach(s + q, side) ?? 0) + 1.1 + this.pull) / 5;
    const edge = this.brooks?.edge(s, side) ?? null, land = (e: number, n: number) => this.brooks!.bed(e, n, data.heights.over(e, n));
    if (this.twins && beyond === BANKS && edge === null) {
      const path = this.paths.find((q) => route.wrap(s - q.from) <= q.to - q.from), isle = path ? isleAt(path, s) : 0;
      const twin = this.twins.row(i, side, hw, p.z - 0.055, isle, Math.max(far, hw + 20), (o) => this.survey(p.x - p.dn * side * o, p.n + p.dx * side * o) + 0.03);
      if (twin) return twin;
    }
    for (let c = 1; c <= beyond; c++) d.push(last + ((far - last) * c) / beyond);
    const rolls = this.relief?.rolls(s, side) ?? false;
    const y = d.map((o, c) => {
      const e = p.x - p.dn * side * o, n = p.n + p.dx * side * o, t = THREE.MathUtils.smoothstep(o, hw + 0.2, 8), end = c === d.length - 1;
      const bump = c > 1 && !end ? (rolls && o > hw + 5 ? 0.09 : 0.05) * Math.sin(s * 0.7 + c * 2) * Math.sin(s * 0.23 + side) * this.loose(e, n) : 0;
      if (edge !== null && o > hw + edge + 0.06) return (o < hw + edge + 1.2 ? land(e, n) : this.survey(e, n)) + 0.03; // beside a bridge it goes straight down
      if (edge !== null) return p.z - (c === 0 ? 0.105 : 0.055);
      const base = (p.z - 0.055) * (1 - t) + (this.survey(e, n) + 0.03) * t;
      return (end || !this.relief ? base : this.relief.at(s, side, o - hw, base, p.z - 0.055, e, n)) + bump - (c === 0 ? 0.05 : 0);
    });
    return { d, y };
  }

  private plain(i: number, side: number): { d: number[]; y: number[] } {
    const { data } = this, { route } = data, s = i * route.ds, p = route.at(s), hw = data.roadHalfAt(s, side), d: number[] = [], y: number[] = [];
    for (let c = 0; c <= OFFS.length; c++) {
      const o = c < OFFS.length ? hw + OFFS[c]! : this.spread, e = p.x - p.dn * side * o, n = p.n + p.dx * side * o, ground = this.survey(e, n);
      const t = THREE.MathUtils.smoothstep(o, hw + 0.2, 8);
      const bump = c > 1 && c < OFFS.length ? 0.05 * Math.sin(s * 0.7 + c * 2) * Math.sin(s * 0.23 + side) * this.loose(e, n) : 0;
      d.push(o);
      y.push((p.z - 0.055) * (1 - t) + (ground + 0.03) * t + bump - (c === 0 ? 0.05 : 0));
    }
    return { d, y };
  }

  /** The land itself, also where a bridge or the road lies above it. */
  under(e: number, n: number): number { return this.terrain(e, n); }

  private terrain(e: number, n: number): number {
    const { half, step, grid } = this.data.meta, bed = this.bed?.over(e, n);
    if (bed !== null && bed !== undefined) return bed;
    const u = Math.min(grid - 1.001, Math.max(0, (e + half) / step)), v = Math.min(grid - 1.001, Math.max(0, (half - n) / step));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = this.drawn(i, j, true), b = this.drawn(i + 1, j, true), c = this.drawn(i, j + 1, true), d = this.drawn(i + 1, j + 1, true);
    return fu + fv <= 1 ? a + (b - a) * fu + (c - a) * fv : d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
  }

  /** Distance along the loop and metres left of its centre line, or null far from it. */
  locate(e: number, n: number): { s: number; off: number } | null {
    const hit = this.roads.nearest(e, n);
    if (!hit) return null;
    const { route } = this.data, s0 = hit.i * route.ds, p = route.at(s0), dx = e - p.x, dn = n - p.n;
    const s = s0 + dx * p.dx + dn * p.dn, q = route.at(s);
    return { s, off: (n - q.n) * q.dx - (e - q.x) * q.dn };
  }

  at(e: number, n: number): number {
    const ground = this.terrain(e, n), at = this.locate(e, n), deck = at && aloft(this.data.meta.decks, at.s);
    if (deck) { const d = Math.abs(at.off); return d > deck.wide / 2 ? ground : this.data.route.elevation(at.s) + (d < this.data.roadHalfAt(at.s, at.off) ? -d * 0.018 : 0.16); }
    const strip = at && this.strip(at);
    if (strip === null) return ground;
    return Math.abs(at!.off) < this.data.roadHalfAt(at!.s, at!.off) ? strip : Math.max(ground, strip);
  }

  /** The height of the road, or of the strip beside it; null farther out. */
  private strip(at: { s: number; off: number }): number | null {
    const { route } = this.data, off = Math.abs(at.off), f = route.wrap(at.s) / route.ds, i = Math.floor(f), side = at.off > 0 ? 1 : -1, fine = this.fine(route.wrapIndex(i), side);
    if (off >= (fine ? this.row(route.wrapIndex(i), side, true).d.at(-1)! : this.spread)) return null;
    if (off < this.data.roadHalfAt(at.s, at.off)) return route.elevation(at.s) - off * 0.018;
    const beyond = this.beyond(route.wrapIndex(i), side), read = (k: number) => {
      const { d, y } = this.row(route.wrapIndex(k), side, fine, beyond);
      let c = 0;
      while (c < d.length - 2 && off > d[c + 1]!) c++;
      return y[c]! + ((y[c + 1]! - y[c]!) * (off - d[c]!)) / (d[c + 1]! - d[c]!);
    };
    const a = read(i);
    return a + (read(i + 1) - a) * (f - i);
  }
}

/** Metres from which on a block of ground is drawn with a point every 8, 16 and 32 m instead of every 4. */
const FAR = [130, 380, 850], FAR_POCKET = [70, 200, 450];
/** Points along the side of a block, less one. Blocks with fewer points are larger, so that few are needed for the land far away. */
const CHUNK = 64;
interface Block { mesh: THREE.Mesh | null; box: THREE.Box3; level: number; parts: Block[]; make(): THREE.Mesh }

export function buildGround(env: Environment, data: WorldData, surface: Surface): WorldPart {
  const COARSER = onPhone() ? FAR_POCKET : FAR;
  const g = new THREE.Group();
  const { half, step, grid } = data.meta;
  const mat = groundMaterial(env, data, false);
  const H = data.heights;
  const at = (i: number, j: number, far: boolean) => surface.drawn(Math.min(grid - 1, Math.max(0, i)), Math.min(grid - 1, Math.max(0, j)), far);
  const smooth = (i: number, j: number) => H.at(Math.min(grid - 1, Math.max(0, i)), Math.min(grid - 1, Math.max(0, j)));
  const v = new THREE.Vector3(), all = Math.floor((grid - 1) / CHUNK) * CHUNK;
  // Of the long loop only the ground around the rider is made, and given up again when it lies far behind.
  const long = !!data.meta.tiles, low = data.meta.hmin, high = long ? H.top(low) : 0;
  /** Metres from the loop to the nearest corner of a square of ground. */
  const road = (ci: number, cj: number, w: number, h: number) => {
    const x0 = ci * step - half, x1 = x0 + w * step, n1 = half - cj * step, n0 = n1 - h * step, { x, n } = data.route.data;
    let d = Infinity;
    for (let k = 0; k < data.route.count; k += 10) d = Math.min(d, Math.hypot(Math.max(x0 - x[k]!, 0, x[k]! - x1), Math.max(n0 - n[k]!, 0, n[k]! - n1)));
    return d;
  };
  const block = (ci: number, cj: number, level: number): Block | null => {
    const q = 2 ** level, w = Math.min(CHUNK * q, all - ci), h = Math.min(CHUNK * q, all - cj);
    if (w <= 0 || h <= 0) return null;
    const make = () => {
    const nx = w / q + 1, nz = h / q + 1;
    const ring = 2 * (nx + nz) - 4; // a hanging edge hides cracks between blocks of different detail
    const pos = new Float32Array((nx * nz + ring) * 3), nor = new Float32Array((nx * nz + ring) * 3);
    const idx: number[] = [];
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const i = ci + a * q, j = cj + b * q, o = (b * nx + a) * 3;
      pos[o] = i * step - half; pos[o + 1] = at(i, j, level > 1); pos[o + 2] = j * step - half;
      v.set(smooth(i - 1, j) - smooth(i + 1, j), 2 * step, smooth(i, j - 1) - smooth(i, j + 1)).normalize().toArray(nor, o);
      if (a < nx - 1 && b < nz - 1) {
        const k = b * nx + a;
        idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
      }
    }
    const rim: number[] = [];
    for (let b = 0; b < nz; b++) rim.push(b * nx);
    for (let a = 1; a < nx; a++) rim.push((nz - 1) * nx + a);
    for (let b = nz - 2; b >= 0; b--) rim.push(b * nx + nx - 1);
    for (let a = nx - 2; a > 0; a--) rim.push(a);
    rim.forEach((k, r) => {
      const o = (nx * nz + r) * 3, next = rim[(r + 1) % ring]!, low = nx * nz + r, lowNext = nx * nz + ((r + 1) % ring);
      pos[o] = pos[k * 3]!; pos[o + 1] = pos[k * 3 + 1]! - 2.5 * q; pos[o + 2] = pos[k * 3 + 2]!;
      nor.copyWithin(o, k * 3, k * 3 + 3);
      idx.push(k, low, next, next, low, lowNext);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = mesh.visible = false;
    g.add(mesh);
    return mesh;
    };
    const parts: Block[] = [], small = (CHUNK * q) / 2;
    // Finer ground only where somebody on the loop ever comes close enough to it.
    if (level && road(ci, cj, w, h) < COARSER[level - 1]!) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const part = block(ci + a * small, cj + b * small, level - 1); if (part) parts.push(part); }
    if (long) return { mesh: null, box: new THREE.Box3(new THREE.Vector3(ci * step - half, low, cj * step - half), new THREE.Vector3((ci + w) * step - half, high, (cj + h) * step - half)), level, parts, make };
    const mesh = make();
    mesh.geometry.computeBoundingBox();
    return { mesh, box: mesh.geometry.boundingBox!, level, parts, make };
  };
  const top = COARSER.length, roots: Block[] = [], wide = CHUNK * 2 ** top;
  for (let cj = 0; cj < all; cj += wide) for (let ci = 0; ci < all; ci += wide) roots.push(block(ci, cj, top)!);
  const last = new THREE.Vector3(1e9, 0, 0), hide = (b: Block) => {
    if (b.mesh) { b.mesh.visible = false; if (long && b.box.distanceToPoint(last) > 1400) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); b.mesh = null; } }
    b.parts.forEach(hide);
  };
  const show = (b: Block) => {
    if (b.parts.length && b.box.distanceToPoint(last) < COARSER[b.level - 1]!) { if (b.mesh) b.mesh.visible = false; b.parts.forEach(show); }
    else { b.parts.forEach(hide); (b.mesh ??= b.make()).visible = true; }
  };
  const verge = buildVerge(env, data, surface);
  g.add(verge.object, buildRiver(env, data));
  if (data.meta.ponds?.length) g.add(buildPonds(env, data));
  const brooks = surface.brooks ? buildBrooks(env, data, surface, surface.brooks, mat) : [];
  if (brooks.length) g.add(...brooks);
  const update = (camera: THREE.PerspectiveCamera) => {
    verge.update(camera);
    if (last.distanceToSquared(camera.position) < 16) return;
    last.copy(camera.position);
    roots.forEach(show);
    for (const m of brooks) m.visible = m.geometry.boundingSphere!.distanceToPoint(last) < 380;
  };
  return { object: g, update };
}

/** Finely shaped strip on both sides of the asphalt, joining it to the terrain. */
function buildVerge(env: Environment, data: WorldData, surface: Surface): Pieces {
  const { route } = data, { info } = data.paving;
  const pieces = new Pieces('verge', route), strips: THREE.BufferGeometry[] = [];
  const mat = groundMaterial(env, data, true);
  for (let start = 0; start < route.count; start += SEG) {
    const steps = Math.min(SEG, route.count - start), at = info.asphalt?.length ? rowsOf(route, start, steps) : Array.from({ length: steps + 1 }, (_, r) => start + r); // closer together in a sharp corner, like those of the asphalt
    for (const side of [1, -1]) {
      const fine = surface.fine(start, side), beyond = surface.beyond(start, side), cols = (fine ? FINE.length + beyond : OFFS.length + 1) + 1; // the last one is a skirt that closes the gap to the terrain
      let pos: number[] = [], nor: number[] = [], edge: number[] = [], bridge: number[] = []; // 1 where a bridge carries the road from this row to the next: no ground beside it there
      const idx: number[] = [], bends = at.length > steps + 1, rows = at.length;
      for (const f of at) {
        const s = f * route.ds, i = Math.floor(f), t = f - i;
        bridge.push(aloft(data.meta.decks, s + route.ds / 2) ? 1 : 0);
        const p = bends ? curved(route, f) : route.at(s), hw = data.roadHalfAt(s, side);
        const lx = -p.dn * side, ln = p.dx * side; // outward
        const here = surface.row(route.wrapIndex(i), side, fine, beyond), next = fine || t ? surface.row(route.wrapIndex(i + 1), side, fine, beyond) : here;
        const row = t ? { d: here.d.map((v, c) => v + (next.d[c]! - v) * t), y: here.y.map((v, c) => v + (next.y[c]! - v) * t) } : here;
        for (let c = 0; c < cols; c++) {
          const k = Math.min(c, cols - 2), d = row.d[k]!;
          pos.push(p.x + lx * d, row.y[k]! - (c === cols - 1 ? 0.9 : 0), -(p.n + ln * d));
          if (fine && c > 1) { // lit as it slopes
            const a = Math.max(1, k - 1), b = Math.min(cols - 2, k + 1), out = (row.y[b]! - row.y[a]!) / (row.d[b]! - row.d[a]!), on = (next.y[k]! - here.y[k]!) / route.ds, l = Math.hypot(1, out, on);
            nor.push((-out * lx - on * p.dx) / l, 1 / l, (out * ln + on * p.dn) / l);
          } else nor.push(0, 1, 0);
          edge.push(Math.max(0, d - hw));
        }
      }
      let left = rows;
      if (small()) {
        const strips = [{ v: pos, size: 3, most: 0.03 }, { v: nor, size: 3, most: 0.1 }, { v: edge, size: 1, most: 0.03 }], over = { v: bridge.flatMap((b) => Array<number>(cols).fill(b)), size: 1, most: 0.01 }, stay = enough(rows, cols, [...strips, over]);
        [pos, nor, edge] = strips.map((q) => only(q, cols, stay)) as [number[], number[], number[]]; bridge = stay.map((r) => bridge[r]!); left = stay.length;
      }
      for (let r = 0; r < left - 1; r++) if (!bridge[r]) for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + cols;
        if (side < 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      // On the inner side of a bend the rows cross each other farther out. Below lies the bed of the brook, so there all of it has to look up.
      if (beyond > BEYOND) for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i]! * 3, idx[i + 1]! * 3, idx[i + 2]! * 3], up = (pos[b + 2]! - pos[a + 2]!) * (pos[c]! - pos[a]!) - (pos[b]! - pos[a]!) * (pos[c + 2]! - pos[a + 2]!);
        if (up < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
      geo.setIndex(idx);
      strips.push(geo);
    }
  }
  const mesh = new THREE.Mesh(undefined, mat);
  mesh.receiveShadow = true;
  pieces.join(mesh, strips, 900);
  return pieces;
}

const waterTime = { value: 0 };
function buildRiver(env: Environment, data: WorldData): THREE.Object3D {
  const shapes = data.meta.river.rings.map((r) => new THREE.Shape(r.map(([x, n]) => new THREE.Vector2(x, n))));
  const geo = new THREE.ShapeGeometry(shapes);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, water(env));
  mesh.position.y = data.meta.river.level;
  mesh.onBeforeRender = () => { waterTime.value = performance.now() / 1000; };
  return mesh;
}

/** Each pond lies as high as the land around it. */
function buildPonds(env: Environment, data: WorldData): THREE.Object3D {
  const geo = mergeGeometries(data.meta.ponds!.map(({ level, ring, falls }) => {
    const flat = new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n)))), at = flat.getAttribute('position');
    // The corners come out in an order of their own.
    if (falls) { const more = new Map(ring.map(([x, n], i) => [`${Math.fround(x)} ${Math.fround(n)}`, falls[i]!])); for (let i = 0; i < at.count; i++) at.setZ(i, more.get(`${at.getX(i)} ${at.getY(i)}`) ?? 0); }
    return flat.rotateX(-Math.PI / 2).translate(0, level, 0);
  }));
  const mesh = new THREE.Mesh(geo, water(env));
  mesh.onBeforeRender = () => { waterTime.value = performance.now() / 1000; };
  return mesh;
}

/** Every brook with its banks, its water and the sides of the bridges over it. */
function buildBrooks(env: Environment, data: WorldData, surface: Surface, brooks: Brooks, banks: THREE.Material): THREE.Mesh[] {
  const wet = water(env), solid = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), { key: 'posts' }), { route } = data, out: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const m = new THREE.Mesh(geo, mat);
    geo.computeBoundingSphere();
    Object.assign(m, { name, receiveShadow: true, matrixAutoUpdate: false });
    out.push(m);
    return m;
  };
  brooks.list.forEach(({ decks, walls }, k) => {
    add(surface.banks(k), banks, 'banks');
    const flat = brooks.water(k), sides = new Buf();
    if (flat) add(flat, wet, 'brook').onBeforeRender = () => { waterTime.value = performance.now() / 1000; };
    for (const [from, to, side, off, of] of decks) {
      // From the last point of the strip that lies as high as the road to the first one below. The points follow each other so that the water is to the right.
      const q = FINE.filter((d) => d <= off + 0.06).length - 1, n = Math.max(1, Math.round((to - from) / 2)), line = Array.from({ length: n + 1 }, (_, i): [number, number] => {
        const s = from - 0.6 + ((to - from + 1.2) * (side < 0 ? i : n - i)) / n, p = route.at(s), o = (data.roadHalfAt(s, side) + FINE[q]!) * side;
        return [p.x - p.dn * o, p.n + p.dx * o];
      });
      brooks.side(sides, of, line, FINE[q + 1]! - FINE[q]! + 0.08, (e, m) => surface.at(e, m));
    }
    for (const [of, line] of walls) brooks.side(sides, of, line, 1.4, (e, m) => surface.at(e, m));
    if (sides.idx.length) add(sides.geometry(), solid, 'bridge sides').castShadow = true;
  });
  return out;
}

function water(env: Environment): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x1a2114, roughness: 0.07, metalness: 0 });
  env.patch(m, {
    key: 'river', lift: '0.85',
    extend: (s) => {
      s.uniforms.uTime = waterTime;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nuniform float uTime;`)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          vec2 w = vWorld.xz; float t = uTime;
          vec2 a = vec2(vnoise(w * 0.9 + t * 0.35), vnoise(w * 0.9 + 9.0 - t * 0.3)) - 0.5;
          vec2 b = vec2(vnoise(w * 0.22 + t * 0.12), vnoise(w * 0.22 + 5.0 + t * 0.1)) - 0.5;
          vec2 r = (a * 0.10 + b * 0.05) / (1.0 + distance(cameraPosition, vWorld) * 0.016);
          normal = normalize((viewMatrix * vec4(r.x, 1.0, r.y, 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          // The wooded far bank mirrored in the water: low reflected rays meet trees, not sky.
          vec3 seen = normalize(vWorld - cameraPosition), up_ = normalize(vec3(r.x * 0.7, 1.0, r.y * 0.7)), back = reflect(seen, up_);
          float ang = atan(back.z, back.x), line_ = 0.085 + 0.05 * vnoise(vec2(ang * 26.0, 3.0)) + 0.025 * vnoise(vec2(ang * 90.0, 8.0));
          float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(-seen, up_), 0.0, 1.0), 5.0);
          vec3 bank = vec3(0.030, 0.044, 0.020) + uGlow * 0.05 * pow(max(0.0, dot(back, uSunDir)), 6.0);
          outgoingLight = mix(outgoingLight, bank * (0.4 + fres), (1.0 - smoothstep(line_ - 0.05, line_ + 0.05, back.y)) * 0.86);
          #include <opaque_fragment>`);
    },
  });
  return m;
}
