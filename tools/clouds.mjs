/**
 * Draws the clouds of a summer late afternoon once, as one picture for every view of the game:
 *   node tools/clouds.mjs [width] [out.webp]      about two minutes at full size; needs python3 with Pillow, like the other tools
 *
 * Three-dimensional heaps of cumulus stand on a grid around the loop, and light is followed through them from the
 * game's own sun. Nothing is taken from a photo. The picture holds no colours, only (as square roots)
 *   red   = sunlight sent towards the rider, green = light of the sky sent on, blue = how much sky the cloud hides,
 * so that the game can colour them with the same sun, sky and haze as everything else (src/world/sky.ts).
 * Left to right it goes once round the compass: atan2(south, east) from -180 to 180 degrees. Bottom to top it is the
 * height above the horizon, stretched low down, where the road shows most of the sky: (row / rows)^2 * 90 degrees.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const RAD = Math.PI / 180, EARTH = 7_400_000; // metres, a little more than the real radius because air bends light
const BASE = 1350, HIGH = 1250; // underside of the heaps above the ground, and the tallest they get
const REACH = 46_000, CELL = 30, MAP = Math.round((2 * REACH) / CELL);
const VOL = 128;

const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function sunDirection() {
  const { azimuth, elevation } = JSON.parse(readFileSync(new URL('../public/data/world.json', import.meta.url))).sun;
  const a = azimuth * RAD, h = elevation * RAD;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

/** Round bumps in three sizes, 0..1, repeating in all directions: the cauliflower of a cumulus. */
function makeBumps(out) {
  const rnd = seeded(11), layers = [4, 8, 16].map((n) => ({ n, p: Float32Array.from({ length: n ** 3 * 3 }, rnd) }));
  const f = [0, 0, 0];
  for (let z = 0, o = 0; z < VOL; z++) for (let y = 0; y < VOL; y++) for (let x = 0; x < VOL; x++, o++) {
    layers.forEach(({ n, p }, l) => {
      const s = n / VOL, px = x * s, py = y * s, pz = z * s, cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
      let best = 9;
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const q = ((((cz + k + n) % n) * n + ((cy + j + n) % n)) * n + ((cx + i + n) % n)) * 3;
        const dx = cx + i + p[q] - px, dy = cy + j + p[q + 1] - py, dz = cz + k + p[q + 2] - pz, d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      f[l] = 1 - Math.min(1, Math.sqrt(best));
    });
    out[o] = f[0] * 0.56 + f[1] * 0.29 + f[2] * 0.15;
  }
}
/** Smooth wandering noise, about 0..1, repeating. */
function makeDrift(out) {
  const rnd = seeded(5), n = 16, p = Float32Array.from({ length: n ** 3 }, rnd), n2 = 32, p2 = Float32Array.from({ length: n2 ** 3 }, rnd);
  const at = (q, m, x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k);
    const g = (a, b, c) => q[(((k + c) % m) * m + ((j + b) % m)) * m + ((i + a) % m)];
    return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w);
  };
  for (let z = 0, o = 0; z < VOL; z++) for (let y = 0; y < VOL; y++) for (let x = 0; x < VOL; x++, o++) out[o] = at(p, n, x / 8, y / 8, z / 8) * 0.65 + at(p2, n2, x / 4, y / 4, z / 4) * 0.35;
}
function sample(v, x, y, z) { // one turn of the noise per unit
  x = (x - Math.floor(x)) * VOL; y = (y - Math.floor(y)) * VOL; z = (z - Math.floor(z)) * VOL;
  const i = x | 0, j = y | 0, k = z | 0, u = x - i, w = y - j, t = z - k, M = VOL - 1;
  const i0 = i & M, i1 = (i + 1) & M, j0 = (j & M) * VOL, j1 = ((j + 1) & M) * VOL, k0 = (k & M) * VOL * VOL, k1 = ((k + 1) & M) * VOL * VOL;
  const a = v[k0 + j0 + i0] * (1 - u) + v[k0 + j0 + i1] * u, b = v[k0 + j1 + i0] * (1 - u) + v[k0 + j1 + i1] * u;
  const c = v[k1 + j0 + i0] * (1 - u) + v[k1 + j0 + i1] * u, d = v[k1 + j1 + i0] * (1 - u) + v[k1 + j1 + i1] * u;
  return (a * (1 - w) + b * w) * (1 - t) + (c * (1 - w) + d * w) * t;
}

