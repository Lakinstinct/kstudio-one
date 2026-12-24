//! The storage layer, exercised without the window.
//!
//! These are the checks that belong beside the installer exercises: migrations,
//! the read-only guard, the backup, the log chain, and what the push cursor does
//! when the network is not there.

use kstudio_pro_lib::{db, logstore, sync};
use std::sync::Arc;

fn tmp(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("kstudio-test-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn a_fresh_database_migrates_to_the_latest_schema() {
    let dir = tmp("fresh");
    let database = db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap();
    assert_eq!(database.version(), db::LATEST);
    assert!(!database.read_only);
    let tables: i64 = database
        .with(|c| {
            c.query_row(
                "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('meta','recent','log_state','log_batches','history','settings')",
                [],
                |r| r.get(0),
            )
        })
        .unwrap();
    assert_eq!(tables, 6);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_database_from_a_newer_build_opens_read_only() {
    let dir = tmp("newer");
    let path = dir.join("kstudio.db");
    {
        let raw = rusqlite::Connection::open(&path).unwrap();
        raw.execute_batch("PRAGMA user_version = 99;").unwrap();
    }
    let database = db::Db::open(&path, &dir.join("backups")).unwrap();
    assert!(database.read_only);
    assert_eq!(database.version(), 99);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn an_upgrade_from_v1_keeps_rows_and_leaves_one_clean_backup() {
    let dir = tmp("v1");
    let path = dir.join("kstudio.db");
    {
        let raw = rusqlite::Connection::open(&path).unwrap();
        raw.execute_batch(include_str!("../migrations/001_init.sql")).unwrap();
        raw.execute_batch("PRAGMA user_version = 1;").unwrap();
        raw.execute(
            "INSERT INTO recent (id,name,module,saved_at,bytes,path,sha256)
             VALUES ('r1','keep.png','poster',2,20,'/x/keep.png','h')",
            [],
        )
        .unwrap();
    }
    let database = db::Db::open(&path, &dir.join("backups")).unwrap();
    assert_eq!(database.version(), db::LATEST);
    let rows: i64 = database
        .with(|c| c.query_row("SELECT count(*) FROM recent", [], |r| r.get(0)))
        .unwrap();
    assert_eq!(rows, 1, "the upgrade lost a row");
    let backups: Vec<String> = std::fs::read_dir(dir.join("backups"))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
        .collect();
    assert_eq!(backups.len(), 1, "expected exactly one backup file: {backups:?}");
    assert!(backups[0].ends_with(".db"));
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn the_log_chains_and_reports_what_is_unsent() {
    let dir = tmp("log");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let log = Arc::new(logstore::LogStore::open(dir.join("logs"), database.clone()).unwrap());
    for i in 0..3 {
        log.append("info", "test", serde_json::json!({ "i": i })).unwrap();
    }
    assert_eq!(log.last_seq(), 3);
    let entries = log.unsent(0, 10).unwrap();
    assert_eq!(entries.len(), 3);
    let mut prev = String::new();
    for entry in &entries {
        assert_eq!(entry["prev"].as_str().unwrap(), prev);
        prev = entry["hash"].as_str().unwrap().to_string();
    }
    drop(log);
    // A second store on the same folder continues the chain rather than
    // starting again at one.
    let reopened = logstore::LogStore::open(dir.join("logs"), database.clone()).unwrap();
    assert_eq!(reopened.last_seq(), 3);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_push_with_no_endpoint_does_nothing() {
    let dir = tmp("noendpoint");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let log = Arc::new(logstore::LogStore::open(dir.join("logs"), database.clone()).unwrap());
    log.append("info", "test", serde_json::json!({})).unwrap();
    let engine = sync::SyncEngine {
        log,
        db: database,
        cfg: sync::SyncConfig {
            endpoint: None,
            token: None,
            batch_size: 500,
            daily_row_cap: 20_000,
        },
    };
    assert!(matches!(engine.push_once().unwrap(), sync::Outcome::NoEndpoint));
    assert_eq!(engine.acked(), 0);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn an_unreachable_worker_leaves_the_cursor_alone() {
    let dir = tmp("offline");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let log = Arc::new(logstore::LogStore::open(dir.join("logs"), database.clone()).unwrap());
    log.append("info", "test", serde_json::json!({})).unwrap();
    let engine = sync::SyncEngine {
        log,
        db: database.clone(),
        cfg: sync::SyncConfig {
            // Nothing listens here: this is the offline case.
            endpoint: Some("http://127.0.0.1:1/v1/logs".into()),
            token: Some("test".into()),
            batch_size: 500,
            daily_row_cap: 20_000,
        },
    };
    assert!(engine.push_once().is_err());
    assert_eq!(engine.acked(), 0, "an offline push moved the cursor");
    let failed: i64 = database
        .with(|c| c.query_row("SELECT count(*) FROM log_batches WHERE state='failed'", [], |r| r.get(0)))
        .unwrap();
    assert_eq!(failed, 1);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn recent_works_are_files_with_rows_and_round_trip() {
    use kstudio_pro_lib::recent::RecentStore;
    let dir = tmp("recent");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let store = RecentStore::open(dir.join("recent"), database.clone()).unwrap();

    let first = store.add("passport", "sheet.png", b"first bytes").unwrap();
    std::thread::sleep(std::time::Duration::from_millis(3));
    let second = store.add("poster", "poster.png", b"second bytes").unwrap();

    let rows = store.list().unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].id, second.id, "newest first");
    assert!(std::path::Path::new(&first.path).exists(), "the file is on disk");
    assert_eq!(store.bytes(&first.id).unwrap(), b"first bytes");

    store.remove(&first.id).unwrap();
    assert!(!std::path::Path::new(&first.path).exists(), "removing a row removes its file");
    assert_eq!(store.list().unwrap().len(), 1);

    store.clear().unwrap();
    assert_eq!(store.list().unwrap().len(), 0);
    assert!(!std::path::Path::new(&second.path).exists());
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn recent_works_keep_the_newest_fifty_and_delete_the_rest() {
    use kstudio_pro_lib::recent::RecentStore;
    let dir = tmp("recent-cap");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let store = RecentStore::open(dir.join("recent"), database.clone()).unwrap();

    let mut oldest = String::new();
    for i in 0..55 {
        let row = store.add("passport", &format!("sheet-{i}.png"), b"x").unwrap();
        if i == 0 {
            oldest = row.path;
        }
    }
    let rows = store.list().unwrap();
    assert_eq!(rows.len(), 50, "the list is capped at fifty");
    assert!(!std::path::Path::new(&oldest).exists(), "the files that fell off are gone");
    let files = std::fs::read_dir(dir.join("recent")).unwrap().count();
    assert_eq!(files, 50, "no orphan files left behind");
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_name_with_a_path_separator_stays_inside_the_folder() {
    use kstudio_pro_lib::recent::RecentStore;
    let dir = tmp("recent-name");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let store = RecentStore::open(dir.join("recent"), database.clone()).unwrap();
    let row = store.add("poster", "../../escape.png", b"x").unwrap();
    let path = std::path::Path::new(&row.path);
    assert_eq!(path.parent().unwrap(), dir.join("recent"));
    assert!(!row.path.contains(".."));
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn settings_round_trip_through_the_database() {
    use kstudio_pro_lib::settings::SettingsStore;
    let dir = tmp("settings");
    let database = Arc::new(db::Db::open(&dir.join("kstudio.db"), &dir.join("backups")).unwrap());
    let store = SettingsStore::new(database.clone());

    assert_eq!(store.load().unwrap(), None, "a first run has no settings");
    store.save(r#"{"watermarkText":"first"}"#).unwrap();
    assert_eq!(store.load().unwrap().as_deref(), Some(r#"{"watermarkText":"first"}"#));
    store.save(r#"{"watermarkText":"second"}"#).unwrap();
    assert_eq!(store.load().unwrap().as_deref(), Some(r#"{"watermarkText":"second"}"#));

    // A second store on the same database reads the same row, which is what the
    // app does after a restart.
    let reopened = SettingsStore::new(database);
    assert_eq!(reopened.load().unwrap().as_deref(), Some(r#"{"watermarkText":"second"}"#));
    let _ = std::fs::remove_dir_all(dir);
}
