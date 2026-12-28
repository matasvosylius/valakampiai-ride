/** The view from above on its own, without loading the ride. look(e, n, from, tilt, metres) in the console moves the camera. */
import * as THREE from 'three';
import { Relief, fetchOverview } from '../src/overview/relief';
import { loadWorldData } from '../src/world/data';
import { loadSky } from '../src/world/sky';
import { setAnisotropy, texture } from '../src/world/textures';
import type { WorldContext } from '../src/world/types';
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
document.getElementById('game')!.append(renderer.domElement); setAnisotropy(8);
const [data, files] = await Promise.all([loadWorldData(), fetchOverview()]);
const ctx = { scene: new THREE.Scene(), renderer, route: data.route, meta: data.meta, heightAt: data.heightAt, roadHalfAt: data.roadHalfAt, sunDir: data.sunDir, sky: await loadSky(renderer, data.meta.sun), paving: data.paving, patch: (m: THREE.Material) => m, texture } as unknown as WorldContext;
const t0 = performance.now(), relief = await Relief.create(renderer, ctx, { half: data.meta.half, step: data.meta.step, grid: data.meta.grid, data: data.heights }, files), built = performance.now() - t0;
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 10, 14000 * files.meta.reach);
relief.setRoute(5);
const look = (e = 20, n = -50, from = 180, tilt = 48, d = 2600 * files.meta.reach, stretch = files.meta.stretch) => {
  relief.stretch = stretch;
  const a = THREE.MathUtils.degToRad(from), t = THREE.MathUtils.degToRad(tilt), c = relief.point(e, n);
  camera.position.set(c.x + Math.sin(a) * Math.cos(t) * d, c.y + Math.sin(t) * d, c.z - Math.cos(a) * Math.cos(t) * d); camera.lookAt(c); camera.updateMatrixWorld();
  renderer.render(relief.scene, camera);
  const i = renderer.info.render; return { calls: i.calls, tris: i.triangles, built: Math.round(built) };
};
look();
Object.assign(window, { relief, camera, renderer, look, bench(n = 60) {
  const gl = renderer.getContext(), px = new Uint8Array(4), t = performance.now();
  for (let i = 0; i < n; i++) { camera.position.x += 0.5; renderer.render(relief.scene, camera); }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return { ms: +((performance.now() - t) / n).toFixed(2), size: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
} });
