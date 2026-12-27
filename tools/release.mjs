/**
 * Vercel runs this before it builds the site (`ignoreCommand` in vercel.json): exit code 1 goes on, 0 leaves the site as it is.
 * The site is only built for a new version, so a merge to `main` alone changes nothing for the riders. See docs/ONLINE.md.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** `live`: gives the version the site has now, null if it has none yet. */
export async function publishes({ stage, version, live }) {
  if (stage && stage !== 'production') return { yes: true, why: 'A preview, not the site itself.' };
  let now;
  try { now = await live(); } catch (e) { return { yes: false, why: `The site doesn't say which version it has (${e.message}), so it stays as it is. Redeploy to try again.` }; }
  if (now === version) return { yes: false, why: `The site has version ${version} already. Raise it in package.json to publish.` };
  return { yes: true, why: `Version ${version} takes the place of ${now ?? 'a site without a version'}.` };
}

/** The build writes it there, see vite.config.ts. */
export async function versionOf(site, get = fetch) {
  const r = await get(`https://${site}/version.txt`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`answer ${r.status}`);
  return (await r.text()).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { version, homepage } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(homepage).host;
  const { yes, why } = await publishes({ stage: process.env.VERCEL_ENV, version, live: () => versionOf(site) });
  console.log(why);
  process.exitCode = yes ? 1 : 0;
}
