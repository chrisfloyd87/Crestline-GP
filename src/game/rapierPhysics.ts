import RAPIER from '@dimforge/rapier3d-compat';
import {
  HULL_SPECS,
  type EngineClassId,
} from '../types';
import type { BuiltTrackGeometry, BuoyDef, RampDef, TrackConfig } from './tracks';
import {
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
 * Rapier3D physics world synchronized with Wave Run GP's shared Gerstner wave spectrum.
 * Handles dynamic jet ski hull bodies, craft-to-craft bumps, buoy pontoon deflections,
 * floating ramp colliders, and outer course boundary barriers.
 */
export class RapierWaterWorld {
  private rapier: typeof RAPIER;
  private world: RAPIER.World;
  private craftBodies = new Map<string, CraftBodyEntry>();
  private buoyBodies: KinematicPropBody[] = [];
  private rampBodies: KinematicPropBody[] = [];
  private disposed = false;

  constructor(
    rapier: typeof RAPIER,
    track: TrackConfig,
    trackGeom: BuiltTrackGeometry,
    crafts: CraftPhysicsState[],
    freestyleMode: boolean,
    boundaryRadiusFactor: number
  ) {
    this.rapier = rapier;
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

    // 4. Course boundary barriers (or wide circular arena fence in Freestyle mode)
    if (freestyleMode) {
      const segs = 32;
      const arenaR = 165;
      const segLen = (Math.PI * 2 * arenaR) / segs;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const bx = Math.cos(a) * arenaR;
        const bz = Math.sin(a) * arenaR;
        const yaw = Math.atan2(-Math.sin(a), Math.cos(a));
        const body = this.world.createRigidBody(
          rapier.RigidBodyDesc.fixed()
            .setTranslation(bx, 2.0, bz)
            .setRotation(yawPitchToQuat(yaw, 0))
        );
        this.world.createCollider(
          rapier.ColliderDesc.cuboid(1.2, 6.0, segLen * 0.56).setRestitution(0.45).setFriction(0.1),
          body
        );
      }
    } else {
      const samples = trackGeom.samples;
      const step = Math.max(2, Math.floor(samples.length / 48));
      const wallOffset = track.courseWidth * boundaryRadiusFactor;
      for (let i = 0; i < samples.length; i += step) {
        const s0 = samples[i];
        const s1 = samples[(i + step) % samples.length];
        for (const side of [-1, 1]) {
          const r0x = -s0.dz * side * wallOffset;
          const r0z = s0.dx * side * wallOffset;
          const r1x = -s1.dz * side * wallOffset;
          const r1z = s1.dx * side * wallOffset;
          const x0 = s0.x + r0x;
          const z0 = s0.z + r0z;
          const x1 = s1.x + r1x;
          const z1 = s1.z + r1z;
          const mx = (x0 + x1) * 0.5;
          const mz = (z0 + z1) * 0.5;
          const segLen = Math.hypot(x1 - x0, z1 - z0);
          if (segLen < 1) continue;
          const yaw = Math.atan2(x1 - x0, z1 - z0);
          const body = this.world.createRigidBody(
            rapier.RigidBodyDesc.fixed()
              .setTranslation(mx, 1.8, mz)
              .setRotation(yawPitchToQuat(yaw, 0))
          );
          this.world.createCollider(
            rapier.ColliderDesc.cuboid(1.1, 6.0, segLen * 0.54).setRestitution(0.42).setFriction(0.08),
            body
          );
        }
      }
    }
  }

  public addCraft(craft: CraftPhysicsState): void {
    if (this.disposed || this.craftBodies.has(craft.id)) return;
    const spec = HULL_SPECS[craft.craft.hullId];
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
    engineClass: EngineClassId,
    freestyleMode: boolean
  ): { results: StepPhysicsResult[]; localBumpImpact: number } {
    if (this.disposed) {
      return {
        results: crafts.map((c, idx) =>
          stepCraftPhysics(c, inputs[idx], track, ramps, waveTime, dt, canMove, engineClass, freestyleMode)
        ),
        localBumpImpact: 0,
      };
    }

    // 1. Update kinematic floating buoy & ramp colliders to match the shared Gerstner wave height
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

    // 2. Compute hydrodynamic buoyancy, jet thrust, wave launch & carving velocities for each craft,
    //    then feed the target velocities into Rapier dynamic bodies so Rapier resolves all collisions!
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
        engineClass,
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

    // 3. Step Rapier3D physics world (resolves hull-hull bumps, buoy hits & barrier contacts)
    this.world.timestep = dt;
    this.world.step();

    // 4. Read back collision-resolved positions & velocities from Rapier
    let localBumpImpact = 0;
    for (let i = 0; i < crafts.length; i++) {
      const st = crafts[i];
      const res = results[i];
      const entry = this.craftBodies.get(st.id);
      if (!entry) continue;
      const pos = entry.body.translation();
      const vel = entry.body.linvel();

      // Detect collision impulse delta on local player for splash/rumble feedback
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

    return { results, localBumpImpact };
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
