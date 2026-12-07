// Opening balances of accounts per working year (replaces the year's rows).
import { tx } from '../db.js';
import { HttpError, writeLog, assertUnlocked } from './vouchers.js';

/**
 * Chuyển số dư sang năm sau: the closing balances of year `nam` (opening + postings) become the opening balances of
 * nam+1 — per account, per object for accounts tracked by object (công nợ) and per currency — plus the closing stock
 * per warehouse and item. Last year's profit (4212) is moved to 4211 (Nợ 4212 / Có 4211 at the start of the new year).
 * Refused while revenue / expense accounts still have a balance (December not closed), or when nam+1 already has
 * opening data and `ghi_de` is not set. A copy of the database is taken before writing.
 */
export function chuyenSoDu(db, { nam, ghi_de = false, preview = false }, user, backupFirst) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm không hợp lệ');
  const y = Number(nam); const next = y + 1;
  const tkInfo = db.prepare('SELECT tk_dt FROM dm_tk WHERE tk = ?');
  const tracked = tk => tkInfo.get(tk)?.tk_dt === 'C';
  const bal = new Map();                        // `${tk}|${obj}|${tte}` -> { tk, ma_dt, ma_tte, v, nt }
  const add = (tk, obj, tte, v, nt) => {
    const o = tracked(tk) ? obj || '' : '';
    const k = `${tk}|${o}|${tte || 'VND'}`;
    const g = bal.get(k) || { tk, ma_dt: o, ma_tte: tte || 'VND', v: 0, nt: 0 };
    g.v += Number(v) || 0; g.nt += Number(nt) || 0;
    bal.set(k, g);
  };
  for (const r of db.prepare('SELECT * FROM du_dau_tk WHERE nam = ?').all(y)) add(r.tk, r.ma_dt, r.ma_tte, r.du_no - r.du_co, r.du_no_nt - r.du_co_nt);
  for (const r of db.prepare('SELECT tk_no, tk_co, ma_dt, ma_dt2, ma_tte, tien, tien_nt FROM so_cai WHERE nam = ?').all(y)) {
    add(r.tk_no, r.ma_dt, r.ma_tte, r.tien, r.ma_tte === 'VND' ? 0 : r.tien_nt);
    add(r.tk_co, r.ma_dt2 || r.ma_dt, r.ma_tte, -r.tien, r.ma_tte === 'VND' ? 0 : -r.tien_nt);
  }
  // December must be closed: revenue, expense and 911 accounts carry no balance into a new year
  const open = [...bal.values()].filter(g => /^[5-9]/.test(g.tk) && Math.abs(g.v) >= 0.5);
  if (open.length) {
    const tks = [...new Set(open.map(g => g.tk))].slice(0, 8).join(', ');
    throw new HttpError(400, `Năm ${y} chưa kết chuyển hết: các tài khoản ${tks} còn số dư. Chạy "Chạy cuối tháng" cho tháng 12/${y} (hoặc Kết chuyển cuối kỳ) rồi chuyển số dư lại.`);
  }
  // last year's profit: 4212 → 4211
  let laiNamTruoc = 0;
  for (const g of [...bal.values()].filter(g => g.tk.startsWith('4212'))) { laiNamTruoc += -g.v; add('4211', '', g.ma_tte, g.v, g.nt); g.v = 0; g.nt = 0; }
  const rows = [...bal.values()].filter(g => Math.abs(g.v) >= 0.5 || Math.abs(g.nt) >= 0.005).sort((a, b) => a.tk.localeCompare(b.tk) || a.ma_dt.localeCompare(b.ma_dt))
    .map(g => ({ tk: g.tk, ma_dt: g.ma_dt, ma_tte: g.ma_tte, du_no: g.v > 0 ? Math.round(g.v) : 0, du_co: g.v < 0 ? Math.round(-g.v) : 0,
      du_no_nt: g.v > 0 ? g.nt : 0, du_co_nt: g.v < 0 ? -g.nt : 0 }));
  const tongNo = rows.reduce((s, r) => s + r.du_no, 0); const tongCo = rows.reduce((s, r) => s + r.du_co, 0);
  // stock per warehouse and item
  const stock = db.prepare(`SELECT ma_kho, ma_vt, SUM(q) AS so_luong, SUM(v) AS tien FROM (
      SELECT ma_kho, ma_vt, so_luong AS q, tien AS v FROM ton_dau WHERE nam = ?
      UNION ALL SELECT ma_kho, ma_vt, sl_nhap - sl_xuat, tien_nhap - tien_xuat FROM kho_ps WHERE nam = ?)
    GROUP BY ma_kho, ma_vt HAVING ABS(SUM(q)) > 1e-9 OR ABS(SUM(v)) >= 0.5`).all(y, y);
  const summary = { nam: y, nam_moi: next, so_dong: rows.length, tong_no: tongNo, tong_co: tongCo, can_doi: Math.abs(tongNo - tongCo) < 1,
    lai_nam_truoc: Math.round(laiNamTruoc), so_ton_kho: stock.length };
  const has = db.prepare('SELECT (SELECT COUNT(*) FROM du_dau_tk WHERE nam = ?) + (SELECT COUNT(*) FROM ton_dau WHERE nam = ?) AS n').get(next, next).n;
  if (preview) return { ...summary, da_co_so_du: has > 0, dong: rows.slice(0, 200) };
  assertUnlocked(db, `${next}-01-01`, 'số dư đầu kỳ');
  if (has && !ghi_de) throw new HttpError(409, `Năm ${next} đã có số dư đầu kỳ. Chọn "Ghi đè" nếu muốn thay bằng số dư cuối năm ${y}.`);
  const backup = typeof backupFirst === 'function' ? backupFirst(db, `truoc-chuyen-so-du-${next}`) : '';
  return tx(db, () => {
    db.prepare('DELETE FROM du_dau_tk WHERE nam = ?').run(next);
    db.prepare('DELETE FROM ton_dau WHERE nam = ?').run(next);
    const ins = db.prepare('INSERT INTO du_dau_tk (nam, tk, ma_dt, ma_tte, du_no_nt, du_no, du_co_nt, du_co) VALUES (?,?,?,?,?,?,?,?)');
    for (const r of rows) ins.run(next, r.tk, r.ma_dt, r.ma_tte, r.du_no_nt, r.du_no, r.du_co_nt, r.du_co);
    const insS = db.prepare('INSERT INTO ton_dau (nam, ma_kho, ma_vt, so_luong, tien) VALUES (?,?,?,?,?)');
    for (const s of stock) insS.run(next, s.ma_kho, s.ma_vt, s.so_luong, Math.round(s.tien));
    writeLog(db, user, 'opening.carry', 'du_dau_tk', String(next), `${rows.length} dòng, tồn kho ${stock.length}`);
    return { ...summary, sao_luu: backup };
  });
}

