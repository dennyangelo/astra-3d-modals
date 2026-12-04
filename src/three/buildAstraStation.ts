import * as THREE from 'three';
import { DoorPartId, GLOW_COLORS } from './carTypes';
import {
  createContactShadowTexture,
  createDutchLicensePlateTexture,
} from './licensePlateTexture';
import {
  createRunningGlowMaterials,
  RunningGlowMaterialPair,
} from './glowShader';
import {
  DOOR_FRONT_Z_MAX,
  DOOR_FRONT_Z_MIN,
  DOOR_REAR_Z_MAX,
  DOOR_REAR_Z_MIN,
  evalHalfWidth,
  evalStationSurface,
  evalWheelArchFloorT,
  evalYTop,
  HOOD_Z_MAX,
  HOOD_Z_MIN,
  TAILGATE_HINGE_Z,
  TAILGATE_LOWER_SEAM_Z,
  WHEEL_ARCH_R,
  WHEEL_ARCH_SPAN,
  WHEEL_FRONT_Z,
  WHEEL_RADIUS,
  WHEEL_REAR_Z,
  Z_FRONT,
  Z_NOSE_WRAP_START,
  Z_REAR,
  Z_REAR_WRAP_START,
} from './astraSurface';
import {
  BodyTexturePack,
  createAstraBodyTexturePack,
} from './astraBodyTextures';

export interface AnimatedPartRig {
  id: DoorPartId;
  pivot: THREE.Group;
  axis: 'x' | 'y';
  closedAngle: number;
  openAngle: number;
  currentProgress: number;
  glow: RunningGlowMaterialPair;
  interiorLight: THREE.PointLight;
  baseLightIntensity: number;
}

export interface AstraStationRig {
  root: THREE.Group;
  turntable: THREE.Group;
  parts: Record<DoorPartId, AnimatedPartRig>;
  contactShadow: THREE.Mesh;
  updateGlowColors: (primaryHex: string, secondaryHex: string) => void;
  updatePlateText: (text: string) => void;
  updateCarColor: (paintHex: string) => void;
  dispose: () => void;
}

const DOOR_T_MIN = 0.06;
const DOOR_T_MAX = 0.785; // Cleanly below windshield (t >= 0.808) so doors NEVER develop holes!
const T_ARCH_BLEND = 0.56;
const HOOD_T_MIN = 0.64;
const TAILGATE_UPPER_T_MIN = 0.66;
const TAILGATE_LOWER_T_MIN = 0.365;

/**
 * Builds an authentic, precision 3D Chrome Opel Blitz Emblem:
 *  - Subtle gloss-black recessed backing disc for crisp contrast
 *  - Clean beveled chrome outer ring
 *  - Iconic horizontal Z-shaped Opel lightning bolt ("Blitz") with sharp spear tips
 *    extending cleanly just past both left and right edges of the ring!
 */
function buildOpelBlitzEmblem(
  radius: number,
  chromeMat: THREE.Material,
  backingMat: THREE.Material,
  backingDepth = 0.006
): THREE.Group {
  const group = new THREE.Group();

  // Solid recessed circular plinth anchoring the emblem flush into the grille/tailgate
  const backDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.94, radius * 0.96, backingDepth, 36),
    backingMat
  );
  backDisc.rotation.x = Math.PI / 2;
  backDisc.position.z = -backingDepth * 0.5;
  group.add(backDisc);

  // Crisp beveled circular chrome outer ring
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const ringHole = new THREE.Path();
  ringHole.absarc(0, 0, radius * 0.79, 0, Math.PI * 2, true);
  ringShape.holes.push(ringHole);

  const ringGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 3,
    curveSegments: 40,
  });
  group.add(new THREE.Mesh(ringGeo, chromeMat));

  // Authentic Opel Blitz horizontal Z-lightning bolt protruding past ring sides!
  const R = radius;
  const blitzShape = new THREE.Shape();
  // Left pointed spear tip -> upper horizontal arm -> right corner of upper arm ->
  // sharp Z-step down-left -> lower horizontal arm -> right pointed spear tip
  blitzShape.moveTo(-R * 1.24, R * 0.17);
  blitzShape.lineTo(R * 0.30, R * 0.20);
  blitzShape.lineTo(R * 0.02, -R * 0.02);
  blitzShape.lineTo(R * 1.24, -R * 0.17);
  blitzShape.lineTo(-R * 0.30, -R * 0.20);
  blitzShape.lineTo(-R * 0.02, R * 0.02);
  blitzShape.closePath();

  const blitzGeo = new THREE.ExtrudeGeometry(blitzShape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  const blitzMesh = new THREE.Mesh(blitzGeo, chromeMat);
  blitzMesh.position.z = 0.001;
  group.add(blitzMesh);

  return group;
}

/**
 * Builds a gently curved 3D Dutch NL License Plate & solid molded black holder plinth
 * so the plate is physically seated flush onto the curved tailgate/bumper with ZERO gaps or clipping!
 */
function buildCurvedPlateUnit(
  width: number,
  height: number,
  curveDepth: number,
  holderMat: THREE.Material,
  plateFaceMat: THREE.Material,
  backingDepth = 0.026
): THREE.Group {
  const group = new THREE.Group();
  const segs = 16;

  // Curved black surround holder extending backward by backingDepth to seat solidly into body
  const holderGeo = new THREE.BoxGeometry(
    width + 0.022,
    height + 0.016,
    backingDepth,
    segs,
    1,
    1
  );
  // Shift so front face of holder sits at z = +0.008 and back extends inward to z = 0.008 - backingDepth
  holderGeo.translate(0, 0, 0.008 - backingDepth * 0.5);
  const hPos = holderGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    const x = hPos.getX(i);
    const u = x / ((width + 0.022) * 0.5);
    hPos.setZ(i, hPos.getZ(i) - curveDepth * u * u);
  }
  holderGeo.computeVertexNormals();
  group.add(new THREE.Mesh(holderGeo, holderMat));

  // Curved front yellow NL plate face sitting 1.8mm proud of holder front face
  const faceGeo = new THREE.PlaneGeometry(width, height, segs, 1);
  const fPos = faceGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    const u = x / ((width + 0.022) * 0.5);
    fPos.setZ(i, 0.0098 - curveDepth * u * u);
  }
  faceGeo.computeVertexNormals();
  group.add(new THREE.Mesh(faceGeo, plateFaceMat));

  return group;
}

/**
 * Generates high-resolution 1024×1024 PBR maps PLUS razor-sharp window alpha masks
 * for the exact surface-carved Opel Astra J Sports Tourer rear tailgate.
 */
function createRearTailgateTextures(
  maxAnisotropy = 8,
  paintHex = '#0d1016'
): BodyTexturePack {
  const W = 1024;
  const H = 1024;

  const makeLayer = () => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    return { canvas, ctx: canvas.getContext('2d')! };
  };
  const colorLayer = makeLayer();
  const roughLayer = makeLayer();
  const metalLayer = makeLayer();
  const opaqueAlphaLayer = makeLayer();
  const glassAlphaLayer = makeLayer();

  const cCtx = colorLayer.ctx;
  const rCtx = roughLayer.ctx;
  const mCtx = metalLayer.ctx;
  const oaCtx = opaqueAlphaLayer.ctx;
  const gaCtx = glassAlphaLayer.ctx;

  cCtx.fillStyle = paintHex;
  cCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = 'rgb(38, 38, 38)';
  rCtx.fillRect(0, 0, W, H);
  mCtx.fillStyle = 'rgb(128, 128, 128)';
  mCtx.fillRect(0, 0, W, H);
  oaCtx.fillStyle = '#ffffff';
  oaCtx.fillRect(0, 0, W, H);
  gaCtx.fillStyle = '#000000';
  gaCtx.fillRect(0, 0, W, H);

  const vToY = (v: number) => (1 - v) * H;

  // 1. Wide continuous rounded-trapezoid Opel Astra J Sports Tourer rear window cutout
  // Strictly inside tailgate cutout boundary (u >= 0.135 on both sides) so ZERO chassis corner notches appear!
  const glassPath = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(W * 0.165, vToY(0.545));
    ctx.quadraticCurveTo(W * 0.5, vToY(0.505), W * 0.835, vToY(0.545));
    ctx.quadraticCurveTo(W * 0.865, vToY(0.73), W * 0.79, vToY(0.905));
    ctx.quadraticCurveTo(W * 0.5, vToY(0.94), W * 0.21, vToY(0.905));
    ctx.quadraticCurveTo(W * 0.135, vToY(0.73), W * 0.165, vToY(0.545));
    ctx.closePath();
  };

  cCtx.save();
  glassPath(cCtx);
  cCtx.strokeStyle = '#05070a';
  cCtx.lineWidth = 22;
  cCtx.lineJoin = 'round';
  cCtx.stroke();
  cCtx.restore();

  rCtx.save();
  glassPath(rCtx);
  rCtx.strokeStyle = 'rgb(140, 140, 140)';
  rCtx.lineWidth = 22;
  rCtx.stroke();
  rCtx.restore();

  oaCtx.save();
  glassPath(oaCtx);
  oaCtx.fillStyle = '#000000';
  oaCtx.fill();
  oaCtx.strokeStyle = '#ffffff';
  oaCtx.lineWidth = 10;
  oaCtx.lineJoin = 'round';
  oaCtx.stroke();
  oaCtx.restore();

  gaCtx.save();
  glassPath(gaCtx);
  gaCtx.fillStyle = '#ffffff';
  gaCtx.fill();
  gaCtx.restore();

  // 2. Ruby-red high-mounted third brake light centered in upper rear spoiler
  cCtx.fillStyle = '#cc1422';
  cCtx.fillRect(W * 0.36, vToY(0.968), W * 0.28, 15);
  rCtx.fillStyle = 'rgb(14, 14, 14)';
  rCtx.fillRect(W * 0.36, vToY(0.968), W * 0.28, 15);

  // 3. Softly curved license plate recess pocket shading (aligned cleanly with lowered straight rear plate)
  cCtx.fillStyle = 'rgba(5, 7, 10, 0.65)';
  cCtx.beginPath();
  cCtx.moveTo(W * 0.24, vToY(0.28));
  cCtx.lineTo(W * 0.76, vToY(0.28));
  cCtx.lineTo(W * 0.72, vToY(0.06));
  cCtx.lineTo(W * 0.28, vToY(0.06));
  cCtx.closePath();
  cCtx.fill();

  // 4. Crisp silver "ASTRA" lettering on the left side of tailgate
  cCtx.save();
  cCtx.fillStyle = '#cfd8e4';
  cCtx.font = '600 22px sans-serif';
  cCtx.textAlign = 'center';
  cCtx.fillText('ASTRA', W * 0.165, vToY(0.285));
  cCtx.restore();

  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.max(1, maxAnisotropy);
    tex.needsUpdate = true;
    return tex;
  };

  const colorMap = makeTex(colorLayer.canvas, true);
  const roughnessMap = makeTex(roughLayer.canvas, false);
  const metalnessMap = makeTex(metalLayer.canvas, false);
  const opaqueAlphaMap = makeTex(opaqueAlphaLayer.canvas, false);
  const glassAlphaMap = makeTex(glassAlphaLayer.canvas, false);

  return {
    colorMap,
    roughnessMap,
    metalnessMap,
    opaqueAlphaMap,
    glassAlphaMap,
    dispose() {
      colorMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
      opaqueAlphaMap.dispose();
      glassAlphaMap.dispose();
    },
  };
}

/**
 * Generates an authentic glossy ruby-red Opel Astra J Sports Tourer
 * taillight lens texture matching the real rear photo (GG CP 642) 1:1:
 *  - Clean deep ruby-red polycarbonate glass with ZERO swirly curves or artifacts
 *  - Bright warm glowing crimson reflector chamber in the upper ~70%
 *  - Crisp subtle horizontal smoked ruby-crystal lower strip (reverse / indicator lens)
 *  - Smooth darker smoked-ruby glass perimeter & fender wraparound shading
 */
function createAstraTaillightTexture(
  isInnerHalf: boolean,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Pure, smooth glossy Opel ruby-red polycarbonate glass base
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#5a050b');
  bg.addColorStop(0.14, '#aa0d16');
  bg.addColorStop(0.46, '#c8121b');
  bg.addColorStop(0.76, '#8f0912');
  bg.addColorStop(1.0, '#440308');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (isInnerHalf) {
    // INNER TAILGATE HALF (u = 0 inner nose -> u = 1 tailgate seam; y = 0 top -> y = H bottom)
    // Rich luminous crimson reflector bowl filling the main upper-center chamber (GG CP 642)
    const upperReflector = ctx.createRadialGradient(
      W * 0.56,
      H * 0.42,
      W * 0.03,
      W * 0.56,
      H * 0.42,
      W * 0.42
    );
    upperReflector.addColorStop(0.0, 'rgba(255, 78, 38, 0.92)');
    upperReflector.addColorStop(0.38, 'rgba(238, 28, 28, 0.78)');
    upperReflector.addColorStop(0.76, 'rgba(186, 14, 22, 0.30)');
    upperReflector.addColorStop(1.0, 'rgba(140, 8, 16, 0.0)');
    ctx.fillStyle = upperReflector;
    ctx.fillRect(0, 0, W, H * 0.76);

    // Subtle thin dark-ruby horizontal divider line separating upper red lamp from lower reverse strip
    ctx.fillStyle = 'rgba(42, 3, 7, 0.65)';
    ctx.fillRect(W * 0.08, H * 0.67, W * 0.88, H * 0.035);

    // Clean horizontal ruby-tinted smoked-crystal reverse strip along bottom ~20% (GG CP 642)
    const revGrad = ctx.createLinearGradient(0, H * 0.70, 0, H * 0.88);
    revGrad.addColorStop(0.0, 'rgba(195, 118, 124, 0.58)');
    revGrad.addColorStop(0.45, 'rgba(225, 162, 168, 0.65)');
    revGrad.addColorStop(1.0, 'rgba(130, 56, 64, 0.45)');
    ctx.fillStyle = revGrad;
    ctx.beginPath();
    ctx.roundRect(W * 0.14, H * 0.71, W * 0.74, H * 0.14, 14);
    ctx.fill();
  } else {
    // OUTER QUARTER-PANEL WRAPAROUND HALF (u = 0 tailgate seam -> u = 1 swept fender tip)
    // Smooth dark wine-ruby smoked glass tapering forward along the side fender wrap
    const wrapShade = ctx.createLinearGradient(W * 0.44, 0, W, 0);
    wrapShade.addColorStop(0.0, 'rgba(34, 2, 6, 0.0)');
    wrapShade.addColorStop(0.42, 'rgba(44, 3, 8, 0.52)');
    wrapShade.addColorStop(1.0, 'rgba(30, 2, 5, 0.84)');
    ctx.fillStyle = wrapShade;
    ctx.fillRect(W * 0.44, 0, W * 0.56, H);

    // Main bright warm glowing crimson reflector bowl in the rear-facing outer chamber (GG CP 642)
    const mainGlow = ctx.createRadialGradient(
      W * 0.30,
      H * 0.40,
      W * 0.03,
      W * 0.30,
      H * 0.40,
      W * 0.32
    );
    mainGlow.addColorStop(0.0, 'rgba(255, 92, 42, 0.94)');
    mainGlow.addColorStop(0.32, 'rgba(244, 34, 26, 0.82)');
    mainGlow.addColorStop(0.68, 'rgba(196, 14, 22, 0.34)');
    mainGlow.addColorStop(1.0, 'rgba(140, 8, 16, 0.0)');
    ctx.fillStyle = mainGlow;
    ctx.fillRect(0, 0, W, H * 0.76);

    // Subtle horizontal smoked divider matching the inner tailgate lamp line across the shutline
    ctx.fillStyle = 'rgba(38, 2, 6, 0.62)';
    ctx.fillRect(W * 0.02, H * 0.65, W * 0.62, H * 0.035);

    // Clean recessed horizontal ruby-smoked lower indicator/reflector lens strip (GG CP 642)
    const lowStrip = ctx.createLinearGradient(0, H * 0.68, 0, H * 0.84);
    lowStrip.addColorStop(0.0, 'rgba(182, 88, 76, 0.52)');
    lowStrip.addColorStop(0.50, 'rgba(212, 118, 96, 0.58)');
    lowStrip.addColorStop(1.0, 'rgba(110, 24, 28, 0.45)');
    ctx.fillStyle = lowStrip;
    ctx.beginPath();
    ctx.roundRect(W * 0.06, H * 0.69, W * 0.48, H * 0.13, 14);
    ctx.fill();
  }

  // Smooth dark-ruby polycarbonate housing perimeter bevel
  const topEdge = ctx.createLinearGradient(0, 0, 0, H * 0.14);
  topEdge.addColorStop(0, 'rgba(24, 2, 5, 0.82)');
  topEdge.addColorStop(1, 'rgba(24, 2, 5, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, W, H * 0.14);

  const botEdge = ctx.createLinearGradient(0, H * 0.85, 0, H);
  botEdge.addColorStop(0, 'rgba(24, 2, 5, 0)');
  botEdge.addColorStop(1, 'rgba(24, 2, 5, 0.84)');
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, H * 0.85, W, H * 0.15);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Finds the exact surface point on `evalStationSurface(side, z, t)` at fixed `z`
 * whose world height equals `yTarget`.
 */
function findSurfaceAtZY(
  side: 1 | -1,
  z: number,
  yTarget: number
): THREE.Vector3 {
  let lo = 0.0;
  let hi = 1.0;
  for (let iter = 0; iter < 16; iter++) {
    const mid = 0.5 * (lo + hi);
    if (evalStationSurface(1, z, mid).y < yTarget) lo = mid;
    else hi = mid;
  }
  return evalStationSurface(side, z, 0.5 * (lo + hi));
}

// Cached dense rear-tailgate triangle mesh for 100% fold-free exact ray projection onto the curved rear tailgate!
let cachedTailgateTris: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> | null = null;
function getTailgateProjectionTris(): Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> {
  if (cachedTailgateTris) return cachedTailgateTris;
  const nz = 42;
  const nt = 42;
  const grid: THREE.Vector3[][] = [];
  for (let iz = 0; iz <= nz; iz++) {
    const z = THREE.MathUtils.lerp(Z_REAR, TAILGATE_LOWER_SEAM_Z + 0.03, iz / nz);
    const row: THREE.Vector3[] = [];
    for (let it = 0; it <= nt; it++) {
      const t = THREE.MathUtils.lerp(0.18, 1.0, it / nt);
      row.push(evalStationSurface(1, z, t));
    }
    grid.push(row);
  }
  const tris: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let it = 0; it < nt; it++) {
      tris.push([grid[iz][it], grid[iz + 1][it], grid[iz + 1][it + 1]]);
      tris.push([grid[iz][it], grid[iz + 1][it + 1], grid[iz][it + 1]]);
    }
  }
  cachedTailgateTris = tris;
  return tris;
}

const _tgRay = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
const _tgHit = new THREE.Vector3();

/**
 * Exact 100% fold-free surface projector onto the curved rear tailgate for any `(xAbsTarget, yTarget)`.
 * Uses direct +Z ray-triangle intersection against the true tailgate shell so it NEVER jumps or folds
 * around the rear shoulder crease!
 */
