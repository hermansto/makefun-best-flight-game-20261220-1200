// Combinatorial 480-sortie Arctic icing generator for FROSTHAUL.
// Total Sorties = 6 Airframes x 4 Icing Fronts x 5 Payloads x 4 Wind Regimes = 480.

import { mulberry32 } from './math3d.js';

export const AIRFRAMES = [
  {
    id: 'FH-210',
    name: 'FH-210 CARIBOU',
    role: 'Twin STOL Polar Hauler',
    wingspan: 22.4,
    length: 15.8,
    baseStallKt: 62,
    cruiseKt: 148,
    maxThrustN: 92000,
    iceSensitivity: 1.05,
    bootEfficiency: 1.12,
    fuelCapacityKg: 1650,
    tailType: 'high-cargo',
    engines: 2,
    liveryPrimary: '#d9582b',
    liveryAccent: '#f3f7fb',
  },
  {
    id: 'FH-340',
    name: 'FH-340 TWIN TUNDRA',
    role: 'High-Wing Bush Medevac',
    wingspan: 19.8,
    length: 14.2,
    baseStallKt: 56,
    cruiseKt: 136,
    maxThrustN: 78000,
    iceSensitivity: 1.18,
    bootEfficiency: 1.24,
    fuelCapacityKg: 1420,
    tailType: 't-tail',
    engines: 2,
    liveryPrimary: '#e59e24',
    liveryAccent: '#eef4f8',
  },
  {
    id: 'FH-480',
    name: 'FH-480 POLAR ATLAS',
    role: 'Heavy Quad Turboprop Freighter',
    wingspan: 31.6,
    length: 23.4,
    baseStallKt: 68,
    cruiseKt: 172,
    maxThrustN: 158000,
    iceSensitivity: 0.88,
    bootEfficiency: 0.96,
    fuelCapacityKg: 2450,
    tailType: 'quad-freighter',
    engines: 4,
    liveryPrimary: '#1f6aa5',
    liveryAccent: '#f6a623',
  },
  {
    id: 'FH-190',
    name: 'FH-190 SKI-JET',
    role: 'Twin Engine Cryo-Evac Jet',
    wingspan: 18.2,
    length: 16.9,
    baseStallKt: 66,
    cruiseKt: 210,
    maxThrustN: 124000,
    iceSensitivity: 1.26,
    bootEfficiency: 1.02,
    fuelCapacityKg: 1900,
    tailType: 'swept-jet',
    engines: 2,
    liveryPrimary: '#c9343d',
    liveryAccent: '#e9f2f8',
  },
  {
    id: 'FH-620',
    name: 'FH-620 RIDGEHAULER',
    role: 'Twin Piston-Rescue Ridge Runner',
    wingspan: 21.0,
    length: 14.9,
    baseStallKt: 59,
    cruiseKt: 144,
    maxThrustN: 84000,
    iceSensitivity: 1.10,
    bootEfficiency: 1.15,
    fuelCapacityKg: 1580,
    tailType: 'twin-boom',
    engines: 2,
    liveryPrimary: '#2d8a6e',
    liveryAccent: '#f5f9fc',
  },
  {
    id: 'FH-820',
    name: 'FH-820 BOREAL JET',
    role: 'Swept High-Latitude Cargo Jet',
    wingspan: 27.4,
    length: 26.1,
    baseStallKt: 71,
    cruiseKt: 234,
    maxThrustN: 196000,
    iceSensitivity: 1.32,
    bootEfficiency: 0.92,
    fuelCapacityKg: 2850,
    tailType: 'swept-wide',
    engines: 2,
    liveryPrimary: '#3c4e8c',
    liveryAccent: '#ff8b33',
  },
];

