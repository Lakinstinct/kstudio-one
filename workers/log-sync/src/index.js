// KStudio One: the Worker in front of D1.
//
// D1 has no public endpoint a desktop app can call, so this Worker is the only
// thing that talks to it, and the app never holds a Cloudflare credential.
//
// The contract is idempotent by design: every entry carries an id, the primary
// key is (device_id, entry_id), inserts are INSERT OR IGNORE, and the response
// says which sequences were new and which the server already had. A lost
// response therefore costs nothing.

const MAX_BATCH = 1000;
const DEFAULT_DAILY_CAP = 20000;
// One address may enrol a handful of machines a day. A studio with three
// computers is fine; a script minting tokens is not.
const MAX_ENROLL_PER_IP_PER_DAY = 5;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/v1/health') {
      return json({ ok: true, service: 'kstudio-log-sync' });
    }
    if (request.method === 'POST' && url.pathname === '/v1/enroll') {
      try {
        return await enroll(request, env);
      } catch (err) {
        return json({ error: 'server error', detail: String((err && err.message) || err) }, 500);
      }
    }
    if (request.method === 'POST' && url.pathname === '/v1/logs') {
      try {
        return await push(request, env);
      } catch (err) {
        return json({ error: 'server error', detail: String((err && err.message) || err) }, 500);
      }
    }
    return json({ error: 'not found' }, 404);
  },
};

// A device enrols itself the first time it has something to send, and gets a
// token that can only ever append rows for that one device. There is no account
// and no personal detail: a random label at most.
async function enroll(request, env) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }
  if (body.schema !== undefined && body.schema !== 1) {
    return json({ error: 'unsupported schema' }, 400);
  }

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = await sha256(ip);
  const used = await env.DB
    .prepare('SELECT count FROM enroll_usage WHERE ip_hash = ?1 AND day = ?2')
    .bind(ipHash, day)
    .first();
  const already = (used && used.count) || 0;
  if (already >= MAX_ENROLL_PER_IP_PER_DAY) {
    return json({ error: 'too many devices from this address today', cap: MAX_ENROLL_PER_IP_PER_DAY }, 429);
  }

  const id = crypto.randomUUID();
  const token = randomToken();
  const label = String(body.label || '').slice(0, 80);

  await env.DB.batch([
    env.DB
      .prepare(
        'INSERT INTO devices (id, label, token_hash, active, daily_cap, created_at)' +
          ' VALUES (?1, ?2, ?3, 1, ?4, ?5)',
      )
      .bind(id, label, await sha256(token), DEFAULT_DAILY_CAP, Date.now()),
    env.DB
      .prepare(
        'INSERT INTO enroll_usage (ip_hash, day, count) VALUES (?1, ?2, ?3)' +
          ' ON CONFLICT(ip_hash, day) DO UPDATE SET count = excluded.count',
      )
      .bind(ipHash, day, already + 1),
  ]);

  return json({ device_id: id, token, daily_cap: DEFAULT_DAILY_CAP });
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function push(request, env) {
  const token = bearer(request);
  if (!token) return json({ error: 'missing token' }, 401);

  const device = await env.DB
    .prepare('SELECT id, active, daily_cap FROM devices WHERE token_hash = ?1')
    .bind(await sha256(token))
    .first();
  if (!device || !device.active) return json({ error: 'unknown device' }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (!body || body.schema !== 1) return json({ error: 'unsupported schema' }, 400);
  const entries = Array.isArray(body.entries) ? body.entries : null;
  if (!entries || entries.length === 0) return json({ error: 'no entries' }, 400);
  if (entries.length > MAX_BATCH) return json({ error: 'batch too large', max: MAX_BATCH }, 413);

  const day = new Date().toISOString().slice(0, 10);
  const cap = device.daily_cap == null ? DEFAULT_DAILY_CAP : device.daily_cap;
  const used = await env.DB
    .prepare('SELECT rows FROM usage WHERE device_id = ?1 AND day = ?2')
    .bind(device.id, day)
    .first();
  const already = (used && used.rows) || 0;
  if (already >= cap) {
    return json({ error: 'daily budget spent', cap, rows: already }, 429);
  }

  const kept = [];
  const rejected = [];
  for (const entry of entries) {
    const seq = Number(entry && entry.seq);
    const id = entry && entry.id;
    if (!Number.isInteger(seq) || seq <= 0 || typeof id !== 'string' || id.length === 0) {
      rejected.push({ seq: Number.isFinite(seq) ? seq : 0, reason: 'bad entry' });
      continue;
    }
    kept.push(entry);
  }

  const inserts = kept.map((entry) =>
    env.DB
      .prepare(
        'INSERT OR IGNORE INTO log_entries' +
          ' (device_id, entry_id, seq, ts, level, kind, payload, hash, received_at)' +
          ' VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)',
      )
      .bind(
        device.id,
        entry.id,
        Number(entry.seq),
        Number(entry.ts) || 0,
        String(entry.level || 'info'),
        String(entry.kind || ''),
        JSON.stringify(entry.fields == null ? {} : entry.fields),
        String(entry.hash || ''),
        Date.now(),
      ),
  );

  const results = inserts.length ? await env.DB.batch(inserts) : [];
  const accepted = [];
  const duplicate = [];
  results.forEach((result, index) => {
    const seq = Number(kept[index].seq);
    const changes = result && result.meta ? result.meta.changes || 0 : 0;
    if (changes > 0) accepted.push(seq);
    else duplicate.push(seq);
  });

  // Redaction is the one mutation an append-only log allows, and it only ever
  // clears a payload: the fact that a line existed stays.
  const targets = kept
    .filter((entry) => entry.kind === 'log.redaction' && entry.fields && entry.fields.target)
    .map((entry) => String(entry.fields.target));
  if (targets.length) {
    await env.DB.batch(
      targets.map((target) =>
        env.DB
          .prepare('UPDATE log_entries SET payload = NULL, redacted = 1 WHERE device_id = ?1 AND entry_id = ?2')
          .bind(device.id, target),
      ),
    );
  }

  const rows = already + accepted.length;
  await env.DB
    .prepare(
      'INSERT INTO usage (device_id, day, rows) VALUES (?1, ?2, ?3)' +
        ' ON CONFLICT(device_id, day) DO UPDATE SET rows = excluded.rows',
    )
    .bind(device.id, day, rows)
    .run();

  return json({
    accepted,
    duplicate,
    rejected,
    rows_written_today: rows,
    daily_cap: cap,
    server_time: new Date().toISOString(),
  });
}

function bearer(request) {
  const header = request.headers.get('authorization') || '';
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
