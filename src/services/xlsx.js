import ExcelJS from 'exceljs';

/** Builds a real .xlsx workbook (Unicode safe, numbers stay numbers, header styled, widths fitted). */
export async function toXlsx(rows, columns, sheetName = 'Báo cáo') {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'tnhh-clone';
  const ws = wb.addWorksheet(String(sheetName).replace(/[\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map(c => ({ header: c.label, key: c.key, width: Math.min(60, Math.max(10, String(c.label).length + 4)) }));
  for (const r of rows) {
    const out = {};
    for (const c of columns) {
      const v = r[c.key];
      out[c.key] = v == null ? null : typeof v === 'number' ? v : String(v);   // strings are written as text, never as formulas
    }
    ws.addRow(out);
  }
  ws.columns.forEach((col, i) => {
    let w = col.width;
    col.eachCell({ includeEmpty: false }, cell => {
      if (typeof cell.value === 'number') cell.numFmt = Number.isInteger(cell.value) ? '#,##0' : '#,##0.00';
      else w = Math.max(w, Math.min(60, String(cell.value ?? '').length + 2));
    });
    col.width = w;
  });
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF8' } };
  head.alignment = { vertical: 'middle', wrapText: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
