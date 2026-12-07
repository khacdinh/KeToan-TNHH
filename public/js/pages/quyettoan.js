import { h, clear, fmt, toast, downloadBlob, moneyProps, parseNum, trackDirty, confirmBox, foldable } from '../ui.js';
import { icon } from '../icons.js';
import { get, post } from '../api.js';
import { printPage, printHead } from '../print.js';

const money = n => (n == null ? '' : fmt(n));

// Manual inputs of the 03/TNDN return: [key, label]
const TNDN_INPUTS = [
  ['Điều chỉnh tăng lợi nhuận', [['b2', '[B2] Điều chỉnh tăng doanh thu'], ['b3', '[B3] Chi phí của phần doanh thu điều chỉnh giảm'], ['b4', '[B4] Các khoản chi không được trừ'], ['b5', '[B5] Thuế TNDN đã nộp ở nước ngoài'], ['b6', '[B6] Điều chỉnh do giao dịch liên kết'], ['b7', '[B7] Điều chỉnh tăng khác']]],
  ['Điều chỉnh giảm lợi nhuận', [['b9', '[B9] Giảm trừ doanh thu đã tính thuế năm trước'], ['b10', '[B10] Chi phí của phần doanh thu điều chỉnh tăng'], ['b11', '[B11] Chi phí lãi vay không được trừ kỳ trước chuyển sang'], ['b12', '[B12] Điều chỉnh giảm khác']]],
  ['Thu nhập miễn thuế, quỹ, ưu đãi', [['c2', '[C2] Thu nhập miễn thuế'], ['c5', '[C5] Trích lập quỹ khoa học công nghệ'], ['c12', '[C12] Thuế được miễn trong kỳ'], ['c13', '[C13] Thuế được giảm trong kỳ'], ['c14', '[C14] Miễn, giảm theo Hiệp định'], ['c15', '[C15] Miễn, giảm theo từng thời kỳ'], ['c16', '[C16] Thuế đã nộp ở nước ngoài được trừ']]],
  ['Đã nộp và khác', [['g1', '[G1] Thuế nộp thừa kỳ trước chuyển sang'], ['g2', '[G2] Thuế đã tạm nộp trong năm (để trống = lấy từ sổ cái TK 3334)'], ['e5', '[E5] Thuế TNDN phải nộp khác'], ['pl05', 'Phụ lục 03-1A [05] doanh thu xuất khẩu'], ['pl11', 'Phụ lục 03-1A [11] doanh thu lãi tiền gửi']]],
];
const BOLD_TNDN = new Set(['[A1]', '[B13]', '[B14]', '[C4]', '[C6]', '[C17]', '[E]', '[G]', '[I]']);
const BOLD_QTT = new Set([16, 18, 23, 28, 31, 35, 36, 38, 40, 41]);

