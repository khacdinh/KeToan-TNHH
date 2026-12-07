// Tờ khai thuế GTGT (Mẫu 01/GTGT) + phụ lục 01-1 / 01-2, saved per period, and XML export for HTKK.
import ExcelJS from 'exceljs';
import { HttpError } from './vouchers.js';
import { vatList } from './tax.js';

const num = n => Number(n) || 0;
const pad = n => String(n).padStart(2, '0');
const r0 = n => Math.round(num(n));

export function kyRange(kieu, nam, ky) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm không hợp lệ');
  if (kieu === 'M') {
    const m = Number(ky);
    if (!(m >= 1 && m <= 12)) throw new HttpError(400, 'Tháng phải từ 1 đến 12');
    return { code: `M${nam}-${pad(m)}`, lo: `${nam}-${pad(m)}-01`, hi: `${nam}-${pad(m)}-${pad(new Date(Number(nam), m, 0).getDate())}`, label: `${pad(m)}/${nam}`, tuThang: m, denThang: m };
  }
  if (kieu === 'Q') {
    const q = Number(ky);
    if (!(q >= 1 && q <= 4)) throw new HttpError(400, 'Quý phải từ 1 đến 4');
    const m1 = q * 3 - 2;
    const m2 = q * 3;
    return { code: `Q${nam}-${q}`, lo: `${nam}-${pad(m1)}-01`, hi: `${nam}-${pad(m2)}-${pad(new Date(Number(nam), m2, 0).getDate())}`, label: `${q}/${nam}`, tuThang: m1, denThang: m2 };
  }
  throw new HttpError(400, 'Kỳ kê khai chỉ nhận M (tháng) hoặc Q (quý)');
}

function previousKy(kieu, nam, ky) {
  const k = Number(ky);
  if (kieu === 'M') return k > 1 ? { nam: Number(nam), ky: k - 1 } : { nam: Number(nam) - 1, ky: 12 };
  return k > 1 ? { nam: Number(nam), ky: k - 1 } : { nam: Number(nam) - 1, ky: 4 };
}

/**
 * Carry-forward for [22]: [43] of the previous period's saved return; if that period was never saved it is computed on the fly
 * (without manual inputs). For the first period of a year it is the debit balance of TK 133 brought forward in the opening balances.
 */
function carryForward(db, kieu, nam, ky) {
  const prev = previousKy(kieu, nam, ky);
  const saved = db.prepare('SELECT ket_qua FROM to_khai WHERE loai = ? AND ky = ? ORDER BY so_lan ASC LIMIT 1').get('GTGT', kyRange(kieu, prev.nam, prev.ky).code);
  if (saved) return { value: num(JSON.parse(saved.ket_qua).ct43), nguon: 'to_khai_truoc' };
  if (prev.nam !== Number(nam)) {
    const open = db.prepare('SELECT COALESCE(SUM(du_no),0) - COALESCE(SUM(du_co),0) AS v FROM du_dau_tk WHERE nam = ? AND tk LIKE ?').get(Number(nam), '133%');
    return { value: Math.max(0, r0(open.v)), nguon: 'so_du_dau_ky' };
  }
  return { value: tinhToKhaiGtgt(db, { kieu, nam: prev.nam, ky: prev.ky, nhap: {} }).chi_tieu.ct43, nguon: 'tinh_ky_truoc' };
}

/**
 * A supplementary return of the previous period that changed its [43]: the difference is not pushed back into [22] (the filed
 * return stays the base); it is suggested for the current period as [38] (more tax left to deduct) or [37] (less).
 */
function goiYDieuChinh(db, kieu, nam, ky) {
  const prev = previousKy(kieu, nam, ky);
  const rows = db.prepare('SELECT so_lan, ket_qua FROM to_khai WHERE loai = ? AND ky = ? ORDER BY so_lan').all('GTGT', kyRange(kieu, prev.nam, prev.ky).code);
  if (rows.length < 2) return null;
  const delta = r0(num(JSON.parse(rows[rows.length - 1].ket_qua).ct43) - num(JSON.parse(rows[0].ket_qua).ct43));
  if (!delta) return null;
  return { ky_truoc: kyRange(kieu, prev.nam, prev.ky).label, so_lan: rows[rows.length - 1].so_lan, chenh_lech_ct43: delta, ct37: delta < 0 ? -delta : 0, ct38: delta > 0 ? delta : 0 };
}

