//! Recent Works, on disk and in the database.
//!
//! On the web these live in IndexedDB, which a "clear site data" wipes and which
//! an uninstall can take with it. On the desktop they belong in the app's own
//! folder: one file per export, one row per file, so the list survives the
//! webview, the uninstaller and a machine change, and so "Save again" still
//! works after a restart.
//!
//! The row holds the hash and the size; the bytes live in the file. That keeps
//! the database small and means a corrupt row cannot take a picture with it.

use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use crate::db::{now_ms, Db};

const MAX_RECORDS: i64 = 50;
const MAX_BYTES: usize = 64 * 1024 * 1024;

#[derive(Serialize)]
pub struct RecentRow {
    pub id: String,
    pub name: String,
    pub module: String,
    pub saved_at: i64,
    pub bytes: i64,
    pub path: String,
}

pub struct RecentStore {
    db: Arc<Db>,
    dir: PathBuf,
}

impl RecentStore {
    pub fn open(dir: PathBuf, db: Arc<Db>) -> Result<RecentStore, String> {
        std::fs::create_dir_all(&dir).map_err(|e| format!("create {}: {e}", dir.display()))?;
        Ok(RecentStore { db, dir })
    }

    pub fn list(&self) -> Result<Vec<RecentRow>, String> {
        self.db.with(|c| {
            let mut stmt = c.prepare(
                "SELECT id, name, module, saved_at, bytes, path FROM recent \
                 ORDER BY saved_at DESC, rowid DESC LIMIT ?1",
            )?;
            let rows = stmt
                .query_map([MAX_RECORDS], |r| {
                    Ok(RecentRow {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        module: r.get(2)?,
                        saved_at: r.get(3)?,
                        bytes: r.get(4)?,
                        path: r.get(5)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// Write the file, then the row. If the row fails, the file goes away again,
    /// so a half-finished save never leaves an orphan.
    pub fn add(&self, module: &str, name: &str, bytes: &[u8]) -> Result<RecentRow, String> {
        if bytes.is_empty() {
            return Err("empty file".into());
        }
        if bytes.len() > MAX_BYTES {
            return Err(format!(
                "file is larger than {} MB",
                MAX_BYTES / (1024 * 1024)
            ));
        }
        let id = uuid::Uuid::new_v4().to_string();
        let safe = safe_name(name);
        let path = self.dir.join(format!("{id}-{safe}"));
        std::fs::write(&path, bytes).map_err(|e| format!("write {}: {e}", path.display()))?;

        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let sha = format!("{:x}", hasher.finalize());
        let row = RecentRow {
            id: id.clone(),
            name: name.to_string(),
            module: module.to_string(),
            saved_at: now_ms(),
            bytes: bytes.len() as i64,
            path: path.display().to_string(),
        };

        let insert = self.db.with(|c| {
            c.execute(
                "INSERT INTO recent (id, name, module, saved_at, bytes, path, sha256) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![row.id, row.name, row.module, row.saved_at, row.bytes, row.path, sha],
            )
            .map(|_| ())
        });
        if let Err(e) = insert {
            let _ = std::fs::remove_file(&path);
            return Err(e);
        }
        let _ = self.prune();
        Ok(row)
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let path: Option<String> = self.db.with(|c| {
            c.query_row("SELECT path FROM recent WHERE id = ?1", [id], |r| r.get(0))
                .optional()
        })?;
        self.db
            .with(|c| c.execute("DELETE FROM recent WHERE id = ?1", [id]).map(|_| ()))?;
        if let Some(p) = path {
            let _ = std::fs::remove_file(p);
        }
        Ok(())
    }

    pub fn clear(&self) -> Result<(), String> {
        let paths: Vec<String> = self
            .db
            .with(|c| {
                let mut stmt = c.prepare("SELECT path FROM recent")?;
                let rows = stmt
                    .query_map([], |r| r.get::<_, String>(0))?
                    .collect::<Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .unwrap_or_default();
        self.db
            .with(|c| c.execute("DELETE FROM recent", []).map(|_| ()))?;
        for p in paths {
            let _ = std::fs::remove_file(p);
        }
        Ok(())
    }

    /// The bytes for "Save again". Read from the file, so the database stays a
    /// list and not a store of pictures.
    pub fn bytes(&self, id: &str) -> Result<Vec<u8>, String> {
        let path: String = self
            .db
            .with(|c| c.query_row("SELECT path FROM recent WHERE id = ?1", [id], |r| r.get(0)))?;
        std::fs::read(Path::new(&path)).map_err(|e| format!("read {path}: {e}"))
    }

    /// Keep the newest MAX_RECORDS and delete the files of the ones that fall
    /// off. Ties in saved_at are broken by insertion order, so "the newest
    /// fifty" is the same fifty every time.
    fn prune(&self) -> Result<(), String> {
        let keep = "SELECT id FROM recent ORDER BY saved_at DESC, rowid DESC LIMIT ?1";
        let stale: Vec<String> = self.db.with(|c| {
            let sql = format!("SELECT path FROM recent WHERE id NOT IN ({keep})");
            let mut stmt = c.prepare(&sql)?;
            let rows = stmt
                .query_map([MAX_RECORDS], |r| r.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })?;
        if stale.is_empty() {
            return Ok(());
        }
        self.db.with(|c| {
            let sql = format!("DELETE FROM recent WHERE id NOT IN ({keep})");
            c.execute(&sql, [MAX_RECORDS]).map(|_| ())
        })?;
        for p in stale {
            let _ = std::fs::remove_file(p);
        }
        Ok(())
    }
}

/// Keep the name readable but never let it escape the folder.
fn safe_name(name: &str) -> String {
    let mapped: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    // ".." is the one sequence that can still mean "go up a folder" once the
    // separators are gone, so it is flattened before the name is used.
    let cleaned = mapped.replace("..", "_");
    let trimmed = cleaned.trim_matches('.').trim();
    if trimmed.is_empty() {
        "export".to_string()
    } else {
        trimmed.chars().take(120).collect()
    }
}
