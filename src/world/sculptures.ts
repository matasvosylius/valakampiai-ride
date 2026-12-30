/**
 * Carved figures, posts, crosses and memorial stones beside the country loop. What each one is comes in words (notes.json of the loop, `sculptures`);
 * here the words are matched with the nearest of a small number of models, cut in code from descriptions, not from pictures.
 */
import { Frame, box, hex, seeded, tube, type Buf, type RGB } from './buildings';
import { cut, egg, join, lay, limb, lumps, moved, net, raised, ring, slab, tipped, trunk, twice, type Block, type Net, type Solid } from './carve';
import { mul, type V3 } from './fences';

export interface Workshop { carved: Buf; stone: Buf; metal: Buf }
export const KINDS = ['owl', 'eagle', 'bear', 'mushroom', 'figure', 'angel', 'seated', 'totem', 'post', 'shrine', 'cross', 'sun cross', 'stone', 'hollow oak', 'hat post', 'pile', 'bottle', 'desk', 'spire', 'roots', 'notice board', 'memorial'] as const;
export type Kind = (typeof KINDS)[number];
/** East, north, compass heading its face looks, the words, height in metres (0: the usual one) and colour if they were noted. */
export type Sculpture = [e: number, n: number, face: number, words: string, high: number, colour: string | null];

const TOLD: [RegExp, Kind][] = [
  [/(eagle |horned )?\bowls?\b|pel[eė]d/, 'owl'], [/eagle|hawk|falcon|raven|crow\b|stork|\bbird|erel|gandr/, 'eagle'], [/\bbear|\bwolf|\bdog\b|beaver|badger|\bboar\b|squirrel|\bfox\b|animal|\blion|mešk|lok[yi]/, 'bear'], [/mushroom|toadstool|boletus|gryb/, 'mushroom'],
  [/r[uū]pintoj|pensive|sitting|seated/, 'seated'], [/angel/, 'angel'], [/figure|\bman\b|\bmen\b|woman|girl|\bboy\b|\bmary\b|madonna|virgin|saint|\bst\.|jesus|christ|statue|soldier|monk|priest|knight|\bbust\b|person|\bking\b|farmer|witch|devil/, 'figure'],
  [/shrine|koplyt|chapel|stogastulp/, 'shrine'], [/\bcross\b|crucifix|kry[zž]/, 'cross'], [/totem|\bhead|\bface|\bidol|mask/, 'totem'], [/boulder|\bstone|memorial|granite|monument|gravestone|\brock|obelisk|stele|slab|akmuo/, 'stone'], [/post|pole|column|pillar|trunk|\blog\b|stump|carv/, 'post'],
];

/** Shapes of their own, told by what only they are said to be. */
const RARE: [RegExp, Kind][] = [[/\bman\b.*\bhalf out of\b.*\bslab\b/, 'memorial'], [/root ?(plate|stock)|blown over/, 'roots'], [/notice ?board|information board/, 'notice board'], [/reading desk|info(rmation)? post/, 'desk'], [/(stump|foot|tree|trunk)\b.*\b(spire|cut to a point)/, 'spire'], [/\b(bottle|lighthouse)\b/, 'bottle'], [/on top of each other/, 'pile'], [/hollow.*trunk|trunk.*hollow/, 'hollow oak'], [/trunk.*\b(board roof|little .{0,20}roof|small .{0,20}roof)/, 'hat post']];

/** What the words come to. The first thing they name is what it is; the rest may say more about it. */
export function meant(words: string): Kind {
  const w = words.toLowerCase().replace(/\s+/g, ' '), rare = RARE.find((q) => q[0].test(w)); if (rare) return rare[1];
  const found = TOLD.map(([r, k]) => [w.search(r), k] as const).filter((q) => q[0] >= 0).sort((a, b) => a[0] - b[0]);
  const kind = found[0]?.[1] ?? 'post', also = (k: Kind) => found.some((q) => q[1] === k), wooden = /wood|oak|carved|timber|trunk/.test(w);
  if (/sun|ray/.test(w) && kind === 'cross') return 'sun cross';
  if (kind === 'post' || (kind === 'stone' && wooden && !/stone|granite|boulder/.test(w))) {
    if (/roof|chapel|shrine/.test(w)) return 'shrine';
    for (const k of ['owl', 'eagle', 'bear', 'mushroom', 'seated', 'angel', 'totem'] as const) if (also(k)) return k;
    return also('cross') && !/column|pillar/.test(w) ? (/sun|ray/.test(w) ? 'sun cross' : 'cross') : also('figure') ? 'figure' : 'post';
  }
  if (kind === 'figure' && /wing/.test(w)) return 'angel';
  if (kind === 'figure' && /sitting|seated|pensive/.test(w)) return 'seated';
  if (kind === 'figure' && /\bunder (a|its) (little |small )?roof|niche/.test(w)) return 'shrine';
  return kind;
}

const TALL: Record<Kind, number> = { owl: 1.05, eagle: 1.5, bear: 1.2, mushroom: 0.8, figure: 2, angel: 2, seated: 1.2, totem: 2.1, post: 2.6, shrine: 3.4, cross: 3.6, 'sun cross': 4, stone: 1.2, 'hollow oak': 2.9, 'hat post': 2.2, pile: 1.85, bottle: 2.05, desk: 1.45, spire: 1.1, roots: 2, 'notice board': 2.4, memorial: 3.45 };
interface Part extends Block { cell: number }

const wave = (v: number) => 0.5 - 0.5 * Math.cos(v * Math.PI * 2);
/** Rows of feathers, each a little scallop, its tip free: how far they stand out. */
const feathers = (across: number, up: number, wide: number, long: number, deep: number) => { const row = Math.floor(up / long), u = across / wide + (row & 1) * 0.5, a = u - Math.floor(u) - 0.5, v = up / long - row - 0.55 * a * a * 2; return deep * (1 - Math.min(1, Math.abs(v < 0 ? v + 1 : v))) * (1 - 1.2 * a * a) - (Math.abs(a) > 0.45 ? deep * 0.5 : 0); };
/** Bark that is still on, or the marks of the axe. */
const rough = (deep: number, n = 11) => (x: number, y: number, z: number) => { const a = Math.atan2(z, x); return deep * (0.6 * Math.sin(a * n + lumps(x * 5, y * 2.2, z * 5) * 4) + 0.7 * lumps(x * 16, y * 5, z * 16)); };

function owl(log: RGB | null): Part[] {
  // On a sawn log without its bark and with one crack in it, or on a rough stump.
  const stump = log ? cut(0.008, raised(trunk(0, 0.33, (y) => 0.194 - (y > 0.318 ? 0.008 : 0)), rough(0.0025, 7)), limb(0.05, -0.05, 0.205, 0.062, 0.36, 0.2, 0.012, 0.007)) : raised(trunk(0, 0.33, (y) => 0.2 + 0.05 * (1 - y / 0.33) ** 2), rough(0.012)), foot = (v: number): number | RGB => (log ? mul(log, v) : v * 0.78);
  const body = raised(egg(0, 0.6, -0.01, 0.195, 0.3, 0.17), (x, y, z) => z > 0.02 && y < 0.76 ? feathers(x, y, 0.062, 0.062, 0.011) : 0), head = egg(0, 0.86, 0.01, 0.175, 0.14, 0.15);
  const wing = tipped(raised(egg(0.185, 0.58, -0.015, 0.062, 0.265, 0.135), (_, y, z) => y < 0.62 ? 0.011 * wave((z + (0.62 - y) * 0.28) / 0.052) - 0.004 : feathers(z, y, 0.06, 0.05, 0.009)), -0.06, 0.185, 0.6);
  const disc = join(0.02, ring(0.074, 0.865, 0.135, 0.069, 0.0135, 0.2, 0.05, 1), ring(0.075, 0.865, 0.148, 0.046, 0.0095, 0.2, 0.05, 1), egg(0.077, 0.865, 0.144, 0.031, 0.031, 0.024)), brow = limb(0.018, 0.905, 0.155, 0.15, 0.975, 0.085, 0.024, 0.017), ear = limb(0.125, 0.95, 0.045, 0.168, 1.045, 0.03, 0.045, 0.006);
  const face = cut(0.02, join(0.05, body, head), twice(egg(0.075, 0.862, 0.19, 0.064, 0.064, 0.048)));
  const solid = join(0.016, join(0.022, face, twice(wing), twice(ear)), twice(brow), twice(disc), limb(0, 0.845, 0.163, 0, 0.79, 0.186, 0.021, 0.006), twice(join(0.012, limb(0.055, 0.34, 0.12, 0.05, 0.315, 0.195, 0.02, 0.012), limb(0.085, 0.34, 0.12, 0.1, 0.315, 0.185, 0.02, 0.012), limb(0.03, 0.34, 0.12, 0.015, 0.315, 0.19, 0.018, 0.012))), limb(0, 0.42, -0.13, 0, 0.27, -0.2, 0.075, 0.05), stump);
  const tone = (x: number, y: number, z: number): number | RGB => { const e = Math.hypot(Math.abs(x) - 0.077, y - 0.865); return z > 0.1 && e < 0.0185 ? 0.07 : z > 0.08 && e < 0.036 ? 1.75 : z > 0.08 && e < 0.052 ? 0.72 : z > 0.08 && e < 0.08 ? 1.3 : y > 0.325 && y < 0.34 && Math.hypot(x, z) < 0.2 ? foot(1.25) : y < 0.33 ? foot(1 + 0.16 * lumps(x * 5, y * 1.5, z * 5)) : 1 + 0.12 * lumps(x * 7, y * 3, z * 7) - (Math.abs(x) > 0.17 ? 0.1 : 0); };
  return [{ solid, box: [-0.3, -0.03, -0.3, 0.3, 0.76, 0.28], cell: 0.0165, tone }, { solid: (x, y, z) => Math.max(solid(x, y, z), 0.735 - y), box: [-0.25, 0.71, -0.2, 0.25, 1.09, 0.24], cell: 0.0098, tone }];
}

