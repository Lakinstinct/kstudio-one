"""Reference implementation of the KStudio One restoration pipeline.

This mirrors the Rust engine (src-tauri/src/restore/*) stage for stage so the
pipeline can be exercised and measured on a machine without a GPU:

  preprocess -> tile plan -> per-tile inference -> feathered stitch
             -> face detect -> 5-point align -> face restore -> paste back

Every number this script prints is measured on the machine that ran it.
Nothing here is an estimate.
"""
from __future__ import annotations

import argparse
import gc
import hashlib
import json
import os
import resource
import time
from dataclasses import dataclass, field

import cv2
import numpy as np
import onnxruntime as ort

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "..", "models")

# FFHQ 512 template used by GFPGAN / CodeFormer / RestoreFormer++ for alignment.
FFHQ_512 = np.array(
    [
        [192.98138, 239.94708],
        [318.90277, 240.19360],
        [256.63416, 314.01935],
        [201.26117, 371.41043],
        [313.08905, 371.15118],
    ],
    dtype=np.float64,
)


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def peak_rss_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0


def load(path: str, threads: int = 0) -> ort.InferenceSession:
    so = ort.SessionOptions()
    # The CPU arena keeps freed blocks resident. On a small machine that is
    # the difference between a second model fitting and an out-of-memory kill.
    so.enable_cpu_mem_arena = False
    if threads:
        so.intra_op_num_threads = threads
        so.inter_op_num_threads = 1
    return ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])


# --------------------------------------------------------------------------- #
# Tiling
# --------------------------------------------------------------------------- #
@dataclass
class Tile:
    x: int
    y: int
    w: int
    h: int


def plan_tiles(width: int, height: int, tile: int, overlap: int) -> list[Tile]:
    """Cover width x height with tiles of at most `tile`, overlapping by
    `overlap`. Edge tiles are clipped, so no tile is ever larger than the
    budget the caller asked for. That is what keeps a 4 GB card inside its
    memory: the peak is one tile, not the whole picture."""
    if overlap * 2 >= tile:
        raise ValueError("overlap must be less than half the tile")
    stride = tile - overlap
    xs, ys = [], []
    x = 0
    while True:
        xs.append(x)
        if x + tile >= width:
            break
        x += stride
    y = 0
    while True:
        ys.append(y)
        if y + tile >= height:
            break
        y += stride
    tiles = []
    for yy in ys:
        for xx in xs:
            tiles.append(Tile(xx, yy, min(tile, width - xx), min(tile, height - yy)))
    return tiles


def _pad_to_tile(img: np.ndarray, tile: int) -> np.ndarray:
    h, w = img.shape[:2]
    if h == tile and w == tile:
        return img
    return cv2.copyMakeBorder(img, 0, tile - h, 0, tile - w, cv2.BORDER_REFLECT_101)


def _feather(h: int, w: int, overlap: int, scale: int) -> np.ndarray:
    """Linear ramp in the overlap band so stitched tiles have no seam."""
    if overlap <= 0:
        return np.ones((h, w), np.float32)
    ramp = np.ones((h, w), np.float32)
    band = max(1, overlap * scale)
    r = np.linspace(0.0, 1.0, band, dtype=np.float32)
    if w > 2 * band:
        ramp[:, :band] *= r[None, :]
        ramp[:, -band:] *= r[::-1][None, :]
    if h > 2 * band:
        ramp[:band, :] *= r[:, None]
        ramp[-band:, :] *= r[::-1][:, None]
    return ramp


def upscale_tiled(session, img, scale, tile, overlap):
    """img: float32 RGB in [0,1], HxWx3. Returns upscaled image + per-tile times."""
    in_name = session.get_inputs()[0].name
    h, w = img.shape[:2]
    out = np.zeros((h * scale, w * scale, 3), np.float32)
    acc = np.zeros((h * scale, w * scale, 1), np.float32)
    times: list[float] = []
    for t in plan_tiles(w, h, tile, overlap):
        crop = img[t.y : t.y + t.h, t.x : t.x + t.w]
        padded = _pad_to_tile(crop, tile)
        x = padded.transpose(2, 0, 1)[None, ...].astype(np.float32)
        t0 = time.perf_counter()
        y = session.run(None, {in_name: x})[0]
        times.append(time.perf_counter() - t0)
        y = np.clip(y[0].transpose(1, 2, 0), 0.0, 1.0)[: t.h * scale, : t.w * scale]
        oy, ox = t.y * scale, t.x * scale
        f = _feather(y.shape[0], y.shape[1], overlap, scale)
        out[oy : oy + y.shape[0], ox : ox + y.shape[1]] += y * f[..., None]
        acc[oy : oy + y.shape[0], ox : ox + y.shape[1]] += f[..., None]
    acc[acc == 0] = 1.0
    return out / acc, times


