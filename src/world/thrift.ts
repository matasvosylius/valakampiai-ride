/**
 * Phones give a page far less memory than a laptop does, and close it without a word when it takes more. So with the low set of pictures the
 * world is made one part at a time, each part goes to the graphics card as soon as it is there, and the page lets go of its own copy.
 * The price: once the card is lost, that world can't be drawn again, only made anew (see World.gone).
 */
import * as THREE from 'three';
import { small } from './textures';

/** A moment for the browser to clear away what the last step left behind. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** The same in the middle of a long step, where memory is short. */
export const pause = () => (small() ? breathe() : undefined);

/** A list of numbers that only grows, kept the way the graphics card takes them: half the room of an ordinary one. */
export class Numbers<T extends Float32Array | Uint32Array = Float32Array> {
  length = 0;
  constructor(private list: T) {}
  /** Up to six at a time. */
  push(...v: [number, number?, number?, number?, number?, number?]): void;
  push(a: number, b?: number, c?: number, d?: number, e?: number, f?: number) {
    if (this.length + 6 > this.list.length) { const more = new (this.list.constructor as new (n: number) => T)(Math.ceil(this.list.length * 1.6) + 64); more.set(this.list); this.list = more; }
    const q = this.list; let n = this.length;
    q[n++] = a;
    if (b !== undefined) q[n++] = b;
    if (c !== undefined) q[n++] = c;
    if (d !== undefined) q[n++] = d;
    if (e !== undefined) q[n++] = e;
    if (f !== undefined) q[n++] = f;
    this.length = n;
  }
  /** All of them, just as long as it has to be. */
  get all(): T { return this.list.slice(0, this.length) as T; }
}
export const decimals = () => new Numbers(new Float32Array(256));
export const counts = () => new Numbers(new Uint32Array(256));

/** Runs them side by side, or one after the other where memory is short. `done` comes right after each. */
export async function makeAll<T extends readonly (() => Promise<unknown>)[]>(makers: T, done: (made: Awaited<ReturnType<T[number]>>) => void): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  type Made = Awaited<ReturnType<T[number]>>;
  const out: Made[] = [];
  if (small()) for (const make of makers) { const p = await make() as Made; out.push(p); done(p); await breathe(); }
  else { out.push(...await Promise.all(makers.map((m) => m())) as Made[]); out.forEach(done); }
  return out as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

/** Smaller pictures than this are not worth the trouble, bytes. */
const WORTH = 500_000;
function letGo(this: THREE.BufferAttribute) { (this as { array: unknown }).array = null; }

/** Draws `object`, a child of the scene, once by itself, which sends all of it to the card, and then empties what the page keeps of it. */
export function handOver(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, object: THREE.Object3D) {
  if (!small()) return;
  const was = new Map<THREE.Object3D, [visible: boolean, culled: boolean]>(), note = (o: THREE.Object3D) => { was.set(o, [o.visible, o.frustumCulled]); };
  for (const o of scene.children) if (o !== object && !(o as THREE.Light).isLight) { note(o); o.visible = false; }
  object.traverse((o) => { note(o); o.visible = true; o.frustumCulled = false; });
  const materials = new Set<THREE.Material>();
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const k of [m.material].flat()) materials.add(k);
    // These are filled anew while riding.
    if ((m as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.BatchedMesh).isBatchedMesh) return;
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere(); // three.js works it out later, from numbers that are gone by then
    for (const a of [...Object.values(g.attributes), g.index]) if (a instanceof THREE.BufferAttribute && a.usage === THREE.StaticDrawUsage) a.onUpload(letGo);
  });
  renderer.render(scene, camera);
  for (const [o, [visible, culled]] of was) { o.visible = visible; o.frustumCulled = culled; }
  for (const m of materials) for (const u of Object.values((renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms ?? {}))
    for (const t of [u.value as unknown].flat()) if (t instanceof THREE.Texture) empty(renderer, t);
}

/** A picture the game has painted itself is on the card now, so the sheet it was painted on can go. `userData.live`: it is painted again and again. */
function empty(renderer: THREE.WebGLRenderer, t: THREE.Texture) {
  const sent = renderer.properties.get(t) as { __version?: number }, from = t.source.data as unknown;
  if (t.userData.live || !t.version || sent.__version !== t.version) return;
  if (from instanceof HTMLCanvasElement) { if (from.width * from.height * 4 > WORTH) from.width = from.height = 1; }
  else if (t instanceof THREE.DataTexture || t instanceof THREE.DataArrayTexture) { const d = from as { data: ArrayBufferView | null }; if (d.data && d.data.byteLength > WORTH) d.data = null; }
}
