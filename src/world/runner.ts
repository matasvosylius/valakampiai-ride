/** A runner on the right shoulder, facing the clockwise traffic in Valakampiai. */
import * as THREE from 'three';
import { MAPS } from '../maps';
import { YARD } from '../ride/packs';
import { runningCap } from './body';
import { footing } from './footing';
import { kitTexture } from './kits';
import { bodyFor } from './rider';
import { B, F, REST, Rig, WOMAN, X, smooth } from './skeleton';
import { Bucket, Loft, paletteTextures, st, tube } from './solid';
import { blank, run } from './stances';
import type { WorldContext } from './types';

const START = MAPS.valakampiai.home + 240, SPEED = 3.8;

/** Leave room for the bike at Lizdeikos and the row of bollards by the first beach. */
function shoulder(ctx: WorldContext, s: number) {
  const bike = 0.7 * smooth(5, 1, Math.abs(s - YARD.stand[0]));
  const posts = 0.45 * smooth(10, 6, Math.abs(s - 3855.5));
  return ctx.roadHalfAt(s, -1) + 0.45 + bike + posts;
}

/** The map always runs clockwise. Only footing counts from the rider's direction. */
export function runnerAt(ctx: WorldContext, elapsed: number) {
  const { route } = ctx, metres = elapsed * SPEED, s = route.wrap(START - metres), p = route.at(s);
  const x = shoulder(ctx, s), drift = shoulder(ctx, s - 0.5) - shoulder(ctx, s + 0.5);
  const y = ctx.way === route ? footing(ctx, s, x) : footing(ctx, route.length - s, -x);
  return { east: p.x + p.dn * x, north: p.n - p.dx * x, y, yaw: Math.atan2(p.dx, -p.dn) + Math.atan(drift), metres };
}

/** A mesh upper and a thick foam sole, in the coordinates of the foot. */
function shoes(gear: Bucket, foot: THREE.Matrix4) {
  const upper = new Loft([
    st(F(-0.177, 0.064), 0.029, 0.036), st(F(-0.13, 0.072), 0.039, 0.047),
    st(F(-0.065, 0.056), 0.04, 0.035), st(F(0.005, 0.044), 0.048, 0.026), st(F(0.08, 0.044), 0.029, 0.015),
  ], 16, X);
  const sole = new Loft([
    st(F(-0.19, 0.036), 0.03, 0.016), st(F(-0.14, 0.029), 0.043, 0.019),
    st(F(-0.06, 0.026), 0.04, 0.016), st(F(0.016, 0.023), 0.051, 0.013), st(F(0.085, 0.024), 0.03, 0.013),
  ], 16, X, false, 3);
  for (const [shape, paint] of [[upper, 'shoe'], [sole, 'sole']] as const) {
    gear.add(tube(shape, { segs: 14, rings: 14, capA: 0.01, capB: 0.01 }), { bone: B.foot, matrix: foot, mirror: true, paint });
  }
}

export class Runner {
  readonly object = new THREE.Group();
  private rig = new Rig(WOMAN);
  private stance = blank();

  constructor(private ctx: WorldContext) {
    const { parts, inverses, foot } = bodyFor(WOMAN), skeleton = new THREE.Skeleton(this.rig.bones, inverses);
    this.object.name = 'runner';
    this.object.visible = false;
    this.object.scale.setScalar(0.96);
    this.object.add(...this.rig.bones);
    const wear = (part: Bucket, map: THREE.Texture | null) => {
      const mesh = new THREE.SkinnedMesh(part.geometry(), ctx.patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.82 })));
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = mesh.geometry.boundingSphere!.clone();
      mesh.castShadow = mesh.receiveShadow = true;
      this.object.add(mesh);
    };
    wear(new Bucket().join(parts.skin).join(parts.face), null);
    wear(new Bucket().join(parts.torso).join(parts.cloth), kitTexture({
      design: 'fade', main: '#ff6043', second: '#b41c59', trim: '#ffb645', sleeve: '#ff6043', cuff: '#ffb645',
      shorts: '#211936', gripper: '#332951', sock: '#faf6ef',
    }, 256));
    const gear = new Bucket().join(parts.hair).join(parts.gloves);
    runningCap(gear);
    shoes(gear, foot);
    wear(gear, paletteTextures({
      helmet2: [0x232035, 1, 0, 0, 0], glove: [0xac795b, 1, 0, 0, 0],
      shoe: [0xff4c35, 1, 0, 0, 0], sole: [0xfff8ef, 1, 0, 0, 0],
    }).color);
  }

  drive(elapsed: number, camera: THREE.Camera) {
    const { east, north, y, yaw, metres } = runnerAt(this.ctx, elapsed);
    this.object.position.set(east, y, -north);
    this.object.visible = this.object.position.distanceTo(camera.position) < 160;
    if (!this.object.visible) return;
    this.object.rotation.y = yaw;
    this.rig.solve({ ...REST, stance: run(this.stance, metres / this.object.scale.x), k: 1 });
  }
}
