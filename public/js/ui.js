import { icon } from './icons.js';

// Tiny DOM helpers. All text goes through textContent / attributes, never innerHTML, so data can't inject markup.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') { el.className = v; if (/(^| )banner bad( |$)/.test(v) && !('role' in attrs)) el.setAttribute('role', 'alert'); }
      else if (k === 'value') el.value = v;
      else if (k === 'type' && v === 'date' && tag === 'input') el.dataset.wantDate = '1';   // upgraded below: dd/mm/yyyy
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, kids);
  if (el.dataset.wantDate) { delete el.dataset.wantDate; dateInput(el, attrs.value); }
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export const fmt = n => (n == null || n === '' ? '' : nf.format(Number(n)));
export const fmtZero = n => (Number(n) ? fmt(n) : '');
export const fmtDate = s => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s || '');
// Money/quantity inputs: shown as 1.234.567,5 while typing (Vietnamese grouping), stored as a plain numeric string ("1234567.5").
const group = digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const parseNum = s => String(s ?? '').replace(/[^\d,-]/g, '').replace(',', '.');
export const fmtInput = v => {
  if (v === '' || v == null) return '';
  const [i, d] = String(v).split('.');
  const neg = i.startsWith('-');
  return (neg ? '-' : '') + group(i.replace('-', '')) + (d !== undefined ? ',' + d : '');
};
/** Re-group the digits in an <input> as the user types and keep the caret next to the digit it was on. */
export function reformatMoney(input) {
  const before = input.value;
  const pos = input.selectionStart ?? before.length;
  const left = before.slice(0, pos).replace(/[^\d,]/g, '').length;
  const [i, ...rest] = before.replace(/[^\d,]/g, '').split(',');
  const text = group(i) + (rest.length ? ',' + rest.join('') : '');
  if (text === before) return;
  input.value = text;
  let n = 0; let at = 0;
  while (at < text.length && n < left) { if (/[\d,]/.test(text[at])) n++; at++; }
  input.setSelectionRange(at, at);
}
/** Attributes for a money/quantity input; `set` receives the plain numeric string. Pass words:false for quantities (no "bằng chữ" line). */
export const moneyProps = (value, set, { words = true } = {}) => ({ type: 'text', inputmode: 'decimal', autocomplete: 'off', 'data-money': words ? '1' : undefined, title: words && Number(value) ? vnWords(value) : undefined, value: fmtInput(value),
  oninput: e => { reformatMoney(e.target); const v = parseNum(e.target.value); if (words) e.target.title = Number(v) ? vnWords(v) : ''; set(v, e); } });

const DIGIT = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const UNIT = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
function triple(n, full) {
  const tr = Math.floor(n / 100); const ch = Math.floor(n / 10) % 10; const dv = n % 10;
  const out = [];
  if (tr > 0 || full) out.push(DIGIT[tr], 'trăm');
  if (ch > 1) out.push(DIGIT[ch], 'mươi');
  else if (ch === 1) out.push('mười');
  else if (dv > 0 && (tr > 0 || full)) out.push('lẻ');
  if (dv > 0) out.push(ch > 1 && dv === 1 ? 'mốt' : ch > 0 && dv === 5 ? 'lăm' : DIGIT[dv]);
  return out.join(' ');
}
/** 1234567 -> "Một triệu hai trăm ba mươi bốn nghìn năm trăm sáu mươi bảy đồng". */
export function vnWords(value) {
  let n = Math.round(Math.abs(Number(value) || 0));
  if (!n) return 'Không đồng';
  if (n >= 1e15) return '';
  const groups = [];
  while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i]) continue;
    parts.push(triple(groups[i], i < groups.length - 1), UNIT[i]);
  }
  const text = parts.filter(Boolean).join(' ') + ' đồng';
  return (value < 0 ? 'Âm ' : '') + text.charAt(0).toUpperCase() + text.slice(1);
}
/** A small sticky line at the bottom of a page that spells out the amount in the money cell being edited. */
export function wordsBar(page) {
  const bar = h('div', { class: 'words-bar', role: 'status', hidden: true });
  const upd = e => {
    const t = e.target;
    const v = t?.matches?.('[data-money]') ? Number(parseNum(t.value)) : 0;
    if (!v) { bar.hidden = true; return; }
    if (page.lastChild !== bar) page.append(bar);
    bar.hidden = false;
    bar.replaceChildren(h('span', { class: 'wb-label' }, `${t.getAttribute('aria-label') || 'Số tiền'}: `), vnWords(v));
  };
  page.addEventListener('focusin', upd);
  page.addEventListener('input', upd);
  page.addEventListener('focusout', e => { if (!e.relatedTarget?.matches?.('[data-money]')) bar.hidden = true; });
  return bar;
}

