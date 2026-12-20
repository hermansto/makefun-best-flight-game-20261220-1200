// 3D Canvas2D flight renderer for Vespera Nightwing v2:
// Luminous nocturnal archipelago, high-contrast 3 runways (RWY 09, RWY 27, Beacon Reef RWY 01)
// with PAPI/ILS/touchdown markers, active Mount Vespera double-vein lava caldera, drifting
// volcanic ash squall front, rotating lighthouse beam, ATC towers, parallax moonlit ocean,
// large detailed livery aircraft with moving flaps/spinners/gear/nav-lights, falling parachute
// crates, 3D glowing navigation rings, and Chase/Cockpit cameras.

import {
  cameraBasis,
  cameraToWorldSpace,
  clamp,
  clipPolygonNear,
  DEG2RAD,
  forwardFromAngles,
  lerp,
  projectCameraPoint,
  projectWorldPoint,
  worldToCameraSpace,
} from './math3d.js';
import { FT_PER_M, KTS_PER_MPS } from './flight-model.js';
import { RUNWAYS } from './terrain.js';

const NEAR = 12;

export function buildFlightCamera(ac, camMode, width, height) {
  const fov = (camMode === 'cockpit' ? 66 : 62) * DEG2RAD;
  if (camMode === 'cockpit') {
    const fwd = {
      x: Math.sin(ac.yaw) * Math.cos(ac.pitch),
      y: Math.sin(ac.pitch),
      z: Math.cos(ac.yaw) * Math.cos(ac.pitch),
    };
    return {
      x: ac.x + fwd.x * 3.6,
      y: ac.y + 1.8,
      z: ac.z + fwd.z * 3.6,
      yaw: ac.yaw,
      pitch: ac.pitch - 0.03,
      roll: ac.roll * 0.85,
      fov,
      aspect: width / height,
      mode: 'cockpit',
    };
  }

  // Tighter heroic 3/4 chase camera so the aircraft reads large and crisp in contact sheets
  const chaseRoll = ac.roll * 0.42;
  const chasePitch = clamp(ac.pitch * 0.65 - 0.11, -0.58, 0.48);
  const backDist = 21.5;
  const sideOff = -3.2;
  const upDist = 6.2;
  const cosP = Math.cos(chasePitch);
  const sinP = Math.sin(chasePitch);
  const dx = -Math.sin(ac.yaw) * cosP * backDist + Math.cos(ac.yaw) * sideOff;
  const dz = -Math.cos(ac.yaw) * cosP * backDist - Math.sin(ac.yaw) * sideOff;
  const dy = upDist - sinP * backDist * 0.45;

  return {
    x: ac.x + dx,
    y: Math.max(5.0, ac.y + dy),
    z: ac.z + dz,
    yaw: ac.yaw,
    pitch: chasePitch,
    roll: chaseRoll,
    fov,
    aspect: width / height,
    mode: 'chase',
  };
}

