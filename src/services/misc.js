// Analysis by cost item / contract / department / product, receivable & payable ageing, budget vs actual,
// personal income tax statements from payroll, and period locking.
import { HttpError, lockDate } from './vouchers.js';
import { payrollParams, progressiveTax } from './luong.js';

const num = n => Number(n) || 0;

function range(nam, tu, den) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm làm việc không hợp lệ');
  const lo = tu || `${nam}-01-01`;
  const hi = den || `${nam}-12-31`;
  for (const d of [lo, hi]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  if (lo > hi) throw new HttpError(400, 'Từ ngày phải nhỏ hơn hoặc bằng đến ngày');
  return [lo, hi];
}

// ------------------------------------------------------------------ analysis by dimension
const DIMS = {
  ma_km: ['dm_km', 'ma_km', 'ten_km', 'Khoản mục phí'], ma_hd: ['dm_hd', 'ma_hd', 'ten_hd', 'Hợp đồng'],
  ma_bp: ['dm_bp', 'ma_bp', 'ten_bp', 'Bộ phận'], ma_sp: ['dm_sp', 'ma_sp', 'ten_sp', 'Sản phẩm, công trình'],
};
export function phanTich(db, { nam, tu, den, dim = 'ma_km', tk }) {
  const [lo, hi] = range(nam, tu, den);
  const d = DIMS[dim];
  if (!d) throw new HttpError(400, 'Chiều phân tích chỉ nhận ma_km, ma_hd, ma_bp, ma_sp');
  const prefixes = String(tk || '5,6,7,8').split(',').map(x => x.trim()).filter(Boolean);
  const names = new Map(db.prepare(`SELECT ${d[1]} AS code, ${d[2]} AS name FROM ${d[0]}`).all().map(r => [r.code, r.name]));
  const acc = new Map();
  const add = (code, field, v) => { const x = acc.get(code) || { ma: code, dr: 0, cr: 0 }; x[field] += v; acc.set(code, x); };
  for (const r of db.prepare(`SELECT tk_no, tk_co, tien, ${dim} AS dim FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ? AND ${dim} <> ''`).all(Number(nam), lo, hi)) {
    if (prefixes.some(p => r.tk_no.startsWith(p))) add(r.dim, 'dr', num(r.tien));
    if (prefixes.some(p => r.tk_co.startsWith(p))) add(r.dim, 'cr', num(r.tien));
  }
  const rows = [...acc.values()].map(x => ({ ma: x.ma, ten: names.get(x.ma) || '', no: x.dr, co: x.cr, chenh_lech: x.cr - x.dr })).sort((a, b) => a.ma.localeCompare(b.ma));
  return { tu: lo, den: hi, dim, ten_chieu: d[3], tk: prefixes.join(','), rows, tong: { no: rows.reduce((s, r) => s + r.no, 0), co: rows.reduce((s, r) => s + r.co, 0) } };
}

// ------------------------------------------------------------------ ageing
const BUCKETS = [['chua_den_han', 'Chưa đến hạn'], ['d1_30', '1 - 30 ngày'], ['d31_60', '31 - 60 ngày'], ['d61_90', '61 - 90 ngày'], ['d91', 'Trên 90 ngày']];
const days = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
const bucketOf = overdue => (overdue <= 0 ? 'chua_den_han' : overdue <= 30 ? 'd1_30' : overdue <= 60 ? 'd31_60' : overdue <= 90 ? 'd61_90' : 'd91');

/**
 * Tuổi nợ: for each object, payments are applied to the oldest open invoices (FIFO) and the remainder is aged by days past the
 * due date (header "hạn thanh toán" if entered, otherwise the voucher date). Over-payments are shown as "trả trước".
 */
