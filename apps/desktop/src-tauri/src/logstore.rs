//! The offline log: append-only JSONL on disk, one file per day, each line
//! carrying the hash of the line before it.
//!
//! Append-only is what makes the sync tractable: there is one order per device,
//! nothing to merge, and the pusher only needs one number, the highest sequence
//! the server has acknowledged.
//!
//! A log line is never edited. A correction is a new line that names the old
//! one, and the single exception, redaction of a line that caught something it
//! should not have, is a tombstone line plus a redaction record at the server.
//! The hash chain is what makes an edit visible.

use rusqlite::OptionalExtension;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::db::{now_ms, Db};

const MAX_TOTAL_BYTES: u64 = 100 * 1024 * 1024; // 100 MB
const MAX_AGE_DAYS: i64 = 30;

pub struct LogStore {
    dir: PathBuf,
    db: Arc<Db>,
    chain: Mutex<Chain>,
}

struct Chain {
    day: String,
    seq: i64,
    hash: String,
}

impl LogStore {
    pub fn open(dir: PathBuf, db: Arc<Db>) -> Result<LogStore, String> {
        fs::create_dir_all(&dir).map_err(|e| format!("create log dir: {e}"))?;
        let mut seq = state(&db, "log.seq")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(0);
        let mut hash = state(&db, "log.hash").unwrap_or_default();

        // If the database lost its bookkeeping (a restore, a newer schema opened
        // read-only), recover the chain from the last line on disk rather than
        // starting a second chain at zero.
        if let Some((disk_seq, disk_hash)) = tail(&dir) {
            if disk_seq > seq {
                seq = disk_seq;
                hash = disk_hash;
            }
        }

        Ok(LogStore {
            dir,
            db,
            chain: Mutex::new(Chain {
                day: today(),
                seq,
                hash,
            }),
        })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Append one line. Returns the entry id.
    pub fn append(&self, level: &str, kind: &str, fields: Value) -> Result<String, String> {
        let mut chain = self
            .chain
            .lock()
            .map_err(|_| "log lock poisoned".to_string())?;
        let day = today();
        chain.day = day.clone();
        let seq = chain.seq + 1;
        let id = uuid::Uuid::new_v4().to_string();
        let mut entry = json!({
            "v": 1,
            "seq": seq,
            "id": id,
            "ts": now_ms(),
            "level": level,
            "kind": kind,
            "fields": fields,
            "prev": chain.hash,
        });
        let hash = digest(&entry);
        entry["hash"] = json!(hash);

        write_line(&self.dir, &day, &entry)?;

        chain.seq = seq;
        chain.hash = hash.clone();
        let _ = set_state(&self.db, "log.seq", &seq.to_string());
        let _ = set_state(&self.db, "log.hash", &hash);

        let _ = self.enforce_cap(&chain);
        Ok(id)
    }

    pub fn last_seq(&self) -> i64 {
        self.chain.lock().map(|c| c.seq).unwrap_or(0)
    }

    /// Entries with a sequence above `after`, oldest first, up to `limit`.
    pub fn unsent(&self, after: i64, limit: usize) -> Result<Vec<Value>, String> {
        let mut out = Vec::new();
        for file in files(&self.dir)? {
            let f = match fs::File::open(&file) {
                Ok(f) => f,
                Err(_) => continue,
            };
            for line in BufReader::new(f).lines() {
                let line = match line {
                    Ok(l) => l,
                    Err(_) => continue,
                };
                if line.trim().is_empty() {
                    continue;
                }
                let v: Value = match serde_json::from_str(&line) {
                    Ok(v) => v,
                    Err(_) => continue, // a torn last line is skipped, never fatal
                };
                let seq = v.get("seq").and_then(|s| s.as_i64()).unwrap_or(0);
                if seq > after {
                    out.push(v);
                    if out.len() >= limit {
                        return Ok(out);
                    }
                }
            }
        }
        Ok(out)
    }

    /// Total entries on disk, for the status line.
    pub fn count(&self) -> i64 {
        files(&self.dir)
            .map(|fs| {
                fs.iter()
                    .filter_map(|f| fs::File::open(f).ok())
                    .map(|f| BufReader::new(f).lines().count() as i64)
                    .sum()
            })
            .unwrap_or(0)
    }

    fn enforce_cap(&self, chain: &Chain) -> Result<(), String> {
        let mut list = files(&self.dir)?;
        let mut total: u64 = list
            .iter()
            .filter_map(|p| fs::metadata(p).ok())
            .map(|m| m.len())
            .sum();
        if total <= MAX_TOTAL_BYTES && !older_than(&list, MAX_AGE_DAYS) {
            return Ok(());
        }
        list.sort();
        let mut dropped_entries = 0i64;
        let mut dropped_files = 0i64;
        while let Some(oldest) = list.first().cloned() {
            if list.len() == 1 {
                break; // never drop the file being written to
            }
            let size = fs::metadata(&oldest).map(|m| m.len()).unwrap_or(0);
            let count = fs::File::open(&oldest)
                .map(|f| BufReader::new(f).lines().count() as i64)
                .unwrap_or(0);
            if fs::remove_file(&oldest).is_ok() {
                total = total.saturating_sub(size);
                dropped_entries += count;
                dropped_files += 1;
                list.remove(0);
            } else {
                break;
            }
            if total <= MAX_TOTAL_BYTES {
                break;
            }
        }
        if dropped_files > 0 {
            // The gap is recorded, so a reader can tell "quiet" from "lost".
            let marker = json!({
                "v": 1,
                "seq": chain.seq,
                "id": uuid::Uuid::new_v4().to_string(),
                "ts": now_ms(),
                "level": "warn",
                "kind": "log.drop",
                "fields": { "files": dropped_files, "entries": dropped_entries },
                "prev": chain.hash,
            });
            write_line(&self.dir, &chain.day, &marker)?;
        }
        Ok(())
    }
}

fn digest(entry: &Value) -> String {
    let mut hasher = Sha256::new();
    hasher.update(serde_json::to_vec(entry).unwrap_or_default());
    format!("{:x}", hasher.finalize())
}

fn write_line(dir: &Path, day: &str, entry: &Value) -> Result<(), String> {
    let path = dir.join(format!("kstudio-{day}.jsonl"));
    let mut f = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("open {}: {e}", path.display()))?;
    let mut line = serde_json::to_string(entry).map_err(|e| format!("encode log line: {e}"))?;
    line.push('\n');
    f.write_all(line.as_bytes())
        .map_err(|e| format!("write log: {e}"))?;
    f.flush().map_err(|e| format!("flush log: {e}"))?;
    Ok(())
}

