# Desktop data, the offline log, and the D1 push

Written 24 December 2026 for the KStudio One desktop build. It describes what is
wired, where it lives, and what is deliberately not built yet.

## 1. Where things live

| What | Where | Why there |
| --- | --- | --- |
| `kstudio.db` (SQLite) | `%LOCALAPPDATA%\in.kstudio.pro\` | Machine-local, never roams, survives uninstall |
| Backups before a migration | `%LOCALAPPDATA%\in.kstudio.pro\backups\` | Next to the file they protect; last three kept |
| Log, one JSONL file per day | `Documents\KStudio One\logs\` | Visible, copyable, and syncable if he puts the folder in Drive |
| Exports | `Documents\KStudio One\exports\` | His own folder, not a hidden app folder |
| Recent Works files | `Documents\KStudio One\recent\` | One file per export, so "Save again" works after a restart |

The split is deliberate: the database is the app's index and queue and belongs
with the app; the folder he may want to open, back up or sync is in Documents.

Recent Works moved on 24 December: the desktop writes each export to
`Documents\KStudio One\recent`, records a row in `recent` (path, size, SHA-256),
keeps the newest fifty and deletes the files that fall off. The web build keeps
IndexedDB unchanged; `packages/app/src/lib/recent.ts` is one facade with two
backs, and `apps/desktop/src/main.tsx` installs the desktop one.

Settings are in the database as one row of JSON, mirrored into `localStorage`
under `kstudio-pro.settings.v1`. The UI reads settings synchronously in a dozen
places, so the desktop entry point loads the database copy into localStorage
once, before the first paint, and every save writes to both. A first run with
nothing in the database writes what localStorage already has up to it, so
nothing is lost in either direction.

## 2. Schema and migrations

`PRAGMA user_version` is the version. Migrations are forward only, additive, and
each one runs in a transaction. The files are
`apps/desktop/src-tauri/migrations/00N_*.sql`; `db.rs` embeds them at compile
time so a missing file is a build error, not a runtime surprise.

- **v1** `meta`, `recent`
- **v2** `log_state`, `log_batches` (the pusher's bookkeeping)
- **v3** `history` (one row per exported file)

Before any migration the database is copied, the WAL is folded in first, and the
copy is opened read-only and put through `PRAGMA integrity_check`. A copy that
fails the check stops the start-up rather than being trusted.

What keeps user data safe across an upgrade, in order of what actually does the
work:

1. the installer never touches `%LOCALAPPDATA%\in.kstudio.pro` or
   `Documents\KStudio One`, and neither is in the uninstaller's delete list;
2. every migration has a verified copy taken first;
3. the schema is additive, so an older build can still read a newer file;
4. a build that meets a newer `user_version` opens the database read-only and
   says so instead of migrating down;
5. the log lives in its own files, so a broken database never costs unsent
   entries.

**Rollback.** Inno has no version check of its own, so `installer/kstudio-one.iss`
refuses to install an older version over a newer one unless it is run with
`/FORCEDOWNGRADE`. A real rollback means reinstalling the previous build, and
point 4 is what makes that safe: the older app reads, does not write.

`python3 scripts/desktop/check-db.py` runs the real SQL files through a fresh
install, a v1 to v3 upgrade, a deliberately broken migration, and a restore from
the pre-migration copy. It passes.

## 3. The log

One line per event, JSONL, file named `kstudio-YYYY-MM-DD.jsonl`:

```json
{"v":1,"seq":41,"id":"<uuid>","ts":1798057781822,"level":"info","kind":"app.open",
 "fields":{"build":"desktop"},"prev":"<hash of entry 40>","hash":"<sha256 of the entry above>"}
```

- `seq` is monotonic per device and is the only thing the pusher needs.
- `prev` and `hash` make the file a hash chain: an edited line breaks the chain.
- A correction is a new line that names the old one. A redaction is a
  `log.redaction` line naming its target, plus a redaction record at the Worker
  that clears the payload. Nothing else may change a line.
- Cap: 100 MB or 30 days, oldest files first, and the drop is itself a
  `log.drop` line so a reader can tell "quiet" from "lost".
- A torn last line (power loss mid-write) is skipped on read, never fatal.

If the database loses its bookkeeping, the chain is recovered from the last line
on disk rather than restarting at zero.

## 4. The push, through a Worker

D1 has no endpoint a desktop app can call, and the app must never hold a
Cloudflare credential. So the app calls one Worker, which holds the binding.

`POST /v1/logs`, `Authorization: Bearer <device token>`:

```json
{"schema":1,"device_id":"<uuid>","batch_id":"<uuid>",
 "entries":[{"v":1,"seq":41,"id":"...","ts":...,"level":"info","kind":"app.open",
             "fields":{...},"prev":"...","hash":"..."}]}
