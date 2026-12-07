import { h, clear, fmt, fmtZero, fmtDate, downloadBlob, toast, nameHint, setFieldError, clearFieldError, foldable } from '../ui.js';
import { icon } from '../icons.js';
import { get, qs, lookup } from '../api.js';
import { printPage } from '../print.js';
import { rangePicker, datePicker } from '../period.js';

const DEFS = {
  cashbook: { title: 'Sổ quỹ tiền mặt', api: 'ledger', fixedTk: '111', fields: ['range'], form: 'S07-DN' },
  ledger: { title: 'Sổ chi tiết tài khoản', api: 'ledger', fields: ['tk', 'range', 'dt'], form: 'S38-DN' },
  'debt-detail': { title: 'Sổ chi tiết công nợ', api: 'ledger', fields: ['tk', 'range', 'dt'], defaultTk: '131', form: 'S31-DN' },
  'debt-summary': { title: 'Tổng hợp công nợ', api: 'debt-summary', fields: ['tk', 'range'], defaultTk: '131' },
  'trial-balance': { title: 'Bảng cân đối số phát sinh', api: 'trial-balance', fields: ['range', 'level'] },
  'balance-sheet': { title: 'Bảng cân đối kế toán', api: 'balance-sheet', fields: ['asof'], form: 'B01-DN' },
  'income-statement': { title: 'Báo cáo kết quả hoạt động kinh doanh', api: 'income-statement', fields: ['range'], form: 'B02-DN' },
  'stock-summary': { title: 'Tổng hợp nhập - xuất - tồn', api: 'stock-summary', fields: ['range', 'kho'], form: 'S10-DN' },
  'stock-card': { title: 'Thẻ kho / sổ chi tiết vật tư', api: 'stock-card', fields: ['vt', 'range', 'kho'], form: 'S12-DN' },
  'general-journal': { title: 'Sổ nhật ký chung', api: 'general-journal', fields: ['range'], form: 'S03a-DN' },
  'cash-flow': { title: 'Báo cáo lưu chuyển tiền tệ', api: 'cash-flow', fields: ['range', 'pp'], form: 'B03-DN' },
  'cit-provisional': { title: 'Thuế thu nhập doanh nghiệp tạm tính', api: 'cit-provisional', fields: ['quy'] },
  'phan-tich': { title: 'Phân tích phát sinh theo khoản mục / hợp đồng / bộ phận / sản phẩm', api: 'phan-tich', fields: ['range', 'dim', 'tkpt'] },
  'tuoi-no': { title: 'Công nợ theo tuổi nợ', api: 'tuoi-no', fields: ['tk', 'asof'], defaultTk: '131' },
  'ke-hoach': { title: 'So sánh kế hoạch với thực tế', api: 'ke-hoach', fields: ['thang2'] },
  'tncn-thang': { title: 'Bảng kê khấu trừ thuế TNCN theo tháng', api: 'tncn-thang', fields: ['thang'] },
  'tncn-quyet-toan': { title: 'Bảng quyết toán thuế TNCN năm', api: 'tncn-quyet-toan', fields: [] },
  'bang-khau-hao': { title: 'Bảng tính và phân bổ khấu hao TSCĐ', api: 'bang-khau-hao', fields: ['thang'] },
  'bang-phan-bo': { title: 'Bảng phân bổ công cụ dụng cụ', api: 'bang-phan-bo', fields: ['thang'] },
};
const th = (t, cls = '') => h('th', { class: cls }, t);

// One scroll per page: a book as wide as the page or narrower scrolls with the page, its heading row and total row stuck
// to the window (class flow); only a book wider than the page keeps its own box, which also pans sideways.
const flowBoxes = new ResizeObserver(entries => {
  for (const { target: box } of entries) {
    const table = box.querySelector(':scope > table');
    if (table) box.classList.toggle('flow', table.offsetWidth <= box.clientWidth + 1);
  }
});