export const ICING_FRONTS = [
  {
    id: 'FRZ-RAIN',
    name: 'GLACIAL FREEZING RAIN',
    severity: 1.25,
    lwc: 1.35,
    baseOatC: -12,
    warmLayerAltM: 360,
    warmSlotThicknessM: 130,
    snowRate: 190,
    windShear: 1.0,
    cloudTint: '#7ea4c4',
    skyTop: '#274668',
    skyHorizon: '#a8c4db',
    desc: 'Supercooled drizzle band; rapid clear-wing accretion above 1,180 ft AGL.',
  },
  {
    id: 'CUM-BAND',
    name: 'SUPERCOOLED CUMULUS WALL',
    severity: 1.45,
    lwc: 1.65,
    baseOatC: -17,
    warmLayerAltM: 420,
    warmSlotThicknessM: 115,
    snowRate: 250,
    windShear: 1.25,
    cloudTint: '#6386a8',
    skyTop: '#1f3957',
    skyHorizon: '#8fb1cd',
    desc: 'High liquid water content cloud wall; severe rime accumulation on leading edges.',
  },
  {
    id: 'RIME-UP',
    name: 'ALPINE UPDRAFT RIME FRONT',
    severity: 1.62,
    lwc: 1.8,
    baseOatC: -21,
    warmLayerAltM: 310,
    warmSlotThicknessM: 140,
    snowRate: 280,
    windShear: 1.45,
    cloudTint: '#567391',
    skyTop: '#1c334d',
    skyHorizon: '#86a8c7',
    desc: 'Orographic icing wall along glacier peaks; rapid lift loss and canopy frost.',
  },
  {
    id: 'SEA-SNOW',
    name: 'FJORD SEA-SNOW SQUALL',
    severity: 1.08,
    lwc: 1.12,
    baseOatC: -9,
    warmLayerAltM: 270,
    warmSlotThicknessM: 155,
    snowRate: 215,
    windShear: 1.15,
    cloudTint: '#8eb0c9',
    skyTop: '#2b5176',
    skyHorizon: '#bdd5e6',
    desc: 'Coastal Arctic snow squall with low warm inversion slot over open water.',
  },
];

export const PAYLOADS = [
  { id: 'P0', name: 'LIGHT FERRY', massKg: 450, crates: 1, fuelExtraKg: 0, dragFactor: 1.00, jettisonable: false },
  { id: 'P1', name: 'CRYO MED-PODS', massKg: 1450, crates: 2, fuelExtraKg: 120, dragFactor: 1.04, jettisonable: true },
  { id: 'P2', name: 'FJORD RELIEF CRATES', massKg: 2450, crates: 4, fuelExtraKg: 220, dragFactor: 1.07, jettisonable: true },
  { id: 'P3', name: 'ARCTIC FUEL BLADDER', massKg: 3500, crates: 5, fuelExtraKg: 380, dragFactor: 1.10, jettisonable: true },
  { id: 'P4', name: 'HEAVY TURBINE RIG', massKg: 4600, crates: 6, fuelExtraKg: 460, dragFactor: 1.14, jettisonable: true },
];

export const WIND_REGIMES = [
  { id: 'W0', name: 'ARCTIC HIGH', speedKt: 12, crossBias: 0.25, gustAmp: 0.20, shearRoll: 0.05 },
  { id: 'W1', name: 'KATABATIC 28KT CROSS', speedKt: 28, crossBias: 0.82, gustAmp: 0.48, shearRoll: 0.14 },
  { id: 'W2', name: 'RIDGE DOWNDRAFT', speedKt: 34, crossBias: 0.55, gustAmp: 0.65, shearRoll: 0.22 },
  { id: 'W3', name: 'WHITEOUT SHEAR 42KT', speedKt: 42, crossBias: 0.92, gustAmp: 0.85, shearRoll: 0.30 },
];

export const TOTAL_SORTIES =
  AIRFRAMES.length * ICING_FRONTS.length * PAYLOADS.length * WIND_REGIMES.length;

export const AIRFIELDS = [
  {
    id: 'GLACIER',
    name: 'GLACIER PORT STRIP',
    icao: 'KBFR',
    runway: 'RWY 22',
    headingDeg: 220,
    x: 420,
    y: 92,
    z: 14200,
    length: 1080,
    width: 44,
    elevationM: 92,
    surface: 'Compacted Ice',
    papi: true,
  },
  {
    id: 'FJORD',
    name: 'FJORD REEF EMERGENCY',
    icao: 'KFJD',
    runway: 'RWY 09',
    headingDeg: 90,
    x: 2450,
    y: 42,
    z: 9800,
    length: 760,
    width: 34,
    elevationM: 42,
    surface: 'Gravel & Snow',
    papi: true,
  },
];

