// Illuminated glass-cockpit HUD (airspeed/altitude/heading tapes, flight director,
// ILS localizer/glideslope, target cue) and 6-dial backlit analog cockpit instrument panel.

import { clamp, DEG2RAD, RAD2DEG, wrapDeg } from './math3d.js';
import { FT_PER_M, FPM_PER_MPS, KTS_PER_MPS } from './flight-model.js';
import { sampleTerrainHeight } from './terrain.js';

export function renderHudAndInstruments(ctx, world, ac, progress, cam, width, height, timeSec, audioOn) {
  const speedKts = Math.hypot(ac.vx, ac.vy, ac.vz) * KTS_PER_MPS;
  const altFt = Math.max(0, ac.y * FT_PER_M);
  const groundElev = Math.max(0, sampleTerrainHeight(world, ac.x, ac.z));
  const aglFt = Math.max(0, (ac.y - groundElev) * FT_PER_M);
  const vsiFpm = ac.vy * FPM_PER_MPS;
  const hdgDeg = wrapDeg(ac.yaw * RAD2DEG);
  const bankDeg = ac.roll * RAD2DEG;
  const pitchDeg = ac.pitch * RAD2DEG;

  // Determine current target: active ring or Runway 27 Caldera Bay
  const rings = progress.def.rings;
  const nextRing = progress.nextRingIndex < rings.length ? rings[progress.nextRingIndex] : null;
  const destRunway = world.runways.find((r) => r.id === 'RWY-27');
  const target = nextRing
    ? { x: nextRing.x, y: nextRing.y, z: nextRing.z, name: `RING ${progress.nextRingIndex + 1}/8 · ${nextRing.label}`, isRunway: false }
    : { x: destRunway.x0 - 240, y: destRunway.elevation, z: destRunway.z0, name: 'CALDERA BAY · RWY 27', isRunway: true };

  const tDx = target.x - ac.x;
  const tDz = target.z - ac.z;
  const tDistM = Math.hypot(tDx, target.y - ac.y, tDz);
  const targetBearingDeg = wrapDeg(Math.atan2(tDx, tDz) * RAD2DEG);
  const bearingErr = ((targetBearingDeg - hdgDeg + 540) % 360) - 180;

  const isCockpit = cam.mode === 'cockpit';

  renderTopTelemetryBar(ctx, ac, progress, width, speedKts, hdgDeg, targetBearingDeg, timeSec, audioOn);
  renderFlightDirector(ctx, ac, width, height, pitchDeg, bankDeg, target, tDistM, bearingErr);
  renderSpeedTape(ctx, width, height, speedKts, isCockpit);
  renderAltitudeTape(ctx, width, height, altFt, aglFt, vsiFpm, isCockpit);

  if (isCockpit) {
    renderBacklitCockpitPanel(ctx, ac, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec);
  } else {
    renderBottomFlightBar(ctx, ac, progress, width, height, target, tDistM, hdgDeg, false, audioOn);
  }

  // Critical flight warnings banner
  if (ac.warningText) {
    const isCrit = ac.warningSeverity === 'critical';
    const flash = isCrit && Math.sin(timeSec * 10) < -0.2;
    const col = isCrit ? '#ff4d5e' : '#ffbd47';
    ctx.save();
    const bw = 420;
    const bx = (width - bw) * 0.5;
    const by = 72;
    ctx.fillStyle = flash ? 'rgba(130, 16, 28, 0.88)' : 'rgba(8, 18, 40, 0.84)';
    ctx.fillRect(bx, by, bw, 28);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx, by, bw, 28);
    ctx.fillStyle = col;
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ac.warningText, width * 0.5, by + 14);
    ctx.restore();
  }
}

