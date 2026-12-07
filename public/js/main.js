import { h, clear, toast, fmtDate, confirmBox } from './ui.js';
import { icon } from './icons.js';
import { get, post, qs, setUnauthorizedHandler } from './api.js';
import { homePage } from './pages/home.js';
import { reportsCenterPage } from './pages/reports-center.js';
import { taxPage } from './pages/tax.js';
import { vouchersPage, voucherEditorPage } from './pages/voucher.js';
import { accountsPage } from './pages/accounts.js';
import { catalogPage } from './pages/catalogs.js';
import { openingPage } from './pages/opening.js';
import { reportPage } from './pages/reports.js';
import { systemPage } from './pages/system.js';
import { tongHopPage } from './pages/tonghop.js';
import { congTrinhPage } from './pages/congtrinh.js';
import { hoaDonPage } from './pages/hoadon.js';
import { luongPage } from './pages/luong.js';
import { tonKhoDauPage } from './pages/tonkho.js';
import { toKhaiPage } from './pages/tokhai.js';
import { quyetToanPage } from './pages/quyettoan.js';
import { keHoachPage } from './pages/kehoach.js';
import { crudPage, TS_CFG, CC_CFG, NV_CFG } from './pages/crud.js';

const root = document.getElementById('app');
export const state = { user: null, year: Number(localStorage.getItem('tnhh.year')) || new Date().getFullYear(), years: [], company: null };

