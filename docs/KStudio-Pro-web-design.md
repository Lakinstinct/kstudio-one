# KStudio One, web design (as built)

Scope: what exists in the web build today (test version, Dec 3 2026). Source of truth is the code in `packages/ui` (tokens, components) and `packages/app/src/features` (screens). Nothing here is a plan. Things not built are listed at the end.

## 1. Layout
- Shell: `WebShell` (browser) and `DesktopShell` (desktop) in `packages/ui/src/shell`. Left sidebar with Home, then PHOTOS (Passport Studio, Watermark Studio, FrameLab, Poster Maker, ID Studio), then TOOLS (Media Downloader, BG Removal Plus, Vectorize), then Recent Works and Settings at the bottom. Top-right button cycles the theme.
- Module screens use one shared two-pane `Layout` (`lib/kit.tsx`): left = live canvas stage, right = a card with the controls. Page header = title + one-line subtitle.
- Routing is hash based (`#/passport`, `#/watermark`, ...).

## 2. Tokens (`packages/ui/tailwind preset`, `src/styles/tokens.css`)
- Colours through CSS variables, light and dark. Light: bg 248 243 234 (warm paper), surface 255 252 246, label 28 26 23, blue 0 102 214, green 18 121 58, red 209 43 33, orange 255 138 31. Dark: bg 0 0 0, surface 28 28 30, blue 0 113 227.
- Type: system stack (SF, Inter, Segoe UI). Sizes caption 11, footnote 13, callout 14, body 15, headline 17, title3 20, title2 22, title1 28, large 34.
- Radius: chip 6, input 10, btn 12, card 16, sheet 20. Minimum tap target 44 px (`min-h-tap`).
- Motion: ease-out (.22,1,.36,1), sheet (.32,.72,0,1), spring (.34,1.56,.64,1); durations 80 to 480 ms; `rise` entrance animation.

## 3. Components
Button (primary, secondary, accent, danger), IconButton, PillTabs, Card, SectionLabel, Chip, Spinner, Toggle (switch, label is an aria-label only), Slider (label + value), ListGroup/ListRow, Toast, ThemeCycleButton. App-level helpers in `packages/app/src/lib/kit.tsx`: FilePick, PickButton, Stage, Layout, Field, useBitmaps, usePreview, useExporter. Model choice: `lib/ModelPicker.tsx`.

## 4. Screens
- **Home**: greeting, festival line, module tiles.
- **Passport Studio**: 6 steps, see section 5.
- **Watermark Studio**: up to 10 photos. Mode tabs, Text, Logo (optional), Text size, Logo size, Opacity, Rotation, Spacing (tile mode), Colour. Lossless PNG at full size.
- **FrameLab**: template tabs, Caption, Frame colour, Border, Corners. 300 DPI lossless PNG.
- **Poster Maker**: template tabs, Title, Subtitle, Date and place, Size, Accent colour, Zoom, Move left/right, Move up/down. PNG export.
- **ID Studio**: CR80 85.6x54 mm, Front/Back tabs. Organisation, Name, Role or class, ID number, Phone, Address (back), Return note (back), Colour.
- **Vectorize**: preset tabs, Colours (2 to 64), Longest side (200 to 2000). Output is SVG (imagetracerjs). "The web tool is the simple version."
- **BG Removal Plus**: model picker, then the import, processing and editor views (compare slider, zip export).
- **Media Downloader**: desktop-only screen (explains why it is not on the web). File is the integrator's.
- **Recent Works**: exports kept in IndexedDB.
- **Settings**: Appearance (theme), Defaults (Passport country, print paper, poster size, watermark text, BG model), Privacy (keep exports in Recent Works), About. Stored in localStorage `kstudio-pro.settings.v1`.

## 5. Passport Studio, 6 steps
Step bar (rounded pills, active = blue): 1 Upload, 2 Size, 3 Crop & colour, 4 Background, 5 Print layout, 6 Download. Steps after 1 are disabled until a photo is loaded. Back and Next buttons in the card.
1. **Upload**: JPG, PNG, WebP, TIFF, HEIC. Shows name and pixel size. Change photo, Clear.
2. **Size**: India 35x45 (default), India 51x51, USA 51x51, UK/Schengen 35x45, China 33x48, Canada 50x70, Saudi 40x60, Malaysia 35x50, Australia 35x45. Shows mm and 300 DPI pixels (35x45 = 413x531).
3. **Crop & colour**: toggles for Auto crop (face based), Auto alignment (levels the eye line), Auto colour (exposure and white balance). Status line (tilt angle, head height estimate, exposure change). Run auto again, hold-to-see-original. Manual: Extra rotation (-15 to 15), Zoom, Move left/right, Move up/down, Brightness, Contrast, Colour, Reset. Touching a crop slider stops auto crop from overriding it.
4. **Background**: model picker (U2Net Human default, U2Net Full, MODNet Q8; Optional: ISNet General, Refined MODNet, BiRefNet-lite and BEN2 shown as unavailable), "Remove background and frame", cut-out toggle, background colour.
5. **Print layout**: true-size sheet on 4x6, 5x7 or A4, portrait or landscape chosen for the most photos, 1 mm gap, 3 mm margin, cut borders, copy count, Print (forces the paper size in the print dialog).
6. **Download**: single photo PNG, sheet PNG.

## 6. Behaviour
- Everything runs in the browser. Models: MODNet Q8 and Refined MODNet are in the site; U2Net, ISNet download from Hugging Face on first use, are checked by SHA-256 and cached (Cache API). Face detection uses MediaPipe Face Landmarker files served from the site (`mediapipe/`).
- Heavy BG inference runs in a Web Worker; face detection and colour correction run on the page thread.
- Exports are lossless PNG at 300 DPI pixel size.

## 7. Not built or not verified
- Windows build (integrator's work). Tamil text in canvas, Safari, Firefox, phone layouts, real printer paper-size forcing: untested.
- BiRefNet-lite and BEN2: not available (half-precision models did not finish in the browser engine).
- Step flows for Watermark and FrameLab: not built (single screen). Per-module settings sections: not built yet.
- JPEG and PDF export for the Passport sheet, 300 DPI metadata: not built.
- Toggles show their label only to screen readers outside the Passport step 3.
