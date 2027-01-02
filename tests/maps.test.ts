import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Friend } from '../src/friends/friend';
import { read, write, type News } from '../src/friends/wire';
import { trace, VIEW } from '../src/loading/lap';
import { asked, chosen, inAddress, mapGone, MAPS } from '../src/maps';
import { FORKS } from '../src/ride/forks';
import { Route, type RouteData } from '../src/ride/route';
import { PACKED } from '../src/world/pack';
import type { StreetData } from '../src/world/paving';
import { inRows, lapNews } from '../src/ui/loop';
import type { WorldData } from '../src/world/data';
import { Heights } from '../src/world/heights';
import { RoadIndex, Surface } from '../src/world/ground';
import { coarser, places, type Tiles } from '../src/world/tiles';
import type { WorldMeta } from '../src/world/types';
import { byUse, type HouseFact, type Look, type RoofKind } from '../src/world/house-facts';

/** What the long loops have, at least: a table that is empty by mistake would pass most tests. `steep` is the most a road there climbs, `rough` the stretches that nobody has looked at metre by metre: much there is as the open map has it. */
const LOOPS = {
  ruda: { limits: [30, 40, 50, 70, 90], fences: 200, plans: 15, paving: 5000, faces: 8, thickets: 12, lone: 50, deep: 5, steep: 0.07, rough: [] },
  bezdonys: { limits: [30, 40, 50, 60, 70, 90], fences: 150, plans: 15, paving: 500, faces: 0, thickets: 0, lone: 20, deep: 1, steep: 0.11, rough: [] },
  'ruda-plus': { limits: [30, 40, 50, 60, 70, 90], fences: 200, plans: 15, paving: 5000, faces: 8, thickets: 12, lone: 50, deep: 5, steep: 0.09, rough: [] },
  treniruociu: { limits: [20, 30, 40, 50, 60, 70, 90], fences: 150, plans: 15, paving: 500, faces: 0, thickets: 0, lone: 15, deep: 1, steep: 0.14, rough: [[0, 700], [12_297, 12_344], [13_064, 13_104], [13_570, 13_616]] },
} as const;

/** Every word there is for a house. */
const HOUSE = {
  look: { villa: 1, eighties: 1, modern: 1, cottage: 1, shed: 1, institution: 1, block: 1 } satisfies Record<Look, 1>,
  roof: { gable: 1, halfhip: 1, hip: 1, mansard: 1, flat: 1, slab: 1, arch: 1 } satisfies Record<RoofKind, 1>,
  wall: { plaster: 1, brick: 1, timber: 1 } satisfies Record<NonNullable<HouseFact['wall']>, 1>,
  windows: { tall: 1, ribbon: 1, wide: 1, small: 1, church: 1 } satisfies Record<NonNullable<HouseFact['windows']>, 1>,
};

describe('which map a page shows', () => {
  it('is Valakampiai, unless the address names another one', () => {
    for (const s of ['', '?', '?strava', '?map=valakampiai']) expect(chosen(s)).toBe('valakampiai');
    expect(chosen('?map=ruda')).toBe('ruda');
    expect(chosen('?map=bezdonys')).toBe('bezdonys');
    expect(chosen('?map=treniruociu')).toBe('treniruociu');
  });
  it('is never one that does not exist', () => {
    for (const s of ['?map=', '?map=paris', '?map=toString', '?map=RUDA']) expect(asked(s)).toBeNull();
    expect(chosen('?map=paris')).toBe('valakampiai');
  });
  it('goes along with an invitation', () => {
    expect(chosen('?ride=ABC234&map=ruda')).toBe('ruda');
    // Links from before there were two maps.
    expect(chosen('?ride=ABC234')).toBe('valakampiai');
    expect(inAddress('valakampiai')).toBe('');
    expect(chosen(`?ride=ABC234&${inAddress('ruda')}`)).toBe('ruda');
  });
  it('is left for another one, and a phone keeps nothing of the one before', async () => {
    const did: string[] = [], put = (what: string) => (...to: unknown[]) => { did.push([what, to.at(-1)].filter(Boolean).join(' ')); };
    vi.stubGlobal('location', { pathname: '/', assign: put('open'), reload: put('load anew') });
    vi.stubGlobal('history', { pushState: put('address') });
    vi.resetModules(); // or everything after this would take itself for a phone
    const { changeMap } = await import('../src/maps'), { usePhone } = await import('../src/world/device');
    try {
      changeMap('valakampiai'); expect(did).toEqual([]); // already there
      changeMap('ruda'); expect(did.splice(0)).toEqual(['open /?map=ruda']);
      usePhone(); changeMap('ruda'); expect(did).toEqual(['address /?map=ruda', 'load anew']);
    } finally { vi.unstubAllGlobals(); }
    expect([mapGone(''), mapGone('?ride=ABC234'), mapGone('?map=ruda')]).toEqual([false, false, true]);
  });
});

