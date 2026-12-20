// Main simulation controller for Vespera Nightwing:
// fixed-timestep flight loop, keyboard & mouse controls, mission switching,
// pause/briefing/debrief overlays, and deterministic ?shot= showcase states.

import { FlightAudio } from './audio.js';
import { createAircraftState, stepFlightPhysics } from './flight-model.js';
import { renderHudAndInstruments } from './instruments.js';
import { clamp, DEG2RAD, RAD2DEG } from './math3d.js';
import { checkRingPassage, computeFinalScore, createMissionProgress, MISSIONS } from './missions.js';
import { buildFlightCamera, renderScene } from './renderer.js';
import { buildArchipelagoWorld } from './terrain.js';

const canvas = document.getElementById('flightCanvas');
const ctx = canvas.getContext('2d');

const ui = {
  briefingModal: document.getElementById('briefingModal'),
  pauseModal: document.getElementById('pauseModal'),
  debriefModal: document.getElementById('debriefModal'),
  mission1Btn: document.getElementById('mission1Btn'),
  mission2Btn: document.getElementById('mission2Btn'),
  launchBtn: document.getElementById('launchBtn'),
  resumeBtn: document.getElementById('resumeBtn'),
  restartBtn: document.getElementById('restartBtn'),
  briefingBtn: document.getElementById('briefingBtn'),
  debriefEyebrow: document.getElementById('debriefEyebrow'),
  debriefTitle: document.getElementById('debriefTitle'),
  debriefReason: document.getElementById('debriefReason'),
  debriefStats: document.getElementById('debriefStats'),
  flyAgainBtn: document.getElementById('flyAgainBtn'),
  switchMissionBtn: document.getElementById('switchMissionBtn'),
};

const audio = new FlightAudio();
const keys = new Set();
const mouseSteer = { active: false, dx: 0, dy: 0 };

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot') || '';
const seedParam = Number(params.get('seed') || 20261220);

let selectedMissionId = 'mail';
let gameState = shotMode ? 'flying' : 'briefing'; // 'briefing' | 'flying' | 'paused' | 'debrief'
let camMode = 'chase'; // 'chase' | 'cockpit'
let world = buildArchipelagoWorld(seedParam);
let progress = createMissionProgress(selectedMissionId);
let aircraft = createAircraftState(progress.def, 'runway');
let debriefShown = false;
let lastFrameMs = 0;
let accumulator = 0;
let simTime = 0;
let lastWarnBeepSec = 0;

function syncOverlays() {
  ui.briefingModal.classList.toggle('hidden', gameState !== 'briefing');
  ui.pauseModal.classList.toggle('hidden', gameState !== 'paused');
  ui.debriefModal.classList.toggle('hidden', gameState !== 'debrief');
  ui.mission1Btn.classList.toggle('active', selectedMissionId === 'mail');
  ui.mission2Btn.classList.toggle('active', selectedMissionId === 'caldera');
}

function startSortie(missionId, preset = 'runway') {
  selectedMissionId = MISSIONS[missionId] ? missionId : 'mail';
  progress = createMissionProgress(selectedMissionId);
  aircraft = createAircraftState(progress.def, preset);
  debriefShown = false;
  gameState = 'flying';
  syncOverlays();
  audio.unlock();
}

