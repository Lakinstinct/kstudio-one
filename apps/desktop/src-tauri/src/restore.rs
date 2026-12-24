//! The restoration module's Tauri bridge.
//!
//! `restore_photo` is the command the Restore screen calls; the crate does the work
//! (docs/restore-module/docs/INTEGRATION.md step 3). `--verify-restore` is answered in
//! `main.rs`, before the window exists, so the verify script drives the same harness.

use std::path::{Path, PathBuf};

use kstudio_restore::{Engine, EpKind, RestoreOptions};
use tauri::{AppHandle, Manager};

/// Where the ONNX Runtime library is, when it is somewhere the app can see.
///
/// The crate is built with `load-dynamic`, so the runtime is a file, not a system install
/// (INTEGRATION.md step 2). Order: the explicit override, then `resources/ort/<flavour>/`
/// shipped beside the exe, then `None`, which leaves it to the crate's own search next to the
/// exe. The two flavours live in their own folders because both builds use the file name
/// `onnxruntime.dll`.
fn ort_dylib(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(p) = std::env::var("KSTUDIO_ORT_DYLIB") {
        let p = PathBuf::from(p);
        if p.is_file() {
            return Some(p);
        }
    }
    let res = app.path().resource_dir().ok()?;
    for flavour in ["directml", "cuda"] {
        let p = res.join("ort").join(flavour).join("onnxruntime.dll");
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

/// Which execution provider to open the session on.
///
/// The DLLs beside the runtime decide what this machine can run; `KSTUDIO_RESTORE_PROVIDER`
/// (`cuda`, `directml`, `cpu`) overrides it for testing. CPU is the floor, and the crate reports
/// why each other path was not taken.
fn pick_provider(dylib: Option<&Path>) -> EpKind {
    if let Ok(v) = std::env::var("KSTUDIO_RESTORE_PROVIDER") {
        match v.trim().to_ascii_lowercase().as_str() {
            "cuda" => return EpKind::Cuda,
            "directml" | "dml" => return EpKind::DirectML,
            "cpu" => return EpKind::Cpu,
            _ => {}
        }
    }
    if let Some(dir) = dylib.and_then(Path::parent) {
        if dir.join("DirectML.dll").is_file() {
            return EpKind::DirectML;
        }
        if dir.join("onnxruntime_providers_cuda.dll").is_file() {
            return EpKind::Cuda;
        }
    }
    EpKind::Cpu
}

/// Restore one photo: `path` in, `out` written, the stages and their measured memory returned.
///
/// Minutes, not milliseconds, on a 24 MP file, so the UI calls it off the main thread. The
/// models come from `app_data_dir()/models`, the same place the background-removal models live,
/// and `download::ensure` fills it before the first run.
#[tauri::command]
pub fn restore_photo(
    app: AppHandle,
    path: String,
    out: String,
    opts: RestoreOptions,
) -> Result<serde_json::Value, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let models = dir.join("models");
    let dylib = ort_dylib(&app);
    let provider = pick_provider(dylib.as_deref());
    let engine = Engine::new(dylib.as_deref(), models, provider).map_err(|e| e.to_string())?;
    let outcome = engine
        .restore(Path::new(&path), Path::new(&out), &opts)
        .map_err(|e| e.to_string())?;
    serde_json::to_value(outcome).map_err(|e| e.to_string())
}
