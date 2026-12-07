// Công cụ MCP cho trợ lý AI: tra cứu sổ sách (chỉ đọc) và thêm / sửa / xoá chứng từ, danh mục theo hai bước
// (xem trước → xác nhận). Mọi lệnh đi qua đúng các route của phần mềm (app.inject) dưới tên một người dùng có thật,
// nên quyền, kiểm tra số liệu, khoá sổ và nhật ký thao tác giống hệt khi làm trên giao diện.
import crypto from 'node:crypto';
import { buildApp } from '../app.js';
import { CATALOGS } from '../catalogs.js';

const HAN_XAC_NHAN_MS = 30 * 60 * 1000;   // mã xác nhận của một bản xem trước còn hiệu lực 30 phút
const DONG_MAC_DINH = 200;                  // số dòng tối đa trả về cho một bảng, để không tràn ngữ cảnh của AI

export const BAO_CAO = {
  'trial-balance': 'Bảng cân đối số phát sinh tài khoản. Tham số: tu, den, level (cấp tài khoản 1–5).',
  ledger: 'Sổ chi tiết một tài khoản. Bắt buộc tk; tuỳ chọn tu, den, ma_dt.',
  'debt-summary': 'Tổng hợp công nợ theo đối tượng của một tài khoản (tk, vd 131 phải thu, 331 phải trả); tu, den.',
  'tuoi-no': 'Phân tích tuổi nợ. Bắt buộc tk (131 / 331…); tuỳ chọn den_ngay.',
  'balance-sheet': 'Bảng cân đối kế toán B01-DN. Tham số: den.',
  'income-statement': 'Báo cáo kết quả hoạt động kinh doanh B02-DN. Tham số: tu, den.',
  'cash-flow': 'Báo cáo lưu chuyển tiền tệ B03-DN. Tham số: tu, den, phuong_phap (truc_tiep | gian_tiep).',
  'general-journal': 'Sổ nhật ký chung. Tham số: tu, den.',
  'vat-list': 'Bảng kê hoá đơn GTGT. Tham số: loai (in = mua vào, out = bán ra), tu, den.',
  'stock-summary': 'Tổng hợp nhập – xuất – tồn kho. Tham số: tu, den, ma_kho, ma_vt.',
  'stock-card': 'Thẻ kho của một vật tư. Bắt buộc ma_vt; tuỳ chọn tu, den, ma_kho.',
  'phan-tich': 'Phân tích phát sinh theo chiều. Tham số: dim (ma_km | ma_sp | ma_bp | ma_hd), tk (tiền tố, mặc định 5,6,7,8), tu, den.',
  'ke-hoach': 'So sánh kế hoạch – thực hiện. Tham số: tu_thang, den_thang.',
  'cit-provisional': 'Thuế TNDN tạm tính. Tham số: quy (1–4).',
  'tncn-thang': 'Thuế TNCN theo tháng. Tham số: thang.',
  'tncn-quyet-toan': 'Quyết toán thuế TNCN của năm.',
  'bang-khau-hao': 'Bảng tính khấu hao TSCĐ. Tham số: thang.',
  'bang-phan-bo': 'Bảng phân bổ công cụ dụng cụ. Tham số: thang.',
  'bang-luong': 'Bảng lương. Tham số: thang.',
};

const THAM_SO_BAO_CAO = ['tu', 'den', 'tk', 'ma_dt', 'ma_vt', 'ma_kho', 'level', 'loai', 'dim', 'phuong_phap', 'den_ngay', 'thang', 'quy', 'tu_thang', 'den_thang'];

const ngay = { type: 'string', description: 'Ngày dạng YYYY-MM-DD' };
const nam = { type: 'integer', description: 'Năm làm việc, vd 2026' };
const gioiHan = { type: 'integer', minimum: 1, maximum: 2000, description: `Số dòng tối đa trả về (mặc định ${DONG_MAC_DINH})` };