function renderTopTelemetryBar(ctx, ac, progress, width, speedKts, hdgDeg, targetBearingDeg, timeSec, audioOn) {
  const barH = 54;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 14, 32, 0.80)';
  ctx.fillRect(0, 0, width, barH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, barH);
  ctx.lineTo(width, barH);
  ctx.stroke();

  // Left: Game title, mission, timer, score
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('VESPERA NIGHTWING', 18, 18);

  const sec = Math.floor(ac.elapsed);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  ctx.fillStyle = '#c2dcf5';
  ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    `${progress.def.code}  ·  TIME ${mm}:${ss}  ·  SCORE ${progress.score.toLocaleString('en-US')}`,
    18,
    39
  );

  // Center: Compass Heading Tape
  const tapeW = 340;
  const tapeX = (width - tapeW) * 0.5;
  const tapeY = 8;
  ctx.fillStyle = 'rgba(4, 10, 24, 0.88)';
  ctx.fillRect(tapeX, tapeY, tapeW, 38);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(tapeX, tapeY, tapeW, 38);

  const pxPerDeg = 3.1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(tapeX + 2, tapeY + 2, tapeW - 4, 34);
  ctx.clip();

  const startDeg = Math.floor((hdgDeg - 65) / 5) * 5;
  for (let d = startDeg; d <= hdgDeg + 65; d += 5) {
    const sx = tapeX + tapeW * 0.5 + (d - hdgDeg) * pxPerDeg;
    const norm = wrapDeg(d);
    const major = norm % 10 === 0;
    ctx.strokeStyle = major ? '#c8f6ff' : 'rgba(140, 205, 235, 0.45)';
    ctx.lineWidth = major ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, tapeY + 30);
    ctx.lineTo(sx, major ? tapeY + 21 : tapeY + 25);
    ctx.stroke();

    if (norm % 30 === 0) {
      const card =
        norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm).padStart(3, '0');
      ctx.fillStyle = norm % 90 === 0 ? '#ffcf69' : '#a8d6f0';
      ctx.font = norm % 90 === 0 ? '700 11px ui-monospace, monospace' : '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(card, sx, tapeY + 13);
    }
  }

  // Target bearing caret (amber)
  const err = ((targetBearingDeg - hdgDeg + 540) % 360) - 180;
  const tgtX = clamp(tapeX + tapeW * 0.5 + err * pxPerDeg, tapeX + 6, tapeX + tapeW - 6);
  ctx.fillStyle = '#ffbe47';
  ctx.beginPath();
  ctx.moveTo(tgtX, tapeY + 31);
  ctx.lineTo(tgtX - 5, tapeY + 22);
  ctx.lineTo(tgtX + 5, tapeY + 22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center Heading Readout Box
  ctx.fillStyle = '#081932';
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 1.5;
  ctx.fillRect(tapeX + tapeW * 0.5 - 34, tapeY + 32, 68, 19);
  ctx.strokeRect(tapeX + tapeW * 0.5 - 34, tapeY + 32, 68, 19);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`, tapeX + tapeW * 0.5, tapeY + 41);

  // Right: Fuel, Hull, Gear/Brake/Cam badges
  const fuelPct = clamp((ac.fuel / ac.fuelMax) * 100, 0, 100);
  const hullPct = clamp(100 - ac.damage, 0, 100);
  const rx = width - 332;

  // Fuel bar
  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', rx, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(rx + 38, 10, 86, 11);
  ctx.fillStyle = fuelPct < 22 ? '#ff5468' : fuelPct < 45 ? '#ffbe47' : '#56ffb8';
  ctx.fillRect(rx + 38, 10, 86 * (fuelPct / 100), 11);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(fuelPct)}%`, rx + 130, 16);

  // Hull bar
  ctx.fillStyle = '#9cc0df';
  ctx.fillText('HULL', rx + 168, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(rx + 208, 10, 72, 11);
  ctx.fillStyle = hullPct > 60 ? '#5ef2ff' : '#ff5468';
  ctx.fillRect(rx + 208, 10, 72 * (hullPct / 100), 11);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(hullPct)}%`, rx + 286, 16);

  // Status badges row
  const gearCol = ac.gearDown ? '#56ffb8' : '#9ab7d1';
  const brkCol = ac.brakes ? '#ffbe47' : '#6d8ba8';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = gearCol;
  ctx.fillText(ac.gearDown ? '● GEAR DN' : '○ GEAR UP', rx, 38);
  ctx.fillStyle = brkCol;
  ctx.fillText(ac.brakes ? '● BRAKE ON' : '○ BRAKE', rx + 104, 38);
  ctx.fillStyle = '#5ef2ff';
  ctx.fillText(`CAM: CHASE`, rx + 204, 38);

  ctx.restore();
}

function renderFlightDirector(ctx, ac, width, height, pitchDeg, bankDeg, target, tDistM, bearingErr) {
  const cx = width * 0.5;
  const cy = height * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle pitch ladder bars (skip center band)
  ctx.save();
  ctx.rotate(-ac.roll);
  const pitchPx = pitchDeg * 5.2;
  ctx.strokeStyle = 'rgba(130, 245, 255, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(150, 245, 255, 0.72)';
  for (let deg = -20; deg <= 20; deg += 10) {
    if (deg === 0) continue;
    const y = pitchPx - deg * 5.2;
    if (Math.abs(y) < 28 || Math.abs(y) > 170) continue;
    const w = deg > 0 ? 52 : 38;
    ctx.setLineDash(deg > 0 ? [] : [5, 4]);
    ctx.beginPath();
    ctx.moveTo(-w, y); ctx.lineTo(-16, y);
    ctx.moveTo(16, y); ctx.lineTo(w, y);
    ctx.stroke();
    ctx.fillText(`${deg > 0 ? '+' : ''}${deg}`, -w - 24, y + 3);
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Fixed aircraft boresight crosshair (center)
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-32, 0); ctx.lineTo(-12, 0); ctx.lineTo(-12, 6);
  ctx.moveTo(32, 0); ctx.lineTo(12, 0); ctx.lineTo(12, 6);
  ctx.stroke();
  ctx.fillStyle = '#5ef2ff';
  ctx.fillRect(-2, -2, 4, 4);

  // Flight Path Vector (FPV — where the aircraft is actually moving)
  const speed = Math.hypot(ac.vx, ac.vy, ac.vz) || 1;
  const gammaDeg = Math.asin(clamp(ac.vy / speed, -1, 1)) * RAD2DEG;
  const fpdDeg = Math.atan2(ac.vx, ac.vz) * RAD2DEG;
  const yawDeg = wrapDeg(ac.yaw * RAD2DEG);
  const fpdErr = ((fpdDeg - yawDeg + 540) % 360) - 180;
  const fpvX = clamp(fpdErr * 6.5, -95, 95);
  const fpvY = clamp((pitchDeg - gammaDeg) * 5.5, -85, 85);

  ctx.strokeStyle = '#56ffb8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(fpvX, fpvY, 7, 0, Math.PI * 2);
  ctx.moveTo(fpvX - 7, fpvY); ctx.lineTo(fpvX - 16, fpvY);
  ctx.moveTo(fpvX + 7, fpvY); ctx.lineTo(fpvX + 16, fpvY);
  ctx.moveTo(fpvX, fpvY - 7); ctx.lineTo(fpvX, fpvY - 14);
  ctx.stroke();

  // Target directional arrow when next ring or Runway 27 is off-center
  if (Math.abs(bearingErr) > 14 || tDistM > 150) {
    const ang = (bearingErr - 90) * DEG2RAD;
    const rad = Math.min(width, height) * 0.24;
    const ax = Math.cos(ang) * rad;
    const ay = Math.sin(ang) * rad;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate((bearingErr + 90) * DEG2RAD);
    ctx.fillStyle = target.isRunway ? '#56ffb8' : '#ffbe47';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(-7, 6);
    ctx.lineTo(0, 2);
    ctx.lineTo(7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function renderSpeedTape(ctx, width, height, speedKts, isCockpit) {
  const boxH = 210;
  const y0 = Math.round((height - boxH) * 0.5) - 10;
  const x0 = 22;
  const boxW = 76;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 36, 0.78)';
  ctx.fillRect(x0, y0, boxW, boxH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.42)';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x0, y0, boxW, boxH);

  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('IAS (KTS)', x0 + boxW * 0.5, y0 - 6);

  const centerY = y0 + boxH * 0.5;
  const pxPerKt = 2.05;
  const start = Math.floor((speedKts - 52) / 10) * 10;
  for (let k = start; k <= speedKts + 52; k += 10) {
    if (k < 0) continue;
    const sy = centerY - (k - speedKts) * pxPerKt;
    if (sy < y0 + 6 || sy > y0 + boxH - 6) continue;
    ctx.strokeStyle = '#7de8ff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x0 + boxW - 14, sy);
    ctx.lineTo(x0 + boxW, sy);
    ctx.stroke();
    ctx.fillStyle = '#d4f3ff';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(k), x0 + boxW - 18, sy + 4);
  }

  // Stall caution zone marker (below 72 KTS)
  const stallY = centerY - (72 - speedKts) * pxPerKt;
  if (stallY > y0 + 4 && stallY < y0 + boxH - 4) {
    ctx.strokeStyle = '#ff5468';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, stallY);
    ctx.lineTo(x0 + boxW, stallY);
    ctx.stroke();
  }

  // Current IAS readout pill
  const low = speedKts < 74;
  ctx.fillStyle = low ? '#4b101d' : '#081b38';
  ctx.fillRect(x0 - 4, centerY - 15, boxW + 8, 30);
  ctx.strokeStyle = low ? '#ff5468' : '#5ef2ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 - 4, centerY - 15, boxW + 8, 30);
  ctx.fillStyle = low ? '#ff7885' : '#ffffff';
  ctx.font = '700 17px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(speedKts)}`, x0 + boxW * 0.5, centerY + 1);
  ctx.restore();
}

