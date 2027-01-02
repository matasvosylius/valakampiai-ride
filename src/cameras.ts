/** Where the picture is taken from. */
import * as THREE from 'three';
import type { Route } from './ride/route';
import type { Away } from './ride/stop';
import type { WorldData } from './world/data';

export const VIEWS = ['chase', 'eyes', 'side', 'front'] as const;
export type View = (typeof VIEWS)[number];

const UP = new THREE.Vector3(0, 1, 0);
type Three = [number, number, number];
/** How the camera has settled, for one on another page that goes on from there. East, up and south are the same on every map. */
export interface Settled { view: View; aim: Three; slip: Three; turn: [number, number, number, number]; fov: number; eased: [away: number, aside: number, over: number, ahead: number] }

export class CameraMan {
  view: View = 'chase';
  private pos = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private cut = true;
  /** 0..1: how far the camera has made way for a car in the other lane, or off the road for a bus. */
  private away = 0;
  private aside = 0;
  /** 0..1: how far it has risen to look over somebody on the rider's wheel. */
  private over = 0;
  /** 0..1: how far it has gone ahead to look past somebody at the rider's side. */
  private ahead = 0;
  /** The loop in the direction the rider goes. */
  way: Route;
  /** What is left of a jump that nobody should see. */
  private slip = new THREE.Vector3();
  private soft = false;
  constructor(private camera: THREE.PerspectiveCamera, data: WorldData) { this.way = data.route; }

