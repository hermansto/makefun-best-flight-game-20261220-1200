// Deterministic nocturnal archipelago terrain, 3 illuminated runways (Port Vespera RWY 09,
// Caldera Bay RWY 27, Beacon Reef Short Strip RWY 01), active Mount Vespera double-vein
// lava caldera, moving volcanic ash squall front, rotating lighthouse beam, ATC towers,
// nocturnal shipping, and high-contrast moonlit ocean for Vespera Nightwing v2.

import { clamp, createRng, lerp, smoothstep } from './math3d.js';

const ISLAND_SPECS = [
  {
    id: 'port-vespera',
    cx: -140,
    cz: -90,
    rx: 530,
    rz: 470,
    maxH: 64,
    seed: 101,
    flattenRect: { x0: -300, x1: 320, z0: -85, z1: 85, h: 6.6 },
    cityCount: 185,
    cityZone: { x0: -240, x1: 180, z0: -320, z1: -98, minY: 5 },
    atcTower: { x: -95, z: -112, h: 62 },
  },
  {
    id: 'harbor-isle',
    cx: 1020,
    cz: 820,
    rx: 410,
    rz: 355,
    maxH: 92,
    seed: 202,
    cityCount: 245,
    cityZone: { x0: 815, x1: 1230, z0: 660, z1: 1030, minY: 16 },
    atcTower: { x: 1045, z: 835, h: 88 },
  },
  {
    id: 'mount-vespera',
    cx: 1860,
    cz: 1820,
    rx: 970,
    rz: 930,
    maxH: 640,
    volcano: true,
    seed: 303,
    cityCount: 62,
    cityZone: { x0: 1240, x1: 1490, z0: 1175, z1: 1445, minY: 15 },
  },
  {
    id: 'beacon-reef',
    cx: 460,
    cz: 1240,
    rx: 195,
    rz: 210,
    maxH: 46,
    seed: 404,
    flattenRect: { x0: 410, x1: 510, z0: 1105, z1: 1375, h: 7.2 },
    cityCount: 24,
    cityZone: { x0: 545, x1: 620, z0: 1180, z1: 1320, minY: 8 },
  },
  {
    id: 'caldera-bay',
    cx: 3680,
    cz: 1140,
    rx: 850,
    rz: 545,
    maxH: 76,
    seed: 505,
    flattenRect: { x0: 3075, x1: 3770, z0: 1090, z1: 1270, h: 11.2 },
    cityCount: 210,
    cityZone: { x0: 3240, x1: 3730, z0: 815, z1: 1055, minY: 10 },
    atcTower: { x: 3395, z: 1062, h: 72 },
  },
  {
    id: 'outer-cay-east',
    cx: 2840,
    cz: 380,
    rx: 290,
    rz: 230,
    maxH: 98,
    seed: 606,
    cityCount: 32,
    cityZone: { x0: 2730, x1: 2950, z0: 325, z1: 455, minY: 12 },
  },
  {
    id: 'north-ridge',
    cx: 640,
    cz: 2380,
    rx: 490,
    rz: 370,
    maxH: 196,
    seed: 707,
    cityCount: 0,
  },
];

export const RUNWAYS = [
  {
    id: 'RWY-09',
    name: 'PORT VESPERA',
    number: '09',
    x0: -210,
    z0: 0,
    x1: 210,
    z1: 0,
    width: 42,
    elevation: 6.6,
    yaw: Math.PI * 0.5,
    approachDir: { x: -1, z: 0 },
    departureEnd: { x: 210, y: 6.6, z: 0 },
    thresholdEnd: { x: -210, y: 6.6, z: 0 },
    lengthM: 420,
  },
  {
    id: 'RWY-27',
    name: 'CALDERA BAY',
    number: '27',
    x0: 3620,
    z0: 1180,
    x1: 3140,
    z1: 1180,
    width: 48,
    elevation: 11.2,
    yaw: -Math.PI * 0.5,
    approachDir: { x: -1, z: 0 },
    departureEnd: { x: 3140, y: 11.2, z: 1180 },
    thresholdEnd: { x: 3620, y: 11.2, z: 1180 },
    lengthM: 480,
  },
  {
    id: 'RWY-01',
    name: 'BEACON REEF STRIP',
    number: '01',
    x0: 460,
    z0: 1380,
    x1: 460,
    z1: 1110,
    width: 30,
    elevation: 7.2,
    yaw: Math.PI,
    approachDir: { x: 0, z: 1 },
    departureEnd: { x: 460, y: 7.2, z: 1110 },
    thresholdEnd: { x: 460, y: 7.2, z: 1380 },
    lengthM: 270,
  },
];

