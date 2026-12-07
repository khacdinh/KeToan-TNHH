// Nghiệm thu, bàn giao công trình (construction contractor): move a project's work in progress (TK 154, tagged with
// ma_sp) to cost of sales (TK 632) when the customer accepts the work, in full or in part.
// Revenue is not booked here: the sales invoice is entered as an ordinary voucher (Dr 131 / Cr 5113 + 33311) with the
// project in the "Công trình" column, so the invoice data reaches the VAT lists. TK 337 is not used.
import { tx } from '../db.js';
import { HttpError, createVoucher } from './vouchers.js';
import { removeAutoVouchers } from './tonghop.js';

const num = n => Number(n) || 0;
const r0 = n => Math.round(num(n));
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !Number.isNaN(Date.parse(s));
const SOURCE = 'NT:';                       // ct.nguon of a handover voucher: NT:<ma_sp>:<date>

/**
 * Per-project figures up to `den` (all years, since a project can span several): costs gathered on 154, cost already
 * moved to 632, the remaining 154 balance, revenue and cost of sales booked against the project, and 621–627 costs that
 * were posted to the project but not yet transferred to 154 (the costing run has not been done for that month).
 * Year-end closing entries (counterpart 911) are left out so revenue and cost of sales stay cumulative.
 */
export function bangCongTrinh(db, { den } = {}) {
  den = isDate(den) ? den : '9999-12-31';
  const q = db.prepare(`SELECT ma_sp,
      SUM(CASE WHEN tk_no LIKE '154%' THEN tien ELSE 0 END) AS no154,
      SUM(CASE WHEN tk_co LIKE '154%' AND tk_no NOT LIKE '632%' THEN tien ELSE 0 END) AS co154_khac,
      SUM(CASE WHEN tk_co LIKE '154%' AND tk_no LIKE '632%' THEN tien ELSE 0 END) AS kc632,
      SUM(CASE WHEN tk_co LIKE '511%' AND tk_no NOT LIKE '911%' THEN tien ELSE 0 END)
        - SUM(CASE WHEN tk_no LIKE '511%' AND tk_co NOT LIKE '911%' THEN tien ELSE 0 END)
        - SUM(CASE WHEN tk_no LIKE '521%' AND tk_co NOT LIKE '911%' THEN tien ELSE 0 END)
        + SUM(CASE WHEN tk_co LIKE '521%' AND tk_no NOT LIKE '911%' THEN tien ELSE 0 END) AS doanh_thu,
      SUM(CASE WHEN tk_no LIKE '632%' AND tk_co NOT LIKE '911%' THEN tien ELSE 0 END)
        - SUM(CASE WHEN tk_co LIKE '632%' AND tk_no NOT LIKE '911%' THEN tien ELSE 0 END) AS gia_von,
      SUM(CASE WHEN tk_no GLOB '62[1237]*' THEN tien ELSE 0 END) - SUM(CASE WHEN tk_co GLOB '62[1237]*' THEN tien ELSE 0 END) AS chua_kc
    FROM so_cai WHERE ngay_ct <= ? AND ma_sp <> '' GROUP BY ma_sp`).all(den);
  const by = new Map(q.map(r => [r.ma_sp, r]));
  const sps = db.prepare(`SELECT s.ma_sp, s.ten_sp, s.ma_dt, s.tinh, s.trang_thai, s.dd_dau, d.ten_dt FROM dm_sp s LEFT JOIN dm_dt d ON d.ma_dt = s.ma_dt ORDER BY s.ma_sp`).all();
  const rows = sps.map(s => {
    const r = by.get(s.ma_sp) || {};
    // dd_dau: the project's 154 balance when the books were started here (entered in the project catalog)
    const chiPhi = r0(num(s.dd_dau) + num(r.no154) - num(r.co154_khac));
    const daKc = r0(r.kc632);
    const doanhThu = r0(r.doanh_thu);
    const giaVon = r0(r.gia_von);
    return {
      ma_sp: s.ma_sp, ten_sp: s.ten_sp, dd_dau: r0(s.dd_dau), ma_dt: s.ma_dt || '', ten_dt: s.ten_dt || '', tinh: s.tinh || '', da_ban_giao: Number(s.trang_thai) === 1,
      chi_phi_154: chiPhi, da_ket_chuyen: daKc, so_du_154: chiPhi - daKc, chua_ket_chuyen: r0(r.chua_kc),
      doanh_thu: doanhThu, gia_von: giaVon, lai_lo: doanhThu - giaVon,
    };
  }).filter(r => !r.da_ban_giao || r.so_du_154 || r.chua_ket_chuyen || r.doanh_thu || r.gia_von || r.chi_phi_154);
  // 621–627 not tagged with any project: the costing run allocates them, so balances above are incomplete until it runs
  const untagged = r0(db.prepare(`SELECT COALESCE(SUM(CASE WHEN tk_no GLOB '62[1237]*' THEN tien ELSE 0 END),0)
      - COALESCE(SUM(CASE WHEN tk_co GLOB '62[1237]*' THEN tien ELSE 0 END),0) AS v FROM so_cai WHERE ngay_ct <= ? AND ma_sp = ''`).get(den).v);
  const lich_su = db.prepare(`SELECT c.id, c.so_ct, c.ngay_ct, c.nguon, c.ttien AS so_tien, c.dien_giai0 FROM ct c WHERE c.nguon LIKE ? AND c.ngay_ct <= ? ORDER BY c.ngay_ct DESC, c.id DESC`)
    .all(`${SOURCE}%`, den).map(c => ({ ...c, ma_sp: c.nguon.split(':')[1] || '' }));
  // per-project opening WIP must add up to the opening debit balance of TK 154 in the first year of the books
  const first = db.prepare('SELECT MIN(nam) AS nam FROM du_dau_tk WHERE tk LIKE ?').get('154%')?.nam;
  const open154 = first ? r0(db.prepare('SELECT COALESCE(SUM(du_no),0) - COALESCE(SUM(du_co),0) AS v FROM du_dau_tk WHERE nam = ? AND tk LIKE ?').get(first, '154%').v) : 0;
  const ddTong = r0(db.prepare('SELECT COALESCE(SUM(dd_dau),0) AS v FROM dm_sp').get().v);
  const dau_ky = { nam: first || null, so_du_154: open154, tong_cong_trinh: ddTong, khop: open154 === ddTong };
  return { den, rows, chi_phi_chua_gan_cong_trinh: untagged, lich_su, dau_ky };
}

