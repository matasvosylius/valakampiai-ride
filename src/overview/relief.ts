/** The land as seen from the air. A scene of its own, drawn instead of the ride's, so it costs a ride nothing. */
import * as THREE from 'three';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { planHouses, type HousePlan } from '../world/buildings';
import type { WorldContext } from '../world/types';
import { numbers } from '../world/data';
import type { Heights } from '../world/heights';
import { WHOLE_SKY } from '../world/sky';
import { MAP } from '../maps';
import { address } from '../world/textures';
import { AIR, makeAir, type Air } from './air';
import { plantCrowns } from './crowns';

/** overview.json, written by tools/overview.py and tools/loop/overview.py. Positions are [east, north]. */
export interface OverviewMeta {
  half: number;
  /** Where the middle of the pictures and of the trees is, if not in the middle of the map. */
  at?: [number, number];
  /** Half the width of the finer picture of the ground. */
  ground: number;
  /** Trees stand up to this far from the middle. */
  woods: number;
  /** How big everything is beside Valakampiai: how far away the camera stands, and where the haze begins. */
  reach: number;
  /** Hills are drawn so many times steeper than they are. */
  stretch: number;
  /** Trees grow out of the painted ground between these two distances from the camera, where there are too many to draw them all. */
  grow?: [number, number];
  far: { half: number; step: number; low: number; scale: number };
  sun: [number, number];
  places: { name: string; at: [number, number]; kind: 'beach' | 'bridge' | 'village' }[];
  bridges: [number, number][][];
}
interface Files { meta: OverviewMeta; trees: ArrayBuffer; far: ArrayBuffer; ground: THREE.Texture; farPicture: THREE.Texture }

type RGB = [number, number, number];
type V3 = [number, number, number];

/** Everything that can be fetched before the ride's own world is ready. */
export async function fetchOverview(): Promise<Files> {
  const get = async (name: string) => {
    const r = await fetch(address(MAP.overview + name));
    if (!r.ok) throw new Error(`Could not load ${name} (${r.status})`);
    return r;
  };
  const picture = (name: string) => new THREE.TextureLoader().loadAsync(MAP.overview + name);
  const [meta, trees, far, ground, farPicture] = await Promise.all([
    get('overview.json').then((r) => r.json() as Promise<OverviewMeta>), numbers(`${MAP.overview}trees.bin`), get('far.bin').then((r) => r.arrayBuffer()),
    picture('ground.webp'), picture('far.webp'),
  ]);
  return { meta, trees, far, ground, farPicture };
}

