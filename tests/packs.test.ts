import { afterEach, describe, expect, it } from 'vitest';
import { TEAMS, type Cyclist } from '../src/ride/road-users';
import { YARD } from '../src/ride/packs';
import { CYCLISTS, Traffic } from '../src/ride/traffic';
import { Erg } from '../src/ride/erg';
import { DEFAULT_RIDER, stepSpeed } from '../src/ride/physics';
import { PLANS } from '../src/ride/plans';
import { Saddle } from '../src/ride/saddle';
import { FULL } from './quick-plans';
import { dice, facts, join, pedal, ride, route, safe } from './traffic-ride';

/** Rides on at `v` and looks at everybody once a second. */
function outing(seed: number, seconds: number, v: (t: number) => number, look: (t: Traffic, off: (c: Cyclist) => number, time: number) => void, start = 2550) {
  const t = new Traffic(route, facts, dice(seed));
  let s = start;
  for (let k = 0; k < seconds * 30; k++) {
    const now = v(k / 30);
    s += now / 30;
    t.update(1 / 30, route.wrap(s), now, [{ s: route.wrap(s), v: now, x: t.rider.x }]);
    if (k % 30 === 0) look(t, (c) => ((((c.s - s) % route.length) + route.length * 1.5) % route.length) - route.length / 2, k / 30);
  }
  return t;
}
interface Inner { bunch: { packs: { packs: { kind: string; mode: string; turn: number; pace: number; mates: Cyclist[]; plan: { name: string }; form: { shape: string; order: (Cyclist | null)[] } }[] } } }
const packs = (t: Traffic) => (t as unknown as Inner).bunch.packs.packs;
const teams = (t: Traffic): Cyclist[][] => packs(t).filter((p) => p.mode === 'wait').map((p) => p.mates), crew = (t: Traffic): Cyclist[] => teams(t)[0] ?? [], mine = (t: Traffic): Cyclist[] => packs(t).find((p) => p.mode === 'with')?.mates ?? [];