// ---- show the NAME next to a code input ----
/**
 * A caption that follows a code input (account, customer, item, ...): the name when the code exists, a red
 * "chưa có mã" when it doesn't, nothing while the input is empty. Pass cls 'cname-inline' to put it in a label line.
 * `resolve(code)` returns the name or a falsy value; codes are upper-cased by the caller where needed.
 */
export function nameHint(input, resolve, cls = 'cname', { create = null, denied = '', what = 'mã', quiet = false } = {}) {
  // quiet: a known code shows nothing (its name has a column of its own); only an unknown one is flagged
  // create(typed) -> the saved code, or null: an unknown code then reads "Chưa có · Thêm mới" and F3 in the box opens the form
  const span = h('span', { class: cls });
  const run = async () => {
    const code = String(input.value ?? '').trim();
    const saved = await create(code);
    if (!saved) { input.focus(); return; }
    input.value = saved;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    upd();
    setTimeout(() => focusNext(input));   // after the dialog has handed the focus back
  };
  const upd = () => {
    const code = String(input.value ?? '').trim();
    const name = code ? resolve(code) : '';
    span.classList.toggle('cname-bad', !!code && !name);
    span.title = name || (code ? 'Chưa có ' + what + ' ' + code : '');
    if (code && !name && create) {
      span.replaceChildren('Chưa có · ', h('button', { type: 'button', class: 'linkish cname-add', 'aria-label': 'Thêm ' + what + ' ' + code + ' mới (F3)', title: 'Thêm ' + what + ' ' + code + ' mới (F3)', onclick: run }, 'Thêm mới'));
    } else span.replaceChildren(code && !name ? (denied ? 'Chưa có mã này · ' + denied : 'chưa có mã này') : (quiet ? '' : name || ''));
  };
  if (create) input.addEventListener('keydown', e => {
    if (e.key !== 'F3') return;
    e.preventDefault(); e.stopPropagation();
    const code = String(input.value ?? '').trim();
    if (!code || !resolve(code)) run();
  });
  input.addEventListener('input', upd);
  input.addEventListener('change', upd);
  upd();
  return span;
}
/** Move the focus to the next field after el (in its dialog when it is in one): used after a code was created in place. */
export function focusNext(el) {
  const root = el.closest('dialog') || document;
  const fields = [...root.querySelectorAll('input:not([type=hidden]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])')].filter(x => x.offsetParent !== null);
  const i = fields.indexOf(el);
  (fields[i + 1] || el).focus();
}