```

Response:

```json
{"accepted":[41,42],"duplicate":[40],"rejected":[{"seq":7,"reason":"bad entry"}],
 "rows_written_today":812,"daily_cap":20000,"server_time":"..."}
```

- **Idempotent.** The primary key is `(device_id, entry_id)` and inserts are
  `INSERT OR IGNORE`, so a re-sent batch inserts nothing and is reported as
  `duplicate`. The app moves its cursor to the highest acknowledged sequence, so
  a lost response costs nothing.
- **Offline for a week.** Nothing is lost up to the cap. On reconnect the app
  pushes oldest first, 500 entries per request, one request in flight, backing
  off from one minute to thirty.
- **Budget.** D1 free allows 100,000 rows written and 5 million read per day, 500
  MB per database, 5 GB per account, 10 databases; Workers free allows 100,000
  requests a day at 10 ms CPU (Cloudflare docs, read 24 Dec 2026). His standing
  rule is to set a budget before using D1, and the AVO build was capped at
  20,000 a day, so this defaults to `daily_cap = 20000` per device, enforced in
  both places. A unique index makes each entry two rows written, so 20,000
  entries is about 40,000 rows and still inside the free allowance.
- **Auth.** A per-device token, stored server-side only as a SHA-256, with an
  `active` flag as a kill switch. A fresh install has no token, so the first time
  it has something to send it asks `POST /v1/enroll` for one; the Worker mints a
  device id and a 64-character token and keeps only the hash. Enrolment is open,
  so it is rate limited to five devices per address per day rather than gated by
  a secret the app would have to carry. Nothing personal goes with it: a made-up
  label and the app version.
- **Where it runs.** In Rust, on its own thread. The webview's CSP stays locked
  to `self`, `blob:`, `data:` and IPC, so no origin is opened for the push.

The first deploy of the Worker, with the commands and what was run locally
against the D1 simulation, is in `docs/worker-deploy.md`.

## 5. What is wired, and what is not

Wired and checked here:

- SQLite with three migrations, the backup, the read-only guard, and the
  procedure checked by `check-db.py` against real SQLite.
- The append-only log with the hash chain, the cap, and recovery of the chain.
- The pusher: batching, cursor, retry and backoff, daily budget, idempotent
  contract.
- The Worker and its schema, with 7 tests against a fake D1 that models the
  primary key and the per-statement change count (`node --test`).
- The Inno script: fixed AppId, per-user install, WebView2 prerequisite, data
  outside the uninstaller's reach, older-version refusal, and removal of a
  stale NSIS entry.
- The CI job that installs, upgrades over itself, uninstalls, and asserts the
  database and the log are still there.

Not wired, and named so it is not mistaken for done:

- **The Rust has not been compiled.** There is no Rust toolchain in the
  environment this was written in, so `cargo build` has never run over it. The
  SQL and the Worker logic were run; the Rust was not.
- **The installer has not been built or run.** No Inno Setup, no Windows, no
  cargo. The script is written and reviewed, not proven. It fetches Microsoft's
  own WebView2 bootstrapper at install time when the runtime is missing, rather
  than carrying the runtime or shipping a 150 MB vendor file in the repo.
- **Where the token is kept.** In the app's own database, not in the Windows
  Credential Manager. That is a real gap and it is named here rather than
  glossed: the token can only append log rows for its own device, it cannot
  read, and the Worker can switch it off, but a person with the file could
  still use it until that happens. Moving it behind DPAPI is the next hardening
  step and it is not written.
- **An enrol screen.** Enrolment happens by itself on the first push. There is
  no UI for it, and no way to see the device id outside the log.
- **Privacy wording.** The README badge says "no backend". With a push there is
  a backend, optional. The log carries no image data, but file names and module
  names do leave the machine; full paths should be redacted to file names
  before the first real push.
- **Settings** are in the database and mirrored in localStorage; the web build
  keeps localStorage only.
- **The auto-updater** is not wired, and is not part of this change.
