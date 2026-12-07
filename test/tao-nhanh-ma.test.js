// Quick create of catalog codes ("tạo nhanh mã"): any signed-in user may create catalog records,
// but the chart of accounts is changed by administrators only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { buildApp } from '../src/app.js';

let app; let admin; let user;
const login = async (name, password) => {
  const r = await app.inject({ method: 'POST', url: '/api/login', payload: { name, password } });
  assert.equal(r.statusCode, 200, r.body);
  return `${r.cookies[0].name}=${r.cookies[0].value}`;
};
const call = async (cookie, method, url, payload) => {
  const res = await app.inject({ method, url, payload, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

before(async () => {
  app = buildApp(openDb(':memory:'));
  admin = await login('admin', 'admin');
  assert.equal((await call(admin, 'POST', '/api/users', { name: 'ketoan', full_name: 'Kế toán viên', password: 'kt1234' })).status, 201);
  user = await login('ketoan', 'kt1234');
});

test('a user who is not an administrator cannot create, change or delete an account', async () => {
  const create = await call(user, 'POST', '/api/cat/tk', { tk: '64281', ten_tk: 'Chi phí tiếp khách', tk_me: '6428' });
  assert.equal(create.status, 403);
  assert.match(create.body.error, /quản trị/);
  assert.equal((await call(user, 'PUT', '/api/cat/tk/6428', { ten_tk: 'Đổi tên' })).status, 403);
  assert.equal((await call(user, 'DELETE', '/api/cat/tk/6428')).status, 403);
});

test('an administrator can create an account', async () => {
  const r = await call(admin, 'POST', '/api/cat/tk', { tk: '64281', ten_tk: 'Chi phí tiếp khách', tk_me: '6428' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.tk_me, '6428');
});

test('any signed-in user can still create the other catalog codes', async () => {
  for (const [cat, row] of [['kho', { ma_kho: 'K02', ten_kho: 'Kho công trình' }], ['dt', { ma_dt: 'XUANVINH', ten_dt: 'Công ty TNHH Xuân Vinh' }],
    ['vt', { ma_vt: 'VAN18', ten_vt: 'Ván 18mm', tk_vt: '1561' }], ['km', { ma_km: 'KM01', ten_km: 'Tiếp khách' }]]) {
    const r = await call(user, 'POST', `/api/cat/${cat}`, row);
    assert.equal(r.status, 201, `${cat}: ${JSON.stringify(r.body)}`);
  }
});

test('reading accounts stays open to every user', async () => {
  assert.equal((await call(user, 'GET', '/api/cat/tk?limit=5')).status, 200);
});
