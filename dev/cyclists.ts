import * as THREE from 'three';
import { WHO, type Cyclist } from '../src/ride/road-users';
import { buildCyclists } from '../src/world/cyclists';
import { loadWorldData } from '../src/world/data';
import { Environment } from '../src/world/environment';
import type { WorldContext } from '../src/world/types';
import '../src/world/world';

// cyclists.html: the other cyclists on flat asphalt in the game's own light. In the console:
// look([forward, up, right], [forward, up, right], lens) places the camera, row(gap, change) lines them up, turn(degrees) sets their heading,
// who('colibri' | 'tri' | 'rival' | null) shows a team, triathletes, rivals, or regular riders. Use await friends() for playable riders.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.style.margin = '0';
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 3000), data = await loadWorldData(), env = await Environment.create(data, scene, renderer, 3072), q = data.route.at(3969);
const e0 = q.x + q.dn * 40, n0 = q.n - q.dx * 40, y0 = q.z;
let heading = 190;
const route = { grade: () => 0, at(s: number) { const a = THREE.MathUtils.degToRad(heading), dx = Math.sin(a), dn = Math.cos(a); return { x: e0 + dx * s, n: n0 + dn * s, z: y0, dx, dn }; } };
const ctx = { scene, renderer, route, way: route, meta: data.meta, heightAt: () => y0, roadHalfAt: () => 100, sunDir: data.sunDir, sky: env.air, paving: data.paving, patch: (m: THREE.Material) => env.patch(m), texture: () => new THREE.Texture() } as unknown as WorldContext;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), env.patch(new THREE.MeshStandardMaterial({ color: 0x4b4a48, roughness: 0.92 })));
ground.position.set(e0, y0, -n0);
ground.receiveShadow = true;
scene.add(ground);
const t0 = performance.now(), cyclists = await buildCyclists(ctx, 8), built = Math.round(performance.now() - t0);
scene.add(cyclists.object);
const list: Cyclist[] = Array.from({ length: 8 }, (_, i) => ({ slot: i, dir: 1, s: 0, x: (i - 3.5) * 1.1, v: 8, drift: 0, look: (i + 0.5) / 8, power: 180, cadence: 86, wave: 0, gaze: 0, team: null, solo: null, rest: 0, way: 0, turn: 0, blow: 0, cue: 0, how: 'fingers' }));
let some = 8;
const focus = new THREE.Vector3(e0, y0, -n0);
const draw = () => { camera.updateMatrixWorld(); env.update(focus); cyclists.update?.(camera, 0, 0); renderer.render(scene, camera); };
const world = (p: [number, number, number]) => { const f = route.at(p[0]); return new THREE.Vector3(f.x + f.dn * p[2], y0 + p[1], -(f.n - f.dx * p[2])); };
const look = (from: [number, number, number], to: [number, number, number] = [0, 1, 0], fov = 40) => {
  camera.position.copy(world(from)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(world(to));
  draw();
  const r = renderer.info.render;
  return { calls: r.calls, tris: r.triangles };
};
/** Lines them up side by side; `change` alters each of them, `sec` lets them ride on that long. */
const row = (gap = 1.1, change: (c: Cyclist, i: number) => void = () => {}, sec = 1) => { list.forEach((c, i) => { Object.assign(c, { s: 0, x: (i - (some - 1) / 2) * gap, wave: 0, gaze: 0, rest: 0, way: 0, turn: 0, blow: 0, cue: 0, v: 8, cadence: 86, power: 180 }); change(c, i); }); for (let t = 0; t < sec; t += 1 / 30) cyclists.drive(list.slice(0, some), 1 / 30); draw(); };
const who = (kind: Cyclist['team'] | Cyclist['solo']) => {
  const solo = kind === 'tri' || kind === 'rival' ? kind : null;
  some = solo === 'rival' ? 2 : solo ? 3 : kind ? 4 : 7;
  list.forEach((c, i) => Object.assign(c, { solo, team: solo ? null : kind, who: null, look: ((i + 0.5) / some) % 1 + ['energus', 'siandien', 'colibri', 'topteam', 'kalve', 'blitz', 'tri', 'rival'].indexOf(kind ?? '') * 1e-4 }));
  row();
};
const friends = async () => { await cyclists.prepare(WHO); who(null); some = WHO.length; list.forEach((c, i) => { c.who = WHO[i] ?? null; }); row(); };
const fit = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(); };
addEventListener('resize', fit);
/** Milliseconds a frame with these cyclists and without them, read back so the graphics card has really finished. */
const cost = (count = 4, frames = 40) => {
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), mid = (v: number[]) => v.sort((x, y) => x - y)[2]!, few = list.slice(0, count);
  const time = (on: boolean) => { cyclists.object.visible = on; draw(); sync(); const t = performance.now(); for (let i = 0; i < frames; i++) { if (on) cyclists.drive(few, 0.016); draw(); } sync(); return (performance.now() - t) / frames; };
  const a: number[] = [], b: number[] = [];
  for (let i = 0; i < 5; i++) { a.push(time(true)); b.push(time(false)); }
  cyclists.object.visible = true;
  return { with: +mid(a).toFixed(2), without: +mid(b).toFixed(2) };
};
Object.assign(window, { THREE, scene, camera, renderer, cyclists, list, look, row, who, friends, draw, cost, built, stats: cyclists.object.userData.stats, turn: (deg: number) => { heading = deg; row(); } });
fit();
row();
look([5, 1.5, 0]);
document.title = 'ready';
