import { afterEach, describe, expect, it, vi } from 'vitest';
import { Picture, type Moment } from '../src/record/picture';

const at = (elapsed: number, company = 0, speed = 9): Moment => ({ elapsed, speed, company });

/** Stands in for the browser's canvas. The pictures are named after the order they were taken in. */
function canvases() {
  const sheets: { width: number; height: number }[] = [], waiting: (() => void)[] = [];
  let n = 0;
  vi.stubGlobal('document', {
    createElement: () => {
      const sheet = { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob(done: (b: unknown) => void) { const name = `shot ${++n}`; waiting.push(() => done(name)); } };
      sheets.push(sheet);
      return sheet;
    },
  });
  return { sheets, waiting, ready: () => { for (const f of waiting.splice(0)) f(); } };
}
const drawn = (width = 3024, height = 1890) => ({ width, height }) as HTMLCanvasElement;
afterEach(() => vi.unstubAllGlobals());

describe('the picture from the ride', () => {
  it('waits until the rider rolls', () => {
    const p = new Picture();
    expect(p.wants(at(2))).toBe(false);
    expect(p.wants(at(20, 3, 1))).toBe(false);
    expect(p.wants(at(8))).toBe(true);
  });

  it('prefers company, and never takes two within half a minute', () => {
    const c = canvases(), p = new Picture();
    p.look(drawn(), at(8)); c.ready();
    expect(p.kept).toBe('shot 1');
    p.look(drawn(), at(20, 3)); c.ready();
    expect(p.kept).toBe('shot 1');
    p.look(drawn(), at(39, 2)); c.ready();
    expect(p.kept).toBe('shot 2');
    p.look(drawn(), at(80, 1)); c.ready();
    expect(p.kept).toBe('shot 2');
    p.look(drawn(), at(120, 5)); c.ready();
    expect(p.kept).toBe('shot 3');
    // Just as good, but the ride has moved on.
    p.look(drawn(), at(200, 4)); p.look(drawn(), at(421, 3)); c.ready();
    expect(p.kept).toBe('shot 4');
  });

  it('takes few pictures on a long ride', () => {
    const c = canvases(), p = new Picture();
    let n = 0;
    for (let t = 0; t < 3600; t += 0.1) { p.look(drawn(), at(t, Math.floor(t / 7) % 5)); n += c.waiting.length; c.ready(); }
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(20);
  });

  it('keeps the shape and makes large ones smaller', () => {
    const c = canvases(), p = new Picture();
    p.look(drawn(3840, 2400), at(8));
    expect(c.sheets[0]).toMatchObject({ width: 1920, height: 1200 });
    p.look(drawn(800, 1600), at(40, 1));
    expect(c.sheets[0]).toMatchObject({ width: 800, height: 1600 });
    expect(c.sheets).toHaveLength(1);
  });

  it('never shows a picture from the ride before', () => {
    const c = canvases(), p = new Picture();
    p.look(drawn(), at(8));
    p.reset();
    c.ready();
    expect(p.kept).toBeNull();
    p.look(drawn(), at(8)); c.ready();
    expect(p.kept).toBe('shot 2');
  });
});
