// MCP server: protocol handshake, read-only tools, and the two-step voucher flow (a preview never touches the books).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { createVoucher } from '../src/services/vouchers.js';
import { taoCongCu } from '../src/mcp/tools.js';
import { taoBoXuLy } from '../src/mcp/rpc.js';

let db; let xuLy; let seq = 0;
const rpc = (method, params) => xuLy({ jsonrpc: '2.0', id: ++seq, method, params });
const goi = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args });
  const text = res.result.content[0].text;
  return { loi: !!res.result.isError, text, data: res.result.isError ? null : JSON.parse(text) };
};
const demChungTu = () => db.prepare('SELECT COUNT(*) AS n FROM ct').get().n;

before(() => {
  db = openDb(':memory:');
  db.prepare("INSERT INTO dm_dt (ma_dt, ten_dt) VALUES ('NCC1', 'Nha cung cap 1')").run();
  createVoucher(db, { ma_ct: 'PT', so_ct: 'PT00001', ngay_ct: '2026-11-05', tk: '1111', ma_dt: 'NCC1', lines: [{ tk_co: '5113', tien_nt: 5000000 }] }, { name: 'admin' });
  xuLy = taoBoXuLy(taoCongCu(db));
});

test('initialize negotiates the protocol version and lists the tools', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.ok(init.result.capabilities.tools);
  assert.match(init.result.instructions, /xem_truoc_chung_tu/);
  assert.equal(await xuLy({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const names = (await rpc('tools/list')).result.tools.map(t => t.name);
  for (const n of ['tong_quan', 'bao_cao', 'danh_sach_chung_tu', 'xem_truoc_chung_tu', 'xac_nhan_thay_doi']) assert.ok(names.includes(n), n);
  assert.equal((await rpc('khong/co')).error.code, -32601);
});

test('read-only tools return the books', async () => {
  const tq = await goi('tong_quan', { nam: 2026, thang: 11 });
  assert.ok(!tq.loi, tq.text);
  assert.ok(tq.data.cac_nam.includes(2026));
  const ds = await goi('danh_sach_chung_tu', { nam: 2026, ma_ct: 'PT' });
  assert.equal(ds.data.total, 1);
  const ct = await goi('xem_chung_tu', { ma_ct: 'PT', so_ct: 'PT00001' });
  assert.deepEqual(ct.data.but_toan.map(b => [b.tk_no, b.tk_co, b.tien]), [['1111', '5113', 5000000]]);
  const cdps = await goi('bao_cao', { ten: 'trial-balance', nam: 2026 });
  assert.ok(!cdps.loi, cdps.text);
  const dm = await goi('tra_danh_muc', { danh_muc: 'tk', q: '1111' });
  assert.ok(dm.data.rows.some(r => r.tk === '1111'));
});

test('a business error comes back as a tool error the AI can read', async () => {
  const r = await goi('bao_cao', { ten: 'ledger', nam: 2026, tu: 'hôm qua' });
  assert.ok(r.loi);
  const v = await goi('xem_truoc_chung_tu', { ma_ct: 'PC', ngay_ct: '2026-11-10', lines: [{ tk_no: '9999', tien_nt: 1 }] });
  assert.ok(v.loi);
  assert.match(v.text, /9999/);
});

test('preview writes nothing; the confirmation code writes exactly that voucher, once', async () => {
  const truoc = demChungTu();
  const pv = await goi('xem_truoc_chung_tu', {
    ma_ct: 'PC', ngay_ct: '2026-11-10', ma_dt: 'NCC1', ma_thue: 'I10', dien_giai0: 'Mua van phong pham',
    lines: [{ tk_no: '6428', tien_nt: 1000000, so_ct0: '0000456', ngay_ct0: '2026-11-10', ten_dtgtgt: 'NCC 1', ma_dtgtgt: '0101010101' }],
  });
  assert.ok(!pv.loi, pv.text);
  assert.equal(pv.data.xem_truoc.tien_thue, 100000);
  assert.equal(pv.data.xem_truoc.tong_cong, 1100000);
  assert.ok(pv.data.xem_truoc.but_toan.some(b => b.tk_no === '1331' && b.tien === 100000));
  assert.equal(demChungTu(), truoc, 'a preview must not post anything');

  assert.ok((await goi('xac_nhan_thay_doi', { ma_xac_nhan: 'SAIMA' })).loi);
  const ghi = await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv.data.ma_xac_nhan });
  assert.ok(!ghi.loi, ghi.text);
  assert.equal(ghi.data.chung_tu.tong_cong, 1100000);
  assert.equal(ghi.data.da_thuc_hien, 'lập chứng từ');
  assert.equal(demChungTu(), truoc + 1);
  assert.equal(db.prepare('SELECT created_by FROM ct WHERE id = ?').get(ghi.data.chung_tu.id).created_by, 'admin');
  assert.ok((await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv.data.ma_xac_nhan })).loi, 'a code is single-use');
  assert.equal(demChungTu(), truoc + 1);
});

