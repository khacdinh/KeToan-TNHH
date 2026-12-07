// Inventory: periodic weighted-average costing ("Tính giá vốn hàng xuất"), opening stock, stock reports.
import { tx } from '../db.js';
import { HttpError, postVoucher, onStockChange, lockDate, assertUnlocked } from './vouchers.js';

const num = n => Number(n) || 0;
const pad = n => String(n).padStart(2, '0');
const monthRange = (nam, m) => [`${nam}-${pad(m)}-01`, `${nam}-${pad(m)}-${pad(new Date(nam, m, 0).getDate())}`];
const COSTED = ['PX', 'HD', 'TL'];
// node:sqlite rejects named parameters the statement does not use; keep only the ones that appear in the SQL
const bind = (sql, p) => Object.fromEntries(Object.entries(p).filter(([k]) => sql.includes(`:${k}`)));
const all = (db, sql, p) => db.prepare(sql).all(bind(sql, p));
const one = (db, sql, p) => db.prepare(sql).get(bind(sql, p));

/**
 * Re-price issues (PX, HD) and sales returns (TL) month by month with the weighted average cost of the month:
 *   avg = (opening value + receipts value) / (opening qty + receipts qty)      (returns are valued at avg, not part of receipts)
 * Lines with a manually typed cost (von_tay = 1) are left alone. Affected vouchers are re-posted so ledger and stock agree.
 */
export function tinhGiaVon(db, nam, _fromMonth = 1, toMonth = 12) {
  let repriced = 0;
  const vouchers = new Set();
  const stOpen = db.prepare('SELECT COALESCE(SUM(so_luong),0) AS q, COALESCE(SUM(tien),0) AS v FROM ton_dau WHERE nam = ? AND ma_vt = ?');
  const stPrior = db.prepare('SELECT COALESCE(SUM(sl_nhap - sl_xuat),0) AS q, COALESCE(SUM(tien_nhap - tien_xuat),0) AS v FROM kho_ps WHERE nam = ? AND ma_vt = ? AND ngay_ct < ?');
  const stRecv = db.prepare("SELECT COALESCE(SUM(sl_nhap),0) AS q, COALESCE(SUM(tien_nhap),0) AS v FROM kho_ps WHERE nam = ? AND ma_vt = ? AND ngay_ct BETWEEN ? AND ? AND ma_ct <> 'TL'");
  // VND unit price of the latest receipt (value / quantity), never the foreign-currency price
  const lastPrice = db.prepare(`SELECT CASE WHEN l.so_luong > 0 THEN l.tien * 1.0 / l.so_luong ELSE 0 END AS g FROM ct_ct l JOIN ct c ON c.id = l.ct_id WHERE l.ma_vt = ? AND c.ma_ct IN ('NM','PN','TP') AND c.ngay_ct <= ?
      ORDER BY c.ngay_ct DESC, c.id DESC LIMIT 1`);
  const lines = db.prepare(`SELECT l.id, l.so_luong, l.gia_von, l.ma_vt, c.id AS ct_id, c.ma_ct FROM ct_ct l JOIN ct c ON c.id = l.ct_id
      WHERE c.nam = ? AND c.ngay_ct BETWEEN ? AND ? AND c.ngay_ct > ? AND c.ma_ct IN ('PX','HD','TL') AND l.von_tay = 0 AND l.ma_vt <> ''
      ORDER BY c.ngay_ct, c.id, l.id`);   // locked periods are never re-priced
  const setCost = db.prepare('UPDATE ct_ct SET gia_von = ? WHERE id = ?');

  for (let m = 1; m <= toMonth; m++) {
    const [lo, hi] = monthRange(nam, m);
    const byItem = Map.groupBy(lines.all(nam, lo, hi, lockDate(db) || '0000-00-00'), l => l.ma_vt);
    const touched = new Set();
    for (const [maVt, list] of byItem) {
      const o = stOpen.get(nam, maVt);
      const p = stPrior.get(nam, maVt, lo);
      const r = stRecv.get(nam, maVt, lo, hi);
      const qty = num(o.q) + num(p.q) + num(r.q);
      const val = num(o.v) + num(p.v) + num(r.v);
      const avg = qty > 0 ? val / qty : num(lastPrice.get(maVt, hi)?.g);
      const costs = list.map(l => Math.round(num(l.so_luong) * avg));
      // the issues of the month empty the stock (no returns): the last one takes what is left, so no rounding residue stays on 0 quantity
      const outs = list.filter(l => l.ma_ct !== 'TL');
      if (outs.length === list.length && outs.length && Math.abs(qty - outs.reduce((s, l) => s + num(l.so_luong), 0)) < 1e-9 && val > 0) {
        costs[costs.length - 1] += Math.round(val) - costs.reduce((s, c) => s + c, 0);
      }
      for (const [i, l] of list.entries()) {
        const cost = costs[i];
        if (cost !== num(l.gia_von)) { setCost.run(cost, l.id); touched.add(l.ct_id); repriced++; }
      }
    }
    for (const id of touched) vouchers.add(id);
    for (const id of touched) {
      postVoucher(db, id);
      db.prepare("UPDATE ct SET ttien = (SELECT COALESCE(SUM(gia_von),0) FROM ct_ct WHERE ct_id = ct.id) WHERE id = ? AND ma_ct = 'PX'").run(id);
    }
  }
  return { dong_cap_nhat: repriced, chung_tu: vouchers.size };
}

