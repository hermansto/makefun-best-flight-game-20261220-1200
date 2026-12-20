// Mission definitions, navigation rings, ring-clear checks, and sortie scoring for Vespera Nightwing.

export const MISSIONS = {
  mail: {
    id: 'mail',
    code: 'NIGHT MAIL CIRCUIT',
    subtitle: 'Depart Port Vespera RWY 09, thread 8 nocturnal harbor & caldera rings, land Caldera Bay RWY 27.',
    fuelSeconds: 195,
    minAltitudeM: 40,
    rings: [
      { x: 560, y: 105, z: 60, radius: 52, label: 'SEA GATE' },
      { x: 980, y: 145, z: 240, radius: 52, label: 'CARGO STRAIT' },
      { x: 1340, y: 185, z: 610, radius: 54, label: 'HARBOR NORTH' },
      { x: 1230, y: 235, z: 1060, radius: 55, label: 'LIGHTHOUSE PASS' },
      { x: 1490, y: 280, z: 1510, radius: 58, label: 'CALDERA WEST' },
      { x: 2050, y: 245, z: 1770, radius: 56, label: 'VESPERA RIDGE' },
      { x: 2680, y: 170, z: 1480, radius: 54, label: 'BAY CORRIDOR' },
      { x: 3020, y: 105, z: 1200, radius: 52, label: 'FINAL GATE 27' },
    ],
  },
  caldera: {
    id: 'caldera',
    code: 'CALDERA LOW-LEVEL RUN',
    subtitle: 'Tight fuel reserve · Aggressive low-altitude gates over Beacon Reef, Harbor Isle, and Mount Vespera.',
    fuelSeconds: 148,
    minAltitudeM: 26,
    rings: [
      { x: 490, y: 80, z: 180, radius: 46, label: 'BEACON SKIM' },
      { x: 440, y: 115, z: 740, radius: 46, label: 'NORTH CHANNEL' },
      { x: 850, y: 130, z: 1050, radius: 48, label: 'HARBOR ROOFTOP' },
      { x: 1260, y: 195, z: 1300, radius: 48, label: 'LAVA SADDLE' },
      { x: 1600, y: 255, z: 1580, radius: 50, label: 'CRATER EDGE' },
      { x: 2180, y: 205, z: 1660, radius: 48, label: 'EAST SPUR' },
      { x: 2740, y: 140, z: 1380, radius: 48, label: 'VALLEY DIVE' },
      { x: 3020, y: 95, z: 1190, radius: 46, label: 'SHORT FINAL 27' },
    ],
  },
};

export function createMissionProgress(missionId = 'mail') {
  const def = MISSIONS[missionId] ?? MISSIONS.mail;
  return {
    def,
    nextRingIndex: 0,
    clearedRings: [],
    score: 0,
    landingBonus: 0,
    fuelBonus: 0,
    timeBonus: 0,
    completed: false,
  };
}

export function checkRingPassage(progress, x, y, z) {
  const rings = progress.def.rings;
  if (progress.nextRingIndex >= rings.length) return null;
  const r = rings[progress.nextRingIndex];
  const d = Math.hypot(x - r.x, y - r.y, z - r.z);
  if (d <= r.radius) {
    const pts = Math.round(300 + (1 - d / r.radius) * 200);
    progress.clearedRings.push({ index: progress.nextRingIndex, centerOffset: d, pts });
    progress.nextRingIndex++;
    progress.score += pts;
    return { ringIndex: progress.nextRingIndex, pts, label: r.label };
  }
  return null;
}

export function computeFinalScore(progress, fuelFraction, elapsedSec, landingQuality) {
  const totalRings = progress.def.rings.length;
  const ringScore = progress.score;
  let completionBonus = 0;
  if (progress.completed) {
    completionBonus = 1000 + Math.round(landingQuality * 800);
    const fuelBonus = Math.round(Math.max(0, fuelFraction) * 900);
    const parTime = progress.def.id === 'caldera' ? 90 : 110;
    const timeBonus = Math.round(Math.max(0, parTime - elapsedSec) * 15);
    progress.landingBonus = completionBonus;
    progress.fuelBonus = fuelBonus;
    progress.timeBonus = timeBonus;
    progress.score = ringScore + completionBonus + fuelBonus + timeBonus;
  }
  return {
    ringsCleared: progress.clearedRings.length,
    totalRings,
    ringScore,
    landingBonus: progress.landingBonus,
    fuelBonus: progress.fuelBonus,
    timeBonus: progress.timeBonus,
    totalScore: progress.score,
  };
}
