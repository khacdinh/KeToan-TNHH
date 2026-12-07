// Config-driven list + dialog editor for simple records (fixed assets, tools, employees).
import { h, clear, dialog, confirmBox, toast, fmt, fmtDate, moneyProps, parseNum, nameHint, reqMark, watchRequired, setFieldError, checkRequired, mentionedFields, humanizeError } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, put, del, lookup } from '../api.js';
import { creatableHint, canCreateAccounts, addToDatalist } from './catalogs.js';

/**
 * cfg = { crumb, title, base, key, columns: [[field, label, 'num'|'date'|'bool'|''], ...],
 *         fields: [{ name, label, type: 'text'|'number'|'date'|'bool'|'tk'|'bp', required, span, readonlyOnEdit }], defaults, note }
 */
export async function crudPage(page, ctx, cfg) {
  const [accounts, depts, sps] = await Promise.all([lookup('tk'), lookup('bp'), lookup('sp')]);
  const parents = new Set(accounts.map(a => a.tk_me).filter(Boolean));
  const leaves = accounts.filter(a => !parents.has(a.tk));
  const isAdmin = await canCreateAccounts();
  const tbody = h('tbody');
  const count = h('span', { class: 'hint' });
  const state = { q: '', rows: [] };

  const cell = (row, [field, , kind]) => {
    const v = row[field];
    if (kind === 'num') return h('td', { class: 'num' }, fmt(v));
    if (kind === 'date') return h('td', { style: 'white-space:nowrap' }, fmtDate(v));
    if (kind === 'bool') return h('td', null, v ? '✓' : '');
    return h('td', null, v ?? '');
  };
  const draw = () => {
    clear(tbody);
    const q = state.q.toLowerCase();
    const rows = state.rows.filter(r => !q || cfg.columns.some(([f]) => String(r[f] ?? '').toLowerCase().includes(q)));
    count.textContent = `${fmt(rows.length)} bản ghi`;
    if (!rows.length) tbody.append(h('tr', null, h('td', { colspan: cfg.columns.length + 1, class: 'empty' }, 'Chưa có dữ liệu')));
    for (const row of rows) {
      tbody.append(h('tr', { style: 'cursor:pointer', tabindex: '0', onclick: e => { if (!e.target.closest('button')) edit(row); },
        onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) edit(row); } },
        cfg.columns.map((c, i) => { const td = cell(row, c); if (i === 0) td.style.fontWeight = '700'; return td; }),
        h('td', { class: 'act' }, h('button', { class: 'btn-del', type: 'button', title: 'Xóa', 'aria-label': 'Xóa dòng', onclick: () => remove(row) }, icon('trash', 16)))));
    }
  };
  const load = async () => { state.rows = await get(cfg.base); draw(); };

  const edit = async row => {
    const isNew = !row;
    const data = { ...(cfg.defaults || {}), ...(row || {}) };
    const inputs = {};
    // cfg.required: inputs that must be filled (the key is always one); cfg.positive: numbers that must be > 0
    const required = new Set([cfg.key, ...(cfg.required || [])]);
    const fieldList = () => cfg.fields.filter(f => f.type !== 'bool').map(f => ({ name: f.name, label: f.label, el: inputs[f.name], positive: (cfg.positive || []).includes(f.name) }));
    const saved = await dialog({
      title: `${isNew ? 'Thêm' : 'Sửa'} · ${cfg.title}`,
      build: body => {
        const form = h('div', { class: 'form-grid' });
        for (const f of cfg.fields) {
          let el;
          const val = data[f.name] ?? '';
          if (f.type === 'bool') el = h('input', { type: 'checkbox', checked: data[f.name] == null ? true : !!data[f.name] });
          else if (f.type === 'number') el = h('input', { class: 'inp num', ...moneyProps(val, () => {}, { words: !/^so_|_kh$|so_ky/.test(f.name) }) });
          else if (f.type === 'date') el = h('input', { class: 'inp', type: 'date', value: val });
          else if (f.type === 'tk') el = h('input', { class: 'inp', list: 'crud-tk', value: val, style: 'font-weight:600' });
          else if (f.type === 'bp') el = h('input', { class: 'inp', list: 'crud-bp', value: val });
          else if (f.type === 'sp') el = h('input', { class: 'inp', list: 'crud-sp', value: val });
          else el = h('input', { class: 'inp', value: val, readOnly: !isNew && f.readonlyOnEdit, style: !isNew && f.readonlyOnEdit ? '' : (f.name === cfg.key ? 'font-weight:600' : '') });
          inputs[f.name] = el;
          form.append(f.type === 'bool'
            ? h('label', { class: 'chk' }, el, f.label)
            : h('label', { class: `fld${f.span ? ' span2' : ''}` }, h('span', { class: 'lbl' }, f.label, required.has(f.name) ? reqMark() : null), el,
              // account / department codes show their names so they do not have to be memorised
              // a code that does not exist yet can be created here ("Thêm mới" or F3; accounts: administrators)
              f.type === 'tk' ? creatableHint(el, 'tk', code => accounts.find(a => a.tk === code)?.ten_tk, { canCreate: isAdmin, onCreated: a => { accounts.push(a); leaves.push(a); addToDatalist('crud-tk', a.tk, a.ten_tk); } })
                : f.type === 'bp' ? creatableHint(el, 'bp', code => depts.find(d => d.ma_bp === code.toUpperCase())?.ten_bp, { onCreated: d => { depts.push(d); addToDatalist('crud-bp', d.ma_bp, d.ten_bp); } })
                  : f.type === 'sp' ? creatableHint(el, 'sp', code => sps.find(d => d.ma_sp === code.toUpperCase())?.ten_sp, { onCreated: d => { sps.push(d); addToDatalist('crud-sp', d.ma_sp, d.ten_sp); } }) : null,
              f.hint ? h('span', { class: 'hint', style: 'font-size:11px' }, f.hint) : null));
          if (required.has(f.name) && !el.readOnly) watchRequired(el, f.label);
        }
        body.append(h('datalist', { id: 'crud-tk' }, leaves.map(a => h('option', { value: a.tk }, a.ten_tk))), h('datalist', { id: 'crud-bp' }, depts.map(d => h('option', { value: d.ma_bp }, d.ten_bp))),
          h('datalist', { id: 'crud-sp' }, sps.map(d => h('option', { value: d.ma_sp }, d.ten_sp))), form);
        if (cfg.note) body.append(h('p', { class: 'hint', style: 'margin-top:12px' }, cfg.note));
      },
      actions: c2 => [
        { label: 'Hủy', run: () => c2.close(undefined) },
        { label: 'Lưu', kind: 'primary', run: async () => {
          c2.error('');
          const bad = checkRequired(fieldList().filter(f => (required.has(f.name) || f.positive) && !f.el.readOnly));
          if (bad.length) { c2.error(`Cần nhập hoặc sửa: ${bad.map(f => f.label.split('(')[0].trim()).join(', ')}`); return; }
          const payload = {};
          for (const f of cfg.fields) payload[f.name] = f.type === 'bool' ? inputs[f.name].checked : f.type === 'number' ? parseNum(inputs[f.name].value) : inputs[f.name].value;
          try { c2.close(isNew ? await post(cfg.base, payload) : await put(`${cfg.base}/${encodeURIComponent(row[cfg.key])}`, payload)); } catch (ex) {
            const fl = fieldList();
            const text = humanizeError(ex.message, fl);
            const hit = /^Mã /.test(ex.message) ? fl.filter(f => f.name === cfg.key) : mentionedFields(ex.message, fl);
            hit.forEach(f => setFieldError(f.el, text));
            hit[0]?.el.focus();
            c2.error(text);
          }
        } },
      ],
    });
    if (saved) { toast('Đã lưu'); load(); }
  };
  const remove = async row => {
    if (!(await confirmBox(`Xóa "${row[cfg.key]}"?`, 'Xóa'))) return;
    try { await del(`${cfg.base}/${encodeURIComponent(row[cfg.key])}`); toast('Đã xóa'); load(); } catch (ex) { toast(ex.message, true); }
  };

  ctx.keys.F2 = () => edit(null);
  page.append(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, cfg.crumb), h('h1', null, cfg.title), cfg.sub ? h('div', { class: 'hint' }, cfg.sub) : null),
      ...(cfg.extraActions || []),
      h('button', { class: 'btn pri', type: 'button', onclick: () => edit(null) }, icon('plus', 16), 'Thêm mới ', h('span', { class: 'kbd' }, 'F2'))),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center' },
      h('label', { class: 'search', style: 'flex:1 1 280px;max-width:420px' }, h('span', { class: 'sr' }, 'Tìm kiếm'), icon('search'),
        h('input', { class: 'inp', type: 'search', placeholder: 'Tìm…', oninput: e => { state.q = e.target.value.trim(); draw(); } })), count),
    h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, cfg.columns.map(([, label, kind]) => h('th', { class: kind === 'num' ? 'num' : '' }, label)), h('th'))), tbody))));
  await load();
}

