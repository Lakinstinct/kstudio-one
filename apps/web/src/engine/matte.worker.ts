/// <reference lib="webworker" />
// Runs a matting model with ONNX Runtime Web (wasm). Input: RGBA pixels at model size. Output: float matte 0..1.
import * as ort from 'onnxruntime-web/wasm';
import { MODELS, type ModelSpec } from './models';

const sessions = new Map<string, ort.InferenceSession>();
const CACHE = 'kstudio-models-v1';

async function sha256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function loadBytes(spec: ModelSpec, base: string): Promise<Uint8Array> {
  if (spec.bundled) {
    const res = await fetch(`${base}${spec.url}`);
    if (!res.ok) throw new Error(`Model file missing (${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const cache = await caches.open(CACHE);
  const hit = await cache.match(spec.url);
  if (hit) {
    const buf = await hit.arrayBuffer();
    if ((await sha256(buf)) === spec.sha256) return new Uint8Array(buf);
    await cache.delete(spec.url);
  }
  let res: Response;
  try { res = await fetch(spec.url); } catch { throw new Error('The model could not be downloaded. Check the internet connection. It is only needed the first time.'); }
  if (!res.ok) throw new Error(`The model download failed (${res.status}).`);
  const buf = await res.arrayBuffer();
  if ((await sha256(buf)) !== spec.sha256) throw new Error('The downloaded model did not match its checksum and was discarded.');
  try { await cache.put(spec.url, new Response(buf.slice(0))); } catch { /* storage full: works this session only */ }
  return new Uint8Array(buf);
}

async function getSession(spec: ModelSpec, base: string) {
  const have = sessions.get(spec.id);
  if (have) return have;
  ort.env.wasm.wasmPaths = `${base}ort/`;
  ort.env.wasm.numThreads = 1; // no cross-origin isolation needed on a plain static host
  const bytes = await loadBytes(spec, base);
  let s: ort.InferenceSession;
  try { s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }); }
  catch (e) { throw new Error(`This model cannot run in this browser engine (${e instanceof Error ? e.message.slice(0, 120) : 'load error'}).`); }
  sessions.clear(); // keep one large model in memory at a time
  sessions.set(spec.id, s);
  return s;
}

self.onmessage = async (e: MessageEvent<{ id: number; model: string; base: string; rgba: Uint8ClampedArray; w: number; h: number }>) => {
  const { id, base, rgba, w, h } = e.data;
  try {
    const spec = MODELS[e.data.model];
    if (!spec) throw new Error('Unknown model.');
    const s = await getSession(spec, base);
    const plane = w * h;
    const data = new Float32Array(3 * plane);
    let mx = 1e-6;
    if (spec.scale === 'max') for (let i = 0; i < plane * 4; i++) if (i % 4 < 3 && rgba[i]! > mx) mx = rgba[i]!;
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < plane; i++) {
        const v = rgba[i * 4 + c]!;
        let x = spec.scale === 'max' ? v / mx : spec.scale === '255' ? v / 255 : (v - 127.5) / 127.5;
        if (spec.mean && spec.std) x = (x - spec.mean[c]!) / spec.std[c]!;
        data[c * plane + i] = x;
      }
    }
    const out = await s.run({ [s.inputNames[0]!]: new ort.Tensor('float32', data, [1, 3, h, w]) });
    const raw = out[s.outputNames[spec.outIndex]!]!.data as ArrayLike<number>;
    const m = new Float32Array(plane);
    if (spec.post === 'raw') for (let i = 0; i < plane; i++) m[i] = raw[i]!;
    else if (spec.post === 'sigmoid') for (let i = 0; i < plane; i++) m[i] = 1 / (1 + Math.exp(-raw[i]!));
    else {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < plane; i++) { const v = raw[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      const r = hi - lo + 1e-9;
      for (let i = 0; i < plane; i++) m[i] = (raw[i]! - lo) / r;
    }
    (self as DedicatedWorkerGlobalScope).postMessage({ id, matte: m, w, h }, [m.buffer]);
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
