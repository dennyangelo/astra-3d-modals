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
  dispose: () => void;
}

const DOOR_T_MIN = 0.06;
const DOOR_T_MAX = 0.785; // Cleanly below windshield (t >= 0.808) so doors NEVER develop holes!
const T_ARCH_BLEND = 0.56;
const HOOD_T_MIN = 0.64;
const TAILGATE_UPPER_T_MIN = 0.78;
const TAILGATE_LOWER_T_MIN = 0.32;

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
  backingMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  // Subtle dark recessed circular backing so the chrome Blitz reads sharply on any angle
  const backDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.94, radius * 0.96, 0.004, 36),
    backingMat
  );
  backDisc.rotation.x = Math.PI / 2;
  backDisc.position.z = -0.002;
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
 * Builds a gently curved 3D Dutch NL License Plate & black surround holder
 * so left/right edges hug the curved front bumper & curved rear tailgate with ZERO clipping!
 */
function buildCurvedPlateUnit(
  width: number,
  height: number,
  curveDepth: number,
  holderMat: THREE.Material,
  plateFaceMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const segs = 16;

  // Curved black surround backing plate (extruded depth via subdivided box curved along X)
  const holderGeo = new THREE.BoxGeometry(width + 0.022, height + 0.016, 0.016, segs, 1, 1);
  const hPos = holderGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    const x = hPos.getX(i);
    const u = x / ((width + 0.022) * 0.5);
    const zCurved = hPos.getZ(i) - curveDepth * u * u;
    hPos.setZ(i, zCurved);
  }
  holderGeo.computeVertexNormals();
  group.add(new THREE.Mesh(holderGeo, holderMat));

  // Curved front yellow NL plate face sitting 1.5mm proud of holder front face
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
function createRearTailgateTextures(maxAnisotropy = 8): BodyTexturePack {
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

  cCtx.fillStyle = '#0d1016';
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

  // 1. Wide rounded-trapezoid Opel Astra J Sports Tourer rear window cutout
  const glassPath = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(W * 0.14, vToY(0.55));
    ctx.quadraticCurveTo(W * 0.5, vToY(0.505), W * 0.86, vToY(0.55));
    ctx.quadraticCurveTo(W * 0.90, vToY(0.75), W * 0.80, vToY(0.905));
    ctx.quadraticCurveTo(W * 0.5, vToY(0.94), W * 0.20, vToY(0.905));
    ctx.quadraticCurveTo(W * 0.10, vToY(0.75), W * 0.14, vToY(0.55));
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

  // 3. Softly curved license plate recess pocket shading
  cCtx.fillStyle = '#07090d';
  cCtx.beginPath();
  cCtx.moveTo(W * 0.24, vToY(0.32));
  cCtx.lineTo(W * 0.76, vToY(0.32));
  cCtx.lineTo(W * 0.72, vToY(0.11));
  cCtx.lineTo(W * 0.28, vToY(0.11));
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
 * Generates an authentic glossy ruby-red & frosted-clear Opel Astra J Sports Tourer
 * taillight lens texture matching the real rear photo 1:1:
 *  - Inner tailgate half: deep glowing ruby red with crisp frosted silver-pink reverse window in lower-inner zone
 *  - Outer wraparound half: luminous faceted ruby-red jewel optics with subtle lower indicator band
 */
function createAstraTaillightTexture(
  isInnerHalf: boolean,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Rich luminous Opel ruby-red base gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#850914');
  bg.addColorStop(0.22, '#d81322');
  bg.addColorStop(0.55, '#eb1d2d');
  bg.addColorStop(0.84, '#a60d19');
  bg.addColorStop(1, '#58060d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle internal faceted automotive jewel lens optics
  ctx.strokeStyle = 'rgba(255, 175, 178, 0.24)';
  ctx.lineWidth = 3;
  for (let y = 32; y < H - 24; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  if (isInnerHalf) {
    // Inner tailgate lens (u=0 inner nose -> u=1 tailgate seam; v=0 bottom -> v=1 top)
    // Crisp bright frosted-pink/clear reverse-light insert along the lower-inner portion!
    const revGrad = ctx.createLinearGradient(W * 0.14, H * 0.44, W * 0.76, H * 0.90);
    revGrad.addColorStop(0, '#f0d8dc');
    revGrad.addColorStop(0.45, '#e8b6be');
    revGrad.addColorStop(0.85, '#d67885');
    revGrad.addColorStop(1, '#b53140');
    ctx.fillStyle = revGrad;
    ctx.beginPath();
    ctx.moveTo(W * 0.14, H * 0.88);
    ctx.lineTo(W * 0.20, H * 0.48);
    ctx.quadraticCurveTo(W * 0.50, H * 0.44, W * 0.78, H * 0.52);
    ctx.lineTo(W * 0.74, H * 0.88);
    ctx.closePath();
    ctx.fill();

    // Glowing upper ruby-red reflector sweep above reverse window
    const topGlow = ctx.createLinearGradient(0, H * 0.12, W, H * 0.46);
    topGlow.addColorStop(0, '#e81f30');
    topGlow.addColorStop(0.6, '#ff3545');
    topGlow.addColorStop(1, '#cf1120');
    ctx.fillStyle = topGlow;
    ctx.beginPath();
    ctx.moveTo(W * 0.04, H * 0.46);
    ctx.quadraticCurveTo(W * 0.48, H * 0.18, W * 0.98, H * 0.12);
    ctx.lineTo(W * 0.98, H * 0.44);
    ctx.quadraticCurveTo(W * 0.52, H * 0.40, W * 0.04, H * 0.46);
    ctx.closePath();
    ctx.fill();
  } else {
    // Outer quarter-panel wraparound lens (u=0 tailgate seam -> u=1 swept-up forward tip)
    // Bright jewel-faceted upper/outer ruby-red wing sweep
    const wingGlow = ctx.createLinearGradient(0, H * 0.14, W * 0.92, H * 0.52);
    wingGlow.addColorStop(0, '#ff3040');
    wingGlow.addColorStop(0.45, '#ea1a2a');
    wingGlow.addColorStop(1, '#b30d1a');
    ctx.fillStyle = wingGlow;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.16);
    ctx.quadraticCurveTo(W * 0.48, H * 0.18, W * 0.94, H * 0.46);
    ctx.quadraticCurveTo(W * 0.55, H * 0.62, 0, H * 0.54);
    ctx.closePath();
    ctx.fill();

    // Subtle glossy translucent-pink turn-signal bar in lower-outer belly
    const sigGrad = ctx.createLinearGradient(W * 0.06, H * 0.58, W * 0.62, H * 0.84);
    sigGrad.addColorStop(0, 'rgba(245, 195, 200, 0.45)');
    sigGrad.addColorStop(0.55, 'rgba(255, 220, 225, 0.58)');
    sigGrad.addColorStop(1, 'rgba(220, 90, 100, 0.22)');
    ctx.fillStyle = sigGrad;
    ctx.beginPath();
    ctx.moveTo(W * 0.04, H * 0.82);
    ctx.quadraticCurveTo(W * 0.34, H * 0.86, W * 0.62, H * 0.68);
    ctx.quadraticCurveTo(W * 0.34, H * 0.58, W * 0.04, H * 0.60);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp dark molded lens perimeter gasket
  ctx.strokeStyle = '#180305';
  ctx.lineWidth = 9;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Finds the exact surface point on `evalStationSurface(side, z, t)` at fixed `z`
 * whose world height equals `yTarget` (via 14-step binary search on `t`).
 */
function findSurfaceAtZY(
  side: 1 | -1,
  z: number,
  yTarget: number
): THREE.Vector3 {
  let lo = 0.20;
  let hi = 1.0;
  for (let iter = 0; iter < 14; iter++) {
    const mid = 0.5 * (lo + hi);
    if (evalStationSurface(1, z, mid).y < yTarget) lo = mid;
    else hi = mid;
  }
  return evalStationSurface(side, z, 0.5 * (lo + hi));
}

/**
 * Finds the exact surface point on the curved rear tailgate (`z in [Z_REAR, zSeam]`)
 * matching target world horizontal offset `xAbs` and exact world height `yTarget`!
 */
function findTailgateSurfaceAtXY(
  side: 1 | -1,
  xAbsTarget: number,
  yTarget: number,
  zSeamMax: number
): THREE.Vector3 {
  // 1. Find smallest z where the roof/tailgate spine reaches height yTarget
  let zLo = Z_REAR;
  let zHi = zSeamMax;
  for (let iter = 0; iter < 12; iter++) {
    const zMid = 0.5 * (zLo + zHi);
    if (evalYTop(zMid) < yTarget) zLo = zMid;
    else zHi = zMid;
  }
  const zMinForY = zHi;

  // 2. Binary search z in [zMinForY, zSeamMax] so horizontal width x equals xAbsTarget
  let lo = zMinForY;
  let hi = zSeamMax;
  for (let iter = 0; iter < 14; iter++) {
    const zMid = 0.5 * (lo + hi);
    const pt = findSurfaceAtZY(1, zMid, yTarget);
    if (pt.x < xAbsTarget) lo = zMid;
    else hi = zMid;
  }
  return findSurfaceAtZY(side, 0.5 * (lo + hi), yTarget);
}

// Shared exact seam heights at TAILGATE_LOWER_SEAM_Z (-2.18) so inner & outer halves align to 0.1mm!
const TAILLIGHT_SEAM_Y_BOT = 0.714;
const TAILLIGHT_SEAM_Y_TOP = 0.858;

/**
 * Builds the exact sculpted 3D OUTER Opel Astra J Sports Tourer wraparound taillight
 * matching the real rear photo 1:1:
 *  - Meets the inner tailgate half cleanly at `y = 0.714..0.858` on the tailgate seam
 *  - Curves slightly downward into a plump rounded lower corner belly (`y = 0.694`)
 *    while the top rises gently to `y = 0.892` right beneath the rear glass corner
 *  - Sweeps decisively UPWARD & forward along the rear fender into a sharp pointed blade tip!
 */
function buildOuterAstraTaillight(
  side: 1 | -1,
  material: THREE.Material
): THREE.Mesh {
  const nu = 24;
  const nv = 14;
  const zStart = TAILGATE_LOWER_SEAM_Z + 0.004; // Razor-crisp 4mm shutline split
  const zEnd = -1.84;

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    const z = THREE.MathUtils.lerp(zStart, zEnd, u);

    // Exact outer Astra J Sports Tourer upper & lower silhouette curves in world Y!
    // Top edge: 0.858 at seam -> soft rounded corner peak 0.892 at u=0.30 -> 0.864 at sharp tip
    const yTop =
      TAILLIGHT_SEAM_Y_TOP +
      0.036 * Math.sin(Math.pow(u, 0.72) * Math.PI * 0.92) +
      0.006 * u;
    // Bottom edge: 0.714 at seam -> gentle dip to 0.692 at corner belly (u=0.22) -> sweeps sharply UP to 0.852!
    const dip = -0.028 * Math.sin(Math.min(1, u / 0.45) * Math.PI);
    const sweepUp = 0.138 * Math.pow(u, 2.05);
    const yBot = TAILLIGHT_SEAM_Y_BOT + dip + sweepUp;

    const tipPinch = 1 - 0.76 * Math.pow(u, 4.2);
    const yCenter = 0.5 * (yTop + yBot);
    const yHalf = 0.5 * Math.max(0.010, yTop - yBot) * tipPinch;

    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const y = yCenter + (v * 2 - 1) * yHalf;

      const p = findSurfaceAtZY(side, z, y);

      const edgeU = Math.sin(Math.min(1, u * 1.04 + 0.12) * Math.PI * 0.90);
      const edgeV = Math.sin(v * Math.PI);
      const bubble = 0.006 + 0.018 * Math.pow(edgeU * edgeV, 0.68);

      const outDir = new THREE.Vector3(
        side * THREE.MathUtils.lerp(0.60, 1.0, u),
        (v - 0.45) * 0.16,
        -THREE.MathUtils.lerp(0.80, 0.14, u)
      ).normalize();
      p.addScaledVector(outDir, bubble);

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
 * Builds the exact sculpted 3D INNER Opel Astra J Sports Tourer tailgate taillight wing
 * matching the real rear photo 1:1:
 *  - Dead-level crisp horizontal bottom edge (`y = 0.718..0.714`) sitting cleanly ABOVE the license plate!
 *  - Softly rounded inner nose right above the license plate corner (`|x| = 0.275`)
 *  - Top edge sweeps smoothly UPWARD outward (`y = 0.785 -> 0.858`) to meet the outer fender lens!
 */
function buildInnerAstraTaillight(
  side: 1 | -1,
  pivotPos: THREE.Vector3,
  material: THREE.Material
): THREE.Mesh {
  const nu = 18;
  const nv = 14;
  const zSeamInner = TAILGATE_LOWER_SEAM_Z - 0.002;
  const xInnerStart = 0.275; // Aligns cleanly just above the outer edges of the license plate!

  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;

    // Exact horizontal bottom edge level above license plate, rising upper fin outward to seam!
    const yBotFull = THREE.MathUtils.lerp(0.718, TAILLIGHT_SEAM_Y_BOT, u);
    const yTopFull = THREE.MathUtils.lerp(0.785, TAILLIGHT_SEAM_Y_TOP, Math.pow(u, 0.82));

    // Authentic rounded inner nose (sharper lower-inner corner, gracefully curved upper-inner nose!)
    const noseCurve = Math.pow(Math.sin(Math.min(1, u / 0.22) * Math.PI * 0.5), 0.55);
    const yBot = yBotFull + (1 - noseCurve) * 0.012;
    const yTop = yBot + Math.max(0.012, (yTopFull - yBotFull) * (0.28 + 0.72 * noseCurve));

    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const y = THREE.MathUtils.lerp(yBot, yTop, v);

      // Find exact seam width xSeam(y) at this height so inner half meets seam flush at u = 1!
      const seamPt = findSurfaceAtZY(1, zSeamInner, y);
      const xTarget = THREE.MathUtils.lerp(xInnerStart, seamPt.x, u);

      const p = findTailgateSurfaceAtXY(side, xTarget, y, zSeamInner);
      const edgeU = Math.sin(Math.min(1, u * 0.92 + 0.08) * Math.PI * 0.88);
      const edgeV = Math.sin(v * Math.PI);
      const dome = 0.007 + 0.015 * Math.pow(edgeU * edgeV, 0.65);

      const outDir = new THREE.Vector3(
        side * THREE.MathUtils.lerp(0.24, 0.58, u),
        (v - 0.45) * 0.14,
        -THREE.MathUtils.lerp(0.96, 0.80, u)
      ).normalize();
      p.addScaledVector(outDir, dome).sub(pivotPos);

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
  innerGeo.setIndex(inIdx);
  innerGeo.computeVertexNormals();
  pivot.add(new THREE.Mesh(innerGeo, materials.interior));
  pivot.add(
    buildDoorJambEdges(outerPts, innerPts, nz, jBeltMax, side, materials.paint)
  );

  // Interior door armrest pad, brushed-silver blade & speaker grille
  const doorLen = zMax - zMin;
  const midAnchor = evalStationSurface(side, 0.5 * (zMin + zMax), 0.30).sub(
    pivot.position
  );
  const armrest = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028, doorLen * 0.52, 6, 12),
    materials.seatAccent
  );
  armrest.rotation.x = Math.PI / 2;
  armrest.position.set(midAnchor.x - side * 0.052, midAnchor.y - 0.02, midAnchor.z);
  pivot.add(armrest);

  const silverDoorBlade = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.009, doorLen * 0.6, 4, 8),
    materials.brushedSilver
  );
  silverDoorBlade.rotation.x = Math.PI / 2;
  silverDoorBlade.position.set(
    midAnchor.x - side * 0.046,
    midAnchor.y + 0.085,
    midAnchor.z
  );
  pivot.add(silverDoorBlade);

  const speakerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.006, 8, 24),
    materials.brushedSilver
  );
  speakerRing.rotation.y = Math.PI / 2;
  speakerRing.position.set(
    midAnchor.x - side * 0.046,
    midAnchor.y - 0.14,
    midAnchor.z + doorLen * 0.22
  );
  pivot.add(speakerRing);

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

  // AUTHENTIC 3D CHROME OPEL BLITZ EMBLEM seated flush on the curved tailgate center!
  const rearBadgeWorld = evalStationSurface(1, -2.302, 1.0);
  const rearBadgeLocal = rearBadgeWorld.clone().sub(pivot.position);
  const rearBlitz = buildOpelBlitzEmblem(0.052, materials.chrome, materials.trim);
  rearBlitz.rotation.y = Math.PI;
  rearBlitz.rotation.x = -0.36; // Tilt smoothly to match tailgate rake
  rearBlitz.position.set(0, rearBadgeLocal.y + 0.008, rearBadgeLocal.z - 0.016);
  pivot.add(rearBlitz);

  // Rear wiper blade resting horizontally on the LEFT side right below rear window!
  const wiperWorld = evalStationSurface(1, -2.248, 1.0);
  const wiperLocal = wiperWorld.clone().sub(pivot.position);
  const wiper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0075, 0.27, 4, 8),
    materials.trim
  );
  wiper.rotation.z = Math.PI / 2 - 0.04;
  wiper.position.set(0.18, wiperLocal.y + 0.005, wiperLocal.z - 0.022);
  pivot.add(wiper);

  // ZERO-CLIPPING CURVED REAR DUTCH NL LICENSE PLATE ("MAXIMUS") right below Opel Blitz!
  // Sample exact max rearward surface Z across the plate zone so ZERO polygon can ever clip it!
  const plateTopWorld = evalStationSurface(1, -2.332, 1.0);
  const plateMidWorld = evalStationSurface(1, Z_REAR, 0.85);
  const plateBotWorld = evalStationSurface(1, Z_REAR, 0.56);
  const rearPlateZWorld = Math.min(plateTopWorld.z, plateMidWorld.z, plateBotWorld.z) - 0.020;
  const rearPlateYWorld = 0.628;

  const rearPlateUnit = buildCurvedPlateUnit(
    0.506,
    0.106,
    0.028,
    materials.trim,
    materials.plateFace
  );
  rearPlateUnit.rotation.y = Math.PI;
  rearPlateUnit.rotation.x = -0.14; // Hugs tailgate slope cleanly top-to-bottom
  rearPlateUnit.position.set(
    0,
    rearPlateYWorld - pivot.position.y,
    rearPlateZWorld - pivot.position.z
  );
  pivot.add(rearPlateUnit);

  // Slim dark gas struts inside tailgate frame
  for (const s of [1, -1]) {
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.42, 10),
      materials.trim
    );
    strut.position.set(s * 0.45, -0.28, 0.05);
    strut.rotation.x = 0.34;
    pivot.add(strut);
  }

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

  // 1. SEALED FULL-LENGTH CABIN FLOOR, FRONT FIREWALL & KICK PANELS (zero front gaps!)
  const cabinFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.04, 2.22),
    mats.carpet
  );
  cabinFloor.position.set(0, 0.23, -0.04); // Extends cleanly from z = -1.15 all the way to firewall z = 1.07!
  cabin.add(cabinFloor);

  // Solid front firewall bulkhead sealing engine bay & front wheel wells completely
  const firewall = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.64, 0.06),
    mats.dashDark
  );
  firewall.position.set(0, 0.54, 1.03);
  cabin.add(firewall);

  // Front side footwell kick panels closing left & right corners under the dash
  for (const side of [1, -1]) {
    const kickPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.56, 0.44),
      mats.dashDark
    );
    kickPanel.position.set(side * 0.74, 0.51, 0.84);
    cabin.add(kickPanel);
  }

  // 2. SURFACE-CONFORMED FULL-WIDTH UPPER DASHBOARD DECK & COWL (connects seamlessly to windshield!)
  const dashNu = 24;
  const dashNz = 10;
  const dashPos = new Float32Array((dashNu + 1) * (dashNz + 1) * 3);
  for (let iz = 0; iz <= dashNz; iz++) {
    const vz = iz / dashNz;
    const z = THREE.MathUtils.lerp(0.55, 1.05, vz);
    const halfW = evalHalfWidth(z) * 0.84;
    const yBase = THREE.MathUtils.lerp(0.815, 0.842, vz);
    for (let iu = 0; iu <= dashNu; iu++) {
      const u = (iu / dashNu) * 2 - 1;
      const x = u * halfW;
      // Gentle wraparound curve matching Astra J upper dash + subtle forward cowl arch
      const zCurve = z - 0.055 * (1 - vz) * (1 - u * u);
      const yCurve = yBase - 0.025 * u * u + 0.012 * Math.sin(vz * Math.PI);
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

  // Full-width sculpted lower dashboard fascia connecting cleanly side-to-side into the A-pillars!
  const dashFascia = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.28, 0.34),
    mats.dashDark
  );
  dashFascia.position.set(0, 0.67, 0.76);
  cabin.add(dashFascia);

  // Smooth rounded leading-edge dashboard bolster lip
  const dashLip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.085, 1.34, 10, 18),
    mats.dashDark
  );
  dashLip.rotation.z = Math.PI / 2;
  dashLip.position.set(0, 0.74, 0.60);
  cabin.add(dashLip);

  // Subtle brushed-silver horizontal Opel dash accent bar spanning full dash width
  const dashSilverBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.01, 1.32, 4, 10),
    mats.brushedSilver
  );
  dashSilverBar.rotation.z = Math.PI / 2;
  dashSilverBar.position.set(0, 0.72, 0.545);
  cabin.add(dashSilverBar);

  // Sculpted inner A-pillar trim posts connecting dashboard smoothly up to roof headliner!
  for (const side of [1, -1] as const) {
    const aBot = evalStationSurface(side, 0.96, 0.79);
    const aMid = evalStationSurface(side, 0.60, 0.80);
    const aTop = evalStationSurface(side, 0.25, 0.82);
    const aPts = [aBot, aMid, aTop].map(
      (p) => new THREE.Vector3(p.x * 0.94, p.y - 0.025, p.z)
    );
    cabin.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(aPts), 16, 0.028, 8, false),
        mats.headliner
      )
    );
  }

  // Contoured dark headliner ceiling tucked 2.5cm inside the rounded roof!
  const hlNu = 16;
  const hlNz = 14;
  const hlPos = new Float32Array((hlNu + 1) * (hlNz + 1) * 3);
  for (let iz = 0; iz <= hlNz; iz++) {
    const z = THREE.MathUtils.lerp(-1.90, 0.24, iz / hlNz);
    for (let iu = 0; iu <= hlNu; iu++) {
      const sParam = (iu / hlNu) * 2 - 1;
      const side: 1 | -1 = sParam >= 0 ? 1 : -1;
      const t = THREE.MathUtils.lerp(1.0, 0.81, Math.abs(sParam));
      const p = evalStationSurface(side, z, t);
      const idx = iz * (hlNu + 1) + iu;
      hlPos[idx * 3] = p.x * 0.94;
      hlPos[idx * 3 + 1] = p.y - 0.026;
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
    new THREE.CapsuleGeometry(0.11, 1.58, 8, 16),
    mats.dashDark
  );
  centerTunnel.rotation.x = Math.PI / 2;
  centerTunnel.position.set(0, 0.34, 0.06);
  cabin.add(centerTunnel);

  const centerArmrest = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.085, 0.32, 8, 14),
    mats.leatherDark
  );
  centerArmrest.rotation.x = Math.PI / 2;
  centerArmrest.scale.set(1.25, 0.65, 1.0);
  centerArmrest.position.set(0, 0.55, -0.04);
  cabin.add(centerArmrest);

  // Iconic Astra J twin hooded gauge tubes (driver side x = +0.34)
  for (const gx of [0.275, 0.405]) {
    const hoodTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.056, 0.11, 20, 1, true),
      mats.dashDark
    );
    hoodTube.rotation.x = Math.PI / 2;
    hoodTube.position.set(gx, 0.835, 0.60);
    cabin.add(hoodTube);

    const dialRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.0055, 8, 24),
      mats.chrome
    );
    dialRing.position.set(gx, 0.835, 0.55);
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
        new THREE.CylinderGeometry(0.007, 0.007, 0.10, 8),
        mats.chrome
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

  // 6. Full Sports Tourer Estate Cargo Bay
  const cargoFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.04, 1.06),
    mats.carpet
  );
  cargoFloor.position.set(0, 0.48, -1.53);
  cabin.add(cargoFloor);

  const tonneauBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 1.16, 14),
    mats.dashDark
  );
  tonneauBar.rotation.z = Math.PI / 2;
  tonneauBar.position.set(0, 0.83, -1.08);
  cabin.add(tonneauBar);

  const sillScuffPlate = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.016, 0.075),
    mats.brushedSilver
  );
  sillScuffPlate.position.set(0, 0.505, -2.01);
  cabin.add(sillScuffPlate);

  for (const side of [1, -1]) {
    const sideTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.34, 0.98),
      mats.dashDark
    );
    sideTrim.position.set(side * 0.61, 0.64, -1.50);
    cabin.add(sideTrim);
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
  const width = 0.228;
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

  const caliper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028, 0.062, 6, 12),
    materials.caliper
  );
  caliper.position.set(sign * (width * 0.16), 0.04, -0.14);
  wheel.add(caliper);

  return wheel;
}

