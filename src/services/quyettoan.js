// Annual returns: corporate income tax settlement 03/TNDN (+ Phụ lục 03-1A, 03-2) and personal income tax settlement
// 05/QTT-TNCN (+ Phụ lục 05-1/BK-QTT-TNCN) following Thông tư 80/2021/TT-BTC.
// Indicator codes follow the published forms; they were taken from public guides (not from HTKK itself), so compare with HTKK before filing.
import ExcelJS from 'exceljs';
import { toHtkkXmlTndn, toHtkkXmlTncn } from './htkk-xml.js';
import { HttpError } from './vouchers.js';
import { incomeStatement } from './reports.js';
import { payrollParams, progressiveTax } from './luong.js';
import { vatList } from './tax.js';

const num = n => Number(n) || 0;
const r0 = n => Math.round(num(n));
const money = v => Math.max(0, r0(v));
const yearOf = nam => {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm quyết toán không hợp lệ');
  return Number(nam);
};
const sumList = (list, f) => (Array.isArray(list) ? list : []).reduce((s, x) => s + f(x), 0);

/** Debit minus credit of accounts starting with `prefix` in [lo, hi], leaving out the closing entries to 911. */
function netDebit(db, lo, hi, prefix) {
  const r = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN tk_no LIKE :p AND tk_co NOT LIKE '911%' THEN tien ELSE 0 END), 0) AS dr,
      COALESCE(SUM(CASE WHEN tk_co LIKE :p AND tk_no NOT LIKE '911%' THEN tien ELSE 0 END), 0) AS cr
    FROM so_cai WHERE ngay_ct BETWEEN :lo AND :hi`).get({ p: `${prefix}%`, lo, hi });
  return num(r.dr) - num(r.cr);
}

// ------------------------------------------------------------------ Phụ lục 03-1A/TNDN: business result of the year
export function phuLuc031A(db, nam, nhap = {}) {
  const lo = `${nam}-01-01`; const hi = `${nam}-12-31`;
  const kq = new Map(incomeStatement(db, { nam, tu: lo, den: hi }).rows.map(r => [r.ma_so, num(r.ky_nay)]));
  const g = c => r0(kq.get(c));
  const v = {};
  v[4] = g('01');
  v[5] = money(nhap.pl05);
  v[7] = Math.max(0, r0(netDebit(db, lo, hi, '5211')));
  v[8] = Math.max(0, r0(netDebit(db, lo, hi, '5213')));
  v[9] = Math.max(0, r0(netDebit(db, lo, hi, '5212')));
  v[6] = v[7] + v[8] + v[9];
  v[10] = g('21');
  v[11] = Math.min(money(nhap.pl11), v[10]);
  v[13] = g('11'); v[14] = g('24'); v[15] = g('25');
  v[12] = v[13] + v[14] + v[15];
  v[16] = g('22'); v[17] = g('23');
  v[18] = v[4] - v[6] + v[10] - v[12] - v[16];
  v[19] = g('31'); v[20] = g('32');
  v[21] = v[19] - v[20];
  v[22] = v[18] + v[21];
  const T = {
    4: 'Doanh thu bán hàng và cung cấp dịch vụ', 5: 'Doanh thu bán hàng hóa, dịch vụ xuất khẩu', 6: 'Các khoản giảm trừ doanh thu', 7: 'Chiết khấu thương mại',
    8: 'Giảm giá hàng bán', 9: 'Giá trị hàng bán bị trả lại', 10: 'Doanh thu hoạt động tài chính', 11: 'Trong đó: doanh thu từ lãi tiền gửi',
    12: 'Chi phí sản xuất kinh doanh hàng hóa, dịch vụ', 13: 'Giá vốn hàng bán', 14: 'Chi phí bán hàng', 15: 'Chi phí quản lý doanh nghiệp', 16: 'Chi phí tài chính',
    17: 'Trong đó: chi phí lãi tiền vay', 18: 'Lợi nhuận thuần từ hoạt động kinh doanh', 19: 'Thu nhập khác', 20: 'Chi phí khác', 21: 'Lợi nhuận khác',
    22: 'Tổng lợi nhuận kế toán trước thuế thu nhập doanh nghiệp',
  };
  const F = { 6: '[07]+[08]+[09]', 12: '[13]+[14]+[15]', 18: '[04]-[06]+[10]-[12]-[16]', 21: '[19]-[20]', 22: '[18]+[21]' };
  const SRC = {
    4: 'Báo cáo KQKD mã số 01', 5: 'Nhập tay (doanh thu xuất khẩu)', 7: 'Phát sinh Nợ TK 5211', 8: 'Phát sinh Nợ TK 5213', 9: 'Phát sinh Nợ TK 5212', 10: 'Báo cáo KQKD mã số 21',
    11: 'Nhập tay (lãi tiền gửi trong TK 515)', 13: 'Báo cáo KQKD mã số 11', 14: 'Báo cáo KQKD mã số 24', 15: 'Báo cáo KQKD mã số 25', 16: 'Báo cáo KQKD mã số 22',
    17: 'Báo cáo KQKD mã số 23', 19: 'Báo cáo KQKD mã số 31', 20: 'Báo cáo KQKD mã số 32',
  };
  const rows = Object.keys(T).map(k => ({ ma: `[${String(k).padStart(2, '0')}]`, so: Number(k), ten: T[k], gia_tri: v[k], cong_thuc: F[k] || '', nguon: SRC[k] || '' }));
  const warnings = [];
  if (v[22] !== g('50')) warnings.push(`[22] ${v[22].toLocaleString('vi-VN')} khác lợi nhuận trước thuế trên báo cáo KQKD (mã số 50) ${g('50').toLocaleString('vi-VN')}; kiểm tra các khoản chưa có trên mẫu (ví dụ lãi lỗ công ty liên doanh).`);
  if (v[6] !== g('02')) warnings.push(`Các khoản giảm trừ doanh thu theo TK 5211/5212/5213 (${v[6].toLocaleString('vi-VN')}) khác mã số 02 của báo cáo KQKD (${g('02').toLocaleString('vi-VN')}).`);
  return { rows, v, warnings };
}

// ------------------------------------------------------------------ suggestion for [B4] (chi phí không được trừ)
/**
 * Amounts in the year's books that are commonly not deductible, for the accountant to tick into [B4]:
 * - input VAT moved to expense because the invoice (≥ 5 million) was paid in cash (posted by the VAT offset step);
 * - the cost (before VAT) of those cash-paid invoices — Nghị định 320/2025 also asks for non-cash payment proof;
 * - salaries of 5 million or more paid in cash from 15/12/2025 (Nghị định 320/2025);
 * - "other expenses" on TK 811 (fines, late-payment penalties, …), to be checked item by item.
 * Rules taken from secondary sources: check them against the decrees before filing.
 */
export function goiYB4(db, nam) {
  const lo = `${nam}-01-01`; const hi = `${nam}-12-31`;
  const items = [];
  const vatMoved = r0(db.prepare(`SELECT COALESCE(SUM(s.tien),0) AS v FROM so_cai s JOIN ct c ON c.id = s.ct_id
    WHERE c.nguon LIKE 'VAT:%' AND s.nam = ? AND s.tk_co LIKE '133%' AND s.tk_no NOT LIKE '3331%'`).get(Number(nam)).v);
  if (vatMoved) items.push({ ma: 'vat_tien_mat', ten: 'Thuế GTGT không được khấu trừ đã tính vào chi phí (hóa đơn từ 5 triệu trả tiền mặt)', so_tien: vatMoved, chon: true });
  const cashInvoices = vatList(db, { nam, tu: lo, den: hi, loai: 'in' }).rows.filter(r => r.status === 'tien_mat' && /^(6|8|154|632)/.test(String(r.tk_cp || '')));
  const cashCost = r0(cashInvoices.reduce((s, r) => s + r.gia_tri, 0));
  if (cashCost) items.push({ ma: 'hd_tien_mat', ten: `Chi phí theo ${new Set(cashInvoices.map(r => r.so_hd)).size} hóa đơn từ 5 triệu đồng trả tiền mặt (giá chưa thuế)`, so_tien: cashCost, chon: true,
    ghi_chu: 'Nghị định 320/2025: khoản chi có hóa đơn từ 5 triệu đồng phải có chứng từ thanh toán không dùng tiền mặt mới được trừ.' });
  const salary = r0(db.prepare(`SELECT COALESCE(SUM(tien),0) AS v FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ? AND tk_no LIKE '334%' AND tk_co LIKE '111%' AND tien >= 5000000`)
    .get(Number(nam), lo > '2025-12-15' ? lo : '2025-12-15', hi).v);
  if (salary) items.push({ ma: 'luong_tien_mat', ten: 'Chi lương từ 5 triệu đồng trở lên bằng tiền mặt (từ 15/12/2025)', so_tien: salary, chon: true });
  const k811 = r0(netDebit(db, lo, hi, '811'));
  if (k811 > 0) items.push({ ma: 'tk811', ten: 'Chi phí khác (TK 811): tiền phạt vi phạm hành chính, phạt chậm nộp, chi không có hóa đơn hợp lệ…', so_tien: k811, chon: false,
    ghi_chu: 'Không phải mọi khoản 811 đều bị loại: xem sổ chi tiết TK 811 và chỉ giữ phần không được trừ.' });
  return items;
}

// ------------------------------------------------------------------ loss carry-forward (Phụ lục 03-2/TNDN)
/** Losses available at the start of year `nam` (carried at most 5 years, oldest used first). */
function availableLosses(db, nam, nhap, cache) {
  const manual = new Map();
  for (const x of Array.isArray(nhap.lo_dau_ky) ? nhap.lo_dau_ky : []) {
    const y = Number(x.nam);
    if (y >= nam - 5 && y < nam && money(x.so_lo) > 0) manual.set(y, { so_lo: money(x.so_lo), da_tru: money(x.da_tru) });
  }
  const out = [];
  const first = db.prepare('SELECT MIN(nam) AS y FROM ct').get().y ?? 9999;           // years before the first voucher have no result and no loss
  for (let y = nam - 5; y < nam; y++) {
    if (manual.has(y)) { out.push({ nam_lo: y, so_lo: manual.get(y).so_lo, da_tru: manual.get(y).da_tru }); continue; }
    if (y < first) continue;
    const ret = resultFor(db, y, cache);
    if (!(ret.lo_phat_sinh > 0)) continue;
    let used = 0;
    for (let y2 = y + 1; y2 < nam; y2++) used += sumList(resultFor(db, y2, cache).chuyen_lo, e => (e.nam_lo === y ? e.so_tien : 0));
    out.push({ nam_lo: y, so_lo: ret.lo_phat_sinh, da_tru: used });
  }
  return out;
}

/** Result of an earlier year: its saved return when there is one, otherwise computed with no manual adjustments. */
function resultFor(db, y, cache) {
  if (cache.has(y)) return cache.get(y);
  cache.set(y, { lo_phat_sinh: 0, chuyen_lo: [] });         // guards against cycles
  const saved = db.prepare("SELECT nhap FROM to_khai WHERE loai = 'TNDN' AND ky = ? ORDER BY so_lan DESC LIMIT 1").get(`Y${y}`);
  const res = tinhToKhaiTndn(db, { nam: y, nhap: saved ? JSON.parse(saved.nhap) : {} }, cache);
  cache.set(y, res);
  return res;
}

/** Revenue of year nam-1 (01 + 21 + 31 of the income statement) that decides the 15% / 17% / 20% rate: typed, else from the books. */
function doanhThuNamTruoc(db, nam, nhap) {
  if (nhap.doanh_thu_nam_truoc !== undefined && nhap.doanh_thu_nam_truoc !== '') return { value: money(nhap.doanh_thu_nam_truoc), nguon: 'nhap_tay' };
  if (!db.prepare('SELECT 1 FROM ct WHERE nam = ? LIMIT 1').get(nam - 1)) return { value: null, nguon: 'chua_co' };
  const kq = new Map(incomeStatement(db, { nam: nam - 1, tu: `${nam - 1}-01-01`, den: `${nam - 1}-12-31` }).rows.map(r => [r.ma_so, num(r.ky_nay)]));
  return { value: r0(num(kq.get('01')) + num(kq.get('21')) + num(kq.get('31'))), nguon: 'so_sach' };
}
const rateByRevenue = (nam, doanhThu) => {
  if (nam < 2025) return 20;
  if (doanhThu <= 3_000_000_000) return 15;
  if (doanhThu <= 50_000_000_000) return 17;
  return 20;
};

// ------------------------------------------------------------------ 03/TNDN
export function tinhToKhaiTndn(db, { nam, nhap = {} }, cache = new Map()) {
  nam = yearOf(nam);
  const pl = phuLuc031A(db, nam, nhap);
  const man = k => money(nhap[k]);
  const ct = {};
  ct.A1 = pl.v[22];
  ct.B2 = man('b2'); ct.B3 = man('b3'); ct.B4 = man('b4'); ct.B5 = man('b5'); ct.B6 = man('b6'); ct.B7 = man('b7');
  ct.B1 = ct.B2 + ct.B3 + ct.B4 + ct.B5 + ct.B6 + ct.B7;
  ct.B9 = man('b9'); ct.B10 = man('b10'); ct.B11 = man('b11'); ct.B12 = man('b12');
  ct.B8 = ct.B9 + ct.B10 + ct.B11 + ct.B12;
  ct.B13 = ct.A1 + ct.B1 - ct.B8;
  ct.B15 = 0;                                   // real-estate transfer is not supported
  ct.B14 = ct.B13 - ct.B15;
  ct.C1 = ct.B14;
  ct.C2 = man('c2');

  const incomeAfterExempt = ct.C1 - ct.C2;
  const available = availableLosses(db, nam, nhap, cache);
  const open = available.map(e => ({ ...e, con: Math.max(0, e.so_lo - e.da_tru) }));
  let toUse = Math.max(0, Math.min(incomeAfterExempt, open.reduce((s, e) => s + e.con, 0)));
  const chuyenLo = [];
  for (const e of open) { const take = Math.min(e.con, toUse); if (take > 0) chuyenLo.push({ nam_lo: e.nam_lo, so_tien: take }); toUse -= take; }
  ct.C3a = chuyenLo.reduce((s, e) => s + e.so_tien, 0);
  ct.C3b = 0;
  ct.C3 = ct.C3a + ct.C3b;
  ct.C4 = incomeAfterExempt - ct.C3;
  ct.C5 = Math.min(man('c5'), Math.max(0, ct.C4));
  ct.C6 = ct.C4 - ct.C5;
  const taxable = Math.max(0, ct.C6);
  ct.C8 = Math.min(man('c8'), taxable);
  ct.C8a = ct.C8 ? Math.min(100, num(nhap.c8a)) : 0;
  ct.C7 = taxable - ct.C8;
  ct.C9 = r0(ct.C7 * 0.2 + ct.C8 * ct.C8a / 100);
  const truoc = doanhThuNamTruoc(db, nam, nhap);          // the rate follows last year's revenue (Luật 67/2025), not this year's
  const doanhThu = truoc.value;
  const goiY = nam < 2025 || doanhThu == null ? 20 : rateByRevenue(nam, doanhThu);
  const rate = nhap.thue_suat === undefined || nhap.thue_suat === '' ? goiY : Math.min(20, Math.max(0, num(nhap.thue_suat)));
  ct.C11 = r0(ct.C7 * (20 - rate) / 100);       // tax saved by the lower rate (15% / 17% small-business rates)
  ct.C12 = man('c12'); ct.C13 = man('c13');
  ct.C10 = ct.C11 + ct.C12 + ct.C13;
  ct.C14 = man('c14'); ct.C15 = man('c15'); ct.C16 = man('c16');
  ct.C17 = Math.max(0, ct.C9 - ct.C10 - ct.C14 - ct.C15 - ct.C16);
  ct.D = 0;
  ct.E1 = ct.C17;
  ct.E5 = man('e5');
  ct.E = ct.E1 + ct.E5;
  ct.G1 = man('g1');
  const paid = nhap.g2 === undefined || nhap.g2 === '' ? paidInYear(db, nam) : man('g2');
  ct.G2 = paid;
  ct.G = ct.G1 + ct.G2;
  ct.H1 = ct.E1 + ct.E5 - ct.G2;
  ct.I1 = ct.E1 + ct.E5 - ct.G1 - ct.G2;
  ct.I = ct.E - ct.G;

  const lo = Math.max(0, -incomeAfterExempt);
  const warnings = [...pl.warnings];
  if (nhap.g2 === undefined || nhap.g2 === '') {
    const edge = (a, b) => r0(db.prepare(`SELECT COALESCE(SUM(tien), 0) AS v FROM so_cai WHERE ngay_ct BETWEEN ? AND ?
      AND tk_no LIKE '3334%' AND tk_co NOT LIKE '821%' AND tk_co NOT LIKE '911%' AND tk_co NOT LIKE '3334%'`).get(a, b).v);
    const next = edge(`${nam + 1}-01-01`, `${nam + 1}-01-30`); const early = edge(`${nam}-01-01`, `${nam}-01-30`);
    if (next) warnings.push(`Có ${next.toLocaleString('vi-VN')} đồng nộp thuế TNDN trong 01/${nam + 1}: nếu là tạm nộp quý 4/${nam} thì nhập tay vào [G2] (tự động chỉ tính khoản nộp trong năm ${nam}).`);
    if (early) warnings.push(`Có ${early.toLocaleString('vi-VN')} đồng nộp thuế TNDN trong 01/${nam}: nếu là tạm nộp quý 4/${nam - 1} thì nhập tay [G2] đã trừ khoản đó.`);
  }
  if (ct.C1 < 0) warnings.push(`Năm ${nam} lỗ ${(-ct.C1).toLocaleString('vi-VN')}: thuế phải nộp bằng 0; khoản lỗ được chuyển sang các năm sau (tối đa 5 năm) khi bạn lưu tờ khai này.`);
  if (!ct.B4 && pl.v[14] + pl.v[15] + pl.v[16] + pl.v[20] > 0) warnings.push('[B4] chi phí không được trừ đang bằng 0: hãy rà soát chi phí không có hóa đơn hợp lệ, tiền phạt, chi vượt định mức, trích lập dự phòng sai quy định... trước khi nộp.');
  if (nam >= 2025 && doanhThu == null) warnings.push(`Chưa có sổ năm ${nam - 1} để biết doanh thu năm trước: tạm áp thuế suất 20%. Nếu doanh thu năm ${nam - 1} đến 50 tỷ đồng, nhập "Doanh thu năm trước" để áp 15%/17%.`);
  if (nam >= 2025 && rate !== goiY) warnings.push(`Thuế suất bạn nhập ${rate}% khác gợi ý ${goiY}% theo doanh thu năm ${nam - 1}${doanhThu == null ? '' : ` ${doanhThu.toLocaleString('vi-VN')}`}.`);
  if (nam >= 2025) warnings.push(`Thuế suất áp dụng ${rate}% (gợi ý theo Luật 67/2025/QH15 căn cứ doanh thu năm ${nam - 1}${doanhThu == null ? ' chưa biết' : ` = ${doanhThu.toLocaleString('vi-VN')}`}: tới 3 tỷ đồng 15%, trên 3 đến 50 tỷ đồng 17%, còn lại 20%). Kiểm tra điều kiện áp dụng và cách xác định doanh thu trước khi nộp; phần chênh lệch với 20% nằm ở [C11].`);
  if (nam >= 2025 && ct.C11 === 0 && rate < 20) warnings.push('Thu nhập tính thuế bằng 0 nên không có chênh lệch thuế suất ở [C11].');
  const dau = available.map(e => ({ ...e, chuyen_ky_nay: chuyenLo.find(c => c.nam_lo === e.nam_lo)?.so_tien || 0 }))
    .map(e => ({ nam_lo: e.nam_lo, so_lo: e.so_lo, da_chuyen_truoc: e.da_tru, chuyen_ky_nay: e.chuyen_ky_nay, con_lai: e.so_lo - e.da_tru - e.chuyen_ky_nay, het_han: nam - e.nam_lo >= 5 }));
  const NAMES = {
    A1: 'Tổng lợi nhuận kế toán trước thuế thu nhập doanh nghiệp', B1: 'Điều chỉnh tăng tổng lợi nhuận trước thuế thu nhập doanh nghiệp', B2: 'Các khoản điều chỉnh tăng doanh thu',
    B3: 'Chi phí của phần doanh thu điều chỉnh giảm', B4: 'Các khoản chi không được trừ khi xác định thu nhập chịu thuế', B5: 'Thuế thu nhập đã nộp cho phần thu nhập nhận được ở nước ngoài',
    B6: 'Điều chỉnh tăng lợi nhuận do xác định giá thị trường với giao dịch liên kết', B7: 'Các khoản điều chỉnh làm tăng lợi nhuận trước thuế khác',
    B8: 'Điều chỉnh giảm tổng lợi nhuận trước thuế thu nhập doanh nghiệp', B9: 'Giảm trừ các khoản doanh thu đã tính thuế năm trước', B10: 'Chi phí của phần doanh thu điều chỉnh tăng',
    B11: 'Chi phí lãi vay không được trừ kỳ trước chuyển sang', B12: 'Các khoản điều chỉnh làm giảm lợi nhuận trước thuế khác', B13: 'Tổng thu nhập chịu thuế',
    B14: 'Thu nhập chịu thuế từ hoạt động sản xuất kinh doanh', B15: 'Thu nhập chịu thuế từ hoạt động chuyển nhượng bất động sản', C1: 'Thu nhập chịu thuế', C2: 'Thu nhập miễn thuế',
    C3: 'Chuyển lỗ và bù trừ lãi, lỗ', C3a: 'Lỗ từ hoạt động sản xuất kinh doanh được chuyển trong kỳ', C3b: 'Lỗ từ chuyển nhượng bất động sản được bù trừ với lãi của hoạt động sản xuất kinh doanh',
    C4: 'Thu nhập tính thuế', C5: 'Trích lập quỹ khoa học công nghệ (nếu có)', C6: 'Thu nhập tính thuế sau khi đã trích lập quỹ khoa học công nghệ', C7: 'Thu nhập tính thuế ở mức thuế suất 20%',
    C8: 'Thu nhập tính thuế ở mức thuế suất không ưu đãi khác', C8a: 'Thuế suất không ưu đãi khác (%)', C9: 'Thuế thu nhập doanh nghiệp từ hoạt động sản xuất kinh doanh tính theo thuế suất không ưu đãi',
    C10: 'Thuế thu nhập doanh nghiệp được ưu đãi', C11: 'Thuế thu nhập doanh nghiệp chênh lệch do áp dụng mức thuế suất ưu đãi', C12: 'Thuế thu nhập doanh nghiệp được miễn trong kỳ',
    C13: 'Thuế thu nhập doanh nghiệp được giảm trong kỳ', C14: 'Thuế thu nhập doanh nghiệp được miễn, giảm theo Hiệp định', C15: 'Thuế thu nhập doanh nghiệp được miễn, giảm theo từng thời kỳ',
    C16: 'Thuế thu nhập doanh nghiệp đã nộp ở nước ngoài được trừ trong kỳ tính thuế', C17: 'Thuế thu nhập doanh nghiệp của hoạt động sản xuất kinh doanh',
    E: 'Số thuế thu nhập doanh nghiệp phải nộp quyết toán trong kỳ', E1: 'Thuế thu nhập doanh nghiệp của hoạt động sản xuất kinh doanh', E5: 'Thuế thu nhập doanh nghiệp phải nộp khác (nếu có)',
    G: 'Số thuế thu nhập doanh nghiệp đã tạm nộp', G1: 'Thuế nộp thừa kỳ trước chuyển sang', G2: 'Thuế đã tạm nộp trong năm của hoạt động sản xuất kinh doanh',
    H1: 'Chênh lệch giữa số thuế phải nộp và đã tạm nộp của hoạt động sản xuất kinh doanh', I: 'Số thuế thu nhập doanh nghiệp còn phải nộp (âm = nộp thừa)', I1: 'Số thuế còn phải nộp của hoạt động sản xuất kinh doanh',
  };
  const FORM = { B1: 'B2+B3+B4+B5+B6+B7', B8: 'B9+B10+B11+B12', B13: 'A1+B1-B8', B14: 'B13-B15', C1: 'B14', C3: 'C3a+C3b', C4: 'C1-C2-C3a-C3b', C6: 'C4-C5', C9: 'C7×20% + C8×C8a', C10: 'C11+C12+C13',
    C11: 'C7×(20%-thuế suất áp dụng)', C17: 'C9-C10-C14-C15-C16', E: 'E1+E5', G: 'G1+G2', H1: 'E1+E5-G2', I: 'E-G', I1: 'E1+E5-G1-G2' };
  const bang = Object.keys(NAMES).map(k => ({ ma: '[' + k + ']', ten: NAMES[k], gia_tri: ct[k] ?? 0, cong_thuc: FORM[k] || '' }));
  return {
    loai: 'TNDN', nam, ky_code: `Y${nam}`, chi_tieu: ct, goi_y_b4: goiYB4(db, nam), bang, phu_luc_03_1a: pl.rows, bang_03_2: dau, chuyen_lo: chuyenLo, lo_phat_sinh: lo,
    thue_suat: { ap_dung: rate, goi_y: goiY, doanh_thu: doanhThu, doanh_thu_nam: nam - 1, nguon: truoc.nguon }, nhap: { ...nhap }, canh_bao: warnings,
  };
}

/** Provisional payments of the year: debits of 3334 against cash/bank from 1 January to 30 January of the next year. */
function paidInYear(db, nam) {
  const r = db.prepare(`SELECT COALESCE(SUM(tien), 0) AS v FROM so_cai WHERE ngay_ct BETWEEN ? AND ?
      AND tk_no LIKE '3334%' AND tk_co NOT LIKE '821%' AND tk_co NOT LIKE '911%' AND tk_co NOT LIKE '3334%'`).get(`${nam}-01-01`, `${nam}-12-31`);
  return r0(r.v);
}

// ------------------------------------------------------------------ 05/QTT-TNCN + 05-1/BK-QTT-TNCN
export function tinhToKhaiQttTncn(db, { nam, nhap = {} }) {
  nam = yearOf(nam);
  const p = payrollParams(db, nam, 12);
  const annual = p.bracket.map(([up, rate]) => [up == null ? null : up * 12, rate]);
  const dvcs = db.prepare('SELECT * FROM dvcs LIMIT 1').get() || {};
  const emps = db.prepare(`SELECT l.ma_nv, n.ten_nv, n.ma_so_thue, n.so_cmnd, n.so_phu_thuoc, COUNT(*) AS so_thang, SUM(l.tong_thu_nhap) AS thu_nhap,
      SUM(l.bhxh + l.bhyt + l.bhtn) AS bao_hiem, SUM(l.giam_tru) AS giam_tru, SUM(l.thue_tncn) AS thue FROM luong l JOIN nv n ON n.ma_nv = l.ma_nv
      WHERE l.nam = ? GROUP BY l.ma_nv ORDER BY l.ma_nv`).all(nam);
  const warnings = [];
  const rows = emps.map((e, i) => {
    const uyQuyen = nhap.uy_quyen && e.ma_nv in nhap.uy_quyen ? !!nhap.uy_quyen[e.ma_nv] : e.so_thang >= 12;
    const tuThien = money(nhap.tu_thien?.[e.ma_nv]);
    const capHuuTri = 1_000_000 * e.so_thang;
    const huuTri = Math.min(money(nhap.quy_huu_tri?.[e.ma_nv]), capHuuTri);
    // an employee who authorises the unit to settle (only income here) gets the personal deduction for the whole year,
    // also for the months with no payroll; dependants stay counted per month as registered
    let giamTruThem = 0;
    if (uyQuyen && e.so_thang < 12) {
      const had = new Set(db.prepare('SELECT thang FROM luong WHERE nam = ? AND ma_nv = ?').all(nam, e.ma_nv).map(r => r.thang));
      for (let m = 1; m <= 12; m++) if (!had.has(m)) giamTruThem += payrollParams(db, nam, m).giamTruBanThan;
    }
    const thuNhap = r0(e.thu_nhap); const baoHiem = r0(e.bao_hiem); const giamTru = r0(e.giam_tru) + r0(giamTruThem); const thue = r0(e.thue);
    const tntt = Math.max(0, thuNhap - giamTru - tuThien - baoHiem - huuTri);          // [21] = [12] - [14] - [15] - [17] - [18] - [19] - [20]
    const phaiNop = progressiveTax(tntt, annual);
    const row = {
      stt: i + 1, ma_nv: e.ma_nv, ho_ten: e.ten_nv, mst: e.ma_so_thue || '', cmnd: e.so_cmnd || '', uy_quyen: uyQuyen, so_thang: e.so_thang,
      c12: thuNhap, c13: 0, c14: 0, c15: 0, c16: e.so_phu_thuoc || 0, c17: giamTru, c18: tuThien, c19: baoHiem, c20: huuTri, c21: tntt, c22: thue, c23: 0,
      c24: uyQuyen ? phaiNop : 0, c25: uyQuyen ? Math.max(0, thue - phaiNop) : 0, c26: uyQuyen ? Math.max(0, phaiNop - thue) : 0, c27: false, tinh_thue_ca_nhan: phaiNop,
    };
    row.c27 = uyQuyen && row.c26 > 0 && row.c26 <= 50_000;
    if (!e.ma_so_thue) warnings.push(`${e.ma_nv} ${e.ten_nv}: chưa có mã số thuế (hoặc số CMND/CCCD); cần bổ sung trên bảng kê 05-1.`);
    if (!uyQuyen) warnings.push(`${e.ma_nv} ${e.ten_nv}: không ủy quyền quyết toán, cá nhân tự quyết toán (số thuế phải nộp / nộp thừa ở bảng kê là 0).`);
    if (e.so_thang < 12 && uyQuyen) warnings.push(`${e.ma_nv} ${e.ten_nv}: chỉ ${e.so_thang} tháng trong năm nhưng đang đánh dấu ủy quyền quyết toán; chỉ nên ủy quyền khi cá nhân chỉ có thu nhập tại đơn vị. Giảm trừ bản thân đã tính đủ 12 tháng.`);
    return row;
  });
  const S = f => rows.reduce((s, r) => s + f(r), 0);
  const auth = rows.filter(r => r.uy_quyen);
  const withheld = rows.filter(r => r.c22 > 0);
  const ct = {};
  ct.c16 = rows.length; ct.c17 = rows.length;
  ct.c19 = withheld.length; ct.c20 = 0; ct.c18 = ct.c19 + ct.c20;
  ct.c21 = 0;
  ct.c22 = rows.filter(r => r.c17 > 0).length;
  ct.c24 = S(r => r.c12); ct.c25 = 0; ct.c23 = ct.c24 + ct.c25;
  ct.c26 = 0; ct.c27 = 0;
  ct.c29 = withheld.reduce((s, r) => s + r.c12, 0); ct.c30 = 0; ct.c28 = ct.c29 + ct.c30;
  ct.c32 = S(r => r.c22); ct.c33 = 0; ct.c31 = ct.c32 + ct.c33; ct.c34 = 0;
  ct.c35 = auth.length;
  ct.c36 = auth.reduce((s, r) => s + r.c22, 0);
  ct.c37 = 0;
  ct.c38 = auth.reduce((s, r) => s + r.c24, 0);
  ct.c39 = auth.filter(r => r.c27).reduce((s, r) => s + r.c26, 0);
  const net = ct.c38 - ct.c36 - ct.c39;
  ct.c40 = Math.max(0, net);
  ct.c41 = Math.max(0, -net);
  const T = {
    16: 'Tổng số người lao động', 17: 'Trong đó: cá nhân cư trú có hợp đồng lao động', 18: 'Tổng số cá nhân đã khấu trừ thuế', 19: 'Cá nhân cư trú', 20: 'Cá nhân không cư trú',
    21: 'Tổng số cá nhân thuộc diện được miễn, giảm thuế theo Hiệp định', 22: 'Tổng số cá nhân giảm trừ gia cảnh', 23: 'Tổng thu nhập chịu thuế trả cho cá nhân', 24: 'Cá nhân cư trú',
    25: 'Cá nhân không cư trú', 26: 'Trong đó: tổng thu nhập chịu thuế từ phí bảo hiểm của doanh nghiệp bảo hiểm nước ngoài', 27: 'Trong đó: tổng thu nhập chịu thuế được miễn theo hợp đồng dầu khí',
    28: 'Tổng thu nhập chịu thuế trả cho cá nhân thuộc diện phải khấu trừ thuế', 29: 'Cá nhân cư trú', 30: 'Cá nhân không cư trú', 31: 'Tổng số thuế thu nhập cá nhân đã khấu trừ',
    32: 'Cá nhân cư trú', 33: 'Cá nhân không cư trú', 34: 'Trong đó: thuế đã khấu trừ trên phí bảo hiểm của doanh nghiệp bảo hiểm nước ngoài',
    35: 'Tổng số cá nhân ủy quyền cho tổ chức trả thu nhập quyết toán thay', 36: 'Tổng số thuế thu nhập cá nhân đã khấu trừ (của cá nhân ủy quyền)',
    37: 'Trong đó: số thuế đã khấu trừ tại tổ chức trước khi điều chuyển', 38: 'Tổng số thuế thu nhập cá nhân phải nộp',
    39: 'Tổng số thuế được miễn do số thuế còn phải nộp sau ủy quyền quyết toán từ 50.000 đồng trở xuống', 40: 'Tổng số thuế thu nhập cá nhân còn phải nộp', 41: 'Tổng số thuế thu nhập cá nhân đã nộp thừa',
  };
  const F = { 18: '[19]+[20]', 23: '[24]+[25]', 28: '[29]+[30]', 31: '[32]+[33]', 40: '[38]-[36]-[39] (nếu dương)', 41: '[38]-[36]-[39] (nếu âm, lấy số dương)' };
  const chiTieu = Object.keys(T).map(k => ({ ma: `[${k}]`, so: Number(k), ten: T[k], gia_tri: ct[`c${k}`] ?? 0, cong_thuc: F[k] || '' }));
  if (!rows.length) warnings.push(`Năm ${nam} chưa có bảng lương nào: hãy tính lương các tháng (Nhân sự - Lương) trước khi quyết toán.`);
  return {
    loai: 'QTT_TNCN', nam, ky_code: `Y${nam}`, don_vi: { ten: dvcs.ten_dvcs || '', mst: dvcs.ma_thue || '', dia_chi: dvcs.dia_chi || '' },
    chi_tieu: chiTieu, ct, bang_ke_05_1: rows, nhap: { ...nhap }, canh_bao: warnings,
    quy_tac: { giam_tru_ban_than: p.giamTruBanThan, giam_tru_phu_thuoc: p.giamTruPhuThuoc, bieu_thue_nam: annual },
  };
}

// ------------------------------------------------------------------ Excel export (values to copy into HTKK)
export async function xuatExcelQuyetToan(db, k, { nam }) {
  const d = getQuyetToan(db, k, { nam });
  const wb = new ExcelJS.Workbook();
  const sheet = (name, columns, rows) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = columns.map(([header, key, width]) => ({ header, key, width }));
    rows.forEach(r => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.eachRow((row, i) => { if (i > 1) row.eachCell(c => { if (typeof c.value === 'number') c.numFmt = '#,##0'; }); });
    return ws;
  };
  if (k === 'tndn') {
    sheet('Tờ khai 03-TNDN', [['Mã chỉ tiêu', 'ma', 12], ['Chỉ tiêu', 'ten', 80], ['Giá trị', 'gia_tri', 20], ['Công thức', 'cong_thuc', 30]], d.bang);
    sheet('Phụ lục 03-1A', [['Mã chỉ tiêu', 'ma', 12], ['Chỉ tiêu', 'ten', 60], ['Giá trị', 'gia_tri', 20], ['Công thức', 'cong_thuc', 22], ['Nguồn số liệu', 'nguon', 40]], d.phu_luc_03_1a);
    sheet('Phụ lục 03-2 chuyển lỗ', [['Năm phát sinh lỗ', 'nam_lo', 16], ['Số lỗ', 'so_lo', 18], ['Đã chuyển các năm trước', 'da_chuyen_truoc', 24], ['Chuyển kỳ này', 'chuyen_ky_nay', 18], ['Còn được chuyển', 'con_lai', 18]], d.bang_03_2);
  } else {
    sheet('Tờ khai 05-QTT-TNCN', [['Mã chỉ tiêu', 'ma', 12], ['Chỉ tiêu', 'ten', 90], ['Giá trị', 'gia_tri', 20], ['Công thức', 'cong_thuc', 30]], d.chi_tieu);
    const cols = [['STT', 'stt', 6], ['Mã NV', 'ma_nv', 10], ['Họ và tên [07]', 'ho_ten', 28], ['MST [08]', 'mst', 14], ['CMND/CCCD [09]', 'cmnd', 16], ['Ủy quyền [10]', 'uy_quyen_text', 12],
      ['Tổng TNCT [12]', 'c12', 16], ['Số NPT [16]', 'c16', 10], ['Giảm trừ gia cảnh [17]', 'c17', 18], ['Từ thiện [18]', 'c18', 14], ['Bảo hiểm [19]', 'c19', 16], ['Quỹ hưu trí [20]', 'c20', 14],
      ['Thu nhập tính thuế [21]', 'c21', 20], ['Thuế đã khấu trừ [22]', 'c22', 18], ['Thuế phải nộp [24]', 'c24', 18], ['Nộp thừa [25]', 'c25', 14], ['Còn phải nộp [26]', 'c26', 16]];
    sheet('Phụ lục 05-1', cols, d.bang_ke_05_1.map(r => ({ ...r, uy_quyen_text: r.uy_quyen ? 'x' : '' })));
  }
  if (d.canh_bao.length) sheet('Cảnh báo', [['Nội dung', 'text', 140]], d.canh_bao.map(text => ({ text })));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** HTKK XML of the (saved or computed) return. Unverified against HTKK, see htkk-xml.js. */
export function xuatXmlQuyetToan(db, k, { nam, so_lan = 0, extra = {} }) {
  const d = getQuyetToan(db, k, { nam, so_lan });
  const company = db.prepare('SELECT * FROM dvcs LIMIT 1').get() || {};
  return k === 'tndn' ? toHtkkXmlTndn(d, company, extra) : toHtkkXmlTncn(d, company, extra);
}

// ------------------------------------------------------------------ persistence (to_khai table)
const KINDS = {
  tndn: { loai: 'TNDN', calc: (db, a) => tinhToKhaiTndn(db, a), json: r => r.chi_tieu },
  tncn: { loai: 'QTT_TNCN', calc: (db, a) => tinhToKhaiQttTncn(db, a), json: r => ({ ct: r.ct }) },
};
const kind = k => KINDS[k] || (() => { throw new HttpError(404, 'Loại tờ khai không tồn tại'); })();

export function tinhQuyetToan(db, k, { nam, nhap = {} }) { return kind(k).calc(db, { nam, nhap }); }

export function luuQuyetToan(db, k, { nam, nhap = {}, so_lan = 0, trang_thai = 'nhap' }) {
  const spec = kind(k);
  if (!['nhap', 'da_ke_khai'].includes(trang_thai)) throw new HttpError(400, 'Trạng thái không hợp lệ');
  const data = spec.calc(db, { nam, nhap });
  db.prepare(`INSERT INTO to_khai (loai, ky, so_lan, nhap, ket_qua, trang_thai) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (loai, ky, so_lan) DO UPDATE SET nhap = excluded.nhap, ket_qua = excluded.ket_qua, trang_thai = excluded.trang_thai, updated_at = datetime('now')`)
    .run(spec.loai, data.ky_code, Number(so_lan), JSON.stringify(nhap), JSON.stringify(spec.json(data)), trang_thai);
  return { ...data, so_lan: Number(so_lan), trang_thai, da_luu: true };
}

export function getQuyetToan(db, k, { nam, so_lan = 0 }) {
  const spec = kind(k);
  yearOf(nam);
  const saved = db.prepare('SELECT * FROM to_khai WHERE loai = ? AND ky = ? AND so_lan = ?').get(spec.loai, `Y${nam}`, Number(so_lan));
  const data = spec.calc(db, { nam, nhap: saved ? JSON.parse(saved.nhap) : {} });
  return { ...data, so_lan: Number(so_lan), trang_thai: saved?.trang_thai || 'chua_luu', da_luu: !!saved, cap_nhat: saved?.updated_at || null };
}