function findTailgateSurfaceAtXY(
  side: 1 | -1,
  xAbsTarget: number,
  yTarget: number,
  zSeamMax: number
): THREE.Vector3 {
  const tris = getTailgateProjectionTris();
  _tgRay.origin.set(Math.max(0.0005, xAbsTarget), yTarget, -3.5);
  let bestZ = Infinity;
  let found = false;
  for (let i = 0; i < tris.length; i++) {
    const [a, b, c] = tris[i];
    if (_tgRay.intersectTriangle(a, b, c, false, _tgHit)) {
      if (_tgHit.z < bestZ) {
        bestZ = _tgHit.z;
        found = true;
      }
    }
  }
  if (found) {
    return new THREE.Vector3(
      side * xAbsTarget,
      yTarget,
      Math.min(zSeamMax, bestZ)
    );
  }
  return findSurfaceAtZY(side, zSeamMax, yTarget);
}

// Shared exact seam heights at TAILGATE_LOWER_SEAM_Z (-2.18) so inner & outer halves align to 0.1mm!
const TAILLIGHT_SEAM_Y_BOT = 0.714;
const TAILLIGHT_SEAM_Y_TOP = 0.856;

/**
 * Builds the exact sculpted 3D OUTER Opel Astra J Sports Tourer wraparound taillight
 * matching the real rear photo (`GG CP 642`) 1:1 with silky-smooth outward normals and ZERO folds!
 */