export async function reportPage(page, ctx, name) {
  const def = DEFS[name];
  if (!def) throw new Error('Báo cáo không tồn tại');
  const nam = ctx.state.year;
  const [company, accounts, objects] = await Promise.all([get('/api/dvcs'), lookup('tk'), get('/api/cat/dt?limit=5000').then(r => r.rows)]);
  const P = ctx.params;
  const now = new Date();
  const p = { tu: P.tu || '', den: P.den || '', tk: def.fixedTk || P.tk || def.defaultTk || '', ma_dt: P.ma_dt || '', level: P.level || '',
    thang: P.thang || String(now.getFullYear() === nam ? Math.max(1, now.getMonth() + 1) : 12), quy: P.quy || String(now.getFullYear() === nam ? Math.ceil((now.getMonth() + 1) / 3) : 4),
    ma_vt: P.ma_vt || '', ma_kho: P.ma_kho || '', pp: P.pp || 'truc_tiep', dim: P.dim || 'ma_km', tkpt: P.tkpt || '5,6,7,8', tu_thang: P.tu_thang || '1', den_thang: P.den_thang || '12' };
  const [items, khos] = await Promise.all([lookup('vt'), lookup('kho')]);
  const out = h('div', { style: 'display:flex;flex-direction:column;gap:20px' });
  let last = null;

  const params = () => {
    const q = { nam, tu: p.tu, den: p.den };
    if (def.fields.includes('tk') || def.fixedTk) q.tk = p.tk;
    if (def.fields.includes('dt')) q.ma_dt = p.ma_dt;
    if (def.fields.includes('level')) q.level = p.level;
    if (def.fields.includes('asof')) delete q.tu;
    if (def.fields.includes('thang')) { q.thang = p.thang; delete q.tu; delete q.den; }
    if (def.fields.includes('quy')) { q.quy = p.quy; delete q.tu; delete q.den; }
    if (def.fields.includes('dim')) { q.dim = p.dim; q.tk = p.tkpt; }
    if (def.fields.includes('thang2')) { q.tu_thang = p.tu_thang; q.den_thang = p.den_thang; delete q.tu; delete q.den; }
    if (name === 'tuoi-no') { q.den_ngay = p.den; delete q.den; }
    if (name === 'tncn-quyet-toan') { delete q.tu; delete q.den; }
    if (def.fields.includes('vt')) q.ma_vt = p.ma_vt;
    if (def.fields.includes('kho')) q.ma_kho = p.ma_kho;
    if (def.fields.includes('pp')) q.phuong_phap = p.pp;
    return q;
  };

  // Date filters: both dates filled, from <= to, and inside the working year (the books are kept per year, so other years would just come back empty).
  const checkDates = () => {
    if (picker) return picker.check();
    const keys = ['tu', 'den'].filter(k => inputs[k]);
    keys.forEach(k => clearFieldError(inputs[k]));
    for (const k of keys) if (!p[k]) { setFieldError(inputs[k], 'Chọn ngày'); inputs[k].focus(); return false; }
    if (inputs.tu && inputs.den && p.tu > p.den) { setFieldError(inputs.den, 'Đến ngày phải sau hoặc bằng từ ngày'); inputs.den.focus(); return false; }
    for (const k of keys) if (Number(p[k].slice(0, 4)) !== nam) { setFieldError(inputs[k], `Ngoài năm làm việc ${nam}. Đổi năm ở góc trên bên phải`); inputs[k].focus(); return false; }
    return true;
  };

  const run = async () => {
    out.querySelectorAll('.scroll-y').forEach(b => flowBoxes.unobserve(b));
    clear(out);
    if (!checkDates()) { fold.open(); out.append(h('div', { class: 'card empty' }, 'Sửa ngày được tô đỏ để xem báo cáo')); return; }
    if (def.fields.includes('tk') && !p.tk) { fold.open(); out.append(h('div', { class: 'card empty' }, 'Chọn tài khoản để xem báo cáo')); return; }
    if (def.fields.includes('vt') && !p.ma_vt) { fold.open(); out.append(h('div', { class: 'card empty' }, 'Chọn vật tư để xem thẻ kho')); return; }
    try {
      last = await get(`/api/reports/${def.api}?${qs(params())}`);
      ctx.setTitle(name === 'stock-card' ? `Thẻ kho ${last.ma_vt}` : last.tk && name !== 'debt-summary' ? `${def.title.replace('Sổ chi tiết tài khoản', 'Sổ chi tiết TK')} ${last.tk}`.replace('Sổ chi tiết công nợ', 'Công nợ') : def.title);
      out.append(h('section', { class: 'paper' }, header(company, def, last, nam), bodyOf(name, last)));
      out.querySelectorAll('.scroll-y').forEach(b => flowBoxes.observe(b));
    } catch (ex) { out.append(h('div', { class: 'banner bad' }, icon('warn', 20), h('span', null, ex.message))); }
  };

  const exportXlsx = async () => {
    if (!checkDates()) return;
    try {
      const res = await fetch(`/api/reports/${def.api}?${qs({ ...params(), format: 'xlsx' })}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadBlob(`${name}-${nam}.xlsx`, await res.blob());
    } catch (ex) { toast(ex.message, true); }
  };

  // code inputs (account, object, item) show the name of what was typed; a comma list shows the last code
  const lastCode = fn => code => fn(code.split(',').pop().trim().toUpperCase());
  const acctName = new Map(accounts.map(a => [a.tk, a.ten_tk]));
  const objName = new Map(objects.map(o => [o.ma_dt, o.ten_dt]));
  const itemName = new Map(items.map(o => [o.ma_vt, o.ten_vt]));
  KHO_NAMES = new Map(khos.map(k => [k.ma_kho, k.ten_kho]));
  ACCT_NAMES = new Map(accounts.map(a => [a.tk, a.ten_tk]));
  const inputs = {};
  const fld = (labelText, attrs, key, resolve) => {
    const input = h('input', { class: 'inp', ...attrs, onchange: e => { p[key] = e.target.value.trim(); clearFieldError(e.target); } });
    inputs[key] = input;
    return h('label', { class: 'fld' }, h('span', { class: 'lbl' }, labelText), input, resolve ? nameHint(input, lastCode(resolve)) : null);
  };
  ctx.keys.F7 = () => printPage();
  const picker = def.fields.includes('range')
    ? rangePicker({ nam, tu: p.tu, den: p.den, onChange: (a, b) => { p.tu = a; p.den = b; run(); } })
    : def.fields.includes('asof') ? datePicker({ nam, den: p.den, label: name === 'tuoi-no' ? 'Tính tuổi nợ tại ngày' : 'Tại ngày', onChange: d => { p.den = d; run(); } }) : null;
  if (picker && def.fields.includes('range')) { const r = picker.value(); p.tu = r.tu; p.den = r.den; }
  else if (picker) p.den = picker.value();
  // the report's parameters fold into one line once the report is on screen
  const DIM = { ma_km: 'Khoản mục phí', ma_hd: 'Hợp đồng', ma_bp: 'Bộ phận', ma_sp: 'Sản phẩm, công trình' };
  const fold = foldable({
    key: `fold:rep:${name}`, editText: 'Đổi tham số', label: 'Tham số báo cáo',
    items: () => [
      def.fields.includes('range') ? ['Kỳ', `${fmtDate(p.tu)} – ${fmtDate(p.den)}`] : null,
      def.fields.includes('asof') ? [name === 'tuoi-no' ? 'Tại ngày' : 'Tại ngày', fmtDate(p.den)] : null,
      def.fields.includes('thang') ? ['Tháng', `${p.thang}/${nam}`] : null,
      def.fields.includes('quy') ? ['Quý', `${p.quy}/${nam}`] : null,
      def.fields.includes('thang2') ? ['Tháng', `${p.tu_thang} – ${p.den_thang}/${nam}`] : null,
      def.fields.includes('tk') || def.fixedTk ? ['Tài khoản', p.tk, ACCT_NAMES.get(p.tk) || ''] : null,
      def.fields.includes('dt') ? ['Đối tượng', p.ma_dt || 'Tất cả'] : null,
      def.fields.includes('vt') ? ['Vật tư', p.ma_vt] : null,
      def.fields.includes('kho') ? ['Kho', p.ma_kho || 'Tất cả'] : null,
      def.fields.includes('dim') ? ['Phân tích theo', DIM[p.dim] || p.dim] : null,
      def.fields.includes('tkpt') ? ['Đầu số TK', p.tkpt] : null,
      def.fields.includes('level') ? ['Đến cấp', p.level ? `Cấp ${p.level}` : 'Tất cả'] : null,
      def.fields.includes('pp') ? ['Phương pháp', p.pp === 'gian_tiep' ? 'Gián tiếp' : 'Trực tiếp'] : null,
    ],
  });
  if (!p.tu) p.tu = `${nam}-01-01`;
  if (!p.den) p.den = `${nam}-12-31`;
  page.append(
    h('datalist', { id: 'dl-tk' }, accounts.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('datalist', { id: 'dl-dt' }, objects.map(o => h('option', { value: o.ma_dt }, o.ten_dt))),
    h('datalist', { id: 'dl-vt' }, items.map(o => h('option', { value: o.ma_vt }, o.ten_vt))),
    h('div', { class: 'page-head no-print' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Báo cáo'), h('h1', null, def.title)),
      h('button', { class: 'btn', type: 'button', onclick: exportXlsx }, icon('download', 16), 'Xuất Excel'),
      h('button', { class: 'btn pri', type: 'button', onclick: () => printPage() }, icon('print', 16), 'In báo cáo ', h('span', { class: 'kbd' }, 'F7'))),
    fold.summary, fold.attach(h('section', { class: 'card pad no-print' }, h('div', { style: 'display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end' },
      picker ? picker.el : null,
      def.fields.includes('tk') ? h('div', { style: 'flex:1 1 260px' }, fld(name === 'debt-summary' ? 'Tài khoản (cách nhau dấu phẩy)' : 'Tài khoản', { list: 'dl-tk', value: p.tk }, 'tk', c => acctName.get(c))) : null,
      def.fields.includes('dt') ? h('div', { style: 'flex:1 1 200px' }, fld('Đối tượng', { list: 'dl-dt', value: p.ma_dt, placeholder: 'Tất cả' }, 'ma_dt', c => objName.get(c))) : null,
      def.fields.includes('dim') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Phân tích theo'), h('select', { class: 'inp', onchange: e => { p.dim = e.target.value; } }, [['ma_km', 'Khoản mục phí'], ['ma_hd', 'Hợp đồng'], ['ma_bp', 'Bộ phận'], ['ma_sp', 'Sản phẩm, công trình']].map(([v, t]) => h('option', { value: v, selected: v === p.dim }, t)))) : null,
      def.fields.includes('tkpt') ? h('div', { style: 'flex:1 1 200px' }, fld('Tài khoản (đầu số, cách nhau dấu phẩy)', { value: p.tkpt }, 'tkpt')) : null,
      def.fields.includes('thang2') ? [fld('Từ tháng', { type: 'number', min: '1', max: '12', value: p.tu_thang }, 'tu_thang'), fld('Đến tháng', { type: 'number', min: '1', max: '12', value: p.den_thang }, 'den_thang')] : null,
      def.fields.includes('thang') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tháng'), h('select', { class: 'inp', onchange: e => { p.thang = e.target.value; } }, Array.from({ length: 12 }, (_, i) => i + 1).map(m => h('option', { value: m, selected: String(m) === p.thang }, `Tháng ${m}`)))) : null,
      def.fields.includes('quy') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Quý'), h('select', { class: 'inp', onchange: e => { p.quy = e.target.value; } }, [1, 2, 3, 4].map(m => h('option', { value: m, selected: String(m) === p.quy }, `Quý ${m}`)))) : null,
      def.fields.includes('vt') ? h('div', { style: 'flex:1 1 240px' }, fld('Vật tư', { list: 'dl-vt', value: p.ma_vt }, 'ma_vt', c => itemName.get(c))) : null,
      def.fields.includes('kho') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Kho'), h('select', { class: 'inp', onchange: e => { p.ma_kho = e.target.value; } }, h('option', { value: '' }, 'Tất cả kho'), khos.map(k => h('option', { value: k.ma_kho, selected: k.ma_kho === p.ma_kho }, `${k.ma_kho} – ${k.ten_kho}`)))) : null,
      def.fields.includes('pp') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Phương pháp'), h('select', { class: 'inp', onchange: e => { p.pp = e.target.value; } }, [['truc_tiep', 'Trực tiếp'], ['gian_tiep', 'Gián tiếp']].map(([v, t]) => h('option', { value: v, selected: v === p.pp }, t)))) : null,
      def.fields.includes('level') ? h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Đến cấp'), h('select', { class: 'inp', onchange: e => { p.level = e.target.value; } },
        [['', 'Tất cả'], ['1', 'Cấp 1'], ['2', 'Cấp 2'], ['3', 'Cấp 3']].map(([v, t]) => h('option', { value: v, selected: v === p.level }, t)))) : null,
      h('button', { class: 'btn pri', type: 'button', onclick: run }, 'Xem báo cáo'), fold.closeBtn))),
    out);
  // every filter refreshes the report when changed (the date picker already did): a stale report must never sit under a changed filter
  let autoTimer;
  page.querySelector('section.card.pad.no-print')?.addEventListener('change', e => { if (e.target.closest('.period')) return; clearTimeout(autoTimer); autoTimer = setTimeout(run, 150); });
  await run();
}

function header(company, def, data, nam) {
  const period = data.tu_thang ? `Tháng ${data.tu_thang} đến tháng ${data.den_thang}/${data.nam}` : data.thang ? `Tháng ${data.thang}/${data.nam}` : data.quy ? `Quý ${data.quy}/${data.nam}` : data.tu ? `Từ ngày ${fmtDate(data.tu)} đến ngày ${fmtDate(data.den)}` : `Tại ngày ${fmtDate(data.den)}`;
  return h('div', null,
    h('div', { class: 'meta' }, h('div', null, h('b', null, (company.ten_dvcs || '').toUpperCase()), h('div', { class: 'hint' }, company.dia_chi || '')),
      h('div', { style: 'text-align:right' }, def.form ? h('div', { class: 'hint' }, `Mẫu số ${def.form}`) : null, h('div', { class: 'hint' }, `Năm làm việc ${nam}`))),
    h('h1', { class: 'rt' }, def.title),
    data.ten_tk ? h('div', { class: 'sub-t', style: 'font-weight:600' }, `Tài khoản ${data.tk} – ${data.ten_tk}`) : null,
    h('div', { class: 'sub-t hint' }, `${period} · Đơn vị tính: đồng`),
    h('div', { style: 'height:14px' }));
}

function bodyOf(name, d) {
  if (name === 'trial-balance') return trialBalance(d);
  if (name === 'debt-summary') return debtSummary(d);
  if (name === 'balance-sheet') return statement(d, [['Số cuối kỳ', 'cuoi_ky'], ['Số đầu năm', 'dau_nam']], d.can_doi ? null : `Bảng cân đối kế toán chưa cân: chênh lệch ${fmt(d.chenh_lech)}`);
  if (name === 'income-statement') return statement(d, [['Kỳ này', 'ky_nay'], ['Kỳ trước', 'ky_truoc']]);
  if (name === 'phan-tich') return simpleTable(d.rows, [['ma', d.ten_chieu || 'Mã'], ['ten', 'Tên'], ['no', 'Phát sinh Nợ', 1], ['co', 'Phát sinh Có', 1], ['chenh_lech', 'Có - Nợ', 1]], d.tong.no, 'no');
  if (name === 'tuoi-no') return simpleTable(d.rows, [['ma_dt', 'Mã đối tượng'], ['ten_dt', 'Tên đối tượng'], ['chua_den_han', 'Chưa đến hạn', 1], ['d1_30', '1 - 30 ngày', 1], ['d31_60', '31 - 60 ngày', 1], ['d61_90', '61 - 90 ngày', 1], ['d91', 'Trên 90 ngày', 1], ['tra_truoc', 'Trả trước', 1], ['tong', 'Tổng nợ', 1]], d.tong.tong, 'tong');
  if (name === 'ke-hoach') return simpleTable(d.rows, [['tk', 'Tài khoản'], ['ten_tk', 'Tên tài khoản'], ['loai', 'Loại'], ['ke_hoach', 'Kế hoạch', 1], ['thuc_te', 'Thực tế', 1], ['chenh_lech', 'Chênh lệch', 1], ['ty_le', 'Đạt (%)', 1]], d.rows.reduce((s, r) => s + r.chenh_lech, 0), 'chenh_lech');
  if (name === 'tncn-thang') return simpleTable(d.rows, [['ma_nv', 'Mã NV'], ['ten_nv', 'Họ tên'], ['ma_so_thue', 'MST'], ['thu_nhap', 'Thu nhập', 1], ['bao_hiem', 'Bảo hiểm', 1], ['giam_tru', 'Giảm trừ', 1], ['tinh_thue', 'TN tính thuế', 1], ['thue', 'Thuế khấu trừ', 1]], d.tong.thue, 'thue');
  if (name === 'tncn-quyet-toan') return h('div', null, simpleTable(d.rows, [['ma_nv', 'Mã NV'], ['ten_nv', 'Họ tên'], ['ma_so_thue', 'MST'], ['so_thang', 'Số tháng', 1], ['thu_nhap', 'Thu nhập', 1], ['tinh_thue', 'TN tính thuế', 1], ['thue_phai_nop', 'Thuế phải nộp', 1], ['thue_da_khau_tru', 'Đã khấu trừ', 1], ['con_phai_nop', 'Còn phải nộp', 1]], d.tong.con_phai_nop, 'con_phai_nop'), h('p', { class: 'hint', style: 'margin-top:10px' }, d.ghi_chu));
  if (name === 'stock-summary') return stockSummary(d);
  if (name === 'stock-card') return stockCard(d);
  if (name === 'general-journal') return journal(d);
  if (name === 'cash-flow') return cashFlow(d);
  if (name === 'cit-provisional') return cit(d);
  if (name === 'bang-khau-hao') return simpleTable(d.rows, [['ma_ts', 'Mã TS'], ['ten_ts', 'Tên tài sản'], ['nguyen_gia', 'Nguyên giá', 1], ['hm_dau', 'Hao mòn đầu kỳ', 1], ['khau_hao', 'Khấu hao kỳ', 1], ['hm_cuoi', 'Hao mòn cuối kỳ', 1], ['con_lai', 'Giá trị còn lại', 1]], d.tong, 'khau_hao');
  if (name === 'bang-phan-bo') return simpleTable(d.rows, [['ma_cc', 'Mã CC'], ['ten_cc', 'Tên công cụ'], ['gia_tri', 'Giá trị', 1], ['da_pb_dau', 'Đã PB đầu kỳ', 1], ['phan_bo', 'Phân bổ kỳ', 1], ['da_pb_cuoi', 'Đã PB cuối kỳ', 1], ['con_lai', 'Còn lại', 1]], d.tong, 'phan_bo');
  return ledger(d);
}

function ledger(d) {
  const rows = d.rows.map(r => h('tr', null,
    // the voucher number opens the voucher, as in the general journal and the stock card (also used by the cash book and debt detail)
    h('td', { style: 'white-space:nowrap' }, fmtDate(r.ngay_ct)), h('td', { style: 'font-weight:600' }, r.ct_id ? h('a', { href: `#/voucher/${r.ma_ct}/${r.ct_id}`, style: 'color:var(--pen-text)' }, r.so_ct) : r.so_ct), h('td', null, r.dien_giai, r.ten_dt ? h('span', { class: 'hint' }, ` · ${r.ten_dt}`) : ''),
    tkCell(r.tk_du), h('td', { class: 'num' }, fmtZero(r.ps_no)), h('td', { class: 'num' }, fmtZero(r.ps_co)),
    h('td', { class: 'num', style: 'font-weight:600' }, r.du_no ? fmt(r.du_no) : r.du_co ? `${fmt(r.du_co)} Có` : '')));
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, th('Ngày'), th('Số CT'), th('Diễn giải'), th('TK đối ứng'), th('Phát sinh Nợ', 'num'), th('Phát sinh Có', 'num'), th('Số dư', 'num'))),
    h('tbody', null,
      h('tr', { class: 'grp' }, h('td'), h('td'), h('td', null, 'Số dư đầu kỳ'), h('td'), h('td'), h('td'), h('td', { class: 'num' }, d.dau_no ? fmt(d.dau_no) : d.dau_co ? `${fmt(d.dau_co)} Có` : '0')),
      rows.length ? rows : h('tr', null, h('td', { colspan: 7, class: 'empty' }, 'Không có phát sinh trong kỳ'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: 4 }, 'Cộng phát sinh · Số dư cuối kỳ'), h('td', { class: 'num' }, fmt(d.tong_ps_no)), h('td', { class: 'num' }, fmt(d.tong_ps_co)),
      h('td', { class: 'num' }, d.cuoi_no ? fmt(d.cuoi_no) : d.cuoi_co ? `${fmt(d.cuoi_co)} Có` : '0')))));
}

