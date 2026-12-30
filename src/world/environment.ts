/** Sky, sun, haze and baked forest light, shared by everything in the scene. */
import * as THREE from 'three';
import { inValakampiai, mapFile } from '../maps';
import { loadSky, skyDome, skyReflection, type Sky } from './sky';
import { onPhone } from './device';
import { softSun } from './sunlight';
import { share } from './textures';
import { placeGlsl, placesTexture } from './tiles';
import { fit } from './thrift';
import type { WorldData } from './data';

/** Dynamic shadows cover this far from the camera; beyond it the baked sunlight map takes over. */
export const SHADOW_RADIUS = 50;
/** The shadow window in the sun's own up direction, metres above and below the point it follows. */
export const SHADOW_TOP = 23, SHADOW_BOTTOM = -17;
/** And along its rays. */
export const SHADOW_NEAR = 1, SHADOW_FAR = 330;
if (!onPhone()) softSun({ x: 2 * SHADOW_RADIUS, y: SHADOW_TOP - SHADOW_BOTTOM, z: SHADOW_FAR - SHADOW_NEAR });

// The film-like tone curve keeps highlights soft but comes out flat, so add back contrast and colour, as a camera does.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('// Apply AgX look', /* glsl */ `
	color = pow( max( color, vec3( 0.0 ) ), vec3( 1.16 ) ) * 1.04;
	color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.26 );
	// Apply AgX look`);

/** GLSL: how much sun and sky reaches the ground at x, z. One picture of everything, or squares along the road and a coarse picture of the rest. */
const LIGHT = /* glsl */ `
vec2 bakedLight(vec2 p) {
  vec2 suv = p / (2.0 * uInner) + 0.5, edge = abs(suv - 0.5);
  return mix(texture2D(uSunMap, suv).rg, vec2(0.45, 0.55), smoothstep(0.48, 0.5, max(edge.x, edge.y)));
}`;
const squares = (data: WorldData) => /* glsl */ `
uniform sampler2D uSquares, uWide;
${placeGlsl('inSquare', data.meta.tiles!)}
vec2 bakedLight(vec2 p) {
  vec2 at = inSquare(uSquares, p);
  if (at.x >= 0.0) return texture2D(uSunMap, at).rg;
  return mix(vec2(0.95, 0.97), vec2(0.40, 0.52), texture2D(uWide, p / ${(2 * data.meta.half).toFixed(1)} + 0.5).g);
}`;

const COMMON = (data: WorldData) => /* glsl */ `
#define FOREST_LIGHT
uniform sampler2D uSunMap;
uniform vec3 uSunDir;
uniform vec3 uHaze;
uniform vec3 uGlow;
uniform vec3 uFocus;
uniform float uInner;
uniform float uDensity;
uniform float uBaseY;
varying vec3 vWorld;
varying float vLift;
${data.meta.tiles ? squares(data) : LIGHT}
vec3 airLight(vec3 color, vec3 world) {
  vec3 ray = world - cameraPosition;
  float d = length(ray);
  vec3 dir = ray / max(d, 0.001);
  // Haze sits low over the river and thins with height.
  float h = exp(-max(0.0, (world.y + cameraPosition.y) * 0.5 - uBaseY) / 60.0);
  float f = 1.0 - exp(-d * uDensity * h);
  float s = max(0.0, dot(dir, uSunDir));
  vec3 air = uHaze + uGlow * (0.26 * pow(s, 5.0) + 0.9 * pow(s, 40.0));
  return mix(color, air, f);
}
`;

export interface PatchOptions {
  /** Foliage lets the sun shine through from behind, and has simpler shadows. */
  translucent?: number;
  /** GLSL giving 0 at the forest floor and 1 in full sun above the canopy. Runs in the vertex shader. */
  lift?: string;
  /** Extra shader edits, applied after the shared ones. */
  extend?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  key?: string;
}

export class Environment {
  readonly sun: THREE.DirectionalLight;
  readonly sky: ReturnType<typeof skyDome>;
  readonly uniforms: Record<string, THREE.IUniform>;
  private focus = new THREE.Vector3(1e9, 0, 0);
  /** Sideways and upward, as seen from the sun. */
  readonly right = new THREE.Vector3();
  readonly up = new THREE.Vector3();

  private constructor(private data: WorldData, readonly air: Sky, sunMap: THREE.Texture, wide: THREE.Texture | null, private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, shadowSize: number) {
    this.uniforms = {
      uSunMap: { value: sunMap },
      uSunDir: { value: data.sunDir },
      uHaze: { value: air.haze },
      uGlow: { value: air.glow },
      uFocus: { value: new THREE.Vector3() },
      uInner: { value: data.meta.inner },
      uDensity: { value: 0.00030 },
      uSunDisc: { value: 0 }, uSunLeaf: { value: 0 }, uTurn: { value: 0 }, uParts: { value: 0 }, // see lens.ts and sunlight.ts
      uBaseY: { value: data.meta.river.level + 6 },
      ...(wide && { uSquares: { value: placesTexture(data.meta.tiles!) }, uWide: { value: wide } }),
    };
    this.sky = skyDome(air);
    this.reflect();
    scene.environmentIntensity = inValakampiai(0.8, 1.08); // open country: more sky, so a paler shade

    this.sun = new THREE.DirectionalLight(air.sun, 7.4);
    this.sun.castShadow = true;
    this.setShadowSize(shadowSize);
    Object.assign(this.sun.shadow.camera, { left: -SHADOW_RADIUS, right: SHADOW_RADIUS, top: SHADOW_TOP, bottom: SHADOW_BOTTOM, near: SHADOW_NEAR, far: SHADOW_FAR });
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.radius = 2.2;
    scene.add(this.sun, this.sun.target);
    this.right.set(-data.sunDir.z, 0, data.sunDir.x).normalize();
    this.up.crossVectors(this.right, data.sunDir).normalize();
  }