describe('the teams at the stop by Lizdeikos g. 14', () => {
  it('three friends and up to two teams of two wait on the pavement, resting, everybody with a training of their own', () => {
    const seen = new Set<unknown>();
    for (let seed = 1; seed < 9; seed++) outing(seed, 2, () => 6, (t) => {
      const here = teams(t), { teams: choice, off } = t.meeting!;
      expect(here.length).toBe(3);
      expect(new Set(here.map((m) => m[0]!.team)).size).toBe(3);
      expect(off).toBeGreaterThan(100);
      // Something easy, something steady, something hard, in this order.
      expect(choice.map((c) => c.team)).toEqual(here.map((m) => m[0]!.team));
      expect(choice[0]!.most).toBeLessThan(choice[1]!.most); expect(choice[1]!.most).toBeLessThan(choice[2]!.most);
      for (const mates of here) {
        expect(mates.length).toBe(mates === here[0] ? 3 : 2);
        expect(new Set(mates.map((c) => c.team)).size).toBe(1);
        // All three of them, nobody twice.
        if (mates === here[0]) expect(mates.map((c) => Math.floor(c.look * 3))).toEqual([0, 1, 2]);
        seen.add(mates[0]!.team);
        for (const c of mates) { expect(mates === here[0] ? ['friends'] : TEAMS).toContain(c.team); expect(c.x).toBeGreaterThan(7.9); expect(c.x).toBeLessThan(8.6); expect(route.wrap(c.s) - YARD.stand[0]).toBeGreaterThan(4); expect(route.wrap(c.s) - YARD.stand[0]).toBeLessThan(24); expect(c.rest).toBe(1); expect(c.v).toBe(0); }
      }
    }, 2640);
    expect(seen.size).toBe(TEAMS.length + 1);
  });
  it('others wait there when the rider comes by again', () => {
    const laps: string[] = [];
    let was = '';
    outing(5, 1500, () => 11, (t) => { const m = t.meeting, now = m ? m.teams.map((c) => `${c.team} ${c.plan.name}`).join() : ''; if (now && !was) laps.push(now); was = now; });
    expect(laps.length).toBeGreaterThan(2);
    expect(new Set(laps).size).toBeGreaterThan(1);
  });
  it('raise a hand but stay where they are unless the rider wants to come along', () => {
    let waved = false, asked = 0;
    outing(3, 60, () => 8, (t) => { for (const c of teams(t).flat()) { if (c.wave > 0.8) waved = true; expect(c.v).toBe(0); } if (t.offer?.waits) asked++; expect(t.training).toBeNull(); });
    expect(waved).toBe(true);
    expect(asked).toBeGreaterThan(10);
  });
  it('say who they are and what they are out for, and the rider may change their mind before they meet', () => {
    const t = outing(3, 12, () => 6, () => {}), o = t.offer!;
    expect(o).toMatchObject({ waits: true, asked: false, team: crew(t)[0]!.team, people: crew(t).length });
    expect(o.off).toBeGreaterThan(100); expect(o.minutes).toBeGreaterThan(5); expect(o.most).toBeGreaterThanOrEqual(o.watts);
    expect(t.accept()).toBe(true); expect(t.offer!.asked).toBe(true);
    t.accept(); expect(t.offer!.asked).toBe(false);
  });
  for (const seed of [3, 4, 6]) it(`join when asked, and everybody takes turns at the front (${seed})`, () => {
    const leaders = new Set<unknown>(), news: string[] = [];
    let together = 0, looked = 0, sheltered = 0;
    pedal(seed, 480, (t) => t.training?.need ?? 160, (t, off, time) => {
      news.push(...t.tell().map((n) => n.what));
      const now = t.training;
      if (time < 40 || !now) return;
      looked++;
      const mates = mine(t), front = packs(t).find((p) => p.mode === 'with')!.form;
      if (mates.every((c) => Math.abs(off(c)) < 24)) together++;
      if (t.draft > 0.2) sheltered++;
      leaders.add(front.order[0]);
      if (front.shape === 'pairs') leaders.add(front.order[1]);
      expect(now.team).toBe(mates[0]!.team);
      expect(now.need).toBeGreaterThan(90);
    });
    expect(news).toEqual(['together']);
    expect(looked).toBeGreaterThan(2800);
    expect(together / looked).toBeGreaterThan(0.9);
    // Of three who ride two abreast, only one sits behind the others.
    expect(sheltered / looked).toBeGreaterThan(0.2);
    expect(leaders.size).toBeGreaterThan(1);
  });
  it('four of them two abreast go round until everybody has been in front, the rider too', () => {
    const fronts = new Set<unknown>();
    let lines = 0, was = '';
    pedal(3, 560, (t) => t.training?.need ?? 160, (t, _, time) => {
      const p = packs(t).find((q) => q.mode === 'with');
      if (!p || time < 90) return;
      expect(p.mates.length).toBe(3);
      if (p.form.shape === 'pairs') { fronts.add(p.form.order[0]); fronts.add(p.form.order[1]); }
      if (was === 'pairs' && p.form.shape === 'line') lines++;
      was = p.form.shape;
    });
    expect(fronts.size).toBe(4);
    // Nothing breaks up on the way round.
    expect(lines).toBe(0);
  });
  it('wait at the edge of the road while the rider takes a break, and carry on with them', () => {
    let still = 0, near = 0, looked = 0;
    const stop = (t: number) => t > 45 && t < 85;
    outing(5, 105, (t) => (stop(t) ? 0 : 7), (t, off, time) => {
      if (time < 12) join(t, 5);
      t.pause = stop(time + 1);
      if (time > 65 && time < 84) { expect(t.training?.place).toBe('break'); for (const c of mine(t)) expect(c.v).toBeLessThan(0.3); still++; }
      if (time > 95 && t.training) { looked++; if (mine(t).every((c) => Math.abs(off(c)) < 14)) near++; }
    });
    expect(still).toBeGreaterThan(15);
    expect(near).toBe(looked); expect(looked).toBeGreaterThan(5);
  });
  it('do a training with a plan and say goodbye at its end', () => {
    const blocks = new Set<string>(), news: string[] = [];
    pedal(3, 960, (q) => q.training?.need ?? 160, (now, _, time) => { if (now.training) blocks.add(now.training.now.block.name); if (time < 700) news.push(...now.tell().map((n) => n.what)); });
    expect(blocks.size).toBeGreaterThan(0);
    expect(news.slice(0, 2)).toEqual(['together', 'done']);
  });
});