function eagle(): Part[] {
  const stump = raised(trunk(0, 0.62, (y) => 0.15 + 0.06 * (1 - y / 0.62) ** 2), rough(0.012)), body = raised(tipped(egg(0, 0.93, 0, 0.13, 0.27, 0.14), 0), (x, y, z) => (z > 0 ? feathers(x, y, 0.055, 0.06, 0.009) : 0)), neck = raised(limb(0, 1.12, 0.01, 0, 1.3, 0.04, 0.1, 0.072), (x, y, z) => feathers(Math.atan2(z, x) * 0.09, y, 0.04, 0.05, 0.007)), head = egg(0, 1.35, 0.06, 0.073, 0.07, 0.095);
  const beak = join(0.012, limb(0, 1.345, 0.135, 0, 1.335, 0.185, 0.034, 0.024), limb(0, 1.335, 0.185, 0, 1.285, 0.198, 0.022, 0.004)), wing: Solid = raised(join(0.05, tipped(egg(0.24, 1.02, -0.05, 0.135, 0.3, 0.042), 0.42, 0.24, 1.02), limb(0.09, 1.12, -0.02, 0.33, 1.29, -0.05, 0.055, 0.045)), (x, y) => { const v = (x - 0.1) * 0.9 - (y - 1.2) * 0.35; return y < 1.12 ? 0.012 * wave(v / 0.05) - 0.004 : feathers(v, y, 0.05, 0.055, 0.008); });
  const tail = raised(tipped(egg(0, 0.62, -0.17, 0.12, 0.2, 0.035), 0), (x) => 0.008 * wave(x / 0.05)), claws = twice(join(0.01, limb(0.06, 0.74, 0.03, 0.065, 0.65, 0.07, 0.045, 0.03), limb(0.045, 0.64, 0.07, 0.03, 0.62, 0.15, 0.022, 0.009), limb(0.08, 0.64, 0.07, 0.09, 0.62, 0.15, 0.022, 0.009)));
  const solid = join(0.014, join(0.04, body, neck, head), twice(wing), beak, twice(limb(0.03, 1.385, 0.12, 0.07, 1.39, 0.06, 0.014, 0.01)), tail, claws, stump);
  return [{ solid, box: [-0.55, -0.03, -0.3, 0.55, 1.47, 0.26], cell: 0.0175, tone: (x, y, z) => (Math.hypot(Math.abs(x) - 0.06, y - 1.36, z - 0.11) < 0.018 ? 0.15 : y > 1.27 ? 1.35 : y < 0.6 ? 0.78 : 1 + 0.12 * lumps(x * 6, y * 3, z * 6)) }];
}

function bear(): Part[] {
  const fur = (x: number, y: number, z: number) => 0.012 * lumps(x * 26, y * 9 + lumps(x * 6, y * 6, z * 6) * 2, z * 26);
  const solid = join(0.02, raised(join(0.09, egg(0, 0.46, 0, 0.29, 0.42, 0.26), egg(0, 0.95, 0.04, 0.19, 0.175, 0.18), egg(0, 0.9, 0.2, 0.085, 0.075, 0.11), twice(limb(0.24, 0.72, 0.03, 0.26, 0.42, 0.2, 0.1, 0.075)), twice(limb(0.17, 0.14, 0.05, 0.23, 0.1, 0.34, 0.15, 0.1))), fur), twice(cut(0.01, egg(0.15, 1.1, 0.02, 0.065, 0.065, 0.036), egg(0.15, 1.1, 0.06, 0.036, 0.036, 0.03))), egg(0, 0.93, 0.31, 0.034, 0.026, 0.02), twice(egg(0.24, 0.1, 0.43, 0.07, 0.085, 0.03)), raised(trunk(0, 0.05, () => 0.4), rough(0.012)));
  return [{ solid, box: [-0.46, -0.03, -0.46, 0.46, 1.2, 0.5], cell: 0.02, tone: (x, y, z) => (z > 0.3 && y > 0.88 && Math.abs(x) < 0.04 && y < 0.97 ? 0.16 : Math.hypot(Math.abs(x) - 0.075, y - 1, z - 0.2) < 0.022 ? 0.14 : z > 0.2 && y > 0.82 && y < 0.96 ? 1.3 : 1 + 0.16 * lumps(x * 9, y * 5, z * 9)) }];
}

function mushroom(cap: RGB): Part[] {
  const one = (r: number, high: number): Solid => join(0.02, cut(0.03, egg(0, high - r * 0.72, 0, r, r * 0.72, r), egg(0, high - r * 1.18, 0, r * 0.9, r * 0.5, r * 0.9)), raised(trunk(-0.02, high - r * 0.62, (y) => r * (0.3 + 0.14 * (1 - y / high) ** 2)), rough(0.004, 7)), ring(0, high - r * 1.25, 0, r * 0.32, r * 0.035, 0, 1, 0));
  const big = one(0.37, 0.8), little = moved(one(0.19, 0.42), 0.37, 0, 0.16), pale = hex('#cdb58c'), base = raised(egg(0.08, -0.03, 0.02, 0.5, 0.09, 0.4), rough(0.012));
  return [{ solid: join(0.02, join(0.01, big, little), base), box: [-0.45, -0.05, -0.42, 0.62, 0.83, 0.45], cell: 0.021, tone: (x, y, z) => { const over = y > 0.5 ? true : Math.hypot(x - 0.37, z - 0.16) < 0.21 && y > 0.27; return over ? mul(cap, 1 + 0.18 * lumps(x * 6, y * 6, z * 6)) : y < 0.05 ? mul(pale, 0.55) : pale; } }];
}

/** Somebody standing in a long garment, hands together or a book in them. */
const WOMAN = /woman|girl|mary|madonna|virgin|mother|angel|marij|lady|witch/, CHILD = /child|baby|infant/, SOLDIER = /soldier|knight|partisan/;
function figure({ woman = false, child = false, soldier = false, book = false, wings = false, hat = false }): Part[] {
  const fold = (x: number, y: number, z: number) => { const a = Math.atan2(z, x), low = Math.max(0, 1 - y / 1.25); return 0.02 * low ** 0.7 * Math.sin(a * 11 + Math.sin(y * 3 + a * 2) * 1.6) + 0.006 * Math.sin(a * 23 + y * 7) * low; };
  const robe = raised(trunk(0.05, 1.1, (y, a) => (0.165 + 0.1 * (1 - y / 1.1) ** 1.4) * (1 - 0.2 * Math.sin(a) ** 2)), fold), chest = egg(0, 1.17, 0, 0.2, 0.27, 0.13);
  const arm = join(0.03, limb(0.19, 1.31, -0.005, 0.245, 1.05, 0.05, 0.064, 0.055), limb(0.245, 1.05, 0.05, 0.045, 1.13, 0.17, 0.055, 0.034), raised(limb(0.225, 1.03, 0.07, 0.14, 0.93, 0.12, 0.05, 0.03), (x, y) => 0.006 * Math.sin((x + y) * 90)));
  const skull = egg(0, 1.565, 0.015, 0.082, 0.112, 0.095), neck = limb(0, 1.36, 0, 0, 1.5, 0.005, 0.055, 0.045), eyes = twice(egg(0.034, 1.578, 0.112, 0.021, 0.011, 0.02));
  const features = join(0.008, limb(0, 1.585, 0.1, 0, 1.543, 0.124, 0.009, 0.015), twice(limb(0.014, 1.597, 0.104, 0.055, 1.596, 0.082, 0.008, 0.006)), twice(egg(0.034, 1.577, 0.094, 0.013, 0.008, 0.01)), limb(-0.02, 1.512, 0.1, 0.02, 1.512, 0.1, 0.007));
  const hair = woman ? cut(0.015, join(0.05, egg(0, 1.56, -0.02, 0.118, 0.15, 0.115), egg(0, 1.38, -0.04, 0.19, 0.22, 0.115)), egg(0, 1.545, 0.13, 0.076, 0.112, 0.1)) : soldier ? join(0.01, egg(0, 1.63, 0.01, 0.112, 0.075, 0.125), ring(0, 1.615, 0.01, 0.112, 0.012, 0, 1, 0.08)) : cut(0.012, egg(0, 1.58, -0.02, 0.105, 0.125, 0.11), egg(0, 1.535, 0.12, 0.075, 0.09, 0.09));
  const brim = join(0.01, egg(0, 1.625, 0.01, 0.2, 0.018, 0.21), egg(0, 1.68, 0, 0.112, 0.085, 0.12)), beard = raised(egg(0, 1.468, 0.075, 0.062, 0.095, 0.05), (x, y) => 0.006 * Math.sin(x * 160 + y * 22)), hands = child ? join(0.02, egg(0.03, 1.2, 0.17, 0.06, 0.11, 0.055), egg(0.03, 1.345, 0.175, 0.045, 0.05, 0.045)) : book ? slab(0, 1.13, 0.2, 0.085, 0.11, 0.024, 0.01) : egg(0, 1.17, 0.185, 0.03, 0.072, 0.032);
  const all = [cut(0.012, join(0.03, join(0.07, robe, chest), neck, skull), eyes), raised(hair, (x, y, z) => 0.004 * Math.sin(Math.atan2(z, x) * 26 + y * 9)), features, twice(arm), hands, twice(egg(0.075, 0.06, 0.2, 0.05, 0.035, 0.09)), ...(woman || soldier ? [] : [beard]), ...(hat ? [brim] : [])];
  if (wings) all.push(twice(raised(join(0.05, tipped(egg(0.27, 1.02, -0.15, 0.12, 0.44, 0.032), 0.2, 0.27, 1.02), limb(0.08, 1.25, -0.12, 0.3, 1.46, -0.16, 0.055, 0.05)), (x, y) => (y < 1.2 ? 0.01 * wave((x * 0.95 + y * 0.12) / 0.05) - 0.003 : feathers(x, y, 0.055, 0.06, 0.007)))));
  const foot = raised(trunk(0, 0.07, () => 0.3), rough(0.01)), wide = wings ? 0.5 : 0.36;
  const tone = (x: number, y: number, z: number) => (Math.hypot(Math.abs(x) - 0.034, y - 1.578) < 0.012 && z > 0.085 ? 0.35 : 1 + 0.1 * lumps(x * 8, y * 3, z * 8) - (y < 0.07 ? 0.25 : 0));
  // The face needs a finer net than the folds of the garment.
  const solid = join(0.014, ...all, foot);
  return [{ solid, box: [-wide, -0.03, -0.34, wide, 1.36, 0.34], cell: 0.021, tone }, { solid: (x, y, z) => Math.max(solid(x, y, z), 1.335 - y), box: [wide > 0.4 ? -0.5 : -0.27, 1.3, -0.24, wide > 0.4 ? 0.5 : 0.27, 1.76, 0.24], cell: 0.0115, tone }];
}

