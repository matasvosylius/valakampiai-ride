/**
 * Phones give a page far less memory than a laptop does, and close it without a word when it takes more. So with the low set of pictures the
 * world is made one part at a time, each part goes to the graphics card as soon as it is there, and the page lets go of its own copy. With the
 * medium set it lets go of each shape once that has been drawn for the first time: whatever nobody comes past never goes to the card.
 * The price: once the card is lost, that world can't be drawn again, only made anew (see World.gone).
 */
import * as THREE from 'three';
import { onPhone } from './device';
import { halved, lean, small } from './textures';

/** A moment for the browser to clear away what the last step left behind. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** The same in the middle of a long step, where memory is short. */
export const pause = () => (small() ? breathe() : undefined);

/** So many numbers to a sheet. */
const SHEET = 1 << 15;
/**
 * A list of numbers that only grows, kept the way the graphics card takes them: half the room of an ordinary one. It grows by whole sheets.
 * One long list would have to be copied each time it is full, and would leave behind several times as much as it holds.
 */
export class Numbers<T extends Float32Array | Uint32Array = Float32Array> {
  length = 0;
  private full: T[] = []; private from = 0;
  constructor(private list: T) {}
  /** Up to six at a time. */
  push(...v: [number, number?, number?, number?, number?, number?]): void;
  push(a: number, b?: number, c?: number, d?: number, e?: number, f?: number) {
    if (this.length - this.from + 6 > this.list.length) { this.next(a, b, c, d, e, f); return; }
    const q = this.list, { from } = this; let n = this.length - from;
    q[n++] = a;
    if (b !== undefined) q[n++] = b;
    if (c !== undefined) q[n++] = c;
    if (d !== undefined) q[n++] = d;
    if (e !== undefined) q[n++] = e;
    if (f !== undefined) q[n++] = f;
    this.length = from + n;
  }
  private room(n: number) { return new (this.list.constructor as new (n: number) => T)(n); }
  /** The same where the sheet ends. */
  private next(...v: (number | undefined)[]) {
    for (const x of v) {
      if (x === undefined) return;
      if (this.length - this.from === this.list.length) {
        if (this.list.length < SHEET) { const more = this.room(Math.min(SHEET, this.list.length * 2)); more.set(this.list); this.list = more; }
        else { this.full.push(this.list); this.from += SHEET; this.list = this.room(SHEET); }
      }
      this.list[this.length++ - this.from] = x;
    }
  }
  /** Changes one that is already there. */
  put(i: number, v: number) { (i < this.from ? this.full[Math.floor(i / SHEET)]! : this.list)[i % SHEET] = v; }
  /** All of them in one piece, just as long as it has to be: a copy, so ask once and don't write into it. */
  get all(): T {
    const all = this.room(this.length);
    this.full.forEach((s, i) => all.set(s, i * SHEET));
    all.set(this.list.subarray(0, this.length - this.from), this.from);
    return all;
  }
  /** The same, and the list is empty afterwards. */
  take(): T {
    const { all } = this;
    this.full = []; this.from = this.length = 0; this.list = this.room(256);
    return all;
  }
}
export const decimals = () => new Numbers(new Float32Array(256));
export const counts = () => new Numbers(new Uint32Array(256));

/** Runs them side by side, or one after the other where memory is short. `done` comes right after each. */
export async function makeAll<T extends readonly (() => Promise<unknown>)[]>(makers: T, done: (made: Awaited<ReturnType<T[number]>>) => void): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  type Made = Awaited<ReturnType<T[number]>>;
  const out: Made[] = [];
  if (small()) for (const make of makers) { const p = await make() as Made; await breathe(); out.push(p); done(p); await breathe(); }
  else { out.push(...await Promise.all(makers.map((m) => m())) as Made[]); out.forEach(done); }
  return out as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

/** Smaller pictures than this are not worth the trouble, bytes. */
const WORTH = 500_000;
function letGo(this: { array: unknown }) { this.array = null; }

