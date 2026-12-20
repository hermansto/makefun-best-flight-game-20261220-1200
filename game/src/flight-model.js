// Realistic 3D flight dynamics, aerodynamic stall, fuel consumption, damage,
// runway takeoff/landing evaluation, and crash physics for the NW-7 Nightwing.

import { clamp, DEG2RAD, forwardFromAngles, RAD2DEG, wrapAngle } from './math3d.js';
import { sampleTerrainHeight } from './terrain.js';

export const KTS_PER_MPS = 1.94384;
export const FT_PER_M = 3.28084;
export const FPM_PER_MPS = FT_PER_M * 60;
const GRAVITY = 9.81;

export function createAircraftState(missionDef, mode = 'runway') {
  const fuelMax = missionDef.fuelSeconds;
  if (mode === 'runway') {
    return {
      x: -155,
      y: 8.0,
      z: 0,
      vx: 16,
      vy: 0,
      vz: 0,
      yaw: Math.PI * 0.5, // East on RWY 09
      pitch: 0,
      roll: 0,
      pitchRate: 0,
      rollRate: 0,
      throttle: 0.72,
      fuel: fuelMax,
      fuelMax,
      gearDown: true,
      gearAnim: 1,
      brakes: false,
      onGround: true,
      airborneOnce: false,
      stalled: false,
      stallFactor: 0,
      damage: 0,
      crashed: false,
      crashReason: '',
      landed: false,
      landingQuality: 0,
      landingInfo: '',
      elapsed: 0,
      boostTimer: 0,
      particles: [],
      warningText: '',
      warningSeverity: 'info',
    };
  }

  // Airborne spawn for specific mission checkpoints / reproducible showcase scenarios
  const p = mode;
  const speed = p.speed ?? 92;
  const fwd = forwardFromAngles(p.yaw ?? Math.PI * 0.5, p.pitch ?? 0.04);
  return {
    x: p.x,
    y: p.y,
    z: p.z,
    vx: fwd.x * speed,
    vy: fwd.y * speed,
    vz: fwd.z * speed,
    yaw: p.yaw ?? Math.PI * 0.5,
    pitch: p.pitch ?? 0.04,
    roll: p.roll ?? 0,
    pitchRate: 0,
    rollRate: 0,
    throttle: p.throttle ?? 0.78,
    fuel: p.fuel ?? fuelMax * 0.82,
    fuelMax,
    gearDown: p.gearDown ?? false,
    gearAnim: p.gearDown ? 1 : 0,
    brakes: p.brakes ?? false,
    onGround: false,
    airborneOnce: true,
    stalled: false,
    stallFactor: 0,
    damage: 0,
    crashed: false,
    crashReason: '',
    landed: false,
    landingQuality: 0,
    landingInfo: '',
    elapsed: p.elapsed ?? 22,
    boostTimer: 0,
    particles: [],
    warningText: '',
    warningSeverity: 'info',
  };
}

function emitParticles(ac, count, type) {
  for (let i = 0; i < count; i++) {
    const life = 0.6 + Math.random() * 1.1;
    ac.particles.push({
      x: ac.x + (Math.random() - 0.5) * 6,
      y: ac.y + (Math.random() - 0.5) * 4,
      z: ac.z + (Math.random() - 0.5) * 6,
      vx: ac.vx * 0.25 + (Math.random() - 0.5) * 34,
      vy: 6 + Math.random() * 26,
      vz: ac.vz * 0.25 + (Math.random() - 0.5) * 34,
      life,
      maxLife: life,
      size: type === 'spark' ? 2.5 + Math.random() * 3.5 : 6 + Math.random() * 10,
      color: type === 'spark' ? (Math.random() > 0.4 ? '#ffaa33' : '#fff0a8') : '#7b8599',
    });
  }
}

function updateParticles(ac, dt) {
  for (let i = ac.particles.length - 1; i >= 0; i--) {
    const p = ac.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      ac.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 16 * dt;
  }
}

