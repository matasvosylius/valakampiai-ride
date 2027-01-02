/** Test page for trees, bushes and grass: views along the loop, contact sheets, timings and single plants up close. */
import * as THREE from 'three';
import { buildBuildings } from '../src/world/buildings';
import { buildProps } from '../src/world/props';
import { groundMatch } from '../src/world/plants';
import type { Quality } from '../src/world/pace';
import { World } from '../src/world/world';
import { yardMask } from '../src/world/yards';

const q = new URLSearchParams(location.search);
const SPOTS = [100, 730, 1600, 2300, 2900, 3400, 3900, 4300, 5000];
const t0 = performance.now();
const world = await World.create(document.getElementById('game')!, (q.get('q') as Quality) ?? 'high', () => {});
if (q.has('town')) { world.add(await buildBuildings(world.ctx)); world.add(await buildProps(world.ctx)); }
await World.filesReady();
const focus = new THREE.Vector3();
interface View { s?: number; up?: number; side?: number; turn?: number; tilt?: number }
let at: Required<View> = { s: Number(q.get('s') ?? 3400), up: 2, side: 1.5, turn: 0, tilt: -0.05 };
function place() {
  const p = world.data.route.at(at.s), c = world.camera.position;
  c.set(p.x + p.dn * at.side, p.z + at.up, -(p.n - p.dx * at.side));
  const a = Math.atan2(p.dx, p.dn) + (at.turn * Math.PI) / 180;
  world.camera.lookAt(c.x + Math.sin(a), c.y + at.tilt, c.z - Math.cos(a));
  focus.set(p.x + Math.sin(a) * 30, p.z, -(p.n + Math.cos(a) * 30));
}
const frame = (dt = 0.016) => { place(); world.expose(at.s, dt); world.render(focus, dt); };
const gl = world.renderer.getContext();
const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
const sheet = document.getElementById('sheet') as HTMLCanvasElement;
/** turn is in degrees, positive to the right. */
function view(o: View = {}) {
  sheet.style.display = 'none';
  at = { s: o.s ?? at.s, up: o.up ?? 2, side: o.side ?? 1.5, turn: o.turn ?? 0, tilt: o.tilt ?? -0.05 };
  world.expose(at.s, 99); frame(); frame();
  const i = world.renderer.info.render;
  return { s: at.s, calls: i.calls, tris: i.triangles, trees: world.forest.drawn };
}
/** Milliseconds per frame while riding, lowest of several short runs. */
function bench(n = 30, runs = 5, step = 0.15) {
  const all: number[] = [];
  for (let k = 0; k < runs; k++) {
    finish();
    const t = performance.now();
    for (let i = 0; i < n; i++) { at.s += step; frame(); }
    finish();
    all.push((performance.now() - t) / n);
  }
  all.sort((a, b) => a - b);
  return [all[0]!, all[Math.floor(runs / 2)]!].map((v) => +v.toFixed(2));
}
/** The plants that overlaps() found over paving: which mesh, metres east and north, and how far over the edge. */
const spots: [string, number, number, number][] = [];
Object.assign(window, {
  spots,
  world, view, bench, frame, THREE, groundMatch,
  /** Average colour (0..255) of the picture between two heights (0 top .. 1 bottom), with and without the grass. */
  compare(v: View, y0: number, y1: number, x0 = 0.55, x1 = 1) {
    const grass = world.parts[world.parts.indexOf(world.forest) + 1]!.object, cv = document.createElement('canvas'), c = world.renderer.domElement;
    cv.width = 200; cv.height = 150;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    return [true, false].map((on) => {
      grass.visible = on; view(v); g.drawImage(c, 0, 0, 200, 150); grass.visible = true;
      const px = g.getImageData(200 * x0, 150 * y0, 200 * (x1 - x0), Math.max(1, 150 * (y1 - y0))).data, sum = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k]! += px[i + k]!;
      return sum.map((t) => +(t / (px.length / 4)).toFixed(1));
    });
  },
  /** Rides on and looks for parts of the picture (of 24 x 18) that change much more in one frame than just before and after. */
  pops(from: number, frames = 80, step = 0.2, turn = 0, side = 1.5) {
    const w = 240, h = 180, W = 24, H = 18, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true })!, tiles: Float32Array[] = [];
    let was: Uint8ClampedArray | null = null;
    view({ s: from, turn, side });
    for (let i = 0; i < frames; i++) {
      at.s += step; frame(0); g.drawImage(world.renderer.domElement, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data, t = new Float32Array(W * H);
      if (was) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[Math.floor(y / 10) * W + Math.floor(x / 10)]! += Math.abs(px[(y * w + x) * 4 + 1]! - was[(y * w + x) * 4 + 1]!) / 100; tiles.push(t); }
      was = px;
    }
    let count = 0, worst = 0;
    const where: Record<number, string[]> = {};
    for (let i = 4; i < tiles.length - 4; i++) for (let k = 0; k < W * H; k++) {
      const around = [-4, -3, -2, -1, 1, 2, 3, 4].map((o) => tiles[i + o]![k]!).sort((a, b) => a - b)[6]!, jump = tiles[i]![k]! - around;
      if (jump > 9) { count++; (where[i] ??= []).push(`${k % W},${Math.floor(k / W)}`); }
      worst = Math.max(worst, jump);
    }
    return { count, worst: +worst.toFixed(1), where };
  },
  /** Several views on one picture. */
  contact(list: View[] = SPOTS.map((s) => ({ s })), cols = 3) {
    const src = world.renderer.domElement, w = innerWidth, h = innerHeight, rows = Math.ceil(list.length / cols), cw = w / cols, ch = h / rows, r = 2;
    sheet.width = w * r; sheet.height = h * r; sheet.style.cssText += `;width:${w}px;height:${h}px`;
    const g = sheet.getContext('2d')!;
    const k = Math.max((cw * r) / src.width, (ch * r) / src.height), sw = (cw * r) / k, sh = (ch * r) / k;
    list.forEach((v, i) => {
      view(v);
      const x = (i % cols) * cw * r, y = Math.floor(i / cols) * ch * r;
      g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, x, y, cw * r, ch * r);
      g.fillStyle = '#fff'; g.font = '22px sans-serif'; g.fillText(`${v.s} / ${v.turn ?? 0}`, x + 8, y + 24);
    });
    sheet.style.display = 'block';
  },
  /** How much the picture changes from frame to frame while riding: a spike means something popped. */
  flicker(from: number, frames = 80, turn = 0, step = 0.15) {
    const w = 256, h = 192, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true })!, out: number[] = [];
    let was: Uint8ClampedArray | null = null;
    view({ s: from, turn });
    for (let i = 0; i < frames; i++) {
      at.s += step; frame(0);
      g.drawImage(world.renderer.domElement, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data;
      if (was) { let d = 0; for (let k = 0; k < px.length; k += 4) d += Math.abs(px[k + 1]! - was[k + 1]!); out.push(d / (w * h)); }
      was = px;
    }
    const sorted = [...out].sort((a, b) => a - b), mid = sorted[out.length >> 1]!;
    return { median: +mid.toFixed(2), worst: +sorted[out.length - 1]!.toFixed(2), spikes: out.map((v, i) => [i, +(v / mid).toFixed(2)]).filter((v) => v[1]! > 1.35) };
  },
  async table(spots = SPOTS) {
    const out: string[] = [];
    for (const s of spots) {
      const v = view({ s });
      bench(8, 1);
      out.push([s, 'draws', v.calls, 'tris', v.tris, JSON.stringify(v.trees), 'ms', bench().join(' / ')].join(' '));
      await new Promise((r) => setTimeout(r, 60));
    }
    return out.join('\n');
  },
  /**
   * Rides a stretch and measures every plant that gets drawn, vertex by vertex, against the street map and the gardens.
   * Counts those with leaves lower than 2.5 m over asphalt, footway or a garden; `deep` is the worst reach over the edge in metres. Each of them is in `spots` afterwards.
   */
  overlaps(from = 0, to = world.data.route.length, step = 12) {
    spots.length = 0;
    const { paving, heightAt } = world.data, seen = new Set<string>(), v = new THREE.Vector3(), m = new THREE.Matrix4();
    const out: Record<string, { all: number; near: number; over: number; deep: number; where: number[]; yard: number; at: number[] }> = {}, garden = yardMask(world.ctx);
    const shapes = new Map<THREE.BufferGeometry, { p: Float32Array; r: number }>();
    const shape = (g: THREE.BufferGeometry) => {
      let k = shapes.get(g);
      if (!k) { const p = g.getAttribute('position').array as Float32Array; let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i]!, p[i + 2]!)); shapes.set(g, (k = { p, r })); }
      return k;
    };
    const plants = world.parts[world.parts.indexOf(world.forest) + 1]!.object, bushes = world.forest.object.children[0]!;
    const list: [string, THREE.InstancedMesh][] = [];
    plants.children.forEach((c, i) => list.push([`grass${i}`, c as THREE.InstancedMesh]));
    const loose = world.parts.find((q) => q.object.name === 'scatter');
    loose?.object.children.forEach((c, i) => { if (i > 1) list.push([`scatter${i}`, c as THREE.InstancedMesh]); }); // all but the stones
    bushes.children.forEach((c, i) => { if ((c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.InstancedMesh).instanceColor) list.push([`bush${i % 10}`, c as THREE.InstancedMesh]); });
    world.forest.object.children.forEach((c) => { if ((c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.InstancedMesh).instanceColor) list.push([`tree ${(c as THREE.InstancedMesh).geometry.getAttribute('position').count} ${((c as THREE.InstancedMesh).material as THREE.MeshStandardMaterial).alphaTest ? 'leaves' : 'wood'}`, c as THREE.InstancedMesh]); });
    for (let s = from; s < to; s += step) for (const turn of [0, 180]) {
      at = { ...at, s, turn }; place(); world.camera.updateMatrixWorld();
      for (const p of world.parts) if (p.object === plants || p === loose || p === world.forest) p.update?.(world.camera, 0, 0);
      for (const [name, mesh] of list) for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        const x = m.elements[12]!, z = m.elements[14]!, key = `${mesh.geometry.id} ${x.toFixed(2)} ${z.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const o = (out[name] ??= { all: 0, near: 0, over: 0, deep: 0, where: [], yard: 0, at: [] }), g = shape(mesh.geometry), wide = Math.hypot(m.elements[0]!, m.elements[2]!) * g.r, gap = paving.gap(x, -z);
        o.all++;
        const beside = garden(x, -z) || [0, 1, 2, 3, 4, 5, 6, 7].some((a) => garden(x + Math.cos(a * 0.7854) * wide, -z + Math.sin(a * 0.7854) * wide));
        if (gap > Math.min(3.95, wide) && !beside) continue;
        o.near++;
        let worst = 0;
        let inYard = garden(x, -z);
        const base = heightAt(x, -z);
        for (let k = 0; k < g.p.length; k += 3) { v.set(g.p[k]!, g.p[k + 1]!, g.p[k + 2]!).applyMatrix4(m); if (v.y - base < 2.5) { worst = Math.min(worst, paving.gap(v.x, -v.z)); inYard ||= beside && garden(v.x, -v.z); } }
        if (inYard) { o.yard++; o.at = [Math.round(s), Math.round(x), Math.round(-z)]; }
        if (worst < 0) { spots.push([name, Math.round(x * 10) / 10, Math.round(-z * 10) / 10, Math.round(-worst * 100) / 100]); o.over++; if (-worst > o.deep) { o.deep = -worst; o.where = [Math.round(s), Math.round(x), Math.round(-z)]; } }
      }
    }
    return Object.entries(out).map(([k, o]) => `${k}: ${o.all} seen, ${o.near} close, ${o.over} over paving, worst ${o.deep.toFixed(2)} m at ${o.where.join(' ')}, ${o.yard} in gardens ${o.at.join(' ')}`).join('\n');
  },
  loaded: Math.round(performance.now() - t0),
});
document.title = 'ready';
