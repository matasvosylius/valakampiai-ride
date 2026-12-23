/** The pee at a break by the trees: it arcs into the grass, wavers a little, breaks up into drops on the way down and splashes. */
import * as THREE from 'three';
import type { Away } from '../ride/stop';
import type { WorldContext } from './types';

/** Drops a second, and most that are in the air at once, the splashes included. */
const RATE = 110, MOST = 120;
/** Where it starts: metres in front of the person and above the ground. */
const AHEAD = 0.27, HIGH = 0.9;
interface Drop { at: THREE.Vector3; v: THREE.Vector3; r: number; long: number; splash: boolean; left: number }

export class Stream {
  readonly object: THREE.InstancedMesh;
  private drops: Drop[] = [];
  private due = 0;
  /** Height of the ground where they stand. Drops well above it need not ask what is under them. */
  private foot = 0;
  private clock = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private dir = new THREE.Vector3();
  private size = new THREE.Vector3();

  constructor(ctx: WorldContext) {
    const mat = ctx.patch(new THREE.MeshStandardMaterial({ color: 0xf0d98a, emissive: 0x3a3212, roughness: 0.12, transparent: true, opacity: 0.82 }));
    this.object = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), mat, MOST);
    this.object.frustumCulled = false;
    this.object.count = 0;
  }

  /** In the rider's own frame: x to the right, y up, z back along the road, from where the bike stopped. `ground` as for the rider. */
  step(dt: number, away: Away | null, ground: (right: number, along: number) => number) {
    const flow = away?.flow ?? 0;
    if (!this.drops.length && flow <= 0) { this.object.visible = false; this.due = 0; return; }
    this.clock += dt;
    for (const d of this.drops) this.fly(d, dt, ground);
    if (away && flow > 0.02) {
      const { right, along, turn } = away.body, fx = Math.sin(turn), fz = -Math.cos(turn);
      this.foot = ground(right, along);
      // Evenly in time, however long a picture takes: whoever left earlier in it has flown a little already.
      for (this.due += dt * RATE; this.due >= 1; this.due--) {
        const since = (this.due - 1) / RATE, t = this.clock - since, sway = 0.035 * Math.sin(t * 2.3) + 0.02 * Math.sin(t * 7.1 + 1), pulse = 1 + 0.03 * Math.sin(t * 5.3), v = (0.55 + 1.45 * Math.sqrt(flow)) * pulse, r = () => Math.random() - 0.5;
        const d: Drop = {
          at: new THREE.Vector3(right + fx * AHEAD, this.foot + HIGH, -along + fz * AHEAD),
          v: new THREE.Vector3(fx - fz * sway, 0.22 + 0.02 * r(), fz + fx * sway).multiplyScalar(v).add(this.dir.set(r(), r(), r()).multiplyScalar(0.05)),
          r: 0.0042 + 0.0022 * flow, long: 1, splash: false, left: 2,
        };
        this.fly(d, since, ground);
        this.drops.push(d);
      }
    }
    this.drops = this.drops.filter((d) => d.left > 0).slice(-MOST);
    this.object.visible = this.drops.length > 0;
    this.object.count = this.drops.length;
    this.drops.forEach((d, i) => {
      const speed = d.v.length();
      // Near the start one long drop runs into the next; further down they part.
      const long = d.splash ? d.r : Math.max(d.r, (speed / RATE) * (0.75 - 0.3 * Math.min(1, speed / 4.5)));
      this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.dir.copy(d.v).multiplyScalar(1 / Math.max(speed, 1e-4)));
      this.object.setMatrixAt(i, this.m.compose(d.at, this.q, this.size.set(d.r, long, d.r)));
    });
    this.object.instanceMatrix.needsUpdate = true;
  }

  private fly(d: Drop, dt: number, ground: (right: number, along: number) => number) {
    d.v.y -= 9.81 * dt;
    d.at.addScaledVector(d.v, dt);
    d.left -= dt;
    if (d.at.y > this.foot + 0.4) return;
    const low = ground(d.at.x, -d.at.z);
    if (d.at.y > low) return;
    if (d.splash || Math.random() > 0.35) { d.left = 0; return; }
    d.splash = true; d.left = 0.3; d.r *= 0.55; d.at.y = low + 0.005;
    d.v.set((Math.random() - 0.5) * 1.1, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1);
  }
}
