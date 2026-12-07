// VAT invoice lists (Bảng kê hóa đơn, chứng từ hàng hóa, dịch vụ mua vào / bán ra) built from voucher lines
// that carry a tax code. Source columns: ct_ct.so_ct0 / ngay_ct0 / so_seri0 / mau_ct0 / ten_dtgtgt / ma_dtgtgt / ten_vt.
import { HttpError } from './vouchers.js';

const num = n => Number(n) || 0;

/** Invoice total (VAT included) from which payment must be non-cash for the input VAT to be deductible. */
export const cashLimit = ngay => (String(ngay || '') >= '2025-07-01' ? 5_000_000 : 20_000_000);

/**
 * VAT invoice list. Filters on top of the period / account / rate: trang_thai (a status, or 'rasoat' = every line that is
 * not 'ok'), q (seller / buyer, tax code, invoice number or series, goods), ma_ct (voucher type). Totals, numbering and the
 * issues follow the filters; the ledger reconciliation is only meaningful without the status / text / type filters
 * (doi_chieu.loc tells the screen so).
 */
export function vatList(db, { nam, tu, den, loai = 'in', tk, thue_suat, sort = 'ngay_ct0', trang_thai, q, ma_ct }) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm làm việc không hợp lệ');
  const tuNgay = tu || `${nam}-01-01`;
  const denNgay = den || `${nam}-12-31`;
  for (const d of [tuNgay, denNgay]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  if (!['in', 'out'].includes(loai)) throw new HttpError(400, 'Loại bảng kê chỉ nhận in (mua vào) hoặc out (bán ra)');
  const loaiThue = loai === 'in' ? 1 : 2;
  const taxAcct = tk || (loai === 'in' ? '133' : '33311');
  const side = loai === 'in' ? 'tk_no3' : 'tk_co3';

  const p = { nam: Number(nam), lo: tuNgay, hi: denNgay, loai: loaiThue, tk: `${taxAcct}%` };
  let rateFilter = '';
  if (thue_suat !== undefined && thue_suat !== '') { rateFilter = 'AND t.thue_suat = :rate'; p.rate = Number(thue_suat); }

  const raw = db.prepare(`SELECT l.id AS line_id, c.id AS ct_id, c.ma_ct, c.so_ct, c.ngay_ct, l.so_ct0, l.ngay_ct0, l.so_seri0, l.mau_ct0, l.tk_co AS tk_tt, l.tk_no AS tk_cp,
      l.ten_dtgtgt, l.ma_dtgtgt, l.ten_vt, l.dien_giai, l.tien, l.tien3, l.ma_thue, t.thue_suat, t.khau_tru, t.nhom, l.${side} AS tk_thue,
      d.ma_dt, d.ten_dt, d.ma_so_thue
    FROM ct_ct l JOIN ct c ON c.id = l.ct_id JOIN dm_thue t ON t.ma_thue = l.ma_thue
    LEFT JOIN dm_dt d ON d.ma_dt = COALESCE(NULLIF(l.ma_dt, ''), NULLIF(c.ma_dt, ''))
    WHERE c.nam = :nam AND c.ngay_ct BETWEEN :lo AND :hi AND t.loai_thue = :loai AND (l.${side} LIKE :tk OR ${loai === 'out' ? "(c.ma_ct = 'TL' AND l.tk_no3 LIKE :tk) OR " : ''}(l.tien3 = 0 AND l.ma_thue <> '') OR (t.khau_tru = 0 AND l.tien3 <> 0)) ${rateFilter}`).all(p);

  // input VAT is deductible only if an invoice of CASH_LIMIT (VAT included) or more was paid other than in cash:
  // 5 million from 01/7/2025 (Luật thuế GTGT 48/2024, Nghị định 181/2025), 20 million before. The invoice total adds up
  // every line of the same invoice (so splitting it across lines or vouchers does not hide it); lines paid from TK 111 are cash.
  const invoiceKey = r => `${[r.mau_ct0, r.so_seri0].filter(Boolean).join('')}|${r.so_ct0}|${(r.ma_dtgtgt || r.ma_so_thue || r.ten_dtgtgt || r.ten_dt || '').trim()}`;
  const invoiceTotal = new Map();
  if (loai === 'in') for (const r of raw) if (r.so_ct0) invoiceTotal.set(invoiceKey(r), (invoiceTotal.get(invoiceKey(r)) || 0) + num(r.tien) + num(r.tien3));
  const rows = raw.map(r => {
    // an issuer typed on the line (ten_dtgtgt) must carry its own tax code; only fall back to the header object when no issuer was typed
    const mst = (r.ten_dtgtgt ? r.ma_dtgtgt : (r.ma_dtgtgt || r.ma_so_thue) || '').trim();
    const sign = loai === 'out' && r.ma_ct === 'TL' ? -1 : 1;     // returned goods reduce output VAT: listed as negative lines
    const cash = loai === 'in' && r.tien3 > 0 && String(r.tk_tt || '').startsWith('111') && r.so_ct0
      && invoiceTotal.get(invoiceKey(r)) >= cashLimit(r.ngay_ct0 || r.ngay_ct);
    const status = !r.so_ct0 ? 'thieu_hd' : (!mst && r.tien3 !== 0 ? 'thieu_mst' : (loai === 'in' && !r.khau_tru ? 'khong_khau_tru' : cash ? 'tien_mat' : 'ok'));
    return {
      ma_dt: r.ma_dt || '', tk_tt: r.tk_tt || '', ct_id: r.ct_id, ma_ct: r.ma_ct, line_id: r.line_id, chung_tu: `${r.ma_ct} ${r.so_ct}`, tk_cp: r.tk_cp, tk_thue: r.tk_thue,
      ky_hieu: [r.mau_ct0, r.so_seri0].filter(Boolean).join('') || '', so_hd: r.so_ct0 || '', ngay_hd: r.ngay_ct0 || r.ngay_ct, ngay_ct: r.ngay_ct,
      ben_kia: (r.ten_dtgtgt || r.ten_dt || '').trim(), mst, mat_hang: r.ten_vt || r.dien_giai || '',
      gia_tri: sign * num(r.tien), thue_suat: num(r.thue_suat), tien_thue: sign * num(r.tien3), ma_thue: r.ma_thue, nhom: r.nhom || 'chiu', status,
    };
  });

  const key = { ngay_ct0: r => r.ngay_hd, ngay_ct: r => r.ngay_ct, so_ct0: r => r.so_hd }[sort] || (r => r.ngay_hd);
  rows.sort((a, b) => String(key(a)).localeCompare(String(key(b))) || a.line_id - b.line_id);
  const all = rows.length;
  const needle = String(q || '').trim().toLowerCase();
  const keep = r => (!trang_thai || (trang_thai === 'rasoat' ? r.status !== 'ok' : r.status === trang_thai))
    && (!ma_ct || r.ma_ct === String(ma_ct).toUpperCase())
    && (!needle || [r.ben_kia, r.mst, r.so_hd, r.ky_hieu, r.mat_hang, r.chung_tu].some(x => String(x || '').toLowerCase().includes(needle)));
  const filtered = trang_thai || needle || ma_ct;
  if (filtered) rows.splice(0, rows.length, ...rows.filter(keep));
  rows.forEach((r, i) => { r.stt = i + 1; });

  const sum = list => list.reduce((s, r) => s + r.tien_thue, 0);
  const flagged = rows.filter(r => r.status !== 'ok');
  const invoices = new Set(rows.map(r => `${r.ky_hieu}|${r.so_hd}|${r.ben_kia}`)).size;
  const totals = {
    so_hoa_don: invoices, gia_tri: rows.reduce((s, r) => s + r.gia_tri, 0), thue: sum(rows),
    thue_duoc_khau_tru: loai === 'in' ? sum(rows.filter(r => r.status === 'ok')) : sum(rows),
    thue_can_ra_soat: loai === 'in' ? sum(flagged) : 0, so_dong_can_ra_soat: flagged.length,
  };

  // reconcile with the ledger: tax account activity (debit for input VAT, credit for output VAT) vs. what the list captured
  const col = loai === 'in' ? 'tk_no' : 'tk_co';
  const ledger = (column, extra = '') => num(db.prepare(`SELECT COALESCE(SUM(tien), 0) AS v FROM so_cai WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi AND ${column} LIKE :tk ${extra}`)
    .get({ nam: Number(nam), lo: tuNgay, hi: denNgay, tk: `${taxAcct}%` }).v);
  const gl = ledger(col) - (loai === 'out' ? ledger('tk_no', "AND ma_ct = 'TL'") : 0);   // output VAT: credits less the debits made by sales returns
  // non-deductible input VAT was posted to cost, so it is not on the tax account of the ledger
  const onLedger = loai === 'in' ? sum(rows.filter(r => String(r.tk_thue || '').startsWith(taxAcct))) : totals.thue;
  const doiChieu = { tai_khoan: taxAcct, so_cai: gl, bang_ke: onLedger, chenh_lech: gl - onLedger, khop: Math.abs(gl - onLedger) < 0.5, loc: !!filtered };

  // warnings only (the return is not changed): invoices of one seller on one day that add up past the cash limit while part is paid in
  // cash, and cash payments of the debt (TK 331) of a seller whose invoices passed the limit. Whether these are summed is to be confirmed.
  const canhBaoTienMat = [];
  if (loai === 'in') {
    const fmtN = n => new Intl.NumberFormat('vi-VN').format(n);
    const byDay = new Map();
    for (const r of rows) {
      if (!r.so_hd || !(r.tien_thue > 0)) continue;
      const k = `${r.mst || r.ben_kia}|${r.ngay_hd}`;
      const g = byDay.get(k) || { ben: r.ben_kia, ngay: r.ngay_hd, tong: 0, tienMat: 0, loai: false, hd: new Set() };
      g.tong += r.gia_tri + r.tien_thue; g.hd.add(r.so_hd);
      if (String(r.tk_tt).startsWith('111')) g.tienMat += r.gia_tri + r.tien_thue;
      if (r.status === 'tien_mat') g.loai = true;
      byDay.set(k, g);
    }
    for (const g of byDay.values()) {
      if (g.hd.size > 1 && g.tienMat > 0 && !g.loai && g.tong >= cashLimit(g.ngay)) {
        canhBaoTienMat.push(`${g.ben || 'Người bán'}: ${g.hd.size} hóa đơn ngày ${g.ngay.split('-').reverse().join('/')} cộng ${fmtN(g.tong)} đồng, trong đó ${fmtN(g.tienMat)} trả tiền mặt. Nếu quy định cộng dồn các hóa đơn cùng ngày thì thuế không được khấu trừ.`);
      }
    }
    const debtObjects = new Map();
    for (const r of rows) if (r.ma_dt && String(r.tk_tt).startsWith('331') && r.so_hd && r.gia_tri + r.tien_thue >= cashLimit(r.ngay_hd)) debtObjects.set(r.ma_dt, r.ben_kia);
    for (const [ma, ten] of debtObjects) {
      const paid = num(db.prepare(`SELECT COALESCE(SUM(tien),0) AS v FROM so_cai WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi AND tk_no LIKE '331%' AND tk_co LIKE '111%' AND (ma_dt = :ma OR ma_dt2 = :ma)`)
        .get({ nam: Number(nam), lo: tuNgay, hi: denNgay, ma }).v);
      if (paid > 0) canhBaoTienMat.push(`${ten || ma}: có hóa đơn từ 5 triệu đồng ghi công nợ 331 và đã chi tiền mặt ${fmtN(paid)} đồng trả nợ trong kỳ. Nếu thanh toán hóa đơn đó bằng tiền mặt thì thuế GTGT không được khấu trừ.`);
    }
  }
  const label = { thieu_hd: 'thiếu số hóa đơn', thieu_mst: 'thiếu mã số thuế người bán', khong_khau_tru: 'thuế không được khấu trừ',
    tien_mat: 'từ 5 triệu đồng trở lên nhưng trả bằng tiền mặt (không được khấu trừ)' };
  const issues = flagged.slice(0, 20).map(r => ({
    ct_id: r.ct_id, ma_ct: r.ma_ct, line_id: r.line_id, status: r.status,
    text: `Hóa đơn ${[r.ky_hieu, r.so_hd].filter(Boolean).join('/') || r.chung_tu}${r.ben_kia ? ` (${r.ben_kia})` : ''} ${label[r.status]}. Thuế ${new Intl.NumberFormat('vi-VN').format(r.tien_thue)}.`,
  }));

  return { loai, tk: taxAcct, tu: tuNgay, den: denNgay, rows, totals: { ...totals, so_dong_tat_ca: all }, doi_chieu: doiChieu, issues, canh_bao_tien_mat: canhBaoTienMat };
}
