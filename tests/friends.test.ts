import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error The server side is plain JavaScript without type declarations.
import { pretend } from '../server/board.mjs';
// @ts-expect-error The same.
import { createFriends } from '../server/friends.mjs';
import { apart, Friend, worthTelling } from '../src/friends/friend';
import { Friends } from '../src/friends/friends';
import { codeIn } from '../src/friends/invite';
import type { Answer, World } from '../src/friends/link';
import { cleanName, read, write, type News, type Place } from '../src/friends/wire';
import { Ways } from '../src/ride/turning';
import { FakeStudio } from './studio';
import { dice, facts, route } from './traffic-ride';
import { gapText, nameClear } from '../src/ui/friends';

const L = 5268.7;
const news = (n: Partial<News> = {}): News => ({ name: 'Jonas', riding: true, s: 100, x: 1.25, v: 9, dir: 1, turn: 0, power: 200, cadence: 88, rests: false, waves: false, blows: false, bye: false, map: 'valakampiai', who: 'own', ...n });
const stamp = { t: 5000, echo: 4000, held: 20 };

describe('a message', () => {
  it('arrives as it was sent, and is short', () => {
    const n = news({ s: 1234.56, x: -1.4, v: 11.25, dir: -1, turn: 1.57, waves: true, blows: true, who: 'violet', name: 'Šarūnas Ž.' }), text = write(n, stamp);
    expect(read(text)).toEqual({ news: n, stamp });
    expect(text.length).toBeLessThan(100);
    expect(read(write(news({ riding: false, rests: true, bye: true }), stamp))!.news).toMatchObject({ riding: false, rests: true, bye: true, dir: 1 });
  });
  it('keeps the original rider numbers and adds the woman in teal at the end', () => {
    for (const [id, who] of (['own', 'vest', 'white', 'violet', 'teal'] as const).entries()) {
      const text = write(news({ who }), stamp);
      expect(JSON.parse(text)[11]).toBe(id);
      expect(read(text)?.news.who).toBe(who);
    }
  });
  it('is left out if nobody on a bike could have sent it', () => {
    const good = JSON.parse(write(news(), stamp)) as unknown[], bad = (i: number, v: unknown) => JSON.stringify(good.map((q, k) => (k === i ? v : q)));
    expect(read(JSON.stringify(good))).not.toBeNull();
    // Another version, no number, a number too large, off the road, faster than anybody, nobody one can ride as, a name with a tag, no name.
    for (const [i, v] of [[0, 2], [5, 'x'], [5, null], [5, 1e9], [6, 50], [7, 90], [9, -5], [9, 1e6], [4, 0.5], [4, 192], [4, 320], [4, 768], [4, 1024], [11, 5], [11, -1], [11, 1.5], [11, 'vest'], [12, '<b>'], [12, ''], [12, 'www.x.lt'], [12, 7]] as const) expect(read(bad(i, v)), `${i} ${String(v)}`).toBeNull();
    for (const t of ['', '{}', '[]', 'null', '[1', JSON.stringify([...good, 1]), 'x'.repeat(5000), 7, null, new ArrayBuffer(8)]) expect(read(t)).toBeNull();
  });
  it('has a name anybody may read', () => {
    expect(cleanName('  Ona   Šimkutė ')).toBe('Ona Šimkutė');
    expect(cleanName('<img src=x>')).toBe('img srcx');
    for (const n of ['a', '--', 'x'.repeat(21), 'visit www.example', 'shop.com', 5]) expect(cleanName(n)).toBeNull();
  });
});