function renderAltitudeTape(ctx, width, height, altFt, aglFt, vsiFpm, isCockpit) {
  const boxH = 210;
  const y0 = Math.round((height - boxH) * 0.5) - 10;
  const boxW = 86;
  const x0 = width - boxW - 22;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 36, 0.78)';
  ctx.fillRect(x0, y0, boxW, boxH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.42)';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x0, y0, boxW, boxH);

  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ALT (FT)', x0 + boxW * 0.5, y0 - 6);

  const centerY = y0 + boxH * 0.5;
  const pxPerFt = 0.28;
  const start = Math.floor((altFt - 360) / 100) * 100;
  for (let a = start; a <= altFt + 360; a += 100) {
    if (a < 0) continue;
    const sy = centerY - (a - altFt) * pxPerFt;
    if (sy < y0 + 6 || sy > y0 + boxH - 6) continue;
    ctx.strokeStyle = '#7de8ff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x0, sy);
    ctx.lineTo(x0 + 14, sy);
    ctx.stroke();
    ctx.fillStyle = '#d4f3ff';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(a), x0 + 18, sy + 4);
  }

  // Current ALT readout box
  ctx.fillStyle = '#081b38';
  ctx.fillRect(x0 - 4, centerY - 15, boxW + 8, 30);
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 - 4, centerY - 15, boxW + 8, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(altFt).toLocaleString('en-US'), x0 + boxW * 0.5, centerY + 1);

  // AGL & VSI pills below tape
  ctx.fillStyle = 'rgba(6, 16, 36, 0.84)';
  ctx.fillRect(x0, y0 + boxH + 8, boxW, 38);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.35)';
  ctx.strokeRect(x0, y0 + boxH + 8, boxW, 38);
  ctx.fillStyle = '#56ffb8';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillText(`AGL ${Math.round(aglFt)} FT`, x0 + boxW * 0.5, y0 + boxH + 20);
  ctx.fillStyle = '#ffbe47';
  ctx.fillText(`VSI ${vsiFpm >= 0 ? '+' : ''}${Math.round(vsiFpm)}`, x0 + boxW * 0.5, y0 + boxH + 36);
  ctx.restore();
}

