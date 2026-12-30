/**
 * What happens between the landscape and the screen, as in an eye or a camera. The world is drawn into a picture that keeps the true
 * brightness of everything. From how far away each point of it is follow the shade in corners and under leaves, and the sunlight that hangs in
 * the air between the trunks. Bright places glow over their edges, and only then is it all brought down to what a screen can show.
 *
 * Shade and shafts are worked out at a third of the size, as neither has sharp edges of its own, with a few looks more in every picture. They are for
 * the finest step only (see pace.ts).
 *
 * Edges are smoothed over time: every picture is drawn a part of a pixel further to the side and laid over the ones before, each point where it was
 * then. That costs far less than looking at every pixel four times, and whatever is worked out with a few looks here and there, such as soft
 * shadows and half-covered leaves, evens out along the way.
 */
import * as THREE from 'three';
import type { Environment } from './environment';
import { onPhone } from './device';
import { CHANCE } from './sunlight';

/** Sizes of corner that shade: under a tuft of grass or a tyre, and between trees and walls. Metres. */
const NOOK = 0.28, ROOM = 1.7;
/** Pairs of points looked at for each of them, and steps along a ray through the sunlit air. In every picture other ones, and so many pictures count. */
const PAIRS = 3, STEPS = 4, MEMORY = 12;
/** They are worked out for one point in so many, each way. */
const SHARE = 3;
/** How many places inside a pixel are drawn in turn, and how much of a new picture goes over the old ones: standing still, at a crawl, and riding, where laying them over each other makes them soft. */
const PLACES = 8, STILL = 0.045, FRESH = 0.1, MOVING = 0.18;
/** So many riders, those nearest to the camera, are followed on their way. The others are too small for it to matter. */
const RIDERS = 5, REACH = 30;
/** Metres up to which the air is looked through for sunlight, and up to which corners shade. */
const AIR = 62, SHADE = 95;
/** The first picture of the glow has a quarter of the size, each one after it half that of the one before. */
const GLOWS = 6, GLARE = 0.0186;
/** Brightness of an ordinary view, as a power of two, and how fast the eye gets used to another one, share a second. */
const USUAL = -3.2, SETTLE = 1.1;

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Another number for every pixel, evenly spread among neighbours. */
const DITHER = 'float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';
const DEEP = /* glsl */ `
uniform highp sampler2D tDepth; uniform vec2 uClip;
float away(vec2 uv) { return uClip.x * uClip.y / (uClip.y - texture2D(tDepth, uv).x * (uClip.y - uClip.x)); }`;

/** How far away everything is, in a picture so small that looking about in it is quick. */
const SMALL = `${DEEP} varying vec2 vUv; void main() { gl_FragColor = vec4(away(vUv), 0.0, 0.0, 1.0); }`;

