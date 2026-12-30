/** The trees: full models close by, lighter ones farther out, flat pictures of the same trees beyond. */
import * as THREE from 'three';
import { MAP, inValakampiai } from '../maps';
import type { WorldData } from './data';
import { onPhone } from './device';
import { SHADOW_RADIUS, type Environment } from './environment';
import { NOISE } from './noise.glsl';
import type { Seen } from './seen';
import { PLOT } from './stock';
import { small, texture } from './textures';
import { TREE_H, growTree, rng, type Detail, type Species } from './treegen';
import type { RoadIndex } from './ground';
import type { WorldPart } from './types';
import { Batch, Land, Patches, Understorey, arrived, distant, fade, leafMaterial, noise, offstage, photograph, shadeInSight, shades, sooner, time, widest, type Distant, type Garden, type Plant, type Sight, type Stand } from './understorey';

/** The picture of the bark is redder than the trunks around Kazlų Rūda. */
const LONG_BARK = inValakampiai<THREE.ColorRepresentation>(0xffffff, new THREE.Color(0.74, 0.98, 1.22));

export interface ForestOptions { near: number; mid: number; garden?: Garden; seen?: Seen }

const KINDS: { species: Species; seed: number }[] = [
  { species: 'pine', seed: 12 }, { species: 'pine', seed: 25 }, { species: 'pine', seed: 38 }, { species: 'pine', seed: 59 },
  { species: 'spruce', seed: 30 }, { species: 'spruce', seed: 43 }, { species: 'spruce', seed: 65 },
  { species: 'maple', seed: 71 }, { species: 'young', seed: 83 }, { species: 'oak', seed: 64 }, { species: 'linden', seed: 45 },
  { species: 'birch', seed: 97 }, { species: 'birch', seed: 19 }, { species: 'alder', seed: 28 }, { species: 'poplar', seed: 52 }, { species: 'young', seed: 90 },
  { species: 'pine', seed: 101 }, { species: 'pine', seed: 126 },
  ...inValakampiai([], [{ species: 'avenue' as const, seed: 45 }, { species: 'avenue' as const, seed: 145 }, { species: 'round' as const, seed: 77 }, { species: 'round' as const, seed: 177 }, { species: 'willow' as const, seed: 33 }]),
  ...(MAP.wild ? [{ species: 'pine' as const, seed: 206 }, { species: 'pine' as const, seed: 219 }, { species: 'spruce' as const, seed: 230 }, { species: 'spruce' as const, seed: 244 }, { species: 'spruce' as const, seed: 262 }] : []),
];
const [SPRUCE, HIGH_SPRUCE, MAPLE, YOUNG, OAK, LINDEN, BIRCH, BIRCH2, ALDER, POPLAR, YOUNG2, EDGE_PINE, AVENUE, ROUND, WILLOW, FIELD_PINE, FIELD_SPRUCE] = [4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 23, 25] as const;
/** What the type column of trees.bin means from 2 on: trees placed by hand, whose species is known. `pick` is 0..1. From 10 on only on the long loop, where 7, 12 and 13 are lindens (and ashes), willows and maples (and chestnuts) that stand in the open, 14 larches, 15 young pines on an old field and 16 spruces in the open, green down to the grass. */
const KNOWN: Record<number, (pick: number) => number> = {
  2: (p) => Math.floor(p * 4), 3: (p) => SPRUCE + Math.floor(p * 3), 4: (p) => (p < 0.5 ? BIRCH : BIRCH2), 5: (p) => (p < 0.5 ? YOUNG : YOUNG2), 6: () => OAK, 7: () => inValakampiai<number>(LINDEN, AVENUE), 8: () => MAPLE, 9: (p) => EDGE_PINE + Math.floor(p * 2),
  10: () => ALDER, 11: () => POPLAR, 12: () => WILLOW, 13: () => ROUND, 14: (p) => HIGH_SPRUCE - 1 + Math.floor(p * 2), 15: (p) => FIELD_PINE + Math.floor(p * 2), 16: (p) => FIELD_SPRUCE + Math.floor(p * 2),
};
/** Metres from the loop beyond which a tree is only ever seen as a picture. A phone draws trees in full only close by. */
const NEAR_LOOP = () => (onPhone() ? 80 : 260);
const LIFT = `smoothstep(0.50, 1.0, position.y / ${TREE_H}.0)`;
/** Metres into a dense wood from which on trees throw no shadows, at low quality and otherwise. */
const DEEP = [12, 18] as const;
const FULL = () => (onPhone() ? 500 : 1500); // instances kept ready per kind and level

