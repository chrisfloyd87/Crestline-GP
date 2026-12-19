import RAPIER from '@dimforge/rapier3d-compat';
import { HULL_SPECS } from '../types';
import type { BuiltTrackGeometry, BuoyDef, RampDef, TrackConfig } from './tracks';
import {
  projectOntoTrack,
  sampleGerstnerWater,
  stepCraftPhysics,
  type CraftInput,
  type CraftPhysicsState,
  type StepPhysicsResult,
} from './waterPhysics';

let rapierInitPromise: Promise<typeof RAPIER | null> | null = null;
let rapierModule: typeof RAPIER | null = null;

/**
 * Initializes the @dimforge/rapier3d-compat WASM module once and caches it.
 * Fails gracefully to null only if WASM is unavailable in an exotic environment.
 */
export function ensureRapierInitialized(): Promise<typeof RAPIER | null> {
  if (rapierModule) return Promise.resolve(rapierModule);
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init()
      .then(() => {
        rapierModule = RAPIER;
        return RAPIER;
      })
      .catch((err) => {
        console.warn('Rapier3D WASM init failed; using analytic fallback:', err);
        return null;
      });
  }
  return rapierInitPromise;
}

export function getRapierSync(): typeof RAPIER | null {
  return rapierModule;
}

interface CraftBodyEntry {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

interface KinematicPropBody {
  body: RAPIER.RigidBody;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  baseYOffset: number;
}

function yawPitchToQuat(yaw: number, pitch: number): { x: number; y: number; z: number; w: number } {
  const cy = Math.cos(yaw * 0.5);
  const sy = Math.sin(yaw * 0.5);
  const cp = Math.cos(pitch * 0.5);
  const sp = Math.sin(pitch * 0.5);
  return {
    x: cy * sp,
    y: sy * cp,
    z: -sy * sp,
    w: cy * cp,
  };
}

/**
 * Applies a smooth, one-way open-water course return cushion:
 * - NEVER blocks inward steering or velocity back onto the course!
 * - Gently damps outward drift beyond the course edge and guides out-of-bounds craft back inside.
 */
export function applyOpenWaterBounds(
  st: CraftPhysicsState,
  track: TrackConfig,
  trackGeom: BuiltTrackGeometry,
  freestyleMode: boolean,
  softFactor: number,
  dt: number
): boolean {
  if (freestyleMode) {
    const softR = 152;
    const hardR = 178;
    const dist = Math.hypot(st.x, st.z);
    if (dist <= softR) return false;
    const nx = st.x / dist; // outward radial unit vector
    const nz = st.z / dist;
    const outVel = st.vx * nx + st.vz * nz;
    // Only damp velocity going FURTHER out; never impede returning back inside!
    if (outVel > 0) {
      const damp = Math.min(1, dt * 6.5);
      st.vx -= nx * outVel * damp;
      st.vz -= nz * outVel * damp;
    }
    const excess = dist - softR;
    const inwardPush = Math.min(26, excess * 3.2) * dt;
    st.vx -= nx * inwardPush;
    st.vz -= nz * inwardPush;

    if (dist > hardR) {
      st.x = nx * hardR;
      st.z = nz * hardR;
      if (outVel > 0) {
        st.vx -= nx * outVel;
        st.vz -= nz * outVel;
      }
    }
    return true;
  }

  const proj = projectOntoTrack(st.x, st.z, trackGeom);
  const absLat = Math.abs(proj.lateral);
  const softLat = track.courseWidth * softFactor;
  if (absLat <= softLat) return false;

  const rightX = -proj.dirZ;
  const rightZ = proj.dirX;
  const sign = Math.sign(proj.lateral);
  // Outward unit normal pointing away from the centerline
  const outX = rightX * sign;
  const outZ = rightZ * sign;
  const outVel = st.vx * outX + st.vz * outZ;

  // One-way damping: ONLY resists heading further out of bounds; turning back in is 100% free!
  if (outVel > 0) {
    const damp = Math.min(1, dt * 7.0);
    st.vx -= outX * outVel * damp;
    st.vz -= outZ * outVel * damp;
  }

  // Smooth inward current guiding the jet ski gently back into the buoy lane
  const excess = absLat - softLat;
  const inwardPush = Math.min(24, excess * 3.0) * dt;
  st.vx -= outX * inwardPush;
  st.vz -= outZ * inwardPush;

  // Far outer safety leash so players can never get lost off the horizon, while keeping them free to steer back in
  const maxLeash = track.courseWidth * (softFactor + 0.65);
  if (absLat > maxLeash) {
    st.x = proj.nearestX + outX * maxLeash;
    st.z = proj.nearestZ + outZ * maxLeash;
    if (outVel > 0) {
      st.vx -= outX * outVel;
      st.vz -= outZ * outVel;
    }
  }
  return true;
}

/**
 * Rapier3D physics world synchronized with Wave Run GP's shared Gerstner wave spectrum.
 * Handles dynamic jet ski hull bodies, craft-to-craft bumps, buoy pontoon deflections,
 * floating ramp volume sensors, and one-way open-water course boundaries (never trapping craft outside!).
 */
export class RapierWaterWorld {
  private rapier: typeof RAPIER;
  private world: RAPIER.World;
  private craftBodies = new Map<string, CraftBodyEntry>();
  private buoyBodies: KinematicPropBody[] = [];
  private rampBodies: KinematicPropBody[] = [];
  private trackGeom: BuiltTrackGeometry;
  private softBoundaryFactor: number;
  private disposed = false;

