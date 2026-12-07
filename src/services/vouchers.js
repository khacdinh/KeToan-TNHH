import { tx } from '../db.js';

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

const bad = msg => new HttpError(400, msg);
const r0 = n => Math.round((Number(n) || 0) + Number.EPSILON);
const r2 = n => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const r4 = n => Math.round(((Number(n) || 0) + Number.EPSILON) * 10000) / 10000;
const str = v => (v == null ? '' : String(v).trim());

const LINE_TEXT = ['ma_thue', 'tk_no3', 'tk_co3', 'ma_dt', 'ma_dt2', 'ma_km', 'ma_sp', 'ma_bp', 'ma_hd', 'dien_giai',
  'so_ct0', 'ngay_ct0', 'so_seri0', 'mau_ct0', 'ten_dtgtgt', 'ma_dtgtgt', 'ten_vt', 'ma_vt', 'ma_kho'];

/** Locked-until date (M_Khoa_So_Den); vouchers dated on or before it can no longer be created, changed or deleted. */
export function lockDate(db) {
  const v = db.prepare("SELECT value FROM memvar WHERE name = 'M_Khoa_So_Den'").get()?.value || '';
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}
export function assertUnlocked(db, ngay, what = 'chứng từ') {
  const lock = lockDate(db);
  if (lock && ngay <= lock) throw new HttpError(423, `Số liệu đã khóa đến ngày ${lock}: không thể thêm, sửa, xóa ${what} ngày ${ngay}`);
}

/**
 * Which kind of VAT code a voucher type may carry: 1 = input (purchases, payments: NM, CP, PC, BN…),
 * 2 = output (sales, receipts: HD, TL, PT, BC…), null = either (journal vouchers PK, TD…).
 */
export function vatSideFor(maCt, chieu) {
  if (['NM', 'CP'].includes(maCt)) return 1;
  if (['HD', 'TL'].includes(maCt)) return 2;
  if (chieu === 'C') return 1;            // money goes out: phiếu chi, báo nợ
  if (chieu === 'T') return 2;            // money comes in: phiếu thu, báo có
  return null;
}

// round-trip: Date.parse alone accepts 2025-02-30 / 2025-02-29, which fall outside every month window and the lock check
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Amount typed by the client: blank = 0, anything that is not a finite number (e.g. "1.000.000") is an error, never a silent 0. */
const amount = (v, what, n) => {
  if (v == null || v === '') return 0;
  const x = Number(v);
  if (!Number.isFinite(x)) throw bad(`Dòng ${n}: ${what} không phải là số: "${v}"`);
  return x;
};

/** Next voucher number for a voucher type/year: PT00001, PT00002, ... */
export function nextVoucherNumber(db, maCt, nam) {
  const rows = db.prepare('SELECT so_ct FROM ct WHERE ma_ct = ? AND nam = ?').all(maCt, nam);
  let max = 0;
  for (const { so_ct } of rows) {
    const m = /(\d+)$/.exec(so_ct);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return maCt + String(max + 1).padStart(5, '0');
}

/** Share `total` out over `weights` in whole `unit`s (largest remainder), so the parts add up exactly to the total. */
function allocate(total, weights, unit) {
  const units = Math.round(total / unit);
  const sumW = weights.reduce((t, w) => t + Math.max(0, w), 0);
  if (!weights.length) return [];
  if (sumW <= 0) return weights.map((_, i) => (i === 0 ? r4(units * unit) : 0));
  const exact = weights.map(w => (units * Math.max(0, w)) / sumW);
  const parts = exact.map(Math.floor);
  let left = units - parts.reduce((t, p) => t + p, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]);
  for (const [, i] of order) { if (left <= 0) break; parts[i] += 1; left -= 1; }
  return parts.map(p => r4(p * unit));
}

const GOODS_IN = new Set(['NM', 'PN', 'TP']);
const GOODS_COSTED = new Set(['PX', 'HD', 'TL']);          // value comes from the costing run
export const STOCK_TYPES = new Set(['NM', 'PN', 'TP', 'PX', 'HD', 'TL']);

/**
 * Validate and normalise a voucher payload. Every figure (tien, tien3, totals) is recomputed here so the client
 * cannot post inconsistent amounts. Returns { header, lines, type }.
 */
