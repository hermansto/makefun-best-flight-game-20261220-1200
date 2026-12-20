// Nocturnal 3D software renderer for Vespera Nightwing:
// Moonlit starfield sky, glowing sea glitter, volcanic caldera, lit harbor cities,
// lighthouse beams, PAPI-lit runways, neon navigation rings, and the 3D NW-7 Nightwing airframe.

import {
  cameraToWorldSpace,
  clamp,
  clipPolygonNear,
  clipSegmentNear,
  DEG2RAD,
  lerp,
  projectCameraPoint,
  projectWorldPoint,
  smoothstep,
  worldToCameraSpace,
} from './math3d.js';
import { RUNWAYS } from './terrain.js';

const NEAR = 14;

export function buildFlightCamera(ac, camMode, width, height) {
  const aspect = width / height;
  const fov = (camMode === 'cockpit' ? 66 : 62) * DEG2RAD;

  if (camMode === 'cockpit') {
    // Eye sits inside cockpit looking straight along aircraft nose
    const fwd = {
      x: Math.sin(ac.yaw) * Math.cos(ac.pitch),
      y: Math.sin(ac.pitch),
      z: Math.cos(ac.yaw) * Math.cos(ac.pitch),
    };
    return {
      x: ac.x + fwd.x * 3.8,
      y: ac.y + 1.5,
      z: ac.z + fwd.z * 3.8,
      yaw: ac.yaw,
      pitch: ac.pitch,
      roll: ac.roll,
      fov,
      aspect,
      mode: 'cockpit',
    };
  }

  // Smooth chase camera: sits back & slightly above aircraft, damped roll so horizon feels stable
  const chaseRoll = ac.roll * 0.42;
  const chasePitch = clamp(ac.pitch * 0.72 - 0.08, -0.55, 0.48);
  const backDist = 22;
  const upDist = 6.4;
  const cosP = Math.cos(chasePitch);
  const dx = -Math.sin(ac.yaw) * cosP * backDist;
  const dz = -Math.cos(ac.yaw) * cosP * backDist;
  const dy = upDist - Math.sin(chasePitch) * backDist * 0.45;

  return {
    x: ac.x + dx,
    y: Math.max(6.5, ac.y + dy),
    z: ac.z + dz,
    yaw: ac.yaw,
    pitch: chasePitch,
    roll: chaseRoll,
    fov,
    aspect,
    mode: 'chase',
  };
}

export function renderScene(ctx, world, ac, missionProgress, cam, width, height, timeSec) {
  ctx.save();

  // Subtle crash shake
  const shake = ac.crashed ? 0 : ac.stallFactor * 3.2;
  if (shake > 0.2) {
    ctx.translate(
      Math.sin(timeSec * 47) * shake,
      Math.cos(timeSec * 53) * shake
    );
  }

  renderSkyAndCelestial(ctx, world, cam, width, height, timeSec);
  renderSeaAndHorizon(ctx, world, cam, width, height, timeSec);
  renderWorldGeometry(ctx, world, ac, missionProgress, cam, width, height, timeSec);
  renderParticles(ctx, ac, cam, width, height);

  if (cam.mode === 'chase') {
    renderNightwingAircraft(ctx, ac, width, height, timeSec);
  } else {
    renderCockpitCanopy(ctx, ac, width, height, timeSec);
  }

  ctx.restore();
}