// every save/delete of a stock voucher re-prices the affected months so the ledger never shows an unpriced issue
// "Block negative stock" only judges the items the saved voucher touches: it is refused when such an item turns negative
// or goes further negative than before — never because of another item's older shortage. All negatives still come back as warnings.
onStockChange((db, years, items, before) => {
  const warn = [];
  const block = db.prepare("SELECT value FROM memvar WHERE name = 'M_Chan_Xuat_Am'").get()?.value === '1';
  for (const nam of years) {
    tinhGiaVon(db, nam, 1, 12);
    const negative = negativeStock(db, { nam });
    warn.push(...negative);
    if (!block) continue;
    // a negative point (voucher where the running stock is below zero) that did not exist before, or is deeper than before
    const worse = negative.flatMap(n => (items.has(n.ma_vt) ? n.diem.map(d => ({ ...n, ...d })) : []))
      .find(d => !(before.get(`${nam}|${d.key}`) <= d.q + 1e-9) && !(before.has(`${nam}|${d.key}`) && before.get(`${nam}|${d.key}`) <= d.q + 1e-9));
    if (worse) throw new HttpError(409, `Xuất vượt tồn kho: vật tư ${worse.ma_vt} âm ${-worse.ton_sl} tại chứng từ ${worse.so_ct} ngày ${worse.ngay_ct}`);
  }
  return warn;                                      // otherwise only reported back to the caller as a warning
}, (db, years, items) => {
  const m = new Map();
  for (const nam of years) for (const n of negativeStock(db, { nam, items })) for (const d of n.diem) m.set(`${nam}|${d.key}`, d.q);
  return m;
});

export function getOpeningStock(db, nam) {
  return db.prepare(`SELECT t.ma_kho, t.ma_vt, v.ten_vt, v.dvt, t.so_luong, t.tien FROM ton_dau t LEFT JOIN dm_vt v ON v.ma_vt = t.ma_vt
      WHERE t.nam = ? ORDER BY t.ma_kho, t.ma_vt`).all(nam);
}

export function putOpeningStock(db, nam, rows, user) {
  if (!/^\d{4}$/.test(String(nam)) || !Array.isArray(rows)) throw new HttpError(400, 'Dữ liệu không hợp lệ');
  assertUnlocked(db, `${nam}-01-01`, 'tồn kho đầu kỳ');
  return tx(db, () => {
    db.prepare('DELETE FROM ton_dau WHERE nam = ?').run(Number(nam));
    const ins = db.prepare(`INSERT INTO ton_dau (nam, ma_kho, ma_vt, so_luong, tien) VALUES (?,?,?,?,?)
      ON CONFLICT (nam, ma_kho, ma_vt) DO UPDATE SET so_luong = so_luong + excluded.so_luong, tien = tien + excluded.tien`);
    rows.forEach((r, i) => {
      const n = i + 1;
      const kho = String(r.ma_kho || '').trim();
      const vt = String(r.ma_vt || '').trim();
      if (!db.prepare('SELECT 1 FROM dm_kho WHERE ma_kho = ?').get(kho)) throw new HttpError(400, `Dòng ${n}: kho không tồn tại: ${kho}`);
      if (!db.prepare('SELECT 1 FROM dm_vt WHERE ma_vt = ?').get(vt)) throw new HttpError(400, `Dòng ${n}: vật tư không tồn tại: ${vt}`);
      const q = Number(r.so_luong) || 0;
      const v = Math.round(Number(r.tien) || 0);
      if (q < 0 || v < 0) throw new HttpError(400, `Dòng ${n}: số lượng và giá trị không được âm`);
      if (q || v) ins.run(Number(nam), kho, vt, q, v);
    });
    db.prepare('INSERT INTO action_log (user_name, action, entity, key, detail) VALUES (?,?,?,?,?)').run(user?.name || '', 'opening-stock.save', 'ton_dau', String(nam), `rows=${rows.length}`);
    tinhGiaVon(db, Number(nam), 1, 12);
    return openingStockCheck(db, Number(nam));
  });
}

