-- Master Business 2013 (APP_TNHH) clone - SQLite schema.
-- Column names follow the original VFP/SQL Server fields recovered from the .SCX forms
-- (Tk, Ten_Tk, Tk_Me, Ma_Dt, Ma_Vt, Ma_Ct, So_Ct, Ngay_Ct, Tk_No, Tk_Co, Tien_Nt, ...), lower-cased.
PRAGMA foreign_keys = ON;

-- Company / working unit (DvcsInfo form)
CREATE TABLE IF NOT EXISTS dvcs (
  ma_dvcs      TEXT PRIMARY KEY,
  ten_dvcs     TEXT NOT NULL,
  dia_chi      TEXT DEFAULT '',
  dc_eng       TEXT DEFAULT '',
  tel          TEXT DEFAULT '',
  fax          TEXT DEFAULT '',
  email        TEXT DEFAULT '',
  ma_thue      TEXT DEFAULT '',
  dc_vat       TEXT DEFAULT '',
  quan_vat     TEXT DEFAULT '',
  tp_vat       TEXT DEFAULT '',
  nguoi_dai_dien TEXT DEFAULT '',
  ke_toan_truong TEXT DEFAULT '',
  nguoi_lap_bieu TEXT DEFAULT '',
  nganh_nghe   TEXT DEFAULT '',
  ma_cqt       TEXT DEFAULT '',
  ten_cqt      TEXT DEFAULT '',
  dai_ly_thue  TEXT DEFAULT '',
  mst_dai_ly   TEXT DEFAULT ''
);

-- Invoice types (loại hóa đơn / ký hiệu mẫu số)
CREATE TABLE IF NOT EXISTS dm_lhd (
  ma_lhd   TEXT PRIMARY KEY,
  ten_lhd  TEXT NOT NULL,
  mau_so   TEXT DEFAULT '',
  ghi_chu  TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1
);

-- System parameters (M00Memvar): key/value
CREATE TABLE IF NOT EXISTS memvar (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  descr TEXT DEFAULT ''
);

-- Users / sessions
CREATE TABLE IF NOT EXISTS users (
  user_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE,
  full_name  TEXT DEFAULT '',
  pass_hash  TEXT NOT NULL,
  is_admin   INTEGER NOT NULL DEFAULT 0,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS action_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL DEFAULT (datetime('now')),
  user_name  TEXT DEFAULT '',
  action     TEXT NOT NULL,
  entity     TEXT DEFAULT '',
  key        TEXT DEFAULT '',
  detail     TEXT DEFAULT ''
);

