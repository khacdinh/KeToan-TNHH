// Excel import: objects (customers/suppliers), items, opening balances of accounts and opening stock.
// The whole workbook is validated first; nothing is written unless every row is valid and `apply` is requested.
import ExcelJS from 'exceljs';
import { HttpError, writeLog } from './vouchers.js';
import { upsertCatalogRow } from './catalog.js';
import { saveOpening } from './opening.js';
import { putOpeningStock, openingStockCheck } from './inventory.js';
import { backupFirst } from './reset.js';

const SHEETS = [
  {
    name: 'Đối tượng', kind: 'catalog', cat: 'dt', key: 'ma_dt', required: ['ma_dt', 'ten_dt'],
    cols: [['Mã đối tượng', 'ma_dt', 'Chữ A-Z và số, không dấu, không cách. Ví dụ KH001, NCC01'], ['Tên đối tượng', 'ten_dt'], ['Mã số thuế', 'ma_so_thue'], ['Địa chỉ', 'dia_chi'],
      ['Điện thoại', 'dien_thoai'], ['Người liên hệ', 'doi_tac'], ['Ngân hàng', 'ngan_hang'], ['Số tài khoản ngân hàng', 'so_tk_nh']],
  },
  {
    name: 'Vật tư', kind: 'catalog', cat: 'vt', key: 'ma_vt', required: ['ma_vt', 'ten_vt'],
    cols: [['Mã vật tư', 'ma_vt', 'Chữ A-Z và số, không dấu, không cách'], ['Tên vật tư', 'ten_vt'], ['Đơn vị tính', 'dvt'],
      ['TK kho', 'tk_vt', 'Để trống = 1561 (hàng hóa)'], ['TK giá vốn', 'tk_gv', 'Để trống = 632'], ['TK doanh thu', 'tk_dt', 'Để trống = 5111'], ['Giá mua', 'gia_mua'], ['Giá bán', 'gia_ban']],
    defaults: { tk_vt: '1561', tk_gv: '632', tk_dt: '5111', tk_hbtl: '5212' },
  },
  {
    name: 'Số dư tài khoản', kind: 'opening', required: ['tk'],
    cols: [['Tài khoản', 'tk', 'Tài khoản chi tiết nhất (không có tài khoản con)'], ['Mã đối tượng', 'ma_dt', 'Bắt buộc với tài khoản công nợ 131, 331...'], ['Dư Nợ', 'du_no'], ['Dư Có', 'du_co'],
      ['Mã tiền tệ', 'ma_tte', 'Để trống = VND'], ['Dư Nợ nguyên tệ', 'du_no_nt'], ['Dư Có nguyên tệ', 'du_co_nt']],
  },
  {
    name: 'Tồn kho đầu kỳ', kind: 'stock', required: ['ma_vt'],
    cols: [['Mã kho', 'ma_kho', 'Để trống = kho đầu tiên'], ['Mã vật tư', 'ma_vt'], ['Số lượng', 'so_luong'], ['Giá trị tồn', 'tien', 'Tổng tiền tồn kho (VND), không phải đơn giá']],
  },
];

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

function cellValue(cell) {
  let v = cell.value;
  if (v == null) return '';
  if (typeof v === 'object' && !(v instanceof Date)) {
    if (Array.isArray(v.richText)) v = v.richText.map(t => t.text).join('');
    else if ('result' in v) v = v.result ?? '';
    else if ('text' in v) v = v.text;
    else v = '';
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return typeof v === 'string' ? v.trim() : v;
}

/** Number from an Excel cell: real numbers, "1234567", "1.234.567" and "1.234.567,50" are all accepted. */
function parseNum(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/\s/g, '');
  if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d+(,\d+)?$/.test(s) && s.includes(',')) return Number(s.replace(',', '.'));
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

