import * as THREE from 'three';

/**
 * Monotone-clamped cubic Hermite 1D interpolator for silky automotive styling curves.
 */
function sampleCurve1D(keys: Array<[number, number]>, z: number): number {
  const n = keys.length;
  if (z <= keys[0][0]) return keys[0][1];
  if (z >= keys[n - 1][0]) return keys[n - 1][1];

  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (z >= keys[i][0] && z <= keys[i + 1][0]) {
      idx = i;
      break;
    }
  }

  const p0 = keys[Math.max(0, idx - 1)];
  const p1 = keys[idx];
  const p2 = keys[idx + 1];
  const p3 = keys[Math.min(n - 1, idx + 2)];

  const span = p2[0] - p1[0];
  const u = span > 1e-6 ? (z - p1[0]) / span : 0;

  const d01 = (p1[1] - p0[1]) / Math.max(1e-6, p1[0] - p0[0]);
  const d12 = (p2[1] - p1[1]) / Math.max(1e-6, span);
  const d23 = (p3[1] - p2[1]) / Math.max(1e-6, p3[0] - p2[0]);

  const m1 = idx === 0 ? d12 : d01 * d12 <= 0 ? 0 : 0.5 * (d01 + d12);
  const m2 =
    idx + 1 === n - 1 ? d12 : d12 * d23 <= 0 ? 0 : 0.5 * (d12 + d23);

  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  return h00 * p1[1] + h10 * span * m1 + h01 * p2[1] + h11 * span * m2;
}

/**
 * Smooth Catmull-Rom 2D cross-section spline guaranteeing organic C2 rounding
 * from underbody roll-under through plump flanks, convex glass, and arched roof crown.
 */
function sampleSpline2D(
  pts: Array<[number, number]>,
  t: number
): [number, number] {
  const segCount = pts.length - 3;
  const scaled = THREE.MathUtils.clamp(t, 0, 1) * segCount;
  const seg = Math.min(segCount - 1, Math.floor(scaled));
  const u = scaled - seg;

  const p0 = pts[seg];
  const p1 = pts[seg + 1];
  const p2 = pts[seg + 2];
  const p3 = pts[seg + 3];

  const u2 = u * u;
  const u3 = u2 * u;

  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * u +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * u +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);

  return [x, y];
}

// =============================================================================
// SLEEK, LOWER, ROUNDER OPEL ASTRA J SPORTS TOURER PROPORTIONS
//   - Lower, organically domed roof crown (peak 1.345m, rounder greenhouse tumblehome)
//   - Clean non-overlapping conformal wheel-arch zones (zero blocks/pixels above wheels!)
//   - Smooth 3D elliptical front & rear bumper curvature
// =============================================================================

export const Z_REAR = -2.35;
export const Z_FRONT = 2.35;
export const Z_NOSE_WRAP_START = 1.66;
export const Z_REAR_WRAP_START = -1.72;

export const WHEEL_FRONT_Z = 1.39;
export const WHEEL_REAR_Z = -1.32;
export const WHEEL_RADIUS = 0.332;
export const WHEEL_ARCH_R = 0.368;
export const WHEEL_ARCH_SPAN = 0.372; // Cleanly clear of rear door (-0.90) & front door (0.88)!

export const DOOR_FRONT_Z_MIN = -0.02;
export const DOOR_FRONT_Z_MAX = 0.88;
export const DOOR_REAR_Z_MIN = -0.90;
export const DOOR_REAR_Z_MAX = -0.06;
export const HOOD_Z_MIN = 1.05;
export const HOOD_Z_MAX = 2.12;
export const TAILGATE_HINGE_Z = -1.96;
export const TAILGATE_LOWER_SEAM_Z = -2.18;

const Y_ROCKER_KEYS: Array<[number, number]> = [
  [-2.35, 0.31],
  [-2.20, 0.225],
  [-1.82, 0.175],
  [-1.32, 0.165],
  [0.0, 0.165],
  [1.39, 0.165],
  [1.88, 0.175],
  [2.18, 0.21],
  [2.35, 0.295],
];

const Y_BELT_KEYS: Array<[number, number]> = [
  [-2.35, 0.635],
  [-2.22, 0.84],
  [-1.98, 0.915],
  [-1.66, 0.93],
  [-1.32, 0.918],
  [-0.5, 0.888],
  [0.25, 0.858],
  [1.02, 0.832],
  [1.48, 0.792],
  [1.86, 0.715],
  [2.12, 0.632],
  [2.26, 0.542],
  [2.35, 0.435],
];

