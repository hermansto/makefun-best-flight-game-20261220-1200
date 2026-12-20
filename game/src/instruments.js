// High-contrast avionics HUD, 6-dial analog + turbine gauges, 5-part airframe damage,
// dynamic cargo weight card, Tactical Decision panel, Vespera Radar map, Radio calls,
// and single-source active target telemetry for Vespera Nightwing v2.

import { computeAirframeWeightProfile } from './campaign.js';
import { FT_PER_M, FPM_PER_MPS, KTS_PER_MPS } from './flight-model.js';
import { clamp, DEG2RAD, RAD2DEG, wrapDeg } from './math3d.js';
import { computePapiWhiteCount } from './renderer.js';
import { sampleTerrainHeight } from './terrain.js';

// Single source of truth for current navigation target (fixes v1 distance mismatch bug)
export function resolveActiveTarget(world, progress) {
  const rings = progress.activeRings;
  const nextRing = progress.nextRingIndex < rings.length ? rings[progress.nextRingIndex] : null;
  const destRunway =
    world.runways.find((r) => r.id === progress.activeRunwayId) ??
    world.runways.find((r) => r.id === 'RWY-27');
  if (nextRing) {
    return {
      kind: 'ring',
      x: nextRing.x,
      y: nextRing.y,
      z: nextRing.z,
      distRefX: nextRing.x,
      distRefY: nextRing.y,
      distRefZ: nextRing.z,
      runway: destRunway,
      code: `RING ${progress.nextRingIndex + 1}/${rings.length}`,
      label: nextRing.label,
      isRunway: false,
    };
  }
  return {
    kind: 'runway',
    x: destRunway.x0,
    y: destRunway.elevation,
    z: destRunway.z0,
    distRefX: destRunway.x0,
    distRefY: destRunway.elevation,
    distRefZ: destRunway.z0,
    runway: destRunway,
    code: `LAND ${destRunway.id}`,
    label: destRunway.name,
    isRunway: true,
  };
}

export function renderHudAndInstruments(ctx, world, ac, progress, cam, width, height, timeSec, audioOn) {
  const speedKts = Math.hypot(ac.vx, ac.vy, ac.vz) * KTS_PER_MPS;
  const altFt = Math.max(0, ac.y * FT_PER_M);
  const groundElev = Math.max(0, sampleTerrainHeight(world, ac.x, ac.z));
  const aglFt = Math.max(0, (ac.y - groundElev) * FT_PER_M);
  const vsiFpm = ac.vy * FPM_PER_MPS;
  const hdgDeg = wrapDeg(ac.yaw * RAD2DEG);
  const bankDeg = ac.roll * RAD2DEG;
  const pitchDeg = ac.pitch * RAD2DEG;
  const weightProf = computeAirframeWeightProfile(progress.airframe, progress.payloadRemaining, ac.flapsDeg, ac.damage);

  const target = resolveActiveTarget(world, progress);
  const tDx = target.x - ac.x;
  const tDz = target.z - ac.z;
  const tDistM = Math.hypot(target.distRefX - ac.x, target.distRefY - ac.y, target.distRefZ - ac.z);
  const targetBearingDeg = wrapDeg(Math.atan2(tDx, tDz) * RAD2DEG);
  const bearingErr = ((targetBearingDeg - hdgDeg + 540) % 360) - 180;

  const landingRwy = target.runway;
  const rwyDistM = Math.hypot(landingRwy.x0 - ac.x, landingRwy.elevation - ac.y, landingRwy.z0 - ac.z);
  const papiWhite = computePapiWhiteCount(ac, landingRwy);

  renderTopHeader(ctx, ac, progress, width, speedKts, hdgDeg, targetBearingDeg, weightProf, audioOn);
  renderLeftMissionAndTactics(ctx, ac, progress, height);
  renderRightSystemsAndCargo(ctx, ac, progress, width, height, weightProf);

  renderBigReadoutsAndTapes(ctx, width, height, speedKts, altFt, aglFt, vsiFpm, ac.stallKts, landingRwy, rwyDistM, papiWhite);
  renderFlightDirector(ctx, ac, width, height, pitchDeg, bankDeg, tDistM, bearingErr);

  if (cam.mode === 'cockpit') {
    renderFullCockpitDashboard(ctx, ac, progress, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec);
  } else {
    renderCompactAnalogStripAndRadar(ctx, world, ac, progress, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec);
  }

  const isCockpit = cam.mode === 'cockpit';
  renderRadioAndWarnings(ctx, ac, progress, width, height, target, tDistM, timeSec, isCockpit);
}

