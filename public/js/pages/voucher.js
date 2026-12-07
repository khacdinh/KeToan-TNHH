import { h, clear, dialog, confirmBox, toast, fmt, fmtDate, today, foldable, fmtInput, parseNum, reformatMoney, vnWords, wordsBar, nameHint, reqMark, watchRequired, setFieldError, clearFieldError, checkRequired, mentionedFields } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, put, del, qs, lookup, invalidate } from '../api.js';
import { printVoucher } from '../print.js';
import { editCatalogRecord, quickCreate, withAddOption, canCreateAccounts, addToDatalist, KEY_OF, LABEL_OF } from './catalogs.js';
import { rangePicker } from '../period.js';

const GROUP = { PT: 'Vốn bằng tiền', PC: 'Vốn bằng tiền', BC: 'Vốn bằng tiền', BN: 'Vốn bằng tiền', PK: 'Kế toán tổng hợp', BT: 'Kế toán tổng hợp', TD: 'Kế toán tổng hợp',
  NM: 'Mua hàng - Phải trả', CP: 'Mua hàng - Phải trả', PN: 'Hàng tồn kho', PX: 'Hàng tồn kho', TP: 'Hàng tồn kho', HD: 'Bán hàng - Phải thu', TL: 'Bán hàng - Phải thu' };
const NAMES = { PT: 'Phiếu thu tiền mặt', PC: 'Phiếu chi tiền mặt', BC: 'Báo có ngân hàng', BN: 'Báo nợ ngân hàng', PK: 'Phiếu kế toán tổng hợp', BT: 'Phiếu bù trừ công nợ', TD: 'Chứng từ tự động',
  NM: 'Phiếu nhập mua', CP: 'Chi phí mua hàng', PN: 'Phiếu nhập kho', PX: 'Phiếu xuất kho', TP: 'Phiếu nhập thành phẩm', HD: 'Hóa đơn bán hàng', TL: 'Hàng bán trả lại' };
const SHORT = { PT: 'Phiếu thu', PC: 'Phiếu chi', BC: 'Báo có', BN: 'Báo nợ', PK: 'Phiếu kế toán', BT: 'Phiếu bù trừ', TD: 'Chứng từ tự động', NM: 'Phiếu nhập mua', CP: 'Chi phí mua hàng',
  PN: 'Phiếu nhập kho', PX: 'Phiếu xuất kho', TP: 'Phiếu nhập TP', HD: 'Hóa đơn', TL: 'Hàng trả lại' };
const HEADER_TK = {
  NM: 'TK có (phải trả / tiền)', CP: 'TK có (phải trả / tiền)', HD: 'TK nợ (phải thu / tiền)', TL: 'TK có (phải thu / tiền)',
};

// ---------------------------------------------------------------- list
const FILTER_KEYS = ['tu', 'den', 'q', 'ma_dt', 'tk', 'ma_sp', 'tien_tu', 'tien_den', 'co_thue', 'nguon'];
const NARROW_KEYS = FILTER_KEYS.slice(2);

export async function vouchersPage(page, ctx, maCt) {
  const nam = ctx.state.year;
  // filters live in the page address, so coming back from a voucher (or a link from another screen) keeps them
  const f = Object.fromEntries(FILTER_KEYS.map(k => [k, ctx.params[k] || '']));
  const tbody = h('tbody');
  const tfoot = h('tfoot');
  const info = h('span', { class: 'hint' });
  const moreBtn = h('button', { class: 'btn', type: 'button', onclick: () => { limit += 300; load(); } });
  const more = h('div', { style: 'display:flex;justify-content:center', hidden: true }, moreBtn);
  const name = maCt ? NAMES[maCt] || maCt : 'Tất cả chứng từ';
  const [objects, sps] = await Promise.all([get('/api/cat/dt?limit=5000').then(r => r.rows), lookup('sp')]);
  const keepInUrl = () => {
    const q = Object.fromEntries(FILTER_KEYS.filter(k => f[k] !== '').map(k => [k, f[k]]));
    history.replaceState(null, '', `#/vouchers${maCt ? `/${maCt}` : ''}${Object.keys(q).length ? `?${qs(q)}` : ''}`);
  };
  const activeFilters = () => NARROW_KEYS.some(k => f[k] !== '');
  let limit = 300;                       // rows asked from the server; "Xem thêm" raises it, a new filter resets it
  const reload = () => { limit = 300; return load(); };
  const picker = rangePicker({ nam, tu: f.tu, den: f.den, onChange: (a, b) => { f.tu = a; f.den = b; reload(); } });
  ({ tu: f.tu, den: f.den } = picker.value());

  const load = async () => {
    if (!picker.check()) { fold.open(); clear(tbody); info.textContent = ''; tbody.append(h('tr', null, h('td', { colspan: 11, class: 'empty' }, 'Sửa ngày được tô đỏ để xem danh sách'))); return; }
    keepInUrl();
    const data = await get(`/api/vouchers?${qs({ nam, ma_ct: maCt, tu_ngay: f.tu, den_ngay: f.den, q: f.q, ma_dt: f.ma_dt, tk: f.tk, ma_sp: f.ma_sp,
      tien_tu: f.tien_tu, tien_den: f.tien_den, co_thue: f.co_thue, nguon: f.nguon, limit })}`);
    more.hidden = data.total <= data.rows.length;
    moreBtn.textContent = `Xem thêm ${fmt(Math.min(300, data.total - data.rows.length))} chứng từ cũ hơn (đang hiện ${fmt(data.rows.length)}/${fmt(data.total)})`;
    clear(tbody);
    // the grand total covers EVERY voucher matching the filter, not only the rows on screen
    clear(tfoot);
    if (data.rows.length) {
      const partial = data.total > data.rows.length;
      tfoot.append(h('tr', null, h('td', { colspan: 5 }, partial ? `Tổng cộng của cả ${fmt(data.total)} chứng từ khớp bộ lọc (đang hiện ${fmt(data.rows.length)})` : `Tổng cộng ${fmt(data.total)} chứng từ`),
        h('td', { class: 'num' }, fmt(data.tong_tien)), h('td', { class: 'num' }, fmt(data.tong_thue)), h('td', { class: 'num' }, fmt(data.tong_cong)), h('td', { colspan: 3 })));
    }
    queueMicrotask(() => fold.refresh());
    info.textContent = `${fmt(data.total)} chứng từ · tiền ${fmt(data.tong_tien)} · thuế ${fmt(data.tong_thue)}${data.total > data.rows.length ? ` · hiển thị ${data.rows.length} mới nhất` : ''}`;
    if (!data.rows.length) tbody.append(h('tr', null, h('td', { colspan: 11, class: 'empty' }, activeFilters() ? 'Không có chứng từ khớp bộ lọc' : 'Chưa có chứng từ trong kỳ này')));
    for (const v of data.rows) {
      tbody.append(h('tr', { style: 'cursor:pointer', tabindex: '0', 'aria-label': `Mở ${NAMES[v.ma_ct] || v.ma_ct} ${v.so_ct}, ngày ${fmtDate(v.ngay_ct)}${v.ten_dt ? ', ' + v.ten_dt : ''}`, onclick: e => { if (!e.target.closest('button')) ctx.nav(`#/voucher/${v.ma_ct}/${v.id}`); },
        onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) ctx.nav(`#/voucher/${v.ma_ct}/${v.id}`); } },
        h('td', null, fmtDate(v.ngay_ct)), h('td', null, maCt ? null : h('span', { class: 'pill chip plain', title: NAMES[v.ma_ct] || v.ma_ct }, SHORT[v.ma_ct] || v.ma_ct)), h('td', { style: 'font-weight:600' }, v.so_ct),
        h('td', { class: 'txt', style: 'max-width:260px', title: `${v.ten_dt || v.ong_ba || ''}${v.ma_dt ? ` (${v.ma_dt})` : ''}` }, v.ten_dt || v.ong_ba || '', v.ma_dt ? h('span', { class: 'hint' }, ` (${v.ma_dt})`) : ''),
        h('td', { class: 'txt', style: 'color:var(--ink2);max-width:380px', title: v.dien_giai0 || '' }, v.dien_giai0), h('td', { class: 'num', style: 'font-weight:600' }, fmt(v.ttien)), h('td', { class: 'num' }, v.ttien3 ? fmt(v.ttien3) : '—'), h('td', { class: 'num', style: 'font-weight:600' }, fmt(v.tong_cong)),
        h('td', null, v.nguon ? h('span', { class: 'chip plain', title: v.nguon }, 'Tự động') : h('span', { class: 'muted' }, 'Đã ghi sổ')),
        h('td', { class: 'act' }, h('button', { class: 'btn-del', type: 'button', title: 'Sao chép thành phiếu mới', 'aria-label': `Sao chép chứng từ ${v.so_ct}`,
          onclick: () => ctx.nav(`#/voucher/${v.ma_ct}/new?copy=${v.id}`) }, icon('copy', 16))),
        h('td', { class: 'act' }, h('button', { class: 'btn-del', type: 'button', title: 'Xóa', 'aria-label': `Xóa chứng từ ${v.so_ct}`, onclick: async () => {
          if (!(await confirmBox(`Xóa chứng từ ${v.ma_ct} ${v.so_ct}?`, 'Xóa'))) return;
          try { await del(`/api/vouchers/${v.id}`); toast('Đã xóa chứng từ'); load(); } catch (ex) { toast(ex.message, true); }
        } }, icon('trash', 16)))));
    }
  };

  const newType = maCt || 'PT';
  ctx.keys.F2 = () => ctx.nav(`#/voucher/${newType}/new`);
  // vouchers saved by an earlier version whose object / item accounts no longer match: open and save again to fix
  const stale = h('div');
  get(`/api/kiem-tra/chung-tu?${qs({ nam })}`).then(list => {
    const mine = list.filter(r => !maCt || r.ma_ct === maCt);
    if (!mine.length) return;
    stale.replaceChildren(h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 18), h('div', { style: 'flex:1' },
      h('div', { style: 'font-weight:600' }, `${mine.length} chứng từ lưu từ bản cũ có đối tượng hoặc tài khoản không khớp. Mở từng chứng từ rồi bấm Chấp nhận để sửa:`),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px' }, mine.slice(0, 30).map(r => h('a', { class: 'btn sm', href: `#/voucher/${r.ma_ct}/${r.id}`, title: r.ly_do }, `${r.ma_ct} ${r.so_ct}`))))));
  }).catch(() => {});
  // ---- filters (typing waits a moment before reloading)
  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(reload, 300); };
  const text = (key, label, attrs = {}, width = 150) => h('label', { class: 'fld', style: `width:${width}px` }, h('span', { class: 'lbl' }, label),
    h('input', { class: 'inp', value: f[key], 'data-filter': key, ...attrs, oninput: e => { f[key] = attrs.list === 'vl-tk' ? e.target.value.trim() : e.target.value.trim().toUpperCase(); later(); } }));
  const money = (key, label) => h('label', { class: 'fld', style: 'width:140px' }, h('span', { class: 'lbl' }, label),
    h('input', { class: 'inp num', value: f[key] ? fmtInput(f[key]) : '', 'data-filter': key, inputmode: 'decimal', autocomplete: 'off', placeholder: '0',
      oninput: e => { reformatMoney(e.target); const n = parseNum(e.target.value); f[key] = n === '' || n == null ? '' : String(n); later(); } }));
  const select = (key, label, options) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label),
    h('select', { class: 'inp', 'data-filter': key, onchange: e => { f[key] = e.target.value; reload(); } }, options.map(([val, t]) => h('option', { value: val, selected: f[key] === val }, t))));
  const filters = h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end' },
    h('label', { class: 'fld', style: 'flex:1 1 240px;max-width:360px' }, h('span', { class: 'lbl' }, 'Tìm kiếm'),
      h('input', { class: 'inp', type: 'search', value: f.q, 'data-filter': 'q', placeholder: 'Số chứng từ, số hóa đơn, diễn giải, đối tượng…', oninput: e => { f.q = e.target.value.trim(); later(); } })),
    text('ma_dt', 'Đối tượng', { list: 'vl-dt', placeholder: 'Tất cả' }),
    text('tk', 'Tài khoản', { list: 'vl-tk', placeholder: 'VD: 6428, 331' }, 120),
    text('ma_sp', 'Công trình', { list: 'vl-sp', placeholder: 'Tất cả' }, 130),
    money('tien_tu', 'Tổng tiền từ'), money('tien_den', 'đến'),
    select('co_thue', 'Thuế GTGT', [['', 'Tất cả'], ['1', 'Có thuế'], ['0', 'Không thuế']]),
    maCt === 'TD' ? null : select('nguon', 'Nguồn', [['', 'Tất cả'], ['tay', 'Nhập tay'], ['tu_dong', 'Tự động']]),
    h('button', { class: 'btn', type: 'button', onclick: () => {
      for (const k of NARROW_KEYS) f[k] = '';
      filters.querySelectorAll('[data-filter]').forEach(e => { e.value = ''; });
      reload();
    } }, 'Xóa bộ lọc'));
  // the filters fold into one line (period, the narrowing filters in use, the count): the list gets the room
  const fold = foldable({
    key: `fold:vouchers:${maCt || 'all'}`, editText: 'Đổi kỳ, bộ lọc', label: 'Bộ lọc danh sách',
    items: () => [['Kỳ', `${fmtDate(f.tu)} – ${fmtDate(f.den)}`], ['Tìm', f.q], ['Đối tượng', f.ma_dt], ['Tài khoản', f.tk], ['Công trình', f.ma_sp],
      ['Tổng tiền', f.tien_tu || f.tien_den ? `${f.tien_tu ? fmt(f.tien_tu) : '0'} – ${f.tien_den ? fmt(f.tien_den) : '…'}` : ''],
      ['Thuế GTGT', f.co_thue === '1' ? 'Có thuế' : f.co_thue === '0' ? 'Không thuế' : ''], ['Nguồn', f.nguon === 'tay' ? 'Nhập tay' : f.nguon === 'tu_dong' ? 'Tự động' : ''],
      ['Kết quả', info.textContent]],
  });
  filters.append(fold.closeBtn);
  page.append(
    h('datalist', { id: 'vl-dt' }, objects.map(o => h('option', { value: o.ma_dt }, o.ten_dt))),
    h('datalist', { id: 'vl-sp' }, sps.map(o => h('option', { value: o.ma_sp }, o.ten_sp))),
    h('datalist', { id: 'vl-tk' }, ['111', '112', '131', '1331', '152', '1561', '154', '331', '3331', '334', '511', '621', '622', '623', '627', '632', '641', '642', '811'].map(t => h('option', { value: t }))),
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, GROUP[maCt] || 'Chứng từ'), h('h1', null, name)),
      maCt === 'TD' ? null : h('a', { class: 'btn pri', href: `#/voucher/${newType}/new` }, icon('plus', 16), `Thêm ${maCt ? (SHORT[maCt] || 'chứng từ').toLowerCase() : 'chứng từ'} `, h('span', { class: 'kbd' }, 'F2'))),
    stale,
    maCt === 'TD' ? h('div', { class: 'banner' }, icon('bolt', 18), h('span', null, 'Chứng từ tự động do các chức năng ở Tổng hợp cuối kỳ tạo ra (kết chuyển, khấu hao, phân bổ, lương…). Chạy lại chức năng sẽ thay thế chứng từ cùng kỳ.')) : null,
    fold.summary, fold.attach(h('section', { class: 'card pad', style: 'display:flex;flex-direction:column;gap:12px' }, picker.el, filters, info)),
    h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', null, 'Ngày'), h('th', null, maCt ? '' : 'Loại'), h('th', null, 'Số CT'), h('th', null, 'Đối tượng'), h('th', null, 'Diễn giải'), h('th', { class: 'num' }, 'Tiền'), h('th', { class: 'num' }, 'Thuế GTGT'), h('th', { class: 'num' }, 'Tổng cộng'), h('th', null, 'Trạng thái'), h('th'), h('th'))), tbody, tfoot))), more);
  await load();
}

