// Fixed assets (TSCĐ) depreciation and tools & supplies (CCDC) allocation. Both generate automatic vouchers (TD).
import { tx } from '../db.js';
import { HttpError, createVoucher, projectFor } from './vouchers.js';

/** Optional default project code of an asset or tool; must exist in the project catalog. */
const projectCode = (db, v) => {
  const sp = String(v ?? '').trim().toUpperCase();
  if (sp && !db.prepare('SELECT 1 FROM dm_sp WHERE ma_sp = ?').get(sp)) throw new HttpError(400, `Công trình không tồn tại: ${sp}`);
  return sp;
};
import { periodRange, removeAutoVouchers } from './tonghop.js';

const num = n => Number(n) || 0;
const ym = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));          // months since year 0, for comparing months

const TS_FIELDS = ['ten_ts', 'ma_bp', 'ngay_mua', 'ngay_kh', 'nguyen_gia', 'hm_luy_ke', 'so_thang_kh', 'tk_ts', 'tk_hm', 'tk_cp', 'ngay_giam', 'ly_do_giam', 'ghi_chu', 'ma_sp'];
const CC_FIELDS = ['ten_cc', 'ma_bp', 'ngay_xuat', 'gia_tri', 'da_pb', 'so_ky_pb', 'tk_cho_pb', 'tk_cp', 'ngay_giam', 'ghi_chu', 'ma_sp'];

function checkAccounts(db, accounts) {
  for (const [label, tk] of accounts) {
    const a = db.prepare('SELECT tk, (SELECT COUNT(*) FROM dm_tk c WHERE c.tk_me = dm_tk.tk) AS kids FROM dm_tk WHERE tk = ?').get(tk);
    if (!a) throw new HttpError(400, `${label}: tài khoản ${tk} không tồn tại`);
    if (a.kids) throw new HttpError(400, `${label}: tài khoản ${tk} có tài khoản con, hãy chọn tài khoản chi tiết`);
  }
}
const date = (s, label, required = false) => {
  const v = String(s ?? '').trim();
  if (!v) { if (required) throw new HttpError(400, `${label} không được để trống`); return ''; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new HttpError(400, `${label} không hợp lệ (YYYY-MM-DD)`);
  return v;
};
const code = (v, label) => {
  const k = String(v ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,16}$/.test(k)) throw new HttpError(400, `${label} chỉ gồm chữ A-Z, số 0-9, tối đa 16 ký tự`);
  return k;
};

// ------------------------------------------------------------------ TSCĐ
export function listTs(db) {
  return db.prepare('SELECT * FROM ts ORDER BY ma_ts').all();
}
export function saveTs(db, input, isNew) {
  const ma_ts = code(input.ma_ts, 'Mã tài sản');
  const exists = db.prepare('SELECT 1 FROM ts WHERE ma_ts = ?').get(ma_ts);
  if (isNew && exists) throw new HttpError(409, `Mã tài sản ${ma_ts} đã tồn tại`);
  if (!isNew && !exists) throw new HttpError(404, 'Không tìm thấy tài sản');
  const r = {
    ma_ts, ten_ts: String(input.ten_ts ?? '').trim(), ma_bp: String(input.ma_bp ?? '').trim().toUpperCase(),
    ngay_mua: date(input.ngay_mua, 'Ngày mua', true), ngay_kh: date(input.ngay_kh || input.ngay_mua, 'Ngày bắt đầu khấu hao', true),
    nguyen_gia: Math.round(num(input.nguyen_gia)), hm_luy_ke: Math.round(num(input.hm_luy_ke)), so_thang_kh: Math.round(num(input.so_thang_kh)),
    tk_ts: String(input.tk_ts || '2111').trim(), tk_hm: String(input.tk_hm || '2141').trim(), tk_cp: String(input.tk_cp || '6424').trim(),
    ngay_giam: date(input.ngay_giam, 'Ngày giảm'), ly_do_giam: String(input.ly_do_giam ?? '').trim(), ghi_chu: String(input.ghi_chu ?? '').trim(),
    ma_sp: projectCode(db, input.ma_sp),
  };
  if (!r.ten_ts) throw new HttpError(400, 'Tên tài sản không được để trống');
  if (!(r.nguyen_gia > 0)) throw new HttpError(400, 'Nguyên giá phải lớn hơn 0');
  if (!(r.so_thang_kh > 0)) throw new HttpError(400, 'Số tháng khấu hao phải lớn hơn 0');
  if (r.hm_luy_ke < 0 || r.hm_luy_ke > r.nguyen_gia) throw new HttpError(400, 'Hao mòn lũy kế phải từ 0 đến nguyên giá');
  if (r.ngay_giam && r.ngay_giam < r.ngay_kh) throw new HttpError(400, 'Ngày giảm phải sau ngày bắt đầu khấu hao');
  checkAccounts(db, [['TK tài sản', r.tk_ts], ['TK hao mòn', r.tk_hm], ['TK chi phí', r.tk_cp]]);
  if (r.ma_bp && !db.prepare('SELECT 1 FROM dm_bp WHERE ma_bp = ?').get(r.ma_bp)) throw new HttpError(400, `Bộ phận không tồn tại: ${r.ma_bp}`);
  const cols = ['ma_ts', ...TS_FIELDS];
  if (isNew) db.prepare(`INSERT INTO ts (${cols.join(',')}) VALUES (${cols.map(c => ':' + c).join(',')})`).run(r);
  else db.prepare(`UPDATE ts SET ${TS_FIELDS.map(c => `${c} = :${c}`).join(', ')} WHERE ma_ts = :ma_ts`).run(r);
  return db.prepare('SELECT * FROM ts WHERE ma_ts = ?').get(ma_ts);
}
export function deleteTs(db, ma) {
  if (db.prepare('SELECT 1 FROM ts_kh WHERE ma_ts = ?').get(ma)) throw new HttpError(409, 'Tài sản đã tính khấu hao, không thể xóa (hãy ghi nhận giảm tài sản)');
  const r = db.prepare('DELETE FROM ts WHERE ma_ts = ?').run(ma);
  if (!r.changes) throw new HttpError(404, 'Không tìm thấy tài sản');
}

