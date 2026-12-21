// Detailed procedural 3D Polar Aircraft Mesh for FROSTHAUL.
// Renders 6 distinct airframe silhouettes with VISIBLE per-surface 3D ice crust
// growing on leading edges, glowing amber pneumatic de-ice boot strips when active,
// spinning propellers, landing gear, and ice-shedding crystal particles.

import { clamp, rotateYXZ, worldToLocal, projectPoint } from './math3d.js';

function buildAirframeFaces(af, state) {
  const s = af.wingspan * 0.5;
  const l = af.length * 0.5;
  const r = 1.65;
  const wingY = af.tailType === 'high-cargo' || af.tailType === 'quad-freighter' ? r * 0.72 : -r * 0.12;
  const sweep = af.tailType === 'swept-jet' || af.tailType === 'swept-wide' ? l * 0.34 : l * 0.10;
  const tailTop = af.tailType === 't-tail' ? r * 3.1 : r * 2.1;
  const faces = [];

  const addQuad = (v0, v1, v2, v3, color, opts = {}) => {
    faces.push({ verts: [v0, v1, v2, v3], color, ...opts });
  };
  const addTri = (v0, v1, v2, color, opts = {}) => {
    faces.push({ verts: [v0, v1, v2], color, ...opts });
  };

  // Main fuselage prism (hexagonal cross-section)
  const nose = { x: 0, y: 0.15, z: l * 1.12 };
  const fRing = [
    { x: -r * 0.82, y: r * 0.65, z: l * 0.42 },
    { x: r * 0.82, y: r * 0.65, z: l * 0.42 },
    { x: r, y: -r * 0.35, z: l * 0.42 },
    { x: 0, y: -r * 0.78, z: l * 0.42 },
    { x: -r, y: -r * 0.35, z: l * 0.42 },
  ];
  const midRing = [
    { x: -r, y: r * 0.85, z: -l * 0.18 },
    { x: r, y: r * 0.85, z: -l * 0.18 },
    { x: r * 1.08, y: -r * 0.45, z: -l * 0.18 },
    { x: 0, y: -r * 0.88, z: -l * 0.18 },
    { x: -r * 1.08, y: -r * 0.45, z: -l * 0.18 },
  ];
  const tailEnd = { x: 0, y: r * 0.35, z: -l * 1.06 };

  // Nose cone / cockpit glazing
  addTri(nose, fRing[0], fRing[1], '#1d2b38');
  addTri(nose, fRing[1], fRing[2], af.liveryPrimary);
  addTri(nose, fRing[2], fRing[3], af.liveryPrimary);
  addTri(nose, fRing[3], fRing[4], af.liveryPrimary);
  addTri(nose, fRing[4], fRing[0], '#202f3e');

  // Canopy frost crust on nose top when canopy ice builds
  if (state.surfaces.canopy > 0.12) {
    const iceA = clamp((state.surfaces.canopy - 0.1) * 1.15, 0.15, 0.92);
    addTri(
      { x: 0, y: 0.42 + state.surfaces.canopy * 0.25, z: l * 1.07 },
      { x: -r * 0.84, y: r * 0.78, z: l * 0.40 },
      { x: r * 0.84, y: r * 0.78, z: l * 0.40 },
      `rgba(232, 247, 255, ${iceA.toFixed(2)})`,
    );
  }

  // Mid fuselage body
  for (let i = 0; i < 5; i++) {
    const n = (i + 1) % 5;
    const col = i === 0 ? af.liveryAccent : i === 2 || i === 3 ? '#3a4652' : af.liveryPrimary;
    addQuad(fRing[i], fRing[n], midRing[n], midRing[i], col);
  }

  // Rear fuselage cone
  for (let i = 0; i < 5; i++) {
    const n = (i + 1) % 5;
    const col = i === 0 ? af.liveryAccent : af.liveryPrimary;
    addTri(midRing[i], midRing[n], tailEnd, col);
  }

  // Left & Right Main Wings
  const wingRootF = { x: r * 0.85, y: wingY, z: l * 0.26 };
  const wingRootB = { x: r * 0.85, y: wingY, z: -l * 0.16 };
  const lTipF = { x: -s, y: wingY + 0.45, z: l * 0.14 - sweep };
  const lTipB = { x: -s * 0.94, y: wingY + 0.45, z: -l * 0.08 - sweep };
  const rTipF = { x: s, y: wingY + 0.45, z: l * 0.14 - sweep };
  const rTipB = { x: s * 0.94, y: wingY + 0.45, z: -l * 0.08 - sweep };

  // Left Wing top + accent stripe + Flap
  addQuad(wingRootF, lTipF, lTipB, wingRootB, af.liveryAccent);
  addQuad(
    { x: -s * 0.65, y: wingY + 0.35, z: l * 0.16 - sweep * 0.65 },
    { x: -s * 0.95, y: wingY + 0.45, z: l * 0.14 - sweep },
    { x: -s * 0.94, y: wingY + 0.45, z: -l * 0.08 - sweep },
    { x: -s * 0.65, y: wingY + 0.35, z: -l * 0.12 - sweep * 0.65 },
    af.liveryPrimary,
  );

  // Right Wing top + accent stripe
  addQuad(rTipF, wingRootF, wingRootB, rTipB, af.liveryAccent);
  addQuad(
    { x: s * 0.95, y: wingY + 0.45, z: l * 0.14 - sweep },
    { x: s * 0.65, y: wingY + 0.35, z: l * 0.16 - sweep * 0.65 },
    { x: s * 0.65, y: wingY + 0.35, z: -l * 0.12 - sweep * 0.65 },
    { x: s * 0.94, y: wingY + 0.45, z: -l * 0.08 - sweep },
    af.liveryPrimary,
  );

  // Horizontal tail stabilizer + Vertical fin
  const hRootF = { x: 0, y: af.tailType === 't-tail' ? tailTop : r * 0.35, z: -l * 0.80 };
  const hRootB = { x: 0, y: af.tailType === 't-tail' ? tailTop : r * 0.35, z: -l * 1.06 };
  const hTipL = { x: -s * 0.36, y: hRootF.y + 0.1, z: -l * 0.96 };
  const hTipR = { x: s * 0.36, y: hRootF.y + 0.1, z: -l * 0.96 };
  addQuad(hRootF, hTipL, hTipL, hRootB, af.liveryAccent);
  addQuad(hRootF, hRootB, hTipR, hTipR, af.liveryAccent);

  const finF = { x: 0, y: r * 0.4, z: -l * 0.76 };
  const finT = { x: 0, y: tailTop, z: -l * 0.94 };
  const finB = { x: 0, y: r * 0.35, z: -l * 1.06 };
  addTri(finF, finT, finB, af.liveryPrimary);

  // Engine nacelles + Spinning Propeller discs
  const engineXs = af.engines === 4
    ? [-s * 0.62, -s * 0.30, s * 0.30, s * 0.62]
    : [-s * 0.38, s * 0.38];

  for (const ex of engineXs) {
    const ey = wingY - 0.15;
    const ez = l * 0.34 - (Math.abs(ex) / s) * sweep * 0.5;
    const w = af.engines === 4 ? 0.55 : 0.72;
    addQuad(
      { x: ex - w, y: ey + w, z: ez },
      { x: ex + w, y: ey + w, z: ez },
      { x: ex + w, y: ey + w, z: ez - 3.1 },
      { x: ex - w, y: ey + w, z: ez - 3.1 },
      '#364452',
    );

    // Thick 3D cowling ice accretion shell on intake lip
    const cowlIce = state.surfaces.cowl;
    if (cowlIce > 0.08) {
      const th = cowlIce * 0.72;
      addQuad(
        { x: ex - w * 1.1, y: ey + w * 1.05, z: ez + th },
        { x: ex + w * 1.1, y: ey + w * 1.05, z: ez + th },
        { x: ex + w * 1.1, y: ey + w * 1.05, z: ez - 0.55 },
        { x: ex - w * 1.1, y: ey + w * 1.05, z: ez - 0.55 },
        `rgba(238, 250, 255, ${clamp(0.35 + cowlIce * 0.62, 0.3, 0.95).toFixed(2)})`,
      );
    }
  }

  return { faces, wingY, wingRootF, lTipF, rTipF, hRootF, hTipL, hTipR, engineXs, l, r, s, sweep };
}

