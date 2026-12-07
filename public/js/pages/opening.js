import { h, clear, toast, fmt, moneyProps, wordsBar, trackDirty } from '../ui.js';
import { icon } from '../icons.js';
import { get, put, lookup } from '../api.js';
import { quickCreate, canCreateAccounts, addToDatalist } from './catalogs.js';

export async function openingPage(page, ctx) {
  const nam = ctx.state.year;
  const dirty = trackDirty(page, ctx);          // the shell asks before leaving with unsaved rows
  const [accounts, objects, existing] = await Promise.all([lookup('tk'), get('/api/cat/dt?limit=5000').then(r => r.rows), get(`/api/opening?nam=${nam}`)]);
  const parents = new Set(accounts.map(a => a.tk_me).filter(Boolean));
  const acct = new Map(accounts.map(a => [a.tk, a]));
  const objMap = new Map(objects.map(o => [o.ma_dt, o]));
  const leaves = accounts.filter(a => !parents.has(a.tk));
  const isAdmin = await canCreateAccounts();
  // a code typed that does not exist yet: create it here ("Thêm mới" under the box or F3), then go on to the next box of the row
  const createHere = async (i, f) => {
    const r = rows[i];
    const saved = await quickCreate(f === 'tk' ? 'tk' : 'dt', f === 'tk' ? r.tk : r.ma_dt);
    if (!saved) return;
    if (f === 'tk') {
      accounts.push(saved); acct.set(saved.tk, saved); if (saved.tk_me) parents.add(saved.tk_me);
      addToDatalist('dl-tk', saved.tk, saved.ten_tk); r.tk = saved.tk;
    } else { objects.push(saved); objMap.set(saved.ma_dt, saved); addToDatalist('dl-dt', saved.ma_dt, saved.ten_dt); r.ma_dt = saved.ma_dt; }
    dirty.mark(); render();
    setTimeout(() => tbody.querySelector(`[data-r="${i}"][data-f="${f === 'tk' ? 'ma_dt' : 'tk'}"]`)?.closest('tr')?.querySelector(f === 'tk' ? '[data-f="ma_dt"]' : 'input.num')?.focus());
  };
  const addLink = (i, f, code, what) => h('button', { type: 'button', class: 'linkish hint', style: 'color:var(--bad)', title: `Thêm ${what} ${code} mới (F3)`, onclick: () => createHere(i, f) }, `Chưa có ${what} ${code} · Thêm mới`);
  const blank = () => ({ tk: '', ma_dt: '', du_no: '', du_co: '' });
  const rows = existing.map(r => ({ tk: r.tk, ma_dt: r.ma_dt, du_no: r.du_no || '', du_co: r.du_co || '' }));
  if (!rows.length) rows.push(blank());
  let cur = 0;
  let q = '';

  // an account that is missing / unknown on a row that carries an amount
  const noTk = (r, a) => (r.tk && !a) || (!r.tk && (Number(r.du_no) || Number(r.du_co)));
  const tbody = h('tbody');
  const stats = h('div', { style: 'display:flex;flex-wrap:wrap;gap:14px' });
  const banner = h('div', { role: 'status', hidden: true });
  const errBox = h('div', { role: 'alert', hidden: true });         // problems that stop the save: stays until fixed (a toast would vanish)
  let filterInput = null;
  const sums = () => ({ no: rows.reduce((s, r) => s + (Number(r.du_no) || 0), 0), co: rows.reduce((s, r) => s + (Number(r.du_co) || 0), 0) });

  const recalc = () => {
    const { no, co } = sums();
    const diff = no - co;
    const stat = (label, value, extra) => h('div', { class: 'card', style: 'padding:12px 16px;min-width:180px' }, h('div', { class: 'hint' }, label), h('div', { style: 'display:flex;align-items:center;gap:8px' }, h('b', { style: 'font-size:20px;font-variant-numeric:tabular-nums' }, value), extra));
    stats.replaceChildren(stat('Tổng dư Nợ', fmt(no)), stat('Tổng dư Có', fmt(co)), stat('Chênh lệch', fmt(Math.abs(diff)), h('span', { class: `chip ${diff === 0 ? 'ok' : 'warn'}` }, diff === 0 ? 'Cân đối' : 'Chưa cân')));
    banner.hidden = diff === 0;
    banner.className = 'banner warn';
    banner.replaceChildren(icon('warn', 20), h('span', null, `Số dư chưa cân đối: dư ${diff > 0 ? 'Nợ' : 'Có'} lớn hơn dư ${diff > 0 ? 'Có' : 'Nợ'} ${fmt(Math.abs(diff))} đ. Vẫn lưu được, hãy rà lại các dòng trước khi khóa năm.`));
  };

  const render = () => {
    clear(tbody);
    rows.forEach((r, i) => {
      const a = acct.get(r.tk);
      const needObj = a?.tk_dt === 'C' && !r.ma_dt;
      const visible = !q || `${r.tk} ${a?.ten_tk || ''} ${r.ma_dt} ${objMap.get(r.ma_dt)?.ten_dt || ''}`.toLowerCase().includes(q);
      if (!visible) return;
      const money = k => h('input', { class: 'cin num', ...moneyProps(r[k], v => { r[k] = v; recalc(); }), 'aria-label': `${k === 'du_no' ? 'Dư Nợ' : 'Dư Có'} dòng ${i + 1}`,
        onfocus: () => { cur = i; },
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); if (i === rows.length - 1) { rows.push(blank()); cur = rows.length - 1; render(); } tbody.querySelectorAll('tr')[Math.min(i + 1, tbody.children.length - 1)]?.querySelector('input')?.focus(); } } });
      tbody.append(h('tr', { style: cur === i ? 'background:var(--pen-soft)' : '' },
        h('td', { style: 'width:130px' }, h('input', { class: `cin${noTk(r, a) ? ' err' : ''}`, list: 'dl-tk', value: r.tk, style: 'font-weight:600', 'aria-label': `Tài khoản dòng ${i + 1}`, 'data-r': i, 'data-f': 'tk', 'aria-invalid': noTk(r, a) ? 'true' : undefined, onfocus: () => { cur = i; }, onkeydown: e => { if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); r.tk = e.target.value.trim(); if (isAdmin && r.tk && !acct.has(r.tk)) createHere(i, 'tk'); } }, onchange: e => { r.tk = e.target.value.trim(); render(); } })),
        h('td', { style: 'color:var(--ink2)' }, a?.ten_tk || (!r.tk ? '' : isAdmin ? addLink(i, 'tk', r.tk, 'tài khoản') : 'Tài khoản không tồn tại · chỉ quản trị viên tạo được tài khoản')),
        h('td', { style: 'width:260px' }, h('input', { class: `cin${needObj ? ' err' : ''}`, list: 'dl-dt', value: r.ma_dt, placeholder: a?.tk_dt === 'C' ? 'Bắt buộc' : '', 'aria-label': `Đối tượng dòng ${i + 1}`, 'data-r': i, 'data-f': 'ma_dt', 'aria-invalid': needObj || (r.ma_dt && !objMap.has(r.ma_dt)) ? 'true' : undefined, onfocus: () => { cur = i; }, onkeydown: e => { if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); r.ma_dt = e.target.value.trim().toUpperCase(); if (r.ma_dt && !objMap.has(r.ma_dt)) createHere(i, 'ma_dt'); } }, 
          onchange: e => { r.ma_dt = e.target.value.trim().toUpperCase(); render(); } }), objMap.get(r.ma_dt) ? h('div', { class: 'hint' }, objMap.get(r.ma_dt).ten_dt)
          : r.ma_dt ? addLink(i, 'ma_dt', r.ma_dt, 'đối tượng') : null),
        h('td', { style: 'width:170px' }, money('du_no')), h('td', { style: 'width:170px' }, money('du_co'))));
    });
    recalc();
  };

  const addRow = () => { rows.push(blank()); cur = rows.length - 1; render(); tbody.lastElementChild?.querySelector('input')?.focus(); };
  const delRow = () => { if (rows.length > 1) rows.splice(cur, 1); else rows[0] = blank(); cur = Math.max(0, Math.min(cur, rows.length - 1)); render(); };
  // A row with an amount but no usable account / object would be dropped by the save: say so instead of "Đã lưu".
  const problems = () => {
    const out = [];
    rows.forEach((r, i) => {
      if (!(Number(r.du_no) || Number(r.du_co))) return;
      const a = acct.get(r.tk);
      if (!r.tk) out.push({ i, f: 'tk', msg: 'có số tiền nhưng chưa nhập tài khoản' });
      else if (!a) out.push({ i, f: 'tk', msg: `tài khoản ${r.tk} không tồn tại` });
      else if (a.tk_dt === 'C' && !r.ma_dt) out.push({ i, f: 'ma_dt', msg: `tài khoản ${r.tk} theo dõi công nợ: phải chọn đối tượng` });
      if (r.ma_dt && !objMap.has(r.ma_dt)) out.push({ i, f: 'ma_dt', msg: `đối tượng ${r.ma_dt} chưa có trong danh mục` });
    });
    return out;
  };
  const jump = p => {
    if (q) { q = ''; if (filterInput) filterInput.value = ''; render(); }       // a filter may be hiding the row
    const el = tbody.querySelector(`[data-r="${p.i}"][data-f="${p.f}"]`);
    el?.scrollIntoView({ block: 'center' }); el?.focus();
  };
  const showErrors = list => {
    errBox.hidden = !list.length;
    errBox.className = 'banner bad';
    errBox.replaceChildren(icon('warn', 20), h('div', { style: 'flex:1 1 320px' },
      h('div', null, `Chưa lưu: ${list.length} dòng cần sửa`),
      h('ul', { style: 'margin:6px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px;font-weight:500' },
        list.map(p => h('li', null, p.i < 0 ? p.msg : h('button', { type: 'button', class: 'linkish', onclick: () => jump(p) }, `Dòng ${p.i + 1}: ${p.msg}`))))));
  };
  const save = async () => {
    const bad = problems();
    showErrors(bad);
    if (bad.length) { render(); jump(bad[0]); return; }
    const used = rows.filter(r => r.tk && (Number(r.du_no) || Number(r.du_co)));
    const blank = rows.filter(r => r.tk && !(Number(r.du_no) || Number(r.du_co))).length;
    const payload = used.map(r => ({ ...r, du_no: Number(r.du_no) || 0, du_co: Number(r.du_co) || 0 }));
    try {
      const res = await put('/api/opening', { nam, rows: payload });
      dirty.clear();
      toast(`Đã lưu ${res.rows} dòng. ${res.can_doi ? 'Số dư cân đối.' : 'Tổng Nợ ≠ tổng Có.'}${blank ? ` Bỏ qua ${blank} dòng chưa có số tiền.` : ''}`);
    } catch (ex) { showErrors([{ i: -1, msg: ex.message }]); }
  };
  wordsBar(page);
  ctx.keys.F2 = addRow;
  ctx.keys.F8 = delRow;
  ctx.keys['Ctrl+Enter'] = save;

  page.append(
    h('datalist', { id: 'dl-tk' }, leaves.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('datalist', { id: 'dl-dt' }, objects.map(o => h('option', { value: o.ma_dt }, o.ten_dt))),
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Đầu kỳ › Số dư đầu tài khoản'), h('h1', null, `Số dư đầu kỳ năm ${nam}`)),
      h('button', { class: 'btn pri', type: 'button', onclick: save }, icon('save', 16), 'Lưu số dư ', h('span', { class: 'kbd' }, 'Ctrl+Enter'))),
    banner,
    errBox,
    stats,
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:14px 16px' },
        h('label', { class: 'search', style: 'flex:1 1 260px;max-width:420px' }, h('span', { class: 'sr' }, 'Lọc'), icon('search'), (filterInput = h('input', { class: 'inp', 'data-nodirty': '1', placeholder: 'Lọc theo tài khoản hoặc đối tượng', oninput: e => { q = e.target.value.trim().toLowerCase(); render(); } }))),
        h('span', { class: 'hint' }, 'Enter chuyển ô · thêm dòng ở dòng cuối'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm', type: 'button', onclick: addRow }, 'Thêm dòng ', h('span', { class: 'kbd' }, 'F2')),
        h('button', { class: 'btn sm', type: 'button', onclick: delRow }, 'Xóa dòng ', h('span', { class: 'kbd' }, 'F8'))),
      h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
        h('thead', null, h('tr', null, h('th', null, 'Tài khoản'), h('th', null, 'Tên tài khoản'), h('th', null, 'Đối tượng'), h('th', { class: 'num' }, 'Dư Nợ'), h('th', { class: 'num' }, 'Dư Có'))), tbody))));
  render();
}
