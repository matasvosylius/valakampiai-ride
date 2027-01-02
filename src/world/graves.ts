/**
 * The graves of a cemetery beside the road. Where each plot lies, and how wide it is, comes from tools/loop/crossroads.py. A handful of plots is built here,
 * each once with all that lies on it and once in plain shapes, and drawn many times over in one go. No stone bears a name or a date.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Buf, Frame, box, hex, seeded, tube, type P2, type RGB } from './buildings';
import { onPhone } from './device';
import { mul, type V3 } from './fences';
import type { WorldContext, WorldPart } from './types';

/** East, north, compass heading that the front of the plot looks to, metres along its front, metres deep. */
export type Grave = [e: number, n: number, face: number, wide: number, deep: number];

/** Widths of the plots that are built; one in between is stretched a little. */
export const WIDTHS = [1.3, 2.2, 3, 3.8] as const;
const DEEP = 2.5, KINDS = [4, 6, 5, 2] as const;
/** Metres from which on the plain shapes do, and from which on nobody looks at the graves any more. */
const PLAIN = 26, REACH = 260;

const BLACK = hex('#17181a'), DARK = hex('#2c2d30'), GREY = hex('#77787a'), PINK = hex('#7d5f57'), BROWN = hex('#5a3f36'), PALE = hex('#a9a69c'), CONCRETE = hex('#9b978c'), OLD = hex('#7e7c70'), SAND = hex('#bfa97e'), CHIPS = hex('#b7b3a9'), SOIL = hex('#4a3a2a'), GREEN = hex('#4c6a34'), WOOD = hex('#6d5038'), STEEL = hex('#8b8f90');
const PETALS = ['#c4283a', '#d9b62f', '#e8e4de', '#b04a94', '#e07a2c', '#8a4fb0', '#d86a86'].map((c) => hex(c));

