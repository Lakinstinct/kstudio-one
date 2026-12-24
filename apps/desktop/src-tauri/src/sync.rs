//! Pushing the log to Cloudflare D1 through a Worker.
//!
//! D1 cannot be reached from a desktop app: it speaks the Cloudflare API, not
//! HTTP from a stranger. So the app talks to one Worker, the Worker holds the
//! database binding, and the app never holds a Cloudflare credential.
//!
//! The contract is idempotent. Every entry has an id and a sequence number; the
//! Worker inserts with INSERT OR IGNORE on (device_id, entry_id) and answers
//! with the sequences it accepted or already had. The app moves its cursor to
//! the highest acknowledged sequence, so a lost response costs nothing and a
//! re-sent batch is free.
//!
//! This runs in Rust, not in the webview, so the window's CSP can stay locked
//! to self and IPC: no origin has to be opened for the push to work.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;

use crate::db::Db;
use crate::enrol;
use crate::logstore::{self, LogStore, today};

pub struct SyncConfig {
    pub endpoint: Option<String>,
    pub token: Option<String>,
    pub batch_size: usize,
    /// Rows written per day. D1 free allows 100,000; his standing rule is to set
    /// a budget before using D1, and the AVO build was capped at 20,000.
    pub daily_row_cap: i64,
}

impl Default for SyncConfig {
    fn default() -> Self {
        SyncConfig {
            endpoint: std::env::var("KSTUDIO_LOG_ENDPOINT").ok(),
            token: std::env::var("KSTUDIO_LOG_TOKEN").ok(),
            batch_size: 500,
            daily_row_cap: 20_000,
        }
    }
}

#[derive(Serialize)]
struct PushBody<'a> {
    schema: u32,
    device_id: &'a str,
    batch_id: &'a str,
    entries: &'a [Value],
}

#[derive(Deserialize, Default)]
pub struct PushAck {
    #[serde(default)]
    pub accepted: Vec<i64>,
    #[serde(default)]
    pub duplicate: Vec<i64>,
    #[serde(default)]
    pub rejected: Vec<Rejected>,
}

#[derive(Deserialize)]
pub struct Rejected {
    pub seq: i64,
    pub reason: String,
}

pub enum Outcome {
    NoEndpoint,
    NotEnrolled(String),
    NothingToSend,
    BudgetSpent,
    Disabled(String),
    Pushed { entries: usize, acknowledged: usize },
}

pub struct SyncEngine {
    pub log: Arc<LogStore>,
    pub db: Arc<Db>,
    pub cfg: SyncConfig,
}

impl SyncEngine {
    pub fn device_id(&self) -> String {
        if let Some(id) = logstore::state(&self.db, "device.id") {
            return id;
        }
        let id = uuid::Uuid::new_v4().to_string();
        let _ = logstore::set_state(&self.db, "device.id", &id);
        id
    }

    pub fn acked(&self) -> i64 {
        logstore::state(&self.db, "sync.acked_seq")
            .and_then(|s| s.parse().ok())
            .unwrap_or(0)
    }

    fn rows_used_today(&self) -> i64 {
        logstore::state(&self.db, &format!("sync.rows.{}", today()))
            .and_then(|s| s.parse().ok())
            .unwrap_or(0)
    }

    fn add_rows(&self, n: i64) {
        let key = format!("sync.rows.{}", today());
        let used = self.rows_used_today() + n;
        let _ = logstore::set_state(&self.db, &key, &used.to_string());
    }

    /// A batch left "inflight" by a crash is marked failed on start. Nothing is
    /// lost: the cursor did not move, so those entries are simply sent again.
    pub fn recover(&self) {
        let _ = self.db.with(|c| {
            c.execute(
                "UPDATE log_batches SET state = 'failed', last_error = 'interrupted'
                 WHERE state = 'inflight'",
                [],
            )
            .map(|_| ())
        });
    }

    /// The token in use: the environment first (for a managed install), then the
    /// one this device enrolled with.
    fn token(&self) -> Option<String> {
        if let Some(t) = self.cfg.token.as_deref() {
            if !t.is_empty() {
                return Some(t.to_string());
            }
        }
        logstore::state(&self.db, "device.token")
    }

    fn enroll_url(&self) -> Option<String> {
        self.cfg
            .endpoint
            .as_ref()
            .filter(|e| e.contains("/v1/logs"))
            .map(|e| e.replace("/v1/logs", "/v1/enroll"))
    }

    /// Enrol if this device has no token yet. Returns the token to use.
    pub fn ensure_token(&self) -> Result<Option<String>, String> {
        if let Some(t) = self.token() {
            return Ok(Some(t));
        }
        let url = match self.enroll_url() {
            Some(u) => u,
            None => return Ok(None),
        };
        let label = format!("windows-{}", &self.device_id()[..8]);
        let enrolled = enrol::enrol(&url, &label)?;
        let _ = logstore::set_state(&self.db, "device.id", &enrolled.device_id);
        let _ = logstore::set_state(&self.db, "device.token", &enrolled.token);
        let _ = self.log.append(
            "info",
            "device.enrolled",
            serde_json::json!({ "device_id": enrolled.device_id, "daily_cap": enrolled.daily_cap }),
        );
        Ok(Some(enrolled.token))
    }

