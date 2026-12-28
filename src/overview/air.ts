/** Light, haze and vertical stretch shared by everything in the view from above. */
import * as THREE from 'three';
import { CLEAR_SKY, type Sky } from '../world/sky';

export interface Air {
  [name: string]: THREE.IUniform;
  /** Direction of the sun the ground picture was painted with. */
  uSun: THREE.IUniform<THREE.Vector3>;
  /** How much heights are stretched, 1 = as they are, and the height that stays put. */
  uStretch: THREE.IUniform<THREE.Vector2>;
  /** Middle of the loop, x and z. */
  uMiddle: THREE.IUniform<THREE.Vector2>;
  /** How much farther than over Valakampiai one sees before the haze, and half the width of the land that is drawn. */
  uReach: THREE.IUniform<THREE.Vector2>;
}

export const AIR = /* glsl */ `${CLEAR_SKY}
uniform vec3 uSun; uniform vec2 uStretch, uMiddle, uReach;
const vec3 SUNLIGHT = vec3(1.62, 1.33, 0.98), SKYLIGHT = vec3(0.40, 0.50, 0.66);
float raise(float y) { return uStretch.y + (y - uStretch.y) * uStretch.x; }
/** Brings the bright sky of the ride into the range of the painted map. */
vec3 soft(vec3 c) { return 1.0 - exp(-c * 1.05); }
/** Colour of the air low over the land, looking that way. */
vec3 airColor(vec3 dir) { return soft(clearSky(normalize(vec3(dir.x, 0.0, dir.z)))); }
/** Haze grows with distance, and swallows everything towards the edge of what is mapped. */
vec3 hazed(vec3 c, vec3 world) {
  vec3 ray = world - cameraPosition;
  float d = length(ray) / uReach.x, rim = distance(world.xz, uMiddle) / uReach.y;
  float f = 1.0 - exp(-pow(d * 0.000112, 2.4));
  f = 1.0 - (1.0 - f) * (1.0 - smoothstep(0.3, 0.9, rim));
  return mix(c, airColor(ray), f);
}
/** From light to screen colour. */
vec3 show(vec3 c) {
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.18), 0.0) * vec3(1.13, 1.09, 1.0);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}
`;

/** `sun` is compass bearing and height above the horizon in degrees; `level` is the height of the river. */
export function makeAir(sky: Sky, sun: [number, number], level: number, middle: THREE.Vector2, reach: THREE.Vector2): Air {
  const a = THREE.MathUtils.degToRad(sun[0]), h = THREE.MathUtils.degToRad(sun[1]);
  return {
    ...sky.uniforms,
    uSun: { value: new THREE.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)) },
    uStretch: { value: new THREE.Vector2(1, level) }, uMiddle: { value: middle }, uReach: { value: reach },
  };
}
