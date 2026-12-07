import { h, today, nameHint } from '../ui.js';
import { icon } from '../icons.js';
import { get, qs, lookup } from '../api.js';
import { rangePicker, datePicker } from '../period.js';

// id, title, subtitle, route, params used by the form
const GROUPS = [
  { name: 'Báo cáo thuế', items: [
    { id: 'tokhai', title: 'Tờ khai thuế GTGT (Mẫu 01/GTGT)', note: 'Kèm phụ lục 01-1, 01-2 và xuất XML cho HTKK', code: '01', route: '#/tokhai', fields: ['tkperiod'] },
    { id: 'tax-in', title: 'Bảng kê hóa đơn, chứng từ mua vào', note: 'Thông tư 119/2014 · Tham số', code: 'TT119', route: '#/tax/in', fields: ['tk:1331', 'range', 'rate', 'sort'] },
    { id: 'tax-out', title: 'Bảng kê hóa đơn, chứng từ bán ra', note: 'Thông tư 119/2014 · Tham số', code: 'TT119', route: '#/tax/out', fields: ['tk:33311', 'range', 'rate', 'sort'] },
    { id: 'qt-tndn', title: 'Quyết toán thuế TNDN (Mẫu 03/TNDN)', note: 'Kèm xuất XML cho HTKK', code: '03', route: '#/quyettoan/tndn', fields: ['qtyear'] },
    { id: 'qt-tncn', title: 'Quyết toán thuế TNCN (Mẫu 05/QTT-TNCN)', note: 'Từ bảng lương cả năm', code: '05', route: '#/quyettoan/tncn', fields: ['qtyear'] },
  ] },
  { name: 'Sổ kế toán', items: [
    { id: 'journal', title: 'Sổ nhật ký chung', note: 'Mẫu S03a-DN', code: 'S03a', route: '#/rep/general-journal', fields: ['range'] },
    { id: 'ledger', title: 'Sổ chi tiết tài khoản', note: 'Mẫu S38-DN', code: 'S38', route: '#/rep/ledger', fields: ['tk', 'range', 'dt'] },
    { id: 'cashbook', title: 'Sổ quỹ tiền mặt', note: 'TK 111', code: 'S07', route: '#/rep/cashbook', fields: ['range'] },
    { id: 'debt-detail', title: 'Sổ chi tiết công nợ', note: 'Theo đối tượng', code: '', route: '#/rep/debt-detail', fields: ['tk:131', 'range', 'dt'] },
  ] },
  { name: 'Báo cáo công nợ', items: [
    { id: 'recv', title: 'Tổng hợp công nợ phải thu', note: 'TK 131', code: '', route: '#/rep/debt-summary', fixed: { tk: '131' }, fields: ['range'] },
    { id: 'pay', title: 'Tổng hợp công nợ phải trả', note: 'TK 331', code: '', route: '#/rep/debt-summary', fixed: { tk: '331' }, fields: ['range'] },
    { id: 'debt', title: 'Tổng hợp công nợ theo tài khoản', note: 'Chọn tài khoản', code: '', route: '#/rep/debt-summary', fields: ['tk:131', 'range'] },
  ] },
  { name: 'Báo cáo quyết toán – tài chính', items: [
    { id: 'tb', title: 'Bảng cân đối số phát sinh', note: 'Theo tài khoản', code: '', route: '#/rep/trial-balance', fields: ['range', 'level'] },
    { id: 'b01', title: 'Bảng cân đối kế toán', note: 'Mẫu B01-DN · TT200', code: 'B01', route: '#/rep/balance-sheet', fields: ['asof'] },
    { id: 'b02', title: 'Báo cáo kết quả hoạt động kinh doanh', note: 'Mẫu B02-DN · TT200', code: 'B02', route: '#/rep/income-statement', fields: ['range'] },
    { id: 'b03', title: 'Báo cáo lưu chuyển tiền tệ', note: 'Mẫu B03-DN · trực tiếp hoặc gián tiếp', code: 'B03', route: '#/rep/cash-flow', fields: ['range'] },
    { id: 'cit', title: 'Thuế TNDN tạm tính theo quý', note: 'Từ kết quả kinh doanh lũy kế', code: '', route: '#/rep/cit-provisional', fields: [] },
  ] },
  { name: 'Phân tích - Quản trị', items: [
    { id: 'pt', title: 'Phân tích theo khoản mục / hợp đồng / bộ phận / sản phẩm', note: 'Chọn chiều phân tích ở màn hình báo cáo', code: '', route: '#/rep/phan-tich', fields: ['range'] },
    { id: 'aging-r', title: 'Công nợ phải thu theo tuổi nợ', note: 'TK 131', code: '', route: '#/rep/tuoi-no', fixed: { tk: '131' }, fields: [] },
    { id: 'aging-p', title: 'Công nợ phải trả theo tuổi nợ', note: 'TK 331', code: '', route: '#/rep/tuoi-no', fixed: { tk: '331' }, fields: [] },
    { id: 'plan', title: 'So sánh kế hoạch với thực tế', note: 'Kế hoạch nhập ở Đầu kỳ › Kế hoạch', code: '', route: '#/rep/ke-hoach', fields: [] },
  ] },
  { name: 'Thuế TNCN', items: [
    { id: 'tn-m', title: 'Bảng kê khấu trừ thuế TNCN theo tháng', note: 'Từ bảng lương', code: '02-1', route: '#/rep/tncn-thang', fields: [] },
    { id: 'tn-y', title: 'Bảng quyết toán thuế TNCN năm', note: 'Từ bảng lương cả năm', code: '05', route: '#/rep/tncn-quyet-toan', fields: [] },
  ] },
  { name: 'Kho - Tài sản', items: [
    { id: 'nxt', title: 'Tổng hợp nhập - xuất - tồn', note: 'Theo vật tư', code: 'S10', route: '#/rep/stock-summary', fields: ['range'] },
    { id: 'card', title: 'Thẻ kho / sổ chi tiết vật tư', note: 'Chọn vật tư ở màn hình báo cáo', code: 'S12', route: '#/rep/stock-card', fields: ['range'] },
    { id: 'kh', title: 'Bảng tính và phân bổ khấu hao TSCĐ', note: 'Theo tháng', code: '', route: '#/rep/bang-khau-hao', fields: [] },
    { id: 'pb', title: 'Bảng phân bổ công cụ dụng cụ', note: 'Theo tháng', code: '', route: '#/rep/bang-phan-bo', fields: [] },
  ] },
];

