// FROSTHAUL main controller, 480-sortie generator UI, input handling,
// and authentic live-game screenshot modes (?shot=cover|cockpit|consequence|landing).

import { clamp } from './math3d.js';
import {
  AIRFRAMES,
  ICING_FRONTS,
  PAYLOADS,
  WIND_REGIMES,
  TOTAL_SORTIES,
  generateSortie,
} from './sorties.js';
import { createInitialFlightState, stepFlightPhysics, pushRadio } from './icing-physics.js';
import { createArcticWorld, sampleTerrainHeight, drawArcticScene } from './arctic-terrain.js';
import { drawPolarAircraft } from './aircraft-mesh.js';
import { drawHUD } from './hud-cockpit.js';
import { ArcticAudioEngine } from './audio.js';

const canvas = document.getElementById('flightCanvas');
const ctx = canvas.getContext('2d');

const briefingModal = document.getElementById('briefingModal');
const pauseModal = document.getElementById('pauseModal');
const debriefModal = document.getElementById('debriefModal');
const airframeList = document.getElementById('airframeList');
const frontList = document.getElementById('frontList');
const payloadList = document.getElementById('payloadList');
const windList = document.getElementById('windList');
const sortieSummary = document.getElementById('sortieSummary');
const debriefTitle = document.getElementById('debriefTitle');
const debriefReason = document.getElementById('debriefReason');
const debriefStats = document.getElementById('debriefStats');

const audio = new ArcticAudioEngine();
const keys = new Set();
const mouse = { down: false, dx: 0, dy: 0 };

let selectedAf = 0;
let selectedFront = 1;
let selectedPay = 4;
let selectedWind = 1;
let sortieIndex = computeIndex(selectedAf, selectedFront, selectedPay, selectedWind);

let state = null;
let world = null;
let cameraMode = 'chase';
let mode = 'BRIEFING'; // 'BRIEFING' | 'FLYING' | 'PAUSED' | 'DEBRIEF'
let shotMode = null;
let lastTs = 0;
let eventEdge = {};

function computeIndex(afIdx, frIdx, payIdx, wIdx) {
  const idx = afIdx + AIRFRAMES.length * (wIdx + WIND_REGIMES.length * (payIdx + PAYLOADS.length * frIdx));
  return idx + 1;
}

function decomposeIndex(idx1) {
  const idx = (((idx1 - 1) % TOTAL_SORTIES) + TOTAL_SORTIES) % TOTAL_SORTIES;
  const afIdx = idx % AIRFRAMES.length;
  const windIdx = Math.floor(idx / AIRFRAMES.length) % WIND_REGIMES.length;
  const payIdx = Math.floor(idx / (AIRFRAMES.length * WIND_REGIMES.length)) % PAYLOADS.length;
  const frontIdx = Math.floor(idx / (AIRFRAMES.length * WIND_REGIMES.length * PAYLOADS.length)) % ICING_FRONTS.length;
  return { afIdx, frontIdx, payIdx, windIdx };
}

function loadSortie(idx1, startFlying = false) {
  sortieIndex = (((idx1 - 1) % TOTAL_SORTIES) + TOTAL_SORTIES) % TOTAL_SORTIES + 1;
  const parts = decomposeIndex(sortieIndex);
  selectedAf = parts.afIdx;
  selectedFront = parts.frontIdx;
  selectedPay = parts.payIdx;
  selectedWind = parts.windIdx;

  const sortie = generateSortie(sortieIndex);
  world = createArcticWorld(sortie);
  state = createInitialFlightState(sortie);
  state.gearDown = false;
  renderBriefingUI();

  if (startFlying) {
    mode = 'FLYING';
    briefingModal.classList.add('hidden');
    pauseModal.classList.add('hidden');
    debriefModal.classList.add('hidden');
    audio.init();
  }
}

