import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { LONG, PACKED, pack } from './src/world/pack';

const PUBLIC = fileURLToPath(new URL('./public', import.meta.url));
const read = (url: string) => readFileSync(PUBLIC + url);
/** Changes whenever the file does, so that browsers may keep a file for ever and still get the next version. */
const mark = (file: Uint8Array) => createHash('sha1').update(file).digest('hex').slice(0, 10);

/**
 * Where the game finds its files (src/world/textures.ts): `url` for the file itself, `high:url`, `medium:url` and `low:url` for the smaller
 * copies made by tools/shrink.py, `pack:url` for raw numbers packed by the build. While developing only the copies are listed.
 */
function addresses(build: boolean): Record<string, string> {
  const out: Record<string, string> = {}, marked = (url: string, of = url) => (build ? `${url}?v=${mark(read(of))}` : url);
  const variants = existsSync(`${PUBLIC}/assets/variants.json`) ? JSON.parse(String(read('/assets/variants.json'))) as Record<string, Record<string, string>> : {};
  for (const [url, { of, ...sets }] of Object.entries(variants)) {
    if (mark(read(url)) !== of) { console.warn(`${url} has changed since its smaller copies were made, so they are left out. Run tools/shrink.py again.`); continue; }
    for (const [set, copy] of Object.entries(sets)) out[`${set}:${url}`] = marked(copy);
  }
  if (!build) return out;
  for (const dir of ['/data', '/assets', '/assets/tex', '/assets/overview', ...Object.keys(LONG).flatMap((loop) => [`/data/${loop}`, `/assets/overview/${loop}`]), '/assets/models/fern_02', '/assets/models/fern_02/textures'])
    for (const f of readdirSync(PUBLIC + dir, { withFileTypes: true })) if (f.isFile() && !f.name.startsWith('.') && f.name !== 'variants.json') out[`${dir}/${f.name}`] = marked(`${dir}/${f.name}`);
  for (const url of Object.keys(PACKED)) out[`pack:${url}`] = marked(`${url}.pack`, url);
  return out;
}

/** The trees of the map lie in squares of 300 m (`squareOf` in src/overview/crowns.ts); `half` is half the width of the land they stand on. In order from west to east within each square they pack a third smaller. */
function sorted(trees: Uint8Array, half: number): Uint8Array {
  const n = trees.length / 8, u = new Uint16Array(trees.slice().buffer), out = new Uint8Array(trees.length), side = (v: number) => Math.floor(((v / 65535) * 2 * half) / 300), square = (i: number) => side(65535 - u[i * 4 + 1]!) * 64 + side(u[i * 4]!);
  Array.from({ length: n }, (_, i) => i).sort((a, b) => square(a) - square(b) || u[a * 4]! - u[b * 4]!).forEach((from, to) => out.set(trees.subarray(from * 8, from * 8 + 8), to * 8));
  return out;
}

/** What Vercel runs from api/: here it lives in this process, with a database in memory that is empty again after the next start. For `npm run dev`, and for trying out the finished site with `vite preview`. */
const servers = (): Plugin => {
  type Answer = (r: Request) => Promise<Response>;
  const serve = async (middlewares: Connect.Server) => {
    // @ts-expect-error The server side is plain JavaScript without type declarations.
    const { createBoard, pretend } = await import('./server/board.mjs') as { createBoard(o: { send: () => unknown }): Answer; pretend(): unknown };
    // @ts-expect-error The same.
    const { createFriends } = await import('./server/friends.mjs') as { createFriends(o: { send: () => unknown }): Answer };
    const kept = pretend(), send = () => kept;
    for (const [url, answer] of [['/api/board', createBoard({ send })], ['/api/friends', createFriends({ send })]] as const) middlewares.use(url, (req, res) => void (async () => {
      const parts: Buffer[] = [];
      for await (const p of req) parts.push(p as Buffer);
      const r = await answer(new Request(`http://${req.headers.host}${req.originalUrl ?? url}`, { method: req.method, headers: req.headers as Record<string, string>, ...(parts.length ? { body: Buffer.concat(parts) } : {}) }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(await r.text());
    })());
  };
  return { name: 'servers', configureServer: (s) => serve(s.middlewares), configurePreviewServer: (s) => serve(s.middlewares) };
};

const { version: VERSION } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Says which version the site has. tools/release.mjs asks for it before the next one is built. */
const version = (): Plugin => ({
  name: 'version', apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.txt', source: `${VERSION}\n` }); },
});

interface Rule { source: string; has?: { type: string; key: string }[]; headers: { key: string; value: string }[] }

/** What the finished site needs beyond Vite's own work. */
const site = (): Plugin => ({
  name: 'site',
  generateBundle() {
    for (const [url, columns] of Object.entries(PACKED)) {
      const raw = new Uint8Array(read(url));
      this.emitFile({ type: 'asset', fileName: `${url.slice(1)}.pack`, source: gzipSync(pack(url.includes('overview') ? sorted(raw, (JSON.parse(readFileSync(PUBLIC + url.replace('trees.bin', 'overview.json'), 'utf8')) as { woods: number }).woods) : raw, columns), { level: 9 }) });
    }
  },
  // The loading screen shows the version. Link previews want a whole address: Vercel tells the build which one the site has.
  transformIndexHtml: (html) => html.replaceAll('%VERSION%', VERSION).replaceAll('%SITE%', process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : ''),
  // The page with the other map (src/over/link.ts) gets a process of its own while developing, too.
  configureServer: (server) => { server.middlewares.use((req, res, next) => { if (new URL(req.url ?? '/', 'http://localhost').searchParams.has('side')) res.setHeader('Document-Isolation-Policy', 'isolate-and-credentialless'); next(); }); },
  // `vite preview` answers with the same headers as Vercel will, so that what they forbid shows up here first.
  configurePreviewServer(server) {
    const { headers } = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers: Rule[] };
    server.middlewares.use((req, res, next) => {
      const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost');
      for (const r of headers) if (new RegExp(`^${r.source}$`).test(pathname) && (r.has ?? []).every((h) => h.type === 'query' && searchParams.has(h.key))) for (const h of r.headers) res.setHeader(h.key, h.value);
      next();
    });
  },
});

export default defineConfig(({ command }) => ({
  plugins: [site(), servers(), version()],
  define: { __FILES__: JSON.stringify(addresses(command === 'build')) },
  server: {
    host: 'localhost',
    port: Number(process.env.PORT ?? 5173),
    strictPort: true,
    // Extra test servers don't reload themselves while files are being edited.
    hmr: process.env.NO_HMR ? false : undefined,
    proxy: {
      '/strava': {
        target: 'http://127.0.0.1:8787',
        // Riding without the Strava helper is normal, so answer for it instead of logging an error.
        configure: (proxy) => {
          proxy.removeAllListeners('error');
          proxy.on('error', (_e, req, res) => {
            if (!('writeHead' in res) || res.headersSent) return;
            res.writeHead(req.url === '/strava/status' ? 200 : 503, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ running: false, configured: false, connected: false, error: 'The Strava helper is not running. Start it with: npm run strava' }));
          });
        },
      },
    },
    watch: { ignored: ['**/tools/**', '**/data/**'] },
  },
  // Files that carry their own mark in the name go to /app, apart from the pictures in /assets, because browsers may keep them for ever.
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsDir: 'app' },
  // Some tests ride for hours, which takes seconds when several run side by side.
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], environment: 'node', testTimeout: 30_000 },
}));