const slimmer = new WeakMap<object, THREE.InterleavedBufferAttribute>();
/** Directions and colours in one byte a number instead of four, each point still starting at a multiple of four, which graphics cards want. Null if there are brighter ones than a byte can hold. */
export function bytes(numbers: ArrayLike<number>, signed: boolean): THREE.InterleavedBufferAttribute | null {
  const n = numbers.length / 3, out = signed ? new Int8Array(n * 4) : new Uint8Array(n * 4), most = signed ? 127 : 255;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const v = numbers[i * 3 + k]!;
    if (v > 1.01 || v < (signed ? -1.01 : -0.01)) return null;
    out[i * 4 + k] = Math.round(Math.min(1, v) * most);
  }
  return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true);
}

/** Directions in two bytes a number, so exact that even a window mirrors the same. */
export function shorts(numbers: ArrayLike<number>): THREE.InterleavedBufferAttribute {
  const n = numbers.length / 3, out = new Int16Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, numbers[i * 3 + k]!)) * 32767);
  return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true);
}

/** Colours in two bytes a number, exact to a two-thousandth of themselves, however bright or dark. */
export function halves(numbers: ArrayLike<number>): THREE.InterleavedBufferAttribute {
  const n = numbers.length / 3, out = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = half(numbers[i * 3 + k]!);
  return new THREE.InterleavedBufferAttribute(Object.assign(new THREE.InterleavedBuffer(out, 4), { isFloat16BufferAttribute: true }), 3, 0);
}

/** Places in a picture in two bytes a number instead of four, closer than any picture has points. Null where the picture is laid over and over. */
export function shares(numbers: ArrayLike<number>): THREE.BufferAttribute | null {
  const out = new Uint16Array(numbers.length);
  for (let i = 0; i < out.length; i++) { const v = numbers[i]!; if (!(v >= 0 && v <= 1)) return null; out[i] = Math.round(v * 65535); }
  return new THREE.BufferAttribute(out, 2, true);
}

/** The list of corners in two bytes a number, where there are few enough of them. */
export function fewer(numbers: Uint32Array): THREE.BufferAttribute | null {
  for (let i = 0; i < numbers.length; i++) if (numbers[i]! > 65534) return null;
  return new THREE.BufferAttribute(Uint16Array.from(numbers), 1);
}

const thinner = new WeakMap<object, THREE.BufferAttribute>();
/** Makes a finished shape smaller without a difference anybody could see, and where memory is short has the page forget its numbers as soon as they are on the graphics card. */
export function slim(m: THREE.Mesh) {
  const g = m.geometry;
  // three.js works these out later, from numbers that are gone by then. A figure with bones has a ball of its own, which it asks for right after the upload.
  if (!g.boundingSphere) g.computeBoundingSphere();
  const figure = m as THREE.SkinnedMesh;
  if (figure.isSkinnedMesh) figure.boundingSphere ??= g.boundingSphere!.clone();
  for (const [name, signed] of [['normal', true], ['color', false]] as const) {
    const a = g.attributes[name] as THREE.BufferAttribute | undefined;
    if (!a?.isBufferAttribute || !(a.array instanceof Float32Array) || a.itemSize !== 3 || a.usage !== THREE.StaticDrawUsage) continue;
    const b = slimmer.get(a) ?? (small() ? bytes(a.array, signed) : null) ?? (signed ? shorts : halves)(a.array);
    slimmer.set(a, b); g.setAttribute(name, b);
  }
  // Walls and things without a picture need no place in one.
  if (g.attributes.uv && !figure.isSkinnedMesh && [m.material].flat().every((k) => (k as THREE.MeshStandardMaterial).isMeshStandardMaterial && !Object.values(k).some((v) => v instanceof THREE.Texture))) g.deleteAttribute('uv');
  for (const name of ['uv', 'index'] as const) {
    const a = name === 'uv' ? g.attributes.uv as THREE.BufferAttribute | undefined : g.index;
    if (!a?.isBufferAttribute || a.usage !== THREE.StaticDrawUsage) continue;
    const b = thinner.get(a) ?? (name === 'uv' ? (a.array instanceof Float32Array && a.itemSize === 2 ? shares(a.array) : null) : a.array instanceof Uint32Array ? fewer(a.array) : null);
    if (!b) continue;
    thinner.set(a, b);
    if (name === 'uv') g.setAttribute('uv', b); else g.setIndex(b);
  }
  if (lean()) for (const a of [...Object.values(g.attributes), g.index]) {
    const from = a && ('data' in a ? a.data : a);
    if (from && from.usage === THREE.StaticDrawUsage) from.onUpload(letGo);
  }
}

