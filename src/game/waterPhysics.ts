import type { TrackConfig, WaveComponent, RampDef, BuiltTrackGeometry } from './tracks';
import { HULL_SPECS, type WatercraftConfig } from '../types';

export interface WaveSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  slopeX: number;
  slopeZ: number;
  foam: number;
}

const TWO_PI = Math.PI * 2;
const GRAVITY = 9.81;

/**
 * Evaluates the exact same 4-component Gerstner wave spectrum used by the GPU water shader.
 * Returns wave elevation, surface normal, horizontal slopes, and crest foam factor.
 */
export function sampleGerstnerWater(
  x: number,
  z: number,
  time: number,
  waves: [WaveComponent, WaveComponent, WaveComponent, WaveComponent]
): WaveSample {
  let height = 0;
  let dHdX = 0;
  let dHdZ = 0;
  let foam = 0;

  for (let i = 0; i < 4; i++) {
    const w = waves[i];
    const k = TWO_PI / w.wavelength;
    const c = Math.sqrt(GRAVITY / k) * w.speed;
    const phase = k * (w.dirX * x + w.dirZ * z) - c * k * time;
    const sinP = Math.sin(phase);
    const cosP = Math.cos(phase);

    // Subtle Gerstner sharpening on crests for realistic ocean swells
    const sharp = 1 + w.steepness * 0.35 * cosP;
    height += w.amplitude * sinP * sharp;

    const deriv = w.amplitude * k * (cosP + w.steepness * 0.35 * (cosP * cosP - sinP * sinP));
    dHdX += deriv * w.dirX;
    dHdZ += deriv * w.dirZ;

    if (sinP > 0.35) {
      foam += (sinP - 0.35) * w.steepness * 1.15;
    }
  }

  // Normal = normalize(-dHdX, 1, -dHdZ)
  const invLen = 1 / Math.hypot(-dHdX, 1, -dHdZ);
  return {
    height,
    normalX: -dHdX * invLen,
    normalY: invLen,
    normalZ: -dHdZ * invLen,
    slopeX: dHdX,
    slopeZ: dHdZ,
    foam: Math.min(1, foam),
  };
}

export interface CraftInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  pitchTrim: number; // -1 (lean forward/nose down) .. +1 (lean back/nose up)
  boost: boolean;
  trick: boolean;
}

export interface CraftPhysicsState {
  id: string;
  racerName: string;
  isLocal: boolean;
  isBot: boolean;
  craft: WatercraftConfig;

  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;

  yaw: number; // heading in radians (0 = +Z, atan2(dx, dz))
  pitch: number; // nose up/down radians
  roll: number; // banking left/right radians
  yawVel: number;
  pitchVel: number;
  rollVel: number;

  speed: number;
  throttleVisual: number;
  steerVisual: number;
  riderLean: number;

  inWater: boolean;
  airTime: number;
  splashIntensity: number; // 0..1 transient impulse for VFX/audio

  // Stunt state
  trickActive: boolean;
  trickType: 'barrel' | 'flip' | null;
  trickProgress: number; // 0..1
  trickAngle: number;
  stuntsLanded: number;

  // Wave Race 64 buoy & lap state
  turboLevel: number; // 0..5 power bars
  boostTimer: number; // seconds remaining of active boost surge
  lap: number; // 1..totalLaps
  nextBuoyIndex: number;
  buoysCleared: number;
  consecutiveMisses: number;
  lastProgressT: number; // 0..1 spline progress
  totalProgress: number; // (lap - 1) + progressT
  lapStartTimeMs: number;
  bestLapMs: number;
  finished: boolean;
  finishTimeMs: number;

  // Bot AI parameters
  botSkill: number;
  botLaneBias: number;
}