/** The Rūpintojėlis: sitting, his head in his hand. */
function seated(): Part[] {
  const cloth = (x: number, y: number, z: number) => 0.008 * Math.sin(Math.atan2(z, x) * 10 + y * 14);
  const solid = join(0.014, raised(join(0.06, egg(0, 0.56, -0.05, 0.17, 0.26, 0.125), limb(-0.1, 0.42, 0, -0.12, 0.46, 0.27, 0.095, 0.075), limb(0.1, 0.42, 0, 0.12, 0.44, 0.27, 0.095, 0.075), limb(-0.12, 0.46, 0.27, -0.1, 0.08, 0.26, 0.07, 0.045), limb(0.12, 0.44, 0.27, 0.1, 0.08, 0.27, 0.07, 0.045), egg(0, 0.38, 0.02, 0.2, 0.1, 0.17)), cloth),
    twice(egg(0.1, 0.05, 0.32, 0.045, 0.035, 0.085)), limb(0.17, 0.72, -0.05, 0.19, 0.52, 0.17, 0.052, 0.042), limb(0.19, 0.52, 0.17, 0.1, 0.8, 0.13, 0.04, 0.03), egg(0.08, 0.83, 0.115, 0.035, 0.04, 0.03), limb(-0.17, 0.72, -0.05, -0.2, 0.52, 0.06, 0.052, 0.042), limb(-0.2, 0.52, 0.06, -0.08, 0.5, 0.24, 0.04, 0.032), limb(0, 0.76, -0.03, 0.01, 0.87, 0.02, 0.045, 0.045),
    tipped(join(0.012, cut(0.01, egg(0, 0.94, 0.04, 0.078, 0.105, 0.09), twice(egg(0.032, 0.955, 0.13, 0.02, 0.01, 0.018))), limb(0, 0.965, 0.125, 0, 0.925, 0.148, 0.009, 0.014), egg(0, 0.86, 0.09, 0.055, 0.075, 0.045), raised(cut(0.012, egg(0, 0.95, 0.01, 0.1, 0.12, 0.1), egg(0, 0.92, 0.14, 0.072, 0.09, 0.09)), (x, y, z) => 0.005 * Math.sin(Math.atan2(z, x) * 22 + y * 30)), ring(0, 1.005, 0.03, 0.088, 0.016, 0, 1, 0.25)), 0.16, 0, 0.8), raised(slab(0, 0.17, -0.06, 0.2, 0.18, 0.17, 0.02), rough(0.008)));
  return [{ solid, box: [-0.3, -0.03, -0.28, 0.3, 1.09, 0.45], cell: 0.0155, tone: (x, y, z) => 1 + 0.12 * lumps(x * 8, y * 4, z * 8) - (y < 0.35 && z < 0.1 ? 0.2 : 0) }];
}

/** A rough trunk, still with its grooves, that ends in a bearded head under a cap. */
function totem(): Part[] {
  const R = (y: number) => 0.172 - 0.016 * (y / 1.5) + 0.03 * Math.max(0, 1 - y / 0.25) ** 2, belt = (y: number, at: number) => Math.abs(y - at) < 0.035;
  const shaft: Solid = raised(trunk(0, 1.52, (y, a) => R(y) - (belt(y, 0.52) || belt(y, 1.28) ? -0.014 : 0) - (y > 0.6 && y < 1.2 ? 0.014 * wave((a / Math.PI) * 6 + (y - 0.6) * 1.9) : 0)), rough(0.013, 9));
  const face = join(0.012, cut(0.02, raised(trunk(1.45, 2.02, (y) => 0.158 * (y > 1.88 ? Math.sqrt(Math.max(0.05, 1 - ((y - 1.88) / 0.17) ** 2)) : 1)), rough(0.004, 13)), twice(egg(0.062, 1.785, 0.158, 0.045, 0.03, 0.045)), egg(0, 1.625, 0.162, 0.05, 0.014, 0.035)),
    twice(limb(0.02, 1.825, 0.156, 0.12, 1.832, 0.105, 0.022, 0.015)), limb(0, 1.81, 0.15, 0, 1.705, 0.18, 0.017, 0.031), twice(egg(0.062, 1.782, 0.133, 0.022, 0.014, 0.014)), twice(raised(limb(0.012, 1.672, 0.168, 0.105, 1.625, 0.13, 0.023, 0.01), (x, y) => 0.004 * Math.sin(x * 150 + y * 60))), twice(egg(0.088, 1.7, 0.112, 0.036, 0.034, 0.03)),
    raised(egg(0, 1.525, 0.105, 0.112, 0.135, 0.075), (x, y) => 0.009 * Math.sin(x * 92 + Math.sin(y * 20) * 1.4)), ring(0, 1.878, 0, 0.158, 0.017, 0, 1, 0), twice(egg(0.158, 1.76, 0.01, 0.017, 0.045, 0.032)));
  const tone = (x: number, y: number, z: number) => 1 + 0.16 * lumps(x * 6, y * 2, z * 6) - (belt(y, 0.52) || belt(y, 1.28) ? 0.18 : 0) - (y > 1.88 ? 0.2 : 0) - Math.max(0, 0.25 - y) * 1.2, whole = join(0.014, shaft, face);
  return [{ solid: whole, box: [-0.24, -0.03, -0.24, 0.24, 1.41, 0.24], cell: 0.0225, tone }, { solid: (x, y, z) => Math.max(whole(x, y, z), 1.38 - y), box: [-0.21, 1.35, -0.21, 0.21, 2.08, 0.25], cell: 0.0135, tone }];
}

/** A squared post with cut bands, a sun near its top and a pointed end. */
function post(): Part[] {
  const wide = (y: number) => 0.145 - 0.012 * (y / 2.4) - (Math.abs(y - 0.62) < 0.05 || Math.abs(y - 1.5) < 0.05 ? 0.034 : 0) - (y > 2.32 ? (y - 2.32) * 0.5 : 0);
  const solid: Solid = (x, y, z) => {
    const r = wide(Math.max(0, Math.min(2.6, y))), box_ = Math.max(Math.abs(x) - r, Math.abs(z) - r), off = (Math.abs(x) + Math.abs(z)) * 0.7071 - r * 1.22; let d = Math.max(box_, off);
    if (y > 0.72 && y < 1.4) d += 0.016 * wave((Math.atan2(z, x) / Math.PI) * 4 + (y - 0.72) * 2.1);
    if (z > 0 && d > -0.05 && d < 0.05) { const u = x, v = y - 1.93, l = Math.hypot(u, v), a = Math.atan2(v, u); if (l < 0.115) d -= l < 0.034 ? 0.016 : l < 0.048 ? -0.006 : 0.014 * wave((a / Math.PI / 2) * 12); if (y > 1.62 && y < 1.76) d += 0.012 * (Math.abs(((u + 0.2) / 0.06) % 1 - 0.5) < 0.5 - (1.76 - y) / 0.28 ? 1 : 0); }
    return Math.max(d, -y, y - 2.58) * 0.85;
  };
  return [{ solid, box: [-0.2, -0.03, -0.2, 0.2, 2.63, 0.2], cell: 0.0205, tone: (x, y, z) => 1 + 0.14 * lumps(x * 7, y * 2, z * 7) - Math.max(0, 0.3 - y) * 0.8 }];
}

