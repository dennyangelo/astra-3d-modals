import * as THREE from 'three';
import {
  DOOR_FRONT_Z_MAX,
  DOOR_FRONT_Z_MIN,
  DOOR_REAR_Z_MAX,
  DOOR_REAR_Z_MIN,
  Z_FRONT,
  Z_REAR,
} from './astraSurface';

export interface BodyTexturePack {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  /** Opaque body paint/pillars/chrome = white (255), transparent glass cutouts = black (0) */
  opaqueAlphaMap: THREE.CanvasTexture;
  /** Window glass panes = white (255), opaque body paint = black (0) */
  glassAlphaMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates crisp 2048×1024 PBR maps PLUS razor-sharp Bézier window cutout masks:
 *  - Windshield extends cleanly past t = 1.0 (off-canvas top) so ZERO center line appears inside the glass!
 *  - Solid A-pillar band cleanly separates windshield (t >= 0.805) from side DLO / doors (t <= 0.775)
 *    so doors NEVER develop holes!
 */
export function createAstraBodyTexturePack(
  maxAnisotropy = 8,
  paintHex = '#0d1016'
): BodyTexturePack {
  const W = 2048;
  const H = 1024;

  const zToX = (z: number) => ((z - Z_REAR) / (Z_FRONT - Z_REAR)) * W;
  const tToY = (t: number) => (1 - t) * H;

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

  // 1. Base glossy metallic automotive paint (defaults to sapphire black #0d1016, supports any custom car color!)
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

  // Subtle matte lower rocker sill (t < 0.08)
  cCtx.fillStyle = '#090b0f';
  cCtx.fillRect(0, tToY(0.08), W, H - tToY(0.08));
  rCtx.fillStyle = 'rgb(148, 148, 148)';
  rCtx.fillRect(0, tToY(0.08), W, H - tToY(0.08));
  mCtx.fillStyle = 'rgb(28, 28, 28)';
  mCtx.fillRect(0, tToY(0.08), W, H - tToY(0.08));

  // Helper to punch a razor-clean Bézier window opening in the opaque body shell
  // while placing the matching translucent glass pane in glassAlphaMap
  const cutWindowOpening = (
    pathFn: (ctx: CanvasRenderingContext2D) => void,
    fritWidth = 10
  ) => {
    cCtx.save();
    pathFn(cCtx);
    cCtx.lineJoin = 'round';
    cCtx.lineCap = 'round';
    cCtx.strokeStyle = '#05070a';
    cCtx.lineWidth = fritWidth * 2;
    cCtx.stroke();
    cCtx.restore();

    rCtx.save();
    pathFn(rCtx);
    rCtx.lineJoin = 'round';
    rCtx.lineCap = 'round';
    rCtx.strokeStyle = 'rgb(140, 140, 140)';
    rCtx.lineWidth = fritWidth * 2;
    rCtx.stroke();
    rCtx.restore();

    oaCtx.save();
    pathFn(oaCtx);
    oaCtx.fillStyle = '#000000';
    oaCtx.fill();
    oaCtx.strokeStyle = '#ffffff';
    oaCtx.lineWidth = Math.max(4, fritWidth * 0.85);
    oaCtx.lineJoin = 'round';
    oaCtx.stroke();
    oaCtx.restore();

    gaCtx.save();
    pathFn(gaCtx);
    gaCtx.fillStyle = '#ffffff';
    gaCtx.fill();
    gaCtx.restore();
  };

  // 2. CURVED WINDSHIELD OPENING (strictly above A-pillar t >= 0.805 AND extending to t = 1.08
  //    off-canvas top so ZERO vertical seam line ever renders down the middle of the windshield!)
  cutWindowOpening((ctx) => {
    ctx.beginPath();
    ctx.moveTo(zToX(0.28), tToY(1.08));
    ctx.lineTo(zToX(1.03), tToY(1.08));
    ctx.lineTo(zToX(1.01), tToY(0.808));
    ctx.bezierCurveTo(
      zToX(0.76),
      tToY(0.808),
      zToX(0.48),
      tToY(0.818),
      zToX(0.26),
      tToY(0.835)
    );
    ctx.closePath();
  }, 10);

  // 3. COMPLETE CURVED SIDE DAYLIGHT OPENING (DLO) — strictly below t = 0.772 so A-pillar
  //    and upper door frames stay 100% solid with ZERO holes!
  const dloOuterPath = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(zToX(1.00), tToY(0.515));
    ctx.bezierCurveTo(
      zToX(0.76),
      tToY(0.665),
      zToX(0.42),
      tToY(0.768),
      zToX(0.0),
      tToY(0.772)
    );
    ctx.bezierCurveTo(
      zToX(-0.62),
      tToY(0.772),
      zToX(-1.30),
      tToY(0.755),
      zToX(-1.72),
      tToY(0.715)
    );
    ctx.quadraticCurveTo(
      zToX(-1.89),
      tToY(0.648),
      zToX(-1.78),
      tToY(0.582)
    );
    ctx.bezierCurveTo(
      zToX(-1.26),
      tToY(0.552),
      zToX(-0.2),
      tToY(0.525),
      zToX(1.00),
      tToY(0.515)
    );
    ctx.closePath();
  };

