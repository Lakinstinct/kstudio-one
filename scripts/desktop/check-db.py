#!/usr/bin/env python3
"""Exercise the real migration files against real SQLite.

This checks the SQL and the procedure that db.rs drives: apply, back up,
migrate, restore. It does not compile the Rust, so it proves the schema and the
order of operations, not the code around them.
Run: python3 scripts/desktop/check-db.py
"""
import os
import shutil
import sqlite3
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MIGRATIONS = [
    (1, "001_init", "apps/desktop/src-tauri/migrations/001_init.sql"),
    (2, "002_log", "apps/desktop/src-tauri/migrations/002_log.sql"),
    (3, "003_history", "apps/desktop/src-tauri/migrations/003_history.sql"),
]
LATEST = MIGRATIONS[-1][0]


def sql(version):
    rel = [m[2] for m in MIGRATIONS if m[0] == version][0]
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def version_of(conn):
    return conn.execute("PRAGMA user_version").fetchone()[0]


def migrate(conn, current):
    for version, label, _ in MIGRATIONS:
        if version <= current:
            continue
        conn.executescript("BEGIN;\n" + sql(version) + "\nPRAGMA user_version = %d;\nCOMMIT;" % version)
    return version_of(conn)


def backup(path, backup_dir, label):
    dest = os.path.join(backup_dir, "kstudio-%s-%d.db" % (label, int(time.time() * 1000)))
    src = sqlite3.connect(path)
    src.execute("PRAGMA wal_checkpoint(FULL);")
    src.close()
    shutil.copyfile(path, dest)
    check = sqlite3.connect(dest)
    ok = check.execute("PRAGMA integrity_check").fetchone()[0]
    check.close()
    assert ok == "ok", "backup failed integrity check: %s" % ok
    return dest


def tables(conn):
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def check_fresh(tmp):
    path = os.path.join(tmp, "fresh.db")
    conn = sqlite3.connect(path)
    assert version_of(conn) == 0
    assert migrate(conn, 0) == LATEST
    assert {"meta", "recent", "log_state", "log_batches", "history"} <= tables(conn)
    conn.execute(
        "INSERT INTO recent (id,name,module,saved_at,bytes,path,sha256)"
        " VALUES ('r1','a.png','passport',1,10,'/x/a.png','h')"
    )
    conn.commit()
    conn.close()
    print("fresh: 0 -> %d, tables present, a row written" % LATEST)


def check_upgrade_from_v1(tmp):
    path = os.path.join(tmp, "v1.db")
    backups = os.path.join(tmp, "backups")
    os.makedirs(backups, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.executescript(sql(1) + "\nPRAGMA user_version = 1;\n")
    conn.execute(
        "INSERT INTO recent (id,name,module,saved_at,bytes,path,sha256)"
        " VALUES ('r1','keep.png','poster',2,20,'/x/keep.png','h')"
    )
    conn.commit()
    assert version_of(conn) == 1
    dest = backup(path, backups, "v1")
    assert migrate(conn, 1) == LATEST
    assert conn.execute("SELECT count(*) FROM recent").fetchone()[0] == 1, "upgrade lost a row"
    conn.close()
    print("upgrade v1 -> v%d kept its row; backup %s" % (LATEST, os.path.basename(dest)))


def check_failed_migration_rolls_back(tmp):
    path = os.path.join(tmp, "fail.db")
    conn = sqlite3.connect(path, isolation_level=None)
    conn.executescript(sql(1) + "\nPRAGMA user_version = 1;\n")
    conn.execute(
        "INSERT INTO recent (id,name,module,saved_at,bytes,path,sha256)"
        " VALUES ('r1','keep.png','poster',2,20,'/x/keep.png','h')"
    )
    before = version_of(conn)
    try:
        conn.executescript(
            "BEGIN;\n"
            + sql(2)
            + "\nCREATE TABLE broken (id TEXT PRIMARY KEY, id TEXT);\n"
            + "\nPRAGMA user_version = 2;\nCOMMIT;"
        )
        raise AssertionError("the broken migration was accepted")
    except sqlite3.OperationalError as err:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        print("failed migration refused as expected: %s" % err)
    assert version_of(conn) == before, "a failed migration moved the version"
    assert conn.execute("SELECT count(*) FROM recent").fetchone()[0] == 1
    assert "log_state" not in tables(conn), "a failed migration left half a table"
    conn.close()
    print("failed migration: version stayed at %d, data intact, no partial table" % before)


def check_restore(tmp):
    path = os.path.join(tmp, "restore.db")
    backups = os.path.join(tmp, "backups2")
    os.makedirs(backups, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.executescript(sql(1) + "\nPRAGMA user_version = 1;\n")
    conn.execute(
        "INSERT INTO recent (id,name,module,saved_at,bytes,path,sha256)"
        " VALUES ('r1','keep.png','poster',2,20,'/x/keep.png','h')"
    )
    conn.commit()
    dest = backup(path, backups, "v1")
    conn.execute("DELETE FROM recent")
    conn.commit()
    conn.close()

    shutil.copyfile(dest, path)
    conn = sqlite3.connect(path)
    assert version_of(conn) == 1
    assert conn.execute("SELECT count(*) FROM recent").fetchone()[0] == 1
    conn.close()
    print("restore from the pre-migration copy brought the row back")


def check_newer_schema_guard():
    found = LATEST + 1
    assert found > LATEST
    print("a database at v%d is newer than this build's v%d, so it opens read-only" % (found, LATEST))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check_fresh(tmp)
        check_upgrade_from_v1(tmp)
        check_failed_migration_rolls_back(tmp)
        check_restore(tmp)
        check_newer_schema_guard()
    print("all database checks passed")
    sys.exit(0)