export function createInitialCraftState(params: {
  id: string;
  racerName: string;
  isLocal: boolean;
  isBot: boolean;
  craft: WatercraftConfig;
  x: number;
  z: number;
  yaw: number;
  waveHeight: number;
  botSkill?: number;
  botLaneBias?: number;
}): CraftPhysicsState {
  return {
    id: params.id,
    racerName: params.racerName,
    isLocal: params.isLocal,
    isBot: params.isBot,
    craft: params.craft,
    x: params.x,
    y: params.waveHeight + 0.15,
    z: params.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: params.yaw,
    pitch: 0,
    roll: 0,
    yawVel: 0,
    pitchVel: 0,
    rollVel: 0,
    speed: 0,
    throttleVisual: 0,
    steerVisual: 0,
    riderLean: 0,
    inWater: true,
    airTime: 0,
    splashIntensity: 0,
    trickActive: false,
    trickType: null,
    trickProgress: 0,
    trickAngle: 0,
    stuntsLanded: 0,
    turboLevel: 1,
    boostTimer: 0,
    lap: 1,
    nextBuoyIndex: 0,
    buoysCleared: 0,
    consecutiveMisses: 0,
    lastProgressT: 0,
    totalProgress: 0,
    lapStartTimeMs: 0,
    bestLapMs: 0,
    finished: false,
    finishTimeMs: 0,
    botSkill: params.botSkill ?? 0.9,
    botLaneBias: params.botLaneBias ?? 0,
  };
}

/**
 * Checks if a craft is over a floating jump ramp and returns ramp surface height + slope pitch.
 */
function sampleRampUnderCraft(
  x: number,
  z: number,
  waterY: number,
  ramps: RampDef[]
): { onRamp: boolean; rampY: number; rampPitch: number } {
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const cosY = Math.cos(r.yaw);
    const sinY = Math.sin(r.yaw);
    // Transform into ramp local space (+localZ along ramp direction)
    const localX = dx * cosY - dz * sinY;
    const localZ = dx * sinY + dz * cosY;

    if (Math.abs(localX) <= r.width * 0.55 && localZ >= -r.length * 0.5 && localZ <= r.length * 0.55) {
      const frac = Math.max(0, Math.min(1, (localZ + r.length * 0.5) / r.length));
      const rampY = waterY + frac * r.height;
      const rampPitch = Math.atan2(r.height, r.length);
      return { onRamp: true, rampY, rampPitch };
    }
  }
  return { onRamp: false, rampY: -999, rampPitch: 0 };
}

export interface StepPhysicsResult {
  splash: number;
  stuntCompleted: string | null;
  boostTriggered: boolean;
}

/**
 * Advances one jet ski by dt seconds with 4-point hydrodynamic buoyancy,
 * planing, wave-crest jumping, carving bank angle, and stunt tricks.
 */
