import { h, clear, dialog, confirmBox, toast, label, fmt, moneyProps, parseNum, nameHint, reqMark, watchRequired, setFieldError, checkRequired, mentionedFields, humanizeError } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, put, del, qs, invalidate, lookup } from '../api.js';

// catalog columns that hold an account code: the dialog offers the account list and shows the account name under the input
const ACCOUNT_COLS = new Set(['tk_me', 'tk_vt', 'tk_gv', 'tk_dt', 'tk_hbtl', 'tk_ckhb', 'tk_thue', 'tk_ngam_dinh']);

const LIST_COLS = {
  tk: ['tk', 'ten_tk', 'tk_me', 'tk_nt', 'tk_dt', 'tk_sc'],
  nhdt: ['ma_nh_dt', 'ten_nh_dt'],
  dt: ['ma_dt', 'ten_dt', 'dia_chi', 'dien_thoai', 'ma_so_thue', 'is_active'],
  nhvt: ['ma_nh', 'ten_nh'],
  vt: ['ma_vt', 'ten_vt', 'dvt', 'gia_mua', 'gia_ban', 'tk_vt'],
  kho: ['ma_kho', 'ten_kho'],
  thue: ['ma_thue', 'ten_thue', 'loai_thue', 'thue_suat', 'tk_thue'],
  tte: ['ma_tte', 'ten_tte', 'ty_gia'],
  nx: ['ma_nx', 'ten_nx', 'ma_nvu', 'loai_ct', 'tk_ngam_dinh'],
  lhd: ['ma_lhd', 'ten_lhd', 'mau_so', 'ghi_chu'],
  km: ['ma_km', 'ten_km'], bp: ['ma_bp', 'ten_bp'], sp: ['ma_sp', 'ten_sp', 'ma_dt', 'tinh', 'trang_thai', 'dd_dau'], hd: ['ma_hd', 'ten_hd', 'ma_dt'],
};
const MONEY = new Set(['gia_mua', 'gia_ban', 'ty_gia', 'thue_suat']);

let metaPromise;
const meta = () => (metaPromise ||= get('/api/cat'));

// ---------------------------------------------------------------- quick create of catalog codes ("tạo nhanh mã")
// Key and name column of each catalog that can be created where its code is typed.
export const KEY_OF = { dt: 'ma_dt', vt: 'ma_vt', kho: 'ma_kho', km: 'ma_km', hd: 'ma_hd', sp: 'ma_sp', bp: 'ma_bp', nhvt: 'ma_nh', nhdt: 'ma_nh_dt', tk: 'tk' };
export const NAME_OF = { dt: 'ten_dt', vt: 'ten_vt', kho: 'ten_kho', km: 'ten_km', hd: 'ten_hd', sp: 'ten_sp', bp: 'ten_bp', nhvt: 'ten_nh', nhdt: 'ten_nh_dt', tk: 'ten_tk' };
export const LABEL_OF = { dt: 'đối tượng', vt: 'vật tư', kho: 'kho', km: 'khoản mục', hd: 'hợp đồng', sp: 'công trình', bp: 'bộ phận', nhvt: 'nhóm vật tư', nhdt: 'nhóm đối tượng', tk: 'tài khoản' };
// The short form of the quick-create dialog: these fields first, everything else folded under "Thêm chi tiết".
const QUICK = {
  dt: ['ma_dt', 'ten_dt', 'ma_so_thue', 'dia_chi', 'dien_thoai', 'ma_nh_dt'],
  vt: ['ma_vt', 'ten_vt', 'dvt', 'tk_vt', 'tk_gv', 'tk_dt', 'ma_nh'],
  hd: ['ma_hd', 'ten_hd', 'ma_dt'], sp: ['ma_sp', 'ten_sp', 'ma_dt', 'tinh'],
  tk: ['tk', 'ten_tk', 'tk_me', 'tk_dt', 'tk_nt'],
};
// columns of one catalog that hold the code of another: offered as a list, named underneath, creatable in place
const REF_COLS = { vt: { ma_nh: 'nhvt' }, dt: { ma_nh_dt: 'nhdt' }, sp: { ma_dt: 'dt' }, hd: { ma_dt: 'dt' } };

let mePromise;
/** Only administrators create accounts (the server refuses the others): pages ask this before offering it. */
export const canCreateAccounts = async () => !!(await (mePromise ||= get('/api/me').catch(() => ({}))))?.is_admin;

