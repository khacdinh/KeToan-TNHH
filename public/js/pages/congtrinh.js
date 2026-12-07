import { h, clear, fmt, fmtDate, toast, dialog, today, moneyProps } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, qs } from '../api.js';
import { datePicker } from '../period.js';

/**
 * Nghiệm thu, bàn giao công trình: per-project WIP (TK 154), cost already moved to 632, revenue and provisional profit;
 * the "Nghiệm thu" action moves all or part of the 154 balance to 632 with an automatic voucher (TD).
 */
export async function congTrinhPage(page, ctx) {
  const nam = ctx.state.year;
  const defDen = today().startsWith(String(nam)) ? today() : `${nam}-12-31`;
  const den = /^\d{4}-\d{2}-\d{2}$/.test(ctx.params.den || '') ? ctx.params.den : defDen;
  const data = await get(`/api/cong-trinh?${qs({ den })}`);
  ctx.setTitle('Nghiệm thu công trình');
  const reload = (patch = {}) => ctx.nav(`#/cong-trinh?${qs({ den, ...patch })}`);

  const nghiemThu = async row => {
    const f = {};
    let kieu = 'toan_bo';
    let giaTri = '';
    const preview = h('div', { role: 'status' });
    let okPreview = null;                 // the last preview that passed: only then can "Ghi sổ" go ahead
    let seq = 0;
    const refresh = async () => {
      const mine = ++seq;
      okPreview = null;
      if (kieu !== 'toan_bo' && !(Number(giaTri) > 0)) {
        preview.replaceChildren(h('div', { class: 'hint' }, kieu === 'ty_le' ? 'Nhập tỷ lệ % số dư TK 154 cần kết chuyển.' : 'Nhập số tiền giá vốn cần kết chuyển.'));
        return null;
      }
      try {
        const r = await post('/api/cong-trinh/nghiem-thu', { ma_sp: row.ma_sp, ngay: f.ngay.value, kieu, gia_tri: Number(giaTri) || 0, preview: true });
        if (mine !== seq) return null;      // a newer preview is on its way
        okPreview = r;
        preview.replaceChildren(h('div', { class: 'banner ok' }, icon('check', 18), h('span', null,
          `Nợ 632 / Có 154: ${fmt(r.so_tien)} · số dư 154 trước ${fmt(r.so_du_truoc)}, sau ${fmt(r.so_du_sau)}`)),
        ...r.canh_bao.map(w => h('div', { class: 'banner warn', style: 'margin-top:8px' }, icon('warn', 18), h('span', null, w))));
        return r;
      } catch (ex) { if (mine === seq) preview.replaceChildren(h('div', { class: 'banner bad', role: 'alert' }, icon('warn', 18), h('span', null, ex.message))); return null; }
    };
    const valueField = h('label', { class: 'fld', hidden: true }, h('span', { class: 'lbl' }, 'Giá trị'),
      (f.val = h('input', { class: 'inp num', ...moneyProps('', v => { giaTri = v; refresh(); }), 'aria-label': 'Giá trị nghiệm thu' })));
    const ok = await dialog({
      title: `Nghiệm thu công trình ${row.ma_sp}`, narrow: true,
      build: b => {
        b.append(h('div', { style: 'display:grid;gap:12px' },
          h('div', { class: 'hint' }, `${row.ten_sp}${row.ten_dt ? ` · ${row.ten_dt}` : ''} · số dư TK 154 đến ${fmtDate(den)}: ${fmt(row.so_du_154)}`),
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Ngày nghiệm thu'), (f.ngay = h('input', { class: 'inp', type: 'date', value: den, onchange: refresh }))),
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Kết chuyển giá vốn'), (f.kieu = h('select', { class: 'inp', onchange: e => {
            kieu = e.target.value;
            valueField.hidden = kieu === 'toan_bo';
            valueField.querySelector('.lbl').textContent = kieu === 'ty_le' ? 'Tỷ lệ (%)' : 'Số tiền (đồng)';
            f.bg.checked = kieu === 'toan_bo';
            refresh();
          } }, [['toan_bo', 'Toàn bộ số dư TK 154'], ['ty_le', 'Theo tỷ lệ % số dư'], ['so_tien', 'Theo số tiền nhập']].map(([v, t]) => h('option', { value: v }, t))))),
          valueField,
          h('label', { class: 'chk' }, (f.bg = h('input', { type: 'checkbox', checked: true })), 'Đánh dấu công trình đã bàn giao'),
          h('div', { class: 'hint' }, 'Doanh thu không ghi ở đây: lập hóa đơn bán ra như thường lệ (Nợ 131 / Có 5113, thuế 33311) và chọn công trình ở cột "Công trình". Nghiệm thu lại cùng ngày sẽ thay thế chứng từ cũ.'),
          preview));
        refresh();
      },
      // The booking is sent from inside the dialog: if the server refuses, the message shows here and nothing typed is lost.
      actions: d => [{ label: 'Hủy', run: () => d.close(null) }, { label: 'Ghi sổ', kind: 'primary', run: async () => {
        d.error('');
        if (!okPreview) { d.error(kieu === 'toan_bo' ? 'Chưa có kết quả xem trước hợp lệ. Xem thông báo phía trên.' : 'Nhập giá trị hợp lệ để xem trước kết quả trước khi ghi sổ.'); return; }
        try { d.close(await post('/api/cong-trinh/nghiem-thu', { ma_sp: row.ma_sp, ngay: f.ngay.value, kieu, gia_tri: Number(giaTri) || 0, ban_giao: f.bg.checked })); }
        catch (ex) { d.error(ex.message); }
      } }],
    });
    if (!ok) return;
    toast(`Đã ghi ${ok.ct.so_ct}: giá vốn ${fmt(ok.so_tien)}`);
    // same URL, so navigating would not re-render: redraw the page in place
    clear(page);
    await congTrinhPage(page, ctx);
  };

  const tot = k => data.rows.reduce((s, r) => s + r[k], 0);
  const COLS = [['chi_phi_154', 'Chi phí đã tập hợp (154)'], ['da_ket_chuyen', 'Đã kết chuyển giá vốn'], ['so_du_154', 'Dở dang còn lại (154)'],
    ['chua_ket_chuyen', 'CP chưa kết chuyển (621–627)'], ['doanh_thu', 'Doanh thu đã ghi'], ['gia_von', 'Giá vốn đã ghi'], ['lai_lo', 'Lãi/lỗ tạm tính']];
  const money = (k, v) => h('td', { class: 'num', style: `font-variant-numeric:tabular-nums;${k === 'lai_lo' && v < 0 ? 'color:var(--bad)' : ''}${k === 'chua_ket_chuyen' && v ? 'color:var(--warn);font-weight:600' : ''}` }, fmt(v));

  page.append(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Giá thành › Nghiệm thu, bàn giao công trình'),
        h('h1', { style: 'font-size:24px' }, 'Nghiệm thu, bàn giao công trình'),
        h('div', { class: 'hint' }, 'Kết chuyển chi phí dở dang (TK 154) của công trình sang giá vốn (TK 632) khi nghiệm thu. Số liệu lũy kế qua các năm đến ngày chọn.')),
      datePicker({ nam, den, label: 'Đến ngày', onChange: d => reload({ den: d }) }).el,
      h('a', { class: 'btn', href: '#/tonghop' }, 'Tính giá thành'), h('a', { class: 'btn', href: '#/cat/sp' }, 'Danh mục công trình')),
    !data.dau_ky.khop ? h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 18),
      h('span', null, `Dở dang đầu kỳ theo công trình (${fmt(data.dau_ky.tong_cong_trinh)}) khác số dư đầu TK 154${data.dau_ky.nam ? ` năm ${data.dau_ky.nam}` : ''} (${fmt(data.dau_ky.so_du_154)}). Nhập "Dở dang đầu kỳ" cho từng công trình ở Danh mục công trình.`),
      h('a', { class: 'btn sm', href: '#/cat/sp' }, 'Danh mục công trình')) : null,
    data.chi_phi_chua_gan_cong_trinh ? h('div', { class: 'banner warn', role: 'alert' }, icon('warn', 18),
      h('span', null, `Có ${fmt(data.chi_phi_chua_gan_cong_trinh)} chi phí 621–627 chưa gắn công trình và chưa kết chuyển. Chạy Tính giá thành để phân bổ vào các công trình trước khi nghiệm thu.`)) : null,
    h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x' }, h('table', { class: 't', style: 'min-width:1200px' },
      h('thead', null, h('tr', null, h('th', null, 'Công trình'), h('th', null, 'Chủ đầu tư'), h('th', null, 'Tỉnh/thành'), h('th', null, 'Trạng thái'),
        COLS.map(([, t]) => h('th', { class: 'num', style: 'white-space:normal' }, t)), h('th'))),
      h('tbody', null, data.rows.length ? data.rows.map(r => h('tr', null,
        h('td', null, h('b', null, r.ma_sp), h('div', { class: 'hint' }, r.ten_sp)), h('td', null, r.ten_dt || r.ma_dt), h('td', null, r.tinh),
        h('td', null, h('span', { class: `chip ${r.da_ban_giao ? 'ok' : 'warn'}` }, r.da_ban_giao ? 'Đã bàn giao' : 'Đang thi công')),
        COLS.map(([k]) => money(k, r[k])),
        h('td', null, r.so_du_154 > 0 ? h('button', { class: 'btn sm', type: 'button', onclick: () => nghiemThu(r) }, 'Nghiệm thu')
          : h('span', { class: 'hint' }, r.da_ban_giao ? 'Đã nghiệm thu hết' : 'Chưa có số dư TK 154'))))
        : h('tr', null, h('td', { colspan: COLS.length + 5, class: 'empty' }, 'Chưa có công trình. Thêm công trình ở Danh mục sản phẩm, công trình.'))),
      data.rows.length ? h('tfoot', null, h('tr', null, h('td', { colspan: 4, style: 'font-weight:600' }, 'Tổng cộng'), COLS.map(([k]) => h('td', { class: 'num', style: 'font-weight:600' }, fmt(tot(k)))), h('td'))) : null))),
    h('section', { class: 'card', style: 'overflow:hidden' },
      h('div', { class: 'card-head' }, h('h2', null, 'Các lần nghiệm thu'), h('span', { class: 'hint' }, 'Xóa chứng từ để hủy một lần nghiệm thu')),
      data.lich_su.length ? h('table', { class: 't' },
        h('thead', null, h('tr', null, h('th', null, 'Ngày'), h('th', null, 'Chứng từ'), h('th', null, 'Công trình'), h('th', null, 'Nội dung'), h('th', { class: 'num' }, 'Giá vốn kết chuyển'))),
        h('tbody', null, data.lich_su.map(c => h('tr', null, h('td', null, fmtDate(c.ngay_ct)), h('td', null, h('a', { href: `#/voucher/TD/${c.id}` }, c.so_ct)),
          h('td', null, c.ma_sp), h('td', null, c.dien_giai0), h('td', { class: 'num' }, fmt(c.so_tien))))))
        : h('div', { class: 'empty', style: 'padding:16px' }, 'Chưa có lần nghiệm thu nào.')));
}