describe('friends on different maps', () => {
  const news = (n: Partial<News> = {}): News => ({ name: 'Jonas', riding: true, s: 30_000, x: 1.25, v: 9, dir: 1, turn: 0, power: 200, cadence: 88, rests: false, waves: false, blows: false, bye: false, map: 'ruda', who: 'own', ...n });
  const stamp = { t: 5000, echo: 4000, held: 20 };
  it('say where they are', () => {
    expect(read(write(news(), stamp))!.news).toEqual(news());
    expect(read(write(news({ map: 'valakampiai' }), stamp))!.news.map).toBe('valakampiai');
  });
  it('are told apart on every map', () => {
    for (const map of ['valakampiai', 'ruda', 'bezdonys', 'ruda-plus', 'treniruociu'] as const) expect(read(write(news({ map, s: 20_000 }), stamp))!.news).toEqual(news({ map, s: 20_000 }));
  });
  it('do not show up on each other’s road', () => {
    const f = new Friend('a1b2c3', 5268.7);
    f.hear(news({ s: 100 }), 0, 1);
    expect(f.elsewhere).toBe(true);
    expect(f.rides(1)).toBe(false);
    f.hear(news({ s: 100, map: 'valakampiai' }), 0, 2);
    expect(f.rides(2)).toBe(true);
  });
});

