// Campaign definitions, airframes, nocturnal sorties, weather/ash-front presets,
// tactical decision branches, 5-part airframe damage, radio calls, and honours
// for Vespera Nightwing: Ashline Courier Sim.

export const AIRFRAMES = {
  kestrel: {
    id: 'kestrel',
    code: 'NW-7 KESTREL',
    role: 'Twin Turboprop Cargo',
    tagline: 'Balanced heavy courier built for steady ashline deliveries.',
    baseMassKg: 2150,
    maxCrates: 6,
    crateMassKg: 110,
    fuelSeconds: 205,
    baseStallKts: 62,
    stallPerCrateKts: 1.8,
    thrustMax: 18.2,
    dragFactor: 1.0,
    controlGain: 1.0,
    climbBonus: 1.0,
    livery: {
      fuselage: '#eef3f8',
      fuselageShade: '#b4c4d6',
      accent: '#d93848',
      stripe: '#f5b841',
      wingTop: '#e5edf5',
      wingTip: '#d93848',
      trim: '#1d3557',
    },
  },
  petrel: {
    id: 'petrel',
    code: 'NW-9 PETREL',
    role: 'STOL Island Amphib',
    tagline: 'High-lift wing & short-field gear built for Beacon Reef diverts.',
    baseMassKg: 1760,
    maxCrates: 8,
    crateMassKg: 95,
    fuelSeconds: 218,
    baseStallKts: 53,
    stallPerCrateKts: 1.5,
    thrustMax: 17.5,
    dragFactor: 0.94,
    controlGain: 1.12,
    climbBonus: 1.18,
    livery: {
      fuselage: '#f3efe4',
      fuselageShade: '#c9c0aa',
      accent: '#168a7a',
      stripe: '#f59e0b',
      wingTop: '#ebe5d4',
      wingTip: '#168a7a',
      trim: '#162d40',
    },
  },
  albatross: {
    id: 'albatross',
    code: 'NX-4 ALBATROSS',
    role: 'Fast Ridge Med-Jet',
    tagline: 'High-speed turbine airframe for rapid caldera & storm runs.',
    baseMassKg: 1920,
    maxCrates: 4,
    crateMassKg: 105,
    fuelSeconds: 190,
    baseStallKts: 68,
    stallPerCrateKts: 2.0,
    thrustMax: 22.4,
    dragFactor: 0.84,
    controlGain: 1.18,
    climbBonus: 1.14,
    livery: {
      fuselage: '#e8f0ff',
      fuselageShade: '#9db4d4',
      accent: '#2563eb',
      stripe: '#f97316',
      wingTop: '#dce8f8',
      wingTip: '#f97316',
      trim: '#111f38',
    },
  },
};

export const WEATHER_MODES = {
  moonlit: {
    id: 'moonlit',
    label: 'MOONLIT TRADE WIND',
    summary: 'Crisp indigo night · 8 kt sea breeze · Mild caldera glow',
    windFromDeg: 245,
    windKts: 8,
    gustKts: 2,
    ashIntensity: 0.25,
    clockLimitSec: 210,
    skyTint: 'clear',
  },
  squall: {
    id: 'squall',
    label: 'VESPERA ASH SQUALL',
    summary: 'Moving volcanic ash front · 19 kt gusts · Heat & engine hazard',
    windFromDeg: 290,
    windKts: 19,
    gustKts: 8,
    ashIntensity: 0.82,
    clockLimitSec: 165,
    skyTint: 'squall',
  },
  crosswind: {
    id: 'crosswind',
    label: 'HARBOR CROSSWIND GALE',
    summary: '28 kt crosswind over RWY 27 · Rotating gusts · Tight fuel margin',
    windFromDeg: 215,
    windKts: 28,
    gustKts: 10,
    ashIntensity: 0.45,
    clockLimitSec: 175,
    skyTint: 'gale',
  },
};