function buildOuterAstraTaillight(
  side: 1 | -1,
  material: THREE.Material
): THREE.Mesh {
  const nu = 28;
  const nv = 16;
  const zStart = TAILGATE_LOWER_SEAM_Z + 0.005; // Crisp 5mm shutline split
  const zEnd = -1.84;

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);

  const basePts: THREE.Vector3[][] = [];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const z = THREE.MathUtils.lerp(zStart, zEnd, Math.pow(u, 0.92));

    const yTop =
      TAILLIGHT_SEAM_Y_TOP +
      0.030 * Math.sin(Math.pow(u, 0.72) * Math.PI * 0.92) +
      0.005 * u;
    const dip = -0.022 * Math.sin(Math.min(1, u / 0.45) * Math.PI);
    const sweepUp = 0.130 * Math.pow(u, 2.05);
    const yBot = TAILLIGHT_SEAM_Y_BOT + dip + sweepUp;

    const tipPinch = 1 - 0.68 * Math.pow(u, 3.8);
    const yCenter = 0.5 * (yTop + yBot);
    const yHalf = 0.5 * Math.max(0.016, yTop - yBot) * tipPinch;

    const row: THREE.Vector3[] = [];
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const y = yCenter + (v * 2 - 1) * yHalf;
      row.push(findSurfaceAtZY(side, z, y));
    }
    basePts.push(row);
  }

  const dU = new THREE.Vector3();
  const dV = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const iuPrev = Math.max(0, iu - 1);
    const iuNext = Math.min(nu, iu + 1);
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const ivPrev = Math.max(0, iv - 1);
      const ivNext = Math.min(nv, iv + 1);

      dU.subVectors(basePts[iuNext][iv], basePts[iuPrev][iv]);
      dV.subVectors(basePts[iu][ivNext], basePts[iu][ivPrev]);
      if (side === 1) norm.crossVectors(dV, dU).normalize();
      else norm.crossVectors(dU, dV).normalize();

      const edgeU = Math.sin(Math.min(1, u * 0.92 + 0.08) * Math.PI);
      const edgeV = Math.sin(v * Math.PI);
      // Generous 10mm base standoff + smooth 12mm dome so body shell NEVER pokes through!
      const lensDome = 0.010 + 0.012 * Math.pow(Math.max(0, edgeU * edgeV), 0.65);

      const p = basePts[iu][iv].clone().addScaledVector(norm, lensDome);
      const idx = iu * (nv + 1) + iv;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const v00 = iu * (nv + 1) + iv;
      const v10 = (iu + 1) * (nv + 1) + iv;
      const v01 = iu * (nv + 1) + (iv + 1);
      const v11 = (iu + 1) * (nv + 1) + (iv + 1);
      if (side === 1) {
        indices.push(v00, v01, v11, v00, v11, v10);
      } else {
        indices.push(v00, v11, v01, v00, v10, v11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Builds the exact sculpted 3D INNER Opel Astra J Sports Tourer tailgate taillight trapezoid
 * matching `GG CP 642` 1:1 — uses exact ray-projected tailgate geometry + smooth Laplacian
 * depth filtering so the glass surface is 100% silky smooth with ZERO folds or squiggly lines!
 */
function buildInnerAstraTaillight(
  side: 1 | -1,
  pivotPos: THREE.Vector3,
  material: THREE.Material
): THREE.Mesh {
  const nu = 22;
  const nv = 16;
  const zSeamInner = TAILGATE_LOWER_SEAM_Z - 0.002;

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);

  // Sample exact fold-free base points on the curved rear tailgate matching GG CP 642's bold trapezoid silhouette
  const basePts: THREE.Vector3[][] = [];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    // Slight soft corner rounding at inner tip (u = 0), clean full height matching outer lamp at seam (u = 1)
    const yBotBase = THREE.MathUtils.lerp(0.720, TAILLIGHT_SEAM_Y_BOT, u);
    const yTopBase = THREE.MathUtils.lerp(0.824, TAILLIGHT_SEAM_Y_TOP, Math.pow(u, 0.88));
    const innerRound = Math.pow(Math.sin(Math.min(1, u / 0.10) * Math.PI * 0.5), 0.45);
    const yMid = 0.5 * (yBotBase + yTopBase);
    const halfH = 0.5 * (yTopBase - yBotBase) * (0.78 + 0.22 * innerRound);
    const yBot = yMid - halfH;
    const yTop = yMid + halfH;

    const row: THREE.Vector3[] = [];
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const y = THREE.MathUtils.lerp(yBot, yTop, v);
      // Clean slanted inner edge matching GG CP 642 (slightly narrower at top, wider at bottom)
      const xInner = THREE.MathUtils.lerp(0.285, 0.325, v);
      const seamPt = findSurfaceAtZY(1, zSeamInner, y);
      const xTarget = THREE.MathUtils.lerp(xInner, seamPt.x, u);
      row.push(findTailgateSurfaceAtXY(side, xTarget, y, zSeamInner));
    }
    basePts.push(row);
  }

  // 2 light Laplacian smoothing passes strictly on Z so interior normals are mirror-smooth with zero ripples!
  for (let pass = 0; pass < 2; pass++) {
    const zNext: number[][] = basePts.map((row) => row.map((p) => p.z));
    for (let iu = 1; iu < nu; iu++) {
      for (let iv = 1; iv < nv; iv++) {
        zNext[iu][iv] =
          0.5 * basePts[iu][iv].z +
          0.125 *
            (basePts[iu - 1][iv].z +
              basePts[iu + 1][iv].z +
              basePts[iu][iv - 1].z +
              basePts[iu][iv + 1].z);
      }
    }
    for (let iu = 1; iu < nu; iu++) {
      for (let iv = 1; iv < nv; iv++) {
        basePts[iu][iv].z = zNext[iu][iv];
      }
    }
  }

  const dU = new THREE.Vector3();
  const dV = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const iuPrev = Math.max(0, iu - 1);
    const iuNext = Math.min(nu, iu + 1);
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const ivPrev = Math.max(0, iv - 1);
      const ivNext = Math.min(nv, iv + 1);

      dU.subVectors(basePts[iuNext][iv], basePts[iuPrev][iv]);
      dV.subVectors(basePts[iu][ivNext], basePts[iu][ivPrev]);
      if (side === 1) norm.crossVectors(dV, dU).normalize();
      else norm.crossVectors(dU, dV).normalize();

      const edgeU = Math.sin(Math.min(1, u * 0.90 + 0.08) * Math.PI * 0.92);
      const edgeV = Math.sin(v * Math.PI);
      // Generous 10mm base standoff + smooth 11mm dome so coarse tailgate mesh NEVER pokes through!
      const dome = 0.010 + 0.011 * Math.pow(Math.max(0, edgeU * edgeV), 0.65);

      const p = basePts[iu][iv].clone().addScaledVector(norm, dome).sub(pivotPos);
      const idx = iu * (nv + 1) + iv;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const v00 = iu * (nv + 1) + iv;
      const v10 = (iu + 1) * (nv + 1) + iv;
      const v01 = iu * (nv + 1) + (iv + 1);
      const v11 = (iu + 1) * (nv + 1) + (iv + 1);
      if (side === 1) {
        indices.push(v00, v01, v11, v00, v11, v10);
      } else {
        indices.push(v00, v11, v01, v00, v10, v11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return new THREE.Mesh(geo, material);
}

/**
 * Generates an ultra-crisp 1024×512 crystal optical texture for the Opel Astra J
 * swept-back headlights matching the real front & 3/4 reference photos 1:1:
 *  - Smoked gunmetal/obsidian internal bezel housing
 *  - Bright multi-faceted metallic chrome main reflector floor & inner high-beam bowl
 *  - Sculpted Bi-Xenon projector shroud with crystal icy-blue optical glass dome
 *  - Iconic Opel Astra J angular boomerang "Wing" LED DRL along inner & upper eyebrow
 *  - Swept outer crystalline chrome indicator ribs + crisp dark perimeter gasket
 */
function createAstraHeadlightTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Note: u = 0 is inner grille nose (left on canvas), u = 1 is swept-back outer fender tip (right on canvas)
  //       v = 1 is top hood brow (y = 0 on canvas), v = 0 is lower bumper cheek (y = H on canvas)

  // 1. Deep smoked chrome / obsidian inner housing base
  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#10141c');
  baseGrad.addColorStop(0.28, '#232a36');
  baseGrad.addColorStop(0.65, '#191f2a');
  baseGrad.addColorStop(1, '#0c0f15');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Sculpted bright silver-chrome lower optical reflector bed sweeping across housing
  const floorGrad = ctx.createLinearGradient(W * 0.04, H * 0.45, W * 0.92, H * 0.88);
  floorGrad.addColorStop(0, '#c2ccd8');
  floorGrad.addColorStop(0.35, '#eef3f9');
  floorGrad.addColorStop(0.70, '#9ba6b5');
  floorGrad.addColorStop(1, '#4a5566');
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.04, H * 0.84);
  ctx.quadraticCurveTo(W * 0.36, H * 0.94, W * 0.88, H * 0.72);
  ctx.lineTo(W * 0.94, H * 0.44);
  ctx.quadraticCurveTo(W * 0.56, H * 0.62, W * 0.08, H * 0.52);
  ctx.closePath();
  ctx.fill();

  // 3. Inner parabolic high-beam chrome bowl (u ~ 0.14..0.32)
  const hbGrad = ctx.createRadialGradient(
    W * 0.21,
    H * 0.56,
    12,
    W * 0.21,
    H * 0.56,
    115
  );
  hbGrad.addColorStop(0, '#ffffff');
  hbGrad.addColorStop(0.26, '#d9e3f0');
  hbGrad.addColorStop(0.58, '#8a96a8');
  hbGrad.addColorStop(0.85, '#3b4454');
  hbGrad.addColorStop(1, '#141923');
  ctx.fillStyle = hbGrad;
  ctx.beginPath();
  ctx.ellipse(W * 0.21, H * 0.56, 118, 96, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Inner halogen reflector bulb cap
  ctx.fillStyle = '#dfe7f2';
  ctx.beginPath();
  ctx.arc(W * 0.21, H * 0.56, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#536073';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 4. Primary Bi-Xenon Projector Chamber with wide brushed-chrome shroud (u ~ 0.44)
  const shroudGrad = ctx.createLinearGradient(
    W * 0.34,
    H * 0.24,
    W * 0.56,
    H * 0.78
  );
  shroudGrad.addColorStop(0, '#f4f8ff');
  shroudGrad.addColorStop(0.32, '#b9c5d4');
  shroudGrad.addColorStop(0.68, '#536072');
  shroudGrad.addColorStop(1, '#d5dfec');
  ctx.fillStyle = shroudGrad;
  ctx.beginPath();
  ctx.ellipse(W * 0.45, H * 0.51, 134, 112, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Dark recessed projector housing collar
  ctx.fillStyle = '#0a0e16';
  ctx.beginPath();
  ctx.ellipse(W * 0.45, H * 0.51, 90, 78, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Chrome inner projector ring
  ctx.strokeStyle = '#e5eef8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(W * 0.45, H * 0.51, 78, 68, -0.1, 0, Math.PI * 2);
  ctx.stroke();

  // Optical glass Bi-Xenon projector sphere with crisp icy-blue xenon lens sheen
  const lensGrad = ctx.createRadialGradient(
    W * 0.43,
    H * 0.46,
    8,
    W * 0.45,
    H * 0.51,
    66
  );
  lensGrad.addColorStop(0, '#e8f5ff');
  lensGrad.addColorStop(0.28, '#84b4df');
  lensGrad.addColorStop(0.62, '#21344d');
  lensGrad.addColorStop(1, '#090e18');
  ctx.fillStyle = lensGrad;
  ctx.beginPath();
  ctx.ellipse(W * 0.45, H * 0.51, 66, 58, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Specular xenon highlight glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(W * 0.425, H * 0.44, 16, 10, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // 5. Outer swept corner crystal ribbed turn-signal / sidemarker chamber (u ~ 0.64..0.96)
  const cornerGrad = ctx.createLinearGradient(W * 0.62, H * 0.22, W * 0.96, H * 0.66);
  cornerGrad.addColorStop(0, '#ced8e6');
  cornerGrad.addColorStop(0.45, '#9aa6b8');
  cornerGrad.addColorStop(0.85, '#596578');
  cornerGrad.addColorStop(1, '#2a3240');
  ctx.fillStyle = cornerGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.61, H * 0.34);
  ctx.quadraticCurveTo(W * 0.78, H * 0.22, W * 0.96, H * 0.38);
  ctx.lineTo(W * 0.92, H * 0.64);
  ctx.quadraticCurveTo(W * 0.75, H * 0.72, W * 0.60, H * 0.64);
  ctx.closePath();
  ctx.fill();

  // Crisp crystalline vertical chrome optic flutes in outer corner
  ctx.strokeStyle = 'rgba(245, 250, 255, 0.48)';
  ctx.lineWidth = 4;
  for (let fx = 0.64; fx <= 0.92; fx += 0.032) {
    ctx.beginPath();
    ctx.moveTo(W * fx, H * 0.28);
    ctx.lineTo(W * (fx - 0.025), H * 0.66);
    ctx.stroke();
  }

  // 6. ICONIC OPEL ASTRA J "WING" LED DRL EYEBROW (sharp crisp bright white boomerang!)
  ctx.save();
  ctx.shadowColor = 'rgba(220, 238, 255, 0.85)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#f4f9ff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 22;
  ctx.beginPath();
  // Starts at lower-inner grille point, cuts sharply up-inward, then sweeps back across upper brow!
  ctx.moveTo(W * 0.05, H * 0.72);
  ctx.lineTo(W * 0.14, H * 0.28);
  ctx.quadraticCurveTo(W * 0.42, H * 0.15, W * 0.88, H * 0.24);
  ctx.stroke();

  // Fine lower chrome accent wing lip along outer bottom edge
  ctx.shadowBlur = 4;
  ctx.strokeStyle = '#d8e3f0';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(W * 0.08, H * 0.84);
  ctx.quadraticCurveTo(W * 0.48, H * 0.86, W * 0.88, H * 0.66);
  ctx.stroke();
  ctx.restore();

  // 7. Glossy polycarbonate clear-lens specular streak + dark perimeter gasket
  const glareGrad = ctx.createLinearGradient(W * 0.15, 0, W * 0.75, H * 0.55);
  glareGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  glareGrad.addColorStop(0.4, 'rgba(255,255,255,0.06)');
  glareGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glareGrad;
  ctx.fillRect(0, 0, W, H * 0.55);

  ctx.strokeStyle = '#07090d';
  ctx.lineWidth = 16;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the exact sculpted 3D swept-back Opel Astra J Sports Tourer crystal headlight
 * conforming seamlessly around the front corner from the upper grille back along the fender!
 */
function buildAstraHeadlight(
  side: 1 | -1,
  material: THREE.Material
): THREE.Mesh {
  const nu = 28;
  const nv = 16;
  const zInner = 2.255; // Meets the outer upper corner of the wide chrome Opel grille wing cleanly!
  const zOuter = 1.66;  // Swept-back pointed almond tip above the front wheel arch

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);

  // Smooth sample grid first so we can compute true outward normals across the curved front corner
  const basePts: THREE.Vector3[][] = [];
  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    // Slight front-clustering so curvature around the nose corner stays razor-smooth
    const zU = Math.pow(u, 0.88);
    const z = THREE.MathUtils.lerp(zInner, zOuter, zU);

    // Exact swept-back Opel Astra J almond/cat-eye headlight world Y profile (`05-TSK-4`):
    //  - Inner corner (u=0): crisp low nose right beside upper grille chrome wing (0.518..0.618)
    //  - Mid cheek (u=0.35): broad crystal reflector aperture (0.542..0.706)
    //  - Outer wing (u=1.0): sharply swept upward & tapered to blade tip (0.742..0.758)
    const yBotRaw =
      0.518 +
      0.030 * Math.sin(u * Math.PI * 0.65) +
      0.215 * Math.pow(u, 1.85);
    const yTopRaw =
      0.618 +
      0.145 * Math.sin(Math.pow(u, 0.72) * Math.PI * 0.58);

    // Crisp almond tapering at both inner grille point (u=0) and swept-back fender tip (u=1)
    const innerTaper = 1 - 0.30 * Math.pow(1 - u, 4.2);
    const outerTaper = 1 - 0.86 * Math.pow(u, 3.8);
    const yCenter = 0.5 * (yTopRaw + yBotRaw);
    const yHalf =
      0.5 * Math.max(0.012, yTopRaw - yBotRaw) * innerTaper * outerTaper;

    const row: THREE.Vector3[] = [];
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const y = yCenter + (v * 2 - 1) * yHalf;
      row.push(findSurfaceAtZY(side, z, y));
    }
    basePts.push(row);
  }

  const dU = new THREE.Vector3();
  const dV = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const iuPrev = Math.max(0, iu - 1);
    const iuNext = Math.min(nu, iu + 1);
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const ivPrev = Math.max(0, iv - 1);
      const ivNext = Math.min(nv, iv + 1);

      dU.subVectors(basePts[iuNext][iv], basePts[iuPrev][iv]);
      dV.subVectors(basePts[iu][ivNext], basePts[iu][ivPrev]);
      if (side === 1) norm.crossVectors(dU, dV).normalize();
      else norm.crossVectors(dV, dU).normalize();

      const edgeU = Math.sin(u * Math.PI);
      const edgeV = Math.sin(v * Math.PI);
      const lensDome = 0.006 + 0.015 * Math.pow(edgeU * edgeV, 0.65);

      const p = basePts[iu][iv].clone().addScaledVector(norm, lensDome);
      const idx = iu * (nv + 1) + iv;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const v00 = iu * (nv + 1) + iv;
      const v10 = (iu + 1) * (nv + 1) + iv;
      const v01 = iu * (nv + 1) + (iv + 1);
      const v11 = (iu + 1) * (nv + 1) + (iv + 1);
      if (side === 1) {
        indices.push(v00, v10, v11, v00, v11, v01);
      } else {
        indices.push(v00, v11, v10, v00, v01, v11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Generates a crisp automotive hexagonal honeycomb grille texture for both
 * upper and lower Opel Astra J front grille inserts.
 */
function createHoneycombGrilleTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#050608';
  ctx.fillRect(0, 0, W, H);

  // Subtle dark satin honeycomb mesh cells
  ctx.strokeStyle = '#252b36';
  ctx.lineWidth = 3;
  const rx = 16;
  const ry = 10;
  for (let row = -1; row <= Math.ceil(H / (ry * 1.5)) + 1; row++) {
    const cy = row * ry * 1.5;
    const xOff = row % 2 === 0 ? 0 : rx;
    for (let col = -1; col <= Math.ceil(W / (rx * 2)) + 1; col++) {
      const cx = col * rx * 2 + xOff;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const px = cx + Math.cos(a) * (rx * 0.92);
        const py = cy + Math.sin(a) * (ry * 0.92);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Crisp subtle gloss-black bezel frame
  ctx.strokeStyle = '#0b0e14';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an authentic pre-facelift Opel Astra J matte-black horizontal-slatted
 * lower front bumper intake texture matching `05-TSK-4` 1:1.
 */
function createLowerSlattedGrilleTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#050608';
  ctx.fillRect(0, 0, W, H);

  // Subtle recessed dark radiator mesh behind the horizontal slats
  ctx.strokeStyle = '#151920';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Crisp matte-charcoal horizontal intake louvers (4 slats matching `05-TSK-4`)
  const slatCount = 5;
  for (let i = 1; i < slatCount; i++) {
    const sy = (i / slatCount) * H;
    const slatGrad = ctx.createLinearGradient(0, sy - 11, 0, sy + 11);
    slatGrad.addColorStop(0, '#090b0f');
    slatGrad.addColorStop(0.35, '#222731');
    slatGrad.addColorStop(0.55, '#191d26');
    slatGrad.addColorStop(1, '#050608');
    ctx.fillStyle = slatGrad;
    ctx.fillRect(0, sy - 10, W, 20);
  }

  // Crisp satin dark perimeter surround bezel
  ctx.strokeStyle = '#141820';
  ctx.lineWidth = 14;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an authentic pre-facelift Opel Astra J front fog-lamp housing texture (`05-TSK-4`):
 *  - Sculpted matte-black triangular recessed corner pocket
 *  - Bright multi-faceted silver-chrome triangular fog reflector lens inside the outer half
 */
function createFogLampTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Matte-black recessed corner fog bezel housing
  ctx.fillStyle = '#090b0f';
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal black bezel ribs on inner side (u = 0..0.38)
  ctx.strokeStyle = '#1c212b';
  ctx.lineWidth = 6;
  for (let y = 36; y < H - 30; y += 28) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(W * 0.42, y);
    ctx.stroke();
  }

  // Bright triangular/trapezoidal chrome fog-lamp reflector lens (u = 0.24..0.90)
  const lensGrad = ctx.createLinearGradient(W * 0.24, H * 0.20, W * 0.90, H * 0.84);
  lensGrad.addColorStop(0, '#a6b3c4');
  lensGrad.addColorStop(0.32, '#f2f6fc');
  lensGrad.addColorStop(0.58, '#c8d3e2');
  lensGrad.addColorStop(0.84, '#6d798b');
  lensGrad.addColorStop(1, '#262d38');
  ctx.fillStyle = lensGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.26, H * 0.80);
  ctx.lineTo(W * 0.34, H * 0.34);
  ctx.quadraticCurveTo(W * 0.64, H * 0.14, W * 0.90, H * 0.22);
  ctx.lineTo(W * 0.84, H * 0.78);
  ctx.quadraticCurveTo(W * 0.56, H * 0.88, W * 0.26, H * 0.80);
  ctx.closePath();
  ctx.fill();

  // Central halogen fog bulb reflector dome & crisp glass sheen
  const bulbGrad = ctx.createRadialGradient(
    W * 0.58,
    H * 0.50,
    6,
    W * 0.58,
    H * 0.50,
    56
  );
  bulbGrad.addColorStop(0, '#ffffff');
  bulbGrad.addColorStop(0.45, '#dfe7f2');
  bulbGrad.addColorStop(1, 'rgba(130, 145, 165, 0)');
  ctx.fillStyle = bulbGrad;
  ctx.beginPath();
  ctx.arc(W * 0.58, H * 0.50, 56, 0, Math.PI * 2);
  ctx.fill();

  // Fine dark molded rubber gasket around fog-lamp pocket
  ctx.strokeStyle = '#06070a';
  ctx.lineWidth = 14;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a fine-grained charcoal-black automotive leather texture for all seats.
 */
function createBlackLeatherTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#15181f';
  ctx.fillRect(0, 0, S, S);

  // Subtle organic leather pebble grain
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const h = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
      const shade = Math.round(16 + h * 15);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }

  // Subtle tailored leather panel seam lines
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, S * 0.5);
  ctx.lineTo(S, S * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a matte woven charcoal-grey automotive fabric ("stof") texture for
 * door inner cards, side trim, headliner, console structure, and cargo walls.
 */
function createInteriorFabricTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242832';
  ctx.fillRect(0, 0, S, S);

  // Fine cross-hatched woven automotive cloth pattern
  for (let y = 0; y < S; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y, S, 2);
  }
  for (let x = 0; x < S; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(x, 0, 2, S);
  }

  // Soft textile fiber micro-variation
  for (let y = 0; y < S; y += 6) {
    for (let x = 0; x < S; x += 6) {
      const h = ((Math.sin(x * 39.346 + y * 11.135) * 24634.6345) % 1 + 1) % 1;
      ctx.fillStyle =
        h > 0.5 ? 'rgba(210, 218, 232, 0.035)' : 'rgba(8, 10, 14, 0.06)';
      ctx.fillRect(x, y, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a continuous, 100% surface-conformed curved matte-charcoal lower rear bumper
 * diffuser/valance skirt wrapping seamlessly from the left rear wheel arch around the entire
 * rear bumper to the right rear wheel arch and tucking underneath into the underbody pan!
 * Replaces boxy slabs with the authentic Opel Astra J Sports Tourer rear bumper bottom (`GG JR 607`).
 */
function buildRearBumperValance(material: THREE.Material): THREE.Mesh {
  const nu = 56; // Continuous wrap left wheel-arch -> rear center -> right wheel-arch
  const nv = 10; // Curved vertical valance + under-tuck into underbody floor
  const zSideStart = WHEEL_REAR_Z - WHEEL_ARCH_SPAN - 0.015; // Just behind rear wheel arch (-1.703)

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);

  for (let iu = 0; iu <= nu; iu++) {
    const s = (iu / nu) * 2 - 1; // -1 (right) -> 0 (rear center) -> +1 (left)
    const side: 1 | -1 = s >= 0 ? 1 : -1;
    const absS = Math.abs(s);
    // Concentrate stations smoothly around rear corners for silky shading
    const z = THREE.MathUtils.lerp(Z_REAR, zSideStart, Math.pow(absS, 1.55));
    // Lower charcoal valance rises slightly higher across the center diffuser (~t = 0.16) and tapers smoothly to rocker (~t = 0.07) near the rear wheel arch
    const tTop = THREE.MathUtils.lerp(0.165, 0.075, Math.pow(absS, 1.4));

    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv; // 0 = under-tuck lip inside underbody -> 0.35 = bottom edge -> 1.0 = upper diffuser seam
      let p: THREE.Vector3;
      if (v >= 0.30) {
        const vv = (v - 0.30) / 0.70;
        const t = THREE.MathUtils.lerp(0.0, tTop, vv);
        p = evalStationSurface(side, z, t);
        // Sit 4mm proud of painted body shell so matte-charcoal diffuser reads crisply with zero Z-fighting
        const outDir = new THREE.Vector3(
          p.x * 0.9,
          -0.08,
          z < -1.90 ? -0.95 : -0.15
        ).normalize();
        p.addScaledVector(outDir, 0.0045);
      } else {
        // Smooth curved underside belly tucking horizontally inward to join the underbody pan cleanly!
        const tuckU = 1 - v / 0.30; // 0 at bottom lip -> 1 deep under bumper
        const edgeP = evalStationSurface(side, z, 0.0);
        p = new THREE.Vector3(
          edgeP.x * THREE.MathUtils.lerp(1.0, 0.64, tuckU),
          THREE.MathUtils.lerp(edgeP.y - 0.004, 0.174, tuckU),
          THREE.MathUtils.lerp(edgeP.z, Math.min(zSideStart, edgeP.z + 0.18), tuckU)
        );
      }

      const idx = iu * (nv + 1) + iv;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const v00 = iu * (nv + 1) + iv;
      const v10 = (iu + 1) * (nv + 1) + iv;
      const v01 = iu * (nv + 1) + (iv + 1);
      const v11 = (iu + 1) * (nv + 1) + (iv + 1);
      indices.push(v00, v01, v11, v00, v11, v10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a 100% WATERTIGHT conformal 3D wheelhouse drum + sealed inner bulkhead wall
 * extruded directly inward from the exact fender arch contour down to the rocker sill!
 * Makes it mathematically impossible to see through any gap around or behind any tire!
 */
function buildConformalWheelWell(
  side: 1 | -1,
  wz: number,
  material: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const steps = 44;
  // Tucked cleanly outside the fabric cabin & cargo interior walls (|x| = 0.648, still 4.1cm clear of tire sidewall at 0.689!)
  const xInner = side * 0.648;
  const yFloor = 0.174;

  const outerPts: THREE.Vector3[] = [];
  const innerPts: THREE.Vector3[] = [];

  for (let k = 0; k <= steps; k++) {
    const theta = (k / steps) * Math.PI;
    const lz = wz - Math.cos(theta) * (WHEEL_ARCH_SPAN - 0.001);
    const tf = evalWheelArchFloorT(lz);
    const p = evalStationSurface(side, lz, tf);
    // Tuck 3mm inward from outer painted fender lip so zero Z-fighting ever happens
    const outP = new THREE.Vector3(p.x - side * 0.003, Math.max(yFloor, p.y), p.z);
    const inP = new THREE.Vector3(xInner, Math.max(yFloor, p.y), p.z);
    outerPts.push(outP);
    innerPts.push(inP);
  }

  // 1. Continuous curved arch liner skin connecting outer fender lip to inner bulkhead (full height down to rocker!)
  const barrelPos = new Float32Array((steps + 1) * 2 * 3);
  const barrelIdx: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const o = outerPts[k];
    const n = innerPts[k];
    barrelPos[k * 6] = o.x;
    barrelPos[k * 6 + 1] = o.y;
    barrelPos[k * 6 + 2] = o.z;
    barrelPos[k * 6 + 3] = n.x;
    barrelPos[k * 6 + 4] = n.y;
    barrelPos[k * 6 + 5] = n.z;
    if (k < steps) {
      const a0 = k * 2;
      const b0 = k * 2 + 1;
      const a1 = (k + 1) * 2;
      const b1 = (k + 1) * 2 + 1;
      barrelIdx.push(a0, a1, b1, a0, b1, b0);
    }
  }
  const barrelGeo = new THREE.BufferGeometry();
  barrelGeo.setAttribute('position', new THREE.BufferAttribute(barrelPos, 3));
  barrelGeo.setIndex(barrelIdx);
  barrelGeo.computeVertexNormals();
  group.add(new THREE.Mesh(barrelGeo, material));

  // 2. Sealed inner wheelhouse bulkhead polygon (closes 100% of the opening down to yFloor!)
  const wallVerts: number[] = [];
  const center = new THREE.Vector3(xInner, yFloor, wz);
  for (let k = 0; k < steps; k++) {
    const p0 = innerPts[k];
    const p1 = innerPts[k + 1];
    wallVerts.push(
      center.x, center.y, center.z,
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z
    );
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.computeVertexNormals();
  group.add(new THREE.Mesh(wallGeo, material));

  return group;
}

function addRunningGlowLoop(
  parent: THREE.Group,
  points: THREE.Vector3[],
  glow: RunningGlowMaterialPair,
  coreRadius = 0.013,
  haloRadius = 0.042
): void {
  const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.14);
  const coreGeo = new THREE.TubeGeometry(curve, 144, coreRadius, 10, true);
  const haloGeo = new THREE.TubeGeometry(curve, 144, haloRadius, 12, true);

  const coreMesh = new THREE.Mesh(coreGeo, glow.coreMaterial);
  coreMesh.renderOrder = 12;
  const haloMesh = new THREE.Mesh(haloGeo, glow.haloMaterial);
  haloMesh.renderOrder = 13;

  parent.add(coreMesh, haloMesh);
}

/**
 * Builds ONE SINGLE UNIFIED C²-SMOOTH CURVY BODY SHELL using TRUE CONFORMAL
 * WHEEL-ARCH TOPOLOGY (`evalWheelArchFloorT`):
 *  - ZERO skipped quads over wheels, ZERO snapped/degenerate triangles, ZERO blocks/pixels above wheels!
 *  - Every vertex flows smoothly around both circular wheel arches along exact `evalStationSurface`!
 *  - Seamless windshield & side glass transparency with ZERO centerline seam!
 */
function buildUnifiedSmoothBody(
  zValues: number[],
  tValues: number[],
  bodyMat: THREE.Material,
  glassMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const nz = zValues.length;
  const nt = tValues.length;
  const cols = nt * 2 - 1;

  const positions = new Float32Array(nz * cols * 3);
  const uvs = new Float32Array(nz * cols * 2);

  for (let i = 0; i < nz; i++) {
    const z = zValues[i];
    const tFloor = evalWheelArchFloorT(z);

    for (let c = 0; c < cols; c++) {
      let side: 1 | -1;
      let tRaw: number;
      if (c < nt - 1) {
        side = -1;
        tRaw = tValues[c];
      } else if (c === nt - 1) {
        side = 1;
        tRaw = 1.0;
      } else {
        side = 1;
        tRaw = tValues[2 * (nt - 1) - c];
      }

      // Conformal reparameterization of lower flank rows smoothly AROUND the circular wheel arch!
      const tActual =
        tFloor > 0 && tRaw < T_ARCH_BLEND
          ? THREE.MathUtils.lerp(tFloor, T_ARCH_BLEND, tRaw / T_ARCH_BLEND)
          : tRaw;

      const p = evalStationSurface(side, z, tActual);
      const idx = i * cols + c;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = (z - Z_REAR) / (Z_FRONT - Z_REAR);
      uvs[idx * 2 + 1] = tActual;
    }
  }

  const indices: number[] = [];

  for (let i = 0; i < nz - 1; i++) {
    const zMid = 0.5 * (zValues[i] + zValues[i + 1]);

    for (let c = 0; c < cols - 1; c++) {
      const isRightHalf = c < nt - 1;
      const tA = isRightHalf ? tValues[c] : tValues[2 * (nt - 1) - c];
      const tB = isRightHalf
        ? tValues[c + 1]
        : tValues[2 * (nt - 1) - (c + 1)];
      const tMid = 0.5 * (tA + tB);

      const inFrontDoor =
        zMid > DOOR_FRONT_Z_MIN &&
        zMid < DOOR_FRONT_Z_MAX &&
        tMid > DOOR_T_MIN &&
        tMid < DOOR_T_MAX;
      const inRearDoor =
        zMid > DOOR_REAR_Z_MIN &&
        zMid < DOOR_REAR_Z_MAX &&
        tMid > DOOR_T_MIN &&
        tMid < DOOR_T_MAX;
      const inHood =
        zMid > HOOD_Z_MIN && zMid < HOOD_Z_MAX && tMid > HOOD_T_MIN;
      const inTailgate =
        (zMid < TAILGATE_HINGE_Z && tMid > TAILGATE_UPPER_T_MIN) ||
        (zMid < TAILGATE_LOWER_SEAM_Z && tMid > TAILGATE_LOWER_T_MIN);

      if (inFrontDoor || inRearDoor || inHood || inTailgate) {
        continue;
      }

      const v00 = i * cols + c;
      const v10 = (i + 1) * cols + c;
      const v01 = i * cols + (c + 1);
      const v11 = (i + 1) * cols + (c + 1);

      indices.push(v00, v11, v01, v00, v10, v11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(geo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const glassMesh = new THREE.Mesh(geo, glassMat);
  glassMesh.renderOrder = 3;
  group.add(glassMesh);

  return group;
}

/**
 * Helper to build sealed 3D perimeter jamb wall strips between outer & inner door edges
 * so doors look solid and thickness-capped from every viewing angle (ZERO holes!).
 */
function buildDoorJambEdges(
  outerPts: THREE.Vector3[][],
  innerPts: THREE.Vector3[][],
  nz: number,
  jBeltMax: number,
  side: 1 | -1,
  material: THREE.Material
): THREE.Mesh {
  const verts: number[] = [];
  const pushQuad = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3
  ) => {
    verts.push(
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
      a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z
    );
  };

  // Bottom sill edge (j = 0)
  for (let i = 0; i < nz; i++) {
    const o0 = outerPts[i][0];
    const o1 = outerPts[i + 1][0];
    const n0 = innerPts[i][0];
    const n1 = innerPts[i + 1][0];
    if (side === 1) pushQuad(o0, o1, n1, n0);
    else pushQuad(o0, n0, n1, o1);
  }
  // Rear vertical shut face (i = 0, j = 0..jBeltMax)
  for (let j = 0; j < jBeltMax; j++) {
    const o0 = outerPts[0][j];
    const o1 = outerPts[0][j + 1];
    const n0 = innerPts[0][j];
    const n1 = innerPts[0][j + 1];
    if (side === 1) pushQuad(o0, n0, n1, o1);
    else pushQuad(o0, o1, n1, n0);
  }
  // Front vertical hinge face (i = nz, j = 0..jBeltMax)
  for (let j = 0; j < jBeltMax; j++) {
    const o0 = outerPts[nz][j];
    const o1 = outerPts[nz][j + 1];
    const n0 = innerPts[nz][j];
    const n1 = innerPts[nz][j + 1];
    if (side === 1) pushQuad(o0, o1, n1, n0);
    else pushQuad(o0, n0, n1, o1);
  }
  // Top window-sill cap ledge along beltline (j = jBeltMax)
  for (let i = 0; i < nz; i++) {
    const o0 = outerPts[i][jBeltMax];
    const o1 = outerPts[i + 1][jBeltMax];
    const n0 = innerPts[i][jBeltMax];
    const n1 = innerPts[i + 1][jBeltMax];
    if (side === 1) pushQuad(o0, n0, n1, o1);
    else pushQuad(o0, o1, n1, n0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/**
 * Builds a clean, solid surface-carved hinged side door with ZERO holes,
 * see-through tinted window glass, sealed 3D door jamb edges, and detailed interior card.
 */
function buildCarvedSideDoor(
  id: DoorPartId,
  side: 1 | -1,
  zMin: number,
  zMax: number,
  isFront: boolean,
  materials: {
    body: THREE.Material;
    glass: THREE.Material;
    paint: THREE.Material;
    chrome: THREE.Material;
    brushedSilver: THREE.Material;
    trim: THREE.Material;
    interior: THREE.Material;
    seatAccent: THREE.Material;
  },
  defaultPrimaryHex: string,
  defaultSecondaryHex: string
): AnimatedPartRig {
  const pivot = new THREE.Group();
  const hingeSample = evalStationSurface(side, zMax, 0.28);
  pivot.position.set(hingeSample.x, hingeSample.y, zMax);

  const glow = createRunningGlowMaterials(defaultPrimaryHex, defaultSecondaryHex);

  const nz = 24;
  const nt = 26;
  const thickness = 0.036;

  const outerPts: THREE.Vector3[][] = [];
  const innerPts: THREE.Vector3[][] = [];

  for (let i = 0; i <= nz; i++) {
    const z = THREE.MathUtils.lerp(zMin, zMax, i / nz);
    const oRow: THREE.Vector3[] = [];
    const iRow: THREE.Vector3[] = [];
    for (let j = 0; j <= nt; j++) {
      const t = THREE.MathUtils.lerp(DOOR_T_MIN, DOOR_T_MAX, j / nt);
      const wp = evalStationSurface(side, z, t);
      const lp = wp.clone().sub(pivot.position);
      oRow.push(lp);
      iRow.push(new THREE.Vector3(lp.x - side * thickness, lp.y, lp.z));
    }
    outerPts.push(oRow);
    innerPts.push(iRow);
  }

  const positions = new Float32Array((nz + 1) * (nt + 1) * 3);
  const uvs = new Float32Array((nz + 1) * (nt + 1) * 2);
  const auraUvs = new Float32Array((nz + 1) * (nt + 1) * 2);

  for (let i = 0; i <= nz; i++) {
    const z = THREE.MathUtils.lerp(zMin, zMax, i / nz);
    for (let j = 0; j <= nt; j++) {
      const t = THREE.MathUtils.lerp(DOOR_T_MIN, DOOR_T_MAX, j / nt);
      const idx = i * (nt + 1) + j;
      const p = outerPts[i][j];
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = (z - Z_REAR) / (Z_FRONT - Z_REAR);
      uvs[idx * 2 + 1] = t;
      auraUvs[idx * 2] = i / nz;
      auraUvs[idx * 2 + 1] = j / nt;
    }
  }

  const outIdx: number[] = [];
  const inIdx: number[] = [];
  let jBeltMax = 0;

  for (let j = 0; j < nt; j++) {
    const tMid = THREE.MathUtils.lerp(DOOR_T_MIN, DOOR_T_MAX, (j + 0.5) / nt);
    if (tMid < 0.515) jBeltMax = j + 1;
  }

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nt; j++) {
      const v00 = i * (nt + 1) + j;
      const v10 = (i + 1) * (nt + 1) + j;
      const v01 = i * (nt + 1) + (j + 1);
      const v11 = (i + 1) * (nt + 1) + (j + 1);

      if (side === 1) {
        outIdx.push(v00, v01, v11, v00, v11, v10);
      } else {
        outIdx.push(v00, v11, v01, v00, v10, v11);
      }

      if (j < jBeltMax) {
        if (side === 1) {
          inIdx.push(v00, v11, v01, v00, v10, v11);
        } else {
          inIdx.push(v00, v01, v11, v00, v11, v10);
        }
      }
    }
  }

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  outerGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  outerGeo.setIndex(outIdx);
  outerGeo.computeVertexNormals();

  const outerMesh = new THREE.Mesh(outerGeo, materials.body);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  pivot.add(outerMesh);

  const doorGlassMesh = new THREE.Mesh(outerGeo, materials.glass);
  doorGlassMesh.renderOrder = 3;
  pivot.add(doorGlassMesh);

  const auraGeo = new THREE.BufferGeometry();
  auraGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  auraGeo.setAttribute('uv', new THREE.BufferAttribute(auraUvs, 2));
  auraGeo.setIndex(outIdx);
  auraGeo.computeVertexNormals();
  const auraMesh = new THREE.Mesh(auraGeo, glow.panelAuraMaterial);
  auraMesh.position.x = side * 0.005;
  auraMesh.renderOrder = 11;
  pivot.add(auraMesh);

  // Sculpted interior lower door panel card + sealed 3D jamb edges
  const inPositions = new Float32Array((nz + 1) * (nt + 1) * 3);
  for (let i = 0; i <= nz; i++) {
    for (let j = 0; j <= nt; j++) {
      const idx = i * (nt + 1) + j;
      const p = innerPts[i][j];
      inPositions[idx * 3] = p.x;
      inPositions[idx * 3 + 1] = p.y;
      inPositions[idx * 3 + 2] = p.z;
    }
  }
  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.BufferAttribute(inPositions, 3));
  innerGeo.setAttribute('uv', new THREE.BufferAttribute(auraUvs, 2));
  innerGeo.setIndex(inIdx);
  innerGeo.computeVertexNormals();
  pivot.add(new THREE.Mesh(innerGeo, materials.interior));
  pivot.add(
    buildDoorJambEdges(outerPts, innerPts, nz, jBeltMax, side, materials.paint)
  );

  // Interior door armrest pad & brushed-silver door trim blade tucked cleanly inside the door card
  // (speaker ring removed so ZERO silver half-circle ever pokes through the outside of any door!)
  const doorLen = zMax - zMin;
  const midAnchor = evalStationSurface(side, 0.5 * (zMin + zMax), 0.30).sub(
    pivot.position
  );
  const armrest = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.024, doorLen * 0.48, 6, 12),
    materials.seatAccent
  );
  armrest.rotation.x = Math.PI / 2;
  armrest.position.set(midAnchor.x - side * 0.064, midAnchor.y - 0.02, midAnchor.z);
  pivot.add(armrest);

  const silverDoorBlade = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.007, doorLen * 0.52, 4, 8),
    materials.brushedSilver
  );
  silverDoorBlade.rotation.x = Math.PI / 2;
  silverDoorBlade.position.set(
    midAnchor.x - side * 0.058,
    midAnchor.y + 0.075,
    midAnchor.z
  );
  pivot.add(silverDoorBlade);

  // Exterior gloss-black door handle with chrome top trim
  const handleAnchor = evalStationSurface(side, zMin + 0.17, 0.42).sub(
    pivot.position
  );
  const handle = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.014, 0.115, 6, 12),
    materials.paint
  );
  handle.rotation.x = Math.PI / 2;
  handle.position.set(handleAnchor.x + side * 0.015, handleAnchor.y, handleAnchor.z);
  pivot.add(handle);

  const handleChrome = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0045, 0.102, 4, 8),
    materials.chrome
  );
  handleChrome.rotation.x = Math.PI / 2;
  handleChrome.position.set(
    handleAnchor.x + side * 0.025,
    handleAnchor.y + 0.006,
    handleAnchor.z
  );
  pivot.add(handleChrome);

  // Aerodynamic rounded wing mirror on front doors
  if (isFront) {
    const mirrorAnchor = evalStationSurface(side, zMax - 0.13, 0.515).sub(
      pivot.position
    );
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.022, 0.085, 14),
      materials.trim
    );
    stem.rotation.z = -side * 1.15;
    stem.position.set(
      mirrorAnchor.x + side * 0.042,
      mirrorAnchor.y + 0.02,
      mirrorAnchor.z
    );
    pivot.add(stem);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 24, 16),
      materials.paint
    );
    cap.scale.set(1.42, 0.72, 0.7);
    cap.position.set(
      mirrorAnchor.x + side * 0.118,
      mirrorAnchor.y + 0.044,
      mirrorAnchor.z - 0.018
    );
    pivot.add(cap);
  }

  // Exact curved surface-sampled pulsating running RED glow contour
  const glowPts: THREE.Vector3[] = [];
  const gOff = side * 0.015;
  for (let k = 0; k <= 8; k++) {
    const p = outerPts[Math.round((k / 8) * nz)][0];
    glowPts.push(new THREE.Vector3(p.x + gOff, p.y, p.z));
  }
  for (let k = 1; k <= 8; k++) {
    const p = outerPts[nz][Math.round((k / 8) * nt)];
    glowPts.push(new THREE.Vector3(p.x + gOff, p.y, p.z));
  }
  for (let k = 1; k <= 8; k++) {
    const p = outerPts[Math.round(((8 - k) / 8) * nz)][nt];
    glowPts.push(new THREE.Vector3(p.x + gOff, p.y, p.z));
  }
  for (let k = 1; k < 8; k++) {
    const p = outerPts[0][Math.round(((8 - k) / 8) * nt)];
    glowPts.push(new THREE.Vector3(p.x + gOff, p.y, p.z));
  }
  addRunningGlowLoop(pivot, glowPts, glow, 0.013, 0.042);

  const interiorLight = new THREE.PointLight(
    new THREE.Color(defaultPrimaryHex),
    0,
    3.2,
    1.7
  );
  interiorLight.position.set(-side * 0.22, 0.26, -(zMax - zMin) * 0.45);
  pivot.add(interiorLight);

  return {
    id,
    pivot,
    axis: 'y',
    closedAngle: 0,
    openAngle: side === 1 ? -1.04 : 1.04,
    currentProgress: 0,
    glow,
    interiorLight,
    baseLightIntensity: 4.2,
  };
}

