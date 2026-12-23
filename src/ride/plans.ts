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

const easy = (seconds: number, share = 0.55): Block => ({ name: 'Easy', share, seconds, shape: 'pairs' });
const times = (n: number, ...blocks: Block[]) => Array.from({ length: n }, () => blocks).flat();

export const PLANS = {
  zone2: { name: 'Zone 2', blocks: [{ name: 'Steady', share: 0.67, seconds: 600, shape: 'pairs' }] },
  recovery: { name: 'Easy spin', blocks: [easy(480, 0.52)] },
  tempo: { name: 'Tempo', blocks: [easy(60), ...times(2, { name: 'Tempo', share: 0.84, seconds: 210, shape: 'line' }, easy(75))] },
  sweet: { name: 'Sweet spot', blocks: [easy(60), { name: 'Sweet spot', share: 0.91, seconds: 360, shape: 'line' }, easy(90)] },
  intervals: { name: '1-minute intervals', blocks: [easy(60), ...times(4, { name: 'Hard', share: 1.12, seconds: 60, shape: 'line', hard: true }, easy(80, 0.5))] },
  sprints: { name: 'Sprints', blocks: times(5, { name: 'Steady', share: 0.62, seconds: 85, shape: 'pairs' }, { name: 'Sprint', share: 1.9, seconds: 12, shape: 'line', hard: true }) },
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