/** Compare opening stock value per inventory account with the opening ledger balance of the same account. */
export function openingStockCheck(db, nam) {
  const stock = db.prepare(`SELECT v.tk_vt AS tk, COALESCE(SUM(t.tien),0) AS tien FROM ton_dau t JOIN dm_vt v ON v.ma_vt = t.ma_vt WHERE t.nam = ? GROUP BY v.tk_vt`).all(nam);
  const accounts = stock.map(s => {
    const gl = db.prepare('SELECT COALESCE(SUM(du_no),0) - COALESCE(SUM(du_co),0) AS v FROM du_dau_tk WHERE nam = ? AND tk LIKE ?').get(nam, `${s.tk}%`);
    return { tk: s.tk, ton_kho: num(s.tien), so_cai: num(gl.v), chenh_lech: num(s.tien) - num(gl.v) };
  });
  return { accounts, can_doi: accounts.every(a => a.chenh_lech === 0) };
}

function range(nam, tu, den) {
  const lo = tu || `${nam}-01-01`;
  const hi = den || `${nam}-12-31`;
  for (const d of [lo, hi]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  if (lo > hi) throw new HttpError(400, 'Từ ngày phải nhỏ hơn hoặc bằng đến ngày');
  return [lo, hi];
}

/** Nhập – xuất – tồn per item for a period. */
export function stockSummary(db, { nam, tu, den, ma_kho, ma_vt }) {
  const [lo, hi] = range(nam, tu, den);
  const kho = ma_kho ? ' AND ma_kho = :kho' : '';
  const vt = ma_vt ? ' AND ma_vt = :vt' : '';
  const p = { nam: Number(nam), lo, hi };
  if (ma_kho) p.kho = ma_kho;
  if (ma_vt) p.vt = ma_vt;
  const items = new Map(db.prepare('SELECT ma_vt, ten_vt, dvt, tk_vt FROM dm_vt').all().map(v => [v.ma_vt, { ...v, dq: 0, dv: 0, nq: 0, nv: 0, xq: 0, xv: 0 }]));
  const row = code => { if (!items.has(code)) items.set(code, { ma_vt: code, ten_vt: '', dvt: '', tk_vt: '', dq: 0, dv: 0, nq: 0, nv: 0, xq: 0, xv: 0 }); return items.get(code); };
  for (const r of all(db, `SELECT ma_vt, SUM(so_luong) AS q, SUM(tien) AS v FROM ton_dau WHERE nam = :nam${kho}${vt} GROUP BY ma_vt`, p)) { const x = row(r.ma_vt); x.dq += num(r.q); x.dv += num(r.v); }
  for (const r of all(db, `SELECT ma_vt, SUM(sl_nhap - sl_xuat) AS q, SUM(tien_nhap - tien_xuat) AS v FROM kho_ps WHERE nam = :nam AND ngay_ct < :lo${kho}${vt} GROUP BY ma_vt`, p)) { const x = row(r.ma_vt); x.dq += num(r.q); x.dv += num(r.v); }
  for (const r of all(db, `SELECT ma_vt, SUM(sl_nhap) AS nq, SUM(tien_nhap) AS nv, SUM(sl_xuat) AS xq, SUM(tien_xuat) AS xv FROM kho_ps WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi${kho}${vt} GROUP BY ma_vt`, p)) {
    const x = row(r.ma_vt); x.nq += num(r.nq); x.nv += num(r.nv); x.xq += num(r.xq); x.xv += num(r.xv);
  }
  const rows = [...items.values()].filter(x => x.dq || x.dv || x.nq || x.nv || x.xq || x.xv).map(x => ({
    ma_vt: x.ma_vt, ten_vt: x.ten_vt, dvt: x.dvt, tk_vt: x.tk_vt,
    dau_sl: x.dq, dau_tien: x.dv, nhap_sl: x.nq, nhap_tien: x.nv, xuat_sl: x.xq, xuat_tien: x.xv,
    cuoi_sl: x.dq + x.nq - x.xq, cuoi_tien: x.dv + x.nv - x.xv,
  })).sort((a, b) => a.ma_vt.localeCompare(b.ma_vt));
  const totals = rows.reduce((t, r) => { for (const k of Object.keys(t)) t[k] += r[k]; return t; },
    { dau_tien: 0, nhap_tien: 0, xuat_tien: 0, cuoi_tien: 0 });
  return { tu: lo, den: hi, rows, totals };
}

/** Thẻ kho / sổ chi tiết vật tư: movements of one item with running quantity and value. */
export function stockCard(db, { nam, ma_vt, tu, den, ma_kho }) {
  if (!ma_vt) throw new HttpError(400, 'Chưa chọn vật tư');
  const item = db.prepare('SELECT ma_vt, ten_vt, dvt FROM dm_vt WHERE ma_vt = ?').get(ma_vt);
  if (!item) throw new HttpError(404, `Vật tư không tồn tại: ${ma_vt}`);
  const [lo, hi] = range(nam, tu, den);
  const kho = ma_kho ? ' AND ma_kho = :kho' : '';
  const p = { nam: Number(nam), vt: ma_vt, lo, hi };
  if (ma_kho) p.kho = ma_kho;
  const o = one(db, `SELECT COALESCE(SUM(so_luong),0) AS q, COALESCE(SUM(tien),0) AS v FROM ton_dau WHERE nam = :nam AND ma_vt = :vt${kho}`, p);
  const pr = one(db, `SELECT COALESCE(SUM(sl_nhap - sl_xuat),0) AS q, COALESCE(SUM(tien_nhap - tien_xuat),0) AS v FROM kho_ps WHERE nam = :nam AND ma_vt = :vt AND ngay_ct < :lo${kho}`, p);
  let q = num(o.q) + num(pr.q);
  let v = num(o.v) + num(pr.v);
  const open = { sl: q, tien: v };
  const rows = all(db, `SELECT * FROM kho_ps WHERE nam = :nam AND ma_vt = :vt AND ngay_ct BETWEEN :lo AND :hi${kho} ORDER BY ngay_ct, id`, p).map(r => {
    q += num(r.sl_nhap) - num(r.sl_xuat);
    v += num(r.tien_nhap) - num(r.tien_xuat);
    return { ngay_ct: r.ngay_ct, ma_ct: r.ma_ct, so_ct: r.so_ct, ct_id: r.ct_id, ma_kho: r.ma_kho, nhap_sl: r.sl_nhap, nhap_tien: r.tien_nhap, xuat_sl: r.sl_xuat, xuat_tien: r.tien_xuat, ton_sl: q, ton_tien: v };
  });
  return { ...item, tu: lo, den: hi, dau: open, rows, cuoi: { sl: q, tien: v } };
}

/** Items whose running quantity goes below zero at some date (issued before received). */
export function negativeStock(db, { nam, items: only }) {
  const out = [];
  const items = db.prepare('SELECT DISTINCT ma_vt FROM kho_ps WHERE nam = ?').all(Number(nam)).filter(r => !only || only.has(r.ma_vt));
  for (const { ma_vt } of items) {
    let q = num(db.prepare('SELECT COALESCE(SUM(so_luong),0) AS q FROM ton_dau WHERE nam = ? AND ma_vt = ?').get(Number(nam), ma_vt).q);
    let first = null;
    let min = 0;
    const diem = [];
    for (const r of db.prepare('SELECT * FROM kho_ps WHERE nam = ? AND ma_vt = ? ORDER BY ngay_ct, id').all(Number(nam), ma_vt)) {
      q += num(r.sl_nhap) - num(r.sl_xuat);
      if (q < -1e-9) { first ||= { ma_vt, ngay_ct: r.ngay_ct, so_ct: r.so_ct, ton_sl: q }; min = Math.min(min, q); diem.push({ key: `${ma_vt}|${r.ma_ct}|${r.so_ct}`, q }); }
    }
    if (first) out.push({ ...first, min_sl: min, diem });   // ton_sl = where it first goes negative, min_sl = the deepest point
  }
  return out;
}

export { COSTED };
