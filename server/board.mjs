/**
 * The list of the fastest laps. api/board.mjs hands Vercel's requests to it, vite.config.ts those of the game while it is being worked on.
 *
 * GET answers with the best of this week and of all time, POST adds a lap, DELETE takes the rider's own times off again. There are no accounts:
 * each browser makes up a secret number once and sends it along. Only a digest of it is kept, which is also what tells a rider's own line in the
 * list. Kept are the name, the time with its splits around the loop, the average watts and the day. The weight is only used for the check and then forgotten.
 *
 * It also counts the metres ridden on a trainer and the people who rode them. After each lap and each ride a browser says how many more there are,
 * and whether they are its first. What each rider has ridden is added up as well, for the list of the most km, which counts in laps with parts of them.
 * Each time comes with a key and counts once, because a browser that closes before the answer is there tells it again.
 *
 * Each loop has its own times. The kilometres of all of them are added up together.
 *
 * Nobody has to give a name: without one the list calls them "Rider" and a number. Whoever wants to stay off it sends no number of their own.
 */
import { createHash } from 'node:crypto';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };
/** Everybody may see the same answer for a little while, so a busy day costs the database next to nothing. */
const SHARED = 'public, max-age=0, s-maxage=10';
const SHOWN = 20, MAX_BYTES = 1500, TRIES = 12, TRY_SECONDS = 600, WEEK_KEPT = 15 * 86_400, /** For so long the same metres are not counted again. */ HEARD = 90 * 86_400;
const RIDERS = 'board:riders', /** Full laps, from the time when nothing else counted. The metres since then come on top. */ LAPS = 'board:laps', METRES = 'board:metres', MOST = 'board:most';

// --- is this lap possible? ---

/** The same numbers as in src/ride/physics.ts and public/data/route.json; tests/board.test.ts compares them. */
export const ROAD = { length: 5268.68, crr: 0.0045, rho: 1.19, efficiency: 0.975, cda: 0.335, cdaAt: 75, cdaPower: 0.31, g: 9.81 };
/** The most that riding behind others can save of the air resistance, see MANY in src/ride/draft.ts. */
const DRAFT = 0.46;
/** Joules a flying start can bring into a lap: about what a sprint to 60 km/h leaves over at the line. */
const FLYING = 12_000;
/** A loop is cut into so many equal parts, as in src/board/compare.ts. */
export const PARTS = 20;
/**
 * The loops with a list. `seconds`: the least and the most one lap can take, and one part of it: nobody rides a whole part at 118 km/h.
 * `legs`: watts per kilogram the best in the world hold for as long as a lap takes. `drop`: only for a way that is no loop, how many metres one of its lines lies above the other. `lists`: what the names of its lists begin with.
 */
export const LOOPS = {
  valakampiai: { length: ROAD.length, seconds: [300, 3600], part: [8, 1800], legs: 7, lists: 'board' },
  ruda: { length: 31802.55, seconds: [1800, 21_600], part: [48, 10_800], legs: 6.6, lists: 'board:ruda' },
  bezdonys: { length: 20312.14, seconds: [1150, 14_400], part: [31, 7200], legs: 6.7, lists: 'board:bezdonys' },
  'ruda-plus': { length: 49358.85, seconds: [2800, 32_400], part: [75, 16_200], legs: 6.4, lists: 'board:ruda-plus' },
  treniruociu: { length: 42148, seconds: [2400, 28_800], part: [64, 14_400], legs: 6.5, drop: 11.9, lists: 'board:treniruociu' },
};
/** The game names the loop, except for the first one. Null for one that doesn't exist. */
const loopOf = (map = 'valakampiai') => (typeof map === 'string' && Object.hasOwn(LOOPS, map) ? LOOPS[map] : null);

/** The most metres to be added in one go: a little more than the longest lap. The game tells of each lap as it is ridden. */
const AT_ONCE = 55_000;

const between = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;

/**
 * What is wrong with a lap, or null. A loop ends as high as it begins, so its hills cancel out. A way with two ends may be ridden either way, so whoever
 * rides it is taken to have ridden down. For a given time no way of riding meets less air than an even pace. Whoever says they were quicker than that on their watts was not.
 */
