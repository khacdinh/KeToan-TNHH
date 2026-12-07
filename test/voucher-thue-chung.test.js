// Behaviour of the voucher API: one VAT code / amount for the whole goods voucher (NM, HD, TL), computed once,
// and the voucher list carrying a total (tiền + thuế) per voucher and for the whole filter.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { buildApp } from '../src/app.js';

let app; let cookie;
const call = async (method, url, payload) => {
  const res = await app.inject({ method, url, payload, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};
let seq = 0;
const nm = (extra = {}, lines) => ({
  ma_ct: 'NM', so_ct: `NM${String(++seq).padStart(5, '0')}`, ngay_ct: '2026-11-10', tk: '331', ma_dt: 'NCC1', ma_kho: 'K01',
  lines: lines || Array.from({ length: 5 }, () => ({ ma_vt: 'VT1', so_luong: 1, gia_nt: 6, tien_nt: 6 })),   // 5 x 6 = 30; 8% of 30 = 2,4 but 8% of each 6 = 0,48
  ...extra,
});

before(async () => {
  const db = openDb(':memory:');
  app = buildApp(db);
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { name: 'admin', password: 'admin' } });
  cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  await call('POST', '/api/cat/dt', { ma_dt: 'NCC1', ten_dt: 'Nha cung cap' });
  await call('POST', '/api/cat/vt', { ma_vt: 'VT1', ten_vt: 'Vat tu 1', tk_vt: '1561', tk_gv: '632', tk_dt: '5111', tk_hbtl: '5213' });
});

const vatPostings = async id => {
  const v = await call('GET', `/api/vouchers/${id}`);
  return v.body;
};

test('NM: VAT is computed once on the whole voucher, not rounded line by line', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'I08' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien, 30);
  assert.equal(r.body.ttien3, 2);                       // round(30 * 8%) = 2, not 5 lines x round(0,48) = 0
  assert.equal(r.body.lines.reduce((s, l) => s + l.tien3, 0), 2);   // the per-line copy kept for the VAT lists adds up exactly
});

test('NM: the amount typed from the invoice replaces the computed VAT', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'I08', tien_thue: 3 }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 3);
  assert.equal(r.body.lines.reduce((s, l) => s + l.tien3, 0), 3);
});

test('NM: the ledger carries the same VAT as the voucher', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'I08', tien_thue: 3 }));
  const rep = await call('GET', `/api/reports/vat-list?nam=2026&tu=2026-11-01&den=2026-11-30&loai=in&tk=1331`);
  assert.equal(rep.status, 200);
  const mine = rep.body.rows.filter(x => x.ct_id === r.body.id);
  assert.equal(mine.reduce((s, x) => s + x.tien_thue, 0), 3);
});

test('NM: no tax code means no VAT', async () => {
  const r = await call('POST', '/api/vouchers', nm());
  assert.equal(r.status, 201);
  assert.equal(r.body.ttien3, 0);
});

test('NM: an output tax code on a purchase is refused', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'O08' }));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /đầu vào/);
});

test('NM: two different tax rates in one voucher are refused with a hint to split it', async () => {
  const lines = [{ ma_vt: 'VT1', so_luong: 1, gia_nt: 100, tien_nt: 100, ma_thue: 'I08' }, { ma_vt: 'VT1', so_luong: 1, gia_nt: 100, tien_nt: 100, ma_thue: 'I10' }];
  const r = await call('POST', '/api/vouchers', nm({}, lines));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /một thuế suất/);
});

test('NM: a client that still sends the same code on every line gets the same voucher-level result', async () => {
  const lines = Array.from({ length: 5 }, () => ({ ma_vt: 'VT1', so_luong: 1, gia_nt: 6, tien_nt: 6, ma_thue: 'I08' }));
  const r = await call('POST', '/api/vouchers', nm({}, lines));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 2);
});

test('NM: saving an old voucher again does not change its VAT', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'I08', tien_thue: 3 }));
  const again = await call('PUT', `/api/vouchers/${r.body.id}`, { ...r.body, ma_thue: 'I08', tien_thue: 3 });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.ttien3, 3);
});

test('HD: output VAT is also computed once on the voucher', async () => {
  const lines = Array.from({ length: 5 }, () => ({ ma_vt: 'VT1', so_luong: 1, gia_nt: 6, tien_nt: 6 }));
  const r = await call('POST', '/api/vouchers', { ma_ct: 'HD', so_ct: 'HD00001', ngay_ct: '2026-11-10', tk: '131', ma_dt: 'NCC1', ma_kho: 'K01', ma_thue: 'O08', lines });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 2);
});

test('PK (journal voucher) keeps VAT per line as before', async () => {
  const lines = [0, 1].map(() => ({ tk_no: '6428', tk_co: '331', ma_dt: 'NCC1', tien_nt: 6, ma_thue: 'I08' }));
  const r = await call('POST', '/api/vouchers', { ma_ct: 'PK', so_ct: 'PK00001', ngay_ct: '2026-11-10', lines });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 0);                      // 2 x round(0,48): unchanged behaviour outside the goods vouchers
});

