// Deterministic nocturnal archipelago terrain, harbor cities, active Mount Vespera caldera,
// lighthouse, cargo ships, and illuminated runways (Port Vespera RWY 09 & Caldera Bay RWY 27).

import { clamp, createRng, lerp, smoothstep } from './math3d.js';

// Island definitions: each generates a grid of 3D terrain quads + illuminated harbor buildings.
const ISLAND_SPECS = [
  {
    id: 'port-vespera',
    cx: -140,
    cz: -90,
    rx: 520,
    rz: 460,
    maxH: 58,
    seed: 101,
    flattenRect: { x0: -290, x1: 310, z0: -85, z1: 85, h: 4.0 },
    cityCount: 165,
    cityZone: { x0: -230, x1: 170, z0: -310, z1: -98, minY: 5 },
  },
  {
    id: 'harbor-isle',
    cx: 1020,
    cz: 820,
    rx: 390,
    rz: 340,
    maxH: 84,
    seed: 202,
    cityCount: 210,
    cityZone: { x0: 830, x1: 1210, z0: 670, z1: 1020, minY: 16 },
  },
  {
    id: 'mount-vespera',
    cx: 1860,
    cz: 1820,
    rx: 960,
    rz: 920,
    maxH: 620,
    volcano: true,
    seed: 303,
    cityCount: 52,
    cityZone: { x0: 1250, x1: 1480, z0: 1180, z1: 1440, minY: 15 },
  },
  {
    id: 'beacon-reef',
    cx: 460,
    cz: 1240,
    rx: 190,
    rz: 170,
    maxH: 44,
    seed: 404,
    cityCount: 18,
    cityZone: { x0: 400, x1: 520, z0: 1180, z1: 1300, minY: 10 },
  },
  {
    id: 'caldera-bay',
    cx: 3680,
    cz: 1140,
    rx: 840,
    rz: 540,
    maxH: 72,
    seed: 505,
    flattenRect: { x0: 3080, x1: 3760, z0: 1090, z1: 1270, h: 8.2 },
    cityCount: 185,
    cityZone: { x0: 3260, x1: 3720, z0: 820, z1: 1055, minY: 10 },
  },
  {
    id: 'outer-cay-east',
    cx: 2840,
    cz: 380,
    rx: 280,
    rz: 220,
    maxH: 92,
    seed: 606,
    cityCount: 24,
    cityZone: { x0: 2740, x1: 2940, z0: 330, z1: 450, minY: 12 },
  },
  {
    id: 'north-ridge',
    cx: 640,
    cz: 2380,
    rx: 480,
    rz: 360,
    maxH: 190,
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
    width: 40,
    elevation: 6.6,
    yaw: Math.PI * 0.5, // +X east
    approachDir: { x: -1, z: 0 },
    departureEnd: { x: 210, y: 6.6, z: 0 },
    thresholdEnd: { x: -210, y: 6.6, z: 0 },
  },
  {
    id: 'RWY-27',
    name: 'CALDERA BAY',
    number: '27',
    x0: 3620,
    z0: 1180,
    x1: 3140,
    z1: 1180,
    width: 46,
    elevation: 11.2,
    yaw: -Math.PI * 0.5, // -X west
    approachDir: { x: -1, z: 0 },
    departureEnd: { x: 3140, y: 11.2, z: 1180 },
    thresholdEnd: { x: 3620, y: 11.2, z: 1180 },
  },
];

function computeIslandHeight(spec, x, z) {
  const dx = (x - spec.cx) / spec.rx;
  const dz = (z - spec.cz) / spec.rz;
  const r = Math.hypot(dx, dz);
  if (r >= 1.05) return 0;

  // Organic coastline perturbation
  const ang = Math.atan2(dz, dx);
  const coastWarp = 0.11 * Math.sin(ang * 3 + spec.seed) + 0.06 * Math.cos(ang * 5 - spec.seed * 0.7);
  const rn = clamp(r / (1 + coastWarp), 0, 1.05);
  if (rn >= 1.0) return 0;

  let h = 0;
  if (spec.volcano) {
    // Volcanic cone with crater depression at top
    const cone = Math.pow(1 - rn, 1.55) * spec.maxH;
    const crater = smoothstep(0.14, 0.0, rn) * 115;
    const ridges = (Math.sin(ang * 4 + rn * 6) * 18 + Math.cos(ang * 7 - rn * 4) * 10) * (1 - rn) * rn * 4;
    h = Math.max(0, cone - crater + ridges);
  } else {
    const dome = Math.pow(1 - rn, 1.75) * spec.maxH;
    const hills =
      (Math.sin(x * 0.011 + spec.seed) * 0.5 + Math.cos(z * 0.013 - spec.seed) * 0.5) *
      spec.maxH *
      0.16 *
      (1 - rn) *
      smoothstep(0.02, 0.25, 1 - rn);
    h = Math.max(0, dome + hills);
  }

  if (spec.flattenRect) {
    const fr = spec.flattenRect;
    const inX = smoothstep(fr.x0 - 55, fr.x0, x) * smoothstep(fr.x1 + 55, fr.x1, x);
    const inZ = smoothstep(fr.z0 - 45, fr.z0, z) * smoothstep(fr.z1 + 45, fr.z1, z);
    const blend = inX * inZ;
    h = lerp(h, fr.h, blend);
  }
  return h;
}

