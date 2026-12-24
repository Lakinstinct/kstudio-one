//! KStudio One desktop: the Rust core.
//!
//! What is wired here:
//!   * one SQLite database with forward-only migrations and a verified backup
//!     before each one (db.rs);
//!   * an append-only log on disk with a hash chain (logstore.rs);
//!   * a pusher that sends that log to a Worker in front of Cloudflare D1, in
//!     Rust, with a cursor and a daily row budget (sync.rs).
//!
//! What is not wired yet: the native background-removal command (still a stub
//! in apps/desktop/src/platform.ts) and the auto-updater.

pub mod db;
pub mod enrol;
pub mod logstore;
pub mod paths;
pub mod recent;
pub mod restore;
pub mod settings;
pub mod sync;

use serde::Serialize;
use serde_json::json;
use std::sync::Arc;
use tauri::{Manager, State};

use db::Db;
use logstore::LogStore;
use recent::{RecentRow, RecentStore};
use settings::SettingsStore;
use sync::{SyncConfig, SyncEngine};

pub struct AppState {
    db: Arc<Db>,
    log: Arc<LogStore>,
    sync: Arc<SyncEngine>,
    recent: Arc<RecentStore>,
    settings: Arc<SettingsStore>,
    dirs: paths::Dirs,
}

#[derive(Serialize)]
pub struct DbInfo {
    pub path: String,
    pub version: i64,
    pub supported: i64,
    pub read_only: bool,
    pub backup_dir: String,
}

