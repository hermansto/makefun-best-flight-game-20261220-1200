// 3D math, deterministic PRNG, and projection helpers for FROSTHAUL.

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add3(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function norm3(a) {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

// Rotate vector by Euler (pitch around X, yaw around Y, roll around Z)
export function rotateYXZ(v, pitch, yaw, roll) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // Roll around Z
  const x1 = v.x * cr - v.y * sr;
  const y1 = v.x * sr + v.y * cr;
  const z1 = v.z;

  // Pitch around X (positive pitch raises nose +Z toward +Y)
  const x2 = x1;
  const y2 = y1 * cp + z1 * sp;
  const z2 = -y1 * sp + z1 * cp;

  // Yaw around Y (positive yaw turns right +X)
  const x3 = x2 * cy + z2 * sy;
  const y3 = y2;
  const z3 = -x2 * sy + z2 * cy;

  return { x: x3, y: y3, z: z3 };
}

export function worldToLocal(p, origin, pitch, yaw, roll) {
  const d = sub3(p, origin);
  const cy = Math.cos(-yaw);
  const sy = Math.sin(-yaw);
  const cp = Math.cos(-pitch);
  const sp = Math.sin(-pitch);
  const cr = Math.cos(-roll);
  const sr = Math.sin(-roll);

  const x1 = d.x * cy + d.z * sy;
  const y1 = d.y;
  const z1 = -d.x * sy + d.z * cy;

  const x2 = x1;
  const y2 = y1 * cp + z1 * sp;
  const z2 = -y1 * sp + z1 * cp;

  const x3 = x2 * cr - y2 * sr;
  const y3 = x2 * sr + y2 * cr;
  const z3 = z2;

  return { x: x3, y: y3, z: z3 };
}

export function projectPoint(camSpace, focal, cx, cy) {
  if (camSpace.z < 1.5) return null;
  const s = focal / camSpace.z;
  return {
    x: cx + camSpace.x * s,
    y: cy - camSpace.y * s,
    s,
    z: camSpace.z,
  };
}

export function wrapDeg(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

export function angleDiffDeg(targetDeg, currentDeg) {
  let d = ((targetDeg - currentDeg + 540) % 360) - 180;
  return d;
}