const STOP_WORDS = new Set(['CONG', 'TY', 'TNHH', 'CO', 'PHAN', 'CP', 'MTV', 'MOT', 'THANH', 'VIEN', 'DNTN', 'DOANH', 'NGHIEP', 'TU', 'NHAN', 'HKD', 'HO', 'KINH', 'CHI', 'NHANH', 'CN', 'VA', 'TM', 'DV', 'TMDV', 'XD', 'SX']);
const plain = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, m => (m === 'đ' ? 'd' : 'D'));
/**
 * What was typed into a code box: a code ("VT001", "6428") or a name ("Công ty TNHH Xuân Vinh"). A name gets a suggested code:
 * no accents, upper case, the company-form words dropped (CÔNG TY TNHH…) → "XUANVINH".
 */
export function splitTyped(typed, keyMax = 16) {
  const t = String(typed || '').trim();
  // one word without accents (vt001, KH01, 6428) is a code; words or accents (Xuân Vinh, Ván ép 18mm) are a name
  const isName = /\s/.test(t) || plain(t) !== t;
  if (!isName) return { code: t.toUpperCase(), name: '' };
  const words = plain(t).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const kept = words.filter(w => !STOP_WORDS.has(w));
  return { code: (kept.length ? kept : words).join('').slice(0, keyMax), name: t === t.toUpperCase() ? nameCase(t) : t };
}
// a name typed in an upper-casing code box (CÔNG TY TNHH XUÂN VINH) reads as Công ty TNHH Xuân Vinh; legal-form initials stay upper
const UPPER_WORDS = new Set(['TNHH', 'MTV', 'CP', 'DNTN', 'HTX', 'XNK', 'TM', 'DV', 'SX', 'XD', 'VN']);
const nameCase = t => t.split(/(\s+)/).map((w, i) => UPPER_WORDS.has(plain(w)) || /\d/.test(w) ? w
  : i > 0 && plain(w) === 'TY' ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase()).join('');
const freqOf = (rows, col) => { const n = new Map(); for (const r of rows) if (r[col]) n.set(r[col], (n.get(r[col]) || 0) + 1); return [...n].sort((x, y) => y[1] - x[1])[0]?.[0] || ''; };
const workYear = () => { try { return Number(localStorage.getItem('tnhh.year')) || new Date().getFullYear(); } catch { return new Date().getFullYear(); } };

/**
 * Create a catalog record from the place where its code is typed. Opens the short form with the typed code (or name, plus a
 * suggested code); resolves to the saved record, or null when cancelled.
 */
export async function quickCreate(cat, typed = '') {
  const defs = await meta();
  const def = defs.find(d => d.name === cat);
  if (!def) return null;
  const key = KEY_OF[cat] || def.key;
  const nameCol = NAME_OF[cat];
  const existing = await lookup(cat);
  let { code, name } = splitTyped(typed, def.columns.find(c => c.name === key)?.max || 16);
  if (name && existing.some(r => r[key] === code)) { let i = 2; while (existing.some(r => r[key] === code + i)) i++; code = code + i; }   // a suggestion must be free
  const prefill = { [key]: code, ...(nameCol && name ? { [nameCol]: name } : {}) };
  let note = '';
  if (cat === 'vt') {
    // the accounts most items use (e.g. 1561 / 632 / 5111): a material bought for projects may need 152 instead
    for (const col of ['tk_vt', 'tk_gv', 'tk_dt']) { const v = freqOf(existing, col); if (v) prefill[col] = v; }
  }
  if (cat === 'tk') {
    // parent = the longest existing account the new number starts with; the new account follows its tracking flags
    const parent = existing.filter(a => code.startsWith(a.tk) && a.tk !== code).sort((x, y) => y.tk.length - x.tk.length)[0];
    if (parent) {
      prefill.tk_me = parent.tk;
      for (const f of ['tk_dt', 'tk_nt', 'tk_km', 'tk_bp', 'tk_gt', 'tk_sc']) if (parent[f]) prefill[f] = parent[f];
      const used = await get('/api/vouchers?' + qs({ nam: workYear(), tk: parent.tk, limit: 1 })).catch(() => null);
      const leafBefore = !existing.some(a => a.tk_me === parent.tk);
      if (used?.total && leafBefore) note = 'Tài khoản ' + parent.tk + ' đang có phát sinh. Sau khi tạo tài khoản con ' + code + ', tài khoản ' + parent.tk + ' không hạch toán trực tiếp được nữa; số dư đã có vẫn nằm ở ' + parent.tk + ', nên kết chuyển sang tài khoản con.';
    }
  }
  return (await editCatalogRecord(cat, null, prefill, { quick: true, note })) || null;
}

