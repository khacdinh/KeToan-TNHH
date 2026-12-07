// Printing. Vouchers print on their own A4 form (Thông tư 200/2014/TT-BTC mẫu 01-TT, 02-TT, 01-VT, 02-VT ...) in a hidden frame,
// every other page prints through printPage(), which sets the A4 page size and adds the company header.
import { h, fmt } from './ui.js';
import { get } from './api.js';

// ---------------------------------------------------------------- company header
let companyP;
const company = () => (companyP ??= get('/api/dvcs').catch(() => ({})));

/** Header shown only on paper: company name/address/tax code on the left, page title and period centred. */
export function printHead(title, sub) {
  const box = h('div', { class: 'print-head' });
  const subEl = h('div', { class: 'ph-sub' }, typeof sub === 'function' ? sub() : sub);
  if (typeof sub === 'function') window.addEventListener('beforeprint', () => { subEl.textContent = sub(); });   // sub may be a function so it follows the page's current period
  company().then(c => box.append(
    h('div', { class: 'ph-co' }, h('b', null, (c.ten_dvcs || '').toUpperCase()), h('div', null, c.dia_chi || ''), c.ma_thue ? h('div', null, `MST: ${c.ma_thue}`) : null),
    h('h1', null, title), subEl));
  return box;
}

/** Print the current page on A4. Wide pages (a table wider than portrait allows) switch to landscape. */
export function printPage({ landscape } = {}) {
  const wide = [...document.querySelectorAll('.page table')].some(t => t.scrollWidth > 760);
  const style = document.createElement('style');
  style.textContent = `@page { size: A4 ${(landscape ?? wide) ? 'landscape' : 'portrait'}; margin: 12mm 12mm 14mm; }`;
  document.head.append(style);
  const done = () => { style.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 120000);                      // afterprint is not fired by every browser
}

// ---------------------------------------------------------------- amount in words (Vietnamese)
const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n, full) {                       // full: a higher group exists, so write "không trăm" / "linh"
  const tram = Math.floor(n / 100); const chuc = Math.floor((n % 100) / 10); const dv = n % 10;
  const s = [];
  if (tram > 0 || full) s.push(`${D[tram]} trăm`);
  if (chuc > 1) { s.push(`${D[chuc]} mươi`); if (dv === 1) s.push('mốt'); else if (dv === 5) s.push('lăm'); else if (dv > 0) s.push(D[dv]); }
  else if (chuc === 1) { s.push('mười'); if (dv === 5) s.push('lăm'); else if (dv > 0) s.push(D[dv]); }
  else if (dv > 0) { if (tram > 0 || full) s.push('linh'); s.push(D[dv]); }
  return s.join(' ');
}
/** 1250000 -> "Một triệu hai trăm năm mươi nghìn đồng chẵn." */
export function docSo(value, unit = 'đồng') {
  const n = Math.round(Math.abs(Number(value) || 0));
  if (n === 0) return `Không ${unit}.`;
  const groups = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  const names = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i]) continue;
    parts.push(`${read3(groups[i], i < groups.length - 1)}${names[i] ? ` ${names[i]}` : ''}`);
  }
  const s = parts.join(' ');
  return `${s[0].toUpperCase()}${s.slice(1)} ${unit}${unit === 'đồng' ? ' chẵn' : ''}.`;
}