    pub fn push_once(&self) -> Result<Outcome, String> {
        let endpoint = match self.cfg.endpoint.as_deref() {
            Some(e) if !e.is_empty() => e.to_string(),
            _ => return Ok(Outcome::NoEndpoint),
        };
        let token = match self.ensure_token()? {
            Some(t) => t,
            None => return Ok(Outcome::NotEnrolled("no endpoint to enrol with".into())),
        };
        if self.rows_used_today() >= self.cfg.daily_row_cap {
            return Ok(Outcome::BudgetSpent);
        }

        let entries = self.log.unsent(self.acked(), self.cfg.batch_size)?;
        if entries.is_empty() {
            return Ok(Outcome::NothingToSend);
        }

        let first = entries
            .first()
            .and_then(|e| e.get("seq"))
            .and_then(|s| s.as_i64())
            .unwrap_or(0);
        let last = entries
            .last()
            .and_then(|e| e.get("seq"))
            .and_then(|s| s.as_i64())
            .unwrap_or(0);
        let batch_id = uuid::Uuid::new_v4().to_string();
        let device = self.device_id();

        let now = crate::db::now_ms();
        self.db.with(|c| {
            c.execute(
                "INSERT INTO log_batches (batch_id, first_seq, last_seq, entries, state, attempts, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 'inflight', 1, ?5, ?5)",
                rusqlite::params![batch_id, first, last, entries.len() as i64, now],
            )
            .map(|_| ())
        })?;

        let body = PushBody {
            schema: 1,
            device_id: &device,
            batch_id: &batch_id,
            entries: &entries,
        };

        let response = ureq::post(&endpoint)
            .set("authorization", &format!("Bearer {token}"))
            .set("content-type", "application/json")
            .timeout(Duration::from_secs(30))
            .send_json(&body);

        match response {
            Ok(resp) => {
                let ack: PushAck = resp
                    .into_json()
                    .map_err(|e| format!("decode acknowledgement: {e}"))?;
                let mut high = self.acked();
                for seq in ack.accepted.iter().chain(ack.duplicate.iter()) {
                    high = high.max(*seq);
                }
                let _ = logstore::set_state(&self.db, "sync.acked_seq", &high.to_string());
                self.finish_batch(&batch_id, "acked", None);
                self.add_rows(entries.len() as i64);
                Ok(Outcome::Pushed {
                    entries: entries.len(),
                    acknowledged: ack.accepted.len() + ack.duplicate.len(),
                })
            }
            Err(ureq::Error::Status(code, resp)) => {
                let detail = resp.into_string().unwrap_or_default();
                let short: String = detail.chars().take(300).collect();
                self.finish_batch(&batch_id, "failed", Some(&short));
                match code {
                    401 | 403 => Ok(Outcome::Disabled(format!("token rejected ({code})"))),
                    413 => Err("batch too large (413)".to_string()),
                    _ => Err(format!("worker said {code}: {short}")),
                }
            }
            Err(e) => {
                // Network down, DNS, timeout: the batch stays unsent and the
                // caller backs off. Nothing is dropped.
                self.finish_batch(&batch_id, "failed", Some(&e.to_string()));
                Err(format!("push failed: {e}"))
            }
        }
    }

    fn finish_batch(&self, batch_id: &str, state: &str, error: Option<&str>) {
        let now = crate::db::now_ms();
        let _ = self.db.with(|c| {
            c.execute(
                "UPDATE log_batches SET state = ?2, last_error = ?3, updated_at = ?4 WHERE batch_id = ?1",
                rusqlite::params![batch_id, state, error, now],
            )
            .map(|_| ())
        });
    }

    /// One push now, for the Settings button.
    pub fn status(&self) -> SyncStatus {
        SyncStatus {
            endpoint: self.cfg.endpoint.clone().unwrap_or_default(),
            enrolled: self.token().is_some(),
            pending: (self.log.last_seq() - self.acked()).max(0),
            acked: self.acked(),
            rows_today: self.rows_used_today(),
            daily_cap: self.cfg.daily_row_cap,
            device_id: self.device_id(),
        }
    }
}

#[derive(Serialize)]
pub struct SyncStatus {
    pub endpoint: String,
    pub enrolled: bool,
    pub pending: i64,
    pub acked: i64,
    pub rows_today: i64,
    pub daily_cap: i64,
    pub device_id: String,
}

/// Push in the background: one minute apart while it works, backing off to
/// thirty minutes while the network is away. Never blocks the window.
pub fn spawn(engine: Arc<SyncEngine>) {
    if engine.cfg.endpoint.is_none() {
        return;
    }
    std::thread::spawn(move || {
        let mut wait = Duration::from_secs(60);
        loop {
            std::thread::sleep(wait);
            match engine.push_once() {
                Ok(_) => wait = Duration::from_secs(60),
                Err(_) => wait = std::cmp::min(wait * 2, Duration::from_secs(1_800)),
            }
        }
    });
}
