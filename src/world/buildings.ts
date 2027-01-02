/**
 * Houses. Footprints come from the map. Houses that can be seen from the loop follow house-facts.ts; the rest are
 * invented from the same local mix, seeded by the building's number so they never change between loads.
 */
import * as THREE from 'three';
import { spare, unfinished } from './haste';
import { skyAt, type SkyLight } from './sky';
import { gablesOf, mainGable, onWall, roofOver, type Gable, type OnWall } from './gables';
import { factFor, type HouseFact, type Look, type RoofKind } from './house-facts';
import { Pieces } from './pieces';
import { onPhone } from './device';
import { small } from './textures';
import { counts, decimals, pause, slim } from './thrift';
import { MAP } from '../maps';
import { boarded, bricked, corrugated, plastered, tiled, tinned } from './skins';
import type { WorldContext, WorldPart } from './types';

export type RGB = [number, number, number];
type V3 = [number, number, number];
export type P2 = [number, number]; // east, north

// ---------------------------------------------------------------- small geometry kit (also used by props.ts)

/** Growing vertex lists for one merged mesh. UVs are in metres unless a caller says otherwise. */
export class Buf {
  pos = decimals();
  nor = decimals();
  uv = decimals();
  col = decimals();
  idx = counts();

  vert(p: V3, n: V3, u: number, v: number, c: RGB): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }

  /** Convex polygon, counter-clockwise from the outside. */
  poly(pts: V3[], n: V3, uvs: P2[], cols: RGB | RGB[]): void {
    const many = Array.isArray(cols[0]);
    const i0 = this.pos.length / 3;
    pts.forEach((p, i) => this.vert(p, n, uvs[i]![0], uvs[i]![1], many ? (cols as RGB[])[i]! : (cols as RGB)));
    for (let i = 2; i < pts.length; i++) this.idx.push(i0, i0 + i - 1, i0 + i);
  }

  private made = 0;
  get triangles(): number {
    return this.made || this.idx.length / 3;
  }

  /** The finished shape, once only: the lists take as much room again, so they are emptied. */
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), many = this.pos.length / 3 > 65535;
    this.made = this.triangles;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.take(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.take(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.take(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.take(), 3));
    g.setIndex(new THREE.BufferAttribute(many ? this.idx.take() : Uint16Array.from(this.idx.take()), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Local axes: u to the right, v up, w toward the viewer standing in front. */
export class Frame {
  readonly w: V3;
  constructor(readonly o: V3, readonly u: V3, readonly v: V3) {
    this.w = cross(u, v);
  }
  /** Upright frame at east/north/height whose front faces the given east/north direction. */
  static facing(e: number, n: number, y: number, outE: number, outN: number): Frame {
    const l = Math.hypot(outE, outN) || 1;
    // up x w, with w = (outE, 0, -outN)
    return new Frame([e, y, -n], [-outN / l, 0, -outE / l], [0, 1, 0]);
  }
  p(u: number, v: number, w: number): V3 {
    const { o, u: a, v: b, w: c } = this;
    return [o[0] + a[0] * u + b[0] * v + c[0] * w, o[1] + a[1] * u + b[1] * v + c[1] * w, o[2] + a[2] * u + b[2] * v + c[2] * w];
  }
  at(u: number, v: number, w: number): Frame {
    return new Frame(this.p(u, v, w), this.u, this.v);
  }
}

const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];

/** Front-facing rectangle at depth w. */
export function rect(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w: number, c: RGB | RGB[], uv?: [number, number, number, number], n?: V3): void {
  const t = uv ?? [u0, v0, u1, v1];
  b.poly([f.p(u0, v0, w), f.p(u1, v0, w), f.p(u1, v1, w), f.p(u0, v1, w)], n ?? f.w, [[t[0], t[1]], [t[2], t[1]], [t[2], t[3]], [t[0], t[3]]], c);
}

/** Box; `skip` lists faces to leave out: f b l r t d. */
export function box(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, c: RGB, skip = ''): void {
  const q = (p: V3[], n: V3, s: number, t: number) => b.poly(p, n, [[0, 0], [s, 0], [s, t], [0, t]], c);
  const du = u1 - u0, dv = v1 - v0, dw = w1 - w0;
  if (!skip.includes('f')) q([f.p(u0, v0, w1), f.p(u1, v0, w1), f.p(u1, v1, w1), f.p(u0, v1, w1)], f.w, du, dv);
  if (!skip.includes('b')) q([f.p(u1, v0, w0), f.p(u0, v0, w0), f.p(u0, v1, w0), f.p(u1, v1, w0)], neg(f.w), du, dv);
  if (!skip.includes('l')) q([f.p(u0, v0, w0), f.p(u0, v0, w1), f.p(u0, v1, w1), f.p(u0, v1, w0)], neg(f.u), dw, dv);
  if (!skip.includes('r')) q([f.p(u1, v0, w1), f.p(u1, v0, w0), f.p(u1, v1, w0), f.p(u1, v1, w1)], f.u, dw, dv);
  if (!skip.includes('t')) q([f.p(u0, v1, w1), f.p(u1, v1, w1), f.p(u1, v1, w0), f.p(u0, v1, w0)], f.v, du, dw);
  if (!skip.includes('d')) q([f.p(u0, v0, w0), f.p(u1, v0, w0), f.p(u1, v0, w1), f.p(u0, v0, w1)], neg(f.v), du, dw);
}

/** Smooth tube along a path of points; one radius, or one per point. */
export function tube(b: Buf, path: V3[], radius: number | number[], sides: number, c: RGB, caps = false): void {
  if (onPhone()) sides = Math.max(3, Math.round(sides * 0.6));
  // Asked for every bar of every mast and fence, so it works without small lists: those would add up to hundreds of megabytes before the browser clears them.
  const { pos, nor, uv, col, idx } = b, [cr, cg, cb] = c, last = path.length - 1;
  let rx = 0, ry = 1, rz = 0, prev = -1, run = 0;
  for (let i = 0; i <= last; i++) {
    const p = path[i]!, from = path[Math.max(0, i - 1)]!, to = path[Math.min(last, i + 1)]!, r = typeof radius === 'number' ? radius : radius[i]!, [px, py, pz] = p;
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    if (!i && Math.abs(dy) > 0.9) { rx = 1; ry = 0; }
    let sx = ry * dz - rz * dy, sy = rz * dx - rx * dz, sz = rx * dy - ry * dx;
    l = Math.hypot(sx, sy, sz) || 1;
    sx /= l; sy /= l; sz /= l;
    const tx = dy * sz - dz * sy, ty = dz * sx - dx * sz, tz = dx * sy - dy * sx;
    rx = tx; ry = ty; rz = tz;
    if (i) run += Math.hypot(px - from[0], py - from[1], pz - from[2]);
    const base = pos.length / 3;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), nx = sx * x + tx * y, ny = sy * x + ty * y, nz = sz * x + tz * y;
      pos.push(px + nx * r, py + ny * r, pz + nz * r); nor.push(nx, ny, nz); uv.push(a * r, run); col.push(cr, cg, cb);
      if (prev >= 0 && k) idx.push(prev + k - 1, prev + k, base + k, prev + k - 1, base + k, base + k - 1);
    }
    if (caps && (i === 0 || i === last)) {
      const first = pos.length / 3, way = i ? 1 : -1;
      for (let k = 0; k < sides; k++) {
        const a = ((way * k) / sides) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
        pos.push(px + sx * x + tx * y, py + sy * x + ty * y, pz + sz * x + tz * y); nor.push(way * dx, way * dy, way * dz); uv.push(0, 0); col.push(cr, cg, cb);
      }
      for (let k = 2; k < sides; k++) idx.push(first, first + k - 1, first + k);
    }
    prev = base;
  }
}

export const hex = (s: string, k = 1): RGB => {
  const c = new THREE.Color(s);
  return [c.r * k, c.g * k, c.b * k];
};
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** A wall in the colour somebody noted: the pictures of boards and bricks darken it, and the low sun brightens it again. */
const painted = (s: string, wall: Wall): RGB => hex(s, MAP.wild ? { plaster: 0.88, brick: 1, timber: 0.95 }[wall] : { plaster: 1, brick: 1.35, timber: 1.7 }[wall]);

export function seeded(seed: number): () => number {
  let a = (seed * 0x9e3779b1 + 0x6d2b79f5) | 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next();
  return next;
}
const pick = <T>(r: number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

// ---------------------------------------------------------------- textures

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

export function canvasTexture(c: HTMLCanvasElement, color: boolean, metres = 0): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (metres) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres, 1 / metres);
  }
  return t;
}

/** The supplied photos are too dark or too colourful for tinting; pull them toward an even base colour. */
async function regrade(url: string, base: RGB, contrast: number, keepHue: number, metres: number): Promise<THREE.CanvasTexture> {
  const img = await new THREE.ImageLoader().loadAsync(url);
  const [c, g] = canvas(img.width, img.height);
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  let m0 = 0, m1 = 0, m2 = 0;
  for (let i = 0; i < d.length; i += 16) { m0 += d[i]!; m1 += d[i + 1]!; m2 += d[i + 2]!; }
  const k = 16 / d.length;
  m0 *= k; m1 *= k; m2 *= k;
  const mean = (m0 + m1 + m2) / 3;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, gr = d[i + 1]!, b = d[i + 2]!;
    const f = 1 + ((r + gr + b) / 3 / mean - 1) * contrast;
    d[i] = base[0] * f + (r - m0) * keepHue;
    d[i + 1] = base[1] * f + (gr - m1) * keepHue;
    d[i + 2] = base[2] * f + (b - m2) * keepHue;
  }
  g.putImageData(id, 0, 0);
  return canvasTexture(c, true, metres);
}

export function normalFrom(height: Float32Array, size: number, strength: number, metres: number): THREE.CanvasTexture {
  const [c, g] = canvas(size, size);
  const id = g.createImageData(size, size), m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + ((x + 1) & m)]! - height[y * size + ((x - 1) & m)]!) * strength;
    const dy = (height[((y + 1) & m) * size + x]! - height[((y - 1) & m) * size + x]!) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    id.data[i] = (-dx / l) * 127 + 128;
    id.data[i + 1] = (dy / l) * 127 + 128; // canvas y runs down, normal-map green runs up
    id.data[i + 2] = 127 / l + 128;
    id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return canvasTexture(c, false, metres);
}

const made: Partial<Record<'brick' | 'timber', { map: THREE.Texture; normalMap: THREE.Texture }>> = {};

/** Brick (8 x 26 per 2.1 m tile) or vertical boards (16 per 2 m tile), neutral so vertex colour can tint them. */
export function procedural(kind: 'brick' | 'timber'): { map: THREE.Texture; normalMap: THREE.Texture } {
  const known = made[kind];
  if (known) return known;
  const S = 1024, rnd = seeded(kind === 'brick' ? 91 : 17), h = new Float32Array(S * S);
  const [c, g] = canvas(S, S);
  const id = g.createImageData(S, S), d = id.data;
  const grain = Array.from({ length: 64 }, () => Array.from({ length: S }, () => rnd()));
  const tone = Array.from({ length: 512 }, () => rnd());
  const put = (i: number, v: number, warm: number) => {
    d[i * 4] = v + warm;
    d[i * 4 + 1] = v;
    d[i * 4 + 2] = v - warm;
    d[i * 4 + 3] = 255;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, fine = rnd();
    if (kind === 'brick') {
      const row = Math.floor((y / S) * 26), fy = (y / S) * 26 - row;
      const sx = (x / S) * 8 + (row % 2) * 0.5, colm = Math.floor(sx) % 8, fx = sx - Math.floor(sx);
      const e = Math.min(Math.min(fx, 1 - fx) * 262, Math.min(fy, 1 - fy) * 77) - 6; // millimetres in from the joint
      const inside = THREE.MathUtils.smoothstep(e, -1.5, 2.5), t = tone[row * 8 + colm]!;
      put(i, 214 * (1 - inside) + (178 + t * 34 - (tone[row * 8 + colm + 200]! > 0.9 ? 26 : 0)) * inside + (fine - 0.5) * 22, (t - 0.5) * 10 * inside);
      h[i] = inside * 1.0 + fine * 0.16;
    } else {
      const f = (x / S) * 16, n = Math.floor(f), fx = f - n, e = Math.min(fx, 1 - fx) * 125;
      const groove = THREE.MathUtils.smoothstep(e, 1.5, 6), row = grain[n * 4]!;
      const gx = Math.floor(fx * 62 + Math.sin((y / S) * Math.PI * 2 * (1 + (n % 3)) + n) * 2.2 + 64) % S;
      const line = row[gx]! * 0.65 + row[(gx * 7 + Math.floor(y / 128)) % S]! * 0.35;
      put(i, (176 + tone[n]! * 38 + (line - 0.5) * 46 + (fine - 0.5) * 10) * (0.34 + 0.66 * groove), (tone[n + 40]! - 0.5) * 8);
      h[i] = groove * 1.4 + line * 0.18;
    }
  }
  g.putImageData(id, 0, 0);
  const metres = kind === 'brick' ? 2.1 : 2;
  return (made[kind] = { map: canvasTexture(c, true, metres), normalMap: normalFrom(h, S, 1.1, metres) });
}

