import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tx, hashPassword, verifyPassword } from './db.js';
import { CATALOGS } from './catalogs.js';
import { getCatalogDef, cleanCatalogRow, validCatalogKey } from './services/catalog.js';
import { saveOpening, chuyenSoDu } from './services/opening.js';
import { tinhQuyetToan, luuQuyetToan, getQuyetToan, xuatExcelQuyetToan, xuatXmlQuyetToan } from './services/quyettoan.js';
import { buildTemplate, importWorkbook } from './services/excel-import.js';
import {
  HttpError, createVoucher, updateVoucher, deleteVoucher, getVoucher, listVouchers, nextVoucherNumber, writeLog, refreshObjectCopies, kiemTraChungTu,
} from './services/vouchers.js';
import { trialBalance, accountLedger, debtSummary, balanceSheet, incomeStatement } from './services/reports.js';
import { toCsv, REPORT_COLUMNS } from './services/csv.js';
import { toXlsx } from './services/xlsx.js';
import { previewReset, resetData, backupFirst } from './services/reset.js';
import { listBackups, restoreFromUpload, restoreFromBackup } from './services/restore.js';
import { vatList } from './services/tax.js';
import { ketChuyen, chenhLechTyGia, khauTruGtgt, hachToanTndn, chayCuoiThang, trangThaiCuoiThang } from './services/tonghop.js';
import { listTs, saveTs, deleteTs, bangKhauHao, tinhKhauHao, listCc, saveCc, deleteCc, bangPhanBo, phanBoCcdc } from './services/taisan.js';
import { tinhGiaThanh, getDangDo } from './services/giathanh.js';
import { bangCongTrinh, nghiemThu } from './services/congtrinh.js';
import { xemTruocHoaDon, nhapHoaDon } from './services/einvoice.js';
import { listNv, saveNv, deleteNv, getCong, putCong, tinhLuong, getLuong } from './services/luong.js';
import { getToKhai, luuToKhai, listToKhai, xoaToKhai, toHtkkXml, xuatExcelGiamThue } from './services/tokhai.js';
import { generalJournal, cashFlow, citTamTinh } from './services/reports2.js';
import { phanTich, tuoiNo, getKeHoach, putKeHoach, soSanhKeHoach, tncnThang, tncnQuyetToan } from './services/misc.js';
import { tinhGiaVon, getOpeningStock, putOpeningStock, openingStockCheck, stockSummary, stockCard, negativeStock } from './services/inventory.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SESSION_HOURS = 12;
const COOKIE = 'tnhh_session';

const MAX_FAILS = 5;
const LOCK_MS = 60_000;