// [label, code, route | null]  — null = module not built yet (shown dimmed, not clickable)
const MODULES = [
  { id: 'cash', name: 'Vốn bằng tiền', icon: 'cash', items: [['Phiếu thu tiền mặt', 'PT', '#/vouchers/PT'], ['Phiếu chi tiền mặt', 'PC', '#/vouchers/PC'], ['Báo có ngân hàng', 'BC', '#/vouchers/BC'], ['Báo nợ ngân hàng', 'BN', '#/vouchers/BN'], ['Sổ quỹ tiền mặt', '', '#/rep/cashbook']] },
  { id: 'buy', name: 'Mua hàng - Phải trả', icon: 'buy', items: [['Nhập hóa đơn điện tử (XML / JSON)', 'XML', '#/hoa-don'], ['Phiếu nhập mua', 'NM', '#/vouchers/NM'], ['Chi phí mua hàng', 'CP', '#/vouchers/CP'], ['Công nợ phải trả', '', '#/rep/debt-summary?tk=331'], ['Bảng kê mua vào (thuế)', '', '#/tax/in']] },
  { id: 'sell', name: 'Bán hàng - Phải thu', icon: 'sell', items: [['Nhập hóa đơn điện tử (XML / JSON)', 'XML', '#/hoa-don'], ['Hóa đơn bán hàng', 'HD', '#/vouchers/HD'], ['Hàng bán trả lại', 'TL', '#/vouchers/TL'], ['Công nợ phải thu', '', '#/rep/debt-summary?tk=131'], ['Bảng kê bán ra (thuế)', '', '#/tax/out']] },
  { id: 'stock', name: 'Hàng tồn kho', icon: 'stock', items: [['Nhập kho', 'PN', '#/vouchers/PN'], ['Xuất kho', 'PX', '#/vouchers/PX'], ['Nhập thành phẩm', 'TP', '#/vouchers/TP'], ['Nhập - xuất - tồn', '', '#/rep/stock-summary'], ['Thẻ kho', '', '#/rep/stock-card']] },
  { id: 'asset', name: 'Tài sản - CCDC', icon: 'asset', items: [['Theo dõi tài sản cố định', '', '#/ts'], ['Bảng tính khấu hao TSCĐ', '', '#/rep/bang-khau-hao'], ['Quản lý công cụ dụng cụ', '', '#/ccdc'], ['Bảng phân bổ CCDC', '', '#/rep/bang-phan-bo']] },
  { id: 'cost', name: 'Giá thành', icon: 'cost', items: [['Tính giá thành', '', '#/tonghop?buoc=gia_thanh'], ['Nghiệm thu, bàn giao công trình', '', '#/cong-trinh'], ['Danh mục công trình', '', '#/cat/sp']] },
  { id: 'hr', name: 'Nhân sự - Lương', icon: 'user', items: [['Danh sách nhân viên', '', '#/cat-nv'], ['Chấm công và bảng lương', '', '#/luong']] },
  { id: 'gl', name: 'Kế toán tổng hợp', icon: 'gl', items: [['Phiếu bù trừ công nợ', 'BT', '#/vouchers/BT'], ['Phiếu kế toán tổng hợp', 'PK', '#/vouchers/PK'], ['Chứng từ tự động', 'TD', '#/vouchers/TD'], ['Tổng hợp cuối kỳ', '', '#/tonghop'], ['Bút toán khoá sổ', '', '#/tonghop?buoc=ket_chuyen'], ['Chênh lệch tỷ giá', '', '#/tonghop?buoc=fx']] },
  { id: 'rep', name: 'Báo cáo', icon: 'rep', items: [['Trung tâm báo cáo', '', '#/reports'], ['Tờ khai thuế GTGT', '01', '#/tokhai'], ['Quyết toán thuế TNDN', '03', '#/quyettoan/tndn'], ['Quyết toán thuế TNCN', '05', '#/quyettoan/tncn'], ['Bảng kê mua vào (thuế)', '', '#/tax/in'], ['Bảng kê bán ra (thuế)', '', '#/tax/out'], ['Sổ chi tiết tài khoản', '', '#/rep/ledger'], ['Sổ nhật ký chung', '', '#/rep/general-journal'], ['Bảng cân đối kế toán', 'B01', '#/rep/balance-sheet'], ['Kết quả kinh doanh', 'B02', '#/rep/income-statement'], ['Lưu chuyển tiền tệ', 'B03', '#/rep/cash-flow'], ['Thuế TNDN tạm tính', '', '#/rep/cit-provisional'], ['Thuế TNCN theo tháng', '', '#/rep/tncn-thang'], ['Quyết toán thuế TNCN năm', '', '#/rep/tncn-quyet-toan'], ['Phân tích theo khoản mục, hợp đồng', '', '#/rep/phan-tich'], ['Tuổi nợ công nợ', '', '#/rep/tuoi-no?tk=131'], ['Kế hoạch so với thực tế', '', '#/rep/ke-hoach']] },
  { id: 'open', name: 'Đầu kỳ', icon: 'open', items: [['Số dư đầu tài khoản', '', '#/opening'], ['Tồn kho đầu kỳ', '', '#/ton-kho-dau'], ['Kế hoạch', '', '#/ke-hoach']] },
  { id: 'cat', name: 'Danh mục', icon: 'cat', items: [['Tài khoản', 'TK', '#/accounts'], ['Nhóm đối tượng', '', '#/cat/nhdt'], ['Đối tượng', 'ĐT', '#/cat/dt'], ['Nhóm vật tư', '', '#/cat/nhvt'], ['Vật tư, hàng hóa', '', '#/cat/vt'], ['Kho hàng', '', '#/cat/kho'], ['Hợp đồng', '', '#/cat/hd'], ['Khoản mục phí', '', '#/cat/km'], ['Sản phẩm, công trình', '', '#/cat/sp'], ['Loại GD / Dạng NX', '', '#/cat/nx'], ['Biểu thuế GTGT', '', '#/cat/thue'], ['Loại hóa đơn', '', '#/cat/lhd'], ['Bộ phận', '', '#/cat/bp'], ['Tỷ giá hạch toán', '', '#/cat/tte']] },
  { id: 'sys', name: 'Hệ thống', icon: 'sys', items: [['Kết xuất hỗ trợ kê khai thuế', '', '#/tokhai'], ['Thông tin đơn vị', '', '#/sys/dvcs'], ['Khai báo tham số hệ thống', '', '#/sys/params'], ['Quản lý người sử dụng', '', '#/sys/users'], ['Nhật ký sử dụng chương trình', '', '#/sys/log'], ['Nhập dữ liệu từ Excel', '', '#/sys/import'], ['Sao lưu số liệu', '', '#/sys/backup'], ['Xóa dữ liệu, doanh nghiệp mới', '', '#/sys/reset']] },
];

