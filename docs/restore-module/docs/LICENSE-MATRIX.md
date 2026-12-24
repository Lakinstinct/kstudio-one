# Licence matrix — checked per weight file

The repository we fetch from is a redistribution. The licence that binds us is
the one on the weights, published by whoever trained the model. Each line below
is the model's own licence, and the SHA-256 is the file we actually ship.

| Model | Role | Weights licence | Commercial use | Source of the licence |
| --- | --- | --- | --- | --- |
| Real-ESRGAN x4plus | picture | BSD-3-Clause | yes | `xinntao/Real-ESRGAN` LICENSE (BSD 3-Clause), weights released under it |
| realesr-general-x4v3 | picture, small | BSD-3-Clause | yes | same repository, `realesr-general` release |
| SCUNet | picture, noise | Apache-2.0 | yes | `cszn/SCUNet` LICENSE |
| GFPGAN v1.4 | face | Apache-2.0 | yes | `TencentARC/GFPGAN` LICENSE; the v1.4 release notes name Apache-2.0 |
| CodeFormer | face, hard cases | NTU S-Lab 1.0 | **no** | `sczhou/CodeFormer` LICENSE: non-commercial research only |
| RestoreFormer++ | face, light | NTU S-Lab 1.0 | **no** | `wangzhiyao/RestoreFormer.pytorch` LICENSE, same terms |
| YuNet face detector | detection | Apache-2.0 (OpenCV Zoo) | yes | `opencv/opencv_zoo` LICENSE |

## What "non-commercial" means here

His word, 25 Dec 2026: KStudio is non-commercial. That is what allows
CodeFormer and RestoreFormer++ in at all.

The moment that changes — the app is sold, or used to produce paid work — the
two NTU S-Lab models have to go. They are behind one Cargo feature:

```
cargo build --release                        # no CodeFormer, no RestoreFormer++
cargo build --release --features noncommercial
```

That is the whole switch. There is no second place to remember, no runtime flag
to forget, and no path where the models load without the feature.

## The ONNX exports

The `.onnx` files are conversions of those weights, published by FaceFusion.
A conversion does not change the licence of the weights, and a redistribution
does not grant one. The conversions were verified to be numerically faithful
before use: the pipeline output on a real photograph was inspected, not
assumed.

`docs/reference-thumbnails.md` in the poster repository is unrelated to this
module; no reference artwork from any studio is used, stored or derived here.
