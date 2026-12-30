import { beforeEach, describe, expect, it } from 'vitest';
import { isRoad, readRoad, writeRoad } from '../src/friends/road';
import { Shared } from '../src/friends/shared';
import { read } from '../src/friends/wire';
import type { Companion } from '../src/ride/company';
import type { Cyclist, Vehicle } from '../src/ride/road-users';
import { sizeOf, type Traffic } from '../src/ride/traffic';
import { Ways } from '../src/ride/turning';
import { apart, dice, facts, goTo, route } from './traffic-ride';

const DT = 1 / 30;
interface Rides { id: string; s: number; v: number; dir?: 1 | -1; seed: number; /** From this second on they are on the road. */ from?: number; /** A page from before friends shared their road. */ old?: boolean }

/** One computer: its own road, its own dice, its own clock. */
class Computer {
  readonly ways: Ways;
  readonly shared: Shared;
  s: number; v: number;
  riding = false; paused = false; hidden = false; here = true;
  constructor(readonly who: Rides, clock: () => number) {
    this.ways = new Ways(route, facts, dice(who.seed));
    this.s = who.s; this.v = who.v;
    if (who.dir === -1) this.ways.back = true;
    this.shared = new Shared(this.ways, 'valakampiai', clock, dice(who.seed + 99));
    this.shared.me = who.id;
    this.shared.rides = () => this.riding;
    this.shared.plays = (slot) => slot;
    if (who.old) for (const t of this.ways.roads) t.guests = null;
  }
  get dir() { return this.ways.back ? -1 : 1; }
  get traffic(): Traffic { return this.ways.traffic; }
  /** As the map counts it. */
  get at() { return this.ways.onMap(this.s); }
  /** Everything here, with places as the map counts them. */
  all(): Map<string, { o: Vehicle | Cyclist; s: number; x: number; own: boolean }> {
    const out = new Map<string, { o: Vehicle | Cyclist; s: number; x: number; own: boolean }>(), b = this.ways.back;
    for (const o of [...this.traffic.cars, ...this.traffic.riders.riders]) { expect(out.has(o.id), `twice on one road: ${o.id}`).toBe(false); out.set(o.id, { o, s: this.ways.onMap(o.s), x: b ? -o.x : o.x, own: !o.from }); }
    // And everybody has their own place among those who are drawn.
    for (const list of [this.traffic.riders.riders.map((r) => `bike ${r.slot}`), this.traffic.cars.map((c) => `${c.kind} ${c.slot}`)]) expect(new Set(list).size).toBe(list.length);
    return out;
  }
}

/** Several of them ride along, and their words take `late` seconds. `every`: seconds between two of them. */
class Ride {
  time = 0;
  readonly all: Computer[];
  private post: { at: number; sent: number; to: Computer; from: Computer; text: string }[] = [];
  private round = 0;
  constructor(who: Rides[], private late = 0.06, private every = 0.2) { this.all = who.map((w) => new Computer(w, () => this.time)); }
  go(seconds: number, watch?: () => void) {
    for (let k = 0; k < seconds / DT; k++) {
      this.time += DT;
      for (const c of this.all) { if (!c.riding && c.here && this.time > (c.who.from ?? 0)) c.riding = true; if (c.riding && !c.paused) c.s += c.v * DT; }
      if ((this.round -= DT) <= 0) {
        this.round = this.every;
        for (const c of this.all) if (c.riding && !c.who.old) {
          const text = writeRoad(c.shared.tell(c.paused));
          expect(text.length).toBeLessThan(5000);
          for (const to of this.all) if (to !== c) this.post.push({ at: this.time + this.late, sent: this.time, to, from: c, text });
        }
      }
      for (const m of this.post.filter((q) => q.at <= this.time)) {
        const news = readRoad(m.text);
        expect(news, m.text).not.toBeNull();
        if (!m.to.who.old) m.to.shared.hear(m.from.who.id, news!, this.time - m.sent, this.every);
      }
      this.post = this.post.filter((q) => q.at > this.time);
      for (const c of this.all) {
        if (!c.riding || c.paused || c.hidden) continue;
        const L = route.length, b = c.ways.back;
        const others = this.all.flatMap((o, i): Companion[] => (o === c || !o.riding ? [] : [{ id: o.who.id, slot: i, dir: (o.dir * c.dir) as 1 | -1, s: b ? L - o.at : o.at, x: o.traffic.rider.x * o.dir * c.dir, v: o.paused ? 0 : o.v, turn: 0, power: 200, cadence: 88, rests: o.paused, waves: false, blows: false, team: null, who: null, look: i / 10 }]));
        const s = c.traffic.placed(c.s);
        c.traffic.update(DT, route.wrap(s), c.v, [{ s: route.wrap(s), v: c.v, x: 1.25 }], false, others);
      }
      watch?.();
    }
  }
}
/** What both can see, or would without the trees, and what only one of them has. */
function compare(a: Computer, b: Computer, reach = 700) {
  const p = a.all(), q = b.all(), near = (s: number) => Math.abs(apart(s, a.at)) < reach && Math.abs(apart(s, b.at)) < reach;
  const both: { s: number; x: number; same: boolean }[] = [], only: string[] = [];
  for (const [id, { o, s, x }] of p) {
    if (!near(s)) continue;
    const r = q.get(id);
    if (!r) { only.push(id); continue; }
    const kind = (e: Vehicle | Cyclist) => ('kind' in e ? [e.kind, !!e.diesel, e.sign] : [e.team, e.solo]);
    both.push({ s: Math.abs(apart(r.s, s)), x: Math.abs(r.x - x), same: Math.floor(o.look * 2 ** 31) === Math.floor(r.o.look * 2 ** 31) && JSON.stringify(kind(o)) === JSON.stringify(kind(r.o)) });
  }
  for (const [id, { s }] of q) if (near(s) && !p.has(id)) only.push(id);
  return { both, only };
}

