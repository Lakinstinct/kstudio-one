# What was actually run, and where

Everything below was measured on the build container, not estimated.

Machine: Linux x86_64, **1 vCPU**, 2 GB RAM, **no GPU exposed**, ONNX Runtime
1.23.2, CPU execution provider only. A single core, so these times are a floor,
not a prediction for his machine.

## Real-ESRGAN x4plus, tiled

| | |
| --- | --- |
| input | 225 x 300 (a 900x1200 crop of a 2400x3598 wedding photograph, downscaled 4x) |
| output | 900 x 1200 |
| tiles | 9 at 112 px, 16 px overlap |
| per-tile | 3.79 s – 3.91 s |
| total | **34.47 s** |
| peak RSS | **493.4 MB** |
| seams | none visible at 100% (checked on the rendered PNG) |

## GFPGAN v1.4

| | |
| --- | --- |
| faces found | 1 (YuNet, score >= 0.6) |
| per face | **4.0 s** |
| peak RSS | **1084.8 MB** |

## Model files used (SHA-256)

```
real_esrgan_x4.onnx  69,539,503  afa7fa42eed0315a3d7b2a54e79e4e44a672d3c0889c2828c4f84c9ab91edb0b
gfpgan_1.4.onnx     340,299,087  accc4757b26bdb89b32b4d3500d4f79c9dff97c1dd7c7104bf9dcb95e3311385
yunet.onnx              232,589  8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4
```

## What this does not prove

CUDA and DirectML were **not run**. There is no NVIDIA or AMD device in this
container, so there is no peak-VRAM number from here and none is claimed. Those
two paths are compiled for the Windows target and are measured by
`verify/verify-restore.ps1` on his machine.

## The picture

`proof/compare.png` — left, the 225x300 file scaled up 4x with no model (what a
zoom looks like); right, the same file through the pipeline above.
`proof/face_compare.png` — the face, same two sides.

Source photographs: Pexels, free licence, Indian wedding portraits
(ids 36248948, 35441149, 37850754, 31832621, 32107244). They are test inputs,
not assets shipped with the app.

## Colour match (v1.01)

GFPGAN returns a face lighter and pinker than the one it replaced, which showed
as a step at the jaw in v1.00. v1.01 converts the repaired 512 crop and the
original aligned crop to CIELAB, gives the repaired face the mean and standard
deviation of the original in each of the three channels, converts back, and only
then pastes.

Verified on the same photograph, same run parameters, 1:1 pixels.
`proof/jaw_compare.png` is three panels of the jaw and neck: upscale only, v1.00
without the match, v1.01 with it.

What changed, measured: mean absolute pixel difference between v1.00 and v1.01
output over the whole frame was 0.81 levels; the change is concentrated in the
paste region. The tone step at the jaw is gone to the eye at 100%. A masked
transfer (face pixels only, hair and background excluded) would go further and
is the next refinement if he still sees it.

Cost: nothing measurable. The transfer is three passes over 512x512 pixels and
does not touch the models.
