import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuiltTrackGeometry, SceneryPropDef, TrackConfig } from './tracks';
import { sampleGerstnerWater } from './waterPhysics';
import { WAVE_GLSL, bindWaveUniforms, type WaveUniforms } from './waveShader';

/**
 * Race-day dressing for every course: floating lane booms, turn chevron
 * boards, grandstands packed with an animated crowd, anchored spectator
 * boats, a themed coastline ring on the horizon, a sponsor blimp and gulls.
 *
 * Everything static is merged into a handful of batched meshes and every
 * animated crowd member / boom segment is GPU-instanced, so the extra detail
 * costs only a few dozen draw calls.
 */

/** Lateral position (× courseWidth) of the orange floating lane booms. */
export const LANE_EDGE_FACTOR = 0.84;
/** Beyond this the craft is gently steered back into the course. */
export const SOFT_WALL_FACTOR = 0.93;
/** Absolute limit (× courseWidth) — nothing interactive is placed inside this. */
export const HARD_WALL_FACTOR = 1.3;

export interface RaceDayDecorOptions {
  scene: THREE.Scene;
  track: TrackConfig;
  trackGeom: BuiltTrackGeometry;
  waveUniforms: WaveUniforms;
  lowDetail: boolean;
  maxAnisotropy: number;
}

