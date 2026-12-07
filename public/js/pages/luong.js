import { h, clear, fmt, toast, moneyProps, wordsBar, trackDirty, confirmBox } from '../ui.js';
import { icon } from '../icons.js';
import { get, put, post, qs } from '../api.js';

export async function luongPage(page, ctx) {
  const nam = ctx.state.year;
  const dirty = trackDirty(page, ctx);          // unsaved chấm công: the shell asks before leaving
  const now = new Date();
  let thang = Number(ctx.params.thang) || (now.getFullYear() === nam ? Math.max(1, now.getMonth()) : 12);
  const congBody = h('tbody');
  const result = h('div', { style: 'display:flex;flex-direction:column;gap:16px' });
  let congRows = [];

  const loadCong = async () => {
    congRows = await get(`/api/cong?${qs({ nam, thang })}`);
    clear(congBody);
    if (!congRows.length) congBody.append(h('tr', null, h('td', { colspan: 6, class: 'empty' }, h('a', { href: '#/cat-nv', style: 'color:var(--pen-text);font-weight:600' }, 'Chưa có nhân viên. Thêm nhân viên'))));
    for (const r of congRows) {
      const COLS = { ngay_cong: 'Ngày công', gio_ot: 'Giờ làm thêm', thuong: 'Thưởng', khau_tru: 'Khấu trừ khác' };
      const num = (k, step = 'any') => h('input', { class: 'cin num', ...moneyProps(r[k], v => { r[k] = v; }, { words: k === 'thuong' || k === 'khau_tru' }), 'aria-label': `${COLS[k] || k} của ${r.ten_nv || r.ma_nv}` });
      congBody.append(h('tr', null, h('td', { style: 'font-weight:600' }, r.ma_nv), h('td', null, r.ten_nv),
        h('td', null, num('ngay_cong')), h('td', null, num('gio_ot')), h('td', null, num('thuong', '1')), h('td', null, num('khau_tru', '1'))));
    }
  };
  const saveCong = async () => {
    try { await put('/api/cong', { nam, thang, rows: congRows.map(r => ({ ...r, ngay_cong: Number(r.ngay_cong), gio_ot: Number(r.gio_ot), thuong: Number(r.thuong), khau_tru: Number(r.khau_tru) })) }); dirty.clear(); toast('Đã lưu chấm công'); } catch (ex) { toast(ex.message, true); throw ex; }
  };

  const showPayroll = (data, ct) => {
    result.replaceChildren(
      ct ? h('div', { class: 'banner ok' }, icon('check', 18), h('span', null, `Đã hạch toán lương tháng ${thang}/${nam}`), h('a', { class: 'btn sm', href: `#/voucher/TD/${ct.id}` }, `Xem ${ct.so_ct}`)) : null,
      h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x' }, h('table', { class: 't', style: 'min-width:1100px' },
        h('thead', null, h('tr', null, h('th', null, 'Mã NV'), h('th', null, 'Họ tên'), ...['Lương theo công', 'Phụ cấp', 'Làm thêm', 'Thưởng', 'Tổng thu nhập', 'BHXH', 'BHYT', 'BHTN', 'Giảm trừ', 'TN tính thuế', 'Thuế TNCN', 'Khấu trừ khác', 'Thực lĩnh'].map(t => h('th', { class: 'num' }, t)))),
        h('tbody', null, data.rows.length ? data.rows.map(r => h('tr', null, h('td', { style: 'font-weight:600' }, r.ma_nv), h('td', null, r.ten_nv),
          ...['luong_cb', 'phu_cap', 'tien_ot', 'thuong', 'tong_thu_nhap', 'bhxh', 'bhyt', 'bhtn', 'giam_tru', 'thu_nhap_tinh_thue', 'thue_tncn', 'khau_tru_khac', 'thuc_linh'].map(k => h('td', { class: 'num', style: k === 'thuc_linh' ? 'font-weight:600' : '' }, fmt(r[k]))))) : h('tr', null, h('td', { colspan: 15, class: 'empty' }, 'Chưa tính lương tháng này'))),
        data.rows.length ? h('tfoot', null, h('tr', null, h('td', { colspan: 2 }, 'Tổng cộng'), h('td'), h('td'), h('td'), h('td'), h('td', { class: 'num' }, fmt(data.tong.tong_thu_nhap)), h('td', { class: 'num' }, fmt(data.tong.bhxh)), h('td', { class: 'num' }, fmt(data.tong.bhyt)),
          h('td', { class: 'num' }, fmt(data.tong.bhtn)), h('td'), h('td'), h('td', { class: 'num' }, fmt(data.tong.thue_tncn)), h('td', { class: 'num' }, fmt(data.tong.khau_tru_khac)), h('td', { class: 'num' }, fmt(data.tong.thuc_linh)))) : null))),
      data.rows.length ? h('div', { class: 'hint' }, `Doanh nghiệp đóng thêm: BHXH ${fmt(data.tong.dn_bhxh)} · BHYT ${fmt(data.tong.dn_bhyt)} · BHTN ${fmt(data.tong.dn_bhtn)} · KPCĐ ${fmt(data.tong.dn_kpcd)}` ) : null);
  };
  const compute = async hachToan => {
    try {
      await saveCong();
      const r = await post('/api/luong/tinh', { nam, thang, hach_toan: hachToan });
      showPayroll(r, r.ct);
      toast(hachToan ? 'Đã tính lương và hạch toán' : 'Đã tính lương');
    } catch (ex) { result.replaceChildren(h('div', { class: 'banner bad' }, icon('warn', 18), h('span', null, ex.message))); }
  };

  const monthSel = h('select', { class: 'inp', style: 'width:120px', 'aria-label': 'Tháng', 'data-nodirty': '1', onchange: async e => {
    if (ctx.dirty() && !(await confirmBox('Bảng chấm công tháng này đã sửa nhưng chưa lưu. Đổi tháng sẽ mất các thay đổi đó.', 'Đổi tháng'))) { e.target.value = String(thang); return; }
    dirty.clear(); thang = Number(e.target.value); result.replaceChildren(); await loadCong(); await loadResult(); } },
    Array.from({ length: 12 }, (_, i) => i + 1).map(m => h('option', { value: m, selected: m === thang }, `Tháng ${m}`)));
  const loadResult = async () => { const d = await get(`/api/luong?${qs({ nam, thang })}`); if (d.rows.length) showPayroll(d, null); };

  wordsBar(page);
  page.append(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Nhân sự - Lương'), h('h1', null, 'Chấm công và bảng lương'),
      h('div', { class: 'hint' }, 'Tỷ lệ bảo hiểm, giảm trừ gia cảnh và biểu thuế TNCN lấy từ Hệ thống › Tham số. Hãy kiểm tra các tham số theo quy định hiện hành trước khi tính lương.')),
      monthSel, h('a', { class: 'btn', href: '#/cat-nv' }, 'Nhân viên'),
      h('button', { class: 'btn', type: 'button', onclick: () => compute(false) }, 'Tính lương'),
      h('button', { class: 'btn pri', type: 'button', onclick: () => compute(true) }, icon('check', 16), 'Tính và hạch toán')),
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { class: 'card-head' }, h('h2', null, 'Bảng chấm công'), h('button', { class: 'btn sm', type: 'button', onclick: () => saveCong().catch(() => {}) }, icon('save', 14), 'Lưu chấm công')),
      h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Mã NV'), h('th', null, 'Họ tên'), h('th', { class: 'num' }, 'Ngày công'), h('th', { class: 'num' }, 'Giờ làm thêm'), h('th', { class: 'num' }, 'Thưởng'), h('th', { class: 'num' }, 'Khấu trừ khác'))), congBody))),
    result);
  await loadCong();
  await loadResult();
}
