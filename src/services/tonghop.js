// Period-end automatic vouchers (TD): closing entries (kết chuyển) and foreign-currency revaluation.
// Every run is idempotent: the voucher of the same period (identified by ct.nguon) is replaced.
import { tx, dryRun } from '../db.js';
import { HttpError, createVoucher, assertUnlocked } from './vouchers.js';
import { vatList } from './tax.js';

const num = n => Number(n) || 0;
const pad = n => String(n).padStart(2, '0');

export function periodRange(nam, thang) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm không hợp lệ');
  const m = Number(thang);
  if (!(m >= 1 && m <= 12)) throw new HttpError(400, 'Tháng phải từ 1 đến 12');
  return { lo: `${nam}-${pad(m)}-01`, hi: `${nam}-${pad(m)}-${pad(new Date(Number(nam), m, 0).getDate())}`, ky: `${nam}-${pad(m)}` };
}

/** Delete the automatic voucher(s) created earlier by the same run. */
export function removeAutoVouchers(db, nguon) {
  const found = db.prepare('SELECT id, ngay_ct FROM ct WHERE nguon = ?').all(nguon);
  for (const f of found) assertUnlocked(db, f.ngay_ct, 'chứng từ tự động');
  const ids = found.map(r => r.id);
  for (const id of ids) db.prepare('DELETE FROM ct WHERE id = ?').run(id);
  return ids.length;
}

const REVENUE = ['511', '515', '711'];
const CONTRA = ['521'];
const EXPENSE = ['632', '635', '641', '642', '811', '821'];

/** Net (credit - debit) per leaf account of a prefix list within a date range, excluding the given source's own voucher. */
function netByAccount(db, prefixes, lo, hi, nam) {
  const out = new Map();
  const likes = prefixes.map(() => 'tk LIKE ?').join(' OR ');
  const args = prefixes.map(p => `${p}%`);
  const rows = db.prepare(`SELECT tk, SUM(cr) - SUM(dr) AS net FROM (
      SELECT tk_no AS tk, tien AS dr, 0 AS cr FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?
      UNION ALL SELECT tk_co AS tk, 0 AS dr, tien AS cr FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?
    ) WHERE ${likes} GROUP BY tk`).all(nam, lo, hi, nam, lo, hi, ...args);
  for (const r of rows) if (Math.abs(num(r.net)) > 0) out.set(r.tk, num(r.net));
  return out;
}

/**
 * Bút toán kết chuyển cuối kỳ (month): 521 -> 511, revenue/income -> 911, expenses -> 911, profit/loss -> 4212.
 * preview = true returns the lines without saving.
 */
