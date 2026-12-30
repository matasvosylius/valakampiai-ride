/**
 * Riding with friends: the site only brings them together. Where everybody is on the road goes straight from browser to browser (src/friends/link.ts).
 * api/friends.mjs hands Vercel's requests to this, vite.config.ts those of the game while it is being worked on.
 *
 * A ride is six letters and digits, and whoever has them can come along. The site knows which browsers are in it, and has a letterbox for each: two
 * browsers that want to talk to each other first have to exchange their addresses there. Two that can't reach each other, because a network in
 * between forbids it, also leave there every two seconds where they are.
 *
 * Nobody has an account. Each browser makes up a secret key for the ride, and the others only see a digest of it, so nobody reads the letters of
 * somebody else. Names are not stored. Everything is gone within two minutes, apart from the six letters themselves: a link works for a week after
 * it was last used.
 */
import { randomInt } from 'node:crypto';
import { digest, fromEnv, knock, Refused, sentFrom } from './board.mjs';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
/** Nothing that is easily mixed up when read out: no I and 1, no O and 0, no L. */
const SIGNS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LONG = 6;
/** Most friends in one ride. Everybody talks to everybody, so every further one costs more than the one before. */
export const MOST = 8;
/** Seconds: how long a link works after its last use, a browser counts without a sign of life, a letter waits, and somebody's place on the road is kept. */
const LINK = 7 * 86_400, HERE = 90, LETTER = 90, PLACE = 60;
/** Characters: everything in one request, one letter, one place on the road, and the cars and cyclists that belong to one computer. */
const MOST_SENT = 40_000, MOST_LETTER = 8000, MOST_PLACE = 400, MOST_ROAD = 5000;
/** New rides and arrivals from one address within ten minutes, which also keeps anybody from trying out codes; and requests within ten seconds. */
const OPENS = 12, JOINS = 40, CALLS = 150;

const WORDS = ['Rides can only be shared from the game.', 'That is too much at once.', 'The game sent something the site can’t read. Reload the page and try again.'];
const GONE = 'There is no ride with this link. Links stop working a week after the last ride: ask for a new one.';

export const code = (random = randomInt) => Array.from({ length: LONG }, () => SIGNS[random(SIGNS.length)]).join('');
const isCode = (c) => typeof c === 'string' && c.length === LONG && [...c].every((x) => SIGNS.includes(x));
const isId = (id) => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id);
const isText = (t, most) => typeof t === 'string' && t.length > 0 && t.length <= most;

