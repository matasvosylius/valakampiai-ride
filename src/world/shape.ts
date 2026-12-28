/** Small shapes out of single triangles, each with a colour of its own: flowers, stones, animals. */
import * as THREE from 'three';
import type { RGB } from './buildings';

export type V3 = [number, number, number];

/** For their materials: a face is lit by the normal it was given, whichever side of it one sees. */
export const bothSides = (shader: { fragmentShader: string }): void => { shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };

/** Triangles with colours and normals of their own. */
export class Shape {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  tri(a: V3, b: V3, c: V3, colour: RGB, up?: V3, tip = colour) {
    let n = up;
    if (!n) { const u = b.map((v, i) => v - a[i]!) as V3, w = c.map((v, i) => v - a[i]!) as V3, x: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...x) || 1; n = [x[0] / l, x[1] / l, x[2] / l]; }
    this.pos.push(...a, ...b, ...c); this.nor.push(...n, ...n, ...n); this.col.push(...colour, ...colour, ...tip);
  }
  /** A stalk from the ground to `top`, as one blade that is widest at the foot. */
  stalk(x: number, z: number, top: V3, wide: number, colour: RGB, turn: number) {
    const c = Math.cos(turn) * wide, s = Math.sin(turn) * wide;
    this.tri([x - c, -0.02, z - s], [x + c, -0.02, z + s], top, colour, [0, 1, 0]);
  }
  /** A flat round of `n` petals, tilted a little. */
  round(at: V3, r: number, n: number, colour: RGB, tilt: [number, number], cup = 0) {
    const edge = (k: number): V3 => { const a = (k / n) * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r; return [at[0] + x, at[1] + x * tilt[0] + z * tilt[1] + cup, at[2] + z]; };
    for (let k = 0; k < n; k++) this.tri(edge(k), edge(k + 1), at, colour, [0, 1, 0], [colour[0] * 0.8, colour[1] * 0.8, colour[2] * 0.8]);
  }
  /** A lump with uneven faces. */
  lump(r: () => number, sx: number, sy: number, sz: number, colour: RGB, rough = 0.28, mid: V3 = [0, 0, 0]) {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), moved = new Map<string, number>();
    const at = (i: number): V3 => { const v: V3 = [p.getX(i), p.getY(i), p.getZ(i)], k = v.map((q) => q.toFixed(2)).join(); let m = moved.get(k); if (m === undefined) moved.set(k, (m = 1 - rough * r())); return [mid[0] + v[0] * m * sx, mid[1] + Math.max(-0.35, v[1] * m) * sy, mid[2] + v[2] * m * sz]; };
    for (let i = 0; i < p.count; i += 3) { const t = 0.88 + r() * 0.24; this.tri(at(i), at(i + 1), at(i + 2), [colour[0] * t, colour[1] * t, colour[2] * t]); }
    g.dispose();
  }
  /**
   * A body drawn along a line: at every point its middle and half its width and height, in between as smooth as it looks from the road.
   * `colour` answers for a place on it, given how far along it is (0 to 1) and which way out it looks.
   */
  loft(line: [x: number, y: number, z: number, wide: number, high: number][], sides: number, colour: RGB | ((along: number, out: V3, at: V3) => RGB), caps = true) {
    const rows = line.map(([x, y, z, w, h], i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t: V3 = [d[0] / l, d[1] / l, d[2] / l];
      // Across: level where that is possible; up: square to both.
      const m = Math.hypot(t[0], t[2]), r: V3 = m > 0.05 ? [-t[2] / m, 0, t[0] / m] : [1, 0, 0], u: V3 = [r[1] * t[2] - r[2] * t[1], r[2] * t[0] - r[0] * t[2], r[0] * t[1] - r[1] * t[0]];
      return Array.from({ length: sides }, (_, k) => { const q = (k / sides) * 6.283, c = Math.cos(q), s = Math.sin(q), out: V3 = [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s]; return { p: [x + r[0] * c * w + u[0] * s * h, y + r[1] * c * w + u[1] * s * h, z + r[2] * c * w + u[2] * s * h] as V3, out }; });
    });
    const put = (q: { p: V3; out: V3 }, i: number, shade = 1) => { const c = typeof colour === 'function' ? colour(i / (line.length - 1), q.out, q.p) : colour; this.pos.push(...q.p); this.nor.push(...q.out); this.col.push(c[0] * shade, c[1] * shade, c[2] * shade); };
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) { const A = rows[i]!, B = rows[i + 1]!, j = (k + 1) % sides; put(A[k]!, i); put(B[k]!, i + 1); put(A[j]!, i); put(A[j]!, i); put(B[k]!, i + 1); put(B[j]!, i + 1); }
    if (caps) for (const [row, i] of [[rows[0]!, 0], [rows.at(-1)!, rows.length - 1]] as const) for (let k = 1; k + 1 < sides; k++) for (const q of [row[0]!, row[k]!, row[k + 1]!]) put(q, i, 0.9);
  }
  /** A box from corner to corner. */
  block([x0, y0, z0]: V3, [x1, y1, z1]: V3, c: RGB) {
    const face = (a: V3, b: V3, d: V3, e: V3, n: V3) => { this.tri(a, b, d, c, n); this.tri(a, d, e, c, n); };
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]); face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
  }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of [['position', this.pos], ['normal', this.nor], ['color', this.col]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
    return g;
  }
}