function renderTopHeader(ctx, ac, progress, width, speedKts, hdgDeg, targetBearingDeg, weightProf, audioOn) {
  const barH = 60;
  ctx.save();
  ctx.fillStyle = 'rgba(5, 13, 30, 0.88)';
  ctx.fillRect(0, 0, width, barH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.50)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, barH);
  ctx.lineTo(width, barH);
  ctx.stroke();

  // Left: Bold Game Title + Airframe + Score
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 16px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`VESPERA NIGHTWING · ${progress.airframe.code}`, 16, 19);

  const sec = Math.floor(ac.elapsed);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  ctx.fillStyle = '#e6f4ff';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    `${progress.def.code}  ·  TIME ${mm}:${ss}  ·  SCORE ${progress.score.toLocaleString('en-US')}  ·  ${progress.weather.label}`,
    16,
    43
  );

  // Center: Compass Heading Tape
  const tapeW = 310;
  const tapeX = (width - tapeW) * 0.5;
  const tapeY = 7;
  ctx.fillStyle = 'rgba(4, 10, 24, 0.92)';
  ctx.fillRect(tapeX, tapeY, tapeW, 40);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(tapeX, tapeY, tapeW, 40);

  const pxPerDeg = 2.9;
  ctx.save();
  ctx.beginPath();
  ctx.rect(tapeX + 2, tapeY + 2, tapeW - 4, 36);
  ctx.clip();
  const startDeg = Math.floor((hdgDeg - 64) / 5) * 5;
  for (let d = startDeg; d <= hdgDeg + 64; d += 5) {
    const sx = tapeX + tapeW * 0.5 + (d - hdgDeg) * pxPerDeg;
    const norm = wrapDeg(d);
    const major = norm % 10 === 0;
    ctx.strokeStyle = major ? '#d2f7ff' : 'rgba(140, 205, 235, 0.45)';
    ctx.lineWidth = major ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, tapeY + 31);
    ctx.lineTo(sx, major ? tapeY + 21 : tapeY + 25);
    ctx.stroke();
    if (norm % 30 === 0) {
      const card = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm).padStart(3, '0');
      ctx.fillStyle = norm % 90 === 0 ? '#ffcf69' : '#b8dff7';
      ctx.font = norm % 90 === 0 ? '700 11px ui-monospace, monospace' : '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(card, sx, tapeY + 13);
    }
  }
  const err = ((targetBearingDeg - hdgDeg + 540) % 360) - 180;
  const tgtX = clamp(tapeX + tapeW * 0.5 + err * pxPerDeg, tapeX + 6, tapeX + tapeW - 6);
  ctx.fillStyle = '#ffbe47';
  ctx.beginPath();
  ctx.moveTo(tgtX, tapeY + 32);
  ctx.lineTo(tgtX - 5, tapeY + 22);
  ctx.lineTo(tgtX + 5, tapeY + 22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center HDG Badge
  ctx.fillStyle = '#081932';
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 1.6;
  ctx.fillRect(tapeX + tapeW * 0.5 - 36, tapeY + 32, 72, 22);
  ctx.strokeRect(tapeX + tapeW * 0.5 - 36, tapeY + 32, 72, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`, tapeX + tapeW * 0.5, tapeY + 43);

  // Right: Large High-Contrast Fuel & Airframe Integrity + Gear/Flaps
  const fuelPct = clamp((ac.fuel / ac.fuelMax) * 100, 0, 100);
  const integrity = Math.round(
    (ac.damage.eng + ac.damage.lWing + ac.damage.rWing + ac.damage.tail + ac.damage.gear) / 5
  );
  const rx = width - 352;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b7d5f0';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`FUEL ${Math.round(fuelPct)}%`, rx, 19);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(rx + 94, 12, 104, 13);
  ctx.fillStyle = fuelPct < 22 ? '#ff5468' : fuelPct < 48 ? '#ffbe47' : '#56ffb8';
  ctx.fillRect(rx + 94, 12, 104 * (fuelPct / 100), 13);

  ctx.fillStyle = '#b7d5f0';
  ctx.fillText(`MASS ${weightProf.massKg}KG`, rx + 212, 19);

  // Row 2: Status pills
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = ac.gearDown ? '#56ffb8' : '#9ab7d1';
  ctx.fillText(ac.gearDown ? '● GEAR DN' : '○ GEAR UP', rx, 44);
  ctx.fillStyle = ac.flapsDeg > 0 ? '#ffcf69' : '#89a8c4';
  ctx.fillText(`FLAPS ${ac.flapsDeg}°`, rx + 94, 44);
  ctx.fillStyle = ac.brakes ? '#ffbe47' : '#6d8ba8';
  ctx.fillText(ac.brakes ? '● BRK ON' : '○ BRK', rx + 188, 44);
  ctx.fillStyle = '#5ef2ff';
  ctx.fillText(`${Math.round(speedKts)} KT · ${audioOn ? 'SFX' : 'MUTE'}`, rx + 266, 44);

  ctx.restore();
}

function renderLeftMissionAndTactics(ctx, ac, progress, height) {
  const x = 14;
  const y = 70;
  const w = 248;
  const dec = progress.def.decision;
  const showDecision = progress.decisionStatus === 'active' && dec;
  const cardH = showDecision ? 324 : 186;

  ctx.save();
  // Main Sortie Checklist Card
  ctx.fillStyle = 'rgba(6, 16, 36, 0.84)';
  ctx.fillRect(x, y, w, 186);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.44)';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x, y, w, 186);

  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(progress.def.code, x + 10, y + 16);

  ctx.fillStyle = '#d8ecff';
  ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
  const ringDone = progress.nextRingIndex;
  const ringTotal = progress.activeRings.length;
  const payTotal = progress.payloadInitial;
  const payRem = progress.payloadRemaining;
  const lastDrop = progress.dropEvents[progress.dropEvents.length - 1];

  ctx.fillText(`NAV RINGS:   ${ringDone} / ${ringTotal} CLEARED`, x + 10, y + 40);
  ctx.fillStyle = payRem === payTotal ? '#56ffb8' : '#ffcf69';
  ctx.fillText(`PAYLOAD:     ${payRem}/${payTotal} CRATES${lastDrop ? ' (-' + lastDrop.massDeltaKg + 'KG)' : ''}`, x + 10, y + 58);
  ctx.fillStyle = '#c8e3fa';
  ctx.fillText(`DEST STRIP:  ${progress.activeRunwayId} (${progress.routeMode.toUpperCase()})`, x + 10, y + 76);
  ctx.fillText(`WIND:        ${progress.weather.windFromDeg}° / ${progress.weather.windKts} KT (XW ${ac.crosswindKts} KT)`, x + 10, y + 94);
  ctx.fillText(`AIRFRAME:    ${Math.round((ac.damage.eng + ac.damage.lWing + ac.damage.rWing + ac.damage.tail + ac.damage.gear) / 5)}% INTACT`, x + 10, y + 112);

  // Feats strip
  ctx.fillStyle = '#ffcf69';
  ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
  const featLine = progress.feats.length > 0 ? `FEATS: ${progress.feats.slice(-2).join(' · ')}` : 'FEATS: BULLSEYE · GREASER · RELIEF';
  ctx.fillText(featLine.slice(0, 36), x + 10, y + 134);

  // Controls mini-legend inside card bottom
  ctx.fillStyle = '#8bb4d8';
  ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('[W/S] THR  [↑↓←→] STEER  [A/D] RUD', x + 10, y + 154);
  ctx.fillText('[G] GEAR  [F] FLAPS  [SPC] DROP CRATE', x + 10, y + 169);

  // Active Tactical Decision Card (high-contrast crimson-amber command box)
  if (showDecision) {
    const dy = y + 196;
    ctx.fillStyle = 'rgba(42, 14, 24, 0.92)';
    ctx.fillRect(x, dy, w, cardH - 196);
    ctx.strokeStyle = '#ff7847';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, dy, w, cardH - 196);

    ctx.fillStyle = '#ffcf69';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`${dec.title}`, x + 10, dy + 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`DECIDE IN ${Math.ceil(progress.decisionTimer)}s`, x + 10, dy + 34);

    // Option 1
    ctx.fillStyle = 'rgba(18, 42, 76, 0.90)';
    ctx.fillRect(x + 8, dy + 48, w - 16, 42);
    ctx.strokeStyle = '#5ef2ff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 8, dy + 48, w - 16, 42);
    ctx.fillStyle = '#5ef2ff';
    ctx.fillText(`[1] ${dec.optionPrimary.label}`, x + 14, dy + 62);
    ctx.fillStyle = '#d2ecff';
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(dec.optionPrimary.sub, x + 14, dy + 79);

    // Option 2
    ctx.fillStyle = 'rgba(14, 52, 48, 0.90)';
    ctx.fillRect(x + 8, dy + 96, w - 16, 42);
    ctx.strokeStyle = '#56ffb8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 8, dy + 96, w - 16, 42);
    ctx.fillStyle = '#56ffb8';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`[2] ${dec.optionDivert.label}`, x + 14, dy + 110);
    ctx.fillStyle = '#d2fff0';
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(dec.optionDivert.sub, x + 14, dy + 127);
  }
  ctx.restore();
}

function renderRightSystemsAndCargo(ctx, ac, progress, width, height, weightProf) {
  const w = 216;
  const x = width - w - 14;
  const y = 70;
  const h = 248;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 36, 0.84)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.44)';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('AIRFRAME · DAMAGE', x + 10, y + 15);

  const parts = [
    ['ENGINE', ac.damage.eng],
    ['L WING', ac.damage.lWing],
    ['R WING', ac.damage.rWing],
    ['TAIL', ac.damage.tail],
    ['GEAR', ac.damage.gear],
  ];
  for (let i = 0; i < parts.length; i++) {
    const [label, val] = parts[i];
    const py = y + 34 + i * 18;
    ctx.fillStyle = '#b5d4ee';
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(label, x + 10, py);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 74, py - 5, 88, 10);
    ctx.fillStyle = val >= 85 ? '#56ffb8' : val >= 65 ? '#ffbe47' : '#ff5468';
    ctx.fillRect(x + 74, py - 5, 88 * (val / 100), 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.round(val)}%`, x + 168, py);
  }

  // Consequence note line
  ctx.fillStyle = ac.damageNote.includes('NOMINAL') ? '#56ffb8' : '#ffbe47';
  ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(ac.damageNote.slice(0, 27), x + 10, y + 128);

  // Cargo / Weight / Stall Physics Readout
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.28)';
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 142);
  ctx.lineTo(x + w - 8, y + 142);
  ctx.stroke();

  ctx.fillStyle = '#5ef2ff';
  ctx.fillText('LOAD · STALL PHYSICS', x + 10, y + 157);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`CRATES: ${progress.payloadRemaining}/${progress.payloadInitial}  (${weightProf.massKg} KG)`, x + 10, y + 176);
  ctx.fillStyle = ac.stalled ? '#ff5468' : '#ffcf69';
  ctx.fillText(`STALL:  ${Math.round(ac.stallKts)} KT  ·  IAS MARGIN`, x + 10, y + 194);
  const marginKts = Math.round(weightProf.stallKts - Math.hypot(ac.vx, ac.vy, ac.vz) * KTS_PER_MPS);
  ctx.fillStyle = marginKts > 12 ? '#56ffb8' : '#ff5468';
  ctx.fillText(`MARGIN: +${marginKts} KT  ·  EGT ${Math.round(ac.engTempC)}°C`, x + 10, y + 212);
  ctx.fillStyle = '#9cc0df';
  ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`OIL ${Math.round(ac.engOilPsi)} PSI · ASH ${Math.round(ac.ashExposure * 100)}%`, x + 10, y + 232);
  ctx.restore();
}