export function tuoiNo(db, { nam, tk, den_ngay }) {
  if (!tk) throw new HttpError(400, 'Chưa chọn tài khoản công nợ');
  const [, hi] = range(nam, null, den_ngay);
  const invoiceSide = String(tk).startsWith('3') ? 'cr' : 'dr';             // payable: credit entries are invoices; receivable: debit entries
  const entries = new Map();                                                // ma_dt -> [{ date, due, amount }] (+ invoice, - payment)
  const push = (obj, date, due, amount) => { if (!entries.has(obj)) entries.set(obj, []); entries.get(obj).push({ date, due, amount }); };
  for (const r of db.prepare('SELECT ma_dt, du_no, du_co FROM du_dau_tk WHERE nam = ? AND tk LIKE ?').all(Number(nam), `${tk}%`)) {
    const net = invoiceSide === 'dr' ? num(r.du_no) - num(r.du_co) : num(r.du_co) - num(r.du_no);
    if (net) push(r.ma_dt, `${nam}-01-01`, `${nam}-01-01`, net);
  }
  const rows = db.prepare(`SELECT s.ngay_ct, s.tk_no, s.tk_co, s.ma_dt, s.ma_dt2, s.tien, c.han_tt FROM so_cai s JOIN ct c ON c.id = s.ct_id
      WHERE s.nam = ? AND s.ngay_ct <= ? AND (s.tk_no LIKE ? OR s.tk_co LIKE ?) ORDER BY s.ngay_ct, s.id`).all(Number(nam), hi, `${tk}%`, `${tk}%`);
  for (const r of rows) {
    const due = /^\d{4}-\d{2}-\d{2}$/.test(r.han_tt || '') ? r.han_tt : r.ngay_ct;
    if (r.tk_no.startsWith(tk)) push(r.ma_dt, r.ngay_ct, due, invoiceSide === 'dr' ? num(r.tien) : -num(r.tien));
    if (r.tk_co.startsWith(tk)) push(r.ma_dt2 || r.ma_dt, r.ngay_ct, due, invoiceSide === 'cr' ? num(r.tien) : -num(r.tien));
  }
  const names = new Map(db.prepare('SELECT ma_dt, ten_dt FROM dm_dt').all().map(r => [r.ma_dt, r.ten_dt]));
  const out = [];
  for (const [obj, list] of entries) {
    const open = [];
    let advance = 0;
    for (const e of list) {                                                 // already in date order (opening first)
      if (e.amount > 0) { open.push({ ...e }); continue; }
      let pay = -e.amount;
      while (pay > 0 && open.length) { const o = open[0]; const used = Math.min(o.amount, pay); o.amount -= used; pay -= used; if (o.amount <= 0) open.shift(); }
      advance += pay;
    }
    const row = { ma_dt: obj, ten_dt: names.get(obj) || (obj ? '(không có trong danh mục)' : '(chưa chỉ định đối tượng)'), chua_den_han: 0, d1_30: 0, d31_60: 0, d61_90: 0, d91: 0, tra_truoc: advance, tong: 0 };
    for (const o of open) row[bucketOf(days(hi, o.due))] += o.amount;
    row.tong = BUCKETS.reduce((s, [k]) => s + row[k], 0) - advance;
    if (BUCKETS.some(([k]) => row[k]) || advance) out.push(row);
  }
  out.sort((a, b) => a.ma_dt.localeCompare(b.ma_dt));
  const tong = Object.fromEntries([...BUCKETS.map(([k]) => k), 'tra_truoc', 'tong'].map(k => [k, out.reduce((s, r) => s + r[k], 0)]));
  return { tk, den: hi, cot: BUCKETS.map(([k, label]) => ({ key: k, label })), rows: out, tong };
}

// ------------------------------------------------------------------ budget vs actual
export function getKeHoach(db, nam) {
  const names = new Map(db.prepare('SELECT tk, ten_tk FROM dm_tk').all().map(r => [r.tk, r.ten_tk]));
  const byTk = new Map();
  for (const r of db.prepare('SELECT tk, thang, so_tien FROM ke_hoach WHERE nam = ? ORDER BY tk, thang').all(Number(nam))) {
    const x = byTk.get(r.tk) || { tk: r.tk, ten_tk: names.get(r.tk) || '', thang: Array(12).fill(0) };
    x.thang[r.thang - 1] = num(r.so_tien);
    byTk.set(r.tk, x);
  }
  return [...byTk.values()];
}
export function putKeHoach(db, nam, rows) {
  if (!/^\d{4}$/.test(String(nam)) || !Array.isArray(rows)) throw new HttpError(400, 'Dữ liệu không hợp lệ');
  db.prepare('DELETE FROM ke_hoach WHERE nam = ?').run(Number(nam));
  const ins = db.prepare('INSERT INTO ke_hoach (nam, tk, thang, so_tien) VALUES (?,?,?,?) ON CONFLICT (nam, tk, thang) DO UPDATE SET so_tien = so_tien + excluded.so_tien');
  rows.forEach((r, i) => {
    const tk = String(r.tk || '').trim();
    if (!tk) return;
    if (!db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(tk)) throw new HttpError(400, `Dòng ${i + 1}: tài khoản không tồn tại: ${tk}`);
    (r.thang || []).slice(0, 12).forEach((v, m) => { if (num(v)) ins.run(Number(nam), tk, m + 1, Math.round(num(v))); });
  });
  return getKeHoach(db, nam);
}
/** Plan vs actual for a range of months. Revenue accounts (5, 7) compare credit - debit, others debit - credit. */
export function soSanhKeHoach(db, { nam, tu_thang = 1, den_thang = 12 }) {
  const m1 = Math.max(1, Number(tu_thang) || 1);
  const m2 = Math.min(12, Number(den_thang) || 12);
  if (m1 > m2) throw new HttpError(400, 'Từ tháng phải nhỏ hơn hoặc bằng đến tháng');
  const lo = `${nam}-${String(m1).padStart(2, '0')}-01`;
  const hi = `${nam}-${String(m2).padStart(2, '0')}-${String(new Date(Number(nam), m2, 0).getDate()).padStart(2, '0')}`;
  const rows = getKeHoach(db, nam).map(p => {
    const plan = p.thang.slice(m1 - 1, m2).reduce((s, v) => s + v, 0);
    const a = db.prepare(`SELECT COALESCE(SUM(CASE WHEN tk_no LIKE ? THEN tien ELSE 0 END),0) AS dr, COALESCE(SUM(CASE WHEN tk_co LIKE ? THEN tien ELSE 0 END),0) AS cr
        FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?`).get(`${p.tk}%`, `${p.tk}%`, Number(nam), lo, hi);
    const revenue = /^[57]/.test(p.tk);
    const actual = revenue ? num(a.cr) - num(a.dr) : num(a.dr) - num(a.cr);
    return { tk: p.tk, ten_tk: p.ten_tk, loai: revenue ? 'Doanh thu' : 'Chi phí / khác', ke_hoach: plan, thuc_te: actual, chenh_lech: actual - plan, ty_le: plan ? Math.round(actual / plan * 1000) / 10 : null };
  });
  return { nam: Number(nam), tu_thang: m1, den_thang: m2, rows };
}

