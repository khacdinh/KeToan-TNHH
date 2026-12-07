import { h, clear, toast, fmt, moneyProps, wordsBar, trackDirty, confirmBox } from '../ui.js';
import { icon } from '../icons.js';
import { get, put, lookup } from '../api.js';
import { quickCreate, canCreateAccounts, addToDatalist } from './catalogs.js';

/** Budget (kế hoạch): one row per account with 12 monthly amounts; compared with actuals in the "KH so với TT" report. */
export async function keHoachPage(page, ctx) {
  const nam = ctx.state.year;
  const dirty = trackDirty(page, ctx);          // the shell asks before leaving with unsaved input
  const [accounts, existing] = await Promise.all([lookup('tk'), get(`/api/ke-hoach?nam=${nam}`)]);
  const rows = existing.map(r => ({ tk: r.tk, thang: r.thang.map(v => v || '') }));
  if (!rows.length) rows.push({ tk: '', thang: Array(12).fill('') });
  const acct = new Map(accounts.map(a => [a.tk, a]));
  const isAdmin = await canCreateAccounts();
  const tbody = h('tbody');
  const createAcct = async i => {
    const saved = await quickCreate('tk', rows[i].tk);
    if (!saved) return;
    accounts.push(saved); acct.set(saved.tk, saved); addToDatalist('kh-tk', saved.tk, saved.ten_tk);
    rows[i].tk = saved.tk; dirty.mark(); render();
    setTimeout(() => tbody.children[i]?.querySelector('input.num')?.focus());
  };
  const sums = h('div', { class: 'hint', style: 'text-align:right;padding:10px 16px' });
  const recalc = () => { sums.textContent = `Tổng kế hoạch năm: ${fmt(rows.reduce((s, r) => s + r.thang.reduce((a, v) => a + (Number(v) || 0), 0), 0))}`; };
  const render = () => {
    clear(tbody);
    rows.forEach((r, i) => tbody.append(h('tr', null,
      h('td', { class: 'stk1', style: 'min-width:130px;width:130px' }, h('input', { class: `cin${r.tk && !acct.has(r.tk) ? ' err' : ''}`, list: 'kh-tk', value: r.tk, style: 'font-weight:600', 'aria-label': `Tài khoản dòng ${i + 1}`, onkeydown: e => { if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); r.tk = e.target.value.trim(); if (isAdmin && r.tk && !acct.has(r.tk)) createAcct(i); } }, onchange: e => { r.tk = e.target.value.trim(); render(); } })),
      h('td', { class: 'stk2', style: 'min-width:220px;width:220px;color:var(--ink2)' }, acct.get(r.tk)?.ten_tk || (!r.tk ? '' : isAdmin
        ? h('button', { type: 'button', class: 'linkish', style: 'color:var(--bad)', title: `Thêm tài khoản ${r.tk} mới (F3)`, onclick: () => createAcct(i) }, `Chưa có tài khoản ${r.tk} · Thêm mới`)
        : 'Tài khoản không tồn tại · chỉ quản trị viên tạo được tài khoản')),
      ...r.thang.map((v, m) => h('td', { style: 'min-width:130px' }, h('input', { class: 'cin num', ...moneyProps(v, nv => { r.thang[m] = nv; recalc(); }), 'aria-label': `Tháng ${m + 1} dòng ${i + 1}` }))),
      h('td', null, h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Xóa dòng', onclick: async () => {
        const filled = r.tk || r.thang.some(v => Number(v));
        if (filled && !(await confirmBox(`Xóa dòng kế hoạch${r.tk ? ` của tài khoản ${r.tk}` : ''} khỏi bảng đang nhập? Bấm Lưu kế hoạch để áp dụng.`, 'Xóa dòng'))) return;
        rows.splice(i, 1); if (!rows.length) rows.push({ tk: '', thang: Array(12).fill('') }); dirty.mark(); render(); } }, icon('x', 12, 2.4))))));
    recalc();
  };
  const save = async () => {
    try { await put('/api/ke-hoach', { nam, rows: rows.filter(r => r.tk).map(r => ({ tk: r.tk, thang: r.thang.map(v => Number(v) || 0) })) }); dirty.clear(); toast('Đã lưu kế hoạch'); } catch (ex) { toast(ex.message, true); }
  };
  ctx.keys['Ctrl+Enter'] = save;
  wordsBar(page);
  page.append(
    h('datalist', { id: 'kh-tk' }, accounts.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Đầu kỳ › Kế hoạch'), h('h1', null, `Kế hoạch năm ${nam}`),
      h('div', { class: 'hint' }, 'Nhập kế hoạch doanh thu (TK 5, 7) hoặc chi phí (TK 6, 8) theo tài khoản và tháng. Tài khoản mẹ cộng gộp cả tài khoản con khi so sánh.')),
      h('a', { class: 'btn', href: '#/rep/ke-hoach' }, 'Xem so sánh'),
      h('button', { class: 'btn pri', type: 'button', onclick: save }, icon('save', 16), 'Lưu kế hoạch ', h('span', { class: 'kbd' }, 'Ctrl+Enter'))),
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { style: 'padding:12px 16px' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { rows.push({ tk: '', thang: Array(12).fill('') }); render(); } }, icon('plus', 14), 'Thêm tài khoản')),
      h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't grid', style: 'min-width:1960px' }, h('thead', null, h('tr', null, h('th', { class: 'stk1' }, 'Tài khoản'), h('th', { class: 'stk2' }, 'Tên tài khoản'), ...Array.from({ length: 12 }, (_, i) => h('th', { class: 'num' }, `Tháng ${i + 1}`)), h('th'))), tbody)), sums));
  render();
}
