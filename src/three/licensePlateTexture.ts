import * as THREE from 'three';

/**
 * Generates a high-resolution, physically crisp Dutch (NL) EU license plate texture.
 * Standard Dutch plate dimensions: 520mm × 110mm (~4.727 : 1 aspect ratio).
 */
export function createDutchLicensePlateTexture(
  plateText = 'MAXIMUS',
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const width = 1040;
  const height = 220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. Official Dutch reflective chrome-yellow base with subtle metallic sheen
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#FAD018');
    bgGrad.addColorStop(0.5, '#F3BE08');
    bgGrad.addColorStop(1, '#E2AA04');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Subtle retro-reflective micro-grain
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = 0; y < height; y += 6) {
      ctx.fillRect(0, y, width, 2);
    }

    // 3. Official EU blue left strip (#003399)
    const euWidth = 114;
    const euGrad = ctx.createLinearGradient(0, 0, 0, height);
    euGrad.addColorStop(0, '#0E42A8');
    euGrad.addColorStop(1, '#082E7A');
    ctx.fillStyle = euGrad;
    ctx.fillRect(0, 0, euWidth, height);

    // 4. 12-star EU ring
    const starCenterX = euWidth / 2;
    const starCenterY = 66;
    const ringRadius = 31;
    ctx.fillStyle = '#FFCC00';
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const sx = starCenterX + Math.cos(angle) * ringRadius;
      const sy = starCenterY + Math.sin(angle) * ringRadius;
      drawStar(ctx, sx, sy, 5, 5.2, 2.3);
    }

    // 5. Crisp white "NL" country code
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 54px "Outfit", "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NL', euWidth / 2, 162);

    // 6. Raised black perimeter rim
    ctx.strokeStyle = '#111318';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    // Subtle inner highlight bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, width - 24, height - 24);

    // 7. Embossed Dutch license plate text (MAXIMUS)
    const cleanText = (plateText.trim() || 'MAXIMUS').toUpperCase().slice(0, 10);
    const textAreaCenterX = euWidth + (width - euWidth) / 2;
    const textCenterY = height / 2 + 5;

    // Auto-scale font cleanly so MAXIMUS fills the yellow field boldly like a real NL plate
    let fontSize = 136;
    ctx.font = `700 ${fontSize}px "Outfit", "Arial Black", "Helvetica Neue", sans-serif`;
    const maxAllowedW = width - euWidth - 64;
    const measured = ctx.measureText(cleanText).width;
    if (measured > maxAllowedW) {
      fontSize = Math.floor(fontSize * (maxAllowedW / measured));
      ctx.font = `700 ${fontSize}px "Outfit", "Arial Black", "Helvetica Neue", sans-serif`;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Emboss bottom shadow
    ctx.fillStyle = 'rgba(255, 240, 150, 0.55)';
    ctx.fillText(cleanText, textAreaCenterX + 2, textCenterY + 3);

    // Primary stamped glossy black characters
    ctx.fillStyle = '#0D1014';
    ctx.fillText(cleanText, textAreaCenterX, textCenterY);

    // Subtle top edge specular on embossed letters
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeText(cleanText, textAreaCenterX - 0.5, textCenterY - 0.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerRadius);
  ctx.closePath();
  ctx.fill();
}

/**
 * Generates a soft radial ground contact shadow texture (zero external image files).
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.52)');
    grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.16)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
