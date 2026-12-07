// Employees, timesheet, payroll (lương, BHXH/BHYT/BHTN, thuế TNCN) and the accounting voucher for payroll.
// All rates are system parameters (memvar) so they can follow changes in the regulations.
import { tx } from '../db.js';
import { HttpError, createVoucher, projectFor } from './vouchers.js';
import { periodRange, removeAutoVouchers } from './tonghop.js';
import { PAYROLL_PARAMS } from '../seed-data.js';

const num = n => Number(n) || 0;


export function payrollParams(db, nam, thang) {
  const map = new Map(db.prepare('SELECT name, value FROM memvar').all().map(r => [r.name, r.value]));
  const n = (k, d) => (Number.isFinite(Number(map.get(k))) && map.get(k) !== undefined && map.get(k) !== '' ? Number(map.get(k)) : d);
  let bracket;
  try { bracket = JSON.parse(map.get('M_Bieu_Thue_TNCN') || ''); } catch { bracket = null; }
  if (!Array.isArray(bracket) || !bracket.length) bracket = JSON.parse(PAYROLL_PARAMS.find(p => p[0] === 'M_Bieu_Thue_TNCN')[1]);
  const base = {
    ngayChuan: n('M_Ngay_Chuan', 26), heSoOt: n('M_He_So_OT', 1.5),
    bhxhNv: n('M_BHXH_NV', 8) / 100, bhytNv: n('M_BHYT_NV', 1.5) / 100, bhtnNv: n('M_BHTN_NV', 1) / 100,
    bhxhDn: n('M_BHXH_DN', 17.5) / 100, bhytDn: n('M_BHYT_DN', 3) / 100, bhtnDn: n('M_BHTN_DN', 1) / 100, kpcdDn: n('M_KPCD_DN', 2) / 100,
    tranBh: n('M_Tran_BH', 46800000), tranBhtn: n('M_Tran_BHTN', 99200000),
    giamTruBanThan: n('M_Giam_Tru_Ban_Than', 11000000), giamTruPhuThuoc: n('M_Giam_Tru_Phu_Thuoc', 4400000), bracket,
  };
  // rules that changed over time (regional minimum wage, base salary, PIT deductions and brackets) are picked by the payroll month
  if (nam && thang) {
    let periods = [];
    try { periods = JSON.parse(map.get('M_Hieu_Luc_Luong') || '[]'); } catch { periods = []; }
    const key = `${nam}-${String(thang).padStart(2, '0')}`;
    const hit = (Array.isArray(periods) ? periods : []).filter(x => x && /^\d{4}-\d{2}$/.test(x.tu) && x.tu <= key).sort((a, b) => a.tu.localeCompare(b.tu)).pop();
    if (hit) {
      if (hit.tran_bh) base.tranBh = Number(hit.tran_bh);
      if (hit.tran_bhtn) base.tranBhtn = Number(hit.tran_bhtn);
      if (hit.giam_tru_ban_than) base.giamTruBanThan = Number(hit.giam_tru_ban_than);
      if (hit.giam_tru_phu_thuoc) base.giamTruPhuThuoc = Number(hit.giam_tru_phu_thuoc);
      if (Array.isArray(hit.bieu_thue) && hit.bieu_thue.length) base.bracket = hit.bieu_thue;
    }
  }
  return base;
}

/** Progressive personal income tax: bracket = [[upper limit | null, rate], ...] applied to monthly taxable income. */
export function progressiveTax(taxable, bracket) {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of bracket) {
    if (taxable <= lower) break;
    const top = upper == null ? taxable : Math.min(taxable, upper);
    tax += (top - lower) * rate;
    if (upper == null) break;
    lower = upper;
  }
  return Math.round(tax);
}

