import * as THREE from 'three';
import { buildBuildings, planHouses } from '../src/world/buildings';
import { buildProps } from '../src/world/props';
import { devStage } from '../src/world/devstage';
import { buildYards } from '../src/world/yards';

// town.html          plain stage: houses and props on a flat-coloured ground
// town.html?extra    the same, plus a made-up hedge and wall
// town.html?world    the real landscape with houses and props added
if (new URLSearchParams(location.search).has('world')) await inWorld(); else await onStage();
document.title = 'ready';

async function inWorld() {
  const { World } = await import('../src/world/world');
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0';
  document.body.append(el);
  const world = await World.create(el, 'high', () => {}), t0 = performance.now();
  world.add(await buildBuildings(world.ctx));
  const t1 = performance.now();
  world.add(await buildProps(world.ctx));
  const t2 = performance.now();
  world.add(await buildYards(world.ctx));
  const took = { buildings: Math.round(t1 - t0), props: Math.round(t2 - t1), yards: Math.round(performance.now() - t2) }, focus = new THREE.Vector3(), { route } = world.data;
  /** Rider's view at distance s, turned `turn` degrees left, `off` metres right of centre. */
  const view = (s: number, turn = 0, up = 2, fov = 58, off = 1.5, tilt = 0) => {
    const q = route.at(s), a = Math.atan2(q.dx, q.dn) - THREE.MathUtils.degToRad(turn), c = world.camera;
    c.fov = fov;
    c.updateProjectionMatrix();
    c.position.set(q.x + q.dn * off, q.z + up, -(q.n - q.dx * off));
    c.lookAt(c.position.x + Math.sin(a), c.position.y + tilt, c.position.z - Math.cos(a));
    focus.set(q.x + Math.sin(a) * 30, q.z, -(q.n + Math.cos(a) * 30));
    for (let i = 0; i < 3; i++) world.render(focus, 0.016);
    const r = world.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, took };
  };
  const plans = planHouses(world.ctx);
  /** Looks at building i from the road: `along` metres past the nearest point, `up` above the road. */
  const aim = (i: number, along = 0, fov = 50, up = 2, off = 1.5) => {
    const { R, top, floor } = plans.find((h) => h.index === i)!, c = world.camera;
    let s = 0, best = Infinity;
    for (let k = 0; k < route.length; k += 2) { const q = route.at(k), d = Math.hypot(q.x - R.cx, q.n - R.cy); if (d < best) { best = d; s = k; } }
    const q = route.at(s + along);
    c.fov = fov;
    c.updateProjectionMatrix();
    c.position.set(q.x + q.dn * off, q.z + up, -(q.n - q.dx * off));
    c.lookAt(R.cx, (top + floor) / 2, -R.cy);
    focus.set((q.x + R.cx) / 2, q.z, -(q.n + R.cy) / 2);
    for (let k = 0; k < 3; k++) world.render(focus, 0.016);
    return { s, calls: world.renderer.info.render.calls, tris: world.renderer.info.render.triangles };
  };
  view(4090, 40);
  world.renderer.setAnimationLoop(() => world.render(focus, 0.016));
  Object.assign(window, { world, view, aim, plans });
}

