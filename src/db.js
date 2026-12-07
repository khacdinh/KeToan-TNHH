import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chartOfAccounts, TAXES, CURRENCIES, VOUCHER_TYPES, TRANSACTION_TYPES, INVOICE_TYPES, PARAMS, PAYROLL_PARAMS } from './seed-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const key = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${key}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 32);
  const real = Buffer.from(key, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

/** Run fn inside a transaction; rolls back and rethrows on error. */
export function tx(db, fn) {
  if (db.isTransaction) return fn();          // already inside a transaction: join it (the outermost call commits or rolls back)
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

let dryRunSeq = 0;
/**
 * Run fn and undo everything it wrote (a "Xem trước" / preview that has to remove the period's previous automatic voucher
 * to compute its figures). Works inside or outside an open transaction.
 */
export function dryRun(db, fn) {
  const name = `dry_run_${++dryRunSeq}`;
  db.exec(`SAVEPOINT ${name}`);
  try { return fn(); } finally { db.exec(`ROLLBACK TO ${name}`); db.exec(`RELEASE ${name}`); }
}

export function openDb(file = path.join(here, '..', 'data', 'tnhh.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');   // the AI assistant (MCP) may write the same file: wait for its lock instead of failing
  db.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  migrate(db);
  seedIfEmpty(db);
  return db;
}

// Columns added after the first release; applied to databases created by earlier versions.
const NEW_COLUMNS = [
  ['dm_ct', 'kind', "TEXT NOT NULL DEFAULT 'cash'"],
  ['dm_thue', 'nhom', "TEXT NOT NULL DEFAULT 'chiu'"],
  ['ct', 'ma_kho', "TEXT DEFAULT ''"], ['ct', 'nguon', "TEXT DEFAULT ''"],
  ['ct_ct', 'ma_vt', "TEXT DEFAULT ''"], ['ct_ct', 'ma_kho', "TEXT DEFAULT ''"], ['ct_ct', 'tk_vt', "TEXT DEFAULT ''"], ['ct_ct', 'tk_gv', "TEXT DEFAULT ''"],
  ['ct_ct', 'so_luong', 'REAL NOT NULL DEFAULT 0'], ['ct_ct', 'gia_nt', 'REAL NOT NULL DEFAULT 0'], ['ct_ct', 'gia_von', 'REAL NOT NULL DEFAULT 0'],
  ['ct_ct', 'von_tay', 'INTEGER NOT NULL DEFAULT 0'], ['ct_ct', 'ma_dt2', "TEXT DEFAULT ''"],
  ['dvcs', 'nguoi_dai_dien', "TEXT DEFAULT ''"], ['dvcs', 'ke_toan_truong', "TEXT DEFAULT ''"], ['dvcs', 'nguoi_lap_bieu', "TEXT DEFAULT ''"], ['dvcs', 'nganh_nghe', "TEXT DEFAULT ''"],
  ['dvcs', 'ma_cqt', "TEXT DEFAULT ''"], ['dvcs', 'ten_cqt', "TEXT DEFAULT ''"], ['dvcs', 'dai_ly_thue', "TEXT DEFAULT ''"], ['dvcs', 'mst_dai_ly', "TEXT DEFAULT ''"],
  ['so_cai', 'ma_dt2', "TEXT DEFAULT ''"], ['so_cai', 'is_gv', 'INTEGER NOT NULL DEFAULT 0'], ['so_cai', 'ma_vt', "TEXT DEFAULT ''"],
  ['dm_sp', 'ma_dt', "TEXT DEFAULT ''"], ['dm_sp', 'tinh', "TEXT DEFAULT ''"], ['dm_sp', 'trang_thai', 'INTEGER NOT NULL DEFAULT 0'], ['dm_sp', 'dd_dau', 'REAL NOT NULL DEFAULT 0'],
  ['nv', 'ma_sp', "TEXT DEFAULT ''"], ['ts', 'ma_sp', "TEXT DEFAULT ''"], ['ccdc', 'ma_sp', "TEXT DEFAULT ''"],
];

function migrate(db) {
  for (const [table, col, ddl] of NEW_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  }
  const addMv = db.prepare('INSERT OR IGNORE INTO memvar (name, value, descr) VALUES (?,?,?)');
  if (db.prepare('SELECT COUNT(*) AS n FROM memvar').get().n) for (const p of [...PARAMS, ...PAYROLL_PARAMS]) addMv.run(...p);
  if (!db.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get('dm_ct')) return;
  if (!db.prepare('SELECT COUNT(*) AS n FROM dm_ct').get().n) return;      // fresh database: seeded below
  const upCt = db.prepare(`INSERT INTO dm_ct (ma_ct, ten_ct, ten_ct_eng, tk_mac_dinh, chieu, enabled, kind) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (ma_ct) DO UPDATE SET kind = excluded.kind, enabled = 1, chieu = excluded.chieu, ten_ct = excluded.ten_ct,
      tk_mac_dinh = CASE WHEN dm_ct.tk_mac_dinh = '' THEN excluded.tk_mac_dinh ELSE dm_ct.tk_mac_dinh END`);
  for (const t of VOUCHER_TYPES) upCt.run(...t);
  const upTax = db.prepare(`INSERT INTO dm_thue (ma_thue, ten_thue, loai_thue, khau_tru, gia_co_thue, thue_suat, tk_thue, nhom) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT (ma_thue) DO UPDATE SET nhom = excluded.nhom`);
  for (const t of TAXES) upTax.run(...t);
  upgradeMasterData(db);
}

/** Master data added after the first release, applied to databases created by earlier versions (idempotent). */
function upgradeMasterData(db) {
  tx(db, () => {
    const chart = new Map(chartOfAccounts().map(a => [a.tk, a]));
    const insTk = db.prepare(`INSERT INTO dm_tk (tk, ten_tk, ten_tk_eng, tk_me, tk_nt, tk_dt, tk_gt, tk_km, tk_bp, tk_sc)
      VALUES (:tk, :ten_tk, :ten_tk_eng, :tk_me, :tk_nt, :tk_dt, :tk_gt, :tk_km, :tk_bp, :tk_sc)`);
    const has = tk => !!db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(tk);
    // TT200: 3389 = bảo hiểm thất nghiệp (3385 = phải trả về cổ phần hóa); 33381/33382 are the children of 3338
    const moveAccount = (from, to) => {
      for (const [table, cols] of [['so_cai', ['tk_no', 'tk_co']], ['ct_ct', ['tk_no', 'tk_co', 'tk_no3', 'tk_co3']], ['ct', ['tk']], ['du_dau_tk', ['tk']], ['ke_hoach', ['tk']]]) {
        if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)) continue;
        for (const c of cols) db.prepare(`UPDATE ${table} SET ${c} = ? WHERE ${c} = ?`).run(to, from);
      }
    };
    const bhtnOnOld = db.prepare("SELECT 1 FROM dm_tk WHERE tk = '3385' AND ten_tk = 'Bảo hiểm thất nghiệp'").get();
    for (const tk of ['3389', '33381', '33382']) if (!has(tk) && chart.has(tk)) insTk.run(chart.get(tk));
    if (bhtnOnOld) {
      moveAccount('3385', '3389');
      db.prepare("UPDATE dm_tk SET ten_tk = ?, ten_tk_eng = ? WHERE tk = '3385'").run('Phải trả về cổ phần hóa', 'Payables on equitization');
    }
    if (has('3338') && db.prepare("SELECT 1 FROM so_cai WHERE tk_no = '3338' OR tk_co = '3338' LIMIT 1").get()) moveAccount('3338', '33382');
    // B01 code 123 took all of 128, so 1283 (short-term loans) was counted again in code 135; a template the user edited is left alone
    db.prepare("UPDATE bc_mau SET tk = '1281,1282,1288' WHERE mau = 'B01' AND ma_so = '123' AND tk = '128'").run();
    const insNx = db.prepare('INSERT OR IGNORE INTO dm_nx (ma_nx, ten_nx, ma_nvu, loai_ct, dk_so_cai, tk_ngam_dinh) VALUES (?,?,?,?,?,?)');
    for (const t of TRANSACTION_TYPES) insNx.run(...t);
    const insInv = db.prepare('INSERT OR IGNORE INTO dm_lhd (ma_lhd, ten_lhd, mau_so) VALUES (?,?,?)');
    if (!db.prepare('SELECT COUNT(*) AS n FROM dm_lhd').get().n) for (const t of INVOICE_TYPES) insInv.run(...t);
  });
}