/** Red: how open a place is, 0 to 1. Green: metres of sunlit air in front of it. Blue: how far away it is. Alpha: in how many pictures it was seen. */
const LOOK = /* glsl */ `
#include <packing>
${DITHER}
uniform highp sampler2D tSmall; uniform sampler2D tSun, tPast; uniform mat4 uSunView, uEye, uBack; uniform vec3 uAt; uniform vec2 uLens, uPx; uniform float uTurn, uPast; varying vec2 vUv;
float away(vec2 uv) { return texture2D(tSmall, uv).x; }
float nook(vec2 uv, float z, float size, vec2 dice) {
  vec2 reach = size / (z * uLens * 2.0);
  float small = max(reach.y / uPx.y, 0.001);
  if (small < 1.2) return 1.0;
  reach *= min(1.0, 110.0 / small);
  float open = 0.0;
  for (int i = 0; i < ${PAIRS}; i++) {
    float a = (float(i) + dice.x) * ${(Math.PI / PAIRS).toFixed(6)}, r = sqrt((float(i) + dice.y) / ${PAIRS}.0) * 0.96, h = size * sqrt(1.0 - r * r);
    vec2 o = vec2(cos(a), sin(a)) * r * reach;
    // Two points opposite each other: on any plain surface one lies as much in front as the other behind, whichever way it faces.
    float p = away(uv + o), q = away(uv - o), front = z - h, open1 = clamp((p - front) / (2.0 * h), 0.0, 1.0), open2 = clamp((q - front) / (2.0 * h), 0.0, 1.0);
    // Something far in front hides what is there, but gives no shade.
    float hides1 = step(p, front - size * 1.6), hides2 = step(q, front - size * 1.6);
    open1 = mix(open1, 1.0 - open2, hides1); open2 = mix(open2, 1.0 - open1, hides2);
    open += mix(open1 + open2, 1.0, hides1 * hides2);
  }
  return min(1.0, mix(1.0, open / ${PAIRS}.0, smoothstep(1.2, 4.0, small)));
}
void main() {
  float z = away(vUv), d1 = fract(dither(gl_FragCoord.xy) + uTurn), d2 = fract(dither(gl_FragCoord.yx + 37.0) + uTurn * 3.0), open = 1.0;
  if (z < ${SHADE}.0) open = mix(nook(vUv, z, ${NOOK}, vec2(d1, d2)) * mix(1.0, nook(vUv, z, ${ROOM}, vec2(d2, d1)), 0.8), 1.0, smoothstep(${(SHADE * 0.6).toFixed(1)}, ${SHADE}.0, z));
  vec3 ray = (uEye * vec4((vUv * 2.0 - 1.0) * uLens, -1.0, 0.0)).xyz;
  float far = min(z, ${AIR}.0 / length(ray)), one = far / ${STEPS}.0, lit = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    vec3 at = (uSunView * vec4(uAt + ray * (float(i) + d1) * one, 1.0)).xyz;
    // Where nothing is known about the sun, as much as usual in a wood.
    lit += at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 ? 0.45 : step(at.z - 0.0012, unpackRGBAToDepth(texture2D(tSun, at.xy)));
  }
  vec3 now = vec3(open, lit * one * length(ray), 1.0);
  // The same place in the picture before. What goes along with the camera was where it is now.
  vec4 was = uBack * vec4(vec3((vUv * 2.0 - 1.0) * uLens, -1.0) * z, 1.0); vec2 from = was.xy / was.w * 0.5 + 0.5;
  vec4 past = texture2D(tPast, from), still = texture2D(tPast, vUv);
  float wrong = abs(past.b - was.w) / was.w, other = abs(still.b - z) / z;
  if (z < 30.0 && other < wrong * 0.5) { past = still; wrong = other; }
  if (uPast > 0.5 && from.x > 0.0 && from.y > 0.0 && from.x < 1.0 && from.y < 1.0) {
    now.z = mix(min(past.a + 1.0, ${MEMORY}.0), 1.0, smoothstep(0.08, 0.6, wrong)); now.x = mix(past.r, now.x, 1.0 / now.z);
    // Leaves are now here, now gone, but the air in front of them and of what is behind them is much the same.
    now.y = mix(past.g, now.y, max(1.0 / min(uPast + 1.0, ${MEMORY}.0), smoothstep(0.2, 1.0, wrong)));
  }
  gl_FragColor = vec4(now.xy, z, now.z);
}`;

/** Evens out the grain of the picture above, but not across the edges of things. */
const EVEN = /* glsl */ `
uniform sampler2D tLook; uniform vec2 uPx; varying vec2 vUv;
void main() {
  // Nine neighbours have nine different numbers of the dither, spread evenly.
  vec4 here = texture2D(tLook, vUv); vec2 sum = here.rg, all = vec2(1.0);
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) {
    if (x == 0 && y == 0) continue;
    vec3 c = texture2D(tLook, vUv + vec2(float(x), float(y)) * uPx).rgb;
    vec2 w = max(vec2(0.0), 1.0 - abs(c.b - here.b) / vec2(0.12 + 0.035 * here.b, 0.12 + 0.5 * here.b));
    sum += c.rg * w; all += w;
  }
  gl_FragColor = vec4(sum / all, here.ba);
}`;