/**
 * Builds the smooth surface-carved curved Opel Astra J Hood (Motorkap).
 */
function buildCarvedHood(
  paintMat: THREE.Material,
  underMat: THREE.Material,
  defaultPrimaryHex: string,
  defaultSecondaryHex: string
): AnimatedPartRig {
  const pivot = new THREE.Group();
  pivot.position.set(0, evalYTop(HOOD_Z_MIN), HOOD_Z_MIN);

  const glow = createRunningGlowMaterials(defaultPrimaryHex, defaultSecondaryHex);

  const nu = 32;
  const nw = 24;
  const pts: THREE.Vector3[][] = [];

  for (let iu = 0; iu <= nu; iu++) {
    const sParam = (iu / nu) * 2 - 1;
    const side: 1 | -1 = sParam >= 0 ? 1 : -1;
    const t = THREE.MathUtils.lerp(1.0, HOOD_T_MIN, Math.abs(sParam));
    const col: THREE.Vector3[] = [];
    for (let iw = 0; iw <= nw; iw++) {
      const z = THREE.MathUtils.lerp(HOOD_Z_MIN, HOOD_Z_MAX, iw / nw);
      const wp = evalStationSurface(side, z, t);
      col.push(wp.clone().sub(pivot.position));
    }
    pts.push(col);
  }

  const positions = new Float32Array((nu + 1) * (nw + 1) * 3);
  const underPositions = new Float32Array((nu + 1) * (nw + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nw + 1) * 2);

  for (let iu = 0; iu <= nu; iu++) {
    for (let iw = 0; iw <= nw; iw++) {
      const idx = iu * (nw + 1) + iw;
      const p = pts[iu][iw];
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      underPositions[idx * 3] = p.x;
      underPositions[idx * 3 + 1] = p.y - 0.025;
      underPositions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = iu / nu;
      uvs[idx * 2 + 1] = iw / nw;
    }
  }

  const topIdx: number[] = [];
  const botIdx: number[] = [];
  for (let iu = 0; iu < nu; iu++) {
    for (let iw = 0; iw < nw; iw++) {
      const v00 = iu * (nw + 1) + iw;
      const v10 = (iu + 1) * (nw + 1) + iw;
      const v01 = iu * (nw + 1) + (iw + 1);
      const v11 = (iu + 1) * (nw + 1) + (iw + 1);
      topIdx.push(v00, v01, v11, v00, v11, v10);
      botIdx.push(v00, v11, v01, v00, v10, v11);
    }
  }

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  topGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  topGeo.setIndex(topIdx);
  topGeo.computeVertexNormals();

  const hoodMesh = new THREE.Mesh(topGeo, paintMat);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  pivot.add(hoodMesh);

  const auraMesh = new THREE.Mesh(topGeo, glow.panelAuraMaterial);
  auraMesh.position.y = 0.006;
  auraMesh.renderOrder = 11;
  pivot.add(auraMesh);

  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.BufferAttribute(underPositions, 3));
  underGeo.setIndex(botIdx);
  underGeo.computeVertexNormals();
  pivot.add(new THREE.Mesh(underGeo, underMat));

  const glowPts: THREE.Vector3[] = [];
  const gY = 0.012;
  for (let k = 0; k <= 10; k++) {
    const p = pts[Math.round((k / 10) * nu)][0];
    glowPts.push(new THREE.Vector3(p.x, p.y + gY, p.z));
  }
  for (let k = 1; k <= 8; k++) {
    const p = pts[nu][Math.round((k / 8) * nw)];
    glowPts.push(new THREE.Vector3(p.x, p.y + gY, p.z));
  }
  for (let k = 1; k <= 10; k++) {
    const p = pts[Math.round(((10 - k) / 10) * nu)][nw];
    glowPts.push(new THREE.Vector3(p.x, p.y + gY, p.z));
  }
  for (let k = 1; k < 8; k++) {
    const p = pts[0][Math.round(((8 - k) / 8) * nw)];
    glowPts.push(new THREE.Vector3(p.x, p.y + gY, p.z));
  }
  addRunningGlowLoop(pivot, glowPts, glow, 0.014, 0.044);

  const interiorLight = new THREE.PointLight(
    new THREE.Color(defaultPrimaryHex),
    0,
    3.4,
    1.7
  );
  interiorLight.position.set(0, -0.22, 0.56);
  pivot.add(interiorLight);

  return {
    id: 'motorkap',
    pivot,
    axis: 'x',
    closedAngle: 0,
    openAngle: -0.82,
    currentProgress: 0,
    glow,
    interiorLight,
    baseLightIntensity: 4.2,
  };
}

/**
 * Builds the ZERO-CLIPPING surface-carved Opel Astra J Sports Tourer Rear Tailgate:
 *  - Exact complementary `(z, t)` cutout of `evalStationSurface` (ZERO rear-glass clipping!)
 *  - Authentic 3D beveled Chrome Opel Blitz emblem tilted flush with tailgate slope!
 *  - Gently curved NL MAXIMUS rear license plate sitting cleanly proud with ZERO clipping!
 *  - Sleek vertically slim 3D inner ruby taillights + left-resting rear wiper!
 */