// ---------------------------------------------------------------- A4 form frame
const CSS = `
@page { size: A4 portrait; margin: 12mm 15mm 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 13pt/1.45 "Times New Roman", Times, serif; color: #000; background: #fff; }
.sheet { width: 100%; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; font-size: 11pt; }
.top .co { flex: 1 1 55%; } .top .co b { text-transform: uppercase; display: block; }
.top .mau { flex: 0 0 42%; text-align: center; font-size: 10pt; }
.top .mau b { font-size: 11pt; } .top .mau div { white-space: pre-line; }
h1 { text-align: center; font-size: 19pt; margin: 14px 0 0; text-transform: uppercase; letter-spacing: .02em; }
.date { text-align: center; font-style: italic; margin: 2px 0 8px; }
.no { margin-left: auto; width: 46%; font-size: 12pt; }
.no div { display: flex; justify-content: space-between; gap: 8px; }
.row { display: flex; gap: 6px; margin: 4px 0; align-items: baseline; }
.row .l { flex: 0 0 auto; } .row .v { flex: 1 1 auto; border-bottom: 1px dotted #000; min-height: 1.3em; padding: 0 2px; }
.row .v.nb { border: 0; font-weight: 700; flex: 0 0 auto; white-space: nowrap; margin-right: 18px; }
.words { font-style: italic; }
table.d { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 11.5pt; }
table.d th, table.d td { border: 1px solid #000; padding: 3px 6px; vertical-align: top; }
table.d th { text-align: center; font-weight: 700; }
table.d td.n { text-align: right; white-space: nowrap; } table.d td.c { text-align: center; }
table.d tr { break-inside: avoid; } table.d thead { display: table-header-group; }
table.d tfoot td { font-weight: 700; }
.sign { display: flex; justify-content: space-between; text-align: center; margin-top: 12px; break-inside: avoid; }
.sign > div { flex: 1 1 0; padding: 0 4px; } .sign b { display: block; }
.sign i { display: block; font-size: 10pt; } .sign .sp { height: 78px; }
.sign-date { text-align: right; font-style: italic; margin-top: 10px; padding-right: 8%; }
.note { font-size: 10.5pt; margin-top: 10px; }
`;

