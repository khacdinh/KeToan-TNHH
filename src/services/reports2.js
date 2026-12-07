// More statutory reports: general journal, cash-flow statement B03 (direct + indirect) and provisional corporate income tax.
import { HttpError } from './vouchers.js';
import { incomeStatement } from './reports.js';

const num = n => Number(n) || 0;
const pad = n => String(n).padStart(2, '0');

function checkRange(nam, tu, den) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm làm việc không hợp lệ');
  const lo = tu || `${nam}-01-01`;
  const hi = den || `${nam}-12-31`;
  for (const d of [lo, hi]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  if (lo > hi) throw new HttpError(400, 'Từ ngày phải nhỏ hơn hoặc bằng đến ngày');
  return [lo, hi];
}
const dayBefore = d => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

// ------------------------------------------------------------------ Sổ nhật ký chung
export function generalJournal(db, { nam, tu, den }) {
  const [lo, hi] = checkRange(nam, tu, den);
  const rows = db.prepare(`SELECT s.ngay_ct, s.ma_ct, s.so_ct, s.ct_id, s.dien_giai, s.tk_no, s.tk_co, s.tien FROM so_cai s
      WHERE s.nam = ? AND s.ngay_ct BETWEEN ? AND ? ORDER BY s.ngay_ct, s.ct_id, s.stt, s.id`).all(Number(nam), lo, hi)
    .map(r => ({ ...r, tien: num(r.tien) }));
  return { tu: lo, den: hi, rows, tong: rows.reduce((s, r) => s + r.tien, 0) };
}

// ------------------------------------------------------------------ cash flow
const CASH = ['111', '112', '113'];
const isCash = tk => CASH.some(c => tk.startsWith(c));
const starts = (tk, list) => list.some(p => tk.startsWith(p));

/** Which cash-flow line a cash movement belongs to, from the counter account. */
function classify(inflow, counter) {
  if (counter.startsWith('413')) return '61';
  if (inflow) {
    if (starts(counter, ['131', '511', '3331', '3387', '521'])) return '01';
    if (counter.startsWith('515')) return '27';
    if (starts(counter, ['411', '419'])) return '31';
    if (starts(counter, ['341', '343'])) return '33';
    if (starts(counter, ['221', '222', '228'])) return '26';
    if (starts(counter, ['121', '128'])) return '24';
    if (starts(counter, ['211', '212', '213', '217', '241'])) return '22';
    return '06';
  }
  if (starts(counter, ['331', '133', '151', '152', '153', '154', '155', '156', '157', '158', '611', '621', '623', '627', '632', '641', '642'])) return '02';
  if (counter.startsWith('334')) return '03';
  if (counter.startsWith('635')) return '04';
  if (starts(counter, ['3334', '821'])) return '05';
  if (starts(counter, ['211', '212', '213', '217', '241'])) return '21';
  if (starts(counter, ['121', '128'])) return '23';
  if (starts(counter, ['221', '222', '228'])) return '25';
  if (starts(counter, ['411', '419'])) return '32';
  if (counter.startsWith('3412')) return '35';
  if (starts(counter, ['341', '343'])) return '34';
  if (counter.startsWith('421')) return '36';
  return '07';
}

const NAMES = {
  '01': 'Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác', '02': 'Tiền chi trả cho người cung cấp hàng hóa và dịch vụ', '03': 'Tiền chi trả cho người lao động',
  '04': 'Tiền lãi vay đã trả', '05': 'Thuế thu nhập doanh nghiệp đã nộp', '06': 'Tiền thu khác từ hoạt động kinh doanh', '07': 'Tiền chi khác cho hoạt động kinh doanh',
  '20': 'Lưu chuyển tiền thuần từ hoạt động kinh doanh',
  '21': 'Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác', '22': 'Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác',
  '23': 'Tiền chi cho vay, mua các công cụ nợ của đơn vị khác', '24': 'Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác',
  '25': 'Tiền chi đầu tư góp vốn vào đơn vị khác', '26': 'Tiền thu hồi đầu tư góp vốn vào đơn vị khác', '27': 'Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia',
  '30': 'Lưu chuyển tiền thuần từ hoạt động đầu tư',
  '31': 'Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu', '32': 'Tiền chi trả vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành',
  '33': 'Tiền thu từ đi vay', '34': 'Tiền trả nợ gốc vay', '35': 'Tiền trả nợ gốc thuê tài chính', '36': 'Cổ tức, lợi nhuận đã trả cho chủ sở hữu',
  '40': 'Lưu chuyển tiền thuần từ hoạt động tài chính',
  '50': 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)', '60': 'Tiền và tương đương tiền đầu kỳ', '61': 'Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ',
  '70': 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)',
};
const INDIRECT_NAMES = {
  '01': 'Lợi nhuận trước thuế', '02': 'Khấu hao TSCĐ và BĐSĐT', '03': 'Các khoản dự phòng', '04': 'Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ',
  '05': 'Lãi, lỗ từ hoạt động đầu tư', '06': 'Chi phí lãi vay', '08': 'Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động',
  '09': 'Tăng, giảm các khoản phải thu', '10': 'Tăng, giảm hàng tồn kho', '11': 'Tăng, giảm các khoản phải trả (không kể lãi vay phải trả, thuế TNDN phải nộp)', '12': 'Tăng, giảm chi phí trả trước',
  '14': 'Tiền lãi vay đã trả', '15': 'Thuế thu nhập doanh nghiệp đã nộp', '16': 'Tiền thu khác từ hoạt động kinh doanh', '17': 'Tiền chi khác cho hoạt động kinh doanh',
  '20': 'Lưu chuyển tiền thuần từ hoạt động kinh doanh',
};

