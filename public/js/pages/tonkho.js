import { h, clear, toast, fmt, moneyProps, wordsBar, trackDirty } from '../ui.js';
import { icon } from '../icons.js';
import { get, put, lookup } from '../api.js';
import { quickCreate, withAddOption, addToDatalist } from './catalogs.js';

export async function tonKhoDauPage(page, ctx) {
  const nam = ctx.state.year;
  const dirty = trackDirty(page, ctx);          // the shell asks before leaving with unsaved rows
  const [items, khos, data] = await Promise.all([lookup('vt'), lookup('kho'), get(`/api/opening-stock?nam=${nam}`)]);
  const itemMap = new Map(items.map(i => [i.ma_vt, i]));
  const blank = () => ({ ma_kho: khos[0]?.ma_kho || '', ma_vt: '', so_luong: '', tien: '' });
  const rows = data.rows.map(r => ({ ma_kho: r.ma_kho, ma_vt: r.ma_vt, so_luong: r.so_luong || '', tien: r.tien || '' }));
  if (!rows.length) rows.push(blank());
  let cur = 0;
  const tbody = h('tbody');
  const sums = h('div', { class: 'totals', style: 'display:flex;gap:24px;justify-content:flex-end;font-weight:600' });
  const check = h('div');
  const errBox = h('div', { role: 'alert', hidden: true });         // problems that stop the save: stays until fixed

  const drawCheck = k => {
    check.replaceChildren(k.accounts.length ? h('div', { class: `banner ${k.can_doi ? 'ok' : 'warn'}`, style: 'flex-direction:column;align-items:stretch' },
      h('div', { style: 'display:flex;gap:10px;align-items:center' }, icon(k.can_doi ? 'check' : 'warn', 18), h('span', null, k.can_doi ? 'Tồn kho đầu kỳ khớp số dư đầu kỳ của tài khoản kho.' : 'Giá trị tồn kho đầu kỳ chưa khớp số dư đầu kỳ của tài khoản kho. Kiểm tra lại ở Đầu kỳ › Số dư đầu tài khoản.')),
      h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Tài khoản'), h('th', { class: 'num' }, 'Tồn kho đầu kỳ'), h('th', { class: 'num' }, 'Số dư sổ cái'), h('th', { class: 'num' }, 'Chênh lệch'))),
        h('tbody', null, k.accounts.map(a => h('tr', null, h('td', { style: 'font-weight:600' }, a.tk), h('td', { class: 'num' }, fmt(a.ton_kho)), h('td', { class: 'num' }, fmt(a.so_cai)), h('td', { class: 'num' }, fmt(a.chenh_lech))))))) : null);
  };
  drawCheck(data.kiem_tra);

  const recalc = () => {
    const q = rows.reduce((s, r) => s + (Number(r.so_luong) || 0), 0);
    const v = rows.reduce((s, r) => s + (Number(r.tien) || 0), 0);
    sums.replaceChildren(h('span', null, `Tổng số lượng: ${fmt(q)}`), h('span', null, `Tổng giá trị: ${fmt(v)}`));
  };
  // an item code (or name) typed that does not exist yet: the short form, then on to the quantity
  const createItem = async i => {
    const saved = await quickCreate('vt', rows[i].ma_vt);
    if (!saved) return;
    items.push(saved); itemMap.set(saved.ma_vt, saved); addToDatalist('dl-vt', saved.ma_vt, saved.ten_vt);
    rows[i].ma_vt = saved.ma_vt; dirty.mark(); render();
    setTimeout(() => tbody.children[i]?.querySelector('input.num')?.focus());
  };
  const render = () => {
    clear(tbody);
    rows.forEach((r, i) => {
      const it = itemMap.get(r.ma_vt);
      tbody.append(h('tr', { style: cur === i ? 'background:var(--pen-soft)' : '' },
        h('td', { style: 'width:130px' }, withAddOption(h('select', { class: 'cin', 'aria-label': `Kho dòng ${i + 1}`, onfocus: () => { cur = i; }, onchange: e => { r.ma_kho = e.target.value; } }, khos.map(k => h('option', { value: k.ma_kho, selected: k.ma_kho === r.ma_kho, title: k.ten_kho }, k.ma_kho))), 'kho', { onCreated: k => { khos.push(k); r.ma_kho = k.ma_kho; } })),
        h('td', { style: 'width:170px' }, h('input', { class: `cin${(r.ma_vt && !it) || (!r.ma_vt && (Number(r.so_luong) || Number(r.tien))) ? ' err' : ''}`, list: 'dl-vt', value: r.ma_vt, style: 'font-weight:600', 'aria-label': `Mã vật tư dòng ${i + 1}`, 'data-r': i, 'data-f': 'ma_vt', 'aria-invalid': (r.ma_vt && !it) || (!r.ma_vt && (Number(r.so_luong) || Number(r.tien))) ? 'true' : undefined, onfocus: () => { cur = i; }, onkeydown: e => { if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); r.ma_vt = e.target.value.trim(); if (r.ma_vt && !itemMap.has(r.ma_vt.toUpperCase())) createItem(i); } }, onchange: e => { r.ma_vt = e.target.value.trim().toUpperCase(); render(); } })),
        h('td', { style: 'color:var(--ink2)' }, it ? `${it.ten_vt} (${it.dvt || '—'})` : (r.ma_vt ? h('button', { type: 'button', class: 'linkish', style: 'color:var(--bad)', title: `Thêm vật tư ${r.ma_vt} mới (F3)`, onclick: () => createItem(i) }, `Chưa có vật tư ${r.ma_vt} · Thêm mới`) : '')),
        h('td', { style: 'width:150px' }, h('input', { class: 'cin num', ...moneyProps(r.so_luong, v => { r.so_luong = v; recalc(); }, { words: false }), 'aria-label': `Số lượng dòng ${i + 1}`, onfocus: () => { cur = i; } })),
        h('td', { style: 'width:170px' }, h('input', { class: 'cin num', ...moneyProps(r.tien, v => { r.tien = v; recalc(); }), 'aria-label': `Giá trị dòng ${i + 1}`, onfocus: () => { cur = i; } }))));
    });
    recalc();
  };
  const addRow = () => { rows.push(blank()); cur = rows.length - 1; render(); tbody.lastElementChild?.querySelector('input')?.focus(); };
  const delRow = () => { if (rows.length > 1) rows.splice(cur, 1); else rows[0] = blank(); cur = Math.max(0, Math.min(cur, rows.length - 1)); render(); };
  // A row with a quantity / value but no usable item code would be dropped by the save: say so instead of "Đã lưu".
  const problems = () => {
    const out = [];
    rows.forEach((r, i) => {
      if (!(Number(r.so_luong) || Number(r.tien))) return;
      if (!r.ma_vt) out.push({ i, f: 'ma_vt', msg: 'có số lượng hoặc giá trị nhưng chưa nhập mã vật tư' });
      else if (!itemMap.has(r.ma_vt)) out.push({ i, f: 'ma_vt', msg: `vật tư ${r.ma_vt} chưa có trong danh mục` });
    });
    return out;
  };
  const jump = p => { const el = tbody.querySelector(`[data-r="${p.i}"][data-f="${p.f}"]`); el?.scrollIntoView({ block: 'center' }); el?.focus(); };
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
    const used = rows.filter(x => x.ma_vt && (Number(x.so_luong) || Number(x.tien)));
    const blank = rows.filter(x => x.ma_vt && !(Number(x.so_luong) || Number(x.tien))).length;
    try {
      const r = await put('/api/opening-stock', { nam, rows: used.map(x => ({ ...x, so_luong: Number(x.so_luong) || 0, tien: Number(x.tien) || 0 })) });
      drawCheck(r);
      dirty.clear();
      toast(`Đã lưu tồn kho đầu kỳ và tính lại giá vốn.${blank ? ` Bỏ qua ${blank} dòng chưa có số lượng hoặc giá trị.` : ''}`);
    } catch (ex) { showErrors([{ i: -1, msg: ex.message }]); }
  };
  wordsBar(page);
  ctx.keys.F2 = addRow;
  ctx.keys.F8 = delRow;
  ctx.keys['Ctrl+Enter'] = save;

  page.append(
    h('datalist', { id: 'dl-vt' }, items.map(o => h('option', { value: o.ma_vt }, o.ten_vt))),
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Đầu kỳ › Tồn kho đầu kỳ'), h('h1', null, `Tồn kho đầu kỳ năm ${nam}`)),
      h('button', { class: 'btn pri', type: 'button', onclick: save }, icon('save', 16), 'Lưu tồn kho ', h('span', { class: 'kbd' }, 'Ctrl+Enter'))),
    errBox,
    check,
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { style: 'display:flex;gap:10px;justify-content:flex-end;padding:12px 16px' },
        h('button', { class: 'btn sm', type: 'button', onclick: addRow }, 'Thêm dòng ', h('span', { class: 'kbd' }, 'F2')), h('button', { class: 'btn sm', type: 'button', onclick: delRow }, 'Xóa dòng ', h('span', { class: 'kbd' }, 'F8'))),
      h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Kho'), h('th', null, 'Mã vật tư'), h('th', null, 'Tên vật tư'), h('th', { class: 'num' }, 'Số lượng'), h('th', { class: 'num' }, 'Giá trị'))), tbody)),
      h('div', { style: 'padding:12px 20px;border-top:1px solid var(--line)' }, sums)));
  render();
}
