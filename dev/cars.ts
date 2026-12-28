import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildCars, type CarSpot } from '../src/world/cars';
import { loadWorldData } from '../src/world/data';
import { Environment } from '../src/world/environment';
import type { WorldContext } from '../src/world/types';
import { World } from '../src/world/world';

// cars.html          one of each type on flat asphalt, in the game's own light
// cars.html?world    a row of cars beside the road in the real landscape
const S = 3969;
if (new URLSearchParams(location.search).has('world')) await inWorld(); else await onStage();
document.title = 'ready';

/** Milliseconds per frame with the cars and without them, read back so the graphics card has really finished. */
function cost(renderer: THREE.WebGLRenderer, draw: () => void, cars: THREE.Object3D, frames = 40) {
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const run = (on: boolean) => { cars.visible = on; draw(); sync(); const t = performance.now(); for (let i = 0; i < frames; i++) draw(); sync(); return (performance.now() - t) / frames; };
  const a: number[] = [], b: number[] = [];
  for (let i = 0; i < 5; i++) { a.push(run(true)); b.push(run(false)); }
  cars.visible = true;
  const mid = (v: number[]) => v.sort((x, y) => x - y)[2]!;
  return { with: +mid(a).toFixed(2), without: +mid(b).toFixed(2), extra: +(mid(a) - mid(b)).toFixed(2) };
}

async function onStage() {
  document.body.style.margin = '0';
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.95;
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 3000), controls = new OrbitControls(camera, renderer.domElement);
  const data = await loadWorldData(), env = await Environment.create(data, scene, renderer, 3072), q = data.route.at(S);
  // Flat ground at the height of the real car park, so the light there applies.
  const e0 = q.x + q.dn * 40, n0 = q.n - q.dx * 40, y0 = q.z;
  const ctx: WorldContext = { scene, renderer, route: data.route, meta: data.meta, heightAt: () => y0, roadHalfAt: data.roadHalfAt, sunDir: data.sunDir, sky: env.air, patch: (m) => env.patch(m), texture: () => new THREE.Texture() };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), env.patch(new THREE.MeshStandardMaterial({ color: 0x4b4a48, roughness: 0.92 })));
  ground.position.set(e0, y0, -n0);
  ground.receiveShadow = true;
  scene.add(ground);
  // All types in the front row, nose to the south-west so the low sun rakes along them; a mixed row far behind.
  const spots: CarSpot[] = [], at = (i: number): [number, number] => [e0 + (i - 2) * 7, n0];
  const colours = [5, 1, 6, 4, 0, 10];
  for (let i = 0; i < colours.length; i++) spots.push({ e: at(i)[0], n: at(i)[1], dirE: 0, dirN: -1, kind: i, paint: colours[i]! });
  for (let i = 0; i < 30; i++) spots.push({ e: e0 - 36 + i * 2.6, n: n0 + 24, dirE: 0, dirN: i % 3 ? -1 : 1 });
  const t0 = performance.now(), cars = await buildCars(ctx, spots, 0, true), built = Math.round(performance.now() - t0);
  scene.add(cars.object);
  const focus = new THREE.Vector3(e0, y0, -n0), size = new THREE.Vector2(innerWidth, innerHeight);
  const fit = () => { renderer.setPixelRatio(1); renderer.setSize(size.x, size.y); camera.aspect = size.x / size.y; camera.updateProjectionMatrix(); };
  const draw = () => { camera.updateMatrixWorld(); env.update(focus); cars.update?.(camera, 0.016, 0); renderer.render(scene, camera); };
  fit();
  addEventListener('resize', () => { size.set(innerWidth, innerHeight); fit(); });
  controls.addEventListener('change', draw);
  /** Look at car i from `turn` degrees off its nose (positive = its right side), `dist` metres away. */
  const look = (i: number, turn = 35, dist = 6, eye = 1.7, fov = 40, aim = 0.7, shift = 0) => {
    const [e, n] = at(i), a = THREE.MathUtils.degToRad(turn), fx = 0, fz = 1, c = Math.cos(a), s = Math.sin(a);
    // Forward is +z here; its right-hand side is -x.
    camera.position.set(e + (fx * c - s) * dist, y0 + eye, -n + fz * c * dist);
    controls.target.set(e, y0 + aim, -n + shift);
    focus.set(e, y0, -n);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls.update();
    draw();
    const r = renderer.info.render;
    return { calls: r.calls, tris: r.triangles };
  };
  Object.assign(window, { THREE, scene, camera, renderer, cars, look, draw, controls, built, stats: cars.object.userData.stats, cost: (n?: number) => cost(renderer, draw, cars.object, n), resize: (w: number, h: number) => { size.set(w, h); fit(); draw(); } });
  look(0);
}

async function inWorld() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0';
  document.body.append(el);
  const world = await World.create(el, 'high', () => {}), { route } = world.data, focus = new THREE.Vector3();
  const spots: CarSpot[] = [];
  // Two rows square to the road, on the side where the car park is.
  for (let i = 0; i < 40; i++) for (const row of [0, 1]) {
    const p = route.at(S - 50 + i * 2.55), d = world.ctx.roadHalfAt(S) + (row ? 15 : 4.2), f = row ? 1 : -1;
    spots.push({ e: p.x + p.dn * d, n: p.n - p.dx * d, dirE: p.dn * f, dirN: -p.dx * f });
  }
  const t0 = performance.now(), cars = await buildCars(world.ctx, spots), built = Math.round(performance.now() - t0);
  world.add(cars);
  /** Rider's view at distance s, turned `turn` degrees left, `off` metres right of centre. */
  const view = (s: number, turn = 0, up = 1.75, fov = 58, off = 1.5, tilt = 0) => {
    const q = route.at(s), a = Math.atan2(q.dx, q.dn) - THREE.MathUtils.degToRad(turn), c = world.camera;
    c.fov = fov;
    c.updateProjectionMatrix();
    c.position.set(q.x + q.dn * off, q.z + up, -(q.n - q.dx * off));
    c.lookAt(c.position.x + Math.sin(a), c.position.y + tilt, c.position.z - Math.cos(a));
    focus.set(q.x + Math.sin(a) * 30, q.z, -(q.n + Math.cos(a) * 30));
    world.expose(s, 9);
    for (let i = 0; i < 3; i++) world.render(focus, 0.016);
    const r = world.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, built };
  };
  view(S - 40, -25);
  Object.assign(window, { THREE, world, cars, view, cost: (n?: number) => cost(world.renderer, () => world.render(focus, 0.016), cars.object, n) });
}
