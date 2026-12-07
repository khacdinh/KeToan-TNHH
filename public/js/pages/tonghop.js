import { h, clear, fmt, toast, moneyProps, wordsBar, nameHint, confirmBox } from '../ui.js';
import { icon } from '../icons.js';
import { get, post, lookup, qs } from '../api.js';
import { creatableHint, addToDatalist } from './catalogs.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const monthDefault = year => { const n = new Date(); return n.getFullYear() === year ? Math.max(1, n.getMonth()) : 12; };

// state of one month-end step, as GET /api/tong-hop/trang-thai reports it (plus 'loi' when the last run on this screen failed)
const STATE = {
  xong: ['ok', 'Xong'], tu_dong: ['plain', 'Tự động'], khong_can: ['plain', 'Không cần'],
  chua: ['warn', 'Chưa chạy'], can_chay_lai: ['warn', 'Cần chạy lại'], loi: ['bad', 'Lỗi'],
};

/**
 * "Tổng hợp cuối kỳ" as a guided close of one month: on the left the seven steps in the order they must run with their state,
 * in the middle one card per step (then the year-end functions), on the right the month's figures and the one-click run.
 */
export async function tongHopPage(page, ctx) {
  const nam = ctx.state.year;
  const [currencies, products] = await Promise.all([lookup('tte'), lookup('sp')]);
  const foreign = currencies.filter(c => c.ma_tte !== 'VND');
  const st = { thang: Number(ctx.params.thang) || monthDefault(nam), kieu: ctx.params.kieu === 'Q' ? 'Q' : 'M' };
  const vatKy = () => (st.kieu === 'Q' ? Math.ceil(st.thang / 3) : st.thang);
  const ky = () => `${String(st.thang).padStart(2, '0')}/${nam}`;
  const out = {};          // step id -> result container
  const failed = {};       // step id -> true when its last run on this screen failed
  let status = null;       // last answer of /api/tong-hop/trang-thai

  // ---------- results and running
  const show = (id, node) => { out[id].replaceChildren(node); };
  const resultLine = (r, extra) => {
    const parts = [];
    if (r.thong_bao) parts.push(r.thong_bao);
    if (r.tong !== undefined && !r.thong_bao) parts.push(`Tổng ${fmt(r.tong)}`);
    if (extra) parts.push(extra);
    return h('div', { class: `banner ${r.thong_bao ? '' : 'ok'}`, role: 'status', style: 'margin-top:4px' }, icon(r.thong_bao ? 'warn' : 'check', 18),
      h('span', null, parts.join(' · ') || 'Hoàn tất'), r.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${r.ct.id}` }, `Xem ${r.ct.so_ct}`) : null);
  };
  const run = async (id, fn, { posts = true } = {}) => {
    try { show(id, await fn()); delete failed[id]; } catch (ex) {
      failed[id] = true;
      show(id, h('div', { class: 'banner bad', style: 'margin-top:4px' }, icon('warn', 18), h('span', null, ex.message)));
      toast(ex.message, true);
    }
    if (posts) await refresh();
  };
  // actions that post to the books ask first (each can be re-run, but a wrong click should not cost a re-run)
  const sure = (msg, label, fn) => async () => { if (await confirmBox(typeof msg === 'function' ? msg() : msg, label)) return fn(); };
  const btn = (label, onclick, primary = true) => h('button', { class: `btn${primary ? ' pri' : ''}`, type: 'button', onclick }, label);
  const chip = state => { const [cls, text] = STATE[state] || STATE.chua; return h('span', { class: `chip ${cls}` }, state === 'xong' ? icon('check', 12, 2.6) : null, text); };

  // ---------- one card per step
  const cards = {};
  const stateSlot = {};
  const card = (id, no, title, desc, controls, buttons) => {
    out[id] = h('div');
    stateSlot[id] = h('span', { style: 'display:inline-flex;gap:8px;align-items:center' });
    cards[id] = h('section', { class: 'card pad step-card', id: `buoc-${id}`, tabindex: '-1', 'aria-labelledby': `buoc-${id}-t` },
      h('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px' },
        no ? h('span', { class: 'step-no', 'aria-hidden': 'true' }, no) : null,
        h('h2', { id: `buoc-${id}-t`, style: 'font-size:16px;flex:1 1 200px' }, no ? `Bước ${no}. ${title}` : title), stateSlot[id]),
      h('div', { class: 'hint' }, desc),
      controls.length || buttons.length ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end' }, ...controls, ...buttons) : null,
      out[id]);
    return cards[id];
  };

  const cost = card('gia_von', 1, 'Tính giá vốn hàng xuất', 'Bình quân gia quyền cuối tháng cho phiếu xuất, hóa đơn bán hàng và hàng bán trả lại. Tự tính lại mỗi khi lưu chứng từ kho; dùng nút này khi sửa tồn đầu kỳ hoặc dữ liệu cũ.', [],
    [btn(`Tính lại giá vốn năm ${nam}`, () => run('gia_von', async () => { const r = await post('/api/inventory/cost', { nam }); return resultLine({}, `Cập nhật ${r.dong_cap_nhat} dòng, ${r.chung_tu} chứng từ`); }), false)]);

  const kh = card('khau_hao', 2, 'Khấu hao TSCĐ', 'Khấu hao đường thẳng theo tháng; tạo chứng từ tự động Nợ chi phí / Có hao mòn. Chạy lại để thay thế kết quả cùng tháng.', [],
    [btn('Tính khấu hao', () => run('khau_hao', async () => { const r = await post('/api/tong-hop/khau-hao', { nam, thang: st.thang }); return resultLine(r, r.so_tai_san ? `${r.so_tai_san} tài sản` : ''); })),
      h('a', { class: 'btn', href: '#/rep/bang-khau-hao' }, 'Bảng khấu hao'), h('a', { class: 'btn', href: '#/ts' }, 'Tài sản cố định')]);

  const pb = card('phan_bo', 3, 'Phân bổ công cụ dụng cụ', 'Phân bổ đều chi phí trả trước sang chi phí; tạo chứng từ tự động Nợ chi phí / Có 242.', [],
    [btn('Phân bổ', () => run('phan_bo', async () => { const r = await post('/api/tong-hop/phan-bo', { nam, thang: st.thang }); return resultLine(r, r.so_cong_cu ? `${r.so_cong_cu} công cụ` : ''); })),
      h('a', { class: 'btn', href: '#/rep/bang-phan-bo' }, 'Bảng phân bổ'), h('a', { class: 'btn', href: '#/ccdc' }, 'Công cụ dụng cụ')]);

  const luong = card('luong', 4, 'Tính lương, bảo hiểm, thuế TNCN', 'Tính bảng lương theo bảng chấm công và hạch toán chi phí, bảo hiểm, thuế TNCN phải nộp, lương phải trả. Nhập chấm công ở màn hình bảng lương.', [],
    [h('a', { class: 'btn pri', href: '#/luong', onclick: e => { e.preventDefault(); ctx.nav(`#/luong?thang=${st.thang}`); } }, 'Mở bảng lương'), h('a', { class: 'btn', href: '#/cat-nv' }, 'Danh sách nhân viên')]);

  // giá thành needs the work-in-progress balances per product
  const ddRows = [];
  const ddBody = h('tbody');
  const drawDd = () => {
    clear(ddBody);
    ddRows.forEach((r, i) => ddBody.append(h('tr', null,
      h('td', null, (() => {
        const inp = h('input', { class: 'cin', list: 'tt-sp', value: r.ma_sp, placeholder: 'Mã sản phẩm', 'aria-label': `Mã sản phẩm dở dang, dòng ${i + 1}`, oninput: e => { r.ma_sp = e.target.value.trim().toUpperCase(); } });
        return [inp, creatableHint(inp, 'sp', code => products.find(p => p.ma_sp === code.toUpperCase())?.ten_sp, { onCreated: p => { products.push(p); addToDatalist('tt-sp', p.ma_sp, p.ten_sp); } })];
      })()),
      h('td', null, h('input', { class: 'cin num', ...moneyProps(r.dd_dau, v => { r.dd_dau = v; }), placeholder: 'Dở dang đầu kỳ', 'aria-label': `Dở dang đầu kỳ, dòng ${i + 1}` })),
      h('td', null, h('input', { class: 'cin num', ...moneyProps(r.dd_cuoi, v => { r.dd_cuoi = v; }), placeholder: 'Dở dang cuối kỳ', 'aria-label': `Dở dang cuối kỳ, dòng ${i + 1}` })),
      h('td', null, h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Xóa dòng', onclick: () => { ddRows.splice(i, 1); drawDd(); } }, icon('x', 12, 2.4))))));
  };
  const loadDd = async () => {
    ddRows.length = 0;
    for (const d of await get(`/api/gia-thanh/dang-do?nam=${nam}&thang=${st.thang}`)) ddRows.push({ ma_sp: d.ma_sp, dd_dau: d.dd_dau, dd_cuoi: d.dd_cuoi });
    drawDd();
  };
  const costTable = r => h('div', { class: 'scroll-x' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, ['Sản phẩm, công trình', 'Dở dang đầu', 'CP NVL (621)', 'CP nhân công (622)', 'CP máy thi công (623)', 'CP chung (627)', 'Dở dang cuối', 'Giá thành', 'Số lượng', 'Giá thành đơn vị'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
    h('tbody', null, r.rows.map(x => h('tr', null, h('td', { style: 'font-weight:600' }, x.ma_sp), [x.dd_dau, x.cp_621, x.cp_622, x.cp_623, x.cp_627, x.dd_cuoi, x.gia_thanh, x.so_luong, x.gia_don_vi].map(n => h('td', { class: 'num' }, fmt(n))))),
      r.rows.length ? null : h('tr', null, h('td', { colspan: 10, class: 'empty' }, 'Không có chi phí sản xuất (621, 622, 623, 627) trong tháng')))));
  const gt = card('gia_thanh', 5, 'Tính giá thành sản phẩm, công trình', 'Kết chuyển chi phí 621, 622, 623, 627 vào TK 154 theo sản phẩm hoặc công trình (chi phí đã gắn công trình được kết chuyển thẳng; chi phí chưa gắn công trình phân bổ theo NVL và nhân công trực tiếp) rồi tính giá phiếu nhập thành phẩm (TP). Nhập chi phí dở dang nếu có.', [],
    [btn('Xem trước', () => run('gia_thanh', async () => costTable(await post('/api/tong-hop/gia-thanh', { nam, thang: st.thang, dang_do: ddRows, preview: true })), { posts: false }), false),
      btn('Tính giá thành', () => run('gia_thanh', async () => { const r = await post('/api/tong-hop/gia-thanh', { nam, thang: st.thang, dang_do: ddRows }); return h('div', null, resultLine({ ct: r.ct }, `Giá thành ${fmt(r.tong_gia_thanh)} · ${r.so_phieu_nhap_tp} phiếu nhập TP được định giá`), costTable(r)); }))]);
  gt.insertBefore(h('details', null, h('summary', { style: 'cursor:pointer;font-size:13px;font-weight:500;color:var(--ink2)' }, 'Chi phí dở dang đầu kỳ / cuối kỳ theo sản phẩm'),
    h('div', { class: 'scroll-x', style: 'margin-top:8px' }, h('datalist', { id: 'tt-sp' }, products.map(p => h('option', { value: p.ma_sp }, p.ten_sp))),
      h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Sản phẩm'), h('th', { class: 'num' }, 'Dở dang đầu kỳ'), h('th', { class: 'num' }, 'Dở dang cuối kỳ'), h('th'))), ddBody),
      h('button', { class: 'btn sm', type: 'button', style: 'margin:8px 0', onclick: () => { ddRows.push({ ma_sp: '', dd_dau: '', dd_cuoi: '' }); drawDd(); } }, icon('plus', 14), 'Thêm sản phẩm dở dang'))), out.gia_thanh);

  // ---- VAT offset (Dr 33311 / Cr 1331) for the VAT period of the chosen month
  const vatBody = preview => ({ nam, kieu: st.kieu, ky: vatKy(), preview });
  const vatResult = r => h('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:4px' },
    h('div', { class: `banner ${r.thong_bao ? '' : 'ok'}` }, icon(r.thong_bao ? 'warn' : 'check', 18),
      h('span', null, `${r.thong_bao ? `${r.thong_bao} · ` : ''}Đầu ra ${fmt(r.thue_dau_ra)} · đầu vào ${fmt(r.thue_dau_vao)} ${r.khong_khau_tru ? `· không được khấu trừ, tính vào chi phí ${fmt(r.khong_khau_tru)} ` : ''}· khấu trừ ${fmt(r.khau_tru)} · còn phải nộp ${fmt(r.phai_nop)} · chuyển kỳ sau ${fmt(r.chuyen_ky_sau)}`),
      r.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${r.ct.id}` }, `Xem ${r.ct.so_ct}`) : null),
    h('div', { class: 'hint' }, 'Số còn phải nộp phải bằng chỉ tiêu [40], số chuyển kỳ sau bằng [43] của tờ khai 01/GTGT cùng kỳ. Nếu khác, xem cảnh báo đối chiếu trên tờ khai.'));
  const vatCard = card('khau_tru', 6, 'Khấu trừ thuế GTGT', 'Bù trừ thuế GTGT đầu vào được khấu trừ (TK 133) với thuế GTGT đầu ra (TK 33311) cuối kỳ kê khai: Nợ 33311 / Có 1331. Chạy sau khi nhập đủ hóa đơn của kỳ; chạy lại để thay thế.', [],
    [btn('Xem trước', () => run('khau_tru', async () => vatResult(await post('/api/tong-hop/khau-tru-gtgt', vatBody(true))), { posts: false }), false),
      btn('Khấu trừ', sure(() => `Khấu trừ thuế GTGT ${st.kieu === 'Q' ? 'quý' : 'tháng'} ${vatKy()}/${nam}?\n\nGhi Nợ 33311 / Có 1331; chứng từ khấu trừ của kỳ này (nếu đã có) sẽ được thay thế. Chạy sau khi nhập đủ hóa đơn của kỳ.`, 'Khấu trừ', () => run('khau_tru', async () => vatResult(await post('/api/tong-hop/khau-tru-gtgt', vatBody(false)))))),
      h('a', { class: 'btn', href: '#/tokhai' }, 'Tờ khai 01/GTGT')]);

  const kcResult = r => h('div', { style: 'margin-top:4px;display:flex;flex-direction:column;gap:8px' },
    h('div', { class: `banner ${r.thong_bao ? '' : 'ok'}` }, icon(r.thong_bao ? 'warn' : 'check', 18), h('span', null, r.thong_bao || `Doanh thu ${fmt(r.doanh_thu)} · Chi phí ${fmt(r.chi_phi)} · ${r.loi_nhuan >= 0 ? 'Lãi' : 'Lỗ'} ${fmt(Math.abs(r.loi_nhuan))}`),
      r.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${r.ct.id}` }, `Xem ${r.ct.so_ct}`) : null),
    r.dong ? h('div', { class: 'scroll-x' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Nợ'), h('th', null, 'Có'), h('th', null, 'Diễn giải'), h('th', { class: 'num' }, 'Số tiền'))),
      h('tbody', null, r.dong.map(d => h('tr', null, h('td', { style: 'font-weight:600' }, d.tk_no), h('td', { style: 'font-weight:600' }, d.tk_co), h('td', null, d.dien_giai), h('td', { class: 'num' }, fmt(d.tien_nt))))))) : null);
  const closeCard = card('ket_chuyen', 7, 'Kết chuyển cuối kỳ (khóa sổ tháng)', 'Kết chuyển giảm trừ doanh thu, doanh thu, chi phí sang TK 911 và lãi/lỗ sang TK 4212. Chạy lại để thay thế kết quả cùng tháng.', [],
    [btn('Xem trước', () => run('ket_chuyen', async () => kcResult(await post('/api/tong-hop/ket-chuyen', { nam, thang: st.thang, preview: true })), { posts: false }), false),
      btn('Kết chuyển', sure(() => `Kết chuyển tháng ${ky()} sang TK 911 và 4212?\n\nChứng từ kết chuyển của tháng này (nếu đã có) sẽ được thay thế. Nên bấm Xem trước trước khi kết chuyển.`, 'Kết chuyển', () => run('ket_chuyen', async () => kcResult(await post('/api/tong-hop/ket-chuyen', { nam, thang: st.thang })))))]);

  // ---------- year-end functions (not part of the monthly progress)
  const rateInputs = {};
  const fxDate = h('input', { class: 'inp', type: 'date', value: `${nam}-12-31`, 'aria-label': 'Đánh giá tại ngày' });
  const fxBody = preview => ({ nam, den_ngay: fxDate.value, rates: Object.fromEntries(Object.entries(rateInputs).map(([k, el]) => [k, Number(el.value)])), preview });
  const fxResult = r => h('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:4px' }, r.ket_qua.map(k => h('div', { class: `banner ${k.so_dong ? 'ok' : ''}` }, icon('check', 18),
    h('span', null, `${k.ma_tte} @ ${fmt(k.ty_gia)}: ${k.so_dong} dòng · lãi ${fmt(k.lai)} · lỗ ${fmt(k.lo)}`), k.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${k.ct.id}` }, `Xem ${k.ct.so_ct}`) : null)));
  const fx = card('fx', null, 'Chênh lệch tỷ giá cuối kỳ', 'Đánh giá lại số dư ngoại tệ của các tài khoản theo dõi ngoại tệ (tiền, phải thu, phải trả) tại tỷ giá cuối kỳ; chênh lệch ghi vào TK 413.',
    [h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Đánh giá tại ngày'), fxDate),
      ...foreign.map(c => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, `Tỷ giá ${c.ma_tte}`), (rateInputs[c.ma_tte] = h('input', { class: 'inp num', type: 'number', step: 'any', value: c.ty_gia, style: 'width:120px' }))))],
    [btn('Xem trước', () => run('fx', async () => fxResult(await post('/api/tong-hop/chenh-lech-ty-gia', fxBody(true))), { posts: false }), false),
      btn('Thực hiện', sure(() => `Ghi chênh lệch tỷ giá đánh giá đến ngày ${fxDate.value}?\n\nChứng từ chênh lệch tỷ giá cùng kỳ (nếu đã có) sẽ được thay thế.`, 'Thực hiện', () => run('fx', async () => fxResult(await post('/api/tong-hop/chenh-lech-ty-gia', fxBody(false))))))]);

  let citAmount = '';
  const citInput = h('input', { class: 'inp num', style: 'width:170px', 'aria-label': 'Số thuế TNDN của năm', ...moneyProps('', v => { citAmount = v; }) });
  const setCit = v => { citAmount = Math.round(Number(v) || 0); citInput.value = new Intl.NumberFormat('vi-VN').format(citAmount); };
  const citBody = preview => ({ nam, so_thue: Number(citAmount) || 0, preview });
  const citResult = r => h('div', { class: `banner ${r.thong_bao ? '' : 'ok'}`, style: 'margin-top:4px' }, icon(r.thong_bao ? 'warn' : 'check', 18),
    h('span', null, `${r.thong_bao ? `${r.thong_bao} · ` : ''}Thuế TNDN năm ${fmt(r.so_thue)} · đã hạch toán ${fmt(r.da_hach_toan)} · ${r.chenh_lech >= 0 ? 'ghi thêm' : 'ghi giảm'} ${fmt(Math.abs(r.chenh_lech))}`),
    r.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${r.ct.id}` }, `Xem ${r.ct.so_ct}`) : null);
  const citCard = card('cit', null, 'Hạch toán chi phí thuế TNDN năm', 'Ghi Nợ 8211 / Có 3334 (hoặc ghi giảm) để chi phí thuế TNDN cả năm bằng số thuế trên tờ khai 03/TNDN. Ngày 31/12; chạy trước khi kết chuyển tháng 12, chạy lại để thay thế.',
    [h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Số thuế TNDN của năm'), citInput)],
    [btn('Lấy từ 03/TNDN', () => run('cit', async () => {
      const q = await get(`/api/quyet-toan/tndn?nam=${nam}`);
      setCit(q.chi_tieu?.E ?? 0);
      return h('div', { class: 'hint', style: 'margin-top:4px' }, `Chỉ tiêu [E] trên tờ khai 03/TNDN năm ${nam}: ${fmt(q.chi_tieu?.E ?? 0)}. Kiểm tra rồi bấm Hạch toán.`);
    }, { posts: false }), false),
    btn('Xem trước', () => run('cit', async () => citResult(await post('/api/tong-hop/thue-tndn', citBody(true))), { posts: false }), false),
    btn('Hạch toán', sure(() => `Hạch toán chi phí thuế TNDN năm ${nam} với số thuế ${fmt(citAmount)}?\n\nGhi Nợ 8211 / Có 3334 ngày 31/12; chứng từ cũ của năm (nếu có) sẽ được thay thế.`, 'Hạch toán', () => run('cit', async () => citResult(await post('/api/tong-hop/thue-tndn', citBody(false)))))),
    h('a', { class: 'btn', href: '#/quyettoan/tndn' }, 'Tờ khai 03/TNDN')]);

  const csdGhiDe = h('input', { type: 'checkbox' });
  const csdResult = r => h('div', { style: 'margin-top:4px;display:flex;flex-direction:column;gap:8px' },
    h('div', { class: `banner ${r.can_doi ? 'ok' : 'warn'}` }, icon(r.can_doi ? 'check' : 'warn', 18), h('span', null,
      `${r.dong ? 'Xem trước' : 'Đã chuyển'} số dư năm ${r.nam} sang đầu năm ${r.nam_moi}: ${r.so_dong} dòng số dư (Nợ ${fmt(r.tong_no)} · Có ${fmt(r.tong_co)}${r.can_doi ? ', cân đối' : ', CHƯA cân đối'}), `
      + `${r.so_ton_kho} dòng tồn kho, lợi nhuận năm ${r.nam} ${fmt(r.lai_nam_truoc)} chuyển vào TK 4211.${r.da_co_so_du ? ` Năm ${r.nam_moi} đã có số dư: phải chọn "Ghi đè".` : ''}${r.sao_luu ? ' Đã sao lưu dữ liệu trước khi chuyển.' : ''}`),
      r.dong ? null : h('a', { class: 'btn sm', href: '#/opening' }, 'Xem số dư đầu kỳ')),
    r.dong ? h('div', { class: 'scroll-x', style: 'max-height:260px;overflow:auto' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', null, 'TK'), h('th', null, 'Đối tượng'), h('th', { class: 'num' }, 'Dư Nợ'), h('th', { class: 'num' }, 'Dư Có'))),
      h('tbody', null, r.dong.map(d => h('tr', null, h('td', { style: 'font-weight:600' }, d.tk), h('td', null, d.ma_dt), h('td', { class: 'num' }, fmt(d.du_no)), h('td', { class: 'num' }, fmt(d.du_co))))))) : null);
  const csdCard = card('csd', null, `Chuyển số dư sang năm ${nam + 1}`, `Lấy số dư cuối năm ${nam} của từng tài khoản (theo đối tượng công nợ, ngoại tệ) và tồn kho làm số dư đầu năm ${nam + 1}; lợi nhuận năm nay (4212) chuyển sang lợi nhuận năm trước (4211). Chỉ làm được khi đã kết chuyển tháng 12. Có sao lưu trước khi ghi.`,
    [h('label', { class: 'chk' }, csdGhiDe, `Ghi đè số dư đầu năm ${nam + 1} nếu đã có`)],
    [btn('Xem trước', () => run('csd', async () => csdResult(await post('/api/opening/chuyen-so-du', { nam, preview: true })), { posts: false }), false),
      btn('Chuyển số dư', sure(() => `Chuyển số dư cuối năm ${nam} sang đầu năm ${nam + 1}?${csdGhiDe.checked ? `\n\nĐÃ CHỌN GHI ĐÈ: số dư đầu năm ${nam + 1} đang có sẽ bị thay bằng số dư mới.` : ''}\n\nPhần mềm tự sao lưu dữ liệu trước khi ghi.`, 'Chuyển số dư', () => run('csd', async () => csdResult(await post('/api/opening/chuyen-so-du', { nam, ghi_de: csdGhiDe.checked })))))]);

  // ---------- left rail: the steps, their state and the progress of the month
  const rail = h('nav', { class: 'card close-rail', 'aria-label': 'Các bước cuối tháng' });
  let current = 'gia_von';          // the step card the user is looking at
  const markCurrent = id => {
    current = id;
    for (const el of rail.querySelectorAll('[data-ma]')) {
      const on = el.dataset.ma === id;
      el.classList.toggle('current', on);
      if (on) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    }
    for (const [k, c] of Object.entries(cards)) c.classList.toggle('current', k === id);
  };
  let shown = false;
  let picked = null;                 // a step chosen in the rail (kept while the page sits at its very bottom)
  let spyLock = 0;                   // after a click in the rail, the smooth scroll must not move the highlight on the way
  const goTo = id => {
    markCurrent(id);
    picked = id;
    spyLock = Date.now() + 900;
    cards[id]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    cards[id]?.focus({ preventScroll: true });
  };
  // scroll-spy: the current step is the last card whose top has passed a reading line near the top of the window
  const spy = () => {
    // while the page is still being built it is not in the document yet; once shown and then gone, the page was left
    if (!document.contains(page)) { if (shown) window.removeEventListener('scroll', onScroll); return; }
    shown = true;
    if (Date.now() < spyLock) return;
    const line = Math.min(200, window.innerHeight * 0.25);
    let id = Object.keys(cards)[0];
    for (const [k, c] of Object.entries(cards)) if (c.getBoundingClientRect().top <= line) id = k;
    // at the very bottom the last cards can never reach the line: a step picked in the rail stays picked while it is on screen
    const atBottom = window.innerHeight + window.scrollY >= document.scrollingElement.scrollHeight - 4;
    if (!atBottom) picked = null;
    const r = picked && cards[picked]?.getBoundingClientRect();
    if (atBottom && r && r.top < window.innerHeight && r.bottom > 0) { if (current !== picked) markCurrent(picked); return; }
    if (id !== current) markCurrent(id);
  };
  let spyTimer = 0;                  // a short timer, not requestAnimationFrame: animation frames pause in a background window
  const onScroll = () => { if (!spyTimer) spyTimer = setTimeout(() => { spyTimer = 0; spy(); }, 60); };
  window.addEventListener('scroll', onScroll, { passive: true });
  const stepState = b => (failed[b.ma] ? 'loi' : b.trang_thai);
  function drawRail() {
    const s = status;
    const done = s ? s.so_xong : 0; const total = s ? s.tong : 7;
    const next = s?.buoc.find(b => ['chua', 'can_chay_lai'].includes(stepState(b)) || stepState(b) === 'loi');
    rail.replaceChildren(
      h('div', { style: 'display:flex;align-items:baseline;justify-content:space-between;gap:8px' }, h('span', { style: 'font-weight:600' }, `Tiến độ tháng ${ky()}`), h('b', null, `${done} / ${total}`)),
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': `Đã xong ${done} trên ${total} bước`, 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done) },
        h('span', { style: `width:${Math.round((done / total) * 100)}%` })),
      h('ol', { class: 'step-list' }, (s?.buoc || []).map((b, i) => h('li', null,
        h('button', { type: 'button', class: `step-item${next && next.ma === b.ma ? ' next' : ''}`, 'data-ma': b.ma, onclick: () => goTo(b.ma) },
          h('span', { class: 'step-no', 'aria-hidden': 'true' }, i + 1),
          h('span', { class: 'step-body' }, h('span', { class: 'step-name' }, b.ten), chip(stepState(b)), b.ct ? h('span', { class: 'hint' }, b.ct.so_ct) : null,
            next && next.ma === b.ma ? h('span', { class: 'step-next' }, 'Bước tiếp theo') : null)),
        i < s.buoc.length - 1 ? h('span', { class: 'step-arrow', 'aria-hidden': 'true' }, '↓') : null))),
      h('div', { class: 'hint', style: 'font-weight:600;margin-top:6px' }, 'Cuối năm'),
      h('div', { style: 'display:flex;flex-direction:column;gap:2px' },
        [['fx', 'Chênh lệch tỷ giá'], ['cit', 'Thuế TNDN năm'], ['csd', `Chuyển số dư sang ${nam + 1}`]].map(([id, t]) => h('button', { type: 'button', class: 'rep', 'data-ma': id, onclick: () => goTo(id) }, t))));
    // the state also sits on each card
    for (const b of s?.buoc || []) {
      // native replaceChildren would print a null as the text "null": drop the empty parts first
      stateSlot[b.ma]?.replaceChildren(...[chip(stepState(b)), b.ct ? h('a', { class: 'btn sm', href: `#/voucher/TD/${b.ct.id}` }, `Xem ${b.ct.so_ct}`) : null,
        b.thong_bao && b.trang_thai !== 'xong' ? h('span', { class: 'hint' }, b.thong_bao) : null].filter(Boolean));
    }
  }

  // ---------- right: what the month looks like now, and the one-click run
  const sum = h('aside', { class: 'card close-sum', 'aria-label': 'Kết quả tháng' });
  const allOut = h('div');
  let sumData = { kc: null, vat: null };
  function drawSummary() {
    const { kc, vat } = sumData;
    const row = (label, value, strong) => h('div', { class: 'sum-row' }, h('span', null, label), h(strong ? 'b' : 'span', { class: 'num' }, value));
    const pnl = kc && !kc.thong_bao ? kc.loi_nhuan : null;
    sum.replaceChildren(
      h('div', { style: 'display:flex;align-items:center;gap:8px' }, h('h2', { style: 'font-size:16px;flex:1' }, `Kết quả tháng ${ky()}`), h('span', { class: 'chip plain' }, 'Tạm tính')),
      h('div', { class: 'sum-block' },
        row('Doanh thu', kc && !kc.thong_bao ? fmt(kc.doanh_thu) : '—'),
        row('Chi phí', kc && !kc.thong_bao ? fmt(kc.chi_phi) : '—'),
        h('div', { class: `sum-big ${pnl != null && pnl < 0 ? 'neg' : ''}` }, h('span', { class: 'hint', style: 'font-weight:600' }, pnl == null ? 'Lãi / lỗ' : pnl >= 0 ? 'Lãi' : 'Lỗ'), h('span', { class: 'v' }, pnl == null ? '—' : fmt(Math.abs(pnl)))),
        kc?.thong_bao ? h('div', { class: 'hint' }, kc.thong_bao) : null),
      h('div', { class: 'sum-block' },
        h('div', { class: 'hint', style: 'font-weight:600' }, `Thuế GTGT ${st.kieu === 'Q' ? `quý ${vatKy()}` : `tháng ${st.thang}`}`),
        // khau_tru is the amount offset this period (the smaller of output and input), not the deductible input of [25]:
        // named apart so the two screens never show one name with two figures
        vat ? [row('Đầu ra', fmt(vat.thue_dau_ra)), row('Đầu vào còn được khấu trừ (TK 133, gồm kỳ trước)', fmt(vat.thue_dau_vao)),
          row('Bù trừ kỳ này (Nợ 33311 / Có 133)', fmt(vat.khau_tru)), row('Còn phải nộp', fmt(vat.phai_nop), true), row('Chuyển kỳ sau', fmt(vat.chuyen_ky_sau))]
          : h('div', { class: 'hint' }, st.kieu === 'Q' && st.thang % 3 ? 'Kê khai theo quý: số liệu ở tháng cuối quý.' : '—')),
      h('div', { class: 'hint' }, 'Số tạm tính theo chứng từ hiện có, chưa ghi sổ. Chạy các bước bên trái để ghi sổ.'),
      h('button', { class: 'btn pri', type: 'button', style: 'width:100%', onclick: sure(() => `Chạy tất cả các bước cuối tháng ${ky()}?\n\nGiá vốn, khấu hao, phân bổ CCDC, lương, giá thành, khấu trừ GTGT và kết chuyển 911. Các chứng từ tự động của tháng này sẽ được thay thế.`, 'Chạy cuối tháng',
        () => run('all', async () => allResult(await post('/api/tong-hop/cuoi-thang', { nam, thang: st.thang, kieu_gtgt: st.kieu })))) }, icon('bolt', 16), 'Chạy cuối tháng (tất cả các bước)'),
      allOut,
      h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
        h('a', { class: 'btn', href: `#/tokhai?${qs({ kieu: st.kieu, nam, ky: vatKy() })}` }, 'Tờ khai 01/GTGT'),
        h('a', { class: 'btn', href: '#/rep/income-statement' }, 'Báo cáo kết quả kinh doanh')));
  }
  out.all = allOut;
  const allResult = r => h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
    h('div', { class: `banner ${r.xong ? 'ok' : 'bad'}`, role: 'status' }, icon(r.xong ? 'check' : 'warn', 18),
      h('span', null, r.xong ? `Đã chạy xong cuối tháng ${r.thang}/${r.nam}.` : `Dừng ở bước "${r.ket_qua.at(-1).ten}": ${r.ket_qua.at(-1).thong_bao}. Sửa lỗi rồi chạy lại: các bước đã chạy sẽ được thay thế, không bị nhân đôi.`)));

  // ---------- data
  async function refresh() {
    const kyQs = { nam, thang: st.thang, kieu_gtgt: st.kieu };
    const quarterOff = st.kieu === 'Q' && st.thang % 3 !== 0;
    const [s, kc, vat] = await Promise.all([
      get(`/api/tong-hop/trang-thai?${qs(kyQs)}`),
      post('/api/tong-hop/ket-chuyen', { nam, thang: st.thang, preview: true }).catch(() => null),
      quarterOff ? Promise.resolve(null) : post('/api/tong-hop/khau-tru-gtgt', vatBody(true)).catch(() => null),
    ]);
    status = s;
    sumData = { kc, vat };
    drawRail();
    markCurrent(current);
    drawSummary();
  }

  // ---------- page
  const monthSel = h('select', { class: 'inp', style: 'width:120px', 'aria-label': 'Tháng', onchange: async e => {
    st.thang = Number(e.target.value);
    for (const id of Object.keys(out)) if (id !== 'all') out[id].replaceChildren();
    Object.keys(failed).forEach(k => delete failed[k]);
    allOut.replaceChildren();
    history.replaceState(null, '', `#/tonghop?${qs({ thang: st.thang, kieu: st.kieu })}`);
    await Promise.all([refresh(), loadDd().catch(() => {})]);
  } }, MONTHS.map(m => h('option', { value: m, selected: m === st.thang }, `Tháng ${m}`)));
  const kieuSel = h('select', { class: 'inp', style: 'width:130px', 'aria-label': 'Kê khai thuế GTGT', onchange: async e => {
    st.kieu = e.target.value === 'Q' ? 'Q' : 'M';
    history.replaceState(null, '', `#/tonghop?${qs({ thang: st.thang, kieu: st.kieu })}`);
    await refresh();
  } }, h('option', { value: 'M', selected: st.kieu === 'M' }, 'Theo tháng'), h('option', { value: 'Q', selected: st.kieu === 'Q' }, 'Theo quý'));

  wordsBar(page);
  page.append(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('div', { class: 'crumb' }, 'Kế toán tổng hợp'), h('h1', null, 'Tổng hợp cuối kỳ'),
      h('div', { class: 'hint' }, `Năm làm việc ${nam}. Chạy lần lượt các bước của tháng; mỗi bước tạo chứng từ tự động (loại TD) và chạy lại được nhiều lần, không bị nhân đôi.`)),
      h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Tháng'), monthSel),
      h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Kê khai GTGT'), kieuSel)),
    h('div', { class: 'close-layout' },
      rail,
      h('div', { class: 'close-main' }, cost, kh, pb, luong, gt, vatCard, closeCard,
        h('h2', { style: 'font-size:15px;margin-top:8px' }, 'Cuối năm'), fx, citCard, csdCard),
      sum));
  await refresh();
  void loadDd().catch(() => {});
  // a menu entry may point at one step (#/tonghop?buoc=ket_chuyen, ?buoc=fx): go there once the page is on screen
  const asked = ctx.params.buoc;
  if (cards[asked]) setTimeout(() => { if (document.contains(page)) goTo(asked); }, 0);
}