export function normaliseVoucher(db, input) {
  const maCt = str(input.ma_ct).toUpperCase();
  const type = db.prepare('SELECT * FROM dm_ct WHERE ma_ct = ?').get(maCt);
  if (!type) throw bad(`Mã chứng từ không tồn tại: ${maCt}`);
  if (!type.enabled) throw bad(`Chứng từ ${maCt} chưa được hỗ trợ`);

  const ngay = str(input.ngay_ct);
  if (!isDate(ngay)) throw bad('Ngày chứng từ không hợp lệ (YYYY-MM-DD)');
  const nam = Number(ngay.slice(0, 4));

  const maTte = str(input.ma_tte) || 'VND';
  const tte = db.prepare('SELECT * FROM dm_tte WHERE ma_tte = ?').get(maTte);
  if (!tte) throw bad(`Mã tiền tệ không tồn tại: ${maTte}`);
  const tyGia = maTte === 'VND' ? 1 : Number(input.ty_gia) || tte.ty_gia;
  if (!(tyGia > 0)) throw bad('Tỷ giá phải lớn hơn 0');

  const maDt = str(input.ma_dt).toUpperCase();
  if (maDt && !db.prepare('SELECT 1 FROM dm_dt WHERE ma_dt = ?').get(maDt)) throw bad(`Đối tượng không tồn tại: ${maDt}`);
  const maNx = str(input.ma_nx);
  if (maNx && !db.prepare('SELECT 1 FROM dm_nx WHERE ma_nx = ?').get(maNx)) throw bad(`Mã nhập xuất không tồn tại: ${maNx}`);
  const defaultKho = str(input.ma_kho) || db.prepare('SELECT ma_kho FROM dm_kho ORDER BY ma_kho LIMIT 1').get()?.ma_kho || '';

  const headerTk = str(input.tk) || (type.chieu === 'K' ? '' : type.tk_mac_dinh);
  if (type.chieu !== 'K' && !headerTk) throw bad(type.kind === 'goods' ? 'Chưa chọn tài khoản thanh toán / công nợ' : 'Chưa chọn tài khoản tiền');

  if (!Array.isArray(input.lines) || input.lines.length === 0) throw bad('Chứng từ phải có ít nhất một dòng');

  const getTk = db.prepare('SELECT tk, tk_dt, (SELECT COUNT(*) FROM dm_tk c WHERE c.tk_me = dm_tk.tk) AS children FROM dm_tk WHERE tk = ?');
  const getThue = db.prepare('SELECT * FROM dm_thue WHERE ma_thue = ?');
  const getVt = db.prepare('SELECT * FROM dm_vt WHERE ma_vt = ?');
  const objExists = db.prepare('SELECT 1 FROM dm_dt WHERE ma_dt = ?');
  const checkTk = (tk, label, n, objectCode) => {
    const row = getTk.get(tk);
    if (!row) throw bad(`Dòng ${n}: tài khoản ${label} "${tk}" không tồn tại`);
    if (row.children > 0) throw bad(`Dòng ${n}: tài khoản ${label} "${tk}" có tài khoản con, hãy hạch toán vào tài khoản chi tiết`);
    if (row.tk_dt === 'C' && !objectCode) throw bad(`Dòng ${n}: tài khoản ${tk} theo dõi công nợ, phải nhập đối tượng`);
  };

  /** Posting accounts of a line's VAT amount (shared by per-line VAT and the voucher-level VAT of NM / HD / TL). */
  const assignVatAccounts = (line, thue, n, objNo, objCo) => {
      if (maCt === 'TL') {                       // sales return reverses output VAT: Dr 33311 / Cr customer
        line.tk_no3 = line.tk_no3 || thue.tk_thue || '33311';
        line.tk_co3 = line.tk_co3 || line.tk_co;
      } else if (thue.loai_thue === 1) {
        // input VAT that may not be deducted is part of the cost: it goes to the line's own debit account, not to 133
        line.tk_no3 = line.tk_no3 || (thue.khau_tru ? thue.tk_thue || '1331' : line.tk_no);
        line.tk_co3 = line.tk_co3 || line.tk_co;
      } else {
        line.tk_no3 = line.tk_no3 || line.tk_no;
        line.tk_co3 = line.tk_co3 || thue.tk_thue || '33311';
      }
      checkTk(line.tk_no3, 'nợ thuế', n, objNo);
      checkTk(line.tk_co3, 'có thuế', n, objCo);
  };

  const goods = type.kind === 'goods';
  // Every voucher except the journal ones (PK, BT, TD…) carries ONE VAT code and ONE VAT amount for the whole voucher
  // (computed once, so rounding cannot drift from the invoice). Journal vouchers keep a tax code per line.
  const vatLevel = ['NM', 'HD', 'TL', 'CP', 'PT', 'PC', 'BC', 'BN'].includes(maCt);
  let voucherThue = null;
  if (vatLevel) {
    const codes = [...new Set(input.lines.map(l => str(l.ma_thue)).filter(Boolean))];
    if (codes.length > 1) throw bad('Phiếu chỉ có một thuế suất. Hóa đơn có nhiều thuế suất hãy tách thành nhiều phiếu, mỗi phiếu một thuế suất.');
    // lines of an old client: some carry the code, some do not. Taxing them all would change the voucher silently, so say so instead
    if (!str(input.ma_thue) && codes.length === 1 && input.lines.some(l => (Number(l.tien_nt) > 0 || Number(l.gia_nt) > 0) && !str(l.ma_thue))) {
      throw bad('Phiếu chỉ có một thuế suất và áp dụng cho mọi dòng. Có dòng có thuế, dòng không thuế: hãy chọn mã thuế của phiếu, hoặc tách thành hai phiếu.');
    }
    const code = str(input.ma_thue) || codes[0] || '';
    if (code) {
      voucherThue = getThue.get(code);
      if (!voucherThue) throw bad(`Mã thuế không tồn tại: ${code}`);
      const side = vatSideFor(maCt, type.chieu);
      if (side && voucherThue.loai_thue !== side) {
        throw bad(`${type.ten_ct || maCt} chỉ dùng mã thuế GTGT ${side === 1 ? 'đầu vào (I08, I10…, hạch toán Nợ 1331)' : 'đầu ra (O08, O10…, hạch toán Có 33311)'}; ${code} là thuế ${voucherThue.loai_thue === 1 ? 'đầu vào' : 'đầu ra'}.`);
      }
    }
  }
  if (vatLevel && !voucherThue && input.tien_thue != null && input.tien_thue !== '' && Number(input.tien_thue) > 0) throw bad('Có số tiền thuế nhưng chưa chọn mã thuế GTGT của phiếu');
  const lines = input.lines.map((raw, i) => {
    const n = i + 1;
    const line = {};
    for (const f of LINE_TEXT) line[f] = str(raw[f]);
    if (vatLevel) line.ma_thue = '';           // set below from the voucher's own code
    line.stt = n;
    line.ma_dt = (line.ma_dt || maDt).toUpperCase();
    line.ma_dt2 = line.ma_dt2.toUpperCase();
    for (const o of [line.ma_dt, line.ma_dt2]) if (o && !objExists.get(o)) throw bad(`Dòng ${n}: đối tượng không tồn tại: ${o}`);
    if (line.ngay_ct0 && !isDate(line.ngay_ct0)) throw bad(`Dòng ${n}: ngày hóa đơn không hợp lệ (YYYY-MM-DD): "${line.ngay_ct0}"`);
    line.so_luong = 0; line.gia_nt = 0; line.gia_von = 0; line.von_tay = 0; line.tk_vt = ''; line.tk_gv = '';

    // an invoice adjusted downwards (hóa đơn điều chỉnh giảm) is entered on a journal voucher (PK) as a negative invoice line:
    // it is computed with positive figures and negated at the end of the line, so every rule below stays the same
    const adj = maCt === 'PK' && !!str(raw.ma_thue) && Number(raw.tien_nt) < 0;
    const sgn = adj ? -1 : 1;
    let tienNt = r2(sgn * amount(raw.tien_nt, 'số tiền', n));
    const rawTien = sgn * amount(raw.tien, 'số tiền quy đổi', n);
    const rawThue = raw.tien_nt3 != null && raw.tien_nt3 !== '' ? sgn * amount(raw.tien_nt3, 'tiền thuế', n) : null;
    if (rawTien < 0 || (rawThue != null && rawThue < 0)) throw bad(`Dòng ${n}: số tiền không được âm`);
    if (goods) {
      const vt = getVt.get(line.ma_vt);
      if (maCt !== 'CP') {
        if (!vt) throw bad(`Dòng ${n}: vật tư không tồn tại: ${line.ma_vt || '(trống)'}`);
        line.so_luong = r4(amount(raw.so_luong, 'số lượng', n));
        if (!(line.so_luong > 0)) throw bad(`Dòng ${n}: số lượng phải lớn hơn 0`);
        line.ma_kho = line.ma_kho || defaultKho;
        if (!line.ma_kho || !db.prepare('SELECT 1 FROM dm_kho WHERE ma_kho = ?').get(line.ma_kho)) throw bad(`Dòng ${n}: kho không tồn tại: ${line.ma_kho}`);
        line.ten_vt = line.ten_vt || vt.ten_vt;
        // always from the item: a value sent back from an earlier save would keep the old item's accounts after the
        // item on the line is changed (users override the posting account through tk_no / tk_co instead)
        line.tk_vt = vt.tk_vt;
        line.tk_gv = vt.tk_gv;
        const gia = amount(raw.gia_nt, 'đơn giá', n);
        if (!(tienNt > 0) && gia > 0) tienNt = maTte === 'VND' ? r0(line.so_luong * gia) : r2(line.so_luong * gia);
        line.gia_nt = line.so_luong ? r4(tienNt / line.so_luong) : 0;
      }
      const need = (code, what) => { if (!code) throw bad(`Dòng ${n}: thiếu ${what}`); return code; };
      switch (maCt) {
        case 'NM': line.tk_no = str(raw.tk_no) || need(line.tk_vt, `tài khoản kho của vật tư ${line.ma_vt}`); line.tk_co = headerTk; break;
        case 'CP': line.tk_no = str(raw.tk_no) || '1562'; line.tk_co = headerTk; break;
        case 'PN': line.tk_no = str(raw.tk_no) || need(line.tk_vt, `tài khoản kho của vật tư ${line.ma_vt}`); line.tk_co = need(str(raw.tk_co), 'tài khoản có'); break;
        case 'TP': line.tk_no = str(raw.tk_no) || need(line.tk_vt, `tài khoản kho của vật tư ${line.ma_vt}`); line.tk_co = str(raw.tk_co) || '154'; break;
        case 'PX': line.tk_no = need(str(raw.tk_no), 'tài khoản nợ (chi phí / giá vốn)'); line.tk_co = need(line.tk_vt, `tài khoản kho của vật tư ${line.ma_vt}`); break;
        case 'HD': line.tk_no = headerTk; line.tk_co = str(raw.tk_co) || need(vt.tk_dt, `tài khoản doanh thu của vật tư ${line.ma_vt}`); need(line.tk_gv, `tài khoản giá vốn của vật tư ${line.ma_vt}`); break;
        case 'TL': line.tk_no = str(raw.tk_no) || need(vt.tk_hbtl, `tài khoản hàng bán trả lại của vật tư ${line.ma_vt}`); line.tk_co = headerTk; need(line.tk_gv, `tài khoản giá vốn của vật tư ${line.ma_vt}`); break;
        default: throw bad(`Chứng từ ${maCt} chưa được hỗ trợ`);
      }
      if (maCt === 'PX') {                          // issue value: manual if typed, otherwise from the costing run
        line.von_tay = tienNt > 0 ? 1 : 0;
        line.gia_von = line.von_tay ? (maTte === 'VND' ? r0(tienNt) : r0(tienNt * tyGia)) : r0(raw.gia_von);
        tienNt = 0;
      } else if (GOODS_COSTED.has(maCt)) {
        line.von_tay = Number(raw.von_tay) ? 1 : 0;
        line.gia_von = r0(raw.gia_von);
      }
    } else {
      line.tk_no = str(raw.tk_no);
      line.tk_co = str(raw.tk_co);
      if (type.chieu === 'T') line.tk_no = line.tk_no || headerTk;
      if (type.chieu === 'C') line.tk_co = line.tk_co || headerTk;
      if (!line.tk_no || !line.tk_co) throw bad(`Dòng ${n}: thiếu tài khoản nợ hoặc tài khoản có`);
    }
    if (line.tk_no === line.tk_co) throw bad(`Dòng ${n}: tài khoản nợ và có không được trùng nhau`);
    const objNo = line.ma_dt;
    const objCo = line.ma_dt2 || line.ma_dt;
    checkTk(line.tk_no, 'nợ', n, objNo);
    checkTk(line.tk_co, 'có', n, objCo);
    if (maCt === 'BT' && (!line.ma_dt || !line.ma_dt2)) throw bad(`Dòng ${n}: phiếu bù trừ công nợ phải có đối tượng nợ và đối tượng có`);

    if (!(tienNt >= 0)) throw bad(`Dòng ${n}: số tiền không được âm`);
    if (!goods || maCt !== 'PX') {
      line.tien_nt = maTte === 'VND' ? r0(tienNt) : tienNt;
      line.tien = maTte === 'VND' ? line.tien_nt : (raw.tien != null && raw.tien !== '' ? r0(rawTien) : r0(tienNt * tyGia));
    } else { line.tien_nt = 0; line.tien = 0; }

    line.tien_nt3 = 0;
    line.tien3 = 0;
    if (line.ma_thue) {
      const thue = getThue.get(line.ma_thue);
      if (!thue) throw bad(`Dòng ${n}: mã thuế không tồn tại: ${line.ma_thue}`);
      // a payment / purchase carries input VAT (Dr 1331), a receipt / sale output VAT (Cr 33311): an output code on a
      // payment would post the VAT as Dr expense / Cr 33311 — cost overstated and VAT payable created
      const side = vatSideFor(maCt, type.chieu);
      if (side && thue.loai_thue !== side) {
        throw bad(`Dòng ${n}: ${type.ten_ct || maCt} chỉ dùng mã thuế GTGT ${side === 1 ? 'đầu vào (I08, I10…, hạch toán Nợ 1331)' : 'đầu ra (O08, O10…, hạch toán Có 33311)'}; `
          + `${line.ma_thue} là thuế ${thue.loai_thue === 1 ? 'đầu vào' : 'đầu ra'}. Dùng phiếu kế toán (PK) nếu thật sự cần.`);
      }
      line.tien_nt3 = rawThue != null ? r2(rawThue) : r2(line.tien_nt * thue.thue_suat / 100);
      line.tien3 = maTte === 'VND' ? r0(line.tien_nt3) : r0(line.tien_nt3 * tyGia);
      if (maTte === 'VND') line.tien_nt3 = line.tien3;
      if (line.tien3 > 0) assignVatAccounts(line, thue, n, objNo, objCo);
    }
    if (adj) for (const f of ['tien_nt', 'tien', 'tien_nt3', 'tien3']) line[f] = line[f] ? -line[f] : 0;
    return line;
  });

  if (vatLevel && voucherThue) {
    const baseNt = lines.reduce((t, l) => t + l.tien_nt, 0);
    const typed = input.tien_thue == null || input.tien_thue === '' ? null : Number(input.tien_thue);
    if (typed != null && (!Number.isFinite(typed) || typed < 0)) throw bad('Tiền thuế phải là số không âm');
    let vatNt = typed != null ? r2(typed) : r2(baseNt * voucherThue.thue_suat / 100);
    const vat = maTte === 'VND' ? r0(vatNt) : r0(vatNt * tyGia);
    if (maTte === 'VND') vatNt = vat;
    // the per-line copy (kept for the VAT lists and the ledger) is the voucher VAT shared out by line amount, adding up exactly
    const shareNt = allocate(vatNt, lines.map(l => l.tien_nt), maTte === 'VND' ? 1 : 0.01);
    const share = maTte === 'VND' ? shareNt : allocate(vat, lines.map(l => l.tien), 1);
    lines.forEach((l, i) => {
      l.tien_nt3 = shareNt[i]; l.tien3 = share[i];
      if (l.tien_nt > 0 || l.tien3 > 0) l.ma_thue = voucherThue.ma_thue;
      if (l.tien3 > 0) assignVatAccounts(l, voucherThue, i + 1, l.ma_dt, l.ma_dt2 || l.ma_dt);
    });
  }

  // PX is priced afterwards by the costing run; every other voucher must carry some money
  if (maCt !== 'PX' && !lines.some(l => l.tien !== 0 || l.tien3 !== 0 || l.so_luong > 0)) throw bad('Chứng từ không có số tiền nào lớn hơn 0');

  const header = {
    ma_ct: maCt, so_ct: str(input.so_ct), ngay_ct: ngay, nam, ma_dt: maDt,
    ong_ba: str(input.ong_ba), dia_chi: str(input.dia_chi), ma_nx: maNx, ma_tte: maTte, ty_gia: tyGia, tk: headerTk,
    dien_giai0: str(input.dien_giai0), ct_di_kem: str(input.ct_di_kem), han_tt: str(input.han_tt),
    trang_thai: Number(input.trang_thai) || 5, ma_kho: defaultKho, nguon: str(input.nguon),
    ttien_nt: r2(lines.reduce((s, l) => s + l.tien_nt, 0)),
    ttien: r0(lines.reduce((s, l) => s + (maCt === 'PX' ? l.gia_von : l.tien), 0)),
    ttien_nt3: r2(lines.reduce((s, l) => s + l.tien_nt3, 0)),
    ttien3: r0(lines.reduce((s, l) => s + l.tien3, 0)),
  };
  return { header, lines, type };
}