/** One plot: its front edge lies along u at w = 0, the stone stands at the back. `shiny` is polished, `dull` is not. */
export function plot(shiny: Buf, dull: Buf, kind: number, wide: number, plain: boolean): void {
  const f = new Frame([0, 0, 0], [1, 0, 0], [0, 1, 0]), r = seeded(kind * 131 + Math.round(wide * 10)), pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const W = wide / 2, T = 0.12, stone = [BLACK, GREY, DARK, PALE, DARK, BROWN, GREY, BLACK, PINK, GREY, DARK][(kind * 5 + Math.round(wide * 3)) % 11]!, polished = stone !== PALE && stone !== PINK && r() < 0.8, body = polished ? shiny : dull, high = 0.12 + r() * 0.1;
  // The border: of poured concrete, or of the same stone.
  const edge = r() < 0.55 ? pick([CONCRETE, OLD, mul(CONCRETE, 0.85)]) : stone, rim = edge === stone ? body : dull;
  for (const u of [-1, 1]) box(rim, f, Math.min(u * W, u * (W - T)), Math.max(u * W, u * (W - T)), -0.25, high, -DEEP, 0, edge, 'd');
  box(rim, f, -W + T, W - T, -0.25, high, -T, 0, edge, 'dlr'); box(rim, f, -W + T, W - T, -0.25, high, -DEEP, -DEEP + T, edge, 'dlr');
  const bed = pick([SAND, CHIPS, SOIL, GREEN, SAND, CHIPS]), ground = high - 0.05;
  dull.poly([f.p(-W + T, ground, -T), f.p(W - T, ground, -T), f.p(W - T, ground, -DEEP + T), f.p(-W + T, ground, -DEEP + T)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [mul(bed, 0.9), bed, mul(bed, 1.08), mul(bed, 0.96)]);
  // A slab over part of it, or one for each.
  const slabs = r() < 0.55 ? (wide > 2.6 && r() < 0.6 ? 2 : 1) : 0, wideSlab = slabs === 2 ? 0.95 : Math.min(wide - 0.55, 0.95 + r() * 0.5);
  const middles = slabs === 2 ? [-W * 0.48, W * 0.48] : [wide > 2 && r() < 0.5 ? (r() - 0.5) * wide * 0.4 : 0];
  if (slabs) for (const u of middles) box(body, f, u - wideSlab / 2, u + wideSlab / 2, ground - 0.02, high + 0.1, -DEEP + 0.55, -0.42, stone, 'd');
  // ---- the stones at the head
  const z0 = -DEEP + 0.32, foot = high + 0.16;
  const slab = (u: number, w: number, h: number, shape: number, c: RGB, b: Buf, deep = 0.13) => {
    box(b, f, u - w / 2 - 0.09, u + w / 2 + 0.09, ground - 0.05, foot, z0 - deep / 2 - 0.08, z0 + deep / 2 + 0.08, c, 'd');
    // Its outline, from the lower right round to the lower left.
    const n = plain ? 5 : 11, top: P2[] = shape === 0 ? [[w / 2, h], [-w / 2, h]] : shape === 1 ? Array.from({ length: n }, (_, k): P2 => { const a = (k / (n - 1)) * Math.PI; return [(Math.cos(a) * w) / 2, h - 0.22 * w + Math.sin(a) * 0.22 * w]; })
      : shape === 2 ? [[w / 2, h * 0.8], [w * 0.1, h], [-w / 2, h * 0.9]] : shape === 3 ? Array.from({ length: n }, (_, k): P2 => { const t = k / (n - 1); return [w / 2 - w * t, h * (0.84 + 0.16 * Math.sin(t * Math.PI * 1.5 + 0.3))]; }) : [[w / 2, h * 0.74], [w * 0.3, h * 0.93], [w * 0.02, h], [-w * 0.33, h * 0.9], [-w / 2, h * 0.7]];
    const all: P2[] = [[-w / 2, 0], [w / 2, 0], ...top], at = (k: number, z: number): V3 => { const q = all[k % all.length]!; return f.p(u + q[0], foot + q[1], z0 + z); }, d = deep / 2, N = all.length;
    // Convex enough to be laid out like a fan from the middle of its foot.
    const fan = (z: number, front: boolean) => { for (let k = 1; k < N; k++) { const tri = [f.p(u, foot, z0 + z), at(k, z), at(k + 1, z)]; b.poly(front ? tri : tri.reverse(), front ? f.w : [0, 0, -1], [[0, 0], [1, 0], [1, 1]], c); } };
    fan(d, true); fan(-d, false);
    for (let k = 1; k < N; k++) { const p = all[k]!, q = all[(k + 1) % N]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]); b.poly([at(k, d), at(k, -d), at(k + 1, -d), at(k + 1, d)], [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(c, shape === 4 ? 1.12 : 1)); }
    if (plain || shape === 4 || r() < 0.55) return;
    // A small cross cut into it, paler than the stone.
    const x = u + (r() < 0.5 ? 0 : -w * 0.28), y = foot + h * 0.7, cut = mul(c, c === PALE ? 0.6 : 2.4); box(dull, f, x - 0.012, x + 0.012, y - 0.13, y + 0.1, z0 + d, z0 + d + 0.003, cut, 'blrtd'); box(dull, f, x - 0.06, x + 0.06, y + 0.02, y + 0.044, z0 + d, z0 + d + 0.003, cut, 'blrtd');
  };
  const standing = (u: number, room: number, sort: number) => {
    if (sort < 5) slab(u, Math.min(room, 0.5 + r() * 0.45 + (sort === 3 ? 0.35 : 0)), 0.65 + r() * 0.55, sort, sort === 4 ? pick([PINK, GREY, PALE]) : stone, sort === 4 ? dull : body, sort === 4 ? 0.24 : 0.13);
    else if (sort === 5) { // a cross of stone, concrete or iron
      const iron = r() < 0.35, c = iron ? DARK : pick([OLD, CONCRETE, stone]), t = iron ? 0.025 : 0.075, h = 1 + r() * 0.35; box(dull, f, u - 0.28, u + 0.28, ground - 0.05, foot + 0.12, z0 - 0.2, z0 + 0.2, mul(CONCRETE, 0.9), 'd');
      box(dull, f, u - t, u + t, foot + 0.1, foot + h, z0 - t * 0.7, z0 + t * 0.7, c, 'd'); box(dull, f, u - h * 0.28, u + h * 0.28, foot + h * 0.66 - t, foot + h * 0.66 + t, z0 - t * 0.7, z0 + t * 0.7, c);
    } else { // wide and low, a cross beside it
      slab(u, Math.min(room, 1.35), 0.62, 0, stone, body, 0.16);
    }
  };
  const heads = wide > 2.6 ? (r() < 0.55 ? 2 : 1) : wide > 2 && r() < 0.3 ? 2 : 1, room = (wide - 0.4) / heads;
  for (let k = 0; k < heads; k++) standing(heads === 1 ? middles[0]! * 0.6 : (k - 0.5) * room, room - 0.12, wide < 2 ? [0, 1, 5, 4][kind % 4]! : [1, 3, 0, 4, 2, 6, 5][(kind + k * 2) % 7]!);
  // ---- flowers, lanterns, a clipped little conifer, a bench
  const bunch = (u: number, w: number, y: number, s: number) => {
    const c = pick(PETALS), n = plain ? 1 : 7;
    if (plain) { box(dull, f, u - s, u + s, y, y + s * 1.2, w - s, w + s, mul(c, 0.8), 'db'); return; }
    tube(dull, [f.p(u, y, w), f.p(u, y + s * 0.9, w)], [s * 0.5, s], 7, GREEN, true);
    for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + r(), q = k ? s * 0.72 : 0, v = y + s * (0.85 + r() * 0.5); tube(dull, [f.p(u + Math.cos(a) * q, v, w + Math.sin(a) * q), f.p(u + Math.cos(a) * q, v + s * 0.35, w + Math.sin(a) * q)], [s * 0.42, s * 0.2], 5, mul(c, 0.8 + r() * 0.4), true); }
  };
  const on = slabs ? high + 0.1 : ground, some = 1 + Math.floor(r() * 3) + (wide > 2.6 ? 1 : 0);
  for (let k = 0; k < some; k++) bunch((r() - 0.5) * (wide - 0.6), -0.32 - r() * 0.35, ground, 0.1 + r() * 0.07);
  if (slabs) bunch(middles[0]! + (r() - 0.5) * 0.3, z0 + 0.36, on, 0.11);
  if (bed === GREEN || r() < 0.3) for (let k = 0; k < (plain ? 0 : 5); k++) bunch((r() - 0.5) * (wide - 0.7), -0.7 - r() * 1.1, ground, 0.07);
  if (!plain) for (let k = 0; k < 1 + Math.floor(r() * 2.4); k++) { const u = (r() - 0.5) * (wide - 0.7), w = z0 + 0.4 + r() * 0.35, c = pick([hex('#a3202a'), hex('#a3202a'), hex('#d8d6cc'), hex('#c98a1c')]); tube(shiny, [f.p(u, on, w), f.p(u, on + 0.17, w)], [0.05, 0.055], 7, c, true); tube(dull, [f.p(u, on + 0.17, w), f.p(u, on + 0.22, w)], [0.06, 0.03], 7, mul(STEEL, 0.8), true); }
  if (r() < 0.3) { const u = (r() < 0.5 ? -1 : 1) * (W - 0.32), h = 0.7 + r() * 0.7; tube(dull, [f.p(u, ground, z0 + 0.2), f.p(u, ground + h * 0.35, z0 + 0.2), f.p(u, ground + h, z0 + 0.2)], [0.13, 0.2, 0.03], plain ? 5 : 8, hex('#33492c'), true); }
  if (wide > 2.6 && kind % 2 === 0) { const u = W - 0.42; box(dull, f, u - 0.14, u + 0.14, 0.42, 0.46, -1.35, -0.4, WOOD); if (!plain) for (const w of [-1.25, -0.5]) box(dull, f, u - 0.03, u + 0.03, 0, 0.42, w - 0.03, w + 0.03, STEEL, 'td'); }
}