export const MISSIONS = {
  ashline: {
    id: 'ashline',
    code: 'SORTIE 1/6 · ASHLINE EXPRESS',
    weatherId: 'squall',
    defaultAirframe: 'kestrel',
    subtitle: 'Depart Port Vespera RWY 09 with 4 volcanic relay crates, breach 8 lit archipelago gates ahead of the Mount Vespera ash front, then decide: push Caldera Bay RWY 27 (+1,900) or divert short to Beacon Reef RWY 01 (+850).',
    payloadCrates: 4,
    minAltM: 42,
    parTimeSec: 118,
    radioCalls: [
      { atSec: 2, from: 'VESPERA TOWER', text: 'Cleared RWY 09 · Wind 290°/19 kt · Watch ash front over Mount Vespera.' },
      { atSec: 26, from: 'CARGO BAY', text: 'Relay crates latched · Drop emergency ballast [SPACE] if wings ice or stall.' },
      { atSec: 48, from: 'ASH RADAR', text: 'Mount Vespera ash squall advancing SE · Brace for volcanic turbulence.' },
      { atSec: 82, from: 'CALDERA ATC', text: 'Emergency corridor active · Decide [1] Push RWY 27 or [2] Divert Beacon Reef.' },
      { atSec: 108, from: 'FINAL CHECK', text: 'Gear [G] DOWN · Flaps [F] 15°–20° · Aim PAPI 2 white / 2 red on glidepath.' },
    ],
    decision: {
      triggerRing: 4,
      title: 'DECISION — MOUNT VESPERA ASH FRONT',
      countdownSec: 28,
      threatText: 'Ash squall closing RWY 27 · 01:48 to touchdown',
      optionPrimary: {
        id: 'primary',
        key: '1',
        label: 'PUSH CALDERA BAY · RWY 27',
        sub: '+1,900 pts · +650 payload · Higher ash exposure',
        bonusPts: 1900,
        payloadBonus: 650,
        targetRunwayId: 'RWY-27',
      },
      optionDivert: {
        id: 'divert',
        key: '2',
        label: 'DIVERT · BEACON REEF RWY 01',
        sub: '+850 pts · Short 290 m strip · Calm western bay',
        bonusPts: 850,
        payloadBonus: 250,
        targetRunwayId: 'RWY-01',
      },
    },
    rings: [
      { x: 560, y: 112, z: 65, radius: 56, label: 'SEA GATE' },
      { x: 980, y: 152, z: 250, radius: 56, label: 'CARGO STRAIT' },
      { x: 1340, y: 195, z: 620, radius: 58, label: 'HARBOR NORTH' },
      { x: 1235, y: 242, z: 1065, radius: 60, label: 'LIGHTHOUSE PASS' },
      { x: 1495, y: 286, z: 1510, radius: 62, label: 'CALDERA WEST' },
      { x: 2050, y: 248, z: 1770, radius: 60, label: 'VESPERA RIDGE' },
      { x: 2680, y: 175, z: 1480, radius: 58, label: 'BAY CORRIDOR' },
      { x: 3020, y: 108, z: 1200, radius: 56, label: 'FINAL GATE 27' },
    ],
    divertRings: [
      { x: 1060, y: 205, z: 1220, radius: 56, label: 'REEF TURN' },
      { x: 780, y: 140, z: 1260, radius: 52, label: 'BEACON DOWNWIND' },
      { x: 540, y: 78, z: 1220, radius: 46, label: 'SHORT FINAL 01' },
    ],
  },
  caldera: {
    id: 'caldera',
    code: 'SORTIE 2/6 · CALDERA LOW-LEVEL',
    weatherId: 'moonlit',
    defaultAirframe: 'albatross',
    subtitle: 'High-speed ridge sprint hugging Harbor Isle rooftops and the glowing lava rim of Mount Vespera before a steep dive onto Caldera Bay RWY 27.',
    payloadCrates: 2,
    minAltM: 28,
    parTimeSec: 96,
    radioCalls: [
      { atSec: 2, from: 'HARBOR ATC', text: 'Cleared low-level departure · Keep 180+ KTS through harbor channel.' },
      { atSec: 34, from: 'BEACON REEF', text: 'Lighthouse sweep active · Climb to 750 FT before Mount Vespera lava saddle.' },
      { atSec: 64, from: 'MOUNT VESPERA', text: 'Active vent glow visible on right wing · Clear crater edge ring 5/8.' },
      { atSec: 88, from: 'CALDERA TOWER', text: 'Cleared visual RWY 27 · Gear down before short final gate.' },
    ],
    rings: [
      { x: 500, y: 84, z: 180, radius: 50, label: 'BEACON SKIM' },
      { x: 450, y: 118, z: 730, radius: 50, label: 'NORTH CHANNEL' },
      { x: 860, y: 134, z: 1045, radius: 52, label: 'HARBOR ROOFTOP' },
      { x: 1265, y: 198, z: 1305, radius: 52, label: 'LAVA SADDLE' },
      { x: 1610, y: 262, z: 1585, radius: 54, label: 'CRATER EDGE' },
      { x: 2185, y: 210, z: 1660, radius: 52, label: 'EAST SPUR' },
      { x: 2740, y: 144, z: 1380, radius: 50, label: 'VALLEY DIVE' },
      { x: 3020, y: 96, z: 1190, radius: 48, label: 'SHORT FINAL 27' },
    ],
  },
  medevac: {
    id: 'medevac',
    code: 'SORTIE 3/6 · HARBOR MED-EVAC',
    weatherId: 'crosswind',
    defaultAirframe: 'petrel',
    subtitle: 'Heavy 6-crate medical & fuel relief run in 28 kt harbor crosswind. Manage stall margin with emergency ballast drops and grease Caldera Bay RWY 27.',
    payloadCrates: 6,
    minAltM: 36,
    parTimeSec: 130,
    radioCalls: [
      { atSec: 2, from: 'MED DISPATCH', text: '6 relief crates loaded · Watch heavy stall speed on climbout.' },
      { atSec: 30, from: 'VESPERA WX', text: '28 kt crosswind over harbor mouth · Expect drift on RWY 27 approach.' },
      { atSec: 72, from: 'HARBOR ISLE', text: 'Hospital helipad lit below · Maintain clean margin on Lighthouse Pass.' },
      { atSec: 104, from: 'CALDERA TOWER', text: 'Heavy freight cleared RWY 27 · Set Flaps 20° and trim for 76 KTS.' },
    ],
    rings: [
      { x: 580, y: 120, z: 40, radius: 58, label: 'HEAVY CLIMB' },
      { x: 990, y: 155, z: 270, radius: 58, label: 'CROSSWIND GATE' },
      { x: 1330, y: 195, z: 640, radius: 58, label: 'HARBOR APPS' },
      { x: 1240, y: 235, z: 1070, radius: 58, label: 'MED CORRIDOR' },
      { x: 1510, y: 265, z: 1510, radius: 60, label: 'VOLCANIC PASS' },
      { x: 2060, y: 230, z: 1755, radius: 58, label: 'RIDGE CROSSING' },
      { x: 2675, y: 160, z: 1470, radius: 56, label: 'BAY FUNNEL' },
      { x: 3020, y: 105, z: 1190, radius: 54, label: 'FREIGHT FINAL' },
    ],
  },
  beacon: {
    id: 'beacon',
    code: 'SORTIE 4/6 · BEACON REEF NIGHT FERRY',
    weatherId: 'moonlit',
    defaultAirframe: 'petrel',
    subtitle: 'Short-field island ferry from Port Vespera RWY 09 around Harbor Isle onto the compact 290 m Beacon Reef Strip RWY 01.',
    payloadCrates: 3,
    minAltM: 30,
    parTimeSec: 95,
    targetRunwayId: 'RWY-01',
    radioCalls: [
      { atSec: 2, from: 'FERRY CONTROL', text: '3 coastal mail bags aboard · Route via North Channel to Beacon Reef RWY 01.' },
      { atSec: 36, from: 'BEACON LIGHT', text: 'Reef strip lighting active · Runway 01 length 290 m — full flaps & soft sink!' },
      { atSec: 62, from: 'BEACON LIGHT', text: 'Gear down, Flaps 30° recommended · Short final cleared.' },
    ],
    rings: [
      { x: 520, y: 96, z: 150, radius: 52, label: 'CHANNEL EXIT' },
      { x: 480, y: 130, z: 620, radius: 52, label: 'SOUTH REEF' },
      { x: 690, y: 145, z: 990, radius: 50, label: 'HARBOR WEST' },
      { x: 770, y: 128, z: 1290, radius: 48, label: 'BEACON BASE' },
      { x: 530, y: 82, z: 1175, radius: 42, label: 'SHORT FINAL 01' },
    ],
  },
  supply: {
    id: 'supply',
    code: 'SORTIE 5/6 · EMERGENCY VOLCANIC RELIEF',
    weatherId: 'squall',
    defaultAirframe: 'kestrel',
    subtitle: 'Max-load 6-crate volcanic grid restoration run. Drop excess ballast over the caldera if ash drag stalls your climb, then bring her home on fumes.',
    payloadCrates: 6,
    minAltM: 44,
    parTimeSec: 122,
    radioCalls: [
      { atSec: 2, from: 'GRID COMMAND', text: '6 turbine cores aboard · Maximum takeoff weight — climb gentle at 150 KTS.' },
      { atSec: 42, from: 'FLIGHT ENG', text: 'Heavy ash build-up ahead · Use [SPACE] ballast release if climb drops below +400 FPM.' },
      { atSec: 84, from: 'CALDERA OPS', text: 'Power crews standing by on RWY 27 · Smooth touchdown required.' },
    ],
    rings: [
      { x: 570, y: 122, z: 90, radius: 60, label: 'MAX WT GATE' },
      { x: 1010, y: 162, z: 300, radius: 60, label: 'ASH OUTER' },
      { x: 1355, y: 205, z: 660, radius: 60, label: 'HARBOR RELAY' },
      { x: 1250, y: 245, z: 1085, radius: 60, label: 'LIGHTHOUSE ARC' },
      { x: 1520, y: 280, z: 1525, radius: 62, label: 'VENT CORRIDOR' },
      { x: 2075, y: 235, z: 1775, radius: 60, label: 'CALDERA EAST' },
      { x: 2690, y: 165, z: 1475, radius: 58, label: 'DESCENT GATE' },
      { x: 3020, y: 102, z: 1195, radius: 56, label: 'GRID FINAL 27' },
    ],
  },
  ridge: {
    id: 'ridge',
    code: 'SORTIE 6/6 · ALBATROSS MIDNIGHT DASH',
    weatherId: 'moonlit',
    defaultAirframe: 'albatross',
    subtitle: 'Dual-turbine midnight express from Port Vespera across the outer eastern cays and Bay Corridor into Caldera Bay RWY 27 against a tight clock.',
    payloadCrates: 2,
    minAltM: 32,
    parTimeSec: 88,
    radioCalls: [
      { atSec: 2, from: 'NIGHT EXPRESS', text: 'Albatross cleared high-speed departure · Gear up, throttle 92%.' },
      { atSec: 38, from: 'CAY CONTROL', text: 'Outer Cay lights confirmed · Bank 30° right for Vespera Ridge straight-in.' },
      { atSec: 70, from: 'CALDERA TOWER', text: 'Fast jet on 8-mile final · Bleed speed early, Flaps 30° below 145 KTS.' },
    ],
    rings: [
      { x: 660, y: 160, z: 180, radius: 60, label: 'JET CLIMB' },
      { x: 1240, y: 225, z: 380, radius: 60, label: 'OUTER CAY WEST' },
      { x: 1960, y: 270, z: 620, radius: 60, label: 'SOUTH STRAIT' },
      { x: 2620, y: 240, z: 890, radius: 58, label: 'EAST SHOAL' },
      { x: 2820, y: 195, z: 1380, radius: 56, label: 'BAY TURN' },
      { x: 3020, y: 110, z: 1200, radius: 52, label: 'JET FINAL 27' },
    ],
  },
};