/** Renders `node` into a hidden frame sized for A4 and opens the print dialog. */
function printNode(node, title, landscape = false) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(frame);
  const d = frame.contentDocument;
  d.open();
  d.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title></title><style>${CSS}${landscape ? '@page { size: A4 landscape; }' : ''}</style></head><body></body></html>`);
  d.close();
  d.title = title;
  d.body.append(d.importNode(node, true));
  const w = frame.contentWindow;
  const cleanup = () => frame.remove();
  w.addEventListener('afterprint', cleanup);
  setTimeout(() => { w.focus(); w.print(); setTimeout(cleanup, 120000); }, 80);
}

const row = (label, value, cls = '') => h('div', { class: 'row' }, h('span', { class: 'l' }, label), h('span', { class: `v ${cls}` }, value || ''));
const dateLine = ngay => {
  const [y, m, d] = (ngay || '').split('-');
  return y ? `Ngày ${Number(d)} tháng ${Number(m)} năm ${y}` : 'Ngày ..... tháng ..... năm .......';
};
const sign = (...roles) => h('div', null, h('div', { class: 'sign-date' }, ''),
  h('div', { class: 'sign' }, roles.map(([role, note]) => h('div', null, h('b', null, role), h('i', null, note || '(Ký, họ tên)'), h('div', { class: 'sp' })))));
const unique = arr => [...new Set(arr.filter(Boolean))];

function top(co, mauSo, mauTitle) {
  return h('div', { class: 'top' },
    h('div', { class: 'co' }, h('b', null, `Đơn vị: ${co.ten_dvcs || '........................'}`), `Địa chỉ: ${co.dia_chi || '........................'}`, co.ma_thue ? h('div', null, `MST: ${co.ma_thue}`) : null),
    mauSo ? h('div', { class: 'mau' }, h('b', null, mauSo), h('div', null, mauTitle)) : null);
}
const TT200 = '(Ban hành theo Thông tư số 200/2014/TT-BTC\nngày 22/12/2014 của Bộ Tài chính)';

const money = n => (Number(n) ? fmt(n) : '');

// ---------------------------------------------------------------- voucher models
/** v: { ma_ct, so_ct, ngay_ct, ong_ba, dia_chi, ten_dt, ma_dt, dien_giai0, ct_di_kem, tk, ma_tte, ty_gia, tien, thue, lines: [{ tk_no, tk_co, dien_giai, tien, thue, ma_vt, ten_vt, dvt, so_luong, gia, ma_dt, ma_dt2 }] } */
function cashForm(co, v) {
  const isThu = v.ma_ct === 'PT';
  const tongTien = v.tien + v.thue;
  const noTk = isThu ? v.tk : unique(v.lines.map(l => l.tk_no)).join(', ');
  const coTk = isThu ? unique(v.lines.map(l => l.tk_co)).join(', ') : v.tk;
  const lyDo = v.dien_giai0 || unique(v.lines.map(l => l.dien_giai)).join('; ');
  const fx = v.ma_tte && v.ma_tte !== 'VND';
  return h('div', { class: 'sheet' },
    top(co, isThu ? 'Mẫu số 01 - TT' : 'Mẫu số 02 - TT', TT200),
    h('h1', null, isThu ? 'Phiếu thu' : 'Phiếu chi'),
    h('div', { class: 'date' }, dateLine(v.ngay_ct)),
    h('div', { class: 'no' }, h('div', null, h('span', null, 'Quyển số: .........'), h('span', null, `Số: ${v.so_ct}`)), h('div', null, h('span'), h('span', null, `Nợ: ${noTk}`)), h('div', null, h('span'), h('span', null, `Có: ${coTk}`))),
    row(isThu ? 'Họ và tên người nộp tiền:' : 'Họ và tên người nhận tiền:', v.ong_ba || v.ten_dt),
    row('Địa chỉ:', v.dia_chi),
    row(isThu ? 'Lý do nộp:' : 'Lý do chi:', lyDo),
    h('div', { class: 'row' }, h('span', { class: 'l' }, 'Số tiền:'), h('span', { class: 'v nb' }, `${fmt(tongTien)} ${v.ma_tte && !fx ? 'đồng' : ''}`.trim()),
      h('span', { class: 'l' }, '(Viết bằng chữ):'), h('span', { class: 'v words' }, docSo(tongTien))),
    h('div', { class: 'row' }, h('span', { class: 'l' }, 'Kèm theo:'), h('span', { class: 'v' }, v.ct_di_kem || ''), h('span', { class: 'l' }, 'Chứng từ gốc.')),
    v.lines.length > 1 || v.thue ? detailTable(v) : null,
    h('div', { class: 'sign-date' }, dateLine(v.ngay_ct)),
    h('div', { class: 'sign' }, [['Giám đốc', '(Ký, họ tên, đóng dấu)'], ['Kế toán trưởng'], [isThu ? 'Người nộp tiền' : 'Người nhận tiền'], ['Người lập phiếu'], ['Thủ quỹ']]
      .map(([role, note]) => h('div', null, h('b', null, role), h('i', null, note || '(Ký, họ tên)'), h('div', { class: 'sp' })))),
    h('div', { class: 'note' },
      row(isThu ? 'Đã nhận đủ số tiền (viết bằng chữ):' : 'Đã nhận đủ số tiền (viết bằng chữ):', docSo(tongTien), 'words'),
      fx ? row('+ Tỷ giá ngoại tệ:', `${fmt(v.ty_gia)} (${v.ma_tte})`) : null,
      fx ? row('+ Số tiền quy đổi:', `${fmt(tongTien)} đồng`) : null));
}

function detailTable(v, title = 'Chi tiết hạch toán') {
  return h('table', { class: 'd' },
    h('thead', null, h('tr', null, h('th', { style: 'width:30px' }, 'STT'), h('th', null, 'Diễn giải'), h('th', { style: 'width:62px' }, 'TK nợ'), h('th', { style: 'width:62px' }, 'TK có'), h('th', { style: 'width:110px' }, 'Số tiền'))),
    h('tbody', null, v.lines.flatMap((l, i) => [
      h('tr', null, h('td', { class: 'c' }, i + 1), h('td', null, l.dien_giai || v.dien_giai0 || '', l.ma_dt ? h('div', { style: 'font-size:10pt' }, `Đối tượng: ${l.ma_dt}${l.ma_dt2 ? ` → ${l.ma_dt2}` : ''}`) : null),
        h('td', { class: 'c' }, l.tk_no), h('td', { class: 'c' }, l.tk_co), h('td', { class: 'n' }, money(l.tien))),
      ...(l.thue ? [h('tr', null, h('td'), h('td', null, 'Thuế GTGT'), h('td', { class: 'c' }, l.tk_no3 || ''), h('td', { class: 'c' }, l.tk_co3 || ''), h('td', { class: 'n' }, money(l.thue)))] : []),
    ])),
    h('tfoot', null, h('tr', null, h('td', { colspan: 4, style: 'text-align:right' }, 'Cộng'), h('td', { class: 'n' }, fmt(v.tien + v.thue)))));
}

const BANK = { BC: ['Giấy báo Có', 'Có'], BN: ['Giấy báo Nợ', 'Nợ'] };
function bankForm(co, v) {
  const [title] = BANK[v.ma_ct];
  const tong = v.tien + v.thue;
  return h('div', { class: 'sheet' },
    top(co, null),
    h('h1', null, title),
    h('div', { class: 'date' }, `${dateLine(v.ngay_ct)} · Số: ${v.so_ct}`),
    row('Tài khoản tiền gửi ngân hàng (TK kế toán):', v.tk),
    row(v.ma_ct === 'BC' ? 'Đơn vị nộp tiền / chuyển đến:' : 'Đơn vị nhận tiền / chuyển đi:', v.ten_dt || v.ong_ba),
    row('Địa chỉ:', v.dia_chi),
    row('Nội dung:', v.dien_giai0),
    detailTable(v),
    row('Số tiền bằng chữ:', docSo(tong), 'words'),
    v.ma_tte && v.ma_tte !== 'VND' ? row('Ngoại tệ / tỷ giá:', `${v.ma_tte} · ${fmt(v.ty_gia)}`) : null,
    row('Chứng từ đi kèm:', v.ct_di_kem),
    h('div', { class: 'sign-date' }, dateLine(v.ngay_ct)),
    sign(['Giám đốc', '(Ký, họ tên, đóng dấu)'], ['Kế toán trưởng'], ['Người lập phiếu']));
}

const JOURNAL = { PK: 'Phiếu kế toán', BT: 'Phiếu bù trừ công nợ', TD: 'Chứng từ kế toán tự động' };
function journalForm(co, v) {
  return h('div', { class: 'sheet' },
    top(co, null),
    h('h1', null, JOURNAL[v.ma_ct] || 'Phiếu kế toán'),
    h('div', { class: 'date' }, `${dateLine(v.ngay_ct)} · Số: ${v.so_ct}`),
    v.ten_dt || v.ong_ba ? row('Đối tượng:', v.ten_dt || v.ong_ba) : null,
    row('Nội dung:', v.dien_giai0),
    detailTable(v),
    row('Số tiền bằng chữ:', docSo(v.tien + v.thue), 'words'),
    row('Chứng từ đi kèm:', v.ct_di_kem),
    h('div', { class: 'sign-date' }, dateLine(v.ngay_ct)),
    sign(['Giám đốc', '(Ký, họ tên, đóng dấu)'], ['Kế toán trưởng'], ['Người lập phiếu']));
}

const GOODS_TITLE = { PN: 'Phiếu nhập kho', NM: 'Phiếu nhập kho (mua hàng)', TP: 'Phiếu nhập kho thành phẩm', TL: 'Phiếu nhập kho hàng bán trả lại', CP: 'Chi phí mua hàng', PX: 'Phiếu xuất kho', HD: 'Hóa đơn bán hàng' };
function goodsForm(co, v) {
  const out = v.ma_ct === 'PX' || v.ma_ct === 'HD';
  const sales = v.ma_ct === 'HD';
  const tong = v.tien + v.thue;
  const mau = sales || v.ma_ct === 'CP' ? [null] : out ? ['Mẫu số 02 - VT', TT200] : ['Mẫu số 01 - VT', TT200];   // a sales invoice / purchase-cost slip has no warehouse form number
  const noCo = unique(v.lines.map(l => l.tk_no)).join(', ');
  const coTk = unique(v.lines.map(l => l.tk_co)).join(', ');
  const hasQty = v.ma_ct !== 'CP';
  return h('div', { class: 'sheet' },
    top(co, mau[0], mau[1]),
    h('h1', null, GOODS_TITLE[v.ma_ct] || 'Phiếu kho'),
    h('div', { class: 'date' }, dateLine(v.ngay_ct)),
    h('div', { class: 'no' }, h('div', null, h('span'), h('span', null, `Số: ${v.so_ct}`)), v.ma_ct === 'CP' ? null : h('div', null, h('span'), h('span', null, `Nợ: ${noCo}`)), v.ma_ct === 'CP' ? null : h('div', null, h('span'), h('span', null, `Có: ${coTk}`))),
    row(out ? (sales ? 'Họ và tên người mua hàng:' : 'Họ và tên người nhận hàng:') : 'Họ và tên người giao hàng:', v.ong_ba || v.ten_dt),
    row(sales ? 'Đơn vị mua hàng:' : 'Đơn vị:', v.ten_dt),
    row('Địa chỉ:', v.dia_chi),
    row(out && !sales ? 'Lý do xuất kho:' : 'Diễn giải:', v.dien_giai0),
    hasQty ? row(out ? 'Xuất tại kho:' : 'Nhập tại kho:', v.ma_kho) : null,
    h('table', { class: 'd' },
      h('thead', null, h('tr', null, h('th', { style: 'width:30px' }, 'STT'), h('th', null, hasQty ? 'Tên, nhãn hiệu, quy cách, phẩm chất vật tư, dụng cụ, sản phẩm, hàng hóa' : 'Nội dung'),
        ...(hasQty ? [h('th', { style: 'width:64px' }, 'Mã số'), h('th', { style: 'width:46px' }, 'ĐVT'), h('th', { style: 'width:70px' }, 'Số lượng'), h('th', { style: 'width:92px' }, 'Đơn giá')] : []), h('th', { style: 'width:110px' }, 'Thành tiền'))),
      h('tbody', null, v.lines.map((l, i) => h('tr', null, h('td', { class: 'c' }, i + 1), h('td', null, l.ten_vt || l.dien_giai || ''),
        ...(hasQty ? [h('td', { class: 'c' }, l.ma_vt), h('td', { class: 'c' }, l.dvt || ''), h('td', { class: 'n' }, l.so_luong ? fmt(l.so_luong) : ''), h('td', { class: 'n' }, l.gia ? fmt(l.gia) : '')] : []), h('td', { class: 'n' }, money(l.tien))))),
      h('tfoot', null,
        v.thue ? h('tr', null, h('td', { colspan: hasQty ? 6 : 2, style: 'text-align:right' }, 'Thuế GTGT'), h('td', { class: 'n' }, fmt(v.thue))) : null,
        h('tr', null, h('td', { colspan: hasQty ? 6 : 2, style: 'text-align:right' }, 'Cộng'), h('td', { class: 'n' }, out && !sales && !tong ? '' : fmt(tong))))),
    out && !sales && !tong ? h('div', { class: 'note' }, 'Giá trị xuất kho được tính theo bình quân gia quyền cuối tháng; xem trên sổ kho sau khi chạy tính giá vốn.') : row('Tổng số tiền (viết bằng chữ):', docSo(tong), 'words'),
    row('Số chứng từ gốc kèm theo:', v.ct_di_kem),
    h('div', { class: 'sign-date' }, dateLine(v.ngay_ct)),
    h('div', { class: 'sign' }, (out ? [['Người lập phiếu'], [sales ? 'Người mua hàng' : 'Người nhận hàng'], ['Thủ kho'], ['Kế toán trưởng'], ['Giám đốc', '(Ký, họ tên, đóng dấu)']]
      : [['Người lập phiếu'], ['Người giao hàng'], ['Thủ kho'], ['Kế toán trưởng']]).map(([role, note]) => h('div', null, h('b', null, role), h('i', null, note || '(Ký, họ tên)'), h('div', { class: 'sp' })))));
}

/** Print a voucher on its standard A4 form. */
export async function printVoucher(v) {
  const co = await company();
  const form = ['PT', 'PC'].includes(v.ma_ct) ? cashForm : BANK[v.ma_ct] ? bankForm : ['PK', 'BT', 'TD'].includes(v.ma_ct) ? journalForm : goodsForm;
  printNode(form(co, v), `${GOODS_TITLE[v.ma_ct] || JOURNAL[v.ma_ct] || (v.ma_ct === 'PT' ? 'Phiếu thu' : v.ma_ct === 'PC' ? 'Phiếu chi' : BANK[v.ma_ct]?.[0]) || 'Chứng từ'} ${v.so_ct}`);
}