function renderBigReadoutsAndTapes(ctx, width, height, speedKts, altFt, aglFt, vsiFpm, stallKts, rwy, rwyDistM, papiWhite) {
  const tapeH = 196;
  const y0 = Math.round((height - tapeH) * 0.5) - 16;
  const leftX = 18;
  const rightX = width - 98;

  ctx.save();
  // LEFT AIRSPEED TAPE
  ctx.fillStyle = 'rgba(5, 14, 32, 0.86)';
  ctx.fillRect(leftX, y0, 76, tapeH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.50)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(leftX, y0, 76, tapeH);

  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('IAS KT', leftX + 38, y0 - 7);

  const cy = y0 + tapeH * 0.5;
  const pxKt = 1.95;
  const startKt = Math.floor((speedKts - 50) / 10) * 10;
  for (let k = startKt; k <= speedKts + 50; k += 10) {
    if (k < 0) continue;
    const sy = cy - (k - speedKts) * pxKt;
    if (sy < y0 + 8 || sy > y0 + tapeH - 8) continue;
    ctx.strokeStyle = '#7de8ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(leftX + 62, sy);
    ctx.lineTo(leftX + 76, sy);
    ctx.stroke();
    ctx.fillStyle = '#dcf6ff';
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(k), leftX + 57, sy + 4);
  }

  // Stall speed red band
  const stallY = cy - (stallKts - speedKts) * pxKt;
  if (stallY > y0 + 4 && stallY < y0 + tapeH - 4) {
    ctx.strokeStyle = '#ff5468';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(leftX + 4, stallY);
    ctx.lineTo(leftX + 76, stallY);
    ctx.stroke();
  }

  // Large IAS value box (readable at thumbnail size!)
  const lowSpeed = speedKts < stallKts + 10;
  ctx.fillStyle = lowSpeed ? '#4d0f1e' : '#071c3a';
  ctx.fillRect(leftX - 4, cy - 18, 84, 36);
  ctx.strokeStyle = lowSpeed ? '#ff5468' : '#5ef2ff';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(leftX - 4, cy - 18, 84, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(speedKts)}`, leftX + 38, cy + 1);

  // RIGHT ALTITUDE TAPE
  ctx.fillStyle = 'rgba(5, 14, 32, 0.86)';
  ctx.fillRect(rightX, y0, 80, tapeH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.50)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(rightX, y0, 80, tapeH);

  ctx.fillStyle = '#9cc0df';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('ALT FT', rightX + 40, y0 - 7);

  const pxFt = 0.27;
  const startFt = Math.floor((altFt - 360) / 100) * 100;
  for (let a = startFt; a <= altFt + 360; a += 100) {
    if (a < 0) continue;
    const sy = cy - (a - altFt) * pxFt;
    if (sy < y0 + 8 || sy > y0 + tapeH - 8) continue;
    ctx.strokeStyle = '#7de8ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rightX, sy);
    ctx.lineTo(rightX + 14, sy);
    ctx.stroke();
    ctx.fillStyle = '#dcf6ff';
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(a), rightX + 18, sy + 4);
  }

  ctx.fillStyle = '#071c3a';
  ctx.fillRect(rightX - 4, cy - 18, 88, 36);
  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(rightX - 4, cy - 18, 88, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(altFt).toLocaleString('en-US'), rightX + 40, cy + 1);

  // AGL + VSI Box
  ctx.fillStyle = 'rgba(5, 14, 32, 0.88)';
  ctx.fillRect(rightX, y0 + tapeH + 8, 80, 42);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.40)';
  ctx.strokeRect(rightX, y0 + tapeH + 8, 80, 42);
  ctx.fillStyle = '#56ffb8';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`AGL ${Math.round(aglFt)}`, rightX + 40, y0 + tapeH + 21);
  ctx.fillStyle = '#ffcf69';
  ctx.fillText(`V/S ${vsiFpm >= 0 ? '+' : ''}${Math.round(vsiFpm)}`, rightX + 40, y0 + tapeH + 39);

  // Approach PAPI / Glidepath mini-card right under IAS tape
  const papiCardY = y0 + tapeH + 8;
  ctx.fillStyle = 'rgba(5, 14, 32, 0.88)';
  ctx.fillRect(leftX, papiCardY, 82, 42);
  ctx.strokeStyle = 'rgba(255, 200, 96, 0.48)';
  ctx.strokeRect(leftX, papiCardY, 82, 42);
  ctx.fillStyle = '#ffcf69';
  ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`REF ${Math.round(stallKts + 14)} KT`, leftX + 41, papiCardY + 11);
  // 4 PAPI lamps (red / cream-white)
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = k < papiWhite ? '#fff5cc' : '#ff3b4d';
    ctx.beginPath();
    ctx.arc(leftX + 18 + k * 15, papiCardY + 26, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#b8dff7';
  ctx.font = '600 9px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${rwy.id} ${(rwyDistM / 1000).toFixed(1)}KM`, leftX + 41, papiCardY + 37);

  ctx.restore();
}

