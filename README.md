<p align="center"><img src="docs/assets/banner.svg" alt="KStudio One" width="100%"></p>

<p align="center"><img src="docs/assets/badges.svg" alt="100% local, offline-capable, no backend, GPL-3.0" height="40"></p>

KStudio One is a photo toolkit that runs entirely on your device. One shared interface ships two ways: a static web app (Vite) and a Windows desktop app (Tauri 2). Photos never leave your machine.

<p align="center"><img src="docs/assets/features.svg" alt="KStudio One modules" width="100%"></p>

## Features

- **Passport Studio**: exact ID photo sizes, 300 DPI print sheets.
- **Watermark Studio**: text or logo marks applied to a whole set.
- **FrameLab** and **Poster Maker**: event frames, posters and invitations from templates.
- **ID Studio**: ID card design with a live preview.
- **BG Removal Plus**: background removal for up to 10 photos at once, with a model picker.
- **Vectorize**: image to editable layered SVG.
- **Media Downloader**: desktop only. The web build shows a notice.
- **Recent Works**: saved locally in IndexedDB. Settings are saved in localStorage.
- **Formats**: HEIC and TIFF decoding, lossless PNG export.

## Models

Background removal and face detection run in the browser with ONNX Runtime Web (wasm, Web Worker) and MediaPipe. Model sizes below were measured from the files or from the hashes pinned in the code.

| Model | Used for | Size | Delivery | Licence |
|---|---|---|---|---|
| MODNet Q8 | BG removal, portraits (fast) | 6.6 MB | in the repo | Apache-2.0 |
| Refined MODNet | BG removal, portraits | 26.0 MB | bundled in the web build, not in git | Apache-2.0 |
| U2Net Human (default) | BG removal, people | 176.0 MB | downloaded on first use, SHA-256 checked, cached | Apache-2.0 |
| U2Net Full | BG removal, general objects | 176.0 MB | downloaded on first use | Apache-2.0 |
| ISNet General | BG removal, sharper edges | 178.6 MB | downloaded on first use | Apache-2.0 |
| MediaPipe Face Landmarker | Face detection (Passport) | 3.8 MB | bundled in the web build, not in git | Apache-2.0 |

BiRefNet-lite and BEN2 (both MIT) are listed in the code but switched off: the half-precision models did not finish in the browser engine within 90 seconds.

Licences were read from the upstream projects (MODNet, U-2-Net, DIS and MediaPipe repositories, all Apache-2.0). The U2Net and ISNet files are fetched from third-party Hugging Face mirrors that carry no licence tag of their own, so the upstream Apache-2.0 licence is the one that applies. MODNet quality is best on portraits.

## Quick start

Requires Node.js 20+ and npm 10+. Desktop builds also need Rust (stable, MSVC) and WebView2.

```bash
npm install
npm run dev:web        # http://localhost:5173
npm run build:web      # static site in apps/web/dist
npm run build:desktop  # NSIS and MSI installers
npm run typecheck
```

No environment variables, keys or backend are needed to build.

## Desktop on Windows

The desktop build is Tauri 2 with a Rust core, packaged as an NSIS installer
(the default NSIS target, which is the only Windows installer this project
ships), with a local SQLite database and an offline log that pushes to
Cloudflare D1 through a Worker when the network is back.

- **Data:** `kstudio.db` in `%LOCALAPPDATA%\in.kstudio.pro`, exports, Recent
  Works files and logs in `Documents\KStudio One`. Migrations are forward only
  and a verified copy is taken before each one; the uninstaller never touches
  user data.
- **Recent Works:** one file per export plus a row in the database (path, size,
  SHA-256), newest fifty kept, so the list survives a cleared webview, an
  uninstall and a restart. The web build keeps IndexedDB.
- **Settings:** one JSON row in the database, mirrored into localStorage before
  the first paint, written to both on every save.
- **Enrolment:** the first push asks the Worker for a device token; nothing to
  paste, no account.
- **Log:** append-only JSONL with a hash chain, capped at 100 MB or 30 days,
  pushed in idempotent batches with a 20,000 row daily budget.
- **Installer:** `npm run build:desktop -- --bundles nsis` writes
  `KStudio One_<version>_x64-setup.exe` under
  `apps/desktop/src-tauri/target/release/bundle/nsis`. The "Windows installer
  (NSIS)" workflow runs that on a Windows runner, then installs the result,
  opens the app, proves its window is really visible on screen and uninstalls
  it. `installer/kstudio-one.iss` and `scripts/desktop/package-inno.ps1` are
  kept for reference only: the project ships the default NSIS installer.

What is not wired yet is listed at the end of `docs/desktop-data.md`: the tauri
wiring has not been compiled, the installer has not been built, and the device
token sits in the app's database rather than the Windows Credential Manager. What has actually been run is in
`docs/desktop-verify.md`.

## Build the Windows installer again

On any Windows 10/11 machine with Node 20+, Rust (stable, MSVC) and the
WebView2 runtime:

```powershell
npm ci
npm run build:desktop -- --bundles nsis
# apps/desktop/src-tauri/target/release/bundle/nsis/KStudio One_<version>_x64-setup.exe
```

Without a Windows machine, run the "Windows installer (NSIS)" workflow on the
branch (`gh workflow run windows-installer-nsis.yml`), which builds the same
installer, installs it, opens it, screenshots it and uninstalls it, and uploads
the exe, its SHA-256 and the evidence as the `kstudio-one-windows-nsis`
artifact. `scripts/desktop/check-nsis.ps1` is that install-and-open proof; it
can be run on its own after a local build.

## Project layout

```
packages/ui     design system, theme, shells
packages/app    modules, routing, shared screens
apps/web        Vite entry and browser adapter
apps/desktop    Vite entry, Tauri adapter, src-tauri (Rust)
```

Web and desktop share all visible code. Anything that needs the file system or native APIs sits behind one `Platform` interface.

## Licence

Copyright (C) 2026 Lakshan I R. Released under the [GNU General Public Licence v3.0](LICENSE).

Bundled and downloaded components use Apache-2.0, MIT, ISC, Unlicense and SIL OFL-1.1 licences (ONNX Runtime Web, React and heic2any and utif2 are MIT, MediaPipe tasks-vision is Apache-2.0, lucide-react is ISC, imagetracerjs is Unlicense, the Inter font is OFL-1.1). All are compatible with GPL-3.0. No incompatible licence was found.

---

<div align="center">
<img src="docs/assets/footer.svg" alt="" width="100%" />
</div>

## Meshsmith (KStudio One, 24 Dec 2026)

A fifth Photos tool, in the same shell as the others: a photo becomes a mesh
gradient, entirely on the device. Tile id `meshsmith`, screen
`packages/app/src/features/modules/MeshsmithScreen.tsx`, renderer
`packages/app/src/lib/mesh.ts` (no DOM in the maths, so preview, export and a
headless render share one implementation), API client `packages/app/src/lib/meshApi.ts`.

The photo never leaves the device: colours are read from it through a canvas in
the webview, and only palettes, gradient settings and export records go to the
backend. The API contract is in `docs/meshsmith-api.md`; the desktop build calls
`https://kstudioplus.pages.dev/api/meshsmith`, which answers CORS for exactly this
reason, and signs in with the account key (Bearer, stored in the app).

The styles the tool needs that are not in the shared Tailwind preset live at the
end of `apps/desktop/src/index.css` and `apps/web/src/index.css` (`.ks-mesh-*`).
