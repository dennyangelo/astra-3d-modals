import JSZip from 'jszip';
import { CarIconItem, ExportOptions } from '../data/icons';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Kon afbeelding niet laden: ${src}`));
    img.src = src;
  });
}

/**
 * Renders a transparent PNG Blob with exact requested dimensions, padding,
 * and optional drop shadow / rim glow baked cleanly into the alpha channel.
 */
export async function renderIconPngBlob(
  icon: CarIconItem,
  options: ExportOptions
): Promise<Blob> {
  const img = await loadImage(icon.src);
  const { size, paddingPct, effect } = options;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D-context niet beschikbaar');
  }

  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const padPx = Math.round((size * paddingPct) / 100);
  const drawSize = Math.max(16, size - padPx * 2);

  if (effect === 'shadow') {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
    ctx.shadowBlur = Math.round(size * 0.045);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(size * 0.03);
    ctx.drawImage(img, padPx, padPx, drawSize, drawSize);
    ctx.restore();
  } else if (effect === 'rim-silver') {
    ctx.save();
    ctx.shadowColor = 'rgba(226, 232, 240, 0.52)';
    ctx.shadowBlur = Math.round(size * 0.035);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(img, padPx, padPx, drawSize, drawSize);
    ctx.restore();
  } else if (effect === 'rim-amber') {
    ctx.save();
    ctx.shadowColor = 'rgba(245, 158, 11, 0.56)';
    ctx.shadowBlur = Math.round(size * 0.04);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(img, padPx, padPx, drawSize, drawSize);
    ctx.restore();
  } else {
    ctx.drawImage(img, padPx, padPx, drawSize, drawSize);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG-export mislukt'));
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadSingleIcon(
  icon: CarIconItem,
  options: ExportOptions
): Promise<void> {
  const blob = await renderIconPngBlob(icon, options);
  const sizeSuffix = options.size === 1024 ? '' : `-${options.size}px`;
  const finalName = icon.fileName.replace('.png', `${sizeSuffix}.png`);
  triggerBlobDownload(blob, finalName);
}

export async function downloadAllIconsZip(
  icons: CarIconItem[],
  options: ExportOptions
): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder(`astra-j-icons-${options.size}px`);
  if (!folder) {
    throw new Error('Kon ZIP-map niet aanmaken');
  }

  for (const icon of icons) {
    const blob = await renderIconPngBlob(icon, options);
    folder.file(icon.fileName, blob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `astra-j-3d-icons-${options.size}px.zip`);
}

export async function copyIconPngToClipboard(
  icon: CarIconItem,
  options: ExportOptions
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const blob = await renderIconPngBlob(icon, options);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}
