-- 003: export history. One row per file the app wrote, so "what did I make"
-- survives the webview, the uninstaller and a machine change.
CREATE TABLE IF NOT EXISTS history (
  id         TEXT PRIMARY KEY,
  module     TEXT NOT NULL,
  name       TEXT NOT NULL,
  path       TEXT,
  bytes      INTEGER NOT NULL,
  sha256     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  synced     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS history_created ON history (created_at DESC);