async function onStage() {
  const stage = await devStage(async (ctx) => {
    // ?extra adds a hedge and a wall beside the road, since the map has neither near the loop.
    if (location.search.includes('extra')) for (const [k, s0] of [['hedge', 2300], ['wall', 2330]] as const) {
      const p = [0, 8, 16, 24].map((d): [number, number] => { const q = ctx.route.at(s0 + d), o = ctx.roadHalfAt(s0 + d) + 4; return [q.x - q.dn * o, q.n + q.dx * o]; });
      ctx.meta.fences.push({ k, p });
    }
    return [await buildBuildings(ctx), await buildProps(ctx), await buildYards(ctx)];
  });
  const { ctx, scene, camera, controls, sun, renderer } = stage;
  const { route, meta } = ctx;
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.updateProjectionMatrix();

  /** Plain ground and asphalt, so anything floating, buried or on the road shows. */
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);
  function layGround(e0: number, n0: number, half = 260) {
    const N = Math.round((2 * half) / meta.step), ox = Math.round((e0 - half) / meta.step) * meta.step, on = Math.round((n0 + half) / meta.step) * meta.step;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const e = ox + i * meta.step, n = on - j * meta.step, k = (i + j) % 2 ? 1 : 0.94;
      pos.push(e, ctx.heightAt(e, n), -n);
      col.push(0.11 * k, 0.15 * k, 0.05 * k);
      if (i < N && j < N) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g0 = pos.length / 3, M = Math.floor(route.length);
    for (let s = 0; s <= M; s++) {
      const q = route.at(s), h = ctx.roadHalfAt(s);
      for (const k of [1, -1]) {
        const e = q.x - q.dn * h * k, n = q.n + q.dx * h * k;
        pos.push(e, ctx.heightAt(e, n) + 0.03, -n);
        col.push(0.055, 0.055, 0.058);
      }
      if (s < M) { const a = g0 + s * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    ground.geometry.dispose();
    ground.geometry = g;
  }

  /** Stand on the road at distance s; look `turn` degrees left of travel. */
  function ride(s: number, turn = 0, eye = 2, fov = 50, off = -1.5) {
    const q = route.at(s), a = THREE.MathUtils.degToRad(turn), dx = q.dx * Math.cos(a) - q.dn * Math.sin(a), dn = q.dn * Math.cos(a) + q.dx * Math.sin(a);
    const e = q.x - q.dn * off, n = q.n + q.dx * off, y = ctx.heightAt(e, n) + eye;
    layGround(q.x, q.n);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(e, y, -n);
    controls.target.set(e + dx * 30, y, -(n + dn * 30));
    sun.target.position.copy(controls.target);
    sun.position.copy(sun.target.position).addScaledVector(ctx.sunDir, 130);
    stage.frame();
    stage.frame();
  }
  /** Stand on the road at the point nearest to building i and look at it. */
  function house(i: number, eye = 2, fov = 40, back = 0) {
    const p = meta.buildings[i]!.p, ce = p.reduce((s, q) => s + q[0], 0) / p.length, cn = p.reduce((s, q) => s + q[1], 0) / p.length;
    let s = 0, best = Infinity;
    for (let k = 0; k < route.length; k += 2) { const q = route.at(k), d = Math.hypot(q.x - ce, q.n - cn); if (d < best) { best = d; s = k; } }
    const q = route.at(s + back), y = ctx.heightAt(q.x, q.n) + eye;
    layGround(q.x, q.n);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(q.x, y, -q.n);
    controls.target.set(ce, meta.buildings[i]!.z + 3, -cn);
    sun.target.position.copy(controls.target);
    sun.position.copy(sun.target.position).addScaledVector(ctx.sunDir, 130);
    stage.frame();
    stage.frame();
    return { s, best };
  }
  /** Nothing below 4.6 m may come within 0.5 m of the asphalt. Measures every vertex and edge midpoint of every prop and house. */
  function checkClear(limit = 0.5) {
    const bad: Record<string, { count: number; worst: number; at: number[] }> = {}, pts: [number, number, number][] = [];
    for (let s = 0; s < route.length; s += 1) { const q = route.at(s); pts.push([q.x, q.n, ctx.roadHalfAt(s)]); }
    const cells = new Map<string, [number, number, number][]>();
    for (const q of pts) { const k = `${Math.floor(q[0] / 12)},${Math.floor(q[1] / 12)}`; cells.set(k, [...(cells.get(k) ?? []), q]); }
    let tested = 0;
    const test = (name: string, x: number, y: number, z: number) => {
      const e = x, n = -z, a = Math.floor(e / 12), b = Math.floor(n / 12);
      let gap = Infinity;
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const q of cells.get(`${i},${j}`) ?? []) gap = Math.min(gap, Math.hypot(q[0] - e, q[1] - n) - q[2]);
      if (gap === Infinity || y - ctx.heightAt(e, n) > 4.6) return;
      tested++;
      if (gap < limit) { const r = (bad[name] ??= { count: 0, worst: 9, at: [] }); r.count++; if (gap < r.worst) { r.worst = +gap.toFixed(2); r.at = [Math.round(e), Math.round(n)]; } }
    };
    const v = new THREE.Vector3(), w = new THREE.Vector3(), im = new THREE.Matrix4();
    for (const part of ['props', 'buildings', 'yards']) scene.getObjectByName(part)?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const pos = o.geometry.attributes.position as THREE.BufferAttribute, idx = o.geometry.index as THREE.BufferAttribute, many = o instanceof THREE.InstancedMesh ? o.count : 1;
      for (let k = 0; k < many; k++) {
        if (o instanceof THREE.InstancedMesh) o.getMatrixAt(k, im); else im.identity();
        for (let i = 0; i < idx.count; i++) {
          v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(im);
          w.fromBufferAttribute(pos, idx.getX(i % 3 === 2 ? i - 2 : i + 1)).applyMatrix4(im);
          test(o.name, v.x, v.y, v.z);
          test(o.name, (v.x + w.x) / 2, (v.y + w.y) / 2, (v.z + w.z) / 2);
        }
      }
    });
    return { tested, bad };
  }
  Object.assign(window, { checkClear, ride, house, layGround, THREE, info: () => ({ ...renderer.info.render, stats: scene.children.map((c) => [c.name, c.userData.stats]).filter((q) => q[1]) }) });
  renderer.toneMappingExposure = 0.9;
  ride(2320, 40);
  /** Close look at a spot beside the road from `dist` metres back along it. */
  function spot(s: number, off: number, up: number, dist: number, fov = 40, eye = 1.8, camOff = 0) {
    const q = route.at(s), h = (ctx.roadHalfAt(s) + Math.abs(off)) * Math.sign(off), e = q.x - q.dn * h, n = q.n + q.dx * h, c = route.at(s - dist);
    const ce = c.x - c.dn * camOff, cn = c.n + c.dx * camOff;
    layGround(q.x, q.n);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(ce, ctx.heightAt(ce, cn) + eye, -cn);
    controls.target.set(e, ctx.heightAt(e, n) + up, -n);
    sun.target.position.copy(controls.target);
    sun.position.copy(sun.target.position).addScaledVector(ctx.sunDir, 130);
    stage.frame();
    stage.frame();
  }
  Object.assign(window, { spot });
}
