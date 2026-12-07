import { h, fmt } from '../ui.js';
import { icon } from '../icons.js';
import { get, qs } from '../api.js';

const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const vn = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const dayDiff = (a, b) => Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);

/** Next monthly deadline on the 20th and the month it covers (the previous month). */
function monthlyDue(today) {
  let y = today.getFullYear();
  let m = today.getMonth() + 1;
  if (today.getDate() > 20) { m += 1; if (m > 12) { m = 1; y += 1; } }
  let py = y;
  let pm = m - 1;
  if (pm < 1) { pm = 12; py -= 1; }
  return { due: new Date(y, m - 1, 20), py, pm };
}
/** Provisional corporate tax: 30th of the month after each quarter. */
function quarterlyDue(today) {
  const cands = [];
  for (const y of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
    for (const q of [1, 2, 3, 4]) { const m = q * 3 + 1; cands.push({ due: m > 12 ? new Date(y + 1, 0, 30) : new Date(y, m - 1, 30), q, y }); }
  }
  return cands.sort((a, b) => a.due - b.due).find(c => dayDiff(c.due, today) >= 0);
}
function status(left) {
  if (left < 0) return { cls: 'bad', text: 'Quá hạn', label: `Quá ${-left} ngày` };
  if (left <= 7) return { cls: 'warn', text: 'Sắp đến hạn', label: left === 0 ? 'Hôm nay' : `Còn ${left} ngày` };
  return { cls: 'ok', text: 'Chưa đến hạn', label: `Còn ${left} ngày` };
}

const TILES = [
  ['Phiếu thu tiền mặt', 'cash', '#/voucher/PT/new'], ['Phiếu chi tiền mặt', 'cash', '#/voucher/PC/new'], ['Báo có ngân hàng', 'doc', '#/voucher/BC/new'], ['Báo nợ ngân hàng', 'doc', '#/voucher/BN/new'],
  ['Phiếu kế toán tổng hợp', 'doc', '#/voucher/PK/new'], ['Phiếu nhập mua', 'buy', '#/voucher/NM/new'], ['Hóa đơn bán hàng', 'sell', '#/voucher/HD/new'], ['Phiếu nhập kho', 'stock', '#/voucher/PN/new'],
  ['Phiếu xuất kho', 'stock', '#/voucher/PX/new'], ['Phiếu bù trừ công nợ', 'swap', '#/voucher/BT/new'], ['Tổng hợp cuối kỳ', 'bolt', '#/tonghop'], ['Bút toán khoá sổ', 'lock', '#/tonghop?buoc=ket_chuyen'],
];
const CATALOGS = [['Tài khoản', '#/accounts'], ['Đối tượng', '#/cat/dt'], ['Hợp đồng', '#/cat/hd'], ['Khoản mục phí', '#/cat/km'], ['Loại GD / Dạng NX', '#/cat/nx'], ['Biểu thuế GTGT', '#/cat/thue'], ['Bộ phận', '#/cat/bp'], ['Tỷ giá hạch toán', '#/cat/tte']];
export const REPORT_GROUPS = [
  { name: 'Thuế', items: [['Tờ khai thuế GTGT (01/GTGT)', '#/tokhai'], ['Bảng kê hóa đơn mua vào (TT119)', '#/tax/in'], ['Bảng kê hóa đơn bán ra (TT119)', '#/tax/out'], ['Thuế TNDN tạm tính', '#/rep/cit-provisional']] },
  { name: 'Sổ kế toán', items: [['Sổ nhật ký chung', '#/rep/general-journal'], ['Sổ chi tiết tài khoản', '#/rep/ledger'], ['Sổ quỹ tiền mặt', '#/rep/cashbook'], ['Sổ chi tiết công nợ', '#/rep/debt-detail']] },
  { name: 'Báo cáo tài chính', items: [['Bảng cân đối số phát sinh', '#/rep/trial-balance'], ['Bảng cân đối kế toán (B01-DN)', '#/rep/balance-sheet'], ['Kết quả kinh doanh (B02-DN)', '#/rep/income-statement'], ['Lưu chuyển tiền tệ (B03-DN)', '#/rep/cash-flow']] },
];

