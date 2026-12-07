import { h, clear, fmt, fmtDate, toast, downloadText, downloadBlob, dialog, moneyProps, trackDirty } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, qs } from '../api.js';
import { printPage, printHead } from '../print.js';

// [code, label, kind]  kind: calc | in (manual input) | head (section heading)
const ROWS = [
  ['', 'A. Không phát sinh hoạt động mua, bán trong kỳ', 'head'],
  ['ct21', '[21] Không phát sinh hóa đơn đầu ra, đầu vào trong kỳ', 'flag'],
  ['', 'B. Thuế GTGT còn được khấu trừ kỳ trước chuyển sang', 'head'],
  ['ct22', '[22] Thuế GTGT còn được khấu trừ kỳ trước chuyển sang', 'in22'],
  ['', 'C. Kê khai thuế GTGT phải nộp Ngân sách nhà nước', 'head'],
  ['', 'I. Hàng hóa, dịch vụ (HHDV) mua vào trong kỳ', 'sub'],
  // every row carries its box number, as on HTKK: the cards above, the warnings and [36] refer to [25] and [35]
  ['ct23', '1. [23] Giá trị HHDV mua vào', 'calc'],
  ['ct24', '    [24] Thuế GTGT của HHDV mua vào', 'calc'],
  ['ct25', '2. [25] Tổng số thuế GTGT được khấu trừ kỳ này', 'calc'],
  ['', 'II. Hàng hóa, dịch vụ bán ra trong kỳ', 'sub'],
  ['ct26', '1. [26] HHDV bán ra không chịu thuế GTGT', 'calc'],
  ['ct27', '2. [27] HHDV bán ra chịu thuế GTGT: doanh thu', 'calc'],
  ['ct28', '    [28] HHDV bán ra chịu thuế GTGT: thuế GTGT', 'calc'],
  ['ct29', '    a. [29] Thuế suất 0%: doanh thu', 'calc'],
  ['ct30', '    b. [30] Thuế suất 5%: doanh thu', 'calc'],
  ['ct31', '       [31] Thuế suất 5%: thuế GTGT', 'calc'],
  ['ct32', '    c. [32] Thuế suất 10% (và thuế suất khác): doanh thu', 'calc'],
  ['ct33', '       [33] Thuế suất 10% (và thuế suất khác): thuế GTGT', 'calc'],
  ['ct32a', '    d. [32a] HHDV bán ra không tính thuế', 'calc'],
  ['ct34', '3. [34] Tổng doanh thu HHDV bán ra', 'calc'],
  ['ct35', '    [35] Tổng thuế GTGT của HHDV bán ra', 'calc'],
  ['', 'III. Thuế GTGT phát sinh trong kỳ', 'sub'],
  ['ct36', '[36] Thuế GTGT phát sinh trong kỳ ([35] − [25])', 'calc'],
  ['', 'IV. Điều chỉnh tăng, giảm thuế GTGT còn được khấu trừ của các kỳ trước', 'sub'],
  ['ct37', '[37] Điều chỉnh giảm', 'in'],
  ['ct38', '[38] Điều chỉnh tăng', 'in'],
  ['ct39', '[39] Thuế GTGT đã nộp ở địa phương khác của hoạt động kinh doanh xây dựng, lắp đặt, bán hàng, bất động sản ngoại tỉnh', 'in'],
  ['', 'V. Xác định nghĩa vụ thuế GTGT phải nộp trong kỳ', 'sub'],
  ['ct40a', '[40a] Thuế GTGT phải nộp của hoạt động sản xuất kinh doanh trong kỳ', 'calc'],
  ['ct40b', '[40b] Thuế GTGT mua vào của dự án đầu tư được bù trừ với thuế GTGT còn phải nộp của hoạt động SXKD cùng kỳ', 'in'],
  ['ct40', '[40] Thuế GTGT còn phải nộp trong kỳ ([40a] − [40b])', 'total'],
  ['ct41', '[41] Thuế GTGT chưa được khấu trừ hết kỳ này', 'calc'],
  ['ct42', '[42] Tổng số thuế GTGT đề nghị hoàn', 'in'],
  ['ct43', '[43] Thuế GTGT còn được khấu trừ chuyển kỳ sau ([41] − [42])', 'total'],
];