function seedIfEmpty(db) {
  const has = db.prepare('SELECT COUNT(*) AS n FROM dm_tk').get().n;
  if (has) return;
  tx(db, () => {
    const insTk = db.prepare(`INSERT INTO dm_tk (tk, ten_tk, ten_tk_eng, tk_me, tk_nt, tk_dt, tk_gt, tk_km, tk_bp, tk_sc)
      VALUES (:tk, :ten_tk, :ten_tk_eng, :tk_me, :tk_nt, :tk_dt, :tk_gt, :tk_km, :tk_bp, :tk_sc)`);
    for (const a of chartOfAccounts()) insTk.run(a);

    const insThue = db.prepare('INSERT INTO dm_thue (ma_thue, ten_thue, loai_thue, khau_tru, gia_co_thue, thue_suat, tk_thue, nhom) VALUES (?,?,?,?,?,?,?,?)');
    for (const t of TAXES) insThue.run(...t);
    const insTte = db.prepare('INSERT INTO dm_tte VALUES (?,?,?)');
    for (const t of CURRENCIES) insTte.run(...t);
    const insCt = db.prepare('INSERT INTO dm_ct (ma_ct, ten_ct, ten_ct_eng, tk_mac_dinh, chieu, enabled, kind) VALUES (?,?,?,?,?,?,?)');
    for (const t of VOUCHER_TYPES) insCt.run(...t);
    const insNx = db.prepare('INSERT INTO dm_nx (ma_nx, ten_nx, ma_nvu, loai_ct, dk_so_cai, tk_ngam_dinh) VALUES (?,?,?,?,?,?)');
    for (const t of TRANSACTION_TYPES) insNx.run(...t);
    const insInv = db.prepare('INSERT INTO dm_lhd (ma_lhd, ten_lhd, mau_so) VALUES (?,?,?)');
    for (const t of INVOICE_TYPES) insInv.run(...t);
    const insMv = db.prepare('INSERT INTO memvar (name, value, descr) VALUES (?,?,?)');
    for (const p of [...PARAMS, ...PAYROLL_PARAMS]) insMv.run(...p);

    db.prepare('INSERT INTO dvcs (ma_dvcs, ten_dvcs) VALUES (?, ?)').run('A01', 'Công ty TNHH');
    db.prepare('INSERT INTO dm_kho (ma_kho, ten_kho) VALUES (?, ?)').run('K01', 'Kho chính');

    const insMau = db.prepare(`INSERT INTO bc_mau (mau, stt, in_ck, bold, bac, ts_nc, chi_tieu, chi_tieu_e, ma_so, thuyet_minh,
      cong_thuc, tk, tk_du, not_tk_du, loai_ps, loai_ts)
      VALUES (:mau, :stt, :in_ck, :bold, :bac, :ts_nc, :chi_tieu, :chi_tieu_e, :ma_so, :thuyet_minh, :cong_thuc, :tk, :tk_du, :not_tk_du, :loai_ps, :loai_ts)`);
    const mau = JSON.parse(fs.readFileSync(path.join(here, 'data', 'bc_mau.json'), 'utf8'));
    for (const r of mau) insMau.run({ tk_du: '', not_tk_du: '', loai_ps: '', loai_ts: '', ts_nc: '', thuyet_minh: '', cong_thuc: '', ...r });

    const adminUser = process.env.TNHH_ADMIN_USER || 'admin';
    const adminPass = process.env.TNHH_ADMIN_PASSWORD || 'admin';
    db.prepare('INSERT INTO users (name, full_name, pass_hash, is_admin) VALUES (?,?,?,1)')
      .run(adminUser, 'Administrator', hashPassword(adminPass));
  });
}