// ---- required fields and inline errors ----
/** Red asterisk shown after the label of a required input. */
export const reqMark = () => h('span', { class: 'req', 'aria-hidden': 'true', title: 'Bắt buộc' }, ' *');
const plainLabel = s => String(s).split('(')[0].trim();
/** "Nhập tên đối tượng"; a label that already starts with "Nhập" (e.g. "Nhập lại mật khẩu") is not prefixed twice. */
const needText = labelText => { const l = plainLabel(labelText); return /^nhập/i.test(l) ? `${l} chưa được nhập` : `Nhập ${l.toLowerCase()}`; };
export function setFieldError(input, msg) {
  input.classList.add('err');
  input.setAttribute('aria-invalid', 'true');
  const host = input.parentElement;
  let m = host?.querySelector(':scope > .fld-err');
  if (!m && host) { m = h('span', { class: 'fld-err', role: 'alert' }); input.after(m); }
  if (m) m.textContent = msg || '';
}
export function clearFieldError(input) {
  input.classList.remove('err');
  input.removeAttribute('aria-invalid');
  input.parentElement?.querySelector(':scope > .fld-err')?.remove();
}
/** Required input: flags itself when left empty, clears as soon as the user types. */
export function watchRequired(input, labelText) {
  input.addEventListener('blur', () => { if (!String(input.value).trim() && !input.readOnly) setFieldError(input, needText(labelText)); });
  const clearIfFilled = () => { if (String(input.value).trim()) clearFieldError(input); };
  input.addEventListener('input', clearIfFilled);
  input.addEventListener('change', clearIfFilled);
}
const firstWords = s => plainLabel(s).toLowerCase().split(' ').filter(Boolean).slice(0, 3).join(' ');
/** Which of `fields` ({name, label, el}) does a server error message talk about? The one mentioned first wins. */
export function mentionedFields(message, fields) {
  const msg = String(message).toLowerCase();
  let best = Infinity; let hits = [];
  for (const f of fields) {
    const idx = [f.name, firstWords(f.label)].map(k => msg.indexOf(String(k).toLowerCase())).filter(i => i >= 0);
    if (!idx.length) continue;
    const at = Math.min(...idx);
    if (at < best) { best = at; hits = [f]; } else if (at === best) hits.push(f);
  }
  return hits;
}
/** "Thiếu thông tin bắt buộc: ten_dt" -> "Thiếu thông tin bắt buộc: Tên đối tượng". */
export const humanizeError = (message, fields) => fields.reduce((m, f) => m.split(f.name).join(plainLabel(f.label)), String(message));
/** Check required inputs ({name, label, el, positive?}); marks the bad ones, focuses the first, returns them. */
export function checkRequired(fields) {
  const bad = [];
  for (const f of fields) {
    const v = String(f.el.value ?? '').trim();
    if (!v && f.el.classList?.contains('inp-date') && dateText(f.el)) { setFieldError(f.el, `${plainLabel(f.label)} không hợp lệ: gõ ngày/tháng/năm, vd 05/12/2026`); bad.push(f); }
    else if (!v) { setFieldError(f.el, needText(f.label)); bad.push(f); }
    else if (f.positive && !(Number(parseNum(v)) > 0)) { setFieldError(f.el, `${plainLabel(f.label)} phải lớn hơn 0`); bad.push(f); }
  }
  bad[0]?.el.focus();
  return bad;
}

/**
 * Marks a page as "has unsaved input": any typing in its inputs / selects sets the flag (inputs with data-nodirty, search boxes and file pickers
 * do not count). The shell asks before leaving a dirty page (menu, tabs, year, logout, browser back / refresh). Call clear() after a successful save.
 */
export function trackDirty(page, ctx) {
  let dirty = false;
  const mark = e => { const t = e.target; if (t?.matches?.('input,select,textarea') && !t.matches('[data-nodirty],[type=search],[type=file]')) dirty = true; };
  page.addEventListener('input', mark);
  page.addEventListener('change', mark);
  ctx.dirty = () => dirty;
  return { clear: () => { dirty = false; }, mark: () => { dirty = true; } };
}

/**
 * Settings or filters above a long table, folded into one summary line with a button that opens them in place
 * (the way a saved voucher's header is shown). items() -> [[label, value, title?], ...]; empty values are left out.
 * key: remembers open / closed for the browser session (needed by pages that redraw themselves on every filter change).
 * Use: page.append(fold.summary, fold.attach(card)); put fold.closeBtn somewhere in the card.
 */