export async function reportsCenterPage(page, ctx) {
  const nam = ctx.state.year;
  const accounts = await lookup('tk');
  const objects = await get('/api/cat/dt?limit=5000').then(r => r.rows);
  const state = { group: 0, item: 0 };
  const v = { tu: `${nam}-01-01`, den: `${nam}-12-31`, tk: '', ma_dt: '', thue_suat: '', sort: 'ngay_ct0', level: '' };
  const lists = h('div', { class: 'card list-card' });
  const items = h('div', { class: 'card list-card' });
  const panel = h('div', { class: 'card pad' });

  const render = () => {
    const g = GROUPS[state.group];
    const it = g.items[state.item];
    lists.replaceChildren(...GROUPS.map((x, i) => h('button', { class: `rep${i === state.group ? ' on' : ''}`, type: 'button', style: 'padding:11px 12px;font-weight:600', onclick: () => { state.group = i; state.item = 0; render(); } },
      x.name, h('span', { class: 'code' }, String(x.items.length)))));
    items.replaceChildren(h('h3', null, g.name), ...g.items.map((x, i) => h('button', { class: `rep${i === state.item ? ' on' : ''}`, type: 'button', onclick: () => { state.item = i; render(); } },
      icon('doc', 16), h('span', { style: 'flex:1' }, x.title), x.code ? h('span', { class: 'code' }, x.code) : null)));
    panel.replaceChildren(form(it));
  };

  const form = it => {
    // account / object inputs show the name of the code typed (for a comma list: the last code)
    const acctName = new Map(accounts.map(a => [a.tk, a.ten_tk]));
    const objName = new Map(objects.map(o => [o.ma_dt, o.ten_dt]));
    const fld = (label, el, names) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label), el, names ? nameHint(el, code => names.get(code.split(',').pop().trim().toUpperCase())) : null);
    const inputs = {};
    const rows = [];
    for (const f of it.fields) {
      const [kind, def] = f.split(':');
      if (kind === 'tk') {
        v.tk = v.tk || def || '';
        rows.push(fld(it.id === 'debt' ? 'Tài khoản công nợ (cách nhau dấu phẩy)' : 'Tài khoản', (inputs.tk = h('input', { class: 'inp', list: 'rc-tk', value: v.tk, oninput: e => { v.tk = e.target.value.trim(); } })), acctName));
      } else if (kind === 'range') {
        const rp = rangePicker({ nam, onChange: (a, b) => { v.tu = a; v.den = b; } });
        ({ tu: v.tu, den: v.den } = rp.value());
        rows.push(rp.el);
      } else if (kind === 'asof') {
        const dp = datePicker({ nam, onChange: d => { v.den = d; } });
        v.den = dp.value();
        rows.push(dp.el);
      } else if (kind === 'dt') {
        rows.push(fld('Đối tượng', h('input', { class: 'inp', list: 'rc-dt', value: v.ma_dt, placeholder: 'Tất cả', oninput: e => { v.ma_dt = e.target.value.trim().toUpperCase(); } }), objName));
      } else if (kind === 'rate') {
        rows.push(fld('Thuế suất', h('select', { class: 'inp', onchange: e => { v.thue_suat = e.target.value; } }, [['', 'Tất cả'], ['0', '0%'], ['5', '5%'], ['8', '8%'], ['10', '10%']].map(([a, b]) => h('option', { value: a }, b)))));
      } else if (kind === 'sort') {
        rows.push(fld('Sắp xếp theo', h('select', { class: 'inp', onchange: e => { v.sort = e.target.value; } }, [['ngay_ct0', 'Ngày lập hóa đơn'], ['ngay_ct', 'Ngày hạch toán'], ['so_ct0', 'Số hóa đơn']].map(([a, b]) => h('option', { value: a }, b)))));
      } else if (kind === 'qtyear') {
        rows.push(h('div', { class: 'hint' }, `Quyết toán năm ${nam} (năm làm việc); đổi năm ngay trong màn hình quyết toán.`));
      } else if (kind === 'tkperiod') {
        rows.push(h('div', { class: 'hint' }, 'Chọn kỳ kê khai (tháng hoặc quý) ngay trong màn hình tờ khai.'));
      } else if (kind === 'level') {
        rows.push(fld('Đến cấp tài khoản', h('select', { class: 'inp', onchange: e => { v.level = e.target.value; } }, [['', 'Tất cả'], ['1', 'Cấp 1'], ['2', 'Cấp 2'], ['3', 'Cấp 3']].map(([a, b]) => h('option', { value: a }, b)))));
      }
    }
    const open = () => {
      const q = { tu: v.tu, den: v.den };
      if (it.fixed) Object.assign(q, it.fixed);
      if (inputs.tk) q.tk = inputs.tk.value.trim();
      if (it.fields.includes('dt')) q.ma_dt = v.ma_dt;
      if (it.fields.includes('rate')) q.thue_suat = v.thue_suat;
      if (it.fields.includes('sort')) q.sort = v.sort;
      if (it.fields.includes('level')) q.level = v.level;
      if (it.fields.includes('asof')) delete q.tu;
      if (it.fields.includes('qtyear')) { ctx.nav(it.route); return; }   // the return screens pick their own year
      ctx.nav(`${it.route}?${qs(q)}`);
    };
    return h('div', { style: 'display:flex;flex-direction:column;gap:14px' },
      h('div', null, h('h2', { style: 'font-size:17px' }, it.title), h('div', { class: 'hint' }, it.note)), ...rows,
      h('button', { class: 'btn pri', type: 'button', onclick: open }, 'Xem báo cáo'));
  };

  page.append(
    h('datalist', { id: 'rc-tk' }, accounts.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('datalist', { id: 'rc-dt' }, objects.map(o => h('option', { value: o.ma_dt }, o.ten_dt))),
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', null, 'Trung tâm báo cáo'), h('div', { class: 'hint' }, 'Chọn nhóm báo cáo, chọn báo cáo, rồi đặt tham số bên phải · Năm làm việc ' + nam + ' · ' + today().split('-').reverse().join('/')))),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:20px;align-items:start' }, lists, items, panel));
  render();
}
