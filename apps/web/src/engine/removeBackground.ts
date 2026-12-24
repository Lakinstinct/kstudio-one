import { decodeImage, type RemoveBackgroundOptions } from '@kstudio/app';
import { MODELS } from './models';

const SETTINGS_KEY = 'kstudio-pro.settings.v1';
/** The model picker in the UI saves its choice in settings; read at call time because the platform contract has no model option. */
function chosenModel(): string {
  try {
    const id = (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { bgModel?: string }).bgModel;
    return id && MODELS[id] ? id : 'u2net_human';
  } catch { return 'u2net_human'; }
}

const REF = 512;
let worker: Worker | null = null;
let seq = 0;

function getWorker(): Worker {
  worker ??= new Worker(new URL('./matte.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

const abortError = () => new DOMException('Aborted', 'AbortError');

function runMatte(model: string, rgba: Uint8ClampedArray, w: number, h: number, signal?: AbortSignal): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const wk = getWorker();
    const id = ++seq;
    const onAbort = () => {
      wk.removeEventListener('message', onMsg);
      worker?.terminate(); // a running inference cannot be cancelled otherwise; next run starts a fresh worker
      worker = null;
      reject(abortError());
    };
    const onMsg = (ev: MessageEvent) => {
      if (ev.data.id !== id) return;
      wk.removeEventListener('message', onMsg);
      signal?.removeEventListener('abort', onAbort);
      ev.data.error ? reject(new Error(ev.data.error)) : resolve(ev.data.matte as Float32Array);
    };
    wk.addEventListener('message', onMsg);
    signal?.addEventListener('abort', onAbort, { once: true });
    wk.postMessage({ id, model, base: new URL(import.meta.env.BASE_URL, document.baseURI).href, rgba, w, h }, [rgba.buffer]);
  });
}

/** Contract: File in, PNG with alpha out, same pixel size as the input. */
export async function removeBackgroundMODNet(file: File, options: RemoveBackgroundOptions = {}): Promise<Blob> {
  const bmp = await decodeImage(file).catch(() => {
    throw new Error('This format cannot be decoded in the browser. Use JPG, PNG or WebP.');
  });
  const W = bmp.width;
  const H = bmp.height;
  // Model size: shorter side ~512, both sides multiples of 32.
  const model = chosenModel();
  const fixed = MODELS[model]!.size;
  const scale = REF / Math.min(W, H);
  const mw = fixed === 'flex' ? Math.max(32, Math.round((W * scale) / 32) * 32) : fixed;
  const mh = fixed === 'flex' ? Math.max(32, Math.round((H * scale) / 32) * 32) : fixed;
  const small = new OffscreenCanvas(mw, mh);
  const sctx = small.getContext('2d')!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(bmp, 0, 0, mw, mh);
  const rgba = sctx.getImageData(0, 0, mw, mh).data;
  const matte = await runMatte(model, rgba, mw, mh, options.signal);

  // Matte → grayscale canvas at model size, then smooth upscale to full size and use it as alpha.
  const mc = new OffscreenCanvas(mw, mh);
  const mctx = mc.getContext('2d')!;
  const mimg = mctx.createImageData(mw, mh);
  for (let i = 0; i < mw * mh; i++) {
    const v = Math.max(0, Math.min(1, matte[i]!)) * 255;
    mimg.data[i * 4] = mimg.data[i * 4 + 1] = mimg.data[i * 4 + 2] = v;
    mimg.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(mimg, 0, 0);
  const big = new OffscreenCanvas(W, H);
  const bctx = big.getContext('2d')!;
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(mc, 0, 0, W, H);
  const alpha = bctx.getImageData(0, 0, W, H);
  bctx.clearRect(0, 0, W, H);
  bctx.drawImage(bmp, 0, 0);
  const px = bctx.getImageData(0, 0, W, H);
  for (let i = 0; i < W * H; i++) px.data[i * 4 + 3] = alpha.data[i * 4]!;
  bctx.putImageData(px, 0, 0);
  bmp.close();
  return big.convertToBlob({ type: 'image/png' });
}