function buildCarvedTailgate(
  materials: {
    tailgateOuter: THREE.Material;
    tailgateGlass: THREE.Material;
    innerTaillight: THREE.Material;
    chrome: THREE.Material;
    trim: THREE.Material;
    plateFace: THREE.Material;
    interior: THREE.Material;
  },
  defaultPrimaryHex: string,
  defaultSecondaryHex: string
): AnimatedPartRig {
  const hingeY = evalYTop(TAILGATE_HINGE_Z);
  const pivot = new THREE.Group();
  pivot.position.set(0, hingeY, TAILGATE_HINGE_Z);

  const glow = createRunningGlowMaterials(defaultPrimaryHex, defaultSecondaryHex);

  const zVals: number[] = [];
  for (let k = 0; k <= 14; k++) {
    const ang = (k / 14) * (Math.PI * 0.5);
    zVals.push(
      Z_REAR + (TAILGATE_LOWER_SEAM_Z - Z_REAR) * (1 - Math.cos(ang))
    );
  }
  for (let k = 1; k <= 12; k++) {
    zVals.push(
      THREE.MathUtils.lerp(TAILGATE_LOWER_SEAM_Z, TAILGATE_HINGE_Z, k / 12)
    );
  }

  const tVals: number[] = [];
  for (let k = 0; k <= 14; k++) {
    tVals.push(
      THREE.MathUtils.lerp(TAILGATE_LOWER_T_MIN, TAILGATE_UPPER_T_MIN, k / 14)
    );
  }
  for (let k = 1; k <= 12; k++) {
    tVals.push(THREE.MathUtils.lerp(TAILGATE_UPPER_T_MIN, 1.0, k / 12));
  }

  const nz = zVals.length;
  const nt = tVals.length;
  const cols = nt * 2 - 1;

  const positions = new Float32Array(nz * cols * 3);
  const inPositions = new Float32Array(nz * cols * 3);
  const uvs = new Float32Array(nz * cols * 2);

  const yBottomRef = evalStationSurface(1, Z_REAR, TAILGATE_LOWER_T_MIN).y;
  const ySpan = Math.max(0.1, hingeY - yBottomRef);
  const maxTailHalfW = evalHalfWidth(TAILGATE_LOWER_SEAM_Z) * 0.98;

  for (let i = 0; i < nz; i++) {
    const z = zVals[i];
    for (let c = 0; c < cols; c++) {
      let side: 1 | -1;
      let t: number;
      if (c < nt - 1) {
        side = -1;
        t = tVals[c];
      } else if (c === nt - 1) {
        side = 1;
        t = 1.0;
      } else {
        side = 1;
        t = tVals[2 * (nt - 1) - c];
      }

      const wp = evalStationSurface(side, z, t);
      const lp = wp.clone().sub(pivot.position);
      const idx = i * cols + c;
      positions[idx * 3] = lp.x;
      positions[idx * 3 + 1] = lp.y;
      positions[idx * 3 + 2] = lp.z;

      inPositions[idx * 3] = lp.x * 0.96;
      inPositions[idx * 3 + 1] = lp.y;
      inPositions[idx * 3 + 2] = lp.z + 0.036;

      const uTail = THREE.MathUtils.clamp(
        0.5 - wp.x / (2 * maxTailHalfW),
        0,
        1
      );
      const vTail = THREE.MathUtils.clamp((wp.y - yBottomRef) / ySpan, 0, 1);
      uvs[idx * 2] = uTail;
      uvs[idx * 2 + 1] = vTail;
    }
  }

  const outIdx: number[] = [];
  const inIdx: number[] = [];

  for (let i = 0; i < nz - 1; i++) {
    const zMid = 0.5 * (zVals[i] + zVals[i + 1]);
    for (let c = 0; c < cols - 1; c++) {
      const isRightHalf = c < nt - 1;
      const tA = isRightHalf ? tVals[c] : tVals[2 * (nt - 1) - c];
      const tB = isRightHalf
        ? tVals[c + 1]
        : tVals[2 * (nt - 1) - (c + 1)];
      const tMid = 0.5 * (tA + tB);

      const inTailgate =
        (zMid < TAILGATE_HINGE_Z && tMid > TAILGATE_UPPER_T_MIN) ||
        (zMid < TAILGATE_LOWER_SEAM_Z && tMid > TAILGATE_LOWER_T_MIN);
      if (!inTailgate) continue;

      const v00 = i * cols + c;
      const v10 = (i + 1) * cols + c;
      const v01 = i * cols + (c + 1);
      const v11 = (i + 1) * cols + (c + 1);

      outIdx.push(v00, v11, v01, v00, v10, v11);

      if (zMid < TAILGATE_LOWER_SEAM_Z && tMid < 0.72) {
        inIdx.push(v00, v01, v11, v00, v11, v10);
      }
    }
  }

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  outerGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  outerGeo.setIndex(outIdx);
  outerGeo.computeVertexNormals();

  const outerMesh = new THREE.Mesh(outerGeo, materials.tailgateOuter);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  pivot.add(outerMesh);

  const rearGlassMesh = new THREE.Mesh(outerGeo, materials.tailgateGlass);
  rearGlassMesh.renderOrder = 3;
  pivot.add(rearGlassMesh);

  // Vertically slim 3D INNER OPEL ASTRA J TAILLIGHT WINGS
  pivot.add(
    buildInnerAstraTaillight(1, pivot.position, materials.innerTaillight)
  );
  pivot.add(
    buildInnerAstraTaillight(-1, pivot.position, materials.innerTaillight)
  );

  const auraMesh = new THREE.Mesh(outerGeo, glow.panelAuraMaterial);
  auraMesh.position.z = -0.008;
  auraMesh.renderOrder = 11;
  pivot.add(auraMesh);

  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.BufferAttribute(inPositions, 3));
  innerGeo.setIndex(inIdx);
  innerGeo.computeVertexNormals();
  pivot.add(new THREE.Mesh(innerGeo, materials.interior));

  // AUTHENTIC 3D CHROME OPEL BLITZ EMBLEM seated 100% PROUD ON TOP of the curved tailgate!
  // Uses exact outward tailgate surface normal basis so the emblem sits completely on top with ZERO clipping!
  const rearBadgeYWorld = 0.772;
  const pBadgeCenter = findTailgateSurfaceAtXY(
    1,
    0,
    rearBadgeYWorld,
    TAILGATE_LOWER_SEAM_Z
  );
  const pBadgeTop = findTailgateSurfaceAtXY(
    1,
    0,
    rearBadgeYWorld + 0.055,
    TAILGATE_LOWER_SEAM_Z
  );
  const pBadgeBot = findTailgateSurfaceAtXY(
    1,
    0,
    rearBadgeYWorld - 0.055,
    TAILGATE_LOWER_SEAM_Z
  );
  const badgeUpTan = new THREE.Vector3().subVectors(pBadgeTop, pBadgeBot).normalize();
  // Exact outward normal (pointing rearward -Z and slightly upward +Y, perpendicular to tailgate slope)
  const badgeNormal = new THREE.Vector3(0, badgeUpTan.z, -badgeUpTan.y).normalize();
  const badgeXAxis = new THREE.Vector3(-1, 0, 0);
  const badgeYAxis = new THREE.Vector3().crossVectors(badgeNormal, badgeXAxis).normalize();
  const badgeBasis = new THREE.Matrix4().makeBasis(badgeXAxis, badgeYAxis, badgeNormal);

  const rearBlitz = buildOpelBlitzEmblem(
    0.052,
    materials.chrome,
    materials.trim,
    0.024 // Solid recessed plinth extending cleanly INTO the tailgate behind the proud chrome ring!
  );
  rearBlitz.quaternion.setFromRotationMatrix(badgeBasis);
  const rearBadgeMountWorld = pBadgeCenter
    .clone()
    .addScaledVector(badgeNormal, 0.011);
  rearBlitz.position.copy(rearBadgeMountWorld).sub(pivot.position);
  pivot.add(rearBlitz);

  // Single realistic rear wiper centered cleanly at the bottom edge of the rear window!
  const wiperYWorld = 0.875;
  const wiperCenterW = findTailgateSurfaceAtXY(
    1,
    0,
    wiperYWorld,
    TAILGATE_LOWER_SEAM_Z
  );
  const wiperPts: THREE.Vector3[] = [];
  for (let k = -6; k <= 6; k++) {
    const u = k / 6;
    const s: 1 | -1 = u >= 0 ? 1 : -1;
    const p = findTailgateSurfaceAtXY(s, Math.abs(u) * 0.185, wiperYWorld, TAILGATE_LOWER_SEAM_Z);
    p.z -= 0.015;
    p.y += 0.005;
    wiperPts.push(p.sub(pivot.position));
  }
  const wiperBlade = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wiperPts), 20, 0.0075, 8, false),
    materials.trim
  );
  pivot.add(wiperBlade);

  const wiperPivotCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.016, 0.022, 16),
    materials.trim
  );
  wiperPivotCap.rotation.x = Math.PI / 2 - 0.35;
  const capLocal = wiperCenterW.clone().sub(pivot.position);
  wiperPivotCap.position.set(0, capLocal.y + 0.004, capLocal.z - 0.013);
  pivot.add(wiperPivotCap);

  // STRAIGHT, FLUSH-BOLTED REAR DUTCH NL LICENSE PLATE ("MAXIMUS")
  // Seated cleanly in the recessed tailgate pocket above the rear bumper shelf (y = 0.585), dead-straight vertical!
  const rearPlateYWorld = 0.585;
  const pPlateCenter = findTailgateSurfaceAtXY(
    1,
    0,
    rearPlateYWorld,
    TAILGATE_LOWER_SEAM_Z
  );
  const pPlateTop = findTailgateSurfaceAtXY(
    1,
    0,
    rearPlateYWorld + 0.052,
    TAILGATE_LOWER_SEAM_Z
  );
  const pPlateBot = findTailgateSurfaceAtXY(
    1,
    0,
    rearPlateYWorld - 0.052,
    TAILGATE_LOWER_SEAM_Z
  );
  const pPlateEdge = findTailgateSurfaceAtXY(
    1,
    0.255,
    rearPlateYWorld,
    TAILGATE_LOWER_SEAM_Z
  );

  const rearCurveDepth = THREE.MathUtils.clamp(
    pPlateEdge.z - pPlateCenter.z,
    0.008,
    0.030
  );
  const rearMountZWorld =
    Math.min(pPlateCenter.z, pPlateTop.z, pPlateBot.z) - 0.005;

  const rearPlateUnit = buildCurvedPlateUnit(
    0.506,
    0.104,
    rearCurveDepth,
    materials.trim,
    materials.plateFace,
    0.068 // Deep solid molded plinth extending firmly INTO the tailgate so ZERO gap ever appears!
  );
  rearPlateUnit.rotation.y = Math.PI;
  rearPlateUnit.rotation.x = 0; // Straight vertical mounting matching real Astra J Sports Tourer!
  rearPlateUnit.position.set(
    0,
    rearPlateYWorld - pivot.position.y,
    rearMountZWorld - pivot.position.z
  );
  pivot.add(rearPlateUnit);

  // Exact curved perimeter running RED glow tracing the tailgate seam cleanly!
  const glowPts: THREE.Vector3[] = [];
  const pushSurfGlow = (side: 1 | -1, z: number, t: number) => {
    const p = evalStationSurface(side, z, t).sub(pivot.position);
    p.z -= 0.015;
    p.x += side * 0.008;
    glowPts.push(p);
  };
  for (let k = 0; k <= 8; k++) {
    const u = (k / 8) * 2 - 1;
    const side: 1 | -1 = u >= 0 ? -1 : 1;
    const t = THREE.MathUtils.lerp(1.0, TAILGATE_UPPER_T_MIN, Math.abs(u));
    pushSurfGlow(side, TAILGATE_HINGE_Z, t);
  }
  for (let k = 1; k <= 5; k++) {
    pushSurfGlow(
      -1,
      THREE.MathUtils.lerp(TAILGATE_HINGE_Z, TAILGATE_LOWER_SEAM_Z, k / 5),
      TAILGATE_UPPER_T_MIN
    );
  }
  for (let k = 1; k <= 4; k++) {
    pushSurfGlow(
      -1,
      TAILGATE_LOWER_SEAM_Z,
      THREE.MathUtils.lerp(TAILGATE_UPPER_T_MIN, TAILGATE_LOWER_T_MIN, k / 4)
    );
  }
  for (let k = 1; k <= 8; k++) {
    const ang = (k / 8) * Math.PI;
    const side: 1 | -1 = ang <= Math.PI * 0.5 ? -1 : 1;
    const z =
      TAILGATE_LOWER_SEAM_Z +
      (Z_REAR - TAILGATE_LOWER_SEAM_Z) * Math.sin(ang);
    pushSurfGlow(side, z, TAILGATE_LOWER_T_MIN);
  }
  for (let k = 1; k <= 4; k++) {
    pushSurfGlow(
      1,
      TAILGATE_LOWER_SEAM_Z,
      THREE.MathUtils.lerp(TAILGATE_LOWER_T_MIN, TAILGATE_UPPER_T_MIN, k / 4)
    );
  }
  for (let k = 1; k < 5; k++) {
    pushSurfGlow(
      1,
      THREE.MathUtils.lerp(TAILGATE_LOWER_SEAM_Z, TAILGATE_HINGE_Z, k / 5),
      TAILGATE_UPPER_T_MIN
    );
  }
  addRunningGlowLoop(pivot, glowPts, glow, 0.014, 0.044);

  const interiorLight = new THREE.PointLight(
    new THREE.Color(defaultPrimaryHex),
    0,
    3.6,
    1.7
  );
  interiorLight.position.set(0, -0.44, 0.28);
  pivot.add(interiorLight);

  return {
    id: 'achterbak',
    pivot,
    axis: 'x',
    closedAngle: 0,
    openAngle: 1.32,
    currentProgress: 0,
    glow,
    interiorLight,
    baseLightIntensity: 4.5,
  };
}

/**
 * Builds a fully connected, sealed 3D Opel Astra J Sports Tourer Interior:
 *  - Full-width curved upper dashboard deck extending seamlessly to the windshield cowl & A-pillars!
 *  - Solid front firewall bulkhead, footwell floor & side kick panels (ZERO gaps/leaks up front!)
 *  - Contoured dark headliner & inner A/B/C pillar trims sealing the entire cabin!
 *  - Twin hooded gauge binnacles, sloped Astra J infotainment center stack, 3-spoke Opel wheel,
 *    4 contoured sport seats, 3 rear headrests & estate cargo deck!
 */
function buildDetailedAstraInterior(
  turntable: THREE.Group,
  mats: {
    dashDark: THREE.Material;
    headliner: THREE.Material;
    leatherDark: THREE.Material;
    seatInsert: THREE.Material;
    carpet: THREE.Material;
    brushedSilver: THREE.Material;
    chrome: THREE.Material;
    screenMat: THREE.Material;
  }
): void {
  const cabin = new THREE.Group();
  turntable.add(cabin);

  // Subtle neutral-cool cabin dome bounce lights so the full interior reads cleanly through tinted glass
  const cabinFill = new THREE.PointLight(0xdbe4f0, 1.6, 2.6, 1.4);
  cabinFill.position.set(0, 1.15, 0.08);
  cabin.add(cabinFill);

  const cargoFill = new THREE.PointLight(0xcbd5e1, 0.95, 2.0, 1.5);
  cargoFill.position.set(0, 1.05, -1.35);
  cabin.add(cargoFill);

  // 1. SEALED FULL-WIDTH CABIN FLOOR, DOOR SILLS, FRONT FIREWALL & SURFACE-CONFORMED PILLARS
  // Every element is mathematically tucked >= 5cm strictly INSIDE evalStationSurface (ZERO chassis protrusion!)
  const cabinFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.04, 1.94),
    mats.carpet
  );
  cabinFloor.position.set(0, 0.22, -0.02);
  cabin.add(cabinFloor);

  // Helper to build a surface-conformed interior pillar tucked strictly 5.5cm inside outer shell
  const addConformalInteriorPillar = (
    side: 1 | -1,
    zBot: number,
    yBot: number,
    zTop: number,
    yTop: number,
    widthZ: number
  ) => {
    const pBot = findSurfaceAtZY(side, zBot, yBot);
    const pTop = findSurfaceAtZY(side, zTop, yTop);
    const a = new THREE.Vector3(
      side * Math.max(0.20, Math.abs(pBot.x) - 0.065),
      yBot,
      zBot
    );
    const b = new THREE.Vector3(
      side * Math.max(0.20, Math.abs(pTop.x) - 0.065),
      Math.min(yTop, evalYTop(zTop) - 0.075),
      zTop
    );
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, len, widthZ),
      mats.dashDark
    );
    pillar.position.copy(a).addScaledVector(dir, 0.5);
    pillar.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );
    cabin.add(pillar);
  };

  for (const side of [1, -1] as const) {
    // Interior lower door-sill rocker rail tucked strictly inside rocker shell (|x| <= 0.735)
    const sillTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.09, 1.88),
      mats.dashDark
    );
    sillTrim.position.set(side * 0.70, 0.255, -0.02);
    cabin.add(sillTrim);

    // Front footwell side kick wall sealing front wheelhouses 100% from cabin view
    const kickPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.52, 0.42),
      mats.dashDark
    );
    kickPanel.position.set(side * 0.63, 0.48, 0.78);
    cabin.add(kickPanel);

    // Exact surface-conformed B-pillar, C-pillar, and D-pillar tucked strictly inside roof & glass!
    addConformalInteriorPillar(side, -0.04, 0.27, -0.04, 1.24, 0.095);
    addConformalInteriorPillar(side, -0.94, 0.28, -0.92, 1.24, 0.105);
    addConformalInteriorPillar(side, -1.90, 0.78, -1.82, 1.21, 0.11);
  }

  // Solid full-width front firewall bulkhead strictly below windshield cowl
  const firewall = new THREE.Mesh(
    new THREE.BoxGeometry(1.32, 0.52, 0.08),
    mats.dashDark
  );
  firewall.position.set(0, 0.47, 0.96);
  cabin.add(firewall);

  // Solid rear seat heelboard wall closing underneath the rear bench (ZERO seeing under seats to rear wheels!)
  const rearHeelWall = new THREE.Mesh(
    new THREE.BoxGeometry(1.40, 0.30, 0.08),
    mats.carpet
  );
  rearHeelWall.position.set(0, 0.36, -0.96);
  cabin.add(rearHeelWall);

  // 2. SURFACE-CONFORMED UPPER DASHBOARD DECK (tucked cleanly 5cm below windshield glass — ZERO clipping!)
  const dashNu = 24;
  const dashNz = 10;
  const dashPos = new Float32Array((dashNu + 1) * (dashNz + 1) * 3);
  for (let iz = 0; iz <= dashNz; iz++) {
    const vz = iz / dashNz;
    const z = THREE.MathUtils.lerp(0.56, 0.96, vz);
    const halfW = evalHalfWidth(z) * 0.74;
    const yBase = THREE.MathUtils.lerp(0.775, 0.802, vz);
    for (let iu = 0; iu <= dashNu; iu++) {
      const u = (iu / dashNu) * 2 - 1;
      const x = u * halfW;
      const zCurve = z - 0.048 * (1 - vz) * (1 - u * u);
      const yCurve = yBase - 0.022 * u * u + 0.008 * Math.sin(vz * Math.PI);
      const idx = iz * (dashNu + 1) + iu;
      dashPos[idx * 3] = x;
      dashPos[idx * 3 + 1] = yCurve;
      dashPos[idx * 3 + 2] = zCurve;
    }
  }
  const dashIdx: number[] = [];
  for (let iz = 0; iz < dashNz; iz++) {
    for (let iu = 0; iu < dashNu; iu++) {
      const v00 = iz * (dashNu + 1) + iu;
      const v10 = (iz + 1) * (dashNu + 1) + iu;
      const v01 = iz * (dashNu + 1) + (iu + 1);
      const v11 = (iz + 1) * (dashNu + 1) + (iu + 1);
      dashIdx.push(v00, v01, v11, v00, v11, v10);
    }
  }
  const dashDeckGeo = new THREE.BufferGeometry();
  dashDeckGeo.setAttribute('position', new THREE.BufferAttribute(dashPos, 3));
  dashDeckGeo.setIndex(dashIdx);
  dashDeckGeo.computeVertexNormals();
  const dashDeck = new THREE.Mesh(dashDeckGeo, mats.dashDark);
  cabin.add(dashDeck);

  // Full-width sculpted lower dashboard fascia tucked cleanly between doors
  const dashFascia = new THREE.Mesh(
    new THREE.BoxGeometry(1.32, 0.24, 0.30),
    mats.dashDark
  );
  dashFascia.position.set(0, 0.64, 0.74);
  cabin.add(dashFascia);

  // Smooth rounded leading-edge dashboard bolster lip
  const dashLip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.064, 1.16, 10, 18),
    mats.dashDark
  );
  dashLip.rotation.z = Math.PI / 2;
  dashLip.position.set(0, 0.73, 0.59);
  cabin.add(dashLip);

  // Contoured dark headliner ceiling tucked strictly BEHIND the front windshield (z <= 0.22, ZERO stray bars!)
  const hlNu = 16;
  const hlNz = 14;
  const hlPos = new Float32Array((hlNu + 1) * (hlNz + 1) * 3);
  for (let iz = 0; iz <= hlNz; iz++) {
    const z = THREE.MathUtils.lerp(-1.90, 0.21, iz / hlNz);
    for (let iu = 0; iu <= hlNu; iu++) {
      const sParam = (iu / hlNu) * 2 - 1;
      const side: 1 | -1 = sParam >= 0 ? 1 : -1;
      const t = THREE.MathUtils.lerp(1.0, 0.84, Math.abs(sParam));
      const p = evalStationSurface(side, z, t);
      const idx = iz * (hlNu + 1) + iu;
      hlPos[idx * 3] = p.x * 0.94;
      hlPos[idx * 3 + 1] = p.y - 0.028;
      hlPos[idx * 3 + 2] = p.z;
    }
  }
  const hlIdx: number[] = [];
  for (let iz = 0; iz < hlNz; iz++) {
    for (let iu = 0; iu < hlNu; iu++) {
      const v00 = iz * (hlNu + 1) + iu;
      const v10 = (iz + 1) * (hlNu + 1) + iu;
      const v01 = iz * (hlNu + 1) + (iu + 1);
      const v11 = (iz + 1) * (hlNu + 1) + (iu + 1);
      hlIdx.push(v00, v11, v01, v00, v10, v11);
    }
  }
  const hlGeo = new THREE.BufferGeometry();
  hlGeo.setAttribute('position', new THREE.BufferAttribute(hlPos, 3));
  hlGeo.setIndex(hlIdx);
  hlGeo.computeVertexNormals();
  cabin.add(new THREE.Mesh(hlGeo, mats.headliner));

  // Center Transmission Tunnel & Front Armrest Console
  const centerTunnel = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, 1.56, 8, 16),
    mats.dashDark
  );
  centerTunnel.rotation.x = Math.PI / 2;
  centerTunnel.position.set(0, 0.33, 0.04);
  cabin.add(centerTunnel);

  const centerArmrest = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.085, 0.32, 8, 14),
    mats.leatherDark
  );
  centerArmrest.rotation.x = Math.PI / 2;
  centerArmrest.scale.set(1.25, 0.65, 1.0);
  centerArmrest.position.set(0, 0.54, -0.04);
  cabin.add(centerArmrest);

  // Iconic Astra J twin hooded gauge binnacles seated naturally on top of the driver dash
  for (const gx of [0.28, 0.39]) {
    const hoodTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.046, 0.095, 20, 1, true),
      mats.dashDark
    );
    hoodTube.rotation.x = Math.PI / 2;
    hoodTube.position.set(gx, 0.805, 0.61);
    cabin.add(hoodTube);

    const dialRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.0045, 8, 24),
      mats.chrome
    );
    dialRing.position.set(gx, 0.805, 0.565);
    cabin.add(dialRing);
  }

  // Sloped Astra J Center Infotainment Stack + Twin Brushed-Silver Side Blades
  const centerStack = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.38, 0.14),
    mats.dashDark
  );
  centerStack.rotation.x = -0.34;
  centerStack.position.set(0, 0.60, 0.54);
  cabin.add(centerStack);

  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.19, 0.105),
    mats.screenMat
  );
  infoScreen.rotation.y = Math.PI;
  infoScreen.rotation.x = 0.34;
  infoScreen.position.set(0, 0.70, 0.495);
  cabin.add(infoScreen);

  for (const side of [1, -1]) {
    const blade = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.009, 0.33, 4, 8),
      mats.brushedSilver
    );
    blade.rotation.x = -0.34;
    blade.rotation.z = side * 0.08;
    blade.position.set(side * 0.145, 0.60, 0.515);
    cabin.add(blade);
  }

  for (const kx of [-0.07, 0, 0.07]) {
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.02, 16),
      mats.brushedSilver
    );
    knob.rotation.x = Math.PI / 2 - 0.34;
    knob.position.set(kx, 0.525, 0.50);
    cabin.add(knob);
  }

  const shifterBoot = new THREE.Mesh(
    new THREE.ConeGeometry(0.048, 0.11, 14),
    mats.leatherDark
  );
  shifterBoot.position.set(0, 0.44, 0.34);
  cabin.add(shifterBoot);

  const shifterKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 16, 12),
    mats.brushedSilver
  );
  shifterKnob.position.set(0, 0.515, 0.33);
  cabin.add(shifterKnob);

  // 3. Detailed 3-Spoke Opel Leather Steering Wheel (driver side x = +0.34)
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.34, 0.78, 0.43);
  wheelGroup.rotation.x = 0.36;
  cabin.add(wheelGroup);

  wheelGroup.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.148, 0.017, 12, 36),
      mats.leatherDark
    )
  );
  const wheelHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.055, 0.036, 20),
    mats.dashDark
  );
  wheelHub.rotation.x = Math.PI / 2;
  wheelGroup.add(wheelHub);

  const wheelBlitz = new THREE.Mesh(
    new THREE.TorusGeometry(0.022, 0.004, 8, 20),
    mats.chrome
  );
  wheelBlitz.position.z = -0.02;
  wheelGroup.add(wheelBlitz);

  for (const ang of [0, Math.PI, -Math.PI / 2]) {
    const sp = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.012, 0.095, 4, 8),
      ang < 0 ? mats.brushedSilver : mats.dashDark
    );
    sp.rotation.z = ang + Math.PI / 2;
    sp.position.set(Math.cos(ang) * 0.075, Math.sin(ang) * 0.075, 0);
    wheelGroup.add(sp);
  }

  const steeringCol = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.032, 0.24, 14),
    mats.dashDark
  );
  steeringCol.rotation.x = Math.PI / 2 + 0.32;
  steeringCol.position.set(0.34, 0.74, 0.55);
  cabin.add(steeringCol);

  // Interior Rearview Mirror mounted cleanly from headliner
  const mirrorStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.08, 8),
    mats.dashDark
  );
  mirrorStem.position.set(0, 1.20, 0.34);
  cabin.add(mirrorStem);

  const rearViewMirror = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.025, 0.135, 6, 12),
    mats.dashDark
  );
  rearViewMirror.rotation.z = Math.PI / 2;
  rearViewMirror.position.set(0, 1.155, 0.34);
  cabin.add(rearViewMirror);

  // 4. Sculpted Two-Tone Sport Front Seats (Driver & Passenger)
  for (const sx of [0.35, -0.35]) {
    const seatGroup = new THREE.Group();
    seatGroup.position.set(sx, 0.33, 0.04);
    cabin.add(seatGroup);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.11, 0.44),
      mats.seatInsert
    );
    base.position.set(0, 0.05, 0.06);
    seatGroup.add(base);

    for (const bs of [1, -1]) {
      const thighBolster = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.048, 0.36, 6, 12),
        mats.leatherDark
      );
      thighBolster.rotation.x = Math.PI / 2;
      thighBolster.position.set(bs * 0.20, 0.085, 0.06);
      seatGroup.add(thighBolster);
    }

    const backGroup = new THREE.Group();
    backGroup.position.set(0, 0.1, -0.14);
    backGroup.rotation.x = -0.22;
    seatGroup.add(backGroup);

    const backCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.50, 0.10),
      mats.seatInsert
    );
    backCore.position.set(0, 0.25, 0);
    backGroup.add(backCore);

    for (const bs of [1, -1]) {
      const backBolster = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.052, 0.42, 6, 12),
        mats.leatherDark
      );
      backBolster.position.set(bs * 0.19, 0.25, 0.02);
      backGroup.add(backBolster);
    }

    for (const rx of [-0.055, 0.055]) {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.08, 8),
        mats.dashDark
      );
      rod.position.set(rx, 0.53, 0);
      backGroup.add(rod);
    }

    const headrest = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.056, 0.11, 8, 14),
      mats.leatherDark
    );
    headrest.rotation.z = Math.PI / 2;
    headrest.scale.set(1.0, 1.0, 0.78);
    headrest.position.set(0, 0.615, 0.01);
    backGroup.add(headrest);
  }

  // 5. Detailed 60/40 Rear Passenger Bench + 3 Sculpted Headrests
  const rearSeatBase = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, 1.04, 8, 16),
    mats.seatInsert
  );
  rearSeatBase.rotation.z = Math.PI / 2;
  rearSeatBase.scale.set(1.0, 0.78, 1.45);
  rearSeatBase.position.set(0, 0.39, -0.68);
  cabin.add(rearSeatBase);

  const rearSeatBack = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.46, 0.12),
    mats.leatherDark
  );
  rearSeatBack.rotation.x = -0.24;
  rearSeatBack.position.set(0, 0.65, -0.95);
  cabin.add(rearSeatBack);

  const rearInsert = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.36, 0.125),
    mats.seatInsert
  );
  rearInsert.rotation.x = -0.24;
  rearInsert.position.set(0, 0.65, -0.948);
  cabin.add(rearInsert);

  for (const hx of [-0.36, 0, 0.36]) {
    const hr = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.046, hx === 0 ? 0.08 : 0.10, 6, 12),
      mats.leatherDark
    );
    hr.rotation.z = Math.PI / 2;
    hr.scale.set(1.0, 1.0, 0.72);
    hr.position.set(hx, hx === 0 ? 0.93 : 0.96, -1.03);
    cabin.add(hr);
  }

  // 6. SURFACE-CONFORMED FULLY ENCLOSED ESTATE CARGO BAY (ZERO wheel visibility, ZERO chassis protrusion!)
  // Tapered carpeted trunk load floor following exact body inner width from z = -0.95 to -2.02
  const cfSegs = 16;
  const cfVerts: number[] = [];
  const cfIdx: number[] = [];
  for (let i = 0; i <= cfSegs; i++) {
    const z = THREE.MathUtils.lerp(-0.95, -2.02, i / cfSegs);
    const hw = Math.min(0.61, findSurfaceAtZY(1, z, 0.48).x - 0.09);
    cfVerts.push(-hw, 0.495, z, hw, 0.495, z);
    if (i < cfSegs) {
      const a = i * 2;
      cfIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const cargoFloorGeo = new THREE.BufferGeometry();
  cargoFloorGeo.setAttribute('position', new THREE.Float32BufferAttribute(cfVerts, 3));
  cargoFloorGeo.setIndex(cfIdx);
  cargoFloorGeo.computeVertexNormals();
  const cargoFloorMat = mats.carpet.clone();
  cargoFloorMat.side = THREE.DoubleSide;
  cabin.add(new THREE.Mesh(cargoFloorGeo, cargoFloorMat));

  // Sealed rear trunk inner loading sill wall tucked strictly INSIDE bumper & ABOVE rocker departure curve!
  // At z = -2.01: evalYRocker = 0.182, x@0.26 = 0.75 -> box spans y = [0.25, 0.50], |x| <= 0.56 (ZERO poke!)
  const cargoRearWall = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.25, 0.06),
    mats.dashDark
  );
  cargoRearWall.position.set(0, 0.375, -2.01);
  cabin.add(cargoRearWall);

  // Retractable parcel-shelf cassette bar seated neatly between the fabric trunk side walls
  const tonneauBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.030, 0.030, 1.16, 14),
    mats.dashDark
  );
  tonneauBar.rotation.z = Math.PI / 2;
  tonneauBar.position.set(0, 0.75, -1.12);
  cabin.add(tonneauBar);

  const sillScuffPlate = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.016, 0.07),
    mats.brushedSilver
  );
  sillScuffPlate.position.set(0, 0.506, -1.98);
  cabin.add(sillScuffPlate);

  // Surface-conformed fabric cargo side walls + upper window-sill ledges tucked strictly 6cm INSIDE outer body!
  const sideWallMat = mats.dashDark.clone();
  sideWallMat.side = THREE.DoubleSide;

  for (const side of [1, -1] as const) {
    // Continuous contoured cargo side wall + angled upper trim ledge from z = -0.94 to -2.01
    const swNZ = 16;
    const swPos: number[] = [];
    const swIdx: number[] = [];
    for (let i = 0; i <= swNZ; i++) {
      const z = THREE.MathUtils.lerp(-0.94, -2.01, i / swNZ);
      const xBot = Math.min(0.605, findSurfaceAtZY(1, z, 0.48).x - 0.09);
      const xMid = Math.min(0.615, findSurfaceAtZY(1, z, 0.72).x - 0.085);
      const xTopIn = Math.min(0.60, findSurfaceAtZY(1, z, 0.85).x - 0.10);
      const xTopOut = Math.max(xTopIn + 0.02, findSurfaceAtZY(1, z, 0.87).x - 0.055);
      // 4 profile points per z station: cargo floor -> mid wall -> top corner -> outer sill ledge tucked strictly inside glass
      swPos.push(
        side * xBot, 0.47, z,
        side * xMid, 0.72, z,
        side * xTopIn, 0.85, z,
        side * xTopOut, 0.87, z
      );
      if (i < swNZ) {
        for (let k = 0; k < 3; k++) {
          const a = i * 4 + k;
          const b = a + 1;
          const c = (i + 1) * 4 + k;
          const d = c + 1;
          if (side === 1) swIdx.push(a, b, d, a, d, c);
          else swIdx.push(a, d, b, a, c, d);
        }
      }
    }
    const swGeo = new THREE.BufferGeometry();
    swGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
    swGeo.setIndex(swIdx);
    swGeo.computeVertexNormals();
    cabin.add(new THREE.Mesh(swGeo, sideWallMat));

    // Molded rounded fabric wheel-arch hump inside the estate trunk (curves cleanly upward over rear wheel well!)
    const archCasing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.12, 24, 1, false, 0, Math.PI),
      mats.carpet
    );
    archCasing.rotation.z = Math.PI / 2;
    archCasing.position.set(side * 0.54, 0.48, WHEEL_REAR_Z);
    cabin.add(archCasing);

    // Rear seat side bolster filler closing the gap between rear bench backrest and C-pillar
    const rearBolsterFiller = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.48, 0.18),
      mats.leatherDark
    );
    rearBolsterFiller.rotation.x = -0.22;
    rearBolsterFiller.position.set(side * 0.61, 0.65, -0.94);
    cabin.add(rearBolsterFiller);
  }
}

