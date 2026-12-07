import { h, clear, toast, dialog, confirmBox, reqMark, watchRequired, setFieldError, clearFieldError, checkRequired, mentionedFields, trackDirty } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, put } from '../api.js';

export async function systemPage(page, ctx, name) {
  const pages = { dvcs, params, users, password, log, backup, reset, import: importExcel };
  if (!pages[name]) throw new Error('Không tìm thấy trang');
  await pages[name](page, ctx);
}

const head = (crumb, title, ...actions) => h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, crumb), h('h1', null, title)), ...actions);
const fld = (label, node, cls = '', required = false) => {
  if (required) watchRequired(node, label);
  return h('label', { class: `fld ${cls}` }, h('span', { class: 'lbl' }, label, required ? reqMark() : null), node);
};
/** Show a server complaint on the input it is about (falls back to `fallback`'s toast-style handling by the caller). */
const flagServerError = (message, fields) => { const hit = mentionedFields(message, fields); hit.forEach(f => setFieldError(f.el, message)); hit[0]?.el.focus(); return hit.length > 0; };

async function dvcs(page, ctx) {
  const d = await get('/api/dvcs');
  const fields = [
    ['ten_dvcs', 'Tên đơn vị', 'span2'], ['ma_thue', 'Mã số thuế'], ['dia_chi', 'Địa chỉ', 'span2'], ['dc_eng', 'Địa chỉ (tiếng Anh)', 'span2'],
    ['tel', 'Điện thoại'], ['fax', 'Fax'], ['email', 'Email'], ['dc_vat', 'Địa chỉ VAT', 'span2'], ['quan_vat', 'Quận/Huyện VAT'], ['tp_vat', 'Tỉnh/Thành phố VAT'],
    ['nganh_nghe', 'Ngành nghề kinh doanh chính', 'span2'], ['nguoi_dai_dien', 'Người đại diện pháp luật (ký tờ khai)'], ['ke_toan_truong', 'Kế toán trưởng'], ['nguoi_lap_bieu', 'Người lập biểu'],
    ['ma_cqt', 'Mã cơ quan thuế quản lý'], ['ten_cqt', 'Tên cơ quan thuế quản lý', 'span2'], ['dai_ly_thue', 'Tên đại lý thuế (nếu có)', 'span2'], ['mst_dai_ly', 'Mã số thuế đại lý thuế'],
  ];
  const inputs = {};
  const readOnly = !ctx.state.user.is_admin;
  page.append(head('Hệ thống', 'Thông tin đơn vị'), h('section', { class: 'card pad' },
    h('div', { class: 'form-grid' }, fields.map(([k, t, cls]) => fld(t, (inputs[k] = h('input', { class: 'inp', value: d[k] || '', readOnly })), cls, k === 'ten_dvcs' && !readOnly))),
    readOnly ? h('p', { class: 'hint' }, 'Chỉ quản trị viên được sửa.') : h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn pri', type: 'button', onclick: async () => {
      const fl = fields.map(([k, t]) => ({ name: k, label: t, el: inputs[k] }));
      if (checkRequired(fl.filter(f => f.name === 'ten_dvcs')).length) { toast('Nhập tên đơn vị', true); return; }
      try {
        const saved = await put('/api/dvcs', Object.fromEntries(fields.map(([k]) => [k, inputs[k].value])));
        ctx.state.company = saved;
        document.title = `${saved.ten_dvcs} · Master Business`;
        for (const el of document.querySelectorAll('.side .brand small')) el.textContent = saved.ten_dvcs;
        for (const el of document.querySelectorAll('.side-foot b')) el.textContent = saved.ten_dvcs;
        toast('Đã lưu thông tin đơn vị');
      } catch (ex) { flagServerError(ex.message, fl); toast(ex.message, true); }
    } }, icon('save', 16), 'Lưu'))));
}