const MANUAL = ['ct37', 'ct38', 'ct39', 'ct40b', 'ct42'];

// ------------------------------------------------------------------ VAT reduction appendix
// Nghị quyết 204/2025/QH15 + Nghị định 174/2025/NĐ-CP (01/7/2025 – 31/12/2026): goods and services taxed at 10% are invoiced at 8%.
// The seller lists them on "Mẫu số 01 – Phụ lục giảm thuế GTGT" (Phụ lục III of the decree) sent with the 01/GTGT.
// Columns of the form: value before VAT (1), rate set by law (2), rate after reduction (3), VAT reduced (4) = (1) × [(2) − (3)].
// The column layout is taken from the published form as understood; check it against the decree before filing.
export const CAN_CU_GIAM_THUE = 'Mẫu số 01 – Phụ lục giảm thuế GTGT (Phụ lục III kèm theo Nghị định 174/2025/NĐ-CP, Nghị quyết 204/2025/QH15)';
const REDUCED_RATE = { 8: 10 };   // rate on the invoice → rate set by law

/** Output lines invoiced at a reduced rate, one row per invoice line and grouped by goods/service name. Sales returns stay negative. */
export function phuLucGiamThue(outRows) {
  const rows = outRows.filter(r => r.nhom === 'chiu' && REDUCED_RATE[r.thue_suat]);
  const chiTiet = rows.map((r, i) => {
    const qd = REDUCED_RATE[r.thue_suat];
    return {
      stt: i + 1, ct_id: r.ct_id, chung_tu: r.chung_tu, ky_hieu: r.ky_hieu, so_hd: r.so_hd, ngay_hd: r.ngay_hd, ben_kia: r.ben_kia, mst: r.mst,
      mat_hang: r.mat_hang, gia_tri: r0(r.gia_tri), ts_quy_dinh: qd, ts_sau_giam: r.thue_suat, tien_thue: r0(r.tien_thue),
      thue_duoc_giam: r0(r.gia_tri * (qd - r.thue_suat) / 100),
    };
  });
  const groups = new Map();
  for (const r of chiTiet) {
    const key = `${r.mat_hang.trim().toLowerCase()}|${r.ts_quy_dinh}|${r.ts_sau_giam}`;
    const g = groups.get(key) || { mat_hang: r.mat_hang.trim(), ts_quy_dinh: r.ts_quy_dinh, ts_sau_giam: r.ts_sau_giam, so_dong: 0, gia_tri: 0 };
    g.so_dong += 1; g.gia_tri += r.gia_tri;
    groups.set(key, g);
  }
  const theoMatHang = [...groups.values()].map((g, i) => ({ stt: i + 1, ...g, thue_duoc_giam: r0(g.gia_tri * (g.ts_quy_dinh - g.ts_sau_giam) / 100) }));
  const total = (list, f) => list.reduce((s, r) => s + r[f], 0);
  // lines whose VAT on the invoice is not value × reduced rate (more than 1 đồng off): the invoice may carry the wrong rate
  const lech = chiTiet.filter(r => Math.abs(r.tien_thue - r.gia_tri * r.ts_sau_giam / 100) > 1);
  return {
    can_cu: CAN_CU_GIAM_THUE,
    chi_tiet: chiTiet, theo_mat_hang: theoMatHang,
    gia_tri: total(chiTiet, 'gia_tri'),
    thue_duoc_giam: total(chiTiet, 'thue_duoc_giam'),
    thue_duoc_giam_gop: total(theoMatHang, 'thue_duoc_giam'),
    dong_lech_thue: lech.length,
  };
}

