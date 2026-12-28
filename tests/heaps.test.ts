/** Logs piled up beside the road: thousands of them, so what one costs counts on a phone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Buf } from '../src/world/buildings';
import { stack } from '../src/world/heaps';
import { Numbers } from '../src/world/thrift';

const { stacks } = JSON.parse(readFileSync('public/data/ruda/streets.json', 'utf8')) as { stacks: Parameters<typeof stack>[1][] };

describe('stacks of logs', () => {
  it('have bark along their sides', () => {
    const b = new Buf(), logs = stacks.find((s) => s[0] !== 'pallets')!; stack(b, logs, () => 0);
    const uv = b.geometry().getAttribute('uv'); let bark = 0;
    for (let i = 0; i < uv.count; i++) if (Math.abs(uv.getX(i) - 0.3) < 1e-4) bark++;
    expect(bark / uv.count).toBeGreaterThan(0.4);
  });
  it('are made without copying all points for each log', () => {
    const real = Object.getOwnPropertyDescriptor(Numbers.prototype, 'all')!; let asked = 0;
    Object.defineProperty(Numbers.prototype, 'all', { ...real, get(this: Numbers) { asked++; return real.get!.call(this) as Float32Array; } });
    try { const b = new Buf(); for (const s of stacks) stack(b, s, () => 0); } finally { Object.defineProperty(Numbers.prototype, 'all', real); }
    expect(asked).toBe(0);
  });
});