export function stepCraftPhysics(
  state: CraftPhysicsState,
  input: CraftInput,
  track: TrackConfig,
  ramps: RampDef[],
  waveTime: number,
  dt: number,
  raceActive: boolean
): StepPhysicsResult {
  const spec = HULL_SPECS[state.craft.hullId];
  const engineFactor = 0.88 + state.craft.engineTune * 0.045;
  const handlingFactor = 0.86 + state.craft.handlingTune * 0.055;
  const stabilityFactor = 0.85 + state.craft.stabilityTune * 0.06;

  // Derived physical caps (in m/s; ~36–46 m/s = 70–90 knots arcade-realistic Wave Race pace)
  const baseMaxSpeed = (29.5 + spec.topSpeed * 1.15) * engineFactor;
  const turboBonus = state.turboLevel * 1.55;
  const activeBoostBonus = state.boostTimer > 0 ? 7.5 : 0;
  const maxSpeed = baseMaxSpeed + turboBonus + activeBoostBonus;
  const accelPower = (16.5 + spec.acceleration * 1.1) * engineFactor;
  const turnAuthority = (1.65 + spec.handling * 0.12) * handlingFactor;

  let boostTriggered = false;
  let stuntCompleted: string | null = null;
  state.splashIntensity = Math.max(0, state.splashIntensity - dt * 2.8);

  // Trigger manual Turbo Boost if charged (at least 2 bars) and on water
  if (raceActive && input.boost && state.turboLevel >= 2 && state.boostTimer <= 0 && state.inWater) {
    state.boostTimer = 1.9 + state.turboLevel * 0.25;
    state.turboLevel = Math.max(1, state.turboLevel - 2);
    boostTriggered = true;
  }
  if (state.boostTimer > 0) {
    state.boostTimer = Math.max(0, state.boostTimer - dt);
  }

  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  // 4-point hydrodynamic buoyancy sampling around the hull
  const halfLen = spec.length * 0.48;
  const halfBeam = spec.beam * 0.48;

  const centerWave = sampleGerstnerWater(state.x, state.z, waveTime, track.waves);
  const bowWave = sampleGerstnerWater(state.x + fwdX * halfLen, state.z + fwdZ * halfLen, waveTime, track.waves);
  const sternWave = sampleGerstnerWater(state.x - fwdX * halfLen, state.z - fwdZ * halfLen, waveTime, track.waves);
  const portWave = sampleGerstnerWater(state.x - rightX * halfBeam, state.z - rightZ * halfBeam, waveTime, track.waves);
  const stbdWave = sampleGerstnerWater(state.x + rightX * halfBeam, state.z + rightZ * halfBeam, waveTime, track.waves);

  const rampCheck = sampleRampUnderCraft(state.x, state.z, centerWave.height, ramps);
  const supportHeight = rampCheck.onRamp ? Math.max(centerWave.height, rampCheck.rampY) : centerWave.height;

  const wasInWater = state.inWater;
  const submergence = supportHeight + 0.18 - state.y;
  const inContact = submergence > -0.18;

  // Forward & lateral velocity components
  const forwardVel = state.vx * fwdX + state.vz * fwdZ;
  const lateralVel = state.vx * rightX + state.vz * rightZ;

  // Smooth visual inputs
  const effectiveThrottle = raceActive ? input.throttle : 0;
  const effectiveSteer = raceActive ? input.steer : 0;
  state.throttleVisual += (effectiveThrottle - state.throttleVisual) * Math.min(1, dt * 10);
  state.steerVisual += (effectiveSteer - state.steerVisual) * Math.min(1, dt * 10);

  if (inContact) {
    // Landing splash check
    if (!wasInWater && state.airTime > 0.28) {
      const impact = Math.min(1, Math.abs(state.vy) / 14);
      state.splashIntensity = Math.max(state.splashIntensity, 0.45 + impact * 0.55);

      // Evaluate trick landing!
      if (state.trickActive) {
        if (state.trickProgress >= 0.72) {
          state.stuntsLanded += 1;
          state.turboLevel = Math.min(5, state.turboLevel + 1);
          stuntCompleted = state.trickType === 'barrel' ? 'BARREL ROLL +TURBO' : 'WAVE BACKFLIP +TURBO';
        } else {
          // Rough landing slows down slightly
          state.vx *= 0.72;
          state.vz *= 0.72;
        }
        state.trickActive = false;
        state.trickType = null;
        state.trickProgress = 0;
        state.trickAngle = 0;
      } else if (state.airTime > 0.75) {
        stuntCompleted = 'BIG AIR';
      }
    }

    state.inWater = true;
    state.airTime = 0;

    // Buoyancy spring-damper force
    const buoyancyStiffness = 28 * stabilityFactor;
    const buoyancyDamping = 6.2 * stabilityFactor;
    const verticalAccel = submergence * buoyancyStiffness - state.vy * buoyancyDamping;
    state.vy += verticalAccel * dt;

    // Ramp launch impulse!
    if (rampCheck.onRamp && forwardVel > 8) {
      const targetRampVy = forwardVel * Math.sin(rampCheck.rampPitch) * 0.92;
      if (state.vy < targetRampVy) {
        state.vy += (targetRampVy - state.vy) * Math.min(1, dt * 14);
      }
    } else if (forwardVel > 16) {
      // Natural wave-crest launch! Riding up a steep oncoming wave face imparts upward velocity
      const waveForwardSlope = (bowWave.height - sternWave.height) / (halfLen * 2);
      if (waveForwardSlope > 0.08) {
        const trimLift = input.pitchTrim > 0 ? 1.38 : input.pitchTrim < 0 ? 0.65 : 1.0;
        const crestLaunch = forwardVel * waveForwardSlope * 0.48 * trimLift;
        if (state.vy < crestLaunch) {
          state.vy += (crestLaunch - state.vy) * Math.min(1, dt * 7.5);
        }
      }
    }

    // Jet pump thrust (works best when hull is in the water)
    const speedRatio = Math.max(0, forwardVel / maxSpeed);
    const thrustCurve = Math.max(0, 1 - speedRatio * speedRatio);
    let nextForwardVel = forwardVel;

    if (raceActive) {
      if (effectiveThrottle > 0.02) {
        const boostMult = state.boostTimer > 0 ? 1.55 : 1.0;
        // Tucking forward cuts through waves with slightly higher top speed
        const tuckMult = input.pitchTrim < -0.2 ? 1.04 : 1.0;
        nextForwardVel += effectiveThrottle * accelPower * (0.28 + 0.72 * thrustCurve) * boostMult * tuckMult * dt;
      }
      if (input.brake > 0.02) {
        nextForwardVel -= input.brake * 24 * dt;
      }
    }

    // Hydrodynamic drag (higher when plowing through steep oncoming chop)
    const waveChopDrag = Math.max(0, (bowWave.height - sternWave.height) * 0.35) / stabilityFactor;
    const waterDrag = (0.34 + waveChopDrag * 0.45) * dt;
    nextForwardVel *= Math.max(0, 1 - waterDrag);
    nextForwardVel = Math.max(-6, Math.min(maxSpeed * 1.12, nextForwardVel));

    // Steering: Wave Race jet skis turn sharpest with throttle + carving bite
    const speedSteerCurve = Math.min(1, Math.abs(nextForwardVel) / 6.5) * (0.65 + 0.35 * effectiveThrottle);
    const targetYawVel = -effectiveSteer * turnAuthority * (0.45 + 0.75 * speedSteerCurve);
    state.yawVel += (targetYawVel - state.yawVel) * Math.min(1, dt * (7.5 + spec.handling * 0.35));
    state.yaw += state.yawVel * dt;

    // Carving keel grip: converts part of lateral drift into forward carved momentum (Wave Race feel!)
    const keelGrip = (5.4 + spec.handling * 0.35) * handlingFactor;
    const nextLateralVel = lateralVel * Math.exp(-keelGrip * dt);

    // Reconstruct world XZ velocity from updated heading
    const nFwdX = Math.sin(state.yaw);
    const nFwdZ = Math.cos(state.yaw);
    const nRightX = Math.cos(state.yaw);
    const nRightZ = -Math.sin(state.yaw);

    // Subtle wave-slope drift push
    const slopePush = 3.2 / spec.mass;
    state.vx = nFwdX * nextForwardVel + nRightX * nextLateralVel - centerWave.slopeX * slopePush * dt;
    state.vz = nFwdZ * nextForwardVel + nRightZ * nextLateralVel - centerWave.slopeZ * slopePush * dt;

    // Hull pitch & roll alignment to live wave surface + carving bank angle
    const wavePitch = rampCheck.onRamp
      ? -rampCheck.rampPitch
      : -Math.atan2(bowWave.height - sternWave.height, halfLen * 2);
    const planingPitch = -Math.min(0.14, (nextForwardVel / 42) * 0.12) - input.pitchTrim * 0.08;
    const targetPitch = wavePitch * 0.85 + planingPitch;

    const waveRoll = Math.atan2(stbdWave.height - portWave.height, halfBeam * 2);
    const carveBank = -effectiveSteer * Math.min(0.46, (Math.abs(nextForwardVel) / 28) * 0.44);
    const targetRoll = waveRoll * 0.55 + carveBank;

    state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 8.5 * stabilityFactor);
    state.roll += (targetRoll - state.roll) * Math.min(1, dt * 9.0 * stabilityFactor);
    state.riderLean += (-effectiveSteer * 0.52 - state.riderLean) * Math.min(1, dt * 9);
  } else {
    // AIRBORNE PHYSICS!
    state.inWater = false;
    state.airTime += dt;

    // Gravity
    state.vy -= GRAVITY * 1.48 * dt;
    // Slight aerodynamic drag
    state.vx *= Math.exp(-0.14 * dt);
    state.vz *= Math.exp(-0.14 * dt);

    // Gentle mid-air yaw control
    state.yawVel += (-effectiveSteer * 0.7 - state.yawVel) * Math.min(1, dt * 3.5);
    state.yaw += state.yawVel * dt;

    // Initiate stunt trick mid-air!
    if (raceActive && input.trick && !state.trickActive && state.airTime > 0.14 && state.y - centerWave.height > 1.0) {
      state.trickActive = true;
      state.trickType = Math.abs(effectiveSteer) > 0.25 ? 'barrel' : 'flip';
      state.trickProgress = 0;
      state.trickAngle = 0;
    }

    if (state.trickActive) {
      state.trickProgress = Math.min(1, state.trickProgress + dt * 1.45);
      state.trickAngle = state.trickProgress * Math.PI * 2;
    } else {
      // Nose dips gracefully along ballistic trajectory
      const airPitchTarget = Math.max(-0.52, Math.min(0.45, -state.vy * 0.045 - input.pitchTrim * 0.25));
      state.pitch += (airPitchTarget - state.pitch) * Math.min(1, dt * 3.5);
      state.roll += (-effectiveSteer * 0.22 - state.roll) * Math.min(1, dt * 3.0);
    }
  }

  // Integrate world position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Prevent hull sinking deep below wave surface
  if (state.y < supportHeight - 0.55) {
    state.y = supportHeight - 0.55;
    if (state.vy < 0) state.vy *= -0.15;
  }

  state.speed = Math.hypot(state.vx, state.vz);

  return {
    splash: state.splashIntensity,
    stuntCompleted,
    boostTriggered,
  };
}