test('list: every voucher carries tong_cong (tiền + thuế) and the filter carries the grand total', async () => {
  const list = await call('GET', '/api/vouchers?nam=2026&ma_ct=NM&limit=2');
  assert.equal(list.status, 200);
  for (const row of list.body.rows) assert.equal(row.tong_cong, row.ttien + row.ttien3);
  assert.ok(list.body.total > 2, 'more vouchers than the page');
  const all = await call('GET', '/api/vouchers?nam=2026&ma_ct=NM&limit=1000');
  assert.equal(list.body.tong_cong, all.body.rows.reduce((s, r) => s + r.tong_cong, 0));       // computed over the whole filter, not the page
  assert.equal(list.body.tong_cong, list.body.tong_tien + list.body.tong_thue);
});

test('TL: a sales return reverses output VAT once for the whole voucher', async () => {
  const lines = Array.from({ length: 5 }, () => ({ ma_vt: 'VT1', so_luong: 1, gia_nt: 6, tien_nt: 6 }));
  const r = await call('POST', '/api/vouchers', { ma_ct: 'TL', so_ct: 'TL00001', ngay_ct: '2026-11-10', tk: '131', ma_dt: 'NCC1', ma_kho: 'K01', ma_thue: 'O08', lines });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 2);
  assert.ok(r.body.lines.filter(l => l.tien3 > 0).every(l => l.tk_no3 === '33311'));
});

test('NM: input VAT that may not be deducted is added to the cost account, not to 1331', async () => {
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'IKT' }, [{ ma_vt: 'VT1', so_luong: 1, gia_nt: 1000, tien_nt: 1000 }]));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 100);
  assert.notEqual(r.body.lines[0].tk_no3, '1331');
});

test('NM: foreign currency VAT is computed once in the voucher currency and converted once', async () => {
  const lines = Array.from({ length: 3 }, () => ({ ma_vt: 'VT1', so_luong: 1, gia_nt: 1.11, tien_nt: 1.11 }));
  const r = await call('POST', '/api/vouchers', nm({ ma_thue: 'I08', ma_tte: 'USD', ty_gia: 25000 }, lines));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien_nt3, 0.27);                    // 8% of 3,33 = 0,2664 -> 0,27 (per line it would be 3 x 0,09 = 0,27 here, but never drifts)
  assert.equal(r.body.ttien3, Math.round(0.27 * 25000));
  assert.equal(r.body.lines.reduce((t, l) => t + l.tien3, 0), r.body.ttien3);
});

test('NM: a VAT amount without a tax code is refused instead of being silently dropped', async () => {
  const r = await call('POST', '/api/vouchers', nm({ tien_thue: 5 }));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /mã thuế/i);
});

// ---- cash / bank vouchers and purchase costs take the same voucher-level VAT
const cashLines = () => Array.from({ length: 5 }, () => ({ tk_no: '6428', tien_nt: 6 }));

test('BN: one VAT for the voucher, posted Dr 1331 / Cr the bank account', async () => {
  const r = await call('POST', '/api/vouchers', { ma_ct: 'BN', so_ct: 'BN00001', ngay_ct: '2026-11-10', tk: '1121', ma_dt: 'NCC1', ma_thue: 'I08', lines: cashLines() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien, 30);
  assert.equal(r.body.ttien3, 2);
  assert.equal(r.body.lines.reduce((s, l) => s + l.tien3, 0), 2);
  assert.ok(r.body.lines.filter(l => l.tien3 > 0).every(l => l.tk_no3 === '1331' && l.tk_co3 === '1121'));
});

test('PC: the amount typed from the invoice replaces the computed VAT', async () => {
  const r = await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC90001', ngay_ct: '2026-11-10', tk: '1111', ma_dt: 'NCC1', ma_thue: 'I08', tien_thue: 3, lines: cashLines() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 3);
});

test('PT / BC: output VAT is posted Cr 33311', async () => {
  const r = await call('POST', '/api/vouchers', { ma_ct: 'PT', so_ct: 'PT90001', ngay_ct: '2026-11-10', tk: '1111', ma_dt: 'NCC1', ma_thue: 'O08', lines: [{ tk_co: '5111', tien_nt: 1000 }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 80);
  assert.equal(r.body.lines[0].tk_co3, '33311');
});

test('CP: purchase cost voucher takes one VAT too', async () => {
  const r = await call('POST', '/api/vouchers', { ma_ct: 'CP', so_ct: 'CP90001', ngay_ct: '2026-11-10', tk: '331', ma_dt: 'NCC1', ma_thue: 'I08', lines: cashLines() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 2);
});

test('PC: some lines taxed and some not, without a voucher tax code, is refused instead of taxing everything', async () => {
  const lines = [{ tk_no: '6428', tien_nt: 1000, ma_thue: 'I08' }, { tk_no: '6428', tien_nt: 1000 }];
  const r = await call('POST', '/api/vouchers', { ma_ct: 'PC', so_ct: 'PC90002', ngay_ct: '2026-11-10', tk: '1111', ma_dt: 'NCC1', lines });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /một thuế suất|mọi dòng/);
});

test('PK (journal voucher) is the one that still takes a tax code per line', async () => {
  const lines = [{ tk_no: '6428', tk_co: '331', ma_dt: 'NCC1', tien_nt: 1000, ma_thue: 'I08' }, { tk_no: '6428', tk_co: '331', ma_dt: 'NCC1', tien_nt: 1000 }];
  const r = await call('POST', '/api/vouchers', { ma_ct: 'PK', so_ct: 'PK90001', ngay_ct: '2026-11-10', lines });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.ttien3, 80);
});
