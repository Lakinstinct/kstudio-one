import type { Src } from './draw';

export interface Face {
  /** pixel coordinates in the image given to detect() */
  leftEye: [number, number];
  rightEye: [number, number];
  chin: [number, number];
  foreheadTop: [number, number];
  /** roll in degrees: positive = the right-hand eye (image right) sits lower */
  rollDeg: number;
  faces: number;
}

type Landmarker = { detect(img: HTMLCanvasElement | ImageBitmap): { faceLandmarks: { x: number; y: number }[][] }; };
let lm: Promise<Landmarker> | null = null;

/** MediaPipe Face Landmarker (Apache-2.0), run in wasm. Files live in the site under mediapipe/, so it works offline. */
function getLandmarker(): Promise<Landmarker> {
  lm ??= (async () => {
    const base = new URL('mediapipe/', document.baseURI).href;
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(`${base}wasm`);
    return (await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 3,
    })) as unknown as Landmarker;
  })().catch((e) => { lm = null; throw e; });
  return lm;
}

/** Returns the largest face, or null when none is found. Never throws: a failed detector means "no face". */
export async function detectFace(src: Src): Promise<Face | null> {
  try {
    const t0 = performance.now();
    const d = await getLandmarker();
    const t1 = performance.now();
    const res = d.detect(src as HTMLCanvasElement);
    (window as unknown as { __faceMs?: number[] }).__faceMs = [...((window as unknown as { __faceMs?: number[] }).__faceMs ?? []), Math.round(t1 - t0), Math.round(performance.now() - t1)];
    if (!res.faceLandmarks.length) return null;
    const W = src.width, H = src.height;
    let best = res.faceLandmarks[0]!, bestH = 0;
    for (const f of res.faceLandmarks) { const h = Math.abs(f[152]!.y - f[10]!.y); if (h > bestH) { bestH = h; best = f; } }
    const pt = (i: number): [number, number] => [best[i]!.x * W, best[i]!.y * H];
    let a = pt(468), b = pt(473); // iris centres
    if (!best[468] || !best[473]) { a = pt(33); b = pt(263); }
    const [leftEye, rightEye] = a[0] <= b[0] ? [a, b] : [b, a];
    const rollDeg = (Math.atan2(rightEye[1] - leftEye[1], rightEye[0] - leftEye[0]) * 180) / Math.PI;
    return { leftEye, rightEye, chin: pt(152), foreheadTop: pt(10), rollDeg, faces: res.faceLandmarks.length };
  } catch {
    return null;
  }
}
