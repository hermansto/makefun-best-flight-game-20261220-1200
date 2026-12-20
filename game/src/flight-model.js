// Realistic 3D flight dynamics, dynamic cargo weight & emergency ballast drops,
// flaps aerodynamics, 5-part airframe damage, volcanic ash turbulence & crosswind,
// and multi-runway touchdown/PAPI/ILS evaluation for Vespera Nightwing v2.

import { computeAirframeWeightProfile } from './campaign.js';
import { clamp, DEG2RAD, forwardFromAngles, RAD2DEG, wrapAngle } from './math3d.js';
import { sampleTerrainHeight } from './terrain.js';

export const KTS_PER_MPS = 1.94384;
export const FT_PER_M = 3.28084;
export const FPM_PER_MPS = FT_PER_M * 60;
const GRAVITY = 9.81;

export const FLAP_STEPS = [0, 15, 30];

export function createAircraftState(progress, preset = 'runway') {
  const def = progress.def;
  const airframe = progress.airframe;
  const fuelMax = airframe.fuelSeconds;

  const initDamage = preset && typeof preset === 'object' && preset.damage
    ? { ...preset.damage }
    : { eng: 100, lWing: 100, rWing: 100, tail: 100, gear: 100 };

  if (preset === 'runway') {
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
      throttle: 0.76,
      fuel: fuelMax,
      fuelMax,
      flapsDeg: 15,
      gearDown: true,
      gearAnim: 1,
      brakes: false,
      onGround: true,
      airborneOnce: false,
      stalled: false,
      stallFactor: 0,
      stallKts: 74,
      massKg: airframe.baseMassKg + progress.payloadRemaining * airframe.crateMassKg,
      crosswindKts: 0,
      ashExposure: 0,
      engTempC: 410,
      engOilPsi: 78,
      damage: initDamage,
      damageNote: 'ALL SYSTEMS NOMINAL',
      cratesFalling: [],
      crashed: false,
      crashReason: '',
      landed: false,
      landedRunwayId: '',
      landingQuality: 0,
      landingInfo: '',
      elapsed: 0,
      boostTimer: 0,
      particles: [],
      warningText: '',
      warningSeverity: 'info',
    };
  }

  // Airborne deterministic spawn for showcase / checkpoint presets
  const p = preset;
  const speed = p.speed ?? 90;
  const fwd = forwardFromAngles(p.yaw ?? Math.PI * 0.5, p.pitch ?? 0.04);
  const flapsDeg = p.flapsDeg ?? 0;
  const prof = computeAirframeWeightProfile(airframe, progress.payloadRemaining, flapsDeg, initDamage);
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
    throttle: p.throttle ?? 0.82,
    fuel: p.fuel ?? fuelMax * 0.78,
    fuelMax,
    flapsDeg,
    gearDown: p.gearDown ?? false,
    gearAnim: p.gearDown ? 1 : 0,
    brakes: p.brakes ?? false,
    onGround: false,
    airborneOnce: true,
    stalled: false,
    stallFactor: 0,
    stallKts: prof.stallKts,
    massKg: prof.massKg,
    crosswindKts: p.crosswindKts ?? 0,
    ashExposure: p.ashExposure ?? 0,
    engTempC: p.engTempC ?? 420,
    engOilPsi: p.engOilPsi ?? 76,
    damage: initDamage,
    damageNote: p.damageNote ?? 'ALL SYSTEMS NOMINAL',
    cratesFalling: p.cratesFalling ? p.cratesFalling.map((c) => ({ ...c })) : [],
    crashed: false,
    crashReason: '',
    landed: false,
    landedRunwayId: '',
    landingQuality: 0,
    landingInfo: '',
    elapsed: p.elapsed ?? 24,
    boostTimer: 0,
    particles: [],
    warningText: '',
    warningSeverity: 'info',
  };
}

export function cycleFlaps(ac) {
  const idx = FLAP_STEPS.indexOf(ac.flapsDeg);
  ac.flapsDeg = FLAP_STEPS[(idx + 1) % FLAP_STEPS.length];
  return ac.flapsDeg;
}