const TITLES = {
  home: 'Trang chủ', reports: 'Trung tâm báo cáo', accounts: 'Tài khoản', opening: 'Số dư đầu tài khoản',
  'quyettoan/tndn': 'Quyết toán TNDN', 'quyettoan/tncn': 'Quyết toán TNCN', 'tax/in': 'Bảng kê mua vào', 'tax/out': 'Bảng kê bán ra',
  'rep/ledger': 'Sổ chi tiết tài khoản', 'rep/cashbook': 'Sổ quỹ tiền mặt', 'rep/debt-detail': 'Sổ chi tiết công nợ', 'rep/debt-summary': 'Tổng hợp công nợ',
  'rep/trial-balance': 'Bảng cân đối số phát sinh', 'rep/balance-sheet': 'Bảng cân đối kế toán', 'rep/income-statement': 'Kết quả kinh doanh',
  'sys/dvcs': 'Thông tin đơn vị', 'sys/params': 'Tham số hệ thống', 'sys/reset': 'Xóa dữ liệu', 'sys/import': 'Nhập từ Excel', 'sys/users': 'Người dùng', 'sys/password': 'Đổi mật khẩu', 'sys/log': 'Nhật ký',
  vouchers: 'Chứng từ', tokhai: 'Tờ khai GTGT', tonghop: 'Tổng hợp cuối kỳ', luong: 'Bảng lương', 'cat-nv': 'Nhân viên', ts: 'Tài sản cố định', ccdc: 'Công cụ dụng cụ', 'ton-kho-dau': 'Tồn kho đầu kỳ',
  'ke-hoach': 'Kế hoạch', 'sys/backup': 'Sao lưu', 'rep/phan-tich': 'Phân tích', 'rep/tuoi-no': 'Tuổi nợ', 'rep/ke-hoach': 'KH so với TT', 'rep/tncn-thang': 'TNCN tháng', 'rep/tncn-quyet-toan': 'Quyết toán TNCN',
  'rep/stock-summary': 'Nhập xuất tồn', 'rep/stock-card': 'Thẻ kho', 'rep/general-journal': 'Nhật ký chung', 'rep/cash-flow': 'Lưu chuyển tiền tệ', 'rep/cit-provisional': 'TNDN tạm tính',
  'rep/bang-khau-hao': 'Bảng khấu hao', 'cong-trinh': 'Nghiệm thu công trình', 'hoa-don': 'Nhập hóa đơn điện tử', 'rep/bang-phan-bo': 'Bảng phân bổ CCDC',
};
const CAT_TITLES = { tk: 'Tài khoản', nhdt: 'Nhóm đối tượng', dt: 'Đối tượng', nhvt: 'Nhóm vật tư', vt: 'Vật tư, hàng hóa', kho: 'Kho hàng', thue: 'Biểu thuế GTGT', tte: 'Tỷ giá hạch toán', nx: 'Loại GD / Dạng NX', km: 'Khoản mục phí', bp: 'Bộ phận', sp: 'Sản phẩm, công trình', hd: 'Hợp đồng' };
const VOUCHER_NAMES = { PT: 'Phiếu thu', PC: 'Phiếu chi', BC: 'Báo có', BN: 'Báo nợ', PK: 'Phiếu kế toán', BT: 'Phiếu bù trừ', TD: 'Chứng từ tự động', NM: 'Phiếu nhập mua', CP: 'Chi phí mua hàng', PN: 'Phiếu nhập kho', PX: 'Phiếu xuất kho', TP: 'Phiếu nhập TP', HD: 'Hóa đơn bán hàng', TL: 'Hàng bán trả lại' };