export class Forest implements WorldPart {
  readonly object = new THREE.Group();
  /** Resolves when everything is planted and photographed. */
  readonly ready: Promise<void>;
  drawn = { cast: 0, near: 0, mid: 0, bushes: { near: 0, mid: 0, cast: 0, all: 0 } };
  private patches = new Patches(32);
  private levels: Batch[][] = [];
  private casters: Batch[] = [];
  private fades = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] as const;
  private last = new THREE.Vector3(1e9, 0, 0);
  private look = new THREE.Vector3(0, 0, -1);
  private castAt = new THREE.Vector3(1e9, 0, 0);
  private eye: Sight = { x: 0, z: 0, look: new THREE.Vector3(0, 0, -1), half: Math.PI };
  private under: Understorey;
  private land: Land | null = null;

  far: Distant | null = null;
  constructor(private env: Environment, private data: WorldData, private roads: RoadIndex, renderer: THREE.WebGLRenderer, private o: ForestOptions) {
    void Land.of(data, o.garden);
    this.under = new Understorey(env, data, renderer, ...Forest.bushRange(o), o.seen);
    this.object.add(this.under.object);
    this.setRange(o.near, o.mid);
    this.ready = this.build(data, renderer);
  }

  /** Bushes are small, so their detail can fade sooner than that of trees. */
  private static bushRange(o: ForestOptions): [number, number] { return [o.near * 0.6, o.mid * 0.5]; }

  /** Change how far the detailed trees reach, without reloading. */
  setRange(near: number, mid: number) {
    // Behind a wall of leaves nobody misses the finest trees, so they stop a little sooner than asked.
    // At low quality a loop that runs through woods all the way has trees a little plainer still.
    const plain = MAP.wild && mid < 60 ? 0.8 : 1;
    this.o = { ...this.o, near: near * 0.86 * plain, mid: mid * 0.8 * plain };
    const b = 9, { near: a, mid: z } = this.o;
    this.fades[0].set(-2, -1, a - b, a);
    this.fades[1].set(a - b, a, z - b, z);
    // The picture is there before the last branches go.
    this.fades[2].set(z - b * 2, z - b * 0.6, 1e6, 2e6);
    this.under.setRange(...Forest.bushRange({ near, mid }));
    this.last.set(1e9, 0, 0);
  }

  private async build(data: WorldData, renderer: THREE.WebGLRenderer) {
    this.land = await Land.of(data);
    const { items, stands } = this.read(data.trees, rng(99));
    this.patches.add(items);
    const mats = (f: THREE.Vector4) => {
      const u = { value: f };
      return { leaves: leafMaterial(this.env, u, TREE_H, LIFT, 'leaves'), wood: this.woodMaterial(u, false), birch: this.woodMaterial(u, true) };
    };
    const grow = (m: ReturnType<typeof mats>, detail: Detail, cap: number, color: boolean) => KINDS.map((k, i) => {
      const g = this.shape(i, detail);
      const batch = new Batch([Batch.mesh(g.wood, k.species === 'birch' ? m.birch : m.wood, cap, color), Batch.mesh(g.leaves, m.leaves, cap, color)]);
      this.object.add(...batch.meshes);
      return batch;
    });
    for (const level of [0, 1] as const) {
      const set = grow(mats(this.fades[level]), level, level === 0 ? FULL() / 4 : FULL() / 2, true);
      for (const b of set) for (const m of b.meshes) m.renderOrder = level === 0 ? -5 : -3;
      this.levels.push(set);
    }
    this.casters = grow(mats(new THREE.Vector4(-2, -1, 1e6, 2e6)), 2, onPhone() ? 160 : 320, false).map((b) => b.onlyShadow());

    const map = texture('/assets/tex/branches.png', 'color'), bark = texture('/assets/tex/pine_bark_diffuse.jpg', 'color');
    const [wide, high] = small() ? [128, 256] : [256, 512], photo = photograph(renderer, KINDS.map((k, i) => {
      const g = this.shape(i, 0), birch = k.species === 'birch';
      return {
        half: this.half(i), top: 20.8, parts: [
          new THREE.Mesh(g.wood, new THREE.MeshBasicMaterial({ map: birch ? null : bark, color: birch ? new THREE.Color(0.24, 0.23, 0.21) : LONG_BARK, vertexColors: true })),
          new THREE.Mesh(g.leaves, new THREE.MeshBasicMaterial({ map, alphaTest: 0.35, vertexColors: true, side: THREE.DoubleSide })),
        ],
      };
    }), wide, high);
    this.far = distant(this.env, photo.texture, KINDS.length, stands, { value: this.fades[2] }, 'smoothstep(0.45, 1.0, position.y)', 'far', 20.8, this.o.seen?.square);
    this.object.add(this.far.object);
    await Promise.all([arrived(map), arrived(bark), this.under.ready]);
    photo.draw();
  }

  private shapes = new Map<number, ReturnType<typeof growTree>>();
  private shape(kind: number, detail: Detail) {
    const k = kind * 3 + detail, old = this.shapes.get(k);
    if (old) return old;
    const g = growTree(KINDS[kind]!.species, KINDS[kind]!.seed, detail);
    this.shapes.set(k, g);
    return g;
  }
  private halves: number[] = [];
  /** Half the width of a kind's picture, metres at 20 m. */
  private half(kind: number) { return (this.halves[kind] ??= Math.min(kind >= AVENUE ? 12 : 6, widest(this.shape(kind, 0).leaves))); }
  private girths: number[] = [];
  /** Half the width of its crown as somebody would judge it, who overlooks the few twigs that stick out. */
  private girth(kind: number) { return (this.girths[kind] ??= bulk(this.shape(kind, 0).leaves)); }

  private lowest = new Map<number, number>();
  /** Trees and bushes within `reach` of a place. */
  around(e: number, n: number, reach: number): Plant[] {
    const trees = this.patches.within(e, -n, reach + 2).map((t) => {
      const step = Math.min(60, Math.ceil(19 / t.tall / 4)), k = t.kind * 100 + step;
      let low = this.lowest.get(k);
      if (low === undefined) this.lowest.set(k, (low = widest(this.shape(t.kind, 1).leaves, step * 0.4)));
      return { e: t.x, n: -t.z, stem: 0.1 + 0.18 * t.tall, spread: low * t.wide };
    });
    return [...trees, ...this.under.around(e, n, reach)];
  }

  private lows = new Map<number, number>();
  /** Radius below a height in metres, by kind and size. */
  private lowReach(kind: number, sy: number, top: number): number {
    const step = Math.min(60, Math.ceil((top * 10) / sy / 4)), k = kind * 100 + step;
    let v = this.lows.get(k);
    if (v === undefined) this.lows.set(k, (v = Math.max(...([0, 1, 2] as const).map((d) => widest(this.shape(kind, d).leaves, step * 0.4)))));
    return v;
  }
  private sticks = new Map<number, [number, number][]>();
  /** Points of the bare wood below 3.3 m that stick out from the trunk, by kind and size: x and z at size 1. */
  private twigs(kind: number, sy: number): [number, number][] {
    const step = Math.min(60, Math.ceil(33 / sy / 4)), k = kind * 100 + step;
    let v = this.sticks.get(k);
    if (!v) {
      this.sticks.set(k, (v = []));
      for (const d of [0, 1, 2] as const) {
        const p = this.shape(kind, d).wood.getAttribute('position').array;
        for (let i = 0; i < p.length; i += 3) if (p[i + 1]! < step * 0.4 && Math.hypot(p[i]!, p[i + 2]!) > 0.5) v.push([p[i]!, p[i + 2]!]);
      }
    }
    return v;
  }
  private houses: (WorldData['meta']['buildings'][number] & { e0: number; e1: number; n0: number; n1: number })[] | null = null;
  /** Metres to the nearest wall within 12 m and how high that house reaches; negative inside one. */
  private wall(e: number, n: number) {
    this.houses ??= this.data.meta.buildings.map((b) => {
      const e = b.p.map((c) => c[0]), n = b.p.map((c) => c[1]);
      return { ...b, e0: Math.min(...e), e1: Math.max(...e), n0: Math.min(...n), n1: Math.max(...n) };
    });
    let d = 12, top = 0;
    for (const b of this.houses) if (e > b.e0 - 12 && e < b.e1 + 12 && n > b.n0 - 12 && n < b.n1 + 12) {
      const w = toOutline(b.p, e, n);
      if (w < 12) top = Math.max(top, b.h + (b.roof === 'gable' ? 4 : 1));
      d = Math.min(d, w);
    }
    return { d, top };
  }

  /** On the long loop: squares of ground that stand planted, and those still to come, the next one last. */
  private planted = new Set<number>();
  private queue: number[] = [];
  private leg = '';
  /** Plants what comes into sight a few squares at a time, so that no picture has to wait for it. After a jump everything is planted at once. True if something new stands here. */
  private plantAhead(c: THREE.Vector3): boolean {
    const { stock } = this.data.long!, { route } = this.data, here = String(stock.square(c.x, c.z));
    if (here !== this.leg) {
      this.leg = here;
      const { ready, keep } = stock.wanted(c.x, c.z, route.nearest(c.x, -c.z));
      for (const q of this.planted) if (!keep.has(q)) {
        const { x, z } = stock.corner(q);
        this.planted.delete(q);
        this.patches.clear(x, z, PLOT);
        this.far!.drop(q);
        this.under.clear(q, x, z, PLOT);
      }
      this.queue = ready.filter((q) => !this.planted.has(q)).reverse();
    }
    if (!this.queue.length) return false;
    const next = stock.corner(this.queue[this.queue.length - 1]!), jumped = Math.hypot(next.x + PLOT / 2 - c.x, next.z + PLOT / 2 - c.z) < PLOT * 2, until = performance.now() + 1.2;
    let close = false;
    for (let i = 0; this.queue.length && (jumped || i < 1 || performance.now() < until); i++) {
      const q = this.queue.pop()!, { x, z } = stock.corner(q), { items, stands } = this.read(stock.trees(q), rng(q + 99));
      this.planted.add(q);
      this.patches.add(items);
      this.far!.add(stands);
      this.under.grow(q, x, z, PLOT);
      close ||= Math.hypot(x + PLOT / 2 - c.x, z + PLOT / 2 - c.z) < 200;
    }
    return close;
  }

  /** Decide what each mapped tree is: the map knows where they stand and how tall they are, but for most only guesses the species. */
  private read(t: Float32Array, r: () => number) {
    const { data, roads } = this, land = this.land!, items: Parameters<Patches['add']>[0] = [], stands: Stand[] = [], river = data.meta.river.level;
    const q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3(), bays = data.paving.info.bays ?? [];
    const under = (kind: number, sy: number, top = data.long && kind >= AVENUE ? 2.2 : 2.6) => this.lowReach(kind, sy, top), twigs = (kind: number, sy: number) => this.twigs(kind, sy);
    const wall = (e: number, n: number) => this.wall(e, n);
    const nearby = NEAR_LOOP(), phone = onPhone();
    for (let i = 0; i < t.length; i += 6) {
      const e = t[i]!, n = t[i + 1]!, y = t[i + 2]!, type = data.long ? Math.floor(t[i + 4]! + 1e-4) : t[i + 4]!, crown = data.long ? (t[i + 4]! - type) * 100 : 0, h = Math.max(type >= 2 ? 1.5 : 4, t[i + 3]!), roll = r(), pick = r(), spin = r(), tone = r(), fat = r();
      let turn = spin * 6.28;
      const far = data.long ? t[i + 5]! : this.o.seen?.far('tree', e, -n) ?? Infinity;
      // Nobody sees it from the road, and a phone has no view from above.
      if (phone && far === 0 && land.road(e, n) > nearby) continue;
      const road = land.road(e, n), low = y - river < 5, town = data.long && (type === 7 || type === 12 || type === 13), sy = h / TREE_H;
      // Somebody saw this very tree and wrote down how wide its crown is: it is what it was seen to be, and it stays. Others of the same type are only what a wood is known to be made of.
      const seen = data.long && crown > 0.5, stays = !!MAP.wild && seen, asked = data.long && type === 3 && !seen, known = asked ? undefined : type === 0 && stays ? KNOWN[2] : KNOWN[Math.round(type)];
      let clear = 99, lane = 99; // metres to the nearest asphalt or footway, and to the road one rides on
      if (road < 400) {
        clear = data.paving.gap(e, n);
        if (clear < (town ? 0.1 : stays ? 0.25 : 0.5)) continue;
        if (clear > 3.9) clear = 99;
      }
      if (road < 26) {
        // The map's tree heights know nothing about where the road widens.
        const near = roads.nearest(e, n), d = near ? data.roadGap(e, n, near) : 99;
        if (d < (stays ? 0.6 : 1.3)) continue;
        lane = d;
        clear = Math.min(clear, d);
      }
      // Spruces like company and shade: they stand in groups, more of them deep in the wood.
      const dark = noise(e / 55 + 11, n / 55), inside = road >= 400 || land.forest(e, n) > 0.5, depth = road < 400 ? land.depth(e, n) : 30, edge = depth < 9;
      const yard = road < 400 && land.garden(e, n, 0.6), house = road < 400 && (yard || land.toHouse(e, n) < 16) ? wall(e, n) : null;
      if (house && house.d < (stays ? 0.8 : known && !yard ? 1.5 : 2.5) || yard && clear < (stays ? 0.25 : 0.6)) continue;
      let kind: number, leafy = type === 1;
      const parked = !known && !(data.long && inside) && road < 300 && bays.some((b) => Math.abs(b[0] - e) < 32 && Math.abs(b[1] - n) < 32);
      const conifer = () => {
        // Round Bezdonys every spruce that was seen is known as one, so what is left in the woods are pines with bare trunks.
        const want = MAP.wild && inside ? 0.05 + 0.5 * smoothstep(road, 46, 60) : // … and far in the wood is dark, whatever stands there
           inside ? 0.50 * smoothstep(dark, 0.32, 0.74) * (edge ? 0.6 : 1.25) * (h < 13 ? 1.5 : 1) : 0.12;
        return (roll * 7.31) % 1 < want ? (MAP.wild && road > 46 ? SPRUCE : edge && inside ? SPRUCE + Math.floor(pick * 3) : HIGH_SPRUCE - 1 + Math.floor(pick * 2)) : Math.floor(pick * 4);
      };
      if (known) { kind = known(pick); leafy = kind >= MAPLE && kind < EDGE_PINE || kind >= AVENUE && kind < FIELD_PINE; }
      else if (yard) {
        // Garden trees worth keeping are old ones with a high crown.
        kind = !leafy || roll < 0.35 ? Math.floor(pick * 4) : roll < 0.75 ? (pick < 0.5 ? BIRCH : BIRCH2) : MAPLE;
        leafy = kind >= MAPLE;
      } else if (low) {
        leafy ||= roll < 0.75;
        kind = leafy ? (pick < 0.45 ? ALDER : pick < 0.72 ? POPLAR : pick < 0.86 ? BIRCH : YOUNG) : conifer();
      } else if (parked) {
        leafy ||= roll < 0.6;
        kind = leafy ? (pick < 0.4 ? YOUNG : pick < 0.75 ? OAK : LINDEN) : conifer();
      } else if (asked) kind = SPRUCE + Math.floor(pick * 3);
      else if (data.long && leafy && h < 6.5) kind = pick < 0.7 ? (pick < 0.35 ? YOUNG : YOUNG2) : pick < 0.85 ? BIRCH : BIRCH2; // what closes the edge of a wood
      else if (inside && data.long) {
        // The map of the long loop already tells how much grows where: birch, alder and aspen in the damp woods there.
        kind = !leafy ? conifer() : pick < 0.24 ? BIRCH : pick < 0.42 ? BIRCH2 : pick < 0.64 ? ALDER : pick < 0.75 ? POPLAR : pick < 0.84 ? MAPLE : pick < 0.90 ? OAK : YOUNG;
      } else if (inside) {
        // Pine and spruce; broadleaf trees only thinly along the sunny edge and here and there inside, and seldom tall.
        const airy = road < 400 ? land.airy(e, n) : 0;
        leafy = roll < (leafy ? (edge ? (h > 15 ? 0.30 : 0.62) : h > 15 ? 0.22 : 0.42) : edge && h < 11 ? 0.30 : 0.03) * (1 - 0.6 * airy);
        kind = !leafy ? conifer() : edge ? (pick < 0.40 ? YOUNG : pick < 0.55 ? MAPLE : pick < 0.70 ? OAK : pick < 0.86 ? BIRCH : BIRCH2)
          : pick < 0.25 ? YOUNG : pick < 0.42 ? MAPLE : pick < 0.55 ? OAK : pick < 0.60 ? LINDEN : pick < 0.8 ? BIRCH : BIRCH2;
      } else kind = !leafy ? conifer() : pick < 0.25 ? MAPLE : pick < 0.42 ? LINDEN : pick < 0.60 ? OAK : pick < 0.70 ? YOUNG : pick < 0.85 ? BIRCH : BIRCH2;
      if (stays && type === 3 && !inside) kind = FIELD_SPRUCE + Math.floor(pick * 2);
      // A low pine at the edge of a wood there has had light all its life.
      const young = !!MAP.wild && kind < 4 && h < 10.5 && (edge || !inside); if (young) kind = (h < 7.5 ? FIELD_PINE : EDGE_PINE) + Math.floor(pick * 2);
      // Trees that grow in the light are broad for their height; young ones even more so.
      let sx = sy * lerp(0.86, 1.18, fat) * (leafy ? (edge ? 1.08 : 0.92) * (h < 10 ? 1.2 : 1) : young ? 0.82 : !inside ? 1.15 : 1);
      const asSeen = () => THREE.MathUtils.clamp(crown / (2 * this.girth(kind)), sy * 0.45, sy * 2.2); // as wide as somebody saw it
      const broad = crown > 0.5 && leafy; // a tree in the open, trimmed clear of the traffic: it keeps its width
      // Those over a path have longer trunks, and those over the road all the more.
      const trunk = (k: number) => { const w = crown > 0.5 ? crown / 2 / this.girth(k) : sy; return k + (h < (lane + 0.9 < this.lowReach(k, sy, 3) * w ? 18 : clear < this.girth(k) * w ? 12 : 9) ? 1 : 0); }, trimmed = () => trunk(kind === MAPLE || kind === OAK || kind === ROUND || kind === ROUND + 1 ? ROUND : AVENUE);
      if (kind === AVENUE || kind === ROUND) { kind = trunk(kind); sx = sy * lerp(0.92, 1.12, fat); }
      if (crown > 0.5) sx = asSeen();
      // Nobody rides through twigs: beside the road crowns start high, and they reach out only so far.
      if (leafy && clear < 5 * sx && !town) {
        if (!known && (kind === YOUNG || kind === LINDEN)) kind = MAPLE;
        const over = kind >= AVENUE || broad ? 3.2 : h > 14 ? 2.6 : h > 9 ? 1.1 : 0.3;
        sx = Math.min(sx, Math.max(sy * 0.55, (clear + over) / this.half(kind)));
      }
      if (!known && !asked && kind >= SPRUCE && kind <= HIGH_SPRUCE && clear < 4) kind = Math.floor(pick * 4);
      if (road < 400) {
        // And no branch low enough to touch hangs over paving at all.
        let low_ = under(kind, sy);
        if (clear > 3.9 && low_ * sx > 3.8) for (let a = 0; a < 6.2; a += 0.785) if (data.paving.gap(e + Math.cos(a) * low_ * sx, n + Math.sin(a) * low_ * sx) < 0.2) clear = 3.9;
        if (low_ * sx > clear - 0.12) {
          let slim = (clear - 0.12) / low_;
          // Somebody saw a broad crown here: over a road or a footway it has been cut clear from below, not from the side.
          if (kind >= FIELD_SPRUCE && h > 7 && slim < sx * 0.85) { kind = FIELD_SPRUCE + 2; sx = asSeen(); low_ = under(kind, sy); slim = low_ > 0 ? (clear - 0.12) / low_ : sx; }
          if (broad && h > 7 && slim < sx * 0.85) { kind = trimmed(); sx = asSeen(); low_ = under(kind, sy); slim = low_ > 0 ? (clear - 0.12) / low_ : sx; }
          if (slim < sy * 0.4 && kind !== FIELD_SPRUCE + 2) {
            // A tree placed by hand stays, with a barer trunk if need be.
            if (!known) continue;
            if (broad && h > 7) { kind = trimmed(); sx = asSeen(); }
            else if (h > 9) kind = leafy ? BIRCH : kind >= FIELD_SPRUCE || data.long && kind >= SPRUCE && kind <= HIGH_SPRUCE ? HIGH_SPRUCE : 1;
            low_ = under(kind, sy); slim = low_ > 0 && !(broad && h > 7) ? (clear - 0.12) / low_ : sx;
            if (slim < sy * 0.25) { if (!stays) continue; slim = sy * 0.25; }
          }
          // Along the open road the edge of the wood is seen from far away: nothing there is squeezed, a birch or a pine takes its place.
          if (data.long && !known && slim < sx * 0.8) {
            kind = leafy ? (pick < 0.5 ? BIRCH : BIRCH2) : asked ? HIGH_SPRUCE : Math.floor(pick * 4); low_ = under(kind, sy); slim = low_ > 0 ? (clear - 0.12) / low_ : sx;
            if (slim < sx * (asked ? 0.4 : 0.55)) continue;
          }
          // A spruce squeezed into a column looks wrong; a pine with a high crown fits there.
          if (kind >= SPRUCE && kind <= HIGH_SPRUCE && slim < sx * (asked ? 0.5 : 0.75)) { kind = known || asked ? HIGH_SPRUCE : Math.floor(pick * 4); low_ = under(kind, sy); slim = low_ > 0 ? (clear - 0.12) / low_ : sx; }
          if (kind >= FIELD_SPRUCE && kind !== FIELD_SPRUCE + 2 && slim < sx * 0.6) { kind = SPRUCE + Math.floor(pick * 2); low_ = under(kind, sy); slim = low_ > 0 ? (clear - 0.12) / low_ : sx; } // where the road cuts into it, one that grew up in company
          sx = Math.max(Math.min(sx, slim), kind === FIELD_SPRUCE + 2 ? sx * 0.6 : stays && lane > low_ * sx * 0.75 + 0.3 ? sx * 0.75 : 0); // over a drive or a footway a seen crown stays round
        }
        const hang = clear < 6 && kind !== FIELD_SPRUCE + 2 ? broad || town ? this.lowReach(kind, sy, 2.4) : under(kind, sy, 3.3) : 0; // trees on a slope stand a little deeper, so look somewhat higher up
        if (hang > 0) { // in the crook of two kerbs there is less room than straight ahead
          let out = 0;
          for (let a = 0; a < 6.2; a += 0.524) out = Math.max(out, 0.1 - data.paving.gap(e + Math.cos(a) * hang * sx, n + Math.sin(a) * hang * sx));
          if (out > 0.1) sx = Math.max(broad || town || MAP.wild && stays && lane > hang * sx * 0.75 + 0.3 ? sx * 0.75 : sy * (known ? 0.1 : 0.25), sx - (out * 1.3) / hang);
        }
        // Over the lanes themselves no leaves hang as low as the eyes of the camera.
        if (data.long && (broad || town)) { const low = this.lowReach(kind, sy, 3); if (low * sx > lane + 0.4) sx = Math.max(sx * 0.75, (lane + 0.4) / low); }
        // A dead twig low on the trunk must not reach over paving either: turn the tree until it points elsewhere.
        if (clear < 6) for (let k = 0; k < 8 && twigs(kind, sy).some(([a, b]) => data.paving.gap(e + (a * Math.cos(turn) + b * Math.sin(turn)) * sx, n + (a * Math.sin(turn) - b * Math.cos(turn)) * sx) < 0.05); k++) turn += 0.785;
        if (house) {
          // Below the ridge the crown ends before the wall.
          const reach = under(kind, sy, house.top);
          const seenWide = sx;
          if (house.d < 12 && reach * sx > house.d - 0.4) sx = (house.d - 0.4) / reach;
          if (stays && kind >= FIELD_SPRUCE) sx = Math.max(sx, seenWide * 0.7); // its boughs lie against the wall
          if (sx < sy * (known ? 0.3 : 0.45)) { if (!stays) continue; sx = sy * 0.3; }
        }
        if (!yard && !stays) {
          // Beside a garden, a slimmer tree whose low branches stay on this side of the fence, or none.
          const reach = under(kind, sy) * sx * 1.05, slim = reach < 0.1 ? 1 : [1, 0.75, 0.55].find((k) => !land.garden(e, n, reach * k));
          if (!slim) continue;
          sx *= slim;
        }
      }
      if (MAP.wild && !known && road < 60 && sx < sy * 0.5) continue; // nothing made up is squeezed into a column
      const l = lerp(0.80, 1.18, tone) * (data.long ? leafy ? 1.32 : 1.1 : 1), hue = ((tone * 7.7) % 1 - 0.5) * (leafy ? 0.2 : 0.12), c = new THREE.Color(l * (1 + hue), l, l * (1 - hue));
      if (data.long && leafy) { c.r *= 0.93; c.b *= 0.62; } // fresh leaves, full of sun
      if (type === 14) { c.r *= 1.6; c.g *= 1.7; } // a larch is far lighter than a spruce
      // In the great woods a tree this far in shades nothing but other trees: those before it have caught all the sun. Where the wood is thin, that takes longer.
      const deep = MAP.wild && inside ? depth / (1 + land.airy(e, n)) : 0, front = deep < DEEP[0] ? 2 : deep < DEEP[1] ? 1 : 0;
      if (road < nearby) items.push({ x: e, y, z: -n, kind, front, m: new THREE.Matrix4().compose(pos.set(e, y - 0.08, -n), q.setFromAxisAngle(Y, turn), sc.set(sx, sy, sx)), c });
      stands.push({ x: e, y: y - 0.08, z: -n, w: 2 * this.half(kind) * sx, h: 20.8 * sy, cell: kind, tint: c, flip: turn > 3.14, far });
    }
    return { items, stands };
  }

  private woodMaterial(uFade: THREE.IUniform, birch: boolean) {
    const wood = new THREE.MeshStandardMaterial({
      map: texture('/assets/tex/pine_bark_diffuse.jpg', 'color'), normalMap: texture('/assets/tex/pine_bark_nor_gl.jpg', 'data'),
      roughness: 0.92, vertexColors: true,
    });
    if (birch) { wood.map = null; wood.color.setRGB(0.24, 0.23, 0.21); }
    return this.env.patch(wood, {
      key: birch ? 'birch' : 'wood', lift: LIFT,
      extend: (s) => {
        fade(s, uFade, TREE_H);
        if (!birch) {
          // The bark in the picture is red all over. An old pine is grey-brown as high as one can reach, with dark cracks; only the upper bark, which the colours of the shape make orange, is thin and bright.
          s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
            float bark_ = dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15)), thin_ = ${inValakampiai('smoothstep(1.45, 2.6, vColor.r / max(vColor.b, 0.01))', '0.0')};
            diffuseColor.rgb = mix(vec3(1.05, 1.0, 0.92) * bark_, diffuseColor.rgb, 0.35 + 0.28 * thin_) * mix(clamp(0.92 + 1.7 * (bark_ / 0.098 - 1.0), 0.40, 1.40), 1.0, thin_);`);
          return;
        }
        // Dark horizontal nicks, a few black scars, and a rough grey foot.
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`)
          .replace('#include <map_fragment>', /* glsl */ `
            float round_ = (vWorld.x + vWorld.z) * 5.0, high = vWorld.y;
            float nick = smoothstep(0.66, 0.74, vnoise(vec2(round_ * 1.6, high * 26.0)));
            float scar = smoothstep(0.80, 0.86, vnoise(vec2(round_ * 0.8 + 9.0, high * 3.1)));
            diffuseColor.rgb *= (0.82 + 0.3 * fbm(vec2(round_, high * 2.0))) * mix(1.0, 0.32, max(nick * 0.75, scar));`);
      },
    });
  }

  /** Pick the trees whose shadow can land inside the shadow window and in sight. */
  private updateCasters(camera: THREE.PerspectiveCamera, look: THREE.Vector3) {
    const f = this.env.uniforms.uFocus!.value as THREE.Vector3;
    // From high above, or looking steeply down, every shadow may be in the picture.
    const { eye } = this, steep = Math.abs(camera.matrixWorld.elements[9]!) > 0.5 || camera.position.y > f.y + 12;
    const half = steep ? Math.PI : Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.35;
    if (!this.casters.length || (this.castAt.distanceToSquared(f) < 4 && Math.hypot(camera.position.x - eye.x, camera.position.z - eye.z) < 3 && look.dot(eye.look) > 0.99 && half <= eye.half + 0.05)) return;
    this.castAt.copy(f);
    eye.x = camera.position.x; eye.z = camera.position.z; eye.look.copy(look); eye.half = half;
    for (const c of this.casters) c.n = 0;
    const least = this.o.mid < 50 ? 2 : 1; // low quality
    const sun = this.env.uniforms.uSunDir!.value as THREE.Vector3;
    for (const p of this.patches.sunward(f.x, f.z, SHADOW_RADIUS + 95, sun)) for (let i = 0; i < p.kind.length; i++) {
      if (p.front[i]! < least) continue;
      const sx = p.mat[i * 16 + 5]!; // height scale
      if (shades(this.env, f, p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!, 4.8 * sx, sx * TREE_H) && shadeInSight(eye, f, sun, p.pos[i * 3]!, p.pos[i * 3 + 2]!, 5.5 * sx, sx * TREE_H)) this.casters[p.kind[i]!]!.push(p, i);
    }
    for (const c of this.casters) c.done(false);
    this.under.cast(f, eye);
    this.drawn.cast = this.casters.reduce((x, y) => x + y.n, 0);
  }

  update(camera: THREE.PerspectiveCamera, _dt: number, elapsed: number) {
    time.value = elapsed;
    if (this.data.long && this.far && this.under.far && this.plantAhead(camera.position)) { this.last.set(1e9, 0, 0); this.castAt.set(1e9, 0, 0); }
    const look = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    this.updateCasters(camera, look);
    offstage.update(this.env.uniforms.uFocus!.value as THREE.Vector3, look, this.env.uniforms.uSunDir!.value as THREE.Vector3);
    if (!this.levels.length || (this.last.distanceToSquared(camera.position) < 9 && look.dot(this.look) > 0.99)) return;
    const c = this.last.copy(camera.position), { near, mid } = this.o;
    this.look.copy(look);
    const wide = Math.cos(Math.min(Math.PI, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.2));
    for (const l of this.levels) for (const b of l) b.n = 0;
    for (const p of this.patches.around(c.x, c.z, mid + 6, look, wide)) for (let i = 0; i < p.kind.length; i++) {
      const d = Math.hypot(p.pos[i * 3]! - c.x, p.pos[i * 3 + 2]! - c.z) * sooner(p.mat[i * 16 + 5]!), k = p.kind[i]!;
      if (d < near + 10) this.levels[0]![k]!.push(p, i);
      if (d > near - 15 && d < mid + 10) this.levels[1]![k]!.push(p, i);
    }
    for (const l of this.levels) for (const b of l) b.done();
    this.under.place(c, look, wide);
    // What cannot be seen from the road can be seen from the air, on the way down from the map.
    const above = !onPhone() && c.y > this.data.heightAt(c.x, -c.z) + 7, seen = above ? null : this.o.seen?.from(c.x, c.z);
    this.far?.update(c, look, wide, above, seen && ((q) => seen('tree', q)));
    this.under.far?.update(c, look, wide, above, seen && ((q) => seen('bush', q)));
    const sum = (l: Batch[]) => l.reduce((x, y) => x + y.n, 0);
    this.drawn = { cast: sum(this.casters), near: sum(this.levels[0]!), mid: sum(this.levels[1]!), bushes: this.under.drawn };
  }
}

const { lerp, smoothstep } = THREE.MathUtils;

/** Metres from the stem within which all but the outermost leaves are, at size 1. */
export function bulk(geo: THREE.BufferGeometry): number {
  const p = geo.getAttribute('position').array, d = new Float32Array(p.length / 3);
  for (let i = 0; i < d.length; i++) d[i] = Math.hypot(p[i * 3]!, p[i * 3 + 2]!);
  return d.sort()[Math.floor(d.length * 0.94)]!;
}

/** Metres from a point to a closed outline, negative inside it. */
function toOutline(p: [number, number][], e: number, n: number): number {
  let d = 1e9, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j]!, [bx, by] = p[i]!, ux = bx - ax, uy = by - ay, k = Math.max(0, Math.min(1, ((e - ax) * ux + (n - ay) * uy) / (ux * ux + uy * uy || 1)));
    d = Math.min(d, Math.hypot(ax + ux * k - e, ay + uy * k - n));
    if (ay > n !== by > n && e < ax + ((n - ay) / uy) * ux) inside = !inside;
  }
  return inside ? -d : d;
}
