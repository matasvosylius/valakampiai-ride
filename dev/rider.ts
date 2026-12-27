import * as THREE from 'three';
import { devStage } from '../src/world/devstage';
import { isWho, WHO } from '../src/ride/road-users';
import { costume, Rider, type RiderPose } from '../src/world/rider';

// rider.html: the rider on flat asphalt; ?who=vest, white or violet shows one of the friends.
// rider.html?pictures shows all four side by side, for the choice in Settings. Save that picture as src/ui/riders.webp.
const query = new URLSearchParams(location.search), who = query.get('who'), worn = await costume(isWho(who) ? who : 'own');

const pose: RiderPose = { speed: 0, cadence: 0, power: 220, grade: 0, lean: 0 };
let rider!: Rider, ghost!: Rider, built = 0;
const S = 300;

const stage = await devStage((ctx) => {
  const t0 = performance.now();
  rider = new Rider(ctx, { as: worn });
  built = performance.now() - t0;
  ghost = new Rider(ctx, { ghost: true });
  const p = ctx.route.at(S), heading = Math.atan2(-p.dx, p.dn);
  for (const r of [rider, ghost]) { r.object.position.set(p.x, p.z, -p.n); r.object.rotation.y = heading; }
  ghost.object.translateX(-1.3).translateZ(-1.5);
  ghost.object.visible = false;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x4a4a4b, roughness: 0.92 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(p.x, p.z, -p.n);
  road.receiveShadow = true;
  let live = false;
  Object.assign(window, { play: (on: boolean) => { live = on; } });
  return [{ object: rider.object, update: (_c, dt) => { rider.update(pose, live ? dt : 0); ghost.update(pose, live ? dt : 0); } }, { object: ghost.object }, { object: road }];
});
const { camera, controls, sun, renderer, scene } = stage;
renderer.setAnimationLoop(null);
stage.sun.shadow.camera.left = stage.sun.shadow.camera.bottom = -2.2;
stage.sun.shadow.camera.right = stage.sun.shadow.camera.top = 2.2;
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.012;

/** Camera and target in the rider's own axes: right, up, forward. */
function view(from: [number, number, number], to: [number, number, number], fov = 50) {
  scene.updateMatrixWorld();
  const local = (v: [number, number, number]) => rider.object.localToWorld(new THREE.Vector3(v[0], v[1], -v[2]));
  camera.fov = fov;
  camera.updateProjectionMatrix();
  controls.target.copy(local(to));
  camera.position.copy(local(from));
  sun.target.position.copy(rider.object.position);
  sun.position.copy(sun.target.position).addScaledVector(stage.ctx.sunDir, 60);
  sun.target.updateMatrixWorld();
  controls.update();
  stage.frame();
}

function firstPerson(fov = 58, aspect = 0) {
  rider.setFirstPerson(true);
  stage.frame();
  rider.eye.updateWorldMatrix(true, false);
  camera.fov = fov;
  if (aspect) camera.aspect = aspect;
  camera.updateProjectionMatrix();
  controls.enabled = false;
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  rider.eye.matrixWorld.decompose(p, q, new THREE.Vector3());
  camera.position.copy(p); camera.quaternion.copy(q);
  renderer.render(scene, camera);
}

/** Distance from the shoe's cleat to the pedal axle on the crank, and gap at the ankle, over a full stroke. */
function measure() {
  const keep = { crank: rider.crank, ...pose };
  Object.assign(pose, { cadence: 90, power: 320, speed: 9 });
  for (let i = 0; i < 200; i++) rider.update(pose, 1 / 60);
  const bones: THREE.Bone[] = [];
  rider.object.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });
  const at = (b: THREE.Bone, v: THREE.Vector3) => v.applyQuaternion(b.quaternion).add(b.position);
  let pedal = 0, ankle = 0, lo = 180, hi = 0, wrist = 0;
  for (let i = 0; i < 360; i++) {
    rider.crank = (i / 180) * Math.PI;
    rider.update(pose, 1e-6);
    for (const s of [0, 1]) {
      const m = s ? -1 : 1, thigh = bones[11 + s * 5]!, shank = bones[12 + s * 5]!, foot = bones[13 + s * 5]!, farm = bones[10 + s * 5]!;
      const axle = at(bones[4]!, new THREE.Vector3(m * 0.128, 0, -m * 0.1725));
      pedal = Math.max(pedal, axle.distanceTo(foot.position));
      const heel = at(foot, new THREE.Vector3(-0.005 * m, 0.115, 0.125)), end = at(shank, new THREE.Vector3(0, -0.43, 0));
      ankle = Math.max(ankle, heel.distanceTo(end));
      const hand = at(bones[1]!, new THREE.Vector3(m * 0.222, 0.96 - 0.826, -0.414 + 0.297));
      wrist = Math.max(wrist, hand.distanceTo(at(farm, new THREE.Vector3(0, -0.262, 0))));
      const bend = 180 - THREE.MathUtils.radToDeg(Math.PI - thigh.quaternion.angleTo(shank.quaternion));
      lo = Math.min(lo, bend); hi = Math.max(hi, bend);
    }
  }
  const { crank, ...rest } = keep;
  Object.assign(pose, rest);
  rider.crank = crank;
  const mm = (v: number) => +(v * 1000).toFixed(3);
  return { shoeToPedalMm: mm(pedal), ankleMm: mm(ankle), wristMm: mm(wrist), kneeBendDeg: [+lo.toFixed(1), +hi.toFixed(1)] };
}