const TS_FIELDS = [
  { name: 'ma_ts', label: 'Mã tài sản', readonlyOnEdit: true }, { name: 'ten_ts', label: 'Tên tài sản', span: true }, { name: 'ma_bp', label: 'Bộ phận sử dụng', type: 'bp' },
  { name: 'ngay_mua', label: 'Ngày mua / tăng', type: 'date' }, { name: 'ngay_kh', label: 'Ngày bắt đầu khấu hao', type: 'date' }, { name: 'nguyen_gia', label: 'Nguyên giá', type: 'number' },
  { name: 'hm_luy_ke', label: 'Hao mòn lũy kế đã có (tại ngày bắt đầu)', type: 'number' }, { name: 'so_thang_kh', label: 'Số tháng khấu hao', type: 'number' },
  { name: 'tk_ts', label: 'TK tài sản', type: 'tk' }, { name: 'tk_hm', label: 'TK hao mòn', type: 'tk' }, { name: 'tk_cp', label: 'TK chi phí khấu hao', type: 'tk' },
  { name: 'ngay_giam', label: 'Ngày giảm (thanh lý)', type: 'date' }, { name: 'ly_do_giam', label: 'Lý do giảm', span: true }, { name: 'ghi_chu', label: 'Ghi chú', span: true },
  { name: 'ma_sp', label: 'Công trình mặc định', type: 'sp', hint: 'Chỉ dùng khi TK chi phí là 621–627: bút toán tự động mang công trình này. Để trống thì chi phí được phân bổ khi tính giá thành.' },
];
export const TS_CFG = {
  crumb: 'Tài sản - CCDC', title: 'Theo dõi tài sản cố định', sub: 'Khấu hao đường thẳng theo tháng. Khai báo hao mòn lũy kế đã có nếu tài sản mang từ kỳ trước sang.', base: '/api/ts', key: 'ma_ts', required: ['ten_ts', 'ngay_mua', 'nguyen_gia', 'so_thang_kh'], positive: ['nguyen_gia', 'so_thang_kh'],
  columns: [['ma_ts', 'Mã TS'], ['ten_ts', 'Tên tài sản'], ['ngay_kh', 'Bắt đầu KH', 'date'], ['nguyen_gia', 'Nguyên giá', 'num'], ['hm_luy_ke', 'HM lũy kế đầu', 'num'], ['so_thang_kh', 'Số tháng', 'num'], ['tk_cp', 'TK chi phí'], ['ma_sp', 'Công trình'], ['ngay_giam', 'Ngày giảm', 'date']],
  fields: TS_FIELDS, defaults: { tk_ts: '2112', tk_hm: '2141', tk_cp: '6424', hm_luy_ke: 0 },
  note: 'Tài khoản nguyên giá, hao mòn và chi phí phải là tài khoản chi tiết (không có tài khoản con), ví dụ 2112, 2141, 6424.',
};
export const CC_CFG = {
  crumb: 'Tài sản - CCDC', title: 'Quản lý công cụ dụng cụ', sub: 'Phân bổ đều từ chi phí trả trước (TK 242) sang chi phí theo số tháng.', base: '/api/ccdc', key: 'ma_cc', required: ['ten_cc', 'ngay_xuat', 'gia_tri', 'so_ky_pb'], positive: ['gia_tri', 'so_ky_pb'],
  columns: [['ma_cc', 'Mã CC'], ['ten_cc', 'Tên công cụ'], ['ngay_xuat', 'Ngày xuất dùng', 'date'], ['gia_tri', 'Giá trị', 'num'], ['da_pb', 'Đã phân bổ', 'num'], ['so_ky_pb', 'Số tháng', 'num'], ['tk_cp', 'TK chi phí'], ['ma_sp', 'Công trình'], ['ngay_giam', 'Ngày giảm', 'date']],
  fields: [
    { name: 'ma_cc', label: 'Mã công cụ', readonlyOnEdit: true }, { name: 'ten_cc', label: 'Tên công cụ', span: true }, { name: 'ma_bp', label: 'Bộ phận sử dụng', type: 'bp' },
    { name: 'ngay_xuat', label: 'Ngày xuất dùng', type: 'date' }, { name: 'gia_tri', label: 'Giá trị', type: 'number' }, { name: 'da_pb', label: 'Đã phân bổ trước đây', type: 'number' },
    { name: 'so_ky_pb', label: 'Số tháng phân bổ', type: 'number' }, { name: 'tk_cho_pb', label: 'TK chờ phân bổ', type: 'tk' }, { name: 'tk_cp', label: 'TK chi phí', type: 'tk' },
    { name: 'ngay_giam', label: 'Ngày giảm', type: 'date' }, { name: 'ghi_chu', label: 'Ghi chú', span: true },
    { name: 'ma_sp', label: 'Công trình mặc định', type: 'sp', hint: 'Chỉ dùng khi TK chi phí là 621–627: bút toán tự động mang công trình này. Để trống thì chi phí được phân bổ khi tính giá thành.' },
  ],
  defaults: { tk_cho_pb: '242', tk_cp: '6423', da_pb: 0, so_ky_pb: 12 },
};
export const NV_CFG = {
  crumb: 'Nhân sự - Lương', title: 'Danh sách nhân viên', base: '/api/nv', key: 'ma_nv', required: ['ten_nv'],
  columns: [['ma_nv', 'Mã NV'], ['ten_nv', 'Họ tên'], ['ma_bp', 'Bộ phận'], ['chuc_vu', 'Chức vụ'], ['luong_cb', 'Lương cơ bản', 'num'], ['phu_cap', 'Phụ cấp', 'num'], ['so_phu_thuoc', 'Phụ thuộc', 'num'], ['tk_cp', 'TK chi phí'], ['ma_sp', 'Công trình'], ['is_active', 'Đang làm', 'bool']],
  fields: [
    { name: 'ma_nv', label: 'Mã nhân viên', readonlyOnEdit: true }, { name: 'ten_nv', label: 'Họ tên', span: true }, { name: 'ma_bp', label: 'Bộ phận', type: 'bp' }, { name: 'chuc_vu', label: 'Chức vụ' },
    { name: 'ma_so_thue', label: 'Mã số thuế cá nhân' }, { name: 'so_cmnd', label: 'Số CCCD/CMND' }, { name: 'tk_ngan_hang', label: 'Tài khoản ngân hàng' },
    { name: 'luong_cb', label: 'Lương cơ bản / tháng', type: 'number' }, { name: 'luong_bh', label: 'Lương đóng bảo hiểm (0: = lương cơ bản)', type: 'number' }, { name: 'phu_cap', label: 'Phụ cấp cố định / tháng', type: 'number' },
    { name: 'so_phu_thuoc', label: 'Số người phụ thuộc', type: 'number' }, { name: 'tk_cp', label: 'TK chi phí lương (6421, 6411, 622…)', type: 'tk' },
    { name: 'ngay_vao', label: 'Ngày vào làm', type: 'date' }, { name: 'ngay_nghi', label: 'Ngày nghỉ việc', type: 'date' }, { name: 'dong_bh', label: 'Đóng BHXH, BHYT, BHTN', type: 'bool' }, { name: 'is_active', label: 'Đang làm việc', type: 'bool' },
    { name: 'ma_sp', label: 'Công trình mặc định', type: 'sp', hint: 'Chỉ dùng khi TK chi phí là 621–627: bút toán tự động mang công trình này. Để trống thì chi phí được phân bổ khi tính giá thành.' },
  ],
  defaults: { tk_cp: '6421', dong_bh: true, is_active: true, so_phu_thuoc: 0 },
};