function showDebrief() {
  if (debriefShown) return;
  debriefShown = true;
  const summary = computeFinalScore(
    progress,
    aircraft.fuel / aircraft.fuelMax,
    aircraft.elapsed,
    aircraft.landingQuality
  );
  if (aircraft.landed) {
    progress.completed = true;
    ui.debriefEyebrow.textContent = 'CALDERA BAY · RUNWAY 27 · MISSION COMPLETE';
    ui.debriefTitle.textContent = `SORTIE COMPLETE — ${summary.totalScore.toLocaleString('en-US')} PTS`;
    ui.debriefReason.textContent = aircraft.landingInfo;
    audio.playLandingSuccess();
  } else {
    ui.debriefEyebrow.textContent = 'SORTIE DEBRIEF · AIRFRAME LOST';
    ui.debriefTitle.textContent = 'FLIGHT TERMINATED';
    ui.debriefReason.textContent = aircraft.crashReason || 'Aircraft lost over Vespera Archipelago.';
    audio.playCrash();
  }

  const mm = String(Math.floor(aircraft.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(aircraft.elapsed % 60)).padStart(2, '0');
  ui.debriefStats.innerHTML = `
    <div class="stat-row"><span>Rings Cleared</span><strong>${summary.ringsCleared} / ${summary.totalRings}</strong></div>
    <div class="stat-row"><span>Flight Time</span><strong>${mm}:${ss}</strong></div>
    <div class="stat-row"><span>Ring Points</span><strong>${summary.ringScore.toLocaleString('en-US')}</strong></div>
    <div class="stat-row"><span>Landing Bonus</span><strong>+${summary.landingBonus.toLocaleString('en-US')}</strong></div>
    <div class="stat-row"><span>Fuel / Time Bonus</span><strong>+${(summary.fuelBonus + summary.timeBonus).toLocaleString('en-US')}</strong></div>
    <div class="stat-row highlight"><span>TOTAL SCORE</span><strong>${summary.totalScore.toLocaleString('en-US')}</strong></div>
  `;
  gameState = 'debrief';
  syncOverlays();
}

// Deterministic showcase setups for browser screenshot verification (same physics & HUD)
function applyShowcaseState(mode) {
  if (mode === 'cover') {
    // Cover: Chase view climbing off Port Vespera RWY 09: lit runway below-ahead, glowing sea ring ahead,
    // lit harbor city on right, active Mount Vespera caldera on horizon, full moon & NW-7 lights.
    selectedMissionId = 'mail';
    progress = createMissionProgress('mail');
    progress.nextRingIndex = 0;
    progress.clearedRings = [];
    progress.score = 0;
    aircraft = createAircraftState(progress.def, {
      x: 190,
      y: 76,
      z: 10,
      yaw: 84 * DEG2RAD,
      pitch: 5.5 * DEG2RAD,
      roll: -8 * DEG2RAD,
      speed: 86,
      throttle: 0.88,
      fuel: progress.def.fuelSeconds * 0.94,
      gearDown: false,
      elapsed: 19,
    });
    camMode = 'chase';
    gameState = 'flying';
  } else if (mode === 'cockpit') {
    // Cockpit view: Lit 6-dial analog panel flying straight at glowing Lighthouse Pass ring with volcano ahead
    selectedMissionId = 'mail';
    progress = createMissionProgress('mail');
    progress.nextRingIndex = 3;
    progress.clearedRings = [
      { index: 0, centerOffset: 18, pts: 430 },
      { index: 1, centerOffset: 12, pts: 480 },
      { index: 2, centerOffset: 22, pts: 410 },
    ];
    progress.score = 1320;
    const r3 = progress.def.rings[3];
    aircraft = createAircraftState(progress.def, {
      x: r3.x - 235,
      y: r3.y - 18,
      z: r3.z - 150,
      yaw: Math.atan2(235, 150),
      pitch: 3.2 * DEG2RAD,
      roll: 4 * DEG2RAD,
      speed: 88,
      throttle: 0.76,
      fuel: progress.def.fuelSeconds * 0.76,
      gearDown: false,
      elapsed: 61,
    });
    camMode = 'cockpit';
    gameState = 'flying';
  } else if (mode === 'caldera') {
    // Banking low over lit Harbor Isle & illuminated piers toward Mount Vespera lava rim & Ring 5
    selectedMissionId = 'caldera';
    progress = createMissionProgress('caldera');
    progress.nextRingIndex = 4;
    progress.clearedRings = [
      { index: 0, centerOffset: 15, pts: 450 },
      { index: 1, centerOffset: 19, pts: 440 },
      { index: 2, centerOffset: 16, pts: 460 },
      { index: 3, centerOffset: 21, pts: 420 },
    ];
    progress.score = 1770;
    const r4 = progress.def.rings[4];
    aircraft = createAircraftState(progress.def, {
      x: 1410,
      y: 242,
      z: 1410,
      yaw: Math.atan2(r4.x - 1410, r4.z - 1410),
      pitch: 4.5 * DEG2RAD,
      roll: 22 * DEG2RAD,
      speed: 95,
      throttle: 0.84,
      fuel: progress.def.fuelSeconds * 0.64,
      gearDown: false,
      elapsed: 56,
    });
    camMode = 'chase';
    gameState = 'flying';
  } else if (mode === 'approach') {
    // Final approach to Caldera Bay Runway 27 from east (x=3880 facing 270° west):
    // full illuminated Runway 27 (3620..3140), approach strobes, PAPI 2W/2R, centerline & gear down directly ahead
    selectedMissionId = 'mail';
    progress = createMissionProgress('mail');
    progress.nextRingIndex = 8;
    progress.clearedRings = progress.def.rings.map((_, i) => ({ index: i, centerOffset: 16 + (i % 3) * 5, pts: 450 }));
    progress.score = 3580;
    aircraft = createAircraftState(progress.def, {
      x: 3885,
      y: 72,
      z: 1185,
      yaw: 269.5 * DEG2RAD,
      pitch: -1.5 * DEG2RAD,
      roll: -1.2 * DEG2RAD,
      speed: 70,
      throttle: 0.42,
      fuel: progress.def.fuelSeconds * 0.42,
      gearDown: true,
      elapsed: 106,
    });
    camMode = 'chase';
    gameState = 'flying';
  }
  syncOverlays();
}

// Event wiring
ui.mission1Btn.addEventListener('click', () => {
  selectedMissionId = 'mail';
  syncOverlays();
});
ui.mission2Btn.addEventListener('click', () => {
  selectedMissionId = 'caldera';
  syncOverlays();
});
ui.launchBtn.addEventListener('click', () => startSortie(selectedMissionId, 'runway'));
ui.resumeBtn.addEventListener('click', () => {
  gameState = 'flying';
  syncOverlays();
});
ui.restartBtn.addEventListener('click', () => startSortie(selectedMissionId, 'runway'));
ui.briefingBtn.addEventListener('click', () => {
  gameState = 'briefing';
  syncOverlays();
});
ui.flyAgainBtn.addEventListener('click', () => startSortie(selectedMissionId, 'runway'));
ui.switchMissionBtn.addEventListener('click', () => {
  gameState = 'briefing';
  syncOverlays();
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
    e.preventDefault();
  }
  keys.add(code);
  if (e.repeat) return;

  if (code === 'Digit1') {
    selectedMissionId = 'mail';
    syncOverlays();
  } else if (code === 'Digit2') {
    selectedMissionId = 'caldera';
    syncOverlays();
  } else if (code === 'Space' || code === 'Enter') {
    if (gameState === 'briefing') startSortie(selectedMissionId, 'runway');
    else if (gameState === 'debrief') startSortie(selectedMissionId, 'runway');
    else if (gameState === 'flying' && aircraft.onGround) aircraft.throttle = 1.0;
  } else if (code === 'KeyC') {
    camMode = camMode === 'chase' ? 'cockpit' : 'chase';
  } else if (code === 'KeyG' && gameState === 'flying') {
    aircraft.gearDown = !aircraft.gearDown;
    audio.unlock();
    audio.playGearClick();
  } else if (code === 'KeyB' && gameState === 'flying') {
    aircraft.brakes = !aircraft.brakes;
  } else if (code === 'KeyP' || code === 'Escape') {
    if (gameState === 'flying') {
      gameState = 'paused';
      syncOverlays();
    } else if (gameState === 'paused') {
      gameState = 'flying';
      syncOverlays();
    }
  } else if (code === 'KeyR') {
    startSortie(selectedMissionId, 'runway');
  } else if (code === 'KeyM') {
    audio.setEnabled(!audio.enabled);
    if (audio.enabled) audio.unlock();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || gameState !== 'flying') return;
  mouseSteer.active = true;
  mouseSteer.dx = 0;
  mouseSteer.dy = 0;
});
window.addEventListener('mousemove', (e) => {
  if (!mouseSteer.active) return;
  mouseSteer.dx = clamp(mouseSteer.dx + e.movementX * 0.045, -1, 1);
  mouseSteer.dy = clamp(mouseSteer.dy + e.movementY * 0.045, -1, 1);
});
window.addEventListener('mouseup', () => {
  mouseSteer.active = false;
  mouseSteer.dx = 0;
  mouseSteer.dy = 0;
});

