// Reset the database for another business: remove every transaction and the business-specific catalogs, keep the master data
// that every company needs (chart of accounts, taxes, currencies, transaction types, voucher types, warehouses, parameters, users).
import fs from 'node:fs';
import path from 'node:path';
import { tx } from '../db.js';
import { HttpError, writeLog } from './vouchers.js';

export const CONFIRM_TEXT = 'XOA DU LIEU';

// children first so foreign keys never block a delete
const TRANSACTIONS = ['so_cai', 'kho_ps', 'ts_kh', 'ccdc_pb', 'ct_ct', 'ct', 'luong', 'cong', 'gia_thanh_dd', 'ke_hoach', 'tong_hop_log', 'to_khai', 'du_dau_tk', 'ton_dau'];
const BUSINESS_CATALOGS = ['ts', 'ccdc', 'nv', 'dm_hd', 'dm_dt', 'dm_nh_dt', 'dm_vt', 'dm_nh_vt', 'dm_km', 'dm_bp', 'dm_sp'];
const RESET_PARAMS = { M_Khoa_So_Den: '', M_Dieu_Chinh_TNDN: '0' };

const count = (db, t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
const exists = (db, t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

/** Copy of the database taken before anything is deleted; returns the file path ('' for an in-memory database). */
export function backupFirst(db, prefix = 'truoc-khi-xoa') {
  const file = db.prepare('PRAGMA database_list').all().find(r => r.name === 'main')?.file;
  if (!file) return '';
  const dir = path.join(path.dirname(file), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  // two backups in the same second (e.g. restoring the copy just taken) must not collide: VACUUM INTO refuses an existing file
  let target = path.join(dir, `${prefix}-${stamp}.db`);
  for (let i = 2; fs.existsSync(target); i++) target = path.join(dir, `${prefix}-${stamp}-${i}.db`);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return target;
}

export function previewReset(db) {
  const tables = [...TRANSACTIONS, ...BUSINESS_CATALOGS].filter(t => exists(db, t));
  return Object.fromEntries(tables.map(t => [t, count(db, t)]));
}

/**
 * @param opts.xac_nhan      must equal CONFIRM_TEXT
 * @param opts.giu_danh_muc  keep objects, items, departments, products, contracts, employees, assets and tools
 * @param opts.ten_dvcs      new company name (optional)
 * @param opts.xoa_thong_tin_dvcs  also clear address, tax code, phone, etc. of the company record
 */
export function resetData(db, opts, user) {
  if (String(opts.xac_nhan || '').trim().toUpperCase() !== CONFIRM_TEXT) throw new HttpError(400, `Gõ chính xác "${CONFIRM_TEXT}" để xác nhận`);
  const ten = opts.ten_dvcs === undefined ? undefined : String(opts.ten_dvcs).trim();
  if (ten !== undefined && !ten) throw new HttpError(400, 'Tên đơn vị không được để trống');
  const backup = backupFirst(db);
  const deleted = {};
  tx(db, () => {
    const targets = [...TRANSACTIONS, ...(opts.giu_danh_muc ? [] : BUSINESS_CATALOGS)].filter(t => exists(db, t));
    for (const t of targets) { deleted[t] = count(db, t); db.exec(`DELETE FROM ${t}`); }
    const seq = db.prepare('DELETE FROM sqlite_sequence WHERE name = ?');
    for (const t of ['ct', 'ct_ct', 'so_cai', 'kho_ps', 'to_khai', 'tong_hop_log']) seq.run(t);
    const upParam = db.prepare('UPDATE memvar SET value = ? WHERE name = ?');
    for (const [k, v] of Object.entries(RESET_PARAMS)) upParam.run(v, k);
    db.exec('DELETE FROM action_log');
    const cur = db.prepare('SELECT * FROM dvcs LIMIT 1').get();
    if (opts.xoa_thong_tin_dvcs) {
      db.prepare("UPDATE dvcs SET dia_chi = '', dc_eng = '', tel = '', fax = '', email = '', ma_thue = '', dc_vat = '', quan_vat = '', tp_vat = '', nguoi_dai_dien = '', ke_toan_truong = '', nguoi_lap_bieu = '', nganh_nghe = '', ma_cqt = '', ten_cqt = '', dai_ly_thue = '', mst_dai_ly = '' WHERE ma_dvcs = ?").run(cur.ma_dvcs);
    }
    if (ten !== undefined) db.prepare('UPDATE dvcs SET ten_dvcs = ? WHERE ma_dvcs = ?').run(ten, cur.ma_dvcs);
    writeLog(db, user, 'system.reset', 'database', cur.ma_dvcs, `giu_danh_muc=${!!opts.giu_danh_muc}; backup=${backup ? path.basename(backup) : 'none'}`);
  });
  db.exec('VACUUM');
  return { ok: true, backup: backup ? path.basename(backup) : '', deleted, company: db.prepare('SELECT * FROM dvcs LIMIT 1').get() };
}
