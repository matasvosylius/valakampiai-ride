/** What a group is out for: how hard, for how long, and whether two abreast or one behind the other. Shares are of the rider's own FTP. */

export type Shape = 'pairs' | 'line';
export interface Block {
  name: string;
  /** Share of FTP the rider needs on average, turns at the front and shelter taken together. */
  share: number;
  seconds: number;
  shape: Shape;
  /** They ride away from whoever does not push, though never out of sight. */
  hard?: boolean;
}
export interface Plan { name: string; blocks: Block[] }

const MIN = 60;
const easy = (minutes: number, share = 0.55): Block => ({ name: 'Easy', share, seconds: minutes * MIN, shape: 'pairs' });
const times = (n: number, ...blocks: Block[]) => Array.from({ length: n }, () => blocks).flat();

/** One to two hours each, warming up and riding home included. Every effort is at the easier end of its training zone. The tests ride them in short, see tests/quick-plans.ts. */
export const PLANS = {
  /** 2 h */
  zone2: { name: 'Zone 2', blocks: [easy(10), { name: 'Steady', share: 0.62, seconds: 105 * MIN, shape: 'pairs' }, easy(5)] },
  /** 1 h */
  recovery: { name: 'Easy spin', blocks: [easy(60, 0.5)] },
  /** 1 h 30 */
  tempo: { name: 'Tempo', blocks: [easy(15), ...times(3, { name: 'Tempo', share: 0.79, seconds: 20 * MIN, shape: 'line' }, easy(5))] },
  /** 1 h 15 */
  sweet: { name: 'Sweet spot', blocks: [easy(15), ...times(3, { name: 'Sweet spot', share: 0.88, seconds: 15 * MIN, shape: 'line' }, easy(5))] },
  /** 1 h 10 */
  intervals: { name: '1-minute intervals', blocks: [easy(15), ...times(2, ...times(10, { name: 'Hard', share: 1.06, seconds: MIN, shape: 'line', hard: true }, easy(1, 0.5)), easy(5)), easy(5)] },
  /** 1 h 30 */
  sprints: { name: 'Sprints', blocks: [...times(14, { name: 'Steady', share: 0.58, seconds: 6 * MIN - 12, shape: 'pairs' }, { name: 'Sprint', share: 1.7, seconds: 12, shape: 'line', hard: true }), easy(6)] },
} satisfies Record<string, Plan>;

export interface Now {
  block: Block;
  /** Seconds left in this block. */
  left: number;
  /** How many hard or long blocks of this name there are, and which one it is. */
  count: number;
  number: number;
  done: boolean;
}

/** Where a plan stands after `t` seconds. */
export function planAt(plan: Plan, t: number): Now {
  let at = 0;
  for (let i = 0; i < plan.blocks.length; i++) {
    const block = plan.blocks[i]!, same = (b: Block) => b.name === block.name;
    if (t < at + block.seconds || i === plan.blocks.length - 1) return { block, left: Math.max(0, at + block.seconds - t), count: plan.blocks.filter(same).length, number: plan.blocks.slice(0, i + 1).filter(same).length, done: t >= at + block.seconds };
    at += block.seconds;
  }
  throw new Error('A plan needs at least one block.');
}