describe.each(['ruda', 'bezdonys', 'ruda-plus', 'treniruociu'] as const)('the long loop: %s', (loop) => {
  const file = (name: string) => new URL(`../public/data/${loop}/${name}`, import.meta.url), json = <T>(name: string) => JSON.parse(readFileSync(file(name), 'utf8')) as T;
  const of = (folder: string, name: string): unknown => JSON.parse(readFileSync(new URL(`../tools/${folder}/${name}`, import.meta.url), 'utf8')), LEAST = LOOPS[loop];
  /** Together with what was taken over for a road that another loop uses too (tools/loop/carry.py). */
  type Notes = unknown[] | Record<string, unknown[]>;
  const both = (a: Notes, b: Notes): Notes => (Array.isArray(a) ? [...a, ...b as unknown[]] : Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, [...(a[k] ?? []), ...((b as typeof a)[k] ?? [])]])));
  const shared = (folder: string, name: string) => (of(folder, 'shared.json') as Record<string, Notes>)[name.replace('.json', '')]!;
  const facts = <T>(name: string): T => {
    if (loop === 'bezdonys') return moved(of(loop, name)) as T;
    if (!loop.startsWith('ruda')) return of(loop, name) as T;
    const long = both(shared('ruda-plus', name), of('ruda-plus', name) as Notes); if (loop === 'ruda-plus') return long as T;
    return both(cut(long, true), cut(shared('ruda-own', name), false)) as T;
  };
  /** The loop round Bezdonys has gone over into the coordinates of Treniruočių ratas (tools/loop/move.py), its notes haven't. Where the two part, the plan of that one is the one for the corner. */
  const moved = (notes: unknown): unknown => {
    const [la, lo] = (of(loop, 'loop.json') as { middle: [number, number] }).middle, { origin: [la0, lo0] } = data, wide = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
    const to = ([e, n]: [number, number]): [number, number] => [(e / wide(la) + lo - lo0) * wide(la0), n + (la - la0) * 111_132], fork = FORKS.find((f) => f.after && f.roads.bezdonys)!.roads.bezdonys!.at;
    if (Array.isArray(notes)) return (notes as { s: number }[]).filter((j) => Math.abs(j.s - fork) > 5);
    const { houses, ...rest } = notes as { houses: { at?: [number, number]; parts?: [[number, number][], unknown][] }[] };
    return { ...rest, houses: houses.map((h) => ({ ...h, ...(h.at && { at: to(h.at) }), ...(h.parts && { parts: h.parts.map(([p, ...more]) => [p.map(to), ...more]) }) })) };
  };
  /** The short loop is put together out of the long one and a road of its own (tools/loop/join.py). So are the notes for it, in its own metres. */
  const cut = (notes: Notes, theirs: boolean): Notes => {
    const both = FORKS.filter((f) => f.roads.ruda), [out, home] = both.map((f) => f.roads.ruda!.at) as [number, number], back = both[1]!.roads['ruda-plus']!.at - home, SPANS = 'done unseen fences hedges rows woods open fields verge walks road lines rails posts banks'.split(' ');
    const to = (s: number) => (theirs ? (s < out ? s : s >= home + back ? s - back : null) : s > out + 2 && s < home - 2 ? s : null);
    const near = ([e, n]: [number, number]) => { let best = 190, at = -1; for (let i = 0; i < route.count; i++) { const d = Math.hypot(data.x[i]! - e, data.n[i]! - n); if (d < best) { best = d; at = i * route.ds; } } return at < 0 ? null : (at < out || at > home) === theirs ? at : null; };
    const move = (key: string, q: unknown): unknown[] => {
      if (typeof q !== 'object') return [q];
      if (!Array.isArray(q)) { const o = q as { s?: number; at?: [number, number]; parts?: [[number, number][], unknown][] }, spot = o.at ?? o.parts?.[0]?.[0][0]; if (o.s === undefined && !spot) return [q];
        const at = o.s === undefined ? near(spot!) : to(o.s); return at === null ? [] : [o.s === undefined ? q : { ...o, s: at }]; }
      const [a, b, ...rest] = q as [number, number]; if (!SPANS.includes(key)) { const at = to(a); return at === null ? [] : [[at, b, ...rest]]; }
      return (theirs ? [[0, out], [home + back, Infinity]] as const : [[out, home]] as const).flatMap(([from, end]) => { const x = Math.max(a, from), y = Math.min(b, end), d = theirs && from ? back : 0; return y - x > 1 ? [[x - d, y - d, ...rest]] : []; });
    };
    return Array.isArray(notes) ? notes.flatMap((q) => move('', q)) : Object.fromEntries(Object.entries(notes).map(([k, list]) => [k, list.flatMap((q) => move(k, q))]));
  };
  const data = json<RouteData>('route.json'), route = new Route(data), world = json<WorldMeta>('world.json'), streets = json<StreetData>('streets.json'), PER = world.per ?? 5; // steps to a metre in trees.bin
  it('is as long as the start page says, closed unless it has two ends, and without a break', () => {
    expect((route.lap / 1000).toFixed(1)).toBe(MAPS[loop].km);
    expect(data.name).toBe(MAPS[loop].name);
    for (let i = 0; i < route.count - (route.open ? 1 : 0); i++) {
      const j = (i + 1) % route.count, step = Math.hypot(data.x[j]! - data.x[i]!, data.n[j]! - data.n[i]!);
      if (step < 1.7 || step > 2.3 || Math.abs(data.z[j]! - data.z[i]!) > 2.2 * LEAST.steep) throw new Error(`Broken near ${i * route.ds} m: ${step} m on, ${data.z[j]! - data.z[i]!} m up`);
    }
  });
  it('holds nobody’s ride', () => { expect(data.ghost).toEqual([]); });
  it('has hills that a road can have', () => {
    for (let s = 0; s < route.length; s += 10) expect(Math.abs(route.grade(s))).toBeLessThan(LEAST.steep);
  });
  it('has the outline that the loading screen draws', () => {
    const { x, y } = trace(MAPS[loop].outline!), n = x.length;
    if (route.open) expect(Math.hypot(x[0]! - x[n - 1]!, y[0]! - y[n - 1]!)).toBeGreaterThan(5); else expect(Math.hypot(x[0]! - x[n - 1]!, y[0]! - y[n - 1]!)).toBeLessThan(0.2);
    for (let i = 0; i < n; i++) { expect(x[i]!).toBeGreaterThan(VIEW.x + 9); expect(x[i]!).toBeLessThan(VIEW.x + VIEW.w - 9); expect(y[i]!).toBeGreaterThan(VIEW.y + 9); expect(y[i]!).toBeLessThan(VIEW.y + VIEW.h - 9); }
  });
  it('has edges, limits and names all the way round', () => {
    expect(world.roadLeft).toHaveLength(route.count);
    expect(world.roadRight).toHaveLength(route.count);
    for (const list of [world.limits!, world.streets]) { expect(list[0]![0]).toBe(0); for (let i = 1; i < list.length; i++) expect(list[i]![0]).toBeGreaterThan(list[i - 1]![0]); expect(list.at(-1)![0]).toBeLessThan(route.length); }
    for (const [, v] of world.limits!) expect(LEAST.limits).toContain(v);
  });
  it('keeps everything that stands beside it off the asphalt', () => {
    const onIsland = (q: unknown[]) => Array.isArray(q[4]) && q[4].some((k) => k === 'keep right' || k === 'pass both'); // in the middle, between the two ways
    const half = (i: number, left: boolean) => (left ? world.roadLeft : world.roadRight)[i]!, bad: string[] = [];
    const off = (e: number, n: number) => { // metres from the edge of the road, less than 0 on it
      let best = Infinity, at = 0;
      for (let i = 0; i < route.count; i++) { const d = (data.x[i]! - e) ** 2 + (data.n[i]! - n) ** 2; if (d < best) { best = d; at = i; } }
      const p = route.at(at * route.ds), left = (e - p.x) * -p.dn + (n - p.n) * p.dx > 0;
      if ((world.islands ?? []).some(([from, to]) => at * route.ds > from - 1 && at * route.ds < to + 1) && Math.sqrt(best) < 3) return 9; // on an island of stone
      return Math.sqrt(best) - half(at, left);
    };
    for (const [what, list] of [['sign', streets.signs], ['lamp', streets.lamps ?? []], ['thing', streets.things], ['pole', streets.poles.map((q) => q.p)], ['rail', (streets.barriers ?? []).flat()]] as const) for (const q of list as [number, number, ...unknown[]][]) if (!onIsland(q) && off(q[0], q[1]) < (what === 'rail' ? 0.25 : 0.35)) bad.push(`${what} ${q.join(' ')}`);
    expect(bad).toEqual([]);
  });
  // Beside Nemenčinės pl. two really run along each other, one for each side: the road along the Bezdonys loop has that place in two pieces.
  it('has no guard rail twice, once from the open map and once as somebody noted it', () => {
    const rails = (streets.rails ?? []).filter((q) => q.length > 1), bad: string[] = [];
    const gap = (p: [number, number], line: [number, number][]) => Math.min(...line.slice(1).map((b, i) => { const a = line[i]!, u = [b[0] - a[0], b[1] - a[1]] as const, t = Math.min(1, Math.max(0, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2 || 1))); return Math.hypot(a[0] + u[0] * t - p[0], a[1] + u[1] * t - p[1]); }));
    const steps = (line: [number, number][]) => line.slice(1).flatMap((b, i) => { const a = line[i]!, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); return Array.from({ length: n }, (_, k): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
    rails.forEach((a, i) => { for (const b of rails.slice(i + 1)) { const side = steps(a).filter((p) => gap(p, b) < 2.5).length; if (side > 5) bad.push(`${side * 2} m at ${a[0]},${a[1]}`); } });
    expect(bad.length, bad.join('; ')).toBe(loop.startsWith('ruda') ? 0 : 2);
  });
  it('leaves the road clear of the fences, hedges and gardens noted beside it', () => {
    const near = (e: number, n: number) => { let best = Infinity, at = 0; for (let i = 0; i < route.count; i++) { const d = (data.x[i]! - e) ** 2 + (data.n[i]! - n) ** 2; if (d < best) { best = d; at = i; } } return Math.sqrt(best) - Math.min(world.roadLeft[at]!, world.roadRight[at]!); };
    const { fences, gates, hedges, plants } = streets.front!, bad: string[] = [];
    // The railings of a narrow path stand right at its edge.
    for (const f of fences) if (f[0] === 'rail') for (const [e, n] of f[4]) if (near(e, n) < 0.1) bad.push(`railing ${e} ${n}`);
    for (const [what, points] of [['fence', fences.filter((f) => f[0] !== 'rail').flatMap((f) => f[4])], ['gate', gates.flatMap((g) => [g[3], g[4]])], ['hedge', hedges.flatMap((h) => h[3])], ['plant', plants.map((q): [number, number] => [q[0], q[1]])]] as const) for (const [e, n] of points) if (near(e, n) < 0.3) bad.push(`${what} ${e} ${n}`);
    expect(bad).toEqual([]);
    expect(fences.length).toBeGreaterThan(LEAST.fences);
  });
  it('has no fence, gate or hedge across a street that meets the ridden road', () => {
    const plans = facts<{ s: number; name: string; arms?: { line: [number, number][]; until?: number }[] }[]>('junctions.json'), { fences, gates, hedges } = streets.front!, bad: string[] = [];
    type At = readonly [number, number];
    const side = (a: At, b: At, c: At) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), meet = (a: At, b: At, c: At, d: At) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    const stands: [what: string, points: readonly At[]][] = [];
    for (const f of fences) stands.push(['fence', f[4]]); for (const g of gates) stands.push(['gate', [g[3], g[4]]]); for (const h of hedges) stands.push(['hedge', h[3]]);
    let streetsSeen = 0;
    for (const j of plans) for (const { line, until = 45 } of j.arms ?? []) {
      const i = Math.round(j.s / route.ds) % route.count, a = route.wrapIndex(i - 1), b = route.wrapIndex(i + 1), l = Math.hypot(data.x[b]! - data.x[a]!, data.n[b]! - data.n[a]!), dx = (data.x[b]! - data.x[a]!) / l, dn = (data.n[b]! - data.n[a]!) / l;
      const way = line.map(([x, y]): At => [data.x[i]! + dn * x + dx * y, data.n[i]! - dx * x + dn * y]); let gone = 0; streetsSeen++;
      for (let k = 1; k < way.length && gone < until; k++) {
        const p = way[k - 1]!, long = Math.hypot(way[k]![0] - p[0], way[k]![1] - p[1]), f = Math.min(1, (until - gone) / long), q: At = [p[0] + (way[k]![0] - p[0]) * f, p[1] + (way[k]![1] - p[1]) * f]; gone += long;
        for (const [what, points] of stands) for (let v = 1; v < points.length; v++) if (meet(p, q, points[v - 1]!, points[v]!)) bad.push(`${what} at ${points[v]} across a street of ${j.name}`);
      }
    }
    expect(bad).toEqual([]); expect(streetsSeen).toBeGreaterThan(LEAST.plans);
  });
  it('has crossroads where the zebras lead from one pavement to another', () => {
    const plans = facts<{ s: number; name: string; across?: [number, string][]; signs?: [number, number, number, number, string[]][] }[]>('junctions.json');
    expect(plans.length).toBeGreaterThan(LEAST.plans);
    for (const j of plans) for (const [y] of j.across ?? []) {
      const s = (j.s + y + route.length) % route.length;
      expect(world.crossings.some((c) => Math.abs(c - s) < 0.2), `the crossing of ${j.name}`).toBe(true);
      const i = Math.round(s / route.ds) % route.count, p = route.at(i * route.ds);
      // The kerb is lowered on both sides, so that nobody has to step down.
      const low = streets.drops!.map(([e, n]) => [(e - p.x) * p.dn - (n - p.n) * p.dx, (e - p.x) * p.dx + (n - p.n) * p.dn] as const).filter(([, along]) => Math.abs(along) < 3);
      expect(low.some(([across]) => across > 2 && across < 14), `a low kerb at ${j.name}, right`).toBe(true);
      expect(low.some(([across]) => across < -2 && across > -14), `a low kerb at ${j.name}, left`).toBe(true);
    }
    // Every plate that a plan asks for is one that can be drawn, and stands somewhere.
    const plates = new Set((streets.signs as [number, number, number, number, string[]][]).flatMap((q) => q[4]));
    for (const j of plans) for (const [, , , , keys] of j.signs ?? []) for (const k of keys) expect(plates.has(k), `${k} at ${j.name}`).toBe(true);
  });
  it('lays no paving on the road that is ridden', () => {
    const near = new Map<string, number[]>(), cell = (e: number, n: number) => `${Math.floor(e / 20)} ${Math.floor(n / 20)}`, bad: string[] = [];
    for (let i = 0; i < route.count; i++) { const k = cell(data.x[i]!, data.n[i]!), list = near.get(k); if (list) list.push(i); else near.set(k, [i]); }
    // The stones of an island in the road, and nothing else; islands.test.ts sees to it that nobody drives over them. The island of a street that joins ends 4.5 m from the line at least.
    const isle = (e: number, n: number) => (world.islands ?? []).some(([from, to, left, right]) => { for (let s = from - 0.3; s <= to + 0.3; s += 0.25) { const p = route.at(s), dx = e - p.x, dn = n - p.n, x = dx * p.dn - dn * p.dx; if (Math.abs(dx * p.dx + dn * p.dn) < 0.3 && x > left - 0.3 && x < right + 0.3) return true; } return false; });
    let pieces = 0;
    for (const { k, o, p } of streets.paved!) for (const ring of p) {
      pieces++; expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(15); expect(ring.length).toBeGreaterThanOrEqual(6); expect(ring.length % 2).toBe(0);
      for (let v = 0; v < ring.length; v += 2) {
        const e = o[0] + ring[v]! / 100, n = o[1] + ring[v + 1]! / 100;
        for (const x of [-20, 0, 20]) for (const y of [-20, 0, 20]) for (const i of near.get(cell(e + x, n + y)) ?? []) if (Math.hypot(data.x[i]! - e, data.n[i]! - n) < Math.min(world.roadLeft[i]!, world.roadRight[i]!) - 0.4) { if (k !== 3 || !isle(e, n) && Math.hypot(data.x[i]! - e, data.n[i]! - n) < 4.5) bad.push(`${e} ${n}`); break; }
      }
    }
    expect(bad).toEqual([]); expect(pieces).toBeGreaterThan(LEAST.paving);
  });
  it('has no path in the water, and no tree', () => {
    const trees = new DataView(new Uint8Array(readFileSync(file('trees.bin'))).buffer), per = world.per ?? 5, at = new Map<string, [number, number, number][]>(), key = (e: number, n: number) => `${Math.floor(e / 50)} ${Math.floor(n / 50)}`;
    const put = (e: number, n: number, kind: number) => { const k = key(e, n), all = at.get(k); if (all) all.push([e, n, kind]); else at.set(k, [[e, n, kind]]); };
    for (let k = 0; k < trees.byteLength; k += 10) if (loop === 'treniruociu') put(trees.getInt16(k, true) / per, trees.getInt16(k + 2, true) / per, 0); // the other two loops were made before the tools knew this rule
    for (const { o, p } of streets.paved ?? []) for (const ring of p) for (let i = 0; i < ring.length; i += 2) put(o[0] + ring[i]! / 100, o[1] + ring[i + 1]! / 100, 1);
    const wet: string[] = [];
    for (const { ring } of world.ponds ?? []) {
      const e = ring.map((q) => q[0]), n = ring.map((q) => q[1]), to = ring.length;
      for (let x = Math.floor(Math.min(...e) / 50); x <= Math.max(...e) / 50; x++) for (let y = Math.floor(Math.min(...n) / 50); y <= Math.max(...n) / 50; y++) for (const [te, tn, kind] of at.get(`${x} ${y}`) ?? []) {
        let odd = false, edge = Infinity;
        for (let i = 0, j = to - 1; i < to; j = i++) {
          const ax = e[j]!, ay = n[j]!, bx = e[i]! - ax, by = n[i]! - ay, t = Math.min(1, Math.max(0, ((te - ax) * bx + (tn - ay) * by) / (bx * bx + by * by || 1)));
          if ((n[i]! > tn) !== (ay > tn) && te < (bx * (tn - ay)) / by + ax) odd = !odd;
          edge = Math.min(edge, Math.hypot(ax + bx * t - te, ay + by * t - tn));
        }
        if (odd && edge > 0.5) wet.push(`${kind ? 'path' : 'tree'} at ${te.toFixed(0)}, ${tn.toFixed(0)}`);
      }
    }
    expect(wet).toEqual([]);
  });
  if (loop === 'treniruociu') it('has no lamp, pole or tree in the middle of a paved drive', () => { // but where the Bezdonys loop begins, which was looked at before
    const trees = new DataView(new Uint8Array(readFileSync(file('trees.bin'))).buffer), per = world.per ?? 5, on: string[] = [];
    const put = (what: string, e: number, n: number) => { for (const [half, a, b] of streets.front!.drives) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), de = (b[0] - a[0]) / l, dn = (b[1] - a[1]) / l, x = e - a[0], y = n - a[1], t = x * de + y * dn; if (t > 0.2 && t < l - 0.2 && Math.abs(y * de - x * dn) < half - 0.2 && !(e > 4000 && n < 730)) on.push(`${what} at ${e.toFixed(0)}, ${n.toFixed(0)}`); } };
    for (let k = 0; k < trees.byteLength; k += 10) if (trees.getUint8(k + 9)) put('tree', trees.getInt16(k, true) / per, trees.getInt16(k + 2, true) / per);
    for (const [e, n] of streets.lamps ?? []) put('lamp', e, n);
    for (const { p } of streets.poles ?? []) put('pole', p[0], p[1]);
    expect(on).toEqual([]);
  });
  it('has notes for all of it, at places that exist', () => {
    const notes = facts<Record<string, unknown[][]> & { houses: { at: [number, number]; gone?: boolean; parts?: [number[][], unknown][] }[] }>('notes.json');
    let end = 0; // every stretch begins where the one before it ends; between two that were looked at a short one may be listed as `unseen`
    for (const [from, to] of [...(notes.done as [number, number][]), ...((notes.unseen ?? []) as [number, number][]), ...LEAST.rough].sort((a, b) => a[0] - b[0])) { expect(from).toBeLessThanOrEqual(end + 1); end = Math.max(end, to); }
    for (const [from, to] of (notes.unseen ?? []) as [number, number][]) expect(to - from, `nobody looked from ${from} to ${to}`).toBeLessThan(600);
    expect(end).toBeGreaterThan(route.open?.[1] ?? route.length - 2);
    for (const key of ['fences', 'hedges', 'drives', 'trees', 'rows', 'woods', 'fields', 'verge', 'walks', 'road', 'signs', 'things']) for (const [s] of notes[key] ?? []) if (!((s as number) >= 0 && (s as number) <= route.length)) throw new Error(`${key} at ${s} m`);
    // The middle of an outline by its area, since the map leaves out corners that lie on a straight wall.
    const middle = (p: number[][]): [number, number] => { let a = 0, x = 0, y = 0; p.forEach((q, i) => { const o = p[(i + 1) % p.length]!, c = (q[0]! - p[0]![0]!) * (o[1]! - p[0]![1]!) - (o[0]! - p[0]![0]!) * (q[1]! - p[0]![1]!); a += c; x += c * (q[0]! + o[0]! + p[0]![0]!); y += c * (q[1]! + o[1]! + p[0]![1]!); }); return [x / a / 3, y / a / 3]; };
    const wings = notes.houses.filter((q) => !q.gone && q.parts).flatMap((q) => q.parts!.map(([p]) => middle(p))), built = world.buildings.map((b) => middle(b.p));
    for (const [e, n] of wings) expect(built.some((b) => Math.hypot(b[0] - e, b[1] - n) < 2), `wing of a house at ${e}, ${n}`).toBe(true);
    for (const h of notes.houses.filter((q) => !q.gone && !q.parts)) expect(world.buildings.some((b) => Math.hypot(b.p.reduce((v, q) => v + q[0], 0) / b.p.length - h.at[0], b.p.reduce((v, q) => v + q[1], 0) / b.p.length - h.at[1]) < 2), `house at ${h.at}`).toBe(true);
  });
  it('has squares that fit their pictures', () => {
    const size = (name: string) => { const b = readFileSync(file(name)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
    for (const [name, t] of [['ground.png', world.tiles!], ['land.png', world.tiles!], ['sun.png', world.tiles!], ['streets.png', (streets as unknown as { tiles: Tiles }).tiles]] as const) {
      const full = t.px + 2 * t.rim, where = places(t);
      expect(size(name), name).toEqual([t.across * full, t.down * full]);
      expect(t.at.length).toBeLessThanOrEqual(t.across * t.down);
      // The road itself lies in one of them everywhere.
      for (let s = 0; s < route.length; s += 16) { const p = route.at(s); expect(where[Math.floor((t.n1 - p.n) / t.size) * t.cols + Math.floor((p.x - t.x0) / t.size)], `${name} at ${s} m`).toBeGreaterThanOrEqual(0); }
    }
    const half = coarser((streets as unknown as { tiles: Tiles }).tiles, 2);
    expect([half.px, half.rim]).toEqual([32, 1]);
  });
  it('has files that the build can pack', () => {
    for (const [url, columns] of Object.entries(PACKED)) if (url.includes(`/${loop}/`)) { expect(existsSync(new URL(`../public${url}`, import.meta.url))).toBe(true); expect(readFileSync(new URL(`../public${url}`, import.meta.url)).length % columns.reduce((a, c) => a + c.size, 0)).toBe(0); }
  });
  it('has every single wall that was noted on a house', () => {
    let seen = 0;
    for (const b of world.buildings) for (const f of b.fact?.faces ?? []) {
      const long = b.p.map((q, i) => [q, b.p[(i + 1) % b.p.length]!] as const).filter(([q, r]) => Math.hypot((q[0] + r[0]) / 2 - f.at[0], (q[1] + r[1]) / 2 - f.at[1]) < 1.5).map(([q, r]) => Math.hypot(r[0] - q[0], r[1] - q[1]));
      expect(long.length, `wall at ${f.at}`).toBeGreaterThan(0); seen++;
      for (const [u, , w] of f.windows ?? []) { expect(u - w / 2).toBeGreaterThan(0); expect(u + w / 2).toBeLessThan(Math.max(...long)); }
    }
    expect(seen).toBeGreaterThanOrEqual(LEAST.faces);
  });
  it('has thickets where low woods were noted, and bushy trees where lone young ones were', () => {
    const notes = facts<{ woods: [from: number, to: number, side: number, off: number, kinds: Record<string, number>, tall: number, thick: number][]; trees: [s: number, side: number, off: number, kind: string, high: number, wide: number][] }>('notes.json');
    const place = (s: number, side: number, off: number) => { const i = route.wrapIndex(Math.round(s / route.ds)), j = route.wrapIndex(i + 1), o = (side * (off + (side > 0 ? world.roadLeft[i]! : world.roadRight[i]!))) / route.ds; return [data.x[i]! - (data.n[j]! - data.n[i]!) * o, data.n[i]! + (data.x[j]! - data.x[i]!) * o] as const; };
    const { hedges, plants } = streets.front!, near = (e: number, n: number, x: number, y: number, by: number) => Math.hypot(e - x, n - y) < by;
    let low = 0, lone = 0;
    for (const [s0, s1, side, off, kinds, tall, thick] of notes.woods) {
      if (tall > 8 || (kinds.pine ?? 0) + (kinds.spruce ?? 0) >= 0.5 || thick < 0.6) continue;
      const [e, n] = place((s0 + s1) / 2, side, off + 2.5); low++;
      expect(hedges.some(([kind, , , p]) => kind === 'thicket' && p.some((q) => near(e, n, q[0], q[1], 9))), `thicket at ${s0}`).toBe(true);
    }
    // In the open loop round Bezdonys they stand among the trees, as kinds 3 and 16; one noted in a wall or on paving has stepped out of it.
    const stock = new DataView(new Uint8Array(readFileSync(file('trees.bin'))).buffer), known: [number, number][] = [];
    for (let i = 0; i < stock.byteLength; i += 10) if ((stock.getUint8(i + 7) === 3 || stock.getUint8(i + 7) === 16) && stock.getUint8(i + 9) > 0) known.push([stock.getInt16(i, true) / PER, stock.getInt16(i + 2, true) / PER]);
    for (const [s, side, off, kind, high] of notes.trees) if (kind === 'spruce' && high >= 4.5 && high <= 12) {
      const [e, n] = place(s, side, off); lone++;
      expect(plants.some((p) => p[2] === 'spruce' && near(e, n, p[0], p[1], 2.5)) || loop !== 'ruda' && known.some((p) => near(e, n, p[0], p[1], 6.5)), `spruce at ${s}`).toBe(true);
    }
    expect(low).toBeGreaterThanOrEqual(LEAST.thickets); expect(lone).toBeGreaterThan(LEAST.lone);
  });
  it('keeps the trees of every square together, so that none of them is missed', () => {
    const raw = readFileSync(file('trees.bin')), trees = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), done = new Set<number>(), across = (v: number) => Math.floor((v / PER + 9216) / 64);
    let last = -1;
    for (let i = 0; i < trees.length; i += 5) { const square = across(-trees[i + 1]!) * 1000 + across(trees[i]!); if (square !== last) { expect(done.has(square), `tree ${i / 5} is away from its square`).toBe(false); done.add(square); last = square; } }
  });
  it('has deep woods behind its clearings, not just their first trees', () => {
    const trees = new DataView(new Uint8Array(readFileSync(file('trees.bin'))).buffer), squares = new Set<string>();
    const notes = facts<{ woods: [from: number, to: number, side: number, off: number, kinds: Record<string, number>, tall: number, thick: number][] }>('notes.json');
    for (let k = 0; k < trees.byteLength; k += 10) if (trees.getUint8(k + 8)) squares.add(`${Math.floor(trees.getInt16(k, true) / PER / 8)} ${Math.floor(trees.getInt16(k + 2, true) / PER / 8)}`); // those that are seen from the road, in squares of 8 m
    let seen = 0;
    for (const [s0, s1, side, d, kinds, tall] of notes.woods) if (d >= 20 && tall >= 17 && (kinds.pine ?? 0) + (kinds.spruce ?? 0) >= 0.5) {
      let full = 0, all = 0;
      for (let s = s0 + 10; s < s1 - 10; s += 10) for (const back of [4, 14]) {
        const i = route.wrapIndex(Math.round(s / route.ds)), j = route.wrapIndex(i + 1), off = (side * (d + back + (side > 0 ? world.roadLeft[i]! : world.roadRight[i]!))) / route.ds, e = data.x[i]! - (data.n[j]! - data.n[i]!) * off, n = data.n[i]! + (data.x[j]! - data.x[i]!) * off, x = Math.floor(e / 8), y = Math.floor(n / 8);
        all++; if ([-1, 0, 1].some((a) => [-1, 0, 1].some((b) => squares.has(`${x + a} ${y + b}`)))) full++;
      }
      if (!all) continue; // too short to tell
      expect(full / all, `wood at ${s0}`).toBeGreaterThan(0.85); seen++;
    }
    expect(seen).toBeGreaterThan(LEAST.deep);
  });
  it('can draw every house as it was noted', () => {
    // A kind of house that nobody can draw comes out as nothing at all.
    for (const { fact, p } of world.buildings) for (const [key, words] of Object.entries(HOUSE)) if (fact?.[key as keyof typeof HOUSE]) expect(Object.keys(words), `${key} of the house at ${p[0]}`).toContain(fact[key as keyof typeof HOUSE]);
    if (!loop.startsWith('ruda')) expect(world.buildings.filter((b) => b.fact?.extras?.includes('church')), 'the churches of Bagotoji and Kazlų Rūda').toEqual([]);
  });
  it('knows what each of its buildings is for', () => {
    for (const b of world.buildings) if (b.use && b.use !== 'agricultural') expect(byUse(b.use, 500, 1), b.use).toBeDefined();
  });
});

