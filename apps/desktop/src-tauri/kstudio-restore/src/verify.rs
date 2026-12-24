//! The restoration path check, as a function the app can call.
//!
//! This is the body of `crate/src/bin/verify_restore.rs` moved into the lib, so the app answers
//! `--verify-restore` with the same harness the `verify-restore` binary runs and the app does not
//! have to ship a second executable (docs/INTEGRATION.md step 3). The binary now calls in here.
//!
//! It never fails because a path is missing. It prints `not available here` with the reason,
//! moves to the next path, and still exits 0, so the report always covers all three.
//!
//!   KStudioOne.exe --verify-restore --models C:\...\models --image photo.jpg --out report
//!
//! Writes report.json next to the text it prints.

use std::path::PathBuf;

use crate::engine::{Engine, EpKind, RestoreOptions};
use crate::models;

pub fn verify_entry() {
    let mut models_dir = PathBuf::from("models");
    let mut image: Option<PathBuf> = None;
    let mut out = PathBuf::from("verify-report");
    let mut dylib: Option<PathBuf> = None;
    let mut tile = 512u32;

    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--models" => models_dir = args.next().map(PathBuf::from).unwrap_or(models_dir),
            "--image" => image = args.next().map(PathBuf::from),
            "--out" => out = args.next().map(PathBuf::from).unwrap_or(out),
            "--dylib" => dylib = args.next().map(PathBuf::from),
            "--tile" => tile = args.next().and_then(|v| v.parse().ok()).unwrap_or(tile),
            "-h" | "--help" => {
                println!("verify-restore --models DIR [--image FILE] [--out DIR] [--dylib onnxruntime.dll] [--tile 512]");
                return;
            }
            _ => {}
        }
    }

    let _ = std::fs::create_dir_all(&out);
    println!("KStudio One — restoration path check");
    println!("machine: {}", std::env::consts::OS);
    println!("models : {}", models_dir.display());
    println!();

    let probe_model = models::by_id("gfpgan_1.4").expect("registry entry");
    let mut reports = Vec::new();

    for kind in [EpKind::Cuda, EpKind::DirectML, EpKind::Cpu] {
        println!("── {} ─────────────────────────────", kind.as_str());
        let engine = match Engine::new(dylib.as_deref(), models_dir.clone(), kind) {
            Ok(e) => e,
            Err(e) => {
                println!("  {}\n  reason: {e}", kind.unavailable_note());
                reports.push(serde_json::json!({
                    "path": kind.as_str(), "available": false, "reason": e.to_string()
                }));
                continue;
            }
        };
        let probes = engine.probe(probe_model);
        let me = probes.iter().find(|p| p.kind == kind).cloned();
        match me {
            Some(p) if p.available => {
                println!("  available: yes");
                if let Some(g) = &p.gpu {
                    println!("  gpu      : {g}");
                }
                if let Some(d) = &p.driver {
                    println!("  driver   : {d}");
                }
                match &image {
                    None => println!("  no --image given, so nothing was run on this path"),
                    Some(path) => {
                        let opts = RestoreOptions { tile, budget_mb: 4096, ..Default::default() };
                        let dest = out.join(format!("{}.png", kind.as_str()));
                        match engine.restore(path, &dest, &opts) {
                            Ok(o) => {
                                println!("  ran      : {} → {}", path.display(), dest.display());
                                for s in &o.stages {
                                    let vram = match s.peak_vram_mb {
                                        Some(mb) => format!("{mb:.0} MB ({})", s.vram_method),
                                        None => format!("not measured ({})", s.vram_method),
                                    };
                                    println!(
                                        "  stage    : {} {} — {:.1}s, {} tiles, {} faces, peak {}",
                                        s.stage, s.model, s.seconds, s.tiles, s.faces, vram
                                    );
                                    println!("  chose it : {}", s.why);
                                }
                                reports.push(serde_json::json!({
                                    "path": kind.as_str(), "available": true, "gpu": p.gpu, "driver": p.driver,
                                    "stages": o.stages
                                }));
                            }
                            Err(e) => {
                                println!("  failed   : {e}");
                                reports.push(serde_json::json!({
                                    "path": kind.as_str(), "available": true, "ran": false, "error": e.to_string()
                                }));
                            }
                        }
                    }
                }
            }
            _ => {
                let reason = me.map(|p| p.detail).unwrap_or_else(|| kind.unavailable_note().into());
                println!("  {}", kind.unavailable_note());
                println!("  reason: {reason}");
                reports.push(serde_json::json!({
                    "path": kind.as_str(), "available": false, "reason": reason
                }));
            }
        }
        println!();
    }

    let json = serde_json::json!({
        "generated_at": now(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "paths": reports
    });
    let path = out.join("report.json");
    let _ = std::fs::write(&path, serde_json::to_vec_pretty(&json).unwrap_or_default());
    println!("report written to {}", path.display());
}

fn now() -> String {
    // Seconds since the epoch is enough to tell two runs apart.
    let d = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    d.as_secs().to_string()
}