export function wrongWith({ map, seconds, watts, riderKg, bikeKg, parts }) {
  const loop = loopOf(map);
  if (!loop || !between(seconds, ...loop.seconds) || !between(watts, 20, 700) || !between(riderKg, 30, 200) || !between(bikeKg, 3, 40)) return 'numbers';
  if (!Array.isArray(parts) || parts.length !== PARTS || !parts.every((p) => between(p, ...loop.part)) || Math.abs(parts.reduce((a, p) => a + p, 0) - seconds) > 1) return 'numbers';
  if (watts / riderKg > loop.legs) return 'legs';
  const { crr, rho, efficiency, cda, cdaAt, cdaPower, g } = ROAD, { length, drop = 0 } = loop, v = length / seconds;
  const rolling = crr * (riderKg + bikeKg) * g * length, air = 0.5 * rho * cda * (riderKg / cdaAt) ** cdaPower * (1 - DRAFT) * v * v * length;
  return watts * efficiency * seconds + FLYING + (riderKg + bikeKg) * g * drop < rolling + air ? 'time' : null;
}

/** Letters, digits and a few marks, 2 to 20 of them, or null. */
export function cleanName(given) {
  if (typeof given !== 'string') return null;
  const name = given.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’_-]/gu, '').replace(/\s+/g, ' ').trim();
  const long = [...name].length;
  return long >= 2 && long <= 20 && /[\p{L}\p{N}]/u.test(name) && !/www\.|\.(com|lt|net|org|io|ru)\b/i.test(name) ? name : null;
}

/** What the list calls somebody who has given no name: always the same, and nothing they could be recognised by. */
export const nameOf = (who, name) => name || `Rider ${1000 + (parseInt(who.slice(0, 8), 16) % 9000)}`;

// --- where the times are kept ---

/** Monday of the week in Vilnius, as in "2026-12-21". */
export function weekOf(now) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** Runs Redis commands in one go. `send` takes a list of commands and gives back a list of answers. */
export const redis = (url, token) => async (commands) => {
  const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(commands), signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`The database answered ${res.status}.`);
  return (await res.json()).map((r) => { if (r.error) throw new Error('The database refused a command.'); return r.result; });
};

/** The same few commands in memory: for tests, and for the game while it is being worked on. */
export function pretend(now = Date.now) {
  const sets = new Map(), hashes = new Map(), counts = new Map(), lists = new Map(), texts = new Map(), ends = new Map();
  /** Forgets what has run out. */
  const fresh = (k) => { if ((ends.get(k) ?? Infinity) <= now()) for (const m of [sets, hashes, lists, texts, ends]) m.delete(k); };
  const get = (m, k) => m.get(k) ?? m.set(k, new Map()).get(k), sorted = (k, up = true) => { const all = [...get(sets, k)].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)); return up ? all : all.reverse(); };
  const run = ([c, k, ...a]) => {
    fresh(k);
    if (c === 'SET') { if (a[3] === 'NX' && texts.has(k)) return null; texts.set(k, a[0]); ends.set(k, now() + a[2] * 1000); return 'OK'; }
    if (c === 'MGET') return [k, ...a].map((q) => { fresh(q); return texts.get(q) ?? null; });
    if (c === 'DEL') { for (const q of [k, ...a]) for (const m of [sets, hashes, lists, texts, ends]) m.delete(q); return 1; }
    if (c === 'HGETALL') return [...(hashes.get(k) ?? [])].flat();
    if (c === 'RPUSH') { const l = lists.get(k) ?? []; lists.set(k, l); return l.push(...a); }
    if (c === 'LPOP') { const l = lists.get(k) ?? [], out = l.splice(0, a[0]); if (!l.length) { lists.delete(k); ends.delete(k); } return out.length ? out : null; }
    if (c === 'ZADD') { const [, , ms, who] = a, s = get(sets, k), was = s.get(who); if (was !== undefined && was <= ms) return 0; s.set(who, ms); return 1; }
    if (c === 'ZINCRBY') { const n = (get(sets, k).get(a[1]) ?? 0) + a[0]; get(sets, k).set(a[1], n); return String(n); }
    if (c === 'ZRANGE') return sorted(k, !a.includes('REV')).slice(a[0], a[1] + 1).flatMap(([who, ms]) => [who, String(ms)]);
    if (c === 'ZRANK' || c === 'ZREVRANK') { const i = sorted(k, c === 'ZRANK').findIndex(([who]) => who === a[0]); return i < 0 ? null : i; }
    if (c === 'ZSCORE') { const v = get(sets, k).get(a[0]); return v === undefined ? null : String(v); }
    if (c === 'ZREM') return Number(get(sets, k).delete(a[0]));
    if (c === 'HSET') { get(hashes, k).set(a[0], a[1]); return 1; }
    if (c === 'HSETNX') { if (get(hashes, k).has(a[0])) return 0; get(hashes, k).set(a[0], a[1]); return 1; }
    if (c === 'HMGET') return a.map((f) => get(hashes, k).get(f) ?? null);
    if (c === 'HDEL') return a.filter((f) => get(hashes, k).delete(f)).length;
    if (c === 'INCR') { const was = counts.get(k), n = was && was.until > now() ? was.n + 1 : 1; counts.set(k, { n, until: n === 1 ? Infinity : was.until }); return n; }
    if (c === 'INCRBY') { const n = (counts.get(k)?.n ?? 0) + a[0]; counts.set(k, { n, until: Infinity }); return n; }
    if (c === 'GET') { const n = counts.get(k); return n && n.until > now() ? String(n.n) : null; }
    if (c === 'EXPIRE' && (hashes.has(k) || lists.has(k))) { ends.set(k, now() + a[0] * 1000); return 1; }
    if (c === 'EXPIRE') { const n = counts.get(k); if (n && (a[1] !== 'NX' || n.until === Infinity)) n.until = now() + a[0] * 1000; return 1; }
    throw new Error(`Unknown command ${c}`);
  };
  return async (commands) => commands.map(run);
}