function computeIslandHeight(spec, x, z) {
  const dx = (x - spec.cx) / spec.rx;
  const dz = (x - spec.cz) / spec.rz;
  const r = Math.hypot(dx, dz);
  if (r >= 1.06) return 0;
  const ang = Math.atan2(dz, dx);
  const coastWarp = 0.11 * Math.sin(ang * 3 + spec.seed) + 0.06 * Math.cos(ang * 5 - spec.seed * 0.7);
  const rn = clamp(r / (1 + coastWarp), 0, 1.06);
  if (rn >= 1.0) return 0;

  let h = 0;
  if (spec.volcano) {
    const cone = Math.pow(1 - rn, 1.5) * spec.maxH;
    const crater = smoothstep(0.15, 0.0, rn) * 124;
    const ridges = (Math.sin(ang * 4 + rn * 6) * 22 + Math.cos(ang * 7 - rn * 4) * 12) * (1 - rn) * rn * 4;
    h = Math.max(0, cone - crater + ridges);
  } else {
    const dome = Math.pow(1 - rn, 1.7) * spec.maxH;
    const hills =
      (Math.sin(x * 0.011 + spec.seed) * 0.5 + Math.cos(z * 0.013 - spec.seed) * 0.5) *
      spec.maxH *
      0.18 *
      (1 - rn) *
      smoothstep(0.02, 0.25, 1 - rn);
    h = Math.max(0, dome + hills);
  }

  if (spec.flattenRect) {
    const fr = spec.flattenRect;
    const inX = smoothstep(fr.x0 - 55, fr.x0, x) * smoothstep(fr.x1 + 55, fr.x1, x);
    const inZ = smoothstep(fr.z0 - 45, fr.z0, z) * smoothstep(fr.z1 + 45, fr.z1, z);
    h = lerp(h, fr.h, inX * inZ);
  }
  return h;
}

export function sampleTerrainHeight(world, x, z) {
  let maxH = 0;
  for (const spec of world.specs) {
    const dx = (x - spec.cx) / spec.rx;
    const dz = (x - spec.cz) / spec.rz;
    if (dx * dx + dz * dz > 1.28) continue;
    const h = computeIslandHeight(spec, x, z);
    if (h > maxH) maxH = h;
  }
  return maxH;
}

function terrainColorAt(spec, x, z, avgH, isVolcano) {
  if (avgH < 2.4) return [28, 72, 114]; // bright moonlit coastal shallows
  if (isVolcano) {
    const distCrater = Math.hypot(x - spec.cx, z - spec.cz);
    if (distCrater < 145 && avgH > 360) {
      const glow = clamp(1 - (distCrater - 35) / 125, 0, 1);
      return [
        Math.round(195 + glow * 60),
        Math.round(74 + glow * 105),
        Math.round(34 + glow * 42),
      ];
    }
    if (distCrater < 310 && avgH > 165) {
      const ember = clamp((310 - distCrater) / 200, 0, 1);
      return [
        Math.round(64 + ember * 86),
        Math.round(54 + ember * 28),
        Math.round(78 - ember * 14),
      ];
    }
    if (avgH > 240) return [56, 62, 94];
    return [38, 58, 86];
  }
  if (avgH > 76) return [66, 108, 146];
  if (avgH > 26) return [46, 88, 118];
  return [40, 80, 108];
}