/**
 * Compute the VAT return. `nhap` carries the taxpayer's manual indicators ([37] [38] [39] [40b] [42]) and optional overrides
 * of [22] (`ct22`) and the "no activity" flag ([21]).
 */
export function tinhToKhaiGtgt(db, { kieu = 'M', nam, ky, nhap = {} }) {
  const per = kyRange(kieu, nam, ky);
  const query = { nam: Number(nam), tu: per.lo, den: per.hi };
  const vin = vatList(db, { ...query, loai: 'in' });
  const vout = vatList(db, { ...query, loai: 'out' });
  const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);
  const out = vout.rows;
  const cat = {
    khongChiu: out.filter(r => r.nhom === 'khong_chiu'),
    t0: out.filter(r => r.nhom === 'chiu' && r.thue_suat === 0),
    t5: out.filter(r => r.nhom === 'chiu' && r.thue_suat === 5),
    t10: out.filter(r => r.nhom === 'chiu' && r.thue_suat !== 0 && r.thue_suat !== 5),
    khongTinh: out.filter(r => r.nhom === 'khong_tinh'),
  };
  const giamThue = phuLucGiamThue(out);
  const otherRates = cat.t10.filter(r => r.thue_suat !== 10 && !REDUCED_RATE[r.thue_suat]);
  const gt = rows => r0(sum(rows, r => r.gia_tri));
  const th = rows => r0(sum(rows, r => r.tien_thue));
  const man = Object.fromEntries(MANUAL.map(k => [k, Math.max(0, r0(nhap[k]))]));

  const carry = nhap.ct22 !== undefined && nhap.ct22 !== '' ? { value: Math.max(0, r0(nhap.ct22)), nguon: 'nhap_tay' } : carryForward(db, kieu, nam, ky);
  const ct = {};
  ct.ct22 = carry.value;
  ct.ct23 = r0(vin.totals.gia_tri);
  ct.ct24 = r0(vin.totals.thue);
  ct.ct25 = r0(vin.totals.thue_duoc_khau_tru);
  ct.ct26 = gt(cat.khongChiu);
  ct.ct29 = gt(cat.t0);
  ct.ct30 = gt(cat.t5); ct.ct31 = th(cat.t5);
  ct.ct32 = gt(cat.t10); ct.ct33 = th(cat.t10);
  ct.ct32a = gt(cat.khongTinh);
  ct.ct27 = ct.ct29 + ct.ct30 + ct.ct32 + ct.ct32a;
  ct.ct28 = ct.ct31 + ct.ct33;
  ct.ct34 = ct.ct26 + ct.ct27;
  ct.ct35 = ct.ct28;
  ct.ct36 = ct.ct35 - ct.ct25;
  const goiY = goiYDieuChinh(db, kieu, nam, ky);
  const apDung = !!(goiY && nhap.ap_dung_goi_y);
  ct.ct37 = man.ct37 + (apDung ? goiY.ct37 : 0); ct.ct38 = man.ct38 + (apDung ? goiY.ct38 : 0); ct.ct39 = man.ct39;
  const net = ct.ct36 - ct.ct22 + ct.ct37 - ct.ct38 - ct.ct39;
  ct.ct40a = Math.max(0, net);
  ct.ct40b = Math.min(man.ct40b, ct.ct40a);
  ct.ct40 = ct.ct40a - ct.ct40b;
  ct.ct41 = Math.max(0, -net);
  ct.ct42 = Math.min(man.ct42, ct.ct41);
  ct.ct43 = ct.ct41 - ct.ct42;
  ct.ct21 = nhap.ct21 === true || (!vin.rows.length && !out.length && !r0(num(db.prepare('SELECT COUNT(*) AS n FROM ct WHERE nam = ? AND ngay_ct BETWEEN ? AND ?').get(Number(nam), per.lo, per.hi).n)));

  const warnings = [];
  const links = [];   // links[i] = screen that lists the lines behind warnings[i] (or null), so the UI can offer "Xem chi tiết"
  const warn = (text, href = null) => { warnings.push(text); links.push(href); };
  const listIn = `#/tax/in?tu=${per.lo}&den=${per.hi}`;
  const listOut = `#/tax/out?tu=${per.lo}&den=${per.hi}`;
  const vnd = n => new Intl.NumberFormat('vi-VN').format(n);
  if (giamThue.chi_tiet.length) warn(`Có ${giamThue.chi_tiet.length} dòng bán ra thuế suất 8% (thuế suất theo quy định 10%): đã gộp vào [32]/[33] và kê ở Phụ lục giảm thuế GTGT, số thuế được giảm ${vnd(giamThue.thue_duoc_giam)}. Gửi phụ lục kèm tờ khai.`);
  if (giamThue.dong_lech_thue) warn(`${giamThue.dong_lech_thue} dòng bán ra 8% có tiền thuế khác giá trị × 8% quá 1 đồng: kiểm tra lại thuế suất trên hóa đơn.`, `${listOut}&thue_suat=8`);
  if (otherRates.length) warn(`Có ${otherRates.length} dòng bán ra thuế suất khác 5%/8%/10%: đang gộp vào chỉ tiêu [32]/[33]. Hãy kiểm tra cách kê khai theo văn bản đang áp dụng.`, listOut);
  if (goiY && !apDung) warn(`Tờ khai bổ sung lần ${goiY.so_lan} của kỳ ${goiY.ky_truoc} làm [43] thay đổi ${vnd(goiY.chenh_lech_ct43)}: [22] vẫn lấy theo tờ khai chính. Gợi ý điều chỉnh ${goiY.ct38 ? `[38] = ${vnd(goiY.ct38)}` : `[37] = ${vnd(goiY.ct37)}`} ở kỳ này (bấm áp dụng gợi ý).`);
  if (goiY && apDung) warn(`Đã áp dụng gợi ý từ tờ khai bổ sung kỳ ${goiY.ky_truoc}: ${goiY.ct38 ? `[38] +${vnd(goiY.ct38)}` : `[37] +${vnd(goiY.ct37)}`}.`);
  if (man.ct40b > ct.ct40a) warn('[40b] lớn hơn [40a] nên đã được giới hạn bằng [40a].');
  if (man.ct42 > ct.ct41) warn('[42] lớn hơn [41] nên đã được giới hạn bằng [41].');
  const cashRows = vin.rows.filter(r => r.status === 'tien_mat');
  const otherFlagged = vin.rows.filter(r => r.status !== 'ok' && r.status !== 'tien_mat');
  if (cashRows.length) warn(`${cashRows.length} dòng mua vào thuộc hóa đơn từ 5 triệu đồng trở lên (gồm thuế) trả bằng tiền mặt (TK 111): thuế ${vnd(cashRows.reduce((s, r) => s + r.tien_thue, 0))} không được khấu trừ nên không tính vào [25] (Luật thuế GTGT 2024, từ 01/7/2025). Nếu thực tế đã chuyển khoản, sửa tài khoản thanh toán thành 112 hoặc 331.`, `${listIn}&loc=rasoat`);
  if (otherFlagged.length) warn(`${otherFlagged.length} dòng mua vào cần rà soát (thiếu số hóa đơn / mã số thuế): thuế ${vnd(otherFlagged.reduce((s, r) => s + r.tien_thue, 0))} chưa được tính vào [25].`, `${listIn}&loc=rasoat`);
  if (!vin.doi_chieu.khop) warn(`Thuế đầu vào theo bảng kê khác sổ cái TK ${vin.doi_chieu.tai_khoan}: chênh lệch ${new Intl.NumberFormat('vi-VN').format(vin.doi_chieu.chenh_lech)}.`, listIn);
  if (!vout.doi_chieu.khop) warn(`Thuế đầu ra theo bảng kê khác sổ cái TK ${vout.doi_chieu.tai_khoan}: chênh lệch ${new Intl.NumberFormat('vi-VN').format(vout.doi_chieu.chenh_lech)}.`, listOut);
  // vouchers saved before the input/output check: output VAT on a payment (Dr expense / Cr 33311) or input VAT on a receipt
  const wrongOut = out.filter(r => ['PC', 'BN', 'NM', 'CP'].includes(r.ma_ct));
  if (wrongOut.length) warn(`${wrongOut.length} dòng trên phiếu chi / báo nợ / mua hàng dùng mã thuế ĐẦU RA (${[...new Set(wrongOut.map(r => r.chung_tu))].slice(0, 5).join(', ')}): thuế bị ghi Có 33311 thay vì Nợ 1331. Mở từng chứng từ, chọn mã thuế đầu vào (I08, I10…) rồi lưu lại.`, `${listOut}`);
  const wrongIn = vin.rows.filter(r => ['PT', 'BC', 'HD'].includes(r.ma_ct));
  if (wrongIn.length) warn(`${wrongIn.length} dòng trên phiếu thu / báo có / hóa đơn bán dùng mã thuế ĐẦU VÀO (${[...new Set(wrongIn.map(r => r.chung_tu))].slice(0, 5).join(', ')}). Mở từng chứng từ, chọn mã thuế đầu ra (O08, O10…) rồi lưu lại.`, `${listIn}`);
  for (const w of vin.canh_bao_tien_mat || []) warn(w, `${listIn}&loc=rasoat`);
  const emptyOut = out.filter(r => !r.so_hd).length;
  if (emptyOut) warn(`${emptyOut} dòng bán ra chưa có số hóa đơn.`, listOut);

  const phuLuc1 = [
    ['1', 'Hàng hóa, dịch vụ bán ra không chịu thuế GTGT', cat.khongChiu],
    ['2', 'Hàng hóa, dịch vụ bán ra chịu thuế suất 0%', cat.t0],
    ['3', 'Hàng hóa, dịch vụ bán ra chịu thuế suất 5%', cat.t5],
    ['4', 'Hàng hóa, dịch vụ bán ra chịu thuế suất 10%', cat.t10],
    ['5', 'Hàng hóa, dịch vụ bán ra không tính thuế', cat.khongTinh],
  ].map(([stt, ten, rows]) => ({ stt, ten, rows, gia_tri: gt(rows), thue: th(rows) }));
  const okIn = vin.rows.filter(r => r.status === 'ok');
  const badIn = vin.rows.filter(r => r.status !== 'ok');
  const phuLuc2 = [
    ['1', 'Hàng hóa, dịch vụ mua vào đủ điều kiện khấu trừ thuế', okIn],
    ['2', 'Hàng hóa, dịch vụ mua vào không đủ điều kiện khấu trừ', badIn],
  ].map(([stt, ten, rows]) => ({ stt, ten, rows, gia_tri: gt(rows), thue: th(rows) }));

  return {
    kieu, nam: Number(nam), ky: Number(ky), ky_code: per.code, ky_label: per.label, tu: per.lo, den: per.hi,
    chi_tieu: ct, nhap: { ...man, ct22: nhap.ct22 ?? '', ct21: !!nhap.ct21, ap_dung_goi_y: !!nhap.ap_dung_goi_y }, goi_y_dieu_chinh: goiY, ct22_nguon: carry.nguon, canh_bao: warnings, canh_bao_lien_ket: links,
    phu_luc_01_1: phuLuc1, phu_luc_01_2: phuLuc2, phu_luc_giam_thue: giamThue,
    doi_chieu: { mua_vao: vin.doi_chieu, ban_ra: vout.doi_chieu },
  };
}

