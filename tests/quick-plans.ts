/**
 * The trainings last one to two hours, the rides in the tests a few minutes. So in the tests every training has the same parts, only shorter and
 * fewer, and a group gets to all of them. `FULL` are the real ones.
 */
import { PLANS, type Block } from '../src/ride/plans';

type Name = keyof typeof PLANS;
export const FULL = structuredClone(PLANS) as Record<Name, { name: string; blocks: Block[] }>;

/** Seconds of each part, by its place in the real training. */
const QUICK: Record<Name, [part: number, seconds: number][]> = {
  zone2: [[1, 600]],
  recovery: [[0, 480]],
  tempo: [[0, 60], [1, 210], [2, 75], [3, 210], [4, 75]],
  sweet: [[0, 60], [1, 360], [2, 90]],
  intervals: [[0, 60], ...[1, 3, 5, 7].flatMap((i): [number, number][] => [[i, 60], [i + 1, 80]])],
  sprints: [0, 2, 4, 6, 8].flatMap((i): [number, number][] => [[i, 85], [i + 1, 12]]),
};
for (const name of Object.keys(QUICK) as Name[]) Object.assign(PLANS[name], { blocks: QUICK[name].map(([part, seconds]) => ({ ...FULL[name].blocks[part]!, seconds })) });