export function foldable({ items, editText = 'Sửa', key = '', open = false, label = 'Tóm tắt' }) {
  let card = null;
  let isOpen = open;
  try { const saved = key ? sessionStorage.getItem(key) : null; if (saved === '1') isOpen = true; if (saved === '0') isOpen = false; } catch { /* storage unavailable */ }
  const summary = h('section', { class: 'card hdr-summary no-print', 'aria-label': label });
  const closeBtn = h('button', { class: 'btn sm no-print', type: 'button', 'aria-expanded': 'true', onclick: () => set(false, true) }, 'Thu gọn');
  const draw = () => {
    const parts = items().filter(x => x && x[1] !== '' && x[1] != null && x[1] !== false)
      .map(([k, v, title]) => h('span', { class: 'hs-item' }, h('span', { class: 'hs-k' }, k), h('b', { title: title || String(v) }, String(v))));
    summary.replaceChildren(...parts, h('span', { style: 'flex:1' }),
      h('button', { class: 'btn sm no-print', type: 'button', 'aria-expanded': 'false', onclick: () => set(true, true) }, icon('edit', 14), editText));
  };
  function set(o, byUser = false) {
    isOpen = o;
    try { if (key) sessionStorage.setItem(key, o ? '1' : '0'); } catch { /* storage unavailable */ }
    if (card) card.hidden = !o;
    summary.hidden = o;
    if (!o) draw();
    if (byUser) (o ? card?.querySelector('input:not([type=hidden]):not([readonly]):not([disabled]), select') : summary.querySelector('button'))?.focus();
  }
  return {
    summary, closeBtn,
    attach(el) { card = el; set(isOpen); return el; },
    open: () => { if (!isOpen) set(true); },
    close: () => set(false),
    refresh: () => { if (!isOpen) draw(); },
    isOpen: () => isOpen,
  };
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Short confirmation (disappears by itself) or, with bad = true, an error that stays until the user closes it: read at the user's own pace, announced as an alert. */
export function toast(msg, bad = false) {
  const box = document.getElementById('toasts');
  if (bad) {
    for (const old of box.querySelectorAll('.toast.bad')) if (old.dataset.msg === String(msg)) old.remove();     // the same error twice is shown once
    const all = box.querySelectorAll('.toast.bad');
    if (all.length >= 4) all[0].remove();
  }
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: bad ? 'alert' : 'status', 'data-msg': bad ? String(msg) : undefined },
    h('span', { class: 'toast-msg' }, msg),
    bad ? h('button', { type: 'button', class: 'toast-x', 'aria-label': 'Đóng thông báo lỗi', onclick: () => t.remove() }, icon('x', 14, 2.4)) : null);
  box.append(t);
  if (!bad) setTimeout(() => t.remove(), 2800);
}

