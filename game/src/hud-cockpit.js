// High-contrast Arctic Avionics HUD, Per-Surface Icing Matrix, Thermal Ladder,
// and Cockpit Instrument Cluster with procedural windshield frost crystals.

import { clamp } from './math3d.js';
import { getActiveTarget, getBearingDistM } from './icing-physics.js';
import { TOTAL_SORTIES, getGeneratorMatrixSummary } from './sorties.js';

function drawPanel(ctx, x, y, w, h, borderColor = 'rgba(176, 214, 242, 0.55)') {
  ctx.save();
  ctx.fillStyle = 'rgba(10, 24, 42, 0.84)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, frac, fillCol, bgCol = 'rgba(255,255,255,0.12)') {
  ctx.fillStyle = bgCol;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fillCol;
  ctx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), h);
}

function drawFrostVignette(ctx, w, h, canopyIce, heatOn, time) {
  if (canopyIce < 0.05) return;
  const intensity = clamp((canopyIce - 0.04) * 1.18, 0, 0.92);
  ctx.save();

  // Ice frost vignette around windshield corners and edges
  const cx = w * 0.5;
  const cy = h * 0.46;
  const outerR = Math.hypot(w, h) * 0.56;
  const innerR = outerR * (0.68 - intensity * 0.42);
  const grad = ctx.createRadialGradient(cx, cy, Math.max(80, innerR), cx, cy, outerR);
  grad.addColorStop(0, 'rgba(225, 244, 255, 0)');
  grad.addColorStop(0.55, `rgba(216, 238, 252, ${(intensity * 0.38).toFixed(2)})`);
  grad.addColorStop(1, `rgba(242, 251, 255, ${(Math.min(0.88, intensity * 0.95)).toFixed(2)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Procedural dendritic ice crystals growing inward from cockpit frame edges
  const branches = Math.floor(24 + intensity * 34);
  ctx.strokeStyle = `rgba(244, 252, 255, ${(0.55 + intensity * 0.35).toFixed(2)})`;
  ctx.lineWidth = 2.0;
  for (let i = 0; i < branches; i++) {
    const side = i % 4;
    const t = ((i * 0.137 + 0.08) % 1);
    let x0, y0, dx, dy;
    if (side === 0) { x0 = t * w; y0 = 0; dx = (0.5 - t) * 0.4; dy = 1; }
    else if (side === 1) { x0 = t * w; y0 = h; dx = (0.5 - t) * 0.4; dy = -1; }
    else if (side === 2) { x0 = 0; y0 = t * h; dx = 1; dy = (0.5 - t) * 0.4; }
    else { x0 = w; y0 = t * h; dx = -1; dy = (0.5 - t) * 0.4; }

    const len = (46 + ((i * 53) % 95)) * intensity;
    const x1 = x0 + dx * len;
    const y1 = y0 + dy * len;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    // Side frost dendrites
    const nx = -dy * len * 0.26;
    const ny = dx * len * 0.26;
    ctx.moveTo(x0 + dx * len * 0.45, y0 + dy * len * 0.45);
    ctx.lineTo(x0 + dx * len * 0.72 + nx, y0 + dy * len * 0.72 + ny);
    ctx.moveTo(x0 + dx * len * 0.45, y0 + dy * len * 0.45);
    ctx.lineTo(x0 + dx * len * 0.72 - nx, y0 + dy * len * 0.72 - ny);
    ctx.stroke();
  }

  // Animated heater clearing arc when windshield heat is ON
  if (heatOn && canopyIce > 0.14) {
    const sweep = (Math.sin(time * 2.5) * 0.5 + 0.5) * 24;
    ctx.strokeStyle = 'rgba(255, 186, 82, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.24 + sweep, h * 0.22 + sweep * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCockpitStructure(ctx, w, h, state) {
  // Heavy upper glare-shield & windshield pillars
  ctx.save();
  ctx.fillStyle = '#111b26';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w * 0.93, h * 0.11);
  ctx.lineTo(w * 0.07, h * 0.11);
  ctx.closePath();
  ctx.fill();

  // Left & right A-pillars
  ctx.fillRect(0, 0, 26, h);
  ctx.fillRect(w - 26, 0, 26, h);

  // Lower avionics dash
  const dashY = h * 0.67;
  const dashGrad = ctx.createLinearGradient(0, dashY, 0, h);
  dashGrad.addColorStop(0, '#1b2938');
  dashGrad.addColorStop(1, '#0d1520');
  ctx.fillStyle = dashGrad;
  ctx.fillRect(0, dashY, w, h - dashY);

  ctx.strokeStyle = '#4a657e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashY);
  ctx.lineTo(w, dashY);
  ctx.stroke();

  // 6 Analog Gauges across lower dash
  const gauges = [
    { label: 'IAS', val: `${Math.round(state.iasKt)}`, unit: 'KT', needle: clamp(state.iasKt / 240, 0, 1), warn: state.stallWarning },
    { label: 'STALL', val: `${Math.round(state.stallSpeedKt)}`, unit: 'KT', needle: clamp(state.stallSpeedKt / 110, 0, 1), warn: state.iceStallPenaltyKt > 12 },
    { label: 'ALT', val: `${Math.round(state.altFt)}`, unit: 'FT', needle: clamp((state.altFt % 4000) / 4000, 0, 1), warn: false },
    { label: 'OAT', val: `${state.oatC > 0 ? '+' : ''}${state.oatC.toFixed(0)}`, unit: '°C', needle: clamp((state.oatC + 30) / 40, 0, 1), warn: state.inIcingZone },
    { label: 'EGT', val: `${state.egtC}`, unit: '°C', needle: clamp((state.egtC - 300) / 600, 0, 1), warn: state.surfaces.cowl > 0.45 },
    { label: 'FUEL', val: `${Math.round(state.fuelKg)}`, unit: 'KG', needle: clamp(state.fuelKg / state.sortie.startFuelKg, 0, 1), warn: state.fuelKg < 320 },
  ];

  const startX = 118;
  const gapX = 134;
  const gY = dashY + 74;
  const radius = 47;

  for (let i = 0; i < gauges.length; i++) {
    const g = gauges[i];
    const gx = startX + i * gapX;
    ctx.fillStyle = '#0a131d';
    ctx.strokeStyle = g.warn ? '#ff5959' : '#6f92b0';
    ctx.lineWidth = g.warn ? 3 : 2;
    ctx.beginPath();
    ctx.arc(gx, gY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tick marks
    for (let k = 0; k <= 8; k++) {
      const a = (-225 + k * 30) * (Math.PI / 180);
      ctx.strokeStyle = '#9ec2de';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * (radius - 8), gY + Math.sin(a) * (radius - 8));
      ctx.lineTo(gx + Math.cos(a) * (radius - 2), gY + Math.sin(a) * (radius - 2));
      ctx.stroke();
    }

    // Needle
    const na = (-225 + g.needle * 240) * (Math.PI / 180);
    ctx.strokeStyle = g.warn ? '#ff5d52' : '#ffb838';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx, gY);
    ctx.lineTo(gx + Math.cos(na) * (radius - 11), gY + Math.sin(na) * (radius - 11));
    ctx.stroke();

    ctx.fillStyle = '#e8f4ff';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(g.label, gx, gY - 14);
    ctx.fillStyle = g.warn ? '#ff7c74' : '#ffffff';
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(g.val, gx, gY + 17);
    ctx.fillStyle = '#95b8d4';
    ctx.font = '600 9px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(g.unit, gx, gY + 29);
  }

  // Right-hand De-Ice & Thermal Switch Console
  const swX = 935;
  const swY = dashY + 22;
  drawPanel(ctx, swX, swY, 320, 120, state.deiceBootsOn ? '#ff9f2e' : '#5d7d99');

  ctx.fillStyle = '#9bc0dc';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ANTI-ICE & THERMAL BUS', swX + 14, swY + 20);

  // Switch 1: De-Ice Boots
  ctx.fillStyle = state.deiceBootsOn ? '#ff9b24' : '#35495d';
  ctx.fillRect(swX + 14, swY + 30, 140, 32);
  ctx.fillStyle = state.deiceBootsOn ? '#101820' : '#9bb2c8';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`[E] BOOTS: ${state.deiceBootsOn ? 'ON' : 'OFF'}`, swX + 22, swY + 51);

  // Switch 2: Windshield Heat
  ctx.fillStyle = state.windshieldHeatOn ? '#2fd4a7' : '#35495d';
  ctx.fillRect(swX + 166, swY + 30, 140, 32);
  ctx.fillStyle = state.windshieldHeatOn ? '#071e19' : '#9bb2c8';
  ctx.fillText(`[H] GLASS: ${state.windshieldHeatOn ? 'ON' : 'OFF'}`, swX + 174, swY + 51);

  // Bus pressure & bleed load readout
  ctx.fillStyle = '#d7ecff';
  ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`BOOT PSI: ${Math.round(state.bootPressure * 100)}%  |  BLEED: ${state.deiceBootsOn ? '-10% THR' : '0%'}`, swX + 14, swY + 82);
  ctx.fillText(`WARM SLOT: ${Math.round(state.sortie.warmLayerAltM * 3.28084)} FT (+3°C OAT)`, swX + 14, swY + 102);
  ctx.restore();
}

export function drawHUD(ctx, w, h, state, cameraMode) {
  const s = state.sortie;
  const gen = getGeneratorMatrixSummary();

  if (cameraMode === 'cockpit') {
    drawFrostVignette(ctx, w, h, state.surfaces.canopy, state.windshieldHeatOn, state.elapsedSec);
    drawCockpitStructure(ctx, w, h, state);
  }

  // 1. TOP FLIGHT TELEMETRY & SORTIE GENERATOR STRIP
  const stripH = 54;
  drawPanel(ctx, 16, 12, w - 32, stripH, state.stallWarning ? '#ff4d4d' : 'rgba(176, 214, 242, 0.58)');

  const topItems = [
    { label: 'IAS', val: `${Math.round(state.iasKt)} KT`, col: state.stallWarning ? '#ff6b6b' : '#ffffff' },
    { label: 'STALL SPD', val: `${Math.round(state.stallSpeedKt)} KT`, col: state.iceStallPenaltyKt > 12 ? '#ffae38' : '#dbeeff' },
    { label: 'ALTITUDE', val: `${state.altFt} FT`, col: '#ffffff' },
    { label: 'HDG', val: `${String(Math.round(state.hdgDeg)).padStart(3, '0')}°`, col: '#ffffff' },
    { label: 'V/S', val: `${state.vsFpm >= 0 ? '+' : ''}${state.vsFpm}`, col: state.vsFpm < -500 ? '#ffae38' : '#7df7c5' },
    { label: 'OAT', val: `${state.oatC > 0 ? '+' : ''}${state.oatC.toFixed(1)}°C`, col: state.inIcingZone ? '#62d9ff' : state.inWarmLayer ? '#ffcf66' : '#ffffff' },
    { label: `SORTIE ${s.code} / ${TOTAL_SORTIES}`, val: `${s.airframe.id} · ${s.front.id} · ${s.payload.id} · ${s.wind.id}`, col: '#ffd284' },
  ];

  const colW = (w - 60) / topItems.length;
  for (let i = 0; i < topItems.length; i++) {
    const it = topItems[i];
    const x = 30 + i * colW;
    ctx.fillStyle = '#95bad6';
    ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(it.label, x, 29);
    ctx.fillStyle = it.col;
    ctx.font = '800 17px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(it.val, x, 52);
  }

  // 2. LEFT PANEL: LIVE STALL MARGIN & AERODYNAMIC ICE CONSEQUENCE
  const leftY = 80;
  const leftW = 296;
  const leftH = 186;
  const leftBorder = state.stallWarning ? '#ff4747' : state.iceStallPenaltyKt > 10 ? '#ff9e2c' : 'rgba(176, 214, 242, 0.55)';
  drawPanel(ctx, 16, leftY, leftW, leftH, leftBorder);

  ctx.fillStyle = '#ffc96b';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LIVE STALL MARGIN & ICE PENALTY', 28, leftY + 22);

  // Big live stall speed callout: Base -> Ice Degraded!
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${Math.round(state.stallSpeedKt)} KT`, 28, leftY + 52);
  ctx.fillStyle = '#ff8c38';
  ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    state.iceStallPenaltyKt >= 1
      ? `BASE ${Math.round(state.baseStallKt)} + ICE +${Math.round(state.iceStallPenaltyKt)} KT`
      : `BASE ${Math.round(state.baseStallKt)} KT (CLEAN)`,
    128,
    leftY + 48,
  );

  // Stall margin bar
  const marginFrac = clamp(state.stallMarginPct / 65, 0, 1);
  const marginCol = state.stallMarginPct < 16 ? '#ff4242' : state.stallMarginPct < 28 ? '#ff9d24' : '#38e598';
  drawBar(ctx, 28, leftY + 64, leftW - 24, 16, marginFrac, marginCol);
  ctx.fillStyle = '#e8f5ff';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`MARGIN: +${Math.round(state.stallMarginPct)}%   AoA: ${state.aoaDeg.toFixed(1)}°`, 28, leftY + 96);

  // Status pill
  ctx.fillStyle = state.stallWarning ? 'rgba(255, 58, 58, 0.28)' : 'rgba(34, 62, 88, 0.85)';
  ctx.fillRect(28, leftY + 108, leftW - 24, 26);
  ctx.fillStyle = state.stallWarning ? '#ff7c7c' : '#9ec3e0';
  ctx.font = '800 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    state.stallWarning
      ? '! STALL BUFFET — ADD THRUST / DE-ICE [E] !'
      : `LIFT ${Math.round((1 - 0.34 * 0.5 * (state.surfaces.leftWing + state.surfaces.rightWing)) * 100)}%  DRAG +${Math.round(0.5 * 0.5 * (state.surfaces.leftWing + state.surfaces.rightWing) * 100)}%`,
    36,
    leftY + 125,
  );

  // Config pills (Flaps / Gear / Cargo / Fuel)
  ctx.fillStyle = '#c7e1f5';
  ctx.font = '700 11.5px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`FLAPS ${state.flapsDeg}°  |  GEAR ${state.gearDown ? 'DN' : 'UP'}  |  FUEL ${Math.round(state.fuelKg)} KG`, 28, leftY + 154);
  ctx.fillText(`CARGO ${state.payloadMassKg} KG (${state.cargoCrates} CR) · MASS ${state.totalMassKg} KG`, 28, leftY + 173);

  // 3. RIGHT PANEL: PER-SURFACE ICE ACCRETION & THERMAL LADDER
  const rightW = 306;
  const rightX = w - rightW - 16;
  const rightH = 236;
  const rightBorder = state.deiceBootsOn ? '#ff9b24' : 'rgba(176, 214, 242, 0.58)';
  drawPanel(ctx, rightX, leftY, rightW, rightH, rightBorder);

  ctx.fillStyle = '#ffb142';
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('STRUCTURAL ICE ACCRETION & DE-ICE', rightX + 14, leftY + 22);

  const surfRows = [
    { name: 'L-WING', val: state.surfaces.leftWing },
    { name: 'R-WING', val: state.surfaces.rightWing },
    { name: 'TAIL', val: state.surfaces.tail },
    { name: 'COWL', val: state.surfaces.cowl },
    { name: 'GLASS', val: state.surfaces.canopy },
  ];
  for (let i = 0; i < surfRows.length; i++) {
    const sr = surfRows[i];
    const ry = leftY + 36 + i * 22;
    ctx.fillStyle = '#e2f1fc';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(sr.name, rightX + 14, ry + 12);
    const col = sr.val > 0.65 ? '#ff5c3a' : sr.val > 0.38 ? '#ffaa2b' : '#7ce6ff';
    drawBar(ctx, rightX + 72, ry + 3, 152, 12, sr.val, col);
    ctx.fillStyle = col;
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(sr.val * 100)}%`, rightX + rightW - 14, ry + 12);
    ctx.textAlign = 'left';
  }

  // De-Ice Boots & Thermal Slot Bar
  const bootY = leftY + 150;
  ctx.fillStyle = state.deiceBootsOn ? 'rgba(255, 148, 24, 0.28)' : 'rgba(40, 56, 72, 0.85)';
  ctx.fillRect(rightX + 14, bootY, rightW - 28, 28);
  ctx.strokeStyle = state.deiceBootsOn ? '#ff9e24' : '#5c7894';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(rightX + 14, bootY, rightW - 28, 28);
  ctx.fillStyle = state.deiceBootsOn ? '#ffd78c' : '#9cb6cc';
  ctx.font = '800 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    `[E] DE-ICE BOOTS: ${state.deiceBootsOn ? `ACTIVE (${Math.round(state.bootPressure * 100)}% PSI)` : 'OFF'}`,
    rightX + 22,
    bootY + 18,
  );

  // Thermal Layer Ladder (Freezing Zone vs Warm Inversion Layer)
  const thY = bootY + 38;
  ctx.fillStyle = state.inIcingZone ? '#5ad4ff' : state.inWarmLayer ? '#ffd26a' : '#b8d4ea';
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    state.inWarmLayer
      ? `THERMAL: WARM SLOT (+${state.oatC.toFixed(1)}°C — MELTING)`
      : `DESCEND ${Math.max(0, state.altFt - Math.round(s.warmLayerAltM * 3.28084))} FT -> WARM SLOT (+3°C)`,
    rightX + 14,
    thY + 12,
  );
  ctx.fillStyle = '#9cc0db';
  ctx.font = '600 10.5px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`ICING FLOOR: ${Math.round(s.warmLayerTopM * 3.28084)} FT  |  WARM: ${Math.round(s.warmLayerAltM * 3.28084)} FT`, rightX + 14, thY + 32);
  ctx.fillText(`[H] WINDSHIELD HEAT: ${state.windshieldHeatOn ? 'ON' : 'OFF'}  |  RPM ${state.engineRpm}%  EGT ${state.egtC}°C`, rightX + 14, thY + 50);

  // 4. BOTTOM LEFT: TARGET & TACTICAL DECISION CARD
  const dashTop = cameraMode === 'cockpit' ? h * 0.67 + 152 : h - 148;
  const botW = 448;
  const botH = 132;
  const target = getActiveTarget(state);
  const nav = getBearingDistM(state, target);

  drawPanel(ctx, 16, dashTop, botW, botH, 'rgba(255, 190, 82, 0.72)');
  ctx.fillStyle = '#ffd284';
  ctx.font = '800 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`TARGET: ${target.label}  ·  ${(nav.dist / 1000).toFixed(2)} KM  ·  BRG ${Math.round(nav.bearingDeg)}°`, 28, dashTop + 22);

  // Tactical Decision row
  ctx.fillStyle = state.decisionChoice === 'UNDECIDED' ? '#ffad42' : '#7ef5b8';
  ctx.font = '700 11.5px ui-monospace, Menlo, Consolas, monospace';
  const decText =
    state.decisionChoice === 'UNDECIDED'
      ? '[1] PUSH GLACIER RWY 22  vs  [2] DIVERT FJORD RWY 09'
      : state.decisionChoice === 'PUSH_GLACIER'
        ? 'DECISION LOCKED: [1] PUSHING GLACIER PORT RWY 22'
        : 'DECISION LOCKED: [2] DIVERTING TO FJORD REEF RWY 09';
  ctx.fillText(decText, 28, dashTop + 43);

  // Generator proof & score bar
  ctx.fillStyle = '#9cc0dc';
  ctx.font = '600 10.5px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${gen.formula}`, 28, dashTop + 62);

  // Radio callouts
  const latestRadio = state.radioLog.slice(-2);
  ctx.font = '600 10.5px ui-monospace, Menlo, Consolas, monospace';
  for (let i = 0; i < latestRadio.length; i++) {
    const r = latestRadio[i];
    ctx.fillStyle = i === latestRadio.length - 1 ? '#ffffff' : '#9cbad4';
    ctx.fillText(`[${r.from}] ${r.msg}`.slice(0, 62), 28, dashTop + 82 + i * 18);
  }

  ctx.fillStyle = '#ffd284';
  ctx.font = '800 11.5px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`SCORE: ${state.score.toLocaleString('en-US')}   FIXES: ${state.waypointsCleared}/${s.waypoints.length}   CAM [C]: ${cameraMode.toUpperCase()}`, 28, dashTop + 122);

  // 5. CENTER FLIGHT DIRECTOR PILL & OFF-SCREEN TARGET ARROW
  const centerY = h * 0.22;
  const relRad = nav.relDeg * (Math.PI / 180);
  const isRight = nav.relDeg > 0;
  ctx.save();
  ctx.strokeStyle = '#ffb43a';
  ctx.fillStyle = 'rgba(10, 24, 42, 0.80)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(w * 0.5 - 140, centerY - 18, 280, 36, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12.5px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${isRight ? '>>' : '<<'} ${target.id ?? 'RWY'} · ${(nav.dist / 1000).toFixed(1)} KM · ${nav.relDeg >= 0 ? '+' : ''}${Math.round(nav.relDeg)}°`,
    w * 0.5,
    centerY + 4,
  );
  ctx.restore();

  // Heading tape ticks at top-center
  ctx.save();
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.45)';
  ctx.lineWidth = 1.4;
  for (let d = -40; d <= 40; d += 10) {
    const deg = Math.round((state.hdgDeg + d + 360) % 360);
    const tx = w * 0.5 + d * 5.2;
    ctx.beginPath();
    ctx.moveTo(tx, 74);
    ctx.lineTo(tx, d % 20 === 0 ? 84 : 80);
    ctx.stroke();
    if (d % 20 === 0) {
      ctx.fillStyle = '#e2f3ff';
      ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${String(deg).padStart(3, '0')}°`, tx, 96);
    }
  }
  ctx.fillStyle = '#ffad38';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 70);
  ctx.lineTo(w * 0.5 - 5, 78);
  ctx.lineTo(w * 0.5 + 5, 78);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Control hints bottom right
  if (cameraMode !== 'cockpit') {
    ctx.fillStyle = 'rgba(10, 24, 42, 0.78)';
    ctx.fillRect(w - 350, h - 36, 334, 24);
    ctx.fillStyle = '#cbe4f7';
    ctx.font = '600 10.5px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('[W/S] THR  [E] BOOTS  [H] GLASS  [1/2] DECIDE  [C] CAM  [R] RST', w - 22, h - 20);
    ctx.textAlign = 'left';
  }

  void relRad;
}