-- Chart of accounts (DmTk). tk_* flags use the original 'C'/'K' (Co/Khong) convention.
CREATE TABLE IF NOT EXISTS dm_tk (
  tk         TEXT PRIMARY KEY,
  ten_tk     TEXT NOT NULL,
  ten_tk_eng TEXT DEFAULT '',
  tk_me      TEXT DEFAULT '',
  tk_nt      TEXT NOT NULL DEFAULT 'K',   -- foreign-currency account
  tk_dt      TEXT NOT NULL DEFAULT 'K',   -- tracked per object (cong no)
  tk_gt      TEXT NOT NULL DEFAULT 'K',   -- cost-price account
  tk_km      TEXT NOT NULL DEFAULT 'K',   -- expense item (khoan muc)
  tk_bp      TEXT NOT NULL DEFAULT 'K',   -- department
  tk_sc      TEXT NOT NULL DEFAULT 'K',   -- general ledger (so cai) account
  so_tk_nh   TEXT DEFAULT '',
  ten_nh     TEXT DEFAULT '',
  ten_tp_nh  TEXT DEFAULT '',
  ma_loai1   TEXT DEFAULT '', ma_loai2 TEXT DEFAULT '', ma_loai3 TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_dm_tk_me ON dm_tk(tk_me);

-- Object groups + objects (customers, suppliers, staff...)
CREATE TABLE IF NOT EXISTS dm_nh_dt (
  ma_nh_dt  TEXT PRIMARY KEY,
  ten_nh_dt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dm_dt (
  ma_dt       TEXT PRIMARY KEY,
  ten_dt      TEXT NOT NULL,
  dia_chi     TEXT DEFAULT '',
  doi_tac     TEXT DEFAULT '',
  so_tk_nh    TEXT DEFAULT '',
  ngan_hang   TEXT DEFAULT '',
  dien_thoai  TEXT DEFAULT '',
  ma_nh_dt    TEXT DEFAULT '',
  ma_so_thue  TEXT DEFAULT '',
  loai_dt     INTEGER NOT NULL DEFAULT 2,   -- 0 retail, 1 individual, 2 organisation
  is_active   INTEGER NOT NULL DEFAULT 1,
  so_cmnd     TEXT DEFAULT '', ngay_cap TEXT DEFAULT '', noi_cap TEXT DEFAULT ''
);

-- Item groups, warehouses, items
CREATE TABLE IF NOT EXISTS dm_nh_vt (
  ma_nh  TEXT PRIMARY KEY,
  ten_nh TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dm_kho (
  ma_kho  TEXT PRIMARY KEY,
  ten_kho TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dm_vt (
  ma_vt     TEXT PRIMARY KEY,
  ten_vt    TEXT NOT NULL,
  dvt       TEXT DEFAULT '',
  ma_nh     TEXT DEFAULT '',
  loai_vt   TEXT DEFAULT '',
  tk_vt     TEXT DEFAULT '',    -- inventory account
  tk_gv     TEXT DEFAULT '',    -- cost of goods account
  tk_dt     TEXT DEFAULT '',    -- revenue account
  tk_hbtl   TEXT DEFAULT '',    -- sales returns account
  tk_ckhb   TEXT DEFAULT '',    -- sales discount account
  gia_mua   REAL NOT NULL DEFAULT 0,
  gia_ban   REAL NOT NULL DEFAULT 0,
  he_so0    REAL NOT NULL DEFAULT 1,
  he_so1    REAL NOT NULL DEFAULT 1,
  dvt0      TEXT DEFAULT '', dvt1 TEXT DEFAULT '',
  sl_ton_min REAL NOT NULL DEFAULT 0,
  sl_ton_max REAL NOT NULL DEFAULT 0,
  thue_ttdb REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

-- Tax table (DmThue): loai_thue 1 = input, 2 = output
CREATE TABLE IF NOT EXISTS dm_thue (
  ma_thue   TEXT PRIMARY KEY,
  ten_thue  TEXT NOT NULL,
  loai_thue INTEGER NOT NULL DEFAULT 1,
  khau_tru  INTEGER NOT NULL DEFAULT 1,
  gia_co_thue INTEGER NOT NULL DEFAULT 0,
  thue_suat REAL NOT NULL DEFAULT 0,
  tk_thue   TEXT DEFAULT ''
);

-- Currencies / exchange rates
CREATE TABLE IF NOT EXISTS dm_tte (
  ma_tte  TEXT PRIMARY KEY,
  ten_tte TEXT NOT NULL,
  ty_gia  REAL NOT NULL DEFAULT 1
);

-- Transaction types (DmNx): K accounting vouchers / V inventory vouchers
CREATE TABLE IF NOT EXISTS dm_nx (
  ma_nx   TEXT PRIMARY KEY,
  ten_nx  TEXT NOT NULL,
  ma_nvu  TEXT NOT NULL DEFAULT 'K',
  loai_ct INTEGER NOT NULL DEFAULT 3,         -- 1 in, 2 out, 3 other
  dk_so_cai TEXT NOT NULL DEFAULT 'C',
  tk_ngam_dinh TEXT DEFAULT ''
);

-- Voucher types (DmCt)
CREATE TABLE IF NOT EXISTS dm_ct (
  ma_ct   TEXT PRIMARY KEY,
  ten_ct  TEXT NOT NULL,
  ten_ct_eng TEXT DEFAULT '',
  tk_mac_dinh TEXT DEFAULT '',                -- default cash/bank account on header
  chieu   TEXT NOT NULL DEFAULT 'K',          -- T = receipt (header account debited), C = payment, K = free
  enabled INTEGER NOT NULL DEFAULT 1
);

-- Cost items (khoan muc), departments, contracts, products - minimal catalogs
CREATE TABLE IF NOT EXISTS dm_km (ma_km TEXT PRIMARY KEY, ten_km TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dm_bp (ma_bp TEXT PRIMARY KEY, ten_bp TEXT NOT NULL);
-- products / construction projects (công trình): ma_dt = customer (chủ đầu tư), tinh = province of the site, trang_thai 0 in progress / 1 handed over
CREATE TABLE IF NOT EXISTS dm_sp (ma_sp TEXT PRIMARY KEY, ten_sp TEXT NOT NULL, ma_dt TEXT DEFAULT '', tinh TEXT DEFAULT '', trang_thai INTEGER NOT NULL DEFAULT 0,
  dd_dau REAL NOT NULL DEFAULT 0);   -- dd_dau: project's TK 154 balance when the books were started in this program
CREATE TABLE IF NOT EXISTS dm_hd (ma_hd TEXT PRIMARY KEY, ten_hd TEXT NOT NULL, ma_dt TEXT DEFAULT '');

-- Voucher header (Ct) and lines (CtCt). One header per voucher; posted entries in so_cai.
CREATE TABLE IF NOT EXISTS ct (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_ct      TEXT NOT NULL REFERENCES dm_ct(ma_ct),
  so_ct      TEXT NOT NULL,
  ngay_ct    TEXT NOT NULL,                   -- YYYY-MM-DD
  nam        INTEGER NOT NULL,
  ma_dt      TEXT DEFAULT '',
  ong_ba     TEXT DEFAULT '',
  dia_chi    TEXT DEFAULT '',
  ma_nx      TEXT DEFAULT '',
  ma_tte     TEXT NOT NULL DEFAULT 'VND',
  ty_gia     REAL NOT NULL DEFAULT 1,
  tk         TEXT DEFAULT '',                 -- header (cash/bank) account for PT/PC/BC/BN
  dien_giai0 TEXT DEFAULT '',
  ct_di_kem  TEXT DEFAULT '',
  han_tt     TEXT DEFAULT '',
  trang_thai INTEGER NOT NULL DEFAULT 5,
  ttien_nt   REAL NOT NULL DEFAULT 0,
  ttien      REAL NOT NULL DEFAULT 0,
  ttien_nt3  REAL NOT NULL DEFAULT 0,
  ttien3     REAL NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (ma_ct, so_ct, nam)
);
CREATE INDEX IF NOT EXISTS ix_ct_date ON ct(ngay_ct);
CREATE INDEX IF NOT EXISTS ix_ct_dt ON ct(ma_dt);

CREATE TABLE IF NOT EXISTS ct_ct (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ct_id     INTEGER NOT NULL REFERENCES ct(id) ON DELETE CASCADE,
  stt       INTEGER NOT NULL,
  tk_no     TEXT NOT NULL DEFAULT '',
  tk_co     TEXT NOT NULL DEFAULT '',
  tien_nt   REAL NOT NULL DEFAULT 0,
  tien      REAL NOT NULL DEFAULT 0,
  ma_thue   TEXT DEFAULT '',
  tien_nt3  REAL NOT NULL DEFAULT 0,
  tien3     REAL NOT NULL DEFAULT 0,
  tk_no3    TEXT DEFAULT '',
  tk_co3    TEXT DEFAULT '',
  ma_dt     TEXT DEFAULT '',
  ma_km     TEXT DEFAULT '',
  ma_sp     TEXT DEFAULT '',
  ma_bp     TEXT DEFAULT '',
  ma_hd     TEXT DEFAULT '',
  dien_giai TEXT DEFAULT '',
  so_ct0    TEXT DEFAULT '',
  ngay_ct0  TEXT DEFAULT '',
  so_seri0  TEXT DEFAULT '',
  mau_ct0   TEXT DEFAULT '',
  ten_dtgtgt TEXT DEFAULT '',
  ma_dtgtgt TEXT DEFAULT '',
  ten_vt    TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_ct_ct_ct ON ct_ct(ct_id);

-- General ledger postings derived from vouchers (one row per debit/credit pair)
CREATE TABLE IF NOT EXISTS so_cai (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ct_id     INTEGER NOT NULL REFERENCES ct(id) ON DELETE CASCADE,
  stt       INTEGER NOT NULL,
  is_vat    INTEGER NOT NULL DEFAULT 0,
  ngay_ct   TEXT NOT NULL,
  nam       INTEGER NOT NULL,
  ma_ct     TEXT NOT NULL,
  so_ct     TEXT NOT NULL,
  tk_no     TEXT NOT NULL,
  tk_co     TEXT NOT NULL,
  ma_dt     TEXT DEFAULT '',
  ma_tte    TEXT NOT NULL DEFAULT 'VND',
  ty_gia    REAL NOT NULL DEFAULT 1,
  tien_nt   REAL NOT NULL DEFAULT 0,
  tien      REAL NOT NULL DEFAULT 0,
  dien_giai TEXT DEFAULT '',
  ma_km     TEXT DEFAULT '', ma_sp TEXT DEFAULT '', ma_bp TEXT DEFAULT '', ma_hd TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_sc_date ON so_cai(ngay_ct);
CREATE INDEX IF NOT EXISTS ix_sc_no ON so_cai(tk_no);
CREATE INDEX IF NOT EXISTS ix_sc_co ON so_cai(tk_co);
CREATE INDEX IF NOT EXISTS ix_sc_ct ON so_cai(ct_id);

-- Opening balances per year (Du dau tai khoan)
CREATE TABLE IF NOT EXISTS du_dau_tk (
  nam      INTEGER NOT NULL,
  tk       TEXT NOT NULL,
  ma_dt    TEXT NOT NULL DEFAULT '',
  ma_tte   TEXT NOT NULL DEFAULT 'VND',
  du_no_nt REAL NOT NULL DEFAULT 0,
  du_no    REAL NOT NULL DEFAULT 0,
  du_co_nt REAL NOT NULL DEFAULT 0,
  du_co    REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (nam, tk, ma_dt, ma_tte)
);

-- Financial statement templates (M10QTQT01Z_2 = B01, M10QTQT021_2 = B02, from TT200 update packages)
CREATE TABLE IF NOT EXISTS bc_mau (
  mau        TEXT NOT NULL,        -- 'B01' | 'B02'
  stt        INTEGER NOT NULL,
  in_ck      TEXT NOT NULL DEFAULT 'C',
  bold       TEXT NOT NULL DEFAULT 'K',
  bac        INTEGER NOT NULL DEFAULT 9,
  ts_nc      TEXT DEFAULT '',      -- B01: C = assets, N = resources
  chi_tieu   TEXT NOT NULL,
  chi_tieu_e TEXT DEFAULT '',
  ma_so      TEXT DEFAULT '',
  thuyet_minh TEXT DEFAULT '',
  cong_thuc  TEXT DEFAULT '',
  tk         TEXT DEFAULT '',      -- account prefixes (comma separated)
  tk_du      TEXT DEFAULT '',
  not_tk_du  TEXT DEFAULT '',
  loai_ps    TEXT DEFAULT '',      -- B02: NO / CO
  loai_ts    TEXT DEFAULT '',      -- B01: L = split by object balance side
  PRIMARY KEY (mau, stt)
);

-- =====================================================================================
-- Phase 2 additions: inventory, journals, fixed assets, tools, payroll, tax returns
-- (columns added to existing tables are applied by migrate() in db.js)
-- =====================================================================================

-- Opening stock per year / warehouse / item
CREATE TABLE IF NOT EXISTS ton_dau (
  nam       INTEGER NOT NULL,
  ma_kho    TEXT NOT NULL,
  ma_vt     TEXT NOT NULL,
  so_luong  REAL NOT NULL DEFAULT 0,
  tien      REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (nam, ma_kho, ma_vt)
);

-- Stock movements derived from goods vouchers (rebuilt whenever a voucher is posted)
CREATE TABLE IF NOT EXISTS kho_ps (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ct_id     INTEGER NOT NULL REFERENCES ct(id) ON DELETE CASCADE,
  line_id   INTEGER NOT NULL,
  ngay_ct   TEXT NOT NULL,
  nam       INTEGER NOT NULL,
  ma_ct     TEXT NOT NULL,
  so_ct     TEXT NOT NULL,
  ma_vt     TEXT NOT NULL,
  ma_kho    TEXT NOT NULL DEFAULT '',
  sl_nhap   REAL NOT NULL DEFAULT 0,
  sl_xuat   REAL NOT NULL DEFAULT 0,
  tien_nhap REAL NOT NULL DEFAULT 0,
  tien_xuat REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_kho_vt ON kho_ps(ma_vt, ngay_ct);
CREATE INDEX IF NOT EXISTS ix_kho_ct ON kho_ps(ct_id);

-- Fixed assets (TSCĐ)
CREATE TABLE IF NOT EXISTS ts (
  ma_ts       TEXT PRIMARY KEY,
  ten_ts      TEXT NOT NULL,
  ma_bp       TEXT DEFAULT '',
  ngay_mua    TEXT NOT NULL DEFAULT '',
  ngay_kh     TEXT NOT NULL DEFAULT '',          -- depreciation start date
  nguyen_gia  REAL NOT NULL DEFAULT 0,
  hm_luy_ke   REAL NOT NULL DEFAULT 0,           -- accumulated depreciation brought in at ngay_kh
  so_thang_kh INTEGER NOT NULL DEFAULT 0,        -- useful life in months
  tk_ts       TEXT NOT NULL DEFAULT '2111',
  tk_hm       TEXT NOT NULL DEFAULT '2141',
  tk_cp       TEXT NOT NULL DEFAULT '6424',
  ngay_giam   TEXT DEFAULT '',                   -- disposal date
  ly_do_giam  TEXT DEFAULT '',
  ghi_chu     TEXT DEFAULT '',
  ma_sp       TEXT DEFAULT ''                    -- default construction project
);

-- Tools & supplies (CCDC) amortised from prepaid expenses
CREATE TABLE IF NOT EXISTS ccdc (
  ma_cc       TEXT PRIMARY KEY,
  ten_cc      TEXT NOT NULL,
  ma_bp       TEXT DEFAULT '',
  ngay_xuat   TEXT NOT NULL DEFAULT '',
  gia_tri     REAL NOT NULL DEFAULT 0,
  da_pb       REAL NOT NULL DEFAULT 0,           -- already allocated before this system
  so_ky_pb    INTEGER NOT NULL DEFAULT 1,        -- number of months
  tk_cho_pb   TEXT NOT NULL DEFAULT '242',
  tk_cp       TEXT NOT NULL DEFAULT '6423',
  ngay_giam   TEXT DEFAULT '',
  ghi_chu     TEXT DEFAULT '',
  ma_sp       TEXT DEFAULT ''                    -- default construction project
);

-- Employees, timesheet and payroll
CREATE TABLE IF NOT EXISTS nv (
  ma_nv       TEXT PRIMARY KEY,
  ten_nv      TEXT NOT NULL,
  ma_bp       TEXT DEFAULT '',
  chuc_vu     TEXT DEFAULT '',
  ma_so_thue  TEXT DEFAULT '',
  so_cmnd     TEXT DEFAULT '',
  tk_ngan_hang TEXT DEFAULT '',
  luong_cb    REAL NOT NULL DEFAULT 0,           -- base salary / month
  luong_bh    REAL NOT NULL DEFAULT 0,           -- salary base for insurance (0 = use luong_cb)
  phu_cap     REAL NOT NULL DEFAULT 0,           -- fixed allowances
  so_phu_thuoc INTEGER NOT NULL DEFAULT 0,
  tk_cp       TEXT NOT NULL DEFAULT '6421',      -- salary expense account
  dong_bh     INTEGER NOT NULL DEFAULT 1,
  ngay_vao    TEXT DEFAULT '',
  ngay_nghi   TEXT DEFAULT '',
  is_active   INTEGER NOT NULL DEFAULT 1,
  ma_sp       TEXT DEFAULT ''                    -- default construction project (cost lines 621–627 carry it)
);
CREATE TABLE IF NOT EXISTS cong (
  nam INTEGER NOT NULL, thang INTEGER NOT NULL, ma_nv TEXT NOT NULL,
  ngay_cong REAL NOT NULL DEFAULT 0, ngay_chuan REAL NOT NULL DEFAULT 26,
  gio_ot REAL NOT NULL DEFAULT 0, thuong REAL NOT NULL DEFAULT 0, khau_tru REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (nam, thang, ma_nv)
);
CREATE TABLE IF NOT EXISTS luong (
  nam INTEGER NOT NULL, thang INTEGER NOT NULL, ma_nv TEXT NOT NULL,
  luong_cb REAL NOT NULL DEFAULT 0, phu_cap REAL NOT NULL DEFAULT 0, tien_ot REAL NOT NULL DEFAULT 0, thuong REAL NOT NULL DEFAULT 0,
  tong_thu_nhap REAL NOT NULL DEFAULT 0,
  bhxh REAL NOT NULL DEFAULT 0, bhyt REAL NOT NULL DEFAULT 0, bhtn REAL NOT NULL DEFAULT 0,
  giam_tru REAL NOT NULL DEFAULT 0, thu_nhap_tinh_thue REAL NOT NULL DEFAULT 0, thue_tncn REAL NOT NULL DEFAULT 0,
  khau_tru_khac REAL NOT NULL DEFAULT 0, thuc_linh REAL NOT NULL DEFAULT 0,
  dn_bhxh REAL NOT NULL DEFAULT 0, dn_bhyt REAL NOT NULL DEFAULT 0, dn_bhtn REAL NOT NULL DEFAULT 0, dn_kpcd REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (nam, thang, ma_nv)
);

-- Tax returns (saved declarations; their carry-forward [43] feeds the next period's [22])
CREATE TABLE IF NOT EXISTS to_khai (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  loai       TEXT NOT NULL,                      -- 'GTGT'
  ky         TEXT NOT NULL,                      -- 'M2026-09' or 'Q2026-3'
  so_lan     INTEGER NOT NULL DEFAULT 0,         -- 0 = original, >0 = supplement
  nhap       TEXT NOT NULL DEFAULT '{}',         -- manual inputs JSON
  ket_qua    TEXT NOT NULL DEFAULT '{}',         -- computed indicators JSON
  trang_thai TEXT NOT NULL DEFAULT 'nhap',       -- nhap | da_ke_khai
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (loai, ky, so_lan)
);

-- Foreign-currency revaluation / closing run log (so a period can be regenerated idempotently)
CREATE TABLE IF NOT EXISTS tong_hop_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loai TEXT NOT NULL, nam INTEGER NOT NULL, ky TEXT NOT NULL, ct_id INTEGER, at TEXT NOT NULL DEFAULT (datetime('now')), detail TEXT DEFAULT ''
);

-- Depreciation / allocation history and work-in-progress inputs
CREATE TABLE IF NOT EXISTS ts_kh (ma_ts TEXT NOT NULL, nam INTEGER NOT NULL, thang INTEGER NOT NULL, so_tien REAL NOT NULL DEFAULT 0, ct_id INTEGER, PRIMARY KEY (ma_ts, nam, thang));
CREATE TABLE IF NOT EXISTS ccdc_pb (ma_cc TEXT NOT NULL, nam INTEGER NOT NULL, thang INTEGER NOT NULL, so_tien REAL NOT NULL DEFAULT 0, ct_id INTEGER, PRIMARY KEY (ma_cc, nam, thang));
CREATE TABLE IF NOT EXISTS gia_thanh_dd (nam INTEGER NOT NULL, thang INTEGER NOT NULL, ma_sp TEXT NOT NULL, dd_dau REAL NOT NULL DEFAULT 0, dd_cuoi REAL NOT NULL DEFAULT 0, PRIMARY KEY (nam, thang, ma_sp));

-- Budget (kế hoạch) per account and month
CREATE TABLE IF NOT EXISTS ke_hoach (nam INTEGER NOT NULL, tk TEXT NOT NULL, thang INTEGER NOT NULL, so_tien REAL NOT NULL DEFAULT 0, PRIMARY KEY (nam, tk, thang));