// ---------------------------------------------------------------- editor
const blankLine = () => ({ tk_no: '', tk_co: '', ma_dt: '', ma_dt2: '', dien_giai: '', tien_nt: '', ma_thue: '', ma_km: '', ma_hd: '', ma_sp: '', so_ct0: '', ngay_ct0: '', so_seri0: '', mau_ct0: '', ten_dtgtgt: '', ma_dtgtgt: '',
  ten_vt: '', ma_vt: '', ma_kho: '', so_luong: '', gia_nt: '', gia_von: 0, von_tay: 0, tien_nt3: '', thue_tay: false });

// Grid column widths (px) by field, the same on every voucher type so columns line up from screen to screen.
const COL_W = { ma_vt: 180, ma_kho: 120, so_luong: 110, gia_nt: 130, tien_nt: 160, tong_nt: 160, ma_thue: 100, tien_thue: 120, tk_no: 140, tk_co: 140, ma_dt: 160, ma_dt2: 160, ma_km: 130, ma_hd: 130, ma_sp: 130 };
// free-text columns have no fixed width: they share the remaining space, but never get narrower than this
const FLEX_MIN = { ten_vt: 130, dien_giai: 180 };

// Vouchers whose VAT is ONE code and ONE amount for the whole voucher (computed once: line-by-line rounding drifted from the invoice).
// Journal vouchers (PK, BT, TD) keep a tax code per line.
const VAT_LEVEL = new Set(['NM', 'HD', 'TL', 'CP', 'PT', 'PC', 'BC', 'BN']);

