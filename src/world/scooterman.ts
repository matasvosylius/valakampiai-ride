/**
 * How the man on the electric scooter looks: a white vest, a gold chain, a grass trimmer on a strap across his back and a small speaker at the handlebar. Made up, like the two lads by the flats, and built
 * from the same figure (party.ts). Where he is and how fast is decided in ride/scooter.ts.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Scooter } from '../ride/scooter';
import { BPM } from '../sound/polka';
import { footing } from './footing';
import { collar, Figure, pulled, sewn, speaker, surface, type Looks, type Pose } from './party';
import { F, PI, V, clamp, ease, lerp, smooth, type V3 } from './skeleton';
import type { WorldContext } from './types';

export const MOWER: Looks = { muscle: 0.45, skin: '#cb9471', hair: '#6b4526', beard: 0, crop: 0.013, wears: 'shorts', cloth: '#23385e', stripe: '#e9e8e2', shoes: '#e4e2db', glasses: '#2a1a10', size: 1.0, vest: '#f4f3ee', moustache: true };

const q0 = new THREE.Quaternion(), m0 = new THREE.Matrix4();
/** One colour for all of a shape, so that many of them can be one mesh. */
const paint = (g: THREE.BufferGeometry, c: string) => {
  const flat = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), n = flat.getAttribute('position').count;
  flat.deleteAttribute('uv'); flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => col.toArray()[i % 3]!), 3)); return flat;
};
/** A round bar from one place to another. */
const rod = (a: V3, b: V3, r: number, c: string, r1 = r, sides = 12) => paint(new THREE.CylinderGeometry(r1, r, a.distanceTo(b), sides).applyMatrix4(m0.compose(a.clone().add(b).multiplyScalar(0.5), q0.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1))), c);
const block = (at: V3, w: number, h: number, d: number, c: string, r = 0.008) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(at.x, at.y, at.z), c);
const hose = (points: V3[], r: number, c: string, segs = 24) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segs, r, 7), c);

/** Goes from inside of him outwards in this direction until it is just off his skin or his vest. */
const outside = (f: ReturnType<typeof surface>, from: V3, d: V3, off: number) => { const p = from.clone(); for (let k = 0; k < 90; k++) { const v = f(p.x, p.y, p.z); if (v > off) break; p.addScaledVector(d, Math.max(0.0015, (off - v) * 0.6)); } return p; };
const calmed = (line: V3[], times: number, k = 0.5) => { for (let t = 0; t < times; t++) line = line.map((p, i) => p.clone().lerp(line[(i + 1) % line.length]!.clone().add(line[(i + line.length - 1) % line.length]!).multiplyScalar(0.5), k)); return line; };
const bones = (p: V3) => (p.y > 1.5 && Math.abs(p.x) < 0.1 ? collar(p) : pulled(p));

/** The chain round his neck, link after link, as it lies on the vest and on the skin. */
export function chain(lad: Looks): THREE.BufferGeometry {
  const f = surface(lad), N = 72, mid = V(0, 1.5, 0.005);
  let line = Array.from({ length: N }, (_, i) => { const a = (i / N) * 2 * PI, c = Math.cos(a), e = 0.33 - 0.66 * c - 0.46 * c * c; return outside(f, mid, V(Math.sin(a) * Math.cos(e), Math.sin(e), -c * Math.cos(e)), 0.0085); });
  line = calmed(line, 3).map((p) => { const v = f(p.x, p.y, p.z); return v < 0.008 ? outside(f, p, p.clone().sub(mid).normalize(), 0.0085) : p; });
  const links = line.map((p, i) => { const along = line[(i + 1) % N]!.clone().sub(line[(i + N - 1) % N]!).normalize(), g = new THREE.TorusGeometry(0.0062, 0.0024, 6, 10).scale(1.25, 1, 1), out = p.clone().sub(mid).normalize(), x = along, z = (i % 2 ? out : out.clone().cross(along)).addScaledVector(x, 0); z.addScaledVector(x, -z.dot(x)).normalize(); return g.applyMatrix4(m0.makeBasis(x, z.clone().cross(x), z).setPosition(p)); });
  const front = line[0]!, disc = new THREE.CylinderGeometry(0.0135, 0.0135, 0.0035, 20).rotateX(PI / 2).translate(front.x, front.y - 0.02, front.z - 0.004), g = mergeGeometries([...links, disc].map((q) => { const n = q.toNonIndexed(); n.deleteAttribute('uv'); return n; }));
  const p = [...g.getAttribute('position').array], n = [...g.getAttribute('normal').array], gold = new THREE.Color('#ffc34d');
  return sewn([{ mesh: { p, n, i: p.filter((_, k) => k % 3 === 0).map((_, k) => k) }, bones, tint: () => gold }]);
}

