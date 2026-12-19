import {
  DIFFICULTY_PRESETS,
  type CircuitId,
  type RaceDifficulty,
  type TrackId,
} from '../types';
import imgDolphinCove from '../assets/images/track_dolphin_cove_1797525285831.jpg';
import imgDrakeMarina from '../assets/images/track_drake_marina_1797525284789.jpg';
import imgGlacierBay from '../assets/images/track_glacier_bay_1797525286621.jpg';
import imgTyphoonAtoll from '../assets/images/track_typhoon_atoll_1797525285301.jpg';
import imgAmazonRapids from '../assets/images/track_amazon_rapids.jpg';
import imgVeniceCanals from '../assets/images/track_venice_canals.jpg';
import imgPrismTideway from '../assets/images/track_prism_tideway.jpg';
import imgAegeanCaldera from '../assets/images/track_aegean_caldera.jpg';
import imgKyotoLanterns from '../assets/images/track_kyoto_lanterns.jpg';
import imgCoralCanyon from '../assets/images/track_coral_canyon.jpg';
import imgBiolumLagoon from '../assets/images/track_biolum_lagoon.jpg';

export interface CircuitInfo {
  id: CircuitId;
  name: string;
  subtitle: string;
  badge: string;
}

export const CIRCUITS: CircuitInfo[] = [
  {
    id: 'pacific-cup',
    name: 'Circuit 1 · Pacific Cup',
    subtitle: 'Classic Wave Race coastal lagoons, sunset marinas, arctic fjords, and storm surges.',
    badge: '4 Courses',
  },
  {
    id: 'world-tour',
    name: 'Circuit 2 · World Tour Series',
    subtitle: 'Amazon jungle rapids, Venice twilight canals, Rainbow Road prism water, and Santorini caldera.',
    badge: '4 Courses',
  },
  {
    id: 'horizon-frontiers',
    name: 'Circuit 3 · Horizon Frontiers',
    subtitle: 'Kyoto paper-lantern harbor, Red Sea sandstone canyon, and midnight bioluminescent coral atoll.',
    badge: 'NEW · 3 Courses',
  },
];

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
  circuit: CircuitId;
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
  rainbowWater?: boolean;
  biolumWater?: boolean;
  starrySky?: boolean;
  bloomStrength?: number;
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
    circuit: 'pacific-cup',
    name: 'Dolphin Cove',
    region: 'South Pacific Lagoon',
    difficulty: 'Novice',
    weather: 'Clear Midday Sun',
    swellLabel: '0.75m Gentle Swell',
    laps: 3,
    description:
      'Turquoise coral lagoon with rhythmic rollers, wide slalom channels, and twin sun-bleached launch ramps.',
    imageUrl: imgDolphinCove,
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
    circuit: 'pacific-cup',
    name: 'Drake Marina',
    region: 'Pacific Breakwater Harbor',
    difficulty: 'Intermediate',
    weather: 'Golden Hour Sunset',
    swellLabel: '1.15m Harbor Chop',
    laps: 3,
    description:
      'Technical harbor circuit threading concrete seawalls and pier pilings across rebounding golden-hour boat wakes.',
    imageUrl: imgDrakeMarina,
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
    bloomStrength: 0.36,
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
    circuit: 'pacific-cup',
    name: 'Glacier Bay',
    region: 'Nordic Fjord Circuit',
    difficulty: 'Expert',
    weather: 'Crisp Arctic Light',
    swellLabel: '1.55m Rolling Swell',
    laps: 3,
    description:
      'Long, heavy arctic ocean rollers weaving past sculpted icebergs and dark basalt sea cliffs.',
    imageUrl: imgGlacierBay,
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
    bloomStrength: 0.3,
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
    circuit: 'pacific-cup',
    name: 'Typhoon Atoll',
    region: 'Outer Pacific Squall',
    difficulty: 'Master',
    weather: 'Storm Break Squall',
    swellLabel: '2.35m Storm Surge',
    laps: 3,
    description:
      'Towering Pacific storm surges, wind-whipped whitecaps, and volcanic sea stacks built for fearless wave riders.',
    imageUrl: imgTyphoonAtoll,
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
    bloomStrength: 0.32,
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

  // =========================================================================
  // CIRCUIT 2 · WORLD TOUR SERIES
  // =========================================================================
  {
    id: 'amazon-basin',
    circuit: 'world-tour',
    name: 'Amazon Rapids',
    region: 'Amazon Rainforest River',
    difficulty: 'Intermediate',
    weather: 'Humid Jungle Sunbeams',
    swellLabel: '0.95m River Current',
    laps: 3,
    description:
      'High-speed jungle river slalom carving tight emerald S-bends under towering rainforest canopy and stilt river docks.',
    imageUrl: imgAmazonRapids,
    accentHex: '#10b981',
    parTimeMs: 98000,
    skyTopHex: 0x1d7a94,
    skyHorizonHex: 0xc8e8b5,
    fogHex: 0x9cd4a4,
    fogDensity: 0.0017,
    sunColorHex: 0xffebb0,
    sunPosition: [130, 110, -110],
    sunIntensity: 2.45,
    hemiSkyHex: 0xbef2c8,
    hemiGroundHex: 0x0d3b27,
    waterDeepHex: 0x0a3829,
    waterShallowHex: 0x1e7d5a,
    waterFoamHex: 0xe2f7eb,
    bloomStrength: 0.28,
    waves: [
      { dirX: 0.35, dirZ: 0.94, amplitude: 0.44, wavelength: 22, steepness: 0.38, speed: 1.55 },
      { dirX: -0.75, dirZ: 0.66, amplitude: 0.28, wavelength: 14, steepness: 0.32, speed: 1.75 },
      { dirX: 0.88, dirZ: -0.47, amplitude: 0.15, wavelength: 9.5, steepness: 0.26, speed: 1.95 },
      { dirX: -0.4, dirZ: -0.92, amplitude: 0.08, wavelength: 6.0, steepness: 0.2, speed: 2.2 },
    ],
    controlPoints: [
      [0, 0],
      [25, -135],
      [-55, -245],
      [75, -315],
      [230, -240],
      [185, -105],
      [275, 25],
      [175, 165],
      [25, 145],
    ],
    courseWidth: 38,
    buoyCount: 16,
    buoyPattern: ['right', 'left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right'],
    rampIndices: [0.18, 0.52, 0.8],
    scenery: [
      { kind: 'island', x: 98, z: -135, scale: 1.25, rotation: 0.7, height: 22 },
      { kind: 'island', x: 110, z: 35, scale: 1.15, rotation: 2.1, height: 18 },
      { kind: 'pier', x: -65, z: -70, scale: 1.1, rotation: 0.15, height: 4.5 },
      { kind: 'pier', x: 245, z: 115, scale: 1.0, rotation: 2.2, height: 4.5 },
    ],
  },
  {
    id: 'venice-canals',
    circuit: 'world-tour',
    name: 'Venice Grand Canal',
    region: 'Venetian Lagoon Waterways',
    difficulty: 'Expert',
    weather: 'Adriatic Golden Dusk',
    swellLabel: '0.85m Canal Wake',
    laps: 3,
    description:
      'Race beneath arched stone bridges and lantern-lit Venetian palazzos along narrow historic city canals packed with cheering piazzas.',
    imageUrl: imgVeniceCanals,
    accentHex: '#fb923c',
    parTimeMs: 104000,
    skyTopHex: 0x1e254d,
    skyHorizonHex: 0xf4986c,
    fogHex: 0xcf7c5c,
    fogDensity: 0.00145,
    sunColorHex: 0xffba73,
    sunPosition: [-170, 38, -120],
    sunIntensity: 2.35,
    hemiSkyHex: 0xffcda0,
    hemiGroundHex: 0x1c2538,
    waterDeepHex: 0x0b2938,
    waterShallowHex: 0x1e606b,
    waterFoamHex: 0xffe8cc,
    bloomStrength: 0.42,
    waves: [
      { dirX: 0.9, dirZ: 0.44, amplitude: 0.36, wavelength: 18, steepness: 0.34, speed: 1.25 },
      { dirX: -0.5, dirZ: 0.87, amplitude: 0.24, wavelength: 12, steepness: 0.3, speed: 1.45 },
      { dirX: 0.65, dirZ: -0.76, amplitude: 0.14, wavelength: 8.2, steepness: 0.25, speed: 1.7 },
      { dirX: -0.82, dirZ: -0.57, amplitude: 0.08, wavelength: 5.5, steepness: 0.2, speed: 2.0 },
    ],
    controlPoints: [
      [0, 0],
      [0, -155],
      [105, -240],
      [235, -185],
      [215, -55],
      [115, 25],
      [205, 145],
      [90, 225],
      [-30, 145],
    ],
    courseWidth: 38,
    buoyCount: 16,
    buoyPattern: ['left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right'],
    rampIndices: [0.22, 0.64],
    scenery: [],
  },
  {
    id: 'prism-reef',
    circuit: 'world-tour',
    name: 'Prism Tideway',
    region: 'Celestial Aurora Sea',
    difficulty: 'Master',
    weather: 'Cosmic Aurora Night',
    swellLabel: '1.45m Iridescent Swell',
    laps: 3,
    description:
      'Rainbow Road on water: carve across bioluminescent rainbow swells under glowing neon arches, crystal spires, and a starry aurora sky.',
    imageUrl: imgPrismTideway,
    accentHex: '#e879f9',
    parTimeMs: 108000,
    skyTopHex: 0x050317,
    skyHorizonHex: 0x221454,
    fogHex: 0x160e3b,
    fogDensity: 0.0011,
    sunColorHex: 0xd8b4fe,
    sunPosition: [140, 95, -150],
    sunIntensity: 2.1,
    hemiSkyHex: 0xa5b4fc,
    hemiGroundHex: 0x1e1b4b,
    waterDeepHex: 0x0b0e36,
    waterShallowHex: 0x22d3ee,
    waterFoamHex: 0xfef08a,
    rainbowWater: true,
    starrySky: true,
    bloomStrength: 0.65,
    waves: [
      { dirX: 0.82, dirZ: 0.57, amplitude: 0.72, wavelength: 34, steepness: 0.44, speed: 1.35 },
      { dirX: -0.58, dirZ: 0.81, amplitude: 0.42, wavelength: 21, steepness: 0.36, speed: 1.55 },
      { dirX: 0.46, dirZ: -0.89, amplitude: 0.21, wavelength: 12.5, steepness: 0.3, speed: 1.85 },
      { dirX: -0.92, dirZ: -0.39, amplitude: 0.11, wavelength: 7.5, steepness: 0.24, speed: 2.1 },
    ],
    controlPoints: [
      [0, 0],
      [0, -165],
      [120, -270],
      [275, -225],
      [310, -70],
      [190, 20],
      [265, 165],
      [135, 255],
      [-25, 180],
    ],
    courseWidth: 44,
    buoyCount: 18,
    buoyPattern: ['right', 'left', 'right', 'left', 'right', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left'],
    rampIndices: [0.14, 0.4, 0.66, 0.86],
    scenery: [],
  },
  {
    id: 'aegean-caldera',
    circuit: 'world-tour',
    name: 'Aegean Caldera',
    region: 'Santorini Volcanic Sea',
    difficulty: 'Intermediate',
    weather: 'Mediterranean Sunburst',
    swellLabel: '1.20m Aegean Chop',
    laps: 3,
    description:
      'Sun-drenched sapphire sea ringed by volcanic cliffs, whitewashed cliffside villages, cobalt-blue domes, and luxury Mediterranean yachts.',
    imageUrl: imgAegeanCaldera,
    accentHex: '#3b82f6',
    parTimeMs: 100000,
    skyTopHex: 0x0b5ed7,
    skyHorizonHex: 0x9ce3ff,
    fogHex: 0x8cd8fa,
    fogDensity: 0.00125,
    sunColorHex: 0xfff8e1,
    sunPosition: [160, 130, -80],
    sunIntensity: 2.45,
    hemiSkyHex: 0xbde8ff,
    hemiGroundHex: 0x093a66,
    waterDeepHex: 0x023e8a,
    waterShallowHex: 0x00b4d8,
    waterFoamHex: 0xf2fcff,
    bloomStrength: 0.34,
    waves: [
      { dirX: 0.78, dirZ: 0.62, amplitude: 0.58, wavelength: 30, steepness: 0.38, speed: 1.2 },
      { dirX: -0.48, dirZ: 0.88, amplitude: 0.36, wavelength: 19, steepness: 0.32, speed: 1.4 },
      { dirX: 0.91, dirZ: -0.41, amplitude: 0.18, wavelength: 11.5, steepness: 0.25, speed: 1.7 },
      { dirX: -0.32, dirZ: -0.95, amplitude: 0.09, wavelength: 7.0, steepness: 0.2, speed: 1.95 },
    ],
    controlPoints: [
      [0, 0],
      [-20, -155],
      [95, -260],
      [245, -245],
      [310, -105],
      [230, 50],
      [155, 175],
      [15, 165],
    ],
    courseWidth: 42,
    buoyCount: 16,
    buoyPattern: ['right', 'left', 'right', 'right', 'left', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right', 'left'],
    rampIndices: [0.17, 0.55, 0.84],
    scenery: [
      { kind: 'cliff', x: 135, z: -75, scale: 1.5, rotation: 0.5, height: 34 },
      { kind: 'lighthouse', x: 145, z: -42, scale: 1.05, rotation: 0.2, height: 22 },
      { kind: 'cliff', x: -135, z: -170, scale: 1.9, rotation: 1.4, height: 42 },
      { kind: 'cliff', x: 390, z: -190, scale: 2.2, rotation: 2.3, height: 48 },
    ],
  },
  // =========================================================================
  // Circuit 3 · Horizon Frontiers (3 Distinct New Courses)
  // =========================================================================
  {
    id: 'kyoto-lanterns',
    circuit: 'horizon-frontiers',
    name: 'Kyoto Lantern Bay',
    region: 'Inland Sea Twilight Harbor',
    difficulty: 'Intermediate',
    weather: 'Lantern Dusk Glow',
    swellLabel: '1.05m Harbor Rollers',
    laps: 3,
    description:
      'Atmospheric Japanese twilight cove framed by floating vermilion torii gates, warm paper lanterns, wooden shrine piers, and rhythmic harbor swells.',
    imageUrl: imgKyotoLanterns,
    accentHex: '#f43f5e',
    parTimeMs: 98000,
    skyTopHex: 0x1b1a3e,
    skyHorizonHex: 0xd97757,
    fogHex: 0x6e4756,
    fogDensity: 0.00145,
    sunColorHex: 0xffb38a,
    sunPosition: [-160, 38, -135],
    sunIntensity: 1.9,
    hemiSkyHex: 0xf4a896,
    hemiGroundHex: 0x19233c,
    waterDeepHex: 0x0b1f3a,
    waterShallowHex: 0x26547c,
    waterFoamHex: 0xffeadb,
    waves: [
      { dirX: 0.72, dirZ: 0.69, amplitude: 0.52, wavelength: 31, steepness: 0.35, speed: 1.15 },
      { dirX: -0.45, dirZ: 0.89, amplitude: 0.31, wavelength: 19, steepness: 0.28, speed: 1.35 },
      { dirX: 0.88, dirZ: -0.47, amplitude: 0.16, wavelength: 11, steepness: 0.22, speed: 1.65 },
      { dirX: -0.28, dirZ: -0.96, amplitude: 0.08, wavelength: 7.2, steepness: 0.18, speed: 1.9 },
    ],
    controlPoints: [
      [0, 0],
      [15, -145],
      [120, -240],
      [255, -210],
      [295, -80],
      [210, 30],
      [230, 165],
      [95, 205],
      [-20, 125],
    ],
    courseWidth: 42,
    buoyCount: 16,
    buoyPattern: ['right', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right', 'left'],
    rampIndices: [0.15, 0.48, 0.8],
    scenery: [
      { kind: 'island', x: 140, z: -70, scale: 1.45, rotation: 0.6, height: 26 },
      { kind: 'pier', x: -85, z: -90, scale: 1.5, rotation: 0.1, height: 8 },
      { kind: 'island', x: 365, z: -150, scale: 2.0, rotation: 1.9, height: 36 },
      { kind: 'pier', x: 165, z: 100, scale: 1.4, rotation: 1.2, height: 8 },
      { kind: 'lighthouse', x: 120, z: -45, scale: 1.0, rotation: 0.4, height: 20 },
    ],
  },
  {
    id: 'sahara-oasis',
    circuit: 'horizon-frontiers',
    name: 'Red Sea Coral Canyon',
    region: 'Crimson Sandstone Gorge',
    difficulty: 'Expert',
    weather: 'Warm Canyon Breeze',
    swellLabel: '1.35m Canyon Surges',
    laps: 3,
    description:
      'Towering terracotta sandstone cliffs carve dramatic S-bends around crystal emerald reef water with high-speed canyon funnels and triple kicker ramps.',
    imageUrl: imgCoralCanyon,
    accentHex: '#f97316',
    parTimeMs: 104000,
    skyTopHex: 0x1674a8,
    skyHorizonHex: 0xe6b88a,
    fogHex: 0xd9a87c,
    fogDensity: 0.00135,
    sunColorHex: 0xffe4b5,
    sunPosition: [155, 110, -75],
    sunIntensity: 2.1,
    hemiSkyHex: 0xf7d8b5,
    hemiGroundHex: 0x5c3621,
    waterDeepHex: 0x055b66,
    waterShallowHex: 0x18b7a7,
    waterFoamHex: 0xebfcf8,
    waves: [
      { dirX: 0.89, dirZ: 0.45, amplitude: 0.64, wavelength: 29, steepness: 0.4, speed: 1.28 },
      { dirX: -0.52, dirZ: 0.85, amplitude: 0.38, wavelength: 18, steepness: 0.33, speed: 1.48 },
      { dirX: 0.38, dirZ: -0.92, amplitude: 0.19, wavelength: 11, steepness: 0.26, speed: 1.78 },
      { dirX: -0.84, dirZ: -0.54, amplitude: 0.1, wavelength: 6.8, steepness: 0.21, speed: 2.0 },
    ],
    controlPoints: [
      [0, 0],
      [-35, -150],
      [60, -275],
      [210, -255],
      [295, -135],
      [185, -35],
      [275, 105],
      [155, 220],
      [20, 155],
    ],
    courseWidth: 38,
    buoyCount: 18,
    buoyPattern: ['left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right'],
    rampIndices: [0.18, 0.52, 0.83],
    scenery: [
      { kind: 'cliff', x: 110, z: -120, scale: 1.8, rotation: 0.3, height: 44 },
      { kind: 'cliff', x: -130, z: -140, scale: 2.2, rotation: 1.1, height: 52 },
      { kind: 'seastack', x: 140, z: 55, scale: 1.5, rotation: 2.0, height: 34 },
      { kind: 'cliff', x: 375, z: -90, scale: 2.1, rotation: 2.7, height: 48 },
      { kind: 'cliff', x: 345, z: 185, scale: 1.9, rotation: 0.8, height: 42 },
    ],
  },
  {
    id: 'biolum-lagoon',
    circuit: 'horizon-frontiers',
    name: 'Bioluminescent Trench',
    region: 'Midnight Coral Atoll',
    difficulty: 'Master',
    weather: 'Starlit Bioluminescence',
    swellLabel: '1.50m Luminous Swells',
    laps: 3,
    description:
      'Moonlit tropical trench where rolling ocean swells shimmer softly with cyan and violet bioluminescent plankton beneath natural coral arches and 4 mega-ramps.',
    imageUrl: imgBiolumLagoon,
    accentHex: '#22d3ee',
    parTimeMs: 108000,
    skyTopHex: 0x050818,
    skyHorizonHex: 0x102847,
    fogHex: 0x0b1f38,
    fogDensity: 0.0012,
    sunColorHex: 0x93c5fd,
    sunPosition: [120, 95, -140],
    sunIntensity: 1.75,
    hemiSkyHex: 0x7dd3fc,
    hemiGroundHex: 0x0c2440,
    waterDeepHex: 0x04152b,
    waterShallowHex: 0x0d7c8a,
    waterFoamHex: 0x67e8f9,
    biolumWater: true,
    starrySky: true,
    bloomStrength: 0.24,
    waves: [
      { dirX: 0.76, dirZ: 0.65, amplitude: 0.7, wavelength: 32, steepness: 0.42, speed: 1.32 },
      { dirX: -0.61, dirZ: 0.79, amplitude: 0.42, wavelength: 20, steepness: 0.35, speed: 1.52 },
      { dirX: 0.49, dirZ: -0.87, amplitude: 0.2, wavelength: 12, steepness: 0.28, speed: 1.82 },
      { dirX: -0.9, dirZ: -0.43, amplitude: 0.11, wavelength: 7.4, steepness: 0.22, speed: 2.05 },
    ],
    controlPoints: [
      [0, 0],
      [10, -165],
      [135, -275],
      [290, -210],
      [325, -55],
      [215, 55],
      [265, 195],
      [115, 255],
      [-35, 165],
    ],
    courseWidth: 44,
    buoyCount: 18,
    buoyPattern: ['right', 'left', 'right', 'right', 'left', 'left', 'right', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left'],
    rampIndices: [0.13, 0.38, 0.64, 0.87],
    scenery: [
      { kind: 'seastack', x: 145, z: -90, scale: 1.7, rotation: 0.5, height: 34 },
      { kind: 'seastack', x: -120, z: -155, scale: 2.0, rotation: 1.6, height: 40 },
      { kind: 'island', x: 385, z: -175, scale: 1.9, rotation: 2.4, height: 36 },
      { kind: 'seastack', x: 135, z: 140, scale: 1.6, rotation: 0.9, height: 30 },
    ],
  },
];

export function getTrackById(id: TrackId): TrackConfig {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

/**
 * Returns a copy of the track config whose wave spectrum is scaled by the selected RaceDifficulty
 * so both CPU buoyancy physics and GPU ocean/buoy shaders stay 100% synchronized.
 */
export function applyDifficultyToTrack(
  track: TrackConfig,
  difficulty: RaceDifficulty
): TrackConfig {
  const scale = DIFFICULTY_PRESETS[difficulty].waveScale;
  if (Math.abs(scale - 1) < 0.001) return track;
  return {
    ...track,
    waves: track.waves.map((w) => ({
      ...w,
      amplitude: w.amplitude * scale,
      steepness: Math.min(0.7, w.steepness * (0.85 + 0.15 * scale)),
    })) as TrackConfig['waves'],
  };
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

/**
 * Builds an open-water Freestyle Stunt Arena geometry with 10 varied kickers,
 * mega-ramps, and slalom practice buoys centered around (0, 0) with no lap timer.
 */
export function buildFreestyleTrackData(): BuiltTrackGeometry {
  const sampleCount = 120;
  const arenaR = 135;
  const samples: BuiltTrackGeometry['samples'] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const a = t * Math.PI * 2;
    samples.push({
      x: Math.cos(a) * arenaR,
      z: Math.sin(a) * arenaR,
      dx: -Math.sin(a),
      dz: Math.cos(a),
      t,
    });
  }

  // 10 varied jump ramps arranged for easy back-to-back trick lines
  const ramps: RampDef[] = [
    // Twin straight-ahead launch kickers right in front of spawn
    { x: 0, z: -48, yaw: Math.PI, width: 12, length: 15, height: 3.6 },
    { x: 0, z: -108, yaw: Math.PI, width: 14, length: 18, height: 4.5 },
    // Outer ring mega ramps facing inward & tangential
    { x: 68, z: -55, yaw: -Math.PI * 0.72, width: 11, length: 16, height: 3.8 },
    { x: -68, z: -55, yaw: Math.PI * 0.72, width: 11, length: 16, height: 3.8 },
    { x: 88, z: 22, yaw: -Math.PI * 0.38, width: 12, length: 17, height: 4.2 },
    { x: -88, z: 22, yaw: Math.PI * 0.38, width: 12, length: 17, height: 4.2 },
    { x: 52, z: 86, yaw: -0.25, width: 11, length: 15, height: 3.5 },
    { x: -52, z: 86, yaw: 0.25, width: 11, length: 15, height: 3.5 },
    // Center duel opposing kickers
    { x: 34, z: 0, yaw: Math.PI * 0.5, width: 10, length: 14, height: 3.2 },
    { x: -34, z: 0, yaw: -Math.PI * 0.5, width: 10, length: 14, height: 3.2 },
  ];

  // Practice slalom line along east side
  const buoys: BuoyDef[] = [
    { index: 0, t: 0.1, x: 42, z: -85, dirX: 0, dirZ: -1, side: 'right' },
    { index: 1, t: 0.2, x: 54, z: -40, dirX: 0, dirZ: -1, side: 'left' },
    { index: 2, t: 0.3, x: 42, z: 5, dirX: 0, dirZ: -1, side: 'right' },
    { index: 3, t: 0.4, x: 54, z: 50, dirX: 0, dirZ: -1, side: 'left' },
    { index: 4, t: 0.5, x: -42, z: -85, dirX: 0, dirZ: -1, side: 'left' },
    { index: 5, t: 0.6, x: -54, z: -40, dirX: 0, dirZ: -1, side: 'right' },
    { index: 6, t: 0.7, x: -42, z: 5, dirX: 0, dirZ: -1, side: 'left' },
    { index: 7, t: 0.8, x: -54, z: 50, dirX: 0, dirZ: -1, side: 'right' },
  ];

  return {
    samples,
    buoys,
    ramps,
    startPos: { x: 0, z: 18, yaw: Math.PI },
    bounds: { minX: -175, maxX: 175, minZ: -175, maxZ: 175 },
  };
}