// ------------------------------------------------------------------ persistence
export function luuToKhai(db, { kieu = 'M', nam, ky, nhap = {}, so_lan = 0, trang_thai = 'nhap' }) {
  const data = tinhToKhaiGtgt(db, { kieu, nam, ky, nhap });
  if (!['nhap', 'da_ke_khai'].includes(trang_thai)) throw new HttpError(400, 'Trạng thái không hợp lệ');
  const code = data.ky_code;
  db.prepare(`INSERT INTO to_khai (loai, ky, so_lan, nhap, ket_qua, trang_thai) VALUES ('GTGT', ?, ?, ?, ?, ?)
    ON CONFLICT (loai, ky, so_lan) DO UPDATE SET nhap = excluded.nhap, ket_qua = excluded.ket_qua, trang_thai = excluded.trang_thai, updated_at = datetime('now')`)
    .run(code, Number(so_lan), JSON.stringify(data.nhap), JSON.stringify(data.chi_tieu), trang_thai);
  return { ...data, so_lan: Number(so_lan), trang_thai };
}

export function getToKhai(db, { kieu = 'M', nam, ky, so_lan = 0 }) {
  const per = kyRange(kieu, nam, ky);
  const saved = db.prepare('SELECT * FROM to_khai WHERE loai = ? AND ky = ? AND so_lan = ?').get('GTGT', per.code, Number(so_lan));
  const nhap = saved ? JSON.parse(saved.nhap) : {};
  const data = tinhToKhaiGtgt(db, { kieu, nam, ky, nhap });
  if (saved) {      // the books changed after the return was saved: say so, the filed figures are no longer what the books show
    const old = JSON.parse(saved.ket_qua || '{}');
    const diff = Object.keys(data.chi_tieu).filter(k => typeof data.chi_tieu[k] === 'number' && old[k] !== undefined && Math.round(old[k]) !== Math.round(data.chi_tieu[k]));
    if (diff.length) {
      data.canh_bao.unshift(`Số liệu hiện tại khác tờ khai đã lưu ở ${diff.length} chỉ tiêu (${diff.slice(0, 8).map(k => `[${k.slice(2)}]`).join(', ')}): chứng từ của kỳ đã được sửa sau khi lưu. Nếu đã nộp tờ khai, lập tờ khai bổ sung.`);
      data.canh_bao_lien_ket.unshift(null);
    }
  }
  return { ...data, so_lan: Number(so_lan), trang_thai: saved?.trang_thai || 'chua_luu', da_luu: !!saved, cap_nhat: saved?.updated_at || null };
}

