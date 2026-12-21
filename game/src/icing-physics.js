// Per-surface structural icing accretion, de-ice boot cycles, thermal inversion,
// live stall-speed degradation, and coupled flight dynamics for FROSTHAUL.

import { clamp, lerp, DEG, rotateYXZ, wrapDeg, angleDiffDeg } from './math3d.js';

export function createInitialFlightState(sortie) {
  const hdgRad = sortie.startHeadingDeg * DEG;
  const startSpeedMps = 78;
  const cosH = Math.cos(hdgRad);
  const sinH = Math.sin(hdgRad);

  const surfaces = {
    leftWing: 0.16,
    rightWing: 0.12,
    tail: 0.10,
    canopy: 0.14,
    cowl: 0.09,
  };

  const wingIce = 0.5 * (surfaces.leftWing + surfaces.rightWing);
  const baseStallKt = sortie.airframe.baseStallKt;
  const stallSpeedKt = baseStallKt * Math.sqrt(sortie.totalMassKg / 5200) * (1 + 0.36 * wingIce);

  return {
    sortie,
    x: sortie.startX,
    y: sortie.startY,
    z: sortie.startZ,
    vx: sinH * startSpeedMps,
    vy: -0.4,
    vz: cosH * startSpeedMps,
    pitch: 0.015,
    yaw: hdgRad,
    roll: 0.02,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    iasKt: startSpeedMps * 1.94384,
    tasKt: startSpeedMps * 1.94384 * 1.12,
    vsFpm: 0,
    altFt: Math.round(sortie.startY * 3.28084),
    aglFt: Math.round((sortie.startY - 95) * 3.28084),
    hdgDeg: wrapDeg(sortie.startHeadingDeg),
    throttle: 0.80,
    flapsDeg: 0,
    gearDown: false,
    brakesOn: false,
    deiceBootsOn: true,
    windshieldHeatOn: true,
    bootPressure: 0.86,
    bootCycleTimer: 0,
    iceShedEvent: 0,
    surfaces,
    baseStallKt,
    stallSpeedKt,
    iceStallPenaltyKt: Math.max(0, stallSpeedKt - baseStallKt),
    stallMarginPct: clamp(((startSpeedMps * 1.94384 - stallSpeedKt) / Math.max(1, stallSpeedKt)) * 100, 0, 200),
    aoaDeg: 4.2,
    stallWarning: false,
    buffetIntensity: 0,
    oatC: sortie.front.baseOatC,
    inIcingZone: true,
    inWarmLayer: false,
    thermalState: 'ICING',
    fuelKg: sortie.startFuelKg,
    payloadMassKg: sortie.payload.massKg,
    cargoCrates: sortie.payload.crates,
    totalMassKg: sortie.totalMassKg,
    damage: {
      eng: 0,
      lWing: 0,
      rWing: 0,
      tail: 0,
      gear: 0,
    },
    egtC: 580,
    engineRpm: 88,
    windVec: { x: 0, y: 0, z: 0 },
    waypointIndex: 0,
    waypointsCleared: 0,
    decisionChoice: 'UNDECIDED', // 'UNDECIDED' | 'PUSH_GLACIER' | 'DIVERT_FJORD'
    score: 0,
    elapsedSec: 0,
    phase: 'AIRBORNE', // 'AIRBORNE' | 'LANDED' | 'CRASHED'
    crashReason: '',
    radioLog: [
      { t: 0.1, from: 'ARCTIC MET', msg: `SORTIE ${sortie.code} · ${sortie.front.name} · ICE FLOOR ${Math.round(sortie.warmLayerAltM * 3.28084)} FT` },
      { t: 0.4, from: 'FLIGHT ENG', msg: `DE-ICE BOOTS [E] & WINDSHIELD HEAT [H] READY · MONITOR STALL MARGIN` },
    ],
    msgCooldowns: {},
  };
}

export function pushRadio(state, key, from, msg, cooldown = 12) {
  const last = state.msgCooldowns[key] ?? -999;
  if (state.elapsedSec - last < cooldown) return;
  state.msgCooldowns[key] = state.elapsedSec;
  state.radioLog.push({ t: state.elapsedSec, from, msg });
  if (state.radioLog.length > 5) state.radioLog.shift();
}