/** Top row: what you see through a near pane. Bottom row: whole windows with painted frames for far houses. */
function windowAtlas(): { map: THREE.Texture; emissiveMap: THREE.Texture } {
  const C = 256, [c, g] = canvas(C * 8, C * 2), [ec, eg] = canvas(C * 8, C * 2), rnd = seeded(5);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, ec.width, ec.height);
  const room = (x: number, y: number, v = 1) => {
    const a = g.createLinearGradient(0, y, 0, y + C);
    a.addColorStop(0, `rgb(${16 * v},${17 * v},${18 * v})`);
    a.addColorStop(0.7, `rgb(${30 * v},${28 * v},${26 * v})`);
    a.addColorStop(1, `rgb(${22 * v},${20 * v},${18 * v})`);
    g.fillStyle = a;
    g.fillRect(x, y, C, C);
    for (let i = 0; i < 5; i++) { // furniture and door shapes, barely visible
      g.fillStyle = `rgba(${rnd() > 0.5 ? '70,60,50' : '6,6,6'},${0.12 + rnd() * 0.2})`;
      const w = 30 + rnd() * 60, h = 60 + rnd() * 120;
      g.fillRect(x + rnd() * (C - w), y + C - h, w, h);
    }
  };
  const cloth = (x: number, y: number, w: number, h: number, alpha: number, rgb = '214,210,200') => {
    for (let i = 0; i < w; i++) {
      const fold = 0.72 + 0.2 * Math.sin(i * 0.33 + Math.sin(i * 0.071) * 3) + 0.08 * Math.sin(i * 0.9);
      g.fillStyle = `rgba(${rgb.split(',').map((v) => Math.round(+v * fold)).join(',')},${alpha})`;
      g.fillRect(x + i, y, 1, h);
    }
  };
  const blind = (x: number, y: number, h: number) => {
    g.fillStyle = '#bdb6a6';
    g.fillRect(x, y, C, h);
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.fillRect(x, y + h - 4, C, 4);
  };
  const slats = (x: number, y: number, h: number) => {
    for (let i = 0; i < h; i += 9) {
      g.fillStyle = '#a9a79f';
      g.fillRect(x, y + i, C, 6);
      g.fillStyle = '#6d6b66';
      g.fillRect(x, y + i + 5, C, 1);
    }
  };
  /** Net curtains: thin white cloth in soft folds, with a hem of lace. */
  const lace = (x: number, y: number, w: number, h: number, alpha: number) => {
    cloth(x, y, w, h, alpha, '232,232,228');
    for (let i = 0; i < w; i += 8) for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(20,20,22,${0.30 - k * 0.07})`; g.beginPath(); g.arc(x + i + 4 + (k % 2) * 4, y + h - 7 - k * 9, 2.2, 0, 7); g.fill(); }
    for (let i = 0; i < w; i += 16) { g.fillStyle = 'rgba(24,24,25,.85)'; g.beginPath(); g.arc(x + i, y + h + 1, 5, 0, 7); g.fill(); }
  };
  /** A pot on the sill with something green in it, or geraniums. */
  const potted = (x: number, y: number, size: number, bloom?: string) => {
    for (let i = 0; i < 34; i++) { g.fillStyle = i % 3 ? '#2c4a24' : '#44683a'; g.beginPath(); g.ellipse(x + (rnd() - 0.5) * 52 * size, y - 40 * size - rnd() * 46 * size, 9 * size, 5 * size, rnd() * 3, 0, 7); g.fill(); }
    if (bloom) for (let i = 0; i < 9; i++) { g.fillStyle = bloom; g.beginPath(); g.arc(x + (rnd() - 0.5) * 50 * size, y - 62 * size - rnd() * 34 * size, 5.5 * size, 0, 7); g.fill(); }
    g.fillStyle = rnd() > 0.5 ? '#9a5a41' : '#cfcac0'; g.beginPath(); g.moveTo(x - 17 * size, y - 32 * size); g.lineTo(x + 17 * size, y - 32 * size); g.lineTo(x + 12 * size, y); g.lineTo(x - 12 * size, y); g.fill();
  };
  /** Windows of homes in a small town: hardly any without curtains. */
  const homely = (kind: number, x: number, y: number) => {
    room(x, y, 1.5);
    if (kind === 0) { lace(x, y, C, 62, 0.92); cloth(x, y, 30, C, 0.9); cloth(x + C - 30, y, 30, C, 0.9); potted(x + 178, y + C, 0.95); }
    if (kind === 1) { cloth(x, y, C, C, 0.58, '230,230,226'); cloth(x, y, 66, C, 0.97, '205,190,160'); cloth(x + C - 66, y, 66, C, 0.97, '205,190,160'); }
    if (kind === 2) { cloth(x, y, C, C - 14, 0.8, '232,232,228'); lace(x, y + C - 60, C, 46, 0.35); }
    if (kind === 3) { cloth(x, y, C, C, 0.4, '226,226,222'); blind(x, y, C * 0.34); potted(x + 70, y + C, 0.8, '#b3222c'); }
    if (kind === 4) { lace(x, y, C, 84, 0.9); potted(x + 60, y + C, 1.05, '#c22a34'); potted(x + 132, y + C, 0.85); potted(x + 200, y + C, 1, '#d8788e'); }
    if (kind === 5) { cloth(x, y, C, C, 0.66, '222,214,196'); cloth(x, y, 52, C, 0.95, '150,96,70'); cloth(x + C - 52, y, 52, C, 0.95, '150,96,70'); }
    if (kind === 6) slats(x, y, C * 0.36);
    if (kind === 7) { lace(x, y, C, 54, 0.92); lace(x, y + 118, C, C - 124, 0.88); }
    const shade = g.createLinearGradient(0, y, 0, y + 40);
    shade.addColorStop(0, 'rgba(0,0,0,.6)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shade; g.fillRect(x, y, C, 40);
  };
  const inside = (kind: number, x: number, y: number) => {
    if (WEATHERED) { homely(kind, x, y); return; }
    room(x, y);
    if (kind === 1) { cloth(x, y, 74, C, 0.95); cloth(x + C - 74, y, 74, C, 0.95); }
    if (kind === 2) cloth(x, y, C, C, 0.62);
    if (kind === 3) blind(x, y, C * 0.42);
    if (kind === 4) {
      g.fillStyle = '#27351f';
      for (let i = 0; i < 46; i++) { g.beginPath(); g.ellipse(x + 78 + (rnd() - 0.5) * 84, y + 178 + (rnd() - 0.5) * 92, 15, 5, rnd() * 3, 0, 7); g.fill(); }
      g.fillStyle = '#7d4a35';
      g.fillRect(x + 60, y + 220, 36, 36);
      cloth(x + C - 46, y, 46, C, 0.9);
    }
    if (kind === 5) {
      g.fillStyle = 'rgba(120,92,62,.5)';
      g.fillRect(x, y, C, C);
      cloth(x, y, 52, C, 0.9, '196,164,116');
      cloth(x + C - 52, y, 52, C, 0.9, '196,164,116');
      const a = eg.createRadialGradient(x + 128, y + 92, 6, x + 128, y + 110, 180);
      a.addColorStop(0, 'rgb(255,214,150)');
      a.addColorStop(0.12, 'rgb(190,122,60)');
      a.addColorStop(1, 'rgb(64,34,14)');
      eg.fillStyle = a;
      eg.fillRect(x, y, C, C);
    }
    if (kind === 6) slats(x, y, C * 0.8);
    if (kind === 7) { cloth(x, y, 96, C, 0.92, '150,140,128'); }
    const sill = g.createLinearGradient(0, y, 0, y + 46);
    sill.addColorStop(0, 'rgba(0,0,0,.65)');
    sill.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sill;
    g.fillRect(x, y, C, 46);
  };
  for (let i = 0; i < 8; i++) inside(i, i * C, 0);
  const frames = ['#e4e2dc', '#e4e2dc', '#e4e2dc', '#4a3022', '#4a3022', '#2c2e31', '#2c2e31', '#e4e2dc'];
  const kinds = WEATHERED ? [0, 1, 2, 4, 2, 6, 3, 7] : [0, 1, 2, 0, 1, 0, 3, 5];
  frames.forEach((f, i) => {
    const x = i * C, y = C;
    inside(kinds[i]!, x, y);
    g.fillStyle = f;
    const t = 17;
    g.fillRect(x, y, C, t); g.fillRect(x, y + C - t, C, t); g.fillRect(x, y, t, C); g.fillRect(x + C - t, y, t, C);
    g.fillRect(x + C / 2 - t * 0.6, y, t * 1.2, C);
    if (i === 1 || i === 3) g.fillRect(x, y + 74, C, t * 0.8);
    if (kinds[i] === 5) { eg.fillStyle = '#000'; eg.fillRect(x, y, C, t); eg.fillRect(x, y + C - t, C, t); eg.fillRect(x, y, t, C); eg.fillRect(x + C - t, y, t, C); eg.fillRect(x + C / 2 - t * 0.6, y, t * 1.2, C); }
  });
  return { map: canvasTexture(c, true), emissiveMap: canvasTexture(ec, true) };
}

/** What windows mirror: evening sky above a ragged tree line. Real panes here face forest, not open sky. */
function forestReflection(sun: THREE.Vector3, light: SkyLight): THREE.DataTexture {
  const W = 1024, H = 512, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, rnd = seeded(33);
  const crowns = Array.from({ length: 150 }, () => ({ u: rnd(), w: 0.004 + rnd() * 0.011, h: 0.1 + rnd() * 0.26, r: rnd() }));
  const line = new Float32Array(W).fill(0.1), shade = new Float32Array(W);
  for (const t of crowns) for (let i = 0; i < W; i++) {
    let dx = Math.abs(i / W - t.u);
    dx = Math.min(dx, 1 - dx) / t.w;
    if (dx < 1) {
      const top = t.h * (1 - dx * dx * 0.55) - Math.abs(Math.sin(i * 1.7 + t.r * 9)) * 0.02;
      if (top > line[i]!) { line[i] = top; shade[i] = t.r; }
    }
  }
  for (let j = 0; j < H; j++) {
    const th = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(th), cr = Math.cos(th);
    for (let i = 0; i < W; i++) {
      const ph = ((i + 0.5) / W - 0.5) * Math.PI * 2, x = Math.cos(ph) * cr, z = Math.sin(ph) * cr;
      const o = (j * W + i) * 4;
      let r: number, g: number, b: number;
      if (y > line[i]!) {
        const round = Math.acos(THREE.MathUtils.clamp((x * sun.x + z * sun.z) / (Math.max(1e-4, cr) * Math.hypot(sun.x, sun.z)), -1, 1));
        [r, g, b] = skyAt(light, THREE.MathUtils.radToDeg(round), THREE.MathUtils.radToDeg(th));
      } else {
        const lit = 0.03 + 0.035 * shade[i]! + 0.03 * Math.max(0, y) + rnd() * 0.012, front = 1 + Math.max(0, -(x * sun.x + z * sun.z)) * 1.6;
        r = lit * 0.95 * front; g = lit * 1.0 * front; b = lit * 0.9 * front;
        if (y < 0.0) { r = 0.075; g = 0.08; b = 0.045; }
      }
      data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); data[o + 3] = half(1);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- footprints

const area2 = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

export function inside(p: P2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Drops repeated and in-line corners and returns the outline counter-clockwise. */
function clean(raw: P2[]): P2[] {
  let p = raw.map((q): P2 => [q[0], q[1]]);
  if (area2(p) < 0) p.reverse();
  for (let again = true; again && p.length > 3;) {
    again = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length]!, b = p[i]!, c = p[(i + 1) % p.length]!;
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const turn = Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / Math.max(1e-6, l1 * l2);
      if (l1 < 0.12 || (turn < 0.03 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0)) {
        p = p.filter((_, k) => k !== i);
        again = true;
        break;
      }
    }
  }
  return p;
}

export interface Rect { cx: number; cy: number; ax: number; ay: number; la: number; lb: number }

/** Smallest rectangle around the outline; a is its long axis, or with `turn` the short one. la and lb are half sizes. */
function minRect(p: P2[], turn = false): Rect {
  let best: Rect | undefined, bestA = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.3) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of p) {
      const u = q[0] * ux + q[1] * uy, v = q[1] * ux - q[0] * uy;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA - 1e-6) {
      bestA = A;
      const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, cx = mu * ux - mv * uy, cy = mu * uy + mv * ux;
      best = u1 - u0 >= v1 - v0
        ? { cx, cy, ax: ux, ay: uy, la: (u1 - u0) / 2, lb: (v1 - v0) / 2 }
        : { cx, cy, ax: -uy, ay: ux, la: (v1 - v0) / 2, lb: (u1 - u0) / 2 };
    }
  }
  const { cx, cy, ax, ay, la, lb } = best!;
  return turn ? { cx, cy, ax: -ay, ay: ax, la: lb, lb: la } : best!;
}

/** Outline moved outward by d (inward when negative), with limited mitres. */
function offset(p: P2[], d: number): P2[] {
  return p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length]!, c = p[(i + 1) % p.length]!;
    const n = (q: P2, r: P2): P2 => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[1] - q[1]) / l, -(r[0] - q[0]) / l]; };
    const m = n(a, b), k = n(b, c), s = Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]);
    return [b[0] + ((m[0] + k[0]) / s) * d, b[1] + ((m[1] + k[1]) / s) * d];
  });
}

// ---------------------------------------------------------------- what each house is

export type Wall = 'plaster' | 'timber' | 'brick';
type Mat = Wall | Skin | 'plain' | 'glass';

const list = (k: number, ...c: string[]) => c.map((s) => hex(s, k));
const RENDER = list(1, '#ded6c6', '#e3dccb', '#cdbfa6', '#d8c9a8', '#e8e6e0', '#c9c3b8', '#d9c4a4', '#cfd0c6', '#e6e0d0', '#beb4a4');
const WHITE = list(1, '#ebeae6', '#e8e7e2', '#e6e5df', '#d3d2cd', '#b4b3af');
const TIMBER = list(1.15, '#8f6844', '#6d4c33', '#8f897d', '#70402e', '#5b4a3c', '#4a3d34');
const PAINTED = list(1.1, '#c9b98a', '#8a9a86', '#a9764c', '#d8d5cb', '#7a4a34', '#9aa2a0');
const BRICK = list(1.4, '#946b5c', '#876055', '#cfc8b8', '#d4cdbd', '#bda684', '#785a50');
const CLAY: RGB[] = [[0.95, 0.92, 0.9], [0.8, 0.7, 0.67], [0.62, 0.5, 0.47], [0.52, 0.45, 0.44], [0.74, 0.6, 0.55]];
const SLATE: RGB[] = [[0.62, 0.62, 0.65], [0.5, 0.5, 0.53], [0.95, 0.94, 0.92], [0.72, 0.66, 0.62], [0.8, 0.8, 0.82]];
const WAVES = list(1, '#8a867f', '#94928c', '#85868a', '#7f8083', '#8d8d8a');
const SHEET = list(1, '#5c6468', '#3f4347', '#7b8184', '#5a3a30', '#6b2f28', '#8c9091');
const PALE = hex('#e9e8e4'), GRAPHITE = hex('#2b2d30');
const FRAMES = [PALE, hex('#efeeea'), hex('#4b3021'), GRAPHITE, hex('#6a4227')];
const DOORS = list(1, '#4b3021', '#2d3033', '#6d4526', '#28382f', '#5a2a22', '#6f7274');
const ZINC = hex('#9a9d9f'), CONCRETE = hex('#8d8a84'), DARK = hex('#1b1c1d'), STEEL = hex('#b9bcbd');

const FINE = 700; // metres from the eye: frames, gutters and sills farther away are much smaller than a dot of the picture
const NEAR = 90; // metres from the road (centre of the house) that still get modelled windows
type Zone = { u0: number; u1: number; y0: number; y1: number; wall: Wall; colour: RGB };

/** Everything decided about one house before any geometry is made; yards.ts lays out its plot from the same plan. */
export interface HousePlan {
  /** Its place in the list of this map. Never make up looks from it, that is what `own` is for. */
  index: number;
  /** The number its looks are made up from: a house that two maps have looks the same on both. */
  own: number;
  p: P2[];
  R: Rect;
  area: number;
  /** Metres from the loop. */
  d: number;
  near: boolean;
  fact?: HouseFact;
  look: Look;
  storeys: number;
  sh: number;
  attic: boolean;
  roof: RoofKind;
  /** Rectangles that together make up the outline, biggest first, for hipped roofs. */
  parts: Rect[];
  /** The same for gables, if there is more than one. */
  gables: Gable[];
  cover: 'clay' | 'slate' | 'sheet' | 'thatch';
  skin: Skin | 'plain';
  roofCol: RGB;
  pitch: number;
  over: number;
  parapet: number;
  wall: Wall;
  wallCol: RGB;
  level: boolean;
  accent?: { on: NonNullable<HouseFact['accent']>['on']; wall: Wall; colour: RGB; at?: [number, number][] };
  frame: RGB;
  trim: RGB;
  winW: number;
  winH: number;
  sill: number;
  spacing: number;
  wide: number;
  ground: { low: number; high: number };
  floor: number;
  top: number;
  /** `colour`: of its leaves, once it is built. */
  door?: { edge: number; col: number; u: number; w: number; e: number; n: number; outE: number; outN: number; colour?: RGB };
  garage?: { edge: number; u: number; w: number; e: number; n: number; outE: number; outN: number };
}

/** Window columns along a wall. */
function grid(h: Pick<HousePlan, 'look' | 'spacing'>, L: number): { n: number; full: number; at(k: number): number } {
  const margin = h.look === 'shed' ? 0.55 : 0.7, inner = L - 2 * margin;
  const n = h.look === 'shed' ? (L > 3 ? Math.max(1, Math.floor(L / 5)) : 0) : inner < 0.7 ? 0 : Math.max(1, Math.round(inner / h.spacing)), full = inner / Math.max(1, n);
  return { n, full, at: (k) => margin + (k + 0.5) * full };
}

/** Splits an outline into the few big rectangles that cover it. Empty when it is not that kind of shape. */
function wings(p: P2[], R: Rect, near: boolean): Rect[] {
  const square = rectangles(p, R);
  if (!square.length) return near ? slanted(p) : [];
  return square.map(([u0, u1, v0, v1]) => {
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2, la = (u1 - u0) / 2, lb = (v1 - v0) / 2, c = { cx: R.cx + R.ax * u - R.ay * v, cy: R.cy + R.ay * u + R.ax * v };
    return la >= lb ? { ...c, ax: R.ax, ay: R.ay, la, lb } : { ...c, ax: -R.ay, ay: R.ax, la: lb, lb: la };
  }).sort((a, b) => b.la * b.lb - a.la * a.lb);
}

/** The same for outlines whose wings stand at odd angles: the biggest rectangle along any wall, again and again. */
function slanted(p: P2[]): Rect[] {
  const S = 0.5, e0 = Math.min(...p.map((q) => q[0])), e1 = Math.max(...p.map((q) => q[0])), n0 = Math.min(...p.map((q) => q[1])), n1 = Math.max(...p.map((q) => q[1]));
  const cells: P2[] = [], out: Rect[] = [];
  for (let e = e0 + S / 2; e < e1; e += S) for (let n = n0 + S / 2; n < n1; n += S) if (inside(p, e, n)) cells.push([e, n]);
  let left = cells;
  const dirs: P2[] = [];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; if (l > 3 && !dirs.some((q) => Math.min(Math.abs(q[0] * d[0] + q[1] * d[1]), Math.abs(q[0] * d[1] - q[1] * d[0])) < 0.035)) dirs.push(d); });
  for (let k = 0; k < 6 && left.length > cells.length * 0.05; k++) {
    let best = 24, found: Rect | undefined;
    for (const [ax, ay] of dirs) {
      const uv = (q: P2): P2 => [q[0] * ax + q[1] * ay, q[1] * ax - q[0] * ay], c = p.map(uv);
      const u0 = Math.min(...c.map((q) => q[0])), v0 = Math.min(...c.map((q) => q[1])), nu = Math.floor((Math.max(...c.map((q) => q[0])) - u0) / S), nv = Math.floor((Math.max(...c.map((q) => q[1])) - v0) / S);
      const fresh = new Int32Array((nu + 1) * (nv + 1));
      for (const q of left) { const [u, v] = uv(q), i = Math.floor((u - u0) / S), j = Math.floor((v - v0) / S); if (i >= 0 && j >= 0 && i < nu && j < nv) fresh[(j + 1) * (nu + 1) + i + 1]!++; }
      for (let j = 1; j <= nv; j++) for (let i = 1; i <= nu; i++) fresh[j * (nu + 1) + i]! += fresh[j * (nu + 1) + i - 1]! + fresh[(j - 1) * (nu + 1) + i]! - fresh[(j - 1) * (nu + 1) + i - 1]!;
      const high = new Int32Array(nu);
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) { const u = u0 + (i + 0.5) * S, v = v0 + (j + 0.5) * S; high[i] = inside(c, u, v) ? high[i]! + 1 : 0; }
        for (let i = 0; i < nu; i++) {
          let h = high[i]!;
          for (let m = i; m < nu && h > 3; m++) {
            h = Math.min(h, high[m]!);
            if (m - i < 3 || h < 4) continue;
            const j0 = j + 1 - h, f = fresh[(j + 1) * (nu + 1) + m + 1]! - fresh[j0 * (nu + 1) + m + 1]! - fresh[(j + 1) * (nu + 1) + i]! + fresh[j0 * (nu + 1) + i]!;
            if (f > best) {
              best = f;
              // out to the wall it stops at
              const snap = (x: number, axis: 0 | 1) => { let y = x, d = 0.75; c.forEach((q, t) => { const r = c[(t + 1) % c.length]!; if (Math.abs(q[axis] - r[axis]) < 0.35 && Math.abs(q[1 - axis]! - r[1 - axis]!) > 1.5) { const w = (q[axis] + r[axis]) / 2; if (Math.abs(w - x) < d) { d = Math.abs(w - x); y = w; } } }); return y; };
              const a0 = snap(u0 + i * S, 0), a1 = snap(u0 + (m + 1) * S, 0), b0 = snap(v0 + j0 * S, 1), b1 = snap(v0 + (j + 1) * S, 1), u = (a0 + a1) / 2, v = (b0 + b1) / 2, la = (a1 - a0) / 2, lb = (b1 - b0) / 2, o = { cx: u * ax - v * ay, cy: u * ay + v * ax };
              found = la >= lb ? { ...o, ax, ay, la, lb } : { ...o, ax: -ay, ay: ax, la: lb, lb: la };
            }
          }
        }
      }
    }
    if (!found) break;
    const f = found;
    out.push(f);
    left = left.filter(([e, n]) => Math.abs((e - f.cx) * f.ax + (n - f.cy) * f.ay) > f.la + 0.3 || Math.abs((n - f.cy) * f.ax - (e - f.cx) * f.ay) > f.lb + 0.3);
  }
  return left.length > cells.length * 0.09 ? [] : out;
}

function rectangles(p: P2[], R: Rect): [number, number, number, number][] {
  const q = p.map(([e, n]): P2 => [(e - R.cx) * R.ax + (n - R.cy) * R.ay, -(e - R.cx) * R.ay + (n - R.cy) * R.ax]);
  let skew = 0, round = 0;
  q.forEach((a, i) => { const b = q[(i + 1) % q.length]!, du = Math.abs(b[0] - a[0]), dv = Math.abs(b[1] - a[1]), l = Math.hypot(du, dv); round += l; if (Math.min(du, dv) > 0.16 * l) skew += l; });
  if (skew > round * 0.2) return [];
  const lines = (v: number[]) => { const s = [...v].sort((a, b) => a - b), out: number[][] = []; for (const x of s) { const g = out[out.length - 1]; if (g && x - g[0]! < 0.8) g.push(x); else out.push([x]); } return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length); };
  const us = lines(q.map((a) => a[0])), vs = lines(q.map((a) => a[1])), nu = us.length - 1, nv = vs.length - 1;
  if (nu < 1 || nv < 1) return [];
  const on = Array.from({ length: nu }, (_, i) => Array.from({ length: nv }, (_, j) => inside(q, (us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2)));
  const done = on.map((c) => c.map((x) => !x)), out: [number, number, number, number][] = [];
  for (let round2 = 0; round2 < 6; round2++) {
    let best = 4, pick4: [number, number, number, number] | undefined;
    for (let i0 = 0; i0 < nu; i0++) for (let j0 = 0; j0 < nv; j0++) {
      let j1 = nv;
      for (let i1 = i0; i1 < nu; i1++) {
        let j = j0;
        while (j < j1 && on[i1]![j]) j++;
        j1 = j;
        if (j1 <= j0) break;
        const w = us[i1 + 1]! - us[i0]!, t = vs[j1]! - vs[j0]!;
        if (Math.min(w, t) < 1.6) continue;
        let fresh = 0;
        for (let a = i0; a <= i1; a++) for (let b = j0; b < j1; b++) if (!done[a]![b]) fresh += (us[a + 1]! - us[a]!) * (vs[b + 1]! - vs[b]!);
        const score = fresh + w * t * 0.02;
        if (fresh > 3 && score > best) { best = score; pick4 = [i0, i1 + 1, j0, j1]; }
      }
    }
    if (!pick4) break;
    const [a0, a1, b0, b1] = pick4;
    for (let a = a0; a < a1; a++) for (let b = b0; b < b1; b++) done[a]![b] = true;
    out.push([us[a0]!, us[a1]!, vs[b0]!, vs[b1]!]);
  }
  let left = 0, all = 0;
  on.forEach((c, i) => c.forEach((x, j) => { const a = (us[i + 1]! - us[i]!) * (vs[j + 1]! - vs[j]!); if (x) { all += a; if (!done[i]![j]) left += a; } }));
  return left > all * 0.07 ? [] : out;
}

const planned = new WeakMap<object, HousePlan[]>();

/** One plan per mapped building, the same on every load. */
export function planHouses(ctx: WorldContext): HousePlan[] {
  const known = planned.get(ctx.meta);
  if (known) return known;
  const { meta, route, heightAt, paving } = ctx, plans: HousePlan[] = [];
  const road = Array.from({ length: Math.floor(route.count / 4) }, (_, i): P2 => [route.data.x[i * 4]!, route.data.n[i * 4]!]);
  meta.buildings.forEach((src, index) => {
    const p = clean(src.p);
    if (p.length < 3) return;
    const own = src.i ?? index, rnd = seeded(own + 1), R = minRect(p, src.fact?.turn), area = Math.abs(area2(p)) / 2, boxy = area / Math.max(1, 4 * R.la * R.lb), fact = factFor(src.p, src.use, area, src.fact);
    const mapped = Math.max(1, Math.round((src.h - 0.4) / 2.9)), roll = rnd(), near = src.d <= NEAR;
    const look: Look = fact?.look ?? (mapped === 1 && area < 60 ? 'shed' : mapped >= 5 ? 'block' : mapped >= 4 || area >= 380 ? 'institution'
      : mapped === 1 ? (roll < 0.6 ? 'cottage' : 'eighties')
      : boxy < 0.8 ? (roll < 0.62 ? 'villa' : 'modern') : area < 80 ? (roll < 0.6 ? 'cottage' : 'eighties') : roll < 0.36 ? 'villa' : roll < 0.66 ? 'eighties' : roll < 0.84 ? 'modern' : 'cottage');

    // ---- storeys: most footprints carry no height, so "two floors" may just as well be one and a used attic
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), r5 = rnd(), r6 = rnd(), r7 = rnd();
    let storeys = fact?.storeys ?? mapped, attic = fact?.attic ?? false;
    if (!fact && mapped === 2 && (look === 'eighties' ? r1 < 0.68 : look === 'cottage' ? r1 < 0.8 : false)) { storeys = 1; attic = true; }
    if (!fact && mapped === 1 && look !== 'shed') attic = r1 < 0.6;
    const sh = fact?.storeyHeight ?? { villa: 3.05, eighties: 2.8, modern: 3.05, cottage: 2.65, shed: 2.45, institution: 3.2, block: 2.85 }[look];

    // ---- roof
    let roof: RoofKind = fact?.roof ?? (look === 'villa' ? 'hip' : look === 'eighties' ? (r2 < 0.5 ? 'gable' : r2 < 0.82 ? 'halfhip' : attic ? 'mansard' : 'hip') : look === 'modern' ? (boxy > 0.88 && r2 < 0.3 ? 'gable' : r2 < 0.78 ? 'flat' : 'slab')
      : look === 'cottage' ? (r2 < 0.8 ? 'gable' : 'halfhip') : look === 'shed' ? (r2 < 0.8 ? 'gable' : 'flat') : look === 'institution' ? (r2 < 0.3 && storeys < 4 ? 'hip' : 'flat') : 'flat');
    // Somebody saw this roof: then the main part and each wing have a gable, and nothing else is put in its place.
    const winged = (roof === 'gable' || roof === 'halfhip') && boxy < 0.82 && fact?.roof ? wings(p, R, true) : [], main = winged.length ? mainGable(winged, R, fact?.turn) : R;
    if ((roof === 'gable' || roof === 'halfhip') && boxy < 0.82 && !fact?.roof) roof = 'hip';
    const parts = roof === 'hip' || (roof === 'mansard' && boxy < 0.93) ? wings(p, R, src.d < 160) : [];
    if (!parts.length && fact?.roof && (roof === 'hip' || roof === 'mansard' && boxy < 0.93)) parts.push(R); // one over all of it, as it was seen
    if (roof === 'mansard' && boxy < 0.93 && !parts.length) roof = 'slab';
    if (roof === 'hip' && !parts.length) roof = look === 'modern' ? 'flat' : 'slab';
    if (roof === 'flat' || roof === 'slab') attic = false;
    const half = parts.length ? Math.max(...parts.map((q) => q.lb)) : main.lb;
    const cover = fact?.cover ?? (look === 'modern' ? 'sheet' : look === 'shed' ? (r3 < 0.55 ? 'sheet' : 'slate') : look === 'institution' ? (r3 < 0.7 ? 'sheet' : 'slate') : look === 'villa' ? (r3 < 0.6 ? 'slate' : 'clay') : r3 < 0.5 ? 'clay' : r3 < 0.75 ? 'slate' : 'sheet');
    const skin = skinOf(cover, fact?.roofColour ?? (look === 'villa' ? '#505052' : undefined));
    const roofCol = fact?.roofColour ? tint(fact.roofColour, skin) : skin === 'waves' ? pick(r4, WAVES) : look === 'villa' ? (cover === 'slate' ? pick(r4, SLATE.slice(0, 2)) : pick(r4, CLAY.slice(1, 5))) : look === 'modern' ? SHEET[1]! : pick(r4, cover === 'clay' ? CLAY : cover === 'slate' ? SLATE : SHEET);
    const degrees = fact?.pitch ?? { villa: 22 + r5 * 7, eighties: attic ? 41 + r5 * 7 : 30 + r5 * 8, modern: 38 + r5 * 6, cottage: attic ? 40 + r5 * 8 : 28 + r5 * 8, shed: 18 + r5 * 12, institution: 14 + r5 * 8, block: 15 }[look];
    const pitch = Math.min(Math.tan(THREE.MathUtils.degToRad(degrees)), (degrees > 60 ? 9.5 : attic ? 5.6 : 4.4) / half); // steeper ones are all roof

    const gables = winged.length ? gablesOf(main, winged.slice(1), pitch, attic && !!fact?.extras?.includes('dormers'), (e, n) => inside(p, e, n)) : [];

    // ---- walls
    const wall: Wall = fact?.wall ?? (look === 'villa' ? (r6 < 0.8 ? 'plaster' : 'brick') : look === 'eighties' ? (r6 < 0.48 ? 'brick' : r6 < 0.92 ? 'plaster' : 'timber') : look === 'modern' ? (r6 < 0.72 ? 'plaster' : r6 < 0.86 ? 'brick' : 'timber')
      : look === 'cottage' ? (r6 < 0.6 ? 'timber' : 'plaster') : look === 'shed' ? (r6 < 0.6 ? 'timber' : r6 < 0.75 ? 'brick' : 'plaster') : look === 'block' ? (r6 < 0.4 ? 'brick' : 'plaster') : r6 < 0.3 ? 'brick' : 'plaster');
    const wallCol = fact?.colour ? painted(fact.colour, wall) : wall === 'plaster' ? pick(r7, look === 'modern' ? WHITE : look === 'block' || look === 'institution' ? [...WHITE.slice(2), RENDER[5]!, RENDER[0]!] : RENDER)
      : wall === 'timber' ? pick(r7, look === 'cottage' ? PAINTED : TIMBER) : look === 'modern' ? pick(r7, [BRICK[5]!, hex('#5d5a58', 1.3)]) : grand(look) ? pick(r7, BRICK.slice(2, 5)) : pick(r7, BRICK);
    const a0 = rnd(), a1 = rnd(), a2 = rnd();
    let accent: HousePlan['accent'] = fact?.accent ? { on: fact.accent.on, wall: fact.accent.wall, colour: painted(fact.accent.colour, fact.accent.wall), ...(fact.accent.at && { at: fact.accent.at }) } : undefined;
    if (!fact) {
      if (look === 'modern' && storeys > 1 && a0 < 0.6) accent = { on: a1 < 0.6 ? 'top' : 'base', wall: a2 < 0.75 ? 'timber' : 'brick', colour: a2 < 0.75 ? pick(a1, TIMBER) : hex('#6a6765', 1.3) };
      else if ((look === 'eighties' || look === 'cottage') && wall !== 'timber' && a0 < 0.5) accent = { on: 'attic', wall: 'timber', colour: pick(a1, TIMBER) };
      else if (look === 'institution' && a0 < 0.4) accent = { on: a1 < 0.5 ? 'bands' : 'piers', wall: a1 < 0.5 ? 'plaster' : 'brick', colour: a1 < 0.5 ? hex('#8a857c') : pick(a2, BRICK.slice(0, 5)) };
    }
    const frame = fact?.frames ? hex(fact.frames) : look === 'modern' ? GRAPHITE : grand(look) || look === 'cottage' ? PALE : pick(rnd(), FRAMES);
    const trim = look === 'modern' || fact?.windows === 'church' ? hex('#35373a') : cover === 'slate' && look === 'villa' ? pick(rnd(), [hex('#3b3430'), hex('#e0ddd4'), hex('#3d3f42')]) : pick(rnd(), [hex('#e6e4de'), hex('#4b3021'), hex('#6a4227')]);
    const w0 = rnd(), tall = fact?.windows === 'tall';
    const winW = tall ? 1.5 : { villa: 1.35, eighties: 1.45, modern: 1.6, cottage: 1, shed: 0.8, institution: 1.75, block: 1.5 }[look] + w0 * (look === 'shed' || look === 'cottage' ? 0.2 : 0.4);
    const winH = tall ? 1.95 : { villa: 1.5, eighties: 1.4, modern: 1.55, cottage: 1.25, shed: 0.6, institution: 1.65, block: 1.4 }[look], sill = tall ? 0.55 : { villa: 0.85, eighties: 0.85, modern: 0.75, cottage: 0.75, shed: 1.15, institution: 0.85, block: 0.85 }[look];
    const spacing = fact?.extras?.includes('bays') ? 4.4 : { villa: 3, eighties: 2.9, modern: 3, cottage: 2.4, shed: 3, institution: 3.05, block: 3 }[look] + rnd() * 0.5;

    // ---- levels
    let low = src.z, high = src.z;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]!, n = near ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)) : 1;
      for (let k = 0; k < n; k++) { const g = heightAt(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n); low = Math.min(low, g); high = Math.max(high, g); }
    });
    const floor = fact?.over !== undefined ? low + fact.over : look === 'shed' ? high + 0.08 : low + { villa: 0.42, eighties: 0.7, modern: 0.22, cottage: 0.45, shed: 0, institution: 0.55, block: 0.8 }[look] + (high - low) * 0.75;
    const top = floor + storeys * sh + (attic && roof !== 'mansard' ? 0.45 : roof === 'hip' ? 0.12 : 0);
    const h: HousePlan = {
      index, own, p, R, area, d: src.d, near, look, storeys, sh, attic, roof, parts, gables, cover, skin, roofCol, pitch, over: look === 'shed' ? 0.25 : roof === 'hip' ? (look === 'villa' ? 0.62 : 0.45) : 0.42,
      parapet: fact?.parapet ?? (look === 'shed' ? 0.14 : 0.38), wall, wallCol, level: fact?.level ?? (look === 'cottage' ? rnd() < 0.7 : rnd() < 0.35), frame, trim, winW, winH, sill, spacing,
      wide: fact?.windows === 'wide' ? 0.75 : look === 'modern' ? 0.5 : look === 'villa' ? 0.24 : 0, ground: { low, high }, floor, top, ...(fact ? { fact } : {}), ...(accent ? { accent } : {}),
    };

    // ---- the front door faces the road; the garage faces whatever paving comes closest
    if (near && !(fact?.windows === 'church' && !fact.extras?.includes('porch'))) {
      let to: P2 = road[0]!, best = Infinity;
      for (const q of road) { const d = (q[0] - R.cx) ** 2 + (q[1] - R.cy) ** 2; if (d < best) { best = d; to = q; } }
      const l = Math.hypot(to[0] - R.cx, to[1] - R.cy), tx = (to[0] - R.cx) / l, ty = (to[1] - R.cy) / l;
      let score = -Infinity, drive = 2.6;
      const wantGarage = fact?.door !== false && (fact?.extras?.includes('garage') || (!fact && area > 105 && look !== 'cottage' && !grand(look) && rnd() < 0.6) || (look === 'shed' && roof !== 'arch' && area > 15));
      const spots = p.map((a, i) => {
        const b = p[(i + 1) % p.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), oe = (b[1] - a[1]) / L, on = -(b[0] - a[0]) / L;
        return { a, b, L, oe, on, i, u: (x: number): P2 => [a[0] + ((b[0] - a[0]) * x) / L, a[1] + ((b[1] - a[1]) * x) / L] };
      });
      const close = meta.buildings.filter((o, j) => j !== index && Math.abs(o.p[0]![0] - R.cx) < 90 && Math.abs(o.p[0]![1] - R.cy) < 90);
      const free = (s: (typeof spots)[number], u: number, d: number) => { const m = s.u(u); return !close.some((o) => inside(o.p, m[0] + s.oe * d, m[1] + s.on * d)) && !inside(p, m[0] + s.oe * d, m[1] + s.on * d); };
      if (wantGarage) for (const s of spots) {
        const w = Math.min(look === 'shed' ? 2.5 : area > 220 && s.L > 8 ? 4.6 : 2.7, s.L - 0.8);
        if (w < 2.1) continue;
        for (const u of [w / 2 + 0.6, s.L - w / 2 - 0.6, s.L / 2]) {
          const m = s.u(u), lift = floor - heightAt(m[0], m[1]);
          if (lift > 0.75 || lift < -0.1 || !free(s, u, 1.5)) continue;
          const g = Math.min(paving.asphaltGap(m[0] + s.oe * 2.5, m[1] + s.on * 2.5), paving.asphaltGap(m[0] + s.oe * 5, m[1] + s.on * 5)) + (s.oe * tx + s.on * ty < -0.3 ? 0.8 : 0);
          if (g < drive) { drive = g; h.garage = { edge: s.i, u, w, e: m[0], n: m[1], outE: s.oe, outN: s.on }; }
        }
      }
      const known = fact?.door;
      if (known !== false) for (const s of spots) {
        if (s.L < 2.3 || (look === 'shed' && h.garage)) continue;
        const g = grid(h, s.L);
        if (!g.n) continue;
        for (const col of known ? Array.from({ length: g.n }, (_, k) => k) : g.n > 2 ? [Math.floor(g.n / 2), 0, g.n - 1] : [0, g.n - 1]) {
          const u = g.at(col), m = s.u(u), lift = floor - heightAt(m[0], m[1]);
          if (h.garage?.edge === s.i && Math.abs(h.garage.u - u) < h.garage.w / 2 + 1) continue;
          if (!free(s, u, 1.2)) continue;
          const v = known ? -Math.hypot(m[0] - known[0], m[1] - known[1]) : (s.oe * tx + s.on * ty) * 3 + Math.min(s.L, 9) * 0.16 - Math.max(0, lift - 0.8) * 2.5 - Math.max(0, 0.02 - lift) * 12 - (col === Math.floor(g.n / 2) ? 0 : 0.2);
          if (v > score) { score = v; h.door = { edge: s.i, col, u, w: grand(look) ? 1.8 : 1.02, e: m[0], n: m[1], outE: s.oe, outN: s.on }; }
        }
      }
    }
    plans.push(h);
  });
  planned.set(ctx.meta, plans);
  return plans;
}

const grand = (l: Look) => l === 'institution' || l === 'block';
/** A colour seen in life, as a multiplier over the tile picture it will cover. */
/** The loops round Kazlų Rūda, where most roofs and boards have stood in the rain for forty years. */
const WEATHERED = MAP.place === 'Kazlų Rūda';
/** What a roof is drawn with. `waves`: corrugated sheets of asbestos cement, which is what "slate" means on a grey roof in the country; `tin`: sheet metal. */
type Skin = 'clay' | 'slate' | 'waves' | 'tin';
const skinOf = (cover: 'clay' | 'slate' | 'sheet' | 'thatch', colour?: string): Skin | 'plain' => {
  if (cover === 'thatch' || !WEATHERED) return cover === 'clay' || cover === 'slate' ? cover : 'plain';
  if (cover !== 'slate') return cover === 'clay' ? 'clay' : 'tin';
  const n = colour ? parseInt(colour.slice(1), 16) : 0x8a8a8a, c = [n >> 16, (n >> 8) & 255, n & 255], light = Math.max(...c);
  return light > 0x68 && light - Math.min(...c) < 0x30 ? 'waves' : 'slate'; // dark and brown ones are tiles or shingles
};
function tint(c: string, skin: Skin | 'plain'): RGB {
  const t = hex(c); if (skin !== 'clay' && skin !== 'slate') return t;
  const b = skin === 'clay' ? hex('#96523a') : hex('#686664');
  return [t[0] / b[0], t[1] / b[1], t[2] / b[2]].map((v) => 0.35 + v * 0.45) as RGB;
}

interface Opening { u0: number; u1: number; y0: number; y1: number; kind: 'window' | 'french' | 'door' | 'garage'; cell: number; level: number; bay?: boolean; /** Ends in half a circle above `y1`. */ round?: boolean }

// ---------------------------------------------------------------- the builder

/** Houses beside the road that come and go together, and the middle of them. */
interface Row { slots: number[]; meshes: THREE.Mesh[] | null; x: number; z: number }
/** Metres before the rider where they are made, metres behind where they go, and the size of the square whose houses go together. */
const PHONE = { ahead: 450, behind: 600, size: 96 }, DESK = { ahead: 900, behind: 1150, size: 160 };
/** So many houses with frames and gutters a computer keeps all at once. A way through towns has four times as many, which would take a gigabyte. */
const KEPT = 1500;

export async function buildBuildings(ctx: WorldContext): Promise<WorldPart> {
  const { heightAt } = ctx, plans = planHouses(ctx);
  const tex = (n: string, k: string, m: number) => {
    const t = ctx.texture(`/assets/tex/${n}_${k}.jpg`, 'data');
    t.repeat.set(1 / m, 1 / m);
    return t;
  };
  const [plasterMap, clayMap, slateMap] = await Promise.all([
    regrade('/assets/tex/white_plaster_02_diffuse.jpg', [238, 237, 234], 0.15, 0, 3),
    regrade('/assets/tex/clay_roof_tiles_02_diffuse.jpg', [150, 82, 58], 0.62, 0.3, 4),
    regrade('/assets/tex/grey_roof_tiles_diffuse.jpg', [104, 102, 100], 0.8, 0.12, 4.2),
  ]);
  const surface = (n: string, map: THREE.Texture, m: number, bump: number) => {
    const arm = tex(n, 'arm', m);
    return new THREE.MeshStandardMaterial({ map, normalMap: tex(n, 'nor_gl', m), aoMap: arm, roughnessMap: arm, aoMapIntensity: n.startsWith('white') ? 0.35 : 1, normalScale: new THREE.Vector2(bump, bump), vertexColors: true });
  };
  const atlas = windowAtlas();
  const materials: Record<Mat, THREE.MeshStandardMaterial> = {
    plaster: surface('white_plaster_02', plasterMap, 3, 0.55),
    clay: surface('clay_roof_tiles_02', clayMap, 4, 1.1),
    slate: surface('grey_roof_tiles', slateMap, 4.2, 1.1),
    waves: new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true }),
    tin: new THREE.MeshStandardMaterial({ roughness: 0.52, vertexColors: true }),
    brick: new THREE.MeshStandardMaterial({ ...procedural('brick'), roughness: 0.88, vertexColors: true }),
    timber: new THREE.MeshStandardMaterial({ ...procedural('timber'), roughness: 0.78, vertexColors: true }),
    plain: new THREE.MeshStandardMaterial({ roughness: 0.55, vertexColors: true }),
    glass: new THREE.MeshPhysicalMaterial({
      ...atlas, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.05, ior: 2, vertexColors: true, envMap: onPhone() ? null : forestReflection(ctx.sunDir, ctx.sky.light), envMapIntensity: 1.5,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }),
  };
  for (const [name, m] of Object.entries(materials)) {
    m.name = `building-${name}`;
    ctx.patch(m);
  }
  plastered(materials.plaster, 3); bricked(materials.brick, 2.1); tiled(materials.clay, 4, WEATHERED); tiled(materials.slate, 4.2, WEATHERED);
  if (WEATHERED) { boarded(materials.timber, 2); corrugated(materials.waves); tinned(materials.tin); }

  const chunks = new Map<string, Buf>();
  const bufAt = (near: boolean) => {
    const key = near ? 'near' : 'far';
    return (m: Mat): Buf => {
      const k = `${m}|${key}`;
      let b = chunks.get(k);
      if (!b) chunks.set(k, (b = new Buf()));
      return b;
    };
  };
  const boxes = plans.map((h) => [Math.min(...h.p.map((q) => q[0])), Math.min(...h.p.map((q) => q[1])), Math.max(...h.p.map((q) => q[0])), Math.max(...h.p.map((q) => q[1]))] as const);

  const halls = plans.some((h) => h.fact?.extras?.some((k) => k === 'hall' || k === 'docks')) ? await import('./halls') : null;
  const church = plans.some((h) => h.fact?.extras?.includes('church')) ? await import('./church') : null; // only one map has it
  const trifles = WEATHERED && !small() ? await import('./trifles') : null, poles = trifles ? (ctx.paving.info.poles ?? []).filter((q) => (q.wires ?? 4) > 0) : [];
  /** Drawn with frames, gutters and all that. A phone does so only for houses beside the road. */
  const fine = (h: HousePlan) => h.near && (!onPhone() || h.d < 50);
  const raise = (h: HousePlan, slot: number) => {
    const { p, floor, top, sh, storeys, look, fact, pitch, wallCol, trim, frame: frameCol } = h, R: Rect = h.gables[0] ?? h.R, near = fine(h), rnd = seeded(h.own + 7001), A = h.area;
    const buf = bufAt(near), shed = look === 'shed', big = grand(look), modern = look === 'modern', extra = (k: NonNullable<HouseFact['extras']>[number]) => fact?.extras?.includes(k) ?? false;
    const told = pick(rnd(), [CONCRETE, hex('#77736c'), hex('#5e5a55'), hex('#8d8172')]), plinthCol = fact?.plinth ? hex(fact.plinth) : told, gutterCol = modern ? GRAPHITE : pick(rnd(), [ZINC, trim, hex('#4a2f22'), hex('#2f3134')]);
    const uvOff = Math.floor(rnd() * 3), surround = look === 'cottage' ? PALE : look === 'villa' && !fact && rnd() < 0.3 ? hex('#e4dfd2') : undefined;
    // Shops, schools, halls and sheds have no net curtains.
    const office = WEATHERED && (look === 'institution' || look === 'shed' || fact?.windows === 'ribbon');
    const own_ = near && !!trifles?.homely(h);
    const box0 = boxes[slot]!, neighbours = near ? plans.filter((_, j) => { const b = boxes[j]!; return j !== slot && b[0] < box0[2] + 2 && b[2] > box0[0] - 2 && b[1] < box0[3] + 2 && b[3] > box0[1] - 2; }) : [];
    const blockedAt = (e: number, n: number) => inside(p, e, n) || neighbours.some((o) => inside(o.p, e, n));
    if (extra('church') && Math.hypot(R.cx - 4655, R.cy - 910) < 25) { // Kazlų Rūda: the front looks east, away from the road
      const e = 4673.18, n = 907.97, out = [0.99484, -0.10147] as const, ys = [[0, 0], [-7.8, -4], [7.8, -4], [0, -35]].map(([u, w]) => heightAt(e - out[1] * u! + out[0] * w!, n + out[0] * u! + out[1] * w!));
      church?.paleChurch(buf, Frame.facing(e, n, Math.max(...ys) - 0.1, ...out));
      return;
    }
    if (extra('church')) { // the wooden one of Bagotoji, whose towers stand at the road
      const [a, b] = [[-4534.44, -2070.69], [-4543.6, -2083.81]] as const, e = (a[0] + b[0]) / 2, n = (a[1] + b[1]) / 2;
      church?.woodenChurch(buf, Frame.facing(e, n, Math.max(heightAt(e, n), heightAt(...a), heightAt(...b)), a[1] - b[1], b[0] - a[0]));
      return;
    }
    const slope = h.ground.high - h.ground.low, base = h.ground.low - 0.6;
    // On a steep plot the lower floor shows on the downhill side instead of a tall blank plinth.
    const cellar = near && !shed && slope > 1.9 && h.fact?.over === undefined, plinthTop = cellar ? h.ground.low + 0.5 : floor - 0.08;

    // ---- roof surface over the walls
    const bx = -R.ay, by = R.ax, arch = h.roof === 'arch', gambrel = MAP.wild && h.roof === 'mansard', bent = arch || gambrel, gabled = bent || h.roof === 'gable' || h.roof === 'halfhip', flat = h.roof === 'flat';
    const across = (e: number, n: number) => (e - R.cx) * bx + (n - R.cy) * by;
    const step = Math.min(0.95, R.lb * 0.3), knee = 2.2; // of a mansard: how far in and how high its steep part ends
    const rise = arch ? R.lb : gambrel ? knee + (R.lb - step) * 0.5 : R.lb * pitch, clip = h.roof === 'halfhip' ? rise * 0.55 : rise;
    const ARCH: P2[] = gambrel ? [[R.lb, 0], [R.lb - step, knee], [0, rise], [step - R.lb, knee], [-R.lb, 0]] : Array.from({ length: 23 }, (_, k): P2 => [R.lb * Math.cos((k * Math.PI) / 22), rise * Math.sin((k * Math.PI) / 22)]);
    const under = (v: number) => gambrel ? top + (R.lb - Math.abs(v) < step ? (Math.max(0, R.lb - Math.abs(v)) / step) * knee : knee + (R.lb - step - Math.abs(v)) * 0.5) : arch ? top + rise * Math.sqrt(Math.max(0, 1 - (v / R.lb) ** 2)) : top + Math.min(clip, Math.max(0, R.lb - Math.abs(v)) * pitch);
    const wallTop = flat ? top + h.parapet : top;
    const local = (u: number, v: number, y: number, Q: Rect = R): V3 => [Q.cx + Q.ax * u - Q.ay * v, y, -(Q.cy + Q.ay * u + Q.ax * v)];

    const edges = p.map((a, i) => { const b = p[(i + 1) % p.length]!; return { a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
    const ending = edges.map((q) => (h.gables.length && q.L > 0.05 ? onWall(h.gables, q.a, q.b) : []));
    /** How high a gable makes its end wall, `v` metres beside the ridge. */
    const gableTop = (o: OnWall, v: number) => top + o.g.lift + (o.side ? 0 : Math.min(o.main ? clip : 1e9, Math.max(0, o.g.lb - Math.abs(v)) * o.g.pitch));
    const longest = edges.reduce((m, e, i) => (e.L > edges[m]!.L ? i : m), 0);
    const barRail = modern ? rnd() < 0.5 : rnd() < 0.7, railCol = barRail ? DARK : pick(rnd(), [mul(wallCol, 0.95), hex('#b9b6ae'), hex('#7d5b41')]);
    // One balcony per house, two or three on bigger blocks.
    const balconyWall = near && !shed && storeys > 1 && !extra('cross') && !extra('bays') && !extra('loggias') && ((rnd() < (big ? 0.3 : 0.55) && !(fact?.windows === 'tall' && look === 'institution')) || extra('balcony')) ? (big ? longest : pick(rnd(), edges.map((e, i) => ({ e, i })).filter((q) => q.e.L > 5).map((q) => q.i))) : -1;

    const gated = extra('docks') && halls ? halls.gates(edges, ctx.paving.info.made ?? []) : [];

    // ================================================================ walls
    edges.forEach(({ a, b, L }, i) => {
      if (L < 0.05) return;
      const dx = (b[0] - a[0]) / L, dn = (b[1] - a[1]) / L;
      const f = new Frame([a[0], 0, -a[1]], [dx, 0, -dn], [0, 1, 0]);
      const at = (u: number): P2 => [a[0] + dx * u, a[1] + dn * u];
      const vA = across(a[0], a[1]), vB = across(b[0], b[1]), winged = h.gables.length > 0, here = ending[i]!;
      const topAt = winged ? (u: number) => here.reduce((m, o) => Math.max(m, gableTop(o, o.from + ((o.to - o.from) * u) / L)), top) : gabled ? (u: number) => under(vA + ((vB - vA) * u) / L) : () => wallTop;
      const cuts: number[] = [];
      for (const o of here) if (!o.side) for (const v of [0, o.g.lb, -o.g.lb, ...(o.main ? [o.g.lb - clip / pitch, clip / pitch - o.g.lb] : [])]) if ((o.from - v) * (o.to - v) < -1e-6) cuts.push(((v - o.from) / (o.to - o.from)) * L);
      if (gabled && !winged) for (const v of bent ? ARCH.map((q) => q[0]) : [0, R.lb, -R.lb, R.lb - clip / pitch, clip / pitch - R.lb]) if ((vA - v) * (vB - v) < -1e-6) cuts.push(((v - vA) / (vB - vA)) * L);
      // The highest gable over this wall, and where its ridge meets it.
      const over = here.filter((o) => !o.side && o.from * o.to < 0).sort((m, o) => gableTop(o, 0) - gableTop(m, 0))[0];
      const ridge = winged ? (over ? (-over.from / (over.to - over.from)) * L : -1) : gabled && vA * vB < 0 ? (-vA / (vB - vA)) * L : -1;

      // ---- openings
      const open: Opening[] = [], zones: Zone[] = [], g = grid(h, L);
      const ground = (u: number) => heightAt(at(u)[0], at(u)[1]);
      const clear = (u: number) => !blockedAt(at(u)[0] + dn * 0.8, at(u)[1] - dx * 0.8);
      const gates = gated[i] ?? [];
      const bays = extra('ribs') && L > 4; // ribs from the ground to the roof, and all between two of them is window with a field of brick below
      const cell = () => { const r = rnd(); if (office) return r < 0.82 ? 6 : r < 0.9 ? 3 : 1; return r < 0.3 ? 0 : r < 0.5 ? 1 : r < 0.62 ? 2 : r < 0.72 ? 3 : r < 0.8 ? 4 : r < 0.83 ? 5 : r < 0.92 ? 6 : 7; };
      const door = h.door?.edge === i ? h.door : undefined, garage = h.garage?.edge === i ? h.garage : undefined;
      const traits = Array.from({ length: g.n }, () => ({ narrow: !big && !shed && g.n > 1 && rnd() < 0.16, r: rnd() }));
      if (garage) open.push({ u0: garage.u - garage.w / 2, u1: garage.u + garage.w / 2, y0: Math.max(floor - 0.05, ground(garage.u) + 0.03), y1: Math.min(floor + 2.25, top - 0.15), kind: 'garage', cell: 0, level: 0 });
      const faces = fact?.faces?.filter((q) => Math.hypot(at(L / 2)[0] - q.at[0], at(L / 2)[1] - q.at[1]) < 1.5) ?? [], listed = faces.find((q) => q.windows)?.windows, own = faces.find((q) => q.boxes)?.boxes, let_in = faces.find((q) => q.loggias)?.loggias ?? [];
      const facing = (Math.atan2(dn, -dx) * 180) / Math.PI, blind = arch || !!listed || !!let_in.length || faces.some((q) => q.blind) || L > 7 && (extra('panels') || extra('hall') || extra('docks') || !!fact?.blind?.some((b) => Math.abs(((b - facing + 540) % 360) - 180) < 40)); // facing: the wall's outward compass direction
      const boxes = fact?.boxes && own ? { ...fact.boxes, at: own } : fact?.boxes && L > 12 && (fact.boxes.on === undefined || Math.abs(((fact.boxes.on - facing + 540) % 360) - 180) < 50) ? fact.boxes : undefined, every = boxes?.every ?? 2, stacks = !boxes ? [] : boxes.at ?? Array.from({ length: g.n }, (_, k) => k).filter((k) => k % every === Math.floor(every / 2)).map(g.at), boxHalf = boxes?.wide ? boxes.wide / 2 : Math.min(1.75, g.full * 0.5 - 0.12);
      const boxed = (k: number, s: number) => !!boxes && s >= (boxes.from ?? 1) && stacks.some((u) => Math.abs(u - g.at(k)) < boxHalf + (boxes.at ? 0.45 : 0));
      const stair = look === 'institution' && storeys > 1 && !extra('loggias') && L > 17 ? (door ? door.col : Math.floor(g.n / 2)) : -1;
      if (extra('hall') && L > 9 && near) { // a band of glass high up, broken where the columns stand; it lies low where the hall is low
        const y = floor + Math.max(2.6, (top - floor) * 0.6), n = Math.max(1, Math.round(L / 11.5)), w = (L - 1.2) / n;
        if (y + 1.5 < top - 0.6) for (let k = 0; k < n; k++) open.push({ u0: 0.6 + k * w + 0.35, u1: 0.6 + (k + 1) * w - 0.35, y0: y, y1: y + 1.35, kind: 'window', cell: cell(), level: 0 });
      }
      const holy = fact?.windows === 'church', high = top - floor;
      if (holy && L > 2.4) {
        const tower = high > L * 1.7, tall = !tower && high > 8, n = tower ? 1 : Math.max(1, Math.round(L / (tall ? 5.8 : 5))), hh = tower ? 2.4 : Math.min(4.4, high * 0.5), w = tower ? 1.2 : 1.35, y1 = tower ? top - 1.1 : floor + high * 0.5 + hh / 2 + (tall ? 0.9 : 0.3);
        const hole = (u: number, y0: number, y1: number) => { open.push({ u0: u - w / 2, u1: u + w / 2, y0, y1, kind: 'window', cell: 0, level: 0 }); };
        for (let k = 0; k < n; k++) {
          const u = ((k + 0.5) / n) * L;
          if (tower || clear(u)) hole(u, y1 - hh, y1);
          if (tall && clear(u)) hole(u, floor + 1.2, floor + 2.6);
        }
        if (tower && high > 16) { // the storey under the top one is open too, and a dark cornice runs round between them
          hole(L / 2, y1 - hh - 4.6, y1 - 4.6);
          for (const y of [top - 4.6, top - 9.2]) zones.push({ u0: 0, u1: L, y0: y - 0.16, y1: y + 0.16, wall: 'plaster', colour: hex('#4a4d50') });
        }
      }
      for (let s = cellar ? -1 : 0; s < storeys; s++) {
        const y = floor + s * sh;
        if (fact?.windows === 'ribbon' && L > 7 && !(blind && faces.length)) {
          for (const [u0, u1] of door ? [[0.9, door.u - 2.6], [door.u + 2.6, L - 0.9]] as const : gates.length === 1 ? [[L * 0.14, Math.min(L * 0.8, gates[0]! - 2.6)], [Math.max(L * 0.14, gates[0]! + 2.6), L * 0.8]] as const : [[L * 0.14, L * 0.8]] as const) if (u1 - u0 > 1.2 && clear((u0 + u1) / 2)) open.push({ u0, u1, y0: y + 0.85, y1: y + 2.55, kind: 'window', cell: cell(), level: s });
        }
        if (fact?.windows === 'small' && L > 7 && !(blind && faces.length)) for (let k = 0, n = Math.floor(L / 5.2); k < n; k++) { const u = ((k + 0.5) / n) * L; if (clear(u) && !(door && Math.abs(u - door.u) < 1.6)) open.push({ u0: u - 0.5, u1: u + 0.5, y0: y + sh - 1.25, y1: y + sh - 0.6, kind: 'window', cell: cell(), level: s }); }
        for (let k = 0; k < g.n; k++) {
          let uc = g.at(k), w = Math.min(h.winW, g.full - 0.45), span = 1;
          const t = traits[k]!;
          if (door && k === door.col && s === 0) {
            if (ground(uc) < floor + 0.05) open.push({ u0: uc - door.w / 2, u1: uc + door.w / 2, y0: floor, y1: Math.min(floor + 2.12, top - 0.2), kind: 'door', cell: 0, level: 0 });
            continue;
          }
          if (holy || (fact?.windows === 'ribbon' || fact?.windows === 'small') && L > 7) continue;
          if (blind && (arch || faces.length || !(s > 0 && k === 0 && L < 13))) continue;
          if (near && boxed(k, s) && clear(uc)) continue;
          if (garage && s <= 0 && Math.abs(uc - garage.u) < garage.w / 2 + 0.3 + w / 2) continue;
          if (shed && (garage || (i + h.own) % 2)) continue;
          if (!clear(uc) || w < 0.45) continue;
          if (k === stair) { // stairwell: one tall strip of glass
            if (s === (door ? 1 : 0)) open.push({ u0: uc - 0.75, u1: uc + 0.75, y0: y + (door ? 0.5 : 1.5), y1: top - 0.75, kind: 'window', cell: 0, level: s });
            continue;
          }
          if (extra('bays') && s === 1 && L > 9) { open.push({ u0: uc - 1.15, u1: uc + 1.15, y0: y + 0.12, y1: Math.min(y + 3, wallTop - 0.35), kind: 'window', cell: cell(), level: s, bay: true }); continue; }
          const next = k + 1 < g.n && !(door && s === 0 && k + 1 === door.col) && !(garage && s <= 0) && k + 1 !== stair;
          if (bays) { open.push({ u0: uc - g.full / 2 + 0.24, u1: uc + g.full / 2 - 0.24, y0: y + 1, y1: y + sh - 0.42, kind: 'window', cell: cell(), level: s }); continue; }
          if (rnd() < h.wide && next && !boxes && clear(g.at(k + 1)) && !t.narrow) { uc = (uc + g.at(k + 1)) / 2; w = Math.min(g.full * 2 - 0.9, 3.5); span = 2; }
          const balcony = i === balconyWall && s > 0 && (big ? k % 3 === 1 : k === Math.floor(g.n / 2));
          const low = Math.abs(floor - Math.min(ground(uc - w / 2), ground(uc + w / 2))) < 0.7 && s === 0;
          const french = balcony || (extra('loggias') && k % 2 === 1 && L > 14 && s >= 0) || (low && !big && !shed && w > 1.5 && (span === 2 ? t.r < 0.75 : t.r < 0.16));
          const small = t.narrow && !french, hh = small ? 0.95 : h.winH;
          if (small) w = Math.min(0.7, w);
          if (french) w = Math.max(w, Math.min(1.6, g.full - 0.4));
          const y0 = y + (french ? 0.04 : small ? h.sill + h.winH - 0.95 : h.sill), y1 = Math.min(french ? y + 2.3 : y0 + hh, topAt(uc) - 0.28);
          k += span - 1;
          if (y1 - y0 < 0.45 || (!french && Math.max(ground(uc - w / 2), ground(uc + w / 2)) > y0 - 0.2)) continue;
          open.push({ u0: uc - w / 2, u1: uc + w / 2, y0, y1, kind: french ? 'french' : 'window', cell: cell(), level: s });
        }
      }
      if (near) for (const [u, y, w, hh] of listed ?? []) open.push({ u0: u - w / 2, u1: u + w / 2, y0: floor + y, y1: floor + y + hh, kind: 'window', cell: cell(), level: Math.floor(y / sh) });
      for (const [u0, u1, way] of let_in) for (let s = 0; s < storeys; s++) {
        const y = floor + s * sh, from = s === 0 && way !== undefined ? way + 0.75 : u0;
        if (from > u0) open.push({ u0: way! - 0.5, u1: way! + 0.5, y0: y, y1: y + 2.1, kind: 'door', cell: 0, level: 0 });
        open.push({ u0: from + 0.04, u1: u1 - 0.04, y0: y + 1.02, y1: Math.min(y + sh - 0.3, top - 0.35), kind: 'window', cell: cell(), level: s });
      }
      // rooms under the roof look out of the gable
      if (ridge > 1 && ridge < L - 1 && !shed && clear(ridge)) {
        const sillY = h.attic ? top + 0.4 : top + Math.min(0.7, rise * 0.25), hh = h.attic ? 1.35 : 0.8, reach = gambrel ? R.lb - step - 0.25 : over ? over.g.lb - (sillY + hh + 0.3 - top - over.g.lift) / over.g.pitch : R.lb - (sillY + hh + 0.3 - top) / pitch;
        if (extra('arched') && over && !over.main) open.push({ u0: ridge - 0.45, u1: ridge + 0.45, y0: top + 0.1, y1: top + 0.7, kind: 'window', cell: cell(), level: storeys, round: true });
        else if (sillY + hh + 0.3 < (over ? gableTop(over, 0) : top + clip)) {
          const out = ctx.route.at(ctx.route.nearest(R.cx, R.cy)), wide = !!over && !over.main && h.attic && storeys === 1 && extra('balcony') && (out.x - R.cx) * dn - (out.n - R.cy) * dx > 0;
          const two = h.attic && reach > 2.3 && !wide, w = two ? Math.min(1.3, reach * 0.5) : h.attic ? Math.min(1.5, reach * 1.6) : 0.8, balcony = wide || h.attic && !two && look === 'eighties' && rnd() < 0.6;
          // Another wing may stand in front.
          const free = (u: number) => !over || [-0.5, 0, 0.5].every((k) => { const q = at(u + k * w); return roofOver(h.gables.filter((m) => m !== over.g), q[0] + dn * 0.5, q[1] - dx * 0.5) < (balcony ? top - 0.4 : sillY) - top + 0.1; });
          for (const o of two ? [-reach * 0.48, reach * 0.48] : [0]) if (w > 0.55 && reach > 0.45 && free(ridge + o)) open.push({ u0: ridge + o - w / 2, u1: ridge + o + w / 2, y0: balcony ? top - 0.4 : sillY, y1: sillY + hh, kind: balcony ? 'french' : 'window', cell: cell(), level: storeys });
        }
      }

      // ---- fields of a second material
      const pale = hex('#dcd9d0');
      if (h.accent && !own) {
        const { on, wall, colour } = h.accent, z = (u0: number, u1: number, y0: number, y1: number, w = wall, c = colour) => zones.push({ u0, u1, y0, y1, wall: w, colour: c });
        if (on === 'attic' && gabled) z(0, L, top + 0.02, 1e4);
        if (on === 'top' && storeys > 1) z(0, L, floor + (storeys - 1) * sh - 0.12, 1e4);
        if (on === 'base') z(0, L, -1e4, floor + (extra('panels') ? Math.min(sh - 0.1, 2.4) : sh - 0.1)); // the foot of a hall, not its only floor
        if (on === 'columns' && h.accent.at) { if (boxes) for (const [u0, u1] of h.accent.at) z(Math.max(0, u0), Math.min(L, u1), -1e4, 1e4); }
        else if (on === 'columns' && L > 6) for (let k = 0; k < g.n; k++) if (boxes ? !boxed(k, 99) : k % 2) z(k ? (g.at(k - 1) + g.at(k)) / 2 : g.at(k) - g.full / 2, g.at(k) + g.full / 2, -1e4, 1e4);
        if (on === 'piers' && L > 4) {
          const n = Math.max(1, Math.round((L - 1) / 6.5)), w = (L - 0.8) / n;
          for (let k = 0; k < n; k++) z(0.8 + k * w, k * w + w, -1e4, top - 0.35);
          if (big) for (const o of open) if (o.kind === 'window') z(o.u0, o.u1, o.y0 - (sh - h.winH), o.y0, 'plaster', pale);
        }
        if (on === 'bands') for (let s = 0; s < storeys; s++) { const row = open.filter((o) => o.level === s && o.kind === 'window'); if (row.length > 1) z(Math.min(...row.map((o) => o.u0)), Math.max(...row.map((o) => o.u1)), row[0]!.y0, row[0]!.y1); }
      }
      for (const q of faces) if (q.colour) zones.push({ u0: q.from?.[0] ?? 0, u1: Math.min(L, q.from?.[1] ?? L), y0: -1e4, y1: 1e4, wall: q.wall ?? h.wall, colour: painted(q.colour, q.wall ?? h.wall) });
      if (fact?.panels && bays) zones.push({ u0: 0, u1: L, y0: floor, y1: top - 0.35, wall: 'brick', colour: painted(fact.panels, 'brick') });
      else if (fact?.panels) for (const o of open) if (o.kind === 'window' || o.kind === 'french') zones.push({ u0: Math.max(0, o.u0 - 0.2), u1: Math.min(L, o.u1 + 0.2), y0: o.y0 - 0.6, y1: o.y1 + 0.2, wall: 'plaster', colour: hex(fact.panels) });

      // ---- wall faces, cut around the openings
      const y00 = near ? plinthTop - 0.04 : base, yTop = Math.max(topAt(0), topAt(L), ...cuts.map(topAt)), holes = near ? open.filter((o) => !o.bay) : [];
      const sorted = (v: number[], lo: number, hi: number) => [...new Set([lo, hi, ...v.filter((q) => q > lo + 1e-3 && q < hi - 1e-3)])].sort((m, n) => m - n);
      const xs = sorted([...holes.flatMap((o) => [o.u0, o.u1]), ...zones.flatMap((z) => [z.u0, z.u1]), ...cuts], 0, L);
      const eaves = near && !flat && Math.abs(topAt(0) - topAt(L)) < 0.05 && ridge < 0;
      const ys = sorted([...holes.flatMap((o) => [o.y0, o.y1]), ...zones.flatMap((z) => [z.y0, z.y1]), ...(near ? [plinthTop + 0.5] : []), ...(eaves ? [top - 0.7] : [])], y00, yTop);
      const tone = (y: number) => near ? (y < plinthTop + 0.49 ? 0.86 + 0.14 * Math.max(0, (y - plinthTop + 0.04) / 0.54) : eaves && y > top - 0.65 ? 0.76 : 1) : 1;
      for (let xi = 0; xi + 1 < xs.length; xi++) {
        const xa = xs[xi]!, xb = xs[xi + 1]!, ta = topAt(xa), tb = topAt(xb), xm = (xa + xb) / 2;
        for (let yi = 0; yi + 1 < ys.length; yi++) {
          const ya = ys[yi]!, yb = ys[yi + 1]!, ym = (ya + yb) / 2;
          if (ya >= Math.max(ta, tb) - 1e-4) break;
          if (holes.some((o) => xm > o.u0 && xm < o.u1 && ym > o.y0 && ym < o.y1)) continue;
          const room = (u: number, y: number) => ta + ((tb - ta) * (u - xa)) / (xb - xa) - y;
          const quad: P2[] = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]], poly: P2[] = [];
          quad.forEach((q, k) => { // trim to the roof line
            const r = quad[(k + 1) % 4]!, rq = room(q[0], q[1]), rr = room(r[0], r[1]);
            if (rq >= -1e-5) poly.push(q);
            if ((rq > 1e-5 && rr < -1e-5) || (rq < -1e-5 && rr > 1e-5)) { const t = rq / (rq - rr); poly.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]); }
          });
          if (poly.length < 3) continue;
          let m: Mat = h.wall, c = wallCol;
          for (const z of zones) if (xm > z.u0 && xm < z.u1 && ym > z.y0 && ym < z.y1) { m = z.wall; c = z.colour; }
          const turn = m === 'timber' && h.level;
          buf(m).poly(poly.map(([u, y]) => f.p(u, y, 0)), f.w, poly.map(([u, y]): P2 => (turn ? [y - floor, u + uvOff] : [u + uvOff, y - floor])), poly.map(([, y]) => mul(c, tone(y))));
        }
      }

      if (arch && ridge > 0) { // the end of a hangar: rusty doors, one band of glass over them and one at each side
        const sheet = buf('plain'), pane = hex('#23282a'), bar = mul(wallCol, 0.9), k = R.lb / 9, door = h.accent?.colour ?? hex('#7a4032');
        const band = (u0: number, u1: number, y0: number, y1: number) => { rect(sheet, f, ridge + u0 * k, ridge + u1 * k, floor + y0 * k, floor + y1 * k, 0.03, pane); for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 7) rect(sheet, f, ridge + u * k - 0.05, ridge + u * k + 0.05, floor + y0 * k, floor + y1 * k, 0.05, bar); };
        for (const s of [-1, 1]) for (let q = 0; q < 4; q++) rect(sheet, f, ridge + (s < 0 ? -4.2 + q * 1.05 : q * 1.05) * k + 0.02, ridge + (s < 0 ? -3.15 + q * 1.05 : (q + 1) * 1.05) * k - 0.02, base, floor + 4.5 * k, 0.04, mul(door, 0.86 + ((q * 5 + (s > 0 ? 3 : 0)) % 7) * 0.05));
        band(-4.1, 4.1, 6.3, 7.3); band(-7.8, -4.9, 3, 4); band(4.9, 7.8, 3, 4);
      }

      if (!near) {
        for (const o of open) {
          const v = o.cell === 5 ? 7 : frameCol[0] < 0.05 ? (o.cell % 2 ? 6 : 5) : frameCol[0] < 0.3 ? (o.cell % 2 ? 4 : 3) : o.cell % 3, n = Math.max(1, Math.round((o.u1 - o.u0) / 1.9)), w = (o.u1 - o.u0) / n;
          for (let k = 0; k < n; k++) rect(buf('glass'), f, o.u0 + k * w, o.u0 + (k + 1) * w, o.y0, o.y1, 0.02, [1, 1, 1], [(v + 0.012) / 8, 0.006, (v + 0.988) / 8, 0.494]);
        }
        return;
      }

      // ---- plinth
      const prev = p[(i + p.length - 1) % p.length]!, next = p[(i + 2) % p.length]!;
      const convex = (o: P2, q: P2, r: P2) => (q[0] - o[0]) * (r[1] - q[1]) - (q[1] - o[1]) * (r[0] - q[0]) > 0;
      const out = 0.05, e0 = convex(prev, a, b) ? -out : out, e1 = convex(a, b, next) ? out : -out, pt = plinthTop;
      buf('plaster').poly([f.p(e0, base, out), f.p(L + e1, base, out), f.p(L + e1, pt, out), f.p(e0, pt, out)], f.w, [[e0, base - floor], [L + e1, base - floor], [L + e1, 0], [e0, 0]], [mul(plinthCol, 0.75), mul(plinthCol, 0.75), plinthCol, plinthCol]);
      buf('plaster').poly([f.p(e0, pt, out), f.p(L + e1, pt, out), f.p(L, pt + 0.02, 0), f.p(0, pt + 0.02, 0)], [0, 1, 0], [[0, 0], [L, 0], [L, 0.1], [0, 0.1]], mul(plinthCol, 1.1));

      // ---- things on the wall
      if (big && storeys > 1 && !h.accent && L > 6 && !extra('ribs')) for (let s = 1; s < storeys; s++) box(buf('plaster'), f, 0, L, floor + s * sh - 0.16, floor + s * sh - 0.04, 0, 0.035, mul(wallCol, 0.93), 'blr');
      if (extra('beams')) {
        const wood = hex('#33251c'), beam = (u0: number, u1: number, y0: number, y1: number) => box(buf('plain'), f, u0, u1, y0, y1, 0, 0.035, wood, 'b');
        for (const y of [floor, floor + sh - 0.1, top - 0.17]) if (y < topAt(L / 2)) beam(0, L, y, y + 0.17);
        for (let k = 0; k <= g.n; k++) { const u = k === 0 ? 0.09 : k === g.n ? L - 0.09 : (g.at(k - 1) + g.at(k)) / 2; if (!door || Math.abs(u - door.u) > door.w) beam(u - 0.09, u + 0.09, floor + 0.17, top - 0.17); }
      }
      if (extra('panels') && L > 4) { // a hall of tall sheets on a foot of concrete, a pale pipe at every seam
        const foot = hex('#aeada7'), n = Math.max(1, Math.round(L / 6));
        for (let k = 0; k < n; k++) { // the foot follows the ground, and the sheets reach down to it
          const u0 = k ? (k / n) * L : -0.07, u1 = k < n - 1 ? ((k + 1) / n) * L : L + 0.07, y = Math.min(floor + 0.3, Math.max(ground(u0), ground(u1)) + 0.35);
          box(buf('plaster'), f, u0, u1, base, y, 0, 0.09, foot, 'bd'); if (y < floor + 0.25) box(buf('plaster'), f, u0, u1, y, floor + 0.3, 0, 0.06, wallCol, 'bd');
        }
        for (let k = 0; k <= n; k++) { const u = Math.min(L - 0.08, Math.max(0.08, (k / n) * L)); box(buf('plain'), f, u - 0.07, u + 0.07, floor + 0.3, top - 0.1, 0.02, 0.17, hex('#b9bdc0'), 'bd'); }
      }
      if (bays) {
        // Nearly all of it is window, and glass casts no shadow: a wall inside, which nobody sees, keeps the sun from shining through the house.
        rect(buf('plain'), f, 0.25, L - 0.25, base, top - 0.05, -0.25, DARK);
        const at_ = (k: number) => k === 0 ? 0.17 : k === g.n ? L - 0.17 : (g.at(k - 1) + g.at(k)) / 2;
        for (let k = 0; k <= g.n; k++) {
          const u = at_(k); if (!door || Math.abs(u - door.u) > door.w / 2 + 0.5) box(buf('plaster'), f, u - 0.17, u + 0.17, base, wallTop + 0.05, 0, 0.32, mul(wallCol, 1.06), 'bd');
          if (k < g.n) box(buf('plain'), f, u + 0.17, at_(k + 1) - 0.17, top - 0.35, wallTop - 0.03, 0, 0.18, hex('#6f4a38'), 'bd');
        }
      }
      if (extra('hall') || extra('docks')) halls?.sheds(buf, f, L, { base, floor, top, edge: wallTop, wall: wallCol, frame: frameCol, docks: gates, open: open.map((o) => [o.u0, o.u1, o.y0, o.y1]), free: (u) => clear(u) && Math.abs(ground(u) - floor) < 1.6, ground });
      if (extra('bays') && L > 9) for (let u = 0.15; u < L; u += 0.42) if (!open.some((o) => o.level === 0 && u > o.u0 - 0.1 && u < o.u1 + 0.1)) box(buf('timber'), f, u, u + 0.07, floor - 0.05, floor + sh - 0.12, 0, 0.1, mul(wallCol, 0.8), 'bd');
      if (extra('loggias') && L > 14) for (let k = 1; k < g.n; k += 2) {
        const u = g.at(k), hw = Math.min(1.65, g.full * 0.55), foot = at(u);
        if (ctx.paving.gap(foot[0] + dn * 1.4, foot[1] - dx * 1.4) < 0.1 || !clear(u)) continue;
        for (const s of [-1, 1]) box(buf('plaster'), f, u + s * hw - 0.07, u + s * hw + 0.07, base, top - 0.1, 0, 1.15, mul(wallCol, 0.95), 'bd');
        for (let s = 0; s <= storeys; s++) {
          const y = floor + s * sh;
          box(buf('plaster'), f, u - hw, u + hw, y - 0.16, y - 0.02, 0, 1.15, mul(wallCol, 0.85), 'blr');
          if (s < storeys) box(buf('plain'), f, u - hw + 0.07, u + hw - 0.07, y + 0.08, y + 1.02, 1.08, 1.12, fact?.rails ? hex(pick(rnd(), fact.rails)) : k % 4 === 1 ? hex('#8d9a90') : hex('#a39a88'), 'lr');
        }
      }
      for (const [k, [u0, u1, way]] of let_in.entries()) for (let s = 0; s < storeys; s++) { // the parapets stand a little before the wall: some of dark boards with gaps, some of pale ribbed sheet
        const y = floor + s * sh, a = s === 0 && way !== undefined ? way + 0.75 : u0, tone = (fact?.rails ?? ['#6d4a34', '#aeb6bb'])[(s * 3 + k * 2 + i) % (fact?.rails?.length ?? 2)]!, c = hex(tone), sheet = c[0] < c[2] * 1.15;
        box(buf('plaster'), f, u0, u1, y - 0.2, y - 0.04, 0, 0.05, hex('#b9b3a4'), 'blr');
        if (sheet) {
          box(buf('plain'), f, a, u1, y - 0.02, y + 1, 0, 0.06, c, 'blr');
          for (let u = a + 0.12; u < u1 - 0.05; u += 0.24) box(buf('plain'), f, u, u + 0.1, y - 0.02, y + 1, 0.06, 0.085, c, 'bd');
        } else {
          box(buf('plain'), f, a, u1, y - 0.02, y + 0.98, 0, 0.02, mul(c, 0.25), 'b');
          for (let r = 0; r < 5; r++) box(buf('plain'), f, a, u1, y + r * 0.2, y + r * 0.2 + 0.16, 0.03, 0.075, mul(c, 0.9 + 0.05 * ((r * 7 + s) % 5)), 'b');
        }
      }
      if (boxes) for (const u of stacks) {
        const hw = boxHalf, D = 1.15, first = boxes.from ?? 1, c = hex(boxes.colour ?? '#e4e6e6'), white = mul(c, 0.92);
        if (!clear(u) || hw < 0.8 || u + hw > L || u < hw) continue;
        const sides: [Frame, number, number][] = [[f.at(0, 0, D), u - hw, u + hw], [new Frame(f.p(u + hw, 0, D), [-f.w[0], -f.w[1], -f.w[2]], f.v), 0, D], [new Frame(f.p(u - hw, 0, 0), f.w, f.v), 0, D]];
        for (let s = first; s < storeys; s++) {
          const y = floor + s * sh;
          box(buf('plain'), f, u - hw, u + hw, y - 0.2, y + 0.98, 0, D, c, s === first ? 'bt' : 'bdt');
          for (const [q, a, b] of sides) glazing(q, { u0: a, u1: b, y0: y + 0.98, y1: y + sh - 0.2, kind: 'window', cell: cell(), level: s }, 0.02);
          for (const e of [-1, 1]) box(buf('plain'), f, u + e * (hw - 0.03) - 0.05, u + e * (hw - 0.03) + 0.05, y + 0.98, y + sh - 0.2, D - 0.08, D + 0.02, white, 'td');
        }
        box(buf('plain'), f, u - hw - 0.06, u + hw + 0.06, floor + storeys * sh - 0.2, floor + storeys * sh - 0.08, 0, D + 0.08, mul(c, 0.8), 'b');
      }
      if (ridge < 0 && L > 4 && !shed && (i === longest || rnd() < 0.35) && h.roof !== 'slab') { // downpipe
        const u = rnd() < 0.5 ? 0.22 : L - 0.22, y = flat ? top - 0.1 : top - h.over * pitch - 0.1;
        if (clear(u) && !open.some((o) => u > o.u0 - 0.15 && u < o.u1 + 0.15)) {
          const o = flat ? 0.12 : h.over;
          tube(buf('plain'), [f.p(u, y, o), f.p(u, y - 0.12, o), f.p(u, y - 0.42, 0.08), f.p(u, y - 0.7, 0.08), f.p(u, Math.max(ground(u) + 0.12, base), 0.08)], 0.045, 6, gutterCol);
          if (flat) box(buf('plain'), f, u - 0.13, u + 0.13, y - 0.05, y + 0.2, 0, 0.22, gutterCol, 'b');
        }
      }
      if (fact?.extras?.includes('dormers') && (!gabled || (gambrel || winged && !h.gables.some((q) => q.lift)) && ridge < 0) && !flat && h.roof !== 'slab' && L > 5 && (h.roof === 'mansard' || L > 8)) {
        const n = h.roof === 'mansard' ? Math.max(1, Math.floor(L / 3.4)) : big ? Math.floor(L / 9) : i === longest || i === h.door?.edge ? 1 : 0;
        for (let k = 0; k < n; k++) dormer(f.at(((k + 0.5) / n) * L, top, 0), h.roof === 'mansard' ? 2.6 : pitch);
      }

      if (own_) trifles?.wallThings(buf, f, L, h, i, plinthTop, open, ground, clear);
      for (const o of open) {
        const xm = (o.u0 + o.u1) / 2, ym = Math.max(o.y0 - 0.05, plinthTop);
        let m: Wall = h.wall, c = wallCol;
        for (const z of zones) if (xm > z.u0 && xm < z.u1 && ym > z.y0 && ym < z.y1) { m = z.wall; c = z.colour; }
        if (o.bay) { // a box pushed out over the ground floor, glazed in front
          const t = 0.16, dp = 0.8, w = f.at(0, 0, dp);
          box(buf('timber'), f, o.u0 - t, o.u1 + t, o.y0 - 0.24, o.y1 + t, 0, dp - 0.05, wallCol, 'bf');
          for (const [u0, u1, y0, y1] of [[o.u0 - t, o.u0, o.y0 - 0.24, o.y1 + t], [o.u1, o.u1 + t, o.y0 - 0.24, o.y1 + t], [o.u0, o.u1, o.y0 - 0.24, o.y0], [o.u0, o.u1, o.y1, o.y1 + t]] as const) rect(buf('timber'), f, u0, u1, y0, y1, dp - 0.05, wallCol);
          glazing(w, o, 0.1);
          continue;
        }
        opening(f, o, ground(xm), c, m);
        if (h.d < 55 && m !== 'timber' && o.kind === 'window' && !fact?.panels && !zones.length) for (const s of [-1, 1]) { // dirt washed off the ends of the sill
          const u = s < 0 ? o.u0 - 0.02 : o.u1 + 0.02, y1 = o.y0 - 0.04, y0 = Math.max(plinthTop + 0.03, y1 - 0.5 - rnd() * 0.6), v = 0.76 + rnd() * 0.12;
          if (y1 - y0 > 0.3) for (const e of [-1, 1]) {
            const pts: P2[] = e < 0 ? [[u - 0.08, y0], [u, y0], [u, y1], [u - 0.08, y1]] : [[u, y0], [u + 0.08, y0], [u + 0.08, y1], [u, y1]];
            buf(m).poly(pts.map(([x, y]) => f.p(x, y, 0.007)), f.w, pts.map(([x, y]): P2 => [x + uvOff, y - floor]), pts.map(([x, y]) => mul(c, tone(y) * (x === u && y === y1 ? v : 1))));
          }
        }
      }
    });

    // ================================================================ windows and doors
    /** Frame, bars and panes filling an opening, set `dep` back from the frame's plane. */
    function glazing(f: Frame, o: Opening, dep: number): void {
      const { u0, u1, y0, y1 } = o, plain = buf('plain'), W = u1 - u0, H = y1 - y0, fw = modern ? 0.055 : 0.07, w0 = -dep, w1 = -dep + 0.06;
      const bar = (a: number, b: number, c: number, d: number, skip: string) => box(plain, f, a, b, c, d, w0, w1, frameCol, 'b' + skip);
      bar(u0, u1, y0, y0 + fw, 'lrd');
      bar(u0, u1, y1 - fw, y1, 'lrt');
      bar(u0, u0 + fw, y0 + fw, y1 - fw, 'ltd');
      bar(u1 - fw, u1, y0 + fw, y1 - fw, 'rtd');
      const n = W > 2 ? Math.round(W / (modern ? 1.25 : 0.85)) : W > 1.05 ? 2 : 1;
      const uprights = n === 2 && (modern || big) ? [u0 + W * (big ? 0.36 : 0.62)] : Array.from({ length: n - 1 }, (_, k) => u0 + (W * (k + 1)) / n);
      const levels = H > 2.6 ? Array.from({ length: Math.round(H / 1.5) - 1 }, (_, k) => y0 + (H * (k + 1)) / Math.round(H / 1.5)) : (look === 'cottage' || (look === 'eighties' && h.own % 3 === 0)) && o.kind === 'window' && H > 1.1 ? [y1 - H * 0.3] : [];
      for (const m of uprights) bar(m - 0.045, m + 0.045, y0 + fw, y1 - fw, 'td');
      const us = [u0 + fw, ...uprights.flatMap((m) => [m - 0.045, m + 0.045]), u1 - fw], vs = [y0 + fw, ...levels.flatMap((m) => [m - 0.035, m + 0.035]), y1 - fw];
      for (let k = 0; k < us.length; k += 2) {
        for (const m of levels) bar(us[k]!, us[k + 1]!, m - 0.035, m + 0.035, 'lr');
        for (let j = 0; j < vs.length; j += 2) pane(f, o, us[k]!, us[k + 1]!, vs[j]!, vs[j + 1]!, w0 + 0.025, W > 2.4 && !office ? (o.cell + Math.floor((us[k]! - u0) / 1.7)) % 5 : o.cell);
      }
    }
    /** The glazed entry of an old farmhouse: boards below, small panes above, a roof that leans on the wall. Returns the frame of its front, where the steps begin. */
    function veranda(f: Frame, o: Opening, ground: number, c: RGB, m: Wall): Frame {
      const um = (o.u0 + o.u1) / 2, hw = 1.45, D = 1.9, low = o.y0 - 0.02, sill = o.y0 + 0.85, y = o.y1 + 0.05, plain = buf('plain'), skin = buf('timber'), wood = m === 'timber' ? c : mul(hex('#8a6a45', 1.6), 1), front = f.at(0, 0, D);
      box(buf('plaster'), f, um - hw, um + hw, ground - 0.7, low, 0, D, mul(CONCRETE, 0.8), 'bd');
      const sides: [Frame, number, number][] = [[front, um - hw, um + hw], [new Frame(f.p(um + hw, 0, D), [-f.w[0], -f.w[1], -f.w[2]], f.v), 0, D], [new Frame(f.p(um - hw, 0, 0), f.w, f.v), 0, D]];
      for (const [g, a, b] of sides) {
        const face = g === front, gap = face ? [o.u0 - 0.05, o.u1 + 0.05] : [b, b], cells = (x0: number, x1: number) => {
          if (x1 - x0 < 0.3) return;
          rect(skin, g, x0, x1, low, sill, 0, wood);
          box(plain, g, x0, x1, sill, sill + 0.06, -0.06, 0.03, frameCol, 'lr');
          const n = Math.max(1, Math.round((x1 - x0) / 0.55));
          for (let k = 0; k <= n; k++) { const u = x0 + ((x1 - x0) * k) / n; box(plain, g, Math.max(x0, u - 0.03), Math.min(x1, u + 0.03), sill + 0.06, y, -0.05, 0.01, frameCol, 'td'); }
          box(plain, g, x0, x1, y - 0.42, y - 0.37, -0.04, 0.005, frameCol, 'lr');
          for (let k = 0; k < n; k++) pane(g, o, x0 + ((x1 - x0) * k) / n + 0.03, x0 + ((x1 - x0) * (k + 1)) / n - 0.03, sill + 0.06, y, -0.03, k % 5);
        };
        cells(a, gap[0]!); cells(gap[1]!, b);
        box(plain, g, a, b, y, y + 0.12, -0.05, 0.03, frameCol, 'lr');
        if (face) { rect(skin, g, gap[0]!, gap[1]!, low, y, -0.04, mul(wood, 0.72)); pane(g, o, gap[0]! + 0.18, gap[1]! - 0.18, sill + 0.15, y - 0.2, -0.03, 1); }
      }
      const hb = buf(h.skin), over = 0.22, rs = 0.62, cy = y + 0.1;
      const p = [f.p(um - hw - over, cy, D + over), f.p(um + hw + over, cy, D + over), f.p(um + hw + over, cy + rs, 0), f.p(um - hw - over, cy + rs, 0)];
      facet(hb, p, [0, 1, 0], [[0, 0], [2 * hw, 0], [2 * hw, D], [0, D]], h.roofCol);
      facet(plain, p.map((q): V3 => [q[0], q[1] - 0.05, q[2]]), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
      for (const s of [-1, 1]) { const t = [f.p(um + s * hw, cy, D), f.p(um + s * hw, cy, 0), f.p(um + s * hw, cy + rs * 0.9, 0)]; skin.poly(s > 0 ? t : t.reverse(), [f.u[0] * s, 0, f.u[2] * s], [[0, 0], [D, 0], [D, rs]], wood); }
      return front;
    }
    function pane(f: Frame, o: Opening, a: number, b: number, c: number, d: number, w: number, k: number): void {
      // A degree of tilt per pane breaks the mirror up the way real glazing does.
      const tu = (rnd() - 0.5) * 0.022, tv = (rnd() - 0.5) * 0.022, n = unit([f.w[0] + f.u[0] * tu, tv, f.w[2] + f.u[2] * tu]);
      const wide = Math.max(1, (o.u1 - o.u0) / 1.7), tall = Math.max(1, (o.y1 - o.y0) / 2.4), fu = (u: number) => { const t = ((u - o.u0) / (o.u1 - o.u0)) * wide; return t; };
      const t0 = Math.floor(fu(a) + 1e-4), U = (u: number) => (k + 0.02 + Math.min(1, fu(u) - t0) * 0.96) / 8, v0 = Math.floor(((c - o.y0) / (o.y1 - o.y0)) * tall + 1e-4), V = (v: number) => 0.51 + Math.min(1, ((v - o.y0) / (o.y1 - o.y0)) * tall - v0) * 0.48;
      rect(buf('glass'), f, a, b, c, d, w, [1, 1, 1], [U(a), V(c), U(b), V(d)], n);
    }

    function opening(f: Frame, o: Opening, ground: number, wc: RGB, wm: Mat): void {
      const { u0, u1, y0, y1 } = o, plain = buf('plain'), dep = o.kind === 'garage' ? 0.12 : modern ? 0.2 : 0.15;
      // reveals
      const wb = buf(wm), rc = mul(wc, 0.86), v0 = 3;
      const q = (pts: V3[], n: V3, s: number) => wb.poly(pts, n, [[0, v0], [dep, v0], [dep, v0 + s], [0, v0 + s]], rc);
      q([f.p(u0, y0, 0), f.p(u0, y0, -dep), f.p(u0, y1, -dep), f.p(u0, y1, 0)], f.u, y1 - y0);
      q([f.p(u1, y0, -dep), f.p(u1, y0, 0), f.p(u1, y1, 0), f.p(u1, y1, -dep)], neg(f.u), y1 - y0);
      q([f.p(u0, y1, 0), f.p(u0, y1, -dep), f.p(u1, y1, -dep), f.p(u1, y1, 0)], [0, -1, 0], u1 - u0);
      q([f.p(u0, y0, -dep), f.p(u0, y0, 0), f.p(u1, y0, 0), f.p(u1, y0, -dep)], [0, 1, 0], u1 - u0);

      if (surround && o.kind !== 'garage') {
        const t = 0.11, s = 0.025;
        box(plain, f, u0 - t, u0, y0, y1, 0, s, surround, 'bd');
        box(plain, f, u1, u1 + t, y0, y1, 0, s, surround, 'bd');
        box(plain, f, u0 - t - 0.02, u1 + t + 0.02, y1, y1 + t + 0.02, 0, s + 0.015, surround, 'b');
      }
      if (o.kind === 'window' || o.kind === 'french') {
        glazing(f, o, dep);
        if (o.round) {
          const um = (u0 + u1) / 2, half = (r: number, w: number, m: Mat, c: RGB) => {
            const q = Array.from({ length: 13 }, (_, k): P2 => [um + r * Math.cos((k * Math.PI) / 12), y1 + r * Math.sin((k * Math.PI) / 12)]);
            buf(m).poly(q.map(([u, y]) => f.p(u, y, w)), f.w, q.map(([u, y]): P2 => [0.81 + (u - um) * 0.1, 0.55 + (y - y1) * 0.4]), c);
          };
          half((u1 - u0) / 2 + 0.05, 0.012, 'plain', frameCol); half((u1 - u0) / 2 - 0.05, 0.018, 'glass', [1, 1, 1]);
        }
        if (o.kind === 'window') box(plain, f, u0 - 0.05, u1 + 0.05, y0 - 0.035, y0 + 0.004, -dep + 0.02, 0.07, modern ? frameCol : ZINC, 'b');
      } else if (o.kind === 'garage') {
        const c = modern ? pick(rnd(), [hex('#4a4d50'), hex('#7a5a3e')]) : pick(rnd(), [hex('#c9c7c1'), hex('#5a3b28'), hex('#4a4d50'), hex('#7d7f80')]), rows = 5, hh = (y1 - y0) / rows;
        for (let k = 0; k < rows; k++) {
          rect(plain, f, u0, u1, y0 + k * hh, y0 + (k + 1) * hh - 0.03, -dep + 0.03, c);
          rect(plain, f, u0, u1, y0 + (k + 1) * hh - 0.03, y0 + (k + 1) * hh, -dep + 0.015, mul(c, 0.45));
        }
        box(buf('plaster'), f, u0 - 0.1, u1 + 0.1, y0 - 0.5, y0 - 0.01, -dep, 0.45, mul(CONCRETE, 0.85), 'bd');
      } else doorway(f, o, ground, dep);
      if (o.kind === 'french' && o.level > 0 && !extra('loggias')) balcony(f, (u0 + u1) / 2, o.y0 - 0.02, Math.max(1.3, (u1 - u0) / 2 + 0.35));
    }

    function doorway(f: Frame, o: Opening, ground: number, dep: number): void {
      const { u0, u1, y0, y1 } = o, plain = buf('plain'), c = pick(rnd(), DOORS), w = -dep + 0.05, W = u1 - u0;
      if (h.door && Math.abs((u0 + u1) / 2 - h.door.u) < 0.01) h.door.colour = c;
      box(plain, f, u0, u0 + 0.07, y0, y1, -dep, w + 0.03, frameCol, 'bltd');
      box(plain, f, u1 - 0.07, u1, y0, y1, -dep, w + 0.03, frameCol, 'brtd');
      box(plain, f, u0 + 0.07, u1 - 0.07, y1 - 0.07, y1, -dep, w + 0.03, frameCol, 'blrt');
      const leaves = W > 1.4 ? 2 : 1, a0 = u0 + 0.07, lw = (W - 0.14) / leaves;
      for (let k = 0; k < leaves; k++) {
        const a = a0 + k * lw, b = a + lw, glazed = leaves > 1 || rnd() < 0.5;
        rect(plain, f, a, b, y0, y1 - 0.07, w, c);
        rect(plain, f, b - 0.012, b, y0, y1 - 0.07, w + 0.002, mul(c, 0.3));
        if (glazed) pane(f, o, a + 0.14, b - 0.14, y0 + (leaves > 1 ? 0.35 : 1.15), y1 - 0.24, w + 0.004, 0);
        else box(plain, f, a + 0.12, b - 0.12, y0 + 1.15, y1 - 0.22, w, w + 0.015, mul(c, 1.12), 'b');
        if (leaves === 1) box(plain, f, a + 0.12, b - 0.12, y0 + 0.2, y0 + 0.95, w, w + 0.015, mul(c, 1.12), 'b');
        const hu = k ? a + 0.05 : b - 0.09;
        box(plain, f, hu, hu + 0.03, y0 + 0.98, y0 + 1.14, w, w + 0.05, STEEL, 'b');
      }
      if (shed) return;
      const glassed = extra('veranda') && !big;
      if (glassed) f = veranda(f, o, ground, wallCol, h.wall);
      // steps down to the ground, handrails, and a canopy
      const drop = y0 - (ground - 0.05), n = Math.max(1, Math.min(12, Math.ceil(drop / 0.17))), half = W / 2 + (big ? 0.9 : 0.35), um = (u0 + u1) / 2, sb = buf('plaster'), land = big ? 1.5 : 1.05;
      for (let k = 0; k < n; k++) box(sb, f, um - half, um + half, ground - 0.9, y0 - 0.02 - (k * drop) / n, k ? land + (k - 1) * 0.29 : 0, land + k * 0.29, mul(CONCRETE, 0.8), 'bd');
      if (drop > 0.6) for (const s of [-1, 1]) {
        const u = um + s * (half - 0.05), end = land + (n - 1) * 0.29 - 0.05, low = y0 - drop + drop / n;
        tube(plain, [f.p(u, y0 - 0.02, 0.12), f.p(u, y0 + 0.92, 0.12), f.p(u, y0 + 0.92, land - 0.05), f.p(u, low + 0.92, end), f.p(u, low, end)], 0.02, 6, modern ? STEEL : DARK);
      }
      if (glassed || h.fact?.windows === 'church') return;
      const porch = extra('porch') && !big, cy = y1 + 0.28, dp = big ? 2.1 : porch ? 1.75 : 1.15, foot = f.p(um, 0, dp);
      const posts = (big || look === 'villa') && ctx.paving.street(foot[0], -foot[2]) > 0.3;
      if (look === 'eighties' || look === 'cottage' || porch) { // little pitched hood on brackets, or on posts of its own
        const hw = half + 0.2, hb = buf(h.skin), rs = 0.42;
        facet(hb, [f.p(um - hw, cy, dp), f.p(um + hw, cy, dp), f.p(um + hw, cy + rs, 0), f.p(um - hw, cy + rs, 0)], [0, 1, 0], [[0, 0], [2 * hw, 0], [2 * hw, 1.2], [0, 1.2]], h.roofCol);
        facet(plain, [f.p(um - hw, cy - 0.05, dp), f.p(um + hw, cy - 0.05, dp), f.p(um + hw, cy + rs - 0.05, 0), f.p(um - hw, cy + rs - 0.05, 0)], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
        box(plain, f, um - hw, um + hw, cy - 0.1, cy + 0.01, dp - 0.03, dp, trim);
        for (const s of [-1, 1]) if (porch) box(plain, f, um + s * (hw - 0.12) - 0.06, um + s * (hw - 0.12) + 0.06, ground - 0.4, cy - 0.05, dp - 0.18, dp - 0.06, trim, 'td'); else tube(plain, [f.p(um + s * (hw - 0.1), cy - 0.55, 0.02), f.p(um + s * (hw - 0.1), cy - 0.08, dp - 0.1)], 0.035, 5, trim);
      } else {
        box(plain, f, um - half - 0.15, um + half + 0.15, cy, cy + (big ? 0.22 : 0.12), 0, dp, modern ? GRAPHITE : big ? hex('#a9a69e') : trim, 'b');
        if (posts) for (const s of [-1, 1]) box(plain, f, um + s * half - 0.06, um + s * half + 0.06, ground - 0.4, cy, dp - 0.2, dp - 0.08, modern ? GRAPHITE : trim, 'td');
        else for (const s of [-1, 1]) tube(plain, [f.p(um + s * half, cy + 0.75, 0.01), f.p(um + s * half, cy + 0.1, dp - 0.15)], 0.014, 4, STEEL);
      }
    }

    function balcony(f: Frame, um: number, y: number, hw: number): void {
      const plain = buf('plain'), dp = 1.25, hh = 1.05;
      box(buf('plaster'), f, um - hw, um + hw, y - 0.2, y - 0.02, 0, dp, hex('#bdbab2'), 'b');
      const sides: [Frame, number][] = [[f.at(um - hw + 0.03, y, dp - 0.04), 2 * hw - 0.06]];
      sides.push([new Frame(f.p(um - hw + 0.04, y, 0), f.w, [0, 1, 0]), dp - 0.04], [new Frame(f.p(um + hw - 0.04, y, dp - 0.04), neg(f.w), [0, 1, 0]), dp - 0.04]);
      for (const [s, len] of sides) {
        box(plain, s, 0, len, hh - 0.04, hh, -0.025, 0.025, barRail ? DARK : ZINC, '');
        if (!barRail) { box(buf('timber'), s, 0, len, 0.08, hh - 0.1, -0.012, 0.012, railCol, ''); continue; }
        box(plain, s, 0, len, 0.06, 0.09, -0.012, 0.012, DARK, 'lr');
        const n = Math.round(len / 0.13);
        for (let k = 0; k <= n; k++) { const u = (k / n) * len; box(plain, s, u - 0.008, u + 0.008, 0.09, hh - 0.04, -0.008, 0.008, DARK, 'td'); }
      }
    }

    /** Window standing up out of a roof. The frame sits on the wall line at eaves height; `steep` is the roof's slope there. */
    function dormer(f: Frame, steep: number): void {
      const W = 1.55, y0 = 0.45, y1 = 2.05, front = -0.3, back = front - Math.min(4, (y1 + 0.35) / steep + 0.2), side = buf(h.wall === 'timber' ? 'timber' : 'plaster'), c = h.wall === 'brick' ? hex('#d8d3c8') : wallCol, g = f.at(0, 0, front), o: Opening = { u0: -0.55, u1: 0.55, y0: 0.72, y1: 1.92, kind: 'window', cell: 1, level: storeys };
      for (const [a, b, d, e] of [[-W / 2, -0.55, y0 - 0.4, y1], [0.55, W / 2, y0 - 0.4, y1], [-0.55, 0.55, y0 - 0.4, 0.72], [-0.55, 0.55, 1.92, y1]] as const) rect(side, g, a, b, d, e, 0, c, [a, d + 3, b, e + 3]);
      box(side, g, -W / 2, W / 2, y0 - 0.4, y1, back - front, 0, mul(c, 0.95), 'fbtd');
      glazing(g, o, 0.06);
      const cover = buf(h.skin), ow = W / 2 + 0.2, rs = 0.55, d1 = 0.22, len = Math.hypot(ow, rs);
      for (const s of [-1, 1]) {
        const pts = [g.p(s * ow, y1 - 0.06, d1), g.p(0, y1 + rs, d1), g.p(0, y1 + rs, back - front), g.p(s * ow, y1 - 0.06, back - front)];
        facet(cover, pts, [0, 1, 0], [[0, 0], [0, len], [back - front - d1, len], [back - front - d1, 0]], h.roofCol);
        facet(buf('plain'), pts.map((q): V3 => [q[0], q[1] - 0.07, q[2]]), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
        facet(buf('plain'), [pts[0]!, pts[1]!, [pts[1]![0], pts[1]![1] - 0.09, pts[1]![2]], [pts[0]![0], pts[0]![1] - 0.09, pts[0]![2]]], f.w, [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
      }
      facet(side, [g.p(-ow + 0.12, y1 - 0.02, 0), g.p(ow - 0.12, y1 - 0.02, 0), g.p(0, y1 + rs - 0.09, 0)], f.w, [[0, 3], [2 * ow, 3], [ow, 3.5]], c);
    }

    // ================================================================ roof
    const plain = buf('plain'), roofBuf = buf(h.skin), cap = mul(h.roofCol, 0.8), ridges = h.skin === 'waves' || h.skin === 'tin' ? plain : roofBuf;
    /** Half-round trough along an eave: `f` at the left end, facing out. */
    const gutter = (f: Frame, len: number) => {
      const r = 0.065, arc = 4, ring = (k: number): P2 => { const t = Math.PI + (k / arc) * Math.PI; return [Math.cos(t) * r + r, Math.sin(t) * r]; };
      for (let k = 0; k < arc; k++) {
        const [w0, v0] = ring(k), [w1, v1] = ring(k + 1), n = unit([f.w[0] * (w0 + w1 - 2 * r), v0 + v1, f.w[2] * (w0 + w1 - 2 * r)]), uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
        const q = [f.p(0, v1, w1), f.p(len, v1, w1), f.p(len, v0, w0), f.p(0, v0, w0)];
        plain.poly([q[3]!, q[2]!, q[1]!, q[0]!], n, uv, gutterCol);
        plain.poly(q, neg(n), uv, mul(gutterCol, 0.5));
      }
    };
    /** Standing seams up a slope: `f` lies in the roof plane with its origin at the left end of the eave. */
    const seams = (f: Frame, len: number, reach: (u: number) => number) => {
      if (h.cover !== 'sheet' || !near) return;
      for (let u = 0.3; u < len; u += 0.52) { const v = reach(u); if (v > 0.2) box(plain, f, u - 0.013, u + 0.013, 0, v, 0, 0.035, mul(h.roofCol, 1.08), 'btd'); }
    };
    /** Hipped roof over a rectangle. y is the height where the slope meets the wall line. */
    const hipped = (Q: Rect, y: number, slopeT: number, over: number, boxed: boolean) => {
      const u0 = -Q.la, u1 = Q.la, v0 = -Q.lb, v1 = Q.lb, at3 = (u: number, v: number, y: number) => local(u, v, y, Q), shift = (Q.cx - R.cx) * Q.ax + (Q.cy - R.cy) * Q.ay, side = (Q.cy - R.cy) * Q.ax - (Q.cx - R.cx) * Q.ay, cap = mul(h.roofCol, 0.8);
      const c: P2[] = [[u0 - over, v0 - over], [u1 + over, v0 - over], [u1 + over, v1 + over], [u0 - over, v1 + over]], lu = (u1 - u0) / 2 + over, lv = (v1 - v0) / 2 + over, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      const m = Math.min(lu, lv), low = y - over * slopeT, high = low + m * slopeT, ends: P2[] = lu >= lv ? [[um - (lu - lv), vm], [um + (lu - lv), vm]] : [[um, vm - (lv - lu)], [um, vm + (lv - lu)]], th = 0.16, cs = 1 / Math.hypot(1, slopeT);
      const nearest = (q: P2) => (Math.hypot(ends[0]![0] - q[0], ends[0]![1] - q[1]) <= Math.hypot(ends[1]![0] - q[0], ends[1]![1] - q[1]) ? ends[0]! : ends[1]!);
      c.forEach((a, k) => {
        const b = c[(k + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, ra = nearest(a), rb = nearest(b);
        const pts: P2[] = ra === rb ? [a, b, rb] : [a, b, rb, ra], o = at3(a[0], a[1], low), e = at3(b[0], b[1], low);
        const along: V3 = [(e[0] - o[0]) / L, 0, (e[2] - o[2]) / L], wall = new Frame(o, along, [0, 1, 0]), upV: V3 = [-wall.w[0] * cs, slopeT * cs, -wall.w[2] * cs], f = new Frame(o, along, upV);
        // Measured from the house's own axes, so slopes that share a plane share their tiles too.
        const uv = pts.map(([u, v]): P2 => [(u + shift) * du + (v + side) * dv + 80, ((v - a[1]) * du - (u - a[0]) * dv) / cs]);
        roofBuf.poly(pts.map(([u, v]) => { const t = (v - a[1]) * du - (u - a[0]) * dv; return at3(u, v, low + t * slopeT); }), f.w, uv, h.roofCol);
        seams(f, L, (u) => Math.min(u, L - u, m) / cs - 0.05);
        rect(plain, wall, 0, L, -th, 0, 0, trim);
        if (near && boxed) gutter(wall.at(0, -0.03, 0.005), L);
        if (near) tube(ridges, [at3(a[0], a[1], low + 0.02), at3(ra[0], ra[1], high + 0.02)], h.cover === 'sheet' ? 0.045 : 0.085, 5, cap);
      });
      if (near && ends[0]![0] + ends[0]![1] !== ends[1]![0] + ends[1]![1]) tube(ridges, [at3(ends[0]![0], ends[0]![1], high + 0.03), at3(ends[1]![0], ends[1]![1], high + 0.03)], h.cover === 'sheet' ? 0.05 : 0.1, 5, cap);
      plain.poly([...c].reverse().map(([u, v]) => at3(u, v, low - th)), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(trim, 0.8));
    };

    /** Closes the top of the walls where the roof's rectangles leave a sliver open. */
    const lid = (y: number) => {
      const b = buf('plain'), i0 = b.pos.length / 3;
      for (const q of p) b.vert([q[0], y, -q[1]], [0, 1, 0], 0, 0, cap);
      for (const t of THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), [])) b.idx.push(i0 + t[0]!, i0 + t[1]!, i0 + t[2]!);
    };
    const localIn = local;
    let peak = top;
    if (h.roof === 'hip') {
      for (const Q of h.parts) { hipped(Q, top + 0.05, pitch, h.over, true); peak = Math.max(peak, top + Q.lb * pitch); }
      if (h.parts.length > 1) lid(top + 0.04);
      if (extra('tower')) {
        const f = Frame.facing(...at2(new Frame(local(R.la * 0.12, 0, 0), [1, 0, 0], [0, 1, 0]), 0), 0, bx, by), y = peak + 2.6;
        box(buf('brick'), f, -2.7, 2.7, top, y, -3.2, 3.2, hex('#93543f', 1.25), 'd');
        for (const s of [1, -1]) for (const g of [new Frame(f.p(0, 0, s * 3.2), [f.u[0] * s, 0, f.u[2] * s], [0, 1, 0]), new Frame(f.p(s * 2.7, 0, 0), [-f.w[0] * s, 0, -f.w[2] * s], [0, 1, 0])]) glazing(g.at(0, 0, 0.1), { u0: -0.6, u1: 0.6, y0: top + 1.2, y1: y - 0.5, kind: 'window', cell: 0, level: 9 }, 0.06);
        box(plain, f, -2.85, 2.85, y, y + 0.18, -3.35, 3.35, hex('#5a5c5e'), '');
      }
    } else if (h.roof === 'mansard' && !gambrel) {
      const M = h.parts[0] ?? R, inset = 0.9, tall = 2.3, out = 0.22, c: P2[] = [[-M.la - out, -M.lb - out], [M.la + out, -M.lb - out], [M.la + out, M.lb + out], [-M.la - out, M.lb + out]], local = (u: number, v: number, y: number): V3 => localIn(u, v, y, M);
      for (const Q of h.parts.slice(1)) hipped(Q, top + 0.05, 0.5, 0.3, false);
      if (h.parts.length > 1) lid(top + 0.04);
      c.forEach((a, k) => {
        const b = c[(k + 1) % 4]!, s = (q: P2): P2 => [q[0] - Math.sign(q[0]) * (inset + out), q[1] - Math.sign(q[1]) * (inset + out)], o = local(a[0], a[1], top), e = local(b[0], b[1], top), L = Math.hypot(b[0] - a[0], b[1] - a[1]), a1 = s(a), b1 = s(b), len = Math.hypot(inset + out, tall);
        const wall = new Frame(o, [(e[0] - o[0]) / L, 0, (e[2] - o[2]) / L], [0, 1, 0]);
        facet(roofBuf, [o, e, local(b1[0], b1[1], top + tall), local(a1[0], a1[1], top + tall)], [wall.w[0], 0.4, wall.w[2]], [[0, 0], [L, 0], [L - inset - out, len], [inset + out, len]], h.roofCol);
        rect(plain, wall, 0, L, -0.2, 0, 0, trim);
        if (near) { gutter(wall.at(0, -0.04, 0.005), L); tube(ridges, [o, local(a1[0], a1[1], top + tall)], 0.07, 5, cap); }
      });
      plain.poly([...c].reverse().map(([u, v]) => local(u, v, top - 0.2)), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(trim, 0.8));
      const T = { ...M, la: M.la - inset, lb: M.lb - inset }, t = Math.min(0.5, 2.2 / T.lb);
      hipped(T, top + tall + 0.12, t, 0.16, false);
      peak = top + tall + T.lb * t;
    } else if (gambrel) {
      // Two slopes on each side, the lower one steep, and a wall at each end.
      const la = R.la + 0.32, run = R.lb + 0.22, low = top - 0.3, th = 0.1, line: P2[] = [[run, low], [R.lb - step + 0.05, top + knee], [0, top + rise], [step - R.lb - 0.05, top + knee], [-run, low]];
      peak = top + rise;
      line.slice(1).forEach(([v1, y1], k) => {
        const [v0, y0] = line[k]!, len = Math.hypot(v1 - v0, y1 - y0), c = Math.abs(v1 - v0) / len, s = (Math.sign(v0 + v1) * Math.abs(y1 - y0)) / len, n: V3 = [bx * s, c, -by * s], q = [local(-la, v0, y0), local(la, v0, y0), local(la, v1, y1), local(-la, v1, y1)];
        facet(roofBuf, q.map((a): V3 => [a[0] + n[0] * th, a[1] + n[1] * th, a[2] + n[2] * th]), n, [[-la, 0], [la, 0], [la, len], [-la, len]], h.roofCol);
        facet(plain, q, neg(n), q.map((): P2 => [0, 0]), mul(trim, 0.8));
        for (const e of [1, -1]) { const a = local(la * e, v0, y0), b = local(la * e, v1, y1); facet(plain, [a, b, [b[0] + n[0] * th, b[1] + n[1] * th - 0.2, b[2] + n[2] * th], [a[0] + n[0] * th, a[1] + n[1] * th - 0.2, a[2] + n[2] * th]], [R.ax * e, 0, -R.ay * e], [[0, 0], [1, 0], [1, 1], [0, 1]], trim); }
      });
    } else if (bent) {
      // Bent sheets side by side, some duller than others.
      const n = Math.max(3, Math.round(R.la / 1.6)), w = (2 * R.la) / n, out = 0.08;
      peak = top + rise;
      ARCH.slice(1).forEach(([v1, y1], k) => {
        const [v0, y0] = ARCH[k]!, m = Math.hypot((v0 + v1) / 2, (y0 + y1) / 2), s = (v0 + v1) / 2 / m, c = (y0 + y1) / 2 / m, normal: V3 = [bx * s, c, -by * s];
        for (let q = 0; q < n; q++) {
          const a = q * w - R.la, b = a + w, at3 = (u: number, v: number, y: number) => local(u, v * (1 + out / R.lb), top + y * (1 + out / R.lb));
          facet(roofBuf, [at3(a, v0, y0), at3(b, v0, y0), at3(b, v1, y1), at3(a, v1, y1)], normal, [[a, k], [b, k], [b, k + 1], [a, k + 1]], mul(h.roofCol, 0.9 + ((q * 7 + (k >> 2) * 3) % 5) * 0.035));
        }
      });
    } else if (gabled) {
      const verge = shed ? 0.2 : modern ? 0.12 : 0.38;
      /** Two slopes that meet in a ridge over the rectangle `Q`. That of a wing reaches into the main roof, so its length already counts what hangs over at the free end. */
      const saddle = (Q: Rect, pitch: number, top: number, rise: number, clip: number, wing: boolean) => {
        const bx = -Q.ay, by = Q.ax, R = Q, local = (u: number, v: number, y: number) => localIn(u, v, y, Q);
        const eave = h.over + (shed ? 0 : 0.04), th = (shed ? 0.1 : 0.2) * Math.hypot(1, pitch), la = Q.la + (wing ? 0 : verge), run = R.lb + eave, low = top - eave * pitch, high = top + rise, cs = 1 / Math.hypot(1, pitch);
        const cv = R.lb - clip / pitch, back = h.roof === 'halfhip' && !wing ? Math.min(R.la * 0.7, (high - top - clip) / 1.5) : 0;
        peak = Math.max(peak, high);
        for (const s of [1, -1]) {
          // corners along the slope: eave, (clipped corner), ridge
          const pts: P2[] = back ? [[-la, run], [la, run], [la, cv], [la - back, 0], [back - la, 0], [-la, cv]] : [[-la, run], [la, run], [la, 0], [-la, 0]], y = (v: number) => low + (run - v) * pitch;
          const lower = pts.map(([u, v]) => local(u, v * s, y(v))), upper = lower.map((q): V3 => [q[0], q[1] + th, q[2]]), n: V3 = [bx * s * pitch * cs, cs, -by * s * pitch * cs];
          facet(roofBuf, upper, n, pts.map(([u, v]): P2 => [u + uvOff, (run - v) / cs]), h.roofCol);
          facet(plain, lower, neg(n), pts.map((): P2 => [0, 0]), mul(trim, 0.8));
          const rims = back ? [0, 1, 5] : [0, 1, 3];
          for (const k of rims) {
            const m = (k + 1) % pts.length, mid: V3 = k === 0 ? [bx * s, 0, -by * s] : [R.ax * Math.sign(pts[k]![0]), 0, -R.ay * Math.sign(pts[k]![0])];
            facet(plain, [lower[k]!, lower[m]!, upper[m]!, upper[k]!], mid, [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
          }
          // Frame lying in the slope, origin at the left end of the eave as seen from outside.
          const o = local(-la * s * -1, run * s, low + th), wall = new Frame(o, [-R.ax * s, 0, R.ay * s], [0, 1, 0]), f = new Frame(o, wall.u, [-wall.w[0] * cs, pitch * cs, -wall.w[2] * cs]), len = run / cs;
          seams(f, 2 * la, (u) => { const e = Math.min(u, 2 * la - u); return back && e < back ? (run - cv * (1 - e / back)) / cs : len; });
          if (!near || shed) continue;
          gutter(wall.at(0, -th * 0.45, 0.005), 2 * la);
          if (wing) continue;
          if (own_ && !back) trifles?.roofThings(plain, f, 2 * la, len, h, s);
          const lights = extra('rooflights') ? 3 : !modern && !fact && A > 75 && h.attic && rnd() < 0.6 ? 1 + Math.floor(rnd() * 2.4) : 0;
          const spare = Math.max(1, la - 1.2 - back);
          for (let k = 0; k < lights; k++) {
            const u = la + ((k + 0.5) / lights - 0.5) * 2 * spare, v = len * 0.52;
            box(plain, f, u - 0.44, u + 0.44, v - 0.66, v + 0.66, -0.02, 0.07, hex('#3a3b3d'), 'b');
            rect(buf('glass'), f, u - 0.36, u + 0.36, v - 0.57, v + 0.57, 0.075, [1, 1, 1], WEATHERED ? [0.76, 0.52, 0.865, 0.8] : [0.01, 0.52, 0.115, 0.98]);
          }
        }
        if (back) for (const s of [1, -1]) { // the clipped ends
          const pts: V3[] = [local(la * s, cv, top + clip), local(la * s, -cv, top + clip), local((la - back) * s, 0, high)], up = pts.map((q): V3 => [q[0], q[1] + th, q[2]]), hint: V3 = [R.ax * s, 0.7, -R.ay * s], len = Math.hypot(back, high - top - clip);
          facet(roofBuf, up, hint, [[0, 0], [2 * cv, 0], [cv, len]], h.roofCol);
          facet(plain, pts, neg(hint), [[0, 0], [0, 0], [0, 0]], mul(trim, 0.8));
          facet(plain, [pts[0]!, pts[1]!, up[1]!, up[0]!], [R.ax * s, 0, -R.ay * s], [[0, 0], [1, 0], [1, 1], [0, 1]], trim);
          if (near) for (const k of [0, 1]) tube(ridges, [up[k]!, up[2]!], 0.085, 5, cap);
        }
        if (near) tube(ridges, [local(back - la, 0, high + th), local(la - back, 0, high + th)], shed ? 0.06 : h.cover === 'sheet' ? 0.06 : 0.11, 6, cap);
      };
      saddle(R, pitch, top, rise, clip, false);
      for (const [i, g] of h.gables.entries()) {
        const at3 = (u: number, v: number, y: number) => localIn(u, v, y, g), high = g.lb * g.pitch, raised = top + g.lift, gx = -g.ay, gy = g.ax, attic = h.accent?.on === 'attic' ? h.accent : undefined;
        const m = attic?.wall ?? h.wall, c = attic?.colour ?? wallCol, wallAt = (q: P2[], on: (a: number, y: number) => V3, n: V3) => facet(buf(m), q.map(([a, y]) => on(a, y)), n, q.map(([a, y]): P2 => (m === 'timber' && h.level ? [y - floor, a + uvOff] : [a + uvOff, y - floor])), c);
        if (i) {
          const [e0, e1] = g.ends.map((open) => (open ? verge : 0)) as P2, d = (e1 - e0) / 2;
          saddle({ ...g, cx: g.cx + g.ax * d, cy: g.cy + g.ay * d, la: g.la + (e0 + e1) / 2 }, g.pitch, raised - 0.012 * i, high, high, true); // a little lower, or two slopes in one plane would flicker
        }
        for (const end of [0, 1] as const) if (g.ends[end]) {
          // Where another wing stands before a gable the outline has no wall, but one shows over its roof.
          const s = end ? 1 : -1, seen = ending.flat().reduce((sum, o) => sum + (o.g === g && !o.side && o.end === end ? Math.min(g.lb, Math.max(o.from, o.to)) - Math.max(-g.lb, Math.min(o.from, o.to)) : 0), 0), most = i ? high : clip, flatTop = g.lb - most / g.pitch;
          if (seen < 2 * g.lb - 0.4) wallAt([[-g.lb, top - 0.05], [g.lb, top - 0.05], [g.lb, raised], [flatTop, raised + most], [-flatTop, raised + most], [-g.lb, raised]], (v, y) => at3(s * (g.la - 0.2), v, y), [g.ax * s, 0, -g.ay * s]);
          // The sides of a dormer as wide as a wing, from the front of the house back into the main roof.
          if (g.lift) for (const k of [1, -1]) { const u1 = g.la - g.out[end] + 0.1, u0 = u1 - g.lift / pitch - 0.5; wallAt([[u0, top - 0.05], [u1, top - 0.05], [u1, raised + 0.02], [u0, raised + 0.02]], (u, y) => at3(s * u, k * g.lb, y), [gx * k, 0, -gy * k]); }
        }
      }
      if (h.gables.length > 1) lid(top + 0.04);
      // Where the outline has a bite out of a corner the roof carries on over it: a porch, held up by a post.
      if (near && !shed && !h.gables.length) for (const k of [1, -1]) for (const s of [1, -1]) {
        const e = R.cx + R.ax * k * (R.la - 0.15) + bx * s * (R.lb - 0.15), n = R.cy + R.ay * k * (R.la - 0.15) + by * s * (R.lb - 0.15);
        if (inside(p, e, n) || p.some((q) => Math.hypot(q[0] - e, q[1] - n) < 0.8) || blockedAt(e, n)) continue;
        const f = Frame.facing(e, n, 0, bx * s, by * s);
        box(plain, f, -0.09, 0.09, heightAt(e, n) - 0.3, under(R.lb - 0.15) + 0.02, -0.09, 0.09, trim, 'td');
        box(buf('plaster'), f, -0.17, 0.17, heightAt(e, n) - 0.4, heightAt(e, n) + 0.35, -0.17, 0.17, plinthCol, 'd');
      }
    } else {
      // Flat: either behind a low wall, or a thick slab reaching past the walls.
      const slab = h.roof === 'slab', reach = slab ? (big ? 0.35 : 0.6) : 0.05, outer = offset(p, reach), innerP = slab ? outer : offset(p, -0.26), y0 = slab ? top - 0.02 : wallTop - 0.05, y1 = slab ? top + 0.3 : wallTop + 0.03;
      const capCol = slab ? (modern ? hex('#3a3c3f') : hex('#d6d3ca')) : near ? pick(rnd(), [hex('#3a3c3f'), ZINC, hex('#5c5a56')]) : hex('#5a5c5e'), w = (q: P2, y: number): V3 => [q[0], y, -q[1]];
      p.forEach((a, i) => {
        const j = (i + 1) % p.length, b = p[j]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: V3 = [(b[1] - a[1]) / L, 0, (b[0] - a[0]) / L], uv: P2[] = [[0, 0], [L, 0], [L, 0.3], [0, 0.3]];
        plain.poly([w(outer[i]!, y0), w(outer[j]!, y0), w(outer[j]!, y1), w(outer[i]!, y1)], n, uv, capCol);
        if (!slab) plain.poly([w(outer[i]!, y1), w(outer[j]!, y1), w(innerP[j]!, y1), w(innerP[i]!, y1)], [0, 1, 0], uv, capCol);
        if (near) {
          plain.poly([w(a, y0), w(b, y0), w(outer[j]!, y0), w(outer[i]!, y0)], [0, -1, 0], uv, slab ? (modern ? hex('#8a6243') : mul(capCol, 0.8)) : capCol);
          if (!slab) buf('plaster').poly([w(innerP[j]!, top), w(innerP[i]!, top), w(innerP[i]!, y1), w(innerP[j]!, y1)], neg(n), [[0, 3], [L, 3], [L, 3.4], [0, 3.4]], h.wall === 'plaster' ? wallCol : hex('#8b8880'));
        }
      });
      const c = pick(rnd(), [hex('#4a4a4a'), hex('#6b6862'), hex('#3c3d3f')]), b = buf('plaster'), i0 = b.pos.length / 3, ty = slab ? y1 : near ? top : y1 - 0.01;
      for (const q of innerP) b.vert([q[0], ty, -q[1]], [0, 1, 0], q[0], q[1] + 6000, c);
      for (const t of THREE.ShapeUtils.triangulateShape(innerP.map((q) => new THREE.Vector2(q[0], q[1])), [])) b.idx.push(i0 + t[0]!, i0 + t[1]!, i0 + t[2]!);
      if (big) { // lift housings, vents
        const f = Frame.facing(R.cx, R.cy, ty, bx, by), n = Math.max(1, Math.round(R.la / 12)), tall = storeys >= 5 ? 2.6 : 1.1;
        for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n - 0.5) * 2 * R.la * 0.8, s = storeys >= 5 ? 2 : 0.8; if (inside(p, ...at2(f, u))) box(b, f, u - s, u + s, 0, tall, -s, s, mul(wallCol, 0.9), 'd'); }
      }
    }
    /** Which end of the ridge is meant: the one named by `end`, or else the one nearer to the road. */
    const facingEnd = () => { const o = fact?.end ? { x: fact.end[0], n: fact.end[1] } : ctx.route.at(ctx.route.nearest(R.cx, R.cy)); return Math.sign((o.x - R.cx) * R.ax + (o.n - R.cy) * R.ay) || 1; };
    const crossOn = (e: number, n: number, y: number) => { const f = Frame.facing(e, n, 0, R.ax, R.ay); box(plain, f, -0.04, 0.04, y - 0.1, y + 1.5, -0.04, 0.04, DARK); box(plain, f, -0.36, 0.36, y + 0.95, y + 1.03, -0.04, 0.04, DARK); };
    if (extra('cross')) { const u = h.roof === 'hip' ? 0 : facingEnd() * (R.la - 0.2); crossOn(R.cx + R.ax * u, R.cy + R.ay * u, peak); }
    // A church has its two towers at the end nearer to the road, or one in the middle of it if it is narrow or has only a `tower`.
    const single = extra('tower') && h.roof === 'gable';
    if (extra('towers') || single) {
      const to = facingEnd(), half = single ? Math.min(3, R.lb * 0.45) : Math.min(2.1, R.lb * 0.36), wide = R.lb > 5 && !single, tall = peak + (single ? 3 : 1.4);
      for (const v of wide ? [R.lb - half + 0.3, half - R.lb - 0.3] : [0]) {
        const u = to * (R.la - half + 0.35), T: Rect = { ...R, cx: R.cx + R.ax * u + bx * v, cy: R.cy + R.ay * u + by * v, la: half, lb: half }, base = floor - 0.4;
        for (const [e, n] of [[R.ax, R.ay], [-R.ax, -R.ay], [bx, by], [-bx, -by]] as const) {
          const f = Frame.facing(T.cx + e * half, T.cy + n * half, 0, e, n);
          rect(buf(h.wall === 'timber' ? 'timber' : 'plaster'), f, -half, half, base, tall, 0, wallCol);
          for (const [y0, y1, w] of [[floor + 1.2, floor + 3, 0.5], [top - 1.6, top + 0.4, 0.5], [tall - 2.5, tall - 0.8, 0.62]] as const) {
            rect(plain, f, -w - 0.14, w + 0.14, y0 - 0.14, y1 + 0.14, 0.02, frameCol);
            rect(buf('glass'), f, -w, w, y0, y1, 0.035, [1, 1, 1], WEATHERED ? [0.76, 0.52, 0.865, 0.8] : [0.01, 0.52, 0.115, 0.98]);
          }
          for (const y of [top + 0.9, tall - 0.25]) box(plain, f, -half - 0.1, half + 0.1, y, y + 0.2, 0, 0.1, single ? frameCol : mul(wallCol, 0.8), 'b');
        }
        hipped(T, tall + 0.05, 1.05, 0.28, false);
        crossOn(T.cx, T.cy, tall + half * 1.05);
      }
    }

    if (own_ && poles.length) { // the cable from the nearest pole to the corner of the wall that is closest to it
      const reach = (q: (typeof poles)[number]) => Math.hypot(q.p[0] - R.cx, q.p[1] - R.cy), q = poles.reduce((m, o) => (reach(o) < reach(m) ? o : m));
      if (reach(q) < 34 && !inside(p, ...q.p)) {
        const e = p.reduce((m, o) => (Math.hypot(o[0] - q.p[0], o[1] - q.p[1]) < Math.hypot(m[0] - q.p[0], m[1] - q.p[1]) ? o : m)), l = Math.hypot(e[0] - R.cx, e[1] - R.cy) || 1, x = e[0] + ((e[0] - R.cx) / l) * 0.08, y = e[1] + ((e[1] - R.cy) / l) * 0.08;
        const way = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((k): P2 => [x + (q.p[0] - x) * k, y + (q.p[1] - y) * k]);
        if (!plans.some((o) => o !== h && Math.hypot(o.R.cx - R.cx, o.R.cy - R.cy) < 60 && way.some((s) => inside(o.p, ...s)))) trifles?.service(plain, [q.p[0], heightAt(...q.p) + (q.high ?? 9.2) - 0.9, -q.p[1]], [x, top - h.over * pitch - 0.35, -y]);
      }
    }
    // chimney
    if (!shed && !big && !(modern && h.roof === 'flat' && rnd() < 0.6) && (near || rnd() < 0.6)) {
      const n = (A > 170 && rnd() < 0.5) || extra('chimney2') ? 2 : 1, m: Mat = h.wall === 'plaster' && rnd() < 0.55 ? 'plaster' : 'brick', cc = modern ? hex('#4c4e51') : m === 'plaster' ? wallCol : h.wall === 'brick' ? wallCol : pick(rnd(), BRICK);
      const main = h.parts[0] ?? R;
      for (let k = 0; k < n; k++) {
        const u = (k ? -1 : 1) * main.la * (0.12 + rnd() * 0.3), w = (rnd() - 0.5) * 1.4, hw = 0.26 + rnd() * 0.2, hd = 0.26, y1 = (h.roof === 'flat' || h.roof === 'slab' ? top + 0.6 : peak) + 0.75 + rnd() * 0.35;
        const o = local(u, w, 0, main), f = Frame.facing(o[0], -o[2], 0, -main.ay, main.ax);
        box(buf(modern ? 'plain' : m), f, -hw, hw, top - 0.2, y1, -hd, hd, cc, 'd');
        box(plain, f, -hw - 0.05, hw + 0.05, y1, y1 + 0.07, -hd - 0.05, hd + 0.05, CONCRETE);
        if (near) {
          for (const s of [-1, 1]) box(plain, f, s * hw * 0.7 - 0.02, s * hw * 0.7 + 0.02, y1 + 0.07, y1 + 0.24, -0.02, 0.02, DARK, 'td');
          box(plain, f, -hw, hw, y1 + 0.24, y1 + 0.27, -hd, hd, hex('#4b4d4f'));
          if (own_ && !k && !modern && h.own % 5 < 2) trifles?.aerial(plain, f.at(hw + 0.03, 0, 0), y1, h.own);
        }
      }
    }
  };
  // On the long loop a phone has no room for all of those at once: they come ahead of the rider and go behind them. So they do on a computer where there are very many.
  const come = new Map<string, Row>(), passing = !!ctx.meta.tiles && (onPhone() || plans.filter(fine).length > KEPT), { ahead, behind, size } = onPhone() ? PHONE : DESK;
  for (const [slot, h] of plans.entries()) {
    if (passing && fine(h)) {
      const { cx, cy } = h.R, key = `${Math.floor(cx / size)},${Math.floor(cy / size)}`, row = come.get(key) ?? { slots: [], meshes: null, x: 0, z: 0 };
      row.x += (cx - row.x) / (row.slots.length + 1); row.z += (-cy - row.z) / (row.slots.length + 1);
      row.slots.push(slot);
      come.set(key, row);
      continue;
    }
    raise(h, slot);
    if (slot % 6 === 5) await pause();
  }

  const pieces = new Pieces('buildings', ctx.route), { object } = pieces;
  let triangles = 0;
  const make = ([key, b]: [string, Buf]) => {
    const name = key.split('|')[0] as Mat, mesh = new THREE.Mesh(b.geometry(), materials[name]);
    mesh.name = `building-${key}`;
    mesh.castShadow = name !== 'glass' && key.includes('near');
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (key.includes('near') && name !== 'glass') mesh.renderOrder = -1; // walls first: they hide a lot of costly ground and leaves
    triangles += b.triangles;
    return mesh;
  };
  for (const c of chunks) pieces.add(make(c), c[0] === 'plain|near' ? FINE : Infinity);
  object.userData.stats = { triangles, draws: chunks.size };
  if (!come.size) return pieces;

  chunks.clear();
  let half: { row: Row; done: number } | null = null;
  const away = (r: Row, c: THREE.Vector3) => Math.hypot(r.x - c.x, r.z - c.z);
  return {
    object,
    update(camera) {
      pieces.update(camera);
      let next: Row | null = null, least = ahead;
      for (const r of come.values()) {
        const d = away(r, camera.position);
        if (r.meshes) { if (d > behind) { for (const m of r.meshes) { object.remove(m); m.geometry.dispose(); } r.meshes = null; } } else if (d < least) { least = d; next = r; }
      }
      // A row that is half built is finished first, unless the view has jumped to another place.
      if (half && away(half.row, camera.position) > behind) { half = null; chunks.clear(); }
      if (!half && next) half = { row: next, done: 0 };
      if (half) unfinished();
      const till = spare(least < 200 ? 1e4 : 3);
      while (half) {
        const { row, done } = half;
        if (done < row.slots.length) { const slot = row.slots[done]!; raise(plans[slot]!, slot); half.done++; } else {
          row.meshes = [...chunks].map(make);
          for (const m of row.meshes) { slim(m); object.add(m); }
          chunks.clear();
          half = null;
        }
        if (performance.now() > till) break;
      }
    },
  };
}

/** A flat face given in any order around its rim; turned to look along `hint`. */
function facet(b: Buf, pts: V3[], hint: V3, uvs: P2[], c: RGB): void {
  let n: V3 = [0, 0, 0];
  for (let i = 1; i + 1 < pts.length; i++) {
    const [o, p, q] = [pts[0]!, pts[i]!, pts[i + 1]!], m = cross([p[0] - o[0], p[1] - o[1], p[2] - o[2]], [q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
    n = [n[0] + m[0], n[1] + m[1], n[2] + m[2]];
  }
  n = unit(n);
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) b.poly([...pts].reverse(), neg(n), [...uvs].reverse(), c);
  else b.poly(pts, n, uvs, c);
}

/** East/north of a point in a frame. */
function at2(f: Frame, u: number, w = 0): P2 {
  const q = f.p(u, 0, w);
  return [q[0], -q[2]];
}