  constructor(
    rapier: typeof RAPIER,
    _track: TrackConfig,
    trackGeom: BuiltTrackGeometry,
    crafts: CraftPhysicsState[],
    _freestyleMode: boolean,
    boundaryRadiusFactor: number
  ) {
    this.rapier = rapier;
    this.trackGeom = trackGeom;
    this.softBoundaryFactor = boundaryRadiusFactor;
    // Hydrodynamic gravity & buoyancy are applied explicitly via shared Gerstner sampling
    this.world = new rapier.World({ x: 0, y: 0, z: 0 });

    // 1. Dynamic rigid body + cuboid hull collider for every watercraft
    for (const craft of crafts) {
      this.addCraft(craft);
    }

    // 2. Kinematic cylinder colliders for floating slalom buoy bases (physical bump deflection)
    for (const b of trackGeom.buoys) {
      const rbDesc = rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(b.x, 0, b.z);
      const body = this.world.createRigidBody(rbDesc);
      const colDesc = rapier.ColliderDesc.cylinder(0.85, 0.72)
        .setRestitution(0.55)
        .setFriction(0.15);
      this.world.createCollider(colDesc, body);
      this.buoyBodies.push({ body, x: b.x, z: b.z, yaw: 0, pitch: 0, baseYOffset: 0.45 });
    }

    // 3. Kinematic ramp volume sensors floating on live waves
    //    (Non-blocking sensors so craft hulls never hit a blunt vertical wall at ramp entry;
    //    smooth wedge climb + lip launch are driven directly off the shared Gerstner wave height.)
    for (const r of trackGeom.ramps) {
      const slopePitch = Math.atan2(r.height, r.length);
      const rbDesc = rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(r.x, r.height * 0.45, r.z)
        .setRotation(yawPitchToQuat(r.yaw, -slopePitch));
      const body = this.world.createRigidBody(rbDesc);
      const colDesc = rapier.ColliderDesc.cuboid(r.width * 0.52, 0.35, r.length * 0.5)
        .setSensor(true);
      this.world.createCollider(colDesc, body);
      this.rampBodies.push({
        body,
        x: r.x,
        z: r.z,
        yaw: r.yaw,
        pitch: -slopePitch,
        baseYOffset: r.height * 0.35,
      });
    }
    // Note: No two-sided fixed wall barriers — one-way open-water currents in applyOpenWaterBounds()
    // allow craft that jump or drift out of bounds to always steer cleanly back inside!
  }

  public addCraft(craft: CraftPhysicsState): void {
    if (this.disposed || this.craftBodies.has(craft.id)) return;
    const spec = HULL_SPECS[craft.craft.hullId] ?? HULL_SPECS.viper;
    const rbDesc = this.rapier.RigidBodyDesc.dynamic()
      .setTranslation(craft.x, craft.y, craft.z)
      .setLinvel(craft.vx, craft.vy, craft.vz)
      .setRotation(yawPitchToQuat(craft.yaw, 0))
      .lockRotations()
      .setCcdEnabled(true)
      .setLinearDamping(0.0);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = this.rapier.ColliderDesc.cuboid(
      spec.beam * 0.52,
      0.55,
      spec.length * 0.48
    )
      .setMass(spec.mass * 180)
      .setRestitution(0.42)
      .setFriction(0.08);
    const collider = this.world.createCollider(colDesc, body);
    this.craftBodies.set(craft.id, { body, collider });
  }