export function parseHash(hash = location.hash) {
  const [path, query = ''] = (hash || '#/home').replace(/^#\//, '').split('?');
  return { path, parts: path.split('/'), params: Object.fromEntries(new URLSearchParams(query)) };
}
const baseHash = hash => hash.split('?')[0];
function titleFor(hash) {
  const { path, parts } = parseHash(hash);
  if (TITLES[path]) return TITLES[path];
  if (parts[0] === 'cat') return CAT_TITLES[parts[1]] || 'Danh mục';
  if (parts[0] === 'vouchers') return parts[1] ? `${VOUCHER_NAMES[parts[1]] || parts[1]}` : 'Chứng từ';
  if (parts[0] === 'voucher') {
    const vn = VOUCHER_NAMES[parts[1]] || 'Chứng từ';
    if (!parts[2]) return vn;   // malformed route: no id → plain name, never "#undefined"
    return parts[2] === 'new' ? `${vn} mới` : `${vn} #${parts[2]}`;
  }
  return 'Màn hình';
}

// ---------------------------------------------------------------- tabs
let tabs = [];
try { tabs = JSON.parse(sessionStorage.getItem('tnhh.tabs') || '[]'); } catch { tabs = []; }
const saveTabs = () => { try { sessionStorage.setItem('tnhh.tabs', JSON.stringify(tabs)); } catch { /* storage unavailable */ } };
function ensureTab(hash) {
  const key = baseHash(hash);
  const cur = tabs.find(t => baseHash(t.hash) === key);
  if (cur) cur.hash = hash;
  else tabs.push({ hash, title: titleFor(hash) });
  while (tabs.length > 12) { const i = tabs.findIndex(t => baseHash(t.hash) !== key && t.hash !== '#/home'); if (i < 0) break; tabs.splice(i, 1); }   // keep the tab bar bounded
  saveTabs();
}
async function closeTab(hash) {
  const i = tabs.findIndex(t => t.hash === hash);
  if (i < 0) return;
  const wasActive = baseHash(hash) === baseHash(location.hash);
  if (wasActive) { if (!(await leaveOk())) return; pageCtx = null; }      // asked once here; the hash change below must not ask again
  tabs.splice(i, 1);
  saveTabs();
  if (!tabs.length) tabs.push({ hash: '#/home', title: 'Trang chủ' });
  if (wasActive) location.hash = (tabs[Math.min(i, tabs.length - 1)] || tabs[0]).hash;
  else renderTabs();
}

// ---------------------------------------------------------------- shell
let view;
let tabsEl;
let navEl;
let pageCtx = null;
const openModules = new Set();

function renderLogin(message = '') {
  clear(root);
  const err = h('div', { class: 'banner bad', role: 'alert', hidden: !message }, icon('warn', 18), h('span', null, message));
  const name = h('input', { class: 'inp', name: 'name', autocomplete: 'username', required: true });
  const pass = h('input', { class: 'inp', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const submit = h('button', { class: 'btn pri', type: 'submit' }, 'Đăng nhập');
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    submit.disabled = true;
    try {
      state.user = await post('/api/login', { name: name.value, password: pass.value });
      await boot();
    } catch (ex) {
      err.hidden = false;
      err.querySelector('span').textContent = ex.message;
      pass.classList.add('err');
      submit.disabled = false;
    }
  } },
  h('div', null, h('h2', { style: 'font-size:26px' }, 'Đăng nhập'), h('div', { class: 'hint', id: 'login-company', style: 'margin-top:4px' }, 'Kế toán doanh nghiệp')),
  err, h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tên đăng nhập'), name), h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Mật khẩu'), pass), submit,
  h('div', { class: 'hint', style: 'text-align:center' }, 'Quên mật khẩu? Liên hệ người quản trị để đặt lại.'));
  root.append(h('div', { class: 'login' },
    h('div', { class: 'hero' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, 'MB'), h('div', null, h('b', null, 'Master Business'), h('small', null, 'Kế toán TNHH · 2013'))),
      h('div', null, h('h2', null, 'Nhập chứng từ nhanh, bằng bàn phím.'), h('p', null, 'Dữ liệu kế toán chạy ngay trên máy của bạn, không cần Internet.'))),
    h('div', { class: 'panel' }, form)));
  name.focus();
  fetch('/api/public-info').then(r => r.json()).then(i => { if (i.ten_dvcs) { document.getElementById('login-company').textContent = i.ten_dvcs; document.title = `${i.ten_dvcs} · Master Business`; } }).catch(() => {});
}

async function boot() {
  try { state.user = await get('/api/me'); } catch { renderLogin(); return; }
  [state.company, state.years] = await Promise.all([get('/api/dvcs'), get('/api/years')]);
  if (state.company?.ten_dvcs) document.title = `${state.company.ten_dvcs} · Master Business`;
  if (!state.years.includes(state.year)) state.year = state.years[0];
  renderShell();
}

