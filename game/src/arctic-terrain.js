// Procedural 3D Arctic fjord, glacial peaks, warm inversion ribbons, storm fronts,
// lighted icy runways, and snow/ice-crystal particle streaks for FROSTHAUL.

import { clamp, lerp, mulberry32, worldToLocal, projectPoint } from './math3d.js';

export function createArcticWorld(sortie) {
  const rng = mulberry32(sortie.seed ^ 0x51a7f309);
  const peaks = [];
  const clouds = [];
  const snowSeeds = [];

  // Flanking jagged glacier mountain ridges along the Arctic fjord corridor
  for (let i = 0; i < 68; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = 1100 + i * 195 + rng() * 220;
    // Keep primary corridor around Glacier Port (x=420, z=14200) and Fjord Reef (x=2450, z=9800) clear!
    const nearGlacier = Math.abs(z - 14200) < 1500;
    const nearFjord = Math.abs(z - 9800) < 1200;
    let x = side < 0
      ? -720 - rng() * 2100
      : (nearFjord ? 3100 + rng() * 1500 : 1550 + rng() * 2300);
    if (nearGlacier && side < 0) x = -1650 - rng() * 1400;
    if (nearGlacier && side > 0) x = 2150 + rng() * 1600;

    const radius = 380 + rng() * 540;
    const height = 220 + rng() * 560 + (sortie.front.id === 'RIME-UP' ? 140 : 0);
    peaks.push({
      x,
      z,
      baseY: 10 + rng() * 28,
      height,
      radius,
      snowLine: 0.42 + rng() * 0.22,
    });
  }

  // Dramatic background alpine glacier spires for unmistakable Arctic silhouette
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    peaks.push({
      x: 600 + Math.sin(ang) * (2800 + rng() * 1900),
      z: 8500 + Math.cos(ang) * (4500 + rng() * 2800),
      baseY: 0,
      height: 480 + rng() * 720,
      radius: 520 + rng() * 620,
      snowLine: 0.36,
    });
  }

  // Volumetric storm & icing front cloud walls (especially dense across WP1-WP2)
  for (let i = 0; i < 52; i++) {
    const inCoreBand = i < 34;
    const z = inCoreBand ? 1400 + rng() * 6200 : 2400 + rng() * 11800;
    const x = -1100 + rng() * 2900;
    const altBase = inCoreBand
      ? sortie.warmLayerTopM - 60 + rng() * 620
      : 380 + rng() * 900;
    clouds.push({
      x,
      y: altBase,
      z,
      rx: 320 + rng() * 480,
      ry: 90 + rng() * 150,
      rz: 320 + rng() * 460,
      opacity: inCoreBand ? 0.42 + rng() * 0.34 : 0.24 + rng() * 0.22,
      isIcingWall: inCoreBand,
    });
  }

  // Deterministic snow & ice-crystal streak particles
  for (let i = 0; i < sortie.front.snowRate; i++) {
    snowSeeds.push({
      x: (rng() - 0.5) * 170,
      y: (rng() - 0.5) * 110,
      z: 10 + rng() * 165,
      speed: 0.7 + rng() * 0.9,
      size: 1.1 + rng() * 2.2,
      crystal: rng() > 0.68,
    });
  }

  return { peaks, clouds, snowSeeds };
}

export function sampleTerrainHeight(world, x, z) {
  // Frozen Arctic fjord water floor at y=0, snow-draped shores and ridges at y=24..120
  const sinFjord = Math.sin(z * 0.00072) * 420;
  const dx = Math.abs(x - (450 + sinFjord));
  if (dx < 680) {
    // Frozen fjord channel (except runway pads)
    for (const f of [0, 1]) {
      const fx = f === 0 ? 420 : 2450;
      const fz = f === 0 ? 14200 : 9800;
      if (Math.hypot(x - fx, z - fz) < 820) return f === 0 ? 92 : 42;
    }
    return 2;
  }
  const ridge = Math.sin(x * 0.0014 + z * 0.0009) * Math.cos(z * 0.0011);
  return Math.max(18, 34 + ridge * 26);
}

