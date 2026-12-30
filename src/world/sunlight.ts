/**
 * Shadows as the sun makes them. It is a disc, not a point: what is close to the ground has a sharp shadow, and a crown twenty metres up only a soft
 * one, in which every small gap between the leaves throws a round picture of the sun onto the road. three.js makes every edge equally soft.
 *
 * It takes few looks at the shadow picture, in other places for every pixel and every picture. The lens lays the pictures over each other (see lens.ts).
 */
import * as THREE from 'three';

/** How wide a shadow's edge gets for every metre from what throws it to the ground, on either side: half the width of the sun in the sky. */
const SPREAD = 0.0047;
/** Metres: the softest edge, and the sharpest one that the points of the shadow picture allow. */
const SOFTEST = 0.14, SHARPEST = 0.02;
const SEEKS = 6, TAPS = 10, SURE = 4;
/** For leaves and grass, of which many lie behind each other: an even edge of so many metres, with so many looks. three.js takes 16. */
const EVEN = 0.06, FEW = 4;

/** Another number between 0 and 1 for every pixel and every picture. Evenly spread among neighbours, and over time. */
export const CHANCE = /* glsl */ `
#ifndef CHANCE
#define CHANCE
uniform float uTurn;
float chance() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn); }
#endif`;

/** `span`: metres that the shadow picture covers, across and along the sun's rays. `uSunDisc`: 1 for the sun as a disc, 2 for few looks. Materials that don't know it have it at 0 and keep the shadows of three.js. */
export function softSun(span: { x: number; y: number; z: number }) {
  const f = (v: number) => v.toFixed(5), start = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', end = '#elif defined( SHADOWMAP_TYPE_VSM )', chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes('uSunDisc')) return;
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replace('float getShadow(', /* glsl */ `
  uniform float uSunDisc;${CHANCE}
  // Points spread evenly over a disc, turned another way for every pixel. In metres.
  vec2 onDisc(float i, float n, float turn) { float r = sqrt((i + 0.5) / n), a = i * 2.39996323 + turn; return vec2(cos(a), sin(a)) * r; }
  float sunDisc(sampler2D map, vec3 at, vec2 slope) {
    const vec2 METRE = vec2(${f(1 / span.x)}, ${f(1 / span.y)});
    float turn = 6.2831853 * chance(), sum = 0.0, n = 0.0;
    if (uSunDisc > 1.5) {
      for (int i = 0; i < ${FEW}; i++) { vec2 o = onDisc(float(i), ${FEW}.0, turn) * ${f(EVEN)} * METRE; sum += step(at.z + dot(slope, o), unpackRGBAToDepth(texture2D(map, at.xy + o))); }
      return sum / ${FEW}.0;
    }
    // What is in the way, and how far from here?
    for (int i = 0; i < ${SEEKS}; i++) {
      vec2 o = onDisc(float(i), ${SEEKS}.0, turn) * ${f(SOFTEST * 0.8)} * METRE;
      float d = unpackRGBAToDepth(texture2D(map, at.xy + o)), z = at.z + dot(slope, o);
      if (d < z) { sum += z - d; n += 1.0; }
    }
    float lit = 1.0;
    if (n > 0.5) { // else it is out in the open
    float wide = clamp(sum / n * ${f(span.z * SPREAD)}, ${f(SHARPEST)}, ${f(SOFTEST)}); lit = 0.0;
    for (int i = 0; i < ${TAPS}; i++) {
      // Where nothing at all has seen the sun so far, deep in the shade, it stops looking.
      if (i == ${SURE} && lit < 0.5 && n > ${SEEKS - 0.5}) break;
      vec2 o = onDisc(mod(float(i) * 3.0, ${TAPS}.0), ${TAPS}.0, turn) * wide * METRE; lit += step(at.z + dot(slope, o), unpackRGBAToDepth(texture2D(map, at.xy + o)));
    }
    lit /= ${TAPS}.0;
    }
    return lit;
  }
  float getShadow(`)
    .replace('shadowCoord.z += shadowBias;', /* glsl */ `shadowCoord.z += shadowBias;
    // How the surface itself falls away from the sun, or a wide look around would find the ground in its own shade.
    vec3 sx = dFdx(shadowCoord.xyz), sy = dFdy(shadowCoord.xyz); float sd = sx.x * sy.y - sx.y * sy.x;
    vec2 slope = abs(sd) > 1e-14 ? clamp(vec2(sy.y * sx.z - sx.y * sy.z, sx.x * sy.z - sy.x * sx.z) / sd, vec2(${f(-4 * span.x / span.z)}, ${f(-4 * span.y / span.z)}), vec2(${f(4 * span.x / span.z)}, ${f(4 * span.y / span.z)})) : vec2(0.0);`)
    .replace(start, `${start}\n if (uSunDisc > 0.5) shadow = sunDisc(shadowMap, shadowCoord.xyz, slope); else {`)
    .replace(end, `}\n${end}`);
}