/** All the plots there are: for each its shape in full and in plain. */
export function plots(): { list: THREE.BufferGeometry[]; first: number[] } {
  const list: THREE.BufferGeometry[] = [], first: number[] = [];
  const made = (kind: number, wide: number, plain: boolean) => {
    const shiny = new Buf(), dull = new Buf(); plot(shiny, dull, kind, wide, plain);
    const parts = [shiny, dull].filter((b) => b.idx.length).map((b) => { const polished = b === shiny, g = b.geometry(), uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, polished ? 0.25 : 0.75, 0.5); return g; });
    const g = parts.length > 1 ? mergeGeometries(parts) : parts[0]!; g.computeBoundingSphere(); return g;
  };
  WIDTHS.forEach((wide, w) => { first.push(list.length); for (let k = 0; k < KINDS[w]!; k++) list.push(made(k, wide, false), made(k, wide, true)); });
  return { list, first };
}

export function buildGraves(ctx: WorldContext, graves: Grave[]): WorldPart {
  const { list, first } = plots(), phone = onPhone(), near = phone ? 12 : PLAIN, all = list.reduce((a, g) => a + g.getAttribute('position').count, 0), corners = list.reduce((a, g) => a + g.index!.count, 0);
  const shine = new THREE.DataTexture(new Uint8Array([0, 62, 0, 255, 0, 235, 0, 255]), 2, 1); shine.needsUpdate = true; // how rough: polished, and all else
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: shine }); mat.name = 'prop-graves';
  const mesh = new THREE.BatchedMesh(graves.length, all, corners, ctx.patch(mat)); mesh.name = 'graves'; mesh.sortObjects = false; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !phone;
  const ids = list.map((g) => { const id = mesh.addGeometry(g); g.dispose(); return id; }), m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(), tint = new THREE.Color(), middle = new THREE.Vector3();
  const at = graves.map(([e, n, face, wide, deep]) => {
    const r = seeded(Math.round(e * 10) * 7919 + Math.round(n * 10) * 104729); r();
    let w = 0; WIDTHS.forEach((q, i) => { if (Math.abs(q - wide) < Math.abs(WIDTHS[w]! - wide)) w = i; });
    const kind = Math.floor(r() * KINDS[w]!), shape = first[w]! + kind * 2, a = (face * Math.PI) / 180, id = mesh.addInstance(ids[shape + 1]!);
    X.set(-Math.cos(a), 0, -Math.sin(a)); Z.set(Math.sin(a), 0, -Math.cos(a));
    m.makeBasis(X.multiplyScalar(wide / WIDTHS[w]!), Y, Z.multiplyScalar(deep / DEEP)); const y = ctx.heightAt(e, n); m.setPosition(e, y, -n); mesh.setMatrixAt(id, m);
    const t = 0.82 + r() * 0.34; mesh.setColorAt(id, tint.setRGB(t, t * (0.97 + r() * 0.04), t * (0.93 + r() * 0.08)));
    middle.x += e / graves.length; middle.y += y / graves.length; middle.z -= n / graves.length; return { id, x: e, z: -n, shape, fine: false };
  });
  const far = Math.max(...at.map((q) => Math.hypot(q.x - middle.x, q.z - middle.z))), last = new THREE.Vector2(Infinity, 0); mesh.visible = false;
  return {
    object: mesh,
    update(camera) {
      const { x, z } = camera.position; mesh.visible = Math.hypot(x - middle.x, z - middle.z) < far + REACH;
      if (!mesh.visible || Math.hypot(x - last.x, z - last.y) < 2) return;
      last.set(x, z); for (const q of at) { const fine = Math.hypot(q.x - x, q.z - z) < near; if (fine !== q.fine) { q.fine = fine; mesh.setGeometryIdAt(q.id, ids[q.shape + (fine ? 0 : 1)]!); } }
    },
  };
}