describe('a friend on the road', () => {
  /** Somebody rides for a while and tells only what is worth telling, over a line that takes 40 to 130 ms. How far off are they shown? */
  const follow = (ride: (t: number) => { v: number; dir?: 1 | -1 }, seconds: number, from = 5000) => {
    const f = new Friend('x', L), letters: { at: number; sent: number; n: News }[] = [], dt = 1 / 60;
    let s = from, last: { news: News; at: number } | null = null, worst = 0, jump = 0, was: number | null = null, sent = 0;
    for (let i = 0; i < seconds * 60; i++) {
      const t = i * dt, { v, dir = 1 } = ride(t);
      s = (((s + dir * v * dt) % L) + L) % L;
      if (i % 12 === 0) { const n = news({ s, v, dir }); if (worthTelling(last, n, t)) { last = { news: n, at: t }; sent++; letters.push({ at: t + 0.04 + ((i * 7) % 90) / 1000, sent: t, n }); } }
      while (letters.length && letters[0]!.at <= t) { const l = letters.shift()!; f.hear(l.n, t - l.sent, t); }
      f.step(dt, t);
      if (t > 1) { worst = Math.max(worst, Math.abs(apart(f.s, s, L))); if (was !== null) jump = Math.max(jump, Math.abs(apart(was, f.s, L)) - v * dt); was = f.s; }
    }
    return { worst, jump, perSecond: sent / seconds };
  };
  it('is shown where they are, across the start line too, for a message a second', () => {
    const r = follow(() => ({ v: 10 }), 60);
    expect(r.worst).toBeLessThan(0.1);
    expect(r.jump).toBeLessThan(0.02);
    expect(r.perSecond).toBeLessThan(1.3);
  });
  it('is not far off in a sprint or when they brake', () => {
    const r = follow((t) => ({ v: t < 10 ? 8 : t < 16 ? 8 + (t - 10) * 1.2 : t < 20 ? 15.2 : Math.max(0, 15.2 - (t - 20) * 5) }), 30);
    expect(r.worst).toBeLessThan(0.9);
    expect(r.jump).toBeLessThan(0.1);
    expect(r.perSecond).toBeLessThan(5);
  });
  it('rides the other way round as well', () => { expect(follow(() => ({ v: 9, dir: -1 }), 20, 40).worst).toBeLessThan(0.1); });
  it('is no longer shown when nothing has been heard of them, but rolls on for a moment', () => {
    const f = new Friend('x', L);
    f.hear(news(), 0, 100);
    for (let t = 100; t < 103; t += 0.05) f.step(0.05, t);
    expect(f.s).toBeCloseTo(100 + 27, 0);
    expect(f.rides(103)).toBe(true);
    expect(f.rides(109)).toBe(false);
  });
  it('is not sent back by news that took a longer way', () => {
    const f = new Friend('x', L);
    f.hear(news({ s: 200 }), 0, 10);
    f.hear(news({ s: 150 }), 3, 10);
    expect(f.news!.s).toBe(200);
  });
});

/** The place for a voice in a connection. What one end sends can be heard at the other, and the last loudness stays there for a while, as in a browser. */
class FakeLine {
  currentDirection: string | null = null;
  other: FakeLine | null = null;
  private last: { timestamp: number; audioLevel: number }[] = [];
  readonly sender = { track: null as MediaStreamTrack | null, replaceTrack: async (track: MediaStreamTrack | null) => { this.sender.track = track; } };
  readonly receiver = {
    track: { kind: 'audio' },
    getSynchronizationSources: () => { const from = this.other?.sender.track; if (from) this.last = [{ timestamp: Date.now(), audioLevel: from.enabled && from.readyState === 'live' ? 0.2 : 0 }]; return this.last; },
  };
  constructor(public direction: string) {}
}