// names for the code-only cells of the books (hover shows the account name; "1111,1121" lists each)
let KHO_NAMES = new Map();
let ACCT_NAMES = new Map();
const tkCell = code => {
  const names = String(code ?? '').split(',').map(c => c.trim()).filter(Boolean).map(c => `${c}: ${ACCT_NAMES.get(c) || 'chưa có tài khoản'}`);
  return h('td', { title: names.join('\n') }, code, names.length ? h('span', { class: 'sr' }, ` (${names.join('; ')})`) : null);     // the names are also in the text: screen readers and touch have no hover
};
const SIDES = ['dau_no', 'dau_co', 'ps_no', 'ps_co', 'cuoi_no', 'cuoi_co'];
function trialBalance(d) {
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, th('Tài khoản'), th('Tên tài khoản', 'nm'), th('Dư đầu Nợ', 'num'), th('Dư đầu Có', 'num'), th('PS Nợ', 'num'), th('PS Có', 'num'), th('Dư cuối Nợ', 'num'), th('Dư cuối Có', 'num'))),
    h('tbody', null, d.rows.length ? d.rows.map(r => h('tr', { class: r.bac === 1 ? 'grp' : '' },
      h('td', { style: 'font-weight:600' }, r.tk), h('td', { class: 'nm', style: `padding-left:${12 + (r.bac - 1) * 16}px${r.bac > 1 ? ';color:var(--ink2)' : ''}` }, r.ten_tk), SIDES.map(k => h('td', { class: 'num' }, fmtZero(r[k]))))) : h('tr', null, h('td', { colspan: 8, class: 'empty' }, 'Không có số liệu'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: 2 }, 'Tổng cộng'), SIDES.map(k => h('td', { class: 'num' }, fmt(d.totals[k])))))));
}