  /**
   * Advances hydrodynamic forces + Rapier3D rigid-body collision solver in lockstep.
   */
  public step(
    crafts: CraftPhysicsState[],
    inputs: CraftInput[],
    track: TrackConfig,
    ramps: RampDef[],
    _buoys: BuoyDef[],
    waveTime: number,
    dt: number,
    canMove: boolean,
    freestyleMode: boolean
  ): { results: StepPhysicsResult[]; localBumpImpact: number; localOutOfBounds: boolean } {
    if (this.disposed) {
      let localOutOfBounds = false;
      const results = crafts.map((c, idx) => {
        const res = stepCraftPhysics(c, inputs[idx], track, ramps, waveTime, dt, canMove, freestyleMode);
        const oob = applyOpenWaterBounds(c, track, this.trackGeom, freestyleMode, this.softBoundaryFactor, dt);
        if (c.isLocal) localOutOfBounds = oob;
        return res;
      });
      return { results, localBumpImpact: 0, localOutOfBounds };
    }

    // 1. Update kinematic floating buoy & ramp sensors to match the shared Gerstner wave height
    for (let i = 0; i < this.buoyBodies.length; i++) {
      const b = this.buoyBodies[i];
      const w = sampleGerstnerWater(b.x, b.z, waveTime, track.waves);
      b.body.setNextKinematicTranslation({ x: b.x, y: w.height + b.baseYOffset, z: b.z });
    }
    for (let i = 0; i < this.rampBodies.length; i++) {
      const r = this.rampBodies[i];
      const w = sampleGerstnerWater(r.x, r.z, waveTime, track.waves);
      r.body.setNextKinematicTranslation({ x: r.x, y: w.height + r.baseYOffset, z: r.z });
      r.body.setNextKinematicRotation(yawPitchToQuat(r.yaw, r.pitch));
    }

    // 2. Compute hydrodynamic buoyancy, jet thrust, ramp launch & carving velocities for each craft,
    //    then feed target velocities into Rapier dynamic bodies so Rapier resolves craft/buoy collisions!
    const results: StepPhysicsResult[] = [];
    const preVelocities: { vx: number; vy: number; vz: number }[] = [];

    for (let i = 0; i < crafts.length; i++) {
      const st = crafts[i];
      const entry = this.craftBodies.get(st.id);
      if (entry) {
        const pos = entry.body.translation();
        st.x = pos.x;
        st.y = pos.y;
        st.z = pos.z;
      }

      const res = stepCraftPhysics(
        st,
        inputs[i],
        track,
        ramps,
        waveTime,
        dt,
        canMove,
        freestyleMode,
        true // defer position integration to Rapier solver!
      );
      results.push(res);
      preVelocities.push({ vx: st.vx, vy: st.vy, vz: st.vz });

      if (entry) {
        if (res.onRamp || res.rampLaunched) {
          entry.body.setTranslation({ x: st.x, y: st.y, z: st.z }, true);
        }
        entry.body.setLinvel({ x: st.vx, y: st.vy, z: st.vz }, true);
        entry.body.setRotation(yawPitchToQuat(st.yaw, 0), true);
      }
    }

    // 3. Step Rapier3D physics world (resolves hull-hull bumps & buoy deflections)
    this.world.timestep = dt;
    this.world.step();

    // 4. Read back collision-resolved positions & velocities from Rapier and apply one-way open-water bounds
    let localBumpImpact = 0;
    let localOutOfBounds = false;
    for (let i = 0; i < crafts.length; i++) {
      const st = crafts[i];
      const res = results[i];
      const entry = this.craftBodies.get(st.id);
      if (!entry) continue;
      const pos = entry.body.translation();
      const vel = entry.body.linvel();

      if (st.isLocal && !res.onRamp && !res.rampLaunched) {
        const dvx = vel.x - preVelocities[i].vx;
        const dvz = vel.z - preVelocities[i].vz;
        const deltaSpd = Math.hypot(dvx, dvz);
        if (deltaSpd > 2.8) {
          localBumpImpact = Math.min(1, deltaSpd / 14);
        }
      }

      st.x = pos.x;
      st.y = res.onRamp || res.rampLaunched ? Math.max(pos.y, st.y) : pos.y;
      st.z = pos.z;
      st.vx = vel.x;
      st.vy = res.rampLaunched ? Math.max(vel.y, preVelocities[i].vy) : vel.y;
      st.vz = vel.z;

      // Apply one-way open-water boundary return current (never traps craft outside!)
      const oob = applyOpenWaterBounds(st, track, this.trackGeom, freestyleMode, this.softBoundaryFactor, dt);
      if (st.isLocal) localOutOfBounds = oob;
      if (oob) {
        entry.body.setTranslation({ x: st.x, y: st.y, z: st.z }, true);
        entry.body.setLinvel({ x: st.vx, y: st.vy, z: st.vz }, true);
      }

      // Safety floor so a heavy collision never pushes hull deep under water
      if (!res.onRamp && !res.rampLaunched) {
        const w = sampleGerstnerWater(st.x, st.z, waveTime, track.waves);
        if (st.y < w.height - 0.52) {
          st.y = w.height - 0.52;
          if (st.vy < 0) st.vy *= 0.2;
          entry.body.setTranslation({ x: st.x, y: st.y, z: st.z }, true);
          entry.body.setLinvel({ x: st.vx, y: st.vy, z: st.vz }, true);
        }
      }
      st.speed = Math.hypot(st.vx, st.vz);
    }

    return { results, localBumpImpact, localOutOfBounds };
  }

  public teleportCraft(craft: CraftPhysicsState): void {
    const entry = this.craftBodies.get(craft.id);
    if (!entry || this.disposed) return;
    entry.body.setTranslation({ x: craft.x, y: craft.y, z: craft.z }, true);
    entry.body.setLinvel({ x: craft.vx, y: craft.vy, z: craft.vz }, true);
    entry.body.setRotation(yawPitchToQuat(craft.yaw, 0), true);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.craftBodies.clear();
    this.buoyBodies = [];
    this.rampBodies = [];
    try {
      this.world.free();
    } catch {
      // Ignore double-free
    }
  }
}
