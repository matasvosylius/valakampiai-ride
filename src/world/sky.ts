/**
 * One sky for every view: ride, map, river and the flight down.
 *
 * The colour of the clear air is worked out from physics for the sun this game uses: sunlight scattered by air and by
 * fine dust, with ozone taking its share. The clouds come from tools/clouds.mjs, which followed light through heaps of
 * cumulus. Both are lit by the same sun, so sky, clouds, haze and reflections belong together.
 */
import * as THREE from 'three';

type V3 = [number, number, number];
const EARTH = 6360e3, TOP = 6460e3;
// Per metre at sea level for red, green and blue: what air and dust scatter, and what ozone swallows.
const AIR: V3 = [5.8e-6, 13.5e-6, 33.1e-6], OZONE: V3 = [0.65e-6, 1.88e-6, 0.085e-6], DUST = 6.5e-6, DUST_LOST = 7.2e-6;
const ACROSS = 48, UP = 128, FINE = 5;

/** How much air, dust and ozone lie between a height and space, looking up at an angle. */
function column(h: number, mu: number): V3 {
  const r = EARTH + h, b = r * mu, d = b * b - r * r + TOP * TOP, far = -b + Math.sqrt(Math.max(0, d)), n = 24, sum: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) ** 2 * far, c = ((i + 1) / n) ** 2 * far, t = (a + c) / 2, y = Math.sqrt(r * r + t * t + 2 * b * t) - EARTH;
    sum[0] += Math.exp(-y / 8000) * (c - a); sum[1] += Math.exp(-y / 1200) * (c - a); sum[2] += Math.max(0, 1 - Math.abs(y - 25e3) / 15e3) * (c - a);
  }
  return sum;
}
const through = (c: V3): V3 => [0, 1, 2].map((k) => Math.exp(-(AIR[k]! * c[0] + DUST_LOST * c[1] + OZONE[k]! * c[2]))) as V3;

export interface SkyLight {
  /** Colour of the clear sky. Across: angle round from the sun, 0 to 180 degrees; up: height above the horizon, (row / rows)^2 * 90 degrees. */
  table: Float32Array;
  /** Colour of the sun itself after its way through the air, the greenest part of white light being 1. */
  sun: V3;
}

/** The clear sky with the sun `elevation` degrees high, scaled so that a white sheet facing the sun in space would shine with 1. */
export function skyLight(elevation: number): SkyLight {
  const table = new Float32Array(ACROSS * UP * 4), h = THREE.MathUtils.degToRad(elevation), sx = Math.cos(h), sy = Math.sin(h);
  // Light already scattered once and scattered again fills the shadows of the first: more so in blue, and low down.
  const again: V3 = [0.036, 0.037, 0.050];
  const columns = Array.from({ length: 64 }, (_, i) => column(((i + 0.5) / 64) ** 2 * 60e3, sy).map((v) => v) as V3), sunAt = (y: number) => columns[Math.min(63, Math.floor(Math.sqrt(Math.max(0, y) / 60e3) * 64))]!;
  for (let j = 0; j < UP; j++) {
    const el = THREE.MathUtils.degToRad(((j + 0.5) / UP) ** 2 * 90), y = Math.sin(el), flat = Math.cos(el);
    const b = EARTH * y, far = -b + Math.sqrt(b * b + TOP * TOP - EARTH * EARTH);
    for (let i = 0; i < ACROSS; i++) {
      const round = ((i + 0.5) / ACROSS) * Math.PI, mu = flat * Math.cos(round) * sx + y * sy;
      const pAir = (3 / (16 * Math.PI)) * (1 + mu * mu), g = 0.70, pDust = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
      const path: V3 = [0, 0, 0], sum: V3 = [0, 0, 0], n = 32;
      for (let s = 0; s < n; s++) {
        const a = (s / n) ** 2 * far, c = ((s + 1) / n) ** 2 * far, t = (a + c) / 2, len = c - a, high = Math.sqrt(EARTH * EARTH + t * t + 2 * b * t) - EARTH;
        const air = Math.exp(-high / 8000) * len, dust = Math.exp(-high / 1200) * len, ozone = Math.max(0, 1 - Math.abs(high - 25e3) / 15e3) * len;
        const sun = sunAt(high), all = through([path[0] + air / 2 + sun[0], path[1] + dust / 2 + sun[1], path[2] + ozone / 2 + sun[2]]), here = through([path[0] + air / 2, path[1] + dust / 2, path[2] + ozone / 2]);
        for (let k = 0; k < 3; k++) sum[k]! += (AIR[k]! * air * pAir + DUST * dust * pDust) * all[k]! + (AIR[k]! * air + DUST * dust) * here[k]! * again[k]!;
        path[0] += air; path[1] += dust; path[2] += ozone;
      }
      table.set([sum[0] * Math.PI, sum[1] * Math.PI, sum[2] * Math.PI, 1], (j * ACROSS + i) * 4);
    }
  }
  const s = through(sunAt(0)), most = Math.max(...s);
  return { table, sun: s.map((v) => v / most) as V3 };
}

