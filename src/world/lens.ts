/**
 * What happens between the landscape and the screen, as in an eye or a camera. The world is drawn into a picture that keeps the true
 * brightness of everything. From how far away each point of it is follow the shade in corners and under leaves, and the sunlight that hangs in
 * the air between the trunks. Bright places glow over their edges, and only then is it all brought down to what a screen can show.
 *
 * Shade and shafts are worked out at half the size, as neither has sharp edges of its own. They are for the finest step only (see pace.ts).
 */
import * as THREE from 'three';
import type { Environment } from './environment';

/** Sizes of corner that shade: under a tuft of grass or a tyre, and between trees and walls. Metres. */
const NOOK = 0.28, ROOM = 1.7;
/** Pairs of points looked at for each of them, and steps along a ray through the sunlit air. */
const PAIRS = 6, STEPS = 14;
/** Metres up to which the air is looked through for sunlight, and up to which corners shade. */
const AIR = 62, SHADE = 95;
/** Each picture of the glow is half as large as the one before. */
const GLOWS = 6, GLARE = 0.03;
/** Brightness of an ordinary view, as a power of two, and how fast the eye gets used to another one, share a second. */
const USUAL = -3.2, SETTLE = 1.1;

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Another number for every pixel, evenly spread among neighbours. */
const DITHER = 'float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';
const DEEP = /* glsl */ `
uniform highp sampler2D tDepth; uniform vec2 uClip;
float away(vec2 uv) { return uClip.x * uClip.y / (uClip.y - texture2D(tDepth, uv).x * (uClip.y - uClip.x)); }`;

/** Red: how open a place is, 0 to 1. Green: metres of sunlit air in front of it. Blue: how far away it is. */
const LOOK = /* glsl */ `
#include <packing>
${DITHER}${DEEP}
uniform sampler2D tSun; uniform mat4 uSunView, uEye; uniform vec3 uAt; uniform vec2 uLens, uPx; varying vec2 vUv;
float nook(vec2 uv, float z, float size, vec2 dice) {
  vec2 reach = size / (z * uLens * 2.0);
  float small = max(reach.y / uPx.y, 0.001);
  if (small < 1.2) return 1.0;
  reach *= min(1.0, 110.0 / small);
  float open = 0.0;
  for (int i = 0; i < ${PAIRS}; i++) {
    float a = (float(i) + dice.x) * ${(Math.PI / PAIRS).toFixed(6)}, r = sqrt((mod(float(i) * 2.0 + 0.5, ${PAIRS}.0) + dice.y) / ${PAIRS}.0) * 0.96, h = size * sqrt(1.0 - r * r);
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
  float z = away(vUv), d1 = dither(gl_FragCoord.xy), d2 = dither(gl_FragCoord.yx + 37.0), open = 1.0;
  if (z < ${SHADE}.0) open = mix(nook(vUv, z, ${NOOK}, vec2(d1, d2)) * mix(1.0, nook(vUv, z, ${ROOM}, vec2(d2, d1)), 0.8), 1.0, smoothstep(${(SHADE * 0.6).toFixed(1)}, ${SHADE}.0, z));
  vec3 ray = (uEye * vec4((vUv * 2.0 - 1.0) * uLens, -1.0, 0.0)).xyz;
  float far = min(z, ${AIR}.0 / length(ray)), one = far / ${STEPS}.0, lit = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    vec3 at = (uSunView * vec4(uAt + ray * (float(i) + d1) * one, 1.0)).xyz;
    // Where nothing is known about the sun, as much as usual in a wood.
    lit += at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 ? 0.45 : step(at.z - 0.0012, unpackRGBAToDepth(texture2D(tSun, at.xy)));
  }
  gl_FragColor = vec4(open, lit * one * length(ray), z, 1.0);
}`;