# --------------------------------------------------------------------------- #
# Faces
# --------------------------------------------------------------------------- #
def detect_faces(detector, bgr, score=0.6):
    """YuNet returns [x, y, w, h, 5 landmarks..., score] per row."""
    h, w = bgr.shape[:2]
    detector.setInputSize((w, h))
    _, faces = detector.detect(bgr)
    if faces is None:
        return []
    return [f for f in faces if f[-1] >= score]


def umeyama(src, dst):
    """Least-squares similarity transform mapping src points onto dst points."""
    src = np.asarray(src, np.float64)
    dst = np.asarray(dst, np.float64)
    num, dim = src.shape
    src_mean, dst_mean = src.mean(0), dst.mean(0)
    src_d, dst_d = src - src_mean, dst - dst_mean
    cov = dst_d.T @ src_d / num
    u, s, vt = np.linalg.svd(cov)
    d = np.ones(dim)
    if np.linalg.det(u) * np.linalg.det(vt) < 0:
        d[dim - 1] = -1
    r = u @ np.diag(d) @ vt
    scale = (s * d).sum() / ((src_d**2).sum() / num)
    m = np.zeros((2, 3), np.float64)
    m[:, :2] = scale * r
    m[:, 2] = dst_mean - scale * (r @ src_mean)
    return m


def align_face(bgr, landmarks):
    m = umeyama(np.asarray(landmarks).reshape(5, 2), FFHQ_512)
    crop = cv2.warpAffine(
        bgr, m, (512, 512), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    )
    return crop, m


def paste_face(dst, restored_bgr, m, blur=15):
    h, w = dst.shape[:2]
    inv = cv2.invertAffineTransform(m)
    warped = cv2.warpAffine(
        restored_bgr, inv, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    )
    mask = cv2.warpAffine(np.ones((512, 512), np.float32), inv, (w, h), flags=cv2.INTER_LINEAR)
    k = blur if blur % 2 == 1 else blur + 1
    mask = np.clip(cv2.GaussianBlur(mask, (k, k), 0)[..., None], 0.0, 1.0)
    dst[:] = (dst.astype(np.float32) * (1 - mask) + warped.astype(np.float32) * mask).astype(np.uint8)