/** Two browsers' ends of a direct connection, as far as the game uses it. `works` says whether the network in between lets it through, `old` who has a page from before there were voices. */
function network(works: (a: string, b: string) => boolean, old: (who: string) => boolean) {
  const peers = new Map<string, Fake>();
  let count = 0;
  class Fake {
    sdp = `peer-${++count}`; iceGatheringState = 'complete'; connectionState = 'new'; localDescription: { sdp: string } | null = null;
    onconnectionstatechange = () => {};
    other: Fake | null = null; closed = false; line: FakeLine | null = null;
    channel = { bufferedAmount: 0, onopen: () => {}, onclose: () => {}, onmessage: (_: { data: string }) => {}, close: () => {}, send: (data: string) => { const o = this.other; if (o && !o.closed && !this.closed) setTimeout(() => { if (!o.closed) o.channel.onmessage({ data }); }, 40); } };
    constructor(readonly who: string) { peers.set(this.sdp, this); }
    addEventListener() {}
    createDataChannel() { return this.channel; }
    addTransceiver() { const line = new FakeLine('sendrecv'); if (!old(this.who)) this.line = line; return line; }
    getTransceivers() { return this.line && !old(this.who) ? [this.line] : []; }
    async createOffer() { return {}; }
    async createAnswer() { return {}; }
    async setLocalDescription() { this.localDescription = { sdp: this.sdp }; }
    async setRemoteDescription({ type, sdp }: { type: string; sdp: string }) {
      const o = peers.get(sdp);
      if (!o) throw new Error('nonsense');
      if (type === 'offer' && o.line) this.line = new FakeLine('recvonly');
      if (type !== 'answer' || !works(this.who, o.who)) return;
      Object.assign(this, { other: o }); Object.assign(o, { other: this });
      if (this.line && o.line) {
        const both = o.line.direction === 'sendrecv';
        Object.assign(this.line, { other: o.line, currentDirection: both ? 'sendrecv' : 'sendonly' }); Object.assign(o.line, { other: this.line, currentDirection: both ? 'sendrecv' : 'recvonly' });
      }
      setTimeout(() => { for (const p of [this, o as Fake]) if (!p.closed) p.channel.onopen(); }, 80);
    }
    close() { if (this.closed) return; this.closed = true; const o = this.other; if (o && !o.closed) setTimeout(() => { if (!o.closed) o.channel.onclose(); }, 40); }
  }
  return Fake;
}