/** Add an option to a page's datalist after a record was created in place. */
export const addToDatalist = (id, value, text) => { document.getElementById(id)?.append(h('option', { value }, text || '')); };

/**
 * A <select> of catalog records (warehouses…) gets a last option "+ Thêm … mới…": picking it opens the quick-create form and,
 * once saved, the new record is added and selected. render(row) builds the option text.
 */
export function withAddOption(select, cat, { render = r => r[KEY_OF[cat]], onCreated } = {}) {
  const ADD = '__them_moi__';
  let previous = select.value;
  select.append(h('option', { value: ADD }, '+ Thêm ' + LABEL_OF[cat] + ' mới…'));
  select.addEventListener('focus', () => { previous = select.value; });
  select.addEventListener('change', async e => {
    if (select.value !== ADD) { previous = select.value; return; }
    e.stopImmediatePropagation();
    select.value = previous;
    const saved = await quickCreate(cat, '');
    if (!saved) { select.focus(); return; }
    const opt = h('option', { value: saved[KEY_OF[cat]], title: saved[NAME_OF[cat]] || '' }, render(saved));
    select.insertBefore(opt, select.querySelector('option[value="' + ADD + '"]'));
    select.value = saved[KEY_OF[cat]];
    previous = select.value;
    onCreated?.(saved);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    select.focus();
  }, true);
  return select;
}

/**
 * A nameHint for a code box that can also create the code in place: "Chưa có · Thêm mới" under the box and F3.
 * onCreated(saved) lets the page add the record to its own lists. Accounts: only offered to administrators (denied text otherwise).
 */
export function creatableHint(input, cat, resolve, { cls = 'cname', canCreate = true, onCreated } = {}) {
  return nameHint(input, resolve, cls, canCreate
    ? { create: async typed => { const saved = await quickCreate(cat, typed); if (!saved) return null; onCreated?.(saved); return saved[KEY_OF[cat]]; }, what: LABEL_OF[cat] }
    : { denied: 'chỉ quản trị viên tạo được ' + LABEL_OF[cat] });
}

