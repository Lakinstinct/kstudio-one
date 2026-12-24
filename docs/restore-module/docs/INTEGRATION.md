# Landing this module in KStudio One

The module is written against Tauri 2 and assumes the app already has React,
TypeScript and a Tauri command bridge. It does not touch anything that exists.

## 1. Copy the crate

```
src-tauri/kstudio-restore/        <- crate/ from this zip
```

Add to `src-tauri/Cargo.toml`:

```toml
[dependencies]
kstudio-restore = { path = "kstudio-restore", features = ["noncommercial"] }
```

Drop `"noncommercial"` to build without CodeFormer and RestoreFormer++.

## 2. Ship the ONNX Runtime library

The crate is built with `load-dynamic`, so the runtime is a file next to the
exe, not a system install:

* NVIDIA path: `onnxruntime.dll` from the CUDA build of ONNX Runtime 1.20+,
  plus `onnxruntime_providers_cuda.dll` and `onnxruntime_providers_shared.dll`.
* AMD/Intel path: `onnxruntime.dll` from the **DirectML** build, plus
  `DirectML.dll`. DirectML ships in Windows 10 1903 and later.
* Both can live side by side in `resources/ort/<flavour>/`; pick one at
  startup and pass it to `Engine::new(Some(&dylib), ..)`.

Do not put both flavours in the same folder. `onnxruntime.dll` is the same file
name in both builds.

## 3. Register the commands

```rust
use kstudio_restore::{Engine, EpKind, RestoreOptions};

#[tauri::command]
fn restore_photo(app: tauri::AppHandle, path: String, out: String, opts: RestoreOptions) -> Result<serde_json::Value, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let models = dir.join("models");
    let dylib = ort_dylib_for(&app);           // see step 2
    let engine = Engine::new(Some(&dylib), models, pick_provider()).map_err(|e| e.to_string())?;
    let outcome = engine.restore(std::path::Path::new(&path), std::path::Path::new(&out), &opts)
        .map_err(|e| e.to_string())?;
    Ok(serde_json::to_value(outcome).unwrap())
}
```

Add `--verify-restore` to the app's argument parser so
`verify/verify-restore.ps1` can drive the harness:

```rust
if std::env::args().any(|a| a == "--verify-restore") {
    return kstudio_restore::verify_entry();
}
```

(`crate/src/bin/verify_restore.rs` holds `main`; move its body into a public
`verify_entry()` in the lib if the app would rather not ship a second binary.)

## 4. First use

`download::ensure` runs before the first Restore on a machine. Show the file,
its size and a progress bar — the app already has that screen for the
background-removal models, so reuse it. Nothing is bundled in the installer.

## 5. The two screens

* `ui/RestorePanel.tsx` — Restore action, face engine choice (default GFPGAN),
  tile size, the ladder explanation, and the before/after slider.
* `ui/KeysPanel.tsx` — Settings > Keys, one row per provider, masked, removable.

Both are plain React with no new dependencies. They expect a `invoke` bridge;
swap the two calls marked `// bridge` for whatever the app uses.

## 6. What to check before it counts as done

1. `verify/verify-restore.ps1` on the 4 GB machine, with a real photo.
   The report must name the GPU and the driver, and give a peak memory per path
   that actually ran.
2. Open the output PNG at 100% and look at the face and at the tile seams.
3. Restore with the tile at 256 and again at 512 on the same photo and compare
   peak memory; that is the number that decides the default.

Nothing is released until he has seen the report and the pictures.