/** Vercel gives the database's address and key under these names once it is connected to the project. */
export function fromEnv(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? redis(url, token) : null;
}

/** The first `n` of a list. */
export async function best(send, list, n = SHOWN) {
  const [flat] = await send([['ZRANGE', list, 0, n - 1, 'WITHSCORES']]), rows = [];
  for (let i = 0; i < flat.length; i += 2) rows.push({ who: flat[i], ms: Number(flat[i + 1]) });
  if (!rows.length) return [];
  const [notes] = await send([['HMGET', `${list}:notes`, ...rows.map((r) => r.who)]]);
  return rows.map(({ who, ms }, i) => {
    const note = typeof notes[i] === 'string' ? JSON.parse(notes[i]) : notes[i] ?? {};
    return { who, name: nameOf(who, note.name), seconds: ms / 1000, watts: note.watts ?? null, day: note.day ?? null, parts: note.parts ?? null };
  });
}

/** With one decimal. */
const kmOf = (laps) => Math.round((laps * ROAD.length) / 100) / 10, tenth = (laps) => Math.round(laps * 10) / 10;

/** What everybody has ridden together, in laps of the first loop. */
const together = async (send) => { const [laps, metres] = await send([['GET', LAPS], ['GET', METRES]]); return Number(laps ?? 0) + Number(metres ?? 0) / ROAD.length; };

/** Who has ridden the most. */
export async function most(send, n = SHOWN) {
  const [flat] = await send([['ZRANGE', MOST, 0, n - 1, 'REV', 'WITHSCORES']]), rows = [];
  for (let i = 0; i < flat.length; i += 2) rows.push({ who: flat[i], laps: Number(flat[i + 1]) });
  if (!rows.length) return [];
  const [names] = await send([['HMGET', `${MOST}:notes`, ...rows.map((r) => r.who)]]);
  return rows.map(({ who, laps }, i) => ({ who, name: nameOf(who, names[i]), laps: tenth(laps), km: kmOf(laps) }));
}

/** The times of one loop: this week's and those of all time. */
const timesOf = ({ lists }, now) => [`${lists}:week:${weekOf(now)}`, `${lists}:all`];
const everyTime = (now) => Object.values(LOOPS).flatMap((loop) => timesOf(loop, now));

/** Takes one rider off all lists. */
export const remove = (send, who, now) => send([MOST, ...everyTime(now)].flatMap((list) => [['ZREM', list, who], ['HDEL', `${list}:notes`, who]]));

// --- requests ---

export class Refused extends Error { constructor(status, text) { super(text); this.status = status; } }
export const digest = (text, long) => createHash('sha256').update(text).digest('hex').slice(0, long);