export async function buildTemplate(db) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'tnhh-clone';
  const guide = wb.addWorksheet('Hướng dẫn');
  guide.columns = [{ width: 110 }];
  for (const line of [
    'MẪU NHẬP DỮ LIỆU BAN ĐẦU',
    '',
    '1. Điền dữ liệu vào các sheet: Đối tượng, Vật tư, Số dư tài khoản, Tồn kho đầu kỳ. Dòng 1 của mỗi sheet là tiêu đề, không sửa tên cột. Sheet nào không dùng thì để trống.',
    '2. Mã đối tượng và mã vật tư chỉ gồm chữ A-Z (không dấu) và số, không có khoảng trắng.',
    '3. Số tiền nhập dạng số (1234567) hoặc dạng 1.234.567. Dư Nợ và dư Có nhập ở hai cột riêng.',
    '4. Tài khoản công nợ (131, 331...) bắt buộc có Mã đối tượng; mã này phải có trong sheet Đối tượng hoặc đã có trong hệ thống.',
    '5. Tổng dư Nợ phải bằng tổng dư Có. Giá trị tồn kho ở sheet Tồn kho nên khớp số dư tài khoản kho (156, 152...). Chương trình sẽ cảnh báo nếu lệch.',
    '6. Mã đã có trong hệ thống sẽ được cập nhật (ô để trống thì giữ nguyên giá trị cũ). Số dư tài khoản và tồn kho của năm được chọn sẽ được thay thế hoàn toàn nếu sheet tương ứng có dữ liệu.',
    '7. Chương trình kiểm tra toàn bộ file trước; chỉ khi không có lỗi mới cho phép nhập. Có thể kiểm tra nhiều lần.',
    '8. Sheet "Danh sách tài khoản" chỉ để tra cứu, không được nhập.',
  ]) guide.addRow([line]);
  guide.getRow(1).font = { bold: true, size: 14 };
  for (const s of SHEETS) {
    const ws = wb.addWorksheet(s.name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = s.cols.map(([label]) => ({ header: label, width: Math.max(14, label.length + 4) }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF8' } };
    s.cols.forEach(([, , note], i) => { if (note) ws.getCell(1, i + 1).note = note; });
    const numeric = s.cols.map(c => c[1]).filter(k => ['du_no', 'du_co', 'du_no_nt', 'du_co_nt', 'so_luong', 'tien', 'gia_mua', 'gia_ban'].includes(k));
    for (const k of numeric) ws.getColumn(s.cols.findIndex(c => c[1] === k) + 1).numFmt = '#,##0';
    const textCols = ['ma_so_thue', 'so_tk_nh', 'dien_thoai', 'tk', 'tk_vt', 'tk_gv', 'tk_dt'];
    for (const k of textCols) { const i = s.cols.findIndex(c => c[1] === k); if (i >= 0) ws.getColumn(i + 1).numFmt = '@'; }
  }
  const ref = wb.addWorksheet('Danh sách tài khoản');
  ref.columns = [{ header: 'Tài khoản', width: 12 }, { header: 'Tên tài khoản', width: 54 }, { header: 'Cần mã đối tượng (công nợ)', width: 28 }];
  ref.getRow(1).font = { bold: true };
  for (const a of db.prepare('SELECT tk, ten_tk, tk_dt FROM dm_tk a WHERE NOT EXISTS (SELECT 1 FROM dm_tk c WHERE c.tk_me = a.tk) ORDER BY tk').all()) ref.addRow([a.tk, a.ten_tk, a.tk_dt === 'C' ? 'Có' : '']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function readSheet(ws, spec, errors) {
  if (!ws) return [];
  const header = new Map();                                            // normalized caption/key -> column index
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => header.set(norm(cellValue(cell)), col));
  const colOf = new Map();
  for (const [label, key] of spec.cols) colOf.set(key, header.get(norm(label)) ?? header.get(norm(key)));
  const missing = spec.required.filter(k => !colOf.get(k));
  if (missing.length) {
    if (ws.actualRowCount > 1) errors.push({ sheet: spec.name, row: 1, message: `Thiếu cột bắt buộc: ${missing.map(k => spec.cols.find(c => c[1] === k)[0]).join(', ')}` });
    return [];
  }
  const rows = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = { _row: r };
    let any = false;
    for (const [, key] of spec.cols) {
      const c = colOf.get(key);
      row[key] = c ? cellValue(ws.getRow(r).getCell(c)) : '';
      if (row[key] !== '') any = true;
    }
    if (any) rows.push(row);
  }
  return rows;
}

/**
 * @param opts.nam      working year the opening balances / stock belong to
 * @param opts.apply    false = only validate and report (nothing is written)
 */
export async function importWorkbook(db, buffer, opts, user) {
  let backup = '';
  if (opts.apply) {
    const dry = await importWorkbook(db, buffer, { ...opts, apply: false }, user);        // validate first; only back up and write when it is clean
    if (dry.so_loi) return dry;
    backup = backupFirst(db, 'truoc-khi-nhap');
  }
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { throw new HttpError(400, 'Không đọc được file. Hãy chọn file Excel .xlsx (không phải .xls hoặc CSV)'); }
  const sheetByName = new Map(wb.worksheets.map(w => [norm(w.name), w]));
  const errors = [];
  const warnings = [];
  const report = { sheets: {}, tong: {} };
  const data = {};
  for (const s of SHEETS) {
    data[s.name] = readSheet(sheetByName.get(norm(s.name)), s, errors);
    report.sheets[s.name] = { dong: data[s.name].length, tao_moi: 0, cap_nhat: 0, loi: 0 };
  }
  const needYear = data['Số dư tài khoản'].length || data['Tồn kho đầu kỳ'].length;
  const nam = Number(opts.nam);
  if (needYear && !(nam >= 2000 && nam <= 2100)) throw new HttpError(400, 'Chưa chọn năm làm việc cho số dư đầu kỳ');
  report.nam = needYear ? nam : null;

  const begin = !db.isTransaction;
  if (begin) db.exec('BEGIN');
  let committed = false;
  try {
    const bad = (sheet, row, message) => { errors.push({ sheet, row, message }); report.sheets[sheet].loi++; };
    const asText = v => (typeof v === 'number' ? String(v) : String(v ?? ''));

    for (const s of SHEETS.filter(x => x.kind === 'catalog')) {
      const seen = new Set();
      for (const r of data[s.name]) {
        const input = {};
        for (const [, key] of s.cols) input[key] = ['gia_mua', 'gia_ban'].includes(key) ? (r[key] === '' ? '' : parseNum(r[key])) : asText(r[key]);
        const code = String(input[s.key]).trim().toUpperCase();
        if (seen.has(code)) { warnings.push({ sheet: s.name, row: r._row, message: `Mã ${code} xuất hiện nhiều lần trong sheet; dòng sau cập nhật dòng trước` }); }
        seen.add(code);
        try {
          for (const k of ['gia_mua', 'gia_ban']) if (k in input && Number.isNaN(input[k])) throw new HttpError(400, `${k === 'gia_mua' ? 'Giá mua' : 'Giá bán'} không phải số`);
          const exists = db.prepare(`SELECT 1 FROM ${s.cat === 'dt' ? 'dm_dt' : 'dm_vt'} WHERE ${s.key} = ?`).get(code);
          if (!exists && s.defaults) for (const [k, v] of Object.entries(s.defaults)) if (!input[k]) input[k] = v;
          const res = upsertCatalogRow(db, s.cat, input);
          report.sheets[s.name][res.created ? 'tao_moi' : 'cap_nhat']++;
        } catch (e) { if (!(e instanceof HttpError)) throw e; bad(s.name, r._row, e.message); }
      }
    }

    const opening = data['Số dư tài khoản'];
    if (opening.length) {
      const getTk = db.prepare('SELECT tk_dt, (SELECT COUNT(*) FROM dm_tk c WHERE c.tk_me = dm_tk.tk) AS children FROM dm_tk WHERE tk = ?');
      const good = [];
      const seen = new Set();
      let no = 0; let co = 0;
      for (const r of opening) {
        const tk = asText(r.tk).trim();
        const ma = asText(r.ma_dt).trim().toUpperCase();
        const dn = parseNum(r.du_no); const dc = parseNum(r.du_co);
        const acct = getTk.get(tk);
        const fail = m => bad('Số dư tài khoản', r._row, m);
        if (!acct) fail(`Tài khoản không tồn tại: ${tk || '(trống)'}`);
        else if (acct.children > 0) fail(`Tài khoản ${tk} có tài khoản con, hãy nhập vào tài khoản chi tiết`);
        else if (acct.tk_dt === 'C' && !ma) fail(`Tài khoản ${tk} theo dõi công nợ, phải nhập mã đối tượng`);
        else if (ma && !db.prepare('SELECT 1 FROM dm_dt WHERE ma_dt = ?').get(ma)) fail(`Mã đối tượng không tồn tại: ${ma}`);
        else if (Number.isNaN(dn) || Number.isNaN(dc)) fail('Dư Nợ / Dư Có không phải số');
        else if (dn < 0 || dc < 0) fail('Số dư không được âm (nhập số dương vào cột Nợ hoặc Có tương ứng)');
        else if (dn > 0 && dc > 0) fail('Một dòng chỉ có dư Nợ hoặc dư Có, không nhập cả hai');
        else {
          const k = `${tk}|${ma}|${r.ma_tte || 'VND'}`;
          if (seen.has(k)) warnings.push({ sheet: 'Số dư tài khoản', row: r._row, message: `Tài khoản ${tk}${ma ? ` / ${ma}` : ''} xuất hiện nhiều lần, số dư được cộng dồn` });
          seen.add(k);
          good.push({ tk, ma_dt: ma, du_no: dn, du_co: dc, ma_tte: asText(r.ma_tte).trim().toUpperCase() || 'VND', du_no_nt: parseNum(r.du_no_nt) || 0, du_co_nt: parseNum(r.du_co_nt) || 0 });
          no += Math.round(dn); co += Math.round(dc);
        }
      }
      report.tong.du_no = no; report.tong.du_co = co;
      if (!errors.some(e => e.sheet === 'Số dư tài khoản')) {
        saveOpening(db, nam, good, user);
        report.sheets['Số dư tài khoản'].tao_moi = good.length;
        if (no !== co) warnings.push({ sheet: 'Số dư tài khoản', row: 0, message: `Tổng dư Nợ ${no.toLocaleString('vi-VN')} khác tổng dư Có ${co.toLocaleString('vi-VN')} (lệch ${Math.abs(no - co).toLocaleString('vi-VN')})` });
      }
    }

    const stock = data['Tồn kho đầu kỳ'];
    if (stock.length) {
      const firstKho = db.prepare('SELECT ma_kho FROM dm_kho ORDER BY ma_kho LIMIT 1').get()?.ma_kho || '';
      const good = [];
      let tien = 0;
      for (const r of stock) {
        const kho = asText(r.ma_kho).trim().toUpperCase() || firstKho;
        const vt = asText(r.ma_vt).trim().toUpperCase();
        const q = parseNum(r.so_luong); const v = parseNum(r.tien);
        const fail = m => bad('Tồn kho đầu kỳ', r._row, m);
        if (!db.prepare('SELECT 1 FROM dm_kho WHERE ma_kho = ?').get(kho)) fail(`Kho không tồn tại: ${kho || '(trống)'}`);
        else if (!db.prepare('SELECT 1 FROM dm_vt WHERE ma_vt = ?').get(vt)) fail(`Vật tư không tồn tại: ${vt || '(trống)'}`);
        else if (Number.isNaN(q) || Number.isNaN(v)) fail('Số lượng / giá trị không phải số');
        else if (q < 0 || v < 0) fail('Số lượng và giá trị không được âm');
        else { good.push({ ma_kho: kho, ma_vt: vt, so_luong: q, tien: v }); tien += Math.round(v); }
      }
      report.tong.ton_kho = tien;
      if (!errors.some(e => e.sheet === 'Tồn kho đầu kỳ')) {
        putOpeningStock(db, nam, good, user);
        report.sheets['Tồn kho đầu kỳ'].tao_moi = good.length;
        const check = openingStockCheck(db, nam);
        for (const a of check.accounts.filter(x => x.chenh_lech !== 0)) {
          warnings.push({ sheet: 'Tồn kho đầu kỳ', row: 0, message: `Tài khoản ${a.tk}: giá trị tồn kho ${a.ton_kho.toLocaleString('vi-VN')} khác số dư tài khoản ${a.so_cai.toLocaleString('vi-VN')} (lệch ${Math.abs(a.chenh_lech).toLocaleString('vi-VN')})` });
        }
      }
    }

    const total = Object.values(report.sheets).reduce((s, x) => s + x.dong, 0);
    if (!total && !errors.length) errors.push({ sheet: '', row: 0, message: 'File không có dòng dữ liệu nào. Hãy điền vào các sheet của file mẫu' });

    if (opts.apply && !errors.length) {
      writeLog(db, user, 'import.excel', 'database', String(nam || ''), JSON.stringify(report.sheets));
      if (begin) db.exec('COMMIT');
      committed = true;
      report.sao_luu = backup ? backup.split(/[\\/]/).pop() : '';
    }
  } finally {
    if (begin && !committed) db.exec('ROLLBACK');
  }
  return { ap_dung: committed, ...report, loi: errors.slice(0, 300), so_loi: errors.length, canh_bao: warnings.slice(0, 100) };
}