export const MISSION_ORDER = ['ashline', 'caldera', 'medevac', 'beacon', 'supply', 'ridge'];

export function getAirframe(airframeId) {
  return AIRFRAMES[airframeId] ?? AIRFRAMES.kestrel;
}

export function getMission(missionId) {
  return MISSIONS[missionId] ?? MISSIONS.ashline;
}

export function getWeather(weatherId) {
  return WEATHER_MODES[weatherId] ?? WEATHER_MODES.squall;
}

export function computeAirframeWeightProfile(airframe, cratesRemaining, flapsDeg, damage) {
  const massKg = airframe.baseMassKg + cratesRemaining * airframe.crateMassKg;
  const massRatio = massKg / (airframe.baseMassKg + airframe.maxCrates * airframe.crateMassKg);
  const maxWing = Math.max(damage.lWing, damage.rWing);
  const avgWing = (damage.lWing + damage.rWing) * 0.5;
  const wingLiftLoss = (100 - avgWing) / 100 * 0.28 + (100 - maxWing) / 100 * 0.14;
  const flapRelief = flapsDeg === 30 ? -9.5 : flapsDeg === 15 ? -4.8 : 0;
  const stallKts = Math.max(
    44,
    airframe.baseStallKts +
      cratesRemaining * airframe.stallPerCrateKts +
      Math.round(wingLiftLoss * 28) +
      flapRelief
  );
  return {
    massKg,
    massRatio,
    stallKts,
    wingLiftLoss,
    fuelRangeKm: Math.round((massKg / 1150) * (airframe.fuelSeconds * 0.085)),
  };
}

