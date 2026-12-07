// Catalog row validation shared by the generic /api/cat routes and the Excel import.
import { CATALOGS } from '../catalogs.js';
import { HttpError } from './vouchers.js';

export const getCatalogDef = name => {
  const def = CATALOGS[name];
  if (!def) throw new HttpError(404, `Danh mục không tồn tại: ${name}`);
  return def;
};
export const cleanCatalogRow = (db, def, body, key) => {
  const row = {};
  for (const [col, spec] of Object.entries(def.cols)) {
    let v = body[col];
    switch (spec.type) {
      case 'text': {
        v = v == null ? '' : String(v).trim();
        if (v.length > spec.max) throw new HttpError(400, `${col} tối đa ${spec.max} ký tự`);
        break;
      }
      case 'flag': {
        v = v == null || v === '' ? 'K' : String(v).toUpperCase();
        if (!['C', 'K'].includes(v)) throw new HttpError(400, `${col} chỉ nhận C hoặc K`);
        break;
      }
      case 'int': case 'real': case 'bool': {
        if (spec.type === 'bool') v = v === false || v === 0 || v === '0' ? 0 : (v == null ? 1 : 1);
        else {
          v = v == null || v === '' ? (col === 'loai_dt' ? 2 : col === 'loai_thue' ? 1 : col === 'loai_ct' ? 3 : col === 'he_so0' || col === 'he_so1' ? 1 : 0) : Number(v);
          if (!Number.isFinite(v)) throw new HttpError(400, `${col} phải là số`);
          if (spec.type === 'int' && !Number.isInteger(v)) throw new HttpError(400, `${col} phải là số nguyên`);
        }
        break;
      }
      default: break;
    }
    row[col] = v;
  }
  row[def.key] = key;
  for (const r of def.required) if (!String(row[r]).trim()) throw new HttpError(400, `Thiếu thông tin bắt buộc: ${r}`);
  const err = def.check?.(row, db);
  if (err) throw new HttpError(400, err);
  return row;
};
export const validCatalogKey = (def, raw) => {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!key) throw new HttpError(400, 'Mã không được để trống');
  if (!/^[A-Z0-9]+$/.test(key)) throw new HttpError(400, 'Mã chỉ gồm chữ A-Z (không dấu) và số 0-9, không có khoảng trắng hay ký tự đặc biệt');
  if (key.length > def.keyMax) throw new HttpError(400, `Mã tối đa ${def.keyMax} ký tự`);
  return key;
};


/** Insert a new catalog row, or update the existing one with the supplied columns (blank cells keep the stored value). */
export function upsertCatalogRow(db, name, input) {
  const def = getCatalogDef(name);
  const key = validCatalogKey(def, input[def.key]);
  const cur = db.prepare(`SELECT * FROM ${def.table} WHERE ${def.key} = ?`).get(key);
  if (!cur) {
    const row = cleanCatalogRow(db, def, input, key);
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO ${def.table} (${cols.join(',')}) VALUES (${cols.map(c => ':' + c).join(',')})`).run(row);
    return { key, created: true };
  }
  const given = Object.fromEntries(Object.entries(input).filter(([k, v]) => k !== def.key && v !== '' && v != null));
  const row = cleanCatalogRow(db, def, { ...cur, ...given }, key);
  delete row[def.key];
  const sets = Object.keys(row).map(c => `${c} = :${c}`).join(', ');
  db.prepare(`UPDATE ${def.table} SET ${sets} WHERE ${def.key} = :__key`).run({ ...row, __key: key });
  return { key, created: false };
}
