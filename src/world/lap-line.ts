/** Where the lap begins and ends: a chequered line across the asphalt, as at a race, and a flag on each side that can be seen from afar. */
import * as THREE from 'three';
import { Buf, canvas, canvasTexture, hex, tube } from './buildings';
import { footing } from './footing';
import type { WorldContext, WorldPart } from './types';

type V3 = [number, number, number];

/** Metres: one square of the line, how high the poles are and how far from the asphalt, and the size of the cloth. */
const SQUARE = 0.42, POLE = 3.5, OUT = 1.1, CLOTH = [1.25, 0.84] as const;
const STEEL = hex('#c9cccd'), BLACK = '#17181a', WHITE = '#eceae4';

/** Black and white squares, `worn` by tyres where they lie on the road. */
function squares(across: number, down: number, size: number, worn: boolean): THREE.CanvasTexture {
  const [c, g] = canvas(across * size, down * size);
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) { g.fillStyle = (i + j) % 2 ? BLACK : WHITE; g.fillRect(i * size, j * size, size, size); }
  if (worn) {
    // Bits of asphalt look through. Always the same ones, so that the line doesn't change when it is laid anew.
    let q = 7;
    const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 2600; k++) { g.globalAlpha = 0.25 + 0.6 * r(); const w = 0.6 + 2.4 * r() * r(); g.fillRect(r() * c.width, r() * c.height, w, w); }
  }
  const t = canvasTexture(c, true);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export class LapLine implements WorldPart {
  readonly object = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly paint: THREE.Material;
  private readonly cloth: THREE.Material;
  private readonly pole: THREE.Material;
  private at: number | null = null;

  constructor(private readonly ctx: WorldContext) {
    this.object.name = 'lap line';
    this.paint = ctx.patch(new THREE.MeshStandardMaterial({ map: squares(8, 2, 64, true), roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), { key: 'lap-line' });
    this.pole = ctx.patch(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.4, vertexColors: true }), { key: 'lap-pole' });
    this.cloth = ctx.patch(new THREE.MeshStandardMaterial({ map: squares(6, 4, 32, false), roughness: 0.85, side: THREE.DoubleSide }), {
      key: 'lap-flag',
      extend: (s) => {
        s.uniforms.uTime = this.time;
        // The cloth hangs from the pole on its left edge, and the far end moves the most.
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          float loose = uv.x, wind = sin(uTime * 5.2 - loose * 6.5 + position.x) + 0.45 * sin(uTime * 8.7 - loose * 11.0 + uv.y * 1.7);
          transformed += normal * wind * 0.085 * loose;
          transformed.y -= 0.16 * loose * loose + 0.02 * wind * loose;`);
      },
    });
  }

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
    /** `x`: metres right of the centre line, `f`: metres on along the road. */
    const at = (x: number, f: number, y: number): V3 => [p.x + p.dn * x + p.dx * f, y, -(p.n - p.dx * x + p.dn * f)];
    const line = new Buf(), poles = new Buf(), cloth = new Buf(), n = Math.max(2, Math.round((left + right) / SQUARE)), up: V3 = [0, 1, 0], none = hex('#ffffff');
    const x = (i: number) => -left + ((left + right) * i) / n, road = (i: number, f: number) => at(x(i), f, footing(ctx, s + f, x(i) * 0.999) + 0.004);
    for (let i = 0; i < n; i++) line.poly([road(i, -SQUARE), road(i + 1, -SQUARE), road(i + 1, SQUARE), road(i, SQUARE)], up, [[i / 8, 0], [(i + 1) / 8, 0], [(i + 1) / 8, 1], [i / 8, 1]], none);
    for (const [edge, out] of [[right, 1], [-left, -1]] as const) {
      const foot = edge + out * OUT, y = footing(ctx, s, foot), [w, h] = CLOTH, U = 12, V = 4, face: V3 = [-p.dx, 0, p.dn];
      tube(poles, [at(foot, 0, y - 0.3), at(foot, 0, y + POLE)], [0.024, 0.017], 8, STEEL, true);
      for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) cloth.vert(at(foot + out * (0.02 + (w * i) / U), 0, y + POLE - 0.06 - h + (h * j) / V), face, i / U, j / V, none);
      const base = cloth.pos.length / 3 - (U + 1) * (V + 1);
      for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = base + i * (V + 1) + j, b = a + V + 1; cloth.idx.push(a, b, b + 1, a, b + 1, a + 1); }
    }
    return ([[line, this.paint], [poles, this.pole], [cloth, this.cloth]] as const).map(([b, m], i) => {
      const mesh = new THREE.Mesh(b.geometry(), m);
      mesh.castShadow = i > 0;
      mesh.receiveShadow = true;
      return mesh;
    });
  }

  update(_camera: THREE.PerspectiveCamera, dt: number) { this.time.value += dt; }
}