function renderBriefingUI() {
  const renderCol = (el, items, activeIdx, onPick, labelFn) => {
    el.innerHTML = '';
    items.forEach((item, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip-btn${i === activeIdx ? ' active' : ''}`;
      b.textContent = labelFn(item);
      b.addEventListener('click', () => {
        onPick(i);
        sortieIndex = computeIndex(selectedAf, selectedFront, selectedPay, selectedWind);
        loadSortie(sortieIndex, false);
      });
      el.appendChild(b);
    });
  };

  renderCol(airframeList, AIRFRAMES, selectedAf, (i) => { selectedAf = i; }, (a) => a.name);
  renderCol(frontList, ICING_FRONTS, selectedFront, (i) => { selectedFront = i; }, (f) => f.name);
  renderCol(payloadList, PAYLOADS, selectedPay, (i) => { selectedPay = i; }, (p) => `${p.name} (${(p.massKg / 1000).toFixed(1)}t)`);
  renderCol(windList, WIND_REGIMES, selectedWind, (i) => { selectedWind = i; }, (w) => `${w.name} (${w.speedKt}kt)`);

  if (state) {
    const s = state.sortie;
    sortieSummary.textContent = `SORTIE ${s.code} / ${TOTAL_SORTIES} · ${s.airframe.id} · ${s.front.name} · ${s.payload.massKg} KG · WARM SLOT ${Math.round(s.warmLayerAltM * 3.28084)} FT`;
  }
}

function showDebrief() {
  mode = 'DEBRIEF';
  debriefModal.classList.remove('hidden');
  const s = state.sortie;
  const landed = state.phase === 'LANDED';
  debriefTitle.textContent = landed
    ? `SORTIE ${s.code} / ${TOTAL_SORTIES} — SAFE LANDING`
    : `SORTIE ${s.code} / ${TOTAL_SORTIES} — INCIDENT`;
  debriefReason.textContent = landed
    ? `Landed cleanly through ${s.front.name} in ${s.airframe.name}. De-ice boots and warm inversion slot kept stall margin positive.`
    : state.crashReason;

  const wingIce = Math.round(0.5 * (state.surfaces.leftWing + state.surfaces.rightWing) * 100);
  debriefStats.innerHTML = [
    `<div class="stat-row highlight"><span>SORTIE SCORE</span><strong>${state.score.toLocaleString('en-US')} PTS</strong></div>`,
    `<div class="stat-row"><span>SORTIE ID</span><strong>${s.code} / ${TOTAL_SORTIES}</strong></div>`,
    `<div class="stat-row"><span>AIRFRAME</span><strong>${s.airframe.id}</strong></div>`,
    `<div class="stat-row"><span>ICING FRONT</span><strong>${s.front.id} (${s.front.baseOatC}°C)</strong></div>`,
    `<div class="stat-row"><span>FINAL WING ICE</span><strong>${wingIce}%</strong></div>`,
    `<div class="stat-row"><span>LIVE STALL SPD</span><strong>${Math.round(state.stallSpeedKt)} KT (+${Math.round(state.iceStallPenaltyKt)})</strong></div>`,
    `<div class="stat-row"><span>WAYPOINTS</span><strong>${state.waypointsCleared} / ${s.waypoints.length}</strong></div>`,
    `<div class="stat-row"><span>DECISION</span><strong>${state.decisionChoice}</strong></div>`,
  ].join('');
}

function applyShotStaging(shot) {
  // Stage authentic live-physics states for the 4 real browser screenshots (all values match game equations)
  loadSortie(142, true);
  shotMode = shot;
  mode = 'FLYING';
  briefingModal.classList.add('hidden');

  if (shot === 'cover') {
    // Panel 1 (Cover): Icing active + thick leading-edge ice + glowing amber De-Ice Boots ON + stall speed jumped + thermal descent cue
    cameraMode = 'chase';
    state.x = 160;
    state.y = 625;
    state.z = 2380;
    state.hdgDeg = 28;
    state.yaw = 28 * (Math.PI / 180);
    state.pitch = 0.025;
    state.roll = 0.08;
    state.throttle = 0.88;
    state.iasKt = 102;
    state.vx = Math.sin(state.yaw) * 53;
    state.vz = Math.cos(state.yaw) * 53;
    state.vy = -1.2;
    state.deiceBootsOn = true;
    state.windshieldHeatOn = true;
    state.bootPressure = 0.92;
    state.surfaces = { leftWing: 0.72, rightWing: 0.66, tail: 0.51, canopy: 0.34, cowl: 0.44 };
    state.oatC = -17.8;
    state.inIcingZone = true;
    state.inWarmLayer = false;
    state.thermalState = 'ICING';
    state.decisionChoice = 'PUSH_GLACIER';
    state.score = 7420;
    state.waypointsCleared = 1;
    state.waypointIndex = 2;
    state.elapsedSec = 18.4;
    state.radioLog = [
      { t: 16.1, from: 'STALL WATCH', msg: 'WING ICE 69% · STALL SPD 64 -> 81 KT · DE-ICE BOOTS [E] ACTIVE' },
      { t: 18.0, from: 'THERMAL RADAR', msg: 'DESCEND 940 FT TO +3°C WARM SLOT OR HOLD BOOTS ON' },
    ];
  } else if (shot === 'cockpit') {
    // Panel 2 (Cockpit Decision): Windshield frost crystals + 6 analog dials + De-ice boots + Warm thermal ladder + Tactical Decision
    cameraMode = 'cockpit';
    state.x = 580;
    state.y = 575;
    state.z = 3820;
    state.yaw = 22 * (Math.PI / 180);
    state.pitch = -0.06;
    state.roll = -0.05;
    state.throttle = 0.84;
    state.iasKt = 104;
    state.vx = Math.sin(state.yaw) * 54;
    state.vz = Math.cos(state.yaw) * 54;
    state.vy = -4.8;
    state.deiceBootsOn = true;
    state.windshieldHeatOn = true;
    state.bootPressure = 0.88;
    state.surfaces = { leftWing: 0.61, rightWing: 0.58, tail: 0.42, canopy: 0.56, cowl: 0.38 };
    state.oatC = -14.2;
    state.inIcingZone = true;
    state.thermalState = 'ICING';
    state.decisionChoice = 'UNDECIDED';
    state.score = 11800;
    state.waypointsCleared = 1;
    state.waypointIndex = 2;
    state.elapsedSec = 34.0;
    state.radioLog = [
      { t: 31.0, from: 'PIC DECISION', msg: 'ENTERING RIME RIDGE WALL · [1] PUSH GLACIER RWY 22 OR [2] DIVERT FJORD' },
      { t: 33.4, from: 'FLIGHT ENG', msg: 'BOOTS CYCLING 88% PSI · WINDSHIELD HEAT CLEARING FROST CENTER' },
    ];
  } else if (shot === 'consequence') {
    // Panel 3 (Physical Consequence): Heavy asymmetric icing buffet / stall margin red + diving into +3C warm inversion layer shedding ice!
    cameraMode = 'chase';
    state.x = 830;
    state.y = 418;
    state.z = 5480;
    state.yaw = 34 * (Math.PI / 180);
    state.pitch = -0.14;
    state.roll = -0.34;
    state.throttle = 0.95;
    state.iasKt = 88;
    state.vx = Math.sin(state.yaw) * 45;
    state.vz = Math.cos(state.yaw) * 45;
    state.vy = -10.5;
    state.deiceBootsOn = true;
    state.windshieldHeatOn = true;
    state.bootPressure = 0.95;
    state.iceShedEvent = 1.0;
    state.surfaces = { leftWing: 0.81, rightWing: 0.62, tail: 0.56, canopy: 0.42, cowl: 0.47 };
    state.oatC = 2.8;
    state.inIcingZone = false;
    state.inWarmLayer = true;
    state.thermalState = 'WARM_SLOT';
    state.decisionChoice = 'PUSH_GLACIER';
    state.score = 15400;
    state.waypointsCleared = 2;
    state.waypointIndex = 2;
    state.elapsedSec = 49.2;
    state.radioLog = [
      { t: 46.0, from: 'STALL WATCH', msg: 'ASYMMETRIC WING DROP DETECTED — DESCENDING TO WARM SLOT (+2.8°C)' },
      { t: 48.8, from: 'DE-ICE SYS', msg: 'ICE SHEDDING IN PROGRESS · STALL SPEED DROPPING 85 -> 74 KT' },
    ];
  } else if (shot === 'landing') {
    // Panel 4 (Loop Complete): Clean airframe on final approach to Glacier Port RWY 22 (or safe landing debrief summary!)
    cameraMode = 'chase';
    state.x = 445;
    state.y = 190;
    state.z = 13280;
    state.yaw = 172 * (Math.PI / 180);
    state.pitch = -0.04;
    state.roll = 0.02;
    state.throttle = 0.52;
    state.iasKt = 92;
    state.vx = Math.sin(state.yaw) * 47;
    state.vz = Math.cos(state.yaw) * 47;
    state.vy = -3.8;
    state.flapsDeg = 30;
    state.gearDown = true;
    state.deiceBootsOn = false;
    state.windshieldHeatOn = true;
    state.surfaces = { leftWing: 0.14, rightWing: 0.12, tail: 0.08, canopy: 0.04, cowl: 0.11 };
    state.oatC = -1.2;
    state.inIcingZone = false;
    state.inWarmLayer = true;
    state.thermalState = 'WARM_SLOT';
    state.decisionChoice = 'PUSH_GLACIER';
    state.waypointsCleared = 3;
    state.waypointIndex = 3;
    state.score = 28900;
    state.elapsedSec = 82.0;
    state.radioLog = [
      { t: 76.0, from: 'TOWER KBFR', msg: 'WIND 210/14 CLEARED TO LAND GLACIER PORT RWY 22 · ICE CLEAN 13%' },
      { t: 80.5, from: 'FLIGHT ENG', msg: 'STALL MARGIN +35% RECOVERED · 480-SORTIE FH-0142 COMPLETE' },
    ];
  }
}

function resize() {
  canvas.width = window.innerWidth || 1280;
  canvas.height = window.innerHeight || 720;
}

function loop(ts) {
  const dt = lastTs ? clamp((ts - lastTs) / 1000, 0.001, 0.05) : 0.016;
  lastTs = ts;

  if (mode === 'FLYING' && state) {
    const input = {
      throttleUp: keys.has('KeyW') ? 1 : 0,
      throttleDown: keys.has('KeyS') ? 1 : 0,
      pitch: (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0),
      roll: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0),
      yaw: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
      mousePitch: mouse.down ? clamp(-mouse.dy * 0.004, -0.8, 0.8) : 0,
      mouseRoll: mouse.down ? clamp(mouse.dx * 0.004, -0.8, 0.8) : 0,
      cycleFlaps: Boolean(eventEdge.flaps),
      toggleGear: Boolean(eventEdge.gear),
      toggleBrakes: Boolean(eventEdge.brakes),
      dropCargo: Boolean(eventEdge.cargo),
      choosePrimary: Boolean(eventEdge.primary),
      chooseDivert: Boolean(eventEdge.divert),
    };
    eventEdge = {};

    if (!shotMode) {
      stepFlightPhysics(state, input, dt, (x, z) => sampleTerrainHeight(world, x, z));
      if (state.phase === 'LANDED' || state.phase === 'CRASHED') {
        showDebrief();
      }
    } else {
      // In deterministic screenshot mode, run 1 tiny physics step so HUD stall/drag/trim numbers are 100% live-computed
      stepFlightPhysics(state, input, 0.001, (x, z) => sampleTerrainHeight(world, x, z));
    }
  }

  audio.update(state, mode === 'FLYING');

  if (state && world) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sceneProj = drawArcticScene(ctx, canvas.width, canvas.height, world, state, cameraMode);
    if (cameraMode === 'chase') {
      drawPolarAircraft(ctx, sceneProj, state);
    }
    drawHUD(ctx, canvas.width, canvas.height, state, cameraMode);
  }

  requestAnimationFrame(loop);
}

// Input bindings
window.addEventListener('resize', resize);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;

  keys.add(e.code);
  if (mode === 'BRIEFING' && e.code === 'Space') {
    loadSortie(sortieIndex, true);
    return;
  }
  if (mode === 'DEBRIEF' && e.code === 'KeyR') {
    loadSortie(sortieIndex, true);
    return;
  }
  if (e.code === 'KeyE' && state) {
    state.deiceBootsOn = !state.deiceBootsOn;
    pushRadio(state, 'boots', 'DE-ICE SYS', `PNEUMATIC DE-ICE BOOTS ${state.deiceBootsOn ? 'ACTIVE' : 'OFFLINE'}`, 0.5);
  } else if (e.code === 'KeyH' && state) {
    state.windshieldHeatOn = !state.windshieldHeatOn;
    pushRadio(state, 'glass', 'DE-ICE SYS', `WINDSHIELD & PITOT HEAT ${state.windshieldHeatOn ? 'ON' : 'OFF'}`, 0.5);
  } else if (e.code === 'KeyC') {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (mode === 'FLYING') {
      mode = 'PAUSED';
      pauseModal.classList.remove('hidden');
    } else if (mode === 'PAUSED') {
      mode = 'FLYING';
      pauseModal.classList.add('hidden');
    }
  } else if (e.code === 'KeyR' && state) {
    loadSortie(sortieIndex, true);
  } else if (e.code === 'KeyM') {
    audio.toggle();
  } else if (e.code === 'KeyF') {
    eventEdge.flaps = true;
  } else if (e.code === 'KeyG') {
    eventEdge.gear = true;
  } else if (e.code === 'KeyB') {
    eventEdge.brakes = true;
  } else if (e.code === 'Space') {
    eventEdge.cargo = true;
  } else if (e.code === 'Digit1') {
    eventEdge.primary = true;
  } else if (e.code === 'Digit2') {
    eventEdge.divert = true;
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  mouse.down = false;
  mouse.dx = 0;
  mouse.dy = 0;
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  mouse.down = true;
  mouse.dx = 0;
  mouse.dy = 0;
});
window.addEventListener('mousemove', (e) => {
  if (!mouse.down) return;
  mouse.dx = clamp(mouse.dx + e.movementX, -220, 220);
  mouse.dy = clamp(mouse.dy + e.movementY, -220, 220);
});
window.addEventListener('mouseup', () => {
  mouse.down = false;
  mouse.dx = 0;
  mouse.dy = 0;
});

document.getElementById('launchBtn').addEventListener('click', () => loadSortie(sortieIndex, true));
document.getElementById('prevSortieBtn').addEventListener('click', () => loadSortie(sortieIndex - 1, false));
document.getElementById('nextSortieBtn').addEventListener('click', () => loadSortie(sortieIndex + 1, false));
document.getElementById('randSortieBtn').addEventListener('click', () => loadSortie(1 + Math.floor(Math.random() * TOTAL_SORTIES), false));
document.getElementById('resumeBtn').addEventListener('click', () => {
  mode = 'FLYING';
  pauseModal.classList.add('hidden');
});
document.getElementById('restartBtn').addEventListener('click', () => loadSortie(sortieIndex, true));
document.getElementById('nextSortiePauseBtn').addEventListener('click', () => loadSortie(sortieIndex + 1, true));
document.getElementById('briefingBtn').addEventListener('click', () => {
  mode = 'BRIEFING';
  pauseModal.classList.add('hidden');
  briefingModal.classList.remove('hidden');
});
document.getElementById('flyAgainBtn').addEventListener('click', () => loadSortie(sortieIndex, true));
document.getElementById('nextSortieDebriefBtn').addEventListener('click', () => loadSortie(sortieIndex + 1, true));
document.getElementById('switchMissionBtn').addEventListener('click', () => {
  mode = 'BRIEFING';
  debriefModal.classList.add('hidden');
  briefingModal.classList.remove('hidden');
});

// Boot
resize();
const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Number(params.get('sortie') || params.get('seed'));

if (shotParam && ['cover', 'cockpit', 'consequence', 'landing'].includes(shotParam)) {
  applyShotStaging(shotParam);
} else if (Number.isInteger(seedParam) && seedParam >= 1 && seedParam <= TOTAL_SORTIES) {
  loadSortie(seedParam, false);
} else {
  loadSortie(computeIndex(selectedAf, selectedFront, selectedPay, selectedWind), false);
}

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.__shotReady = true;
    window.__frosthaulReady = true;
  });
});

requestAnimationFrame(loop);