describe('friends', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(Date.parse('2026-12-26T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  /** A site with its letterbox, and browsers that go there. */
  const site = (works: (a: string, b: string) => boolean = () => true, rtc: (who: string) => boolean = () => true, old: (who: string) => boolean = () => false) => {
    const kept = pretend(() => Date.now()) as unknown, serve = createFriends({ send: () => kept }) as (r: Request) => Promise<Response>, Peer = network(works, old);
    const calls: Record<string, number> = {};
    let down = false;
    const post = async (who: string, body: object) => {
      calls[who] = (calls[who] ?? 0) + 1;
      await new Promise((r) => setTimeout(r, 60));
      if (down) throw new Error('down');
      const r = await serve(new Request('https://ride.test/api/friends', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://ride.test', host: 'ride.test', 'x-real-ip': encodeURIComponent(who) }, body: JSON.stringify(body) })), said = await r.json() as Answer & { error?: string };
      if (!r.ok) throw new Error(said.error);
      return said;
    };
    let n = 0;
    const rider = (name: string, ride: string, place: Partial<Place> = {}) => {
      const studio = new FakeStudio(), at = { ...news(), riding: false, v: 0, ...place }, skew = 1e6 * ++n, world: World = { post: (b) => post(name, b), peer: () => (rtc(name) ? new Peer(name) as unknown as RTCPeerConnection : null), now: () => Date.now() - 1.7e12 + skew, hidden: () => false };
      const f = new Friends(ride, `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name, L, () => at, world, studio), heard: string[] = [];
      f.onNews = (what, who) => heard.push(`${who} ${what}`);
      return { f, at, heard, studio };
    };
    const open = async () => { const p = post('site', { open: true }) as Promise<unknown>; await vi.advanceTimersByTimeAsync(100); return (await p as { ride: string }).ride; };
    return { rider, open, calls, down: (on: boolean) => { down = on; } };
  };
  const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
  /** Everybody rides on. */
  const roll = async (riders: { at: { s: number; v: number } }[], seconds: number) => { for (let i = 0; i < seconds * 20; i++) { for (const r of riders) { r.at.s = (r.at.s + r.at.v / 20) % L; } await vi.advanceTimersByTimeAsync(50); for (const r of riders as { f?: Friends }[]) r.f?.step(0.05); } };

  it('find each other and then hardly need the site', async () => {
    const { rider, open, calls } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride), c = rider('Tomas', ride);
    void a.f.join(); await wait(5); void b.f.join(); void c.f.join();
    await wait(12);
    for (const r of [a, b, c]) { expect(r.f.count).toBe(2); expect(r.f.direct).toBe(2); }
    expect(a.heard.sort()).toEqual(['Rūta came', 'Tomas came']);
    // Whoever was there before is no news.
    expect(b.heard).not.toContain('Jonas came');
    for (const r of [a, b, c]) Object.assign(r.at, { riding: true, v: 9 });
    const before = calls['Jonas']!;
    await roll([a, b, c], 60);
    expect(calls['Jonas']! - before).toBeLessThanOrEqual(8);
    expect(a.f.rows({ s: a.at.s, back: false }).map((r) => [r.name, Math.round(r.gap!)])).toEqual([['Rūta', 0], ['Tomas', 0]]);
  });

  it('see each other through the site where there is no direct way', async () => {
    const { rider, open } = site((p, q) => ![p, q].includes('Tomas')), ride = await open();
    const a = rider('Jonas', ride, { riding: true, v: 9, s: 1000 }), b = rider('Rūta', ride, { riding: true, v: 8, s: 1100 }), c = rider('Tomas', ride, { riding: true, v: 10, s: 900 });
    void a.f.join(); await wait(1); void b.f.join(); void c.f.join();
    await roll([a, b, c], 60);
    expect([a.f.direct, b.f.direct, c.f.direct]).toEqual([1, 1, 0]);
    for (const r of [a, b, c]) for (const o of [a, b, c]) if (o !== r) expect(Math.abs(r.f.rows({ s: 0, back: false }).find((q) => q.name === (o === a ? 'Jonas' : o === b ? 'Rūta' : 'Tomas'))!.s! - o.at.s)).toBeLessThan(1.5);
  });

  /** Everybody rides on their own copy of the road, which they share if `shares` says so. */
  const roads = (riders: { f: Friends; at: { s: number; v: number } }[], shares: (i: number) => boolean) => {
    const all = riders.map((r, i) => { const ways = new Ways(route, facts, dice(500 + i)); if (shares(i)) r.f.share(ways, () => false, (slot) => slot); return { ...r, ways }; });
    return async (seconds: number, watch: (all: { ways: Ways }[]) => void = () => {}) => {
      for (let i = 0; i < seconds * 20; i++) {
        await roll(riders, 0.05);
        for (const r of all) r.ways.traffic.update(0.05, route.wrap(r.at.s), r.at.v, [{ s: route.wrap(r.at.s), v: r.at.v, x: 1.25 }], false, r.f.road(false));
        if (i % 10 === 0) watch(all);
      }
    };
  };
  /** Of what is near on the first road: how much is on the second one as well, at the same place and with the same look? */
  const alike = (a: Ways, b: Ways) => {
    const list = (w: Ways) => [...w.traffic.cars, ...w.traffic.cyclists] as unknown as { id: string; s: number; x: number; look: number }[], there = new Map(list(b).map((o) => [o.id, o]));
    const near = list(a).filter((o) => o.id && Math.abs(apart(o.s, a.traffic.at, route.length)) < 400);
    return { near: near.length, same: near.filter((o) => { const q = there.get(o.id); return q && Math.abs(apart(q.s, o.s, route.length)) < 3 && Math.abs(q.x - o.x) < 1 && Math.floor(q.look * 1e6) === Math.floor(o.look * 1e6); }).length };
  };

  it('have the same cars and cyclists around them, connected directly or through the site', async () => {
    for (const direct of [true, false]) {
      const { rider, open, calls } = site(() => direct), ride = await open(), a = rider('Jonas', ride, { riding: true, v: 9, s: 600 }), b = rider('Rūta', ride, { riding: true, v: 9, s: 606 });
      void a.f.join(); await wait(2); void b.f.join(); await wait(6);
      expect(a.f.direct).toBe(direct ? 1 : 0);
      const go = roads([a, b], () => true), sum = { near: 0, same: 0 };
      await go(6);
      const before = calls['Jonas']!;
      await go(60, ([p, q]) => { const n = alike(p!.ways, q!.ways); sum.near += n.near; sum.same += n.same; });
      expect(sum.near).toBeGreaterThan(80);
      expect(sum.same / sum.near).toBeGreaterThan(direct ? 0.97 : 0.8);
      // Not one more request than there would be without all that.
      expect(calls['Jonas']! - before).toBeLessThanOrEqual(direct ? 8 : 33);
      expect([a.f.trouble, b.f.trouble]).toEqual([null, null]);
    }
  });
  it('ride together with a page from before the road was shared', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride, { riding: true, v: 9, s: 600 }), b = rider('Rūta', ride, { riding: true, v: 9, s: 606 });
    void a.f.join(); await wait(2); void b.f.join(); await wait(6);
    await roads([a, b], (i) => i === 0)(20);
    for (const [r, o] of [[a, b], [b, a]] as const) expect(Math.abs(r.f.rows({ s: 0, back: false })[0]!.s! - o.at.s)).toBeLessThan(1.5);
  });

  it('look like the one they ride as, but no two alike', async () => {
    const { rider, open } = site(), ride = await open(), on = { riding: true, v: 9 };
    const a = rider('Jonas', ride, { ...on, who: 'own' }), b = rider('Rūta', ride, { ...on, who: 'vest' }), c = rider('Tomas', ride, { ...on, who: 'own' }), d = rider('Ona', ride, { ...on, who: 'vest' });
    for (const r of [a, b, c, d]) { void r.f.join(); await wait(3); }
    await wait(12);
    const seen = (r: typeof a) => Object.fromEntries(r.f.road(false).map((q) => [r.f.nameOf(q.slot), q.who]));
    // Tomas has chosen the same as Jonas: Jonas sees him in other clothes. Of Rūta and Ona whoever Jonas knew first keeps hers.
    expect(seen(a)).toEqual({ Rūta: 'vest', Tomas: null, Ona: null });
    expect(a.f.figures).toEqual(['vest', 'vest']);
    expect(seen(b)).toMatchObject({ Ona: null });
    expect(Object.values(seen(b)).filter((w) => w === 'own').length).toBe(1);
    // Somebody chooses again.
    c.at.who = 'white';
    await wait(3);
    expect(seen(a)).toMatchObject({ Tomas: 'white' });
  });

  it('are seen soon by the others even in a browser that can’t connect directly at all', async () => {
    const { rider, open } = site(() => true, (who) => who !== 'Tomas'), ride = await open(), a = rider('Jonas', ride), c = rider('Tomas', ride);
    void a.f.join(); await wait(8); void c.f.join();
    await wait(10);
    expect([a.f.count, c.f.count]).toEqual([1, 1]);
    // And when they leave, nobody waits for them.
    c.f.leave();
    await wait(5);
    expect(a.heard).toEqual(['Tomas came', 'Tomas went']);
  });

  it('leave with a word, or are gone after a while without one', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride), c = rider('Tomas', ride);
    for (const r of [a, b, c]) { void r.f.join(); await wait(1); }
    await wait(12);
    b.f.leave();
    await wait(1);
    expect(a.heard).toContain('Rūta went');
    expect(a.f.count).toBe(1);
    // The computer of the other one goes to sleep: from now on nothing comes from there.
    (c.f as unknown as { timer: ReturnType<typeof setInterval>; meeting: { over: boolean } }).meeting.over = true;
    clearInterval((c.f as unknown as { timer: ReturnType<typeof setInterval> }).timer);
    await wait(150);
    expect(a.f.count).toBe(0);
  });

  it('go on while the site is away, and say so only if it lasts', async () => {
    const s = site(), ride = await s.open(), a = s.rider('Jonas', ride, { riding: true, v: 9 }), b = s.rider('Rūta', ride, { riding: true, v: 9 });
    void a.f.join(); await wait(1); void b.f.join(); await wait(12);
    s.down(true);
    await roll([a, b], 90);
    expect(a.f.trouble).not.toBeNull();
    expect(a.f.rows({ s: a.at.s, back: false })[0]).toMatchObject({ name: 'Rūta', state: 'rides' });
    s.down(false);
    await roll([a, b], 40);
    expect(a.f.trouble).toBeNull();
  });

  it('hear why it doesn’t work with a wrong code', async () => {
    const { rider } = site(), r = rider('Jonas', 'ZZZZZZ').f.join(), told = expect(r).rejects.toThrow(/no ride with this link/);
    await wait(1);
    await told;
  });

  it('start beside those who ride: ahead of somebody on the move, behind somebody who stands', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride, { riding: true, v: 9, s: L - 20 });
    void a.f.join(); await wait(1); void b.f.join(); await wait(12);
    a.f.step(0.01);
    const s = a.f.beside(0)!;
    expect(s.name).toBe('Rūta');
    expect(apart(b.at.s, s.s, L)).toBeGreaterThan(50);
    expect(s.s).toBeLessThan(100);
    Object.assign(b.at, { v: 0, s: 2680, rests: true });
    await wait(2); a.f.step(0.01);
    expect(a.f.beside(2.7)!.s).toBeCloseTo(2676.5, 0);
    b.at.riding = false;
    await wait(2);
    expect(a.f.beside(0)).toBeNull();
  });

  it('are on the right side of the road also for somebody who rides the other way', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride, { riding: true, v: 9, s: 1000, x: 1.25 });
    void a.f.join(); await wait(1); void b.f.join(); await wait(12);
    a.f.step(0.01);
    expect(a.f.road(false)[0]).toMatchObject({ dir: 1, x: 1.25 });
    const there = a.f.road(true)[0]!;
    expect(there).toMatchObject({ dir: -1, x: -1.25 });
    expect(there.s + a.f.road(false)[0]!.s).toBeCloseTo(L, 6);
    expect(a.f.rows({ s: 900, back: true })[0]).toMatchObject({ towards: true });
  });

  // ---- voices

  type Rider = ReturnType<ReturnType<typeof site>['rider']>;
  /** Whom somebody hears just now, and with whom they could talk. */
  const hears = (r: Rider) => r.f.rows(null).filter((q) => q.talks).map((q) => q.name).sort().join(), voices = (r: Rider) => Object.fromEntries(r.f.rows(null).map((q) => [q.name, q.voice]));

  it('hear each other while a key is held, or all the time, and nobody who has chosen neither', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride), c = rider('Tomas', ride);
    for (const r of [a, b, c]) { void r.f.join(); await wait(1); }
    await wait(12);
    expect(voices(a)).toEqual({ Rūta: 'yes', Tomas: 'yes' });
    // Joining asks nobody for a microphone.
    expect([a, b, c].map((r) => r.studio.asked)).toEqual([0, 0, 0]);
    void a.f.voice.choose('push'); void b.f.voice.choose('open');
    await wait(1);
    expect([hears(a), hears(b), hears(c)]).toEqual(['Rūta', '', 'Rūta']);
    a.f.voice.press();
    await wait(0.5);
    expect([hears(a), hears(b), hears(c)]).toEqual(['Rūta', 'Jonas', 'Jonas,Rūta']);
    a.f.voice.release();
    await wait(1);
    expect([hears(a), hears(b), hears(c)]).toEqual(['Rūta', '', 'Rūta']);
  });

  it('hear somebody who already talks as soon as they have come', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride);
    void a.f.join(); await wait(1);
    void a.f.voice.choose('open'); await wait(1);
    void b.f.join(); await wait(12);
    expect(hears(b)).toBe('Jonas');
  });

  it('ride together with a page from before there were voices, whoever came first', async () => {
    const { rider, open } = site(undefined, undefined, (who) => who === 'Rūta'), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride, { riding: true, v: 9 }), c = rider('Tomas', ride);
    for (const r of [a, b, c]) { void r.f.join(); await wait(6); }
    await wait(12);
    for (const r of [a, b, c]) expect(r.f.direct).toBe(2);
    expect(voices(a)).toEqual({ Rūta: 'old', Tomas: 'yes' });
    expect(voices(c)).toEqual({ Rūta: 'old', Jonas: 'yes' });
    void a.f.voice.choose('open'); await wait(1);
    expect([hears(b), hears(c)]).toEqual(['', 'Jonas']);
    expect(a.f.rows(null).find((r) => r.name === 'Rūta')).toMatchObject({ state: 'rides' });
  });

  it('know when there is no direct way, and so no voice', async () => {
    // Who calls whom hangs on what the site names them, which is different in every ride. Both ends have to know it either way.
    for (let k = 0; k < 6; k++) {
      const { rider, open } = site((p, q) => ![p, q].includes('Tomas'), (who) => who !== 'Ona'), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride), c = rider('Tomas', ride), d = rider('Ona', ride), all = [a, b, c, d];
      for (const r of all) void r.f.join();
      await wait(2);
      // As long as they still try, nothing is said.
      expect(voices(a)['Tomas'] ?? null).toBeNull();
      await wait(60);
      expect(voices(a)).toEqual({ Rūta: 'yes', Tomas: 'far', Ona: 'far' });
      expect(voices(c)).toEqual({ Jonas: 'far', Rūta: 'far', Ona: 'far' });
      void c.f.voice.choose('open'); await wait(2);
      expect([hears(a), hears(b)]).toEqual(['', '']);
      for (const r of all) r.f.leave();
      await wait(1);
    }
  });

  it('are silent once somebody leaves, and the microphone is closed', async () => {
    const { rider, open } = site(), ride = await open(), a = rider('Jonas', ride), b = rider('Rūta', ride), talk: boolean[] = [];
    a.f.voice.onTalk = (on) => talk.push(on);
    void a.f.join(); await wait(1); void b.f.join(); await wait(12);
    void b.f.voice.choose('open'); await wait(1);
    expect(hears(a)).toBe('Rūta');
    expect(a.studio.playing).toBe(1);
    b.f.leave();
    expect(b.studio.open).toBe(0);
    await wait(1);
    expect(a.f.count).toBe(0);
    expect(a.studio.playing).toBe(0);
    expect(talk).toEqual([true, false]);
  });
});

describe('a link', () => {
  it('is understood in any form', () => {
    for (const t of ['https://ride.test/?ride=KM4X7P', '?a=1&ride=km4x7p&b', 'KM4X7P', ' km4-x7p ', 'KM4 X7P']) expect(codeIn(t)).toBe('KM4X7P');
    for (const t of ['', 'https://ride.test/', '?ride=KM4', '?ride=KM4X7PQQ', 'hello there']) expect(codeIn(t)).toBeNull();
  });
  it('names come up as the rider gets near', () => {
    expect([200, 60, 52.5, 40, 5].map((far) => nameClear(far, false))).toEqual([0, 0, 0.5, 1, 1]);
    // Who comes the other way passes within seconds.
    expect([120, 80, 20].map((far) => nameClear(far, true))).toEqual([0, 1, 1]);
  });
  it('gaps are easy to read', () => {
    expect([2, -5, 45.4, -120, 2345].map(gapText)).toEqual(['with you', 'with you', '+45 m', '−120 m', '+2.3 km']);
  });
});
