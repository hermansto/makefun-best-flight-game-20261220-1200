// 3D vector math, coordinate transforms, perspective projection, near-plane clipping,
// and deterministic PRNG for Vespera Nightwing.

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function wrapDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

// Forward vector from yaw (0 = +Z north, +yaw = clockwise east) and pitch (+pitch = nose up).
export function forwardFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: Math.cos(yaw) * cp,
  };
}

// Transform world point (dx, dy, dz) relative to camera into camera space:
// camera forward = +Z, right = +X, up = +Y.
export function worldToCameraSpace(dx, dy, dz, cam) {
  // Step 1: inverse yaw around Y
  const cy = Math.cos(-cam.yaw);
  const sy = Math.sin(-cam.yaw);
  const x1 = dx * cy + dz * sy;
  const z1 = -dx * sy + dz * cy;
  const y1 = dy;

  // Step 2: inverse pitch around X (positive pitch tilts nose/camera up -> world tilts down)
  const cp = Math.cos(-cam.pitch);
  const sp = Math.sin(-cam.pitch);
  const y2 = y1 * cp + z1 * sp;
  const z2 = -y1 * sp + z1 * cp;
  const x2 = x1;

  // Step 3: inverse roll around Z (positive roll banks right -> world rotates CCW in view)
  const cr = Math.cos(-cam.roll);
  const sr = Math.sin(-cam.roll);
  const x3 = x2 * cr - y2 * sr;
  const y3 = x2 * sr + y2 * cr;
  return { x: x3, y: y3, z: z2 };
}

export function cameraToWorldSpace(lx, ly, lz, cam) {
  const cr = Math.cos(cam.roll);
  const sr = Math.sin(cam.roll);
  const x1 = lx * cr - ly * sr;
  const y1 = lx * sr + ly * cr;
  const z1 = lz;

  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const y2 = y1 * cp - z1 * sp;
  const z2 = y1 * sp + z1 * cp;
  const x2 = x1;

  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const x3 = x2 * cy + z2 * sy;
  const z3 = -x2 * sy + z2 * cy;
  return { x: x3, y: y2, z: z3 };
}

// Build an orthonormal camera frame {right, up, forward} in world coordinates.
export function cameraBasis(cam) {
  const forward = forwardFromAngles(cam.yaw, cam.pitch);
  const right0 = { x: Math.cos(cam.yaw), y: 0, z: -Math.sin(cam.yaw) };
  const up0 = {
    x: -Math.sin(cam.yaw) * Math.sin(cam.pitch),
    y: Math.cos(cam.pitch),
    z: -Math.cos(cam.yaw) * Math.sin(cam.pitch),
  };
  const cr = Math.cos(cam.roll);
  const sr = Math.sin(cam.roll);
  const right = {
    x: right0.x * cr + up0.x * sr,
    y: right0.y * cr + up0.y * sr,
    z: right0.z * cr + up0.z * sr,
  };
  const up = {
    x: -right0.x * sr + up0.x * cr,
    y: -right0.y * sr + up0.y * cr,
    z: -right0.z * sr + up0.z * cr,
  };
  return { forward, right, up };
}

export function projectCameraPoint(pt, width, height, fov, near = 4) {
  if (pt.z <= near) return null;
  const f = (height * 0.5) / Math.tan(fov * 0.5);
  const scale = f / pt.z;
  return {
    x: width * 0.5 + pt.x * scale,
    y: height * 0.5 - pt.y * scale,
    z: pt.z,
    scale,
  };
}

export function projectWorldPoint(wx, wy, wz, cam, width, height, fov, near = 4) {
  const rel = worldToCameraSpace(wx - cam.x, wy - cam.y, wz - cam.z, cam);
  return projectCameraPoint(rel, width, height, fov, near);
}

// Clip a polygon in camera space against z >= near using Sutherland-Hodgman.
export function clipPolygonNear(pts, near = 8) {
  if (pts.length < 3) return [];
  let allIn = true;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].z < near) {
      allIn = false;
      break;
    }
  }
  if (allIn) return pts;

  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const aIn = a.z >= near;
    const bIn = b.z >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a.z) / (b.z - a.z);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: near,
      });
    }
  }
  return out;
}

// Clip a 3D line segment in camera space against z >= near.
export function clipSegmentNear(a, b, near = 8) {
  const aIn = a.z >= near;
  const bIn = b.z >= near;
  if (!aIn && !bIn) return null;
  if (aIn && bIn) return [a, b];
  const t = (near - a.z) / (b.z - a.z);
  const mid = {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: near,
  };
  return aIn ? [a, mid] : [mid, b];
}

// Deterministic PRNG (Mulberry32) for reproducible stars, windows, and wave phases.
export function createRng(seed = 20261220) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dist2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}