export function buildApp(db, { logger = false } = {}) {
  const app = Fastify({ logger, bodyLimit: 2 * 1024 * 1024 });
  const failures = new Map(); // login throttle: key -> { n, until }

  app.register(fastifyCookie);
  app.register(fastifyStatic, { root: path.join(here, '..', 'public'), prefix: '/' });

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error(err);
    reply.code(status).send({ error: status >= 500 ? 'Lỗi hệ thống' : err.message });
  });

  // ------------------------------------------------------------------ auth
  const PUBLIC = new Set(['/api/login', '/api/health', '/api/public-info']);
  app.addHook('onRequest', async (req, reply) => {
    const url = req.url.split('?')[0];
    if (!url.startsWith('/api/') || PUBLIC.has(url)) return;
    const token = req.cookies[COOKIE];
    const sess = token && db.prepare(`SELECT u.user_id, u.name, u.full_name, u.is_admin FROM sessions s JOIN users u ON u.user_id = s.user_id
        WHERE s.token = ? AND s.expires_at > datetime('now') AND u.is_active = 1`).get(token);
    if (!sess) {
      reply.code(401).send({ error: 'Chưa đăng nhập' });
      return reply;
    }
    req.user = sess;
  });
  const adminOnly = req => {
    if (!req.user.is_admin) throw new HttpError(403, 'Chỉ quản trị viên mới được thực hiện thao tác này');
  };

  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/public-info', async () => ({ ten_dvcs: db.prepare('SELECT ten_dvcs FROM dvcs LIMIT 1').get()?.ten_dvcs || '' }));   // company name for the login screen
  app.get('/api/system/reset-preview', async req => { adminOnly(req); return previewReset(db); });
  app.post('/api/system/reset', async req => { adminOnly(req); return resetData(db, req.body || {}, req.user); });

  app.post('/api/login', async (req, reply) => {
    const { name = '', password = '' } = req.body || {};
    const key = `${req.ip}|${String(name).toLowerCase()}`;
    const f = failures.get(key);
    if (f && f.n >= MAX_FAILS && f.until > Date.now()) throw new HttpError(429, 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau 1 phút');
    const user = db.prepare('SELECT * FROM users WHERE name = ? AND is_active = 1').get(String(name));
    if (!user || !verifyPassword(String(password), user.pass_hash)) {
      failures.set(key, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + LOCK_MS });
      throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
    }
    failures.delete(key);
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_HOURS} hours'))`).run(token, user.user_id);
    db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_HOURS * 3600 });
    writeLog(db, user, 'login', 'users', user.name);
    return { name: user.name, full_name: user.full_name, is_admin: !!user.is_admin };
  });

  app.post('/api/logout', async (req, reply) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies[COOKIE]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/me', async req => ({ name: req.user.name, full_name: req.user.full_name, is_admin: !!req.user.is_admin }));

  app.post('/api/me/password', async req => {
    const { old_password = '', new_password = '' } = req.body || {};
    if (String(new_password).length < 4) throw new HttpError(400, 'Mật khẩu mới tối thiểu 4 ký tự');
    const u = db.prepare('SELECT * FROM users WHERE user_id = ?').get(req.user.user_id);
    if (!verifyPassword(String(old_password), u.pass_hash)) throw new HttpError(400, 'Mật khẩu cũ không đúng');
    db.prepare('UPDATE users SET pass_hash = ? WHERE user_id = ?').run(hashPassword(String(new_password)), u.user_id);
    return { ok: true };
  });

  // ------------------------------------------------------------------ users (admin)
  app.get('/api/users', async req => {
    adminOnly(req);
    return db.prepare('SELECT user_id, name, full_name, is_admin, is_active, created_at FROM users ORDER BY name').all();
  });
  app.post('/api/users', async (req, reply) => {
    adminOnly(req);
    const { name = '', full_name = '', password = '', is_admin = false } = req.body || {};
    if (!/^[A-Za-z0-9_.-]{2,32}$/.test(name)) throw new HttpError(400, 'Tên đăng nhập gồm 2-32 ký tự chữ, số, . _ -');
    if (String(password).length < 4) throw new HttpError(400, 'Mật khẩu tối thiểu 4 ký tự');
    if (db.prepare('SELECT 1 FROM users WHERE name = ?').get(name)) throw new HttpError(409, 'Tên đăng nhập đã tồn tại');
    const { lastInsertRowid } = db.prepare('INSERT INTO users (name, full_name, pass_hash, is_admin) VALUES (?,?,?,?)')
      .run(name, String(full_name), hashPassword(String(password)), is_admin ? 1 : 0);
    writeLog(db, req.user, 'user.create', 'users', name);
    reply.code(201);
    return { user_id: Number(lastInsertRowid), name };
  });
  app.put('/api/users/:id', async req => {
    adminOnly(req);
    const id = Number(req.params.id);
    const u = db.prepare('SELECT * FROM users WHERE user_id = ?').get(id);
    if (!u) throw new HttpError(404, 'Không tìm thấy người dùng');
    const b = req.body || {};
    const isAdmin = b.is_admin == null ? u.is_admin : (b.is_admin ? 1 : 0);
    const isActive = b.is_active == null ? u.is_active : (b.is_active ? 1 : 0);
    if (id === req.user.user_id && (!isAdmin || !isActive)) throw new HttpError(400, 'Không thể tự khóa hoặc hạ quyền chính mình');
    let hash = u.pass_hash;
    if (b.password) {
      if (String(b.password).length < 4) throw new HttpError(400, 'Mật khẩu tối thiểu 4 ký tự');
      hash = hashPassword(String(b.password));
    }
    db.prepare('UPDATE users SET full_name = ?, is_admin = ?, is_active = ?, pass_hash = ? WHERE user_id = ?')
      .run(b.full_name ?? u.full_name, isAdmin, isActive, hash, id);
    if (!isActive) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    writeLog(db, req.user, 'user.update', 'users', u.name);
    return { ok: true };
  });

  // ------------------------------------------------------------------ company + parameters
  app.get('/api/dvcs', async () => db.prepare('SELECT * FROM dvcs LIMIT 1').get());
  app.put('/api/dvcs', async req => {
    adminOnly(req);
    const cols = ['ten_dvcs', 'dia_chi', 'dc_eng', 'tel', 'fax', 'email', 'ma_thue', 'dc_vat', 'quan_vat', 'tp_vat', 'nguoi_dai_dien', 'ke_toan_truong', 'nguoi_lap_bieu', 'nganh_nghe', 'ma_cqt', 'ten_cqt', 'dai_ly_thue', 'mst_dai_ly'];
    const cur = db.prepare('SELECT * FROM dvcs LIMIT 1').get();
    const b = req.body || {};
    if (!String(b.ten_dvcs ?? cur.ten_dvcs).trim()) throw new HttpError(400, 'Tên đơn vị không được để trống');
    const vals = cols.map(c => String(b[c] ?? cur[c] ?? '').trim());
    db.prepare(`UPDATE dvcs SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE ma_dvcs = ?`).run(...vals, cur.ma_dvcs);
    writeLog(db, req.user, 'dvcs.update', 'dvcs', cur.ma_dvcs);
    return db.prepare('SELECT * FROM dvcs LIMIT 1').get();
  });
  app.get('/api/params', async () => db.prepare('SELECT name, value, descr FROM memvar ORDER BY name').all());
  app.put('/api/params', async req => {
    adminOnly(req);
    const upd = db.prepare('UPDATE memvar SET value = ? WHERE name = ?');
    tx(db, () => {
      for (const [name, value] of Object.entries(req.body || {})) {
        if (!db.prepare('SELECT 1 FROM memvar WHERE name = ?').get(name)) throw new HttpError(400, `Tham số không tồn tại: ${name}`);
        if (name === 'M_Khoa_So_Den' && String(value) !== '' && !(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === String(value))) throw new HttpError(400, 'Ngày khóa số phải có dạng YYYY-MM-DD hoặc để trống');
        if (name === 'M_Hieu_Luc_Luong') { try { const a = JSON.parse(String(value)); if (!Array.isArray(a) || a.some(x => !/^\d{4}-\d{2}$/.test(x?.tu))) throw new Error('x'); } catch { throw new HttpError(400, 'Tham số theo kỳ hiệu lực phải là JSON dạng [{"tu":"YYYY-MM", "tran_bh":..., "tran_bhtn":..., "giam_tru_ban_than":..., "giam_tru_phu_thuoc":..., "bieu_thue":[[giới hạn, thuế suất], ...]}]'); } }
        if (name === 'M_Bieu_Thue_TNCN') { try { const a = JSON.parse(String(value)); if (!Array.isArray(a) || !a.length) throw new Error('x'); } catch { throw new HttpError(400, 'Biểu thuế TNCN phải là JSON dạng [[giới hạn, thuế suất], ...]'); } }
        upd.run(String(value), name);
      }
    });
    writeLog(db, req.user, 'params.update', 'memvar', '');
    return db.prepare('SELECT name, value, descr FROM memvar ORDER BY name').all();
  });
  app.get('/api/years', async () => {
    const years = db.prepare('SELECT DISTINCT nam FROM ct UNION SELECT DISTINCT nam FROM du_dau_tk ORDER BY nam').all().map(r => r.nam);
    const now = new Date().getFullYear();
    return [...new Set([...years, now])].sort((a, b) => b - a);
  });

  // ------------------------------------------------------------------ generic catalogs
  const getDef = getCatalogDef;
  const cleanRow = (def, body, key) => cleanCatalogRow(db, def, body, key);
  const validKey = validCatalogKey;

  app.get('/api/cat', async () => Object.entries(CATALOGS).map(([name, d]) => ({
    name, title: d.title, key: d.key, columns: Object.entries(d.cols).map(([c, s]) => ({ name: c, type: s.type, max: s.max })), required: d.required,
  })));

  app.get('/api/cat/:name', async req => {
    const def = getDef(req.params.name);
    const { q = '', limit = 500, offset = 0, active } = req.query;
    const p = { limit: Math.min(Number(limit) || 500, 5000), offset: Number(offset) || 0 };
    const where = [];
    if (q) { where.push(`(${def.search.map(c => `${c} LIKE :q`).join(' OR ')})`); p.q = `%${q}%`; }
    if (active === '1' && 'is_active' in def.cols) where.push('is_active = 1');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM ${def.table} ${w}`).get(...(q ? [{ q: p.q }] : []));
    const rows = db.prepare(`SELECT * FROM ${def.table} ${w} ORDER BY ${def.order} LIMIT :limit OFFSET :offset`).all(p);
    return { total: n, rows };
  });

  app.get('/api/cat/:name/:key', async req => {
    const def = getDef(req.params.name);
    const row = db.prepare(`SELECT * FROM ${def.table} WHERE ${def.key} = ?`).get(req.params.key);
    if (!row) throw new HttpError(404, 'Không tìm thấy');
    return row;
  });

  // the chart of accounts drives every report: only administrators change it (other catalogs: any signed-in user)
  const guardAccounts = req => { if (req.params.name === 'tk') adminOnly(req); };
  app.post('/api/cat/:name', async (req, reply) => {
    guardAccounts(req);
    const def = getDef(req.params.name);
    const key = validKey(def, (req.body || {})[def.key]);
    if (db.prepare(`SELECT 1 FROM ${def.table} WHERE ${def.key} = ?`).get(key)) throw new HttpError(409, `Mã ${key} đã tồn tại`);
    const row = cleanRow(def, req.body || {}, key);
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO ${def.table} (${cols.join(',')}) VALUES (${cols.map(c => ':' + c).join(',')})`).run(row);
    writeLog(db, req.user, 'catalog.create', def.table, key);
    reply.code(201);
    return db.prepare(`SELECT * FROM ${def.table} WHERE ${def.key} = ?`).get(key);
  });

  app.put('/api/cat/:name/:key', async req => {
    guardAccounts(req);
    const def = getDef(req.params.name);
    const key = req.params.key;
    const cur = db.prepare(`SELECT * FROM ${def.table} WHERE ${def.key} = ?`).get(key);
    if (!cur) throw new HttpError(404, 'Không tìm thấy');
    const row = cleanRow(def, { ...cur, ...(req.body || {}) }, key);
    delete row[def.key];
    // a tax code already used on vouchers keeps its rate and side: changing it would silently re-classify filed periods
    if (req.params.name === 'thue' && ['thue_suat', 'loai_thue', 'khau_tru'].some(c => Number(row[c]) !== Number(cur[c]))
      && db.prepare('SELECT 1 FROM ct_ct WHERE ma_thue = ? LIMIT 1').get(key)) {
      throw new HttpError(409, `Mã thuế ${key} đã dùng trên chứng từ: không đổi thuế suất, loại thuế, khấu trừ. Hãy tạo mã thuế mới.`);
    }
    const sets = Object.keys(row).map(c => `${c} = :${c}`).join(', ');
    return tx(db, () => {
      db.prepare(`UPDATE ${def.table} SET ${sets} WHERE ${def.key} = :__key`).run({ ...row, __key: key });
      writeLog(db, req.user, 'catalog.update', def.table, key);
      const saved = db.prepare(`SELECT * FROM ${def.table} WHERE ${def.key} = ?`).get(key);
      // an object's name / tax code / address copied onto vouchers follows the edit
      if (req.params.name === 'dt') return { ...saved, phieu_cap_nhat: refreshObjectCopies(db, cur, saved) };
      return saved;
    });
  });

  app.delete('/api/cat/:name/:key', async req => {
    guardAccounts(req);
    const def = getDef(req.params.name);
    const key = req.params.key;
    if (def.protect?.includes(key)) throw new HttpError(400, `Không được xóa mã ${key}`);
    if (!db.prepare(`SELECT 1 FROM ${def.table} WHERE ${def.key} = ?`).get(key)) throw new HttpError(404, 'Không tìm thấy');
    for (const [label, sql] of Object.entries(def.refs || {})) {
      const n = Object.values(db.prepare(sql).get({ k: key }))[0];
      if (n > 0) throw new HttpError(409, `Không thể xóa ${key}: đang được dùng trong ${label} (${n})`);
    }
    db.prepare(`DELETE FROM ${def.table} WHERE ${def.key} = ?`).run(key);
    writeLog(db, req.user, 'catalog.delete', def.table, key);
    return { ok: true };
  });

  // Voucher types are fixed by the program; only the default account can be changed.
  app.get('/api/voucher-types', async () => db.prepare('SELECT * FROM dm_ct ORDER BY enabled DESC, ma_ct').all());
  app.put('/api/voucher-types/:ma', async req => {
    adminOnly(req);
    const tk = String((req.body || {}).tk_mac_dinh ?? '').trim();
    if (tk && !db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(tk)) throw new HttpError(400, `Tài khoản không tồn tại: ${tk}`);
    const r = db.prepare('UPDATE dm_ct SET tk_mac_dinh = ? WHERE ma_ct = ?').run(tk, req.params.ma);
    if (!r.changes) throw new HttpError(404, 'Không tìm thấy');
    return db.prepare('SELECT * FROM dm_ct WHERE ma_ct = ?').get(req.params.ma);
  });

  // ------------------------------------------------------------------ vouchers
  app.get('/api/vouchers', async req => listVouchers(db, req.query));
  app.get('/api/vouchers/next-number', async req => {
    const { ma_ct, nam } = req.query;
    if (!ma_ct || !/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Thiếu mã chứng từ hoặc năm');
    return { so_ct: nextVoucherNumber(db, String(ma_ct).toUpperCase(), Number(nam)) };
  });
  app.get('/api/vouchers/:id', async req => {
    const v = getVoucher(db, Number(req.params.id));
    if (!v) throw new HttpError(404, 'Không tìm thấy chứng từ');
    return v;
  });
  app.post('/api/vouchers', async (req, reply) => {
    // `nguon` marks vouchers owned by an automatic run (removeAutoVouchers deletes by it): a client may not set it
    const v = createVoucher(db, { ...(req.body || {}), nguon: '' }, req.user);
    reply.code(201);
    return v;
  });
  app.put('/api/vouchers/:id', async req => updateVoucher(db, Number(req.params.id), req.body || {}, req.user));
  app.get('/api/kiem-tra/chung-tu', async req => kiemTraChungTu(db, { nam: req.query.nam }));
  app.delete('/api/vouchers/:id', async req => {
    deleteVoucher(db, Number(req.params.id), req.user);
    return { ok: true };
  });

  // ------------------------------------------------------------------ opening balances
  app.get('/api/opening', async req => {
    const nam = Number(req.query.nam);
    if (!nam) throw new HttpError(400, 'Thiếu năm');
    return db.prepare(`SELECT d.tk, t.ten_tk, d.ma_dt, o.ten_dt, d.ma_tte, d.du_no_nt, d.du_no, d.du_co_nt, d.du_co
        FROM du_dau_tk d LEFT JOIN dm_tk t ON t.tk = d.tk LEFT JOIN dm_dt o ON o.ma_dt = d.ma_dt WHERE d.nam = ? ORDER BY d.tk, d.ma_dt`).all(nam);
  });
  app.post('/api/opening/chuyen-so-du', async req => {
    adminOnly(req);
    const b = postBody(req, ['nam']);
    return chuyenSoDu(db, { nam: b.nam, ghi_de: !!b.ghi_de, preview: !!b.preview }, req.user, backupFirst);
  });
  app.put('/api/opening', async req => {
    adminOnly(req);
    const { nam, rows } = req.body || {};
    return saveOpening(db, nam, rows, req.user);
  });

  // ------------------------------------------------------------------ Excel import (catalogs + opening balances)
  app.addContentTypeParser('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (req, body, done) => done(null, body));
  app.get('/api/import/template', async (req, reply) => {
    adminOnly(req);
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', 'attachment; filename="mau-nhap-du-lieu.xlsx"');
    return buildTemplate(db);
  });
  // e-invoice XML (hoadondientu.gdt.gov.vn): body = { files: [{ name, xml }], ...options }; up to 500 invoices per call
  app.post('/api/hoa-don-dien-tu/xem-truoc', { bodyLimit: 30 * 1024 * 1024 }, async req => xemTruocHoaDon(db, (req.body || {}).files));
  app.post('/api/hoa-don-dien-tu/nhap', { bodyLimit: 30 * 1024 * 1024 }, async req => {
    const b = req.body || {};
    const r = nhapHoaDon(db, b.files, { tk_mua: b.tk_mua, tk_tt_mua: b.tk_tt_mua, tk_ban: b.tk_ban, tk_tt_ban: b.tk_tt_ban, chon: b.chon, dong: b.dong }, req.user);
    writeLog(db, req.user, 'einvoice.import', 'ct', `${r.so_nhap} hóa đơn`);
    return r;
  });
  app.post('/api/import/excel', async req => {
    adminOnly(req);
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Chưa chọn file Excel (.xlsx)');
    const q = req.query || {};
    return importWorkbook(db, req.body, { nam: Number(q.nam), apply: q.apply === '1', thay_so_du: q.thay_so_du !== '0' }, req.user);
  });

  // ------------------------------------------------------------------ period-end automatic vouchers
  const postBody = (req, keys) => {
    const b = req.body || {};
    for (const k of keys) if (b[k] === undefined || b[k] === '') throw new HttpError(400, `Thiếu tham số ${k}`);
    return b;
  };
  app.post('/api/tong-hop/ket-chuyen', async req => { const b = postBody(req, ['nam', 'thang']); return ketChuyen(db, { nam: b.nam, thang: b.thang, preview: !!b.preview }, req.user); });
  app.post('/api/tong-hop/chenh-lech-ty-gia', async req => { const b = postBody(req, ['nam', 'den_ngay']); return chenhLechTyGia(db, { nam: b.nam, den_ngay: b.den_ngay, rates: b.rates || {}, preview: !!b.preview }, req.user); });
  app.get('/api/tong-hop/trang-thai', async req => trangThaiCuoiThang(db, { nam: req.query.nam, thang: req.query.thang, kieu_gtgt: req.query.kieu_gtgt }));
  app.post('/api/tong-hop/cuoi-thang', async req => {
    const b = postBody(req, ['nam', 'thang']);
    const r = chayCuoiThang(db, { nam: b.nam, thang: b.thang, kieu_gtgt: b.kieu_gtgt === 'Q' ? 'Q' : 'M', steps: { tinhGiaVon, tinhKhauHao, phanBoCcdc, tinhLuong, tinhGiaThanh } }, req.user);
    writeLog(db, req.user, 'tonghop.cuoithang', 'ct', `${b.nam}-${b.thang}`, r.xong ? 'ok' : 'dừng');
    return r;
  });
  app.post('/api/tong-hop/khau-tru-gtgt',async req => { const b = postBody(req, ['nam', 'ky']); return khauTruGtgt(db, { nam: b.nam, kieu: b.kieu === 'Q' ? 'Q' : 'M', ky: b.ky, preview: !!b.preview }, req.user); });
  app.post('/api/tong-hop/thue-tndn', async req => { const b = postBody(req, ['nam', 'so_thue']); return hachToanTndn(db, { nam: b.nam, so_thue: b.so_thue, preview: !!b.preview }, req.user); });
  app.post('/api/tong-hop/khau-hao',async req => { const b = postBody(req, ['nam', 'thang']); return tinhKhauHao(db, b, req.user); });
  app.post('/api/tong-hop/phan-bo', async req => { const b = postBody(req, ['nam', 'thang']); return phanBoCcdc(db, b, req.user); });
  app.post('/api/tong-hop/gia-thanh', async req => { const b = postBody(req, ['nam', 'thang']); return tinhGiaThanh(db, { nam: b.nam, thang: b.thang, dang_do: b.dang_do, preview: !!b.preview }, req.user); });
  // construction projects: handover (nghiệm thu) moves the project's 154 balance to 632
  app.get('/api/cong-trinh', async req => bangCongTrinh(db, { den: req.query.den }));
  app.post('/api/cong-trinh/nghiem-thu', async req => {
    const b = postBody(req, ['ma_sp', 'ngay']);
    const r = nghiemThu(db, { ma_sp: b.ma_sp, ngay: b.ngay, kieu: b.kieu, gia_tri: b.gia_tri, ban_giao: !!b.ban_giao, preview: !!b.preview }, req.user);
    if (r.ct) writeLog(db, req.user, 'congtrinh.nghiemthu', 'ct', r.ct.so_ct, `${r.ma_sp} ${r.so_tien}`);
    return r;
  });
  app.get('/api/gia-thanh/dang-do',async req => getDangDo(db, Number(req.query.nam), Number(req.query.thang)));

  // ------------------------------------------------------------------ fixed assets, tools, employees (simple CRUD)
  const crud = (base, key, { list, save, remove, label }) => {
    app.get(base, async () => list(db));
    app.post(base, async (req, reply) => { const r = save(db, req.body || {}, true); writeLog(db, req.user, `${label}.create`, label, r[key]); reply.code(201); return r; });
    app.put(`${base}/:key`, async req => { const r = save(db, { ...(req.body || {}), [key]: req.params.key }, false); writeLog(db, req.user, `${label}.update`, label, r[key]); return r; });
    app.delete(`${base}/:key`, async req => { remove(db, req.params.key); writeLog(db, req.user, `${label}.delete`, label, req.params.key); return { ok: true }; });
  };
  crud('/api/ts', 'ma_ts', { list: listTs, save: saveTs, remove: deleteTs, label: 'ts' });
  crud('/api/ccdc', 'ma_cc', { list: listCc, save: saveCc, remove: deleteCc, label: 'ccdc' });
  crud('/api/nv', 'ma_nv', { list: listNv, save: saveNv, remove: deleteNv, label: 'nv' });
  app.get('/api/cong', async req => getCong(db, Number(req.query.nam), Number(req.query.thang)));
  app.put('/api/cong', async req => { const b = postBody(req, ['nam', 'thang', 'rows']); return putCong(db, Number(b.nam), Number(b.thang), b.rows); });
  app.post('/api/luong/tinh', async req => { const b = postBody(req, ['nam', 'thang']); return tinhLuong(db, { nam: Number(b.nam), thang: Number(b.thang), hach_toan: !!b.hach_toan }, req.user); });
  app.get('/api/luong', async req => getLuong(db, Number(req.query.nam), Number(req.query.thang)));

  // ------------------------------------------------------------------ VAT return (01/GTGT) + HTKK export
  const kyParams = q => ({ kieu: q.kieu === 'Q' ? 'Q' : 'M', nam: q.nam, ky: q.ky, so_lan: Number(q.so_lan) || 0 });
  app.get('/api/to-khai', async () => listToKhai(db));
  app.get('/api/to-khai/gtgt', async req => getToKhai(db, kyParams(req.query)));
  app.post('/api/to-khai/gtgt', async req => {
    const b = postBody(req, ['nam', 'ky']);
    const r = luuToKhai(db, { ...kyParams(b), nhap: b.nhap || {}, trang_thai: b.trang_thai || 'nhap' });
    writeLog(db, req.user, 'tokhai.save', 'to_khai', r.ky_code, `so_lan=${r.so_lan} ${r.trang_thai}`);
    return r;
  });
  // annual returns: 03/TNDN (kind = tndn) and 05/QTT-TNCN (kind = tncn)
  app.get('/api/quyet-toan/:kind', async req => getQuyetToan(db, req.params.kind, { nam: req.query.nam, so_lan: Number(req.query.so_lan) || 0 }));
  app.post('/api/quyet-toan/:kind/tinh', async req => tinhQuyetToan(db, req.params.kind, { nam: (req.body || {}).nam, nhap: (req.body || {}).nhap || {} }));
  app.post('/api/quyet-toan/:kind', async req => {
    const b = postBody(req, ['nam']);
    const r = luuQuyetToan(db, req.params.kind, { nam: b.nam, nhap: b.nhap || {}, so_lan: Number(b.so_lan) || 0, trang_thai: b.trang_thai || 'nhap' });
    writeLog(db, req.user, 'quyettoan.save', 'to_khai', `${req.params.kind} ${r.ky_code}`, `so_lan=${r.so_lan} ${r.trang_thai}`);
    return r;
  });
  app.get('/api/quyet-toan/:kind/xlsx', async (req, reply) => {
    const buf = await xuatExcelQuyetToan(db, req.params.kind, { nam: req.query.nam });
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="quyet-toan-${req.params.kind}-${req.query.nam}.xlsx"`);
    return buf;
  });
  app.get('/api/quyet-toan/:kind/xml', async (req, reply) => {
    const q = req.query;
    const xml = xuatXmlQuyetToan(db, req.params.kind, { nam: q.nam, so_lan: Number(q.so_lan) || 0, extra: { nguoiKy: q.nguoi_ky || '', maCqt: q.ma_cqt || '', tenCqt: q.ten_cqt || '' } });
    reply.header('Content-Type', 'application/xml; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${req.params.kind === 'tndn' ? '03TNDN' : '05QTT-TNCN'}-${q.nam}.xml"`);
    writeLog(db, req.user, 'quyettoan.xml', 'to_khai', `${req.params.kind} Y${q.nam}`);
    return xml;
  });
  app.delete('/api/to-khai/:id', async req => { adminOnly(req); xoaToKhai(db, Number(req.params.id)); return { ok: true }; });
  app.get('/api/to-khai/gtgt/giam-thue/xlsx', async (req, reply) => {
    const data = getToKhai(db, kyParams(req.query));
    const buf = await xuatExcelGiamThue(data, db.prepare('SELECT * FROM dvcs LIMIT 1').get() || {}, { gop: req.query.gop === '1' });
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="PL-giam-thue-GTGT-${data.ky_code}.xlsx"`);
    return buf;
  });
  app.get('/api/to-khai/gtgt/xml', async (req, reply) => {
    const p = kyParams(req.query);
    const data = getToKhai(db, p);
    const dvcsRow = db.prepare('SELECT * FROM dvcs LIMIT 1').get();
    const xml = toHtkkXml(db, data, dvcsRow, { nguoiKy: req.query.nguoi_ky || dvcsRow.nguoi_dai_dien || '', maCqt: req.query.ma_cqt || dvcsRow.ma_cqt || '', tenCqt: req.query.ten_cqt || dvcsRow.ten_cqt || '' });
    reply.header('Content-Type', 'application/xml; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="01GTGT-${data.ky_code}.xml"`);
    writeLog(db, req.user, 'tokhai.xml', 'to_khai', data.ky_code);
    return xml;
  });

  // ------------------------------------------------------------------ budget, backup
  app.get('/api/ke-hoach', async req => getKeHoach(db, Number(req.query.nam)));
  app.put('/api/ke-hoach', async req => {
    const b = postBody(req, ['nam', 'rows']);
    return tx(db, () => putKeHoach(db, Number(b.nam), b.rows));
  });
  app.get('/api/backup', async (req, reply) => {
    adminOnly(req);
    const file = path.join(os.tmpdir(), `tnhh-backup-${crypto.randomBytes(6).toString('hex')}.db`);
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    writeLog(db, req.user, 'backup', 'db', stamp);
    const stream = fs.createReadStream(file);
    stream.on('close', () => fs.rm(file, { force: true }, () => {}));
    reply.header('Content-Type', 'application/octet-stream');
    reply.header('Content-Disposition', `attachment; filename="tnhh-${stamp}.db"`);
    return reply.send(stream);
  });

  // restore: an uploaded backup (raw .db bytes, ?preview=1 only describes it) or one of data/backups; admin only
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 500 * 1024 * 1024 }, (req, body, done) => done(null, body));
  app.get('/api/backups', async req => { adminOnly(req); return listBackups(db); });
  app.post('/api/khoi-phuc', async req => { adminOnly(req); return restoreFromUpload(db, req.body, { preview: req.query.preview === '1' }, req.user); });
  app.post('/api/khoi-phuc/ban-sao', async req => { adminOnly(req); const b = req.body || {}; return restoreFromBackup(db, b.file, { preview: !!b.preview }, req.user); });

  // ------------------------------------------------------------------ inventory
  app.get('/api/opening-stock', async req => {
    const nam = Number(req.query.nam);
    if (!nam) throw new HttpError(400, 'Thiếu năm');
    return { rows: getOpeningStock(db, nam), kiem_tra: openingStockCheck(db, nam) };
  });
  app.put('/api/opening-stock', async req => {
    adminOnly(req);
    return putOpeningStock(db, Number((req.body || {}).nam), (req.body || {}).rows, req.user);
  });
  app.post('/api/inventory/cost', async req => {
    adminOnly(req);
    const nam = Number((req.body || {}).nam);
    if (!nam) throw new HttpError(400, 'Thiếu năm');
    const res = tx(db, () => tinhGiaVon(db, nam, 1, Number((req.body || {}).den_thang) || 12));
    writeLog(db, req.user, 'inventory.cost', 'kho_ps', String(nam), JSON.stringify(res));
    return res;
  });
  app.get('/api/inventory/negative', async req => negativeStock(db, { nam: Number(req.query.nam) }));

  // ------------------------------------------------------------------ reports (JSON or CSV)
  const REPORTS = {
    'trial-balance': { fn: trialBalance, pick: r => r.rows },
    ledger: { fn: accountLedger, pick: r => r.rows },
    'debt-summary': { fn: debtSummary, pick: r => r.rows },
    'balance-sheet': { fn: balanceSheet, pick: r => r.rows },
    'income-statement': { fn: incomeStatement, pick: r => r.rows },
    'vat-list': { fn: vatList, pick: r => r.rows },
    'stock-summary': { fn: stockSummary, pick: r => r.rows },
    'general-journal': { fn: generalJournal, pick: r => r.rows },
    'phan-tich': { fn: phanTich, pick: r => r.rows },
    'tuoi-no': { fn: tuoiNo, pick: r => r.rows },
    'ke-hoach': { fn: soSanhKeHoach, pick: r => r.rows },
    'tncn-thang': { fn: tncnThang, pick: r => r.rows },
    'tncn-quyet-toan': { fn: tncnQuyetToan, pick: r => r.rows },
    'cash-flow': { fn: cashFlow, pick: r => r.rows },
    'cit-provisional': { fn: citTamTinh, pick: r => [r] },
    'bang-khau-hao': { fn: bangKhauHao, pick: r => r.rows },
    'bang-phan-bo': { fn: bangPhanBo, pick: r => r.rows },
    'bang-luong': { fn: (d, q) => getLuong(d, Number(q.nam), Number(q.thang)), pick: r => r.rows },
    'stock-card': { fn: stockCard, pick: r => r.rows },
  };
  app.get('/api/reports/:name', async (req, reply) => {
    const rep = REPORTS[req.params.name];
    if (!rep) throw new HttpError(404, 'Báo cáo không tồn tại');
    const { format, ...params } = req.query;
    if (!params.nam) throw new HttpError(400, 'Thiếu năm làm việc');
    const data = rep.fn(db, params);
    if (format === 'csv') {
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${req.params.name}-${params.nam}.csv"`);
      return toCsv(rep.pick(data), REPORT_COLUMNS[req.params.name]);
    }
    if (format === 'xlsx') {
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${req.params.name}-${params.nam}.xlsx"`);
      return toXlsx(rep.pick(data), REPORT_COLUMNS[req.params.name], req.params.name);
    }
    return data;
  });

  // ------------------------------------------------------------------ home dashboard + global search
  app.get('/api/dashboard', async req => {
    const nam = Number(req.query.nam) || new Date().getFullYear();
    const now = new Date();
    const asked = Number(req.query.thang);
    const month = asked >= 1 && asked <= 12 ? asked : (nam === now.getFullYear() ? now.getMonth() + 1 : 12);
    const from = `${nam}-${String(month).padStart(2, '0')}-01`;
    const to = new Date(Date.UTC(nam, month, 0)).toISOString().slice(0, 10);
    const vin = vatList(db, { nam, tu: from, den: to, loai: 'in' });
    const vout = vatList(db, { nam, tu: from, den: to, loai: 'out' });
    const open = db.prepare('SELECT COALESCE(SUM(du_no),0) AS no, COALESCE(SUM(du_co),0) AS co, COUNT(*) AS n FROM du_dau_tk WHERE nam = ?').get(nam);
    return {
      nam, thang: month, tu: from, den: to,
      vat_vao: { so_hoa_don: vin.totals.so_hoa_don, can_ra_soat: vin.totals.so_dong_can_ra_soat, thue: vin.totals.thue, doi_chieu_khop: vin.doi_chieu.khop },
      vat_ra: { so_hoa_don: vout.totals.so_hoa_don, can_ra_soat: vout.totals.so_dong_can_ra_soat, thue: vout.totals.thue },
      so_du_dau: { co_du_lieu: open.n > 0, can_doi: open.no === open.co, chenh_lech: open.no - open.co },
      so_chung_tu_nam: db.prepare('SELECT COUNT(*) AS n FROM ct WHERE nam = ?').get(nam).n,
    };
  });

  app.get('/api/search', async req => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return { vouchers: [], objects: [], accounts: [] };
    const like = `%${q}%`;
    return {
      vouchers: db.prepare('SELECT id, ma_ct, so_ct, ngay_ct, dien_giai0 FROM ct WHERE so_ct LIKE ? OR dien_giai0 LIKE ? OR ong_ba LIKE ? ORDER BY ngay_ct DESC LIMIT 6').all(like, like, like),
      objects: db.prepare('SELECT ma_dt, ten_dt FROM dm_dt WHERE ma_dt LIKE ? OR ten_dt LIKE ? OR ma_so_thue LIKE ? ORDER BY ma_dt LIMIT 6').all(like, like, like),
      accounts: db.prepare('SELECT tk, ten_tk FROM dm_tk WHERE tk LIKE ? OR ten_tk LIKE ? ORDER BY tk LIMIT 6').all(`${q}%`, like),
    };
  });

  app.get('/api/log', async req => {
    adminOnly(req);
    return db.prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 300').all();
  });

  return app;
}