describe('what is ridden there', () => {
  beforeAll(() => { const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) }); });
  it('counts for the rider and for everybody, in laps of the first loop', async () => {
    const { LAP, Meter, owed, ridden, untold } = await import('../src/board/ridden'), m = new Meter();
    m.start(); m.move(12_000, 1500, true); m.keep();
    expect(ridden()).toMatchObject({ rides: 1, metres: 12_000 });
    expect([owed() * LAP, untold()].map(Math.round)).toEqual([12_000, 12_000]);
  });
});

describe('street names under the profile', () => {
  it('take a second row, and the least important ones go where that is not enough', () => {
    expect(inRows([{ from: 0, to: 50 }, { from: 40, to: 90 }, { from: 60, to: 100 }])).toEqual([0, 1, 0]);
    expect(inRows([{ from: 20, to: 70 }, { from: 0, to: 50 }, { from: 40, to: 90 }])).toEqual([1, 0, null]);
  });
});

describe('the line where a lap begins', () => {
  const news = (lap: number, seconds: number, metres: number) => lapNews(lap, seconds, metres, 5268);
  it('is announced at the start and before the end of a lap, and not in between', () => {
    expect([news(1, 2, 5), news(2, 2, 20)]).toEqual(['Lap 1 starts', 'Lap 2 starts']);
    expect([news(1, 30, 200), news(1, 400, 3000), news(1, 560, 4760)]).toEqual(['', '', '']);
    expect([news(1, 570, 4770), news(3, 600, 5205), news(3, 610, 5267)]).toEqual(['Lap 1 ends in 500 m', 'Lap 3 ends in 70 m', 'Lap 3 ends in 10 m']);
  });
  it('counts down to it for whoever is on the way to the first lap, from wherever they set off', () => {
    const to = (ahead: number) => lapNews(1, 0, 0, 5268, false, ahead);
    expect([to(100), to(41), to(2), to(640), to(4120)]).toEqual(['Lap 1 starts in 100 m', 'Lap 1 starts in 50 m', 'Lap 1 starts in 10 m', 'Lap 1 starts in 640 m', 'Lap 1 starts in 4.1 km']);
  });
  it('is some 100 m past the place where a ride starts, on a straight and level piece of every road', () => {
    for (const { id, folder, home, line } of Object.values(MAPS)) {
      const r = new Route(JSON.parse(String(readFileSync(`public${folder}route.json`))) as RouteData), far = r.wrap(line - home), a = r.at(line), b = r.at(line - 50);
      expect(far, id).toBeGreaterThan(95); expect(far, id).toBeLessThan(105); expect(line, id).toBeLessThan(r.length);
      // Seen from the saddle: in front, not round a corner.
      expect(a.dx * b.dx + a.dn * b.dn, id).toBeGreaterThan(0.98); expect(Math.abs(r.grade(line)), id).toBeLessThan(0.03);
    }
  });
  it('has two ends exactly where its road does, and none on a loop', () => {
    for (const { id, folder, line, finish } of Object.values(MAPS)) expect((JSON.parse(readFileSync(`public${folder}route.json`, 'utf8')) as RouteData).open ?? null, id).toEqual(finish === undefined ? null : [line, finish]);
  });
  it('says where a new lap begins to somebody who has turned round', () => {
    const back = (metres: number) => lapNews(1, 300, metres, 5268, true);
    expect([back(3000), back(4900), back(420), back(3)]).toEqual(['', '', 'New lap in 420 m', 'New lap in 10 m']);
  });
  it('says nothing about the end to somebody who is already past it', () => { expect(news(1, 700, 5268)).toBe(''); });
});