export function createMissionProgress(missionId = 'ashline', airframeId = 'kestrel') {
  const def = getMission(missionId);
  const airframe = getAirframe(airframeId || def.defaultAirframe);
  const weather = getWeather(def.weatherId);
  const primaryRunwayId = def.targetRunwayId ?? 'RWY-27';
  return {
    def,
    airframe,
    weather,
    primaryRunwayId,
    activeRunwayId: primaryRunwayId,
    routeMode: 'primary', // 'primary' | 'divert'
    decisionStatus: def.decision ? 'pending' : 'none', // 'none' | 'pending' | 'active' | 'primary' | 'divert'
    decisionTimer: def.decision ? def.decision.countdownSec : 0,
    decisionBonus: 0,
    decisionPayloadBonus: 0,
    activeRings: def.rings,
    nextRingIndex: 0,
    clearedRings: [],
    payloadInitial: Math.min(def.payloadCrates, airframe.maxCrates),
    payloadRemaining: Math.min(def.payloadCrates, airframe.maxCrates),
    cratesDropped: 0,
    dropEvents: [],
    radioCalls: def.radioCalls ?? [],
    shownRadioCount: 0,
    latestRadio: def.radioCalls?.[0] ?? null,
    radioTimer: 9,
    feats: [],
    score: 0,
    landingBonus: 0,
    payloadBonus: 0,
    fuelBonus: 0,
    timeBonus: 0,
    integrityBonus: 0,
    completed: false,
  };
}