/** What a white sheet turned to the sun shines with in this game, against the same sheet in space in the table: brings the table to the game's scale. */
const SCALE = 3.3;

/** Colour of the clear sky as the game shows it: `round` = degrees round from the sun, `el` = degrees above the horizon. */
export function skyAt(light: SkyLight, round: number, el: number): V3 {
  const u = THREE.MathUtils.clamp((Math.abs(round) / 180) * ACROSS - 0.5, 0, ACROSS - 1), v = THREE.MathUtils.clamp(Math.sqrt(Math.max(0, el) / 90) * UP - 0.5, 0, UP - 1);
  const i = Math.min(ACROSS - 2, Math.floor(u)), j = Math.min(UP - 2, Math.floor(v)), at = (a: number, b: number, k: number) => light.table[(b * ACROSS + a) * 4 + k]!, m = THREE.MathUtils.lerp;
  return [0, 1, 2].map((k) => SCALE * m(m(at(i, j, k), at(i + 1, j, k), u - i), m(at(i, j + 1, k), at(i + 1, j + 1, k), u - i), v - j)) as V3;
}


/** For any shader: `clearSky(dir)` is the colour of the air alone. Needs the uniforms of `Sky`. */
export const CLEAR_SKY = /* glsl */ `
uniform sampler2D uAirTable; uniform vec3 uSkySun;
#define HAZE_LINE 0.034 // lower down the air is all one colour, that of far-off land
vec3 clearSky(vec3 d) {
  float away = acos(clamp(dot(normalize(d.xz + vec2(1e-5)), normalize(uSkySun.xz)), -1.0, 1.0));
  vec2 at = vec2(away / 3.14159265, sqrt(asin(clamp(d.y, HAZE_LINE, 1.0)) / 1.57079633));
  return texture2D(uAirTable, clamp(at, 0.5 / vec2(${ACROSS * FINE}.0, ${UP}.0), 1.0 - 0.5 / vec2(${ACROSS * FINE}.0, ${UP}.0))).rgb;
}
`;
/** For fragment shaders, after CLEAR_SKY: `wholeSky(dir, blur)` has the clouds and the glare of the sun in it. */
export const WHOLE_SKY = /* glsl */ `
uniform sampler2D uClouds; uniform vec3 uCloudSun, uCloudSky;
vec3 wholeSky(vec3 d, float blur) {
  vec3 air = clearSky(d);
  float high = max(d.y, 0.0), s = max(0.0, dot(d, uSkySun));
  // Light bent only a little by dust and thin ice, and by the eye itself, makes the glare round the sun.
  vec3 rim = uCloudSun * (0.22 * pow(s, 24.0) + 0.55 * pow(s, 180.0) + 1.6 * pow(s, 1400.0) + 8.0 * pow(s, 9000.0));
  vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(asin(clamp(high, 0.0, 1.0)) / 1.57079633)), dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
  vec3 c = textureGrad(uClouds, uv, dx * blur, dy * blur).rgb;
  c *= c;
  // Between us and a cloud lies air that glows too, so far ones melt into the sky behind them.
  float haze = 1.0 - exp(-1600.0 / max(high, 0.012) / 30000.0);
  vec3 heap = uCloudSun * c.r * 3.0 + uCloudSky * c.g;
  return mix(heap, air * c.b, haze) + air * (1.0 - c.b) + rim * (1.0 - 0.75 * c.b);
}
`;

export interface Sky {
  light: SkyLight;
  /** Shared by the sky itself, the map and the water. */
  uniforms: Record<'uAirTable' | 'uClouds' | 'uSkySun' | 'uCloudSun' | 'uCloudSky', THREE.IUniform>;
  /** Colour of the air low down away from the sun, and what comes on top towards the sun. */
  haze: THREE.Color; glow: THREE.Color;
  /** Colour of the sun's light. */
  sun: THREE.Color;
}