const STATUS = { chua_luu: ['plain', 'Chưa lưu'], nhap: ['warn', 'Bản nháp'], da_ke_khai: ['ok', 'Đã kê khai'] };

export async function toKhaiPage(page, ctx) {
  const nam = Number(ctx.params.nam) || ctx.state.year;
  const now = new Date();
  const kieu = ctx.params.kieu === 'Q' ? 'Q' : 'M';
  const defKy = kieu === 'M' ? (now.getFullYear() === nam ? (now.getMonth() === 0 ? 1 : now.getMonth()) : 12) : (now.getFullYear() === nam ? Math.max(1, Math.ceil(now.getMonth() / 3)) : 4);
  const ky = Number(ctx.params.ky) || defKy;
  const data = await get(`/api/to-khai/gtgt?${qs({ kieu, nam, ky })}`);
  ctx.setTitle(`Tờ khai GTGT ${data.ky_label}`);
  const dirty = trackDirty(page, ctx);          // typed chỉ tiêu are only kept by Lưu: the shell asks before leaving
  const c = data.chi_tieu;
  const nhap = { ...data.nhap };
  const [stCls, stText] = STATUS[data.trang_thai] || STATUS.chua_luu;
  let tab = 'tk';
  const body = h('div', { role: 'tabpanel' });

  const reload = (patch = {}) => ctx.nav(`#/tokhai?${qs({ kieu, nam, ky, ...patch })}`);
  const collect = () => ({ ct21: !!nhap.ct21, ct22: nhap.ct22 ?? '', ct37: nhap.ct37 || 0, ct38: nhap.ct38 || 0, ct39: nhap.ct39 || 0, ct40b: nhap.ct40b || 0, ct42: nhap.ct42 || 0 });
  const save = async (trangThai = 'nhap') => {
    try {
      const r = await post('/api/to-khai/gtgt', { kieu, nam, ky, nhap: collect(), trang_thai: trangThai });
      dirty.clear();
      toast(trangThai === 'da_ke_khai' ? 'Đã đánh dấu đã kê khai' : 'Đã lưu tờ khai');
      reload();
      return r;
    } catch (ex) { toast(ex.message, true); return null; }
  };
  const exportXml = async () => {
    const f = {};
    const ok = await dialog({
      title: 'Xuất XML cho HTKK', narrow: true,
      build: b => b.append(h('div', { style: 'display:grid;gap:12px' },
        h('div', { class: 'banner warn' }, icon('warn', 18), h('span', null, 'Cấu trúc XML được dựng theo định dạng xuất của HTKK nhưng chưa được kiểm chứng bằng phần mềm HTKK thật. Hãy mở file trong HTKK (Hỗ trợ › Nhập) và đối chiếu số liệu trước khi nộp.')),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Người ký'), (f.ky = h('input', { class: 'inp', placeholder: 'Họ tên người đại diện' }))),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Mã cơ quan thuế nơi nộp'), (f.ma = h('input', { class: 'inp' }))),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tên cơ quan thuế'), (f.ten = h('input', { class: 'inp' }))))),
      actions: d => [{ label: 'Hủy', run: () => d.close(false) }, { label: 'Tải file XML', kind: 'primary', run: () => d.close({ nguoi_ky: f.ky.value, ma_cqt: f.ma.value, ten_cqt: f.ten.value }) }],
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/to-khai/gtgt/xml?${qs({ kieu, nam, ky, ...ok })}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadText(`01GTGT-${data.ky_code}.xml`, await res.text(), 'application/xml');
      toast('Đã xuất file XML');
    } catch (ex) { toast(ex.message, true); }
  };

  const valueCell = ([code, , kind]) => {
    if (kind === 'flag') {
      // the Có / Không beside the box follows the box, not the figure the page was drawn with
      const said = h('span', { 'aria-hidden': 'true' }, c.ct21 ? 'Có' : 'Không');
      return h('label', { class: 'chk', style: 'justify-content:flex-end' },
        h('input', { type: 'checkbox', checked: !!c.ct21, 'aria-label': 'Chỉ tiêu 21: không phát sinh hóa đơn đầu ra, đầu vào trong kỳ',
          onchange: e => { nhap.ct21 = e.target.checked; said.textContent = e.target.checked ? 'Có' : 'Không'; } }), said);
    }
    if (kind === 'in22') return h('div', { style: 'display:flex;gap:8px;align-items:center;justify-content:flex-end' },
      h('span', { class: 'hint' }, { to_khai_truoc: 'từ tờ khai kỳ trước', tinh_ky_truoc: 'tính từ kỳ trước', so_du_dau_ky: 'từ số dư đầu kỳ TK 133', nhap_tay: 'nhập tay' }[data.ct22_nguon] || ''),
      h('input', { class: 'cin num', style: 'width:150px', ...moneyProps(nhap.ct22 !== '' && nhap.ct22 !== undefined ? nhap.ct22 : c.ct22, v => { nhap.ct22 = v; }), 'aria-label': 'Chỉ tiêu 22' }));
    if (kind === 'in') return h('input', { class: 'cin num', style: 'width:150px', ...moneyProps(nhap[code] || 0, v => { nhap[code] = Number(v) || 0; }), 'aria-label': `Chỉ tiêu ${code.replace(/^ct/, '')}` });
    return h('span', { style: `font-variant-numeric:tabular-nums;${kind === 'total' ? 'font-weight:600' : ''}` }, fmt(c[code]));
  };

  const recalcBtn = h('button', { class: 'btn sm', type: 'button', onclick: async () => {
    try { await post('/api/to-khai/gtgt', { kieu, nam, ky, nhap: collect(), trang_thai: data.trang_thai === 'da_ke_khai' ? 'da_ke_khai' : 'nhap' }); } catch (ex) { toast(ex.message, true); return; }
    dirty.clear();
    reload();
  } }, 'Lưu và tính lại');
  const mainTable = () => h('section', { class: 'card', style: 'overflow:hidden' },
    // said before the 34 rows, not after: typed figures only count once saved
    h('div', { class: 'no-print', style: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line)' },
      h('span', { class: 'hint', style: 'flex:1 1 320px' }, 'Các ô nhập tay ([22], [37], [38], [39], [40b], [42]) chỉ có hiệu lực sau khi bấm "Lưu và tính lại".'), recalcBtn),
    h('table', { class: 't' },
    h('thead', null, h('tr', null, h('th', null, 'Chỉ tiêu'), h('th', { class: 'num', style: 'width:340px' }, 'Giá trị (đồng)'))),
    h('tbody', null, ROWS.map(r => {
      const [, label, kind] = r;
      if (kind === 'head' || kind === 'sub') return h('tr', { class: 'grp' }, h('td', { colspan: 2, style: kind === 'sub' ? 'padding-left:24px;font-weight:600;background:transparent' : '' }, label));
      return h('tr', null, h('td', { style: `white-space:pre-wrap;${kind === 'total' ? 'font-weight:600' : ''}` }, label), h('td', { class: 'num' }, valueCell(r)));
    }))));

  const appendix = (groups, who) => h('div', { style: 'display:flex;flex-direction:column;gap:16px' }, groups.map(g => h('section', { class: 'card', style: 'overflow:hidden' },
    h('div', { class: 'card-head' }, h('h2', { style: 'font-size:15px' }, `${g.stt}. ${g.ten}`), h('span', { class: 'hint' }, `${g.rows.length} dòng · giá trị ${fmt(g.gia_tri)} · thuế ${fmt(g.thue)}`)),
    g.rows.length ? h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't', style: 'min-width:900px' },
      h('thead', null, h('tr', null, ['STT', 'Ký hiệu HĐ', 'Số HĐ', 'Ngày', who, 'MST', 'Mặt hàng'].map(t => h('th', null, t)), h('th', { class: 'num' }, 'Giá trị chưa thuế'), h('th', { class: 'num' }, 'Thuế'))),
      h('tbody', null, g.rows.map((r, i) => h('tr', null, h('td', { class: 'muted' }, i + 1), h('td', null, r.ky_hieu), h('td', null, r.so_hd || '—'), h('td', { style: 'white-space:nowrap' }, fmtDate(r.ngay_hd)), h('td', null, r.ben_kia),
        h('td', { style: r.mst ? '' : 'color:var(--bad)' }, r.mst || 'Thiếu'), h('td', null, r.mat_hang), h('td', { class: 'num' }, fmt(r.gia_tri)), h('td', { class: 'num' }, fmt(r.tien_thue))))))) : h('div', { class: 'empty', style: 'padding:16px' }, 'Không có dòng nào'))));

  // VAT reduction appendix (Mẫu số 01 – Phụ lục giảm thuế GTGT): one row per invoice line, or grouped by goods/service name
  let gop = false;
  const exportGiamThue = async () => {
    try {
      const res = await fetch(`/api/to-khai/gtgt/giam-thue/xlsx?${qs({ kieu, nam, ky, gop: gop ? 1 : 0 })}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadBlob(`PL-giam-thue-GTGT-${data.ky_code}.xlsx`, await res.blob());
      toast('Đã xuất phụ lục giảm thuế GTGT');
    } catch (ex) { toast(ex.message, true); }
  };
  const giamThue = () => {
    const pl = data.phu_luc_giam_thue;
    const list = gop ? pl.theo_mat_hang : pl.chi_tiet;
    const pct = v => `${v}%`;
    const head = gop
      ? ['STT', 'Tên hàng hóa, dịch vụ', 'Số dòng HĐ']
      : ['STT', 'Ký hiệu HĐ', 'Số HĐ', 'Ngày', 'Người mua', 'MST', 'Tên hàng hóa, dịch vụ'];
    const lead = r => (gop
      ? [h('td', { class: 'muted' }, r.stt), h('td', null, r.mat_hang || '—'), h('td', { class: 'num' }, r.so_dong)]
      : [h('td', { class: 'muted' }, r.stt), h('td', null, r.ky_hieu), h('td', null, r.so_hd || '—'), h('td', { style: 'white-space:nowrap' }, fmtDate(r.ngay_hd)), h('td', null, r.ben_kia),
        h('td', { style: r.mst ? '' : 'color:var(--bad)' }, r.mst || 'Thiếu'), h('td', null, r.mat_hang)]);
    const total = gop ? pl.thue_duoc_giam_gop : pl.thue_duoc_giam;
    return h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { class: 'card-head' },
        h('div', { class: 'grow' }, h('h2', { style: 'font-size:15px' }, 'I. Hàng hóa, dịch vụ bán ra trong kỳ được giảm thuế GTGT'),
          h('div', { class: 'hint' }, pl.can_cu)),
        h('label', { class: 'chk no-print' }, h('input', { type: 'checkbox', checked: gop, onchange: e => { gop = e.target.checked; draw(); } }), 'Gộp theo tên hàng hóa, dịch vụ'),
        h('button', { class: 'btn sm no-print', type: 'button', onclick: exportGiamThue, disabled: !pl.chi_tiet.length }, icon('download', 16), 'Xuất Excel')),
      list.length ? h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't', style: 'min-width:900px' },
        h('thead', null, h('tr', null, head.map(t => h('th', null, t)),
          h('th', { class: 'num' }, 'Giá trị chưa thuế (1)'), h('th', { class: 'num' }, 'Thuế suất theo quy định (2)'), h('th', { class: 'num' }, 'Thuế suất sau giảm (3)'), h('th', { class: 'num' }, 'Thuế được giảm (4) = (1)×[(2)−(3)]'))),
        h('tbody', null, list.map(r => h('tr', null, lead(r), h('td', { class: 'num' }, fmt(r.gia_tri)), h('td', { class: 'num' }, pct(r.ts_quy_dinh)), h('td', { class: 'num' }, pct(r.ts_sau_giam)),
          h('td', { class: 'num', style: 'font-weight:600' }, fmt(r.thue_duoc_giam))))),
        h('tfoot', null, h('tr', null, h('td', { colspan: head.length, style: 'font-weight:600' }, 'Tổng cộng'), h('td', { class: 'num', style: 'font-weight:600' }, fmt(pl.gia_tri)), h('td'), h('td'),
          h('td', { class: 'num', style: 'font-weight:600' }, fmt(total))))))
        : h('div', { class: 'empty', style: 'padding:16px' }, 'Kỳ này không có hóa đơn bán ra được giảm thuế GTGT (thuế suất 8%).'));
  };

  const draw = () => {
    clear(body).append(tab === 'tk' ? mainTable() : tab === 'pl1' ? appendix(data.phu_luc_01_1, 'Người mua') : tab === 'giam' ? giamThue() : appendix(data.phu_luc_01_2, 'Người bán'));
    for (const b of tabBar.children) { b.classList.toggle('on', b.dataset.t === tab); b.setAttribute('aria-selected', String(b.dataset.t === tab)); }
  };
  const tabBar = h('div', { class: 'seg no-print', role: 'tablist' },
    ...[['tk', 'Tờ khai 01/GTGT'], ['pl1', 'PL 01-1/GTGT (bán ra)'], ['pl2', 'PL 01-2/GTGT (mua vào)'], ['giam', `PL giảm thuế GTGT${data.phu_luc_giam_thue.chi_tiet.length ? ` (${data.phu_luc_giam_thue.chi_tiet.length})` : ''}`]].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'data-t': k, onclick: () => { tab = k; draw(); } }, t)));

  const kySel = h('select', { class: 'inp', style: 'width:120px', 'data-nodirty': '1', 'aria-label': 'Kỳ', onchange: e => reload({ ky: e.target.value }) },
    (kieu === 'M' ? Array.from({ length: 12 }, (_, i) => i + 1) : [1, 2, 3, 4]).map(k => h('option', { value: k, selected: k === ky }, kieu === 'M' ? `Tháng ${k}` : `Quý ${k}`)));
  const kieuSel = h('select', { class: 'inp', style: 'width:120px', 'data-nodirty': '1', 'aria-label': 'Kiểu kỳ', onchange: e => reload({ kieu: e.target.value, ky: e.target.value === 'Q' ? Math.ceil(ky / 3) : ky * 3 > 12 ? 12 : ky * 3 }) },
    [['M', 'Theo tháng'], ['Q', 'Theo quý']].map(([v, t]) => h('option', { value: v, selected: v === kieu }, t)));

  ctx.keys.F7 = () => printPage();
  page.append(
    printHead('Tờ khai thuế GTGT (Mẫu 01/GTGT)', () => `Kỳ tính thuế ${kieu === 'M' ? 'tháng' : 'quý'} ${data.ky_label} · từ ${fmtDate(data.tu)} đến ${fmtDate(data.den)}`),
    h('div', { class: 'page-head no-print' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, h('a', { href: '#/reports' }, 'Trung tâm báo cáo'), ' › Thuế GTGT'),
      h('div', { class: 'title-row' }, h('h1', { style: 'font-size:24px' }, 'Tờ khai thuế GTGT (Mẫu 01/GTGT)'), h('span', { class: `chip ${stCls}` }, stText)),
      h('div', { class: 'hint' }, `Kỳ tính thuế ${kieu === 'M' ? 'tháng' : 'quý'} ${data.ky_label} · từ ${fmtDate(data.tu)} đến ${fmtDate(data.den)}${data.cap_nhat ? ` · lưu lúc ${data.cap_nhat}` : ''}`)),
      kieuSel, kySel,
      h('button', { class: 'btn no-print', type: 'button', onclick: () => printPage() }, icon('print', 16), 'In ', h('span', { class: 'kbd' }, 'F7')),
      h('button', { class: 'btn no-print', type: 'button', onclick: () => save('nhap') }, icon('save', 16), 'Lưu nháp'),
      h('button', { class: 'btn no-print', type: 'button', onclick: () => save('da_ke_khai') }, icon('check', 16), 'Đánh dấu đã kê khai'),
      h('button', { class: 'btn pri no-print', type: 'button', onclick: exportXml }, icon('download', 16), 'Xuất XML cho HTKK')),
    ...data.canh_bao.map((w, i) => h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 18), h('span', null, w),
      data.canh_bao_lien_ket?.[i] ? h('a', { class: 'btn sm no-print', href: data.canh_bao_lien_ket[i] }, 'Xem chi tiết') : null)),
    h('div', { class: 'stats' },
      [['Thuế GTGT đầu ra [35]', c.ct35], ['Thuế được khấu trừ [25]', c.ct25], ['Thuế phải nộp [40]', c.ct40], ['Chuyển kỳ sau [43]', c.ct43]].map(([l, v]) => h('div', { class: 'card stat' }, h('span', { class: 'hint', style: 'font-weight:600' }, l), h('span', { class: 'v' }, fmt(v))))),
    tabBar, body,
    h('div', { class: 'hint' }, 'Số liệu lấy từ các dòng chứng từ có mã thuế; xem chi tiết ở Bảng kê mua vào / bán ra. Đối chiếu với tờ khai thực tế trước khi nộp.'));
  draw();
}
