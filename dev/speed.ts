/**
 * How long one picture takes, part by part. In the game's own page, from the console:
 * `const m = await import('/dev/speed.ts'); await m.speed(game)`. It stops the game; reload the page afterwards.
 */
import * as THREE from 'three';
import type { World } from '../src/world/world';
import type { CameraMan } from '../src/cameras';

interface Game { world: World; cameras: CameraMan }
/** Junction and start, wood, garden street, river side, houses, car park. */
export const PLACES = [2680, 700, 3715, 3300, 400, 4430, 5030, 1600];

const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

export function stand({ world, cameras }: Game, s: number) {
  cameras.jump();
  cameras.explore(s, 0, 0, 0, 99);
  world.expose(s, 99);
  const dir = world.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  return new THREE.Vector3().copy(world.camera.position).addScaledVector(dir, 30);
}

/** Milliseconds of the graphics chip for one picture; the processor's own part apart. The fastest of a few tries counts: whatever else runs only makes it slower. */
export function once(world: World, focus: THREE.Vector3, tries = 4, each = 4): { gpu: number; cpu: number } {
  const gl = world.renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  world.render(focus, 0.001); wait();
  let gpu = Infinity; const cpu: number[] = [];
  for (let t = 0; t < tries; t++) {
    const t0 = performance.now();
    for (let i = 0; i < each; i++) { const c = performance.now(); world.render(focus, 0.001); cpu.push(performance.now() - c); }
    wait();
    gpu = Math.min(gpu, (performance.now() - t0) / each);
  }
  return { gpu, cpu: middle(cpu) };
}

/** `size`: drawn pixels, not window pixels. */
export function prepare(world: World, size: [number, number] = [2160, 1350]) {
  world.renderer.setAnimationLoop(null);
  world.renderer.setPixelRatio(1);
  world.renderer.setSize(size[0], size[1], false);
  world.camera.aspect = size[0] / size[1];
  world.camera.updateProjectionMatrix();
}

const groups = (world: World) => {
  const out: Record<string, THREE.Object3D[]> = {};
  const put = (k: string, o: THREE.Object3D) => (out[k] ??= []).push(o);
  world.scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh) return;
    const r = m.renderOrder, key = String((m.material as THREE.Material).customProgramCacheKey?.() ?? '');
    if (key.includes('grass') || key.includes('fern')) put('grass', m);
    else if (key.includes('far')) put(key.includes('bush') ? 'far bushes' : 'far trees', m);
    else if (r === -6 || r === -4) put(r === -6 ? 'near bushes' : 'mid bushes', m);
    else if (r === -5 || r === -3) put(r === -5 ? 'near trees' : 'mid trees', m);
    else put('everything else', m);
  });
  out.sky = [world.env.sky];
  return out;
};

export async function speed(game: Game, places = PLACES, o: { parts?: boolean; size?: [number, number] } = {}) {
  const { world } = game, { renderer } = world, table: Record<string, number | string>[] = [];
  prepare(world, o.size);
  renderer.info.autoReset = false;
  for (const s of places) {
    const focus = stand(game, s);
    for (let i = 0; i < 3; i++) world.render(focus, 0.001);
    renderer.info.reset(); world.render(focus, 0.001);
    const { calls, triangles } = renderer.info.render, all = once(world, focus), row: Record<string, number | string> = { s, ms: +all.gpu.toFixed(1), cpu: +all.cpu.toFixed(1), calls, ktri: Math.round(triangles / 1000) };
    if (o.parts) {
      // Without that part: what it costs where it is.
      for (const [name, list] of Object.entries(groups(world))) {
        const was = list.map((m) => m.visible); list.forEach((m) => { m.visible = false; });
        row[name] = +(all.gpu - once(world, focus, 3).gpu).toFixed(1);
        list.forEach((m, i) => { m.visible = was[i]!; });
      }
      renderer.shadowMap.autoUpdate = false;
      row['shadow map'] = +(all.gpu - once(world, focus, 3).gpu).toFixed(1);
      renderer.shadowMap.autoUpdate = true;
    }
    table.push(row);
    await new Promise((r) => setTimeout(r, 30));
  }
  renderer.info.autoReset = true;
  return table;
}

/**
 * Pictures from all round the loop, the same ones every time, to compare two versions of the game pixel by pixel. `to` gets a name and a PNG.
 * Nothing moves in them: wind, water and clock stand still.
 */
export async function shots(game: Game, to: (name: string, png: Blob) => Promise<unknown>, o: { from?: number; until?: number; every?: number; yaws?: number[]; size?: [number, number]; tag?: string } = {}) {
  const { world } = game, { from = 20, until = 5268, every = 132, yaws = [0, 0.9], size = [1280, 800], tag = '' } = o, now = performance.now;
  prepare(world, size);
  let n = 0;
  for (let s = from; s < until; s += every) for (const yaw of yaws) {
    const focus = stand(game, s);
    game.cameras.jump();
    game.cameras.explore(s, yaw, 0, 0, 99);
    world.elapsed = 0;
    performance.now = () => 1e6;
    try { for (let i = 0; i < 3; i++) world.render(focus, 0); } finally { performance.now = now; }
    const png = await new Promise<Blob>((r) => world.renderer.domElement.toBlob((b) => r(b!), 'image/png'));
    await to(`${tag}${String(s).padStart(4, '0')}-${yaw}.png`, png);
    n++;
  }
  return n;
}