/**
 * Record a handover: Dr 632 / Cr 154 for the project, dated `ngay`.
 * kieu: 'toan_bo' = the whole 154 balance, 'ty_le' = gia_tri % of it, 'so_tien' = gia_tri đồng.
 * One handover per project and date: running it again for the same date replaces the earlier voucher.
 * ban_giao = true also marks the project as handed over (trạng thái 1).
 */
export function nghiemThu(db, { ma_sp, ngay, kieu = 'toan_bo', gia_tri, ban_giao = false, preview = false }, user) {
  const sp = String(ma_sp || '').trim().toUpperCase();
  const proj = db.prepare('SELECT * FROM dm_sp WHERE ma_sp = ?').get(sp);
  if (!proj) throw new HttpError(400, `Công trình không tồn tại: ${sp || '(trống)'}`);
  if (!isDate(ngay)) throw new HttpError(400, 'Ngày nghiệm thu không hợp lệ (YYYY-MM-DD)');
  if (!['toan_bo', 'ty_le', 'so_tien'].includes(kieu)) throw new HttpError(400, 'Kiểu nghiệm thu chỉ nhận toan_bo, ty_le hoặc so_tien');
  const nguon = `${SOURCE}${sp}:${ngay}`;
  const run = () => {
    removeAutoVouchers(db, nguon);                       // same project + date: replace, so the balance below excludes it
    const row = bangCongTrinh(db, { den: ngay }).rows.find(r => r.ma_sp === sp)
      || { so_du_154: 0, chua_ket_chuyen: 0 };
    const balance = row.so_du_154;
    let amount;
    if (kieu === 'toan_bo') amount = balance;
    else if (kieu === 'ty_le') {
      const pct = num(gia_tri);
      if (!(pct > 0 && pct <= 100)) throw new HttpError(400, 'Tỷ lệ nghiệm thu phải lớn hơn 0 và không quá 100%');
      amount = r0(balance * pct / 100);
    } else amount = r0(gia_tri);
    if (!(balance > 0)) throw new HttpError(400, `Công trình ${sp} không còn chi phí dở dang trên TK 154 đến ngày ${ngay.split('-').reverse().join('/')}. Hãy chạy Tính giá thành cho các tháng có chi phí trước.`);
    if (!(amount > 0)) throw new HttpError(400, 'Số tiền kết chuyển giá vốn phải lớn hơn 0');
    if (amount > balance) throw new HttpError(400, `Số tiền kết chuyển ${amount.toLocaleString('vi-VN')} lớn hơn số dư TK 154 của công trình (${balance.toLocaleString('vi-VN')})`);
    const canh_bao = [];
    if (row.chua_ket_chuyen > 0) canh_bao.push(`Công trình còn ${row.chua_ket_chuyen.toLocaleString('vi-VN')} chi phí 621–627 chưa kết chuyển vào TK 154: chạy Tính giá thành cho các tháng đó rồi nghiệm thu lại để giá vốn đầy đủ.`);
    const result = { ma_sp: sp, ten_sp: proj.ten_sp, ngay, kieu, so_du_truoc: balance, so_tien: amount, so_du_sau: balance - amount, canh_bao };
    if (preview) return { ...result, ct: null };
    const label = kieu === 'toan_bo' ? 'toàn bộ' : kieu === 'ty_le' ? `${num(gia_tri)}%` : 'một phần';
    const v = createVoucher(db, {
      ma_ct: 'TD', ngay_ct: ngay, nguon, dien_giai0: `Nghiệm thu ${label} công trình ${sp} - ${proj.ten_sp}`,
      lines: [{ tk_no: '632', tk_co: '154', ma_sp: sp, tien_nt: amount, dien_giai: `Kết chuyển giá vốn công trình ${sp}` }],
    }, user);
    if (ban_giao) db.prepare('UPDATE dm_sp SET trang_thai = 1 WHERE ma_sp = ?').run(sp);
    return { ...result, ct: { id: v.id, so_ct: v.so_ct }, da_ban_giao: ban_giao || Number(proj.trang_thai) === 1 };
  };
  // a preview runs in a transaction that is rolled back so the replaced voucher comes back
  if (!preview) return tx(db, run);
  db.exec('SAVEPOINT nt_preview');
  try { return run(); } finally { db.exec('ROLLBACK TO nt_preview'); db.exec('RELEASE nt_preview'); }
}