function readFlightInput() {
  const keyPitch =
    (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  const keyRoll =
    (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const keyYaw =
    (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const throttleDelta =
    (keys.has('KeyW') || keys.has('ShiftLeft') ? 1 : 0) -
    (keys.has('KeyS') ? 1 : 0);

  // Note: ArrowDown pitches nose UP (standard flight stick convention), or allow either cleanly
  return {
    pitchCmd: clamp(keyPitch - mouseSteer.dy * 0.7, -1, 1),
    rollCmd: clamp(keyRoll + mouseSteer.dx * 0.7, -1, 1),
    yawCmd: clamp(keyYaw, -1, 1),
    throttleDelta,
    quickBoost: false,
  };
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(window.innerWidth);
  const h = Math.floor(window.innerHeight);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
}

function frame(nowMs) {
  resizeCanvas();
  const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
  lastFrameMs = nowMs;
  simTime += dt;

  if (gameState === 'flying') {
    const input = readFlightInput();
    // Clamp showcase frames so they stay crisp during screenshot capture
    if (!shotMode) {
      accumulator += dt;
      const step = 1 / 60;
      while (accumulator >= step) {
        stepFlightPhysics(aircraft, world, input, step);
        const passed = checkRingPassage(progress, aircraft.x, aircraft.y, aircraft.z);
        if (passed) audio.playRingChime(passed.ringIndex);
        accumulator -= step;
      }
    } else {
      // Tiny cosmetic life in showcase modes (navigation strobe, sea glitter, smoke, instruments)
      aircraft.elapsed += dt;
      stepFlightPhysics(aircraft, world, { pitchCmd: 0, rollCmd: 0, yawCmd: 0, throttleDelta: 0, quickBoost: false }, 0);
    }

    const speedKts = Math.hypot(aircraft.vx, aircraft.vy, aircraft.vz) * 1.94384;
    audio.updateFlight(aircraft.throttle, speedKts, gameState === 'flying');

    if ((aircraft.stalled || aircraft.fuel <= 0) && simTime - lastWarnBeepSec > 0.55) {
      lastWarnBeepSec = simTime;
      audio.playWarningBeep(aircraft.stalled);
    }

    if ((aircraft.landed || aircraft.crashed) && !shotMode) {
      showDebrief();
    }
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.scale(dpr, dpr);
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;
  const cam = buildFlightCamera(aircraft, camMode, w, h);

  renderScene(ctx, world, aircraft, progress, cam, w, h, simTime);
  renderHudAndInstruments(ctx, world, aircraft, progress, cam, w, h, simTime, audio.enabled);
  ctx.restore();

  requestAnimationFrame(frame);
}

if (shotMode) {
  applyShowcaseState(shotMode);
} else {
  syncOverlays();
}

// Expose deterministic snapshot readiness signal for headless browser screenshot tool
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.__shotReady = true;
  });
});

requestAnimationFrame(frame);