/** Debit-minus-credit balance of accounts (by prefix) at the end of a date (inclusive), from opening balances + postings of the year. */
function netAt(db, nam, prefixes, date) {
  const likes = prefixes.map(() => 'tk LIKE ?').join(' OR ');
  const args = prefixes.map(p => `${p}%`);
  const open = db.prepare(`SELECT COALESCE(SUM(du_no),0) - COALESCE(SUM(du_co),0) AS v FROM du_dau_tk WHERE nam = ? AND (${likes})`).get(Number(nam), ...args);
  if (date < `${nam}-01-01`) return num(open.v);
  const mv = db.prepare(`SELECT COALESCE(SUM(dr),0) - COALESCE(SUM(cr),0) AS v FROM (
      SELECT tk_no AS tk, tien AS dr, 0 AS cr FROM so_cai WHERE nam = ? AND ngay_ct <= ? UNION ALL SELECT tk_co AS tk, 0, tien FROM so_cai WHERE nam = ? AND ngay_ct <= ?
    ) WHERE ${likes}`).get(Number(nam), date, Number(nam), date, ...args);
  return num(open.v) + num(mv.v);
}
const flow = (db, nam, prefixes, lo, hi) => {      // credit-minus-debit movement in range
  const likes = prefixes.map(() => 'tk LIKE ?').join(' OR ');
  const args = prefixes.map(p => `${p}%`);
  return num(db.prepare(`SELECT COALESCE(SUM(cr),0) - COALESCE(SUM(dr),0) AS v FROM (
      SELECT tk_no AS tk, tien AS dr, 0 AS cr FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ? UNION ALL SELECT tk_co AS tk, 0, tien FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?
    ) WHERE ${likes}`).get(Number(nam), lo, hi, Number(nam), lo, hi, ...args).v);
};

