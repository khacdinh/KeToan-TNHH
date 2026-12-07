// Shared date pickers: a "từ ngày – đến ngày" range or a single "tại ngày" date, with one-click presets
// (tháng này, tháng trước, quý này, quý trước, năm làm việc…), checks (both filled, from ≤ to, inside the working year —
// the books are kept per year), and the last choice remembered for the session so every screen opens on the same period.
import { h, setFieldError, clearFieldError } from './ui.js';

const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const KEY_RANGE = 'tnhh.ky';
const KEY_DATE = 'tnhh.ngay';
const load = k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

/** The period last chosen on any screen, when it lies in working year `nam` (else null). */
export function rememberedRange(nam) {
  const m = load(KEY_RANGE);
  return m && Number(String(m.tu).slice(0, 4)) === nam && Number(String(m.den).slice(0, 4)) === nam ? m : null;
}

/** "Today" seen from the working year: today when it falls in that year, otherwise 31/12 of the year. */
function anchor(nam) {
  const t = new Date();
  return t.getFullYear() === nam ? { y: nam, m: t.getMonth() + 1, d: t.getDate() } : { y: nam, m: 12, d: 31 };
}

/** Presets of a range for working year `nam`: [label, tu, den]. "Tháng trước" in January goes to the previous year (flagged). */
export function rangePresets(nam) {
  const a = anchor(nam);
  const q = Math.ceil(a.m / 3);
  const pm = a.m === 1 ? { y: a.y - 1, m: 12 } : { y: a.y, m: a.m - 1 };
  const pq = q === 1 ? { y: a.y - 1, q: 4 } : { y: a.y, q: q - 1 };
  return [
    ['Hôm nay', iso(a.y, a.m, a.d), iso(a.y, a.m, a.d)],
    ['Tháng này', iso(a.y, a.m, 1), iso(a.y, a.m, lastDay(a.y, a.m))],
    ['Tháng trước', iso(pm.y, pm.m, 1), iso(pm.y, pm.m, lastDay(pm.y, pm.m))],
    ['Quý này', iso(a.y, q * 3 - 2, 1), iso(a.y, q * 3, lastDay(a.y, q * 3))],
    ['Quý trước', iso(pq.y, pq.q * 3 - 2, 1), iso(pq.y, pq.q * 3, lastDay(pq.y, pq.q * 3))],
    [`Năm ${nam}`, iso(nam, 1, 1), iso(nam, 12, 31)],
  ];
}

/** Presets of a single date: [label, date]. */
export function datePresets(nam) {
  const a = anchor(nam);
  const q = Math.ceil(a.m / 3);
  const pm = a.m === 1 ? { y: a.y - 1, m: 12 } : { y: a.y, m: a.m - 1 };
  const pqEnd = q === 1 ? iso(a.y - 1, 12, 31) : iso(a.y, (q - 1) * 3, lastDay(a.y, (q - 1) * 3));
  return [
    ['Hôm nay', iso(a.y, a.m, a.d)],
    ['Cuối tháng trước', iso(pm.y, pm.m, lastDay(pm.y, pm.m))],
    ['Cuối quý trước', pqEnd],
    ['Cuối quý này', iso(a.y, q * 3, lastDay(a.y, q * 3))],
    [`Cuối năm ${nam}`, iso(nam, 12, 31)],
  ];
}

/**
 * Range picker. opts: { nam, tu, den (initial values; else the remembered period of this year; else the whole year),
 * onChange(tu, den) (called after a valid change), remember (default true), label }.
 * Returns { el, value(), check(), set(tu, den) }.
 */