const UNREAD = 'The game sent something the list can’t read. Reload the page and try again.';
const WRONG = {
  numbers: 'This lap can’t go on the list: its numbers don’t add up.',
  legs: 'This lap can’t go on the list: nobody holds that many watts for their weight. Check your weight in the settings, and calibrate the trainer.',
  time: 'This lap can’t go on the list: it is quicker than those watts allow.',
};

/** What the game has sent, up to `most` characters. `words`: what to say to anybody else, to too much and to nonsense. */
export async function sentFrom(request, most = MAX_BYTES, words = ['Times can only be added from the game.', 'That is too much for one lap.', UNREAD]) {
  // Only the game itself may add times, not another site somebody happens to visit.
  const from = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!from || !URL.canParse(from) || new URL(from).host !== host || !/^application\/json\b/.test(request.headers.get('content-type') ?? '')) throw new Refused(403, words[0]);
  const text = await request.text();
  if (text.length > most) throw new Refused(413, words[1]);
  let o;
  try { o = JSON.parse(text); } catch { o = null; }
  if (!o || typeof o !== 'object') throw new Refused(400, words[2]);
  return o;
}

/** `who` is what the lists know of a rider. */
function lapOf(o) {
  if (typeof o.id !== 'string' || !/^[0-9a-f-]{36}$/.test(o.id)) throw new Refused(400, UNREAD);
  return { ...o, who: digest(`rider ${o.id}`, 16) };
}

/** Counts how often somebody comes to the same door. Their address is only kept as a digest, and only for these ten minutes. */
export async function knock(db, request, door, now, tries = TRIES) {
  const key = `${door}:${digest(`${weekOf(now)} ${request.headers.get('x-real-ip') ?? ''}`, 24)}`, [times] = await db([['INCR', key], ['EXPIRE', key, TRY_SECONDS, 'NX']]);
  if (times > tries) throw new Refused(429, 'Too many tries. Wait ten minutes, then try again.');
}