const GROUND_VERTEX = /* glsl */ `
  ${AIR}
  varying vec3 vWorld;
  void main() { vec3 p = position; p.y = raise(p.y); vWorld = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;

export class Relief {
  readonly scene = new THREE.Scene();
  private readonly lines: Line2[];
  /** Takes the pictures of the trees again. They exist only on the graphics card, so this has to follow when that was lost. */
  redraw = () => {};
  private constructor(readonly air: Air, readonly meta: OverviewMeta, private readonly heightAt: (e: number, n: number) => number, ctx: WorldContext) {
    this.lines = this.drawRoute(ctx);
  }

  static async create(renderer: THREE.WebGLRenderer, ctx: WorldContext, heights: Heights, files: Files): Promise<Relief> {
    const { route } = ctx, { x, n } = route.data, mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
    const air = makeAir(ctx.sky, files.meta.sun, ctx.meta.river.level, new THREE.Vector2(mid(x), -mid(n)), new THREE.Vector2(files.meta.reach, files.meta.far.half));
    const relief = new Relief(air, files.meta, ctx.heightAt, ctx);
    for (const t of [files.ground, files.farPicture]) { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    const at = files.meta.at ?? [0, 0], pictures = { uAt: { value: new THREE.Vector2(...at) }, uGround: { value: files.ground }, uFar: { value: files.farPicture }, uHalf: { value: new THREE.Vector2(files.meta.ground, files.meta.far.half) } };
    const crowns = await plantCrowns(renderer, files.trees, files.meta.woods, (e, n) => (Math.max(Math.abs(e), Math.abs(n)) < files.meta.half ? ctx.heightAt(e, n) : farHeight(files, e, n)), air, files.meta.grow, at);
    relief.redraw = crowns.draw;
    relief.scene.add(sky(air), land(air, heights, pictures), beyond(air, files, pictures), houses(air, ctx, files.meta), crowns.group);
    if (ctx.meta.river.rings.length) relief.scene.add(water(air, ctx.meta.river.level, files.meta.far.half, pictures, at)); // ponds and brooks are painted
    relief.scene.onBeforeRender = (_renderer, _scene, camera) => crowns.near(camera.position);
    return relief;
  }

  /** Height on screen of a height above sea level. */
  raise(y: number): number { const s = this.air.uStretch.value; return s.y + (y - s.y) * s.x; }
  set stretch(k: number) { this.air.uStretch.value.x = k; for (const l of this.lines) this.setLine(l); }
  get stretch() { return this.air.uStretch.value.x; }
  /** A point on the ground in world space, `up` metres above it. */
  point(e: number, n: number, up = 0, out = new THREE.Vector3()) { return out.set(e, this.raise(this.heightAt(e, n)) + up, -n); }

  private drawRoute(ctx: WorldContext): Line2[] {
    const { route } = ctx, pts: number[] = [];
    for (let s = route.from; s <= route.to; s += 6) { const p = route.at(s); pts.push(p.x, p.z + 1, -p.n); }
    if (!route.open) pts.push(pts[0]!, pts[1]!, pts[2]!);
    // The line lies over the trees, or a road through a forest could not be followed from above.
    const make = (color: number, order: number, opacity: number) => {
      const geo = new LineGeometry();
      geo.setPositions(pts);
      const l = new Line2(geo, new LineMaterial({ color, linewidth: 1, depthTest: false, depthWrite: false, toneMapped: false, transparent: opacity < 1, opacity }));
      l.renderOrder = order; l.frustumCulled = false; l.userData.y = pts.slice();
      this.scene.add(l);
      return l;
    };
    return [make(0xffffff, 11, 1), make(0xff6a1f, 12, 1)];
  }
  private setLine(l: Line2) {
    const pts = (l.userData.y as number[]).slice();
    for (let i = 1; i < pts.length; i += 3) pts[i] = this.raise(pts[i]!);
    l.geometry.setPositions(pts);
  }
  /** Width of the drawn route in pixels of the window; 0 hides it. */
  setRoute(px: number) {
    const [casing, line] = this.lines as [Line2, Line2];
    casing.visible = line.visible = px > 0.3;
    (casing.material as LineMaterial).linewidth = px * 1.75; (line.material as LineMaterial).linewidth = px;
  }
}

function sky(air: Air): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: air,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `${AIR} ${WHOLE_SKY} varying vec3 vDir; void main() { vec3 d = normalize(vDir); gl_FragColor = vec4(show(d.y > 0.0 ? soft(wholeSky(d, 1.0)) : airColor(d)), 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

/** A square grid of heights as a mesh, `at` is its middle. Rows run from north to south. */
function gridMesh(count: number, half: number, height: (i: number, j: number) => number, material: THREE.Material, [e, n]: readonly [number, number] = [0, 0]): THREE.Mesh {
  const pos = new Float32Array(count * count * 3), idx = new Uint32Array((count - 1) * (count - 1) * 6), step = (2 * half) / (count - 1);
  for (let j = 0, k = 0; j < count; j++) for (let i = 0; i < count; i++) { pos[k++] = i * step - half + e; pos[k++] = height(i, j); pos[k++] = j * step - half - n; }
  for (let j = 0, k = 0; j < count - 1; j++) for (let i = 0; i < count - 1; i++) { const a = j * count + i, b = a + 1, c = a + count, d = c + 1; idx.set([a, c, b, b, c, d], k); k += 6; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

type Pictures = Record<'uAt' | 'uGround' | 'uFar' | 'uHalf', THREE.IUniform>;
const PICTURES = /* glsl */ `
  uniform sampler2D uGround, uFar; uniform vec2 uHalf, uAt;
  vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
  /** The painted ground, melting into the rough picture of the land beyond. */
  vec3 painted(vec2 xz) {
    vec2 q = vec2(xz.x, -xz.y) - uAt;
    vec3 far = linear(texture2D(uFar, q / (2.0 * uHalf.y) + 0.5).rgb);
    float edge = max(abs(q.x), abs(q.y)) + 60.0 * sin(q.x * 0.013 + q.y * 0.021) * sin(q.y * 0.017 - q.x * 0.008);
    return mix(linear(texture2D(uGround, q / (2.0 * uHalf.x) + 0.5).rgb), far, smoothstep(uHalf.x - 260.0, uHalf.x - 70.0, edge));
  }`;

function land(air: Air, h: Heights, pictures: Pictures): THREE.Mesh {
  const q = h.grid > 2048 ? 4 : 2, count = (h.grid - 1) / q + 1; // a large map has to do with fewer points
  return gridMesh(count, h.half, (i, j) => h.at(i * q, j * q), new THREE.ShaderMaterial({
    uniforms: { ...air, ...pictures }, vertexShader: GROUND_VERTEX,
    fragmentShader: /* glsl */ `${AIR} ${PICTURES} varying vec3 vWorld;
      void main() { gl_FragColor = vec4(show(hazed(painted(vWorld.xz), vWorld)), 1.0); }`,
  }));
}

function beyond(air: Air, files: Files, pictures: Pictures): THREE.Mesh {
  const { half, step, low, scale } = files.meta.far, raw = new Uint16Array(files.far), count = (2 * half) / step + 1;
  return gridMesh(count, half, (i, j) => low + raw[j * count + i]! * scale, new THREE.ShaderMaterial({
    uniforms: { ...air, ...pictures }, vertexShader: GROUND_VERTEX,
    fragmentShader: /* glsl */ `${AIR} ${PICTURES} varying vec3 vWorld;
      void main() { gl_FragColor = vec4(show(hazed(painted(vWorld.xz), vWorld)), 1.0); }`,
  }), files.meta.at);
}

/** Height of the land beyond the mapped square. */
function farHeight(files: Files, e: number, n: number): number {
  const { half, step, low, scale } = files.meta.far, raw = new Uint16Array(files.far), count = (2 * half) / step + 1, [e0, n0] = files.meta.at ?? [0, 0], u = (e - e0 + half) / step, v = (half - n + n0) / step, i = Math.floor(u), j = Math.floor(v), at = (k: number, l: number) => raw[l * count + k]! * scale + low;
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u - i), THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
}

function water(air: Air, level: number, half: number, pictures: Pictures, [e, n]: readonly [number, number]): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(2 * half, 2 * half).rotateX(-Math.PI / 2).translate(e, level, -n);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { ...air, ...pictures }, vertexShader: GROUND_VERTEX,
    fragmentShader: /* glsl */ `${AIR} ${WHOLE_SKY} ${PICTURES} varying vec3 vWorld;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float wave(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 bed = painted(vWorld.xz), ray = normalize(vWorld - cameraPosition);
        float far = distance(vWorld, cameraPosition), calm = 1.0 - smoothstep(500.0, 2600.0, far);
        vec2 q = vWorld.xz; float drift = wave(q * 0.02 + 3.0) * 0.6 + wave(q * vec2(0.055, 0.07)) * 0.4;
        vec3 n = normalize(vec3((wave(q * 0.34) + 0.5 * wave(q * 0.9) - 0.75) * 0.10 * calm, 1.0, (wave(q * 0.34 + 17.0) + 0.5 * wave(q * 0.9 + 9.0) - 0.75) * 0.10 * calm));
        vec3 back = reflect(ray, n); float k = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(-ray, n)), 5.0);
        vec3 above = soft(wholeSky(normalize(vec3(back.x, abs(back.y), back.z)), 4.0));
        vec3 deep = bed * mix(vec3(0.62, 0.86, 0.92), vec3(0.80, 1.05, 1.06), drift) * 0.85;
        vec3 c = deep + above * (k + 0.10) + SUNLIGHT * pow(max(0.0, dot(back, uSun)), 90.0) * 0.8 * smoothstep(0.03, 0.12, bed.g);
        gl_FragColor = vec4(show(hazed(c, vWorld)), 1.0);
      }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Plain houses with the same outlines, roofs and colours as those beside the road, and the two kinds of bridge. */
function houses(air: Air, ctx: WorldContext, meta: OverviewMeta): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], foot: number[] = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();
  /** A flat shape facing `out`. y is measured from the foot, so that stretching the hills does not stretch the houses. */
  const face = (pts: V3[], out: V3, c: RGB, y0: number) => {
    A.set(pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1], pts[1]![2] - pts[0]![2]); B.set(pts[2]![0] - pts[0]![0], pts[2]![1] - pts[0]![1], pts[2]![2] - pts[0]![2]);
    N.crossVectors(A, B).normalize();
    if (N.x * out[0] + N.y * out[1] + N.z * out[2] < 0) N.negate();
    for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0]!, pts[i]!, pts[i + 1]!]) { pos.push(...p); nor.push(N.x, N.y, N.z); col.push(...c); foot.push(y0); }
  };
  // Tiles and slates carry their colour in the picture on them; sheet metal and thatch are painted as they are.
  const tiles: Record<string, THREE.Color> = { clay: new THREE.Color('#96523a'), slate: new THREE.Color('#686664') }, plain = new THREE.Color('#ffffff');
  for (const h of planHouses(ctx)) {
    const y0 = h.ground.low, wall = h.top - y0, base = tiles[h.cover] ?? plain, roof: RGB = [h.roofCol[0] * base.r, h.roofCol[1] * base.g, h.roofCol[2] * base.b];
    h.p.forEach((a, i) => {
      const b = h.p[(i + 1) % h.p.length]!;
      face([[a[0], -0.5, -a[1]], [b[0], -0.5, -b[1]], [b[0], wall, -b[1]], [a[0], wall, -a[1]]], [b[1] - a[1], 0, b[0] - a[0]], h.wallCol, y0);
    });
    const lid = (y: number, c: RGB) => {
      const flat = h.p.map((q) => new THREE.Vector2(q[0], q[1]));
      for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) face(t.map((k): V3 => [flat[k]!.x, y, -flat[k]!.y]), [0, 1, 0], c, y0);
    };
    if (h.roof === 'flat' || h.roof === 'slab') lid(wall + 0.3, h.roof === 'flat' ? [0.24, 0.24, 0.24] : roof);
    else { lid(wall, roof); for (const r of h.parts.length ? h.parts : [h.R]) pitched(face, h, r, wall, roof, y0); }
  }
  /** A deck between two points with a kerb of light concrete along each side. */
  const deck = (a: [number, number], b: [number, number], half: number, za: number, zb: number, thick: number, rim = 3) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), sx = (b[1] - a[1]) / l, sn = -(b[0] - a[0]) / l, y0 = Math.min(za, zb);
    const at = (p: [number, number], w: number, y: number): V3 => [p[0] + sx * w, y - y0, -(p[1] + sn * w)];
    for (const [w0, w1, c] of [[-half, -half + rim, [0.40, 0.39, 0.36]], [-half + rim, half - rim, [0.17, 0.17, 0.17]], [half - rim, half, [0.40, 0.39, 0.36]]] as [number, number, RGB][]) face([at(a, w0, za), at(b, w0, zb), at(b, w1, zb), at(a, w1, za)], [0, 1, 0], c, y0);
    for (const w of [-half, half]) face([at(a, w, za), at(b, w, zb), at(b, w, zb - thick), at(a, w, za - thick)], [sx * w, 0, -sn * w], [0.36, 0.35, 0.33], y0);
  };
  const b = ctx.paving.info.bridge, a: [number, number] = b ? [b.a[0] + b.dir[1] * b.shift, b.a[1] - b.dir[0] * b.shift] : [0, 0];
  if (b) deck([a[0] - b.dir[0] * 4, a[1] - b.dir[1] * 4], [a[0] + b.dir[0] * (b.len + 4), a[1] + b.dir[1] * (b.len + 4)], 10.3, b.top + 0.1, b.top + 0.1, 1.4);
  for (const { p, wide } of ctx.meta.decks ?? []) { const [e0, n0, z0] = p[0]!, [e1, n1, z1] = p.at(-1)!; deck([e0, n0], [e1, n1], wide / 2, z0 + 0.3, z1 + 0.3, 1.2, 1); }
  const spans = meta.bridges.map((q) => [q[0]!, q.at(-1)!] as const).sort((p, q) => p[0][0] - q[0][0]);
  if (spans.length) {
    const from = spans[0]![0], to = spans.at(-1)![1], z0 = ctx.heightAt(...from), z1 = ctx.heightAt(...to), l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (const [p, q] of spans) { const z = (c: [number, number]) => z0 + (z1 - z0) * (Math.hypot(c[0] - from[0], c[1] - from[1]) / l) + 0.6; deck(p, q, 12.5, z(p), z(q), 2.4); }
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aFoot', foot, 1]] as const) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: air, vertexColors: true,
    vertexShader: /* glsl */ `${AIR} attribute float aFoot; varying vec3 vWorld, vN, vC;
      void main() { vWorld = position + vec3(0.0, raise(aFoot), 0.0); vN = normal; vC = color; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
    fragmentShader: /* glsl */ `${AIR} varying vec3 vWorld, vN, vC;
      void main() { vec3 n = normalize(vN); vec3 light = SUNLIGHT * max(0.0, dot(n, uSun)) * 1.15 + SKYLIGHT * (0.55 + 0.45 * n.y); gl_FragColor = vec4(show(hazed(min(vC, vec3(0.75)) * light, vWorld)), 1.0); }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Two slopes to a ridge along the longer side; hipped roofs lean in at the ends too. */
function pitched(face: (pts: V3[], out: V3, c: RGB, y0: number) => void, h: HousePlan, r: { cx: number; cy: number; ax: number; ay: number; la: number; lb: number }, wall: number, roof: RGB, y0: number) {
  const la = r.la + h.over, lb = r.lb + h.over, drop = h.over * h.pitch, rise = r.lb * h.pitch, hip = h.roof === 'gable' ? 0 : h.roof === 'halfhip' ? lb * 0.4 : Math.min(la * 0.96, lb);
  const at = (u: number, v: number, y: number): V3 => [r.cx + r.ax * u - r.ay * v, y, -(r.cy + r.ay * u + r.ax * v)], low = wall - drop, high = wall + rise, ridge = la - hip;
  for (const s of [-1, 1]) {
    face([at(-la, s * lb, low), at(la, s * lb, low), at(ridge, 0, high), at(-ridge, 0, high)], [-r.ay * s, 0.5, -r.ax * s], roof, y0);
    face([at(s * la, -lb, low), at(s * la, lb, low), at(s * ridge, 0, high)], [r.ax * s, 0.2, -r.ay * s], hip ? roof : h.wallCol, y0);
  }
}