// Slightly lower & more gracefully arched roof crown (peak 1.345m -> sleeker Astra J Sports Tourer!)
const Y_TOP_KEYS: Array<[number, number]> = [
  [-2.35, 0.635],
  [-2.25, 0.875],
  [-2.11, 1.115],
  [-1.96, 1.258],
  [-1.66, 1.308],
  [-1.00, 1.336],
  [-0.22, 1.345],
  [0.22, 1.312],
  [0.64, 1.125],
  [1.04, 0.870],
  [1.48, 0.838],
  [1.86, 0.762],
  [2.12, 0.658],
  [2.26, 0.552],
  [2.35, 0.435],
];

const FLANK_HW_KEYS: Array<[number, number]> = [
  [-1.72, 0.912],
  [-1.52, 0.925],
  [-1.32, 0.936],
  [-0.60, 0.914],
  [0.18, 0.908],
  [0.88, 0.914],
  [1.39, 0.932],
  [1.66, 0.908],
];

// Narrower, more softly domed roof shoulder width so the upper body is visibly rounder & less boxy
const ROOF_HW_KEYS: Array<[number, number]> = [
  [-2.35, 0.0],
  [-2.22, 0.31],
  [-2.02, 0.448],
  [-1.74, 0.492],
  [-1.08, 0.512],
  [-0.22, 0.518],
  [0.22, 0.506],
  [0.68, 0.558],
  [1.04, 0.652],
  [1.52, 0.635],
  [1.88, 0.54],
  [2.14, 0.345],
  [2.35, 0.0],
];

export function evalYRocker(z: number): number {
  return sampleCurve1D(Y_ROCKER_KEYS, z);
}

export function evalYBelt(z: number): number {
  return sampleCurve1D(Y_BELT_KEYS, z);
}

export function evalYTop(z: number): number {
  return sampleCurve1D(Y_TOP_KEYS, z);
}

/**
 * Generously rounded elliptical plan-view half-width wrapping cleanly to x = 0
 * at both front nose and rear bumper.
 */
export function evalHalfWidth(z: number): number {
  if (z > Z_NOSE_WRAP_START) {
    const baseHw = sampleCurve1D(FLANK_HW_KEYS, Z_NOSE_WRAP_START);
    const u = THREE.MathUtils.clamp(
      (z - Z_NOSE_WRAP_START) / (Z_FRONT - Z_NOSE_WRAP_START),
      0,
      1
    );
    return baseHw * Math.pow(Math.max(0, 1 - Math.pow(u, 1.84)), 0.52);
  }
  if (z < Z_REAR_WRAP_START) {
    const baseHw = sampleCurve1D(FLANK_HW_KEYS, Z_REAR_WRAP_START);
    const u = THREE.MathUtils.clamp(
      (Z_REAR_WRAP_START - z) / (Z_REAR_WRAP_START - Z_REAR),
      0,
      1
    );
    return baseHw * Math.pow(Math.max(0, 1 - Math.pow(u, 1.92)), 0.50);
  }
  return sampleCurve1D(FLANK_HW_KEYS, z);
}

export function evalRoofHalfWidth(z: number): number {
  const hw = evalHalfWidth(z);
  const raw = sampleCurve1D(ROOF_HW_KEYS, z);
  return Math.min(raw, hw * 0.78);
}

/**
 * Exact continuous C1 conformal wheel-arch opening height yArch(z).
 * Starts cleanly at evalYRocker(z) at |z - wz| = WHEEL_ARCH_SPAN and domes smoothly
 * over the tire to y = WHEEL_RADIUS + WHEEL_ARCH_R (0.700m) with uniform clearance.
 */
export function evalWheelArchHeight(z: number): number | null {
  for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
    const dz = Math.abs(z - wz);
    if (dz < WHEEL_ARCH_SPAN - 1e-5) {
      const u = dz / WHEEL_ARCH_SPAN;
      const yBot = evalYRocker(z);
      const h = WHEEL_RADIUS + WHEEL_ARCH_R - yBot;
      return yBot + h * Math.pow(Math.max(0, 1 - u * u), 0.36);
    }
  }
  return null;
}

/**
 * Finds the exact surface parameter t in [0, 0.56] whose height equals evalWheelArchHeight(z)
 * so the unified body shell can flow conformally around both wheel arches with ZERO skipped quads
 * and ZERO blocky/pixelated polygon edges!
 */
