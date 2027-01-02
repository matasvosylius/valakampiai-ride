import * as THREE from 'three';
import { MAP, mapFile } from '../maps';
import { Route, type RouteData } from '../ride/route';
import { Heights } from './heights';
import { PACKED, unpack } from './pack';
import { Paving } from './paving';
import { address } from './textures';
import { loadSeen, type Seen } from './seen';
import { Stock } from './stock';
import { Sheet } from './tiles';
import type { WorldMeta } from './types';

export interface WorldData {
  route: Route;
  meta: WorldMeta;
  heights: Heights;
  /** Every tree of the short loop, see mappedTrees. The long one keeps them in its stock and has none here. */
  trees: Float32Array;
  long: Long | null;
  seen: Promise<Seen>;
  heightAt(east: number, north: number): number;
  roadHalfAt(s: number, side?: number): number;
  /** Where nothing grows because of a brook. Only there on a loop that crosses one. */
  bare?: (e: number, n: number) => boolean;
  /** Metres from the asphalt of the loop for a point whose nearest route point is known; negative on it. */
  roadGap(e: number, n: number, near: { i: number; d: number }): number;
  sunDir: THREE.Vector3;
  paving: Paving;
}

/** What only a map in squares has. ground: 1 woods, 2 dirt. sun: 0 sunlight, 2 what grows in the field, see CROPS in ground.ts. land: 0 metres into the woods x 4, 1 share of woods around, 2 metres to a house x 2. wood: 0 airy, 1 broadleaf, 2 how far it is seen. */
export interface Long { stock: Stock; ground: Sheet; sun: Sheet; land: Sheet; wood: Sheet }

async function get(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  return r;
}

/** A file of raw numbers, packed for the way if the build has done so. Browsers that can't unzip (before spring 2023) get it as it is. */
export async function numbers(url: string): Promise<ArrayBuffer> {
  const packed = address(url, 'pack'), zipped = packed.includes('.pack') && 'DecompressionStream' in globalThis, r = await get(zipped ? packed : address(url));
  if (!zipped) return r.arrayBuffer();
  return unpack(new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), PACKED[url]!);
}

let mapped: Promise<Float32Array> | null = null;
/** Mapped trees: east, north, height of the ground, how tall, kind (see forest.ts), and one number nobody uses. Loaded once for all who ask. On the long loop only those beside the road. */
export const mappedTrees = () => (mapped ??= MAP.id === 'valakampiai' ? numbers('/data/trees.bin').then((b) => new Float32Array(b)) : Promise.reject(new Error('The long loop is not loaded yet')));
/** Everything that wanted to know where they stand has been made. */
export const forgetTrees = (data: WorldData) => { mapped = null; data.trees = new Float32Array(0); };

async function loadLong(route: Route, meta: WorldMeta): Promise<Long> {
  const tiles = meta.tiles!, sheet = (name: string, channels: number[], t = tiles) => Sheet.load(mapFile(name), t, channels);
  const [trees, views, ground, sun, land, wood] = await Promise.all([
    numbers(mapFile('trees.bin')), get(address(mapFile('views.bin'))).then((r) => r.arrayBuffer()),
    sheet('ground.png', [1, 2]), sheet('sun.png', [0, 2]), sheet('land.png', [0, 1, 2]), sheet('wood.png', [0, 1, 2], { ...tiles, px: tiles.px / 4, rim: 0 }),
  ]);
  const stock = new Stock(trees, views, meta, route);
  mapped = Promise.resolve(stock.beside(route));
  return { stock, ground, sun, land, wood };
}

export async function loadWorldData(): Promise<WorldData> {
  if (MAP.id === 'valakampiai') void mappedTrees().catch(() => {});
  const about = get(mapFile('world.json')).then((r) => r.json() as Promise<WorldMeta>);
  const [routeData, meta, hbuf, nbuf, paving] = await Promise.all([
    get(mapFile('route.json')).then((r) => r.json() as Promise<RouteData>),
    about,
    numbers(mapFile('height.bin')),
    about.then((m) => (m.near ? numbers(mapFile('near.bin')) : undefined)),
    Paving.load(),
  ]);
  const route = new Route(routeData), long = meta.tiles ? await loadLong(route, meta) : null, trees = long ? new Float32Array(0) : await mappedTrees();
  long?.stock.hedge((paving.info.front?.hedges ?? []).filter((h) => h[1] >= 2 && h[0] !== 'thuja' && h[0] !== 'green wall').map((h) => h[3]));
  const seen = long ? Promise.resolve(long.stock.seen(route, long.wood)) : loadSeen(meta.half, route);
  const metres = (b: ArrayBuffer) => Float32Array.from(new Uint16Array(b), (v) => meta.hmin + v * meta.hscale);
  const heights = new Heights(meta, metres(hbuf), nbuf && metres(nbuf)), heightAt = (e: number, n: number) => heights.over(e, n);
  const roadHalfAt = (s: number, side = 0) => {
    const f = route.wrap(s) / route.ds, i = Math.floor(f), w = side > 0 ? meta.roadLeft : side < 0 ? meta.roadRight : meta.roadHalf;
    const a = w[route.wrapIndex(i)]!;
    return a + (w[route.wrapIndex(i + 1)]! - a) * (f - i);
  };
  const roadGap = (e: number, n: number, near: { i: number; d: number }) => {
    const s = near.i * route.ds, p = route.at(s);
    return near.d - roadHalfAt(s, (n - p.n) * p.dx - (e - p.x) * p.dn);
  };
  const az = THREE.MathUtils.degToRad(meta.sun.azimuth), el = THREE.MathUtils.degToRad(meta.sun.elevation);
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  return { route, meta, heights, trees, long, seen, heightAt, roadHalfAt, roadGap, sunDir, paving };
}
