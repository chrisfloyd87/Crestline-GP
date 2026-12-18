import * as THREE from 'three';
import type { TrackConfig } from './tracks';

/**
 * Shared Gerstner wave uniforms. A single uniforms object is handed to every
 * wave-riding shader (ocean, lane booms, ...) so they all animate off one clock.
 */
export interface WaveUniforms {
  uTime: { value: number };
  uWaveParams: { value: THREE.Vector4[] };
  uWaveDirs: { value: THREE.Vector2[] };
}

export function createWaveUniforms(track: TrackConfig, startTime: number): WaveUniforms {
  return {
    uTime: { value: startTime },
    uWaveParams: {
      value: track.waves.map((w) => new THREE.Vector4(w.amplitude, w.wavelength, w.steepness, w.speed)),
    },
    uWaveDirs: { value: track.waves.map((w) => new THREE.Vector2(w.dirX, w.dirZ)) },
  };
}

/**
 * GLSL twin of `sampleGerstnerWater` in waterPhysics.ts.
 *
 * `camDist` fades out short wavelengths far from the camera so coarse distant
 * ocean vertices never alias into shimmering noise. Near the player (where the
 * physics lives) the fade is exactly 1, so visuals and physics match.
 *
 * Returns vec3(height, dHeight/dX, dHeight/dZ); `foam` receives crest foam.
 */
export const WAVE_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec4 uWaveParams[4];
  uniform vec2 uWaveDirs[4];

  vec3 crestWave(vec2 p, float camDist, out float foam) {
    float h = 0.0;
    float dX = 0.0;
    float dZ = 0.0;
    foam = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 wp = uWaveParams[i];
      vec2 wd = uWaveDirs[i];
      float fade = 1.0 - smoothstep(wp.y * 8.0, wp.y * 22.0, camDist);
      float amp = wp.x * fade;
      float k = 6.2831853 / wp.y;
      float c = sqrt(9.81 / k) * wp.w;
      float ph = k * dot(wd, p) - c * k * uTime;
      float s = sin(ph);
      float co = cos(ph);
      float sharp = 1.0 + wp.z * 0.35 * co;
      h += amp * s * sharp;
      float d = amp * k * (co + wp.z * 0.35 * (co * co - s * s));
      dX += d * wd.x;
      dZ += d * wd.y;
      if (s > 0.35) {
        foam += (s - 0.35) * wp.z * 1.15 * fade;
      }
    }
    return vec3(h, dX, dZ);
  }
`;

/** Attach the shared wave uniforms to a compiled shader. */
export function bindWaveUniforms(shader: { uniforms: Record<string, THREE.IUniform> }, u: WaveUniforms): void {
  shader.uniforms.uTime = u.uTime;
  shader.uniforms.uWaveParams = u.uWaveParams;
  shader.uniforms.uWaveDirs = u.uWaveDirs;
}

/**
 * Builds a variable-density ocean grid: ~1.25 m cells within 90 m of the
 * player, growing geometrically to ~560 m. Gives crisp near-field waves and
 * a far horizon at a fraction of the vertex cost of a uniform grid.
 */
export const OCEAN_FINE_CELL = 1.25;

export function buildOceanGeometry(lowDetail: boolean): THREE.BufferGeometry {
  const fine = lowDetail ? 2.5 : OCEAN_FINE_CELL;
  const innerRadius = lowDetail ? 60 : 90;
  const growth = lowDetail ? 1.12 : 1.07;
  const outerRadius = 560;

  const half: number[] = [0];
  let x = 0;
  while (x < innerRadius) {
    x += fine;
    half.push(x);
  }
  let step = fine;
  while (x < outerRadius) {
    step *= growth;
    x += step;
    half.push(x);
  }
  const axis = [...half.slice(1).reverse().map((v) => -v), ...half];
  const n = axis.length;

  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const idx = (i * n + j) * 3;
      positions[idx] = axis[j];
      positions[idx + 1] = 0;
      positions[idx + 2] = axis[i];
      normals[idx + 1] = 1;
    }
  }

  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      // Counter-clockwise when viewed from +Y
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
      indices[k++] = b;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}
