// Lớp giao thức MCP (JSON-RPC 2.0) tối giản, không phụ thuộc thư viện ngoài: initialize, ping, tools/list, tools/call.
import { LoiCongCu } from './tools.js';

const PHIEN_BAN_HO_TRO = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const HUONG_DAN = [
  'Công cụ của phần mềm "Kế toán TNHH" (Thông tư 200): tra cứu chứng từ, danh mục, sổ sách, báo cáo tài chính, thuế GTGT, tồn kho, công nợ.',
  'Tiền tính bằng đồng (VND) trừ khi chứng từ ghi nguyên tệ; khi trả lời hãy viết số có dấu chấm ngăn cách hàng nghìn (1.250.000 đ). Ngày dạng YYYY-MM-DD.',
  'Chưa biết số liệu có từ năm nào thì gọi tong_quan trước. Mã đối tượng / vật tư / tài khoản chưa chắc thì tra bằng tim_kiem hoặc tra_danh_muc.',
  'Ký hiệu: ct = chứng từ, dt = đối tượng, tk = tài khoản, vt = vật tư, sp = sản phẩm/công trình, km = khoản mục phí; Dư Nợ / Dư Có theo nghĩa kế toán.',
  'Mọi thay đổi dữ liệu theo 2 bước. Bước 1 xem trước (không ghi gì): xem_truoc_chung_tu (lập), xem_truoc_sua_chung_tu, xem_truoc_xoa_chung_tu, xem_truoc_danh_muc (thêm / sửa / xoá danh mục). '
    + 'Hiện NGUYÊN bản xem trước (trước / sau, các dòng, thuế, bút toán Nợ/Có, cảnh báo) và hỏi người dùng. Bước 2: CHỈ khi người dùng đồng ý rõ ràng với đúng thay đổi đó mới gọi xac_nhan_thay_doi với ma_xac_nhan.',
  'Xoá là không hoàn tác được: luôn nói rõ sẽ xoá gì. Mỗi lần xác nhận chỉ cho một thay đổi; không tự xác nhận nhiều thay đổi khi người dùng chỉ đồng ý một.',
  'Không tự đoán đối tượng, tài khoản, mã thuế hay công trình, không lấy từ phiếu trước: thiếu thì hỏi.',
  'Số liệu tờ khai thuế và XML HTKK chưa được đối chiếu với HTKK: nhắc người dùng kiểm tra lại trước khi nộp.',
].join('\n');

const traLoi = (id, result) => ({ jsonrpc: '2.0', id, result });
const loi = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/**
 * @param {{ congCu: object[], chay: (ten: string, args: object) => Promise<any> }} bo bộ công cụ từ taoCongCu
 * @param {{ version?: string, ghiLoi?: (err: Error) => void }} opts
 * @returns {(msg: any) => Promise<object|null>} xử lý một thông điệp; null nếu là notification (không trả lời)
 */
export function taoBoXuLy(bo, { version = '1.0.0', ghiLoi = () => {} } = {}) {
  return async function xuLy(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return msg && msg.id !== undefined ? loi(msg.id, -32600, 'Invalid Request') : null;
    }
    const { id, method, params = {} } = msg;
    if (id === undefined || id === null) return null;   // notifications/initialized, notifications/cancelled…
    switch (method) {
      case 'initialize': {
        const asked = params.protocolVersion;
        return traLoi(id, {
          protocolVersion: PHIEN_BAN_HO_TRO.includes(asked) ? asked : PHIEN_BAN_HO_TRO[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'ke-toan-tnhh', title: 'Kế toán TNHH', version },
          instructions: HUONG_DAN,
        });
      }
      case 'ping':
        return traLoi(id, {});
      case 'tools/list':
        return traLoi(id, { tools: bo.congCu });
      case 'tools/call': {
        const ten = params.name;
        if (!bo.congCu.some(t => t.name === ten)) return loi(id, -32602, `Không có công cụ ${ten}`);
        try {
          const ketQua = await bo.chay(ten, params.arguments || {});
          return traLoi(id, { content: [{ type: 'text', text: JSON.stringify(ketQua, null, 1) }] });
        } catch (err) {
          if (!(err instanceof LoiCongCu)) ghiLoi(err);
          // lỗi nghiệp vụ trả về cho AI đọc và sửa (isError), không phải lỗi giao thức
          return traLoi(id, { content: [{ type: 'text', text: err instanceof LoiCongCu ? err.message : `Lỗi hệ thống: ${err.message}` }], isError: true });
        }
      }
      default:
        return loi(id, -32601, `Method not found: ${method}`);
    }
  };
}