/** A man in a long coat, one and a half times as large as life, who comes half out of the front of a tall slab: all one stone, on a plinth of the same. Nobody's likeness. */
function memorial(): Part[] {
  const chips = (x: number, y: number, z: number) => 0.022 * lumps(x * 3.1, y * 2.3, z * 3.1) + 0.012 * lumps(x * 9, y * 9, z * 9);
  // A little narrower at the foot than at the chest; its top cut off at a slant, both corners broken.
  const block: Solid = (x, y, z) => Math.max(Math.abs(x - 0.03) - 0.56 - 0.045 * y, Math.abs(z + 0.28) - 0.3 - 0.02 * y, y - 3.38 + 0.16 * (x + 0.6), (x * 0.78 + y * 0.62) - 2.52, (-x * 0.7 + y * 0.72) - 2.74, 0.4 - y) * 0.85;
  const foot: Solid = (x, y, z) => Math.max(slab(0, 0.2, -0.1, 0.85, 0.25, 0.78, 0.02)(x, y, z), (-z - 0.88 + 0.72 * y) * 0.81);
  const folds = (x: number, y: number, z: number) => { const low = Math.max(0, Math.min(1, (2 - y) / 1.4)); return 0.024 * low * Math.sin(Math.atan2(z - 0.02, x) * 8 + Math.sin(y * 1.7) * 0.9 + 0.6) + 0.008 * lumps(x * 5, y * 3, z * 5); };
  const flat = (a: number) => 1 - 0.24 * Math.sin(a) ** 2, skirt = trunk(0.42, 2.45, (y, a) => (y > 1.75 ? 0.365 - 0.1 * ((y - 1.75) / 0.7) ** 2 : 0.365 + 0.08 * ((1.75 - y) / 1.33) ** 1.3) * flat(a), 0, 0.09);
  const chest = join(0.16, egg(0, 2.16, 0.07, 0.4, 0.5, 0.275), egg(0, 2.38, 0.05, 0.43, 0.24, 0.23), twice(limb(0.06, 2.7, 0.06, 0.38, 2.5, 0.06, 0.1, 0.135)));
  const sleeve = join(0.05, limb(0.44, 2.45, 0.07, 0.505, 1.96, 0.05, 0.135, 0.112), limb(0.505, 1.96, 0.05, 0.475, 1.52, 0.15, 0.112, 0.09)), hand = join(0.03, egg(0.468, 1.4, 0.185, 0.05, 0.095, 0.065), limb(0.45, 1.45, 0.23, 0.44, 1.36, 0.25, 0.022, 0.018));
  const wrinkled = raised(sleeve, (x, y, z) => 0.009 * Math.sin(y * 30 + x * 9 + z * 14) * Math.max(0, 1 - Math.abs(y - 1.95) / 0.35)), coat = raised(join(0.18, skirt, chest), folds);
  // Where the coat closes and is buttoned, its lapels, its collar, its pockets.
  const collar = join(0.02, twice(limb(0.1, 2.74, 0.17, 0.03, 2.52, 0.29, 0.042, 0.035)), limb(-0.1, 2.76, 0.02, 0.1, 2.76, 0.02, 0.07));
  const worn = cut(0.02, join(0.025, coat, collar, twice(limb(0.05, 2.5, 0.3, 0.02, 2.16, 0.35, 0.045, 0.02)), ...[2.05, 1.8, 1.55, 1.3].map((y) => egg(-0.045, y, 0.345, 0.024, 0.024, 0.024))), limb(0.02, 0.4, 0.45, 0.02, 2.12, 0.375, 0.017), twice(limb(0.17, 1.66, 0.36, 0.3, 1.63, 0.27, 0.016)));
  const skull = join(0.04, egg(0, 3.02, 0.13, 0.132, 0.165, 0.16), egg(0, 2.92, 0.16, 0.1, 0.13, 0.13), limb(0, 2.68, 0.06, 0, 2.86, 0.1, 0.105, 0.09), twice(egg(0.135, 2.97, 0.12, 0.02, 0.045, 0.03)));
  const face = cut(0.03, join(0.025, skull, limb(0, 2.99, 0.282, 0, 2.935, 0.306, 0.012, 0.022), limb(-0.07, 3.035, 0.262, 0.07, 3.035, 0.262, 0.018)), twice(egg(0.052, 2.992, 0.3, 0.03, 0.02, 0.03)), limb(-0.035, 2.868, 0.306, 0.035, 2.868, 0.306, 0.012));
  const hair = raised(cut(0.015, egg(0, 3.055, 0.105, 0.15, 0.16, 0.175), slab(0, 2.95, 0.33, 0.2, 0.135, 0.13, 0.03)), (x, y) => 0.005 * Math.sin(x * 90 + y * 25)), man = join(0.02, worn, twice(join(0.012, wrinkled, hand)), face, hair);
  const whole = join(0.045, raised(block, chips), man), solid = join(0.02, whole, raised(foot, (x, y, z) => chips(x, y, z) * 0.6));
  // Deep in the corners between the figure and the slab little light arrives.
  const tone = (x: number, y: number, z: number) => { const m = man(x, y, z), k = block(x, y, z); return 1.04 + 0.12 * lumps(x * 12, y * 12, z * 12) + 0.08 * lumps(x * 2, y * 2, z * 2) - 0.34 * Math.exp(-(Math.max(0, m) + Math.max(0, k)) / 0.07) - (hair(x, y, z) < 0.012 ? 0.14 : 0); };
  return [{ solid, box: [-0.95, -0.05, -0.98, 0.95, 2.78, 0.82], cell: 0.042, tone }, { solid: (x, y, z) => Math.max(whole(x, y, z), 2.74 - y), box: [-0.9, 2.7, -0.75, 0.9, 3.5, 0.5], cell: 0.026, tone }];
}

/** A boulder, or a stone cut flat in front, with lines of writing in it. */
function boulder(cutStone: boolean, crossed: boolean): Part[] {
  const block: Solid = cutStone ? raised(slab(0, 0.6, 0, 0.36, 0.6, 0.13, 0.03), (x, y, z) => (z < 0.1 || Math.abs(x) > 0.34 ? 0.014 * lumps(x * 14, y * 14, z * 14) : 0))
    : (x, y, z) => Math.max(egg(0, 0.52, 0, 0.5, 0.7, 0.33)(x, y, z) - 0.06 * lumps(x * 2.6 + 3, y * 2.6, z * 2.6) - 0.03 * lumps(x * 6, y * 6, z * 6) - 0.007 * lumps(x * 19, y * 19, z * 19), z - 0.23 + 0.012 * lumps(x * 5, y * 5, 7)) * 0.8;
  const marks = (x: number, y: number, z: number) => {
    if (z < 0.08) return 0;
    if (crossed && (Math.abs(x) < 0.018 && y > 0.76 && y < 1.02 || Math.abs(y - 0.93) < 0.018 && Math.abs(x) < 0.08)) return 1;
    for (let k = 0; k < 5; k++) { const v = 0.68 - k * 0.095, half = [0.19, 0.24, 0.16, 0.22, 0.12][k]!; if (Math.abs(y - v) < 0.024 && Math.abs(x) < half) return Math.sin(x * 170 + k * 5) + Math.sin(x * 71 + k * 9) > -0.35 ? 1 : 0; }
    return 0;
  };
  return [{ solid: block, box: cutStone ? [-0.42, -0.03, -0.2, 0.42, 1.24, 0.2] : [-0.62, -0.03, -0.45, 0.62, 1.34, 0.32], cell: 0.024, tone: (x, y, z) => 1 + 0.2 * lumps(x * 9, y * 9, z * 9) + 0.16 * lumps(x * 2, y * 2, z * 2) - (marks(x, y, z) ? 0.5 : 0) - Math.max(0, 0.18 - y) * 1.5 }];
}

/** A thick old oak that has opened into crooked limbs on one root block; on two sides a man in a hat and a long coat stands out of it. */
function hollowOak(): Part[] {
  const bark = (x: number, y: number, z: number) => 0.016 * Math.sin(Math.atan2(z, x) * 14 + lumps(x * 4, y * 1.6, z * 4) * 5) + 0.014 * lumps(x * 13, y * 4, z * 13), way = (p: [number, number, number, number][]): Solid => join(0.03, ...p.slice(1).map((q, i) => limb(p[i]![0], p[i]![1], p[i]![2], q[0], q[1], q[2], p[i]![3], q[3])));
  const wood = raised(join(0.07, egg(0, 0.1, 0, 0.47, 0.27, 0.36), egg(-0.3, 0.06, 0.14, 0.2, 0.16, 0.2), egg(0.33, 0.05, -0.08, 0.2, 0.17, 0.2), way([[-0.24, 0.2, 0, 0.17], [-0.32, 0.75, -0.02, 0.12], [-0.24, 1.3, 0.02, 0.13], [-0.2, 1.95, 0, 0.17]]), way([[0.22, 0.2, -0.02, 0.18], [0.27, 0.8, 0.02, 0.13], [0.3, 1.35, -0.02, 0.12], [0.2, 1.95, 0, 0.17]]), way([[0.02, 0.2, -0.04, 0.17], [0.05, 0.9, -0.03, 0.13], [-0.03, 1.5, 0, 0.14], [0, 1.95, 0, 0.2]])), bark);
  const man = figure({ hat: true })[0]!.solid, front = moved(man, 0, 0.42, 0.13, 0.6), back = moved((x, y, z) => man(-x, y, -z), 0, 0.42, -0.13, 0.6), solid = join(0.02, wood, front, back);
  return [{ solid, box: [-0.6, -0.05, -0.45, 0.6, 1.98, 0.45], cell: 0.0225, tone: (x, y, z) => 1 + 0.2 * lumps(x * 7, y * 3, z * 7) + (Math.abs(z) > 0.17 && y > 0.4 && Math.abs(x) < 0.17 ? 0.3 : 0) - Math.max(0, 0.25 - y) * 0.8 }];
}
/** A natural trunk with its bark off, bent a little, with deep cracks. */
function bareTrunk(high: number, r: number): Part[] {
  const solid = cut(0.008, raised(moved(trunk(0, high, (y, a) => r * (1 + 0.28 * Math.max(0, 1 - y / 0.35) ** 2 - 0.1 * (y / high)) + 0.007 * Math.sin(a * 5 + y)), 0, 0, 0), (x, y, z) => 0.006 * lumps(x * 14, y * 3, z * 14)), ...[0.9, 2.1, 3.7, 5.3].map((a, i) => limb(Math.cos(a) * r * 1.06, 0.15 + i * 0.12, Math.sin(a) * r * 1.06, Math.cos(a + 0.2) * r, high * (0.7 + 0.08 * i), Math.sin(a + 0.2) * r, 0.006, 0.014)));
  return [{ solid: (x, y, z) => solid(x - 0.05 * Math.sin((y / high) * 2.6), y, z - 0.02 * Math.sin((y / high) * 4)), box: [-r * 1.7, -0.03, -r * 1.7, r * 1.9, high + 0.03, r * 1.7], cell: 0.0175, tone: (x, y, z) => 1 + 0.22 * lumps(x * 12, y * 2, z * 12) - Math.max(0, 0.3 - y) * 0.9 }];
}
/** Three figures crouching one on the other's shoulders. */
function pile(): Part[] {
  const one: Solid = join(0.02, egg(0, 0.26, -0.01, 0.17, 0.25, 0.15), join(0.01, cut(0.01, egg(0, 0.52, 0.04, 0.115, 0.125, 0.115), twice(egg(0.044, 0.545, 0.158, 0.026, 0.018, 0.03))), limb(0, 0.55, 0.15, 0, 0.495, 0.175, 0.012, 0.021), twice(limb(0.012, 0.575, 0.145, 0.085, 0.575, 0.105, 0.014, 0.01)), limb(-0.035, 0.45, 0.14, 0.035, 0.45, 0.14, 0.011), twice(egg(0.112, 0.52, 0.03, 0.018, 0.036, 0.026))), twice(limb(0.15, 0.39, 0, 0.19, 0.22, 0.1, 0.05, 0.042)), twice(limb(0.19, 0.22, 0.1, 0.05, 0.27, 0.2, 0.04, 0.034)), twice(limb(0.09, 0.08, 0.02, 0.12, 0.25, 0.17, 0.075, 0.055)), twice(limb(0.12, 0.25, 0.17, 0.1, 0.02, 0.15, 0.052, 0.045)));
  const solid = join(0.02, one, moved(one, 0.025, 0.6, -0.01, 0.97), moved(one, -0.02, 1.18, 0, 1), raised(trunk(0, 1.5, () => 0.13), rough(0.008)));
  return [{ solid, box: [-0.28, -0.04, -0.24, 0.28, 1.87, 0.28], cell: 0.0165, tone: (x, y, z) => 1 + 0.18 * lumps(x * 8, y * 4, z * 8) }];
}
/** One log turned into something like a tall bottle: a square foot, a cushion, a neck that narrows, a small square cap. */
function bottle(): Part[] {
  const solid: Solid = (x, y, z) => {
    const r = Math.hypot(x, z), sq = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.74), a = Math.atan2(z, x), edge = Math.abs(y - 0.08) < 0.012 || Math.abs(y - 0.14) < 0.012 || Math.abs(y - 0.66) < 0.012 || Math.abs(y - 0.72) < 0.012 ? 0.014 : 0;
    const block = Math.max(sq - 0.222 + edge, -y, y - 0.79), cushion = egg(0, 0.98, 0, 0.235, 0.18, 0.235)(x, y, z) + 0.012 * wave((a / Math.PI) * 9), t = Math.max(0, Math.min(1, (y - 1.13) / 0.67)), neck = Math.max(r - (0.172 - 0.076 * t) + (Math.abs(y - 1.2) < 0.014 || Math.abs(y - 1.72) < 0.014 ? 0.014 : 0), 0.8 - y, y - 1.83), cap = Math.max(sq - 0.125 - Math.max(0, 2.03 - y) * 0.06, 1.81 - y, y - 2.05);
    return Math.min(block, cushion, neck, cap) * 0.85;
  };
  return [{ solid, box: [-0.27, -0.03, -0.27, 0.27, 2.09, 0.27], cell: 0.0175, tone: (x, y, z) => (y > 1.82 ? hex('#8f8c86', 1.2) : 1 + 0.16 * lumps(x * 7, y * 2, z * 7) - Math.max(0, 0.25 - y) * 0.9) }];
}
/** The foot of a tree cut to a point, its roots over the grass. */
function spire(): Part[] {
  const roots = [0.5, 1.9, 3.5, 5.1].map((a) => join(0.02, limb(Math.cos(a) * 0.06, 0.2, Math.sin(a) * 0.06, Math.cos(a) * 0.27, 0.06, Math.sin(a) * 0.27, 0.075, 0.05), limb(Math.cos(a) * 0.27, 0.06, Math.sin(a) * 0.27, Math.cos(a + 0.2) * 0.55, -0.01, Math.sin(a + 0.2) * 0.55, 0.05, 0.022)));
  const solid = raised(join(0.06, trunk(0, 1.1, (y, a) => Math.max(0.006, (0.15 - 0.142 * (y / 1.1) ** 1.25) * (1 + 0.13 * Math.sin(a * 5 + y * 2)))), ...roots), rough(0.007, 13));
  return [{ solid, box: [-0.6, -0.04, -0.6, 0.6, 1.13, 0.6], cell: 0.0185, tone: (x, y, z) => 1 + 0.24 * lumps(x * 9, y * 2, z * 9) - Math.max(0, 0.15 - y) * 1.4 }];
}
/** What a storm leaves: the roots of a tree with the earth still in them, standing on edge. */
function roots(): Part[] {
  const arms = Array.from({ length: 13 }, (_, k) => { const a = -0.25 + (k / 12) * 3.64, l = 0.95 + 0.42 * Math.abs(lumps(k * 1.7, 3, 1)), z = 0.12 * lumps(k * 2.3, 1, 5); return join(0.03, limb(Math.cos(a) * 0.3, 0.85 + Math.sin(a) * 0.3, 0.05, Math.cos(a + 0.1) * l * 0.75, 0.85 + Math.sin(a + 0.1) * l * 0.68, 0.16 + z, 0.13, 0.06), limb(Math.cos(a + 0.1) * l * 0.75, 0.85 + Math.sin(a + 0.1) * l * 0.68, 0.16 + z, Math.cos(a + 0.24) * l * 1.08, 0.85 + Math.sin(a + 0.24) * l * 0.94, 0.3 + z, 0.06, 0.014)); });
  const plate: Solid = (x, y, z) => egg(0, 0.8, 0, 1.12, 0.98, 0.26)(x, y, z) - 0.1 * lumps(x * 2.7, y * 2.7, z * 2.7) - 0.05 * lumps(x * 7, y * 7, z * 7) - 0.015 * lumps(x * 19, y * 19, z * 19), solid = join(0.05, plate, ...arms, raised(limb(0, 0.75, -0.1, 0.2, 0.32, -2.2, 0.27, 0.2), rough(0.012, 13)));
  return [{ solid: (x, y, z) => solid(x, y, z) * 0.8, box: [-1.45, -0.08, -2.3, 1.45, 2.02, 0.6], cell: 0.042, tone: (x, y, z) => (z < -0.45 ? hex('#7d6a58') : (plate(x, y, z) < 0.02 ? 0.86 : 1.35) * (1 + 0.25 * lumps(x * 5, y * 5, z * 5))) }];
}