function debtSummary(d) {
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, th('Mã đối tượng'), th('Tên đối tượng'), th('Dư đầu Nợ', 'num'), th('Dư đầu Có', 'num'), th('PS Nợ', 'num'), th('PS Có', 'num'), th('Dư cuối Nợ', 'num'), th('Dư cuối Có', 'num'))),
    h('tbody', null, d.rows.length ? d.rows.map(r => h('tr', null, h('td', { style: 'font-weight:600' }, r.ma_dt), h('td', null, r.ten_dt), SIDES.map(k => h('td', { class: 'num' }, fmtZero(r[k]))))) : h('tr', null, h('td', { colspan: 8, class: 'empty' }, 'Không có số liệu'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: 2 }, 'Tổng cộng'), SIDES.map(k => h('td', { class: 'num' }, fmt(d.totals[k])))))));
}

function statement(d, cols, warning) {
  return h('div', null,
    warning ? h('div', { class: 'banner bad', style: 'margin-bottom:12px' }, icon('warn', 18), h('span', null, warning)) : null,
    h('div', { class: 'scroll-x' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, th('Chỉ tiêu'), th('Mã số'), th('Thuyết minh'), cols.map(([t]) => th(t, 'num')))),
      h('tbody', null, d.rows.map(r => h('tr', { class: r.bold ? 'grp' : '' },
        h('td', { style: `padding-left:${12 + Math.max(0, (r.bac || 1) - 2) * 6}px` }, r.chi_tieu), h('td', null, r.ma_so), h('td', null, r.thuyet_minh),
        cols.map(([, k]) => h('td', { class: 'num' }, r.ma_so ? fmt(r[k]) : ''))))))));
}


