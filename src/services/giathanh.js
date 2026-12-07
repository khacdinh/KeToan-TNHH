// Tính giá thành (production cost): transfer 621/622/623/627 to 154 by product or construction project, then price
// finished-goods receipts (TP). 623 (chi phí sử dụng máy thi công) is used by construction companies.
import { tx, dryRun } from '../db.js';
import { HttpError, createVoucher, postVoucher } from './vouchers.js';
import { periodRange, removeAutoVouchers } from './tonghop.js';
import { tinhGiaVon } from './inventory.js';

const num = n => Number(n) || 0;
const COST_PREFIX = [['621', 'cp_621'], ['622', 'cp_622'], ['623', 'cp_623'], ['627', 'cp_627']];

/** Split `amount` over weights, giving the rounding remainder to the largest share. */
function split(amount, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  if (!(total > 0)) return weights.map(() => 0);
  const parts = weights.map(w => Math.round(amount * w / total));
  const diff = amount - parts.reduce((s, p) => s + p, 0);
  if (diff) parts[weights.indexOf(Math.max(...weights))] += diff;
  return parts;
}

export function getDangDo(db, nam, thang) {
  return db.prepare('SELECT d.ma_sp, s.ten_sp, d.dd_dau, d.dd_cuoi FROM gia_thanh_dd d LEFT JOIN dm_sp s ON s.ma_sp = d.ma_sp WHERE d.nam = ? AND d.thang = ? ORDER BY d.ma_sp').all(Number(nam), Number(thang));
}