export function cashFlow(db, { nam, tu, den, phuong_phap = 'truc_tiep' }) {
  const [lo, hi] = checkRange(nam, tu, den);
  if (!['truc_tiep', 'gian_tiep'].includes(phuong_phap)) throw new HttpError(400, 'Phương pháp chỉ nhận truc_tiep hoặc gian_tiep');
  const v = {};
  const bump = (code, amount) => { v[code] = (v[code] || 0) + amount; };
  const rows = db.prepare('SELECT tk_no, tk_co, tien FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ?').all(Number(nam), lo, hi);
  for (const r of rows) {
    const dr = isCash(r.tk_no);
    const cr = isCash(r.tk_co);
    if (dr === cr) continue;                                  // not a cash movement, or a transfer between cash accounts
    bump(classify(dr, dr ? r.tk_co : r.tk_no), dr ? num(r.tien) : -num(r.tien));
  }
  const open = netAt(db, nam, CASH, dayBefore(lo));
  const close = netAt(db, nam, CASH, hi);

  const S = codes => codes.reduce((s, c) => s + (v[c] || 0), 0);
  let lines;
  if (phuong_phap === 'truc_tiep') {
    v['20'] = S(['01', '02', '03', '04', '05', '06', '07']);
    lines = ['01', '02', '03', '04', '05', '06', '07', '20'];
  } else {
    // indirect: start from profit before tax and adjust for non-cash items and working-capital movements
    const pbt = incomeStatement(db, { nam, tu: lo, den: hi }).rows.find(r => r.ma_so === '50')?.ky_nay || 0;
    v['01'] = pbt;
    v['02'] = flow(db, nam, ['214'], lo, hi);
    v['03'] = flow(db, nam, ['229', '352'], lo, hi);
    v['04'] = -flow(db, nam, ['413'], lo, hi);                // unrealised FX loss is added back, gain deducted
    v['05'] = -flow(db, nam, ['515'], lo, hi);
    v['06'] = -flow(db, nam, ['6354'], lo, hi);
    v['08'] = S(['01', '02', '03', '04', '05', '06']);
    const delta = prefixes => netAt(db, nam, prefixes, hi) - netAt(db, nam, prefixes, dayBefore(lo));
    v['09'] = -delta(['131', '136', '138', '141', '133', '244']);
    v['10'] = -delta(['151', '152', '153', '154', '155', '156', '157', '158']);
    v['11'] = -delta(['331', '333', '334', '335', '336', '337', '338']) + delta(['3334']);
    v['12'] = -delta(['242']);
    lines = null;
  }
  if (phuong_phap === 'gian_tiep') {
    const dir = {};
    for (const r of rows) {
      const dr = isCash(r.tk_no); const cr = isCash(r.tk_co);
      if (dr === cr) continue;
      const code = classify(dr, dr ? r.tk_co : r.tk_no);
      dir[code] = (dir[code] || 0) + (dr ? num(r.tien) : -num(r.tien));
    }
    v['14'] = dir['04'] || 0;
    v['15'] = dir['05'] || 0;
    v['16'] = dir['06'] || 0;
    v['17'] = dir['07'] || 0;
    v['20'] = S(['08', '09', '10', '11', '12', '14', '15', '16', '17']);
    for (const c of ['21', '22', '23', '24', '25', '26', '27', '31', '32', '33', '34', '35', '36', '61']) v[c] = dir[c] || 0;
    lines = ['01', '02', '03', '04', '05', '06', '08', '09', '10', '11', '12', '14', '15', '16', '17', '20'];
  }
  v['30'] = S(['21', '22', '23', '24', '25', '26', '27']);
  v['40'] = S(['31', '32', '33', '34', '35', '36']);
  v['50'] = v['20'] + v['30'] + v['40'];
  v['60'] = open;
  v['70'] = v['50'] + v['60'] + (v['61'] || 0);
  const names = phuong_phap === 'truc_tiep' ? NAMES : { ...NAMES, ...INDIRECT_NAMES };
  const section = [
    ['I. Lưu chuyển tiền từ hoạt động kinh doanh', null, true],
    ...lines.map(c => [names[c], c, ['20'].includes(c)]),
    ['II. Lưu chuyển tiền từ hoạt động đầu tư', null, true],
    ...['21', '22', '23', '24', '25', '26', '27', '30'].map(c => [NAMES[c], c, c === '30']),
    ['III. Lưu chuyển tiền từ hoạt động tài chính', null, true],
    ...['31', '32', '33', '34', '35', '36', '40'].map(c => [NAMES[c], c, c === '40']),
    ...['50', '60', '61', '70'].map(c => [NAMES[c], c, c === '50' || c === '70']),
  ];
  const resultRows = section.map(([chi_tieu, ma_so, bold]) => ({ chi_tieu, ma_so: ma_so || '', bold, gia_tri: ma_so ? Math.round(v[ma_so] || 0) : null }));
  const khop = Math.abs(v['70'] - close) < 0.5;
  return { tu: lo, den: hi, phuong_phap, rows: resultRows, tien_cuoi_ky_so_cai: close, khop, chenh_lech: Math.round(v['70'] - close) };
}

// ------------------------------------------------------------------ provisional CIT
export function citTamTinh(db, { nam, quy }) {
  const q = Number(quy);
  if (!(q >= 1 && q <= 4)) throw new HttpError(400, 'Quý phải từ 1 đến 4');
  const rate = num(db.prepare("SELECT value FROM memvar WHERE name = 'M_Thue_Suat_TNDN'").get()?.value) || 20;
  const hi = `${nam}-${pad(q * 3)}-${pad(new Date(Number(nam), q * 3, 0).getDate())}`;
  const kq = incomeStatement(db, { nam, tu: `${nam}-01-01`, den: hi }).rows;
  const get = code => num(kq.find(r => r.ma_so === code)?.ky_nay);
  const loiNhuan = get('50');
  const dieuChinh = num(db.prepare("SELECT value FROM memvar WHERE name = 'M_Dieu_Chinh_TNDN'").get()?.value);
  const chiuThue = Math.max(0, loiNhuan + dieuChinh);
  const phaiNop = Math.round(chiuThue * rate / 100);
  const daNop = num(db.prepare(`SELECT COALESCE(SUM(tien),0) AS v FROM so_cai WHERE nam = ? AND ngay_ct <= ? AND tk_no LIKE '3334%' AND tk_co NOT LIKE '821%' AND tk_co NOT LIKE '911%'`).get(Number(nam), hi).v);
  const chiPhi = get('51') + get('52');
  return { nam: Number(nam), quy: q, den: hi, thue_suat: rate, loi_nhuan_ke_toan: loiNhuan, dieu_chinh: dieuChinh, thu_nhap_chiu_thue: chiuThue,
    thue_phai_nop_luy_ke: phaiNop, thue_da_nop_luy_ke: Math.round(daNop), thue_con_phai_nop: Math.max(0, phaiNop - Math.round(daNop)), chi_phi_thue_da_hach_toan: chiPhi,
    ghi_chu: 'Số liệu tạm tính từ kết quả kinh doanh lũy kế đến cuối quý; chưa gồm điều chỉnh tăng/giảm ngoài tham số M_Dieu_Chinh_TNDN.' };
}