export function buildArchipelagoWorld(seed = 20261221) {
  const rng = createRng(seed);
  const islands = [];
  const quads = [];
  const buildings = [];
  const cityLights = [];
  const lavaFlows = [];
  const smokePlumes = [];
  const atcTowers = [];

  for (const spec of ISLAND_SPECS) {
    const cells = spec.volcano ? 20 : 13;
    const stepX = (spec.rx * 2) / cells;
    const stepZ = (spec.rz * 2) / cells;
    const grid = [];
    for (let iz = 0; iz <= cells; iz++) {
      const row = [];
      const wz = spec.cz - spec.rz + iz * stepZ;
      for (let ix = 0; ix <= cells; ix++) {
        const wx = spec.cx - spec.rx + ix * stepX;
        const wy = computeIslandHeight(spec, wx, wz);
        row.push({ x: wx, y: wy, z: wz });
      }
      grid.push(row);
    }
    islands.push({ spec, grid });

    if (spec.atcTower) {
      const ay = Math.max(5, computeIslandHeight(spec, spec.atcTower.x, spec.atcTower.z));
      atcTowers.push({ ...spec.atcTower, y: ay });
    }

    for (let iz = 0; iz < cells; iz++) {
      for (let ix = 0; ix < cells; ix++) {
        const p00 = grid[iz][ix];
        const p10 = grid[iz][ix + 1];
        const p11 = grid[iz + 1][ix + 1];
        const p01 = grid[iz + 1][ix];
        const avgH = (p00.y + p10.y + p11.y + p01.y) * 0.25;
        if (avgH < 0.4) continue;

        const ux = p10.x - p00.x, uy = p10.y - p00.y, uz = p10.z - p00.z;
        const vx = p01.x - p00.x, vy = p01.y - p00.y, vz = p01.z - p00.z;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nlen = Math.hypot(nx, ny, nz) || 1;
        nx /= nlen; ny /= nlen; nz /= nlen;

        const moonDot = Math.max(0, nx * 0.62 + ny * 0.42 + nz * 0.66);
        const baseCol = terrainColorAt(spec, (p00.x + p11.x) * 0.5, (p00.z + p11.z) * 0.5, avgH, !!spec.volcano);
        const shade = 0.66 + moonDot * 0.72;
        const r = clamp(Math.round(baseCol[0] * shade), 16, 255);
        const g = clamp(Math.round(baseCol[1] * shade), 22, 255);
        const b = clamp(Math.round(baseCol[2] * shade + moonDot * 22), 34, 255);

        quads.push({
          pts: [p00, p10, p11, p01],
          cx: (p00.x + p11.x) * 0.5,
          cy: avgH,
          cz: (p00.z + p11.z) * 0.5,
          avgH,
          volcano: !!spec.volcano,
          color: `rgb(${r},${g},${b})`,
          stroke: avgH < 3.0 ? 'rgba(130, 224, 255, 0.34)' : 'rgba(14, 28, 48, 0.14)',
        });
      }
    }

    if (spec.cityCount && spec.cityZone) {
      const cz = spec.cityZone;
      const palette = ['#ffd275', '#ffab42', '#fff2c6', '#7ee8ff', '#ff7847', '#5ef2ff'];
      for (let i = 0; i < spec.cityCount; i++) {
        const bx = lerp(cz.x0, cz.x1, rng());
        const bz = lerp(cz.z0, cz.z1, rng());
        const by = computeIslandHeight(spec, bx, bz);
        if (by < 3) continue;
        const bw = 11 + rng() * 18;
        const bd = 11 + rng() * 18;
        const bh = 16 + Math.pow(rng(), 1.55) * 68;
        const accent = palette[Math.floor(rng() * palette.length)];
        buildings.push({ x: bx, y: by, z: bz, w: bw, d: bd, h: bh, accent, isTower: bh > 54 });
        if (i % 2 === 0) {
          cityLights.push({
            x: bx + (rng() - 0.5) * 24,
            y: by + 3,
            z: bz + (rng() - 0.5) * 24,
            color: accent,
            size: 2.6 + rng() * 2.4,
          });
        }
      }
    }
  }

  // Five bright lava rivers radiating down Mount Vespera slopes
  const volc = ISLAND_SPECS.find((s) => s.volcano);
  if (volc) {
    const summitY = computeIslandHeight(volc, volc.cx, volc.cz + 120);
    const flows = [
      { ang: -2.35, len: 440 },
      { ang: -1.72, len: 420 },
      { ang: -1.08, len: 360 },
      { ang: -0.45, len: 330 },
      { ang: 2.45, len: 340 },
    ];
    for (const fl of flows) {
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        const rad = lerp(44, fl.len, t);
        const wobble = Math.sin(t * 8.2 + fl.ang * 2.1) * 26 * t;
        const lx = volc.cx + Math.cos(fl.ang) * rad - Math.sin(fl.ang) * wobble;
        const lz = volc.cz + Math.sin(fl.ang) * rad + Math.cos(fl.ang) * wobble;
        const ly = computeIslandHeight(volc, lx, lz) + 4.0;
        pts.push({ x: lx, y: Math.max(ly, 5), z: lz });
      }
      lavaFlows.push(pts);
    }
    for (let i = 0; i < 20; i++) {
      smokePlumes.push({
        x: volc.cx + (rng() - 0.5) * 80,
        z: volc.cz + (rng() - 0.5) * 80,
        baseY: summitY + 14 + i * 26,
        radius: 46 + i * 12,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  const beaconH = Math.max(6, computeIslandHeight(ISLAND_SPECS[3], 540, 1265));
  const lighthouse = { x: 540, y: beaconH, z: 1265, towerHeight: 125 };

  const piers = [
    { x0: 915, z0: 545, x1: 915, z1: 305, y: 4.5 },
    { x0: 1075, z0: 535, x1: 1075, z1: 330, y: 4.5 },
    { x0: 1180, z0: 1085, x1: 1180, z1: 1365, y: 7.5 },
    { x0: 3480, z0: 1080, x1: 3480, z1: 880, y: 7.5 },
    { x0: 3620, z0: 1080, x1: 3620, z1: 880, y: 7.5 },
  ];

  const ships = [
    { x: 430, y: 2, z: 430, len: 78, w: 17, yaw: 0.42, speed: 2.2 },
    { x: 1175, y: 2, z: 220, len: 88, w: 19, yaw: -0.55, speed: 1.9 },
    { x: 2240, y: 2, z: 1315, len: 82, w: 18, yaw: 2.2, speed: 2.5 },
    { x: 2890, y: 2, z: 940, len: 74, w: 16, yaw: -1.1, speed: 2.1 },
  ];

  // Dynamic volcanic ash squall front hovering near Mount Vespera
  const ashFront = {
    cx: 2120,
    cz: 1680,
    radius: 430,
    height: 520,
  };

  const stars = [];
  const starRng = createRng(seed + 999);
  for (let i = 0; i < 360; i++) {
    const az = starRng() * Math.PI * 2;
    const el = 0.05 + Math.pow(starRng(), 0.74) * 1.15;
    const tint = starRng();
    stars.push({
      dx: Math.sin(az) * Math.cos(el),
      dy: Math.sin(el),
      dz: Math.cos(az) * Math.cos(el),
      mag: 0.95 + starRng() * 2.2,
      alpha: 0.38 + starRng() * 0.62,
      color: tint < 0.62 ? '#f0f8ff' : tint < 0.86 ? '#9fd6ff' : '#ffd9a0',
      twinkle: starRng() * Math.PI * 2,
    });
  }

  const moonDir = { dx: 0.65, dy: 0.35, dz: 0.67 };

  return {
    specs: ISLAND_SPECS,
    islands,
    quads,
    buildings,
    cityLights,
    lavaFlows,
    smokePlumes,
    atcTowers,
    lighthouse,
    piers,
    ships,
    ashFront,
    stars,
    moonDir,
    runways: RUNWAYS,
  };
}