export function ketChuyen(db, { nam, thang, preview = false }, user) {
  const { lo, hi, ky } = periodRange(nam, thang);
  const nguon = `KC:${ky}`;
  // a preview removes the previous automatic voucher to compute its figures: undo it all afterwards
  return (preview ? dryRun : tx)(db, () => {
    removeAutoVouchers(db, nguon);
    const lines = [];
    const add = (tk_no, tk_co, tien, dien_giai) => { if (tien > 0) lines.push({ tk_no, tk_co, tien_nt: tien, dien_giai }); };

    const contra = netByAccount(db, CONTRA, lo, hi, nam);
    const revenue = netByAccount(db, REVENUE, lo, hi, nam);
    // contra revenue (521) is moved to the 511 sub-account carrying most of the period's revenue (5113 for a contractor,
    // 5111 for a trader) rather than always to 5111, which would leave 5111 with a debit balance
    const main511 = [...revenue].filter(([tk, net]) => tk.startsWith('511') && net > 0).sort((a, b) => b[1] - a[1])[0]?.[0] || '5111';
    const toRev = new Map();
    for (const [tk, net] of contra) {                       // contra revenue has a debit balance: Dr 511 / Cr 521x
      if (net < 0) { add(main511, tk, -net, 'Kết chuyển giảm trừ doanh thu'); toRev.set(main511, (toRev.get(main511) || 0) - -net); }
    }
    for (const [tk, delta] of toRev) revenue.set(tk, (revenue.get(tk) || 0) + delta);
    let income = 0;
    for (const [tk, net] of [...revenue].sort()) {
      if (net > 0) { add(tk, '911', net, 'Kết chuyển doanh thu, thu nhập'); income += net; }
      else if (net < 0) { add('911', tk, -net, 'Kết chuyển (số dư Nợ tài khoản doanh thu)'); income += net; }
    }
    let cost = 0;
    for (const [tk, net] of [...netByAccount(db, EXPENSE, lo, hi, nam)].sort()) {
      if (net < 0) { add('911', tk, -net, 'Kết chuyển chi phí'); cost += -net; }
      else if (net > 0) { add(tk, '911', net, 'Kết chuyển (số dư Có tài khoản chi phí)'); cost -= net; }
    }
    const profit = income - cost;
    if (profit > 0) add('911', '4212', profit, 'Kết chuyển lãi');
    else if (profit < 0) add('4212', '911', -profit, 'Kết chuyển lỗ');

    const summary = { ky, tu: lo, den: hi, doanh_thu: income, chi_phi: cost, loi_nhuan: profit, so_dong: lines.length };
    if (!lines.length) return { ...summary, thong_bao: 'Không có phát sinh doanh thu, chi phí để kết chuyển', ct: null };
    if (preview) return { ...summary, dong: lines, ct: null };
    const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Kết chuyển cuối kỳ ${pad(thang)}/${nam}`, lines }, user);
    db.prepare("INSERT INTO tong_hop_log (loai, nam, ky, ct_id, detail) VALUES ('KC', ?, ?, ?, ?)").run(Number(nam), ky, v.id, JSON.stringify(summary));
    return { ...summary, ct: { id: v.id, so_ct: v.so_ct } };
  });
}

/** Debit balance (debit − credit) of accounts starting with `prefix` up to `hi`, including the year's opening balance. */
function balanceAt(db, nam, prefix, hi) {
  const open = num(db.prepare('SELECT COALESCE(SUM(du_no),0) - COALESCE(SUM(du_co),0) AS v FROM du_dau_tk WHERE nam = ? AND tk LIKE ?').get(Number(nam), `${prefix}%`).v);
  const mv = db.prepare(`SELECT COALESCE(SUM(CASE WHEN tk_no LIKE :p THEN tien ELSE 0 END),0) - COALESCE(SUM(CASE WHEN tk_co LIKE :p THEN tien ELSE 0 END),0) AS v
    FROM so_cai WHERE nam = :nam AND ngay_ct <= :hi`).get({ p: `${prefix}%`, nam: Number(nam), hi }).v;
  return Math.round(open + num(mv));
}

/**
 * Khấu trừ thuế GTGT cuối kỳ (month or quarter of the VAT return): Dr 33311 / Cr 1331 (then 1332) for the smaller of the
 * output VAT still owed and the input VAT still deductible, both read from the ledger at the end of the period
 * (opening balances included). What is left on 33311 is the VAT to pay ([40]); what is left on 133 is carried forward ([43]).
 * Only deductible input VAT sits on 133 (non-deductible VAT is posted to cost), so the ledger matches the return as long
 * as the invoice lists reconcile — the return screen warns when they do not.
 */
export function khauTruGtgt(db, { nam, kieu = 'M', ky, preview = false }, user) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm không hợp lệ');
  const k = Number(ky);
  if (kieu === 'M' ? !(k >= 1 && k <= 12) : !(k >= 1 && k <= 4)) throw new HttpError(400, kieu === 'M' ? 'Tháng phải từ 1 đến 12' : 'Quý phải từ 1 đến 4');
  const lastMonth = kieu === 'M' ? k : k * 3;
  const hi = `${nam}-${pad(lastMonth)}-${pad(new Date(Number(nam), lastMonth, 0).getDate())}`;
  const label = kieu === 'M' ? `tháng ${pad(k)}/${nam}` : `quý ${k}/${nam}`;
  const nguon = `VAT:${nam}-${kieu}${pad(k)}`;
  const firstMonth = kieu === 'M' ? k : k * 3 - 2;
  const lo = `${nam}-${pad(firstMonth)}-01`;
  // a preview removes the previous automatic voucher to compute its figures: undo it all afterwards
  return (preview ? dryRun : tx)(db, () => {
    removeAutoVouchers(db, nguon);
    const lines = [];
    // input VAT that may not be deducted (invoice of 5 million+ paid in cash) is moved to the cost it belongs to
    // (Dr expense / Cr 1331) before the offset, so 133 keeps only what the return deducts in [25]
    const notDeductible = new Map();
    // input VAT the return leaves out of [25] (no invoice number / tax code of the seller) stays on 133 but is not offset
    let held1 = 0; let held2 = 0;
    for (const r of vatList(db, { nam: Number(nam), tu: lo, den: hi, loai: 'in' }).rows) {
      if ((r.status === 'thieu_hd' || r.status === 'thieu_mst') && r.tien_thue > 0 && String(r.tk_thue || '').startsWith('133')) {
        if (String(r.tk_thue).startsWith('1332')) held2 += r.tien_thue; else held1 += r.tien_thue;
      }
      if (r.status !== 'tien_mat' || !(r.tien_thue > 0)) continue;
      const key = `${r.tk_cp}|${r.tk_thue}`;
      notDeductible.set(key, (notDeductible.get(key) || 0) + r.tien_thue);
    }
    let moved1 = 0; let moved2 = 0;
    for (const [key, amt] of notDeductible) {
      const [tkCp, tkThue] = key.split('|');
      // input VAT of a stock purchase goes to expense, not to the stock account: the ledger then stays equal to the stock card
      lines.push({ tk_no: /^15/.test(tkCp) ? '6428' : tkCp, tk_co: tkThue, tien_nt: Math.round(amt), dien_giai: `Thuế GTGT không được khấu trừ (hóa đơn từ 5 triệu trả tiền mặt) ${label}` });
      if (tkThue.startsWith('1332')) moved2 += Math.round(amt); else moved1 += Math.round(amt);
    }
    // output VAT arising in the period (credits to 33311 less sales returns), as on the return ([35]); an earlier period's
    // VAT still unpaid stays a liability and is not offset again
    const out = Math.round(num(db.prepare(`SELECT COALESCE(SUM(CASE WHEN tk_co LIKE '33311%' THEN tien ELSE 0 END),0)
      - COALESCE(SUM(CASE WHEN tk_no LIKE '33311%' AND ma_ct = 'TL' THEN tien ELSE 0 END),0) AS v
      FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?`).get(Number(nam), lo, hi).v));
    const in1 = Math.max(0, balanceAt(db, nam, '1331', hi) - moved1 - Math.round(held1));
    const in2 = Math.max(0, balanceAt(db, nam, '1332', hi) - moved2 - Math.round(held2));
    const amount = Math.max(0, Math.min(out, in1 + in2));
    const from1 = Math.min(amount, in1);
    if (from1 > 0) lines.push({ tk_no: '33311', tk_co: '1331', tien_nt: from1, dien_giai: `Khấu trừ thuế GTGT ${label}` });
    if (amount - from1 > 0) lines.push({ tk_no: '33311', tk_co: '1332', tien_nt: amount - from1, dien_giai: `Khấu trừ thuế GTGT (TSCĐ) ${label}` });
    const summary = { ky: label, den: hi, thue_dau_ra: out, thue_dau_vao: in1 + in2, khong_khau_tru: moved1 + moved2, khau_tru: amount, phai_nop: Math.max(0, out - amount), chuyen_ky_sau: in1 + in2 - amount };
    if (!lines.length) return { ...summary, ct: null, thong_bao: out <= 0 ? 'Không có thuế GTGT đầu ra phải nộp để khấu trừ' : 'Không có thuế GTGT đầu vào để khấu trừ' };
    if (preview) return { ...summary, dong: lines, ct: null };
    const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Khấu trừ thuế GTGT ${label}`, lines }, user);
    return { ...summary, ct: { id: v.id, so_ct: v.so_ct } };
  });
}