export function triggerTacticalDecision(progress) {
  if (progress.decisionStatus !== 'pending') return false;
  progress.decisionStatus = 'active';
  progress.decisionTimer = progress.def.decision.countdownSec;
  return true;
}

export function resolveTacticalDecision(progress, choiceId) {
  if (progress.decisionStatus !== 'active' || !progress.def.decision) return null;
  const dec = progress.def.decision;
  const picked = choiceId === 'divert' ? dec.optionDivert : dec.optionPrimary;
  progress.decisionStatus = picked.id;
  progress.routeMode = picked.id;
  progress.activeRunwayId = picked.targetRunwayId;
  progress.decisionBonus = picked.bonusPts;
  progress.decisionPayloadBonus = picked.payloadBonus;
  if (picked.id === 'divert') {
    const passed = progress.clearedRings.length;
    progress.activeRings = progress.def.rings.slice(0, passed).concat(progress.def.divertRings);
    progress.nextRingIndex = passed;
    progress.latestRadio = {
      atSec: 0,
      from: 'DIVERT CLEARED',
      text: 'Vectoring west to Beacon Reef RWY 01 · Short 290 m strip — deploy Flaps 30°.',
    };
    progress.radioTimer = 10;
  } else {
    progress.latestRadio = {
      atSec: 0,
      from: 'CALDERA CLEARED',
      text: 'Pushing east through Vespera Ridge for RWY 27 · Stay clear of dense ash core.',
    };
    progress.radioTimer = 10;
  }
  return picked;
}