/** Depreciation due for one asset in month (nam, thang), given what has already been posted before that month. */
export function depreciationDue(a, nam, thang, postedBefore, byDay = true) {
  const cur = nam * 12 + thang;
  if (cur < ym(a.ngay_kh)) return 0;
  if (a.ngay_giam && cur > ym(a.ngay_giam)) return 0;
  const remaining = a.nguyen_gia - a.hm_luy_ke - postedBefore;
  if (remaining <= 0) return 0;
  const monthly = Math.round(a.nguyen_gia / a.so_thang_kh);
  const dim = new Date(nam, thang, 0).getDate();
  // start in the middle of a month: that month is charged for the days from the start date, so the schedule ends one month later
  const startDay = Number(a.ngay_kh.slice(8, 10));
  const partialStart = byDay && startDay > 1 && !(a.hm_luy_ke > 0);
  const lastMonth = ym(a.ngay_kh) + Math.max(1, a.so_thang_kh - Math.floor(a.hm_luy_ke / monthly)) - 1 + (partialStart ? 1 : 0);
  let due = cur >= lastMonth && !a.ngay_giam ? remaining : Math.min(monthly, remaining);
  if (byDay && cur === ym(a.ngay_kh) && partialStart) due = Math.min(due, Math.round(monthly * (dim - startDay + 1) / dim));
  // disposal in the middle of a month: charged up to the disposal day
  if (byDay && a.ngay_giam && cur === ym(a.ngay_giam)) {
    const day = Number(a.ngay_giam.slice(8, 10));
    if (day < dim) due = Math.min(due, Math.round(monthly * day / dim));
  }
  return due;
}
const byDayOf = db => (db.prepare("SELECT value FROM memvar WHERE name = 'M_Khau_Hao_Theo_Ngay'").get()?.value ?? '1') !== '0';

const postedBefore = (db, ma, nam, thang) => num(db.prepare('SELECT COALESCE(SUM(so_tien),0) AS v FROM ts_kh WHERE ma_ts = ? AND (nam < ? OR (nam = ? AND thang < ?))').get(ma, nam, nam, thang).v);

/** Bảng tính và phân bổ khấu hao TSCĐ for a month (no posting). */
export function bangKhauHao(db, { nam, thang }) {
  periodRange(nam, thang);
  const rows = listTs(db).map(a => {
    const before = postedBefore(db, a.ma_ts, Number(nam), Number(thang));
    const kh = depreciationDue(a, Number(nam), Number(thang), before, byDayOf(db));
    const luyKeDau = a.hm_luy_ke + before;
    return { ma_ts: a.ma_ts, ten_ts: a.ten_ts, ma_bp: a.ma_bp, nguyen_gia: a.nguyen_gia, hm_dau: luyKeDau, khau_hao: kh, hm_cuoi: luyKeDau + kh, con_lai: a.nguyen_gia - luyKeDau - kh, tk_hm: a.tk_hm, tk_cp: a.tk_cp, ngay_giam: a.ngay_giam };
  }).filter(r => r.khau_hao > 0 || (!r.ngay_giam && r.con_lai > 0));
  return { nam: Number(nam), thang: Number(thang), rows, tong: rows.reduce((s, r) => s + r.khau_hao, 0) };
}