function renderNav() {
  const active = baseHash(location.hash);
  const full = location.hash;
  const keepScroll = navEl.scrollTop;          // rebuilding empties the scroller and would jump it back to the top
  clear(navEl);
  navEl.append(h('div', { class: 'brand' }, h('div', { class: 'logo' }, 'MB'), h('div', null, h('b', null, 'Master Business'), h('small', null, state.company?.ten_dvcs || 'Kế toán TNHH'))));
  navEl.append(h('a', { class: `nv${active === '#/home' ? ' on' : ''}`, href: '#/home' }, icon('home'), h('span', { class: 'grow' }, 'Trang chủ')));
  // exactly one entry is lit: the one for this exact address, else the first plain entry that opens this screen
  // (some screens sit in two groups, and four entries open the month-end screen)
  const entries = MODULES.flatMap(m => m.items.filter(i => i[2]));
  const lit = entries.find(i => i[2] === full) || entries.find(i => !i[2].includes('?') && baseHash(i[2]) === active);
  for (const m of MODULES) {
    const hasActive = m.items.includes(lit);
    const open = openModules.has(m.id) || hasActive;
    navEl.append(h('button', { class: 'nv', type: 'button', 'aria-expanded': String(open), onclick: () => { if (openModules.has(m.id)) openModules.delete(m.id); else openModules.add(m.id); renderNav(); } },
      icon(m.icon), h('span', { class: 'grow' }, m.name), h('span', { class: 'chev-wrap' }, icon(open ? 'down' : 'chev', 16, 2))));
    if (open) {
      navEl.append(h('div', { class: 'sub' }, m.items.map(item => { const [label, code, href] = item; return (href
        ? h('a', { href, class: item === lit ? 'on' : '', 'aria-current': item === lit ? 'page' : null }, h('span', null, label), code ? h('span', { class: 'code' }, code) : null)
        : h('span', { class: 'soon', title: 'Chưa có trong bản này' }, h('span', null, label), code ? h('span', { class: 'code' }, code) : null)); })));
    }
  }
  navEl.append(h('div', { class: 'side-foot' }, h('b', null, state.company?.ten_dvcs || ''), h('span', null, `Năm làm việc ${state.year}`)));
  navEl.scrollTop = keepScroll;
}

function renderTabs() {
  const active = baseHash(location.hash);
  clear(tabsEl);
  for (const t of tabs) {
    const on = baseHash(t.hash) === active;
    tabsEl.append(h('div', { class: `tab${on ? ' on' : ''}`, role: 'tab', tabindex: '0', 'aria-selected': String(on), onclick: () => { location.hash = t.hash; },
      onkeydown: e => { if (e.key === 'Enter') location.hash = t.hash; } },
    h('span', { class: 'tab-title', title: t.title }, t.title),
    h('span', { class: 'x', role: 'button', tabindex: '0', 'aria-label': `Đóng ${t.title}`, onclick: e => { e.stopPropagation(); closeTab(t.hash); },
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); closeTab(t.hash); } } }, icon('x', 12, 2.4))));
  }
}

function userBlock() {
  const menu = h('div', { class: 'menu', hidden: true, role: 'menu' },
    h('a', { href: '#/sys/password' }, 'Đổi mật khẩu'),
    h('button', { type: 'button', onclick: () => {
      const r = document.documentElement;
      const dark = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
      r.dataset.theme = dark ? 'light' : 'dark';
      try { localStorage.setItem('tnhh.theme', r.dataset.theme); } catch { /* ignore */ }
      menu.hidden = true;
    } }, 'Chuyển giao diện sáng / tối'),
    h('button', { type: 'button', onclick: async () => { menu.hidden = true; if (!(await leaveOk())) return; await post('/api/logout'); state.user = null; pageCtx = null; tabs = []; saveTabs(); renderLogin(); } }, 'Đăng xuất'));
  const who = h('button', { class: 'who', type: 'button', 'aria-haspopup': 'menu', onclick: e => { e.stopPropagation(); menu.hidden = !menu.hidden; } },
    h('div', { class: 'avatar' }, (state.user.full_name || state.user.name || '?').trim().charAt(0).toUpperCase()),
    h('div', { style: 'line-height:1.25' }, h('div', { style: 'font-weight:600' }, state.user.full_name || state.user.name), h('div', { class: 'hint' }, state.user.is_admin ? 'Quản trị viên' : 'Người dùng')));
  document.addEventListener('click', () => { menu.hidden = true; });
  return h('div', { class: 'user' }, who, menu);
}

