/** Where the lap begins and ends: a line of light across the road that nobody painted there, with a low veil of light over it that can be seen from afar. */
import * as THREE from 'three';
import { Buf } from './buildings';
import { footing } from './footing';
import type { WorldContext, WorldPart } from './types';

type V3 = [number, number, number];

/** Metres: how far the light reaches along the road to each side of the line, how high the veil is, how often the ground is measured across the road, and how far above it the light lies: the asphalt as drawn is up to a few centimetres higher. */
const REACH = 1.5, HIGH = 2.4, STEP = 0.6, CLEAR = 0.07;

/** Light on the road, or the veil that stands on it. It is not part of the scenery, so its colour isn't toned down with the sunlight. */
function light(veil: boolean, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: veil ? 'lap-veil' : 'lap-light', uniforms: { uTime: time }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    ...(veil ? {} : { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      void main() {
        float beat = 0.9 + 0.1 * sin(uTime * 2.4), ends = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
        vec3 glow = vec3(1.0, 0.17, 0.01);
        ${veil ? /* glsl */ `
        float a = (0.62 * pow(1.0 - vUv.y, 2.0) + 0.3 * pow(1.0 - vUv.y, 14.0)) * beat;
        vec3 c = glow;` : /* glsl */ `
        float d = abs(vUv.y * 2.0 - 1.0), core = 1.0 - smoothstep(0.12, 0.16, d);
        float a = max(core, 0.75 * pow(1.0 - d, 2.2) * beat);
        vec3 c = mix(glow, vec3(1.0, 0.62, 0.28), core);`}
        gl_FragColor = vec4(c, a * ends);
        #include <colorspace_fragment>
      }`,
  });
}

export class LapLine implements WorldPart {
  readonly object = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly road = light(false, this.time);
  private readonly veil = light(true, this.time);
  private at: number | null = null;

  constructor(private readonly ctx: WorldContext) { this.object.name = 'lap line'; }

  /** `s`: metres along the loop the usual way round, or null for no line at all. */
  put(s: number | null) {
    const { length } = this.ctx.route, off = s === null || this.at === null ? Infinity : Math.abs(((s - this.at) % length + length * 1.5) % length - length / 2);
    if (s === this.at || off < 1) return;
    for (const o of [...this.object.children]) { this.object.remove(o); (o as THREE.Mesh).geometry.dispose(); }
    this.at = s;
    if (s !== null) this.object.add(...this.lay(s));
  }

  private lay(s: number): THREE.Mesh[] {
    const ctx = { ...this.ctx, way: this.ctx.route }, p = ctx.route.at(s), right = ctx.roadHalfAt(s, -1), left = ctx.roadHalfAt(s, 1);
    const n = Math.max(2, Math.round((left + right) / STEP)), up: V3 = [0, 1, 0], none: V3 = [1, 1, 1], flat = new Buf(), veil = new Buf();
    /** Point i of n across the road, `f` metres on along it and `y` above it. */
    const at = (i: number, f: number, y: number): V3 => {
      const x = -left + ((left + right) * i) / n;
      return [p.x + p.dn * x + p.dx * f, footing(ctx, s + f, x * 0.999) + y, -(p.n - p.dx * x + p.dn * f)];
    };
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      for (const [f, g] of [[-1, 0], [0, 1]] as const) flat.poly([at(i, f * REACH, CLEAR), at(i + 1, f * REACH, CLEAR), at(i + 1, g * REACH, CLEAR), at(i, g * REACH, CLEAR)], up, [[a, (f + 1) / 2], [b, (f + 1) / 2], [b, (g + 1) / 2], [a, (g + 1) / 2]], none);
      veil.poly([at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, HIGH), at(i, 0, HIGH)], up, [[a, 0], [b, 0], [b, 1], [a, 1]], none);
    }
    return [new THREE.Mesh(flat.geometry(), this.road), new THREE.Mesh(veil.geometry(), this.veil)];
  }

  update(_camera: THREE.PerspectiveCamera, dt: number) { this.time.value += dt; }
}
