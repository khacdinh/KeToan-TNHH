// B01-DN: short-term loans (1283) belong to code 135 only; code 123 takes 1281, 1282, 1288.
// Databases created with the old template (123 = all of 128) are upgraded when opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { buildApp } from '../src/app.js';

async function login(app) {
  const res = await app.inject({ method: 'POST', url: '/api/login', payload: { name: 'admin', password: 'admin' } });
  const cookie = `${res.cookies[0].name}=${res.cookies[0].value}`;
  return async (method, url, payload) => {
    const r = await app.inject({ method, url, payload, headers: { cookie } });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
}

async function b01(call) {
  const r = await call('GET', '/api/reports/balance-sheet?nam=2026&den=2026-12-31');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...r.body, val: ma => r.body.rows.find(x => x.ma_so === ma).cuoi_ky };
}

const OPENING = [
  { tk: '1281', du_no: 5000000 },      // term deposit: code 123
  { tk: '1283', du_no: 10000000 },     // short-term loan: code 135
  { tk: '4111', du_co: 15000000 },
];

test('1283 is reported once, under code 135, and the balance sheet balances', async () => {
  const call = await login(buildApp(openDb(':memory:')));
  const put = await call('PUT', '/api/opening', { nam: 2026, rows: OPENING });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const bs = await b01(call);
  assert.equal(bs.val('123'), 5000000);
  assert.equal(bs.val('135'), 10000000);
  assert.equal(bs.val('270'), 15000000);
  assert.equal(bs.can_doi, true);
});

test('a database with the old template is upgraded on open; an edited template is kept', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tnhh-b01-'));
  const file = path.join(dir, 'test.db');
  try {
    let db = openDb(file);
    db.prepare("UPDATE bc_mau SET tk = '128' WHERE mau = 'B01' AND ma_so = '123'").run();
    db.close();
    db = openDb(file);
    assert.equal(db.prepare("SELECT tk FROM bc_mau WHERE mau = 'B01' AND ma_so = '123'").get().tk, '1281,1282,1288');
    const call = await login(buildApp(db));
    assert.equal((await call('PUT', '/api/opening', { nam: 2026, rows: OPENING })).status, 200);
    const bs = await b01(call);
    assert.equal(bs.val('123'), 5000000);
    assert.equal(bs.can_doi, true);

    db.prepare("UPDATE bc_mau SET tk = '1281' WHERE mau = 'B01' AND ma_so = '123'").run();
    db.close();
    db = openDb(file);
    assert.equal(db.prepare("SELECT tk FROM bc_mau WHERE mau = 'B01' AND ma_so = '123'").get().tk, '1281');
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