/** Evens out the grain of the picture above, but not across the edges of things. */
const EVEN = /* glsl */ `
uniform sampler2D tLook; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec4 here = texture2D(tLook, vUv); vec2 sum = here.rg; float all = 1.0;
  for (int i = 1; i < 5; i++) for (float side = -1.0; side < 2.0; side += 2.0) {
    vec3 c = texture2D(tLook, vUv + uStep * float(i) * side).rgb;
    float w = exp(-float(i * i) * 0.09) * max(0.0, 1.0 - abs(c.b - here.b) / (0.12 + 0.035 * here.b));
    sum += c.rg * w; all += w;
  }
  gl_FragColor = vec4(sum / all, here.b, 1.0);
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

const FILM = /* glsl */ `
${DITHER}${DEEP}
uniform sampler2D tShot, tGlow, tLook, tMeter; uniform mat4 uEye; uniform vec3 uSunDir, uGlow, uHaze; uniform vec2 uLens, uHalf; uniform float uFine, uGlare; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tShot, vUv).rgb;
  if (uFine > 0.5) {
    // Of the four points around, those that are as far away as this one.
    float z = away(vUv), all = 1e-4; vec2 q = vUv * uHalf - 0.5, i = floor(q), f = q - i, look = vec2(0.0);
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(k == 1 || k == 3 ? 1.0 : 0.0, k > 1 ? 1.0 : 0.0), g = mix(1.0 - f, f, o); vec3 t = texture2D(tLook, (i + o + 0.5) / uHalf).rgb;
      float w = (g.x * g.y + 0.02) / (0.02 + abs(t.b - z) / z * 12.0); look += t.rg * w; all += w;
    }
    look /= all;
    // Corners get less light from the sky, but the sun reaches them all the same. What is bright here is in the sun.
    float sunny = smoothstep(0.10, 0.75, dot(c, vec3(0.2126, 0.7152, 0.0722))), open = mix(look.x, 1.0, 0.72 * sunny);
    // Light that bounces about in a corner takes on the colour of what is there, so it is never black.
    vec3 own = c / (max(c.r, max(c.g, c.b)) + 1e-4), shade = max(vec3(open), mix(vec3(0.0), own, 0.22) * (1.0 - open) + open);
    if (z < 1500.0) c *= pow(shade, vec3(1.35));
    vec3 ray = normalize((uEye * vec4((vUv * 2.0 - 1.0) * uLens, -1.0, 0.0)).xyz);
    float s = max(0.0, dot(ray, uSunDir));
    c += (uGlow * (0.10 + 0.55 * pow(s, 4.0) + 1.5 * pow(s, 24.0)) + uHaze * 0.10) * (1.0 - exp(-look.y * 0.0021));
  }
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

type Uniforms = Record<string, THREE.IUniform>;