#[derive(Serialize)]
pub struct LogStatus {
    pub dir: String,
    pub entries: i64,
    pub last_seq: i64,
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
fn db_info(state: State<'_, AppState>) -> DbInfo {
    DbInfo {
        path: state.dirs.db_path.display().to_string(),
        version: state.db.version(),
        supported: db::LATEST,
        read_only: state.db.read_only,
        backup_dir: state.dirs.backup_dir.display().to_string(),
    }
}

#[tauri::command]
fn log_write(
    state: State<'_, AppState>,
    level: String,
    kind: String,
    fields: serde_json::Value,
) -> Result<String, String> {
    state.log.append(&level, &kind, fields)
}

#[tauri::command]
fn log_status(state: State<'_, AppState>) -> LogStatus {
    LogStatus {
        dir: state.log.dir().display().to_string(),
        entries: state.log.count(),
        last_seq: state.log.last_seq(),
    }
}

#[tauri::command]
fn settings_load(state: State<'_, AppState>) -> Result<Option<String>, String> {
    state.settings.load()
}

#[tauri::command]
fn settings_save(state: State<'_, AppState>, json: String) -> Result<(), String> {
    state.settings.save(&json)
}

/// Enrol this device now, for the Settings button. Returns the device id.
#[tauri::command]
fn enrol_now(state: State<'_, AppState>) -> Result<String, String> {
    match state.sync.ensure_token()? {
        Some(_) => Ok(state.sync.device_id()),
        None => Err("no log endpoint is configured".into()),
    }
}

#[tauri::command]
fn sync_status(state: State<'_, AppState>) -> sync::SyncStatus {
    state.sync.status()
}

#[tauri::command]
fn sync_now(state: State<'_, AppState>) -> Result<String, String> {
    let outcome = state.sync.push_once()?;
    let text = match outcome {
        sync::Outcome::NoEndpoint => "no endpoint configured",
        sync::Outcome::NotEnrolled(why) => return Ok(format!("not enrolled: {why}")),
        sync::Outcome::NothingToSend => "nothing to send",
        sync::Outcome::BudgetSpent => "daily write budget spent",
        sync::Outcome::Disabled(reason) => return Ok(format!("disabled: {reason}")),
        sync::Outcome::Pushed { entries, .. } => return Ok(format!("sent {entries}")),
    };
    Ok(text.to_string())
}

#[tauri::command]
fn recent_list(state: State<'_, AppState>) -> Result<Vec<RecentRow>, String> {
    state.recent.list()
}

/// `bytes_base64` is the exported file as the renderer has it. The desktop keeps
/// its own copy so the list survives a cleared webview and a reinstall.
#[tauri::command]
fn recent_add(
    state: State<'_, AppState>,
    module: String,
    name: String,
    bytes_base64: String,
) -> Result<RecentRow, String> {
    let bytes = decode_base64(&bytes_base64)?;
    state.recent.add(&module, &name, &bytes)
}

#[tauri::command]
fn recent_remove(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.recent.remove(&id)
}

#[tauri::command]
fn recent_clear(state: State<'_, AppState>) -> Result<(), String> {
    state.recent.clear()
}

/// The bytes for "Save again", as base64 so the renderer can rebuild the file.
#[tauri::command]
fn recent_bytes(state: State<'_, AppState>, id: String) -> Result<String, String> {
    let bytes = state.recent.bytes(&id)?;
    Ok(encode_base64(&bytes))
}

#[tauri::command]
fn backup_now(state: State<'_, AppState>) -> Result<String, String> {
    let path = state.db.backup_now(&state.dirs.backup_dir, "manual")?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn history_add(
    state: State<'_, AppState>,
    module: String,
    name: String,
    path: Option<String>,
    bytes: i64,
    sha256: String,
) -> Result<String, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = db::now_ms();
    state.db.with(|c| {
        c.execute(
            "INSERT INTO history (id, module, name, path, bytes, sha256, created_at, synced)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0)",
            rusqlite::params![id, module, name, path, bytes, sha256, now],
        )
        .map(|_| ())
    })?;
    Ok(id)
}

#[derive(Serialize)]
pub struct HistoryRow {
    pub id: String,
    pub module: String,
    pub name: String,
    pub bytes: i64,
    pub created_at: i64,
}

#[tauri::command]
fn history_list(state: State<'_, AppState>, limit: i64) -> Result<Vec<HistoryRow>, String> {
    state.db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id, module, name, bytes, created_at FROM history
             ORDER BY created_at DESC LIMIT ?1",
        )?;
        let rows = stmt
            .query_map([limit], |r| {
                Ok(HistoryRow {
                    id: r.get(0)?,
                    module: r.get(1)?,
                    name: r.get(2)?,
                    bytes: r.get(3)?,
                    created_at: r.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            restore::restore_photo,
            app_version,
            db_info,
            log_write,
            log_status,
            sync_status,
            sync_now,
            backup_now,
            recent_list,
            recent_add,
            recent_remove,
            recent_clear,
            recent_bytes,
            settings_load,
            settings_save,
            enrol_now,
            history_add,
            history_list
        ])
        .setup(|app| {
            let dirs = paths::resolve(app.handle())?;
            let db = Arc::new(Db::open(&dirs.db_path, &dirs.backup_dir)?);
            let log = Arc::new(LogStore::open(dirs.log_dir.clone(), db.clone())?);
            let sync = Arc::new(SyncEngine {
                log: log.clone(),
                db: db.clone(),
                cfg: SyncConfig::default(),
            });
            sync.recover();

            let _ = log.append(
                if db.read_only { "warn" } else { "info" },
                "app.start",
                json!({
                    "version": env!("CARGO_PKG_VERSION"),
                    "db_version": db.version(),
                    "db_read_only": db.read_only,
                }),
            );

            let recent = Arc::new(RecentStore::open(dirs.recent_dir.clone(), db.clone())?);
            let settings = Arc::new(SettingsStore::new(db.clone()));

            app.manage(AppState {
                db,
                log,
                sync: sync.clone(),
                recent,
                settings,
                dirs,
            });
            sync::spawn(sync);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running KStudio One");
}

/// Minimal base64, so the renderer can hand bytes over the IPC without a new
/// dependency for four lines of work.
fn decode_base64(text: &str) -> Result<Vec<u8>, String> {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut lookup = [255u8; 256];
    for (i, b) in TABLE.iter().enumerate() {
        lookup[*b as usize] = i as u8;
    }
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut buf: u32 = 0;
    let mut bits = 0;
    for ch in text.bytes() {
        if ch == b'=' || ch == b'\n' || ch == b'\r' {
            continue;
        }
        let value = lookup[ch as usize];
        if value == 255 {
            return Err("invalid base64".into());
        }
        buf = (buf << 6) | value as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    Ok(out)
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len() / 3 * 4 + 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(TABLE[(n >> 18) as usize & 63] as char);
        out.push(TABLE[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { TABLE[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[n as usize & 63] as char } else { '=' });
    }
    out
}
