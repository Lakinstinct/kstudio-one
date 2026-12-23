-- 002: the offline log's bookkeeping. The log itself is append-only JSONL on
-- disk; the database holds only where the reader and the pusher have got to,
-- so a corrupt database can never take the unsent log with it.
CREATE TABLE IF NOT EXISTS log_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS log_batches (
  batch_id   TEXT PRIMARY KEY,
  first_seq  INTEGER NOT NULL,
  last_seq   INTEGER NOT NULL,
  entries    INTEGER NOT NULL,
  state      TEXT NOT NULL,              -- inflight | acked | failed
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS log_batches_state ON log_batches (state, first_seq);
