// Ledger-based reports. All amounts are in the accounting currency (tien, VND by default).
import { HttpError } from './vouchers.js';

const num = n => Number(n) || 0;
const yearStart = nam => `${nam}-01-01`;
const yearEnd = nam => `${nam}-12-31`;

function checkRange(nam, tu, den) {
  if (!/^\d{4}$/.test(String(nam))) throw new HttpError(400, 'Năm làm việc không hợp lệ');
  const tuNgay = tu || yearStart(nam);
  const denNgay = den || yearEnd(nam);
  for (const d of [tuNgay, denNgay]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'Ngày không hợp lệ (YYYY-MM-DD)');
  if (tuNgay > denNgay) throw new HttpError(400, 'Từ ngày phải nhỏ hơn hoặc bằng đến ngày');
  return { tuNgay, denNgay };
}

const startsWithAny = (tk, prefixes) => prefixes.some(p => tk.startsWith(p));
const splitList = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

/** Opening balances for the year as Map<`${tk}|${ma_dt}`, {tk, ma_dt, dr, cr}> */
function openingMap(db, nam) {
  const map = new Map();
  for (const r of db.prepare('SELECT tk, ma_dt, SUM(du_no) AS dr, SUM(du_co) AS cr FROM du_dau_tk WHERE nam = ? GROUP BY tk, ma_dt').all(nam)) {
    map.set(`${r.tk}|${r.ma_dt}`, { tk: r.tk, ma_dt: r.ma_dt, dr: num(r.dr), cr: num(r.cr) });
  }
  return map;
}

/** Postings in [lo, hi] of year nam, aggregated per (account, object) into the given map. */
function addPostings(db, map, nam, lo, hi) {
  const sql = `SELECT tk, ma_dt, SUM(dr) AS dr, SUM(cr) AS cr FROM (
      SELECT tk_no AS tk, ma_dt, tien AS dr, 0 AS cr FROM so_cai WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi
      UNION ALL
      SELECT tk_co AS tk, COALESCE(NULLIF(ma_dt2, ''), ma_dt) AS ma_dt, 0 AS dr, tien AS cr FROM so_cai WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi
    ) GROUP BY tk, ma_dt`;
  for (const r of db.prepare(sql).all({ nam, lo, hi })) {
    const key = `${r.tk}|${r.ma_dt}`;
    const cur = map.get(key) || { tk: r.tk, ma_dt: r.ma_dt, dr: 0, cr: 0 };
    cur.dr += num(r.dr);
    cur.cr += num(r.cr);
    map.set(key, cur);
  }
  return map;
}

function dayBefore(d) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- trial balance (Bảng cân đối số phát sinh)
export function trialBalance(db, { nam, tu, den, level }) {
  const { tuNgay, denNgay } = checkRange(nam, tu, den);
  const accounts = db.prepare('SELECT tk, ten_tk, ten_tk_eng, tk_me FROM dm_tk ORDER BY tk').all();
  const byTk = new Map(accounts.map(a => [a.tk, { ...a, o_dr: 0, o_cr: 0, p_dr: 0, p_cr: 0 }]));
  const ensure = tk => {
    if (!byTk.has(tk)) byTk.set(tk, { tk, ten_tk: '(không có trong danh mục)', ten_tk_eng: '', tk_me: '', o_dr: 0, o_cr: 0, p_dr: 0, p_cr: 0 });
    return byTk.get(tk);
  };
  const addUp = (tk, field, v) => {
    let cur = ensure(tk);
    const seen = new Set();
    while (cur && !seen.has(cur.tk)) {
      cur[field] += v;
      seen.add(cur.tk);
      cur = cur.tk_me ? byTk.get(cur.tk_me) : null;
    }
  };

  for (const r of openingMap(db, nam).values()) { addUp(r.tk, 'o_dr', r.dr); addUp(r.tk, 'o_cr', r.cr); }
  const pre = new Map();
  if (tuNgay > yearStart(nam)) addPostings(db, pre, nam, yearStart(nam), dayBefore(tuNgay));
  for (const r of pre.values()) { addUp(r.tk, 'o_dr', r.dr); addUp(r.tk, 'o_cr', r.cr); }
  const mov = addPostings(db, new Map(), nam, tuNgay, denNgay);
  for (const r of mov.values()) { addUp(r.tk, 'p_dr', r.dr); addUp(r.tk, 'p_cr', r.cr); }

  const depth = tk => { let d = 1, cur = byTk.get(tk); while (cur?.tk_me && byTk.has(cur.tk_me)) { d++; cur = byTk.get(cur.tk_me); } return d; };
  const rows = [...byTk.values()].sort((a, b) => a.tk.localeCompare(b.tk)).map(a => {
    const open = a.o_dr - a.o_cr;
    const close = open + a.p_dr - a.p_cr;
    return {
      tk: a.tk, ten_tk: a.ten_tk, ten_tk_eng: a.ten_tk_eng, bac: depth(a.tk),
      dau_no: open > 0 ? open : 0, dau_co: open < 0 ? -open : 0,
      ps_no: a.p_dr, ps_co: a.p_cr,
      cuoi_no: close > 0 ? close : 0, cuoi_co: close < 0 ? -close : 0,
    };
  }).filter(r => (!level || r.bac <= Number(level)) && Object.entries(r).some(([k, v]) => /^(dau|ps|cuoi)_/.test(k) && v !== 0));

  const totals = { dau_no: 0, dau_co: 0, ps_no: 0, ps_co: 0, cuoi_no: 0, cuoi_co: 0 };
  for (const r of rows) if (r.bac === 1) for (const k of Object.keys(totals)) totals[k] += r[k];
  return { tu: tuNgay, den: denNgay, rows, totals };
}

