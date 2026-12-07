// Nhập hóa đơn điện tử: read e-invoice XML files (format of Quyết định 1450/QĐ-TCT under Nghị định 123/2020 and
// Thông tư 78/2021, as downloaded from hoadondientu.gdt.gov.vn) and turn them into journal vouchers (PK).
// A purchase invoice becomes Dr <expense / stock account> + Dr 1331 / Cr 331 (or 111/112); a sales invoice
// Dr 131 (or 111/112) / Cr 5113 + Cr 33311. One voucher line per VAT rate, with the invoice data the VAT lists need.
// The XML is read with a small tag reader (no dependency); only the data part (DLHDon) is used, signatures are ignored.
import { tx } from '../db.js';
import { HttpError, createVoucher } from './vouchers.js';

const num = v => {
  const s = String(v ?? '').trim();
  if (!s) return 0;
  // XML numbers use "." as decimal separator; some issuers group digits ("1.234.567", "1,234,567", "1.234.567,5"). A number that
  // cannot be read is an error: reading it as 0 would post an invoice with a wrong amount.
  const neg = s.startsWith('-');
  const u = neg ? s.slice(1) : s;
  let t;
  if (/^\d+(\.\d+)?$/.test(u)) t = u;                                           // plain, "." = decimal point
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(u)) t = u.replace(/\./g, '').replace(',', '.');   // 1.234.567 / 1.234.567,5
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(u)) t = u.replace(/,/g, '');       // 1,234,567 / 1,234,567.5
  else if (/^\d+,\d{1,2}$/.test(u)) t = u.replace(',', '.');                    // 1234,5
  else throw new HttpError(400, `Không đọc được số trong hóa đơn: "${s}"`);
  return neg ? -Number(t) : Number(t);
};
const nhomFromItems = items => {
  const by = new Map();
  for (const it of items) {
    const r = rateOf(it.thue_suat);
    const g = by.get(r.text) || { ...r, tien: 0, thue: 0 };
    g.tien += (it.tinh_chat === 3 ? -1 : 1) * it.thanh_tien;                    // TChat 3 = chiết khấu thương mại: reduces the value
    by.set(r.text, g);
  }
  return [...by.values()].map(g => ({ ...g, thue: g.rate == null ? 0 : Math.round(g.tien * g.rate / 100) }));
};
const decode = s => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16)))
  .replace(/&amp;/g, '&').trim();
