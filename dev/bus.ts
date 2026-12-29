import * as THREE from 'three';
import type { Vehicle } from '../src/ride/road-users';
import { buildBuses } from '../src/world/buses';
import { loadWorldData } from '../src/world/data';
import { Environment } from '../src/world/environment';
import type { WorldContext } from '../src/world/types';
import '../src/world/world';

// bus.html: a city bus on flat asphalt in the game's own light. In the console:
// look([forward, up, right], [forward, up, right], lens) places the camera in the bus's own axes, set({ doors: 1, ... }) changes the bus, turn(degrees) its heading.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.style.margin = '0';
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 3000), data = await loadWorldData(), env = await Environment.create(data, scene, renderer, 3072), q = data.route.at(3969);
// Flat ground at the height of the real car park, so the light there applies.
const e0 = q.x + q.dn * 40, n0 = q.n - q.dx * 40, y0 = q.z;
let heading = 190;
const route = { at(s: number) { const a = THREE.MathUtils.degToRad(heading), dx = Math.sin(a), dn = Math.cos(a); return { x: e0 + dx * s, n: n0 + dn * s, z: y0, dx, dn }; } };
const ctx = { scene, renderer, route, way: route, meta: data.meta, heightAt: () => y0, roadHalfAt: data.roadHalfAt, sunDir: data.sunDir, sky: env.air, paving: data.paving, patch: (m: THREE.Material) => env.patch(m), texture: () => new THREE.Texture() } as unknown as WorldContext;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), env.patch(new THREE.MeshStandardMaterial({ color: 0x4b4a48, roughness: 0.92 })));
ground.position.set(e0, y0, -n0);
ground.receiveShadow = true;
scene.add(ground);
const t0 = performance.now(), buses = await buildBuses(ctx, 2), built = Math.round(performance.now() - t0);
scene.add(buses.object);
const bus: Vehicle = { kind: 'bus', slot: 0, dir: 1, s: 0, x: 0, v: 0, drift: 0, look: 0.37, braking: false, doors: 0, signal: 0, horns: 0, sign: '15 Turniškės' };
const focus = new THREE.Vector3(e0, y0, -n0);
const draw = () => { camera.updateMatrixWorld(); env.update(focus); buses.update?.(camera, 0, 0); renderer.render(scene, camera); };
const set = (o: Partial<Vehicle>, dt = 0.2) => { Object.assign(bus, o); buses.drive([bus], dt); draw(); };
const world = (p: [number, number, number]) => { const f = route.at(p[0]); return new THREE.Vector3(f.x + f.dn * p[2], y0 + p[1], -(f.n - f.dx * p[2])); };
const look = (from: [number, number, number], to: [number, number, number] = [0, 1.4, 0], fov = 40) => {
  camera.position.copy(world(from)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(world(to));
  draw();
  const r = renderer.info.render;
  return { calls: r.calls, tris: r.triangles };
};
const fit = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(); };
addEventListener('resize', fit);
buses.drive([bus], 0);
/** Milliseconds a frame with the bus and without it, read back so the graphics card has really finished. */
const cost = (frames = 40) => {
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), mid = (v: number[]) => v.sort((x, y) => x - y)[2]!;
  const time = (on: boolean) => { buses.object.visible = on; draw(); sync(); const t = performance.now(); for (let i = 0; i < frames; i++) draw(); sync(); return (performance.now() - t) / frames; };
  const a: number[] = [], b: number[] = [];
  for (let i = 0; i < 5; i++) { a.push(time(true)); b.push(time(false)); }
  buses.object.visible = true;
  return { with: +mid(a).toFixed(2), without: +mid(b).toFixed(2) };
};
Object.assign(window, { THREE, scene, camera, renderer, buses, bus, look, set, draw, cost, built, stats: buses.object.userData.stats, turn: (deg: number) => { heading = deg; set({}); } });
fit();
look([13, 2.2, 6]);
document.title = 'ready';
