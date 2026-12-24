-- One row per installed copy of the app. The token itself is never stored,
-- only its SHA-256, so a dump of this table cannot be replayed.
CREATE TABLE IF NOT EXISTS devices (
  id         TEXT PRIMARY KEY,
  label      TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  daily_cap  INTEGER NOT NULL DEFAULT 20000,
  created_at INTEGER NOT NULL
);

-- Append-only. (device_id, entry_id) is the idempotency key: a re-sent batch
-- inserts nothing and says so.
CREATE TABLE IF NOT EXISTS log_entries (
  device_id   TEXT NOT NULL,
  entry_id    TEXT NOT NULL,
  seq         INTEGER NOT NULL,
  ts          INTEGER NOT NULL,
  level       TEXT NOT NULL,
  kind        TEXT NOT NULL,
  payload     TEXT,
  hash        TEXT,
  redacted    INTEGER NOT NULL DEFAULT 0,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, entry_id)
);
CREATE INDEX IF NOT EXISTS log_entries_seq ON log_entries (device_id, seq);

-- Rows written per device per day, so the free tier's 100,000 a day is never a
-- surprise and his own budget is enforced in one place.
CREATE TABLE IF NOT EXISTS usage (
  device_id TEXT NOT NULL,
  day       TEXT NOT NULL,
  rows      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (device_id, day)
);

-- Enrolment is open, so it is rate limited per address per day instead of being
-- gated by a secret the app cannot keep.
CREATE TABLE IF NOT EXISTS enroll_usage (
  ip_hash TEXT NOT NULL,
  day     TEXT NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, day)
);