export function sampleTerrainHeight(world, x, z) {
  let maxH = 0;
  for (const spec of world.specs) {
    const dx = (x - spec.cx) / spec.rx;
    const dz = (z - spec.cz) / spec.rz;
    if (dx * dx + dz * dz > 1.25) continue;
    const h = computeIslandHeight(spec, x, z);
    if (h > maxH) maxH = h;
  }
  return maxH;
}

function terrainColorAt(spec, x, z, avgH, isVolcano) {
  if (avgH < 2.2) return [18, 44, 74]; // shallow moonlit surf
  if (isVolcano) {
    const distCrater = Math.hypot(x - spec.cx, z - spec.cz);
    if (distCrater < 125 && avgH > 390) {
      // Active glowing caldera rim & inner lava glow
      const glow = clamp(1 - (distCrater - 35) / 110, 0, 1);
      return [
        Math.round(175 + glow * 80),
        Math.round(66 + glow * 105),
        Math.round(38 + glow * 38),
      ];
    }
    if (distCrater < 270 && avgH > 180) {
      // Warm reflected ember light on basalt slopes
      const ember = clamp((270 - distCrater) / 180, 0, 1);
      return [
        Math.round(48 + ember * 68),
        Math.round(44 + ember * 22),
        Math.round(68 - ember * 12),
      ];
    }
    if (avgH > 260) return [42, 46, 70]; // volcanic basalt ridge
    return [28, 44, 62]; // lower volcanic foothills
  }

  if (avgH > 72) return [52, 82, 108]; // moonlit highland slate-pine
  if (avgH > 24) return [34, 68, 88]; // nocturnal island hills
  return [30, 62, 84]; // coastal flat
}