function renderFlightDirector(ctx, ac, width, height, pitchDeg, bankDeg, tDistM, bearingErr) {
  const cx = width * 0.5;
  const cy = height * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  ctx.save();
  ctx.rotate(-ac.roll);
  const pitchPx = pitchDeg * 5.2;
  ctx.strokeStyle = 'rgba(130, 245, 255, 0.52)';
  ctx.lineWidth = 1.5;
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(160, 245, 255, 0.82)';
  for (let deg = -20; deg <= 20; deg += 10) {
    if (deg === 0) continue;
    const y = pitchPx - deg * 5.2;
    if (Math.abs(y) < 28 || Math.abs(y) > 165) continue;
    const w = deg > 0 ? 54 : 38;
    ctx.setLineDash(deg > 0 ? [] : [5, 4]);
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.lineTo(-16, y);
    ctx.moveTo(16, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.fillText(`${deg > 0 ? '+' : ''}${deg}`, -w - 26, y + 4);
  }
  ctx.setLineDash([]);
  ctx.restore();

  ctx.strokeStyle = '#5ef2ff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-34, 0); ctx.lineTo(-12, 0); ctx.lineTo(-12, 6);
  ctx.moveTo(34, 0); ctx.lineTo(12, 0); ctx.lineTo(12, 6);
  ctx.stroke();
  ctx.fillStyle = '#5ef2ff';
  ctx.fillRect(-2, -2, 4, 4);

  // Flight Path Vector (FPV)
  const speed = Math.hypot(ac.vx, ac.vy, ac.vz) || 1;
  const gammaDeg = Math.asin(clamp(ac.vy / speed, -1, 1)) * RAD2DEG;
  const fpdDeg = Math.atan2(ac.vx, ac.vz) * RAD2DEG;
  const yawDeg = wrapDeg(ac.yaw * RAD2DEG);
  const fpdErr = ((fpdDeg - yawDeg + 540) % 360) - 180;
  const fpvX = clamp(fpdErr * 6.5, -95, 95);
  const fpvY = clamp((pitchDeg - gammaDeg) * 5.5, -85, 85);

  ctx.strokeStyle = '#56ffb8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(fpvX, fpvY, 7, 0, Math.PI * 2);
  ctx.moveTo(fpvX - 7, fpvY); ctx.lineTo(fpvX - 16, fpvY);
  ctx.moveTo(fpvX + 7, fpvY); ctx.lineTo(fpvX + 16, fpvY);
  ctx.moveTo(fpvX, fpvY - 7); ctx.lineTo(fpvX, fpvY - 14);
  ctx.stroke();

  // Off-screen target directional arrow
  if (Math.abs(bearingErr) > 14 || tDistM > 150) {
    const ang = (bearingErr - 90) * DEG2RAD;
    const rad = Math.min(width, height) * 0.23;
    ctx.save();
    ctx.translate(Math.cos(ang) * rad, Math.sin(ang) * rad);
    ctx.rotate((bearingErr + 90) * DEG2RAD);
    ctx.fillStyle = '#ffbe47';
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(-8, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// Chase View: Vespera Radar Map (bottom-left) + Compact 6-Dial Analog Strip (bottom-center)
// + Unified Bottom Status Strip so all avionics are readable without obscuring the large aircraft!
function renderCompactAnalogStripAndRadar(ctx, world, ac, progress, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec) {
  // 1. Vespera Archipelago Radar (bottom-left)
  const rx = 14;
  const rw = 224;
  const rh = 132;
  const ry = height - rh - 12;
  renderArchipelagoRadar(ctx, world, ac, progress, rx, ry, rw, rh);

  // 2. Compact 6-dial analog avionics bar (bottom-right, clean and crisp)
  const dialBoxW = 470;
  const dialBoxH = 104;
  const dx = width - dialBoxW - 14;
  const dy = height - dialBoxH - 12;
  ctx.save();
  ctx.fillStyle = 'rgba(5, 14, 32, 0.88)';
  ctx.fillRect(dx, dy, dialBoxW, dialBoxH);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.46)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(dx, dy, dialBoxW, dialBoxH);

  const dials = [
    { type: 'analog', title: 'IAS', needle: (speedKts / 210) * 270 - 135, val: `${Math.round(speedKts)}`, col: '#5ef2ff' },
    { type: 'att', title: 'ATT' },
    { type: 'analog', title: 'ALT', needle: ((altFt % 1000) / 1000) * 360, val: `${Math.round(altFt)}`, col: '#56ffb8' },
    { type: 'hdg', title: 'HDG' },
    { type: 'analog', title: 'VSI', needle: clamp(vsiFpm / 2000, -1, 1) * 135, val: `${vsiFpm >= 0 ? '+' : ''}${Math.round(vsiFpm)}`, col: '#ffbe47' },
    { type: 'pwr', title: 'PWR' },
  ];
  const r = 34;
  const step = (dialBoxW - 46) / 5;
  const cy = dy + dialBoxH * 0.52;
  for (let i = 0; i < dials.length; i++) {
    const cx = dx + 23 + i * step;
    const d = dials[i];
    if (d.type === 'analog') drawAnalogDial(ctx, cx, cy, r, d.title, d.needle, d.val, d.col);
    else if (d.type === 'att') drawAttitudeDial(ctx, cx, cy, r, pitchDeg, bankDeg);
    else if (d.type === 'hdg') drawHeadingDial(ctx, cx, cy, r, hdgDeg);
    else drawPowerFuelDial(ctx, cx, cy, r, ac, timeSec);
  }

  ctx.fillStyle = '#9cc0df';
  ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `[F] FLAPS ${ac.flapsDeg}°  ·  [G] GEAR  ·  [SPACE] DROP CRATE  ·  [C] COCKPIT  ·  ${Math.round(ac.throttle * 100)}% THR`,
    dx + dialBoxW * 0.5,
    dy + dialBoxH - 7
  );
  ctx.restore();
}

function renderArchipelagoRadar(ctx, world, ac, progress, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(5, 14, 32, 0.88)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.46)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = '#5ef2ff';
  ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('VESPERA RADAR · 3 STRIPS', x + 8, y + 12);

  // World-to-radar transform (x: -400..4100, z: -400..2600)
  const pad = 10;
  const mx = (wx) => x + pad + clamp((wx + 400) / 4500, 0, 1) * (w - pad * 2);
  const mz = (wz) => y + 22 + clamp((wz + 400) / 3000, 0, 1) * (h - 32);

  // Islands silhouettes
  ctx.fillStyle = 'rgba(56, 128, 178, 0.55)';
  for (const sp of world.specs) {
    ctx.beginPath();
    ctx.ellipse(mx(sp.cx), mz(sp.cz), Math.max(4, sp.rx / 4500 * (w - pad * 2)), Math.max(3, sp.rz / 3000 * (h - 32)), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Moving volcanic ash squall ring
  const af = world.ashFront;
  ctx.fillStyle = 'rgba(255, 112, 48, 0.34)';
  ctx.beginPath();
  ctx.arc(mx(af.cx), mz(af.cz), Math.max(8, af.radius / 4500 * (w - pad * 2)), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Rings path
  ctx.strokeStyle = 'rgba(255, 196, 86, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  progress.activeRings.forEach((r, idx) => {
    if (idx < progress.nextRingIndex) return;
    if (idx === progress.nextRingIndex) ctx.moveTo(mx(r.x), mz(r.z));
    else ctx.lineTo(mx(r.x), mz(r.z));
  });
  ctx.stroke();

  // Runways markers
  for (const rwy of world.runways) {
    const isDest = rwy.id === progress.activeRunwayId;
    ctx.fillStyle = isDest ? '#56ffb8' : '#b8dff7';
    ctx.fillRect(mx(rwy.x0) - 3, mz(rwy.z0) - 2, 6, 4);
  }

  // Player aircraft arrow
  const px = mx(ac.x);
  const pz = mz(ac.z);
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(ac.yaw);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(-4, 4);
  ctx.lineTo(0, 2);
  ctx.lineTo(4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function renderFullCockpitDashboard(ctx, ac, progress, width, height, speedKts, altFt, vsiFpm, hdgDeg, pitchDeg, bankDeg, timeSec) {
  const panelH = Math.min(224, Math.max(178, height * 0.29));
  const y0 = height - panelH;

  ctx.save();
  const grad = ctx.createLinearGradient(0, y0, 0, height);
  grad.addColorStop(0, '#0c1a34');
  grad.addColorStop(0.2, '#081224');
  grad.addColorStop(1, '#040914');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0, width, panelH);

  ctx.strokeStyle = 'rgba(94, 242, 255, 0.60)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(width, y0);
  ctx.stroke();

  // Left side mini radar inside cockpit dashboard
  renderArchipelagoRadar(ctx, { specs: [{ cx: 1020, cz: 820, rx: 400, rz: 340 }, { cx: 1860, cz: 1820, rx: 920, rz: 880 }, { cx: 460, cz: 1240, rx: 180, rz: 180 }, { cx: 3680, cz: 1140, rx: 820, rz: 520 }], runways: [{ id: 'RWY-09', x0: -210, z0: 0 }, { id: 'RWY-27', x0: 3620, z0: 1180 }, { id: 'RWY-01', x0: 460, z0: 1380 }], ashFront: { cx: 2120, cz: 1680, radius: 430 } }, ac, progress, 16, y0 + 18, 214, panelH - 46);

  // Six large illuminated analog instruments across center-right
  const startX = 258;
  const endX = width - 66;
  const stepX = (endX - startX) / 5;
  const dialY = y0 + panelH * 0.50;
  const radius = Math.min(58, stepX * 0.43, panelH * 0.36);

  drawAnalogDial(ctx, startX, dialY, radius, 'IAS KT', (speedKts / 210) * 270 - 135, `${Math.round(speedKts)}`, '#5ef2ff');
  drawAttitudeDial(ctx, startX + stepX, dialY, radius, pitchDeg, bankDeg);
  drawAnalogDial(ctx, startX + stepX * 2, dialY, radius, 'ALT FT', ((altFt % 1000) / 1000) * 360, `${Math.round(altFt)}`, '#56ffb8');
  drawHeadingDial(ctx, startX + stepX * 3, dialY, radius, hdgDeg);
  drawAnalogDial(ctx, startX + stepX * 4, dialY, radius, 'V/S FPM', clamp(vsiFpm / 2000, -1, 1) * 135, `${vsiFpm >= 0 ? '+' : ''}${Math.round(vsiFpm)}`, '#ffbe47');
  drawPowerFuelDial(ctx, startX + stepX * 5, dialY, radius, ac, timeSec);

  // Bottom cockpit annunciator strip (RPM · OIL · EGT · CARGO · FLAPS)
  ctx.fillStyle = '#b8d8f2';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `RPM ${Math.round(1250 + ac.throttle * 1150)}  ·  EGT ${Math.round(ac.engTempC)}°C  ·  OIL ${Math.round(ac.engOilPsi)} PSI  ·  CRATES ${progress.payloadRemaining}/${progress.payloadInitial}  ·  FLAPS ${ac.flapsDeg}°  ·  GEAR ${ac.gearDown ? 'DN' : 'UP'}`,
    (startX + endX) * 0.5,
    height - 12
  );
  ctx.restore();
}

function renderRadioAndWarnings(ctx, ac, progress, width, height, target, tDistM, timeSec, isCockpit) {
  ctx.save();
  // Unified top target pill (exact single-source distance!)
  const pillW = 350;
  const pillX = (width - pillW) * 0.5;
  const pillY = 68;
  ctx.fillStyle = 'rgba(6, 16, 36, 0.88)';
  ctx.fillRect(pillX, pillY, pillW, 26);
  ctx.strokeStyle = target.isRunway ? '#56ffb8' : '#ffcf69';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(pillX, pillY, pillW, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${target.code} · ${target.label} · ${Math.round(tDistM)} M`, pillX + pillW * 0.5, pillY + 13);

  // Co-pilot / ATC Radio Callout strip (positioned to never overlap radar or 6-dial panel)
  if (progress.latestRadio && progress.radioTimer > 0) {
    const rw = isCockpit ? 620 : 536;
    const rx = isCockpit ? (width - rw) * 0.5 : 246;
    const panelH = Math.min(224, Math.max(178, height * 0.29));
    const ry = isCockpit ? height - panelH - 36 : height - 42;
    ctx.fillStyle = 'rgba(6, 18, 40, 0.90)';
    ctx.fillRect(rx, ry, rw, 28);
    ctx.strokeStyle = 'rgba(94, 242, 255, 0.58)';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(rx, ry, rw, 28);
    ctx.fillStyle = '#5ef2ff';
    ctx.textAlign = 'left';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`[${progress.latestRadio.from}]`, rx + 10, ry + 14);
    ctx.fillStyle = '#edf7ff';
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(progress.latestRadio.text.slice(0, 64), rx + 132, ry + 14);
  }

  // Critical / Warning Banner
  if (ac.warningText) {
    const isCrit = ac.warningSeverity === 'critical';
    const flash = isCrit && Math.sin(timeSec * 10) < -0.2;
    const bw = 500;
    const bx = (width - bw) * 0.5;
    const by = 100;
    ctx.fillStyle = flash ? 'rgba(135, 18, 30, 0.92)' : 'rgba(8, 18, 40, 0.90)';
    ctx.fillRect(bx, by, bw, 28);
    ctx.strokeStyle = isCrit ? '#ff4d5e' : '#ffbd47';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(bx, by, bw, 28);
    ctx.fillStyle = isCrit ? '#ff8c96' : '#ffcf69';
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ac.warningText, width * 0.5, by + 14);
  }
  ctx.restore();
}

function drawDialBezel(ctx, cx, cy, r, title) {
  ctx.fillStyle = '#071022';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2d5888';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.44)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#8be8ff';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = r - (i % 3 === 0 ? 9 : 5.5);
    ctx.lineWidth = i % 3 === 0 ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  ctx.fillStyle = '#9ec7e8';
  ctx.font = `700 ${Math.max(9, Math.round(r * 0.22))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, cx, cy - r * 0.46);
}

function drawAnalogDial(ctx, cx, cy, r, title, needleDeg, valueText, accent) {
  drawDialBezel(ctx, cx, cy, r, title);
  const a = (needleDeg - 90) * DEG2RAD;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 6, cy - Math.sin(a) * 6);
  ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
  ctx.stroke();

  ctx.fillStyle = 'rgba(4, 12, 26, 0.94)';
  ctx.fillRect(cx - r * 0.58, cy + r * 0.22, r * 1.16, r * 0.38);
  ctx.strokeStyle = 'rgba(94, 242, 255, 0.38)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - r * 0.58, cy + r * 0.22, r * 1.16, r * 0.38);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.28))}px ui-monospace, monospace`;
  ctx.fillText(valueText, cx, cy + r * 0.41);
}

function drawAttitudeDial(ctx, cx, cy, r, pitchDeg, bankDeg) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bankDeg * DEG2RAD);
  const pShift = pitchDeg * 1.35;
  ctx.fillStyle = '#1e64ad';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pShift, r * 3, r * 1.5);
  ctx.fillStyle = '#7a4326';
  ctx.fillRect(-r * 1.5, pShift, r * 3, r * 1.5);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pShift);
  ctx.lineTo(r, pShift);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#2d5888';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffbe47';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - 8, cy);
  ctx.moveTo(cx + r * 0.55, cy);
  ctx.lineTo(cx + 8, cy);
  ctx.stroke();
  ctx.fillStyle = '#ffbe47';
  ctx.fillRect(cx - 2, cy - 2, 4, 4);
}

