/**
 * Small things beside the road that the open map does not carry, noted by eye from Street View in December 2026: what
 * stands where, not what it looks like in detail. Distances are good to a few metres.
 */
import { inValakampiai } from '../maps';

export type Thing = 'big bin' | 'kiosk box' | 'lamp pole' | 'wood lamp pole' | 'grey box' | 'marker' | 'bench' | 'bin' | 'container' | 'recycling' | 'boulder' | 'flag' | 'board' | 'concrete pole' | 'wooden pole' | 'stub' | 'mirror' | 'stone' | 'for sale' | 'cabinet'
  | 'dark containers' | 'panel shelter' | 'meter' | 'black lamp' | 'two boards' | 'orange board' | 'blue board' | 'banner' | 'swings' | 'climbing frame' | 'picnic table' | 'orange post' | 'wheelie bin' | 'apples' | 'braced pole' | 'steel shelter' | 'grey shelter' | 'carving' | 'cross' | 'water tower' | 'mast' | 'concrete lamp';

/** [distance along the loop, side (+1 left), metres from the asphalt, what] */
export const SEEN: [number, 1 | -1, number, Thing][] = inValakampiai([
  // White posts with a black band.
  ...([[14, 1], [3, -1], [20, -1], [108, 1], [118, -1], [170, -1], [282, 1], [260, -1], [373, 1], [470, 1], [556, 1], [556, -1], [2195, 1], [3302, -1], [3304, 1], [3598, -1], [3708, -1], [3738, 1], [3744, 1],
    [4119.5, -1], [4143, 1], [4152, -1], [4552, -1], [4710, -1], [4754, -1], [4822, -1], [4860, 1], [4922, 1], [4921, -1], [4935, 1], [4933, -1], [5065, -1], [5070, -1], [5098, -1], [5170, 1], [5234, 1], [5244, 1], [5237, -1], [5255, -1]] as [number, 1 | -1][]).map(([s, side]) => [s, side, 1.1, 'marker'] as [number, 1 | -1, number, Thing]),
  [350, -1, 8, 'boulder'], [370, -1, 6, 'bench'],
  ...Array.from({ length: 15 }, (_, k): [number, 1 | -1, number, Thing] => [2059.5 + k * 1.75, -1, 1.5, 'stub']), 
  [2140, -1, 1.8, 'lamp pole'], [2155, -1, 3, 'concrete pole'], [2187, -1, 3, 'concrete pole'], [2186, -1, 1.6, 'container'], [2184, -1, 1.6, 'recycling'],
  // Lizdeikos g. after the bridge, where the ride starts.
  [2722.4, 1, 2.75, 'big bin'], [2779.5, -1, 2.3, 'big bin'], [2773.5, -1, 2.9, 'bench'], [2696.6, -1, 2.3, 'kiosk box'], [2805, -1, 4, 'board'],
  [3856, -1, 2, 'marker'], [3940, -1, 1.5, 'marker'], [3882, 1, 14, 'bin'],
  ...[4216, 4219.5, 4223, 4226.5, 4230, 4233.5, 4237, 4240.5, 4244].map((s) => [s, 1, 1, 'stone'] as [number, 1 | -1, number, Thing]),
  ...[4636, 4638.2, 4640.6, 4642.8, 4645.2, 4647.4].map((s, i) => [s, 1, 4 + i * 0.25, 'stone'] as [number, 1 | -1, number, Thing]),
  [4076.5, -1, 3.5, 'braced pole'], [4248, -1, 1, 'marker'], [4333, 1, 9, 'for sale'], [4338, 1, 9.5, 'cabinet'], [4341, 1, 1.5, 'marker'], [4354, 1, 1.5, 'marker'], 
], []);

/** Lamps that were seen where they stand, in place of the evenly spaced ones: [from, to, [distance, side, metres from the asphalt][]]. */
export const LAMPS_SEEN: [number, number, [number, 1 | -1, number][]] = inValakampiai([2600, 2840, [[2604, -1, 3.2], [2634, -1, 3.2], [2664, -1, 2.9], [2700, -1, 2.35], [2698, 1, 3.7], [2725.4, 1, 3.15], [2752, 1, 2.4], [2783, 1, 2.2], [2812, 1, 2.3]]], [-1, -1, []]);

/** Signs that were seen where they stand: [distance, side, metres from the asphalt, +1 facing the ride or -1 facing oncoming traffic, height, plates from the top]. */
export const SIGNS_SEEN: [number, 1 | -1, number, 1 | -1, number, string[]][] = inValakampiai([
  [2712, 1, 3.65, -1, 2.35, ['lanes']], [2691.6, 1, 3.6, -1, 3.05, ['to town', 'lanes']], [2768, 1, 1.75, -1, 2.55, ['children']],
  [2666.5, -1, 3.1, 1, 3.35, ['yield', 'crossing']], [2683.4, 1, 12.6, 1, 2.75, ['crossing']],
  [4539, -1, 1.8, 1, 2.6, ['children']], [4952, -1, 3, 1, 2.9, ['no stopping', 'both ways']], [5134, 1, 4, -1, 3, ['no stopping', 'both ways']], [5164, -1, 2.5, 1, 2.6, ['warn hump', '50 m']],
], []);

/** Waist-high railings of grey tube, as [distance, metres right of the centre line] along the loop. */
export const RAILINGS: [number, number][][] = inValakampiai([
  [[2686, -24], [2686.4, -21.5], [2687.2, -19], [2689.4, -16.6], [2692.3, -14.1], [2695, -12.6], [2698, -11.95], [2701, -11.75], [2726, -11.7], [2731, -11.5], [2738, -10.2], [2744, -9.1], [2750, -7.9]],
  [[2737, 9.35], [2702, 9.35], [2697.5, 9.9]], // the bend round the corner continues in props.ts, following the kerb
], []);

/** Where the street lamps stand on the left; elsewhere they are on the right. [from, to] */
export const LAMPS_LEFT: [number, number][] = [[2840, 4500]];
/** From here to there the lamp posts are black instead of bare steel. */
export const LAMPS_BLACK: [number, number] = [3880, 5100];

/** Pylons of the high-voltage line that crosses the loop: distance along the loop, side, metres from the asphalt. */
export const PYLONS: [number, 1 | -1, number][] = inValakampiai([[2510, 1, 40], [2739, -1, 16]], []);