function stockSummary(d) {
  const N = k => h('td', { class: 'num' }, fmtZero(k));
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't', style: 'min-width:1000px' },
    h('thead', null, h('tr', null, th('Mã vật tư'), th('Tên vật tư'), th('ĐVT'), th('Tồn đầu SL', 'num'), th('Tồn đầu GT', 'num'), th('Nhập SL', 'num'), th('Nhập GT', 'num'), th('Xuất SL', 'num'), th('Xuất GT', 'num'), th('Tồn cuối SL', 'num'), th('Tồn cuối GT', 'num'))),
    h('tbody', null, d.rows.length ? d.rows.map(r => h('tr', null, h('td', { style: 'font-weight:600' }, h('a', { href: `#/rep/stock-card?ma_vt=${r.ma_vt}`, style: 'color:var(--pen-text)' }, r.ma_vt)), h('td', null, r.ten_vt), h('td', null, r.dvt),
      N(r.dau_sl), N(r.dau_tien), N(r.nhap_sl), N(r.nhap_tien), N(r.xuat_sl), N(r.xuat_tien), N(r.cuoi_sl), N(r.cuoi_tien))) : h('tr', null, h('td', { colspan: 11, class: 'empty' }, 'Không có số liệu'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: 4 }, 'Tổng cộng giá trị'), h('td', { class: 'num' }, fmt(d.totals.dau_tien)), h('td'), h('td', { class: 'num' }, fmt(d.totals.nhap_tien)), h('td'), h('td', { class: 'num' }, fmt(d.totals.xuat_tien)), h('td'), h('td', { class: 'num' }, fmt(d.totals.cuoi_tien))))));
}
function stockCard(d) {
  const N = k => h('td', { class: 'num' }, fmtZero(k));
  return h('div', null, h('div', { class: 'sub-t', style: 'font-weight:600;margin-bottom:8px' }, `${d.ma_vt} – ${d.ten_vt} (${d.dvt || 'ĐVT'})`),
    h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, th('Ngày'), th('Chứng từ'), th('Kho'), th('Nhập SL', 'num'), th('Nhập GT', 'num'), th('Xuất SL', 'num'), th('Xuất GT', 'num'), th('Tồn SL', 'num'), th('Tồn GT', 'num'))),
      h('tbody', null, h('tr', { class: 'grp' }, h('td', { colspan: 7 }, 'Tồn đầu kỳ'), h('td', { class: 'num' }, fmt(d.dau.sl)), h('td', { class: 'num' }, fmt(d.dau.tien))),
        d.rows.map(r => h('tr', null, h('td', { style: 'white-space:nowrap' }, fmtDate(r.ngay_ct)), h('td', { style: 'font-weight:600' }, h('a', { href: `#/voucher/${r.ma_ct}/${r.ct_id}`, style: 'color:var(--pen-text)' }, r.so_ct)), h('td', null, r.ma_kho, h('span', { class: 'cname' }, KHO_NAMES.get(r.ma_kho) || '')),
          N(r.nhap_sl), N(r.nhap_tien), N(r.xuat_sl), N(r.xuat_tien), h('td', { class: 'num', style: 'font-weight:600' }, fmt(r.ton_sl)), h('td', { class: 'num' }, fmt(r.ton_tien))))),
      h('tfoot', null, h('tr', null, h('td', { colspan: 7 }, 'Tồn cuối kỳ'), h('td', { class: 'num' }, fmt(d.cuoi.sl)), h('td', { class: 'num' }, fmt(d.cuoi.tien)))))));
}
function journal(d) {
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, th('Ngày ghi sổ'), th('Chứng từ'), th('Diễn giải'), th('TK Nợ'), th('TK Có'), th('Số tiền', 'num'))),
    h('tbody', null, d.rows.length ? d.rows.map(r => h('tr', null, h('td', { style: 'white-space:nowrap' }, fmtDate(r.ngay_ct)), h('td', { style: 'font-weight:600' }, h('a', { href: `#/voucher/${r.ma_ct}/${r.ct_id}`, style: 'color:var(--pen-text)' }, r.so_ct)), h('td', null, r.dien_giai),
      tkCell(r.tk_no), tkCell(r.tk_co), h('td', { class: 'num' }, fmt(r.tien)))) : h('tr', null, h('td', { colspan: 6, class: 'empty' }, 'Không có phát sinh'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: 5 }, 'Cộng phát sinh'), h('td', { class: 'num' }, fmt(d.tong))))));
}
function cashFlow(d) {
  return h('div', null,
    h('div', { class: `banner ${d.khop ? 'ok' : 'warn'}`, style: 'margin-bottom:12px' }, icon(d.khop ? 'check' : 'warn', 18), h('span', null, d.khop ? `Tiền cuối kỳ khớp sổ cái (${fmt(d.tien_cuoi_ky_so_cai)}).` : `Tiền cuối kỳ lệch sổ cái ${fmt(d.chenh_lech)} (có nghiệp vụ không bằng tiền ảnh hưởng báo cáo gián tiếp).`)),
    h('div', { class: 'scroll-x' }, h('table', { class: 't' }, h('thead', null, h('tr', null, th('Chỉ tiêu'), th('Mã số'), th('Số tiền', 'num'))),
      h('tbody', null, d.rows.map(r => h('tr', { class: r.bold ? 'grp' : '' }, h('td', null, r.chi_tieu), h('td', null, r.ma_so), h('td', { class: 'num' }, r.gia_tri === null ? '' : (r.gia_tri < 0 ? `(${fmt(-r.gia_tri)})` : fmt(r.gia_tri)))))))));
}
function cit(d) {
  const row = (l, v, b) => h('tr', { class: b ? 'grp' : '' }, h('td', null, l), h('td', { class: 'num' }, v));
  return h('div', null, h('table', { class: 't' }, h('tbody', null,
    row('Lợi nhuận kế toán lũy kế từ đầu năm', fmt(d.loi_nhuan_ke_toan)), row('Điều chỉnh tăng/giảm (tham số M_Dieu_Chinh_TNDN)', fmt(d.dieu_chinh)), row('Thu nhập chịu thuế', fmt(d.thu_nhap_chiu_thue), true),
    row('Thuế suất', `${d.thue_suat}%`), row('Thuế TNDN phải nộp lũy kế', fmt(d.thue_phai_nop_luy_ke), true), row('Thuế đã nộp lũy kế (Nợ TK 3334)', fmt(d.thue_da_nop_luy_ke)), row('Thuế còn phải tạm nộp', fmt(d.thue_con_phai_nop), true))),
    h('p', { class: 'hint', style: 'margin-top:12px' }, d.ghi_chu));
}
function simpleTable(rows, cols, tong, tongKey) {
  return h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, cols.map(([, t, num]) => th(t, num ? 'num' : '')))),
    h('tbody', null, rows.length ? rows.map(r => h('tr', null, cols.map(([k, , num], i) => h('td', { class: num ? 'num' : '', style: i === 0 ? 'font-weight:600' : '' }, num ? fmt(r[k]) : r[k] ?? '')))) : h('tr', null, h('td', { colspan: cols.length, class: 'empty' }, 'Không có số liệu'))),
    h('tfoot', null, h('tr', null, h('td', { colspan: cols.length - 1 }, 'Tổng cộng'), h('td', { class: 'num' }, fmt(tong)))) ));
}