/** Grid columns per voucher type: [key, header, width]. key 'tien_thue' is computed; 'ten_vt' is read-only. */
function columnsFor(maCt, kind, chieu) {
  const cols = columnsForRaw(maCt, kind, chieu);
  return VAT_LEVEL.has(maCt) ? cols.filter(c => c[0] !== 'ma_thue' && c[0] !== 'tien_thue') : cols;
}
function columnsForRaw(maCt, kind, chieu) {
  if (kind === 'goods') {
    const base = {
      NM: [['ma_vt', 'Mã vật tư', 120], ['ten_vt', 'Tên vật tư'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['gia_nt', 'Đơn giá', 120], ['tien_nt', 'Thành tiền', 130], ['ma_thue', 'Thuế', 110], ['tien_thue', 'Tiền thuế', 110]],
      CP: [['tk_no', 'Tk nợ', 96], ['dien_giai', 'Diễn giải'], ['tien_nt', 'Thành tiền', 130], ['ma_thue', 'Thuế', 110], ['tien_thue', 'Tiền thuế', 110]],
      PN: [['ma_vt', 'Mã vật tư', 120], ['ten_vt', 'Tên vật tư'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['gia_nt', 'Đơn giá', 120], ['tien_nt', 'Thành tiền', 130], ['tk_co', 'Tk có', 96]],
      TP: [['ma_vt', 'Mã thành phẩm', 120], ['ten_vt', 'Tên thành phẩm'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['ma_sp', 'Sản phẩm', 100], ['tk_co', 'Tk có (154)', 96], ['tien_nt', 'Giá trị (để trống: tính giá thành)', 150]],
      PX: [['ma_vt', 'Mã vật tư', 120], ['ten_vt', 'Tên vật tư'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['tk_no', 'Tk nợ', 96], ['ma_km', 'Khoản mục', 96], ['ma_sp', 'Sản phẩm', 100], ['tien_nt', 'Giá vốn (trống: tự tính)', 150]],
      HD: [['ma_vt', 'Mã vật tư', 120], ['ten_vt', 'Tên vật tư'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['gia_nt', 'Đơn giá', 120], ['tien_nt', 'Thành tiền', 130], ['ma_thue', 'Thuế', 110], ['tien_thue', 'Tiền thuế', 110]],
      TL: [['ma_vt', 'Mã vật tư', 120], ['ten_vt', 'Tên vật tư'], ['ma_kho', 'Kho', 90], ['so_luong', 'Số lượng', 100], ['gia_nt', 'Đơn giá', 120], ['tien_nt', 'Thành tiền', 130], ['ma_thue', 'Thuế', 110], ['tien_thue', 'Tiền thuế', 110]],
    }[maCt];
    return VAT_LEVEL.has(maCt) ? base.filter(c => c[0] !== 'ma_thue' && c[0] !== 'tien_thue') : base;
  }
  if (maCt === 'BT') return [['tk_no', 'Tk nợ', 96], ['ma_dt', 'Đối tượng nợ', 150], ['tk_co', 'Tk có', 96], ['ma_dt2', 'Đối tượng có', 150], ['dien_giai', 'Diễn giải'], ['tien_nt', 'Tiền', 140]];
  const both = chieu === 'K';
  return [['tk_no', 'Tk nợ', 96], ['tk_co', 'Tk có', 96], ['ma_dt', both ? 'Đối tượng nợ' : 'Đối tượng', 150], ...(both ? [['ma_dt2', 'Đối tượng có', 150]] : []), ['dien_giai', 'Diễn giải'],
    ['tien_nt', 'Tiền', 140], ['ma_thue', 'Thuế', 110], ['tien_thue', 'Tiền thuế', 110], ['ma_km', 'Khoản mục', 96], ['ma_sp', 'Công trình', 110], ['ma_hd', 'Hợp đồng', 110]];
}

export async function voucherEditorPage(page, ctx, maCt, idArg) {
  const isNew = idArg === 'new';
  const id = isNew ? null : Number(idArg);
  const [accounts, taxes, currencies, nxs, objects, vtypes, hds, kms, items, khos, sps] = await Promise.all([
    lookup('tk'), lookup('thue'), lookup('tte'), lookup('nx'), get('/api/cat/dt?limit=5000&active=1').then(r => r.rows), get('/api/voucher-types'), lookup('hd'), lookup('km'),
    lookup('vt'), lookup('kho'), lookup('sp'),
  ]);
  const type = vtypes.find(t => t.ma_ct === maCt);
  if (!type || !type.enabled) throw new Error(`Chứng từ ${maCt} chưa được hỗ trợ`);
  const goods = type.kind === 'goods';
  const vlevel = VAT_LEVEL.has(maCt);
  const parents = new Set(accounts.map(a => a.tk_me).filter(Boolean));
  const acct = new Map(accounts.map(a => [a.tk, a]));
  const leaves = accounts.filter(a => !parents.has(a.tk));
  const taxMap = new Map(taxes.map(t => [t.ma_thue, t]));
  // same rule as the server (vatSideFor): 1 = input VAT only, 2 = output VAT only, null = any
  const vatSide = ['NM', 'CP'].includes(maCt) ? 1 : ['HD', 'TL'].includes(maCt) ? 2 : type.chieu === 'C' ? 1 : type.chieu === 'T' ? 2 : null;
  const objMap = new Map(objects.map(o => [o.ma_dt, o]));
  const itemMap = new Map(items.map(i => [i.ma_vt, i]));
  const isAdmin = await canCreateAccounts();

  const existing = isNew ? null : await get(`/api/vouchers/${id}`);
  // "Sao chép": a new, unsaved voucher of the same type carrying the source's content. Kept: accounts, objects, amounts,
  // tax code, invoice series / form and seller, descriptions, cost item, project, contract, items. Renewed: number, date.
  // Cleared: invoice number and date (no invoice booked twice), typed VAT, computed cost, automatic origin.
  const copyFrom = isNew && /^\d+$/.test(String(ctx.params.copy || '')) ? await get(`/api/vouchers/${ctx.params.copy}`).catch(() => null) : null;
  const newDate = today().startsWith(String(ctx.state.year)) ? today() : `${ctx.state.year}-12-31`;
  const copied = copyFrom && copyFrom.ma_ct === maCt ? {
    ...copyFrom, id: undefined, so_ct: '', ngay_ct: newDate, nguon: '', ong_ba: copyFrom.ong_ba, dia_chi: copyFrom.dia_chi,
    lines: copyFrom.lines.map(l => ({ ...l, id: undefined, ct_id: undefined, so_ct0: '', ngay_ct0: '', tien_nt3: '', tien3: 0,
      gia_von: maCt === 'PX' && l.von_tay ? l.gia_von : 0, von_tay: maCt === 'PX' ? l.von_tay : 0 })),
  } : null;
  const v = existing || copied || {
    ma_ct: maCt, so_ct: '', ngay_ct: today().startsWith(String(ctx.state.year)) ? today() : `${ctx.state.year}-12-31`, ma_dt: '', ong_ba: '', dia_chi: '', ma_nx: '',
    ma_tte: 'VND', ty_gia: 1, tk: type.tk_mac_dinh, dien_giai0: '', ct_di_kem: '', ma_kho: khos[0]?.ma_kho || '', lines: [blankLine()],
  };
  if (isNew) v.so_ct = (await get(`/api/vouchers/next-number?${qs({ ma_ct: maCt, nam: ctx.state.year })}`)).so_ct;
  const lines = v.lines.map(l => ({ ...blankLine(), ...l, tien_nt: maCt === 'PX' ? (l.von_tay ? l.gia_von : '') : (l.tien_nt || ''), so_luong: l.so_luong || '', gia_nt: l.gia_nt || '' }));
  // VAT of a line in the voucher currency, computed the way the server does (2 decimals before conversion)
  const autoVatNt = l => { const t = taxMap.get(l.ma_thue); return t ? Math.round((Number(l.tien_nt) || 0) * t.thue_suat) / 100 : 0; };
  // a saved line whose VAT differs from the computed one was typed by hand: keep it that way when the voucher is reopened
  const savedRate = v.ma_tte === 'VND' ? 1 : Number(v.ty_gia) || 1;
  for (const l of lines) l.dt_rieng = !goods && !!l.ma_dt && l.ma_dt !== (v.ma_dt || '');
  for (const l of lines) l.thue_tay = !!l.ma_thue && Number(l.tien3) > 0 && Math.abs(Number(l.tien3) - Math.round(autoVatNt(l) * savedRate)) > 0.5;
  // Invoice (hóa đơn GTGT) data. A goods voucher is normally ONE invoice, so it is typed once in a compact panel and copied to every
  // VAT line; a line only gets its own invoice row (hd_open) when its invoice differs. On other voucher types the per-line row is collapsed
  // until asked for. This keeps a 100-line voucher one row per line instead of three.
  const INV = ['mau_ct0', 'so_seri0', 'so_ct0', 'ngay_ct0', 'ten_dtgtgt', 'ma_dtgtgt'];
  const invKey = l => INV.map(f => String(l[f] || '').trim()).join('|');
  const invRef = lines.find(l => l.ma_thue);
  for (const l of lines) l.hd_open = !vlevel && !!l.ma_thue && !!invRef && l !== invRef && invKey(l) !== invKey(invRef);
  if (vlevel) for (const l of lines) l.thue_tay = false;        // VAT is typed once for the voucher, never per line
  const sharedRef = except => lines.find(x => x !== except && x.ma_thue && !x.hd_open);

  // ---- input vs output VAT is decided by the software, the user only picks the rate.
  // Fixed by the voucher type (vatSide) or, on journal vouchers, read from the line's accounts:
  // credit to revenue / other income → output VAT; debit to cost, inventory, assets or credit to a payable → input VAT.
  const sideOf = l => {
    if (vatSide) return vatSide;
    const no = String(l.tk_no || ''); const co = String(l.tk_co || '');
    if (/^(511|515|711|3387)/.test(co)) return 2;
    if (/^(15|2[0-4]|6|8|133)/.test(no) || /^331/.test(co)) return 1;
    return null;
  };
  /** The code with the same rate and kind (taxable / exempt / not deductible) on the other side: O08 ↔ I08, OKC ↔ IKC… */
  const counterpart = (t, side) => taxes.find(x => x.loai_thue === side && x.thue_suat === t.thue_suat && (x.nhom || 'chiu') === (t.nhom || 'chiu')
    && (side === 2 || Number(x.khau_tru) === Number(t.khau_tru)))
    || taxes.find(x => x.loai_thue === side && x.thue_suat === t.thue_suat && (x.nhom || 'chiu') === (t.nhom || 'chiu'));
  /** Put the line's tax code on the side its voucher / accounts call for. Returns the old code when it changed. */
  const syncTaxSide = l => {
    const t = taxMap.get(l.ma_thue); const side = sideOf(l);
    if (!t || !side || t.loai_thue === side) return '';
    const c = counterpart(t, side);
    if (!c) return '';
    const old = l.ma_thue; l.ma_thue = c.ma_thue; return old;
  };
  const rateLabel = t => (t.nhom === 'khong_chiu' ? 'Không chịu thuế' : t.nhom === 'khong_tinh' ? 'Không tính thuế'
    : `${t.thue_suat}%${Number(t.khau_tru) === 0 ? ' (không khấu trừ)' : ''}`);
  /** Tax list of a line: rates only, for the side the line needs; both sides (labelled) while it cannot be told yet. */
  function fillTaxSelect(sel, l) {
    const side = sideOf(l);
    const list = taxes.filter(t => !side || t.loai_thue === side || t.ma_thue === l.ma_thue);
    sel.replaceChildren(h('option', { value: '' }, '—'), ...list.map(t => h('option', { value: t.ma_thue, selected: t.ma_thue === l.ma_thue, title: `${t.ma_thue} – ${t.ten_thue}` },
      side ? rateLabel(t) : `${rateLabel(t)} ${t.loai_thue === 1 ? 'mua vào' : 'bán ra'}`)));
    sel.title = l.ma_thue ? `${l.ma_thue} – ${taxMap.get(l.ma_thue)?.ten_thue || ''}${side ? ` (tự chọn ${side === 1 ? 'thuế đầu vào, Nợ 1331' : 'thuế đầu ra, Có 33311'})` : ''}` : 'Chọn thuế suất';
  }
  // vouchers saved before this rule may carry the wrong kind (e.g. O08 on a payment): fix them on open and say so
  const autoFixed = lines.map((l, i) => [i, syncTaxSide(l), l.ma_thue]).filter(([, old]) => old);
  // ---- voucher-level VAT (NM / HD / TL): vt.code = the one tax code; vt.tay + vt.tien = the amount typed from the invoice
  const codesOnLines = [...new Set(lines.map(l => l.ma_thue).filter(Boolean))];
  let mixed = vlevel && (codesOnLines.length > 1 || (codesOnLines.length === 1 && lines.some(l => Number(l.tien_nt) > 0 && !l.ma_thue)));               // an old voucher saved with several rates: the user must pick one code
  const vt = { code: vlevel && codesOnLines.length === 1 ? codesOnLines[0] : '', tay: false, tien: '' };
  if (vt.code) {
    // an old voucher whose saved VAT differs from rate x total (line-by-line rounding) keeps its saved VAT as the typed amount
    const base = lines.reduce((t, l) => t + (Number(l.tien_nt) || 0), 0);
    const auto = Math.round(((base * (taxMap.get(vt.code)?.thue_suat || 0)) / 100 + Number.EPSILON) * 100) / 100;
    if (existing && Math.abs((Number(v.ttien_nt3) || 0) - auto) > 0.005) { vt.tay = true; vt.tien = Number(v.ttien_nt3) || 0; }
  }
  const implied = !goods && type.chieu === 'T' ? 'tk_no' : !goods && type.chieu === 'C' ? 'tk_co' : null;
  const baseCols = columnsFor(maCt, type.kind, type.chieu);
  const perLineTax = baseCols.some(c => c[0] === 'ma_thue');       // journal vouchers: a tax code on every line
  const hasVat = perLineTax || vlevel;
  const grossCapable = hasVat;                                     // "Nhập tiền có thuế" (type the invoice total, the net is derived)
  // "Nhập tiền có thuế": an extra "Tổng thanh toán" column after the amount; typing the invoice total there splits it into
  // value before VAT and VAT. The choice is remembered per browser (a convenience only; nothing depends on it).
  const PREF = 'tnhh.gia_co_thue';
  let giaCoThue = false;
  try { giaCoThue = grossCapable && localStorage.getItem(PREF) === '1'; } catch { /* storage unavailable */ }
  const colsNow = () => (giaCoThue ? baseCols.flatMap(c => (c[0] === 'tien_nt' ? [c, ['tong_nt', 'Tổng thanh toán', 150]] : [c])) : baseCols);
  let cols = colsNow();
  let errors = {};
  let cur = { row: 0, field: 'tk_no' };
  const autoVoucher = !!v.nguon;

  ctx.setTitle(isNew ? `${SHORT[maCt]} mới` : `${SHORT[maCt]} ${v.so_ct}`);

  const el = {};
  const inp = (name, attrs = {}) => (el[name] = h('input', { class: 'inp', value: v[name] ?? '', ...attrs }));
  const fld = (label, node, cls = '', required = false) => h('label', { class: `fld ${cls}` }, h('span', { class: 'lbl' }, label, required ? reqMark() : null), node);
  const objName = h('input', { class: 'inp', readOnly: true, value: objMap.get(v.ma_dt)?.ten_dt || '', 'aria-label': 'Tên đối tượng', style: 'flex:1' });
  // An unknown code is the common case when typing a new customer/supplier: say so right here and offer to create it without leaving the voucher.
  // Master-data codes typed in the grid. Unknown ones are reported with a "create it" action instead of a bare server error.
  const MASTER = {
    dt: { label: 'đối tượng', key: 'ma_dt', name: 'ten_dt', arr: objects, map: objMap, dl: 'dl-dt' },
    vt: { label: 'vật tư', key: 'ma_vt', name: 'ten_vt', arr: items, map: itemMap, dl: 'dl-vt' },
    km: { label: 'khoản mục', key: 'ma_km', name: 'ten_km', arr: kms, map: new Map(kms.map(o => [o.ma_km, o])), dl: 'dl-km' },
    hd: { label: 'hợp đồng', key: 'ma_hd', name: 'ten_hd', arr: hds, map: new Map(hds.map(o => [o.ma_hd, o])), dl: 'dl-hd' },
    sp: { label: 'sản phẩm', key: 'ma_sp', name: 'ten_sp', arr: sps, map: new Map(sps.map(o => [o.ma_sp, o])), dl: 'dl-sp' },
  };
  const GRID_CODES = [['ma_dt', 'dt'], ['ma_dt2', 'dt'], ['ma_vt', 'vt'], ['ma_km', 'km'], ['ma_hd', 'hd'], ['ma_sp', 'sp']];
  const unknownCodes = l => GRID_CODES.filter(([f, cat]) => l[f] && !MASTER[cat].map.has(l[f])).map(([f, cat]) => ({ field: f, cat, code: l[f] }));
  const createCode = async (cat, code) => {
    const m = MASTER[cat];
    const saved = await quickCreate(cat, code);
    if (!saved) return null;
    m.arr.push(saved); m.map.set(saved[m.key], saved);
    document.getElementById(m.dl)?.append(h('option', { value: saved[m.key] }, saved[m.name]));
    return saved;
  };
  const createObject = code => createCode('dt', code);
  const createAccount = async code => {
    const a = await quickCreate('tk', code);
    if (!a) return null;
    accounts.push(a); acct.set(a.tk, a);
    if (a.tk_me) { parents.add(a.tk_me); const at = leaves.findIndex(x => x.tk === a.tk_me); if (at >= 0) leaves.splice(at, 1); }
    leaves.push(a);
    addToDatalist('dl-tk', a.tk, a.ten_tk);
    return a;
  };
  /** Options of nameHint for a code box of catalog cat: "Chưa có · Thêm mới" + F3 (accounts: administrators only). */
  const createOpts = cat => (cat === 'tk' && !isAdmin ? { denied: 'chỉ quản trị viên tạo được tài khoản' }
    : { what: LABEL_OF[cat], create: async typed => { const r = cat === 'tk' ? await createAccount(typed) : await createCode(cat, typed); return r ? r[KEY_OF[cat]] : null; } });
  const addObj = h('button', { class: 'btn sm no-print', type: 'button', hidden: true, onclick: async () => {
    const saved = await createObject(el.ma_dt.value.trim().toUpperCase());
    if (!saved) { el.ma_dt.focus(); return; }
    el.ma_dt.value = saved.ma_dt; onObjectChosen(); setTimeout(() => (el.ong_ba || el.ma_dt).focus());
  } }, icon('plus', 14), 'Thêm mới');
  let lastObject = String(v.ma_dt || '').toUpperCase();
  const onObject = () => {
    if (!el.ma_dt) return;
    const code = el.ma_dt.value.trim().toUpperCase();
    if (el.ma_dt.value !== code) el.ma_dt.value = code;
    const o = objMap.get(code);
    const unknown = !!code && !o;
    objName.value = o?.ten_dt || '';
    objName.placeholder = unknown ? `Chưa có mã ${code}` : '';
    objName.classList.toggle('err', unknown);
    addObj.hidden = !unknown;
    // payee and address follow the object while they are still the previous object's (not typed by hand)
    const prev = objMap.get(lastObject);
    if (o) {
      if (!el.ong_ba.value || (prev && el.ong_ba.value === (prev.doi_tac || ''))) el.ong_ba.value = o.doi_tac || '';
      if (!el.dia_chi.value || (prev && el.dia_chi.value === (prev.dia_chi || ''))) el.dia_chi.value = o.dia_chi || '';
    }
    if (o) lastObject = code;
  };
  // the user picked the voucher's object: VAT lines without their own seller / buyer take it
  const onObjectChosen = () => {
    onObject();
    const code = el.ma_dt?.value.trim().toUpperCase() || '';
    for (const l of lines) if (!l.dt_rieng) l.ma_dt = code;     // lines without an object of their own take the new one
    lines.forEach(l => fillInvoice(l));
    renderRows();
  };

  const totals = h('div', { style: 'display:flex;flex-wrap:wrap;gap:24px;justify-content:flex-end;padding:14px 20px;border-top:1px solid var(--line);font-weight:600;font-variant-numeric:tabular-nums' });
  const rate = () => (el.ma_tte.value === 'VND' ? 1 : Number(el.ty_gia.value) || 1);
  // VAT in VND: the amount typed from the invoice when there is one, otherwise value × rate
  const autoVat = l => (l.ma_thue ? Math.round(autoVatNt(l) * rate()) : 0);
  // Voucher-level VAT: computed once (same rounding as the server), then shared out over the lines by amount so the lines add up exactly.
  const r2c = n => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
  const allocate = (total, weights, unit) => {
    const units = Math.round(total / unit);
    const sumW = weights.reduce((t, w) => t + Math.max(0, w), 0);
    if (!weights.length) return [];
    if (sumW <= 0) return weights.map((_, i) => (i === 0 ? Math.round(units * unit * 1e4) / 1e4 : 0));
    const exact = weights.map(w => (units * Math.max(0, w)) / sumW);
    const parts = exact.map(Math.floor);
    let left = units - parts.reduce((t, p) => t + p, 0);
    const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]);
    for (const [, i] of order) { if (left <= 0) break; parts[i] += 1; left -= 1; }
    return parts.map(p => Math.round(p * unit * 1e4) / 1e4);
  };
  const vatBaseNt = () => lines.reduce((t, l) => t + (Number(l.tien_nt) || 0), 0);
  const vatAuto = () => { const t = taxMap.get(vt.code); return t ? r2c(vatBaseNt() * t.thue_suat / 100) : 0; };       // voucher currency
  const vatNtNow = () => (!taxMap.get(vt.code) ? 0 : vt.tay ? r2c(vt.tien) : vatAuto());
  let vatAlloc = [];
  const computeVat = () => {
    if (!vlevel || mixed) return;
    const isVnd = (el.ma_tte?.value || v.ma_tte) === 'VND';
    const nt = vatNtNow();
    if (isVnd) vatAlloc = allocate(Math.round(nt), lines.map(l => Number(l.tien_nt) || 0), 1);
    else vatAlloc = allocate(Math.round(nt * rate()), lines.map(l => Math.round((Number(l.tien_nt) || 0) * rate())), 1);
  };
  const vatOf = l => (vlevel ? (mixed ? Number(l.tien3) || 0 : vatAlloc[lines.indexOf(l)] || 0)
    : !l.ma_thue ? 0 : l.thue_tay ? Math.round((Number(l.tien_nt3) || 0) * rate()) : autoVat(l));
  /** Non-blocking note when a typed VAT is far from value × rate (a rounding difference is a few đồng; more usually means a wrong rate or amount). */
  const vatWarning = l => {
    if (!l.ma_thue || !l.thue_tay) return '';
    const auto = autoVat(l); const typed = vatOf(l); const diff = Math.abs(typed - auto);
    if (diff > 100 || (diff > 2 && diff > auto * 0.005)) return `Tiền thuế nhập tay ${fmt(typed)} lệch ${fmt(diff)} so với tiền hàng × thuế suất (${fmt(auto)}). Kiểm tra lại với hóa đơn.`;
    return '';
  };
  /** Same rule as the server (cashWarnings): an input-VAT invoice of 5 million+ (20 million before 01/7/2025) paid from TK 111. */
  // ---- invoice data of a VAT line: filled from the object (seller / buyer name and tax code) and the voucher date,
  // so the VAT lists get a complete invoice without retyping what the catalog already knows
  const objectOfLine = l => objMap.get(String(l.ma_dt || el.ma_dt?.value || v.ma_dt || '').trim().toUpperCase());
  const norm = s => String(s || '').trim().toUpperCase();
  /** Seller / buyer on the line is a copy of some object (filled automatically), not something typed from the invoice. */
  const invoiceFromObject = l => (!norm(l.ten_dtgtgt) && !norm(l.ma_dtgtgt))
    || objects.some(o => norm(o.ten_dt) === norm(l.ten_dtgtgt) && norm(o.ma_so_thue) === norm(l.ma_dtgtgt));
  const fillInvoice = l => {
    if (!l.ma_thue) return false;
    let changed = false;
    if (!l.ngay_ct0) { l.ngay_ct0 = el.ngay_ct?.value || v.ngay_ct || ''; changed = true; }
    const o = objectOfLine(l);
    // follow the line's object when the invoice data came from an object; keep what was typed from the invoice
    if (o && invoiceFromObject(l) && (norm(l.ten_dtgtgt) !== norm(o.ten_dt) || norm(l.ma_dtgtgt) !== norm(o.ma_so_thue))) {
      l.ten_dtgtgt = o.ten_dt || ''; l.ma_dtgtgt = o.ma_so_thue || ''; changed = true;
    }
    return changed;
  };
  /** Push the filled invoice fields of line i into its inputs without re-rendering (keeps the cursor where it is). */
  const showInvoice = (l, i) => {
    for (const f of ['ten_dtgtgt', 'ma_dtgtgt', 'ngay_ct0']) {
      const inp = tbody.querySelector(`[data-f="${f}"][data-i="${i}"]`);
      if (inp && document.activeElement !== inp) inp.value = l[f] || '';
    }
  };
  /** Lines whose VAT will not be deducted / listed properly because the invoice data is incomplete. */
  function invoiceNotes() {
    const groups = new Map();       // same problem on many lines = one note ("Dòng 1-100", "Dòng 1, 4, 7"), not a line each
    const range = nums => { const out = []; for (let k = 0; k < nums.length;) { let e = k; while (e + 1 < nums.length && nums[e + 1] === nums[e] + 1) e++; out.push(e > k + 1 ? `${nums[k]}-${nums[e]}` : nums.slice(k, e + 1).join(', ')); k = e + 1; } return out.join(', '); };
    lines.forEach((l, i) => {
      const t = taxMap.get(l.ma_thue);
      if (!t || !vatOf(l)) return;
      const missing = [];
      if (!String(l.so_ct0 || '').trim()) missing.push('số hóa đơn');
      if (t.loai_thue === 1 && !String(l.ma_dtgtgt || '').trim() && !(l.ten_dtgtgt ? '' : objectOfLine(l)?.ma_so_thue)) missing.push('mã số thuế người bán');
      if (missing.length) { const k = `thiếu ${missing.join(' và ')}${t.loai_thue === 1 ? ' — thuế GTGT đầu vào sẽ KHÔNG được khấu trừ' : ''}.`; groups.set(k, [...(groups.get(k) || []), i + 1]); }
    });
    return [...groups].map(([msg, nums]) => `Dòng ${range(nums)}: ${msg}`);
  }
  function cashNotes() {
    const header = (el.tk?.value || v.tk || '').trim();
    const groups = new Map();
    for (const l of lines) {
      const t = taxMap.get(l.ma_thue);
      const co = implied === 'tk_co' ? header : String(l.tk_co || '');
      if (!t || t.loai_thue !== 1 || !co.startsWith('111') || !vatOf(l)) continue;
      const key = `${l.so_seri0}|${l.so_ct0}`;
      const g = groups.get(key) || { so: l.so_ct0, ngay: l.ngay_ct0 || el.ngay_ct?.value || '', tong: 0 };
      g.tong += Math.round((Number(l.tien_nt) || 0) * rate()) + vatOf(l);
      groups.set(key, g);
    }
    return [...groups.values()].filter(g => g.tong >= (String(g.ngay) >= '2025-07-01' ? 5e6 : 2e7))
      .map(g => `Hóa đơn ${g.so || '(chưa có số)'} tổng ${fmt(g.tong)} (gồm thuế) trả tiền mặt: thuế GTGT đầu vào không được khấu trừ (từ 5 triệu phải chuyển khoản). Nếu đã chuyển khoản, dùng báo nợ (BN) hoặc ghi Có 331.`);
  }
  const vatShown = l => (l.thue_tay ? l.tien_nt3 : (el.ma_tte?.value || v.ma_tte) === 'VND' ? Math.round(autoVatNt(l)) : autoVatNt(l));
  // ---- gross entry: total on the invoice (value + VAT), in the voucher currency
  const isVnd = () => (el.ma_tte?.value || v.ma_tte) === 'VND';
  const tongShown = l => (vlevel ? (Number(l.gross) > 0 ? Number(l.gross) : (Number(l.tien_nt) || 0) + vatOf(l)) : (Number(l.tien_nt) || 0) + (l.ma_thue ? Number(vatShown(l)) || 0 : 0));
  /** Split an invoice total into value = total / (1 + rate) and VAT = the rest, so value + VAT is exactly the total typed.
   *  When that VAT is not value × rate (a 1-đồng rounding case) it is kept as a typed VAT. */
  // voucher-level VAT, gross entry: each line keeps the invoice total typed for it (l.gross); its net is total / (1 + rate), and the
  // voucher VAT becomes (sum of totals - sum of nets) so the voucher total is exactly what was typed.
  const rndCur = n => (isVnd() ? Math.round(n) : Math.round(n * 100) / 100);
  const splitGrossV = (l, gross) => {
    const rate = taxMap.get(vt.code)?.thue_suat || 0;
    l.gross = gross;
    l.tien_nt = rndCur(gross / (1 + rate / 100));
    if (goods && maCt !== 'CP' && Number(l.so_luong) > 0) l.gia_nt = Math.round(l.tien_nt / Number(l.so_luong) * 10000) / 10000;
  };
  const vatFromGross = () => {
    if (!taxMap.get(vt.code)) return;
    const used = lines.filter(l => Number(l.tien_nt) > 0 || Number(l.gross) > 0);
    if (!used.length || !used.every(l => Number(l.gross) > 0)) return;           // only when every line was entered by its total
    const typed = rndCur(used.reduce((t, l) => t + Number(l.gross), 0) - used.reduce((t, l) => t + (Number(l.tien_nt) || 0), 0));
    if (Math.abs(typed - vatAuto()) < 0.005) { vt.tay = false; vt.tien = ''; } else { vt.tay = true; vt.tien = typed; }
  };
  const splitGross = (l, gross) => {
    const rate = taxMap.get(l.ma_thue)?.thue_suat || 0;
    const rnd = n => (isVnd() ? Math.round(n) : Math.round(n * 100) / 100);
    const net = rnd(gross / (1 + rate / 100));
    l.tien_nt = net;
    if (goods && Number(l.so_luong) > 0 && maCt !== 'TP' && maCt !== 'PX') l.gia_nt = Math.round(net / Number(l.so_luong) * 10000) / 10000;
    const vat = l.ma_thue ? rnd(gross - net) : 0;
    const auto = l.ma_thue ? rnd(autoVatNt(l)) : 0;
    if (l.ma_thue && Math.abs(vat - auto) > 0.005) { l.thue_tay = true; l.tien_nt3 = vat; } else { l.thue_tay = false; l.tien_nt3 = ''; }
  };
  const recalc = () => {
    if (vlevel) { if (!mixed) for (const l of lines) l.ma_thue = vt.code; computeVat(); }
    let sum = 0;
    let vat = 0;
    for (const l of lines) { sum += maCt === 'PX' ? 0 : Math.round((Number(l.tien_nt) || 0) * rate()); vat += vatOf(l); }
    totals.replaceChildren(...(maCt === 'PX' ? [h('span', { class: 'hint', style: 'font-weight:500' }, 'Giá vốn xuất kho được tính theo bình quân gia quyền cuối tháng (hoặc nhập tay ở cột giá vốn).')]
      : [h('span', null, `Tiền hàng: ${fmt(sum)}`), ...(hasVat ? [h('span', null, `Thuế GTGT: ${fmt(vat)}`), h('span', null, 'Tổng cộng: ', h('span', { class: 'grand-total' }, fmt(sum + vat)))] : []),
        sum + vat > 0 ? h('span', { style: 'flex-basis:100%;text-align:right;font-size:12px;font-weight:400;color:var(--ink3)' }, `Bằng chữ: ${vnWords(sum + vat)}`) : null,
        // invoice of 5 million or more (VAT included) paid in cash: input VAT not deductible — say it before saving
        ...cashNotes().map(t => h('span', { role: 'status', style: 'flex-basis:100%;text-align:right;font-size:12px;color:var(--bad);font-weight:600' }, t)),
        ...invoiceNotes().map(t => h('span', { role: 'status', style: 'flex-basis:100%;text-align:right;font-size:12px;color:var(--warn);font-weight:600' }, t)),
        // repeated here because the per-line note can sit in the horizontally scrolled part of the grid
        ...lines.map((l, i) => [i, vatWarning(l)]).filter(([, w]) => w).map(([i, w]) => h('span', { role: 'status', style: 'flex-basis:100%;text-align:right;font-size:12px;color:var(--warn)' }, `Dòng ${i + 1}: ${w}`))]).filter(Boolean));   // a null child would render as the text "null"
    syncVatBox();
    drawGridFoot();
    updateDk();
  };

  const tbody = h('tbody');
  // totals row under the goods grid (quantity and amount before VAT), so the sums are visible without reading the footer
  const gridFoot = h('tfoot');
  function drawGridFoot() {
    if (!vlevel) return;
    clear(gridFoot);
    const qty = lines.reduce((t, l) => t + (Number(l.so_luong) || 0), 0);
    const amount = lines.reduce((t, l) => t + (Number(l.tien_nt) || 0), 0);
    // a quantity total only means something when every line counts the same unit (3.000 viên + 20 tấm is not 3.020 of anything)
    const units = new Set(lines.filter(l => l.ma_vt && Number(l.so_luong)).map(l => String(itemMap.get(String(l.ma_vt).toUpperCase())?.dvt || '').trim().toLowerCase() || 'vt:' + String(l.ma_vt).toUpperCase()));   // no unit: only the same item counts as the same unit
    const oneUnit = units.size <= 1;
    const unit = oneUnit && units.size && !String([...units][0]).startsWith('vt:') ? [...units][0] : '';
    gridFoot.append(h('tr', null, h('td'), cols.map(([k], i) => h('td', { class: k === 'so_luong' || k === 'tien_nt' ? 'num' : '', style: 'font-weight:600' },
      i === 0 ? 'Tổng cộng' : k === 'so_luong' ? (oneUnit && qty ? `${fmt(qty)}${unit ? ' ' + unit : ''}` : h('span', { class: 'hint', style: 'font-weight:400', title: 'Các dòng khác đơn vị tính nên không cộng số lượng' }, qty ? 'khác ĐVT' : ''))
        : k === 'tien_nt' ? fmt(amount) : ''))));
  }
  const focusable = (name, row) => ({ onfocus: () => { cur = { row, field: name }; } });
  const refreshRowComputed = (l, i) => {
    const vat = tbody.querySelector(`[data-vat="${i}"]`);
    if (vat && document.activeElement !== vat) vat.value = l.ma_thue ? fmtInput(vatShown(l)) : '';
    const tong = tbody.querySelector(`[data-f="tong_nt"][data-i="${i}"]`);
    if (tong && document.activeElement !== tong) tong.value = tongShown(l) ? fmtInput(tongShown(l)) : '';
    const warn = tbody.querySelector(`[data-vatwarn="${i}"]`);
    if (warn) { const w = vatWarning(l); warn.textContent = w; warn.hidden = !w; }
    const tien = tbody.querySelector(`[data-f="tien_nt"][data-i="${i}"]`);
    if (tien && document.activeElement !== tien) tien.value = fmtInput(l.tien_nt);
    const gia = tbody.querySelector(`[data-f="gia_nt"][data-i="${i}"]`);
    if (gia && document.activeElement !== gia) gia.value = fmtInput(l.gia_nt);
  };
  // human column names for aria-labels and the "bằng chữ" line ("Thành tiền dòng 1", not "tien_nt dòng 1")
  const colLabel = Object.fromEntries([...baseCols, ['tong_nt', 'Tổng thanh toán']].map(([k, lbl]) => [k, String(lbl).split('(')[0].trim()]));
  const input = (l, i, name, extra = {}) => h('input', {
    class: `cin${errors[i]?.fields?.includes(name) ? ' err' : ''}${extra.num ? ' num' : ''}`, value: extra.type === 'number' ? fmtInput(l[name]) : l[name], 'data-f': name, 'data-i': i, 'aria-label': `${colLabel[name] || name} dòng ${i + 1}`,
    // an invalid cell is announced as invalid (a red border alone says nothing to a screen reader) and points at the line's message
    'aria-invalid': errors[i]?.fields?.includes(name) ? 'true' : undefined, 'aria-describedby': errors[i]?.fields?.includes(name) ? `lerr-${i}` : undefined,
    list: extra.list, type: extra.type === 'number' ? 'text' : extra.type, inputmode: extra.type === 'number' ? 'decimal' : undefined, 'data-money': name === 'tien_nt' || name === 'gia_nt' ? '1' : undefined, title: (name === 'tien_nt' || name === 'gia_nt') && Number(l[name]) ? vnWords(l[name]) : name === 'ma_vt' && l.ma_vt ? `${l.ma_vt}${itemMap.get(l.ma_vt)?.ten_vt ? ` – ${itemMap.get(l.ma_vt).ten_vt}` : ''}` : undefined, autocomplete: extra.type === 'number' ? 'off' : undefined, style: extra.bold ? 'font-weight:600' : '', placeholder: extra.ph,
    oninput: e => {
      if (extra.type === 'number') reformatMoney(e.target);
      if (name === 'tien_nt' || name === 'gia_nt') e.target.title = Number(parseNum(e.target.value)) ? vnWords(parseNum(e.target.value)) : '';
      l[name] = extra.type === 'number' ? parseNum(e.target.value) : extra.upper ? e.target.value.trim().toUpperCase() : e.target.value;
      if (vlevel && (name === 'tien_nt' || name === 'so_luong' || name === 'gia_nt')) l.gross = '';
      if (goods && (name === 'so_luong' || name === 'gia_nt') && maCt !== 'TP' && maCt !== 'PX') {
        const q = Number(l.so_luong) || 0; const g = Number(l.gia_nt) || 0;
        if (q > 0 && g > 0) l.tien_nt = Math.round(q * g * 100) / 100;
      }
      if (goods && name === 'tien_nt' && Number(l.so_luong) > 0 && maCt !== 'TP' && maCt !== 'PX') l.gia_nt = Math.round((Number(l.tien_nt) || 0) / Number(l.so_luong) * 10000) / 10000;
      if (name === 'ma_vt') {
        const it = itemMap.get(l.ma_vt);
        l.ten_vt = it?.ten_vt || '';
        if (it && !l.gia_nt && maCt !== 'PX' && maCt !== 'TP') { l.gia_nt = ['HD', 'TL'].includes(maCt) ? it.gia_ban || '' : it.gia_mua || ''; }
        const nameCell = tbody.querySelector(`[data-name="${i}"]`);
        if (nameCell) nameCell.textContent = l.ten_vt;
      }
      if (name === 'ma_dt') l.dt_rieng = !!l.ma_dt && l.ma_dt !== (el.ma_dt?.value.trim().toUpperCase() || '');
      if ((name === 'ma_dt' || name === 'ma_dt2') && objMap.has(l.ma_dt) && fillInvoice(l)) showInvoice(l, i);
      if (['so_ct0', 'ma_dtgtgt', 'ten_dtgtgt'].includes(name)) recalc();     // refresh the "missing invoice data" note
      if (name === 'tk_no' || name === 'tk_co') {
        // on a journal voucher the accounts decide input vs output VAT: switch the line's code to the matching side
        if (syncTaxSide(l)) { const s = tbody.querySelector(`[data-tax="${i}"]`); if (s) fillTaxSelect(s, l); recalc(); refreshRowComputed(l, i); }
        else if (!vatSide && l.ma_thue === '') { const s = tbody.querySelector(`[data-tax="${i}"]`); if (s) fillTaxSelect(s, l); }
      }
      if (['so_luong', 'gia_nt', 'tien_nt', 'ma_vt'].includes(name)) { recalc(); refreshRowComputed(l, i); } else updateDk();
    },
    ...focusable(name, i),
  });
  // every code cell shows the name of what was picked underneath it, so nobody has to remember codes
  const coded = (l, i, key, extra, resolve, cat) => { const inp = input(l, i, key, extra); return h('td', null, inp, nameHint(inp, resolve, 'cname', cat ? createOpts(cat) : {})); };
  const acctName = code => acct.get(code)?.ten_tk;
  const nameOf = cat => code => MASTER[cat].map.get(code.toUpperCase())?.[MASTER[cat].name];
  const cellFor = (l, i, [key]) => {
    switch (key) {
      case 'tk_no': case 'tk_co':
        if (key === implied) return h('td', { style: 'font-weight:600' }, el.tk?.value || v.tk, h('span', { class: 'cname', style: 'font-weight:400' }, acctName(el.tk?.value || v.tk) || ''));
        return coded(l, i, key, { list: 'dl-tk', bold: true }, acctName, 'tk');
      case 'ma_dt': case 'ma_dt2': return coded(l, i, key, { list: 'dl-dt', upper: true, ph: 'Đối tượng' }, nameOf('dt'), 'dt');
      case 'dien_giai': return h('td', null, input(l, i, key, { ph: 'Diễn giải' }));
      case 'tien_nt': return h('td', null, input(l, i, key, { type: 'number', num: true }));
      case 'tong_nt': return h('td', null, h('input', {
        class: 'cin num', 'data-f': 'tong_nt', 'data-i': i, 'data-money': '1', 'aria-label': `Tổng thanh toán dòng ${i + 1}`, inputmode: 'decimal', autocomplete: 'off',
        value: tongShown(l) ? fmtInput(tongShown(l)) : '', style: 'font-weight:600',
        title: l.ma_thue ? 'Gõ tổng tiền trên hóa đơn (đã có thuế): phần mềm tách tiền hàng và tiền thuế' : 'Dòng chưa chọn mã thuế: tổng thanh toán bằng tiền hàng',
        oninput: e => {
          reformatMoney(e.target);
          const gross = Number(parseNum(e.target.value)) || 0;
          if (vlevel) { if (gross > 0) splitGrossV(l, gross); else { l.gross = ''; l.tien_nt = ''; } vatFromGross(); }
          else if (gross > 0) splitGross(l, gross); else { l.tien_nt = ''; l.thue_tay = false; l.tien_nt3 = ''; }
          e.target.title = gross ? vnWords(gross) : '';
          recalc(); refreshRowComputed(l, i);
        },
        ...focusable('tong_nt', i),
      }));
      case 'so_luong': case 'gia_nt': return h('td', null, input(l, i, key, { type: 'number', num: true }));
      case 'ma_vt': { const inp = input(l, i, key, { list: 'dl-vt', upper: true, bold: true }); return h('td', null, inp, nameHint(inp, code => itemMap.get(code.toUpperCase())?.ten_vt, 'cname', { ...createOpts('vt'), quiet: true })); }
      case 'ten_vt': return h('td', { 'data-name': i, style: 'color:var(--ink2)' }, l.ten_vt || itemMap.get(l.ma_vt)?.ten_vt || '');
      case 'ma_kho': {
        const sel = h('select', { class: 'cin', 'aria-label': `Kho dòng ${i + 1}`, onchange: e => { l.ma_kho = e.target.value; }, ...focusable('ma_kho', i) },
          khos.map(k => h('option', { value: k.ma_kho, selected: (l.ma_kho || v.ma_kho) === k.ma_kho, title: k.ten_kho }, k.ma_kho)));
        sel.title = khos.find(k => k.ma_kho === (l.ma_kho || v.ma_kho))?.ten_kho || '';     // name on hover: a caption under every row doubled the row height
        sel.addEventListener('change', () => { sel.title = khos.find(k => k.ma_kho === sel.value)?.ten_kho || ''; });
        withAddOption(sel, 'kho', { onCreated: k => { khos.push(k); l.ma_kho = k.ma_kho; } });
        return h('td', null, sel);
      }
      case 'ma_thue': {
        const sel = h('select', { class: 'cin', 'aria-label': `Thuế dòng ${i + 1}`, 'data-tax': i, onchange: e => {
          // in gross-entry mode the invoice total stays fixed and is split again at the new rate
          const gross = giaCoThue ? tongShown(l) : 0;
          l.ma_thue = e.target.value; l.thue_tay = false; l.tien_nt3 = '';
          if (l.ma_thue && !l.hd_open) { const r = sharedRef(l); if (r) for (const f of INV) l[f] = r[f]; }   // same invoice as the other lines
          fillInvoice(l);
          if (gross > 0) splitGross(l, gross);
          recalc(); renderRows();
        }, ...focusable('ma_thue', i) });
        fillTaxSelect(sel, l);
        return h('td', null, sel);
      }
      case 'tien_thue': {
        // VAT: computed by default; typing the amount printed on the invoice overrides it, clearing the cell goes back to computed
        if (!l.ma_thue) return h('td', { class: 'num muted', 'data-vat-empty': i }, '—');
        return h('td', null, h('input', {
          class: 'cin num', 'data-vat': i, 'data-f': 'tien_nt3', 'data-i': i, 'aria-label': `Tiền thuế dòng ${i + 1}`, inputmode: 'decimal', autocomplete: 'off',
          value: fmtInput(vatShown(l)), placeholder: fmtInput(vatShown({ ...l, thue_tay: false })),
          style: `font-weight:600;${l.thue_tay ? 'color:var(--pen-text);font-style:italic' : ''}`,
          title: l.thue_tay ? 'Tiền thuế nhập tay theo hóa đơn. Xóa trống để tính lại theo thuế suất.' : 'Tự tính = tiền hàng × thuế suất. Gõ số trên hóa đơn nếu khác.',
          oninput: e => {
            reformatMoney(e.target);
            const raw = String(e.target.value).trim();
            l.thue_tay = raw !== '';
            l.tien_nt3 = l.thue_tay ? parseNum(raw) : '';
            e.target.style.color = l.thue_tay ? 'var(--pen-text)' : '';
            e.target.style.fontStyle = l.thue_tay ? 'italic' : '';
            recalc(); refreshRowComputed(l, i);
          },
          onblur: e => {
            // typing back the computed figure is the same as not overriding it
            if (l.thue_tay && Math.round(Number(l.tien_nt3) * rate()) === autoVat(l)) { l.thue_tay = false; l.tien_nt3 = ''; }
            e.target.value = fmtInput(vatShown(l));
            e.target.style.color = l.thue_tay ? 'var(--pen-text)' : '';
            e.target.style.fontStyle = l.thue_tay ? 'italic' : '';
            e.target.title = l.thue_tay ? 'Tiền thuế nhập tay theo hóa đơn. Xóa trống để tính lại theo thuế suất.' : 'Tự tính = tiền hàng × thuế suất. Gõ số trên hóa đơn nếu khác.';
          },
          ...focusable('tien_nt3', i),
        }));
      }
      case 'ma_km': return coded(l, i, key, { list: 'dl-km', upper: true }, nameOf('km'), 'km');
      case 'ma_hd': return coded(l, i, key, { list: 'dl-hd', upper: true }, nameOf('hd'), 'hd');
      case 'ma_sp': return coded(l, i, key, { list: 'dl-sp', upper: true }, nameOf('sp'), 'sp');
      default: return h('td');
    }
  };
  const renderRows = () => {
    clear(tbody);
    lines.forEach((l, i) => {
      const on = cur.row === i;
      const bg = on ? 'background:var(--pen-soft)' : '';
      const numCell = perLineTax && l.ma_thue
        ? h('button', { type: 'button', class: 'linkish muted', 'aria-expanded': String(!!l.hd_open), 'aria-label': `Dòng ${i + 1}: ${l.hd_open ? 'dùng hóa đơn chung' : 'nhập hóa đơn riêng cho dòng này'}`,
          title: l.hd_open ? 'Dòng này có hóa đơn riêng. Bấm để dùng hóa đơn chung.' : 'Bấm nếu dòng này thuộc hóa đơn khác',
          onclick: () => { if (l.hd_open) { const r = sharedRef(l); if (r) for (const f of INV) l[f] = r[f]; } l.hd_open = !l.hd_open; renderRows(); } },
        i + 1, h('span', { 'aria-hidden': 'true' }, l.hd_open ? ' ▾' : ' ▸'))
        : i + 1;
      tbody.append(h('tr', { style: bg }, h('td', { class: 'muted' }, numCell), cols.map(c => cellFor(l, i, c))));
      if (perLineTax && l.ma_thue && l.hd_open) {
        const d = (name, label, extra = {}) => h('label', { class: 'fld', style: extra.span ? `grid-column:span ${extra.span}` : '' }, h('span', { class: 'lbl', style: 'font-size:11px' }, label), input(l, i, name, extra));
        tbody.append(h('tr', { style: bg }, h('td'), h('td', { colspan: cols.length, style: 'padding-top:0' },
          h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;padding:2px 0 6px' },
            h('span', { class: 'hint', style: 'grid-column:1/-1;font-weight:600' }, `Hóa đơn riêng của dòng ${i + 1} (dùng cho bảng kê và tờ khai)`),
            h('span', { 'data-vatwarn': i, role: 'status', hidden: !vatWarning(l), style: 'grid-column:1/-1;color:var(--warn);font-size:12px;font-weight:600' }, vatWarning(l)),
            d('mau_ct0', 'Mẫu số'), d('so_seri0', 'Ký hiệu'), d('so_ct0', 'Số hóa đơn'), d('ngay_ct0', 'Ngày hóa đơn', { type: 'date' }),
            d('ten_dtgtgt', 'Tên người bán/mua', { span: 2 }), d('ma_dtgtgt', 'Mã số thuế'), d('ten_vt', 'Mặt hàng', { span: 2 })))));
      }
      if (errors[i]) tbody.append(h('tr', { style: 'background:var(--bad-soft)' }, h('td'), h('td', { colspan: cols.length, style: 'padding:2px 10px 8px' },
        h('span', { id: `lerr-${i}`, style: 'display:inline-flex;align-items:center;gap:6px;color:var(--bad);font-size:12px;font-weight:600' }, icon('warn', 14, 2), `Dòng ${i + 1}: ${errors[i].message}`))));
    });
    syncInvPanel();
    recalc();
  };

  // ---- a saved voucher opens with its header folded into a one-line summary ("Sửa" opens the form in place);
  // a new voucher (or a copy) opens with the form, since it has to be typed
  let headerOpen = !existing;
  let headerCard = null;
  const headerSummary = h('section', { class: 'card hdr-summary', hidden: headerOpen, 'aria-label': 'Thông tin chung (thu gọn)' });
  const openHeader = (focus = false) => {
    if (headerOpen) return;
    headerOpen = true;
    headerCard.hidden = false; headerSummary.hidden = true;
    syncInvPanel();
    if (focus) (el.ngay_ct || headerCard.querySelector('input'))?.focus();
  };
  const closeHeader = () => {
    headerOpen = false;
    drawHeaderSummary();
    headerCard.hidden = true; headerSummary.hidden = false;
    syncInvPanel();
    headerSummary.querySelector('button')?.focus();
  };
  function drawHeaderSummary() {
    const item = (k, val, title) => (val ? h('span', { class: 'hs-item' }, h('span', { class: 'hs-k' }, k), h('b', { title: title || String(val) }, val)) : null);
    const dt = el.ma_dt?.value.trim().toUpperCase() || '';
    const inv = lines[0] || {};
    const vatTotal = lines.reduce((t, l) => t + vatOf(l), 0);
    const t = vlevel ? taxMap.get(vt.code) : null;
    headerSummary.replaceChildren(...[
      item('Ngày', fmtDate(el.ngay_ct?.value)), item('Số', el.so_ct?.value),
      type.chieu === 'K' ? null : item('TK', el.tk?.value, acctName(el.tk?.value || '') || ''),
      dt ? item('Đối tượng', `${objMap.get(dt)?.ten_dt || ''} (${dt})`) : null,
      el.ma_tte && el.ma_tte.value !== 'VND' ? item('Tiền tệ', `${el.ma_tte.value} @ ${fmt(el.ty_gia.value)}`) : null,
      el.ma_kho ? item('Kho', el.ma_kho.value) : null,
      hasVat && (inv.so_ct0 || inv.so_seri0) ? item('Hóa đơn', `${inv.so_seri0 ? `${inv.so_seri0} ` : ''}số ${inv.so_ct0 || '—'}${inv.ngay_ct0 ? ` ngày ${fmtDate(inv.ngay_ct0)}` : ''}`) : null,
      t ? item('Thuế', `${t.thue_suat}%: ${fmt(vatTotal)}`) : vlevel && mixed ? item('Thuế', 'nhiều thuế suất (bản cũ)') : null,
      item('Nội dung', el.dien_giai0?.value),
      h('span', { style: 'flex:1' }),
      h('button', { class: 'btn sm no-print', type: 'button', 'aria-expanded': 'false', onclick: () => openHeader(true) }, icon('edit', 14), 'Sửa thông tin chung'),
    ].filter(Boolean));
  }

  // ---- one invoice for the whole goods voucher: typed here once and copied to every line (and, for NM / HD / TL, the one VAT code + amount)
  const pf = {};
  const pField = (f, lbl, type, cls = '') => h('label', { class: `fld ${cls}` }, h('span', { class: 'lbl' }, lbl),
    pf[f] = h('input', { class: 'inp', type, 'aria-label': `${lbl} (hóa đơn chung)`, oninput: e => { for (const l of lines) if ((vlevel || l.ma_thue) && !l.hd_open) l[f] = e.target.value; recalc(); } }));
  const vtSel = !vlevel ? null : h('select', { class: 'inp', 'aria-label': 'Thuế GTGT của phiếu', onchange: e => {
    vt.code = e.target.value; vt.tay = false; vt.tien = ''; mixed = false;
    for (const l of lines) l.ma_thue = vt.code;
    if (lines.some(l => Number(l.gross) > 0)) { for (const l of lines) if (Number(l.gross) > 0) splitGrossV(l, Number(l.gross)); vatFromGross(); }
    if (vt.code) for (const l of lines) fillInvoice(l);
    recalc(); renderRows();
  } });
  const vtVat = !vlevel ? null : h('input', { class: 'inp num', inputmode: 'decimal', autocomplete: 'off', 'data-money': '1', 'aria-label': 'Tiền thuế GTGT của phiếu',
    oninput: e => { reformatMoney(e.target); const raw = e.target.value.trim(); vt.tay = raw !== ''; vt.tien = vt.tay ? parseNum(raw) : ''; recalc(); },
    onblur: () => { if (vt.tay && Math.abs(Number(vt.tien) - vatAuto()) < 0.005) { vt.tay = false; vt.tien = ''; } syncVatBox(); } });
  const vtHelp = !vlevel ? null : h('div', { class: 'hint s6', role: 'status', style: 'align-self:end;padding-bottom:7px' });
  const rateText = t => (t.nhom === 'khong_chiu' ? 'Không chịu thuế' : t.nhom === 'khong_tinh' ? 'Không tính thuế' : `${t.thue_suat}%${Number(t.khau_tru) === 0 ? ' (không khấu trừ)' : ''}`);
  function syncVatBox() {
    if (!vlevel) return;
    const opts = [h('option', { value: '' }, mixed ? '— Phiếu cũ: chọn một mã thuế —' : '— Không có thuế —'),
      ...taxes.filter(t => !vatSide || t.loai_thue === vatSide).map(t => h('option', { value: t.ma_thue, selected: t.ma_thue === vt.code, title: `${t.ma_thue} – ${t.ten_thue}` }, rateText(t)))];
    if (vtSel.options.length !== opts.length || vtSel.value !== vt.code) vtSel.replaceChildren(...opts);
    vtSel.value = vt.code;
    const t = taxMap.get(vt.code);
    const auto = vatAuto();
    const shown = vt.tay ? vt.tien : (isVnd() ? Math.round(auto) : auto);
    if (document.activeElement !== vtVat) vtVat.value = t || mixed ? fmtInput(shown) : '';
    vtVat.disabled = !t;
    vtVat.style.fontStyle = vt.tay ? 'italic' : '';
    vtVat.title = vt.tay ? 'Tiền thuế nhập tay theo hóa đơn. Xóa trống để tính lại theo thuế suất.' : 'Tự tính = tổng tiền hàng × thuế suất, làm tròn một lần. Gõ số trên hóa đơn nếu khác.';
    const diff = Math.abs((Number(vt.tien) || 0) - auto);
    vtHelp.style.color = '';
    vtHelp.style.fontWeight = '';
    if (mixed) { vtHelp.textContent = 'Phiếu này được lưu từ bản cũ với nhiều thuế suất, hoặc có dòng thuế và dòng không thuế. Chọn một mã thuế cho cả phiếu để tiếp tục, hoặc tách thành nhiều phiếu.'; vtHelp.style.color = 'var(--warn)'; }
    else if (!t) vtHelp.textContent = 'Phiếu không có thuế GTGT. Chọn thuế suất nếu hóa đơn có thuế: thuế tính một lần cho cả phiếu.';
    else if (vt.tay && (diff > 100 || (diff > 2 && diff > auto * 0.005))) { vtHelp.textContent = `Tiền thuế nhập tay ${fmt(vt.tien)} lệch ${fmt(diff)} so với tự tính ${fmt(auto)} (${t.thue_suat}% × ${fmt(vatBaseNt())}). Kiểm tra lại với hóa đơn.`; vtHelp.style.color = 'var(--warn)'; vtHelp.style.fontWeight = '600'; }
    else vtHelp.textContent = `Tự tính: ${t.thue_suat}% × ${fmt(vatBaseNt())} = ${fmt(auto)}${vt.tay ? ` · đang dùng số nhập tay ${fmt(vt.tien)}` : ''}. Một hóa đơn có nhiều thuế suất: tách thành nhiều phiếu.`;
  }
  // most receipts and payments carry no invoice: the block then reads as one line until "Nhập hóa đơn" opens it
  let invOpen = false, invHint = null, invBody = null;
  const invFold = vlevel ? h('span', { class: 'inv-fold', hidden: true }, h('span', { class: 'muted' }, 'Không có hóa đơn, không có thuế · '),
    h('button', { type: 'button', class: 'linkish', onclick: () => { invOpen = true; syncInvPanel(); pf.mau_ct0?.focus(); } }, 'Nhập hóa đơn')) : null;
  const invPanel = hasVat ? h('section', { class: 'card pad dense-card', hidden: !vlevel, 'aria-label': 'Hóa đơn GTGT' },
    h('div', { style: 'display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin-bottom:8px' }, h('h2', { style: 'font-size:15px' }, 'Hóa đơn GTGT'), invFold,
      invHint = h('span', { class: 'hint' }, vlevel ? 'Nhập một lần cho cả phiếu: số hóa đơn, người bán và một mã thuế chung.' : 'Nhập một lần cho cả phiếu, áp dụng cho mọi dòng có thuế. Dòng thuộc hóa đơn khác: bấm số thứ tự của dòng.')),
    vlevel
      ? (invBody = h('div', { class: 'vgrid dense' },
        pField('mau_ct0', 'Mẫu số', 'text', 's2'), pField('so_seri0', 'Ký hiệu', 'text', 's2'), pField('so_ct0', 'Số hóa đơn', 'text', 's2'), pField('ngay_ct0', 'Ngày hóa đơn', 'date', 's2'),
        pField('ma_dtgtgt', 'Mã số thuế', 'text', 's2'), h('label', { class: 'fld s2' }, h('span', { class: 'lbl' }, 'Thuế GTGT của phiếu'), vtSel),
        pField('ten_dtgtgt', 'Tên người bán/mua', 'text', 's4'), h('label', { class: 'fld s2' }, h('span', { class: 'lbl' }, 'Tiền thuế'), vtVat), vtHelp))
      : h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px 12px' },
        pField('mau_ct0', 'Mẫu số', 'text'), pField('so_seri0', 'Ký hiệu', 'text'), pField('so_ct0', 'Số hóa đơn', 'text'), pField('ngay_ct0', 'Ngày hóa đơn', 'date'),
        pField('ten_dtgtgt', 'Tên người bán/mua', 'text'), pField('ma_dtgtgt', 'Mã số thuế', 'text'))) : null;
  function syncInvPanel() {
    if (!invPanel) return;
    const r = vlevel ? lines[0] : lines.find(l => l.ma_thue && !l.hd_open);
    invPanel.hidden = !headerOpen || (vlevel ? false : !lines.some(l => l.ma_thue));
    for (const f of INV) if (document.activeElement !== pf[f]) pf[f].value = r?.[f] || '';
    if (vlevel && invBody) {
      const folded = !invOpen && !vt.code && !mixed && !INV.some(f => lines[0]?.[f]);
      invBody.hidden = folded; invFold.hidden = !folded; invHint.hidden = folded;
      invPanel.classList.toggle('inv-folded', folded);
    }
  }

  const focusRow = i => { [...tbody.querySelectorAll(`[data-i="${i}"]`)][0]?.focus(); };
  const addRow = () => { const nl = blankLine(); if (vlevel && lines[0]) { for (const f of INV) nl[f] = lines[0][f] || ''; nl.ma_thue = mixed ? '' : vt.code; } lines.push(nl); cur = { row: lines.length - 1, field: goods && maCt !== 'CP' ? 'ma_vt' : 'tk_no' }; renderRows(); focusRow(lines.length - 1); };
  const delRow = () => { if (lines.length === 1) lines[0] = blankLine(); else lines.splice(cur.row, 1); cur.row = Math.max(0, Math.min(cur.row, lines.length - 1)); errors = {}; renderRows(); };

  const lookupAccount = async () => {
    const side = ['tk_no', 'tk_co'].includes(cur.field) ? cur.field : (cols.some(c => c[0] === 'tk_no') ? 'tk_no' : 'tk_co');
    let pick = null;
    const list = h('div', { style: 'display:flex;flex-direction:column;gap:2px;max-height:50vh;overflow:auto' });
    const search = h('input', { class: 'inp', placeholder: 'Lọc theo mã hoặc tên tài khoản…' });
    const draw = () => { const q = search.value.trim().toLowerCase(); clear(list); for (const a of leaves.filter(x => !q || x.tk.startsWith(q) || x.ten_tk.toLowerCase().includes(q)).slice(0, 80)) list.append(h('button', { class: 'rep', type: 'button', onclick: () => { pick = a.tk; document.querySelector('dialog[open] .dlg-head .btn')?.click(); } }, h('b', { style: 'min-width:60px' }, a.tk), h('span', null, a.ten_tk), a.tk_dt === 'C' ? h('span', { class: 'chip plain code' }, 'Công nợ') : null)); };
    search.addEventListener('input', draw);
    await dialog({ title: `Tra cứu tài khoản (${side === 'tk_no' ? 'Nợ' : 'Có'})`, narrow: true, build: b => { b.append(search, h('div', { style: 'height:8px' }), list); draw(); }, actions: c => [{ label: 'Đóng', run: () => c.close() }] });
    if (pick) { lines[cur.row][side] = pick; renderRows(); }
  };

  // client-side checks mirror the server rules so problems show per line before saving; the server stays authoritative
  // The posting accounts a goods voucher takes from the ITEM (same rules as the server). Returns the missing ones, e.g. ['TK kho'].
  const itemGaps = l => {
    const it = itemMap.get(l.ma_vt);
    if (!goods || maCt === 'CP' || !it) return [];
    const g = [];
    if (['NM', 'PN', 'TP'].includes(maCt) && !l.tk_no && !it.tk_vt) g.push('TK kho');
    if (maCt === 'PX' && !it.tk_vt) g.push('TK kho');
    if (maCt === 'HD' && !l.tk_co && !it.tk_dt) g.push('TK doanh thu');
    if (maCt === 'TL' && !l.tk_no && !it.tk_hbtl) g.push('TK hàng bán trả lại');
    if (['HD', 'TL'].includes(maCt) && !it.tk_gv) g.push('TK giá vốn');
    return g;
  };
  /** Open the item's catalog record so the missing account can be filled in without leaving the voucher. */
  const fixItem = async code => {
    const saved = await editCatalogRecord('vt', itemMap.get(code));
    if (!saved) return false;
    itemMap.set(saved.ma_vt, saved);
    const k = items.findIndex(x => x.ma_vt === saved.ma_vt); if (k >= 0) items[k] = saved;
    return true;
  };
  /** Where the account of one side of a line comes from: typed on the line, the voucher header, or the item's catalog record. */
  const accountSource = (l, field) => {
    if (l[field]) return { kind: 'line' };
    if (goods) {
      if ((field === 'tk_no' && maCt === 'HD') || (field === 'tk_co' && ['NM', 'CP', 'TL'].includes(maCt))) return { kind: 'header' };
      const col = field === 'tk_no' ? { NM: 'tk_vt', PN: 'tk_vt', TP: 'tk_vt', TL: 'tk_hbtl' }[maCt] : { PX: 'tk_vt', HD: 'tk_dt' }[maCt];
      if (col) return { kind: 'item', col, item: l.ma_vt };
    }
    return field === implied ? { kind: 'header' } : { kind: 'line' };
  };
  const ITEM_COL_LABEL = { tk_vt: 'TK kho', tk_dt: 'TK doanh thu', tk_hbtl: 'TK hàng bán trả lại', tk_gv: 'TK giá vốn' };
  const detailAccounts = code => leaves.filter(a => a.tk.startsWith(code) && a.tk !== code).sort((x, y) => x.tk.localeCompare(y.tk));
  /** Put the chosen detail account where the parent one came from, then check the lines again. */
  const useDetailAccount = async (k, p, tk) => {
    if (p.kind === 'line') lines[k][p.field] = tk;
    else if (p.kind === 'header') { el.tk.value = tk; el.tk.dispatchEvent(new Event('input', { bubbles: true })); }
    else {
      const it = itemMap.get(p.item);
      try {
        const saved = await put(`/api/cat/vt/${encodeURIComponent(p.item)}`, { ...it, [p.col]: tk });
        itemMap.set(saved.ma_vt, saved);
        const at = items.findIndex(x => x.ma_vt === saved.ma_vt); if (at >= 0) items[at] = saved;
        invalidate('vt');
        toast(`Đã sửa ${ITEM_COL_LABEL[p.col] || p.col} của vật tư ${p.item} thành ${tk}`);
      } catch (ex) { toast(ex.message, true); return; }
    }
    errors = validate(); renderRows(); showErrors();
  };
  const validate = () => {
    const out = {};
    const headerTk = (el.tk?.value || '').trim();
    lines.forEach((l, i) => {
      const used = Number(l.tien_nt) > 0 || l.tk_no || l.tk_co || l.ma_vt;
      if (!used) return;
      const msgs = []; const fields = [];
      if (goods && maCt !== 'CP') {
        if (!itemMap.has(l.ma_vt)) { msgs.push(`vật tư ${l.ma_vt || '(trống)'} không tồn tại`); fields.push('ma_vt'); }
        if (!(Number(l.so_luong) > 0)) { msgs.push('chưa nhập số lượng'); fields.push('so_luong'); }
      }
      const it0 = itemMap.get(l.ma_vt) || {};
      const itemNo = goods ? ({ NM: it0.tk_vt, PN: it0.tk_vt, TP: it0.tk_vt, TL: it0.tk_hbtl }[maCt] || '') : '';
      const itemCo = goods ? ({ PX: it0.tk_vt, HD: it0.tk_dt }[maCt] || '') : '';
      const no = goods ? (l.tk_no || (maCt === 'HD' ? headerTk : '') || itemNo) : (implied === 'tk_no' ? headerTk : l.tk_no);
      const co = goods ? (l.tk_co || (['NM', 'CP', 'TL'].includes(maCt) ? headerTk : '') || itemCo) : (implied === 'tk_co' ? headerTk : l.tk_co);
      const parentFix = [];
      const obj = l.ma_dt || (el.ma_dt?.value.trim().toUpperCase() ?? '');
      const objCo = l.ma_dt2 || obj;
      const need = !goods || ['CP'].includes(maCt) || (maCt === 'PN' && !co) || (maCt === 'PX' && !no);
      for (const [side, code, field, o] of [['nợ', no, 'tk_no', obj], ['có', co, 'tk_co', objCo]]) {
        if (!code) { if (need && field !== implied) { msgs.push(`thiếu tài khoản ${side}`); fields.push(field); } continue; }
        const a = acct.get(code);
        if (!a) { msgs.push(`tài khoản ${side} ${code} không tồn tại`); fields.push(field); continue; }
        if (parents.has(code)) {
          const src = accountSource(l, field);
          msgs.push(src.kind === 'item' ? `vật tư ${l.ma_vt} khai báo ${ITEM_COL_LABEL[src.col] || src.col} ${code}, là tài khoản có tài khoản con: chọn tài khoản chi tiết` : `TK ${code} có tài khoản con: chọn tài khoản chi tiết`);
          fields.push(src.kind === 'item' ? 'ma_vt' : field);
          parentFix.push({ field, code, ...src });
        }
        else if (a.tk_dt === 'C' && !o) { msgs.push(`TK ${code} theo dõi công nợ: bắt buộc chọn đối tượng`); fields.push(field === 'tk_co' && maCt === 'BT' ? 'ma_dt2' : 'ma_dt'); }
      }
      if (maCt === 'BT' && (!l.ma_dt || !l.ma_dt2)) { msgs.push('phải nhập đối tượng nợ và đối tượng có'); fields.push('ma_dt', 'ma_dt2'); }
      const tax = taxMap.get(l.ma_thue);
      if (tax && vatSide && tax.loai_thue !== vatSide) {
        msgs.push(`mã thuế ${l.ma_thue} là thuế ${tax.loai_thue === 1 ? 'đầu vào' : 'đầu ra'}; chứng từ này dùng thuế ${vatSide === 1 ? 'đầu vào (I08, I10…)' : 'đầu ra (O08, O10…)'}`);
        fields.push('ma_thue');
      }
      if (maCt !== 'PX' && maCt !== 'TP' && !(Number(l.tien_nt) > 0)) { msgs.push('chưa nhập số tiền'); fields.push('tien_nt'); }
      for (const u of unknownCodes(l).filter(x => !(goods && x.field === 'ma_vt'))) { msgs.push(`${MASTER[u.cat].label} ${u.code} không tồn tại`); fields.push(u.field); }
      const gaps = itemGaps(l);
      if (gaps.length) { msgs.unshift(`vật tư ${l.ma_vt} chưa khai báo ${gaps.join(', ')} trong Danh mục vật tư, nên chưa biết hạch toán vào tài khoản nào`); fields.push('ma_vt'); }
      if (msgs.length) out[i] = { message: msgs.join('; '), fields, fixItem: gaps.length ? l.ma_vt : '', parentFix };
    });
    return out;
  };
  /** A server message that starts with "Dòng N:" belongs to a grid line: mark that line so it shows in the grid, jumps and offers the fix. */
  const lineErrorFromServer = message => {
    const m = /^Dòng (\d+):\s*(.*)$/s.exec(String(message));
    if (!m) return false;
    const usedIdx = lines.map((l, i) => i).filter(i => { const l = lines[i]; return Number(l.tien_nt) > 0 || l.tk_no || l.tk_co || l.ma_vt; });
    const i = usedIdx[Number(m[1]) - 1];
    if (i == null) return false;
    const text = m[2];
    const f = /tài khoản kho|giá vốn của|doanh thu của|hàng bán trả lại của|vật tư/.test(text) ? 'ma_vt' : /số lượng/.test(text) ? 'so_luong' : /kho không/.test(text) ? 'ma_kho'
      : /tài khoản nợ|tk nợ/i.test(text) ? 'tk_no' : /tài khoản có|tk có/i.test(text) ? 'tk_co' : /đối tượng/.test(text) ? 'ma_dt' : /số tiền/.test(text) ? 'tien_nt' : cols[0][0];
    const gaps = itemGaps(lines[i]);
    const pm = /tài khoản (nợ|có) "([^"]+)" có tài khoản con/.exec(text);
    const parentFix = pm ? [{ field: pm[1] === 'nợ' ? 'tk_no' : 'tk_co', code: pm[2], ...accountSource(lines[i], pm[1] === 'nợ' ? 'tk_no' : 'tk_co') }] : [];
    errors = { [i]: { message: gaps.length ? `vật tư ${lines[i].ma_vt} chưa khai báo ${gaps.join(', ')} trong Danh mục vật tư` : text, fields: [f], fixItem: gaps.length ? lines[i].ma_vt : '', parentFix } };
    return true;
  };

  const banner = h('div', { role: 'alert', hidden: true });
  const showBanner = (text, cls = 'bad') => { banner.hidden = !text; banner.className = `banner ${cls}`; banner.replaceChildren(icon('warn', 20), h('span', null, text)); };

  // Each problem is a button that jumps to the offending cell; an unknown object code also gets a "create it" button so nobody has to leave the voucher.
  const showErrors = () => {
    const keys = Object.keys(errors);
    if (!keys.length) { showBanner(''); return; }
    const jump = k => { const f = errors[k].fields[0]; const c = tbody.querySelector(`[data-i="${k}"][data-f="${f}"]`); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); } };
    banner.hidden = false; banner.className = 'banner bad';
    banner.replaceChildren(icon('warn', 20), h('div', { style: 'flex:1 1 320px' }, h('div', null, `${keys.length} dòng hạch toán cần sửa trước khi chấp nhận:`),
      h('ul', { style: 'margin:6px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px;font-weight:500' }, keys.map(k => {
        const l = lines[k];
        const missing = unknownCodes(l);
        return h('li', { style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center' },
          h('button', { type: 'button', class: 'linkish', onclick: () => jump(k) }, `Dòng ${Number(k) + 1}: ${errors[k].message}`),
          errors[k].fixItem ? h('button', { type: 'button', class: 'btn sm', onclick: async () => { if (await fixItem(errors[k].fixItem)) { errors = validate(); renderRows(); showErrors(); } } }, `Khai báo tài khoản cho ${errors[k].fixItem}`) : null,
          missing.map(u => h('button', { type: 'button', class: 'btn sm', onclick: async () => { if (await createCode(u.cat, u.code)) { errors = validate(); renderRows(); showErrors(); } } }, icon('plus', 14), `Thêm ${MASTER[u.cat].label} ${u.code}`)),
          (errors[k].parentFix || []).map(p => h('span', { class: 'fix-kids' }, h('span', { class: 'fix-kids-lbl' }, p.kind === 'item' ? `Sửa ${ITEM_COL_LABEL[p.col] || p.col} của ${p.item} thành:` : `Dùng tài khoản chi tiết của ${p.code}:`),
            detailAccounts(p.code).slice(0, 8).map(a => h('button', { type: 'button', class: 'btn sm', title: a.ten_tk, onclick: () => useDetailAccount(Number(k), p, a.tk) }, h('b', null, a.tk), ` ${a.ten_tk}`)))));
      }))));
  };

  // header inputs the server can complain about; required ones get a red * and are checked first
  const headerFields = () => [['ngay_ct', 'Ngày chứng từ', true], ['so_ct', 'Số chứng từ', true], ['tk', headerTkLabel, true], ['ma_dt', 'Mã đối tượng', false], ['ma_nx', 'Loại giao dịch', false], ['ma_kho', 'Kho mặc định', false], ['ty_gia', 'Tỷ giá', false]]
    .filter(([n]) => el[n]).map(([name, label, required]) => ({ name, label, required, el: el[name] }));
  const save = async () => {
    if (headerFields().some(f => f.required && !String(f.el.value ?? '').trim())) openHeader();
    const badHeader = checkRequired(headerFields().filter(f => f.required));
    if (badHeader.length) {
      showBanner(`Nhập đủ thông tin bắt buộc: ${badHeader.map(f => f.label).join(', ')}.`);
      return;
    }
    lines.forEach(syncTaxSide);        // last chance: accounts may have been typed after the rate was picked
    errors = validate();
    const keys = Object.keys(errors);
    if (keys.length) {
      renderRows();
      showErrors();
      banner.scrollIntoView({ block: 'nearest' });
      return;
    }
    const payload = {
      ma_ct: maCt, so_ct: el.so_ct.value.trim(), ngay_ct: el.ngay_ct.value, tk: el.tk?.value.trim() ?? '', ma_dt: el.ma_dt?.value.trim().toUpperCase() ?? '',
      ong_ba: el.ong_ba.value, dia_chi: el.dia_chi.value, ma_nx: el.ma_nx.value, ma_tte: el.ma_tte.value, ty_gia: Number(el.ty_gia.value) || 1,
      ct_di_kem: el.ct_di_kem.value, dien_giai0: el.dien_giai0.value, ma_kho: el.ma_kho?.value || '', nguon: existing?.nguon || '',
      ...(vlevel ? { ma_thue: vt.code, tien_thue: vt.code && vt.tay ? Number(vt.tien) || 0 : '' } : {}),
      lines: lines.filter(l => Number(l.tien_nt) > 0 || l.tk_no || l.tk_co || l.ma_vt).map(({ thue_tay, dt_rieng, hd_open, gross, ...l }) => ({
        ...l, tien_nt: Number(l.tien_nt) || 0, so_luong: Number(l.so_luong) || 0, gia_nt: Number(l.gia_nt) || 0,
        von_tay: maCt === 'PX' && Number(l.tien_nt) > 0 ? 1 : 0,
        // VAT: send only an amount typed from the invoice; otherwise the server recomputes it. The VAT accounts are always
        // re-derived on the server, so a reopened voucher whose amount or accounts changed doesn't keep the old VAT entry.
        tien_nt3: l.ma_thue && thue_tay ? Number(l.tien_nt3) || 0 : '', tk_no3: '', tk_co3: '',
        // a line without an object of its own uses the header's (sent empty so a changed header object reaches it);
        // stock / cost-of-sales accounts always come from the line's item
        ma_dt: dt_rieng ? l.ma_dt : '', tk_vt: '', tk_gv: '',
        // on goods vouchers an account without a column on screen was derived from the item / header: re-derive it
        ...(goods && !baseCols.some(c => c[0] === 'tk_no') ? { tk_no: '' } : {}),
        ...(goods && !baseCols.some(c => c[0] === 'tk_co') ? { tk_co: '' } : {}),
      })),
    };
    if (saving) return;                       // Ctrl+Enter held down / double click must not post the voucher twice
    saving = true; saveBtn.disabled = true; saveBtn.setAttribute('aria-busy', 'true'); saveLbl.textContent = 'Đang lưu… ';
    try {
      const saved = existing ? await put(`/api/vouchers/${id}`, payload) : await post('/api/vouchers', payload);
      dirty = false;
      toast(`Đã lưu ${saved.so_ct}`);
      if (saved.canh_bao?.length) toast(`Cảnh báo: ${saved.canh_bao[0]}${saved.canh_bao.length > 1 ? ` (và ${saved.canh_bao.length - 1} cảnh báo khác)` : ''}`, true);
      await ctx.close();
      location.hash = `#/vouchers/${maCt}`;
    } catch (ex) {
      if (lineErrorFromServer(ex.message)) {                 // a problem on one grid line: show it there, with a jump + fix button
        renderRows(); showErrors(); banner.scrollIntoView({ block: 'nearest' });
        const k = Object.keys(errors)[0];
        tbody.querySelector(`[data-i="${k}"][data-f="${errors[k].fields[0]}"]`)?.scrollIntoView({ block: 'center' });
      } else {
        showBanner(ex.message);
        banner.scrollIntoView({ block: 'nearest' });
        const hit = mentionedFields(ex.message, headerFields());
        if (hit.length) openHeader();
        hit.forEach(f => setFieldError(f.el, ex.message));
        hit[0]?.el.focus();
      }
    } finally {
      saving = false; saveBtn.disabled = false; saveBtn.removeAttribute('aria-busy'); saveLbl.textContent = 'Chấp nhận ';
    }
  };
  let saving = false;
  const saveLbl = document.createTextNode('Chấp nhận ');
  const saveBtn = h('button', { class: 'btn pri no-print', type: 'button', onclick: () => save() }, icon('check', 16), saveLbl, h('span', { class: 'kbd' }, 'Ctrl+Enter'));
  let dirty = false;
  page.addEventListener('input', () => { dirty = true; });
  ctx.dirty = () => dirty;                       // the shell asks before leaving with unsaved input (menu, tab, year, back, refresh)
  const back = async () => {
    if (dirty && !(await confirmBox(`Bỏ ${SHORT[maCt].toLowerCase()} đang nhập? Dữ liệu chưa lưu sẽ mất.`, 'Bỏ phiếu'))) return;
    dirty = false;
    await ctx.close(); location.hash = `#/vouchers/${maCt}`;
  };
  wordsBar(page);
  queueMicrotask(() => {
    headerFields().filter(f => f.required).forEach(f => watchRequired(f.el, f.label));
    // the header account also shows its name next to the label
    const tkLabel = el.tk?.closest('label')?.querySelector('.lbl');
    if (tkLabel) { tkLabel.classList.add('lbl-flex'); tkLabel.append(nameHint(el.tk, acctName, 'cname-inline', createOpts('tk'))); }
  });
  ctx.keys.F2 = addRow;
  ctx.keys.F8 = delRow;
  ctx.keys.F4 = lookupAccount;
  /** The voucher as it is on screen (saved or not), in the shape the A4 forms expect. Accounts are resolved the way the server does it. */
  const vatAccounts = (l, no, co) => {
    const t = taxMap.get(l.ma_thue);
    if (!t || !vatOf(l)) return { tk_no3: '', tk_co3: '' };
    if (maCt === 'TL') return { tk_no3: t.tk_thue || '33311', tk_co3: co };   // sales return reverses output VAT, as on the server
    return t.loai_thue === 1 ? { tk_no3: t.tk_thue || '1331', tk_co3: co } : { tk_no3: no, tk_co3: t.tk_thue || '33311' };
  };
  const printModel = () => {
    const r = rate();
    const headerTk = (el.tk?.value || '').trim() || type.tk_mac_dinh || '';
    const used = lines.filter(l => Number(l.tien_nt) > 0 || l.tk_no || l.tk_co || l.ma_vt);
    const pl = used.map(l => {
      const it = itemMap.get(l.ma_vt) || {};
      const qty = Number(l.so_luong) || 0;
      const base = Math.round((Number(l.tien_nt) || 0) * r);
      let tien = base; let tk_no = l.tk_no; let tk_co = l.tk_co;
      if (goods) {
        if (maCt === 'NM') { tk_no = l.tk_no || it.tk_vt; tk_co = headerTk; }
        else if (maCt === 'CP') { tk_no = l.tk_no || '1562'; tk_co = headerTk; }
        else if (maCt === 'PN') { tk_no = l.tk_no || it.tk_vt; }
        else if (maCt === 'TP') { tk_no = l.tk_no || it.tk_vt; tk_co = l.tk_co || '154'; }
        else if (maCt === 'PX') { tk_co = it.tk_vt; tien = Number(l.von_tay) ? base : Number(l.gia_von) || 0; }
        else if (maCt === 'HD') { tk_no = headerTk; tk_co = l.tk_co || it.tk_dt; }
        else if (maCt === 'TL') { tk_no = l.tk_no || it.tk_hbtl; tk_co = headerTk; }
      } else {
        if (implied === 'tk_no') tk_no = headerTk; else if (implied === 'tk_co') tk_co = headerTk;
      }
      const thue = vatOf(l);
      return { tk_no, tk_co, dien_giai: l.dien_giai, tien, thue, ma_vt: l.ma_vt, ten_vt: l.ten_vt || it.ten_vt || '', dvt: it.dvt || '', so_luong: qty,
        gia: qty ? Math.round(base / qty) : 0, ma_dt: l.ma_dt, ma_dt2: l.ma_dt2, ...vatAccounts(l, tk_no, tk_co) };
    });
    return {
      ma_ct: maCt, so_ct: el.so_ct.value.trim(), ngay_ct: el.ngay_ct.value, ong_ba: el.ong_ba.value.trim(), dia_chi: el.dia_chi.value.trim(),
      ma_dt: el.ma_dt?.value.trim().toUpperCase() ?? '', ten_dt: objMap.get(el.ma_dt?.value.trim().toUpperCase())?.ten_dt || '', dien_giai0: el.dien_giai0.value.trim(),
      ct_di_kem: el.ct_di_kem.value.trim(), tk: headerTk, ma_tte: el.ma_tte.value, ty_gia: r, ma_kho: el.ma_kho?.value || v.ma_kho || '',
      tien: pl.reduce((s, l) => s + l.tien, 0), thue: pl.reduce((s, l) => s + l.thue, 0), lines: pl,
    };
  };

  // ---- Định khoản: every Dr/Cr posting the voucher will write to the ledger, merged by side + account + object,
  // so "Nợ 642 / Nợ 1331 / Có 111" shows up before saving instead of only the single line typed in the grid.
  const dkBody = h('tbody');
  const dkFoot = h('tfoot');
  const dkBox = h('section', { class: 'card', style: 'overflow:hidden' },
    h('div', { class: 'card-head' }, h('h2', null, 'Định khoản'),
      h('span', { class: 'hint' }, 'Các bút toán sẽ ghi sổ khi chấp nhận, gồm bút toán thuế GTGT và giá vốn')),
    h('div', { class: 'scroll-x' }, h('table', { class: 't', style: 'min-width:640px' },
      h('thead', null, h('tr', null, h('th', { style: 'width:60px' }, ''), h('th', { style: 'width:110px' }, 'Tài khoản'), h('th', null, 'Tên tài khoản'), h('th', { style: 'width:150px' }, 'Đối tượng'),
        h('th', { style: 'width:170px' }, 'Ghi chú'), h('th', { class: 'num', style: 'width:160px' }, 'Số tiền'))),
      dkBody, dkFoot)));
  const PENDING = 'chờ tính giá vốn';
  function updateDk() {
    const m = printModel();
    const src = lines.filter(l => Number(l.tien_nt) > 0 || l.tk_no || l.tk_co || l.ma_vt);
    const posts = [];   // { no, co, objNo, objCo, tien, note, pending }
    m.lines.forEach((p, i) => {
      const l = src[i];
      const objNo = (p.ma_dt || m.ma_dt || '').toUpperCase();
      const objCo = (p.ma_dt2 || objNo).toUpperCase();
      const it = itemMap.get(l.ma_vt) || {};
      const pending = (maCt === 'PX' || maCt === 'TP') && !(p.tien > 0);
      if (p.tien > 0 || pending) posts.push({ no: p.tk_no, co: p.tk_co, objNo, objCo, tien: p.tien, note: maCt === 'PX' ? 'Giá vốn xuất kho' : '', pending });
      // the VAT note goes on the tax account's side only (1331 / 33311), not on the cash or debt account it is paid from
      if (p.thue > 0) posts.push({ no: p.tk_no3, co: p.tk_co3, objNo, objCo, tien: p.thue, note: 'Thuế GTGT', manual: vlevel ? vt.tay : !!l.thue_tay, noteSide: /^(133|3331)/.test(p.tk_no3 || '') ? 'Nợ' : 'Có' });
      if (maCt === 'HD' || maCt === 'TL') {
        const gv = Number(l.gia_von) || 0;
        const [no, co] = maCt === 'HD' ? [it.tk_gv, it.tk_vt] : [it.tk_vt, it.tk_gv];
        posts.push({ no, co, objNo: '', objCo: '', tien: gv, note: 'Giá vốn', pending: !(gv > 0) });
      }
    });
    const merged = new Map();
    const add = (side, tk, obj, p) => {
      const key = `${side}|${tk || '?'}|${obj}`;
      const e = merged.get(key) || { side, tk: tk || '', obj, tien: 0, notes: new Set(), pending: false, manual: false };
      e.tien += p.pending ? 0 : p.tien;
      if (p.note && (!p.noteSide || p.noteSide === side)) { e.notes.add(p.note); if (p.manual) e.manual = true; }
      if (p.pending) e.pending = true;
      merged.set(key, e);
    };
    for (const p of posts) { add('Nợ', p.no, acct.get(p.no)?.tk_dt === 'C' ? p.objNo : '', p); add('Có', p.co, acct.get(p.co)?.tk_dt === 'C' ? p.objCo : '', p); }
    const rows = [...merged.values()].sort((a, b) => (a.side === b.side ? 0 : a.side === 'Nợ' ? -1 : 1));
    clear(dkBody); clear(dkFoot);
    if (!rows.length) { dkBody.append(h('tr', null, h('td', { colspan: 6, class: 'muted', style: 'padding:14px 16px' }, 'Nhập dòng hạch toán để xem định khoản.'))); return; }
    dkBody.append(...rows.map(e => h('tr', null,
      h('td', { style: `font-weight:600;${e.side === 'Có' ? 'padding-left:28px' : ''}` }, e.side),
      h('td', { style: 'font-weight:600' }, e.tk || h('span', { style: 'color:var(--bad)' }, 'Chưa có')),
      h('td', { style: 'color:var(--ink2)' }, acct.get(e.tk)?.ten_tk || ''),
      h('td', null, e.obj ? `${e.obj}${objMap.get(e.obj) ? ` · ${objMap.get(e.obj).ten_dt}` : ''}` : ''),
      h('td', { class: 'hint' }, [...e.notes].join(', ') + (e.manual ? ' (có số nhập tay)' : '')),
      h('td', { class: 'num', style: 'font-variant-numeric:tabular-nums' }, e.pending && !e.tien ? h('span', { class: 'hint' }, PENDING) : fmt(e.tien)))));
    const tong = side => rows.filter(e => e.side === side).reduce((s, e) => s + e.tien, 0);
    const no = tong('Nợ'); const co = tong('Có');
    dkFoot.append(h('tr', null, h('td', { colspan: 5, style: 'font-weight:600' }, `Tổng phát sinh Nợ ${fmt(no)} · Có ${fmt(co)}`),
      h('td', { class: 'num state', style: `font-weight:600;color:${Math.abs(no - co) < 0.5 ? 'var(--ok)' : 'var(--bad)'}` }, Math.abs(no - co) < 0.5 ? 'Cân đối' : `Lệch ${fmt(no - co)}`)));
  }

  const printIt = () => printVoucher(printModel()).catch(ex => toast(ex.message, true));
  ctx.keys.F7 = printIt;
  const copyIt = () => { if (!isNew) ctx.nav(`#/voucher/${maCt}/new?copy=${id}`); };
  ctx.keys.F9 = copyIt;
  ctx.keys['Ctrl+Enter'] = save;
  ctx.keys.Escape = back;

  // the grid's header and width follow the current column set (it changes with "Nhập tiền có thuế")
  const gridHead = h('thead');
  const gridTable = h('table', { class: 't grid' }, gridHead, tbody, gridFoot);
  const drawHead = () => {
    gridTable.style.cssText = `table-layout:fixed;min-width:${60 + cols.reduce((s, [k]) => s + (COL_W[k] || FLEX_MIN[k] || 160), 0)}px`;
    gridHead.replaceChildren(h('tr', null, h('th', { style: 'width:60px' }, '#'), cols.map(([key, label]) => h('th', { class: ['tien_nt', 'tong_nt', 'so_luong', 'gia_nt', 'tien_thue'].includes(key) ? 'num' : '', style: `white-space:normal;${COL_W[key] ? `width:${COL_W[key]}px` : ''}` }, label))));
  };
  drawHead();
  function setGiaCoThue(on) {
    giaCoThue = !!on;
    try { localStorage.setItem(PREF, giaCoThue ? '1' : '0'); } catch { /* storage unavailable */ }
    cols = colsNow();
    drawHead();
    renderRows();
  }

  const headerTkLabel = HEADER_TK[maCt] || (type.chieu === 'T' ? 'TK nợ (tiền)' : 'TK có (tiền)');
  page.classList.add('page-voucher');
  page.append(
    h('datalist', { id: 'dl-tk' }, leaves.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('datalist', { id: 'dl-dt' }, objects.map(o => h('option', { value: o.ma_dt }, o.ten_dt))),
    h('datalist', { id: 'dl-km' }, kms.map(o => h('option', { value: o.ma_km }, o.ten_km))),
    h('datalist', { id: 'dl-hd' }, hds.map(o => h('option', { value: o.ma_hd }, o.ten_hd))),
    h('datalist', { id: 'dl-sp' }, sps.map(o => h('option', { value: o.ma_sp }, o.ten_sp))),
    h('datalist', { id: 'dl-vt' }, items.map(o => h('option', { value: o.ma_vt }, o.ten_vt))),
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' },
        h('div', { class: 'crumb' }, `${GROUP[maCt]} › ${NAMES[maCt]}`),
        h('div', { class: 'title-row' }, h('h1', { style: 'font-size:28px' }, isNew ? `${SHORT[maCt]} mới` : `${SHORT[maCt]} ${v.so_ct}`),
          isNew ? h('span', { class: 'chip warn' }, icon('clock', 13, 2.4), 'Chưa lưu') : h('span', { class: 'chip ok' }, icon('check', 13, 2.4), 'Đã ghi sổ'))),
      h('button', { class: 'btn no-print', type: 'button', onclick: back }, 'Hủy bỏ ', h('span', { class: 'kbd' }, 'Esc')),
      isNew ? null : h('button', { class: 'btn no-print', type: 'button', onclick: copyIt, title: 'Tạo phiếu mới giống phiếu này (chưa lưu)' }, icon('copy', 16), 'Sao chép ', h('span', { class: 'kbd' }, 'F9')),
      h('button', { class: 'btn no-print', type: 'button', onclick: printIt }, icon('print', 16), 'In phiếu ', h('span', { class: 'kbd' }, 'F7')),
      saveBtn),
    copied ? h('div', { class: 'banner', role: 'status' }, icon('copy', 18), h('span', null, `Sao chép từ ${copyFrom.ma_ct} ${copyFrom.so_ct} (${copyFrom.ngay_ct.split('-').reverse().join('/')}). Phiếu mới chưa lưu: số hóa đơn và ngày hóa đơn đã để trống, tiền thuế tính lại theo thuế suất. Sửa rồi bấm Chấp nhận.${copyFrom.nguon ? ' Phiếu gốc là chứng từ tự động; bản sao là phiếu nhập tay.' : ''}`)) : null,
    autoVoucher ? h('div', { class: 'banner warn' }, icon('bolt', 18), h('span', null, `Chứng từ tự động (${v.nguon}). Chạy lại chức năng tạo ra nó sẽ thay thế nội dung bạn sửa ở đây.`)) : null,
    autoFixed.length ? h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 18), h('span', null,
      `Đã tự sửa mã thuế ${autoFixed.map(([i, old, now]) => `dòng ${i + 1}: ${old} → ${now}`).join('; ')} (${vatSide === 1 ? 'chứng từ chi tiền, mua hàng dùng thuế đầu vào, Nợ 1331' : vatSide === 2 ? 'chứng từ thu tiền, bán hàng dùng thuế đầu ra, Có 33311' : 'theo tài khoản hạch toán'}). Bấm Chấp nhận để lưu lại.`)) : null,
    banner,
    headerSummary,
    (headerCard = h('section', { class: 'card pad dense-card', hidden: !headerOpen },
      h('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:8px' }, h('h2', { style: 'font-size:15px;flex:1' }, 'Thông tin chung'),
        existing ? h('button', { class: 'btn sm no-print', type: 'button', 'aria-expanded': 'true', onclick: closeHeader }, 'Thu gọn') : null),
      // six equal columns on a wide screen (two rows), four below 1500px, two on a narrow one: every edge still lines up
      h('div', { class: 'vgrid dense' },
        fld('Ngày chứng từ', inp('ngay_ct', { type: 'date', required: true }), 's2', true),
        fld('Số chứng từ', inp('so_ct', { maxlength: 10, style: 'font-weight:600' }), 's2', true),
        type.chieu === 'K' ? null : fld(headerTkLabel, inp('tk', { list: 'dl-tk', style: 'font-weight:600', oninput: () => renderRows() }), 's2', true),
        maCt === 'BT' || maCt === 'TD' ? null : fld(maCt === 'NM' || maCt === 'CP' ? 'Mã nhà cung cấp' : 'Mã đối tượng', inp('ma_dt', { list: 'dl-dt', style: 'font-weight:600', onkeydown: e => { if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); if (!objMap.has(el.ma_dt.value.trim().toUpperCase())) addObj.click(); } }, onchange: onObjectChosen }), 's2'),
        maCt === 'BT' || maCt === 'TD' ? null : fld('Tên đối tượng', h('div', { style: 'display:flex;gap:8px' }, objName, addObj), type.chieu === 'K' ? 's6' : 's4'),
        fld('Tiền tệ', (el.ma_tte = h('select', { class: 'inp', onchange: () => { el.ty_gia.value = currencies.find(c => c.ma_tte === el.ma_tte.value)?.ty_gia || 1; recalc(); } },
          currencies.map(c => h('option', { value: c.ma_tte, selected: c.ma_tte === v.ma_tte }, c.ma_tte)))), 's2'),
        fld('Tỷ giá', inp('ty_gia', { type: 'number', step: 'any', min: '0', class: 'inp num', oninput: recalc }), 's2'),
        fld('Loại giao dịch', (el.ma_nx = h('select', { class: 'inp' }, h('option', { value: '' }, '—'), nxs.map(n => h('option', { value: n.ma_nx, selected: n.ma_nx === v.ma_nx }, `${n.ma_nx} – ${n.ten_nx}`)))), 's2'),
        goods && maCt !== 'CP' ? fld('Kho mặc định', withAddOption(el.ma_kho = h('select', { class: 'inp' }, khos.map(k => h('option', { value: k.ma_kho, selected: k.ma_kho === v.ma_kho }, `${k.ma_kho} – ${k.ten_kho}`))), 'kho', { render: k => `${k.ma_kho} – ${k.ten_kho}`, onCreated: k => khos.push(k) }), 's2') : null,
        fld('Nội dung', inp('dien_giai0', { maxlength: 200 }), goods && maCt !== 'CP' ? 's4' : 's6'),
        // payee / address / attached documents are filled from the object and rarely edited: one collapsed line instead of a whole row
        h('details', { class: 's12', open: !!(v.ong_ba || v.dia_chi || v.ct_di_kem) && !isNew }, h('summary', { style: 'cursor:pointer;font-size:13px;font-weight:500;color:var(--ink2)' }, 'Người nhận, địa chỉ, chứng từ đi kèm'),
          h('div', { class: 'vgrid dense', style: 'margin-top:8px' },
            fld(type.chieu === 'T' ? 'Người nộp / người mua' : type.chieu === 'C' ? 'Người nhận / người bán' : 'Ông/bà', inp('ong_ba', { maxlength: 48 }), 's4'),
            fld('Địa chỉ', inp('dia_chi', { maxlength: 120 }), 's6'),
            fld('Chứng từ đi kèm', inp('ct_di_kem', { maxlength: 24 }), 's2')))))),
    invPanel,
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { class: 'card-head' }, h('h2', null, goods ? 'Hàng hóa' : 'Hạch toán'),
        h('button', { class: 'btn sm no-print', type: 'button', onclick: addRow }, 'Thêm dòng ', h('span', { class: 'kbd' }, 'F2')),
        h('button', { class: 'btn sm no-print', type: 'button', onclick: delRow }, 'Xóa dòng ', h('span', { class: 'kbd' }, 'F8')),
        h('button', { class: 'btn sm no-print', type: 'button', onclick: lookupAccount }, 'Tra cứu tài khoản ', h('span', { class: 'kbd' }, 'F4')),
        grossCapable ? h('label', { class: 'chk no-print', title: 'Hiện cột Tổng thanh toán: gõ tổng tiền trên hóa đơn, phần mềm tự tách tiền hàng và tiền thuế' },
          h('input', { type: 'checkbox', checked: giaCoThue, onchange: e => setGiaCoThue(e.target.checked) }), 'Nhập tiền có thuế') : null),
      // Fixed layout: code columns are wide enough for the code plus its name underneath, money columns for 12-digit amounts;
      // the free-text column (item name / description) takes whatever is left.
      // the grid scrolls inside the card (header stays put) so 100 lines don't push totals, Định khoản and the buttons off-screen
      h('div', { class: 'scroll-x grid-wrap', tabindex: '-1' }, gridTable),
      totals),
    dkBox);
  onObject();
  renderRows();
  if (!headerOpen) drawHeaderSummary();
}
