import { describe, expect, it } from 'vitest';
import { appAround, wayOut } from '../src/loading/inside';
import { closedBefore, startLight } from '../src/world/crash';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', PIXEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 9';
const SAFARI = `${IPHONE} Version/18.3 Mobile/15E148 Safari/604.1`, CHROME = `${PIXEL}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36`;

describe('the browser inside another app', () => {
  it('is known by its name', () => {
    expect(appAround(`${IPHONE} Mobile/15E148 [LinkedInApp]/9.31.1`, false)).toBe('LinkedIn');
    expect(appAround(`${PIXEL}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 [LinkedInApp]/4.1.1`, false)).toBe('LinkedIn');
    expect(appAround(`${IPHONE} Mobile/22D63 Instagram 361.0.0 (iPhone15,2; iOS 18_3)`, false)).toBe('Instagram');
    expect(appAround(`${IPHONE} Mobile/22D63 [FBAN/FBIOS;FBAV/494.0;FBBV/1]`, false)).toBe('Facebook');
  });
  it('is found without a name as well', () => {
    expect(appAround(`${IPHONE} Mobile/15E148`, false)).toBe('this app');
    expect(appAround(`${PIXEL}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36`, false)).toBe('this app');
  });
  it('is not mistaken for a real one', () => {
    expect(appAround(SAFARI, false)).toBeNull();
    expect(appAround(CHROME, false)).toBeNull();
    expect(appAround(`${IPHONE} CriOS/142.0.0.0 Mobile/15E148 Safari/604.1`, false)).toBeNull();
    expect(appAround(`${IPHONE} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`, false)).toBeNull();
    expect(appAround('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36', false)).toBeNull();
    expect(appAround('LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)', false)).toBeNull(); // makes the picture of a link
    expect(appAround(`${IPHONE} Mobile/15E148`, true)).toBeNull(); // the game on the home screen
  });
  it('has a way out', () => {
    expect(wayOut(SAFARI, 'https://a.lt/?x=1')).toBe('x-safari-https://a.lt/?x=1');
    expect(wayOut(CHROME, 'https://a.lt/')).toBe('intent:https://a.lt/#Intent;end');
  });
  it('asks about an earlier crash without leaving a note of its own', () => {
    const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }, day = 86_400_000;
    expect(closedBefore(s, 1000 * day)).toBe(false);
    expect(m.size).toBe(0);
    startLight(s, 1000 * day); // the ride begins and is closed from outside
    expect(closedBefore(s, 1001 * day)).toBe(true);
    expect(closedBefore(s, 1007 * day)).toBe(true);
    expect(closedBefore(s, 1009 * day)).toBe(false); // offered again
  });
});
