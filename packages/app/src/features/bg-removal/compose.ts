import { decodeImage } from '../../lib/decode';
import { canvasBlob, ctx2d, makeCanvas } from '../../lib/draw';
import { canvasToBlob, withImage } from '../../lib/files';
import type { EditSettings } from './types';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Bounding box of pixels that are not (almost) transparent. Detected on a downscaled copy. */
function alphaBounds(img: HTMLImageElement): Box | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const s = Math.min(1, 512 / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * s));
  const sh = Math.max(1, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);
  let minX = sw, minY = sh, maxX = -1, maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if ((data[(y * sw + x) * 4 + 3] ?? 0) > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const x = Math.max(0, Math.floor(minX / s));
  const y = Math.max(0, Math.floor(minY / s));
  return { x, y, w: Math.min(w - x, Math.ceil((maxX + 1) / s) - x), h: Math.min(h - y, Math.ceil((maxY + 1) / s) - y) };
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cw: number, ch: number): void {
  const k = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
}

export interface ComposeInput {
  /** PNG with alpha from removeBackground(). */
  cutout: Blob;
  /** The original, used by the Blur background. */
  original: Blob;
  edit: EditSettings;
}

/**
 * Builds the exported file from the cutout and the user's edit settings.
 * Implemented: background (none/colour/gradient/blur), padding, auto-crop, feather, PNG/WebP.
 * TODO(matte): `fringe` needs the real alpha matte from the model (erode the mask by N px).
 * TODO(formats): TIFF export (Rust `image` crate on desktop).
 */
export async function composeExport({ cutout, original, edit }: ComposeInput): Promise<Blob> {
  return withImage(cutout, async (cut) => {
    const box: Box = (edit.autoCrop ? alphaBounds(cut) : null) ?? { x: 0, y: 0, w: cut.naturalWidth, h: cut.naturalHeight };
    const pad = Math.round((Math.max(box.w, box.h) * edit.padding) / 100);
    const cw = box.w + pad * 2;
    const ch = box.h + pad * 2;

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');

    if (edit.bgMode === 'color') {
      ctx.fillStyle = edit.bgColor;
      ctx.fillRect(0, 0, cw, ch);
    } else if (edit.bgMode === 'gradient') {
      const g = ctx.createLinearGradient(0, 0, cw * 0.4, ch);
      g.addColorStop(0, '#FFE3C2');
      g.addColorStop(1, '#F4A6A0');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    } else if (edit.bgMode === 'blur') {
      const bmp = await decodeImage(original);
      const tc = makeCanvas(bmp.width, bmp.height);
      ctx2d(tc).drawImage(bmp, 0, 0);
      await withImage(await canvasBlob(tc), (orig) => {
        ctx.save();
        ctx.filter = 'blur(16px)'; // ignored by browsers without canvas filters; background is then sharp
        drawCover(ctx, orig, cw, ch);
        ctx.restore();
      });
    }

    ctx.save();
    if (edit.feather > 0) ctx.filter = `blur(${edit.feather * 0.12}px)`;
    ctx.drawImage(cut, box.x, box.y, box.w, box.h, pad, pad, box.w, box.h);
    ctx.restore();

    return canvasToBlob(canvas, edit.format === 'webp' ? 'image/webp' : 'image/png', 0.95);
  });
}
