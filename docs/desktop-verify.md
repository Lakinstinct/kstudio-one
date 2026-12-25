# What has been run, and what has not

24 December 2026, KStudio One desktop. This file exists so nobody has to guess
which parts of the desktop work are proven and which are written but unproven.

## Run, with the output it produced

Environment: Linux, Rust 1.100.1, Node 22, Python 3.10, SQLite 3. No Windows, no
Inno Setup, no Tauri system libraries.

1. **The database procedure, against real SQLite**:
   `python3 scripts/desktop/check-db.py`

   ```
   fresh: 0 -> 3, tables present, a row written
   upgrade v1 -> v3 kept its row; backup kstudio-v1-...db
   failed migration refused as expected: duplicate column name: id
   failed migration: version stayed at 1, data intact, no partial table
   restore from the pre-migration copy brought the row back
   a database at v4 is newer than this build's v3, so it opens read-only
   all database checks passed
   ```

2. **The Rust storage layer, compiled and run** against rusqlite 0.32, ureq 2,
   sha2, uuid, serde_json. The three modules (`db.rs`, `logstore.rs`,
   `sync.rs`) were compiled as a library and driven by a small binary:

   ```
   1 fresh: version 3 read_only false
   2 newer schema: version 99 read_only true
   3 upgrade: version 3 rows kept 1 backups 1
   4 log: entries 3 last_seq 3
   5 enrolment: token obtained for device dev-1
   6 push: sent 4 acknowledged 4 cursor 4
   7 second push: nothing to send (cursor held)
   8 replay: acknowledged 4 cursor 4
   10 token kept for next start: true
   11 settings: Some("{\"watermarkText\":\"kept\"}")
   9 budget: push refused at the daily cap
   ```

   The push went to a local stand-in for the Worker: it enrols, sends with the
   token it was given, then reports the replay as duplicate.

3. **The shipped integration tests**: `apps/desktop/src-tauri/tests/storage.rs`,
   10 tests, all passing under `cargo test --test storage` in that same harness.
   In the real tree they run in the Windows job, where tauri compiles too. The
   three added on 24 December cover Recent Works: a round trip through the file,
   the fifty-record cap with its files deleted, and a name that tries to climb
   out of the folder.

3a. **The TypeScript, typechecked**: `npm ci` then `npm run typecheck` across all
   four workspaces, clean. And `npm run build:web`, which builds the shared app
   for the browser with the new Recent Works facade in it: 296 kB of app code,
   built in 9.45 s.

4. **The Worker**: `node --test test/push.test.mjs test/enroll.test.mjs` in
   `workers/log-sync`, 12 tests passing against a fake D1 that models the
   `(device_id, entry_id)` primary key, the per-statement change count and the
   enrolment rate limit.

5. **The Inno script**: not compiled. There is no Inno Setup here, so the Pascal
   in `installer/kstudio-one.iss` has been reviewed but never run through ISCC.
   What was checked: the workflow YAML parses, and both PowerShell scripts parse
   cleanly under PowerShell 7.4.6 (`Parser::ParseFile`, 644 and 232 tokens, no
   errors).

6. **The installer exercises** (`scripts/desktop/check-installer.ps1`): written,
   parsed, not run. They need a Windows runner, a built exe and Inno Setup.

7. **The Worker against a real D1**, locally: `wrangler d1 migrations apply
   --local` applied `0001_init.sql` in 6 statements, then `wrangler dev --local`
   answered health, minted a token on enrol, accepted a two-entry batch, reported
   the same batch as duplicate with the row count unchanged, refused a push with
   no token (401), and refused the sixth enrolment from one address in a day
   (429). The local database then held 5 devices, 2 entries, 1 usage row and 1
   enrolment row, which matches those answers. Commands are in
   `docs/worker-deploy.md`.

## Not run, and why

- **`cargo build` of the real desktop crate.** It needs the tauri crate and, on
  Linux, WebKitGTK and GLib development headers that this machine does not have.
  `paths.rs` and `lib.rs` (the tauri wiring) have therefore never been compiled.
  The three storage modules have, on their own.
- **`cargo test` inside the real crate.** Same reason. The test file itself was
  compiled and passed in the harness with only the crate name substituted.
- **The installer build and its three exercises** (install, upgrade, uninstall).
  Needs Windows and Inno Setup; that is what the workflow is for.
- **A push to real D1.** Needs a Worker deployment, a D1 database and a device
  row. Nothing was deployed.
- **The desktop bundle**: `tauri build` needs the same system libraries, so the
  desktop app itself has never been built here. The TypeScript compiles and the
  web bundle builds; the window does not.

## A bug this found

The first run of the backup path left `-wal` and `-shm` files beside every
backup copy, because the integrity check opened the copy in WAL mode. The copy
was still valid, but the folder looked like it held three files per backup. The
fix drops the sidecars after the check and prunes any whose database is gone,
and the re-run shows exactly one `.db` per backup. This is the kind of thing
only running it finds.

## 25 December 2026: the Windows run

The same workflow now builds the default NSIS installer and proves it. Run
51752514696, `windows-2022`, branch `meshsmith-tool`, all steps green:

- `cargo test` on the storage layer: passed (after the unterminated SQL string in
  `tests/storage.rs` was closed; the file had never compiled).
- `npm run build:desktop -- --bundles nsis`: built `KStudio One_0.2.0_x64-setup.exe`,
  3,060,106 bytes, sha256 `abbf66af466969a7ae8980c289bdced36cd84bf43f305dbe95fdba681b434479`.
- `scripts/desktop/check-nsis.ps1`: installer exit 0; uninstall entry "KStudio One
  0.2.0"; installed to `C:/Users/runneradmin/AppData/Local/KStudio One` with
  `kstudio-pro.exe` 6.2 MB, file version 0.2.0; the app started and stayed up with
  a window titled "KStudio One" at 1044x788 that Windows reported visible, six
  WebView2 processes running; a screenshot was captured; the app wrote 129 files
  under `%LOCALAPPDATA%/in.kstudio.pro`; the uninstaller exited 0 and left no
  files behind.
- The installer and the evidence are on the release `desktop-v0.2.0`.

Still unproven after this run: clicking through the tools inside the packaged app
(the runner has no interactive desktop), the background-removal model download on
first use, the auto-updater, and anything about how it behaves on his own machine.
