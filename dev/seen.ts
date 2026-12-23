/**
 * Which patches of wood can be seen from which stretch of the loop, and from how far away? Most trees stand behind others, and the game need not draw them.
 * From the console of the game's page: `const m = await import('/dev/seen.ts'); const k = m.start(game); await k.look(0, 1300); … k.picture(0)` and `k.views()`,
 * save them as far.png and views.png, and tools/seen.py packs them for the game. Go round once on low and once on high: other trees are drawn in full there. Make both anew when trees, streets or houses have moved. Reload the page afterwards.
 */
import * as THREE from 'three';
import type { World } from '../src/world/world';
import { ACROSS, SEEN_CELL, SEEN_STEP, SQUARES, STRETCH, squareOf, stretches } from '../src/world/seen';

/** Pixels of the pictures it looks at, 90° each way; how many of them make a patch count as seen from a stretch; what is added to the number of a patch for bushes. */
const SIZE = 1024, FEW = 1, BUSH = 1 << 18;
/** Where cameras are: across the road and above it, one after the other. */
const PLACES = [[1.25, 1.9], [-2.2, 1.3], [3.4, 2.8], [0, 1.7], [6, 1.7], [-3, 2.4]] as const;

export function start({ world }: { world: World }) {
  const { renderer, scene, camera, data, env } = world, half = data.meta.half, n = Math.ceil((2 * half) / SEEN_CELL);
  renderer.setAnimationLoop(null);
  renderer.shadowMap.autoUpdate = false;
  /** Metres, by how many pixels at once were seen: a single one, or a few. */
  const far = [1, 3].map(() => ({ tree: new Float32Array(n * n), bush: new Float32Array(n * n) })), count = new Uint16Array(BUSH * 2), touched: number[] = [];
  const done = new Set<THREE.Material>(), rounds = stretches(data.route.length), views = Array.from({ length: rounds }, () => new Uint8Array(SQUARES * SQUARES)), every: THREE.Mesh[] = [], chosen: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial, key = String(mat.customProgramCacheKey());
    if (!key.startsWith('env:far')) { mat.colorWrite = false; return; }
    const a = mesh.instanceMatrix.array, id = new Float32Array(mesh.instanceMatrix.count), bush = key.startsWith('env:far-bush');
    for (let i = 0; i < id.length; i++) id[i] = 1 + (bush ? BUSH : 0) + Math.floor((a[i * 16 + 14]! + half) / SEEN_CELL) * n + Math.floor((a[i * 16 + 12]! + half) / SEEN_CELL);
    mesh.geometry.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 1));
    // The game keeps two lists: all of them, and those it chose.
    (mesh.count === id.length ? every : chosen).push(mesh);
    if (done.has(mat)) return;
    done.add(mat);
    const before = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      before.call(mat, s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aId; flat varying float vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvId = aId;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vId;')
        .replace('#include <dithering_fragment>', 'gl_FragColor = vec4(mod(vId, 256.0), mod(floor(vId / 256.0), 256.0), floor(vId / 65536.0), 255.0) / 255.0;');
    };
    mat.customProgramCacheKey = () => `${key}:id`;
    mat.alphaToCoverage = false;
    mat.needsUpdate = true;
  });
  world.env.sky.visible = false;
  // The part that plants grass takes long after every jump, and grass hides no tree.
  const parts = world.parts.filter((p) => !('setDensity' in p)), rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Uint8Array(SIZE * SIZE * 4), id = new Uint32Array(px.buffer);
  camera.fov = 90; camera.aspect = 1; camera.updateProjectionMatrix();
  const at = new THREE.Vector3(), focus = new THREE.Vector3();
  let renders = 0;
  return {
    far, n,
    async look(from: number, to: number, step = 5) {
      const t0 = performance.now();
      for (let s = from, k = Math.round(from / step); s < to; s += step, k++) {
        const p = data.route.at(s), [right, up] = PLACES[k % PLACES.length]!;
        camera.position.set(p.x + p.dn * right, p.z + up, -(p.n - p.dx * right));
        for (let d = 0; d < 4; d++) {
          const a = Math.atan2(p.dn, p.dx) + (d * Math.PI) / 2 + (k % 2) * 0.785;
          camera.lookAt(at.set(camera.position.x + Math.cos(a) * 10, camera.position.y, camera.position.z - Math.sin(a) * 10));
          camera.updateMatrixWorld();
          env.update(focus.copy(camera.position));
          for (const q of parts) q.update?.(camera, 0, 0);
          for (const m of every) m.visible = true;
          for (const m of chosen) m.visible = false;
          renderer.setRenderTarget(rt);
          renderer.setClearColor(0, 0);
          renderer.clear();
          renderer.render(scene, camera);
          renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, px);
          renders++;
          for (let i = 0; i < id.length; i++) {
            const v = id[i]! & 0xffffff;
            if (v && count[v - 1]!++ === 0) touched.push(v - 1);
          }
          for (const c of touched) {
            const cell = c % BUSH, x = ((cell % n) + 0.5) * SEEN_CELL - half, z = (Math.floor(cell / n) + 0.5) * SEEN_CELL - half, m = Math.hypot(x - camera.position.x, z - camera.position.z);
            far.forEach((f, i) => { if (count[c]! >= [1, 3][i]!) { const list = c >= BUSH ? f.bush : f.tree; list[cell] = Math.max(list[cell]!, m); } });
            if (count[c]! >= FEW) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) views[Math.floor(data.route.wrap(s) / STRETCH)]![squareOf(x + a * SEEN_CELL, z + b * SEEN_CELL)]! |= c >= BUSH ? 2 : 1;
            count[c] = 0;
          }
          touched.length = 0;
        }
        if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      renderer.setRenderTarget(null);
      return { seconds: (performance.now() - t0) / 1000, renders };
    },
    /** For each stretch of the loop all squares, white where something is seen from it. Red: trees, green: bushes. */
    views() {
      const cv = document.createElement('canvas');
      cv.width = ACROSS * SQUARES; cv.height = Math.ceil(rounds / ACROSS) * SQUARES;
      const cx = cv.getContext('2d')!, img = cx.createImageData(cv.width, cv.height);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      views.forEach((list, k) => list.forEach((v, q) => {
        const o = ((Math.floor(k / ACROSS) * SQUARES + Math.floor(q / SQUARES)) * cv.width + (k % ACROSS) * SQUARES + (q % SQUARES)) * 4;
        img.data[o] = v & 1 ? 255 : 0; img.data[o + 1] = v & 2 ? 255 : 0;
      }));
      cx.putImageData(img, 0, 0);
      return new Promise<Blob>((r) => cv.toBlob((b) => r(b!), 'image/png'));
    },
    /** Red: trees, green: bushes, 1 for every 8 m from which they are seen, rounded up; 0: never. What stands beside a seen patch counts as seen from half as far. */
    picture(which = 1) {
      const cv = document.createElement('canvas'), { tree, bush } = far[which]!;
      cv.width = cv.height = n;
      const cx = cv.getContext('2d')!, img = cx.createImageData(n, n);
      const near = (h: Float32Array, i: number, j: number) => {
        let best = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n && y < n) best = Math.max(best, h[y * n + x]! * (a || b ? 0.5 : 1.04)); }
        return best > 0 ? Math.min(255, Math.ceil(best / SEEN_STEP) + 1) : 0;
      };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4; img.data[o] = near(tree, i, j); img.data[o + 1] = near(bush, i, j); img.data[o + 3] = 255; }
      cx.putImageData(img, 0, 0);
      return new Promise<Blob>((r) => cv.toBlob((b) => r(b!), 'image/png'));
    },
  };
}
