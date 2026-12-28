/** The dog of Skindeliškė on a plain stage: standing, barking, at a trot and through one stride of its gallop. */
import * as THREE from 'three';
import { devStage } from '../src/world/devstage';
import { DogFigure, pose } from '../src/world/dog';

const { look, scene } = await devStage((ctx) => {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.95 }));
  floor.receiveShadow = true;
  const kinds = [{ v: 0, at: 0, bark: 0 }, { v: 0, at: 0, bark: 1 }, { v: 2.6, at: 0, bark: 0 }, { v: 2.6, at: 0.25, bark: 0 }, ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ v: 6.9, at: k / 8, bark: k === 3 ? 1 : 0 }))];
  const start = performance.now(), dogs = kinds.map((k, i) => { const d = new DogFigure(ctx); d.object.visible = true; d.object.position.set((i % 4) * 1.1 - 1.65, 0, Math.floor(i / 4) * 0.8); d.object.rotation.y = -Math.PI / 2; d.strike(pose({ ...k, mood: 'watch', gaze: i === 1 ? 0.5 : 0, t: 0.1 })); return d; });
  Object.assign(window, { dogs, ms: performance.now() - start });
  return [{ object: floor }, ...dogs.map((d) => ({ object: d.object }))];
});
look(0, 0.25, 0.8, [0, 1.6, 4]);
Object.assign(window, { look, scene, ready: true });