/** The strap of the trimmer: over the left shoulder, across the chest and the back to the right hip. */
export function sling(lad: Looks): THREE.BufferGeometry {
  const f = surface(lad), N = 64, mid = V(0.03, 1.27, 0), up = V(-0.5, 0.87, 0).normalize();
  let line = Array.from({ length: N }, (_, i) => { const a = (i / N) * 2 * PI; return outside(f, mid, up.clone().multiplyScalar(Math.cos(a)).add(V(0, 0, -Math.sin(a))), 0.004); });
  line = calmed(line, 2).map((p) => { const v = f(p.x, p.y, p.z); return v < 0.003 ? outside(f, p, p.clone().sub(mid).normalize(), 0.004) : p; });
  const p: number[] = [], n: number[] = [], i: number[] = [], e = 0.01;
  let out = line.map((q) => V(f(q.x + e, q.y, q.z) - f(q.x - e, q.y, q.z), f(q.x, q.y + e, q.z) - f(q.x, q.y - e, q.z), f(q.x, q.y, q.z + e) - f(q.x, q.y, q.z - e)).normalize()); out = calmed(out, 6, 0.6).map((q) => q.normalize());
  line.forEach((q, k) => {
    const along = line[(k + 1) % N]!.clone().sub(line[(k + N - 1) % N]!).normalize(), wide = along.clone().cross(out[k]!).normalize().multiplyScalar(lerp(0.021, 0.028, smooth(1.38, 1.5, q.y)));
    for (const s of [-1, 1]) { p.push(...q.clone().addScaledVector(wide, s).addScaledVector(out[k]!, 0.003).toArray()); n.push(...out[k]!.toArray()); }
    const a = k * 2, b = ((k + 1) % N) * 2; i.push(a, a + 1, b, a + 1, b + 1, b);
  });
  const black = new THREE.Color('#202225');
  return sewn([{ mesh: { p, i, n }, bones, tint: () => black }]);
}