export function dropEmergencyCrate(ac, progress) {
  if (ac.crashed || ac.landed || ac.onGround || progress.payloadRemaining <= 0) return null;
  const before = computeAirframeWeightProfile(progress.airframe, progress.payloadRemaining, ac.flapsDeg, ac.damage);
  progress.payloadRemaining -= 1;
  progress.cratesDropped += 1;
  const after = computeAirframeWeightProfile(progress.airframe, progress.payloadRemaining, ac.flapsDeg, ac.damage);
  ac.stallKts = after.stallKts;
  ac.massKg = after.massKg;
  const event = {
    droppedIndex: progress.cratesDropped,
    massDeltaKg: before.massKg - after.massKg,
    stallBefore: before.stallKts,
    stallAfter: after.stallKts,
    climbDeltaFpm: Math.round((1 / Math.max(0.45, after.massRatio) - 1 / Math.max(0.45, before.massRatio)) * 950),
  };
  progress.dropEvents.push(event);
  ac.cratesFalling.push({
    x: ac.x + Math.cos(ac.yaw) * 3,
    y: ac.y - 2,
    z: ac.z - Math.sin(ac.yaw) * 3,
    vx: ac.vx * 0.45,
    vy: -5.5,
    vz: ac.vz * 0.45,
    chuteOpen: false,
    age: 0,
  });
  emitParticles(ac, 10, 'chute');
  return event;
}

export function computeWindVector(weather, x, z, y, elapsedSec) {
  const fromRad = ((weather.windFromDeg + Math.sin(elapsedSec * 0.37 + z * 0.0014) * weather.gustKts * 1.15) * DEG2RAD);
  const gustPulse = 1 + 0.24 * Math.sin(elapsedSec * 1.15 + x * 0.0012);
  const mps = weather.windKts * 0.514444 * gustPulse;
  // Wind blows FROM windFromDeg -> opposite direction vector
  return {
    x: -Math.sin(fromRad) * mps,
    y: 0,
    z: -Math.cos(fromRad) * mps,
  };
}

function emitParticles(ac, count, type) {
  for (let i = 0; i < count; i++) {
    const life = 0.6 + Math.random() * 1.2;
    ac.particles.push({
      x: ac.x + (Math.random() - 0.5) * 7,
      y: ac.y + (Math.random() - 0.5) * 4,
      z: ac.z + (Math.random() - 0.5) * 7,
      vx: ac.vx * 0.24 + (Math.random() - 0.5) * 38,
      vy: 5 + Math.random() * 28,
      vz: ac.vz * 0.24 + (Math.random() - 0.5) * 38,
      life,
      maxLife: life,
      size: type === 'spark' ? 2.6 + Math.random() * 3.8 : type === 'chute' ? 3.2 + Math.random() * 3.5 : 6 + Math.random() * 10,
      color:
        type === 'spark'
          ? Math.random() > 0.35
            ? '#ffaa33'
            : '#fff1b5'
          : type === 'chute'
            ? '#d8e6f5'
            : '#7c879b',
    });
  }
}

function updateParticlesAndCrates(ac, dt, world) {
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
  for (let i = ac.cratesFalling.length - 1; i >= 0; i--) {
    const c = ac.cratesFalling[i];
    c.age += dt;
    if (c.age > 0.65) {
      c.chuteOpen = true;
      c.vy += (-6.2 - c.vy) * Math.min(1, dt * 3.8);
      c.vx *= Math.max(0, 1 - dt * 1.4);
      c.vz *= Math.max(0, 1 - dt * 1.4);
    } else {
      c.vy -= GRAVITY * dt;
    }
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
    const floor = Math.max(0, sampleTerrainHeight(world, c.x, c.z));
    if (c.y <= floor + 1.2 || c.age > 18) {
      ac.cratesFalling.splice(i, 1);
    }
  }
}

