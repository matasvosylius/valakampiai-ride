import { describe, expect, it } from 'vitest';
import { Album, type Moment } from '../src/record/picture';

const at = (elapsed: number, more: Partial<Moment> = {}): Moment => ({ elapsed, speed: 9, power: 200, company: 0, together: false, laps: [], ...more });

/** Stands in for the worker that makes the files. The pictures are named after the order they were taken in. */
function worker() {
  const sizes: [number, number][] = [], waiting: (() => void)[] = [];
  const compress = (_: HTMLCanvasElement, w: number, h: number) => new Promise<Blob | null>((done) => { const name = `shot ${sizes.push([w, h])}`; waiting.push(() => done(name as unknown as Blob)); });
  return { sizes, compress, ready: async () => { for (const f of waiting.splice(0)) f(); await Promise.resolve(); await Promise.resolve(); } };
}
const drawn = (width = 3024, height = 1890) => ({ width, height }) as HTMLCanvasElement;
const display = (now = 0) => () => ({ el: { now } as unknown as Element, width: 1440, height: 900 });

/** Rides for `seconds`, thirty pictures a second. */
async function ride(seconds: number, how: (t: number) => Partial<Moment>) {
  const c = worker(), a = new Album(c.compress);
  for (let i = 0, n = 0; i <= seconds * 30; i++) { a.look(drawn(), at(i / 30, how(i / 30)), display(i / 30)); if (c.sizes.length > n) { n = c.sizes.length; await c.ready(); } }
  const { shots, plain } = a.shots, one = (r: string) => shots.find((s) => s.reason === r);
  return { a, c, shots, plain, one };
}

describe('the pictures from the ride', () => {
  it('wait until the rider rolls', async () => {
    expect((await ride(5, () => ({}))).shots).toHaveLength(0);
    expect((await ride(60, () => ({ speed: 1, company: 3 }))).shots).toHaveLength(0);
    expect((await ride(9, () => ({}))).shots).toMatchObject([{ reason: 'company', label: 'On the road', at: 6 }]);
  });

  it('are of the team, the hardest push, the top speed and the fastest lap', async () => {
    const { shots, one, plain } = await ride(1500, (t) => ({
      together: t > 200 && t < 500, company: t > 200 && t < 500 ? 3 : t > 900 ? 2 : 0,
      power: t > 700 && t < 712 ? 650 : 200, speed: t > 1000 && t < 1010 ? 15 : 9,
      laps: t > 1300 ? [610, 598] : t > 650 ? [610] : [],
    }));
    expect(shots.map((s) => s.label)).toEqual(['With the team', 'Hardest push', 'Top speed', 'Fastest lap']);
    expect(one('company')!.at).toBeGreaterThan(200); expect(one('company')!.at).toBeLessThan(530);
    expect(one('push')!.at).toBeGreaterThan(703); expect(one('push')!.at).toBeLessThan(714);
    expect(one('speed')!.at).toBeCloseTo(1000.3, 0);
    // While the display still shows the time of the lap.
    expect(one('lap')!.at - 1300).toBeLessThan(6);
    expect(plain!.reason).toBe('company');
  });

  it('have the team on them as soon as it is there, however short the ride', async () => {
    // Somebody else on the road just before.
    const { one } = await ride(60, (t) => ({ company: t > 30 ? 2 : 0, together: t > 40 }));
    expect(one('company')!.label).toBe('With the team');
    expect(one('company')!.at).toBeLessThan(47);
  });

  it('show the display of the same moment', async () => {
    for (const s of (await ride(400, (t) => ({ power: t > 300 ? 500 : 180 }))).shots) expect((s.display.el as unknown as { now: number }).now).toBe(s.at);
  });

  it('leave out a lap slower than the one before', async () => {
    expect((await ride(700, (t) => ({ laps: t > 650 ? [300, 340] : t > 300 ? [300] : [] }))).one('lap')).toMatchObject({ label: 'Lap done' });
  });

  it('are never two of the same moment', async () => {
    // Everything at once: the team, the sprint and the speed.
    const { shots } = await ride(300, (t) => ({ company: t > 200 ? 3 : 0, together: t > 200, power: t > 200 ? 600 : 100, speed: t > 200 ? 14 : 6 }));
    for (const a of shots) for (const b of shots) if (a !== b) expect(Math.abs(a.at - b.at)).toBeGreaterThanOrEqual(20);
  });

  it('are few on a long ride, however uneven', async () => {
    const { c, shots } = await ride(3600, (t) => ({ company: Math.floor(t / 7) % 5, power: 200 + 150 * Math.sin(t / 9) + 40 * Math.sin(t * 5), speed: 9 + 4 * Math.sin(t / 31) }));
    expect(shots.length).toBeGreaterThan(1); expect(shots.length).toBeLessThan(5);
    expect(c.sizes.length).toBeLessThan(40);
  });

  it('keep the shape, and large ones get smaller', async () => {
    const c = worker(), a = new Album(c.compress);
    a.look(drawn(3840, 2400), at(8), display());
    a.look(drawn(800, 1600), at(40, { company: 1 }), display());
    expect(c.sizes).toEqual([[1920, 1200], [800, 1600]]);
  });

  it('never come from the ride before', async () => {
    const c = worker(), a = new Album(c.compress);
    a.look(drawn(), at(8), display());
    a.reset();
    await c.ready();
    expect(a.shots).toEqual({ shots: [], plain: null });
    a.look(drawn(), at(8), display()); await c.ready();
    expect(a.shots.plain!.drawn).toBe('shot 2');
  });
});