test('read-only mode hides and refuses the writing tools', async () => {
  const ro = taoBoXuLy(taoCongCu(db, { chiDoc: true }));
  const names = (await ro({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map(t => t.name);
  assert.ok(!names.some(n => n.startsWith('xem_truoc') || n === 'xac_nhan_thay_doi'), names.join());
  const r = await ro({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'xac_nhan_thay_doi', arguments: { ma_xac_nhan: 'X' } } });
  assert.ok(r.error);
});

test('the stdio server answers over stdin/stdout', async () => {
  const entry = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'mcp-server.js');
  const child = spawn(process.execPath, [entry], { env: { ...process.env, TNHH_DB: ':memory:' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  const reply = new Promise((resolve, reject) => {
    child.stdout.on('data', d => {
      out += d;
      const lines = out.split('\n').filter(Boolean);
      if (lines.length >= 2) resolve(lines.map(l => JSON.parse(l)));
    });
    child.on('error', reject);
    setTimeout(() => reject(new Error(`timeout; stdout=${out}`)), 15000);
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'loai_chung_tu', arguments: {} } })}\n`);
  const [init, call] = await reply;
  child.stdin.end();
  assert.equal(init.result.serverInfo.name, 'ke-toan-tnhh');
  assert.ok(JSON.parse(call.result.content[0].text).some(t => t.ma_ct === 'PC'));
});

// ---------------------------------------------------------------- edit / delete
const lapPhieu = async (args) => {
  const pv = await goi('xem_truoc_chung_tu', args);
  assert.ok(!pv.loi, pv.text);
  const r = await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv.data.ma_xac_nhan });
  assert.ok(!r.loi, r.text);
  return r.data.chung_tu;
};
const voucher = id => db.prepare('SELECT * FROM ct WHERE id = ?').get(id);

test('editing a voucher: the preview shows before / after and changes nothing until confirmed', async () => {
  const ct = await lapPhieu({ ma_ct: 'PC', so_ct: 'PC-SUA', ngay_ct: '2026-11-12', ma_dt: 'NCC1', ma_thue: 'I10', tien_thue: 99999, dien_giai0: 'Cu',
    lines: [{ tk_no: '6428', tien_nt: 1000000, so_ct0: '0000777', ngay_ct0: '2026-11-12', ten_dtgtgt: 'NCC 1', ma_dtgtgt: '0101010101' }] });
  assert.equal(ct.tien_thue, 99999, 'VAT typed from the invoice');

  // only the description: lines and the typed VAT stay as they are
  const pv = await goi('xem_truoc_sua_chung_tu', { id: ct.id, dien_giai0: 'Moi' });
  assert.ok(!pv.loi, pv.text);
  assert.equal(pv.data.truoc.dien_giai0, 'Cu');
  assert.equal(pv.data.sau.dien_giai0, 'Moi');
  assert.equal(pv.data.sau.tien_thue, 99999);
  assert.equal(pv.data.sau.tong_cong, ct.tong_cong);
  assert.equal(voucher(ct.id).dien_giai0, 'Cu', 'a preview must not change the voucher');
  const ok = await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv.data.ma_xac_nhan });
  assert.ok(!ok.loi, ok.text);
  assert.equal(voucher(ct.id).dien_giai0, 'Moi');
  assert.equal(voucher(ct.id).ttien3, 99999);

  // new lines replace the old ones and the VAT is recomputed
  const pv2 = await goi('xem_truoc_sua_chung_tu', { ma_ct: 'PC', so_ct_hien_tai: 'PC-SUA', nam: 2026,
    lines: [{ tk_no: '6428', tien_nt: 2000000, so_ct0: '0000777', ngay_ct0: '2026-11-12', ten_dtgtgt: 'NCC 1', ma_dtgtgt: '0101010101' }] });
  assert.ok(!pv2.loi, pv2.text);
  assert.equal(pv2.data.sau.tien_thue, 200000);
  assert.equal(voucher(ct.id).ttien, 1000000);
  await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv2.data.ma_xac_nhan });
  assert.equal(voucher(ct.id).ttien, 2000000);
  assert.equal(voucher(ct.id).ttien3, 200000);
});

test('deleting a voucher needs the confirmation; a locked period is refused at the preview', async () => {
  const ct = await lapPhieu({ ma_ct: 'PT', ngay_ct: '2026-11-15', ma_dt: 'NCC1', lines: [{ tk_co: '5113', tien_nt: 300000 }] });
  const pv = await goi('xem_truoc_xoa_chung_tu', { id: ct.id });
  assert.ok(!pv.loi, pv.text);
  assert.equal(pv.data.se_xoa.tong_cong, 300000);
  assert.ok(voucher(ct.id), 'a preview must not delete');
  const ok = await goi('xac_nhan_thay_doi', { ma_xac_nhan: pv.data.ma_xac_nhan });
  assert.ok(!ok.loi, ok.text);
  assert.equal(voucher(ct.id), undefined);

  const old = await lapPhieu({ ma_ct: 'PT', ngay_ct: '2026-01-10', ma_dt: 'NCC1', lines: [{ tk_co: '5113', tien_nt: 100 }] });
  db.prepare("INSERT INTO memvar (name, value) VALUES ('M_Khoa_So_Den', '2026-01-31') ON CONFLICT(name) DO UPDATE SET value = excluded.value").run();
  try {
    const locked = await goi('xem_truoc_xoa_chung_tu', { id: old.id });
    assert.ok(locked.loi, 'a voucher in a locked period cannot be deleted');
    assert.ok(voucher(old.id));
  } finally {
    db.prepare("UPDATE memvar SET value = '' WHERE name = 'M_Khoa_So_Den'").run();
  }
});

test('catalogs: add, edit and delete go through preview + confirmation', async () => {
  const them = await goi('xem_truoc_danh_muc', { danh_muc: 'dt', hanh_dong: 'them', ma: 'kh9', du_lieu: { ten_dt: 'Khach 9' } });
  assert.ok(!them.loi, them.text);
  assert.equal(db.prepare("SELECT 1 FROM dm_dt WHERE ma_dt = 'KH9'").get(), undefined, 'a preview must not add');
  await goi('xac_nhan_thay_doi', { ma_xac_nhan: them.data.ma_xac_nhan });
  assert.equal(db.prepare("SELECT ten_dt FROM dm_dt WHERE ma_dt = 'KH9'").get().ten_dt, 'Khach 9');

  const sua = await goi('xem_truoc_danh_muc', { danh_muc: 'dt', hanh_dong: 'sua', ma: 'KH9', du_lieu: { ten_dt: 'Khach chin' } });
  assert.ok(!sua.loi, sua.text);
  assert.deepEqual(sua.data.thay_doi.map(d => d.cot), ['ten_dt']);
  await goi('xac_nhan_thay_doi', { ma_xac_nhan: sua.data.ma_xac_nhan });
  assert.equal(db.prepare("SELECT ten_dt FROM dm_dt WHERE ma_dt = 'KH9'").get().ten_dt, 'Khach chin');

  const xoa = await goi('xem_truoc_danh_muc', { danh_muc: 'dt', hanh_dong: 'xoa', ma: 'KH9' });
  assert.ok(!xoa.loi, xoa.text);
  assert.ok(db.prepare("SELECT 1 FROM dm_dt WHERE ma_dt = 'KH9'").get(), 'a preview must not delete');
  await goi('xac_nhan_thay_doi', { ma_xac_nhan: xoa.data.ma_xac_nhan });
  assert.equal(db.prepare("SELECT 1 FROM dm_dt WHERE ma_dt = 'KH9'").get(), undefined);

  const dangDung = await goi('xem_truoc_danh_muc', { danh_muc: 'dt', hanh_dong: 'xoa', ma: 'NCC1' });
  assert.ok(dangDung.loi, 'an object used on vouchers cannot be deleted');
  const cotLa = await goi('xem_truoc_danh_muc', { danh_muc: 'dt', hanh_dong: 'sua', ma: 'NCC1', du_lieu: { khong_co: 1 } });
  assert.ok(cotLa.loi);
});

test('previews running at the same time do not leak into each other or into the books', async () => {
  const truoc = demChungTu();
  const runs = await Promise.all([1, 2, 3].map(i => goi('xem_truoc_chung_tu', { ma_ct: 'PT', ngay_ct: '2026-11-20', ma_dt: 'NCC1', lines: [{ tk_co: '5113', tien_nt: i * 1000 }] })));
  for (const r of runs) assert.ok(!r.loi, r.text);
  assert.deepEqual(runs.map(r => r.data.xem_truoc.tong_cong), [1000, 2000, 3000]);
  assert.equal(demChungTu(), truoc);
});
