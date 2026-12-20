// Main simulation controller for Vespera Nightwing v2 (Ashline Courier Sim):
// 3 airframes, 6 nocturnal sorties, 3 weather presets, keyboard & mouse controls,
// emergency ballast drop [Space], flaps [F], tactical decision [1/2], and deterministic ?shot= states.

import { FlightAudio } from './audio.js';
import {
  AIRFRAMES,
  computeFinalScore,
  createMissionProgress,
  getMission,
  MISSION_ORDER,
  resolveTacticalDecision,
} from './campaign.js';
import {
  createAircraftState,
  cycleFlaps,
  dropEmergencyCrate,
  KTS_PER_MPS,
  stepFlightPhysics,
} from './flight-model.js';
import { renderHudAndInstruments } from './instruments.js';
import { clamp, DEG2RAD } from './math3d.js';
import { buildFlightCamera, renderScene } from './renderer.js';
import { buildArchipelagoWorld } from './terrain.js';

const canvas = document.getElementById('flightCanvas');
const ctx = canvas.getContext('2d');

const ui = {
  briefingModal: document.getElementById('briefingModal'),
  pauseModal: document.getElementById('pauseModal'),
  debriefModal: document.getElementById('debriefModal'),
  afButtons: [
    document.getElementById('afKestrel'),
    document.getElementById('afPetrel'),
    document.getElementById('afAlbatross'),
  ],
  missionButtons: Array.from({ length: 6 }, (_, i) => document.getElementById(`mission${i}Btn`)),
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
const seedParam = Number(params.get('seed') || 20261221);

const airframeOrder = ['kestrel', 'petrel', 'albatross'];
let selectedAirframeId = 'kestrel';
let selectedMissionId = 'ashline';
let gameState = shotMode ? 'flying' : 'briefing';
let camMode = 'chase';
let world = buildArchipelagoWorld(seedParam);
let progress = createMissionProgress(selectedMissionId, selectedAirframeId);
let aircraft = createAircraftState(progress, 'runway');
let debriefShown = false;
let lastFrameMs = 0;
let accumulator = 0;
let simTime = 0;
let lastWarnBeepSec = 0;

function syncOverlays() {
  ui.briefingModal.classList.toggle('hidden', gameState !== 'briefing');
  ui.pauseModal.classList.toggle('hidden', gameState !== 'paused');
  ui.debriefModal.classList.toggle('hidden', gameState !== 'debrief');

  ui.afButtons.forEach((btn, idx) => {
    if (btn) btn.classList.toggle('active', airframeOrder[idx] === selectedAirframeId);
  });
  ui.missionButtons.forEach((btn, idx) => {
    if (btn) btn.classList.toggle('active', MISSION_ORDER[idx] === selectedMissionId);
  });
}

function startSortie(missionId, airframeId, preset = 'runway') {
  const m = getMission(missionId);
  selectedMissionId = m.id;
  selectedAirframeId = AIRFRAMES[airframeId] ? airframeId : m.defaultAirframe;
  progress = createMissionProgress(selectedMissionId, selectedAirframeId);
  aircraft = createAircraftState(progress, preset);
  debriefShown = false;
  gameState = 'flying';
  syncOverlays();
  audio.unlock();
}

function showDebrief() {
  if (debriefShown) return;
  debriefShown = true;
  const summary = computeFinalScore(progress, aircraft, aircraft.landingQuality);

  if (aircraft.landed) {
    ui.debriefEyebrow.textContent = `${aircraft.landedRunwayId || progress.activeRunwayId} · MISSION COMPLETE · ${progress.airframe.code}`;
    ui.debriefTitle.textContent = `SORTIE COMPLETE — ${summary.totalScore.toLocaleString('en-US')} PTS`;
    ui.debriefReason.textContent = aircraft.landingInfo;
    audio.playLandingSuccess();
  } else {
    ui.debriefEyebrow.textContent = `FLIGHT RECORDER · AIRFRAME LOST · ${progress.airframe.code}`;
    ui.debriefTitle.textContent = 'SORTIE TERMINATED';
    ui.debriefReason.textContent = aircraft.crashReason || 'Aircraft lost over Vespera Archipelago.';
    audio.playCrash();
  }

  const mm = String(Math.floor(aircraft.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(aircraft.elapsed % 60)).padStart(2, '0');
  const featStr = summary.feats.length ? summary.feats.join(' · ') : 'STANDARD LOG';

  ui.debriefStats.innerHTML = `
    <div class="stat-row"><span>Nav Rings</span><strong>${summary.ringsCleared} / ${summary.totalRings}</strong></div>
    <div class="stat-row"><span>Flight Time</span><strong>${mm}:${ss}</strong></div>
    <div class="stat-row"><span>Airframe Integrity</span><strong>${summary.integrity}%</strong></div>
    <div class="stat-row"><span>Payload Kept</span><strong>${progress.payloadRemaining}/${progress.payloadInitial} Crates</strong></div>
    <div class="stat-row"><span>Ring Points</span><strong>${summary.ringScore.toLocaleString('en-US')}</strong></div>
    <div class="stat-row"><span>Landing / Decision</span><strong>+${summary.landingBonus.toLocaleString('en-US')}</strong></div>
    <div class="stat-row"><span>Payload + Fuel + Time + Hull</span><strong>+${(summary.payloadBonus + summary.fuelBonus + summary.timeBonus + summary.integrityBonus).toLocaleString('en-US')}</strong></div>
    <div class="stat-row"><span>Feats Earned</span><strong>${featStr}</strong></div>
    <div class="stat-row highlight"><span>TOTAL SORTIE SCORE</span><strong>${summary.totalScore.toLocaleString('en-US')} PTS</strong></div>
  `;
  gameState = 'debrief';
  syncOverlays();
}

// Deterministic showcase setups for 4 high-impact browser screenshots (1280x720)
function applyShowcaseState(mode) {
  if (mode === 'cover') {
    // Cover: NW-7 Kestrel over moonlit Port Vespera & lit harbor, active Mount Vespera & ash squall ahead,
    // clear 8-ring lit path, radar, cargo, 6-dial strip, and crisp navigation lights.
    selectedMissionId = 'ashline';
    selectedAirframeId = 'kestrel';
    progress = createMissionProgress('ashline', 'kestrel');
    progress.nextRingIndex = 2;
    progress.clearedRings = [
      { index: 0, centerOffset: 11, pts: 470, label: 'SEA GATE' },
      { index: 1, centerOffset: 9, pts: 495, label: 'CARGO STRAIT' },
    ];
    progress.score = 965;
    progress.feats = ['BULLSEYE THREAD'];
    progress.shownRadioCount = 2;
    progress.latestRadio = progress.radioCalls[1];
    progress.radioTimer = 8;
    aircraft = createAircraftState(progress, {
      x: 1055,
      y: 154,
      z: 390,
      yaw: 82 * DEG2RAD,
      pitch: 4.8 * DEG2RAD,
      roll: -14 * DEG2RAD,
      speed: 92,
      throttle: 0.88,
      fuel: progress.airframe.fuelSeconds * 0.87,
      flapsDeg: 0,
      gearDown: false,
      elapsed: 34,
    });
    camMode = 'chase';
    gameState = 'flying';
  } else if (mode === 'cockpit') {
    // Cockpit + Tactical Decision: Full 6-dial analog + turbine dashboard + Tactical Decision card
    // triggered right before Mount Vespera ash squall with mild left-wing ash pull!
    selectedMissionId = 'ashline';
    selectedAirframeId = 'kestrel';
    progress = createMissionProgress('ashline', 'kestrel');
    progress.nextRingIndex = 4;
    progress.clearedRings = [
      { index: 0, centerOffset: 14, pts: 450, label: 'SEA GATE' },
      { index: 1, centerOffset: 12, pts: 480, label: 'CARGO STRAIT' },
      { index: 2, centerOffset: 16, pts: 440, label: 'HARBOR NORTH' },
      { index: 3, centerOffset: 11, pts: 485, label: 'LIGHTHOUSE PASS' },
    ];
    progress.score = 1855;
    progress.decisionStatus = 'active';
    progress.decisionTimer = 24;
    progress.shownRadioCount = 3;
    progress.latestRadio = progress.radioCalls[2];
    progress.radioTimer = 9;
    const r4 = progress.activeRings[4];
    aircraft = createAircraftState(progress, {
      x: r4.x - 265,
      y: r4.y - 20,
      z: r4.z - 150,
      yaw: Math.atan2(265, 150),
      pitch: 4.0 * DEG2RAD,
      roll: 6.5 * DEG2RAD,
      speed: 88,
      throttle: 0.82,
      fuel: progress.airframe.fuelSeconds * 0.68,
      flapsDeg: 0,
      gearDown: false,
      damage: { eng: 91, lWing: 76, rWing: 96, tail: 98, gear: 100 },
      damageNote: 'L WING 76% · PULLS LEFT',
      engTempC: 562,
      engOilPsi: 71,
      ashExposure: 0.38,
      elapsed: 68,
    });
    camMode = 'cockpit';
    gameState = 'flying';
  } else if (mode === 'caldera') {
    // Caldera + Cargo Relief: NW-9 Petrel banking low over Mount Vespera glowing double-vein lava
    // after dropping 2 emergency crates (-190 kg, stall -3 kt, climb +420 FPM)
    selectedMissionId = 'supply';
    selectedAirframeId = 'petrel';
    progress = createMissionProgress('supply', 'petrel');
    progress.payloadRemaining = 4;
    progress.cratesDropped = 2;
    progress.dropEvents = [{ droppedIndex: 2, massDeltaKg: 190, stallBefore: 64, stallAfter: 61, climbDeltaFpm: 420 }];
    progress.nextRingIndex = 5;
    progress.clearedRings = [
      { index: 0, centerOffset: 15, pts: 450, label: 'MAX WT GATE' },
      { index: 1, centerOffset: 14, pts: 455, label: 'ASH OUTER' },
      { index: 2, centerOffset: 12, pts: 480, label: 'HARBOR RELAY' },
      { index: 3, centerOffset: 16, pts: 445, label: 'LIGHTHOUSE ARC' },
      { index: 4, centerOffset: 10, pts: 495, label: 'VENT CORRIDOR' },
    ];
    progress.score = 2325;
    progress.decisionStatus = 'primary';
    progress.routeMode = 'primary';
    progress.activeRunwayId = 'RWY-27';
    progress.decisionBonus = 1900;
    progress.feats = ['BULLSEYE THREAD', 'EMERGENCY RELIEF HERO'];
    progress.shownRadioCount = 2;
    progress.latestRadio = progress.radioCalls[1];
    progress.radioTimer = 9;
    const r5 = progress.activeRings[5];
    aircraft = createAircraftState(progress, {
      x: r5.x - 210,
      y: r5.y - 18,
      z: r5.z - 185,
      yaw: Math.atan2(210, 185),
      pitch: 5.2 * DEG2RAD,
      roll: 20 * DEG2RAD,
      speed: 94,
      throttle: 0.86,
      fuel: progress.airframe.fuelSeconds * 0.56,
      flapsDeg: 0,
      gearDown: false,
      damage: { eng: 88, lWing: 84, rWing: 94, tail: 96, gear: 100 },
      damageNote: 'L WING 84% · PULLS LEFT',
      engTempC: 548,
      engOilPsi: 69,
      ashExposure: 0.22,
      cratesFalling: [
        { x: r5.x - 265, y: r5.y - 78, z: r5.z - 240, vx: 0, vy: -6, vz: 0, chuteOpen: true, age: 3.4 },
      ],
      elapsed: 64,
    });
    camMode = 'chase';
    gameState = 'flying';
  } else if (mode === 'approach') {
    // Final Approach to Caldera Bay RWY 27: Flaps 15°, Gear Down, PAPI 2W/2R, glowing runway & volcano!
    selectedMissionId = 'ashline';
    selectedAirframeId = 'kestrel';
    progress = createMissionProgress('ashline', 'kestrel');
    progress.nextRingIndex = 8;
    progress.clearedRings = progress.def.rings.map((r, i) => ({ index: i, centerOffset: 14 + (i % 3) * 4, pts: 460, label: r.label }));
    progress.score = 3680;
    progress.decisionStatus = 'primary';
    progress.routeMode = 'primary';
    progress.activeRunwayId = 'RWY-27';
    progress.decisionBonus = 1900;
    progress.decisionPayloadBonus = 650;
    progress.shownRadioCount = 5;
    progress.latestRadio = progress.radioCalls[4];
    progress.radioTimer = 9;
    aircraft = createAircraftState(progress, {
      x: 3910,
      y: 74,
      z: 1185,
      yaw: 269.5 * DEG2RAD,
      pitch: -1.2 * DEG2RAD,
      roll: -1.5 * DEG2RAD,
      speed: 72,
      throttle: 0.44,
      fuel: progress.airframe.fuelSeconds * 0.41,
      flapsDeg: 15,
      gearDown: true,
      elapsed: 112,
    });
    camMode = 'chase';
    gameState = 'flying';
  }
  syncOverlays();
}

// UI event wiring
ui.afButtons.forEach((btn, idx) => {
  if (!btn) return;
  btn.addEventListener('click', () => {
    selectedAirframeId = airframeOrder[idx];
    syncOverlays();
  });
});

ui.missionButtons.forEach((btn, idx) => {
  if (!btn) return;
  btn.addEventListener('click', () => {
    selectedMissionId = MISSION_ORDER[idx];
    selectedAirframeId = getMission(selectedMissionId).defaultAirframe;
    syncOverlays();
  });
});

ui.launchBtn.addEventListener('click', () => startSortie(selectedMissionId, selectedAirframeId, 'runway'));
ui.resumeBtn.addEventListener('click', () => {
  gameState = 'flying';
  syncOverlays();
});
ui.restartBtn.addEventListener('click', () => startSortie(selectedMissionId, selectedAirframeId, 'runway'));
ui.briefingBtn.addEventListener('click', () => {
  gameState = 'briefing';
  syncOverlays();
});
ui.flyAgainBtn.addEventListener('click', () => startSortie(selectedMissionId, selectedAirframeId, 'runway'));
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

  if (code === 'Space' || code === 'Enter') {
    if (gameState === 'briefing' || gameState === 'debrief') {
      startSortie(selectedMissionId, selectedAirframeId, 'runway');
    } else if (gameState === 'flying') {
      const drop = dropEmergencyCrate(aircraft, progress);
      if (drop) {
        audio.unlock();
        audio.playCargoDrop();
        progress.latestRadio = {
          atSec: 0,
          from: 'CARGO BAY',
          text: `BALLAST RELEASED −${drop.massDeltaKg} KG · STALL ${drop.stallBefore}→${drop.stallAfter} KT · CLIMB +${drop.climbDeltaFpm} FPM`,
        };
        progress.radioTimer = 7;
      }
    }
  } else if (code === 'Digit1') {
    if (gameState === 'briefing') {
      selectedAirframeId = 'kestrel';
      syncOverlays();
    } else if (gameState === 'flying' && progress.decisionStatus === 'active') {
      resolveTacticalDecision(progress, 'primary');
      audio.playRadioSquawk();
    }
  } else if (code === 'Digit2') {
    if (gameState === 'briefing') {
      selectedAirframeId = 'petrel';
      syncOverlays();
    } else if (gameState === 'flying' && progress.decisionStatus === 'active') {
      resolveTacticalDecision(progress, 'divert');
      audio.playRadioSquawk();
    }
  } else if (code === 'Digit3' && gameState === 'briefing') {
    selectedAirframeId = 'albatross';
    syncOverlays();
  } else if (code === 'KeyF' && gameState === 'flying') {
    cycleFlaps(aircraft);
    audio.unlock();
    audio.playGearClick();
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
    startSortie(selectedMissionId, selectedAirframeId, 'runway');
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
  const keyPitch = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  const keyRoll = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const keyYaw = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const throttleDelta = (keys.has('KeyW') || keys.has('ShiftLeft') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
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
    if (!shotMode) {
      accumulator += dt;
      const step = 1 / 60;
      while (accumulator >= step) {
        stepFlightPhysics(aircraft, world, progress, input, step);
        const passed = checkRingPassage(progress, aircraft.x, aircraft.y, aircraft.z);
        if (passed) {
          audio.playRingChime(passed.ringIndex);
          if (progress.decisionStatus === 'active') audio.playRadioSquawk();
        }
        accumulator -= step;
      }
    } else {
      aircraft.elapsed += dt;
      stepFlightPhysics(aircraft, world, progress, { pitchCmd: 0, rollCmd: 0, yawCmd: 0, throttleDelta: 0, quickBoost: false }, 0);
    }

    const speedKts = Math.hypot(aircraft.vx, aircraft.vy, aircraft.vz) * KTS_PER_MPS;
    audio.updateFlight(aircraft.throttle, speedKts, gameState === 'flying', aircraft.ashExposure);
    if ((aircraft.stalled || aircraft.fuel <= 0 || aircraft.ashExposure > 0.6) && simTime - lastWarnBeepSec > 0.55) {
      lastWarnBeepSec = simTime;
      audio.playWarningBeep(aircraft.stalled || aircraft.ashExposure > 0.6);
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

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.__shotReady = true;
  });
});

requestAnimationFrame(frame);