const DONG_CHUNG_TU = {
  type: 'object',
  properties: {
    tk_no: { type: 'string', description: 'Tài khoản nợ (tài khoản chi tiết). Phiếu thu / báo có: bỏ trống = tài khoản tiền của phiếu' },
    tk_co: { type: 'string', description: 'Tài khoản có. Phiếu chi / báo nợ: bỏ trống = tài khoản tiền của phiếu' },
    tien_nt: { type: 'number', description: 'Số tiền (chưa thuế) theo nguyên tệ của phiếu' },
    dien_giai: { type: 'string' },
    ma_dt: { type: 'string', description: 'Đối tượng của dòng (bỏ trống = đối tượng của phiếu); bắt buộc khi tài khoản theo dõi công nợ' },
    ma_dt2: { type: 'string', description: 'Đối tượng bên có (phiếu bù trừ công nợ BT)' },
    ma_vt: { type: 'string', description: 'Mã vật tư (phiếu hàng hoá NM, PN, PX, HD, TL, TP)' },
    so_luong: { type: 'number' },
    gia_nt: { type: 'number', description: 'Đơn giá; nếu không có tien_nt thì tiền = số lượng × đơn giá' },
    ma_kho: { type: 'string' },
    ma_thue: { type: 'string', description: 'Chỉ dùng cho phiếu kế toán PK (mã thuế theo dòng). Các phiếu khác khai ma_thue ở đầu phiếu' },
    ma_km: { type: 'string', description: 'Khoản mục phí' },
    ma_sp: { type: 'string', description: 'Sản phẩm / công trình' },
    ma_bp: { type: 'string', description: 'Bộ phận' },
    ma_hd: { type: 'string', description: 'Hợp đồng' },
    so_ct0: { type: 'string', description: 'Số hoá đơn GTGT' },
    ngay_ct0: { type: 'string', description: 'Ngày hoá đơn YYYY-MM-DD' },
    so_seri0: { type: 'string', description: 'Ký hiệu hoá đơn' },
    ten_dtgtgt: { type: 'string', description: 'Tên người bán / người mua trên hoá đơn' },
    ma_dtgtgt: { type: 'string', description: 'Mã số thuế người bán / người mua trên hoá đơn' },
  },
};