function renderBottomFlightBar(ctx, ac, progress, width, height, target, tDistM, hdgDeg, isCockpit, audioOn) {
  const barH = 50;
  const y0 = height - barH;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 14, 32, 0.80)';
  ctx.fillRect(0, y0, width, barH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.36)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(width, y0);
  ctx.stroke();

  // Throttle bar
  const tx = 18;
  const thrPct = Math.round(ac.throttle * 100);
  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`THR ${thrPct}%`, tx, y0 + 16);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(tx + 72, y0 + 10, 110, 11);
  ctx.fillStyle = thrPct > 85 ? '#5ef2ff' : '#ffbe47';
  ctx.fillRect(tx + 72, y0 + 10, 110 * ac.throttle, 11);

  // Current target info + ILS cue
  const objText = `NEXT: ${target.name}  ·  ${Math.round(tDistM)} M  ·  HDG ${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`;
  ctx.fillStyle = target.isRunway ? '#56ffb8' : '#ffcf69';
  ctx.font = '700 12px ui-monospace, monospace';
  ctx.fillText(objText, tx, y0 + 36);

  // Right side: Camera mode, SFX & Controls reminder
  ctx.textAlign = 'right';
  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillText(`${isCockpit ? 'CAM: COCKPIT' : 'CAM: CHASE'}  ·  ${audioOn ? 'SFX ON' : 'SFX OFF'}  ·  [W/S] THR  [↑↓←→] STEER  [G] GEAR  [B] BRK  [C] CAM`, width - 18, y0 + 25);
  ctx.restore();
}

