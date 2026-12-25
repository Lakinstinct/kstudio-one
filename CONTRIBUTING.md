# Contributing to KStudio One

KStudio One is a single-owner project. The owner merges; everyone else works on
a branch and opens a pull request.

## Branches

- `main` is the release line. It moves when the owner merges.
- Work on a topic branch: `desktop/sqlite-migrations`, `worker/d1-runbook`.
- One topic per pull request, and say in the body what you ran.

## Before you open a pull request

```bash
npm ci
npm run typecheck          # every workspace
npm run build:web          # the static web build must compile
```

The desktop build (`npm run build:desktop`) needs Rust and the Tauri CLI, so it
is not expected on every machine. If you touched `apps/desktop`, say in the
pull request whether you built it and on what.

## What goes where

- `apps/web`: the static web app (Vite).
- `apps/desktop`: the Tauri 2 desktop shell.
- `packages/app`, `packages/ui`: shared interface and components.
- `workers/log-sync`: the Cloudflare Worker that receives log pushes, with its
  D1 migrations in the same folder.
- `installer`: the Windows installer and its exercises.
- `docs`: runbooks and notes.

## Rules that matter here

- **Photos never leave the machine.** Anything that would send image data
  anywhere is a design change, not a feature.
- **No backend for the app itself.** The Worker only receives logs.
- **Pinned versions.** Dependencies carry exact or caret-pinned versions that
  have been built against; do not float them.
- **English only** in the codebase and the UI.
- **Licence stays GPL-3.0.** Contributions come in under the same licence.

## Commits

Imperative subject, short. The body says why. Reference the screen or the
workspace you touched when it helps review.
