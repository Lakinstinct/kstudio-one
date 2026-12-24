# Meshsmith API

The Meshsmith tool inside KStudio One can be driven without the UI. This is the
contract for that: palettes, gradient settings and export history, per KStudio
account.

Base URL: `https://<your KStudio host>/api/meshsmith` (same origin as the app).

The desktop build calls `https://kstudioplus.pages.dev/api/meshsmith` from its own
origin, so the API answers CORS preflights and sends
`access-control-allow-origin: *`. That is safe here because the credential is a
Bearer key, never a cookie: a caller from another origin still needs the key.

**The photo never leaves the device.** Every endpoint here takes colours and
settings, never an image. The app reads the colours from the photo in the browser
and sends only the resulting hex list. If you are driving the API from a script,
do the same: extract the palette on your side and post the colours.

## Authentication

A KStudio account is an email plus a key. The key is returned once, when the
account is created, and is stored server-side only as a SHA-256 hash.

```
Authorization: Bearer ks_ms_<32 hex characters>
```

`/health`, `/schema` and `POST /generate` without `save` need no account. Every
read or write of saved data needs one.

## Responses

Every response is JSON with `ok: true` or `ok: false`.

```json
{ "ok": true, ... }
{ "ok": false, "error": { "code": "invalid_colours", "message": "Give 1 to 10 hex colours." } }
```

Errors use 400 for bad input, 401 for a missing or wrong key, 404 for a record
that is not on this account, 405 for a wrong method, 409 for a duplicate account
and 503 when the database binding is missing.

## Endpoints

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| GET | `/health` | no | Service name, version, storage backend, server time. |
| GET | `/schema` | no | Styles, shapes, built-in presets, limits, endpoint list. |
| POST | `/accounts` | no | Create an account from an email. Returns the key once. |
| POST | `/accounts/session` | no | Sign in with email + key. Returns the account. |
| GET | `/accounts/me` | yes | The account behind the key. |
| GET | `/palettes` | yes | Saved palettes, newest first, up to 200. |
| POST | `/palettes` | yes | Save a palette: `{ name, colours[], source? }`. |
| GET | `/palettes/{id}` | yes | One palette. |
| DELETE | `/palettes/{id}` | yes | Delete one palette. |
| GET | `/gradients` | yes | Saved gradients, newest first, up to 200. |
| POST | `/gradients` | yes | Save a gradient: `{ name, spec }`. |
| GET | `/gradients/{id}` | yes | One gradient. |
| DELETE | `/gradients/{id}` | yes | Delete one gradient. |
| GET | `/exports` | yes | Export history, newest first, up to 200. |
| POST | `/exports` | yes | Record an export: `{ width, height, scale, bytes, file_name?, style?, shape?, gradient_id? }`. |
| POST | `/generate` | no (yes if `save: true`) | Turn a palette into a complete, reproducible gradient spec. |

## The gradient spec

The same object the app renders and saves.

```json
{
  "colours": ["#EB4679", "#051681", "#EE7F7D", "#265BC9"],
  "points": [{ "x": 0.2, "y": 0.3 }, { "x": 0.7, "y": 0.4 }],
  "style": "sharp",
  "shape": "Rows",
  "warp": 0.4,
  "warpSize": 1,
  "noise": 0.08,
  "seed": 4211,
  "width": 648,
  "height": 648,
  "scale": 1
}
```

- `colours` 1 to 10 hex colours. `#rgb` and `#rrggbb` both accepted, returned uppercase.
- `points` one `{x,y}` per colour in 0..1; omit and the server places them the way the app does.
- `style` one of `sharp`, `soft`, `mesh-static`, `mesh-grid`, `simple`.
- `shape` one of the 14 warp shapes listed by `/schema` (`Rows` is the default).
- `warp` 0 to 1.5, `warpSize` 0 to 3, `noise` 0 to 0.15.
- `seed` any integer; the same seed and the same settings give the same image.
- `width` and `height` 1 to 10000; `scale` 1 to 4. Output is capped at 8192 px a side.

`/generate` also returns `output: { width, height }` with the scale applied and
the cap in place, and a `notes` array for anything it had to correct.

Rendering happens on the client with the same renderer the app uses
(`packages/app/src/lib/mesh.ts`, `renderPixels`). The API does not rasterise, so
there is one renderer and no drift between the API and the UI.

## Examples

```bash
# 1. what the service accepts
curl -s https://kstudioplus.pages.dev/api/meshsmith/schema | jq '.styles, .limits'

# 2. create an account (once; keep the key)
curl -s -X POST https://kstudioplus.pages.dev/api/meshsmith/accounts \
  -H 'content-type: application/json' \
  -d '{"email":"you@example.com"}' | jq '.account, .key'

# 3. a palette -> a gradient spec, and save it in the same call
curl -s -X POST https://kstudioplus.pages.dev/api/meshsmith/generate \
  -H "authorization: Bearer $KS_KEY" -H 'content-type: application/json' \
  -d '{"palette":["#0F2F65","#E687D8","#347BD1","#6890E2"],"style":"soft","shape":"Waves","width":1600,"height":900,"save":true,"name":"Evening"}' | jq '.gradient'

# 4. save a palette and list what is saved
curl -s -X POST https://kstudioplus.pages.dev/api/meshsmith/palettes \
  -H "authorization: Bearer $KS_KEY" -H 'content-type: application/json' \
  -d '{"name":"Wedding warm","colours":["#8C1D2B","#E8C07A","#3B2A2A"],"source":"photo"}'

curl -s https://kstudioplus.pages.dev/api/meshsmith/palettes \
  -H "authorization: Bearer $KS_KEY" | jq '.palettes[] | {id, name, colours}'

# 5. record an export so it shows in the history
curl -s -X POST https://kstudioplus.pages.dev/api/meshsmith/exports \
  -H "authorization: Bearer $KS_KEY" -H 'content-type: application/json' \
  -d '{"width":1600,"height":900,"scale":2,"bytes":481233,"file_name":"image-mesh-gradient.png","style":"soft","shape":"Waves"}'
```

## What the database stores

Defined in `db/meshsmith.sql`.

| Table | Columns | Holds |
| --- | --- | --- |
| `ms_account` | `id, email, created_at` | One row per KStudio account. |
| `ms_api_key` | `key_hash, account_id, label, created_at, last_used_at` | The SHA-256 hash of each key. The key itself is never stored. |
| `ms_palette` | `id, account_id, name, colours (JSON), source, created_at` | Saved palettes. |
| `ms_gradient` | `id, account_id, name, spec (JSON), style, shape, colours (JSON), created_at` | Saved gradients. |
| `ms_export` | `id, account_id, gradient_id, file_name, width, height, scale, style, shape, bytes, created_at` | One row per export: size, settings and byte count, not the file. |

There is no table, column or blob for image data. An export record is a line of
text about a file that was written to the user's own device.

## Rate and size limits

- 200 rows returned per list; the newest first.
- Names are cut at 80 characters, file names at 120, `source` at 40.
- One account per email. Keys do not expire; there is no rotation endpoint yet.
