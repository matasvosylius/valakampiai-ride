import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Plain JavaScript without type declarations.
import { publishes, versionOf } from '../tools/release.mjs';

const live = (v: string | null) => async () => v;
const yes = async (o: object) => ((await publishes({ stage: 'production', version: '1.2.0', live: live('1.1.0'), ...o })) as { yes: boolean }).yes;

describe('what goes live', () => {
  it('is only a version the site does not have yet', async () => {
    expect(await yes({})).toBe(true);
    expect(await yes({ live: live('1.2.0') })).toBe(false);
    // Back to an older one.
    expect(await yes({ version: '1.0.0' })).toBe(true);
    // The first of all.
    expect(await yes({ live: live(null) })).toBe(true);
  });
  it('is nothing while the site does not answer, but previews are made all the same', async () => {
    const live = async () => { throw new Error('answer 500'); };
    expect(await yes({ live })).toBe(false);
    expect(await yes({ live, stage: 'preview' })).toBe(true);
    expect(await yes({ live: async () => '1.2.0', stage: 'preview' })).toBe(true);
    // Without knowing which it is, be careful.
    expect(await yes({ live, stage: undefined })).toBe(false);
  });
  it('is read from the site', async () => {
    const asked: string[] = [], get = (status: number, text = '') => async (url: string) => { asked.push(url); return new Response(text, { status }); };
    expect(await versionOf('example.test', get(200, '1.2.0\n'))).toBe('1.2.0');
    expect(await versionOf('example.test', get(404, 'Not found'))).toBe(null);
    await expect(versionOf('example.test', get(503))).rejects.toThrow('503');
    expect(asked[0]).toBe('https://example.test/version.txt');
  });
  it('is asked for by Vercel, which gets the file it needs', () => {
    expect((JSON.parse(readFileSync('vercel.json', 'utf8')) as { ignoreCommand: string }).ignoreCommand).toBe('node tools/release.mjs');
    expect(readFileSync('.vercelignore', 'utf8')).toMatch(/^!\/tools\n\/tools\/\*\n!\/tools\/release\.mjs$/m);
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect((JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string }).version).toBe(version);
  });
});