export function sampleAtmosphere(state) {
  const s = state.sortie;
  const y = state.y;
  const warmBot = s.warmLayerAltM;
  const warmTop = s.warmLayerTopM;

  // Thermal inversion profile:
  // Below warmBot: cold valley air warming down to coast (-3C at 0m -> baseOatC at warmBot)
  // Inside [warmBot, warmTop]: WARM INVERSION LAYER (+2.5C .. +4.0C), melts ice naturally!
  // Above warmTop: icing front deepens with altitude (baseOatC down to -30C)
  let oatC;
  let inWarmLayer = false;
  let inIcingZone = false;

  if (y < warmBot) {
    const frac = clamp(y / Math.max(40, warmBot), 0, 1);
    oatC = lerp(2.5, -3.5, frac);
    inIcingZone = oatC <= -1.0;
  } else if (y <= warmTop) {
    const mid = 0.5 * (warmBot + warmTop);
    const distMid = Math.abs(y - mid) / Math.max(20, 0.5 * (warmTop - warmBot));
    oatC = 4.0 - distMid * 2.2;
    inWarmLayer = true;
    inIcingZone = false;
  } else {
    const above = clamp((y - warmTop) / 750, 0, 1.4);
    oatC = s.front.baseOatC - above * 14.0;
    inIcingZone = true;
  }

  // Horizontal icing front belt between z=300 and z=9200 (strongest across WP1-WP2)
  const z = state.z;
  const frontEnvelope = z > 250 && z < 9800 ? 1.0 : 0.25;
  const icingIntensity = inIcingZone && oatC <= -1.0
    ? clamp(s.front.severity * s.front.lwc * frontEnvelope * (0.45 + 0.55 * clamp(state.iasKt / 125, 0.2, 1.5)), 0, 3.2)
    : 0;

  let thermalState = 'CLEAR';
  if (inWarmLayer) thermalState = 'WARM_SLOT';
  else if (inIcingZone && icingIntensity > 0.25) thermalState = 'ICING';
  else if (oatC <= 0) thermalState = 'SUBZERO';

  return { oatC, inIcingZone: inIcingZone && frontEnvelope > 0.4, inWarmLayer, icingIntensity, thermalState };
}