// Parameters that are not plain text get a proper control and a plain-language check before saving.
const PARAM_HELP = {
  M_Khoa_So_Den: { label: 'Khóa số liệu đến ngày', hint: 'Để trống nếu không khóa. Chứng từ có ngày từ ngày này trở về trước sẽ không thêm, sửa, xóa được.' },
  M_Hieu_Luc_Luong: { hint: 'Mỗi nhóm {…} áp dụng từ tháng "tu" (dạng 2024-07) trở đi: trần đóng bảo hiểm, giảm trừ gia cảnh và biểu thuế TNCN. Chỉ sửa khi quy định thay đổi.' },
  M_Bieu_Thue_TNCN: { hint: 'Mỗi cặp [giới hạn trên của bậc, thuế suất], ví dụ [5000000, 0.05] là bậc đến 5 triệu, thuế 5%. Bậc cuối dùng null (không giới hạn).' },
};
/** Returns an error sentence for a JSON parameter, or '' when it is fine. */
function checkJsonParam(name, text) {
  let v;
  try { v = JSON.parse(text); } catch { return 'Nội dung chưa đúng định dạng JSON: kiểm tra dấu ngoặc, dấu phẩy và dấu nháy kép.'; }
  if (name === 'M_Hieu_Luc_Luong' && (!Array.isArray(v) || !v.length || v.some(x => !/^\d{4}-\d{2}$/.test(x?.tu)))) return 'Mỗi nhóm phải có "tu" dạng YYYY-MM (ví dụ "2024-07").';
  if (name === 'M_Bieu_Thue_TNCN' && (!Array.isArray(v) || !v.length || v.some(x => !Array.isArray(x) || x.length !== 2))) return 'Phải là danh sách các cặp [giới hạn trên, thuế suất].';
  return '';
}

