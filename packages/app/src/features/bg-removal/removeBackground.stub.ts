import type { RemoveBackgroundOptions } from '../../platform/types';
import { canvasToBlob, delay, withImage } from '../../lib/files';

/* ============================================================================================
 * STUB: REPLACE WITH THE REAL MODEL CALL.
 *
 * Contract (do not change; both platform adapters and the UI depend on it):
 *   input  : the original File (JPG, PNG, WebP, TIFF, HEIC; up to 50 MB)
 *   output : a PNG Blob with an alpha channel, same pixel size as the input
 *   abort  : reject with DOMException('AbortError') when options.signal aborts
 *
 * Planned implementations:
 *   web     : run the model in a Web Worker (ONNX Runtime Web, WebGPU when available)
 *   desktop : invoke a Rust command, e.g. `invoke('remove_background', { path })` from
 *             '@tauri-apps/api/core', running the model natively
 *
 * What this stub does: waits ~0.6–1 s, then keeps an elliptical region and makes the rest
 * transparent, so the compare slider, backgrounds and exports can be exercised end to end.
 * ============================================================================================ */
export async function removeBackgroundStub(file: File, options: RemoveBackgroundOptions = {}): Promise<Blob> {
  await delay(600 + Math.random() * 400, options.signal);
  return withImage(file, async (img) => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    const cx = w / 2;
    const cy = h * 0.58;
    const r = Math.min(w, h) * 0.5;
    const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
    g.addColorStop(0, '#000');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return canvasToBlob(canvas, 'image/png');
  });
}
