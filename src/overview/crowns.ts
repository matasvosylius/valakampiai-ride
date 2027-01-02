/** Every tree of the area as seen from the air: small pictures of the game's own trees, taken from four heights. */
import * as THREE from 'three';
import { finished, small, texture } from '../world/textures';
import { TREE_H, growTree, type Species } from '../world/treegen';
import { AIR, type Air } from './air';

/** In the order tools/overview.py numbers them. */
const KINDS: [Species, number][] = [
  ['pine', 12], ['pine', 25], ['pine', 59], ['spruce', 43], ['spruce', 65], ['maple', 71],
  ['oak', 64], ['linden', 45], ['birch', 97], ['birch', 19], ['alder', 28], ['young', 83],
];
/** Degrees above the horizon the pictures are taken from. */
const RISE = [14, 32, 52, 74];
/** Half the width and height of one picture, metres at a tree of TREE_H, and its size in pixels. */
const WIDE = 6.6, TALL = 10.8, CELL = [128, 208] as const;
/** Trees are drawn in squares this wide, so that only those in view cost anything. The file is sorted the same way. */
const SQUARE = 300;

const loaded = (t: THREE.Texture) => new Promise<void>((done) => {
  const look = () => { const i = t.image as HTMLImageElement | undefined; if (i?.complete && i.width) done(); else setTimeout(look, 20); };
  look();
});