function drawIceAccretionAndBoots(ctx, geom, state, projectLocal) {
  // Draw thick crystalline 3D ice ridges on left wing, right wing, tail leading edges
  const drawLeadingEdge = (pStart, pEnd, iceAmt, bootActive, side) => {
    const p1 = projectLocal(pStart);
    const p2 = projectLocal(pEnd);
    if (!p1 || !p2) return;

    // Thick frosty ice crust swelling forward & upward on the leading edge
    if (iceAmt > 0.06) {
      const thick = clamp(iceAmt * 9.5, 1.8, 12.5);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(228, 246, 255, ${clamp(0.32 + iceAmt * 0.66, 0.3, 0.96).toFixed(2)})`;
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y - thick * 0.18);
      ctx.lineTo(p2.x, p2.y - thick * 0.18);
      ctx.stroke();

      // Crystalline jagged rime spikes along leading edge
      const nSpikes = Math.max(2, Math.floor(iceAmt * 9));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 1.6;
      for (let k = 1; k <= nSpikes; k++) {
        const t = k / (nSpikes + 1);
        const sx = p1.x + (p2.x - p1.x) * t;
        const sy = p1.y + (p2.y - p1.y) * t;
        const jag = 3 + iceAmt * 6.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + side * 2, sy - jag);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Bright glowing AMBER/ORANGE pneumatic de-ice boot strip when active!
    if (bootActive) {
      const pulse = 0.72 + 0.28 * Math.sin(state.bootCycleTimer * Math.PI * 4);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(255, 152, 30, ${(0.85 * pulse).toFixed(2)})`;
      ctx.shadowColor = '#ff8c1a';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 5.2 * pulse;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Inner hot orange boot core
      ctx.strokeStyle = '#fff2cc';
      ctx.lineWidth = 2.2;
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.restore();
    }
  };

  drawLeadingEdge(geom.wingRootF, geom.lTipF, state.surfaces.leftWing, state.deiceBootsOn, -1);
  drawLeadingEdge(geom.wingRootF, geom.rTipF, state.surfaces.rightWing, state.deiceBootsOn, 1);
  drawLeadingEdge(geom.hRootF, geom.hTipL, state.surfaces.tail, state.deiceBootsOn, -1);
  drawLeadingEdge(geom.hRootF, geom.hTipR, state.surfaces.tail, state.deiceBootsOn, 1);

  // Navigation wingtip strobes (Red port / Green starboard)
  const pL = projectLocal(geom.lTipF);
  const pR = projectLocal(geom.rTipF);
  if (pL) {
    ctx.fillStyle = '#ff3b4a';
    ctx.beginPath();
    ctx.arc(pL.x, pL.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (pR) {
    ctx.fillStyle = '#38ff8b';
    ctx.beginPath();
    ctx.arc(pR.x, pR.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spinning propeller arcs
  const propSpin = state.elapsedSec * (22 + state.throttle * 28);
  for (const ex of geom.engineXs) {
    const ez = geom.l * 0.36 - (Math.abs(ex) / geom.s) * geom.sweep * 0.5;
    const hub = projectLocal({ x: ex, y: geom.wingY - 0.15, z: ez });
    const tipA = projectLocal({ x: ex + Math.cos(propSpin) * 1.55, y: geom.wingY - 0.15 + Math.sin(propSpin) * 1.55, z: ez });
    const tipB = projectLocal({ x: ex - Math.cos(propSpin) * 1.55, y: geom.wingY - 0.15 - Math.sin(propSpin) * 1.55, z: ez });
    if (hub && tipA && tipB) {
      ctx.strokeStyle = 'rgba(240, 248, 255, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(tipA.x, tipA.y);
      ctx.lineTo(tipB.x, tipB.y);
      ctx.stroke();
    }
  }

  // Ice-shedding falling slabs when boots are actively shedding!
  if (state.iceShedEvent > 0.15) {
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const phase = ((state.elapsedSec * 3.8 + i * 0.23) % 1);
      const lx = side * (2.4 + (i % 5) * 1.4);
      const ly = geom.wingY - phase * 3.8;
      const lz = geom.l * 0.25 - phase * 5.5;
      const pt = projectLocal({ x: lx, y: ly, z: lz });
      if (!pt) continue;
      ctx.fillStyle = `rgba(235, 250, 255, ${(1 - phase) * 0.92})`;
      ctx.fillRect(pt.x - 3, pt.y - 2, 6, 4);
    }
    ctx.restore();
  }
}

export function drawPolarAircraft(ctx, sceneProj, state) {
  const { cam, focal, cx, cy } = sceneProj;
  const af = state.sortie.airframe;
  const geom = buildAirframeFaces(af, state);

  const projectLocal = (localPt) => {
    const rot = rotateYXZ(localPt, state.pitch, state.yaw, state.roll);
    const worldPt = { x: state.x + rot.x, y: state.y + rot.y, z: state.z + rot.z };
    return projectPoint(worldToLocal(worldPt, cam.pos, cam.pitch, cam.yaw, cam.roll), focal, cx, cy);
  };

  // Sort faces back-to-front by average camera depth
  const drawList = [];
  for (const f of geom.faces) {
    const pts = f.verts.map(projectLocal);
    if (!pts.every(Boolean)) continue;
    const avgZ = pts.reduce((acc, p) => acc + p.z, 0) / pts.length;
    drawList.push({ pts, avgZ, color: f.color });
  }
  drawList.sort((a, b) => b.avgZ - a.avgZ);

  for (const item of drawList) {
    ctx.fillStyle = item.color;
    ctx.strokeStyle = 'rgba(18, 34, 52, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(item.pts[0].x, item.pts[0].y);
    for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i].x, item.pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Landing gear struts & skis/wheels when deployed
  if (state.gearDown) {
    const gearPts = [
      { x: -2.8, y: -2.4, z: 1.2 },
      { x: 2.8, y: -2.4, z: 1.2 },
      { x: 0, y: -2.6, z: geom.l * 0.72 },
    ];
    for (const g of gearPts) {
      const p = projectLocal(g);
      const top = projectLocal({ x: g.x * 0.7, y: -0.7, z: g.z });
      if (p && top) {
        ctx.strokeStyle = '#1f2833';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = '#1a2028';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Draw prominent ice accretion crust, glowing amber de-ice boots, props, strobes
  drawIceAccretionAndBoots(ctx, geom, state, projectLocal);
}