export async function loadSky(renderer: THREE.WebGLRenderer, meta: { azimuth: number; elevation: number }): Promise<Sky> {
  const clouds = await new THREE.TextureLoader().loadAsync('/assets/clouds.webp');
  Object.assign(clouds, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()), colorSpace: THREE.NoColorSpace, needsUpdate: true });
  const light = skyLight(meta.elevation), wide = ACROSS * FINE, half = new Uint16Array(wide * UP * 4);
  // Smooth curves between the columns: with straight lines the eye picks out faint upright bars.
  for (let j = 0; j < UP; j++) for (let i = 0; i < wide; i++) {
    const u = (i + 0.5) / FINE - 0.5, a = Math.floor(u), t = u - a, w = [-t * (1 - t) ** 2 / 2, 1 + t * t * (3 * t - 5) / 2, t * (1 + t * (4 - 3 * t)) / 2, t * t * (t - 1) / 2];
    for (let k = 0; k < 4; k++) {
      let v = 0;
      // The sky is the same on both sides of the sun, so the row simply turns back at its ends.
      for (let q = 0; q < 4; q++) { let c = a - 1 + q; if (c < 0) c = -1 - c; if (c >= ACROSS) c = 2 * ACROSS - 1 - c; v += w[q]! * light.table[(j * ACROSS + c) * 4 + k]!; }
      half[(j * wide + i) * 4 + k] = THREE.DataUtils.toHalfFloat(k === 3 ? 1 : v * SCALE);
    }
  }
  const table = new THREE.DataTexture(half, wide, UP, THREE.RGBAFormat, THREE.HalfFloatType);
  Object.assign(table, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  const mean = (rounds: number[], els: number[]) => {
    const sum = new THREE.Color(0, 0, 0);
    for (const r of rounds) for (const e of els) { const c = skyAt(light, r, e); sum.r += c[0]; sum.g += c[1]; sum.b += c[2]; }
    return sum.multiplyScalar(1 / (rounds.length * els.length));
  };
  const haze = mean([80, 110, 140, 170], [1.5, 4]), sun = new THREE.Color(...light.sun);
  const glow = mean([4, 12], [2, 5]); // read back by airLight() as haze + glow * lobes
  glow.r = Math.max(0, glow.r - haze.r); glow.g = Math.max(0, glow.g - haze.g); glow.b = Math.max(0, glow.b - haze.b);
  const all = mean([15, 45, 75, 105, 135, 165], [8, 20, 35, 55, 80]);
  const a = THREE.MathUtils.degToRad(meta.azimuth), h = THREE.MathUtils.degToRad(meta.elevation);
  return {
    light, haze, glow, sun,
    uniforms: {
      uAirTable: { value: table }, uClouds: { value: clouds },
      uSkySun: { value: new THREE.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)) },
      uCloudSun: { value: sun.clone().multiplyScalar(1.0) },
      // Sky from above and sunlit forest and fields from below.
      uCloudSky: { value: all.clone().multiplyScalar(0.95).add(new THREE.Color(0.05, 0.05, 0.03)) },
    },
  };
}

/** The sky as a backdrop, always centred on the camera and behind everything else. */
export function skyDome(sky: Sky): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...sky.uniforms, uGain: { value: 1 }, uMirror: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `${CLEAR_SKY} ${WHOLE_SKY}
      uniform float uGain, uMirror; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir), c = wholeSky(d, 1.0);
        float s = dot(d, uSkySun);
        if (uMirror > 0.5) {
          // For reflections: the land below, and no sun, which shines as a lamp of its own.
          c = min(c, vec3(6.0));
          // Skylight reaches shade by way of leaves, trunks and road, and loses much of its blue on them.
          c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.95), c, 0.55);
          if (d.y < 0.0) c = mix(clearSky(vec3(d.x, 0.01, d.z)) * 0.5, vec3(0.075, 0.085, 0.045), smoothstep(0.0, -0.25, d.y));
        } else c = (c + uCloudSun * 45.0 * smoothstep(0.999970, 0.999992, s)) * uGain;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Half a step of noise, or a smooth sky shows bands.
        if (uMirror < 0.5) gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  return dome;
}

/** Everything is lit by, and mirrors, this same sky, above land the colour of forest. */
export function skyReflection(renderer: THREE.WebGLRenderer, dome: ReturnType<typeof skyDome>): THREE.Texture {
  const around = new THREE.Scene(), maker = new THREE.PMREMGenerator(renderer), mirror = dome.material.uniforms.uMirror!;
  around.add(dome);
  mirror.value = 1;
  const { texture } = maker.fromScene(around, 0, 0.1, 1000);
  mirror.value = 0;
  maker.dispose();
  return texture;
}