function drawSkyAndThermalBands(ctx, w, h, state) {
  const s = state.sortie;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, s.front.skyTop);
  grad.addColorStop(0.48, s.front.cloudTint);
  grad.addColorStop(0.76, s.front.skyHorizon);
  grad.addColorStop(1, '#c5d9ea');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Cold Arctic sun disc diffused through ice haze
  const sunX = w * 0.72;
  const sunY = h * 0.20;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  sunGlow.addColorStop(0, 'rgba(255, 250, 235, 0.92)');
  sunGlow.addColorStop(0.28, 'rgba(215, 236, 252, 0.42)');
  sunGlow.addColorStop(1, 'rgba(180, 214, 240, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Thermal inversion ribbon (amber-gold warm OAT slot clearly visible below freezing layer)
  const relAlt = state.y - s.warmLayerAltM;
  const bandY = clamp(h * 0.56 + relAlt * 0.48, h * 0.22, h * 0.84);
  const ribbon = ctx.createLinearGradient(0, bandY - 58, 0, bandY + 58);
  ribbon.addColorStop(0, 'rgba(255, 182, 73, 0)');
  ribbon.addColorStop(0.45, 'rgba(255, 198, 96, 0.22)');
  ribbon.addColorStop(0.55, 'rgba(255, 214, 128, 0.16)');
  ribbon.addColorStop(1, 'rgba(255, 182, 73, 0)');
  ctx.fillStyle = ribbon;
  ctx.fillRect(0, bandY - 58, w, 116);
}