export function checkRingPassage(progress, x, y, z) {
  const rings = progress.activeRings;
  if (progress.nextRingIndex >= rings.length) return null;
  const r = rings[progress.nextRingIndex];
  const d = Math.hypot(x - r.x, y - r.y, z - r.z);
  if (d <= r.radius) {
    const bullseye = 1 - d / r.radius;
    const pts = Math.round(340 + bullseye * 240);
    progress.clearedRings.push({ index: progress.nextRingIndex, centerOffset: d, pts, label: r.label });
    progress.nextRingIndex++;
    progress.score += pts;
    if (bullseye > 0.72 && !progress.feats.includes('BULLSEYE THREAD')) {
      progress.feats.push('BULLSEYE THREAD');
    }
    if (progress.def.decision && progress.nextRingIndex === progress.def.decision.triggerRing) {
      triggerTacticalDecision(progress);
    }
    return { ringIndex: progress.nextRingIndex, pts, label: r.label, bullseye };
  }
  return null;
}

export function computeFinalScore(progress, aircraft, landingQuality) {
  const totalRings = progress.activeRings.length;
  const ringScore = progress.score;
  const integrity = Math.round(
    (aircraft.damage.eng +
      aircraft.damage.lWing +
      aircraft.damage.rWing +
      aircraft.damage.tail +
      aircraft.damage.gear) /
      5
  );

  let landingBonus = 0;
  let payloadBonus = 0;
  let fuelBonus = 0;
  let timeBonus = 0;
  let integrityBonus = 0;

  if (aircraft.landed) {
    progress.completed = true;
    landingBonus = 900 + Math.round(landingQuality * 950) + progress.decisionBonus;
    const keptRatio =
      progress.payloadInitial > 0 ? progress.payloadRemaining / progress.payloadInitial : 1;
    payloadBonus = Math.round(keptRatio * 700) + (keptRatio >= 1 ? progress.decisionPayloadBonus : Math.round(progress.decisionPayloadBonus * keptRatio));
    fuelBonus = Math.round(Math.max(0, aircraft.fuel / aircraft.fuelMax) * 1100);
    timeBonus = Math.round(Math.max(0, progress.def.parTimeSec - aircraft.elapsed) * 18);
    integrityBonus = Math.round(integrity * 8);

    if (landingQuality > 0.85 && !progress.feats.includes('GREASER LANDING')) {
      progress.feats.push('GREASER LANDING');
    }
    if (keptRatio === 1 && progress.payloadInitial >= 4 && !progress.feats.includes('FULL PAYLOAD DELIVERED')) {
      progress.feats.push('FULL PAYLOAD DELIVERED');
    }
    if (progress.cratesDropped >= 2 && aircraft.landed && !progress.feats.includes('EMERGENCY RELIEF HERO')) {
      progress.feats.push('EMERGENCY RELIEF HERO');
    }
    if (progress.routeMode === 'divert' && !progress.feats.includes('TACTICAL DIVERT MASTER')) {
      progress.feats.push('TACTICAL DIVERT MASTER');
    }
    if (integrity >= 96 && !progress.feats.includes('FLAWLESS AIRFRAME')) {
      progress.feats.push('FLAWLESS AIRFRAME');
    }

    progress.landingBonus = landingBonus;
    progress.payloadBonus = payloadBonus;
    progress.fuelBonus = fuelBonus;
    progress.timeBonus = timeBonus;
    progress.integrityBonus = integrityBonus;
    progress.score = ringScore + landingBonus + payloadBonus + fuelBonus + timeBonus + integrityBonus;
  }

  return {
    ringsCleared: progress.clearedRings.length,
    totalRings,
    ringScore,
    landingBonus,
    payloadBonus,
    fuelBonus,
    timeBonus,
    integrityBonus,
    integrity,
    totalScore: progress.score,
    feats: progress.feats,
  };
}