function renderSkyAndCelestial(ctx, world, cam, width, height, timeSec) {
  // Compute screen tilt from camera roll for horizon angle
  const roll = cam.roll;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const f = (height * 0.5) / Math.tan(cam.fov * 0.5);

  // Horizon Y at screen center
  const horizonOffsetY = Math.tan(cam.pitch) * f;
  const midX = width * 0.5;
  const midY = height * 0.5 + horizonOffsetY;

  // Rich indigo-cobalt night sky gradient tilted with roll
  const gx0 = midX + sinR * 80;
  const gy0 = midY - cosR * 80;
  const gx1 = midX - sinR * 120;
  const gy1 = midY + cosR * 140;
  const grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
  grad.addColorStop(0.0, '#07122b');
  grad.addColorStop(0.55, '#122c58');
  grad.addColorStop(0.88, '#214b7a');
  grad.addColorStop(1.0, '#2f6491');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Bright moonlight sky halo around moon direction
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
    const rHalo = clamp(moonProj.scale * 720, 220, 820);
    const halo = ctx.createRadialGradient(
      moonProj.x,
      moonProj.y,
      8,
      moonProj.x,
      moonProj.y,
      rHalo
    );
    halo.addColorStop(0, 'rgba(210, 238, 255, 0.36)');
    halo.addColorStop(0.22, 'rgba(130, 195, 255, 0.18)');
    halo.addColorStop(0.55, 'rgba(70, 145, 225, 0.08)');
    halo.addColorStop(1, 'rgba(20, 50, 100, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
  }

  // Projected 3D starfield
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
    if (!sp) continue;
    if (sp.x < -10 || sp.x > width + 10 || sp.y < -10 || sp.y > height + 10) continue;
    // Keep stars above horizon
    const dx = sp.x - midX;
    const dy = sp.y - midY;
    const signedH = -dx * sinR - dy * cosR;
    if (signedH < -15) continue;

    const tw = 0.68 + 0.32 * Math.sin(timeSec * 2.4 + s.twinkle);
    ctx.globalAlpha = s.alpha * tw;
    ctx.fillStyle = s.color;
    const r = s.mag * 0.65;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Large detailed luminous full moon
  if (moonProj && moonProj.x > -120 && moonProj.x < width + 120 && moonProj.y > -120 && moonProj.y < height + 120) {
    const mr = clamp(moonProj.scale * 112, 34, 76);
    const mg = ctx.createRadialGradient(
      moonProj.x - mr * 0.25,
      moonProj.y - mr * 0.25,
      mr * 0.15,
      moonProj.x,
      moonProj.y,
      mr
    );
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.68, '#e2f3ff');
    mg.addColorStop(0.92, '#b7dcff');
    mg.addColorStop(1, '#87b8e8');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(moonProj.x, moonProj.y, mr, 0, Math.PI * 2);
    ctx.fill();

    // Subtle lunar maria craters
    ctx.fillStyle = 'rgba(130, 168, 206, 0.24)';
    const craters = [
      [-0.28, -0.18, 0.24],
      [0.22, 0.14, 0.2],
      [-0.05, 0.34, 0.15],
      [0.34, -0.32, 0.12],
    ];
    for (const [cx, cy, cr] of craters) {
      ctx.beginPath();
      ctx.arc(moonProj.x + cx * mr, moonProj.y + cy * mr, cr * mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distant moonlit cloud bank silhouettes (soft gradient, no harsh outlines)
  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(-roll);
  const cloudShift = ((cam.yaw * 190) % 1400 + 1400) % 1400;
  for (let i = -3; i <= 5; i++) {
    const bx = i * 340 - cloudShift * 0.6;
    const by = -42 - ((i * 37) & 31);
    const cg = ctx.createRadialGradient(bx, by, 12, bx, by, 140);
    cg.addColorStop(0, 'rgba(42, 82, 132, 0.42)');
    cg.addColorStop(1, 'rgba(22, 46, 82, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(bx, by, 155, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderSeaAndHorizon(ctx, world, cam, width, height, timeSec) {
  const roll = cam.roll;
  const f = (height * 0.5) / Math.tan(cam.fov * 0.5);
  const horizonOffsetY = Math.tan(cam.pitch) * f;
  const midX = width * 0.5;
  const midY = height * 0.5 + horizonOffsetY;

  // Fill lower half below horizon plane with deep moonlit ocean
  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(-roll);

  const seaGrad = ctx.createLinearGradient(0, 0, 0, height * 1.15);
  seaGrad.addColorStop(0.0, '#14365c');
  seaGrad.addColorStop(0.08, '#0e2749');
  seaGrad.addColorStop(0.45, '#091b36');
  seaGrad.addColorStop(1.0, '#051024');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(-width * 2, 0, width * 4, height * 3);

  // Crisp horizon rim line for unmistakable flight attitude reference
  ctx.strokeStyle = 'rgba(125, 200, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-width * 2, 0);
  ctx.lineTo(width * 2, 0);
  ctx.stroke();

  // Moonlight specular reflection track on the sea
  const moonDist = 4200;
  const mp = projectWorldPoint(
    cam.x + world.moonDir.dx * moonDist,
    0,
    cam.z + world.moonDir.dz * moonDist,
    { ...cam, pitch: cam.pitch },
    width,
    height,
    cam.fov,
    40
  );
  if (mp) {
    const seaOffX = mp.x - midX;
    const seaOffY = mp.y - midY;
    // Transform back into unrotated sea coords
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const lx = seaOffX * cosR + seaOffY * sinR;
    const trackGrad = ctx.createLinearGradient(lx, 0, lx, height * 0.85);
    trackGrad.addColorStop(0.0, 'rgba(180, 225, 255, 0.34)');
    trackGrad.addColorStop(0.35, 'rgba(110, 180, 245, 0.14)');
    trackGrad.addColorStop(1.0, 'rgba(40, 90, 160, 0)');
    ctx.fillStyle = trackGrad;
    ctx.beginPath();
    ctx.moveTo(lx - 35, 0);
    ctx.lineTo(lx + 35, 0);
    ctx.lineTo(lx + 210, height * 0.9);
    ctx.lineTo(lx - 210, height * 0.9);
    ctx.closePath();
    ctx.fill();
  }

  // 3D perspective moonlit sea shimmer sparkles projected onto sea surface Y = 0
  for (let i = 0; i < 68; i++) {
    const row = (i % 17) + 1;
    const forwardDist = 65 + row * 115 + ((i * 37) % 60);
    const lateralBase = ((Math.sin(i * 12.7) * 0.5 + 0.5) - 0.5) * (140 + row * 62);
    const mx = world.moonDir.dx;
    const mz = world.moonDir.dz;
    const mlen = Math.hypot(mx, mz) || 1;
    const dirX = mx / mlen;
    const dirZ = mz / mlen;
    const wx = cam.x + dirX * forwardDist - dirZ * lateralBase;
    const wz = cam.z + dirZ * forwardDist + dirX * lateralBase;
    const sp = projectWorldPoint(wx, 0.5, wz, cam, width, height, cam.fov, 18);
    if (!sp || sp.x < -40 || sp.x > width + 40 || sp.y < -40 || sp.y > height + 40) continue;
    const shimmer = 0.45 + 0.55 * Math.sin(timeSec * 3.1 + i * 1.7);
    const len = clamp(sp.scale * (16 + (i % 5) * 7), 4, 38);
    const thick = clamp(sp.scale * 1.1, 1, 2.8);
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(-roll);
    ctx.fillStyle = `rgba(185, 232, 255, ${0.14 + shimmer * 0.28})`;
    ctx.fillRect(-len * 0.5, -thick * 0.5, len, thick);
    ctx.restore();
  }

  ctx.restore();
}

function renderWorldGeometry(ctx, world, ac, missionProgress, cam, width, height, timeSec) {
  const drawList = [];

  // 1. Terrain island quads
  const maxTerrainDist = 4600;
  for (let i = 0; i < world.quads.length; i++) {
    const q = world.quads[i];
    const dx = q.cx - cam.x;
    const dz = q.cz - cam.z;
    if (dx * dx + dz * dz > maxTerrainDist * maxTerrainDist) continue;

    const camPts = [
      worldToCameraSpace(q.pts[0].x - cam.x, q.pts[0].y - cam.y, q.pts[0].z - cam.z, cam),
      worldToCameraSpace(q.pts[1].x - cam.x, q.pts[1].y - cam.y, q.pts[1].z - cam.z, cam),
      worldToCameraSpace(q.pts[2].x - cam.x, q.pts[2].y - cam.y, q.pts[2].z - cam.z, cam),
      worldToCameraSpace(q.pts[3].x - cam.x, q.pts[3].y - cam.y, q.pts[3].z - cam.z, cam),
    ];
    const clipped = clipPolygonNear(camPts, NEAR);
    if (clipped.length < 3) continue;

    let sumZ = 0;
    const proj = [];
    let onScreen = false;
    for (let k = 0; k < clipped.length; k++) {
      sumZ += clipped[k].z;
      const p = projectCameraPoint(clipped[k], width, height, cam.fov, NEAR);
      if (p) {
        proj.push(p);
        if (p.x > -120 && p.x < width + 120 && p.y > -120 && p.y < height + 120) onScreen = true;
      }
    }
    if (proj.length < 3 || !onScreen) continue;
    drawList.push({ type: 'quad', z: sumZ / clipped.length, proj, q });
  }

  // 2. Glowing lava streams on Mount Vespera
  for (const flow of world.lavaFlows) {
    const camPts = flow.map((pt) => worldToCameraSpace(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z, cam));
    for (let k = 0; k < camPts.length - 1; k++) {
      const seg = clipSegmentNear(camPts[k], camPts[k + 1], NEAR);
      if (!seg) continue;
      const a = projectCameraPoint(seg[0], width, height, cam.fov, NEAR);
      const b = projectCameraPoint(seg[1], width, height, cam.fov, NEAR);
      if (!a || !b) continue;
      const avgZ = (a.z + b.z) * 0.5;
      drawList.push({ type: 'lava', z: avgZ - 2, a, b, pulse: 0.8 + 0.2 * Math.sin(timeSec * 4 + k) });
    }
  }

  // 3. Volcanic caldera smoke & ember glow
  for (const puff of world.smokePlumes) {
    const py = puff.baseY + ((timeSec * 16 + puff.phase * 22) % 170);
    const px = puff.x + Math.sin(timeSec * 0.7 + puff.phase) * 26;
    const p = projectWorldPoint(px, py, puff.z, cam, width, height, cam.fov, NEAR);
    if (!p || p.x < -200 || p.x > width + 200 || p.y < -200 || p.y > height + 200) continue;
    drawList.push({ type: 'smoke', z: p.z - 4, p, puff, py });
  }

  // 4. Harbor city buildings with glowing windows
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    const d2 = (b.x - cam.x) ** 2 + (b.z - cam.z) ** 2;
    if (d2 > 3600 * 3600) continue;
    const baseC = worldToCameraSpace(b.x - cam.x, b.y - cam.y, b.z - cam.z, cam);
    if (baseC.z < NEAR || baseC.z > 3600) continue;
    const topC = worldToCameraSpace(b.x - cam.x, b.y + b.h - cam.y, b.z - cam.z, cam);
    const pBase = projectCameraPoint(baseC, width, height, cam.fov, NEAR);
    const pTop = projectCameraPoint(topC, width, height, cam.fov, NEAR);
    if (!pBase || !pTop) continue;
    if (pBase.x < -90 || pBase.x > width + 90 || pBase.y < -90 || pBase.y > height + 90) continue;
    drawList.push({ type: 'building', z: baseC.z - 3, b, pBase, pTop, idx: i });
  }

  // 5. Scattered harbor & pier lights
  for (const l of world.cityLights) {
    const p = projectWorldPoint(l.x, l.y, l.z, cam, width, height, cam.fov, NEAR);
    if (!p || p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) continue;
    drawList.push({ type: 'cityLight', z: p.z - 2, p, l });
  }

  // 6. Lighthouse rotating beam on Beacon Reef
  const lhTop = projectWorldPoint(
    world.lighthouse.x,
    world.lighthouse.y + world.lighthouse.towerHeight,
    world.lighthouse.z,
    cam,
    width,
    height,
    cam.fov,
    NEAR
  );
  if (lhTop) {
    drawList.push({ type: 'lighthouse', z: lhTop.z - 6, p: lhTop, lh: world.lighthouse });
  }

  // 6b. Harbor piers & breakwaters with warm deck edge lights
  for (const pier of world.piers) {
    const p0 = projectWorldPoint(pier.x0, pier.y, pier.z0, cam, width, height, cam.fov, NEAR);
    const p1 = projectWorldPoint(pier.x1, pier.y, pier.z1, cam, width, height, cam.fov, NEAR);
    if (!p0 || !p1) continue;
    drawList.push({ type: 'pier', z: Math.min(p0.z, p1.z) - 6, p0, p1 });
  }

  // 7. Cargo ships
  for (const sh of world.ships) {
    const p = projectWorldPoint(sh.x, sh.y, sh.z, cam, width, height, cam.fov, NEAR);
    if (!p || p.x < -80 || p.x > width + 80 || p.y < -80 || p.y > height + 80) continue;
    drawList.push({ type: 'ship', z: p.z - 4, p, sh });
  }

  // 8. Illuminated runways (rendered above underlying island plateau so runway is never occluded)
  for (const rwy of RUNWAYS) {
    const midX = (rwy.x0 + rwy.x1) * 0.5;
    const midZ = (rwy.z0 + rwy.z1) * 0.5;
    const p = projectWorldPoint(midX, rwy.elevation, midZ, cam, width, height, cam.fov, 4);
    if (p) {
      drawList.push({ type: 'runway', z: -9999, rwy });
    }
  }

  // 9. Mission navigation rings (3D glowing torus)
  const rings = missionProgress.def.rings;
  const nextIdx = missionProgress.nextRingIndex;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const p = projectWorldPoint(r.x, r.y, r.z, cam, width, height, cam.fov, 12);
    if (!p) continue;
    const isCleared = i < nextIdx;
    const isActive = i === nextIdx;
    const isNext = i === nextIdx + 1;
    if (isCleared && i < nextIdx - 1) continue; // Keep scene uncluttered behind pilot
    drawList.push({
      type: 'ring',
      z: p.z - 15,
      ring: r,
      idx: i,
      p,
      cam,
      width,
      height,
      isActive,
      isCleared,
      isNext,
    });
  }

  // Painter's algorithm: farthest to nearest
  drawList.sort((a, b) => b.z - a.z);

  for (let i = 0; i < drawList.length; i++) {
    const item = drawList[i];
    switch (item.type) {
      case 'quad':
        drawTerrainQuad(ctx, item);
        break;
      case 'lava':
        drawLavaSegment(ctx, item);
        break;
      case 'smoke':
        drawSmokePuff(ctx, item);
        break;
      case 'building':
        drawLitBuilding(ctx, item, timeSec);
        break;
      case 'cityLight':
        drawCityLight(ctx, item);
        break;
      case 'lighthouse':
        drawLighthouse(ctx, item, cam, width, height, timeSec);
        break;
      case 'ship':
        drawCargoShip(ctx, item);
        break;
      case 'pier':
        drawHarborPier(ctx, item);
        break;
      case 'runway':
        drawIlluminatedRunway(ctx, item.rwy, ac, cam, width, height, timeSec);
        break;
      case 'ring':
        drawNavigationRing(ctx, item, rings, timeSec);
        break;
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
  ctx.lineWidth = q.avgH < 3 ? 1.3 : 0.75;
  ctx.stroke();
}

function drawLavaSegment(ctx, item) {
  const { a, b, pulse } = item;
  const w = clamp((a.scale + b.scale) * 5.5, 2.5, 18);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(255, 76, 20, ${0.48 * pulse})`;
  ctx.lineWidth = w * 2.4;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 198, 72, ${0.95 * pulse})`;
  ctx.lineWidth = w * 0.95;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

function drawSmokePuff(ctx, item) {
  const { p, puff } = item;
  const r = clamp(p.scale * puff.radius, 10, 95);
  const heat = clamp(1 - (puff.baseY - 540) / 200, 0, 1);
  ctx.save();
  ctx.globalAlpha = 0.28 + heat * 0.2;
  const g = ctx.createRadialGradient(p.x, p.y, r * 0.15, p.x, p.y, r);
  if (heat > 0.35) {
    g.addColorStop(0, 'rgba(255, 130, 58, 0.72)');
    g.addColorStop(0.55, 'rgba(92, 66, 86, 0.48)');
    g.addColorStop(1, 'rgba(40, 48, 72, 0)');
  } else {
    g.addColorStop(0, 'rgba(76, 92, 122, 0.55)');
    g.addColorStop(1, 'rgba(32, 46, 72, 0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLitBuilding(ctx, item, timeSec) {
  const { b, pBase, pTop, idx } = item;
  const w = clamp(pBase.scale * b.w * 0.95, 2.5, 85);
  const h = Math.max(2.5, pBase.y - pTop.y);
  const x0 = pBase.x - w * 0.5;
  const y0 = pTop.y;

  // Building silhouette against night sky
  ctx.fillStyle = '#111f38';
  ctx.fillRect(x0, y0, w, h);

  // Roof highlight catching moonlight
  ctx.fillStyle = '#25446b';
  ctx.fillRect(x0, y0, w, Math.max(1.5, h * 0.14));

  // Illuminated warm windows
  if (w >= 4 && h >= 5) {
    ctx.fillStyle = b.accent;
    const cols = w > 14 ? 3 : 2;
    const rows = h > 16 ? 4 : 2;
    const ww = Math.max(1.4, w / (cols * 2.2));
    const wh = Math.max(1.4, h / (rows * 2.2));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (((idx * 13 + r * 7 + c * 5) % 10) > 3) {
          ctx.globalAlpha = 0.65 + ((idx + r + c) % 3) * 0.16;
          ctx.fillRect(
            x0 + w * 0.16 + c * (w * 0.72) / cols,
            y0 + h * 0.2 + r * (h * 0.72) / rows,
            ww,
            wh
          );
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // Red aviation obstruction beacon on tallest towers
  if (b.isTower && Math.sin(timeSec * 4.5 + idx) > 0.1) {
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.arc(pTop.x, pTop.y - 1.5, clamp(w * 0.16, 2, 5.5), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCityLight(ctx, item) {
  const { p, l } = item;
  const r = clamp(p.scale * 6.5, 1.4, 5.5);
  ctx.save();
  ctx.fillStyle = l.color;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLighthouse(ctx, item, cam, width, height, timeSec) {
  const { p, lh } = item;
  const base = projectWorldPoint(lh.x, lh.y, lh.z, cam, width, height, cam.fov, NEAR);
  if (!base) return;
  const w = clamp(base.scale * 10, 4, 24);
  ctx.strokeStyle = '#d9e7f5';
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();

  // Rotating light beam cone
  const beamAng = timeSec * 1.1;
  const dx = Math.cos(beamAng) * 320;
  const dz = Math.sin(beamAng) * 320;
  const p1 = projectWorldPoint(lh.x + dx * 0.92 - dz * 0.14, lh.y + lh.towerHeight - 10, lh.z + dz * 0.92 + dx * 0.14, cam, width, height, cam.fov, NEAR);
  const p2 = projectWorldPoint(lh.x + dx * 0.92 + dz * 0.14, lh.y + lh.towerHeight - 10, lh.z + dz * 0.92 - dx * 0.14, cam, width, height, cam.fov, NEAR);
  if (p1 && p2) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 240, 175, 0.24)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Lantern glow
  const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, clamp(w * 2.4, 8, 34));
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.4, '#ffe78c');
  glow.addColorStop(1, 'rgba(255, 210, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, clamp(w * 2.4, 8, 34), 0, Math.PI * 2);
  ctx.fill();
}

function drawCargoShip(ctx, item) {
  const { p, sh } = item;
  const w = clamp(p.scale * sh.len, 10, 90);
  const h = clamp(p.scale * 10, 4, 26);
  ctx.save();
  ctx.fillStyle = '#0d182a';
  ctx.fillRect(p.x - w * 0.5, p.y - h * 0.5, w, h * 0.5);
  // Deck lights & wake glow
  ctx.fillStyle = '#ffcf66';
  ctx.fillRect(p.x - w * 0.36, p.y - h * 0.7, w * 0.22, h * 0.22);
  ctx.fillStyle = '#5ef2ff';
  ctx.fillRect(p.x + w * 0.3, p.y - h * 0.55, Math.max(2, w * 0.08), Math.max(2, h * 0.2));
  ctx.strokeStyle = 'rgba(120, 195, 255, 0.3)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.7, p.y + 2);
  ctx.lineTo(p.x + w * 0.7, p.y + 2);
  ctx.stroke();
  ctx.restore();
}

function drawHarborPier(ctx, item) {
  const { p0, p1 } = item;
  ctx.save();
  ctx.strokeStyle = '#233856';
  ctx.lineWidth = clamp((p0.scale + p1.scale) * 10, 2.5, 14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 200, 95, 0.78)';
  ctx.lineWidth = clamp((p0.scale + p1.scale) * 1.5, 1.4, 3.8);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();

  ctx.fillStyle = '#ffe8a3';
  for (const pt of [p0, p1]) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, clamp(pt.scale * 4.2, 2.2, 6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIlluminatedRunway(ctx, rwy, ac, cam, width, height, timeSec) {
  const y = rwy.elevation;
  const hw = rwy.width * 0.5;
  const minX = Math.min(rwy.x0, rwy.x1);
  const maxX = Math.max(rwy.x0, rwy.x1);
  const minZ = rwy.z0 - hw;
  const maxZ = rwy.z0 + hw;

  // Runway pavement quad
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
  ctx.fillStyle = '#172233';
  ctx.fill();
  ctx.strokeStyle = 'rgba(170, 220, 255, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Dashed illuminated centerline
  const dashCount = 16;
  for (let i = 0; i < dashCount; i++) {
    const t0 = (i + 0.2) / dashCount;
    const t1 = (i + 0.62) / dashCount;
    const pA = projectWorldPoint(lerp(rwy.x0, rwy.x1, t0), y + 0.3, rwy.z0, cam, width, height, cam.fov, 4);
    const pB = projectWorldPoint(lerp(rwy.x0, rwy.x1, t1), y + 0.3, rwy.z0, cam, width, height, cam.fov, 4);
    if (pA && pB) {
      ctx.strokeStyle = '#eef8ff';
      ctx.lineWidth = clamp((pA.scale + pB.scale) * 0.9, 1.6, 7);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
  }

  // Approach strobe sequence (leading into landing threshold from approach end)
  const threshX = rwy.id === 'RWY-27' ? rwy.x0 : rwy.x1;
  const landDirX = rwy.id === 'RWY-27' ? 1 : -1;
  const activeStrobe = Math.floor(timeSec * 10) % 6;
  for (let s = 1; s <= 6; s++) {
    const sx = threshX + landDirX * (s * 38);
    const sp = projectWorldPoint(sx, y - 2 + s * 0.7, rwy.z0, cam, width, height, cam.fov, 4);
    if (!sp) continue;
    const lit = (6 - s) === activeStrobe;
    const rad = clamp(sp.scale * (lit ? 10 : 5.5), 2.8, lit ? 10 : 6);
    ctx.fillStyle = lit ? '#ffffff' : 'rgba(180, 230, 255, 0.58)';
    if (lit) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad * 2.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(120, 230, 255, 0.42)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
    }
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // PAPI lights on left of active threshold (4 lights white/red based on glide slope)
  const distToThresh = Math.hypot(ac.x - threshX, ac.z - rwy.z0);
  const elevDeg = Math.atan2(ac.y - y, Math.max(40, distToThresh)) * (180 / Math.PI);
  for (let k = 0; k < 4; k++) {
    const px = threshX - landDirX * 35;
    const pz = rwy.z0 + hw + 14 + k * 8;
    const pp = projectWorldPoint(px, y + 1.5, pz, cam, width, height, cam.fov, 4);
    if (!pp) continue;
    const whiteThreshold = 2.2 + k * 0.9;
    const isWhite = elevDeg > whiteThreshold;
    const col = isWhite ? '#fff6d6' : '#ff3c48';
    const pr = clamp(pp.scale * 5.0, 2.5, 7);
    ctx.fillStyle = isWhite ? 'rgba(255, 245, 200, 0.42)' : 'rgba(255, 60, 72, 0.42)';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, pr * 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Runway edge lights (crisp white-blue with soft halo)
  const edgeCount = 20;
  for (let i = 0; i <= edgeCount; i++) {
    const t = i / edgeCount;
    const ex = lerp(rwy.x0, rwy.x1, t);
    const isThresh = i === 0 || i === edgeCount;
    const isEnd = rwy.id === 'RWY-27' ? i === 0 : i === edgeCount;
    for (const side of [-1, 1]) {
      const ez = rwy.z0 + side * (hw + 1.2);
      const ep = projectWorldPoint(ex, y + 0.6, ez, cam, width, height, cam.fov, 4);
      if (!ep) continue;
      const col = isThresh ? (isEnd ? '#ff4555' : '#55ff9c') : '#ddf4ff';
      const rad = clamp(ep.scale * 2.6, 1.6, 5.2);
      ctx.fillStyle = isThresh
        ? isEnd ? 'rgba(255, 69, 85, 0.35)' : 'rgba(85, 255, 156, 0.35)'
        : 'rgba(160, 225, 255, 0.32)';
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, rad * 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, rad * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Threshold runway number painted flat on asphalt near landing threshold
  const numX = lerp(rwy.x0, rwy.x1, rwy.id === 'RWY-27' ? 0.14 : 0.86);
  const numP = projectWorldPoint(numX, y + 0.4, rwy.z0, cam, width, height, cam.fov, 10);
  if (numP && numP.scale > 0.28) {
    ctx.fillStyle = 'rgba(240, 248, 255, 0.85)';
    ctx.font = `700 ${clamp(numP.scale * 14, 11, 34)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rwy.number, numP.x, numP.y);
  }

  ctx.restore();
}

function drawNavigationRing(ctx, item, allRings, timeSec) {
  const { ring, p, idx, cam, width, height, isActive, isCleared, isNext } = item;
  const prev = idx > 0 ? allRings[idx - 1] : { x: ring.x - 220, y: ring.y, z: ring.z - 40 };
  const next = idx < allRings.length - 1 ? allRings[idx + 1] : { x: ring.x + 240, y: ring.y - 25, z: ring.z - 10 };

  // Ring plane perpendicular to corridor tangent
  let tx = next.x - prev.x;
  let ty = next.y - prev.y;
  let tz = next.z - prev.z;
  const tlen = Math.hypot(tx, ty, tz) || 1;
  tx /= tlen; ty /= tlen; tz /= tlen;

  let rx = tz;
  let ry = 0;
  let rz = -tx;
  const rlen = Math.hypot(rx, rz) || 1;
  rx /= rlen; rz /= rlen;

  const ux = ty * rz - tz * ry;
  const uy = tz * rx - tx * rz;
  const uz = tx * ry - ty * rx;

  const segments = 36;
  const halfThick = ring.radius * 0.13;
  const colorBright = isActive ? '#52f7ff' : isCleared ? '#5effb0' : isNext ? '#ffbd4a' : '#d8963b';
  const colorGlow = isActive
    ? 'rgba(82, 247, 255, 0.34)'
    : isCleared
      ? 'rgba(94, 255, 176, 0.18)'
      : 'rgba(255, 189, 74, 0.22)';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Draw each clipped 3D ring quad segment
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const o0 = { x: ring.x + (rx * c0 + ux * s0) * ring.radius, y: ring.y + (ry * c0 + uy * s0) * ring.radius, z: ring.z + (rz * c0 + uz * s0) * ring.radius };
    const o1 = { x: ring.x + (rx * c1 + ux * s1) * ring.radius, y: ring.y + (ry * c1 + uy * s1) * ring.radius, z: ring.z + (rz * c1 + uz * s1) * ring.radius };
    const i1 = { x: ring.x + (rx * c1 + ux * s1) * (ring.radius - halfThick), y: ring.y + (ry * c1 + uy * s1) * (ring.radius - halfThick), z: ring.z + (rz * c1 + uz * s1) * (ring.radius - halfThick) };
    const i0 = { x: ring.x + (rx * c0 + ux * s0) * (ring.radius - halfThick), y: ring.y + (ry * c0 + uy * s0) * (ring.radius - halfThick), z: ring.z + (rz * c0 + uz * s0) * (ring.radius - halfThick) };

    const camQuad = [o0, o1, i1, i0].map((v) => worldToCameraSpace(v.x - cam.x, v.y - cam.y, v.z - cam.z, cam));
    const clipped = clipPolygonNear(camQuad, 8);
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

  // 4 pulsing corner beacons on active ring
  if (isActive) {
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 6.5);
    for (let q = 0; q < 4; q++) {
      const ang = (q * Math.PI) / 2 + Math.PI / 4;
      const bx = ring.x + (rx * Math.cos(ang) + ux * Math.sin(ang)) * ring.radius;
      const by = ring.y + (ry * Math.cos(ang) + uy * Math.sin(ang)) * ring.radius;
      const bz = ring.z + (rz * Math.cos(ang) + uz * Math.sin(ang)) * ring.radius;
      const bp = projectWorldPoint(bx, by, bz, cam, width, height, cam.fov, 8);
      if (!bp) continue;
      const rad = clamp(bp.scale * 9, 3, 10) * pulse;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, rad * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(82, 247, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, rad * 1.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Floating target label above active ring (using exact 3D distance matching HUD)
    const lr = clamp(p.scale * ring.radius, 16, 230);
    const ly = clamp(p.y - lr - 28, 48, height - 80);
    const exactDist = Math.round(Math.hypot(ring.x - cam.x, ring.y - cam.y, ring.z - cam.z));
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const label = `RING ${idx + 1}/8 · ${ring.label} · ${exactDist} M`;
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(6, 16, 36, 0.82)';
    ctx.fillRect(clamp(p.x - tw * 0.5, 8, width - tw - 8), ly - 18, tw, 22);
    ctx.strokeStyle = 'rgba(82, 247, 255, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(clamp(p.x - tw * 0.5, 8, width - tw - 8), ly - 18, tw, 22);
    ctx.fillStyle = '#7ff8ff';
    ctx.fillText(label, clamp(p.x, tw * 0.5 + 8, width - tw * 0.5 - 8), ly);
  }

  ctx.restore();
}

function renderParticles(ctx, ac, cam, width, height) {
  if (!ac.particles.length) return;
  ctx.save();
  for (const pt of ac.particles) {
    const p = projectWorldPoint(pt.x, pt.y, pt.z, cam, width, height, cam.fov, 4);
    if (!p) continue;
    const alpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    const r = clamp(p.scale * pt.size, 2, 22);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Custom 3D airframe model: NW-7 Nightwing twin-engine courier
// Projected smoothly in chase view so aircraft looks large, built, and alive.
function renderNightwingAircraft(ctx, ac, width, height, timeSec) {
  const cx = width * 0.5;
  const cy = height * 0.69;
  // Subtle responsive airframe offset relative to camera motion (never fights pilot)
  const pitchShift = clamp((ac.pitch - 0.03) * 120, -24, 24);
  const rollVisual = clamp((ac.roll - ac.roll * 0.42) * 0.95, -0.65, 0.65);
  const scale = clamp(width / 1280, 0.72, 1.25) * 1.16;

  ctx.save();
  ctx.translate(cx, cy + pitchShift);
  ctx.scale(scale, scale);
  ctx.rotate(rollVisual * 0.55);

  const poly = (pts, fill, stroke = null, lw = 1.4) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  // Twin turbine exhaust / afterburner glow reacting to throttle
  const tGlow = 0.4 + ac.throttle * 0.9;
  const flicker = 0.85 + 0.15 * Math.sin(timeSec * 48);
  for (const ex of [-28, 28]) {
    const grad = ctx.createRadialGradient(ex, 26, 2, ex, 36, 28 * tGlow * flicker);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.32, ac.throttle > 0.82 ? '#62e8ff' : '#ffbe47');
    grad.addColorStop(0.68, 'rgba(255, 120, 38, 0.65)');
    grad.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(ex, 35, 10 * tGlow, 20 * tGlow * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizontal stabilizer (tailplane)
  poly(
    [[-54, 32], [54, 32], [44, 42], [-44, 42]],
    '#2b466c',
    '#6ea4d6',
    1.4
  );

  // Main swept wings (large, sleek, moonlit top skin with metallic depth)
  const wingTopGrad = ctx.createLinearGradient(0, -14, 0, 26);
  wingTopGrad.addColorStop(0, '#9ec7eb');
  wingTopGrad.addColorStop(0.45, '#4a709e');
  wingTopGrad.addColorStop(1, '#1e3454');
  poly(
    [
      [-148, 6],
      [-136, -6],
      [-26, -12],
      [26, -12],
      [136, -6],
      [148, 6],
      [52, 20],
      [-52, 20],
    ],
    wingTopGrad,
    '#8fc2eb',
    1.6
  );

  // Wing leading-edge specular highlight & amber wingtip stripes
  ctx.strokeStyle = '#ffe08a';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-145, 2); ctx.lineTo(-122, 0);
  ctx.moveTo(145, 2); ctx.lineTo(122, 0);
  ctx.stroke();

  // Twin engine nacelles
  for (const nx of [-28, 28]) {
    const nacGrad = ctx.createLinearGradient(nx - 10, 0, nx + 10, 0);
    nacGrad.addColorStop(0, '#264160');
    nacGrad.addColorStop(0.5, '#8cb4db');
    nacGrad.addColorStop(1, '#1d304d');
    poly(
      [
        [nx - 9, -14],
        [nx + 9, -14],
        [nx + 11, 28],
        [nx + 7, 32],
        [nx - 7, 32],
        [nx - 11, 28],
      ],
      nacGrad,
      '#6998c7',
      1.3
    );
    // Turbine core ring
    ctx.fillStyle = '#0c1628';
    ctx.beginPath();
    ctx.ellipse(nx, 31, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central fuselage (sculpted 3D feel with moonlit spine)
  const fusGrad = ctx.createLinearGradient(-16, 0, 16, 0);
  fusGrad.addColorStop(0, '#213754');
  fusGrad.addColorStop(0.38, '#b8d8f5');
  fusGrad.addColorStop(0.55, '#6d97c4');
  fusGrad.addColorStop(1, '#1a2d49');
  poly(
    [
      [0, -52],
      [12, -32],
      [15, 2],
      [11, 34],
      [6, 44],
      [-6, 44],
      [-11, 34],
      [-15, 2],
      [-12, -32],
    ],
    fusGrad,
    '#a3cef0',
    1.4
  );

  // Tinted illuminated cockpit canopy
  poly(
    [
      [0, -46],
      [8, -32],
      [9, -16],
      [-9, -16],
      [-8, -32],
    ],
    '#163b63',
    '#5ef2ff',
    1.2
  );
  ctx.fillStyle = 'rgba(130, 230, 255, 0.35)';
  ctx.fillRect(-4, -32, 3, 12);

  // Vertical tail fin with night-operations stripe
  poly(
    [
      [-4, 16],
      [4, 16],
      [5, 42],
      [0, 46],
      [-5, 42],
    ],
    '#385c87',
    '#9fc8eb',
    1.3
  );
  ctx.strokeStyle = '#ffbe47';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.lineTo(0, 36);
  ctx.stroke();

  // Landing gear (deployed clearly below nacelles & nose when gearDown)
  if (ac.gearAnim > 0.05) {
    const gy = ac.gearAnim * 26;
    const wheels = [
      [-38, 16, 8.5],
      [38, 16, 8.5],
      [0, -2, 7.0],
    ];
    for (const [wx, wy, wr] of wheels) {
      const baseY = wy + gy;
      // Metallic oleo strut
      ctx.strokeStyle = '#d6e6f7';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx, baseY);
      ctx.stroke();
      // Tire + silver hub catching moonlight
      ctx.fillStyle = '#0c121c';
      ctx.beginPath();
      ctx.ellipse(wx, baseY, wr, wr * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6f89a6';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#b8d2eb';
      ctx.beginPath();
      ctx.arc(wx, baseY, wr * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Wingtip navigation lights: Port Red (left), Starboard Green (right), White Strobe
  const strobeOn = Math.sin(timeSec * 9.5) > 0.82;
  const drawNavLamp = (x, y, col, glowCol, r) => {
    const g = ctx.createRadialGradient(x, y, 1, x, y, r * 3.2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, col);
    g.addColorStop(1, glowCol);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.75, 0, Math.PI * 2);
    ctx.fill();
  };

  drawNavLamp(-146, 2, '#ff3b4d', 'rgba(255, 59, 77, 0)', 6.5);
  drawNavLamp(146, 2, '#42ff8c', 'rgba(66, 255, 140, 0)', 6.5);
  if (strobeOn) {
    drawNavLamp(-146, -2, '#ffffff', 'rgba(210, 240, 255, 0)', 7.5);
    drawNavLamp(146, -2, '#ffffff', 'rgba(210, 240, 255, 0)', 7.5);
  }
  // Red tail beacon
  if (Math.sin(timeSec * 5.2) > 0.2) {
    drawNavLamp(0, 46, '#ff3b4d', 'rgba(255, 59, 77, 0)', 4.8);
  }

  ctx.restore();
}

// Cockpit canopy frame & subtle windshield reflections in cockpit view
function renderCockpitCanopy(ctx, ac, width, height, timeSec) {
  ctx.save();
  const pillarGrad = ctx.createLinearGradient(0, 0, width, 0);
  pillarGrad.addColorStop(0, '#0b1526');
  pillarGrad.addColorStop(0.5, '#172b47');
  pillarGrad.addColorStop(1, '#0b1526');

  // Top visor arch
  ctx.fillStyle = pillarGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, 48);
  ctx.quadraticCurveTo(width * 0.5, 22, 0, 48);
  ctx.closePath();
  ctx.fill();

  // Left & right canopy A-pillars
  ctx.strokeStyle = '#1d3658';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(width * 0.08, 36);
  ctx.lineTo(width * 0.17, height * 0.72);
  ctx.moveTo(width * 0.92, 36);
  ctx.lineTo(width * 0.83, height * 0.72);
  ctx.stroke();

  // Subtle cyan HUD glow reflection across bottom windshield
  const refl = ctx.createLinearGradient(0, height * 0.55, 0, height);
  refl.addColorStop(0, 'rgba(94, 242, 255, 0)');
  refl.addColorStop(1, 'rgba(94, 242, 255, 0.08)');
  ctx.fillStyle = refl;
  ctx.fillRect(width * 0.16, height * 0.54, width * 0.68, height * 0.46);

  // Stall indicator lamp glowing on upper cockpit glare shield
  if (ac.stalled && Math.sin(timeSec * 14) > 0) {
    ctx.fillStyle = 'rgba(255, 65, 80, 0.9)';
    ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('STALL WARNING', width * 0.5, 38);
  }
  ctx.restore();
}