export function stepFlightPhysics(state, input, dt, terrainHeightFn) {
  if (state.phase !== 'AIRBORNE') {
    state.elapsedSec += dt;
    return;
  }

  const step = Math.min(dt, 0.05);
  state.elapsedSec += step;
  const s = state.sortie;

  // 1. Sample thermal & icing envelope
  const atm = sampleAtmosphere(state);
  state.oatC = atm.oatC;
  state.inIcingZone = atm.inIcingZone;
  state.inWarmLayer = atm.inWarmLayer;
  state.thermalState = atm.thermalState;

  // 2. Controls
  const targetThrottle = clamp(
    state.throttle + (input.throttleUp - input.throttleDown) * 0.45 * step,
    0.08,
    1.0,
  );
  state.throttle = targetThrottle;

  // Flaps & gear/brakes
  if (input.cycleFlaps) {
    state.flapsDeg = state.flapsDeg === 0 ? 15 : state.flapsDeg === 15 ? 30 : 0;
  }
  if (input.toggleGear) {
    state.gearDown = !state.gearDown;
  }
  if (input.toggleBrakes) {
    state.brakesOn = !state.brakesOn;
  }
  if (input.dropCargo && state.cargoCrates > 0) {
    state.cargoCrates -= 1;
    state.payloadMassKg = Math.max(200, state.payloadMassKg - Math.round(s.payload.massKg / Math.max(1, s.payload.crates)));
    pushRadio(state, 'cargo', 'CARGO BAY', `EMERGENCY BALLAST SHED · -${Math.round(s.payload.massKg / Math.max(1, s.payload.crates))} KG · STALL SPEED DROPPING`, 1);
  }

  // Tactical decision
  if (input.choosePrimary) {
    state.decisionChoice = 'PUSH_GLACIER';
    pushRadio(state, 'dec', 'PIC DECISION', 'PUSHING PRIMARY GLACIER PORT RWY 22 · MONITOR WING ICE & STALL MARGIN', 2);
  } else if (input.chooseDivert) {
    state.decisionChoice = 'DIVERT_FJORD';
    pushRadio(state, 'dec', 'PIC DECISION', 'DIVERTING TO FJORD REEF EMERGENCY RWY 09 · LOWER ALTITUDE WARM SLOT', 2);
  }

  // 3. De-ice boots pneumatic bus & cycle
  if (state.deiceBootsOn) {
    state.bootCycleTimer += step * 1.45;
    state.bootPressure = 0.72 + 0.25 * Math.sin(state.bootCycleTimer * Math.PI * 2);
    state.fuelKg = Math.max(0, state.fuelKg - 0.95 * step); // bleed-air penalty
  } else {
    state.bootPressure = Math.max(0, state.bootPressure - 0.35 * step);
  }
  if (state.windshieldHeatOn) {
    state.fuelKg = Math.max(0, state.fuelKg - 0.25 * step);
  }

  // 4. Per-surface ice accretion vs de-icing / warm-layer melting
  const spdFactor = clamp(state.iasKt / 120, 0.25, 1.4);
  const accBase = atm.icingIntensity * s.airframe.iceSensitivity * 0.115 * spdFactor * step;
  const asymBias = 0.14 * Math.sin(state.elapsedSec * 0.85) + state.roll * 0.22;

  state.surfaces.leftWing = clamp(state.surfaces.leftWing + accBase * (1.0 + asymBias), 0, 1);
  state.surfaces.rightWing = clamp(state.surfaces.rightWing + accBase * (1.0 - asymBias), 0, 1);
  state.surfaces.tail = clamp(state.surfaces.tail + accBase * 0.58, 0, 1);
  state.surfaces.cowl = clamp(state.surfaces.cowl + accBase * 0.72, 0, 1);
  state.surfaces.canopy = clamp(state.surfaces.canopy + accBase * 0.85, 0, 1);

  state.iceShedEvent = Math.max(0, state.iceShedEvent - step * 2.5);

  if (state.deiceBootsOn && state.bootPressure > 0.45) {
    const shedRate = 0.145 * s.airframe.bootEfficiency * step;
    const beforeAvg = 0.5 * (state.surfaces.leftWing + state.surfaces.rightWing);
    state.surfaces.leftWing = clamp(state.surfaces.leftWing - shedRate * 1.15, 0, 1);
    state.surfaces.rightWing = clamp(state.surfaces.rightWing - shedRate * 1.15, 0, 1);
    state.surfaces.tail = clamp(state.surfaces.tail - shedRate * 0.85, 0, 1);
    const afterAvg = 0.5 * (state.surfaces.leftWing + state.surfaces.rightWing);
    if (beforeAvg - afterAvg > 0.0012) {
      state.iceShedEvent = 1.0;
    }
  }
  if (state.windshieldHeatOn) {
    state.surfaces.canopy = clamp(state.surfaces.canopy - 0.24 * step, 0, 1);
  }
  if (state.surfaces.cowl > 0.15 && state.engineRpm > 55) {
    state.surfaces.cowl = clamp(state.surfaces.cowl - 0.032 * step, 0, 1);
  }
  if (atm.inWarmLayer) {
    const melt = 0.12 * step;
    state.surfaces.leftWing = clamp(state.surfaces.leftWing - melt, 0, 1);
    state.surfaces.rightWing = clamp(state.surfaces.rightWing - melt, 0, 1);
    state.surfaces.tail = clamp(state.surfaces.tail - melt * 0.8, 0, 1);
    state.surfaces.canopy = clamp(state.surfaces.canopy - melt * 1.1, 0, 1);
    pushRadio(state, 'warm', 'THERMAL RADAR', `WARM INVERSION SLOT (+${state.oatC.toFixed(1)}°C) · PASSING ABOVE ICE SHEDDING`, 14);
  }

  // 5. Compute live aerodynamic penalties from ice + mass + flaps
  const wingIce = 0.5 * (state.surfaces.leftWing + state.surfaces.rightWing);
  const totalIce =
    wingIce * 0.52 + state.surfaces.tail * 0.16 + state.surfaces.cowl * 0.14 + state.surfaces.canopy * 0.18;

  state.totalMassKg = Math.round(s.baseMassKg + state.payloadMassKg + state.fuelKg);

  // Live stall speed increases dramatically with wing/tail ice & weight; decreases with flaps & cargo drop
  const flapsFactor = 1 - (state.flapsDeg / 30) * 0.11;
  const weightFactor = Math.sqrt(state.totalMassKg / 5200);
  const iceStallMult = 1 + 0.38 * wingIce + 0.10 * state.surfaces.tail;
  state.baseStallKt = s.airframe.baseStallKt * flapsFactor * weightFactor;
  state.stallSpeedKt = state.baseStallKt * iceStallMult;
  state.iceStallPenaltyKt = Math.max(0, state.stallSpeedKt - state.baseStallKt);

  // Dynamic wind & turbulence gusting
  const gustWave = Math.sin(state.elapsedSec * 1.7) * 0.6 + Math.cos(state.elapsedSec * 3.9) * 0.4;
  const windSpdMps = (s.wind.speedKt * 0.5144) * (1 + s.wind.gustAmp * 0.45 * gustWave);
  const windAngle = (s.startHeadingDeg * DEG) + (Math.PI * 0.5 - s.wind.crossBias * 0.8);
  const windShearDown = atm.inIcingZone ? -s.wind.shearRoll * 8.5 * (0.5 + 0.5 * Math.sin(state.elapsedSec * 2.3)) : 0;
  state.windVec = {
    x: Math.sin(windAngle) * windSpdMps * s.wind.crossBias,
    y: windShearDown,
    z: Math.cos(windAngle) * windSpdMps * (1 - s.wind.crossBias * 0.4),
  };

  // 6. Angular rates & asymmetric wing-drop torque from uneven ice
  const asymWingDrop = (state.surfaces.rightWing - state.surfaces.leftWing) * 0.24;
  const buffet = clamp((state.stallSpeedKt * 1.18 - state.iasKt) / Math.max(10, state.stallSpeedKt * 0.25), 0, 1);
  state.buffetIntensity = Math.max(buffet, wingIce * 0.32 * (0.5 + 0.5 * Math.sin(state.elapsedSec * 26)));

  const rollCmd = (input.roll || 0) + (input.mouseRoll || 0);
  const pitchCmd = (input.pitch || 0) + (input.mousePitch || 0);
  const yawCmd = input.yaw || 0;

  state.rollRate += (rollCmd * 2.1 - state.roll * 1.15 + asymWingDrop + buffet * 0.75 * Math.sin(state.elapsedSec * 14)) * step;
  state.pitchRate += (pitchCmd * 1.45 - (state.pitch - 0.02) * 0.75 - buffet * 0.55) * step;
  state.yawRate += (yawCmd * 0.9 - state.roll * 0.35 - (state.surfaces.leftWing - state.surfaces.rightWing) * 0.14) * step;

  state.roll = clamp(state.roll + state.rollRate * step, -1.42, 1.42);
  state.pitch = clamp(state.pitch + state.pitchRate * step, -0.95, 0.85);
  state.yaw += state.yawRate * step;

  // 7. Forces in body frame
  const airVel = {
    x: state.vx - state.windVec.x,
    y: state.vy - state.windVec.y,
    z: state.vz - state.windVec.z,
  };
  const airspeedMps = Math.max(18, Math.hypot(airVel.x, airVel.y, airVel.z));
  const flightPathAngle = Math.asin(clamp(airVel.y / airspeedMps, -1, 1));
  const aoaRad = state.pitch - flightPathAngle;
  state.aoaDeg = clamp(aoaRad * (180 / Math.PI), -18, 28);

  // Engine thrust degraded by cowling ice + bleed-air de-ice penalty
  const bootsThrustMult = state.deiceBootsOn ? 0.90 : 1.0;
  const cowlIceMult = 1 - 0.30 * state.surfaces.cowl;
  const engDmgMult = 1 - 0.65 * state.damage.eng;
  const thrustAcc = (s.airframe.maxThrustN / Math.max(3200, state.totalMassKg)) * state.throttle * bootsThrustMult * cowlIceMult * engDmgMult;

  // Drag rises sharply with ice accretion, gear, flaps, brakes
  const dragCoeff =
    0.026 +
    0.052 * totalIce +
    (state.gearDown ? 0.022 : 0) +
    (state.flapsDeg / 30) * 0.028 +
    (state.brakesOn && state.aglFt < 60 ? 0.25 : 0);
  const dragAcc = dragCoeff * airspeedMps * 0.042;

  // Lift degraded by wing ice + stall cliff when AoA > (13.5 - 5.5*wingIce) deg
  const criticalAoaDeg = 13.2 - 6.2 * wingIce;
  const stallFactor = state.aoaDeg > criticalAoaDeg
    ? clamp(1 - (state.aoaDeg - criticalAoaDeg) * 0.14, 0.16, 1)
    : 1.0;
  const liftScale = (1 - 0.34 * wingIce - 0.12 * state.surfaces.tail) * stallFactor * (1 + (state.flapsDeg / 30) * 0.18);
  const liftRaw = clamp(aoaRad * 3.1 + 0.16, -0.45, 1.48) * (airspeedMps / 72) ** 2 * 9.81 * liftScale;
  const liftAcc = liftRaw * Math.cos(state.roll);
  const sideAcc = liftRaw * Math.sin(state.roll) * 0.55;

  state.stallMarginPct = clamp(((state.iasKt - state.stallSpeedKt) / Math.max(1, state.stallSpeedKt)) * 100, -40, 200);
  state.stallWarning = state.stallMarginPct < 14 || state.aoaDeg > criticalAoaDeg - 1.8;

  // Engine & fuel telemetry
  state.engineRpm = Math.round(clamp(52 + state.throttle * 48 - state.surfaces.cowl * 24 - state.damage.eng * 40, 18, 105));
  state.egtC = Math.round(420 + state.throttle * 260 + state.surfaces.cowl * 210 + (state.deiceBootsOn ? 35 : 0));
  state.fuelKg = Math.max(0, state.fuelKg - (0.14 + state.throttle * 0.42) * step);

  // Rotate body thrust + lift + gravity into world space
  const forward = rotateYXZ({ x: 0, y: 0, z: 1 }, state.pitch, state.yaw, 0);
  const up = rotateYXZ({ x: 0, y: 1, z: 0 }, state.pitch, state.yaw, state.roll);
  const right = rotateYXZ({ x: 1, y: 0, z: 0 }, 0, state.yaw, 0);

  const grav = 9.81;
  state.vx += (forward.x * thrustAcc - (airVel.x / airspeedMps) * dragAcc + up.x * liftAcc + right.x * sideAcc) * step;
  state.vy += (forward.y * thrustAcc - (airVel.y / airspeedMps) * dragAcc + up.y * liftAcc - grav) * step;
  state.vz += (forward.z * thrustAcc - (airVel.z / airspeedMps) * dragAcc + up.z * liftAcc + right.z * sideAcc) * step;

  // Integrate position
  state.x += state.vx * step;
  state.y += state.vy * step;
  state.z += state.vz * step;

  // Recompute instruments
  state.iasKt = Math.max(0, Math.hypot(state.vx, state.vy, state.vz) * 1.94384);
  state.tasKt = state.iasKt * (1 + state.y / 14000);
  state.vsFpm = Math.round(state.vy * 196.85);
  state.altFt = Math.round(state.y * 3.28084);
  state.hdgDeg = wrapDeg(state.yaw * (180 / Math.PI));

  // 8. Waypoint & scoring progression
  const targetWp = s.waypoints[state.waypointIndex];
  if (targetWp) {
    const dist = Math.hypot(state.x - targetWp.x, state.y - targetWp.y, state.z - targetWp.z);
    if (dist < targetWp.radius) {
      state.waypointIndex += 1;
      state.waypointsCleared += 1;
      state.score += 2400 + Math.round((1 - wingIce) * 600);
      pushRadio(state, targetWp.id, 'NAV COMPUTER', `${targetWp.label} CLEARED (+2400) · PROCEED TO NEXT FIX`, 1);
    }
  }

  // Approach proximity bonus when clean ice
  if (state.stallWarning) {
    state.score = Math.max(0, state.score - Math.round(6 * step));
  } else if (state.deiceBootsOn && wingIce < 0.35) {
    state.score += Math.round(12 * step);
  }

  // 9. Terrain collision & runway landing check
  const groundY = terrainHeightFn(state.x, state.z);
  state.aglFt = Math.max(0, Math.round((state.y - groundY) * 3.28084));

  if (state.y <= groundY + 2.4) {
    // Check if landing on Primary or Divert strip
    const strips = [s.primaryField, s.divertField];
    let landedStrip = null;
    for (const f of strips) {
      const dStrip = Math.hypot(state.x - f.x, state.z - f.z);
      if (dStrip < f.length * 0.85 && state.iasKt < state.stallSpeedKt + 58 && Math.abs(state.roll) < 0.38) {
        landedStrip = f;
        break;
      }
    }
    if (landedStrip && state.gearDown) {
      state.phase = 'LANDED';
      state.y = groundY + 2.4;
      state.vx = 0;
      state.vy = 0;
      state.vz = 0;
      const iceBonus = Math.round((1 - wingIce) * 2600);
      const sortieBonus = 4500 + state.waypointsCleared * 2400 + iceBonus;
      state.score += sortieBonus;
      pushRadio(state, 'land', 'TOWER', `SAFE TOUCHDOWN ${landedStrip.name} (${landedStrip.runway}) · SORTIE ${s.code} COMPLETE`, 0);
    } else {
      state.phase = 'CRASHED';
      state.damage.gear = 1;
      if (wingIce > 0.52 || state.stallWarning) {
        state.crashReason = `ICING STALL / LOSS OF LIFT (WING ICE ${Math.round(wingIce * 100)}%, STALL SPD ${Math.round(state.stallSpeedKt)} KT)`;
      } else if (!state.gearDown) {
        state.crashReason = 'GEAR-UP TERRAIN IMPACT — VERIFY LANDING GEAR [G] ON FINAL';
      } else {
        state.crashReason = 'CFIT / HARD IMPACT OUTSIDE RUNWAY CORRIDOR';
      }
      pushRadio(state, 'crash', 'FLIGHT RECORDER', state.crashReason, 0);
    }
  }

  // Out-of-bounds guard
  if (state.z > 17500 || state.z < -1800 || Math.abs(state.x) > 9000) {
    state.phase = 'CRASHED';
    state.crashReason = 'DEPARTED ARCTIC RESCUE CORRIDOR';
  }
}

export function getActiveTarget(state) {
  const s = state.sortie;
  if (state.waypointIndex < s.waypoints.length) {
    return {
      kind: 'WP',
      ...s.waypoints[state.waypointIndex],
    };
  }
  if (state.decisionChoice === 'DIVERT_FJORD') {
    return { kind: 'RUNWAY', ...s.divertField, label: `${s.divertField.name} ${s.divertField.runway}` };
  }
  return { kind: 'RUNWAY', ...s.primaryField, label: `${s.primaryField.name} ${s.primaryField.runway}` };
}

export function getBearingDistM(state, target) {
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const dy = (target.y ?? state.y) - state.y;
  const dist = Math.hypot(dx, dy, dz);
  const bearingDeg = wrapDeg(Math.atan2(dx, dz) * (180 / Math.PI));
  const relDeg = angleDiffDeg(bearingDeg, state.hdgDeg);
  return { dist, bearingDeg, relDeg, dy };
}
