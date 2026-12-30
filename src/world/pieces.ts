/**
 * Shapes merged from things standing all round the loop, of which only what is near and in view goes to the graphics chip.
 * Every order to draw costs the processor time, however little it draws. So a shape is not split into many: its pieces lie in the order in
 * which one passes them on the loop, and one or two stretches of that order hold everything in view.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Route } from '../ride/route';
import type { WorldPart } from './types';

/** One piece: where its triangles start in the list of corners, how many corners, and the ball around it. */
interface Piece { start: number; count: number; box: THREE.Box3; ball: THREE.Sphere }
interface Shape { pieces: Piece[]; meshes: THREE.Mesh[]; reach: number; on: Uint8Array }

/** The fewest corners in at most `most` stretches [first piece, last piece] that hold everything marked in `on`. */
export function spans(on: ArrayLike<number>, sizes: ArrayLike<number>, most: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < on.length; i++) if (on[i]) { const last = out[out.length - 1]; if (last && last[1] === i - 1) last[1] = i; else out.push([i, i]); }
  while (out.length > most) {
    let best = 1, least = Infinity;
    for (let k = 1; k < out.length; k++) { let gap = 0; for (let i = out[k - 1]![1] + 1; i < out[k]![0]; i++) gap += sizes[i]!; if (gap < least) { least = gap; best = k; } }
    out[best - 1]![1] = out[best]![1];
    out.splice(best, 1);
  }
  return out;
}

/** Numbers of a strip made of rows of points: `size` numbers to a point, of which none may be off by more than `most`. */
export interface Strip { v: number[]; size: number; most: number }
/**
 * Which rows of a long strip are enough, so that nobody sees that the others are missing: between two that stay, every number of those left out is
 * nearly what it would be on a straight line. The first and the last always stay, and never more than `longest` in a row are left out.
 */
export function enough(rows: number, points: number, strips: Strip[], longest = 6): number[] {
  const out = [0];
  const fits = (a: number, b: number) => strips.every(({ v, size, most }) => {
    const n = points * size;
    for (let r = a + 1; r < b; r++) for (let i = 0, f = (r - a) / (b - a); i < n; i++) if (Math.abs(v[a * n + i]! + (v[b * n + i]! - v[a * n + i]!) * f - v[r * n + i]!) > most) return false;
    return true;
  });
  for (let a = 0; a < rows - 1;) { let b = a + 1; while (b < rows - 1 && b - a <= longest && fits(a, b + 1)) b++; out.push((a = b)); }
  return out;
}
/** Only those rows of it. */
export const only = ({ v, size }: Strip, points: number, rows: number[]): number[] => rows.flatMap((r) => v.slice(r * points * size, (r + 1) * points * size));

/** Puts the triangles of a shape in the order of the squares they lie in, and the squares in the order that `along` gives. */
export function sorted(geometry: THREE.BufferGeometry, size: number, along: (x: number, z: number) => number): number[] {
  const at = geometry.getAttribute('position').array, idx = geometry.index!.array, by = new Map<number, number>(), sizes: number[] = [], square = new Uint32Array(idx.length / 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3;
    const k = (Math.floor((at[a]! + at[b]! + at[c]!) / 3 / size) + 1024) * 4096 + Math.floor((at[a + 2]! + at[b + 2]! + at[c + 2]!) / 3 / size) + 1024;
    let q = by.get(k);
    if (q === undefined) by.set(k, (q = sizes.push(0) - 1));
    square[i / 3] = q; sizes[q]! += 3;
  }
  const squares = [...by].map(([k, q]) => ({ q, s: along((Math.floor(k / 4096) - 1024 + 0.5) * size, ((k % 4096) - 1024 + 0.5) * size) })).sort((a, b) => a.s - b.s), next: number[] = [], was = idx.slice();
  let o = 0;
  for (const { q } of squares) { next[q] = o; o += sizes[q]!; }
  square.forEach((q, i) => { for (let k = 0; k < 3; k++) (idx as Uint32Array)[next[q]!++] = was[i * 3 + k]!; });
  return squares.map(({ q }) => sizes[q]!);
}

/** Shadows fall into the picture from things this far away, so they count as in view. */
const CASTS = 125;

export class Pieces implements WorldPart {
  readonly object = new THREE.Group();
  private shapes: Shape[] = [];
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();

  constructor(name: string, private route: Route, private size = 96) { this.object.name = name; }

  /** Metres along the loop of the point on it that is nearest to x, z. */
  private along = (x: number, z: number): number => {
    const { x: rx, n: rn } = this.route.data;
    let best = 0, least = Infinity;
    for (let i = 0; i < rx.length; i += 4) { const d = (rx[i]! - x) ** 2 + (rn[i]! + z) ** 2; if (d < least) { least = d; best = i; } }
    return best * this.route.ds;
  };

  /** Pieces made one by one, in the order in which they lie along the loop. */
  join(mesh: THREE.Mesh, list: THREE.BufferGeometry[], reach = Infinity): void {
    mesh.geometry = mergeGeometries(list);
    this.add(mesh, reach, list.map((g) => g.index!.count));
  }

  /** `reach`: metres from which on nobody can make it out any more. `sizes`: corners in each piece, if the triangles already lie in a good order. */
  add(mesh: THREE.Mesh, reach = Infinity, sizes = sorted(mesh.geometry, this.size, this.along)): void {
    const { geometry } = mesh, at = geometry.getAttribute('position').array, idx = geometry.index!.array, p = new THREE.Vector3();
    let start = 0;
    const pieces = sizes.map((count): Piece => {
      const box = new THREE.Box3();
      for (let i = start; i < start + count; i++) box.expandByPoint(p.fromArray(at, idx[i]! * 3));
      start += count;
      return { start: start - count, count, box, ball: box.getBoundingSphere(new THREE.Sphere()) };
    });
    const meshes = Array.from({ length: MOST }, () => {
      const g = new THREE.BufferGeometry(), m = new THREE.Mesh(g, mesh.material);
      for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
      g.setIndex(geometry.index);
      Object.assign(m, { name: mesh.name, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, renderOrder: mesh.renderOrder, matrixAutoUpdate: false, frustumCulled: false });
      this.object.add(m);
      return m;
    });
    this.shapes.push({ pieces, meshes, reach, on: new Uint8Array(pieces.length) });
  }

  /** Something that is drawn as a whole or not at all: only from within `reach` metres of the ball around it. */
  whole(mesh: THREE.InstancedMesh, reach = Infinity): void { this.object.add(mesh); if (reach < Infinity) this.wholes.push({ mesh, reach }); }
  private wholes: { mesh: THREE.InstancedMesh; reach: number }[] = [];

  update(camera: THREE.PerspectiveCamera): void {
    for (const { mesh, reach } of this.wholes) mesh.visible = mesh.boundingSphere!.distanceToPoint(camera.position) < reach;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const { pieces, meshes, reach, on } of this.shapes) {
      const cast = meshes[0]!.castShadow;
      pieces.forEach(({ box, ball }, i) => {
        const seen = this.frustum.intersectsSphere(ball), far = seen || cast ? box.distanceToPoint(camera.position) : Infinity;
        on[i] = (seen && far < reach) || (cast && far < CASTS) ? 1 : 0;
      });
      const found = spans(on, pieces.map((p) => p.count), MOST);
      meshes.forEach((m, k) => {
        const span = found[k];
        m.visible = !!span;
        if (span) { const a = pieces[span[0]]!, b = pieces[span[1]]!; m.geometry.setDrawRange(a.start, b.start + b.count - a.start); }
      });
    }
  }
}
/** At most so many stretches of one shape. */
const MOST = 2;