function searchBox() {
  const input = h('input', { class: 'inp', placeholder: 'Tìm chứng từ, đối tượng, tài khoản…', 'aria-label': 'Tìm kiếm', id: 'global-search', autocomplete: 'off' });
  const box = h('div', { class: 'results', hidden: true });
  let timer;
  const go = hash => { box.hidden = true; input.value = ''; location.hash = hash; };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { box.hidden = true; return; }
    timer = setTimeout(async () => {
      const r = await get(`/api/search?${qs({ q })}`).catch(() => null);
      if (!r) return;
      clear(box);
      const sec = (title, items, mk) => { if (items.length) box.append(h('h4', null, title), ...items.map(mk)); };
      sec('Chứng từ', r.vouchers, v => h('a', { href: `#/voucher/${v.ma_ct}/${v.id}`, onclick: () => go(`#/voucher/${v.ma_ct}/${v.id}`) }, h('b', null, v.so_ct), h('span', { class: 'muted' }, `${fmtDate(v.ngay_ct)} · ${v.dien_giai0 || ''}`)));
      sec('Đối tượng', r.objects, o => h('a', { href: '#/cat/dt', onclick: () => go('#/cat/dt') }, h('b', null, o.ma_dt), h('span', { class: 'muted' }, o.ten_dt)));
      sec('Tài khoản', r.accounts, a => h('a', { href: `#/rep/ledger?tk=${a.tk}`, onclick: () => go(`#/rep/ledger?tk=${a.tk}`) }, h('b', null, a.tk), h('span', { class: 'muted' }, a.ten_tk)));
      if (!box.children.length) box.append(h('div', { class: 'empty' }, 'Không tìm thấy kết quả'));
      box.hidden = false;
    }, 220);
  });
  input.addEventListener('keydown', e => { if (e.key === 'Escape') { box.hidden = true; input.blur(); } });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) box.hidden = true; });
  return h('label', { class: 'search' }, h('span', { class: 'sr' }, 'Tìm kiếm'), icon('search'), input, h('span', { class: 'kbd' }, 'F4'), box);
}

function renderShell() {
  clear(root);
  navEl = h('nav', { class: 'side', 'aria-label': 'Chức năng' });
  tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Các màn hình đang mở' });
  view = h('main', { id: 'main' });
  const yearSel = h('select', { class: 'inp', style: 'width:92px', 'aria-label': 'Năm làm việc', 'data-nodirty': '1', onchange: async e => {
    if (!(await leaveOk())) { e.target.value = String(state.year); return; }
    state.year = Number(e.target.value);
    try { localStorage.setItem('tnhh.year', String(state.year)); } catch { /* ignore */ }
    renderNav();
    route();
  } }, state.years.map(y => h('option', { value: y, selected: y === state.year }, y)));
  const app = h('div', { class: 'app' }, navEl,
    h('div', { class: 'workspace' },
      h('header', { class: 'top' },
        h('div', { class: 'top-row' },
          h('button', { class: 'btn sm menu-btn', type: 'button', 'aria-label': 'Menu', onclick: () => app.classList.toggle('open') }, icon('menu')),
          searchBox(), h('div', { class: 'spacer' }),
          h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink2);font-weight:600' }, 'Năm làm việc', yearSel),
          userBlock()),
        tabsEl),
      view));
  root.append(app);
  if (!location.hash) location.hash = '#/home';
  route();
}