export function tinhGiaThanh(db, { nam, thang, dang_do, preview = false }, user) {
  const { lo, hi, ky } = periodRange(nam, thang);
  const nguon = `GT:${ky}`;
  // a preview removes the previous automatic voucher to compute its figures: undo it all afterwards
  return (preview ? dryRun : tx)(db, () => {
    removeAutoVouchers(db, nguon);                       // so previous transfers don't hide the period's costs
    if (Array.isArray(dang_do)) {
      for (const d of dang_do) {
        const sp = String(d.ma_sp || '').trim().toUpperCase();
        if (!sp) continue;
        if (!db.prepare('SELECT 1 FROM dm_sp WHERE ma_sp = ?').get(sp)) throw new HttpError(400, `Sản phẩm không tồn tại: ${sp}`);
        if (num(d.dd_dau) < 0 || num(d.dd_cuoi) < 0) throw new HttpError(400, 'Chi phí dở dang không được âm');
        db.prepare(`INSERT INTO gia_thanh_dd (nam, thang, ma_sp, dd_dau, dd_cuoi) VALUES (?,?,?,?,?)
          ON CONFLICT (nam, thang, ma_sp) DO UPDATE SET dd_dau = excluded.dd_dau, dd_cuoi = excluded.dd_cuoi`).run(Number(nam), Number(thang), sp, Math.round(num(d.dd_dau)), Math.round(num(d.dd_cuoi)));
      }
    }
    const dd = new Map(getDangDo(db, nam, thang).map(d => [d.ma_sp, d]));
    const prev = Number(thang) > 1 ? getDangDo(db, nam, Number(thang) - 1) : [];
    for (const p of prev) if (!dd.has(p.ma_sp)) dd.set(p.ma_sp, { ma_sp: p.ma_sp, dd_dau: p.dd_cuoi, dd_cuoi: 0 });

    // net cost per (account, product)
    const cost = new Map();                              // `${tk}|${ma_sp}` -> amount
    for (const [prefix] of COST_PREFIX) {
      const rows = db.prepare(`SELECT tk, ma_sp, SUM(dr) - SUM(cr) AS net FROM (
          SELECT tk_no AS tk, ma_sp, tien AS dr, 0 AS cr FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ? AND tk_no LIKE ?
          UNION ALL SELECT tk_co AS tk, ma_sp, 0 AS dr, tien AS cr FROM so_cai WHERE nam = ? AND ngay_ct BETWEEN ? AND ? AND tk_co LIKE ?
        ) GROUP BY tk, ma_sp`).all(Number(nam), lo, hi, `${prefix}%`, Number(nam), lo, hi, `${prefix}%`);
      for (const r of rows) if (Math.abs(num(r.net)) > 0) cost.set(`${r.tk}|${r.ma_sp}`, num(r.net));
    }
    const tpLines = db.prepare(`SELECT l.id, l.ct_id, l.ma_sp, l.so_luong FROM ct_ct l JOIN ct c ON c.id = l.ct_id
        WHERE c.ma_ct = 'TP' AND c.nam = ? AND c.ngay_ct BETWEEN ? AND ? AND l.ma_sp <> '' ORDER BY c.ngay_ct, l.id`).all(Number(nam), lo, hi);
    const qty = new Map();
    for (const l of tpLines) qty.set(l.ma_sp, (qty.get(l.ma_sp) || 0) + num(l.so_luong));
    const products = [...new Set([...[...cost.keys()].map(k => k.split('|')[1]).filter(Boolean), ...qty.keys(), ...dd.keys()])].sort();

    // cost tagged with a product / project (621, 622, 623 and 627 alike) stays on it; unattributed cost (ma_sp = '') is
    // allocated in proportion to direct material + labour. (Tagged 627 used to be pooled too, which spread a site's own
    // overheads such as its site manager or scaffolding onto other projects.)
    const direct = products.map(sp => [...cost].filter(([k]) => k.endsWith(`|${sp}`) && /^(621|622)/.test(k)).reduce((s, [, v]) => s + v, 0));
    const weights = direct.some(w => w > 0) ? direct : products.map(sp => qty.get(sp) || 0);
    const alloc = new Map();                             // `${tk}|${sp}` -> amount
    for (const [k, v] of cost) {
      const [tk, sp] = k.split('|');
      if (sp) { alloc.set(k, (alloc.get(k) || 0) + v); continue; }
      if (!products.length) continue;
      split(v, weights).forEach((part, i) => { if (part) alloc.set(`${tk}|${products[i]}`, (alloc.get(`${tk}|${products[i]}`) || 0) + part); });
    }
    const lines = [];
    for (const [k, v] of [...alloc].sort()) {
      const [tk, sp] = k.split('|');
      if (v > 0) lines.push({ tk_no: '154', tk_co: tk, ma_sp: sp, tien_nt: v, dien_giai: `Kết chuyển chi phí vào TK 154 - ${sp}` });
      else if (v < 0) lines.push({ tk_no: tk, tk_co: '154', ma_sp: sp, tien_nt: -v, dien_giai: `Điều chỉnh giảm chi phí - ${sp}` });
    }
    const rows = products.map(sp => {
      const own = (p) => [...alloc].filter(([k]) => k.startsWith(`${p}`) && k.endsWith(`|${sp}`)).reduce((s, [, v]) => s + v, 0);
      const c621 = own('621'); const c622 = own('622'); const c623 = own('623'); const c627 = own('627');
      const d = dd.get(sp) || { dd_dau: 0, dd_cuoi: 0 };
      const total = num(d.dd_dau) + c621 + c622 + c623 + c627 - num(d.dd_cuoi);
      const q = qty.get(sp) || 0;
      return { ma_sp: sp, dd_dau: num(d.dd_dau), cp_621: c621, cp_622: c622, cp_623: c623, cp_627: c627, dd_cuoi: num(d.dd_cuoi), gia_thanh: total, so_luong: q, gia_don_vi: q > 0 ? Math.round(total / q * 100) / 100 : 0 };
    });
    const result = { ky, tu: lo, den: hi, rows, tong_gia_thanh: rows.reduce((s, r) => s + r.gia_thanh, 0), so_dong: lines.length };
    if (preview) return { ...result, dong: lines, ct: null };

    let ct = null;
    if (lines.length) {
      const v = createVoucher(db, { ma_ct: 'TD', ngay_ct: hi, nguon, dien_giai0: `Kết chuyển chi phí sản xuất tháng ${thang}/${nam}`, lines }, user);
      ct = { id: v.id, so_ct: v.so_ct };
    }
    // price the finished-goods receipts: the product's cost is shared over its TP lines by quantity
    const touched = new Set();
    for (const r of rows) {
      if (!(r.so_luong > 0) || r.gia_thanh < 0) continue;
      const mine = tpLines.filter(l => l.ma_sp === r.ma_sp);
      split(r.gia_thanh, mine.map(l => num(l.so_luong))).forEach((amount, i) => {
        const l = mine[i];
        db.prepare('UPDATE ct_ct SET tien_nt = ?, tien = ?, gia_nt = ? WHERE id = ?').run(amount, amount, l.so_luong ? Math.round(amount / l.so_luong * 10000) / 10000 : 0, l.id);
        touched.add(l.ct_id);
      });
    }
    for (const id of touched) {
      postVoucher(db, id);
      db.prepare("UPDATE ct SET ttien = (SELECT COALESCE(SUM(tien),0) FROM ct_ct WHERE ct_id = ct.id), ttien_nt = (SELECT COALESCE(SUM(tien_nt),0) FROM ct_ct WHERE ct_id = ct.id) WHERE id = ?").run(id);
    }
    if (touched.size) tinhGiaVon(db, Number(nam), 1, 12);
    db.prepare("INSERT INTO tong_hop_log (loai, nam, ky, ct_id, detail) VALUES ('GT', ?, ?, ?, ?)").run(Number(nam), ky, ct?.id ?? null, JSON.stringify({ tong: result.tong_gia_thanh }));
    return { ...result, ct, so_phieu_nhap_tp: touched.size };
  });
}