  cutWindowOpening(dloOuterPath, 6);

  // Restore solid opaque gloss-black vertical pillars (A-quarter post, B-pillar, C-pillar)
  const restoreOpaquePillar = (zLeft: number, zRight: number, tiltTop = 0) => {
    const drawP = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      ctx.moveTo(zToX(zLeft), tToY(0.51));
      ctx.lineTo(zToX(zRight), tToY(0.51));
      ctx.lineTo(zToX(zRight + tiltTop), tToY(0.785));
      ctx.lineTo(zToX(zLeft + tiltTop), tToY(0.785));
      ctx.closePath();
    };
    cCtx.save();
    dloOuterPath(cCtx);
    cCtx.clip();
    drawP(cCtx);
    cCtx.fillStyle = '#07090d';
    cCtx.fill();
    cCtx.restore();

    rCtx.save();
    dloOuterPath(rCtx);
    rCtx.clip();
    drawP(rCtx);
    rCtx.fillStyle = 'rgb(20, 20, 20)';
    rCtx.fill();
    rCtx.restore();

    oaCtx.save();
    dloOuterPath(oaCtx);
    oaCtx.clip();
    drawP(oaCtx);
    oaCtx.fillStyle = '#ffffff';
    oaCtx.fill();
    oaCtx.restore();

    gaCtx.save();
    dloOuterPath(gaCtx);
    gaCtx.clip();
    drawP(gaCtx);
    gaCtx.fillStyle = '#000000';
    gaCtx.fill();
    gaCtx.restore();
  };

  // Quarter-window A-post aligned right along front door leading edge
  restoreOpaquePillar(0.855, 0.895, -0.04);
  // B-pillar centered cleanly between front & rear doors
  restoreOpaquePillar(DOOR_REAR_Z_MAX - 0.015, DOOR_FRONT_Z_MIN + 0.035, 0.0);
  // C-pillar cleanly framing rear door trailing edge
  restoreOpaquePillar(-0.965, DOOR_REAR_Z_MIN + 0.025, 0.025);

  // Polished mirror-chrome DLO window surround trim (opaque solid metallic chrome!)
  cCtx.save();
  dloOuterPath(cCtx);
  cCtx.lineJoin = 'round';
  cCtx.lineCap = 'round';
  cCtx.strokeStyle = '#e4ebf4';
  cCtx.lineWidth = 10;
  cCtx.stroke();
  cCtx.restore();

  rCtx.save();
  dloOuterPath(rCtx);
  rCtx.lineJoin = 'round';
  rCtx.lineCap = 'round';
  rCtx.strokeStyle = 'rgb(18, 18, 18)';
  rCtx.lineWidth = 10;
  rCtx.stroke();
  rCtx.restore();

  mCtx.save();
  dloOuterPath(mCtx);
  mCtx.lineJoin = 'round';
  mCtx.lineCap = 'round';
  mCtx.strokeStyle = 'rgb(250, 250, 250)';
  mCtx.lineWidth = 10;
  mCtx.stroke();
  mCtx.restore();

  oaCtx.save();
  dloOuterPath(oaCtx);
  oaCtx.lineJoin = 'round';
  oaCtx.lineCap = 'round';
  oaCtx.strokeStyle = '#ffffff';
  oaCtx.lineWidth = 13;
  oaCtx.stroke();
  oaCtx.restore();

  // 4. FRONT GRILLES & HEADLIGHTS are rendered as exact symmetric 3D sculpted inserts
  //    so the painted bumper stays 100% crisp and never shows half-clipped UV grille bands!

  // 6. PANEL SHUTLINES, FUEL FILLER DOOR & SILVER SIDE REPEATER
  cCtx.strokeStyle = '#040507';
  cCtx.lineWidth = 3;
  for (const seamZ of [
    DOOR_FRONT_Z_MAX,
    DOOR_FRONT_Z_MIN,
    DOOR_REAR_Z_MAX,
    DOOR_REAR_Z_MIN,
  ]) {
    cCtx.beginPath();
    cCtx.moveTo(zToX(seamZ), tToY(0.05));
    cCtx.lineTo(zToX(seamZ), tToY(0.51));
    cCtx.stroke();
  }
  cCtx.beginPath();
  cCtx.arc(zToX(-1.66), tToY(0.38), 21, 0, Math.PI * 2);
  cCtx.stroke();

  cCtx.fillStyle = '#dce4ee';
  cCtx.beginPath();
  cCtx.ellipse(zToX(1.02), tToY(0.335), 14, 6, -0.08, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.strokeStyle = '#1b2029';
  cCtx.lineWidth = 2;
  cCtx.stroke();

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
