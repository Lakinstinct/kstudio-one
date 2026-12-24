//! Where the app keeps its data.
//!
//! Two places, on purpose:
//!   * the database and its backups live under the app's own local data folder,
//!     which is machine-local and never roams;
//!   * the things a person should be able to see, copy and sync (exports, the
//!     log files) live in Documents\KStudio One.
//!
//! The split keeps a large SQLite file out of a roaming profile and keeps the
//! folder the user cares about visible and backup-friendly.

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

pub struct Dirs {
    pub data: PathBuf,
    pub db_path: PathBuf,
    pub backup_dir: PathBuf,
    pub log_dir: PathBuf,
    pub export_dir: PathBuf,
    pub recent_dir: PathBuf,
}

pub fn resolve(app: &AppHandle) -> Result<Dirs, String> {
    let data = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("app local data dir: {e}"))?;
    let documents = app
        .path()
        .document_dir()
        .map_err(|e| format!("documents dir: {e}"))?
        .join("KStudio One");

    let backup_dir = data.join("backups");
    let log_dir = documents.join("logs");
    let export_dir = documents.join("exports");
    let recent_dir = documents.join("recent");

    for p in [&data, &backup_dir, &documents, &log_dir, &export_dir, &recent_dir] {
        std::fs::create_dir_all(p).map_err(|e| format!("create {}: {e}", p.display()))?;
    }

    Ok(Dirs {
        db_path: data.join("kstudio.db"),
        data,
        backup_dir,
        log_dir,
        export_dir,
        recent_dir,
    })
}