/** Half the size, soft enough that single bright points don't flicker. */
const HALVE = /* glsl */ `
uniform sampler2D tFrom; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
vec3 at(float x, float y) { return min(texture2D(tFrom, vUv + vec2(x, y) * uPx).rgb, vec3(60.0)); }
vec3 four(vec3 a, vec3 b, vec3 c, vec3 d) {
  if (uFirst < 0.5) return (a + b + c + d) * 0.25;
  vec4 w = 1.0 / (1.0 + vec4(max(a.r, max(a.g, a.b)), max(b.r, max(b.g, b.b)), max(c.r, max(c.g, c.b)), max(d.r, max(d.g, d.b))));
  return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w);
}
void main() {
  vec3 m = at(0.0, 0.0), n = at(0.0, 2.0), s = at(0.0, -2.0), e = at(2.0, 0.0), w = at(-2.0, 0.0);
  vec3 c = four(at(-1.0, -1.0), at(1.0, -1.0), at(-1.0, 1.0), at(1.0, 1.0)) * 0.5;
  c += (four(at(-2.0, 2.0), n, w, m) + four(n, at(2.0, 2.0), m, e) + four(w, m, at(-2.0, -2.0), s) + four(m, e, s, at(2.0, -2.0))) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
/** Back up again, each size added to the next finer one. */
const DOUBLE = /* glsl */ `
uniform sampler2D tFrom, tFine; uniform vec2 uPx; varying vec2 vUv;
vec3 at(float x, float y) { return texture2D(tFrom, vUv + vec2(x, y) * uPx).rgb; }
void main() {
  vec3 c = at(0.0, 0.0) * 4.0 + (at(1.0, 0.0) + at(-1.0, 0.0) + at(0.0, 1.0) + at(0.0, -1.0)) * 2.0 + at(1.0, 1.0) + at(-1.0, 1.0) + at(1.0, -1.0) + at(-1.0, -1.0);
  gl_FragColor = vec4(mix(texture2D(tFine, vUv).rgb, c / 16.0, 0.62), 1.0);
}`;

/** How bright it is on the whole, as a camera measures it: more by the middle than by the rim, and least by the sky. The eye gets used to it slowly. */
const METER = /* glsl */ `
uniform sampler2D tFrom, tFine; uniform float uKeep;
void main() {
  float sum = 0.0, all = 0.0;
  for (int i = 0; i < 9; i++) for (int j = 0; j < 7; j++) {
    vec2 p = (vec2(float(i), float(j)) + 0.5) / vec2(9.0, 7.0), m = p - vec2(0.5, 0.42);
    float w = exp(-dot(m, m) * 5.0) * (1.0 - 0.75 * smoothstep(0.55, 0.8, p.y));
    sum += w * log2(dot(texture2D(tFrom, p).rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.004); all += w;
  }
  gl_FragColor = vec4(mix(sum / all, texture2D(tFine, vec2(0.5)).r, uKeep), 0.0, 0.0, 1.0);
}`;

/**
 * Lays the new picture over the ones before. Green, blue and red are the light, and alpha says how far away it came from.
 * Every point of the landscape is looked up where it was in the last picture, and every point of a rider where the rider was. Anything else that goes
 * along with the camera stays in its place on the screen.
 */
const KEEP = /* glsl */ `
${DITHER}${DEEP}
uniform sampler2D tShot, tLook, tOld; uniform mat4 uBack; uniform vec3 uSunward, uGlow, uHaze; uniform vec2 uLens, uThird, uSize, uSlip; uniform float uFine, uFresh, uRoom; uniform mat4 uRider[${RIDERS}], uWas[${RIDERS}]; uniform int uRiders; varying vec2 vUv;
// The sun and what it glitters on count no more than the rest, or single points would flicker.
vec3 pressed(vec3 c) { return c / (1.0 + 3.0 * max(c.r, max(c.g, c.b))); }
vec3 freed(vec3 c) { return c / max(0.004, 1.0 - 3.0 * max(c.r, max(c.g, c.b))); }
// Brightness and two colours: what differs between neighbours is mostly the brightness.
vec3 apart(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 joined(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
/** Sharper than the mean of four points, or the picture would get softer each time it is laid over. */
vec3 old(vec2 uv) {
  vec2 p = uv * uSize, m = floor(p - 0.5) + 0.5, f = p - m, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2, a = (m - 1.0) / uSize, b = (m + w2 / w) / uSize, c = (m + 2.0) / uSize;
  vec4 sum = vec4(pressed(texture2D(tOld, vec2(b.x, a.y)).rgb), 1.0) * w.x * w0.y + vec4(pressed(texture2D(tOld, vec2(a.x, b.y)).rgb), 1.0) * w0.x * w.y + vec4(pressed(texture2D(tOld, b).rgb), 1.0) * w.x * w.y
    + vec4(pressed(texture2D(tOld, vec2(c.x, b.y)).rgb), 1.0) * w3.x * w.y + vec4(pressed(texture2D(tOld, vec2(b.x, c.y)).rgb), 1.0) * w.x * w3.y;
  return max(sum.rgb / sum.a, vec3(0.0));
}
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy), last = ivec2(uSize) - 1;
  vec3 c = clamp(texelFetch(tShot, here, 0).rgb, 0.0, 1000.0), shade = vec3(1.0), beam = vec3(0.0);
  float z = away(vUv);
  if (uFine > 0.5) {
    vec3 look = texture2D(tLook, vUv).rgb;
    // At an edge only those of the four points around that are as far away as this one. Where none is, as among leaves, a bit of each, or every leaf would stand out.
    if (abs(look.b - z) > 0.02 * z) {
      vec2 all = vec2(1e-4), q = vUv * uThird - 0.5, i = floor(q), f = q - i; look = vec3(0.0);
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(k == 1 || k == 3 ? 1.0 : 0.0, k > 1 ? 1.0 : 0.0), g = mix(1.0 - f, f, o); vec3 t = texture2D(tLook, (i + o + 0.5) / uThird).rgb;
        vec2 w = (g.x * g.y + 0.02) / (0.02 + abs(t.b - z) / z * vec2(12.0, 3.0)); look.rg += t.rg * w; all += w;
      }
      look.rg /= all;
    }
    // Corners get less light from the sky, but the sun reaches them all the same. What is bright here is in the sun.
    float sunny = smoothstep(0.10, 0.75, dot(c, vec3(0.2126, 0.7152, 0.0722))), open = mix(look.x, 1.0, 0.72 * sunny);
    // Light that bounces about in a corner takes on the colour of what is there, so it is never black.
    vec3 own = c / (max(c.r, max(c.g, c.b)) + 1e-4);
    if (z < 1500.0) { shade = max(vec3(open), own * 0.22 * (1.0 - open) + open); shade *= 0.427 + shade * (0.844 - 0.271 * shade); } // to the power of 1.35
    float s = max(0.0, dot(normalize(vec3((vUv * 2.0 - 1.0) * uLens, -1.0)), uSunward)), lit = look.g * 0.0021;
    s *= s; s *= s; float close = s * s; // to the power of 4 and of 8
    beam = (uGlow * (0.10 + 0.55 * s + 1.5 * close * close * close) + uHaze * 0.10) * lit * (1.0 - 0.5 * lit);
  }
  // The points around: together they say what this one is made of, and what it cannot be.
  vec3 now = vec3(0.0), mean = vec3(0.0), wide = vec3(0.0); float sum = 0.0;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) {
    vec3 k = apart(pressed(clamp(texelFetch(tShot, clamp(here + ivec2(x, y), ivec2(0), last), 0).rgb, 0.0, 1000.0) * shade + beam));
    vec2 o = vec2(float(x), float(y)) + uSlip; float w = exp(-2.6 * dot(o, o));
    now += k * w; sum += w; mean += k; wide += k * k;
  }
  now /= sum; mean /= 9.0; wide = sqrt(max(wide / 9.0 - mean * mean, vec3(0.0)));
  // An edge moves with whatever is in front.
  vec2 px = 1.0 / uSize; float near = z; vec2 at = vUv;
  for (int k = 0; k < 4; k++) { vec2 v = vUv + vec2(k == 0 || k == 2 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0) * px; float d = away(v); if (d < near) { near = d; at = v; } }
  vec4 p = vec4(vec3((at * 2.0 - 1.0) * uLens, -1.0) * near, 1.0), was = uBack * p;
  if (near < ${REACH.toFixed(1)}) for (int k = 0; k < ${RIDERS}; k++) {
    if (k >= uRiders) break;
    vec3 on = (uRider[k] * p).xyz; // as seen from the middle of the bike
    if (abs(on.x) < 0.5 && abs(on.z) < 1.1 && on.y > 0.025 && on.y < 2.1) { was = uWas[k] * p; break; }
  }
  vec2 from = was.xy / was.w * 0.5 + 0.5 + vUv - at;
  float wrong = abs(texture2D(tOld, from).a - was.w) / was.w;
  if (near < 30.0 && wrong > 0.008) { float still = abs(texture2D(tOld, vUv).a - near) / near; if (still < wrong * 0.5) { from = vUv; wrong = still; } }
  float fresh = max(uFresh, 0.22 * smoothstep(0.05, 0.3, wrong));
  if (from.x < 0.0 || from.y < 0.0 || from.x > 1.0 || from.y > 1.0) fresh = wrong = 1.0;
  // What somebody has just ridden out of the way of was never seen before, so its neighbours have to help.
  now = mix(now, mean, 0.75 * smoothstep(0.05, 0.3, wrong) * step(uFresh, 0.5));
  if (fresh < 1.0) {
    vec3 then = apart(old(from)), off = then - mean, most = wide * mix(uRoom, 0.8, smoothstep(0.05, 0.3, wrong)) + 1e-4, k = abs(off) / most;
    now = mix(mean + off / max(1.0, max(k.x, max(k.y, k.z))), now, fresh);
  }
  // One point without a number would stay, and spread to its neighbours.
  if (!(abs(now.x) + abs(now.y) + abs(now.z) < 10.0)) now = vec3(0.0);
  gl_FragColor = vec4(min(freed(max(joined(now), vec3(0.0))), vec3(200.0)), z);
}`;

const FILM = /* glsl */ `
${DITHER}
uniform sampler2D tShot, tGlow, tMeter; uniform vec2 uPx; uniform float uGlare, uCrisp; varying vec2 vUv;
vec3 at(float x, float y) { return texture2D(tShot, vUv + vec2(x, y) * uPx).rgb; }
void main() {
  vec3 c = at(0.0, 0.0), n = at(0.0, 1.0), s = at(0.0, -1.0), e = at(1.0, 0.0), w = at(-1.0, 0.0);
  // As crisp as a single picture, but no point gets brighter or darker than those around it.
  c = clamp(c + (c - (n + s + e + w) * 0.25) * uCrisp, min(c, min(min(n, s), min(e, w))), max(c, max(max(n, s), max(e, w))));
  c = mix(c, texture2D(tGlow, vUv).rgb, uGlare);
  // In deep shade the eye opens, in the glare it closes, though never all the way: a wood stays darker than a field.
  c *= clamp(exp2((${USUAL.toFixed(1)} - texture2D(tMeter, vec2(0.5)).r) * 0.42), 0.78, 1.75);
  // A lens lets a little less light through towards the corners.
  vec2 m = (vUv - 0.5) * vec2(1.0, 0.82); c *= 1.0 - 0.42 * dot(m, m);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A touch more between dark and bright, as on film.
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * gl_FragColor.rgb * (3.0 - 2.0 * gl_FragColor.rgb), 0.22);
  // Grain: hides the steps between one shade and the next, as film does.
  gl_FragColor.rgb += (dither(gl_FragCoord.xy + 5.588 * mod(uClock, 64.0)) - 0.5) * uGrain / 255.0;
}`;

/** The `i`th of places spread evenly between 0 and 1. */
const spread = (i: number, base: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };

if (!onPhone()) {
  const { ShaderChunk } = THREE;
  // Smoothing that looks at every pixel several times lets a leaf's edge cover a part of it. Here it covers the whole pixel, but only in that part of the pictures.
  ShaderChunk.alphatest_pars_fragment += `\n${CHANCE}\nuniform float uParts;`;
  ShaderChunk.alphatest_fragment = ShaderChunk.alphatest_fragment.replace('if ( diffuseColor.a == 0.0 ) discard;', 'if (diffuseColor.a <= chance() * uParts) discard;');
}

type Uniforms = Record<string, THREE.IUniform>;

export class Lens {
  /** Shade in corners and light in the air as well. */
  fine = true;
  private shot: THREE.WebGLRenderTarget | null = null;
  /** All pictures so far, laid over each other, and how many those are. The second one is for the next. */
  private kept: THREE.WebGLRenderTarget[] = [];
  private count = 0;
  private turn = 0;
  /** 0 where the camera stands still, 1 where the edge of the road goes by quickly. */
  private pace = 0;
  /** Where the camera stood, and what it saw from there. */
  private readonly was = { at: new THREE.Vector3(), view: new THREE.Matrix4() };
  private readonly back = new THREE.Matrix4();
  private readonly riders = Array.from({ length: RIDERS }, () => ({ now: new THREE.Matrix4(), was: new THREE.Matrix4() }));
  /** Where each of them was in the last picture. */
  private readonly before = new WeakMap<THREE.Object3D, THREE.Matrix4>();
  /** How far away everything is, and for the shade and the shafts what was seen just now, and that evened out. */
  private small: THREE.WebGLRenderTarget | null = null;
  private looks: THREE.WebGLRenderTarget[] = [];
  private looked = false;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  /** One pixel each: what the eye is used to, and what it was a moment ago. */
  private meters: THREE.WebGLRenderTarget[] = [];
  private used = false;
  private readonly size = new THREE.Vector2();
  private readonly scene = new THREE.Scene();
  private readonly flat = new THREE.Camera();
  private readonly sheet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shrink: THREE.ShaderMaterial;
  private readonly look: THREE.ShaderMaterial;
  private readonly even: THREE.ShaderMaterial;
  private readonly halve: THREE.ShaderMaterial;
  private readonly double: THREE.ShaderMaterial;
  private readonly meter: THREE.ShaderMaterial;
  private readonly keep: THREE.ShaderMaterial;
  private readonly film: THREE.ShaderMaterial;
  /** From places in the world to places in the shadow picture. */
  private readonly sunView = new THREE.Matrix4();

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly env: Environment, private readonly goers: ReadonlySet<THREE.Object3D>) {
    const pass = (fragmentShader: string, uniforms: Uniforms, name: string) => new THREE.ShaderMaterial({ name: `lens-${name}`, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    const v = (value: unknown = null) => ({ value }), depth = v(), clip = v(new THREE.Vector2()), lens = v(new THREE.Vector2());
    this.shrink = pass(SMALL, { tDepth: depth, uClip: clip }, 'small');
    this.look = pass(LOOK, { tSmall: v(), tPast: v(), uPast: v(0), uBack: v(this.back), tSun: v(), uSunView: v(this.sunView), uEye: v(new THREE.Matrix4()), uAt: v(new THREE.Vector3()), uLens: lens, uPx: v(new THREE.Vector2()), uTurn: env.uniforms.uTurn! }, 'look');
    this.even = pass(EVEN, { tLook: v(), uPx: v(new THREE.Vector2()) }, 'even');
    this.halve = pass(HALVE, { tFrom: v(), uPx: v(new THREE.Vector2()), uFirst: v(0) }, 'halve');
    this.double = pass(DOUBLE, { tFrom: v(), tFine: v(), uPx: v(new THREE.Vector2()) }, 'double');
    this.meter = pass(METER, { tFrom: v(), tFine: v(), uKeep: v(0) }, 'meter');
    this.film = pass(FILM.replace('uniform sampler2D tShot', 'uniform float uClock, uGrain; uniform sampler2D tShot'), {
      tShot: v(), tGlow: v(), tMeter: v(), uPx: v(new THREE.Vector2()), uGlare: v(GLARE), uCrisp: v(0.5), uClock: v(0), uGrain: v(2.2),
    }, 'film');
    this.keep = pass(KEEP, {
      tDepth: depth, uClip: clip, tShot: v(), tLook: v(), tOld: v(), uBack: v(this.back), uLens: lens, uThird: v(new THREE.Vector2()), uSize: v(this.size), uSlip: v(new THREE.Vector2()), uFine: v(1), uFresh: v(1), uRoom: v(1), uRider: v(this.riders.map((r) => r.now)), uWas: v(this.riders.map((r) => r.was)), uRiders: v(0),
      uSunward: v(new THREE.Vector3()), uGlow: env.uniforms.uGlow!, uHaze: env.uniforms.uHaze!,
    }, 'keep');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.sheet = new THREE.Mesh(g, this.film);
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
  }

  /** The pictures it works with, as large as what is on the screen just now. */
  private fit() {
    const { x: w, y: h } = this.renderer.getDrawingBufferSize(this.size);
    if (this.shot && this.shot.width === w && this.shot.height === h) return;
    this.dispose();
    const plain = (w: number, h: number, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: filter, magFilter: filter, generateMipmaps: false });
    this.meters = [plain(1, 1), plain(1, 1)]; this.used = false;
    this.shot = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.kept = [plain(w, h), plain(w, h)]; this.count = 0;
    const a = Math.ceil(w / SHARE), b = Math.ceil(h / SHARE);
    this.small = new THREE.WebGLRenderTarget(a, b, { type: this.renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.looks = [plain(a, b, THREE.NearestFilter), plain(a, b)]; this.looked = false;
    for (let i = 2; i <= GLOWS && Math.min(w, h) >> i > 3; i++) { this.down.push(plain(w >> i, h >> i)); this.up.push(plain(w >> i, h >> i)); }
  }
  dispose() {
    this.shot?.depthTexture?.dispose();
    for (const t of [this.shot, this.small, ...this.kept, ...this.looks, ...this.down, ...this.up, ...this.meters]) t?.dispose();
    this.shot = this.small = null; this.kept = []; this.looks = []; this.down = []; this.up = [];
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.sheet.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.scene, this.flat); }

  /** Everything is drawn into this picture, so everything has to be got ready for it. */
  ready(scene: THREE.Scene, camera: THREE.Camera) { this.fit(); this.renderer.setRenderTarget(this.shot); this.renderer.compile(scene, camera); this.renderer.setRenderTarget(null); }

  /** A single picture from somewhere else, such as one for the album. It has none before it, so a few are taken from the same place. */
  alone(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    this.count = 0;
    for (let i = 0; i < 4; i++) { this.take(scene, camera, 0.3); if (!i) this.count = 1; }
    this.pace = 0;
    this.develop(this.kept[0]!, time, 0);
    this.count = 0;
  }
  /** `dt`: seconds since the last picture. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, dt: number) { this.take(scene, camera); this.develop(this.kept[0]!, time, dt); }

  /** Draws the world and lays it over the pictures before, of which at least `fresh` is new. The outcome is the first of `kept`. */
  private take(scene: THREE.Scene, camera: THREE.PerspectiveCamera, fresh = 0) {
    this.fit();
    const { renderer, looks, was, back } = this, shot = this.shot!, set = (m: THREE.ShaderMaterial, name: string) => m.uniforms[name]!, vec = (m: THREE.ShaderMaterial, name: string) => set(m, name).value as THREE.Vector2;
    const { elements: lens } = camera.projectionMatrix, i = this.turn = (this.turn + 1) % (PLACES * 128), slip = vec(this.keep, 'uSlip').set(spread(i % PLACES + 1, 2) - 0.5, spread(i % PLACES + 1, 3) - 0.5);
    this.env.uniforms.uTurn!.value = (i * 0.61803399) % 1;
    lens[8]! += (2 * slip.x) / shot.width; lens[9]! += (2 * slip.y) / shot.height;
    renderer.setRenderTarget(shot);
    renderer.render(scene, camera);
    lens[8]! -= (2 * slip.x) / shot.width; lens[9]! -= (2 * slip.y) / shot.height;
    // From what this camera sees to where the last one saw it. Both stand kilometres from the middle of the map, so only the way between them goes to the card.
    const at = this.v.setFromMatrixPosition(camera.matrixWorld);
    const way = at.distanceTo(was.at);
    if (way > 8) this.count = 0;
    this.pace = Math.min(1, ((way / 6) * lens[5]! * shot.height) / 2 / 6); // six points further, six metres away
    back.multiplyMatrices(was.view, camera.matrixWorld);
    this.follow(at, camera);
    was.at.copy(at); was.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    set(this.keep, 'tDepth').value = shot.depthTexture;
    vec(this.keep, 'uClip').set(camera.near, camera.far);
    vec(this.keep, 'uLens').set(1 / lens[0]!, 1 / lens[5]!);
    (set(this.look, 'uEye').value as THREE.Matrix4).copy(camera.matrixWorld);
    (set(this.keep, 'uSunward').value as THREE.Vector3).copy(this.env.uniforms.uSunDir!.value as THREE.Vector3).transformDirection(camera.matrixWorldInverse);
    const sun = this.env.sun.shadow, fine = this.fine && !!sun.map;
    if (fine) {
      this.sunView.copy(sun.matrix);
      set(this.look, 'tSun').value = sun.map!.texture;
      (set(this.look, 'uAt').value as THREE.Vector3).copy(at);
      const [a, b] = looks as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
      this.run(this.shrink, this.small);
      set(this.look, 'tSmall').value = this.small!.texture; set(this.look, 'tPast').value = b.texture;
      set(this.look, 'uPast').value = this.looked ? this.count : 0;
      vec(this.look, 'uPx').set(1 / a.width, 1 / a.height);
      this.run(this.look, a);
      set(this.even, 'tLook').value = a.texture; vec(this.even, 'uPx').set(1 / a.width, 1 / a.height);
      this.run(this.even, b);
      set(this.keep, 'tLook').value = b.texture;
      vec(this.keep, 'uThird').set(a.width, a.height);
    }
    this.looked = fine;
    const [old, now] = this.kept as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    set(this.keep, 'tShot').value = shot.texture; set(this.keep, 'tOld').value = old.texture;
    set(this.keep, 'uFine').value = fine ? 1 : 0;
    // Where pictures come so rarely that half a metre or more lies between them, the old ones are of little help.
    const slow = 1 - Math.min(1, this.pace * 10), rare = THREE.MathUtils.clamp((way - 0.35) * 0.6, 0, 0.6);
    set(this.keep, 'uFresh').value = Math.max(fresh, 1 / ++this.count, FRESH + (MOVING - FRESH) * this.pace - (FRESH - STILL) * slow + rare);
    set(this.keep, 'uRoom').value = 1.5 - 0.5 * this.pace + 1.5 * slow;
    this.run(this.keep, now);
    this.kept.reverse();
  }

  /** From what this camera sees to each rider, and to where the last camera saw the same place on them. */
  private follow(eye: THREE.Vector3, camera: THREE.PerspectiveCamera) {
    const near: { o: THREE.Object3D; d: number }[] = [];
    for (const o of this.goers) {
      let top: THREE.Object3D | null = o, d = Infinity;
      while (top?.visible && top.parent) top = top.parent;
      if (top?.visible && (top as THREE.Scene).isScene) d = this.w.setFromMatrixPosition(o.matrixWorld).distanceTo(eye);
      if (d < REACH) near.push({ o, d }); else this.before.delete(o);
    }
    near.sort((a, b) => a.d - b.d);
    for (const [i, { o }] of near.entries()) {
      const last = this.before.get(o), r = this.riders[i];
      if (r) { r.now.copy(o.matrixWorld).invert().multiply(camera.matrixWorld); r.was.copy(this.was.view).multiply(last ?? o.matrixWorld).multiply(r.now); }
      if (last) last.copy(o.matrixWorld); else this.before.set(o, o.matrixWorld.clone());
    }
    this.keep.uniforms.uRiders!.value = Math.min(near.length, RIDERS);
  }

  /** Glow, brightness and tones, and onto the screen. */
  private develop(shot: THREE.WebGLRenderTarget, time: number, dt: number) {
    const { down, up } = this, set = (m: THREE.ShaderMaterial, name: string) => m.uniforms[name]!, vec = (m: THREE.ShaderMaterial, name: string) => set(m, name).value as THREE.Vector2;
    for (const [i, to] of down.entries()) {
      const from = i ? down[i - 1]! : shot;
      set(this.halve, 'tFrom').value = from.texture; vec(this.halve, 'uPx').set(1 / from.width, 1 / from.height); set(this.halve, 'uFirst').value = i ? 0 : 1;
      this.run(this.halve, to);
    }
    for (let i = down.length - 2; i >= 0; i--) {
      const from = i === down.length - 2 ? down[i + 1]! : up[i + 1]!;
      set(this.double, 'tFrom').value = from.texture; set(this.double, 'tFine').value = down[i]!.texture; vec(this.double, 'uPx').set(1 / from.width, 1 / from.height);
      this.run(this.double, up[i]!);
    }
    const [now, before] = this.meters as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    set(this.meter, 'tFrom').value = (down.at(-1) ?? shot).texture; set(this.meter, 'tFine').value = before.texture;
    set(this.meter, 'uKeep').value = this.used ? Math.exp(-dt * SETTLE) : 0;
    this.run(this.meter, now);
    this.meters.reverse(); this.used = true;
    set(this.film, 'tMeter').value = now.texture;
    set(this.film, 'tShot').value = shot.texture; vec(this.film, 'uPx').set(1 / shot.width, 1 / shot.height);
    set(this.film, 'tGlow').value = (up[0] ?? shot).texture;
    set(this.film, 'uCrisp').value = 0.5 + 0.5 * this.pace;
    set(this.film, 'uGlare').value = down.length > 1 ? GLARE : 0;
    set(this.film, 'uClock').value = Math.floor(time * 60) % 64;
    this.run(this.film, null);
  }
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
}