/**
 * Hạch toán chi phí thuế TNDN của năm (Dr 8211 / Cr 3334, or the reverse when the year's figure is lower than what was
 * already booked) so that 8211 for the year equals `so_thue` (from the 03/TNDN return or the provisional estimate).
 * Dated 31/12; replaced on every run. Run it before the December closing entries.
 */
export function hachToanTndn(db, { nam, so_thue, preview = false }, user) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm không hợp lệ');
  const target = Math.round(num(so_thue));
  if (!(target >= 0)) throw new HttpError(400, 'Số thuế TNDN không hợp lệ');
  const hi = `${nam}-12-31`;
  const nguon = `TNDN:${nam}`;
  // a preview removes the previous automatic voucher to compute its figures: undo it all afterwards
  return (preview ? dryRun : tx)(db, () => {
    removeAutoVouchers(db, nguon);
    // 8211 booked during the year by hand, leaving out its own closing to 911
    const booked = Math.round(num(db.prepare(`SELECT COALESCE(SUM(CASE WHEN tk_no LIKE '8211%' THEN tien ELSE 0 END),0)
      - COALESCE(SUM(CASE WHEN tk_co LIKE '8211%' AND tk_no NOT LIKE '911%' THEN tien ELSE 0 END),0) AS v FROM so_cai WHERE nam = ?`).get(Number(nam)).v));
    const diff = target - booked;
    const lines = diff > 0 ? [{ tk_no: '8211', tk_co: '3334', tien_nt: diff, dien_giai: `Chi phí thuế TNDN năm ${nam}` }]
      : diff < 0 ? [{ tk_no: '3334', tk_co: '8211', tien_nt: -diff, dien_giai: `Giảm chi phí thuế TNDN năm ${nam}` }] : [];
    const summary = { nam: Number(nam), so_thue: target, da_hach_toan: booked, chenh_lech: diff };
    if (!lines.length) return { ...summary, ct: null, thong_bao: 'Chi phí thuế TNDN đã hạch toán bằng số thuế của năm' };
    if (preview) return { ...summary, dong: lines, ct: null };
    const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Hạch toán chi phí thuế TNDN năm ${nam}`, lines }, user);
    return { ...summary, ct: { id: v.id, so_ct: v.so_ct } };
  });
}

/**
 * Chạy cuối tháng: every month-end step in the order the figures depend on each other, each one idempotent:
 * cost of issues → depreciation → tool allocation → payroll (only when the month's timesheet exists) → production cost →
 * VAT offset (monthly, or at the quarter's last month for quarterly filers) → closing entries.
 * `steps` = the functions to run, injected by the caller so this module does not import them all.
 * Stops at the first failing step (e.g. a locked period) and reports what ran.
 */
export function chayCuoiThang(db, { nam, thang, kieu_gtgt = 'M', steps }, user) {
  periodRange(nam, thang);
  const m = Number(thang);
  const plan = [
    ['gia_von', 'Tính giá vốn hàng xuất', () => { const r = tx(db, () => steps.tinhGiaVon(db, Number(nam), 1, 12)); return { thong_bao: `Cập nhật ${r?.dong_cap_nhat ?? 0} dòng` }; }],
    ['khau_hao', 'Khấu hao TSCĐ', () => steps.tinhKhauHao(db, { nam, thang: m }, user)],
    ['phan_bo', 'Phân bổ công cụ dụng cụ', () => steps.phanBoCcdc(db, { nam, thang: m }, user)],
    ['luong', 'Tính lương và hạch toán', () => {
      const has = db.prepare('SELECT COUNT(*) AS n FROM cong WHERE nam = ? AND thang = ?').get(Number(nam), m).n;
      if (!has) return { bo_qua: true, thong_bao: 'Chưa có bảng chấm công tháng này: bỏ qua' };
      return steps.tinhLuong(db, { nam: Number(nam), thang: m, hach_toan: true }, user);
    }],
    ['gia_thanh', 'Tính giá thành công trình', () => steps.tinhGiaThanh(db, { nam, thang: m }, user)],
    ['khau_tru', `Khấu trừ thuế GTGT (${kieu_gtgt === 'Q' ? 'quý' : 'tháng'})`, () => {
      if (kieu_gtgt === 'Q' && m % 3) return { bo_qua: true, thong_bao: 'Kê khai theo quý: chỉ khấu trừ ở tháng cuối quý' };
      return khauTruGtgt(db, { nam, kieu: kieu_gtgt === 'Q' ? 'Q' : 'M', ky: kieu_gtgt === 'Q' ? m / 3 : m }, user);
    }],
    ['ket_chuyen', 'Kết chuyển cuối kỳ', () => ketChuyen(db, { nam, thang: m }, user)],
  ];
  const ket_qua = [];
  for (const [ma, ten, run] of plan) {
    try {
      const r = run() || {};
      ket_qua.push({ ma, ten, ok: true, bo_qua: !!r.bo_qua, thong_bao: r.thong_bao || '', ct: r.ct || null });
    } catch (ex) {
      ket_qua.push({ ma, ten, ok: false, thong_bao: ex.message });
      return { nam: Number(nam), thang: m, xong: false, ket_qua };
    }
  }
  return { nam: Number(nam), thang: m, xong: true, ket_qua };
}

/**
 * Đánh giá lại số dư ngoại tệ tại ngày cuối kỳ: for each foreign-currency account (tk_nt = C) / object / currency,
 * revalue the foreign balance at the given rate and post the difference to 413.
 * Adjustment rows carry the currency with a zero foreign amount, so later runs see the cumulative VND value but unchanged foreign balance.
 */
export function chenhLechTyGia(db, { nam, den_ngay, rates = {}, preview = false }, user) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(den_ngay)) || Number(den_ngay.slice(0, 4)) !== Number(nam)) throw new HttpError(400, 'Ngày đánh giá lại phải nằm trong năm làm việc');
  const currencies = db.prepare("SELECT ma_tte, ty_gia FROM dm_tte WHERE ma_tte <> 'VND'").all();
  // a preview removes the previous automatic voucher to compute its figures: undo it all afterwards
  return (preview ? dryRun : tx)(db, () => {
    for (const c of currencies) removeAutoVouchers(db, `FX:${den_ngay}:${c.ma_tte}`);
    const accounts = db.prepare(`SELECT tk, tk_dt FROM dm_tk WHERE tk_nt = 'C' AND NOT EXISTS (SELECT 1 FROM dm_tk c WHERE c.tk_me = dm_tk.tk)`).all();
    const results = [];
    for (const c of currencies) {
      const rate = num(rates[c.ma_tte]) || num(c.ty_gia);
      const groups = new Map();                              // `${tk}|${obj}` -> { tk, obj, nt, vnd }
      const bump = (tk, obj, nt, vnd) => { const k = `${tk}|${obj}`; const g = groups.get(k) || { tk, obj, nt: 0, vnd: 0 }; g.nt += nt; g.vnd += vnd; groups.set(k, g); };
      for (const a of accounts) {
        for (const r of db.prepare('SELECT ma_dt, du_no_nt, du_no, du_co_nt, du_co FROM du_dau_tk WHERE nam = ? AND tk = ? AND ma_tte = ?').all(Number(nam), a.tk, c.ma_tte)) {
          bump(a.tk, r.ma_dt, num(r.du_no_nt) - num(r.du_co_nt), num(r.du_no) - num(r.du_co));
        }
        for (const r of db.prepare('SELECT ma_dt, tien_nt, tien FROM so_cai WHERE nam = ? AND tk_no = ? AND ma_tte = ? AND ngay_ct <= ?').all(Number(nam), a.tk, c.ma_tte, den_ngay)) bump(a.tk, r.ma_dt, num(r.tien_nt), num(r.tien));
        for (const r of db.prepare("SELECT COALESCE(NULLIF(ma_dt2,''), ma_dt) AS ma_dt, tien_nt, tien FROM so_cai WHERE nam = ? AND tk_co = ? AND ma_tte = ? AND ngay_ct <= ?").all(Number(nam), a.tk, c.ma_tte, den_ngay)) bump(a.tk, r.ma_dt, -num(r.tien_nt), -num(r.tien));
      }
      const lines = [];
      for (const g of groups.values()) {
        if (Math.abs(g.nt) < 1e-9 && Math.abs(g.vnd) < 0.5) continue;
        const diff = Math.round(g.nt * rate - g.vnd);
        if (diff === 0) continue;
        lines.push(diff > 0
          ? { tk_no: g.tk, tk_co: '413', ma_dt: g.obj, tien_nt: 0, tien: diff, dien_giai: `Đánh giá lại ${c.ma_tte} tại tỷ giá ${rate}` }
          : { tk_no: '413', tk_co: g.tk, ma_dt: g.obj, tien_nt: 0, tien: -diff, dien_giai: `Đánh giá lại ${c.ma_tte} tại tỷ giá ${rate}` });
      }
      const info = { ma_tte: c.ma_tte, ty_gia: rate, so_dong: lines.length, lai: lines.filter(l => l.tk_co === '413').reduce((s, l) => s + l.tien, 0), lo: lines.filter(l => l.tk_no === '413').reduce((s, l) => s + l.tien, 0) };
      if (!lines.length) { results.push({ ...info, ct: null }); continue; }
      if (preview) { results.push({ ...info, dong: lines, ct: null }); continue; }
      const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: den_ngay, ma_tte: c.ma_tte, ty_gia: rate, nguon: `FX:${den_ngay}:${c.ma_tte}`, dien_giai0: `Đánh giá lại số dư ${c.ma_tte} tại ngày ${den_ngay}`, lines }, user);
      results.push({ ...info, ct: { id: v.id, so_ct: v.so_ct } });
    }
    return { den_ngay, ket_qua: results };
  });
}

/**
 * Where the month-end close of one month stands, one entry per step of chayCuoiThang and in the same order:
 * xong (its automatic voucher exists), can_chay_lai (a hand-entered voucher of the month was saved after it ran),
 * chua (due, not run), khong_can (nothing to do this month), tu_dong (kept up to date by itself).
 */
export function trangThaiCuoiThang(db, { nam, thang, kieu_gtgt = 'M' }) {
  const { lo, hi, ky } = periodRange(nam, thang);
  const m = Number(thang);
  const kieu = kieu_gtgt === 'Q' ? 'Q' : 'M';
  const auto = nguon => db.prepare('SELECT id, so_ct, ngay_ct, ttien AS so_tien, updated_at FROM ct WHERE nguon = ? ORDER BY id DESC LIMIT 1').get(nguon) || null;
  const lastEdit = db.prepare("SELECT MAX(updated_at) AS at FROM ct WHERE ngay_ct BETWEEN ? AND ? AND COALESCE(nguon, '') = ''").get(lo, hi).at || '';
  const n = (sql, ...args) => db.prepare(sql).get(...args).n;
  const ran = ct => (!ct ? 'chua' : lastEdit && lastEdit > ct.updated_at ? 'can_chay_lai' : 'xong');
  const step = (ma, ten, ct, nothingToDo, why, thong_bao = '') => ({
    ma, ten, ct: ct ? { id: ct.id, so_ct: ct.so_ct, so_tien: ct.so_tien, luc: ct.updated_at } : null,
    trang_thai: !ct && nothingToDo ? 'khong_can' : ran(ct),
    thong_bao: !ct && nothingToDo ? why : thong_bao,
  });
  const vatKy = kieu === 'Q' ? Math.ceil(m / 3) : m;
  const quarterOff = kieu === 'Q' && m % 3 !== 0;
  // a period with nothing to post (no VAT to offset, no revenue / cost to close) is "khong_can", not forever "chua";
  // the previews undo themselves (dryRun), so asking them is safe
  const vatCt = quarterOff ? null : auto(`VAT:${nam}-${kieu}${pad(vatKy)}`);
  const idle = fn => { try { return fn().thong_bao || ''; } catch { return ''; } };     // a preview that cannot run leaves the step "chua"
  const vatIdle = !quarterOff && !vatCt ? idle(() => khauTruGtgt(db, { nam, kieu, ky: vatKy, preview: true })) : '';
  const kcCt = auto(`KC:${ky}`);
  const kcIdle = !kcCt ? idle(() => ketChuyen(db, { nam, thang: m, preview: true })) : '';
  const buoc = [
    { ma: 'gia_von', ten: 'Tính giá vốn hàng xuất', ct: null, trang_thai: 'tu_dong', thong_bao: 'Tự tính lại mỗi khi lưu chứng từ kho' },
    step('khau_hao', 'Khấu hao TSCĐ', auto(`KH:${ky}`), !n('SELECT COUNT(*) AS n FROM ts'), 'Chưa có tài sản cố định'),
    step('phan_bo', 'Phân bổ công cụ dụng cụ', auto(`PB:${ky}`), !n('SELECT COUNT(*) AS n FROM ccdc'), 'Chưa có công cụ dụng cụ'),
    step('luong', 'Tính lương và hạch toán', auto(`LUONG:${ky}`), !n('SELECT COUNT(*) AS n FROM cong WHERE nam = ? AND thang = ?', Number(nam), m), 'Chưa có bảng chấm công tháng này'),
    step('gia_thanh', 'Tính giá thành công trình', auto(`GT:${ky}`),
      !n("SELECT COUNT(*) AS n FROM so_cai WHERE ngay_ct BETWEEN ? AND ? AND substr(tk_no, 1, 3) IN ('621', '622', '623', '627')", lo, hi), 'Không có chi phí sản xuất (621, 622, 623, 627) trong tháng'),
    step('khau_tru', `Khấu trừ thuế GTGT (${kieu === 'Q' ? 'quý' : 'tháng'})`, vatCt, quarterOff || !!vatIdle, quarterOff ? 'Kê khai theo quý: chỉ khấu trừ ở tháng cuối quý' : vatIdle),
    step('ket_chuyen', 'Kết chuyển cuối kỳ', kcCt, !!kcIdle, kcIdle),
  ];
  for (const b of buoc) if (b.trang_thai === 'can_chay_lai') b.thong_bao = 'Có chứng từ trong tháng được lưu sau lần chạy này: chạy lại để cập nhật';
  return { nam: Number(nam), thang: m, kieu_gtgt: kieu, buoc, tong: buoc.length, so_xong: buoc.filter(b => ['xong', 'khong_can', 'tu_dong'].includes(b.trang_thai)).length };
}
