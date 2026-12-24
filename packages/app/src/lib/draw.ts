export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export const ctx2d = (c: HTMLCanvasElement): Ctx => {
  const x = c.getContext('2d');
  if (!x) throw new Error('Canvas is not available.');
  x.imageSmoothingQuality = 'high';
  return x;
};
export type Src = ImageBitmap | HTMLCanvasElement;
export const srcSize = (s: Src) => ({ w: s.width, h: s.height });

/** Draws src to cover the box (crop to fill). zoom >= 1 and pan in -1..1 move the crop window. */
export function drawCover(c: Ctx, s: Src, x: number, y: number, w: number, h: number, zoom = 1, panX = 0, panY = 0): void {
  const k = Math.max(w / s.width, h / s.height) * zoom;
  const sw = w / k;
  const sh = h / k;
  const sx = (s.width - sw) / 2 + (panX * (s.width - sw)) / 2;
  const sy = (s.height - sh) / 2 + (panY * (s.height - sh)) / 2;
  c.drawImage(s, Math.max(0, Math.min(s.width - sw, sx)), Math.max(0, Math.min(s.height - sh, sy)), sw, sh, x, y, w, h);
}

export function roundRectPath(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

export function canvasBlob(c: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The image could not be encoded.'))), type, 1));
}

/** Wraps text to maxWidth; returns lines. */
export function wrapText(c: Ctx, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (c.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

export const FONT = '"Inter Variable", Inter, "Noto Sans Tamil", "Noto Sans Devanagari", system-ui, sans-serif';

/** Zoom/pan that makes drawCover show source window (sx, sy, sw) for a box of aspect boxW:boxH. */
export function windowToZoomPan(S: { w: number; h: number }, box: { w: number; h: number }, win: { sx: number; sy: number; sw: number }) {
  const k0 = Math.max(box.w / S.w, box.h / S.h);
  const baseSw = box.w / k0;
  const zoom = Math.min(4, Math.max(1, baseSw / win.sw));
  const sw = baseSw / zoom;
  const sh = sw * (box.h / box.w);
  const px = S.w - sw > 0 ? (2 * win.sx - (S.w - sw)) / (S.w - sw) : 0;
  const py = S.h - sh > 0 ? (2 * win.sy - (S.h - sh)) / (S.h - sh) : 0;
  return { zoom, panX: Math.max(-1, Math.min(1, px)), panY: Math.max(-1, Math.min(1, py)) };
}

/** Bounding box and top-centre of pixels with alpha > 128. */
export function alphaBounds(src: Src): { x0: number; y0: number; x1: number; y1: number; cx: number } | null {
  const c = makeCanvas(src.width, src.height);
  const g = ctx2d(c);
  g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if ((d[(y * c.width + x) * 4 + 3] ?? 0) > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return null;
  let sum = 0, n = 0;
  const yEnd = y0 + Math.round((y1 - y0) * 0.3);
  for (let y = y0; y < yEnd; y++) for (let x = x0; x <= x1; x++) if ((d[(y * c.width + x) * 4 + 3] ?? 0) > 128) { sum += x; n++; }
  return { x0, y0, x1, y1, cx: n ? sum / n : (x0 + x1) / 2 };
}
