import type { TrackId } from '../types';

export interface WaveComponent {
  dirX: number;
  dirZ: number;
  amplitude: number;
  wavelength: number;
  steepness: number;
  speed: number;
}

export interface BuoyDef {
  index: number;
  t: number; // normalized spline parameter 0..1
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  side: 'left' | 'right'; // 'right' = Red buoy (pass on RIGHT), 'left' = Yellow buoy (pass on LEFT)
}

export interface RampDef {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface SceneryPropDef {
  kind: 'island' | 'cliff' | 'iceberg' | 'breakwater' | 'lighthouse' | 'seastack' | 'pier';
  x: number;
  z: number;
  scale: number;
  rotation: number;
  height: number;
}

export interface TrackConfig {
  id: TrackId;
  name: string;
  region: string;
  difficulty: 'Novice' | 'Intermediate' | 'Expert' | 'Master';
  weather: string;
  swellLabel: string;
  laps: number;
  description: string;
  imageUrl: string;
  accentHex: string;
  parTimeMs: number;
  // Environment & rendering
  skyTopHex: number;
  skyHorizonHex: number;
  fogHex: number;
  fogDensity: number;
  sunColorHex: number;
  sunPosition: [number, number, number];
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  waterDeepHex: number;
  waterShallowHex: number;
  waterFoamHex: number;
  hasDolphins?: boolean;
  hasRain?: boolean;
  // 4-component Gerstner wave spectrum (shared identically by CPU physics & GPU shader)
  waves: [WaveComponent, WaveComponent, WaveComponent, WaveComponent];
  // Course geometry
  controlPoints: [number, number][]; // [x, z] closed loop
  courseWidth: number;
  buoyCount: number;
  buoyPattern: ('left' | 'right')[];
  rampIndices: number[]; // spline fractions (0..1)
  scenery: SceneryPropDef[];
}

export const TRACKS: TrackConfig[] = [
  {
    id: 'dolphin-cove',
    name: 'Dolphin Cove',
    region: 'South Pacific Lagoon',
    difficulty: 'Novice',
    weather: 'Clear Midday Sun',
    swellLabel: '0.75m Gentle Swell',
    laps: 3,
    description:
      'Turquoise coral lagoon with rhythmic rollers, wide slalom channels, and twin sun-bleached launch ramps.',
    imageUrl: '/src/assets/images/track_dolphin_cove_1797525285831.jpg',
    accentHex: '#06b6d4',
    parTimeMs: 92000,
    skyTopHex: 0x0e6fb8,
    skyHorizonHex: 0x8be0f7,
    fogHex: 0x82daf2,
    fogDensity: 0.0014,
    sunColorHex: 0xfff5d6,
    sunPosition: [140, 120, -90],
    sunIntensity: 2.3,
    hemiSkyHex: 0x99e6ff,
    hemiGroundHex: 0x0a5e78,
    waterDeepHex: 0x03587a,
    waterShallowHex: 0x0ec5c5,
    waterFoamHex: 0xe6fbff,
    hasDolphins: true,
    waves: [
      { dirX: 0.85, dirZ: 0.52, amplitude: 0.42, wavelength: 34, steepness: 0.32, speed: 1.05 },
      { dirX: -0.35, dirZ: 0.94, amplitude: 0.22, wavelength: 21, steepness: 0.25, speed: 1.25 },
      { dirX: 0.6, dirZ: -0.8, amplitude: 0.12, wavelength: 12, steepness: 0.2, speed: 1.5 },
      { dirX: -0.9, dirZ: -0.44, amplitude: 0.07, wavelength: 7.5, steepness: 0.16, speed: 1.8 },
    ],
    controlPoints: [
      [0, 0],
      [0, -140],
      [85, -245],
      [215, -230],
      [290, -110],
      [235, 35],
      [145, 130],
      [40, 145],
    ],
    courseWidth: 44,
    buoyCount: 14,
    buoyPattern: ['right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right', 'left'],
    rampIndices: [0.16, 0.58],
    scenery: [
      { kind: 'island', x: 125, z: -80, scale: 1.35, rotation: 0.4, height: 22 },
      { kind: 'island', x: -115, z: -185, scale: 1.8, rotation: 1.2, height: 32 },
      { kind: 'island', x: 375, z: -210, scale: 2.1, rotation: 2.4, height: 38 },
      { kind: 'island', x: 340, z: 135, scale: 1.6, rotation: 0.9, height: 28 },
      { kind: 'island', x: -105, z: 145, scale: 1.4, rotation: 3.1, height: 24 },
      { kind: 'lighthouse', x: 138, z: -48, scale: 1.0, rotation: 0.2, height: 18 },
    ],
  },
  {
    id: 'drake-marina',
    name: 'Drake Marina',
    region: 'Pacific Breakwater Harbor',
    difficulty: 'Intermediate',
    weather: 'Golden Hour Sunset',
    swellLabel: '1.15m Harbor Chop',
    laps: 3,
    description:
      'Technical harbor circuit threading concrete seawalls and pier pilings across rebounding golden-hour boat wakes.',
    imageUrl: '/src/assets/images/track_drake_marina_1797525284789.jpg',
    accentHex: '#f59e0b',
    parTimeMs: 102000,
    skyTopHex: 0x263556,
    skyHorizonHex: 0xf4a261,
    fogHex: 0xd98a5b,
    fogDensity: 0.0016,
    sunColorHex: 0xffb36b,
    sunPosition: [-180, 42, -140],
    sunIntensity: 2.5,
    hemiSkyHex: 0xffc694,
    hemiGroundHex: 0x162b42,
    waterDeepHex: 0x0a253d,
    waterShallowHex: 0x1b5c6e,
    waterFoamHex: 0xffecd9,
    waves: [
      { dirX: 0.92, dirZ: -0.39, amplitude: 0.56, wavelength: 26, steepness: 0.42, speed: 1.2 },
      { dirX: 0.24, dirZ: 0.97, amplitude: 0.38, wavelength: 17, steepness: 0.36, speed: 1.45 },
      { dirX: -0.78, dirZ: 0.62, amplitude: 0.2, wavelength: 10.5, steepness: 0.3, speed: 1.75 },
      { dirX: -0.45, dirZ: -0.89, amplitude: 0.11, wavelength: 6.5, steepness: 0.24, speed: 2.0 },
    ],
    controlPoints: [
      [0, 0],
      [0, -155],
      [-95, -245],
      [-230, -180],
      [-210, -35],
      [-95, 25],
      [-155, 140],
      [-45, 215],
      [60, 140],
    ],
    courseWidth: 40,
    buoyCount: 16,
    buoyPattern: ['left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'right', 'left', 'left', 'right', 'left'],
    rampIndices: [0.12, 0.46, 0.78],
    scenery: [
      { kind: 'breakwater', x: 78, z: -130, scale: 1.2, rotation: 0.08, height: 8 },
      { kind: 'breakwater', x: -305, z: -115, scale: 1.4, rotation: 1.5, height: 9 },
      { kind: 'pier', x: -115, z: -105, scale: 1.1, rotation: 0.5, height: 6 },
      { kind: 'lighthouse', x: -110, z: -135, scale: 1.25, rotation: 0, height: 26 },
      { kind: 'cliff', x: -290, z: 165, scale: 1.7, rotation: 0.8, height: 34 },
      { kind: 'pier', x: 110, z: 85, scale: 1.0, rotation: 1.2, height: 6 },
    ],
  },
  {
    id: 'glacier-bay',
    name: 'Glacier Bay',
    region: 'Nordic Fjord Circuit',
    difficulty: 'Expert',
    weather: 'Crisp Arctic Light',
    swellLabel: '1.55m Rolling Swell',
    laps: 3,
    description:
      'Long, heavy arctic ocean rollers weaving past sculpted icebergs and dark basalt sea cliffs.',
    imageUrl: '/src/assets/images/track_glacier_bay_1797525286621.jpg',
    accentHex: '#38bdf8',
    parTimeMs: 110000,
    skyTopHex: 0x3b678c,
    skyHorizonHex: 0xd4e8f5,
    fogHex: 0xc2dceb,
    fogDensity: 0.0015,
    sunColorHex: 0xf4faff,
    sunPosition: [120, 68, 160],
    sunIntensity: 2.1,
    hemiSkyHex: 0xd9f0ff,
    hemiGroundHex: 0x103545,
    waterDeepHex: 0x062d3d,
    waterShallowHex: 0x187382,
    waterFoamHex: 0xf0f9ff,
    waves: [
      { dirX: 0.72, dirZ: 0.69, amplitude: 0.88, wavelength: 42, steepness: 0.45, speed: 1.15 },
      { dirX: -0.64, dirZ: 0.77, amplitude: 0.46, wavelength: 24, steepness: 0.36, speed: 1.38 },
      { dirX: 0.94, dirZ: -0.34, amplitude: 0.22, wavelength: 13, steepness: 0.28, speed: 1.65 },
      { dirX: -0.25, dirZ: -0.97, amplitude: 0.12, wavelength: 7.8, steepness: 0.22, speed: 1.95 },
    ],
    controlPoints: [
      [0, 0],
      [15, -165],
      [145, -265],
      [295, -210],
      [345, -55],
      [225, 45],
      [270, 185],
      [130, 245],
      [-10, 150],
    ],
    courseWidth: 42,
    buoyCount: 16,
    buoyPattern: ['right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'right', 'left', 'right'],
    rampIndices: [0.2, 0.52, 0.82],
    scenery: [
      { kind: 'iceberg', x: 155, z: -110, scale: 1.5, rotation: 0.6, height: 24 },
      { kind: 'iceberg', x: 110, z: 105, scale: 1.3, rotation: 2.1, height: 18 },
      { kind: 'iceberg', x: -115, z: -120, scale: 1.8, rotation: 1.4, height: 28 },
      { kind: 'cliff', x: 430, z: -155, scale: 2.3, rotation: 0.3, height: 55 },
      { kind: 'cliff', x: 375, z: 245, scale: 2.1, rotation: 2.6, height: 48 },
      { kind: 'iceberg', x: 245, z: -340, scale: 1.9, rotation: 0.9, height: 30 },
    ],
  },
  {
    id: 'typhoon-atoll',
    name: 'Typhoon Atoll',
    region: 'Outer Pacific Squall',
    difficulty: 'Master',
    weather: 'Storm Break Squall',
    swellLabel: '2.35m Storm Surge',
    laps: 3,
    description:
      'Towering Pacific storm surges, wind-whipped whitecaps, and volcanic sea stacks built for fearless wave riders.',
    imageUrl: '/src/assets/images/track_typhoon_atoll_1797525285301.jpg',
    accentHex: '#ef4444',
    parTimeMs: 116000,
    skyTopHex: 0x162230,
    skyHorizonHex: 0x6b7c87,
    fogHex: 0x3b4d5c,
    fogDensity: 0.00185,
    sunColorHex: 0xffd18c,
    sunPosition: [-160, 36, -180],
    sunIntensity: 2.0,
    hemiSkyHex: 0x8da4b5,
    hemiGroundHex: 0x091a24,
    waterDeepHex: 0x051a26,
    waterShallowHex: 0x114959,
    waterFoamHex: 0xddeef5,
    hasRain: true,
    waves: [
      { dirX: 0.88, dirZ: 0.47, amplitude: 1.32, wavelength: 46, steepness: 0.56, speed: 1.4 },
      { dirX: -0.42, dirZ: 0.91, amplitude: 0.72, wavelength: 26, steepness: 0.46, speed: 1.65 },
      { dirX: 0.55, dirZ: -0.83, amplitude: 0.34, wavelength: 14, steepness: 0.36, speed: 1.95 },
      { dirX: -0.85, dirZ: -0.52, amplitude: 0.18, wavelength: 8.5, steepness: 0.28, speed: 2.25 },
    ],
    controlPoints: [
      [0, 0],
      [0, -175],
      [115, -285],
      [270, -255],
      [330, -95],
      [210, 0],
      [285, 165],
      [145, 275],
      [-45, 225],
      [-95, 95],
    ],
    courseWidth: 44,
    buoyCount: 18,
    buoyPattern: ['right', 'left', 'right', 'left', 'left', 'right', 'right', 'left', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left'],
    rampIndices: [0.15, 0.44, 0.76],
    scenery: [
      { kind: 'seastack', x: 135, z: -125, scale: 1.6, rotation: 0.5, height: 42 },
      { kind: 'seastack', x: 95, z: 120, scale: 1.4, rotation: 1.8, height: 34 },
      { kind: 'seastack', x: -175, z: -150, scale: 2.1, rotation: 2.2, height: 52 },
      { kind: 'seastack', x: 420, z: -185, scale: 2.4, rotation: 0.9, height: 58 },
      { kind: 'seastack', x: 390, z: 220, scale: 1.9, rotation: 3.0, height: 46 },
      { kind: 'lighthouse', x: 130, z: -85, scale: 1.1, rotation: 0, height: 24 },
    ],
  },
];

export function getTrackById(id: TrackId): TrackConfig {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

// Catmull-Rom closed loop interpolation (pure math, zero Three.js dependency so server.ts can share it if needed)
export function evaluateClosedSpline(
  points: [number, number][],
  tRaw: number
): { x: number; z: number; dx: number; dz: number } {
  const n = points.length;
  const tWrapped = ((tRaw % 1) + 1) % 1;
  const scaled = tWrapped * n;
  const idx = Math.floor(scaled) % n;
  const u = scaled - Math.floor(scaled);

  const p0 = points[(idx - 1 + n) % n];
  const p1 = points[idx];
  const p2 = points[(idx + 1) % n];
  const p3 = points[(idx + 2) % n];

  const u2 = u * u;
  const u3 = u2 * u;

  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * u +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);

  const z =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * u +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);

  const dx =
    0.5 *
    ((-p0[0] + p2[0]) +
      2 * (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u +
      3 * (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u2);

  const dz =
    0.5 *
    ((-p0[1] + p2[1]) +
      2 * (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u +
      3 * (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u2);

  const len = Math.hypot(dx, dz) || 1;
  return { x, z, dx: dx / len, dz: dz / len };
}

export interface BuiltTrackGeometry {
  samples: { x: number; z: number; dx: number; dz: number; t: number }[];
  buoys: BuoyDef[];
  ramps: RampDef[];
  startPos: { x: number; z: number; yaw: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export function buildTrackData(track: TrackConfig): BuiltTrackGeometry {
  const sampleCount = 240;
  const samples: BuiltTrackGeometry['samples'] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const pt = evaluateClosedSpline(track.controlPoints, t);
    samples.push({ ...pt, t });
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }

  const buoys: BuoyDef[] = [];
  for (let i = 0; i < track.buoyCount; i++) {
    // Leave clean starting straight from t=0..0.055 and finish straight 0.96..1.0
    const t = 0.065 + (i / track.buoyCount) * 0.885;
    const pt = evaluateClosedSpline(track.controlPoints, t);
    const side = track.buoyPattern[i % track.buoyPattern.length];
    // Right perpendicular of (dx, dz) in XZ plane (+X right, -Z forward): right = (-dz, dx)
    const rightX = -pt.dz;
    const rightZ = pt.dx;
    // Offset buoy slightly toward the center-opposite side so passing on the required side stays cleanly in-lane
    const lateralOffset = side === 'right' ? -4.5 : 4.5;
    buoys.push({
      index: i,
      t,
      x: pt.x + rightX * lateralOffset,
      z: pt.z + rightZ * lateralOffset,
      dirX: pt.dx,
      dirZ: pt.dz,
      side,
    });
  }

  const ramps: RampDef[] = track.rampIndices.map((t) => {
    const pt = evaluateClosedSpline(track.controlPoints, t);
    const yaw = Math.atan2(pt.dx, pt.dz);
    return {
      x: pt.x,
      z: pt.z,
      yaw,
      width: 9.5,
      length: 14,
      height: 2.9,
    };
  });

  const start = evaluateClosedSpline(track.controlPoints, 0);
  const startYaw = Math.atan2(start.dx, start.dz);

  return {
    samples,
    buoys,
    ramps,
    startPos: { x: start.x, z: start.z, yaw: startYaw },
    bounds: { minX: minX - 40, maxX: maxX + 40, minZ: minZ - 40, maxZ: maxZ + 40 },
  };
}
