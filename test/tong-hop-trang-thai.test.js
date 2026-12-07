// Behaviour of GET /api/tong-hop/trang-thai: where the month-end close of one month stands, step by step,
// so the "Tổng hợp cuối kỳ" screen can show progress (Xong / Chưa chạy / Không cần / Cần chạy lại).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { buildApp } from '../src/app.js';

let app; let cookie;
const call = async (method, url, payload) => {
  const res = await app.inject({ method, url, payload, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};
const status = async (q = 'nam=2026&thang=11') => {
  const r = await call('GET', `/api/tong-hop/trang-thai?${q}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const step = (s, ma) => s.buoc.find(b => b.ma === ma);
const sleep = ms => new Promise(r => setTimeout(r, ms));

before(async () => {
  const db = openDb(':memory:');
  app = buildApp(db);
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { name: 'admin', password: 'admin' } });
  cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  await call('POST', '/api/cat/dt', { ma_dt: 'NCC1', ten_dt: 'Nha cung cap' });
});

test('lists the seven month-end steps in the order they must run', async () => {
  const s = await status();
  assert.deepEqual(s.buoc.map(b => b.ma), ['gia_von', 'khau_hao', 'phan_bo', 'luong', 'gia_thanh', 'khau_tru', 'ket_chuyen']);
  assert.equal(s.nam, 2026); assert.equal(s.thang, 11);
  for (const b of s.buoc) assert.ok(b.ten, 'every step has a name');
});

test('steps with nothing to do in the company are "khong_can", not "chua"', async () => {
  const s = await status();
  assert.equal(step(s, 'khau_hao').trang_thai, 'khong_can');      // no fixed assets
  assert.equal(step(s, 'phan_bo').trang_thai, 'khong_can');       // no tools
  assert.equal(step(s, 'luong').trang_thai, 'khong_can');         // no timesheet this month
  assert.equal(step(s, 'gia_von').trang_thai, 'tu_dong');         // costed automatically on every stock voucher
  assert.equal(step(s, 'ket_chuyen').trang_thai, 'khong_can');    // no revenue or cost in the month: nothing to close
  assert.equal(step(s, 'khau_tru').trang_thai, 'khong_can');      // no VAT in the month
});

test('VAT offset is not needed in a month that is not a quarter end when VAT is filed quarterly', async () => {
  assert.equal(step(await status('nam=2026&thang=11&kieu_gtgt=Q'), 'khau_tru').trang_thai, 'khong_can');
  assert.equal(step(await status('nam=2026&thang=12&kieu_gtgt=Q'), 'khau_tru').trang_thai, 'khong_can');   // quarter end, but no VAT yet
});

test('a step that has run shows "xong" with the automatic voucher it created', async () => {
  const pc = await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC00001', ngay_ct: '2026-11-05', tk: '1111', ma_dt: 'NCC1', lines: [{ tk_no: '6428', tien_nt: 1000000 }] });
  assert.equal(pc.status, 201, JSON.stringify(pc.body));
  await sleep(1100);                                              // timestamps have a one-second resolution
  const kc = await call('POST', '/api/tong-hop/ket-chuyen', { nam: 2026, thang: 11 });
  assert.equal(kc.status, 200, JSON.stringify(kc.body));
  const s = step(await status(), 'ket_chuyen');
  assert.equal(s.trang_thai, 'xong');
  assert.equal(s.ct.so_ct, kc.body.ct.so_ct);
  const done = (await status()).so_xong;
  assert.ok(done >= 1);
});

test('a voucher saved in the month after the step ran makes it "can_chay_lai"', async () => {
  await sleep(1100);
  const pc = await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC00002', ngay_ct: '2026-11-20', tk: '1111', ma_dt: 'NCC1', lines: [{ tk_no: '6428', tien_nt: 500000 }] });
  assert.equal(pc.status, 201);
  assert.equal(step(await status(), 'ket_chuyen').trang_thai, 'can_chay_lai');
  // another month is not affected
  assert.equal(step(await status('nam=2026&thang=10'), 'ket_chuyen').trang_thai, 'khong_can');
  // a cost in a month not yet closed: due
  const oct = await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC00003', ngay_ct: '2026-10-20', tk: '1111', ma_dt: 'NCC1', lines: [{ tk_no: '6428', tien_nt: 100 }] });
  assert.equal(oct.status, 201);
  assert.equal(step(await status('nam=2026&thang=10'), 'ket_chuyen').trang_thai, 'chua');
});

test('a fixed asset makes depreciation due ("chua") until it is run', async () => {
  const ts = await call('POST', '/api/ts', { ma_ts: 'TS1', ten_ts: 'May tinh', ngay_mua: '2026-01-01', ngay_kh: '2026-01-01', nguyen_gia: 12000000, so_thang_kh: 24, tk_ts: '2112', tk_hm: '2141', tk_cp: '6424' });
  assert.equal(ts.status, 201, JSON.stringify(ts.body));
  assert.equal(step(await status(), 'khau_hao').trang_thai, 'chua');
  const r = await call('POST', '/api/tong-hop/khau-hao', { nam: 2026, thang: 11 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(step(await status(), 'khau_hao').trang_thai, 'xong');
});

test('bad period is refused', async () => {
  const r = await call('GET', '/api/tong-hop/trang-thai?nam=2026&thang=13');
  assert.equal(r.status, 400);
});