  next(): View {
    this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]!;
    this.cut = true;
    return this.view;
  }
  jump() { this.cut = true; }
  get settled(): Settled {
    const { view, aim, slip, camera, away, aside, over, ahead } = this;
    return { view, aim: aim.toArray(), slip: slip.toArray(), turn: camera.quaternion.toArray() as Settled['turn'], fov: camera.fov, eased: [away, aside, over, ahead] };
  }
  set settled({ view, aim, slip, turn, fov, eased }: Settled) {
    this.view = view;
    this.aim.fromArray(aim); this.slip.fromArray(slip); this.camera.quaternion.fromArray(turn);
    this.camera.fov = fov; this.camera.updateProjectionMatrix();
    [this.away, this.aside, this.over, this.ahead] = eased;
    this.cut = this.soft = false;
  }
  /** The way round has changed under the camera: glide from the old place to the new one. */
  turned(way: Route) { this.way = way; this.soft = true; }

  /** A point on the road, `right` metres right of the centre line and `up` above the asphalt. */
  private spot(out: THREE.Vector3, s: number, right: number, up: number) {
    const p = this.way.at(s);
    return out.set(p.x + p.dn * right, p.z + up, -(p.n - p.dx * right));
  }

  /** `turn` is how far round to the left the bike is while turning on the road. `eye` is the rider's head in world space; `passing(ahead)` tells what is about to pass that far ahead of the rider: 1 a car, 2 a bus. `mates`: who rides close enough to hide the rider. `sprint` 0..1: down low and wide, which makes it look as fast as it feels. */
  ride(s: number, right: number, speed: number, eye: THREE.Object3D, dt: number, passing: (ahead: number) => 0 | 1 | 2 = () => 0, turn = 0, mates: { behind: boolean; beside: boolean } | null = null, sprint = 0) {
    let fov = 52;
    // The side and front cameras film from the other lane, so they have to make way there.
    const film = this.view === 'side' ? 1.2 : this.view === 'front' ? 5.2 : null;
    const what = film === null ? 0 : passing(film), k = this.cut ? 1 : 1 - Math.exp(-2.6 * dt);
    this.away += ((what === 1 || (what === 2 && this.view === 'front') ? 1 : 0) - this.away) * k;
    this.aside += ((what === 2 && this.view === 'side' ? 1 : 0) - this.aside) * k;
    const ease = this.cut ? 1 : 1 - Math.exp(-1.4 * dt);
    this.over += ((mates?.behind ? 1 : 0) - this.over) * ease;
    this.ahead += ((mates?.beside ? 1 : 0) - this.ahead) * ease;
    const stiff = 9;
    if (this.off) { this.off = false; if (this.view === 'chase') this.soft = true; else this.cut = true; }
    switch (this.view) {
      case 'chase':
        // Following the road rather than the bike lets the camera ride through bends naturally.
        this.spot(this.a, s - 4.6 - speed * 0.05 - 0.5 * this.over + 0.35 * sprint, right + 0.25, 1.95 + 0.85 * this.over - 0.4 * sprint * (1 - this.over));
        this.spot(this.b, s + 7, right - 0.3, 1.0 - 0.35 * this.over);
        fov = 54 + Math.min(8, speed * 0.4) + 4 * sprint;
        break;
      case 'side':
        // Up and over the roof of a car; a bus is too tall for that, so it waits beside the road.
        this.spot(this.a, s + 1.2 + 2.9 * this.ahead, right - 4.1 - 1.5 * this.aside, 1.15 + 0.3 * this.ahead + 1.75 * this.away + 0.45 * this.aside);
        this.spot(this.b, s + 0.3, right - 0.4 * this.ahead, 0.95);
        fov = 42;
        break;
      case 'front':
        this.spot(this.a, s + 5.2, right - 1.5 + 0.95 * this.away, 1.25);
        this.spot(this.b, s, right, 1.0);
        fov = 40;
        break;
      case 'eyes': {
        // The rider model places and tilts the eye so hands, bars and road are all in view.
        eye.getWorldPosition(this.camera.position);
        eye.getWorldQuaternion(this.turn);
        this.camera.quaternion.slerp(this.turn, this.cut ? 1 : 1 - Math.exp(-14 * dt));
        this.zoom(68, dt);
        this.cut = false;
        return;
      }
    }
    if (turn) { this.spot(this.pivot, s, right, 0); for (const p of [this.a, this.b]) p.sub(this.pivot).applyAxisAngle(UP, turn).add(this.pivot); }
    this.move(stiff, fov, dt);
  }
  private pivot = new THREE.Vector3();

  /** From the edge of the road, clear of the cars, a few steps behind the rider who is off the bike. Every view is this one then. `ground` as in the rider's pose. */
  watch(s: number, right: number, { bike, body, relieve }: Away, ground: (right: number, forward: number) => number, dt: number) {
    const far = Math.min(1, body.right / 4), r = (bike.right + body.right) / 2, a = (bike.along + body.along) / 2;
    // While they stand by the trees it comes closer, over their right shoulder.
    const k = relieve, mix = (from: number, to: number) => from + (to - from) * k, near = { right: body.right - 1.75, along: body.along - 3.3 };
    this.spot(this.a, s + mix(-5 + 2 * far, near.along), right + mix(0.45, near.right), mix(1.85, 1.6 + ground(near.right, near.along)));
    this.spot(this.b, s + mix(a + 0.4, body.along + 0.1), right + mix(r, body.right + 0.35), mix(0.85 + ground(r, a) * 0.7, 0.85 + ground(body.right, body.along)));
    if (!this.off) { if (this.view === 'chase') this.soft = true; else this.cut = true; }
    this.off = true;
    this.move(relieve > 0 ? 2.2 : 3.5, 48, dt);
  }
  /** Was the last picture of that kind? */
  private off = false;

  /** A slow glide along the loop behind the start and summary screens. */
  glide(s: number, dt: number) {
    this.spot(this.a, s, -0.4, 2.1);
    this.spot(this.b, s + 22, -0.4, 2.0);
    this.move(3, 50, dt);
  }

  /** Looking around the loop: `yaw` and `pitch` turn the view away from the road, `speed` in m/s. */
  explore(s: number, yaw: number, pitch: number, speed: number, dt: number) {
    this.spot(this.a, s, 1.0, 1.9);
    this.spot(this.b, s + 18, 1.0, 1.75);
    this.b.sub(this.a).normalize().applyAxisAngle(UP, -yaw).multiplyScalar(18);
    this.b.y += Math.tan(pitch) * 18;
    this.b.add(this.a);
    this.move(speed > 0 ? 5 + speed * 0.2 : 14, 56, dt);
  }

  private move(stiff: number, fov: number, dt: number) {
    const k = this.cut ? 1 : 1 - Math.exp(-stiff * dt);
    // Position is tied to the road exactly; only the aim is eased, so speed never makes the camera lag.
    this.pos.copy(this.a);
    if (this.soft) { this.slip.subVectors(this.camera.position, this.pos); this.soft = false; }
    if (this.cut) this.slip.set(0, 0, 0);
    this.pos.add(this.slip.multiplyScalar(Math.exp(-2.5 * dt)));
    if (this.cut) this.aim.subVectors(this.b, this.a); else this.aim.lerp(this.b.sub(this.a), k);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.a.copy(this.pos).add(this.aim));
    this.zoom(fov, dt);
    this.cut = false;
  }

  private zoom(fov: number, dt: number) {
    const f = this.camera.fov + (fov - this.camera.fov) * (this.cut ? 1 : 1 - Math.exp(-3 * dt));
    if (Math.abs(f - this.camera.fov) > 0.01) { this.camera.fov = f; this.camera.updateProjectionMatrix(); }
  }
}