// ------------------------------------------------------------------ employees
const NV_COLS = ['ten_nv', 'ma_bp', 'chuc_vu', 'ma_so_thue', 'so_cmnd', 'tk_ngan_hang', 'luong_cb', 'luong_bh', 'phu_cap', 'so_phu_thuoc', 'tk_cp', 'dong_bh', 'ngay_vao', 'ngay_nghi', 'is_active', 'ma_sp'];
export function listNv(db) { return db.prepare('SELECT * FROM nv ORDER BY ma_nv').all(); }
export function saveNv(db, input, isNew) {
  const ma_nv = String(input.ma_nv ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,16}$/.test(ma_nv)) throw new HttpError(400, 'Mã nhân viên chỉ gồm chữ A-Z, số 0-9, tối đa 16 ký tự');
  const exists = db.prepare('SELECT 1 FROM nv WHERE ma_nv = ?').get(ma_nv);
  if (isNew && exists) throw new HttpError(409, `Mã nhân viên ${ma_nv} đã tồn tại`);
  if (!isNew && !exists) throw new HttpError(404, 'Không tìm thấy nhân viên');
  const r = {
    ma_nv, ten_nv: String(input.ten_nv ?? '').trim(), ma_bp: String(input.ma_bp ?? '').trim().toUpperCase(), chuc_vu: String(input.chuc_vu ?? '').trim(),
    ma_so_thue: String(input.ma_so_thue ?? '').trim(), so_cmnd: String(input.so_cmnd ?? '').trim(), tk_ngan_hang: String(input.tk_ngan_hang ?? '').trim(),
    luong_cb: Math.round(num(input.luong_cb)), luong_bh: Math.round(num(input.luong_bh)), phu_cap: Math.round(num(input.phu_cap)),
    so_phu_thuoc: Math.round(num(input.so_phu_thuoc)), tk_cp: String(input.tk_cp || '6421').trim(), dong_bh: input.dong_bh === false || input.dong_bh === 0 ? 0 : 1,
    ngay_vao: String(input.ngay_vao ?? '').trim(), ngay_nghi: String(input.ngay_nghi ?? '').trim(), is_active: input.is_active === false || input.is_active === 0 ? 0 : 1,
    ma_sp: String(input.ma_sp ?? '').trim().toUpperCase(),
  };
  if (r.ma_sp && !db.prepare('SELECT 1 FROM dm_sp WHERE ma_sp = ?').get(r.ma_sp)) throw new HttpError(400, `Công trình không tồn tại: ${r.ma_sp}`);
  if (!r.ten_nv) throw new HttpError(400, 'Họ tên không được để trống');
  if (r.luong_cb < 0 || r.luong_bh < 0 || r.phu_cap < 0 || r.so_phu_thuoc < 0) throw new HttpError(400, 'Lương, phụ cấp, số người phụ thuộc không được âm');
  for (const d of [r.ngay_vao, r.ngay_nghi]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  const acct = db.prepare('SELECT tk, (SELECT COUNT(*) FROM dm_tk c WHERE c.tk_me = dm_tk.tk) AS kids FROM dm_tk WHERE tk = ?').get(r.tk_cp);
  if (!acct) throw new HttpError(400, `TK chi phí lương không tồn tại: ${r.tk_cp}`);
  if (acct.kids) throw new HttpError(400, `TK chi phí lương ${r.tk_cp} có tài khoản con, hãy chọn tài khoản chi tiết`);
  const cols = ['ma_nv', ...NV_COLS];
  if (isNew) db.prepare(`INSERT INTO nv (${cols.join(',')}) VALUES (${cols.map(c => ':' + c).join(',')})`).run(r);
  else db.prepare(`UPDATE nv SET ${NV_COLS.map(c => `${c} = :${c}`).join(', ')} WHERE ma_nv = :ma_nv`).run(r);
  return db.prepare('SELECT * FROM nv WHERE ma_nv = ?').get(ma_nv);
}
export function deleteNv(db, ma) {
  if (db.prepare('SELECT 1 FROM luong WHERE ma_nv = ?').get(ma)) throw new HttpError(409, 'Nhân viên đã có bảng lương, hãy đánh dấu nghỉ việc thay vì xóa');
  const r = db.prepare('DELETE FROM nv WHERE ma_nv = ?').run(ma);
  if (!r.changes) throw new HttpError(404, 'Không tìm thấy nhân viên');
}