export function renderScene(ctx, world, ac, progress, cam, width, height, timeSec) {
  ctx.save();
  const shake = ac.crashed ? 0 : Math.max(ac.stallFactor * 3.2, ac.ashExposure * 2.2);
  if (shake > 0.2) {
    ctx.translate(Math.sin(timeSec * 47) * shake, Math.cos(timeSec * 53) * shake);
  }

  renderNightSky(ctx, world, cam, width, height, timeSec, progress.weather, ac.yaw * (180 / Math.PI));
  renderOceanAndHorizon(ctx, world, cam, width, height, timeSec, progress.weather);
  renderWorldGeometry(ctx, world, ac, progress, cam, width, height, timeSec);
  renderFallingCratesAndParticles(ctx, ac, cam, width, height);

  if (cam.mode === 'chase') {
    renderDetailedAircraft(ctx, ac, progress.airframe, width, height, timeSec);
  } else {
    renderCockpitCanopy(ctx, ac, progress, width, height, timeSec);
  }

  if (ac.ashExposure > 0.08) {
    const vig = ctx.createRadialGradient(width * 0.5, height * 0.5, width * 0.18, width * 0.5, height * 0.5, width * 0.66);
    vig.addColorStop(0, `rgba(92, 52, 46, ${ac.ashExposure * 0.13})`);
    vig.addColorStop(1, `rgba(142, 62, 30, ${ac.ashExposure * 0.34})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function renderNightSky(ctx, world, cam, width, height, timeSec, weather, hdgDeg) {
  const f = (height * 0.5) / Math.tan(cam.fov * 0.5);
  const horizonOffsetY = Math.tan(cam.pitch) * f;
  const midX = width * 0.5;
  const midY = height * 0.5 + horizonOffsetY;

  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(-cam.roll);
  const grad = ctx.createLinearGradient(0, -height * 0.7, 0, height * 0.2);
  if (weather.skyTint === 'squall') {
    grad.addColorStop(0.0, '#061128');
    grad.addColorStop(0.52, '#11254c');
    grad.addColorStop(0.86, '#224070');
    grad.addColorStop(1.0, '#344e78');
  } else if (weather.skyTint === 'gale') {
    grad.addColorStop(0.0, '#051024');
    grad.addColorStop(0.52, '#112a52');
    grad.addColorStop(0.86, '#234570');
    grad.addColorStop(1.0, '#35567c');
  } else {
    grad.addColorStop(0.0, '#071536');
    grad.addColorStop(0.50, '#13326b');
    grad.addColorStop(0.84, '#22508a');
    grad.addColorStop(1.0, '#366698');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(-width * 2, -height * 2, width * 4, height * 4);
  ctx.restore();

  // Moon halo + full moon disc
  const moonDist = 4200;
  const moonProj = projectWorldPoint(
    cam.x + world.moonDir.dx * moonDist,
    cam.y + world.moonDir.dy * moonDist,
    cam.z + world.moonDir.dz * moonDist,
    cam,
    width,
    height,
    cam.fov,
    40
  );
  if (moonProj) {
    const rHalo = clamp(moonProj.scale * 760, 220, 820);
    const halo = ctx.createRadialGradient(moonProj.x, moonProj.y, 8, moonProj.x, moonProj.y, rHalo);
    halo.addColorStop(0, 'rgba(220, 242, 255, 0.40)');
    halo.addColorStop(0.24, 'rgba(135, 200, 255, 0.20)');
    halo.addColorStop(1, 'rgba(40, 90, 170, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
  }

  // Starfield above horizon
  const sinR = Math.sin(cam.roll);
  const cosR = Math.cos(cam.roll);
  for (let i = 0; i < world.stars.length; i++) {
    const s = world.stars[i];
    const sp = projectWorldPoint(
      cam.x + s.dx * 3800,
      cam.y + s.dy * 3800,
      cam.z + s.dz * 3800,
      cam,
      width,
      height,
      cam.fov,
      40
    );
    if (!sp || sp.x < -10 || sp.x > width + 10 || sp.y < -10 || sp.y > height + 10) continue;
    const dx = sp.x - midX;
    const dy = sp.y - midY;
    if (-dx * sinR - dy * cosR < -15) continue;
    const tw = 0.68 + 0.32 * Math.sin(timeSec * 2.4 + s.twinkle);
    ctx.globalAlpha = s.alpha * tw;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, s.mag * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (moonProj && moonProj.x > -120 && moonProj.x < width + 120 && moonProj.y > -120 && moonProj.y < height + 120) {
    const mr = clamp(moonProj.scale * 115, 34, 76);
    const mg = ctx.createRadialGradient(moonProj.x - mr * 0.25, moonProj.y - mr * 0.25, mr * 0.15, moonProj.x, moonProj.y, mr);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.68, '#e4f4ff');
    mg.addColorStop(1, '#8dbde8');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(moonProj.x, moonProj.y, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweeping moonlit cloud bank
  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(-cam.roll);
  const cloudShift = ((cam.yaw * 190) % 1400 + 1400) % 1400;
  for (let i = -3; i <= 5; i++) {
    const bx = i * 340 - cloudShift * 0.6;
    const by = -48 - ((i * 37) & 31);
    const cg = ctx.createRadialGradient(bx, by, 12, bx, by, 145);
    cg.addColorStop(0, weather.skyTint === 'squall' ? 'rgba(62, 84, 120, 0.44)' : 'rgba(72, 122, 178, 0.36)');
    cg.addColorStop(1, 'rgba(20, 46, 84, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(bx, by, 160, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Compass azimuth markers just below top bar
  ctx.save();
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(155, 228, 255, 0.65)';
  const markers = [
    { deg: 0, label: 'N' },
    { deg: 90, label: 'E · CALDERA' },
    { deg: 180, label: 'S' },
    { deg: 270, label: 'W · PORT VESPERA' },
  ];
  for (const m of markers) {
    const rel = ((m.deg - hdgDeg + 540) % 360) - 180;
    if (Math.abs(rel) > 58) continue;
    ctx.fillText(m.label, width * 0.5 + rel * (width / 112), 98);
  }
  ctx.restore();
}

function renderOceanAndHorizon(ctx, world, cam, width, height, timeSec, weather) {
  const basis = cameraBasis(cam);
  const dist = 4600;
  const farCenter = { x: cam.x + basis.forward.x * dist, y: 0, z: cam.z + basis.forward.z * dist };
  const nearCenter = { x: cam.x + basis.forward.x * 24, y: 0, z: cam.z + basis.forward.z * 24 };
  const hw = 4800;
  const pts = [
    { x: farCenter.x - basis.right.x * hw, y: 0, z: farCenter.z - basis.right.z * hw },
    { x: farCenter.x + basis.right.x * hw, y: 0, z: farCenter.z + basis.right.z * hw },
    { x: nearCenter.x + basis.right.x * hw, y: 0, z: nearCenter.z + basis.right.z * hw },
    { x: nearCenter.x - basis.right.x * hw, y: 0, z: nearCenter.z - basis.right.z * hw },
  ].map((pt) => worldToCameraSpace(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z, cam));
  const clipped = clipPolygonNear(pts, 8);
  if (clipped.length < 3) return;
  const proj = clipped.map((pt) => projectCameraPoint(pt, width, height, cam.fov, 4)).filter(Boolean);
  if (proj.length < 3) return;

  ctx.save();
  const seaGrad = ctx.createLinearGradient(0, height * 0.48, 0, height);
  seaGrad.addColorStop(0.0, weather.skyTint === 'squall' ? '#1d3a61' : '#214c7d');
  seaGrad.addColorStop(0.45, '#112b54');
  seaGrad.addColorStop(1.0, '#091a38');
  ctx.fillStyle = seaGrad;
  ctx.beginPath();
  ctx.moveTo(proj[0].x, proj[0].y);
  for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].x, proj[i].y);
  ctx.closePath();
  ctx.fill();

  // Moonlight specular shimmer sparkles across ocean surface
  const mx = world.moonDir.dx;
  const mz = world.moonDir.dz;
  const mlen = Math.hypot(mx, mz) || 1;
  const dirX = mx / mlen;
  const dirZ = mz / mlen;
  for (let i = 0; i < 56; i++) {
    const row = (i % 14) + 1;
    const forwardDist = 70 + row * 120 + ((i * 37) % 60);
    const lateralBase = ((Math.sin(i * 12.7) * 0.5 + 0.5) - 0.5) * (150 + row * 65);
    const wx = cam.x + dirX * forwardDist - dirZ * lateralBase;
    const wz = cam.z + dirZ * forwardDist + dirX * lateralBase;
    const sp = projectWorldPoint(wx, 0.5, wz, cam, width, height, cam.fov, 18);
    if (!sp || sp.x < -40 || sp.x > width + 40 || sp.y < -40 || sp.y > height + 40) continue;
    const shimmer = 0.45 + 0.55 * Math.sin(timeSec * 3.1 + i * 1.7);
    const len = clamp(sp.scale * (16 + (i % 5) * 7), 5, 40);
    const thick = clamp(sp.scale * 1.1, 1.2, 2.8);
    ctx.fillStyle = `rgba(185, 232, 255, ${0.16 + shimmer * 0.30})`;
    ctx.fillRect(sp.x - len * 0.5, sp.y - thick * 0.5, len, thick);
  }
  ctx.restore();
}

function renderWorldGeometry(ctx, world, ac, progress, cam, width, height, timeSec) {
  const drawList = [];

  // 1. Terrain island quads
  for (let i = 0; i < world.quads.length; i++) {
    const q = world.quads[i];
    const dx = q.cx - cam.x;
    const dz = q.cz - cam.z;
    if (dx * dx + dz * dz > 4800 * 4800) continue;
    const camPts = q.pts.map((pt) => worldToCameraSpace(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z, cam));
    const clipped = clipPolygonNear(camPts, NEAR);
    if (clipped.length < 3) continue;
    let sumZ = 0;
    const proj = [];
    let onScreen = false;
    for (const pt of clipped) {
      sumZ += pt.z;
      const p = projectCameraPoint(pt, width, height, cam.fov, NEAR);
      if (p) {
        proj.push(p);
        if (p.x > -120 && p.x < width + 120 && p.y > -120 && p.y < height + 120) onScreen = true;
      }
    }
    if (proj.length >= 3 && onScreen) {
      drawList.push({ type: 'quad', z: sumZ / clipped.length, proj, q });
    }
  }

  // 2. Drifting Mount Vespera volcanic ash squall front
  const af = world.ashFront;
  const ashX = af.cx + Math.sin(timeSec * 0.25) * 160;
  const ashZ = af.cz + Math.cos(timeSec * 0.2) * 110;
  const ashP = projectWorldPoint(ashX, 280, ashZ, cam, width, height, cam.fov, 40);
  if (ashP && ashP.x > -400 && ashP.x < width + 400) {
    drawList.push({ type: 'ash', z: ashP.z + 240, p: ashP, rad: clamp(af.radius * (height / ashP.scale), 70, 390), intensity: progress.weather.ashIntensity });
  }

  // 3. Glowing Mount Vespera lava streams
  for (const flow of world.lavaFlows) {
    const camPts = flow.map((pt) => worldToCameraSpace(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z, cam));
    for (let k = 0; k < camPts.length - 1; k++) {
      const a0 = camPts[k];
      const b0 = camPts[k + 1];
      if (a0.z < NEAR && b0.z < NEAR) continue;
      let a = a0, b = b0;
      if (a.z < NEAR) {
        const t = (NEAR - a.z) / (b.z - a.z);
        a = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: NEAR };
      } else if (b.z < NEAR) {
        const t = (NEAR - b.z) / (a.z - b.z);
        b = { x: lerp(b.x, a.x, t), y: lerp(b.y, a.y, t), z: NEAR };
      }
      const pa = projectCameraPoint(a, width, height, cam.fov, NEAR);
      const pb = projectCameraPoint(b, width, height, cam.fov, NEAR);
      if (pa && pb) {
        drawList.push({ type: 'lava', z: (pa.z + pb.z) * 0.5 - 3, a: pa, b: pb, pulse: 0.8 + 0.2 * Math.sin(timeSec * 4.2 + k) });
      }
    }
  }

  // 4. Volcanic smoke plumes
  for (const puff of world.smokePlumes) {
    const py = puff.baseY + ((timeSec * 16 + puff.phase * 22) % 170);
    const px = puff.x + Math.sin(timeSec * 0.7 + puff.phase) * 26;
    const p = projectWorldPoint(px, py, puff.z, cam, width, height, cam.fov, NEAR);
    if (!p || p.x < -200 || p.x > width + 200 || p.y < -200 || p.y > height + 200) continue;
    drawList.push({ type: 'smoke', z: p.z - 4, p, puff });
  }

  // 5. City buildings
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    const baseC = worldToCameraSpace(b.x - cam.x, b.y - cam.y, b.z - cam.z, cam);
    if (baseC.z < NEAR || baseC.z > 3600) continue;
    const topC = worldToCameraSpace(b.x - cam.x, b.y + b.h - cam.y, b.z - cam.z, cam);
    const pBase = projectCameraPoint(baseC, width, height, cam.fov, NEAR);
    const pTop = projectCameraPoint(topC, width, height, cam.fov, NEAR);
    if (!pBase || !pTop) continue;
    if (pBase.x < -90 || pBase.x > width + 90 || pBase.y < -90 || pBase.y > height + 90) continue;
    drawList.push({ type: 'building', z: baseC.z - 3, b, pBase, pTop, idx: i });
  }

  // 6. City lights, ATC towers, lighthouse, piers, ships
  for (const l of world.cityLights) {
    const p = projectWorldPoint(l.x, l.y, l.z, cam, width, height, cam.fov, NEAR);
    if (p && p.x > -20 && p.x < width + 20 && p.y > -20 && p.y < height + 20) {
      drawList.push({ type: 'cityLight', z: p.z - 2, p, l });
    }
  }
  for (const tw of world.atcTowers) {
    const base = projectWorldPoint(tw.x, tw.y, tw.z, cam, width, height, cam.fov, NEAR);
    const top = projectWorldPoint(tw.x, tw.y + tw.h, tw.z, cam, width, height, cam.fov, NEAR);
    if (base && top) drawList.push({ type: 'tower', z: base.z - 5, base, top });
  }
  const lhTop = projectWorldPoint(world.lighthouse.x, world.lighthouse.y + world.lighthouse.towerHeight, world.lighthouse.z, cam, width, height, cam.fov, NEAR);
  if (lhTop) drawList.push({ type: 'lighthouse', z: lhTop.z - 6, p: lhTop, lh: world.lighthouse });

  for (const pier of world.piers) {
    const p0 = projectWorldPoint(pier.x0, pier.y, pier.z0, cam, width, height, cam.fov, NEAR);
    const p1 = projectWorldPoint(pier.x1, pier.y, pier.z1, cam, width, height, cam.fov, NEAR);
    if (p0 && p1) drawList.push({ type: 'pier', z: Math.min(p0.z, p1.z) - 6, p0, p1 });
  }
  for (const sh of world.ships) {
    const sx = sh.x + Math.sin(timeSec * 0.04 + sh.z) * 28;
    const sz = sh.z + Math.cos(timeSec * 0.04 + sh.x) * 18;
    const p = projectWorldPoint(sx, sh.y, sz, cam, width, height, cam.fov, NEAR);
    if (p && p.x > -80 && p.x < width + 80 && p.y > -80 && p.y < height + 80) {
      drawList.push({ type: 'ship', z: p.z - 4, p, sh });
    }
  }

  // 7. All 3 Illuminated Runways (Port Vespera 09, Caldera Bay 27, Beacon Reef 01)
  for (const rwy of RUNWAYS) {
    const midX = (rwy.x0 + rwy.x1) * 0.5;
    const midZ = (rwy.z0 + rwy.z1) * 0.5;
    const p = projectWorldPoint(midX, rwy.elevation, midZ, cam, width, height, cam.fov, 4);
    if (p) drawList.push({ type: 'runway', z: -9999, rwy });
  }

  // 8. Mission navigation rings
  const rings = progress.activeRings;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const p = projectWorldPoint(r.x, r.y, r.z, cam, width, height, cam.fov, 12);
    if (!p) continue;
    const isActive = i === progress.nextRingIndex;
    const isCleared = i < progress.nextRingIndex;
    if (isCleared && i < progress.nextRingIndex - 1) continue;
    drawList.push({ type: 'ring', z: p.z - 15, ring: r, idx: i, p, cam, width, height, isActive, isCleared, isNext: i === progress.nextRingIndex + 1 });
  }

  drawList.sort((a, b) => b.z - a.z);
  for (const item of drawList) {
    switch (item.type) {
      case 'quad': drawTerrainQuad(ctx, item); break;
      case 'ash': drawAshFront(ctx, item, timeSec); break;
      case 'lava': drawLavaSegment(ctx, item); break;
      case 'smoke': drawSmokePuff(ctx, item); break;
      case 'building': drawLitBuilding(ctx, item, timeSec); break;
      case 'cityLight': drawCityLight(ctx, item); break;
      case 'tower': drawAtcTower(ctx, item, timeSec); break;
      case 'lighthouse': drawLighthouse(ctx, item, cam, width, height, timeSec); break;
      case 'ship': drawCargoShip(ctx, item); break;
      case 'pier': drawHarborPier(ctx, item); break;
      case 'runway': drawIlluminatedRunway(ctx, item.rwy, ac, progress, cam, width, height, timeSec); break;
      case 'ring': drawNavigationRing(ctx, item, rings, timeSec); break;
    }
  }
}

function drawTerrainQuad(ctx, item) {
  const { proj, q } = item;
  ctx.beginPath();
  ctx.moveTo(proj[0].x, proj[0].y);
  for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].x, proj[i].y);
  ctx.closePath();
  ctx.fillStyle = q.color;
  ctx.fill();
  ctx.strokeStyle = q.stroke;
  ctx.lineWidth = q.avgH < 3 ? 1.4 : 0.75;
  ctx.stroke();
}

function drawAshFront(ctx, item, timeSec) {
  const { p, rad, intensity } = item;
  ctx.save();
  const g = ctx.createRadialGradient(p.x, p.y, rad * 0.12, p.x, p.y, rad);
  g.addColorStop(0, `rgba(255, 118, 48, ${0.38 * intensity})`);
  g.addColorStop(0.46, `rgba(92, 56, 72, ${0.44 * intensity})`);
  g.addColorStop(1, 'rgba(28, 36, 58, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
  ctx.fill();
  if (intensity > 0.5 && Math.sin(timeSec * 7.3) > 0.92) {
    ctx.strokeStyle = 'rgba(255, 205, 128, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + 14, p.y - rad * 0.25);
    ctx.lineTo(p.x - 8, p.y + rad * 0.06);
    ctx.lineTo(p.x + 10, p.y + rad * 0.30);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLavaSegment(ctx, item) {
  const { a, b, pulse } = item;
  const w = clamp((a.scale + b.scale) * 5.8, 3, 18);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(255, 86, 22, ${0.52 * pulse})`;
  ctx.lineWidth = w * 2.4;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 214, 92, ${0.95 * pulse})`;
  ctx.lineWidth = w * 0.92;
  ctx.stroke();
  ctx.restore();
}

function drawSmokePuff(ctx, item) {
  const { p, puff } = item;
  const r = clamp(puff.radius * (heightScaleFactor(p)), 10, 110);
  ctx.save();
  ctx.globalAlpha = 0.30;
  const g = ctx.createRadialGradient(p.x, p.y, r * 0.15, p.x, p.y, r);
  g.addColorStop(0, 'rgba(255, 132, 54, 0.72)');
  g.addColorStop(0.55, 'rgba(88, 62, 82, 0.45)');
  g.addColorStop(1, 'rgba(36, 46, 70, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function heightScaleFactor(p) {
  return 720 / Math.max(10, p.z);
}

function drawLitBuilding(ctx, item, timeSec) {
  const { b, pBase, pTop, idx } = item;
  const w = clamp(pBase.scale * b.w * 0.95, 2.8, 86);
  const h = Math.max(2.8, pBase.y - pTop.y);
  const x0 = pBase.x - w * 0.5;
  const y0 = pTop.y;

  ctx.fillStyle = '#142542';
  ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = '#2b4c75';
  ctx.fillRect(x0, y0, w, Math.max(1.6, h * 0.15));

  if (w >= 4 && h >= 5) {
    ctx.fillStyle = b.accent;
    const cols = w > 14 ? 3 : 2;
    const rows = h > 16 ? 4 : 2;
    const ww = Math.max(1.6, w / (cols * 2.1));
    const wh = Math.max(1.6, h / (rows * 2.1));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((idx * 13 + r * 7 + c * 5) % 5 === 0) continue;
        ctx.globalAlpha = 0.72 + ((idx + r + c) % 3) * 0.14;
        ctx.fillRect(x0 + w * 0.16 + c * (w * 0.72) / cols, y0 + h * 0.2 + r * (h * 0.72) / rows, ww, wh);
      }
    }
    ctx.globalAlpha = 1;
  }
  if (b.isTower && Math.sin(timeSec * 4.5 + idx) > 0.1) {
    ctx.fillStyle = '#ff4555';
    ctx.beginPath();
    ctx.arc(pTop.x, pTop.y - 1.5, clamp(w * 0.16, 2, 5.5), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCityLight(ctx, item) {
  const { p, l } = item;
  const r = clamp(p.scale * 6.5, 1.5, 6);
  ctx.save();
  ctx.fillStyle = l.color;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAtcTower(ctx, item, timeSec) {
  const { base, top } = item;
  const w = clamp(base.scale * 16, 3, 34);
  ctx.save();
  ctx.strokeStyle = '#7aa8d4';
  ctx.lineWidth = w * 0.42;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  ctx.fillStyle = '#5ef2ff';
  ctx.beginPath();
  ctx.arc(top.x, top.y, w * 0.38, 0, Math.PI * 2);
  ctx.fill();
  if (Math.sin(timeSec * 5.5) > 0) {
    ctx.fillStyle = '#ff4560';
    ctx.beginPath();
    ctx.arc(top.x, top.y - w * 0.35, w * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLighthouse(ctx, item, cam, width, height, timeSec) {
  const { p, lh } = item;
  const base = projectWorldPoint(lh.x, lh.y, lh.z, cam, width, height, cam.fov, NEAR);
  if (!base) return;
  const w = clamp(base.scale * 10, 4, 26);
  ctx.save();
  ctx.strokeStyle = '#e2eef8';
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();

  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = w * 1.02;
  ctx.beginPath();
  ctx.moveTo(lerp(base.x, p.x, 0.35), lerp(base.y, p.y, 0.35));
  ctx.lineTo(lerp(base.x, p.x, 0.60), lerp(base.y, p.y, 0.60));
  ctx.stroke();

  const beamAng = timeSec * 1.05;
  const dx = Math.cos(beamAng) * 360;
  const dz = Math.sin(beamAng) * 360;
  const p1 = projectWorldPoint(lh.x + dx * 0.92 - dz * 0.14, lh.y + lh.towerHeight - 10, lh.z + dz * 0.92 + dx * 0.14, cam, width, height, cam.fov, NEAR);
  const p2 = projectWorldPoint(lh.x + dx * 0.92 + dz * 0.14, lh.y + lh.towerHeight - 10, lh.z + dz * 0.92 - dx * 0.14, cam, width, height, cam.fov, NEAR);
  if (p1 && p2) {
    ctx.fillStyle = 'rgba(255, 236, 165, 0.26)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.closePath();
    ctx.fill();
  }

  const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, clamp(w * 2.5, 8, 36));
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.4, '#ffe78c');
  glow.addColorStop(1, 'rgba(255, 210, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, clamp(w * 2.5, 8, 36), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCargoShip(ctx, item) {
  const { p, sh } = item;
  const w = clamp(p.scale * sh.len, 10, 90);
  const h = clamp(p.scale * 10, 4, 26);
  ctx.save();
  ctx.fillStyle = '#0f1e36';
  ctx.fillRect(p.x - w * 0.5, p.y - h * 0.5, w, h * 0.5);
  ctx.fillStyle = '#ffcf66';
  ctx.fillRect(p.x - w * 0.36, p.y - h * 0.7, w * 0.24, h * 0.22);
  ctx.fillStyle = '#5ef2ff';
  ctx.fillRect(p.x + w * 0.3, p.y - h * 0.55, Math.max(2, w * 0.08), Math.max(2, h * 0.2));
  ctx.restore();
}

function drawHarborPier(ctx, item) {
  const { p0, p1 } = item;
  ctx.save();
  ctx.strokeStyle = '#2a4568';
  ctx.lineWidth = clamp((p0.scale + p1.scale) * 10, 2.5, 14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 200, 95, 0.85)';
  ctx.lineWidth = clamp((p0.scale + p1.scale) * 1.6, 1.5, 4);
  ctx.stroke();
  ctx.restore();
}

export function computePapiWhiteCount(ac, rwy) {
  const dx = rwy.thresholdEnd.x - ac.x;
  const dz = rwy.thresholdEnd.z - ac.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 20) return 2;
  const angleDeg = Math.atan2(ac.y - rwy.elevation, dist) * (180 / Math.PI);
  if (angleDeg > 4.2) return 4;
  if (angleDeg > 3.4) return 3;
  if (angleDeg > 2.6) return 2;
  if (angleDeg > 1.8) return 1;
  return 0;
}

function drawIlluminatedRunway(ctx, rwy, ac, progress, cam, width, height, timeSec) {
  const y = rwy.elevation;
  const hw = rwy.width * 0.5;
  const minX = Math.min(rwy.x0, rwy.x1);
  const maxX = Math.max(rwy.x0, rwy.x1);
  const minZ = Math.min(rwy.z0, rwy.z1);
  const maxZ = Math.max(rwy.z0, rwy.z1);
  const isTarget = rwy.id === progress.activeRunwayId;

  const corners = [
    { x: minX, y, z: minZ },
    { x: maxX, y, z: minZ },
    { x: maxX, y, z: maxZ },
    { x: minX, y, z: maxZ },
  ];
  const camPts = corners.map((c) => worldToCameraSpace(c.x - cam.x, c.y - cam.y, c.z - cam.z, cam));
  const clipped = clipPolygonNear(camPts, 6);
  if (clipped.length < 3) return;
  const proj = clipped.map((pt) => projectCameraPoint(pt, width, height, cam.fov, 6)).filter(Boolean);
  if (proj.length < 3) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(proj[0].x, proj[0].y);
  for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].x, proj[i].y);
  ctx.closePath();
  ctx.fillStyle = isTarget ? '#273e60' : '#1a2c46';
  ctx.fill();
  ctx.strokeStyle = isTarget ? 'rgba(255, 224, 128, 0.72)' : 'rgba(150, 212, 255, 0.40)';
  ctx.lineWidth = isTarget ? 2.2 : 1.3;
  ctx.stroke();

  // Centerline dashes
  const dashCount = 14;
  for (let i = 1; i < dashCount - 1; i += 2) {
    const t0 = i / dashCount;
    const t1 = (i + 0.55) / dashCount;
    const pA = projectWorldPoint(lerp(rwy.x0, rwy.x1, t0), y + 0.4, lerp(rwy.z0, rwy.z1, t0), cam, width, height, cam.fov, 4);
    const pB = projectWorldPoint(lerp(rwy.x0, rwy.x1, t1), y + 0.4, lerp(rwy.z0, rwy.z1, t1), cam, width, height, cam.fov, 4);
    if (pA && pB) {
      ctx.strokeStyle = 'rgba(240, 250, 255, 0.90)';
      ctx.lineWidth = clamp((pA.scale + pB.scale) * 0.9, 1.6, 7);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
  }

  // Edge lights
  const edgeCount = 16;
  for (let i = 0; i <= edgeCount; i++) {
    const t = i / edgeCount;
    const ex = lerp(rwy.x0, rwy.x1, t);
    const ez = lerp(rwy.z0, rwy.z1, t);
    const dx = rwy.x1 - rwy.x0;
    const dz = rwy.z1 - rwy.z0;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = -dz / len;
    const perpZ = dx / len;
    for (const side of [-1, 1]) {
      const p = projectWorldPoint(ex + perpX * (hw + 1.8) * side, y + 1.1, ez + perpZ * (hw + 1.8) * side, cam, width, height, cam.fov, 4);
      if (!p) continue;
      const col = i === 0 ? '#46ff9c' : i === edgeCount ? '#ff4555' : '#edf8ff';
      const rad = clamp(p.scale * (isTarget ? 3.4 : 2.5), 1.5, 6.5);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // PAPI 4-light array & sequenced approach flashers for landing strips
  if (rwy.id !== 'RWY-09') {
    const dx = rwy.x1 - rwy.x0;
    const dz = rwy.z1 - rwy.z0;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const perpX = -dirZ;
    const perpZ = dirX;

    const papiWhite = computePapiWhiteCount(ac, rwy);
    for (let k = 0; k < 4; k++) {
      const along = 36 + k * 14;
      const pp = projectWorldPoint(rwy.x0 + dirX * along + perpX * (hw + 14), y + 2.2, rwy.z0 + dirZ * along + perpZ * (hw + 14), cam, width, height, cam.fov, 4);
      if (!pp) continue;
      const isWhite = k < papiWhite;
      const col = isWhite ? '#fff5cc' : '#ff3b4d';
      const pr = clamp(pp.scale * 5.0, 2.4, 8.5);
      ctx.fillStyle = isWhite ? 'rgba(255, 245, 204, 0.42)' : 'rgba(255, 59, 77, 0.42)';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, pr * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    const activeStrobe = Math.floor(timeSec * 9) % 6;
    for (let s = 1; s <= 5; s++) {
      const sp = projectWorldPoint(rwy.x0 - dirX * s * 42, y + 2.4, rwy.z0 - dirZ * s * 42, cam, width, height, cam.fov, 4);
      if (!sp) continue;
      const lit = s === activeStrobe || s === activeStrobe + 1;
      const rad = clamp(sp.scale * (lit ? 9 : 4.5), 1.8, lit ? 9 : 5);
      ctx.fillStyle = lit ? '#8cf4ff' : 'rgba(150, 225, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating Runway Callout Sign above threshold
    const signP = projectWorldPoint(rwy.x0 - dirX * 20, y + 28, rwy.z0 - dirZ * 20, cam, width, height, cam.fov, 10);
    if (signP && signP.x > 50 && signP.x < width - 50 && signP.y > 70 && signP.y < height - 70) {
      const label = `${rwy.id} · ${rwy.name}`;
      const tw = Math.max(150, label.length * 7.8 + 18);
      ctx.fillStyle = 'rgba(6, 18, 38, 0.86)';
      ctx.fillRect(signP.x - tw * 0.5, signP.y - 13, tw, 24);
      ctx.strokeStyle = isTarget ? '#56ffb8' : '#ffcf69';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(signP.x - tw * 0.5, signP.y - 13, tw, 24);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, signP.x, signP.y);
    }
  }

  ctx.restore();
}

function drawNavigationRing(ctx, item, allRings, timeSec) {
  const { ring, p, idx, cam, width, height, isActive, isCleared, isNext } = item;
  const prev = idx > 0 ? allRings[idx - 1] : { x: ring.x - 220, y: ring.y, z: ring.z - 40 };
  const next = idx < allRings.length - 1 ? allRings[idx + 1] : { x: ring.x + 240, y: ring.y - 25, z: ring.z - 10 };
  let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
  const tlen = Math.hypot(tx, ty, tz) || 1;
  tx /= tlen; ty /= tlen; tz /= tlen;
  let rx = tz, rz = -tx;
  const rlen = Math.hypot(rx, rz) || 1;
  rx /= rlen; rz /= rlen;
  const ux = ty * rz, uy = tz * rx - tx * rz, uz = -ty * rx;

  const segments = 32;
  const halfThick = ring.radius * 0.14;
  const colorBright = isActive ? '#52f7ff' : isCleared ? '#5effb0' : isNext ? '#ffbd4a' : '#d8963b';
  const colorGlow = isActive ? 'rgba(82, 247, 255, 0.36)' : isCleared ? 'rgba(94, 255, 176, 0.18)' : 'rgba(255, 189, 74, 0.22)';

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const o0 = { x: ring.x + (rx * c0 + ux * s0) * ring.radius, y: ring.y + uy * s0 * ring.radius, z: ring.z + (rz * c0 + uz * s0) * ring.radius };
    const o1 = { x: ring.x + (rx * c1 + ux * s1) * ring.radius, y: ring.y + uy * s1 * ring.radius, z: ring.z + (rz * c1 + uz * s1) * ring.radius };
    const i1 = { x: ring.x + (rx * c1 + ux * s1) * (ring.radius - halfThick), y: ring.y + uy * s1 * (ring.radius - halfThick), z: ring.z + (rz * c1 + uz * s1) * (ring.radius - halfThick) };
    const i0 = { x: ring.x + (rx * c0 + ux * s0) * (ring.radius - halfThick), y: ring.y + uy * s0 * (ring.radius - halfThick), z: ring.z + (rz * c0 + uz * s0) * (ring.radius - halfThick) };
    const clipped = clipPolygonNear([o0, o1, i1, i0].map((v) => worldToCameraSpace(v.x - cam.x, v.y - cam.y, v.z - cam.z, cam)), 8);
    if (clipped.length < 3) continue;
    const proj = clipped.map((pt) => projectCameraPoint(pt, width, height, cam.fov, 8)).filter(Boolean);
    if (proj.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(proj[0].x, proj[0].y);
    for (let k = 1; k < proj.length; k++) ctx.lineTo(proj[k].x, proj[k].y);
    ctx.closePath();
    ctx.fillStyle = colorBright;
    ctx.fill();
    ctx.strokeStyle = colorGlow;
    ctx.lineWidth = isActive ? 6 : 3;
    ctx.stroke();
  }

  if (isActive) {
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 6.5);
    for (let q = 0; q < 4; q++) {
      const ang = (q * Math.PI) / 2 + Math.PI / 4;
      const bp = projectWorldPoint(
        ring.x + (rx * Math.cos(ang) + ux * Math.sin(ang)) * ring.radius,
        ring.y + uy * Math.sin(ang) * ring.radius,
        ring.z + (rz * Math.cos(ang) + uz * Math.sin(ang)) * ring.radius,
        cam, width, height, cam.fov, 8
      );
      if (!bp) continue;
      const rad = clamp(bp.scale * 9, 3, 10) * pulse;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, rad * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const lr = clamp(p.scale * ring.radius, 16, 220);
    const ly = clamp(p.y - lr - 26, 108, height - 90);
    const exactDist = Math.round(Math.hypot(ring.x - cam.x, ring.y - cam.y, ring.z - cam.z));
    const label = `RING ${idx + 1}/${allRings.length} · ${ring.label} · ${exactDist} M`;
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(6, 16, 36, 0.86)';
    ctx.fillRect(clamp(p.x - tw * 0.5, 8, width - tw - 8), ly - 20, tw, 24);
    ctx.strokeStyle = 'rgba(82, 247, 255, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(clamp(p.x - tw * 0.5, 8, width - tw - 8), ly - 20, tw, 24);
    ctx.fillStyle = '#7ff8ff';
    ctx.fillText(label, clamp(p.x, tw * 0.5 + 8, width - tw * 0.5 - 8), ly);
  }
  ctx.restore();
}

function renderFallingCratesAndParticles(ctx, ac, cam, width, height) {
  ctx.save();
  for (const c of ac.cratesFalling) {
    const sp = projectWorldPoint(c.x, c.y, c.z, cam, width, height, cam.fov, 8);
    if (!sp) continue;
    const sz = clamp(4.5 * sp.scale, 3, 22);
    if (c.chuteOpen) {
      ctx.fillStyle = 'rgba(242, 250, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - sz * 1.9, sz * 1.45, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#b7d4eb';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sp.x - sz * 1.35, sp.y - sz * 1.9);
      ctx.lineTo(sp.x, sp.y);
      ctx.moveTo(sp.x + sz * 1.35, sp.y - sz * 1.9);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#f5b841';
    ctx.fillRect(sp.x - sz * 0.5, sp.y, sz, sz * 0.8);
    ctx.strokeStyle = '#1a2638';
    ctx.strokeRect(sp.x - sz * 0.5, sp.y, sz, sz * 0.8);
  }
  for (const pt of ac.particles) {
    const p = projectWorldPoint(pt.x, pt.y, pt.z, cam, width, height, cam.fov, 4);
    if (!p) continue;
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    const r = clamp(p.scale * pt.size, 2, 22);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Large, unmistakable nocturnal courier aircraft with high-contrast livery,
// spinning twin propellers, wing struts, moving flaps/ailerons, gear, exhaust, and nav glows.
function renderDetailedAircraft(ctx, ac, airframe, width, height, timeSec) {
  const cx = width * 0.5;
  const cy = height * 0.67;
  const pitchShift = clamp((ac.pitch - 0.03) * 120, -24, 24);
  const rollVisual = clamp((ac.roll - ac.roll * 0.42) * 0.92, -0.65, 0.65);
  const scale = clamp(width / 1280, 0.78, 1.25) * 1.24;

  ctx.save();
  ctx.translate(cx - 28, cy + pitchShift);
  ctx.scale(scale, scale);
  ctx.rotate(rollVisual * 0.55);

  // Wing navigation light glow spill
  for (const [gx, col] of [[-162, 'rgba(255, 58, 82, 0.44)'], [162, 'rgba(58, 255, 142, 0.44)']]) {
    const g = ctx.createRadialGradient(gx, 0, 2, gx, 0, 46);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, 0, 46, 0, Math.PI * 2);
    ctx.fill();
  }

  // Landing gear (3 oleo struts + tires + nose landing spotlight)
  if (ac.gearAnim > 0.05) {
    const gy = ac.gearAnim * 27;
    for (const [wx, wy, wr] of [[-42, 16, 9.2], [42, 16, 9.2], [0, -8, 7.5]]) {
      ctx.strokeStyle = '#e2eefb';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx, wy + gy);
      ctx.stroke();
      ctx.fillStyle = '#0b111c';
      ctx.beginPath();
      ctx.ellipse(wx, wy + gy, wr, wr * 1.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#89a7c7';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#d9ecff';
      ctx.beginPath();
      ctx.arc(wx, wy + gy, wr * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Horizontal tailplane
  ctx.beginPath();
  ctx.moveTo(-48, 30); ctx.lineTo(48, 30); ctx.lineTo(36, 44); ctx.lineTo(-36, 44);
  ctx.closePath();
  ctx.fillStyle = airframe.livery.wingTop;
  ctx.fill();
  ctx.strokeStyle = airframe.livery.trim;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Main high-lift wing
  ctx.beginPath();
  ctx.moveTo(-162, -4); ctx.lineTo(-46, -14); ctx.lineTo(46, -14); ctx.lineTo(162, -4);
  ctx.lineTo(150, 10); ctx.lineTo(44, 15); ctx.lineTo(-44, 15); ctx.lineTo(-150, 10);
  ctx.closePath();
  ctx.fillStyle = airframe.livery.wingTop;
  ctx.fill();
  ctx.strokeStyle = airframe.livery.trim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Bold accent wingtips & gold courier stripes
  ctx.fillStyle = airframe.livery.accent;
  ctx.fillRect(-156, -4, 24, 13);
  ctx.fillRect(132, -4, 24, 13);
  ctx.fillStyle = airframe.livery.stripe;
  ctx.fillRect(-129, -6, 9, 18);
  ctx.fillRect(120, -6, 9, 18);

  // Moving ailerons & trailing-edge flaps
  const ailShift = clamp(ac.roll / (80 * DEG2RAD), -1, 1) * 6;
  ctx.fillStyle = airframe.livery.fuselageShade;
  ctx.fillRect(-124, 9, 36, 5 + Math.max(0, ailShift));
  ctx.fillRect(88, 9, 36, 5 + Math.max(0, -ailShift));

  const flapExt = ac.flapsDeg === 30 ? 10 : ac.flapsDeg === 15 ? 5 : 0;
  if (flapExt > 0) {
    ctx.fillStyle = airframe.livery.accent;
    ctx.fillRect(-78, 12, 34, flapExt);
    ctx.fillRect(44, 12, 34, flapExt);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(-78, 12, 34, flapExt);
    ctx.strokeRect(44, 12, 34, flapExt);
  }

  // Wing-to-fuselage struts
  ctx.strokeStyle = '#dce8f5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-24, 2); ctx.lineTo(-64, 7);
  ctx.moveTo(24, 2); ctx.lineTo(64, 7);
  ctx.stroke();

  // Twin Engine Nacelles + Spinning Propellers + Exhaust Glow
  const propDisc = 0.35 + ac.throttle * 0.45;
  for (const side of [-1, 1]) {
    const ex = side * 52;
    ctx.fillStyle = airframe.livery.fuselageShade;
    ctx.beginPath();
    ctx.roundRect(ex - 10, -24, 20, 42, 6);
    ctx.fill();
    ctx.strokeStyle = airframe.livery.trim;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = `rgba(190, 225, 255, ${propDisc * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(ex, -24, 24, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 240, 175, ${propDisc})`;
    ctx.lineWidth = 2;
    const spinX = Math.sin(timeSec * 44 + side) * 20;
    ctx.beginPath();
    ctx.moveTo(ex - spinX, -27); ctx.lineTo(ex + spinX, -27);
    ctx.stroke();

    const exGrad = ctx.createRadialGradient(ex, 19, 2, ex, 24, 20);
    exGrad.addColorStop(0, '#fff6c8');
    exGrad.addColorStop(0.45, '#ff8a2b');
    exGrad.addColorStop(1, 'rgba(255, 110, 30, 0)');
    ctx.fillStyle = exGrad;
    ctx.beginPath();
    ctx.ellipse(ex, 24, 8, 18 + ac.throttle * 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage + Cockpit Canopy + Tail Fin
  const bodyGrad = ctx.createLinearGradient(-18, 0, 18, 0);
  bodyGrad.addColorStop(0, airframe.livery.fuselageShade);
  bodyGrad.addColorStop(0.45, airframe.livery.fuselage);
  bodyGrad.addColorStop(1, airframe.livery.fuselageShade);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.quadraticCurveTo(20, -26, 18, 18);
  ctx.lineTo(9, 52); ctx.lineTo(-9, 52); ctx.lineTo(-18, 18);
  ctx.quadraticCurveTo(-20, -26, 0, -48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = airframe.livery.trim;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = '#1f4f82';
  ctx.beginPath();
  ctx.ellipse(0, -24, 11.5, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = airframe.livery.accent;
  ctx.fillRect(-4, -10, 8, 50);

  ctx.fillStyle = airframe.livery.accent;
  ctx.beginPath();
  ctx.moveTo(-5, 22); ctx.lineTo(5, 22); ctx.lineTo(3, 58); ctx.lineTo(-3, 58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Navigation lights & strobes
  const strobeOn = Math.sin(timeSec * 10.5) > 0.78;
  const drawLamp = (x, y, col, r) => {
    const g = ctx.createRadialGradient(x, y, 1, x, y, r * 3.4);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
  };
  drawLamp(-160, 0, '#ff3b4d', 7.2);
  drawLamp(160, 0, '#42ff8c', 7.2);
  if (strobeOn) {
    drawLamp(-160, -5, '#ffffff', 8.5);
    drawLamp(160, -5, '#ffffff', 8.5);
  }
  if (Math.sin(timeSec * 5.4) > 0.15) drawLamp(0, 60, '#ff3b4d', 5.5);

  ctx.restore();
}

function renderCockpitCanopy(ctx, ac, progress, width, height, timeSec) {
  ctx.save();
  const visorGrad = ctx.createLinearGradient(0, 0, 0, height * 0.14);
  visorGrad.addColorStop(0, '#081224');
  visorGrad.addColorStop(1, 'rgba(10, 22, 44, 0)');
  ctx.fillStyle = visorGrad;
  ctx.fillRect(0, 0, width, height * 0.14);

  ctx.strokeStyle = '#162a47';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(width * 0.06, 30); ctx.lineTo(width * 0.16, height * 0.74);
  ctx.moveTo(width * 0.94, 30); ctx.lineTo(width * 0.84, height * 0.74);
  ctx.stroke();

  const refl = ctx.createLinearGradient(0, height * 0.54, 0, height);
  refl.addColorStop(0, 'rgba(94, 242, 255, 0)');
  refl.addColorStop(1, 'rgba(94, 242, 255, 0.08)');
  ctx.fillStyle = refl;
  ctx.fillRect(width * 0.15, height * 0.54, width * 0.70, height * 0.46);

  if (ac.stalled && Math.sin(timeSec * 14) > 0) {
    ctx.fillStyle = '#ff4d5e';
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`STALL WARNING · REF ${Math.round(ac.stallKts)} KT`, width * 0.5, 42);
  }
  ctx.restore();
}
