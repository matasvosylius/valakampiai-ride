import { beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error The server side is plain JavaScript without type declarations.
import * as board from '../server/board.mjs';
// @ts-expect-error The same.
import * as server from '../server/friends.mjs';

type Send = (c: unknown[][]) => Promise<unknown[]>;
const { pretend } = board as { pretend(now?: () => number): Send };
const { createFriends, code, MOST } = server as { createFriends(o: object): (r: Request) => Promise<Response>; code(): string; MOST: number };

let now = 0, commands = 0;
let site: (r: Request) => Promise<Response>;
beforeEach(() => {
  now = Date.parse('2026-12-26T10:00:00Z');
  commands = 0;
  const kept = pretend(() => now), send: Send = (c) => { commands += c.length; return kept(c); };
  site = createFriends({ send: () => send, now: () => now });
});
/** Everybody has their own address unless told otherwise. */
const request = (body: unknown, { ip = '10.0.0.1', origin = 'https://ride.test', ...rest }: { ip?: string; origin?: string; method?: string } = {}) =>
  new Request('https://ride.test/api/friends', { method: 'POST', headers: { 'content-type': 'application/json', origin, host: 'ride.test', 'x-real-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body), ...rest });
interface Said { ride: string; me: string; riders: string[]; letters: { from: string; text: string }[]; at?: Record<string, [string, number, string?]>; error?: string }
const say = async (body: unknown, o = {}) => { const r = await site(request(body, o)); return { status: r.status, ...(await r.json() as Said) }; };
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const open = async () => (await say({ open: true })).ride;
const join = (ride: string, n: number) => say({ ride, key: key(n), join: true }, { ip: `10.0.0.${n}` });

describe('a ride with friends', () => {
  it('gets a code that can be read out', () => {
    for (let i = 0; i < 300; i++) expect(code()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
  });
  it('brings together whoever has the link', async () => {
    const ride = await open(), a = await join(ride, 1), b = await join(ride, 2);
    expect(a).toMatchObject({ status: 200, riders: [] });
    expect(b.riders).toEqual([a.me]);
    expect((await say({ ride, key: key(1), here: true })).riders).toEqual([b.me]);
  });
  it('says so when there is none with that code', async () => {
    expect(await join('ZZZZZZ', 1)).toMatchObject({ status: 404 });
    expect((await say({ ride: 'ZZZ', key: key(1), join: true })).status).toBe(400);
  });
  it('is full at some point', async () => {
    const ride = await open();
    for (let i = 1; i <= MOST; i++) expect((await join(ride, i)).status).toBe(200);
    expect(await join(ride, MOST + 1)).toMatchObject({ status: 409 });
    // And whoever was turned away doesn't take up room.
    await say({ ride, key: key(1), leave: true });
    expect((await join(ride, MOST + 1)).status).toBe(200);
  });
  it('works for a week after it was last used', async () => {
    const ride = await open();
    now += 6 * 86_400_000;
    expect((await join(ride, 1)).status).toBe(200);
    now += 6 * 86_400_000;
    expect((await join(ride, 1)).status).toBe(200);
    now += 8 * 86_400_000;
    expect((await join(ride, 1)).status).toBe(404);
  });
  it('forgets whoever has gone without a word', async () => {
    const ride = await open(), a = await join(ride, 1);
    await join(ride, 2);
    now += 60_000;
    expect((await say({ ride, key: key(2), here: true })).riders).toEqual([a.me]);
    now += 60_000;
    expect((await say({ ride, key: key(2), here: true })).riders).toEqual([]);
  });
});

describe('the letterbox', () => {
  it('hands a letter to the one it is for, once', async () => {
    const ride = await open(), a = await join(ride, 1), b = await join(ride, 2), c = await join(ride, 3);
    await say({ ride, key: key(1), letters: [{ to: b.me, text: 'hello' }] });
    expect((await say({ ride, key: key(3) })).letters).toEqual([]);
    expect((await say({ ride, key: key(2) })).letters).toEqual([{ from: a.me, text: 'hello' }]);
    expect((await say({ ride, key: key(2) })).letters).toEqual([]);
    expect(c.me).not.toBe(a.me);
  });
  it('takes the letters to a full ride at once, with room for a voice in each', async () => {
    const ride = await open(), others = [];
    for (let i = 2; i <= MOST; i++) others.push((await join(ride, i)).me);
    await join(ride, 1);
    // About 2,000 characters in Chrome. Somebody with many networks has a few hundred more.
    const text = JSON.stringify({ kind: 'offer', mark: 'abcdefgh', sdp: 'a=candidate:1 1 udp 2113937151 192.168.1.20 50000 typ host\r\n'.repeat(45) });
    expect(text.length).toBeGreaterThan(2700);
    expect((await say({ ride, key: key(1), letters: others.map((to) => ({ to, text })) })).status).toBe(200);
    expect((await say({ ride, key: key(2) })).letters.map((l) => l.text)).toEqual([text]);
  });
  it('throws away what nobody fetches', async () => {
    const ride = await open(), b = await join(ride, 2);
    await say({ ride, key: key(1), letters: [{ to: b.me, text: 'hello' }] });
    now += 100_000;
    expect((await say({ ride, key: key(2) })).letters).toEqual([]);
  });
  it('is no use with the name the others see: it takes the key', async () => {
    const ride = await open(), a = await join(ride, 1);
    expect(a.me).toMatch(/^[0-9a-f]{16}$/);
    expect((await say({ ride, key: a.me })).status).toBe(400);
  });
  it('shows where those are who can’t be reached directly, and how long ago that was', async () => {
    const ride = await open(), a = await join(ride, 1), b = await join(ride, 2);
    await say({ ride, key: key(1), at: 'by the bridge', want: [b.me] });
    now += 1500;
    expect((await say({ ride, key: key(2), at: 'at the beach', want: [a.me, 'nonsense'] })).at).toEqual({ [a.me]: ['by the bridge', 1500] });
    now += 61_000;
    expect((await say({ ride, key: key(2), want: [a.me] })).at).toEqual({});
  });
  it('passes on what drives where they are, in the same message and for the same few commands', async () => {
    const ride = await open(), a = await join(ride, 1), b = await join(ride, 2), used = async (more: object) => { const was = commands; await say({ ride, key: key(1), at: 'by the bridge', want: [b.me], ...more }); return commands - was; };
    const plain = await used({});
    expect((await say({ ride, key: key(2), at: 'x', want: [a.me] })).at![a.me]).toHaveLength(2);
    expect(await used({ road: 'a red car' })).toBe(plain);
    expect((await say({ ride, key: key(2), at: 'x', want: [a.me] })).at).toEqual({ [a.me]: ['by the bridge', 0, 'a red car'] });
  });
});

describe('the site', () => {
  it('has little to do once everybody talks directly: one command for each look', async () => {
    const ride = await open();
    await join(ride, 1);
    commands = 0;
    await say({ ride, key: key(1) });
    expect(commands).toBe(1);
    await say({ ride, key: key(1), here: true });
    expect(commands).toBeLessThanOrEqual(5);
  });
  it('turns away other sites, nonsense and too much', async () => {
    const ride = await open();
    expect((await say({ open: true }, { origin: 'https://elsewhere.test' })).status).toBe(403);
    expect((await say('nonsense')).status).toBe(400);
    expect((await site(new Request('https://ride.test/api/friends'))).status).toBe(405);
    expect((await say({ ride, key: key(1), at: 'x'.repeat(401) })).status).toBe(400);
    expect((await say({ ride, key: key(1), at: 'x', road: 'x'.repeat(5001) })).status).toBe(400);
    expect((await say({ ride, key: key(1), at: 'x', road: ['x'] })).status).toBe(400);
    expect((await say({ ride, key: key(1), letters: [{ to: 'somebody', text: 'x' }] })).status).toBe(400);
    expect((await say({ ride, key: key(1), letters: [{ to: '0123456789abcdef', text: 'x'.repeat(8001) }] })).status).toBe(400);
    expect((await say({ ride, key: key(1), more: 'x'.repeat(41_000) })).status).toBe(413);
  });
  it('doesn’t let anybody try out codes', async () => {
    let status = 0, n = 0;
    while (status !== 429 && n < 100) { status = (await say({ ride: 'ZZZZZZ', key: key(1), join: true })).status; n++; }
    expect(n).toBeLessThan(60);
    // Somebody else still gets in.
    expect((await say({ open: true }, { ip: '10.0.0.77' })).status).toBe(200);
  });
  it('stops whoever asks without end', async () => {
    const ride = await open();
    await join(ride, 5);
    let last = 0;
    for (let i = 0; i < 200; i++) last = (await say({ ride, key: key(5) }, { ip: '10.0.0.5' })).status;
    expect(last).toBe(429);
    now += 11_000;
    expect((await say({ ride, key: key(5) }, { ip: '10.0.0.5' })).status).toBe(200);
  });
  it('says so without a database', async () => {
    const none = createFriends({ send: () => null });
    expect((await none(request({ open: true }))).status).toBe(503);
  });
});