async function params(page, ctx) {
  const rows = await get('/api/params');
  const dirty = trackDirty(page, ctx);          // the shell asks before leaving with unsaved changes
  const inputs = {};
  const readOnly = !ctx.state.user.is_admin;
  const isJson = r => /^\s*[[{]/.test(r.value || '') || r.name in { M_Hieu_Luc_Luong: 1, M_Bieu_Thue_TNCN: 1 };
  const pretty = text => { try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; } };
  const field = r => {
    const help = PARAM_HELP[r.name] || {};
    let input;
    if (r.name === 'M_Khoa_So_Den') input = h('input', { class: 'inp', type: 'date', value: r.value || '', readOnly, disabled: readOnly });
    else if (isJson(r)) input = h('textarea', { class: 'inp', rows: 8, spellcheck: 'false', readOnly, style: 'font-family:monospace;font-size:12px;height:auto;white-space:pre' }, pretty(r.value));
    else input = h('input', { class: 'inp', value: r.value, readOnly });
    inputs[r.name] = input;
    input.addEventListener('input', () => clearFieldError(input));
    const label = fld(help.label || r.descr || r.name, input, isJson(r) ? 'full' : '');
    if (help.hint) label.append(h('span', { class: 'hint' }, help.hint));
    return label;
  };
  const save = async () => {
    const fl = rows.map(r => ({ name: r.name, label: PARAM_HELP[r.name]?.label || r.descr || r.name, el: inputs[r.name] }));
    let first = null;
    for (const r of rows) if (isJson(r)) {
      const msg = checkJsonParam(r.name, inputs[r.name].value);
      if (msg) { setFieldError(inputs[r.name], msg); first ||= inputs[r.name]; }
    }
    if (first) { first.focus(); toast('Chưa lưu: có tham số nhập sai, xem ô được tô đỏ.', true); return; }
    try {
      await put('/api/params', Object.fromEntries(rows.map(r => [r.name, isJson(r) ? JSON.stringify(JSON.parse(inputs[r.name].value)) : inputs[r.name].value])));
      dirty.clear();
      toast('Đã lưu tham số');
    } catch (ex) { flagServerError(ex.message, fl); toast(ex.message, true); }
  };
  page.append(head('Hệ thống', 'Tham số hệ thống'), h('section', { class: 'card pad' },
    h('div', { class: 'form-grid' }, rows.map(field)),
    readOnly ? null : h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn pri', type: 'button', onclick: save }, icon('save', 16), 'Lưu'))));
}

async function users(page, ctx) {
  if (!ctx.state.user.is_admin) throw new Error('Chỉ quản trị viên mới xem được trang này');
  const tbody = h('tbody');
  const load = async () => {
    const rows = await get('/api/users');
    clear(tbody);
    for (const u of rows) {
      tbody.append(h('tr', null, h('td', { style: 'font-weight:600' }, u.name), h('td', null, u.full_name), h('td', null, u.is_admin ? 'Quản trị' : 'Người dùng'),
        h('td', null, h('span', { class: `chip ${u.is_active ? 'ok' : 'bad'}` }, u.is_active ? 'Hoạt động' : 'Đã khóa')),
        h('td', { class: 'act' }, h('button', { class: 'btn sm', type: 'button', onclick: () => edit(u) }, 'Sửa'))));
    }
  };
  const edit = async u => {
    const f = {};
    const res = await dialog({
      title: u ? `Sửa người dùng · ${u.name}` : 'Thêm người dùng', narrow: true,
      build: body => body.append(h('div', { style: 'display:grid;gap:14px' },
        u ? null : fld('Tên đăng nhập', (f.name = h('input', { class: 'inp', autocomplete: 'off' })), '', true),
        fld('Họ tên', (f.full_name = h('input', { class: 'inp', value: u?.full_name || '' }))),
        fld(u ? 'Mật khẩu mới (bỏ trống nếu giữ nguyên)' : 'Mật khẩu', (f.password = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' })), '', !u),
        h('label', { class: 'chk' }, (f.is_admin = h('input', { type: 'checkbox', checked: !!u?.is_admin })), 'Quản trị viên'),
        u ? h('label', { class: 'chk' }, (f.is_active = h('input', { type: 'checkbox', checked: !!u.is_active })), 'Đang hoạt động') : null)),
      actions: c => [
        { label: 'Hủy', run: () => c.close(undefined) },
        { label: 'Lưu', kind: 'primary', run: async () => {
          c.error('');
          const fl = [{ name: 'name', label: 'Tên đăng nhập', el: f.name }, { name: 'password', label: 'Mật khẩu', el: f.password }].filter(x => x.el);
          const bad = checkRequired(fl.filter(x => !u || x.name === 'name'));
          if (!bad.length && f.password.value && f.password.value.length < 4) { setFieldError(f.password, 'Mật khẩu tối thiểu 4 ký tự'); f.password.focus(); bad.push(fl[1]); }
          if (bad.length) { c.error(`Cần nhập hoặc sửa: ${bad.map(x => x.label).join(', ')}`); return; }
          try {
            const payload = { full_name: f.full_name.value, password: f.password.value || undefined, is_admin: f.is_admin.checked };
            if (u) { payload.is_active = f.is_active.checked; await put(`/api/users/${u.user_id}`, payload); } else await post('/api/users', { ...payload, name: f.name.value.trim() });
            c.close(true);
          } catch (ex) {
            flagServerError(ex.message, [{ name: 'name', label: 'Tên đăng nhập', el: f.name }, { name: 'password', label: 'Mật khẩu', el: f.password }].filter(x => x.el));
            c.error(ex.message);
          }
        } },
      ],
    });
    if (res) { toast('Đã lưu'); load(); }
  };
  page.append(head('Hệ thống', 'Người dùng', h('button', { class: 'btn pri', type: 'button', onclick: () => edit(null) }, icon('plus', 16), 'Thêm người dùng')),
    h('section', { class: 'card', style: 'overflow:hidden' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Tên đăng nhập', 'Họ tên', 'Quyền', 'Trạng thái', ''].map(t => h('th', null, t)))), tbody)));
  await load();
}

async function password(page) {
  const f = {};
  const labels = { old: 'Mật khẩu hiện tại', n1: 'Mật khẩu mới', n2: 'Nhập lại mật khẩu mới' };
  const fl = () => Object.keys(labels).map(k => ({ name: k, label: labels[k], el: f[k] }));
  page.append(head('Hệ thống', 'Đổi mật khẩu'), h('section', { class: 'card pad', style: 'max-width:460px' }, h('form', { style: 'display:grid;gap:14px', novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const bad = checkRequired(fl());
    if (bad.length) return;
    if (f.n1.value.length < 4) { setFieldError(f.n1, 'Mật khẩu mới tối thiểu 4 ký tự'); f.n1.focus(); return; }
    if (f.n1.value !== f.n2.value) { setFieldError(f.n2, 'Mật khẩu nhập lại không khớp'); f.n2.focus(); return; }
    try { await post('/api/me/password', { old_password: f.old.value, new_password: f.n1.value }); toast('Đã đổi mật khẩu'); e.target.reset(); } catch (ex) {
      if (/cũ/.test(ex.message)) { setFieldError(f.old, ex.message); f.old.focus(); } else flagServerError(ex.message, fl());
      toast(ex.message, true);
    }
  } },
  fld(labels.old, (f.old = h('input', { class: 'inp', type: 'password', autocomplete: 'current-password' })), '', true),
  fld(labels.n1, (f.n1 = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' })), '', true),
  fld(labels.n2, (f.n2 = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' })), '', true),
  h('button', { class: 'btn pri', type: 'submit' }, 'Đổi mật khẩu'))));
}

// The log stores program codes (catalog.create, tokhai.save, dm_vt…); the screen shows what a person did, in words.
const LOG_ACTION = {
  login: 'Đăng nhập', backup: 'Tải bản sao lưu', restore: 'Khôi phục dữ liệu', 'system.reset': 'Xóa dữ liệu, khởi tạo lại', 'import.excel': 'Nhập dữ liệu từ Excel',
  'einvoice.import': 'Nhập hóa đơn điện tử', 'inventory.cost': 'Tính giá vốn hàng xuất', 'opening.save': 'Lưu số dư đầu kỳ', 'opening.carry': 'Chuyển số dư sang năm sau',
  'opening-stock.save': 'Lưu tồn kho đầu kỳ', 'params.update': 'Sửa tham số hệ thống', 'dvcs.update': 'Sửa thông tin đơn vị', 'user.create': 'Thêm người dùng', 'user.update': 'Sửa người dùng',
  'voucher.save': 'Lưu chứng từ', 'voucher.delete': 'Xóa chứng từ', 'congtrinh.nghiemthu': 'Nghiệm thu công trình', 'tokhai.save': 'Lưu tờ khai GTGT', 'tokhai.xml': 'Xuất XML tờ khai GTGT',
  'quyettoan.save': 'Lưu tờ khai quyết toán', 'quyettoan.xml': 'Xuất XML tờ khai quyết toán', 'tonghop.cuoithang': 'Chạy cuối tháng',
};
const LOG_THING = {
  dm_tk: 'tài khoản', dm_nh_dt: 'nhóm đối tượng', dm_dt: 'đối tượng', dm_nh_vt: 'nhóm vật tư', dm_vt: 'vật tư', dm_kho: 'kho', dm_thue: 'biểu thuế', dm_tte: 'tỷ giá', dm_nx: 'loại giao dịch',
  dm_lhd: 'loại hóa đơn', dm_km: 'khoản mục phí', dm_bp: 'bộ phận', dm_sp: 'sản phẩm, công trình', dm_hd: 'hợp đồng', ts: 'tài sản cố định', ccdc: 'công cụ dụng cụ', nv: 'nhân viên',
};
const LOG_ENTITY = { ct: 'Chứng từ', users: 'Người dùng', memvar: 'Tham số', dvcs: 'Đơn vị', db: 'Cơ sở dữ liệu', database: 'Cơ sở dữ liệu', du_dau_tk: 'Số dư đầu kỳ', ton_dau: 'Tồn kho đầu kỳ', kho_ps: 'Giá vốn', to_khai: 'Tờ khai' };
const logEntity = e => LOG_ENTITY[e] || (LOG_THING[e] ? LOG_THING[e][0].toUpperCase() + LOG_THING[e].slice(1) : e);
const logAction = r => {
  if (LOG_ACTION[r.action]) return LOG_ACTION[r.action];
  const m = /^(catalog|ts|ccdc|nv)\.(create|update|delete)$/.exec(r.action);
  if (m) return `${{ create: 'Thêm', update: 'Sửa', delete: 'Xóa' }[m[2]]} ${LOG_THING[m[1] === 'catalog' ? r.entity : m[1]] || 'danh mục'}`;
  return r.action;
};
const logDetail = (r, fmtN) => {
  const d = String(r.detail || '');
  let m;
  if ((m = /total=(\d+)/.exec(d))) return `Tổng tiền ${fmtN(m[1])}`;
  if ((m = /^rows=(\d+)$/.exec(d))) return `${m[1]} dòng`;
  if ((m = /so_lan=(\d+) (\w+)/.exec(d))) return `Lần ${m[1]}, ${{ nhap: 'bản nháp', da_ke_khai: 'đã kê khai' }[m[2]] || m[2]}`;
  if ((m = /giu_danh_muc=(true|false); backup=(.*)/.exec(d))) return `${m[1] === 'true' ? 'Giữ lại danh mục' : 'Xóa cả danh mục'}; sao lưu trước: ${m[2] === 'none' ? 'không' : m[2]}`;
  return d.replace(/^id=\d+\s*/, '');
};
// the log stores UTC ("2026-11-20 03:15:00"): show local time
const logTime = at => { const d = new Date(String(at).replace(' ', 'T') + 'Z'); return Number.isNaN(d.getTime()) ? at : d.toLocaleString('vi-VN'); };

async function log(page, ctx) {
  if (!ctx.state.user.is_admin) throw new Error('Chỉ quản trị viên mới xem được trang này');
  const rows = await get('/api/log');
  const fmtN = n => Number(n).toLocaleString('vi-VN');
  const tbody = h('tbody');
  const info = h('span', { class: 'hint' });
  const draw = q => {
    const needle = q.trim().toLowerCase();
    const shown = rows.filter(r => !needle || [logTime(r.at), r.user_name, logAction(r), logEntity(r.entity), r.key, logDetail(r, fmtN)].join(' ').toLowerCase().includes(needle));
    info.textContent = `${fmtN(shown.length)}/${fmtN(rows.length)} thao tác gần nhất`;
    clear(tbody);
    if (!shown.length) tbody.append(h('tr', null, h('td', { colspan: 6, class: 'empty' }, 'Không có thao tác nào khớp')));
    for (const r of shown) tbody.append(h('tr', null, h('td', { style: 'white-space:nowrap' }, logTime(r.at)), h('td', null, r.user_name), h('td', { style: 'font-weight:600' }, logAction(r)),
      h('td', null, logEntity(r.entity)), h('td', null, r.key), h('td', { class: 'muted' }, logDetail(r, fmtN))));
  };
  page.append(head('Hệ thống', 'Nhật ký sử dụng chương trình'),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center' },
      h('label', { class: 'search', style: 'flex:1 1 280px;max-width:420px' }, h('span', { class: 'sr' }, 'Tìm trong nhật ký'), icon('search'),
        h('input', { class: 'inp', type: 'search', placeholder: 'Tìm người dùng, thao tác, số chứng từ…', oninput: e => draw(e.target.value) })), info),
    h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, ['Thời gian', 'Người dùng', 'Thao tác', 'Đối tượng', 'Mã / số', 'Chi tiết'].map(t => h('th', null, t)))), tbody))));
  draw('');
}

// ---- restore from a backup: describe it, confirm, replace (the current data is backed up first), reload
const sizeText = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const atText = iso => new Date(iso).toLocaleString('vi-VN');
async function restoreFlow(describe, run, label) {
  let info;
  try { info = await describe(); } catch (ex) { toast(ex.message, true); return; }
  const years = info.tu_nam ? (info.tu_nam === info.den_nam ? `năm ${info.tu_nam}` : `năm ${info.tu_nam}–${info.den_nam}`) : 'chưa có chứng từ';
  const ok = await confirmBox(`Khôi phục dữ liệu từ ${label}?\n\nBản sao lưu: ${info.ten_dvcs || '(chưa có tên đơn vị)'}${info.ma_thue ? ` · MST ${info.ma_thue}` : ''} · ${info.so_chung_tu} chứng từ, ${years}.\n\nToàn bộ dữ liệu đang dùng sẽ được THAY bằng bản sao lưu này. Phần mềm tự sao lưu dữ liệu hiện tại vào data/backups trước khi thay, nên vẫn lấy lại được.`, 'Khôi phục');
  if (!ok) return;
  try {
    const r = await run();
    toast(`Đã khôi phục ${r.so_chung_tu} chứng từ.${r.sao_luu ? ` Dữ liệu trước khi khôi phục đã lưu tại data/backups/${r.sao_luu}.` : ''} Đang tải lại…`);
    setTimeout(() => { location.hash = '#/home'; location.reload(); }, 1800);
  } catch (ex) { toast(ex.message, true); }
}
async function postFile(file, preview) {
  const res = await fetch(`/api/khoi-phuc${preview ? '?preview=1' : ''}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Không khôi phục được');
  return data;
}

async function backup(page, ctx) {
  const run = async () => {
    try {
      const res = await fetch('/api/backup', { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: `tnhh-${new Date().toISOString().slice(0, 10)}.db` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Đã tải bản sao lưu');
    } catch (ex) { toast(ex.message, true); }
  };
  page.append(head('Hệ thống', 'Sao lưu số liệu'), h('section', { class: 'card pad', style: 'max-width:640px;display:flex;flex-direction:column;gap:14px' },
    h('p', null, 'Tải về một bản sao đầy đủ của cơ sở dữ liệu (tất cả đơn vị, danh mục, chứng từ, người dùng). Nên sao lưu trước khi khóa sổ, kết chuyển cuối năm hoặc nâng cấp chương trình.'),
    ctx.state.user.is_admin ? h('div', null, h('button', { class: 'btn pri', type: 'button', onclick: run }, icon('download', 16), 'Tải bản sao lưu')) : h('p', { class: 'hint' }, 'Chỉ quản trị viên được sao lưu.'),
    ctx.state.user.is_admin ? restoreSection() : null));
}

function restoreSection() {
  const fileInput = h('input', { type: 'file', accept: '.db', style: 'display:none', onchange: async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await restoreFlow(() => postFile(file, true), () => postFile(file, false), `file "${file.name}"`);
  } });
  const list = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, h('span', { class: 'hint' }, 'Đang đọc danh sách…'));
  get('/api/backups').then(rows => {
    list.replaceChildren(...(rows.length ? rows.slice(0, 30).map(r => h('div', { style: 'display:flex;gap:10px;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0' },
      h('div', null, h('div', { style: 'font-weight:600' }, r.file), h('div', { class: 'hint' }, `${atText(r.at)} · ${sizeText(r.size)}`)),
      h('button', { class: 'btn sm', type: 'button', onclick: () => restoreFlow(
        () => post('/api/khoi-phuc/ban-sao', { file: r.file, preview: true }), () => post('/api/khoi-phuc/ban-sao', { file: r.file }), `bản sao lưu "${r.file}"`) }, 'Khôi phục')))
      : [h('span', { class: 'hint' }, 'Chưa có bản sao lưu tự động nào.')]));
  }).catch(ex => list.replaceChildren(h('span', { class: 'hint' }, ex.message)));
  return h('div', { style: 'display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--line);padding-top:14px;margin-top:6px' },
    h('h3', { style: 'margin:0;font-size:16px' }, 'Khôi phục dữ liệu'),
    h('p', { class: 'hint', style: 'margin:0' }, 'Thay toàn bộ dữ liệu đang dùng bằng một bản sao lưu. Trước khi thay, phần mềm tự sao lưu dữ liệu hiện tại vào data/backups. Bản sao lưu của phiên bản cũ được tự nâng cấp.'),
    h('div', null, h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, icon('upload', 16), 'Chọn file sao lưu (.db) để khôi phục'), fileInput),
    h('div', { style: 'font-weight:600;margin-top:4px' }, 'Bản sao lưu tự động (data/backups)'), list);
}

async function reset(page, ctx) {
  if (!ctx.state.user.is_admin) throw new Error('Chỉ quản trị viên mới xem được trang này');
  const counts = await get('/api/system/reset-preview');
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const name = h('input', { class: 'inp', value: ctx.state.company?.ten_dvcs || '', placeholder: 'Tên doanh nghiệp mới' });
  const keep = h('input', { type: 'checkbox' });
  const clearInfo = h('input', { type: 'checkbox', checked: true });
  const confirm = h('input', { class: 'inp', placeholder: 'XOA DU LIEU', autocomplete: 'off' });
  const go = h('button', { class: 'btn danger', type: 'button', disabled: true, title: 'Gõ đúng chữ XOA DU LIEU vào ô xác nhận để mở nút này', onclick: async () => {
    try {
      const r = await post('/api/system/reset', { xac_nhan: confirm.value, giu_danh_muc: keep.checked, xoa_thong_tin_dvcs: clearInfo.checked, ten_dvcs: name.value });
      toast(r.backup ? `Đã xóa dữ liệu. Bản sao lưu trước khi xóa: data/backups/${r.backup}` : 'Đã xóa dữ liệu');
      setTimeout(() => { location.hash = '#/home'; location.reload(); }, 1200);
    } catch (ex) { toast(ex.message, true); }
  } }, icon('warn', 16), 'Xóa dữ liệu và khởi tạo lại');
  confirm.addEventListener('input', () => { go.disabled = confirm.value.trim().toUpperCase() !== 'XOA DU LIEU'; });
  const label = { ct: 'Chứng từ', so_cai: 'Bút toán sổ cái', dm_dt: 'Đối tượng', dm_vt: 'Vật tư, hàng hóa', nv: 'Nhân viên', ts: 'Tài sản cố định', ccdc: 'Công cụ dụng cụ', du_dau_tk: 'Số dư đầu kỳ', ton_dau: 'Tồn kho đầu kỳ', to_khai: 'Tờ khai đã lưu', luong: 'Bảng lương' };
  page.append(head('Hệ thống', 'Xóa dữ liệu, khởi tạo doanh nghiệp mới'), h('section', { class: 'card pad', style: 'max-width:760px;display:flex;flex-direction:column;gap:16px' },
    h('div', { class: 'banner warn' }, icon('warn', 18), h('span', null, 'Thao tác này xóa toàn bộ chứng từ, số dư đầu kỳ, tồn kho, lương, tờ khai và nhật ký. Chương trình tự sao lưu một bản trước khi xóa, nhưng không thể hoàn tác trên giao diện.')),
    h('div', null, h('b', null, 'Sẽ xóa:'), h('ul', { style: 'margin:6px 0 0 18px' }, Object.entries(label).filter(([k]) => counts[k]).map(([k, t]) => h('li', null, `${t}: ${counts[k].toLocaleString('vi-VN')}`)), total ? null : h('li', null, 'Không có dữ liệu để xóa'))),
    h('div', null, h('b', null, 'Được giữ lại (dùng chung cho mọi doanh nghiệp):'), h('p', { class: 'hint', style: 'margin-top:4px' }, 'Hệ thống tài khoản, biểu thuế, tiền tệ, loại giao dịch, loại chứng từ, kho, tham số hệ thống và người dùng.')),
    fld('Tên doanh nghiệp mới', name),
    h('label', { style: 'display:flex;gap:8px;align-items:center' }, keep, 'Giữ lại danh mục đối tượng, vật tư, bộ phận, sản phẩm, nhân viên, tài sản (chỉ xóa phát sinh)'),
    h('label', { style: 'display:flex;gap:8px;align-items:center' }, clearInfo, 'Xóa địa chỉ, mã số thuế, điện thoại của đơn vị cũ'),
    fld('Gõ XOA DU LIEU để xác nhận', confirm),
    h('div', null, go)));
}

async function importExcel(page, ctx) {
  if (!ctx.state.user.is_admin) throw new Error('Chỉ quản trị viên mới xem được trang này');
  const nam = h('input', { class: 'inp', type: 'number', value: ctx.state.year, min: 2000, max: 2100, style: 'max-width:120px' });
  const file = h('input', { type: 'file', accept: '.xlsx', 'aria-label': 'Chọn file Excel' });
  const result = h('div', { 'data-testid': 'import-result' });
  const apply = h('button', { class: 'btn pri', type: 'button', disabled: true, title: 'Bấm "Kiểm tra file" trước; chỉ nhập được khi file không có lỗi' }, icon('check', 16), 'Nhập vào hệ thống');
  const check = h('button', { class: 'btn', type: 'button' }, 'Kiểm tra file');

  const send = async doApply => {
    if (!file.files[0]) { toast('Hãy chọn file Excel (.xlsx) trước', true); return null; }
    const res = await fetch(`/api/import/excel?nam=${encodeURIComponent(nam.value)}&apply=${doApply ? 1 : 0}`, {
      method: 'POST', credentials: 'same-origin', body: file.files[0],
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Không nhập được file');
    return body;
  };
  const money = n => Number(n || 0).toLocaleString('vi-VN');
  const show = r => {
    clear(result);
    const rows = Object.entries(r.sheets).filter(([, s]) => s.dong).map(([name, s]) => h('tr', null, h('td', null, name), h('td', { class: 'num' }, s.dong), h('td', { class: 'num' }, s.tao_moi), h('td', { class: 'num' }, s.cap_nhat), h('td', { class: 'num' }, s.loi)));
    result.append(...[
      r.so_loi
        ? h('div', { class: 'banner bad' }, icon('warn', 18), h('span', null, `Có ${r.so_loi} lỗi, chưa nhập gì. Sửa file rồi kiểm tra lại.`))
        : h('div', { class: `banner ${r.ap_dung ? 'ok' : 'warn'}` }, icon(r.ap_dung ? 'check' : 'warn', 18), h('span', null, r.ap_dung ? `Đã nhập xong.${r.sao_luu ? ` Bản sao lưu trước khi nhập: data/backups/${r.sao_luu}` : ''}` : 'File hợp lệ. Bấm "Nhập vào hệ thống" để ghi dữ liệu.')),
      rows.length ? h('table', { class: 't', style: 'margin-top:12px' }, h('thead', null, h('tr', null, ['Sheet', 'Số dòng', 'Tạo mới', 'Cập nhật', 'Lỗi'].map(t => h('th', null, t)))), h('tbody', null, rows)) : null,
      r.tong?.du_no != null ? h('p', { class: 'hint', style: 'margin-top:8px' }, `Số dư đầu kỳ: tổng Nợ ${money(r.tong.du_no)} · tổng Có ${money(r.tong.du_co)}`) : null,
      r.canh_bao?.length ? h('div', { style: 'margin-top:12px' }, h('b', null, 'Cảnh báo'), h('ul', { style: 'margin:4px 0 0 18px' }, r.canh_bao.map(w => h('li', null, `${w.sheet}${w.row ? ` dòng ${w.row}` : ''}: ${w.message}`)))) : null,
      r.loi?.length ? h('div', { style: 'margin-top:12px' }, h('b', null, 'Lỗi cần sửa'), h('table', { class: 't' }, h('thead', null, h('tr', null, ['Sheet', 'Dòng', 'Nội dung'].map(t => h('th', null, t)))), h('tbody', null, r.loi.map(e => h('tr', null, h('td', null, e.sheet), h('td', { class: 'num' }, e.row || ''), h('td', null, e.message)))))) : null,
    ].filter(Boolean));
    apply.disabled = !!r.so_loi || r.ap_dung;
  };
  check.onclick = async () => { try { const r = await send(false); if (r) show(r); } catch (ex) { toast(ex.message, true); } };
  apply.onclick = async () => {
    if (!(await confirmBox(`Số dư đầu kỳ và tồn kho năm ${nam.value} của các sheet có dữ liệu sẽ được thay thế. Chương trình tự sao lưu trước khi nhập. Tiếp tục?`, 'Nhập'))) return;
    try { const r = await send(true); if (r) { show(r); if (r.ap_dung) toast('Đã nhập dữ liệu'); } } catch (ex) { toast(ex.message, true); }
  };
  file.addEventListener('change', () => { apply.disabled = true; clear(result); });

  page.append(head('Hệ thống', 'Nhập dữ liệu từ Excel'), h('section', { class: 'card pad', style: 'max-width:900px;display:flex;flex-direction:column;gap:16px' },
    h('div', null, h('b', null, 'Bước 1. Tải file mẫu'), h('p', { class: 'hint', style: 'margin:4px 0 8px' }, 'Gồm các sheet Đối tượng (khách hàng, nhà cung cấp), Vật tư, Số dư tài khoản, Tồn kho đầu kỳ và phần hướng dẫn. Điền dữ liệu của bạn vào đúng các cột.'),
      h('a', { class: 'btn', href: '/api/import/template', download: 'mau-nhap-du-lieu.xlsx' }, icon('download', 16), 'Tải file mẫu')),
    h('div', null, h('b', null, 'Bước 2. Chọn năm và file đã điền'), h('div', { style: 'display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin-top:8px' }, fld('Năm của số dư đầu kỳ', nam), fld('File Excel (.xlsx)', file))),
    h('div', null, h('b', null, 'Bước 3. Kiểm tra rồi nhập'), h('div', { style: 'display:flex;gap:12px;margin-top:8px' }, check, apply)),
    result));
}