/** Where the heaps stand: the height of their domes above the underside, in metres, on a grid of the land. */
function placeHeaps(tops, sun) {
  const rnd = seeded(2027), heaps = [], pitch = 2500;
  const k = BASE / sun[1], hole = [sun[0] * k * 1.25, sun[2] * k * 1.25]; // the sun shines through here
  for (let j = -18; j <= 18; j++) for (let i = -18; i <= 18; i++) {
    const x = (i + rnd() * 0.95) * pitch, z = (j + rnd() * 0.95) * pitch, much = rnd(), size = rnd(), group = 0.5 + 0.5 * Math.sin(x * 0.00033 + 1.7) * Math.sin(z * 0.00041 + 0.6);
    const turns = Array.from({ length: 40 }, rnd), r = 260 + 900 * size ** 1.7;
    if (much > 0.30 + 0.50 * group) continue;
    if (Math.hypot(x, z) < 2700 + r * 1.35) continue; // none right overhead
    if (Math.hypot(x - hole[0], z - hole[1]) < 2300 + r * 1.6) continue;
    heaps.push({ x, z, r, turns });
  }
  for (const h of heaps) {
    // A heap is a handful of domes, the tallest near the middle, drawn out a little by the wind.
    const n = 4 + Math.round(h.turns[0] * 7), a = 0.5 + h.turns[1] * 0.5;
    for (let q = 0; q < n; q++) {
      const t = h.turns, away = q === 0 ? 0 : Math.sqrt(t[2 + q]) * 1.05 * h.r, an = t[12 + q] * 6.283, u = Math.cos(an) * away * 1.35, v = Math.sin(an) * away * 0.75;
      const cx = h.x + u * Math.cos(a) - v * Math.sin(a), cz = h.z + u * Math.sin(a) + v * Math.cos(a);
      const r = h.r * (q === 0 ? 0.72 : 0.30 + 0.36 * t[22 + q]), tall = Math.min(HIGH - 190, r * (0.75 + 0.75 * t[32 + (q % 8)]) * (q === 0 ? 1.12 : 1) + 40);
      const i0 = Math.max(0, Math.floor((cx - r + REACH) / CELL)), i1 = Math.min(MAP - 1, Math.ceil((cx + r + REACH) / CELL)), j0 = Math.max(0, Math.floor((cz - r + REACH) / CELL)), j1 = Math.min(MAP - 1, Math.ceil((cz + r + REACH) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = ((i * CELL - REACH - cx) ** 2 + (j * CELL - REACH - cz) ** 2) / (r * r);
        if (d < 1) tops[j * MAP + i] = Math.max(tops[j * MAP + i], tall * Math.sqrt(1 - d));
      }
    }
  }
  return heaps.length;
}

function draw({ W, H, rows, tops, bumps, drift, sun, out }) {
  const domes = (x, z) => {
    const u = (x + REACH) / CELL, v = (z + REACH) / CELL, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= MAP - 1 || j >= MAP - 1) return 0;
    const a = u - i, b = v - j, o = j * MAP + i;
    return (tops[o] * (1 - a) + tops[o + 1] * a) * (1 - b) + (tops[o + MAP] * (1 - a) + tops[o + MAP + 1] * a) * b;
  };
  /** Droplets at a height above the underside, 0..1. `fine` adds the small bumps. */
  const dense = (x, h, z, fine) => {
    if (h < -60 || h > HIGH) return 0;
    const wx = (sample(drift, x / 2600, h / 2600, z / 2600) - 0.5) * 420, wz = (sample(drift, z / 2300 + 0.4, h / 2300, x / 2300) - 0.5) * 420;
    const top = domes(x + wx, z + wz);
    if (top <= 0) return 0;
    let s = top - h; // how deep inside the dome
    if (s < -170) return 0;
    const b = sample(bumps, x / 1250, h / 1250, z / 1250);
    s += (b - 0.60) * (s < 0 ? 340 : 560); // less outside, or crumbs float above the tops
    if (s < -70) return 0;
    if (fine) s += (sample(bumps, x / 171 + b, h / 171, z / 171) - 0.55) * 120 + (sample(bumps, z / 43, h / 43 + b, x / 43) - 0.55) * 26;
    // Crisp on top, ragged towards the edge below, flat underneath.
    const foot = step(-25, 55, h + (b - 0.5) * 70);
    return clamp(s / (26 + 60 * (1 - step(0, 260, h)))) * foot * (0.55 + 0.45 * step(0, 500, h));
  };
  const hg = (c, g) => (1 - g * g) / Math.pow(1 + g * g - 2 * g * c, 1.5) / 12.566;
  const THICK = 0.034, SHOTS = [24, 62, 120, 200, 310, 480, 760];
  for (let row; (row = Atomics.add(rows.taken, 0, 1)) < H;) {
    const el = ((row + 0.5) / H) ** 2 * 90 * RAD, y = Math.sin(el), flat = Math.cos(el);
    // Distance at which the line of sight reaches a height, on a round Earth.
    const reach = (h) => { const b = y * EARTH; return -b + Math.sqrt(b * b + 2 * EARTH * h); };
    const from = reach(BASE - 60), to = Math.min(reach(BASE + HIGH), REACH * 1.02);
    for (let col = 0; col < W; col++) {
      const az = ((col + 0.5) / W) * 2 * Math.PI - Math.PI, dx = Math.cos(az) * flat, dz = Math.sin(az) * flat, c = dx * sun[0] + y * sun[1] + dz * sun[2];
      const jitter = (((col * 0.7548776662 + row * 0.5698402909) % 1) + 1) % 1;
      const ph = [0, 1, 2, 3].map((i) => { const k = 0.55 ** i; return mix(hg(c, 0.80 * k), hg(c, -0.22 * k), 0.38) * 12.566 * 0.62 ** i; });
      let lit = 0, soft = 0, clear = 1;
      if (from < to) for (let t = from + jitter * 40; t < to && clear > 0.012;) {
        const x = dx * t, z = dz * t, h = y * t + (t * t * flat * flat) / (2 * EARTH) - BASE, fine = Math.max(9, t * 0.0024);
        // Long strides through empty air.
        let near = 0;
        for (const [a, b] of [[0, 0], [260, 0], [-260, 0], [0, 260], [0, -260]]) near = Math.max(near, domes(x + a, z + b));
        if (near + 200 < h || near === 0) { t += Math.max(70, fine * 2.2); continue; }
        const d = dense(x, h, z, true);
        if (d < 0.004) { t += fine * 1.5; continue; }
        const gone = Math.exp(-d * THICK * fine);
        let deep = 0, last = 0;
        for (const s of SHOTS) { const m = (s + last) / 2; deep += dense(x + sun[0] * m, h + sun[1] * m, z + sun[2] * m, s < 130) * (s - last); last = s; }
        deep *= THICK;
        let sunlit = 0;
        for (let i = 0; i < 4; i++) sunlit += ph[i] * Math.exp(-deep * 0.36 ** i);
        // Light of the open sky comes from above; the underside gets what the land sends up.
        const under = Math.max(0, domes(x, z) - h), sky = 0.30 + 0.70 * Math.exp(-under / 330) * (0.55 + 0.45 * step(0, 600, h));
        lit += clear * (1 - gone) * sunlit; soft += clear * (1 - gone) * sky; clear *= gone;
        t += fine;
      }
      if (clear < 0.02) clear = 0;
      // Far above them, thin streaks of ice.
      const t = reach(9200), X = dx * t, Z = dz * t, p = X * 0.82 + Z * 0.57, q = Z * 0.82 - X * 0.57;
      // (The noise has 16 waves to a turn, so a length of 1 / 640 km means waves of 40 km.)
      const bend = (sample(drift, p / 9.6e5, 0.31, q / 9.6e5) - 0.5) * 34000 + (sample(drift, p / 2.4e5, 0.83, q / 2.4e5) - 0.5) * 2600, w = q + bend;
      const big = sample(drift, p / 5.2e5 + 0.2, 0.7, q / 3.0e5 + 0.1), fray = (sample(drift, p / 9e4, 0.4, w / 5e4) - 0.5) * 500;
      const comb = sample(drift, p / 5.5e5, 0.1, w / 7.0e4) * 0.38 + sample(drift, p / 2.8e5 + 0.3, 0.5, (w + fray) / 2.2e4) * 0.30 + sample(drift, p / 1.2e5, 0.9, (w + fray) / 8.0e3) * 0.20 + sample(drift, p / 5.0e4, 0.2, (w + fray) / 3.2e3) * 0.12;
      const ice = step(0.42, 0.70, big) * step(0.34, 0.74, comb) * 0.55 * step(0, 0.09, y), forward = 0.62 + 2.2 * Math.max(0, c) ** 10;
      const o = ((H - 1 - row) * W + col) * 3, put = (v) => Math.round(255 * Math.sqrt(clamp(v)));
      out[o] = put((lit + clear * ice * forward) / 3); out[o + 1] = put(soft + clear * ice * 0.9); out[o + 2] = put(1 - clear * (1 - ice));
    }
    if (row % 64 === 0) parentPort.postMessage(row);
  }
}