/** What is printed on the trimmer and on the scooter. */
function label(text: string, ink: string, ground: string, wide: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 64 * wide; c.height = 64; const g = c.getContext('2d')!;
  g.fillStyle = ground; g.fillRect(0, 0, c.width, 64); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 50px "Arial Black", Arial, sans-serif'; g.fillText(text, c.width / 2, 35, c.width - 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Where the trimmer lies on his back: the engine behind the right hip, the head with its line above the left shoulder. */
const LOW = F(-0.235, 0.94, 0.27), HIGH = F(-0.215, 2.06, -0.42);
function trimmer(): { shape: THREE.BufferGeometry; signs: THREE.BufferGeometry; hood: THREE.BufferGeometry } {
  const way = HIGH.clone().sub(LOW), long = way.length(), list: THREE.BufferGeometry[] = [], ORANGE = '#f0610f', GREY = '#dcdcd6', BLACK = '#1b1c1e';
  const at = (x: number, y: number, z: number) => V(x, y, z), add = (...g: THREE.BufferGeometry[]) => list.push(...g);
  // Along +y, from the engine at 0 to the head.
  add(rod(at(0, 0.1, 0), at(0, long - 0.05, 0), 0.0135, '#b9bec1'), rod(at(0, 0.17, 0), at(0, 0.47, 0), 0.0205, BLACK), block(at(0.0, 0.3, -0.03), 0.026, 0.1, 0.03, BLACK), rod(at(0, 0.12, 0), at(0, 0.18, 0), 0.03, BLACK, 0.021));
  // The engine: an orange hood over a pale housing, the starter, the tank below, the muffler with its guard.
  add(block(at(0, -0.02, -0.02), 0.15, 0.18, 0.14, GREY, 0.045), block(at(0, 0.03, 0.05), 0.16, 0.14, 0.13, ORANGE, 0.045), block(at(0, -0.075, 0.055), 0.13, 0.09, 0.1, BLACK, 0.02), block(at(0.078, 0.01, 0.0), 0.03, 0.1, 0.1, BLACK, 0.012), block(at(-0.055, -0.1, 0.03), 0.09, 0.07, 0.11, '#e8e6dc', 0.025));
  for (let k = 0; k < 5; k++) add(block(at(0, -0.105 + k * 0.014, 0.1055), 0.1, 0.005, 0.004, '#3b3d40', 0.001));
  add(rod(at(-0.03, -0.105, 0.09), at(-0.03, -0.105, 0.105), 0.022, BLACK), rod(at(0.06, 0.07, 0.07), at(0.1, 0.085, 0.075), 0.009, BLACK));
  // A round handle, the gear head, its guard and the spool with two ends of line.
  add(paint(new THREE.TorusGeometry(0.085, 0.0115, 8, 26, PI * 1.5).rotateZ(-PI * 0.25).rotateY(PI / 2).translate(0, 0.62, -0.085), BLACK), block(at(0, 0.62, 0), 0.045, 0.045, 0.05, BLACK));
  const L = long - 0.05;
  add(hose([at(0, L - 0.06, 0), at(0, L + 0.03, 0), at(0, L + 0.07, -0.035)], 0.014, '#9ba0a3', 10), block(at(0, L + 0.075, -0.045), 0.05, 0.055, 0.07, '#8b9093', 0.015), rod(at(0, L + 0.075, -0.075), at(0, L + 0.055, -0.135), 0.045, BLACK, 0.05, 20), rod(at(0, L + 0.055, -0.135), at(0, L + 0.05, -0.15), 0.03, ORANGE, 0.03, 16));
  add(paint(new THREE.CylinderGeometry(0.2, 0.215, 0.05, 22, 1, true, PI * 0.62, PI * 0.76).rotateX(PI / 2 - 0.3).translate(0, L + 0.03, -0.1), BLACK), paint(new THREE.CircleGeometry(0.2, 22, PI * 0.88 + PI, PI * 0.76).rotateX(-0.3).translate(0, L + 0.03, -0.08), '#26282b'), paint(new THREE.CircleGeometry(0.2, 22, PI * 0.88 + PI, PI * 0.76).rotateX(-0.3).rotateY(0).scale(1, 1, 1).translate(0, L + 0.028, -0.082), '#26282b'));
  for (const k of [-1, 1]) add(hose([at(0.045 * k, L + 0.055, -0.13), at(0.12 * k, L + 0.05, -0.14), at(0.19 * k, L + 0.02, -0.16)], 0.0014, '#ef7a1a', 8));
  const x = V(0, 0, 1).cross(way).normalize().multiplyScalar(-1), y = way.clone().normalize(), z = x.clone().cross(y), by = new THREE.Matrix4().makeBasis(x, y, z).setPosition(LOW);
  // Its name on the hood and along the shaft, to be read from behind.
  const name = (w: number, h: number, p: V3, turn = 0) => new THREE.PlaneGeometry(w, h).rotateZ(turn).translate(p.x, p.y, p.z);
  const signs = name(0.15, 0.021, at(0, 0.82, 0.0145), PI / 2).applyMatrix4(by);
  return { shape: mergeGeometries(list).applyMatrix4(by), signs, hood: name(0.118, 0.034, at(0, 0.036, 0.1158)).applyMatrix4(by) };
}

/** How high the board of the scooter is, where its wheels and its grips are. */
export const DECK = 0.158, WHEEL = 0.127, FRONT = F(0.56, WHEEL), BACK = F(-0.47, WHEEL), GRIP = F(0.375, 1.165, 0.225);
function machine() {
  const list: THREE.BufferGeometry[] = [], BLACK = '#1d1e21', DARK = '#2c2e32', RED = '#c3271f', add = (...g: THREE.BufferGeometry[]) => list.push(...g), head = F(0.395, 1.15), low = F(0.5, 0.33);
  add(block(F(0.02, DECK - 0.035), 0.172, 0.062, 0.62, BLACK, 0.02), block(F(0.02, DECK - 0.002), 0.15, 0.006, 0.55, '#3a3c40', 0.002), block(F(0.02, DECK - 0.035, 0.0865), 0.003, 0.012, 0.5, RED, 0.001), block(F(0.02, DECK - 0.035, -0.0865), 0.003, 0.012, 0.5, RED, 0.001));
  for (let k = 0; k < 9; k++) add(block(F(-0.22 + k * 0.06, DECK + 0.0015), 0.13, 0.002, 0.012, '#26282b', 0.0005));
  add(hose([F(0.3, DECK - 0.03), F(0.41, 0.17), F(0.475, 0.27), low], 0.027, BLACK, 14), rod(low, head, 0.0235, DARK), block(low.clone().add(F(0, 0.05)), 0.06, 0.05, 0.07, BLACK, 0.015), block(F(0.505, 0.395), 0.052, 0.02, 0.055, RED, 0.006));
  for (const k of [-1, 1]) add(rod(F(0.5, 0.31, 0.02 * k), F(0.555, 0.2, 0.052 * k), 0.013, DARK), rod(F(0.555, 0.2, 0.052 * k), F(0.56, WHEEL, 0.052 * k), 0.012, DARK), rod(F(-0.28, DECK - 0.04, 0.052 * k), F(-0.47, WHEEL, 0.052 * k), 0.014, DARK), rod(F(0.56, WHEEL, 0.045 * k), F(0.56, WHEEL, 0.062 * k), 0.018, '#8d9194'), rod(F(-0.47, WHEEL, 0.045 * k), F(-0.47, WHEEL, 0.062 * k), 0.018, '#8d9194'));
  // The handlebar with its grips, levers, display, lamp and cables.
  add(rod(F(0.385, 1.165, -0.27), F(0.385, 1.165, 0.27), 0.0145, DARK), block(F(0.392, 1.17), 0.06, 0.05, 0.075, BLACK, 0.018), block(F(0.365, 1.198), 0.055, 0.008, 0.08, '#0c0e11', 0.003));
  for (const k of [-1, 1]) add(rod(F(0.385, 1.165, 0.17 * k), F(0.385, 1.165, 0.285 * k), 0.0185, '#151618'), rod(F(0.385, 1.165, 0.285 * k), F(0.385, 1.165, 0.292 * k), 0.021, RED), hose([F(0.395, 1.155, 0.13 * k), F(0.435, 1.14, 0.16 * k), F(0.44, 1.13, 0.235 * k)], 0.0055, '#8d9194', 8), hose([F(0.4, 1.155, 0.12 * k), F(0.5, 1.13, 0.06 * k), F(0.49, 1.0, 0.03 * k), F(0.46, 0.7, 0.026 * k), F(0.52, 0.34, 0.03 * k)], 0.0032, k > 0 ? BLACK : RED, 20));
  // Mudguards.
  const guard = (at: V3, from: number, long: number) => { const g = new THREE.CylinderGeometry(0.145, 0.145, 0.072, 18, 1, true, from, long).rotateZ(PI / 2).translate(at.x, at.y, at.z), h = new THREE.CylinderGeometry(0.142, 0.142, 0.072, 18, 1, true, from, long).rotateZ(PI / 2).translate(at.x, at.y, at.z); const i = h.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } const nor = h.getAttribute('normal'); for (let k = 0; k < nor.count; k++) nor.setXYZ(k, -nor.getX(k), -nor.getY(k), -nor.getZ(k)); return [paint(g, BLACK), paint(h, BLACK)]; };
  add(...guard(FRONT, PI * 0.05, PI * 0.72), ...guard(BACK, PI * 0.3, PI * 0.72), rod(F(-0.08, DECK - 0.06, -0.07), F(-0.17, 0.06, -0.1), 0.007, '#8d9194'));
  const lamp = paint(new THREE.SphereGeometry(0.023, 14, 10).scale(1, 1, 0.6).translate(0, 1.115, -0.438), '#ffffff'), tail = block(F(-0.598, 0.214), 0.05, 0.026, 0.02, '#ffffff', 0.005);
  add(rod(F(0.4, 1.115), F(0.432, 1.115), 0.024, BLACK, 0.026));
  const tyre = mergeGeometries([paint(new THREE.TorusGeometry(WHEEL - 0.026, 0.026, 10, 30).rotateY(PI / 2), '#17181a'), rod(V(-0.022, 0, 0), V(0.022, 0, 0), 0.062, '#2b2d30', 0.062, 22), ...Array.from({ length: 5 }, (_, k) => block(V(0, 0.077, 0), 0.03, 0.05, 0.016, '#7c8083', 0.004).applyMatrix4(new THREE.Matrix4().makeRotationX((k / 5) * 2 * PI)))]);
  return { body: mergeGeometries(list), lamp, tail, tyre };
}