/** A small Christ on the cross, arms spread, one metre from hand to hand. */
const crucified: Solid = join(0.02, egg(0, 0.02, 0, 0.1, 0.19, 0.075), twice(limb(0.08, 0.14, 0, 0.27, 0.2, 0, 0.04, 0.032)), twice(limb(0.27, 0.2, 0, 0.47, 0.27, -0.01, 0.032, 0.024)), limb(0, 0.15, 0, 0.02, 0.24, 0.03, 0.035), tipped(egg(0.025, 0.31, 0.05, 0.058, 0.078, 0.064), 0.2, 0, 0.25), raised(egg(0, -0.17, 0.01, 0.105, 0.085, 0.075), (x, y) => 0.008 * Math.sin(x * 80 + y * 60)), limb(-0.045, -0.2, 0.01, -0.035, -0.42, 0.06, 0.05, 0.038), limb(0.045, -0.2, 0.01, 0.03, -0.42, 0.06, 0.05, 0.038), limb(-0.03, -0.42, 0.06, -0.005, -0.68, 0.02, 0.038, 0.026), limb(0.03, -0.42, 0.06, 0.015, -0.68, 0.03, 0.038, 0.026));

/** One sculpture, its foot at the middle of `f`, which looks where it looks. `rough` above 1 makes it of fewer pieces. */
export function sculpture({ carved, stone, metal }: Workshop, f: Frame, words: string, high = 0, colour: string | null = null, rough = 1): Kind {
  const kind = meant(words), w = words.toLowerCase(), H = high || TALL[kind], hard = kind === 'stone' || kind === 'desk' || kind === 'memorial' || (/\b(granite|concrete|marble|bronze|plaster|cast)\b|stone (figure|cross|statue)/.test(w) && !/wood|oak|\blogs?\b|timber|trunk/.test(w)), b = hard ? stone : carved;
  // The wood carries a picture of its grain, which takes away a fifth of the light.
  const c: RGB = hex(colour ?? (kind === 'stone' ? '#8f8a82' : hard ? '#c9c5ba' : '#735741'), hard ? 1 : 1.55), rnd = seeded(Math.round(f.o[0] * 7 + f.o[2] * 3)), g = f.at(0, kind === 'memorial' ? Number(/mound ([\d.]+) m high/.exec(w)?.[1] ?? 0) - 0.02 : -0.02, 0);
  const put = (at: Frame, size: number) => shapes(kind, w, c, rough).forEach((n) => lay(b, at, n, c, size));
  if (/\b(plinth|pedestal|(stone|concrete|granite) base|block of (stone|concrete))\b/.test(w) && ['figure', 'angel', 'seated', 'eagle', 'bear'].includes(kind)) { const s = Math.min(0.45, H * 0.2); box(stone, f, -s, s, -0.3, H * 0.18, -s, s, hex('#a5a096'), 'd'); box(stone, f, -s - 0.04, s + 0.04, -0.3, 0.1, -s - 0.04, s + 0.04, hex('#979287'), 'd'); put(f.at(0, H * 0.18, 0), (H * 0.82) / NOMINAL[kind]!); return kind; }
  if (kind === 'cross' || kind === 'sun cross') { cross(kind === 'sun cross', { carved: b, stone, metal }, f, H, c, w, rough, rnd); return kind; }
  if (kind === 'shrine') { shrine({ carved: b, stone, metal }, f, H, c, w, rough); return kind; }
  if (kind === 'desk') { desk(stone, f, H, c); return kind; }
  if (kind === 'notice board') { notices(carved, stone, f, H, c, rough, rnd); return kind; }
  if (kind === 'hat post') { hatPost(carved, stone, f, H, c, w, rough); return kind; }
  if (kind === 'hollow oak') {
    const k = H / 2.9, tin = hex(/[^.]*(roof|sheet)[^.]*?(#[0-9a-f]{6})/.exec(w)?.[2] ?? '#8d3a2c'); put(g, k); gable(stone, f.at(0, 1.72 * k, 0), 0.65 * k, 0.5 * k, 0.5 * k, 0.02, tin);
    if (/chimney|folded/.test(w)) for (const s of [-1, 1]) box(stone, new Frame(f.p(0, 2.18 * k, s * 0.07 * k), f.u, [f.w[0] * -s * 0.07, 0.997, f.w[2] * -s * 0.07]), -0.175 * k, 0.175 * k, 0, 0.7 * k, -0.01, 0.01, mul(tin, 0.92)); return kind;
  }
  put(g, H / NOMINAL[kind]!);
  if (/(field |round )stones/.test(w)) for (let q = 0; q < 9; q++) { const a = q * 0.7 + rnd() * 0.3, r = 0.3 * (H / 1.15) + 0.08 + rnd() * 0.07, z = 0.45 + rnd() * 0.5; once('field stone', rough, fieldStone).forEach((n) => lay(stone, f.at(Math.cos(a) * r, 0, Math.sin(a) * r), n, hex(rnd() < 0.35 ? '#a58a80' : '#8f8d88', 0.85 + rnd() * 0.3), z)); }
  return kind;
}
const NOMINAL: Partial<Record<Kind, number>> = { owl: 1.05, eagle: 1.44, bear: 1.17, mushroom: 0.8, figure: 1.71, angel: 1.71, seated: 1.07, totem: 2.05, post: 2.58, stone: 1.2, 'hollow oak': 2.9, pile: 1.85, bottle: 2.05, spire: 1.1, roots: 1.95, memorial: 3.45 };
/** One of a kind is cut once, however many stand along the road. */
const cutBefore = new Map<string, Net[]>();
export const forgetShapes = () => cutBefore.clear();
function once(key: string, rough: number, make: () => Part[]): Net[] { const k = `${key} ${rough}`; let n = cutBefore.get(k); if (!n) cutBefore.set(k, (n = make().map((p) => net(p, p.cell * 1.3 * rough)))); return n; }
function shapes(kind: Kind, w: string, c: RGB, rough: number): Net[] {
  switch (kind) {
    case 'mushroom': return once(`mushroom ${c}`, rough, () => mushroom(c));
    case 'figure': case 'angel': { const q = { woman: WOMAN.test(w), child: CHILD.test(w), soldier: SOLDIER.test(w), book: /book|bible/.test(w), wings: kind === 'angel' }; return once(`figure ${JSON.stringify(q)}`, rough, () => figure(q)); }
    case 'stone': { const even = /granite|gravestone|obelisk|stele|slab|polished|cut|square|column/.test(w), cross = /cross/.test(w); return once(`stone ${even} ${cross}`, rough, () => boulder(even, cross)); }
    case 'owl': { const log = /\blog\b/.test(w), own = /\blog\b[^:]*?:?[^:]*?(#[0-9a-f]{6})/.exec(w)?.[1]; return once(`owl ${log} ${own}`, rough, () => owl(log ? hex(own ?? '#8a5a3c', 1.4) : null)); }
    default: return once(kind, rough, kind === 'hollow oak' ? hollowOak : kind === 'pile' ? pile : kind === 'bottle' ? bottle : kind === 'spire' ? spire : kind === 'roots' ? roots : kind === 'eagle' ? eagle : kind === 'bear' ? bear : kind === 'seated' ? seated : kind === 'totem' ? totem : kind === 'memorial' ? memorial : post);
  }
}

const fieldStone = (): Part[] => [{ solid: raised(egg(0, 0.03, 0, 0.17, 0.12, 0.14), (x, y, z) => 0.02 * lumps(x * 9, y * 9, z * 9)), box: [-0.22, -0.02, -0.2, 0.22, 0.2, 0.2], cell: 0.03 }];

/** Two slopes of boards or sheet, the ridge along u: half its length, half its width, how high, how thick. */
function gable(b: Buf, f: Frame, half: number, wide: number, rise: number, thick: number, c: RGB): void {
  const l = Math.hypot(wide, rise); for (const s of [-1, 1]) box(b, new Frame(f.p(0, rise, 0), f.u, [f.w[0] * -s * (wide / l), rise / l, f.w[2] * -s * (wide / l)]), -half, half, -l, thick * 0.5, s > 0 ? 0 : -thick, s > 0 ? thick : 0, c);
}
/** A post of rusty steel, its top bent over into a desk to read from. */
function desk(b: Buf, f: Frame, H: number, c: RGB): void {
  const h = H * 0.79, a = 0.7, g = new Frame(f.p(0, h, 0.05), f.u, [f.w[0] * Math.sin(a), Math.cos(a), f.w[2] * Math.sin(a)]);
  for (let k = 0; k < 5; k++) box(b, f, -0.15, 0.15, k ? (h * k) / 5 : -0.2, (h * (k + 1)) / 5, -0.06, 0.06, mul(c, [0.8, 1.05, 0.92, 1.1, 0.96][k]!), k ? 'd' : ''); box(b, g, -0.15, 0.15, -0.06, 0.35, -0.11, 0.01, mul(c, 1.08)); box(b, g, -0.13, 0.13, 0.01, 0.33, 0.01, 0.014, mul(c, 1.9), 'b');
  for (let k = 0; k < 5; k++) box(b, g, -0.1, [0.09, 0.05, 0.08, 0.02, 0.07][k]!, 0.27 - k * 0.05, 0.285 - k * 0.05, 0.014, 0.016, mul(c, 0.6), 'b');
}
/** A trunk under a little roof of boards, or with an open box like a bird house on it. */
function hatPost(b: Buf, plain: Buf, f: Frame, H: number, c: RGB, w: string, coarse: number): void {
  const house = /bird house|shrine|box|panel/.test(w), h = H - (house ? 0.52 : 0.3), roof = mul(c, 0.8); once(`bare trunk ${h.toFixed(1)}`, coarse, () => bareTrunk(h, 0.135)).forEach((n) => lay(b, f, n, c));
  if (!house) return gable(b, new Frame(f.p(0, h - 0.03, 0), f.w.map((v) => -v) as V3, f.v), 0.2, 0.27, 0.27, 0.025, roof);
  const g = f.at(0, h, 0), red = hex(/red[^.]*?(#[0-9a-f]{6})/.exec(w)?.[1] ?? '#a8402e'); box(b, g, -0.2, 0.2, -0.02, 0.03, -0.17, 0.2, c); box(b, g, -0.18, 0.18, 0.03, 0.3, -0.16, -0.13, c); box(plain, g, -0.14, 0.14, 0.04, 0.29, -0.13, -0.12, red, 'b'); for (const u of [-0.17, 0.17]) { box(b, g, u - 0.015, u + 0.015, 0.03, 0.3, -0.13, 0.02, c); box(b, g, u - 0.015, u + 0.015, 0.03, 0.3, 0.15, 0.18, c); } for (let k = 0; k < 6; k++) box(b, g, -0.14 + k * 0.05, -0.12 + k * 0.05, 0.03, 0.1, 0.165, 0.18, c); box(b, g, -0.17, 0.17, 0.1, 0.115, 0.16, 0.185, c);
  gable(b, new Frame(g.p(0, 0.26, 0.02), f.w.map((v) => -v) as V3, f.v), 0.24, 0.28, 0.27, 0.022, roof);
}
/** Papers behind glass between two crooked trunks, a carved pair of wings over them. */
function notices(b: Buf, plain: Buf, f: Frame, H: number, c: RGB, coarse: number, rnd: () => number): void {
  const k = H / 2.4, post = once('crooked trunk', coarse, () => { const n = raised(join(0.05, limb(0, 0, 0, 0.05, 0.8, 0.02, 0.135, 0.105), limb(0.05, 0.8, 0.02, -0.03, 1.5, 0, 0.105, 0.1), limb(-0.03, 1.5, 0, 0.02, 2.02, 0, 0.1, 0.09), egg(0.11, 0.65, 0.05, 0.05, 0.045, 0.05), egg(-0.1, 1.25, 0.04, 0.045, 0.05, 0.05)), (x, y, z) => 0.007 * lumps(x * 14, y * 3, z * 14)); return [{ solid: n, box: [-0.2, -0.04, -0.2, 0.22, 2.12, 0.2], cell: 0.0185, tone: (x, y, z) => 1 + 0.2 * lumps(x * 9, y * 2, z * 9) - Math.max(0, 0.25 - y) }]; });
  for (const s of [-1, 1]) post.forEach((n) => lay(b, new Frame(f.p(s * 0.65 * k, -0.02, 0), f.u, f.v), n, mul(c, s > 0 ? 1 : 0.92), k));
  box(plain, f, -0.56 * k, 0.56 * k, 0.72 * k, 1.68 * k, -0.05, 0.03, hex('#dedcd4')); for (let q = 0; q < 14; q++) { const u = (-0.5 + (q % 5) * 0.2 + rnd() * 0.02) * k, v = (0.8 + Math.floor(q / 5) * 0.29 + rnd() * 0.04) * k; box(plain, f, u, u + 0.17 * k, v, v + 0.235 * k, 0.03, 0.034, hex(['#f3f2ec', '#eeeade', '#e8d9a8', '#cfdcea', '#f0f0f0'][Math.floor(rnd() * 5)]!), 'b'); for (let m = 0; m < 4; m++) box(plain, f, u + 0.02 * k, u + (0.08 + rnd() * 0.07) * k, v + (0.04 + m * 0.045) * k, v + (0.052 + m * 0.045) * k, 0.034, 0.036, hex('#6d6a66'), 'b'); }
  // Waves below, an arch above, wings over all.
  const carve = (y0: (u: number) => number, y1: (u: number) => number, half: number, z0: number, z1: number, t: RGB) => { const n = 18; for (let q = 0; q < n; q++) { const a = -half + (q / n) * 2 * half, e = -half + ((q + 1) / n) * 2 * half, p = (u: number, v: number, z: number) => f.p(u * k, v * k, z * k); b.poly([p(a, y0(a), z1), p(e, y0(e), z1), p(e, y1(e), z1), p(a, y1(a), z1)], f.w, [[a, y0(a)], [e, y0(e)], [e, y1(e)], [a, y1(a)]], t); b.poly([p(e, y0(e), z0), p(a, y0(a), z0), p(a, y1(a), z0), p(e, y1(e), z0)], [-f.w[0], 0, -f.w[2]], [[a, 0], [e, 0], [e, 0.2], [a, 0.2]], mul(t, 0.9)); b.poly([p(a, y1(a), z1), p(e, y1(e), z1), p(e, y1(e), z0), p(a, y1(a), z0)], [0, 1, 0], [[a, 0], [e, 0], [e, 0.1], [a, 0.1]], mul(t, 1.1)); b.poly([p(e, y0(e), z1), p(a, y0(a), z1), p(a, y0(a), z0), p(e, y0(e), z0)], [0, -1, 0], [[a, 0], [e, 0], [e, 0.1], [a, 0.1]], mul(t, 0.6)); } };
  carve((u) => 0.6 + 0.035 * Math.sin(u * 15), () => 0.74, 0.62, -0.06, 0.08, c); carve((u) => 1.6 + 0.09 * (1 - (u / 0.6) ** 2), () => 1.8, 0.6, -0.06, 0.07, c); carve((u) => 1.86 + 0.02 * Math.abs(u), (u) => 2.02 + 0.2 * Math.cos(Math.min(1, Math.abs(u) / 0.92) * 1.5) + 0.05 * Math.sin(Math.abs(u) * 11), 0.92, -0.09, 0.1, mul(c, 0.92));
  once('knob', coarse, () => [{ solid: egg(0, 0, 0, 0.1, 0.1, 0.1), box: [-0.12, -0.12, -0.12, 0.12, 0.12, 0.12], cell: 0.022 }]).forEach((n) => lay(b, f.at(0, 2.29 * k, 0), n, c, k));
}

/** A beam whose long edges are taken off, along one of the axes of `f`. */
function beam(b: Buf, f: Frame, along: 'u' | 'v', a: number, e: number, mid: number, half: number, deep: number, c: RGB): void {
  const k = Math.min(half, deep) * 0.3, g = along === 'v' ? f : new Frame(f.o, [-f.v[0], -f.v[1], -f.v[2]], f.u), m = along === 'v' ? mid : -mid, out: [number, number][] = [[-half + k, deep], [half - k, deep], [half, deep - k], [half, -deep + k], [half - k, -deep], [-half + k, -deep], [-half, -deep + k], [-half, deep - k]];
  out.forEach(([x, z], i) => { const [x2, z2] = out[(i + 1) % 8]!, l = Math.hypot(x2 - x, z2 - z), nx = -(z2 - z) / l, nz = (x2 - x) / l, t = i % 2 ? 1.12 : 1; b.poly([g.p(m + x, a, z), g.p(m + x2, a, z2), g.p(m + x2, e, z2), g.p(m + x, e, z)], [g.u[0] * nx + g.w[0] * nz, g.u[1] * nx + g.w[1] * nz, g.u[2] * nx + g.w[2] * nz], [[i * 0.17, a], [i * 0.17 + l, a], [i * 0.17 + l, e], [i * 0.17, e]], mul(c, t)); });
  for (const [v, s] of [[a, -1], [e, 1]] as const) { const pts = out.map(([x, z]) => g.p(m + x, v, z)); b.poly(s < 0 ? pts.reverse() : pts, [g.v[0] * s, g.v[1] * s, g.v[2] * s], out.map(([x, z]): [number, number] => [x, z]), mul(c, 0.85)); }
}

function cross(sun: boolean, { carved, stone, metal }: Workshop, f: Frame, H: number, c: RGB, w: string, coarse: number, rnd: () => number): void {
  const pale = /(white|metal|alumini\w+|plaster) (figure|christ|jesus|body)/.test(w), t = Math.min(0.16, 0.035 + H * 0.024), at = H * (sun ? 0.74 : 0.72), arm = H > 4.6 ? H * 0.135 : H * (H > 2.5 ? 0.2 : 0.24), teeth = /saw|jagged|tooth|teeth|notched/.test(w), iron = /iron|metal|steel/.test(w) && !/wood|oak/.test(w), b = iron ? metal : carved, d = t * (iron ? 0.35 : 0.8);
  if (/stone|concrete|boulder|base|plinth/.test(w)) box(stone, f, -t * 3, t * 3, -0.3, H * 0.06, -t * 2.6, t * 2.6, hex('#9b968b'), 'd');
  beam(b, f, 'v', -0.4, H, 0, t, d, c); beam(b, f, 'u', -arm, arm, at, t * 0.92, d * 0.94, mul(c, 1.05));
  if (teeth) { // little points all along both edges
    const tooth = (g: Frame, y: number, s: number) => { const h = 0.05, o = 0.045, p = (x: number, v: number, z: number) => g.p(s * x, v, z); for (const z of [d * 0.8, -d * 0.8]) { const q = [p(t, y, z), p(t + o, y + h, z), p(t, y + h * 1.15, z)]; b.poly((z > 0) === (s > 0) ? q : q.reverse(), [g.w[0] * Math.sign(z), g.w[1] * Math.sign(z), g.w[2] * Math.sign(z)], [[0, 0], [o, h], [0, h]], mul(c, 1.05)); } const q = [p(t, y, d * 0.8), p(t, y, -d * 0.8), p(t + o, y + h, -d * 0.8), p(t + o, y + h, d * 0.8)]; b.poly(s > 0 ? q : q.reverse(), [g.u[0] * s * 0.7 - g.v[0] * 0.7, g.u[1] * s * 0.7 - g.v[1] * 0.7, g.u[2] * s * 0.7 - g.v[2] * 0.7], [[0, 0], [d, 0], [d, h], [0, h]], mul(c, 0.7)); const e = [p(t + o, y + h, d * 0.8), p(t + o, y + h, -d * 0.8), p(t, y + h * 1.15, -d * 0.8), p(t, y + h * 1.15, d * 0.8)]; b.poly(s > 0 ? e : e.reverse(), g.v, [[0, 0], [d, 0], [d, h], [0, h]], mul(c, 1.1)); };
    for (const s of [-1, 1]) { for (let y = H * 0.06; y < H - 0.12; y += 0.07) if (Math.abs(y - at) > t * 1.5) tooth(f, y, s); for (const g of [new Frame(f.p(0, at, 0), [-f.v[0], -f.v[1], -f.v[2]], f.u), new Frame(f.p(0, at, 0), f.v, [-f.u[0], -f.u[1], -f.u[2]])]) for (let y = t * 1.3; y < arm - 0.06; y += 0.07) tooth(g, y, s); }
  }
  if (/small (upright |plain )*cross/.test(w)) for (const [u, v] of [[0, H], [-arm + t * 0.6, at + t], [arm - t * 0.6, at + t]] as const) { const m = u ? 0.2 : 0.42; if (!u) box(b, f, -t * 1.15, t * 1.15, v, v + 0.05, -d * 1.2, d * 1.2, mul(c, 0.8)); beam(b, f.at(u, v, 0), 'v', 0, m, 0, 0.022, 0.018, c); beam(b, f.at(u, v, 0), 'u', -m * 0.28, m * 0.28, m * 0.66, 0.02, 0.016, c); }
  if (/plate/.test(w)) { box(stone, f, -t * 0.85, t * 0.85, 0.75, 1.05, d, d + 0.012, hex('#34322f'), 'b'); for (let k = 0; k < 5; k++) box(stone, f, -t * 0.65, t * (0.2 + 0.1 * ((k * 3) % 5)), 0.99 - k * 0.045, 1.005 - k * 0.045, d + 0.012, d + 0.014, hex('#b9b4a6'), 'b'); }
  if (/picket|fence/.test(w)) { const s = 0.7; for (let k = 0; k < 4; k++) { const g = new Frame(f.o, [f.u[0] * [1, 0, -1, 0][k]! + f.w[0] * [0, 1, 0, -1][k]!, 0, f.u[2] * [1, 0, -1, 0][k]! + f.w[2] * [0, 1, 0, -1][k]!], [0, 1, 0]); for (const v of [0.12, 0.32]) box(carved, g, -s, s, v, v + 0.03, s - 0.02, s, mul(c, 0.9)); for (let q = 0; q < 12; q++) { const u = -s + ((q + 0.5) / 12) * 2 * s; box(carved, g, u - 0.022, u + 0.022, -0.05, 0.43, s, s + 0.018, mul(c, 0.95 + rnd() * 0.2), 't'); carved.poly([g.p(u - 0.022, 0.43, s + 0.018), g.p(u + 0.022, 0.43, s + 0.018), g.p(u, 0.48, s + 0.018)], g.w, [[0, 0], [0.04, 0], [0.02, 0.05]], c); } } }
  // The three ends are cut wider, in steps.
  if (!iron && !teeth) for (const [g, l] of [[f.at(0, at, 0), H - at], [new Frame(f.p(0, at, 0), [-f.v[0], -f.v[1], -f.v[2]], f.u), arm], [new Frame(f.p(0, at, 0), f.v, [-f.u[0], -f.u[1], -f.u[2]]), arm]] as const) { beam(b, g, 'v', l - t * 1.5, l - t * 0.7, 0, t * 1.4, d * 1.02, mul(c, 0.94)); beam(b, g, 'v', l - t * 3.1, l - t * 2.5, 0, t * 1.2, d * 1.01, mul(c, 0.9)); }
  const middle = f.at(0, at, 0);
  if (sun) for (let k = 0; k < 28; k++) {
    // Rays between the arms, long and short by turns, wavy or straight.
    const a = ((k + 0.5) / 28) * Math.PI * 2; if (Math.min(...[0, 1, 2, 3, 4].map((q) => Math.abs(a - (q * Math.PI) / 2))) < 0.16) continue;
    const l = arm * (k % 2 ? 0.92 : 0.68), g = new Frame(middle.o, [f.u[0] * Math.sin(a) - f.v[0] * Math.cos(a), f.u[1] * Math.sin(a) - f.v[1] * Math.cos(a), f.u[2] * Math.sin(a) - f.v[2] * Math.cos(a)], [f.u[0] * Math.cos(a) + f.v[0] * Math.sin(a), f.u[1] * Math.cos(a) + f.v[1] * Math.sin(a), f.u[2] * Math.cos(a) + f.v[2] * Math.sin(a)]), r = t * 0.3, z = d * 0.5, q = (u: number, v: number, z_: number) => g.p(u, v, z_), s = mul(c, 1.05 + rnd() * 0.1);
    for (const [n, zz] of [[1, z], [-1, -z]] as const) { const p = [q(-r, t, zz), q(r, t, zz), q(r * 1.3, l * 0.8, zz), q(0, l, zz * 0.6), q(-r * 1.3, l * 0.8, zz)]; b.poly(n > 0 ? p : p.reverse(), [f.w[0] * n, f.w[1] * n, f.w[2] * n], [[0, 0], [r, 0], [r, l * 0.8], [0, l], [0, l * 0.8]], n > 0 ? s : s); }
    for (const n of [-1, 1]) { const p = [q(n * r, t, z), q(n * r, t, -z), q(n * r * 1.3, l * 0.8, -z), q(n * r * 1.3, l * 0.8, z)]; b.poly(n > 0 ? p : p.reverse(), [g.u[0] * n, g.u[1] * n, g.u[2] * n], [[0, 0], [z, 0], [z, l], [0, l]], mul(s, 0.8)); const e = [q(n * r * 1.3, l * 0.8, z), q(n * r * 1.3, l * 0.8, -z), q(0, l, -z * 0.6), q(0, l, z * 0.6)]; b.poly(n > 0 ? e : e.reverse(), [(g.u[0] * n + g.v[0]) * 0.7, (g.u[1] * n + g.v[1]) * 0.7, (g.u[2] * n + g.v[2]) * 0.7], [[0, 0], [z, 0], [z, r], [0, r]], mul(s, 0.9)); }
  }
  if (sun && !teeth) for (const z of [d + 0.012, -d - 0.012]) { const N = 24; for (let k = 0; k < N; k++) { const p = (q: number): V3 => middle.p(Math.cos((q / N) * 6.2832) * arm * 0.4, Math.sin((q / N) * 6.2832) * arm * 0.4, z); tube(b, [p(k), p(k + 1)], t * 0.2, 5, mul(c, 0.95)); } }
  if (H > 1.7 && !/^(a )?(tall |small )?(plain|simple|bare)|without (a )?figure/.test(w)) once('christ', coarse, () => [{ solid: crucified, box: [-0.52, -0.74, -0.12, 0.52, 0.42, 0.15], cell: 0.018, tone: (_, y) => 1 + 0.1 * Math.sin(y * 9) }]).forEach((n) => lay(pale ? stone : carved, middle.at(0, -arm * 0.18, d + 0.03), n, pale ? hex('#cfcdc6') : mul(c, 1.35), arm * 1.25));
}

/** The roofed post of Lithuanian roadsides: a carved shaft, a little open chapel with somebody in it, a roof in two steps and an iron sun on top. */
function shrine({ carved, stone, metal }: Workshop, f: Frame, H: number, c: RGB, w: string, coarse: number): void {
  const k = H / 3.4, at = (v: number) => v * k, roof = mul(c, 0.62), iron = hex('#26272a');
  if (/stone|concrete|boulder/.test(w)) for (let q = 0; q < 7; q++) { const a = q * 0.9; once('field stone', coarse, fieldStone).forEach((n) => lay(stone, f.at(Math.cos(a) * 0.3 * k, 0, Math.sin(a) * 0.3 * k), n, hex('#8f8a80'))); }
  const shaft: Solid = (x, y, z) => { const r = 0.125 + (y < 0.35 ? 0.03 : 0) - (Math.abs(y - 0.42) < 0.05 || Math.abs(y - 1.62) < 0.05 ? 0.03 : 0) - (y > 0.5 && y < 1.55 ? 0.014 * wave((Math.atan2(z, x) / Math.PI) * 5 + (y - 0.5) * 1.8) : 0); return Math.max(Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.76) - r, y - 1.8, -y - 0.02) * 0.85; };
  once('shaft', coarse, () => [{ solid: shaft, box: [-0.2, -0.04, -0.2, 0.2, 1.84, 0.2], cell: 0.02, tone: (x, y, z) => 1 + 0.12 * lumps(x * 6, y * 2, z * 6) - Math.max(0, 0.3 - y) * 0.7 }]).forEach((n) => lay(carved, f, n, c, k));
  const g = f.at(0, at(1.78), 0), W = 0.3 * k, D = 0.26 * k, wall = 0.62 * k;
  for (const [s, v] of [[0.62, 0], [0.85, 0.05], [1.12, 0.1]] as const) box(carved, g, -W * s, W * s, at(v), at(v + 0.055), -D * s, D * s, mul(c, 0.9 + v));
  for (const u of [-1, 1]) for (const z of [-1, 1]) tube(carved, [0, 0.06, 0.1, 0.3, 0.5, 0.56, 0.62].map((v) => g.p(u * W * 0.86, at(0.155 + v), z * D * 0.86)), [0.034, 0.034, 0.018, 0.029, 0.018, 0.034, 0.034].map(at), 7, mul(c, 1.1));
  box(carved, g, -W * 0.9, W * 0.9, at(0.155), at(0.155) + wall, -D * 0.95, -D * 0.86, mul(c, 0.7));
  // Its edges are cut like lace.
  const tier = (v: number, w2: number, d2: number, rise: number) => {
    for (const z of [1, -1]) { const p = [g.p(-w2 * z * 0.86, v + at(0.01), z * d2 * 0.88), g.p(w2 * z * 0.86, v + at(0.01), z * d2 * 0.88), g.p(0, v + rise * 0.88, z * d2 * 0.88)]; carved.poly(p, [f.w[0] * z, 0, f.w[2] * z], [[0, 0], [w2 * 2, 0], [w2, rise]], mul(c, 0.92)); }
    for (const s of [-1, 1]) {
      box(carved, g, s < 0 ? -w2 - at(0.01) : w2 - at(0.01), s < 0 ? -w2 + at(0.01) : w2 + at(0.01), v - at(0.035), v + at(0.03), -d2, d2, mul(c, 0.95));
      const l = Math.hypot(w2, rise), up: V3 = [f.u[0] * s * (rise / l) + f.v[0] * (w2 / l), f.v[1] * (w2 / l), f.u[2] * s * (rise / l) + f.v[2] * (w2 / l)], rows = 5;
      for (let r = 0; r < rows; r++) { const a = r / rows, b2 = (r + 1.12) / rows, y = (q: number) => v + rise * (1 - q), q = [g.p(s * w2 * a, y(a) + at(0.004), -d2), g.p(s * w2 * a, y(a) + at(0.004), d2), g.p(s * w2 * b2, y(b2) + at(0.024), d2), g.p(s * w2 * b2, y(b2) + at(0.024), -d2)], t = mul(roof, 0.88 + ((r * 7) % 3) * 0.1); carved.poly(s > 0 ? [q[1]!, q[2]!, q[3]!, q[0]!] : [q[0]!, q[3]!, q[2]!, q[1]!], up, [[0, 0], [0, l / rows], [d2 * 2, l / rows], [d2 * 2, 0]], t); const e = [q[2]!, q[3]!].map((p): V3 => [p[0], p[1] - at(0.03), p[2]]), step = [e[0]!, e[1]!, q[3]!, q[2]!]; carved.poly(s > 0 ? step : step.reverse(), [f.u[0] * s, 0, f.u[2] * s], [[0, 0], [d2 * 2, 0], [d2 * 2, 0.03], [0, 0.03]], mul(t, 0.8)); }
      const low = [g.p(0, v + rise - at(0.03), -d2), g.p(0, v + rise - at(0.03), d2), g.p(s * w2, v - at(0.03), d2), g.p(s * w2, v - at(0.03), -d2)]; carved.poly(s < 0 ? low : low.reverse(), [-up[0], -up[1], -up[2]], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(c, 0.55));
      for (const z of [d2, -d2]) { const p = [g.p(0, v + rise - at(0.035), z), g.p(s * w2, v - at(0.035), z), g.p(s * w2, v + at(0.03), z), g.p(0, v + rise + at(0.03), z)]; carved.poly((z > 0) === (s > 0) ? p : p.reverse(), z > 0 ? f.w : [-f.w[0], 0, -f.w[2]], [[0, 0], [l, 0], [l, 0.07], [0, 0.07]], mul(c, 1.05)); }
      const n = 6; for (let q = 0; q < n; q++) { const a = (q + 0.5) / n; for (const z of [d2, -d2]) { const o = g.p(s * w2 * a, v + rise * (1 - a), z), h = at(0.055); carved.poly(z > 0 ? [[-0.04, 0], [0, -1], [0.04, 0]].map(([x, y]) => [o[0] + f.u[0] * x! * k, o[1] + y! * h + 0.01, o[2] + f.u[2] * x! * k] as V3) : [[0.04, 0], [0, -1], [-0.04, 0]].map(([x, y]) => [o[0] + f.u[0] * x! * k, o[1] + y! * h + 0.01, o[2] + f.u[2] * x! * k] as V3), z > 0 ? f.w : [-f.w[0], 0, -f.w[2]], [[0, 0], [0.04, 0.05], [0.08, 0]], mul(c, 1.1)); } }
    }
  };
  tier(at(0.78), W * 1.55, D * 1.5, at(0.34)); box(carved, g, -W * 0.45, W * 0.45, at(0.95), at(1.24), -D * 0.45, D * 0.45, c); tier(at(1.2), W * 0.85, D * 0.95, at(0.24));
  // Small in there, so of a coarse net.
  const standing = /mary|madonna|virgin|saint|figure|marij/.test(w) && !/r[uū]pint|pensive|sitting|christ|jesus/.test(w);
  for (const n of standing ? shapes('figure', w, c, coarse * 1.9) : shapes('seated', w, c, coarse * 1.7)) lay(carved, g.at(0, at(0.155), -D * 0.1), n, mul(c, 1.35), (0.5 * k) / (standing ? 1.71 : 1.07));
  const top = at(1.42); tube(metal, [g.p(0, top - 0.05, 0), g.p(0, top + at(0.34), 0)], 0.012 * k, 6, iron); tube(metal, [g.p(-0.11 * k, top + at(0.17), 0), g.p(0.11 * k, top + at(0.17), 0)], 0.011 * k, 6, iron);
  for (let q = 0; q < 12; q++) { const a = (q / 12) * 6.2832, b2 = ((q + 1) / 12) * 6.2832, p = (r: number, h: number) => g.p(Math.cos(h) * r * k, top + at(0.17) + Math.sin(h) * r * k, 0); tube(metal, [p(0.062, a), p(0.062, b2)], 0.008 * k, 5, iron); tube(metal, [p(0.062, a + 0.26), p(0.1, a + 0.26)], [0.007 * k, 0.003 * k], 4, iron); }
}

/** For the tests and the page that shows them all. */
export const EXAMPLES: Record<Kind, string> = { memorial: 'a man in a long coat, half out of the front of a tall slab of brown granite, on a low plinth', owl: 'wooden owl on a stump, big round eyes, ears up', eagle: 'eagle with half open wings on a stump', bear: 'wooden bear sitting', mushroom: 'two carved mushrooms', figure: 'standing figure of a robed man with a beard', angel: 'angel with folded wings', seated: 'Rūpintojėlis, sitting with his head in his hand', totem: 'rough round trunk with a carved head', post: 'carved oak post', shrine: 'roofed post shrine with a figure of Mary', cross: 'plain wooden cross', 'sun cross': 'wooden cross with sun rays', stone: 'memorial stone with writing',
  'hollow oak': 'a thick hollow oak trunk, opened out into crooked limbs, a man carved on it. On top a small gable roof of two brick-red metal sheets; on its ridge a folded piece like a slim chimney', 'hat post': 'a straight natural oak trunk with a small two-sided board roof on top like a pointed hat', pile: 'a dark crooked trunk carved into three figures sitting on top of each other', bottle: 'a carved wooden pillar shaped like a big bottle', desk: 'info post of rusty weathering steel, its top bent into a sloping reading desk', spire: 'a grey stump cut to a spire, with spreading roots', roots: 'root plate of a tree blown over by the wind', 'notice board': 'the village notice board, carved out of whole logs' };