export async function quyetToanPage(page, ctx, kind) {
  if (!['tndn', 'tncn'].includes(kind)) throw new Error('Không tìm thấy trang');
  const isTndn = kind === 'tndn';
  let nam = Number(ctx.state.year);
  const dirty = trackDirty(page, ctx);          // typed adjustments are only kept by Lưu: the shell asks before leaving
  let nhap = {};
  let data = null;
  const body = h('div', { 'data-testid': 'qt-body' });
  const year = h('input', { class: 'inp', type: 'number', min: 2000, max: 2100, value: nam, style: 'width:110px', 'aria-label': 'Năm quyết toán', 'data-nodirty': '1' });
  const status = h('span', { class: 'chip' });
  // the adjustments fold into one line listing what was entered; a return with nothing entered yet opens unfolded
  const adjFold = foldable({
    editText: 'Sửa số liệu điều chỉnh', label: 'Số liệu điều chỉnh',
    items: () => {
      const typed = TNDN_INPUTS.flatMap(([, fields]) => fields).filter(([k]) => nhap[k] != null && nhap[k] !== '').map(([k, label]) => [label.match(/^\[[^\]]+\]/)?.[0] || label, fmt(nhap[k]), label]);
      if (nhap.thue_suat != null && nhap.thue_suat !== '') typed.push(['Thuế suất', `${nhap.thue_suat}%`]);
      if (Array.isArray(nhap.lo_dau_ky) && nhap.lo_dau_ky.length) typed.push(['Lỗ năm trước', `${nhap.lo_dau_ky.length} khoản`]);
      return typed.length ? typed : [['Số liệu điều chỉnh', 'Chưa nhập khoản nào (để trống = 0)']];
    },
  });
  let adjFirst = true;

  const load = async () => {
    nam = Number(year.value);
    data = await get(`/api/quyet-toan/${kind}?nam=${nam}`);
    nhap = { ...(data.nhap || {}) };
    if (adjFirst) { adjFirst = false; if (!Object.keys(nhap).length) adjFold.open(); }
    draw();
  };
  let recalcSeq = 0;
  const recalc = async () => {
    const mine = ++recalcSeq;
    try {
      const r = await post(`/api/quyet-toan/${kind}/tinh`, { nam, nhap });
      if (mine !== recalcSeq) return;        // a newer change is already being calculated: drawing this older result would undo it
      data = r; draw(true);
    } catch (ex) { toast(ex.message, true); }
  };
  const save = async trangThai => {
    try {
      data = await post(`/api/quyet-toan/${kind}`, { nam, nhap, trang_thai: trangThai });
      dirty.clear();
      draw();
      toast(trangThai === 'da_ke_khai' ? 'Đã lưu và đánh dấu đã kê khai' : 'Đã lưu tờ khai');
    } catch (ex) { toast(ex.message, true); }
  };
  const exportXml = async () => {
    try {
      const res = await fetch(`/api/quyet-toan/${kind}/xml?nam=${nam}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadBlob(`${isTndn ? '03TNDN' : '05QTT-TNCN'}-${nam}.xml`, await res.blob());
      toast('Đã xuất XML. File chưa được kiểm chứng với HTKK: hãy thử Nhập XML trong HTKK và đối chiếu số liệu.');
    } catch (ex) { toast(ex.message, true); }
  };
  const exportXlsx = async () => {
    try {
      const res = await fetch(`/api/quyet-toan/${kind}/xlsx?nam=${nam}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json()).error);
      downloadBlob(`quyet-toan-${kind}-${nam}.xlsx`, await res.blob());
    } catch (ex) { toast(ex.message, true); }
  };

  const numInput = (key, ph = '') => h('input', {
    class: 'inp num', ...moneyProps(nhap[key] ?? '', () => {}), placeholder: ph, 'data-key': key,
    onchange: e => { const v = parseNum(e.target.value); if (v === '') delete nhap[key]; else nhap[key] = Number(v); recalc(); },
  });
  const table = (cols, rows, bold) => h('div', { class: 'scroll-x' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, cols.map(([t, , num]) => h('th', { class: num ? 'num' : '' }, t)))),
    h('tbody', null, rows.map(r => h('tr', { style: bold?.(r) ? 'font-weight:600' : '' }, cols.map(([, f, num]) => h('td', { class: num ? 'num' : '' }, f(r))))))));

  function drawTndn() {
    const out = [];
    // [B4] suggestion: amounts in the books that are usually not deductible; tick and apply
    const goiY = data.goi_y_b4 || [];
    if (goiY.length) {
      const picked = new Set(goiY.filter(g => g.chon).map(g => g.ma));
      const total = h('b');
      const showTotal = () => { total.textContent = fmt(goiY.filter(g => picked.has(g.ma)).reduce((s, g) => s + g.so_tien, 0)); };
      showTotal();
      out.push(h('section', { class: 'card pad no-print', style: 'border:2px solid var(--warn)' },
        h('h3', { style: 'margin:0 0 6px' }, 'Gợi ý chỉ tiêu [B4] – các khoản chi không được trừ'),
        h('p', { class: 'hint', style: 'margin:0 0 8px' }, 'Phần mềm tìm trong sổ sách các khoản thường bị loại khi quyết toán. Đánh dấu khoản cần loại rồi bấm "Đưa vào [B4]". Kiểm tra lại theo quy định trước khi nộp.'),
        h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, goiY.map(g => h('label', { class: 'chk', style: 'align-items:flex-start' },
          h('input', { type: 'checkbox', checked: picked.has(g.ma), onchange: e => { if (e.target.checked) picked.add(g.ma); else picked.delete(g.ma); showTotal(); } }),
          h('span', null, h('span', null, `${g.ten}: `), h('b', null, fmt(g.so_tien)), g.ghi_chu ? h('div', { class: 'hint', style: 'font-size:12px' }, g.ghi_chu) : null)))),
        h('div', { style: 'display:flex;gap:10px;align-items:center;justify-content:flex-end;margin-top:10px' }, h('span', null, 'Tổng đã chọn: ', total),
          h('button', { class: 'btn pri', type: 'button', onclick: () => {
            const v = goiY.filter(g => picked.has(g.ma)).reduce((s, g) => s + g.so_tien, 0);
            if (v) nhap.b4 = v; else delete nhap.b4;
            toast(`[B4] = ${fmt(v)}. Có thể sửa thêm ở ô [B4] bên dưới.`);
            recalc();
          } }, 'Đưa vào [B4]'))));
    }
    out.push(adjFold.summary, adjFold.attach(h('section', { class: 'card pad no-print' },
      h('div', { style: 'display:flex;align-items:center;gap:10px;margin:0 0 8px' }, h('h3', { style: 'margin:0;flex:1' }, 'Số liệu điều chỉnh (nhập tay)'), adjFold.closeBtn),
      h('p', { class: 'hint' }, 'Các chỉ tiêu A1, doanh thu, chi phí lấy tự động từ sổ sách. Chỉ nhập những khoản kế toán thuế phải điều chỉnh. Để trống = 0.'),
      TNDN_INPUTS.map(([title, fields]) => h('div', { style: 'margin-top:12px' }, h('b', null, title),
        h('div', { class: 'form-grid', style: 'margin-top:6px' }, fields.map(([k, label]) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label), numInput(k, k === 'g2' ? 'tự động' : '0')))))),
      h('div', { style: 'margin-top:12px' }, h('b', null, 'Thuế suất'),
        h('div', { class: 'form-grid', style: 'margin-top:6px' },
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, `Thuế suất áp dụng % (gợi ý ${data.thue_suat.goi_y}% theo doanh thu ${money(data.thue_suat.doanh_thu)})`),
            h('input', { class: 'inp num', type: 'number', min: 0, max: 20, step: 'any', value: nhap.thue_suat ?? '', placeholder: String(data.thue_suat.goi_y), 'aria-label': 'Thuế suất áp dụng', 'data-key': 'thue_suat', onchange: e => { if (e.target.value === '') delete nhap.thue_suat; else nhap.thue_suat = Number(e.target.value); recalc(); } })))),
      lossEditor())));
    if (data.canh_bao.length) out.push(h('div', { class: 'banner warn no-print' }, icon('warn', 18), h('span', null, h('ul', { style: 'margin:0 0 0 16px' }, data.canh_bao.map(w => h('li', null, w))))));
    out.push(h('section', { class: 'card pad' }, h('h3', { style: 'margin:0 0 8px' }, 'Phụ lục 03-1A/TNDN: Kết quả hoạt động sản xuất kinh doanh'),
      table([['Mã', r => r.ma], ['Chỉ tiêu', r => r.ten], ['Số tiền', r => money(r.gia_tri), true], ['Công thức', r => r.cong_thuc], ['Nguồn số liệu', r => r.nguon]], data.phu_luc_03_1a, r => [6, 12, 18, 22].includes(r.so))));
    out.push(h('section', { class: 'card pad' }, h('h3', { style: 'margin:0 0 8px' }, `Tờ khai quyết toán thuế TNDN năm ${nam} (mẫu 03/TNDN)`),
      table([['Mã', r => r.ma], ['Chỉ tiêu', r => r.ten], ['Số tiền', r => money(r.gia_tri), true], ['Công thức', r => r.cong_thuc]], data.bang, r => BOLD_TNDN.has(r.ma))));
    out.push(h('section', { class: 'card pad' }, h('h3', { style: 'margin:0 0 8px' }, 'Phụ lục 03-2/TNDN: Chuyển lỗ'),
      data.bang_03_2.length
        ? table([['Năm phát sinh lỗ', r => r.nam_lo], ['Số lỗ', r => money(r.so_lo), true], ['Đã chuyển các năm trước', r => money(r.da_chuyen_truoc), true], ['Chuyển kỳ này', r => money(r.chuyen_ky_nay), true], ['Còn được chuyển', r => money(r.con_lai), true], ['Hết hạn', r => (r.het_han ? 'Năm nay là năm cuối' : '')]], data.bang_03_2)
        : h('p', { class: 'hint' }, 'Không có khoản lỗ nào được chuyển vào năm này.'),
      data.lo_phat_sinh ? h('p', { style: 'margin-top:8px' }, `Năm ${nam} lỗ ${money(data.lo_phat_sinh)}: khoản này sẽ được chuyển sang các năm sau (tối đa 5 năm).`) : null));
    return out;
  }

  function lossEditor() {
    const list = Array.isArray(nhap.lo_dau_ky) ? nhap.lo_dau_ky : [];
    const sync = () => { nhap.lo_dau_ky = list; recalc(); };
    return h('div', { style: 'margin-top:12px' }, h('b', null, 'Lỗ các năm trước chưa có trong chương trình (nếu có)'),
      h('p', { class: 'hint' }, 'Chỉ nhập lỗ của các năm chưa nhập số liệu vào chương trình. Lỗ của năm đã có số liệu được lấy tự động.'),
      list.map((x, i) => h('div', { style: 'display:flex;gap:8px;align-items:end;margin-top:6px;flex-wrap:wrap' },
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Năm lỗ'), h('input', { class: 'inp', type: 'number', value: x.nam, style: 'width:100px', 'data-key': `lo-${i}-nam`, onchange: e => { x.nam = Number(e.target.value); sync(); } })),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Số lỗ'), h('input', { class: 'inp num', ...moneyProps(x.so_lo, () => {}), 'data-key': `lo-${i}-so`, onchange: e => { x.so_lo = Number(parseNum(e.target.value)); sync(); } })),
        h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Đã chuyển trước năm này'), h('input', { class: 'inp num', ...moneyProps(x.da_tru || 0, () => {}), 'data-key': `lo-${i}-da`, onchange: e => { x.da_tru = Number(parseNum(e.target.value)); sync(); } })),
        h('button', { class: 'btn sm', type: 'button', onclick: () => { list.splice(i, 1); sync(); } }, 'Xóa'))),
      h('div', { style: 'margin-top:8px' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { list.push({ nam: nam - 1, so_lo: 0, da_tru: 0 }); nhap.lo_dau_ky = list; draw(true); } }, 'Thêm khoản lỗ')));
  }

  function drawTncn() {
    const out = [];
    if (data.canh_bao.length) out.push(h('div', { class: 'banner warn no-print' }, icon('warn', 18), h('span', null, h('ul', { style: 'margin:0 0 0 16px' }, data.canh_bao.map(w => h('li', null, w))))));
    out.push(h('section', { class: 'card pad' }, h('h3', { style: 'margin:0 0 8px' }, `Phụ lục 05-1/BK-QTT-TNCN năm ${nam}`),
      h('p', { class: 'hint no-print' }, `Giảm trừ bản thân ${money(data.quy_tac.giam_tru_ban_than)} và mỗi người phụ thuộc ${money(data.quy_tac.giam_tru_phu_thuoc)} mỗi tháng (theo tháng cuối năm). Đánh dấu "Ủy quyền" cho nhân viên ủy quyền công ty quyết toán thay.`),
      h('div', { class: 'scroll-x' }, h('table', { class: 't', 'data-testid': 'qtt-05-1' },
        h('thead', null, h('tr', null, ['STT', 'Mã NV', 'Họ tên', 'MST', 'Tháng', 'Ủy quyền', 'Tổng TNCT [12]', 'Giảm trừ [17]', 'Từ thiện [18]', 'Bảo hiểm [19]', 'Hưu trí [20]', 'TN tính thuế [21]', 'Đã khấu trừ [22]', 'Phải nộp [24]', 'Nộp thừa [25]', 'Còn nộp [26]'].map((t, i) => h('th', { class: i > 5 ? 'num' : '' }, t)))),
        h('tbody', null, data.bang_ke_05_1.map(r => h('tr', null,
          h('td', null, r.stt), h('td', null, r.ma_nv), h('td', null, r.ho_ten), h('td', null, r.mst || '—'), h('td', { class: 'num' }, r.so_thang),
          h('td', null, h('input', { type: 'checkbox', checked: r.uy_quyen, 'aria-label': `Ủy quyền ${r.ma_nv}`, 'data-key': `uq-${r.ma_nv}`, onchange: e => { nhap.uy_quyen = { ...(nhap.uy_quyen || {}), [r.ma_nv]: e.target.checked }; recalc(); } })),
          h('td', { class: 'num' }, money(r.c12)), h('td', { class: 'num' }, money(r.c17)),
          h('td', { class: 'num' }, h('input', { class: 'inp num', ...moneyProps(r.c18 || '', () => {}), style: 'width:110px', 'aria-label': `Từ thiện ${r.ma_nv}`, 'data-key': `tt-${r.ma_nv}`, onchange: e => { nhap.tu_thien = { ...(nhap.tu_thien || {}), [r.ma_nv]: Number(parseNum(e.target.value)) || 0 }; recalc(); } })),
          h('td', { class: 'num' }, money(r.c19)),
          h('td', { class: 'num' }, h('input', { class: 'inp num', ...moneyProps(r.c20 || '', () => {}), style: 'width:110px', 'aria-label': `Hưu trí ${r.ma_nv}`, 'data-key': `ht-${r.ma_nv}`, onchange: e => { nhap.quy_huu_tri = { ...(nhap.quy_huu_tri || {}), [r.ma_nv]: Number(parseNum(e.target.value)) || 0 }; recalc(); } })),
          h('td', { class: 'num' }, money(r.c21)), h('td', { class: 'num' }, money(r.c22)), h('td', { class: 'num' }, money(r.c24)), h('td', { class: 'num' }, money(r.c25)), h('td', { class: 'num' }, money(r.c26)))))))));
    out.push(h('section', { class: 'card pad' }, h('h3', { style: 'margin:0 0 8px' }, `Tờ khai quyết toán thuế TNCN năm ${nam} (mẫu 05/QTT-TNCN)`),
      h('p', { style: 'margin-bottom:8px' }, `${data.don_vi.ten} · MST ${data.don_vi.mst || '(chưa nhập, xem Hệ thống › Thông tin đơn vị)'}`),
      table([['Mã', r => r.ma], ['Chỉ tiêu', r => r.ten], ['Giá trị', r => money(r.gia_tri), true], ['Công thức', r => r.cong_thuc]], data.chi_tieu, r => BOLD_QTT.has(r.so))));
    return out;
  }

  function draw(keepFocus) {
    // a redraw (after every recalculation) must not cost the user their place: keep the focused field, what was typed in it, its caret and the scroll position
    const a = keepFocus ? document.activeElement : null;
    const active = a?.getAttribute?.('data-key') || null;
    const typed = active && a.type !== 'checkbox' && 'value' in a ? a.value : null;
    const caret = typed !== null ? [a.selectionStart, a.selectionEnd] : null;
    const scrollY = window.scrollY;
    status.className = `chip ${data.trang_thai === 'da_ke_khai' ? 'ok' : data.da_luu ? '' : 'bad'}`;
    status.textContent = data.trang_thai === 'da_ke_khai' ? 'Đã kê khai' : data.da_luu ? 'Đã lưu nháp' : 'Chưa lưu';
    clear(body).append(...(isTndn ? drawTndn() : drawTncn()));
    if (active) {
      const el = body.querySelector(`[data-key="${CSS.escape(active)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        if (typed !== null && el.value !== typed) { el.value = typed; el.dataset.pending = '1'; }     // typed while the figures were being recalculated: not committed yet
        try { if (caret) el.setSelectionRange(caret[0], caret[1]); } catch { /* not a text input */ }
      }
    }
    window.scrollTo(0, scrollY);
  }
  // text typed into a field during a redraw has no native change event of its own: commit it when the field is left
  body.addEventListener('focusout', e => { const t = e.target; if (t?.dataset?.pending === '1') { delete t.dataset.pending; t.dispatchEvent(new Event('change', { bubbles: true })); } });

  page.append(
    printHead(isTndn ? 'Quyết toán thuế thu nhập doanh nghiệp (03/TNDN)' : 'Quyết toán thuế thu nhập cá nhân (05/QTT-TNCN)', () => `Năm tài chính ${year.value}`),
    h('div', { class: 'page-head no-print' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Kế toán thuế'),
      h('h1', null, isTndn ? 'Quyết toán thuế TNDN (03/TNDN)' : 'Quyết toán thuế TNCN (05/QTT-TNCN)')),
    h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Năm'), year), status,
    h('button', { class: 'btn', type: 'button', onclick: () => loadGuard() }, 'Tải lại'),
    h('button', { class: 'btn', type: 'button', onclick: () => save('nhap') }, icon('save', 16), 'Lưu nháp'),
    h('button', { class: 'btn', type: 'button', onclick: () => save('da_ke_khai') }, 'Đánh dấu đã kê khai'),
    h('button', { class: 'btn', type: 'button', onclick: exportXlsx }, icon('download', 16), 'Xuất Excel'),
    h('button', { class: 'btn', type: 'button', onclick: exportXml }, icon('download', 16), 'Xuất XML cho HTKK'),
    h('button', { class: 'btn', type: 'button', onclick: () => printPage() }, 'In')),
    h('div', { class: 'banner warn no-print' }, icon('warn', 18), h('span', null, 'Các chỉ tiêu theo mẫu của Thông tư 80/2021/TT-BTC, lập từ hướng dẫn công khai; chưa đối chiếu với HTKK. Hãy so sánh số liệu với HTKK trước khi nộp (file XML xuất ra cũng chưa được kiểm chứng với HTKK).')),
    body);
  // changing the year (or reloading) replaces what is on screen: ask first when there are unsaved adjustments
  const loadGuard = async () => {
    if (ctx.dirty() && !(await confirmBox('Các số liệu điều chỉnh đã nhập chưa được lưu. Tải lại sẽ mất chúng.', 'Tải lại'))) { year.value = String(nam); return; }
    dirty.clear();
    await load();
  };
  year.addEventListener('change', loadGuard);
  await load();
}
