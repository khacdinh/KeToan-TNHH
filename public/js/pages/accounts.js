import { h, clear, toast, confirmBox, fmt, reqMark, watchRequired, setFieldError, checkRequired } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, put, del, invalidate } from '../api.js';
import { printPage, printHead } from '../print.js';

// Natural balance side of an account (informational; TT200 convention by first digit, with the usual exceptions)
const BOTH = new Set(['131', '331', '136', '336', '138', '338', '412', '413']);
const EXC = { 214: 'Có', 229: 'Có', 521: 'Nợ', 419: 'Nợ', 909: 'Nợ', 3331: 'Có' };
function nature(tk) {
  const root = tk.slice(0, 3);
  if (BOTH.has(root)) return 'Dư Nợ/Có';
  if (EXC[root]) return `Dư ${EXC[root]}`;
  return /^[1268]/.test(tk) ? 'Dư Nợ' : /^[3457]/.test(tk) ? 'Dư Có' : '';
}
const FLAGS = [['tk_dt', 'Đối tượng (công nợ)'], ['tk_nt', 'Ngoại tệ'], ['tk_km', 'Khoản mục phí'], ['tk_bp', 'Bộ phận'], ['tk_gt', 'Giá thành'], ['tk_sc', 'Tài khoản sổ cái']];
const TRACK = { tk_dt: 'Công nợ', tk_nt: 'Ngoại tệ', tk_km: 'Khoản mục', tk_bp: 'Bộ phận', tk_gt: 'Giá thành' };