let routeSeq = 0;
async function route() {
  if (!state.user || !view) return;
  const seq = ++routeSeq;
  const hash = location.hash || '#/home';
  ensureTab(hash);
  renderNav();
  renderTabs();
  document.querySelector('.app')?.classList.remove('open');
  const { parts, params } = parseHash(hash);
  const page = h('div', { class: 'page' });
  const nativeAppend = page.append.bind(page);
  page.append = (...kids) => nativeAppend(...kids.filter(k => k != null && k !== false));   // pages may pass null for optional blocks
  const ctx = {
    state, params, hash, keys: {},
    nav: href => { location.hash = href; },
    setTitle: t => { const tab = tabs.find(x => baseHash(x.hash) === baseHash(hash)); if (tab && tab.title !== t) { tab.title = t; saveTabs(); renderTabs(); } },
    close: () => closeTab(tabs.find(x => baseHash(x.hash) === baseHash(hash))?.hash),
  };
  try {
    const [kind, a, b] = parts;
    if (kind === 'home') await homePage(page, ctx);
    else if (kind === 'reports') await reportsCenterPage(page, ctx);
    else if (kind === 'tax') await taxPage(page, ctx, a);
    else if (kind === 'vouchers') await vouchersPage(page, ctx, a);
    else if (kind === 'voucher') await voucherEditorPage(page, ctx, a, b);
    else if (kind === 'accounts') await accountsPage(page, ctx);
    else if (kind === 'cat') await catalogPage(page, ctx, a);
    else if (kind === 'opening') await openingPage(page, ctx);
    else if (kind === 'rep') await reportPage(page, ctx, a);
    else if (kind === 'sys') await systemPage(page, ctx, a);
    else if (kind === 'tokhai') await toKhaiPage(page, ctx);
    else if (kind === 'quyettoan') await quyetToanPage(page, ctx, a);
    else if (kind === 'tonghop') await tongHopPage(page, ctx);
    else if (kind === 'cong-trinh') await congTrinhPage(page, ctx);
    else if (kind === 'hoa-don') await hoaDonPage(page, ctx);
    else if (kind === 'luong') await luongPage(page, ctx);
    else if (kind === 'ton-kho-dau') await tonKhoDauPage(page, ctx);
    else if (kind === 'ke-hoach') await keHoachPage(page, ctx);
    else if (kind === 'ts') await crudPage(page, ctx, TS_CFG);
    else if (kind === 'ccdc') await crudPage(page, ctx, CC_CFG);
    else if (kind === 'cat-nv') await crudPage(page, ctx, NV_CFG);
    else page.append(h('div', { class: 'empty' }, 'Không tìm thấy trang'));
  } catch (ex) {
    page.append(h('div', { class: 'banner bad' }, icon('warn', 18), h('span', null, ex.message)));
  }
  if (seq !== routeSeq) return;     // a newer navigation superseded this one
  clear(view).append(page);
  pageCtx = ctx;
  window.scrollTo(0, 0);
}

document.addEventListener('keydown', e => {
  if (!state.user) return;
  const key = `${e.ctrlKey ? 'Ctrl+' : ''}${e.key}`;
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && [' ', 'ArrowUp', 'ArrowDown'].includes(key)) return;   // let typing / native controls work
  const fn = pageCtx?.keys?.[key];
  if (document.querySelector('dialog[open]')) return;
  if (fn) { e.preventDefault(); fn(e); return; }
  if (key === 'F4') { e.preventDefault(); document.getElementById('global-search')?.focus(); }
});

try { const th = localStorage.getItem('tnhh.theme'); if (th) document.documentElement.dataset.theme = th; } catch { /* ignore */ }
setUnauthorizedHandler(() => { state.user = null; renderLogin('Phiên làm việc đã hết hạn, vui lòng đăng nhập lại'); });
// Unsaved input: a page that registers ctx.dirty() is protected. Leaving it by the menu, a tab, the year box, logout, browser back or a refresh asks first.
let shownHash = location.hash;       // the page currently on screen
let revertingHash = false;
async function leaveOk() {
  if (!pageCtx?.dirty?.()) return true;
  return confirmBox('Trang này có dữ liệu đã nhập nhưng chưa lưu. Rời đi sẽ mất các thay đổi đó. Bấm "Rời trang" để bỏ thay đổi, hoặc "Hủy" để quay lại lưu.', 'Rời trang');
}
window.addEventListener('hashchange', async () => {
  if (revertingHash) { revertingHash = false; return; }
  const target = location.hash;
  if (baseHash(target) !== baseHash(shownHash) || target !== shownHash) {
    if (!(await leaveOk())) { revertingHash = true; location.hash = shownHash; return; }
  }
  shownHash = target;
  route();
});
window.addEventListener('beforeunload', e => { if (pageCtx?.dirty?.()) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('unhandledrejection', e => { toast(e.reason?.message || 'Có lỗi xảy ra', true); });
boot();