function rwySafeHeight(world, x, z) {
  let h = Math.max(0, sampleTerrainHeight(world, x, z));
  for (const rwy of world.runways) {
    const minX = Math.min(rwy.x0, rwy.x1) - 18;
    const maxX = Math.max(rwy.x0, rwy.x1) + 18;
    const minZ = Math.min(rwy.z0, rwy.z1) - 18;
    const maxZ = Math.max(rwy.z0, rwy.z1) + 18;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      h = Math.max(h, rwy.elevation);
    }
  }
  return h;
}

export function stepFlightPhysics(ac, world, progress, input, dt) {
  const airframe = progress.airframe;
  const weather = progress.weather;
  updateParticlesAndCrates(ac, dt, world);

  if (ac.crashed || ac.landed) {
    ac.vx *= Math.max(0, 1 - 2.5 * dt);
    ac.vz *= Math.max(0, 1 - 2.5 * dt);
    ac.vy = Math.max(-8, ac.vy - 14 * dt);
    ac.x += ac.vx * dt;
    ac.y = Math.max(2.4, ac.y + ac.vy * dt);
    ac.z += ac.vz * dt;
    return;
  }

  ac.elapsed += dt;

  // Gear animation
  const targetGear = ac.gearDown ? 1 : 0;
  ac.gearAnim += clamp(targetGear - ac.gearAnim, -dt * 2.2, dt * 2.2);

  // Throttle input
  if (input.throttleDelta) {
    ac.throttle = clamp(ac.throttle + input.throttleDelta * 0.58 * dt, 0, 1);
  }
  if (input.quickBoost) {
    ac.throttle = 1.0;
    ac.boostTimer = Math.max(ac.boostTimer, 3.5);
  }
  if (ac.boostTimer > 0) ac.boostTimer = Math.max(0, ac.boostTimer - dt);

  // Weight & stall recalculation
  const weightProf = computeAirframeWeightProfile(airframe, progress.payloadRemaining, ac.flapsDeg, ac.damage);
  ac.stallKts = weightProf.stallKts;
  ac.massKg = weightProf.massKg;

  // Volcanic ash front proximity & exposure
  const af = world.ashFront;
  const ashX = af.cx + Math.sin(ac.elapsed * 0.14) * 160;
  const ashZ = af.cz + Math.cos(ac.elapsed * 0.11) * 110;
  const distAsh = Math.hypot(ac.x - ashX, ac.y - 240, ac.z - ashZ);
  const ashRisk = clamp(1 - distAsh / af.radius, 0, 1) * weather.ashIntensity;
  ac.ashExposure += ((ashRisk > 0.28 ? ashRisk : 0) - ac.ashExposure) * Math.min(1, dt * 2.2);

  if (ashRisk > 0.22) {
    // Ash ingestion heats turbine, fouls oil, and abrades leading edges
    ac.damage.eng = Math.max(35, ac.damage.eng - ashRisk * 4.2 * dt);
    if (ashRisk > 0.52) {
      ac.damage.lWing = Math.max(45, ac.damage.lWing - ashRisk * 1.9 * dt);
      ac.damage.rWing = Math.max(45, ac.damage.rWing - ashRisk * 1.6 * dt);
    }
    ac.damageNote = ashRisk > 0.55 ? 'ASH INGESTION · ENG TEMP HIGH' : 'LIGHT VOLCANIC ASH HAZE';
  } else if (ac.damage.lWing < 92 && ac.damage.lWing < ac.damage.rWing - 6) {
    ac.damageNote = `L WING ${Math.round(ac.damage.lWing)}% · PULLS LEFT`;
  } else if (ac.damage.rWing < 92 && ac.damage.rWing < ac.damage.lWing - 6) {
    ac.damageNote = `R WING ${Math.round(ac.damage.rWing)}% · PULLS RIGHT`;
  } else if (ac.damage.eng < 90) {
    ac.damageNote = `ENG ${Math.round(ac.damage.eng)}% · THRUST DERATED`;
  } else {
    ac.damageNote = 'ALL SYSTEMS NOMINAL';
  }

  // Turbine telemetry (EGT °C & Oil PSI)
  const targetEgt = 385 + ac.throttle * 220 + (100 - ac.damage.eng) * 3.1 + ashRisk * 135;
  const targetOil = clamp(82 - (100 - ac.damage.eng) * 0.48, 28, 82);
  ac.engTempC += (targetEgt - ac.engTempC) * Math.min(1, dt * 2.4);
  ac.engOilPsi += (targetOil - ac.engOilPsi) * Math.min(1, dt * 2.0);

  // Fuel burn (heavier cargo & damaged engine burn slightly more)
  if (ac.fuel > 0) {
    const burnMult = 0.86 + weightProf.massRatio * 0.24 + (100 - ac.damage.eng) * 0.003;
    ac.fuel = Math.max(0, ac.fuel - (0.42 + ac.throttle * 0.88) * burnMult * dt);
  }

  const terrainY = sampleTerrainHeight(world, ac.x, ac.z);
  const agl = ac.y - Math.max(0, terrainY);

  // Wind vector & crosswind component
  const wind = computeWindVector(weather, ac.x, ac.z, ac.y, ac.elapsed);
  const fwdX = Math.sin(ac.yaw);
  const fwdZ = Math.cos(ac.yaw);
  const rightX = Math.cos(ac.yaw);
  const rightZ = -Math.sin(ac.yaw);
  ac.crosswindKts = Math.round(Math.abs(wind.x * rightX + wind.z * rightZ) * KTS_PER_MPS);

  const horizSpeed = Math.hypot(ac.vx, ac.vz);
  const speed = Math.hypot(horizSpeed, ac.vy);
  const speedKts = speed * KTS_PER_MPS;

  // Angular control response (tail damage & mass affect agility)
  const ctrlMult = airframe.controlGain * (0.78 + (ac.damage.tail / 100) * 0.22);
  const authority = clamp(speed / 66, 0.44, 1.25) * ctrlMult;
  const pitchTarget = input.pitchCmd * (50 * DEG2RAD) * authority;
  const rollTarget = input.rollCmd * (74 * DEG2RAD) * authority;
  const yawInput = input.yawCmd * (22 * DEG2RAD) * authority;

  ac.pitchRate += (pitchTarget - ac.pitchRate) * Math.min(1, dt * 7.6);
  ac.rollRate += (rollTarget - ac.rollRate) * Math.min(1, dt * 8.6);

  if (ac.onGround) {
    ac.roll *= Math.max(0, 1 - dt * 9.5);
    ac.pitch = clamp(ac.pitch + ac.pitchRate * dt * 0.72, -0.04, 0.25);
    if (input.pitchCmd < -0.1 && speedKts > ac.stallKts + 6) {
      ac.pitch = Math.max(ac.pitch, 0.13);
    }
    ac.yaw = wrapAngle(ac.yaw + (yawInput + input.rollCmd * 0.42) * dt);

    const engHealth = 0.45 + (ac.damage.eng / 100) * 0.55;
    const massPenalty = 1 / (0.85 + weightProf.massRatio * 0.26);
    const thrust = (ac.fuel > 0 ? ac.throttle : 0) * airframe.thrustMax * 0.78 * engHealth * massPenalty;
    const brakeDrag = ac.brakes ? 15.0 : 1.35;
    const accel = thrust - brakeDrag - horizSpeed * 0.024;
    const newH = Math.max(0, horizSpeed + accel * dt);
    ac.vx = fwdX * newH;
    ac.vz = fwdZ * newH;
    ac.vy = 0;

    const rotateMps = (ac.stallKts + 10) / KTS_PER_MPS;
    if (newH > rotateMps && ac.pitch > 0.06) {
      ac.onGround = false;
      ac.airborneOnce = true;
      ac.pitch = Math.max(ac.pitch, 0.18);
      ac.vy = 8.5 + ac.pitch * 18;
      ac.y = Math.max(ac.y + 0.8, rwySafeHeight(world, ac.x, ac.z) + 2.6);
    } else {
      ac.x += ac.vx * dt;
      ac.z += ac.vz * dt;
      ac.y = Math.max(terrainY + 1.9, 0);
      ac.warningText = ac.throttle < 0.5 ? 'HOLD W FOR TAKEOFF THRUST' : newH > rotateMps - 4 ? 'PULL UP (↓) TO ROTATE' : `TAKEOFF ROLL · RWY 09 · FLAPS ${ac.flapsDeg}°`;
      ac.warningSeverity = 'info';
      return;
    }
  } else {
    // Airborne 3D flight integration
    const wingAsymmetry = (ac.damage.rWing - ac.damage.lWing) / 100; // >0 pulls left (negative roll)
    const rollDisturb = -wingAsymmetry * 0.26 * dt;
    ac.roll = clamp(ac.roll + ac.rollRate * dt + rollDisturb, -82 * DEG2RAD, 82 * DEG2RAD);
    if (Math.abs(input.rollCmd) < 0.05) {
      ac.roll *= Math.max(0, 1 - dt * 0.42);
    }
    if (Math.abs(input.pitchCmd) < 0.05) {
      ac.pitch += (0.03 - ac.pitch) * dt * 0.18;
    }
    ac.pitch = clamp(ac.pitch + ac.pitchRate * dt, -58 * DEG2RAD, 58 * DEG2RAD);

    // Coordinated turn + wing-damage yaw pull
    const bankTurnRate = (GRAVITY * Math.tan(clamp(ac.roll, -1.15, 1.15))) / Math.max(32, speed) * 1.38;
    const yawPull = -wingAsymmetry * 0.18;
    ac.yaw = wrapAngle(ac.yaw + (bankTurnRate + yawPull + yawInput * 0.55) * dt);

    // Aerodynamic forces with flaps & stall drop-off
    const gamma = Math.asin(clamp(ac.vy / Math.max(1, speed), -0.92, 0.92));
    const alpha = wrapAngle(ac.pitch - gamma);
    const flapLiftBonus = ac.flapsDeg === 30 ? 0.44 : ac.flapsDeg === 15 ? 0.22 : 0;
    const clPeak = 1.42 + flapLiftBonus;
    const stallAlpha = (16 - ac.flapsDeg * 0.12) * DEG2RAD;
    let cl = clamp(alpha * 4.85 + flapLiftBonus * 0.65, -0.85, clPeak);
    if (alpha > stallAlpha) {
      const over = alpha - stallAlpha;
      cl = Math.max(0.32, clPeak - over * 3.85);
    }

    const effStallMps = ac.stallKts / KTS_PER_MPS;
    const liftSpeedFloor = Math.min(speed, 84);
    const massLiftScale = (2150 / weightProf.massKg) * airframe.climbBonus;
    const liftForce =
      0.0215 * liftSpeedFloor * liftSpeedFloor * cl * Math.cos(ac.roll * 0.35) * massLiftScale * (1 - weightProf.wingLiftLoss * 0.45);

    const lowSpeedStall = speed < effStallMps;
    const highAlphaStall = alpha > (19.5 - ac.flapsDeg * 0.08) * DEG2RAD;
    ac.stalled = lowSpeedStall || highAlphaStall;
    ac.stallFactor += ((ac.stalled ? 1 : 0) - ac.stallFactor) * Math.min(1, dt * 6);

    if (ac.stalled) {
      ac.pitch -= 0.52 * dt;
      ac.vy -= 11.8 * dt;
    }

    const fuelOk = ac.fuel > 0 ? 1 : 0;
    const engHealth = 0.35 + (ac.damage.eng / 100) * 0.65;
    const ashDrag = 1 + ashRisk * 0.34;
    const thrust = fuelOk * ac.throttle * airframe.thrustMax * engHealth;
    const gearDrag = ac.gearAnim * 3.1;
    const flapDrag = ac.flapsDeg === 30 ? 2.9 : ac.flapsDeg === 15 ? 1.2 : 0;
    const brakeDrag = ac.brakes ? 9.5 : 0;
    const inducedDrag = Math.abs(cl) * 4.1;
    const parasiteDrag = (0.00132 * airframe.dragFactor * speed * speed + gearDrag + flapDrag + brakeDrag + inducedDrag) * ashDrag;
    const netSpeedAccel = thrust - parasiteDrag - Math.sin(gamma) * GRAVITY;

    const desiredHoriz = Math.max(18, horizSpeed + netSpeedAccel * dt);
    // Include wind drift scaled softly so player feels real crosswind without impossible frustration
    const targetVx = fwdX * desiredHoriz + wind.x * 0.42;
    const targetVz = fwdZ * desiredHoriz + wind.z * 0.42;
    ac.vx += (targetVx - ac.vx) * Math.min(1, dt * 4.6);
    ac.vz += (targetVz - ac.vz) * Math.min(1, dt * 4.6);

    const ashDowndraft = ashRisk * 4.4;
    const vertAccel = liftForce * Math.cos(ac.roll) - GRAVITY - ashDowndraft;
    ac.vy = clamp(ac.vy + vertAccel * dt, -48, 44);

    // Gust buffet inside ash front
    const buffetX = ashRisk > 0.3 ? Math.sin(ac.elapsed * 11.3) * ashRisk * 14 : 0;
    const buffetY = ashRisk > 0.3 ? Math.cos(ac.elapsed * 9.7) * ashRisk * 9 : 0;

    ac.x += (ac.vx + buffetX) * dt;
    ac.y += (ac.vy + buffetY) * dt;
    ac.z += ac.vz * dt;
  }

  // Radio dispatch progression
  if (progress.radioCalls.length > 0) {
    const nextCall = progress.radioCalls[progress.shownRadioCount];
    if (nextCall && ac.elapsed >= nextCall.atSec) {
      progress.latestRadio = nextCall;
      progress.shownRadioCount++;
      progress.radioTimer = 9.5;
    }
  }
  if (progress.radioTimer > 0) progress.radioTimer = Math.max(0, progress.radioTimer - dt);

  // Decision countdown
  if (progress.decisionStatus === 'active') {
    progress.decisionTimer = Math.max(0, progress.decisionTimer - dt);
    if (progress.decisionTimer <= 0) {
      // Default to safe primary push if pilot doesn't divert
      progress.decisionStatus = 'primary';
      progress.routeMode = 'primary';
      progress.decisionBonus = progress.def.decision.optionPrimary.bonusPts;
      progress.decisionPayloadBonus = progress.def.decision.optionPrimary.payloadBonus;
    }
  }

  // Warnings & guidance
  ac.warningText = '';
  ac.warningSeverity = 'info';
  if (ac.fuel <= 0) {
    ac.warningText = 'FUEL EXHAUSTED — GLIDE IMMEDIATELY';
    ac.warningSeverity = 'critical';
  } else if (ac.stalled) {
    ac.warningText = `STALL (${Math.round(ac.stallKts)} KT) · LOWER NOSE / FLAPS / DROP CRATE [SPACE]`;
    ac.warningSeverity = 'critical';
  } else if (ashRisk > 0.55) {
    ac.warningText = 'HEAVY VOLCANIC ASH — TURN CLEAR TO SAVE ENGINE';
    ac.warningSeverity = 'critical';
  } else if (agl < 38 && ac.vy < -4.5) {
    ac.warningText = 'LOW TERRAIN CLEARANCE — PULL UP';
    ac.warningSeverity = 'warn';
  } else if (ac.engTempC > 610) {
    ac.warningText = `ENG OVERHEAT (${Math.round(ac.engTempC)}°C) — REDUCE THROTTLE`;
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

  // World bounds safety
  if (!ac.crashed && !ac.landed && (Math.hypot(ac.x - 1700, ac.z - 1000) > 6200 || ac.y > 1850)) {
    ac.crashed = true;
    ac.crashReason = 'Strayed beyond Vespera coastal radar sector';
    emitParticles(ac, 36, 'spark');
  }
}

function evaluateSurfaceContact(ac, world, surfaceY) {
  const speedKts = Math.hypot(ac.vx, ac.vy, ac.vz) * KTS_PER_MPS;
  const sinkMps = -ac.vy;
  const bankDeg = Math.abs(ac.roll) * RAD2DEG;

  for (const rwy of world.runways) {
    const minX = Math.min(rwy.x0, rwy.x1);
    const maxX = Math.max(rwy.x0, rwy.x1);
    const minZ = Math.min(rwy.z0, rwy.z1);
    const maxZ = Math.max(rwy.z0, rwy.z1);
    const pad = 16;
    const nearPavement =
      ac.x >= minX - pad &&
      ac.x <= maxX + pad &&
      ac.z >= minZ - pad &&
      ac.z <= maxZ + pad &&
      Math.abs(ac.y - rwy.elevation) < 9;

    if (nearPavement) {
      if (!ac.airborneOnce && rwy.id === 'RWY-09') {
        ac.y = rwy.elevation + 1.8;
        ac.vy = 0;
        ac.onGround = true;
        return;
      }
      if (rwy.id === 'RWY-09') {
        if (sinkMps > 9.5) {
          ac.crashed = true;
          ac.crashReason = `Hard impact on ${rwy.id}: vertical speed -${Math.round(sinkMps * FPM_PER_MPS)} FPM`;
          emitParticles(ac, 44, 'spark');
          return;
        }
        ac.onGround = true;
        ac.y = rwy.elevation + 1.8;
        ac.vy = 0;
        ac.throttle = 1.0;
        return;
      }
      if (rwy.id !== 'RWY-09') {
        if (!ac.gearDown) {
          ac.damage.gear = 0;
          ac.crashed = true;
          ac.crashReason = `Belly landing on ${rwy.id}: landing gear was UP (press G)`;
          emitParticles(ac, 44, 'spark');
          return;
        }
        if (bankDeg > 22) {
          ac.crashed = true;
          ac.crashReason = `Wing strike on ${rwy.id}: bank ${bankDeg.toFixed(0)}° at touchdown`;
          emitParticles(ac, 44, 'spark');
          return;
        }
        if (sinkMps > 10.5) {
          ac.damage.gear = Math.max(10, ac.damage.gear - 55);
          ac.crashed = true;
          ac.crashReason = `Hard impact on ${rwy.id}: vertical speed -${Math.round(sinkMps * FPM_PER_MPS)} FPM`;
          emitParticles(ac, 44, 'spark');
          return;
        }
        ac.landed = true;
        ac.landedRunwayId = rwy.id;
        ac.onGround = true;
        ac.y = rwy.elevation + 1.8;
        ac.vy = 0;
        emitParticles(ac, 16, 'spark');
        const qBank = clamp(1 - bankDeg / 18, 0, 1);
        const qSink = clamp(1 - Math.max(0, sinkMps - 1.1) / 7.2, 0, 1);
        const refKts = ac.stallKts + 14;
        const qSpeed = clamp(1 - Math.max(0, speedKts - refKts) / 65, 0, 1);
        const quality = clamp(qBank * 0.28 + qSink * 0.47 + qSpeed * 0.25, 0.2, 1);
        ac.landingQuality = quality;
        const grade = quality > 0.84 ? 'TEXTBOOK GREASER' : quality > 0.56 ? 'SOLID TOUCHDOWN' : 'FIRM LANDING';
        ac.landingInfo = `${grade} (${rwy.id}) · ${Math.round(speedKts)} KTS · -${Math.round(sinkMps * FPM_PER_MPS)} FPM`;
        return;
      }
    }
  }

  ac.crashed = true;
  const terrainY = sampleTerrainHeight(world, ac.x, ac.z);
  if (terrainY <= 1.2) {
    ac.crashReason = `Ditched in moonlit bay at ${Math.round(speedKts)} KTS (${Math.round(bankDeg)}° bank)`;
  } else {
    ac.crashReason = `Terrain impact at ${Math.round(speedKts)} KTS (${Math.round(terrainY * FT_PER_M)} FT elev)`;
  }
  emitParticles(ac, 48, 'spark');
  emitParticles(ac, 22, 'smoke');
}