function drawFrozenFjordGrid(ctx, cam, focal, cx, cy, w, h, state) {
  // Horizon plane: frozen sea-ice fjord sheet with pressure cracks and snow pack
  const horizonY = clamp(
    cy + Math.tan(state.pitch) * focal * 0.95,
    h * 0.22,
    h * 0.88,
  );

  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  seaGrad.addColorStop(0, '#a5c2d8');
  seaGrad.addColorStop(0.32, '#729ab8');
  seaGrad.addColorStop(0.75, '#b8d0e2');
  seaGrad.addColorStop(1, '#d8e7f2');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Perspective sea-ice & snow-field grid lines
  const stepZ = 650;
  const startZ = Math.floor((state.z - 300) / stepZ) * stepZ;
  ctx.lineWidth = 1;

  for (let dz = 0; dz <= 16000; dz += stepZ) {
    const wz = startZ + dz;
    if (wz < state.z + 180) continue;
    const p1 = projectPoint(worldToLocal({ x: state.x - 6500, y: 0, z: wz }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const p2 = projectPoint(worldToLocal({ x: state.x + 6500, y: 0, z: wz }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!p1 || !p2) continue;
    const alpha = clamp(0.28 * (1 - dz / 16000), 0.04, 0.25);
    ctx.strokeStyle = `rgba(32, 64, 94, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  for (let dx = -4800; dx <= 4800; dx += 800) {
    const wx = Math.round(state.x / 800) * 800 + dx;
    const pNear = projectPoint(worldToLocal({ x: wx, y: 0, z: state.z + 320 }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const pFar = projectPoint(worldToLocal({ x: wx, y: 0, z: state.z + 16500 }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!pNear || !pFar) continue;
    ctx.strokeStyle = 'rgba(34, 68, 98, 0.14)';
    ctx.beginPath();
    ctx.moveTo(pNear.x, pNear.y);
    ctx.lineTo(pFar.x, pFar.y);
    ctx.stroke();
  }
}

function drawMountains(ctx, world, cam, focal, cx, cy) {
  const projected = [];
  for (const pk of world.peaks) {
    const c = worldToLocal({ x: pk.x, y: pk.baseY + pk.height * 0.45, z: pk.z }, cam.pos, cam.pitch, cam.yaw, cam.roll);
    if (c.z < 180 || c.z > 21000) continue;
    projected.push({ pk, z: c.z });
  }
  projected.sort((a, b) => b.z - a.z);

  for (const item of projected) {
    const pk = item.pk;
    const topPt = projectPoint(worldToLocal({ x: pk.x, y: pk.baseY + pk.height, z: pk.z }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const lBase = projectPoint(worldToLocal({ x: pk.x - pk.radius, y: pk.baseY, z: pk.z }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const rBase = projectPoint(worldToLocal({ x: pk.x + pk.radius, y: pk.baseY, z: pk.z }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const midL = projectPoint(worldToLocal({ x: pk.x - pk.radius * 0.45, y: pk.baseY + pk.height * 0.54, z: pk.z + pk.radius * 0.12 }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const midR = projectPoint(worldToLocal({ x: pk.x + pk.radius * 0.45, y: pk.baseY + pk.height * 0.52, z: pk.z - pk.radius * 0.10 }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!topPt || !lBase || !rBase || !midL || !midR) continue;

    const fog = clamp((item.z - 3200) / 14500, 0, 0.76);

    // Shadowed glacial rock face (left)
    ctx.fillStyle = `rgba(42, 66, 92, ${(0.92 - fog * 0.65).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(lBase.x, lBase.y);
    ctx.lineTo(midL.x, midL.y);
    ctx.closePath();
    ctx.fill();

    // Lit snow ridge face (right)
    ctx.fillStyle = `rgba(220, 236, 248, ${(0.95 - fog * 0.55).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(midL.x, midL.y);
    ctx.lineTo(midR.x, midR.y);
    ctx.lineTo(rBase.x, rBase.y);
    ctx.closePath();
    ctx.fill();

    // Glacial peak snow cap highlight
    const capL = { x: lerp(topPt.x, midL.x, 0.55), y: lerp(topPt.y, midL.y, 0.55) };
    const capR = { x: lerp(topPt.x, midR.x, 0.58), y: lerp(topPt.y, midR.y, 0.58) };
    ctx.fillStyle = `rgba(244, 251, 255, ${(0.96 - fog * 0.45).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(capL.x, capL.y);
    ctx.lineTo(capR.x, capR.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCloudWalls(ctx, world, cam, focal, cx, cy) {
  const projected = [];
  for (const cl of world.clouds) {
    const c = worldToLocal({ x: cl.x, y: cl.y, z: cl.z }, cam.pos, cam.pitch, cam.yaw, cam.roll);
    if (c.z < 220 || c.z > 16500) continue;
    projected.push({ cl, z: c.z });
  }
  projected.sort((a, b) => b.z - a.z);

  for (const item of projected) {
    const cl = item.cl;
    const pt = projectPoint(worldToLocal({ x: cl.x, y: cl.y, z: cl.z }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!pt) continue;
    const rX = clamp((cl.rx * pt.s), 30, 460);
    const rY = clamp((cl.ry * pt.s), 18, 220);
    if (pt.x + rX < 0 || pt.x - rX > wSafe(ctx) || pt.y + rY < 0 || pt.y - rY > hSafe(ctx)) continue;

    const grad = ctx.createRadialGradient(pt.x, pt.y, rX * 0.08, pt.x, pt.y, rX);
    if (cl.isIcingWall) {
      grad.addColorStop(0, `rgba(214, 232, 246, ${cl.opacity.toFixed(3)})`);
      grad.addColorStop(0.58, `rgba(154, 184, 208, ${(cl.opacity * 0.65).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(120, 154, 184, 0)');
    } else {
      grad.addColorStop(0, `rgba(240, 248, 255, ${(cl.opacity * 0.72).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(180, 206, 228, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rX, rY, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function wSafe(ctx) {
  return ctx.canvas ? ctx.canvas.width : 1280;
}

function hSafe(ctx) {
  return ctx.canvas ? ctx.canvas.height : 720;
}

function drawRunway(ctx, field, cam, focal, cx, cy, state) {
  const halfL = field.length * 0.5;
  const halfW = field.width * 0.5;
  const y = field.elevationM;

  // Orient runway along its heading
  const hRad = (field.headingDeg - 180) * (Math.PI / 180);
  const dir = { x: Math.sin(hRad), z: Math.cos(hRad) };
  const perp = { x: Math.cos(hRad), z: -Math.sin(hRad) };

  const corners = [
    { x: field.x - dir.x * halfL - perp.x * halfW, y, z: field.z - dir.z * halfL - perp.z * halfW },
    { x: field.x - dir.x * halfL + perp.x * halfW, y, z: field.z - dir.z * halfL + perp.z * halfW },
    { x: field.x + dir.x * halfL + perp.x * halfW, y, z: field.z + dir.z * halfL + perp.z * halfW },
    { x: field.x + dir.x * halfL - perp.x * halfW, y, z: field.z + dir.z * halfL - perp.z * halfW },
  ];

  const pts = corners.map((c) =>
    projectPoint(worldToLocal(c, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy),
  );
  if (pts.every(Boolean)) {
    ctx.fillStyle = '#2f3e4d';
    ctx.strokeStyle = '#f3f8fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Centerline dashes
    for (let t = -0.42; t <= 0.42; t += 0.14) {
      const pA = projectPoint(
        worldToLocal(
          { x: field.x + dir.x * field.length * t, y: y + 0.4, z: field.z + dir.z * field.length * t },
          cam.pos, cam.pitch, cam.yaw, cam.roll,
        ),
        focal, cx, cy,
      );
      const pB = projectPoint(
        worldToLocal(
          { x: field.x + dir.x * field.length * (t + 0.06), y: y + 0.4, z: field.z + dir.z * field.length * (t + 0.06) },
          cam.pos, cam.pitch, cam.yaw, cam.roll,
        ),
        focal, cx, cy,
      );
      if (pA && pB) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = clamp(1.8 * pA.s * 0.12, 1.2, 6);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }
    }
  }

  // Approach strobes & beacon tower
  for (let i = 0; i < 8; i++) {
    const distOut = halfL + i * 85;
    const wx = field.x - dir.x * distOut;
    const wz = field.z - dir.z * distOut;
    const wy = lerp(field.elevationM, 10, i / 8);
    const pt = projectPoint(worldToLocal({ x: wx, y: wy, z: wz }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!pt) continue;
    const active = (Math.floor(state.elapsedSec * 4) + i) % 4 === 0;
    ctx.fillStyle = active ? '#ff9e2c' : '#ffd782';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, clamp(pt.s * 0.8, 2.2, 6.5), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWaypoints(ctx, cam, focal, cx, cy, state) {
  const s = state.sortie;
  for (let i = 0; i < s.waypoints.length; i++) {
    const wp = s.waypoints[i];
    const pt = projectPoint(worldToLocal({ x: wp.x, y: wp.y, z: wp.z }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!pt) continue;
    const isActive = i === state.waypointIndex;
    const isCleared = i < state.waypointIndex;
    const rad = clamp(wp.radius * pt.s * 0.28, 18, 128);

    ctx.save();
    ctx.lineWidth = isActive ? 3.2 : 1.8;
    ctx.strokeStyle = isCleared
      ? 'rgba(72, 235, 152, 0.45)'
      : isActive
        ? 'rgba(255, 162, 42, 0.95)'
        : 'rgba(180, 224, 250, 0.45)';
    if (wp.inIcingZone && isActive) {
      ctx.setLineDash([10, 6]);
    }
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rad, rad * 0.82, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isActive) {
      ctx.fillStyle = '#fff6e6';
      ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${wp.id} · ${wp.label}`, pt.x, pt.y - rad - 8);
    }
    ctx.restore();
  }
}

export function drawArcticScene(ctx, w, h, world, state, cameraMode) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const focal = Math.min(w, h) * 0.92;

  const shakeX = state.buffetIntensity * 7 * Math.sin(state.elapsedSec * 49);
  const shakeY = state.buffetIntensity * 5 * Math.cos(state.elapsedSec * 57);

  let cam;
  if (cameraMode === 'cockpit') {
    cam = {
      pos: { x: state.x, y: state.y + 1.8, z: state.z + 1.6 },
      pitch: state.pitch - 0.05,
      yaw: state.yaw,
      roll: state.roll,
    };
  } else {
    // Chase view behind and slightly above the polar freighter
    const distBehind = 28;
    const upOff = 7.2;
    const sinH = Math.sin(state.yaw);
    const cosH = Math.cos(state.yaw);
    cam = {
      pos: {
        x: state.x - sinH * distBehind + shakeX * 0.04,
        y: state.y + upOff + shakeY * 0.04,
        z: state.z - cosH * distBehind,
      },
      pitch: state.pitch - 0.14,
      yaw: state.yaw,
      roll: state.roll * 0.38,
    };
  }

  drawSkyAndThermalBands(ctx, w, h, state);
  drawFrozenFjordGrid(ctx, cam, focal, cx, cy, w, h, state);
  drawMountains(ctx, world, cam, focal, cx, cy);
  drawRunway(ctx, state.sortie.primaryField, cam, focal, cx, cy, state);
  drawRunway(ctx, state.sortie.divertField, cam, focal, cx, cy, state);
  drawCloudWalls(ctx, world, cam, focal, cx, cy);
  drawWaypoints(ctx, cam, focal, cx, cy, state);

  // 3D Snow & Ice-Crystal Streaks whipping through the icing storm
  const stormBoost = state.inIcingZone ? 1.45 : 0.55;
  ctx.save();
  for (let i = 0; i < world.snowSeeds.length; i++) {
    const sp = world.snowSeeds[i];
    const zLoop = ((sp.z - state.elapsedSec * 92 * sp.speed) % 170 + 170) % 170 + 8;
    const sway = Math.sin(state.elapsedSec * 2.2 + i) * 8;
    const wx = state.x + sp.x * 1.15 + sway;
    const wy = state.y + sp.y * 0.75 - (state.vy * 0.08);
    const p1 = projectPoint(worldToLocal({ x: wx, y: wy, z: state.z + zLoop }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    const p2 = projectPoint(worldToLocal({ x: wx + state.windVec.x * 0.08, y: wy - 0.6, z: state.z + zLoop - 4.2 * stormBoost }, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
    if (!p1 || !p2) continue;
    if (p1.x < -40 || p1.x > w + 40 || p1.y < -40 || p1.y > h + 40) continue;

    const alpha = clamp((state.inIcingZone ? 0.72 : 0.34) * (1 - zLoop / 190), 0.08, 0.85);
    ctx.strokeStyle = sp.crystal ? `rgba(235, 249, 255, ${alpha.toFixed(3)})` : `rgba(206, 228, 246, ${(alpha * 0.78).toFixed(3)})`;
    ctx.lineWidth = clamp(sp.size * (140 / (zLoop + 18)), 0.8, 3.4);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  ctx.restore();

  return { cam, focal, cx, cy };
}