fn files(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| format!("read log dir: {e}"))?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("kstudio-") && n.ends_with(".jsonl"))
                .unwrap_or(false)
        })
        .collect();
    v.sort();
    Ok(v)
}

fn tail(dir: &Path) -> Option<(i64, String)> {
    let list = files(dir).ok()?;
    let last = list.last()?;
    let f = fs::File::open(last).ok()?;
    let mut last_line = String::new();
    for line in BufReader::new(f).lines().map_while(Result::ok) {
        if !line.trim().is_empty() {
            last_line = line;
        }
    }
    let v: Value = serde_json::from_str(&last_line).ok()?;
    Some((v.get("seq")?.as_i64()?, v.get("hash")?.as_str()?.to_string()))
}

fn older_than(list: &[PathBuf], days: i64) -> bool {
    let cutoff = now_ms() - days * 24 * 60 * 60 * 1000;
    list.iter().any(|p| {
        fs::metadata(p)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| (d.as_millis() as i64) < cutoff)
            .unwrap_or(false)
    })
}

pub fn today() -> String {
    let days = now_ms().div_euclid(86_400_000);
    civil_from_days(days)
}

/// Days since the Unix epoch to a calendar date. Small and dependency-free so
/// the file name never depends on the machine's time zone.
fn civil_from_days(days: i64) -> String {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn state(db: &Db, key: &str) -> Option<String> {
    db.with(|c| {
        c.query_row("SELECT value FROM log_state WHERE key = ?1", [key], |r| {
            r.get::<_, String>(0)
        })
        .optional()
    })
    .ok()
    .flatten()
}

pub fn set_state(db: &Db, key: &str, value: &str) -> Result<(), String> {
    db.with(|c| {
        c.execute(
            "INSERT INTO log_state (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [key, value],
        )
        .map(|_| ())
    })
}