/**
 * Builds the realistic Brushed-Silver Multi-Spoke Opel Astra J Alloy Wheel.
 */
function buildSilverMultiSpokeWheel(
  isLeftSide: boolean,
  materials: {
    tire: THREE.Material;
    silverAlloy: THREE.Material;
    darkAlloy: THREE.Material;
    brakeDisc: THREE.Material;
    caliper: THREE.Material;
  }
): THREE.Group {
  const wheel = new THREE.Group();
  const radius = WHEEL_RADIUS;
  const width = 0.238;
  const sign = isLeftSide ? 1 : -1;

  const tirePts = [
    new THREE.Vector2(radius * 0.72, -width * 0.43),
    new THREE.Vector2(radius * 0.85, -width * 0.49),
    new THREE.Vector2(radius * 0.94, -width * 0.46),
    new THREE.Vector2(radius * 0.99, -width * 0.34),
    new THREE.Vector2(radius, -width * 0.18),
    new THREE.Vector2(radius, width * 0.18),
    new THREE.Vector2(radius * 0.99, width * 0.34),
    new THREE.Vector2(radius * 0.94, width * 0.46),
    new THREE.Vector2(radius * 0.85, width * 0.49),
    new THREE.Vector2(radius * 0.72, width * 0.43),
    new THREE.Vector2(radius * 0.72, -width * 0.43),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, 64);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, materials.tire);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheel.add(tireMesh);

  const barrelGeo = new THREE.CylinderGeometry(
    radius * 0.72,
    radius * 0.72,
    width * 0.82,
    48,
    1,
    true
  );
  barrelGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(barrelGeo, materials.darkAlloy));

  const rimLipGeo = new THREE.TorusGeometry(radius * 0.715, 0.015, 16, 56);
  rimLipGeo.rotateY(Math.PI / 2);
  const rimLip = new THREE.Mesh(rimLipGeo, materials.silverAlloy);
  rimLip.position.x = sign * (width * 0.425);
  wheel.add(rimLip);

  const hubGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.044, 32);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, materials.silverAlloy);
  hub.position.x = sign * (width * 0.36);
  wheel.add(hub);

  const centerRingGeo = new THREE.TorusGeometry(0.028, 0.004, 10, 24);
  centerRingGeo.rotateY(Math.PI / 2);
  const centerRing = new THREE.Mesh(centerRingGeo, materials.darkAlloy);
  centerRing.position.x = sign * (width * 0.39);
  wheel.add(centerRing);

  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.012, 0.042);
  spokeShape.lineTo(0.012, 0.042);
  spokeShape.lineTo(0.018, radius * 0.705);
  spokeShape.lineTo(-0.018, radius * 0.705);
  spokeShape.closePath();

  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 3,
  });
  spokeGeo.rotateY(Math.PI / 2);
  spokeGeo.translate(-0.009, 0, 0);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.position.x = sign * (width * 0.38);
    holder.rotation.x = a;
    const spoke = new THREE.Mesh(spokeGeo, materials.silverAlloy);
    spoke.rotation.z = -sign * 0.08;
    holder.add(spoke);
    wheel.add(holder);
  }

  const discGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.016, 36);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, materials.brakeDisc);
  disc.position.x = sign * (width * 0.14);
  wheel.add(disc);

  // Solid dark brake backing plate & inner wheel-bearing knuckle hub (zero hollow see-through barrel!)
  const backingGeo = new THREE.CylinderGeometry(0.195, 0.195, 0.014, 32);
  backingGeo.rotateZ(Math.PI / 2);
  const backingPlate = new THREE.Mesh(backingGeo, materials.darkAlloy);
  backingPlate.position.x = sign * (width * 0.03);
  wheel.add(backingPlate);

  const knuckleGeo = new THREE.CylinderGeometry(0.072, 0.078, 0.16, 20);
  knuckleGeo.rotateZ(Math.PI / 2);
  const knuckle = new THREE.Mesh(knuckleGeo, materials.darkAlloy);
  knuckle.position.x = -sign * 0.065;
  wheel.add(knuckle);

  const caliper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028, 0.062, 6, 12),
    materials.caliper
  );
  caliper.position.set(sign * (width * 0.16), 0.04, -0.14);
  wheel.add(caliper);

  return wheel;
}

/**
 * Builds a single flush, wheel-well-notched full-rocker-width underbody chassis pan
 * that joins cleanly into the bottom of both rocker sills AND notches inward cleanly
 * around all 4 wheel wells (ZERO floating detached underside slab!).
 */
function buildTaperedUnderbodyFloor(material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  const samples = 64;
  const evalFloorHalfW = (z: number): number => {
    const rockerInner = evalHalfWidth(z) * 0.68;
    let notchFactor = 0;
    for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
      const dz = Math.abs(z - wz);
      const span = WHEEL_ARCH_SPAN + 0.04;
      if (dz < span) {
        const k = THREE.MathUtils.smoothstep(span - dz, 0, 0.09);
        notchFactor = Math.max(notchFactor, k);
      }
    }
    return THREE.MathUtils.lerp(rockerInner, Math.min(rockerInner, 0.565), notchFactor);
  };

  for (let i = 0; i <= samples; i++) {
    const z = THREE.MathUtils.lerp(-2.27, 2.15, i / samples);
    const w = evalFloorHalfW(z);
    if (i === 0) shape.moveTo(w, z);
    else shape.lineTo(w, z);
  }
  for (let i = samples; i >= 0; i--) {
    const z = THREE.MathUtils.lerp(-2.27, 2.15, i / samples);
    const w = -evalFloorHalfW(z);
    shape.lineTo(w, z);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.175;
  return mesh;
}