export function stepFlightPhysics(ac, world, input, dt) {
  updateParticles(ac, dt);
  if (ac.crashed || ac.landed) {
    // Gently decelerate & settle on ground/water after sortie end
    ac.vx *= Math.max(0, 1 - 2.5 * dt);
    ac.vz *= Math.max(0, 1 - 2.5 * dt);
    ac.vy = Math.max(-8, ac.vy - 14 * dt);
    ac.x += ac.vx * dt;
    ac.y = Math.max(2.5, ac.y + ac.vy * dt);
    ac.z += ac.vz * dt;
    return;
  }

  ac.elapsed += dt;

  // Smooth gear animation
  const targetGear = ac.gearDown ? 1 : 0;
  ac.gearAnim += clamp(targetGear - ac.gearAnim, -dt * 2.2, dt * 2.2);

  // Throttle input
  if (input.throttleDelta) {
    ac.throttle = clamp(ac.throttle + input.throttleDelta * 0.55 * dt, 0, 1);
  }
  if (input.quickBoost) {
    ac.throttle = 1.0;
    ac.boostTimer = Math.max(ac.boostTimer, 3.5);
  }
  if (ac.boostTimer > 0) ac.boostTimer = Math.max(0, ac.boostTimer - dt);

  // Fuel burn
  if (ac.fuel > 0) {
    ac.fuel = Math.max(0, ac.fuel - (0.42 + ac.throttle * 0.88) * dt);
  }

  const terrainY = sampleTerrainHeight(world, ac.x, ac.z);
  const agl = ac.y - Math.max(0, terrainY);
  const horizSpeed = Math.hypot(ac.vx, ac.vz);
  const speed = Math.hypot(horizSpeed, ac.vy);
  const speedKts = speed * KTS_PER_MPS;

  // Angular control response (responsive at both low & high speeds)
  const authority = clamp(speed / 65, 0.45, 1.25);
  const pitchTarget = input.pitchCmd * (52 * DEG2RAD) * authority;
  const rollTarget = input.rollCmd * (76 * DEG2RAD) * authority;
  const yawInput = input.yawCmd * (22 * DEG2RAD) * authority;

  ac.pitchRate += (pitchTarget - ac.pitchRate) * Math.min(1, dt * 7.5);
  ac.rollRate += (rollTarget - ac.rollRate) * Math.min(1, dt * 8.5);

  if (ac.onGround) {
    ac.roll *= Math.max(0, 1 - dt * 9);
    ac.pitch = clamp(ac.pitch + ac.pitchRate * dt * 0.72, -0.04, 0.24);
    // Takeoff pitch up once past rotation speed (~78 kts)
    if (input.pitchCmd < -0.1 && speedKts > 72) {
      ac.pitch = Math.max(ac.pitch, 0.13);
    }
    ac.yaw = wrapAngle(ac.yaw + (yawInput + input.rollCmd * 0.42) * dt);

    // Ground roll acceleration
    const thrust = (ac.fuel > 0 ? ac.throttle : 0) * 14.5;
    const brakeDrag = ac.brakes ? 14.0 : 1.4;
    const accel = thrust - brakeDrag - horizSpeed * 0.025;
    const newH = Math.max(0, horizSpeed + accel * dt);
    ac.vx = Math.sin(ac.yaw) * newH;
    ac.vz = Math.cos(ac.yaw) * newH;
    ac.vy = 0;

    // Lift off runway when speed > 82 kts and nose pitched up
    if (newH > 42.5 && ac.pitch > 0.06) {
      ac.onGround = false;
      ac.airborneOnce = true;
      ac.vy = 7.5 + ac.pitch * 18;
      ac.y += 0.6;
    } else {
      ac.x += ac.vx * dt;
      ac.z += ac.vz * dt;
      ac.y = Math.max(terrainY + 1.9, 0);
      ac.warningText = ac.throttle < 0.5 ? 'HOLD W FOR TAKEOFF THRUST' : newH > 38 ? 'PULL UP (↓) TO ROTATE' : 'TAKEOFF ROLL · RWY 09';
      ac.warningSeverity = 'info';
      return;
    }
  } else {
    // Airborne 3D flight integration
    ac.roll = clamp(ac.roll + ac.rollRate * dt, -82 * DEG2RAD, 82 * DEG2RAD);
    // Mild roll stability when hands-off
    if (Math.abs(input.rollCmd) < 0.05) {
      ac.roll *= Math.max(0, 1 - dt * 0.45);
    }
    // Pitch returns slightly toward cruise trim when hands-off
    if (Math.abs(input.pitchCmd) < 0.05) {
      ac.pitch += (0.03 - ac.pitch) * dt * 0.18;
    }
    ac.pitch = clamp(ac.pitch + ac.pitchRate * dt, -58 * DEG2RAD, 58 * DEG2RAD);

    // Coordinated turn yaw rate from bank angle
    const bankTurnRate = (GRAVITY * Math.tan(clamp(ac.roll, -1.15, 1.15))) / Math.max(32, speed) * 1.38;
    ac.yaw = wrapAngle(ac.yaw + (bankTurnRate + yawInput * 0.55) * dt);

    // Aerodynamic forces along flight path
    const gamma = Math.asin(clamp(ac.vy / Math.max(1, speed), -0.92, 0.92));
    const alpha = wrapAngle(ac.pitch - gamma);

    // Lift coefficient with stall drop-off
    const clPeak = 1.42;
    const stallAlpha = 16 * DEG2RAD;
    let cl = clamp(alpha * 4.8, -0.85, clPeak);
    if (alpha > stallAlpha) {
      const over = alpha - stallAlpha;
      cl = Math.max(0.35, clPeak - over * 3.8);
    }

    const liftSpeedFloor = Math.min(speed, 82);
    const liftForce = 0.022 * liftSpeedFloor * liftSpeedFloor * cl * Math.cos(ac.roll * 0.35);

    // Stall detection: low airspeed or excessive alpha
    const lowSpeedStall = speed < 34.5;
    const highAlphaStall = alpha > 19 * DEG2RAD;
    ac.stalled = lowSpeedStall || highAlphaStall;
    ac.stallFactor += ((ac.stalled ? 1 : 0) - ac.stallFactor) * Math.min(1, dt * 6);

    if (ac.stalled) {
      // Nose drops and airframe shakes
      ac.pitch -= 0.52 * dt;
      ac.vy -= 11.5 * dt;
    }

    // Engine thrust & drag
    const fuelOk = ac.fuel > 0 ? 1 : 0;
    const thrust = fuelOk * ac.throttle * 17.8;
    const gearDrag = ac.gearAnim * 3.2;
    const brakeDrag = ac.brakes ? 9.5 : 0;
    const inducedDrag = Math.abs(cl) * 4.2;
    const parasiteDrag = 0.00138 * speed * speed + gearDrag + brakeDrag + inducedDrag;
    const netSpeedAccel = thrust - parasiteDrag - Math.sin(gamma) * GRAVITY;

    // Velocity vector updates smoothly toward heading
    const desiredHoriz = Math.max(18, horizSpeed + netSpeedAccel * dt);
    const targetVx = Math.sin(ac.yaw) * desiredHoriz;
    const targetVz = Math.cos(ac.yaw) * desiredHoriz;
    ac.vx += (targetVx - ac.vx) * Math.min(1, dt * 4.8);
    ac.vz += (targetVz - ac.vz) * Math.min(1, dt * 4.8);

    // Vertical acceleration: lift * cos(bank) - gravity
    const vertAccel = liftForce * Math.cos(ac.roll) - GRAVITY;
    ac.vy += vertAccel * dt;
    // Damp excessive vertical speed
    ac.vy = clamp(ac.vy, -48, 44);

    ac.x += ac.vx * dt;
    ac.y += ac.vy * dt;
    ac.z += ac.vz * dt;
  }

  // Warnings & guidance
  ac.warningText = '';
  ac.warningSeverity = 'info';
  if (ac.fuel <= 0) {
    ac.warningText = 'FUEL EXHAUSTED — GLIDE TO CALDERA BAY';
    ac.warningSeverity = 'critical';
  } else if (ac.stalled) {
    ac.warningText = `STALL · LOWER NOSE & ADD THROTTLE`;
    ac.warningSeverity = 'critical';
  } else if (agl < 38 && ac.vy < -4.5) {
    ac.warningText = 'LOW ALTITUDE — PULL UP';
    ac.warningSeverity = 'warn';
  } else if (ac.fuel / ac.fuelMax < 0.2) {
    ac.warningText = 'LOW FUEL (< 20%) — FINAL APPROACH PRIORITY';
    ac.warningSeverity = 'warn';
  }

  // Collision check against sea, terrain, and runways
  const newTerrainY = sampleTerrainHeight(world, ac.x, ac.z);
  const surfaceY = Math.max(0, newTerrainY);
  if (ac.y <= surfaceY + 1.8) {
    evaluateSurfaceContact(ac, world, surfaceY);
  }

  // World bounds safety (prevent flying infinitely off-map)
  if (!ac.crashed && !ac.landed && (Math.hypot(ac.x - 1700, ac.z - 1000) > 6200 || ac.y > 1800)) {
    ac.crashed = true;
    ac.crashReason = 'Strayed beyond Vespera coastal radar sector';
    emitParticles(ac, 36, 'spark');
  }
}