export function rangePicker({ nam, tu, den, onChange, remember = true, compact = false }) {
  const mem = remember ? load(KEY_RANGE) : null;
  const fromMem = mem && Number(String(mem.tu).slice(0, 4)) === nam && Number(String(mem.den).slice(0, 4)) === nam ? mem : null;
  const v = { tu: tu || fromMem?.tu || iso(nam, 1, 1), den: den || fromMem?.den || iso(nam, 12, 31) };
  const tuIn = h('input', { class: 'inp', type: 'date', value: v.tu, 'aria-label': 'Từ ngày' });
  const denIn = h('input', { class: 'inp', type: 'date', value: v.den, 'aria-label': 'Đến ngày' });
  const chips = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' });
  const check = () => {
    [tuIn, denIn].forEach(clearFieldError);
    if (!v.tu) { setFieldError(tuIn, 'Chọn ngày'); return false; }
    if (!v.den) { setFieldError(denIn, 'Chọn ngày'); return false; }
    if (v.tu > v.den) { setFieldError(denIn, 'Đến ngày phải sau hoặc bằng từ ngày'); return false; }
    for (const [k, inp] of [['tu', tuIn], ['den', denIn]]) {
      if (Number(v[k].slice(0, 4)) !== nam) { setFieldError(inp, `Ngoài năm làm việc ${nam}. Đổi năm ở góc trên bên phải`); return false; }
    }
    return true;
  };
  const mark = () => {
    for (const b of chips.children) { const on = b.dataset.tu === v.tu && b.dataset.den === v.den; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  };
  const changed = () => {
    mark();
    if (!check()) return;
    if (remember) save(KEY_RANGE, { tu: v.tu, den: v.den });
    onChange?.(v.tu, v.den);
  };
  tuIn.addEventListener('change', () => { v.tu = tuIn.value; changed(); });
  denIn.addEventListener('change', () => { v.den = denIn.value; changed(); });
  for (const [label, a, b] of rangePresets(nam)) {
    chips.append(h('button', { class: 'chip-btn', type: 'button', 'data-tu': a, 'data-den': b, title: `${a.split('-').reverse().join('/')} – ${b.split('-').reverse().join('/')}`,
      onclick: () => { v.tu = a; v.den = b; tuIn.value = a; denIn.value = b; changed(); } }, label));
  }
  mark();
  const el = h('div', { class: 'period', style: 'display:flex;flex-direction:column;gap:6px' },
    h('div', { style: 'display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap' },
      h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Từ ngày'), tuIn),
      h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Đến ngày'), denIn)),
    compact ? null : chips);
  if (compact) el.append(chips);
  return {
    el, check, value: () => ({ ...v }),
    set: (a, b) => { v.tu = a; v.den = b; tuIn.value = a; denIn.value = b; mark(); },
  };
}

/** Single-date picker ("tại ngày"), same idea: presets, checks, remembered. Returns { el, value(), check(), set(d) }. */
export function datePicker({ nam, den, onChange, label = 'Tại ngày', remember = true }) {
  const mem = remember ? load(KEY_DATE) : null;
  let d = den || (mem && Number(String(mem).slice(0, 4)) === nam ? mem : iso(nam, 12, 31));
  const inp = h('input', { class: 'inp', type: 'date', value: d, 'aria-label': label });
  const chips = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' });
  const check = () => {
    clearFieldError(inp);
    if (!d) { setFieldError(inp, 'Chọn ngày'); return false; }
    if (Number(d.slice(0, 4)) !== nam) { setFieldError(inp, `Ngoài năm làm việc ${nam}. Đổi năm ở góc trên bên phải`); return false; }
    return true;
  };
  const mark = () => { for (const b of chips.children) { const on = b.dataset.d === d; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
  const changed = () => { mark(); if (!check()) return; if (remember) save(KEY_DATE, d); onChange?.(d); };
  inp.addEventListener('change', () => { d = inp.value; changed(); });
  for (const [l, x] of datePresets(nam)) chips.append(h('button', { class: 'chip-btn', type: 'button', 'data-d': x, onclick: () => { d = x; inp.value = x; changed(); } }, l));
  mark();
  return {
    el: h('div', { class: 'period', style: 'display:flex;flex-direction:column;gap:6px' }, h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label), inp), chips),
    check, value: () => d, set: x => { d = x; inp.value = x; mark(); },
  };
}