// ------------------------------------------------------------------ timesheet
export function getCong(db, nam, thang) {
  const p = payrollParams(db, nam, thang);
  const saved = new Map(db.prepare('SELECT * FROM cong WHERE nam = ? AND thang = ?').all(Number(nam), Number(thang)).map(r => [r.ma_nv, r]));
  return listNv(db).filter(n => n.is_active).map(n => {
    const c = saved.get(n.ma_nv);
    return { ma_nv: n.ma_nv, ten_nv: n.ten_nv, ngay_cong: c ? c.ngay_cong : p.ngayChuan, ngay_chuan: c ? c.ngay_chuan : p.ngayChuan, gio_ot: c?.gio_ot ?? 0, thuong: c?.thuong ?? 0, khau_tru: c?.khau_tru ?? 0, da_nhap: !!c };
  });
}
export function putCong(db, nam, thang, rows) {
  periodRange(nam, thang);
  if (!Array.isArray(rows)) throw new HttpError(400, 'Dữ liệu không hợp lệ');
  return tx(db, () => {
    const up = db.prepare(`INSERT INTO cong (nam, thang, ma_nv, ngay_cong, ngay_chuan, gio_ot, thuong, khau_tru) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (nam, thang, ma_nv) DO UPDATE SET ngay_cong = excluded.ngay_cong, ngay_chuan = excluded.ngay_chuan, gio_ot = excluded.gio_ot, thuong = excluded.thuong, khau_tru = excluded.khau_tru`);
    for (const r of rows) {
      if (!db.prepare('SELECT 1 FROM nv WHERE ma_nv = ?').get(r.ma_nv)) throw new HttpError(400, `Nhân viên không tồn tại: ${r.ma_nv}`);
      const chuan = num(r.ngay_chuan) || 26;
      const cong = num(r.ngay_cong);
      if (cong < 0 || cong > chuan + 5) throw new HttpError(400, `${r.ma_nv}: số ngày công không hợp lệ`);
      if (num(r.gio_ot) < 0 || num(r.thuong) < 0 || num(r.khau_tru) < 0) throw new HttpError(400, `${r.ma_nv}: giá trị không được âm`);
      up.run(Number(nam), Number(thang), r.ma_nv, cong, chuan, num(r.gio_ot), Math.round(num(r.thuong)), Math.round(num(r.khau_tru)));
    }
    return getCong(db, nam, thang);
  });
}

// ------------------------------------------------------------------ payroll
function computeOne(n, c, p) {
  const chuan = c.ngay_chuan || p.ngayChuan;
  const luongCb = Math.round(n.luong_cb * c.ngay_cong / chuan);
  const tienOt = Math.round(c.gio_ot * (n.luong_cb / chuan / 8) * p.heSoOt);
  const tong = luongCb + n.phu_cap + tienOt + c.thuong;
  const base = n.luong_bh || n.luong_cb;
  const baseBh = n.dong_bh ? Math.min(base, p.tranBh) : 0;
  const baseTn = n.dong_bh ? Math.min(base, p.tranBhtn) : 0;
  const bhxh = Math.round(baseBh * p.bhxhNv); const bhyt = Math.round(baseBh * p.bhytNv); const bhtn = Math.round(baseTn * p.bhtnNv);
  const giamTru = p.giamTruBanThan + n.so_phu_thuoc * p.giamTruPhuThuoc;
  const chiuThue = Math.max(0, tong - bhxh - bhyt - bhtn - giamTru);
  const thue = progressiveTax(chiuThue, p.bracket);
  return {
    ma_nv: n.ma_nv, luong_cb: luongCb, phu_cap: n.phu_cap, tien_ot: tienOt, thuong: c.thuong, tong_thu_nhap: tong,
    bhxh, bhyt, bhtn, giam_tru: giamTru, thu_nhap_tinh_thue: chiuThue, thue_tncn: thue, khau_tru_khac: c.khau_tru,
    thuc_linh: tong - bhxh - bhyt - bhtn - thue - c.khau_tru,
    dn_bhxh: Math.round(baseBh * p.bhxhDn), dn_bhyt: Math.round(baseBh * p.bhytDn), dn_bhtn: Math.round(baseTn * p.bhtnDn), dn_kpcd: Math.round(baseBh * p.kpcdDn),
  };
}

export function getLuong(db, nam, thang) {
  const rows = db.prepare(`SELECT l.*, n.ten_nv, n.ma_bp, n.tk_cp, n.ma_sp FROM luong l JOIN nv n ON n.ma_nv = l.ma_nv WHERE l.nam = ? AND l.thang = ? ORDER BY l.ma_nv`).all(Number(nam), Number(thang));
  const keys = ['tong_thu_nhap', 'bhxh', 'bhyt', 'bhtn', 'thue_tncn', 'khau_tru_khac', 'thuc_linh', 'dn_bhxh', 'dn_bhyt', 'dn_bhtn', 'dn_kpcd'];
  const tong = Object.fromEntries(keys.map(k => [k, rows.reduce((s, r) => s + num(r[k]), 0)]));
  return { nam: Number(nam), thang: Number(thang), rows, tong };
}

