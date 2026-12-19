import type { TrackConfig, WaveComponent, RampDef, BuiltTrackGeometry } from './tracks';
import { ENGINE_CLASS_PRESETS, HULL_SPECS, type EngineClassId, type WatercraftConfig } from '../types';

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
  onRamp: boolean;
  rampLaunchCooldown: number;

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
    onRamp: false,
    rampLaunchCooldown: 0,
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
 * Checks if a craft is over a floating jump ramp and returns ramp surface height, slope pitch,
 * longitudinal progress fraction (0 = entry lip, 1 = launch crest), and approach alignment.
 */
function sampleRampUnderCraft(
  x: number,
  z: number,
  fwdX: number,
  fwdZ: number,
  waterY: number,
  ramps: RampDef[]
): { onRamp: boolean; rampY: number; rampPitch: number; frac: number; approachDot: number; rampHeight: number } {
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const cosY = Math.cos(r.yaw);
    const sinY = Math.sin(r.yaw);
    // Transform into ramp local space (+localZ along ramp climb direction (sinY, cosY))
    const localX = dx * cosY - dz * sinY;
    const localZ = dx * sinY + dz * cosY;

    if (Math.abs(localX) <= r.width * 0.6 && localZ >= -r.length * 0.56 && localZ <= r.length * 0.56) {
      const frac = Math.max(0, Math.min(1, (localZ + r.length * 0.5) / r.length));
      const rampY = waterY + frac * r.height;
      const rampPitch = Math.atan2(r.height, r.length);
      const approachDot = fwdX * sinY + fwdZ * cosY;
      return { onRamp: true, rampY, rampPitch, frac, approachDot, rampHeight: r.height };
    }
  }
  return { onRamp: false, rampY: -999, rampPitch: 0, frac: 0, approachDot: 0, rampHeight: 0 };
}

export interface StepPhysicsResult {
  splash: number;
  stuntCompleted: string | null;
  stuntPoints: number;
  boostTriggered: boolean;
  onRamp: boolean;
  rampLaunched: boolean;
}

/**
 * Advances one jet ski by dt seconds with 4-point hydrodynamic buoyancy,
 * planing, wave-crest jumping, smooth ramp climbing + lip launches, tight carving keel grip,
 * CC class scaling, and stunt tricks.
 */