export function buildArchipelagoWorld(seed = 20261220) {
  const rng = createRng(seed);
  const islands = [];
  const quads = [];
  const buildings = [];
  const cityLights = [];
  const lavaFlows = [];
  const smokePlumes = [];

  for (const spec of ISLAND_SPECS) {
    const cells = spec.volcano ? 18 : 12;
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
    for (let iz = 0; iz < cells; iz++) {
      for (let ix = 0; ix < cells; ix++) {
        const p00 = grid[iz][ix];
        const p10 = grid[iz][ix + 1];
        const p11 = grid[iz + 1][ix + 1];
        const p01 = grid[iz + 1][ix];
        const avgH = (p00.y + p10.y + p11.y + p01.y) * 0.25;
        if (avgH < 0.4) continue;

        // Compute face normal for moonlight shading
        const ux = p10.x - p00.x, uy = p10.y - p00.y, uz = p10.z - p00.z;
        const vx = p01.x - p00.x, vy = p01.y - p00.y, vz = p01.z - p00.z;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nlen = Math.hypot(nx, ny, nz) || 1;
        nx /= nlen; ny /= nlen; nz /= nlen;

        // Moon shines from ENE horizon direction (0.62, 0.42, 0.66)
        const moonDot = Math.max(0, nx * 0.62 + ny * 0.42 + nz * 0.66);
        const baseCol = terrainColorAt(spec, (p00.x + p11.x) * 0.5, (p00.z + p11.z) * 0.5, avgH, !!spec.volcano);
        const shade = 0.62 + moonDot * 0.68;
        const r = clamp(Math.round(baseCol[0] * shade), 10, 255);
        const g = clamp(Math.round(baseCol[1] * shade), 14, 255);
        const b = clamp(Math.round(baseCol[2] * shade + moonDot * 18), 22, 255);

        quads.push({
          pts: [p00, p10, p11, p01],
          cx: (p00.x + p11.x) * 0.5,
          cy: avgH,
          cz: (p00.z + p11.z) * 0.5,
          avgH,
          volcano: !!spec.volcano,
          color: `rgb(${r},${g},${b})`,
          stroke: avgH < 3.0 ? 'rgba(125, 205, 255, 0.22)' : 'rgba(12, 24, 42, 0.14)',
        });
      }
    }

    // Build harbor city blocks & warm illuminated windows
    if (spec.cityCount && spec.cityZone) {
      const cz = spec.cityZone;
      const palette = ['#ffd275', '#ffab42', '#fff0c2', '#8be8ff', '#ff9638'];
      for (let i = 0; i < spec.cityCount; i++) {
        const bx = lerp(cz.x0, cz.x1, rng());
        const bz = lerp(cz.z0, cz.z1, rng());
        const by = computeIslandHeight(spec, bx, bz);
        if (by < 3) continue;
        const bw = 10 + rng() * 18;
        const bd = 10 + rng() * 18;
        const bh = 14 + Math.pow(rng(), 1.6) * 58;
        const accent = palette[Math.floor(rng() * palette.length)];
        buildings.push({ x: bx, y: by, z: bz, w: bw, d: bd, h: bh, accent, isTower: bh > 52 });
        // Street / pier lights around building
        if (i % 2 === 0) {
          cityLights.push({ x: bx + (rng() - 0.5) * 24, y: by + 3, z: bz + (rng() - 0.5) * 24, color: accent, size: 2.4 + rng() * 2.2 });
        }
      }
    }
  }

  // Volcano glowing lava veins & rising ember smoke above Mount Vespera
  const volc = ISLAND_SPECS.find((s) => s.volcano);
  if (volc) {
    const summitY = computeIslandHeight(volc, volc.cx, volc.cz + 120);
    const flows = [
      { ang: -2.35, len: 390 },
      { ang: -1.72, len: 340 },
      { ang: -0.95, len: 290 },
      { ang: 2.45, len: 310 },
    ];
    for (const fl of flows) {
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const rad = lerp(48, fl.len, t);
        const wobble = Math.sin(t * 7.5 + fl.ang * 2) * 22 * t;
        const lx = volc.cx + Math.cos(fl.ang) * rad - Math.sin(fl.ang) * wobble;
        const lz = volc.cz + Math.sin(fl.ang) * rad + Math.cos(fl.ang) * wobble;
        const ly = computeIslandHeight(volc, lx, lz) + 3.5;
        pts.push({ x: lx, y: Math.max(ly, 4), z: lz });
      }
      lavaFlows.push(pts);
    }
    for (let i = 0; i < 16; i++) {
      smokePlumes.push({
        x: volc.cx + (rng() - 0.5) * 65,
        z: volc.cz + (rng() - 0.5) * 65,
        baseY: summitY + 10 + i * 24,
        radius: 42 + i * 11,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  // Lighthouse on Beacon Reef (prominent navigational landmark)
  const beaconH = computeIslandHeight(ISLAND_SPECS[3], 460, 1240);
  const lighthouse = {
    x: 460,
    y: beaconH,
    z: 1240,
    towerHeight: 115,
  };

  // Pier / breakwater jetties into moonlit water for unmistakable harbor silhouettes
  const piers = [
    { x0: 920, z0: 540, x1: 920, z1: 320, y: 4.5 },
    { x0: 1070, z0: 535, x1: 1070, z1: 340, y: 4.5 },
    { x0: 1180, z0: 1085, x1: 1180, z1: 1350, y: 7.5 },
    { x0: 3500, z0: 1080, x1: 3500, z1: 890, y: 7.5 },
    { x0: 3620, z0: 1080, x1: 3620, z1: 890, y: 7.5 },
  ];

  // Nocturnal cargo ships with deck lights
  const ships = [
    { x: 420, y: 2, z: 420, len: 72, w: 16, yaw: 0.42 },
    { x: 1160, y: 2, z: 210, len: 84, w: 18, yaw: -0.55 },
    { x: 2240, y: 2, z: 1320, len: 78, w: 17, yaw: 2.2 },
  ];

  // Deterministic starfield in celestial sphere
  const stars = [];
  const starRng = createRng(seed + 999);
  for (let i = 0; i < 320; i++) {
    const az = starRng() * Math.PI * 2;
    const el = 0.05 + Math.pow(starRng(), 0.75) * 1.15;
    const tint = starRng();
    stars.push({
      dx: Math.sin(az) * Math.cos(el),
      dy: Math.sin(el),
      dz: Math.cos(az) * Math.cos(el),
      mag: 0.9 + starRng() * 2.1,
      alpha: 0.35 + starRng() * 0.65,
      color: tint < 0.65 ? '#eef6ff' : tint < 0.88 ? '#a6d4ff' : '#ffe0b0',
      twinkle: starRng() * Math.PI * 2,
    });
  }

  // Moon direction: visible over the ENE archipelago & dramatic on approach
  const moonDir = { dx: 0.66, dy: 0.34, dz: 0.67 };

  return {
    specs: ISLAND_SPECS,
    islands,
    quads,
    buildings,
    cityLights,
    lavaFlows,
    smokePlumes,
    lighthouse,
    piers,
    ships,
    stars,
    moonDir,
    runways: RUNWAYS,
  };
}