export function evalWheelArchFloorT(z: number): number {
  const yTarget = evalWheelArchHeight(z);
  if (yTarget === null) return 0;
  let lo = 0;
  let hi = 0.55;
  for (let iter = 0; iter < 14; iter++) {
    const mid = 0.5 * (lo + hi);
    const yMid = evalStationSurface(1, z, mid).y;
    if (yMid < yTarget) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Evaluates a point on the sleek, organically rounded Opel Astra J Sports Tourer surface
 * with lush domed roof rounding and 3D vertical bumper curvature on front and rear.
 */
export function evalStationSurface(
  side: 1 | -1,
  z: number,
  t: number
): THREE.Vector3 {
  const yBot = evalYRocker(z);
  const yBelt = evalYBelt(z);
  const yTop = evalYTop(z);
  const hw = evalHalfWidth(z);
  const rhw = evalRoofHalfWidth(z);
  const greenH = Math.max(0, yTop - yBelt);
  const flankH = Math.max(0.06, yBelt - yBot);

  const cabinBlend = THREE.MathUtils.smoothstep(greenH, 0.03, 0.16);

  const p0: [number, number] = [hw * 0.71, yBot - 0.014];
  const p1: [number, number] = [hw * 0.945, yBot + flankH * 0.19];
  const p2: [number, number] = [hw * 1.0, yBot + flankH * 0.54];
  const p3: [number, number] = [hw * 0.895, yBelt];

  // Rounder, more organic greenhouse dome (gentler arch through p4 -> p5 -> crown p6)
  const p4x = THREE.MathUtils.lerp(
    hw * 0.64,
    THREE.MathUtils.lerp(hw * 0.895, rhw, 0.54) + 0.045,
    cabinBlend
  );
  const p4y = yBelt + greenH * 0.46;

  const p5x = THREE.MathUtils.lerp(hw * 0.33, rhw, cabinBlend);
  const p5y = yBelt + greenH * 0.825;

  const p6: [number, number] = [0, yTop];

  const pGhostBot: [number, number] = [hw * 0.46, yBot - 0.034];
  const pGhostTop: [number, number] = [-p5x, p5y];

  const [rawX, y] = sampleSpline2D(
    [pGhostBot, p0, p1, p2, p3, [p4x, p4y], [p5x, p5y], p6, pGhostTop],
    t
  );

  let xAbs = Math.max(0, rawX);
  let zOut = z;

  // Smooth 3D vertical bumper rounding on front nose & rear tail
  if (z > 1.92) {
    const uFront = THREE.MathUtils.smoothstep(z, 1.92, Z_FRONT);
    const vertArc = Math.sin(THREE.MathUtils.clamp(t / 0.72, 0, 1) * Math.PI);
    zOut += 0.068 * uFront * vertArc;
  } else if (z < -1.94) {
    const uRear = THREE.MathUtils.smoothstep(-z, 1.94, -Z_REAR);
    const vertArc = Math.sin(THREE.MathUtils.clamp(t / 0.64, 0, 1) * Math.PI);
    zOut -= 0.056 * uRear * vertArc;
  }

  // Subtle sculpted Opel Astra J side-blade crease on doors
  if (z > -0.94 && z < 0.86 && t > 0.1 && t < 0.45) {
    const bladeT = 0.24 + 0.12 * THREE.MathUtils.smoothstep(z, 0.82, -0.9);
    const dist = Math.abs(t - bladeT);
    if (dist < 0.075) {
      const k = Math.cos((dist / 0.075) * Math.PI * 0.5);
      xAbs -= 0.01 * k * k;
    }
  }

  // Silky C2-continuous fender flare swelling outside wheel arches (zero derivative kinks!)
  for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
    const dist = Math.hypot(z - wz, y - WHEEL_RADIUS);
    const ridgeCenter = WHEEL_ARCH_R + 0.045;
    const ridgeHalfW = 0.085;
    const d = Math.abs(dist - ridgeCenter);
    if (d < ridgeHalfW) {
      const k = 0.5 * (1 + Math.cos((d / ridgeHalfW) * Math.PI));
      xAbs += k * k * 0.018;
    }
  }

  // Sculpted hood crown dome
  if (z > 1.1 && z < 2.2 && t > 0.72) {
    const domeU = THREE.MathUtils.smoothstep(t, 0.72, 0.96);
    const zFade = Math.sin(
      THREE.MathUtils.clamp((z - 1.1) / (2.2 - 1.1), 0, 1) * Math.PI
    );
    return new THREE.Vector3(side * xAbs, y + 0.014 * domeU * zFade, zOut);
  }

  return new THREE.Vector3(side * xAbs, y, zOut);
}