function buildSurfaceAccentTube(
  side: 1 | -1,
  samples: Array<[number, number, number]>,
  radius: number,
  material: THREE.Material,
  tubularSegments = 48
): THREE.Mesh {
  const pts = samples.map(([z, t, off]) => {
    const p = evalStationSurface(side, z, t);
    const normalApprox = new THREE.Vector3(
      p.x * 1.15,
      t > 0.72 ? 0.55 : 0.05,
      Math.abs(z) > 1.85 ? Math.sign(z) * 0.85 : 0
    ).normalize();
    return p.addScaledVector(normalApprox, off);
  });
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, 12, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Builds the sleek, organically rounded black Opel Astra J Sports Tourer:
 *  - Lower, rounder domed roof crown & elliptical 3D front/rear bumpers
 *  - Conformal circular wheel-arch topology (ZERO blocky pixels or staircase edges above wheels!)
 *  - Crystal-clear windshield (ZERO centerline seam) & solid zero-hole hinged doors
 *  - Vertically slim 2-piece 3D ruby taillights, accurate 3D Chrome Opel Blitz emblems front & rear
 *  - Gently curved zero-clipping NL MAXIMUS plates front & rear
 *  - Fully connected, sealed 3D Opel Astra J interior + calm pulsating RED open-door glow
 */
export function buildAstraStation(
  maxAnisotropy = 8,
  initialPlateText = 'MAXIMUS',
  initialCarColor = '#0d1016'
): AstraStationRig {
  const root = new THREE.Group();
  const turntable = new THREE.Group();
  root.add(turntable);

  let bodyTex = createAstraBodyTexturePack(maxAnisotropy, initialCarColor);
  let rearTex = createRearTailgateTextures(maxAnisotropy, initialCarColor);
  const outerTaillightTex = createAstraTaillightTexture(false, maxAnisotropy);
  const innerTaillightTex = createAstraTaillightTexture(true, maxAnisotropy);
  const headlightTex = createAstraHeadlightTexture(maxAnisotropy);
  const grilleTex = createHoneycombGrilleTexture(maxAnisotropy);
  const lowerGrilleTex = createLowerSlattedGrilleTexture(maxAnisotropy);
  const fogLampTex = createFogLampTexture(maxAnisotropy);
  const blackLeatherTex = createBlackLeatherTexture(maxAnisotropy);
  const interiorFabricTex = createInteriorFabricTexture(maxAnisotropy);

  const bodySurfaceMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: bodyTex.colorMap,
    roughnessMap: bodyTex.roughnessMap,
    metalnessMap: bodyTex.metalnessMap,
    alphaMap: bodyTex.opaqueAlphaMap,
    alphaTest: 0.5,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.65,
    side: THREE.DoubleSide,
  });

  const bodyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1624,
    alphaMap: bodyTex.glassAlphaMap,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    roughness: 0.04,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.1,
    side: THREE.DoubleSide,
  });

  const rearTailgateMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: rearTex.colorMap,
    roughnessMap: rearTex.roughnessMap,
    metalnessMap: rearTex.metalnessMap,
    alphaMap: rearTex.opaqueAlphaMap,
    alphaTest: 0.5,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.65,
    side: THREE.DoubleSide,
  });

  const rearTailgateGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1624,
    alphaMap: rearTex.glassAlphaMap,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    roughness: 0.04,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.1,
    side: THREE.DoubleSide,
  });

  const outerTaillightMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: outerTaillightTex,
    emissive: new THREE.Color(0x4c0408),
    emissiveMap: outerTaillightTex,
    emissiveIntensity: 0.6,
    roughness: 0.04,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envMapIntensity: 2.1,
  });

  const innerTaillightMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: innerTaillightTex,
    emissive: new THREE.Color(0x4c0408),
    emissiveMap: innerTaillightTex,
    emissiveIntensity: 0.6,
    roughness: 0.04,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envMapIntensity: 2.1,
  });

  const headlightMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: headlightTex,
    roughness: 0.05,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.2,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grilleTex,
    roughness: 0.56,
    metalness: 0.24,
    side: THREE.DoubleSide,
  });

  const lowerGrilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lowerGrilleTex,
    roughness: 0.66,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });

  const fogLampMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: fogLampTex,
    roughness: 0.08,
    metalness: 0.34,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.0,
    side: THREE.DoubleSide,
  });

  const rearDiffuserMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.08,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });

  const metallicBlackPaint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialCarColor),
    metalness: 0.48,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.65,
  });

  const polishedChromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xedf2f8,
    metalness: 0.98,
    roughness: 0.06,
    clearcoat: 0.6,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.9,
  });

  const brushedSilverMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4dce6,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.65,
  });

  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1b2029,
    metalness: 0.65,
    roughness: 0.36,
  });

  const stealthMatteTrim = new THREE.MeshStandardMaterial({
    color: 0x0c0e13,
    metalness: 0.14,
    roughness: 0.78,
  });

  const wheelhouseMat = new THREE.MeshStandardMaterial({
    color: 0x07080b,
    metalness: 0.04,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });

  // Matte woven charcoal automotive fabric ("stof") for interior trim, door cards, console & cargo walls
  const cabinDashMat = new THREE.MeshStandardMaterial({
    color: 0xd0d5df,
    map: interiorFabricTex,
    metalness: 0.02,
    roughness: 0.93,
    side: THREE.DoubleSide,
  });

  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e6ef,
    map: interiorFabricTex,
    metalness: 0.02,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });

  // Rich satin-black automotive leather ("zwart leer") for ALL front & rear seats & bolsters
  const seatLeatherMat = new THREE.MeshPhysicalMaterial({
    color: 0xb8bec9,
    map: blackLeatherTex,
    metalness: 0.06,
    roughness: 0.36,
    clearcoat: 0.28,
    clearcoatRoughness: 0.44,
    envMapIntensity: 0.95,
  });

  const seatInsertMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8ced8,
    map: blackLeatherTex,
    metalness: 0.05,
    roughness: 0.44,
    clearcoat: 0.20,
    clearcoatRoughness: 0.52,
    envMapIntensity: 0.85,
  });

  const carpetMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0ab,
    map: interiorFabricTex,
    metalness: 0.01,
    roughness: 0.97,
  });

  const infoScreenMat = new THREE.MeshPhysicalMaterial({
    color: 0x182538,
    emissive: 0x0c1b2e,
    emissiveIntensity: 0.6,
    roughness: 0.1,
    clearcoat: 1.0,
  });

  const engineDarkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262b35,
    metalness: 0.64,
    roughness: 0.42,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    metalness: 0.04,
    roughness: 0.86,
  });

  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b0,
    metalness: 0.84,
    roughness: 0.34,
  });

  const silverCaliperMat = new THREE.MeshStandardMaterial({
    color: 0x707885,
    metalness: 0.65,
    roughness: 0.38,
  });

  const rubyReflectorMat = new THREE.MeshPhysicalMaterial({
    color: 0xcc1422,
    metalness: 0.22,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  let plateTexture = createDutchLicensePlateTexture(
    initialPlateText,
    maxAnisotropy
  );
  const plateFaceMat = new THREE.MeshStandardMaterial({
    map: plateTexture,
    metalness: 0.2,
    roughness: 0.34,
  });

  const allMaterials: THREE.Material[] = [
    bodySurfaceMat,
    bodyGlassMat,
    rearTailgateMat,
    rearTailgateGlassMat,
    outerTaillightMat,
    innerTaillightMat,
    headlightMat,
    grilleMat,
    lowerGrilleMat,
    fogLampMat,
    rearDiffuserMat,
    metallicBlackPaint,
    polishedChromeMat,
    brushedSilverMat,
    darkAlloyMat,
    stealthMatteTrim,
    wheelhouseMat,
    cabinDashMat,
    headlinerMat,
    seatLeatherMat,
    seatInsertMat,
    carpetMat,
    infoScreenMat,
    engineDarkMetalMat,
    tireMat,
    brakeDiscMat,
    silverCaliperMat,
    rubyReflectorMat,
    plateFaceMat,
  ];

  // =========================================================================
  // 1. UNIFIED ROUNDED C² BODY SHELL WITH CONFORMAL ZERO-BLOCK WHEEL ARCHES
  // =========================================================================
  const zSet = new Set<number>();
  const addLinearZ = (a: number, b: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      zSet.add(Number((a + ((b - a) * i) / steps).toFixed(4)));
    }
  };
  // Dense cosine sampling around front nose & rear bumper
  for (let k = 0; k <= 30; k++) {
    const ang = (k / 30) * (Math.PI * 0.5);
    zSet.add(
      Number(
        (Z_NOSE_WRAP_START + (Z_FRONT - Z_NOSE_WRAP_START) * Math.sin(ang)).toFixed(4)
      )
    );
    zSet.add(
      Number(
        (Z_REAR_WRAP_START - (Z_REAR_WRAP_START - Z_REAR) * Math.sin(ang)).toFixed(4)
      )
    );
  }
  // Cosine-spaced conformal stations across BOTH wheel arches (40 smooth steps per arch!)
  for (const wz of [WHEEL_REAR_Z, WHEEL_FRONT_Z]) {
    for (let k = 0; k <= 40; k++) {
      const theta = (k / 40) * Math.PI;
      const zVal = wz - Math.cos(theta) * WHEEL_ARCH_SPAN;
      zSet.add(Number(zVal.toFixed(4)));
    }
  }
  addLinearZ(DOOR_REAR_Z_MIN, DOOR_REAR_Z_MAX, 20);
  addLinearZ(DOOR_REAR_Z_MAX, DOOR_FRONT_Z_MIN, 4);
  addLinearZ(DOOR_FRONT_Z_MIN, DOOR_FRONT_Z_MAX, 20);
  addLinearZ(DOOR_FRONT_Z_MAX, WHEEL_FRONT_Z - WHEEL_ARCH_SPAN, 6);

  for (const seam of [
    Z_REAR,
    TAILGATE_LOWER_SEAM_Z,
    TAILGATE_HINGE_Z,
    WHEEL_REAR_Z - WHEEL_ARCH_SPAN,
    WHEEL_REAR_Z + WHEEL_ARCH_SPAN,
    DOOR_REAR_Z_MIN,
    DOOR_REAR_Z_MAX,
    DOOR_FRONT_Z_MIN,
    DOOR_FRONT_Z_MAX,
    WHEEL_FRONT_Z - WHEEL_ARCH_SPAN,
    HOOD_Z_MIN,
    WHEEL_FRONT_Z + WHEEL_ARCH_SPAN,
    HOOD_Z_MAX,
    Z_FRONT,
  ]) {
    zSet.add(Number(seam.toFixed(4)));
  }
  const zValues = Array.from(zSet)
    .filter((z) => z >= Z_REAR && z <= Z_FRONT)
    .sort((a, b) => a - b);

  const tSet = new Set<number>();
  const addT = (a: number, b: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      tSet.add(Number((a + ((b - a) * i) / steps).toFixed(4)));
    }
  };
  addT(0.0, DOOR_T_MIN, 4);
  addT(DOOR_T_MIN, TAILGATE_LOWER_T_MIN, 16);
  addT(TAILGATE_LOWER_T_MIN, T_ARCH_BLEND, 16);
  addT(T_ARCH_BLEND, HOOD_T_MIN, 6);
  addT(HOOD_T_MIN, TAILGATE_UPPER_T_MIN, 2);
  addT(TAILGATE_UPPER_T_MIN, DOOR_T_MAX, 10);
  addT(DOOR_T_MAX, 1.0, 14);
  const tValues = Array.from(tSet).sort((a, b) => a - b);

  turntable.add(
    buildUnifiedSmoothBody(zValues, tValues, bodySurfaceMat, bodyGlassMat)
  );

  // =========================================================================
  // 2. VERTICALLY SLIM 3D TAILLIGHTS & SCULPTED CRYSTAL ASTRA J HEADLIGHTS
  // =========================================================================
  turntable.add(buildOuterAstraTaillight(1, outerTaillightMat));
  turntable.add(buildOuterAstraTaillight(-1, outerTaillightMat));
  turntable.add(buildAstraHeadlight(1, headlightMat));
  turntable.add(buildAstraHeadlight(-1, headlightMat));

  // =========================================================================
  // 3. EXACT CONFORMAL 3D FENDER ARCH LIPS, WATERTIGHT WHEEL WELLS & AXLES
  // =========================================================================
  for (const side of [1, -1] as const) {
    for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
      // Sample lip directly along the EXACT tight concentric circular arch boundary
      const lipPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 36; k++) {
        const theta = (k / 36) * Math.PI;
        const lz = wz - Math.cos(theta) * (WHEEL_ARCH_SPAN - 0.002);
        const tf = evalWheelArchFloorT(lz);
        const p = evalStationSurface(side, lz, tf);
        p.x += side * 0.004;
        lipPts.push(p);
      }
      const lipCurve = new THREE.CatmullRomCurve3(lipPts);
      const lipMesh = new THREE.Mesh(
        new THREE.TubeGeometry(lipCurve, 48, 0.013, 12, false),
        metallicBlackPaint
      );
      lipMesh.castShadow = true;
      turntable.add(lipMesh);

      // 100% WATERTIGHT conformal 3D wheel well barrel + sealed inner bulkhead (ZERO see-through gaps!)
      turntable.add(buildConformalWheelWell(side, wz, wheelhouseMat));

      // Vertical MacPherson suspension coilover strut tucked strictly inside outer wheelhouse cavity (|x| >= 0.67)
      const strutPts = [
        new THREE.Vector3(side * 0.71, WHEEL_RADIUS + 0.02, wz),
        new THREE.Vector3(side * 0.67, WHEEL_RADIUS + 0.28, wz),
      ];
      turntable.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strutPts), 8, 0.022, 10, false),
          engineDarkMetalMat
        )
      );

      // Lower suspension A-arm wishbone connecting wheel knuckle cleanly into central chassis subframe
      for (const armZOff of [-0.11, 0.11]) {
        const armPts = [
          new THREE.Vector3(side * 0.72, WHEEL_RADIUS - 0.055, wz),
          new THREE.Vector3(side * 0.44, 0.215, wz + armZOff),
        ];
        turntable.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(armPts), 6, 0.016, 8, false),
            engineDarkMetalMat
          )
        );
      }
    }
  }

  // Full-width connected solid steel front & rear axle shafts plugging straight into all 4 wheel hubs!
  for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
    const axleGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.54, 16);
    axleGeo.rotateZ(Math.PI / 2);
    const axle = new THREE.Mesh(axleGeo, engineDarkMetalMat);
    axle.position.set(0, WHEEL_RADIUS, wz);
    turntable.add(axle);

    const subframe = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.09, 0.22),
      stealthMatteTrim
    );
    subframe.position.set(0, 0.245, wz);
    turntable.add(subframe);
  }

  turntable.add(buildTaperedUnderbodyFloor(wheelhouseMat));

  // Continuous, smooth curved matte-charcoal lower rear bumper valance/diffuser wrapping
  // seamlessly from left rear wheel arch to right rear wheel arch and tucking underneath! (`GG JR 607`)
  turntable.add(buildRearBumperValance(rearDiffuserMat));

  // =========================================================================
  // 4. AUTHENTIC OPEL ASTRA J PRE-FACELIFT FRONT FASCIA (`05-TSK-4`) &
  //    SPORTS TOURER REAR BUMPER (`GG JR 607`)
  // =========================================================================
  // Exact world (x, y) projector onto the rounded front bumper & upper grille nose!
  const findFrontSurfaceAtXY = (
    side: 1 | -1,
    xAbsTarget: number,
    yTarget: number
  ): THREE.Vector3 => {
    const zMinFront = 1.82;
    let zLo = zMinFront;
    let zHi = Z_FRONT;
    for (let iter = 0; iter < 12; iter++) {
      const zMid = 0.5 * (zLo + zHi);
      if (evalYTop(zMid) >= yTarget) zLo = zMid;
      else zHi = zMid;
    }
    const zMaxForY = zLo;

    const sampleYAtZ = (z: number): THREE.Vector3 => {
      let lo = 0.0;
      let hi = 1.0;
      for (let iter = 0; iter < 13; iter++) {
        const mid = 0.5 * (lo + hi);
        if (evalStationSurface(1, z, mid).y < yTarget) lo = mid;
        else hi = mid;
      }
      return evalStationSurface(side, z, 0.5 * (lo + hi));
    };

    let lo = zMinFront;
    let hi = zMaxForY;
    for (let iter = 0; iter < 13; iter++) {
      const zMid = 0.5 * (lo + hi);
      // Compare positive |x| so BOTH left (side = +1) and right (side = -1) halves converge identically!
      if (Math.abs(sampleYAtZ(zMid).x) > xAbsTarget) lo = zMid;
      else hi = zMid;
    }
    return sampleYAtZ(0.5 * (lo + hi));
  };

  // Exact world (x, y) projector onto the rounded rear bumper fascia!
  const findRearBumperAtXY = (
    side: 1 | -1,
    xAbsTarget: number,
    yTarget: number
  ): THREE.Vector3 => {
    const zMaxRear = -1.82;
    let lo = Z_REAR;
    let hi = zMaxRear;
    for (let iter = 0; iter < 14; iter++) {
      const zMid = 0.5 * (lo + hi);
      if (findSurfaceAtZY(1, zMid, yTarget).x < xAbsTarget) lo = zMid;
      else hi = zMid;
    }
    return findSurfaceAtZY(side, 0.5 * (lo + hi), yTarget);
  };

  // Helper to build exact symmetric full-width trapezoidal 3D surface-conformed front inserts!
  const buildFrontTrapezoidInsert = (
    xBotMax: number,
    xTopMax: number,
    yBotFn: (absU: number) => number,
    yTopFn: (absU: number) => number,
    zOff: number,
    material: THREE.Material
  ): THREE.Mesh => {
    const nu = 30;
    const nv = 10;
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    const uvArr = new Float32Array((nu + 1) * (nv + 1) * 2);
    for (let iu = 0; iu <= nu; iu++) {
      const u = (iu / nu) * 2 - 1; // -1 (right) -> +1 (left), 100% symmetric!
      const side: 1 | -1 = u >= 0 ? 1 : -1;
      const absU = Math.abs(u);
      const yB = yBotFn(absU);
      const yT = yTopFn(absU);
      for (let iv = 0; iv <= nv; iv++) {
        const v = iv / nv;
        const y = THREE.MathUtils.lerp(yB, yT, v);
        const xMaxAtV = THREE.MathUtils.lerp(xBotMax, xTopMax, v);
        const xAbs = absU * xMaxAtV;
        const p = findFrontSurfaceAtXY(side, xAbs, y);
        const outDir = new THREE.Vector3(p.x * 0.55, 0.04, 1.0).normalize();
        p.addScaledVector(outDir, zOff);
        const idx = iu * (nv + 1) + iv;
        pos[idx * 3] = p.x;
        pos[idx * 3 + 1] = p.y;
        pos[idx * 3 + 2] = p.z;
        uvArr[idx * 2] = (u + 1) * 0.5;
        uvArr[idx * 2 + 1] = v;
      }
    }
    const idxArr: number[] = [];
    for (let iu = 0; iu < nu; iu++) {
      for (let iv = 0; iv < nv; iv++) {
        const v00 = iu * (nv + 1) + iv;
        const v10 = (iu + 1) * (nv + 1) + iv;
        const v01 = iu * (nv + 1) + (iv + 1);
        const v11 = (iu + 1) * (nv + 1) + (iv + 1);
        idxArr.push(v00, v10, v11, v00, v11, v01);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(idxArr);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  };

  // 4A. PRE-FACELIFT OPEL ASTRA J UPPER HONEYCOMB GRILLE + BROAD CHROME TOP WING BAR (`05-TSK-4`)
  // Inverted-trapezoid black honeycomb upper grille
  turntable.add(
    buildFrontTrapezoidInsert(
      0.305,
      0.405,
      (au) => 0.498 + au * au * 0.022,
      (au) => 0.620 + au * au * 0.008,
      0.006,
      grilleMat
    )
  );

  // Broad, solid 3D sculpted chrome upper wing bar spanning the TOP of the upper grille (`05-TSK-4`)!
  const buildUpperChromeWingBar = (): THREE.Mesh => {
    const nu = 32;
    const nv = 8;
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    for (let iu = 0; iu <= nu; iu++) {
      const u = (iu / nu) * 2 - 1;
      const side: 1 | -1 = u >= 0 ? 1 : -1;
      const au = Math.abs(u);
      // Slight elegant Opel V-sweep: broad solid bar at top, gently dipping at center for the Opel Blitz
      const yTop = 0.620 + au * au * 0.008;
      const yBot = 0.568 + au * au * 0.022;
      for (let iv = 0; iv <= nv; iv++) {
        const v = iv / nv;
        const y = THREE.MathUtils.lerp(yBot, yTop, v);
        const xMax = THREE.MathUtils.lerp(0.382, 0.412, v);
        const xAbs = au * xMax;
        const p = findFrontSurfaceAtXY(side, xAbs, y);
        // Sculpted crowned bevel profile so the chrome wing catches studio highlights authentically
        const crown = Math.sin(v * Math.PI) * 0.006;
        const outDir = new THREE.Vector3(p.x * 0.55, 0.08, 1.0).normalize();
        p.addScaledVector(outDir, 0.011 + crown);
        const idx = iu * (nv + 1) + iv;
        pos[idx * 3] = p.x;
        pos[idx * 3 + 1] = p.y;
        pos[idx * 3 + 2] = p.z;
      }
    }
    const idxArr: number[] = [];
    for (let iu = 0; iu < nu; iu++) {
      for (let iv = 0; iv < nv; iv++) {
        const v00 = iu * (nv + 1) + iv;
        const v10 = (iu + 1) * (nv + 1) + iv;
        const v01 = iu * (nv + 1) + (iv + 1);
        const v11 = (iu + 1) * (nv + 1) + (iv + 1);
        idxArr.push(v00, v10, v11, v00, v11, v01);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idxArr);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, polishedChromeMat);
  };
  turntable.add(buildUpperChromeWingBar());

  // Sleek thin chrome bottom & angled-side U-frame enclosing the upper honeycomb grille (`05-TSK-4`)
  const upperGrilleFramePts: THREE.Vector3[] = [];
  const pushUpperFramePt = (side: 1 | -1, xAbs: number, y: number) => {
    const p = findFrontSurfaceAtXY(side, xAbs, y);
    const outDir = new THREE.Vector3(p.x * 0.55, 0.04, 1.0).normalize();
    p.addScaledVector(outDir, 0.012);
    upperGrilleFramePts.push(p);
  };
  // Right angled cheek down from chrome wing tip -> bottom smile -> left angled cheek up to chrome wing tip
  for (let k = 0; k <= 5; k++) {
    const f = k / 5;
    pushUpperFramePt(-1, THREE.MathUtils.lerp(0.405, 0.305, f), THREE.MathUtils.lerp(0.618, 0.520, f));
  }
  for (let k = -8; k <= 8; k++) {
    const u = k / 8;
    const s: 1 | -1 = u >= 0 ? 1 : -1;
    const au = Math.abs(u);
    pushUpperFramePt(s, au * 0.305, 0.498 + au * au * 0.022);
  }
  for (let k = 1; k <= 5; k++) {
    const f = k / 5;
    pushUpperFramePt(1, THREE.MathUtils.lerp(0.305, 0.405, f), THREE.MathUtils.lerp(0.520, 0.618, f));
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(upperGrilleFramePts),
        48,
        0.0065,
        10,
        false
      ),
      polishedChromeMat
    )
  );

  // AUTHENTIC 3D CHROME OPEL BLITZ EMBLEM seated 100% PROUD ON TOP of the broad chrome wing bar!
  const frontBadgeY = 0.588;
  const fBadgeCenter = findFrontSurfaceAtXY(1, 0, frontBadgeY);
  const fBadgeTop = findFrontSurfaceAtXY(1, 0, frontBadgeY + 0.045);
  const fBadgeBot = findFrontSurfaceAtXY(1, 0, frontBadgeY - 0.045);
  const fBadgeUpTan = new THREE.Vector3().subVectors(fBadgeTop, fBadgeBot).normalize();
  const fBadgeNormal = new THREE.Vector3(0, -fBadgeUpTan.z, fBadgeUpTan.y).normalize();
  const fBadgeXAxis = new THREE.Vector3(1, 0, 0);
  const fBadgeYAxis = new THREE.Vector3().crossVectors(fBadgeNormal, fBadgeXAxis).normalize();
  const fBadgeBasis = new THREE.Matrix4().makeBasis(fBadgeXAxis, fBadgeYAxis, fBadgeNormal);

  const frontBlitz = buildOpelBlitzEmblem(
    0.052,
    polishedChromeMat,
    stealthMatteTrim,
    0.028
  );
  frontBlitz.quaternion.setFromRotationMatrix(fBadgeBasis);
  frontBlitz.position.copy(fBadgeCenter).addScaledVector(fBadgeNormal, 0.024);
  turntable.add(frontBlitz);

  // 4B. WIDE MATTE-BLACK HORIZONTAL-SLATTED LOWER FRONT GRILLE (`05-TSK-4`, NO silver chrome ring!)
  turntable.add(
    buildFrontTrapezoidInsert(
      0.395,
      0.525,
      (au) => 0.214 + au * au * 0.024,
      (au) => 0.418 - au * au * 0.012,
      0.006,
      lowerGrilleMat
    )
  );

  // 4C. RECESSED TRIANGULAR CORNER FOG-LAMP HOUSINGS WITH CRYSTAL REFLECTOR LENSES (`05-TSK-4`)
  const buildFrontFogLamp = (side: 1 | -1): THREE.Mesh => {
    const nu = 14;
    const nv = 10;
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    const uvArr = new Float32Array((nu + 1) * (nv + 1) * 2);
    for (let iu = 0; iu <= nu; iu++) {
      const u = iu / nu; // 0 = inner lower corner -> 1 = outer raised corner
      const xAbs = THREE.MathUtils.lerp(0.555, 0.770, u);
      const yBot = THREE.MathUtils.lerp(0.228, 0.258, Math.pow(u, 1.1));
      const yTop = THREE.MathUtils.lerp(0.292, 0.362, Math.pow(u, 0.85));
      for (let iv = 0; iv <= nv; iv++) {
        const v = iv / nv;
        const y = THREE.MathUtils.lerp(yBot, yTop, v);
        const p = findFrontSurfaceAtXY(side, xAbs, y);
        const outDir = new THREE.Vector3(side * 0.65, 0.04, 0.76).normalize();
        const dome = 0.006 + 0.005 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
        p.addScaledVector(outDir, dome);
        const idx = iu * (nv + 1) + iv;
        pos[idx * 3] = p.x;
        pos[idx * 3 + 1] = p.y;
        pos[idx * 3 + 2] = p.z;
        uvArr[idx * 2] = u;
        uvArr[idx * 2 + 1] = v;
      }
    }
    const idxArr: number[] = [];
    for (let iu = 0; iu < nu; iu++) {
      for (let iv = 0; iv < nv; iv++) {
        const v00 = iu * (nv + 1) + iv;
        const v10 = (iu + 1) * (nv + 1) + iv;
        const v01 = iu * (nv + 1) + (iv + 1);
        const v11 = (iu + 1) * (nv + 1) + (iv + 1);
        if (side === 1) {
          idxArr.push(v00, v10, v11, v00, v11, v01);
        } else {
          idxArr.push(v00, v11, v10, v00, v01, v11);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(idxArr);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, fogLampMat);
  };
  turntable.add(buildFrontFogLamp(1));
  turntable.add(buildFrontFogLamp(-1));

  // Subtle matte-black front lower chin air-dam lip hugging the bottom edge of the front bumper
  const chinPts: THREE.Vector3[] = [];
  for (let k = -14; k <= 14; k++) {
    const u = k / 14;
    const s: 1 | -1 = u >= 0 ? 1 : -1;
    const z = THREE.MathUtils.lerp(Z_FRONT, 1.84, Math.pow(Math.abs(u), 1.65));
    const p = evalStationSurface(s, z, 0.015);
    p.y -= 0.008;
    chinPts.push(p);
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(chinPts),
        44,
        0.014,
        8,
        false
      ),
      rearDiffuserMat
    )
  );

  // 4D. FLUSH-ATTACHED CURVED FRONT DUTCH NL LICENSE PLATE ("MAXIMUS")
  //     Mounted cleanly at top of lower grille / bottom of painted bumper bridge (y = 0.368, matching `05-TSK-4`!)
  const frontPlateY = 0.368;
  const fPlateCenter = findFrontSurfaceAtXY(1, 0, frontPlateY);
  const fPlateEdge = findFrontSurfaceAtXY(1, 0.255, frontPlateY);
  const frontCurveDepth = THREE.MathUtils.clamp(
    fPlateCenter.z - fPlateEdge.z,
    0.014,
    0.044
  );
  const frontPlate = buildCurvedPlateUnit(
    0.506,
    0.104,
    frontCurveDepth,
    stealthMatteTrim,
    plateFaceMat,
    0.040
  );
  frontPlate.position.set(0, frontPlateY, fPlateCenter.z + 0.015);
  turntable.add(frontPlate);

  // 4E. AUTHENTIC OPEL ASTRA J SPORTS TOURER REAR BUMPER CHROME STRIP, CORNER REFLECTORS & EXHAUST (`GG JR 607`)
  // Crisp dead-level horizontal chrome trim strip across the upper rear bumper right below the tailgate opening!
  const rearChromePts: THREE.Vector3[] = [];
  for (let k = -16; k <= 16; k++) {
    const u = k / 16;
    const side: 1 | -1 = u >= 0 ? 1 : -1;
    const xAbs = Math.abs(u) * 0.745;
    const p = findRearBumperAtXY(side, xAbs, 0.422);
    const outDir = new THREE.Vector3(p.x * 0.45, 0.02, -1.0).normalize();
    p.addScaledVector(outDir, 0.009);
    rearChromePts.push(p);
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(rearChromePts),
        52,
        0.0075,
        10,
        false
      ),
      polishedChromeMat
    )
  );

  // Slim horizontal ruby-red rear bumper corner reflectors seated cleanly ABOVE the outer ends of the chrome strip (`GG JR 607`)
  for (const side of [1, -1] as const) {
    const reflPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6;
      const xAbs = THREE.MathUtils.lerp(0.555, 0.765, f);
      const y = THREE.MathUtils.lerp(0.448, 0.458, f);
      const p = findRearBumperAtXY(side, xAbs, y);
      const outDir = new THREE.Vector3(p.x * 0.55, 0.02, -1.0).normalize();
      p.addScaledVector(outDir, 0.009);
      reflPts.push(p);
    }
    turntable.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(reflPts),
          18,
          0.0095,
          8,
          false
        ),
        rubyReflectorMat
      )
    );
  }

  // Single oval chrome exhaust tip tucked cleanly beneath the left side of the rear charcoal diffuser
  const exhaustTipGeo = new THREE.CylinderGeometry(0.036, 0.038, 0.14, 24, 1, true);
  exhaustTipGeo.rotateX(Math.PI / 2);
  const exhaustTip = new THREE.Mesh(exhaustTipGeo, polishedChromeMat);
  exhaustTip.scale.set(1.42, 0.80, 1.0);
  exhaustTip.position.set(0.51, 0.212, -2.23);
  turntable.add(exhaustTip);

  // 4F. LOW-PROFILE BRUSHED-SILVER FLUSH INTEGRATED ROOF RAILS & SHARK FIN
  for (const side of [1, -1] as const) {
    const railSamples: Array<[number, number, number]> = [];
    for (let k = 0; k <= 22; k++) {
      const z = THREE.MathUtils.lerp(-1.86, 0.22, k / 22);
      railSamples.push([z, 0.848, 0.009]);
    }
    turntable.add(
      buildSurfaceAccentTube(side, railSamples, 0.011, brushedSilverMat, 44)
    );
  }

  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.12, 0);
  finShape.quadraticCurveTo(0.046, 0.055, 0, 0.058);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.015,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  finGeo.rotateY(-Math.PI / 2);
  const sharkFin = new THREE.Mesh(finGeo, metallicBlackPaint);
  sharkFin.position.set(0.0075, evalYTop(-1.60) - 0.008, -1.60);
  turntable.add(sharkFin);

  // Authentic long opposed Opel Astra J front Aerotwin windshield wipers hugging the curved glass cowl!
  // Each wiper spans ~70cm from its outer A-pillar pivot across and slightly past the windshield centerline.
  const evalWindshieldAtX = (xTarget: number, zTarget: number): THREE.Vector3 => {
    const side: 1 | -1 = xTarget >= 0 ? 1 : -1;
    const xAbs = Math.abs(xTarget);
    // Find exact t in [0.76, 1.0] where |x| matches xAbs (x decreases monotonically as t goes 0.76 -> 1.0)
    let lo = 0.76;
    let hi = 1.0;
    for (let iter = 0; iter < 14; iter++) {
      const mid = 0.5 * (lo + hi);
      if (evalStationSurface(1, zTarget, mid).x > xAbs) lo = mid;
      else hi = mid;
    }
    const p = evalStationSurface(side, zTarget, 0.5 * (lo + hi));
    p.y += 0.008;
    p.z += 0.006;
    return p;
  };

  const frontWiperDefs: Array<{
    xStart: number;
    xEnd: number;
    zStart: number;
    zEnd: number;
  }> = [
    // Driver-side long blade (left A-pillar -> past center onto right half)
    { xStart: 0.62, xEnd: -0.10, zStart: 1.032, zEnd: 0.962 },
    // Passenger-side long blade (right A-pillar -> tucked neatly parallel below driver blade past center)
    { xStart: -0.62, xEnd: 0.06, zStart: 1.044, zEnd: 0.996 },
  ];

  for (const w of frontWiperDefs) {
    const wPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 14; k++) {
      const u = k / 14;
      const x = THREE.MathUtils.lerp(w.xStart, w.xEnd, u);
      const z = THREE.MathUtils.lerp(w.zStart, w.zEnd, Math.pow(u, 0.92));
      wPts.push(evalWindshieldAtX(x, z));
    }
    // Main sleek long flat-blade wiper body
    turntable.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wPts), 24, 0.0065, 8, false),
        stealthMatteTrim
      )
    );
    // Pivot cap anchoring the wiper arm cleanly into the cowl base
    const pivotCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.014, 0.018, 12),
      stealthMatteTrim
    );
    pivotCap.position.copy(wPts[0]);
    pivotCap.position.y -= 0.004;
    turntable.add(pivotCap);
  }

  // =========================================================================
  // 5. FULL CONNECTED 3D OPEL ASTRA J INTERIOR & SCULPTED ENGINE BAY
  // =========================================================================
  buildDetailedAstraInterior(turntable, {
    dashDark: cabinDashMat,
    headliner: headlinerMat,
    leatherDark: seatLeatherMat,
    seatInsert: seatInsertMat,
    carpet: carpetMat,
    brushedSilver: brushedSilverMat,
    chrome: polishedChromeMat,
    screenMat: infoScreenMat,
  });

  // Smooth sculpted engine bay strictly tucked below the sloping hood
  const engineCoverShape = new THREE.Shape();
  engineCoverShape.moveTo(-0.34, -0.25);
  engineCoverShape.quadraticCurveTo(0, -0.31, 0.34, -0.25);
  engineCoverShape.quadraticCurveTo(0.39, 0, 0.31, 0.27);
  engineCoverShape.quadraticCurveTo(0, 0.31, -0.31, 0.27);
  engineCoverShape.quadraticCurveTo(-0.39, 0, -0.34, -0.25);
  const engineCoverGeo = new THREE.ExtrudeGeometry(engineCoverShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.032,
    bevelSegments: 4,
  });
  engineCoverGeo.rotateX(Math.PI / 2);
  const engineCover = new THREE.Mesh(engineCoverGeo, engineDarkMetalMat);
  engineCover.position.set(0, 0.63, 1.54);
  turntable.add(engineCover);

  const engineStrip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.011, 0.34, 4, 8),
    brushedSilverMat
  );
  engineStrip.rotation.z = Math.PI / 2;
  engineStrip.position.set(0, 0.665, 1.54);
  turntable.add(engineStrip);

  for (let i = 0; i < 4; i++) {
    const runner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.25, 12),
      stealthMatteTrim
    );
    runner.rotation.x = Math.PI / 2;
    runner.position.set(-0.18 + i * 0.12, 0.61, 1.82);
    turntable.add(runner);
  }
  const coolantSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.078, 18, 14),
    cabinDashMat
  );
  coolantSphere.position.set(-0.41, 0.58, 1.30);
  turntable.add(coolantSphere);

  // =========================================================================
  // 6. FOUR BRUSHED-SILVER MULTI-SPOKE OPEL ASTRA J ALLOY WHEELS
  // =========================================================================
  const wheelMats = {
    tire: tireMat,
    silverAlloy: brushedSilverMat,
    darkAlloy: darkAlloyMat,
    brakeDisc: brakeDiscMat,
    caliper: silverCaliperMat,
  };
  const wheelPlacements: Array<[number, number, boolean]> = [
    [0.808, WHEEL_FRONT_Z, true],
    [-0.808, WHEEL_FRONT_Z, false],
    [0.808, WHEEL_REAR_Z, true],
    [-0.808, WHEEL_REAR_Z, false],
  ];
  for (const [wx, wz, isLeft] of wheelPlacements) {
    const wheel = buildSilverMultiSpokeWheel(isLeft, wheelMats);
    wheel.position.set(wx, WHEEL_RADIUS, wz);
    turntable.add(wheel);
  }

  // =========================================================================
  // 7. ALL 6 SURFACE-CARVED HINGED PANELS WITH CALM PULSATING RED GLOW
  // =========================================================================
  const defaultGlow = GLOW_COLORS[0];

  const doorMats = {
    body: bodySurfaceMat,
    glass: bodyGlassMat,
    paint: metallicBlackPaint,
    chrome: polishedChromeMat,
    brushedSilver: brushedSilverMat,
    trim: stealthMatteTrim,
    interior: cabinDashMat,
    seatAccent: seatLeatherMat,
  };

  const linksvoor = buildCarvedSideDoor(
    'linksvoor',
    1,
    DOOR_FRONT_Z_MIN,
    DOOR_FRONT_Z_MAX,
    true,
    doorMats,
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );
  const rechtsvoor = buildCarvedSideDoor(
    'rechtsvoor',
    -1,
    DOOR_FRONT_Z_MIN,
    DOOR_FRONT_Z_MAX,
    true,
    doorMats,
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );
  const linksachter = buildCarvedSideDoor(
    'linksachter',
    1,
    DOOR_REAR_Z_MIN,
    DOOR_REAR_Z_MAX,
    false,
    doorMats,
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );
  const rechtsachter = buildCarvedSideDoor(
    'rechtsachter',
    -1,
    DOOR_REAR_Z_MIN,
    DOOR_REAR_Z_MAX,
    false,
    doorMats,
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );

  const motorkap = buildCarvedHood(
    metallicBlackPaint,
    cabinDashMat,
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );

  const achterbak = buildCarvedTailgate(
    {
      tailgateOuter: rearTailgateMat,
      tailgateGlass: rearTailgateGlassMat,
      innerTaillight: innerTaillightMat,
      chrome: polishedChromeMat,
      trim: stealthMatteTrim,
      plateFace: plateFaceMat,
      interior: cabinDashMat,
    },
    defaultGlow.primaryHex,
    defaultGlow.secondaryHex
  );

  turntable.add(
    linksvoor.pivot,
    rechtsvoor.pivot,
    linksachter.pivot,
    rechtsachter.pivot,
    motorkap.pivot,
    achterbak.pivot
  );

  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.25, 5.75),
    shadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.002;
  turntable.add(contactShadow);

  const parts: Record<DoorPartId, AnimatedPartRig> = {
    achterbak,
    motorkap,
    linksvoor,
    rechtsvoor,
    linksachter,
    rechtsachter,
  };

  return {
    root,
    turntable,
    parts,
    contactShadow,
    updateGlowColors(primaryHex: string, secondaryHex: string) {
      const c = new THREE.Color(primaryHex);
      (Object.values(parts) as AnimatedPartRig[]).forEach((part) => {
        part.glow.setColors(primaryHex, secondaryHex);
        part.interiorLight.color.copy(c);
      });
    },
    updatePlateText(text: string) {
      const nextTex = createDutchLicensePlateTexture(text, maxAnisotropy);
      plateFaceMat.map = nextTex;
      plateFaceMat.needsUpdate = true;
      plateTexture.dispose();
      plateTexture = nextTex;
    },
    updateCarColor(paintHex: string) {
      metallicBlackPaint.color.set(paintHex);
      const nextBodyTex = createAstraBodyTexturePack(maxAnisotropy, paintHex);
      bodySurfaceMat.map = nextBodyTex.colorMap;
      bodySurfaceMat.roughnessMap = nextBodyTex.roughnessMap;
      bodySurfaceMat.metalnessMap = nextBodyTex.metalnessMap;
      bodySurfaceMat.alphaMap = nextBodyTex.opaqueAlphaMap;
      bodySurfaceMat.needsUpdate = true;
      bodyGlassMat.alphaMap = nextBodyTex.glassAlphaMap;
      bodyGlassMat.needsUpdate = true;
      bodyTex.dispose();
      bodyTex = nextBodyTex;

      const nextRearTex = createRearTailgateTextures(maxAnisotropy, paintHex);
      rearTailgateMat.map = nextRearTex.colorMap;
      rearTailgateMat.roughnessMap = nextRearTex.roughnessMap;
      rearTailgateMat.metalnessMap = nextRearTex.metalnessMap;
      rearTailgateMat.alphaMap = nextRearTex.opaqueAlphaMap;
      rearTailgateMat.needsUpdate = true;
      rearTailgateGlassMat.alphaMap = nextRearTex.glassAlphaMap;
      rearTailgateGlassMat.needsUpdate = true;
      rearTex.dispose();
      rearTex = nextRearTex;
    },
    dispose() {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      allMaterials.forEach((m) => m.dispose());
      shadowMat.dispose();
      shadowTex.dispose();
      bodyTex.dispose();
      rearTex.dispose();
      outerTaillightTex.dispose();
      innerTaillightTex.dispose();
      headlightTex.dispose();
      grilleTex.dispose();
      lowerGrilleTex.dispose();
      fogLampTex.dispose();
      blackLeatherTex.dispose();
      interiorFabricTex.dispose();
      plateTexture.dispose();
      (Object.values(parts) as AnimatedPartRig[]).forEach((part) => {
        part.glow.dispose();
      });
    },
  };
}