export class Lens {
  /** Shade in corners and light in the air as well. */
  fine = true;
  private shot: THREE.WebGLRenderTarget | null = null;
  private looks: THREE.WebGLRenderTarget[] = [];
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  /** One pixel each: what the eye is used to, and what it was a moment ago. */
  private meters: THREE.WebGLRenderTarget[] = [];
  private used = false;
  private readonly size = new THREE.Vector2();
  private readonly scene = new THREE.Scene();
  private readonly flat = new THREE.Camera();
  private readonly sheet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly look: THREE.ShaderMaterial;
  private readonly even: THREE.ShaderMaterial;
  private readonly halve: THREE.ShaderMaterial;
  private readonly double: THREE.ShaderMaterial;
  private readonly meter: THREE.ShaderMaterial;
  private readonly film: THREE.ShaderMaterial;
  /** From places in the world to places in the shadow picture. */
  private readonly sunView = new THREE.Matrix4();

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly env: Environment) {
    const pass = (fragmentShader: string, uniforms: Uniforms, name: string) => new THREE.ShaderMaterial({ name: `lens-${name}`, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    const v = (value: unknown = null) => ({ value }), depth = v(), clip = v(new THREE.Vector2()), lens = v(new THREE.Vector2()), eye = v(new THREE.Matrix4());
    this.look = pass(LOOK, { tDepth: depth, uClip: clip, tSun: v(), uSunView: v(this.sunView), uEye: eye, uAt: v(new THREE.Vector3()), uLens: lens, uPx: v(new THREE.Vector2()) }, 'look');
    this.even = pass(EVEN, { tLook: v(), uStep: v(new THREE.Vector2()) }, 'even');
    this.halve = pass(HALVE, { tFrom: v(), uPx: v(new THREE.Vector2()), uFirst: v(0) }, 'halve');
    this.double = pass(DOUBLE, { tFrom: v(), tFine: v(), uPx: v(new THREE.Vector2()) }, 'double');
    this.meter = pass(METER, { tFrom: v(), tFine: v(), uKeep: v(0) }, 'meter');
    this.film = pass(FILM.replace('uniform sampler2D tShot', 'uniform float uClock, uGrain; uniform sampler2D tShot'), {
      tDepth: depth, uClip: clip, tShot: v(), tGlow: v(), tLook: v(), tMeter: v(), uEye: eye, uLens: lens, uHalf: v(new THREE.Vector2()), uFine: v(1), uGlare: v(GLARE), uClock: v(0), uGrain: v(2.2),
      uSunDir: env.uniforms.uSunDir!, uGlow: env.uniforms.uGlow!, uHaze: env.uniforms.uHaze!,
    }, 'film');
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
    this.shot = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), generateMipmaps: false });
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2);
    this.looks = [plain(a, b, THREE.NearestFilter), plain(a, b, THREE.NearestFilter)];
    for (let i = 1; i <= GLOWS && Math.min(w, h) >> i > 3; i++) { this.down.push(plain(w >> i, h >> i)); this.up.push(plain(w >> i, h >> i)); }
  }
  dispose() {
    this.shot?.depthTexture?.dispose();
    for (const t of [this.shot, ...this.looks, ...this.down, ...this.up, ...this.meters]) t?.dispose();
    this.shot = null; this.looks = []; this.down = []; this.up = [];
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.sheet.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.scene, this.flat); }

  /** Everything is drawn into this picture, so everything has to be got ready for it. */
  ready(scene: THREE.Scene, camera: THREE.Camera) { this.fit(); this.renderer.setRenderTarget(this.shot); this.renderer.compile(scene, camera); this.renderer.setRenderTarget(null); }

  /** `dt`: seconds since the last picture. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, dt: number) {
    this.fit();
    const { renderer, shot, looks, down, up } = this, set = (m: THREE.ShaderMaterial, name: string) => m.uniforms[name]!, vec = (m: THREE.ShaderMaterial, name: string) => set(m, name).value as THREE.Vector2;
    renderer.setRenderTarget(shot);
    renderer.render(scene, camera);
    set(this.film, 'tDepth').value = shot!.depthTexture;
    vec(this.film, 'uClip').set(camera.near, camera.far);
    vec(this.film, 'uLens').set(1 / camera.projectionMatrix.elements[0]!, 1 / camera.projectionMatrix.elements[5]!);
    (set(this.film, 'uEye').value as THREE.Matrix4).copy(camera.matrixWorld);
    const sun = this.env.sun.shadow, fine = this.fine && !!sun.map;
    if (fine) {
      this.sunView.copy(sun.matrix);
      set(this.look, 'tSun').value = sun.map!.texture;
      (set(this.look, 'uAt').value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
      const [a, b] = looks as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
      vec(this.look, 'uPx').set(1 / a.width, 1 / a.height);
      this.run(this.look, a);
      set(this.even, 'tLook').value = a.texture; vec(this.even, 'uStep').set(1 / a.width, 0);
      this.run(this.even, b);
      set(this.even, 'tLook').value = b.texture; vec(this.even, 'uStep').set(0, 1 / a.height);
      this.run(this.even, a);
      set(this.film, 'tLook').value = a.texture;
      vec(this.film, 'uHalf').set(a.width, a.height);
    }
    for (const [i, to] of down.entries()) {
      const from = i ? down[i - 1]! : shot!;
      set(this.halve, 'tFrom').value = from.texture; vec(this.halve, 'uPx').set(1 / from.width, 1 / from.height); set(this.halve, 'uFirst').value = i ? 0 : 1;
      this.run(this.halve, to);
    }
    for (let i = down.length - 2; i >= 0; i--) {
      const from = i === down.length - 2 ? down[i + 1]! : up[i + 1]!;
      set(this.double, 'tFrom').value = from.texture; set(this.double, 'tFine').value = down[i]!.texture; vec(this.double, 'uPx').set(1 / from.width, 1 / from.height);
      this.run(this.double, up[i]!);
    }
    const [now, before] = this.meters as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    set(this.meter, 'tFrom').value = (down.at(-1) ?? shot!).texture; set(this.meter, 'tFine').value = before.texture;
    set(this.meter, 'uKeep').value = this.used ? Math.exp(-dt * SETTLE) : 0;
    this.run(this.meter, now);
    this.meters.reverse(); this.used = true;
    set(this.film, 'tMeter').value = now.texture;
    set(this.film, 'tShot').value = shot!.texture;
    set(this.film, 'tGlow').value = (up[0] ?? shot!).texture;
    set(this.film, 'uGlare').value = down.length > 1 ? GLARE : 0;
    set(this.film, 'uFine').value = fine ? 1 : 0;
    set(this.film, 'uClock').value = Math.floor(time * 60) % 64;
    this.run(this.film, null);
  }
}
