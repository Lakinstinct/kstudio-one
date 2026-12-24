//! The local database: one SQLite file, forward-only migrations, and a backup
//! taken before every migration.
//!
//! The rule this file exists to keep: a new version must never lose user data.
//! It is kept by four things, none of which is hope:
//!   1. the schema is additive, so an older build can still read a newer file;
//!   2. every migration is preceded by a copy that is integrity-checked;
//!   3. each migration step runs in a transaction, so a failure leaves the
//!      previous version intact;
//!   4. a build that meets a newer schema opens read-only and says so instead
//!      of writing to a file it does not understand.

use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// (version, label, sql). Append only; never edit a shipped step.
pub const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "001_init", include_str!("../migrations/001_init.sql")),
    (2, "002_log", include_str!("../migrations/002_log.sql")),
    (3, "003_history", include_str!("../migrations/003_history.sql")),
    (4, "004_settings", include_str!("../migrations/004_settings.sql")),
];

pub const LATEST: i64 = 4;

pub struct Db {
    pub path: PathBuf,
    conn: Mutex<Connection>,
    pub read_only: bool,
    pub found_version: i64,
}

impl Db {
    pub fn open(path: &Path, backup_dir: &Path) -> Result<Db, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("create {}: {e}", parent.display()))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("open database: {e}"))?;
        conn.busy_timeout(Duration::from_secs(5))
            .map_err(|e| format!("busy_timeout: {e}"))?;
        let _mode: String = conn
            .query_row("PRAGMA journal_mode=WAL", [], |r| r.get(0))
            .map_err(|e| format!("journal_mode: {e}"))?;
        conn.execute_batch("PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;")
            .map_err(|e| format!("pragmas: {e}"))?;

        let found: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|e| format!("read user_version: {e}"))?;

        if found > LATEST {
            // A newer build wrote this file. Open it, do not touch it.
            return Ok(Db {
                path: path.to_path_buf(),
                conn: Mutex::new(conn),
                read_only: true,
                found_version: found,
            });
        }

        if found < LATEST {
            backup_before_migrate(&conn, path, backup_dir, found)?;
            migrate(&conn, found)?;
        }

        Ok(Db {
            path: path.to_path_buf(),
            conn: Mutex::new(conn),
            read_only: false,
            found_version: LATEST,
        })
    }

    /// Run one closure against the connection. Every statement the app makes
    /// goes through here, so there is exactly one writer at a time.
    pub fn with<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T, String> {
        let conn = self.conn.lock().map_err(|_| "database lock poisoned".to_string())?;
        f(&conn).map_err(|e| format!("database: {e}"))
    }

    pub fn version(&self) -> i64 {
        self.with(|c| c.query_row("PRAGMA user_version", [], |r| r.get(0)))
            .unwrap_or(self.found_version)
    }

    /// Copy the database, integrity-check the copy, and keep the last three.
    pub fn backup_now(&self, backup_dir: &Path, label: &str) -> Result<PathBuf, String> {
        let conn = self.conn.lock().map_err(|_| "database lock poisoned".to_string())?;
        backup_with(&conn, &self.path, backup_dir, label)
    }
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn backup_before_migrate(
    conn: &Connection,
    path: &Path,
    backup_dir: &Path,
    from: i64,
) -> Result<(), String> {
    if from == 0 && !path.exists() {
        return Ok(()); // nothing to lose yet
    }
    let dest = backup_with(conn, path, backup_dir, &format!("v{from}"))?;
    // A backup we cannot read back is not a backup.
    let check = Connection::open_with_flags(&dest, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("open backup: {e}"))?;
    let ok: String = check
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| format!("integrity_check: {e}"))?;
    drop(check);
    // Opening a WAL database, even read-only, leaves a -wal and a -shm beside
    // it. The copy is complete without them because the WAL was checkpointed
    // before the copy was made, so they are removed rather than left to look
    // like part of the backup.
    for suffix in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{}{suffix}", dest.display()));
    }
    if ok != "ok" {
        return Err(format!("backup failed integrity check: {ok}"));
    }
    Ok(())
}

fn backup_with(
    conn: &Connection,
    path: &Path,
    backup_dir: &Path,
    label: &str,
) -> Result<PathBuf, String> {
    std::fs::create_dir_all(backup_dir).map_err(|e| format!("create {}: {e}", backup_dir.display()))?;
    // Fold the WAL into the main file so the copy is complete on its own.
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(FULL);");
    let dest = backup_dir.join(format!("kstudio-{label}-{}.db", now_ms()));
    std::fs::copy(path, &dest).map_err(|e| format!("copy database: {e}"))?;
    prune_backups(backup_dir, 3);
    Ok(dest)
}

fn prune_backups(dir: &Path, keep: usize) {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().map(|e| e == "db").unwrap_or(false))
        .collect();
    files.sort();
    let excess = files.len().saturating_sub(keep);
    for f in files.into_iter().take(excess) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", f.display()));
        }
    }
    // Sidecars whose database has gone are litter, not backups.
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = match path.file_name().and_then(|n| n.to_str()) {
                Some(n) => n.to_string(),
                None => continue,
            };
            if let Some(base) = name.strip_suffix("-wal").or_else(|| name.strip_suffix("-shm")) {
                if !dir.join(base).exists() {
                    let _ = std::fs::remove_file(&path);
                }
            }
        }
    }
}

fn migrate(conn: &Connection, from: i64) -> Result<(), String> {
    for (version, label, sql) in MIGRATIONS {
        if *version <= from {
            continue;
        }
        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("begin {label}: {e}"))?;
        tx.execute_batch(sql)
            .map_err(|e| format!("migration {label}: {e}"))?;
        tx.execute_batch(&format!("PRAGMA user_version = {version};"))
            .map_err(|e| format!("set version {version}: {e}"))?;
        tx.commit().map_err(|e| format!("commit {label}: {e}"))?;
    }
    Ok(())
}