export function listToKhai(db) {
  return db.prepare('SELECT id, loai, ky, so_lan, trang_thai, updated_at FROM to_khai ORDER BY ky DESC, so_lan').all();
}

export function xoaToKhai(db, id) {
  const r = db.prepare('DELETE FROM to_khai WHERE id = ?').run(id);
  if (!r.changes) throw new HttpError(404, 'Không tìm thấy tờ khai');
}

// ------------------------------------------------------------------ Excel of the VAT reduction appendix
/** Workbook of the VAT reduction appendix of one period. `gop` = one row per goods/service name instead of one per invoice line. */
export async function xuatExcelGiamThue(data, company = {}, { gop = false } = {}) {
  const pl = data.phu_luc_giam_thue;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'tnhh-clone';
  const ws = wb.addWorksheet('PL giảm thuế GTGT');
  const cols = gop
    ? [['STT', 'stt', 6], ['Tên hàng hóa, dịch vụ', 'mat_hang', 48], ['Số dòng hóa đơn', 'so_dong', 14]]
    : [['STT', 'stt', 6], ['Ký hiệu HĐ', 'ky_hieu', 12], ['Số HĐ', 'so_hd', 10], ['Ngày HĐ', 'ngay', 12], ['Người mua', 'ben_kia', 32], ['MST người mua', 'mst', 15], ['Tên hàng hóa, dịch vụ', 'mat_hang', 40]];
  cols.push(['Giá trị HHDV chưa có thuế GTGT (1)', 'gia_tri', 20], ['Thuế suất theo quy định (2)', 'ts_qd', 14], ['Thuế suất sau giảm (3)', 'ts_sg', 14], ['Thuế GTGT được giảm (4) = (1) × [(2) − (3)]', 'thue_duoc_giam', 22]);
  ws.columns = cols.map(([, key, width]) => ({ key, width }));
  const span = cols.length;
  const line = (text, opts = {}) => {
    const row = ws.addRow([text]);
    ws.mergeCells(row.number, 1, row.number, span);
    row.getCell(1).alignment = { horizontal: opts.center ? 'center' : 'left', wrapText: true };
    if (opts.bold) row.font = { bold: true, size: opts.size || 11 };
    return row;
  };
  line('PHỤ LỤC GIẢM THUẾ GIÁ TRỊ GIA TĂNG', { center: true, bold: true, size: 14 });
  line(`(Kèm theo tờ khai thuế GTGT mẫu 01/GTGT – ${pl.can_cu})`, { center: true });
  line(`Kỳ tính thuế: ${data.kieu === 'M' ? 'tháng' : 'quý'} ${data.ky_label}`, { center: true });
  line(`Tên người nộp thuế: ${company.ten_dvcs || ''}`);
  line(`Mã số thuế: ${company.ma_thue || ''}`);
  line('I. Hàng hóa, dịch vụ bán ra trong kỳ được giảm thuế GTGT', { bold: true });
  const head = ws.addRow(cols.map(([label]) => label));
  head.font = { bold: true };
  head.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF8' } }; c.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }; });
  const list = gop ? pl.theo_mat_hang : pl.chi_tiet;
  for (const r of list) {
    ws.addRow({ ...r, ngay: dmy(r.ngay_hd), ts_qd: `${r.ts_quy_dinh}%`, ts_sg: `${r.ts_sau_giam}%` });
  }
  const tot = ws.addRow({ [cols[1][1]]: 'Tổng cộng', gia_tri: pl.gia_tri, thue_duoc_giam: gop ? pl.thue_duoc_giam_gop : pl.thue_duoc_giam });
  tot.font = { bold: true };
  ws.eachRow(row => row.eachCell(c => { if (typeof c.value === 'number') c.numFmt = '#,##0'; }));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ------------------------------------------------------------------ HTKK XML
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dmy = iso => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/**
 * Build the XML of the return in the HTKK element layout (HSoThueDTu / HSoKhaiThue / TTinChung / CTieuTKhaiChinh / PLuc).
 * NOTE: the element names follow the HTKK export as far as it could be reconstructed; it has not been validated against
 * the Tổng cục Thuế schema or imported into HTKK. Check it in HTKK before filing.
 */
export function toHtkkXml(db, data, company = {}, extra = {}) {
  const ct = data.chi_tieu;
  const tag = (name, value) => `<${name}>${esc(value)}</${name}>`;
  const ctKeys = ['ct22', 'ct23', 'ct24', 'ct25', 'ct26', 'ct27', 'ct28', 'ct29', 'ct30', 'ct31', 'ct32', 'ct32a', 'ct33', 'ct34', 'ct35', 'ct36', 'ct37', 'ct38', 'ct39', 'ct40a', 'ct40b', 'ct40', 'ct41', 'ct42', 'ct43'];
  const kieuKy = data.kieu === 'M' ? 'M' : 'Q';
  const first = data.kieu === 'M' ? `${pad(data.ky)}/${data.nam}` : `${data.ky}/${data.nam}`;
  const detail = (rows, kind) => rows.map((r, i) => `<ChiTiet>${tag('STT', i + 1)}${tag('kyHieuMauHDon', r.ky_hieu.slice(0, 1))}${tag('kyHieuHDon', r.ky_hieu.slice(1))}${tag('soHDon', r.so_hd)}${tag('ngayHDon', dmy(r.ngay_hd))}`
    + `${tag(kind === 'out' ? 'tenNMua' : 'tenNBan', r.ben_kia)}${tag(kind === 'out' ? 'mstNMua' : 'mstNBan', r.mst)}${tag('matHang', r.mat_hang)}${tag('dsoBanChuaThue', r2(r.gia_tri))}${tag('thueGTGT', r2(r.tien_thue))}${tag('ghiChu', '')}</ChiTiet>`).join('');
  const r2 = n => Math.round(num(n));
  const pl1 = data.phu_luc_01_1.map(g => `<Nhom>${tag('STT', g.stt)}${tag('tenNhom', g.ten)}${detail(g.rows, 'out')}${tag('tongDsoBanChuaThue', g.gia_tri)}${tag('tongThueGTGT', g.thue)}</Nhom>`).join('');
  // VAT reduction appendix: the element names below are NOT taken from HTKK (no sample export was available); they only carry
  // the figures. If HTKK refuses the file, remove this block and type the appendix in HTKK from the Excel export.
  const gt = data.phu_luc_giam_thue;
  const plGiam = gt && gt.chi_tiet.length
    ? `<PL_GiamThue_GTGT>${gt.chi_tiet.map(r => `<ChiTiet>${tag('STT', r.stt)}${tag('tenHHDV', r.mat_hang)}${tag('giaTriHHDV', r.gia_tri)}${tag('thueSuatTheoQuyDinh', r.ts_quy_dinh)}${tag('thueSuatSauGiam', r.ts_sau_giam)}${tag('thueGTGTDuocGiam', r.thue_duoc_giam)}</ChiTiet>`).join('')}`
      + `${tag('tongGiaTriHHDV', gt.gia_tri)}${tag('tongThueGTGTDuocGiam', gt.thue_duoc_giam)}</PL_GiamThue_GTGT>`
    : '';
  const pl2 = data.phu_luc_01_2.map(g => `<Nhom>${tag('STT', g.stt)}${tag('tenNhom', g.ten)}${detail(g.rows, 'in')}${tag('tongGTriChuaThue', g.gia_tri)}${tag('tongThueGTGT', g.thue)}</Nhom>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<HSoThueDTu xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<HSoKhaiThue id="ID_1">
<TTinChung>
<TTinDVu>${tag('maDVu', 'HTKK')}${tag('tenDVu', 'HTKK')}${tag('pbanDVu', '')}${tag('ttinNhaCCapDVu', 'Master Business (tnhh-clone)')}</TTinDVu>
<TTinTKhaiThue>
<TKhaiThue>${tag('maTKhai', '01')}${tag('tenTKhai', 'TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (Mẫu số 01/GTGT)')}${tag('moTaBMau', '')}${tag('pbanTKhaiXML', '')}${tag('loaiTKhai', data.so_lan ? 'B' : 'C')}${tag('soLan', data.so_lan || 0)}
<KyKKhaiThue>${tag('kieuKy', kieuKy)}${tag('kyKKhai', first)}${tag('kyKKhaiTuNgay', dmy(data.tu))}${tag('kyKKhaiDenNgay', dmy(data.den))}${tag('kyKKhaiTuThang', first)}${tag('kyKKhaiDenThang', first)}</KyKKhaiThue>
${tag('maCQTNoiNop', extra.maCqt || '')}${tag('tenCQTNoiNop', extra.tenCqt || '')}${tag('ngayLapTKhai', new Date().toISOString().slice(0, 10))}${tag('nguoiKy', extra.nguoiKy || '')}${tag('ngayKy', '')}
</TKhaiThue>
<NNT>${tag('mst', company.ma_thue || '')}${tag('tenNNT', company.ten_dvcs || '')}${tag('dchiNNT', company.dia_chi || '')}${tag('phuongXa', '')}${tag('tenHuyenNNT', company.quan_vat || '')}${tag('tenTinhNNT', company.tp_vat || '')}${tag('dthoaiNNT', company.tel || '')}${tag('faxNNT', company.fax || '')}${tag('emailNNT', company.email || '')}</NNT>
</TTinTKhaiThue>
</TTinChung>
<CTieuTKhaiChinh>
${ct.ct21 ? tag('ct21', '1') : ''}${ctKeys.map(k => tag(k, ct[k])).join('\n')}
</CTieuTKhaiChinh>
<PLuc>
<PL01_1_GTGT>${pl1}</PL01_1_GTGT>
<PL01_2_GTGT>${pl2}</PL01_2_GTGT>
${plGiam}</PLuc>
</HSoKhaiThue>
</HSoThueDTu>
`;
}