export async function homePage(page, ctx) {
  const today = new Date();
  const m = monthlyDue(today);
  const q = quarterlyDue(today);
  const [dash, dashNow] = await Promise.all([
    get(`/api/dashboard?${qs({ nam: m.py, thang: m.pm })}`).catch(() => null),
    get(`/api/dashboard?${qs({ nam: ctx.state.year })}`).catch(() => null),
  ]);

  const open = (label, href) => (href
    ? h('a', { class: 'btn sm', href }, label)
    : h('span', { class: 'hint', style: 'min-width:120px;text-align:center' }, 'Chưa có trong bản này'));
  const deadline = (title, sub, due, action) => {
    const st = status(dayDiff(due, today));
    return h('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:14px 20px;border-top:1px solid var(--line)' },
      h('div', { style: 'flex:1 1 280px;min-width:0' }, h('div', { style: 'font-weight:600' }, title), h('div', { class: 'hint' }, sub)),
      h('div', { style: 'text-align:right;min-width:112px' }, h('div', { style: 'font-weight:600;font-variant-numeric:tabular-nums' }, vn(due)), h('div', { class: 'hint' }, st.label)),
      h('span', { class: `chip ${st.cls}`, style: 'min-width:104px;justify-content:center' }, icon('clock', 13, 2.4), st.text),
      action);
  };
  const lastDay = new Date(m.py, m.pm, 0).getDate();
  const vatSub = dash ? `Bảng kê mua vào: ${dash.vat_vao.so_hoa_don} hóa đơn${dash.vat_vao.can_ra_soat ? `, ${dash.vat_vao.can_ra_soat} dòng cần rà soát` : ''}` : 'Bảng kê mua vào';

  const reminders = [];
  if (dash && dash.vat_vao.can_ra_soat) reminders.push([`${dash.vat_vao.can_ra_soat} dòng thuế mua vào tháng ${pad(m.pm)}/${m.py} cần rà soát trước hạn kê khai`, `#/tax/in?${qs({ loc: 'rasoat', tu: iso(m.py, m.pm, 1), den: iso(m.py, m.pm, new Date(m.py, m.pm, 0).getDate()) })}`]);
  if (dashNow) {
    if (dashNow.vat_vao.can_ra_soat) reminders.push([`${dashNow.vat_vao.can_ra_soat} dòng thuế mua vào cần rà soát (thiếu số hóa đơn hoặc mã số thuế)`, `#/tax/in?${qs({ loc: 'rasoat', tu: dashNow.tu, den: dashNow.den })}`]);
    if (!dashNow.vat_vao.doi_chieu_khop) reminders.push([`Thuế GTGT đầu vào tháng ${dashNow.thang}/${dashNow.nam} chưa khớp sổ cái TK 1331`, `#/tax/in?${qs({ tu: dashNow.tu, den: dashNow.den })}`]);
    if (!dashNow.so_du_dau.co_du_lieu) reminders.push([`Chưa nhập số dư đầu kỳ năm ${dashNow.nam}`, '#/opening']);
    else if (!dashNow.so_du_dau.can_doi) reminders.push([`Số dư đầu kỳ chưa cân đối (chênh ${fmt(dashNow.so_du_dau.chenh_lech)})`, '#/opening']);
    if (!dashNow.so_chung_tu_nam) reminders.push([`Chưa có chứng từ nào trong năm ${dashNow.nam}`, '#/voucher/PT/new']);
  }

  const deadlines = h('section', { class: 'card', style: 'overflow:hidden', 'aria-label': 'Lịch kê khai thuế' },
    h('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:18px 20px 12px' },
      h('div', { style: 'flex:1 1 260px' }, h('h2', null, 'Kỳ kê khai thuế sắp tới'), h('div', { class: 'hint' }, `Tính đến ngày ${vn(today)}`)),
      h('a', { class: 'btn sm', href: '#/reports' }, 'Mở báo cáo thuế')),
    deadline(`Tờ khai thuế GTGT tháng ${pad(m.pm)}/${m.py}`, vatSub, m.due, open('Lập tờ khai', `#/tokhai?${qs({ kieu: 'M', nam: m.py, ky: m.pm })}`)),
    deadline(`Tờ khai khấu trừ thuế TNCN tháng ${pad(m.pm)}/${m.py}`, 'Mẫu 02/KK-TNCN · chưa có trong bản này', m.due, open('Lập tờ khai', null)),
    deadline(`Tạm nộp thuế TNDN quý ${q.q}/${q.y}`, 'Số liệu lấy từ báo cáo kết quả kinh doanh', q.due, open('Xem TNDN tạm tính', `#/rep/cit-provisional?${qs({ quy: q.q })}`)));

  const tiles = h('section', { 'aria-label': 'Nhập chứng từ' },
    h('h2', { style: 'margin-bottom:10px' }, 'Nhập chứng từ'),
    // one compact row per voucher type: its name and the code used everywhere else (NM, PT…), the same links as before
    h('div', { class: 'tiles tiles-list' }, TILES.map(([name, ic, href]) => {
      const code = /#\/voucher\/([A-Z]+)\//.exec(href || '')?.[1];
      const inner = [icon(ic, 16), h('span', { class: 'tile-name' }, name), code ? h('span', { class: 'tile-code' }, code) : null];
      return href ? h('a', { class: 'tile', href }, ...inner) : h('div', { class: 'tile soon', title: 'Chưa có trong bản này' }, ...inner);
    })));

  const catalogs = h('section', { 'aria-label': 'Danh mục' },
    h('h2', { style: 'margin-bottom:10px' }, 'Danh mục'),
    h('div', { class: 'tiles tiles-list' },
      CATALOGS.map(([n, href]) => h('a', { class: 'tile', href }, icon('cat', 16), h('span', { class: 'tile-name' }, n)))));

  const reports = h('section', { class: 'card', 'aria-label': 'Báo cáo', style: 'padding:16px 8px 8px' },
    h('div', { style: 'display:flex;align-items:center;padding:0 12px 8px' }, h('h2', { style: 'flex:1' }, 'Báo cáo'), h('a', { class: 'btn sm', href: '#/reports' }, 'Tất cả')),
    REPORT_GROUPS.map(g => [
      h('h3', { style: 'margin:10px 12px 4px;font-size:12px;font-weight:600;color:var(--ink3)' }, g.name),
      ...g.items.map(([n, href]) => h('a', { class: 'rep', href }, icon('doc', 16), n)),
    ]));

  // Reminders are the only thing that needs action today, so they sit above everything else and only appear when there is something to do.
  const remind = reminders.length ? h('section', { class: 'card', style: 'overflow:hidden;border-color:var(--warn)', 'aria-label': 'Nhắc việc' },
    h('div', { style: 'display:flex;align-items:center;gap:10px;padding:10px 16px;background:var(--warn-soft);color:var(--warn)' },
      icon('bell', 16), h('h2', { style: 'flex:1;font-size:14px' }, 'Cần xử lý'), h('b', null, String(reminders.length))),
    reminders.map(([t, href]) => h('a', { class: 'reminder', href, style: 'padding:9px 16px' }, h('span', { style: 'flex:1' }, t), icon('chev', 16, 2)))) : null;

  page.append(h('h1', { class: 'sr-only' }, 'Trang chủ'), remind, h('div', { class: 'grid2' }, h('div', { class: 'main' }, deadlines, tiles, catalogs), h('div', { class: 'aside' }, reports)));
}
