-- 004: settings in the database.
--
-- They were only in localStorage, which a cleared webview takes with it. One row
-- holds the whole settings object as JSON, so the shape of the settings stays the
-- UI's business and this table never needs a migration when a preference is
-- added.
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