/** Modal built on <dialog>. build(body, ctx) fills the body; resolves with whatever ctx.close(value) is given. */
export function dialog({ title, narrow = false, build, actions }) {
  return new Promise(resolve => {
    const dlg = h('dialog', { class: narrow ? 'narrow' : '' });
    const body = h('div', { class: 'dlg-body' });
    const foot = h('div', { class: 'dlg-foot' });
    const errBox = h('span', { class: 'err', role: 'alert' });
    const ctx = {
      close: v => { dlg.close(); dlg.remove(); resolve(v); },
      error: m => { errBox.textContent = m || ''; },
      body,
    };
    dlg.append(
      h('div', { class: 'dlg-head' }, h('h2', null, title), h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Đóng', onclick: () => ctx.close(undefined) }, icon('x', 14))),
      body, foot,
    );
    build(body, ctx);
    foot.append(errBox);
    for (const a of actions(ctx)) foot.append(h('button', { class: `btn ${a.kind === 'primary' ? 'pri' : a.kind || ''}`, type: 'button', onclick: a.run }, a.label));
    dlg.addEventListener('cancel', () => { dlg.remove(); resolve(undefined); });
    document.body.append(dlg);
    dlg.showModal();
    (dlg.querySelector('input:not([readonly]):not([type=hidden]), select') || dlg.querySelector('.dlg-foot button'))?.focus();      // a confirmation opens on its safe button (Hủy)
  });
}

export const confirmBox = (message, okLabel = 'Đồng ý') => dialog({
  title: 'Xác nhận', narrow: true,
  build: body => body.append(h('p', { style: 'white-space:pre-line' }, message)),
  actions: ctx => [
    { label: 'Hủy', run: () => ctx.close(false) },
    { label: okLabel, kind: 'danger', run: () => ctx.close(true) },
  ],
});

/** Triggers a browser download from a fetched binary response (e.g. .xlsx). */
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Triggers a browser download from fetched text. */
export function downloadText(filename, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Column captions recovered from the original forms (DmTk, DmDt, DmVt, ...)
export const LABELS = {
  tk: 'Tài khoản', ten_tk: 'Tên tài khoản', ten_tk_eng: 'Tên tiếng Anh', tk_me: 'Tài khoản mẹ',
  tk_nt: 'Theo dõi ngoại tệ', tk_dt: 'Theo dõi công nợ', tk_gt: 'Theo dõi giá thành', tk_km: 'Theo dõi khoản mục',
  tk_bp: 'Theo dõi bộ phận', tk_sc: 'Tài khoản sổ cái', so_tk_nh: 'Số TK ngân hàng', ten_nh: 'Tên ngân hàng', ten_tp_nh: 'Tỉnh/TP ngân hàng',
  ma_nh_dt: 'Nhóm đối tượng', ten_nh_dt: 'Tên nhóm', ma_dt: 'Mã đối tượng', ten_dt: 'Tên đối tượng', dia_chi: 'Địa chỉ', doi_tac: 'Đối tác giao dịch',
  ngan_hang: 'Ngân hàng', dien_thoai: 'Điện thoại', ma_so_thue: 'Mã số thuế', loai_dt: 'Loại (0 lẻ, 1 cá nhân, 2 tổ chức)', is_active: 'Đang giao dịch',
  so_cmnd: 'Số CMND', ngay_cap: 'Ngày cấp', noi_cap: 'Nơi cấp',
  ma_nh: 'Nhóm vật tư', ma_vt: 'Mã vật tư', ten_vt: 'Tên vật tư', dvt: 'ĐVT', loai_vt: 'Loại', tk_vt: 'TK kho', tk_gv: 'TK giá vốn', tk_dt_vt: 'TK doanh thu',
  tk_hbtl: 'TK hàng bán trả lại', tk_ckhb: 'TK chiết khấu', gia_mua: 'Giá mua', gia_ban: 'Giá bán', he_so0: 'Hệ số 0', he_so1: 'Hệ số 1',
  dvt0: 'ĐVT 0', dvt1: 'ĐVT 1', sl_ton_min: 'Tồn tối thiểu', sl_ton_max: 'Tồn tối đa', thue_ttdb: 'Thuế TTĐB (%)',
  ma_kho: 'Mã kho', ten_kho: 'Tên kho', ma_thue: 'Mã thuế', ten_thue: 'Tên loại thuế', loai_thue: 'Loại (1 vào, 2 ra)', khau_tru: 'Khấu trừ (1/0)',
  gia_co_thue: 'Giá có thuế', thue_suat: 'Thuế suất (%)', tk_thue: 'TK thuế', ma_tte: 'Mã tiền tệ', ten_tte: 'Tên tiền tệ', ty_gia: 'Tỷ giá',
  ma_lhd: 'Mã loại hóa đơn', ten_lhd: 'Tên loại hóa đơn', mau_so: 'Ký hiệu mẫu số', ghi_chu: 'Ghi chú',
  ma_nx: 'Mã giao dịch', ten_nx: 'Tên giao dịch', ma_nvu: 'Nghiệp vụ (K/V)', loai_ct: 'Loại CT (1 nhập, 2 xuất, 3 khác)', dk_so_cai: 'Định khoản sổ cái', tk_ngam_dinh: 'TK ngầm định',
  ma_km: 'Mã khoản mục', ten_km: 'Tên khoản mục', ma_bp: 'Mã bộ phận', ten_bp: 'Tên bộ phận', ma_sp: 'Mã sản phẩm, công trình', ten_sp: 'Tên sản phẩm, công trình', tinh: 'Tỉnh/thành nơi thi công', trang_thai: 'Trạng thái (0 đang thi công, 1 đã bàn giao)', dd_dau: 'Dở dang đầu kỳ TK 154 (khi bắt đầu dùng phần mềm)',
  ma_hd: 'Mã hợp đồng', ten_hd: 'Tên hợp đồng',
};
export const label = (name, cat) => (cat === 'vt' && name === 'tk_dt' ? LABELS.tk_dt_vt : LABELS[name] || name);

// ---- dates: typed and shown as dd/mm/yyyy whatever the browser's language; el.value stays YYYY-MM-DD for the code ----
// A native <input type=date> follows the browser's language: on an English browser 05/12/2026 shows as 12/05/2026 and a
// date typed day-first is stored month-first. Every h('input', { type: 'date' }) becomes this text box instead.
const NATIVE_VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const workYear = () => { try { return Number(localStorage.getItem('tnhh.year')) || new Date().getFullYear(); } catch { return new Date().getFullYear(); } };
const isoOk = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** "05/12/2026", "5/12/26", "5-12", "0512", "05122026", "2026-12-05" -> "2026-12-05"; "" when it is not a date. Day first. */
export function parseDateVN(text, year = workYear()) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) { const [y, mo, d] = [+m[1], +m[2], +m[3]]; return isoOk(y, mo, d) ? iso(y, mo, d) : ''; }
  let d, mo, y;
  if ((m = /^(\d{1,2})[\/.\-\s](\d{1,2})(?:[\/.\-\s](\d{2}|\d{4}))?$/.exec(s))) { d = +m[1]; mo = +m[2]; y = m[3] ? +m[3] : year; }
  else if ((m = /^(\d{2})(\d{2})(\d{2}|\d{4})?$/.exec(s))) { d = +m[1]; mo = +m[2]; y = m[3] ? +m[3] : year; }
  else return '';
  if (y < 100) y += 2000;
  return isoOk(y, mo, d) ? iso(y, mo, d) : '';
}
export const fmtDateVN = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');
/** What is typed in a date box (the text, not the date). */
export const dateText = el => NATIVE_VALUE.get.call(el);
function dateInput(el, initial) {
  el.type = 'text';
  el.classList.add('inp-date');
  el.inputMode = 'numeric';
  el.autocomplete = 'off';
  el.maxLength = 10;
  if (!el.placeholder) el.placeholder = 'dd/mm/yyyy';
  if (!el.title) el.title = 'Ngày/tháng/năm, vd 05/12/2026 hoặc 0512. Alt+↓ hoặc bấm biểu tượng lịch để chọn.';
  Object.defineProperty(el, 'value', {
    configurable: true,
    get() { return parseDateVN(NATIVE_VALUE.get.call(el)); },
    set(v) { const s = String(v ?? ''); NATIVE_VALUE.set.call(el, /^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDateVN(s) : s); el.classList.remove('date-bad'); seen = el.value; },
  });
  let seen = '';                       // the date the change listeners last saw
  el.value = initial ?? '';
  const tidy = () => {
    const t = NATIVE_VALUE.get.call(el).trim();
    const v = parseDateVN(t);
    if (v) NATIVE_VALUE.set.call(el, fmtDateVN(v));
    el.classList.toggle('date-bad', !!t && !v);
    return v;
  };
  // the browser's own change (on leaving the box) goes on only when the date really changed: Enter may already have sent it
  el.addEventListener('change', e => { tidy(); if (e.isTrusted && el.value === seen) { e.stopImmediatePropagation(); return; } seen = el.value; }, true);
  el.addEventListener('blur', tidy);
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter') { tidy(); if (el.value !== seen) { seen = el.value; el.dispatchEvent(new Event('change', { bubbles: true })); } }
    else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); openDatePicker(el); }
  });
  // the calendar icon sits in the right padding of the box
  el.addEventListener('click', e => { if (e.offsetX > el.clientWidth - 30) openDatePicker(el); });
  return el;
}
let pickerFor = null;
function openDatePicker(el) {
  if (el.readOnly || el.disabled) return;
  const r = el.getBoundingClientRect();
  const p = document.createElement('input');
  p.type = 'date';
  p.tabIndex = -1;
  p.setAttribute('aria-hidden', 'true');
  p.style.cssText = `position:fixed;left:${r.left}px;top:${r.bottom - 2}px;width:${r.width}px;height:2px;opacity:0;border:0;padding:0;pointer-events:none`;
  NATIVE_VALUE.set.call(p, el.value || '');
  pickerFor?.remove();
  pickerFor = p;
  (el.closest('dialog') || document.body).append(p);
  p.addEventListener('change', () => {
    if (p.value) { el.value = p.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    el.focus();
  });
  try { p.showPicker(); } catch { p.remove(); }
}