// ------------------------------------------------------------------ personal income tax from payroll
export function tncnThang(db, { nam, thang }) {
  const m = Number(thang);
  if (!(m >= 1 && m <= 12)) throw new HttpError(400, 'Tháng phải từ 1 đến 12');
  const rows = db.prepare(`SELECT l.*, n.ten_nv, n.ma_so_thue, n.so_cmnd FROM luong l JOIN nv n ON n.ma_nv = l.ma_nv WHERE l.nam = ? AND l.thang = ? ORDER BY l.ma_nv`).all(Number(nam), m)
    .map(r => ({ ma_nv: r.ma_nv, ten_nv: r.ten_nv, ma_so_thue: r.ma_so_thue, so_cmnd: r.so_cmnd, thu_nhap: r.tong_thu_nhap, bao_hiem: r.bhxh + r.bhyt + r.bhtn, giam_tru: r.giam_tru, tinh_thue: r.thu_nhap_tinh_thue, thue: r.thue_tncn }));
  const tong = { nguoi_lao_dong: rows.length, nguoi_co_khau_tru: rows.filter(r => r.thue > 0).length, thu_nhap: rows.reduce((s, r) => s + r.thu_nhap, 0), tinh_thue: rows.reduce((s, r) => s + r.tinh_thue, 0), thue: rows.reduce((s, r) => s + r.thue, 0) };
  return { nam: Number(nam), thang: m, rows, tong };
}
/** Annual settlement: re-tax the year's taxable income on the annual bracket and compare with tax withheld during the year. */
export function tncnQuyetToan(db, { nam }) {
  const p = payrollParams(db, Number(nam), 12);          // the rules in force at the end of the year
  const annual = p.bracket.map(([up, rate]) => [up == null ? null : up * 12, rate]);
  const rows = db.prepare(`SELECT l.ma_nv, n.ten_nv, n.ma_so_thue, COUNT(*) AS so_thang, SUM(l.tong_thu_nhap) AS thu_nhap, SUM(l.bhxh + l.bhyt + l.bhtn) AS bao_hiem, SUM(l.giam_tru) AS giam_tru,
      SUM(l.thu_nhap_tinh_thue) AS tinh_thue_thang, SUM(l.thue_tncn) AS thue_da_khau_tru FROM luong l JOIN nv n ON n.ma_nv = l.ma_nv WHERE l.nam = ? GROUP BY l.ma_nv ORDER BY l.ma_nv`).all(Number(nam))
    .map(r => {
      const tinhThue = Math.max(0, num(r.thu_nhap) - num(r.bao_hiem) - num(r.giam_tru));
      const phaiNop = progressiveTax(tinhThue, annual);
      return { ma_nv: r.ma_nv, ten_nv: r.ten_nv, ma_so_thue: r.ma_so_thue, so_thang: r.so_thang, thu_nhap: num(r.thu_nhap), bao_hiem: num(r.bao_hiem), giam_tru: num(r.giam_tru), tinh_thue: tinhThue,
        thue_phai_nop: phaiNop, thue_da_khau_tru: num(r.thue_da_khau_tru), con_phai_nop: phaiNop - num(r.thue_da_khau_tru) };
    });
  const tong = ['thu_nhap', 'bao_hiem', 'tinh_thue', 'thue_phai_nop', 'thue_da_khau_tru', 'con_phai_nop'].reduce((o, k) => ({ ...o, [k]: rows.reduce((s, r) => s + r[k], 0) }), {});
  return { nam: Number(nam), rows, tong, ghi_chu: 'Quyết toán tính trên tổng thu nhập cả năm theo biểu thuế lũy tiến (giới hạn bậc nhân 12 tháng); số dương là phải nộp thêm, số âm là nộp thừa.' };
}

// ------------------------------------------------------------------ period lock
export { lockDate };