/** Rebuild the ledger postings and stock movements of one stored voucher (used on save and by the costing run). */
export function postVoucher(db, id) {
  const h = db.prepare('SELECT * FROM ct WHERE id = ?').get(id);
  if (!h) return;
  const lines = db.prepare('SELECT * FROM ct_ct WHERE ct_id = ? ORDER BY stt').all(id);
  db.prepare('DELETE FROM so_cai WHERE ct_id = ?').run(id);
  db.prepare('DELETE FROM kho_ps WHERE ct_id = ?').run(id);
  const insGl = db.prepare(`INSERT INTO so_cai (ct_id, stt, is_vat, is_gv, ngay_ct, nam, ma_ct, so_ct, tk_no, tk_co, ma_dt, ma_dt2, ma_tte, ty_gia,
      tien_nt, tien, dien_giai, ma_km, ma_sp, ma_bp, ma_hd, ma_vt)
      VALUES (:ct_id, :stt, :is_vat, :is_gv, :ngay_ct, :nam, :ma_ct, :so_ct, :tk_no, :tk_co, :ma_dt, :ma_dt2, :ma_tte, :ty_gia,
      :tien_nt, :tien, :dien_giai, :ma_km, :ma_sp, :ma_bp, :ma_hd, :ma_vt)`);
  const insStock = db.prepare(`INSERT INTO kho_ps (ct_id, line_id, ngay_ct, nam, ma_ct, so_ct, ma_vt, ma_kho, sl_nhap, sl_xuat, tien_nhap, tien_xuat)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const l of lines) {
    const base = {
      ct_id: id, stt: l.stt, ngay_ct: h.ngay_ct, nam: h.nam, ma_ct: h.ma_ct, so_ct: h.so_ct, ma_dt: l.ma_dt, ma_dt2: l.ma_dt2 || '',
      ma_tte: h.ma_tte, ty_gia: h.ty_gia, dien_giai: l.dien_giai || h.dien_giai0, ma_km: l.ma_km, ma_sp: l.ma_sp, ma_bp: l.ma_bp, ma_hd: l.ma_hd, ma_vt: l.ma_vt || '',
    };
    const gl = (extra) => insGl.run({ ...base, is_vat: 0, is_gv: 0, ...extra });
    if (h.ma_ct === 'PX') {
      if (l.gia_von > 0) gl({ tk_no: l.tk_no, tk_co: l.tk_co, tien_nt: l.gia_von, tien: l.gia_von });
    } else if (l.tien !== 0 || l.tien_nt !== 0) {
      gl({ tk_no: l.tk_no, tk_co: l.tk_co, tien_nt: l.tien_nt, tien: l.tien });
    }
    if (l.tien3 !== 0) gl({ is_vat: 1, tk_no: l.tk_no3, tk_co: l.tk_co3, tien_nt: l.tien_nt3, tien: l.tien3 });
    if ((h.ma_ct === 'HD' || h.ma_ct === 'TL') && l.gia_von > 0) {
      if (h.ma_ct === 'HD') gl({ is_gv: 1, ma_dt2: '', tk_no: l.tk_gv, tk_co: l.tk_vt, tien_nt: l.gia_von, tien: l.gia_von });
      else gl({ is_gv: 1, ma_dt2: '', tk_no: l.tk_vt, tk_co: l.tk_gv, tien_nt: l.gia_von, tien: l.gia_von });
    }
    if (STOCK_TYPES.has(h.ma_ct) && l.ma_vt) {
      const inQty = GOODS_IN.has(h.ma_ct) || h.ma_ct === 'TL';
      const val = h.ma_ct === 'TL' || h.ma_ct === 'HD' || h.ma_ct === 'PX' ? l.gia_von : l.tien;
      insStock.run(id, l.id, h.ngay_ct, h.nam, h.ma_ct, h.so_ct, l.ma_vt, l.ma_kho, inQty ? l.so_luong : 0, inQty ? 0 : l.so_luong, inQty ? val : 0, inQty ? 0 : val);
    }
  }
}

function writeVoucher(db, id, { header, lines }, user) {
  db.prepare(`UPDATE ct SET ma_ct=:ma_ct, so_ct=:so_ct, ngay_ct=:ngay_ct, nam=:nam, ma_dt=:ma_dt, ong_ba=:ong_ba,
      dia_chi=:dia_chi, ma_nx=:ma_nx, ma_tte=:ma_tte, ty_gia=:ty_gia, tk=:tk, dien_giai0=:dien_giai0, ct_di_kem=:ct_di_kem,
      han_tt=:han_tt, trang_thai=:trang_thai, ttien_nt=:ttien_nt, ttien=:ttien, ttien_nt3=:ttien_nt3, ttien3=:ttien3,
      ma_kho=:ma_kho, nguon=:nguon, updated_at=datetime('now') WHERE id=:id`).run({ ...header, id });
  db.prepare('DELETE FROM ct_ct WHERE ct_id = ?').run(id);
  const insLine = db.prepare(`INSERT INTO ct_ct (ct_id, stt, tk_no, tk_co, tien_nt, tien, ma_thue, tien_nt3, tien3, tk_no3, tk_co3,
      ma_dt, ma_dt2, ma_km, ma_sp, ma_bp, ma_hd, dien_giai, so_ct0, ngay_ct0, so_seri0, mau_ct0, ten_dtgtgt, ma_dtgtgt, ten_vt,
      ma_vt, ma_kho, tk_vt, tk_gv, so_luong, gia_nt, gia_von, von_tay)
      VALUES (:ct_id, :stt, :tk_no, :tk_co, :tien_nt, :tien, :ma_thue, :tien_nt3, :tien3, :tk_no3, :tk_co3,
      :ma_dt, :ma_dt2, :ma_km, :ma_sp, :ma_bp, :ma_hd, :dien_giai, :so_ct0, :ngay_ct0, :so_seri0, :mau_ct0, :ten_dtgtgt, :ma_dtgtgt, :ten_vt,
      :ma_vt, :ma_kho, :tk_vt, :tk_gv, :so_luong, :gia_nt, :gia_von, :von_tay)`);
  for (const l of lines) insLine.run({ ...l, ct_id: id });
  postVoucher(db, id);
  log(db, user, 'voucher.save', 'ct', `${header.ma_ct}/${header.so_ct}`, `id=${id} total=${header.ttien + header.ttien3}`);
}

function log(db, user, action, entity, key, detail = '') {
  db.prepare('INSERT INTO action_log (user_name, action, entity, key, detail) VALUES (?,?,?,?,?)')
    .run(user?.name || '', action, entity, key, detail);
}
export { log as writeLog };

/** Hook set by the inventory service so saving a stock voucher re-prices issues (avoids a circular import). */
let stockHooks = null;
export const onStockChange = (after, snapshot) => { stockHooks = { after, snapshot }; };

/**
 * Wrap a write of stock vouchers: snapshot the negative stock of the touched items before it, run it, then re-price every
 * affected year (the old year too when a voucher moves across years) and check the touched items.
 * `years` = years the write touches, `items` = item codes on the old and new lines.
 */
function withStock(db, types, years, items, write) {
  if (!stockHooks || !types.some(t => STOCK_TYPES.has(t))) return { result: write(), canhBao: null };
  const ys = [...new Set(years)].sort();
  const its = new Set(items.filter(Boolean));
  const before = stockHooks.snapshot(db, ys, its);
  const result = write();
  return { result, canhBao: stockHooks.after(db, ys, its, before) };
}

/**
 * After an object (đối tượng) was edited in the catalog: the vouchers that carry a COPY of its old data — the invoice
 * seller / buyer name and tax code filled from the object, the payee name and address on the header — get the new data.
 * Data that differs from the old object's (typed from the invoice) is left alone, and so are vouchers in the locked period.
 * Returns { cap_nhat, bo_qua_khoa_so }.
 */
export function refreshObjectCopies(db, before, after) {
  const same = (a, b) => String(a || '').trim() === String(b || '').trim();
  if (same(before.ten_dt, after.ten_dt) && same(before.ma_so_thue, after.ma_so_thue) && same(before.dia_chi, after.dia_chi) && same(before.doi_tac, after.doi_tac)) return { cap_nhat: 0, bo_qua_khoa_so: 0 };
  const lock = lockDate(db);
  const touched = new Set(); const skipped = new Set();
  const lines = db.prepare(`SELECT l.id, l.ct_id, c.ngay_ct FROM ct_ct l JOIN ct c ON c.id = l.ct_id
    WHERE COALESCE(NULLIF(l.ma_dt,''), c.ma_dt) = ? AND l.ma_thue <> '' AND trim(l.ten_dtgtgt) = trim(?) AND trim(l.ma_dtgtgt) = trim(?)`)
    .all(after.ma_dt, before.ten_dt || '', before.ma_so_thue || '');
  const upLine = db.prepare('UPDATE ct_ct SET ten_dtgtgt = ?, ma_dtgtgt = ? WHERE id = ?');
  for (const l of lines) {
    if (lock && l.ngay_ct <= lock) { skipped.add(l.ct_id); continue; }
    upLine.run(after.ten_dt || '', after.ma_so_thue || '', l.id); touched.add(l.ct_id);
  }
  const heads = db.prepare('SELECT id, ngay_ct, ong_ba, dia_chi FROM ct WHERE ma_dt = ?').all(after.ma_dt);
  for (const h of heads) {
    const ong = before.doi_tac && same(h.ong_ba, before.doi_tac) ? after.doi_tac || '' : h.ong_ba;
    const dc = before.dia_chi && same(h.dia_chi, before.dia_chi) ? after.dia_chi || '' : h.dia_chi;
    if (ong === h.ong_ba && dc === h.dia_chi) continue;
    if (lock && h.ngay_ct <= lock) { skipped.add(h.id); continue; }
    db.prepare('UPDATE ct SET ong_ba = ?, dia_chi = ? WHERE id = ?').run(ong, dc, h.id); touched.add(h.id);
  }
  return { cap_nhat: touched.size, bo_qua_khoa_so: skipped.size };
}

/**
 * Vouchers saved before derived values were re-derived on every save, whose stored data no longer matches the voucher:
 * - goods vouchers whose lines carry another object than the header (the header object was changed later);
 * - item lines whose stock / cost-of-sales account is not the item's (the item was changed later);
 * - VAT lines whose invoice seller / buyer is a copy of ANOTHER object than the line's (the object was changed later).
 * Opening such a voucher and saving it again fixes it.
 */
export function kiemTraChungTu(db, { nam } = {}) {
  const y = Number(nam) || null;
  const yr = y ? 'AND c.nam = :y' : '';
  const q = (sql, why) => db.prepare(sql).all(y ? { y } : {}).map(r => ({ ...r, ly_do: why }));
  const rows = [
    ...q(`SELECT DISTINCT c.id, c.ma_ct, c.so_ct, c.ngay_ct FROM ct c JOIN ct_ct l ON l.ct_id = c.id
      WHERE c.ma_ct IN ('NM','CP','PN','TP','PX','HD','TL') AND c.ma_dt <> '' AND l.ma_dt <> '' AND l.ma_dt <> c.ma_dt ${yr}`, 'Đối tượng ở dòng khác đối tượng đầu phiếu (đã đổi nhà cung cấp / khách hàng)'),
    ...q(`SELECT DISTINCT c.id, c.ma_ct, c.so_ct, c.ngay_ct FROM ct c JOIN ct_ct l ON l.ct_id = c.id JOIN dm_vt v ON v.ma_vt = l.ma_vt
      WHERE l.ma_vt <> '' AND ((v.tk_vt <> '' AND l.tk_vt <> v.tk_vt) OR (v.tk_gv <> '' AND l.tk_gv <> '' AND l.tk_gv <> v.tk_gv)
        OR (c.ma_ct = 'NM' AND v.tk_vt <> '' AND l.tk_no <> v.tk_vt) OR (c.ma_ct = 'HD' AND v.tk_dt <> '' AND l.tk_co <> v.tk_dt)
        OR (c.ma_ct = 'TL' AND v.tk_hbtl <> '' AND l.tk_no <> v.tk_hbtl) OR (c.ma_ct = 'PX' AND v.tk_vt <> '' AND l.tk_co <> v.tk_vt)) ${yr}`, 'Tài khoản kho / doanh thu / giá vốn khác tài khoản của vật tư (đã đổi vật tư)'),
    ...q(`SELECT DISTINCT c.id, c.ma_ct, c.so_ct, c.ngay_ct FROM ct c JOIN ct_ct l ON l.ct_id = c.id
      JOIN dm_dt own ON own.ma_dt = COALESCE(NULLIF(l.ma_dt, ''), c.ma_dt)
      JOIN dm_dt other ON other.ma_dt <> own.ma_dt AND other.ma_so_thue <> '' AND other.ma_so_thue = l.ma_dtgtgt AND other.ten_dt = l.ten_dtgtgt
      WHERE l.ma_thue <> '' ${yr}`, 'Tên / mã số thuế trên hóa đơn là của đối tượng khác (đã đổi đối tượng)'),
  ];
  return rows.sort((a, b) => a.ngay_ct.localeCompare(b.ngay_ct) || a.id - b.id);
}

/** Project carried by an automatic cost line (payroll, depreciation, tools): only production cost accounts 621–627 get one. */
export const projectFor = (tk, ma_sp) => (/^62[1237]/.test(String(tk || '')) ? String(ma_sp || '') : '');

/** Costs (621–627, 154) posted to a project already marked as handed over: allowed, but worth a second look. */
function handedOverWarnings(db, data) {
  const isCost = tk => /^(62[1237]|154)/.test(tk || '');
  const codes = [...new Set(data.lines.filter(l => l.ma_sp && isCost(l.tk_no)).map(l => l.ma_sp))];
  if (!codes.length || data.header.ma_ct === 'TD') return [];
  const done = db.prepare('SELECT ma_sp FROM dm_sp WHERE ma_sp = ? AND trang_thai = 1');
  return codes.filter(c => done.get(c)).map(c => `Công trình ${c} đã bàn giao: chi phí ghi thêm sẽ nằm lại trên TK 154 cho đến khi nghiệm thu lại.`);
}
/**
 * Cash-payment rules (Luật thuế GTGT 2024 / Nghị định 181/2025, Nghị định 320/2025), checked when a voucher is saved:
 * - an invoice of 5 million or more (VAT included; 20 million before 01/7/2025) paid from TK 111 → its input VAT is
 *   not deductible (the VAT return leaves it out of [25]);
 * - a salary payment (Dr 334 / Cr 111) of 5 million or more from 15/12/2025 → not a deductible CIT expense.
 */
function cashWarnings(db, data) {
  const out = [];
  const tax = db.prepare('SELECT loai_thue FROM dm_thue WHERE ma_thue = ?');
  const byInvoice = new Map();
  for (const l of data.lines) {
    if (!l.ma_thue || !(l.tien3 > 0) || !String(l.tk_co3 || '').startsWith('111') || tax.get(l.ma_thue)?.loai_thue !== 1) continue;
    const key = `${l.so_seri0}|${l.so_ct0}|${l.ma_dtgtgt || l.ma_dt}`;
    const g = byInvoice.get(key) || { so: l.so_ct0, ngay: l.ngay_ct0 || data.header.ngay_ct, tong: 0 };
    g.tong += num0(l.tien) + num0(l.tien3);
    byInvoice.set(key, g);
  }
  for (const g of byInvoice.values()) {
    const limit = String(g.ngay) >= '2025-07-01' ? 5_000_000 : 20_000_000;
    if (g.tong >= limit) out.push(`Hóa đơn ${g.so || '(chưa có số)'} tổng ${g.tong.toLocaleString('vi-VN')} đồng (gồm thuế) trả bằng tiền mặt: thuế GTGT đầu vào KHÔNG được khấu trừ vì từ ${(limit / 1e6)} triệu đồng phải thanh toán không dùng tiền mặt. Nếu đã chuyển khoản, đổi tài khoản thanh toán sang 112 hoặc 331.`);
  }
  if (data.header.ngay_ct >= '2025-12-15') {
    const salary = data.lines.filter(l => String(l.tk_no).startsWith('334') && String(l.tk_co).startsWith('111') && l.tien >= 5_000_000);
    if (salary.length) out.push(`${salary.length} dòng chi lương từ 5 triệu đồng trở lên bằng tiền mặt: khoản chi này không được tính vào chi phí được trừ khi quyết toán TNDN (Nghị định 320/2025). Nên chi lương qua ngân hàng (TK 112).`);
  }
  return out;
}
const num0 = n => Number(n) || 0;

const withWarning = (voucher, negative, extra = []) => {
  const list = [...(negative || []).map(n => `Vật tư ${n.ma_vt} bị âm tồn kho (${n.ton_sl}) từ chứng từ ${n.so_ct} ngày ${n.ngay_ct}`), ...extra];
  return list.length ? { ...voucher, canh_bao: list } : voucher;
};

export function createVoucher(db, input, user) {
  return tx(db, () => {
    const data = normaliseVoucher(db, input);
    assertUnlocked(db, data.header.ngay_ct);
    if (!data.header.so_ct) data.header.so_ct = nextVoucherNumber(db, data.header.ma_ct, data.header.nam);
    const dup = db.prepare('SELECT id FROM ct WHERE ma_ct=? AND so_ct=? AND nam=?').get(data.header.ma_ct, data.header.so_ct, data.header.nam);
    if (dup) throw new HttpError(409, `Số chứng từ ${data.header.so_ct} đã tồn tại`);
    const { lastInsertRowid } = db.prepare('INSERT INTO ct (ma_ct, so_ct, ngay_ct, nam, created_by) VALUES (?,?,?,?,?)')
      .run(data.header.ma_ct, data.header.so_ct, data.header.ngay_ct, data.header.nam, user?.name || '');
    const { canhBao } = withStock(db, [data.header.ma_ct], [data.header.nam], data.lines.map(l => l.ma_vt),
      () => writeVoucher(db, Number(lastInsertRowid), data, user));
    return withWarning(getVoucher(db, Number(lastInsertRowid)), canhBao, [...handedOverWarnings(db, data), ...cashWarnings(db, data)]);
  });
}

export function updateVoucher(db, id, input, user) {
  return tx(db, () => {
    const cur = db.prepare('SELECT * FROM ct WHERE id = ?').get(id);
    if (!cur) throw new HttpError(404, 'Không tìm thấy chứng từ');
    const data = normaliseVoucher(db, { ...input, ma_ct: cur.ma_ct });
    assertUnlocked(db, cur.ngay_ct);
    assertUnlocked(db, data.header.ngay_ct);
    data.header.so_ct = data.header.so_ct || cur.so_ct;
    data.header.nguon = cur.nguon || '';            // the source tag belongs to the automatic run, never to the client
    const dup = db.prepare('SELECT id FROM ct WHERE ma_ct=? AND so_ct=? AND nam=? AND id<>?').get(data.header.ma_ct, data.header.so_ct, data.header.nam, id);
    if (dup) throw new HttpError(409, `Số chứng từ ${data.header.so_ct} đã tồn tại`);
    const oldItems = db.prepare("SELECT ma_vt FROM ct_ct WHERE ct_id = ? AND ma_vt <> ''").all(id).map(r => r.ma_vt);
    const { canhBao } = withStock(db, [cur.ma_ct], [cur.nam, data.header.nam], [...oldItems, ...data.lines.map(l => l.ma_vt)],
      () => writeVoucher(db, id, data, user));
    return withWarning(getVoucher(db, id), canhBao, [...handedOverWarnings(db, data), ...cashWarnings(db, data)]);
  });
}

export function deleteVoucher(db, id, user) {
  return tx(db, () => {
    const cur = db.prepare('SELECT * FROM ct WHERE id = ?').get(id);
    if (!cur) throw new HttpError(404, 'Không tìm thấy chứng từ');
    assertUnlocked(db, cur.ngay_ct);
    const items = db.prepare("SELECT ma_vt FROM ct_ct WHERE ct_id = ? AND ma_vt <> ''").all(id).map(r => r.ma_vt);
    withStock(db, [cur.ma_ct], [cur.nam], items, () => {
      db.prepare('DELETE FROM ct WHERE id = ?').run(id); // lines, postings and stock rows cascade
      log(db, user, 'voucher.delete', 'ct', `${cur.ma_ct}/${cur.so_ct}`, `id=${id}`);
    });
  });
}

export function getVoucher(db, id) {
  const header = db.prepare('SELECT * FROM ct WHERE id = ?').get(id);
  if (!header) return null;
  header.lines = db.prepare('SELECT * FROM ct_ct WHERE ct_id = ? ORDER BY stt').all(id);
  return header;
}

/**
 * Voucher list with filters: dates, type, object (header or any line), account (any line's debit / credit or VAT entry,
 * by prefix), project, amount range (on the total incl. VAT), with / without VAT, manual / automatic, free text.
 * Returns the page of rows plus the count and totals of everything that matches.
 */
export function listVouchers(db, { nam, ma_ct, tu_ngay, den_ngay, ma_dt, q, tk, ma_sp, tien_tu, tien_den, co_thue, nguon, limit = 200, offset = 0 }) {
  const where = [];
  const p = {};
  if (nam) { where.push('ct.nam = :nam'); p.nam = Number(nam); }
  if (ma_ct) { where.push('ct.ma_ct = :ma_ct'); p.ma_ct = ma_ct; }
  if (tu_ngay) { where.push('ct.ngay_ct >= :tu'); p.tu = tu_ngay; }
  if (den_ngay) { where.push('ct.ngay_ct <= :den'); p.den = den_ngay; }
  if (ma_dt) { where.push('(ct.ma_dt = :ma_dt OR EXISTS (SELECT 1 FROM ct_ct l WHERE l.ct_id = ct.id AND (l.ma_dt = :ma_dt OR l.ma_dt2 = :ma_dt)))'); p.ma_dt = ma_dt; }
  if (tk) { where.push(`EXISTS (SELECT 1 FROM ct_ct l WHERE l.ct_id = ct.id AND (l.tk_no LIKE :tk OR l.tk_co LIKE :tk OR (l.tien3 <> 0 AND (l.tk_no3 LIKE :tk OR l.tk_co3 LIKE :tk))))`); p.tk = `${String(tk).trim()}%`; }
  if (ma_sp) { where.push('EXISTS (SELECT 1 FROM ct_ct l WHERE l.ct_id = ct.id AND l.ma_sp = :ma_sp)'); p.ma_sp = String(ma_sp).trim().toUpperCase(); }
  if (tien_tu !== undefined && tien_tu !== '') { where.push('(ct.ttien + ct.ttien3) >= :tien_tu'); p.tien_tu = Number(tien_tu) || 0; }
  if (tien_den !== undefined && tien_den !== '') { where.push('(ct.ttien + ct.ttien3) <= :tien_den'); p.tien_den = Number(tien_den) || 0; }
  if (co_thue === '1') where.push('ct.ttien3 <> 0');
  if (co_thue === '0') where.push('ct.ttien3 = 0');
  if (nguon === 'tay') where.push("COALESCE(ct.nguon, '') = ''");
  if (nguon === 'tu_dong') where.push("COALESCE(ct.nguon, '') <> ''");
  if (q) {
    // also the objects, invoice numbers and descriptions written on the lines
    where.push(`(ct.so_ct LIKE :q OR ct.dien_giai0 LIKE :q OR ct.ong_ba LIKE :q OR dt.ten_dt LIKE :q OR EXISTS (SELECT 1 FROM ct_ct l LEFT JOIN dm_dt d2 ON d2.ma_dt = l.ma_dt
      WHERE l.ct_id = ct.id AND (l.ma_dt LIKE :q OR d2.ten_dt LIKE :q OR l.so_ct0 LIKE :q OR l.dien_giai LIKE :q OR l.ten_dtgtgt LIKE :q OR l.ma_dtgtgt LIKE :q)))`);
    p.q = `%${q}%`;
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const agg = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(ct.ttien),0) AS tien, COALESCE(SUM(ct.ttien3),0) AS thue FROM ct LEFT JOIN dm_dt dt ON dt.ma_dt = ct.ma_dt ${w}`).get(p);
  const total = agg.n;
  const rows = db.prepare(`SELECT ct.id, ct.ma_ct, ct.so_ct, ct.ngay_ct,
      COALESCE(NULLIF(ct.ma_dt, ''), (SELECT l.ma_dt FROM ct_ct l WHERE l.ct_id = ct.id AND l.ma_dt <> '' ORDER BY l.stt LIMIT 1), '') AS ma_dt,
      COALESCE(dt.ten_dt, (SELECT d2.ten_dt FROM ct_ct l JOIN dm_dt d2 ON d2.ma_dt = l.ma_dt WHERE l.ct_id = ct.id ORDER BY l.stt LIMIT 1)) AS ten_dt, ct.ong_ba, ct.dien_giai0, ct.ma_tte,
      ct.ttien_nt, ct.ttien, ct.ttien3, (ct.ttien + ct.ttien3) AS tong_cong, ct.nguon FROM ct LEFT JOIN dm_dt dt ON dt.ma_dt = ct.ma_dt ${w}
      ORDER BY ct.ngay_ct DESC, ct.id DESC LIMIT :limit OFFSET :offset`).all({ ...p, limit: Number(limit), offset: Number(offset) });
  return { total, tong_tien: agg.tien, tong_thue: agg.thue, tong_cong: agg.tien + agg.thue, rows };
}