function drawHeadingDial(ctx, cx, cy, r, hdgDeg) {
  drawDialBezel(ctx, cx, cy, r, 'HDG');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-hdgDeg * DEG2RAD);
  ctx.fillStyle = '#ffbe47';
  ctx.font = `700 ${Math.max(9, Math.round(r * 0.26))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r * 0.62);
  ctx.fillStyle = '#b8dff7';
  ctx.fillText('E', r * 0.64, 0);
  ctx.fillText('S', 0, r * 0.62);
  ctx.fillText('W', -r * 0.64, 0);
  ctx.restore();

  ctx.fillStyle = '#5ef2ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 4);
  ctx.lineTo(cx - 5, cy - r + 12);
  ctx.lineTo(cx + 5, cy - r + 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#081932';
  ctx.fillRect(cx - r * 0.50, cy - 9, r * 1.0, 18);
  ctx.strokeStyle = '#5ef2ff';
  ctx.strokeRect(cx - r * 0.50, cy - 9, r * 1.0, 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.28))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`, cx, cy);
}

function drawPowerFuelDial(ctx, cx, cy, r, ac, timeSec) {
  drawDialBezel(ctx, cx, cy, r, 'PWR/FL');
  const thr = clamp(ac.throttle, 0, 1);
  const fuel = clamp(ac.fuel / ac.fuelMax, 0, 1);

  ctx.lineWidth = 4.8;
  ctx.strokeStyle = 'rgba(255, 190, 71, 0.24)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 9, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();
  ctx.strokeStyle = '#ffbe47';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 9, Math.PI * 0.8, Math.PI * 0.8 + thr * Math.PI * 1.4);
  ctx.stroke();

  ctx.lineWidth = 3.8;
  ctx.strokeStyle = 'rgba(86, 255, 184, 0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 16, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();
  ctx.strokeStyle = fuel < 0.25 ? '#ff5468' : '#56ffb8';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 16, Math.PI * 0.8, Math.PI * 0.8 + fuel * Math.PI * 1.4);
  ctx.stroke();

  ctx.fillStyle = ac.stalled && Math.sin(timeSec * 12) > 0 ? '#ff4d5e' : '#132848';
  ctx.fillRect(cx - r * 0.54, cy - 9, r * 1.08, 17);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ac.stalled ? 'STALL' : `${Math.round(thr * 100)}%`, cx, cy);
}