// Detailed illuminated 6-dial analog avionics instrument panel for Cockpit View
function renderBacklitCockpitPanel(ctx, ac, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec) {
  const panelH = Math.min(210, Math.max(165, height * 0.26));
  const y0 = height - panelH;

  ctx.save();
  // Dark backlit dashboard housing
  const panelGrad = ctx.createLinearGradient(0, y0, 0, height);
  panelGrad.addColorStop(0, '#0c1930');
  panelGrad.addColorStop(0.18, '#091326');
  panelGrad.addColorStop(1, '#050b16');
  ctx.fillStyle = panelGrad;
  ctx.fillRect(0, y0, width, panelH);

  // Upper glare shield trim
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(width, y0);
  ctx.stroke();

  const dials = 6;
  const marginX = 70;
  const stepX = (width - marginX * 2) / (dials - 1);
  const dialY = y0 + panelH * 0.52;
  const radius = Math.min(54, stepX * 0.41, panelH * 0.36);

  // 1. Airspeed Indicator
  drawAnalogDial(ctx, marginX, dialY, radius, 'IAS KTS', speedKts / 210 * 270 - 135, `${Math.round(speedKts)}`, '#5ef2ff');
  // 2. Artificial Horizon (Attitude Indicator)
  drawAttitudeDial(ctx, marginX + stepX, dialY, radius, pitchDeg, bankDeg);
  // 3. Altimeter
  drawAnalogDial(ctx, marginX + stepX * 2, dialY, radius, 'ALT FT', ((altFt % 1000) / 1000) * 360, `${Math.round(altFt)}`, '#56ffb8');
  // 4. Directional Gyro (Heading)
  drawHeadingDial(ctx, marginX + stepX * 3, dialY, radius, hdgDeg);
  // 5. Vertical Speed Indicator
  drawAnalogDial(ctx, marginX + stepX * 4, dialY, radius, 'VSI FPM', clamp(vsiFpm / 2000, -1, 1) * 135, `${vsiFpm >= 0 ? '+' : ''}${Math.round(vsiFpm)}`, '#ffbe47');
  // 6. Throttle & Fuel Power Gauge
  drawPowerFuelDial(ctx, marginX + stepX * 5, dialY, radius, ac, timeSec);

  // Bottom cockpit annunciator strip
  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `THR ${Math.round(ac.throttle * 100)}%  ·  FUEL ${Math.round((ac.fuel / ac.fuelMax) * 100)}%  ·  GEAR ${ac.gearDown ? 'DOWN' : 'UP'}  ·  ${ac.brakes ? 'BRAKES ON' : 'BRAKES OFF'}  ·  [C] CHASE VIEW`,
    width * 0.5,
    height - 12
  );

  ctx.restore();
}