export function generateSortie(index1Based) {
  const idx = (((Math.floor(index1Based) - 1) % TOTAL_SORTIES) + TOTAL_SORTIES) % TOTAL_SORTIES;
  const afIdx = idx % AIRFRAMES.length;
  const windIdx = Math.floor(idx / AIRFRAMES.length) % WIND_REGIMES.length;
  const payIdx = Math.floor(idx / (AIRFRAMES.length * WIND_REGIMES.length)) % PAYLOADS.length;
  const frontIdx = Math.floor(idx / (AIRFRAMES.length * WIND_REGIMES.length * PAYLOADS.length)) % ICING_FRONTS.length;

  const airframe = AIRFRAMES[afIdx];
  const front = ICING_FRONTS[frontIdx];
  const payload = PAYLOADS[payIdx];
  const wind = WIND_REGIMES[windIdx];

  const seed = 20261221 + idx * 7919;
  const rng = mulberry32(seed);

  const baseMassKg = 3400 + airframe.maxThrustN * 0.048;
  const startFuelKg = Math.round(airframe.fuelCapacityKg * 0.72 + payload.fuelExtraKg * 0.4);
  const totalMassKg = Math.round(baseMassKg + payload.massKg + startFuelKg);

  const startHeadingDeg = Math.round(36 + rng() * 20);
  const startAltM = Math.round(620 + front.warmLayerAltM * 0.35 + rng() * 80);
  const startX = -260 + Math.round((rng() - 0.5) * 240);
  const startZ = 200;

  // 4 corridor weather & navigation gates leading through the icing front to Glacier Port RWY 22
  const corridorSpread = 120 + frontIdx * 65;
  const waypoints = [
    {
      id: 'WP1',
      label: 'ICING FRONT ENTRY',
      x: startX + 210 + Math.round((rng() - 0.5) * corridorSpread),
      y: front.warmLayerAltM + 170,
      z: 2250,
      radius: 280,
      inIcingZone: true,
    },
    {
      id: 'WP2',
      label: 'RIME RIDGE GATE',
      x: startX + 690 + Math.round((rng() - 0.5) * corridorSpread),
      y: front.warmLayerAltM + 110,
      z: 4950,
      radius: 300,
      inIcingZone: true,
    },
    {
      id: 'WP3',
      label: 'WARM SLOT CORRIDOR',
      x: 920 + Math.round((rng() - 0.5) * corridorSpread),
      y: front.warmLayerAltM - 35,
      z: 7950,
      radius: 340,
      inIcingZone: false,
    },
    {
      id: 'WP4',
      label: 'GLACIER FINAL FIX',
      x: 470,
      y: 270,
      z: 11250,
      radius: 360,
      inIcingZone: false,
    },
  ];

  const sortieNumber = String(idx + 1).padStart(4, '0');
  const sortieCode = `FH-${sortieNumber}`;

  return {
    index: idx + 1,
    total: TOTAL_SORTIES,
    code: sortieCode,
    seed,
    airframe,
    front,
    payload,
    wind,
    startX,
    startY: startAltM,
    startZ,
    startHeadingDeg,
    startFuelKg,
    baseMassKg,
    totalMassKg,
    warmLayerAltM: front.warmLayerAltM,
    warmLayerTopM: front.warmLayerAltM + front.warmSlotThicknessM,
    primaryField: AIRFIELDS[0],
    divertField: AIRFIELDS[1],
    waypoints,
  };
}

export function getGeneratorMatrixSummary() {
  return {
    totalSorties: TOTAL_SORTIES,
    airframes: AIRFRAMES.length,
    icingFronts: ICING_FRONTS.length,
    payloads: PAYLOADS.length,
    winds: WIND_REGIMES.length,
    formula: `${AIRFRAMES.length} Airframes × ${ICING_FRONTS.length} Icing Fronts × ${PAYLOADS.length} Payloads × ${WIND_REGIMES.length} Winds = ${TOTAL_SORTIES} Sorties`,
  };
}