/** Compute payroll for the month; with hach_toan = true also post the TD voucher (expense, insurance, tax, net payable). */
export function tinhLuong(db, { nam, thang, hach_toan = false }, user) {
  const { hi, ky } = periodRange(nam, thang);
  const p = payrollParams(db, Number(nam), Number(thang));
  return tx(db, () => {
    const nguon = `LUONG:${ky}`;
    if (hach_toan) removeAutoVouchers(db, nguon);       // a plain calculation must not delete a voucher that is already posted
    const cong = new Map(getCong(db, nam, thang).map(c => [c.ma_nv, c]));
    const emp = listNv(db).filter(n => n.is_active && (!n.ngay_vao || n.ngay_vao <= hi) && (!n.ngay_nghi || n.ngay_nghi >= `${ky}-01`));
    if (!emp.length) throw new HttpError(400, 'Chưa có nhân viên nào đang làm việc trong tháng');
    db.prepare('DELETE FROM luong WHERE nam = ? AND thang = ?').run(Number(nam), Number(thang));
    const ins = db.prepare(`INSERT INTO luong (nam, thang, ma_nv, luong_cb, phu_cap, tien_ot, thuong, tong_thu_nhap, bhxh, bhyt, bhtn, giam_tru, thu_nhap_tinh_thue, thue_tncn,
        khau_tru_khac, thuc_linh, dn_bhxh, dn_bhyt, dn_bhtn, dn_kpcd)
        VALUES (:nam, :thang, :ma_nv, :luong_cb, :phu_cap, :tien_ot, :thuong, :tong_thu_nhap, :bhxh, :bhyt, :bhtn, :giam_tru, :thu_nhap_tinh_thue, :thue_tncn,
        :khau_tru_khac, :thuc_linh, :dn_bhxh, :dn_bhyt, :dn_bhtn, :dn_kpcd)`);
    const results = emp.map(n => ({ ...computeOne(n, cong.get(n.ma_nv), p), n }));
    for (const r of results) { const { n, ...row } = r; ins.run({ nam: Number(nam), thang: Number(thang), ...row }); }
    let ct = null;
    if (hach_toan) {
      const lines = [];
      const group = new Map();
      for (const { n, tong_thu_nhap, dn_bhxh, dn_bhyt, dn_bhtn, dn_kpcd } of results) {
        const sp = projectFor(n.tk_cp, n.ma_sp);       // only production cost accounts (621–627) carry the project
        const key = `${n.tk_cp}|${n.ma_bp}|${sp}`;
        const g = group.get(key) || { tk: n.tk_cp, bp: n.ma_bp, sp, luong: 0, bhxh: 0, bhyt: 0, bhtn: 0, kpcd: 0 };
        g.luong += tong_thu_nhap; g.bhxh += dn_bhxh; g.bhyt += dn_bhyt; g.bhtn += dn_bhtn; g.kpcd += dn_kpcd;
        group.set(key, g);
      }
      for (const g of group.values()) {
        const add = (co, amount, text) => { if (amount > 0) lines.push({ tk_no: g.tk, tk_co: co, ma_bp: g.bp, ma_sp: g.sp, tien_nt: amount, dien_giai: `${text} tháng ${thang}/${nam}` }); };
        add('3341', g.luong, 'Tiền lương phải trả'); add('3383', g.bhxh, 'BHXH doanh nghiệp đóng'); add('3384', g.bhyt, 'BHYT doanh nghiệp đóng');
        add('3389', g.bhtn, 'BHTN doanh nghiệp đóng'); add('3382', g.kpcd, 'Kinh phí công đoàn');
      }
      const sum = k => results.reduce((s, r) => s + r[k], 0);
      for (const [co, key, text] of [['3383', 'bhxh', 'BHXH người lao động'], ['3384', 'bhyt', 'BHYT người lao động'], ['3389', 'bhtn', 'BHTN người lao động'], ['3335', 'thue_tncn', 'Thuế TNCN khấu trừ']]) {
        if (sum(key) > 0) lines.push({ tk_no: '3341', tk_co: co, tien_nt: sum(key), dien_giai: `${text} tháng ${thang}/${nam}` });
      }
      if (lines.length) {
        const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Hạch toán lương tháng ${thang}/${nam}`, lines }, user);
        ct = { id: v.id, so_ct: v.so_ct };
      }
    }
    return { ...getLuong(db, nam, thang), ct };
  });
}