describe('a training at its full length', () => {
  const quick = structuredClone(PLANS);
  afterEach(() => { for (const name of Object.keys(PLANS) as (keyof typeof PLANS)[]) Object.assign(PLANS[name], { blocks: quick[name].blocks }); });
  it('is ridden together from the first minute to the last', () => {
    const { blocks } = FULL.intervals, total = blocks.reduce((a, b) => a + b.seconds, 0), news: [string, number][] = [];
    // Whichever team they join, it does the intervals.
    for (const p of Object.values(PLANS)) Object.assign(p, { blocks });
    pedal(3, total + 120, (t) => t.training?.need ?? 160, (t, _, time) => news.push(...t.tell().map((n): [string, number] => [n.what, time])));
    expect(news.slice(0, 2).map(([what]) => what)).toEqual(['together', 'done']);
    expect(news[1]![1]).toBeGreaterThan(total - 60);
  });
});

describe('a team rides steadily', () => {
  const quick = structuredClone(PLANS);
  afterEach(() => { for (const name of Object.keys(PLANS) as (keyof typeof PLANS)[]) Object.assign(PLANS[name], { blocks: quick[name].blocks }); });
  const five = (w: number) => Math.round(w / 5) * 5;
  it('asks for the watts of the plan and nothing else: uphill, downhill, at the front and on the wheel', () => {
    const places = new Set<string>(), slopes: number[] = [];
    for (const seed of [3, 4, 8]) pedal(seed, 700, (t) => t.training?.need ?? 160, (t) => {
      const now = t.training;
      if (!now) return;
      expect(now.need).toBe(five(220 * now.now.block.share));
      places.add(now.place); slopes.push(route.grade(route.wrap(t.at)));
    });
    expect(places).toContain('front'); expect(places).toContain('wheel');
    expect(Math.min(...slopes)).toBeLessThan(-0.04); expect(Math.max(...slopes)).toBeGreaterThan(0.03);
  });
  it('and the others hold them too, also on the way down', () => {
    let looked = 0;
    pedal(3, 480, (t) => t.training?.need ?? 160, (t, _, time) => {
      const now = t.training;
      if (!now || time < 60 || now.place === 'meet' || route.grade(route.wrap(t.at)) > -0.03 || now.now.left < 5) return;
      for (const c of mine(t)) if (!c.blow) { looked++; expect(c.power / 235).toBeCloseTo(now.now.block.share, 1); expect(c.cadence).toBeGreaterThan(60); }
    });
    expect(looked).toBeGreaterThan(50);
  });
  it('whoever loses some watts on the way down, changing gear or resting, still rides with them', () => {
    for (const seed of [3, 4, 7, 8]) {
      const news: string[] = [];
      let far = 0, down = -99, dips = 0;
      pedal(seed, 600, (t, time) => {
        if (t.training && time > 60 && time - down > 60 && route.grade(route.wrap(t.at)) < -0.015) { down = time; dips++; }
        return (t.training?.need ?? 160) * (time - down < 25 ? 0.6 : 1);
      }, (t) => { news.push(...t.tell().map((n) => n.what)); if (t.training && t.training.place !== 'meet') far = Math.max(far, t.training.gap); });
      expect(dips).toBeGreaterThan(0); expect(far).toBeLessThan(15);
      expect(news.slice(0, 2).filter((n) => n !== 'done')).toEqual(['together']);
    }
  });
  it('an easy ride stays easy: 160 W at an FTP of 290, and a rider at 140 to 150 W stays with them down the hill and after it', () => {
    // It once asked for up to 275 W on the way down, and dropped the rider after four minutes.
    for (const p of Object.values(PLANS)) Object.assign(p, { blocks: FULL.zone2.blocks });
    const places = new Set<string>();
    let steepest = 0;
    for (const watts of [140, 145, 149, 160]) for (const seed of [3, 5]) {
      const news: string[] = [];
      let far = 0;
      pedal(seed, 560, () => watts, (t) => {
        news.push(...t.tell().map((n) => n.what));
        const now = t.training;
        if (!now) return;
        expect(now.now.block.name).toBe('Easy'); expect(now.need).toBe(160);
        places.add(now.place); steepest = Math.min(steepest, route.grade(route.wrap(t.at)));
        if (now.place !== 'meet') far = Math.max(far, now.gap);
      }, { ftp: 290 });
      expect(news).toEqual(['together']); expect(far).toBeLessThan(14);
    }
    for (const place of ['front', 'wheel', 'behind']) expect(places).toContain(place);
    expect(steepest).toBeLessThan(-0.04);
  });
  it('and nobody of them stands up or sprints in an easy part, whatever the hill', () => {
    for (const p of Object.values(PLANS)) Object.assign(p, { blocks: FULL.zone2.blocks });
    for (const seed of [3, 5]) {
      const saddles = new Map<number, Saddle>();
      let most = 0, up = 0, looked = 0;
      pedal(seed, 700, (t) => (t.training?.need ?? 160) * 0.93, (t) => {
        if (!t.training) return;
        for (const c of mine(t)) if (c.x < 4 && c.v > 4) {
          const saddle = saddles.get(c.slot) ?? new Saddle();
          saddles.set(c.slot, saddle);
          saddle.step(0.1, c.power / 235, c.cadence, route.grade(route.wrap(c.s)), c.v);
          if (t.training.place !== 'meet') { looked++; most = Math.max(most, c.power / 235); up = Math.max(up, saddle.up); }
        }
      }, { ftp: 290 });
      expect(looked).toBeGreaterThan(5000); expect(most).toBeLessThan(0.75); expect(up).toBe(0);
    }
  });
  it('lets the rider in again after their turn at the front, instead of rolling beside them', () => {
    for (const seed of [4, 5, 8]) {
      let beside = 0, most = 0;
      pedal(seed, 600, (t) => t.training?.need ?? 160, (t) => { beside = t.training && t.training.place !== 'meet' && t.training.now.block.shape === 'line' && t.rider.x > 1.9 ? beside + 0.1 : 0; most = Math.max(most, beside); });
      expect(most).toBeLessThan(40);
    }
  });
});