describe('friends on one road', () => {
  beforeEach(() => goTo(''));

  it('see the same cars, buses and cyclists at the same places, in the same colours', () => {
    let seen = 0, along = 0, across = 0, alone = 0, looks = 0;
    const cars = new Set<string>(), bikes = new Set<string>();
    for (const seed of [1, 2, 3, 4]) {
      const ride = new Ride([{ id: 'b', s: 600, v: 9, seed }, { id: 'a', s: 604, v: 9.05, seed: seed + 50 }]), [a, b] = ride.all as [Computer, Computer];
      ride.go(2);
      ride.go(6 * 60, () => {
        if (Math.round(ride.time / DT) % 15) return;
        const { both, only } = compare(a, b);
        alone += only.length;
        for (const r of both) { seen++; along = Math.max(along, r.s); across = Math.max(across, r.x); if (!r.same) looks++; }
        for (const { o } of a.all().values()) ('kind' in o ? cars : bikes).add(('id' in o ? o.id : '') as string);
      });
    }
    // Enough of everything has come by, and all of it looked the same on both.
    expect(cars.size).toBeGreaterThan(25);
    expect(bikes.size).toBeGreaterThan(20);
    expect(looks).toBe(0);
    // Somebody new is on their way for a fifth of a second or so.
    expect(alone / seen).toBeLessThan(0.02);
    expect(along).toBeLessThan(2.5);
    expect(across).toBeLessThan(0.6);
  });

  it('never have two cars or buses in one place, even if both computers send them at the same moment', () => {
    let buses = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const ride = new Ride([{ id: 'b', s: 300 + 550 * seed, v: 8, seed }, { id: 'a', s: 304 + 550 * seed, v: 8, seed }]);
      ride.go(1);
      ride.go(90, () => {
        for (const c of ride.all) for (const [i, p] of c.traffic.cars.entries()) {
          if (p.kind === 'bus') buses++;
          for (const q of c.traffic.cars.slice(i + 1)) if (p.dir === q.dir && Math.abs(p.x - q.x) < 1.5) expect(Math.abs(apart(p.s, q.s)) - (sizeOf(p).len + sizeOf(q).len) / 2, `${seed} ${ride.time}`).toBeGreaterThan(0);
        }
      });
    }
    expect(buses).toBeGreaterThan(1000);
  });

  it('have no more on the road than somebody who rides alone', () => {
    const count = (who: Rides[]) => { const ride = new Ride(who), met = new Set<string>(); let most = 0; ride.go(8 * 60, () => { const near = [...ride.all[0]!.all().values()].filter(({ s, o }) => 'kind' in o && Math.abs(apart(s, ride.all[0]!.at)) < 100); near.forEach(({ o }) => met.add((o as { id?: string }).id!)); most = Math.max(most, ride.all[0]!.traffic.cars.length); }); return { met: met.size, most }; };
    let one = 0, three = 0, most = 0;
    for (const seed of [1, 2, 3]) {
      one += count([{ id: 'a', s: 100, v: 9, seed }]).met;
      const c = count([{ id: 'a', s: 100, v: 9, seed }, { id: 'b', s: 105, v: 9, seed: seed + 10 }, { id: 'c', s: 110, v: 9, seed: seed + 20 }]);
      three += c.met; most = Math.max(most, c.most);
    }
    expect(three).toBeLessThan(one * 1.8);
    expect(three).toBeGreaterThan(one * 0.6);
    expect(most).toBeLessThanOrEqual(10);
  }, 90_000);

  it('see the same when one of them comes later, or from far away, and when they ride towards each other', () => {
    for (const second of [{ s: 700, v: 9, from: 40 }, { s: 1700, v: 4.5 }, { s: 1900, v: 8, dir: -1 as const }]) {
      const s = second.dir ? route.length - second.s : second.s, ride = new Ride([{ id: 'b', s: 300, v: 9, seed: 5 }, { id: 'a', seed: 6, ...second, s }]), [a, b] = ride.all as [Computer, Computer];
      let seen = 0, wrong = 0, met = false;
      ride.go(200, () => {
        if (!b.riding || ride.time < (second.from ?? 0) + 2 || Math.round(ride.time / DT) % 15 || Math.abs(apart(a.at, b.at)) > 900) return;
        met = true;
        const { both, only } = compare(a, b, 600);
        seen += both.length; wrong += only.length + both.filter((r) => !r.same || r.s > 3 || r.x > 0.7).length;
      });
      expect(met).toBe(true);
      expect(seen).toBeGreaterThan(100);
      expect(wrong / seen).toBeLessThan(0.03);
    }
  });

  it('keep what they see when the one it belongs to leaves, pauses, or is out of sight', () => {
    for (const how of ['leaves', 'pauses', 'sleeps'] as const) {
      const ride = new Ride([{ id: 'b', s: 600, v: 9, seed: 11 }, { id: 'a', s: 606, v: 9, seed: 12 }, { id: 'c', s: 612, v: 9, seed: 13 }]), [a, b, c] = ride.all as [Computer, Computer, Computer];
      // Until something of the first one is on the road close by.
      const his = () => [...b.all()].filter(([id, { s }]) => a.all().get(id)?.own && Math.abs(apart(s, b.at)) < 90).map(([id]) => id);
      for (let i = 0; i < 400 && !his().length; i++) ride.go(1);
      const were = his();
      expect(were.length).toBeGreaterThan(0);
      if (how === 'leaves') { a.riding = a.here = false; for (const o of [b, c]) o.shared.gone('b'); } else if (how === 'pauses') a.paused = true; else a.hidden = true;
      ride.go(1.5);
      const now = b.all();
      for (const id of were) { expect(now.has(id), `${how}: ${id}`).toBe(true); expect(Number(now.get(id)!.own) + Number(c.all().get(id)!.own), `${how}: one of them drives it`).toBe(1); }
      ride.go(20);
      expect(compare(b, c).only.length).toBeLessThanOrEqual(1);
      if (how === 'leaves') continue;
      // Back again: still the same road for all three, and nothing is there twice.
      a.paused = a.hidden = false; a.s = b.s - 6;
      ride.go(4);
      for (const o of [b, c]) { const { both, only } = compare(a, o); expect(only.length).toBeLessThanOrEqual(1); for (const r of both) expect(r.same && r.s < 3).toBe(true); }
    }
  });

  it('keep the road when somebody turns round', () => {
    const ride = new Ride([{ id: 'b', s: 600, v: 9, seed: 21 }, { id: 'a', s: 606, v: 9, seed: 22 }]), [a, b] = ride.all as [Computer, Computer];
    ride.go(60);
    const before = a.all(), next = a.ways.roads[1];
    next.adopt(a.traffic, -1.25);
    a.ways.back = true; a.s = route.length - route.wrap(a.s);
    next.guests!.again();
    for (const [id, { s, x }] of a.all()) { expect(Math.abs(apart(s, before.get(id)!.s))).toBeLessThan(1); expect(Math.abs(x - before.get(id)!.x)).toBeLessThan(0.4); }
    // Everybody who was on the way is still there. Teams at a stop that nobody sees go home.
    expect([...before].filter(([id, { x }]) => Math.abs(x) < 4.2 && !a.all().has(id))).toEqual([]);
    ride.go(8);
    const { both, only } = compare(a, b, 600);
    expect(both.length).toBeGreaterThan(0);
    expect(only.length).toBeLessThanOrEqual(1);
    for (const r of both) expect(r.same && r.s < 3 && r.x < 0.6).toBe(true);
  });

  it('see the same with only a word every two seconds, a little less exactly', () => {
    let seen = 0, wrong = 0, far = 0;
    for (const seed of [31, 33]) {
      const ride = new Ride([{ id: 'b', s: 600, v: 9, seed }, { id: 'a', s: 610, v: 9, seed: seed + 1 }], 0.9, 2), [a, b] = ride.all as [Computer, Computer];
      ride.go(6);
      ride.go(240, () => { if (Math.round(ride.time / DT) % 15) return; const { both, only } = compare(a, b, 500); seen += both.length; wrong += only.length; for (const r of both) { expect(r.same).toBe(true); far += Math.min(r.s, 20); } });
    }
    expect(wrong / seen).toBeLessThan(0.1);
    expect(far / seen).toBeLessThan(2);
  });

  it('are given room by everybody’s cars', () => {
    let least = Infinity, met = 0;
    for (const seed of [41, 42, 43, 44]) {
      const ride = new Ride([{ id: 'b', s: 2680, v: 9, seed }, { id: 'a', s: 2720, v: 8.8, seed: seed + 5 }]);
      ride.go(6 * 60, () => {
        for (const c of ride.all) for (const car of c.traffic.cars) {
          const { len, wide } = sizeOf(car);
          for (const r of [{ s: c.traffic.at, x: c.traffic.rider.x }, ...c.traffic.company.riders]) if (Math.abs(apart(car.s, r.s)) < len / 2 + 0.9) { met++; least = Math.min(least, Math.abs(car.x - r.x) - wide / 2); }
        }
      });
    }
    expect(met).toBeGreaterThan(200);
    expect(least).toBeGreaterThan(0.3);
  });

  it('never ride through a group that belongs to somebody else, nor does it ride through them', () => {
    let through = 0, near = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const ride = new Ride([{ id: 'b', s: 330 * seed, v: 8, seed: 61 + seed }, { id: 'a', s: 330 * seed - 6, v: 8.2, seed: 162 + seed }]);
      let last = 0;
      ride.go(240, () => {
        for (const c of ride.all) {
          const { traffic: t } = c, all = t.riders.riders, others = [{ s: t.at, x: t.rider.x }, ...t.company.riders];
          if (t.meeting && ride.time - last > 7) { last = ride.time; t.choose(c.who.id === 'a' ? 0 : 1); }
          for (const [i, r] of all.entries()) for (const o of [...others, ...all.slice(i + 1)]) if (Math.abs(r.s - o.s) < 1.3) { near++; if (Math.abs(r.x - o.x) < 0.4) through++; }
        }
      });
    }
    expect(near).toBeGreaterThan(1000);
    expect(through).toBe(0);
  });

  it('ride along with pages that know nothing of all this', () => {
    const ride = new Ride([{ id: 'b', s: 600, v: 9, seed: 51 }, { id: 'a', s: 610, v: 9, seed: 52, old: true }]), [a] = ride.all as [Computer];
    ride.go(120);
    expect([...a.all().values()].every((o) => o.own)).toBe(true);
    // Such a page takes the message for nonsense.
    expect(read(writeRoad(a.shared.tell(false)))).toBeNull();
  });

  it('see the same teams at the stop, and whoever picks one first has it on every computer', () => {
    const ride = new Ride([{ id: 'b', s: 2330, v: 6, seed: 61 }, { id: 'a', s: 2322, v: 6, seed: 62 }]), [b, a] = ride.all as [Computer, Computer];
    ride.go(52);
    a.v = b.v = 0;
    ride.go(1);
    const teams = (c: Computer) => c.traffic.meeting!.teams.map((t) => `${t.team} ${t.plan.name}`), were = teams(a);
    expect(were.length).toBeGreaterThan(1);
    expect(teams(b)).toEqual(were);
    // The first by name has them all until somebody picks one.
    b.traffic.choose(1);
    ride.go(1);
    expect(teams(a)).toEqual(were.filter((_, i) => i !== 1));
    expect(teams(b)).toEqual(were);
    a.traffic.choose(0);
    ride.go(1);
    a.v = b.v = 6;
    ride.go(45);
    // Each of them has their own, and sees the other one's next to it.
    expect(`${a.traffic.training?.team}`).toBe(were[0]!.split(' ')[0]);
    expect(`${b.traffic.training?.team}`).toBe(were[1]!.split(' ')[0]);
    for (const c of [a, b]) expect(new Set(c.traffic.cyclists.filter((r) => r.dir > 0 && r.x < 4.2).map((r) => r.team)).size).toBe(2);
    expect(compare(a, b).only).toEqual([]);
    // A pause doesn't take the group away from its rider.
    b.paused = true; ride.go(5); b.paused = false; ride.go(1);
    expect(`${b.traffic.training?.team}`).toBe(were[1]!.split(' ')[0]);
  });

  it('meet the same teams at the stop, even if one of them rides far behind', () => {
    const ride = new Ride([{ id: 'b', s: 2100, v: 8, seed: 81 }, { id: 'a', s: 1800, v: 8, seed: 82 }]), [b, a] = ride.all as [Computer, Computer], met = new Map<string, string[]>();
    ride.go(150, () => { for (const c of [a, b]) { const m = c.traffic.meeting; if (m && m.off < 90 && !met.has(c.who.id)) met.set(c.who.id, m.teams.map((t) => `${t.team} ${t.plan.name}`)); } });
    expect(met.get('b')!.length).toBeGreaterThan(1);
    expect(met.get('a')).toEqual(met.get('b'));
  });

  it('keep everybody they see when the rider leaves the friends', () => {
    const ride = new Ride([{ id: 'b', s: 600, v: 9, seed: 71 }, { id: 'a', s: 606, v: 9, seed: 72 }]), [a] = ride.all as [Computer];
    ride.go(60);
    const ids = [...a.all().keys()];
    a.shared.close();
    expect([...a.all()].map(([id, { own }]) => [id, own])).toEqual(ids.map((id) => [id, true]));
    a.traffic.update(DT, a.s, 9, [{ s: a.s, v: 9, x: 1.25 }]);
  });
});

