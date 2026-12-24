//! Settings, in the database, with the webview's copy as a cache.
//!
//! The UI reads settings synchronously in a dozen places, so it cannot wait for
//! a database read. The arrangement is:
//!   * at start-up the database copy is read once and written into the same
//!     localStorage key the UI already uses, before the first paint;
//!   * every save goes to localStorage first, then to the database;
//!   * if the database has nothing (a first run, or an older build), whatever is
//!     in localStorage is kept and written up, so nothing is lost in either
//!     direction.
//!
//! The whole settings object is one row, as JSON. That keeps this table out of
//! the business of what a setting is.

use rusqlite::params;
use std::sync::Arc;

use crate::db::{now_ms, Db};

pub const KEY: &str = "app";

pub struct SettingsStore {
    db: Arc<Db>,
}

impl SettingsStore {
    pub fn new(db: Arc<Db>) -> SettingsStore {
        SettingsStore { db }
    }

    pub fn load(&self) -> Result<Option<String>, String> {
        self.db.with(|c| {
            c.query_row("SELECT value FROM settings WHERE key = ?1", [KEY], |r| {
                r.get::<_, String>(0)
            })
            .optional_row()
        })
    }

    pub fn save(&self, json: &str) -> Result<(), String> {
        self.db.with(|c| {
            c.execute(
                "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                params![KEY, json, now_ms()],
            )
            .map(|_| ())
        })
    }
}

/// `query_row` returns QueryReturnedNoRows when the row is absent; that is a
/// normal first run, not a failure.
trait OptionalRow<T> {
    fn optional_row(self) -> rusqlite::Result<Option<T>>;
}

impl<T> OptionalRow<T> for rusqlite::Result<T> {
    fn optional_row(self) -> rusqlite::Result<Option<T>> {
        match self {
            Ok(value) => Ok(Some(value)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e),
        }
    }
}
