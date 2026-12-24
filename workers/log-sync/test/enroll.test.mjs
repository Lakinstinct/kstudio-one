// Enrolment: a device asks for a token, gets one, and one address cannot mint
// tokens without limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

class FakeDb {
  constructor() {
    this.devices = [];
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
    if (sql.startsWith('SELECT count FROM enroll_usage')) {
      const key = args[0] + '|' + args[1];
      return this.usage.has(key) ? { count: this.usage.get(key) } : null;
    }
    throw new Error('unhandled first: ' + sql);
  }
  async run(sql, args) {
    if (sql.startsWith('INSERT INTO devices')) {
      this.devices.push({ id: args[0], label: args[1], token_hash: args[2], daily_cap: args[3] });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('INSERT INTO enroll_usage')) {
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

function enrol(db, body = {}, ip = '203.0.113.9') {
  return worker.fetch(
    new Request('https://logs.example/v1/enroll', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(body),
    }),
    { DB: db },
  );
}

test('a device enrols and gets a token that is stored only as a hash', async () => {
  const db = new FakeDb();
  const res = await enrol(db, { schema: 1, label: 'studio pc' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(typeof body.device_id, 'string');
  assert.match(body.token, /^[0-9a-f]{64}$/);
  assert.equal(body.daily_cap, 20000);
  assert.equal(db.devices.length, 1);
  assert.equal(db.devices[0].label, 'studio pc');
  assert.notEqual(db.devices[0].token_hash, body.token, 'the token itself is never stored');
});

test('every device gets a different token', async () => {
  const db = new FakeDb();
  const a = await (await enrol(db, {}, '198.51.100.1')).json();
  const b = await (await enrol(db, {}, '198.51.100.2')).json();
  assert.notEqual(a.token, b.token);
  assert.notEqual(a.device_id, b.device_id);
});

test('one address cannot enrol more than five devices in a day', async () => {
  const db = new FakeDb();
  for (let i = 0; i < 5; i += 1) {
    const res = await enrol(db, {}, '192.0.2.7');
    assert.equal(res.status, 200);
  }
  const sixth = await enrol(db, {}, '192.0.2.7');
  assert.equal(sixth.status, 429);
  const body = await sixth.json();
  assert.equal(body.cap, 5);
});

test('a different address is counted separately', async () => {
  const db = new FakeDb();
  for (let i = 0; i < 5; i += 1) await enrol(db, {}, '192.0.2.8');
  const other = await enrol(db, {}, '192.0.2.9');
  assert.equal(other.status, 200);
});

test('a future schema is refused', async () => {
  const res = await enrol(new FakeDb(), { schema: 2 });
  assert.equal(res.status, 400);
});
