/** What only the loop from Kazlų Rūda has among the things beside the road: writing, carved figures, heaps, stacks of wood, the furniture works. props.ts puts it among the rest. */
import type * as THREE from 'three';
import { Buf, Frame, inside, planHouses, procedural, type P2 } from './buildings';
import { grain } from './carve';
import { cutEnds, grit, mound, stack } from './heaps';
import { build, type Skin as Surface } from './made';
import { nameSign, picture, type Behind, type NameSign } from './names';
import { sculpture } from './sculptures';
import { small } from './textures';
import { pause } from './thrift';
import type { WorldContext } from './types';
import { plant } from './works';

type Skin = [Buf, THREE.MeshStandardMaterialParameters, name: string, cast: boolean, reach: number];

/** The notice boards among what was noted at the roadside. What hangs on one goes by its place, so that two maps with the same road show the same; no two near each other are alike. */
export const noticeBoards = (things: readonly (readonly [number, number, number, string, number?, string?])[]): NameSign[] => things.filter((t) => t[3] === 'board').map(([e, n, face, , , bg], i, all) => {
  const own = (k: number) => Math.round(Math.abs(all[k]![0]) / 8 + Math.abs(all[k]![1]) / 8), before = all.findIndex((q, k) => k < i && Math.hypot(q[0] - e, q[1] - n) < 90);
  const sort = (before < 0 ? own(i) : own(before) + 1) % 4, wide = [1.35, 1.6, 1.5, 1.25][sort]!; return [e, n, 0.85, wide, [1, 1.1, 1.05, 1.15][sort]!, face, 5, { kind: 'notice', sort, ...(bg ? { bg } : {}) }];
});

export function extras(ctx: WorldContext) {
  const { heightAt, paving: { info } } = ctx, half = small(), rough = half ? 1.6 : 1, carved = new Buf(), boards = new Buf(), letters = new Buf(), heap = new Buf(), logs = new Buf(), bricks = new Buf(), signs = [...info.names ?? [], ...noticeBoards(info.things)], art = signs.length ? picture(signs, half) : null;
  return {
    plant: (f: Frame, what: string, colour: string | undefined, b: { paint: Buf; tall: Buf; walls: Buf }) => plant(b, f, what, colour, rough),
    async raise({ paint, metal, walls, wood, glass, mesh }: { paint: Buf; metal: Buf; walls: Buf; wood: Buf; glass: Buf; mesh: Buf }): Promise<void> {
      for (const [e, n, face, words, high, colour] of info.sculptures ?? []) { const a = (face * Math.PI) / 180; sculpture({ carved, stone: walls, metal }, Frame.facing(e, n, heightAt(e, n), Math.sin(a), Math.cos(a)), words, high, colour, rough); await pause(); }
      for (const m of info.mounds ?? []) mound(heap, walls, m, heightAt, rough);
      await pause();
      for (const s of info.stacks ?? []) stack(logs, s, heightAt, rough);
      await pause();
      const kit: Record<Surface, Buf> = { paint, metal, wood, plain: walls, brick: bricks, glass, mesh };
      for (const [e, n, face, parts] of info.made ?? []) { const a = (face * Math.PI) / 180; build(kit, Frame.facing(e, n, heightAt(e, n), Math.sin(a), Math.cos(a)), parts, rough); }
      if (!art) return;
      const homes = planHouses(ctx), over: Behind = (e, n) => { const h = homes.find((q) => Math.hypot(q.p[0]![0] - e, q.p[0]![1] - n) < 220 && inside(q.p as P2[], e, n)); return h ? { top: h.top + (h.roof === 'flat' ? h.parapet : 0), slab: h.roof === 'slab' } : null; };
      signs.forEach((s, i) => nameSign({ boards, letters, paint, metal }, s, art.uv(i), heightAt, over));
    },
    skins: (): Skin[] => {
      const out: Skin[] = [];
      if (carved.idx.length) out.push([carved, { ...grain(half), roughness: 0.72 }, 'carved', true, 500]);
      if (heap.idx.length) out.push([heap, { ...grit(half), roughness: 0.96 }, 'heap', true, 1200]);
      if (logs.idx.length) out.push([logs, { ...cutEnds(half), roughness: 0.9 }, 'logs', true, 900]);
      if (bricks.idx.length) out.push([bricks, { ...procedural('brick'), roughness: 0.88 }, 'bricks', true, 700]);
      if (art && boards.idx.length) out.push([boards, { map: art.map, roughness: 0.5 }, 'names', false, 900]);
      if (art && letters.idx.length) out.push([letters, { map: art.map, roughness: 0.5, transparent: true, alphaTest: 0.08, side: 2, depthWrite: false }, 'letters', false, 900]);
      return out;
    },
  };
}