/** The same for many shapes in one mesh, whose list of corners three.js goes on asking for. */
function forget(m: THREE.BatchedMesh) {
  const ids = (m as unknown as { _geometryInfo: unknown[] })._geometryInfo, ball = new THREE.Sphere(), box = new THREE.Box3();
  ids.forEach((_, id) => { m.getBoundingSphereAt(id, ball); m.getBoundingBoxAt(id, box); }); // worked out once from the numbers, then kept
  for (const a of Object.values(m.geometry.attributes)) (a as THREE.BufferAttribute).onUpload(letGo);
}

const painted = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** On the small screen of a phone the pictures the game has painted look the same with half as many points each way, and take a quarter of the room. `userData.live`: painted again and again. */
export function fit(t: unknown) {
  if (!onPhone() || !(t instanceof THREE.Texture) || t.userData.live) return;
  const from = t.source.data as unknown;
  if (!(from instanceof HTMLCanvasElement) || from.width * from.height <= 512 * 512) return;
  const less = painted.get(from) ?? halved(from);
  painted.set(from, less);
  t.source.data = less;
}

const alone = (m: THREE.Mesh) => m.isMesh && !(m as unknown as THREE.BatchedMesh).isBatchedMesh && !(m as THREE.InstancedMesh).isInstancedMesh;

/** Makes what is in `object`, a child of the scene, smaller. With the low set it is also drawn once by itself, which sends all of it to the card, and then what the page keeps of it is emptied. */
export function handOver(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, object: THREE.Object3D) {
  const smaller = (m: THREE.Mesh) => {
    const batch = m as unknown as THREE.BatchedMesh;
    if (batch.isBatchedMesh) { if (lean()) forget(batch); } else if (alone(m)) slim(m); // the others are filled anew while riding
  };
  if (!small()) { object.traverse((o) => smaller(o as THREE.Mesh)); return; }
  const was = new Map<THREE.Object3D, [visible: boolean, culled: boolean]>(), note = (o: THREE.Object3D) => { was.set(o, [o.visible, o.frustumCulled]); };
  for (const o of scene.children) if (o !== object && !(o as THREE.Light).isLight) { note(o); o.visible = false; }
  object.traverse((o) => { note(o); o.visible = true; o.frustumCulled = false; });
  const materials = new Set<THREE.Material>();
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const k of [m.material].flat()) if (!materials.has(k)) { materials.add(k); Object.values(k).forEach(fit); }
    smaller(m);
  });
  renderer.render(scene, camera);
  for (const [o, [visible, culled]] of was) { o.visible = visible; o.frustumCulled = culled; }
  for (const m of materials) for (const u of Object.values((renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms ?? {}))
    for (const t of [u.value as unknown].flat()) if (t instanceof THREE.Texture) empty(renderer, t);
}

/** The largest pictures that came as files are on the card too. The browser would keep them unpacked for as long as anybody holds on to them. */
export function forgetPictures(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  scene.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat()) if (m) for (const t of [...Object.values(m), ...Object.values((renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms ?? {}).map((u) => u.value as unknown)]) {
      if (!(t instanceof THREE.Texture) || (renderer.properties.get(t) as { __version?: number }).__version !== t.version) continue;
      const from = t.source.data as unknown;
      if (from instanceof HTMLImageElement && from.width * from.height * 4 > WORTH * 4) t.source.data = { width: from.width, height: from.height };
    }
  });
}

/** A picture the game has painted itself is on the card now, so the sheet it was painted on can go. `userData.live`: it is painted again and again. */
function empty(renderer: THREE.WebGLRenderer, t: THREE.Texture) {
  const sent = renderer.properties.get(t) as { __version?: number }, from = t.source.data as unknown;
  if (t.userData.live || !t.version || sent.__version !== t.version) return;
  if (from instanceof HTMLCanvasElement) { if (from.width * from.height * 4 > WORTH) from.width = from.height = 1; }
  else if (t instanceof THREE.DataTexture || t instanceof THREE.DataArrayTexture) { const d = from as { data: ArrayBufferView | null }; if (d.data && d.data.byteLength > WORTH) d.data = null; }
}