/** The same check on the drawn meshes: how far the shoe moves against the pedal spindle on the crank, in mm. */
function slip() {
  const mesh = rider.object.getObjectByProperty('type', 'SkinnedMesh') as THREE.SkinnedMesh, g = mesh.geometry, p = g.getAttribute('position'), si = g.getAttribute('skinIndex');
  const out: number[] = [];
  for (const [foot, side] of [[13, 1], [18, -1]] as const) {
    const axle = new THREE.Vector3(side * 0.0885, 0.27, 0.091 - side * 0.1725), spindle: number[] = [], shoe: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      if (si.getX(i) === 4 && Math.abs(v.x - axle.x) < 0.021 && Math.hypot(v.y - axle.y, v.z - axle.z) < 0.0075) spindle.push(i);
      if (si.getX(i) === foot && Math.abs(v.y - 0.284) < 0.012 && Math.abs(v.z - 0.091 + 0.1725) < 0.03) shoe.push(i);
    }
    const mean = (ids: number[]) => { const m = new THREE.Vector3(), v = new THREE.Vector3(); for (const i of ids) m.add(mesh.getVertexPosition(i, v)); return m.divideScalar(ids.length); };
    let lo = 1e9, hi = 0;
    for (let i = 0; i < 180; i++) { rider.crank = (i / 90) * Math.PI; rider.update(pose, 0); rider.object.updateMatrixWorld(true); const d = mean(spindle).distanceTo(mean(shoe)); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    out.push(spindle.length, shoe.length, +((hi - lo) * 1000).toFixed(3));
  }
  return out;
}

/** Triangles and draw calls of one rider alone, with and without its shadow pass. */
function count(which: Rider = rider) {
  const others = scene.children.filter((o) => o !== which.object && !(o as THREE.Light).isLight), was = others.map((o) => o.visible), own = which.object.visible;
  others.forEach((o) => { o.visible = false; });
  which.object.visible = true;
  const bg = scene.background;
  scene.background = null;
  const read = () => { renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); renderer.info.autoReset = true; return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; };
  const cast = sun.castShadow;
  sun.castShadow = false;
  const main = read();
  sun.castShadow = cast;
  const withShadow = read();
  others.forEach((o, i) => { o.visible = was[i]!; });
  which.object.visible = own;
  scene.background = bg;
  return { main, withShadow };
}

/** Share of triangles facing against their own normals, per mesh: should be close to zero. */
function flipped() {
  const out: Record<string, string> = {};
  let k = 0;
  rider.object.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), i = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    let bad = 0;
    for (let t = 0; t < i.count; t += 3) {
      a.fromBufferAttribute(p, i.getX(t)); b.fromBufferAttribute(p, i.getX(t + 1)); c.fromBufferAttribute(p, i.getX(t + 2));
      m.fromBufferAttribute(n, i.getX(t)).add(new THREE.Vector3().fromBufferAttribute(n, i.getX(t + 1))).add(new THREE.Vector3().fromBufferAttribute(n, i.getX(t + 2)));
      if (b.sub(a).cross(c.sub(a)).dot(m) < 0) bad++;
    }
    out[`${k++}:${i.count / 3}`] = ((bad / (i.count / 3)) * 100).toFixed(1) + '%';
  });
  return out;
}

Object.assign(window, { rider, ghost, pose, view, firstPerson, measure, slip, count, flipped, built });
view([-2.6, 1.5, -2.6], [0, 0.85, 0]);

/** Everybody on nothing: seen before black and before white, the difference tells how much shines through. */
async function pictures(w = 236, h = 272, fine = 3) {
  const all = document.createElement('canvas'), one = document.createElement('canvas'), W = w * fine, H = h * fine, gl = renderer.getContext();
  all.width = w * WHO.length; all.height = h; one.width = W; one.height = H;
  const g = all.getContext('2d')!, o = one.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  renderer.setPixelRatio(1); renderer.setSize(W, H); camera.aspect = W / H;
  for (const m of scene.children) if ((m as THREE.Mesh).isMesh) m.visible = false;
  scene.background = null;
  renderer.toneMappingExposure = 1.75;
  for (const [i, name] of WHO.entries()) {
    const r = new Rider(stage.ctx, { as: await costume(name) });
    r.object.position.copy(rider.object.position); r.object.quaternion.copy(rider.object.quaternion);
    rider.object.visible = false;
    scene.add(r.object);
    r.update({ ...pose, power: 0 }, 0);
    view([3.35, 1.3, 2.75], [0, 0.835, 0.01], 26.4);
    // The sun over the shoulder of whoever looks.
    sun.position.copy(sun.target.position).add(new THREE.Vector3(2.2, 4.5, -4.6).applyQuaternion(r.object.quaternion).multiplyScalar(8));
    const shot = (ink: number) => { const d = new Uint8Array(W * H * 4); renderer.setClearColor(ink, 1); renderer.render(scene, camera); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const black = shot(0x000000), white = shot(0xffffff), out = o.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = ((H - 1 - y) * W + x) * 4, q = (y * W + x) * 4, a = 1 - (white[p + 1]! - black[p + 1]!) / 255;
      for (let e = 0; e < 3; e++) out.data[q + e] = a > 0 ? black[p + e]! / a : 0;
      out.data[q + 3] = a * 255;
    }
    o.putImageData(out, 0, 0);
    g.drawImage(one, i * w, 0, w, h);
    r.dispose();
  }
  const img = new Image();
  img.src = all.toDataURL('image/webp', 0.8);
  document.body.replaceChildren(img);
  document.title = 'done';
}
if (query.has('pictures')) await pictures();