if (isMainThread) {
  const W = Number(process.argv[2] ?? 8192), H = Math.round(W * 0.1875), file = process.argv[3] ?? 'public/assets/clouds.webp';
  const shared = (n, T = Float32Array) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));
  const tops = shared(MAP * MAP), bumps = shared(VOL ** 3), drift = shared(VOL ** 3), out = shared(W * H * 3, Uint8Array), rows = { taken: shared(1, Int32Array) }, sun = sunDirection();
  makeBumps(bumps); makeDrift(drift);
  console.log(placeHeaps(tops, sun), 'heaps');
  const began = Date.now();
  await Promise.all(Array.from({ length: cpus().length }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { W, H, rows, tops, bumps, drift, sun, out } });
    w.on('error', fail).on('exit', done);
  })));
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let j = 0; j < H; j++) { // PNG "up" filter: each row as the difference from the one above
    raw[j * (W * 3 + 1)] = 2;
    for (let i = 0; i < W * 3; i++) raw[j * (W * 3 + 1) + 1 + i] = out[j * W * 3 + i] - (j ? out[(j - 1) * W * 3 + i] : 0);
  }
  const table = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const chunk = (name, body) => {
    const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length); b.write(name, 4, 'latin1'); body.copy(b, 8);
    let c = -1; for (let i = 4; i < body.length + 8; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
    b.writeInt32BE(~c, body.length + 8); return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  const python = existsSync('tools/.venv/bin/python') ? 'tools/.venv/bin/python' : 'python3';
  execFileSync(python, ['-c', 'import io, sys; from PIL import Image; Image.open(io.BytesIO(sys.stdin.buffer.read())).save(sys.argv[1], quality=94, method=4, use_sharp_yuv=True)', file], { input: png });
  console.log(file, W, 'x', H, (statSync(file).size / 1e6).toFixed(2), 'MB,', ((Date.now() - began) / 1000).toFixed(0), 's');
} else draw(workerData);
