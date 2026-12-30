/** The camera above the loop: turning, zooming and picking a place, and the flight down to the road and back. */
import * as THREE from 'three';
import { onPhone } from '../world/device';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Route } from '../ride/route';
import type { Relief } from './relief';

export interface Spot { x: number; y: number; seen: boolean }
/** Part of the window no card covers, CSS pixels. */
export interface Free { left: number; top: number; right: number; bottom: number }
/** Where the camera ends up when it comes down: its exact pose and the point of the loop it looks from. */
export interface Landing { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number; s: number }

/** Looking from the south, half-way up. */
const HOME = { bearing: 186, tilt: 39 }, FOV = 36;
/** Seconds between the map and the road. */
export const FLIGHT = 2.7;
const TILTS = [39, 78, 24];
const { clamp, degToRad, radToDeg, lerp, smoothstep } = THREE.MathUtils;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** The short way round from one bearing to another. */
const turn = (a: number, b: number, k: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * k;

interface Aim { target: THREE.Vector3; bearing: number; tilt: number; distance: number }

export class Overview {
  readonly camera: THREE.PerspectiveCamera;
  /** Called after every change of the picture. */
  onMove = () => {};
  /** Called when the loop is clicked, with the distance along it. */
  onPick: (s: number) => void = () => {};
  private readonly controls: OrbitControls;
  private readonly middle: THREE.Vector3;
  private free: Free | null = null;
  /** Nobody has turned or zoomed yet, so the loop is kept fitted into the window. */
  private untouched = true;
  private move: { from: Aim; to: Aim; t: number; time: number } | null = null;
  private dirty = true;
  private size = '';
  private lens = FOV;
  private live = false;
  private readonly points: { s: number; at: THREE.Vector3 }[] = [];
  private readonly v = new THREE.Vector3();

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly relief: Relief, private readonly route: Route, private readonly calm: boolean) {
    const { x, n } = route.data, mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2, { reach, stretch } = relief.meta;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 5, 16000 * reach);
    relief.stretch = stretch;
    this.middle = relief.point(mid(x), mid(n));
    const el = renderer.domElement;
    this.controls = Object.assign(new OrbitControls(this.camera, el), {
      enabled: false, enableDamping: !calm, dampingFactor: 0.09, rotateSpeed: 0.55, zoomSpeed: 0.9, panSpeed: 0.9, screenSpacePanning: false,
      minDistance: 320 * Math.sqrt(reach), maxDistance: 4600 * reach, minPolarAngle: degToRad(6), maxPolarAngle: degToRad(68),
    });
    this.controls.target.copy(this.middle);
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.controls.addEventListener('start', () => { this.untouched = false; this.move = null; });
    for (let s = 0; s < route.length; s += 8 * Math.sqrt(reach)) this.points.push({ s, at: new THREE.Vector3() });
    this.placePoints();
    this.listen(el);
  }

  private placePoints() { for (const p of this.points) { const q = this.route.at(p.s); p.at.set(q.x, this.relief.raise(q.z) + 1, -q.n); } }

  private listen(el: HTMLElement) {
    let down: { x: number; y: number; t: number } | null = null;
    el.addEventListener('pointerdown', (e) => { down = this.live && e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    el.addEventListener('pointerup', (e) => {
      if (!down || !this.live || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || performance.now() - down.t > 500) return;
      const s = this.nearest(e.clientX, e.clientY, 24);
      if (s !== null) this.onPick(s);
    });
    el.addEventListener('pointermove', (e) => {
      if (this.live && !e.buttons && e.pointerType === 'mouse') el.style.cursor = this.nearest(e.clientX, e.clientY, 14) !== null ? 'pointer' : 'grab';
    });
    el.addEventListener('contextmenu', (e) => { if (this.live) e.preventDefault(); });
  }

  /** Metres along the loop nearest to a place in the window, or null if nothing is within `reach` pixels. */
  nearest(x: number, y: number, reach = Infinity): number | null {
    let best = reach * reach, at: number | null = null;
    for (const p of this.points) { const q = this.toScreen(p.at), d = (q.x - x) ** 2 + (q.y - y) ** 2; if (q.seen && d < best) { best = d; at = p.s; } }
    return at;
  }

  private toScreen(p: THREE.Vector3): Spot {
    const v = this.v.copy(p).project(this.camera), el = this.renderer.domElement;
    return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight, seen: v.z < 1 };
  }
  project(e: number, n: number, up = 0): Spot { return this.toScreen(this.relief.point(e, n, up, new THREE.Vector3())); }

  // ---------------------------------------------------------------- the camera

  get bearing() { return radToDeg(this.controls.getAzimuthalAngle()); }
  private get now(): Aim {
    const c = this.controls;
    return { target: c.target.clone(), bearing: 180 - radToDeg(c.getAzimuthalAngle()), tilt: 90 - radToDeg(c.getPolarAngle()), distance: c.getDistance() };
  }
  /** `bearing` is where the camera stands as seen from the target, by compass. */
  private set(a: Aim) {
    const b = degToRad(a.bearing), t = degToRad(a.tilt), flat = Math.cos(t) * a.distance;
    this.controls.target.copy(a.target);
    this.camera.position.set(a.target.x + Math.sin(b) * flat, a.target.y + Math.sin(t) * a.distance, a.target.z - Math.cos(b) * flat);
    this.camera.lookAt(a.target);
    this.clear(a.distance);
    this.dirty = true;
  }
  /** Nothing comes nearer to the camera than this. The more is left out, the finer the graphics card can tell what lies before what. */
  private clear(distance: number) { const near = clamp(distance / 50, 5, 150); if (Math.abs(near / this.camera.near - 1) > 0.05) { this.camera.near = near; this.camera.updateProjectionMatrix(); } }
  private go(to: Partial<Aim>, time = 0.7) {
    const from = this.now, want = { ...(this.move?.to ?? from), ...to };
    if (this.calm) { this.move = null; this.set(want); } else this.move = { from, to: want, t: 0, time };
  }
  zoom(k: number) { this.untouched = false; this.go({ distance: clamp((this.move?.to ?? this.now).distance * k, this.controls.minDistance, this.controls.maxDistance) }, 0.35); }
  north() { this.go({ bearing: 180 }); }
  /** Half-way up, from high above, then from low down. */
  tilt() {
    const at = (this.move?.to ?? this.now).tilt, i = TILTS.reduce((best, t, k) => (Math.abs(t - at) < Math.abs(TILTS[best]! - at) ? k : best), 0), tilt = TILTS[(i + 1) % TILTS.length]!;
    this.go(this.untouched ? this.fitted(HOME.bearing, tilt) : { tilt });
  }
  recentre() { this.untouched = true; this.go(this.fitted(HOME.bearing, HOME.tilt), 0.9); }

  /** Tell the view which part of the window the cards leave free. */
  setFree(free: Free) {
    this.free = free;
    this.offset();
    if (this.untouched && this.live && !this.move) this.set(this.fitted(HOME.bearing, HOME.tilt));
    this.dirty = true;
  }

  /** Move the middle of the picture to the middle of the free part. */
  private offset() {
    const el = this.renderer.domElement, w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight), f = this.free;
    this.camera.aspect = w / h;
    // A narrow window gets a wider lens, or the camera would stand far out in the haze to see the loop's whole width.
    this.camera.fov = this.lens = w < h ? Math.min(FOV * Math.sqrt(h / w), 52) : FOV;
    if (f) this.camera.setViewOffset(w, h, w / 2 - (f.left + f.right) / 2, h / 2 - (f.top + f.bottom) / 2, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** The nearest position from which the whole loop, with room for its labels, fits into the free part. */
  private fitted(bearing: number, tilt: number): Aim {
    const el = this.renderer.domElement, f = this.free ?? { left: 0, top: 0, right: el.clientWidth, bottom: el.clientHeight }, was = this.now, aim: Aim = { target: this.middle.clone(), bearing, tilt, distance: 2600 * this.relief.meta.reach };
    const box = () => {
      this.set(aim); this.camera.updateMatrixWorld();
      let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
      for (const p of this.points) { const q = this.toScreen(p.at); l = Math.min(l, q.x); r = Math.max(r, q.x); t = Math.min(t, q.y); b = Math.max(b, q.y); }
      return { l, r, t, b };
    };
    const wide = (f.right - f.left) * 0.87, tall = (f.bottom - f.top - 34) * 0.86;
    for (let i = 0; i < 5; i++) {
      const q = box(), k = Math.max((q.r - q.l) / wide, (q.b - q.t) / tall);
      aim.distance = clamp(aim.distance * k, 600, this.controls.maxDistance);
      // Perspective makes the near half bigger, so the middle of the loop is not the middle of its picture.
      const p = box(), scale = (2 * Math.tan(degToRad(this.camera.fov / 2)) * aim.distance) / el.clientHeight, a = degToRad(bearing);
      const right = ((p.l + p.r - f.left - f.right) / 2) * scale, near = (((p.t + p.b - f.top - f.bottom - 34) / 2) * scale) / Math.sin(degToRad(tilt));
      aim.target.x += -Math.cos(a) * right + Math.sin(a) * near;
      aim.target.z += -Math.sin(a) * right - Math.cos(a) * near;
    }
    this.set(was);
    return aim;
  }

  /** Start showing the map. `arrive` drifts in from farther away. */
  open(arrive: boolean) {
    this.live = true;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'grab';
    this.relief.stretch = this.relief.meta.stretch;
    this.placePoints();
    this.offset();
    const to = this.untouched ? this.fitted(HOME.bearing, HOME.tilt) : this.now;
    if (arrive && !this.calm) { this.set({ target: to.target, bearing: to.bearing - 26, tilt: Math.min(72, to.tilt + 14), distance: to.distance * 1.55 }); this.move = { from: this.now, to, t: 0, time: 2.3 }; } else this.set(to);
    this.dirty = true;
  }
  close() {
    this.live = false;
    this.controls.enabled = false;
    this.move = null;
    this.renderer.domElement.style.cursor = '';
  }

  /** Draw if anything has changed since the last time. Returns whether it did. */
  frame(dt: number): boolean {
    const el = this.renderer.domElement, size = `${el.width}x${el.height}`;
    if (size !== this.size) { this.size = size; this.offset(); if (this.untouched && !this.move && this.live) this.set(this.fitted(HOME.bearing, HOME.tilt)); this.dirty = true; }
    if (this.move) {
      const m = this.move, k = ease((m.t = Math.min(1, m.t + dt / m.time)));
      this.set({ target: m.from.target.clone().lerp(m.to.target, k), bearing: turn(m.from.bearing, m.to.bearing, k), tilt: lerp(m.from.tilt, m.to.tilt, k), distance: Math.exp(lerp(Math.log(m.from.distance), Math.log(m.to.distance), k)) });
      if (m.t >= 1) this.move = null;
    } else if (this.live) {
      if (this.controls.update()) this.clear(this.controls.getDistance());
      // Panning ends where the drawn land does.
      const t = this.controls.target, dx = t.x - this.middle.x, dz = t.z - this.middle.z, d = Math.hypot(dx, dz), y = this.middle.y - t.y, most = 1500 * this.relief.meta.reach;
      if (d > most) { const k = most / d - 1; t.x += dx * k; t.z += dz * k; this.camera.position.x += dx * k; this.camera.position.z += dz * k; }
      if (Math.abs(y) > 0.01) { t.y += y; this.camera.position.y += y; }
    }
    if (!this.dirty) return false;
    this.dirty = false;
    this.draw();
    this.onMove();
    return true;
  }

  /** The map's own pictures. The sky's are the ride's too, and stay. */
  private get pictures(): THREE.Texture[] {
    const sky = new Set(Object.values(this.relief.air).map((u) => (u as THREE.IUniform | undefined)?.value as unknown)), out = new Set<THREE.Texture>();
    this.relief.scene.traverse((o) => {
      for (const k of [(o as THREE.Mesh).material].flat()) for (const u of Object.values((k as THREE.ShaderMaterial | undefined)?.uniforms ?? {})) if (u.value instanceof THREE.Texture && !sky.has(u.value)) out.add(u.value);
    });
    return [...out];
  }

  /** While riding, the graphics card doesn't need the map. All of it goes back there by itself the next time it is drawn. */
  release() {
    for (const t of this.pictures) (t.renderTarget ?? t).dispose();
    this.relief.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.geometry) return;
      if ([...Object.values(m.geometry.attributes), m.geometry.index].every((a) => !a || a.array)) m.geometry.dispose();
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
    });
    this.film?.target.dispose();
    this.away = true;
  }
  private away = false;
  private bringBack() { if (this.away) { this.away = false; this.relief.redraw(); } }
  /** Puts it back piece by piece, while the rider reads how the ride went, so that the flight up to the map does not begin with a halt. */
  async prepare() {
    if (!this.away) return;
    this.bringBack();
    for (const t of this.pictures) {
      if (t.renderTarget) continue;
      await (t.image as HTMLImageElement).decode?.().catch(() => { /* then it is unpacked on the way to the card */ });
      if (this.away) return; // on the road again
      this.renderer.initTexture(t);
    }
  }

  /** The graphics card was lost and is back: draw everything anew. */
  restored() { this.relief.redraw(); this.dirty = true; }

  /** How wide the route is drawn: thicker from close by. */
  private draw() {
    this.bringBack();
    const near = clamp((2400 * this.relief.meta.reach) / this.controls.getDistance(), 0.75, 1.5);
    this.relief.setRoute(this.routeWidth * near);
    this.camera.updateMatrixWorld();
    this.show(this.camera);
  }
  /** The map alone. Where the screen itself doesn't smooth edges, as the ride has a cheaper way (see lens.ts), it takes the way over a picture that does. */
  private show(cam: THREE.PerspectiveCamera) {
    if (!onPhone() && !this.renderer.getContext().getContextAttributes()?.antialias) return this.overlay(1);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.relief.scene, cam);
  }
  private routeWidth = 5.4;

  // ---------------------------------------------------------------- the flight

  private film: { target: THREE.WebGLRenderTarget; scene: THREE.Scene; lens: THREE.Camera; mat: THREE.ShaderMaterial } | null = null;
  /** The map, `alpha` of it, over whatever has just been drawn. */
  private overlay(alpha: number) {
    this.bringBack();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.film) {
      const target = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4 }), mat = new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, uniforms: { uMap: { value: target.texture }, uAlpha: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D uMap; uniform float uAlpha; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(uMap, vUv).rgb, uAlpha); }',
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene();
      quad.frustumCulled = false;
      scene.add(quad);
      this.film = { target, scene, lens: new THREE.Camera(), mat };
    }
    const { target, scene, lens, mat } = this.film, clear = this.renderer.autoClear;
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.relief.scene, this.camera);
    this.renderer.setRenderTarget(null);
    mat.uniforms.uAlpha!.value = alpha;
    this.renderer.autoClear = false;
    this.renderer.render(scene, lens);
    this.renderer.autoClear = clear;
  }

  /**
   * Fly between the map and the road. `ground` draws the ride's own world through a camera at the given pose.
   * Call the returned function every frame; it is done when it returns true. `up` flies back to the map.
   */
  flight(land: Landing, up: boolean, ground: (pose: Landing) => void, time = FLIGHT): (dt: number) => boolean {
    this.close();
    if (up) this.offset();
    const sky = up && this.untouched ? this.fitted(HOME.bearing, HOME.tilt) : this.now, route = this.route, p = route.at(land.s), ahead = route.at(land.s + 7);
    const aim = new THREE.Vector3(ahead.x, ahead.z + 1, -ahead.n), behind = radToDeg(Math.atan2(-p.dx, -p.dn)), offset = this.camera.view ? { ...this.camera.view } : null, width = this.routeWidth;
    const pose: Landing = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: FOV, s: land.s }, cam = this.camera, road = new THREE.Vector3(), eye = new THREE.Vector3(), target = new THREE.Vector3();
    let t = 0;
    const step = (dt: number) => {
      t = Math.min(1, t + dt / time);
      const k = up ? 1 - t : t, u = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const distance = Math.exp(lerp(Math.log(sky.distance), Math.log(11.6), u)), swing = smoothstep(u, 0.05, 0.72), tilt = lerp(lerp(sky.tilt, 34, smoothstep(u, 0.1, 0.7)), 4.7, smoothstep(u, 0.62, 1)), b = degToRad(turn(sky.bearing, behind, swing));
      const flat = Math.cos(degToRad(tilt)) * distance, high = Math.sin(degToRad(tilt)) * distance;
      target.copy(sky.target).lerp(aim, 1 - Math.pow(1 - smoothstep(u, 0, 0.55), 1.5));
      eye.set(target.x + Math.sin(b) * flat, target.y + high, target.z - Math.cos(b) * flat);
      // Low down the camera keeps to the road, where no tree is in the way.
      const back = Math.min(flat, 260), q = route.at(land.s + 7 - back);
      road.set(q.x, q.z + 1 + high, -q.n);
      eye.lerp(road, 1 - smoothstep(flat, 60, 240));
      const near = smoothstep(u, 0.86, 1);
      cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(target);
      cam.position.lerp(land.position, near); cam.quaternion.slerp(land.quaternion, near);
      cam.fov = lerp(this.lens, land.fov, smoothstep(u, 0.35, 1));
      // The picture slides back to the middle of the window, and the hills to their real height.
      if (offset) { const w = 1 - smoothstep(u, 0.05, 0.6); cam.setViewOffset(offset.fullWidth, offset.fullHeight, offset.offsetX * w, offset.offsetY * w, offset.width, offset.height); }
      cam.near = clamp(distance / 50, 5, 150);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const stretch = lerp(this.relief.meta.stretch, 1, smoothstep(u, 0.1, 0.55));
      if (Math.abs(stretch - this.relief.stretch) > 0.004) this.relief.stretch = stretch;
      this.relief.setRoute(width * (1 - smoothstep(u, 0.12, 0.55)));
      // Between these heights the painted land melts into the real one.
      const share = smoothstep(distance, 95, 230);
      if (share < 1) { pose.position.copy(cam.position); pose.quaternion.copy(cam.quaternion); pose.fov = cam.fov; ground(pose); }
      if (share >= 1) this.show(cam); else if (share > 0) this.overlay(share);
      if (t < 1) return false;
      this.set(sky);
      this.camera.fov = this.lens;
      this.film?.target.dispose(); // the ride needs the memory more; it comes back by itself
      return true;
    };
    // Draw the moment when the real world comes into the picture once now, so that the camera does not stop there to load it.
    const deep = (Math.log(sky.distance) - Math.log(224)) / (Math.log(sky.distance) - Math.log(11.6)), when = deep < 0.5 ? Math.sqrt(deep / 2) : 1 - Math.sqrt(2 * (1 - deep)) / 2;
    t = up ? 1 - when : when;
    step(0);
    t = 0;
    return step;
  }
}
