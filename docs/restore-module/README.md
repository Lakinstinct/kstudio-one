# kstudio-restore

The restoration module for KStudio One: one **Restore** action that upscales a
photo and repairs the faces in it, on the machine, with the models chosen for
what the hardware can actually do.

```
crate/            Rust module (Tauri backend)
  src/engine.rs     sessions, execution providers, the restore call
  src/tiling.rs     tile plan + feathered stitch (unit tested)
  src/face.rs       YuNet detect -> FFHQ align -> repair -> paste back
  src/vram.rs       peak memory, measured per path
  src/models.rs     the model registry and the ladder
  src/keys.rs       encrypted key store (DPAPI), masked in the UI
  src/cloud.rs      one interface, four providers, off by default
  src/download.rs   first-use download, SHA-256 verified
  src/bin/verify_restore.rs   the path-check harness
ui/               React panels for the Restore and Keys screens
verify/           the one command that runs on the 4 GB machine
proof/            the CPU run measured on the build machine
docs/             integration steps and the licence matrix
```

## What it does

1. **Plan** tiles that fit the memory the machine has. Peak is one tile, never
   the whole picture, so a 4 GB card holds a 24 megapixel file. Tile size is a
   setting (`512` default, `256` for a 2 GB card).
2. **Upscale** the picture with Real-ESRGAN x4plus, tile by tile, and stitch
   with a linear feather so there is no seam.
3. **Find** faces with YuNet, **align** each one with the 5-point FFHQ
   similarity transform, **repair** it with the face engine, **match its tone**
   to the face it replaces (LAB mean and standard deviation), then **paste** it
   back with a feathered mask.
4. **Report** which model ran and why, the time, and the peak memory that path
   actually used. If memory cannot be read on a path, it says "not measured".

## The ladder

Face: `gfpgan_1.4` (Apache-2.0) -> `codeformer` (non-commercial) ->
`restoreformer_pp` (non-commercial).
Picture: `real_esrgan_x4plus` (BSD-3) -> `realesr_general_x4v3` (BSD-3) ->
`scunet` (Apache-2.0, for noise).

The ladder is walked by the memory budget and by what the provider can run.
The pick and its reason are returned in `StageReport.why`, shown in the UI, and
written to the log. The user can override either pick by id.

## The licence switch

`CodeFormer` and `RestoreFormer++` are non-commercial. They are behind the
Cargo feature `noncommercial`:

```
cargo build --release                        # ships without them
cargo build --release --features noncommercial   # ships with them
```

Turning the feature on is what puts both models in the binary and in the UI
list; a build without it has neither. `docs/LICENSE-MATRIX.md` records the
licence of each weight file.

## Paths

| Path | When it runs | How peak memory is read |
| --- | --- | --- |
| CUDA | NVIDIA card with the CUDA provider present | `nvidia-smi memory.used`, sampled at 50 ms |
| DirectML | any DX12 card (AMD, Intel, NVIDIA) on Windows 10 1903+ | DXGI `QueryVideoMemoryInfo`, this process |
| CPU | always, as the floor | process working set |

A path that cannot run is reported as `not available here` with the reason. It
never fails silently and never falls through to a different path without
saying so.