def colour_match(restored_bgr, target_bgr):
    """Reinhard transfer in LAB: give the repaired face the mean and spread of
    the face it replaces, so the paste does not step at the jaw. Applied to the
    whole 512 crop, which is almost entirely face."""
    src = cv2.cvtColor(restored_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    tgt = cv2.cvtColor(target_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    for c in range(3):
        s_m, s_s = src[..., c].mean(), src[..., c].std()
        t_m, t_s = tgt[..., c].mean(), tgt[..., c].std()
        src[..., c] = (src[..., c] - s_m) * (t_s / max(s_s, 1e-6)) + t_m
    out = np.clip(src, 0, 255).astype(np.uint8)
    return cv2.cvtColor(out, cv2.COLOR_LAB2BGR)


def run_face_model(session, face_bgr):
    """GFPGAN and CodeFormer both take a 512x512 aligned face in [-1,1] and
    return the same shape in [-1,1]. CodeFormer additionally takes a fidelity
    weight; 0.7 is the value its own authors use for real-world photos."""
    x = face_bgr.astype(np.float32) / 255.0
    x = ((x - 0.5) / 0.5).transpose(2, 0, 1)[None, ...]
    feeds = {}
    for i in session.get_inputs():
        if i.name in ("input", "image", "x"):
            feeds[i.name] = x
        else:
            feeds[i.name] = np.array([0.7], np.float64 if "double" in i.type else np.float32)
    y = session.run(None, feeds)[0][0].transpose(1, 2, 0)
    return np.clip((y * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)


# --------------------------------------------------------------------------- #
# Driver
# --------------------------------------------------------------------------- #
@dataclass
class Run:
    stage: str
    model: str
    seconds: float
    extra: dict = field(default_factory=dict)


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--image", required=True)
    p.add_argument("--tile", type=int, default=128)
    p.add_argument("--overlap", type=int, default=16)
    p.add_argument("--crop", default="", help="x,y,w,h in source pixels")
    p.add_argument("--downscale", type=int, default=4)
    p.add_argument("--face", default="gfpgan", choices=["none", "gfpgan", "codeformer"])
    p.add_argument("--out", required=True)
    p.add_argument("--colour-match", action="store_true", default=True)
    p.add_argument("--no-colour-match", dest="colour_match", action="store_false")
    p.add_argument(
        "--stage",
        default="all",
        choices=["all", "upscale", "face"],
        help="run one stage only, so a small machine never holds two models at once",
    )
    args = p.parse_args(argv)

    os.makedirs(args.out, exist_ok=True)
    res_path = os.path.join(args.out, "results.json")
    result = json.load(open(res_path)) if os.path.exists(res_path) else {"runs": []}

    restored = None
    if args.stage in ("all", "upscale"):
        src = cv2.imread(args.image, cv2.IMREAD_COLOR)
        if src is None:
            raise SystemExit(f"cannot read {args.image}")
        if args.crop:
            x, y, w, h = [int(v) for v in args.crop.split(",")]
            src = src[y : y + h, x : x + w]
        dh, dw = src.shape[0] // args.downscale, src.shape[1] // args.downscale
        low = cv2.resize(src, (dw, dh), interpolation=cv2.INTER_AREA)
        cv2.imwrite(os.path.join(args.out, "before.jpg"), low, [cv2.IMWRITE_JPEG_QUALITY, 60])
        cv2.imwrite(
            os.path.join(args.out, "before_nearest.png"),
            cv2.resize(low, (src.shape[1], src.shape[0]), interpolation=cv2.INTER_NEAREST),
        )
        esr = load(os.path.join(MODELS, "real_esrgan_x4.onnx"))
        t0 = time.perf_counter()
        up, tile_times = upscale_tiled(esr, low.astype(np.float32) / 255.0, 4, args.tile, args.overlap)
        dt = time.perf_counter() - t0
        restored = (np.clip(up, 0, 1) * 255.0).astype(np.uint8)
        cv2.imwrite(os.path.join(args.out, "upscaled.png"), restored)
        result["runs"].append(
            Run(
                "upscale",
                "real_esrgan_x4",
                round(dt, 2),
                {
                    "tile": args.tile,
                    "overlap": args.overlap,
                    "tiles": len(tile_times),
                    "tile_seconds_min": round(min(tile_times), 2),
                    "tile_seconds_max": round(max(tile_times), 2),
                    "in_wh": [dw, dh],
                    "out_wh": [dw * 4, dh * 4],
                    "peak_rss_mb": round(peak_rss_mb(), 1),
                },
            ).__dict__
        )
        result.update(
            {
                "input": args.image,
                "crop": args.crop,
                "downscale": args.downscale,
                "machine": {
                    "platform": f"{os.uname().sysname} {os.uname().machine}",
                    "cpu_count": os.cpu_count(),
                    "onnxruntime": ort.__version__,
                    "providers": ort.get_available_providers(),
                    "gpu": "none exposed to this process",
                },
            }
        )
        json.dump(result, open(res_path, "w"), indent=2)
        del esr, up
        gc.collect()

    if args.stage in ("all", "face") and args.face != "none":
        if restored is None:
            restored = cv2.imread(os.path.join(args.out, "upscaled.png"), cv2.IMREAD_COLOR)
        det = cv2.FaceDetectorYN.create(os.path.join(MODELS, "yunet.onnx"), "", (320, 320), 0.6, 0.3, 5000)
        faces = detect_faces(det, restored)
        model_file = "gfpgan_1.4.onnx" if args.face == "gfpgan" else "codeformer.onnx"
        sess = load(os.path.join(MODELS, model_file))
        per_face = []
        for f in faces:
            crop, m = align_face(restored, f[4:14])
            t1 = time.perf_counter()
            fixed = run_face_model(sess, crop)
            if args.colour_match:
                fixed = colour_match(fixed, crop)
            per_face.append(round(time.perf_counter() - t1, 2))
            paste_face(restored, fixed, m)
        result["runs"].append(
            Run(
                "face",
                model_file,
                round(sum(per_face), 2),
                {
                    "faces": len(faces),
                    "per_face_seconds": per_face,
                    "peak_rss_mb": round(peak_rss_mb(), 1),
                },
            ).__dict__
        )
        cv2.imwrite(os.path.join(args.out, "restored.png"), restored)

    result["models"] = {
        f: {"bytes": os.path.getsize(os.path.join(MODELS, f)), "sha256": sha256(os.path.join(MODELS, f))}
        for f in ("real_esrgan_x4.onnx", "gfpgan_1.4.onnx", "codeformer.onnx", "yunet.onnx")
        if os.path.exists(os.path.join(MODELS, f))
    }
    result["peak_rss_mb"] = round(peak_rss_mb(), 1)
    result["total_seconds"] = round(sum(r["seconds"] for r in result["runs"]), 2)
    json.dump(result, open(res_path, "w"), indent=2)
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