export interface RaceDayDecor {
  /** hype: 0 = calm crowd, 1+ = going wild (countdown / finish). */
  update(time: number, dt: number, playerX: number, playerZ: number, hype: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _m = new THREE.Matrix4();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function trs(x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0): THREE.Matrix4 {
  _e.set(pitch, yaw, roll, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Converts any geometry to a non-indexed, vertex-coloured, mergeable form. */
function prepGeo(
  geo: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  keepUv: boolean,
  matrix?: THREE.Matrix4
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name === 'position' || name === 'normal' || (keepUv && name === 'uv')) continue;
    g.deleteAttribute(name);
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  _c.set(color);
  for (let i = 0; i < count; i++) {
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.clearGroups();
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

/** Collects static parts per material and merges them into single meshes. */
class StaticBatcher {
  private groups = new Map<string, { material: THREE.Material; keepUv: boolean; geos: THREE.BufferGeometry[] }>();

  register(key: string, material: THREE.Material, keepUv = false): void {
    this.groups.set(key, { material, keepUv, geos: [] });
  }

  add(key: string, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, matrix?: THREE.Matrix4): void {
    const g = this.groups.get(key);
    if (!g) return;
    g.geos.push(prepGeo(geo, color, g.keepUv, matrix));
  }

  /** Adds geometry that is already non-indexed with matching attributes (position/normal/color). */
  addRaw(key: string, geo: THREE.BufferGeometry): void {
    this.groups.get(key)?.geos.push(geo);
  }

  build(parent: THREE.Object3D, onMerged?: (key: string, geo: THREE.BufferGeometry) => void): void {
    for (const [key, g] of this.groups) {
      if (g.geos.length === 0) continue;
      const merged = mergeGeometries(g.geos, false);
      g.geos.forEach((d) => d.dispose());
      g.geos = [];
      if (!merged) continue;
      onMerged?.(key, merged);
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, g.material);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
    }
  }
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  return tex;
}

const DISPLAY_FONT = '"Oxanium", "Arial Black", "Helvetica Neue", sans-serif';

const SPONSORS: { name: string; bg: string; fg: string }[] = [
  { name: 'CRESTLINE GP', bg: '#0f172a', fg: '#f59e0b' },
  { name: 'AQUAJET', bg: '#0ea5e9', fg: '#ffffff' },
  { name: 'RIPTIDE COLA', bg: '#dc2626', fg: '#fef3c7' },
  { name: 'NAUTIX', bg: '#f8fafc', fg: '#0f172a' },
  { name: 'BLUEFIN OIL', bg: '#1d4ed8', fg: '#facc15' },
  { name: 'KAI SURF CO.', bg: '#10b981', fg: '#052e16' },
  { name: 'SWELL TECH', bg: '#111827', fg: '#22d3ee' },
  { name: 'TIDAL ENERGY', bg: '#f97316', fg: '#ffffff' },
];

const SHIRT_COLORS = [
  0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0x8b5cf6, 0xec4899, 0xffffff, 0xf8fafc, 0x111827,
  0x14b8a6, 0xfde047, 0xfb7185, 0x60a5fa, 0xa3e635,
];
const SKIN_TONES = [0xf5d0b5, 0xe8b897, 0xd49a74, 0xb97a56, 0x8d5a3b, 0x6b4226, 0xf1c9a5];
const FLAG_COLORS = [0xef4444, 0xfacc15, 0x0ea5e9, 0x22c55e, 0xffffff, 0xf97316, 0x8b5cf6, 0xec4899];

interface Footprint {
  x: number;
  z: number;
  r: number;
}

function sceneryRadius(p: SceneryPropDef): number {
  switch (p.kind) {
    case 'island':
      return 36 * p.scale;
    case 'cliff':
    case 'seastack':
      return 28 * p.scale;
    case 'iceberg':
      return 22 * p.scale;
    case 'breakwater':
      return 52 * p.scale;
    case 'pier':
      return 26 * p.scale;
    case 'lighthouse':
      return 11;
    default:
      return 20;
  }
}

// ---------------------------------------------------------------------------
// Shader-animated materials
// ---------------------------------------------------------------------------

/** Lambert material whose (instanced) geometry rides the live Gerstner surface. */
function createWaveRideMaterial(u: WaveUniforms, params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial(params);
  mat.onBeforeCompile = (shader) => {
    bindWaveUniforms(shader, u);
    shader.vertexShader = WAVE_GLSL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 wrOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #else
        vec3 wrOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #endif
      float wrFoam;
      vec3 wrWave = crestWave(wrOrigin.xz, length(wrOrigin.xz - cameraPosition.xz), wrFoam);
      transformed.y += wrWave.x;
      `
    );
  };
  mat.customProgramCacheKey = () => 'crestline-wave-ride-v1';
  return mat;
}

interface CrowdUniforms {
  uPlayerPos: { value: THREE.Vector3 };
  uHype: { value: number };
}

/**
 * Crowd shader: each spectator (body + head instances share the same matrix)
 * bounces, waves both arms and goes wild when the player races past.
 */
function createCrowdMaterial(u: WaveUniforms, cu: CrowdUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime;
    shader.uniforms.uPlayerPos = cu.uPlayerPos;
    shader.uniforms.uHype = cu.uHype;
    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      uniform float uHype;
      attribute float aArm;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      /* glsl */ `
      #include <beginnormal_vertex>
      vec3 cOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float cH1 = fract(sin(dot(cOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float cH2 = fract(cH1 * 17.31 + 0.137);
      float cNear = 1.0 - smoothstep(30.0, 125.0, length(cOrigin.xz - uPlayerPos.xz));
      float cHype = clamp(uHype + cNear * 0.95, 0.0, 1.45);
      float cJumpPh = uTime * (5.5 + cH1 * 3.5) + cH2 * 6.2831;
      float cJump = max(0.0, sin(cJumpPh)) * 0.34 * cHype * step(0.32, cH2);
      float cArmWave = sin(uTime * (7.0 + cH2 * 5.0) + cH1 * 6.2831);
      float cWaver = step(0.55, cH1 + cHype * 0.6);
      float cArmAng = aArm * clamp(0.18 + cWaver * cHype * (1.85 + 0.75 * cArmWave), 0.0, 2.95);
      float cCs = cos(cArmAng);
      float cSn = sin(cArmAng);
      if (aArm != 0.0) {
        objectNormal.xy = vec2(objectNormal.x * cCs - objectNormal.y * cSn, objectNormal.x * cSn + objectNormal.y * cCs);
      }
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      if (aArm != 0.0) {
        vec2 cPivot = vec2(aArm * 0.27, 1.16);
        vec2 cRel = transformed.xy - cPivot;
        transformed.xy = cPivot + vec2(cRel.x * cCs - cRel.y * cSn, cRel.x * cSn + cRel.y * cCs);
      }
      transformed.y += cJump;
      `
    );
  };
  mat.customProgramCacheKey = () => 'crestline-crowd-v1';
  return mat;
}

/** Waving cloth for batched flags (uses baked `aWave` = distance from pole). */
function createFlagMaterial(u: WaveUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime;
    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      attribute float aWave;
      ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float fPh = dot(position.xz, vec2(0.21, 0.13));
      float fW = sin(uTime * 7.5 + aWave * 6.0 + fPh) * 0.24 * aWave
               + sin(uTime * 4.1 + aWave * 3.0 + fPh * 1.7) * 0.09 * aWave;
      transformed += objectNormal * fW;
      `
    );
  };
  mat.customProgramCacheKey = () => 'crestline-flag-v1';
  return mat;
}

/** Flapping gull wings driven per-instance in the vertex shader. */
function createGullMaterial(u: WaveUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = u.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float gPh = fract(sin(instanceMatrix[3][0] * 0.731 + instanceMatrix[3][2] * 1.37) * 4375.85) * 6.2831;
      transformed.y += abs(position.x) * sin(uTime * 8.5 + gPh) * 0.55;
      `
    );
  };
  mat.customProgramCacheKey = () => 'crestline-gull-v1';
  return mat;
}

// ---------------------------------------------------------------------------
// Geometry templates
// ---------------------------------------------------------------------------

function buildPersonGeometries(): { body: THREE.BufferGeometry; head: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [];
  const withArm = (g: THREE.BufferGeometry, arm: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    const count = ng.getAttribute('position').count;
    ng.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(count).fill(arm), 1));
    return ng;
  };

  const torso = new THREE.CylinderGeometry(0.21, 0.16, 1.15, 6);
  torso.translate(0, 0.575, 0);
  parts.push(withArm(torso, 0));

  for (const side of [-1, 1]) {
    const arm = new THREE.BoxGeometry(0.11, 0.56, 0.11);
    arm.translate(side * 0.27, 1.16 - 0.28, 0);
    parts.push(withArm(arm, side));
  }
  const body = mergeGeometries(parts, false)!;

  const headSphere = new THREE.SphereGeometry(0.155, 7, 5);
  headSphere.translate(0, 1.36, 0);
  const head = withArm(headSphere, 0);
  return { body, head };
}

function drawSponsorTile(ctx: CanvasRenderingContext2D, w: number, h: number, offset: number): void {
  const blocks = 4;
  const bw = w / blocks;
  for (let i = 0; i < blocks; i++) {
    const sp = SPONSORS[(i + offset) % SPONSORS.length];
    ctx.fillStyle = sp.bg;
    ctx.fillRect(i * bw, 0, bw, h);
    ctx.fillStyle = sp.fg;
    ctx.font = `bold ${Math.round(h * 0.46)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sp.name, i * bw + bw / 2, h / 2 + 2, bw * 0.9);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(i * bw, 0, bw, 5);
  }
}

function drawChevronBoard(ctx: CanvasRenderingContext2D, w: number, h: number, pointRight: boolean): void {
  ctx.save();
  if (!pointRight) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = '#0b0f17';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  const count = 3;
  const cw = (w - 60) / count;
  for (let i = 0; i < count; i++) {
    const x0 = 30 + i * cw + cw * 0.18;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(x0, h * 0.16);
    ctx.lineTo(x0 + cw * 0.38, h * 0.16);
    ctx.lineTo(x0 + cw * 0.78, h * 0.5);
    ctx.lineTo(x0 + cw * 0.38, h * 0.84);
    ctx.lineTo(x0, h * 0.84);
    ctx.lineTo(x0 + cw * 0.4, h * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------

export function buildRaceDayDecor(opts: RaceDayDecorOptions): RaceDayDecor {
  const { scene, track, trackGeom, waveUniforms, lowDetail, maxAnisotropy } = opts;
  const rand = mulberry32(hashString(track.id));
  const root = new THREE.Group();
  root.name = 'race-day-decor';
  scene.add(root);

  const textures: THREE.Texture[] = [];
  const samples = trackGeom.samples;
  const courseWidth = track.courseWidth;
  const laneOffset = courseWidth * LANE_EDGE_FACTOR;
  const maxAmp = track.waves.reduce((s, w) => s + w.amplitude, 0);
  const accent = new THREE.Color(track.accentHex);

  const nearestCenterDist = (x: number, z: number): number => {
    let best = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  };

  const occupied: Footprint[] = track.scenery.map((p) => ({ x: p.x, z: p.z, r: sceneryRadius(p) }));
  for (const r of trackGeom.ramps) occupied.push({ x: r.x, z: r.z, r: 14 });
  const isFree = (x: number, z: number, r: number): boolean =>
    occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);

  // Track centre & extents (used by horizon ring, blimp and gull anchors)
  const cx = (trackGeom.bounds.minX + trackGeom.bounds.maxX) / 2;
  const cz = (trackGeom.bounds.minZ + trackGeom.bounds.maxZ) / 2;
  let maxExtent = 0;
  for (const s of samples) maxExtent = Math.max(maxExtent, Math.hypot(s.x - cx, s.z - cz));
  for (const p of track.scenery) maxExtent = Math.max(maxExtent, Math.hypot(p.x - cx, p.z - cz) + sceneryRadius(p));

  // Batches -----------------------------------------------------------------
  const batch = new StaticBatcher();
  const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const ringMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const flagMat = createFlagMaterial(waveUniforms);
  batch.register('static', staticMat);
  batch.register('ring', ringMat);
  batch.register('flags', flagMat, true);

  const sponsorTex = makeCanvasTexture(1024, 128, (ctx) => drawSponsorTile(ctx, 1024, 128, 0), maxAnisotropy);
  sponsorTex.wrapS = THREE.RepeatWrapping;
  textures.push(sponsorTex);
  const adMat = new THREE.MeshLambertMaterial({
    map: sponsorTex,
    emissiveMap: sponsorTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.28,
  });
  batch.register('ads', adMat, true);

  // Shared unit primitives (scaled per use)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const flagGeo = new THREE.PlaneGeometry(1.9, 1.1, 8, 2);
  flagGeo.translate(0.95, 0, 0);

  const addFlag = (m: THREE.Matrix4, color: number) => batch.add('flags', flagGeo, color, m);
  const addAdBoard = (m: THREE.Matrix4, length: number, height: number) => {
    const g = new THREE.PlaneGeometry(length, height);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const tileLen = 24;
    const shift = rand();
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (length / tileLen) + shift);
    batch.add('ads', g, 0xffffff, m);
  };

  // =========================================================================
  // 1. Floating lane booms + marker posts (ride the waves in the shader)
  // =========================================================================
  {
    const cum: number[] = [0];
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      cum.push(cum[i] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    const total = cum[cum.length - 1];
    const step = lowDetail ? 3.6 : 2.6;

    const boomTransforms: { x: number; z: number; yaw: number; side: number; k: number }[] = [];
    const postTransforms: { x: number; z: number }[] = [];
    let seg = 0;
    let ptr = 0;
    for (let s = 0; s < total; s += step) {
      while (ptr < samples.length - 1 && cum[ptr + 1] < s) ptr++;
      const a = samples[ptr];
      const b = samples[(ptr + 1) % samples.length];
      const span = Math.max(0.001, cum[ptr + 1] - cum[ptr]);
      const f = (s - cum[ptr]) / span;
      const x = a.x + (b.x - a.x) * f;
      const z = a.z + (b.z - a.z) * f;
      let dx = a.dx + (b.dx - a.dx) * f;
      let dz = a.dz + (b.dz - a.dz) * f;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      const yaw = Math.atan2(dx, dz);
      for (const side of [-1, 1]) {
        const ex = x - dz * side * laneOffset;
        const ez = z + dx * side * laneOffset;
        // Skip the inner side of tight hairpins where the offset curve folds over
        if (nearestCenterDist(ex, ez) < laneOffset - 1.4) continue;
        boomTransforms.push({ x: ex, z: ez, yaw, side, k: seg });
        if (seg % (lowDetail ? 6 : 8) === 0) postTransforms.push({ x: ex, z: ez });
      }
      seg++;
    }

    const boomGeo = new THREE.CylinderGeometry(0.36, 0.36, step * 0.86, 10);
    boomGeo.rotateX(Math.PI / 2);
    const boomMat = createWaveRideMaterial(waveUniforms, { color: 0xffffff, emissive: 0x2a0e00 });
    const booms = new THREE.InstancedMesh(boomGeo, boomMat, Math.max(1, boomTransforms.length));
    booms.frustumCulled = false;
    const orange = new THREE.Color(0xff5a1f);
    const white = new THREE.Color(0xf8fafc);
    boomTransforms.forEach((b, i) => {
      booms.setMatrixAt(i, trs(b.x, 0.14, b.z, b.yaw));
      booms.setColorAt(i, b.k % 2 === 0 ? orange : white);
    });
    booms.count = boomTransforms.length;
    booms.instanceMatrix.needsUpdate = true;
    if (booms.instanceColor) booms.instanceColor.needsUpdate = true;
    root.add(booms);

    // Marker posts: white pole + bright orange ball, readable from far away
    const pole = prepGeo(new THREE.CylinderGeometry(0.09, 0.11, 2.1, 6), 0xf8fafc, false, trs(0, 1.05, 0));
    const ball = prepGeo(new THREE.SphereGeometry(0.32, 10, 8), 0xff6b1a, false, trs(0, 2.25, 0));
    const postGeo = mergeGeometries([pole, ball], false)!;
    const postMat = createWaveRideMaterial(waveUniforms, { vertexColors: true, emissive: 0x3a1500 });
    const posts = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, postTransforms.length));
    posts.frustumCulled = false;
    postTransforms.forEach((p, i) => posts.setMatrixAt(i, trs(p.x, 0, p.z)));
    posts.count = postTransforms.length;
    posts.instanceMatrix.needsUpdate = true;
    root.add(posts);
  }

  // =========================================================================
  // 2. Turn chevron boards on the outside of every significant bend
  // =========================================================================
  {
    const n = samples.length;
    const yaws = samples.map((s) => Math.atan2(s.dx, s.dz));
    const turn: number[] = [];
    for (let i = 0; i < n; i++) {
      turn.push(wrapAngle(yaws[(i + 5) % n] - yaws[(i - 5 + n) % n]));
    }
    // Group contiguous turning samples (circular) with consistent direction
    const groups: { start: number; len: number; dir: number }[] = [];
    let i0 = 0;
    while (i0 < n && Math.abs(turn[i0]) > 0.32) i0++; // start scanning from a straight
    for (let k = 0; k < n; k++) {
      const i = (i0 + k) % n;
      const t = turn[i];
      if (Math.abs(t) > 0.32) {
        const dir = Math.sign(t);
        const last = groups[groups.length - 1];
        const prevIdx = (i - 1 + n) % n;
        if (last && last.dir === dir && (last.start + last.len) % n === i && Math.abs(turn[prevIdx]) > 0.32) {
          last.len++;
        } else {
          groups.push({ start: i, len: 1, dir });
        }
      }
    }

    const boardPlacements: { m: THREE.Matrix4; right: boolean }[] = [];
    const boardOffset = laneOffset + 7;
    for (const g of groups) {
      if (g.len < 3) continue;
      const fracs = g.len > 16 ? [0.1, 0.45, 0.8] : g.len > 8 ? [0.15, 0.65] : [0.35];
      for (const f of fracs) {
        const idx = (g.start + Math.floor(g.len * f)) % n;
        const s = samples[idx];
        if (s.t < 0.03 || s.t > 0.975) continue; // keep start straight clean
        // Right turn = yaw decreasing → the outside is the left side (-1)
        const side = g.dir < 0 ? -1 : 1;
        const rx = -s.dz;
        const rz = s.dx;
        const bx = s.x + rx * side * boardOffset;
        const bz = s.z + rz * side * boardOffset;
        if (nearestCenterDist(bx, bz) < boardOffset - 2) continue;
        if (!isFree(bx, bz, 6)) continue;
        // Face oncoming racers, angled slightly toward the course
        const nx = -s.dx + -side * 0.45 * rx;
        const nz = -s.dz + -side * 0.45 * rz;
        const yaw = Math.atan2(nx, nz);
        const m = trs(bx, 0, bz, yaw);
        boardPlacements.push({ m, right: g.dir < 0 });
        occupied.push({ x: bx, z: bz, r: 6 });

        // Pontoon, posts, black backing
        batch.add('static', unitBox, 0xf8fafc, m.clone().multiply(trs(0, 0.2, 0, 0, 8.4, 1.0, 2.2)));
        batch.add('static', unitBox, 0xff5a1f, m.clone().multiply(trs(0, 0.75, 0, 0, 8.5, 0.18, 2.3)));
        for (const px of [-3.2, 3.2]) {
          batch.add('static', unitCyl, 0x1f2937, m.clone().multiply(trs(px, 2.4, -0.25, 0, 0.32, 3.8, 0.32)));
        }
        batch.add('static', unitBox, 0x0b0f17, m.clone().multiply(trs(0, 3.6, -0.12, 0, 7.9, 2.9, 0.18)));
      }
    }

    const chevGeo = new THREE.PlaneGeometry(7.6, 2.7);
    for (const right of [true, false]) {
      const list = boardPlacements.filter((b) => b.right === right);
      if (list.length === 0) continue;
      const tex = makeCanvasTexture(512, 182, (ctx) => drawChevronBoard(ctx, 512, 182, right), maxAnisotropy);
      textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
        roughness: 0.6,
      });
      const inst = new THREE.InstancedMesh(chevGeo, mat, list.length);
      list.forEach((b, i) => inst.setMatrixAt(i, b.m.clone().multiply(trs(0, 3.6, 0.0))));
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      root.add(inst);
    }
  }

  // =========================================================================
  // 3. Grandstands packed with an animated, cheering crowd
  // =========================================================================
  const personMatrices: THREE.Matrix4[] = [];
  const shirtColors: number[] = [];
  const skinColors: number[] = [];
  const standCenters: { x: number; z: number }[] = [];
  {
    const rows = lowDetail ? 4 : 6;
    const L = 46;
    const D = rows * 1.75 + 3;
    const deckY = maxAmp + 1.1;
    const clearance = courseWidth * HARD_WALL_FACTOR + 6;
    const centerOffset = clearance + D / 2 + 1;
    const maxStands = lowDetail ? 3 : 7;
    const spacing = lowDetail ? 1.15 : 0.8;

    const candidates: { t: number; side: number }[] = [];
    for (const t of [0.0, 0.985, 0.035]) {
      candidates.push({ t, side: 1 }, { t, side: -1 });
    }
    for (let k = 0; k < 16; k++) {
      const t = 0.08 + k * 0.055;
      candidates.push({ t, side: k % 2 === 0 ? 1 : -1 }, { t, side: k % 2 === 0 ? -1 : 1 });
    }

    const lighter = accent.clone().lerp(new THREE.Color(0xffffff), 0.45);
    const tierColors = [accent.getHex(), lighter.getHex()];

    for (const cand of candidates) {
      if (standCenters.length >= maxStands) break;
      const idx = Math.floor(((cand.t % 1) + 1) % 1 * samples.length) % samples.length;
      const s = samples[idx];
      const rx = -s.dz;
      const rz = s.dx;
      const sx = s.x + rx * cand.side * centerOffset;
      const sz = s.z + rz * cand.side * centerOffset;
      // Local +Z faces the course
      const nX = -rx * cand.side;
      const nZ = -rz * cand.side;
      const yaw = Math.atan2(nX, nZ);
      const lx = nZ; // local +X in world
      const lz = -nX;

      // Every corner and edge midpoint must stay clear of the racing corridor
      let ok = true;
      for (const ax of [-L / 2, 0, L / 2]) {
        for (const az of [-D / 2, D / 2]) {
          const wx = sx + lx * ax + nX * az;
          const wz = sz + lz * ax + nZ * az;
          if (nearestCenterDist(wx, wz) < clearance) ok = false;
        }
      }
      if (!ok || !isFree(sx, sz, L / 2 + 4)) continue;
      if (standCenters.some((c) => Math.hypot(c.x - sx, c.z - sz) < L + 10)) continue;

      standCenters.push({ x: sx, z: sz });
      occupied.push({ x: sx, z: sz, r: L / 2 + 2 });
      const M = trs(sx, 0, sz, yaw);
      const local = (x: number, y: number, z: number, scx: number, scy: number, scz: number) =>
        M.clone().multiply(trs(x, y, z, 0, scx, scy, scz));

      // Pilings + deck
      for (let x = -L / 2; x <= L / 2 + 0.01; x += 5.75) {
        for (const z of [-D / 2 + 0.6, D / 2 - 0.6]) {
          batch.add('static', unitCyl, 0x6b5a48, local(x, (deckY - 6) / 2, z, 0.75, deckY + 6, 0.75));
        }
      }
      batch.add('static', unitBox, 0xcfd4d9, local(0, deckY, 0, L + 1, 0.7, D + 1));
      batch.add('static', unitBox, accent.getHex(), local(0, deckY - 0.75, D / 2 + 0.52, L + 1, 0.9, 0.12));

      // Sponsor ad boards along the front rail
      batch.add('static', unitBox, 0x111827, local(0, deckY + 1.05, D / 2 + 0.45, L, 1.55, 0.2));
      addAdBoard(local(0, deckY + 1.05, D / 2 + 0.56, 1, 1, 1), L - 0.2, 1.4);

      // Tiered seating + crowd
      const zFront = D / 2 - 2.0;
      for (let r = 0; r < rows; r++) {
        const hr = 0.6 * (r + 1);
        const z = zFront - r * 1.75;
        batch.add('static', unitBox, tierColors[r % 2], local(0, deckY + 0.35 + hr / 2, z, L, hr, 1.75));
        const y = deckY + 0.35 + hr;
        for (let x = -L / 2 + 0.6; x <= L / 2 - 0.6; x += spacing) {
          if (rand() < 0.1) continue;
          const sc = 0.98 + rand() * 0.16;
          personMatrices.push(
            M.clone().multiply(trs(x + (rand() - 0.5) * 0.18, y, z + 0.15 + (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.5, sc, sc, sc))
          );
          shirtColors.push(rand() < 0.22 ? accent.getHex() : SHIRT_COLORS[Math.floor(rand() * SHIRT_COLORS.length)]);
          skinColors.push(SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)]);
        }
      }

      // Back wall, side walls, roof canopy and posts
      const zBack = zFront - (rows - 1) * 1.75 - 1.1;
      const wallH = 0.6 * rows + 4.5;
      batch.add('static', unitBox, 0x1f2937, local(0, deckY + 0.35 + wallH / 2, zBack, L, wallH, 0.4));
      const sideDepth = zFront + 0.875 - zBack;
      for (const sxSign of [-1, 1]) {
        batch.add(
          'static',
          unitBox,
          0xe5e7eb,
          local(sxSign * (L / 2 + 0.2), deckY + 0.35 + wallH / 2, zBack + sideDepth / 2, 0.4, wallH, sideDepth)
        );
      }
      const roofY = deckY + 0.35 + wallH;
      const roofFront = zFront + 2.2;
      const roofDepth = roofFront - zBack + 0.4;
      batch.add('static', unitBox, accent.getHex(), local(0, roofY, zBack + roofDepth / 2 - 0.2, L + 2.4, 0.35, roofDepth));
      batch.add('static', unitBox, 0xf8fafc, local(0, roofY - 0.4, roofFront, L + 2.4, 0.8, 0.22));
      for (let x = -L / 2; x <= L / 2 + 0.01; x += 11.5) {
        batch.add('static', unitCyl, 0xd1d5db, local(x, deckY + 0.35 + wallH / 2, roofFront - 0.3, 0.3, wallH, 0.3));
      }
      // Flags along the roof line
      for (let x = -L / 2 + 1; x <= L / 2; x += lowDetail ? 11 : 7.4) {
        batch.add('static', unitCyl, 0xe5e7eb, local(x, roofY + 1.9, roofFront, 0.12, 3.8, 0.12));
        addFlag(M.clone().multiply(trs(x + 0.06, roofY + 3.1, roofFront)), FLAG_COLORS[Math.floor(rand() * FLAG_COLORS.length)]);
      }
    }
  }

  // Instanced crowd (bodies + heads share matrices, so the shader keeps them in sync)
  const crowdUniforms: CrowdUniforms = {
    uPlayerPos: { value: new THREE.Vector3() },
    uHype: { value: 0.4 },
  };
  if (personMatrices.length > 0) {
    const { body, head } = buildPersonGeometries();
    const crowdMat = createCrowdMaterial(waveUniforms, crowdUniforms);
    const bodies = new THREE.InstancedMesh(body, crowdMat, personMatrices.length);
    const heads = new THREE.InstancedMesh(head, crowdMat, personMatrices.length);
    personMatrices.forEach((m, i) => {
      bodies.setMatrixAt(i, m);
      heads.setMatrixAt(i, m);
      bodies.setColorAt(i, _c.set(shirtColors[i]));
      heads.setColorAt(i, _c.set(skinColors[i]));
    });
    for (const im of [bodies, heads]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.frustumCulled = false;
      root.add(im);
    }
  }

  // =========================================================================
  // 4. Anchored spectator boats bobbing on the swell
  // =========================================================================
  interface BoatState {
    mesh: THREE.InstancedMesh;
    index: number;
    x: number;
    z: number;
    yaw: number;
    draft: number;
  }
  const boats: BoatState[] = [];
  {
    const yachtParts: THREE.BufferGeometry[] = [];
    const add = (arr: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: number, m: THREE.Matrix4) =>
      arr.push(prepGeo(g, color, false, m));
    // Yacht (~10 m)
    add(yachtParts, unitBox, 0xf8fafc, trs(0, 0.55, -0.4, 0, 3.1, 1.2, 7.6));
    add(yachtParts, new THREE.ConeGeometry(1.55, 3.2, 4), 0xf8fafc, (() => {
      const m = trs(0, 0.55, 4.9, 0, 1.4, 0.55, 1);
      m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));
      return m;
    })());
    add(yachtParts, unitBox, 0x1e3a8a, trs(0, 0.3, -0.4, 0, 3.15, 0.22, 7.65));
    add(yachtParts, unitBox, 0xf1f5f9, trs(0, 1.55, -0.9, 0, 2.4, 1.0, 3.8));
    add(yachtParts, unitBox, 0x0f172a, trs(0, 1.65, -0.6, 0, 2.45, 0.42, 3.0));
    add(yachtParts, unitBox, 0xe2e8f0, trs(0, 2.3, -1.2, 0, 2.0, 0.5, 2.2));
    add(yachtParts, unitCyl, 0xcbd5e1, trs(0, 3.4, -1.2, 0, 0.08, 2.0, 0.08));
    // A few spectators on the aft deck
    for (let p = 0; p < 3; p++) {
      const px = -0.8 + p * 0.8;
      add(yachtParts, new THREE.CylinderGeometry(0.18, 0.15, 1.0, 6), SHIRT_COLORS[(p * 5) % SHIRT_COLORS.length], trs(px, 1.65, -3.4));
      add(yachtParts, new THREE.SphereGeometry(0.14, 6, 5), SKIN_TONES[(p * 2) % SKIN_TONES.length], trs(px, 2.3, -3.4));
    }
    const yachtGeo = mergeGeometries(yachtParts, false)!;

    const speedParts: THREE.BufferGeometry[] = [];
    add(speedParts, unitBox, 0xdc2626, trs(0, 0.4, -0.2, 0, 2.2, 0.8, 5.0));
    add(speedParts, new THREE.ConeGeometry(1.1, 2.2, 4), 0xdc2626, (() => {
      const m = trs(0, 0.4, 3.4, 0, 1.4, 0.55, 1);
      m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));
      return m;
    })());
    add(speedParts, unitBox, 0xf8fafc, trs(0, 0.85, -0.6, 0, 2.0, 0.25, 3.2));
    add(speedParts, unitBox, 0x38bdf8, trs(0, 1.2, 0.9, 0, 1.8, 0.5, 0.12));
    for (let p = 0; p < 2; p++) {
      const px = -0.45 + p * 0.9;
      add(speedParts, new THREE.CylinderGeometry(0.17, 0.14, 0.9, 6), SHIRT_COLORS[(p * 7 + 2) % SHIRT_COLORS.length], trs(px, 1.35, -0.6));
      add(speedParts, new THREE.SphereGeometry(0.13, 6, 5), SKIN_TONES[(p * 3 + 1) % SKIN_TONES.length], trs(px, 1.95, -0.6));
    }
    const speedGeo = mergeGeometries(speedParts, false)!;

    const boatMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const targetCount = lowDetail ? 5 : 12;
    const placements: { x: number; z: number; yaw: number; yacht: boolean }[] = [];
    const minDist = courseWidth * HARD_WALL_FACTOR + 10;
    for (let attempt = 0; attempt < 220 && placements.length < targetCount; attempt++) {
      const s = samples[Math.floor(rand() * samples.length)];
      const side = rand() < 0.5 ? -1 : 1;
      const off = minDist + 4 + rand() * 38;
      const bx = s.x - s.dz * side * off;
      const bz = s.z + s.dx * side * off;
      if (nearestCenterDist(bx, bz) < minDist) continue;
      if (!isFree(bx, bz, 9)) continue;
      if (placements.some((p) => Math.hypot(p.x - bx, p.z - bz) < 16)) continue;
      const faceYaw = Math.atan2(s.x - bx, s.z - bz) + Math.PI / 2 + (rand() - 0.5) * 0.9;
      placements.push({ x: bx, z: bz, yaw: faceYaw, yacht: rand() < 0.55 });
      occupied.push({ x: bx, z: bz, r: 8 });
    }
    const yachts = placements.filter((p) => p.yacht);
    const speeds = placements.filter((p) => !p.yacht);
    const mk = (geo: THREE.BufferGeometry, list: typeof placements, draft: number) => {
      if (list.length === 0) return;
      const im = new THREE.InstancedMesh(geo, boatMat, list.length);
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      list.forEach((p, i) => {
        boats.push({ mesh: im, index: i, x: p.x, z: p.z, yaw: p.yaw, draft });
        im.setMatrixAt(i, trs(p.x, 0, p.z, p.yaw));
      });
      root.add(im);
    };
    mk(yachtGeo, yachts, 0.25);
    mk(speedGeo, speeds, 0.18);
  }

  // =========================================================================
  // 5. Themed coastline ring on the horizon (+ skyline / palms per track)
  // =========================================================================
  {
    const R = THREE.MathUtils.clamp(maxExtent + 170, 520, 760);
    const segs = lowDetail ? 90 : 168;
    const radii = [R, R + 14, R + 42, R + 82, R + 124, R + 160];
    const profile = [-0.06, 0.1, 0.42, 0.82, 1.0, 0.64];
    const theme = track.id;
    const baseH =
      theme === 'glacier-bay'
        ? 150
        : theme === 'aegean-caldera'
          ? 125
          : theme === 'typhoon-atoll'
            ? 92
            : theme === 'amazon-basin'
              ? 64
              : theme === 'prism-reef'
                ? 76
                : theme === 'venice-canals'
                  ? 34
                  : theme === 'drake-marina'
                    ? 42
                    : 58;
    const seedA = rand() * 6.28;
    const seedB = rand() * 6.28;
    const seedC = rand() * 6.28;

    const heights: number[][] = radii.map((_, k) => {
      const row: number[] = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        let nrm =
          0.56 + 0.24 * Math.sin(th * 3 + seedA) + 0.14 * Math.sin(th * 7 + seedB) + 0.08 * Math.sin(th * 17 + seedC);
        nrm += (rand() - 0.5) * 0.12;
        if (theme === 'glacier-bay' || theme === 'prism-reef') nrm = Math.pow(Math.max(0.05, nrm), 1.55) * 1.35;
        row.push(k === 0 ? -3 : Math.max(1.2, baseH * nrm * profile[k] + (rand() - 0.5) * 4));
      }
      return row;
    });

    const col = new THREE.Color();
    const colorFor = (h: number): THREE.Color => {
      const f = THREE.MathUtils.clamp(h / baseH, 0, 1);
      if (theme === 'glacier-bay') {
        if (h < 3) return col.set(0x3f4a55);
        if (f > 0.5) return col.set(0xf2f8ff);
        return col.set(0x4b5866).lerp(new THREE.Color(0x7a8896), f * 1.6);
      }
      if (theme === 'typhoon-atoll') {
        if (h < 3) return col.set(0x26292d);
        return col.set(0x2f4636).lerp(new THREE.Color(0x3d4248), f);
      }
      if (theme === 'drake-marina' || theme === 'venice-canals') {
        if (h < 3) return col.set(0xc9b48a);
        return col.set(0x9a8c68).lerp(new THREE.Color(0x5f6246), f);
      }
      if (theme === 'amazon-basin') {
        if (h < 3) return col.set(0x6e5839);
        return col.set(0x1f6e3c).lerp(new THREE.Color(0x0f4725), f);
      }
      if (theme === 'prism-reef') {
        if (h < 3) return col.set(0x131130);
        return col.set(0x1e1848).lerp(new THREE.Color(0x4c1d95), f);
      }
      if (theme === 'aegean-caldera') {
        if (h < 4) return col.set(0x3b2c26);
        if (f > 0.65) return col.set(0xf4f7fb);
        return col.set(0x523c33).lerp(new THREE.Color(0x7c5a4a), f * 1.3);
      }
      if (h < 3) return col.set(0xeedcaa);
      return col.set(0x3aa35b).lerp(new THREE.Color(0x1d6b3a), f);
    };

    const pos: number[] = [];
    const cols: number[] = [];
    const vert = (k: number, i: number) => {
      const ii = i % segs;
      const th = (ii / segs) * Math.PI * 2;
      const h = heights[k][ii];
      pos.push(cx + Math.cos(th) * radii[k], h, cz + Math.sin(th) * radii[k]);
      const c = colorFor(h);
      cols.push(c.r, c.g, c.b);
    };
    for (let k = 0; k < radii.length - 1; k++) {
      for (let i = 0; i < segs; i++) {
        // Facing the track centre (inward)
        vert(k, i);
        vert(k, i + 1);
        vert(k + 1, i);
        vert(k + 1, i);
        vert(k, i + 1);
        vert(k + 1, i + 1);
      }
    }
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ringGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    ringGeo.computeVertexNormals();
    // Make sure triangles face inward (toward the camera) — flip if needed
    const nAttr = ringGeo.getAttribute('normal');
    const firstNx = nAttr.getX(0);
    const firstNz = nAttr.getZ(0);
    const toCenterX = cx - pos[0];
    const toCenterZ = cz - pos[2];
    if (firstNx * toCenterX + firstNz * toCenterZ < 0 && nAttr.getY(0) < 0.999) {
      const p = ringGeo.getAttribute('position') as THREE.BufferAttribute;
      const c = ringGeo.getAttribute('color') as THREE.BufferAttribute;
      for (let t = 0; t < p.count; t += 3) {
        for (const attr of [p, c]) {
          const ax = attr.getX(t + 1);
          const ay = attr.getY(t + 1);
          const az = attr.getZ(t + 1);
          attr.setXYZ(t + 1, attr.getX(t + 2), attr.getY(t + 2), attr.getZ(t + 2));
          attr.setXYZ(t + 2, ax, ay, az);
        }
      }
      ringGeo.computeVertexNormals();
    }
    // Already non-indexed with position/normal/color — add as-is to keep its terrain colours
    batch.addRaw('ring', ringGeo);

    const ringPoint = (th: number, r: number) => ({ x: cx + Math.cos(th) * r, z: cz + Math.sin(th) * r });

    if (theme === 'dolphin-cove') {
      // Palm-lined beaches all around the lagoon rim
      const count = lowDetail ? 40 : 90;
      for (let p = 0; p < count; p++) {
        const th = rand() * Math.PI * 2;
        const pt = ringPoint(th, R + 8 + rand() * 10);
        const hgt = 9 + rand() * 6;
        const lean = (rand() - 0.5) * 0.4;
        const m = trs(pt.x, 0.5, pt.z, rand() * 6.28, 1, 1, 1, 0, lean);
        batch.add('ring', unitCyl, 0x7c5938, m.clone().multiply(trs(0, hgt / 2, 0, 0, 0.6, hgt, 0.6)));
        for (let f = 0; f < 5; f++) {
          batch.add(
            'ring',
            new THREE.ConeGeometry(0.9, 6, 4),
            0x2c9a4b,
            m.clone().multiply(trs(0, hgt, 0, (f / 5) * Math.PI * 2, 1, 1, 1, 0, 1.2)).multiply(trs(0, 2.6, 0))
          );
        }
      }
    } else if (theme === 'drake-marina') {
      // Harbour city skyline glowing at golden hour
      const winTex = makeCanvasTexture(
        128,
        128,
        (ctx) => {
          ctx.fillStyle = '#1e2633';
          ctx.fillRect(0, 0, 128, 128);
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 4; x++) {
              const lit = Math.random() < 0.45;
              ctx.fillStyle = lit ? (Math.random() < 0.5 ? '#ffd28a' : '#ffb35c') : '#2c3a4d';
              ctx.fillRect(6 + x * 31, 5 + y * 15.5, 20, 9);
            }
          }
        },
        maxAnisotropy
      );
      winTex.wrapS = THREE.RepeatWrapping;
      winTex.wrapT = THREE.RepeatWrapping;
      textures.push(winTex);
      const cityMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: winTex,
        emissiveMap: winTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.6,
      });
      batch.register('city', cityMat, true);
      const arcStart = rand() * Math.PI * 2;
      const buildings = lowDetail ? 26 : 60;
      for (let b = 0; b < buildings; b++) {
        const th = arcStart + (b / buildings) * 1.5 + (rand() - 0.5) * 0.03;
        const pt = ringPoint(th, R + 30 + rand() * 50);
        const w = 10 + rand() * 14;
        const d = 10 + rand() * 12;
        const h = 18 + Math.pow(rand(), 1.8) * 75;
        const g = new THREE.BoxGeometry(w, h, d);
        const uv = g.getAttribute('uv') as THREE.BufferAttribute;
        for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * (w / 8), uv.getY(v) * (h / 8));
        const tint = [0xb8c0cc, 0xd9cbb0, 0x9aa6b5, 0xe6e1d6, 0x8899aa][b % 5];
        batch.add('city', g, tint, trs(pt.x, h / 2 - 1, pt.z, -th));
      }
    } else if (theme === 'glacier-bay') {
      // Drifting ice floes near the fjord walls
      for (let f = 0; f < (lowDetail ? 10 : 24); f++) {
        const th = rand() * Math.PI * 2;
        const pt = ringPoint(th, R - 30 - rand() * 60);
        if (nearestCenterDist(pt.x, pt.z) < courseWidth * 2) continue;
        const sc = 3 + rand() * 7;
        batch.add('ring', new THREE.DodecahedronGeometry(1, 0), 0xe0f2fe, trs(pt.x, 0.4, pt.z, rand() * 6, sc * 1.4, sc * 0.5, sc));
      }
    } else if (theme === 'typhoon-atoll') {
      // Smouldering volcano on the far rim
      const th = rand() * Math.PI * 2;
      const pt = ringPoint(th, R + 120);
      batch.add('ring', new THREE.ConeGeometry(110, 170, 9, 1, true), 0x2a2d31, trs(pt.x, 80, pt.z));
      batch.add('ring', new THREE.ConeGeometry(36, 30, 9), 0x7f1d1d, trs(pt.x, 160, pt.z));
    } else if (theme === 'amazon-basin') {
      // Lush rainforest riverbanks & towering kapok canopy lining BOTH sides of the Amazon river
      const canopyGeo = new THREE.DodecahedronGeometry(1, 0);
      const bankGeo = new THREE.DodecahedronGeometry(1, 0);
      const bankStep = lowDetail ? 7 : 4;
      const canopyColors = [0x1b6e37, 0x228b3b, 0x15572c, 0x2d9444, 0x3b8c36];
      for (let i = 0; i < samples.length; i += bankStep) {
        const s = samples[i];
        const rx = -s.dz;
        const rz = s.dx;
        for (const side of [-1, 1]) {
          const offset = courseWidth * (1.25 + rand() * 0.28);
          const bx = s.x + rx * side * offset;
          const bz = s.z + rz * side * offset;
          if (nearestCenterDist(bx, bz) < courseWidth * 1.08) continue;
          if (!isFree(bx, bz, 12)) continue;

          // Muddy-green riverbank mound
          const bw = 11 + rand() * 9;
          const bh = 3.2 + rand() * 3.8;
          batch.add('static', bankGeo, 0x5c4b32, trs(bx, bh * 0.25 - 1.0, bz, rand() * 6, bw, bh, bw * 0.9));
          batch.add('static', bankGeo, 0x246b34, trs(bx, bh * 0.52, bz, rand() * 6, bw * 0.88, bh * 0.45, bw * 0.8));

          // Towering rainforest kapok / canopy trees rising along the bank
          const treeCount = lowDetail ? 1 : 2;
          for (let t = 0; t < treeCount; t++) {
            const tx = bx + (rand() - 0.5) * 9 + rx * side * (t * 8);
            const tz = bz + (rand() - 0.5) * 9 + rz * side * (t * 8);
            if (nearestCenterDist(tx, tz) < courseWidth * 1.08) continue;
            const trunkH = 14 + rand() * 14;
            const lean = (rand() - 0.5) * 0.24;
            const tm = trs(tx, 0.5, tz, rand() * 6.28, 1, 1, 1, 0, lean);
            batch.add('static', unitCyl, 0x5e422b, tm.clone().multiply(trs(0, trunkH * 0.5, 0, 0, 1.3, trunkH, 1.3)));
            const crownR = 6.5 + rand() * 5.5;
            const crownCol = canopyColors[Math.floor(rand() * canopyColors.length)];
            batch.add(
              'static',
              canopyGeo,
              crownCol,
              tm.clone().multiply(trs(0, trunkH + 1.2, 0, rand() * 6, crownR, crownR * 0.62, crownR))
            );
            batch.add(
              'static',
              canopyGeo,
              canopyColors[(Math.floor(rand() * canopyColors.length) + 1) % canopyColors.length],
              tm.clone().multiply(trs(crownR * 0.42, trunkH - 1.0, 0, rand() * 6, crownR * 0.65, crownR * 0.45, crownR * 0.65))
            );
          }
        }
      }
    } else if (theme === 'venice-canals') {
      // Historic Venetian palazzos with warm arched glowing windows, stone quays, striped poles & arched bridges
      const veniceTex = makeCanvasTexture(
        256,
        256,
        (ctx) => {
          ctx.fillStyle = '#d9cbb8';
          ctx.fillRect(0, 0, 256, 256);
          // Horizontal cornice bands
          ctx.fillStyle = 'rgba(70, 50, 38, 0.25)';
          ctx.fillRect(0, 78, 256, 8);
          ctx.fillRect(0, 162, 256, 8);
          // Glowing Venetian arched windows
          for (let row = 0; row < 3; row++) {
            const wy = 18 + row * 82;
            for (let colI = 0; colI < 4; colI++) {
              const wx = 18 + colI * 60;
              const lit = (row + colI) % 3 !== 1;
              ctx.fillStyle = lit ? '#ffcb77' : '#2f2936';
              ctx.beginPath();
              ctx.arc(wx + 15, wy + 16, 15, Math.PI, 0);
              ctx.lineTo(wx + 30, wy + 52);
              ctx.lineTo(wx, wy + 52);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = '#f5efe6';
              ctx.lineWidth = 3;
              ctx.stroke();
            }
          }
        },
        maxAnisotropy
      );
      veniceTex.wrapS = THREE.RepeatWrapping;
      veniceTex.wrapT = THREE.RepeatWrapping;
      textures.push(veniceTex);

      const palazzoMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: veniceTex,
        emissiveMap: veniceTex,
        emissive: 0xffb366,
        emissiveIntensity: 0.48,
      });
      batch.register('venice', palazzoMat, true);

      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
      batch.register('veniceLamps', lampMat);

      const palazzoTints = [0xe07a5f, 0xf2cc8f, 0xd88c6a, 0xe8d5c4, 0xc97b63, 0xe6b89c, 0xc7a27c];
      const roofTints = [0x8b3a2b, 0x9c4632, 0x7a3426];
      const stepB = lowDetail ? 7 : 4;

      for (let i = 0; i < samples.length; i += stepB) {
        const s = samples[i];
        const rx = -s.dz;
        const rz = s.dx;
        const yaw = Math.atan2(s.dx, s.dz);
        for (const side of [-1, 1]) {
          const bx = s.x + rx * side * (courseWidth * 1.18);
          const bz = s.z + rz * side * (courseWidth * 1.18);
          if (nearestCenterDist(bx, bz) < courseWidth * 1.06) continue;
          if (!isFree(bx, bz, 13)) continue;

          const w = 13 + rand() * 8;
          const d = 12 + rand() * 5;
          const h = 15 + rand() * 14;
          // Stone quay promenade base
          batch.add('static', unitBox, 0xd4c9b8, trs(bx - rx * side * 3.5, 0.9, bz - rz * side * 3.5, yaw, d + 4, 2.2, w + 2));
          // Palazzo body facing the canal
          const pGeo = new THREE.BoxGeometry(d, h, w);
          const uv = pGeo.getAttribute('uv') as THREE.BufferAttribute;
          for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * (w / 10), uv.getY(v) * (h / 10));
          const tint = palazzoTints[(i + (side > 0 ? 3 : 0)) % palazzoTints.length];
          batch.add('venice', pGeo, tint, trs(bx, h * 0.5 + 1.5, bz, yaw));
          // Pitched terracotta roof cap
          batch.add('static', unitBox, roofTints[i % roofTints.length], trs(bx, h + 2.3, bz, yaw, d + 0.8, 1.8, w + 0.8));

          // Venetian striped mooring pole (palo da casada) + warm canal lantern
          const px = s.x + rx * side * (courseWidth * 0.98);
          const pz = s.z + rz * side * (courseWidth * 0.98);
          const poleColor = i % 2 === 0 ? 0xdc2626 : 0x1d4ed8;
          batch.add('static', unitCyl, poleColor, trs(px, 2.4, pz, 0, 0.42, 5.2, 0.42));
          batch.add('static', unitCyl, 0xf8fafc, trs(px, 3.6, pz, 0, 0.45, 0.9, 0.45));
          if (i % (stepB * 2) === 0) {
            batch.add('veniceLamps', new THREE.SphereGeometry(0.42, 6, 6), 0xffd27d, trs(px, 5.2, pz));
          }
        }
      }

      // 6 grand arched Venetian stone bridges spanning high overhead across the canal
      const bridgeFractions = [0.1, 0.28, 0.44, 0.6, 0.76, 0.9];
      for (const bf of bridgeFractions) {
        const si = Math.floor(bf * samples.length) % samples.length;
        const s = samples[si];
        const yaw = Math.atan2(s.dx, s.dz);
        const span = courseWidth * 1.9;
        const bm = trs(s.x, 0, s.z, yaw);
        // Arching bridge deck made of 7 stepped stone segments for a classic Rialto curve
        const segsB = 7;
        for (let k = 0; k < segsB; k++) {
          const u = (k + 0.5) / segsB - 0.5; // -0.5..0.5
          const xOff = u * span;
          const archY = 14.5 - u * u * 18.0;
          const segW = span / segsB + 1.2;
          const tilt = -u * 0.55;
          batch.add('static', unitBox, 0xe7dfd1, bm.clone().multiply(trs(xOff, archY, 0, 0, segW, 1.8, 7.2, 0, tilt)));
          // Ornate parapet rails
          for (const zSide of [-3.3, 3.3]) {
            batch.add('static', unitBox, 0xf3ede2, bm.clone().multiply(trs(xOff, archY + 1.5, zSide, 0, segW, 1.4, 0.55, 0, tilt)));
          }
        }
        // Central Rialto pavilion arch atop the bridge crest + warm bridge lanterns
        batch.add('static', unitBox, 0xf5efe6, bm.clone().multiply(trs(0, 17.5, 0, 0, 7.5, 4.4, 7.6)));
        batch.add('static', unitBox, 0x9c4632, bm.clone().multiply(trs(0, 20.2, 0, 0, 8.2, 1.3, 8.2)));
        for (const lx of [-10, 0, 10]) {
          batch.add('veniceLamps', new THREE.SphereGeometry(0.55, 8, 8), 0xffe099, bm.clone().multiply(trs(lx, 15.8, -3.5)));
          batch.add('veniceLamps', new THREE.SphereGeometry(0.55, 8, 8), 0xffe099, bm.clone().multiply(trs(lx, 15.8, 3.5)));
        }
      }

      // Iconic Venetian domes & St. Mark's style campanile bell towers on the skyline
      const domeGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      for (let k = 0; k < 6; k++) {
        const th = (k / 6) * Math.PI * 2 + 0.35;
        const pt = ringPoint(th, R - 20);
        if (k % 2 === 0) {
          batch.add('static', unitCyl, 0xeadfce, trs(pt.x, 18, pt.z, 0, 26, 36, 26));
          batch.add('static', domeGeo, 0x8ea3b0, trs(pt.x, 35, pt.z, 0, 18, 22, 18));
        } else {
          batch.add('static', unitBox, 0xb85c42, trs(pt.x, 34, pt.z, 0, 10, 68, 10));
          batch.add('static', new THREE.ConeGeometry(7.5, 22, 4), 0x7a3426, trs(pt.x, 78, pt.z, Math.PI / 4));
        }
      }
    } else if (theme === 'prism-reef') {
      // Rainbow Road on Water! Towering glowing neon rainbow arches + crystalline prism islands
      const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true });
      batch.register('prismNeon', neonMat);

      const rainbowHex = [0xff3b6b, 0xff9f1c, 0xfef08a, 0x22d3ee, 0x818cf8, 0xe879f9];
      const archCount = lowDetail ? 9 : 14;
      const archSpan = courseWidth * 0.96;

      for (let a = 0; a < archCount; a++) {
        const si = Math.floor(((a + 0.5) / archCount) * samples.length) % samples.length;
        const s = samples[si];
        const yaw = Math.atan2(s.dx, s.dz);
        const am = trs(s.x, 0, s.z, yaw);

        // Twin metallic-dark pylon bases flanking the water lane
        for (const side of [-1, 1]) {
          batch.add('static', unitCyl, 0x1e1b4b, am.clone().multiply(trs(side * archSpan, 2.5, 0, 0, 4.5, 7, 4.5)));
          batch.add('prismNeon', unitCyl, rainbowHex[a % rainbowHex.length], am.clone().multiply(trs(side * archSpan, 6.2, 0, 0, 3.0, 1.4, 3.0)));
        }

        // 3 concentric glowing rainbow torus arch bands overhead
        for (let band = 0; band < 3; band++) {
          const radius = archSpan - band * 1.45;
          const torusGeo = new THREE.TorusGeometry(radius, 0.58, 8, 28, Math.PI);
          const colHex = rainbowHex[(a + band * 2) % rainbowHex.length];
          batch.add('prismNeon', torusGeo, colHex, am.clone().multiply(trs(0, 4.2, 0)));
        }
      }

      // Faceted glowing crystal spire islands ringing the course perimeter
      const crystalGeo = new THREE.ConeGeometry(1, 1, 5);
      const crystalCount = lowDetail ? 16 : 32;
      for (let c = 0; c < crystalCount; c++) {
        const si = Math.floor((c / crystalCount) * samples.length);
        const s = samples[si];
        const rx = -s.dz;
        const rz = s.dx;
        const side = c % 2 === 0 ? 1 : -1;
        const cxP = s.x + rx * side * (courseWidth * (1.45 + rand() * 0.65));
        const czP = s.z + rz * side * (courseWidth * (1.45 + rand() * 0.65));
        if (nearestCenterDist(cxP, czP) < courseWidth * 1.2) continue;
        if (!isFree(cxP, czP, 12)) continue;

        batch.add('static', new THREE.DodecahedronGeometry(8 + rand() * 5, 0), 0x1e1b4b, trs(cxP, -1, czP, rand() * 6, 1.2, 0.55, 1.2));
        for (let sp = 0; sp < 4; sp++) {
          const ang = (sp / 4) * Math.PI * 2 + rand() * 0.5;
          const h = 11 + rand() * 18;
          const r = 2.2 + rand() * 2.2;
          const tilt = 0.14 + rand() * 0.25;
          const colHex = rainbowHex[(c + sp) % rainbowHex.length];
          batch.add(
            'prismNeon',
            crystalGeo,
            colHex,
            trs(cxP + Math.cos(ang) * 3.2, h * 0.45, czP + Math.sin(ang) * 3.2, ang, r, h, r, tilt)
          );
        }
      }
    } else if (theme === 'aegean-caldera') {
      // Santorini cliffside whitewashed villages, cobalt-blue church domes & Greek windmills
      const domeGeo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const count = lowDetail ? 42 : 95;
      for (let hIdx = 0; hIdx < count; hIdx++) {
        const th = rand() * Math.PI * 2;
        const rOff = R + 22 + rand() * 68;
        const pt = ringPoint(th, rOff);
        const elev = 28 + rand() * 58;
        const w = 9 + rand() * 9;
        const d = 8 + rand() * 8;
        const h = 7 + rand() * 9;
        batch.add('static', unitBox, 0xf8fafc, trs(pt.x, elev, pt.z, -th, w, h, d));
        // Every 4th building gets an iconic Santorini cobalt-blue dome
        if (hIdx % 4 === 0) {
          batch.add('static', domeGeo, 0x1d4ed8, trs(pt.x, elev + h * 0.48, pt.z, 0, w * 0.46, w * 0.42, w * 0.46));
        }
      }
      // 6 white cylindrical Greek windmills perched along the caldera ridge
      for (let m = 0; m < 6; m++) {
        const th = (m / 6) * Math.PI * 2 + 0.2;
        const pt = ringPoint(th, R + 36);
        const ym = 52;
        batch.add('static', unitCyl, 0xffffff, trs(pt.x, ym, pt.z, 0, 8, 16, 8));
        batch.add('static', new THREE.ConeGeometry(5.2, 6, 10), 0x8b5a2b, trs(pt.x, ym + 11, pt.z));
      }
    }
  }

  // Merge every static batch (flags get their wave attribute baked from uv.x)
  batch.build(root, (key, geo) => {
    if (key === 'flags') {
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const w = new Float32Array(uv.count);
      for (let i = 0; i < uv.count; i++) w[i] = uv.getX(i);
      geo.setAttribute('aWave', new THREE.BufferAttribute(w, 1));
    }
  });

  // =========================================================================
  // 6. Sponsor blimp circling the course
  // =========================================================================
  const blimp = new THREE.Group();
  {
    const env = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 18),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.45, metalness: 0.35 })
    );
    env.scale.set(6.2, 6.2, 21);
    blimp.add(env);
    const finMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 });
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.5, 5), finMat);
      fin.position.set(0, 0, -18);
      fin.rotation.z = (f * Math.PI) / 2;
      fin.translateY(4.6);
      blimp.add(fin);
    }
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0x1f2937 }));
    gondola.position.set(0, -6.6, 1.5);
    blimp.add(gondola);
    const bannerTex = makeCanvasTexture(
      1024,
      256,
      (ctx) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 1024, 256);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, 0, 1024, 18);
        ctx.fillRect(0, 238, 1024, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold 120px ${DISPLAY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CRESTLINE GP', 512, 132, 980);
      },
      maxAnisotropy
    );
    textures.push(bannerTex);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: bannerTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
      roughness: 0.5,
    });
    for (const side of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.2), bannerMat);
      plane.position.set(side * 6.35, 0, 0);
      plane.rotation.y = side * (Math.PI / 2);
      blimp.add(plane);
    }
    root.add(blimp);
  }
  const blimpRadius = Math.max(140, maxExtent * 0.55);
  let blimpAngle = rand() * Math.PI * 2;

  // =========================================================================
  // 7. Seagulls wheeling over the stands and islands
  // =========================================================================
  interface Gull {
    ax: number;
    az: number;
    r: number;
    h: number;
    speed: number;
    phase: number;
    dir: number;
  }
  const gulls: Gull[] = [];
  const gullCount = lowDetail ? 8 : 22;
  const anchors = [
    ...standCenters,
    ...track.scenery.map((p) => ({ x: p.x, z: p.z })),
    { x: trackGeom.startPos.x, z: trackGeom.startPos.z },
  ];
  for (let g = 0; g < gullCount; g++) {
    const a = anchors[g % anchors.length];
    gulls.push({
      ax: a.x + (rand() - 0.5) * 30,
      az: a.z + (rand() - 0.5) * 30,
      r: 12 + rand() * 26,
      h: 16 + rand() * 24,
      speed: 0.25 + rand() * 0.35,
      phase: rand() * Math.PI * 2,
      dir: rand() < 0.5 ? -1 : 1,
    });
  }
  const gullGeo = new THREE.BufferGeometry();
  gullGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        // left wing
        0, 0, 0.3, -1.15, 0.05, -0.15, 0, 0, -0.35,
        // right wing
        0, 0, 0.3, 0, 0, -0.35, 1.15, 0.05, -0.15,
      ],
      3
    )
  );
  gullGeo.computeVertexNormals();
  const gullMesh = new THREE.InstancedMesh(gullGeo, createGullMaterial(waveUniforms), gullCount);
  gullMesh.frustumCulled = false;
  gullMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(gullMesh);

  // =========================================================================
  // Per-frame update
  // =========================================================================
  const update = (time: number, dt: number, playerX: number, playerZ: number, hype: number): void => {
    crowdUniforms.uPlayerPos.value.set(playerX, 0, playerZ);
    crowdUniforms.uHype.value = THREE.MathUtils.damp(crowdUniforms.uHype.value, hype, 2.5, dt);

    // Boats bob, pitch and roll on the live swell
    const touched = new Set<THREE.InstancedMesh>();
    for (const b of boats) {
      const w = sampleGerstnerWater(b.x, b.z, time, track.waves);
      const fx = Math.sin(b.yaw);
      const fz = Math.cos(b.yaw);
      const slopeFwd = w.slopeX * fx + w.slopeZ * fz;
      const slopeSide = w.slopeX * fz - w.slopeZ * fx;
      _m.copy(trs(b.x, w.height - b.draft, b.z, b.yaw, 1, 1, 1, -Math.atan(slopeFwd) * 0.7, Math.atan(slopeSide) * 0.7));
      b.mesh.setMatrixAt(b.index, _m);
      touched.add(b.mesh);
    }
    touched.forEach((m) => (m.instanceMatrix.needsUpdate = true));

    // Blimp slow orbit
    blimpAngle += dt * 0.045;
    const bx = cx + Math.cos(blimpAngle) * blimpRadius;
    const bz = cz + Math.sin(blimpAngle) * blimpRadius;
    blimp.position.set(bx, 78 + Math.sin(time * 0.3) * 2, bz);
    blimp.rotation.set(0, Math.atan2(-Math.sin(blimpAngle), Math.cos(blimpAngle)), Math.sin(time * 0.4) * 0.03);

    // Gulls
    for (let g = 0; g < gulls.length; g++) {
      const gl = gulls[g];
      const a = gl.phase + time * gl.speed * gl.dir;
      const x = gl.ax + Math.cos(a) * gl.r;
      const z = gl.az + Math.sin(a) * gl.r;
      const tx = -Math.sin(a) * gl.dir;
      const tz = Math.cos(a) * gl.dir;
      gullMesh.setMatrixAt(
        g,
        trs(x, gl.h + Math.sin(a * 2.0) * 2.2, z, Math.atan2(tx, tz), 1.1, 1.1, 1.1, 0, -0.35 * gl.dir)
      );
    }
    gullMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    textures.forEach((t) => t.dispose());
    scene.remove(root);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  };

  return { update, dispose };
}
