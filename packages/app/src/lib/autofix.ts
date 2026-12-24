import { ctx2d, makeCanvas, type Src } from './draw';
import type { Face } from './face';

/** Rotate about the image centre by -deg so a tilted eye line becomes level. Corners are filled with the edge colour. */
export function levelImage(src: Src, deg: number, fill: string): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  const g = ctx2d(c);
  g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((-deg * Math.PI) / 180);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

export function edgeColour(src: Src): string {
  const c = makeCanvas(8, 8); const g = ctx2d(c); g.drawImage(src, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < 64; i++) { const x = i % 8, y = (i / 8) | 0; if (x === 0 || y === 0 || x === 7) { r += d[i * 4]!; gg += d[i * 4 + 1]!; b += d[i * 4 + 2]!; n++; } }
  return `rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(b / n)})`;
}

export interface ColourInfo { gain: [number, number, number]; lo: number; hi: number; meanBefore: number; meanAfter: number }

/** Exposure: stretch face-area luminance towards a mean of 0.55 and clip 0.5% per end. White balance: gray-world gains on the border (background) pixels, clamped 0.8..1.25. */
export function colourCorrect(src: Src, face: Face | null): { canvas: HTMLCanvasElement; info: ColourInfo } {
  const W = src.width, H = src.height;
  const c = makeCanvas(W, H); const g = ctx2d(c); g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, W, H); const d = img.data;
  // white balance from the outer 8% border (usually background), else whole image
  let sr = 0, sg = 0, sb = 0, n = 0;
  const bx = Math.max(1, Math.round(W * 0.08)), by = Math.max(1, Math.round(H * 0.08));
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) {
    if (x < bx || x >= W - bx || y < by || y >= H - by) { const i = (y * W + x) * 4; sr += d[i]!; sg += d[i + 1]!; sb += d[i + 2]!; n++; }
  }
  const mean = (sr + sg + sb) / (3 * Math.max(1, n));
  const clampG = (v: number) => Math.min(1.25, Math.max(0.8, v));
  const gain: [number, number, number] = n ? [clampG(mean / (sr / n || 1)), clampG(mean / (sg / n || 1)), clampG(mean / (sb / n || 1))] : [1, 1, 1];
  // luminance histogram of the face area (or the centre half) after the gains
  const box = face
    ? { x0: Math.max(0, Math.min(face.leftEye[0], face.rightEye[0]) - (face.rightEye[0] - face.leftEye[0]) * 0.5), x1: Math.min(W, face.rightEye[0] + (face.rightEye[0] - face.leftEye[0]) * 0.5), y0: Math.max(0, face.foreheadTop[1]), y1: Math.min(H, face.chin[1]) }
    : { x0: W * 0.25, x1: W * 0.75, y0: H * 0.2, y1: H * 0.8 };
  const hist = new Uint32Array(256); let cnt = 0, lsum = 0;
  for (let y = Math.floor(box.y0); y < box.y1; y += 2) for (let x = Math.floor(box.x0); x < box.x1; x += 2) {
    const i = (y * W + x) * 4;
    const l = Math.min(255, Math.round(0.2126 * d[i]! * gain[0] + 0.7152 * d[i + 1]! * gain[1] + 0.0722 * d[i + 2]! * gain[2]));
    hist[l]!++; cnt++; lsum += l;
  }
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]!; if (acc >= cnt * 0.005) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]!; if (acc >= cnt * 0.005) { hi = i; break; } }
  if (hi - lo < 40) { lo = 0; hi = 255; }
  const meanBefore = cnt ? lsum / cnt / 255 : 0.5;
  // gamma so the stretched face mean lands near 0.55 (limited so it never blows out)
  const stretched = Math.min(1, Math.max(0.02, (meanBefore * 255 - lo) / (hi - lo)));
  const gamma = Math.min(1.8, Math.max(0.6, Math.log(0.55) / Math.log(stretched)));
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(Math.min(1, Math.max(0, (i - lo) / (hi - lo))), gamma);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[Math.min(255, Math.round(d[i]! * gain[0]))]!; d[i + 1] = lut[Math.min(255, Math.round(d[i + 1]! * gain[1]))]!; d[i + 2] = lut[Math.min(255, Math.round(d[i + 2]! * gain[2]))]!;
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, info: { gain, lo, hi, meanBefore, meanAfter: Math.pow(stretched, gamma) } };
}

/** Head-top, chin and eye placement for a size template. Crown is estimated from the forehead landmark because hair is not detected. */
export function faceWindow(face: Face, box: { w: number; h: number }, img: { w: number; h: number }, headRatio = 0.74, topMargin = 0.1) {
  const [cx0, cy0] = face.chin; const [fx, fy] = face.foreheadTop;
  const chinToTop = Math.hypot(fx - cx0, fy - cy0);
  const head = chinToTop * 1.3; // chin to crown, estimate
  const sh = head / headRatio;
  const sw = sh * (box.w / box.h);
  const midX = (face.leftEye[0] + face.rightEye[0] + cx0 + fx) / 4;
  const crownY = cy0 - head;
  const sy = crownY - topMargin * sh;
  const sx = midX - sw / 2;
  return { sx, sy, sw, sh, head, headPct: head / sh };
}