function drawDialBezel(ctx, cx, cy, r, title) {
  ctx.fillStyle = '#071022';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#294e7a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(94, 242, 255, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.stroke();

  // Tick marks
  ctx.strokeStyle = '#8be8ff';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = r - (i % 3 === 0 ? 10 : 6);
    ctx.lineWidth = i % 3 === 0 ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  ctx.fillStyle = '#8cb4d6';
  ctx.font = `700 ${Math.max(9, Math.round(r * 0.2))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, cx, cy - r * 0.44);
}

function drawAnalogDial(ctx, cx, cy, r, title, needleDeg, valueText, accent) {
  drawDialBezel(ctx, cx, cy, r, title);
  const a = (needleDeg - 90) * DEG2RAD;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 7, cy - Math.sin(a) * 7);
  ctx.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
  ctx.stroke();

  // Digital sub-window inside dial
  ctx.fillStyle = 'rgba(4, 12, 26, 0.92)';
  ctx.fillRect(cx - r * 0.56, cy + r * 0.24, r * 1.12, r * 0.36);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - r * 0.56, cy + r * 0.24, r * 1.12, r * 0.36);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.26))}px ui-monospace, monospace`;
  ctx.fillText(valueText, cx, cy + r * 0.42);
}

function drawAttitudeDial(ctx, cx, cy, r, pitchDeg, bankDeg) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bankDeg * DEG2RAD);
  const pShift = pitchDeg * 1.45;
  // Sky half
  ctx.fillStyle = '#1e5c9c';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pShift, r * 3, r * 1.5);
  // Ground half
  ctx.fillStyle = '#6b3b24';
  ctx.fillRect(-r * 1.5, pShift, r * 3, r * 1.5);
  // Horizon line
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pShift);
  ctx.lineTo(r, pShift);
  ctx.stroke();
  // Pitch bars
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  for (const d of [-15, -10, 10, 15]) {
    const y = pShift - d * 1.45;
    ctx.beginPath();
    ctx.moveTo(-16, y);
    ctx.lineTo(16, y);
    ctx.stroke();
  }
  ctx.restore();

  // Bezel overlay & orange aircraft wings symbol
  ctx.strokeStyle = '#294e7a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffbe47';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + r * 0.55, cy);
  ctx.lineTo(cx + 9, cy);
  ctx.stroke();
  ctx.fillStyle = '#ffbe47';
  ctx.fillRect(cx - 2, cy - 2, 4, 4);
}

function drawHeadingDial(ctx, cx, cy, r, hdgDeg) {
  drawDialBezel(ctx, cx, cy, r, 'HDG °');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-hdgDeg * DEG2RAD);
  ctx.fillStyle = '#ffbe47';
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.24))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r * 0.62);
  ctx.fillStyle = '#a8d6f0';
  ctx.fillText('E', r * 0.64, 0);
  ctx.fillText('S', 0, r * 0.62);
  ctx.fillText('W', -r * 0.64, 0);
  ctx.restore();

  // Top lubber triangle
  ctx.fillStyle = '#5ef2ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 5);
  ctx.lineTo(cx - 5, cy - r + 14);
  ctx.lineTo(cx + 5, cy - r + 14);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#081932';
  ctx.fillRect(cx - r * 0.48, cy - 9, r * 0.96, 18);
  ctx.strokeStyle = '#5ef2ff';
  ctx.strokeRect(cx - r * 0.48, cy - 9, r * 0.96, 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(11, Math.round(r * 0.25))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`, cx, cy);
}

function drawPowerFuelDial(ctx, cx, cy, r, ac, timeSec) {
  drawDialBezel(ctx, cx, cy, r, 'PWR / FUEL');
  const thr = clamp(ac.throttle, 0, 1);
  const fuel = clamp(ac.fuel / ac.fuelMax, 0, 1);

  // Dual arc gauges
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 190, 71, 0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 10, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();
  ctx.strokeStyle = '#ffbe47';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 10, Math.PI * 0.8, Math.PI * 0.8 + thr * Math.PI * 1.4);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(86, 255, 184, 0.2)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 18, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();
  ctx.strokeStyle = fuel < 0.25 ? '#ff5468' : '#56ffb8';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 18, Math.PI * 0.8, Math.PI * 0.8 + fuel * Math.PI * 1.4);
  ctx.stroke();

  // Status lamps
  ctx.fillStyle = ac.stalled && Math.sin(timeSec * 12) > 0 ? '#ff4d5e' : '#3b1822';
  ctx.fillRect(cx - r * 0.52, cy - 10, r * 1.04, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ac.stalled ? 'STALL' : `THR ${Math.round(thr * 100)}%`, cx, cy - 2);
}