/** Inner XML of the first <tag ...>...</tag> (namespace prefixes ignored), or ''. */
const block = (xml, tag) => {
  const m = new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`).exec(xml || '');
  return m ? m[1] : '';
};
const blocks = (xml, tag) => [...String(xml || '').matchAll(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'g'))].map(m => m[1]);
const text = (xml, tag) => decode(block(xml, tag));
const mstOf = s => String(s || '').replace(/[^0-9A-Za-z-]/g, '').toUpperCase();

/** VAT rate text of the invoice → { rate, nhom }: "8%" → 8, "KCT" (không chịu thuế), "KKKNT" (không kê khai, không nộp). */
function rateOf(s) {
  const t = String(s || '').trim().toUpperCase();
  if (!t || t === 'KCT') return { rate: 0, nhom: 'khong_chiu', text: 'KCT' };
  if (t === 'KKKNT') return { rate: 0, nhom: 'khong_tinh', text: 'KKKNT' };
  const n = Number(t.replace('%', '').replace(',', '.'));
  // a rate that cannot be read ("KHAC:3.5%") must not become "không chịu thuế" while its tax amount is still posted
  return Number.isFinite(n) ? { rate: n, nhom: 'chiu', text: `${n}%` } : { rate: null, nhom: 'loi', text: t };
}

/** Parse one e-invoice XML document. Throws HttpError(400) when it is not one. */
export function parseInvoiceXml(xml, fileName = '') {
  const data = block(xml, 'DLHDon') || block(xml, 'HDon');
  const tt = block(data, 'TTChung');
  const nd = block(data, 'NDHDon');
  if (!tt || !nd) throw new HttpError(400, `${fileName || 'File'}: không phải file XML hóa đơn điện tử (thiếu TTChung / NDHDon)`);
  const ban = block(nd, 'NBan'); const mua = block(nd, 'NMua');
  const items = blocks(block(nd, 'DSHHDVu'), 'HHDVu').map(it => ({
    tinh_chat: Number(text(it, 'TChat')) || 1, ten: text(it, 'THHDVu'), dvt: text(it, 'DVTinh'), so_luong: num(text(it, 'SLuong')),
    don_gia: num(text(it, 'DGia')), thanh_tien: num(text(it, 'ThTien')), thue_suat: text(it, 'TSuat'),
  }));
  const ttoan = block(nd, 'TToan');
  // totals per VAT rate: from the invoice's own summary when present, otherwise added up from the item lines
  let nhom = blocks(block(ttoan, 'THTTLTSuat'), 'LTSuat').map(g => ({ ...rateOf(text(g, 'TSuat')), tien: num(text(g, 'ThTien')), thue: num(text(g, 'TThue')) }));
  if (!nhom.length) nhom = nhomFromItems(items);
  const tong_tien = num(text(ttoan, 'TgTCThue')) || nhom.reduce((s, g) => s + g.tien, 0);
  const tong_thue = num(text(ttoan, 'TgTThue')) || nhom.reduce((s, g) => s + g.thue, 0);
  const tong_tt = num(text(ttoan, 'TgTTTBSo')) || tong_tien + tong_thue;
  const so = text(tt, 'SHDon');
  const mau = text(tt, 'KHMSHDon');
  const ky_hieu = text(tt, 'KHHDon');
  const ngay = text(tt, 'NLap').slice(0, 10);
  if (!so || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)) throw new HttpError(400, `${fileName || 'File'}: thiếu số hoặc ngày lập hóa đơn`);
  const goods = items.filter(it => it.tinh_chat !== 4 && it.ten).map(it => it.ten);   // TChat 4 = ghi chú, diễn giải
  return {
    file: fileName, mau, ky_hieu, so, ngay, tien_te: text(tt, 'DVTTe') || 'VND', ty_gia: num(text(tt, 'TGia')) || 1,
    loai_hd: text(tt, 'THDon'), ma_cqt: decode(block(xml, 'MCCQT')),
    ban: { ten: text(ban, 'Ten'), mst: mstOf(text(ban, 'MST')), dia_chi: text(ban, 'DChi') },
    mua: { ten: text(mua, 'Ten'), mst: mstOf(text(mua, 'MST')), dia_chi: text(mua, 'DChi'), ho_ten: text(mua, 'HVTNMHang') },
    nhom, tong_tien, tong_thue, tong_tt,
    mat_hang: goods.length > 1 ? `${goods[0]} và ${goods.length - 1} mặt hàng khác` : goods[0] || '',
    so_mat_hang: items.length,
  };
}

// ---- JSON as shown by hoadondientu.gdt.gov.vn (Tra cứu hóa đơn): the list answer { datas: [...] } or one invoice's detail.
// The portal lets you look at invoices without downloading the XML; the same data travels as JSON.
// tthai (trạng thái hóa đơn): 1 mới, 2 thay thế, 3 điều chỉnh, 4 đã bị thay thế, 5 đã bị điều chỉnh, 6 đã bị hủy.
const TTHAI = { 1: 'Hóa đơn mới', 2: 'Hóa đơn thay thế', 3: 'Hóa đơn điều chỉnh', 4: 'Đã bị thay thế', 5: 'Đã bị điều chỉnh', 6: 'Đã bị hủy' };
const money = v => Math.round(Number(v) || 0);
/** Portal times are UTC ("2026-11-02T17:00:00Z" is 03/11/2026 in Vietnam). */
const vnDate = v => {
  const t = Date.parse(v || '');
  return Number.isFinite(t) ? new Date(t + 7 * 3600e3).toISOString().slice(0, 10) : String(v || '').slice(0, 10);
};

/** One invoice object of the portal JSON → the same shape as parseInvoiceXml, plus what its status means for posting. */
export function parseInvoiceJson(d, fileName = '') {
  if (!d || typeof d !== 'object' || d.shdon === undefined || !d.nbmst) throw new HttpError(400, `${fileName || 'JSON'}: không phải dữ liệu hóa đơn của hoadondientu.gdt.gov.vn (thiếu số hóa đơn / MST người bán)`);
  const items = (Array.isArray(d.hdhhdvu) ? d.hdhhdvu : []).map(it => ({ tinh_chat: Number(it.tchat) || 1, ten: String(it.ten || '').trim(), thanh_tien: money(it.thtien), thue_suat: it.ltsuat || it.tsuat || '' }));
  let nhom = (Array.isArray(d.thttltsuat) ? d.thttltsuat : []).filter(g => g && g.tsuat !== undefined)
    .map(g => ({ ...rateOf(g.tsuat), tien: money(g.thtien), thue: money(g.tthue) }));
  if (!nhom.length) nhom = nhomFromItems(items);          // no summary by rate in the portal answer: add up the item lines
  const tong_tien = money(d.tgtcthue) || nhom.reduce((a, g) => a + g.tien, 0);
  const tong_thue = money(d.tgtthue) || nhom.reduce((a, g) => a + g.thue, 0);
  const goods = items.filter(it => it.tinh_chat !== 4 && it.ten).map(it => it.ten);
  const tthai = Number(d.tthai) || 1;
  const goc = d.shdgoc ? `${d.khmshdgoc || ''}${d.khhdgoc || ''}-${d.shdgoc}` : '';
  const hd = {
    file: fileName, mau: String(d.khmshdon ?? ''), ky_hieu: String(d.khhdon || ''), so: String(d.shdon), ngay: vnDate(d.tdlap),
    tien_te: d.dvtte || 'VND', ty_gia: Number(d.tgia) || 1, loai_hd: d.thdon || d.tlhdon || '', ma_cqt: d.mhdon || '',
    ban: { ten: String(d.nbten || ''), mst: mstOf(d.nbmst), dia_chi: String(d.nbdchi || '') },
    mua: { ten: String(d.nmten || d.nmtnmua || ''), mst: mstOf(d.nmmst), dia_chi: String(d.nmdchi || ''), ho_ten: String(d.nmtnmua || '') },
    nhom, tong_tien, tong_thue, tong_tt: money(d.tgtttbso) || tong_tien + tong_thue,
    mat_hang: goods.length > 1 ? `${goods[0]} và ${goods.length - 1} mặt hàng khác` : goods[0] || '',
    so_mat_hang: items.length, tthai, tinh_trang: TTHAI[tthai] || '',
  };
  // what the status means: cancelled / replaced invoices are not declared; an adjustment carries only the difference
  if (tthai === 6) hd.bo_qua = 'Hóa đơn đã bị hủy: không kê khai';
  else if (tthai === 4) hd.bo_qua = 'Hóa đơn đã bị thay thế: nhập hóa đơn thay thế thay cho hóa đơn này';
  else if (tthai === 3 && !hd.nhom.some(g => g.tien || g.thue) && !tong_tien && !tong_thue) hd.bo_qua = `Điều chỉnh thông tin cho HĐ ${goc}, không có số tiền`;
  else if (tthai === 3) { hd.xem_lai = true; hd.luu_y = `Hóa đơn điều chỉnh cho HĐ ${goc}: kiểm tra tăng hay giảm trước khi nhập (giảm thì số tiền phải âm)`; }
  else if (tthai === 2 && goc) hd.luu_y = `Thay thế HĐ ${goc}`;
  else if (tthai === 5) hd.luu_y = 'Đã có hóa đơn điều chỉnh: nhập cả hóa đơn điều chỉnh';
  return hd;
}

/** One chosen file / pasted text → the invoices in it (an XML file holds one; the portal JSON may hold many). */
export function parseInvoiceFile(content, fileName = '') {
  const t = String(content || '').replace(/^﻿/, '').trim();
  if (!/^[[{]/.test(t)) return [parseInvoiceXml(t, fileName)];
  let j;
  try { j = JSON.parse(t); } catch { throw new HttpError(400, `${fileName || 'JSON'}: nội dung JSON không đọc được (dán thiếu hoặc thừa ký tự?)`); }
  const list = Array.isArray(j) ? j : Array.isArray(j?.datas) ? j.datas : [j];
  if (!list.length) throw new HttpError(400, `${fileName || 'JSON'}: không có hóa đơn nào (datas rỗng)`);
  return list.map((d, i) => parseInvoiceJson(d, list.length > 1 ? `${fileName || 'JSON'} #${i + 1}` : fileName));
}

