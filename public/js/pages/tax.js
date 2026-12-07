import { h, fmt, fmtDate, dialog, downloadBlob, toast, nameHint, reqMark, watchRequired, setFieldError, checkRequired, foldable } from '../ui.js';
import { icon } from '../icons.js';
import { get, qs, lookup } from '../api.js';
import { printPage, printHead } from '../print.js';
import { rangePicker, rememberedRange } from '../period.js';

const pad = n => String(n).padStart(2, '0');
const STATUS = {
  ok: ['ok', 'Hợp lệ'], thieu_mst: ['warn', 'Thiếu MST'], thieu_hd: ['bad', 'Thiếu số HĐ'], khong_khau_tru: ['plain', 'Không khấu trừ'], tien_mat: ['bad', '≥ 5tr trả tiền mặt'],
};

/** Default period: the previous month when working in the current year, otherwise December. */
function defaultPeriod(year) {
  const now = new Date();
  let m = 12;
  let y = year;
  if (year === now.getFullYear()) { m = now.getMonth(); if (m === 0) { m = 12; y = year - 1; } }
  return { tu: `${y}-${pad(m)}-01`, den: `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}` };
}

export async function taxPage(page, ctx, kind) {
  const loai = kind === 'out' ? 'out' : 'in';
  const isIn = loai === 'in';
  const def = rememberedRange(ctx.state.year) || defaultPeriod(ctx.state.year);
  const p = {
    tu: ctx.params.tu || def.tu, den: ctx.params.den || def.den, tk: ctx.params.tk || (isIn ? '1331' : '33311'),
    thue_suat: ctx.params.thue_suat || '', loc: ctx.params.loc || '', sort: ctx.params.sort || 'ngay_ct0', title: ctx.params.title || '', dai_ly: ctx.params.dai_ly || '',
    trang_thai: ctx.params.trang_thai || (ctx.params.loc === 'rasoat' ? 'rasoat' : ''), q: ctx.params.q || '', ma_ct: ctx.params.ma_ct || '',
  };
  const nam = Number(p.tu.slice(0, 4)) || ctx.state.year;
  const query = { nam, tu: p.tu, den: p.den, loai, tk: p.tk, thue_suat: p.thue_suat, sort: p.sort, trang_thai: p.trang_thai, q: p.q, ma_ct: p.ma_ct };
  const go = patch => ctx.nav(`#/tax/${loai}?${qs(Object.fromEntries(Object.entries({ ...p, loc: '', ...patch }).filter(([, x]) => x !== '')))}`);
  const data = await get(`/api/reports/vat-list?${qs(query)}`);
  const t = data.totals;
  const company = ctx.state.company || {};
  const title = p.title || (isIn ? 'Bảng kê hóa đơn, chứng từ hàng hóa, dịch vụ mua vào' : 'Bảng kê hóa đơn, chứng từ hàng hóa, dịch vụ bán ra');
  const period = p.tu.slice(0, 7) === p.den.slice(0, 7) && p.tu.endsWith('-01')
    ? `Tháng ${p.tu.slice(5, 7)}/${p.tu.slice(0, 4)}` : `${fmtDate(p.tu)} – ${fmtDate(p.den)}`;

  ctx.setTitle(isIn ? 'Bảng kê mua vào' : 'Bảng kê bán ra');

  const exportXlsx = async () => {
    try {
      const res = await fetch(`/api/reports/vat-list?${qs({ ...query, format: 'xlsx' })}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadBlob(`bang-ke-${isIn ? 'mua-vao' : 'ban-ra'}-${p.tu.slice(0, 7)}.xlsx`, await res.blob());
      toast('Đã xuất file Excel');
    } catch (ex) { toast(ex.message, true); }
  };

  const editParams = async () => {
    const f = {};
    const accounts = await lookup('tk');
    const acctName = new Map(accounts.map(a => [a.tk, a.ten_tk]));
    const res = await dialog({
      title: 'Tham số bảng kê', narrow: true,
      build: body => body.append(h('datalist', { id: 'tx-tk' }, accounts.map(a => h('option', { value: a.tk }, a.ten_tk))), h('div', { style: 'display:grid;gap:14px' },
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tài khoản thuế', reqMark()), (f.tk = h('input', { class: 'inp', value: p.tk, list: 'tx-tk' })), nameHint(f.tk, code => acctName.get(code))),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Sắp xếp theo'),
          (f.sort = h('select', { class: 'inp' }, [['ngay_ct0', 'Ngày lập hóa đơn'], ['ngay_ct', 'Ngày hạch toán'], ['so_ct0', 'Số hóa đơn']].map(([v, l]) => h('option', { value: v, selected: v === p.sort }, l))))),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tiêu đề'), (f.title = h('input', { class: 'inp', value: p.title, placeholder: title }))),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Đại lý thuế'), (f.dai = h('input', { class: 'inp', value: p.dai_ly, placeholder: 'Không có' }))))),
      actions: c => [
        { label: 'Hủy', run: () => c.close(undefined) },
        { label: 'Áp dụng', kind: 'primary', run: () => {
          c.error('');
          const bad = checkRequired([{ name: 'tk', label: 'Tài khoản thuế', el: f.tk }]);
          if (bad.length) { c.error(`Cần nhập: ${bad.map(x => x.label).join(', ')}`); return; }
          if (!acctName.has(f.tk.value.trim())) { setFieldError(f.tk, `Chưa có tài khoản ${f.tk.value.trim()}`); f.tk.focus(); c.error('Tài khoản thuế không tồn tại'); return; }
          c.close({ tk: f.tk.value.trim(), sort: f.sort.value, title: f.title.value.trim(), dai_ly: f.dai.value.trim() });
        } },
      ],
    });
    if (res) go(res);
  };

  const card = (label, value, noteText, cls) => h('div', { class: 'card stat' },
    h('span', { class: 'hint', style: 'font-weight:600' }, label), h('span', { class: 'v' }, value), h('span', { class: `chip ${cls}`, style: 'align-self:flex-start' }, noteText));
  const dc = data.doi_chieu;
  const first = data.issues[0];
  const shown = data.rows;
  const filtered = !!(p.trang_thai || p.q || p.ma_ct || p.thue_suat);
  const STATUS_FILTER = [['', 'Tất cả'], ['rasoat', 'Cần rà soát'], ['ok', 'Hợp lệ'], ['thieu_mst', 'Thiếu MST'], ['thieu_hd', 'Thiếu số HĐ'], ['tien_mat', '≥ 5tr trả tiền mặt'], ['khong_khau_tru', 'Không khấu trừ']];
  const TYPES = [['', 'Tất cả'], ['PC', 'Phiếu chi'], ['BN', 'Báo nợ'], ['PT', 'Phiếu thu'], ['BC', 'Báo có'], ['PK', 'Phiếu kế toán'], ['NM', 'Nhập mua'], ['CP', 'Chi phí mua'], ['HD', 'Hóa đơn bán'], ['TL', 'Hàng trả lại']];
  const picker = rangePicker({ nam: ctx.state.year, tu: p.tu, den: p.den, onChange: (a, b) => go({ tu: a, den: b }) });
  const sel = (label, key, options) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label),
    h('select', { class: 'inp', onchange: e => go({ [key]: e.target.value }) }, options.map(([v, t]) => h('option', { value: v, selected: v === p[key] }, t))));
  const filterNote = filtered ? `Đang lọc: ${[p.thue_suat !== '' ? `thuế suất ${p.thue_suat}%` : '', p.trang_thai ? STATUS_FILTER.find(x => x[0] === p.trang_thai)?.[1] : '', p.ma_ct ? TYPES.find(x => x[0] === p.ma_ct)?.[1] : '', p.q ? `"${p.q}"` : ''].filter(Boolean).join(', ')}` : '';
  const bar = h('section', { class: 'card pad no-print', style: 'display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end' }, picker.el,
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end' },
      h('label', { class: 'fld', style: 'flex:1 1 260px;max-width:380px' }, h('span', { class: 'lbl' }, 'Tìm'),
        h('input', { class: 'inp', type: 'search', value: p.q, placeholder: isIn ? 'Người bán, MST, số hóa đơn, mặt hàng… (Enter)' : 'Người mua, MST, số hóa đơn, mặt hàng… (Enter)', onchange: e => go({ q: e.target.value.trim() }) })),
      sel('Thuế suất', 'thue_suat', [['', 'Tất cả'], ['0', '0%'], ['5', '5%'], ['8', '8%'], ['10', '10%']]),
      sel('Trạng thái', 'trang_thai', STATUS_FILTER),
      sel('Loại chứng từ', 'ma_ct', TYPES),
      filtered ? h('button', { class: 'btn', type: 'button', onclick: () => go({ q: '', thue_suat: '', trang_thai: '', ma_ct: '' }) }, 'Xóa bộ lọc') : null),
    filtered ? h('div', { class: 'hint', style: 'flex-basis:100%' }, `${filterNote} · ${shown.length}/${t.so_dong_tat_ca} dòng`) : null);

  // the filter bar folds into one line; the page redraws on every filter change, so the open / closed choice is remembered
  const fold = foldable({
    key: `fold:tax:${loai}`, editText: 'Đổi kỳ, bộ lọc', label: 'Bộ lọc bảng kê',
    items: () => [['Kỳ', period], ['Tài khoản', data.tk], ['Thuế suất', p.thue_suat !== '' ? `${p.thue_suat}%` : ''],
      ['Trạng thái', p.trang_thai ? STATUS_FILTER.find(x => x[0] === p.trang_thai)?.[1] : ''], ['Loại chứng từ', p.ma_ct ? TYPES.find(x => x[0] === p.ma_ct)?.[1] : ''],
      ['Tìm', p.q], ['Kết quả', `${shown.length} dòng`]],
  });
  bar.append(fold.closeBtn);
  ctx.keys.F7 = () => printPage();

  page.append(
    printHead(title, `${period} · Tài khoản ${data.tk}${filtered ? ` · ${filterNote}` : ''}`),
    h('div', { class: 'page-head no-print' },
      h('div', { class: 'grow' },
        h('div', { class: 'crumb' }, h('a', { href: '#/reports' }, 'Trung tâm báo cáo'), ' › Thuế GTGT'),
        h('h1', { style: 'font-size:24px' }, title),
        h('div', { class: 'hint' }, `${period} · TK ${data.tk} · Thông tư 119/2014`)),
      h('button', { class: 'btn no-print', type: 'button', onclick: editParams }, 'Đổi tham số'),
      h('button', { class: 'btn pri no-print', type: 'button', onclick: () => exportXlsx() }, icon('download', 16), 'Xuất Excel'),
      h('button', { class: 'btn no-print', type: 'button', onclick: () => printPage() }, icon('print', 16), 'In ', h('span', { class: 'kbd' }, 'F7')),
      ),
    fold.summary, fold.attach(bar),
    p.dai_ly ? h('div', { class: 'hint' }, `Đại lý thuế: ${p.dai_ly}`) : null,
    h('div', { class: 'stats compact' },
      card('Giá trị hàng hóa, dịch vụ chưa thuế', fmt(t.gia_tri), `${t.so_hoa_don} hóa đơn`, 'ok'),
      card(isIn ? 'Thuế GTGT đầu vào' : 'Thuế GTGT đầu ra', fmt(t.thue), 'Theo bảng kê', 'ok'),
      isIn ? card('Thuế được khấu trừ', fmt(t.thue_duoc_khau_tru), t.thue_can_ra_soat ? `Trừ ${fmt(t.thue_can_ra_soat)} cần rà soát` : 'Không có dòng cần rà soát', t.thue_can_ra_soat ? 'warn' : 'ok')
        : card('Thuế phải nộp theo bảng kê', fmt(t.thue_duoc_khau_tru), 'Chưa trừ thuế đầu vào', 'plain'),
      dc.loc ? card(`Đối chiếu sổ TK ${dc.tai_khoan}`, '—', 'Bỏ lọc để đối chiếu với sổ cái', 'plain')
        : card(`Đối chiếu sổ TK ${dc.tai_khoan}`, dc.khop ? 'Khớp' : fmt(dc.chenh_lech), dc.khop ? 'Chênh lệch 0' : `Sổ cái ${fmt(dc.so_cai)} · Bảng kê ${fmt(dc.bang_ke)}`, dc.khop ? 'ok' : 'bad')),
    first ? h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 20), h('span', null, first.text, data.issues.length > 1 ? ` (và ${data.issues.length - 1} dòng khác)` : ''),
      h('a', { class: 'btn sm no-print', href: `#/voucher/${first.ma_ct}/${first.ct_id}` }, 'Xem chứng từ')) : null,
    h('section', { class: 'card', style: 'overflow:hidden', 'aria-label': 'Chi tiết bảng kê' },
      h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't', style: 'min-width:1100px' },
        h('thead', null, h('tr', null, ['STT', 'Ký hiệu HĐ', 'Số HĐ', 'Ngày lập', isIn ? 'Người bán' : 'Người mua', 'MST', 'Mặt hàng'].map(x => h('th', null, x)),
          h('th', { class: 'num' }, 'Giá trị chưa thuế'), h('th', { class: 'num' }, 'Thuế suất'), h('th', { class: 'num' }, 'Thuế GTGT'), h('th', null, 'Trạng thái'))),
        h('tbody', null, shown.length ? shown.map(r => {
          const [cls, text] = STATUS[r.status];
          return h('tr', { style: r.status === 'ok' ? '' : 'background:var(--warn-soft)' },
            h('td', { class: 'muted' }, r.stt), h('td', null, r.ky_hieu), h('td', { style: 'font-variant-numeric:tabular-nums' }, h('a', { href: `#/voucher/${r.chung_tu.split(' ')[0]}/${r.ct_id}`, style: 'color:var(--pen-text);font-weight:600' }, r.so_hd || '—')),
            h('td', { style: 'font-variant-numeric:tabular-nums;white-space:nowrap' }, fmtDate(r.ngay_hd)), h('td', { style: 'font-weight:600' }, r.ben_kia),
            h('td', { style: `font-variant-numeric:tabular-nums;${r.mst ? '' : 'color:var(--bad)'}` }, r.mst || 'Thiếu'), h('td', null, r.mat_hang),
            h('td', { class: 'num' }, fmt(r.gia_tri)), h('td', { class: 'num' }, `${r.thue_suat}%`), h('td', { class: 'num', style: 'font-weight:600' }, fmt(r.tien_thue)),
            h('td', null, h('span', { class: `chip ${cls}` }, text)));
        }) : h('tr', null, h('td', { colspan: 11, class: 'empty' }, filtered ? 'Không có dòng nào khớp bộ lọc' : 'Không có hóa đơn trong kỳ này'))),
        h('tfoot', null,
          h('tr', null, h('td', { colspan: 7 }, 'Tổng cộng'), h('td', { class: 'num' }, fmt(t.gia_tri)), h('td'), h('td', { class: 'num' }, fmt(t.thue)), h('td')),
          isIn ? h('tr', null, h('td', { colspan: 7, style: 'font-weight:500' }, 'Trong đó: cần rà soát'), h('td'), h('td'), h('td', { class: 'num', style: 'font-weight:500' }, fmt(t.thue_can_ra_soat)), h('td')) : null,
          isIn ? h('tr', null, h('td', { colspan: 7 }, 'Thuế GTGT được khấu trừ'), h('td'), h('td'), h('td', { class: 'num' }, fmt(t.thue_duoc_khau_tru)), h('td')) : null)))),
    h('div', { class: 'hint' }, `${company.ten_dvcs || ''}${company.ma_thue ? ` · MST ${company.ma_thue}` : ''}`));
}