function evaluateSurfaceContact(ac, world, surfaceY) {
  const speedKts = Math.hypot(ac.vx, ac.vy, ac.vz) * KTS_PER_MPS;
  const sinkMps = -ac.vy;
  const bankDeg = Math.abs(ac.roll) * RAD2DEG;

  // Check if touching Runway 09 or Runway 27 pavement
  for (const rwy of world.runways) {
    const minX = Math.min(rwy.x0, rwy.x1);
    const maxX = Math.max(rwy.x0, rwy.x1);
    const halfW = rwy.width * 0.52;
    const nearPavement =
      ac.x >= minX - 15 &&
      ac.x <= maxX + 15 &&
      Math.abs(ac.z - rwy.z0) <= halfW &&
      Math.abs(ac.y - rwy.elevation) < 8;

    if (nearPavement) {
      // Case 1: Takeoff roll still on RWY 09
      if (!ac.airborneOnce && rwy.id === 'RWY-09') {
        ac.y = rwy.elevation + 1.8;
        ac.vy = 0;
        ac.onGround = true;
        return;
      }
      // Case 2: Wheel landing at Caldera Bay RWY 27
      if (rwy.id === 'RWY-27') {
        if (!ac.gearDown) {
          ac.crashed = true;
          ac.crashReason = `Belly landing on ${rwy.id}: landing gear was UP (press G)`;
          emitParticles(ac, 42, 'spark');
          return;
        }
        if (bankDeg > 22) {
          ac.crashed = true;
          ac.crashReason = `Wing strike on ${rwy.id}: bank angle ${bankDeg.toFixed(0)}° at touchdown`;
          emitParticles(ac, 42, 'spark');
          return;
        }
        if (sinkMps > 10.5) {
          ac.crashed = true;
          ac.crashReason = `Hard impact on ${rwy.id}: vertical speed -${Math.round(sinkMps * FPM_PER_MPS)} FPM`;
          emitParticles(ac, 42, 'spark');
          return;
        }
        // Valid landing!
        ac.landed = true;
        ac.onGround = true;
        ac.y = rwy.elevation + 1.8;
        ac.vy = 0;
        const qBank = clamp(1 - bankDeg / 18, 0, 1);
        const qSink = clamp(1 - Math.max(0, sinkMps - 1.2) / 7.5, 0, 1);
        const qSpeed = clamp(1 - Math.max(0, speedKts - 115) / 70, 0, 1);
        const quality = clamp((qBank * 0.3 + qSink * 0.45 + qSpeed * 0.25), 0.2, 1);
        ac.landingQuality = quality;
        const grade = quality > 0.82 ? 'BUTTER SMOOTH' : quality > 0.55 ? 'SOLID LANDING' : 'FIRM TOUCHDOWN';
        ac.landingInfo = `${grade} · ${Math.round(speedKts)} KTS · -${Math.round(sinkMps * FPM_PER_MPS)} FPM`;
        return;
      }
    }
  }

  // Otherwise: crashed into sea, island hills, or Mount Vespera caldera
  ac.crashed = true;
  const terrainY = sampleTerrainHeight(world, ac.x, ac.z);
  if (terrainY <= 1.2) {
    ac.crashReason = `Ditched in moonlit sea at ${Math.round(speedKts)} KTS (${Math.round(bankDeg)}° bank)`;
  } else {
    ac.crashReason = `Terrain impact at ${Math.round(speedKts)} KTS (${Math.round(terrainY * FT_PER_M)} FT elevation)`;
  }
  emitParticles(ac, 48, 'spark');
  emitParticles(ac, 22, 'smoke');
}