describe('the pace is the group\'s own', () => {
  /** What happens to somebody who holds this share of the watts that the group asks for. */
  const story = (seed: number, share: number, seconds = 420) => {
    const news: string[] = [];
    let far = 0;
    pedal(seed, seconds, (t) => (t.training?.need ?? 160) * (t.training ? share : 1), (t) => { news.push(...t.tell().map((n) => n.what)); if (t.training && t.training.place !== 'meet') far = Math.max(far, t.training.gap); });
    return { news, far };
  };
  for (const seed of [3, 4, 7]) it(`whoever holds the watts stays with them, a little more or less is fine (${seed})`, () => { for (const share of [0.95, 1, 1.04]) { const { news, far } = story(seed, share); expect(news).toEqual(['together']); expect(far).toBeLessThan(25); } });
  for (const seed of [3, 4, 7]) it(`whoever is too weak is dropped (${seed})`, () => expect(story(seed, 0.65).news.slice(0, 2)).toEqual(['together', 'dropped']));
  for (const seed of [3, 4, 7]) it(`whoever is much stronger drops them (${seed})`, () => expect(story(seed, 1.5).news.slice(0, 2)).toEqual(['together', 'away']));
  it('a rider who stops pedalling is on their own after a while', () => {
    const news: string[] = [];
    let since = 0;
    pedal(4, 140, (t, time) => (time > 60 ? 0 : t.training?.need ?? 160), (t, _, time) => { for (const n of t.tell()) { news.push(n.what); if (n.what === 'dropped') since = time - 60; } });
    expect(news.slice(0, 2)).toEqual(['together', 'dropped']);
    expect(since).toBeGreaterThan(8); expect(since).toBeLessThan(50);
  });
  it('they come back to nobody, but whoever gets back to them may join again', () => {
    const news: string[] = [];
    pedal(3, 420, (t) => (t.training && !news.includes('dropped') ? 60 : 270), (t) => news.push(...t.tell().map((n) => n.what)));
    expect(news.slice(0, 3)).toEqual(['together', 'dropped', 'together']);
  });
  it('nobody copies the rider: their speed stays calm while the rider surges and eases off', () => {
    // How much the speed changes from one second to the next while nobody changes places, and the watts jump up and down every four seconds.
    // The first of them against the pace of the group itself, which goes by the hills.
    let mates = 0, rider = 0, looked = 0, before: { v: number; front: number; at: number } | null = null;
    pedal(4, 330, (t, time) => (t.training?.need ?? 160) * (time > 50 ? (time % 8 < 4 ? 1.7 : 0.3) : 1), (t, off, time, v) => {
      if (time < 60 || Math.round(time * 10) % 10) return;
      const p = packs(t).find((q) => q.mode === 'with'), first = p && [...p.mates].sort((a, b) => b.s - a.s)[0]!, now = p && first && p.turn > 3 && t.training?.place === 'wheel' && off(first) > 2 ? { v, front: first.v - p.pace, at: time } : null;
      if (before && now && now.at - before.at < 1.2) { looked++; rider += Math.abs(now.v - before.v); mates += Math.abs(now.front - before.front); }
      before = now;
    });
    expect(looked).toBeGreaterThan(20);
    expect(mates / looked).toBeLessThan(0.15 * (rider / looked));
  });
  for (const fps of [60, 50, 43]) it(`in the picture nobody jumps back and forth beside the rider (${fps} pictures a second)`, () => {
    const t = new Traffic(route, facts, dice(4)), dt = 1 / fps;
    let s = 2680, v = 0, most = 0, looked = 0, before = new Map<number, { off: number; step: number | null }>();
    t.legs(220, DEFAULT_RIDER);
    for (let k = 0; k < 90 * fps; k++) {
      v = stepSpeed(v, t.training?.need ?? 160, route.grade(s), dt, { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * (1 - t.draft), pickup: t.training ? 1 : DEFAULT_RIDER.pickup });
      s += v * dt;
      t.update(dt, route.wrap(s), v, [{ s: route.wrap(s), v, x: t.rider.x }]);
      join(t, 4);
      if (k < 40 * fps) continue;
      const now: typeof before = new Map();
      for (const c of t.shown.cyclists) {
        if (Math.abs(c.s - t.at) > 14 || c.dir < 0) continue;
        const off = c.s - t.at, was = before.get(c.slot), step = was ? off - was.off : null;
        if (was && was.step !== null && step !== null) { most = Math.max(most, Math.abs(step - was.step)); looked++; }
        now.set(c.slot, { off, step });
      }
      before = now;
    }
    expect(looked).toBeGreaterThan(1000);
    // It was 0.3 m.
    expect(most).toBeLessThan(0.012);
  });
});

