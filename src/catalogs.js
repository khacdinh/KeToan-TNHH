// Declarative definitions for the simple master-data catalogs (Danh mục) served by the generic /api/cat routes.
// Each entry: table, key column, editable columns with light typing, search columns, and delete guards.

const flag = { type: 'flag' };          // 'C' | 'K'
const text = (max = 64) => ({ type: 'text', max });
const int = { type: 'int' };
const real = { type: 'real' };
const bool = { type: 'bool' };

export const CATALOGS = {
  tk: {
    table: 'dm_tk', key: 'tk', title: 'Danh mục tài khoản', keyMax: 8, order: 'tk',
    cols: {
      tk: text(8), ten_tk: text(64), ten_tk_eng: text(64), tk_me: text(8),
      tk_nt: flag, tk_dt: flag, tk_gt: flag, tk_km: flag, tk_bp: flag, tk_sc: flag,
      so_tk_nh: text(18), ten_nh: text(48), ten_tp_nh: text(48),
    },
    required: ['ten_tk'], search: ['tk', 'ten_tk', 'ten_tk_eng'],
    check: (row, db) => {
      if (row.tk_me) {
        if (row.tk_me === row.tk || !row.tk.startsWith(row.tk_me)) return 'Tài khoản mẹ phải là phần đầu của số hiệu tài khoản';
        if (!db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(row.tk_me)) return `Tài khoản mẹ không tồn tại: ${row.tk_me}`;
        if (db.prepare('SELECT 1 FROM so_cai WHERE tk_no = ? OR tk_co = ? LIMIT 1').get(row.tk_me, row.tk_me)) return 'Tài khoản mẹ đã có phát sinh';
      } else if (row.tk.length > 3) {
        return 'Tài khoản cấp 2 trở lên phải có tài khoản mẹ';
      }
      return null;
    },
    refs: {
      'Chứng từ': 'SELECT COUNT(*) FROM so_cai WHERE tk_no = :k OR tk_co = :k',
      'Số dư đầu kỳ': 'SELECT COUNT(*) FROM du_dau_tk WHERE tk = :k',
      'Tài khoản con': 'SELECT COUNT(*) FROM dm_tk WHERE tk_me = :k',
    },
  },
  nhdt: {
    table: 'dm_nh_dt', key: 'ma_nh_dt', title: 'Danh mục nhóm đối tượng', keyMax: 16, order: 'ma_nh_dt',
    cols: { ma_nh_dt: text(16), ten_nh_dt: text(64) }, required: ['ten_nh_dt'], search: ['ma_nh_dt', 'ten_nh_dt'],
    refs: { 'Đối tượng': 'SELECT COUNT(*) FROM dm_dt WHERE ma_nh_dt = :k' },
  },
  dt: {
    table: 'dm_dt', key: 'ma_dt', title: 'Danh mục đối tượng', keyMax: 16, order: 'ma_dt',
    cols: {
      ma_dt: text(16), ten_dt: text(200), dia_chi: text(255), doi_tac: text(28), so_tk_nh: text(18), ngan_hang: text(48),
      dien_thoai: text(18), ma_nh_dt: text(16), ma_so_thue: text(18), loai_dt: int, is_active: bool,
      so_cmnd: text(20), ngay_cap: text(10), noi_cap: text(48),
    },
    required: ['ten_dt'], search: ['ma_dt', 'ten_dt', 'ma_so_thue', 'dien_thoai'],
    refs: {
      'Chứng từ': 'SELECT COUNT(*) FROM ct WHERE ma_dt = :k',
      'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_dt = :k',
      'Số dư đầu kỳ': 'SELECT COUNT(*) FROM du_dau_tk WHERE ma_dt = :k',
    },
    check: (row, db) => {
      if (![0, 1, 2].includes(row.loai_dt)) return 'Loại đối tượng chỉ nhận 0, 1 hoặc 2';
      if (row.ma_nh_dt && !db.prepare('SELECT 1 FROM dm_nh_dt WHERE ma_nh_dt = ?').get(row.ma_nh_dt)) return `Nhóm đối tượng không tồn tại: ${row.ma_nh_dt}`;
      return null;
    },
  },
  nhvt: {
    table: 'dm_nh_vt', key: 'ma_nh', title: 'Danh mục nhóm vật tư', keyMax: 16, order: 'ma_nh',
    cols: { ma_nh: text(16), ten_nh: text(64) }, required: ['ten_nh'], search: ['ma_nh', 'ten_nh'],
    refs: { 'Vật tư': 'SELECT COUNT(*) FROM dm_vt WHERE ma_nh = :k' },
  },
  vt: {
    table: 'dm_vt', key: 'ma_vt', title: 'Danh mục vật tư, hàng hóa', keyMax: 16, order: 'ma_vt',
    cols: {
      ma_vt: text(16), ten_vt: text(96), dvt: text(10), ma_nh: text(16), loai_vt: text(2),
      tk_vt: text(8), tk_gv: text(8), tk_dt: text(8), tk_hbtl: text(8), tk_ckhb: text(8),
      gia_mua: real, gia_ban: real, he_so0: real, he_so1: real, dvt0: text(10), dvt1: text(10),
      sl_ton_min: real, sl_ton_max: real, thue_ttdb: real, is_active: bool,
    },
    required: ['ten_vt'], search: ['ma_vt', 'ten_vt'],
    refs: {},
    check: (row, db) => {
      for (const f of ['tk_vt', 'tk_gv', 'tk_dt', 'tk_hbtl', 'tk_ckhb']) {
        if (row[f] && !db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(row[f])) return `Tài khoản không tồn tại: ${row[f]}`;
      }
      if (row.ma_nh && !db.prepare('SELECT 1 FROM dm_nh_vt WHERE ma_nh = ?').get(row.ma_nh)) return `Nhóm vật tư không tồn tại: ${row.ma_nh}`;
      return null;
    },
  },
  kho: {
    table: 'dm_kho', key: 'ma_kho', title: 'Danh mục kho hàng', keyMax: 16, order: 'ma_kho',
    cols: { ma_kho: text(16), ten_kho: text(64) }, required: ['ten_kho'], search: ['ma_kho', 'ten_kho'], refs: {},
  },
  thue: {
    table: 'dm_thue', key: 'ma_thue', title: 'Danh mục biểu thuế', keyMax: 4, order: 'ma_thue',
    cols: { ma_thue: text(4), ten_thue: text(64), loai_thue: int, khau_tru: int, gia_co_thue: int, thue_suat: real, tk_thue: text(8) },
    required: ['ten_thue'], search: ['ma_thue', 'ten_thue'],
    refs: { 'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_thue = :k' },
    check: (row, db) => {
      if (![1, 2].includes(row.loai_thue)) return 'Loại thuế chỉ nhận 1 (đầu vào) hoặc 2 (đầu ra)';
      if (row.thue_suat < 0 || row.thue_suat > 100) return 'Thuế suất phải từ 0 đến 100';
      if (row.tk_thue && !db.prepare('SELECT 1 FROM dm_tk WHERE tk = ?').get(row.tk_thue)) return `Tài khoản thuế không tồn tại: ${row.tk_thue}`;
      return null;
    },
  },
  tte: {
    table: 'dm_tte', key: 'ma_tte', title: 'Danh mục tiền tệ, tỷ giá', keyMax: 3, order: 'ma_tte',
    cols: { ma_tte: text(3), ten_tte: text(48), ty_gia: real }, required: ['ten_tte'], search: ['ma_tte', 'ten_tte'],
    refs: { 'Chứng từ': 'SELECT COUNT(*) FROM ct WHERE ma_tte = :k' },
    check: row => (row.ty_gia > 0 ? null : 'Tỷ giá phải lớn hơn 0'),
    protect: ['VND'],
  },
  nx: {
    table: 'dm_nx', key: 'ma_nx', title: 'Danh mục loại giao dịch / dạng nhập xuất', keyMax: 16, order: 'ma_nx',
    cols: { ma_nx: text(16), ten_nx: text(64), ma_nvu: text(1), loai_ct: int, dk_so_cai: flag, tk_ngam_dinh: text(8) },
    required: ['ten_nx'], search: ['ma_nx', 'ten_nx'],
    refs: { 'Chứng từ': 'SELECT COUNT(*) FROM ct WHERE ma_nx = :k' },
    check: row => (['K', 'V'].includes(row.ma_nvu) ? ([1, 2, 3].includes(row.loai_ct) ? null : 'Loại chứng từ chỉ nhận 1, 2 hoặc 3') : 'Nghiệp vụ chỉ nhận K hoặc V'),
  },
  lhd: {
    table: 'dm_lhd', key: 'ma_lhd', title: 'Danh mục loại hóa đơn', keyMax: 4, order: 'ma_lhd',
    cols: { ma_lhd: text(4), ten_lhd: text(96), mau_so: text(2), ghi_chu: text(96), is_active: bool },
    required: ['ten_lhd'], search: ['ma_lhd', 'ten_lhd'],
    refs: { 'Dòng chứng từ': "SELECT COUNT(*) FROM ct_ct WHERE mau_ct0 = :k" },
  },
  km: { table: 'dm_km', key: 'ma_km', title: 'Danh mục khoản mục phí', keyMax: 16, order: 'ma_km', cols: { ma_km: text(16), ten_km: text(64) }, required: ['ten_km'], search: ['ma_km', 'ten_km'], refs: { 'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_km = :k' } },
  bp: { table: 'dm_bp', key: 'ma_bp', title: 'Danh mục bộ phận', keyMax: 16, order: 'ma_bp', cols: { ma_bp: text(16), ten_bp: text(64) }, required: ['ten_bp'], search: ['ma_bp', 'ten_bp'], refs: { 'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_bp = :k' } },
  sp: { table: 'dm_sp', key: 'ma_sp', title: 'Danh mục sản phẩm, công trình', keyMax: 16, order: 'ma_sp', cols: { ma_sp: text(16), ten_sp: text(64), ma_dt: text(16), tinh: text(48), trang_thai: int, dd_dau: real }, required: ['ten_sp'], search: ['ma_sp', 'ten_sp', 'tinh'], refs: { 'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_sp = :k' } },
  hd: { table: 'dm_hd', key: 'ma_hd', title: 'Danh mục hợp đồng', keyMax: 16, order: 'ma_hd', cols: { ma_hd: text(16), ten_hd: text(96), ma_dt: text(16) }, required: ['ten_hd'], search: ['ma_hd', 'ten_hd'], refs: { 'Dòng chứng từ': 'SELECT COUNT(*) FROM ct_ct WHERE ma_hd = :k' } },
};

export const CATALOG_COLUMN_TYPES = { flag, text, int, real, bool };
