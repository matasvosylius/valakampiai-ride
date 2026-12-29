/** The two lads by the flats on a plain stage. `set(i, pose)` stops one of them in the middle of something. */
import * as THREE from 'three';
import { Lads } from '../src/ride/lads';
import { devStage } from '../src/world/devstage';
import { asks, boxes, dance, flexes, floor, Party, runs, type Pose } from '../src/world/party';

const { look, scene, camera, renderer, controls } = await devStage((ctx) => {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d7a4c, roughness: 0.95 }));
  floor.receiveShadow = true;
  const start = performance.now(), party = new Party(ctx, new Lads(ctx.route.length, Math.random, 1), !location.search.includes('low'));
  Object.assign(window, { party, ms: Math.round(performance.now() - start) });
  party.object.visible = true;
  party.object.children.forEach((o, i) => { o.position.set(i ? 0.85 : -0.85, 0, 0); o.rotation.y = Math.PI; });
  return [{ object: floor }, { object: party.object }];
});
look(0, 1, 0, [0, 0.6, 5]);
interface Inside { men: { figure: { strike(p: Pose): void } }[] }
Object.assign(window, { look, scene, camera, renderer, controls, dance, runs, asks, boxes, flexes, floor, set: (i: number, p: Pose) => (window as unknown as { party: Inside }).party.men[i]!.figure.strike(p), ready: true });
document.title = 'ready';