describe('the ground beside the road', () => {
  const small = (step: number, relief: boolean) => {
    // A straight road along a field that rises to the left, as if it were part of a loop.
    const half = 120, grid = Math.round((2 * half) / step) + 1, slope = (e: number, n: number) => 50 + n * 0.06 + Math.sin(e / 40) * 0.4, heights = new Float32Array(grid * grid);
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) heights[j * grid + i] = slope(i * step - half, half - j * step);
    const count = 101, x = Array.from({ length: count }, (_, i) => i * 2 - 100), at = (s: number) => ({ x: s - 100, n: 0, z: slope(s - 100, 0), dx: 1, dn: 0 });
    const route = { data: { x, n: x.map(() => 0) }, ds: 2, count, length: 202, at, wrap: (s: number) => s, wrapIndex: (i: number) => Math.min(count - 1, Math.max(0, i)), elevation: (s: number) => at(s).z };
    const paving = { gap: () => 9, dirtGap: () => 9 }, meta = { half, step, grid, ...(relief && { relief: { banks: [], ditches: [[60, 130, 1, 2, 1.2, 0.5]], mounds: [] } }) };
    const data = { meta, heights: new Heights(meta, heights), route, paving, heightAt: slope, roadHalfAt: () => 3.5 } as unknown as WorldData;
    return new Surface(data, new RoadIndex(data));
  };
  it('has no ledge where the strip along the road ends, however coarse the survey is', () => {
    for (const [step, relief] of [[2, false], [4, true], [6, true]] as const) {
      const g = small(step, relief);
      for (let e = -60; e <= 60; e += 3) for (const side of [1, -1]) for (let o = 8; o < 30; o += 0.1) {
        const up = Math.abs(g.at(e, side * (o + 0.1)) - g.at(e, side * o));
        if (up > 0.12) throw new Error(`${up.toFixed(2)} m up at ${e}, ${(side * o).toFixed(1)} with a point every ${step} m`);
      }
    }
  });
});