/** `send`: the database, or null as long as there is none; then the game leaves the list out. */
export function createBoard({ send = () => fromEnv(process.env), now = Date.now } = {}) {
  const json = (status, body, cache = 'no-store') => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, 'Cache-Control': cache } });

  async function count(db, request, sent) {
    const who = sent.id === undefined ? null : lapOf(sent).who, { metres, key } = sent;
    if (metres !== undefined && !(Number.isInteger(metres) && between(metres, 1, AT_ONCE))) throw new Refused(400, UNREAD);
    if (key !== undefined && !(typeof key === 'string' && /^[0-9a-f-]{36}$/.test(key))) throw new Refused(400, UNREAD);
    await knock(db, request, 'board:counts', now());
    // Pages from before there were keys send none, and tell everything once.
    const mark = key && `board:heard:${digest(key, 24)}`, fresh = !mark || (await db([['SET', mark, '1', 'EX', HEARD, 'NX']]))[0] !== null;
    try {
      // A page that was opened before parts of laps counted only says that there was another lap.
      const more = metres === undefined ? 1 : metres / ROAD.length, laps = fresh && who ? await believed(db, sent.laps, more) : 0;
      const work = [
        ...(fresh ? [metres === undefined ? ['INCR', LAPS] : ['INCRBY', METRES, metres], ...(sent.first === true ? [['INCR', RIDERS]] : []), ...(who ? [['HSETNX', `${MOST}:notes`, who, '']] : []), ...(laps ? [['ZINCRBY', MOST, laps, who]] : [])] : []),
        ...(who ? [['ZSCORE', MOST, who], ['HMGET', `${MOST}:notes`, who]] : []),
      ], said = work.length ? await db(work) : [];
      if (!who) return { counted: true };
      const [all, [name]] = said.slice(-2);
      return { counted: true, who, name: nameOf(who, name), laps: tenth(Number(all ?? 0)), km: kmOf(Number(all ?? 0)) };
    } catch (e) {
      // It has not been counted, so the next try has to.
      if (mark && fresh) await db([['DEL', mark]]).catch(() => null);
      throw e;
    }
  }

  /** Nobody has ridden more than everybody together. `more`: what everybody has ridden more by now. */
  const believed = async (db, laps, more = 0) => (between(laps, 0, 1e6) ? Math.min(laps, (await together(db)) + more) : 0);
  /** Pages from before the kilometres went by themselves send them along with a lap. */
  async function credit(db, who, laps) {
    const n = await believed(db, laps);
    if (n) await db([['ZINCRBY', MOST, n, who]]);
  }

  const chosen = (given) => { const name = cleanName(given); if (!name) throw new Refused(400, 'Choose a name of 2 to 20 letters or digits.'); return name; };

  /** Puts a name to what is on the lists already. */
  async function rename(db, request, sent) {
    const { who } = lapOf(sent), name = chosen(sent.name);
    await knock(db, request, 'board:tries', now());
    const lists = everyTime(now()), notes = await db(lists.map((list) => ['HMGET', `${list}:notes`, who])), [there] = await db([['HMGET', `${MOST}:notes`, who]]);
    if (there[0] === null) throw new Refused(404, 'You are not on the list yet. Ride a little first.');
    await db([['HSET', `${MOST}:notes`, who, name], ...lists.flatMap((list, i) => {
      const note = typeof notes[i][0] === 'string' ? JSON.parse(notes[i][0]) : notes[i][0];
      return note ? [['HSET', `${list}:notes`, who, JSON.stringify({ ...note, name })]] : [];
    })]);
    return { who, name };
  }

  async function add(db, request, sent) {
    const lap = lapOf(sent), given = lap.name === undefined ? null : chosen(lap.name), wrong = wrongWith(lap);
    if (wrong) throw new Refused(422, WRONG[wrong]);
    await knock(db, request, 'board:tries', now());
    const name = given ?? ((await db([['HMGET', `${MOST}:notes`, lap.who]]))[0][0] || '');
    const lists = timesOf(loopOf(lap.map), now()), [week, all] = lists, ms = Math.round(lap.seconds * 1000), note = JSON.stringify({ name, watts: Math.round(lap.watts), day: new Date(now()).toISOString().slice(0, 10), parts: lap.parts.map((p) => Math.round(p * 10) / 10) });
    const better = await db(lists.map((list) => ['ZADD', list, 'LT', 'CH', ms, lap.who]));
    await db([...lists.flatMap((list, i) => (better[i] ? [['HSET', `${list}:notes`, lap.who, note]] : [])), ['EXPIRE', week, WEEK_KEPT], ['EXPIRE', `${week}:notes`, WEEK_KEPT]]);
    await db([['HSET', `${MOST}:notes`, lap.who, name]]);
    await credit(db, lap.who, lap.laps);
    const [inWeek, inAll, stands, laps] = await db([['ZRANK', week, lap.who], ['ZRANK', all, lap.who], ['ZSCORE', all, lap.who], ['ZSCORE', MOST, lap.who]]);
    return { who: lap.who, name: nameOf(lap.who, name), week: inWeek + 1, all: inAll + 1, best: Number(stands) / 1000, better: !!better[1], laps: tenth(Number(laps ?? 0)), km: kmOf(Number(laps ?? 0)) };
  }

  return async (request) => {
    const db = send();
    try {
      if (request.method === 'GET') {
        if (!db) return json(200, { on: false });
        const lists = timesOf(loopOf(new URL(request.url).searchParams.get('map') ?? undefined) ?? LOOPS.valakampiai, now()), week = await best(db, lists[0]), all = await best(db, lists[1]), [riders] = await db([['GET', RIDERS]]);
        return json(200, { on: true, week, all, most: await most(db), riders: Number(riders ?? 0), laps: await together(db) }, SHARED);
      }
      if (!db) throw new Refused(503, 'The list is not available right now.');
      if (request.method === 'POST') { const sent = await sentFrom(request); return json(200, await (sent.rode === true ? count : sent.rename === true ? rename : add)(db, request, sent)); }
      if (request.method === 'DELETE') { await remove(db, lapOf(await sentFrom(request)).who, now()); return json(200, { removed: true }); }
      throw new Refused(405, 'The list doesn’t know that.');
    } catch (e) {
      if (e instanceof Refused) return json(e.status, { error: e.message });
      console.error('Fastest laps:', e instanceof Error ? e.message : e);
      return json(502, { error: 'The list can’t be reached right now. Try again in a few minutes.' });
    }
  };
}
