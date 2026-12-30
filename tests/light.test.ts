import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { softSun } from '../src/world/sunlight';
import { fewer, shares } from '../src/world/thrift';

describe('soft shadows', () => {
  softSun({ x: 100, y: 40, z: 329 });
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  it('find every place in the shader of three.js that they need', () => {
    // A new version of three.js may word these differently, and then nothing would be replaced, without a word.
    for (const part of ['uniform float uSunDisc;', 'vec2 slope =', 'if (uSunDisc > 0.5) shadow = sunDisc(']) expect(chunk.split(part).length, part).toBe(2);
    expect(chunk.match(/\{/g)!.length).toBe(chunk.match(/\}/g)!.length);
  });
  it('are put in only once', () => { softSun({ x: 1, y: 1, z: 1 }); expect(THREE.ShaderChunk.shadowmap_pars_fragment).toBe(chunk); });
});

describe('smaller shapes', () => {
  it('keep places in a picture closer than its points, and leave alone what is laid over and over', () => {
    const uv = [0, 1, 0.123456, 0.5, 0.99999, 0.0001], b = shares(uv)!;
    expect(b.itemSize).toBe(2);
    uv.forEach((v, i) => expect(Math.abs((i % 2 ? b.getY(i >> 1) : b.getX(i >> 1)) - v)).toBeLessThan(1 / 65535));
    expect(shares([0, 1.2])).toBeNull();
    expect(shares([-0.1, 0])).toBeNull();
    expect(shares([NaN, 0])).toBeNull();
  });
  it('count corners in two bytes only where that is enough', () => {
    expect([...fewer(new Uint32Array([0, 7, 65534]))!.array]).toEqual([0, 7, 65534]);
    expect(fewer(new Uint32Array([65535]))).toBeNull(); // that number starts a new strip
  });
});