/** Add/edit dialog for one catalog record; also used for quick create (opts.quick: short form, opts.note: a warning shown on top). Resolves to the saved record, or undefined if cancelled. */
export async function editCatalogRecord(name, row = null, prefill = {}, opts = {}) {
  const defs = await meta();
  const def = defs.find(d => d.name === name);
  if (!def) throw new Error('Danh mục không tồn tại');
  const isNew = !row;
  const data = { ...prefill, ...(row || {}) };
  const inputs = {};
  const accounts = await lookup('tk');
  const acctName = new Map(accounts.map(a => [a.tk, a.ten_tk]));
  const admin = await canCreateAccounts();
  const refs = REF_COLS[name] || {};
  const refLists = Object.fromEntries(await Promise.all(Object.values(refs).map(async c => [c, await lookup(c)])));
  const quick = !!opts.quick && isNew;
  // the key and every column the server insists on are required; they get a red * and are checked before saving
  const required = new Set([def.key, ...(def.required || []), ...(quick && name === 'vt' ? ['tk_vt'] : [])]);
  const fieldList = () => def.columns.filter(c => c.type !== 'bool').map(c => ({ name: c.name, label: label(c.name, name), el: inputs[c.name] }));
  const saved = await dialog({
    title: (quick ? 'Thêm nhanh' : isNew ? 'Thêm' : 'Sửa') + ' · ' + def.title,
    build: body => {
      const form = h('div', { class: 'form-grid' });
      const more = h('div', { class: 'form-grid', style: 'margin-top:12px' });
      const first = quick && QUICK[name] ? new Set(QUICK[name]) : null;
      const cols = first ? [...QUICK[name].map(n => def.columns.find(c => c.name === n)).filter(Boolean), ...def.columns.filter(c => !first.has(c.name))] : def.columns;
      for (const c of cols) {
        const lock = !isNew && c.name === def.key;
        const ref = refs[c.name];
        let el;
        if (c.type === 'flag') el = h('select', { class: 'inp' }, ['K', 'C'].map(v => h('option', { value: v, selected: (data[c.name] ?? 'K') === v }, v === 'C' ? 'C - Có' : 'K - Không')));
        else if (c.type === 'bool') el = h('input', { type: 'checkbox', checked: data[c.name] == null ? true : !!data[c.name] });
        else if (c.type === 'int' || c.type === 'real') el = h('input', { class: 'inp num', ...moneyProps(data[c.name] ?? '', () => {}, { words: false }) });
        else el = h('input', { class: 'inp', maxlength: c.max, value: data[c.name] ?? '', readOnly: lock, list: c.type === 'text' && ACCOUNT_COLS.has(c.name) ? 'cat-tk' : ref ? 'cat-ref-' + ref : undefined });
        inputs[c.name] = el;
        let hint = null;
        if (c.type === 'text' && ACCOUNT_COLS.has(c.name)) {
          hint = creatableHint(el, 'tk', code => acctName.get(code), { canCreate: admin, onCreated: a => { acctName.set(a.tk, a.ten_tk); addToDatalist('cat-tk', a.tk, a.ten_tk); } });
        } else if (ref) {
          const map = new Map(refLists[ref].map(r => [r[KEY_OF[ref]], r[NAME_OF[ref]]]));
          hint = creatableHint(el, ref, code => map.get(code.toUpperCase()), { onCreated: r => { map.set(r[KEY_OF[ref]], r[NAME_OF[ref]]); addToDatalist('cat-ref-' + ref, r[KEY_OF[ref]], r[NAME_OF[ref]]); } });
        }
        const field = c.type === 'bool'
          ? h('label', { class: 'chk' }, el, label(c.name, name))
          : h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label(c.name, name), required.has(c.name) ? reqMark() : null), el, hint);
        (first && !first.has(c.name) ? more : form).append(field);
        if (required.has(c.name) && !lock) watchRequired(el, label(c.name, name));
      }
      body.append(...[h('datalist', { id: 'cat-tk' }, accounts.map(a => h('option', { value: a.tk }, a.ten_tk))),
        ...Object.values(refs).map(r => h('datalist', { id: 'cat-ref-' + r }, refLists[r].map(x => h('option', { value: x[KEY_OF[r]] }, x[NAME_OF[r]])))),
        opts.note ? h('div', { class: 'banner warn', role: 'alert', style: 'margin-bottom:12px' }, icon('warn', 18), h('span', null, opts.note)) : null,
        form,
        first && more.children.length ? h('details', { style: 'margin-top:12px' }, h('summary', { style: 'cursor:pointer;font-size:13px;font-weight:500;color:var(--ink2)' }, 'Thêm chi tiết'), more) : null].filter(Boolean));
    },
    actions: c2 => [
      { label: 'Hủy', run: () => c2.close(undefined) },
      { label: 'Lưu', kind: 'primary', run: async () => {
        c2.error('');
        const bad = checkRequired(fieldList().filter(f => required.has(f.name) && !f.el.readOnly));
        if (bad.length) { bad[0].el.closest('details')?.setAttribute('open', ''); c2.error('Còn ' + bad.length + ' ô bắt buộc chưa nhập: ' + bad.map(f => f.label).join(', ')); return; }
        const payload = {};
        for (const c of def.columns) payload[c.name] = c.type === 'bool' ? inputs[c.name].checked : c.type === 'int' || c.type === 'real' ? parseNum(inputs[c.name].value) : inputs[c.name].value;
        try {
          c2.close(isNew ? await post('/api/cat/' + name, payload) : await put('/api/cat/' + name + '/' + encodeURIComponent(row[def.key]), payload));
        } catch (ex) {
          // point at the input the server is complaining about instead of only printing its message
          const fl = fieldList();
          const text = humanizeError(ex.message, fl);
          const hit = /^Mã /.test(ex.message) ? fl.filter(f => f.name === def.key) : mentionedFields(ex.message, fl);
          hit.forEach(f => { f.el.closest('details')?.setAttribute('open', ''); setFieldError(f.el, text); });
          hit[0]?.el.focus();
          c2.error(text);
        }
      } },
    ],
  });
  if (saved) {
    invalidate(name);
    const pc = saved.phieu_cap_nhat;
    toast(pc?.cap_nhat || pc?.bo_qua_khoa_so ? 'Đã lưu. Cập nhật tên/MST/địa chỉ trên ' + pc.cap_nhat + ' chứng từ' + (pc.bo_qua_khoa_so ? '; ' + pc.bo_qua_khoa_so + ' chứng từ trong kỳ đã khóa sổ không sửa' : '') + '.' : quick ? 'Đã tạo ' + LABEL_OF[name] + ' ' + saved[def.key] : 'Đã lưu');
  }
  return saved;
}

