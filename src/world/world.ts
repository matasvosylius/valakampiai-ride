/** Puts the landscape together and renders it. */
import * as THREE from 'three';
import { forgetTrees, loadWorldData, type WorldData } from './data';
import { NoPicture, onPhone } from './device';
import { Environment } from './environment';
import { Forest } from './forest';
import { RoadIndex, Surface, buildGround } from './ground';
import { buildPlants } from './plants';
import { buildRoad } from './road';
import { buildStreets } from './streets';
import { STEPS, budget, down, firstStep, type Level, type Quality } from './pace';
import { finished, lean, setAnisotropy, small, texture, usePictures } from './textures';
import { hurry } from './haste';
import { breathe, clearUp, forgetPictures, handOver, pause } from './thrift';
import { pixels } from './tiles';
import type { WorldContext, WorldPart } from './types';
import { lawnMask, yardMask } from './yards';

// AgX is deliberately flat; this adds the contrast and colour a camera's own processing would.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('// Apply AgX look', `
	color = pow(max(color, vec3(0.0)), vec3(1.34));
	color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.38), vec3(0.0));`);

/** `ratio`: most drawn pixels per window pixel each way; `pixels`: most of them in all. `near` and `mid`: metres to which trees are drawn in full and roughly. `riders`: see WorldContext.detail. */
const LEVELS: Record<Level, { ratio: number; pixels: number; shadow: number; near: number; mid: number; grass: number; riders: number }> = {
  high: { ratio: 1.5, pixels: Infinity, shadow: 3072, near: 42, mid: 128, grass: 1, riders: 1 },
  medium: { ratio: 1.15, pixels: 2.6e6, shadow: 2048, near: 34, mid: 105, grass: 0.65, riders: 0.8 },
  low: { ratio: 0.85, pixels: 1.1e6, shadow: 1024, near: 16, mid: 56, grass: 0.22, riders: 0.45 },
  least: { ratio: 0.85, pixels: 1.1e6, shadow: 1024, near: 8, mid: 34, grass: 0.08, riders: 0.25 },
};
/** A phone's window is so small that it can have sharper pixels than a laptop's at the same cost. Up to this many window pixels it gets this ratio. */
const POCKET = { window: 5e5, ratio: 1.5 };

export class World {
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.08, 4200);
  readonly parts: WorldPart[] = [];
  elapsed = 0;
  /** The browser has taken the graphics away, mostly for want of memory. Nothing is drawn until it gives them back. */
  lost = false;
  onLost: (lost: boolean) => void = () => {};
  /** Lost for good: the page has let go of what it would take to draw this world once more (see thrift.ts). */
  gone = false;
  /** How finely everything is drawn just now, see STEPS. */
  step: number;

  private constructor(readonly renderer: THREE.WebGLRenderer, readonly scene: THREE.Scene, readonly data: WorldData, readonly env: Environment,
    readonly ctx: WorldContext, readonly forest: Forest, private setGrass: (d: number) => void, private bright: Float32Array, private quality: Quality) { this.step = firstStep(quality); }

  static async create(parent: HTMLElement, quality: Quality, progress: (f: number) => void): Promise<World> {
    const q = LEVELS[quality];
    usePictures(quality);
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: !onPhone(), powerPreference: 'high-performance' }); } catch (e) {
      console.error(e);
      throw new NoPicture('This browser can’t show 3D pictures (WebGL 2). Update it, or turn on hardware acceleration in its settings, then reload the page.');
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.4;
    // Edges of leaves are partly see-through, down to the page itself. Dark, or every tree gets a pale rim.
    renderer.domElement.style.background = '#1a2733';
    parent.append(renderer.domElement);
    setAnisotropy(Math.min(quality === 'low' ? 4 : 8, renderer.capabilities.getMaxAnisotropy()));
    // Count every file three.js loads, so the bar reflects real progress.
    THREE.DefaultLoadingManager.onProgress = (_u, loaded, all) => progress(Math.min(0.98, loaded / Math.max(40, all)));
    const scene = new THREE.Scene();
    const data = await loadWorldData();
    await pause();
    progress(0.05);
    const env = await Environment.create(data, scene, renderer, q.shadow);
    const roads = new RoadIndex(data), surface = new Surface(data, roads);
    data.heightAt = (e, n) => surface.at(e, n); // from here on, everything stands on the ground as it is drawn
    if (surface.brooks) data.bare = (e, n) => surface.bare(e, n);
    const ctx: WorldContext = {
      scene, renderer, route: data.route, way: data.route, drive: data.route, meta: data.meta, heightAt: data.heightAt, bare: data.bare, roadHalfAt: data.roadHalfAt, sunDir: data.sunDir, sky: env.air, paving: data.paving,
      patch: (m, o) => env.patch(m, o), texture, detail: { value: q.riders },
    };
    await pause();
    const garden = yardMask(ctx), seen = await data.seen; // nothing wild grows in a garden
    await pause();
    const forest = new Forest(env, data, roads, renderer, { near: q.near, mid: q.mid, garden, seen });
    const plants = await buildPlants(env, data, roads, q.grass, garden, lawnMask(ctx));
    await pause();
    const scatter = data.long && await (await import('./scatter')).buildScatter(env, data, q.grass, garden);
    const life = data.long && await (await import('./life')).buildLife(env, data, garden);
    const world = new World(renderer, scene, data, env, ctx, forest, (d) => { plants.setDensity(d); if (scatter) scatter.setDensity(d); }, brightness(data, env), quality);
    await pause();
    world.add(buildGround(env, data, surface));
    await pause();
    world.add(await buildStreets(env, data, surface));
    await clearUp(!!data.meta.near);
    world.add(buildRoad(env, data));
    await pause();
    for (const p of [forest, plants, ...(scatter ? [scatter] : []), ...(life ? [life] : [])]) { world.parts.push(p); scene.add(p.object); }
    await forest.ready; await pause();
    if (renderer.getContext().isContextLost()) throw new NoPicture('The graphics memory of this device is not enough for the ride. Close other tabs and apps, then reload the page.');
    world.develop(false);
    renderer.domElement.addEventListener('webglcontextlost', () => { world.lost = true; world.gone = lean(); world.onLost(true); });
    // three.js sends pictures and shapes to the card again by itself.
    renderer.domElement.addEventListener('webglcontextrestored', () => { if (world.gone) return; world.lost = false; world.env.reflect(); world.develop(true); world.onLost(false); });
    world.resize();
    addEventListener('resize', () => world.resize());
    return world;
  }

  /** Resolves once every picture and model asked for so far has arrived. Late or missing files never block a ride. */
  static async filesReady(limitMs = 15_000): Promise<void> {
    const m = THREE.DefaultLoadingManager;
    await new Promise<void>((done) => {
      let timer = 0;
      const finish = () => { clearTimeout(timer); m.onLoad = () => {}; m.onProgress = () => {}; done(); };
      m.onLoad = finish;
      timer = window.setTimeout(finish, limitMs);
      // If everything had already arrived, this starts and ends one empty item so onLoad still fires.
      m.itemStart('ready');
      m.itemEnd('ready');
    });
  }

  /** The pictures of trees that stand in for them far away exist only on the graphics card. `again`: draw them anew, because it was lost. */
  private develop(again: boolean) {
    const seen = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const t = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.map;
      if (!t?.isRenderTargetTexture || seen.has(t)) return;
      seen.add(t);
      if (again) (t.userData.draw as (() => void) | undefined)?.();
      finished(this.renderer, t);
    });
  }

  /** Gets everything ready that is out of view just now, so that nothing has to be prepared while riding. */
  warm() { this.renderer.compile(this.scene, this.camera); }

  /** Makes everything that stands within sight of a place far from the last one, before anybody looks. `going`: whether it is still wanted. */
  async raise(focus: THREE.Vector3, going = () => true) {
    this.camera.updateMatrixWorld();
    this.env.update(focus);
    while (going() && hurry(() => { for (const p of this.parts) p.update?.(this.camera, 0, this.elapsed); })) await breathe();
  }

  /**
   * The same as `warm`, and everything onto the graphics card, a little at a time: a ride goes on in another page (over/link.ts), and both draw with the same card.
   * Every picture and every part of the world is sent by itself, with time for a few pictures of the ride in between. `all`: also what is out of view.
   */
  async ease(all = true, going = () => true) {
    const { renderer, scene, camera } = this, turn = () => new Promise<void>((r) => setTimeout(r, all ? 40 : 16)), sent = new Set<THREE.Texture>();
    const there = (t: THREE.Texture) => (renderer.properties.get(t) as { __version?: number }).__version === t.version;
    await renderer.compileAsync(scene, camera);
    if (!going()) return;
    // Asking a new drawing program for its inputs takes the longest, and otherwise happens when it first draws.
    for (const p of renderer.info.programs ?? []) { const from = performance.now(); p.getUniforms(); p.getAttributes(); if (performance.now() - from > 1) await turn(); if (!going()) return; }
    const pictures: THREE.Texture[] = [];
    scene.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material].flat()) if (m) for (const t of Object.values(m)) if (t instanceof THREE.Texture && !t.isRenderTargetTexture && t.version && !sent.has(t) && !there(t)) { sent.add(t); pictures.push(t); }
    });
    for (const t of pictures) { renderer.initTexture(t); await turn(); if (!going()) return; }
    const parts = scene.children.filter((o) => !(o as THREE.Light).isLight), shown = parts.map((o) => o.visible), size = renderer.getSize(new THREE.Vector2());
    // Only the shapes are wanted, so a corner of the picture will do.
    renderer.setViewport(0, 0, 32, 32);
    for (const o of parts) o.visible = false;
    for (const [i, o] of parts.entries()) {
      if (!going()) break;
      if (!shown[i] && !all) continue;
      const culled = new Map<THREE.Object3D, boolean>();
      if (all) o.traverse((c) => { culled.set(c, c.frustumCulled); c.frustumCulled = false; });
      o.visible = true;
      renderer.render(scene, camera);
      o.visible = false;
      for (const [c, was] of culled) c.frustumCulled = was;
      await turn();
    }
    parts.forEach((o, i) => { o.visible = shown[i]!; });
    renderer.setViewport(0, 0, size.x, size.y);
  }

  /** On a phone, once everything stands and has been drawn: lets go of what was only needed to make it. */
  tidy() {
    if (!onPhone()) return;
    forgetPictures(this.renderer, this.scene);
    forgetTrees(this.data);
  }

  add(part: WorldPart) {
    this.parts.push(part);
    this.place(part.object);
  }
  /** Into the scene, and on a phone off to the graphics card at once. */
  place(object: THREE.Object3D) {
    this.scene.add(object);
    handOver(this.renderer, this.scene, this.camera, object);
  }

  /** The quality somebody chose. The game may draw more coarsely than that if it has to, but never more finely. */
  setQuality(quality: Quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.go(firstStep(quality));
  }
  get finest() { return firstStep(this.quality); }

  /** Draws more coarsely or finely from now on. */
  go(step: number) {
    const to = THREE.MathUtils.clamp(step, this.finest, STEPS.length - 1), was = STEPS[this.step]!.level, { level } = STEPS[to]!, q = LEVELS[level];
    this.step = to;
    if (level !== was) {
      this.forest.setRange(q.near, q.mid);
      this.setGrass(q.grass);
      this.ctx.detail!.value = q.riders;
      if (q.shadow !== LEVELS[was].shadow) this.env.setShadowSize(q.shadow);
    }
    this.resize();
  }

  /** Waits until the graphics card has drawn all it was given. Asking for one point of the picture is the only way to do that in a browser. */
  finish() { const gl = this.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }

  /** Milliseconds it takes to draw what is in view just now, from the first order until the graphics chip is done: the best of a few, as chips wake up slowly. */
  time(focus: THREE.Vector3, most = 700): number {
    const from = performance.now();
    let best = Infinity;
    this.render(focus, 0);
    this.finish();
    for (let i = 0; i < 12 && (i < 2 || performance.now() - from < most); i++) { const t = performance.now(); this.render(focus, 0); this.finish(); best = Math.min(best, performance.now() - t); }
    return best;
  }

  /** Finds the step at which this computer draws fast enough, before anybody rides. */
  async settle(focus: THREE.Vector3) {
    if (small()) {
      // The first picture anywhere needs all that grows and stands there. Where memory is short, one thing after the other is got ready for it.
      this.camera.updateMatrixWorld();
      this.env.update(focus);
      for (const p of this.parts) if (p.update) { p.update(this.camera, 0, this.elapsed); await breathe(); }
      this.render(focus, 0);
      await breathe();
    }
    for (let tries = 0; tries < 4; tries++) {
      const steps = down(this.time(focus, 350), budget(this.step));
      if (!steps || this.step === STEPS.length - 1) return;
      this.go(this.step + steps);
      await pause();
    }
  }

  /** Open up in the shade and close down in the sun, as an eye or a camera does. */
  expose(s: number, dt: number) {
    const i = Math.floor(this.data.route.wrap(s + 12) / this.data.route.ds) % this.bright.length;
    const want = THREE.MathUtils.lerp(1.85, 0.92, Math.pow(this.bright[i]!, 0.6)) * (this.data.long ? 1.2 : 1); // wide fields, high sun
    const now = this.renderer.toneMappingExposure;
    this.renderer.toneMappingExposure = dt > 1 ? want : now + (want - now) * (1 - Math.exp(-dt / 1.4));
    // An eye takes in dark woods and bright sky at once, so the sky is held back where the picture opens up.
    this.env.sky.material.uniforms.uGain!.value = Math.pow(1 / this.renderer.toneMappingExposure, 0.7);
  }

  /** The wind and the light just now, for a page that goes on with this very moment. */
  get air(): [wind: number, light: number] { return [this.elapsed, this.renderer.toneMappingExposure]; }
  set air([wind, light]) { this.elapsed = wind; this.renderer.toneMappingExposure = light; }

  resize() {
    const el = this.renderer.domElement.parentElement!;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    const { level, scale } = STEPS[this.step]!, { ratio, pixels } = LEVELS[level], most = w * h < POCKET.window ? Math.max(ratio, POCKET.ratio) : ratio;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, most, Math.sqrt(pixels / (w * h))) * scale);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(focus: THREE.Vector3, dt: number) {
    this.elapsed += dt;
    this.camera.updateMatrixWorld();
    this.env.update(focus);
    for (const p of this.parts) p.update?.(this.camera, dt, this.elapsed);
    this.renderer.render(this.scene, this.camera);
  }
}

/** How sunny each stretch of road is, 0..1, averaged over the view ahead. */
function brightness(data: WorldData, env: Environment): Float32Array {
  const n = data.route.count, raw = new Float32Array(n), out = new Float32Array(n), sun = data.long ? null : (env.uniforms.uSunMap!.value as THREE.Texture).image as HTMLImageElement;
  const px = sun && pixels(sun), inner = data.meta.inner;
  /** Sunlight at a place, 0 to 255. */
  const light = (e: number, u: number) => {
    if (!sun || !px) return data.long!.sun.at(e, u, 0, 255);
    return px[(Math.floor((0.5 - u / (2 * inner)) * sun.height) * sun.width + Math.floor((e / (2 * inner) + 0.5) * sun.width)) * 4]!;
  };
  for (let i = 0; i < n; i++) {
    const p = data.route.at(i * data.route.ds);
    let sum = 0;
    for (const d of [-9, -4, 0, 4, 9]) sum += light(p.x + p.dn * d, p.n - p.dx * d) / 255 / 5;
    raw[i] = sum;
  }
  const w = Math.round(28 / data.route.ds);
  for (let i = 0; i < n; i++) { let a = 0; for (let k = -w; k <= w; k++) a += raw[(i + k + n) % n]!; out[i] = Math.min(1, (a / (2 * w + 1)) * 1.15); }
  return out;
}