/** Two pictures of each tree and height: its colours, and which way its leaves face with their height in the fourth channel. */
async function photograph(renderer: THREE.WebGLRenderer): Promise<{ color: THREE.Texture; face: THREE.Texture; draw(): void }> {
  const [CELL_W, CELL_H] = CELL.map((v) => (small() ? v / 2 : v)) as [number, number], leaves = texture('/assets/tex/branches.png', 'color'), bark = texture('/assets/tex/pine_bark_diffuse.jpg', 'color');
  await Promise.all([loaded(leaves), loaded(bark)]);
  const make = () => {
    const rt = new THREE.WebGLRenderTarget(CELL_W * KINDS.length, CELL_H * RISE.length, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
    rt.texture.anisotropy = 4;
    return rt;
  };
  const color = make(), face = make();
  const draw = () => {
    const facing = (map: THREE.Texture | null) => new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { map: { value: map } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying float vH; void main() { vUv = uv; vN = normal; vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vN; varying float vH;
        void main() { ${map ? 'if (texture2D(map, vUv).a < 0.35) discard;' : ''} gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, clamp(vH / ${TREE_H.toFixed(1)}, 0.0, 1.0)); }`,
    });
    const scene = new THREE.Scene(), old = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), tone = renderer.toneMapping;
    const paint = new THREE.MeshBasicMaterial({ map: leaves, alphaTest: 0.35, vertexColors: true, side: THREE.DoubleSide }), rough = new THREE.MeshBasicMaterial({ map: bark, color: 0x9a9a9a, vertexColors: true });
    const paleBark = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.24, 0.23, 0.21), vertexColors: true }), leafFace = facing(leaves), woodFace = facing(null);
    const cam = new THREE.OrthographicCamera(-WIDE, WIDE, TALL, -TALL, 1, 90);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    for (const rt of [color, face]) { renderer.setRenderTarget(rt); renderer.clear(); }
    KINDS.forEach(([species, seed], i) => {
      const g = growTree(species, seed, 1), wood = new THREE.Mesh(g.wood), leaf = new THREE.Mesh(g.leaves);
      scene.add(wood, leaf);
      RISE.forEach((deg, j) => {
        const a = THREE.MathUtils.degToRad(deg);
        cam.position.set(0, TREE_H / 2 + Math.sin(a) * 45, Math.cos(a) * 45);
        cam.lookAt(0, TREE_H / 2, 0);
        for (const rt of [color, face]) {
          wood.material = rt === face ? woodFace : species === 'birch' ? paleBark : rough;
          leaf.material = rt === face ? leafFace : paint;
          rt.viewport.set(i * CELL_W, j * CELL_H, CELL_W, CELL_H);
          rt.scissor.copy(rt.viewport);
          rt.scissorTest = true;
          renderer.setRenderTarget(rt);
          renderer.render(scene, cam);
        }
      });
      scene.clear();
      g.wood.dispose(); g.leaves.dispose();
    });
    renderer.setRenderTarget(old);
    renderer.setClearColor(clear, alpha);
    renderer.toneMapping = tone;
    for (const m of [paint, rough, paleBark, leafFace, woodFace]) m.dispose();
    for (const rt of [color, face]) finished(renderer, rt.texture);
  };
  draw();
  return { color: color.texture, face: face.texture, draw };
}

/** `half` is half the width of the square that `file` covers, and `[e0, n0]` its middle. With `grow` the trees shrink into the painted ground between these two distances from the camera. */
export async function plantCrowns(renderer: THREE.WebGLRenderer, file: ArrayBuffer, half: number, heightAt: (e: number, n: number) => number, air: Air, grow?: [number, number], [e0, n0]: readonly [number, number] = [0, 0]): Promise<{ group: THREE.Group; draw(): void; near(eye: THREE.Vector3): void }> {
  const { color, face, draw } = await photograph(renderer), group = new THREE.Group(), count = file.byteLength / 8, u16 = new Uint16Array(file), u8 = new Uint8Array(file);
  const mat = new THREE.ShaderMaterial({
    alphaToCoverage: true, uniforms: { ...air, uColor: { value: color }, uFace: { value: face }, uGrow: { value: new THREE.Vector2(...(grow ?? [1e6, 2e6])) } },
    vertexShader: /* glsl */ `
      ${AIR}
      attribute vec3 aAt; attribute vec4 aLook; uniform vec2 uGrow;
      varying vec2 vCell, vQuad; varying vec3 vTint, vRight, vUp, vOut, vWorld; varying float vShade;
      void main() {
        vec3 at = (modelMatrix * vec4(aAt, 1.0)).xyz; at.y = raise(at.y);
        float h = aLook.x * 38.25 * (1.0 - smoothstep(uGrow.x, uGrow.y, distance(cameraPosition, at))), s = h / ${TREE_H.toFixed(1)}, kind = floor(aLook.y * 255.0 + 0.5), tone = aLook.w;
        vec3 mid = at + vec3(0.0, h * 0.5, 0.0), V = normalize(cameraPosition - mid);
        vRight = normalize(vec3(V.z, 0.0, -V.x)); vUp = cross(V, vRight); vOut = V;
        // The nearest of the pictures, with a little chance in it so that a whole forest never changes at once.
        float rise = degrees(asin(V.y)) + (fract(tone * 91.7) - 0.5) * 9.0;
        float row = rise < 23.0 ? 0.0 : rise < 42.0 ? 1.0 : rise < 63.0 ? 2.0 : 3.0;
        float flip = fract(tone * 37.3) > 0.5 ? -1.0 : 1.0, wide = 0.9 + 0.35 * fract(tone * 53.1);
        vQuad = position.xy;
        vCell = vec2((kind + 0.5 + position.x * 0.496 * flip) / ${KINDS.length.toFixed(1)}, (row + 0.5 + position.y * 0.497) / ${RISE.length.toFixed(1)});
        vRight *= flip;
        vWorld = mid + vRight * flip * position.x * ${WIDE.toFixed(1)} * s * wide + vUp * position.y * ${TALL.toFixed(1)} * s;
        vRight = vRight * flip;
        float leafy = step(4.5, kind);
        vTint = mix(vec3(0.70, 0.82, 0.80), vec3(1.26, 1.24, 0.84), tone) * mix(vec3(1.0), vec3(1.18, 1.16, 0.80), leafy);
        vShade = aLook.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uColor, uFace;
      varying vec2 vCell, vQuad; varying vec3 vTint, vRight, vUp, vOut, vWorld; varying float vShade;
      void main() {
        vec4 c = texture2D(uColor, vCell), f = texture2D(uFace, vCell);
        float a = (c.a - 0.34) / max(fwidth(c.a), 0.02) + 0.5;
        if (a < 0.1) discard;
        vec3 n = f.rgb / c.a * 2.0 - 1.0; float high = f.a / c.a;
        // The picture was taken looking north; turn its directions towards where we look from.
        vec3 flat_ = normalize(vec3(vOut.x, 0.0, vOut.z)), side = vec3(flat_.z, 0.0, -flat_.x);
        n = side * n.x + vec3(0.0, n.y, 0.0) + flat_ * n.z;
        vec3 ball = normalize(vRight * vQuad.x * 1.5 + vUp * vQuad.y * 0.5 + vOut * 0.55 + vec3(0.0, 0.35, 0.0));
        n = normalize(n * 0.62 + ball * 0.6);
        float sunlit = smoothstep(vShade - 0.16, vShade + 0.12, high), front = max(0.0, (dot(n, uSun) + 0.28) / 1.28);
        float through = pow(max(0.0, dot(-vOut, uSun)), 2.0) * 0.5;
        vec3 leaf = c.rgb / c.a * vTint;
        vec3 light = SUNLIGHT * sunlit * (front * 1.75 + through) + SKYLIGHT * (0.16 + 0.80 * smoothstep(0.25, 1.0, high)) * (0.62 + 0.38 * n.y);
        gl_FragColor = vec4(show(hazed(leaf * light * 2.1, vWorld)), clamp(a, 0.0, 1.0));
      }`,
  });
  const card = new THREE.BufferGeometry();
  card.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  card.setIndex([0, 1, 2, 0, 2, 3]);
  const squareOf = (i: number) => {
    const e = (u16[i * 4]! / 65535) * 2 * half, s = 2 * half - (u16[i * 4 + 1]! / 65535) * 2 * half;
    return Math.min(63, Math.floor(e / SQUARE)) + 64 * Math.min(63, Math.floor(s / SQUARE));
  };
  for (let from = 0; from < count;) {
    const square = squareOf(from);
    let to = from + 1;
    while (to < count && squareOf(to) === square) to++;
    const n = to - from, at = new Float32Array(n * 3), look = new Uint8Array(n * 4), ce = ((square % 64) + 0.5) * SQUARE - half + e0, cn = half + n0 - (Math.floor(square / 64) + 0.5) * SQUARE;
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < n; i++) {
      const j = from + i, e = (u16[j * 4]! / 65535 * 2 - 1) * half + e0, m = (u16[j * 4 + 1]! / 65535 * 2 - 1) * half + n0, y = heightAt(e, m);
      at[i * 3] = e - ce; at[i * 3 + 1] = y; at[i * 3 + 2] = cn - m;
      for (let k = 0; k < 4; k++) look[i * 4 + k] = u8[j * 8 + 4 + k]!;
      low = Math.min(low, y); high = Math.max(high, y);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = card.index;
    geo.setAttribute('position', card.getAttribute('position'));
    geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4, true));
    geo.instanceCount = n;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (low + high) / 2 + 10, 0), SQUARE * 0.75 + (high - low));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(ce, 0, -cn); // the middle of the square, so nearer squares are drawn first
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    from = to;
  }
  const near = (eye: THREE.Vector3) => { if (grow) for (const m of group.children) m.visible = Math.hypot(m.position.x - eye.x, eye.y - 60, m.position.z - eye.z) < grow[1] + SQUARE; };
  return { group, draw, near };
}