/** How he stands on it: the left foot in front, the knees a little bent, both hands on the grips. `beat` counts the music, `sway` leans him into a turn, `bump` is the road under him. */
export function rides(beat: number, gaze: number, sway: number, bump: number): Pose {
  const on = Math.exp(-(((beat % 1) + 1) % 1) * 3), look = clamp(gaze, -1.3, 1.3), wrist = (k: number) => F(0.32, 1.188, 0.222 * k);
  return {
    hips: F(-0.105, 1.062 - 0.016 * on + bump, 0.02 * sway), turn: 0.12, lean: 0.05 * sway, stoop: 0.1, chest: [-0.04 - 0.02 * on, -0.05 + look * 0.18, 0.06 * sway], head: [-0.02 - 0.13 * on, look * 0.85],
    hands: [F(0.3, 1.1, 0.22), F(0.3, 1.1, -0.22)], ground: [wrist(1), wrist(-1)], planted: 1, elbows: [F(-0.45, -0.55, 0.75), F(-0.45, -0.55, -0.75)],
    feet: [F(-0.16, DECK + 0.094, 0.032), F(0.13, DECK + 0.094, -0.034)], toes: [0, 0], holds: 0,
  };
}

/** Drawn up to this far from the picture, metres. */
const SEEN = 320;

