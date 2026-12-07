// Khôi phục dữ liệu từ file sao lưu (.db): replaces the content of the open database with a backup's, without stopping
// the program. The backup is checked (an SQLite file of this program), brought up to the current structure on a temporary
// copy (the same automatic upgrade as at start-up), the current data is backed up first, then every table is replaced
// in one transaction. Login sessions are kept so the person restoring stays signed in when the user accounts match.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../db.js';
import { HttpError, writeLog } from './vouchers.js';
import { backupFirst } from './reset.js';

const SQLITE_HEADER = 'SQLite format 3\0';
const REQUIRED = ['ct', 'ct_ct', 'dm_tk', 'dvcs'];
const KEEP = new Set(['sessions']);                 // not replaced

/** Folder of the open database's automatic backups ('' for an in-memory database). */
export function backupDir(db) {
  const file = db.prepare('PRAGMA database_list').all().find(r => r.name === 'main')?.file;
  return file ? path.join(path.dirname(file), 'backups') : '';
}

/** Backups kept by the program (data/backups), newest first. */
export function listBackups(db) {
  const dir = backupDir(db);
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.db')).map(f => {
    const st = fs.statSync(path.join(dir, f));
    return { file: f, size: st.size, at: st.mtime.toISOString() };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

/** What a backup file holds: company, years, voucher count. Throws HttpError(400) when it is not a backup of this program. */
function inspect(file) {
  const head = Buffer.alloc(16);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, head, 0, 16, 0); } finally { fs.closeSync(fd); }
  if (head.toString('latin1') !== SQLITE_HEADER) throw new HttpError(400, 'File không phải bản sao lưu dữ liệu (.db) của phần mềm');
  let src;
  try { src = new DatabaseSync(file, { readOnly: true }); } catch { throw new HttpError(400, 'Không mở được file sao lưu (file hỏng?)'); }
  try {
    const tables = new Set(src.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name));
    const missing = REQUIRED.filter(t => !tables.has(t));
    if (missing.length) throw new HttpError(400, `File không phải dữ liệu của phần mềm kế toán này (thiếu bảng ${missing.join(', ')})`);
    const dvcs = src.prepare('SELECT * FROM dvcs LIMIT 1').get() || {};
    const years = src.prepare('SELECT MIN(nam) AS a, MAX(nam) AS b, COUNT(*) AS n FROM ct').get();
    return { ten_dvcs: dvcs.ten_dvcs || '', ma_thue: dvcs.ma_thue || '', so_chung_tu: years.n, tu_nam: years.a, den_nam: years.b };
  } finally { src.close(); }
}

const rmDb = f => { for (const x of [f, `${f}-wal`, `${f}-shm`]) fs.rmSync(x, { force: true }); };

/**
 * Replace the data of `db` with the backup in `sourceFile` (left untouched). preview = true only describes the backup.
 * Returns { ...description, sao_luu } where sao_luu is the backup of the data that was replaced.
 */
export function restoreFrom(db, sourceFile, { preview = false } = {}, user) {
  const info = inspect(sourceFile);
  if (preview) return info;
  // upgrade a private copy to the current structure, so old backups restore into today's tables
  const tmp = path.join(os.tmpdir(), `tnhh-restore-${crypto.randomBytes(6).toString('hex')}.db`);
  fs.copyFileSync(sourceFile, tmp);
  try {
    const up = openDb(tmp);
    up.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    up.close();
    const saved = backupFirst(db, 'truoc-khoi-phuc');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name).filter(t => !KEEP.has(t));
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`ATTACH DATABASE '${tmp.replace(/'/g, "''")}' AS src`);
    try {
      const srcTables = new Set(db.prepare("SELECT name FROM src.sqlite_master WHERE type = 'table'").all().map(r => r.name));
      db.exec('BEGIN');
      try {
        for (const t of tables) {
          db.exec(`DELETE FROM main."${t}"`);
          if (!srcTables.has(t)) continue;
          const mine = db.prepare(`PRAGMA main.table_info("${t}")`).all().map(c => c.name);
          const theirs = new Set(db.prepare(`PRAGMA src.table_info("${t}")`).all().map(c => c.name));
          const cols = mine.filter(c => theirs.has(c)).map(c => `"${c}"`).join(', ');
          if (cols) db.exec(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM src."${t}"`);
        }
        db.exec('COMMIT');
      } catch (ex) { db.exec('ROLLBACK'); throw ex; }
    } finally {
      db.exec('DETACH DATABASE src');
      db.exec('PRAGMA foreign_keys = ON');
    }
    writeLog(db, user, 'restore', 'db', path.basename(sourceFile), `${info.so_chung_tu} chứng từ; sao lưu trước: ${path.basename(saved || '')}`);
    return { ...info, sao_luu: saved ? path.basename(saved) : '' };
  } finally { rmDb(tmp); }
}

/** Restore from a file uploaded by the user (bytes): written to a temp file first. */
export function restoreFromUpload(db, bytes, opts, user) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 100) throw new HttpError(400, 'Chưa chọn file sao lưu (.db)');
  const tmp = path.join(os.tmpdir(), `tnhh-upload-${crypto.randomBytes(6).toString('hex')}.db`);
  fs.writeFileSync(tmp, bytes);
  try { return restoreFrom(db, tmp, opts, user); } finally { rmDb(tmp); }
}

/** Restore from one of the program's own backups (data/backups/<file>). */
export function restoreFromBackup(db, file, opts, user) {
  const dir = backupDir(db);
  const name = path.basename(String(file || ''));
  if (!dir || !name || !name.toLowerCase().endsWith('.db') || !fs.existsSync(path.join(dir, name))) throw new HttpError(404, 'Không tìm thấy bản sao lưu');
  return restoreFrom(db, path.join(dir, name), opts, user);
}