export async function accountsPage(page, ctx) {
  const nam = ctx.state.year;
  const load = async () => {
    const [list, opening] = await Promise.all([get('/api/cat/tk?limit=5000').then(r => r.rows), get(`/api/opening?nam=${nam}`)]);
    const by = new Map(list.map(a => [a.tk, { ...a, kids: [], open: 0 }]));
    for (const a of by.values()) if (a.tk_me && by.has(a.tk_me)) by.get(a.tk_me).kids.push(a);
    for (const r of opening) {
      let cur = by.get(r.tk);
      const seen = new Set();
      while (cur && !seen.has(cur.tk)) { cur.open += (r.du_no || 0) - (r.du_co || 0); seen.add(cur.tk); cur = cur.tk_me ? by.get(cur.tk_me) : null; }
    }
    return { by, roots: [...by.values()].filter(a => !a.tk_me || !by.has(a.tk_me)).sort((a, b) => a.tk.localeCompare(b.tk)) };
  };
  let data = await load();
  const ui = { expanded: new Set(), q: '', filter: 'all', sel: null, mode: 'edit' };
  const tbody = h('tbody');
  const side = h('section', { class: 'card pad', 'aria-label': 'Chi tiết tài khoản' });
  const count = h('span', { class: 'hint' });

  const matches = a => {
    const q = ui.q.trim().toLowerCase();
    if (q && !(a.tk.startsWith(q) || a.ten_tk.toLowerCase().includes(q))) return false;
    if (ui.filter === 'dt') return a.tk_dt === 'C';
    if (ui.filter === 'nt') return a.tk_nt === 'C';
    return true;
  };
  const visible = () => {
    const out = [];
    if (ui.q.trim() || ui.filter !== 'all') {
      for (const a of [...data.by.values()].sort((x, y) => x.tk.localeCompare(y.tk))) if (matches(a)) out.push({ a, depth: 0, flat: true });
      return out;
    }
    const walk = (a, depth) => {
      out.push({ a, depth });
      if (a.kids.length && ui.expanded.has(a.tk)) for (const k of a.kids.sort((x, y) => x.tk.localeCompare(y.tk))) walk(k, depth + 1);
    };
    for (const r of data.roots) walk(r, 0);
    return out;
  };

  const renderTable = () => {
    clear(tbody);
    const rows = visible();
    count.textContent = `${data.by.size} tài khoản`;
    if (!rows.length) tbody.append(h('tr', null, h('td', { colspan: 5, class: 'empty' }, 'Không có tài khoản phù hợp')));
    for (const { a, depth, flat } of rows) {
      const isGroup = a.kids.length > 0;
      tbody.append(h('tr', { class: ui.sel === a.tk ? 'sel' : '', style: 'cursor:pointer', tabindex: '-1', 'data-tk': a.tk, onclick: () => select(a.tk) },
        h('td', { style: `padding-left:${12 + (flat ? 0 : depth * 22)}px;white-space:nowrap` },
          !flat && isGroup ? h('button', { class: 'treebtn', type: 'button', 'aria-label': ui.expanded.has(a.tk) ? 'Thu gọn' : 'Mở rộng', onclick: e => { e.stopPropagation(); toggle(a.tk); } }, icon(ui.expanded.has(a.tk) ? 'down' : 'chev', 14, 2.2)) : h('span', { style: 'display:inline-block;width:22px' }),
          h('b', { style: isGroup ? '' : 'font-weight:600' }, a.tk)),
        h('td', { style: isGroup ? 'font-weight:600' : '' }, a.ten_tk), h('td', { class: 'muted', style: 'white-space:nowrap' }, nature(a.tk)),
        h('td', { class: 'muted' }, Object.entries(TRACK).filter(([k]) => a[k] === 'C').map(([, t]) => t).join(', ')),
        h('td', { class: 'num' }, a.open ? fmt(Math.abs(a.open)) + (a.open < 0 ? ' (Có)' : '') : '—')));
    }
  };
  const toggle = tk => { if (ui.expanded.has(tk)) ui.expanded.delete(tk); else ui.expanded.add(tk); renderTable(); };

  const select = tk => { ui.sel = tk; ui.mode = 'edit'; renderTable(); renderSide(); };
  const startNew = () => { ui.sel = null; ui.mode = 'new'; renderTable(); renderSide(); side.querySelector('input')?.focus(); };

  const renderSide = () => {
    const isNew = ui.mode === 'new';
    const a = isNew ? { tk: '', ten_tk: '', ten_tk_eng: '', tk_me: '', tk_nt: 'K', tk_dt: 'K', tk_gt: 'K', tk_km: 'K', tk_bp: 'K', tk_sc: 'K', so_tk_nh: '', ten_nh: '', ten_tp_nh: '', kids: [] } : data.by.get(ui.sel);
    if (!a) { side.replaceChildren(h('div', { class: 'empty' }, 'Chọn một tài khoản để xem hoặc sửa')); return; }
    const f = {};
    const fld = (label, node, cls = '', required = false) => { if (required && !node.readOnly) watchRequired(node, label); return h('label', { class: `fld ${cls}` }, h('span', { class: 'lbl' }, label, required ? reqMark() : null), node); };
    const parent = a.tk_me ? data.by.get(a.tk_me) : null;
    const err = h('div', { class: 'banner bad', role: 'alert', hidden: true });
    const level = () => (f.tk.value.length || a.tk.length) <= 3 ? 1 : f.me.value ? 2 : 1;
    const body = [
      h('div', { style: 'display:flex;align-items:center;gap:10px' }, h('h2', { style: 'flex:1;font-size:17px' }, isNew ? 'Thêm tài khoản' : `Sửa tài khoản ${a.tk}`),
        isNew ? null : h('span', { class: `chip ${a.kids.length ? 'plain' : 'ok'}` }, a.kids.length ? 'Tài khoản tổng hợp' : [icon('check', 13, 2.4), 'Hạch toán được'])),
      err,
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' },
        fld('Mã tài khoản', (f.tk = h('input', { class: 'inp', value: a.tk, readOnly: !isNew, maxlength: 8, style: 'font-weight:600' })), '', true),
        fld('Tài khoản mẹ', (f.me = h('input', { class: 'inp', value: a.tk_me, readOnly: !isNew, placeholder: 'Trống nếu cấp 1', title: parent ? parent.ten_tk : '' })))),
      fld('Tên tài khoản', (f.ten = h('input', { class: 'inp', value: a.ten_tk, maxlength: 64 })), '', true),
      fld('Tên tiếng Anh', (f.eng = h('input', { class: 'inp', value: a.ten_tk_eng, maxlength: 64 }))),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' },
        fld('Số dư', h('input', { class: 'inp', readOnly: true, value: nature(a.tk) || '—' })), fld('Cấp', h('input', { class: 'inp', readOnly: true, value: String(level()) }))),
      h('div', { class: 'hint' }, 'Mã chỉ gồm chữ A–Z và số 0–9, viết hoa, không trùng. Tài khoản đã có phát sinh không đổi được mã.'),
      h('div', { class: 'lbl', style: 'margin-top:4px' }, 'Theo dõi chi tiết theo'),
      ...FLAGS.map(([k, t]) => h('label', { class: 'chk' }, (f[k] = h('input', { type: 'checkbox', checked: a[k] === 'C' })), t)),
      /^112/.test(a.tk) ? h('div', { style: 'display:grid;gap:12px' }, fld('Số TK ngân hàng', (f.stk = h('input', { class: 'inp', value: a.so_tk_nh }))), fld('Tên ngân hàng', (f.nh = h('input', { class: 'inp', value: a.ten_nh }))), fld('Tỉnh/TP ngân hàng', (f.tp = h('input', { class: 'inp', value: a.ten_tp_nh })))) : null,
      h('div', { style: 'display:flex;gap:8px;margin-top:4px' },
        h('button', { class: 'btn pri', type: 'button', style: 'flex:1', onclick: async () => {
          err.hidden = true;
          const missing = checkRequired([{ name: 'tk', label: 'Mã tài khoản', el: f.tk }, { name: 'ten_tk', label: 'Tên tài khoản', el: f.ten }].filter(x => !x.el.readOnly));
          if (missing.length) { err.hidden = false; err.replaceChildren(icon('warn', 18), h('span', null, `Chưa lưu: cần nhập ${missing.map(x => x.label.toLowerCase()).join(', ')}`)); return; }
          const payload = { tk: f.tk.value.trim().toUpperCase(), tk_me: f.me.value.trim().toUpperCase(), ten_tk: f.ten.value.trim(), ten_tk_eng: f.eng.value.trim(),
            so_tk_nh: f.stk?.value ?? a.so_tk_nh, ten_nh: f.nh?.value ?? a.ten_nh, ten_tp_nh: f.tp?.value ?? a.ten_tp_nh };
          for (const [k] of FLAGS) payload[k] = f[k].checked ? 'C' : 'K';
          try {
            if (isNew) await post('/api/cat/tk', payload); else await put(`/api/cat/tk/${encodeURIComponent(a.tk)}`, payload);
            invalidate('tk');
            data = await load();
            if (payload.tk_me) ui.expanded.add(payload.tk_me);
            toast('Đã lưu tài khoản');
            select(payload.tk);
          } catch (ex) {
            err.hidden = false; err.replaceChildren(icon('warn', 18), h('span', null, ex.message));
            // point at the box the server is complaining about
            const el = /^Mã |mã tài khoản|đã tồn tại/i.test(ex.message) ? f.tk : /^Tên |tên tài khoản/i.test(ex.message) ? f.ten : /mẹ/i.test(ex.message) ? f.me : null;
            if (el && !el.readOnly) { setFieldError(el, ex.message); el.focus(); }
          }
        } }, icon('save', 16), 'Lưu'),
        isNew ? null : h('button', { class: 'btn danger', type: 'button', onclick: async () => {
          if (!(await confirmBox(`Xóa tài khoản ${a.tk}?`, 'Xóa'))) return;
          try { await del(`/api/cat/tk/${encodeURIComponent(a.tk)}`); invalidate('tk'); data = await load(); ui.sel = null; renderTable(); renderSide(); toast('Đã xóa tài khoản'); } catch (ex) { toast(ex.message, true); }
        } }, 'Xóa')),
    ];
    side.replaceChildren(h('div', { style: 'display:flex;flex-direction:column;gap:14px' }, body));
  };

  const move = delta => {
    const rows = visible();
    const i = rows.findIndex(r => r.a.tk === ui.sel);
    const next = rows[Math.max(0, Math.min(rows.length - 1, i + delta))];
    if (next) { select(next.a.tk); tbody.querySelector(`[data-tk="${next.a.tk}"]`)?.scrollIntoView({ block: 'nearest' }); }
  };
  ctx.keys.F2 = startNew;
  ctx.keys.F7 = () => printPage();
  ctx.keys.ArrowDown = () => move(1);
  ctx.keys.ArrowUp = () => move(-1);
  ctx.keys[' '] = () => { if (ui.sel) toggle(ui.sel); };

  let timer;
  page.append(
    printHead('Danh mục hệ thống tài khoản', () => `Năm ${nam} · ${data.by.size} tài khoản`),
    h('div', { class: 'page-head no-print' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Danh mục › Tài khoản'), h('h1', null, 'Danh mục tài khoản')),
      h('button', { class: 'btn no-print', type: 'button', onclick: () => printPage() }, icon('print', 16), 'In ', h('span', { class: 'kbd' }, 'F7')),
      h('button', { class: 'btn pri no-print', type: 'button', onclick: startNew }, icon('plus', 16), 'Thêm tài khoản ', h('span', { class: 'kbd' }, 'F2'))),
    h('div', { class: 'grid2' },
      h('div', { class: 'main', style: 'gap:0' }, h('section', { class: 'card', style: 'overflow:hidden' },
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:14px 16px' },
          h('label', { class: 'search', style: 'flex:1 1 220px;max-width:none' }, h('span', { class: 'sr' }, 'Lọc theo mã hoặc tên'), icon('search'),
            h('input', { class: 'inp', placeholder: 'Lọc theo mã hoặc tên', oninput: e => { clearTimeout(timer); timer = setTimeout(() => { ui.q = e.target.value; renderTable(); }, 150); } })),
          (() => {
            const seg = h('div', { class: 'seg', role: 'group' });
            for (const [k, t] of [['all', 'Tất cả'], ['dt', 'Có công nợ'], ['nt', 'Ngoại tệ']]) seg.append(h('button', { type: 'button', class: ui.filter === k ? 'on' : '', 'aria-pressed': String(ui.filter === k), onclick: e => { ui.filter = k; for (const b of seg.children) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); } e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-pressed', 'true'); renderTable(); } }, t));
            return seg;
          })(), count),
        h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', null, 'Mã TK'), h('th', null, 'Tên tài khoản'), h('th', null, 'Số dư'), h('th', null, 'Theo dõi'), h('th', { class: 'num' }, `Dư đầu kỳ ${nam}`))), tbody)))),
      h('div', { class: 'aside no-print', style: 'flex:1 1 340px;max-width:420px' }, side)));
  const first = data.roots[0];
  if (first) ui.sel = first.tk;
  renderTable();
  renderSide();
}