/** Tính khấu hao TSCĐ: replace the month's run and create the TD voucher Dr expense / Cr accumulated depreciation. */
export function tinhKhauHao(db, { nam, thang }, user) {
  const { hi, ky } = periodRange(nam, thang);
  return tx(db, () => {
    const nguon = `KH:${ky}`;
    removeAutoVouchers(db, nguon);
    db.prepare('DELETE FROM ts_kh WHERE nam = ? AND thang = ?').run(Number(nam), Number(thang));
    const groups = new Map();
    const posts = [];
    for (const a of listTs(db)) {
      const amount = depreciationDue(a, Number(nam), Number(thang), postedBefore(db, a.ma_ts, Number(nam), Number(thang)), byDayOf(db));
      if (amount <= 0) continue;
      posts.push([a.ma_ts, amount]);
      const sp = projectFor(a.tk_cp, a.ma_sp);
      const key = `${a.tk_cp}|${a.tk_hm}|${a.ma_bp}|${sp}`;
      const g = groups.get(key) || { tk_no: a.tk_cp, tk_co: a.tk_hm, ma_bp: a.ma_bp, ma_sp: sp, tien_nt: 0, dien_giai: `Khấu hao TSCĐ tháng ${thang}/${nam}` };
      g.tien_nt += amount;
      groups.set(key, g);
    }
    if (!posts.length) return { ky, tong: 0, so_tai_san: 0, ct: null, thong_bao: 'Không có tài sản nào phải trích khấu hao trong tháng' };
    const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Khấu hao TSCĐ tháng ${thang}/${nam}`, lines: [...groups.values()] }, user);
    const ins = db.prepare('INSERT INTO ts_kh (ma_ts, nam, thang, so_tien, ct_id) VALUES (?,?,?,?,?)');
    for (const [ma, amount] of posts) ins.run(ma, Number(nam), Number(thang), amount, v.id);
    return { ky, tong: posts.reduce((s, p) => s + p[1], 0), so_tai_san: posts.length, ct: { id: v.id, so_ct: v.so_ct } };
  });
}

// ------------------------------------------------------------------ CCDC
export function listCc(db) {
  return db.prepare('SELECT * FROM ccdc ORDER BY ma_cc').all();
}
export function saveCc(db, input, isNew) {
  const ma_cc = code(input.ma_cc, 'Mã công cụ');
  const exists = db.prepare('SELECT 1 FROM ccdc WHERE ma_cc = ?').get(ma_cc);
  if (isNew && exists) throw new HttpError(409, `Mã công cụ ${ma_cc} đã tồn tại`);
  if (!isNew && !exists) throw new HttpError(404, 'Không tìm thấy công cụ');
  const r = {
    ma_cc, ten_cc: String(input.ten_cc ?? '').trim(), ma_bp: String(input.ma_bp ?? '').trim().toUpperCase(),
    ngay_xuat: date(input.ngay_xuat, 'Ngày xuất dùng', true), gia_tri: Math.round(num(input.gia_tri)), da_pb: Math.round(num(input.da_pb)),
    so_ky_pb: Math.round(num(input.so_ky_pb)), tk_cho_pb: String(input.tk_cho_pb || '242').trim(), tk_cp: String(input.tk_cp || '6423').trim(),
    ngay_giam: date(input.ngay_giam, 'Ngày giảm'), ghi_chu: String(input.ghi_chu ?? '').trim(),
    ma_sp: projectCode(db, input.ma_sp),
  };
  if (!r.ten_cc) throw new HttpError(400, 'Tên công cụ không được để trống');
  if (!(r.gia_tri > 0)) throw new HttpError(400, 'Giá trị phải lớn hơn 0');
  if (!(r.so_ky_pb > 0)) throw new HttpError(400, 'Số kỳ phân bổ phải lớn hơn 0');
  if (r.da_pb < 0 || r.da_pb > r.gia_tri) throw new HttpError(400, 'Đã phân bổ phải từ 0 đến giá trị');
  checkAccounts(db, [['TK chờ phân bổ', r.tk_cho_pb], ['TK chi phí', r.tk_cp]]);
  const cols = ['ma_cc', ...CC_FIELDS];
  if (isNew) db.prepare(`INSERT INTO ccdc (${cols.join(',')}) VALUES (${cols.map(c => ':' + c).join(',')})`).run(r);
  else db.prepare(`UPDATE ccdc SET ${CC_FIELDS.map(c => `${c} = :${c}`).join(', ')} WHERE ma_cc = :ma_cc`).run(r);
  return db.prepare('SELECT * FROM ccdc WHERE ma_cc = ?').get(ma_cc);
}
export function deleteCc(db, ma) {
  if (db.prepare('SELECT 1 FROM ccdc_pb WHERE ma_cc = ?').get(ma)) throw new HttpError(409, 'Công cụ đã phân bổ, không thể xóa (hãy ghi nhận giảm)');
  const r = db.prepare('DELETE FROM ccdc WHERE ma_cc = ?').run(ma);
  if (!r.changes) throw new HttpError(404, 'Không tìm thấy công cụ');
}

const ccPosted = (db, ma, nam, thang) => num(db.prepare('SELECT COALESCE(SUM(so_tien),0) AS v FROM ccdc_pb WHERE ma_cc = ? AND (nam < ? OR (nam = ? AND thang < ?))').get(ma, nam, nam, thang).v);
export function allocationDue(c, nam, thang, postedBeforeAmt) {
  const cur = nam * 12 + thang;
  if (cur < ym(c.ngay_xuat)) return 0;
  if (c.ngay_giam && cur > ym(c.ngay_giam)) return 0;
  const remaining = c.gia_tri - c.da_pb - postedBeforeAmt;
  if (remaining <= 0) return 0;
  const monthly = Math.round(c.gia_tri / c.so_ky_pb);
  const lastMonth = ym(c.ngay_xuat) + Math.max(1, c.so_ky_pb - Math.floor(c.da_pb / monthly)) - 1;
  return cur >= lastMonth && !c.ngay_giam ? remaining : Math.min(monthly, remaining);
}

export function bangPhanBo(db, { nam, thang }) {
  periodRange(nam, thang);
  const rows = listCc(db).map(c => {
    const before = ccPosted(db, c.ma_cc, Number(nam), Number(thang));
    const pb = allocationDue(c, Number(nam), Number(thang), before);
    const daPb = c.da_pb + before;
    return { ma_cc: c.ma_cc, ten_cc: c.ten_cc, ma_bp: c.ma_bp, gia_tri: c.gia_tri, da_pb_dau: daPb, phan_bo: pb, da_pb_cuoi: daPb + pb, con_lai: c.gia_tri - daPb - pb, tk_cho_pb: c.tk_cho_pb, tk_cp: c.tk_cp, ngay_giam: c.ngay_giam };
  }).filter(r => r.phan_bo > 0 || (!r.ngay_giam && r.con_lai > 0));
  return { nam: Number(nam), thang: Number(thang), rows, tong: rows.reduce((s, r) => s + r.phan_bo, 0) };
}

export function phanBoCcdc(db, { nam, thang }, user) {
  const { hi, ky } = periodRange(nam, thang);
  return tx(db, () => {
    const nguon = `PB:${ky}`;
    removeAutoVouchers(db, nguon);
    db.prepare('DELETE FROM ccdc_pb WHERE nam = ? AND thang = ?').run(Number(nam), Number(thang));
    const groups = new Map();
    const posts = [];
    for (const c of listCc(db)) {
      const amount = allocationDue(c, Number(nam), Number(thang), ccPosted(db, c.ma_cc, Number(nam), Number(thang)));
      if (amount <= 0) continue;
      posts.push([c.ma_cc, amount]);
      const sp = projectFor(c.tk_cp, c.ma_sp);
      const key = `${c.tk_cp}|${c.tk_cho_pb}|${c.ma_bp}|${sp}`;
      const g = groups.get(key) || { tk_no: c.tk_cp, tk_co: c.tk_cho_pb, ma_bp: c.ma_bp, ma_sp: sp, tien_nt: 0, dien_giai: `Phân bổ công cụ dụng cụ tháng ${thang}/${nam}` };
      g.tien_nt += amount;
      groups.set(key, g);
    }
    if (!posts.length) return { ky, tong: 0, so_cong_cu: 0, ct: null, thong_bao: 'Không có công cụ nào phải phân bổ trong tháng' };
    const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Phân bổ CCDC tháng ${thang}/${nam}`, lines: [...groups.values()] }, user);
    const ins = db.prepare('INSERT INTO ccdc_pb (ma_cc, nam, thang, so_tien, ct_id) VALUES (?,?,?,?,?)');
    for (const [ma, amount] of posts) ins.run(ma, Number(nam), Number(thang), amount, v.id);
    return { ky, tong: posts.reduce((s, p) => s + p[1], 0), so_cong_cu: posts.length, ct: { id: v.id, so_ct: v.so_ct } };
  });
}