export function stepCraftPhysics(
  state: CraftPhysicsState,
  input: CraftInput,
  track: TrackConfig,
  ramps: RampDef[],
  waveTime: number,
  dt: number,
  raceActive: boolean,
  engineClass: EngineClassId = '150cc',
  freestyleMode = false,
  deferIntegration = false
): StepPhysicsResult {
  const spec = HULL_SPECS[state.craft.hullId] ?? HULL_SPECS.viper;
  const cc = ENGINE_CLASS_PRESETS[engineClass];
  const engineFactor = (0.88 + state.craft.engineTune * 0.045) * cc.speedScale;
  const accelClassFactor = (0.88 + state.craft.engineTune * 0.045) * cc.accelScale;
  const handlingFactor = (0.88 + state.craft.handlingTune * 0.058) * cc.handlingScale;
  const stabilityFactor = 0.88 + state.craft.stabilityTune * 0.06;

  // Derived physical caps scaled by Engine CC class (50cc / 150cc / 250cc)
  const baseMaxSpeed = (29.5 + spec.topSpeed * 1.15) * engineFactor;
  const turboBonus = state.turboLevel * 1.6 * cc.speedScale;
  const activeBoostBonus = state.boostTimer > 0 ? 8.2 * cc.speedScale : 0;
  const maxSpeed = baseMaxSpeed + turboBonus + activeBoostBonus;
  const accelPower = (17.5 + spec.acceleration * 1.15) * accelClassFactor;
  const turnAuthority = (1.78 + spec.handling * 0.13) * handlingFactor;

  let boostTriggered = false;
  let stuntCompleted: string | null = null;
  let stuntPoints = 0;
  let rampLaunched = false;
  state.splashIntensity = Math.max(0, state.splashIntensity - dt * 2.8);
  if (state.rampLaunchCooldown > 0) {
    state.rampLaunchCooldown = Math.max(0, state.rampLaunchCooldown - dt);
  }

  // In Freestyle mode, turbo gently recharges while carving so riders can chain mega jumps
  if (freestyleMode && raceActive && state.inWater && state.speed > 10 && state.turboLevel < 4) {
    if (Math.random() < dt * 0.55) {
      state.turboLevel = Math.min(5, state.turboLevel + 1);
    }
  }

  // Trigger manual Turbo Boost if charged (at least 2 bars in Race, 1 bar in Freestyle)
  const minBoostBars = freestyleMode ? 1 : 2;
  if (raceActive && input.boost && state.turboLevel >= minBoostBars && state.boostTimer <= 0 && (state.inWater || state.airTime < 0.2)) {
    state.boostTimer = 2.0 + state.turboLevel * 0.26;
    state.turboLevel = Math.max(freestyleMode ? 1 : 0, state.turboLevel - (freestyleMode ? 1 : 2));
    boostTriggered = true;
  }
  if (state.boostTimer > 0) {
    state.boostTimer = Math.max(0, state.boostTimer - dt);
  }

  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  // 4-point hydrodynamic buoyancy sampling around the hull using the shared Gerstner wave spectrum
  const halfLen = spec.length * 0.48;
  const halfBeam = spec.beam * 0.48;

  const centerWave = sampleGerstnerWater(state.x, state.z, waveTime, track.waves);
  const bowWave = sampleGerstnerWater(state.x + fwdX * halfLen, state.z + fwdZ * halfLen, waveTime, track.waves);
  const sternWave = sampleGerstnerWater(state.x - fwdX * halfLen, state.z - fwdZ * halfLen, waveTime, track.waves);
  const portWave = sampleGerstnerWater(state.x - rightX * halfBeam, state.z - rightZ * halfBeam, waveTime, track.waves);
  const stbdWave = sampleGerstnerWater(state.x + rightX * halfBeam, state.z + rightZ * halfBeam, waveTime, track.waves);

  const rampCheck = sampleRampUnderCraft(state.x, state.z, fwdX, fwdZ, centerWave.height, ramps);
  const forwardVel = state.vx * fwdX + state.vz * fwdZ;
  const lateralVel = state.vx * rightX + state.vz * rightZ;

  // Climb ramp cleanly whenever moving forward along the ramp incline (works at 50cc, 150cc, 250cc & Freestyle)
  const ridingRamp =
    rampCheck.onRamp &&
    state.rampLaunchCooldown <= 0 &&
    rampCheck.approachDot > 0.08 &&
    forwardVel > 3.5 &&
    state.y <= rampCheck.rampY + 1.45;

  const wasOnRamp = state.onRamp;
  state.onRamp = ridingRamp;

  const supportHeight = ridingRamp ? Math.max(centerWave.height, rampCheck.rampY) : centerWave.height;
  const wasInWater = state.inWater;
  const submergence = supportHeight + 0.18 - state.y;
  const inContact = state.rampLaunchCooldown > 0 ? false : ridingRamp || submergence > -0.18;

  // Smooth visual inputs
  const effectiveThrottle = raceActive ? input.throttle : 0;
  const effectiveSteer = raceActive ? input.steer : 0;
  state.throttleVisual += (effectiveThrottle - state.throttleVisual) * Math.min(1, dt * 11);
  state.steerVisual += (effectiveSteer - state.steerVisual) * Math.min(1, dt * 12);

  if (inContact) {
    // Landing splash check
    if (!wasInWater && !ridingRamp && state.airTime > 0.26) {
      const impact = Math.min(1, Math.abs(state.vy) / 13.5);
      state.splashIntensity = Math.max(state.splashIntensity, 0.48 + impact * 0.52);

      // Evaluate trick landing!
      if (state.trickActive) {
        if (state.trickProgress >= 0.65) {
          state.stuntsLanded += 1;
          state.turboLevel = Math.min(5, state.turboLevel + (freestyleMode ? 2 : 1));
          const airBonus = Math.round(state.airTime * 450);
          stuntPoints = (state.trickType === 'barrel' ? 1200 : 1500) + airBonus;
          stuntCompleted =
            state.trickType === 'barrel' ? 'BARREL ROLL +TURBO' : 'WAVE BACKFLIP +TURBO';
        } else {
          // Rough landing slows down slightly
          state.vx *= 0.82;
          state.vz *= 0.82;
        }
        state.trickActive = false;
        state.trickType = null;
        state.trickProgress = 0;
        state.trickAngle = 0;
      } else if (state.airTime > 0.65) {
        stuntPoints = Math.round(state.airTime * 700);
        stuntCompleted = state.airTime > 1.2 ? 'MEGA AIR!' : 'BIG AIR!';
      }
    }

    state.inWater = !ridingRamp;
    if (!ridingRamp) {
      state.airTime = 0;
    }

    // Jet pump thrust (works on water and while climbing the ramp incline)
    const speedRatio = Math.max(0, forwardVel / maxSpeed);
    const thrustCurve = Math.max(0, 1 - speedRatio * speedRatio);
    let nextForwardVel = forwardVel;

    if (raceActive) {
      if (effectiveThrottle > 0.02) {
        const boostMult = state.boostTimer > 0 ? 1.62 : 1.0;
        const tuckMult = input.pitchTrim < -0.2 ? 1.05 : 1.0;
        nextForwardVel += effectiveThrottle * accelPower * (0.32 + 0.68 * thrustCurve) * boostMult * tuckMult * dt;
      }
      if (input.brake > 0.02) {
        nextForwardVel -= input.brake * 26 * dt;
      }
    }

    if (ridingRamp) {
      // Smooth deck tracking: lift hull cleanly up the ramp wedge without buoyancy fighting it
      const deckY = rampCheck.rampY + 0.16;
      if (state.y < deckY) {
        state.y += (deckY - state.y) * Math.min(1, dt * 28);
      }
      // Guarantee brisk climb speed on the ramp even in 50cc so the craft never stalls halfway up
      const minClimbSpeed = freestyleMode ? 21.5 : 17.5;
      if (raceActive && effectiveThrottle > 0.1 && nextForwardVel < minClimbSpeed) {
        nextForwardVel += (minClimbSpeed - nextForwardVel) * Math.min(1, dt * 7.5);
      }

      const climbVy = Math.max(4.5, nextForwardVel * Math.sin(rampCheck.rampPitch) * 1.15);
      state.vy = Math.max(state.vy, climbVy);

      // Fire crisp Ramp Lip Launch impulse across upper 30% of ramp (works at 50cc, 150cc, 250cc & Freestyle!)
      if (rampCheck.frac >= 0.7) {
        const freestyleAirBoost = freestyleMode ? 1.22 : 1.06;
        const heightScale = Math.sqrt(Math.max(2.6, rampCheck.rampHeight) / 2.9);
        const minLaunchVy = (freestyleMode ? 12.6 : 9.6) * cc.rampBoostScale * heightScale;
        const speedLaunchVy =
          Math.max(nextForwardVel, 18) *
          Math.sin(rampCheck.rampPitch) *
          1.62 *
          cc.rampBoostScale *
          freestyleAirBoost;
        const launchVy = Math.max(minLaunchVy, speedLaunchVy);

        state.y = Math.max(state.y, rampCheck.rampY + 0.36);
        state.vy = launchVy;
        nextForwardVel = Math.min(maxSpeed * 1.18, nextForwardVel + (freestyleMode ? 3.2 : 2.2));
        state.inWater = false;
        state.onRamp = false;
        state.rampLaunchCooldown = 0.36;
        state.airTime = 0.05;
        rampLaunched = true;
      }
    } else {
      // If we just exited a ramp top on the previous tick without firing lip launch yet, guarantee a pop
      if (wasOnRamp && forwardVel > 8 && state.rampLaunchCooldown <= 0) {
        const minPop = (freestyleMode ? 11.8 : 9.0) * cc.rampBoostScale;
        state.vy = Math.max(state.vy, minPop);
        state.inWater = false;
        state.rampLaunchCooldown = 0.32;
        rampLaunched = true;
      } else {
        // Buoyancy spring-damper force on open water
        const buoyancyStiffness = 30 * stabilityFactor;
        const buoyancyDamping = 6.6 * stabilityFactor;
        const verticalAccel = submergence * buoyancyStiffness - state.vy * buoyancyDamping;
        state.vy += verticalAccel * dt;

        // Natural wave-crest launch! Riding up a steep oncoming wave face imparts upward velocity
        if (forwardVel > 14) {
          const waveForwardSlope = (bowWave.height - sternWave.height) / (halfLen * 2);
          if (waveForwardSlope > 0.08) {
            const trimLift = input.pitchTrim > 0 ? 1.45 : input.pitchTrim < 0 ? 0.62 : 1.0;
            const crestLaunch = forwardVel * waveForwardSlope * 0.56 * trimLift * cc.rampBoostScale;
            if (state.vy < crestLaunch) {
              state.vy += (crestLaunch - state.vy) * Math.min(1, dt * 8.5);
            }
          }
        }
      }
    }

    // Hydrodynamic drag (lighter on smooth ramp surface)
    const waveChopDrag = ridingRamp
      ? 0
      : Math.max(0, (bowWave.height - sternWave.height) * 0.32) / stabilityFactor;
    const waterDrag = (ridingRamp ? 0.08 : 0.32 + waveChopDrag * 0.42) * dt;
    nextForwardVel *= Math.max(0, 1 - waterDrag);
    nextForwardVel = Math.max(-6, Math.min(maxSpeed * 1.18, nextForwardVel));

    // Tight, responsive Wave Race carving steering
    const speedSteerCurve = Math.min(1, Math.abs(nextForwardVel) / 5.5) * (0.68 + 0.32 * effectiveThrottle);
    const targetYawVel = -effectiveSteer * turnAuthority * (0.48 + 0.78 * speedSteerCurve) * (ridingRamp ? 0.45 : 1.0);
    state.yawVel += (targetYawVel - state.yawVel) * Math.min(1, dt * (9.2 + spec.handling * 0.42));
    state.yaw += state.yawVel * dt;

    // High-traction carving keel grip
    const keelGrip = (7.4 + spec.handling * 0.45) * handlingFactor;
    const nextLateralVel = lateralVel * Math.exp(-keelGrip * dt);
    const carvedEnergy = Math.abs(lateralVel - nextLateralVel) * 0.22;
    nextForwardVel = Math.min(maxSpeed * 1.18, nextForwardVel + carvedEnergy);

    // Reconstruct world XZ velocity from updated heading
    const nFwdX = Math.sin(state.yaw);
    const nFwdZ = Math.cos(state.yaw);
    const nRightX = Math.cos(state.yaw);
    const nRightZ = -Math.sin(state.yaw);

    const slopePush = ridingRamp ? 0 : 2.4 / spec.mass;
    state.vx = nFwdX * nextForwardVel + nRightX * nextLateralVel - centerWave.slopeX * slopePush * dt;
    state.vz = nFwdZ * nextForwardVel + nRightZ * nextLateralVel - centerWave.slopeZ * slopePush * dt;

    // Crisp hull pitch & roll banking aligned to ramp deck or live wave surface
    const wavePitch = ridingRamp
      ? -rampCheck.rampPitch * 1.12
      : -Math.atan2(bowWave.height - sternWave.height, halfLen * 2);
    const planingPitch = ridingRamp
      ? -0.06
      : -Math.min(0.15, (nextForwardVel / 42) * 0.13) - input.pitchTrim * 0.085;
    const targetPitch = ridingRamp ? wavePitch + planingPitch : wavePitch * 0.85 + planingPitch;

    const waveRoll = ridingRamp ? 0 : Math.atan2(stbdWave.height - portWave.height, halfBeam * 2);
    const carveBank = -effectiveSteer * Math.min(0.5, (Math.abs(nextForwardVel) / 26) * 0.48);
    const targetRoll = waveRoll * 0.52 + carveBank;

    state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * (ridingRamp ? 16 : 9.5 * stabilityFactor));
    state.roll += (targetRoll - state.roll) * Math.min(1, dt * 10.5 * stabilityFactor);
    state.riderLean += (-effectiveSteer * 0.56 - state.riderLean) * Math.min(1, dt * 10);
  } else {
    // AIRBORNE PHYSICS!
    state.inWater = false;
    state.airTime += dt;

    // Gravity
    state.vy -= GRAVITY * (freestyleMode ? 1.32 : 1.46) * dt;
    // Slight aerodynamic drag
    state.vx *= Math.exp(-0.12 * dt);
    state.vz *= Math.exp(-0.12 * dt);

    // Responsive mid-air yaw control
    state.yawVel += (-effectiveSteer * 0.85 - state.yawVel) * Math.min(1, dt * 4.0);
    state.yaw += state.yawVel * dt;

    // Initiate stunt trick mid-air!
    if (raceActive && input.trick && !state.trickActive && state.airTime > 0.12 && state.y - centerWave.height > 0.85) {
      state.trickActive = true;
      state.trickType = Math.abs(effectiveSteer) > 0.22 ? 'barrel' : 'flip';
      state.trickProgress = 0;
      state.trickAngle = 0;
    }

    if (state.trickActive) {
      state.trickProgress = Math.min(1, state.trickProgress + dt * 1.52);
      state.trickAngle = state.trickProgress * Math.PI * 2;
    } else {
      // Nose dips gracefully along ballistic trajectory
      const airPitchTarget = Math.max(-0.52, Math.min(0.45, -state.vy * 0.045 - input.pitchTrim * 0.25));
      state.pitch += (airPitchTarget - state.pitch) * Math.min(1, dt * 3.8);
      state.roll += (-effectiveSteer * 0.24 - state.roll) * Math.min(1, dt * 3.2);
    }
  }

  // Integrate world position directly only when not deferred to Rapier3D's rigid-body solver
  if (!deferIntegration) {
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.z += state.vz * dt;

    if (state.y < supportHeight - 0.55) {
      state.y = supportHeight - 0.55;
      if (state.vy < 0) state.vy *= 0.2;
    }
  }

  state.speed = Math.hypot(state.vx, state.vz);

  return {
    splash: state.splashIntensity,
    stuntCompleted,
    stuntPoints,
    boostTriggered,
    onRamp: ridingRamp,
    rampLaunched,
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
  track: TrackConfig,
  engineClass: EngineClassId = '150cc'
): CraftInput {
  const cc = ENGINE_CLASS_PRESETS[engineClass];
  const buoy = trackGeom.buoys[bot.nextBuoyIndex % Math.max(1, trackGeom.buoys.length)];

  // Aim point: correct pass side of upcoming buoy, or lookahead spline point if finished all buoys on lap
  let targetX = 0;
  let targetZ = 0;

  if (buoy && bot.nextBuoyIndex < trackGeom.buoys.length) {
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
  const baseThrottle = sharpTurn ? 0.68 * bot.botSkill : Math.min(1, 0.86 + bot.botSkill * 0.14);
  const throttle = Math.min(1, baseThrottle * Math.min(1.06, 0.72 + cc.botPaceScale * 0.28));
  const boostThresh = engineClass === '250cc' ? 3 : engineClass === '50cc' ? 5 : 4;
  const useBoost = bot.turboLevel >= boostThresh && Math.abs(angleDiff) < 0.22 && bot.inWater;

  // Keep bots softly within course corridor
  const proj = projectOntoTrack(bot.x, bot.z, trackGeom);
  const offTrack = Math.abs(proj.lateral) > track.courseWidth * 0.9;

  return {
    throttle: offTrack ? 0.85 : throttle,
    brake: sharpTurn && bot.speed > 26 * cc.speedScale ? 0.25 : 0,
    steer,
    pitchTrim: -0.25,
    boost: useBoost,
    trick: false,
  };
}
