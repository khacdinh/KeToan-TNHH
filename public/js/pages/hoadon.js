import { h, clear, fmt, fmtDate, toast, foldable } from '../ui.js';
import { icon } from '../icons.js';
import { post, lookup } from '../api.js';
import { creatableHint, canCreateAccounts, addToDatalist } from './catalogs.js';

const STATUS = {
  moi: ['ok', 'Mới'], da_co: ['plain', 'Đã ghi sổ'], trung: ['plain', 'Trùng file'], loi: ['bad', 'Lỗi'],
  da_nhap: ['ok', 'Đã nhập'], bo_qua: ['plain', 'Bỏ qua'],
};

/**
 * Nhập hóa đơn điện tử: pick the XML files downloaded from hoadondientu.gdt.gov.vn, see what each one is (purchase /
 * sale, already in the books or not), choose the accounts, and create the journal vouchers in one go.
 */
export async function hoaDonPage(page, ctx) {
  ctx.setTitle('Nhập hóa đơn điện tử');
  const accounts = await lookup('tk');
  const parents = new Set(accounts.map(a => a.tk_me).filter(Boolean));
  const leaves = accounts.filter(a => !parents.has(a.tk));
  const acctName = code => accounts.find(a => a.tk === code)?.ten_tk || '';
  const isAdmin = await canCreateAccounts();
  const onAcctCreated = a => { accounts.push(a); addToDatalist('hd-tk', a.tk, a.ten_tk); };
  let files = [];            // [{ name, xml }]
  let rows = [];             // preview rows
  const chosen = new Set();
  const rowTk = {};          // id -> account override
  const idOf = r => `${r.ban?.mst}|${r.ky_hieu}|${r.so}`;

  const acctInputs = {};
  const acct = (id, label, value) => {
    const inp = h('input', { class: 'inp', id, list: 'hd-tk', value, style: 'width:110px;font-weight:600' });
    acctInputs[id] = inp;
    // an account that does not exist yet: "Thêm mới" / F3 (administrators)
    const name = creatableHint(inp, 'tk', code => acctName(code), { cls: 'cname', canCreate: isAdmin, onCreated: onAcctCreated });
    return h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label), inp, name);
  };
  const val = id => document.getElementById(id)?.value.trim();

  const body = h('div', { style: 'display:flex;flex-direction:column;gap:12px' });
  const result = h('div');
  const fileInput = h('input', { type: 'file', accept: '.xml,.json,text/xml,application/xml,application/json', multiple: true, style: 'display:none', onchange: async e => {
    const list = [...e.target.files];
    addFiles(await Promise.all(list.map(async f => ({ name: f.name, xml: await f.text() }))));
    e.target.value = '';
    await preview();
  } });
  // files chosen in several rounds (or JSON pages pasted one by one) add up; the same name replaces the earlier one
  function addFiles(list) {
    for (const f of list) { files = files.filter(x => x.name !== f.name); files.push(f); }
  }
  let pasteNo = 0;
  const pasteBox = h('textarea', { class: 'inp', rows: 5, 'aria-label': 'Dán nội dung JSON hóa đơn từ cổng hóa đơn điện tử', style: 'width:100%;font-family:monospace;font-size:12px', placeholder: 'Dán JSON ở đây: {"datas":[{"nbmst":"…","khhdon":"…","shdon":…}], "total":…}' });
  async function readPasted() {
    const text = pasteBox.value.trim();
    if (!text) { toast('Chưa dán nội dung JSON', true); return; }
    addFiles([{ name: `JSON dán lần ${++pasteNo}`, xml: text }]);
    pasteBox.value = '';
    await preview();
  }
  function clearAll() { files = []; rows = []; chosen.clear(); clear(result); draw(); }

  async function preview(keepResult = false) {
    if (!keepResult) clear(result);
    if (!files.length) { draw(); return; }
    try {
      rows = await post('/api/hoa-don-dien-tu/xem-truoc', { files });
      chosen.clear();
      for (const r of rows) if (r.trang_thai === 'moi' && !r.xem_lai) chosen.add(idOf(r));   // adjustments: the user ticks them after checking
    } catch (ex) { toast(ex.message, true); rows = []; }
    draw();
  }

  async function importNow() {
    if (!chosen.size) { toast('Chưa chọn hóa đơn nào để nhập', true); return; }
    try {
      const dong = Object.fromEntries(Object.entries(rowTk).filter(([id, tk]) => chosen.has(id) && tk).map(([id, tk]) => [id, { tk }]));
      const r = await post('/api/hoa-don-dien-tu/nhap', { files, chon: [...chosen], dong, tk_mua: val('hd-tk-mua'), tk_tt_mua: val('hd-tt-mua'), tk_ban: val('hd-tk-ban'), tk_tt_ban: val('hd-tt-ban') });
      toast(`Đã nhập ${r.so_nhap} hóa đơn`);
      const warn = r.ket_qua.flatMap(k => (k.canh_bao || []).map(w => `HĐ ${k.so}: ${w}`));
      result.replaceChildren(h('div', { class: 'banner ok' }, icon('check', 18), h('span', null, `Đã tạo ${r.so_nhap} phiếu kế toán (PK). Mở từng phiếu để xem định khoản, sửa tài khoản nếu cần.`)),
        ...warn.map(w => h('div', { class: 'banner warn', style: 'margin-top:8px' }, icon('warn', 18), h('span', null, w))),
        h('table', { class: 't', style: 'margin-top:8px' }, h('tbody', null, r.ket_qua.filter(k => k.ct).map(k => h('tr', null,
          h('td', null, k.file), h('td', null, `HĐ ${k.so}`), h('td', null, h('a', { class: 'btn sm', href: `#/voucher/PK/${k.ct.id}` }, k.ct.so_ct)))))));
      await preview(true);      // the imported invoices now show as "Đã ghi sổ"; keep the result above
    } catch (ex) { toast(ex.message, true); }
  }

  function draw() {
    clear(body);
    if (!rows.length) {
      body.append(h('div', { class: 'empty', style: 'padding:24px' }, 'Chưa có hóa đơn. Bấm "Chọn file XML / JSON" hoặc dán JSON lấy từ trang tra cứu hóa đơn.'));
      return;
    }
    const count = k => rows.filter(r => r.trang_thai === k).length;
    const doan = rows.find(r => r.mst_doan)?.mst_doan;
    if (doan) body.append(h('div', { class: 'banner warn' }, icon('warn', 18), h('span', null, `Chưa khai mã số thuế công ty. Phần mềm lấy MST ${doan} (có trên mọi hóa đơn vừa chọn) làm MST công ty để biết mua vào hay bán ra. Nên khai MST ở Hệ thống › Thông tin đơn vị: tờ khai thuế cũng cần.`)));
    body.append(h('div', { class: 'hint' }, `${files.length} file · ${rows.length} hóa đơn: ${count('moi')} mới · ${count('da_co')} đã ghi sổ · ${count('trung')} trùng · ${count('bo_qua')} bỏ qua (hủy, bị thay thế…) · ${count('loi')} lỗi`));
    // selection controls: "select all" in the header and in a bar that stays on screen with the import button (a 500-invoice list used to need a scroll to the very end)
    const newIds = rows.filter(r => r.trang_thai === 'moi' && r.so).map(idOf);
    const mkAll = () => h('input', { type: 'checkbox', 'aria-label': 'Chọn tất cả hóa đơn mới', disabled: !newIds.length, onchange: e => {
      for (const i of newIds) { if (e.target.checked) chosen.add(i); else chosen.delete(i); }
      body.querySelectorAll('input[data-row]:not(:disabled)').forEach(c => { c.checked = e.target.checked; });
      syncSel();
    } });
    const allHead = mkAll(); const allBar = mkAll();
    const countEl = h('span', { role: 'status', style: 'font-weight:600' });
    const importBtn = h('button', { class: 'btn pri', type: 'button', title: 'Tick ít nhất một hóa đơn mới để nhập', onclick: importNow }, icon('check', 16), 'Nhập các hóa đơn đã chọn');
    function syncSel() {
      const n = newIds.filter(i => chosen.has(i)).length;
      for (const b of [allHead, allBar]) { b.checked = n === newIds.length && n > 0; b.indeterminate = n > 0 && n < newIds.length; }
      countEl.textContent = `Đã chọn ${n}/${newIds.length} hóa đơn mới`;
      importBtn.disabled = !n;
    }
    const tbody = h('tbody', null, rows.map(r => {
      const id = idOf(r);
      const isNew = r.trang_thai === 'moi';
      const [cls, label] = STATUS[r.trang_thai] || STATUS.loi;
      if (!r.so) return h('tr', null, h('td'), h('td', { colspan: 9 }, h('b', null, r.file), ' · ', h('span', { style: 'color:var(--bad)' }, r.ghi_chu)));
      const tkInput = h('input', { class: 'cin', list: 'hd-tk', placeholder: r.huong === 'ban' ? val('hd-tk-ban') || '5113' : val('hd-tk-mua') || '6428', value: rowTk[id] || '', style: 'width:90px',
        disabled: !isNew, title: 'Để trống: dùng tài khoản mặc định ở trên', oninput: e => { rowTk[id] = e.target.value.trim(); } });
      const tkHint = isNew ? creatableHint(tkInput, 'tk', code => acctName(code), { canCreate: isAdmin, onCreated: onAcctCreated }) : null;
      return h('tr', null,
        h('td', null, h('input', { type: 'checkbox', 'data-row': '1', checked: chosen.has(id), disabled: !isNew, 'aria-label': `Chọn hóa đơn ${r.so}`, onchange: e => { if (e.target.checked) chosen.add(id); else chosen.delete(id); syncSel(); } })),
        h('td', null, h('span', { class: `chip ${r.huong === 'ban' ? 'warn' : 'ok'}` }, r.huong === 'ban' ? 'Bán ra' : r.huong === 'mua' ? 'Mua vào' : '?')),
        h('td', { style: 'white-space:nowrap' }, h('b', null, r.so), h('div', { class: 'hint' }, `${r.mau}${r.ky_hieu} · ${fmtDate(r.ngay)}`)),
        h('td', null, r.doi_tac?.ten, h('div', { class: 'hint' }, `MST ${r.doi_tac?.mst || '—'}${r.doi_tuong_moi ? ' · tạo đối tượng mới' : ` · ${r.ma_dt}`}`)),
        h('td', { style: 'max-width:220px' }, r.mat_hang),
        h('td', { class: 'num' }, fmt(r.tong_tien), h('div', { class: 'hint' }, r.nhom.map(g => g.text).join(', '))),
        h('td', { class: 'num' }, fmt(r.tong_thue)),
        h('td', { class: 'num', style: 'font-weight:600' }, fmt(r.tong_tt)),
        h('td', null, tkInput, tkHint),
        h('td', null, h('span', { class: `chip ${cls}` }, label), r.ghi_chu ? h('div', { class: 'hint', style: 'max-width:200px' }, r.ghi_chu) : null));
    }));
    body.append(h('div', { class: 'sticky-bar' }, h('label', { class: 'chk', style: 'min-height:0' }, allBar, 'Chọn tất cả'), countEl, h('span', { class: 'spacer' }), importBtn),
      h('section', { class: 'card', style: 'overflow:hidden' }, h('div', { class: 'scroll-x scroll-y' }, h('table', { class: 't', style: 'min-width:1100px' },
      h('thead', null, h('tr', null, h('th', { style: 'width:32px' }, allHead), ['Loại', 'Số HĐ', 'Đối tác', 'Mặt hàng'].map(t => h('th', null, t)),
        h('th', { class: 'num' }, 'Tiền hàng'), h('th', { class: 'num' }, 'Thuế GTGT'), h('th', { class: 'num' }, 'Tổng thanh toán'), h('th', null, 'TK (Nợ CP / Có DT)'), h('th', null, 'Trạng thái'))),
      tbody))));
    syncSel();
  }

  // the default accounts are set once and rarely changed: one line "Mua vào: Nợ 6428 / Có 331 · Bán ra: …"
  const av = id => acctInputs[id]?.value.trim() || '';
  const fold = foldable({
    key: 'fold:hoadon:tk', editText: 'Đổi tài khoản mặc định', label: 'Tài khoản hạch toán mặc định',
    items: () => [['Mua vào', `Nợ ${av('hd-tk-mua')} / Có ${av('hd-tt-mua')}`], ['Bán ra', `Có ${av('hd-tk-ban')} / Nợ ${av('hd-tt-ban')}`], ['Thuế GTGT', 'Nợ 1331 (mua vào) · Có 33311 (bán ra)']],
  });
  page.append(
    h('datalist', { id: 'hd-tk' }, leaves.map(a => h('option', { value: a.tk }, a.ten_tk))),
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Mua hàng, bán hàng › Hóa đơn điện tử'),
      h('h1', { style: 'font-size:24px' }, 'Nhập hóa đơn điện tử (XML / JSON)'),
      h('div', { class: 'hint' }, 'Tải file XML hóa đơn ở hoadondientu.gdt.gov.vn (Tra cứu hóa đơn › tải XML; giải nén nếu là file .zip), chọn nhiều file một lúc; hoặc dán JSON của trang tra cứu (xem hướng dẫn bên dưới). Hóa đơn đã hủy, đã bị thay thế được bỏ qua. Phần mềm tự nhận biết hóa đơn mua vào hay bán ra theo mã số thuế công ty, bỏ qua hóa đơn đã ghi sổ, tạo đối tượng mới nếu chưa có, và lập phiếu kế toán (PK) kèm bút toán thuế GTGT.')),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'btn', type: 'button', onclick: clearAll }, 'Xóa danh sách'),
        h('button', { class: 'btn pri', type: 'button', onclick: () => fileInput.click() }, icon('plus', 16), 'Chọn file XML / JSON')), fileInput),
    h('details', { class: 'card pad' },
      h('summary', { style: 'cursor:pointer;font-weight:600' }, 'Cổng hóa đơn chỉ cho xem, không cho tải? Dán JSON'),
      h('ol', { class: 'hint', style: 'margin:8px 0;padding-left:18px;line-height:1.6' },
        h('li', null, 'Mở hoadondientu.gdt.gov.vn › Tra cứu › Tra cứu hóa đơn, chọn tab mua vào hoặc bán ra, chọn ngày rồi bấm Tìm kiếm.'),
        h('li', null, 'Nhấn F12 › tab Network (Mạng), bấm Tìm kiếm lại. Bấm dòng có tên bắt đầu bằng "purchase?" (mua vào) hoặc "sold?" (bán ra).'),
        h('li', null, 'Sang tab Response (Phản hồi), bấm vào nội dung, Ctrl+A, Ctrl+C, rồi dán vào ô dưới và bấm Đọc JSON. Nhiều trang kết quả thì dán từng trang.'),
        h('li', null, 'Hoặc chuột phải dòng đó › Save response as / Lưu phản hồi thành file .json rồi chọn file bằng nút "Chọn file XML / JSON".')),
      pasteBox,
      h('div', { style: 'display:flex;justify-content:flex-end;margin-top:8px' }, h('button', { class: 'btn pri', type: 'button', onclick: readPasted }, icon('check', 16), 'Đọc JSON'))),
    fold.summary, fold.attach(h('section', { class: 'card pad' }, h('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:10px' }, h('h2', { style: 'font-size:15px;flex:1' }, 'Tài khoản hạch toán mặc định'), fold.closeBtn),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start' },
        acct('hd-tk-mua', 'Mua vào: Nợ (chi phí, vật tư…)', '6428'), acct('hd-tt-mua', 'Mua vào: Có (thanh toán)', '331'),
        acct('hd-tk-ban', 'Bán ra: Có (doanh thu)', '5113'), acct('hd-tt-ban', 'Bán ra: Nợ (thu tiền)', '131')),
      h('div', { class: 'hint', style: 'margin-top:8px' }, 'Thuế GTGT tự hạch toán: mua vào Nợ 1331, bán ra Có 33311. Có thể đổi tài khoản Nợ chi phí / Có doanh thu cho từng hóa đơn ở cột "TK" (ví dụ 621 cho vật tư công trình). Mua vào trả tiền mặt (Có 1111) từ 5 triệu đồng sẽ không được khấu trừ thuế.'))),
    result, body);
  draw();
}