/** Object code for a counterparty: its tax code (digits, '-' dropped), or a code from the name when it has none. */
const objectCode = p => (p.mst ? p.mst.replace(/-/g, '') : `KH${String(Math.abs([...p.ten].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))).slice(0, 8)}`).slice(0, 16);

/**
 * Read the files and tell, for each invoice: purchase or sale (by comparing with the company's tax code), whether it
 * is already in the books (same invoice number, series and counterparty tax code), and the counterparty object.
 */
export function xemTruocHoaDon(db, files) {
  if (!Array.isArray(files) || !files.length) throw new HttpError(400, 'Chưa chọn file XML / JSON hóa đơn');
  const invoices = files.flatMap(f => {
    try { return parseInvoiceFile(String(f.xml ?? f.text ?? ''), f.name); } catch (ex) { return [{ error: ex.message, file: f.name }]; }
  });
  if (invoices.length > 500) throw new HttpError(400, 'Mỗi lần nhập tối đa 500 hóa đơn');
  const plain = m => String(m || '').replace(/-/g, '');
  let company = mstOf(db.prepare('SELECT ma_thue FROM dvcs LIMIT 1').get()?.ma_thue || '');
  // company tax code not filled in yet: the company is the party found on every invoice of the batch (the seller of
  // every invoice in a "bán ra" list, the buyer in a "mua vào" list). One invoice alone names two parties: no guess.
  let doan = ''; let khongDoan = '';
  const parsed = invoices.filter(x => !x.error);
  if (!company && parsed.length) {
    const first = parsed[0];
    const cands = [...new Set([first.ban.mst, first.mua.mst].map(plain).filter(Boolean))]
      .filter(m => parsed.every(x => plain(x.ban.mst) === m || plain(x.mua.mst) === m));
    if (cands.length === 1) { doan = cands[0]; company = doan; }
    else if (cands.length === 2) khongDoan = `không biết công ty là người bán (${first.ban.mst}) hay người mua (${first.mua.mst}). Hãy khai MST, hoặc nhập cùng lúc thêm hóa đơn có đối tác khác để phần mềm tự nhận ra`;
  }
  const exists = db.prepare(`SELECT c.ma_ct, c.so_ct FROM ct_ct l JOIN ct c ON c.id = l.ct_id LEFT JOIN dm_dt d ON d.ma_dt = COALESCE(NULLIF(l.ma_dt,''), c.ma_dt)
    WHERE ltrim(l.so_ct0, '0') = ltrim(?, '0') AND (l.so_seri0 IN (?, ?) OR l.so_seri0 = '' OR ? = '')
      AND (replace(upper(COALESCE(NULLIF(l.ma_dtgtgt,''), d.ma_so_thue, '')), '-', '') = ? OR ? = '') LIMIT 1`);
  const seen = new Set();
  return invoices.map(hd => {
    if (hd.error) return { file: hd.file, trang_thai: 'loi', ghi_chu: hd.error };
    try {
      const huong = company && plain(hd.mua.mst) === plain(company) ? 'mua'
        : company && plain(hd.ban.mst) === plain(company) ? 'ban' : '';
      const doiTac = huong === 'ban' ? hd.mua : hd.ban;
      const key = `${hd.ban.mst}|${hd.ky_hieu}|${hd.so}`;
      const dup = seen.has(key); seen.add(key);
      const mstKey = doiTac.mst.replace(/-/g, '');
      // the series may have been typed with or without the form number in front ("1K26TAF" or "K26TAF")
      const found = exists.get(hd.so, hd.ky_hieu, `${hd.mau}${hd.ky_hieu}`, hd.ky_hieu, mstKey, mstKey);
      const ma_dt = objectCode(doiTac);
      const obj = db.prepare('SELECT ma_dt, ten_dt FROM dm_dt WHERE ma_dt = ? OR (ma_so_thue <> \'\' AND replace(upper(ma_so_thue), \'-\', \'\') = ?) LIMIT 1').get(ma_dt, mstKey);
      let trang_thai = 'moi'; let ghi_chu = '';
      if (!company) { trang_thai = 'loi'; ghi_chu = `Chưa khai mã số thuế công ty (Hệ thống › Thông tin đơn vị): ${khongDoan || 'không biết đây là hóa đơn mua vào hay bán ra'}`; }
      else if (!huong) { trang_thai = 'loi'; ghi_chu = `Hóa đơn không có MST công ty (${company}) ở người bán hay người mua`; }
      else if (found) { trang_thai = 'da_co'; ghi_chu = `Đã ghi sổ: ${found.ma_ct} ${found.so_ct}`; }
      else if (dup) { trang_thai = 'trung'; ghi_chu = 'Trùng với một file khác trong lần nhập này'; }
      else if (hd.bo_qua) { trang_thai = 'bo_qua'; ghi_chu = hd.bo_qua; }
      else if (hd.nhom.some(g => g.nhom === 'loi')) { trang_thai = 'loi'; ghi_chu = `Thuế suất không nhận ra (${hd.nhom.filter(g => g.nhom === 'loi').map(g => g.text).join(', ')}): nhập tay`; }
      else if (hd.nhom.some(g => g.tien < 0 || g.thue < 0)) {
        if (hd.tthai === 3) { ghi_chu = 'Hóa đơn điều chỉnh giảm: sẽ nhập thành dòng âm trên phiếu kế toán (tick chọn để nhập)'; }
        else { trang_thai = 'loi'; ghi_chu = 'Hóa đơn có số tiền âm không phải hóa đơn điều chỉnh: kiểm tra lại'; }
      }
      else if (hd.tien_te !== 'VND') { trang_thai = 'loi'; ghi_chu = `Hóa đơn ngoại tệ (${hd.tien_te}): nhập tay`; }
      else if (hd.luu_y) ghi_chu = hd.luu_y;
      return { ...hd, huong, doi_tac: doiTac, ma_dt: obj?.ma_dt || ma_dt, doi_tuong_moi: !obj, trang_thai, ghi_chu, mst_doan: doan };
    } catch (ex) {
      return { file: hd.file, trang_thai: 'loi', ghi_chu: ex.message };
    }
  });
}

