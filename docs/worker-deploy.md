# The log Worker: first deploy

The Worker in `workers/log-sync` is the only thing that talks to Cloudflare D1.
The desktop app talks to it over HTTPS, and never holds a Cloudflare credential.

Nothing here costs money. D1 free gives 100,000 rows written and 5 million read a
day, 500 MB per database, 5 GB per account and 10 databases; Workers free gives
100,000 requests a day at 10 ms CPU (Cloudflare's own limits pages, read 24
December 2026). The app is capped at 20,000 rows a day per device, so a hundred
installs would still sit under the free row limit.

## What is stored

- `devices`: one row per installed copy. The token itself is never stored, only
  its SHA-256, plus a made-up label and an `active` flag that is the kill switch.
- `log_entries`: the log lines, keyed by `(device_id, entry_id)`. Level, kind,
  a JSON payload, the client's hash, and when it arrived.
- `usage`: rows written per device per day, so the budget is enforced in one
  place.
- `enroll_usage`: enrolments per address per day, so open enrolment cannot be
  used to mint tokens in bulk.

What the payload carries is the app's business: no image data, and file paths
should be reduced to file names before the first real push. That is a decision
still open with him, and until it is made the push has no endpoint configured,
so nothing leaves a machine.

## First deploy

Run these in `workers/log-sync`. Steps 1 to 6 were run here against the local
simulation (`--local`), which is real SQLite and a real Worker runtime; steps 7
onwards need a Cloudflare account and have not been run from this machine.

1. `npm install`
2. `npx wrangler login` (a browser opens; no card is needed for the free plan)
3. `npx wrangler d1 create kstudio-logs` and copy the `database_id` it prints
4. Put that id in `wrangler.toml` in place of `REPLACE_WITH_THE_D1_ID`
5. `npm run db:migrate` to apply `migrations/0001_init.sql` to the real database
6. `npm run deploy`, which prints the Worker's address,
   `https://kstudio-log-sync.<account>.workers.dev`
7. `curl https://<address>/v1/health` should answer `{"ok":true,...}`
8. Enrol a test device:
   `curl -X POST https://<address>/v1/enroll -H 'content-type: application/json' -d '{"schema":1,"label":"first test"}'`
   It answers a `device_id` and a `token`. Keep both out of chat and out of any
   file that gets shared.
9. Push one batch with that token, twice, and check the second answer says
   `duplicate` rather than writing the rows again.
10. Look at what landed:
    `npx wrangler d1 execute kstudio-logs --remote --command "select count(*) from log_entries"`
11. Point the app at it: set `KSTUDIO_LOG_ENDPOINT` to `<address>/v1/logs` for a
    test build only. Without that variable the app logs to disk and stays quiet.

## What was actually run here

Against `wrangler dev --local` and a local D1:

- the migration applied cleanly (`0001_init.sql`, 6 statements);
- `GET /v1/health` answered ok;
- `POST /v1/enroll` answered a device id, a 64-character token and the cap;
- a two-entry batch was accepted, and the same batch again came back as
  `duplicate` with the row count unchanged;
- a push with no token got 401;
- five enrolments from one address in a day succeeded, and the sixth got 429;
- the local database then held 5 devices, 2 entries, 1 usage row and 1
  enrolment-count row, which is what those answers claim.

Not run: anything against a real Cloudflare account. There is no login here, and
nothing was deployed.

## Operating it

- **Revoke a device:** `npx wrangler d1 execute kstudio-logs --remote --command
  "update devices set active = 0 where id = '<device id>'"`. The next push from
  it gets 401 and the app stops trying until it is given a new token.
- **Lower a device's budget:** `update devices set daily_cap = 2000 where id = ...`
- **Watch it:** `npx wrangler tail` for live requests, and
  `select device_id, day, rows from usage order by day desc limit 20` for the
  budget in use.
- **Roll back the Worker code:** `npx wrangler rollback` returns to the previous
  deployment. The schema does not roll back with it, so migrations stay additive
  and old code keeps working against a newer table.
- **Recover data:** D1 keeps point-in-time history for 7 days on the free plan
  (30 on paid), and `npx wrangler d1 time-travel restore kstudio-logs
  --timestamp <iso>` restores to a moment. This is the last resort, not a plan.
- **Check the budget monthly:** the free caps are per day, so the only way to
  lose is a burst. `usage` answers that in one query.

## When something goes wrong

1. A push answers 401: the token is unknown or switched off. Check
   `select id, label, active from devices order by created_at desc limit 5`.
2. A push answers 429: the device has spent its day. That is the budget doing its
   job; raise it deliberately or leave it.
3. A push answers 413: the batch is over 1,000 entries. The app sends 500.
4. Enrolment answers 429: five machines from one address in a day. Wait, or enrol
   the rest from another address.
5. Nothing arrives at all: the app has no endpoint set, or the network is down.
   Both are silent by design; the log stays on disk either way.
