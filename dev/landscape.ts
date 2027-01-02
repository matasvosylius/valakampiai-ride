import * as THREE from 'three';
import { buildBuildings } from '../src/world/buildings';
import { buildCars, type CarsPart } from '../src/world/cars';
import { buildProps } from '../src/world/props';
import { parked } from '../src/world/streets';
import { buildYards } from '../src/world/yards';
import type { Quality } from '../src/world/pace';
import { World } from '../src/world/world';
const q = new URLSearchParams(location.search);
const t0 = performance.now();
const world = await World.create(document.getElementById('game')!, (q.get('q') as Quality) ?? 'high', () => {});
let cars: CarsPart | null = null;
if (q.has('town')) { world.add(await buildBuildings(world.ctx)); world.add(await buildProps(world.ctx)); world.add(await buildYards(world.ctx)); cars = await buildCars(world.ctx, parked(world.data), 6); world.add(cars); const { graves } = world.ctx.paving.info; if (graves) world.add((await import('../src/world/graves')).buildGraves(world.ctx, graves)); }
const focus = new THREE.Vector3();
let s = Number(q.get('s') ?? 300), speed = Number(q.get('v') ?? 0), up = 2.0, side = 0, turn = 0, tilt = -0.05;
function place() {
  const p = world.data.route.at(s);
  world.camera.position.set(p.x + p.dn * side, p.z + up, -(p.n - p.dx * side));
  const a = Math.atan2(p.dx, p.dn) + turn;
  world.camera.lookAt(world.camera.position.x + Math.sin(a), world.camera.position.y + tilt, world.camera.position.z - Math.cos(a));
  focus.set(p.x + Math.sin(a) * 30, p.z, -(p.n + Math.cos(a) * 30));
}
let last = performance.now();
const frame = (dt = 0.016) => { s += speed * dt; place(); world.expose(s, dt); world.render(focus, dt); };
world.renderer.setAnimationLoop(() => { const n = performance.now(); frame(Math.min(0.1, (n - last) / 1000)); last = n; });
Object.assign(window, {
  world, frame,
  /** Driving cars at fixed places: [distance, metres right of centre, direction, look 0..1, braking]. */
  put(...list: [number, number, 1 | -1, number, boolean?][]) {
    cars?.drive(list.map(([at, x, dir, look, braking = false], slot) => ({ slot, dir, s: at, x, v: 10, drift: 0, mood: 1, passing: false, past: -1, braking, look })), 0.5);
  },
  view(o: { s?: number; up?: number; side?: number; turn?: number; tilt?: number; v?: number }) {
    s = o.s ?? s; up = o.up ?? 2; side = o.side ?? 1.5; turn = o.turn ?? 0; tilt = o.tilt ?? -0.05; speed = o.v ?? 0;
    world.expose(s, 99); frame(0.016); frame(0.016);
    const i = world.renderer.info.render;
    return { s, calls: i.calls, tris: i.triangles, trees: world.forest.drawn };
  },
  /** From the loop at `at` metres towards compass heading `deg`, as in the game's preview; also stops the clock. */
  look(at: number, deg: number, o: { side?: number; up?: number; tilt?: number; fov?: number } = {}) {
    world.renderer.setAnimationLoop(null);
    const r = world.data.route.at(at);
    world.camera.fov = o.fov ?? 56; world.camera.updateProjectionMatrix();
    return (window as unknown as { view(o: object): object }).view({ s: at, side: 0, up: 2, ...o, turn: (deg * Math.PI) / 180 - Math.atan2(r.dx, r.dn) });
  },
  /** Straight down over a point of the loop, `size` metres from top to bottom, north up. */
  above(at: number, size = 200) {
    world.renderer.setAnimationLoop(null);
    const p = world.data.route.at(at), c = world.camera, h = 900;
    c.fov = (2 * Math.atan(size / 2 / h) * 180) / Math.PI;
    c.near = 500; c.far = 1200;
    c.position.set(p.x, p.z + h, -p.n);
    c.up.set(0, 0, -1);
    c.lookAt(p.x, p.z, -p.n);
    c.updateProjectionMatrix();
    world.renderer.toneMappingExposure = 1.3;
    world.render(new THREE.Vector3(p.x, p.z, -p.n), 0.016);
    const [la, lo] = world.data.route.latLon(at), dLa = size / 2 / 111132, dLo = (dLa * c.aspect) / Math.cos((la * Math.PI) / 180);
    return [lo - dLo, la - dLa, lo + dLo, la + dLa].map((v) => v.toFixed(6)).join(',');
  },
  bench(n = 60) {
    const gl = world.renderer.getContext(), px = new Uint8Array(4), t = performance.now();
    for (let i = 0; i < n; i++) { s += 0.15; frame(0.016); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { ms: +((performance.now() - t) / n).toFixed(2), size: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
  },
  loaded: Math.round(performance.now() - t0),
});
document.title = 'ready';