/** `send`: the database, or null as long as there is none; then nobody can ride together. */
export function createFriends({ send = () => fromEnv(process.env), now = Date.now, random = randomInt } = {}) {
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

  /** Too many requests from one address are turned away here, before they cost the database anything. */
  const calls = new Map();
  const hush = (request) => {
    const from = request.headers.get('x-real-ip') ?? '', c = calls.get(from);
    if (calls.size > 5000) calls.clear();
    if (!c || c.until < now()) calls.set(from, { n: 1, until: now() + 10_000 }); else if (++c.n > CALLS) throw new Refused(429, 'Too many requests. Wait a moment, then try again.');
  };

  async function open(db, request) {
    await knock(db, request, 'ride:opens', now(), OPENS);
    for (let i = 0; i < 5; i++) {
      const ride = code(random), [times] = await db([['INCR', `ride:${ride}`], ['EXPIRE', `ride:${ride}`, LINK]]);
      if (times === 1) return { ride };
    }
    throw new Refused(503, 'No free link just now. Try again.');
  }

  /**
   * Everything a browser does while it is in a ride. `join`: it has just come. `here`: a sign of life, answered with who else is there. `letters`: for
   * others, `{ to, text }`. `at` is where it is, `road` what drives there and belongs to it, and `want` the others whose place it asks for. `leave`: it
   * goes, and `at` is its last word.
   */
  async function call(db, request, o) {
    if (!isCode(o.ride) || typeof o.key !== 'string' || !/^[0-9a-f-]{36}$/.test(o.key)) throw new Refused(400, WORDS[2]);
    const ride = `ride:${o.ride}`, inside = `${ride}:in`, me = digest(`friend ${o.ride} ${o.key}`, 16), t = now();
    const letters = Array.isArray(o.letters) ? o.letters : [], want = (Array.isArray(o.want) ? o.want : []).filter(isId).slice(0, MOST);
    if (letters.length > MOST * 2 || !letters.every((l) => l && isId(l.to) && isText(l.text, MOST_LETTER)) || (o.at !== undefined && !isText(o.at, MOST_PLACE)) || (o.road !== undefined && !isText(o.road, MOST_ROAD))) throw new Refused(400, WORDS[2]);
    const place = o.at === undefined ? [] : [['SET', `${ride}:at:${me}`, JSON.stringify([t, o.at, ...(o.road === undefined ? [] : [o.road])]), 'EX', PLACE]];
    if (o.leave === true) { await db([['HDEL', inside, me], ['DEL', `${ride}:to:${me}`], ...place]); return { me }; }
    if (o.join === true) {
      await knock(db, request, 'ride:joins', now(), JOINS);
      const [known] = await db([['GET', ride]]);
      if (known === null) throw new Refused(404, GONE);
      await db([['EXPIRE', ride, LINK], ['DEL', `${ride}:to:${me}`]]);
    }
    const here = o.join === true || o.here === true, commands = [['LPOP', `${ride}:to:${me}`, MOST * 4]], asked = {};
    const ask = (name, command) => { asked[name] = commands.push(command) - 1; };
    for (const l of letters) commands.push(['RPUSH', `${ride}:to:${l.to}`, JSON.stringify({ from: me, text: l.text })], ['EXPIRE', `${ride}:to:${l.to}`, LETTER]);
    commands.push(...place);
    if (want.length) ask('places', ['MGET', ...want.map((id) => `${ride}:at:${id}`)]);
    // First they are in, then they look who else is: of two who come at the same moment at least one sees the other.
    if (here) { commands.push(['HSET', inside, me, String(t)], ['EXPIRE', inside, HERE + 30]); ask('riders', ['HGETALL', inside]); }
    const out = await db(commands), read = (q) => (typeof q === 'string' ? JSON.parse(q) : q), answer = { me, letters: (out[0] ?? []).map(read) };
    if (want.length) answer.at = Object.fromEntries(out[asked.places].flatMap((p, i) => { if (!p) return []; const [when, text, ...road] = read(p); return [[want[i], [text, Math.max(0, t - when), ...road]]]; }));
    if (here) {
      const flat = out[asked.riders], riders = [], gone = [];
      for (let i = 0; i < flat.length; i += 2) if (flat[i] !== me) (t - Number(flat[i + 1]) < HERE * 1000 ? riders : gone).push(flat[i]);
      if (gone.length) await db([['HDEL', inside, ...gone]]);
      if (o.join === true && riders.length >= MOST) { await db([['HDEL', inside, me]]); throw new Refused(409, `This ride is full: ${MOST} is the most.`); }
      answer.riders = riders;
    }
    return answer;
  }

  return async (request) => {
    const db = send();
    try {
      if (request.method !== 'POST') throw new Refused(405, 'The site doesn’t know that.');
      if (!db) throw new Refused(503, 'Riding with friends is not available right now.');
      hush(request);
      const o = await sentFrom(request, MOST_SENT, WORDS);
      return json(200, o.open === true ? await open(db, request) : await call(db, request, o));
    } catch (e) {
      if (e instanceof Refused) return json(e.status, { error: e.message });
      console.error('Friends:', e instanceof Error ? e.message : e);
      return json(502, { error: 'The site can’t bring you together right now. Try again in a few minutes.' });
    }
  };
}