describe('the message about the road', () => {
  const busy = () => { const ride = new Ride([{ id: 'b', s: 2400, v: 7, seed: 3 }, { id: 'a', s: 2410, v: 7, seed: 4 }]); ride.go(40); return ride.all[1]!.shared.tell(false); };
  it('arrives as it was sent, down to the last shade, and is short', () => {
    const news = busy(), text = writeRoad(news), back = readRoad(text)!;
    expect(news.cars.length + news.parties.length).toBeGreaterThan(2);
    expect(isRoad(text)).toBe(true);
    expect(text.length).toBeLessThan(1600);
    expect(back.parties.map((p) => p.riders.map((r) => [r.id, r.team, r.solo]))).toEqual(news.parties.map((p) => p.riders.map((r) => [r.id, r.team, r.solo])));
    for (const [i, c] of back.cars.entries()) { expect(Math.floor(c.look * 2 ** 31)).toBe(Math.floor(news.cars[i]!.look * 2 ** 31)); expect(c.s).toBeCloseTo(news.cars[i]!.s, 1); }
    // Handed on by somebody else it is still the same.
    expect(writeRoad(back)).toBe(text);
  });
  it('is left out if no game could have sent it', () => {
    const good = JSON.parse(writeRoad(busy())) as unknown[], car = ['abcde1', 0, 0, 0, 0, 'k3j', 100, 1.5, 9, 0, 1.1, 0], man = ['abcde2', 0, -1, 0, 0, 0, -1, 'k3j', 100, 1.5, 9, 0, 9, 200, 90, 0], group = (...r: unknown[]) => ['abcde3', 0, 1, 0, r];
    const say = (cars: unknown, parties: unknown = []) => readRoad(JSON.stringify([...good.slice(0, 5), cars, parties])), but = (of: unknown[], i: number, v: unknown) => of.map((q, k) => (k === i ? v : q));
    expect(say([car], [group(man)])).not.toBeNull();
    for (const [i, v] of [[0, '<b>'], [0, 7], [1, -1], [1, 0.5], [2, 3], [2, 1], [3, 32], [4, 2], [5, 'zzzzzzz'], [5, 5], [6, -1], [6, 1e9], [7, 90], [8, 90], [8, null], [9, 'x'], [10, 9], [11, -1]] as const) expect(say([but(car, i, v)]), `car ${i} ${String(v)}`).toBeNull();
    for (const [i, v] of [[0, ''], [1, 32], [2, 9], [3, 3], [4, 3], [5, 4], [6, -2], [7, '-1'], [8, -5], [10, -1], [13, 1e5], [15, 9]] as const) expect(say([], [group(but(man, i, v))]), `rider ${i} ${String(v)}`).toBeNull();
    // Too many, none, two with one name, together but not the same way, and no message at all.
    expect(say(Array.from({ length: 17 }, (_, i) => but(car, 0, `abcd${i}`)))).toBeNull();
    expect(say([], [group()])).toBeNull();
    expect(say([car, car])).toBeNull();
    expect(say([], [group(man, but(but(man, 0, 'abcde9'), 1, 1))])).toBeNull();
    for (const t of ['["road"', '["road"]', '["road",1,0,1,1,[],[],[]]', '["road",2,0,1,1,[],[]]', '["road",1,9,1,1,[],[]]', `["road",1,0,1,1,[],[],"${'x'.repeat(6000)}"]`, 7, null, undefined, '[]']) expect(readRoad(t)).toBeNull();
  });
});
