-- 001: the first schema. Settings stay in localStorage for now; this table set
-- exists so history, recent works and the log cursor have one home that is not
-- the webview profile, which a "clear site data" wipes.
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  module   TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  bytes    INTEGER NOT NULL,
  path     TEXT NOT NULL,
  sha256   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recent_saved_at ON recent (saved_at DESC);