export class ScooterMan {
  readonly object = new THREE.Group();
  /** Beats of his music since it began, and where the speaker is. */
  beat = 0;
  readonly at = V(0, 0, 0);
  get route() { return this.ctx.route; }
  readonly figure: Figure;
  private whole = new THREE.Group();
  private wheels: THREE.Object3D[];
  private box: ReturnType<typeof speaker>;
  private t = 0;
  private sway = 0;

  constructor(private ctx: WorldContext, readonly man: Scooter, fine = true) {
    const mat = (o: THREE.MeshStandardMaterialParameters, key: string) => ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { key }), skin = mat({ roughness: 0.62 }, 'party skin'), gloss = ctx.patch(new THREE.MeshPhysicalMaterial({ color: '#101114', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }), { key: 'party shades' });
    const hard = mat({ roughness: 0.5, metalness: 0.15 }, 'scooter'), web = mat({ roughness: 0.85, side: THREE.DoubleSide }, 'scooter web'), gold = mat({ metalness: 1, roughness: 0.24 }, 'gold'), mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    this.figure = new Figure(MOWER, fine ? 0.012 : 0.0185, skin, gloss, null);
    this.figure.dress(chain(MOWER), gold); this.figure.dress(sling(MOWER), web);
    // The trimmer hangs on his back and goes where the chest goes.
    const tool = trimmer(), back = new THREE.Group(); back.position.copy(F(0, 1.24)).negate(); this.figure.bones.chest.add(back); mesh(tool.shape, web, back);
    for (const [g, ground] of [[tool.signs, '#1b1c1e'], [tool.hood, '#f0610f']] as const) { const print = label('STIHL', '#ffffff', ground, ground === '#1b1c1e' ? 5 : 4); if (print) mesh(g, ctx.patch(new THREE.MeshStandardMaterial({ map: print, roughness: 0.55 }), { key: 'trimmer print' }), back); }
    const own = machine(); mesh(own.body, hard, this.whole);
    mesh(own.lamp, ctx.patch(new THREE.MeshStandardMaterial({ color: '#dfe6ea', emissive: '#f4f8ff', emissiveIntensity: 2.2 }), { key: 'scooter lamp' }), this.whole); mesh(own.tail, ctx.patch(new THREE.MeshStandardMaterial({ color: '#5a0d0a', emissive: '#ff2a1a', emissiveIntensity: 1.6 }), { key: 'scooter tail' }), this.whole);
    this.wheels = [FRONT, BACK].map((p) => { const o = mesh(own.tyre, hard, this.whole); o.position.copy(p); return o; });
    this.box = speaker(ctx, '#ff8a2a'); this.box.object.scale.setScalar(0.66); this.box.object.rotation.y = PI / 2; this.box.object.position.copy(F(0.505, 0.99)); this.whole.add(this.box.object);
    this.whole.add(this.figure.object); this.object.add(this.whole); this.object.visible = false;
    this.figure.strike(rides(0, 0, 0, 0));
  }

  /** `eye`: where the picture is taken from. */
  drive(eye: V3, dt: number) {
    const { ctx, man } = this, { route, way } = ctx;
    this.beat = man.here ? this.beat + (dt * BPM) / 60 : 0; this.t += dt;
    const p = route.at(man.s), e = p.x + p.dn * man.x, n = p.n - p.dx * man.x;
    this.object.visible = man.here && Math.hypot(eye.x - e, eye.z + n) < SEEN;
    if (!this.object.visible) { this.at.set(e, p.z + 1, -n); return; }
    const back = way !== route, ground = (s: number) => footing(ctx, back ? route.length - s : s, back ? -man.x : man.x), fore = ground(man.s + man.dir * 0.56), aft = ground(man.s - man.dir * 0.47);
    this.sway = ease(this.sway, clamp(man.drift * 0.16, -0.24, 0.24), dt * 5);
    this.object.position.set(e, (fore * 0.47 + aft * 0.56) / 1.03, -n); this.object.rotation.set(Math.atan2(fore - aft, 1.03), Math.atan2(-p.dx, p.dn) - (man.dir > 0 ? 0 : PI) - Math.atan2(man.drift, Math.max(man.v, 2)), 0, 'YXZ');
    this.whole.rotation.z = -this.sway;
    for (const w of this.wheels) w.rotation.x -= (man.v * dt) / WHEEL;
    const shake = 0.004 * Math.sin(this.t * 31) * Math.sin(this.t * 7.3) * Math.min(1, man.v / 10), bass = Math.exp(-(this.beat % 1) * 3.4);
    this.figure.strike(rides(this.beat, man.gaze, this.sway * 4, shake));
    this.box.light.emissiveIntensity = 0.5 + 3.2 * bass; for (const q of this.box.ends) q.o.position.z = q.z + q.k * 0.004 * bass;
    this.object.updateMatrixWorld(true); this.box.object.getWorldPosition(this.at);
  }
}