/** Danh sách công cụ (định nghĩa cho tools/list). */
export function dinhNghiaCongCu({ chiDoc = false } = {}) {
  const ro = { readOnlyHint: true, openWorldHint: false };
  const tools = [
    {
      name: 'tong_quan',
      description: 'Thông tin chung: tên công ty, người dùng MCP, các năm có số liệu, ngày khoá sổ, số chứng từ theo loại trong năm, tình hình thuế GTGT của tháng. Gọi trước tiên khi chưa biết số liệu có từ năm nào.',
      inputSchema: { type: 'object', properties: { nam, thang: { type: 'integer', minimum: 1, maximum: 12 } } },
      annotations: ro,
    },
    {
      name: 'tim_kiem',
      description: 'Tìm nhanh chứng từ (số, diễn giải, người nộp/nhận), đối tượng (mã, tên, MST) và tài khoản theo một chuỗi.',
      inputSchema: { type: 'object', properties: { q: { type: 'string', minLength: 2 } }, required: ['q'] },
      annotations: ro,
    },
    {
      name: 'tra_danh_muc',
      description: `Tra một danh mục. Bỏ trống danh_muc để xem danh sách danh mục và cột. Danh mục: ${Object.entries(CATALOGS).map(([k, d]) => `${k} (${d.title})`).join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: {
          danh_muc: { type: 'string', enum: Object.keys(CATALOGS) },
          q: { type: 'string', description: 'Lọc theo mã / tên' },
          ma: { type: 'string', description: 'Lấy đúng một hồ sơ theo mã' },
          gioi_han: gioiHan,
        },
      },
      annotations: ro,
    },
    {
      name: 'loai_chung_tu',
      description: 'Các loại chứng từ (PT, PC, BC, BN, PK, BT, NM, CP, PN, TP, PX, HD, TL…): chiều hạch toán (T = tài khoản đầu phiếu ghi Nợ, C = ghi Có, K = tự do), tài khoản mặc định, nhóm (cash / journal / goods).',
      inputSchema: { type: 'object', properties: {} },
      annotations: ro,
    },
    {
      name: 'danh_sach_chung_tu',
      description: 'Danh sách chứng từ có lọc, kèm tổng số, tổng tiền, tổng thuế của mọi chứng từ khớp điều kiện.',
      inputSchema: {
        type: 'object',
        properties: {
          nam, ma_ct: { type: 'string', description: 'Loại chứng từ, vd PC' }, tu_ngay: ngay, den_ngay: ngay,
          ma_dt: { type: 'string' }, tk: { type: 'string', description: 'Tài khoản (tiền tố) xuất hiện trên dòng' },
          ma_sp: { type: 'string' }, q: { type: 'string', description: 'Tìm trong số CT, diễn giải, đối tượng, số hoá đơn' },
          co_thue: { type: 'boolean' }, nguon: { type: 'string', enum: ['tay', 'tu_dong'] },
          tien_tu: { type: 'number' }, tien_den: { type: 'number' },
          gioi_han: gioiHan, bo_qua: { type: 'integer', minimum: 0, description: 'Bỏ qua n dòng đầu (phân trang)' },
        },
      },
      annotations: ro,
    },
    {
      name: 'xem_chung_tu',
      description: 'Xem đầy đủ một chứng từ (đầu phiếu, các dòng và bút toán Nợ/Có). Theo id, hoặc theo ma_ct + so_ct + nam.',
      inputSchema: { type: 'object', properties: { id: { type: 'integer' }, ma_ct: { type: 'string' }, so_ct: { type: 'string' }, nam } },
      annotations: ro,
    },
    {
      name: 'bao_cao',
      description: `Chạy một báo cáo / sổ sách. Mặc định cả năm; tu, den là ngày YYYY-MM-DD. Báo cáo:\n${Object.entries(BAO_CAO).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`,
      inputSchema: {
        type: 'object',
        properties: {
          ten: { type: 'string', enum: Object.keys(BAO_CAO) }, nam,
          tu: ngay, den: ngay, tk: { type: 'string' }, ma_dt: { type: 'string' }, ma_vt: { type: 'string' }, ma_kho: { type: 'string' },
          level: { type: 'integer' }, loai: { type: 'string', enum: ['in', 'out'] }, dim: { type: 'string', enum: ['ma_km', 'ma_sp', 'ma_bp', 'ma_hd'] },
          phuong_phap: { type: 'string', enum: ['truc_tiep', 'gian_tiep'] }, den_ngay: ngay,
          thang: { type: 'integer', minimum: 1, maximum: 12 }, quy: { type: 'integer', minimum: 1, maximum: 4 },
          tu_thang: { type: 'integer' }, den_thang: { type: 'integer' }, gioi_han: gioiHan,
        },
        required: ['ten', 'nam'],
      },
      annotations: ro,
    },
    {
      name: 'trang_thai_cuoi_thang',
      description: 'Tình trạng các bước khoá sổ cuối tháng (tính giá vốn, khấu hao, phân bổ CCDC, lương, giá thành, khấu trừ GTGT, kết chuyển): xong / can_chay_lai / chua / khong_can / tu_dong.',
      inputSchema: { type: 'object', properties: { nam, thang: { type: 'integer', minimum: 1, maximum: 12 }, kieu_gtgt: { type: 'string', enum: ['M', 'Q'] } }, required: ['nam', 'thang'] },
      annotations: ro,
    },
    {
      name: 'kiem_tra_chung_tu',
      description: 'Rà soát chứng từ của năm: các lỗi thường gặp (thiếu đối tượng, vật tư, tài khoản…).',
      inputSchema: { type: 'object', properties: { nam }, required: ['nam'] },
      annotations: ro,
    },
    {
      name: 'to_khai_gtgt',
      description: 'Số liệu tờ khai thuế GTGT 01/GTGT của một kỳ (chưa đối chiếu với HTKK).',
      inputSchema: { type: 'object', properties: { nam, kieu: { type: 'string', enum: ['M', 'Q'] }, ky: { type: 'integer', description: 'Tháng (kieu M) hoặc quý (kieu Q)' } }, required: ['nam', 'ky'] },
      annotations: ro,
    },
  ];
  if (!chiDoc) {
    tools.push(
      {
        name: 'xem_truoc_chung_tu',
        description: 'Bước 1 khi lập chứng từ: tính thử chứng từ đúng như phần mềm sẽ ghi (số tiền, thuế, bút toán Nợ/Có, cảnh báo) mà KHÔNG ghi gì vào sổ. '
          + 'Trả về ma_xac_nhan. Hãy hiện nguyên bản xem trước cho người dùng và chỉ gọi xac_nhan_thay_doi khi họ đồng ý rõ ràng. '
          + 'Không tự đoán đối tượng, tài khoản, công trình: thiếu thì hỏi người dùng hoặc tra_danh_muc. '
          + 'Thuế GTGT (trừ PK, BT): MỘT mã thuế cho cả phiếu ở ma_thue đầu phiếu (I10, I08… cho mua vào / chi; O10, O08… cho bán ra / thu).',
        inputSchema: {
          type: 'object',
          properties: {
            ma_ct: { type: 'string', description: 'Loại chứng từ: PT, PC, BC, BN, PK, BT, NM, CP, PN, TP, PX, HD, TL' },
            ngay_ct: ngay,
            so_ct: { type: 'string', description: 'Bỏ trống để phần mềm tự đánh số' },
            ma_dt: { type: 'string', description: 'Đối tượng của phiếu (khách hàng, nhà cung cấp, nhân viên…)' },
            ong_ba: { type: 'string', description: 'Người nộp / người nhận' },
            dia_chi: { type: 'string' },
            dien_giai0: { type: 'string', description: 'Diễn giải chung của phiếu' },
            tk: { type: 'string', description: 'Tài khoản đầu phiếu (tiền 1111/1121, công nợ 331/131…). Bỏ trống = mặc định của loại phiếu' },
            ma_thue: { type: 'string', description: 'Mã thuế GTGT của cả phiếu' },
            tien_thue: { type: 'number', description: 'Tiền thuế theo hoá đơn, nếu khác số tự tính' },
            ma_tte: { type: 'string', description: 'Mã tiền tệ (mặc định VND)' },
            ty_gia: { type: 'number' },
            ma_kho: { type: 'string', description: 'Kho mặc định cho các dòng hàng' },
            han_tt: { type: 'string', description: 'Hạn thanh toán YYYY-MM-DD' },
            lines: { type: 'array', minItems: 1, items: DONG_CHUNG_TU },
          },
          required: ['ma_ct', 'ngay_ct', 'lines'],
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
    );
    const { ma_ct: _maCt, ...dauPhieu } = tools.find(t => t.name === 'xem_truoc_chung_tu').inputSchema.properties;
    const chonChungTu = {
      id: { type: 'integer', description: 'id chứng từ (từ danh_sach_chung_tu / xem_chung_tu)' },
      ma_ct: { type: 'string', description: 'Hoặc chọn theo loại + số chứng từ (+ nam)' }, so_ct_hien_tai: { type: 'string' }, nam,
    };
    tools.push(
      {
        name: 'xem_truoc_sua_chung_tu',
        description: 'Bước 1 khi sửa một chứng từ đã ghi: chỉ gửi những trường cần đổi, trường không gửi giữ nguyên. '
          + 'Gửi lines thì TẤT CẢ các dòng cũ được thay bằng lines mới (lấy dòng cũ bằng xem_chung_tu rồi sửa); không gửi lines thì giữ nguyên các dòng. '
          + 'Trả về trước / sau và ma_xac_nhan, KHÔNG ghi gì. Đổi số chứng từ: dùng so_ct mới.',
        inputSchema: { type: 'object', properties: { ...chonChungTu, ...dauPhieu } },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      {
        name: 'xem_truoc_xoa_chung_tu',
        description: 'Bước 1 khi xoá một chứng từ: hiện chứng từ sẽ bị xoá (kèm bút toán) và kiểm tra có xoá được không (khoá sổ…). Trả về ma_xac_nhan, KHÔNG xoá gì.',
        inputSchema: { type: 'object', properties: chonChungTu },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      {
        name: 'xem_truoc_danh_muc',
        description: 'Bước 1 khi thêm / sửa / xoá một hồ sơ danh mục (đối tượng, vật tư, tài khoản, kho, mã thuế, khoản mục, công trình…). '
          + 'Xem cột của danh mục bằng tra_danh_muc (bỏ trống danh_muc). Sửa: chỉ gửi cột cần đổi. Xoá bị từ chối nếu mã đang được dùng. '
          + 'Tài khoản (tk) chỉ quản trị viên được thay đổi. Trả về trước / sau và ma_xac_nhan, KHÔNG ghi gì.',
        inputSchema: {
          type: 'object',
          properties: {
            danh_muc: { type: 'string', enum: Object.keys(CATALOGS) },
            hanh_dong: { type: 'string', enum: ['them', 'sua', 'xoa'] },
            ma: { type: 'string', description: 'Mã hồ sơ (mã đối tượng, mã vật tư, số tài khoản…): chữ không dấu và số' },
            du_lieu: { type: 'object', description: 'Các cột cần ghi, vd {"ten_dt": "...", "ma_so_thue": "..."} (thêm / sửa)' },
          },
          required: ['danh_muc', 'hanh_dong', 'ma'],
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      {
        name: 'xac_nhan_thay_doi',
        description: 'Bước 2: thực hiện ĐÚNG thay đổi đã xem trước (lập / sửa / xoá chứng từ, thêm / sửa / xoá danh mục) bằng ma_xac_nhan của bước 1. '
          + 'CHỈ gọi sau khi người dùng đã xem bản xem trước và đồng ý rõ ràng; mỗi mã dùng một lần, hết hạn sau 30 phút. Muốn đổi nội dung thì xem trước lại để lấy mã mới.',
        inputSchema: { type: 'object', properties: { ma_xac_nhan: { type: 'string' } }, required: ['ma_xac_nhan'] },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      },
    );
  }
  return tools;
}

/** Cắt các mảng dài ở cấp ngoài cùng của kết quả, kèm ghi chú số dòng thật. */
function rutGon(data, max) {
  if (Array.isArray(data)) {
    return data.length > max ? { rows: data.slice(0, max), ghi_chu: `Chỉ hiện ${max}/${data.length} dòng; tăng gioi_han hoặc thu hẹp bộ lọc để xem thêm.` } : data;
  }
  if (!data || typeof data !== 'object') return data;
  const out = { ...data };
  const notes = [];
  for (const [k, v] of Object.entries(out)) {
    if (Array.isArray(v) && v.length > max) {
      out[k] = v.slice(0, max);
      notes.push(`${k}: chỉ hiện ${max}/${v.length} dòng`);
    }
  }
  if (notes.length) out.ghi_chu = `${notes.join('; ')}. Tăng gioi_han hoặc thu hẹp bộ lọc để xem thêm.`;
  return out;
}

const qs = obj => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') p.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export class LoiCongCu extends Error {}

/**
 * Tạo bộ xử lý công cụ trên một CSDL đã mở.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ nguoiDung?: string, chiDoc?: boolean }} opts nguoiDung: tên đăng nhập mà AI thao tác dưới tên đó (mặc định: quản trị viên đầu tiên)
 */
export function taoCongCu(db, { nguoiDung, chiDoc = false } = {}) {
  const user = nguoiDung
    ? db.prepare('SELECT user_id, name, full_name, is_admin FROM users WHERE name = ? AND is_active = 1').get(nguoiDung)
    : db.prepare('SELECT user_id, name, full_name, is_admin FROM users WHERE is_admin = 1 AND is_active = 1 ORDER BY user_id LIMIT 1').get();
  if (!user) throw new Error(nguoiDung ? `Không có người dùng đang hoạt động tên "${nguoiDung}" (TNHH_MCP_USER)` : 'Không có quản trị viên nào đang hoạt động');

  const app = buildApp(db);
  let token = '';
  const moPhien = () => {
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    token = crypto.randomBytes(32).toString('hex');
    db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+12 hours'))").run(token, user.user_id);
  };

  /** Gọi một route của phần mềm dưới tên người dùng MCP; lỗi nghiệp vụ trả về đúng câu báo lỗi tiếng Việt. */
  const goi = async (method, url, payload) => {
    if (!token) moPhien();
    let res = await app.inject({ method, url, payload, cookies: { tnhh_session: token } });
    if (res.statusCode === 401) { moPhien(); res = await app.inject({ method, url, payload, cookies: { tnhh_session: token } }); }
    const body = res.body ? JSON.parse(res.body) : null;
    if (res.statusCode >= 400) throw new LoiCongCu(body?.error || `Lỗi ${res.statusCode}`);
    return body;
  };

  /**
   * Chạy thử fn (gọi route thật) trong một savepoint luôn được huỷ: kết quả và lỗi y như khi làm thật, sổ sách không đổi.
   * Mọi lệnh của công cụ chạy lần lượt (xem `chay`), nên không lệnh nào khác lọt vào giữa savepoint này.
   */
  let soSavepoint = 0;
  const chayThu = async fn => {
    if (!token) moPhien();                       // phiên tạo trong savepoint sẽ bị huỷ theo
    const sp = `mcp_xem_truoc_${++soSavepoint}`;
    db.exec(`SAVEPOINT ${sp}`);
    try { return await fn(); } finally { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); }
  };

  const choXacNhan = new Map();   // ma_xac_nhan -> { method, url, payload, ketQua(body), het_han }
  const donMaCu = () => { const now = Date.now(); for (const [k, v] of choXacNhan) if (v.het_han < now) choXacNhan.delete(k); };
  /** Ghi nhận một thay đổi đã xem trước; trả về mã để xac_nhan_thay_doi thực hiện đúng thay đổi đó. */
  const choDuyet = (viec, banXemTruoc) => {
    donMaCu();
    const ma = crypto.randomBytes(4).toString('hex').toUpperCase();
    choXacNhan.set(ma, { ...viec, het_han: Date.now() + HAN_XAC_NHAN_MS });
    return {
      ...banXemTruoc,
      ma_xac_nhan: ma,
      luu_y: 'CHƯA thay đổi gì. Hiện bản xem trước này cho người dùng; chỉ khi họ đồng ý rõ ràng mới gọi xac_nhan_thay_doi với ma_xac_nhan (hiệu lực 30 phút, dùng một lần).',
    };
  };

  /** id của chứng từ theo id, hoặc theo loại + số (+ năm). */
  const timChungTu = ({ id, ma_ct, so_ct, nam: n }) => {
    if (Number(id)) return Number(id);
    if (!ma_ct || !so_ct) throw new LoiCongCu('Cần id, hoặc ma_ct + số chứng từ (+ nam)');
    const rows = db.prepare(`SELECT id, nam FROM ct WHERE ma_ct = ? AND so_ct = ? ${n ? 'AND nam = ?' : ''} ORDER BY nam DESC`)
      .all(...[String(ma_ct).toUpperCase(), String(so_ct), ...(n ? [Number(n)] : [])]);
    if (!rows.length) throw new LoiCongCu(`Không tìm thấy chứng từ ${ma_ct} ${so_ct}${n ? ` năm ${n}` : ''}`);
    if (rows.length > 1) throw new LoiCongCu(`Có ${rows.length} chứng từ ${ma_ct} ${so_ct} ở các năm ${rows.map(r => r.nam).join(', ')}: hãy cho biết năm`);
    return rows[0].id;
  };
  const canhBaoTuDong = v => (v.nguon ? [`Đây là chứng từ TỰ ĐỘNG (${v.nguon}): chạy lại bước cuối tháng tương ứng sẽ xoá và tạo lại nó, thay đổi tay sẽ mất.`] : []);

  /** Dựng nội dung sửa chứng từ: trường không gửi giữ nguyên giá trị hiện tại (như khi mở phiếu ra sửa trên phần mềm). */
  const VAT_PHIEU = ['NM', 'HD', 'TL', 'CP', 'PT', 'PC', 'BC', 'BN'];
  const DAU_PHIEU = ['so_ct', 'ngay_ct', 'ma_dt', 'ong_ba', 'dia_chi', 'ma_nx', 'ma_tte', 'ty_gia', 'tk', 'dien_giai0', 'ct_di_kem', 'han_tt', 'trang_thai', 'ma_kho'];
  const noiDungSua = (cur, args) => {
    const input = { ma_ct: cur.ma_ct };
    for (const f of DAU_PHIEU) input[f] = args[f] !== undefined ? args[f] : cur[f];
    if (Array.isArray(args.lines)) input.lines = args.lines;
    else {
      // các dòng cũ: tài khoản thuế / kho / giá vốn được tính lại; dòng mang đối tượng của đầu phiếu đi theo đầu phiếu
      input.lines = cur.lines.map(({ id: _i, ct_id: _c, tk_no3: _n3, tk_co3: _c3, tk_vt: _v, tk_gv: _g, ...l }) => ({
        ...l, ma_dt: l.ma_dt === cur.ma_dt ? '' : l.ma_dt, tien_nt3: VAT_PHIEU.includes(cur.ma_ct) ? '' : l.tien_nt3,
      }));
    }
    if (VAT_PHIEU.includes(cur.ma_ct)) {
      input.ma_thue = args.ma_thue !== undefined ? args.ma_thue : (cur.lines.find(l => l.ma_thue)?.ma_thue || '');
      // tiền thuế gõ theo hoá đơn được giữ khi không đổi dòng / mã thuế; đổi thì phần mềm tính lại (trừ khi gửi tien_thue)
      input.tien_thue = args.tien_thue !== undefined ? args.tien_thue
        : (args.lines === undefined && args.ma_thue === undefined && cur.ttien_nt3 ? cur.ttien_nt3 : '');
    }
    return input;
  };

  const butToan = id => db.prepare(`SELECT s.tk_no, s.tk_co, s.tien, s.ma_dt, s.dien_giai, s.is_vat AS la_thue
      FROM so_cai s WHERE s.ct_id = ? ORDER BY s.stt, s.id`).all(id);
  const tomTatChungTu = v => ({
    id: v.id, ma_ct: v.ma_ct, so_ct: v.so_ct, ngay_ct: v.ngay_ct, ma_dt: v.ma_dt,
    ten_dt: v.ma_dt ? db.prepare('SELECT ten_dt FROM dm_dt WHERE ma_dt = ?').get(v.ma_dt)?.ten_dt || '' : '',
    ong_ba: v.ong_ba, dien_giai0: v.dien_giai0, tk: v.tk, ma_tte: v.ma_tte, ty_gia: v.ty_gia,
    tien_chua_thue: v.ttien, tien_thue: v.ttien3, tong_cong: v.ttien + v.ttien3, nguon: v.nguon || '',
    dong: (v.lines || []).map(l => Object.fromEntries(Object.entries({
      stt: l.stt, dien_giai: l.dien_giai, tk_no: l.tk_no, tk_co: l.tk_co, ma_dt: l.ma_dt, ma_dt2: l.ma_dt2, ma_vt: l.ma_vt, ten_vt: l.ten_vt,
      ma_kho: l.ma_kho, so_luong: l.so_luong, gia_nt: l.gia_nt, tien_nt: l.tien_nt, tien: l.tien, ma_thue: l.ma_thue, tien_thue: l.tien3,
      ma_km: l.ma_km, ma_sp: l.ma_sp, ma_bp: l.ma_bp, ma_hd: l.ma_hd, so_hd: l.so_ct0, ngay_hd: l.ngay_ct0, gia_von: l.gia_von,
    }).filter(([, x]) => x !== '' && x !== null && x !== undefined && x !== 0))),
    but_toan: butToan(v.id),
    ...(v.canh_bao ? { canh_bao: v.canh_bao } : {}),
  });

  const handlers = {
    async tong_quan({ nam: n, thang }) {
      const years = await goi('GET', '/api/years');
      const namLv = Number(n) || years[0];
      const dvcs = await goi('GET', '/api/dvcs');
      const khoa = db.prepare("SELECT value FROM memvar WHERE name = 'M_Khoa_So_Den'").get()?.value || '';
      const theoLoai = db.prepare('SELECT ma_ct, COUNT(*) AS so_chung_tu, SUM(ttien + ttien3) AS tong_tien FROM ct WHERE nam = ? GROUP BY ma_ct ORDER BY ma_ct').all(namLv);
      return {
        cong_ty: { ten: dvcs?.ten_dvcs || '', ma_so_thue: dvcs?.ma_thue || '', dia_chi: dvcs?.dia_chi || '' },
        nguoi_dung_mcp: { ten: user.name, ho_ten: user.full_name, quan_tri: !!user.is_admin },
        che_do: chiDoc ? 'chỉ đọc' : 'đọc + thêm / sửa / xoá chứng từ, danh mục (2 bước)',
        cac_nam: years, khoa_so_den: khoa || '(chưa khoá)',
        nam: namLv, chung_tu_theo_loai: theoLoai,
        thang: await goi('GET', `/api/dashboard${qs({ nam: namLv, thang })}`),
      };
    },
    tim_kiem: ({ q }) => goi('GET', `/api/search${qs({ q })}`),
    async tra_danh_muc({ danh_muc, q, ma, gioi_han }) {
      if (!danh_muc) return goi('GET', '/api/cat');
      if (ma) return goi('GET', `/api/cat/${encodeURIComponent(danh_muc)}/${encodeURIComponent(ma)}`);
      const max = gioi_han || DONG_MAC_DINH;
      return rutGon(await goi('GET', `/api/cat/${encodeURIComponent(danh_muc)}${qs({ q, limit: max + 1 })}`), max);
    },
    loai_chung_tu: async () => (await goi('GET', '/api/voucher-types')).filter(t => t.enabled)
      .map(t => ({ ma_ct: t.ma_ct, ten: t.ten_ct, chieu: t.chieu, tk_mac_dinh: t.tk_mac_dinh, nhom: t.kind })),
    async danh_sach_chung_tu({ gioi_han, bo_qua, co_thue, tu_ngay, den_ngay, ...rest }) {
      return goi('GET', `/api/vouchers${qs({ ...rest, tu_ngay, den_ngay, co_thue, limit: gioi_han || DONG_MAC_DINH, offset: bo_qua || 0 })}`);
    },
    xem_chung_tu: async args => tomTatChungTu(await goi('GET', `/api/vouchers/${timChungTu(args)}`)),
    async bao_cao(args) {
      if (!BAO_CAO[args.ten]) throw new LoiCongCu(`Báo cáo không tồn tại: ${args.ten}. Chọn một trong: ${Object.keys(BAO_CAO).join(', ')}`);
      const params = { nam: args.nam };
      for (const k of THAM_SO_BAO_CAO) if (args[k] !== undefined) params[k] = args[k];
      return rutGon(await goi('GET', `/api/reports/${args.ten}${qs(params)}`), args.gioi_han || DONG_MAC_DINH);
    },
    trang_thai_cuoi_thang: ({ nam: n, thang, kieu_gtgt }) => goi('GET', `/api/tong-hop/trang-thai${qs({ nam: n, thang, kieu_gtgt })}`),
    kiem_tra_chung_tu: async ({ nam: n }) => rutGon(await goi('GET', `/api/kiem-tra/chung-tu${qs({ nam: n })}`), DONG_MAC_DINH),
    to_khai_gtgt: ({ nam: n, kieu, ky }) => goi('GET', `/api/to-khai/gtgt${qs({ nam: n, kieu: kieu || 'M', ky })}`),

    // ---------------------------------------------------------------- thay đổi: bước 1 (xem trước, không ghi gì)
    async xem_truoc_chung_tu(args) {
      const ban = await chayThu(async () => tomTatChungTu(await goi('POST', '/api/vouchers', args)));
      delete ban.id;
      return choDuyet(
        { viec: 'lập chứng từ', method: 'POST', url: '/api/vouchers', payload: args, ketQua: v => ({ chung_tu: tomTatChungTu(v) }) },
        { hanh_dong: 'Lập chứng từ mới', xem_truoc: { ...ban, so_ct: args.so_ct ? ban.so_ct : `${ban.so_ct} (dự kiến, đánh số lại lúc ghi)` } },
      );
    },
    async xem_truoc_sua_chung_tu(args) {
      const { id, so_ct_hien_tai, nam: n, ...thayDoi } = args;
      const ctId = timChungTu({ id, ma_ct: thayDoi.ma_ct, so_ct: so_ct_hien_tai, nam: n });
      const cur = await goi('GET', `/api/vouchers/${ctId}`);
      if (thayDoi.ma_ct && String(thayDoi.ma_ct).toUpperCase() !== cur.ma_ct) throw new LoiCongCu(`Không đổi được loại chứng từ (${cur.ma_ct}); hãy xoá rồi lập chứng từ mới.`);
      const input = noiDungSua(cur, thayDoi);
      const sau = await chayThu(async () => tomTatChungTu(await goi('PUT', `/api/vouchers/${ctId}`, input)));
      const canhBao = canhBaoTuDong(cur);
      return choDuyet(
        { viec: 'sửa chứng từ', method: 'PUT', url: `/api/vouchers/${ctId}`, payload: input, ketQua: v => ({ chung_tu: tomTatChungTu(v) }) },
        { hanh_dong: `Sửa chứng từ ${cur.ma_ct} ${cur.so_ct}`, truoc: tomTatChungTu(cur), sau, ...(canhBao.length ? { canh_bao_them: canhBao } : {}) },
      );
    },
    async xem_truoc_xoa_chung_tu(args) {
      const ctId = timChungTu({ ...args, so_ct: args.so_ct_hien_tai || args.so_ct });
      const cur = await goi('GET', `/api/vouchers/${ctId}`);
      await chayThu(() => goi('DELETE', `/api/vouchers/${ctId}`));   // khoá sổ… báo lỗi ngay ở bước này
      const canhBao = canhBaoTuDong(cur);
      return choDuyet(
        { viec: 'xoá chứng từ', method: 'DELETE', url: `/api/vouchers/${ctId}`, ketQua: () => ({ da_xoa: `${cur.ma_ct} ${cur.so_ct} ngày ${cur.ngay_ct}` }) },
        { hanh_dong: `XOÁ chứng từ ${cur.ma_ct} ${cur.so_ct} ngày ${cur.ngay_ct} (không hoàn tác được)`, se_xoa: tomTatChungTu(cur), ...(canhBao.length ? { canh_bao_them: canhBao } : {}) },
      );
    },
    async xem_truoc_danh_muc({ danh_muc, hanh_dong, ma, du_lieu = {} }) {
      const def = CATALOGS[danh_muc];
      if (!def) throw new LoiCongCu(`Danh mục không tồn tại: ${danh_muc}`);
      if (!['them', 'sua', 'xoa'].includes(hanh_dong)) throw new LoiCongCu('hanh_dong chỉ nhận them, sua, xoa');
      if (du_lieu && (typeof du_lieu !== 'object' || Array.isArray(du_lieu))) throw new LoiCongCu('du_lieu phải là một đối tượng {cột: giá trị}');
      const la = Object.keys(du_lieu || {}).filter(c => !(c in def.cols));
      if (la.length) throw new LoiCongCu(`Danh mục ${danh_muc} không có cột: ${la.join(', ')}. Các cột: ${Object.keys(def.cols).join(', ')}`);
      const base = `/api/cat/${encodeURIComponent(danh_muc)}`;
      const key = String(ma ?? '').trim().toUpperCase();
      const url = `${base}/${encodeURIComponent(key)}`;
      if (hanh_dong === 'them') {
        const payload = { ...du_lieu, [def.key]: key };
        const sau = await chayThu(() => goi('POST', base, payload));
        return choDuyet({ viec: `thêm ${def.title}`, method: 'POST', url: base, payload, ketQua: r => ({ da_them: r }) },
          { hanh_dong: `Thêm ${key} vào ${def.title}`, sau });
      }
      const truoc = await goi('GET', url);
      if (hanh_dong === 'sua') {
        const { [def.key]: _k, ...payload } = du_lieu || {};
        if (!Object.keys(payload).length) throw new LoiCongCu('Chưa có cột nào cần sửa trong du_lieu');
        const sau = await chayThu(() => goi('PUT', url, payload));
        const doi = Object.keys(def.cols).filter(c => String(truoc[c] ?? '') !== String(sau[c] ?? '')).map(c => ({ cot: c, truoc: truoc[c], sau: sau[c] }));
        return choDuyet({ viec: `sửa ${def.title}`, method: 'PUT', url, payload, ketQua: r => ({ da_sua: r }) }, {
          hanh_dong: `Sửa ${key} trong ${def.title}`, thay_doi: doi,
          ...(sau.phieu_cap_nhat ? { anh_huong: `Tên / MST / địa chỉ chép trên ${sau.phieu_cap_nhat} chứng từ cũng được cập nhật theo` } : {}),
        });
      }
      await chayThu(() => goi('DELETE', url));                       // mã đang được dùng → báo lỗi ngay
      return choDuyet({ viec: `xoá ${def.title}`, method: 'DELETE', url, ketQua: () => ({ da_xoa: `${key} khỏi ${def.title}` }) },
        { hanh_dong: `XOÁ ${key} khỏi ${def.title} (không hoàn tác được)`, se_xoa: truoc });
    },

    // ---------------------------------------------------------------- thay đổi: bước 2 (thực hiện đúng điều đã xem trước)
    async xac_nhan_thay_doi({ ma_xac_nhan }) {
      donMaCu();
      const key = String(ma_xac_nhan || '').trim().toUpperCase();
      const cho = choXacNhan.get(key);
      if (!cho) throw new LoiCongCu('Mã xác nhận không đúng hoặc đã hết hạn / đã dùng. Hãy xem trước lại và cho người dùng xem trước khi thực hiện.');
      choXacNhan.delete(key);
      const body = await goi(cho.method, cho.url, cho.payload);
      return { da_thuc_hien: cho.viec, ...cho.ketQua(body) };
    },
  };

  const congCu = dinhNghiaCongCu({ chiDoc });
  let hang = Promise.resolve();
  return {
    user,
    congCu,
    /** Chạy một công cụ; trả về đối tượng kết quả hoặc ném LoiCongCu (lỗi người dùng sửa được). */
    chay(ten, args = {}) {
      const fn = handlers[ten];
      if (!fn || !congCu.some(t => t.name === ten)) return Promise.reject(new LoiCongCu(`Không có công cụ ${ten}`));
      // lần lượt từng lệnh: bản xem trước giữ một savepoint qua các await, không lệnh nào được chen vào giữa
      const p = hang.then(async () => {
        try {
          return await fn(args || {});
        } catch (err) {
          if (err instanceof LoiCongCu) throw err;
          if (err?.statusCode && err.statusCode < 500) throw new LoiCongCu(err.message);
          throw err;
        }
      });
      hang = p.catch(() => {});
      return p;
    },
    async dong() {
      if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      token = '';
      await app.close();
    },
  };
}