export async function catalogPage(page, ctx, name) {
  const defs = await meta();
  const def = defs.find(d => d.name === name);
  if (!def) throw new Error('Danh mục không tồn tại');
  const cols = LIST_COLS[name] || def.columns.map(c => c.name).slice(0, 6);
  const state = { q: '', limit: 1000 };
  const tbody = h('tbody');
  const count = h('span', { class: 'hint' });
  const moreBtn = h('button', { class: 'btn', type: 'button', onclick: () => { state.limit = Math.min(5000, state.limit + 1000); load(); } });
  const more = h('div', { style: 'display:flex;justify-content:center', hidden: true }, moreBtn);

  const load = async () => {
    const data = await get(`/api/cat/${name}?${qs({ q: state.q, limit: state.limit })}`);
    clear(tbody);
    // say how many are on screen out of the total: "5.000 bản ghi" next to 1.000 rows hid the rest
    count.textContent = data.total > data.rows.length ? `Đang hiện ${fmt(data.rows.length)}/${fmt(data.total)} bản ghi` : `${fmt(data.total)} bản ghi`;
    const left = data.total - data.rows.length;
    more.hidden = left <= 0;
    moreBtn.textContent = state.limit >= 5000 ? `Còn ${fmt(left)} bản ghi chưa hiện: gõ vào ô tìm kiếm để thu hẹp` : `Hiện thêm ${fmt(Math.min(1000, left))} bản ghi`;
    moreBtn.disabled = state.limit >= 5000;
    if (!data.rows.length) tbody.append(h('tr', null, h('td', { colspan: cols.length + 1, class: 'empty' }, 'Chưa có dữ liệu')));
    for (const row of data.rows) {
      const key = row[def.key];
      tbody.append(h('tr', { style: 'cursor:pointer', tabindex: '0', onclick: e => { if (!e.target.closest('button')) edit(row); },
        onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) edit(row); } },
        cols.map((c, i) => {
          const v = cell(row[c], def.columns.find(x => x.name === c));
          const text = MONEY.has(c) || i === 0 || typeof v !== 'string' ? '' : 'txt';
          return h('td', { class: MONEY.has(c) ? 'num' : text, title: text ? v : null, style: i === 0 ? 'font-weight:600' : '' }, v);
        }),
        h('td', { class: 'act' }, h('button', { class: 'btn-del', type: 'button', title: 'Xóa', 'aria-label': `Xóa ${key}`, onclick: () => remove(key) }, icon('trash', 16)))));
    }
  };

  const edit = async row => { if (await editCatalogRecord(name, row)) load(); };

  const remove = async key => {
    if (!(await confirmBox(`Xóa "${key}"?`, 'Xóa'))) return;
    try { await del(`/api/cat/${name}/${encodeURIComponent(key)}`); invalidate(name); toast('Đã xóa'); load(); } catch (ex) { toast(ex.message, true); }
  };

  ctx.keys.F2 = () => edit(null);
  let timer;
  page.append(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Danh mục'), h('h1', null, def.title)),
      h('button', { class: 'btn pri', type: 'button', onclick: () => edit(null) }, icon('plus', 16), 'Thêm mới ', h('span', { class: 'kbd' }, 'F2'))),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center' },
      h('label', { class: 'search', style: 'flex:1 1 280px;max-width:420px' }, h('span', { class: 'sr' }, 'Tìm kiếm'), icon('search'),
        h('input', { class: 'inp', type: 'search', placeholder: 'Mã hoặc tên…', oninput: e => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); state.limit = 1000; load(); }, 250); } })), count),
    h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, cols.map(c => h('th', { class: MONEY.has(c) ? 'num' : '' }, label(c, name))), h('th'))), tbody))), more);
  await load();
}

function cell(v, spec) {
  if (spec?.type === 'bool') return v ? '✓' : '';
  if (spec?.type === 'real') return fmt(v);
  return v ?? '';
}
