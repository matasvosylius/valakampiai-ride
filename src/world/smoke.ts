/** Black smoke from an old diesel whose driver floors it: puffs that leave the pipe, slow down in the air, swell, rise and thin out. One draw call for all of it. */
import * as THREE from 'three';

/** Puffs at most, seconds each of them lasts, and how many leave the pipes in a second at full throttle. */
const MOST = 320, LASTS = 3.4, RATE = 92;

export class Smoke {
  readonly object: THREE.Mesh;
  private p = new Float32Array(MOST * 3);
  private look = new Float32Array(MOST * 4);
  private puffs = Array.from({ length: MOST }, () => ({ age: Infinity, v: new THREE.Vector3(), size: 1, spin: 0, dark: 1, road: 0 }));
  private next = 0;
  private owed = 0;

  constructor(private random: () => number = Math.random) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aLook', new THREE.InstancedBufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = MOST;
    this.object = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'smoke', transparent: true, depthWrite: false,
      // `aLook`: size, how thick, how far it has turned, and a number that makes each one look different.
      vertexShader: 'attribute vec3 aAt; attribute vec4 aLook; varying vec2 vUv; varying vec2 vLook; void main() { vUv = position.xy; vLook = aLook.yw; float c = cos(aLook.z), s = sin(aLook.z); vec4 p = modelViewMatrix * vec4(aAt, 1.0); p.xy += mat2(c, s, -s, c) * position.xy * aLook.x; gl_Position = aLook.y > 0.0 ? projectionMatrix * p : vec4(2.0, 2.0, 2.0, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec2 vLook;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float d = length(vUv);
          if (d > 1.0) discard;
          vec2 q = vUv * 2.3 + vLook.y * 37.0;
          float n = 0.62 * cloud(q) + 0.38 * cloud(q * 2.4 + 9.0), a = vLook.x * smoothstep(1.0, 0.25, d + 0.75 * (0.5 - n));
          gl_FragColor = vec4(vec3(0.012 + 0.075 * n * n * (0.7 + 0.3 * vUv.y)), a);
          #include <colorspace_fragment>
        }`,
    }));
    this.object.name = 'smoke'; this.object.frustumCulled = false; this.object.renderOrder = 6; this.object.visible = false;
  }

  /** How many of them hang in the air. */
  get puffing() { return this.puffs.reduce((a, q) => a + (q.age < LASTS ? 1 : 0), 0); }

  /** For `dt` seconds, smoke leaves the `pipes` of a car that goes along `way` (a unit vector) at `v` m/s. `load`: 0 to 1, how hard it pulls. */
  blow(dt: number, pipes: readonly THREE.Vector3[], way: THREE.Vector3, v: number, load: number) {
    this.owed = Math.min(this.owed + dt * RATE * load, 20);
    const { random } = this;
    for (; this.owed >= 1; this.owed--) {
      const k = this.next, q = this.puffs[k]!, from = pipes[k % pipes.length]!, late = random() * dt;
      this.next = (k + 1) % MOST;
      // Somewhere along the way since the last picture, so that a fast car leaves a trail and no dots.
      q.age = late; q.road = from.y - 0.25; q.size = 0.8 + 0.45 * random(); q.spin = random() * 6.28; q.dark = (0.55 + 0.45 * random()) * (0.45 + 0.55 * load);
      q.v.copy(way).multiplyScalar(v * 0.32 - 2.2 - random()); q.v.x += (random() - 0.5) * 0.9; q.v.z += (random() - 0.5) * 0.9; q.v.y += 0.5 + 1.5 * random();
      this.p.set([from.x - way.x * v * late, from.y - way.y * v * late, from.z - way.z * v * late], k * 3);
      this.look[k * 4 + 3] = random();
    }
  }
  step(dt: number) {
    let any = false;
    const slows = Math.exp(-dt * 2.6);
    this.puffs.forEach((q, k) => {
      if (q.age >= LASTS) { this.look[k * 4 + 1] = 0; return; }
      any = true; q.age += dt; q.v.multiplyScalar(slows); q.v.y += dt * 1.15; q.v.x += dt * 0.35;
      this.p[k * 3]! += q.v.x * dt; this.p[k * 3 + 1]! += q.v.y * dt; this.p[k * 3 + 2]! += q.v.z * dt;
      const t = Math.min(1, q.age / LASTS);
      const wide = (this.look[k * 4] = q.size * (0.1 + 1.35 * (1 - Math.exp(-q.age * 1.25))));
      // It rolls along on the road: a puff that sank into it would show a hard edge there.
      this.p[k * 3 + 1] = Math.max(this.p[k * 3 + 1]!, q.road + wide * 0.66);
      this.look[k * 4 + 1] = q.dark * Math.min(1, q.age / 0.05) * (1 - t) ** 1.5; this.look[k * 4 + 2] = q.spin + q.age * (q.spin > 3 ? 0.5 : -0.5);
    });
    this.object.visible = any;
    if (any) for (const name of ['aAt', 'aLook']) this.object.geometry.getAttribute(name).needsUpdate = true;
  }
}
