/** A plain lit stage for building one world part on its own. Used only by the pages in /dev. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadWorldData } from './data';
import { loadSky, skyDome, skyReflection } from './sky';
import type { WorldContext, WorldPart } from './types';

export async function devStage(build: (ctx: WorldContext) => Promise<WorldPart[]> | WorldPart[]) {
  const data = await loadWorldData();
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  document.body.style.margin = '0';
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 3000);
  const controls = new OrbitControls(camera, renderer.domElement);
  const sky = await loadSky(renderer, data.meta.sun), dome = skyDome(sky);
  scene.environment = skyReflection(renderer, dome);
  scene.add(dome);
  const sun = new THREE.DirectionalLight(sky.sun, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const loader = new THREE.TextureLoader();
  const ctx: WorldContext = {
    scene, renderer, route: data.route, way: data.route, drive: data.route, meta: data.meta, heightAt: data.heightAt, roadHalfAt: data.roadHalfAt, sunDir: data.sunDir, sky, paving: data.paving,
    patch: (m, o) => { if (o?.extend) m.onBeforeCompile = o.extend; return m; },
    texture: (url, kind) => {
      const t = loader.load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
      return t;
    },
  };
  const parts = await build(ctx);
  for (const p of parts) scene.add(p.object);
  const look = (x: number, y: number, z: number, from: [number, number, number]) => {
    controls.target.set(x, y, z);
    camera.position.set(x + from[0], y + from[1], z + from[2]);
    sun.target.position.set(x, y, z);
    sun.position.copy(sun.target.position).addScaledVector(data.sunDir, 90);
  };
  const fit = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', fit); fit();
  const clock = new THREE.Clock();
  const frame = () => {
    const dt = Math.min(0.1, clock.getDelta());
    controls.update();
    for (const p of parts) p.update?.(camera, dt, clock.elapsedTime);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(frame);
  const stage = { ctx, scene, camera, controls, sun, look, frame, renderer };
  (window as unknown as { stage: typeof stage }).stage = stage;
  return stage;
}