export function saveOpening(db, nam, rows, user) {
  if (!/^\d{4}$/.test(String(nam)) || !Array.isArray(rows)) throw new HttpError(400, 'Dữ liệu không hợp lệ');
  assertUnlocked(db, `${nam}-01-01`, 'số dư đầu kỳ');
  return tx(db, () => {
    const getTk = db.prepare('SELECT tk_dt, (SELECT COUNT(*) FROM dm_tk c WHERE c.tk_me = dm_tk.tk) AS children FROM dm_tk WHERE tk = ?');
    db.prepare('DELETE FROM du_dau_tk WHERE nam = ?').run(Number(nam));
    const ins = db.prepare(`INSERT INTO du_dau_tk (nam, tk, ma_dt, ma_tte, du_no_nt, du_no, du_co_nt, du_co) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (nam, tk, ma_dt, ma_tte) DO UPDATE SET du_no_nt = du_no_nt + excluded.du_no_nt, du_no = du_no + excluded.du_no,
      du_co_nt = du_co_nt + excluded.du_co_nt, du_co = du_co + excluded.du_co`);
    let no = 0;
    let co = 0;
    rows.forEach((r, i) => {
      const tk = String(r.tk || '').trim();
      const acct = getTk.get(tk);
      const n = i + 1;
      if (!acct) throw new HttpError(400, `Dòng ${n}: tài khoản không tồn tại: ${tk}`);
      if (acct.children > 0) throw new HttpError(400, `Dòng ${n}: tài khoản ${tk} có tài khoản con`);
      const maDt = String(r.ma_dt || '').trim();
      if (acct.tk_dt === 'C' && !maDt) throw new HttpError(400, `Dòng ${n}: tài khoản ${tk} theo dõi công nợ, phải nhập đối tượng`);
      if (maDt && !db.prepare('SELECT 1 FROM dm_dt WHERE ma_dt = ?').get(maDt)) throw new HttpError(400, `Dòng ${n}: đối tượng không tồn tại: ${maDt}`);
      const f = k => Math.round(Number(r[k]) || 0);
      if (f('du_no') < 0 || f('du_co') < 0) throw new HttpError(400, `Dòng ${n}: số dư không được âm`);
      ins.run(Number(nam), tk, maDt, String(r.ma_tte || 'VND'), Number(r.du_no_nt) || 0, f('du_no'), Number(r.du_co_nt) || 0, f('du_co'));
      no += f('du_no');
      co += f('du_co');
    });
    writeLog(db, user, 'opening.save', 'du_dau_tk', String(nam), `rows=${rows.length}`);
    return { ok: true, rows: rows.length, tong_no: no, tong_co: co, can_doi: no === co };
  });
}
