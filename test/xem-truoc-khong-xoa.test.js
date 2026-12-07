// "Xem trước" (preview) of a period-end function must not touch the books: the automatic voucher of the period stays.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { buildApp } from '../src/app.js';

let app; let cookie;
const call = async (method, url, payload) => {
  const res = await app.inject({ method, url, payload, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};
const exists = async id => (await call('GET', `/api/vouchers/${id}`)).status === 200;

before(async () => {
  app = buildApp(openDb(':memory:'));
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { name: 'admin', password: 'admin' } });
  cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  await call('POST', '/api/cat/dt', { ma_dt: 'KH1', ten_dt: 'Khach hang' });
  // a sale with output VAT and a cost with input VAT in November
  assert.equal((await call('POST', '/api/vouchers', { ma_ct: 'PT', so_ct: 'PT00001', ngay_ct: '2026-11-05', tk: '1111', ma_dt: 'KH1', ma_thue: 'O10', lines: [{ tk_co: '5113', tien_nt: 10000000 }] })).status, 201);
  assert.equal((await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC00001', ngay_ct: '2026-11-06', tk: '1121', ma_dt: 'KH1', ma_thue: 'I10', lines: [{ tk_no: '6428', tien_nt: 2000000, so_ct0: '0000123', ngay_ct0: '2026-11-06', ten_dtgtgt: 'Nha cung cap', ma_dtgtgt: '0102030405' }] })).status, 201);   // a complete invoice: its VAT is deductible
});

test('previewing the closing entries keeps the closing voucher already posted', async () => {
  const run = await call('POST', '/api/tong-hop/ket-chuyen', { nam: 2026, thang: 11 });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.ok(run.body.ct, 'a closing voucher was posted');
  const pv = await call('POST', '/api/tong-hop/ket-chuyen', { nam: 2026, thang: 11, preview: true });
  assert.equal(pv.status, 200);
  assert.ok(await exists(run.body.ct.id), 'the posted closing voucher must survive a preview');
});

test('previewing the VAT offset keeps the VAT voucher already posted', async () => {
  const run = await call('POST', '/api/tong-hop/khau-tru-gtgt', { nam: 2026, kieu: 'M', ky: 11 });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.ok(run.body.ct, 'a VAT offset voucher was posted');
  await call('POST', '/api/tong-hop/khau-tru-gtgt', { nam: 2026, kieu: 'M', ky: 11, preview: true });
  assert.ok(await exists(run.body.ct.id), 'the posted VAT voucher must survive a preview');
});

test('the preview still shows the same figures as the posted run', async () => {
  const a = await call('POST', '/api/tong-hop/ket-chuyen', { nam: 2026, thang: 11, preview: true });
  const b = await call('POST', '/api/tong-hop/ket-chuyen', { nam: 2026, thang: 11, preview: true });
  assert.equal(a.body.loi_nhuan, b.body.loi_nhuan);
  assert.equal(a.body.doanh_thu, 10000000);
});