  static async create(data: WorldData, scene: THREE.Scene, renderer: THREE.WebGLRenderer, shadowSize: number): Promise<Environment> {
    const load = async (name: string) => {
      const t = await new THREE.TextureLoader().loadAsync(mapFile(name));
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      // Squares that lie beside each other in the file are no neighbours, so no smaller copies are made of them.
      if (data.meta.tiles) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
      return t;
    };
    const [sky, sun, wide] = await Promise.all([loadSky(renderer, data.meta.sun), load('sun.png'), data.meta.tiles ? load('wide.png') : null]);
    return new Environment(data, sky, sun, wide, scene, renderer, shadowSize);
  }

  /** What everything mirrors and is lit by, drawn from the sky. It lives only on the graphics card, so it is made anew when that was lost. */
  reflect() {
    this.scene.environment = skyReflection(this.renderer, this.sky);
    this.scene.add(this.sky);
  }

  /** Width in texels; the height follows the window's shape so detail is even both ways. */
  setShadowSize(width: number) {
    this.sun.shadow.mapSize.set(width, width / 2);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  /** Keep the shadow window around the road ahead, moving in whole texels so shadows don't shimmer. */
  update(center: THREE.Vector3) {
    if (this.focus.distanceToSquared(center) > 0.04) {
      this.focus.copy(center);
      const cam = this.sun.shadow.camera;
      const tx = (cam.right - cam.left) / this.sun.shadow.mapSize.x, ty = (cam.top - cam.bottom) / this.sun.shadow.mapSize.y;
      const a = Math.round(center.dot(this.right) / tx) * tx, b = Math.round(center.dot(this.up) / ty) * ty, c = center.dot(this.data.sunDir);
      const t = this.sun.target.position;
      t.copy(this.right).multiplyScalar(a).addScaledVector(this.up, b).addScaledVector(this.data.sunDir, c);
      this.sun.position.copy(t).addScaledVector(this.data.sunDir, 200);
      this.sun.target.updateMatrixWorld();
      (this.uniforms.uFocus!.value as THREE.Vector3).copy(center);
    }
  }

  readonly patch = <M extends THREE.Material>(material: M, o: PatchOptions = {}): M => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, o.translucent && { uSunDisc: this.uniforms.uSunLeaf });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying float vLift;')
        .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
          vec4 wPos = vec4(transformed, 1.0);
          #ifdef USE_BATCHING
            wPos = batchingMatrix * wPos;
          #endif
          #ifdef USE_INSTANCING
            wPos = instanceMatrix * wPos;
          #endif
          vWorld = (modelMatrix * wPos).xyz;
          vLift = ${o.lift ?? '0.0'};`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + COMMON(this.data))
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
          {
            vec2 baked = bakedLight(vWorld.xz);
            baked = mix(baked, vec2(1.0), clamp(vLift, 0.0, 1.0));
            float far = smoothstep(${(SHADOW_RADIUS * 0.72).toFixed(1)}, ${(SHADOW_RADIUS * 0.95).toFixed(1)}, distance(vWorld.xz, uFocus.xz));
            float sunlit = mix(1.0, baked.r, far);
            reflectedLight.directDiffuse *= sunlit;
            reflectedLight.directSpecular *= sunlit;
            // Light that filtered through the canopy is warmer and greener than open sky.
            reflectedLight.indirectDiffuse *= baked.g * mix(vec3(1.36, 1.10, 0.66), vec3(1.10, 1.0, 0.88), clamp((baked.g - 0.38) / 0.62, 0.0, 1.0));
            reflectedLight.indirectSpecular *= baked.g * baked.g;
            ${o.translucent ? /* glsl */ `
            reflectedLight.directSpecular *= 0.15; reflectedLight.indirectSpecular *= 0.35; // leaves are not plastic
            float through = pow(max(0.0, dot(normalize(vWorld - cameraPosition), uSunDir)), 3.0);
            vec3 leaf = diffuseColor.rgb * diffuseColor.rgb / (dot(diffuseColor.rgb, vec3(0.33)) + 0.02);
            reflectedLight.directDiffuse += leaf * uGlow * vec3(0.95, 1.30, 0.30) * through * ${o.translucent.toFixed(2)} * mix(baked.r, 1.0, clamp(vLift, 0.0, 1.0));` : ''}
          }`)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = airLight(gl_FragColor.rgb, vWorld);');
      o.extend?.(shader);
      for (const u of Object.values(shader.uniforms)) { share(u.value); fit(u.value); }
    };
    material.customProgramCacheKey = () => `env:${o.key ?? ''}:${o.translucent ?? 0}:${o.lift ?? ''}`;
    return material;
  };
}