/**
 * Evaluates closest spline t (0..1) and signed lateral offset from centerline.
 */
export function projectOntoTrack(
  x: number,
  z: number,
  trackGeom: BuiltTrackGeometry
): { t: number; distSq: number; lateral: number; dirX: number; dirZ: number; nearestX: number; nearestZ: number } {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  const samples = trackGeom.samples;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }

  const best = samples[bestIdx];
  const rightX = -best.dz;
  const rightZ = best.dx;
  const lateral = (x - best.x) * rightX + (z - best.z) * rightZ;

  return {
    t: best.t,
    distSq: bestDistSq,
    lateral,
    dirX: best.dx,
    dirZ: best.dz,
    nearestX: best.x,
    nearestZ: best.z,
  };
}

/**
 * Smart Wave Race AI rival steering toward the correct side of every red/yellow slalom buoy.
 */
export function computeBotInput(
  bot: CraftPhysicsState,
  trackGeom: BuiltTrackGeometry,
  track: TrackConfig
): CraftInput {
  const buoy = trackGeom.buoys[bot.nextBuoyIndex % trackGeom.buoys.length];

  // Aim point: correct pass side of upcoming buoy, or lookahead spline point if finished all buoys on lap
  let targetX = 0;
  let targetZ = 0;

  if (bot.nextBuoyIndex < trackGeom.buoys.length) {
    const rightX = -buoy.dirZ;
    const rightZ = buoy.dirX;
    const passOffset = buoy.side === 'right' ? 9.5 : -9.5;
    targetX = buoy.x + rightX * (passOffset + bot.botLaneBias * 2.8);
    targetZ = buoy.z + rightZ * (passOffset + bot.botLaneBias * 2.8);
  } else {
    // Head through start/finish line
    targetX = trackGeom.startPos.x + bot.botLaneBias * 4;
    targetZ = trackGeom.startPos.z;
  }

  const dx = targetX - bot.x;
  const dz = targetZ - bot.z;
  const desiredYaw = Math.atan2(dx, dz);
  let angleDiff = desiredYaw - bot.yaw;
  while (angleDiff > Math.PI) angleDiff -= TWO_PI;
  while (angleDiff < -Math.PI) angleDiff += TWO_PI;

  const steer = Math.max(-1, Math.min(1, -angleDiff * 1.9));
  const sharpTurn = Math.abs(angleDiff) > 0.72;
  const throttle = sharpTurn ? 0.68 * bot.botSkill : Math.min(1, 0.88 + bot.botSkill * 0.14);
  const useBoost = bot.turboLevel >= 4 && Math.abs(angleDiff) < 0.22 && bot.inWater;

  // Keep bots softly within course corridor
  const proj = projectOntoTrack(bot.x, bot.z, trackGeom);
  const offTrack = Math.abs(proj.lateral) > track.courseWidth * 0.9;

  return {
    throttle: offTrack ? 0.85 : throttle,
    brake: sharpTurn && bot.speed > 26 ? 0.25 : 0,
    steer,
    pitchTrim: -0.25,
    boost: useBoost,
    trick: false,
  };
}
