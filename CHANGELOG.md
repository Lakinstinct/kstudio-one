# Changelog

Notable changes to KStudio One. The app version lives in `package.json`
(currently 0.1.0, pre-release).

## [Unreleased]

### Added
- Worker deployment configuration, D1 migrations and a first-deploy runbook,
  proved against the local simulation.
- Installer exercises for downgrade and stale NSIS, and WebView2 fetched at
  install time.
- Desktop settings stored in the database, with devices enrolling themselves for
  the log push.
- Recent Works as files with database rows, covered by the typecheck.
- SQLite with forward-only migrations, an append-only log, and the D1 push path.

## [0.1.0]

- First public source: the KStudio One interface as a static web app (Vite) and a
  Windows desktop app (Tauri 2), sharing one set of packages.
- Modules: Passport Studio, Watermark Studio, FrameLab, Poster Maker, ID Studio,
  BG Removal Plus, Vectorize, Media Downloader (desktop only), Recent Works.
- On-device models: ONNX Runtime Web for background removal and face detection,
  MediaPipe for faces. Nothing is uploaded.