/**
 * Create one PK voucher per selected invoice.
 * opts: { tk_mua: debit account for purchases (default 6428), tk_tt_mua: credit (331), tk_ban: credit for sales (5113),
 *         tk_tt_ban: debit (131) }; a row may carry its own tk / tk_tt to override.
 */
export function nhapHoaDon(db, files, opts = {}, user) {
  const preview = xemTruocHoaDon(db, files);
  const pick = new Set((opts.chon || []).map(String));
  const pickAll = !Array.isArray(opts.chon);          // no list sent = every new invoice; an empty list = none
  const accounts = { tk_mua: opts.tk_mua || '6428', tk_tt_mua: opts.tk_tt_mua || '331', tk_ban: opts.tk_ban || '5113', tk_tt_ban: opts.tk_tt_ban || '131' };
  const rowOpts = opts.dong || {};
  const taxes = db.prepare('SELECT * FROM dm_thue').all();
  const taxFor = (side, g) => taxes.find(t => t.loai_thue === side && (t.nhom || 'chiu') === g.nhom && (g.nhom !== 'chiu' || t.thue_suat === g.rate) && (side === 2 || t.khau_tru === 1));
  return tx(db, () => {
    const results = [];
    for (const hd of preview) {
      const id = `${hd.ban?.mst}|${hd.ky_hieu}|${hd.so}`;
      if (hd.trang_thai !== 'moi' || (!pickAll && !pick.has(id)) || (pickAll && hd.xem_lai)) { results.push({ id, so: hd.so, file: hd.file, trang_thai: hd.trang_thai === 'moi' ? 'bo_qua' : hd.trang_thai, ghi_chu: hd.ghi_chu }); continue; }
      // several invoices of the same new partner in one batch: create the object once
      if (hd.doi_tuong_moi && !db.prepare('SELECT 1 FROM dm_dt WHERE ma_dt = ?').get(hd.ma_dt)) {
        db.prepare('INSERT INTO dm_dt (ma_dt, ten_dt, dia_chi, ma_so_thue, loai_dt, is_active) VALUES (?,?,?,?,2,1)')
          .run(hd.ma_dt, (hd.doi_tac.ten || hd.ma_dt).slice(0, 200), (hd.doi_tac.dia_chi || '').slice(0, 255), hd.doi_tac.mst);
      }
      // one invoice that cannot be posted must not cancel the others: each runs in its own savepoint
      db.exec('SAVEPOINT hd_nhap');
      try {
      const side = hd.huong === 'mua' ? 1 : 2;
      const own = rowOpts[id] || {};
      const tk = own.tk || (side === 1 ? accounts.tk_mua : accounts.tk_ban);
      const tkTt = own.tk_tt || (side === 1 ? accounts.tk_tt_mua : accounts.tk_tt_ban);
      const lines = hd.nhom.filter(g => g.tien || g.thue).map(g => {
        const t = taxFor(side, g);
        if (!t) throw new HttpError(400, `Hóa đơn ${hd.so}: không có mã thuế cho thuế suất ${g.text}`);
        const invoice = { ma_thue: t.ma_thue, tien_nt3: g.thue, so_ct0: hd.so, ngay_ct0: hd.ngay, mau_ct0: hd.mau, so_seri0: hd.ky_hieu,
          ten_dtgtgt: hd.doi_tac.ten.slice(0, 200), ma_dtgtgt: hd.doi_tac.mst, ten_vt: hd.mat_hang.slice(0, 120), dien_giai: `HĐ ${hd.ky_hieu}-${hd.so} ${hd.mat_hang}`.slice(0, 120) };
        return side === 1
          ? { tk_no: tk, tk_co: tkTt, ma_dt: hd.ma_dt, tien_nt: g.tien, ...invoice }
          : { tk_no: tkTt, tk_co: tk, ma_dt: hd.ma_dt, tien_nt: g.tien, ...invoice };
      });
      const v = createVoucher(db, { ma_ct: 'PK', ngay_ct: hd.ngay, ma_dt: hd.ma_dt, nguon: '', dien_giai0: `${side === 1 ? 'Mua' : 'Bán'} theo HĐ ${hd.ky_hieu}-${hd.so} ${hd.doi_tac.ten}`.slice(0, 200), lines }, user);
      const canh_bao = [...(v.canh_bao || [])];
      const posted = lines.reduce((s, l) => s + l.tien_nt + l.tien_nt3, 0);
      if (Math.abs(posted - hd.tong_tt) > 1) canh_bao.push(`Tổng phiếu ${posted.toLocaleString('vi-VN')} khác tổng thanh toán trên hóa đơn ${hd.tong_tt.toLocaleString('vi-VN')} (chênh ${(hd.tong_tt - posted).toLocaleString('vi-VN')}: phí, phụ thu ngoài bảng thuế suất?). Kiểm tra và sửa phiếu.`);
      results.push({ id, so: hd.so, file: hd.file, trang_thai: 'da_nhap', ct: { id: v.id, so_ct: v.so_ct }, canh_bao });
      db.exec('RELEASE hd_nhap');
      } catch (ex) {
        db.exec('ROLLBACK TO hd_nhap'); db.exec('RELEASE hd_nhap');
        if (!(ex instanceof HttpError)) throw ex;
        results.push({ id, so: hd.so, file: hd.file, trang_thai: 'loi', ghi_chu: `Hóa đơn ${hd.so}: ${ex.message}` });
      }
    }
    return { ket_qua: results, so_nhap: results.filter(r => r.trang_thai === 'da_nhap').length };
  });
}