describe('a trainer that follows the team', () => {
  const quick = structuredClone(PLANS), names = Object.keys(PLANS) as (keyof typeof PLANS)[];
  afterEach(() => { for (const name of names) Object.assign(PLANS[name], { blocks: quick[name].blocks }); });
  /** Rides a whole training as the game does it: the trainer hears once a second what to hold, needs a moment for it, and nobody pushes evenly. */
  const follow = (seed: number, plan: keyof typeof PLANS, level: number, ftp = 220) => {
    const { blocks } = quick[plan], erg = new Erg(), news: string[] = [];
    // Whichever team they join, it does this one.
    for (const name of names) Object.assign(PLANS[name], { blocks });
    let power = 160, asked = 160, last = 0, was = false, far = 0, sum = 0, n = 0;
    pedal(seed, blocks.reduce((a, b) => a + b.seconds, 0) + 40, (t, time) => {
      const now = t.training;
      if (now && was) erg.guide(now.need); else if (now && !news.includes('done')) { erg.follow(now.need, power); t.harder(level - 1); } else if (!now && was) erg.leave();
      was = !!now;
      erg.step(1 / 30, 85);
      if (time - last >= 1) { last = time; asked = erg.target ?? 160; if (now) { sum += now.need; n++; } }
      power += (asked - power) / 45;
      return power * (1 + 0.06 * Math.sin(time * 7));
    }, (t) => { news.push(...t.tell().map((k) => k.what)); if (t.training && t.training.place !== 'meet') far = Math.max(far, t.training.gap); }, { ftp });
    return { news: news.slice(0, 2), far, mean: sum / n };
  };
  for (const plan of names) it(`keeps the rider with them to the end, however hard they want it (${plan})`, () => {
    const [low, usual, high] = [0.6, 1, 1.2].map((level) => follow(4, plan, level)) as [ReturnType<typeof follow>, ReturnType<typeof follow>, ReturnType<typeof follow>];
    for (const r of [low, usual, high]) { expect(r.news).toEqual(['together', 'done']); expect(r.far).toBeLessThan(15); }
    // Fewer watts or more, and by as much as they asked for.
    expect(low.mean / usual.mean).toBeCloseTo(0.6, 1); expect(high.mean / usual.mean).toBeCloseTo(1.2, 1);
  });
  it('also a strong rider and a weak one', () => { for (const [ftp, level] of [[330, 1.2], [150, 0.6]] as const) for (const plan of ['intervals', 'sprints'] as const) expect(follow(5, plan, level, ftp).news).toEqual(['together', 'done']); });
  it('goes from easy to a little harder than the plan and no further', () => {
    const t = pedal(3, 60, (q) => q.training?.need ?? 160), plain = t.training!.need, at = (by: number) => { t.harder(by); return t.training!.need / plain; };
    expect(at(-0.05)).toBeCloseTo(0.95, 1);
    expect(at(-5)).toBeCloseTo(0.6, 1);
    expect(at(5)).toBeCloseTo(1.2, 1);
  });
});

describe('other groups', () => {
  const rides = [11, 12, 13].map((seed) => ride(seed, 40, (t) => 8 + 0.6 * Math.sin(t / 50)));
  it('are caught or come past now and then, never more than three, with everybody at a safe distance', () => { for (const r of rides) { safe(r); expect(r.teams.size).toBeGreaterThan(3); expect(r.mostCyclists).toBeLessThanOrEqual(CYCLISTS); } });
  it('some are triathletes, and now and then somebody clears the nose', () => { expect(rides.reduce((a, r) => a + r.tris, 0)).toBeGreaterThan(0); expect(rides.reduce((a, r) => a + r.blows, 0)).toBeGreaterThan(3); });
  it('can be joined by whoever wants to, and only then', () => {
    // From just past the stop, so that nobody is with them yet.
    for (const yes of [true, false]) {
      let joined = 0, asked = 0;
      for (const seed of [21, 22, 23]) outing(seed, 600, () => 8.6, (t) => { if (t.offer && !t.offer.waits) { asked++; if (yes) t.accept(); } if (t.training) joined++; }, 3100);
      expect(asked).toBeGreaterThan(1);
      if (yes) expect(joined).toBeGreaterThan(60); else expect(joined).toBe(0);
    }
  });
});
