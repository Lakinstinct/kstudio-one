// The Worker's contract, tested against a fake D1 that models exactly the two
// things the real one guarantees: a primary key on (device_id, entry_id), and a
// per-statement "changes" count in the batch result.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const TOKEN = 'test-device-token';
const TOKEN_HASH = 'fdc2f4194f79710d879d596f606d94f5e85f07f53b42d2b13f2e9aeb74d78c39'; // sha256('test-device-token')

class FakeDb {
  constructor({ cap = 20000 } = {}) {
    this.cap = cap;
    this.entries = new Map();
    this.usage = new Map();
  }
  prepare(sql) {
    const db = this;
    return {
      sql,
      args: [],
      bind(...args) {
        this.args = args;
        return this;
      },
      first() {
        return db.first(this.sql, this.args);
      },
      run() {
        return db.run(this.sql, this.args);
      },
    };
  }
  async first(sql, args) {
    if (sql.startsWith('SELECT id, active, daily_cap FROM devices')) {
      return args[0] === TOKEN_HASH ? { id: 'dev-1', active: 1, daily_cap: this.cap } : null;
    }
    if (sql.startsWith('SELECT rows FROM usage')) {
      const key = args[0] + '|' + args[1];
      return this.usage.has(key) ? { rows: this.usage.get(key) } : null;
    }
    throw new Error('unhandled first: ' + sql);
  }
  async run(sql, args) {
    if (sql.startsWith('INSERT OR IGNORE INTO log_entries')) {
      const key = args[0] + '|' + args[1];
      if (this.entries.has(key)) return { meta: { changes: 0 } };
      this.entries.set(key, { payload: args[6], redacted: 0 });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('UPDATE log_entries SET payload')) {
      const key = args[0] + '|' + args[1];
      const row = this.entries.get(key);
      if (!row) return { meta: { changes: 0 } };
      row.payload = null;
      row.redacted = 1;
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('INSERT INTO usage')) {
      this.usage.set(args[0] + '|' + args[1], args[2]);
      return { meta: { changes: 1 } };
    }
    throw new Error('unhandled run: ' + sql);
  }
  async batch(list) {
    const out = [];
    for (const stmt of list) out.push(await this.run(stmt.sql, stmt.args));
    return out;
  }
}

function push(db, body, token = TOKEN) {
  return worker.fetch(
    new Request('https://logs.example/v1/logs', {
      method: 'POST',
      headers: token ? { authorization: 'Bearer ' + token, 'content-type': 'application/json' } : {},
      body: JSON.stringify(body),
    }),
    { DB: db },
  );
}

const entry = (seq) => ({
  v: 1,
  seq,
  id: 'id-' + seq,
  ts: 1700000000000 + seq,
  level: 'info',
  kind: 'app.open',
  fields: { build: 'desktop' },
  prev: seq === 1 ? '' : 'hash-' + (seq - 1),
  hash: 'hash-' + seq,
});

test('no token is refused', async () => {
  const res = await push(new FakeDb(), { schema: 1, entries: [entry(1)] }, '');
  assert.equal(res.status, 401);
});

test('an unknown device is refused', async () => {
  const res = await push(new FakeDb(), { schema: 1, entries: [entry(1)] }, 'wrong-token');
  assert.equal(res.status, 401);
});

test('the same batch twice inserts once and reports the second as duplicate', async () => {
  const db = new FakeDb();
  const first = await (await push(db, { schema: 1, entries: [entry(1), entry(2)] })).json();
  assert.deepEqual(first.accepted, [1, 2]);
  assert.deepEqual(first.duplicate, []);
  assert.equal(first.rows_written_today, 2);

  const second = await (await push(db, { schema: 1, entries: [entry(1), entry(2)] })).json();
  assert.deepEqual(second.accepted, []);
  assert.deepEqual(second.duplicate, [1, 2]);
  assert.equal(second.rows_written_today, 2);
  assert.equal(db.entries.size, 2);
});

test('a bad entry is rejected without failing the good ones', async () => {
  const db = new FakeDb();
  const bad = { seq: 0, id: '' };
  const body = await (await push(db, { schema: 1, entries: [entry(1), bad, entry(3)] })).json();
  assert.deepEqual(body.accepted, [1, 3]);
  assert.equal(body.rejected.length, 1);
});

test('the daily budget stops the push rather than overshooting it', async () => {
  const db = new FakeDb({ cap: 2 });
  await push(db, { schema: 1, entries: [entry(1), entry(2)] });
  const res = await push(db, { schema: 1, entries: [entry(3)] });
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.cap, 2);
});

test('a redaction clears the payload and keeps the row', async () => {
  const db = new FakeDb();
  await push(db, { schema: 1, entries: [entry(1)] });
  const tombstone = {
    v: 1,
    seq: 2,
    id: 'id-2',
    ts: 1700000000002,
    level: 'warn',
    kind: 'log.redaction',
    fields: { target: 'id-1', why: 'contained a full file path' },
    prev: 'hash-1',
    hash: 'hash-2',
  };
  const body = await (await push(db, { schema: 1, entries: [tombstone] })).json();
  assert.deepEqual(body.accepted, [2]);
  const row = db.entries.get('dev-1|id-1');
  assert.equal(row.payload, null);
  assert.equal(row.redacted, 1);
});

test('a wrong schema is refused', async () => {
  const res = await push(new FakeDb(), { schema: 2, entries: [entry(1)] });
  assert.equal(res.status, 400);
});