// ---------------------------------------------------------------- account ledger (Sổ chi tiết tài khoản / công nợ / sổ quỹ)
export function accountLedger(db, { nam, tk, tu, den, ma_dt }) {
  if (!tk) throw new HttpError(400, 'Chưa chọn tài khoản');
  const { tuNgay, denNgay } = checkRange(nam, tu, den);
  const acct = db.prepare('SELECT tk, ten_tk FROM dm_tk WHERE tk = ?').get(tk);
  if (!acct) throw new HttpError(404, `Tài khoản không tồn tại: ${tk}`);
  const obj = ma_dt || '';
  const p = { nam: Number(nam), like: `${tk}%` };
  const o = db.prepare(`SELECT COALESCE(SUM(du_no),0) AS dr, COALESCE(SUM(du_co),0) AS cr FROM du_dau_tk
      WHERE nam = :nam AND tk LIKE :like${obj ? ' AND ma_dt = :obj' : ''}`).get(obj ? { ...p, obj } : p);
  let openNet = num(o.dr) - num(o.cr);
  if (tuNgay > yearStart(nam)) {
    const pre = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN tk_no LIKE :like AND (:obj = '' OR ma_dt = :obj) THEN tien ELSE 0 END),0) AS dr,
        COALESCE(SUM(CASE WHEN tk_co LIKE :like AND (:obj = '' OR COALESCE(NULLIF(ma_dt2, ''), ma_dt) = :obj) THEN tien ELSE 0 END),0) AS cr
        FROM so_cai WHERE nam = :nam AND ngay_ct >= :lo AND ngay_ct < :hi AND (tk_no LIKE :like OR tk_co LIKE :like)`)
      .get({ ...p, obj, lo: yearStart(nam), hi: tuNgay });
    openNet += num(pre.dr) - num(pre.cr);
  }

  const entries = db.prepare(`SELECT s.*, dt.ten_dt FROM so_cai s LEFT JOIN dm_dt dt ON dt.ma_dt = s.ma_dt
      WHERE s.nam = :nam AND s.ngay_ct BETWEEN :lo AND :hi AND (s.tk_no LIKE :like OR s.tk_co LIKE :like)
      ORDER BY s.ngay_ct, s.id`).all({ ...p, lo: tuNgay, hi: denNgay });

  let balance = openNet;
  let totalDr = 0;
  let totalCr = 0;
  const rows = [];
  for (const e of entries) {
    const sides = [];
    const coObj = e.ma_dt2 || e.ma_dt;
    if (e.tk_no.startsWith(tk) && (!obj || e.ma_dt === obj)) sides.push({ ps_no: num(e.tien), ps_co: 0, tk_du: e.tk_co });
    if (e.tk_co.startsWith(tk) && (!obj || coObj === obj)) sides.push({ ps_no: 0, ps_co: num(e.tien), tk_du: e.tk_no });
    for (const s of sides) {
      balance += s.ps_no - s.ps_co;
      totalDr += s.ps_no;
      totalCr += s.ps_co;
      rows.push({
        ngay_ct: e.ngay_ct, ma_ct: e.ma_ct, so_ct: e.so_ct, ct_id: e.ct_id, dien_giai: e.dien_giai,
        ma_dt: e.ma_dt, ten_dt: e.ten_dt || '', tk_du: s.tk_du, ps_no: s.ps_no, ps_co: s.ps_co,
        du_no: balance > 0 ? balance : 0, du_co: balance < 0 ? -balance : 0,
      });
    }
  }
  return {
    tk: acct.tk, ten_tk: acct.ten_tk, tu: tuNgay, den: denNgay, ma_dt: ma_dt || '',
    dau_no: openNet > 0 ? openNet : 0, dau_co: openNet < 0 ? -openNet : 0,
    tong_ps_no: totalDr, tong_ps_co: totalCr,
    cuoi_no: balance > 0 ? balance : 0, cuoi_co: balance < 0 ? -balance : 0,
    rows,
  };
}

// ---------------------------------------------------------------- receivable/payable summary per object
export function debtSummary(db, { nam, tk, tu, den }) {
  if (!tk) throw new HttpError(400, 'Chưa chọn tài khoản công nợ');
  const { tuNgay, denNgay } = checkRange(nam, tu, den);
  const prefixes = splitList(tk);
  const open = new Map();
  const touch = (ma_dt) => {
    if (!open.has(ma_dt)) open.set(ma_dt, { ma_dt, o: 0, dr: 0, cr: 0 });
    return open.get(ma_dt);
  };
  for (const r of openingMap(db, nam).values()) if (startsWithAny(r.tk, prefixes)) touch(r.ma_dt).o += r.dr - r.cr;
  const pre = tuNgay > yearStart(nam) ? addPostings(db, new Map(), nam, yearStart(nam), dayBefore(tuNgay)) : new Map();
  for (const r of pre.values()) if (startsWithAny(r.tk, prefixes)) touch(r.ma_dt).o += r.dr - r.cr;
  for (const r of addPostings(db, new Map(), nam, tuNgay, denNgay).values()) if (startsWithAny(r.tk, prefixes)) {
    const t = touch(r.ma_dt);
    t.dr += r.dr;
    t.cr += r.cr;
  }
  const names = new Map(db.prepare('SELECT ma_dt, ten_dt FROM dm_dt').all().map(r => [r.ma_dt, r.ten_dt]));
  const rows = [...open.values()].map(x => {
    const close = x.o + x.dr - x.cr;
    return {
      ma_dt: x.ma_dt, ten_dt: names.get(x.ma_dt) || (x.ma_dt ? '(không có trong danh mục)' : '(chưa chỉ định đối tượng)'),
      dau_no: x.o > 0 ? x.o : 0, dau_co: x.o < 0 ? -x.o : 0, ps_no: x.dr, ps_co: x.cr,
      cuoi_no: close > 0 ? close : 0, cuoi_co: close < 0 ? -close : 0,
    };
  }).filter(r => r.dau_no || r.dau_co || r.ps_no || r.ps_co).sort((a, b) => a.ma_dt.localeCompare(b.ma_dt));
  const totals = rows.reduce((t, r) => { for (const k of Object.keys(t)) t[k] += r[k]; return t; },
    { dau_no: 0, dau_co: 0, ps_no: 0, ps_co: 0, cuoi_no: 0, cuoi_co: 0 });
  return { tk, tu: tuNgay, den: denNgay, rows, totals };
}

// ---------------------------------------------------------------- B01 balance sheet / B02 income statement
function evalFormula(formula, valueOf) {
  let total = 0;
  for (const m of formula.matchAll(/([+-]?)(\w+)/g)) total += (m[1] === '-' ? -1 : 1) * valueOf(m[2]);
  return total;
}

export function balanceSheet(db, { nam, den }) {
  const { denNgay } = checkRange(nam, null, den);
  const lines = db.prepare("SELECT * FROM bc_mau WHERE mau = 'B01' ORDER BY stt").all();
  const open = openingMap(db, nam);
  const close = new Map([...open].map(([k, v]) => [k, { ...v }]));
  addPostings(db, close, nam, yearStart(nam), denNgay);
  const movOnly = addPostings(db, new Map(), nam, yearStart(nam), denNgay);

  const leaf = (line, bal, includePl) => {
    const prefixes = splitList(line.tk);
    if (!prefixes.length && line.loai_ts !== 'P') return 0;
    const sign = line.ts_nc === 'N' ? -1 : 1;
    if (line.loai_ts === 'L') {
      const perObject = new Map();
      for (const r of bal.values()) if (startsWithAny(r.tk, prefixes)) perObject.set(r.ma_dt, (perObject.get(r.ma_dt) || 0) + r.dr - r.cr);
      let sum = 0;
      for (const net of perObject.values()) sum += sign * net > 0 ? sign * net : 0;
      return sum;
    }
    let net = 0;
    for (const r of bal.values()) if (startsWithAny(r.tk, prefixes)) net += r.dr - r.cr;
    if (line.loai_ts === 'P' && includePl) {
      for (const r of movOnly.values()) if (/^[5-8]/.test(r.tk) || r.tk.startsWith('911')) net += r.dr - r.cr;
    }
    return sign * net;
  };

  const byCode = new Map(lines.filter(l => l.ma_so).map(l => [l.ma_so, l]));
  const compute = (bal, includePl) => {
    const memo = new Map();
    const value = code => {
      if (memo.has(code)) return memo.get(code);
      const line = byCode.get(code);
      memo.set(code, 0);                       // guards against cyclic formulas
      const v = !line ? 0 : line.cong_thuc ? evalFormula(line.cong_thuc, value) : leaf(line, bal, includePl);
      memo.set(code, v);
      return v;
    };
    for (const code of byCode.keys()) value(code);
    return memo;
  };
  const cuoi = compute(close, true);
  const dau = compute(open, false);

  const rows = lines.filter(l => l.in_ck === 'C').map(l => ({
    ma_so: l.ma_so, chi_tieu: l.chi_tieu, chi_tieu_e: l.chi_tieu_e, bold: l.bold === 'C', bac: l.bac, ts_nc: l.ts_nc,
    thuyet_minh: l.thuyet_minh, cuoi_ky: l.ma_so ? cuoi.get(l.ma_so) : null, dau_nam: l.ma_so ? dau.get(l.ma_so) : null,
  }));
  const tongTs = cuoi.get('270') || 0;
  const tongNv = cuoi.get('440') || 0;
  return { den: denNgay, rows, can_doi: Math.abs(tongTs - tongNv) < 0.5, chenh_lech: tongTs - tongNv };
}

export function incomeStatement(db, { nam, tu, den }) {
  const { tuNgay, denNgay } = checkRange(nam, tu, den);
  const lines = db.prepare("SELECT * FROM bc_mau WHERE mau = 'B02' ORDER BY stt").all();
  const shift = d => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;

  const leaf = (line, namX, lo, hi) => {
    const prefixes = splitList(line.tk);
    if (!prefixes.length) return 0;
    const side = line.loai_ps === 'NO' ? 'tk_no' : line.loai_ps === 'CO' ? 'tk_co' : null;
    if (!side) return 0;
    const other = side === 'tk_no' ? 'tk_co' : 'tk_no';
    const du = splitList(line.tk_du);
    const notDu = splitList(line.not_tk_du);
    const total = (accountSide, counterSide, withDu) => {
      const p = { nam: namX, lo, hi };
      const cond = [`(${prefixes.map((x, i) => { p[`t${i}`] = `${x}%`; return `${accountSide} LIKE :t${i}`; }).join(' OR ')})`];
      if (withDu && du.length) cond.push(`(${du.map((x, i) => { p[`d${i}`] = `${x}%`; return `${counterSide} LIKE :d${i}`; }).join(' OR ')})`);
      for (const [i, x] of notDu.entries()) { p[`n${i}`] = `${x}%`; cond.push(`${counterSide} NOT LIKE :n${i}`); }
      return num(db.prepare(`SELECT COALESCE(SUM(tien),0) AS v FROM so_cai WHERE nam = :nam AND ngay_ct BETWEEN :lo AND :hi AND ${cond.join(' AND ')}`).get(p).v);
    };
    // lines of an account are net of the opposite side (e.g. cost of goods returned is credited to 632), closing entries excluded
    return total(side, other, true) - (du.length ? 0 : total(other, side, false));
  };

  const compute = (namX, lo, hi) => {
    const byCode = new Map(lines.map(l => [l.ma_so, l]));
    const memo = new Map();
    const value = code => {
      if (memo.has(code)) return memo.get(code);
      const line = byCode.get(code);
      memo.set(code, 0);
      const v = !line ? 0 : line.cong_thuc ? evalFormula(line.cong_thuc, value) : leaf(line, namX, lo, hi);
      memo.set(code, v);
      return v;
    };
    for (const code of byCode.keys()) value(code);
    return memo;
  };
  const kyNay = compute(Number(nam), tuNgay, denNgay);
  const kyTruoc = compute(Number(nam) - 1, shift(tuNgay), shift(denNgay));

  const rows = lines.filter(l => l.in_ck === 'C').map(l => ({
    ma_so: l.ma_so, chi_tieu: l.chi_tieu, chi_tieu_e: l.chi_tieu_e, bold: l.bold === 'C', bac: l.bac,
    thuyet_minh: l.thuyet_minh, ky_nay: kyNay.get(l.ma_so) || 0, ky_truoc: kyTruoc.get(l.ma_so) || 0,
  }));
  return { tu: tuNgay, den: denNgay, rows };
}