function buildTaperedUnderbodyFloor(material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  const samples = 32;
  for (let i = 0; i <= samples; i++) {
    const z = THREE.MathUtils.lerp(-2.1, 2.1, i / samples);
    const w = evalHalfWidth(z) * 0.64;
    if (i === 0) shape.moveTo(w, z);
    else shape.lineTo(w, z);
  }
  for (let i = samples; i >= 0; i--) {
    const z = THREE.MathUtils.lerp(-2.1, 2.1, i / samples);
    const w = -evalHalfWidth(z) * 0.64;
    shape.lineTo(w, z);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.19;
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
  initialPlateText = 'MAXIMUS'
): AstraStationRig {
  const root = new THREE.Group();
  const turntable = new THREE.Group();
  root.add(turntable);

  const bodyTex = createAstraBodyTexturePack(maxAnisotropy);
  const rearTex = createRearTailgateTextures(maxAnisotropy);
  const outerTaillightTex = createAstraTaillightTexture(false, maxAnisotropy);
  const innerTaillightTex = createAstraTaillightTexture(true, maxAnisotropy);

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
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
  });

  const innerTaillightMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: innerTaillightTex,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
  });

  const metallicBlackPaint = new THREE.MeshPhysicalMaterial({
    color: 0x0d1016,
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

  const cabinDashMat = new THREE.MeshStandardMaterial({
    color: 0x1c2029,
    metalness: 0.08,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });

  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    metalness: 0.03,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });

  const seatLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x242934,
    metalness: 0.1,
    roughness: 0.62,
  });

  const seatInsertMat = new THREE.MeshStandardMaterial({
    color: 0x333a47,
    metalness: 0.05,
    roughness: 0.86,
  });

  const carpetMat = new THREE.MeshStandardMaterial({
    color: 0x14171f,
    metalness: 0.02,
    roughness: 0.95,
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
  addT(HOOD_T_MIN, TAILGATE_UPPER_T_MIN, 10);
  addT(TAILGATE_UPPER_T_MIN, DOOR_T_MAX, 2);
  addT(DOOR_T_MAX, 1.0, 14);
  const tValues = Array.from(tSet).sort((a, b) => a - b);

  turntable.add(
    buildUnifiedSmoothBody(zValues, tValues, bodySurfaceMat, bodyGlassMat)
  );

  // =========================================================================
  // 2. VERTICALLY SLIM 3D OUTER OPEL ASTRA J WRAPAROUND TAILLIGHTS
  // =========================================================================
  turntable.add(buildOuterAstraTaillight(1, outerTaillightMat));
  turntable.add(buildOuterAstraTaillight(-1, outerTaillightMat));

  // =========================================================================
  // 3. EXACT CONFORMAL 3D FENDER ARCH LIPS & SEALED WHEELHOUSE DRUMS
  // =========================================================================
  for (const side of [1, -1] as const) {
    for (const wz of [WHEEL_FRONT_Z, WHEEL_REAR_Z]) {
      // Sample lip directly along the EXACT conformal arch boundary evalStationSurface(side, z, evalWheelArchFloorT(z))!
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
        new THREE.TubeGeometry(lipCurve, 48, 0.014, 12, false),
        metallicBlackPaint
      );
      lipMesh.castShadow = true;
      turntable.add(lipMesh);

      const linerGeo = new THREE.CylinderGeometry(
        WHEEL_ARCH_R + 0.004,
        WHEEL_ARCH_R + 0.004,
        0.34,
        44,
        1,
        true,
        0,
        Math.PI
      );
      linerGeo.rotateZ(Math.PI / 2);
      linerGeo.rotateX(-Math.PI / 2);
      const liner = new THREE.Mesh(linerGeo, wheelhouseMat);
      liner.position.set(side * 0.72, WHEEL_RADIUS, wz);
      turntable.add(liner);

      const backDiscGeo = new THREE.CircleGeometry(WHEEL_ARCH_R + 0.004, 36);
      backDiscGeo.rotateY(side === 1 ? Math.PI / 2 : -Math.PI / 2);
      const backDisc = new THREE.Mesh(backDiscGeo, wheelhouseMat);
      backDisc.position.set(side * 0.56, WHEEL_RADIUS, wz);
      turntable.add(backDisc);
    }
  }

  turntable.add(buildTaperedUnderbodyFloor(wheelhouseMat));

  // =========================================================================
  // 4. SURFACE-CONFORMED SMILING FRONT CHROME FASCIA & REAR CHROME ACCENTS
  // =========================================================================
  const evalFrontPoint = (u: number, t: number, zOff = 0.008): THREE.Vector3 => {
    const side: 1 | -1 = u >= 0 ? 1 : -1;
    const z = THREE.MathUtils.lerp(Z_FRONT, 2.02, Math.pow(Math.abs(u), 1.65));
    const p = evalStationSurface(side, z, t);
    p.z += zOff;
    return p;
  };

  // 4A. Smiling Upper Chrome Opel Grille Wing Bar & Authentic 3D Opel Blitz Emblem
  const wingPts: THREE.Vector3[] = [];
  for (let k = -10; k <= 10; k++) {
    const u = k / 10;
    const t = 0.49 + u * u * 0.04;
    wingPts.push(evalFrontPoint(u * 0.62, t, 0.012));
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(wingPts),
        36,
        0.013,
        12,
        false
      ),
      polishedChromeMat
    )
  );

  const upperGrilleLipPts: THREE.Vector3[] = [];
  for (let k = -8; k <= 8; k++) {
    const u = k / 8;
    const t = 0.39 + u * u * 0.08;
    upperGrilleLipPts.push(evalFrontPoint(u * 0.55, t, 0.01));
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(upperGrilleLipPts),
        28,
        0.0065,
        8,
        false
      ),
      polishedChromeMat
    )
  );

  // AUTHENTIC 3D CHROME OPEL BLITZ EMBLEM flush on the front grille wing!
  const frontBadgePt = evalFrontPoint(0, 0.48, 0.02);
  const frontBlitz = buildOpelBlitzEmblem(0.052, polishedChromeMat, stealthMatteTrim);
  frontBlitz.position.copy(frontBadgePt);
  frontBlitz.rotation.x = -0.14; // Tilted slightly upward to match front nose slope
  turntable.add(frontBlitz);

  // 4B. Wide Smiling Lower Front Grille Chrome U-Surround
  const lowerLipPts: THREE.Vector3[] = [];
  for (let k = -12; k <= 12; k++) {
    const u = k / 12;
    const t = 0.07 + Math.pow(Math.abs(u), 2.1) * 0.23;
    lowerLipPts.push(evalFrontPoint(u * 0.88, t, 0.01));
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(lowerLipPts),
        40,
        0.0085,
        10,
        false
      ),
      polishedChromeMat
    )
  );

  // 4C. Chrome Boomerang Fog-Light Accents sweeping around outer lower cheeks
  for (const side of [1, -1] as const) {
    const fogPts = [
      evalStationSurface(side, 2.08, 0.12),
      evalStationSurface(side, 1.98, 0.15),
      evalStationSurface(side, 1.88, 0.22),
      evalStationSurface(side, 1.82, 0.30),
    ].map((p) => {
      p.x += side * 0.008;
      p.z += 0.008;
      return p;
    });
    turntable.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(fogPts),
          28,
          0.009,
          10,
          false
        ),
        polishedChromeMat
      )
    );
  }

  // 4D. ZERO-CLIPPING CURVED FRONT DUTCH NL LICENSE PLATE ("MAXIMUS")
  const frontPlateAnchor = evalFrontPoint(0, 0.27, 0.022);
  const frontPlate = buildCurvedPlateUnit(
    0.506,
    0.106,
    0.042,
    stealthMatteTrim,
    plateFaceMat
  );
  frontPlate.position.copy(frontPlateAnchor);
  turntable.add(frontPlate);

  // 4E. FULL-WIDTH SWEEPING REAR BUMPER CHROME STRIP + DUAL REFLECTORS + LEFT EXHAUST
  const rearChromePts: THREE.Vector3[] = [];
  for (let k = -12; k <= 12; k++) {
    const u = k / 12;
    const side: 1 | -1 = u >= 0 ? 1 : -1;
    const z = THREE.MathUtils.lerp(Z_REAR, -1.96, Math.pow(Math.abs(u), 1.7));
    const t = 0.19 + Math.pow(Math.abs(u), 2.4) * 0.05;
    const p = evalStationSurface(side, z, t);
    p.z -= 0.01;
    p.x += side * Math.abs(u) * 0.006;
    rearChromePts.push(p);
  }
  turntable.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(rearChromePts),
        44,
        0.0095,
        10,
        false
      ),
      polishedChromeMat
    )
  );

  for (const side of [1, -1] as const) {
    const reflPts = [-2.18, -2.09, -2.0].map((z) => {
      const p = evalStationSurface(side, z, 0.265);
      p.z -= 0.01;
      p.x += side * 0.008;
      return p;
    });
    turntable.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(reflPts),
          16,
          0.011,
          8,
          false
        ),
        rubyReflectorMat
      )
    );
  }

  const exhaustTipGeo = new THREE.CylinderGeometry(0.036, 0.038, 0.14, 24, 1, true);
  exhaustTipGeo.rotateX(Math.PI / 2);
  const exhaustTip = new THREE.Mesh(exhaustTipGeo, polishedChromeMat);
  exhaustTip.scale.set(1.45, 0.82, 1.0);
  exhaustTip.position.set(0.45, 0.205, -2.20);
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

  for (const wx of [0.22, -0.25]) {
    const wiper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.007, 0.44, 4, 8),
      stealthMatteTrim
    );
    wiper.rotation.z = Math.PI / 2 + 0.08;
    wiper.position.set(wx, 0.875, 1.02);
    turntable.add(wiper);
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
    [0.818, WHEEL_FRONT_Z, true],
    [-0.818, WHEEL_FRONT_Z, false],
    [0.818, WHEEL_REAR_Z, true],
    [-0.818, WHEEL_REAR_Z, false],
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
      plateTexture.dispose();
      (Object.values(parts) as AnimatedPartRig[]).forEach((part) => {
        part.glow.dispose();
      });
    },
  };
}
